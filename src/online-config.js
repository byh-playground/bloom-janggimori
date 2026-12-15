// Same queue and RTC compatibility namespace as the shared BLOOM matcher.
export const NETWORK_VERSION = 'janggimori-duel-24';
export const MATCHMAKING_URL = 'wss://bloom-matchmaking.byh-playground.workers.dev/matchmaking';
export const GAME_CODE = 'janggimori';
export const FRIEND_NAMESPACE = GAME_CODE + ':friend';
export const RECONNECT_MS = 30_000;
export const ROOM_OPTIONS = {
    relays: ['wss://nos.lol', 'wss://relay.damus.io', 'wss://relay.snort.social'],
    rtcConfig: {
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:3478' },
        ],
    },
    peerTimeoutMs: 8000,
    reconnectTimeoutMs: RECONNECT_MS,
    retryMs: 800,
};
