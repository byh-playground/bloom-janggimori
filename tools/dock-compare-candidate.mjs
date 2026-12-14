import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { ARENA_VIEWPORTS, measureArena, verifyArenaGeometry } from './arena-layout.e2e.mjs';

async function serve(cwd) {
    const port = await new Promise((resolve, reject) => {
        const server = createServer();
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const port = server.address().port;
            server.close(() => resolve(port));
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
    await mkdir('dock-evidence', { recursive: true });
    browser = await chromium.launch({
        headless: true,
        args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    for (const [index, server] of servers.entries()) {
        const label = index ? 'after' : 'before';
        const page = await browser.newPage({ viewport: ARENA_VIEWPORTS[0] });
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(server.url);
        await page.waitForFunction(() => window.__game?.renderStats().frame > 0);
        await page.evaluate(() => {
            const g = window.__game;
            g.reset(11);
            g.state.augmentOffers[0] = ['supply', 'assault', 'fortress'];
            g.renderUI();
        });
        await page.locator('#augmentChoices [data-augment="supply"]').click();
        await page.locator('#augmentDialog').waitFor({ state: 'hidden' });
        await page.evaluate(() => {
            const g = window.__game;
            g.state.gold[0] = 1234;
            const u = g.unit('r', 0, 3, null, null, 'fire');
            g.state.units.push(u);
            g.selected = u.id;
            g.renderUI();
        });
        await page.locator('#lock').click();
        assert.match(await page.locator('#reroll').textContent(), /무료/);
        assert.match(await page.locator('#lock').textContent(), /잠금 중/);
        assert.match(await page.locator('#quickSell').textContent(), /26/);
        for (const viewport of ARENA_VIEWPORTS) {
            const sample = await measureArena(page, viewport);
            const name = label + '-' + viewport.width + 'x' + viewport.height;
            const shot = await page.screenshot({
                path: 'dock-evidence/' + name + '.jpg',
                type: 'jpeg',
                quality: 75,
            });
            console.log(
                'DOCK_SAMPLE ' +
                    JSON.stringify({
                        label,
                        viewport: sample.viewport,
                        board: sample.board,
                        textIssues: sample.textIssues,
                    }),
            );
            if (viewport.width === 320)
                console.log('DOCK_IMAGE ' + name + ' ' + shot.toString('base64'));
            if (index) verifyArenaGeometry(sample);
        }
        const gold = await page.evaluate(() => window.__game.state.gold[0]);
        await page.locator('#reroll').click();
        assert.equal(await page.evaluate(() => window.__game.state.gold[0]), gold);
        assert.match(await page.locator('#reroll').textContent(), /2\s*G/);
        await page.locator('#quickSell').click();
        assert.equal(await page.evaluate(() => window.__game.state.gold[0]), gold + 26);
        assert.deepEqual(errors, []);
        await page.close();
    }
} finally {
    await browser?.close();
    for (const server of servers) server.child.kill();
}
