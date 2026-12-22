// Leave time for the new first-action charge and the actual battle to be seen.
const sceneDurationMs = 4000;
let current = -1;
let sceneTimeMs = 0;
let previousMs = 0;
let changeScene;
let reducedMotion = false;

export function initShowcase(sendScene) {
    changeScene = sendScene;
    reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    current = 0;
    sceneTimeMs = 0;
    previousMs = performance.now();
}
export function showcasePaused() {
    return (
        !!document.querySelector('dialog[open]') ||
        document.documentElement.dataset.showcasePaused === '1'
    );
}
export function updateShowcase(nowMs, paused) {
    if (current < 0) return;
    const dtMs = nowMs - previousMs;
    previousMs = nowMs;
    if (document.hidden || reducedMotion || paused) return;
    sceneTimeMs += Math.min(dtMs, 100);
    if (sceneTimeMs < sceneDurationMs) return;
    sceneTimeMs = 0;
    current = (current + 1) % 3;
    changeScene(current);
}
