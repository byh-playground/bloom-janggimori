import { W, H, diagonals } from './game.js';
const CW = 760,
    CH = 650;
function proj(x, y) {
    const f = y / 9,
        dx = 65 + 12 * f;
    return { x: 380 + (x - 4) * dx, y: 74 + y * 58.0 };
}

export { CW, CH, proj };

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
    const { poly, line, ellipse } = painter(ctx);
    let bg = ctx.createLinearGradient(0, 0, 0, CH);
    bg.addColorStop(0, cute ? '#456347' : '#203a37');
    bg.addColorStop(1, cute ? '#243f32' : '#101e21');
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
    wood.addColorStop(0, cute ? '#d9bd8b' : '#c8aa76');
    wood.addColorStop(0.5, cute ? '#efd6a7' : '#e4c89a');
    wood.addColorStop(1, cute ? '#e0c291' : '#d6b583');
    poly(board, wood, '#a2804e', 2);
    // Layered timber grain and edge bevel, all authored into the albedo once.
    ctx.save();
    ctx.beginPath();
    board.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.clip();
    for (let i = 0; i < 120; i++) {
        const y = 53 + i * 4.7;
        ctx.beginPath();
        ctx.moveTo(10, y);
        ctx.bezierCurveTo(
            240,
            y + Math.sin(i * 2.13) * 6,
            520,
            y + Math.cos(i * 1.78) * 7,
            750,
            y + Math.sin(i * 0.71) * 3,
        );
        ctx.strokeStyle = i % 5 === 0 ? '#9b704019' : '#fff3cc1a';
        ctx.lineWidth = i % 5 === 0 ? 1.25 : 0.7;
        ctx.stroke();
    }
    for (const yy of [164, 292, 420, 548]) {
        ctx.strokeStyle = '#90673825';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(CW, yy);
        ctx.stroke();
        ctx.strokeStyle = '#fff3ce55';
        ctx.beginPath();
        ctx.moveTo(0, yy + 1.4);
        ctx.lineTo(CW, yy + 1.4);
        ctx.stroke();
    }
    ctx.restore();
    // grain subtle horizontal bands
    for (let i = 0; i < 22; i++) {
        const yy = -0.25 + i * 0.44;
        line(proj(-0.39, yy), proj(8.39, yy), '#a67b4520', 0.7);
    }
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
    oct(0, 0, r, h, top, '#3e5142', 1);
    const face = ctx.createLinearGradient(-r, -h, r, h);
    face.addColorStop(0, grade === 3 ? '#fff1a7' : grade === 2 ? '#ffe6a9' : '#fff1ce');
    face.addColorStop(1, grade > 1 ? '#e5b55b' : '#dfc18d');
    oct(0, 0, r - 2.5, h - 2, face, grade > 1 ? '#c79440' : '#f4e1b5', 1.1);
}
