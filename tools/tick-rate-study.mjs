import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

// Diagnostic only. No runtime query parameter or production fallback.
// All variants execute identical source except the configured logical tick rate.
const rates = [20, 15, 10, 5];
const root = await mkdtemp(join(tmpdir(), 'janggimori-tps-'));
const variants = [];
try {
    for (const rate of rates) {
        const folder = join(root, String(rate));
        await cp('src', join(folder, 'src'), { recursive: true });
        await cp('vendor', join(folder, 'vendor'), { recursive: true });
        await writeFile(join(folder, 'package.json'), '{"type":"module"}');
        const model = join(folder, 'src/game.js');
        const source = await readFile(model, 'utf8');
        assert.match(source, /export const TICK_RATE = \d+;/);
        await writeFile(
            model,
            source.replace(
                /export const TICK_RATE = \d+;/,
                'export const TICK_RATE = ' + rate + ';',
            ),
        );
        const g = await import(pathToFileURL(model));
        const c = await import(pathToFileURL(join(folder, 'src/combat.js')));
        const { matchAdapter, encodeCommand, matchStateHash } = await import(
            pathToFileURL(join(folder, 'src/online-model.js'))
        );
        variants.push({ rate, g, c, matchAdapter, encodeCommand, matchStateHash });
    }
    function buyAndPlace(g) {
        const s = g.S;
        if (s.augmentOffers[0].length) g.chooseAugment(0, s.augmentOffers[0][0]);
        for (let i = 0; i < 5; i++) {
            if (s.shops[0][i] && s.gold[0] >= g.TYPES[s.shops[0][i].t].cost) {
                g.buy(0, i);
                while (g.mergePending) g.chooseMerge(g.mergePending.eligible[0]);
            }
        }
        for (const u of s.units.filter((u) => u.s === 0 && !u.dead && u.x === null)) {
            const positions = [];
            for (let y = 5; y < 10; y++)
                for (let x = 0; x < 9; x++) if (g.canPlace(u, x, y)) positions.push([x, y]);
            positions.sort((a, b) =>
                u.t === 'g'
                    ? Math.abs(a[0] - 4) +
                      Math.abs(a[1] - 8) -
                      Math.abs(b[0] - 4) -
                      Math.abs(b[1] - 8)
                    : a[1] - b[1] || Math.abs(a[0] - 4) - Math.abs(b[0] - 4),
            );
            if (positions.length) g.place(u, ...positions[0]);
        }
    }
    function match({ g, c, rate }, seed, firstRoundOnly = false) {
        g.reset(seed);
        const s = g.S;
        let steps = 0;
        let elapsedCpuMs = 0;
        let maxStepMs = 0;
        let firstRound;
        while (s.phase !== 'end' && s.round <= 16) {
            if (s.phase === 'shop') {
                buyAndPlace(g);
                g.startBattle();
                assert.equal(s.phase, 'battle');
            }
            const start = performance.now();
            c.step();
            const elapsed = performance.now() - start;
            elapsedCpuMs += elapsed;
            maxStepMs = Math.max(maxStepMs, elapsed);
            steps++;
            const alive = g.allBoard();
            assert.equal(
                new Set(
                    alive.map((u) => (s.raid ? g.raidSide(u) * g.W * g.H : 0) + g.key(u.x, u.y)),
                ).size,
                alive.length,
            );
            assert.ok(alive.every((u) => Number.isFinite(u.hp) && u.hp > 0));
            if (!firstRound && (s.round === 2 || s.phase === 'end')) {
                firstRound = {
                    timeMs: s.timeMs,
                    kingHp: [g.king(0).hp, g.king(1).hp],
                    lost: s.stats.map((v) => v.lost),
                    survivors: alive.map((u) => [
                        u.id,
                        u.t,
                        u.s,
                        u.star,
                        u.x,
                        u.y,
                        u.hp,
                        u.readyAtMs,
                    ]),
                    steps,
                    cpuMs: elapsedCpuMs,
                };
                if (firstRoundOnly) break;
            }
            const budgetMs = Array.from({ length: 16 }, (_, i) => g.roundDurationMs(i + 1)).reduce(
                (sum, ms) => sum + ms,
                0,
            );
            assert.ok(steps <= (rate * budgetMs) / 1000 + 16, 'tick budget');
        }
        return {
            seed,
            phase: s.phase,
            round: s.round,
            winner: s.winner,
            timeMs: s.timeMs,
            steps,
            elapsedCpuMs,
            maxStepMs,
            firstRound,
        };
    }
    function charge({ g, c, rate }) {
        const first = {};
        for (const t of Object.keys(g.TYPES)) {
            if (t !== 'k' && !g.TYPES[t].cost) continue;
            g.reset(11, { round: 4 });
            g.S.augmentOffers = [[], []];
            g.S.augments = [[], []];
            const s = g.S;
            const u = g.unit(t, 0, 1, 4, 8);
            // Read first *eligibility*, not a forced attack for pieces with no target.
            u.deployedRound = s.round;
            s.units = [u];
            g.startBattle();
            const openingPct = g.gaugePct(u);
            assert.ok(openingPct >= 0 && openingPct <= 100);
            const deadline = u.readyAtMs;
            const rolledMs = u.chargeDurationMs;
            while (!c.cdState(u).ready && !u.act && s.phase === 'battle' && s.timeMs < 3000)
                c.step();
            first[t] = {
                base: g.actionCooldownMs(u),
                rolledMs,
                openingPct,
                expected: g.TIME.tickToMs(g.TIME.ceilTicks(deadline)),
                observed: u.act?.startMs ?? s.timeMs,
            };
        }
        g.reset(11, { round: 4 });
        g.S.augmentOffers = [[], []];
        g.S.augments = [[], []];
        const s = g.S;
        const rook = g.unit('e', 0);
        const enemy = g.unit('r', 1, 1, 4, 4);
        s.units = [g.king(0), g.king(1), rook, enemy];
        assert.ok(g.place(rook, 4, 5));
        g.startBattle();
        let hitMs = null;
        let firstActionMs = null;
        while (s.timeMs < 2200 && s.phase === 'battle') {
            c.step();
            if (hitMs === null && rook.hp < g.TYPES.e.hp) hitMs = s.timeMs;
            if (firstActionMs === null && rook.act) firstActionMs = rook.act.startMs;
        }
        return { rate, first, hitMs, firstActionMs };
    }
    function online(v) {
        const { g, matchAdapter, encodeCommand, matchStateHash } = v;
        const run = (side) => {
            g.setLocalSide(side);
            g.reset(123, { online: true });
            const command = (kind, args = {}) => ({
                payload: encodeCommand({ kind, round: g.S.round, ...args }),
            });
            const tick = (host = [], guest = []) =>
                matchAdapter.step({
                    inputs: [
                        { playerId: 'host', commands: host },
                        { playerId: 'guest', commands: guest },
                    ],
                });
            tick(
                [command('augment', { id: g.S.augmentOffers[0][0] })],
                [command('augment', { id: g.S.augmentOffers[1][0] })],
            );
            tick([command('buy', { index: 0 })], [command('buy', { index: 0 })]);
            const u = g.S.units.find((u) => u.t !== 'k' && u.raidFor == null && u.s === 0);
            const w = g.S.units.find((u) => u.t !== 'k' && u.raidFor == null && u.s === 1);
            tick(
                [command('place', { id: u.id, x: 3, y: 7 })],
                [command('place', { id: w.id, x: 5, y: 2 })],
            );
            assert.equal(g.visibleBoard().length, 3);
            tick([command('ready', { ready: true })]);
            assert.equal(g.S.phase, 'shop');
            tick([], [command('ready', { ready: true })]);
            assert.equal(g.S.phase, 'deploy');
            let deployTicks = 0;
            while (g.S.phase === 'deploy') {
                tick();
                deployTicks++;
            }
            assert.equal(g.S.timeMs, 0);
            const opening = g.allBoard().map((u) => g.gaugePct(u));
            assert.ok(opening.every((pct) => pct >= 0 && pct <= 100));
            assert.ok(opening.some((pct) => pct > 0));
            let steps = 0;
            while (g.S.phase === 'battle') {
                tick();
                steps++;
            }
            assert.ok(g.S.timeMs > 0 && g.S.timeMs <= g.roundDurationMs(1) + g.STEP_MS);
            assert.equal(g.S.round, 2);
            return { deployTicks, steps, hash: matchStateHash(), survivor: g.allBoard().length };
        };
        const host = run(0),
            guest = run(1);
        assert.deepEqual(host, guest);
        g.setLocalSide(0);
        return host;
    }
    for (const v of variants) {
        // One warmup on each isolated module; compare same fixed seed/board conditions.
        match(v, 11, true);
    }
    for (const v of variants) {
        const games = [11, 22, 33, 44, 55].map((seed) => match(v, seed));
        const compact = games.map(
            ({ seed, phase, round, winner, timeMs, steps, elapsedCpuMs, firstRound }) => ({
                seed,
                phase,
                round,
                winner,
                timeMs,
                steps,
                cpuMs: Math.round(elapsedCpuMs * 100) / 100,
                firstRound: { ...firstRound, cpuMs: Math.round(firstRound.cpuMs * 100) / 100 },
            }),
        );
        const firstRoundCpuMs = games.reduce((sum, item) => sum + item.firstRound.cpuMs, 0);
        const firstRoundSteps = games.reduce((sum, item) => sum + item.firstRound.steps, 0);
        console.log(
            'TPS_STUDY ' +
                JSON.stringify({
                    rate: v.rate,
                    stepMs: v.g.STEP_MS,
                    firstRoundSteps,
                    firstRoundCpuMs: Math.round(firstRoundCpuMs * 100) / 100,
                    matches: compact,
                    charge: charge(v),
                    online: online(v),
                }),
        );
    }
} finally {
    await rm(root, { recursive: true, force: true });
}
