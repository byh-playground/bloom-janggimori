import { validStrike } from './strike.js';
import { LOCALE } from './i18n.js';
import {
    beginReport,
    registerParticipant,
    recordHealing,
    endReport,
    validReports,
    validScreen,
} from './round-report.js';
import { statelessRandom, tickTime } from '../vendor/deterministic.js';
import {
    ELEMENTS,
    ELEMENT_IDS,
    AUGMENTS,
    AUGMENT_ROUNDS,
    JUDGMENT_DELAY_MS,
    elementFor,
    offerAugments,
    countSynergies,
    augmentBonus,
    unitBonus,
    STAR_MULTIPLIERS,
} from './progression.js';
import {
    BOSS_TYPES,
    BOSS_COUNT,
    isRaidRound,
    raidSpec,
    RAID_ROUND_MS,
    RAID_REWARD_GOLD,
    raidRewardGold,
} from './raid.js';
export { isRaidRound, raidSpec, RAID_ROUND_MS, RAID_REWARD_GOLD };
const M = LOCALE.messages({
    seconds: { ko: ({ n }) => `${n}초`, en: ({ n }) => `${n}s` },
    augmentChosen: {
        ko: ({ name }) => `전술 증강 · ${name} 선택 완료`,
        en: ({ name }) => `Tactical Augment · ${name} chosen`,
    },
    placed: {
        ko: ({ name, attack, move }) => `${name} 배치 완료 · 공격 ${attack}% · 이동 ${move}%`,
        en: ({ name, attack, move }) => `${name} placed · Attack ${attack}% · Move ${move}%`,
    },
    placedNext: {
        ko: ({ name, next }) => `${name} 배치 완료 · 다음은 ${next}`,
        en: ({ name, next }) => `${name} placed · Next: ${next}`,
    },
    mergeResult: {
        ko: ({ name, star, result }) => `${name} ${star}성 · ${result}`,
        en: ({ name, star, result }) => `${name} ${star}-star · ${result}`,
    },
    mergeActivated: {
        ko: ({ names }) => `${names} 활성화`,
        en: ({ names }) => `${names} activated`,
    },
    mergeUpgraded: { ko: ({ names }) => `${names} 강화`, en: ({ names }) => `${names} upgraded` },
    fullHeal: { ko: '체력 완전 회복', en: 'HP fully restored' },
    bought: {
        ko: ({ name }) => `${name} 구매 완료 · 맨 앞 기물부터 놓아요`,
        en: ({ name }) => `${name} purchased · Place pieces from the front`,
    },
    sold: {
        ko: ({ name, price }) => `${name} 판매 · +${price}G`,
        en: ({ name, price }) => `${name} sold · +${price}G`,
    },
    introBoss: {
        ko: '장군을 지키며 30초 안에 보스를 처치하세요.',
        en: 'Protect your General and defeat the boss within 30 seconds.',
    },
    introShop: {
        ko: '상점에서 기물을 사서 내 진영에 놓아 보세요.',
        en: 'Buy pieces from the shop and place them on your side.',
    },
    deployRaid: { ko: '새 기물이 보스전에 합류해요.', en: 'New pieces join the boss battle.' },
    deployVersus: {
        ko: '양쪽의 새 기물이 전장에 합류해요.',
        en: 'New pieces from both sides join the battlefield.',
    },
    battleRaid: {
        ko: '기물이 보스의 공격을 피해 싸워요.',
        en: 'Your pieces fight while dodging the attacks of the boss.',
    },
    battleVersus: { ko: '기물들이 자동으로 싸워요.', en: 'The pieces fight automatically.' },
    raidEnd: {
        ko: '보스전 종료 · 남은 체력 그대로 원래 자리로 돌아가요.',
        en: 'Boss battle over · Pieces return to their original spots with their remaining HP.',
    },
    roundEnd: {
        ko: '살아남은 기물은 위치와 체력을 유지해요.',
        en: 'Surviving pieces keep their position and HP.',
    },
    battleOver: { ko: '전투 종료', en: 'Battle over' },
    shopRefreshed: {
        ko: '상점에 새 기물 5기가 나왔어요.',
        en: '5 new pieces arrived in the shop.',
    },
    shopLocked: {
        ko: '남은 기물은 다음 라운드에도 살 수 있어요.',
        en: 'Remaining pieces can still be bought next round.',
    },
    shopUnlocked: { ko: '상점 잠금 해제', en: 'Shop unlocked' },
});
export const TICK_RATE = 10;
const ONLINE_SHOP_LIMIT_TICKS = 10 * TICK_RATE;
const SHOP_SIZE = 5;
const RNG_RANGE = 4294967296;
export const FRAGMENT_FLIGHT_MS = 500;
const SUMMON_FLIGHT_MS = 400;
export const DEPLOYMENT = { flightMs: 480, staggerMs: 100, settleMs: 120 };
export const deploymentDurationMs =
    DEPLOYMENT.flightMs + DEPLOYMENT.staggerMs + DEPLOYMENT.settleMs;
export const TIME = tickTime({ tickRate: TICK_RATE });
export const W = 9,
    H = 10,
    STEP_MS = TIME.stepMs,
    ROUND_MS = 10000,
    BENCH = 9,
    MERGE_COUNT = 3,
    MAX_STAR = 3;
export const roundDurationMs = (round, bossMode = false) =>
    isRaidRound(round, bossMode) ? RAID_ROUND_MS : ROUND_MS;
const palaceMovement = {
    ko: '궁성 안에서 선을 따라 한 칸씩 움직여요.',
    en: 'Moves one cell at a time along the lines inside the palace.',
};
const TYPES = {
    ...BOSS_TYPES,
    p: {
        cooldownMs: 1200,
        mass: 1,
        windupMs: 200,
        name: { ko: '졸', en: 'Soldier' },
        glyph: '卒',
        cost: 1,
        hp: 100,
        atk: 30,
        role: { ko: '전선', en: 'Frontline' },
        movement: {
            ko: '앞이나 양옆으로 한 칸 가요. 적 궁성에선 대각선을 따라 앞으로도 갈 수 있어요.',
            en: 'Moves one cell forward or sideways. In the enemy palace, it can also move diagonally forward.',
        },
    },
    g: {
        cooldownMs: 1200,
        mass: 1,
        palaceBound: true,
        windupMs: 200,
        name: { ko: '사', en: 'Guard' },
        glyph: '士',
        cost: 1,
        hp: 150,
        atk: 30,
        role: { ko: '호위', en: 'Escort' },
        movement: palaceMovement,
    },
    h: {
        cooldownMs: 800,
        mass: 1,
        windupMs: 300,
        name: { ko: '마', en: 'Horse' },
        glyph: '馬',
        cost: 2,
        hp: 150,
        atk: 25,
        role: { ko: '기동', en: 'Mobility' },
        movement: {
            ko: '상하좌우로 한 칸 간 뒤 대각선으로 한 칸 가요. 길이 막히면 갈 수 없어요.',
            en: 'Moves one cell orthogonally, then one cell diagonally. It cannot pass a blocked path.',
        },
    },
    e: {
        cooldownMs: 1500,
        mass: 1.5,
        windupMs: 200,
        name: { ko: '상', en: 'Elephant' },
        glyph: '象',
        cost: 2,
        hp: 250,
        atk: 40,
        role: { ko: '우회', en: 'Flanking' },
        movement: {
            ko: '상하좌우로 한 칸 간 뒤 대각선으로 두 칸 가요. 길이 막히면 갈 수 없어요.',
            en: 'Moves one cell orthogonally, then two cells diagonally. It cannot pass a blocked path.',
        },
    },
    c: {
        cooldownMs: 2000,
        mass: 1.25,
        windupMs: 100,
        name: { ko: '포', en: 'Cannon' },
        glyph: '包',
        cost: 3,
        hp: 200,
        atk: 100,
        role: { ko: '화력', en: 'Firepower' },
        movement: {
            ko: '기물 하나를 뛰어넘어 이동하거나 공격해요. 다른 포는 넘을 수도, 잡을 수도 없어요.',
            en: 'Jumps over one piece to move or attack. It can neither jump over nor capture another Cannon.',
        },
    },
    r: {
        cooldownMs: 1000,
        mass: 1.25,
        windupMs: 300,
        name: { ko: '차', en: 'Chariot' },
        glyph: '車',
        cost: 3,
        hp: 175,
        atk: 40,
        role: { ko: '돌파', en: 'Breakthrough' },
        movement: {
            ko: '가로세로로 움직여요. 궁성에서는 대각선도 따라가요. 기물은 넘을 수 없어요.',
            en: 'Moves horizontally and vertically. In the palace, it also follows the diagonals. It cannot jump over pieces.',
        },
    },
    k: {
        cooldownMs: 2000,
        mass: 1.25,
        palaceBound: true,
        windupMs: 100,
        name: { ko: '장군', en: 'General' },
        glyph: '將',
        cost: 0,
        hp: 500,
        atk: 25,
        role: {
            ko: '장군이 쓰러지면 대전에서는 패배해요. 보스전에서는 다음 라운드에 체력 1로 돌아와요.',
            en: 'If the General falls, you lose in versus battles. In boss battles, it returns next round with 1 HP.',
        },
        movement: palaceMovement,
    },
};
export const ATTACK_COST = 100;
export const MOVE_COST = 135;
const MIN_ACTION_COOLDOWN_MS = 500;
export const COOLDOWN_VARIATION_PCT = 10;
const COOLDOWN_SEED = 0x434f4f4c; // "COOL" separates this stream from other match events.
const cooldownSpreadMs = (baseMs) => Math.floor((baseMs * COOLDOWN_VARIATION_PCT) / 100);
function validChargeDuration(type, durationMs) {
    const maxBaseMs = TYPES[type].cooldownMs;
    return (
        Number.isSafeInteger(durationMs) &&
        durationMs >= MIN_ACTION_COOLDOWN_MS &&
        durationMs <= maxBaseMs + cooldownSpreadMs(maxBaseMs)
    );
}
const BASE_REROLL_COST = 2;
function bonus(u, effect, counts = S.roundSynergies[u.s]) {
    if (u.raidFor != null) return 0;
    return unitBonus(S.augments[u.s], counts, u.element, effect);
}
function actionCooldownMs(u, counts) {
    if (typeof u === 'string') return TYPES[u].cooldownMs;
    return Math.max(
        MIN_ACTION_COOLDOWN_MS,
        Math.round((TYPES[u.t].cooldownMs * 100) / (100 + bonus(u, 'hastePct', counts))),
    );
}
// One charge per actor per combat tick. Prediction and commitment read the
// same roll without consuming the shop, ability or AI random streams.
export function nextChargeMs(u, counts) {
    const baseMs = actionCooldownMs(u, counts);
    const spreadMs = cooldownSpreadMs(baseMs);
    const lowMs = Math.max(MIN_ACTION_COOLDOWN_MS, baseMs - spreadMs);
    const highMs = baseMs + spreadMs;
    const stream = statelessRandom(S.matchSeed ^ COOLDOWN_SEED, u.id);
    return lowMs + (statelessRandom(stream, S.tick) % (highMs - lowMs + 1));
}
const formatCooldown = (u) =>
    M.seconds({
        n: (
            (typeof u === 'string'
                ? actionCooldownMs(u)
                : (u.chargeDurationMs ?? actionCooldownMs(u))) / 1000
        ).toFixed(1),
    });
const initialReadyAtMs = (u) =>
    S.timeMs + (typeof u === 'string' ? actionCooldownMs(u) : TYPES[u.t].cooldownMs);
// readyAtMs is the attack threshold. A past deadline represents banked charge.
// Keep integer millisecond deadlines in the snapshot, including odd-duration rolls.
const chargeMs = (durationMs, percent) => Math.round((durationMs * percent) / ATTACK_COST);
const extraChargeMs = (durationMs) => chargeMs(durationMs, MOVE_COST - ATTACK_COST);
const movementCost = (u) => (BOSS_TYPES[u.t]?.tactics ? ATTACK_COST : MOVE_COST);
export const moveReadyAtMs = (u) =>
    u.readyAtMs + chargeMs(u.chargeDurationMs, movementCost(u) - ATTACK_COST);
export function gaugePct(u, now = S.timeMs) {
    if (u.x === null) return 0;
    if (now >= u.readyAtMs + extraChargeMs(u.chargeDurationMs)) return MOVE_COST;
    return clamp(
        ATTACK_COST + ((now - u.readyAtMs) * ATTACK_COST) / u.chargeDurationMs,
        0,
        MOVE_COST,
    );
}
function chargeFrom(durationMs, percent) {
    return {
        chargeDurationMs: durationMs,
        readyAtMs: S.timeMs + durationMs - chargeMs(durationMs, percent),
    };
}
export function chargeAction(u, base = false) {
    Object.assign(u, chargeFrom(base ? TYPES[u.t].cooldownMs : nextChargeMs(u), 0));
}
function afterSpend(u, kind) {
    const cost = kind === 'move' ? movementCost(u) : ATTACK_COST;
    return chargeFrom(nextChargeMs(u), Math.max(0, gaugePct(u) - cost));
}
export function spendCharge(u, kind) {
    Object.assign(u, afterSpend(u, kind));
}
export function afterSpendMoveReadyAtMs(u, kind = 'attack') {
    return moveReadyAtMs({ ...u, ...afterSpend(u, kind) });
}

// Split the inclusive 0..100 range among this side's new entrants. Random
// ranking is stable across board iteration order, previews and rollback.
// Bosses roll separately, and neither roll consumes the combat or shop stream.
const OPENER_SEED = 0x4f50454e;
export function openingCharge(u, counts, board) {
    const seed = statelessRandom(S.matchSeed ^ OPENER_SEED, S.round);
    const rank = statelessRandom(seed, u.id);
    let index = 0;
    let count = 1;
    if (u.raidFor == null) {
        for (const other of board) {
            if (
                !other ||
                other.id === u.id ||
                other.s !== u.s ||
                other.raidFor != null ||
                other.summoned ||
                !onBoard(other) ||
                (S.round !== 1 && other.deployedRound !== S.round)
            )
                continue;
            count++;
            const otherRank = statelessRandom(seed, other.id);
            if (otherRank < rank || (otherRank === rank && other.id < u.id)) index++;
        }
    }
    const edge = (i) => Math.floor(((ATTACK_COST + 1) * i) / count);
    const low = edge(index);
    const percent = low + (statelessRandom(rank, S.round) % (edge(index + 1) - low));
    return chargeFrom(nextChargeMs(u, counts), percent);
}
export function attackDamage(u, target, counter = false, multiplier = 1) {
    const attack = bonus(u, 'attackPct') + (counter ? bonus(u, 'counterPct') : 0);
    const guard = bonus(target, 'guardPct');
    return Math.max(
        1,
        Math.round((unitStat(u, 'atk') * multiplier * (100 + attack) * (100 - guard)) / 10000),
    );
}
export function healHp(u, amount, source = u) {
    if (!amount || !alive(u)) return 0;
    const before = u.hp;
    u.hp = Math.min(unitStat(u, 'hp'), before + amount);
    recordHealing(S, source, u, u.hp - before);
    return u.hp - before;
}
export function healPercent(u, percent, source = u) {
    return healHp(u, Math.round((unitStat(u, 'hp') * percent) / 100), source);
}
export function regenerate(u) {
    const percent = bonus(u, 'regenPctPerSec');
    if (!percent || u.hp >= unitStat(u, 'hp')) {
        u.regenCarry = 0;
        return;
    }
    const amount = unitStat(u, 'hp') * percent * STEP_MS + u.regenCarry;
    u.regenCarry = amount % 100000;
    healHp(u, Math.floor(amount / 100000));
}
export function resetCharge(u) {
    u.readyAtMs = S.timeMs - extraChargeMs(u.chargeDurationMs);
}
export function addCharge(u, percent) {
    u.readyAtMs = Math.max(
        S.timeMs - extraChargeMs(u.chargeDurationMs),
        u.readyAtMs - chargeMs(u.chargeDurationMs, percent),
    );
}
export function chance(percent) {
    return percent >= 100 || (percent > 0 && rng() * 100 < percent);
}
function newRoundUses() {
    return {
        mergeReward: false,
        freeReroll: false,
        freeRecruit: false,
        rescue: false,
        elite: false,
    };
}
const NO_ABILITY = Object.freeze({});
export function unitAugments(u) {
    return S.augments[u.s].map((id) => AUGMENTS[id]).filter((a) => a.unit === u.t);
}
export function abilityFor(u, owned = S.augments[u.s]) {
    if (u.star < 2 || u.raidFor != null) return NO_ABILITY;
    let result = NO_ABILITY;
    for (const id of owned) {
        const a = AUGMENTS[id];
        if (a.unit !== u.t) continue;
        const tier = a.tiers[u.star];
        result = result === NO_ABILITY ? tier : { ...result, ...tier };
    }
    return result;
}
export function hasAugment(side, effect) {
    return augmentBonus(S.augments[side], effect);
}
export function synergyCounts(side) {
    return countSynergies(S.units, side);
}
export function rerollCost(side) {
    return S.augmentUses[side].freeReroll ? 0 : BASE_REROLL_COST;
}
export function buyCost(side, type) {
    const cost = TYPES[type].cost;
    return cost === 1 && hasAugment(side, 'freeRecruit') && !S.augmentUses[side].freeRecruit
        ? 0
        : cost;
}
export function tryRescue(u) {
    const uses = S.augmentUses[u.s];
    if (
        u.t === 'k' ||
        u.summoned ||
        u.raidFor != null ||
        u.star !== 1 ||
        uses.rescue ||
        !hasAugment(u.s, 'rescue') ||
        ownUnits(u.s).filter((v) => v.x === null).length >= BENCH
    )
        return false;
    uses.rescue = true;
    u.hp = 1;
    u.x = u.y = null;
    u.act = null;
    u.shield = 0;
    u.openingPending = false;
    u.followCrit = false;
    u.deployedRound = null;
    u.prev = null;
    chargeAction(u, true);
    return true;
}
export function rewardElite(u) {
    if (u.raidFor != null || u.summoned) return [];
    const uses = S.augmentUses[u.s];
    const percent = hasAugment(u.s, 'eliteChargePct');
    if (!percent || u.star < 2 || uses.elite) return [];
    uses.elite = true;
    const allies = arenaUnits(raidSide(u)).filter(
        (v) => v.raidFor == null && v.s === u.s && dist(u.x, u.y, v.x, v.y) === 1,
    );
    for (const ally of allies) addCharge(ally, percent);
    return allies;
}
export function chooseAugment(side, id) {
    if (S.phase !== 'shop' || S.ready[side] || !S.augmentOffers[side]?.includes(id)) return false;
    S.augments[side].push(id);
    S.augmentOffers[side] = [];
    if (side === localSide) say(M.augmentChosen({ name: LOCALE.text(AUGMENTS[id].name) }));
    emitPresentation({ kind: 'augment', side });
    invalidate();
    return true;
}
function prepareAugments() {
    if (!AUGMENT_ROUNDS.includes(S.round)) return;
    S.augmentOffers = S.augments.map((owned, side) => {
        if (S.bossMode && side === 1) return [];
        const obtainableTypes =
            S.round === AUGMENT_ROUNDS[0]
                ? new Set([...ownUnits(side), ...S.shops[side].filter(Boolean)].map(({ t }) => t))
                : null;
        return offerAugments(S.matchSeed, S.round, owned, obtainableTypes);
    });
    if (!S.online && !S.bossMode) chooseAugment(1, S.augmentOffers[1][0]);
}
function freezeRoundSynergies() {
    S.roundSynergies = [synergyCounts(0), synergyCounts(1)];
    const board = allBoard();
    for (const u of board) {
        const newcomer = u.deployedRound === S.round;
        if (u.raidFor != null || S.round === 1 || newcomer)
            Object.assign(u, openingCharge(u, S.roundSynergies[u.s], board));
        if (u.raidFor != null) continue;
        u.shield =
            newcomer && u.star === 1
                ? Math.round((unitStat(u, 'hp') * hasAugment(u.s, 'spawnShieldPct')) / 100)
                : 0;
        u.openingPending = newcomer && !!hasAugment(u.s, 'openingReset');
        u.regenCarry = 0;
        u.followCrit = false;
    }
}
const ODDS = [
    ['p', 0.25],
    ['g', 0.25],
    ['h', 0.15],
    ['e', 0.15],
    ['c', 0.1],
    ['r', 0.1],
];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
    dist = (x, y, a, b) => Math.abs(x - a) + Math.abs(y - b),
    key = (x, y) => y * W + x;
const inside = (x, y) => x >= 0 && x < W && y >= 0 && y < H;
const palace = (x, y, s) => x >= 3 && x <= 5 && (s === 0 ? y >= 7 && y <= 9 : y >= 0 && y <= 2);
const ownHalf = (y, s) => (s === 0 ? y >= 5 : y <= 4);
const fwd = (s) => (s === 0 ? -1 : 1);
const stat = (t, star, k) => Math.round(TYPES[t][k] * Math.pow(STAR_MULTIPLIERS[k] ?? 1, star - 1));
export const unitStat = (u, k) => u.raidStats?.[k] ?? stat(u.t, u.star, k);
const diagonals = [
    [
        [3, 0],
        [4, 1],
        [5, 2],
    ],
    [
        [5, 0],
        [4, 1],
        [3, 2],
    ],
    [
        [3, 7],
        [4, 8],
        [5, 9],
    ],
    [
        [5, 7],
        [4, 8],
        [3, 9],
    ],
];
let uid = 0,
    seed = 1;
// Non-authoritative presentation signal. Consumers never participate in game decisions.
const presentationListeners = new Set();
let presentationSilenced = false;
export function observePresentation(listener) {
    presentationListeners.add(listener);
    return () => presentationListeners.delete(listener);
}
export function emitPresentation(event) {
    if (presentationSilenced) return;
    for (const listener of presentationListeners) listener(event);
}
export function withoutPresentation(callback) {
    const previous = presentationSilenced;
    presentationSilenced = true;
    try {
        return callback();
    } finally {
        presentationSilenced = previous;
    }
}
export let localSide = 0;
export function setLocalSide(side) {
    if (side !== 0 && side !== 1) throw new RangeError('Invalid player side');
    localSide = side;
    mergePending = S?.pending[side] ?? null;
    focusBench();
    invalidate();
}
export let S,
    selection = null,
    placementId = null,
    mergePending = null,
    msg = '',
    dirty = true;
export function invalidate() {
    dirty = true;
}
export function consumeDirty() {
    dirty = false;
}
export function select(id) {
    if (id !== null && selection !== id) emitPresentation({ kind: 'selection', side: localSide });
    // Inspecting a board piece never consumes the player's bench choice.
    const u = get(id);
    if (S.phase === 'shop' && !mergePending && u?.s === localSide && u.x === null) placementId = id;
    selection = id ?? placementId;
    invalidate();
}
function editable(s) {
    return S.phase === 'shop' && !S.ready[s] && !S.pending[s] && !S.augmentOffers[s].length;
}
function setPending(s, pending) {
    S.pending[s] = pending;
    if (s === localSide) mergePending = pending;
}
export function toggleLock(s) {
    if (!editable(s)) return false;
    S.lock[s] = !S.lock[s];
    emitPresentation({ kind: 'selection', side: s });
    invalidate();
    return true;
}
const nextRandomSeed = (value) => (Math.imul(value, 1664525) + 1013904223) >>> 0;
function rng() {
    seed = nextRandomSeed(seed);
    return seed / RNG_RANGE;
}
function shopSeedAfterBlock(value) {
    for (let slot = 0; slot < SHOP_SIZE; slot++) value = nextRandomSeed(value);
    return value;
}
function roll(r) {
    for (const [t, p] of ODDS) {
        r -= p;
        if (r < 0) return t;
    }
    return 'r';
}
function rollShop(side, focused = false) {
    let typeSeed = S.shopTypeSeeds[side];
    const shop = Array.from({ length: SHOP_SIZE }, () => ({
        t: roll(S.online ? (typeSeed = nextRandomSeed(typeSeed)) / RNG_RANGE : rng()),
        element: elementFor(S.matchSeed, side, ++S.elementRolls[side]),
    }));
    S.shopGeneration[side]++;
    // Online seats get alternating blocks of five draws from the original
    // stream: same opening offers, no dependency on the other seat's rerolls.
    // Solo keeps its previous deterministic stream, including AI.
    if (S.online) S.shopTypeSeeds[side] = shopSeedAfterBlock(typeSeed);
    const minimum = focused ? hasAugment(side, 'recruitElementCount') : 0;
    if (minimum) {
        const counts = synergyCounts(side);
        const main = ELEMENT_IDS.reduce((best, id) => (counts[id] > counts[best] ? id : best));
        if (counts[main]) {
            let needed = minimum - shop.filter((offer) => offer.element === main).length;
            for (const offer of shop) {
                if (needed <= 0) break;
                if (offer.element !== main) {
                    offer.element = main;
                    needed--;
                }
            }
        }
    }
    return shop;
}
function unit(t, s, star = 1, x = null, y = null, element = null) {
    return makeUnit(++uid, t, s, star, x, y, element);
}
function makeUnit(id, t, s, star, x, y, element) {
    return {
        id,
        t,
        s,
        element,
        star,
        x,
        y,
        hp: stat(t, star, 'hp'),
        readyAtMs: initialReadyAtMs(t),
        chargeDurationMs: TYPES[t].cooldownMs,
        act: null,
        prev: null,
        dead: false,
        deployedRound: null,
        shield: 0,
        openingPending: false,
        followCrit: false,
        regenCarry: 0,
        freeCopies: 0,
        raidFor: null,
        raidStats: null,
    };
}
function alive(u) {
    return !u.dead && u.hp > 0;
}
function onBoard(u) {
    return alive(u) && u.x !== null;
}
function allBoard() {
    return S.units.filter(onBoard);
}
// Surviving pieces stay visible; only this round's enemy reinforcements are secret.
function isVisible(u) {
    if (!u) return false;
    if (S.raid) return raidSide(u) === localSide;
    return !(S.phase === 'shop' && u.s !== localSide && u.deployedRound === S.round);
}
export const raidSide = (u) => u.raidFor ?? u.s;
export function arenaUnits(side) {
    return S.raid ? allBoard().filter((u) => raidSide(u) === side) : allBoard();
}
export function occFor(u) {
    return occ(arenaUnits(raidSide(u)));
}
export function battleActive(u) {
    return S.phase === 'battle' && (!S.raid || !S.raid[raidSide(u)].done);
}
export function bossFor(side) {
    return S.raid?.[side] ? S.units.find((u) => u.id === S.raid[side].bossId) : null;
}
export function visibleEffects() {
    return S.raid ? S.fx.filter((e) => e.arena === localSide) : S.fx;
}
export function raidDanger(u) {
    if (!S.raid || u.raidFor != null) return [];
    return bossFor(u.s)?.act?.cells ?? [];
}
function visibleBoard() {
    return allBoard().filter(isVisible);
}
function ownUnits(s) {
    return S.units.filter((u) => u.s === s && u.raidFor == null && !u.summoned && alive(u));
}
function benchChoice(preferredId = null) {
    if (S?.phase !== 'shop' || mergePending) return null;
    const bench = ownUnits(localSide).filter((u) => u.x === null);
    return bench.find((u) => u.id === preferredId)?.id ?? bench[0]?.id ?? null;
}
function focusBench(whenEmpty = null) {
    placementId = benchChoice();
    selection = placementId ?? whenEmpty;
}
function get(id) {
    return S.units.find((u) => u.id === id && alive(u));
}
function king(s) {
    return S.units.find((u) => u.t === 'k' && u.s === s);
}
function occ(units = allBoard()) {
    const b = Array(W * H).fill(null);
    for (const u of units) b[key(u.x, u.y)] = u;
    return b;
}
function visibleOcc() {
    return occ(visibleBoard());
}
function at(b, x, y) {
    return inside(x, y) ? b[key(x, y)] : null;
}
function addLegal(out, u, b, x, y) {
    if (!inside(x, y)) return;
    let v = at(b, x, y);
    if (!v || v.s !== u.s) out.push({ x, y, v });
}
// Reservations prevent another arrival without changing attack occupancy.
export function moveReserved(board, x, y) {
    return board.some((v) => v?.act?.kind === 'move' && v.act.toX === x && v.act.toY === y);
}
// Reinforcements are combatants only. Reserve each point immediately so two
// deaths in a single tick cannot place their children on the same square.
export function summonPawns(v) {
    const count = abilityFor(v).reinforcementCount;
    if (!count || !v.dead || !battleActive(v)) return [];
    const board = occFor(v);
    const bossAction = bossFor(v.s)?.act;
    const sign = fwd(v.s);
    const spawned = [];
    for (const [dx, dy] of [
        [0, 1],
        [1, 0],
        [-1, 0],
        [0, -1],
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
    ]) {
        const x = v.x + sign * dx,
            y = v.y + sign * dy;
        if (
            !inside(x, y) ||
            at(board, x, y) ||
            moveReserved(board, x, y) ||
            (bossAction?.toX === x && bossAction.toY === y)
        )
            continue;
        const pawn = unit('p', v.s, v.star - 1, x, y, v.element);
        pawn.summoned = true;
        chargeAction(pawn);
        pawn.act = {
            kind: 'summon',
            fromX: v.x,
            fromY: v.y,
            toX: x,
            toY: y,
            startMs: S.timeMs,
            endMs: S.timeMs + SUMMON_FLIGHT_MS,
        };
        S.units.push(pawn);
        registerParticipant(S, pawn);
        board[key(x, y)] = pawn;
        spawned.push(pawn);
        if (spawned.length === count) break;
    }
    return spawned;
}
function palLines(x, y) {
    const out = [];
    for (const l of diagonals) {
        let i = l.findIndex((p) => p[0] === x && p[1] === y);
        if (i >= 0) {
            if (i > 0) out.push(l.slice(0, i).reverse());
            if (i < 2) out.push(l.slice(i + 1));
        }
    }
    return out;
}
const ORTHOGONAL = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
];
// A horse and an elephant share the first orthogonal leg and then take
// one or two diagonal steps. A blocker on any intermediate point stops the leg.
function jumpPoints(x, y, steps, b, visit) {
    for (const [dx, dy] of ORTHOGONAL) {
        const a = x + dx,
            z = y + dy;
        if (!inside(a, z) || at(b, a, z)) continue;
        for (const sign of [-1, 1]) {
            const vx = dx || sign,
                vy = dy || sign;
            if (steps === 2 && at(b, a + vx, z + vy)) continue;
            const tx = a + vx * steps,
                ty = z + vy * steps;
            if (inside(tx, ty)) visit(tx, ty, at(b, tx, ty));
        }
    }
}
function addRelayAttacks(out, u, b, allies) {
    // Only a single allied stepping stone is allowed. A direct route takes
    // precedence and equal relays use the same relative order on both sides.
    const vacant = b.slice();
    vacant[key(u.x, u.y)] = null;
    allies.sort((a, c) => (u.s ? -1 : 1) * (key(a.x, a.y) - key(c.x, c.y)));
    for (const ally of allies) {
        jumpPoints(ally.x, ally.y, 1, vacant, (x, y, v) => {
            if (!v || v.s === u.s || out.some((q) => q.x === x && q.y === y)) return;
            out.push({ x, y, v, via: { x: ally.x, y: ally.y, id: ally.id } });
        });
    }
}
function grounded(u) {
    return u.act?.kind !== 'airborne' && u.act?.kind !== 'summon';
}
function legal(u, b, viaId = null) {
    if (!onBoard(u) || u.raidFor != null || (viaId !== null && u.t !== 'h')) return [];
    const { x, y, t, s } = u,
        out = [];
    const dirs = ORTHOGONAL;
    if (t === 'r' || t === 'c') {
        let lines = dirs
            .map(([dx, dy]) => {
                let l = [];
                for (let a = x + dx, z = y + dy; inside(a, z); a += dx, z += dy) l.push([a, z]);
                return l;
            })
            .concat(palLines(x, y));
        for (const line of lines) {
            let screen = null;
            for (const [a, z] of line) {
                const v = at(b, a, z);
                if (t === 'r') {
                    if (!v || v.s !== s) out.push({ x: a, y: z, v });
                    if (v) break;
                } else if (!screen) {
                    if (v) {
                        if (v.t === 'c' || !grounded(v)) break;
                        screen = { id: v.id, x: a, y: z };
                    }
                } else {
                    if (!v) out.push({ x: a, y: z, v: null, screen });
                    else {
                        if (v.s !== s && v.t !== 'c') out.push({ x: a, y: z, v, screen });
                        break;
                    }
                }
            }
        }
    } else if (t === 'h' || t === 'e') {
        const allies = abilityFor(u).steppingStone ? [] : null;
        jumpPoints(x, y, t === 'h' ? 1 : 2, b, (tx, ty, v) => {
            if (!v || v.s !== s) {
                if (viaId === null) out.push({ x: tx, y: ty, v });
            } else if (
                allies &&
                (viaId === null || viaId === v.id) &&
                v.raidFor == null &&
                grounded(v)
            )
                allies.push(v);
        });
        if (allies?.length) addRelayAttacks(out, u, b, allies);
    } else if (t === 'p') {
        for (const [dx, dy] of [
            [-1, 0],
            [1, 0],
            [0, fwd(s)],
        ])
            addLegal(out, u, b, x + dx, y + dy);
        if (palace(x, y, 1 - s))
            for (const l of palLines(x, y)) {
                const [a, z] = l[0];
                if (z - y === fwd(s)) addLegal(out, u, b, a, z);
            }
    } else if (TYPES[t].palaceBound) {
        for (const [dx, dy] of dirs)
            if (palace(x + dx, y + dy, s)) addLegal(out, u, b, x + dx, y + dy);
        for (const l of palLines(x, y)) {
            const [a, z] = l[0];
            if (palace(a, z, s)) addLegal(out, u, b, a, z);
        }
    }
    return out;
}
function income(s) {
    return 5 + Math.min(5, Math.floor(S.gold[s] / 10));
}
// A bounded, deterministic receipt journal survives the transition to the next shop.
// Balance is authoritative; receipts are consumed only by local presentation.
const GOLD_RECEIPT_LIMIT = 8;
function creditGold(side, amount, source, point = null) {
    if (amount <= 0) return;
    S.gold[side] += amount;
    const receipts = S.goldReceipts[side];
    receipts.push({
        seq: (receipts.at(-1)?.seq ?? 0) + 1,
        amount,
        source,
        x: point?.x ?? null,
        y: point?.y ?? null,
    });
    if (receipts.length > GOLD_RECEIPT_LIMIT) receipts.shift();
    emitPresentation({ kind: 'gold', side, amount, x: point?.x ?? null });
    invalidate();
}
function price(u) {
    const c = TYPES[u.t].cost;
    const value = u.star === 1 ? c : c * Math.pow(MERGE_COUNT, u.star - 1) - (c === 1 ? 0 : 1);
    return Math.max(0, value - u.freeCopies);
}
function say(t) {
    msg = t;
    dirty = true;
}
// Event logs live in hashed match state, so they stay canonical Korean on
// every client regardless of locale; only say() text is localized.
function event(t) {
    S.logs.unshift(t);
    if (S.logs.length > 8) S.logs.pop();
    dirty = true;
}
// A raid has separate combat boards, but survivors return to a single PvP board.
// Reserve the opponent's persistent piece cells during recruitment, never its boss.
export function reservedDeploymentCell(side, x, y) {
    if (!S.raid) return false;
    return S.units.some(
        (u) => u.raidFor == null && u.s !== side && onBoard(u) && u.x === x && u.y === y,
    );
}
function canPlace(u, x, y, b = occFor(u)) {
    return (
        u.raidFor == null &&
        !u.summoned &&
        alive(u) &&
        u.x === null &&
        Number.isInteger(x) &&
        Number.isInteger(y) &&
        inside(x, y) &&
        ownHalf(y, u.s) &&
        !at(b, x, y) &&
        !reservedDeploymentCell(u.s, x, y) &&
        (!TYPES[u.t].palaceBound || palace(x, y, u.s))
    );
}
function place(u, x, y) {
    if (!u || !editable(u.s) || !canPlace(u, x, y)) return false;
    commitPlacement(u, x, y);
    return true;
}
function commitPlacement(u, x, y) {
    u.x = x;
    u.y = y;
    u.deployedRound = S.round;
    chargeAction(u, true);
    u.prev = null;
    if (u.s === localSide) {
        focusBench(u.id);
        say(
            placementId === null
                ? M.placed({
                      name: LOCALE.text(TYPES[u.t].name),
                      attack: ATTACK_COST,
                      move: MOVE_COST,
                  })
                : M.placedNext({
                      name: LOCALE.text(TYPES[u.t].name),
                      next: LOCALE.text(TYPES[get(placementId).t].name),
                  }),
        );
    }
    emitPresentation({ kind: 'place', side: u.s, x });
    dirty = true;
}
function groups(s, candidate = null) {
    let m = {};
    const units = ownUnits(s);
    if (candidate) units.push(candidate);
    for (const u of units)
        if (u.t !== 'k' && u.star < MAX_STAR) {
            let k = u.t + u.star;
            (m[k] ??= []).push(u);
        }
    return Object.values(m).filter((g) => g.length >= MERGE_COUNT);
}
function mergeMaterials(g, anchor) {
    return g
        .filter((u) => u.id !== anchor.id)
        .sort(
            (a, b) =>
                (a.x !== null) - (b.x !== null) ||
                a.hp / stat(a.t, a.star, 'hp') - b.hp / stat(b.t, b.star, 'hp') ||
                a.id - b.id,
        )
        .slice(0, MERGE_COUNT - 1);
}
function mergeAnchors(g, side) {
    const board = g.filter(onBoard);
    return (S.online || side === 0) && board.length > 1
        ? board
        : [board.sort((a, b) => b.hp - a.hp)[0] || g[0]];
}
function mergeGroup(g, anchor) {
    const other = mergeMaterials(g, anchor);
    if (other.length !== MERGE_COUNT - 1) return;
    for (const u of other) {
        u.dead = true;
        u.act = null;
        if (selection === u.id) selection = null;
    }
    anchor.freeCopies += other.reduce((sum, u) => sum + u.freeCopies, 0);
    const restored = [anchor, ...other].some((u) => u.hp < unitStat(u, 'hp'));
    anchor.star++;
    const uses = S.augmentUses[anchor.s];
    const grantsReroll = !uses.mergeReward && hasAugment(anchor.s, 'mergeReroll');
    if (grantsReroll) {
        uses.mergeReward = true;
        uses.freeReroll = true;
    }
    emitPresentation({
        kind: 'merge',
        side: anchor.s,
        star: anchor.star,
        x: anchor.x,
        y: anchor.y,
        id: anchor.id,
        t: anchor.t,
        materials: other.map(({ id, x, y }) => ({ id, x, y })),
        grantsReroll,
        restored,
    });
    anchor.hp = stat(anchor.t, anchor.star, 'hp');
    anchor.act = null;
    event(`${anchor.s ? '한' : '초'} ${TYPES[anchor.t].name.ko} ${anchor.star}성 합성!`);
    if (anchor.s === localSide) {
        selection = anchor.id;
        const bonus = unitAugments(anchor);
        const names = bonus.map((a) => LOCALE.text(a.name)).join(' · ');
        const result = bonus.length
            ? anchor.star === 2
                ? M.mergeActivated({ names })
                : M.mergeUpgraded({ names })
            : M.fullHeal();
        say(M.mergeResult({ name: LOCALE.text(TYPES[anchor.t].name), star: anchor.star, result }));
    }
    dirty = true;
}
function resolveMerges(s) {
    setPending(s, null);
    for (let count = 0; count < 50; count++) {
        const g = groups(s)[0];
        if (!g) {
            if (s === localSide) focusBench(selection);
            return;
        }
        const anchors = mergeAnchors(g, s);
        if (anchors.length > 1) {
            setPending(s, {
                ids: g.map((u) => u.id),
                eligible: anchors.map((u) => u.id),
                t: g[0].t,
                star: g[0].star,
            });
            if (s === localSide) focusBench();
            return;
        }
        mergeGroup(g, anchors[0]);
    }
}
function chooseMerge(id, s = localSide) {
    const pending = S.pending[s];
    if (S.phase !== 'shop' || S.ready[s] || !pending?.eligible.includes(id)) return false;
    const g = pending.ids.map(get).filter(Boolean),
        u = get(id);
    if (!u || u.s !== s || g.length < MERGE_COUNT) return false;
    mergeGroup(g, u);
    setPending(s, null);
    resolveMerges(s);
    return true;
}
// A preview uses the next actor's opening roll without reserving an ID or consuming RNG.
export function shopPiece(s, i) {
    const offer = Number.isInteger(i) && S.shops[s]?.[i];
    return offer ? makeUnit(uid + 1, offer.t, s, 1, null, null, offer.element) : null;
}
export function shopMerges(s, i) {
    const offer = Number.isInteger(i) && S.shops[s]?.[i];
    return (
        !!offer &&
        ownUnits(s).filter((u) => u.t === offer.t && u.star === 1).length >= MERGE_COUNT - 1
    );
}
// Query only: the same first group, keeper and material rules used on purchase.
export function shopFusion(s, i) {
    if (!editable(s)) return null;
    const candidate = shopPiece(s, i);
    if (!candidate || S.gold[s] < buyCost(s, candidate.t)) return null;
    const group = groups(s, candidate)[0];
    if (!group?.includes(candidate)) return null;
    const anchors = mergeAnchors(group, s);
    return {
        star: candidate.star + 1,
        elements: [...new Set(anchors.map((u) => u.element))],
        ids: new Set(
            anchors
                .flatMap((u) => [u, ...mergeMaterials(group, u)])
                .filter((u) => u !== candidate)
                .map((u) => u.id),
        ),
    };
}
export function buyPlace(s, i, x, y) {
    return purchase(s, i, { x, y });
}
function buy(s, i) {
    return purchase(s, i, null);
}
function purchase(s, i, spot) {
    if ((s !== 0 && s !== 1) || !editable(s)) return false;
    const candidate = shopPiece(s, i);
    if (!candidate || (spot && !canPlace(candidate, spot.x, spot.y))) return false;
    const { t, element } = candidate;
    const cost = buyCost(s, t);
    const merge = shopMerges(s, i);
    if (S.gold[s] < cost || (!merge && ownUnits(s).filter((u) => u.x === null).length >= BENCH))
        return false;
    // Commit only after validating both actions. A third copy follows the normal merge flow.
    S.gold[s] -= cost;
    if (!cost) S.augmentUses[s].freeRecruit = true;
    S.shops[s][i] = null;
    const u = unit(t, s, 1, null, null, element);
    u.freeCopies = cost ? 0 : 1;
    S.units.push(u);
    emitPresentation({ kind: 'buy', side: s });
    if (spot && !merge) {
        commitPlacement(u, spot.x, spot.y);
    } else {
        if (s === localSide) say(M.bought({ name: LOCALE.text(TYPES[t].name) }));
        resolveMerges(s);
    }
    dirty = true;
    return true;
}
function sell(id = selection, s = localSide) {
    if (!editable(s)) return false;
    const u = get(id);
    if (!u || u.s !== s || u.t === 'k' || u.summoned || u.raidFor != null) return false;
    creditGold(s, price(u), 'sell', u);
    u.dead = true;
    u.act = null;
    if (s === localSide) {
        focusBench();
        say(M.sold({ name: LOCALE.text(TYPES[u.t].name), price: price(u) }));
    }
    dirty = true;
    return true;
}
function reroll(s) {
    const cost = rerollCost(s);
    if (!editable(s) || S.gold[s] < cost) return false;
    S.gold[s] -= cost;
    const first = !S.rerollUsed[s];
    S.rerollUsed[s] = true;
    S.augmentUses[s].freeReroll = false;
    S.shops[s] = rollShop(s, first);
    S.lock[s] = false;
    emitPresentation({ kind: 'reroll', side: s });
    dirty = true;
    return true;
}
function deployAI() {
    const pending = ownUnits(1)
        .filter((u) => u.x === null)
        .sort(
            (a, b) =>
                ({ g: 0, p: 1, r: 2, h: 3, e: 3, c: 4 })[a.t] -
                { g: 0, p: 1, r: 2, h: 3, e: 3, c: 4 }[b.t],
        );
    for (const u of pending) {
        let b = occFor(u),
            best = null,
            bs = -Infinity;
        for (let y = 0; y < 5; y++)
            for (let x = 0; x < W; x++) {
                if (!canPlace(u, x, y, b)) continue;
                let score;
                const enemies = b.filter((v) => v && v.s !== u.s);
                const own = b.filter((v) => v && v.s === u.s);
                const minEnemy = Math.min(...enemies.map((v) => dist(x, y, v.x, v.y)));
                if (u.t === 'g') score = 8 - dist(x, y, 4, 1) * 1.6 + (y === 2 ? 2 : 0);
                else if (u.t === 'p') score = y * 2 - Math.abs(x - 4) * 0.4;
                else if (u.t === 'c')
                    score =
                        (4 - y) * 1.5 +
                        own.filter((v) => v.x === x && v.y > y && v.t !== 'c').length * 3;
                else if (u.t === 'h' || u.t === 'e') score = y * 1.6 + Math.abs(x - 4) * 0.7;
                else score = y * 1.7 + (x === 0 || x === 8 ? 1 : 0);
                score -= minEnemy * 0.18;
                score += rng() * 0.7;
                const candidate = { ...u, x, y };
                b[key(x, y)] = candidate;
                let lm = legal(candidate, b);
                score +=
                    lm.filter((q) => q.v).length * 2 +
                    Math.min(lm.filter((q) => !q.v).length, 4) * 0.25;
                b[key(x, y)] = null;
                if (score > bs) {
                    bs = score;
                    best = [x, y];
                }
            }
        if (best) place(u, ...best);
    }
}
function aiShop() {
    for (let pass = 0; pass < 3; pass++) {
        const slots = S.shops[1]
            .map((offer, i) => offer && { ...offer, i, score: aiBuyScore(offer) })
            .filter(Boolean);
        slots.sort((a, b) => b.score - a.score || a.i - b.i);
        for (const q of slots) {
            if (S.gold[1] < buyCost(1, q.t)) continue;
            const count = ownUnits(1).filter((u) => u.t === q.t && u.star === 1).length;
            if (
                S.round > 2 &&
                S.gold[1] <= 10 &&
                ownUnits(1).length > 6 &&
                count < MERGE_COUNT - 1 &&
                rng() < 0.55
            )
                continue;
            buy(1, q.i);
            deployAI();
        }
        if (S.gold[1] < 3 || pass === 2 || ownUnits(1).length >= 9 || rng() > 0.55) break;
        reroll(1);
    }
    deployAI();
}
function aiBuyScore({ t }) {
    const own = ownUnits(1),
        count = own.filter((u) => u.t === t && u.star === 1).length;
    return (
        count * 2.5 +
        (t === 'p' && own.length < 3 ? 3 : 0) +
        (t === 'r' ? 1 : 0) +
        (t === 'c' && own.length < 3 ? -4 : 0) +
        (t === 'g' && own.some((u) => u.t === 'g') ? -1 : 0) +
        rng() * 0.2
    );
}
function reset(useSeed = 1, { online = false, round = 1, bossMode = false } = {}) {
    uid = 0;
    seed = useSeed >>> 0 || 1;
    S = {
        phase: 'shop',
        raid: null,
        currentRound: null,
        lastRound: null,
        online,
        bossMode: bossMode && !online,
        ready: [false, false],
        pending: [null, null],
        deployElapsedMs: 0,
        shopElapsedTicks: 0,
        round,
        roundStartTick: 0,
        get timeMs() {
            return TIME.tickToMs(this.tick);
        },
        get elapsedMs() {
            return Math.min(
                roundDurationMs(this.round, this.bossMode),
                TIME.tickToMs(this.tick - this.roundStartTick),
            );
        },
        gold: [10, 10],
        goldReceipts: [[], []],
        shops: [[], []],
        matchSeed: seed,
        elementRolls: [0, 0],
        shopGeneration: [0, 0],
        shopTypeSeeds: [seed, shopSeedAfterBlock(seed)],
        augments: [[], []],
        augmentOffers: [[], []],
        rerollUsed: [false, false],
        augmentUses: [newRoundUses(), newRoundUses()],
        roundSynergies: [countSynergies([], 0), countSynergies([], 1)],
        lock: [false, false],
        units: [],
        fx: [],
        ramChains: [],
        fragments: [],
        judgments: [],
        logs: [],
        winner: null,
        stats: [
            { kills: 0, lost: 0 },
            { kills: 0, lost: 0 },
        ],
        tick: 0,
    };
    S.shops = [rollShop(0), S.bossMode ? [] : rollShop(1)];
    // Start combat randomness at the legacy post-opening-shop position.
    if (S.online) seed = S.shopTypeSeeds[0];
    S.units.push(unit('k', 0, 1, 4, 8));
    if (!S.bossMode) S.units.push(unit('k', 1, 1, 4, 1));
    prepareRaid();
    placementId = selection = null;
    mergePending = null;
    msg = '';
    prepareAugments();
    if (!S.online && !S.bossMode) aiShop();
    say(S.bossMode ? M.introBoss() : M.introShop());
    emitPresentation({ kind: 'reset' });
    dirty = true;
}
function beginDeployment() {
    if (
        S.phase !== 'shop' ||
        S.pending.some(Boolean) ||
        S.augmentOffers.some((offers) => offers.length)
    )
        return false;
    if (S.online && !S.ready.every(Boolean)) return false;
    freezeRoundSynergies();
    S.phase = 'deploy';
    emitPresentation({ kind: 'phase', phase: S.phase });
    S.deployElapsedMs = 0;
    placementId = selection = null;
    say(S.raid ? M.deployRaid() : M.deployVersus());
    return true;
}
function startBattle() {
    if (
        (S.phase !== 'shop' && S.phase !== 'deploy') ||
        S.pending.some(Boolean) ||
        S.augmentOffers.some((offers) => offers.length)
    )
        return;
    if (S.online && (S.phase !== 'deploy' || S.deployElapsedMs < deploymentDurationMs)) return;
    // A direct simulation entry also freezes the traits. Deployment freezes them earlier.
    // Existing survivors retain both the current deadline and the original charge duration.
    if (S.phase === 'shop') freezeRoundSynergies();
    S.phase = 'battle';
    beginReport(S, allBoard());
    emitPresentation({ kind: 'phase', phase: S.phase });
    S.roundStartTick = S.tick;
    S.fx = [];
    S.ramChains = [];
    S.fragments = [];
    S.judgments = [];
    if (S.raid) beginRaid();
    placementId = null;
    if (!get(selection) || !onBoard(get(selection))) selection = null;
    say(S.raid ? M.battleRaid() : M.battleVersus());
    event(`라운드 ${S.round} 전투 시작`);
    dirty = true;
}
function endRound() {
    if (S.bossMode) {
        const arena = S.raid[0];
        if (!arena.done) finishRaid(0, false, '시간 초과');
        if (!arena.won || S.round === BOSS_COUNT) {
            finish(arena.won ? 0 : 1);
            return;
        }
    }
    const wasRaid = !!S.raid;
    const payouts = [income(0), S.bossMode ? 0 : income(1)];
    endReport(S, payouts);
    if (wasRaid) endRaid();
    clearSummons();
    for (const u of allBoard()) {
        u.act = null;
        u.shield = 0;
        u.openingPending = false;
        u.followCrit = false;
    }
    S.fx = [];
    S.ramChains = [];
    S.fragments = [];
    S.judgments = [];
    S.phase = 'shop';
    emitPresentation({ kind: 'phase', phase: S.phase });
    S.ready = [false, false];
    S.shopElapsedTicks = 0;
    S.deployElapsedMs = 0;
    S.round++;
    S.rerollUsed = [false, false];
    S.augmentUses = [newRoundUses(), newRoundUses()];
    for (let s = 0; s < (S.bossMode ? 1 : 2); s++) {
        creditGold(s, payouts[s], 'income');
        if (!S.lock[s]) S.shops[s] = rollShop(s);
        S.lock[s] = false;
    }
    prepareRaid();
    prepareAugments();
    if (!S.online && !S.bossMode) aiShop();
    focusBench(selection);
    say(wasRaid ? M.raidEnd() : M.roundEnd());
    event(`라운드 ${S.round} · 병력 보충`);
    dirty = true;
}
// Create the actual neutral bosses when the shop opens, not at battle start.
// Their cells are reserved in each independent arena throughout preparation.
function prepareRaid() {
    const spec = raidSpec(S.round, S.bossMode, S.matchSeed);
    if (!spec) return;
    S.raid = (S.bossMode ? [0] : [0, 1]).map(() => ({
        bossId: null,
        done: false,
        won: false,
        rewardGold: 0,
        before: [],
    }));
    for (const side of S.raid.keys()) {
        const board = occ(arenaUnits(side));
        const choices = [];
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) if (!at(board, x, y)) choices.push({ x, y });
        const spawnY = side === 0 ? 3 : 6;
        const order = (q) => (side === 0 ? key(q.x, q.y) : key(W - 1 - q.x, H - 1 - q.y));
        choices.sort(
            (a, b) => dist(a.x, a.y, 4, spawnY) - dist(b.x, b.y, 4, spawnY) || order(a) - order(b),
        );
        const spawn = choices[0];
        if (!spawn) {
            S.raid[side].done = true;
            continue;
        }
        const boss = unit(spec.type, 1 - side, 1, spawn.x, spawn.y);
        boss.raidFor = side;
        boss.raidStats = { hp: spec.hp, atk: spec.atk };
        boss.hp = spec.hp;
        S.units.push(boss);
        S.raid[side].bossId = boss.id;
    }
}
function beginRaid() {
    for (const side of S.raid.keys()) {
        // Snapshot AFTER buying, placement and synergy freeze. Never recreate the boss.
        S.raid[side].before = arenaUnits(side)
            .filter((u) => u.raidFor == null)
            .map((u) => ({
                id: u.id,
                x: u.x,
                y: u.y,
                remainingMs: Math.max(-extraChargeMs(u.chargeDurationMs), u.readyAtMs - S.timeMs),
                chargeDurationMs: u.chargeDurationMs,
                prev: u.prev,
                artFace: u.artFace ?? 0,
            }));
    }
}
// Credit each newly crossed HP milestone immediately, once per arena.
export function awardRaidDamage(boss) {
    const side = boss.raidFor;
    const arena = S.raid?.[side];
    if (S.phase !== 'battle' || !arena || arena.done || arena.bossId !== boss.id) return 0;
    const earned = raidRewardGold(unitStat(boss, 'hp'), boss.hp);
    const added = Math.max(0, earned - arena.rewardGold);
    if (added) {
        arena.rewardGold += added;
        S.currentRound.sides[side].raidGold = arena.rewardGold;
        creditGold(side, added, 'raid', boss);
    }
    return added;
}
export function finishRaid(side, won, reason = won ? '보스 처치' : '장군 사망') {
    const arena = S.raid?.[side];
    if (!arena || arena.done) return;
    arena.done = true;
    arena.won = won;
    if (S.currentRound) S.currentRound.sides[side].won = won;
    S.fragments = S.fragments.filter((f) => f.side !== side);
    for (const u of arenaUnits(side)) u.act = null;
    event(`PvE · ${side === 0 ? '초' : '한'} ${reason} · 보상 ${arena.rewardGold}G`);
    invalidate();
}
function endRaid() {
    for (const side of S.raid.keys()) {
        const arena = S.raid[side];
        if (!arena.done) finishRaid(side, false, '시간 초과');
        for (const before of arena.before) {
            const u = S.units.find((v) => v.id === before.id);
            if (!u) continue;
            if (u.t === 'k' && u.dead) {
                u.dead = false;
                u.hp = 1;
            }
            if (!onBoard(u)) continue;
            u.x = before.x;
            u.y = before.y;
            u.readyAtMs = S.timeMs + before.remainingMs;
            u.chargeDurationMs = before.chargeDurationMs;
            u.prev = before.prev;
            u.artFace = before.artFace;
            u.act = null;
            u.shield = 0;
            u.openingPending = false;
            u.followCrit = false;
            u.regenCarry = 0;
        }
    }
    S.units = S.units.filter((u) => u.raidFor == null);
    S.raid = null;
}
function clearSummons() {
    S.units = S.units.filter((u) => !u.summoned);
    if (!get(selection)) selection = null;
}
function finish(w) {
    endReport(S, [0, 0], w);
    clearSummons();
    S.winner = w;
    S.phase = 'end';
    emitPresentation({ kind: 'phase', phase: S.phase, winner: w });
    for (const u of allBoard()) u.act = null;
    S.fx = [];
    S.ramChains = [];
    S.fragments = [];
    S.judgments = [];
    say(M.battleOver());
    dirty = true;
}
// Canonical commands carry a side assigned by the session, never by the packet.
export function applyShopCommand(side, command) {
    if (
        (!S.online && side !== 0) ||
        S.phase !== 'shop' ||
        (side !== 0 && side !== 1) ||
        !command ||
        command.round !== S.round
    )
        return false;
    const { kind, id, x, y, index, ready } = command;
    if (kind === 'augment') return typeof id === 'string' && chooseAugment(side, id);
    if (kind === 'ready') {
        if (
            !S.online ||
            typeof ready !== 'boolean' ||
            S.pending[side] ||
            S.augmentOffers[side].length
        )
            return false;
        S.ready[side] = ready;
        invalidate();
        return true;
    }
    if (S.ready[side]) return false;
    if (kind === 'merge') return Number.isInteger(id) && chooseMerge(id, side);
    if (!editable(side)) return false;
    if (kind === 'buy') return buy(side, index);
    if (kind === 'buyPlace') return buyPlace(side, index, x, y);
    if (kind === 'reroll') {
        const applied = reroll(side);
        if (applied && side === localSide) say(M.shopRefreshed());
        return applied;
    }
    if (kind === 'lock') {
        const applied = toggleLock(side);
        if (applied && side === localSide) say(S.lock[side] ? M.shopLocked() : M.shopUnlocked());
        return applied;
    }
    if (kind === 'sell') return Number.isInteger(id) && sell(id, side);
    if (kind === 'place') {
        if (![id, x, y].every(Number.isInteger)) return false;
        const u = get(id);
        return !!u && u.s === side && place(u, x, y);
    }
    return false;
}

// Called once per confirmed online shop frame, after its ordered commands.
export function advanceOnlineShop() {
    if (!S.online || S.phase !== 'shop') return;
    S.shopElapsedTicks++;
    invalidate();
    if (S.ready.every(Boolean)) {
        beginDeployment();
        return;
    }
    if (S.shopElapsedTicks !== ONLINE_SHOP_LIMIT_TICKS) return;
    for (const side of [0, 1]) {
        const augment = S.augmentOffers[side][0];
        if (augment) chooseAugment(side, augment);
        // Every canonical merge consumes two live units. Always reuse the
        // existing first keeper so chaining and effects match manual choice.
        while (S.pending[side]) {
            if (!chooseMerge(S.pending[side].eligible[0], side))
                throw new Error('Invalid pending merge at online shop deadline');
        }
        S.ready[side] = true;
    }
    beginDeployment();
}

export function advanceDeployment() {
    if (!S.online || S.phase !== 'deploy') return;
    S.deployElapsedMs = Math.min(deploymentDurationMs, S.deployElapsedMs + STEP_MS);
    if (S.deployElapsedMs >= deploymentDurationMs) startBattle();
    invalidate();
}

// Derived clocks and local presentation state are not part of the network snapshot.
export function captureMatchState() {
    const state = { ...S };
    delete state.timeMs;
    delete state.elapsedMs;
    return { uid, seed, state };
}

// Presentation DTO is distinct from the match snapshot: no RNG, command ledger,
// round accumulator or simulation ownership is sent over the frame lane.
export function projectMatch() {
    return {
        phase: S.phase,
        tick: S.tick,
        timeMs: S.timeMs,
        elapsedMs: S.elapsedMs,
        round: S.round,
        roundStartTick: S.roundStartTick,
        online: S.online,
        bossMode: S.bossMode,
        deployElapsedMs: S.deployElapsedMs,
        shopElapsedTicks: S.shopElapsedTicks,
        shopLimitTicks: S.online ? ONLINE_SHOP_LIMIT_TICKS : 0,
        shopGeneration: S.shopGeneration,
        winner: S.winner,
        lastRound: S.lastRound,
        units: S.units,
        fx: S.fx,
        fragments: S.fragments,
        judgments: S.judgments,
        raid: S.raid,
        ready: S.ready,
        pending: S.pending,
        gold: S.gold,
        goldReceipts: S.goldReceipts,
        shops: S.shops,
        lock: S.lock,
        augments: S.augments,
        augmentOffers: S.augmentOffers,
        augmentUses: S.augmentUses,
        roundSynergies: S.roundSynergies,
        matchSeed: S.matchSeed,
        stats: S.stats,
    };
}
function updateProjectionRecord(previous, next) {
    for (const key of Object.keys(previous)) {
        if (!Object.hasOwn(next, key)) delete previous[key];
    }
    return Object.assign(previous, next);
}
function reuseProjectedUnits(previous, next) {
    const actors = new Map(previous.map((unit) => [unit.id, unit]));
    return next.map((unit) => {
        const actor = actors.get(unit.id);
        if (!actor) return unit;
        // Keep identity for renderer WeakMap caches and currently picked/dragged views.
        if (
            actor.act &&
            unit.act &&
            actor.act.kind === unit.act.kind &&
            actor.act.startMs === unit.act.startMs
        ) {
            unit.act = updateProjectionRecord(actor.act, unit.act);
        }
        return updateProjectionRecord(actor, unit);
    });
}
function newProjectedBenchId(previous, next) {
    const seen = new Set(previous.units.map(({ id }) => id));
    return (
        next.units.findLast(
            (u) =>
                u.s === localSide &&
                u.raidFor == null &&
                !u.summoned &&
                u.x === null &&
                alive(u) &&
                !seen.has(u.id),
        )?.id ?? null
    );
}

export function applyMatchProjection(state, message, changeScene = false) {
    const wasShop = S?.phase === 'shop';
    const wasPlacing = placementId !== null && selection === placementId;
    // Read new confirmed arrivals before the identity-preserving merge mutates old actors.
    const added =
        !changeScene && wasShop && state.phase === 'shop' ? newProjectedBenchId(S, state) : null;
    if (S && !changeScene) state.units = reuseProjectedUnits(S.units, state.units);
    S = state;
    mergePending = S.pending[localSide];
    if (changeScene) {
        selection = placementId = null;
    } else {
        placementId = benchChoice(added ?? placementId);
        if (
            mergePending ||
            added !== null ||
            wasPlacing ||
            (wasShop && S.phase === 'deploy') ||
            !isVisible(get(selection))
        )
            selection = placementId;
    }
    if (message !== null) msg = message;
    invalidate();
}

function validImpactState(u, state) {
    const a = u.act;
    if (a?.kind !== 'airborne' && a?.kind !== 'shove' && a?.kind !== 'recover') return true;
    const now = TIME.tickToMs(state.tick);
    const point = (x, y) =>
        Number.isFinite(x) &&
        Number.isFinite(y) &&
        x >= 0 &&
        x <= W - 1 &&
        y >= 0 &&
        y <= H - 1 &&
        (!TYPES[u.t].palaceBound || palace(x, y, u.s));
    if (
        !onBoard(u) ||
        state.phase !== 'battle' ||
        !point(u.x, u.y) ||
        !point(a.fromX, a.fromY) ||
        !point(a.toX, a.toY) ||
        !Number.isFinite(a.startMs) ||
        !Number.isFinite(a.endMs) ||
        a.startMs > now ||
        a.endMs <= now
    )
        return false;
    if (a.kind === 'recover')
        return (
            a.toX === u.x && a.toY === u.y && a.startMs < a.walkStartMs && a.walkStartMs < a.endMs
        );
    return (
        Number.isFinite(a.peakHeight) &&
        (a.kind === 'airborne' ? a.peakHeight > 0 : a.peakHeight === 0) &&
        [a.motion?.vx, a.motion?.vy, a.motion?.rx, a.motion?.ry].every(Number.isSafeInteger) &&
        a.pathStartMs === now &&
        Array.isArray(a.path) &&
        a.path.length >= 2 &&
        a.path.every((p) => Array.isArray(p) && point(p[0], p[1])) &&
        (!a.interrupted ||
            (a.interrupted.kind !== 'airborne' &&
                a.interrupted.kind !== 'shove' &&
                a.interrupted.kind !== 'recover' &&
                Number.isFinite(a.interrupted.startMs) &&
                Number.isFinite(
                    a.interrupted.kind === 'strike' ? a.interrupted.hitMs : a.interrupted.endMs,
                ) &&
                point(a.interrupted.fromX, a.interrupted.fromY) &&
                point(a.interrupted.toX, a.interrupted.toY)))
    );
}
function adjacentCell(x, y, tx, ty) {
    return (
        [x, y, tx, ty].every(Number.isInteger) &&
        inside(x, y) &&
        inside(tx, ty) &&
        Math.max(Math.abs(x - tx), Math.abs(y - ty)) === 1
    );
}
function validSummon(u, state) {
    const a = u.act;
    if (u.summoned === undefined) return a?.kind !== 'summon';
    if (
        u.summoned !== true ||
        state.phase !== 'battle' ||
        u.t !== 'p' ||
        u.star >= MAX_STAR ||
        !abilityFor({ t: u.t, star: u.star + 1 }, state.augments[u.s]).reinforcementCount ||
        u.x === null ||
        u.raidFor != null
    )
        return false;
    if (a?.kind !== 'summon') return true;
    const now = TIME.tickToMs(state.tick);
    return (
        alive(u) &&
        a.toX === u.x &&
        a.toY === u.y &&
        adjacentCell(a.fromX, a.fromY, a.toX, a.toY) &&
        Number.isSafeInteger(a.startMs) &&
        a.startMs >= 0 &&
        a.startMs <= now &&
        a.endMs > now &&
        a.endMs === a.startMs + SUMMON_FLIGHT_MS
    );
}
export function judgmentCells(x, y, cross) {
    const cells = [[x, y]];
    if (cross)
        for (const [dx, dy] of ORTHOGONAL) if (inside(x + dx, y + dy)) cells.push([x + dx, y + dy]);
    return cells;
}
function validJudgments(state, byId) {
    if (!Array.isArray(state.judgments)) return false;
    const now = TIME.tickToMs(state.tick);
    for (const event of state.judgments) {
        const source = byId.get(event?.sourceId);
        if (
            !source ||
            state.phase !== 'battle' ||
            state.raid ||
            !Number.isInteger(event.x) ||
            !Number.isInteger(event.y) ||
            !inside(event.x, event.y) ||
            !Number.isSafeInteger(event.startMs) ||
            event.startMs < 0 ||
            event.startMs > now ||
            event.endMs <= now ||
            event.endMs !== event.startMs + JUDGMENT_DELAY_MS ||
            !Array.isArray(event.cells)
        )
            return false;
        const ability = abilityFor(source, state.augments[source.s]);
        if (!ability.judgmentPct) return false;
        const cells = judgmentCells(event.x, event.y, ability.cross);
        if (
            cells.length !== event.cells.length ||
            cells.some(([x, y], i) => x !== event.cells[i]?.[0] || y !== event.cells[i]?.[1])
        )
            return false;
    }
    return true;
}
function validFragments(state, byId, nextUid) {
    if (!Array.isArray(state.fragments)) return false;
    if (!state.fragments.length) return true;
    if (state.phase !== 'battle') return false;
    const now = TIME.tickToMs(state.tick);
    const volleys = new Map();
    for (const f of state.fragments) {
        const source = byId.get(f?.sourceId),
            target = byId.get(f?.excludeId);
        if (
            !source ||
            !validScreen(f.screen, nextUid, inside) ||
            !Number.isSafeInteger(f.excludeId) ||
            f.excludeId < 1 ||
            f.excludeId > nextUid ||
            source.s !== f.side ||
            target?.s === f.side ||
            !adjacentCell(f.fromX, f.fromY, f.x, f.y) ||
            !Number.isSafeInteger(f.startMs) ||
            f.startMs < 0 ||
            f.startMs > now ||
            f.endMs <= now ||
            f.endMs !== f.startMs + FRAGMENT_FLIGHT_MS
        )
            return false;
        const count = abilityFor(source, state.augments[source.s]).fragmentCount;
        if (!count) return false;
        const id = f.sourceId + ':' + f.startMs;
        if (!volleys.has(id)) volleys.set(id, new Set());
        const cells = volleys.get(id);
        const cell = key(f.x, f.y);
        if (cells.size >= count || cells.has(cell)) return false;
        cells.add(cell);
    }
    return true;
}
export function validMatchState(snapshot) {
    const { uid: nextUid, seed: nextSeed, state } = snapshot ?? {};
    if (
        !Number.isSafeInteger(nextUid) ||
        nextUid < 2 ||
        !Number.isInteger(nextSeed) ||
        nextSeed < 0 ||
        nextSeed > 0xffffffff ||
        state?.online !== true ||
        state.bossMode ||
        !['shop', 'deploy', 'battle', 'end'].includes(state.phase) ||
        !Number.isSafeInteger(state.round) ||
        state.round < 1 ||
        !Number.isSafeInteger(state.tick) ||
        state.tick < 0 ||
        !Number.isSafeInteger(state.roundStartTick) ||
        state.roundStartTick < 0 ||
        state.roundStartTick > state.tick ||
        !Number.isFinite(state.deployElapsedMs) ||
        state.deployElapsedMs < 0 ||
        state.deployElapsedMs > deploymentDurationMs ||
        !Number.isSafeInteger(state.shopElapsedTicks) ||
        state.shopElapsedTicks < 0 ||
        state.shopElapsedTicks > ONLINE_SHOP_LIMIT_TICKS ||
        (state.phase === 'shop' && state.shopElapsedTicks === ONLINE_SHOP_LIMIT_TICKS) ||
        !Array.isArray(state.units) ||
        state.units.length > 5000
    )
        return false;
    const pair = (values, predicate) =>
        Array.isArray(values) && values.length === 2 && values.every(predicate);
    if (
        !pair(state.ready, (value) => typeof value === 'boolean') ||
        !pair(state.lock, (value) => typeof value === 'boolean') ||
        !pair(state.gold, (value) => Number.isSafeInteger(value) && value >= 0) ||
        !pair(
            state.goldReceipts,
            (receipts) =>
                Array.isArray(receipts) &&
                receipts.length <= GOLD_RECEIPT_LIMIT &&
                receipts.every(
                    (r, i) =>
                        r &&
                        Number.isSafeInteger(r.seq) &&
                        r.seq > 0 &&
                        (i === 0 || r.seq === receipts[i - 1].seq + 1) &&
                        Number.isSafeInteger(r.amount) &&
                        r.amount > 0 &&
                        ['raid', 'income', 'sell'].includes(r.source) &&
                        ((r.x === null && r.y === null) ||
                            ([r.x, r.y].every(Number.isInteger) && inside(r.x, r.y))),
                ),
        ) ||
        !Number.isInteger(state.matchSeed) ||
        state.matchSeed < 1 ||
        state.matchSeed > 0xffffffff ||
        !pair(state.elementRolls, (n) => Number.isSafeInteger(n) && n >= 0) ||
        !pair(state.shopGeneration, (n) => Number.isSafeInteger(n) && n >= 0) ||
        state.shopGeneration[0] < 1 ||
        state.shopGeneration[1] < (state.bossMode ? 0 : 1) ||
        !pair(state.shopTypeSeeds, (n) => Number.isInteger(n) && n >= 0 && n < RNG_RANGE) ||
        state.elementRolls.some((n, side) => n !== SHOP_SIZE * state.shopGeneration[side]) ||
        !pair(state.rerollUsed, (v) => typeof v === 'boolean') ||
        !pair(
            state.augmentUses,
            (v) => v && Object.keys(newRoundUses()).every((key) => typeof v[key] === 'boolean'),
        ) ||
        !pair(
            state.augments,
            (ids) =>
                Array.isArray(ids) &&
                ids.length <= AUGMENT_ROUNDS.length &&
                new Set(ids).size === ids.length &&
                ids.every((id) => Object.hasOwn(AUGMENTS, id)),
        ) ||
        !pair(
            state.augmentOffers,
            (ids) =>
                Array.isArray(ids) &&
                (ids.length === 0 || ids.length === 3) &&
                new Set(ids).size === ids.length &&
                ids.every((id) => Object.hasOwn(AUGMENTS, id)),
        ) ||
        !pair(
            state.roundSynergies,
            (counts) =>
                counts &&
                ELEMENT_IDS.every(
                    (id) => Number.isInteger(counts[id]) && counts[id] >= 0 && counts[id] <= W * H,
                ),
        ) ||
        state.augmentOffers.some(
            (offers, side) =>
                offers.some((id) => state.augments[side].includes(id)) ||
                (offers.length &&
                    (state.phase !== 'shop' ||
                        state.ready[side] ||
                        !AUGMENT_ROUNDS.includes(state.round))),
        ) ||
        !pair(
            state.shops,
            (shop) =>
                Array.isArray(shop) &&
                shop.length === 5 &&
                shop.every(
                    (offer) =>
                        offer === null ||
                        (Object.hasOwn(TYPES, offer?.t) &&
                            TYPES[offer.t].cost > 0 &&
                            Object.hasOwn(ELEMENTS, offer.element)),
                ),
        ) ||
        !pair(
            state.pending,
            (p) =>
                p === null ||
                (Array.isArray(p.ids) && Array.isArray(p.eligible) && Object.hasOwn(TYPES, p.t)),
        ) ||
        !pair(
            state.stats,
            (v) => Number.isSafeInteger(v?.kills) && Number.isSafeInteger(v?.lost),
        ) ||
        !Array.isArray(state.fx) ||
        !Array.isArray(state.logs) ||
        ![null, -1, 0, 1].includes(state.winner)
    )
        return false;
    const byId = new Map();
    const cells = new Set();
    for (const u of state.units) {
        if (
            !u ||
            !Number.isSafeInteger(u.id) ||
            u.id < 1 ||
            u.id > nextUid ||
            byId.has(u.id) ||
            !Object.hasOwn(TYPES, u.t) ||
            !validImpactState(u, state) ||
            (u.s !== 0 && u.s !== 1) ||
            !Number.isInteger(u.star) ||
            u.star < 1 ||
            u.star > MAX_STAR ||
            !validSummon(u, state) ||
            !Number.isFinite(u.hp) ||
            u.hp < 0 ||
            !Number.isFinite(u.readyAtMs) ||
            (u.act?.screen !== undefined &&
                (u.t !== 'c' || !validScreen(u.act.screen, nextUid, inside))) ||
            !validChargeDuration(u.t, u.chargeDurationMs) ||
            !(u.t === 'k' || Object.hasOwn(BOSS_TYPES, u.t)
                ? u.element === null
                : Object.hasOwn(ELEMENTS, u.element)) ||
            typeof u.dead !== 'boolean' ||
            !(u.raidFor === null
                ? !Object.hasOwn(BOSS_TYPES, u.t) && u.raidStats === null
                : [0, 1].includes(u.raidFor) &&
                  u.s === 1 - u.raidFor &&
                  Object.hasOwn(BOSS_TYPES, u.t) &&
                  u.raidStats &&
                  Number.isSafeInteger(u.raidStats.hp) &&
                  u.raidStats.hp > 0 &&
                  Number.isSafeInteger(u.raidStats.atk) &&
                  u.raidStats.atk > 0 &&
                  state.raid !== null) ||
            !Number.isSafeInteger(u.shield) ||
            u.shield < 0 ||
            !Number.isSafeInteger(u.freeCopies) ||
            u.freeCopies < 0 ||
            !Number.isSafeInteger(u.regenCarry) ||
            u.regenCarry < 0 ||
            u.regenCarry >= 100000 ||
            typeof u.openingPending !== 'boolean' ||
            typeof u.followCrit !== 'boolean' ||
            (!(u.x === null && u.y === null) &&
                !([u.x, u.y].every(Number.isInteger) && inside(u.x, u.y)))
        )
            return false;
        byId.set(u.id, u);
        if (onBoard(u)) {
            const arenaOffset = state.raid ? (u.raidFor ?? u.s) * W * H : 0;
            const cell = key(u.x, u.y) + arenaOffset;
            if (cells.has(cell)) return false;
            cells.add(cell);
            if (u.act?.kind === 'move') {
                const a = u.act;
                const dest = key(a.toX, a.toY) + arenaOffset;
                if (
                    state.phase !== 'battle' ||
                    a.fromX !== u.x ||
                    a.fromY !== u.y ||
                    !Number.isInteger(a.toX) ||
                    !Number.isInteger(a.toY) ||
                    !inside(a.toX, a.toY) ||
                    (TYPES[u.t].palaceBound && !palace(a.toX, a.toY, u.s)) ||
                    !Number.isFinite(a.startMs) ||
                    !Number.isFinite(a.endMs) ||
                    a.startMs > TIME.tickToMs(state.tick) ||
                    a.endMs <= TIME.tickToMs(state.tick) ||
                    cells.has(dest)
                )
                    return false;
                cells.add(dest);
            }
        }
    }
    if (
        !validReports(state, nextUid, TYPES, inside, MAX_STAR) ||
        !state.units.every((u) =>
            validStrike(
                u,
                byId,
                TIME.tickToMs(state.tick),
                inside,
                abilityFor(u, state.augments[u.s]),
                TYPES[u.t],
            ),
        ) ||
        !validJudgments(state, byId) ||
        !validFragments(state, byId, nextUid) ||
        !Array.isArray(state.ramChains) ||
        state.ramChains.some((chain) => {
            const source = byId.get(chain?.sourceId);
            return (
                state.phase !== 'battle' ||
                state.raid !== null ||
                !source ||
                !abilityFor(source, state.augments[source.s]).chainPct ||
                !Array.isArray(chain.touched) ||
                !chain.touched.length ||
                new Set(chain.touched).size !== chain.touched.length ||
                !chain.touched.every((id) => byId.has(id))
            );
        })
    )
        return false;
    if ((state.raid !== null) !== isRaidRound(state.round)) return false;
    if (state.raid !== null) {
        const spec = raidSpec(state.round);
        const preparing = state.phase === 'shop' || state.phase === 'deploy';
        if (
            state.phase === 'end' ||
            !pair(
                state.raid,
                (a) =>
                    a &&
                    typeof a.done === 'boolean' &&
                    typeof a.won === 'boolean' &&
                    (!a.won || a.done) &&
                    Number.isSafeInteger(a.rewardGold) &&
                    a.rewardGold >= 0 &&
                    a.rewardGold <= RAID_REWARD_GOLD &&
                    (!a.won || a.rewardGold === RAID_REWARD_GOLD) &&
                    (a.bossId === null || Number.isSafeInteger(a.bossId)) &&
                    Array.isArray(a.before) &&
                    (!preparing || (!a.before.length && a.rewardGold === 0 && !a.won)) &&
                    a.before.every(
                        (v) =>
                            byId.has(v.id) &&
                            inside(v.x, v.y) &&
                            validChargeDuration(byId.get(v.id).t, v.chargeDurationMs) &&
                            Number.isSafeInteger(v.remainingMs) &&
                            v.remainingMs >= -extraChargeMs(v.chargeDurationMs) &&
                            v.remainingMs <= v.chargeDurationMs,
                    ),
            )
        )
            return false;
        for (const side of [0, 1]) {
            const a = state.raid[side];
            if (a.bossId === null) {
                if (!a.done || a.rewardGold !== 0 || state.units.some((u) => u.raidFor === side))
                    return false;
                continue;
            }
            const bosses = state.units.filter((u) => u.raidFor === side);
            const boss = bosses[0];
            if (
                bosses.length !== 1 ||
                boss.id !== a.bossId ||
                boss.t !== spec.type ||
                boss.raidStats.hp !== spec.hp ||
                boss.raidStats.atk !== spec.atk ||
                a.rewardGold < raidRewardGold(boss.raidStats.hp, boss.hp) ||
                (preparing &&
                    (a.done || boss.dead || boss.hp !== spec.hp || boss.act || !onBoard(boss)))
            )
                return false;
        }
    } else if (state.units.some((u) => u.raidFor !== null)) return false;
    return [0, 1].every(
        (side) => state.units.filter((u) => u.s === side && u.t === 'k').length === 1,
    );
}

export function restoreMatchState(snapshot) {
    if (!validMatchState(snapshot)) throw new Error('Invalid match snapshot');
    uid = snapshot.uid;
    seed = snapshot.seed;
    S = snapshot.state;
    Object.defineProperties(S, {
        timeMs: {
            enumerable: true,
            get() {
                return TIME.tickToMs(this.tick);
            },
        },
        elapsedMs: {
            enumerable: true,
            get() {
                return Math.min(
                    roundDurationMs(this.round, this.bossMode),
                    TIME.tickToMs(this.tick - this.roundStartTick),
                );
            },
        },
    });
    mergePending = S.pending[localSide];
    placementId = benchChoice(placementId);
    const inspected = get(selection);
    if (mergePending || !isVisible(inspected) || !onBoard(inspected)) selection = placementId;
    msg = '';
    invalidate();
}
function attacksFrom(u, b) {
    return legal(u, b).filter((q) => q.v);
}

export {
    TYPES,
    actionCooldownMs,
    initialReadyAtMs,
    formatCooldown,
    clamp,
    dist,
    key,
    inside,
    palace,
    ownHalf,
    stat,
    diagonals,
    unit,
    alive,
    onBoard,
    allBoard,
    isVisible,
    visibleBoard,
    visibleOcc,
    ownUnits,
    get,
    king,
    occ,
    at,
    legal,
    income,
    price,
    say,
    event,
    canPlace,
    place,
    groups,
    resolveMerges,
    chooseMerge,
    buy,
    sell,
    reroll,
    aiShop,
    reset,
    beginDeployment,
    startBattle,
    endRound,
    finish,
    attacksFrom,
};
