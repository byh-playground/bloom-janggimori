import { S, reset, unit, place, beginDeployment, startBattle } from './game.js';
import { ELEMENT_IDS } from './progression.js';

const SCENES = [
    {
        seed: 11,
        units: [
            ['p', 0, 1, 3, 5],
            ['h', 0, 1, 5, 6],
            ['r', 0, 1, 2, 6],
            ['p', 1, 1, 3, 4],
            ['h', 1, 1, 5, 3],
            ['r', 1, 1, 6, 3],
        ],
        deploy: true,
    },
    {
        seed: 22,
        units: [
            ['r', 0, 1, 2, 5],
            ['p', 0, 1, 4, 5],
            ['c', 0, 1, 4, 7],
            ['r', 1, 1, 2, 2],
            ['p', 1, 1, 4, 3],
            ['h', 1, 1, 5, 4],
        ],
        deploy: false,
    },
    {
        seed: 33,
        units: [
            ['h', 0, 2, 2, 5],
            ['r', 0, 2, 4, 5],
            ['g', 0, 1, 4, 7],
            ['h', 1, 2, 6, 4],
            ['r', 1, 2, 4, 4],
            ['g', 1, 1, 4, 2],
        ],
        deploy: false,
    },
];
export function setupShowcase(index, reducedMotion) {
    const scene = SCENES[index];
    reset(scene.seed, { round: 4 }); // The menu showcases PvP; actual matches begin with PvE.
    S.units = S.units.filter((u) => u.t === 'k');
    for (const [i, [type, side, star, x, y]] of scene.units.entries()) {
        const u = unit(type, side, star, null, null, ELEMENT_IDS[(i + index) % ELEMENT_IDS.length]);
        S.units.push(u);
        if (scene.deploy) place(u, x, y);
        else {
            u.x = x;
            u.y = y;
        }
    }
    if (!reducedMotion) {
        if (scene.deploy) beginDeployment();
        else startBattle();
    }
}
