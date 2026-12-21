import { bindSimulationPacketTransport } from './simulation-assets.js';
import { hashBytes } from '../vendor/deterministic.js';
import { S, TICK_RATE, invalidate, emitPresentation } from './game.js';
import { launchSimulation, stopSimulation, switchArena } from './runtime.js';
import { $, viewState } from './view-state.js';
import { NETWORK_VERSION, RECONNECT_MS } from './online-config.js';
import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    mainMenu: { ko: '메인으로', en: 'Main Menu' },
    hall: { ko: '대기방으로', en: 'Return to hall' },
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

export async function startOnlineRuntime(room, { autoMatch = false, entry = {}, party } = {}) {
    let announced = false;
    const screen = $('gameScreen');
    const dialog = $('connectionDialog');
    const timing = { ...entry, runtimeAtMs: performance.now() };
    $('connectionTitle').textContent = M.checkingConnection();
    $('connectionMessage').textContent = M.preparingField();
    $('connectionRetry').hidden = true;
    $('connectionExit').disabled = true;
    $('connectionCopy').disabled = true;
    dialog.oncancel = (event) => event.preventDefault();
    if (!dialog.open) dialog.showModal();
    const epoch = await switchArena(false, dialog);
    if (epoch === null) {
        if (dialog.open) dialog.close();
        room.close();
        return null;
    }
    timing.arenaAtMs = performance.now();
    const role = room.localPlayerId === 'a' ? 'host' : 'guest';
    const seed = hashBytes(encoder.encode(room.sessionId)) || 1;
    const session = {
        status: 'connecting',
        tick: 0,
        failure: false,
        profile: { tickRate: TICK_RATE },
    };
    const linkId = room.sessionId + ':' + role;
    let host;
    let network;
    let count = 0;
    let pending = 0;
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
        if (party && !announced) void party.requestReturn();
        invalidate();
    };
    const healthy = () =>
        !disposed && !failure && room.state === 'open' && session?.status === 'running';

    function dispose() {
        if (disposed) return;
        disposed = true;
        network?.close();
        const closing = stopSimulation(epoch);
        unsubscribeRoom?.();
        unsubscribeApp?.();
        room.close();
        window.removeEventListener('pagehide', dispose);
        return closing;
    }
    function leave(again = false) {
        if (disposed || screen.inert) return;
        // Reliable app channel carries intentional leave, not a fabricated battle win.
        room.app.send(encoder.encode('leave'));
        screen.inert = true;
        setTimeout(async () => {
            await dispose();
            viewState.returnHome(again && autoMatch);
        }, 150);
    }
    const controls = {
        canInput: () => healthy() && !pending,
        submit(command) {
            if (!controls.canInput()) return false;
            try {
                const id = ++count;
                if (!host?.send({ type: 'command', id, command })) return false;
                pending = id;
                invalidate();
                return true;
            } catch (error) {
                record('command-rejected', error?.name);
                return false;
            }
        },
        exit: () => leave(),
        again: () => leave(true),
        againLabel: party ? M.hall() : autoMatch ? $('connectionRetry').textContent : M.mainMenu(),
    };

    let unsubscribeRoom;
    let unsubscribeApp;
    unsubscribeRoom = room.subscribe((event) => {
        if (event.type === 'state') {
            record('room-' + event.state, event.reason);
            if (event.state === 'failed') fail(M.reconnectFailed());
            invalidate();
        }
    });
    unsubscribeApp = room.app.subscribe((bytes) => {
        if (decoder.decode(bytes) === 'leave' && S.phase !== 'end') fail(M.peerLeft());
    });
    window.addEventListener('pagehide', dispose, { once: true });
    $('connectionExit').disabled = false;
    $('connectionCopy').disabled = false;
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
                entry: Object.fromEntries(
                    Object.entries(timing).map(([key, value]) => [
                        key,
                        typeof value === 'number'
                            ? Math.round(value - (timing.requestedAtMs ?? timing.runtimeAtMs))
                            : value,
                    ]),
                ),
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
            if (party && !announced && session.tick > 0) {
                announced = true;
                party.ready();
            }
            timing.inputEnabledAtMs ??= performance.now();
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

    try {
        const runtime = await launchSimulation(
            epoch,
            { mode: 'online', role, seed, sessionId: room.sessionId, linkId },
            {
                online: controls,
                submit: (command) => controls.submit(command),
                onHost(simulationHost) {
                    timing.authorityAtMs = performance.now();
                    host = simulationHost;
                    network = bindSimulationPacketTransport({
                        id: linkId,
                        transport: room.transport,
                        post: (packet) => host.send({ type: 'network', packet }),
                        onError: () => fail(M.syncError()),
                    });
                },
                present() {
                    timing.firstFrameAtMs ??= performance.now();
                    presentConnection();
                },
                onError(error) {
                    record('runtime-error', error.name);
                    fail(M.syncError());
                },
                onEvent(event) {
                    if (event.type === 'network') network?.receive(event.packet);
                    else if (event.type === 'session') {
                        if (event.status !== session.status) invalidate();
                        Object.assign(session, event);
                        if (event.tick > 0) timing.firstConfirmedTickAtMs ??= performance.now();
                    } else if (event.type === 'diagnostic')
                        record(event.event.type, event.event.reason);
                    else if (event.type === 'command-result' && event.id === pending) {
                        pending = 0;
                        invalidate();
                        if (event.accepted === false)
                            emitPresentation({ kind: 'denied', side: role === 'host' ? 0 : 1 });
                    }
                },
            },
        );
        if (!runtime) {
            dispose();
            return null;
        }
    } catch (error) {
        if (dialog.open) dialog.close();
        dispose();
        throw error;
    }
    return { room, session, dispose };
}
