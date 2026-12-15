import { S } from './game.js';
import { $ } from './view-state.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const overlay = $('endOverlay');
const durationMs = 500;
let active = false;
let startMs = 0;
let showing = false;

function reveal() {
    showing = false;
    overlay.classList.remove('finish-focus');
}

$('skipFinish').onclick = reveal;

// Sample on the display clock. Online state restoration can replace a report
// during the same end screen, so only entering that screen starts the effect.
export function finishFocus() {
    const finish = S.phase === 'end' && S.lastRound?.finish;
    if (!finish) {
        if (showing) reveal();
        active = false;
        return null;
    }
    const nowMs = performance.now();
    if (!active) {
        active = true;
        startMs = nowMs;
        showing = !reduced.matches;
        overlay.classList.toggle('finish-focus', showing);
    }
    if (!showing) return null;
    const ageMs = nowMs - startMs;
    if (ageMs >= durationMs || reduced.matches) {
        reveal();
        return null;
    }
    return { finish, ageMs, progress: ageMs / durationMs };
}
