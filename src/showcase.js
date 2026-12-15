import { S, reset, unit, place, startBattle } from './game.js';
import { ELEMENT_IDS } from './progression.js';
import { startRound } from './ui.js';
import { viewState } from './view-state.js';

// Isolated iframe: the same game model, fixed tick loop and PBR renderer as play.
const SCENES = [
    {
        seed: 11,
        units: [
            ['p', 0, 1, 3, 5],
            ['h', 0, 1, 5, 6],
            ['r', 0, 1, 2, 6],
            ['p', 1, 1, 3, 4],
            ['h', 1, 1, 5, 3],
            ['r', 1, 1, 6, 3],
        ],
        deploy: true,
    },
    {
        seed: 22,
        units: [
            ['r', 0, 1, 2, 5],
            ['p', 0, 1, 4, 5],
            ['c', 0, 1, 4, 7],
            ['r', 1, 1, 2, 2],
            ['p', 1, 1, 4, 3],
            ['h', 1, 1, 5, 4],
        ],
        deploy: false,
    },
    {
        seed: 33,
        units: [
            ['h', 0, 2, 2, 5],
            ['r', 0, 2, 4, 5],
            ['g', 0, 1, 4, 7],
            ['h', 1, 2, 6, 4],
            ['r', 1, 2, 4, 4],
            ['g', 1, 1, 4, 2],
        ],
        deploy: false,
    },
];
// Leave time for the new first-action charge and the actual battle to be seen.
const sceneDurationMs = 4000;
let current = -1;
let sceneTimeMs = 0;
let previousMs = 0;
let resetTiming;
let reducedMotion = false;

function loadScene(index) {
    const scene = SCENES[index];
    reset(scene.seed, { round: 4 }); // The menu showcases PvP; actual matches begin with PvE.
    S.units = S.units.filter((u) => u.t === 'k');
    viewState.deployment = null;
    for (const [i, [type, side, star, x, y]] of scene.units.entries()) {
        const u = unit(type, side, star, null, null, ELEMENT_IDS[(i + index) % ELEMENT_IDS.length]);
        S.units.push(u);
        if (scene.deploy) place(u, x, y);
        else {
            u.x = x;
            u.y = y;
        }
    }
    if (!reducedMotion) {
        if (scene.deploy) startRound();
        else startBattle();
    }
    resetTiming();
}
export function initShowcase(resetClock) {
    resetTiming = resetClock;
    reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    current = 0;
    sceneTimeMs = 0;
    previousMs = performance.now();
    loadScene(reducedMotion ? 1 : current);
}
export function showcasePaused() {
    return !!window.frameElement?.ownerDocument.querySelector('dialog[open]');
}
export function updateShowcase(nowMs, paused) {
    if (current < 0) return;
    const dtMs = nowMs - previousMs;
    previousMs = nowMs;
    if (document.hidden || reducedMotion || paused) return;
    sceneTimeMs += Math.min(dtMs, 100);
    if (sceneTimeMs < sceneDurationMs) return;
    sceneTimeMs = 0;
    current = (current + 1) % SCENES.length;
    loadScene(current);
}
