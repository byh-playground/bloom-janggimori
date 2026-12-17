import { pending } from './strike.js';
import { rangedStrike } from './raid-ranged.js';

export const SOLO_PATTERNS = {
    b01: {
        ranged: 'burst',
        name: { ko: '복쥐', en: 'Fortune Mouse' },
        glyph: '鼠',
        role: { ko: '치고 빠지기', en: 'Hit and Run' },
        summary: { ko: '접근 타격 · 긴급 회피', en: 'Approach Strike · Emergency Dodge' },
        movement: {
            ko: '한두 칸 빠르게 접근해 한 기를 공격하고 예고된 공격을 피어요.',
            en: 'Quickly approach 1–2 cells, attack one piece, and dodge telegraphed attacks.',
        },
        pattern: 'melee',
        tactics: ['approach', 'evade'],
    },
    b02: {
        ranged: 'pierce',
        name: { ko: '황소', en: 'Bull' },
        glyph: '牛',
        role: { ko: '정면 돌파', en: 'Frontal Breakthrough' },
        summary: { ko: '돌진 · 이동 휩쓸기', en: 'Charge · Moving Sweep' },
        movement: {
            ko: '최대 네 칸 직선 돌진 또는 전진하며 앞의 세 칸을 휩쓸어요.',
            en: 'Charge up to 4 cells in a line, or advance while sweeping the 3 cells ahead.',
        },
        pattern: 'charge',
        tactics: ['rush', 'sweep'],
        heavy: true,
    },
    b03: {
        ranged: 'blast',
        name: { ko: '아기 산군', en: 'Tiger Cub' },
        glyph: '虎',
        role: { ko: '기동형 근접전', en: 'Mobile Melee' },
        summary: { ko: '연속 도약 · 측면 침투', en: 'Double Leap · Flank' },
        movement: {
            ko: '최대 두 번, 한두 칸씩 도약하며 착지 옆 한 칸을 공격해요.',
            en: 'Leap 1–2 cells up to twice, attacking one cell beside the landing spot.',
        },
        pattern: 'pounce',
        tactics: ['doubleLeap', 'flank'],
    },
    b05: {
        ranged: 'blast',
        name: { ko: '아기용', en: 'Baby Dragon' },
        glyph: '龍',
        role: { ko: '거리 유지', en: 'Kiting' },
        summary: { ko: '후퇴 사격 · 측면 사격', en: 'Retreat Shot · Strafe Shot' },
        movement: {
            ko: '기물과 거리를 벌리거나 옆으로 이동하며 한 칸에 여의주를 쏴요.',
            en: 'Keep distance from pieces or move sideways and fire its orb at one cell.',
        },
        pattern: 'shot',
        tactics: ['retreatShot', 'strafeShot'],
    },
    b06: {
        ranged: 'bounce',
        name: { ko: '백사', en: 'White Snake' },
        glyph: '蛇',
        role: { ko: '우회 습격', en: 'Flanking Ambush' },
        summary: { ko: '측면 침투 · 접근 타격', en: 'Flank · Approach Strike' },
        movement: {
            ko: '최대 세 칸 이동해 기물의 측면에서 한 칸을 공격해요.',
            en: 'Move up to 3 cells and attack one cell from the flank of a piece.',
        },
        pattern: 'melee',
        tactics: ['flank', 'approach'],
    },
    b08: {
        ranged: 'bounce',
        name: { ko: '복슬양', en: 'Fluffy Sheep' },
        glyph: '羊',
        role: { ko: '진형 붕괴', en: 'Formation Breaker' },
        summary: { ko: '구르기 · 거리 확보', en: 'Roll · Make Space' },
        movement: {
            ko: '최대 세 칸 구르며 지나가는 기물을 밀고, 포위되면 거리를 벌려요.',
            en: 'Roll up to 3 cells, pushing pieces it passes, and make space when surrounded.',
        },
        pattern: 'charge',
        tactics: ['roll', 'space'],
    },
    b09: {
        ranged: 'bounce',
        name: { ko: '제천대성', en: 'Monkey King' },
        glyph: '猴',
        role: { ko: '근접 기술전', en: 'Melee Technique' },
        summary: { ko: '이동 휩쓸기 · 긴급 회피', en: 'Moving Sweep · Emergency Dodge' },
        movement: {
            ko: '한두 칸 접근해 여의봉으로 앞의 세 칸을 휩쓸고 공격을 피해요.',
            en: 'Approach 1–2 cells, sweep the 3 cells ahead with its staff, and dodge attacks.',
        },
        pattern: 'melee',
        tactics: ['sweep', 'evade'],
    },
    b10: {
        ranged: 'burst',
        name: { ko: '금계', en: 'Golden Rooster' },
        glyph: '鷄',
        role: { ko: '치고 빠지기', en: 'Hit and Run' },
        summary: { ko: '접근 타격 · 거리 확보', en: 'Approach Strike · Make Space' },
        movement: {
            ko: '한두 칸 접근해 한 기를 쪼고 밀집된 기물에게서 거리를 벌려요.',
            en: 'Approach 1–2 cells, peck one piece, and make space from clustered pieces.',
        },
        pattern: 'melee',
        tactics: ['approach', 'space'],
    },
    b11: {
        ranged: 'blast',
        name: { ko: '불개', en: 'Fire Dog' },
        glyph: '犬',
        role: { ko: '지속 추격', en: 'Relentless Pursuit' },
        summary: { ko: '돌진 · 접근 타격', en: 'Charge · Approach Strike' },
        movement: {
            ko: '최대 네 칸 돌진해 경로를 공격하거나 한두 칸 접근해 물어요.',
            en: 'Charge up to 4 cells attacking along the path, or approach 1–2 cells and bite.',
        },
        pattern: 'charge',
        tactics: ['rush', 'approach'],
    },
    b14: {
        ranged: 'pierce',
        name: { ko: '백호', en: 'White Tiger' },
        glyph: '白',
        role: { ko: '후방 습격', en: 'Rear Ambush' },
        summary: { ko: '측면 침투 · 도약', en: 'Flank · Leap' },
        movement: {
            ko: '측면으로 최대 세 칸 이동하거나 도약해 착지 옆 기물을 할퀴어요.',
            en: 'Move up to 3 cells to the flank, or leap and claw a piece beside the landing spot.',
        },
        pattern: 'pounce',
        tactics: ['flank', 'leap'],
    },
    b15: {
        ranged: 'burst',
        name: { ko: '주작', en: 'Vermilion Bird' },
        glyph: '朱',
        role: { ko: '근원거리 혼합', en: 'Melee & Ranged' },
        summary: { ko: '측면 사격 · 도약', en: 'Strafe Shot · Leap' },
        movement: {
            ko: '옆으로 이동하며 불꽃을 쏘거나 기물 옆으로 도약해 공격해요.',
            en: 'Move sideways and shoot flames, or leap beside a piece and attack.',
        },
        pattern: 'shot',
        tactics: ['strafeShot', 'leap'],
    },
    b16: {
        ranged: 'pierce',
        name: { ko: '현무', en: 'Black Tortoise' },
        glyph: '玄',
        role: { ko: '중량형 전진 압박', en: 'Heavy Advance' },
        summary: { ko: '내려찍기 · 이동 휩쓸기', en: 'Slam · Moving Sweep' },
        movement: {
            ko: '한 칸 전진해 상하좌우 네 칸을 내려찍거나 앞의 세 칸을 휩쓸어요.',
            en: 'Advance 1 cell and slam the 4 orthogonal cells, or sweep the 3 cells ahead.',
        },
        pattern: 'slam',
        tactics: ['slam', 'sweep'],
        heavy: true,
    },
};

const STEP_MS = 300;
const SHOT_RANGE = 4;
const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const same = (a, b) => a.x === b.x && a.y === b.y;

// Candidate order is stable and side-relative; no extra random stream or AI state.
function best(options, score) {
    let choice = null;
    let highest = -Infinity;
    for (const option of options) {
        const value = score(option);
        if (value > highest) {
            choice = option;
            highest = value;
        }
    }
    return choice;
}

export function soloStrike(type, context) {
    const { boss, targets, inside, at, ring, nowMs } = context;
    const sign = boss.raidFor === 0 ? 1 : -1;
    const dirs = ring.map(([x, y]) => [sign * x, sign * y]);
    const reserved = (x, y) =>
        targets.some((u) => u.act?.kind === 'move' && u.act.toX === x && u.act.toY === y);
    const free = (x, y) => inside(x, y) && !at(x, y) && !reserved(x, y);
    const nearest = (p) => Math.min(...targets.map((u) => distance(p, u)));
    const crowd = (p) => targets.filter((u) => distance(p, u) <= 1).length;
    const incoming = (p, afterMs = nowMs) =>
        targets.filter(
            ({ act }) =>
                pending(act, 'direct') &&
                act.hitMs > afterMs &&
                act.hitMs <= nowMs + STEP_MS * 3 &&
                act.toX === p.x &&
                act.toY === p.y,
        ).length;
    const hits = (cells) => cells.filter(([x, y]) => at(x, y)?.s === boss.raidFor).length;
    const moves = (origin, range, leap = false) => {
        const options = [];
        for (const [dx, dy] of dirs) {
            for (let n = 1; n <= range; n++) {
                const x = origin.x + n * dx;
                const y = origin.y + n * dy;
                if (!inside(x, y)) break;
                if (free(x, y)) options.push({ x, y });
                else if (!leap) break;
            }
        }
        return options;
    };
    const move = (p) => ({
        kind: 'move',
        ...p,
        durationMs: STEP_MS * distance(boss, p),
    });
    const strike = (p, cells, pattern, target, origin = boss) => ({
        x: p.x,
        y: p.y,
        cells,
        pattern,
        dx: Math.sign(target.x - origin.x),
        dy: Math.sign(target.y - origin.y),
    });
    const commit = (plan, follow) => ({ kind: 'strike', ...plan, ...(follow && { follow }) });
    const safety = (p) => incoming(p) * 20 + crowd(p);
    const local = (p, target, tactic) => {
        if (tactic === 'slam')
            return dirs
                .filter(([dx, dy]) => !dx || !dy)
                .map(([dx, dy]) => [p.x + dx, p.y + dy])
                .filter(([x, y]) => inside(x, y));
        if (tactic === 'sweep') {
            const dx = Math.sign(target.x - p.x);
            const dy = Math.sign(target.y - p.y);
            const i = dirs.findIndex(([x, y]) => x === dx && y === dy);
            return [-1, 0, 1]
                .map((n) => dirs[(i + n + dirs.length) % dirs.length])
                .map(([x, y]) => [p.x + x, p.y + y])
                .filter(([x, y]) => inside(x, y));
        }
        return [[target.x, target.y]];
    };

    function melee(tactic, origin = boss, excluded = null, previousHit = null) {
        const leap = tactic === 'leap' || tactic === 'doubleLeap';
        let range = 2;
        if (tactic === 'slam') range = 1;
        if (tactic === 'flank' || tactic === 'leap') range = 3;
        let pattern = 'melee';
        if (leap) pattern = 'pounce';
        if (tactic === 'slam') pattern = 'slam';
        const options = [];
        for (const p of [...moves(origin, range, leap), origin]) {
            if (excluded && same(p, excluded)) continue;
            for (const target of targets) {
                if (distance(p, target) !== 1 || (leap && same(p, origin))) continue;
                if (previousHit && same(target, previousHit)) continue;
                if (tactic === 'flank') {
                    const dot =
                        (boss.x - target.x) * (p.x - target.x) +
                        (boss.y - target.y) * (p.y - target.y);
                    if (same(p, origin) || dot > 0) continue;
                }
                const cells = local(p, target, tactic);
                if (!hits(cells)) continue;
                options.push({ p, target, cells });
            }
        }
        const chosen = best(options, ({ p, target, cells }) => {
            const travel = distance(origin, p);
            const moving = travel ? 10 : 0;
            const flank = tactic === 'flank' ? distance(boss, target) * 2 - crowd(p) * 3 : 0;
            return moving + hits(cells) * 4 + flank - travel - incoming(p) * 20;
        });
        return chosen && strike(chosen.p, chosen.cells, pattern, chosen.target, origin);
    }

    function rush(range) {
        const options = [];
        for (const [dx, dy] of dirs) {
            const cells = [];
            for (let n = 1; n <= range; n++) {
                const x = boss.x + n * dx;
                const y = boss.y + n * dy;
                if (!inside(x, y) || reserved(x, y)) break;
                cells.push([x, y]);
                if (free(x, y) && hits(cells))
                    options.push({ x, y, cells: cells.slice(), pattern: 'charge', dx, dy });
            }
        }
        return best(options, (p) => hits(p.cells) * 10 - distance(boss, p) - incoming(p) * 20);
    }

    function shot(retreat) {
        const options = [];
        for (const p of moves(boss, 2)) {
            const current = nearest(boss);
            const next = nearest(p);
            if (retreat ? next <= current : next !== current) continue;
            for (const target of targets) {
                const d = distance(p, target);
                if (d < 2 || d > SHOT_RANGE) continue;
                options.push({ p, target, d });
            }
        }
        const chosen = best(
            options,
            ({ p, d }) => nearest(p) * 3 - Math.abs(d - 3) - safety(p) - distance(boss, p),
        );
        return (
            chosen && strike(chosen.p, [[chosen.target.x, chosen.target.y]], 'shot', chosen.target)
        );
    }

    // Dodge only an already announced attack that can actually be escaped.
    // Movement consumes the ordinary action gauge and never grants invulnerability.
    const imminent = incoming(boss);
    const escapable = incoming(boss, nowMs + STEP_MS) > 0;
    const tooLate = targets.some(
        ({ act }) =>
            pending(act, 'direct') &&
            act.toX === boss.x &&
            act.toY === boss.y &&
            act.hitMs > nowMs &&
            act.hitMs <= nowMs + STEP_MS,
    );
    if (escapable && !tooLate && (!type.heavy || imminent >= 2)) {
        const dodge = best(
            moves(boss, 1).filter((p) => !incoming(p)),
            (p) => -crowd(p) - Math.abs(nearest(p) - nearest(boss)),
        );
        if (dodge) return move(dodge);
    }

    if (type.tactics.includes('space') && crowd(boss) >= 2) {
        const escape = best(
            moves(boss, 2).filter((p) => nearest(p) > nearest(boss) && !incoming(p)),
            (p) => nearest(p) * 3 - crowd(p) - distance(boss, p),
        );
        if (escape) return move(escape);
    }

    // Defensive moves keep priority. Otherwise punish adjacent units before chasing.
    if (context.sweep) return context.sweep;
    if (boss.rangedReady) {
        const ranged = rangedStrike(type.ranged, context, dirs);
        if (ranged) return ranged;
    }
    for (const tactic of type.tactics) {
        let plan = null;
        if (tactic === 'rush' || tactic === 'roll') {
            plan = rush(tactic === 'rush' ? 4 : 3);
        } else if (tactic === 'retreatShot' || tactic === 'strafeShot') {
            plan = shot(tactic === 'retreatShot');
        } else if (tactic === 'doubleLeap') {
            plan = melee(tactic);
            if (plan) {
                const [x, y] = plan.cells[0];
                const next = melee(tactic, plan, boss, { x, y });
                if (next) return commit(plan, [{ ...next, delayMs: 500 }]);
            }
        } else if (tactic !== 'evade' && tactic !== 'space') {
            plan = melee(tactic);
        }
        if (plan) return commit(plan);
    }

    // Close distance instead of casting a remote area attack or fleeing forever.
    const approach = best(
        moves(boss, 2).filter((p) => nearest(p) < nearest(boss)),
        (p) => -nearest(p) * 10 - safety(p) - distance(boss, p),
    );
    if (approach) return move(approach);
    const fallback = melee('approach');
    if (fallback) return commit(fallback);
    const reposition = best(moves(boss, 1), (p) => -nearest(p) * 10 - safety(p));
    return reposition ? move(reposition) : null;
}
