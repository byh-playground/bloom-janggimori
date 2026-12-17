import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { buildPwaSimulationAssets } from '../vendor/pwa-build.mjs';

export async function buildSimulation(out) {
    const lock = JSON.parse(await readFile('vendor/gamekit.json', 'utf8'));
    const readPinned = async (file) => ({
        bytes: await readFile('vendor/' + file),
        sha256: lock.modules.find((entry) => entry.file === file)?.sha256,
    });
    const compiled = await build({
        entryPoints: ['src/simulation-runtime.js'],
        platform: 'browser',
        bundle: true,
        format: 'esm',
        write: false,
        legalComments: 'inline',
        target: ['es2022'],
        minify: true,
    });
    const result = await buildPwaSimulationAssets({
        out,
        assetDirectory: 'src/assets-simulation',
        entry: 'src/simulation-assets.js',
        runtime: compiled.outputFiles[0].contents,
        host: await readPinned('simulation-host.js'),
        worker: await readPinned('simulation-host-worker.js'),
    });
    console.log('GameKit simulation assets:', result);
}
