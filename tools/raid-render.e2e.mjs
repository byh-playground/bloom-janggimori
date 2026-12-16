import assert from 'node:assert/strict';

// A planning-only test cannot catch a missing preloaded sprite. Exercise every
// standard and solo boss through the real renderer on the same mobile-size board.
export async function verifyRaidRender(page) {
    await page.setViewportSize({ width: 390, height: 844 });
    const result = await page.evaluate(async () => {
        const { BOSS_TYPES, raidSpec } = await import('/src/raid.js');
        const { motion } = await import('/src/strike.js');
        const { bossFor } = await import('/src/game.js');
        const { drawBoard } = await import('/src/render.js');
        const { proj, CW, CH } = await import('/src/board-art.js');
        const { viewState } = await import('/src/view-state.js');
        const { BOSS_CUE } = await import('/src/sound-config.js');
        const g = window.__game;
        const gl = document.getElementById('board').getContext('webgl2');
        const uploads = g.renderStats().imageTexUploadCount;
        const reports = [];
        const standard = [];
        const maps = performance
            .getEntriesByType('resource')
            .map((entry) => new URL(entry.name).pathname)
            .filter((path) => path.startsWith('/assets/raid/boss-'));
        for (const name of ['boss-normal.png', 'boss-ormh.png']) {
            if (!maps.includes('/assets/raid/' + name))
                throw Error('Boss map not preloaded: ' + name);
        }
        function setup(type) {
            let seed = 1;
            while (raidSpec(2, true, seed).type !== type) seed++;
            g.reset(seed, false, 2, true);
            g.setSkin('cute');
            const s = g.state;
            const boss = bossFor(0);
            for (const [x, y] of [
                [4, 5],
                [6, 4],
                [2, 4],
            ]) {
                s.units.push(g.unit('r', 0, 1, x, y, 'fire'));
            }
            g.startBattle();
            for (const u of s.units) if (u !== boss) u.readyAtMs = 40000;
            boss.readyAtMs = s.timeMs;
            return { s, boss, seed };
        }
        function areaStrike(boss) {
            const a = boss.act;
            if (
                a?.kind !== 'strike' ||
                a.mode !== 'area' ||
                !a.cells?.length ||
                !Number.isFinite(a.hitMs) ||
                [
                    'effect',
                    'windupStartMs',
                    'endMs',
                    'impactMs',
                    'targetId',
                    'shot',
                    'upcoming',
                    'waveIndex',
                ].some((key) => key in a)
            )
                throw Error(
                    boss.t +
                        ' needs a single area strike without a unit lock or duplicate deadlines',
                );
            return a;
        }
        function capture(type, phase) {
            const before = g.renderStats().frame;
            viewState.offsetMs = 50;
            drawBoard();
            const stats = g.renderStats();
            const samples = [];
            for (const { x, y } of [proj(1.5, 3.65), proj(6.5, 3.65)]) {
                const pixel = new Uint8Array(4);
                gl.readPixels(
                    Math.floor((x / CW) * gl.drawingBufferWidth),
                    gl.drawingBufferHeight - 1 - Math.floor((y / CH) * gl.drawingBufferHeight),
                    1,
                    1,
                    gl.RGBA,
                    gl.UNSIGNED_BYTE,
                    pixel,
                );
                samples.push(Array.from(pixel));
            }
            if (
                stats.frame <= before ||
                stats.sceneDraws !== 1 ||
                stats.imageTexUploadCount !== uploads ||
                gl.getError() !== 0 ||
                !samples.some(([r, g, b, a]) => a === 255 && r + g + b > 120)
            )
                throw Error(
                    type + ' ' + phase + ' invalid rendered frame ' + JSON.stringify(samples),
                );
            return { phase, tick: g.state.tick, frame: stats.frame, samples };
        }
        for (const [type, def] of Object.entries(BOSS_TYPES)) {
            if (!def.tactics) {
                const round = standard.length + 1;
                g.reset(1, false, round, false);
                g.setSkin('cute');
                g.startBattle();
                if (bossFor(0)?.t !== type) throw Error('Unexpected raid boss ' + type);
                standard.push({ type, frame: capture(type, 'standard') });
                continue;
            }
            const { s, boss, seed } = setup(type);
            if (!BOSS_CUE[type]) throw Error(type + ' missing boss audio cue');
            g.step();
            const strike = areaStrike(boss);
            if (motion(strike, s.timeMs).kind !== 'windup')
                throw Error(type + ' did not start a strike');
            const { launchMs, hitMs, cells, toX, toY } = strike;
            const readyAtMs = boss.readyAtMs;
            const follow = def.tactics.includes('doubleLeap')
                ? strike.sequence?.remaining?.[0]
                : null;
            if (
                def.tactics.includes('doubleLeap') &&
                (strike.sequence?.type !== 'fixed' ||
                    strike.sequence.index !== 0 ||
                    follow?.hitMs !== hitMs + 500)
            )
                throw Error(type + ' did not announce both landings');

            const frames = [capture(type, 'windup')];
            while (s.timeMs < launchMs + 100) g.step();
            if (boss.act !== strike || motion(strike, s.timeMs).kind !== 'attack')
                throw Error(type + ' did not launch the strike');
            frames.push(capture(type, 'attack'));
            while (s.timeMs < hitMs) g.step();
            const impact = s.fx.find((e) => e.kind === 'raidImpact' && e.sourceId === boss.id);
            if (
                !impact ||
                impact.timeMs !== hitMs ||
                JSON.stringify(impact.cells) !== JSON.stringify(cells) ||
                boss.x !== toX ||
                boss.y !== toY
            )
                throw Error(type + ' missed the committed impact or landing');
            frames.push(capture(type, 'impact'));
            if (follow) {
                const next = areaStrike(boss);
                if (
                    next.sequence?.type !== 'fixed' ||
                    next.sequence.index !== 1 ||
                    next.hitMs !== follow.hitMs ||
                    boss.readyAtMs !== readyAtMs
                )
                    throw Error(
                        type + ' changed the scheduled second landing or spent charge twice',
                    );
                while (s.timeMs < follow.hitMs) g.step();
                const second = s.fx.find(
                    (e) =>
                        e.kind === 'raidImpact' &&
                        e.sourceId === boss.id &&
                        e.timeMs === follow.hitMs,
                );
                if (
                    JSON.stringify(second?.cells) !== JSON.stringify(follow.cells) ||
                    boss.x !== follow.toX ||
                    boss.y !== follow.toY
                )
                    throw Error(type + ' missed its second advertised landing');
            }
            reports.push({ type, seed, frames });
        }
        // Each solo rig can sweep a diagonal attacker without moving or hitting the rear.
        const sweeps = [];
        for (const { type, seed } of reports) {
            g.reset(seed, false, 2, true);
            const boss = bossFor(0);
            const target = g.unit('e', 0, 1, boss.x + 1, boss.y + 1, 'fire');
            const rear = g.unit('e', 0, 1, boss.x - 2, boss.y - 2, 'fire');
            g.state.units.push(target, rear);
            g.startBattle();
            for (const u of g.state.units) if (u !== boss) u.readyAtMs = 40000;
            boss.readyAtMs = g.state.timeMs;
            g.step();
            const a = areaStrike(boss);
            if (
                a.pattern !== 'sweep' ||
                motion(a, g.state.timeMs).kind !== 'windup' ||
                a.cells.length !== 5 ||
                a.launchMs - a.startMs !== 500 ||
                a.hitMs - a.launchMs !== 200
            )
                throw Error(type + ' missing common sweep');
            const cells = JSON.stringify(a.cells);
            const hp = target.hp,
                rearHp = rear.hp;
            capture(type, 'sweep warning');
            while (g.state.timeMs < a.launchMs) g.step();
            capture(type, 'sweep arc');
            while (g.state.timeMs < a.hitMs) g.step();
            const impact = g.state.fx.find(
                (e) => e.kind === 'raidImpact' && e.sourceId === boss.id,
            );
            if (
                impact?.pattern !== 'sweep' ||
                JSON.stringify(impact.cells) !== cells ||
                boss.x !== a.fromX ||
                boss.y !== a.fromY ||
                target.hp >= hp ||
                rear.hp !== rearHp ||
                target.act?.kind !== 'airborne'
            )
                throw Error(type + ' invalid stationary sweep');
            capture(type, 'sweep impact');
            sweeps.push(type);
        }
        const ranged = [];
        const expected = {
            pierce: [200, 200, 200],
            blast: [220, 200, 220],
            bounce: [200, 215, 225],
            burst: [180, 250, 250],
        };
        for (const { type, seed } of reports) {
            g.reset(seed, false, 2, true);
            const boss = bossFor(0);
            const s = g.state;
            const line = [5, 6, 7].map((y) => g.unit('e', 0, 1, 4, y, 'fire'));
            s.units.push(...line);
            g.startBattle();
            for (const u of s.units) if (u !== boss) u.readyAtMs = 40000;
            boss.readyAtMs = s.timeMs;
            boss.rangedReady = true;
            g.step();
            const mode = BOSS_TYPES[type].ranged;
            const count = { pierce: 1, blast: 1, bounce: 3, burst: 2 }[mode];
            capture(type, mode + ' warning');
            const readyAtMs = boss.readyAtMs;
            for (let i = 0; i < count; i++) {
                const a = areaStrike(boss);
                const { hitMs } = a;
                if (
                    a.pattern !== mode ||
                    !a.projectile ||
                    (count > 1
                        ? a.sequence?.type !== 'retarget' || a.sequence.index !== i
                        : a.sequence !== undefined) ||
                    boss.readyAtMs !== readyAtMs ||
                    hitMs - s.timeMs !== (i ? 500 : 1000)
                )
                    throw Error(type + ' ranged timing');
                const cells = JSON.stringify(a.cells);
                while (s.timeMs < hitMs - 200) g.step();
                capture(type, mode + ' flight');
                while (s.timeMs < hitMs) g.step();
                const hit = s.fx.find(
                    (e) => e.kind === 'raidImpact' && e.sourceId === boss.id && e.timeMs === hitMs,
                );
                if (
                    hit?.pattern !== mode ||
                    !hit.projectile ||
                    JSON.stringify(hit.cells) !== cells ||
                    boss.x !== 4 ||
                    boss.y !== 3
                )
                    throw Error(type + ' ranged impact');
                capture(type, mode + ' impact');
            }
            const hp = line.map((u) => u.hp);
            if (JSON.stringify(hp) !== JSON.stringify(expected[mode]) || boss.act?.projectile)
                throw Error(type + ' ranged damage ' + hp);
            ranged.push({ type, mode, hp });
        }
        // Resume the real requestAnimationFrame / simloop path on the reported boss.
        const { s, seed } = setup('b05');
        const frame = g.renderStats().frame;
        viewState.offsetMs = 0;
        return { standard, reports, sweeps, ranged, live: { seed, tick: s.tick, frame } };
    });
    assert.equal(result.standard.length, 3);
    assert.equal(result.sweeps.length, 12);
    assert.equal(result.reports.length, 12);
    assert.equal(result.reports.flatMap((r) => r.frames).length, 36);
    await page.waitForFunction(
        ({ tick, frame }) => {
            const g = window.__game;
            return g.state.tick >= tick + 16 && g.renderStats().frame > frame + 3;
        },
        result.live,
        { timeout: 20000 },
    );
    console.log('Solo raid rendered windup, attack, impact and live loop:', JSON.stringify(result));
}
