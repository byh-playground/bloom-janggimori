import { S, TYPES, clamp, raidSide } from './game.js';
import { actionLabel, boundaryMs, cdState, raidImpactMs } from './combat.js';

// Use the same simulation boundary for the pose, trail and gauge.
export function actionPhase(a, timeMs) {
    return clamp((timeMs - a.startMs) / (boundaryMs(a.endMs) - a.startMs), 0, 1);
}

export function actionDisplay(u, timeMs = S.timeMs) {
    if (S.phase === 'battle' && S.raid?.[raidSide(u)].done)
        return { label: '전투 종료', progress: 0, color: '#a6b9be' };
    const a = u.act;
    if (!a) {
        const cd = cdState(u);
        const remainingMs = Math.max(0, cd.remainingMs - (timeMs - S.timeMs));
        const progress = cd.ready
            ? 1
            : clamp(cd.progress + (timeMs - S.timeMs) / cd.durationMs, 0, 1);
        return {
            label: '행동 게이지',
            progress,
            remainingMs,
            available: cd.available,
            color: cd.available ? '#65e6ae' : '#f5b24d',
        };
    }
    if (a.kind === 'raidWindup' || a.kind === 'raidStrike') {
        const endMs = raidImpactMs(u);
        const { windupMs, strikeMs } = TYPES[u.t];
        const remainingMs = Math.max(0, endMs - timeMs);
        return {
            label: a.kind === 'raidWindup' ? '공격 시전' : '타격 중',
            cast: true,
            progress: clamp(1 - remainingMs / (windupMs + strikeMs), 0, 1),
            remainingMs,
            color: '#ff6552',
        };
    }
    const moving = a.kind === 'move' || a.kind === 'return' || a.kind === 'settle';
    return {
        label: actionLabel(a.kind) + ' 중',
        progress: actionPhase(a, timeMs),
        remainingMs: Math.max(0, boundaryMs(a.endMs) - timeMs),
        color: moving ? '#67c8ff' : '#ff7866',
    };
}

export const secondsLeft = (ms) => (Math.ceil(ms / 100 - 1e-8) / 10).toFixed(1) + '초';
