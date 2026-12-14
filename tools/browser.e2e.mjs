import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { createServer } from 'node:net';
const port = await new Promise((resolve, reject) => {
    const s = createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
        const { port } = s.address();
        s.close(() => resolve(port));
    });
});
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
    stdio: 'ignore',
});
const url = 'http://127.0.0.1:' + port + '/';
let browser;
const timeout = setTimeout(() => {
    server.kill();
    process.exit(1);
}, 175000);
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
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.__game?.state?.phase === 'shop');
    await page.waitForFunction(() => window.__game.renderStats().frame > 0);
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
    await page.locator('#shop button[data-i]').first().click();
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
    await page.locator('#skinBtn').click();
    await page.locator('#skinBtn').click();
    await page.locator('#skinBtn').click();
    assert.equal(await page.evaluate(() => window.__game.skin), 'cute');
    await page.locator('#speed').click();
    await page.locator('#speed').click();
    await page.locator('#start').click();
    await page.waitForFunction(
        () => window.__game.state.phase !== 'battle',
        {},
        { timeout: 15000 },
    );
    assert.ok(await page.evaluate(() => window.__game.state.tick > 0));
    assert.equal(
        await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight),
        true,
    );
    assert.deepEqual(errors, []);
    const live = await page.evaluate(() => window.__game.renderStats());
    assert.equal(live.imageTexUploadCount, ready.imageTexUploadCount);
    assert.equal(live.materialCount, ready.materialCount);
    assert.equal(live.sceneDraws, 1);
    const results = await page.evaluate(() => {
        const g = window.__game,
            results = [];
        for (const seed of [11, 22, 33, 44, 55]) {
            g.reset(seed);
            let ticks = 0,
                s = g.state;
            while (s.phase !== 'end' && s.round <= 16) {
                if (s.phase === 'shop') {
                    for (let i = 0; i < 5; i++) {
                        if (s.shops[0][i] && s.gold[0] >= g.types[s.shops[0][i]].cost) {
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
                if (ticks > 3300) throw Error('tick budget');
            }
            results.push({ seed, phase: s.phase, round: s.round, winner: s.winner, ticks });
        }
        return results;
    });
    console.log('Deterministic match outcomes', JSON.stringify(results));
    assert.deepEqual(
        results.map(({ seed, round, winner, ticks }) => [seed, round, winner, ticks]),
        [
            [11, 14, 1, 2771],
            [22, 7, 0, 1288],
            [33, 9, 1, 1695],
            [44, 6, 1, 1192],
            [55, 6, 1, 1187],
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
        const pixel = new Uint8Array(4);
        gl.readPixels(380, 325, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return { ...stats, pixel: Array.from(pixel), glError: gl.getError() };
    });
    assert.equal(dense.sceneDraws, 1);
    assert.equal(dense.resolveDraws, dense.hdr ? 4 : 1);
    assert.equal(dense.mesh, null);
    assert.ok(dense.worldInstances >= 300);
    assert.equal(dense.instanceBytes, dense.worldInstances * 56);
    assert.equal(dense.imageTexUploadCount, ready.imageTexUploadCount);
    assert.equal(dense.materialCount, ready.materialCount);
    assert.equal(dense.glError, 0);
    assert.ok(dense.pixel[0] > 50 && dense.pixel[3] === 255);
    console.log('PBR dense scene:', JSON.stringify(dense));
    assert.deepEqual(errors, []);
} finally {
    clearTimeout(timeout);
    await browser?.close();
    server.kill();
}
