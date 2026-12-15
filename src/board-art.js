import { W, H, diagonals, get, localSide } from './game.js';
// The albedo is authored once. Only its board plane gains depth as the field gets taller.
// World sprites, text and input stay in the same undistorted logical viewport.
export const CW = 760,
    BOARD_HEIGHT = 650,
    MAX_HEIGHT = 1280,
    BASE_ROW_PX = 58;
export let CH = BOARD_HEIGHT;
export let ROW_PX = BASE_ROW_PX;
const BASE_PIECE_SCALE = 1.15,
    MAX_PIECE_SCALE = 1.4;
export let PIECE_VISUAL_SCALE = BASE_PIECE_SCALE;
export function fitArena(height) {
    CH = Math.max(BOARD_HEIGHT, Math.min(MAX_HEIGHT, Math.floor(height)));
    ROW_PX = (BASE_ROW_PX * CH) / BOARD_HEIGHT;
    PIECE_VISUAL_SCALE =
        BASE_PIECE_SCALE +
        ((MAX_PIECE_SCALE - BASE_PIECE_SCALE) * (CH - BOARD_HEIGHT)) / (MAX_HEIGHT - BOARD_HEIGHT);
}
function boardPoint(x, y) {
    const f = y / 9,
        dx = 65 + 12 * f;
    return { x: CW / 2 + (x - 4) * dx, y: 74 + y * BASE_ROW_PX };
}
export function proj(x, y) {
    const point = boardPoint(x, y);
    point.y *= CH / BOARD_HEIGHT;
    return point;
}

// Keep authored board textures fixed; rotate only world-to-view positions.
export const viewX = (x) => (localSide === 0 ? x : W - 1 - x);
export const viewY = (y) => (localSide === 0 ? y : H - 1 - y);
export const viewTeam = (side) => (side === localSide ? 0 : 1);
export const viewCell = ({ x, y }) => String.fromCharCode(65 + viewX(x)) + (H - viewY(y));
// Keep the simulation's merge order intact. Both surfaces use the local player's columns.
export function viewMergeCandidates(ids) {
    return ids.map(get).sort((a, b) => viewX(a.x) - viewX(b.x) || viewY(a.y) - viewY(b.y));
}
export const MERGE_COLORS = ['#bce8ff', '#ffb06d', '#fff0a0'];
export const viewProj = (x, y) => proj(viewX(x), viewY(y));

// A uniform art scale; the renderer and character hit test share the same scale.
export const unitViewScale = (y) =>
    PIECE_VISUAL_SCALE * (0.9 + Math.max(0, Math.min(1, viewY(y) / (H - 1))) * 0.22);

// Cold-path authored board/token rasterization. Never used by the animation loop.
function painter(ctx) {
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

    return { poly, line, ellipse, oct };
}

export function paintBoardBase(ctx, cute, shop) {
    const proj = boardPoint;
    const { poly, line, ellipse } = painter(ctx);
    let bg = ctx.createRadialGradient(360, 245, 50, 360, 290, 530);
    bg.addColorStop(0, cute ? '#46614d' : '#304b46');
    bg.addColorStop(0.64, cute ? '#293e32' : '#203633');
    bg.addColorStop(1, '#15251f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CW, BOARD_HEIGHT);
    for (let i = 0; i < 26; i++) {
        const x = (i * 173 + 47) % CW,
            y = (i * 71 + 16) % BOARD_HEIGHT;
        ellipse(x, y, 1.2, 1.2, '#6b8b7033');
    }
    // Broad contact shadow grounds the raised board on its dark velvet surround.
    ctx.save();
    ctx.translate(385, 350);
    ctx.scale(1, 0.82);
    const shadow = ctx.createRadialGradient(0, 0, 95, 0, 0, 420);
    shadow.addColorStop(0, '#0c151399');
    shadow.addColorStop(0.78, '#0c151366');
    shadow.addColorStop(1, '#0c151300');
    ctx.fillStyle = shadow;
    ctx.fillRect(-420, -420, 840, 840);
    ctx.restore();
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
    wood.addColorStop(0, cute ? '#c39861' : '#b38b59');
    wood.addColorStop(0.5, cute ? '#e0b77f' : '#d2aa76');
    wood.addColorStop(1, cute ? '#c89a63' : '#bf9059');
    poly(board, wood, '#a2804e', 2);
    // Layered timber grain and edge bevel, all authored into the albedo once.
    ctx.save();
    ctx.beginPath();
    board.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.clip();
    for (let i = 0; i < 146; i++) {
        const y = 48 + i * 3.94 + Math.sin(i * 1.91) * 3.5;
        const x = -120 + ((i * 137) % 390);
        const length = 220 + ((i * 97) % 490);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.bezierCurveTo(
            x + length * 0.31,
            y + Math.sin(i * 2.13) * 9,
            x + length * 0.73,
            y + Math.cos(i * 1.78) * 6,
            x + length,
            y + Math.sin(i * 0.71) * 3,
        );
        ctx.strokeStyle = i % 5 === 0 ? '#81501d20' : '#fff2bf17';
        ctx.lineWidth = i % 5 === 0 ? 1.1 : 0.65;
        ctx.stroke();
    }
    // Widely separated, tapered knots and irregular grain break the repeated striping.
    for (const [x, y, rx, ry] of [
        [185, 205, 51, 5],
        [560, 442, 64, 7],
        [258, 554, 39, 4],
    ]) {
        for (let i = 0; i < 4; i++) {
            ctx.beginPath();
            ctx.ellipse(x, y, rx + i * 9, ry + i * 2.8, -0.035, 0, Math.PI * 2);
            ctx.strokeStyle = i % 2 ? '#fff0c51f' : '#89592420';
            ctx.lineWidth = 0.9;
            ctx.stroke();
        }
    }
    const varnish = ctx.createLinearGradient(50, 60, 700, 580);
    varnish.addColorStop(0, '#fff2c824');
    varnish.addColorStop(0.42, '#ffffff00');
    varnish.addColorStop(0.78, '#71402108');
    varnish.addColorStop(1, '#71402124');
    ctx.fillStyle = varnish;
    ctx.fillRect(0, 0, CW, BOARD_HEIGHT);
    ctx.restore();
    // Fine bevel lines and brass corner pins preserve the clear playable grid.
    const bevel = [proj(-0.36, -0.36), proj(8.36, -0.36), proj(8.36, 9.36), proj(-0.36, 9.36)];
    poly(bevel, null, '#fff1cbaf', 1.6);
    const inset = [proj(-0.24, -0.24), proj(8.24, -0.24), proj(8.24, 9.24), proj(-0.24, 9.24)];
    poly(inset, null, '#8f683e65', 1);
    for (const corner of [
        proj(-0.22, -0.22),
        proj(8.22, -0.22),
        proj(8.22, 9.22),
        proj(-0.22, 9.22),
    ]) {
        ellipse(corner.x, corner.y, 3.8, 2.8, '#98703c');
        ellipse(corner.x - 0.6, corner.y - 0.7, 2.3, 1.5, '#ffe29b');
    }
    const zone0 = [proj(-0.33, 4.5), proj(8.33, 4.5), proj(8.33, 9.33), proj(-0.33, 9.33)];
    const zone1 = [proj(-0.33, -0.33), proj(8.33, -0.33), proj(8.33, 4.5), proj(-0.33, 4.5)];
    poly(zone0, shop ? (cute ? '#467dac33' : '#43855a34') : ' #3b795017'.trim());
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
}
export function paintClassicToken(ctx, side, grade, king) {
    const { oct } = painter(ctx);
    const r = (king ? 24 : 22) * (1 + 0.065 * (grade - 1));
    const h = r * 0.7;
    ctx.translate(32, 26);
    const edge = side ? '#a54c3f' : '#357a64';
    const top = side ? '#b96751' : '#4f9272';
    oct(0, 7, r, h, edge, '#634b32', 1);
    oct(0, 0, r, h, top, grade > 1 ? '#ffd45b' : '#3e5142', grade > 1 ? 2.6 : 1);
    const face = ctx.createLinearGradient(-r, -h, r, h);
    face.addColorStop(0, grade === 3 ? '#fff1a7' : grade === 2 ? '#ffe6a9' : '#fff1ce');
    face.addColorStop(1, grade > 1 ? '#e5b55b' : '#dfc18d');
    oct(0, 0, r - 2.5, h - 2, face, grade > 1 ? '#c79440' : '#f4e1b5', 1.1);
}
