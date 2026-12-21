import {
    S,
    TIME,
    dirty,
    invalidate,
    emitPresentation,
    applyMatchProjection,
    deploymentDurationMs,
    say,
} from './game.js';
import { drawBoard, configureArenaCamera, clearPreview } from './render.js';
import { startSession, renderUI } from './ui.js';
import { initShowcase, updateShowcase, showcasePaused } from './showcase.js';
import { $, viewState } from './view-state.js';
import { flushSound, resetSoundPresentation } from './sound.js';
import { LOCALE } from './i18n.js';
import { DeploymentDisplay } from './deployment-display.js';
import { createSimulationHost, runtimeModuleUrl, workerUrl } from './simulation-assets.js';
import { readPresentation, SIMULATION_FRAME_BYTES } from './simulation-frame.js';

let current;
let generation = 0;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
export function updateSimulationLanguage(language) {
    say('');
    current?.host?.send({ type: 'language', language });
}

export async function stopSimulation(expectedEpoch = generation) {
    if (expectedEpoch !== generation) return;
    const running = current;
    current = null;
    generation++;
    if (!running) return;
    cancelAnimationFrame(running.frame);
    running.cleanup?.();
    return running.host?.close();
}

// The menu preview and every match share the same canvas and GPU resources.
export async function switchArena(preview, retainedDialog = null) {
    const stopped = stopSimulation();
    const nextEpoch = generation;
    for (const dialog of document.querySelectorAll('dialog[open]')) {
        if (dialog !== retainedDialog) dialog.close();
    }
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
    // Lay out the live board while the stopped preview acknowledges shutdown.
    await stopped;
    return generation === nextEpoch ? nextEpoch : null;
}

export async function launchSimulation(epoch, init, hooks = {}) {
    if (epoch !== generation) return null;
    const running = {
        host: null,
        frame: 0,
        received: null,
        paused: null,
        speed: 1,
        language: LOCALE.locale,
    };
    current = running;
    const preview = init.mode === 'preview';
    const online = init.mode === 'online';
    let revision = -1;
    let message = null;
    function consume() {
        running.host.readFrame((bytes) => {
            const frame = readPresentation(bytes);
            const nextMessage = message !== frame.message ? frame.message : null;
            message = frame.message;
            applyMatchProjection(frame.state, nextMessage, revision !== frame.revision);
            revision = frame.revision;
            running.received = frame;
        });
    }
    const sendClock = () => {
        // A presentation overlay (or merely switching tabs) cannot pause the peer.
        const paused =
            !online && (document.hidden || (preview ? showcasePaused() : $('help').open));
        if (paused === running.paused && viewState.speed === running.speed) return;
        running.paused = paused;
        running.speed = viewState.speed;
        running.host.send({ type: 'clock', paused, speed: running.speed });
    };
    try {
        const host = await createSimulationHost({
            runtimeModuleUrl,
            workerUrl,
            frameBytes: SIMULATION_FRAME_BYTES,
            init: { ...init, language: running.language, reducedMotion: reducedMotion.matches },
            onEvent(event) {
                if (epoch !== generation) return;
                if (event.type === 'effect') {
                    emitPresentation(event.event);
                    // Effects travel separately from state frames; without this
                    // a merge effect collected after the frame was consumed
                    // would wait for the next dirty render (next action).
                    invalidate();
                } else if (event.type === 'sound-reset') resetSoundPresentation();
                else if (event.type === 'fatal') hooks.onError?.(new Error(event.reason));
                else hooks.onEvent?.(event);
            },
            onError(error) {
                if (epoch === generation) hooks.onError?.(error);
            },
        });
        if (epoch !== generation) {
            await host.close();
            return null;
        }
        running.host = host;
        hooks.onHost?.(host);
        if (running.language !== LOCALE.locale)
            host.send({ type: 'language', language: LOCALE.locale });
        sendClock();
        document.addEventListener('visibilitychange', sendClock);
        running.cleanup = () => document.removeEventListener('visibilitychange', sendClock);
        const deadlineMs = performance.now() + 4000;
        while (!running.received && epoch === generation && performance.now() < deadlineMs) {
            consume();
            if (!running.received) await new Promise((resolve) => setTimeout(resolve, 10));
        }
        if (epoch !== generation) return null;
        if (!running.received) throw new Error('GameKit did not publish an initial frame');
        if (preview) initShowcase((index) => host.send({ type: 'scene', index }));
        if (!hooks.showcaseOnly)
            startSession(sendClock, {
                ...hooks,
                hostMode: host.mode,
                side: init.role === 'guest' ? 1 : 0,
                bossMode: init.mode === 'raid',
            });
        function draw(now = performance.now()) {
            if (epoch !== generation) return;
            consume();
            sendClock();
            if (S.phase !== 'deploy') viewState.deployment = null;
            else if (viewState.deployment?.round !== S.round) {
                viewState.hover = null;
                clearPreview();
                viewState.deployment = new DeploymentDisplay(S.round, deploymentDurationMs);
            }
            hooks.present?.();
            if (preview) updateShowcase(now, running.paused);
            if (!(preview && running.paused)) {
                const lagMs = Math.max(0, performance.timeOrigin + now - running.received.atMs);
                viewState.frameTimeMs = now;
                viewState.offsetMs =
                    S.phase === 'battle' && !running.paused
                        ? Math.min(TIME.stepMs, lagMs * running.speed)
                        : 0;
                if (!running.paused) {
                    const deploy = viewState.deployment;
                    if (S.online) deploy?.advanceConfirmed(S.deployElapsedMs, now, TIME.stepMs);
                    else deploy?.advanceLocal(now - (running.lastDraw ?? now));
                }
                if (!hooks.showcaseOnly) flushSound();
                drawBoard();
                if (dirty && !hooks.showcaseOnly) renderUI();
            }
            running.lastDraw = now;
            running.frame = requestAnimationFrame(draw);
        }
        draw();
        return host;
    } catch (error) {
        if (epoch === generation) await stopSimulation();
        throw error;
    }
}

export async function startLocal(preview, bossMode = false, tutorial) {
    const epoch = await switchArena(preview);
    if (epoch === null) return null;
    resetSoundPresentation();
    let pending = 0;
    let count = 0;
    const host = await launchSimulation(
        epoch,
        { mode: preview ? 'preview' : bossMode ? 'raid' : 'solo', seed: Date.now() >>> 0 },
        {
            tutorial,
            submit(command) {
                if (preview || pending || !current?.host) return false;
                const id = ++count;
                if (!current.host.send({ type: 'command', id, command })) return false;
                pending = id;
                return true;
            },
            restart() {
                current?.host?.send({ type: 'restart', seed: Date.now() >>> 0 });
            },
            onEvent({ type, id, accepted }) {
                if (type !== 'command-result' || id !== pending) return;
                pending = 0;
                if (!accepted) emitPresentation({ kind: 'denied', side: 0 });
            },
            onError(error) {
                console.error('Simulation runtime:', error);
            },
        },
    );
    return host;
}
