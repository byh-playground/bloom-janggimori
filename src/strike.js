import { RANGED } from './raid-ranged.js';
export { isShot } from './raid-ranged.js';
// One strike survives contact. Only the resolver writes result and moves the actor.
// Direct attacks learn their recovery deadline on impact. Counters already know
// their full lunge duration, even when the attacker disappears before contact.
function strike(source, x, y, startMs, hitMs) {
    return {
        kind: 'strike',
        fromX: source.x,
        fromY: source.y,
        toX: x,
        toY: y,
        startMs,
        hitMs,
    };
}

const patternFor = (ability) =>
    ability.quakePct ? 'quake' : ability.locomotive ? 'locomotive' : 'normal';
export function directStrike(source, q, now, hitMs, ability, critical) {
    return {
        ...strike(source, q.x, q.y, now, hitMs),
        targetId: q.v.id,
        mode: 'direct',
        pattern: patternFor(ability),
        critical: !!critical,
        ...(q.via && { via: q.via }),
    };
}

export function counterStrike(guard, attacker, ally, attack, now, hitMs, endMs) {
    return {
        ...strike(guard, attack.toX, attack.toY, now, hitMs),
        targetId: attacker.id,
        pattern: hitMs > now ? 'judgment' : 'normal',
        mode: 'counter',
        protectedId: ally.id,
        endMs,
    };
}

// A warning policy is independent of the number of hits. A single timed
// warning still permits a move through a cell before its advertised deadline.
export const timedWarning = (a) => a.warning === 'timed';
export function areaStrike(source, plan, now, launchMs, hitMs, warning, sequence) {
    return {
        ...strike(source, plan.x, plan.y, now, hitMs),
        mode: 'area',
        pattern: plan.pattern,
        warning,
        ...(launchMs > now && { launchMs }),
        cells: plan.cells,
        dx: plan.dx ?? 0,
        dy: plan.dy ?? 0,
        ...(plan.projectile && { projectile: plan.projectile }),
        ...(sequence && { sequence }),
    };
}

export const pending = (a, mode) =>
    a?.kind === 'strike' && a.result === undefined && (!mode || a.mode === mode);

// Board outcome is exclusive. A kill can also come from splash or a collision.
function allows(a, result) {
    if (a.mode === 'area') return result === 'stay' || result === 'land';
    switch (result) {
        case 'return':
            return true;
        case 'capture':
            return a.pattern !== 'quake' && !a.via;
        case 'push':
            return a.pattern === 'locomotive';
        default:
            return false;
    }
}

export function captureResult(a) {
    return allows(a, 'capture') ? 'capture' : 'return';
}

export function resolveStrike(u, a, result, endMs = a.endMs, resumeMs = null) {
    if (u.act !== a || !pending(a)) return;
    if (!allows(a, result)) throw Error('Invalid strike result');
    if (a.mode === 'area') {
        if (result === 'land') {
            u.x = a.toX;
            u.y = a.toY;
        }
        a.result = result;
        u.act = null;
        return;
    }
    if (!Number.isFinite(endMs) || endMs <= a.hitMs) throw Error('Invalid strike resolution');
    if (result === 'return' && resumeMs != null) a.resumeMs = resumeMs;
    a.result = result;
    a.endMs = endMs;
    if (result !== 'return') {
        u.prev = { x: u.x, y: u.y };
        u.x = a.toX;
        u.y = a.toY;
    }
}

// A pose is a read-only projection, never a second action in the simulation.
export function motion(a, now) {
    if (a?.kind !== 'strike') return a;
    if (a.mode === 'area') {
        const launch = a.launchMs ?? a.startMs;
        return now < launch
            ? { ...a, kind: 'windup', endMs: launch }
            : { ...a, kind: 'attack', startMs: launch, endMs: a.hitMs };
    }
    if (a.mode === 'counter') {
        if (a.result !== 'capture') return { ...a, kind: 'counter' };
        if (a.hitMs === a.startMs) return { ...a, kind: 'counterCapture' };
    } else {
        if (pending(a)) return { ...a, kind: 'attack', endMs: a.hitMs };
        if (a.result === 'return')
            return {
                ...a,
                kind: 'return',
                startMs: a.hitMs,
                fromX: a.toX,
                fromY: a.toY,
                toX: a.fromX,
                toY: a.fromY,
            };
    }
    return { ...a, kind: 'settle', startMs: a.hitMs, fromX: a.toX, fromY: a.toY };
}

// Closed records prevent alternate flags or clocks from entering a saved strike.
const shared = [
    'kind',
    'mode',
    'pattern',
    'fromX',
    'fromY',
    'toX',
    'toY',
    'startMs',
    'hitMs',
    'killed',
];
const targeted = [...shared, 'targetId', 'endMs', 'result', 'openingReset'];
const directFields = new Set([...targeted, 'critical', 'via', 'resumeMs']);
const counterFields = new Set([...targeted, 'protectedId', 'screen']);

const areaFields = new Set([
    ...shared,
    'warning',
    'launchMs',
    'cells',
    'dx',
    'dy',
    'projectile',
    'sequence',
    'openingReset',
]);
function validArea(a, type, now, inside) {
    const cell = (p) =>
        Array.isArray(p) && p.length === 2 && p.every(Number.isInteger) && inside(...p);
    const validCells = (cells) => Array.isArray(cells) && cells.length > 0 && cells.every(cell);
    if (
        !Object.keys(a).every((k) => areaFields.has(k)) ||
        a.hitMs <= now ||
        (a.launchMs !== undefined &&
            (!Number.isSafeInteger(a.launchMs) ||
                a.launchMs <= a.startMs ||
                a.launchMs >= a.hitMs)) ||
        !validCells(a.cells) ||
        !Number.isInteger(a.dx) ||
        !Number.isInteger(a.dy) ||
        a.warning !== warningFor(type, a.pattern)
    )
        return false;
    const seq = a.sequence;
    if (
        seq !== undefined &&
        (!Number.isSafeInteger(seq?.index) || seq.index < 0 || Object.keys(seq).length !== 3)
    )
        return false;
    if ((seq?.index ?? 0) === 0 && a.launchMs === undefined) return false;
    if (Object.hasOwn(RANGED, a.pattern)) {
        const count = RANGED[a.pattern].damage.length;
        return (
            type.ranged === a.pattern &&
            cell(a.projectile?.origin) &&
            cell(a.projectile.aim) &&
            Object.keys(a.projectile).length === 2 &&
            (count === 1
                ? seq === undefined
                : seq?.type === 'retarget' &&
                  seq.index < count &&
                  Array.isArray(seq.visited) &&
                  seq.visited.length === (a.pattern === 'bounce' ? seq.index : 0) &&
                  seq.visited.every(Number.isSafeInteger) &&
                  !('remaining' in seq))
        );
    }
    if (
        a.projectile !== undefined ||
        !(
            a.pattern === type.melee?.pattern ||
            (type.tactics
                ? ['melee', 'pounce', 'charge', 'shot', 'slam'].includes(a.pattern)
                : a.pattern === type.pattern)
        )
    )
        return false;
    if (seq === undefined) return true;
    return (
        seq.type === 'fixed' &&
        a.pattern === 'pounce' &&
        type.tactics?.includes('doubleLeap') &&
        Array.isArray(seq.remaining) &&
        seq.index + seq.remaining.length === 1 &&
        !('visited' in seq) &&
        seq.remaining.every(
            (w) =>
                w?.pattern === a.pattern &&
                Number.isSafeInteger(w.hitMs) &&
                w.hitMs > a.hitMs &&
                cell([w.toX, w.toY]) &&
                validCells(w.cells),
        )
    );
}
export const warningFor = (type, pattern) =>
    type.tactics && pattern !== 'sweep' ? 'timed' : 'zone';
export function validStrike(u, byId, now, inside, ability, type) {
    const a = u.act;
    if (!a) return true;
    if (a.kind !== 'strike')
        return ['move', 'airborne', 'shove', 'recover', 'summon'].includes(a.kind);
    const target = byId.get(a.targetId);
    const beforeContact = a.hitMs > now;
    const delayed = a.hitMs > a.startMs;
    if (
        typeof a.pattern !== 'string' ||
        ![a.fromX, a.fromY, a.toX, a.toY].every(Number.isInteger) ||
        !inside(a.fromX, a.fromY) ||
        !inside(a.toX, a.toY) ||
        !Number.isSafeInteger(a.startMs) ||
        a.startMs < 0 ||
        a.startMs > now ||
        !Number.isSafeInteger(a.hitMs) ||
        a.hitMs < a.startMs ||
        (a.killed !== undefined && a.killed !== true)
    )
        return false;
    if (u.raidFor != null) return a.mode === 'area' && validArea(a, type, now, inside);
    if (
        !target ||
        target.s === u.s ||
        pending(a) !== beforeContact ||
        (!beforeContact && !allows(a, a.result)) ||
        typeof a.openingReset !== 'boolean' ||
        !Object.keys(a).every((key) =>
            (a.mode === 'counter' ? counterFields : directFields).has(key),
        )
    )
        return false;
    const hasDeadline = Number.isFinite(a.endMs) && a.endMs > Math.max(now, a.hitMs);
    if (a.mode === 'counter') {
        return (
            hasDeadline &&
            byId.get(a.protectedId)?.s === u.s &&
            delayed === !!ability.judgmentPct &&
            a.pattern === (delayed ? 'judgment' : 'normal')
        );
    }
    return (
        a.mode === 'direct' &&
        a.hitMs > a.startMs &&
        a.pattern === patternFor(ability) &&
        typeof a.critical === 'boolean' &&
        (!a.via || (ability.steppingStone && byId.get(a.via.id)?.s === u.s)) &&
        (pending(a) ? a.endMs === undefined : hasDeadline) &&
        (a.resumeMs === undefined ||
            (a.result === 'return' &&
                Number.isSafeInteger(a.resumeMs) &&
                a.resumeMs > a.hitMs &&
                a.resumeMs <= a.endMs))
    );
}
