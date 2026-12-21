import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const manifest = JSON.parse(
    readFileSync(new URL('../vendor/gamekit.json', import.meta.url), 'utf8'),
);
for (const { file, sha256 } of [...manifest.modules, ...manifest.browserBuild.files]) {
    const bytes = readFileSync(new URL('../vendor/' + file, import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256, file);
}
console.log('Pinned GameKit modules verified:', manifest.version);
