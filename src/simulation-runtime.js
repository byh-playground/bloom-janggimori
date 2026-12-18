import { createLoop } from '../vendor/simloop.js';
import { MultiplayerController } from '../vendor/multiplayer.js';
import { createSimulationPacketTransport } from '../vendor/simulation-host.js';
import {
    S,
    TICK_RATE,
    reset,
    beginDeployment,
    startBattle,
    deploymentDurationMs,
    applyShopCommand,
    dirty,
    consumeDirty,
    msg,
    say,
    observePresentation,
    withoutPresentation,
    setLocalSide,
    projectMatch,
} from './game.js';
import { step } from './combat.js';
import { setLocale } from './i18n.js';
import { setupShowcase } from './showcase-scenes.js';
import { publishPresentation } from './simulation-frame.js';
import { NETWORK_VERSION } from './online-config.js';
import {
    matchAdapter,
    encodeCommand,
    MAX_COMMAND_BYTES,
    MAX_SNAPSHOT_BYTES,
} from './online-model.js';

const neutral = Uint8Array.of(0);

// Solo, raid, showcase and lockstep use the same authority. Browser DOM, audio,
// GPU and the WebRTC carrier are the window's responsibilities.
export function createSimulationRuntime(io, init) {
    let paused = false;
    let speed = 1;
    let deployAtMs = null;
    let commandId = null;
    let sampleNeeded = true;
    let revision = 0;
    let schedule;
    let session;
    const online = init.mode === 'online';
    const side = init.role === 'guest' ? 1 : 0;
    const unsubscribe = observePresentation((event) => {
        io.emit({ type: 'effect', event });
    });
    const report = (type, reason = '') => io.emit({ type: 'diagnostic', event: { type, reason } });
    const link = online
        ? createSimulationPacketTransport({
              id: init.linkId,
              post: (packet) => io.emit({ type: 'network', packet }),
          })
        : null;
    function ackAndProject() {
        if (!online) return;
        const applied = session.getCommandSequences();
        if (commandId && applied[init.role] >= commandId.sequence) {
            // A recovered snapshot can acknowledge the sequence without replaying
            // this command locally. Do not fabricate a gameplay result in that case.
            io.emit({ type: 'command-result', id: commandId.id, accepted: commandId.accepted });
            commandId = null;
        }
        const status = session.status;
        const key = status + ':' + session.tick + ':' + link.state;
        if (statusKey !== key || session.failure) {
            statusKey = key;
            io.emit({
                type: 'session',
                status,
                tick: session.tick,
                failure: Boolean(session.failure),
            });
        }
    }
    function resetLocal(seed, bossMode) {
        deployAtMs = null;
        reset(seed, { bossMode });
        schedule?.resetTiming();
        sampleNeeded = true;
        revision++;
    }
    function publish() {
        if (!dirty && !sampleNeeded) return;
        if (
            publishPresentation(io, {
                revision,
                state: projectMatch(),
                message: msg,
                atMs: performance.timeOrigin + performance.now(),
            })
        ) {
            sampleNeeded = false;
            consumeDirty();
        }
    }
    setLocale(init.language);
    let statusKey = null;
    reset(init.seed, { online, bossMode: init.mode === 'raid' });
    setLocalSide(side);
    if (online) {
        const controller = new MultiplayerController({
            protocol: NETWORK_VERSION,
            tickRate: TICK_RATE,
            topology: 'peer-lockstep',
            lockstep: { maxCommandBytes: MAX_COMMAND_BYTES, maxSnapshotBytes: MAX_SNAPSHOT_BYTES },
        });
        session = controller.createPeerSession({
            localPlayerId: init.role,
            sessionId: init.sessionId,
            seed: init.seed,
            inputSize: neutral.length,
            link,
            adapter: {
                ...matchAdapter,
                step(frame) {
                    if (frame.resimulating || frame.maintenance || frame.predicted) {
                        return withoutPresentation(() => matchAdapter.step(frame));
                    }
                    return matchAdapter.step(frame, (role, sequence, accepted) => {
                        if (role === init.role && commandId?.sequence === sequence)
                            commandId.accepted = accepted;
                    });
                },
                load(bytes, context) {
                    matchAdapter.load(bytes, context);
                    if (!context?.maintenance) io.emit({ type: 'sound-reset' });
                },
            },
            onEvent(event) {
                report(event.type, event.reason ?? event.code ?? '');
            },
        });
        schedule = controller.createPeerLoop({
            session,
            getInput: () => neutral,
            canAdvance: () => !paused && link.state === 'open',
            onAdvance: (result) => {
                if (result.status === 'advanced') ackAndProject();
            },
            render: () => {
                ackAndProject();
                publish();
            },
            onError(error) {
                io.emit({ type: 'fatal', reason: error.message });
            },
        });
    } else {
        const local = {
            profile: { tickRate: TICK_RATE, maxCatchupSteps: 20 },
            inputSize: 0,
            closed: false,
            resimulating: false,
            get pace() {
                return 1 / speed;
            },
            poll() {},
            releaseInput() {},
            advance() {
                step();
                sampleNeeded = true;
                return { status: 'advanced', tick: S.tick };
            },
        };
        schedule = createLoop({
            session: local,
            canAdvance: () => !paused && S.phase === 'battle',
            render() {
                if (!paused && deployAtMs !== null && performance.now() >= deployAtMs) {
                    deployAtMs = null;
                    startBattle();
                    schedule.resetTiming();
                    sampleNeeded = true;
                }
                publish();
            },
            onError(error) {
                io.emit({ type: 'fatal', reason: error.message });
            },
        });
        if (init.mode === 'preview') {
            setupShowcase(init.reducedMotion ? 1 : 0, init.reducedMotion);
            if (S.phase === 'deploy') deployAtMs = performance.now() + deploymentDurationMs;
        }
    }
    schedule.start();
    publish();
    return {
        command(message) {
            const { type } = message;
            if (type === 'network') {
                const oldState = link?.state;
                link?.receive(message.packet);
                if (oldState !== link?.state) schedule.resetTiming();
            } else if (type === 'language') {
                // Not a network command: presentation language cannot change lockstep state.
                setLocale(message.language);
                say('');
                publish();
            } else if (type === 'clock') {
                if (paused !== message.paused || speed !== message.speed) schedule.resetTiming();
                if (!online && deployAtMs !== null && paused !== message.paused) {
                    deployAtMs = message.paused
                        ? deployAtMs - performance.now()
                        : deployAtMs + performance.now();
                }
                paused = message.paused;
                speed = message.speed;
            } else if (type === 'scene' && init.mode === 'preview') {
                setupShowcase(message.index, false);
                deployAtMs = S.phase === 'deploy' ? performance.now() + deploymentDurationMs : null;
                schedule.resetTiming();
                sampleNeeded = true;
                revision++;
            } else if (type === 'restart' && !online && init.mode !== 'preview') {
                resetLocal(message.seed, init.mode === 'raid');
            } else if (type === 'command') {
                let accepted = false;
                if (online) {
                    if (session.status === 'running' && !commandId && !session.failure) {
                        try {
                            commandId = {
                                id: message.id,
                                sequence: session.queueCommand(encodeCommand(message.command)),
                            };
                            return;
                        } catch (error) {
                            report('command-rejected', error.name);
                        }
                    }
                } else {
                    const command = message.command;
                    accepted =
                        command.kind === 'start'
                            ? command.round === S.round && beginDeployment()
                            : applyShopCommand(0, command);
                    if (accepted && command.kind === 'start') {
                        deployAtMs = performance.now() + deploymentDurationMs;
                        schedule.resetTiming();
                    }
                }
                publish();
                io.emit({ type: 'command-result', id: message.id, accepted });
            }
        },
        close() {
            schedule.stop();
            session?.close();
            link?.close();
            unsubscribe();
        },
    };
}
