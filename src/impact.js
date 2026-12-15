import { TIME, TYPES, W, H, at, key, palace, clamp } from './game.js';

// J/m gives initial speed in cells/s. Gravity and timing use board units,
// independent of camera scale. Store fractional endpoints to 1/1000 cell.
const GRAVITY = 24;
const LIFT_THRESHOLD = 3;
const COMMITTED_THRESHOLD = 2 * LIFT_THRESHOLD;
const DIRECT_RADIUS = 0.32;
const TRANSFER = 0.7;
const BRACE_MS = 100;
const STEP_IN_MS = 200;
const roundCell = (value) => Math.round(value * 1000) / 1000;
const tickAt = (ms) => TIME.tickToMs(TIME.ceilTicks(Math.round(ms)));

export function strikeImpulse(spec, attack, target) {
    const forward = spec.direction === 'forward';
    const dx = forward ? attack.dx : target.x - attack.toX;
    const dy = forward ? attack.dy : target.y - attack.toY;
    const length = Math.hypot(dx, dy) || 1;
    return { x: (spec.push * dx) / length, y: (spec.push * dy) / length, z: spec.lift };
}

// Keep the nearest reachable intersection reserved. A full pocket always
// has its own origin. Resolve ties in the player's board orientation.
function nearest(u, x, y, board) {
    const home = TYPES[u.t].palaceBound;
    let best = null,
        score = Infinity;
    for (let row = 0; row < H; row++) {
        for (let col = 0; col < W; col++) {
            const cx = u.s ? W - 1 - col : col,
                cy = u.s ? H - 1 - row : row;
            if (home && !palace(cx, cy, u.s)) continue;
            const other = at(board, cx, cy);
            if (other && other !== u) continue;
            const cost = (cx - x) ** 2 + (cy - y) ** 2;
            if (cost < score) {
                best = { x: cx, y: cy };
                score = cost;
            }
        }
    }
    return best;
}

function reserve(u, cell, board) {
    board[key(u.x, u.y)] = null;
    u.x = cell.x;
    u.y = cell.y;
    board[key(u.x, u.y)] = u;
}

export function applyImpulse(u, j, board, now) {
    const prior = u.act;
    if (
        u.raidFor != null ||
        u.dead ||
        u.x === null ||
        prior?.kind === 'airborne' ||
        prior?.kind === 'recover'
    )
        return;
    const { mass, palaceBound } = TYPES[u.t];
    const committed = prior?.kind === 'windup' || prior?.kind === 'attack';
    const speed = Math.hypot(j.x, j.y, j.z) / mass;
    if (j.z <= 0 || speed < (committed ? COMMITTED_THRESHOLD : LIFT_THRESHOLD)) return;
    const up = j.z / mass;
    const seconds = (2 * up) / GRAVITY;
    const rawX = roundCell(u.x + (j.x / mass) * seconds),
        rawY = roundCell(u.y + (j.y / mass) * seconds);
    const x = clamp(rawX, 0, W - 1),
        y = clamp(rawY, 0, H - 1);
    // The palace is a hard boundary. Only intersections along the impulse
    // can receive a palace defender, otherwise it goes straight up.
    let toX = x,
        toY = y;
    if (palaceBound) {
        const steps = Math.ceil(Math.max(Math.abs(x - u.x), Math.abs(y - u.y)));
        toX = u.x;
        toY = u.y;
        for (let i = 1; i <= steps; i++) {
            const px = u.x + Math.round(((x - u.x) * i) / steps);
            const py = u.y + Math.round(((y - u.y) * i) / steps);
            if (!palace(px, py, u.s) || at(board, px, py)) break;
            toX = px;
            toY = py;
        }
        if (
            palace(x, y, u.s) &&
            Math.round(x) === toX &&
            Math.round(y) === toY &&
            (toX !== u.x || toY !== u.y)
        ) {
            toX = x;
            toY = y;
        }
    }
    const cell = nearest(u, toX, toY, board);
    const durationMs = Math.max(1, Math.round(seconds * 1000));
    u.act = {
        kind: 'airborne',
        startMs: now,
        endMs: tickAt(now + durationMs),
        fromX: u.x,
        fromY: u.y,
        toX,
        toY,
        peakHeight: roundCell((up * up) / (2 * GRAVITY)),
        impulse: { x: roundCell(j.x), y: roundCell(j.y), z: roundCell(j.z) },
        interrupted: prior,
    };
    u.prev = { x: u.x, y: u.y };
    reserve(u, cell, board);
}

// Contact happens on descent, never while passing over a piece. Only a
// centred landing transfers momentum. No secondary damage or cooldown spend.
export function land(u, board, now) {
    const a = u.act,
        x = a.toX,
        y = a.toY;
    const cx = Math.round(x),
        cy = Math.round(y);
    const other = at(board, cx, cy);
    if (other && other !== u && Math.hypot(cx - x, cy - y) <= DIRECT_RADIUS) {
        const j = a.impulse;
        applyImpulse(
            other,
            { x: j.x * TRANSFER, y: j.y * TRANSFER, z: j.z * TRANSFER },
            board,
            now,
        );
    }
    const cell = nearest(u, x, y, board);
    reserve(u, cell, board);
    const walkStartMs = tickAt(now + BRACE_MS);
    u.act = {
        kind: 'recover',
        fromX: x,
        fromY: y,
        toX: u.x,
        toY: u.y,
        startMs: now,
        walkStartMs,
        endMs: tickAt(walkStartMs + STEP_IN_MS),
    };
}

// Distances and heights are in board cells. Sample from absolute simulation
// time so replay, a skipped frame and the rendered arc all reach the same cell.
export function sampleFlight(a, timeMs) {
    const p = Math.min(1, Math.max(0, (timeMs - a.startMs) / (a.endMs - a.startMs)));
    return {
        x: a.fromX + (a.toX - a.fromX) * p,
        y: a.fromY + (a.toY - a.fromY) * p,
        z: 4 * a.peakHeight * p * (1 - p),
    };
}
