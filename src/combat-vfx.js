import { actionPhase } from './action-display.js';
import { statelessRandom } from '../vendor/deterministic.js';
import { CW, CH, viewProj as proj, unitViewScale, viewTeam } from './board-art.js';
import { drawLabel } from './board-labels.js';
import { BOSS_TYPES, RAID_URGENT_MS } from './raid.js';
import { W, H, get } from './game.js';

// Pure presentation sampling. Attack/HP/cooldown/positions remain the model's responsibility.
const STYLES = {
    melee: { color: 'gold', kind: 'slash', power: 0.9, sparks: 8 },
    shot: { color: 'flame', kind: 'burst', power: 0.9, sparks: 8 },
    slam: { color: 'jade', kind: 'shock', power: 1.5, sparks: 16 },
    charge: { color: 'gold', kind: 'charge', power: 1.55, sparks: 14 },
    pounce: { color: 'flame', kind: 'shock', power: 1.6, sparks: 15 },
    p: { color: 'gold', kind: 'thrust', power: 0.88, sparks: 7 },
    g: { color: 'azure', kind: 'slash', power: 0.85, sparks: 8 },
    h: { color: 'azure', kind: 'charge', power: 1.1, sparks: 10 },
    e: { color: 'jade', kind: 'shock', power: 1.22, sparks: 12 },
    c: { color: 'flame', kind: 'burst', power: 1.5, sparks: 15 },
    r: { color: 'gold', kind: 'charge', power: 1.18, sparks: 10 },
    k: { color: 'gold', kind: 'slash', power: 1.16, sparks: 11 },
};
const styleFor = (type) => STYLES[BOSS_TYPES[type]?.pattern ?? type];
const RGB = {
    gold: [1, 0.68, 0.26],
    azure: [0.25, 0.65, 1],
    jade: [0.23, 1, 0.5],
    flame: [1, 0.36, 0.12],
};
const sat = (x) => Math.max(0, Math.min(1, x));
const random = (seed, i) => statelessRandom(seed, i) / 4294967296;
const shape = (world, key, x, y, w, h, angle = 0, alpha = 1, emission = 0) => {
    if (alpha <= 0.005 || w <= 0 || h <= 0) return;
    const sprite = world.get('fx:' + key),
        c = Math.cos(angle),
        s = Math.sin(angle);
    world.sprite(
        sprite,
        (c * w) / sprite.width,
        (s * w) / sprite.width,
        (-s * h) / sprite.height,
        (c * h) / sprite.height,
        x,
        y,
        sat(alpha),
        emission,
    );
};
const fx = (world, kind, color, x, y, w, h, angle, alpha, emission) =>
    shape(world, kind + ':' + color, x, y, w, h, angle, alpha, emission);
// Show the locked cell, never track a general that has already escaped it.
export function drawKingAim(world, a, pos, king) {
    if (a?.kind !== 'windup' && a?.kind !== 'attack') return;
    const aimed = a.cells
        ? a.cells.some(([x, y]) => x === king.x && y === king.y)
        : a.toX === king.x && a.toY === king.y;
    if (!aimed) return;
    const origin = proj(pos.x, pos.y);
    const target = proj(king.x, king.y);
    const dx = target.x - origin.x,
        dy = target.y - origin.y;
    const distance = Math.hypot(dx, dy);
    const sc = unitViewScale(king.y);
    fx(world, 'ring', 'flame', target.x, target.y, 74 * sc, 36 * sc, 0, 0.95, 1.2);
    if (distance < 42 * sc) return;
    const ux = dx / distance,
        uy = dy / distance;
    const from = { x: origin.x + ux * 16, y: origin.y + uy * 16 };
    const inset = Math.min(distance - 18, (24 + 22 * Math.max(0, uy)) * sc);
    const to = { x: target.x - ux * inset, y: target.y - uy * inset };
    world.line(from, to, '#fff0cf', 8, null, 0.9);
    world.line(from, to, '#a8332c', 5);
    world.arrow(to.x, to.y, ux, uy, '#a8332c');
}

export function drawKingWarning(world, pos, team, skin, timeMs, reduced) {
    const p = proj(pos.x, pos.y);
    const sc = unitViewScale(pos.y);
    const pulse = reduced ? 0.6 : 0.5 + 0.5 * Math.sin((timeMs * 2 * Math.PI) / 900);
    const height = skin === 'cute' ? 32 : skin === 'symbol' ? 8 : 42;
    const y = Math.max(12, p.y - pos.z - height * sc);
    if (skin === 'classic') {
        const size = 0.36 * sc;
        world.sprite(
            world.get('crown' + team),
            size,
            0,
            0,
            size,
            p.x,
            y + 11 * sc,
            1,
            0.12 * pulse,
        );
    }
    for (const sign of [-1, 1]) {
        const x = p.x + sign * (20 + 3 * pulse) * sc;
        const tip = { x: x - sign * 4 * sc, y };
        for (const dy of [-7, 7]) {
            const base = { x: x + sign * 3 * sc, y: y + dy * sc };
            world.line(base, tip, '#fff0cf', 7);
            world.line(base, tip, '#a8332c', 4.5);
        }
    }
}

// Submit the dimming quad and path between the other pieces and the two
// highlighted actors. Secondary hits originate at the actual collision cell.
export function drawFinalPath(world, finish, source, progress) {
    world.line({ x: 0, y: CH / 2 }, { x: CW, y: CH / 2 }, '#10191b', CH, null, 0.86);
    const origin = proj(finish.fromX, finish.fromY);
    const target = proj(finish.toX, finish.toY);
    if (source) {
        const actor = proj(source.x, source.y);
        world.ring(actor.x, actor.y, 45, 22, '#fff0a0');
        if (source.x !== finish.fromX || source.y !== finish.fromY)
            world.line(actor, origin, '#fff0cf', 4, [7, 6]);
    }
    world.line(origin, target, '#a8332c', 13);
    world.line(origin, target, '#fff3c4', 5);
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const f = sat(progress * 3);
    fx(
        world,
        'spark',
        'gold',
        origin.x + dx * f,
        origin.y + dy * f,
        64,
        19,
        Math.atan2(dy, dx),
        1 - f * 0.65,
        2,
    );
    world.ring(target.x, target.y, 44, 22, '#ffb06d');
}

export function drawKingDefeat(world, finish, progress) {
    if (progress < 0.3) return;
    const p = proj(finish.toX, finish.toY);
    const t = (progress - 0.3) / 0.7;
    const spread = 1 - (1 - t) ** 3;
    const size = 46 + 170 * spread;
    fx(world, 'ring', 'flame', p.x, p.y, size, size * 0.65, 0, 1 - t, 2);
    fx(world, 'star', 'gold', p.x, p.y - 15, 135, 130, 0, 1 - t, 2.2);
    for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        const x = p.x + Math.cos(angle) * 95 * spread;
        const y = p.y - 15 + Math.sin(angle) * 75 * spread;
        fx(world, 'spark', 'gold', x, y, 52 * (1 - t), 8, angle, 1 - t, 1.8);
    }
}

function poseAngle(a) {
    const from = proj(a.fromX, a.fromY),
        to = proj(a.toX, a.toY);
    return Math.atan2(to.y - from.y, to.x - from.x);
}
// Project the semicircle from board space so the opposing view and diagonals
// use the same facing as the committed cells. The atlas sparks form one trail.
function sweepArc(world, a, color, radius, width, opacity, head = null) {
    const angle = Math.atan2(a.dy, a.dx) - Math.PI / 2;
    const segments = 20;
    let prev = proj(a.fromX + radius * Math.cos(angle), a.fromY + radius * Math.sin(angle));
    for (let i = 1; i <= segments; i++) {
        const t = i / segments;
        const theta = angle + t * Math.PI;
        const x = a.fromX + radius * Math.cos(theta),
            y = a.fromY + radius * Math.sin(theta);
        const point = proj(x, y);
        const strength = head === null ? 1 : sat(1 - (head - t) * 2.5) * Number(t <= head);
        if (strength > 0 && x >= -0.4 && x <= W - 0.6 && y >= -0.4 && y <= H - 0.6) {
            const dx = point.x - prev.x,
                dy = point.y - prev.y;
            const glow = opacity * strength;
            fx(
                world,
                'spark',
                color,
                (point.x + prev.x) / 2,
                (point.y + prev.y) / 2,
                Math.hypot(dx, dy) * 2.2,
                width * strength,
                Math.atan2(dy, dx),
                glow,
                glow * 1.5,
            );
        }
        prev = point;
    }
}
// Actions carry waves in impact order. A repeated square shows only its nearest
// pending hit, then reveals the next one as soon as the model consumes that wave.
const marked = new Uint8Array(W * H);
function drawWaveCells(world, action, timeMs) {
    marked.fill(0);
    for (let i = 0; i <= action.upcoming.length; i++) {
        const wave = i ? action.upcoming[i - 1] : action;
        const remaining = Math.max(0, wave.impactMs - timeMs);
        const urgent = remaining <= RAID_URGENT_MS;
        const pulse = (1 + Math.cos((remaining * 2 * Math.PI) / 400)) / 2;
        const alpha = urgent ? 0.92 : 0.57 + 0.3 / (1 + i);
        const emission = urgent ? 0.05 + 0.18 * pulse : 0;
        let numbered = false;
        for (const [x, y] of wave.cells) {
            const index = y * W + x;
            if (marked[index]) continue;
            marked[index] = 1;
            const p = proj(x, y);
            const sc = unitViewScale(y);
            const size = (i ? 46 : 51) * sc;
            shape(
                world,
                urgent ? 'raid-urgent' : 'raid-later',
                p.x,
                p.y,
                size,
                size,
                0,
                alpha,
                emission,
            );
            if (!numbered && (action.waveIndex || action.upcoming.length)) {
                // Place adjacent ordinals on the outside edge, clear of the boss timer.
                const besideBoss = y === action.fromY && Math.abs(x - action.fromX) <= 1;
                const right = besideBoss && x > action.fromX;
                drawLabel(
                    action.waveIndex + i + 1,
                    p.x + size * (right ? 0.24 : -0.24),
                    p.y + size * (besideBoss ? 0.23 : -0.23),
                    17 * sc,
                    '#fffbe8',
                    { weight: 900, stroke: urgent ? '#7b092c' : '#873304', strokeWidth: 5 },
                );
                numbered = true;
            }
        }
    }
}
export function drawRaidWarning(world, boss, timeMs) {
    const a = boss.act;
    const pattern = a.pattern;
    const st = styleFor(boss.t);
    const phase = actionPhase(a, timeMs);
    const striking = a.kind === 'attack';
    const urgent = striking ? 1 : phase;
    const throb = 0.5 + 0.5 * Math.cos(((timeMs - a.impactMs) * Math.PI * 2) / 400);
    const size = striking ? 1 - 0.42 * phase ** 3 : 1;
    if (a.upcoming) drawWaveCells(world, a, timeMs);
    else
        for (const [x, y] of a.cells) {
            const p = proj(x, y);
            const sc = unitViewScale(y);
            // Exact logical danger cells; never imply damage outside them.
            shape(
                world,
                'raid-cell',
                p.x,
                p.y,
                53 * sc * size,
                51 * sc * size,
                0,
                0.63 + urgent * (0.12 + 0.25 * throb),
                urgent * 0.25 * throb,
            );
        }
    const origin = proj(a.fromX, a.fromY);
    const landing = proj(a.toX, a.toY);
    if (pattern === 'sweep') {
        sweepArc(world, a, st.color, 1.22, 7, 0.3 + urgent * 0.35);
    } else if (BOSS_TYPES[boss.t].tactics) {
        if (a.fromX !== a.toX || a.fromY !== a.toY)
            world.line(origin, landing, '#fff1ce', 2, [5, 5], 0.65);
        if (pattern === 'shot')
            world.line(
                a.shot ? proj(...a.shot.origin) : landing,
                proj(...(a.shot?.aim ?? a.cells[0])),
                '#ffbd61',
                2,
                [5, 5],
                0.65,
            );
    } else if (pattern === 'charge') {
        const angle = Math.atan2(landing.y - origin.y, landing.x - origin.x);
        const length = Math.hypot(landing.x - origin.x, landing.y - origin.y);
        if (length > 0) {
            const f = urgent * 0.8 + 0.1;
            fx(
                world,
                'spark',
                st.color,
                origin.x + (landing.x - origin.x) * f,
                origin.y + (landing.y - origin.y) * f,
                Math.min(36, length),
                12,
                angle,
                0.64,
                0.65,
            );
        }
    } else {
        const p = pattern === 'slam' ? origin : landing;
        fx(
            world,
            'ring',
            st.color,
            p.x,
            p.y,
            45 + 12 * throb,
            27 + 6 * throb,
            0,
            0.35 + 0.3 * urgent,
            0.3 + 0.4 * urgent,
        );
    }
    world.pointLight(origin.x, origin.y - 28, 48, 110, RGB[st.color], 0.28 + 0.85 * urgent ** 2);
}
function drawRaidMotion(world, u, pos, timeMs) {
    const a = u.act;
    const pattern = a.pattern;
    const st = styleFor(u.t);
    const t = actionPhase(a, timeMs);
    const pulse = Math.sin(t * Math.PI);
    if (pattern === 'sweep') {
        if (a.kind === 'attack') {
            const head = 0.15 + 0.85 * t;
            sweepArc(world, a, st.color, 1.1, 27, 0.95, head);
            sweepArc(world, a, st.color, 0.92, 14, 0.72, head);
        }
        return;
    }
    const p = proj(pos.x, pos.y);
    const angle = poseAngle(a);
    if (a.kind === 'windup') {
        const gathering = 0.25 + t * 0.7;
        const size = 72 - 24 * t;
        fx(
            world,
            'ring',
            st.color,
            p.x,
            p.y + 3,
            size,
            size * 0.43,
            0,
            gathering * 0.6,
            gathering * 0.6,
        );
        for (let i = 0; i < 5; i++) {
            const a = i * Math.PI * 0.4 + t * 2.5;
            const r = 38 - 19 * t;
            fx(
                world,
                'spark',
                st.color,
                p.x + Math.cos(a) * r,
                p.y + Math.sin(a) * r * 0.5,
                13,
                4,
                a + Math.PI / 2,
                gathering * 0.7,
                gathering * 0.8,
            );
        }
    } else if (a.kind === 'attack') {
        if (pattern === 'shot') {
            const target = proj(...(a.shot?.aim ?? a.cells[0]));
            const source = a.shot ? proj(...a.shot.origin) : p;
            const mode = a.shot?.mode;
            const height = mode === 'bounce' && a.shot.index ? 0 : 24;
            const flight = sat((t - 0.2) / 0.8);
            const x = source.x + (target.x - source.x) * flight;
            const y = source.y - height + (target.y - source.y + height) * flight;
            const aim = Math.atan2(target.y - source.y + height, target.x - source.x);
            if (mode === 'pierce') world.line(source, { x, y }, '#ffbd61', 5, null, 0.8);
            if (mode === 'blast' || mode === 'bounce') {
                const lift = Math.sin(Math.PI * flight) * (mode === 'blast' ? 42 : 16);
                fx(world, 'flare', st.color, x, y - lift, 34, 34, aim, 1, 1.5);
                fx(world, 'ring', st.color, x, y - lift, 20, 20, aim, 0.95, 1);
            } else fx(world, 'spark', st.color, x, y, 36, 12, aim, 0.9, 1.5);
        } else if (pattern === 'melee') {
            const target = proj(...a.cells[0]);
            const aim = Math.atan2(target.y - p.y, target.x - p.x);
            fx(world, 'slash', st.color, p.x, p.y - 14, 49, 38, aim, pulse, pulse);
        } else if (pattern === 'charge') {
            for (let i = 1; i <= 4; i++) {
                const fade = (1 - i / 5) * pulse;
                fx(
                    world,
                    'spark',
                    st.color,
                    p.x - Math.cos(angle) * i * 17,
                    p.y - 19 - Math.sin(angle) * i * 17,
                    42 + i * 7,
                    9,
                    angle,
                    fade * 0.8,
                    fade * 1.5,
                );
                shape(
                    world,
                    'dust',
                    p.x - Math.cos(angle) * i * 13,
                    p.y - Math.sin(angle) * i * 13,
                    37 + i * 9,
                    22,
                    angle,
                    fade * 0.65,
                );
            }
        } else if (pattern === 'pounce') {
            fx(
                world,
                'slash',
                st.color,
                p.x,
                p.y - pos.z - 18,
                68,
                53,
                angle + 0.6,
                pulse * 0.78,
                pulse * 1.1,
            );
            fx(
                world,
                'spark',
                st.color,
                p.x - Math.cos(angle) * 23,
                p.y - pos.z - Math.sin(angle) * 23 - 18,
                62,
                14,
                angle,
                pulse * 0.62,
                pulse,
            );
        } else {
            fx(world, 'ring', st.color, p.x, p.y - pos.z, 70, 34, 0, pulse * 0.56, pulse * 0.95);
        }
    } else if (a.kind === 'move') {
        shape(world, 'dust', p.x - Math.cos(angle) * 18, p.y + 3, 45, 21, angle, pulse * 0.35);
    }
}
// Keep the twin wheel wakes on the board, including for token skins.
function drawLocomotive(world, a, p, phase, angle) {
    const dx = Math.cos(angle),
        dy = Math.sin(angle);
    const start = proj(a.fromX, a.fromY);
    const rushing = a.kind === 'attack';
    const distance = Math.hypot(p.x - start.x, p.y - start.y);
    const length = Math.min(164, distance);
    const heat = rushing ? 1 : phase;
    for (const side of [-1, 1]) {
        const x = p.x - side * dy * 13,
            y = p.y + side * dx * 10;
        const drift = rushing ? 15 + length * 0.6 : 12 + 29 * phase;
        shape(
            world,
            'smoke',
            x - dx * drift,
            y - dy * drift - heat * 4,
            27 + heat * 25,
            16 + heat * 15,
            angle,
            heat * 0.72,
        );
        fx(world, 'spark', 'flame', x - dx * 21, y - dy * 21, 28, 9, angle, heat, heat);
        if (!rushing) continue;
        const midX = x - (dx * length) / 2,
            midY = y - (dy * length) / 2;
        const tail = { x: x - dx * length, y: y - dy * length };
        world.line(tail, { x, y }, '#a8332c', 7, null, 0.82);
        fx(world, 'spark', 'flame', midX, midY, length, 26, angle, 0.86, 1.2);
        fx(world, 'spark', 'gold', midX, midY, length, 11, angle, 1, 1.6);
    }
}
// Rank is persistent; the burst below is driven only by an actual activation.
export function drawRankAura(world, u, p, scale, timeMs) {
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.004 + u.id);
    const w = (69 + 3 * pulse) * scale;
    fx(world, 'flare', 'gold', p.x, p.y - 6 * scale, w, w * 0.6, 0, 0.28 + 0.06 * pulse, 0.5);
    fx(world, 'ring', 'gold', p.x, p.y - 1, w, w * 0.44, 0, 0.78, 0.75 + pulse * 0.25);
}
function drawProc(world, e, p, t) {
    // A reset may lead to a move or no target. Only link a committed follow-up.
    if (e.augmentId === 'breakthrough') {
        const a = get(e.sourceId)?.act;
        if (
            (a?.kind === 'windup' || a?.kind === 'attack') &&
            a.windupStartMs >= e.timeMs &&
            a.fromX === e.x &&
            a.fromY === e.y
        ) {
            const end = proj(a.toX, a.toY);
            const dx = end.x - p.x,
                dy = end.y - p.y;
            const angle = Math.atan2(dy, dx);
            const alpha = sat(3 * (1 - t));
            world.line(p, end, '#bc681b', 7, null, alpha * 0.85);
            world.line(p, end, '#fff1ce', 3, null, alpha);
            const f = sat(t * 1.8);
            fx(world, 'spark', 'gold', p.x + dx * f, p.y + dy * f, 46, 18, angle, alpha, alpha * 2);
        }
    }
    const color = styleFor(e.sourceType).color;
    const fade = (1 - t) ** 2;
    const d = 1 - (1 - sat(t * 1.5)) ** 3;
    const w = (38 + 50 * d) * unitViewScale(e.y);
    fx(world, 'ring', color, p.x, p.y, w, w * 0.48, 0, fade, 1.5 * fade);
    for (const side of [-1, 1]) {
        const x = p.x + side * w * 0.39;
        fx(world, 'star', color, x, p.y - 24 * d, 11 + 9 * fade, 18 + 12 * fade, 0, fade, 2 * fade);
    }
}
// The long axis is the first, orthogonal step of a committed horse/elephant leg.
export function jumpElbow(from, to) {
    const dx = to.x - from.x,
        dy = to.y - from.y;
    return Math.abs(dx) > Math.abs(dy)
        ? { x: from.x + Math.sign(dx), y: from.y }
        : { x: from.x, y: from.y + Math.sign(dy) };
}

function jumpWake(world, from, to, color, intensity) {
    const bend = jumpElbow(from, to);
    const edge = proj(bend.x, bend.y);
    const tint = color === 'jade' ? '#126846' : '#2777aa';
    world.line(proj(from.x, from.y), edge, tint, 5, null, intensity);
    world.line(edge, proj(to.x, to.y), tint, 5, null, intensity);
    fx(world, 'ring', color, edge.x, edge.y, 24, 17, 0, intensity, 0.65);
}

// Airborne effects are submitted after the rigs so a shell clears its screen visibly.
export function drawContactMotion(world, u, time) {
    const a = u.act;
    if (u.t === 'c' && a?.kind === 'attack') {
        const phase = actionPhase(a, time);
        const from = proj(a.fromX, a.fromY),
            to = proj(a.toX, a.toY);
        from.y -= 23 * unitViewScale(a.fromY);
        to.y -= 12;
        const height = Math.min(
            105,
            52 + 0.12 * Math.hypot(to.x - from.x, to.y - from.y),
            Math.min(from.y, to.y) - 14,
        );
        // Tilt the vertical arc toward the board center so it clears the marked screen on tall phones.
        const tilt = a.fromX === a.toX ? (from.x < CW / 2 ? 0.42 : -0.42) : 0;
        const arc = (t) => {
            const lift = 4 * height * t * (1 - t);
            return {
                x: from.x + (to.x - from.x) * t + tilt * lift,
                y: from.y + (to.y - from.y) * t - lift,
            };
        };
        let point = arc(phase);
        for (let i = 1; i <= 7; i++) {
            const tail = arc(phase * (1 - i / 7));
            world.line(tail, point, '#bc681b', 7, null, (8 - i) / 10);
            world.line(tail, point, '#fff3c4', 3, null, (8 - i) / 7);
            point = tail;
        }
        const ball = arc(phase);
        fx(world, 'flare', 'flame', ball.x, ball.y, 47, 47, 0, 0.95, 1.4);
        fx(world, 'star', 'gold', ball.x, ball.y, 27, 27, phase * Math.PI, 1, 1.5);
        shape(
            world,
            'smoke',
            from.x,
            from.y - phase * 24,
            35 + 30 * phase,
            25 + 18 * phase,
            0,
            0.75 * (1 - phase),
        );
    }
    if (u.t === 'g' && a?.kind === 'counter') {
        const phase = actionPhase(a, time);
        const target = proj(a.toX, a.toY);
        const pulse = Math.sin(Math.PI * phase);
        const sc = unitViewScale(a.toY) * (0.58 + 0.22 * pulse);
        const x = target.x + (target.x < CW / 2 ? 1 : -1) * 27 * sc,
            y = target.y - 23 * sc;
        fx(world, 'flare', 'azure', x, y, 83 * sc, 83 * sc, 0, 0.48 * pulse, pulse);
        world.sprite(world.get('shield' + viewTeam(u.s)), sc, 0, 0, sc, x, y, 0.95 * pulse, 0.2);
    }
}
export function drawAttackMotion(world, u, pos, timeMs) {
    const a = u.act;
    if (!a) return;
    if (Object.hasOwn(BOSS_TYPES, u.t)) {
        drawRaidMotion(world, u, pos, timeMs);
        return;
    }
    const style = styleFor(u.t),
        phase = actionPhase(a, timeMs);
    const p = proj(pos.x, pos.y),
        angle = poseAngle(a),
        swing = Math.sin(phase * Math.PI);
    if (a.kind === 'summon') {
        fx(
            world,
            'ring',
            'jade',
            p.x,
            p.y + 3,
            27 + 16 * swing,
            14 + 9 * swing,
            0,
            0.82 * swing,
            0.8 * swing,
        );
        fx(world, 'star', 'gold', p.x, p.y - pos.z - 6, 17, 17, phase * Math.PI, swing, 1.15);
        return;
    }
    if ((u.t === 'h' || u.t === 'e') && (a.kind === 'attack' || a.kind === 'windup')) {
        const from = { x: a.fromX, y: a.fromY },
            to = { x: a.toX, y: a.toY };
        const strength = a.kind === 'windup' ? 0.7 * phase : 0.7 * (1 - phase ** 2);
        jumpWake(world, from, a.via ?? to, style.color, strength);
        if (a.via) jumpWake(world, a.via, to, style.color, strength);
    }
    if (a.via && (a.kind === 'attack' || a.kind === 'return')) {
        const via = proj(a.via.x, a.via.y);
        const step = sat(1 - 3 * Math.abs(phase - 0.5));
        fx(
            world,
            'ring',
            'azure',
            via.x,
            via.y,
            45 + 30 * step,
            20 + 14 * step,
            0,
            step,
            1.25 * step,
        );
        fx(world, 'star', 'azure', via.x, via.y - 31, 25 * step, 36 * step, 0, step, 1.7 * step);
        const leg = phase < 0.5 ? via : proj(a.toX, a.toY);
        const heading = Math.atan2(leg.y - p.y, leg.x - p.x);
        fx(
            world,
            'spark',
            'azure',
            p.x - 17 * Math.cos(heading),
            p.y - pos.z - 12 - 17 * Math.sin(heading),
            50,
            10,
            heading,
            0.85 * swing,
            1.2 * swing,
        );
        return;
    }
    if (a.quake && (a.kind === 'windup' || a.kind === 'attack')) {
        const aim = proj(a.toX, a.toY);
        const focus = a.kind === 'windup' ? 0.4 * phase : 0.4 + 0.6 * phase;
        fx(
            world,
            'ring',
            'gold',
            aim.x,
            aim.y,
            90 - 42 * focus,
            44 - 21 * focus,
            0,
            0.7 * focus,
            focus,
        );
        shape(world, 'dust', p.x, p.y + 4, 52 + 18 * focus, 19, 0, 0.6 * focus);
        return;
    }
    if (a.locomotive && (a.kind === 'windup' || a.kind === 'attack')) {
        drawLocomotive(world, a, p, phase, angle);
        return;
    }
    if (a.kind === 'attack') {
        if (u.t === 'c') return;
        const origin = proj(a.fromX, a.fromY);
        if (u.t === 'r') {
            const length = Math.min(150, Math.hypot(p.x - origin.x, p.y - origin.y));
            const dx = Math.cos(angle),
                dy = Math.sin(angle);
            const x = p.x - (dx * length) / 2,
                y = p.y - (dy * length) / 2 - 12;
            fx(world, 'spark', 'gold', x, y, length, 24, angle, 0.95, 1.2);
            for (const side of [-1, 1])
                fx(
                    world,
                    'spark',
                    'gold',
                    x - side * dy * 13,
                    y + side * dx * 13,
                    length,
                    6,
                    angle,
                    0.8,
                    1,
                );
            return;
        }
        if (u.t === 'p') {
            fx(
                world,
                'spark',
                'gold',
                p.x - 13 * Math.cos(angle),
                p.y - 15 - 13 * Math.sin(angle),
                57,
                18,
                angle,
                swing,
                1,
            );
            return;
        }
    }
    const attacking = a.kind === 'attack' || a.kind.startsWith('counter');
    const move = a.kind === 'move' || a.kind === 'return';
    if (attacking) {
        const dx = Math.cos(angle),
            dy = Math.sin(angle),
            strength = style.power * swing;
        // A short directional trail anchored to the moving body, not a fake projectile.
        fx(
            world,
            'spark',
            style.color,
            p.x - dx * 11,
            p.y - 13 - dy * 10,
            36 + strength * 23,
            9 + strength * 5,
            angle,
            0.5 * swing,
            0.45 * swing,
        );
        if (style.kind === 'thrust' || style.kind === 'slash')
            fx(
                world,
                'slash',
                style.color,
                p.x + dx * 8,
                p.y - 21 + dy * 7,
                43,
                40,
                angle + 0.65,
                0.5 * swing,
                0.65 * swing,
            );
        if (style.kind === 'charge' || style.kind === 'shock' || style.kind === 'burst') {
            shape(
                world,
                'dust',
                p.x - dx * 15,
                p.y + 4 - dy * 5,
                34 + strength * 20,
                17 + strength * 5,
                angle,
                0.35 * swing,
            );
        }
    } else if (a.kind === 'shove') {
        const distance = Math.hypot(pos.x - a.fromX, pos.y - a.fromY);
        shape(world, 'dust', p.x, p.y + 3, 44, 16, 0, 0.4 * swing * sat(distance * 2));
    } else if (
        move &&
        (style.kind === 'charge' || style.kind === 'shock' || style.kind === 'burst')
    ) {
        const f = Math.sin(phase * Math.PI * 2) ** 2;
        shape(world, 'dust', p.x - Math.cos(angle) * 12, p.y + 2, 30 + f * 15, 15, angle, 0.24 * f);
    }
}
// All shells use the model's immutable target and deadline, including misses.
export function drawFragments(world, fragments, time, arena) {
    for (const shot of fragments) {
        if (arena !== null && shot.side !== arena) continue;
        const t = sat((time - shot.startMs) / (shot.endMs - shot.startMs));
        const from = proj(shot.fromX, shot.fromY),
            to = proj(shot.x, shot.y);
        const height = Math.min(74, Math.min(from.y, to.y) - 12);
        const dx = to.x - from.x,
            dy = to.y - from.y;
        const x = from.x + t * dx,
            y = from.y + t * dy - 4 * height * t * (1 - t);
        const direction = Math.atan2(dy - 4 * height * (1 - 2 * t), dx);
        fx(
            world,
            'spark',
            'flame',
            x - Math.cos(direction) * 12,
            y - Math.sin(direction) * 12,
            36,
            11,
            direction,
            0.98,
            1.6,
        );
        fx(world, 'flare', 'flame', x, y, 23, 23, 0, 1, 1.35);
        fx(world, 'star', 'gold', x, y, 13, 13, t * Math.PI, 1, 1.9);
    }
}
function impactStyle(e) {
    if (e.kind === 'counter') return { color: 'azure', kind: 'slash', power: 1.24, sparks: 10 };
    if (e.critical) return { color: 'flame', kind: 'charge', power: 1.5, sparks: 12 };
    return styleFor(e.sourceType) ?? STYLES.p;
}
export function collectImpactLights(world, events, timeMs) {
    for (const e of events) {
        if (e.kind === 'raidGold') {
            const p = proj(e.x, e.y);
            const fall = (1 - sat((timeMs - e.timeMs) / 300)) ** 2;
            world.pointLight(p.x, p.y - 25, 48, 105, RGB.gold, 1.45 * fall);
            continue;
        }
        if (e.kind === 'raidImpact') {
            const st = styleFor(e.sourceType);
            const p = e.shot
                ? proj(...e.shot.aim)
                : e.waves
                  ? proj(...e.cells[Math.floor(e.cells.length / 2)])
                  : proj(e.x, e.y);
            const fall = (1 - sat((timeMs - e.timeMs) / 380)) ** 2;
            world.pointLight(p.x, p.y - 12, 40, 142, RGB[st.color], 2.1 * fall);
            continue;
        }
        if (e.kind !== 'hit' && e.kind !== 'counter' && e.kind !== 'death') continue;
        const age = Math.max(0, timeMs - e.timeMs);
        if (age >= 230) continue;
        const st = impactStyle(e),
            p = proj(e.x, e.y),
            fall = (1 - age / 230) ** 2;
        const power = e.kind === 'death' ? 1.35 : st.power;
        world.pointLight(
            p.x,
            p.y - 15,
            32,
            68 * power,
            RGB[st.color],
            (0.65 + power * 0.73) * fall,
        );
    }
}
function drawQuake(world, e, p, t, ground) {
    const wave = 1 - (1 - sat(t * 1.7)) ** 3;
    const fade = (1 - t) ** 2;
    if (ground) {
        shape(world, 'raid-crack', p.x, p.y, 144, 96, 0, 1 - t);
        for (const [x, y] of e.cells) {
            const q = proj(x, y);
            shape(world, 'raid-crack', q.x, q.y, 58, 40, Math.atan2(q.y - p.y, q.x - p.x), 1 - t);
            shape(
                world,
                'dust',
                p.x + (q.x - p.x) * wave,
                p.y + (q.y - p.y) * wave,
                50,
                28,
                0,
                fade,
            );
        }
    }
    const radius = 36 + wave * (e.sourceStar === 3 ? 210 : 157);
    fx(world, 'ring', 'gold', p.x, p.y, radius, 0.69 * radius, 0, fade, fade * 1.6);
    if (!ground) fx(world, 'star', 'gold', p.x, p.y - 5, 74, 39, 0, 1 - sat(t * 5), 2.4);
}
function bolt(world, start, end, seed, segments, alpha) {
    let prev = start;
    for (let i = 1; i <= segments; i++) {
        const t = i / segments;
        const jitter = (random(seed, i) - 0.5) * 28 * Math.sin(t * Math.PI);
        const point = {
            x: start.x + (end.x - start.x) * t + jitter,
            y:
                start.y +
                (end.y - start.y) * t +
                (random(seed + 1, i) - 0.5) * 14 * Math.sin(t * Math.PI),
        };
        const dx = point.x - prev.x,
            dy = point.y - prev.y;
        fx(
            world,
            'spark',
            'azure',
            (prev.x + point.x) / 2,
            (prev.y + point.y) / 2,
            Math.hypot(dx, dy) * 2,
            14,
            Math.atan2(dy, dx),
            alpha,
            1.8 * alpha,
        );
        world.line(prev, point, '#f1f8f1', 2.6, null, alpha);
        prev = point;
    }
}
// The ground rings stay on the committed intersections even after the attacker moves.
// Inward sparks signal time remaining without drawing the strike before impact.
export function drawJudgmentWarning(world, pending, timeMs) {
    for (const e of pending) {
        const t = sat((timeMs - e.startMs) / (e.endMs - e.startMs));
        const glow = 0.6 + 0.4 * t;
        for (const [x, y] of e.cells) {
            const p = proj(x, y);
            const sc = unitViewScale(y);
            fx(world, 'ring', 'azure', p.x, p.y, 58 * sc, 35 * sc, 0, glow, glow);
            for (let i = 0; i < 4; i++) {
                const a = ((i + 0.5) * Math.PI) / 2;
                const r = (32 - 18 * t) * sc;
                fx(
                    world,
                    'spark',
                    'azure',
                    p.x + Math.cos(a) * r,
                    p.y + Math.sin(a) * r * 0.7,
                    (13 + 6 * t) * sc,
                    7 * sc,
                    a + Math.PI,
                    glow,
                    glow * 1.4,
                );
            }
        }
    }
}
function drawJudgment(world, e, p, age, ground) {
    const alpha = 1 - sat(age / 340);
    if (!alpha) return;
    if (ground) {
        for (const [x, y] of e.cells) {
            const q = proj(x, y);
            fx(world, 'ring', 'azure', q.x, q.y, 56, 28, 0, alpha, alpha);
        }
        return;
    }
    const seed = (e.timeMs + e.sourceId * 65537) >>> 0;
    const tip = { x: p.x, y: p.y - 10 };
    const fork = { x: p.x + 9, y: Math.max(0, p.y - 70) };
    bolt(world, { x: p.x - 12, y: Math.max(0, p.y - 210) }, fork, seed, 7, alpha);
    bolt(world, fork, tip, seed + 3, 4, alpha);
    for (const [x, y] of e.cells) {
        if (x === e.x && y === e.y) continue;
        bolt(world, fork, proj(x, y), seed + 11 * x + y, 5, alpha * 0.8);
    }
    fx(world, 'star', 'azure', tip.x, tip.y, 56, 74, 0, alpha, 2 * alpha);
}
function drawRaidImpact(world, e, age, layer) {
    const pattern = e.pattern;
    const st = styleFor(e.sourceType);
    const p = proj(e.x, e.y);
    const from = proj(e.fromX, e.fromY);
    const compact = pattern !== 'sweep' && !!BOSS_TYPES[e.sourceType]?.tactics;
    const f = sat(age / 650);
    const wave = 1 - (1 - sat(age / 480)) ** 2;
    const flash = (1 - sat(age / 120)) ** 2;
    const fade = (1 - f) ** 1.6;
    const angle = Math.atan2(p.y - from.y, p.x - from.x);
    if (layer === 'ground') {
        // The burst follows the committed cells even when there is no victim.
        for (const [x, y] of e.cells) {
            const q = proj(x, y);
            fx(world, 'flare', st.color, q.x, q.y, 48, 32, 0, 0.65 * flash, 1.3 * flash);
            const ripple = sat(age / 290);
            fx(
                world,
                'ring',
                'flame',
                q.x,
                q.y,
                18 + 56 * ripple,
                15 + 40 * ripple,
                0,
                1 - ripple,
                1.5 * (1 - ripple),
            );
            shape(world, 'raid-crack', q.x, q.y, 53, 34, (x + y) * 0.7, fade * 0.38);
        }
        if (compact || pattern === 'sweep') return;
        const radius = pattern === 'slam' ? 155 : pattern === 'pounce' ? 115 : 94;
        fx(
            world,
            'ring',
            st.color,
            p.x,
            p.y,
            35 + radius * wave,
            15 + radius * 0.47 * wave,
            0,
            fade * 0.85,
            fade * 1.5,
        );
        fx(
            world,
            'ring',
            st.color,
            p.x,
            p.y,
            25 + radius * 0.65 * wave,
            12 + radius * 0.31 * wave,
            0,
            fade * 0.6,
            fade,
        );
        for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            const distance = 12 + 42 * wave;
            shape(
                world,
                'dust',
                p.x + Math.cos(a) * distance,
                p.y + Math.sin(a) * distance * 0.5,
                37 + 25 * wave,
                23 + 10 * wave,
                a,
                fade * 0.48,
            );
        }
    } else {
        if (compact) {
            // A travelling line or a ring hits its cells, not the caster's feet.
            const pop = 1 - sat(age / 200);
            if (pop > 0) {
                for (const [x, y] of e.cells) {
                    const q = proj(x, y);
                    fx(world, 'star', 'gold', q.x, q.y - 12 * (1 - pop), 25, 32, 0, pop, 1.5 * pop);
                }
            }
            return;
        }
        if (pattern === 'sweep') {
            const fall = 1 - sat(age / 260);
            if (fall > 0) sweepArc(world, e, st.color, 1.1 + 0.2 * wave, 22 * fall, fall);
            return;
        }
        if (pattern === 'pounce') {
            for (let i = -1; i <= 1; i++)
                fx(
                    world,
                    'slash',
                    st.color,
                    p.x + i * 15,
                    p.y - 18,
                    62 + 18 * wave,
                    51,
                    angle + 0.9 + i * 0.27,
                    fade * 0.76,
                    flash * 1.2,
                );
        }
        const seed = (e.sourceId * 65537 + e.timeMs) >>> 0;
        for (let i = 0; i < 16; i++) {
            const a = random(seed, i) * Math.PI * 2;
            const distance = (22 + random(seed, i + 32) * 55) * wave;
            const lift = Math.sin(Math.PI * sat(age / 540)) * (12 + 25 * random(seed, i + 64));
            fx(
                world,
                'spark',
                st.color,
                p.x + Math.cos(a) * distance,
                p.y + Math.sin(a) * distance * 0.6 - lift,
                13 * (1 - f * 0.6),
                4,
                a,
                fade * 0.9,
                fade * 1.4,
            );
        }
        fx(world, 'star', st.color, p.x, p.y - 12, 35, 28, angle, flash * 0.88, flash * 2.3);
    }
}
function drawRaidGold(world, e, age, layer) {
    const p = proj(e.x, e.y);
    const t = sat(age / e.lifeMs);
    const burst = (1 - sat(age / 180)) ** 2;
    const wave = 1 - (1 - sat(age / 420)) ** 2;
    const fade = 1 - sat((t - 0.48) / 0.52);
    const count = Math.min(11, 4 + e.amount * 2);
    if (layer === 'ground') {
        fx(world, 'flare', 'gold', p.x, p.y, 75, 39, 0, burst * 0.62, burst * 1.6);
        fx(
            world,
            'ring',
            'gold',
            p.x,
            p.y,
            28 + 88 * wave,
            13 + 37 * wave,
            0,
            0.75 * (1 - wave),
            1.1 * (1 - wave),
        );
        return;
    }
    // A compact fountain of embossed coins; a screen-space receipt carries the
    // same grant to the wallet even when the final hit immediately ends a raid.
    const seed = (e.sourceId * 65537 + e.timeMs) >>> 0;
    for (let i = 0; i < count; i++) {
        const f = sat((age - i * 13) / 760);
        const angle = random(seed, i) * Math.PI * 2;
        const spread = 14 + random(seed, i + 16) * 26;
        const lift = Math.sin(Math.PI * f) * 30 + 24 * f;
        const x = p.x + Math.cos(angle) * spread * Math.sin(Math.PI * f * 0.83);
        const y = p.y - 36 + Math.sin(angle) * spread * f * 0.38 - lift;
        const spin = 0.28 + 0.72 * Math.abs(Math.cos(f * Math.PI * 4 + i * 0.8));
        const size = 15 + random(seed, i + 32) * 5;
        shape(world, 'gold-coin', x, y, size * spin, size, angle * 0.12, fade, 0.18 + burst * 0.65);
        if (i % 2 === 0)
            fx(world, 'star', 'gold', x + 5, y - 5, 7, 7, 0, fade * spin * 0.8, fade * 0.9);
    }
    fx(world, 'star', 'gold', p.x, p.y - 35, 32, 32, 0, burst * 0.8, burst * 2);
}
// Ground light, rings and dust are painted behind the depth-sorted characters.
// Airborne sparks and small directional highlights are placed around the silhouette.
export function drawImpactEffects(world, events, timeMs, layer) {
    for (const e of events) {
        const age = Math.max(0, timeMs - e.timeMs),
            t = sat(age / e.lifeMs),
            p = proj(e.x, e.y);
        if (t >= 1) continue;
        if (e.kind === 'augmentProc') {
            if (layer === 'ground') drawProc(world, e, p, t);
            continue;
        }
        if (e.kind === 'raidGold') {
            drawRaidGold(world, e, age, layer);
            continue;
        }
        if (e.kind === 'raidImpact') {
            drawRaidImpact(world, e, age, layer);
            continue;
        }
        if (e.kind === 'quake') {
            drawQuake(world, e, p, t, layer === 'ground');
            continue;
        }
        if (e.kind === 'judgment') {
            drawJudgment(world, e, p, age, layer === 'ground');
            continue;
        }
        if (e.kind === 'fragment') {
            const f = sat(age / 300);
            if (layer === 'ground')
                shape(world, 'dust', p.x, p.y, 29 + 20 * f, 16 + 8 * f, 0, 1 - f);
            else {
                fx(
                    world,
                    'ring',
                    'flame',
                    p.x,
                    p.y,
                    22 + 57 * f,
                    13 + 35 * f,
                    0,
                    (1 - f) ** 2,
                    1.6 * (1 - f),
                );
                fx(world, 'star', 'gold', p.x, p.y - 6, 35, 39, 0, 1 - sat(f * 2), 1.8);
            }
            continue;
        }
        if (e.kind === 'land') {
            if (layer === 'ground') {
                const sc = unitViewScale(e.y);
                for (const sign of [-1, 1]) {
                    shape(
                        world,
                        'dust',
                        p.x + sign * (13 + t * 16) * sc,
                        p.y + (2 - 4 * t) * sc,
                        (18 + 15 * t) * sc,
                        13 * sc,
                        -0.2 * sign,
                        0.6 * (1 - t) ** 2,
                    );
                }
            }
            continue;
        }
        const seed =
            ((e.sourceId ?? e.art?.id ?? 1) * 65537 + e.x * 97 + e.y * 181 + e.timeMs) >>> 0;
        const ground = layer === 'ground';
        if (e.kind === 'miss') {
            if (ground)
                shape(world, 'dust', p.x, p.y + 2, 30 + t * 28, 16 + t * 8, 0, 0.4 * (1 - t) ** 2);
            continue;
        }
        const st = impactStyle(e),
            color = st.color;
        const power = st.power * (1 + 0.11 * ((e.sourceStar ?? 1) - 1));
        const from = proj(e.fromX ?? e.x, e.fromY ?? e.y);
        const angle = Math.atan2(p.y - from.y, p.x - from.x);
        if (e.kind === 'death') {
            const f = sat(age / 550);
            if (ground) {
                shape(
                    world,
                    'soul',
                    p.x,
                    p.y - 15 - f * 25,
                    38 + f * 25,
                    40 + f * 16,
                    0,
                    0.5 * (1 - f),
                );
                fx(
                    world,
                    'ring',
                    color,
                    p.x,
                    p.y + 1,
                    29 + f * 76,
                    13 + f * 32,
                    0,
                    0.72 * (1 - f),
                    0.8 * (1 - f),
                );
            } else {
                for (let i = 0; i < 8; i++) {
                    const a = random(seed, i) * Math.PI * 2,
                        dist = 15 + f * (17 + random(seed, i + 10) * 17);
                    fx(
                        world,
                        'star',
                        color,
                        p.x + Math.cos(a) * dist,
                        p.y - 16 - f * 32 + Math.sin(a) * dist * 0.5,
                        8 * (1 - f) + 2,
                        9 * (1 - f) + 2,
                        a,
                        0.9 * (1 - f),
                        0.85 * (1 - f),
                    );
                }
            }
            continue;
        }
        if (e.kind !== 'hit' && e.kind !== 'counter') continue;
        const heavy = e.critical || e.kind === 'counter';
        const flash = 1 - sat(age / (heavy ? 200 : 140));
        const wave = sat(age / (st.kind === 'burst' ? 420 : 300));
        const x = p.x,
            y = p.y - 17;
        if (ground) {
            // Behind the target, the warm pool and expanding shock ring remain readable
            // even when several impacts share the same tick.
            fx(
                world,
                'flare',
                color,
                p.x,
                p.y + 1,
                40 * power,
                19 * power,
                0,
                0.57 * flash,
                1.7 * flash,
            );
            if (
                st.kind === 'shock' ||
                st.kind === 'burst' ||
                st.kind === 'charge' ||
                e.kind === 'counter'
            ) {
                fx(
                    world,
                    'ring',
                    color,
                    p.x,
                    p.y + 1,
                    (27 + wave * 74) * power,
                    (12 + wave * 32) * power,
                    0,
                    0.78 * (1 - wave),
                    0.7 * (1 - wave),
                );
                if (st.kind === 'burst' || st.kind === 'shock')
                    fx(
                        world,
                        'ring',
                        color,
                        p.x,
                        p.y + 1,
                        (20 + wave * 49) * power,
                        (8 + wave * 20) * power,
                        0,
                        0.6 * (1 - wave),
                        0.4 * (1 - wave),
                    );
            }
            if (e.sourceType === 'e' && e.kind === 'hit') {
                const fall = (1 - wave) ** 2;
                for (const sign of [-1, 1]) {
                    shape(
                        world,
                        'dust',
                        p.x + sign * (22 + 32 * wave),
                        p.y - 8 * wave,
                        40 + 23 * wave,
                        25,
                        -sign * 0.3,
                        0.8 * fall,
                    );
                }
                fx(
                    world,
                    'ring',
                    'jade',
                    p.x,
                    p.y,
                    64 + 94 * wave,
                    24 + 51 * wave,
                    0,
                    fall,
                    1.5 * fall,
                );
            }
            if (st.kind === 'burst') {
                const f = sat(age / 520);
                for (let i = 0; i < 5; i++) {
                    const a = random(seed, i + 40) * Math.PI * 2;
                    shape(
                        world,
                        'smoke',
                        x + Math.cos(a) * (13 + f * 24),
                        y - 4 - f * 18 + Math.sin(a) * f * 15,
                        24 + f * 28,
                        22 + f * 24,
                        a,
                        0.55 * (1 - f),
                    );
                }
            } else if (st.kind === 'shock' || st.kind === 'charge') {
                shape(
                    world,
                    'dust',
                    p.x,
                    p.y + 3,
                    35 + wave * 40,
                    16 + wave * 15,
                    0,
                    0.46 * (1 - wave),
                );
            }
            continue;
        }
        // A compact spark at the contacted edge, rather than a white disc over the face.
        const dx = Math.cos(angle),
            dy = Math.sin(angle);
        const cx = x - dx * 16,
            cy = y - dy * 10;
        if (heavy) {
            fx(world, 'flare', color, cx, cy, 48, 40, 0, 0.65 * flash, 1.5 * flash);
            fx(world, 'star', color, cx, cy, 56, 48, angle + Math.PI / 4, flash, 2 * flash);
        }
        fx(world, 'star', color, cx, cy, 23 * power, 23 * power, angle, flash, 2.0 * flash);
        if (e.sourceType === 'p' && e.kind === 'hit') {
            fx(world, 'spark', 'gold', cx, cy, 69, 12, angle, 1 - sat(age / 190), 1.35);
        } else if (st.kind === 'slash' || e.kind === 'counter') {
            fx(
                world,
                'slash',
                color,
                cx - dx * 5,
                cy - dy * 5,
                52 * power,
                34 * power,
                angle + 0.7,
                0.78 * (1 - sat(age / 240)),
                1.15 * flash,
            );
        }
        if (st.kind === 'burst') {
            fx(world, 'flare', color, cx, cy, 24 * power, 22 * power, 0, 0.62 * flash, 2.1 * flash);
        }
        // Use the actual incoming vector. Each secondary contact has its own origin.
        const crash = (e.locomotive || e.chain) && (p.x !== from.x || p.y !== from.y);
        const f = sat(age / 460);
        for (let i = 0; i < st.sparks; i++) {
            const a = crash ? angle + (random(seed, i) - 0.5) * 2.4 : random(seed, i) * Math.PI * 2,
                speed = 20 + random(seed, i + 32) * 34;
            const dist = 17 + (1 - (1 - f) ** 2) * speed * power;
            const xx = cx + Math.cos(a) * dist,
                yy = cy + Math.sin(a) * dist * 0.72 + f * f * 13;
            if (crash && i % 3 === 0) {
                // Fan out past the silhouette even on a short, adjacent capture.
                const size = (20 + random(seed, i + 64) * 8) * (1 - f * 0.5);
                const spread = angle + (i / (st.sparks - 1) - 0.5) * Math.PI;
                const radius = 30 + f * speed * 1.5;
                shape(
                    world,
                    'chip',
                    x + Math.cos(spread) * radius,
                    y + Math.sin(spread) * radius - Math.sin(f * Math.PI) * 16,
                    size,
                    size * 0.8,
                    a + 6 * f,
                    1 - f * f,
                    0.15 * (1 - f),
                );
                continue;
            }
            fx(
                world,
                'spark',
                crash && i % 2 ? 'flame' : color,
                xx,
                yy,
                (crash ? 2 : 1) * (9 + random(seed, i + 64) * 13) * (1 - f * 0.7),
                3.0 * (1 - f * 0.5),
                a,
                0.86 * (1 - f),
                1.3 * (1 - f),
            );
        }
    }
}
