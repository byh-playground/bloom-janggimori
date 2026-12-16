import assert from 'node:assert/strict';

// A planning-only test cannot catch a missing preloaded sprite. Exercise every
// standard and solo boss through the real renderer on the same mobile-size board.
export async function verifyRaidRender(page) {
    await page.setViewportSize({ width: 390, height: 844 });
    const result = await page.evaluate(async () => {
        const { BOSS_TYPES, raidSpec } = await import('/src/raid.js');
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
            if (boss.act?.kind !== 'windup') throw Error(type + ' did not start a strike');
            const { endMs, impactMs, cells, toX, toY } = boss.act;
            const frames = [capture(type, 'windup')];
            while (s.timeMs < endMs + 100) g.step();
            if (boss.act?.kind !== 'attack') throw Error(type + ' did not launch the strike');
            frames.push(capture(type, 'attack'));
            while (s.timeMs < impactMs) g.step();
            const impact = s.fx.find((e) => e.kind === 'raidImpact' && e.sourceId === boss.id);
            if (
                !impact ||
                impact.timeMs !== impactMs ||
                JSON.stringify(impact.cells) !== JSON.stringify(cells) ||
                boss.x !== toX ||
                boss.y !== toY
            )
                throw Error(type + ' missed the committed impact or landing');
            frames.push(capture(type, 'impact'));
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
            const a = boss.act;
            if (
                a?.pattern !== 'sweep' ||
                a.kind !== 'windup' ||
                a.cells.length !== 5 ||
                a.endMs - a.startMs !== 500 ||
                a.impactMs - a.endMs !== 200
            )
                throw Error(type + ' missing common sweep');
            const cells = JSON.stringify(a.cells);
            const hp = target.hp,
                rearHp = rear.hp;
            capture(type, 'sweep warning');
            while (g.state.timeMs < a.endMs) g.step();
            capture(type, 'sweep arc');
            while (g.state.timeMs < a.impactMs) g.step();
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
        // Resume the real requestAnimationFrame / simloop path on the reported boss.
        const { s, seed } = setup('b05');
        const frame = g.renderStats().frame;
        viewState.offsetMs = 0;
        return { standard, reports, sweeps, live: { seed, tick: s.tick, frame } };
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
