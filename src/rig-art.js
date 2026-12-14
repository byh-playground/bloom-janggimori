import { MeshBuilder } from '../vendor/rendering.js';
import { createVectorAssetLoader } from '../vendor/vector-assets-loader.js';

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

const PART_NAMES = ["head","helmet","plume","torso","arm","boot","spear","sword","shield","crown","cape","scepter","horseBody","horseHead","horseLeg","horseTail","elephantBody","elephantHead","elephantEar","elephantTrunk","elephantLeg","elephantTail","cannonBase","barrel","wheel","chariot","flag"];
const ART_PARTS = Object.create(null);
const ART_ICONS = {};
const SYMBOL_ICONS = {};
const meshes = new Map();
const symbolMeshes = new Map();
const poses = new Map();
const PIVOT = 64;
const rgb = (hex) => Number.parseInt(hex.slice(1), 16);
const colors = Object.entries(ART_PALETTES[0]).map(([key, value]) => [
    rgb(value),
    rgb(ART_PALETTES[1][key]),
]);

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
function localGeometry(geometry, side) {
    const vertices = new Float32Array(geometry.vertices);
    for (let i = 0; i < vertices.length; i += geometry.strideFloats) {
        vertices[i] -= PIVOT;
        vertices[i + 1] -= PIVOT;
        if (side) {
            const key =
                (Math.round(vertices[i + 2] * 255) << 16) |
                (Math.round(vertices[i + 3] * 255) << 8) |
                Math.round(vertices[i + 4] * 255);
            const replacement = colors.find(([from]) => from === key);
            if (replacement) {
                const to = replacement[1];
                vertices[i + 2] = ((to >> 16) & 255) / 255;
                vertices[i + 3] = ((to >> 8) & 255) / 255;
                vertices[i + 4] = (to & 255) / 255;
            }
        }
    }
    return { ...geometry, vertices };
}

async function loadRigArt(context) {
    // Fetch each authored SVG exactly once, using the same bytes for the loader and portraits.
    const source = new Map();
    const loader = createVectorAssetLoader({
        maxEntries: PART_NAMES.length,
        async fetch(url) {
            const response = await fetch(url);
            if (response.ok) source.set(String(url), await response.clone().text());
            return response;
        },
    });
    try {
        const parts = new Map(
            await Promise.all(
                PART_NAMES.map(async (name) => {
                    const url = new URL('../assets/parts/' + name + '.svg', import.meta.url).href;
                    const asset = await loader.load(url, {
                        sourcePath: 'assets/parts/' + name + '.svg',
                        curveSegments: 8,
                        strokeArcDivisions: 6,
                    });
                    const svg = new DOMParser().parseFromString(source.get(url), 'image/svg+xml');
                    ART_PARTS[name] = svg.getElementById('part').innerHTML;
                    return [name, [localGeometry(asset.geometry, 0), localGeometry(asset.geometry, 1)]];
                }),
            ),
        );
        for (const type of Object.keys(ART_RIGS)) {
            poses.set(type, ART_RIGS[type].map(() => ({ transform: [1, 0, 0, 1, 0, 0] })));
            for (const side of [0, 1]) {
                const key = type + side;
                meshes.set(key, context.createMesh(MeshBuilder.combine(
                    ART_RIGS[type].map((part) => parts.get(part.name)[side]),
                )));
                ART_ICONS[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(artSVG(type, side));
                SYMBOL_ICONS[key] =
                    'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(symbolSVG(type, side));
                const name = ART_EMBLEMS[type][0];
                if (!symbolMeshes.has(name + side)) {
                    symbolMeshes.set(name + side, context.createMesh(parts.get(name)[side]));
                }
            }
        }
    } finally {
        loader.dispose();
    }
}
function rigPose(type) {
    return poses.get(type);
}
function rigMesh(type, side) {
    return meshes.get(type + side);
}
function symbolMesh(name, side) {
    return symbolMeshes.get(name + side);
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
    rigPose,
    rigMesh,
    symbolMesh,
};
