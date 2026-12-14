import * as g from '../src/game.js';
import * as c from '../src/combat.js';
import {
    starMultiplier,
    cooldownWithReduction,
    STAR_ABILITIES,
    starAbilityValue,
} from '../src/balance.js';
import { ELEMENTS, synergyLevel, synergyValue } from '../src/progression.js';
import { matchStateHash } from '../src/online-model.js';

const check = (ok, label) => {
    if (!ok) throw Error(label);
};
const equal = (actual, expected, label) =>
    check(actual === expected, label + ': ' + actual + ' !== ' + expected);
function fixture() {
    g.reset(11);
    g.S.augments = [[], []];
    g.S.augmentOffers = [[], []];
    g.S.units = [g.king(0), g.king(1)];
}
function add(t, s, star, x, y, element = null) {
    const u = g.unit(t, s, star, x, y, element);
    g.S.units.push(u);
    return u;
}
function start(active) {
    g.startBattle();
    check(g.S.phase === 'battle', 'battle must start');
    for (const u of g.allBoard()) {
        equal(c.cdState(u).progress, 0, 'first charge');
        if (!active.includes(u)) u.readyAtMs = 100000;
    }
}
function until(predicate, maxMs = 6000) {
    while (!predicate() && g.S.phase === 'battle' && g.S.elapsedMs < maxMs) c.step();
    check(
        predicate(),
        'scenario did not complete: ' +
            JSON.stringify(g.S.units.map((u) => [u.t, u.s, u.star, u.x, u.y, u.hp, u.act?.kind])),
    );
}
function attack(u, target) {
    // Step the real engine from the original empty gauges to the first impact.
    until(() => u.act?.kind === 'attack');
    equal(u.act.target, target.id, 'intended legal target');
    until(() => g.S.fx.some((e) => e.sourceId === u.id && e.kind === 'hit'));
}

export function verifyStarAbilities() {
    const rows = [];
    for (const star of [1, 2, 3]) {
        const mult = [1, 2, 4][star - 1];
        equal(starMultiplier(star), mult, 'grade multiplier');
        for (const type of Object.keys(STAR_ABILITIES)) {
            equal(g.stat(type, star, 'hp'), g.TYPES[type].hp * mult, 'grade hp');
            equal(g.stat(type, star, 'atk'), g.TYPES[type].atk * mult, 'grade attack');
            const ability = STAR_ABILITIES[type];
            equal(
                starAbilityValue({ t: type, star }, ability.effect),
                star === 1 ? 0 : ability.baseRatio * (star - 1),
                'grade ability',
            );
        }

        fixture();
        let target = add('p', 0, star, 0, 5);
        add('p', 0, 1, 1, 5);
        let actor = add('r', 1, 1, 0, 4);
        start([actor]);
        let before = target.hp;
        attack(actor, target);
        const pawnDamage = before - target.hp;
        equal(pawnDamage, [50, 45, 40][star - 1], 'pawn adjacent defense');
        fixture();
        target = add('p', 0, star, 0, 5);
        actor = add('r', 1, 1, 0, 4);
        start([actor]);
        before = target.hp;
        attack(actor, target);
        equal(before - target.hp, 50, 'pawn alone has no defense');

        fixture();
        target = add('p', 0, 1, 4, 7);
        const guard = add('g', 0, star, 3, 7);
        actor = add('r', 1, 1, 4, 4);
        start([actor, guard]);
        // The guard stays ready for the threatened pawn; it cannot directly attack the rook.
        attack(actor, target);
        const guardHp = target.hp;
        equal(guardHp, [50, 63, 75][star - 1], 'guard restores actual HP loss');
        check(
            g.S.fx.some((e) => e.kind === 'counter' && e.sourceId === guard.id),
            'actual guard counter',
        );

        fixture();
        actor = add('h', 0, star, 0, 6);
        target = add('r', 1, 1, 3, 3);
        start([actor]);
        // The desired legal move is chosen explicitly on a controlled fixture,
        // not by changing the unit's readiness or attack rules.
        g.S.tick = g.TYPES.h.cooldownMs / g.STEP_MS;
        const q = g.legal(actor, g.occ()).find((v) => v.x === 2 && v.y === 5 && !v.v);
        check(c.move(actor, q), 'horse legal movement');
        equal(actor.momentum, star >= 2, 'horse charge state');
        before = target.hp;
        attack(actor, target);
        const horseDamage = before - target.hp;
        equal(horseDamage, [25, 63, 150][star - 1], 'horse first attack after move');
        equal(actor.momentum, false, 'horse momentum consumed');

        fixture();
        actor = add('e', 0, star, 1, 5);
        target = add('p', 1, 1, 3, 2);
        const enemyGuard = add('g', 1, 1, 4, 2);
        start([actor, enemyGuard]);
        before = actor.hp;
        attack(actor, target);
        const counterDamage = before - actor.hp;
        equal(counterDamage, [25, 19, 13][star - 1], 'elephant counter reduction');

        fixture();
        actor = add('c', 0, star, 4, 7);
        add('p', 0, 1, 4, 5);
        target = add('r', 1, 1, 4, 3);
        const left = add('r', 1, 1, 3, 3);
        const right = add('r', 1, 1, 5, 3);
        const friendly = add('p', 0, 1, 4, 2);
        const far = add('p', 1, 1, 6, 3);
        start([actor]);
        attack(actor, target);
        const splashDamage = 200 - left.hp;
        equal(splashDamage, [0, 38, 150][star - 1], 'cannon splash');
        equal(200 - right.hp, splashDamage, 'splash both adjacent targets');
        equal(friendly.hp, 100, 'splash no friendly fire');
        equal(far.hp, 100, 'splash no recursion');
        equal(
            g.S.fx.filter((e) => e.text?.startsWith('폭격')).length,
            star === 1 ? 0 : 2,
            'bounded splash count',
        );

        fixture();
        actor = add('r', 0, star, 0, 5);
        target = add('p', 1, 1, 0, 4);
        target.hp = 25;
        start([actor]);
        attack(actor, target);
        check(target.dead, 'rook direct kill');
        const chargeRefundMs = g.TYPES.r.cooldownMs * 2 - actor.readyAtMs;
        equal(chargeRefundMs, [0, 500, 900][star - 1], 'rook kill charge');
        check(actor.act?.kind === 'settle', 'rook cannot bypass settle');

        rows.push({
            star,
            pawnDamage,
            guardHp,
            horseDamage,
            counterDamage,
            splashDamage,
            chargeRefundMs,
        });
    }
    for (const count of [0, 1, 2, 3, 4, 5, 6])
        equal(synergyLevel(count), Math.min(3, Math.max(0, count - 1)), 'synergy thresholds');
    equal(synergyValue('metal', 4), 0.75, 'metal final tier');
    equal(cooldownWithReduction(1000, 0.3), 700, 'horse cooldown');
    equal(cooldownWithReduction(2000, 0.3), 1400, 'cannon cooldown');
    equal(cooldownWithReduction(1500, 0.1), 1400, 'authored cooldown quantization');
    check(
        Object.values(g.TYPES).every((u) => u.cooldownMs % 100 === 0),
        'base cooldown alignment',
    );

    fixture();
    const wood = add('e', 0, 1, 0, 5, 'wood');
    add('p', 0, 1, 1, 5, 'wood');
    start([]);
    wood.hp = 100;
    until(() => g.S.elapsedMs >= 2000);
    equal(wood.hp, 103, 'wood regeneration fractional carry');
    check(ELEMENTS.wood.effect === 'regenMaxHpRatioPerSec', 'wood tooltip contract');
    g.reset(11, { online: true });
    const horse = add('h', 0, 2, 0, 5, 'water');
    horse.momentum = true;
    const snapshot = structuredClone(g.captureMatchState());
    check(g.validMatchState(snapshot), 'new online state valid');
    const hash = matchStateHash();
    g.restoreMatchState(snapshot);
    equal(matchStateHash(), hash, 'restored ability state hash');
    check(g.S.units.find((u) => u.id === horse.id).momentum, 'momentum survives restore');
    return { rows, woodHp: 103, hash };
}
