import { BOSS_TYPES } from './raid.js';
// A안 원본 샘플의 게임별 믹싱 정책. AudioPlayer가 실제 노드와 재생 예산을 소유한다.
export const MIX = {
    volume: 0.85,
    headroom: 0.55,
    maxVoices: 16,
    compressor: { threshold: -15, knee: 12, ratio: 5, attackMs: 3, releaseMs: 150 },
    categories: {
        movement: { volume: 0.45, max: 3, gapMs: 75, priority: 1 },
        impact: { volume: 0.85, max: 6, gapMs: 32, priority: 3 },
        ui: { volume: 0.8, max: 3, gapMs: 55, priority: 4 },
        reward: { volume: 0.85, max: 3, gapMs: 65, priority: 6 },
        boss: { volume: 0.9, max: 2, gapMs: 80, priority: 7 },
        music: { volume: 0.65, max: 1, gapMs: 0, priority: 0 },
    },
    sounds: {},
    beds: {
        bgm: {
            category: 'music',
            layers: [{ kind: 'buffer', bufferId: 'music', gain: 0.9, lowCutHz: 45 }],
        },
    },
};

// The approved recordings already contain their envelopes. A long envelope lets
// each short buffer finish naturally instead of truncating its recorded release.
const SAMPLE_ENVELOPE_MS = 10000;
const bank = {
    select: ['ui', 0.85],
    buy: ['ui', 1],
    place: ['ui', 1],
    reroll: ['ui', 1],
    merge2: ['reward', 1, 8],
    merge3: ['reward', 1, 9],
    augment: ['reward', 1, 8],
    deploy: ['reward', 0.9, 7],
    start: ['reward', 1, 8],
    move: ['movement', 0.65],
    swing: ['movement', 0.85],
    soldier: ['impact', 0.9],
    guard: ['impact', 0.9],
    horse: ['impact', 0.9],
    elephant: ['impact', 0.95],
    cannon: ['impact', 1, 5],
    chariot: ['impact', 0.95],
    general: ['impact', 1],
    counter: ['impact', 1, 5],
    miss: ['movement', 0.8],
    critical: ['impact', 1, 6],
    death: ['impact', 0.8, 4],
    warning: ['boss', 0.6, 8],
    turtle: ['boss', 1, 9],
    boar: ['boss', 1, 9],
    tiger: ['boss', 1, 9],
    gold: ['reward', 0.9],
    victory: ['reward', 1, 10],
    defeat: ['reward', 1, 10],
    deny: ['ui', 0.8],
};
for (const [id, [category, gain, priority]] of Object.entries(bank)) {
    MIX.sounds[id] = {
        category,
        priority,
        layers: [{ kind: 'buffer', bufferId: id, ms: SAMPLE_ENVELOPE_MS, gain }],
    };
}
export const AUDIO_ASSETS = [...Object.keys(bank), 'music'];
export const PIECE_CUE = {
    p: 'soldier',
    g: 'guard',
    h: 'horse',
    e: 'elephant',
    c: 'cannon',
    r: 'chariot',
    k: 'general',
};
const patternCue = {
    slam: 'turtle',
    charge: 'boar',
    pounce: 'tiger',
    melee: 'soldier',
    shot: 'cannon',
};
export const BOSS_CUE = Object.fromEntries(
    Object.entries(BOSS_TYPES).map(([id, boss]) => [id, patternCue[boss.pattern]]),
);
export const MUSIC_LEVEL = { menu: 0.9, shop: 0.65, deploy: 0.8, battle: 1, end: 0.3 };
export const DUCK = {
    merge2: 600,
    merge3: 1000,
    augment: 700,
    start: 650,
    warning: 550,
    turtle: 700,
    boar: 700,
    tiger: 700,
    victory: 1800,
    defeat: 1400,
};
