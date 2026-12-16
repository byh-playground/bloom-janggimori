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

const versionMismatch = '게임 버전이 서로 달라요. 두 분 모두 새로고침해 주세요.';
const retryMatch = '상대를 찾지 못했어요. 다시 시도해 주세요.';
const queue = { url: MATCHMAKING_URL, gameCode: GAME_CODE, version: NETWORK_VERSION };

export function createOnlineLobby() {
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
        $('queuePresence').textContent = '매칭 상태 확인 중…';
        try {
            const state = await checkOneToOneQueue({ ...queue, signal: controller.signal });
            if (!controller.signal.aborted)
                $('queuePresence').textContent = {
                    waiting: '대기 중인 상대가 있어요.',
                    empty: '지금은 대기 중인 사람이 없어요. ‘자동 매칭’으로 상대를 찾아보세요.',
                    unknown: '지금은 대기 중인 사람이 있는지 알 수 없어요.',
                }[state];
        } catch {
            // Cancellation is not a queue result.
        }
    }
    function showIdle(message = '상대를 자동으로 찾거나 친구와 대전해 보세요.') {
        $('onlineLobbyStatus').textContent = message;
        $('onlineChoices').hidden = false;
        $('onlineInvite').hidden = true;
        $('onlineCancel').textContent = '닫기';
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
                $('onlineLobbyStatus').textContent = '친구 초대 링크를 복사했어요.';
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
            $('onlineLobbyStatus').textContent = '4자리 방 코드를 입력하세요.';
            return;
        }
        stopPresence();
        const current = { controller: new AbortController(), room: null };
        attempt = current;
        $('onlineChoices').hidden = true;
        $('onlineInvite').hidden = true;
        $('onlineCancel').textContent = '취소';
        $('onlineLobbyStatus').textContent =
            kind === 'auto' ? '상대 찾는 중…' : '친구 대전 준비 중…';
        try {
            const invite =
                kind === 'auto'
                    ? await findOneToOneRoom({
                          ...queue,
                          signal: current.controller.signal,
                          onQueued() {
                              if (attempt === current)
                                  $('onlineLobbyStatus').textContent = '상대를 기다리고 있어요…';
                          },
                      })
                    : {
                          role: kind === 'host' ? 'host' : 'join',
                          room: kind === 'join' ? code : undefined,
                          namespace: FRIEND_NAMESPACE,
                          version: NETWORK_VERSION,
                      };
            if (attempt !== current) return;
            $('onlineLobbyStatus').textContent = '상대와 연결 중…';
            const room = await createNostrRoom({
                ...ROOM_OPTIONS,
                ...invite,
                signal: current.controller.signal,
                timeoutMs: kind === 'host' ? 100_000 : 25_000,
                onStatus(event) {
                    if (attempt !== current) return;
                    if (event.type === 'version-mismatch')
                        $('onlineLobbyStatus').textContent = versionMismatch;
                },
            });
            if (attempt !== current) {
                room.close();
                return;
            }
            current.room = room;
            if (kind === 'host') {
                showInvite(room.room);
                $('onlineLobbyStatus').textContent = '친구가 들어오기를 기다리고 있어요.';
            }
            await room.opened;
            if (attempt !== current) return;
            attempt = null;
            stopPresence();
            dialog.close();
            try {
                await startOnlineRuntime(room, { autoMatch: kind === 'auto' });
            } catch (error) {
                room.close();
                viewState.returnHome();
                throw error;
            }
        } catch (error) {
            current.room?.close();
            if (attempt !== current && current.controller.signal.aborted) return;
            if (attempt && attempt !== current) return;
            attempt = null;
            if (!dialog.open) dialog.showModal();
            const message = {
                'queue-timeout': retryMatch,
                'client-timeout': retryMatch,
                'version-mismatch': versionMismatch,
                'room-in-use': '이미 사용 중인 방 코드예요. 방을 다시 만들어 주세요.',
                'peer-left': '상대가 나갔어요. 다른 상대를 찾아보세요.',
                timeout:
                    kind === 'join'
                        ? '상대와 연결하지 못했어요. 방 코드와 인터넷 연결을 확인해 주세요.'
                        : '상대와 연결하지 못했어요. 인터넷 연결을 확인해 주세요.',
            }[error?.code];
            showIdle(
                message ?? '온라인 대전을 시작할 수 없어요. 다시 시도하거나 AI와 대전해 보세요.',
            );
            console.warn('Online connection failed:', error?.code ?? error?.name);
        }
    }
    $('onlineFind').onclick = () => void start('auto');
    $('onlineHost').onclick = () => void start('host');
    $('onlineJoin').onclick = () => void start('join');
    $('onlineCancel').onclick = cancel;
    dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        cancel();
    });
    window.addEventListener('pagehide', cancel, { once: true });

    return {
        open({ code = '', auto = false } = {}) {
            if (dialog.open) return;
            $('onlineCode').value = code;
            dialog.showModal();
            showIdle();
            if (auto) void start('auto');
        },
    };
}
