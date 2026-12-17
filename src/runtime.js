import { createLoop } from '../vendor/simloop.js';
import { S, TICK_RATE, TIME, dirty } from './game.js';
import { step } from './combat.js';
import { drawBoard, configureArenaCamera } from './render.js';
import { startSession, renderUI, updateDeployment } from './ui.js';
import { initShowcase, updateShowcase, showcasePaused } from './showcase.js';
import { $, viewState } from './view-state.js';
import { flushSound, resetSoundPresentation } from './sound.js';

// GameKit owns wall-clock scheduling. This local session only advances the game model.
const session = {
    profile: { tickRate: TICK_RATE, maxCatchupSteps: 20 },
    inputSize: 0,
    closed: false,
    resimulating: false,
    get pace() {
        return 1 / viewState.speed;
    },
    poll() {},
    releaseInput() {},
    advance() {
        step();
        flushSound();
        return { status: 'advanced', tick: S.tick };
    },
};
let showcase = false;
const loop = createLoop({
    session,
    canAdvance: () =>
        S.phase === 'battle' &&
        !document.hidden &&
        !document.getElementById('help').open &&
        !(showcase && showcasePaused()),
    render({ alpha, frameTimeMs }) {
        const nowMs = performance.now();
        if (showcase) {
            const paused = showcasePaused();
            updateShowcase(nowMs, paused);
            if (paused) {
                const deployment = viewState.deployment;
                if (deployment) deployment.startedMs = nowMs - deployment.elapsedMs;
                return;
            }
        }
        updateDeployment(nowMs);
        flushSound();
        viewState.frameTimeMs = frameTimeMs ?? 0;
        viewState.offsetMs =
            S.phase === 'battle' ? Math.min(1, alpha * viewState.speed) * TIME.stepMs : 0;
        drawBoard();
        if (dirty) renderUI();
    },
});
// The menu preview and every match share the same canvas and GPU resources.
export function switchArena(preview) {
    loop.stop();
    showcase = preview;
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    const screen = $('gameScreen');
    document.body.classList.toggle('showcase-mode', preview);
    $('mainMenu').hidden = !preview;
    if (preview) $('showcaseHost').append(screen);
    else $('mainMenu').after(screen);
    screen.hidden = false;
    screen.inert = preview;
    if (preview && matchMedia('(hover: hover)').matches)
        $('menuStart').focus({ preventScroll: true });
    configureArenaCamera(preview);
}
export function startLocal(preview, bossMode = false) {
    switchArena(preview);
    if (preview) resetSoundPresentation();
    startSession(() => loop.resetTiming(), { bossMode });
    if (preview) initShowcase(() => loop.resetTiming());
    drawBoard();
    loop.start();
}
