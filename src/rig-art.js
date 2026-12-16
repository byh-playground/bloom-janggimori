import { rasterSurface } from './sprite-world.js';
import { ART_PALETTES, PART_NAMES } from './unit-parts.js';
// PNG atlas supplies the art; this module owns assembly and presentation poses.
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

const ART_PARTS = Object.create(null);
const ART_ICONS = {};
const SYMBOL_ICONS = {};

const PIVOT = 64;
const SIZE = PIVOT * 2;
let atlasImage;
let mapping;
const partMarkup = new Map();

function drawPart(ctx, name, side) {
    const key = mapping.keys[name + side];
    const { frame, pivot } = mapping.frames[key];
    ctx.drawImage(atlasImage, ...frame, -pivot[0], -pivot[1], frame[2], frame[3]);
}

function artPartSVG(name, side) {
    const key = name + side;
    if (!partMarkup.has(key)) {
        const part = rasterSurface(SIZE, SIZE, (ctx) => {
            ctx.translate(PIVOT, PIVOT);
            drawPart(ctx, name, side);
        });
        partMarkup.set(
            key,
            `<image x="-64" y="-64" width="128" height="128" href="${part.toDataURL()}"/>`,
        );
    }
    return partMarkup.get(key);
}

function artSVG(type, side) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-65 -112 136 120"><image x="-65" y="-112" width="136" height="120" href="${ART_ICONS[type + side]}"/></svg>`;
}

function portrait(type, side, symbol) {
    const w = symbol ? 72 : 136;
    const h = symbol ? 72 : 120;
    return rasterSurface(w * 2, h * 2, (ctx) => {
        ctx.scale(2, 2);
        if (symbol) {
            ctx.translate(36, 36);
            ctx.beginPath();
            ctx.arc(0, 0, 33, 0, Math.PI * 2);
            ctx.fillStyle = '#f4dfb4';
            ctx.fill();
            ctx.strokeStyle = ART_PALETTES[side].shade;
            ctx.lineWidth = 4;
            ctx.stroke();
            const [name, scale, x, y] = ART_EMBLEMS[type];
            ctx.translate(x, y);
            ctx.scale(scale, scale);
            drawPart(ctx, name, side);
        } else {
            ctx.translate(65, 112);
            for (const p of ART_RIGS[type]) {
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.r);
                ctx.scale(p.s, p.s);
                drawPart(ctx, p.name, side);
                ctx.restore();
            }
        }
    }).toDataURL('image/png');
}

async function loadAtlasImage(name) {
    const image = new Image();
    image.src = new URL('../assets/atlases/units/' + name + '.png', import.meta.url).href;
    await image.decode();
    return image;
}

function readPlane(image, width, height) {
    if (image.width !== width || image.height !== height)
        throw new Error('Unit atlas size mismatch');
    const canvas = rasterSurface(width, height, (ctx) => ctx.drawImage(image, 0, 0));
    const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
    return { width, height, data: new Uint8Array(data.buffer) };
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
    boot.begin('parts', 5);
    const response = fetch(new URL('../assets/atlases/units/atlas.json', import.meta.url)).then(
        async (response) => {
            if (!response.ok) throw new Error('Missing unit atlas mapping');
            const data = await response.json();
            boot.advance('parts');
            return data;
        },
    );
    const [data, albedo, normal, orm, heightMap] = await Promise.all([
        response,
        ...['albedo', 'normal', 'orm', 'height'].map(async (name) => {
            const image = await loadAtlasImage(name);
            boot.advance('parts');
            return image;
        }),
    ]);
    mapping = data;
    atlasImage = albedo;
    const { width, height, frames, keys } = mapping;
    const textures = {
        albedo: readPlane(albedo, width, height),
        normal: readPlane(normal, width, height),
        ormh: readPlane(orm, width, height),
    };
    const heights = readPlane(heightMap, width, height).data;
    for (let i = 0; i < heights.length; i += 4) textures.ormh.data[i + 3] = heights[i];

    boot.begin('sprites', PART_NAMES.length);
    world.registerMappedAtlas(
        textures,
        Object.entries(frames).map(([name, frame]) => ({ name, ...frame })),
        '',
        { emissiveColor: [1, 0.85, 0.63], emissiveIntensity: 1 },
    );
    const silhouettes = [];
    for (const name of PART_NAMES) {
        for (const side of [0, 1]) {
            const key = name + side;
            if (!Object.hasOwn(frames, keys[key])) throw new Error('Missing unit part ' + key);
            if (keys[key] !== key) world.alias(key, world.get(keys[key]));
        }
        Object.defineProperty(ART_PARTS, name, {
            enumerable: true,
            get: () => artPartSVG(name, 0),
        });
        silhouettes.push(
            rasterSurface(SIZE, SIZE, (ctx) => {
                ctx.translate(PIVOT, PIVOT);
                drawPart(ctx, name, 0);
            }),
        );
        boot.advance('sprites');
    }
    prepareGoldRims(world, silhouettes);
    for (const type of Object.keys(ART_RIGS))
        for (const side of [0, 1]) {
            const key = type + side;
            ART_ICONS[key] = portrait(type, side, false);
            SYMBOL_ICONS[key] = portrait(type, side, true);
        }
}
export {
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
