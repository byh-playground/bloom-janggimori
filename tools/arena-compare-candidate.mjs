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
        s.listen(0, '127.0.0.1', () => { const port = s.address().port; s.close(() => resolve(port)); });
    });
    const child = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd, stdio: 'ignore' });
    const url = 'http://127.0.0.1:' + port + '/?play=1';
    for (let i = 0; i < 50; i++) {
        try { if ((await fetch(url)).ok) return { child, url }; } catch { /* server startup */ }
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
    browser = await chromium.launch({ headless: true, args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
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
        const samples = [];
        for (const viewport of ARENA_VIEWPORTS) {
            const sample = await measureArena(page, viewport, { candidate: index === 1 });
            if (index) verifyArenaGeometry(sample);
            samples.push(sample);
            const name = label + '-' + viewport.width + 'x' + viewport.height;
            const shot = await page.screenshot({ path: 'arena-evidence/' + name + '.jpg', type: 'jpeg', quality: 75 });
            // Include two compact actual screenshots in the run log for the remote reviewer.
            if (viewport.width === 390) console.log('ARENA_IMAGE ' + name + ' ' + shot.toString('base64'));
        }
        assert.deepEqual(errors, []);
        all.push(samples);
        await page.close();
    }
    const comparisons = all[0].map((before, i) => {
        const after = all[1][i];
        assert.deepEqual(after.seedState, before.seedState);
        assert.ok(after.area > before.area, 'board must be larger at ' + before.viewport.join('x'));
        return { viewport: before.viewport, before: before.board, after: after.board, areaBefore: before.area, areaAfter: after.area, increasePct: Math.round((after.area / before.area - 1) * 1000) / 10, viewBox: after.viewBox };
    });
    console.log('ARENA_COMPARISON ' + JSON.stringify(comparisons));
    await writeFile('arena-evidence/metrics.json', JSON.stringify({ comparisons, before: all[0], after: all[1] }, null, 2));
} finally {
    await browser?.close();
    for (const server of servers) server.child.kill();
}
