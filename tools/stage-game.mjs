import { cp, mkdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildSimulation } from './build-simulation.mjs';
import { buildPwaRelease } from '../vendor/pwa-build.mjs';

const out = resolve(process.argv[2] ?? 'dist');
if (out === process.cwd()) throw new Error('Game staging must use a separate folder');
await mkdir(out, { recursive: true });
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
        'vendor/gamekit.json',
        'vendor/simulation-host.js',
        'vendor/simulation-host-worker.js',
        'src/simulation-runtime.js',
        'src/showcase-scenes.js',
        'src/online-model.js',
    ].map((file) => rm(join(out, file))),
);
await buildPwaRelease({ html: join(out, 'index.html'), out, check: false });
