// Deterministic raid definitions and board-pattern selection. All times are ms.
export const RAID_ROUND_MS = 30_000;
export const RAID_REWARD_GOLD = 5;
export function raidRewardGold(maxHp, hp) {
    return Math.floor((Math.max(0, maxHp - Math.max(0, hp)) * RAID_REWARD_GOLD) / maxHp);
}
export const BOSS_TYPES = Object.freeze({
    bt: {
        name: '수호 거북',
        glyph: '龜',
        cost: 0,
        hp: 350,
        atk: 35,
        cooldownMs: 1800,
        windupMs: 2500,
        strikeMs: 300,
        moveCooldownMs: 700,
        pattern: 'slam',
        role: '범위 압박',
        movement: '한 칸씩 접근하고 주변 8칸을 내려찍는다.',
    },
    bb: {
        name: '산멧돼지',
        glyph: '豕',
        cost: 0,
        hp: 550,
        atk: 50,
        cooldownMs: 1800,
        windupMs: 2500,
        strikeMs: 400,
        moveCooldownMs: 700,
        range: 5,
        pattern: 'charge',
        role: '직선 돌진',
        movement: '방향을 맞추고 예고한 직선으로 돌진한다.',
    },
    bg: {
        name: '산군 호랑이',
        glyph: '虎',
        cost: 0,
        hp: 750,
        atk: 65,
        cooldownMs: 1800,
        windupMs: 2500,
        strikeMs: 500,
        moveCooldownMs: 700,
        pattern: 'pounce',
        role: '도약 습격',
        movement: '멀리 있는 기물 주변으로 도약하고 착지 범위를 공격한다.',
    },
});
const ORDER = Object.keys(BOSS_TYPES);
const DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
];
export const isRaidRound = (round) => round <= 3 || round % 3 === 0;
export function raidSpec(round) {
    if (!isRaidRound(round)) return null;
    const index = (round <= 3 ? round : round / 3 + 2) - 1;
    const type = ORDER[index % ORDER.length];
    const tier = Math.floor(index / ORDER.length);
    const def = BOSS_TYPES[type];
    return {
        type,
        hp: Math.round(def.hp * (1 + 0.75 * tier)),
        atk: Math.round(def.atk * (1 + 0.25 * tier)),
        tier,
    };
}
export function raidPlan(boss, players, board, width, height) {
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
    const around = (x, y, diagonal) => {
        const cells = [];
        for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++)
                if (inside(x + dx, y + dy) && (diagonal || Math.abs(dx) + Math.abs(dy) <= 1))
                    cells.push([x + dx, y + dy]);
        return cells;
    };
    const strike = (cells, x, y) => ({ kind: 'strike', cells, x, y });
    if (type.pattern === 'slam') {
        const cells = around(boss.x, boss.y, true).filter(([x, y]) => x !== boss.x || y !== boss.y);
        if (cells.some(([x, y]) => at(x, y)?.s === boss.raidFor))
            return strike(cells, boss.x, boss.y);
    }
    if (type.pattern === 'charge') {
        const lanes = [];
        for (const [dx, dy] of DIRS) {
            const cells = [];
            let landing = -1;
            for (let n = 1; n <= type.range; n++) {
                const x = boss.x + dx * n,
                    y = boss.y + dy * n;
                if (!inside(x, y)) break;
                cells.push([x, y]);
                if (!at(x, y)) landing = cells.length - 1;
            }
            if (landing < 0) continue;
            const path = cells.slice(0, landing + 1);
            const count = path.filter(([x, y]) => at(x, y)?.s === boss.raidFor).length;
            if (count) lanes.push({ path, count, end: path.at(-1) });
        }
        lanes.sort((a, b) => b.count - a.count || relative(...a.end) - relative(...b.end));
        if (lanes.length) return strike(lanes[0].path, ...lanes[0].end);
    }
    if (type.pattern === 'pounce') {
        for (const target of targets.slice().reverse()) {
            const choices = DIRS.map(([dx, dy]) => [target.x + dx, target.y + dy]).filter(
                ([x, y]) => inside(x, y) && !at(x, y),
            );
            choices.sort((a, b) => relative(...a) - relative(...b));
            if (choices.length) return strike(around(...choices[0], false), ...choices[0]);
        }
    }
    const target = targets[0];
    const moves = DIRS.map(([dx, dy]) => ({ x: boss.x + dx, y: boss.y + dy })).filter(
        ({ x, y }) => inside(x, y) && !at(x, y),
    );
    moves.sort(
        (a, b) => dist(a, target) - dist(b, target) || relative(a.x, a.y) - relative(b.x, b.y),
    );
    return moves.length ? { kind: 'move', ...moves[0] } : null;
}
