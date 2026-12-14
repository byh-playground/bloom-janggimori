import { drawAttackMotion, collectImpactLights, drawImpactEffects } from './combat-vfx.js';
import { ELEMENTS } from './progression.js';
import { WebGLDevice, VectorContext } from '../vendor/rendering.js';
import { SpriteWorld } from './sprite-world.js';
import {
    CW,
    CH,
    viewHeight,
    setViewHeight,
    viewProj as proj,
    viewX,
    viewY,
    viewTeam,
} from './board-art.js';
import { beginLabels, endLabels, drawLabel, measureLabel } from './board-labels.js';
import {
    ART_SCALE,
    ART_RIGS,
    ART_PARTS,
    ART_PALETTES,
    ART_NAMES,
    ART_ICONS,
    ART_EMBLEMS,
    SYMBOL_ICONS,
    artSVG,
    artPartSVG,
    loadRigArt,
} from './rig-art.js';
import {
    S,
    W,
    H,
    localSide,
    STEP_MS,
    initialReadyAtMs,
    TYPES,
    clamp,
    stat,
    selection,
    mergePending,
    visibleBoard,
    isVisible,
    onBoard,
    get,
    visibleOcc,
    key,
    canPlace,
    legal,
    invalidate,
} from './game.js';
import { guardsAt, planActions, cdState } from './combat.js';
import { $, viewState, DEPLOYMENT } from './view-state.js';
function visual(u, t) {
    const deploymentMs = S.online ? S.deployElapsedMs : viewState.deployment?.elapsedMs;
    if (S.phase === 'deploy' && u.deployedRound === S.round && deploymentMs !== undefined) {
        const delayMs = ((u.s ? 8 - u.x : u.x) / 8) * DEPLOYMENT.staggerMs;
        const ageMs = deploymentMs - delayMs;
        const progress = clamp(ageMs / DEPLOYMENT.flightMs, 0, 1);
        const ease = 1 - (1 - progress) ** 2;
        const startY = u.s ? -1.7 : 11.0;
        return {
            x: u.x,
            y: startY + (u.y - startY) * ease,
            z: Math.sin(progress * Math.PI) * 74,
            arriving: progress < 1,
            landing: clamp((ageMs - DEPLOYMENT.flightMs) / DEPLOYMENT.settleMs, 0, 1),
        };
    }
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
let world;
let frameStats = null;
function resizeArena() {
    const field = cv.parentElement;
    if (!field.clientWidth || !field.clientHeight) return;
    const height = document.body.classList.contains('showcase-mode')
        ? CH
        : Math.round(clamp((field.clientHeight * CW) / field.clientWidth, CH, 1000));
    if (height === viewHeight && field.dataset.viewHeight) return;
    setViewHeight(height);
    field.dataset.viewHeight = String(height);
    field.style.setProperty('--arena-height', String(height));
    field.style.setProperty('--arena-fit-width', `${(CW / height) * 100}cqh`);
    $('boardLabels').setAttribute('viewBox', `0 0 ${CW} ${height}`);
}
async function initRenderer() {
    device = new WebGLDevice(cv, { alpha: false, antialias: true, depth: false, stencil: false });
    ctx = new VectorContext(device);
    world = new SpriteWorld(device);
    world.prepareBoard();
    world.prepareEffects();
    cv.addEventListener('webglcontextlost', () => {
        $('renderStatus').textContent = '그래픽 장치 복구 중…';
        $('renderStatus').hidden = false;
    });
    cv.addEventListener('webglcontextrestored', () => {
        $('renderStatus').hidden = false;
    });
    await loadRigArt(world);
    resizeArena();
    const resizeObserver = new ResizeObserver(resizeArena);
    resizeObserver.observe(cv.parentElement);
    window.addEventListener('pagehide', (event) => {
        if (!event.persisted) resizeObserver.disconnect();
    });
    $('renderStatus').hidden = true;
}
function renderStats() {
    return {
        ...frameStats,
        ...world?.stats(),
        state: device?.state ?? 'loading',
        backend: 'webgl2-pbr-sprites',
        pipelineCount: device?.stats.pipelineCount ?? 0,
    };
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
    return { kind, phase, face: localSide ? -face : face, lean, stretch, squash, bob, hit };
}
function drawRig(u, pos, time, wall, opacity = 1, death = 0) {
    const p = proj(pos.x, pos.y),
        depth = 0.9 + clamp(viewY(pos.y) / 9, 0, 1) * 0.22;
    const s = 0.407 * depth * ART_SCALE[u.star || 1],
        pose = artPose(u, time, wall);
    const move = pose.kind === 'move' || pose.kind === 'return',
        strike = pose.kind === 'attack' || pose.kind.startsWith('counter'),
        swing = Math.sin(pose.phase * Math.PI),
        step = Math.sin(pose.phase * Math.PI * 4);
    const cos = Math.cos(pose.lean),
        sin = Math.sin(pose.lean);
    const rx = pose.stretch * (1 + 0.25 * death);
    const ry = pose.squash * (1 - 0.78 * death);
    const a = s * pose.face * cos * rx,
        b = s * sin * rx;
    const c = -s * pose.face * sin * ry,
        d = s * cos * ry;
    const tx = p.x,
        ty = p.y + 1 - pos.z + pose.bob * s;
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
                Math.sin(wall * 0.005 + u.id) * 0.055 +
                (move ? step * 0.12 : strike ? 0.2 * swing : 0);
        }
        if (tag === 'mountHead') {
            rot += move ? step * 0.07 : strike ? -0.16 * swing : 0;
        }
        if (tag === 'ear') {
            rot += move
                ? step * 0.11
                : strike
                  ? 0.16 * swing
                  : Math.sin(wall * 0.004 + u.id) * 0.04;
        }
        if (tag === 'trunk') {
            rot += move
                ? step * 0.14
                : strike
                  ? -0.48 * swing
                  : Math.sin(wall * 0.003 + u.id) * 0.07;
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
        const pc = Math.cos(rot),
            ps = Math.sin(rot);
        world.sprite(
            world.get(part.name + viewTeam(u.s)),
            (a * pc + c * ps) * sx,
            (b * pc + d * ps) * sx,
            (-a * ps + c * pc) * sy,
            (-b * ps + d * pc) * sy,
            tx + a * x + c * y,
            ty + b * x + d * y,
            opacity,
            0.19 * pose.hit ** 3,
        );
    }
}
function drawCutePiece(u, pos, time, wall) {
    const p = proj(pos.x, pos.y),
        sc = 0.9 + clamp(viewY(pos.y) / 9, 0, 1) * 0.22,
        grade = ART_SCALE[u.star || 1],
        r = 22 * sc * grade;
    world.disc(p.x, p.y + 2, r * 0.98, 8 * sc, '#3e2e2350');
    if (selection === u.id || mergePending?.eligible.includes(u.id)) {
        world.ring(p.x, p.y, r + 4, 11 * sc, '#fff0a0', !!mergePending?.eligible.includes(u.id));
    }
    drawRig(u, pos, time, wall);
}
function drawElement(u, x, y, scale) {
    const element = ELEMENTS[u.element];
    if (!element) return;
    drawLabel(element.glyph, x, y, 12 * scale, element.color, {
        weight: 900,
        stroke: '#17241f',
        strokeWidth: 3,
    });
}
function drawCuteStatus(u, pos) {
    const p = proj(pos.x, pos.y),
        sc = 0.9 + clamp(viewY(pos.y) / 9, 0, 1) * 0.22,
        bw = 37 * sc,
        bh = 3.8 * sc,
        sx = p.x - bw / 2,
        sy = p.y + 0.1 * sc;
    const v = cdState(u);
    drawElement(u, sx - 8 * sc, sy + 3 * sc, sc);
    rr(sx - 1, sy - 1, bw + 2, bh + 2, 2, '#302a28');
    rr(
        sx,
        sy,
        bw * clamp(u.hp / stat(u.t, u.star, 'hp'), 0, 1),
        bh,
        1.5,
        viewTeam(u.s) ? '#ed7166' : '#65c992',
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
            weight: 900,
            stroke: '#473527',
            strokeWidth: 2,
        });
    }
}

let previewCache = { key: null, value: null };
function clearPreview() {
    previewCache = { key: null, value: null };
}
function previewFor(u, spot = null) {
    if (S.phase !== 'shop' || S.ready[localSide] || mergePending || !isVisible(u)) return null;
    const ghost = u.x === null,
        b = visibleOcc();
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
        u = { ...u, x: spot.x, y: spot.y, readyAtMs: initialReadyAtMs(u) };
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
        const result = {
            ...p,
            x: u.x,
            y: u.y,
            ghost,
            legal: legal(u, b),
            cover,
            risk,
            label: cdState(u).ready ? label : `충전 후 예상 · ${label}`,
        };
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
        world.disc(z.x, z.y, 6, 4, q.v ? '#b44b3ecc' : '#287c4ba0');
    }
    for (const g of [...(p.cover || []), ...(p.protecting || [])]) {
        const z = proj(g.x, g.y);
        world.line(z, a, '#f1f8f1', 5, [5, 4]);
        world.line(z, a, '#2777aa', 2.7, [5, 4]);
    }
    if (p.q?.v)
        for (const g of p.risk || []) {
            const z = proj(g.x, g.y),
                t = proj(p.q.x, p.q.y);
            world.line(z, t, '#fff1ce', 5, [5, 5]);
            world.line(z, t, '#bc681b', 3, [5, 5]);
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
            const dash = p.kind === 'wait' ? [4, 5] : [9, 5];
            world.line(f, t, '#fff0cf', 6, dash);
            world.line(f, t, color, 3.3, dash);
            world.arrow(t.x, t.y, ux, uy, color);
        }
    }
    if (p.ghost) {
        world.disc(a.x, a.y, 20, 14, '#d1f0ab88');
        const u = get(selection);
        world.ghost(a.x, a.y - 8, color);
        text(TYPES[u.t].glyph, a.x, a.y - 8, 23, color, 900);
    }
}
function drawBoard() {
    if (!ctx.beginFrame({ width: CW, height: CH, clearColor: [0, 0, 0, 1] })) return;
    beginLabels();
    ctx.resetTransform();
    ctx.scale(1, CH / viewHeight);
    world.begin();
    world.board(skinMode === 'cute', S.phase === 'shop');
    // Team identity is displayed in the header; reserve the entire canvas for the board.
    const picked = get(selection),
        selected = isVisible(picked) ? picked : null,
        b = visibleOcc();
    if (
        S.phase === 'shop' &&
        selected &&
        selected.s === localSide &&
        !S.ready[localSide] &&
        selected.x === null &&
        !mergePending
    ) {
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++)
                if (canPlace(selected, x, y, b)) {
                    const p = proj(x, y);
                    world.disc(p.x, p.y, 10, 7, '#20764b58');
                    world.disc(p.x, p.y, 3.2, 2.3, '#d0f2b6cc');
                }
    }
    if (selected && onBoard(selected) && S.phase !== 'end') {
        const p = proj(selected.x, selected.y);
        world.disc(p.x, p.y, 25 + (viewY(selected.y) / 9) * 8, 17, '#ffec924b');
    }
    if (
        viewState.hover &&
        S.phase === 'shop' &&
        selected &&
        selected.x === null &&
        canPlace(selected, viewState.hover.x, viewState.hover.y, b)
    ) {
        const p = proj(viewState.hover.x, viewState.hover.y);
        world.disc(p.x, p.y, 22, 14, '#d1f0ab77');
    }
    const preview = previewFor(selected, viewState.hover);
    drawIntent(preview);
    const time = S.phase === 'battle' ? S.timeMs + viewState.offsetMs : S.timeMs,
        wall = S.phase === 'battle' ? time : viewState.frameTimeMs;
    const arr = visibleBoard()
        .map((u) => ({ u, p: visual(u, time) }))
        .sort((a, b) => viewY(a.p.y) - viewY(b.p.y) || viewX(a.p.x) - viewX(b.p.x));
    collectImpactLights(world, S.fx, time);
    drawImpactEffects(world, S.fx, time, 'ground');
    for (const { u, p } of arr) {
        if (p.landing > 0 && p.landing < 1) {
            const pos = proj(u.x, u.y);
            world.ring(
                pos.x,
                pos.y,
                15 + p.landing * 20,
                7 + p.landing * 8,
                viewTeam(u.s) ? '#ffb06d' : '#bce8ff',
                false,
                (1 - p.landing) * 0.67,
            );
        }
        drawAttackMotion(world, u, p, time);
    }
    if (skinMode === 'cute') {
        for (const e of S.fx)
            if (e.kind === 'death' && e.art) {
                const f = clamp((time - e.timeMs) / 380, 0, 1);
                if (f < 1) drawRig(e.art, { x: e.x, y: e.y, z: 0 }, time, wall, 1 - f, f);
            }
        for (const { u, p } of arr) drawCutePiece(u, p, time, wall);
    } else for (const { u, p } of arr) drawPiece(u, p);
    // World-space FX belong to the same ordered sprite pass; UI is emitted after resolve.
    drawImpactEffects(world, S.fx, time, 'air');
    world.render();
    if (skinMode === 'cute') {
        for (const { u, p } of arr) if (!p.arriving) drawCuteStatus(u, p);
    } else {
        for (const { u, p } of arr) if (!p.arriving) drawClassicStatus(u, p);
    }
    if (preview) {
        const a = proj(preview.x, preview.y),
            label = '공개 기물 기준 · ' + preview.label;
        const w = Math.min(CW - 16, measureLabel(label, 17, 800) + 20),
            x = clamp(a.x - w / 2, 8, CW - w - 8),
            y = clamp(a.y - 65, 62, viewHeight - 50);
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
        if (e.text) {
            const c = e.kind === 'counter' ? '#ffbd61' : e.kind === 'hit' ? '#ffe3a2' : '#d3f2ff';
            drawLabel(e.text, p.x, p.y - 37 - f * 22, 16, c, {
                weight: 800,
                stroke: '#25312b',
                strokeWidth: 3,
                alpha: 1 - f,
            });
        }
    }
    endLabels();
    frameStats = ctx.endFrame();
    if (!$('renderStatus').hidden) $('renderStatus').hidden = true;
}
function drawPiece(u, pos) {
    const p = proj(pos.x, pos.y),
        sc = 0.9 + clamp(viewY(pos.y) / 9, 0, 1) * 0.22;
    const r = (u.t === 'k' ? 24 : 22) * sc * (1 + 0.065 * (u.star - 1)),
        h = r * 0.7;
    const cy = p.y - 8 * sc - pos.z;
    world.disc(p.x, p.y + 5 * sc, r * 0.93, h * 0.47, '#31261e50');
    const sel = selection === u.id,
        merge = mergePending?.eligible.includes(u.id);
    if (sel || merge) world.ring(p.x, p.y, r + 6, h + 4, '#fff0a0', !!merge);
    world.token(viewTeam(u.s), u.star, u.t === 'k', p.x, cy, sc);
    if (skinMode === 'symbol') {
        const [n, z, x, y] = ART_EMBLEMS[u.t];
        const scale = 0.4 * sc;
        world.sprite(
            world.get(n + viewTeam(u.s)),
            scale * z,
            0,
            0,
            scale * z,
            p.x + x * scale,
            cy + y * scale,
        );
    } else
        text(
            TYPES[u.t].glyph,
            p.x,
            cy + 1,
            Math.round((u.t === 'k' ? 28 : 25) * sc),
            viewTeam(u.s) ? '#a03b34' : '#23684f',
            900,
            'center',
            'Georgia, "Noto Serif CJK KR", serif',
        );
}
function drawClassicStatus(u, pos) {
    const p = proj(pos.x, pos.y),
        sc = 0.9 + clamp(viewY(pos.y) / 9, 0, 1) * 0.22;
    const r = (u.t === 'k' ? 24 : 22) * sc * (1 + 0.065 * (u.star - 1)),
        h = r * 0.7;
    const depth = 7 * sc,
        cy = p.y - 8 * sc - pos.z;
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
        viewTeam(u.s) ? '#e56d61' : '#5bc78d',
    );
    drawElement(u, p.x - bw / 2 - 7 * sc, yy + 2 * sc, sc);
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
