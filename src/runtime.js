import { createLoop } from '../vendor/simloop.js';
import { S, TICK_RATE, TIME, dirty } from './game.js';
import { step } from './combat.js';
import { drawBoard, initRenderer } from './render.js';
import { initUI, renderUI, updateDeployment } from './ui.js';
import { initShowcase, updateShowcase, showcasePaused } from './showcase.js';
import { viewState } from './view-state.js';
import { flushSound } from './sound.js';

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
const showcase = new URLSearchParams(location.search).has('showcase');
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
try {
    await initRenderer();
    initUI(() => loop.resetTiming());
    if (showcase) initShowcase(() => loop.resetTiming());
    loop.start();
} catch (error) {
    const status = document.getElementById('renderStatus');
    status.textContent =
        'WebGL 2 그래픽을 시작할 수 없습니다. 그래픽 가속을 확인한 뒤 다시 열어 주세요.';
    status.hidden = false;
    document.getElementById('start').disabled = true;
    console.error(error);
}
