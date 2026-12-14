import {
    S,
    W,
    H,
    ROUND_MS,
    actionCooldownMs,
    chargeAction,
    attackDamage,
    healPercent,
    regenerate,
    resetCharge,
    chance,
    tryRescue,
    rewardElite,
    onBoard,
    allBoard,
    occ,
    inside,
    at,
    key,
    legal,
    attacksFrom,
    dist,
    TYPES,
    event,
    endRound,
    finish,
    clamp,
    invalidate,
} from './game.js';
import { abilityFor } from './progression.js';
// Battle decisions use board geometry only; purchases / unit IDs do not grant priority.
const EPS = 1e-4;
const ready = (u, now = S.timeMs) => u.readyAtMs <= now + EPS;
// Every action spends the same gauge. A running action is exclusive.
const idle = (u) => !u.act;
const actionLabel = (k) =>
    ({
        attack: '공격',
        return: '복귀',
        settle: '착지',
        counter: '반격',
        counterCapture: '반격',
        move: '이동',
    })[k] || '대기';
const canStart = (u, now = S.timeMs) => onBoard(u) && idle(u) && ready(u, now);
function startAction(u, act) {
    if (!canStart(u)) return false;
    chargeAction(u);
    u.shield = 0;
    act.openingReset = u.openingPending;
    u.openingPending = false;
    u.act = act;
    const dx = act.toX - act.fromX;
    if (dx && act.kind !== 'return') u.artFace = Math.sign(dx);
    return true;
}
function transitionAction(u, previous, next) {
    if (u.act !== previous) return false;
    u.act = next;
    return true;
}
function releaseCompleted(now = S.timeMs) {
    for (const u of allBoard()) {
        const a = u.act;
        if (!a || a.kind === 'attack' || a.endMs > now + EPS) continue;
        u.act = null;
        const ability = abilityFor(u);
        const killReset = a.killed && ability.killReset;
        const moveReset =
            a.kind === 'move' &&
            ability.moveAttackResetPct &&
            attacksFrom(u, occ()).length &&
            chance(ability.moveAttackResetPct);
        const hitReset = a.landedHit && chance(ability.hitResetPct);
        if (a.openingReset || killReset || moveReset || hitReset) {
            resetCharge(u);
            fx('charge', u.x, u.y, '즉시 충전', u.s);
        }
        u.followCrit = !!killReset;
    }
}
// Side-relative row / column, invariant under a 180-degree board rotation.
const relKey = (x, y, s) => (s === 0 ? (9 - y) * W + x : y * W + (8 - x));
const lex = (a, b) => {
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
    return a.length - b.length;
};
function threats(u, b) {
    let n = 0;
    for (const v of b) if (v && v.s !== u.s && attacksFrom(v, b).some((q) => q.v === u)) n++;
    return n;
}
// A lunge occupies the destination only for the response calculation. This also
// preserves cannon restrictions, horse/elephant blocking and newly opened rays.
function landingBoard(u, x, y, b) {
    const next = b.slice();
    if (u.x !== null && u.y !== null && inside(u.x, u.y) && at(next, u.x, u.y) === u)
        next[key(u.x, u.y)] = null;
    const entrant = { ...u, x, y, dead: false };
    next[key(x, y)] = entrant;
    return { b: next, entrant };
}
function guardAvailable(v, now) {
    return canStart(v, now);
}
function guardsAt(u, x, y, b = occ(), now = S.timeMs) {
    const { b: land, entrant } = landingBoard(u, x, y, b);
    return land
        .filter(
            (v) =>
                v &&
                v.s !== u.s &&
                guardAvailable(v, now) &&
                legal(v, land).some((q) => q.v === entrant),
        )
        .sort(
            (a, b) =>
                attackDamage(b, u, true) - attackDamage(a, u, true) ||
                dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y) ||
                relKey(a.x, a.y, a.s) - relKey(b.x, b.y, b.s),
        );
}
// Identify prospective protection using exactly the same hypothetical landing
// geometry as counterAt. Enemy readiness is intentionally irrelevant here:
// a defender holds BEFORE an attack becomes possible, not just during a lunge.
// Recomputed on the current snapshot; no persistent stance or new cooldown.
function protectedAllies(u, b) {
    const covered = new Map();
    for (const enemy of b) {
        if (!enemy || enemy.s === u.s) continue;
        for (const q of attacksFrom(enemy, b)) {
            if (q.v === u || covered.has(q.v.id)) continue;
            const { b: land, entrant } = landingBoard(enemy, q.x, q.y, b);
            if (legal(u, land).some((p) => p.v === entrant))
                covered.set(q.v.id, { x: q.x, y: q.y });
        }
    }
    return [...covered.values()].sort((a, c) => relKey(a.x, a.y, u.s) - relKey(c.x, c.y, u.s));
}
// Search legal board positions, not distance to the enemy. The moving piece's
// origin is vacated for the entire hypothetical route, so screens and blocked
// horse/elephant legs are evaluated against the correct static occupancy.
// Only the first step is committed; the next action replans on the live board.
function chooseMove(u, b, moves) {
    if (!moves.length) return null;
    const base = threats(u, b),
        ox = u.x,
        oy = u.y,
        origin = key(ox, oy);
    const board = b.slice();
    board[origin] = null;
    const evaluate = (x, y, fn) => {
        const v = { ...u, x, y };
        const k = key(x, y);
        board[k] = v;
        try {
            return fn(v, board);
        } finally {
            board[k] = null;
        }
    };
    const roots = moves.map((q) => ({
        q,
        risk: evaluate(q.x, q.y, threats),
        back: u.prev && u.prev.x === q.x && u.prev.y === q.y ? 1 : 0,
        d: dist(ox, oy, q.x, q.y),
        k: relKey(q.x, q.y, u.s),
    }));
    const firstRank = (a) => [a.risk, a.back, a.d, a.k];
    roots.sort((a, b) => lex(firstRank(a), firstRank(b)));
    // The general never chases enemies; it only takes a strictly safer legal step.
    if (u.t === 'k') return roots.find((a) => a.risk < base)?.q || null;
    const visited = new Uint8Array(W * H);
    visited[origin] = 1;
    const queue = [];
    for (const root of roots) {
        visited[key(root.q.x, root.q.y)] = 1;
        queue.push({ x: root.q.x, y: root.q.y, root, depth: 1 });
    }
    let best = null,
        br = null,
        bestDepth = Infinity;
    for (let i = 0; i < queue.length; i++) {
        const n = queue[i];
        if (n.depth > bestDepth) break;
        const opt = evaluate(n.x, n.y, legal),
            att = opt.filter((q) => q.v);
        if (att.length) {
            // Minimum number of moves first. Equal routes favor a safe first step,
            // then the existing target priority (enemy general), then stable geometry.
            const target = evaluate(n.x, n.y, (candidate, position) => chooseAttack(candidate, att, position));
            const rank = [
                n.depth,
                n.root.risk,
                target.v.t === 'k' ? 0 : 1,
                n.root.back,
                n.root.d,
                n.root.k,
                relKey(n.x, n.y, u.s),
            ];
            if (!br || lex(rank, br) < 0) {
                best = n.root.q;
                br = rank;
                bestDepth = n.depth;
            }
            continue;
        }
        if (n.depth >= bestDepth) continue;
        for (const q of opt) {
            const k = key(q.x, q.y);
            if (q.v || visited[k]) continue;
            visited[k] = 1;
            queue.push({ x: q.x, y: q.y, root: n.root, depth: n.depth + 1 });
        }
    }
    if (best) return best;
    // No reachable attack square on this snapshot: retreat only if safer.
    return roots.find((a) => a.risk < base)?.q || null;
}
function attackRank(u, q, b) {
    const v = q.v;
    const danger = guardsAt(u, q.x, q.y, b).some((guard) => guard !== v);
    const lethal = attackDamage(u, v) >= v.hp + (v.shield || 0);
    return [v.t === 'k' ? 0 : 1, danger ? 1 : 0, lethal ? 0 : 1, dist(u.x, u.y, v.x, v.y), v.hp, relKey(v.x, v.y, u.s)];
}
function chooseAttack(u, att, b = occ()) {
    return att.slice().sort((a, c) => lex(attackRank(u, a, b), attackRank(u, c, b)))[0] || null;
}
function decide(u, b, now = S.timeMs, elapsed = S.elapsedMs, predict = true) {
    if (!idle(u)) return { kind: 'wait', reason: `${actionLabel(u.act.kind)} 중` };
    // Skip expensive searches while charging, except for the selected preview.
    if (!predict && !ready(u, now))
        return {
            kind: 'wait',
            reason: '행동 충전 중',
            remainingMs: Math.max(0, u.readyAtMs - now),
        };
    const opt = legal(u, b),
        att = opt.filter((q) => q.v),
        mov = opt.filter((q) => !q.v),
        hit = chooseAttack(u, att, b);
    // The king makes ordinary safety moves on its own turn, not a hit reaction.
    if (u.t === 'k' && ready(u, now) && elapsed < ROUND_MS - 180 && threats(u, b) > 0) {
        const q = chooseMove(u, b, mov);
        if (q) return { kind: 'move', q, reason: '장군 안전 확보' };
    }
    if (hit) {
        if (!ready(u, now))
            return {
                kind: 'wait',
                q: hit,
                reason: '공격 대기',
                remainingMs: Math.max(0, u.readyAtMs - now),
            };
        if (elapsed + travelMs(u, hit.x, hit.y) > ROUND_MS - 0.1)
            return { kind: 'wait', reason: '라운드 종료 대기' };
        return { kind: 'attack', q: hit, reason: '공격' };
    }
    // Preserve the shared gauge when an ally is threatened and can be protected.
    // A direct attack above still has priority; an active lunge is handled in
    // planActions. The general's safety move above remains the exception.
    const protecting = protectedAllies(u, b);
    if (protecting.length)
        return {
            kind: 'wait',
            reason: '아군 보호 대기',
            protecting,
            ...(!ready(u, now) ? { remainingMs: Math.max(0, u.readyAtMs - now) } : {}),
        };
    const q = chooseMove(u, b, mov);
    if (!q)
        return {
            kind: 'wait',
            reason: mov.length
                ? u.t === 'k'
                    ? '장군 위치 유지'
                    : '공격 경로 없음 · 대기'
                : '이동 경로 없음',
        };
    if (!ready(u, now))
        return {
            kind: 'wait',
            q,
            reason: '이동 대기',
            remainingMs: Math.max(0, u.readyAtMs - now),
        };
    if (elapsed >= ROUND_MS - 180) return { kind: 'wait', reason: '라운드 종료 대기' };
    return { kind: 'move', q, reason: '이동' };
}
function planActions(
    b = occ(),
    now = S.timeMs,
    elapsed = S.elapsedMs,
    tick = S.tick,
    predictId = null,
) {
    const units = b.filter(Boolean),
        out = new Map();
    for (const u of units) out.set(u.id, decide(u, b, now, elapsed, u.id === predictId));
    // Reserve a ready protector for a committed incoming lunge before starting
    // a new action. Simultaneous fresh attacks keep their declared priority to
    // avoid cyclic cancellation; ready protectors can still hold their moves.
    const incoming = units
        .filter((u) => u.act?.kind === 'attack')
        .sort(
            (a, b) =>
                a.act.impactMs - b.act.impactMs ||
                relKey(a.x, a.y, a.s) - relKey(b.x, b.y, b.s) ||
                a.s - b.s,
        );
    const holdGuard = (u, x, y, committed) => {
        const target = at(b, x, y);
        if (!target || target.s === u.s) return;
        const guard = guardsAt(u, x, y, b, now).find((v) => {
            const p = out.get(v.id);
            return (
                p &&
                !(v.t === 'k' && p.reason === '장군 안전 확보') &&
                (committed || p.kind !== 'attack')
            );
        });
        if (guard) {
            const p = out.get(guard.id);
            if (p.kind === 'move' || p.kind === 'attack')
                out.set(guard.id, {
                    kind: 'wait',
                    reason: '아군 보호 대기',
                    protecting: [{ x, y }],
                });
        }
    };
    for (const u of incoming) holdGuard(u, u.act.toX, u.act.toY, true);
    for (const u of units) {
        const p = out.get(u.id);
        if (p.kind === 'attack') holdGuard(u, p.q.x, p.q.y, false);
    }
    const claims = new Map();
    for (const [id, v] of out)
        if (v.kind === 'move') {
            const k = key(v.q.x, v.q.y);
            if (!claims.has(k)) claims.set(k, []);
            claims.get(k).push(id);
        }
    for (const ids of claims.values())
        if (ids.length > 1) {
            // Shortest movement wins. On ties, the initiative alternates each tick and the
            // same-side order is spatial, never based on purchase / array order.
            const byId = new Map(units.map((u) => [u.id, u]));
            ids.sort((a, b) => {
                const u = byId.get(a),
                    v = byId.get(b),
                    q = out.get(a).q;
                return (
                    dist(u.x, u.y, q.x, q.y) - dist(v.x, v.y, q.x, q.y) ||
                    (u.s === v.s
                        ? relKey(u.x, u.y, u.s) - relKey(v.x, v.y, v.s)
                        : tick % 2 === 0
                          ? u.s - v.s
                          : v.s - u.s)
                );
            });
            for (const id of ids.slice(1)) out.set(id, { kind: 'wait', reason: '이동 경로 경합' });
        }
    return out;
}
function travelMs(u, x, y) {
    return clamp(140 + Math.hypot(u.x - x, u.y - y) * 39, 180, 360);
}
function move(u, q) {
    if (!q || !canStart(u) || !inside(q.x, q.y)) return false;
    const b = occ();
    if (!legal(u, b).some((v) => !v.v && v.x === q.x && v.y === q.y)) return false;
    const ox = u.x,
        oy = u.y,
        len = clamp(120 + Math.hypot(ox - q.x, oy - q.y) * 35, 150, 360);
    if (
        !startAction(u, {
            kind: 'move',
            startMs: S.timeMs,
            endMs: S.timeMs + len,
            fromX: ox,
            fromY: oy,
            toX: q.x,
            toY: q.y,
        })
    )
        return false;
    u.prev = { x: ox, y: oy };
    u.x = q.x;
    u.y = q.y;
    return true;
}
function beginAttack(u, q) {
    if (
        !q?.v ||
        !canStart(u) ||
        !onBoard(q.v) ||
        !legal(u, occ()).some((v) => v.v === q.v && v.x === q.x && v.y === q.y)
    )
        return false;
    const len = travelMs(u, q.x, q.y);
    if (S.elapsedMs + len > ROUND_MS - 0.1) return false;
    const ability = abilityFor(u);
    const critical = u.followCrit && chance(ability.followCritPct);
    u.followCrit = false;
    return startAction(u, {
        critical: !!critical,
        kind: 'attack',
        startMs: S.timeMs,
        impactMs: S.timeMs + len,
        endMs: S.timeMs + len,
        fromX: u.x,
        fromY: u.y,
        toX: q.x,
        toY: q.y,
        target: q.v.id,
    });
}
function fx(kind, x, y, text, s) {
    S.fx.push({ kind, x, y, text, s, timeMs: S.timeMs, lifeMs: kind === 'trail' ? 320 : 650 });
}
function damage(u, v, x, y, kind = 'hit', multiplier = 1, critical = false) {
    const dmg = attackDamage(u, v, kind === 'counter', multiplier);
    const absorbed = Math.min(v.shield, dmg);
    v.shield -= absorbed;
    v.hp = Math.max(0, v.hp - (dmg - absorbed));
    v.artHitAtMs = S.timeMs;
    fx(kind, x, y, (critical ? '치명타 ' : kind === 'counter' ? '반격 ' : '') + '−' + dmg, v.s);
    Object.assign(S.fx.at(-1), {
        sourceType: u.t,
        sourceId: u.id,
        sourceStar: u.star,
        fromX: u.x,
        fromY: u.y,
    });
    if (v.hp > 0) return { killed: false, vacated: false };
    if (tryRescue(v)) {
        fx('rescue', x, y, '긴급 구조', v.s);
        return { killed: false, vacated: true };
    }
    v.dead = true;
    v.act = null;
    S.stats[u.s].kills++;
    S.stats[v.s].lost++;
    event(`${u.s ? '한' : '초'} ${TYPES[u.t].name} → ${TYPES[v.t].name} ${kind === 'counter' ? '반격 처치' : '처치'}`);
    fx('death', x, y, '', v.s);
    Object.assign(S.fx.at(-1), {
        sourceType: u.t,
        sourceId: u.id,
        sourceStar: u.star,
        art: { t: v.t, s: v.s, star: v.star, id: v.id, artFace: v.artFace ?? 0 },
    });
    if (u.act) u.act.killed = true;
    for (const ally of rewardElite(u)) fx('charge', ally.x, ally.y, '지휘 충전', ally.s);
    if (v.t === 'k') finish(u.s);
    return { killed: true, vacated: true };
}
function extraHits(u, a) {
    const ability = abilityFor(u);
    const b = occ();
    const candidates = [];
    if (ability.splashPct) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const v = at(b, a.toX + dx, a.toY + dy);
            if (v && v.s !== u.s) candidates.push([v, ability.splashPct / 100]);
        }
    }
    if (ability.pierceCount) {
        const dx = Math.sign(a.toX - a.fromX);
        const dy = Math.sign(a.toY - a.fromY);
        for (let x = a.toX + dx, y = a.toY + dy; inside(x, y); x += dx, y += dy) {
            const v = at(b, x, y);
            if (!v || v.s === u.s) continue;
            candidates.push([v, ability.piercePct / 100]);
            if (candidates.length >= ability.pierceCount) break;
        }
    }
    for (const [v, multiplier] of candidates) {
        if (!onBoard(v)) continue;
        damage(u, v, v.x, v.y, 'hit', multiplier);
        if (S.phase !== 'battle') break;
    }
}
function counterAt(u, a, target) {
    const b = occ(),
        guard = guardsAt(u, a.toX, a.toY, b).find((v) => v !== target);
    if (!guard) return 'none';
    const gx = guard.x,
        gy = guard.y,
        len = travelMs(guard, a.toX, a.toY);
    const lunge = {
        kind: 'counter',
        startMs: S.timeMs,
        endMs: S.timeMs + len * 1.55,
        fromX: gx,
        fromY: gy,
        toX: a.toX,
        toY: a.toY,
    };
    if (!startAction(guard, lunge)) return 'none';
    // The attacker is committed to its attack. No additional action can be taken.
    const outcome = damage(guard, u, a.toX, a.toY, 'counter');
    const healed = target && onBoard(target) && healPercent(target, abilityFor(guard).guardHealPct || 0);
    if (healed) fx('heal', target.x, target.y, '+' + healed, target.s);
    if (S.phase !== 'battle') return 'killed';
    if (outcome.vacated) {
        if (!at(occ(), a.toX, a.toY)) {
            guard.prev = { x: gx, y: gy };
            guard.x = a.toX;
            guard.y = a.toY;
            transitionAction(guard, lunge, {
                ...lunge,
                kind: 'counterCapture',
                endMs: S.timeMs + len,
            });
        }
        return 'killed';
    }
    return 'hit';
}
function impact(u) {
    const a = u.act;
    if (!a || a.kind !== 'attack') return;
    const b = occ(),
        landing = legal(u, b).find((q) => q.x === a.toX && q.y === a.toY),
        target = landing?.v;
    let killed = false;
    // No hit-time movement or reaction dodge. The attack is committed to a board point.
    if (landing) {
        if (target) {
            const multiplier = a.critical ? abilityFor(u).critMultiplier : 1;
            const outcome = damage(u, target, a.toX, a.toY, 'hit', multiplier, a.critical);
            killed = outcome.vacated;
            a.landedHit = true;
            if (S.phase !== 'battle') return;
            extraHits(u, a);
            if (S.phase !== 'battle') return;
        } else fx('miss', a.toX, a.toY, '빗나감', u.s);
        // Even a missed lunge enters the threatened point, so protection still matters.
        const response = counterAt(u, a, target);
        if (response === 'killed') {
            invalidate();
            return;
        }
    } else fx('miss', a.toX, a.toY, '빗나감', u.s);
    if (killed) {
        u.prev = { x: u.x, y: u.y };
        u.x = a.toX;
        u.y = a.toY;
        transitionAction(u, a, {
            kind: 'settle',
            openingReset: !!a.openingReset,
            landedHit: !!a.landedHit,
            killed: !!a.killed,
            startMs: S.timeMs,
            endMs: S.timeMs + 120,
            fromX: u.x,
            fromY: u.y,
            toX: u.x,
            toY: u.y,
        });
    } else
        transitionAction(u, a, {
            kind: 'return',
            openingReset: !!a.openingReset,
            landedHit: !!a.landedHit,
            killed: !!a.killed,
            startMs: S.timeMs,
            endMs: S.timeMs + clamp((a.impactMs - a.startMs) * 0.8, 140, 290),
            fromX: a.toX,
            fromY: a.toY,
            toX: u.x,
            toY: u.y,
        });
    invalidate();
}
function step() {
    if (S.phase !== 'battle') return;
    S.tick++;
    for (const u of allBoard()) regenerate(u);
    releaseCompleted();
    const order = (a, b) =>
        a.s === b.s
            ? relKey(a.x, a.y, a.s) - relKey(b.x, b.y, b.s)
            : S.tick % 2 === 0
              ? a.s - b.s
              : b.s - a.s;
    const impacts = allBoard()
        .filter((u) => u.act?.kind === 'attack' && u.act.impactMs <= S.timeMs + EPS)
        .sort((a, b) =>
            Math.abs(a.act.impactMs - b.act.impactMs) > EPS
                ? a.act.impactMs - b.act.impactMs
                : order(a, b),
        );
    for (const u of impacts) {
        if (!onBoard(u) || u.act?.kind !== 'attack') continue;
        impact(u);
        if (S.phase !== 'battle') return;
    }
    if (S.elapsedMs >= ROUND_MS - EPS) {
        endRound();
        return;
    }
    const b = occ(),
        plans = planActions(b),
        units = b.filter(Boolean);
    // Declare all attacks first, then execute the winning moves. A failed move never consumes cooldown.
    for (const u of units) {
        const p = plans.get(u.id);
        if (p.kind === 'attack') beginAttack(u, p.q);
        else u.followCrit = false;
    }
    for (const u of units) {
        const p = plans.get(u.id);
        if (p.kind === 'move') move(u, p.q);
    }
    S.fx = S.fx.filter((e) => S.timeMs - e.timeMs < e.lifeMs);
    invalidate();
}

function cdState(u) {
    const durationMs = u.chargeDurationMs ?? actionCooldownMs(u),
        remainingMs = u.x === null ? durationMs : Math.max(0, u.readyAtMs - S.timeMs),
        ready = remainingMs <= EPS;
    return {
        durationMs,
        remainingMs: ready ? 0 : remainingMs,
        ready,
        available: ready && idle(u),
        progress: ready ? 1 : clamp(1 - remainingMs / durationMs, 0, 1),
    };
}
export {
    EPS,
    idle,
    actionLabel,
    canStart,
    threats,
    guardsAt,
    protectedAllies,
    chooseMove,
    decide,
    planActions,
    beginAttack,
    impact,
    move,
    step,
    cdState,
};
