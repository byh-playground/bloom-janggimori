import { WebGLDevice, VectorContext } from '../vendor/rendering.js';
import { beginLabels, endLabels, drawLabel, measureLabel } from './board-labels.js';
import { ART_SCALE, ART_RIGS, ART_PARTS, ART_PALETTES, ART_NAMES, ART_ICONS, ART_EMBLEMS, SYMBOL_ICONS, artSVG, artPartSVG, loadRigArt, rigPose, rigMesh, symbolMesh } from './rig-art.js';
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
const cv = $('board');
let ctx;
let device;
let frameStats = null;
async function initRenderer() {
    device = new WebGLDevice(cv, { alpha: false, antialias: true, depth: false, stencil: false });
    ctx = new VectorContext(device, { mesh: { maxMeshes: 32, maxInstances: 128, maxMeshBytes: 16 * 1024 * 1024 } });
    cv.addEventListener('webglcontextlost', () => {
        $('renderStatus').textContent = '그래픽 장치 복구 중…';
        $('renderStatus').hidden = false;
    });
    cv.addEventListener('webglcontextrestored', () => {
        $('renderStatus').hidden = false;
    });
    await loadRigArt(ctx);
    $('renderStatus').hidden = true;
}
function renderStats() {
    return { ...frameStats, state: device?.state ?? 'loading', backend: 'webgl2', pipelineCount: device?.stats.pipelineCount ?? 0 };
}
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
    drawLabel(t, x, y, size, color, { weight, align, font });
}
function rr(x, y, w, h, r, fill, stroke) {
    if (w <= 0 || h <= 0) return;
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
    const parts = rigPose(u.t);
    let index = 0;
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
                Math.sin(wall * 0.005 + u.id) * 0.055 + (move ? step * 0.12 : strike ? 0.2 * swing : 0);
        }
        if (tag === 'mountHead') {
            rot += move ? step * 0.07 : strike ? -0.16 * swing : 0;
        }
        if (tag === 'ear') {
            rot += move ? step * 0.11 : strike ? 0.16 * swing : Math.sin(wall * 0.004 + u.id) * 0.04;
        }
        if (tag === 'trunk') {
            rot += move ? step * 0.14 : strike ? -0.48 * swing : Math.sin(wall * 0.003 + u.id) * 0.07;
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
        const m = parts[index++].transform;
        const c = Math.cos(rot), sin = Math.sin(rot);
        m[0] = c * sx;
        m[1] = sin * sx;
        m[2] = -sin * sy;
        m[3] = c * sy;
        m[4] = x;
        m[5] = y;
    }
    ctx.drawMesh(rigMesh(u.t, u.s), { parts });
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
        drawLabel(stars, p.x, p.y - 4.8 * sc, 9 * sc, '#ffdb70', {
            weight: 900, stroke: '#473527', strokeWidth: 2,
        });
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
    if (!ctx.beginFrame({ width: CW, height: CH, clearColor: [0, 0, 0, 1] })) return;
    beginLabels();
    ctx.resetTransform();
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
        const w = Math.min(CW - 16, measureLabel(label, 17, 800) + 20),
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
            drawLabel(e.text, p.x, p.y - 37 - f * 22, 16, c, {
                weight: 800, stroke: '#25312b', strokeWidth: 3, alpha: 1 - f,
            });
        }
        ctx.restore();
    }
    endLabels();
    frameStats = ctx.endFrame();
    if (!$('renderStatus').hidden) $('renderStatus').hidden = true;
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
        ctx.drawMesh(symbolMesh(n, u.s));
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
    initRenderer,
    renderStats,
};
