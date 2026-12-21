import { createNostrRoom, findOneToOneRoom, checkOneToOneQueue } from '../vendor/transport.js';
import {
    GAME_CODE,
    NETWORK_VERSION,
    MATCHMAKING_URL,
    FRIEND_NAMESPACE,
    ROOM_OPTIONS,
} from './online-config.js';
import { $, viewState } from './view-state.js';
import { startOnlineRuntime } from './online-runtime.js';
import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    versionMismatch: {
        ko: '게임 버전이 서로 달라요. 두 분 모두 새로고침해 주세요.',
        en: 'Your game versions differ. Both players, please refresh.',
    },
    retryMatch: {
        ko: '상대를 찾지 못했어요. 다시 시도해 주세요.',
        en: 'Could not find an opponent. Please try again.',
    },
    checkingQueue: { ko: '매칭 상태 확인 중…', en: 'Checking matchmaking…' },
    queueWaiting: { ko: '대기 중인 상대가 있어요.', en: 'An opponent is waiting.' },
    queueEmpty: {
        ko: '지금은 대기 중인 사람이 없어요. ‘자동 매칭’으로 상대를 찾아보세요.',
        en: 'No one is waiting right now. Try Auto Match to find an opponent.',
    },
    queueUnknown: {
        ko: '지금은 대기 중인 사람이 있는지 알 수 없어요.',
        en: 'Cannot tell if anyone is waiting right now.',
    },
    idle: {
        ko: '상대를 자동으로 찾거나 친구와 대전해 보세요.',
        en: 'Find an opponent automatically or play a friend.',
    },
    close: { ko: '닫기', en: 'Close' },
    inviteCopied: { ko: '친구 초대 링크를 복사했어요.', en: 'Friend invite link copied.' },
    enterCode: { ko: '4자리 방 코드를 입력하세요.', en: 'Enter the 4-digit room code.' },
    cancel: { ko: '취소', en: 'Cancel' },
    findingOpponent: { ko: '상대 찾는 중…', en: 'Finding an opponent…' },
    preparingFriend: { ko: '친구 대전 준비 중…', en: 'Preparing friend match…' },
    waitingOpponent: { ko: '상대를 기다리고 있어요…', en: 'Waiting for an opponent…' },
    connecting: { ko: '상대와 연결 중…', en: 'Connecting to opponent…' },
    waitingFriend: {
        ko: '친구가 들어오기를 기다리고 있어요.',
        en: 'Waiting for your friend to join.',
    },
    roomInUse: {
        ko: '이미 사용 중인 방 코드예요. 방을 다시 만들어 주세요.',
        en: 'That room code is already in use. Please create a new room.',
    },
    peerLeft: {
        ko: '상대가 나갔어요. 다른 상대를 찾아보세요.',
        en: 'Your opponent left. Please find another opponent.',
    },
    connectFailedCode: {
        ko: '상대와 연결하지 못했어요. 방 코드와 인터넷 연결을 확인해 주세요.',
        en: 'Could not connect. Check the room code and your internet connection.',
    },
    connectFailed: {
        ko: '상대와 연결하지 못했어요. 인터넷 연결을 확인해 주세요.',
        en: 'Could not connect. Check your internet connection.',
    },
    startFailed: {
        ko: '온라인 대전을 시작할 수 없어요. 다시 시도하거나 AI와 대전해 보세요.',
        en: 'Could not start the online match. Try again or play the AI.',
    },
});

const queue = { url: MATCHMAKING_URL, gameCode: GAME_CODE, version: NETWORK_VERSION };

export function createOnlineLobby(connection) {
    let runtime;
    const dialog = $('onlineLobby');
    let attempt = null;
    let presence = null;

    function stopPresence() {
        presence?.abort();
        presence = null;
    }
    async function probe() {
        stopPresence();
        const controller = new AbortController();
        presence = controller;
        $('queuePresence').textContent = M.checkingQueue();
        try {
            const state = await checkOneToOneQueue({ ...queue, signal: controller.signal });
            if (!controller.signal.aborted)
                $('queuePresence').textContent = {
                    waiting: M.queueWaiting(),
                    empty: M.queueEmpty(),
                    unknown: M.queueUnknown(),
                }[state];
        } catch {
            // Cancellation is not a queue result.
        }
    }
    function showIdle(message = M.idle()) {
        $('onlineLobbyStatus').textContent = message;
        $('onlineChoices').hidden = false;
        $('onlineInvite').hidden = true;
        $('onlineCancel').textContent = M.close();
        if (dialog.open) void probe();
    }
    function cancel() {
        stopPresence();
        const previous = attempt;
        attempt = null;
        previous?.controller.abort();
        previous?.room?.close();
        if (dialog.open) dialog.close();
    }
    function showInvite(code) {
        $('onlineInvite').hidden = false;
        $('onlineRoomCode').textContent = code;
        $('onlineCopyInvite').onclick = async () => {
            const url = new URL(location.pathname, location.origin);
            url.searchParams.set('room', code);
            try {
                await navigator.clipboard.writeText(url.href);
                $('onlineLobbyStatus').textContent = M.inviteCopied();
            } catch {
                $('onlineInviteLink').hidden = false;
                $('onlineInviteLink').value = url.href;
                $('onlineInviteLink').select();
            }
        };
    }
    async function start(kind) {
        if (attempt) return;
        const code = $('onlineCode').value.trim();
        if (kind === 'join' && !/^\d{4}$/.test(code)) {
            $('onlineLobbyStatus').textContent = M.enterCode();
            return;
        }
        stopPresence();
        const entry = { requestedAtMs: performance.now(), kind };
        const current = { controller: new AbortController(), room: null };
        attempt = current;
        $('onlineChoices').hidden = true;
        $('onlineInvite').hidden = true;
        $('onlineCancel').textContent = M.cancel();
        $('onlineLobbyStatus').textContent =
            kind === 'auto' ? M.findingOpponent() : M.preparingFriend();
        try {
            const invite =
                kind === 'party'
                    ? { ...connection.duel(), version: NETWORK_VERSION }
                    : kind === 'auto'
                      ? await findOneToOneRoom({
                            ...queue,
                            signal: current.controller.signal,
                            onQueued() {
                                if (attempt === current)
                                    $('onlineLobbyStatus').textContent = M.waitingOpponent();
                            },
                        })
                      : {
                            role: kind === 'host' ? 'host' : 'join',
                            room: kind === 'join' ? code : undefined,
                            namespace: FRIEND_NAMESPACE,
                            version: NETWORK_VERSION,
                        };
            if (attempt !== current) return;
            entry.signalingAtMs = performance.now();
            $('onlineLobbyStatus').textContent = M.connecting();
            const room = await createNostrRoom({
                ...ROOM_OPTIONS,
                ...invite,
                signal: current.controller.signal,
                timeoutMs: kind === 'host' ? 100_000 : 25_000,
                onStatus(event) {
                    if (attempt !== current) return;
                    if (event.type === 'version-mismatch')
                        $('onlineLobbyStatus').textContent = M.versionMismatch();
                },
            });
            if (attempt !== current) {
                room.close();
                return;
            }
            current.room = room;
            entry.roomCreatedAtMs = performance.now();
            if (kind === 'host') {
                showInvite(room.room);
                $('onlineLobbyStatus').textContent = M.waitingFriend();
            }
            await room.opened;
            entry.rtcOpenAtMs = performance.now();
            if (attempt !== current) return;
            attempt = null;
            stopPresence();
            dialog.close();
            try {
                runtime = await startOnlineRuntime(room, {
                    autoMatch: kind === 'auto',
                    entry,
                    party: kind === 'party' ? connection : null,
                });
                if (connection?.signal.aborted) runtime?.dispose();
            } catch (error) {
                room.close();
                if (!connection) viewState.returnHome();
                throw error;
            }
        } catch (error) {
            current.room?.close();
            if (attempt !== current && current.controller.signal.aborted) return;
            if (attempt && attempt !== current) return;
            attempt = null;
            if (kind === 'party') {
                if (!connection.signal.aborted) throw error;
                return;
            }
            if (!dialog.open) dialog.showModal();
            const message = {
                'queue-timeout': M.retryMatch(),
                'client-timeout': M.retryMatch(),
                'version-mismatch': M.versionMismatch(),
                'room-in-use': M.roomInUse(),
                'peer-left': M.peerLeft(),
                timeout: kind === 'join' ? M.connectFailedCode() : M.connectFailed(),
            }[error?.code];
            showIdle(message ?? M.startFailed());
            console.warn('Online connection failed:', error?.code ?? error?.name);
        }
    }
    $('onlineFind').onclick = () => void start('auto');
    $('onlineHost').onclick = () => void start('host');
    $('onlineJoin').onclick = () => void start('join');
    function leaveLobby() {
        cancel();
        if (connection) void connection.requestReturn();
    }
    $('onlineCancel').onclick = leaveLobby;
    dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        leaveLobby();
    });
    window.addEventListener('pagehide', cancel, { once: true });

    return {
        duel: () => start('party'),
        dispose() {
            cancel();
            return runtime?.dispose();
        },
        open({ code = '', auto = false } = {}) {
            if (dialog.open) return;
            $('onlineCode').value = code;
            dialog.showModal();
            showIdle();
            if (auto) void start('auto');
        },
    };
}
