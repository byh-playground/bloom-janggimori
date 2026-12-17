// Solo-only attacks. Keep all positions in board coordinates until rendering.
export const RANGED = {
    pierce: { name: { ko: '관통 사격', en: 'Piercing Shot' }, range: 5, damage: [1] },
    blast: { name: { ko: '폭발탄', en: 'Explosive Shell' }, range: 4, damage: [1], splash: 0.6 },
    bounce: { name: { ko: '도탄', en: 'Ricochet' }, range: 4, damage: [1, 0.7, 0.5], jump: 2 },
    burst: { name: { ko: '연속 사격', en: 'Burst Fire' }, range: 4, damage: [0.7, 0.7] },
};
const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const cell = ({ x, y }) => [x, y];
const cross = [
    [0, 0],
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
];
function best(items, score) {
    let chosen,
        high = -Infinity;
    for (const item of items) {
        const value = score(item);
        if (value > high) {
            chosen = item;
            high = value;
        }
    }
    return chosen;
}
export const isShot = (pattern) => pattern === 'shot' || Object.hasOwn(RANGED, pattern);
export function rangedStrike(mode, { boss, targets, inside, at }, dirs) {
    const spec = RANGED[mode];
    const inRange = targets.filter((t) => distance(boss, t) <= spec.range);
    if (!inRange.length) return null;
    const hits = (cells) => cells.filter(([x, y]) => at(x, y)?.s === boss.raidFor).length;
    let cells, aim;
    if (mode === 'pierce') {
        const rays = dirs.map(([dx, dy]) => {
            const line = [];
            for (let i = 1; i <= spec.range; i++) {
                const x = boss.x + i * dx,
                    y = boss.y + i * dy;
                if (!inside(x, y)) break;
                line.push([x, y]);
            }
            return line;
        });
        cells = best(rays, hits);
        if (!hits(cells)) return null;
        const [x, y] = cells.at(-1);
        aim = { x, y };
    } else if (mode === 'blast') {
        const area = (t) =>
            cross.map(([dx, dy]) => [t.x + dx, t.y + dy]).filter(([x, y]) => inside(x, y));
        aim = best(inRange, (t) => hits(area(t)));
        cells = area(aim);
    } else {
        // Start at an end of a three-unit chain when possible.
        aim =
            mode === 'bounce'
                ? best(inRange, (t) => {
                      const links = targets.filter(
                          (other) => other !== t && distance(other, t) <= spec.jump,
                      );
                      if (
                          links.some((link) =>
                              targets.some(
                                  (other) =>
                                      other !== t &&
                                      other !== link &&
                                      distance(link, other) <= spec.jump,
                              ),
                          )
                      )
                          return 2;
                      return links.length ? 1 : 0;
                  })
                : inRange[0];
        cells = [cell(aim)];
    }
    return {
        kind: 'strike',
        pattern: mode,
        x: boss.x,
        y: boss.y,
        cells,
        projectile: { origin: cell(boss), aim: cell(aim) },
    };
}

export function rangedDamage(a, index) {
    if (!a.projectile) return 1;
    const spec = RANGED[a.pattern];
    return index && spec.splash ? spec.splash : spec.damage[a.sequence?.index ?? 0];
}

// Reacquire only after contact. A missed bounce ends the chain, a burst can recover.
export function nextShot(boss, action, hitId, targets) {
    const {
        pattern: mode,
        projectile: { aim },
        sequence: { index, visited },
    } = action;
    const spec = RANGED[mode];
    const bounce = mode === 'bounce';
    if (bounce && hitId == null) return null;
    const seen = bounce ? [...visited, hitId] : [];
    const origin = bounce ? { x: aim[0], y: aim[1] } : boss;
    const candidates = targets.filter(
        (t) => !seen.includes(t.id) && distance(origin, t) <= (spec.jump ?? spec.range),
    );
    const target = best(candidates, (t) => {
        const canContinue =
            bounce &&
            index === 0 &&
            targets.some(
                (other) =>
                    other !== t && !seen.includes(other.id) && distance(t, other) <= spec.jump,
            );
        return (canContinue ? spec.range : 0) - distance(origin, t);
    });
    if (!target) return null;
    const projectile = { origin: cell(origin), aim: cell(target) };
    return {
        pattern: mode,
        x: boss.x,
        y: boss.y,
        cells: [projectile.aim],
        projectile,
        sequence: { type: 'retarget', index: index + 1, visited: seen },
    };
}
