import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { verifyStarAbilities } from './balance-scenarios.mjs';
console.log('GRADE_ABILITIES ' + JSON.stringify(verifyStarAbilities()));
const builds = [
    {
        name: '졸 2성×2',
        units: [
            ['p', 2, 3, 5],
            ['p', 2, 5, 5],
        ],
    },
    { name: '사 2성', units: [['g', 2, 4, 7]] },
    { name: '마 2성', units: [['h', 2, 2, 5]] },
    { name: '상 2성', units: [['e', 2, 2, 5]] },
    {
        name: '포+졸 2성',
        units: [
            ['c', 1, 4, 7],
            ['p', 2, 4, 5],
        ],
    },
    {
        name: '차×2',
        units: [
            ['r', 1, 2, 5],
            ['r', 1, 6, 5],
        ],
    },
    {
        name: '혼합 2G×3',
        units: [
            ['g', 1, 4, 7],
            ['h', 1, 2, 5],
            ['e', 1, 6, 5],
        ],
    },
];
for (const folder of [process.argv[2], process.cwd()]) {
    const g = await import(pathToFileURL(resolve(folder, 'src/game.js')));
    const c = await import(pathToFileURL(resolve(folder, 'src/combat.js')));
    const results = builds.map((b) => ({
        name: b.name,
        games: 0,
        win: 0,
        loss: 0,
        remainingValue: 0,
        enemyRemainingValue: 0,
        kingDamage: 0,
        taken: 0,
    }));
    for (let a = 0; a < builds.length; a++)
        for (let b = 0; b < builds.length; b++)
            if (a !== b) {
                for (const shift of [0, 1, -1]) {
                    g.reset(11, { online: true });
                    const s = g.S;
                    s.augments = [[], []];
                    s.augmentOffers = [[], []];
                    for (const [side, index] of [
                        [0, a],
                        [1, b],
                    ]) {
                        for (const [t, star, x, y] of builds[index].units) {
                            const px = x + (t === 'g' ? 0 : shift);
                            const u = g.unit(
                                t,
                                side,
                                star,
                                side ? 8 - px : px,
                                side ? 9 - y : y,
                                null,
                            );
                            s.units.push(u);
                        }
                    }
                    s.ready = [true, true];
                    if (!g.beginDeployment()) throw Error('fixture deployment');
                    while (s.phase === 'deploy') g.advanceDeployment();
                    for (let ticks = 0; ticks < 100 && s.phase === 'battle'; ticks++) c.step();
                    const retained = (side) =>
                        s.units
                            .filter(
                                (u) =>
                                    u.s === side &&
                                    u.t !== 'k' &&
                                    !u.dead &&
                                    u.hp > 0 &&
                                    u.x !== null,
                            )
                            .reduce(
                                (sum, u) =>
                                    sum +
                                    (g.TYPES[u.t].cost * 3 ** (u.star - 1) * u.hp) /
                                        g.stat(u.t, u.star, 'hp'),
                                0,
                            );
                    const r = results[a];
                    r.games++;
                    r.win += s.winner === 0 ? 1 : 0;
                    r.loss += s.winner === 1 ? 1 : 0;
                    r.remainingValue += retained(0);
                    r.enemyRemainingValue += retained(1);
                    r.kingDamage += (g.TYPES.k.hp - g.king(1).hp) / g.TYPES.k.hp;
                    r.taken += (g.TYPES.k.hp - g.king(0).hp) / g.TYPES.k.hp;
                }
            }
    console.log(
        'BALANCE_STUDY ' +
            JSON.stringify({
                variant: folder === process.cwd() ? 'candidate' : 'baseline',
                results: results.map((r) => ({
                    ...r,
                    remainingValue: +(r.remainingValue / r.games).toFixed(2),
                    enemyRemainingValue: +(r.enemyRemainingValue / r.games).toFixed(2),
                    kingDamagePct: +((r.kingDamage / r.games) * 100).toFixed(1),
                    takenPct: +((r.taken / r.games) * 100).toFixed(1),
                    kingDamage: undefined,
                    taken: undefined,
                })),
            }),
    );
}
