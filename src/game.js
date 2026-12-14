import { tickTime } from '../vendor/deterministic.js';
import {
    baseStats,
    starMultiplier,
    starAbilityValue,
    cooldownWithReduction,
    quantizeMs,
    COOLDOWN_QUANTUM_MS,
    MIN_ACTION_COOLDOWN_MS,
    REGEN_INTERVAL_MS,
    MAX_DAMAGE_REDUCTION_RATIO,
} from './balance.js';
import {
    ELEMENTS,
    ELEMENT_IDS,
    AUGMENTS,
    AUGMENT_ROUNDS,
    elementFor,
    offerAugments,
    countSynergies,
    augmentBonus,
    unitBonus,
} from './progression.js';
export const TICK_RATE = 10;
export const DEPLOYMENT = { flightMs: 480, staggerMs: 100, settleMs: 120 };
export const deploymentDurationMs =
    DEPLOYMENT.flightMs + DEPLOYMENT.staggerMs + DEPLOYMENT.settleMs;
export const TIME = tickTime({ tickRate: TICK_RATE });
export const W = 9,
    H = 10,
    STEP_MS = TIME.stepMs,
    ROUND_MS = 10000,
    BENCH = 9,
    MAX_STAR = 3;
const palaceMovement = '궁성의 선을 따라 한 칸. 궁성 밖으로 이동 불가.';
const TYPES = {
    p: {
        ...baseStats(1, 0.8, 1.5),
        name: '졸',
        glyph: '卒',
        cost: 1,
        role: '전선',
        movement: '앞·좌우 한 칸. 적 궁성의 전방 대각선도 가능.',
    },
    g: {
        ...baseStats(2, 1, 1.5),
        name: '사',
        glyph: '士',
        cost: 2,
        role: '호위',
        movement: palaceMovement,
    },
    h: {
        ...baseStats(1, 1, 1),
        name: '마',
        glyph: '馬',
        cost: 2,
        role: '기동',
        movement: '직선 한 칸 후 대각선 한 칸. 길이 막히면 불가.',
    },
    e: {
        ...baseStats(1.5, 1.6, 1.5),
        name: '상',
        glyph: '象',
        cost: 2,
        role: '우회',
        movement: '직선 한 칸 후 대각선 두 칸. 길이 막히면 불가.',
    },
    c: {
        ...baseStats(1, 3, 2),
        name: '포',
        glyph: '包',
        cost: 3,
        role: '화력',
        movement: '기물 하나를 넘어 이동·공격. 포는 넘거나 잡지 못함.',
    },
    r: {
        ...baseStats(2, 2, 1.8),
        name: '차',
        glyph: '車',
        cost: 3,
        role: '돌파',
        movement: '막히기 전까지 직선 이동. 궁성 대각선도 가능.',
    },
    k: {
        ...baseStats(3, 1, 2),
        name: '장군',
        glyph: '將',
        cost: 0,
        role: '생존 · 사망하면 패배',
        movement: palaceMovement,
    },
};
const BASE_REROLL_COST = 2;
function bonus(u, effect) {
    return unitBonus(S.augments[u.s], S.roundSynergies[u.s], u.element, effect);
}
function actionCooldownMs(u) {
    if (typeof u === 'string') return TYPES[u].cooldownMs;
    return cooldownWithReduction(TYPES[u.t].cooldownMs, bonus(u, 'cooldownReductionRatio'));
}
const formatCooldown = (u) =>
    (
        (typeof u === 'string'
            ? actionCooldownMs(u)
            : (u.chargeDurationMs ?? actionCooldownMs(u))) / 1000
    ).toFixed(1) + '초';
const initialReadyAtMs = (u) =>
    S.timeMs + (typeof u === 'string' ? actionCooldownMs(u) : TYPES[u.t].cooldownMs);
export function chargeAction(u, base = false) {
    u.chargeDurationMs = base ? TYPES[u.t].cooldownMs : actionCooldownMs(u);
    u.readyAtMs = S.timeMs + u.chargeDurationMs;
}
export function attackDamage(
    u,
    target,
    counter = false,
    { powerMultiplier = 1, attackBonusRatio = 0 } = {},
) {
    const attack =
        bonus(u, 'attackRatio') + (counter ? bonus(u, 'counterRatio') : 0) + attackBonusRatio;
    const support = starAbilityValue(target, 'adjacentGuardRatio');
    const adjacent =
        support > 0 &&
        onBoard(target) &&
        allBoard().some(
            (ally) => ally.s === target.s && dist(ally.x, ally.y, target.x, target.y) === 1,
        );
    const guard = clamp(
        bonus(target, 'damageReductionRatio') + (adjacent ? support : 0),
        0,
        MAX_DAMAGE_REDUCTION_RATIO,
    );
    const counterGuard = counter ? starAbilityValue(target, 'counterGuardRatio') : 0;
    return Math.max(
        1,
        Math.round(
            stat(u.t, u.star, 'atk') *
                powerMultiplier *
                (1 + attack) *
                (1 - guard) *
                (1 - counterGuard),
        ),
    );
}
export function healHp(u, amount) {
    if (!amount || !u || !alive(u)) return 0;
    const before = u.hp;
    u.hp = Math.min(stat(u.t, u.star, 'hp'), u.hp + Math.round(amount));
    return u.hp - before;
}
function heal(u, ratio) {
    return healHp(u, stat(u.t, u.star, 'hp') * ratio);
}
export function regenerateRound() {
    // 1000ms authored interval, using GameKit's elapsed time instead of N ticks.
    const elapsed = Math.floor(S.elapsedMs / REGEN_INTERVAL_MS);
    const previousMs = TIME.tickToMs(Math.max(0, S.tick - S.roundStartTick - 1));
    const previous = Math.floor(previousMs / REGEN_INTERVAL_MS);
    if (elapsed <= previous) return;
    for (const u of allBoard()) {
        const rate = stat(u.t, u.star, 'hp') * bonus(u, 'regenMaxHpRatioPerSec');
        const amount = Math.floor(rate * elapsed + 1e-8) - Math.floor(rate * previous + 1e-8);
        if (amount > 0) healHp(u, amount);
    }
}
export function rewardKillCharge(u) {
    const ratio = starAbilityValue(u, 'killChargeRatio');
    if (ratio)
        u.readyAtMs = Math.max(S.timeMs, u.readyAtMs - quantizeMs(u.chargeDurationMs * ratio));
}
export function synergyCounts(side) {
    return countSynergies(S.units, side);
}
export function rerollCost(side) {
    return !S.rerollUsed[side] && augmentBonus(S.augments[side], 'freeReroll')
        ? 0
        : BASE_REROLL_COST;
}
export function chooseAugment(side, id) {
    if (S.phase !== 'shop' || S.ready[side] || !S.augmentOffers[side]?.includes(id)) return false;
    S.augments[side].push(id);
    S.augmentOffers[side] = [];
    S.gold[side] += augmentBonus([id], 'instantGold');
    if (side === localSide) say(`전술 증강 · ${AUGMENTS[id].name} 선택 완료`);
    invalidate();
    return true;
}
function prepareAugments() {
    if (!AUGMENT_ROUNDS.includes(S.round)) return;
    S.augmentOffers = S.augments.map((owned) => offerAugments(S.matchSeed, S.round, owned));
    if (!S.online) chooseAugment(1, S.augmentOffers[1][0]);
}
function freezeRoundSynergies() {
    S.roundSynergies = [synergyCounts(0), synergyCounts(1)];
    for (const u of allBoard()) {
        if (S.round === 1 || u.deployedRound === S.round) chargeAction(u);
    }
}
const ODDS = [
    ['p', 0.3],
    ['g', 0.15],
    ['h', 0.15],
    ['e', 0.15],
    ['c', 0.125],
    ['r', 0.125],
];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
    dist = (x, y, a, b) => Math.abs(x - a) + Math.abs(y - b),
    key = (x, y) => y * W + x;
const inside = (x, y) => x >= 0 && x < W && y >= 0 && y < H;
const palace = (x, y, s) => x >= 3 && x <= 5 && (s === 0 ? y >= 7 && y <= 9 : y >= 0 && y <= 2);
const ownHalf = (y, s) => (s === 0 ? y >= 5 : y <= 4);
const fwd = (s) => (s === 0 ? -1 : 1);
const stat = (t, star, k) => Math.round(TYPES[t][k] * starMultiplier(star));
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
export let localSide = 0;
export function setLocalSide(side) {
    if (side !== 0 && side !== 1) throw new RangeError('Invalid player side');
    localSide = side;
    mergePending = S?.pending[side] ?? null;
    selection = null;
    invalidate();
}
export let S,
    selection = null,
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
    selection = id;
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
    invalidate();
    return true;
}
function rng() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
}
function roll() {
    let r = rng();
    for (const [t, p] of ODDS) {
        r -= p;
        if (r < 0) return t;
    }
    return 'r';
}
function rollShop(side) {
    return Array.from({ length: 5 }, () => ({
        t: roll(),
        element: elementFor(S.matchSeed, side, ++S.elementRolls[side]),
    }));
}
function unit(t, s, star = 1, x = null, y = null, element = null) {
    return {
        id: ++uid,
        t,
        s,
        element,
        star,
        x,
        y,
        hp: stat(t, star, 'hp'),
        readyAtMs: initialReadyAtMs(t),
        chargeDurationMs: TYPES[t].cooldownMs,
        momentum: false,
        act: null,
        prev: null,
        dead: false,
        deployedRound: null,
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
    return !!u && !(S.phase === 'shop' && u.s !== localSide && u.deployedRound === S.round);
}
function visibleBoard() {
    return allBoard().filter(isVisible);
}
function ownUnits(s) {
    return S.units.filter((u) => u.s === s && alive(u));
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
function legal(u, b) {
    if (!onBoard(u)) return [];
    const { x, y, t, s } = u,
        out = [];
    const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
    ];
    if (t === 'r' || t === 'c') {
        let lines = dirs
            .map(([dx, dy]) => {
                let l = [];
                for (let a = x + dx, z = y + dy; inside(a, z); a += dx, z += dy) l.push([a, z]);
                return l;
            })
            .concat(palLines(x, y));
        for (const line of lines) {
            let screen = false;
            for (const [a, z] of line) {
                const v = at(b, a, z);
                if (t === 'r') {
                    if (!v || v.s !== s) out.push({ x: a, y: z, v });
                    if (v) break;
                } else if (!screen) {
                    if (v) {
                        if (v.t === 'c') break;
                        screen = true;
                    }
                } else {
                    if (!v) out.push({ x: a, y: z, v: null });
                    else {
                        if (v.s !== s && v.t !== 'c') out.push({ x: a, y: z, v });
                        break;
                    }
                }
            }
        }
    } else if (t === 'h' || t === 'e') {
        const n = t === 'h' ? 1 : 2;
        for (const [dx, dy] of dirs) {
            const a = x + dx,
                z = y + dy;
            if (!inside(a, z) || at(b, a, z)) continue;
            for (const sign of [-1, 1]) {
                const vx = dx || sign,
                    vy = dy || sign;
                let blocked = false;
                for (let i = 1; i < n; i++)
                    if (!inside(a + vx * i, z + vy * i) || at(b, a + vx * i, z + vy * i))
                        blocked = true;
                if (!blocked) addLegal(out, u, b, a + vx * n, z + vy * n);
            }
        }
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
    } else if (t === 'g' || t === 'k') {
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
    return 5 + Math.min(5, Math.floor(S.gold[s] / 10)) + augmentBonus(S.augments[s], 'roundGold');
}
function price(u) {
    const c = TYPES[u.t].cost;
    return u.star === 1 ? c : c * Math.pow(3, u.star - 1) - (c === 1 ? 0 : 1);
}
function say(t) {
    msg = t;
    dirty = true;
}
function event(t) {
    S.logs.unshift(t);
    if (S.logs.length > 8) S.logs.pop();
    dirty = true;
}
function canPlace(u, x, y, b = occ()) {
    return (
        alive(u) &&
        u.x === null &&
        inside(x, y) &&
        ownHalf(y, u.s) &&
        !at(b, x, y) &&
        (u.t !== 'g' || palace(x, y, u.s))
    );
}
function place(u, x, y) {
    if (!u || !editable(u.s) || !canPlace(u, x, y)) return false;
    u.x = x;
    u.y = y;
    u.deployedRound = S.round;
    chargeAction(u, true);
    u.prev = null;
    dirty = true;
    return true;
}
function groups(s) {
    let m = {};
    for (const u of ownUnits(s))
        if (u.t !== 'k' && u.star < MAX_STAR) {
            let k = u.t + u.star;
            (m[k] ??= []).push(u);
        }
    return Object.values(m).filter((g) => g.length >= 3);
}
function mergeGroup(g, anchor) {
    const other = g
        .filter((u) => u.id !== anchor.id)
        .sort(
            (a, b) =>
                (a.x !== null) - (b.x !== null) ||
                a.hp / stat(a.t, a.star, 'hp') - b.hp / stat(b.t, b.star, 'hp') ||
                a.id - b.id,
        )
        .slice(0, 2);
    if (other.length !== 2) return;
    for (const u of other) {
        u.dead = true;
        u.act = null;
        if (selection === u.id) selection = null;
    }
    anchor.star++;
    anchor.hp = stat(anchor.t, anchor.star, 'hp');
    anchor.act = null;
    event(`${anchor.s ? '한' : '초'} ${TYPES[anchor.t].name} ${anchor.star}성 합성!`);
    if (anchor.s === localSide) {
        selection = anchor.id;
        say(`${TYPES[anchor.t].name} ${anchor.star}성 · 체력 완전 회복`);
    }
    dirty = true;
}
function resolveMerges(s) {
    setPending(s, null);
    for (let count = 0; count < 50; count++) {
        const g = groups(s)[0];
        if (!g) return;
        let board = g.filter(onBoard);
        if ((S.online || s === 0) && board.length > 1) {
            setPending(s, {
                ids: g.map((u) => u.id),
                eligible: board.map((u) => u.id),
                t: g[0].t,
                star: g[0].star,
            });
            if (s === localSide) {
                selection = null;
                say('합성: 장기판에서 남길 기물을 선택하세요.');
            }
            return;
        }
        let anchor = board.sort((a, b) => b.hp - a.hp)[0] || g[0];
        mergeGroup(g, anchor);
    }
}
function chooseMerge(id, s = localSide) {
    const pending = S.pending[s];
    if (S.phase !== 'shop' || S.ready[s] || !pending?.eligible.includes(id)) return false;
    const g = pending.ids.map(get).filter(Boolean),
        u = get(id);
    if (!u || u.s !== s || g.length < 3) return false;
    mergeGroup(g, u);
    setPending(s, null);
    resolveMerges(s);
    return true;
}
function buy(s, i) {
    if (!editable(s) || !Number.isInteger(i) || i < 0 || i >= S.shops[s].length) return false;
    const offer = S.shops[s][i];
    if (!offer || S.gold[s] < TYPES[offer.t].cost) return false;
    const { t, element } = offer;
    const bench = ownUnits(s).filter((u) => u.x === null);
    const matching = ownUnits(s).filter((u) => u.t === t && u.star === 1).length;
    if (bench.length >= BENCH && matching < 2) return false;
    S.gold[s] -= TYPES[t].cost;
    S.shops[s][i] = null;
    const u = unit(t, s, 1, null, null, element);
    S.units.push(u);
    if (s === localSide) {
        selection = u.id;
        say(`${TYPES[t].name} 구매 · 내 진영의 빈자리를 선택`);
    }
    resolveMerges(s);
    dirty = true;
    return true;
}
function sell(id = selection, s = localSide) {
    if (!editable(s)) return false;
    const u = get(id);
    if (!u || u.s !== s || u.t === 'k') return false;
    S.gold[s] += price(u);
    u.dead = true;
    u.act = null;
    if (s === localSide) {
        selection = null;
        say(`${TYPES[u.t].name} 판매 · +${price(u)} G`);
    }
    dirty = true;
    return true;
}
function reroll(s) {
    const cost = rerollCost(s);
    if (!editable(s) || S.gold[s] < cost) return false;
    S.gold[s] -= cost;
    S.rerollUsed[s] = true;
    S.shops[s] = rollShop(s);
    S.lock[s] = false;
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
        let b = occ(),
            best = null,
            bs = -Infinity;
        for (let y = 0; y < 5; y++)
            for (let x = 0; x < W; x++) {
                if (!canPlace(u, x, y, b)) continue;
                let score = 0;
                const enemies = S.units.filter((v) => onBoard(v) && v.s === 0);
                const own = S.units.filter((v) => onBoard(v) && v.s === 1);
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
            if (S.gold[1] < TYPES[q.t].cost) continue;
            const count = ownUnits(1).filter((u) => u.t === q.t && u.star === 1).length;
            if (
                S.round > 2 &&
                S.gold[1] <= 10 &&
                ownUnits(1).length > 6 &&
                count < 2 &&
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
function reset(useSeed = 1, { online = false } = {}) {
    uid = 0;
    seed = useSeed >>> 0 || 1;
    S = {
        phase: 'shop',
        online,
        ready: [false, false],
        pending: [null, null],
        deployElapsedMs: 0,
        round: 1,
        roundStartTick: 0,
        get timeMs() {
            return TIME.tickToMs(this.tick);
        },
        get elapsedMs() {
            return Math.min(ROUND_MS, TIME.tickToMs(this.tick - this.roundStartTick));
        },
        gold: [10, 10],
        shops: [[], []],
        matchSeed: seed,
        elementRolls: [0, 0],
        augments: [[], []],
        augmentOffers: [[], []],
        rerollUsed: [false, false],
        roundSynergies: [countSynergies([], 0), countSynergies([], 1)],
        lock: [false, false],
        units: [],
        fx: [],
        logs: [],
        winner: null,
        stats: [
            { kills: 0, lost: 0 },
            { kills: 0, lost: 0 },
        ],
        tick: 0,
    };
    S.shops = [rollShop(0), rollShop(1)];
    S.units.push(unit('k', 0, 1, 4, 8), unit('k', 1, 1, 4, 1));
    selection = null;
    mergePending = null;
    msg = '';
    prepareAugments();
    if (!S.online) aiShop();
    say('첫 상점에서 병력을 구매하고 배치하세요.');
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
    S.deployElapsedMs = 0;
    selection = null;
    say('양쪽의 신규 병력이 전장에 합류합니다.');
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
    S.roundStartTick = S.tick;
    S.fx = [];
    if (!get(selection) || !onBoard(get(selection))) selection = null;
    say('전투 중 · 모든 기물이 자동으로 행동합니다.');
    event(`라운드 ${S.round} 전투 시작`);
    dirty = true;
}
function endRound() {
    for (const u of allBoard()) {
        u.act = null;
        if (u.t !== 'k') heal(u, augmentBonus(S.augments[u.s], 'roundHealRatio'));
    }
    S.fx = [];
    S.phase = 'shop';
    S.ready = [false, false];
    S.deployElapsedMs = 0;
    S.round++;
    S.rerollUsed = [false, false];
    for (let s = 0; s < 2; s++) {
        S.gold[s] += income(s);
        if (!S.lock[s]) S.shops[s] = rollShop(s);
        S.lock[s] = false;
    }
    prepareAugments();
    if (!S.online) aiShop();
    say('전투 종료 · 생존 기물의 위치와 체력이 유지됩니다.');
    event(`라운드 ${S.round} · 병력 보충`);
    dirty = true;
}
function finish(w) {
    S.winner = w;
    S.phase = 'end';
    for (const u of allBoard()) u.act = null;
    S.fx = [];
    say('전투 종료');
    dirty = true;
}
// Canonical commands carry a side assigned by the session, never by the packet.
export function applyShopCommand(side, command) {
    if (
        !S.online ||
        S.phase !== 'shop' ||
        (side !== 0 && side !== 1) ||
        !command ||
        command.round !== S.round
    )
        return false;
    const { kind, id, x, y, index, ready } = command;
    if (kind === 'augment') return typeof id === 'string' && chooseAugment(side, id);
    if (kind === 'ready') {
        if (typeof ready !== 'boolean' || S.pending[side] || S.augmentOffers[side].length)
            return false;
        S.ready[side] = ready;
        invalidate();
        return true;
    }
    if (S.ready[side]) return false;
    if (kind === 'merge') return Number.isInteger(id) && chooseMerge(id, side);
    if (!editable(side)) return false;
    if (kind === 'buy') return buy(side, index);
    if (kind === 'reroll') {
        const applied = reroll(side);
        if (applied && side === localSide) say('새 기물 5개가 등장했습니다.');
        return applied;
    }
    if (kind === 'lock') {
        const applied = toggleLock(side);
        if (applied && side === localSide)
            say(S.lock[side] ? '다음 라운드까지 현재 상점을 유지합니다.' : '상점 잠금 해제');
        return applied;
    }
    if (kind === 'sell') return Number.isInteger(id) && sell(id, side);
    if (kind === 'place') {
        if (![id, x, y].every(Number.isInteger)) return false;
        const u = get(id);
        const applied = !!u && u.s === side && place(u, x, y);
        if (applied && side === localSide) {
            select(id);
            say(`${TYPES[u.t].name} 배치 완료 · 게이지가 찰 때까지 행동 불가`);
        }
        return applied;
    }
    return false;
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

export function validMatchState(snapshot) {
    const { uid: nextUid, seed: nextSeed, state } = snapshot ?? {};
    if (
        !Number.isSafeInteger(nextUid) ||
        nextUid < 2 ||
        !Number.isInteger(nextSeed) ||
        nextSeed < 0 ||
        nextSeed > 0xffffffff ||
        state?.online !== true ||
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
        !Number.isInteger(state.matchSeed) ||
        state.matchSeed < 1 ||
        state.matchSeed > 0xffffffff ||
        !pair(state.elementRolls, (n) => Number.isSafeInteger(n) && n >= 0) ||
        !pair(state.rerollUsed, (v) => typeof v === 'boolean') ||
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
                    (id) => Number.isInteger(counts[id]) && counts[id] >= 0 && counts[id] <= 6,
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
                            offer.t !== 'k' &&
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
    const ids = new Set();
    const cells = new Set();
    for (const u of state.units) {
        if (
            !u ||
            !Number.isSafeInteger(u.id) ||
            u.id < 1 ||
            u.id > nextUid ||
            ids.has(u.id) ||
            !Object.hasOwn(TYPES, u.t) ||
            (u.s !== 0 && u.s !== 1) ||
            !Number.isInteger(u.star) ||
            u.star < 1 ||
            u.star > MAX_STAR ||
            !Number.isFinite(u.hp) ||
            u.hp < 0 ||
            !Number.isFinite(u.readyAtMs) ||
            !Number.isInteger(u.chargeDurationMs) ||
            u.chargeDurationMs < MIN_ACTION_COOLDOWN_MS ||
            u.chargeDurationMs > TYPES[u.t].cooldownMs ||
            u.chargeDurationMs % COOLDOWN_QUANTUM_MS !== 0 ||
            typeof u.momentum !== 'boolean' ||
            !(u.t === 'k' ? u.element === null : Object.hasOwn(ELEMENTS, u.element)) ||
            typeof u.dead !== 'boolean' ||
            (!(u.x === null && u.y === null) &&
                !([u.x, u.y].every(Number.isInteger) && inside(u.x, u.y)))
        )
            return false;
        ids.add(u.id);
        if (onBoard(u)) {
            const cell = key(u.x, u.y);
            if (cells.has(cell)) return false;
            cells.add(cell);
        }
    }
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
                return Math.min(ROUND_MS, TIME.tickToMs(this.tick - this.roundStartTick));
            },
        },
    });
    mergePending = S.pending[localSide];
    if (!isVisible(get(selection))) selection = null;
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
