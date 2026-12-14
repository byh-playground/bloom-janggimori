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
async function capture(page, name) {
    const path = 'artifacts/' + name + '.png';
    await page.screenshot({ path });
    const b64 = (await readFile(path)).toString('base64'),
        chunks = b64.match(/.{1,2000}/g);
    for (let i = 0; i < chunks.length; i++)
        console.log('SHOT:' + name + ':' + i + ':' + chunks.length + ':' + chunks[i]);
}
try {
    await mkdir('artifacts', { recursive: true });
    for (const port of [8765, 8766]) {
        for (let i = 0; i < 50; i++) {
            try {
                if ((await fetch('http://127.0.0.1:' + port)).ok) break;
            } catch {
                /* server starting */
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
            viewport: { width: 1024, height: 900 },
            deviceScaleFactor: 1,
        });
        const errors = [];
        page.on('pageerror', (e) => {
            errors.push(e.message);
            console.log('VISUAL_ERROR', name, e.message);
        });
        page.on('console', (m) => {
            if (m.type() === 'error') console.log('CONSOLE_ERROR', name, m.text());
        });
        await page.goto('http://127.0.0.1:' + port);
        await page.waitForFunction(() => window.__game?.renderStats().frame > 0);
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
        await capture(page, name + '-idle');
        // Deterministic real combat: choose a tick with a recent hit, then keep the sampled state
        // in a render-only shop snapshot so the screenshot clock cannot advance.
        const info = await page.evaluate(async () => {
            const g = window.__game,
                s = g.state;
            g.startBattle();
            let steps = 0;
            while (s.phase === 'battle' && steps++ < 180) {
                g.step();
                const fresh = s.fx.filter((e) => e.kind === 'hit' || e.kind === 'counter');
                if (
                    fresh.some((e) => s.timeMs - e.timeMs <= 50) &&
                    s.tick > 25 &&
                    fresh.length >= 2
                )
                    break;
            }
            const events = s.fx.map((e) => ({
                kind: e.kind,
                x: e.x,
                y: e.y,
                timeMs: e.timeMs,
                type: e.sourceType,
            }));
            s.phase = 'shop';
            g.renderUI();
            const { drawBoard } = await import('/src/render.js');
            drawBoard();
            return { tick: s.tick, time: s.timeMs, events, stats: g.renderStats() };
        });
        console.log('SCENE ' + name + ' ' + JSON.stringify(info));
        assert.ok(info.events.some((e) => e.kind === 'hit' || e.kind === 'counter'));
        await capture(page, name + '-combat');
        const later = await page.evaluate(async () => {
            const g = window.__game;
            const s = g.state;
            s.phase = 'battle';
            const stop = s.tick + 45;
            while (s.phase === 'battle' && s.tick < stop) g.step();
            s.phase = 'shop';
            g.renderUI();
            const { drawBoard } = await import('/src/render.js');
            drawBoard();
            return { tick:s.tick, events:s.fx.map(e=>({kind:e.kind,type:e.sourceType,age:s.timeMs-e.timeMs})),stats:g.renderStats() };
        });
        console.log('LATER ' + name + ' ' + JSON.stringify(later));
        await capture(page, name + '-later');
        if (name === 'after') {
            await page.setViewportSize({ width: 390, height: 844 });
            await page.waitForTimeout(100);
            await capture(page, 'after-mobile');
            assert.equal(info.stats.sceneDraws, 1);
            assert.ok(info.stats.activeLights > 2);
            assert.ok(info.stats.surfaceMaterials >= 35);
        }
        assert.deepEqual(errors, []);
        await page.close();
    }
} finally {
    await browser?.close();
    for (const s of servers) s.kill();
}
