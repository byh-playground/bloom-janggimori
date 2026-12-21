// 옆 폴더의 bloom-community에서 npm ci 후 이 게임 루트에서 node tools/build-community.mjs 실행.
import { createHallArt } from '../../bloom-community/tools/hall-art.mjs';

const { tile, trim, bake, mesh, stand, publish } = createHallArt();
const ink = 0x231837,
    gold = 0xeaa244,
    sun = 0xffeb9b,
    ivory = 0xfff3c5,
    teal = 0x0d7476,
    green = 0x6fa866,
    rose = 0xff5830;
trim('trim', ink, sun, gold, 0xb94d1b, ink);
trim('beam', ink, rose, 0xb7202a, 0x802135, 0x641527);
trim('granite', 0x423346, 0xe2c7a0, 0xb1977b, 0x68515b);
tile('cinnabar', 12, 32, (x, y) =>
    y < 2 || y > 28
        ? gold
        : [
              0x621228, 0x95192b, 0xc3262b, 0xd33927, 0xef5131, 0xee402b, 0xd63329, 0xc62829,
              0xb11e2d, 0x921426, 0x7d1624, 0x5f1628,
          ][x],
);
tile('lattice', 44, 36, (x, y) =>
    x < 3 || y < 3 || x > 40 || y > 32
        ? ink
        : x % 6 < 2 || y % 6 < 2
          ? 0x8f2727
          : y < 18
            ? ivory
            : gold,
);
tile('tiles', 26, 36, (x, y) => {
    const u = (x + 1) % 6;
    return y % 8 === 7 ? 0x1b213c : [0x111529, 0x2c3858, 0x344665, 0x48608b, 0x718aa7, 0x283658][u];
});
tile('eave', 36, 10, (x, y) => {
    const r = Math.abs((x % 12) - 6) + Math.abs(y - 5);
    if (y < 2 || y > 8) return ink;
    if (r <= 1) return sun;
    if (r <= 3) return rose;
    if (r <= 4) return green;
    return teal;
});
tile('gate', 44, 48, (x, y) => {
    const r = Math.hypot(x - 21.5, Math.min(0, y - 22));
    if (r > 22) return null;
    if (r > 20) return sun;
    if (r > 17) return 0xab3d29;
    if (r > 15) return gold;
    if (y > 42) return y % 2 ? 0xb97648 : ink;
    return y < 25 ? 0x21162d : y < 36 ? 0x521b2f : 0x79262d;
});
tile('lantern', 18, 30, (x, y) => {
    const a = Math.abs(x - 8.5);
    if (y < 2 || y > 26) return a < 4 ? gold : null;
    if (y >= 22) return a < 2 ? gold : null;
    if (y < 5 || y >= 19) return a < 6 ? ink : null;
    if (a > 7) return null;
    if (a > 5) return 0xb91d28;
    if (y === 6 || y === 17) return sun;
    return x % 4 === 1 ? 0xe74a28 : 0xff8a21;
});
const chariot = [
    '...x...',
    'xxxxxxx',
    '...x...',
    '.xxxxx.',
    '.x.x.x.',
    '.xxxxx.',
    '.x.x.x.',
    '.xxxxx.',
    '...x...',
    'xxxxxxx',
    '...x...',
    '...x...',
];
const king = [
    '.......',
    'xxxxxxx',
    '...x...',
    '...x...',
    '...x...',
    '.xxxxx.',
    '...x...',
    '...x...',
    '...x...',
    '...x...',
    'xxxxxxx',
    '.......',
];
for (const [i, hue] of [0xac1919, 0x17664c].entries()) {
    tile('piece' + i, 48, 48, (x, y) => {
        const a = Math.abs(x - 23.5),
            b = Math.abs(y - 23.5),
            r = Math.max(a, b, (a + b) * 0.71);
        if (r > 23) return null;
        if (r > 21) return ink;
        if (r > 18) return y < 24 ? sun : gold;
        if (r > 16) return hue;
        const glyph = i ? king : chariot;
        if (glyph[Math.floor((y - 12) / 2)]?.[Math.floor((x - 13) / 3)] === 'x') return hue;
        return ivory;
    });
}
bake();

// A five-part roof with lifted corners and painted underside.
function palace(m, x, y, z, w, d, rise) {
    const columns = [-1, -0.81, -0.46, 0.46, 0.81, 1];
    for (const side of [1, -1]) {
        const edge = (a) => [
            x + (w * a) / 2,
            y + (side * d) / 2,
            z + Math.max(0, Math.abs(a) - 0.7) * rise * 0.98,
        ];
        const ridge = (a) => [
            x + w * a * 0.38,
            y,
            z + rise + Math.max(0, Math.abs(a) - 0.8) * rise * 0.53,
        ];
        const down = ([a, b, c], h) => [a, b, c - h];
        for (let i = 1; i < columns.length; i++) {
            const a = edge(columns[i - 1]),
                b = edge(columns[i]),
                c = ridge(columns[i - 1]),
                e = ridge(columns[i]);
            m.quad([c, e, b, a], 'tiles');
            m.quad([a, b, down(b, 3), down(a, 3)], 'trim');
            m.quad([down(a, 3), down(b, 3), down(b, 10), down(a, 10)], 'eave');
            if (i === 1 || i === columns.length - 1) {
                const q = i === 1 ? a : b,
                    t = i === 1 ? c : e;
                m.quad([t, [t[0], t[1] + side, t[2]], q, [q[0], y, z]], 'tiles');
            }
        }
    }
    m.box(x - w * 0.38, y - 4, z + rise - 1, w * 0.76, 8, 4, 'trim');
    for (const sign of [-1, 1]) m.box(x + w * 0.38 * sign - 4, y - 4, z + rise, 8, 8, 7, 'trim');
}
const palaceGate = mesh();
palaceGate.box(0, 2, 0, 152, 62, 10, 'granite');
palaceGate.box(6, 3, 9, 140, 54, 40, 'beam');
for (const x of [10, 104]) palaceGate.front(x, 57.25, 11, 38, 32, 'lattice', 0.08);
for (const x of [6, 46, 99, 139]) {
    palaceGate.box(x, 55, 4, 7, 7, 49, 'cinnabar');
    palaceGate.box(x - 2, 54, 0, 11, 10, 10, 'granite');
    palaceGate.box(x - 2, 54, 38, 11, 10, 6, 'eave');
}
palaceGate.front(54, 62, 0, 44, 45, 'gate');
palaceGate.box(55, 63, 0, 42, 4, 3, 'granite');
palace(palaceGate, 76, 30, 55, 160, 74, 28);
palaceGate.box(44, 10, 66, 64, 42, 23, 'lattice');
palace(palaceGate, 76, 32, 95, 104, 55, 22);
palaceGate.front(54, 57, 54, 44, 44, 'piece0', 0.15);
for (const x of [15, 121]) palaceGate.front(x, 65, 16, 16, 28, 'lantern', 0.36);

for (const [i, x] of [226, 734].entries()) {
    for (const y of [180, 301, 422]) {
        stand(x, y, 74, 118, 69, (m) => {
            m.box(x - 37, y - 59, 0, 74, 118, 19, 'granite');
            m.box(x - 34, y - 58, 19, 68, 116, 35, 'lattice');
            for (const k of [-1, 1]) m.box(x + 29 * k - 3, y + 51, 16, 6, 9, 43, 'cinnabar');
            m.box(x - 38, y - 59, 51, 76, 118, 7, 'eave');
            m.box(x - 38, y - 59, 58, 76, 118, 9, 'tiles');
            m.front(x - 16, y + 59, 19, 32, 32, 'piece' + i, 0.1);
        });
    }
    stand(x, 94, 124, 66, 108, (m) => {
        m.box(x - 52, 57, 0, 104, 60, 64, 'beam');
        m.front(x - 37, 118, 7, 74, 46, 'lattice');
        palace(m, x, 87, 73, 128, 86, 24);
        m.front(x - 24, 124, 11, 48, 48, 'piece' + i);
    });
}
stand(480, 81, 396, 61, 102, (m) => {
    m.box(282, 50, 0, 396, 60, 60, 'beam');
    for (let i = 0; i < 8; i++) {
        const x = 283 + 49 * i;
        m.front(x, 111, 7, 47, 45, 'lattice', 0.1);
        m.box(x, 108, 0, 7, 9, 62, 'cinnabar');
        if (i % 2 === 0) m.front(x + 16, 118, 18, 21, 37, 'lantern', 0.5);
    }
    palace(m, 480, 80, 69, 405, 88, 26);
    for (const [i, x] of [355, 555].entries()) m.front(x, 122, 7, 49, 49, 'piece' + i, 0.12);
});
function drawGround(x, y, n) {
    const a = Math.abs(x),
        b = Math.abs(y);
    if (a > 110 || b > 94) return (x + y) % 5 ? 0x262337 : 0x2d273a;
    if (y > 56 && a < 22) return a < 19 ? 0x9d292b : a < 21 ? gold : ink;
    if (a > 102 || b > 87) return a === 104 || b === 89 ? gold : 0x74312a;
    if (a > 99 || b > 85) return 0xa74b2c;
    const grain = Math.sin((y + 7 * Math.sin(x * 0.05)) * 0.7);
    let c = grain > 0.6 ? 0xe6b371 : n < 22 ? 0xdb9f61 : 0xefba76;
    const side = b > 77 ? 0x8a4228 : 0x9f512d;
    if (a <= 88 && b <= 72) {
        if (a % 22 === 0 || b % 16 === 8) c = side;
        if (a <= 22 && b >= 40 && Math.round(Math.abs(((b - 56) * 22) / 16)) === a) c = side;
        if ((a === 66 && b === 40) || (a % 44 === 0 && b === 24)) c = ink;
    }
    if (a > 92 || b > 77) c = side;
    if (a === 96 || b === 81) c = sun;
    return c;
}
const pads = [
    ['showcase', 402, 175, '#e2a7ff', 6],
    ['solo', 380, 270, '#75ecca', 1],
    ['raid', 558, 175, '#ffbc52', 0],
    ['online', 580, 270, '#ff9152', 2],
    ['ready', 480, 267, '#72ffc0'],
    ['exit', 480, 430, '#ffdb94', 3],
];
await publish({ width: 152, depth: 64, building: palaceGate, drawGround, pads });
