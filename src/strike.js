// One strike survives contact. Only the resolver writes result and moves the actor.
// Direct attacks learn their recovery deadline on impact. Counters already know
// their full lunge duration, even when the attacker disappears before contact.
function strike(source, target, x, y, startMs, hitMs) {
    return {
        kind: 'strike',
        targetId: target.id,
        fromX: source.x,
        fromY: source.y,
        toX: x,
        toY: y,
        startMs,
        hitMs,
    };
}

const effectFor = (ability) =>
    ability.quakePct ? 'quake' : ability.locomotive ? 'locomotive' : 'normal';
export function directStrike(source, q, now, hitMs, ability, critical) {
    return {
        ...strike(source, q.v, q.x, q.y, now, hitMs),
        mode: 'direct',
        effect: effectFor(ability),
        critical: !!critical,
        ...(q.via && { via: q.via }),
    };
}

export function counterStrike(guard, attacker, ally, attack, now, hitMs, endMs) {
    return {
        ...strike(guard, attacker, attack.toX, attack.toY, now, hitMs),
        mode: 'counter',
        protectedId: ally.id,
        endMs,
    };
}

export const pending = (a, mode) =>
    a?.kind === 'strike' && a.result === undefined && (!mode || a.mode === mode);

// Board outcome is exclusive. A kill can also come from splash or a collision.
export function strikeResult(a, vacated, displaced = false) {
    if (displaced && a.effect === 'locomotive') return 'push';
    return vacated && a.effect !== 'quake' && !a.via ? 'capture' : 'return';
}

export function resolveStrike(u, a, result, endMs = a.endMs, resumeMs = null) {
    if (u.act !== a || !pending(a)) return;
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
export function motion(a) {
    if (a?.kind !== 'strike') return a;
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

// Network snapshots must represent one legal mode at one point in its lifetime.
export function validStrike(u, byId, now, inside, ability) {
    const a = u.act;
    if (!a || u.raidFor != null) return true;
    if (a.kind !== 'strike')
        return ['move', 'airborne', 'shove', 'recover', 'summon'].includes(a.kind);
    const target = byId.get(a.targetId);
    const beforeContact = a.hitMs > now;
    const delayed = a.hitMs > a.startMs;
    if (
        !target ||
        target.s === u.s ||
        ![a.fromX, a.fromY, a.toX, a.toY].every(Number.isInteger) ||
        !inside(a.fromX, a.fromY) ||
        !inside(a.toX, a.toY) ||
        !Number.isSafeInteger(a.startMs) ||
        a.startMs < 0 ||
        a.startMs > now ||
        !Number.isSafeInteger(a.hitMs) ||
        a.hitMs < a.startMs ||
        pending(a) !== beforeContact ||
        (!beforeContact &&
            a.result !== strikeResult(a, a.result === 'capture', a.result === 'push')) ||
        [
            'attackerId',
            'contactMs',
            'impactMs',
            'windupStartMs',
            'target',
            'quake',
            'locomotive',
        ].some((key) => Object.hasOwn(a, key))
    )
        return false;
    const hasDeadline = Number.isFinite(a.endMs) && a.endMs > Math.max(now, a.hitMs);
    if (a.mode === 'counter') {
        return (
            hasDeadline &&
            byId.get(a.protectedId)?.s === u.s &&
            delayed === !!ability.judgmentPct &&
            !('effect' in a || 'critical' in a || 'via' in a || 'resumeMs' in a)
        );
    }
    return (
        a.mode === 'direct' &&
        a.hitMs > a.startMs &&
        a.effect === effectFor(ability) &&
        typeof a.critical === 'boolean' &&
        !('protectedId' in a || 'screen' in a) &&
        (pending(a) ? a.endMs === undefined : hasDeadline) &&
        (a.resumeMs === undefined ||
            (a.result === 'return' &&
                Number.isSafeInteger(a.resumeMs) &&
                a.resumeMs > a.hitMs &&
                a.resumeMs <= a.endMs))
    );
}
