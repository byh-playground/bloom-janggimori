import { motion } from './strike.js';
import { RANGED } from './raid-ranged.js';
import { S, clamp, raidSide, ATTACK_COST, MOVE_COST } from './game.js';
import { actionLabel, boundaryMs, cdState } from './combat.js';
import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    hitCount: {
        ko: ({ n, total }) => `${n}/${total}타`,
        en: ({ n, total }) => `Hit ${n}/${total}`,
    },
    sweep: { ko: '반원 휩쓸기', en: 'Arc Sweep' },
    shot: { ko: '이동 사격', en: 'Moving Shot' },
    melee: { ko: '근접 타격', en: 'Melee Strike' },
    windup: { ko: '공격 준비', en: 'Preparing Attack' },
    attacking: { ko: '공격 중', en: 'Attacking' },
    battleOver: { ko: '전투 종료', en: 'Battle Over' },
    hitWait: { ko: '피격 대기', en: 'Awaiting Hit' },
    canMove: { ko: '이동 가능', en: 'Can Move' },
    canAttack: { ko: '공격 가능', en: 'Can Attack' },
    charging: { ko: '충전 중', en: 'Charging' },
    airborne: { ko: '공중', en: 'Airborne' },
    inProgress: { ko: ({ action }) => `${action} 중`, en: ({ action }) => action },
    seconds: { ko: ({ n }) => `${n}초`, en: ({ n }) => `${n}s` },
});
const t = (v) => (typeof v === 'string' ? v : LOCALE.text(v));

// Use the same simulation boundary for the pose, trail and gauge.
export function actionPhase(action, timeMs) {
    const a = motion(action, S.timeMs);
    const endMs = boundaryMs(a.endMs);
    // Stay at the strike point through the guard's impact without extending recovery.
    if (a.kind === 'return' && a.resumeMs !== undefined) {
        if (timeMs <= a.resumeMs) return 0;
        return clamp((timeMs - a.resumeMs) / Math.max(1, endMs - a.resumeMs), 0, 1);
    }
    // The lunge reaches its apex on the authoritative contact tick.
    if (a.kind === 'counter' && a.hitMs > a.startMs) {
        if (timeMs <= a.hitMs)
            return 0.5 * clamp((timeMs - a.startMs) / (a.hitMs - a.startMs), 0, 1);
        return 0.5 + 0.5 * clamp((timeMs - a.hitMs) / (endMs - a.hitMs), 0, 1);
    }
    return clamp((timeMs - a.startMs) / (endMs - a.startMs), 0, 1);
}

export function gaugeLabel(pct) {
    // Rounding a nearly-ready value must never imply an available action.
    const maximum =
        pct < ATTACK_COST ? ATTACK_COST - 1 : pct < MOVE_COST ? MOVE_COST - 1 : MOVE_COST;
    return Math.min(maximum, Math.round(pct)) + '%';
}

export const actionEnded = (u) => S.phase === 'battle' && S.raid?.[raidSide(u)].done;

function strikeLabel({ kind, pattern, projectile, sequence }) {
    if (projectile) return t(RANGED[pattern].name);
    if (sequence?.type === 'fixed' && (sequence.index || sequence.remaining.length)) {
        const number = sequence.index + 1;
        return M.hitCount({ n: number, total: number + sequence.remaining.length });
    }
    if (pattern === 'sweep') return M.sweep();
    if (pattern === 'shot') return M.shot();
    if (pattern === 'melee') return M.melee();
    return kind === 'windup' ? M.windup() : M.attacking();
}

export function actionDisplay(u, timeMs = S.timeMs) {
    if (actionEnded(u))
        return { label: M.battleOver(), ended: true, progress: 0, color: '#a6b9be' };
    const a = motion(u.act, S.timeMs);
    if (!a) {
        const cd = cdState(u, timeMs);
        return {
            ...cd,
            label:
                cd.ready && !cd.available
                    ? M.hitWait()
                    : cd.moveReady
                      ? M.canMove()
                      : cd.ready
                        ? M.canAttack()
                        : M.charging(),
            color: cd.moveReady ? '#83c9ff' : cd.ready ? '#65e6ae' : '#f5b24d',
        };
    }
    if (a.kind === 'windup' || a.kind === 'attack') {
        const endMs = boundaryMs(a.hitMs);
        const durationMs = endMs - u.act.startMs;
        const remainingMs = Math.max(0, endMs - timeMs);
        return {
            label: strikeLabel(a),
            cast: true,
            progress: clamp(1 - remainingMs / durationMs, 0, 1),
            remainingMs,
            color: '#ff6552',
        };
    }
    if (a.kind === 'airborne')
        return {
            label: M.airborne(),
            progress: actionPhase(a, timeMs),
            remainingMs: Math.max(0, a.endMs - timeMs),
            color: '#9dc7ff',
        };
    const moving =
        a.kind === 'summon' ||
        a.kind === 'shove' ||
        a.kind === 'recover' ||
        a.kind === 'move' ||
        a.kind === 'return' ||
        a.kind === 'settle';
    return {
        label: M.inProgress({ action: actionLabel(a.kind) }),
        progress: actionPhase(a, timeMs),
        remainingMs: Math.max(0, boundaryMs(a.endMs) - timeMs),
        color: moving ? '#67c8ff' : '#ff7866',
    };
}

export const secondsLeft = (ms) => M.seconds({ n: (Math.ceil(ms / 100 - 1e-8) / 10).toFixed(1) });
