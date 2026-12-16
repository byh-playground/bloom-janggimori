import { rasterSurface, rasterSvg } from './sprite-world.js';
// SVG paths are authored only in assets/parts. This module owns assembly and presentation poses.
const ART_PALETTES = [
    { team: '#4f86d2', shade: '#3562a6', light: '#84adea', flag: '#78a8e6' },
    { team: '#db6258', shade: '#af4548', light: '#ef9b82', flag: '#ea7766' },
];
const ART_NAMES = {
    p: 'Soldier',
    g: 'Guard',
    h: 'Knight',
    e: 'Elephant',
    c: 'Cannon',
    r: 'Chariot',
    k: 'General',
};
// Root coordinates are x=0, y=0 at the feet. Rig order = back to front.
function part(name, x, y, s = 1, r = 0, tag = name) {
    return { name, x, y, s, r, tag };
}
function rider(x, y, s = 1, plume = false) {
    const a = [
        part('torso', x, y, s, 0, 'riderBody'),
        part('head', x, y - 10 * s, s, 0, 'riderHead'),
    ];
    if (plume) a.push(part('plume', x, y - 48 * s, s * 0.63, -0.12, 'plume'));
    a.push(part('helmet', x, y - 10 * s, s, 0, 'riderHelmet'));
    return a;
}
const ART_RIGS = {
    p: [
        part('boot', -11, -12, 0.86, 0, 'legBack'),
        part('boot', 11, -12, 0.86, 0, 'legFront'),
        part('arm', -19, -37, 0.82, 0.38, 'armBack'),
        part('torso', 0, -36, 0.96, 0, 'body'),
        part('head', 0, -45, 0.96, 0, 'head'),
        part('helmet', 0, -45, 0.96, 0, 'helmet'),
        part('arm', 19, -36, 0.85, -0.24, 'armFront'),
        part('spear', 28, -20, 0.85, 0.11, 'weapon'),
    ],
    g: [
        part('boot', -12, -12, 0.9, 0, 'legBack'),
        part('boot', 11, -12, 0.9, 0, 'legFront'),
        part('torso', 0, -36, 1, 0, 'body'),
        part('head', 0, -45, 0.98, 0, 'head'),
        part('helmet', 0, -45, 0.98, 0, 'helmet'),
        part('arm', 21, -38, 0.83, -0.3, 'armFront'),
        part('sword', 29, -25, 0.88, 0.38, 'weapon'),
        part('arm', -21, -37, 0.8, 0.3, 'armBack'),
        part('shield', -19, -27, 0.88, -0.05, 'shield'),
    ],
    h: [
        part('horseTail', -28, -28, 0.8, 0, 'tail'),
        part('horseLeg', -21, -22, 0.76, 0, 'legBack'),
        part('horseLeg', 20, -22, 0.76, 0, 'legBack2'),
        part('horseBody', 0, -25, 0.9, 0, 'body'),
        ...rider(-6, -55, 0.69, true),
        part('horseHead', 24, -34, 0.83, 0, 'mountHead'),
        part('horseLeg', -16, -19, 0.8, 0, 'legFront'),
        part('horseLeg', 24, -19, 0.8, 0, 'legFront2'),
    ],
    e: [
        part('elephantTail', -32, -28, 0.72, 0, 'tail'),
        part('elephantLeg', -24, -22, 0.75, 0, 'legBack'),
        part('elephantLeg', 17, -22, 0.75, 0, 'legBack2'),
        part('elephantBody', -4, -27, 0.89, 0, 'body'),
        ...rider(-10, -56, 0.68),
        part('elephantLeg', -24, -19, 0.8, 0, 'legFront'),
        part('elephantLeg', 16, -19, 0.8, 0, 'legFront2'),
        part('elephantHead', 24, -39, 0.79, 0, 'mountHead'),
        part('elephantTrunk', 43, -27, 0.65, 0.0, 'trunk'),
        part('elephantEar', 13, -40, 0.8, 0, 'ear'),
    ],
    c: [
        part('wheel', -22, -15, 0.72, 0, 'wheelBack'),
        part('wheel', 23, -15, 0.72, 0, 'wheelBack2'),
        ...rider(-11, -49, 0.7),
        part('cannonBase', -2, -25, 1, 0, 'body'),
        part('barrel', 3, -39, 0.91, -0.16, 'barrel'),
        part('wheel', -22, -14, 0.83, 0, 'wheel'),
        part('wheel', 18, -14, 0.83, 0, 'wheel2'),
    ],
    r: [
        part('wheel', -24, -14, 0.72, 0, 'wheelBack'),
        part('wheel', 23, -14, 0.72, 0, 'wheelBack2'),
        part('flag', -27, -54, 0.78, 0, 'flag'),
        ...rider(2, -49, 0.73, true),
        part('chariot', 0, -27, 0.98, 0, 'body'),
        part('wheel', -23, -15, 0.88, 0, 'wheel'),
        part('wheel', 23, -15, 0.88, 0, 'wheel2'),
    ],
    k: [
        part('cape', 0, -39, 1, 0, 'cape'),
        part('boot', -11, -12, 0.9, 0, 'legBack'),
        part('boot', 11, -12, 0.9, 0, 'legFront'),
        part('torso', 0, -37, 1.02, 0, 'body'),
        part('head', 0, -47, 1, 0, 'head'),
        part('crown', 0, -47, 1, 0, 'helmet'),
        part('arm', -20, -38, 0.86, 0.27, 'armBack'),
        part('arm', 21, -37, 0.86, -0.25, 'armFront'),
        part('scepter', 30, -22, 0.88, 0.16, 'weapon'),
    ],
};
// Assemble ranked rigs once. The crest has the helmet's pivot, including
// the rider's pose, so the plate cannot drift away during a jump.
const RANKED_RIGS = Object.fromEntries(
    Object.entries(ART_RIGS).map(([type, base]) => [
        type,
        [
            null,
            base,
            ...['circlet', 'wingedCirclet'].map((name) =>
                base.flatMap((part) =>
                    part.name === 'helmet'
                        ? [
                              part,
                              {
                                  ...part,
                                  name,
                                  s: name === 'wingedCirclet' ? part.s * 1.13 : part.s,
                              },
                          ]
                        : [part],
                ),
            ),
        ],
    ]),
);
export function rigFor(type, star) {
    return RANKED_RIGS[type][star];
}
const ART_SCALE = [0, 1, 1.1, 1.2];
const ART_EMBLEMS = {
    p: ['spear', 0.72, 0, 15],
    g: ['shield', 1.05, 0, 0],
    h: ['horseHead', 0.88, -4, 2],
    e: ['elephantHead', 0.9, 0, 6],
    c: ['barrel', 0.68, -3, 0],
    r: ['chariot', 0.69, 0, 7],
    k: ['crown', 0.86, 0, 24],
};

const PART_NAMES = [
    'head',
    'helmet',
    'circlet',
    'wingedCirclet',
    'plume',
    'torso',
    'arm',
    'boot',
    'spear',
    'sword',
    'shield',
    'crown',
    'cape',
    'scepter',
    'horseBody',
    'horseHead',
    'horseLeg',
    'horseTail',
    'elephantBody',
    'elephantHead',
    'elephantEar',
    'elephantTrunk',
    'elephantLeg',
    'elephantTail',
    'cannonBase',
    'barrel',
    'wheel',
    'chariot',
    'flag',
];
const ART_PARTS = Object.create(null);
const ART_ICONS = {};
const SYMBOL_ICONS = {};

const PIVOT = 64;
const SIZE = PIVOT * 2;
function artColor(key, side) {
    return ART_PALETTES[side ? 1 : 0][key];
}
function artPartSVG(name, side) {
    const source = ART_PARTS[name];
    if (!side) return source;
    return Object.entries(ART_PALETTES[0]).reduce(
        (svg, [key, value]) => svg.replaceAll(value, ART_PALETTES[1][key]),
        source,
    );
}
function artSVG(type, side) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-65 -112 136 120">${ART_RIGS[type].map((p) => `<g transform="translate(${p.x} ${p.y}) rotate(${(p.r * 180) / Math.PI}) scale(${p.s})">${artPartSVG(p.name, side)}</g>`).join('')}</svg>`;
}
function symbolSVG(type, side) {
    const [name, scale, x, y] = ART_EMBLEMS[type];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-36 -36 72 72"><circle r="33" fill="#f4dfb4" stroke="${artColor('shade', side)}" stroke-width="4"/><g transform="translate(${x} ${y}) scale(${scale})">${artPartSVG(name, side)}</g></svg>`;
}

// One shared, pre-dilated alpha sheet. Each outline follows the exact pose of its source part.
function prepareGoldRims(world, sources) {
    const columns = 6;
    const radius = 5;
    const cell = SIZE + 2 * (radius + 1);
    const frames = [];
    const sheet = rasterSurface(
        columns * cell,
        Math.ceil(sources.length / columns) * cell,
        (ctx) => {
            for (const [i, canvas] of sources.entries()) {
                const x = (i % columns) * cell;
                const y = Math.floor(i / columns) * cell;
                frames.push([x, y, cell, cell]);
                for (let j = 0; j < 8; j++) {
                    const angle = (j * Math.PI) / 4;
                    ctx.drawImage(
                        canvas,
                        x + radius + 1 + radius * Math.cos(angle),
                        y + radius + 1 + radius * Math.sin(angle),
                    );
                }
            }
            ctx.globalCompositeOperation = 'source-in';
            ctx.fillStyle = '#ffbd2c';
            ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        },
    );
    const rim = world.register('gold-rims', sheet, 0, 0, false, { emissiveColor: [1, 0.55, 0.04] });
    for (const [i, name] of PART_NAMES.entries())
        world.alias('rim:' + name, {
            material: rim.material,
            frame: frames[i],
            width: cell,
            height: cell,
            x: -cell / 2,
            y: -cell / 2,
        });
}
async function loadRigArt(world, boot) {
    boot.begin('parts', PART_NAMES.length);
    // Same authored SVG source supplies the shop portrait and the albedo sprite.
    // Browser rasterization occurs once, before starting the game.
    await Promise.all(
        PART_NAMES.map(async (name) => {
            const url = new URL('../assets/parts/' + name + '.svg', import.meta.url);
            const response = await fetch(url);
            if (!response.ok) throw new Error('Part asset unavailable: ' + url);
            const svg = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
            const group = svg.getElementById('part');
            if (!group) throw new Error('Invalid part SVG: ' + name);
            ART_PARTS[name] = group.innerHTML;
            boot.advance('parts');
        }),
    );
    // Deterministic atlas registration order, independent of network timing.
    boot.begin('sprites', PART_NAMES.length);
    const silhouettes = [];
    for (const name of PART_NAMES) {
        const first = artPartSVG(name, 0);
        for (const side of [0, 1]) {
            const source = artPartSVG(name, side);
            const key = name + side;
            if (side && source === first) {
                world.alias(key, world.get(name + '0'));
                continue;
            }
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="-64 -64 128 128">${source}</svg>`;
            const canvas = await rasterSvg(svg, SIZE);
            if (!side) silhouettes.push(canvas);
            world.register(key, canvas, PIVOT, PIVOT, true, {
                surface: 'part',
            });
        }
        boot.advance('sprites');
    }
    prepareGoldRims(world, silhouettes);
    for (const type of Object.keys(ART_RIGS))
        for (const side of [0, 1]) {
            const key = type + side;
            ART_ICONS[key] =
                'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(artSVG(type, side));
            SYMBOL_ICONS[key] =
                'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(symbolSVG(type, side));
        }
}
export {
    ART_NAMES,
    ART_RIGS,
    ART_PARTS,
    ART_PALETTES,
    ART_SCALE,
    ART_ICONS,
    ART_EMBLEMS,
    SYMBOL_ICONS,
    artSVG,
    artPartSVG,
    loadRigArt,
};
