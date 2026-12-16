import { S, localSide, observePresentation } from './game.js';
import {
    describeEffect,
    ELEMENTS,
    ELEMENT_IDS,
    synergyLevel,
    SYNERGY_THRESHOLDS,
} from './progression.js';
import { viewProj, unitViewScale } from './board-art.js';
import { $, viewState } from './view-state.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const notice = document.createElement('div');
notice.className = 'synergy-gain';
notice.setAttribute('role', 'status');
notice.hidden = true;
$('synergyBar').after(notice);

let previous, placed, pulse, timer;
// Only an actual placement may increase a tier. Snapshots and replays silently
// refresh the baseline, even when their visible headcount changes.
observePresentation((event) => {
    if (event.kind === 'place' && event.side === localSide) placed = true;
    if (event.kind === 'reset' || event.kind === 'phase') {
        placed = false;
        previous = null;
        clearGain();
    }
});
function clearGain() {
    clearTimeout(timer);
    notice.hidden = true;
    pulse = null;
}
export function updateSynergyFeedback(counts) {
    const before = previous;
    previous = counts;
    const announced = placed;
    placed = false;
    if (pulse && (S.phase !== 'shop' || pulse.level !== synergyLevel(counts[pulse.id])))
        clearGain();
    if (
        !before ||
        !announced ||
        S.phase !== 'shop' ||
        document.body.classList.contains('showcase-mode')
    )
        return;
    const id = ELEMENT_IDS.find((key) => synergyLevel(counts[key]) > synergyLevel(before[key]));
    if (!id) return;
    const e = ELEMENTS[id];
    const level = synergyLevel(counts[id]);
    clearGain();
    pulse = { id, level, startMs: viewState.frameTimeMs };
    notice.textContent =
        e.name +
        ' ' +
        SYNERGY_THRESHOLDS[level - 1] +
        '기 달성 · ' +
        describeEffect(e.effect, e.values[level - 1]);
    notice.style.setProperty('--element-color', e.color);
    notice.hidden = false;
    timer = setTimeout(clearGain, 1500);
}
export function drawSynergyPulse(ctx, actors, nowMs) {
    if (!pulse || S.phase !== 'shop' || reduced.matches) return;
    const t = (nowMs - pulse.startMs) / 820;
    if (t < 0 || t >= 1) return;
    ctx.save();
    ctx.strokeStyle = ELEMENTS[pulse.id].color;
    ctx.globalAlpha = 1 - t * t;
    ctx.lineWidth = 5;
    for (const { u, p } of actors) {
        if (u.s !== localSide || u.element !== pulse.id || u.raidFor != null || u.summoned)
            continue;
        const at = viewProj(p.x, p.y);
        const radius = (20 + t * 13) * unitViewScale(p.y);
        ctx.beginPath();
        ctx.ellipse(at.x, at.y - 12, radius, radius * 0.84);
        ctx.stroke();
    }
    ctx.restore();
}
