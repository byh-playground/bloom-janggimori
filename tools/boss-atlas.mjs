// Offline only. ORMH alpha stores height, so write raw bytes without alpha compositing.
import { readFile, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { distances, encodeSurface, smooth } from '../src/material-art.js';
import { BOSS_TYPES } from '../src/raid.js';

const root = 'assets/raid/';
const { width, height, rigs } = JSON.parse(await readFile(root + 'boss-atlas.json', 'utf8'));
const image = PNG.sync.read(await readFile(root + 'boss-atlas.png'));
if (image.width !== width || image.height !== height) throw Error('Boss atlas dimensions differ');
const size = width * height;
const heights = new Float32Array(size);
const rough = new Float32Array(size).fill(1);
const metal = new Float32Array(size);
const occlusion = new Float32Array(size).fill(1);
const occupied = new Uint8Array(size);

// Keep ink matte. Gold is limited to ornaments so orange fur and cheeks stay soft.
function finish(part) {
    const name = part.name;
    if (/금줄|금방울|금장|목방울|광배/.test(name)) return 'gold';
    if (/뿔|tusk/.test(name)) return 'ivory';
    if (/여의주|물결|불꽃|바람|근두운/.test(name)) return 'glaze';
    if (part.tag === 'shell' || /등껍질|똬리|영물 뱀/.test(name)) return 'shell';
    if (/날개|꼬리깃/.test(name)) return 'feather';
    if (/망토|목도리|복주머니|목줄/.test(name)) return 'cloth';
    if (/양털|mane/.test(name)) return 'wool';
    return 'fur';
}
const finishes = {
    gold: [0.3, 0.67],
    ivory: [0.42, 0],
    glaze: [0.28, 0],
    shell: [0.43, 0],
    feather: [0.58, 0],
    cloth: [0.82, 0],
    wool: [0.93, 0],
    fur: [0.75, 0],
};
function bake(part) {
    const [px, py, w, h] = part.frame;
    if (px < 0 || py < 0 || w < 1 || h < 1 || px + w > width || py + h > height)
        throw Error(part.name);
    const family = finish(part);
    const mask = new Uint8Array(w * h);
    const ink = new Uint8Array(w * h);
    const { data } = image;
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const i = y * w + x,
                j = (py + y) * width + px + x,
                k = j * 4;
            if (occupied[j]) throw Error('Overlapping frame ' + part.name);
            occupied[j] = 1;
            const r = data[k],
                g = data[k + 1],
                b = data[k + 2];
            // Dark blue shells and purple bodies retain relief inside their burgundy outline.
            ink[i] = Math.max(r, g, b) < 96 && b < r + 24 && g < 85 ? 1 : 0;
            mask[i] = data[k + 3] >= 128 && !ink[i] ? 1 : 0;
        }
    const d = distances(mask, w, h);
    const radius = Math.max(3, Math.min(w, h) * 0.22);
    let raised = 0;
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const i = y * w + x,
                j = (py + y) * width + px + x,
                k = j * 4,
                a = data[k + 3] / 255;
            if (!a) continue;
            if (ink[i]) {
                heights[j] = 0.035 * a;
                rough[j] = 0.92;
                occlusion[j] = 0.91;
                continue;
            }
            const r = data[k],
                g = data[k + 1],
                b = data[k + 2];
            const warm = b < 105 && r > 158 && g > r * 0.56 && r > b * 1.65 && g > b * 1.45;
            const trim = warm && /등껍질|망토|복주머니|목줄|b09\.머리|b15\.머리/.test(part.name);
            const material = trim ? 'gold' : family === 'gold' && !warm ? 'glaze' : family;
            const [matte, metallic] = finishes[material];
            const edge = smooth(d[i] / Math.min(8, radius)),
                dome = smooth(d[i] / radius);
            const grain =
                material === 'wool'
                    ? 0.012 * Math.sin(x * 0.62) * Math.sin(y * 0.55)
                    : material === 'feather'
                      ? 0.008 * Math.sin(x * 0.72 + y * 0.4)
                      : material === 'shell'
                        ? 0.006 * Math.sin(x * 0.32) * Math.cos(y * 0.35)
                        : 0;
            heights[j] = a * (0.1 + 0.35 * edge + 0.39 * dome + edge * grain);
            rough[j] = matte + grain;
            metal[j] = metallic;
            occlusion[j] = 0.83 + 0.17 * edge;
            if (heights[j] > 0.11) raised++;
        }
    if (!raised) throw Error('Empty relief ' + part.name);
}
const parts = Object.keys(BOSS_TYPES).flatMap((type) => rigs[type].parts);
for (const part of parts) bake(part);
const maps = encodeSurface(image, { heights, rough, metal, ao: (i) => occlusion[i] }, 5.2);
for (const name of ['normal', 'ormh']) {
    const bytes = PNG.sync.write(maps[name]);
    await writeFile(root + 'boss-' + name + '.png', bytes);
    console.log(name, bytes.length);
}
console.log(Object.keys(BOSS_TYPES).length, 'bosses,', parts.length, 'parts');
