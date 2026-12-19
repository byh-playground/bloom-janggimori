import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { createServer } from 'node:net';
import { verifyOnlineDuel } from './online.e2e.mjs';
import { verifyArenaLayouts } from './arena-layout.e2e.mjs';
import { verifyRoundReport } from './round-report.e2e.mjs';
import { verifyAudio } from './audio.e2e.mjs';
import { verifyRaidRender } from './raid-render.e2e.mjs';
import { rmSync, utimesSync, writeFileSync } from 'node:fs';
const port = await new Promise((resolve, reject) => {
    const s = createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
        const { port } = s.address();
        s.close(() => resolve(port));
    });
});
const server = spawn(
    'python3',
    [
        '-c',
        'from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer\n' +
            'import sys\n' +
            // Queue simultaneous module and asset requests on Windows as well.
            'ThreadingHTTPServer.request_queue_size = 128\n' +
            'class Handler(SimpleHTTPRequestHandler):\n' +
            '    def end_headers(self):\n' +
            '        self.send_header("Cache-Control", "public, max-age=600")\n' +
            '        super().end_headers()\n' +
            'ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler).serve_forever()',
        String(port),
    ],
    { stdio: 'ignore' },
);
const probe = 'pwa-probe-' + port + '.txt';
const url = 'http://127.0.0.1:' + port + '/?lang=ko';
let browser;
const timeout = setTimeout(() => {
    server.kill();
    process.exit(1);
}, 240000);
try {
    for (let i = 0; i < 50; i++) {
        try {
            if ((await fetch(url)).ok) break;
        } catch {
            // Wait for the local HTTP server to start.
        }
        await new Promise((r) => setTimeout(r, 100));
    }
    browser = await chromium.launch({
        headless: true,
        args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    const svgRequests = [];
    page.on('request', (request) => {
        const address = new URL(request.url());
        if (address.protocol === 'http:' && address.pathname.endsWith('.svg'))
            svgRequests.push(address.pathname);
    });
    page.on('pageerror', (e) => {
        errors.push(e.message);
        console.error('Browser error:', e.message);
    });
    await page.goto(url, { waitUntil: 'commit' });
    const splash = page.locator('#splash');
    await splash.waitFor({ state: 'visible' });
    await splash.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#bootProgress').evaluate((bar) => bar.position), 1);
    await page.locator('#mainMenu').waitFor({ state: 'visible' });
    const portraits = await page.evaluate(async () => {
        const cast = [...document.querySelectorAll('#mainMenu .m-cast img')];
        const kings = [...document.querySelectorAll('.king-avatar img')];
        const svg = document.querySelectorAll('.m-cast svg, .king-avatar svg').length;
        for (const image of [...cast, ...kings]) {
            if (!image.src.startsWith('data:image/png;')) throw new Error('Non-PNG portrait');
            await image.decode();
        }
        return { cast: cast.length, kings: kings.length, svg };
    });
    assert.deepEqual(portraits, { cast: 2, kings: 2, svg: 0 });
    assert.deepEqual(svgRequests, []);
    console.log('PNG-only unit portraits:', JSON.stringify(portraits));
    assert.equal(await page.locator('.menu-brand p').innerText(), '한 수로 뒤집는 승부');
    assert.equal(
        await page.locator('#splashBrand').getAttribute('data-motto'),
        '한 수로 뒤집는 승부',
    );
    await page.locator('#pwaInstall').waitFor({ state: 'visible' });
    const preview = await page.locator('#showcaseHost #board').elementHandle();
    const showcaseFrame = () => page.evaluate(() => window.__game.renderStats().frame);
    await page.waitForFunction(() => window.__game?.renderStats().frame > 0);
    assert.equal(await page.evaluate(() => window.__game.audioStats().ready), true);
    const uploads = await page.evaluate(() => window.__game.renderStats().imageTexUploadCount);
    assert.ok(uploads > 0);
    for (const [width, height] of [
        [320, 568],
        [667, 375],
        [390, 844],
    ]) {
        await page.setViewportSize({ width, height });
        assert.equal(await page.locator('#soundDialog').isVisible(), false);
        assert.deepEqual(
            await page
                .locator('.menu-actions > button')
                .evaluateAll((buttons) => buttons.map((button) => button.id)),
            ['menuStart', 'menuTutorial', 'pwaInstall'],
        );
        const layout = await page.evaluate(() => {
            const rect = (id) => document.getElementById(id).getBoundingClientRect();
            return {
                stage: document.querySelector('.menu-stage').getBoundingClientRect().height,
                start: rect('menuStart').width,
                settings: rect('menuSettings').width,
                footerBottom: rect('menuSettings').bottom,
                screen: innerHeight,
                scroll: document.documentElement.scrollHeight,
            };
        });
        assert.ok(layout.stage > 100 && layout.start > layout.settings);
        assert.ok(layout.footerBottom <= layout.screen && layout.scroll <= layout.screen + 1);
        await page.locator('#menuSettings').click();
        await page.locator('#soundDialog').waitFor({ state: 'visible' });
        await page.waitForFunction(() => !document.getElementById('soundControls').disabled);
        const dialog = await page.locator('#soundDialog').evaluate((el) => ({
            fits: el.scrollHeight <= el.clientHeight + 1,
            sliders: [...el.querySelectorAll('input[type="range"]')].map(
                (input) => input.getBoundingClientRect().height,
            ),
            checkbox: el.querySelector('input[type="checkbox"]').getBoundingClientRect().width,
        }));
        assert.ok(dialog.fits && dialog.sliders.every((height) => height >= 44));
        assert.ok(dialog.checkbox <= 24);
        const frame = await showcaseFrame();
        await page.waitForTimeout(250);
        assert.equal(await showcaseFrame(), frame);
        await page.locator('#soundClose').click();
        await page.locator('#soundDialog').waitFor({ state: 'hidden' });
        await page.waitForFunction(
            () => document.activeElement === document.getElementById('menuSettings'),
        );
        await page.waitForFunction((frame) => window.__game.renderStats().frame > frame, frame);
        console.log('FTUE settings geometry:', JSON.stringify({ width, height, layout, dialog }));
    }
    // One document and one loaded board from the live menu preview through deployment.
    const gameRequests = [];
    const captureRequest = (request) => {
        const path = new URL(request.url()).pathname;
        if (request.isNavigationRequest() || /^\/(assets|vendor|src)\//.test(path))
            gameRequests.push(path);
    };
    page.on('request', captureRequest);
    await page.locator('#menuStart').click();
    await page.locator('#modeRaid').click();
    await page.waitForURL('**/?raid=1');
    await page.locator('#augmentChoices [data-augment]').first().click();
    const run = await page.evaluate(() => {
        const g = window.__game;
        const s = g.state;
        const boss = s.units.find((u) => u.raidFor === 0);
        const mode = [s.bossMode, s.raid.length, !!g.king(1), !!g.types[boss.t].summary];
        g.startBattle();
        for (let i = 0; i < 300 && s.phase === 'battle'; i++) g.step();
        g.renderUI();
        return { mode, phase: s.phase, winner: s.winner };
    });
    assert.deepEqual(run, { mode: [true, 1, false, true], phase: 'end', winner: 1 });
    await page.locator('#again').click();
    await page.locator('#augmentDialog').waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => window.__game.state.bossMode), true);
    // Every solo boss can pressure with a bounded moving attack. Replay the same board twice.
    const mobile = await page.evaluate(async () => {
        const { BOSS_TYPES, raidPlan } = await import('/src/raid.js');
        const plans = [];
        for (const [t, type] of Object.entries(BOSS_TYPES)) {
            if (!type.tactics) continue;
            const boss = { t, x: 4, y: 3, s: 1, raidFor: 0 };
            const targets = [
                { x: 4, y: 5, s: 0 },
                { x: 6, y: 4, s: 0 },
                { x: 2, y: 4, s: 0 },
            ];
            const board = Array(90).fill(null);
            for (const u of [boss, ...targets]) board[u.y * 9 + u.x] = u;
            const plan = raidPlan(boss, targets, board, 9, 10, 0);
            const repeat = raidPlan(boss, targets, board, 9, 10, 0);
            plans.push({ t, plan, repeat });
        }
        const g = window.__game;
        g.reset(2201, false, 2, true);
        const s = g.state;
        const boss = s.units.find((u) => u.raidFor === 0);
        const origin = [boss.x, boss.y];
        g.startBattle();
        for (const u of s.units) if (u !== boss) u.readyAtMs = 40000;
        const hits = [];
        let forecast;
        for (let i = 0; i < 300 && s.phase === 'battle'; i++) {
            g.step();
            if (!forecast && boss.act?.cells)
                forecast = [boss.act, ...(boss.act.sequence?.remaining ?? [])].map((w) => [
                    w.hitMs,
                    w.cells,
                ]);
            for (const fx of s.fx) {
                if (fx.kind === 'raidImpact' && fx.timeMs === s.timeMs)
                    hits.push([fx.timeMs, fx.cells]);
            }
            if (forecast && hits.length === forecast.length) break;
        }
        return { plans, origin, landing: [boss.x, boss.y], forecast, hits };
    });
    assert.equal(mobile.plans.length, 12);
    for (const { plan, repeat } of mobile.plans) {
        assert.deepEqual(plan, repeat);
        assert.equal(plan.kind, 'strike');
        assert.notDeepEqual([plan.x, plan.y], [4, 3]);
        assert.ok(
            [plan, ...(plan.follow ?? [])].every(
                (wave) => wave.cells.length > 0 && wave.cells.length <= 4,
            ),
        );
    }
    assert.notDeepEqual(mobile.origin, mobile.landing);
    assert.ok(mobile.forecast?.length);
    assert.deepEqual(mobile.hits, mobile.forecast);
    await verifyRaidRender(page);
    await page.goBack();
    await page.locator('#menuStart').click();
    await page.locator('#modeSolo').click();
    await page.waitForURL('**/?tutorial=1');
    await page.waitForFunction(() => window.__game?.state?.phase === 'shop');
    await page.waitForFunction(() => window.__game.renderStats().frame > 0);
    await page.locator('#help').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.movement-card').count(), 6);
    assert.match(await page.locator('#guideSynergy').textContent(), /2·3·4기/);
    const guide = await page.evaluate(() =>
        Object.fromEntries(
            [...document.querySelectorAll('.movement-card')].map((card) => [
                card.dataset.type,
                card.querySelectorAll('[data-move]').length,
            ]),
        ),
    );
    assert.deepEqual(guide, { p: 3, h: 8, e: 8, r: 12, c: 3, g: 8 });
    assert.equal(await page.locator('[data-type="c"] .guide-screen').count(), 1);
    assert.equal(await page.locator('[data-type="c"] .guide-attack').count(), 1);
    assert.equal(
        await page.locator('#help').evaluate((el) => el.scrollHeight <= el.clientHeight),
        true,
    );
    await page.locator('#closeHelp').click();
    await page.locator('#help').waitFor({ state: 'hidden' });
    await page.locator('#augmentDialog').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#augmentChoices [data-augment]').count(), 3);
    await page.locator('#augmentChoices [data-augment]').first().click();
    await page.locator('#augmentDialog').waitFor({ state: 'hidden' });
    page.off('request', captureRequest);
    assert.deepEqual(gameRequests, []);
    assert.ok(
        await preview.evaluate(
            (canvas) =>
                canvas.isConnected &&
                canvas === document.getElementById('board') &&
                !canvas.closest('#showcaseHost'),
        ),
    );
    assert.equal(await splash.isVisible(), false);
    assert.equal(
        await page.evaluate(() => window.__game.renderStats().imageTexUploadCount),
        uploads,
    );
    await verifyAudio(page);
    const ready = await page.evaluate(() => window.__game.renderStats());
    assert.equal(ready.backend, 'webgl2-pbr-sprites');
    assert.equal(ready.sceneDraws, 1);
    assert.equal(ready.resolveDraws, ready.hdr ? 4 : 1);
    assert.equal(ready.lighting, 'relief');
    assert.equal(ready.surfaceMaterials, 15);
    const unitArt = await page.evaluate(async () => {
        const { ART_ICONS, ART_RIGS, SYMBOL_ICONS, rigFor } = await import('/src/rig-art.js');
        const { PART_NAMES } = await import('/src/unit-parts.js');
        const response = await fetch('/assets/atlases/units/atlas.json');
        const { keys, frames, width, height } = await response.json();
        for (const name of PART_NAMES)
            for (const side of [0, 1])
                if (!frames[keys[name + side]]) throw new Error('Missing atlas mapping: ' + name);
        for (const type of Object.keys(ART_RIGS))
            for (const side of [0, 1]) {
                for (const icon of [ART_ICONS[type + side], SYMBOL_ICONS[type + side]]) {
                    if (!icon.startsWith('data:image/png;')) throw new Error('Non-PNG portrait');
                    const image = new Image();
                    image.src = icon;
                    await image.decode();
                }
                for (const star of [1, 2, 3])
                    for (const part of rigFor(type, star))
                        if (!keys[part.name + side]) throw new Error('Missing ranked part');
            }
        return {
            unique: Object.keys(frames).length,
            keys: Object.keys(keys).length,
            width,
            height,
        };
    });
    assert.equal(unitArt.keys, 58);
    assert.ok(unitArt.unique < unitArt.keys);
    console.log('PNG unit atlas:', JSON.stringify(unitArt));
    assert.equal(ready.mesh, null);
    assert.equal(ready.instanceBytes, ready.worldInstances * 56);
    assert.ok(ready.imageTexUploadCount > 0);
    await page.evaluate(() => window.__game.reset(11));
    await page.locator('#augmentDialog').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#start').isDisabled(), true);
    const selectedAugment = await page
        .locator('#augmentChoices [data-augment]')
        .first()
        .getAttribute('data-augment');
    await page.locator('#augmentChoices [data-augment]').first().click();
    await page.locator('#augmentDialog').waitFor({ state: 'hidden' });
    assert.ok(
        await page.evaluate((id) => window.__game.state.augments[0].includes(id), selectedAugment),
    );
    assert.equal(await page.locator('#shop .element-badge').count(), 5);
    assert.equal(await page.locator('#synergyBar .synergy-chip').count(), 5);
    await verifyArenaLayouts(page);
    await page.locator('#synergyBar').click();
    await page.locator('#synergyDialog').waitFor({ state: 'visible' });
    await page.locator('#synergyClose').click();
    await page.locator('#infoBtn').click();
    await page.locator('#detailPop').waitFor({ state: 'visible' });
    await page.locator('#closeDetail').click();
    const secret = await page.evaluate(() => {
        const g = window.__game;
        const hidden = g.state.units.filter((u) => u.s === 1 && u.deployedRound === 1 && !u.dead);
        return {
            hidden: hidden.length,
            visible: g.visibleBoard().filter((u) => hidden.includes(u)).length,
            occupied: g.visibleOcc().filter((u) => hidden.includes(u)).length,
        };
    });
    const initialCharge = await page.evaluate(() => {
        const g = window.__game;
        const units = g.state.units.filter((u) => !u.dead && u.x !== null);
        return units.map((u) => ({
            type: u.t,
            side: u.s,
            ...g.cdState(u),
        }));
    });
    assert.equal(initialCharge.filter((u) => u.type === 'k').length, 2);
    assert.ok(initialCharge.every((u) => u.progress === 0 && !u.ready));
    assert.ok(initialCharge.every((u) => u.remainingMs === u.durationMs));
    const emptyHudWidth = await page.locator('#hud-action-fill').evaluate((el) => el.style.width);
    assert.equal(emptyHudWidth, '0%');
    assert.ok(secret.hidden > 0);
    assert.equal(secret.visible, 0);
    assert.equal(secret.occupied, 0);
    const preparedBoss = await page.evaluate(async () => {
        const g = window.__game;
        const model = await import('/src/game.js');
        const boss = model.bossFor(0);
        return {
            id: boss.id,
            type: boss.t,
            x: boss.x,
            y: boss.y,
            hp: boss.hp,
            onBoard: g.visibleBoard().includes(boss),
            occupied: g.visibleOcc()[model.key(boss.x, boss.y)] === boss,
            idle: !boss.act && g.cdState(boss).progress === 0,
            preview: g.previewFor(boss),
            unsellable: !g.sell(boss.id, boss.s),
        };
    });
    assert.deepEqual(preparedBoss, {
        id: preparedBoss.id,
        type: 'bt',
        x: 4,
        y: 3,
        hp: 350,
        onBoard: true,
        occupied: true,
        idle: true,
        preview: null,
        unsellable: true,
    });
    assert.match(await page.locator('#tutorialStep').textContent(), /1\/5/);
    assert.equal(await page.locator('#tutorialGoal').isVisible(), true);
    assert.equal(await page.locator('#shop').getAttribute('data-coach'), 'true');
    assert.ok(
        await page
            .locator('#tutorialAction')
            .evaluate((el) => parseFloat(getComputedStyle(el).fontSize) >= 15),
    );
    assert.ok(
        await page
            .locator('#tutorialGoal')
            .evaluate(
                (el) =>
                    el.getBoundingClientRect().bottom <=
                    document.querySelector('.field').getBoundingClientRect().top + 1,
            ),
    );
    const cameraBeforeBuy = await page.locator('#arenaCamera').boundingBox();
    await page.locator('#shop button[data-i]').first().click();
    await page.locator('#selectedMove').waitFor({ state: 'visible' });
    const cameraAfterBuy = await page.locator('#arenaCamera').boundingBox();
    for (const key of ['x', 'y', 'width', 'height'])
        assert.ok(
            Math.abs(cameraBeforeBuy[key] - cameraAfterBuy[key]) <= 1,
            'camera must not jump when buying: ' + key,
        );
    assert.equal(await page.locator('#quickSell').isVisible(), true);
    const selectedMovement = await page.evaluate(() => {
        const g = window.__game;
        return g.types[g.state.units.find((u) => u.id === g.selected).t].movement.ko;
    });
    const movement = page.locator('#selectedMove');
    assert.equal(await movement.getAttribute('title'), selectedMovement);
    assert.ok(
        await movement.evaluate(
            (el) => el.textContent.length > 0 && el.scrollWidth <= el.clientWidth,
        ),
    );
    const beforeGuide = await page.evaluate(() => JSON.stringify(window.__game.state));
    await page.locator('#gameMenu summary').click();
    await page.locator('#helpBtn').click();
    await page.locator('#closeHelp').click();
    assert.equal(await page.evaluate(() => JSON.stringify(window.__game.state)), beforeGuide);
    await verifyArenaLayouts(page);
    const board = await page.locator('#board').boundingBox();
    const [pointX, pointY] = await page.evaluate(async () => {
        const { proj, CW, CH } = await import('/src/board-art.js');
        const p = proj(4, 5);
        return [p.x / CW, (p.y - 7) / CH];
    });
    await page.mouse.click(board.x + board.width * pointX, board.y + board.height * pointY);
    assert.equal(
        await page.evaluate(
            () =>
                window.__game.state.units.filter(
                    (u) => u.s === 0 && u.raidFor == null && !u.dead && u.x !== null,
                ).length,
        ),
        2,
    );
    await page.locator('#gameMenu summary').click();
    await page.locator('#skinBtn').click();
    await page.locator('#skinBtn').click();
    await page.locator('#skinBtn').click();
    await page.locator('#gameMenu summary').click();
    assert.equal(await page.evaluate(() => window.__game.skin), 'cute');
    await page.locator('#speed').click();
    await page.locator('#speed').click();
    await page.locator('#start').click();
    await page.waitForFunction(() => window.__game.state.phase === 'deploy');
    const deploying = await page.evaluate(() => {
        const g = window.__game;
        return {
            tick: g.state.tick,
            visible: g.visibleBoard().filter((u) => u.s === 1 && u.deployedRound === 1).length,
            opening: g.visibleBoard().map((u) => g.cdState(u).pct),
            boss: g
                .visibleBoard()
                .filter((u) => u.raidFor === g.localSide)
                .map((u) => [u.id, u.x, u.y, u.hp]),
        };
    });
    assert.equal(deploying.tick, 0);
    assert.ok(deploying.opening.every((pct) => pct >= 0 && pct <= 100));
    assert.ok(deploying.opening.some((pct) => pct > 0));
    assert.equal(deploying.visible, 0); // Raid deployment never reveals the other army.
    assert.deepEqual(deploying.boss, [[preparedBoss.id, 4, 3, 350]]);
    assert.equal(await page.locator('#start').isDisabled(), true);
    assert.equal(await page.locator('#shop').isVisible(), false);
    assert.equal(await page.locator('#bench').isVisible(), false);
    await page.waitForFunction(() => window.__game.state.phase === 'battle');
    const visibleRaid = await page.evaluate(() => {
        const g = window.__game;
        const units = g.visibleBoard();
        return {
            boss: units.filter((u) => u.raidFor === g.localSide).map((u) => [u.id, u.t, u.x, u.y]),
            otherArmy: units.some((u) => u.raidFor === null && u.s !== g.localSide),
        };
    });
    assert.deepEqual(visibleRaid, { boss: [[preparedBoss.id, 'bt', 4, 3]], otherArmy: false });
    assert.equal(await page.locator('#battleGold').isVisible(), true);
    console.log(
        'Prepared boss identity and position:',
        JSON.stringify({ preparedBoss, deploying, visibleRaid }),
    );
    assert.match(await page.locator('#enemyTeam').textContent(), /0\/5G/);
    assert.ok(Number.parseFloat(await page.locator('#clock').textContent()) > 10);
    await page.waitForFunction(
        () => window.__game.state.phase !== 'battle',
        {},
        { timeout: 25000 },
    );
    assert.ok(await page.evaluate(() => window.__game.state.tick > 0));
    const completion = page.locator('#tutorialGoal[data-stage="done"]');
    await completion.waitFor({ state: 'visible' });
    assert.equal(await page.locator('#tutorialExit').isHidden(), true);
    assert.equal(await completion.locator('.tutorial-countdown').isVisible(), true);
    await completion.waitFor({ state: 'hidden', timeout: 8000 });
    assert.equal(
        await page.evaluate(() => localStorage.getItem('janggimori.tutorial.completed')),
        '1',
    );
    assert.equal(
        await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight),
        true,
    );
    assert.deepEqual(errors, []);
    const live = await page.evaluate(() => window.__game.renderStats());
    assert.equal(live.imageTexUploadCount, ready.imageTexUploadCount);
    assert.equal(live.materialCount, ready.materialCount);
    assert.equal(live.sceneDraws, 1);
    const charges = await page.evaluate(async () => {
        const {
            STEP_MS,
            TICK_RATE,
            TIME,
            ATTACK_COST,
            MOVE_COST,
            gaugePct,
            moveReadyAtMs,
            spendCharge,
        } = await import('/src/game.js');
        const surplus = (MOVE_COST - ATTACK_COST) / 2;
        const g = window.__game;
        function resetTimingFixture() {
            g.reset(11, false, 7); // Isolate PvP charge behavior from the PvE rounds.
            g.state.augments = [[], []];
            g.state.augmentOffers = [[], []];
        }
        if (TICK_RATE !== 10 || STEP_MS !== 100) throw Error('Unexpected logical cadence');
        const atTick = (ms) => TIME.tickToMs(TIME.ceilTicks(ms));
        const firstCharges = [];
        for (const [type, spec] of Object.entries(g.types)) {
            if (type !== 'k' && spec.cost === 0) continue; // Bosses have their own raid cadence.
            resetTimingFixture();
            const single = g.unit(type, 0, 1, 4, 8);
            single.deployedRound = g.state.round;
            g.state.units = [single];
            g.startBattle();
            const opening = gaugePct(single);
            if (opening < 0 || opening > 100) throw Error('First charge outside 0–100%');
            const rolledMs = single.chargeDurationMs;
            const expectedMs = atTick(single.readyAtMs);
            while (!g.cdState(single).ready && g.state.timeMs < 3000) g.step();
            firstCharges.push({
                type,
                baseMs: spec.cooldownMs,
                rolledMs,
                opening,
                expectedMs,
                observedMs: g.state.timeMs,
            });
        }
        // First contacts are staggered per side without depending on roster iteration order.
        function openingSpread(reverse) {
            resetTimingFixture();
            const units = [0, 1].flatMap((side) =>
                ['p', 'r', 'h', 'e', 'c'].map((t, x) => {
                    const u = g.unit(t, side, 1, x, side ? 3 : 6);
                    u.deployedRound = g.state.round;
                    return u;
                }),
            );
            g.state.units = reverse ? units.slice().reverse() : units;
            g.startBattle();
            return units.map((u) => gaugePct(u));
        }
        const spread = openingSpread(false);
        const reversed = openingSpread(true);
        // A stationary attacker gets a fresh roll per action, with the same sequence on replay.
        function rookSequence() {
            resetTimingFixture();
            const s = g.state;
            const rook = g.unit('r', 0, 1, 4, 5, 'fire');
            rook.deployedRound = s.round;
            const target = g.unit('e', 1, 3, 4, 4, 'earth');
            s.units = [g.king(0), g.king(1), rook, target];
            g.startBattle();
            for (const u of s.units) if (u !== rook) u.readyAtMs = 20000;
            const rolls = [rook.chargeDurationMs];
            while (s.timeMs < 7000) {
                const deadline = rook.readyAtMs;
                const balance = gaugePct(rook, s.timeMs + STEP_MS);
                const expectedStart = Math.max(s.timeMs + STEP_MS, atTick(deadline));
                g.step();
                if (
                    rook.act?.kind === 'strike' &&
                    rook.act.mode === 'direct' &&
                    rook.act.startMs === s.timeMs
                ) {
                    if (
                        s.timeMs !== expectedStart ||
                        rook.act.hitMs !== s.timeMs + g.types.r.windupMs ||
                        Math.abs(gaugePct(rook) - (balance - ATTACK_COST)) > 0.1
                    )
                        throw Error('Rook did not honor windup or preserve its excess gauge');
                    rolls.push(rook.chargeDurationMs);
                } else if (rook.readyAtMs !== deadline)
                    throw Error('Rook rerolled before its next action');
            }
            return rolls;
        }
        const sequences = [rookSequence(), rookSequence()];
        resetTimingFixture();
        let s = g.state;
        const runner = g.unit('r', 0, 1, 4, 5);
        s.units = [g.king(0), g.king(1), runner];
        g.startBattle();
        s.tick = 20;
        runner.chargeDurationMs = 1000;
        runner.readyAtMs = s.timeMs;
        const q = { x: 4, y: 6 };
        if (!g.canStart(runner) || g.move(runner, q))
            throw Error('At 100% only an attack or counter may start');
        runner.readyAtMs -= (runner.chargeDurationMs * surplus) / ATTACK_COST;
        spendCharge(runner, 'strike');
        if (Math.abs(gaugePct(runner) - surplus) > 0.1)
            throw Error('A counter must preserve surplus');
        runner.readyAtMs = s.timeMs - runner.chargeDurationMs;
        if (gaugePct(runner) !== MOVE_COST || !g.cdState(runner).moveReady)
            throw Error('Charge must cap at the movement cost');
        runner.readyAtMs =
            s.timeMs -
            Math.round((runner.chargeDurationMs * (MOVE_COST - ATTACK_COST)) / ATTACK_COST);
        if (moveReadyAtMs(runner) !== s.timeMs || !g.move(runner, q) || gaugePct(runner) !== 0)
            throw Error('A move must consume the full gauge');
        resetTimingFixture();
        s = g.state;
        const defender = g.unit('e', 0);
        const enemy = g.unit('r', 1, 1, 4, 4);
        // Give the defender a legal attack at 100%, independently of its move gate.
        const target = g.unit('p', 1, 1, 7, 3);
        s.units = [g.king(0), g.king(1), defender, enemy, target];
        if (!g.place(defender, 4, 5)) throw Error('New elephant placement blocked');
        const before = g.cdState(defender);
        g.startBattle();
        // Align the hit with the defender's first attack tick regardless of the opening roll.
        const defenderFirstMs = 1000;
        defender.readyAtMs = defenderFirstMs;
        const enemyFirstMs = defenderFirstMs - g.types.r.windupMs;
        enemy.readyAtMs = enemyFirstMs;
        target.readyAtMs = 20000;
        while (s.timeMs + STEP_MS < enemyFirstMs) g.step();
        const noPrematureAction = g.visibleBoard().every((u) => !u.act);
        while (s.timeMs + STEP_MS < defenderFirstMs) g.step();
        const exposed = {
            hp: defender.hp,
            act: defender.act,
            progress: g.cdState(defender).progress,
        };
        const beforeReady = !defender.act && !g.canStart(defender);
        const attackingBeforeHit = [enemy.act?.kind, enemy.act?.mode];
        g.step();
        const firstActionMs = defender.act?.startMs;
        const hpAfterHit = defender.hp;

        resetTimingFixture();
        s = g.state;
        const survivor = g.unit('r', 0, 1, 0, 8);
        const bench = g.unit('h', 0);
        s.units = [g.king(0), g.king(1), survivor, bench];
        g.startBattle();
        // A controlled survivor with 500ms remaining when the PvP round ends.
        survivor.readyAtMs = 10500;
        const banked = g.king(0);
        banked.chargeDurationMs = 2000;
        const bankedPct = ATTACK_COST + surplus;
        banked.readyAtMs = 10000 - (banked.chargeDurationMs * surplus) / ATTACK_COST;
        while (s.phase === 'battle') g.step();
        if (gaugePct(banked) !== bankedPct) throw Error('Lost banked gauge in the shop');
        const benchCharge = g.cdState(bench);
        const survivingCharge = g.cdState(survivor);
        const survivorReadyAtMs = survivor.readyAtMs;
        if (!g.place(bench, 0, 9)) throw Error('Next round placement blocked');
        const reinforcementCharge = g.cdState(bench);
        const aiCharges = g.visibleBoard().filter((u) => u.s === 1);
        const secretCharges = s.units.filter(
            (u) => u.s === 1 && u.deployedRound === s.round && !u.dead && u.x !== null,
        );
        const preserved = g.visibleBoard().filter((u) => u.deployedRound !== s.round);
        const deadlines = preserved.map((u) => u.readyAtMs);
        const aiChargeZero = secretCharges.every((u) => g.cdState(u).progress === 0);
        g.startBattle();
        const survivorsPreserved =
            gaugePct(banked) === bankedPct &&
            preserved.every((u, i) => u.readyAtMs === deadlines[i]);
        const newcomers = g.visibleBoard().filter((u) => u.deployedRound === s.round);
        const newcomerPct = newcomers.map((u) => gaugePct(u));
        return {
            firstCharges,
            defenderFirstMs,
            sequences,
            spread,
            reversed,
            noPrematureAction,
            survivorsPreserved,
            newcomerPct,
            before,
            exposed,
            beforeReady,
            firstActionMs,
            attackingBeforeHit,
            hpAfterHit,
            benchCharge,
            survivingCharge,
            survivorReadyAtMs,
            reinforcementCharge,
            aiGeneralSurvived: aiCharges.some((u) => u.t === 'k'),
            aiReinforcements: secretCharges.length,
            aiChargeZero,
        };
    });
    console.log('Initial action charge scenarios:', JSON.stringify(charges));
    assert.equal(charges.firstCharges.length, 7);
    assert.ok(
        charges.firstCharges.every(
            ({ baseMs, rolledMs, expectedMs, observedMs }) =>
                baseMs % 100 === 0 &&
                Number.isInteger(rolledMs) &&
                Math.abs(rolledMs - baseMs) <= baseMs * 0.1 &&
                observedMs === expectedMs,
        ),
    );
    assert.ok(charges.firstCharges.some((row) => row.baseMs !== row.rolledMs));
    const [rolls, replay] = charges.sequences;
    assert.deepEqual(rolls, replay);
    assert.ok(rolls.length >= 7 && Math.min(...rolls) < 1000 && Math.max(...rolls) > 1000);
    assert.ok(rolls.every((ms) => Number.isInteger(ms) && ms >= 900 && ms <= 1100));
    assert.deepEqual(charges.spread, charges.reversed);
    for (const side of [0, 1]) {
        const sorted = charges.spread.slice(5 * side, 5 * side + 5).sort((a, b) => a - b);
        assert.ok(sorted.every((pct, i) => pct >= 20 * i - 0.1 && pct <= 20 * (i + 1) + 0.1));
    }
    assert.equal(charges.noPrematureAction, true);
    assert.equal(charges.survivorsPreserved, true);
    assert.ok(charges.newcomerPct.every((pct) => pct >= 0 && pct <= 100));
    assert.ok(charges.newcomerPct.some((pct) => pct > 0));
    assert.equal(charges.before.progress, 0);
    // Rook contact includes the lunge in its 300ms windup.
    assert.deepEqual(charges.attackingBeforeHit, ['strike', 'direct']);
    assert.equal(charges.exposed.hp, 250);
    assert.equal(charges.hpAfterHit, 210);
    assert.equal(charges.exposed.act, null);
    assert.ok(charges.exposed.progress > 0 && charges.exposed.progress < 1);
    assert.equal(charges.beforeReady, true);
    assert.equal(charges.firstActionMs, charges.defenderFirstMs);
    assert.equal(charges.benchCharge.progress, 0);
    assert.equal(charges.survivorReadyAtMs, 10500);
    assert.equal(charges.survivingCharge.remainingMs, 500);
    assert.equal(charges.reinforcementCharge.progress, 0);
    assert.equal(charges.reinforcementCharge.remainingMs, 800);
    assert.equal(charges.aiGeneralSurvived, true);
    assert.ok(charges.aiReinforcements > 0 && charges.aiChargeZero);

    await verifyRoundReport(page);
    const progression = await page.evaluate(async () => {
        const g = window.__game;
        const model = await import('/src/game.js');
        const { ELEMENT_IDS } = await import('/src/progression.js');
        g.reset(11);
        let state = g.state;
        const offered = [...state.augmentOffers[0]];
        const blocked = !g.buy(0, 0) && !g.chooseAugment(0, 'not-offered');
        g.startBattle();
        const startBlocked = state.phase === 'shop';
        const picked = g.chooseAugment(0, offered[0]);
        const duplicateRejected = !g.chooseAugment(0, offered[0]);
        // Arrange a deterministic PvP fixture to exercise effects without random offers.
        g.reset(11, false, 7);
        state = g.state;
        state.augments = [[], []];
        state.augmentOffers = [[], []];
        state.units = [g.king(0), g.king(1)];
        const add = (t, side, x, y, element) => {
            const u = g.unit(t, side, 1, x, y, element);
            u.deployedRound = state.round;
            state.units.push(u);
            return u;
        };
        const fire = add('r', 0, 0, 5, 'fire');
        const partner = add('p', 0, 1, 5, 'fire');
        add('r', 0, 2, 5, 'fire'); // Repeated types count as separate pieces.
        add('h', 0, null, null, 'fire'); // bench does not count
        const water = add('h', 0, 3, 5, 'water');
        const waterPartner = add('p', 0, 4, 5, 'water');
        const wood = add('p', 0, 5, 5, 'wood');
        add('h', 0, 6, 5, 'wood');
        const metal = add('h', 0, 7, 5, 'metal');
        add('p', 0, 8, 5, 'metal');
        const earth = add('r', 1, 0, 4, 'earth');
        add('p', 1, 1, 4, 'earth');
        const counts = model.synergyCounts(0);
        g.startBattle();
        const firstWater = g.cdState(water);
        const firstWaterBase = model.actionCooldownMs(water);
        // Same type, different element: only the matching pawn gets each effect.
        if (
            model.attackDamage(partner, g.king(1)) !== 39 ||
            model.attackDamage(waterPartner, g.king(1)) !== 30 ||
            model.actionCooldownMs(partner) !== 1200 ||
            model.actionCooldownMs(waterPartner) !== 1091 ||
            model.attackDamage(g.king(0), g.king(1)) !== 25
        )
            throw Error('A synergy must apply only to its own element');
        const dmg = model.attackDamage(fire, earth);
        const counter = model.attackDamage(metal, g.king(1), true);
        const noCounterBonus = model.attackDamage(metal, g.king(1));
        wood.hp = 50;
        for (let i = 0; i < 10; i++) model.regenerate(wood);
        const healed = wood.hp;
        partner.hp = 0;
        partner.dead = true;
        const freeze =
            state.roundSynergies[0].fire === 3 &&
            model.synergyCounts(0).fire === 2 &&
            model.attackDamage(fire, earth) === dmg;
        // One water type dies after the round has started; a surviving charge remains intact.
        waterPartner.hp = 0;
        waterPartner.dead = true;
        state.tick = 100;
        water.readyAtMs = state.timeMs + 500;
        const preserved = g.cdState(water);
        model.endRound();
        const afterRound = g.cdState(water);
        g.startBattle();
        const afterNext = g.cdState(water);
        const nextCooldown = model.actionCooldownMs(water);
        const newCharge = () => {
            model.chargeAction(water);
            return g.cdState(water);
        };
        const recharged = newCharge();
        g.reset(11, false, 7);
        state = g.state;
        state.augments = [[], []];
        state.augmentOffers = [['fusion'], []];
        g.chooseAugment(0, 'fusion');
        // Mixed-element same-type pieces still merge and the chosen on-board anchor keeps its element.
        state.units = [g.king(0), g.king(1)];
        // Buy in reverse board order and keep the left piece through the comparison UI.
        add('p', 0, 1, 5, 'fire');
        const anchor = add('p', 0, 0, 5, 'wood');
        add('p', 0, null, null, 'water');
        g.resolveMerges(0);
        g.renderUI();
        const firstCandidate = document.querySelector('#mergeMsg button');
        if (Number(firstCandidate.dataset.mergeId) !== anchor.id) throw Error('Wrong merge order');
        firstCandidate.click();
        const merge =
            !g.pending &&
            document.querySelector('#start small')?.textContent.includes('무료 리롤') &&
            anchor.star === 2 &&
            anchor.element === 'wood' &&
            anchor.hp === 250;
        const gold = state.gold[0];
        const awarded = model.rerollCost(0) === 0 && document.querySelector('#reroll.free-reroll');
        document.querySelector('#reroll').click();
        const free = !!awarded && !document.querySelector('#start small') && state.gold[0] === gold;
        const paid = model.rerollCost(0) === 2 && g.reroll(0) && state.gold[0] === gold - 2;
        const elementOffers = state.shops[0].every((offer) => ELEMENT_IDS.includes(offer.element));
        state.augmentOffers[0] = ['supply'];
        g.chooseAugment(0, 'supply');
        state.shops[0][0] = { t: 'p', element: 'fire' };
        const beforeRecruit = state.gold[0];
        const freeRecruit =
            model.buyCost(0, 'p') === 0 &&
            g.buy(0, 0) &&
            state.gold[0] === beforeRecruit &&
            model.buyCost(0, 'p') === 1;
        return {
            blocked,
            startBlocked,
            picked,
            duplicateRejected,
            counts,
            firstWater,
            moveCost: model.MOVE_COST,
            firstWaterBase,
            dmg,
            counter,
            noCounterBonus,
            healed,
            freeze,
            preserved,
            afterRound,
            afterNext,
            nextCooldown,
            recharged,
            free,
            paid,
            elementOffers,
            merge,
            freeRecruit,
        };
    });
    console.log('Progression scenarios:', JSON.stringify(progression));
    assert.ok(
        progression.blocked &&
            progression.startBlocked &&
            progression.picked &&
            progression.duplicateRejected,
    );
    assert.deepEqual(progression.counts, { fire: 3, water: 2, wood: 2, earth: 0, metal: 2 });
    assert.equal(progression.firstWaterBase, 727);
    assert.ok(Math.abs(progression.firstWater.durationMs - progression.firstWaterBase) <= 72);
    assert.ok(progression.firstWater.pct >= 0 && progression.firstWater.pct <= 100);
    assert.ok(
        Math.abs(
            progression.firstWater.progress * progression.moveCost - progression.firstWater.pct,
        ) < 0.1,
    );
    assert.equal(progression.dmg, 39); // 40 * 1.30 * 0.75, rounded once.
    assert.equal(progression.counter, 38); // 25 * 1.50, rounded once.
    assert.equal(progression.noCounterBonus, 25);
    assert.equal(progression.healed, 54); // 100 HP * 4% per second.
    assert.ok(progression.freeze);
    assert.deepEqual(progression.afterRound, progression.preserved);
    assert.deepEqual(progression.afterNext, progression.preserved);
    assert.equal(progression.nextCooldown, 800);
    assert.ok(Math.abs(progression.recharged.durationMs - 800) <= 80);
    assert.equal(progression.recharged.progress, 0);
    assert.ok(
        progression.free &&
            progression.paid &&
            progression.elementOffers &&
            progression.merge &&
            progression.freeRecruit,
    );

    const quake = await page.evaluate(() => {
        const g = window.__game;
        function strike(side, stars, mergeFirst = false) {
            // Both rook and elephant augments are offered. The AI takes Rescue.
            g.reset(1, false, 5);
            const s = g.state;
            const elephant = g.unit('e', side, 1, 2, side ? 3 : 6, 'fire');
            const target = g.unit('e', 1 - side, 1, 4, side ? 6 : 3, 'water');
            const adjacent = g.unit('r', 1 - side, 1, 5, target.y, 'metal');
            s.units = [g.king(0), g.king(1), elephant, target, adjacent];
            function merge() {
                for (let tier = 1; tier < stars; tier++) {
                    for (let i = 0; i < 2; i++)
                        s.units.push(g.unit('e', side, tier, null, null, 'fire'));
                    g.resolveMerges(side);
                }
            }
            if (mergeFirst) merge();
            document.querySelector('#augmentChoices [data-augment="quake"]').click();
            if (!mergeFirst) merge();
            if (!s.augments[0].includes('quake') || s.augments[1].includes('quake'))
                throw Error('Quake must belong only to the side that chose it');
            g.startBattle();
            for (const u of s.units) if (u !== elephant) u.readyAtMs = 10000;
            const hp = target.hp,
                nearbyHp = adjacent.hp;
            while (target.hp === hp && s.timeMs < 3000 && s.phase === 'battle') g.step();
            return [elephant.star, elephant.hp, hp - target.hp, nearbyHp - adjacent.hp];
        }
        return [strike(0, 1), strike(0, 2), strike(0, 3, true), strike(1, 2), strike(1, 3)];
    });
    assert.deepEqual(quake, [
        [1, 250, 40, 0],
        [2, 625, 80, 40],
        [3, 1563, 160, 160],
        [2, 625, 80, 0],
        [3, 1563, 160, 0],
    ]);

    const locomotive = await page.evaluate(() => {
        const g = window.__game;
        function charge(star, selected, rearSide = 1) {
            g.reset(1, false, 5);
            const s = g.state;
            const rook = g.unit('r', 0, star, 1, 5, 'fire');
            const front = g.unit('e', 1, 1, 4, 5, 'wood');
            const rear = g.unit('p', rearSide, 1, 5, 5, 'metal');
            s.units = [g.king(0), g.king(1), rook, front, rear];
            const choice = selected ? 'locomotive' : 'quake';
            document.querySelector('#augmentChoices [data-augment="' + choice + '"]').click();
            g.startBattle();
            for (const u of s.units) u.readyAtMs = u === rook ? 100 : 40000;
            g.step();
            if (rook.act?.kind !== 'strike' || rook.act.mode !== 'direct' || rook.act.hitMs !== 400)
                throw Error('Rook travel must fit within the 300ms attack');
            // Isolate one charge so a follow-up cannot masquerade as collision damage.
            rook.readyAtMs = 40000;
            let launched = false;
            while (s.phase === 'battle' && s.timeMs < 2500) {
                g.step();
                launched ||= front.act?.kind === 'airborne';
                const cells = g.visibleBoard().map((u) => [u.x, u.y].join());
                if (new Set(cells).size !== cells.length) throw Error('Rook charge stacked pieces');
            }
            return [rook.x, rook.y, front.hp, launched, rear.hp];
        }
        return [
            charge(1, true),
            charge(2, false),
            charge(2, true),
            charge(3, true),
            charge(3, true, 0),
        ];
    });
    assert.deepEqual(locomotive, [
        [1, 5, 210, false, 100],
        [1, 5, 170, false, 100],
        [4, 5, 170, true, 100],
        [4, 5, 90, true, 20],
        [4, 5, 90, true, 100],
    ]);

    const trainCombo = await page.evaluate(async () => {
        const g = window.__game;
        const { bossFor } = await import('/src/game.js');
        function fixture(round, x, y, star) {
            g.reset(11, false, round);
            const s = g.state;
            s.augmentOffers = [[], []];
            s.augments = [['breakthrough', 'locomotive'], []];
            const rook = g.unit('r', 0, star, x, y, 'fire');
            s.units = [g.king(0), g.king(1), ...s.units.filter((v) => v.raidFor != null), rook];
            return { s, rook };
        }
        const { s, rook } = fixture(7, 1, 5, 3);
        s.units.push(g.unit('p', 1, 1, 4, 5, 'wood'), g.unit('e', 1, 1, 5, 5, 'metal'));
        g.startBattle();
        for (const v of s.units) v.readyAtMs = v === rook ? 100 : 40000;
        while (s.timeMs < 900) g.step();
        const followUp = [rook.x, rook.act?.critical, rook.act?.pattern];
        const raids = [1, 2, 3].map((round) => {
            const { s, rook } = fixture(round, 4, 4, 2);
            const boss = bossFor(0);
            g.startBattle();
            for (const v of s.units) v.readyAtMs = v === rook || v === boss ? 100 : 40000;
            g.step();
            const due = boss.act?.hitMs;
            if (!due) throw Error('Expected boss windup');
            while (s.timeMs < 400) g.step();
            if (boss.act?.kind !== 'airborne' || rook.y !== 3 || rook.x !== 4)
                throw Error('Rook did not displace boss');
            while (s.timeMs < due) g.step();
            return s.fx.some((e) => e.kind === 'raidImpact' && e.sourceId === boss.id);
        });
        return { followUp, raids };
    });
    assert.deepEqual(trainCombo, {
        followUp: [4, true, 'locomotive'],
        raids: [false, false, false],
    });

    const unitTactics = await page.evaluate(async () => {
        const { resetCharge } = await import('/src/game.js');
        const { actionPhase } = await import('/src/action-display.js');
        const g = window.__game;
        function reset(owned) {
            g.reset(11, false, 4);
            const s = g.state;
            s.augments = [owned, []];
        }
        function battle(...units) {
            const s = g.state;
            s.units = [g.king(0), g.king(1), ...units];
            g.startBattle();
            for (const u of s.units) u.readyAtMs = 40000;
            return s;
        }
        function advance(s, until) {
            while (s.phase === 'battle' && s.timeMs < until) g.step();
        }
        function contactPriority() {
            reset([]);
            const pawn = g.unit('p', 0, 1, 4, 5, 'fire');
            const rook = g.unit('r', 0, 1, 0, 4, 'fire');
            const target = g.unit('r', 1, 2, 4, 4, 'wood');
            const late = g.unit('p', 0, 1, 5, 4, 'fire');
            const s = battle(pawn, rook, target, late);
            pawn.readyAtMs = rook.readyAtMs = 100;
            target.readyAtMs = late.readyAtMs = 200;
            advance(s, 200);
            const strike = rook.act;
            if (
                strike?.kind !== 'strike' ||
                strike.mode !== 'direct' ||
                strike.hitMs !== 400 ||
                strike.pattern !== 'normal' ||
                [
                    'effect',
                    'windupStartMs',
                    'impactMs',
                    'contactMs',
                    'target',
                    'attackerId',
                    'quake',
                    'locomotive',
                    'result',
                    'endMs',
                ].some((key) => key in strike)
            )
                throw Error('A pending strike must have one target and one contact deadline');
            if (
                pawn.act?.targetId !== target.id ||
                rook.act?.targetId !== target.id ||
                !g.cdState(target).ready ||
                g.canStart(target) ||
                late.act
            )
                throw Error('Charge must continue but block new attacks against the recipient');
            advance(s, 300);
            if (pawn.act?.result !== 'return' || target.act || late.act || g.canStart(target))
                throw Error('The first hit must not release a second pending hit');
            advance(s, 400);
            if (
                rook.act !== strike ||
                strike.kind !== 'strike' ||
                strike.startMs !== 100 ||
                strike.hitMs !== 400 ||
                !(strike.endMs > strike.hitMs)
            )
                throw Error('Return must finish the same strike and retain its original hit time');
            if (rook.act?.result !== 'return' || target.act?.targetId !== late.id || late.act)
                throw Error('Recipient must act before a fresh attack on the last contact tick');
        }
        function guardPriority(pinned) {
            reset([]);
            const guard = g.unit('g', 0, 1, 3, 7, 'fire');
            const ally = g.unit('p', 0, 1, 4, 7, 'wood');
            const rook = g.unit('r', 1, 1, 4, 6, 'fire');
            const flank = g.unit('r', 1, 1, 3, 4, 'wood');
            const s = battle(guard, ally, rook, flank);
            const hp = rook.hp;
            rook.readyAtMs = 100;
            if (pinned) flank.readyAtMs = 200;
            guard.readyAtMs = 300;
            advance(s, 400);
            if (
                pinned
                    ? flank.act?.targetId !== guard.id || rook.hp !== hp || g.canStart(guard)
                    : guard.act?.kind !== 'strike' ||
                      guard.act.mode !== 'counter' ||
                      guard.act.targetId !== rook.id ||
                      guard.act.hitMs !== s.timeMs ||
                      rook.hp >= hp
            )
                throw Error('Only a free guard can counter at the attack contact');
        }
        contactPriority();
        guardPriority(false);
        guardPriority(true);
        function judgment(star, escape = false) {
            reset(['guardian', 'judgment']);
            const guard = g.unit('g', 0, star, 3, 7, 'fire');
            const ally = g.unit('p', 0, 1, 4, 7, 'wood');
            // An adjacent attack leaves one full move between recovery and the bolt.
            const rook = g.unit('r', 1, 2, 4, 6, 'fire');
            const rear = g.unit('p', 1, 2, 5, 6, 'metal');
            const s = battle(guard, ally, rook, rear);
            const hp = rook.hp,
                adjacent = rear.hp;
            guard.readyAtMs = rook.readyAtMs = 100;
            advance(s, 400);
            const defender = s.currentRound.sides[0].units.find((u) => u.id === guard.id);
            if (
                defender.protections !== 1 ||
                defender.counters !== 0 ||
                rook.hp !== hp ||
                ally.hp !== 20 ||
                s.judgments.length ||
                guard.act?.kind !== 'strike' ||
                guard.act.mode !== 'counter' ||
                guard.act.targetId !== rook.id ||
                guard.act.hitMs !== 600 ||
                'attackerId' in guard.act ||
                'contactMs' in guard.act ||
                rook.act?.result !== 'return' ||
                actionPhase(rook.act, 600) !== 0 ||
                actionPhase(rook.act, 700) <= 0 ||
                actionPhase(rook.act, 800) !== 1
            )
                throw Error('Counter damage and healing must wait for the guard to make contact');
            advance(s, 600);
            const mark = s.judgments[0];
            const counter = star === 2 ? 60 : 120;
            if (
                defender.protections !== 1 ||
                defender.counters !== 1 ||
                !defender.support.some(
                    (r) =>
                        r.id === ally.id &&
                        r.attempts === 1 &&
                        r.hits === 1 &&
                        r.healed === (star === 2 ? 10 : 20),
                ) ||
                mark?.startMs !== 600 ||
                mark.endMs !== 1100 ||
                mark.x !== 4 ||
                mark.y !== 6 ||
                mark.cells.length !== (star === 2 ? 1 : 5) ||
                hp - rook.hp !== counter ||
                ally.hp !== (star === 2 ? 30 : 40) ||
                !s.fx.some((e) => e.kind === 'counter' && e.timeMs === 600)
            )
                throw Error('Counter, healing and fixed warning must coincide');
            if (escape) {
                advance(s, 800);
                if (rook.act) throw Error('The rook must finish attack recovery before escaping');
                rook.readyAtMs = s.timeMs;
                const safe = { x: 2, y: 6 };
                if (g.move(rook, safe)) throw Error('100% charge must not fund an escape');
                resetCharge(rook);
                if (!g.move(rook, safe) || rook.x !== 4 || rook.y !== 6)
                    throw Error('Escape must start at full charge and retain the original square');
            }
            advance(s, 1000);
            if (
                (escape && (rook.x !== 2 || rook.y !== 6)) ||
                hp - rook.hp !== counter ||
                rear.hp !== adjacent ||
                s.fx.some((e) => e.kind === 'judgment')
            )
                throw Error('Judgment hit before the end of its warning');
            advance(s, 1100);
            const bolt = s.fx.filter((e) => e.kind === 'judgment');
            if (
                s.judgments.length ||
                bolt.length !== 1 ||
                bolt[0].x !== 4 ||
                bolt[0].y !== 6 ||
                JSON.stringify(mark.cells) !== JSON.stringify(bolt[0].cells) ||
                (rook.act?.kind === 'airborne') === escape
            )
                throw Error('Judgment must land once on the marked cells');
            return [ally.hp, hp - rook.hp, adjacent - rear.hp];
        }
        function steppingStone() {
            reset(['steppingStone']);
            const horse = g.unit('h', 0, 2, 2, 6, 'fire');
            const bridge = g.unit('r', 0, 1, 3, 4, 'wood');
            const enemy = g.unit('e', 1, 1, 5, 3, 'metal');
            const s = battle(horse, bridge, enemy);
            const moves = () => g.legal(horse, g.occ());
            const normal = g.legal({ ...horse, star: 1 }, g.occ()).filter((q) => !q.v);
            // Either blocked leg must invalidate the relay.
            for (const [x, y] of [
                [2, 5],
                [4, 4],
            ]) {
                s.units.push(g.unit('p', 1, 1, x, y, 'wood'));
                if (moves().some((q) => q.v === enemy)) throw Error('Horse crossed a blocked leg');
                s.units.pop();
            }
            if (
                JSON.stringify(moves().filter((q) => !q.v)) !== JSON.stringify(normal) ||
                !moves().some((q) => q.v === enemy && q.via?.id === bridge.id)
            )
                throw Error('Expected an attack-only horse relay');
            horse.readyAtMs = 100;
            advance(s, 100);
            const via = horse.act?.via?.id === bridge.id;
            horse.readyAtMs = 40000;
            advance(s, 2000);
            return [via, enemy.hp, horse.x, horse.y, bridge.x, bridge.y];
        }
        function fragments(star) {
            reset(['fragmentation']);
            const cannon = g.unit('c', 0, star, 4, 7, 'fire');
            const screen = g.unit('p', 0, 1, 4, 5, 'metal');
            const target = g.unit('e', 1, 1, 4, 3, 'fire');
            const near = g.unit('e', 1, 1, 5, 3, 'wood');
            const s = battle(cannon, screen, target, near);
            cannon.readyAtMs = 100;
            g.step();
            target.x = 3; // Dodge the main shot, but stay in its eight neighbouring cells.
            advance(s, 600);
            const shots = s.fragments;
            const cells = new Set(shots.map((f) => f.x + ',' + f.y));
            if (
                cells.size !== shots.length ||
                cells.has('3,3') ||
                !cells.has('5,3') ||
                shots.some(
                    (f) =>
                        Math.max(Math.abs(f.x - 4), Math.abs(f.y - 3)) !== 1 ||
                        f.endMs - f.startMs !== 500,
                )
            )
                throw Error(
                    'Split salvo must prefer other enemies, then distinct empty neighbours',
                );
            if (star === 3) near.x = 7; // The projectile must not home after launch.
            advance(s, 1200);
            return [cells.size, target.hp, near.hp, s.fragments.length];
        }
        function reinforcements() {
            reset(['reinforcements']);
            const parent = g.unit('p', 0, 3, 4, 5, 'wood');
            const rook = g.unit('r', 1, 1, 4, 3, 'fire');
            const flank = g.unit('r', 1, 1, 1, 5, 'water');
            const s = battle(parent, rook, flank);
            const children = () => s.units.filter((u) => u.summoned && !u.dead);
            function defeat(pawn, attacker) {
                // Isolate each death and let the actual attack, capture and deployment finish.
                pawn.hp = 1;
                const board = g.occ();
                const dest = g.legal(attacker, board).find((q) => q.v === pawn);
                if (!dest) throw Error('Reinforcement fixture needs an open file');
                attacker.readyAtMs = s.timeMs;
                if (!g.beginAttack(attacker, dest)) throw Error('Reinforcement attack blocked');
                attacker.readyAtMs = 40000;
                advance(s, s.timeMs + 1300);
                for (const u of children()) u.readyAtMs = 40000;
            }
            defeat(parent, rook);
            const pair = children();
            for (const u of pair) defeat(u, u.x === 4 ? rook : flank);
            const small = children();
            if (small.some((u) => u.element !== 'wood' || u.t !== 'p'))
                throw Error('Wrong reinforcement type or element');
            advance(s, 10000);
            return [
                pair.map((u) => u.star),
                small.map((u) => u.star),
                s.units.some((u) => u.summoned),
            ];
        }
        return {
            pawns: reinforcements(),
            guard: [judgment(2), judgment(3), judgment(3, true)],
            horse: steppingStone(),
            cannon: [fragments(2), fragments(3)],
        };
    });
    assert.deepEqual(unitTactics, {
        pawns: [[2, 2], [1, 1, 1, 1], false],
        guard: [
            [30, 120, 0],
            [40, 300, 180],
            [40, 120, 180],
        ],
        horse: [true, 200, 2, 6, 3, 4],
        cannon: [
            [2, 250, 150, 0],
            [5, 250, 250, 0],
        ],
    });

    const raid = await page.evaluate(async () => {
        const g = window.__game;
        const model = await import('/src/game.js');
        const { raidRewardGold } = await import('/src/raid.js');
        function fixture() {
            g.reset(11);
            const s = g.state;
            s.augments = [[], []];
            s.augmentOffers = [[], []];
            const rook = g.unit('r', 0, 1, 4, 5, 'fire');
            const remote = g.unit('r', 1, 1, 4, 4, 'earth');
            s.units = [
                g.king(0),
                g.king(1),
                ...s.units.filter((u) => u.raidFor != null),
                rook,
                remote,
            ];
            rook.hp = 140;
            g.startBattle();
            const boss = model.bossFor(0);
            const otherBoss = model.bossFor(1);
            for (const u of s.units) if (u !== rook) u.readyAtMs = 40000;
            return { s, rook, remote, boss, otherBoss, gold: [...s.gold] };
        }
        const full = fixture();
        const { s, rook, remote, boss, otherBoss, gold } = full;
        remote.y = rook.y;
        const isolated =
            model.occFor(rook)[model.key(rook.x, rook.y)] === rook &&
            model.occFor(remote)[model.key(remote.x, remote.y)] === remote &&
            !g.visibleBoard().includes(remote);
        const steps = [];
        let hp = boss.hp;
        while (!s.raid[0].done && s.tick < 150) {
            g.step();
            if (boss.hp !== hp) {
                hp = boss.hp;
                steps.push([hp, s.raid[0].rewardGold, s.gold[0] - gold[0]]);
            }
        }
        if (!s.raid[0].done) throw Error('Local boss was not defeated');
        const finishedAt = s.tick;
        const waiting = s.phase === 'battle' && !s.raid[1].done;
        const frozen = JSON.stringify(rook);
        while (s.phase === 'battle' && s.tick < 301) {
            if (JSON.stringify(rook) !== frozen) throw Error('Finished arena changed');
            g.step();
        }
        const fullResult = {
            isolated,
            steps,
            finishedAt,
            waiting,
            otherBossHp: otherBoss.hp,
            phase: s.phase,
            round: s.round,
            ticks: s.tick,
            gold: s.gold[0] - gold[0],
            restored: [rook.x, rook.y, rook.hp, remote.x, remote.y, remote.hp],
            bossesRemoved: !s.units.includes(boss) && !s.units.includes(otherBoss),
            nextBosses: [0, 1].map((side) => {
                const next = model.bossFor(side);
                return [next.t, next.hp, next.x, next.y, !!next.act];
            }),
        };

        const partial = fixture();
        const p = partial.s;
        while (partial.boss.hp > 230 && p.tick < 150) g.step();
        if (partial.boss.hp !== 230) throw Error('Partial reward fixture failed');
        partial.rook.readyAtMs = 40000;
        partial.rook.act = null;
        const beforeTimeout = {
            earned: p.raid[0].rewardGold,
            gold: p.gold[0] - partial.gold[0],
        };
        g.renderUI();
        const layer = document.getElementById('goldFxLayer');
        const raidGoldFx = {
            receipts: p.goldReceipts[0].map((r) => [r.source, r.amount]),
            coins: layer.querySelectorAll('.gold-flight-coin[data-source="raid"]').length,
            chip: layer.querySelector('.gold-gain-chip')?.textContent,
            wallet: document.getElementById('battleGold').textContent,
            hidden: document.getElementById('battleGold').hidden,
        };
        const fxCount = layer.childElementCount;
        g.renderUI();
        raidGoldFx.once = fxCount === layer.childElementCount;
        // One real slam before timeout. Both survivors keep the damage, not the raid positions.
        partial.boss.y = 7;
        partial.rook.y = 6;
        partial.boss.readyAtMs = p.timeMs;
        while (partial.rook.hp === 140 && p.tick < 150) g.step();
        partial.boss.readyAtMs = 40000;
        while (p.phase === 'battle' && p.tick < 301) g.step();
        const timeout = {
            ...beforeTimeout,
            survivors: [partial.rook.y, partial.rook.hp, g.king(0).hp],
            ticks: p.tick,
            round: p.round,
            finalGold: p.gold[0] - partial.gold[0],
        };
        g.renderUI();
        const incomeFx = {
            receipts: p.goldReceipts[0].map((r) => [r.source, r.amount]),
            chip: layer.querySelector('.gold-gain-chip[data-source="income"]')?.textContent,
            wallet: document.getElementById('gold').textContent,
            battleWalletHidden: document.getElementById('battleGold').hidden,
        };

        const failure = fixture();
        const f = failure.s;
        while (failure.boss.hp > 270 && f.tick < 150) g.step();
        if (failure.boss.hp !== 270) throw Error('Failure reward fixture failed');
        failure.rook.readyAtMs = 40000;
        failure.rook.act = null;
        const general = g.king(0);
        general.hp = 20;
        general.y = 4; // Isolated fixture: stand in the actual boss slam.
        failure.boss.readyAtMs = f.timeMs;
        while (!f.raid[0].done && f.tick < 150) g.step();
        if (!f.raid[0].done) throw Error('General death fixture failed');
        const failed = {
            dead: general.dead,
            waitingHp: general.hp,
            won: f.raid[0].won,
            earned: f.raid[0].rewardGold,
            earnedGold: f.gold[0] - failure.gold[0],
            stillBattle: f.phase === 'battle',
        };
        // Let the other arena end by a real attack, before the shared cap.
        failure.otherBoss.hp = 1;
        failure.remote.readyAtMs = f.timeMs;
        while (f.phase === 'battle' && f.tick < 301) g.step();
        const early = {
            ...failed,
            ticks: f.tick,
            round: f.round,
            phase: f.phase,
            general: [general.x, general.y, general.hp, general.dead],
            gold: f.gold[0] - failure.gold[0],
        };
        const boundaries = [350, 550, 750, 613].map((maxHp) =>
            Array.from({ length: 5 }, (_, i) => {
                const damage = Math.ceil((maxHp * (i + 1)) / 5);
                return [
                    raidRewardGold(maxHp, maxHp - damage + 1),
                    raidRewardGold(maxHp, maxHp - damage),
                ];
            }),
        );
        const schedule = Array.from({ length: 12 }, (_, i) => model.raidSpec(i + 1)?.type ?? null);
        return { schedule, full: fullResult, timeout, early, boundaries, raidGoldFx, incomeFx };
    });
    console.log('Raid time, milestone gold, isolation and restore:', JSON.stringify(raid));
    assert.deepEqual(raid.schedule, [
        'bt',
        'bb',
        'bg',
        null,
        null,
        'bt',
        null,
        null,
        'bb',
        null,
        null,
        'bg',
    ]);
    assert.equal(raid.full.isolated, true);
    assert.deepEqual(raid.full.steps, [
        [310, 0, 0],
        [270, 1, 1],
        [230, 1, 1],
        [190, 2, 2],
        [150, 2, 2],
        [110, 3, 3],
        [70, 4, 4],
        [30, 4, 4],
        [0, 5, 5],
    ]);
    assert.ok(raid.full.finishedAt < 150 && raid.full.waiting);
    assert.equal(raid.full.otherBossHp, 350);
    assert.equal(raid.full.phase, 'shop');
    assert.equal(raid.full.round, 2);
    assert.equal(raid.full.ticks, 300);
    assert.equal(raid.full.gold, 11);
    assert.deepEqual(raid.full.restored, [4, 5, 140, 4, 4, 175]);
    assert.equal(raid.full.bossesRemoved, true);
    assert.deepEqual(raid.full.nextBosses, [
        ['bb', 550, 4, 3, false],
        ['bb', 550, 4, 6, false],
    ]);
    assert.deepEqual(raid.raidGoldFx.receipts, [['raid', 1]]);
    assert.ok(raid.raidGoldFx.coins >= 4 && raid.raidGoldFx.once);
    assert.equal(raid.raidGoldFx.chip, '보스 +1G');
    assert.equal(raid.raidGoldFx.wallet, '11G');
    assert.equal(raid.raidGoldFx.hidden, false);
    assert.deepEqual(raid.incomeFx.receipts, [
        ['raid', 1],
        ['income', 6],
    ]);
    assert.equal(raid.incomeFx.chip, '수입 +6G');
    assert.equal(raid.incomeFx.wallet, '17G');
    assert.equal(raid.incomeFx.battleWalletHidden, true);
    assert.deepEqual(raid.timeout, {
        survivors: [5, 105, 465],
        earned: 1,
        gold: 1,
        ticks: 300,
        round: 2,
        finalGold: 7,
    });
    assert.equal(raid.early.dead, true);
    assert.equal(raid.early.waitingHp, 0);
    assert.equal(raid.early.won, false);
    assert.equal(raid.early.earned, 1);
    assert.equal(raid.early.earnedGold, 1);
    assert.equal(raid.early.stillBattle, true);
    assert.ok(raid.early.ticks < 300);
    assert.equal(raid.early.round, 2);
    assert.equal(raid.early.phase, 'shop');
    assert.deepEqual(raid.early.general, [4, 8, 1, false]);
    assert.equal(raid.early.gold, 7);
    assert.deepEqual(
        raid.boundaries,
        Array.from({ length: 4 }, () => [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 4],
            [4, 5],
        ]),
    );

    // A real telegraph resolves once, regardless of whether its marked cells are occupied.
    const strikeCases = await page.evaluate(async () => {
        const { motion } = await import('/src/strike.js');
        const { actionDisplay } = await import('/src/action-display.js');
        const g = window.__game;
        const model = await import('/src/game.js');
        const { drawBoard, visual } = await import('/src/render.js');
        const { viewState } = await import('/src/view-state.js');
        const results = [];
        for (const escape of [false, true]) {
            g.reset(11);
            g.setSkin('cute');
            const s = g.state;
            s.augments = [[], []];
            s.augmentOffers = [[], []];
            s.units = [g.king(0), g.king(1), ...s.units.filter((u) => u.raidFor != null)];
            const rook = g.unit('r', 0, 1, null, null, 'fire');
            s.units.push(rook);
            if (!g.place(rook, 4, 5)) throw Error('Raid fixture placement failed');
            g.startBattle();
            const boss = model.bossFor(0);
            for (const u of s.units) if (u !== boss) u.readyAtMs = 20000;
            const hp = rook.hp;
            const spec = g.types[boss.t];
            if (spec.cooldownMs !== 1500 || spec.windupMs !== 1000 || spec.strikeMs !== 300)
                throw Error('Unexpected turtle timing');
            const atTick = (ms) => model.TIME.tickToMs(model.TIME.ceilTicks(ms));
            const checkPeriod = () => {
                if (Math.abs(boss.chargeDurationMs - spec.cooldownMs) > spec.cooldownMs * 0.1)
                    throw Error('Invalid boss cooldown roll');
            };
            checkPeriod();
            const initialDeadline = model.moveReadyAtMs(boss);
            if (model.gaugePct(boss) > model.ATTACK_COST || initialDeadline <= boss.readyAtMs)
                throw Error('A fresh boss must still charge before approaching');
            while (s.timeMs < initialDeadline) {
                if (boss.act) throw Error('The boss moved before reaching the movement threshold');
                g.step();
            }
            if (
                boss.act?.kind !== 'move' ||
                boss.act.startMs !== atTick(initialDeadline) ||
                boss.y !== 3 ||
                model.gaugePct(boss) !== 0
            )
                throw Error('Approach must spend full charge without vacating the origin');
            checkPeriod();
            const approachDeadline = atTick(boss.readyAtMs);
            const carried = model.gaugePct(boss, approachDeadline) - model.ATTACK_COST;
            while (boss.act?.kind !== 'strike' && s.tick < 60) g.step();
            if (
                motion(boss.act, s.timeMs)?.kind !== 'windup' ||
                s.timeMs !== approachDeadline ||
                boss.y !== 4 ||
                Math.abs(model.gaugePct(boss) - carried) > 0.1
            )
                throw Error('The boss must attack at 100% and retain any excess charge');
            checkPeriod();
            const strike = boss.act;
            const { cells, launchMs, hitMs: deadline } = strike;
            const readyAtMs = boss.readyAtMs;
            const cast = actionDisplay(boss);
            if (
                !cast.cast ||
                cast.progress !== 0 ||
                cast.remainingMs !== spec.windupMs + spec.strikeMs ||
                launchMs !== s.timeMs + spec.windupMs ||
                deadline !== launchMs + spec.strikeMs ||
                boss.readyAtMs !== readyAtMs
            )
                throw Error('Turtle must commit one action and show time to impact');
            if (!cells.some(([x, y]) => x === rook.x && y === rook.y))
                throw Error('Rook was not targeted');
            if (escape) {
                const safe = model
                    .legal(rook, model.occFor(rook))
                    .find((q) => !q.v && !cells.some(([x, y]) => q.x === x && q.y === y));
                model.resetCharge(rook);
                if (!safe || !g.move(rook, safe) || rook.x !== 4 || rook.y !== 5)
                    throw Error('A dodge must begin without instantly changing squares');
                rook.readyAtMs = 20000;
            }
            const rookDeadline = rook.readyAtMs;
            while (s.timeMs < launchMs && s.tick < 100) g.step();
            if (
                boss.act !== strike ||
                motion(strike, s.timeMs).kind !== 'attack' ||
                boss.readyAtMs !== readyAtMs ||
                actionDisplay(boss).remainingMs !== spec.strikeMs ||
                rook.hp !== hp
            )
                throw Error('Boss launch must preserve the committed cooldown and delay damage');
            while (s.timeMs < deadline && s.tick < 100) g.step();
            const impact = s.fx.find((e) => e.kind === 'raidImpact' && e.sourceId === boss.id);
            if (
                impact?.timeMs !== deadline ||
                boss.readyAtMs !== readyAtMs ||
                boss.act ||
                actionDisplay(boss).remainingMs !== readyAtMs - deadline
            )
                throw Error('Turtle must resume the remainder of its original cooldown');
            const hits = s.fx.filter((e) => e.kind === 'hit' && e.sourceId === boss.id);
            viewState.offsetMs = 0;
            drawBoard();
            const stats = g.renderStats();
            const glError = document.getElementById('board').getContext('webgl2').getError();
            results.push({
                escape,
                damage: hp - rook.hp,
                impactCount: s.fx.filter((e) => e.kind === 'raidImpact' && e.sourceId === boss.id)
                    .length,
                sameCells: JSON.stringify(impact?.cells) === JSON.stringify(cells),
                hits: hits.length,
                lights: stats.activeLights,
                draws: stats.sceneDraws,
                uploads: stats.imageTexUploadCount,
                glError,
            });
            if (escape) {
                if (rook.act || cells.some(([x, y]) => x === rook.x && y === rook.y))
                    throw Error('The dodge must finish outside the slam and avoid the impulse');
                continue;
            }
            const flight = rook.act;
            if (flight?.kind !== 'airborne' || flight.startMs !== deadline)
                throw Error('A direct slam must launch the rook on impact');
            const start = visual(rook, deadline);
            if (start.x !== 4 || start.y !== 5 || start.z !== 0)
                throw Error('A slam must start at the occupied point');
            function stepLocked() {
                // Query at full charge to isolate the action lock from cooldown readiness.
                if (g.canStart(rook, rookDeadline) || rook.readyAtMs !== rookDeadline)
                    throw Error('Forced movement must lock actions without changing charge');
                g.step();
            }
            // Each frame can sample only the path already solved for the current tick.
            let lifted = false;
            while (rook.act?.kind === 'airborne' && s.timeMs < deadline + 2000) {
                const startOfTick = visual(rook, s.timeMs);
                const mid = visual(rook, s.timeMs + model.STEP_MS / 2);
                const endOfTick = visual(rook, s.timeMs + model.STEP_MS);
                if (mid.z > 0 && startOfTick.y < mid.y && mid.y < endOfTick.y) lifted = true;
                stepLocked();
                const next = visual(rook, s.timeMs);
                if (
                    Math.hypot(next.x - endOfTick.x, next.y - endOfTick.y, next.z - endOfTick.z) >
                    0.001
                )
                    throw Error('The rendered trajectory jumped across ticks');
            }
            const recovery = rook.act;
            if (
                !lifted ||
                recovery?.kind !== 'recover' ||
                recovery.startMs !== s.timeMs ||
                recovery.walkStartMs <= recovery.startMs ||
                recovery.endMs <= recovery.walkStartMs
            )
                throw Error('Landing must precede a brief pause and a step back onto the grid');
            const touch = visual(rook, s.timeMs);
            const pause = visual(rook, recovery.walkStartMs);
            const step = visual(rook, (recovery.walkStartMs + recovery.endMs) / 2);
            if (
                touch.z !== 0 ||
                touch.y <= start.y ||
                Number.isInteger(touch.y) ||
                pause.x !== touch.x ||
                pause.y !== touch.y ||
                pause.z !== 0 ||
                !(
                    Math.min(touch.y, recovery.toY) < step.y &&
                    step.y < Math.max(touch.y, recovery.toY)
                )
            )
                throw Error('The physical landing must not snap to the reserved intersection');
            while (s.timeMs < recovery.endMs && s.phase === 'battle') stepLocked();
            if (
                rook.readyAtMs !== rookDeadline ||
                !g.canStart(rook, rookDeadline) ||
                !Number.isInteger(rook.x) ||
                !Number.isInteger(rook.y) ||
                rook.x !== recovery.toX ||
                rook.y !== recovery.toY ||
                model.at(model.occFor(rook), rook.x, rook.y) !== rook
            )
                throw Error('Recovery must preserve the cooldown and end on the reserved point');
        }
        return results;
    });
    console.log('Raid impact and evasion:', JSON.stringify(strikeCases));
    assert.deepEqual(
        strikeCases.map((r) => [r.damage, r.hits]),
        [
            [35, 1],
            [0, 0],
        ],
    );
    assert.ok(
        strikeCases.every(
            (r) =>
                r.impactCount === 1 &&
                r.sameCells &&
                r.lights > 2 &&
                r.draws === 1 &&
                r.uploads === ready.imageTexUploadCount &&
                r.glError === 0,
        ),
    );

    // The rear pawn is outside the slam. Contact must move it before the rook lands.
    const contact = await page.evaluate(async () => {
        const g = window.__game;
        const { bossFor, occFor, at, STEP_MS } = await import('/src/game.js');
        const { visual } = await import('/src/render.js');
        g.reset(11);
        const s = g.state;
        s.augmentOffers = [[], []];
        s.augments = [[], []];
        const front = g.unit('r', 0, 1, 4, 4, 'fire');
        const rear = g.unit('p', 0, 1, 4, 5, 'wood');
        const boss = bossFor(0);
        s.units = [g.king(0), g.king(1), boss, bossFor(1), front, rear];
        g.startBattle();
        for (const v of s.units) if (v !== boss) v.readyAtMs = 20000;
        while (!front.act && s.timeMs < 4000) g.step();
        if (front.act?.kind !== 'airborne') throw Error('Missing turtle launch');
        boss.readyAtMs = 20000;
        let pushedInFlight = false;
        while ((front.act || rear.act) && s.timeMs < 6000) {
            if (front.act?.kind === 'airborne' && rear.act?.kind === 'shove') {
                const mid = s.timeMs + STEP_MS / 2;
                if (visual(front, mid).z > 0 && visual(rear, mid).y > 5) pushedInFlight = true;
            }
            g.step();
        }
        const board = occFor(front);
        return {
            pushedInFlight,
            rearHp: rear.hp,
            settled: [front, rear].every(
                (u) =>
                    !u.act &&
                    Number.isInteger(u.x) &&
                    Number.isInteger(u.y) &&
                    at(board, u.x, u.y) === u &&
                    u.readyAtMs === 20000,
            ),
        };
    });
    assert.deepEqual(contact, { pushedInFlight: true, rearHp: 100, settled: true });

    // Both new attack areas must damage the squares shown during windup.
    const expandedStrikes = await page.evaluate(async () => {
        const { motion } = await import('/src/strike.js');
        const g = window.__game;
        const { bossFor } = await import('/src/game.js');
        return [2, 3].map((round) => {
            g.reset(11, false, round);
            const s = g.state;
            s.augmentOffers = [[], []];
            s.augments = [[], []];
            const rook = g.unit('r', 0, 1, 3, round === 2 ? 6 : 8);
            s.units = [g.king(0), g.king(1), bossFor(0), bossFor(1), rook];
            g.startBattle();
            const boss = bossFor(0);
            for (const u of s.units) if (u !== boss) u.readyAtMs = 40000;
            while (!boss.act && s.timeMs < 2000) g.step();
            if (motion(boss.act, s.timeMs)?.kind !== 'windup')
                throw Error('Missing attack telegraph');
            const { cells, hitMs } = boss.act;
            while (s.timeMs < hitMs) g.step();
            const impact = s.fx.find((e) => e.kind === 'raidImpact' && e.sourceId === boss.id);
            if (JSON.stringify(impact?.cells) !== JSON.stringify(cells))
                throw Error('Raid warning and impact differ');
            return [new Set(cells.map((cell) => cell.join())).size, rook.hp, g.king(0).hp];
        });
    });
    assert.deepEqual(expandedStrikes, [
        [11, 125, 450],
        [7, 110, 435],
    ]);
    const sweeps = await page.evaluate(async () => {
        const { motion } = await import('/src/strike.js');
        const g = window.__game;
        const { bossFor, raidDanger } = await import('/src/game.js');
        const { visual, drawBoard } = await import('/src/render.js');
        const { actionDisplay } = await import('/src/action-display.js');
        return [2, 3].map((round) => {
            g.reset(11, false, round);
            const s = g.state;
            s.augmentOffers = [[], []];
            s.augments = [[], []];
            const boss = bossFor(0);
            const row = [
                [3, 3],
                [3, 4],
                [4, 4],
                [5, 4],
                [5, 3],
                [4, 2],
            ].map(([x, y]) => g.unit('e', 0, 1, x, y, 'fire'));
            s.units = [g.king(0), g.king(1), boss, bossFor(1), ...row];
            g.startBattle();
            for (const u of s.units) if (u !== boss) u.readyAtMs = 40000;
            while (!boss.act && s.timeMs < 2000) g.step();
            const a = boss.act;
            if (
                a?.pattern !== 'sweep' ||
                motion(a, s.timeMs).kind !== 'windup' ||
                a.launchMs - a.startMs !== 500 ||
                actionDisplay(boss).remainingMs !== 700
            )
                throw Error('Expected a 500ms sweep windup');
            const danger = JSON.stringify(raidDanger(row[0]));
            drawBoard();
            while (s.timeMs < a.launchMs) g.step();
            drawBoard();
            const pose = visual(boss, s.timeMs + 100);
            if (
                pose.x !== 4 ||
                pose.y !== 3 ||
                pose.z !== 0 ||
                motion(boss.act, s.timeMs)?.kind !== 'attack'
            )
                throw Error('Unexpected sweep movement');
            while (s.timeMs < a.hitMs) g.step();
            drawBoard();
            const impact = s.fx.find((e) => e.kind === 'raidImpact' && e.sourceId === boss.id);
            if (
                impact?.pattern !== 'sweep' ||
                JSON.stringify(impact.cells) !== danger ||
                impact.cells.length !== 5
            )
                throw Error('Sweep changed its telegraph');
            return [
                boss.x,
                boss.y,
                row.map((u) => u.hp),
                row.filter((u) => u.act?.kind === 'airborne').length,
            ];
        });
    });
    assert.deepEqual(sweeps, [
        [4, 3, [200, 200, 200, 200, 200, 250], 5],
        [4, 3, [185, 185, 185, 185, 185, 250], 5],
    ]);
    const reservedCells = await page.evaluate(async () => {
        const g = window.__game;
        const model = await import('/src/game.js');
        g.reset(11, false, 6);
        const s = g.state;
        const survivor = g.unit('p', 1, 1, 2, 5, 'earth');
        const recruit = g.unit('r', 0);
        s.units = [
            g.king(0),
            g.king(1),
            ...s.units.filter((u) => u.raidFor != null),
            survivor,
            recruit,
        ];
        const remoteBoss = model.bossFor(1);
        return {
            reserved: !g.canPlace(recruit, 2, 5, g.visibleOcc()),
            blocked: !g.place(recruit, 2, 5),
            otherBossDoesNotReserve: g.canPlace(recruit, remoteBoss.x, remoteBoss.y),
        };
    });
    assert.deepEqual(reservedCells, {
        reserved: true,
        blocked: true,
        otherBossDoesNotReserve: true,
    });

    const saleGoldFx = await page.evaluate(() => {
        const g = window.__game;
        g.reset(11, false, 7);
        const s = g.state;
        if (!g.buy(0, 0)) throw Error('Sale fixture purchase failed');
        const u = s.units.find((v) => v.s === 0 && v.t !== 'k' && v.raidFor == null);
        const before = s.gold[0];
        if (!g.sell(u.id, 0)) throw Error('Sale fixture failed');
        g.renderUI();
        const layer = document.getElementById('goldFxLayer');
        const receipt = s.goldReceipts[0].at(-1);
        return {
            receipt: [receipt.source, receipt.amount],
            delta: s.gold[0] - before,
            chip: layer.querySelector('.gold-gain-chip[data-source="sell"]')?.textContent,
            coins: layer.querySelectorAll('.gold-flight-coin[data-source="sell"]').length,
        };
    });
    assert.deepEqual(saleGoldFx.receipt, ['sell', saleGoldFx.delta]);
    assert.ok(saleGoldFx.delta > 0 && saleGoldFx.coins >= 4);
    assert.equal(saleGoldFx.chip, '판매 +' + saleGoldFx.delta + 'G');
    console.log(
        'Gold receipt VFX:',
        JSON.stringify({ raid: raid.raidGoldFx, income: raid.incomeFx, sale: saleGoldFx }),
    );

    const results = await page.evaluate(() => {
        const g = window.__game,
            results = [];
        for (const seed of [11, 22, 33, 44, 55, 11, 22, 33, 44, 55]) {
            g.reset(seed);
            let ticks = 0,
                s = g.state;
            while (s.phase !== 'end' && s.round <= 16) {
                if (s.phase === 'shop') {
                    if (s.augmentOffers[0].length) g.chooseAugment(0, s.augmentOffers[0][0]);
                    for (let i = 0; i < 5; i++) {
                        if (s.shops[0][i] && s.gold[0] >= g.types[s.shops[0][i].t].cost) {
                            g.buy(0, i);
                            while (g.pending) g.chooseMerge(g.pending.eligible[0]);
                        }
                    }
                    for (const u of s.units.filter((u) => u.s === 0 && !u.dead && u.x === null)) {
                        const positions = [];
                        for (let y = 5; y < 10; y++)
                            for (let x = 0; x < 9; x++)
                                if (g.canPlace(u, x, y)) positions.push([x, y]);
                        positions.sort((a, b) =>
                            u.t === 'g'
                                ? Math.abs(a[0] - 4) +
                                  Math.abs(a[1] - 8) -
                                  Math.abs(b[0] - 4) -
                                  Math.abs(b[1] - 8)
                                : a[1] - b[1] || Math.abs(a[0] - 4) - Math.abs(b[0] - 4),
                        );
                        if (positions.length) g.place(u, ...positions[0]);
                    }
                    g.startBattle();
                    if (s.phase !== 'battle') throw Error('start blocked');
                }
                g.step();
                ticks++;
                const alive = s.units.filter((u) => !u.dead && u.hp > 0 && u.x !== null);
                const cells = new Set();
                for (const u of alive) {
                    const arena = s.raid ? (u.raidFor ?? u.s) : 0;
                    const cell = arena + ':' + u.x + ',' + u.y;
                    if (cells.has(cell)) throw Error('duplicate coordinate');
                    cells.add(cell);
                    const a = u.act;
                    if (a?.kind !== 'move') continue;
                    const destination = arena + ':' + a.toX + ',' + a.toY;
                    if (u.x !== a.fromX || u.y !== a.fromY || cells.has(destination))
                        throw Error('Moving piece lost its origin or reservation');
                    cells.add(destination);
                }
                if (s.timeMs > 300000) throw Error('battle time budget');
            }
            results.push({ seed, phase: s.phase, round: s.round, winner: s.winner, ticks });
        }
        return results;
    });
    console.log('Deterministic match outcomes', JSON.stringify(results));
    // New progression changes balance; the same fixed seed must still reproduce the same result.
    assert.equal(results.length, 10);
    assert.deepEqual(results.slice(0, 5), results.slice(5));
    // The v0.3.3 golden outcomes described the old rules. There is no match round cap.
    // Keep deterministic replay equality and verify only valid terminal/bounded outcomes.
    assert.ok(
        results.every(
            (r) =>
                (r.phase === 'end' && r.round >= 4 && r.winner !== null) ||
                (r.phase === 'shop' && r.round === 17 && r.winner === null),
        ),
    );
    const dense = await page.evaluate(async () => {
        const g = window.__game;
        g.reset(11, false, 4); // Dense PvP scene must render both armies.
        g.setSkin('cute');
        const state = g.state;
        state.units = [];
        const types = ['p', 'g', 'h', 'e', 'c', 'r'];
        for (const side of [0, 1]) {
            state.units.push(g.unit('k', side, 1, 4, side ? 1 : 8));
            for (let i = 0; i < 17; i++) {
                state.units.push(
                    g.unit(
                        types[i % types.length],
                        side,
                        1 + (i % 3),
                        i % 9,
                        (side ? 2 : 5) + Math.floor(i / 9),
                    ),
                );
            }
        }
        const { drawBoard } = await import('/src/render.js');
        const { proj, CW, CH } = await import('/src/board-art.js');
        // Read synchronously before the compositor can discard the WebGL drawing buffer.
        drawBoard();
        const stats = g.renderStats();
        const gl = document.getElementById('board').getContext('webgl2');
        const samples = [];
        // Sample between grid lines in the empty central strip and outside the board.
        for (const { x, y } of [
            proj(1.5, 3.65),
            proj(3.5, 3.65),
            proj(6.5, 3.65),
            { x: 10, y: CH / 2 },
        ]) {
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
        return { ...stats, samples, glError: gl.getError() };
    });
    assert.equal(dense.sceneDraws, 1);
    assert.equal(dense.resolveDraws, dense.hdr ? 4 : 1);
    assert.equal(dense.mesh, null);
    assert.ok(dense.worldInstances >= 300);
    assert.equal(dense.instanceBytes, dense.worldInstances * 56);
    assert.equal(dense.imageTexUploadCount, ready.imageTexUploadCount);
    assert.equal(dense.materialCount, ready.materialCount);
    assert.equal(dense.glError, 0);
    // Palette and exposure are presentation choices. An opaque, differentiated board is the
    // invariant: at least two of three wood samples must be brighter than the surround.
    assert.ok(dense.samples.every((p) => p[3] === 255));
    const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const surround = luminance(dense.samples[3]);
    assert.ok(
        dense.samples.slice(0, 3).filter((p) => luminance(p) > surround + 25).length >= 2,
        JSON.stringify(dense.samples),
    );
    console.log('PBR dense scene:', JSON.stringify(dense));
    const targetChoices = await page.evaluate(async () => {
        const g = window.__game;
        const { moveReadyAtMs } = await import('/src/game.js');
        function firstAttack(kingMoveMs, pawnMoveMs) {
            g.reset(11, false, 7);
            const s = g.state;
            const rook = g.unit('r', 0, 1, 4, 3);
            const king = g.king(1);
            const pawn = g.unit('p', 1, 1, 2, 3);
            s.units = [g.king(0), king, rook, pawn];
            g.startBattle();
            // Readiness to move cannot demote the king or cancel a committed hit.
            rook.readyAtMs = 100;
            king.readyAtMs += kingMoveMs - moveReadyAtMs(king);
            pawn.readyAtMs += pawnMoveMs - moveReadyAtMs(pawn);
            g.step();
            if (rook.act?.kind !== 'strike' || rook.act.mode !== 'direct' || rook.act.hitMs !== 400)
                throw Error('Expected a committed rook attack');
            const target = rook.act.targetId === king.id ? 'king' : 'pawn';
            const hp = king.hp + pawn.hp;
            while (s.timeMs < 400) g.step();
            return [target, hp - king.hp - pawn.hp];
        }
        return [firstAttack(100, 200), firstAttack(200, 200), firstAttack(100, 100)];
    });
    assert.deepEqual(targetChoices, [
        ['king', 40],
        ['king', 40],
        ['king', 40],
    ]);
    const impacts = await page.evaluate(async () => {
        const g = window.__game;
        const { drawBoard } = await import('/src/render.js');
        const { TIME } = await import('/src/game.js');
        const result = [];
        for (const miss of [false, true]) {
            g.reset(11, false, 7);
            const s = g.state;
            s.augments = [[], []];
            s.augmentOffers = [[], []];
            const cannon = g.unit('c', 0, 1, 4, 7);
            const target = g.unit('p', 1, 1, 4, 3);
            s.units = [
                cannon,
                target,
                g.unit('p', 0, 1, 4, 5),
                g.unit('k', 0, 1, 3, 8),
                g.unit('k', 1, 1, 5, 1),
            ];
            const initialHp = target.hp;
            g.startBattle();
            // Freeze other actors only in this isolated impact fixture.
            for (const u of s.units) if (u !== cannon) u.readyAtMs = 10000;
            const firstDeadline = cannon.readyAtMs;
            while (s.timeMs < firstDeadline) g.step();
            const shot = cannon.act;
            const readyAtMs = s.timeMs + cannon.chargeDurationMs;
            if (
                shot?.kind !== 'strike' ||
                shot.mode !== 'direct' ||
                shot.startMs !== TIME.tickToMs(TIME.ceilTicks(firstDeadline)) ||
                shot.toX !== 4 ||
                shot.toY !== 3 ||
                shot.hitMs !== s.timeMs + 100 ||
                Math.abs(cannon.chargeDurationMs - g.actionCooldownMs(cannon)) >
                    g.actionCooldownMs(cannon) * 0.1 ||
                cannon.readyAtMs !== readyAtMs ||
                target.hp !== initialHp
            )
                throw Error('Cannon must spend its action once and launch at the locked square');
            if (g.canStart(cannon, readyAtMs) || g.move(cannon, { x: 4, y: 4 }))
                throw Error('A committed shot cannot be interrupted by movement');
            // Isolate the empty-square branch by relocating the target before contact.
            if (miss) target.x = 5;
            g.step();
            if (
                s.timeMs !== shot.hitMs ||
                cannon.readyAtMs !== readyAtMs ||
                !s.fx.some((e) => e.kind === (miss ? 'miss' : 'hit') && e.timeMs === shot.hitMs)
            )
                throw Error('Cannon must resolve on the 100ms impact tick without a second spend');
            s.phase = 'shop';
            drawBoard();
            result.push({
                miss,
                damage: initialHp - target.hp,
                events: s.fx.map((e) => ({ kind: e.kind, sourceType: e.sourceType })),
                ...g.renderStats(),
            });
        }
        return result;
    });
    assert.equal(impacts[0].damage, 100);
    assert.ok(impacts[0].events.some((e) => e.kind === 'hit' && e.sourceType === 'c'));
    assert.ok(impacts[0].activeLights > 2);
    assert.equal(impacts[1].damage, 0);
    assert.ok(impacts[1].events.some((e) => e.kind === 'miss'));
    assert.equal(impacts[1].activeLights, 2);
    for (const sample of impacts) {
        assert.equal(sample.sceneDraws, 1);
        assert.equal(sample.imageTexUploadCount, ready.imageTexUploadCount);
    }
    console.log('Cannon hit and miss VFX:', JSON.stringify(impacts));
    assert.deepEqual(errors, []);

    // Real service worker, generated manifest and icon pixels, cached re-entry.
    await page.goto(url);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.reload();
    await page.locator('#pwaInstall').waitFor({ state: 'visible' });
    const pwa = await page.evaluate(async () => {
        const manifest = await fetch('manifest.webmanifest').then((response) => response.json());
        const icons = [];
        for (const icon of manifest.icons) {
            const response = await fetch(icon.src);
            const bitmap = await createImageBitmap(await response.blob());
            const canvas = document.createElement('canvas');
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(bitmap, 0, 0);
            const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
            const colors = new Set();
            for (let i = 0; i < pixels.length; i += 64) {
                colors.add(pixels.slice(i, i + 3).join(','));
            }
            icons.push({
                size: bitmap.width + 'x' + bitmap.height,
                purpose: icon.purpose,
                colorful: colors.size > 30,
            });
            bitmap.close();
        }
        return { display: manifest.display, start: manifest.start_url, icons };
    });
    assert.equal(pwa.display, 'standalone');
    assert.equal(pwa.start, './');
    assert.deepEqual(pwa.icons, [
        { size: '192x192', purpose: 'any', colorful: true },
        { size: '512x512', purpose: 'any', colorful: true },
        { size: '512x512', purpose: 'maskable', colorful: true },
    ]);

    writeFileSync(probe, 'old');
    utimesSync(probe, new Date('2025-01-01'), new Date('2025-01-01'));
    const readProbe = () => page.evaluate((path) => fetch(path).then((r) => r.text()), probe);
    assert.equal(await readProbe(), 'old');
    writeFileSync(probe, 'latest');
    utimesSync(probe, new Date('2025-01-02'), new Date('2025-01-02'));
    assert.equal(await readProbe(), 'latest');

    await page.locator('#menuStart').click();
    await page.locator('#modeSolo').click();
    await page.waitForURL('**/?play=1');
    await page.waitForFunction(() => window.__game?.renderStats().frame > 0);
    await page.context().setOffline(true);
    await page.reload();
    await page.waitForFunction(() => window.__game?.renderStats().frame > 0);
    assert.equal(await readProbe(), 'latest');
    await page.locator('#augmentDialog').waitFor({ state: 'visible' });
    await page.locator('#augmentChoices [data-augment]').first().click();
    await page.locator('#augmentDialog').waitFor({ state: 'hidden' });
    await page.locator('#gameMenu summary').click();
    await page.locator('#resetBtn').click();
    await page.waitForURL(url);
    await page.locator('#menuStart').click();
    await page.locator('#modeSolo').click();
    await page.waitForURL('**/?play=1');
    await page.waitForFunction(() => window.__game?.renderStats().frame > 0);
    await page.context().setOffline(false);
    console.log('PWA manifest, network revalidation and offline game:', JSON.stringify(pwa));
    assert.deepEqual(errors, []);
    assert.deepEqual(svgRequests, []);
    console.log('External SVG requests:', svgRequests.length);
    await page.close();
    await verifyOnlineDuel(browser, url);
} finally {
    clearTimeout(timeout);
    await browser?.close();
    server.kill();
    rmSync(probe, { force: true });
}
