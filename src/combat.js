import { recordDamage, recordProc, recordProtection, recordCounter } from './round-report.js';
import { JUDGMENT_DELAY_MS } from './progression.js';
import { statelessRandom } from '../vendor/deterministic.js';
import {
    S,
    TIME,
    W,
    H,
    roundDurationMs,
    abilityFor,
    actionCooldownMs,
    MOVE_COST,
    gaugePct,
    moveReadyAtMs,
    afterSpendMoveReadyAtMs,
    spendCharge,
    moveReserved,
    attackDamage,
    healPercent,
    regenerate,
    resetCharge,
    chance,
    tryRescue,
    summonPawns,
    FRAGMENT_FLIGHT_MS,
    judgmentCells,
    get,
    rewardElite,
    occFor,
    arenaUnits,
    raidSide,
    raidDanger,
    battleActive,
    finishRaid,
    awardRaidDamage,
    bossFor,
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
    emitPresentation,
} from './game.js';
import {
    advanceImpacts,
    applyImpulse,
    land,
    nudge,
    ram,
    ramDestination,
    strikeImpulse,
} from './impact.js';
import { RANGED, nextShot, rangedDamage } from './raid-ranged.js';
import { raidPlan, raidAttack } from './raid.js';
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
        summon: '지원군 합류',
        airborne: '공중',
        shove: '밀려나는',
        recover: '착지 후 복귀',
        counter: '반격',
        counterCapture: '반격',
        move: '이동',
        windup: '공격 준비',
    })[k] || '대기';
// The action owns the hold. Death, interruption and transition to recovery
// release it without a second queue or any extra online snapshot fields.
function pendingTarget(source, now) {
    const a = source.act;
    if (!a || source.raidFor != null || !onBoard(source)) return null;
    if (a.kind === 'attack') return a.target;
    if (a.kind === 'counter' && a.contactMs > now) return a.attackerId;
    return null;
}
const held = (u, now) =>
    u.raidFor == null && S.units.some((source) => pendingTarget(source, now) === u.id);
const exposed = (u) => onBoard(u) && u.act?.kind !== 'move';
function canTarget(u, now) {
    if (!exposed(u)) return false;
    if (u.raidFor != null) return true;
    if (['attack', 'return', 'settle', 'counter', 'counterCapture'].includes(u.act?.kind))
        return false;
    return !ready(u, now) || !held(u, now);
}
const canStart = (u, now = S.timeMs) => onBoard(u) && idle(u) && ready(u, now) && !held(u, now);
const canMove = (u, now = S.timeMs) => canStart(u, now) && moveReadyAtMs(u) <= now + EPS;
function startAction(u, act) {
    if (!canStart(u)) return false;
    if (act.kind === 'move' && !canMove(u)) return false;
    spendCharge(u, act.kind);
    u.shield = 0;
    act.openingReset = u.openingPending;
    u.openingPending = false;
    u.act = act;
    const dx = act.shot
        ? act.shot.aim[0] - act.fromX
        : act.pattern === 'sweep'
          ? act.dx
          : act.toX - act.fromX;
    if (dx && act.kind !== 'return') u.artFace = Math.sign(dx);
    emitAction(u, act);
    return true;
}
function emitAction(u, act) {
    const cue = act.cells ? 'windup' : 'attack';
    if (act.kind !== 'move' && act.kind !== cue) return;
    const action = act.kind === 'windup' ? 'raidWindup' : act.kind;
    emitPresentation({
        kind: 'action',
        action,
        arena: S.raid ? raidSide(u) : null,
        x: act.toX,
        variant: u.id + S.tick,
    });
}
function transitionAction(u, previous, next) {
    if (u.act !== previous) return false;
    u.act = next;
    return true;
}
// A moving unit still occupies its source when same-tick hits are resolved.
// Commit the whole surviving group first, then evaluate on-arrival abilities.
function arrive(units) {
    const movers = units.filter(
        (u) =>
            onBoard(u) &&
            battleActive(u) &&
            u.act?.kind === 'move' &&
            u.act.endMs <= S.timeMs + EPS,
    );
    for (const u of movers) {
        u.x = u.act.toX;
        u.y = u.act.toY;
    }
    releaseCompleted(movers, true);
}
function releaseCompleted(units, arrivals = false) {
    const now = S.timeMs;
    for (const u of units) {
        if (!battleActive(u)) continue;
        const a = u.act;
        if (!a || a.kind === 'attack' || (!arrivals && a.kind === 'move') || a.endMs > now + EPS)
            continue;
        if (a.kind === 'windup') {
            const strike = { ...a, kind: 'attack', startMs: now, endMs: a.impactMs };
            transitionAction(u, a, strike);
            emitAction(u, strike);
            continue;
        }
        if (a.kind === 'airborne' || a.kind === 'shove') {
            land(u, occFor(u), now);
            if (a.kind === 'airborne') {
                fx('land', a.toX, a.toY, '', u.s, raidSide(u));
                Object.assign(S.fx.at(-1), { sourceId: u.id, lifeMs: 200 });
            }
            continue;
        }
        u.act = null;
        if (a.kind === 'recover' || u.raidFor != null) continue;
        const ability = abilityFor(u);
        const killReset = a.killed && ability.killReset;
        const moveReset =
            a.kind === 'move' &&
            ability.moveAttackResetPct &&
            attacksFrom(u, occFor(u)).length &&
            chance(ability.moveAttackResetPct);
        if (a.openingReset || killReset || moveReset) {
            resetCharge(u);
            fx('charge', u.x, u.y, '즉시 충전', u.s, raidSide(u));
        }
        if (moveReset) augmentProc(u, 'assault');
        if (killReset) augmentProc(u, 'breakthrough');
        u.followCrit = !!killReset;
    }
}
// Side-relative row / column, invariant under a 180-degree board rotation.
const relKey = (x, y, s) => (s === 0 ? (9 - y) * W + x : y * W + (8 - x));
const lex = (a, b) => {
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
    return a.length - b.length;
};
// A strike is resolved before arrivals on its tick. A previously struck cell
// becomes usable again unless another advertised hit is still due there.
function nextRaidHitMs(action, x, y, afterMs = -Infinity) {
    const hits = (wave) =>
        wave.impactMs > afterMs && wave.cells.some(([cx, cy]) => cx === x && cy === y);
    const wave = hits(action) ? action : action.upcoming?.find(hits);
    return wave ? boundaryMs(wave.impactMs) : Infinity;
}
function safeRaidMove(u, q, b, action, startMs) {
    if (!action?.cells) return true;
    if (!action.upcoming) return !raidDanger(u).some(([x, y]) => x === q.x && y === q.y);
    // Do not reserve a boss landing and prevent its committed jump.
    const landing = (cell) => {
        const landsHere = (wave) => wave.toX === cell.x && wave.toY === cell.y;
        return landsHere(action) || action.upcoming.some(landsHere);
    };
    if (landing(q)) return false;
    const arrivalMs = boundaryMs(startMs + moveTimeMs(u, q));
    const hitMs = nextRaidHitMs(action, q.x, q.y, arrivalMs);
    if (!Number.isFinite(hitMs)) return true;
    // A distant warning need not block an approach. Check for time to recharge
    // and leave again on a legal step, without assuming optional instant resets.
    const rechargeMs = afterSpendMoveReadyAtMs(u, 'move') - S.timeMs;
    const leaveMs = u.openingPending ? arrivalMs : boundaryMs(startMs + rechargeMs);
    if (leaveMs >= hitMs) return false;
    const { b: board, entrant } = landingBoard(u, q.x, q.y, b);
    return legal(entrant, board).some((exit) => {
        if (exit.v || moveReserved(board, exit.x, exit.y) || landing(exit)) return false;
        const exitMs = boundaryMs(leaveMs + moveTimeMs(entrant, exit));
        return exitMs < hitMs && nextRaidHitMs(action, exit.x, exit.y, exitMs) === Infinity;
    });
}
function threats(u, b) {
    const action = u.raidFor == null && S.raid ? bossFor(u.s)?.act : null;
    let n = action?.cells && Number.isFinite(nextRaidHitMs(action, u.x, u.y)) ? 1 : 0;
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
    return v.raidFor == null && canStart(v, now);
}
function guardsAt(u, x, y, b = occFor(u), now = S.timeMs) {
    const { b: land, entrant } = landingBoard(u, x, y, b);
    return land
        .filter(
            (v) =>
                v &&
                v.s !== u.s &&
                guardAvailable(v, now) &&
                legal(v, land).some((q) => !q.via && q.v === entrant),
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
            if (legal(u, land).some((p) => !p.via && p.v === entrant))
                covered.set(q.v.id, { x: q.x, y: q.y });
        }
    }
    return [...covered.values()].sort((a, c) => relKey(a.x, a.y, u.s) - relKey(c.x, c.y, u.s));
}
// Search legal board positions, not distance to the enemy. The moving piece's
// origin is vacated for the entire hypothetical route, so screens and blocked
// horse/elephant legs are evaluated against the correct static occupancy.
// Only the first step is committed; the next action replans on the live board.
function chooseMove(u, b, moves, escaping = false) {
    if (!moves.length) return null;
    const base = escaping ? Infinity : threats(u, b),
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
            const rank = [
                n.depth,
                n.root.risk,
                att.some((q) => q.v.t === 'k') ? 0 : 1,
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
// Impacts resolve before new moves on the same tick. Estimate from the
// current position and committed actions only, without rolling future abilities.
function attackRank(u, q, b, now) {
    const v = q.v;
    const danger = guardsAt(u, q.x, q.y, b, now).some((guard) => guard !== v);
    const ability = abilityFor(u);
    const guaranteedCrit = u.followCrit && ability.followCritPct === 100;
    const lethal =
        attackDamage(u, v, false, guaranteedCrit ? ability.critMultiplier : 1) >=
        v.hp + (v.shield || 0);
    return [
        v.t === 'k' && lethal ? 0 : 1,
        v.t === 'k' ? 0 : 1,
        danger ? 1 : 0,
        lethal ? 0 : 1,
        dist(u.x, u.y, v.x, v.y),
        v.hp,
        relKey(v.x, v.y, u.s),
    ];
}
function chooseAttack(u, att, b, now) {
    if (att.length < 2) return att[0] ?? null;
    const startMs = boundaryMs(Math.max(now, u.readyAtMs));
    let best = null,
        bestRank = null;
    for (const q of att) {
        const rank = attackRank(u, q, b, startMs);
        if (!bestRank || lex(rank, bestRank) < 0) {
            best = q;
            bestRank = rank;
        }
    }
    return best;
}
// Resolve each transition on its own simulation boundary, as in step().
export function boundaryMs(ms) {
    return TIME.tickToMs(TIME.ceilTicks(Math.max(0, Math.ceil(ms - EPS))));
}
// Ordinary attacks contact on the listed windup deadline. Distance affects
// recovery only; keep the capture and return release boundaries independent.
function recoveryMs(u, x, y, capture = false) {
    const travel = travelMs(u, x, y);
    return boundaryMs(travel) + (capture ? 120 : clamp(travel * 0.8, 140, 290));
}
function attackTiming(u, now, def = TYPES[u.t]) {
    const endMs = boundaryMs(now + def.windupMs);
    return { endMs, impactMs: endMs + (def.strikeMs ?? 0) };
}
function fitsRound(timing, now = S.timeMs, elapsed = S.elapsedMs) {
    return elapsed + boundaryMs(timing.impactMs) - now <= roundDurationMs(S.round, S.bossMode);
}
function startStrike(u, x, y, timing, details) {
    const started = startAction(u, {
        kind: u.raidFor == null ? 'attack' : 'windup',
        windupStartMs: S.timeMs,
        startMs: S.timeMs,
        fromX: u.x,
        fromY: u.y,
        toX: x,
        toY: y,
        ...timing,
        ...details,
    });
    if (started && details.via) augmentProc(u, 'steppingStone');
    if (started && details.locomotive) augmentProc(u, 'locomotive');
    return started;
}
function planRaidResponse(u, b, now, elapsed, hit, moves, startMoveMs) {
    const boss = bossFor(u.s);
    const a = boss.act;
    const hitHereMs = nextRaidHitMs(a, u.x, u.y);
    const exposed = Number.isFinite(hitHereMs);
    const strikeMs = exposed ? hitHereMs : boundaryMs(a.impactMs);
    const departure = (wave) => wave.toX !== boss.x || wave.toY !== boss.y;
    const leaving = departure(a) ? a : a.upcoming?.find(departure);
    const x = a.toX,
        y = a.toY;
    const relocating = departure(a);
    // Player hits resolve before the boss. New moves only commit after its strike.
    if (hit) {
        const timing = attackTiming(u, now);
        const impactMs = boundaryMs(timing.impactMs);
        const beforeEnd = fitsRound(timing, now, elapsed);
        if (beforeEnd && (!leaving || impactMs <= boundaryMs(leaving.impactMs))) {
            const lethal = impactMs <= strikeMs && attackDamage(u, boss) >= boss.hp + boss.shield;
            if (
                !lethal &&
                impactMs <= strikeMs &&
                abilityFor(u).locomotive &&
                ramDestination(u, boss, b)
            )
                return { kind: 'attack', q: hit, reason: '보스 공격 차단' };
            const releasedMs = boundaryMs(impactMs + recoveryMs(u, hit.x, hit.y));
            const nextMs = u.openingPending
                ? releasedMs
                : Math.max(releasedMs, boundaryMs(afterSpendMoveReadyAtMs(u)));
            const canEvadeAfter = moves.some(
                (q) =>
                    boundaryMs(nextMs + moveTimeMs(u, q)) < strikeMs &&
                    (!a.upcoming || safeRaidMove(u, q, b, a, nextMs)),
            );
            const canEvade = moves.some(
                (q) => boundaryMs(startMoveMs + moveTimeMs(u, q)) < strikeMs,
            );
            if (!exposed || lethal || !canEvade || canEvadeAfter)
                return {
                    kind: 'attack',
                    q: hit,
                    reason: lethal
                        ? '보스 마무리'
                        : exposed && moves.length
                          ? '회피 전 공격'
                          : '공격',
                };
        }
    }
    if (!moves.length || elapsed >= roundDurationMs(S.round, S.bossMode) - 180)
        return { kind: 'wait', reason: '이동 경로 없음' };
    // Only the first step must be legal now. Evaluate follow-up paths after landing.
    const future = relocating ? landingBoard(boss, x, y, b).b : b;
    if (!exposed && attacksFrom(u, future).length)
        return { kind: 'wait', reason: '보스 착지 대기' };
    const timely = exposed
        ? moves.filter(
              (q) => boundaryMs((a.upcoming ? startMoveMs : now) + moveTimeMs(u, q)) < strikeMs,
          )
        : [];
    const q = chooseMove(u, future, timely.length ? timely : moves, !!a.upcoming && exposed);
    if (q) return { kind: 'move', q, reason: exposed ? '보스 공격 회피' : '공격 위치 선점' };
    return { kind: 'wait', reason: u.t === 'k' ? '장군 위치 유지' : '공격 경로 없음 · 대기' };
}
function waitForMove(u, q, now) {
    return {
        kind: 'wait',
        q,
        reason: '이동 대기',
        remainingMs: Math.max(0, moveReadyAtMs(u) - now),
    };
}
function decide(u, b, now = S.timeMs, elapsed = S.elapsedMs, predict = true) {
    if (!idle(u)) return { kind: 'wait', reason: `${actionLabel(u.act.kind)} 중` };
    if (held(u, now)) return { kind: 'wait', reason: '피격 대기' };
    // Skip expensive searches while charging, except for the selected preview.
    if (!predict && !ready(u, now))
        return {
            kind: 'wait',
            reason: '행동 충전 중',
            remainingMs: Math.max(0, u.readyAtMs - now),
        };
    const opt = legal(u, b),
        att = opt.filter((q) => q.v && canTarget(q.v, now)),
        action = S.raid && u.raidFor == null ? bossFor(u.s)?.act : null,
        startMoveMs = action?.cells ? boundaryMs(Math.max(now, moveReadyAtMs(u))) : now,
        mov = opt.filter(
            (q) =>
                !q.v &&
                !moveReserved(b, q.x, q.y) &&
                (!action?.cells || safeRaidMove(u, q, b, action, startMoveMs)),
        ),
        hit = chooseAttack(u, att, b, now);
    if (action?.cells) {
        if (!ready(u, now))
            return { kind: 'wait', reason: '행동 충전 중', remainingMs: u.readyAtMs - now };
        const response = planRaidResponse(u, b, now, elapsed, hit, mov, startMoveMs);
        return response.kind === 'move' && !canMove(u, now)
            ? waitForMove(u, response.q, now)
            : response;
    }
    // The king makes ordinary safety moves on its own turn, not a hit reaction.
    if (
        u.t === 'k' &&
        canMove(u, now) &&
        elapsed < roundDurationMs(S.round, S.bossMode) - 180 &&
        threats(u, b) > 0
    ) {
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
        if (!fitsRound(attackTiming(u, now), now, elapsed))
            return { kind: 'wait', reason: '라운드 종료 대기' };
        return { kind: 'attack', q: hit, reason: '공격' };
    }
    if (opt.some((q) => q.v)) return { kind: 'wait', reason: '공격 기회 대기' };
    // Preserve the shared gauge when an ally is threatened and can be protected.
    // A direct attack above still has priority; an active lunge is handled in
    // planActions. The general's safety move above remains the exception.
    const protecting = protectedAllies(u, b);
    if (protecting.length)
        return {
            kind: 'wait',
            reason: '아군을 지키려고 대기 중',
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
    if (!canMove(u, now)) return waitForMove(u, q, now);
    if (elapsed >= roundDurationMs(S.round, S.bossMode) - 180)
        return { kind: 'wait', reason: '라운드 종료 대기' };
    return { kind: 'move', q, reason: '이동' };
}
function planActions(
    b = occ(),
    now = S.timeMs,
    elapsed = S.elapsedMs,
    tick = S.tick,
    predictId = null,
    priority = new Set(),
) {
    const units = b.filter((u) => u && u.raidFor == null),
        out = new Map();
    for (const u of units) out.set(u.id, decide(u, b, now, elapsed, u.id === predictId));
    // Reserve a ready protector for a committed incoming lunge before starting
    // a new action. Simultaneous fresh attacks keep their declared priority to
    // avoid cyclic cancellation; ready protectors can still hold their moves.
    const incoming = units
        .filter((u) => u.act?.kind === 'windup' || u.act?.kind === 'attack')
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
                !priority.has(v.id) &&
                !(v.t === 'k' && p.reason === '장군 안전 확보') &&
                (committed || p.kind !== 'attack')
            );
        });
        if (guard) {
            const p = out.get(guard.id);
            if (p.kind === 'move' || p.kind === 'attack')
                out.set(guard.id, {
                    kind: 'wait',
                    reason: '아군을 지키려고 대기 중',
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
            // Released targets first, then shortest movement. On ties, the initiative alternates each tick and the
            // same-side order is spatial, never based on purchase / array order.
            const byId = new Map(units.map((u) => [u.id, u]));
            ids.sort((a, b) => {
                const u = byId.get(a),
                    v = byId.get(b),
                    q = out.get(a).q;
                return (
                    Number(priority.has(b)) - Number(priority.has(a)) ||
                    dist(u.x, u.y, q.x, q.y) - dist(v.x, v.y, q.x, q.y) ||
                    (u.s === v.s
                        ? relKey(u.x, u.y, u.s) - relKey(v.x, v.y, v.s)
                        : tick % 2 === 0
                          ? u.s - v.s
                          : v.s - u.s)
                );
            });
            for (const id of ids.slice(1))
                out.set(id, { kind: 'wait', reason: '목적지가 겹쳐 대기 중' });
        }
    return out;
}
function travelMs(u, x, y) {
    return clamp(140 + Math.hypot(u.x - x, u.y - y) * 39, 180, 360);
}
function moveTimeMs(u, q) {
    return clamp(120 + Math.hypot(u.x - q.x, u.y - q.y) * 35, 150, 360);
}
function move(u, q) {
    if (!q || !canMove(u) || !inside(q.x, q.y)) return false;
    const b = occFor(u);
    if (moveReserved(b, q.x, q.y) || !safeRaidMove(u, q, b, bossFor(u.s)?.act, S.timeMs))
        return false;
    if (!legal(u, b).some((v) => !v.v && v.x === q.x && v.y === q.y)) return false;
    const ox = u.x,
        oy = u.y,
        len = moveTimeMs(u, q);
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
    return true;
}
function beginAttack(u, q) {
    if (
        !q?.v ||
        !canStart(u) ||
        !canTarget(q.v, S.timeMs) ||
        !legal(u, occFor(u)).some(
            (v) => v.v === q.v && v.x === q.x && v.y === q.y && v.via?.id === q.via?.id,
        )
    )
        return false;
    const timing = attackTiming(u, S.timeMs);
    if (!fitsRound(timing)) return false;
    const ability = abilityFor(u);
    const critical = q.via
        ? chance(ability.viaCritPct)
        : u.followCrit && chance(ability.followCritPct);
    u.followCrit = false;
    return startStrike(u, q.x, q.y, timing, {
        critical: !!critical,
        target: q.v.id,
        via: q.via ?? null,
        quake: !!ability.quakePct,
        locomotive: !!ability.locomotive,
    });
}
function fx(kind, x, y, text, s, arena, critical = false) {
    S.fx.push({
        kind,
        x,
        y,
        text,
        s,
        arena: S.raid ? arena : null,
        timeMs: S.timeMs,
        lifeMs: kind === 'trail' ? 320 : kind === 'raidGold' ? 900 : 650,
    });
    // Consumers drain after this committed operation, once the FX metadata is complete.
    emitPresentation({ kind: 'effect', effect: S.fx.at(-1), critical });
}
function augmentProc(u, augmentId, x = u.x, y = u.y) {
    recordProc(S, u, augmentId);
    fx('augmentProc', x, y, '', u.s, raidSide(u));
    Object.assign(S.fx.at(-1), { augmentId, sourceId: u.id, sourceType: u.t, sourceStar: u.star });
}
function damage(
    u,
    v,
    x,
    y,
    kind = 'hit',
    multiplier = 1,
    critical = false,
    collisionFrom = null,
    origin = collisionFrom ?? u,
) {
    const dmg = attackDamage(u, v, kind === 'counter', multiplier);
    const beforeHp = v.hp;
    const absorbed = Math.min(v.shield, dmg);
    v.shield -= absorbed;
    v.hp = Math.max(0, v.hp - (dmg - absorbed));
    v.artHitAtMs = S.timeMs;
    fx(
        kind,
        x,
        y,
        (critical ? '치명타 ' : kind === 'counter' ? '반격 ' : '') + '−' + dmg,
        v.s,
        raidSide(u),
        critical,
    );
    Object.assign(S.fx.at(-1), {
        sourceType: u.t,
        sourceId: u.id,
        sourceStar: u.star,
        critical,
        fromX: collisionFrom?.x ?? u.x,
        fromY: collisionFrom?.y ?? u.y,
        chain: !!collisionFrom,
        locomotive: !!u.act?.locomotive,
    });
    const raidGold = awardRaidDamage(v);
    if (raidGold) {
        fx('raidGold', x, y, '+' + raidGold + 'G', u.s, raidSide(u));
        Object.assign(S.fx.at(-1), { amount: raidGold, sourceId: v.id });
    }
    const rescued = v.hp === 0 && tryRescue(v);
    recordDamage(S, u, v, beforeHp, rescued, origin);
    if (rescued) {
        fx('rescue', x, y, '긴급 구조', v.s, raidSide(u));
        return { killed: false, vacated: true };
    }
    if (v.hp > 0) return { killed: false, vacated: false };
    v.dead = true;
    v.act = null;
    if (!S.raid && !v.summoned) S.stats[u.s].kills++;
    if (!v.summoned && v.raidFor == null && (!S.raid || v.t !== 'k')) S.stats[v.s].lost++;
    if (abilityFor(v).reinforcementCount && summonPawns(v).length) augmentProc(v, 'reinforcements');
    event(
        `${u.s ? '한' : '초'} ${TYPES[u.t].name} → ${TYPES[v.t].name} ${kind === 'counter' ? '반격 처치' : '처치'}`,
    );
    fx('death', x, y, '', v.s, raidSide(u));
    Object.assign(S.fx.at(-1), {
        sourceType: u.t,
        sourceId: u.id,
        sourceStar: u.star,
        art: { t: v.t, s: v.s, star: v.star, id: v.id, artFace: v.artFace ?? 0 },
    });
    if (u.act && (!collisionFrom || u.act.locomotive)) u.act.killed = true;
    if (collisionFrom && idle(u) && onBoard(u) && abilityFor(u).killReset) {
        resetCharge(u);
        u.followCrit = true;
        augmentProc(u, 'breakthrough');
    }
    for (const ally of rewardElite(u))
        fx('charge', ally.x, ally.y, '지휘 충전', ally.s, raidSide(u));
    if (S.raid && (v.raidFor != null || v.t === 'k')) finishRaid(raidSide(v), v.raidFor != null);
    else if (v.t === 'k') finish(u.s);
    return { killed: true, vacated: true };
}
function areaFx(source, kind, x, y, cells) {
    fx(kind, x, y, '', source.s, raidSide(source));
    Object.assign(S.fx.at(-1), {
        sourceType: source.t,
        sourceId: source.id,
        sourceStar: source.star,
        cells,
    });
}

function adjacent(x, y, diagonal) {
    const cells = [];
    for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
            if ((!dx && !dy) || (!diagonal && dx && dy) || !inside(x + dx, y + dy)) continue;
            cells.push([x + dx, y + dy]);
        }
    return cells;
}

// Secondary effects sample the pre-hit board. A pawn spawned by the same
// strike cannot be hit twice or become a new target for that strike.
function areaStrike(source, kind, x, y, b, ability, cells, primary) {
    const quake = kind === 'quake';
    augmentProc(source, kind, x, y);
    areaFx(source, kind, x, y, cells);
    const multiplier = (quake ? ability.quakePct : ability.judgmentPct) / 100;
    const shock = ability.shock;
    if (quake && primary && onBoard(primary))
        applyImpulse(primary, { x: 0, y: 0, z: shock.lift }, S.timeMs);
    for (const [tx, ty] of cells) {
        const v = at(b, tx, ty);
        if (!v || v === source || !exposed(v)) continue;
        if (v.s === source.s) {
            if (quake) nudge(v, tx - x, ty - y, S.timeMs);
            continue;
        }
        damage(source, v, tx, ty, 'hit', multiplier, false, null, { x, y });
        if (!battleActive(source)) return;
        if (onBoard(v)) applyImpulse(v, strikeImpulse(shock, { toX: x, toY: y }, v), S.timeMs);
    }
}

function splitShell(u, a, b, count, screen) {
    const seed = statelessRandom(S.matchSeed ^ 0x46524147, u.id);
    const points = adjacent(a.toX, a.toY, true)
        .map(([x, y], i) => ({
            x,
            y,
            v: at(b, x, y),
            rank: statelessRandom(seed, S.tick * 8 + i),
        }))
        .filter((p) => !p.v || (p.v.s !== u.s && p.v.id !== a.target));
    points.sort((p, q) => Number(!!q.v) - Number(!!p.v) || p.rank - q.rank);
    if (points.length) augmentProc(u, 'fragmentation', a.toX, a.toY);
    for (const { x, y } of points.slice(0, count))
        S.fragments.push({
            sourceId: u.id,
            side: u.s,
            excludeId: a.target,
            screen: screen ?? null,
            fromX: a.toX,
            fromY: a.toY,
            x,
            y,
            startMs: S.timeMs,
            endMs: S.timeMs + FRAGMENT_FLIGHT_MS,
        });
}

function resolveFragments() {
    if (!S.fragments.length) return;
    const due = S.fragments.filter((f) => f.endMs <= S.timeMs + EPS);
    if (!due.length) return;
    S.fragments = S.fragments.filter((f) => f.endMs > S.timeMs + EPS);
    for (const f of due) {
        const source = S.units.find((u) => u.id === f.sourceId);
        if (!battleActive(source)) continue;
        const v = at(occFor(source), f.x, f.y);
        areaFx(source, 'fragment', f.x, f.y, [[f.x, f.y]]);
        if (!v || v.s === f.side || v.id === f.excludeId || !exposed(v)) continue;
        damage(source, v, f.x, f.y, 'hit', abilityFor(source).fragmentPct / 100, false, null, {
            x: f.fromX,
            y: f.fromY,
            screen: f.screen,
        });
        if (S.phase !== 'battle') return;
        if (battleActive(source) && onBoard(v)) nudge(v, f.x - f.fromX, f.y - f.fromY, S.timeMs);
    }
}
function pierce(u, a, b, ability, origin) {
    const dx = Math.sign(a.toX - a.fromX),
        dy = Math.sign(a.toY - a.fromY);
    let remaining = ability.pierceCount;
    for (let x = a.toX + dx, y = a.toY + dy; inside(x, y); x += dx, y += dy) {
        const v = at(b, x, y);
        if (!v || v.s === u.s || !exposed(v)) continue;
        if (remaining === ability.pierceCount) augmentProc(u, 'piercing', a.toX, a.toY);
        damage(u, v, x, y, 'hit', ability.piercePct / 100, false, null, origin);
        remaining--;
        if (!battleActive(u) || remaining === 0) break;
    }
}
function counterAt(u, a, target) {
    const b = occFor(u),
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
    if (guard.t === 'c') {
        const { b: land, entrant } = landingBoard(u, a.toX, a.toY, b);
        lunge.screen = legal(guard, land).find((q) => q.v === entrant).screen;
    }
    const ability = abilityFor(guard);
    if (ability.judgmentPct) {
        lunge.contactMs = boundaryMs(S.timeMs + len);
        lunge.attackerId = u.id;
        lunge.protectedId = target?.id ?? null;
    }
    if (!startAction(guard, lunge)) return 'none';
    if (target) recordProtection(S, guard, target.id);
    if (ability.judgmentPct) return lunge;
    return counterHit(guard, u, target, lunge, ability);
}

function counterHit(guard, attacker, target, lunge, ability) {
    const { x, y } = attacker;
    recordCounter(S, guard, lunge.protectedId ?? target?.id);
    const origin = lunge.screen ? { x: guard.x, y: guard.y, screen: lunge.screen } : guard;
    const outcome = damage(
        guard,
        attacker,
        lunge.toX,
        lunge.toY,
        'counter',
        1,
        false,
        null,
        origin,
    );
    if (!battleActive(guard)) return 'killed';
    if (ability.judgmentPct) {
        S.judgments.push({
            sourceId: guard.id,
            x,
            y,
            cells: judgmentCells(x, y, ability.cross),
            startMs: S.timeMs,
            endMs: S.timeMs + JUDGMENT_DELAY_MS,
        });
    }
    const healed =
        target && onBoard(target) && healPercent(target, ability.guardHealPct || 0, guard);
    if (healed) augmentProc(guard, 'guardian', target.x, target.y);
    if (healed) fx('heal', target.x, target.y, '+' + healed, target.s, raidSide(guard));
    if (!outcome.vacated) return 'hit';
    const board = occFor(guard);
    if (!at(board, lunge.toX, lunge.toY) && !moveReserved(board, lunge.toX, lunge.toY)) {
        guard.prev = { x: guard.x, y: guard.y };
        guard.x = lunge.toX;
        guard.y = lunge.toY;
        if (lunge.contactMs !== undefined) {
            transitionAction(guard, lunge, {
                kind: 'settle',
                startMs: S.timeMs,
                endMs: boundaryMs(lunge.endMs),
                fromX: guard.x,
                fromY: guard.y,
                toX: guard.x,
                toY: guard.y,
                killed: true,
                openingReset: lunge.openingReset,
            });
        } else {
            transitionAction(guard, lunge, {
                ...lunge,
                kind: 'counterCapture',
                endMs: S.timeMs + travelMs(guard.prev, guard.x, guard.y),
            });
        }
    }
    return 'killed';
}

function resolveCounterContacts(active) {
    for (const guard of active) {
        const a = guard.act;
        if (a?.kind !== 'counter' || a.contactMs !== S.timeMs) continue;
        const attacker = get(a.attackerId);
        if (!attacker || !exposed(attacker)) continue;
        const ally = get(a.protectedId);
        counterHit(guard, attacker, ally, a, abilityFor(guard));
        if (S.phase !== 'battle') return;
    }
}
function resolveJudgments() {
    while (S.judgments.length && S.judgments[0].endMs <= S.timeMs + EPS) {
        const { sourceId, x, y, cells } = S.judgments.shift();
        // The mark survives its caster. Resolve against current occupants, not a tracked target.
        const guard = S.units.find((u) => u.id === sourceId);
        areaStrike(guard, 'judgment', x, y, occFor(guard), abilityFor(guard), cells);
        if (S.phase !== 'battle') return;
    }
}
function impact(u) {
    const a = u.act;
    if (!a || a.kind !== 'attack') return;
    const b = occFor(u);
    const landing = legal(u, b, a.via?.id).find(
        (q) =>
            q.x === a.toX &&
            q.y === a.toY &&
            (a.via ? q.via?.id === a.via.id && q.via.x === a.via.x && q.via.y === a.via.y : !q.via),
    );
    const target = landing?.v && landing.v.id === a.target && exposed(landing.v) ? landing.v : null;
    const ability = abilityFor(u);
    let vacated = false;
    if (target) {
        const multiplier = a.critical ? ability.critMultiplier : 1;
        // Resolve the screen from the same landing check as the hit; the opening one may have moved.
        const origin = landing.screen ? { x: u.x, y: u.y, screen: landing.screen } : u;
        vacated = damage(
            u,
            target,
            a.toX,
            a.toY,
            'hit',
            multiplier,
            a.critical,
            null,
            origin,
        ).vacated;
        if (!battleActive(u)) return;
        if (ability.pierceCount) pierce(u, a, b, ability, origin);
        if (!battleActive(u)) return;
    } else fx('miss', a.toX, a.toY, '빗나감', u.s, raidSide(u));
    if (ability.fragmentCount) splitShell(u, a, b, ability.fragmentCount, landing?.screen);
    if (a.quake)
        areaStrike(
            u,
            'quake',
            a.toX,
            a.toY,
            b,
            ability,
            adjacent(a.toX, a.toY, ability.diagonal),
            target,
        );
    if (!battleActive(u)) return;
    const response = target ? counterAt(u, a, target) : null;
    if (response === 'killed' || u.act !== a) {
        invalidate();
        return;
    }
    const displaced =
        target && !vacated && a.locomotive && ram(u, target, b, S.timeMs, abilityFor(u).locomotive);
    if (displaced && abilityFor(u).chainPct && !S.raid)
        S.ramChains.push({ sourceId: u.id, touched: [target.id] });
    const captured = (vacated && !a.quake && !a.via) || displaced;
    const releaseMs = S.timeMs + recoveryMs(u, a.toX, a.toY, captured);
    if (captured) {
        u.prev = { x: u.x, y: u.y };
        u.x = a.toX;
        u.y = a.toY;
        transitionAction(u, a, {
            kind: 'settle',
            locomotive: !!displaced,
            openingReset: !!a.openingReset,
            killed: !!a.killed,
            startMs: S.timeMs,
            endMs: releaseMs,
            fromX: u.x,
            fromY: u.y,
            toX: u.x,
            toY: u.y,
        });
    } else
        transitionAction(u, a, {
            kind: 'return',
            ...(response?.contactMs && { contactMs: response.contactMs }),
            via: a.via,
            quake: a.quake,
            openingReset: !!a.openingReset,
            killed: !!a.killed,
            startMs: S.timeMs,
            endMs: releaseMs,
            fromX: a.toX,
            fromY: a.toY,
            toX: u.x,
            toY: u.y,
        });
    invalidate();
}
// The current action owns the remaining hits. Interrupting or killing the boss
// replaces that action, so there is no detached timer to cancel.
function scheduleWaves(plan, firstImpactMs) {
    let impactMs = firstImpactMs;
    const upcoming = [];
    for (const wave of plan.waves.slice(1)) {
        impactMs += wave.delayMs;
        if (!fitsRound({ impactMs })) break;
        upcoming.push({
            impactMs,
            cells: wave.cells,
            pattern: wave.pattern,
            toX: wave.x,
            toY: wave.y,
            dx: wave.dx ?? 0,
            dy: wave.dy ?? 0,
        });
    }
    return { waveIndex: 0, upcoming };
}
function continueStrike(boss, action) {
    const next = action.upcoming?.[0];
    if (!next) {
        transitionAction(boss, action, null);
        return;
    }
    // Only the first strike spends charge. Rebase motion on the actual landing,
    // while the advertised cells and deadlines remain fixed.
    const now = S.timeMs;
    const launchMs = next.impactMs - raidAttack(TYPES[boss.t], next.pattern).strikeMs;
    const preparing = launchMs > now;
    const follow = {
        ...next,
        kind: preparing ? 'windup' : 'attack',
        windupStartMs: now,
        startMs: now,
        endMs: preparing ? launchMs : next.impactMs,
        fromX: boss.x,
        fromY: boss.y,
        waveIndex: action.waveIndex + 1,
        upcoming: action.upcoming.slice(1),
    };
    if (transitionAction(boss, action, follow) && follow.toX !== boss.x)
        boss.artFace = Math.sign(follow.toX - boss.x);
}
function continueShot(boss, action, hitId) {
    if (action.shot.index + 1 >= RANGED[action.shot.mode].damage.length)
        return transitionAction(boss, action, null);
    const now = S.timeMs;
    const impactMs = now + raidAttack(TYPES[boss.t], 'shot').strikeMs;
    if (!fitsRound({ impactMs })) return transitionAction(boss, action, null);
    const targets = occFor(boss).filter(
        (u) => u && u.raidFor == null && u.s === boss.raidFor && onBoard(u),
    );
    const shot = nextShot(boss, action.shot, hitId, targets);
    if (!shot) return transitionAction(boss, action, null);
    const follow = {
        kind: 'attack',
        pattern: 'shot',
        shot,
        cells: [shot.aim],
        upcoming: [],
        waveIndex: shot.index,
        fromX: boss.x,
        fromY: boss.y,
        toX: boss.x,
        toY: boss.y,
        windupStartMs: now,
        startMs: now,
        endMs: impactMs,
        impactMs,
    };
    transitionAction(boss, action, follow);
}
function resolveBossStrike(boss) {
    const a = boss.act;
    const b = occFor(boss);
    // A solo moving strike must reach its advertised landing. If a collision
    // blocks it, cancel the strike and remaining waves instead of teleporting.
    if (
        TYPES[boss.t].tactics &&
        (a.toX !== boss.x || a.toY !== boss.y) &&
        (at(b, a.toX, a.toY) || moveReserved(b, a.toX, a.toY))
    ) {
        transitionAction(boss, a, null);
        return;
    }
    // One presentation event per strike, even if every unit evades.
    // Actual HP loss and per-target hit events remain in damage().
    fx('raidImpact', a.toX, a.toY, '', boss.s, raidSide(boss));
    Object.assign(S.fx.at(-1), {
        sourceType: boss.t,
        sourceId: boss.id,
        ...(a.shot && { shot: a.shot }),
        sourceStar: boss.star,
        fromX: a.fromX,
        fromY: a.fromY,
        pattern: a.pattern,
        dx: a.dx,
        dy: a.dy,
        cells: a.cells,
        ...(a.upcoming && { waves: true, waveIndex: a.waveIndex }),
    });
    const struck = [];
    let hitId;
    for (const [index, [x, y]] of a.cells.entries()) {
        const target = at(b, x, y);
        if (target && target.raidFor == null && target.s === boss.raidFor && exposed(target)) {
            if (a.shot?.visited.includes(target.id)) continue;
            hitId = target.id;
            damage(boss, target, x, y, 'hit', rangedDamage(a.shot, index));
            if (onBoard(target)) struck.push(target);
        }
        if (!battleActive(boss)) return;
    }
    const fresh = occFor(boss);
    if (
        (!at(fresh, a.toX, a.toY) && !moveReserved(fresh, a.toX, a.toY)) ||
        (a.toX === boss.x && a.toY === boss.y)
    ) {
        boss.x = a.toX;
        boss.y = a.toY;
    }
    // Damage is resolved once on the original board, before the physical step.
    for (const target of struck)
        applyImpulse(
            target,
            strikeImpulse(raidAttack(TYPES[boss.t], a.pattern).impact, a, target),
            S.timeMs,
        );
    if (TYPES[boss.t].tactics && (boss.x !== a.toX || boss.y !== a.toY))
        transitionAction(boss, a, null);
    else if (a.shot) continueShot(boss, a, hitId);
    else continueStrike(boss, a);
}
function advanceBoss(boss) {
    if (!boss || !onBoard(boss) || !battleActive(boss)) return;
    const now = S.timeMs;
    if (
        !battleActive(boss) ||
        !canStart(boss, now) ||
        S.elapsedMs >= roundDurationMs(S.round, S.bossMode) - 180
    )
        return;
    const b = occFor(boss);
    const players = b.filter((u) => u && u.raidFor == null && u.s === boss.raidFor);
    const plan = raidPlan(boss, players, b, W, H, now);
    if (!plan) return;
    if (plan.kind === 'move') {
        if (moveReserved(b, plan.x, plan.y)) return;
        const moved = startAction(boss, {
            kind: 'move',
            startMs: now,
            endMs: now + (plan.durationMs ?? 300),
            fromX: boss.x,
            fromY: boss.y,
            toX: plan.x,
            toY: plan.y,
        });
        if (moved && TYPES[boss.t].ranged) boss.rangedReady = true;
        return;
    }
    const timing = attackTiming(boss, now, raidAttack(TYPES[boss.t], plan.pattern));
    if (!fitsRound(timing)) return;
    const started = startStrike(boss, plan.x, plan.y, timing, {
        ...(plan.shot && { shot: plan.shot, waveIndex: 0, upcoming: [] }),
        pattern: plan.pattern,
        cells: plan.cells,
        ...(plan.waves && scheduleWaves(plan, timing.impactMs)),
        dx: plan.dx ?? 0,
        dy: plan.dy ?? 0,
    });
    if (started && TYPES[boss.t].ranged) boss.rangedReady = !plan.shot;
}
// Follow actual solver contacts in order. Keep each hit's visited set in
// the match snapshot, including allies which can relay momentum without taking HP damage.
function advanceCollisions(units) {
    const nextMs = TIME.tickToMs(S.tick + 1);
    if (!S.ramChains.length) {
        advanceImpacts(units, S.timeMs, nextMs);
        return;
    }
    const contacts = [];
    advanceImpacts(units, S.timeMs, nextMs, (a, b) => contacts.push([a, b]));
    for (const chain of S.ramChains) {
        const rook = S.units.find((u) => u.id === chain.sourceId);
        for (const [a, b] of contacts) {
            const fromA = chain.touched.includes(a.id);
            if (fromA === chain.touched.includes(b.id)) continue;
            const from = fromA ? a : b,
                target = fromA ? b : a;
            if (target === rook) continue;
            chain.touched.push(target.id);
            if (!exposed(target) || target.s === rook.s) continue;
            damage(
                rook,
                target,
                target.x,
                target.y,
                'hit',
                abilityFor(rook).chainPct / 100,
                false,
                from,
            );
            if (S.phase !== 'battle') return;
        }
    }
    S.ramChains = S.ramChains.filter((chain) =>
        units.some(
            (u) =>
                (u.act?.kind === 'airborne' || u.act?.kind === 'shove') &&
                chain.touched.includes(u.id),
        ),
    );
}
const order = (a, b) =>
    a.s === b.s
        ? relKey(a.x, a.y, a.s) - relKey(b.x, b.y, b.s)
        : S.tick % 2 === 0
          ? a.s - b.s
          : b.s - a.s;
function advanceArena(units, priority) {
    const b = occ(units),
        plans = planActions(b, S.timeMs, S.elapsedMs, S.tick, null, priority);
    const players = b.filter((u) => u && u.raidFor == null).sort(order);
    // A charged recipient gets first choice on the contact tick only.
    // Recheck live actions at commitment so two opponents cannot lunge through each other.
    for (const first of [true, false]) {
        for (const u of players) {
            if (priority.has(u.id) !== first) continue;
            const p = plans.get(u.id);
            if (p.kind === 'attack') {
                if (!beginAttack(u, p.q) && canStart(u)) {
                    const alternatives = legal(u, b).filter((q) => q.v && canTarget(q.v, S.timeMs));
                    const q = chooseAttack(u, alternatives, b, S.timeMs);
                    if (q) beginAttack(u, q);
                }
            } else if (canStart(u)) u.followCrit = false;
        }
        for (const u of players) {
            const p = plans.get(u.id);
            if (priority.has(u.id) === first && p.kind === 'move') move(u, p.q);
        }
    }
    advanceCollisions(units);
}
function step() {
    if (S.phase !== 'battle') return;
    S.tick++;
    const active = allBoard().filter(battleActive);
    const previous = TIME.tickToMs(S.tick - 1);
    const priority = new Set(
        active.map((u) => pendingTarget(u, previous)).filter((id) => id != null),
    );
    for (const u of active) regenerate(u);
    releaseCompleted(active);
    resolveCounterContacts(active);
    if (S.phase !== 'battle') return;
    const impacts = active
        .filter(
            (u) =>
                u.raidFor == null && u.act?.kind === 'attack' && u.act.impactMs <= S.timeMs + EPS,
        )
        .sort((a, b) =>
            Math.abs(a.act.impactMs - b.act.impactMs) > EPS
                ? a.act.impactMs - b.act.impactMs
                : order(a, b),
        );
    for (const u of impacts) {
        if (!onBoard(u) || !battleActive(u) || u.act?.kind !== 'attack') continue;
        impact(u);
        if (S.phase !== 'battle') return;
    }
    resolveJudgments();
    if (S.phase !== 'battle') return;
    resolveFragments();
    if (S.phase !== 'battle') return;
    if (S.raid)
        for (const side of S.raid.keys()) {
            const boss = bossFor(side);
            if (
                boss?.act?.kind === 'attack' &&
                battleActive(boss) &&
                boss.act.impactMs <= S.timeMs + EPS
            )
                resolveBossStrike(boss);
        }
    arrive(active);
    for (const id of priority) {
        const u = get(id);
        if (!u || !canStart(u)) priority.delete(id);
    }
    if (S.raid) for (const side of S.raid.keys()) advanceBoss(bossFor(side));
    if (
        S.elapsedMs >= roundDurationMs(S.round, S.bossMode) - EPS ||
        S.raid?.every((arena) => arena.done)
    ) {
        endRound();
        return;
    }
    if (S.raid) {
        for (const side of S.raid.keys()) {
            if (S.raid[side].done) continue;
            advanceArena(arenaUnits(side), priority);
        }
    } else advanceArena(allBoard(), priority);
    S.fx = S.fx.filter((e) => S.timeMs - e.timeMs < e.lifeMs);
    invalidate();
}

function cdState(u, now = S.timeMs) {
    const durationMs = u.chargeDurationMs ?? actionCooldownMs(u);
    const pct = gaugePct(u, now);
    const remainingMs = u.x === null ? durationMs : Math.max(0, u.readyAtMs - now);
    const moveRemainingMs =
        u.x === null
            ? durationMs + (moveReadyAtMs(u) - u.readyAtMs)
            : Math.max(0, moveReadyAtMs(u) - now);
    const ready = remainingMs <= EPS;
    return {
        durationMs,
        remainingMs,
        moveRemainingMs,
        ready,
        moveReady: moveRemainingMs <= EPS,
        available: ready && idle(u) && !held(u, now),
        pct,
        progress: pct / MOVE_COST,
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
