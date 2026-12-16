import { RANGED } from './raid-ranged.js';
import { S, clamp, raidSide, ATTACK_COST, MOVE_COST } from './game.js';
import { actionLabel, boundaryMs, cdState } from './combat.js';

// Use the same simulation boundary for the pose, trail and gauge.
export function actionPhase(a, timeMs) {
    const endMs = boundaryMs(a.endMs);
    // Stay at the strike point through the guard's impact without extending recovery.
    if (a.kind === 'return' && a.contactMs !== undefined) {
        if (timeMs <= a.contactMs) return 0;
        return clamp((timeMs - a.contactMs) / Math.max(1, endMs - a.contactMs), 0, 1);
    }
    // The lunge reaches its apex on the authoritative contact tick.
    if (a.kind === 'counter' && a.contactMs !== undefined) {
        if (timeMs <= a.contactMs)
            return 0.5 * clamp((timeMs - a.startMs) / (a.contactMs - a.startMs), 0, 1);
        return 0.5 + 0.5 * clamp((timeMs - a.contactMs) / (endMs - a.contactMs), 0, 1);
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

export function actionDisplay(u, timeMs = S.timeMs) {
    if (actionEnded(u)) return { label: '전투 종료', ended: true, progress: 0, color: '#a6b9be' };
    const a = u.act;
    if (!a) {
        const cd = cdState(u, timeMs);
        return {
            ...cd,
            label:
                cd.ready && !cd.available
                    ? '피격 대기'
                    : cd.moveReady
                      ? '이동 가능'
                      : cd.ready
                        ? '공격 가능'
                        : '충전 중',
            color: cd.moveReady ? '#83c9ff' : cd.ready ? '#65e6ae' : '#f5b24d',
        };
    }
    if (a.kind === 'windup' || a.kind === 'attack') {
        const endMs = boundaryMs(a.impactMs);
        const durationMs = endMs - a.windupStartMs;
        const remainingMs = Math.max(0, endMs - timeMs);
        return {
            label: a.shot
                ? RANGED[a.shot.mode].name
                : a.upcoming && (a.upcoming.length || a.waveIndex)
                  ? a.waveIndex + 1 + '/' + (a.waveIndex + a.upcoming.length + 1) + '타'
                  : a.pattern === 'sweep'
                    ? '반원 휩쓸기'
                    : a.pattern === 'shot'
                      ? '이동 사격'
                      : a.pattern === 'melee'
                        ? '근접 타격'
                        : a.kind === 'windup'
                          ? '공격 준비'
                          : '공격 중',
            cast: true,
            progress: clamp(1 - remainingMs / durationMs, 0, 1),
            remainingMs,
            color: '#ff6552',
        };
    }
    if (a.kind === 'airborne')
        return {
            label: '공중',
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
        label: actionLabel(a.kind) + ' 중',
        progress: actionPhase(a, timeMs),
        remainingMs: Math.max(0, boundaryMs(a.endMs) - timeMs),
        color: moving ? '#67c8ff' : '#ff7866',
    };
}

export const secondsLeft = (ms) => (Math.ceil(ms / 100 - 1e-8) / 10).toFixed(1) + '초';
