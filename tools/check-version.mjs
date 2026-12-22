import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The product version is declared twice: package.json for tooling and the
// #version label in index.html for players. Nothing reads one from the
// other, so keep them from drifting apart.
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const label = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(
    /<span id="version">v([^<]+)<\/span>/,
)?.[1];
assert.ok(label, 'index.html #version label not found');
assert.equal(label, version, `index.html v${label} != package.json ${version}`);
console.log('Product version declarations match:', version);
