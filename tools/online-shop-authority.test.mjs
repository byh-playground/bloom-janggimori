import assert from 'node:assert/strict';
import {
    S,
    reset,
    captureMatchState,
    validMatchState,
    restoreMatchState,
    projectMatch,
    endRound,
    TICK_RATE,
} from '../src/game.js';
import { encodeCommand, matchAdapter, matchStateHash } from '../src/online-model.js';

const limit = 10 * TICK_RATE;
function confirm(tick, host = [], guest = []) {
    matchAdapter.step({
        tick,
        inputs: [host, guest].map((commands, side) => ({
            playerId: side ? 'guest' : 'host',
            commands: commands.map((command) => ({
                payload: encodeCommand({ round: S.round, ...command }),
            })),
        })),
    });
}
const ready = (value = true) => ({ kind: 'ready', ready: value });
const augment = (side, index = 0) => ({ kind: 'augment', id: S.augmentOffers[side][index] });
const reroll = { kind: 'reroll' };

reset(9, { online: true });
confirm(0, [augment(0), ready()], [augment(1), ready()]);
assert.equal(S.phase, 'deploy', 'Both ready starts immediately');
assert.equal(projectMatch().shopElapsedTicks, 1);
assert.equal(projectMatch().shopLimitTicks, limit);

reset(9, { online: true });
confirm(0, [augment(0), ready()]);
for (let tick = 1; tick < limit - 1; tick++) confirm(tick);
assert.equal(S.phase, 'shop');
assert.equal(S.tick, 0, 'The planning clock must not advance combat time');
assert.equal(S.shopElapsedTicks, limit - 1);
const beforeDeadline = structuredClone(captureMatchState());
const malformed = structuredClone(beforeDeadline);
malformed.state.shopElapsedTicks = limit;
assert.ok(!validMatchState(malformed), 'A shop cannot stay open after the deadline');
const guestChoice = augment(1, 2);
confirm(limit - 1, [ready(false)], [guestChoice]);
assert.deepEqual(S.augments[1], [guestChoice.id], 'Last confirmed command beats default');
assert.deepEqual(S.ready, [true, true]);
assert.equal(S.phase, 'deploy', 'Unready does not reset the deadline');
const final = matchStateHash();
restoreMatchState(beforeDeadline);
confirm(limit - 1, [ready(false)], [guestChoice]);
assert.equal(matchStateHash(), final, 'Same snapshot and frame produce identical hash');
const deployedGold = [...S.gold];
confirm(limit, [reroll], [reroll]);
assert.deepEqual(S.gold, deployedGold, 'Post-deadline economy command is not applied');
while (S.phase === 'deploy') confirm(limit + S.deployElapsedMs);
endRound();
assert.equal(S.phase, 'shop');
assert.equal(S.shopElapsedTicks, 0, 'New round receives a fresh deadline');
const newRoundGold = [...S.gold];
confirm(0, [{ ...reroll, round: 1 }]);
assert.deepEqual(S.gold, newRoundGold, 'Old-round commands cannot spend in the new shop');

reset(9, { online: true });
const startingOffers = S.augmentOffers.map((offers) => offers[0]);
const roster = () => S.units.map(({ id, x, y }) => [id, x, y]);
const startingRoster = roster();
for (let tick = 0; tick < limit; tick++) confirm(tick);
assert.deepEqual(
    S.augments,
    startingOffers.map((id) => [id]),
);
assert.equal(S.phase, 'deploy');
assert.deepEqual(S.gold, [10, 10], 'Timeout never automatically spends gold');
assert.deepEqual(roster(), startingRoster, 'Timeout never buys or places units');

reset(9, { online: true });
const pawns = S.shops[0].map((piece, i) => (piece.t === 'p' ? i : -1)).filter((i) => i >= 0);
assert.ok(pawns.length >= 3);
confirm(0, [
    augment(0),
    { kind: 'buyPlace', index: pawns[0], x: 0, y: 9 },
    { kind: 'buyPlace', index: pawns[1], x: 1, y: 9 },
    { kind: 'buy', index: pawns[2] },
]);
assert.equal(S.pending[0].eligible.length, 2);
const [keeper, other] = S.pending[0].eligible;
for (let tick = 1; tick < limit; tick++) confirm(tick);
assert.ok(!S.pending[0]);
assert.equal(S.units.find(({ id }) => id === keeper).star, 2);
assert.equal(S.units.find(({ id }) => id === other).dead, true);
assert.equal(S.phase, 'deploy');

function shopAfterOpponentRerolls(extra) {
    reset(9, { online: true });
    confirm(0, [augment(0)], [augment(1)]);
    const before = structuredClone(S.shops[0]);
    if (extra) confirm(1, [], [reroll, reroll]);
    assert.deepEqual(S.shops[0], before);
    assert.equal(projectMatch().shopGeneration[0], 1);
    assert.equal(projectMatch().shopGeneration[1], extra ? 3 : 1);
    confirm(2, [reroll]);
    return { shop: structuredClone(S.shops[0]), seed: captureMatchState().seed };
}
assert.deepEqual(shopAfterOpponentRerolls(false), shopAfterOpponentRerolls(true));
reset(9);
assert.equal(projectMatch().shopLimitTicks, 0, 'No preparation deadline in solo');

console.log(
    'Online shop authority: deadline, defaults, last command, peer snapshot, reroll isolation',
);
