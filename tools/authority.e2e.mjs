import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { verifyWorkerDuel } from './worker-duel.e2e.mjs';
import { verifyLocaleAndLayout } from './locale-layout.e2e.mjs';

const out = await mkdtemp(join(tmpdir(), 'janggimori-authority-'));
const mime = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.css': 'text/css',
    '.mp3': 'audio/mpeg',
    '.png': 'image/png',
    '.avif': 'image/avif',
    '.webmanifest': 'application/manifest+json',
};
const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    const entry = url.pathname.replace(/^\/(?:bloom-janggimori\/|embed\/)?/, '');
    if (entry === 'frames.html') {
        return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html>');
    }
    if (entry === 'embed-test.html') {
        return res
            .writeHead(200, { 'content-type': 'text/html' })
            .end(
                '<!doctype html><iframe sandbox="allow-scripts allow-same-origin" width="390" height="844" src="/embed/"></iframe>',
            );
    }
    const file = resolve(out, entry || 'index.html');
    if (!file.startsWith(out + sep)) return res.writeHead(404).end();
    try {
        const bytes = await readFile(file);
        res.writeHead(200, {
            'content-type': mime[extname(file)] ?? 'application/octet-stream',
            'cache-control': 'no-cache',
        }).end(bytes);
    } catch {
        res.writeHead(404).end();
    }
});
const startedAt = Date.now();
const mark = (label) =>
    console.log('[+%ds] %s', Math.round((Date.now() - startedAt) / 1000), label);
const deadline = setTimeout(() => {
    console.error('Authority browser scenarios ran out of time');
    process.exit(1);
}, 175_000);
let browser;
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + server.address().port;
const pages = base + '/bloom-janggimori/';
const mobile = { viewport: { width: 390, height: 844 } };
async function exerciseMatch(page, address, mode, bossMode) {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(address, { waitUntil: 'commit' });
    await page.locator('#splash').waitFor({ state: 'hidden', timeout: 60_000 });
    assert.equal(await page.evaluate(() => window.__game.hostMode), mode);
    assert.equal(await page.evaluate(() => window.__game.state.bossMode), bossMode);
    await page.locator('#augmentDialog').waitFor({ state: 'visible' });
    await page.locator('#augmentChoices [data-augment]').first().click();
    await page.locator('#augmentDialog').waitFor({ state: 'hidden' });
    await page.locator('#shop button[data-i="0"]').click();
    // Troop Support can make the first purchase free; observe the offer and acquired piece.
    await page.waitForFunction(() => {
        const state = window.__game.state;
        return state.shops[0][0] === null && state.units.some((u) => u.s === 0 && u.x === null);
    });
    await page.locator('#start').click();
    await page.waitForFunction(
        () => window.__game.state.phase === 'battle' && window.__game.state.tick >= 4,
    );
    assert.deepEqual(errors, []);
    console.log(
        '%s %s: purchase and combat tick emitted by authority',
        mode,
        bossMode ? 'raid' : 'solo',
    );
}
try {
    execFileSync(process.execPath, ['tools/stage-game.mjs', out], { stdio: 'inherit' });
    browser = await chromium.launch({
        args: [
            '--enable-webgl',
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader',
            '--disable-features=WebRtcHideLocalIpsWithMdns',
        ],
    });
    const updated = await browser.newContext(mobile);
    const page = await updated.newPage();
    await exerciseMatch(page, pages + '?play=1&lang=ko', 'transfer', false);
    mark('transfer done');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await exerciseMatch(page, pages + '?raid=1&lang=ko', 'shared', true);
    assert.equal(await page.evaluate(() => crossOriginIsolated), true);
    mark('shared done');
    await updated.setOffline(true);
    await page.reload({ waitUntil: 'commit' });
    await page.locator('#splash').waitFor({ state: 'hidden', timeout: 60_000 });
    assert.equal(await page.evaluate(() => window.__game.hostMode), 'shared');
    mark('offline done');
    await updated.close();

    const legacy = await browser.newContext(mobile);
    await legacy.addInitScript(() =>
        Object.defineProperty(globalThis, 'Worker', { value: undefined }),
    );
    await exerciseMatch(await legacy.newPage(), pages + '?play=1&lang=en', 'inline', false);
    mark('inline done');
    await legacy.close();

    const embedded = await browser.newPage(mobile);
    await embedded.goto(base + '/embed-test.html');
    const child = embedded.frameLocator('iframe');
    await child.locator('#mainMenu').waitFor({ state: 'visible' });
    assert.equal(await child.locator('#pwaInstall').isHidden(), true);
    const frame = await (await embedded.locator('iframe').elementHandle()).contentFrame();
    assert.equal(
        await frame.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())),
        false,
    );
    const preloads = await frame.evaluate(() => {
        const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent);
        return [...document.querySelectorAll('link[rel="modulepreload"]')].map((link) => {
            const href = link.getAttribute('href');
            const path = href.split('?')[0];
            return {
                path,
                entry: link.hasAttribute('data-community-entry'),
                stamped:
                    map.imports[path] === href &&
                    !!link.integrity &&
                    map.integrity[href] === link.integrity,
            };
        });
    });
    const release = JSON.parse(await readFile(join(out, 'gamekit-release.json'), 'utf8'));
    for (const name of ['entry', 'app', 'preview']) {
        const path = './' + release.entries['src/' + name + '.js'];
        assert.ok(path.startsWith('./gamekit-app/'));
        assert.deepEqual(
            preloads.find((item) => item.path === path),
            {
                path,
                entry: name === 'entry',
                stamped: true,
            },
        );
    }
    mark('embed done');
    await embedded.close();

    await verifyLocaleAndLayout(browser, pages);
    mark('locale done');
    const loopback = process.env.JANGGI_TEST_CARRIER === 'loopback';
    await verifyWorkerDuel(browser, base, loopback);
    mark('duel done');
    await verifyWorkerDuel(browser, base, loopback, { timeout: true });
} finally {
    clearTimeout(deadline);
    await browser?.close();
    await new Promise((done) => server.close(done));
    await rm(out, { recursive: true, force: true });
}
