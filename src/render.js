import {
    S,
    W,
    H,
    STEP_MS,
    TYPES,
    clamp,
    stat,
    diagonals,
    selection,
    mergePending,
    allBoard,
    onBoard,
    get,
    occ,
    key,
    canPlace,
    legal,
    invalidate,
} from './game.js';
import { guardsAt, planActions, cdState } from './combat.js';
import { $, viewState } from './view-state.js';
function visual(u, t) {
    if (!u.act) return { x: u.x, y: u.y, z: 0 };
    const a = u.act,
        p = clamp((t - a.startMs) / Math.max(1, a.endMs - a.startMs), 0, 1);
    let v =
        a.kind === 'counter'
            ? Math.sin(p * Math.PI)
            : a.kind === 'attack' || a.kind === 'counterCapture'
              ? p * p * (3 - 2 * p)
              : 1 - (1 - p) * (1 - p);
    const z =
        Math.sin(p * Math.PI) *
        (a.kind === 'attack' || a.kind.startsWith('counter') ? 11 : a.kind === 'settle' ? 2 : 7);
    return { x: a.fromX + (a.toX - a.fromX) * v, y: a.fromY + (a.toY - a.fromY) * v, z };
}
// 2.5D rendering: a trapezoidal board in world coordinates, depth-sorted octagonal pieces.
const cv = $('board'),
    ctx = cv.getContext('2d');
const CW = 760,
    CH = 650;
function proj(x, y) {
    const f = y / 9,
        dx = 65 + 12 * f;
    return { x: 380 + (x - 4) * dx, y: 74 + y * 58.0 };
}
function poly(pts, fill, stroke = null, lw = 1) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
    }
    if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.stroke();
    }
}
function line(a, b, color, w = 1) {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineWidth = w;
    ctx.strokeStyle = color;
    ctx.stroke();
}
function text(
    t,
    x,
    y,
    size,
    color = '#f5e9d0',
    weight = 700,
    align = 'center',
    font = 'system-ui',
) {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(t, x, y);
}
function rr(x, y, w, h, r, fill, stroke) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
    }
    if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1;
        ctx.stroke();
    }
}
function ellipse(x, y, rx, ry, fill) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
}
function oct(x, y, r, h, fill, stroke, lw = 1) {
    const pts = [];
    for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) * Math.PI) / 4;
        pts.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * h });
    }
    poly(pts, fill, stroke, lw);
}
// Cutout art. All geometry is in a shared 100-unit coordinate system.
// Each part is drawn around its joint (0,0). Art is independent of battle state.
const ART_PALETTES = [
    { team: '#4f86d2', shade: '#3562a6', light: '#84adea', flag: '#78a8e6' },
    { team: '#db6258', shade: '#af4548', light: '#ef9b82', flag: '#ea7766' },
];
const ART_COLORS = {
    ink: '#352b29',
    skin: '#fff0d7',
    gold: '#f8ca60',
    goldDark: '#d99c42',
    wood: '#ad7951',
    woodLight: '#d3a16d',
    woodDark: '#79533f',
    steel: '#b7c5d2',
    steelDark: '#7c91a8',
    steelLight: '#e5edf4',
    horse: '#fff1d7',
    mane: '#947056',
    elephant: '#b8bdcf',
    elephantDark: '#939bb4',
    ear: '#e2aeb1',
    eye: '#392b2b',
    white: '#fff9eb',
    cape: '#e17a6c',
};
// [SVG path, palette key, outline width]. Parts are authored complete, never clipped at a joint.
const A = (d, c, w = 4.4) => [d, c, w];
const ART_PARTS = {
    head: [
        A(
            'M-30 -14 Q-31 -31 -14 -38 Q0 -45 18 -36 Q33 -29 32 -12 Q32 6 17 11 Q0 16 -17 11 Q-31 6 -30 -14Z',
            'skin',
        ),
        A(
            'M-12 -14a3.4 4.5 0 1 0 6.8 0a3.4 4.5 0 1 0 -6.8 0 M10 -14a3.4 4.5 0 1 0 6.8 0a3.4 4.5 0 1 0 -6.8 0',
            'eye',
            0,
        ),
    ],
    helmet: [
        A(
            'M-31 -18 Q-29 -42 -7 -45 Q-8 -54 0 -54 Q9 -54 9 -45 Q30 -42 33 -18 Q2 -29 -31 -18Z',
            'team',
        ),
        A('M-29 -19 Q1 -28 31 -19 L30 -14 Q0 -23 -28 -14Z', 'gold', 0),
        A('M-20 -37 Q-13 -44 -1 -44 L-5 -39 Q-13 -39 -20 -35Z', 'light', 0),
    ],
    plume: [A('M0 0 Q9 -18 23 -11 Q33 -5 41 -10 Q38 5 23 4 Q12 0 4 7Z', 'flag')],
    torso: [
        A('M-17 0 Q0 -7 17 0 Q24 12 22 25 Q0 34 -22 25 Q-24 12 -17 0Z', 'team'),
        A('M-21 19 Q0 25 21 19 L22 25 Q0 34 -22 25Z', 'gold', 0),
        A('M-16 2 Q0 6 16 2 L13 8 Q0 12 -13 8Z', 'shade', 0),
    ],
    arm: [
        A('M0 -5 Q8 -5 9 3 L9 16 Q9 23 2 24 Q-7 24 -8 16 L-8 3 Q-8 -5 0 -5Z', 'team'),
        A('M-7 13 Q0 16 8 13 L8 17 Q7 24 0 24 Q-7 24 -8 17Z', 'skin', 3.2),
    ],
    boot: [
        A('M-7 -3 Q0 -7 7 -3 L9 11 Q5 16 -5 15 Q-10 14 -10 10Z', 'woodDark'),
        A('M-8 8 L8 8 L8 11 Q2 15 -6 13Z', 'wood', 0),
    ],
    spear: [
        A('M-3 -33 L3 -33 L3 27 Q0 30 -3 27Z', 'wood'),
        A('M0 -55 Q7 -43 9 -36 L0 -28 L-9 -36 Q-7 -43 0 -55Z', 'steelLight'),
        A('M0 -53 L0 -30 L8 -36Z', 'steel', 0),
        A('M-6 -31 L6 -31 L6 -25 L-6 -25Z', 'gold', 3),
    ],
    sword: [
        A('M-3 -1 L-3 17 Q0 20 3 17 L3 -1Z', 'woodDark', 3),
        A('M-8 -2 Q0 -6 8 -2 L8 3 L-8 3Z', 'gold', 3.6),
        A('M-6 -4 L-6 -29 Q0 -39 6 -29 L6 -4Z', 'steelLight'),
        A('M0 -32 L6 -29 L6 -4 L0 -4Z', 'steel', 0),
    ],
    shield: [
        A('M-19 -21 Q0 -31 19 -21 L18 1 Q15 17 0 24 Q-15 17 -18 1Z', 'steelLight'),
        A('M-14 -17 Q0 -24 14 -17 L13 1 Q10 12 0 18 Q-10 12 -13 1Z', 'team', 0),
        A(
            'M-3 -12 L3 -12 L3 -4 L10 -4 L10 2 L3 2 L3 11 L-3 11 L-3 2 L-10 2 L-10 -4 L-3 -4Z',
            'gold',
            0,
        ),
    ],
    crown: [
        A(
            'M-30 -20 L-32 -38 Q-31 -43 -26 -40 L-15 -29 L-4 -46 Q0 -49 4 -46 L15 -29 L26 -40 Q31 -43 32 -38 L29 -20 Q0 -13 -30 -20Z',
            'gold',
        ),
        A('M-28 -22 Q0 -16 27 -22 L26 -16 Q0 -10 -27 -16Z', 'goldDark', 3),
        A('M0 -38 L6 -31 L0 -24 L-6 -31Z', 'team', 2.8),
    ],
    cape: [
        A('M-17 -2 Q0 -7 17 -2 Q20 19 31 33 Q18 42 2 33 Q-15 43 -31 33 Q-21 19 -17 -2Z', 'cape'),
        A('M-29 29 Q-15 38 2 30 Q18 38 29 29 L31 33 Q18 42 2 33 Q-15 43 -31 33Z', 'gold', 0),
    ],
    scepter: [
        A('M-3 -32 L3 -32 L3 25 Q0 28 -3 25Z', 'woodDark', 3),
        A('M0 -49 Q13 -49 13 -37 Q13 -25 0 -25 Q-13 -25 -13 -37 Q-13 -49 0 -49Z', 'gold'),
        A('M-7 -38 Q-8 -45 0 -45 L1 -40 Q-4 -41 -7 -38Z', 'white', 0),
    ],
    horseBody: [
        A(
            'M-32 -13 Q-21 -24 3 -23 Q26 -23 34 -9 Q37 10 23 18 Q0 25 -25 18 Q-39 10 -32 -13Z',
            'horse',
        ),
        A('M-12 -23 L17 -23 L18 7 Q5 12 -12 7Z', 'team', 3.7),
        A('M-12 3 Q4 8 18 3 L18 7 Q5 12 -12 7Z', 'gold', 0),
    ],
    horseHead: [
        A(
            'M-16 20 Q-20 8 -17 -10 Q-13 -24 -1 -31 Q4 -32 6 -21 Q13 -32 18 -30 Q22 -27 18 -17 Q30 -12 32 2 Q32 14 18 16 L8 16 L1 24Z',
            'horse',
        ),
        A(
            'M-14 -14 Q-18 -22 -8 -24 Q-4 -24 1 -17 Q-10 -9 -8 7 L-17 12 Q-21 -3 -14 -14Z',
            'mane',
            3,
        ),
        A('M15 -6a3.6 4.1 0 1 0 7.2 0a3.6 4.1 0 1 0 -7.2 0', 'eye', 0),
        A('M28 6 L30 9 L25 10Z', 'mane', 0),
    ],
    horseLeg: [
        A('M-7 -4 Q0 -8 7 -4 L9 19 Q5 24 -4 23 Q-10 21 -9 16Z', 'horse'),
        A('M-9 14 L8 14 L9 19 Q5 24 -4 23 Q-10 21 -9 16Z', 'woodDark', 3),
    ],
    horseTail: [A('M0 -4 Q-12 -16 -23 -7 Q-29 -1 -33 -2 Q-30 12 -18 12 Q-9 12 0 4Z', 'mane')],
    elephantBody: [
        A(
            'M-38 -20 Q-21 -32 7 -29 Q36 -28 39 -3 Q41 21 20 25 Q-7 30 -29 24 Q-43 17 -38 -20Z',
            'elephant',
        ),
        A('M-22 -29 L12 -28 L13 7 Q-6 15 -24 7Z', 'team', 4),
        A('M-24 3 Q-5 12 13 3 L13 7 Q-6 15 -24 7Z', 'gold', 0),
    ],
    elephantHead: [
        A(
            'M-27 -9 Q-25 -34 0 -34 Q25 -34 31 -13 Q36 4 25 16 Q11 28 -11 21 Q-29 16 -27 -9Z',
            'elephant',
        ),
        A('M12 -10a3.8 4.2 0 1 0 7.6 0a3.8 4.2 0 1 0 -7.6 0', 'eye', 0),
    ],
    elephantEar: [
        A('M5 -21 Q-15 -30 -23 -17 Q-31 2 -19 15 Q-4 24 10 8 Q16 -8 5 -21Z', 'elephantDark'),
        A('M1 -15 Q-11 -20 -16 -11 Q-20 1 -12 9 Q-2 12 5 4Z', 'ear', 0),
    ],
    elephantTrunk: [
        A(
            'M-9 -8 Q1 -14 11 -7 Q12 12 20 12 Q27 12 26 4 Q34 1 35 9 Q35 24 19 25 Q1 26 -7 12Z',
            'elephant',
        ),
    ],
    elephantLeg: [
        A('M-9 -5 Q0 -9 9 -5 L11 20 Q6 26 -5 25 Q-13 24 -12 17Z', 'elephant'),
        A('M-11 17 Q0 21 10 17 L11 20 Q6 26 -5 25 Q-13 24 -12 17Z', 'elephantDark', 0),
    ],
    elephantTail: [
        A('M0 -3 Q-12 0 -15 14 L-20 18 Q-21 21 -17 22 Q-9 18 -7 6 L0 3Z', 'elephantDark', 3.5),
    ],
    cannonBase: [
        A('M-34 -14 Q-32 -21 -22 -21 L24 -21 Q33 -19 34 -10 L31 12 L-31 12Z', 'wood'),
        A('M-30 -10 L31 -10 L31 -5 L-30 -5Z', 'woodLight', 0),
    ],
    barrel: [
        A('M-35 -10 L30 -15 Q40 -15 40 0 Q40 15 30 15 L-35 10Z', 'steelDark'),
        A('M-30 -10 L29 -15 L29 -6 L-30 -3Z', 'steel', 0),
        A('M30 -17 Q43 -17 43 0 Q43 17 30 17 Q19 17 19 0 Q19 -17 30 -17Z', 'steelLight'),
        A('M30 -11 Q37 -11 37 0 Q37 11 30 11 Q25 11 25 0 Q25 -11 30 -11Z', 'ink', 0),
    ],
    wheel: [
        A('M0 -17a17 17 0 1 1 0 34a17 17 0 1 1 0 -34Z', 'woodDark'),
        A('M0 -12a12 12 0 1 1 0 24a12 12 0 1 1 0 -24Z', 'woodLight', 0),
        A('M-2 -12 L2 -12 L2 12 L-2 12Z M-12 -2 L12 -2 L12 2 L-12 2Z', 'woodDark', 0),
        A('M0 -5a5 5 0 1 1 0 10a5 5 0 1 1 0 -10Z', 'gold', 2.5),
    ],
    chariot: [
        A('M-36 -26 Q-37 -31 -31 -32 L30 -32 Q37 -32 37 -25 L34 13 Q0 20 -34 13Z', 'wood'),
        A('M-35 -29 L35 -29 L35 -20 L-35 -20Z', 'gold', 2.6),
        A('M-18 -17 L19 -17 L18 10 L-17 10Z', 'team', 3.5),
        A('M-31 -16 L-26 -16 L-26 9 L-31 9Z M26 -16 L31 -16 L31 9 L26 9Z', 'woodLight', 0),
    ],
    flag: [
        A('M-2 0 L-2 -36 L2 -36 L2 0Z', 'woodDark', 2.6),
        A('M2 -35 Q16 -40 27 -34 L22 -26 L27 -19 Q14 -25 2 -20Z', 'flag', 3),
        A('M-5 -36a5 5 0 1 0 10 0a5 5 0 1 0 -10 0', 'gold', 2.6),
    ],
};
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
const ART_PATHS = new Map(
    Object.values(ART_PARTS)
        .flat()
        .map(([d]) => [d, new Path2D(d)]),
);
const artColor = (key, s) => ART_PALETTES[s ? 1 : 0][key] || ART_COLORS[key] || key;
const artPartSVG = (name, s) =>
    ART_PARTS[name]
        .map(
            ([d, c, w]) =>
                `<path d="${d}" fill="${artColor(c, s)}"${w ? ` stroke="${ART_COLORS.ink}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"` : ''}/>`,
        )
        .join('');
function artSVG(t, s) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-65 -112 136 120">${ART_RIGS[t].map((p) => `<g transform="translate(${p.x} ${p.y}) rotate(${(p.r * 180) / Math.PI}) scale(${p.s})">${artPartSVG(p.name, s)}</g>`).join('')}</svg>`;
}
const ART_ICONS = {};
for (const t of Object.keys(ART_RIGS))
    for (const s of [0, 1])
        ART_ICONS[t + s] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(artSVG(t, s));
const ART_EMBLEMS = {
    p: ['spear', 0.72, 0, 15],
    g: ['shield', 1.05, 0, 0],
    h: ['horseHead', 0.88, -4, 2],
    e: ['elephantHead', 0.9, 0, 6],
    c: ['barrel', 0.68, -3, 0],
    r: ['chariot', 0.69, 0, 7],
    k: ['crown', 0.86, 0, 24],
};
function symbolSVG(t, s) {
    const [n, z, x, y] = ART_EMBLEMS[t];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-36 -36 72 72"><circle r="33" fill="#f4dfb4" stroke="${artColor('shade', s)}" stroke-width="4"/><g transform="translate(${x} ${y}) scale(${z})">${artPartSVG(n, s)}</g></svg>`;
}
const SYMBOL_ICONS = {};
for (const t of Object.keys(ART_RIGS))
    for (const s of [0, 1])
        SYMBOL_ICONS[t + s] =
            'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(symbolSVG(t, s));
let skinMode = 'cute';
try {
    const stored = localStorage.getItem('janggi-skin');
    if (['cute', 'classic', 'symbol'].includes(stored)) skinMode = stored;
} catch {
    /* storage unavailable; keep the current skin */
}
const SKIN_LABELS = { cute: '캐릭터', classic: '장기말', symbol: '심볼' };
function setSkin(mode) {
    if (!SKIN_LABELS[mode]) return;
    skinMode = mode;
    document.body.dataset.skin = mode;
    try {
        localStorage.setItem('janggi-skin', mode);
    } catch {
        /* storage unavailable; keep the current skin */
    }
    $('skinBtn').textContent = SKIN_LABELS[mode];
    $('skinBtn').setAttribute('aria-label', '그래픽: ' + SKIN_LABELS[mode] + ' · 변경');
    $('shop').dataset.sig = '';
    $('bench').dataset.sig = '';
    invalidate();
}
function paintArtPart(ctx, name, s) {
    for (const [d, c, w] of ART_PARTS[name]) {
        const path = ART_PATHS.get(d);
        ctx.fillStyle = artColor(c, s);
        ctx.fill(path);
        if (w) {
            ctx.strokeStyle = ART_COLORS.ink;
            ctx.lineWidth = w;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.stroke(path);
        }
    }
}
function artPose(u, time, wall) {
    const a = u.act;
    let phase = 0,
        kind = 'idle',
        face = u.artFace || (u.s ? -1 : 1),
        lean = 0,
        stretch = 1,
        squash = 1,
        bob = 0;
    if (a) {
        kind = a.kind;
        phase = clamp((time - a.startMs) / Math.max(1, a.endMs - a.startMs), 0, 1);
        const dx = a.toX - a.fromX;
        if (dx && kind !== 'return') face = Math.sign(dx);
        const swing = Math.sin(phase * Math.PI);
        if (kind === 'move' || kind === 'return') {
            lean = 0.14 * swing * (kind === 'return' ? -1 : 1);
            bob = -Math.abs(Math.sin(phase * Math.PI * 2)) * 2.2;
            stretch = 1 + 0.035 * swing;
            squash = 1 - 0.035 * swing;
        } else if (kind === 'attack' || kind.startsWith('counter')) {
            lean = 0.22 * swing;
            stretch = 1 + 0.13 * swing;
            squash = 1 - 0.08 * swing;
        } else if (kind === 'settle') {
            stretch = 1 + 0.12 * Math.sin(phase * Math.PI);
            squash = 1 - 0.18 * Math.sin(phase * Math.PI);
        }
    } else {
        const breath = Math.sin(wall * 0.0035 + u.id * 1.7);
        squash = 1 + 0.022 * breath;
        stretch = 1 - 0.012 * breath;
        bob = -0.9 * (breath + 1);
    }
    const hit = clamp(1 - (time - (u.artHitAtMs ?? -100000)) / 200, 0, 1);
    if (hit) {
        stretch *= 1 + 0.14 * hit;
        squash *= 1 - 0.16 * hit;
        lean -= 0.13 * hit;
    }
    return { kind, phase, face, lean, stretch, squash, bob, hit };
}
function drawRig(ctx, u, pos, time, wall, opacity = 1, death = 0) {
    const p = proj(pos.x, pos.y),
        depth = 0.9 + clamp(pos.y / 9, 0, 1) * 0.22;
    const s = 0.407 * depth * ART_SCALE[u.star || 1],
        pose = artPose(u, time, wall);
    const move = pose.kind === 'move' || pose.kind === 'return',
        strike = pose.kind === 'attack' || pose.kind.startsWith('counter'),
        swing = Math.sin(pose.phase * Math.PI),
        step = Math.sin(pose.phase * Math.PI * 4);
    ctx.save();
    ctx.globalAlpha *= opacity;
    ctx.translate(p.x, p.y + 1 - pos.z + pose.bob * s);
    ctx.scale(s * pose.face, s);
    ctx.rotate(pose.lean);
    ctx.scale(pose.stretch * (1 + 0.25 * death), pose.squash * (1 - 0.78 * death));
    const wrists = {};
    for (const part of ART_RIGS[u.t]) {
        let x = part.x,
            y = part.y,
            rot = part.r,
            sx = part.s,
            sy = part.s;
        const tag = part.tag;
        if (tag.startsWith('leg')) {
            let sign = tag.includes('Back') ? -1 : 1;
            if (tag.endsWith('2')) sign *= -1;
            rot += move ? step * 0.48 * sign : strike ? swing * 0.25 * sign : 0;
            y += move ? -Math.max(0, step * sign) * 3 : 0;
        }
        if (tag === 'armBack' || tag === 'armFront') {
            const sign = tag === 'armBack' ? -1 : 1;
            rot += move
                ? step * 0.3 * sign
                : strike
                  ? swing * (tag === 'armFront' ? -1.2 : 0.4)
                  : 0;
            const wrist = 19 * part.s;
            wrists[tag] = {
                dx: wrist * (Math.sin(part.r) - Math.sin(rot)),
                dy: wrist * (Math.cos(rot) - Math.cos(part.r)),
                dr: rot - part.r,
            };
        }
        if (tag === 'weapon') {
            const w = wrists.armFront || { dx: 0, dy: 0, dr: 0 };
            x += w.dx;
            y += w.dy;
            rot += w.dr * 0.95 + (strike ? -0.15 * swing : 0);
        }
        if (tag === 'shield') {
            const w = wrists.armBack || { dx: 0, dy: 0, dr: 0 };
            x += w.dx;
            y += w.dy;
            rot += w.dr * 0.5;
        }
        if (tag === 'plume' || tag === 'flag' || tag === 'cape' || tag === 'tail') {
            rot +=
                Math.sin(wall * 5 + u.id) * 0.055 + (move ? step * 0.12 : strike ? 0.2 * swing : 0);
        }
        if (tag === 'mountHead') {
            rot += move ? step * 0.07 : strike ? -0.16 * swing : 0;
        }
        if (tag === 'ear') {
            rot += move ? step * 0.11 : strike ? 0.16 * swing : Math.sin(wall * 4 + u.id) * 0.04;
        }
        if (tag === 'trunk') {
            rot += move ? step * 0.14 : strike ? -0.48 * swing : Math.sin(wall * 3 + u.id) * 0.07;
        }
        if (tag.startsWith('wheel')) rot += (pos.x * 2.1 + pos.y * 2.0) * pose.face;
        if (tag === 'barrel') {
            const recoil =
                pose.kind === 'return' || pose.kind === 'settle'
                    ? Math.pow(1 - pose.phase, 2)
                    : strike
                      ? Math.pow(swing, 2)
                      : 0;
            x -= 9 * recoil;
            rot -= 0.13 * recoil;
        }
        if (tag.startsWith('rider')) {
            y += move ? Math.abs(step) * -1.7 : strike ? -2 * swing : 0;
        }
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.scale(sx, sy);
        paintArtPart(ctx, part.name, u.s);
        ctx.restore();
    }
    ctx.restore();
}
function drawCutePiece(u, pos, time, wall) {
    const p = proj(pos.x, pos.y),
        sc = 0.9 + clamp(pos.y / 9, 0, 1) * 0.22,
        grade = ART_SCALE[u.star || 1],
        r = 22 * sc * grade;
    ellipse(p.x, p.y + 2, r * 0.98, 8 * sc, '#3e2e2350');
    if (selection === u.id || mergePending?.eligible.includes(u.id)) {
        ctx.save();
        ctx.setLineDash(mergePending?.eligible.includes(u.id) ? [4, 3] : []);
        ctx.strokeStyle = '#fff0a0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r + 4, 11 * sc, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }
    drawRig(ctx, u, pos, time, wall);
}
function drawCuteStatus(u, pos) {
    const p = proj(pos.x, pos.y),
        sc = 0.9 + clamp(pos.y / 9, 0, 1) * 0.22,
        bw = 37 * sc,
        bh = 3.8 * sc,
        sx = p.x - bw / 2,
        sy = p.y + 0.1 * sc;
    const v = cdState(u);
    rr(sx - 1, sy - 1, bw + 2, bh + 2, 2, '#302a28');
    rr(
        sx,
        sy,
        bw * clamp(u.hp / stat(u.t, u.star, 'hp'), 0, 1),
        bh,
        1.5,
        u.s ? '#ed7166' : '#65c992',
    );
    rr(sx - 1, sy + bh + 1, bw + 2, 4.7 * sc + 2, 2, '#26312f');
    rr(sx, sy + bh + 2, bw, 4.7 * sc, 1.4, '#5a6157');
    if (v.progress > 0)
        rr(sx, sy + bh + 2, bw * v.progress, 4.7 * sc, 1.4, v.available ? '#78e4b6' : '#f5c15f');
    if (u.act) rr(sx - 1, sy + bh + 1, bw + 2, 4.7 * sc + 2, 2, null, '#ffe09c');
    // Show one, two or three stars as a separate UI layer, not a different texture.
    if (u.t !== 'k') {
        const stars = '★'.repeat(u.star);
        ctx.font = `900 ${9 * sc}px system-ui`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = '#473527';
        ctx.lineWidth = 2;
        ctx.strokeText(stars, p.x, p.y - 4.8 * sc);
        ctx.fillStyle = '#ffdb70';
        ctx.fillText(stars, p.x, p.y - 4.8 * sc);
    }
}

let previewCache = { key: null, value: null };
function clearPreview() {
    previewCache = { key: null, value: null };
}
function previewFor(u, spot = null) {
    if (S.phase !== 'shop' || mergePending || !u) return null;
    const ghost = u.x === null,
        b = occ();
    if (ghost && (!spot || !canPlace(u, spot.x, spot.y, b))) return null;
    const sig = JSON.stringify([
        S.round,
        S.timeMs,
        u.id,
        ghost ? spot : null,
        b.filter(Boolean).map((v) => [v.id, v.t, v.s, v.star, v.x, v.y, v.hp, v.readyAtMs]),
    ]);
    if (previewCache.key === sig) return previewCache.value;
    if (ghost) {
        u = { ...u, x: spot.x, y: spot.y };
        b[key(u.x, u.y)] = u;
    }
    {
        const now = S.timeMs + STEP_MS,
            plans = planActions(b, now, STEP_MS, S.tick + 1, u.id),
            p = plans.get(u.id);
        const hypothetical = { t: 'p', s: 1 - u.s, x: null, y: null, hp: 1, star: 1, dead: false };
        const cover = guardsAt(hypothetical, u.x, u.y, b, now).map((v) => ({ x: v.x, y: v.y }));
        const risk = p.q?.v
            ? guardsAt(u, p.q.x, p.q.y, b, now)
                  .filter((v) => p.kind !== 'attack' || plans.get(v.id)?.kind !== 'attack')
                  .map((v) => ({ x: v.x, y: v.y }))
            : [];
        const label =
            (p.kind === 'attack'
                ? `${TYPES[p.q.v.t].name} 공격`
                : p.kind === 'move'
                  ? '이동'
                  : p.reason +
                    (p.remainingMs ? ` ${Math.ceil(p.remainingMs / 100 - 1e-8) / 10}초` : '')) +
            (risk.length ? ' · 반격 위험' : '');
        const result = { ...p, x: u.x, y: u.y, ghost, legal: legal(u, b), cover, risk, label };
        previewCache = { key: sig, value: result };
        return result;
    }
}
function drawIntent(p) {
    if (!p) return;
    const a = proj(p.x, p.y);
    const color = p.kind === 'attack' ? '#a8332c' : p.kind === 'move' ? '#126846' : '#775a29';
    for (const q of p.legal) {
        const z = proj(q.x, q.y);
        ellipse(z.x, z.y, 6, 4, q.v ? '#b44b3ecc' : '#287c4ba0');
    }
    for (const g of [...(p.cover || []), ...(p.protecting || [])]) {
        const z = proj(g.x, g.y);
        ctx.save();
        ctx.setLineDash([5, 4]);
        line(z, a, '#f1f8f1', 5);
        line(z, a, '#2777aa', 2.7);
        ctx.restore();
    }
    if (p.q?.v)
        for (const g of p.risk || []) {
            const z = proj(g.x, g.y),
                t = proj(p.q.x, p.q.y);
            ctx.save();
            ctx.setLineDash([5, 5]);
            line(z, t, '#fff1ce', 5);
            line(z, t, '#bc681b', 3);
            ctx.restore();
        }
    if (p.q) {
        const z = proj(p.q.x, p.q.y),
            dx = z.x - a.x,
            dy = z.y - a.y,
            len = Math.hypot(dx, dy);
        if (len > 1) {
            const ux = dx / len,
                uy = dy / len,
                f = { x: a.x + ux * 20, y: a.y + uy * 20 },
                t = { x: z.x - ux * 17, y: z.y - uy * 17 };
            ctx.save();
            ctx.setLineDash(p.kind === 'wait' ? [4, 5] : [9, 5]);
            line(f, t, '#fff0cf', 6);
            line(f, t, color, 3.3);
            ctx.restore();
            poly(
                [
                    t,
                    { x: t.x - ux * 13 - uy * 6, y: t.y - uy * 13 + ux * 6 },
                    { x: t.x - ux * 13 + uy * 6, y: t.y - uy * 13 - ux * 6 },
                ],
                color,
                '#fff0cf',
                1,
            );
        }
    }
    if (p.ghost) {
        ellipse(a.x, a.y, 20, 14, '#d1f0ab88');
        const u = get(selection);
        oct(a.x, a.y - 8, 21, 15, '#f3e3b3d9', color, 2);
        text(TYPES[u.t].glyph, a.x, a.y - 8, 23, color, 900);
    }
}
function drawBoard() {
    ctx.clearRect(0, 0, CW, CH);
    let bg = ctx.createLinearGradient(0, 0, 0, CH);
    bg.addColorStop(0, skinMode === 'cute' ? '#456347' : '#203a37');
    bg.addColorStop(1, skinMode === 'cute' ? '#243f32' : '#101e21');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CW, CH);
    for (let i = 0; i < 26; i++) {
        const x = (i * 173 + 47) % 760,
            y = (i * 71 + 16) % 650;
        ellipse(x, y, 1.2, 1.2, '#6b8b7033');
    }
    // stage cast shadow and raised rim
    const board = [proj(-0.45, -0.45), proj(8.45, -0.45), proj(8.45, 9.45), proj(-0.45, 9.45)];
    poly(
        board.map((p) => ({ x: p.x, y: p.y + 20 })),
        '#0b1417',
    );
    poly(
        [
            board[3],
            board[2],
            { x: board[2].x, y: board[2].y + 17 },
            { x: board[3].x, y: board[3].y + 17 },
        ],
        '#785136',
        '#473426',
        1,
    );
    poly(
        [
            board[1],
            board[2],
            { x: board[2].x, y: board[2].y + 17 },
            { x: board[1].x, y: board[1].y + 10 },
        ],
        '#916341',
    );
    let wood = ctx.createLinearGradient(0, 50, 0, 610);
    wood.addColorStop(0, skinMode === 'cute' ? '#d9bd8b' : '#c8aa76');
    wood.addColorStop(0.5, skinMode === 'cute' ? '#efd6a7' : '#e4c89a');
    wood.addColorStop(1, skinMode === 'cute' ? '#e0c291' : '#d6b583');
    poly(board, wood, '#a2804e', 2);
    // grain subtle horizontal bands
    for (let i = 0; i < 22; i++) {
        const yy = -0.25 + i * 0.44;
        line(proj(-0.39, yy), proj(8.39, yy), '#a67b4520', 0.7);
    }
    const zone0 = [proj(-0.33, 4.5), proj(8.33, 4.5), proj(8.33, 9.33), proj(-0.33, 9.33)];
    const zone1 = [proj(-0.33, -0.33), proj(8.33, -0.33), proj(8.33, 4.5), proj(-0.33, 4.5)];
    poly(
        zone0,
        S.phase === 'shop'
            ? skinMode === 'cute'
                ? '#467dac33'
                : '#43855a34'
            : ' #3b795017'.trim(),
    );
    poly(zone1, '#a84d4717');
    for (let x = 0; x < W; x++) line(proj(x, 0), proj(x, 9), '#866841', 1.1);
    for (let y = 0; y < H; y++) line(proj(0, y), proj(8, y), '#866841', 1.1);
    for (const l of diagonals) line(proj(...l[0]), proj(...l[2]), '#8b6a42', 1.5);
    line(proj(-0.28, 4.5), proj(8.28, 4.5), '#94734d', 1.3);
    ctx.save();
    ctx.setLineDash([6, 5]);
    line(proj(-0.28, 4.5), proj(8.28, 4.5), '#f6e3b6', 1.4);
    ctx.restore();
    // palace inlay and marked points
    for (const s of [0, 1]) {
        let y = s === 0 ? 7 : 0;
        poly(
            [proj(3, y), proj(5, y), proj(5, y + 2), proj(3, y + 2)],
            s === 0 ? '#37764f15' : '#a34a3b12',
            '#a78b5a',
            1.4,
        );
        let p = proj(4, y + 1);
        ellipse(p.x, p.y, 4, 3, '#977348');
    }
    for (let y of [3, 6])
        for (let x of [0, 2, 4, 6, 8]) {
            let p = proj(x, y);
            ellipse(p.x, p.y, 2.4, 1.8, '#a17b49');
        }
    for (let x of [1, 7])
        for (let y of [2, 7]) {
            let p = proj(x, y);
            ellipse(p.x, p.y, 2.4, 1.8, '#a17b49');
        }
    // Team identity is displayed in the header; reserve the entire canvas for the board.
    const selected = get(selection),
        b = occ();
    if (
        S.phase === 'shop' &&
        selected &&
        selected.s === 0 &&
        selected.x === null &&
        !mergePending
    ) {
        for (let y = 5; y < 10; y++)
            for (let x = 0; x < W; x++)
                if (canPlace(selected, x, y, b)) {
                    const p = proj(x, y);
                    ellipse(p.x, p.y, 10, 7, '#20764b58');
                    ellipse(p.x, p.y, 3.2, 2.3, '#d0f2b6cc');
                }
    }
    if (selected && onBoard(selected) && S.phase !== 'end') {
        const p = proj(selected.x, selected.y);
        ellipse(p.x, p.y, 25 + (selected.y / 9) * 8, 17, '#ffec924b');
    }
    if (
        viewState.hover &&
        S.phase === 'shop' &&
        selected &&
        selected.x === null &&
        canPlace(selected, viewState.hover.x, viewState.hover.y, b)
    ) {
        const p = proj(viewState.hover.x, viewState.hover.y);
        ellipse(p.x, p.y, 22, 14, '#d1f0ab77');
    }
    const preview = previewFor(selected, viewState.hover);
    drawIntent(preview);
    // motion trails
    for (const u of allBoard())
        if (u.act?.kind === 'attack' || u.act?.kind?.startsWith('counter')) {
            let a = u.act,
                from = proj(a.fromX, a.fromY),
                to = proj(visual(u, S.timeMs).x, visual(u, S.timeMs).y);
            ctx.save();
            ctx.globalAlpha = 0.45;
            line(
                from,
                to,
                u.act.kind.startsWith('counter') ? '#ffbd61' : u.s ? '#e17d67' : '#76caa0',
                3,
            );
            ctx.restore();
        }
    const time = S.phase === 'battle' ? S.timeMs + viewState.offsetMs : S.timeMs,
        wall = S.phase === 'battle' ? time : viewState.frameTimeMs;
    let arr = allBoard()
        .map((u) => ({ u, p: visual(u, time) }))
        .sort((a, b) => a.p.y - b.p.y || a.p.x - b.p.x);
    if (skinMode === 'cute') {
        for (const e of S.fx)
            if (e.kind === 'death' && e.art) {
                const f = clamp((time - e.timeMs) / 380, 0, 1);
                if (f < 1) drawRig(ctx, e.art, { x: e.x, y: e.y, z: 0 }, time, wall, 1 - f, f);
            }
        for (const { u, p } of arr) drawCutePiece(u, p, time, wall);
        for (const { u, p } of arr) drawCuteStatus(u, p);
    } else for (const { u, p } of arr) drawPiece(u, p);
    if (preview) {
        const a = proj(preview.x, preview.y),
            label = '예상 · ' + preview.label;
        ctx.font = '800 17px system-ui';
        const w = ctx.measureText(label).width + 20,
            x = clamp(a.x - w / 2, 8, CW - w - 8),
            y = clamp(a.y - 65, 62, CH - 50);
        rr(x, y, w, 26, 5, '#20332ff2', '#e6d7a9');
        text(
            label,
            x + w / 2,
            y + 13,
            17,
            preview.kind === 'attack' ? '#ffb0a2' : preview.kind === 'move' ? '#93e7bc' : '#f5d698',
            800,
        );
    }
    for (const e of S.fx) {
        const f = clamp((time - e.timeMs) / e.lifeMs, 0, 1),
            p = proj(e.x, e.y);
        ctx.save();
        ctx.globalAlpha = 1 - f;
        if (e.kind === 'hit' || e.kind === 'counter') {
            for (let i = 0; i < 7; i++) {
                let a = (i * Math.PI * 2) / 7 + e.x;
                line(
                    { x: p.x + Math.cos(a) * 8, y: p.y - 10 + Math.sin(a) * 6 },
                    {
                        x: p.x + Math.cos(a) * (17 + f * 16),
                        y: p.y - 10 + Math.sin(a) * (12 + f * 11),
                    },
                    '#fff3c4',
                    2,
                );
            }
        }
        if (e.kind === 'death' || e.kind === 'trail') {
            ctx.strokeStyle = e.kind === 'death' ? '#ffb06d' : '#bce8ff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, 12 + f * 22, 7 + f * 12, 0, 0, Math.PI * 2);
            ctx.stroke();
        }
        if (e.text) {
            const c = e.kind === 'counter' ? '#ffbd61' : e.kind === 'hit' ? '#ffe3a2' : '#d3f2ff';
            ctx.font = '800 16px system-ui';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#25312b';
            ctx.strokeText(e.text, p.x, p.y - 37 - f * 22);
            ctx.fillStyle = c;
            ctx.fillText(e.text, p.x, p.y - 37 - f * 22);
        }
        ctx.restore();
    }
}
function drawPiece(u, pos) {
    const p = proj(pos.x, pos.y),
        sc = 0.9 + clamp(pos.y / 9, 0, 1) * 0.22;
    const r = (u.t === 'k' ? 24 : 22) * sc * (1 + 0.065 * (u.star - 1)),
        h = r * 0.7;
    const depth = 7 * sc;
    let cy = p.y - 8 * sc - pos.z;
    ellipse(p.x, p.y + 5 * sc, r * 0.93, h * 0.47, '#31261e50');
    const sel = selection === u.id,
        merge = mergePending?.eligible.includes(u.id);
    if (sel || merge) {
        ctx.save();
        ctx.setLineDash(merge ? [4, 3] : []);
        ctx.strokeStyle = '#fff0a0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r + 6, h + 4, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }
    const edge = u.s ? '#a54c3f' : '#357a64',
        top = u.s ? '#b96751' : '#4f9272';
    oct(p.x, cy + depth, r, h, edge, '#634b32', 1);
    oct(p.x, cy, r, h, top, '#3e5142', 1);
    let face = ctx.createLinearGradient(p.x - r, cy - h, p.x + r, cy + h);
    face.addColorStop(0, u.star === 3 ? '#fff1a7' : u.star === 2 ? '#ffe6a9' : '#fff1ce');
    face.addColorStop(1, u.star > 1 ? '#e5b55b' : '#dfc18d');
    oct(p.x, cy, r - 2.5 * sc, h - 2 * sc, face, u.star > 1 ? '#c79440' : '#f4e1b5', 1.1);
    if (skinMode === 'symbol') {
        const [n, z, x, y] = ART_EMBLEMS[u.t];
        ctx.save();
        ctx.translate(p.x, cy);
        ctx.scale(0.4 * sc, 0.4 * sc);
        ctx.translate(x, y);
        ctx.scale(z, z);
        paintArtPart(ctx, n, u.s);
        ctx.restore();
    } else
        text(
            TYPES[u.t].glyph,
            p.x,
            cy + 1,
            Math.round((u.t === 'k' ? 28 : 25) * sc),
            u.s ? '#a03b34' : '#23684f',
            900,
            'center',
            'Georgia, "Noto Serif CJK KR", serif',
        );
    const bw = r * 1.6,
        bh = 4.1 * sc,
        yy = cy - h - 6.5 * sc;
    rr(p.x - bw / 2, yy, bw, bh, 1.8, '#29362d');
    rr(
        p.x - bw / 2,
        yy,
        bw * clamp(u.hp / stat(u.t, u.star, 'hp'), 0, 1),
        bh,
        1.8,
        u.s ? '#e56d61' : '#5bc78d',
    );
    if (u.star > 1) text('★'.repeat(u.star), p.x, yy - 5 * sc, 9.5 * sc, '#fff0a6', 900);
    // One shared gauge: gold while charging, mint when ready, dark while empty.
    const v = cdState(u),
        dw = r * 1.6,
        dh = 6.5 * sc,
        sy = cy + h + depth + 1.7 * sc,
        sx = p.x - dw / 2;
    rr(sx - 1.9 * sc, sy - 1.5 * sc, dw + 3.8 * sc, dh + 3 * sc, 2.4 * sc, '#152226');
    rr(sx, sy, dw, dh, 1.3 * sc, '#465354');
    if (v.progress > 0)
        rr(sx, sy, dw * v.progress, dh, 1.3 * sc, v.available ? '#5de1a9' : '#f5b24d');
    if (v.available)
        rr(sx + dw - 2.5 * sc, sy + 1.2 * sc, 1.4 * sc, dh - 2.4 * sc, 0.7 * sc, '#f9f8e9');
    if (u.act) rr(sx - 0.5, sy - 0.5, dw + 1, dh + 1, 1.6 * sc, null, '#f5b24d');
}

export {
    cv,
    CW,
    CH,
    proj,
    visual,
    ART_SCALE,
    ART_RIGS,
    ART_PARTS,
    ART_PALETTES,
    ART_NAMES,
    ART_ICONS,
    SYMBOL_ICONS,
    artSVG,
    artPartSVG,
    artPose,
    skinMode,
    setSkin,
    previewFor,
    clearPreview,
    drawBoard,
};
