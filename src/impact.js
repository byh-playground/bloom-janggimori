import { pending } from './strike.js';
import { TIME, TYPES, W, H, at, key, palace, clamp, moveReserved } from './game.js';
import { ObstacleField, SurfaceMotion } from '../vendor/geometry.js';
import {
    ACTIVE,
    DYNAMIC,
    PAIRS,
    SEPARATE,
    SOLID,
    VERTICAL,
    ContactEvent,
    ContactSolver,
} from '../vendor/contact-solver.js';

// One intersection is one physics unit. Z is ballistic, GameKit integrates XY.
const FP = 1000;
const RADIUS = 0.32;
const PAD = Math.round(FP * RADIUS);
const GRAVITY = 24;
const LIFT_THRESHOLD = 3;
const COMMITTED_THRESHOLD = 2 * LIFT_THRESHOLD;
const GROUND_DECEL = 4;
const BRACE_MS = 100;
const STEP_IN_MS = 200;
const SUBSTEP_MS = 25;
const tickAt = (ms) => TIME.tickToMs(TIME.ceilTicks(Math.ceil(ms - 1e-6)));
const surface = new SurfaceMotion(
    new ObstacleField({
        width: W - 1 + 2 * RADIUS,
        height: H - 1 + 2 * RADIUS,
        fixedPoint: FP,
        cell: 1,
        polygons: [],
        circles: [],
    }),
);
const solver = new ContactSolver({
    surface,
    fixedPoint: FP,
    remainderScale: 10000,
    cellSize: 1,
    pairBudget: 64,
    maxZeroTimeRepeats: 8,
    restitution: 0.5,
});
solver.setRelations(1, Uint8Array.of(SOLID));
const contact = new ContactEvent();

export function strikeImpulse(spec, attack, target) {
    const forward = spec.direction === 'forward';
    const dx = forward ? attack.dx : target.x - attack.toX;
    const dy = forward ? attack.dy : target.y - attack.toY;
    const length = Math.hypot(dx, dy) || 1;
    return { x: (spec.push * dx) / length, y: (spec.push * dy) / length, z: spec.lift };
}

// Keep the nearest reachable intersection reserved. A full pocket always
// has its own origin. Resolve ties in the player's board orientation.
function nearest(u, x, y, board, vacate = false) {
    const home = TYPES[u.t].palaceBound;
    let best = null,
        score = Infinity;
    for (let row = 0; row < H; row++) {
        for (let col = 0; col < W; col++) {
            const cx = u.s ? W - 1 - col : col,
                cy = u.s ? H - 1 - row : row;
            if (home && !palace(cx, cy, u.s)) continue;
            const other = at(board, cx, cy);
            if ((other && (vacate || other !== u)) || moveReserved(board, cx, cy)) continue;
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

const inMotion = (u) => u.act?.kind === 'airborne' || u.act?.kind === 'shove';
const committed = (u) =>
    pending(u.act, 'direct') || u.act?.kind === 'windup' || u.act?.kind === 'attack';

function beginMotion(u, now, vx, vy, vz) {
    const flightMs = ((2 * vz) / GRAVITY) * 1000;
    const slideMs = (Math.hypot(vx, vy) / GROUND_DECEL) * 1000;
    const a = {
        kind: vz > 0 ? 'airborne' : 'shove',
        startMs: now,
        endMs: tickAt(now + Math.max(1, vz > 0 ? flightMs : slideMs)),
        fromX: u.x,
        fromY: u.y,
        toX: u.x,
        toY: u.y,
        peakHeight: (vz * vz) / (2 * GRAVITY),
        motion: { vx: Math.round(vx * FP), vy: Math.round(vy * FP), rx: 0, ry: 0 },
        interrupted: u.act,
        path: [],
        pathStartMs: now,
    };
    u.prev = { x: u.x, y: u.y };
    u.act = a;
    return a;
}

// Small splash impulses cannot cancel ongoing actions.
export function nudge(u, dx, dy, now) {
    if (u.act || u.dead || u.x === null) return;
    const scale = 1 / (TYPES[u.t].mass * (Math.hypot(dx, dy) || 1));
    beginMotion(u, now, dx * scale, dy * scale, 0);
}
export function applyImpulse(u, j, now) {
    if (u.dead || u.x === null || inMotion(u) || u.act?.kind === 'recover') return;
    const { mass } = TYPES[u.t];
    if (Math.hypot(j.x, j.y, j.z) / mass < (committed(u) ? COMMITTED_THRESHOLD : LIFT_THRESHOLD))
        return;
    return beginMotion(u, now, j.x / mass, j.y / mass, j.z / mass);
}

// Reserve a free square while the displaced body travels from its old point.
export function ramDestination(attacker, target, board) {
    const dx = Math.sign(target.x - attacker.x);
    const dy = Math.sign(target.y - attacker.y);
    return nearest(target, target.x + dx, target.y + dy, board, true);
}
export function ram(attacker, target, board, now, force) {
    const free = ramDestination(attacker, target, board);
    if (!free) return false;
    const impulse = strikeImpulse(
        force,
        { dx: target.x - attacker.x, dy: target.y - attacker.y },
        target,
    );
    const flight = applyImpulse(target, impulse, now);
    if (!flight) return false;
    reserve(target, free, board);
    return true;
}

function height(a, t) {
    const p = clamp((t - a.startMs) / (a.endMs - a.startMs), 0, 1);
    return 4 * a.peakHeight * p * (1 - p);
}

function fill(b, i, u, t) {
    const a = inMotion(u) ? u.act : null;
    const m = a?.motion;
    b.x[i] = b.steerX[i] = PAD + Math.round((a?.toX ?? u.x) * FP);
    b.y[i] = b.steerY[i] = PAD + Math.round((a?.toY ?? u.y) * FP);
    b.ivx[i] = m?.vx ?? 0;
    b.ivy[i] = m?.vy ?? 0;
    b.rx[i] = m?.rx ?? 0;
    b.ry[i] = m?.ry ?? 0;
    b.radius[i] = RADIUS;
    b.mass[i] = TYPES[u.t].mass ?? 1;
    b.key[i] = u.id;
    b.group[i] = 0;
    b.softCap[i] = 1;
    b.z[i] = a ? height(a, t) : 0;
    // The rook is settling on the launch point. Do not solve the initial overlap twice.
    b.flags[i] =
        u.act?.kind === 'move' || u.act?.result === 'push'
            ? 0
            : ACTIVE | PAIRS | VERTICAL | SEPARATE | (a ? DYNAMIC : 0);
}

// A boss or a protected action absorbs contact without being displaced.
// All free bodies exchange their normal momentum, including glancing hits.
function solve(units, record) {
    while (solver.next(contact)) {
        const { j } = contact;
        // Palace defenders stop at the rim even where it meets the outer wall.
        if (j < 0 && !contact.stuck && TYPES[units[contact.i].t].palaceBound) {
            solver.reflect(contact, 0);
            continue;
        }
        const other = units[j];
        if (record && j >= 0 && solver.closing(contact) > 0) record(units[contact.i], other);
        if (
            j >= 0 &&
            !contact.stuck &&
            !inMotion(other) &&
            (other.raidFor != null ||
                other.act?.kind === 'recover' ||
                (committed(other) && solver.closing(contact) < COMMITTED_THRESHOLD))
        ) {
            solver.bounce(contact, true, false, 0.2);
        } else solver.resolve(contact);
    }
    solver.end();
    solver.separate();
}

function save(b, i, u, now, step, dt) {
    let a = inMotion(u) ? u.act : null;
    if (!a) {
        if (
            !(b.flags[i] & DYNAMIC) ||
            u.raidFor != null ||
            u.act?.kind === 'recover' ||
            (!b.ivx[i] && !b.ivy[i])
        )
            return;
        a = beginMotion(u, now, b.ivx[i] / FP, b.ivy[i] / FP, 0);
        for (let n = 0; n <= step; n++) a.path.push([u.x, u.y]);
    }
    const m = a.motion;
    m.vx = b.ivx[i];
    m.vy = b.ivy[i];
    m.rx = b.rx[i];
    m.ry = b.ry[i];
    let x = (b.x[i] - PAD) / FP,
        y = (b.y[i] - PAD) / FP;
    if (TYPES[u.t].palaceBound) {
        if (!palace(x, a.toY, u.s)) {
            x = a.toX;
            m.vx = m.rx = 0;
        }
        if (!palace(x, y, u.s)) {
            y = a.toY;
            m.vy = m.ry = 0;
        }
    }
    if (a.kind === 'shove') {
        const speed = Math.hypot(m.vx, m.vy);
        const factor = speed ? Math.max(0, 1 - (GROUND_DECEL * FP * dt) / speed) : 0;
        m.vx = Math.round(m.vx * factor);
        m.vy = Math.round(m.vy * factor);
    }
    a.toX = x;
    a.toY = y;
    a.path.push([x, y]);
}

// Resolve only the current logical tick, independently for each arena.
// Keep the polyline for frame interpolation and the fixed-point remainders for replay.
export function advanceImpacts(units, now, nextMs, record) {
    if (!units.some(inMotion)) return;
    const n = Math.ceil((nextMs - now) / SUBSTEP_MS);
    const dt = (nextMs - now) / n / 1000;
    for (const u of units)
        if (inMotion(u)) {
            const a = u.act;
            a.pathStartMs = now;
            a.path = [[a.toX, a.toY]];
        }
    for (let step = 0; step < n; step++) {
        const b = solver.begin(units.length, dt);
        const t = now + (step + 0.5) * dt * 1000;
        for (let i = 0; i < units.length; i++) fill(b, i, units[i], t);
        solve(units, record);
        for (let i = 0; i < units.length; i++) save(b, i, units[i], now, step, dt);
    }
    // A second contact or a wall changes the stopping time. Retain the new
    // velocity, not a timer derived from the original collision.
    for (const u of units)
        if (u.act?.kind === 'shove') {
            const m = u.act.motion;
            u.act.endMs = tickAt(nextMs + (Math.hypot(m.vx, m.vy) / FP / GROUND_DECEL) * 1000);
        }
}

export function land(u, board, now) {
    const a = u.act;
    reserve(u, nearest(u, a.toX, a.toY, board), board);
    const walkStartMs = tickAt(now + BRACE_MS);
    u.act = {
        kind: 'recover',
        fromX: a.toX,
        fromY: a.toY,
        toX: u.x,
        toY: u.y,
        startMs: now,
        walkStartMs,
        endMs: tickAt(walkStartMs + STEP_IN_MS),
    };
}

export function sampleFlight(a, t) {
    const points = a.path;
    const f = clamp((t - a.pathStartMs) / TIME.stepMs, 0, 1) * (points.length - 1);
    const i = Math.min(Math.floor(f), points.length - 2);
    const [x, y] = points[i],
        [tx, ty] = points[i + 1];
    return { x: x + (tx - x) * (f - i), y: y + (ty - y) * (f - i), z: height(a, t) };
}
