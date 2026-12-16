import { AUGMENTS, ELEMENTS } from './progression.js';
import { isRaidRound, RAID_REWARD_GOLD } from './raid.js';

// Keep only this battle's counters and the immediately preceding result. No
// references to live pieces survive a merge, raid restoration or reinforcement cleanup.
function teamReport() {
    return {
        won: null,
        losses: 0,
        kills: 0,
        kingDamage: 0,
        kingHits: 0,
        income: 0,
        raidGold: 0,
        units: [],
    };
}

function participant(unit, hp = unit.hp) {
    return {
        id: unit.id,
        t: unit.t,
        star: unit.star,
        element: unit.element,
        x: unit.x,
        y: unit.y,
        startHp: hp,
        hp,
        summoned: !!unit.summoned,
        dead: false,
        rescued: false,
        dealt: 0,
        taken: 0,
        healed: 0,
        kills: 0,
        protections: 0,
        counters: 0,
        kingDealt: 0,
        support: [],
        procs: {},
    };
}

export function beginReport(state, board) {
    state.currentRound = {
        round: state.round,
        raid: !!state.raid,
        finish: null,
        sides: state.bossMode ? [teamReport()] : [teamReport(), teamReport()],
    };
    for (const u of board) if (u.raidFor == null) registerParticipant(state, u);
}

export function registerParticipant(state, unit) {
    state.currentRound.sides[unit.s].units.push(participant(unit));
}

function row(state, unit, beforeHp) {
    if (unit.raidFor != null) return null;
    const rows = state.currentRound.sides[unit.s].units;
    let entry = rows.find((r) => r.id === unit.id);
    if (!entry) {
        entry = participant(unit, beforeHp);
        rows.push(entry);
    }
    return entry;
}

// One entry per pair, including self regeneration. Keep ids after a death or merge.
function supportFor(unit, id) {
    let entry = unit.support.find((item) => item.id === id);
    if (!entry) {
        entry = { id, attempts: 0, hits: 0, healed: 0 };
        unit.support.push(entry);
    }
    return entry;
}
export function recordProtection(state, guard, id) {
    const entry = row(state, guard);
    entry.protections++;
    supportFor(entry, id).attempts++;
}
// Contact can be delayed or occur on an empty landing cell, with no ally to protect.
export function recordCounter(state, guard, id) {
    const entry = row(state, guard);
    entry.counters++;
    if (id != null) supportFor(entry, id).hits++;
}

// Damage is effective HP loss, after absorption, overkill and the 1 HP rescue floor.
export function recordDamage(state, source, target, beforeHp, rescued, origin) {
    const amount = beforeHp - target.hp;
    const attacker = row(state, source);
    const defender = row(state, target, beforeHp);
    if (attacker) {
        attacker.dealt += amount;
        if (target.t === 'k') {
            attacker.kingDealt += amount;
            if (target.hp === 0)
                state.currentRound.finish = {
                    sourceId: source.id,
                    screen: origin.screen ?? null,
                    fromX: origin.x,
                    fromY: origin.y,
                    toX: target.x,
                    toY: target.y,
                    amount,
                };
        }
        if (target.hp === 0 && !target.summoned) {
            attacker.kills++;
            state.currentRound.sides[source.s].kills++;
        }
    }
    if (defender) {
        defender.taken += amount;
        defender.hp = target.hp;
        defender.dead = target.hp === 0;
        defender.rescued = rescued;
        const team = state.currentRound.sides[target.s];
        if (target.t === 'k' && amount > 0) {
            team.kingDamage += amount;
            team.kingHits++;
        }
        if (defender.dead && !defender.summoned && (!state.raid || target.t !== 'k')) team.losses++;
    }
}

export function recordHealing(state, source, target, healed) {
    if (!healed || !state.currentRound) return;
    const healer = row(state, source);
    if (healer) {
        healer.healed += healed;
        supportFor(healer, target.id).healed += healed;
    }
    const recipient = source === target ? healer : row(state, target);
    if (recipient) recipient.hp = target.hp;
}

export function recordProc(state, u, id) {
    const entry = row(state, u);
    entry.procs[id] = (entry.procs[id] ?? 0) + 1;
}

export function endReport(state, income, winner = null) {
    const report = state.currentRound;
    // Read final HP before raid restoration, bench cleanup or a shop merge.
    for (const unit of state.units) {
        if (unit.raidFor != null) continue;
        const team = report.sides[unit.s];
        const entry = team.units.find((r) => r.id === unit.id);
        if (!entry) continue;
        entry.hp = unit.hp;
        entry.dead = unit.dead;
    }
    for (const [side, team] of report.sides.entries()) {
        if (state.raid) {
            team.won = state.raid[side].won;
            team.raidGold = state.raid[side].rewardGold;
        } else if (winner !== null) team.won = winner === side;
        team.income = income[side];
    }
    state.lastRound = report;
    state.currentRound = null;
}

const integer = (n) => Number.isSafeInteger(n) && n >= 0;
export const validScreen = (screen, uid, inside) =>
    screen === null ||
    (!!screen &&
        integer(screen.id) &&
        screen.id > 0 &&
        screen.id <= uid &&
        integer(screen.x) &&
        integer(screen.y) &&
        inside(screen.x, screen.y));
function validSupport(team) {
    const members = new Set(team.units.map((u) => u.id));
    return team.units.every((u) => {
        if (!Array.isArray(u.support) || u.support.length > members.size) return false;
        const seen = new Set();
        let attempts = 0,
            hits = 0,
            healed = 0;
        for (const item of u.support) {
            if (
                !item ||
                !members.has(item.id) ||
                seen.has(item.id) ||
                ![item.attempts, item.hits, item.healed].every(integer) ||
                item.hits > item.attempts ||
                (item.id === u.id && item.attempts)
            )
                return false;
            seen.add(item.id);
            attempts += item.attempts;
            hits += item.hits;
            healed += item.healed;
        }
        return attempts === u.protections && hits <= u.counters && healed === u.healed;
    });
}

export function validReports(state, uid, types, inside, maxStar) {
    const valid = (report, round) => {
        if (
            report?.round !== round ||
            report.raid !== isRaidRound(round) ||
            !Array.isArray(report.sides) ||
            report.sides.length !== 2
        )
            return false;
        const ids = new Set();
        const validTeams = report.sides.every((team, side) => {
            if (
                !team ||
                ![null, true, false].includes(team.won) ||
                ![
                    team.losses,
                    team.kills,
                    team.kingDamage,
                    team.kingHits,
                    team.income,
                    team.raidGold,
                ].every(integer) ||
                team.kingHits > team.kingDamage ||
                team.raidGold > (report.raid ? RAID_REWARD_GOLD : 0) ||
                !Array.isArray(team.units) ||
                team.units.length > uid
            )
                return false;
            return team.units.every((u) => {
                if (
                    !u ||
                    !integer(u.id) ||
                    !u.id ||
                    u.id > uid ||
                    ids.has(u.id) ||
                    !Object.hasOwn(types, u.t) ||
                    (!types[u.t].cost && u.t !== 'k') ||
                    !integer(u.star) ||
                    u.star < 1 ||
                    u.star > maxStar ||
                    !(u.element === null || Object.hasOwn(ELEMENTS, u.element)) ||
                    !integer(u.x) ||
                    !integer(u.y) ||
                    !inside(u.x, u.y) ||
                    ![u.summoned, u.dead, u.rescued].every((v) => typeof v === 'boolean') ||
                    ![
                        u.startHp,
                        u.hp,
                        u.dealt,
                        u.taken,
                        u.healed,
                        u.kills,
                        u.protections,
                        u.counters,
                        u.kingDealt,
                    ].every(integer) ||
                    u.kingDealt > u.dealt ||
                    (report.raid && u.kingDealt > 0) ||
                    !u.procs ||
                    typeof u.procs !== 'object' ||
                    Array.isArray(u.procs)
                )
                    return false;
                ids.add(u.id);
                return Object.entries(u.procs).every(
                    ([id, count]) =>
                        AUGMENTS[id]?.unit === u.t &&
                        state.augments[side].includes(id) &&
                        integer(count) &&
                        count > 0,
                );
            });
        });
        if (!validTeams || !report.sides.every(validSupport)) return false;
        const hit = report.finish;
        if (report.raid) return hit === null;
        if (
            hit !== null &&
            (state.phase !== 'end' ||
                report !== state.lastRound ||
                !report.sides[state.winner]?.units.some((u) => u.id === hit?.sourceId))
        )
            return false;
        if (
            hit !== null &&
            (!hit ||
                ![hit.fromX, hit.fromY, hit.toX, hit.toY, hit.amount].every(integer) ||
                !hit.amount ||
                !validScreen(hit.screen, uid, inside) ||
                !inside(hit.fromX, hit.fromY) ||
                !inside(hit.toX, hit.toY))
        )
            return false;
        return report.sides.every((team, side) => {
            const enemies = report.sides[1 - side].units;
            const dead = team.units.some((u) => u.t === 'k' && u.dead);
            return (
                enemies.reduce((sum, u) => sum + u.kingDealt, 0) === team.kingDamage &&
                dead ===
                    !!(
                        hit &&
                        enemies.some((u) => u.id === hit.sourceId && u.kingDealt >= hit.amount)
                    )
            );
        });
    };
    return (
        (state.phase === 'battle'
            ? valid(state.currentRound, state.round)
            : state.currentRound === null) &&
        (state.lastRound === null
            ? state.phase !== 'end'
            : valid(state.lastRound, state.round - (state.phase === 'end' ? 0 : 1)))
    );
}
