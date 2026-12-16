// REFERENCE ONLY — retired v0.24.7 raid patterns. Never import into the game runtime.
// Each shape selects a fixed sequence of cells once at windup. Damage, hit reactions,
// cancellation and evasion use the same timing and occupancy rules for every shape.
function best(options, score) {
    let choice,
        most = -1;
    for (const option of options) {
        const hits = score(option);
        if (hits > most) {
            choice = option;
            most = hits;
        }
    }
    return choice;
}

function ray(origin, [dx, dy], length, inside) {
    const line = [];
    for (let n = 1; n <= length; n++) {
        const x = origin.x + n * dx,
            y = origin.y + n * dy;
        if (!inside(x, y)) break;
        line.push([x, y]);
    }
    return line;
}

function band([x, y], [dx, dy], inside) {
    return [
        [x, y],
        [x - dy, y + dx],
        [x + dy, y - dx],
    ].filter(([u, v]) => inside(u, v));
}

function ringCells({ x, y }, radius, distance, inside) {
    const cells = [];
    for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
            if (distance(Math.abs(dx), Math.abs(dy)) === radius && inside(x + dx, y + dy))
                cells.push([x + dx, y + dy]);
        }
    }
    return cells;
}

function fireworks({ boss, targets, inside }) {
    const coins = targets.slice(0, 6).map(({ x, y }) => [x, y]);
    // Expand equally around the targeted units. Two rings suffice even in a corner.
    for (let r = 1; r <= 2 && coins.length < 6; r++) {
        for (const target of targets) {
            for (const [x, y] of ringCells(target, r, Math.max, inside)) {
                if ((x !== boss.x || y !== boss.y) && !coins.some(([u, v]) => u === x && v === y))
                    coins.push([x, y]);
                if (coins.length === 6) break;
            }
            if (coins.length === 6) break;
        }
    }
    return [0, 2, 4].map((i) => ({ cells: coins.slice(i, i + 2) }));
}

function fissure({ boss, dirs, inside, hits }) {
    const lanes = dirs.map((dir) =>
        ray(boss, dir, 5, inside).map((cell) => ({ cells: band(cell, dir, inside) })),
    );
    return best(lanes, (lane) => hits(lane.flatMap((w) => w.cells)));
}

function leaps({ targets, dirs, inside, at, around, hits }) {
    const jumps = [];
    for (const target of targets.slice().reverse()) {
        const open = dirs
            .map(([dx, dy]) => [target.x + dx, target.y + dy])
            .filter(
                ([x, y]) => inside(x, y) && !at(x, y) && !jumps.some((w) => w.x === x && w.y === y),
            );
        const landing = best(open, ([x, y]) => hits(around(x, y, false)));
        if (!landing) continue;
        const [x, y] = landing;
        jumps.push({ x, y, cells: around(x, y, false) });
        if (jumps.length === 3) break;
    }
    return jumps;
}

function ripple({ boss, inside }) {
    return [1, 2, 3, 4].map((r) => ({ cells: ringCells(boss, r, (x, y) => x + y, inside) }));
}

function snake({ boss, dirs, inside, hits }) {
    // Two mirrored bends for each heading. Stop at an edge so the path never jumps.
    const paths = [];
    for (const [dx, dy] of dirs) {
        for (const sign of [1, -1]) {
            const path = [];
            for (const [forward, side] of [
                [1, 0],
                [1, 1],
                [2, 1],
                [2, 0],
                [2, -1],
                [3, -1],
                [3, 0],
            ]) {
                const x = boss.x + forward * dx - sign * side * dy;
                const y = boss.y + forward * dy + sign * side * dx;
                if (!inside(x, y)) break;
                path.push([x, y]);
            }
            paths.push(path);
        }
    }
    paths.sort((a, b) => b.length - a.length);
    const route = best(paths, hits);
    return [...route, ...route].map((cell) => ({ cells: [cell] }));
}

function encircle({ targets, inside, hits }) {
    const squares = targets.map((target) =>
        [2, 1, 0].map((radius) => ({
            cells: ringCells(target, radius, Math.max, inside),
        })),
    );
    return best(squares, (waves) => hits(waves.flatMap((w) => w.cells)));
}

function staff({ boss, ring, inside, hits }) {
    const rays = ring.map((dir) => ({ cells: ray(boss, dir, 3, inside) }));
    const start = rays.indexOf(best(rays, (w) => hits(w.cells)));
    return [...rays.slice(start), ...rays.slice(0, start)];
}

function dawn({ boss, ring, inside }) {
    const rays = ring.map((dir) => ray(boss, dir, 4, inside));
    return [0, 1].map((parity) => ({ cells: rays.filter((_, i) => i % 2 === parity).flat() }));
}

function blaze({ boss, dirs, inside, hits, at }) {
    const lanes = dirs.map((dir) => ({ dir, cells: ray(boss, dir, 5, inside) }));
    const { dir, cells } = best(lanes, (lane) => hits(lane.cells));
    const [x, y] = cells.findLast(([u, v]) => !at(u, v)) ?? [boss.x, boss.y];
    return [
        { x, y, cells, dx: dir[0], dy: dir[1] },
        { x, y, cells: cells.flatMap((cell) => band(cell, dir, inside)), pattern: 'slam' },
    ];
}

function gust({ boss, targets, width, height, hits }) {
    // The same two-column corridor stays open for the whole advancing front.
    const from = targets.some((t) => t.y === boss.y) ? 0 : 1;
    // Prefer a reachable corridor beside the nearest target when hit counts tie.
    const distance = (gap) => Math.abs(gap + 0.5 - targets[0].x);
    const gaps = Array.from({ length: width - 1 }, (_, x) => x).sort(
        (a, b) => distance(a) - distance(b),
    );
    const lanes = [];
    for (const dy of [1, -1]) {
        for (const gap of gaps) {
            const waves = [];
            for (let i = from; i < from + 5; i++) {
                const y = boss.y + dy * i;
                if (y < 0 || y >= height) break;
                const cells = [];
                for (let x = 0; x < width; x++) if (x !== gap && x !== gap + 1) cells.push([x, y]);
                waves.push({ cells });
            }
            lanes.push(waves);
        }
    }
    lanes.sort((a, b) => b.length - a.length);
    return best(lanes, (waves) => hits(waves.flatMap((w) => w.cells)));
}

function feathers({ targets, around }) {
    return targets
        .slice(-3)
        .reverse()
        .map(({ x, y }) => ({ cells: around(x, y, false) }));
}

function shell({ boss, inside }) {
    return [{ cells: [1, 2].flatMap((r) => ringCells(boss, r, Math.max, inside)) }];
}

export const UNUSED_SOLO_PATTERNS_V0247 = {
    b01: {
        name: '복쥐',
        glyph: '鼠',
        role: '금화 폭죽',
        summary: '두 칸씩 3회',
        movement: '금화가 떨어진 여섯 칸이 두 칸씩 세 번에 걸쳐 폭발해요.',
        intervalMs: 400,
        shape: fireworks,
    },
    b02: {
        name: '대력우',
        glyph: '牛',
        role: '대지 분쇄',
        summary: '세 칸 폭 전진',
        movement: '폭이 세 칸인 충격파가 한 줄씩 최대 다섯 줄까지 뻗어 나가요.',
        intervalMs: 300,
        shape: fissure,
    },
    b03: {
        name: '아기 산군',
        glyph: '虎',
        role: '연속 도약',
        summary: '최대 3회 도약',
        movement:
            '멀리 있는 기물부터 최대 세 기 옆으로 차례로 뛰어들어요. 착지한 칸과 상하좌우를 공격해요.',
        pattern: 'pounce',
        strikeMs: 500,
        intervalMs: 500,
        shape: leaps,
    },
    b05: {
        name: '아기용',
        glyph: '龍',
        role: '여의주 파동',
        summary: '네 칸까지 확산',
        movement: '상하좌우 한 칸부터 네 칸 거리까지 마름모 모양으로 파동이 퍼져요.',
        intervalMs: 400,
        shape: ripple,
    },
    b06: {
        name: '백사',
        glyph: '蛇',
        role: '독니 행진',
        summary: '같은 길 2회',
        movement: '최대 일곱 칸을 따라 구불구불하게 공격한 뒤 같은 길을 한 번 더 공격해요.',
        intervalMs: 200,
        shape: snake,
    },
    b08: {
        name: '복슬양',
        glyph: '羊',
        role: '구름 포위망',
        summary: '바깥부터 안쪽',
        movement:
            '아군이 모인 곳을 둘러싸고 다섯 칸 너비의 사각형 테두리부터 중심까지 세 번에 걸쳐 공격해요.',
        intervalMs: 500,
        shape: encircle,
    },
    b09: {
        name: '제천대성',
        glyph: '猴',
        role: '회전 여의봉',
        summary: '시계 방향 회전',
        movement: '세 칸 길이의 여의봉으로 여덟 방향을 시계 방향으로 한 바퀴 휩쓸어요.',
        intervalMs: 200,
        shape: staff,
    },
    b10: {
        name: '금계',
        glyph: '鷄',
        role: '새벽의 울음',
        summary: '십자 → 대각선',
        movement: '상하좌우를 먼저 공격하고 이어서 대각선을 공격해요. 두 번 모두 네 칸까지 닿아요.',
        intervalMs: 800,
        shape: dawn,
    },
    b11: {
        name: '불개',
        glyph: '犬',
        role: '불길 질주',
        summary: '돌진 후 폭발',
        movement: '직선으로 최대 다섯 칸을 돌진해요. 1초 뒤 돌진 경로와 그 양옆이 폭발해요.',
        pattern: 'charge',
        strikeMs: 400,
        intervalMs: 1000,
        shape: blaze,
    },
    b14: {
        name: '백호',
        glyph: '白',
        role: '바람의 칼날',
        summary: '두 칸만 안전',
        movement:
            '두 칸 너비의 안전 통로를 남기고 가로로 긴 바람이 한 줄씩 최대 다섯 줄까지 밀려와요.',
        intervalMs: 400,
        shape: gust,
    },
    b15: {
        name: '주작',
        glyph: '朱',
        role: '불꽃 깃털',
        summary: '십자 연속 폭발',
        movement:
            '멀리 있는 아군 최대 세 기의 위치에 깃털을 떨어뜨려요. 표시한 칸과 상하좌우가 차례로 폭발해요.',
        intervalMs: 600,
        shape: feathers,
    },
    b16: {
        name: '현무',
        glyph: '玄',
        role: '등껍질 충격파',
        summary: '주변 두 칸',
        movement: '주변 두 칸 안에 있는 기물을 대각선까지 한꺼번에 공격해요.',
        shape: shell,
    },
};

export function unusedSoloStrikeV0247(type, context) {
    const { boss, at } = context;
    const hits = (cells) => cells.filter(([x, y]) => at(x, y)?.s === boss.raidFor).length;
    const stages = type.shape({ ...context, hits });
    const waves = [];
    let last = 0;
    for (const [index, stage] of stages.entries()) {
        if (!stage.cells.length) continue;
        waves.push({
            x: boss.x,
            y: boss.y,
            pattern: type.pattern,
            ...stage,
            delayMs: waves.length ? (index - last) * type.intervalMs : 0,
        });
        last = index;
    }
    if (!waves.some((w) => hits(w.cells))) return null;
    return { kind: 'strike', ...waves[0], waves };
}
