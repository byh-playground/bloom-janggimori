import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { ARENA_VIEWPORTS, measureArena, verifyArenaGeometry } from './arena-layout.e2e.mjs';

async function serve(cwd) {
    const port = await new Promise((resolve, reject) => {
        const s = createServer();
        s.on('error', reject);
        s.listen(0, '127.0.0.1', () => {
            const port = s.address().port;
            s.close(() => resolve(port));
        });
    });
    const child = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
        cwd,
        stdio: 'ignore',
    });
    const url = 'http://127.0.0.1:' + port + '/?play=1';
    for (let i = 0; i < 50; i++) {
        try {
            if ((await fetch(url)).ok) return { child, url };
        } catch {
            /* startup */
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    child.kill();
    throw Error('HTTP server startup failed');
}
const servers = [];
let browser;
try {
    servers.push(await serve(process.argv[2]));
    servers.push(await serve(process.cwd()));
    await mkdir('arena-evidence', { recursive: true });
    browser = await chromium.launch({
        headless: true,
        args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    const all = [];
    for (const [index, server] of servers.entries()) {
        const label = index ? 'after' : 'before';
        const page = await browser.newPage({ viewport: ARENA_VIEWPORTS[0] });
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(server.url);
        await page.waitForFunction(() => window.__game?.renderStats().frame > 0);
        await page.evaluate(() => window.__game.reset(11));
        await page.locator('#augmentChoices [data-augment]').first().click();
        await page.locator('#augmentDialog').waitFor({ state: 'hidden' });
        await page.evaluate(() => {
            const g = window.__game;
            // Identical crowded visible fixture, not a fake board or UI screenshot.
            const board = g.state.units.filter((u) => u.t === 'k');
            for (const [t, side, star, x, y, element] of [
                ['r', 0, 1, 0, 6, 'fire'],
                ['h', 0, 1, 3, 5, 'water'],
                ['p', 0, 1, 4, 6, 'fire'],
                ['g', 0, 2, 3, 8, 'earth'],
                ['c', 0, 1, 6, 7, 'metal'],
                ['e', 0, 1, 8, 6, 'wood'],
                ['e', 1, 1, 0, 3, 'wood'],
                ['c', 1, 1, 2, 2, 'metal'],
                ['p', 1, 1, 4, 3, 'fire'],
                ['r', 1, 1, 8, 3, 'earth'],
                ['h', 1, 2, 6, 4, 'water'],
                ['g', 1, 1, 5, 1, 'earth'],
            ])
                board.push(g.unit(t, side, star, x, y, element));
            g.state.units = board;
            g.selected = null;
            g.renderUI();
        });
        const samples = [];
        for (const viewport of ARENA_VIEWPORTS) {
            const sample = await measureArena(page, viewport, { candidate: index === 1 });
            console.log('ARENA_SAMPLE ' + JSON.stringify({ label, viewport: sample.viewport, board: sample.board, canvas: sample.canvas, rail: sample.controls.synergyBar, rigCssScale: sample.rigCssScale, columnPitch: sample.columnPitch, rowPitch: sample.rowPitch }));
            if (index) verifyArenaGeometry(sample);
            samples.push(sample);
            const name = label + '-' + viewport.width + 'x' + viewport.height;
            const shot = await page.screenshot({
                path: 'arena-evidence/' + name + '.jpg',
                type: 'jpeg',
                quality: 80,
            });
            if (viewport.width === 390)
                console.log('ARENA_IMAGE ' + name + ' ' + shot.toString('base64'));
        }
        assert.deepEqual(errors, []);
        all.push(samples);
        await page.close();
    }
    const comparisons = all[0].map((before, i) => {
        const after = all[1][i];
        assert.deepEqual(after.seedState, before.seedState);
        const pieceIncreasePct =
            Math.round((after.rigCssScale / before.rigCssScale - 1) * 1000) / 10;
        const columnIncreasePct =
            Math.round((after.columnPitch / before.columnPitch - 1) * 1000) / 10;
        return {
            viewport: before.viewport,
            boardBefore: before.board,
            boardAfter: after.board,
            rigBefore: before.rigCssScale,
            rigAfter: after.rigCssScale,
            pieceIncreasePct,
            columnBefore: before.columnPitch,
            columnAfter: after.columnPitch,
            columnIncreasePct,
            rowBefore: before.rowPitch,
            rowAfter: after.rowPitch,
            viewBox: after.viewBox,
        };
    });
    console.log('ARENA_COMPARISON ' + JSON.stringify(comparisons));
    await writeFile(
        'arena-evidence/metrics.json',
        JSON.stringify({ comparisons, before: all[0], after: all[1] }, null, 2),
    );
    for (const sample of comparisons) {
        assert.ok(
            sample.pieceIncreasePct >= 15,
            'piece must be visibly larger at ' + sample.viewport.join('x'),
        );
        assert.ok(sample.columnIncreasePct >= -0.5, 'horizontal grid spacing must not shrink');
    }
} finally {
    await browser?.close();
    for (const server of servers) server.child.kill();
}
