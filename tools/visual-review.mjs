import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const servers = [
    spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], { stdio: 'ignore' }),
    spawn(
        'python3',
        [
            '-m',
            'http.server',
            '8766',
            '--bind',
            '127.0.0.1',
            '--directory',
            '/tmp/janggimori-baseline',
        ],
        { stdio: 'ignore' },
    ),
];
let browser;
try {
    await mkdir('artifacts', { recursive: true });
    for (const port of [8765, 8766]) {
        for (let i = 0; i < 50; i++) {
            try {
                if ((await fetch('http://127.0.0.1:' + port)).ok) break;
            } catch {
                /* starting */
            }
            await new Promise((r) => setTimeout(r, 100));
        }
    }
    browser = await chromium.launch({
        headless: true,
        args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    for (const [name, port] of [
        ['before', 8766],
        ['after', 8765],
    ]) {
        const page = await browser.newPage({
            viewport: { width: 390, height: 844 },
            deviceScaleFactor: 1,
        });
        page.on('pageerror', (error) => console.log('VISUAL_ERROR', name, error.message));
        await page.goto('http://127.0.0.1:' + port);
        await page.waitForFunction(() => window.__game?.state?.phase === 'shop');
        if (name === 'after')
            await page.waitForFunction(() => window.__game.renderStats().frame > 0);
        // Freeze the display clock and force identical scene parameters, not the ongoing RAF.
        await page.evaluate(async () => {
            const g = window.__game;
            g.reset(11);
            g.setSkin('cute');
            const state = g.state;
            state.units = [];
            const types = ['p', 'g', 'h', 'e', 'c', 'r'];
            for (const side of [0, 1]) {
                state.units.push(g.unit('k', side, 1, 4, side ? 1 : 8));
                for (let i = 0; i < 6; i++)
                    state.units.push(
                        g.unit(types[i], side, 1 + (i % 3), [0, 1, 3, 5, 7, 8][i], side ? 3 : 6),
                    );
            }
            g.renderUI();
            const { viewState } = await import('/src/view-state.js');
            Object.defineProperty(viewState, 'frameTimeMs', {
                get: () => 1200,
                set: () => {},
                configurable: true,
            });
            Object.defineProperty(viewState, 'offsetMs', {
                get: () => 0,
                set: () => {},
                configurable: true,
            });
            const { drawBoard } = await import('/src/render.js');
            drawBoard();
        });
        for (const mode of ['cute', 'classic', 'symbol']) {
            await page.evaluate((mode) => {
                window.__game.setSkin(mode);
                window.__game.renderUI();
            }, mode);
            await page.waitForTimeout(150);
            const path = 'artifacts/' + name + '-' + mode + '.png';
            await page.screenshot({ path });
            if (mode === 'cute' || name === 'after') {
                const b64 = (await readFile(path)).toString('base64');
                const chunks = b64.match(/.{1,2000}/g);
                for (let i = 0; i < chunks.length; i++)
                    console.log(
                        'SHOT:' +
                            name +
                            '-' +
                            mode +
                            ':' +
                            i +
                            ':' +
                            chunks.length +
                            ':' +
                            chunks[i],
                    );
            }
        }
        if (name === 'after') {
            await page.evaluate(() => {
                window.__game.setSkin('cute');
                window.__game.renderUI();
            });
            await page.setViewportSize({ width: 1280, height: 800 });
            await page.waitForTimeout(200);
            const path = 'artifacts/after-desktop.png';
            await page.screenshot({ path });
            const b64 = (await readFile(path)).toString('base64'),
                chunks = b64.match(/.{1,2000}/g);
            for (let i = 0; i < chunks.length; i++)
                console.log('SHOT:after-desktop:' + i + ':' + chunks.length + ':' + chunks[i]);
            assert.equal(await page.evaluate(() => window.__game.renderStats().sceneDraws), 1);
        }
        await page.close();
    }
} finally {
    await browser?.close();
    for (const s of servers) s.kill();
}
