import './check-gamekit.mjs';
import { cp, mkdir, readdir, rm, rmdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { stageBrowserRelease, verifyBrowserRelease } from '../vendor/browser-build.mjs';
import { buildSimulation } from './build-simulation.mjs';
import { buildPwaRelease } from '../vendor/pwa-build.mjs';

const out = resolve(process.argv[2] ?? 'dist');
if (out === process.cwd()) throw new Error('Game staging must use a separate folder');
await mkdir(out, { recursive: true });
// Only replace a previous verified release. Never clear arbitrary user folders.
if ((await readdir(out)).includes('gamekit-app')) {
    const previous = await verifyBrowserRelease({ outDir: out, community: true });
    for (const file of Object.keys(previous.files)) await rm(join(out, file));
    await rmdir(join(out, 'gamekit-app'));
    await rm(join(out, 'gamekit-release.json'));
}
await Promise.all(
    [
        'index.html',
        'src',
        'vendor',
        'assets',
        'community',
        'manifest.webmanifest',
        'sw.js',
        'pwa',
        'opengame.json',
    ].map((name) => cp(name, join(out, name), { recursive: true })),
);
await buildSimulation(out);
await Promise.all(
    [
        'vendor/pwa-build.mjs',
        'vendor/browser-build.mjs',
        'vendor/browser-loader.js',
        'vendor/gamekit.json',
        'vendor/simulation-host.js',
        'vendor/simulation-host-worker.js',
        'src/simulation-runtime.js',
        'src/showcase-scenes.js',
        'src/online-model.js',
    ].map((file) => rm(join(out, file))),
);
await stageBrowserRelease({ outDir: out, community: true });
await buildPwaRelease({ html: join(out, 'index.html'), out, check: false });
await verifyBrowserRelease({ outDir: out, community: true });
