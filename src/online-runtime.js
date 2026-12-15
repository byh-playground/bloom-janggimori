import { MultiplayerController } from '../vendor/multiplayer.js';
import { hashBytes } from '../vendor/deterministic.js';
import { S, TICK_RATE, TIME, dirty, invalidate, withoutPresentation } from './game.js';
import { flushSound, resetSoundPresentation } from './sound.js';
import { drawBoard, initRenderer } from './render.js';
import { initUI, renderUI } from './ui.js';
import { $, viewState } from './view-state.js';
import { NETWORK_VERSION, RECONNECT_MS } from './online-config.js';
import {
    matchAdapter,
    encodeCommand,
    MAX_COMMAND_BYTES,
    MAX_SNAPSHOT_BYTES,
} from './online-model.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const neutral = Uint8Array.of(0);

export async function startOnlineRuntime(room, { autoMatch = false } = {}) {
    const screen = $('gameScreen');
    $('showcaseHost').replaceChildren();
    $('mainMenu').hidden = true;
    screen.hidden = false;
    screen.inert = false;
    try {
        await initRenderer();
    } catch (error) {
        room.close();
        screen.hidden = true;
        $('mainMenu').hidden = false;
        throw error;
    }

    const role = room.localPlayerId === 'a' ? 'host' : 'guest';
    const seed = hashBytes(encoder.encode(room.sessionId)) || 1;
    const controller = new MultiplayerController({
        protocol: NETWORK_VERSION,
        tickRate: TICK_RATE,
        topology: 'peer-lockstep',
        lockstep: {
            maxCommandBytes: MAX_COMMAND_BYTES,
            maxSnapshotBytes: MAX_SNAPSHOT_BYTES,
        },
    });
    const dialog = $('connectionDialog');
    let session;
    let loop;
    let pendingSequence = null;
    let disposed = false;
    let failure = '';
    let interruptedAt = null;
    let lastPhase = '';
    const events = [];
    const record = (type, reason = '') => {
        events.push({
            type,
            reason: String(reason).slice(0, 100),
            atMs: Math.round(performance.now()),
        });
        if (events.length > 64) events.shift();
    };
    const fail = (reason) => {
        if (disposed || failure) return;
        failure = reason;
        record('failed', reason);
        invalidate();
    };
    const healthy = () =>
        !disposed && !failure && room.state === 'open' && session?.status === 'running';

    function dispose() {
        if (disposed) return;
        disposed = true;
        loop?.stop();
        session?.close();
        unsubscribeRoom?.();
        unsubscribeApp?.();
        room.close();
        resetSoundPresentation();
        window.removeEventListener('pagehide', dispose);
    }
    function leave(again = false) {
        if (disposed || screen.inert) return;
        // Reliable app channel carries intentional leave, not a fabricated battle win.
        room.app.send(encoder.encode('leave'));
        screen.inert = true;
        const destination = location.pathname + (again && autoMatch ? '?match=1' : '');
        setTimeout(() => {
            dispose();
            location.assign(destination);
        }, 150);
    }
    const controls = {
        canInput: () => healthy() && pendingSequence === null,
        submit(command) {
            if (!controls.canInput()) return false;
            try {
                pendingSequence = session.queueCommand(encodeCommand(command));
                invalidate();
                return true;
            } catch (error) {
                record('command-rejected', error?.name);
                return false;
            }
        },
        exit: () => leave(),
        again: () => leave(true),
    };

    let unsubscribeRoom;
    let unsubscribeApp;
    initUI(() => loop?.resetTiming(), { seed, side: role === 'host' ? 0 : 1, online: controls });
    session = controller.createPeerSession({
        localPlayerId: role,
        sessionId: room.sessionId,
        seed,
        inputSize: neutral.length,
        adapter: {
            ...matchAdapter,
            step(frame) {
                if (frame.resimulating || frame.maintenance || frame.predicted)
                    return withoutPresentation(() => matchAdapter.step(frame));
                return matchAdapter.step(frame);
            },
            load(bytes, context) {
                matchAdapter.load(bytes, context);
                if (!context?.maintenance) resetSoundPresentation();
            },
        },
        link: room.transport,
        onEvent(event) {
            record(event.type, event.reason ?? event.code ?? '');
        },
    });

    unsubscribeRoom = room.subscribe((event) => {
        if (event.type === 'state') {
            record('room-' + event.state, event.reason);
            loop?.resetTiming();
            if (event.state === 'failed') fail('상대와 연결을 복구하지 못했어요.');
            invalidate();
        }
    });
    unsubscribeApp = room.app.subscribe((bytes) => {
        if (decoder.decode(bytes) === 'leave' && S.phase !== 'end')
            fail('상대가 대전에서 나갔어요.');
    });
    window.addEventListener('pagehide', dispose, { once: true });
    dialog.addEventListener('cancel', (event) => event.preventDefault());
    $('connectionExit').onclick = () => leave();
    $('connectionRetry').onclick = () => leave(true);
    $('connectionCopy').onclick = async () => {
        const data = JSON.stringify(
            {
                version: NETWORK_VERSION,
                role,
                room: room.room,
                state: room.state,
                session: session.status,
                round: S.round,
                tick: session.tick,
                events,
            },
            null,
            2,
        );
        try {
            await navigator.clipboard.writeText(data);
            $('connectionCopy').textContent = '복사 완료';
        } catch {
            $('connectionDiagnostics').hidden = false;
            $('connectionDiagnostics').value = data;
            $('connectionDiagnostics').select();
        }
    };

    function presentConnection() {
        if (session.failure) fail('동기화 오류로 대전을 계속할 수 없어요.');
        if (room.state === 'failed') fail('상대와 연결을 복구하지 못했어요.');
        const connected = healthy();
        if (connected) interruptedAt = null;
        else if (interruptedAt === null) interruptedAt = performance.now();
        const phase = failure
            ? 'failed'
            : connected
              ? 'playing'
              : session.tick
                ? 'reconnecting'
                : 'syncing';
        if (phase !== lastPhase) {
            lastPhase = phase;
            invalidate();
        }
        if (phase === 'playing') {
            if (dialog.open) dialog.close();
            return;
        }
        if (!failure && performance.now() - interruptedAt >= RECONNECT_MS) {
            fail('연결 복구 시간이 초과되었어요.');
        }
        $('connectionTitle').textContent = failure ? '대전 연결 종료' : '연결 확인 중';
        $('connectionMessage').textContent =
            failure ||
            (phase === 'syncing'
                ? '상대와 같은 전장 상태를 준비하고 있어요.'
                : `재연결 중 · ${Math.max(0, Math.ceil((RECONNECT_MS - (performance.now() - interruptedAt)) / 1000))}초`);
        $('connectionRetry').hidden = !failure;
        if (!dialog.open) dialog.showModal();
    }

    loop = controller.createPeerLoop({
        session,
        getInput: () => neutral,
        canAdvance: () => !disposed && !failure && room.state === 'open' && !document.hidden,
        onAdvance(result) {
            flushSound(result.status === 'advanced' && healthy() && !session.resimulating);
            if (
                result.status === 'advanced' &&
                pendingSequence !== null &&
                session.getCommandSequences()[role] >= pendingSequence
            ) {
                pendingSequence = null;
                invalidate();
            }
        },
        render({ alpha, frameTimeMs }) {
            presentConnection();
            viewState.frameTimeMs = frameTimeMs ?? 0;
            viewState.offsetMs =
                healthy() && S.phase === 'battle' ? Math.min(1, alpha) * TIME.stepMs : 0;
            drawBoard();
            if (dirty) renderUI();
        },
        onError(error) {
            record('runtime-error', error?.name);
            fail('동기화 오류로 대전을 계속할 수 없어요.');
            presentConnection();
            console.error(error);
        },
    });
    presentConnection();
    loop.start();
    return { room, session, dispose };
}
