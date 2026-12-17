// Deterministic raid definitions and board-pattern selection. All times are ms.
import { RANGED, isShot } from './raid-ranged.js';
import { statelessRandom } from '../vendor/deterministic.js';
import { SOLO_PATTERNS, soloStrike } from './raid-patterns.js';

export const RAID_URGENT_MS = 500;
export const RAID_ROUND_MS = 30_000;
export const RAID_REWARD_GOLD = 5;
export function raidRewardGold(maxHp, hp) {
    return Math.floor((Math.max(0, maxHp - Math.max(0, hp)) * RAID_REWARD_GOLD) / maxHp);
}
const ACTION_COOLDOWN_MS = 1500;
const BOSS_MASS = 1.5;
const WINDUP_MS = 1000;
const SWEEP = Object.freeze({
    pattern: 'sweep',
    windupMs: 500,
    strikeMs: 200,
    impact: { direction: 'radial', push: 5, lift: 7.5 },
});
const MOBILE_ATTACKS = {
    melee: { windupMs: 500, strikeMs: 300, impact: { direction: 'radial', push: 2.5, lift: 3 } },
    charge: { windupMs: 500, strikeMs: 400, impact: { direction: 'forward', push: 5, lift: 5 } },
    pounce: { windupMs: 500, strikeMs: 500, impact: { direction: 'radial', push: 3.5, lift: 5 } },
    shot: { windupMs: 500, strikeMs: 500, impact: { direction: 'radial', push: 1, lift: 1 } },
    slam: { windupMs: 500, strikeMs: 300, impact: { direction: 'radial', push: 2.5, lift: 6 } },
};
export function raidAttack(type, pattern) {
    if (type.melee?.pattern === pattern) return type.melee;
    return type.tactics ? MOBILE_ATTACKS[isShot(pattern) ? 'shot' : pattern] : type;
}
const STANDARD = {
    bt: {
        name: { ko: '수호 거북', en: 'Guardian Turtle' },
        glyph: '龜',
        cost: 0,
        hp: 350,
        atk: 35,
        cooldownMs: ACTION_COOLDOWN_MS,
        mass: BOSS_MASS,
        windupMs: WINDUP_MS,
        strikeMs: 300,
        pattern: 'slam',
        impact: { direction: 'radial', push: 2.5, lift: 6 },
        role: { ko: '범위 압박', en: 'Area Pressure' },
        movement: {
            ko: '한 칸씩 다가와 주변 8칸을 내려찍어요.',
            en: 'Move one cell at a time and slam the 8 surrounding cells.',
        },
    },
    bb: {
        name: { ko: '산멧돼지', en: 'Mountain Boar' },
        glyph: '豕',
        cost: 0,
        hp: 550,
        atk: 50,
        cooldownMs: ACTION_COOLDOWN_MS,
        mass: BOSS_MASS,
        windupMs: WINDUP_MS,
        strikeMs: 400,
        range: 5,
        widenFrom: 3,
        pattern: 'charge',
        melee: SWEEP,
        impact: { direction: 'forward', push: 5, lift: 5 },
        role: { ko: '직선 돌진', en: 'Linear Charge' },
        movement: {
            ko: '아군이 가까이 붙으면 주변 5칸을 반원 모양으로 휩쓸어요. 떨어져 있으면 최대 5칸까지 돌진하고, 세 번째 칸부터는 양옆도 공격해요.',
            en: 'If allies are close, sweep 5 surrounding cells in a semicircle. If they are far, charge up to 5 cells, also attacking both sides from the third cell on.',
        },
    },
    bg: {
        name: { ko: '산군 호랑이', en: 'Mountain Tiger' },
        glyph: '虎',
        cost: 0,
        hp: 750,
        atk: 65,
        cooldownMs: ACTION_COOLDOWN_MS,
        mass: BOSS_MASS,
        windupMs: WINDUP_MS,
        strikeMs: 500,
        pattern: 'pounce',
        melee: SWEEP,
        impact: { direction: 'radial', push: 3.5, lift: 7 },
        role: { ko: '도약 습격', en: 'Leaping Ambush' },
        movement: {
            ko: '아군이 가까이 붙으면 주변 5칸을 반원 모양으로 휩쓸어요. 떨어져 있으면 멀리 있는 아군 옆으로 뛰어들어 착지한 칸과 상하좌우 4칸, 앞쪽 대각선 2칸을 공격해요.',
            en: 'If allies are close, sweep 5 surrounding cells in a semicircle. If they are far, leap beside a distant ally and attack the landing cell, the 4 orthogonal cells, and the 2 front-diagonal cells.',
        },
    },
};
const STANDARD_ORDER = Object.keys(STANDARD);
const ROSTER_IDS = Object.keys(SOLO_PATTERNS);
export const BOSS_COUNT = ROSTER_IDS.length;
export const BOSS_TYPES = Object.freeze({
    ...STANDARD,
    ...Object.fromEntries(
        ROSTER_IDS.map((id) => [
            id,
            {
                ...STANDARD.bt,
                ...SOLO_PATTERNS[id],
                melee: SWEEP,
                movement: {
                    ko:
                        SOLO_PATTERNS[id].movement.ko +
                        ' 가까이 붙으면 주변 5칸을 휩쓸고, 떨어지면 ' +
                        RANGED[SOLO_PATTERNS[id].ranged].name.ko +
                        ' 기술을 써요.',
                    en:
                        SOLO_PATTERNS[id].movement.en +
                        ' Up close it sweeps 5 surrounding cells; from afar it uses ' +
                        RANGED[SOLO_PATTERNS[id].ranged].name.en +
                        '.',
                },
            },
        ]),
    ),
});

// Reconstruct the same permutation for the solo board and reports without
// advancing the shop/combat random stream or serializing a second copy of the order.
const RAID_SEED = 0x52414944; // RAID
function rosterBoss(matchSeed, slot) {
    const order = ROSTER_IDS.slice();
    for (let i = order.length - 1; i > 0; i--) {
        const j = statelessRandom(matchSeed ^ RAID_SEED, i) % (i + 1);
        [order[i], order[j]] = [order[j], order[i]];
        if (i === slot) break;
    }
    return order[slot];
}
const DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
];
// Clockwise in the attacking arena. Five consecutive neighbours span 180°.
const RING = [
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
];
function meleeSweep(boss, inside, at) {
    const sign = boss.raidFor === 0 ? 1 : -1;
    const ring = RING.map(([dx, dy]) => {
        const x = boss.x + sign * dx,
            y = boss.y + sign * dy;
        return { x, y, occupied: at(x, y)?.s === boss.raidFor };
    });
    if (!ring.some((p) => p.occupied)) return null;
    let best = null,
        most = 0;
    for (let i = 0; i < ring.length; i++) {
        const center = ring[i];
        const cells = [];
        let hits = 0;
        for (let j = -2; j <= 2; j++) {
            const p = ring[(i + j + ring.length) % ring.length];
            if (!inside(p.x, p.y)) continue;
            cells.push([p.x, p.y]);
            if (p.occupied) hits++;
        }
        if (hits > most || (hits === most && center.occupied && !best?.centered)) {
            most = hits;
            best = {
                cells,
                dx: center.x - boss.x,
                dy: center.y - boss.y,
                centered: center.occupied,
            };
        }
    }
    return {
        kind: 'strike',
        pattern: SWEEP.pattern,
        x: boss.x,
        y: boss.y,
        cells: best.cells,
        dx: best.dx,
        dy: best.dy,
    };
}
export const isRaidRound = (round, bossMode = false) =>
    bossMode ? round >= 1 && round <= BOSS_COUNT : round <= 3 || round % 3 === 0;
export function raidSpec(round, bossMode = false, matchSeed = 1) {
    if (!isRaidRound(round, bossMode)) return null;
    const index = (bossMode || round <= 3 ? round : round / 3 + 2) - 1;
    // Difficulty follows the original three-round curve, independent of the drawn boss.
    const base = STANDARD_ORDER[index % STANDARD_ORDER.length];
    const tier = Math.floor(index / STANDARD_ORDER.length);
    const type = bossMode ? rosterBoss(matchSeed, index) : base;
    const def = STANDARD[base];
    return {
        type,
        hp: Math.round(def.hp * (1 + 0.75 * tier)),
        atk: Math.round(def.atk * (1 + 0.25 * tier)),
        tier,
    };
}
export function raidPlan(boss, players, board, width, height, nowMs = 0) {
    const type = BOSS_TYPES[boss.t];
    const inside = (x, y) => x >= 0 && x < width && y >= 0 && y < height;
    const at = (x, y) => (inside(x, y) ? board[y * width + x] : null);
    const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    const relative = (x, y) =>
        boss.raidFor === 0 ? y * width + x : (height - 1 - y) * width + width - 1 - x;
    const targets = players
        .slice()
        .sort((a, b) => dist(boss, a) - dist(boss, b) || relative(a.x, a.y) - relative(b.x, b.y));
    if (!targets.length) return null;
    function approach() {
        const target = targets[0];
        const moves = DIRS.map(([dx, dy]) => ({ x: boss.x + dx, y: boss.y + dy })).filter(
            ({ x, y }) => inside(x, y) && !at(x, y),
        );
        moves.sort(
            (a, b) => dist(a, target) - dist(b, target) || relative(a.x, a.y) - relative(b.x, b.y),
        );
        return moves.length ? { kind: 'move', ...moves[0] } : null;
    }

    const around = (x, y, diagonal) => {
        const cells = [];
        for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++)
                if (inside(x + dx, y + dy) && (diagonal || Math.abs(dx) + Math.abs(dy) <= 1))
                    cells.push([x + dx, y + dy]);
        return cells;
    };
    const sweep = type.melee ? meleeSweep(boss, inside, at) : null;
    if (type.tactics) {
        return soloStrike(type, { boss, targets, inside, at, ring: RING, nowMs, sweep });
    }
    if (sweep) return sweep;
    // Add the two cells perpendicular to a cardinal direction.
    const addFlanks = (cells, x, y, dx, dy) => {
        if (inside(x - dy, y + dx)) cells.push([x - dy, y + dx]);
        if (inside(x + dy, y - dx)) cells.push([x + dy, y - dx]);
    };
    const strike = (cells, x, y) => ({ kind: 'strike', pattern: type.pattern, cells, x, y });
    const bestStrike = (plans) =>
        plans
            .map((plan) => ({
                plan,
                hits: plan.cells.filter(([x, y]) => at(x, y)?.s === boss.raidFor).length,
            }))
            .sort(
                (a, b) =>
                    b.hits - a.hits ||
                    relative(a.plan.x, a.plan.y) - relative(b.plan.x, b.plan.y) ||
                    relative(...a.plan.cells.at(-1)) - relative(...b.plan.cells.at(-1)),
            )
            .find(({ hits }) => hits)?.plan;
    if (type.pattern === 'slam') {
        const cells = around(boss.x, boss.y, true).filter(([x, y]) => x !== boss.x || y !== boss.y);
        if (cells.some(([x, y]) => at(x, y)?.s === boss.raidFor))
            return strike(cells, boss.x, boss.y);
    }
    if (type.pattern === 'charge') {
        const lanes = [];
        for (const [dx, dy] of DIRS) {
            const cells = [];
            // A wall or occupied last cell limits travel, not the telegraphed hit line.
            let landing = [boss.x, boss.y];
            for (let n = 1; n <= type.range; n++) {
                const x = boss.x + dx * n,
                    y = boss.y + dy * n;
                if (!inside(x, y)) break;
                if (n >= type.widenFrom) addFlanks(cells, x, y, dx, dy);
                cells.push([x, y]);
                if (!at(x, y)) landing = [x, y];
            }
            if (cells.length) lanes.push({ ...strike(cells, ...landing), dx, dy });
        }
        const charge = bestStrike(lanes);
        if (charge) return charge;
    }
    if (type.pattern === 'pounce') {
        const landingStrike = ([x, y]) => {
            const cells = around(x, y, false);
            // Resolve simultaneous hits in the same side-relative order in both arenas.
            if (boss.raidFor === 1) cells.reverse();
            const dx = x - boss.x,
                dy = y - boss.y;
            // Snap the jump to its dominant axis, preferring vertical on ties.
            const forwardX = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0;
            const forwardY = forwardX ? 0 : Math.sign(dy);
            addFlanks(cells, x + forwardX, y + forwardY, forwardX, forwardY);
            return strike(cells, x, y);
        };
        for (const target of targets.slice().reverse()) {
            const choices = DIRS.map(([dx, dy]) => [target.x + dx, target.y + dy]).filter(
                ([x, y]) => inside(x, y) && !at(x, y),
            );
            const pounce = bestStrike(choices.map(landingStrike));
            if (pounce) return pounce;
        }
    }
    return approach();
}
