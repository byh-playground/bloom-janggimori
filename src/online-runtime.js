import { MultiplayerController } from '../vendor/multiplayer.js';
import { hashBytes } from '../vendor/deterministic.js';
import { S, TICK_RATE, TIME, dirty, invalidate, withoutPresentation } from './game.js';
import { flushSound, resetSoundPresentation } from './sound.js';
import { switchArena } from './runtime.js';
import { drawBoard } from './render.js';
import { startSession, renderUI } from './ui.js';
import { $, viewState } from './view-state.js';
import { NETWORK_VERSION, RECONNECT_MS } from './online-config.js';
import {
    matchAdapter,
    encodeCommand,
    MAX_COMMAND_BYTES,
    MAX_SNAPSHOT_BYTES,
} from './online-model.js';
import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    mainMenu: { ko: '메인으로', en: 'Main Menu' },
    reconnectFailed: {
        ko: '상대와 다시 연결하지 못했어요.',
        en: 'Could not reconnect to your opponent.',
    },
    peerLeft: { ko: '상대가 대전에서 나갔어요.', en: 'Your opponent left the match.' },
    copyConnection: { ko: '연결 정보 복사', en: 'Copy Connection Info' },
    copied: { ko: '복사 완료', en: 'Copied' },
    syncError: {
        ko: '동기화 오류로 대전을 계속할 수 없어요.',
        en: 'A sync error ended the match.',
    },
    reconnectTimeout: {
        ko: '다시 연결할 수 있는 시간이 지났어요.',
        en: 'The reconnection window has expired.',
    },
    matchEnded: { ko: '대전 종료', en: 'Match Ended' },
    checkingConnection: { ko: '연결 확인 중', en: 'Checking Connection' },
    preparingField: { ko: '두 사람의 전장을 준비하고 있어요.', en: 'Preparing the battlefield.' },
    reconnecting: {
        ko: ({ n }) => `다시 연결하는 중 · ${n}초 남음`,
        en: ({ n }) => `Reconnecting · ${n}s left`,
    },
});

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const neutral = Uint8Array.of(0);

export async function startOnlineRuntime(room, { autoMatch = false } = {}) {
    const screen = $('gameScreen');
    switchArena(false);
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
        setTimeout(() => {
            dispose();
            viewState.returnHome(again && autoMatch);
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
        againLabel: autoMatch ? $('connectionRetry').textContent : M.mainMenu(),
    };

    let unsubscribeRoom;
    let unsubscribeApp;
    startSession(() => loop?.resetTiming(), {
        seed,
        side: role === 'host' ? 0 : 1,
        online: controls,
    });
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
            if (event.state === 'failed') fail(M.reconnectFailed());
            invalidate();
        }
    });
    unsubscribeApp = room.app.subscribe((bytes) => {
        if (decoder.decode(bytes) === 'leave' && S.phase !== 'end') fail(M.peerLeft());
    });
    window.addEventListener('pagehide', dispose, { once: true });
    dialog.oncancel = (event) => event.preventDefault();
    $('connectionCopy').textContent = M.copyConnection();
    $('connectionDiagnostics').hidden = true;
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
            $('connectionCopy').textContent = M.copied();
        } catch {
            $('connectionDiagnostics').hidden = false;
            $('connectionDiagnostics').value = data;
            $('connectionDiagnostics').select();
        }
    };

    function presentConnection() {
        if (session.failure) fail(M.syncError());
        if (room.state === 'failed') fail(M.reconnectFailed());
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
            fail(M.reconnectTimeout());
        }
        $('connectionTitle').textContent = failure ? M.matchEnded() : M.checkingConnection();
        $('connectionMessage').textContent =
            failure ||
            (phase === 'syncing'
                ? M.preparingField()
                : M.reconnecting({
                      n: Math.max(
                          0,
                          Math.ceil((RECONNECT_MS - (performance.now() - interruptedAt)) / 1000),
                      ),
                  }));
        $('connectionRetry').hidden = !failure || !autoMatch;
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
            fail(M.syncError());
            presentConnection();
            console.error(error);
        },
    });
    presentConnection();
    loop.start();
    return { room, session, dispose };
}
