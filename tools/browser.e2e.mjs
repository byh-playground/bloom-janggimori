import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { createServer } from 'node:net';
import { verifyOnlineDuel } from './online.e2e.mjs';
import { verifyArenaLayouts } from './arena-layout.e2e.mjs';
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
const url = 'http://127.0.0.1:' + port + '/';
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
    page.on('pageerror', (e) => {
        errors.push(e.message);
        console.error('Browser error:', e.message);
    });
    await page.goto(url);
    await page.locator('#mainMenu').waitFor({ state: 'visible' });
    await page.locator('#pwaInstall').waitFor({ state: 'visible' });
    await page.locator('#showcaseHost iframe').waitFor({ state: 'attached' });
    await page.locator('#menuStart').click();
    await page.locator('#modeSolo').click();
    await page.waitForURL('**/?tutorial=1');
    await page.waitForFunction(() => window.__game?.state?.phase === 'shop');
    await page.waitForFunction(() => window.__game.renderStats().frame > 0);
    await page.locator('#help').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.movement-card').count(), 6);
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
    const ready = await page.evaluate(() => window.__game.renderStats());
    assert.equal(ready.backend, 'webgl2-pbr-sprites');
    assert.equal(ready.sceneDraws, 1);
    assert.equal(ready.resolveDraws, ready.hdr ? 4 : 1);
    assert.equal(ready.lighting, 'relief');
    assert.ok(ready.surfaceMaterials >= 35);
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
    assert.match(await page.locator('#boardHint').textContent(), /1\/5/);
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
        return g.types[g.state.units.find((u) => u.id === g.selected).t].movement;
    });
    assert.ok((await page.locator('#selectedMove').textContent()).includes(selectedMovement));
    const beforeGuide = await page.evaluate(() => JSON.stringify(window.__game.state));
    await page.locator('#gameMenu summary').click();
    await page.locator('#helpBtn').click();
    await page.locator('#closeHelp').click();
    assert.equal(await page.evaluate(() => JSON.stringify(window.__game.state)), beforeGuide);
    await verifyArenaLayouts(page);
    const board = await page.locator('#board').boundingBox();
    // Center of a free point in the player's first rank: projected (380, 364).
    await page.mouse.click(
        board.x + (board.width * 380) / 760,
        board.y + (board.height * 357) / 650,
    );
    assert.equal(
        await page.evaluate(
            () =>
                window.__game.state.units.filter((u) => u.s === 0 && !u.dead && u.x !== null)
                    .length,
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
            chargeZero: g.visibleBoard().every((u) => g.cdState(u).progress === 0),
        };
    });
    assert.equal(deploying.tick, 0);
    assert.equal(deploying.chargeZero, true);
    assert.equal(deploying.visible, secret.hidden);
    assert.equal(await page.locator('#start').isDisabled(), true);
    assert.equal(await page.locator('#shop').isVisible(), false);
    assert.equal(await page.locator('#bench').isVisible(), false);
    await page.waitForFunction(() => window.__game.state.phase === 'battle');
    await page.waitForFunction(
        () => window.__game.state.phase !== 'battle',
        {},
        { timeout: 15000 },
    );
    assert.ok(await page.evaluate(() => window.__game.state.tick > 0));
    await page.locator('#tutorialExit').click();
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
        const { STEP_MS, TICK_RATE } = await import('/src/game.js');
        const g = window.__game;
        function resetTimingFixture() {
            g.reset(11);
            // This isolated fixture verifies unmodified base cooldowns, not augment effects.
            g.state.augments = [[], []];
            g.state.augmentOffers = [[], []];
        }
        if (TICK_RATE !== 10 || STEP_MS !== 100) throw Error('Unexpected logical cadence');
        const firstCharges = [];
        for (const [type, spec] of Object.entries(g.types)) {
            resetTimingFixture();
            const single = g.unit(type, 0, 1, 4, 8);
            g.state.units = [single];
            g.startBattle();
            if (g.cdState(single).progress !== 0) throw Error('Initial gauge is not empty');
            while (g.state.timeMs < spec.cooldownMs) g.step();
            firstCharges.push({ type, expectedMs: spec.cooldownMs, observedMs: g.state.timeMs });
        }
        resetTimingFixture();
        let s = g.state;
        const rook = g.unit('r', 0);
        const enemy = g.unit('p', 1, 1, 4, 4);
        s.units = [g.king(0), g.king(1), rook, enemy];
        if (!g.place(rook, 4, 5)) throw Error('New rook placement blocked');
        const before = g.cdState(rook);
        g.startBattle();
        const allInitiallyEmpty = g.visibleBoard().every((u) => g.cdState(u).progress === 0);
        const enemyFirstMs = enemy.readyAtMs;
        const rookFirstMs = rook.readyAtMs;
        while (s.timeMs + STEP_MS < enemyFirstMs) g.step();
        const noPrematureAction = g.visibleBoard().every((u) => !u.act);
        while (s.timeMs + STEP_MS < rookFirstMs) g.step();
        const exposed = { hp: rook.hp, act: rook.act, progress: g.cdState(rook).progress };
        const beforeReady = !rook.act && !g.canStart(rook);
        g.step();
        const firstActionMs = rook.act?.startMs;

        resetTimingFixture();
        s = g.state;
        const survivor = g.unit('r', 0, 1, 0, 8);
        const bench = g.unit('h', 0);
        s.units = [g.king(0), g.king(1), survivor, bench];
        g.startBattle();
        // A controlled survivor with 500ms remaining when round one ends.
        survivor.readyAtMs = 10500;
        while (s.phase === 'battle') g.step();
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
        const survivorsPreserved = preserved.every((u, i) => u.readyAtMs === deadlines[i]);
        const newcomers = g.visibleBoard().filter((u) => u.deployedRound === s.round);
        const newChargeZero = newcomers.every((u) => g.cdState(u).progress === 0);
        return {
            firstCharges,
            allInitiallyEmpty,
            noPrematureAction,
            survivorsPreserved,
            newChargeZero,
            before,
            exposed,
            beforeReady,
            firstActionMs,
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
            ({ expectedMs, observedMs }) => expectedMs % 100 === 0 && observedMs === expectedMs,
        ),
    );
    assert.equal(charges.allInitiallyEmpty, true);
    assert.equal(charges.noPrematureAction, true);
    assert.equal(charges.survivorsPreserved, true);
    assert.equal(charges.newChargeZero, true);
    assert.equal(charges.before.progress, 0);
    assert.ok(charges.exposed.hp < 155 && !charges.exposed.act);
    assert.ok(charges.exposed.progress > 0 && charges.exposed.progress < 1);
    assert.equal(charges.beforeReady, true);
    assert.equal(charges.firstActionMs, 1800);
    assert.equal(charges.benchCharge.progress, 0);
    assert.equal(charges.survivorReadyAtMs, 10500);
    assert.equal(charges.survivingCharge.remainingMs, 500);
    assert.equal(charges.reinforcementCharge.progress, 0);
    assert.equal(charges.reinforcementCharge.remainingMs, 1000);
    assert.equal(charges.aiGeneralSurvived, true);
    assert.ok(charges.aiReinforcements > 0 && charges.aiChargeZero);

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
        // Arrange a deterministic fixture to exercise every effect without random offers.
        state.augments = [[], []];
        state.augmentOffers = [[], []];
        state.units = [g.king(0), g.king(1)];
        const add = (t, side, x, y, element) => {
            const u = g.unit(t, side, 1, x, y, element);
            state.units.push(u);
            return u;
        };
        const fire = add('r', 0, 0, 5, 'fire');
        const partner = add('p', 0, 1, 5, 'fire');
        add('r', 0, 2, 5, 'fire'); // same type does not add to count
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
        const dmg = model.attackDamage(fire, earth);
        const counter = model.attackDamage(metal, g.king(1), true);
        const noCounterBonus = model.attackDamage(metal, g.king(1));
        wood.hp = 50;
        model.healOnAction(wood);
        const healed = wood.hp;
        partner.hp = 0;
        partner.dead = true;
        const freeze =
            state.roundSynergies[0].fire === 2 &&
            model.synergyCounts(0).fire === 1 &&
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
        g.reset(11);
        state = g.state;
        state.augments = [[], []];
        state.augmentOffers = [['supply'], []];
        g.chooseAugment(0, 'supply');
        const gold = state.gold[0];
        const free = model.rerollCost(0) === 0 && g.reroll(0) && state.gold[0] === gold;
        const paid = model.rerollCost(0) === 2 && g.reroll(0) && state.gold[0] === gold - 2;
        const elementOffers = state.shops[0].every((offer) => ELEMENT_IDS.includes(offer.element));
        // Mixed-element same-type pieces still merge and the chosen on-board anchor keeps its element.
        state.units = [g.king(0), g.king(1)];
        const anchor = add('p', 0, 0, 5, 'wood');
        add('p', 0, 1, 5, 'fire');
        add('p', 0, null, null, 'water');
        g.resolveMerges(0);
        const merge = g.chooseMerge(anchor.id) && anchor.star === 2 && anchor.element === 'wood';
        return {
            blocked,
            startBlocked,
            picked,
            duplicateRejected,
            counts,
            firstWater,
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
        };
    });
    console.log('Progression scenarios:', JSON.stringify(progression));
    assert.ok(
        progression.blocked &&
            progression.startBlocked &&
            progression.picked &&
            progression.duplicateRejected,
    );
    assert.deepEqual(progression.counts, { fire: 2, water: 2, wood: 2, earth: 0, metal: 2 });
    assert.equal(progression.firstWater.durationMs, 900);
    assert.equal(progression.firstWater.progress, 0);
    assert.equal(progression.dmg, 42); // 42 * 1.10 * 0.90, rounded once
    assert.equal(progression.counter, 36);
    assert.equal(progression.noCounterBonus, 31);
    assert.equal(progression.healed, 52);
    assert.ok(progression.freeze);
    assert.deepEqual(progression.afterRound, progression.preserved);
    assert.deepEqual(progression.afterNext, progression.preserved);
    assert.equal(progression.nextCooldown, 1000);
    assert.equal(progression.recharged.durationMs, 1000);
    assert.equal(progression.recharged.progress, 0);
    assert.ok(
        progression.free && progression.paid && progression.elementOffers && progression.merge,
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
                if (new Set(alive.map((u) => u.x + ',' + u.y)).size !== alive.length)
                    throw Error('duplicate coordinate');
                if (s.timeMs > 165000) throw Error('battle time budget');
            }
            results.push({ seed, phase: s.phase, round: s.round, winner: s.winner, ticks });
        }
        return results;
    });
    console.log('Deterministic match outcomes', JSON.stringify(results));
    // New progression changes balance; the same fixed seed must still reproduce the same result.
    assert.equal(results.length, 10);
    assert.deepEqual(results.slice(0, 5), results.slice(5));
    assert.deepEqual(
        results.slice(0, 5).map(({ seed, round, winner, ticks }) => [seed, round, winner, ticks]),
        [
            [11, 6, 1, 559],
            [22, 4, 0, 303],
            [33, 6, 1, 504],
            [44, 14, 0, 1303],
            [55, 16, 1, 1567],
        ],
    );
    assert.ok(results.every((r) => r.phase === 'end'));
    const dense = await page.evaluate(async () => {
        const g = window.__game;
        g.reset(11);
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
        drawBoard();
        const stats = g.renderStats();
        const gl = document.getElementById('board').getContext('webgl2');
        // Sample empty wood cells and the stage surround, not the moving character at center.
        const samples = [];
        for (const [x, y] of [
            [340, 385],
            [420, 385],
            [340, 478],
            [20, 325],
        ]) {
            const pixel = new Uint8Array(4);
            gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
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
    assert.ok(dense.samples.slice(0, 3).filter((p) => luminance(p) > surround + 25).length >= 2);
    console.log('PBR dense scene:', JSON.stringify(dense));
    const impacts = await page.evaluate(async () => {
        const g = window.__game;
        const { drawBoard } = await import('/src/render.js');
        const result = [];
        for (const miss of [false, true]) {
            g.reset(11);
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
            while (s.timeMs < g.actionCooldownMs(cannon)) g.step();
            if (cannon.act?.kind !== 'attack') throw Error('Cannon did not start a legal attack');
            // Move out of the committed destination before impact; the screen stays in place.
            if (miss) target.x = 5;
            for (let i = 0; i < 20 && s.fx.length === 0; i++) g.step();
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
    assert.equal(impacts[0].damage, 48);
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
    await page.close();
    await verifyOnlineDuel(browser, url);
} finally {
    clearTimeout(timeout);
    await browser?.close();
    server.kill();
    rmSync(probe, { force: true });
}
