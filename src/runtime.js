import { createLoop } from '../vendor/simloop.js';
import { S, TICK_RATE, TIME, dirty } from './game.js';
import { step } from './combat.js';
import { drawBoard } from './render.js';
import { initUI, renderUI } from './ui.js';
import { viewState } from './view-state.js';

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
        return { status: 'advanced', tick: S.tick };
    },
};
const loop = createLoop({
    session,
    canAdvance: () => S.phase === 'battle',
    render({ alpha, frameTimeMs }) {
        viewState.frameTimeMs = frameTimeMs ?? 0;
        viewState.offsetMs =
            S.phase === 'battle' ? Math.min(1, alpha * viewState.speed) * TIME.stepMs : 0;
        drawBoard();
        if (dirty) renderUI();
    },
});
initUI(() => loop.resetTiming());
loop.start();
