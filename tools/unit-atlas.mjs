// Authoring tool only: the shipping game consumes the aligned PNG planes and JSON.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

import { ART_PALETTES, PART_NAMES } from '../src/unit-parts.js';

const ROOT = 'assets/atlases/units/';
const size = 128;
const source = Object.fromEntries(
    await Promise.all(
        PART_NAMES.map(async (name) => [
            name,
            await readFile('tools/art-source/units/' + name + '.svg', 'utf8'),
        ]),
    ),
);
const author = await readFile('src/material-art.js', 'utf8');
const browser = await chromium.launch({ headless: true });
try {
    const page = await browser.newPage();
    const result = await page.evaluate(
        async ({ source, palettes, author, size }) => {
            const { authorSurface } = await import(
                'data:text/javascript;charset=utf-8,' + encodeURIComponent(author)
            );
            const canvas = (width, height) => {
                const node = document.createElement('canvas');
                node.width = width;
                node.height = height;
                return node;
            };
            const cells = [];
            const keys = {};
            for (const [name, xml] of Object.entries(source)) {
                const doc = new DOMParser().parseFromString(xml, 'image/svg+xml');
                const group = doc.getElementById('part');
                if (!group) throw new Error('Missing source part: ' + name);
                const first = group.innerHTML;
                for (const side of [0, 1]) {
                    const key = name + side;
                    const markup = side
                        ? Object.entries(palettes[0]).reduce(
                              (svg, [k, v]) => svg.replaceAll(v, palettes[1][k]),
                              first,
                          )
                        : first;
                    if (side && markup === first) {
                        keys[key] = name + '0';
                        continue;
                    }
                    const image = new Image();
                    const svg =
                        '<svg xmlns="http://www.w3.org/2000/svg" width="' +
                        size +
                        '" height="' +
                        size +
                        '" viewBox="-64 -64 128 128">' +
                        markup +
                        '</svg>';
                    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
                    await image.decode();
                    const ctx = canvas(size, size).getContext('2d');
                    ctx.drawImage(image, 0, 0);
                    const pixels = ctx.getImageData(0, 0, size, size).data;
                    let left = size,
                        top = size,
                        right = -1,
                        bottom = -1;
                    for (let y = 0; y < size; y++)
                        for (let x = 0; x < size; x++)
                            if (pixels[(y * size + x) * 4 + 3]) {
                                left = Math.min(left, x);
                                top = Math.min(top, y);
                                right = Math.max(right, x);
                                bottom = Math.max(bottom, y);
                            }
                    if (right < 0) throw new Error('Empty part: ' + key);
                    const x = Math.max(0, left - 2);
                    const y = Math.max(0, top - 2);
                    const width = Math.min(size, right + 3) - x;
                    const height = Math.min(size, bottom + 3) - y;
                    const data = new Uint8Array(ctx.getImageData(x, y, width, height).data);
                    const original = data.slice();
                    const textures = authorSurface({ width, height, data }, 'part');
                    // Material-aware paint polish. No shape, eye, stroke or alpha changes:
                    // broad, restrained tonal variation for metal, cloth and skin.
                    for (let i = 0; i < width * height; i++) {
                        const j = i * 4;
                        if (data[j + 3] !== original[j + 3])
                            throw new Error('Alpha changed: ' + key);
                        if (!data[j + 3] || Math.max(...original.subarray(j, j + 3)) < 100)
                            continue;
                        const relief = textures.ormh.data[j + 3] / 255;
                        const metal = textures.ormh.data[j + 2] / 255;
                        const t = Math.floor(i / width) / Math.max(1, height - 1);
                        const tone = 1 + relief * (0.1 - 0.13 * t + metal * 0.035);
                        for (let c = 0; c < 3; c++)
                            data[j + c] = Math.min(255, Math.round(data[j + c] * tone));
                    }
                    keys[key] = key;
                    cells.push({
                        key,
                        width,
                        height,
                        pivot: [size / 2 - x, size / 2 - y],
                        textures,
                    });
                }
            }
            // Compact deterministic shelf packing; leave a transparent gutter between frames.
            const width = 512;
            let x = 2,
                y = 2,
                row = 0;
            cells.sort((a, b) => b.height - a.height || a.key.localeCompare(b.key));
            const frames = {};
            for (const c of cells) {
                if (x + c.width + 2 > width) {
                    x = 2;
                    y += row + 4;
                    row = 0;
                }
                frames[c.key] = { frame: [x, y, c.width, c.height], pivot: c.pivot };
                x += c.width + 4;
                row = Math.max(row, c.height);
            }
            const height = y + row + 2;
            const maps = Object.fromEntries(
                ['albedo', 'normal', 'orm', 'height'].map((name) => [
                    name,
                    canvas(width, height).getContext('2d'),
                ]),
            );
            for (const c of cells) {
                const [x, y] = frames[c.key].frame;
                const { albedo, normal, ormh } = c.textures;
                const orm = new Uint8ClampedArray(ormh.data);
                const h = new Uint8ClampedArray(orm.length);
                for (let j = 0; j < orm.length; j += 4) {
                    h[j] = h[j + 1] = h[j + 2] = orm[j + 3];
                    h[j + 3] = orm[j + 3] = 255;
                }
                const planes = { albedo: albedo.data, normal: normal.data, orm, height: h };
                for (const [name, data] of Object.entries(planes))
                    maps[name].putImageData(
                        new ImageData(new Uint8ClampedArray(data), c.width, c.height),
                        x,
                        y,
                    );
            }
            const mapping = { width, height, frames, keys };
            const png = Object.fromEntries(
                Object.entries(maps).map(([name, ctx]) => [
                    name,
                    ctx.canvas.toDataURL('image/png').split(',')[1],
                ]),
            );
            return { mapping, png };
        },
        { source, palettes: ART_PALETTES, author, size },
    );
    await mkdir(ROOT, { recursive: true });
    await writeFile(ROOT + 'atlas.json', JSON.stringify(result.mapping, null, 2) + '\n');
    for (const [name, base64] of Object.entries(result.png))
        await writeFile(ROOT + name + '.png', Buffer.from(base64, 'base64'));
    console.log(
        'Unit atlas:',
        result.mapping.width,
        result.mapping.height,
        Object.keys(result.mapping.frames).length,
        'unique frames;',
        Object.keys(result.mapping.keys).length,
        'team keys',
    );
} finally {
    await browser.close();
}
