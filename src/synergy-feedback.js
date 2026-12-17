import { S, localSide, observePresentation } from './game.js';
import {
    describeEffect,
    ELEMENTS,
    ELEMENT_IDS,
    synergyLevel,
    SYNERGY_THRESHOLDS,
} from './progression.js';
import { drawLabel } from './board-labels.js';
import { viewProj, unitViewScale } from './board-art.js';
import { $, viewState } from './view-state.js';
import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    gain: {
        ko: ({ name, count, effect }) => `${name} ${count}기 달성 · ${effect}`,
        en: ({ name, count, effect }) => `${name} ${count}-piece tier reached · ${effect}`,
    },
});

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const notice = document.createElement('div');
notice.className = 'synergy-gain';
notice.setAttribute('role', 'status');
notice.hidden = true;
$('synergyBar').after(notice);

let previous, placed, pulse, timer;
const FOCUS_MS = 3000;
let focus, focusTimer;

function clearFocus() {
    clearTimeout(focusTimer);
    focus = null;
    $('synergyBar').querySelector('.focused')?.classList.remove('focused');
}

export function highlightElement(id) {
    clearGain();
    clearFocus();
    focus = id;
    $('synergyBar').querySelector(`[data-element="${id}"]`)?.classList.add('focused');
    focusTimer = setTimeout(clearFocus, FOCUS_MS);
}
// Only an actual placement may increase a tier. Snapshots and replays silently
// refresh the baseline, even when their visible headcount changes.
observePresentation((event) => {
    if (event.kind === 'place' && event.side === localSide) placed = true;
    if (event.kind === 'reset' || event.kind === 'phase') {
        clearFocus();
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
    notice.textContent = M.gain({
        name: LOCALE.text(e.name),
        count: SYNERGY_THRESHOLDS[level - 1],
        effect: LOCALE.text(describeEffect(e.effect, e.values[level - 1])),
    });
    notice.style.setProperty('--element-color', e.color);
    notice.hidden = false;
    timer = setTimeout(clearGain, 1500);
}
export function drawSynergyPulse(ctx, actors, nowMs) {
    if (focus) {
        ctx.save();
        for (const { u, p } of actors) {
            if (u.s !== localSide || u.element !== focus || u.raidFor != null) continue;
            const at = viewProj(p.x, p.y);
            const radius = 33 * unitViewScale(p.y);
            ctx.beginPath();
            ctx.ellipse(at.x, at.y - 14 - p.z, radius, radius * 0.87);
            ctx.strokeStyle = '#432c43';
            ctx.lineWidth = 9;
            ctx.stroke();
            ctx.strokeStyle = ELEMENTS[focus].color;
            ctx.lineWidth = 5;
            ctx.stroke();
            drawLabel(
                ELEMENTS[focus].glyph,
                at.x + radius * 0.73,
                at.y - 14 - p.z - radius * 0.65,
                21,
                ELEMENTS[focus].color,
                { stroke: '#402b40', strokeWidth: 5, weight: 900 },
            );
        }
        ctx.restore();
    }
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
