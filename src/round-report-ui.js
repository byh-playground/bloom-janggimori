import { ART_ICONS } from './rig-art.js';
import { S, localSide, TYPES, H, W, raidSpec } from './game.js';
import { AUGMENTS, ELEMENTS } from './progression.js';
import { $, viewState } from './view-state.js';
import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    dealt: { ko: '가한 피해', en: 'Damage Dealt' },
    taken: { ko: '받은 피해', en: 'Damage Taken' },
    healed: { ko: '회복', en: 'Healing' },
    kills: { ko: '처치', en: 'KOs' },
    procs: { ko: '증강 발동', en: 'Augment Procs' },
    pieceName: {
        ko: ({ support, name, star }) =>
            `${support ? '지원 ' : ''}${name}${star ? ` ${star}성` : ''}`,
        en: ({ support, name, star }) =>
            `${support ? 'Support ' : ''}${star ? `${star}-Star ` : ''}${name}`,
    },
    killCount: { ko: ({ n }) => `${n}기`, en: ({ n }) => `${n}` },
    procCount: { ko: ({ n }) => `${n}회`, en: ({ n }) => `${n}x` },
    survivedAt: {
        ko: ({ name, hp }) => `${name} · 체력 ${hp}로 생존`,
        en: ({ name, hp }) => `${name} · Survived at ${hp} HP`,
    },
    procLabel: {
        ko: ({ name, augment, n }) => `${name} · ${augment} ${n}회`,
        en: ({ name, augment, n }) => `${name} · ${augment} ${n}x`,
    },
    bossDefeated: { ko: '보스 처치', en: 'Boss Defeated' },
    generalFallen: { ko: '장군 전사', en: 'General Fallen' },
    timeUp: { ko: '시간 초과', en: 'Time Up' },
    matchResult: { ko: '대전 결과', en: 'Match Result' },
    victory: { ko: '승리', en: 'Victory' },
    defeat: { ko: '패배', en: 'Defeat' },
    defenseStats: {
        ko: ({ hits, attempts, counters }) =>
            `장군 피격 ${hits}회 · 보호 시도 ${attempts}회 · 반격 적중 ${counters}회`,
        en: ({ hits, attempts, counters }) =>
            `General hit ${hits}x · Guard attempts ${attempts} · Counter hits ${counters}`,
    },
    enemyName: { ko: ({ name }) => `적 ${name}`, en: ({ name }) => `Enemy ${name}` },
    hpFrom: {
        ko: ({ general, start }) => `${general ? '장군 ' : ''}체력 ${start} →`,
        en: ({ general, start }) => `${general ? 'General ' : ''}HP ${start} →`,
    },
    damageTaken: { ko: ({ n }) => `피해 ${n}`, en: ({ n }) => `Damage ${n}` },
    healedAmount: { ko: ({ n }) => `회복 ${n}`, en: ({ n }) => `Healing ${n}` },
    supportPair: {
        ko: ({ attempts, hits, healed }) =>
            `보호 시도 ${attempts}회 · 반격 적중 ${hits}회${healed ? ` · 회복 +${healed}` : ''}`,
        en: ({ attempts, hits, healed }) =>
            `Guard attempts ${attempts} · Counter hits ${hits}${healed ? ` · Healing +${healed}` : ''}`,
    },
    allyHealing: { ko: '아군 회복량', en: 'Healing to Allies' },
    receivedHealing: { ko: '받은 회복량', en: 'Healing Received' },
    selfHealing: { ko: '자가 회복량', en: 'Self Healing' },
    healedBy: {
        ko: ({ sources }) => `회복해 준 아군 · ${sources}`,
        en: ({ sources }) => `Healed by · ${sources}`,
    },
    guardRecord: {
        ko: ({ attempts, hits, unguarded }) =>
            `보호 시도 ${attempts}회 · 반격 적중 ${hits}회${unguarded ? ` (빈칸을 노린 공격에 ${unguarded}회)` : ''}`,
        en: ({ attempts, hits, unguarded }) =>
            `Guard attempts ${attempts} · Counter hits ${hits}${unguarded ? ` (${unguarded} vs attacks on empty cells)` : ''}`,
    },
    allyGuardRecord: { ko: '아군별 보호 기록', en: 'Guard Record by Ally' },
    generalHealing: {
        ko: ({ sources }) => `장군 회복 · ${sources}`,
        en: ({ sources }) => `General healed · ${sources}`,
    },
    finalBlow: { ko: ({ name }) => `결정타 · ${name}`, en: ({ name }) => `Final Blow · ${name}` },
    topGeneralDamage: {
        ko: ({ name, amount }) => `장군에게 가장 많은 피해를 준 적 · ${name} (총 ${amount})`,
        en: ({ name, amount }) => `Most damage to your General · ${name} (${amount} total)`,
    },
    round: { ko: '라운드', en: 'Round' },
    bossKills: { ko: '보스 처치', en: 'Bosses Defeated' },
    enemyKills: { ko: '적 처치', en: 'Enemies Defeated' },
    allyLosses: { ko: '아군 손실', en: 'Allies Lost' },
    rescued: { ko: '구조', en: 'Rescued' },
    fallen: { ko: '전사', en: 'Fallen' },
    totalHealing: {
        ko: ({ n }) => `총 회복량 ${n} (아군 + 자신)`,
        en: ({ n }) => `Total Healing ${n} (allies + self)`,
    },
    metricTotal: {
        ko: ({ label, value }) => `${label} 합계 ${value}`,
        en: ({ label, value }) => `${label} Total ${value}`,
    },
    reportMode: {
        ko: ({ round, raid }) => `${round}라운드 · ${raid ? '보스전' : '대전'}`,
        en: ({ round, raid }) => `Round ${round} · ${raid ? 'Boss Battle' : 'Match'}`,
    },
    reportTitle: {
        ko: ({ headline }) => `${headline} · 아군 기록`,
        en: ({ headline }) => `${headline} · Your Record`,
    },
    bossReward: { ko: '보스 보상', en: 'Boss Reward' },
    generalDamage: { ko: '장군이 받은 피해', en: 'Damage to General' },
    roundIncome: { ko: '라운드 수입', en: 'Round Income' },
    sortByContribution: { ko: '기여도 정렬', en: 'Sort by contribution' },
    tapPiece: { ko: '기물을 눌러 자세히 보기', en: 'Tap a piece for details' },
    howToRead: { ko: '전투 기록 읽는 법', en: 'How to Read the Battle Report' },
    noteBoard: {
        ko: '장기판 왼쪽 아래가 A1이에요. 기물 옆 좌표는 전투에 합류한 위치예요.',
        en: 'The bottom-left of the board is A1. Coordinates show where each piece joined the battle.',
    },
    noteDamage: {
        ko: '실제로 줄어든 체력만 피해량으로 기록해요. 보호막이 막은 피해와 남은 체력을 넘는 피해는 제외해요.',
        en: 'Only HP actually lost counts as damage. Shielded and overkill damage are excluded.',
    },
    noteGuard: {
        ko: '아군을 지키려고 반격을 시작하면 보호 시도 1회로 기록해요. 적이 빈칸을 노려도 반격할 수 있어요. 반격한 기물이 적과 맞닿아야 적중으로 기록해요.',
        en: 'Starting a counter to protect an ally counts as one guard attempt, even against attacks on empty cells. It counts as a hit only if the countering piece reaches the enemy.',
    },
    noteHealing: {
        ko: '아군 회복량은 다른 아군의 체력을 회복해 준 양이에요. 받은 회복량은 다른 아군이 내 체력을 회복해 준 양이에요. 스스로 회복한 양은 따로 표시해요.',
        en: 'Healing to Allies is HP restored to other allies. Healing Received is HP other allies restored to this piece. Self healing is shown separately.',
    },
    noteMvp: {
        ko: '피해를 가장 많이 준 기물이 MVP예요. 동점이면 회복량, 그다음에는 처치 수를 비교해요.',
        en: 'The piece that dealt the most damage is MVP. Ties break by healing, then KOs.',
    },
    toAugments: { ko: '증강 선택으로', en: 'To Augment Choice' },
    toResult: { ko: '경기 결과로', en: 'To Match Result' },
    toShop: { ko: '상점으로', en: 'To Shop' },
    bossRewardResult: {
        ko: ({ won, gold }) => `${won ? '보스 처치 ' : '보상 '}+${gold}G`,
        en: ({ won, gold }) => `${won ? 'Boss defeated ' : 'Reward '}+${gold}G`,
    },
    enemiesDefeated: {
        ko: ({ n }) => `적 ${n}기 처치`,
        en: ({ n }) => `${n} ${n === 1 ? 'enemy' : 'enemies'} defeated`,
    },
    alliesLost: {
        ko: ({ n }) => `아군 ${n}기 손실`,
        en: ({ n }) => `${n} ${n === 1 ? 'ally' : 'allies'} lost`,
    },
    generalHpLoss: { ko: ({ n }) => `장군 체력 −${n}`, en: ({ n }) => `General HP −${n}` },
    battleReport: { ko: '전투 기록', en: 'Battle Report' },
    openReport: {
        ko: ({ round, outcome, highlight }) =>
            `${round}라운드 전투 기록 열기, ${outcome}, ${highlight}`,
        en: ({ round, outcome, highlight }) =>
            `Open Round ${round} battle report, ${outcome}, ${highlight}`,
    },
    fullRecord: { ko: '전체 기록', en: 'Full Record' },
});
const t = (v) => (typeof v === 'string' ? v : LOCALE.text(v));

const metrics = {
    dealt: M.dealt,
    taken: M.taken,
    healed: M.healed,
    kills: M.kills,
    procs: M.procs,
};
const dialog = $('roundReport');
const body = $('reportBody');
let current, player, skin, language, icon, highlight;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const count = (u, k) =>
    k === 'procs' ? Object.values(u.procs).reduce((sum, n) => sum + n, 0) : u[k];
const bestFirst = (a, b) =>
    b.dealt - a.dealt || b.healed - a.healed || b.kills - a.kills || a.id - b.id;
const nameOf = (u) =>
    M.pieceName({
        support: !!u.summoned,
        name: t(TYPES[u.t].name),
        star: u.t === 'k' ? 0 : u.star,
    });
const number = (n) => LOCALE.number(n);
function metricValue(key, value) {
    if (key === 'kills') return M.killCount({ n: number(value) });
    if (key === 'procs') return M.procCount({ n: number(value) });
    return number(value);
}
// Use the frozen report: the shop may have merged or sold the original piece.
function roundHighlight(units) {
    const ranked = units.slice().sort(bestFirst);
    const survivor = ranked.find(
        (u) =>
            !u.dead && !u.summoned && !u.rescued && u.taken && u.hp > 0 && u.hp * 10 <= u.startHp,
    );
    if (survivor)
        return {
            unit: survivor,
            metric: 'taken',
            label: M.survivedAt({ name: nameOf(survivor), hp: survivor.hp }),
        };
    let streak = null;
    for (const unit of ranked) {
        for (const [id, n] of Object.entries(unit.procs)) {
            if (n >= 2 && (!streak || n > streak.n))
                streak = {
                    unit,
                    metric: 'procs',
                    n,
                    label: M.procLabel({ name: nameOf(unit), augment: t(AUGMENTS[id].name), n }),
                };
        }
    }
    if (streak) return streak;
    const unit = ranked[0];
    if (!unit) return null;
    const metric = ['dealt', 'healed', 'kills'].find((key) => unit[key] > 0);
    if (!metric) return null;
    return {
        unit,
        metric,
        label:
            'MVP ' +
            nameOf(unit) +
            ' · ' +
            metrics[metric]() +
            ' ' +
            metricValue(metric, unit[metric]),
    };
}

function headline(report, side) {
    if (report.raid)
        return side.won
            ? M.bossDefeated()
            : side.units.some((u) => u.t === 'k' && u.dead)
              ? M.generalFallen()
              : M.timeUp();
    if (side.won === null) return M.matchResult();
    return side.won ? M.victory() : M.defeat();
}

function defenseSummary(report, side) {
    const team = report.sides[side];
    const total = (key) => team.units.reduce((sum, u) => sum + u[key], 0);
    const stats = M.defenseStats({
        hits: team.kingHits,
        attempts: total('protections'),
        counters: total('counters'),
    });
    if (!team.kingDamage) return { stats };
    // Raid bosses are not participants in the opposing player's report.
    if (report.raid) {
        const boss = t(TYPES[raidSpec(report.round, S.bossMode, S.matchSeed).type].name);
        return {
            stats,
            finisher: team.units.some((u) => u.t === 'k' && u.dead) ? boss : null,
            source: boss,
            amount: team.kingDamage,
        };
    }
    const enemies = report.sides[1 - side].units;
    const finisher = enemies.find((u) => u.id === report.finish?.sourceId);
    const top = enemies.reduce(
        (best, u) => (u.kingDealt > (best?.kingDealt ?? 0) ? u : best),
        null,
    );
    const identify = (u) => M.enemyName({ name: nameOf(u) }) + ' (' + positionOf(u, side) + ')';
    return {
        stats,
        finisher: finisher && identify(finisher),
        source: top && identify(top),
        amount: top?.kingDealt,
    };
}

function positionOf(u, side) {
    return String.fromCharCode(65 + (side ? W - 1 - u.x : u.x)) + (side ? u.y + 1 : H - u.y);
}

// Index the frozen report by participant, never by the post-merge live roster.
function supportIndex(units) {
    const index = new Map(
        units.map((unit) => [unit.id, { unit, received: 0, self: 0, healers: [] }]),
    );
    for (const source of units) {
        for (const entry of source.support) {
            if (!entry.healed) continue;
            const recipient = index.get(entry.id);
            if (source.id === entry.id) recipient.self += entry.healed;
            else {
                recipient.received += entry.healed;
                recipient.healers.push({ source, amount: entry.healed });
            }
        }
    }
    return index;
}

function hpChange(unit, support) {
    const hp = unit.hp;
    const recovery = support.received + support.self;
    return `<div class="hp-change">
        <span>${M.hpFrom({ general: unit.t === 'k', start: number(unit.startHp) })} <b class="${unit.dead ? 'lost-hp' : 'survived-hp'}">${number(hp)}</b></span>
        <span class="lost-hp">${M.damageTaken({ n: unit.taken ? '−' + number(unit.taken) : '0' })}</span>
        <span class="restored-hp">${M.healedAmount({ n: recovery ? '+' + number(recovery) : '0' })}</span>
    </div>`;
}

const participantLabel = (u) => nameOf(u) + ' (' + positionOf(u, player) + ')';
function healingSources(support) {
    return support.healers
        .map(({ source, amount }) => participantLabel(source) + ' +' + number(amount))
        .join(' · ');
}

function supportDetails(u, index) {
    const info = index.get(u.id);
    let unguarded = u.counters;
    const allies = [];
    for (const item of u.support) {
        if (item.id === u.id) continue;
        unguarded -= item.hits;
        const target = index.get(item.id).unit;
        allies.push(
            `<div class="support-pair"><span>${participantLabel(target)}</span><span>${M.supportPair({ attempts: item.attempts, hits: item.hits, healed: item.healed ? number(item.healed) : 0 })}</span></div>`,
        );
    }
    return `<div class="support-details">
        <div class="healing-totals">
            <span>${M.allyHealing()} <b>${number(u.healed - info.self)}</b></span>
            <span>${M.receivedHealing()} <b>${number(info.received)}</b></span>
            <span>${M.selfHealing()} <b>${number(info.self)}</b></span>
        </div>
        ${info.received ? '<div>' + M.healedBy({ sources: healingSources(info) }) + '</div>' : ''}
        <div>${M.guardRecord({ attempts: u.protections, hits: u.counters, unguarded })}</div>
        ${allies.length ? '<div class="support-targets">' + M.allyGuardRecord() + '</div>' + allies.join('') : ''}
    </div>`;
}

function defenseDetails(report, side) {
    const team = report.sides[side];
    const general = team.units.find((u) => u.t === 'k');
    const support = general && supportIndex(team.units).get(general.id);
    const { stats, finisher, source, amount } = defenseSummary(report, side);
    return `<div class="defense-report">
        ${general ? hpChange(general, support) : ''}
        ${support?.received ? '<span class="restored-hp">' + M.generalHealing({ sources: healingSources(support) }) + '</span>' : ''}
        ${finisher ? '<b>' + M.finalBlow({ name: finisher }) + '</b>' : ''}
        ${source ? '<span>' + M.topGeneralDamage({ name: source, amount: number(amount) }) + '</span>' : ''}
        <span>${stats}</span>
    </div>`;
}

function mountResult() {
    const card = $('endOverlay').querySelector('.result');
    const king = ART_ICONS.k0;
    const shine = (x, y, scale) =>
        `<path transform="translate(${x} ${y}) scale(${scale})" d="M0-9 Q1-1 7 0 Q1 1 0 9 Q-1 1-7 0 Q-1-1 0-9" fill="#fff79c" stroke="#844122" stroke-width="1.5"/>`;
    const star = (x, angle) =>
        `<g transform="translate(${x} 39) rotate(${angle}) scale(.78)"><path d="M-4-13Q0-22 4-13L7-7 16-6Q21-5 17 0L10 6 12 15Q12 19 8 17L0 13-8 17Q-13 19-12 14L-10 6-17 0Q-21-5-15-6L-7-7Z" fill="#ffbf22" stroke="#542c41" stroke-width="3" stroke-linejoin="round"/><path d="M-13-3L-5-4 0-13 3-8" fill="none" stroke="#fffeb8" stroke-width="3" stroke-linecap="round"/></g>`;
    const medal = document.createElement('div');
    medal.className = 'result-medal';
    medal.setAttribute('aria-hidden', 'true');
    medal.innerHTML = `<svg class="result-crest" viewBox="0 0 280 137" fill="none">
    <g stroke="#563449" stroke-width="3" stroke-linejoin="round">
    <path d="M105 80Q75 79 50 53Q49 73 62 80L53 79Q56 94 72 99L63 99Q77 114 107 112ZM175 80Q205 79 230 53Q231 73 218 80L227 79Q224 94 208 99L217 99Q203 114 173 112Z" fill="#fffef4"/>
    <circle cx="140" cy="76" r="55" fill="var(--result-gold)"/>
    <circle cx="140" cy="76" r="46" fill="var(--result-sky)"/>
    </g>
    <path d="M94 66A48 48 0 0 1 174 42" stroke="white" stroke-width="4" stroke-linecap="round" opacity=".75"/>
    <g class="result-stars">${star(75, -22)}${star(205, 22)}${shine(33, 76, 0.8)}${shine(247, 68, 1.2)}${shine(183, 17, 0.73)}${shine(109, 20, 0.9)}${shine(224, 109, 0.63)}</g>
    <g class="result-drops" fill="#8bdcff" stroke="#503247" stroke-width="2.5"><path d="M68 27Q47 48 65 50Q82 51 68 27Z"/><path d="M214 36Q203 52 213 53Q225 53 214 36Z"/></g>
  </svg><div class="result-general"><img src="${king}" alt="" draggable="false"></div>`;
    card.prepend(medal);
    const sash = document.createElement('div');
    sash.className = 'result-ribbon';
    sash.innerHTML =
        '<svg aria-hidden="true" viewBox="0 0 270 62" preserveAspectRatio="none" fill="none" stroke="#492d41" stroke-width="3" stroke-linejoin="round"><path d="M3 18H56V60L3 56 16 37ZM267 18H214V60L267 56 254 37Z" fill="var(--result-shade)"/><path d="M38 48L56 60V46M232 48L214 60V46" fill="#8e4f4a"/><path d="M38 10Q135-4 232 10V48Q135 57 38 48Z" fill="var(--result-gold)"/><path d="M43 14Q135 2 227 14" stroke="#fffad5" stroke-linecap="round"/><path d="M41 43Q135 52 229 43" stroke="var(--result-shade)" stroke-width="5"/></svg>';
    sash.append($('resultTitle'));
    medal.after(sash);
}

export function renderDefeat(report, side) {
    if (!$('resultTitle').closest('.result-ribbon')) mountResult();
    const statsPanel = $('resultText');
    const { kills, lost } = S.stats[side];
    statsPanel.innerHTML = [
        [M.round(), S.round],
        S.bossMode
            ? [M.bossKills(), S.round - Number(!report.sides[side].won)]
            : [M.enemyKills(), kills],
        [M.allyLosses(), lost],
    ]
        .map(([k, v]) => '<div><small>' + k + '</small><strong>' + v + '</strong></div>')
        .join('');

    const panel = $('resultDefense');
    panel.hidden = report.sides[side].won !== false;
    if (panel.hidden) return;
    const { finisher, stats } = defenseSummary(report, side);
    panel.innerHTML =
        (finisher ? '<b>' + M.finalBlow({ name: finisher }) + '</b>' : '') +
        '<span>' +
        stats +
        '</span>';
}

function unitRow(u, key, max, leader, index) {
    const total = count(u, key);
    const pct = max ? (100 * total) / max : 0;
    const element = ELEMENTS[u.element];
    const position = positionOf(u, player);
    const tags = [element?.glyph, position, u.rescued ? M.rescued() : u.dead ? M.fallen() : null]
        .filter(Boolean)
        .join(' · ');
    const procs = Object.entries(u.procs)
        .map(([id, n]) => t(AUGMENTS[id].name) + ' ' + M.procCount({ n }))
        .join(' · ');
    return `<details class="report-row" data-participant="${u.id}">
    <summary>
    ${icon({ ...u, s: player })}
    <span class="report-unit"><b>${nameOf(u)}${leader ? ' <em>MVP</em>' : ''}</b><small>${tags}</small></span>
    <span class="report-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
    <b class="report-amount">${metricValue(key, total)}</b>
    </summary>
    <div class="report-info">
    ${hpChange(u, index.get(u.id))}
    ${Object.entries(metrics)
        .filter(([k]) => k !== 'healed' && k !== 'taken')
        .map(([k, label]) => '<span>' + label() + ' ' + metricValue(k, count(u, k)) + '</span>')
        .join('')}
    ${supportDetails(u, index)}
    ${procs ? '<strong>' + procs + '</strong>' : ''}
    </div></details>`;
}

function renderRanking(key) {
    const side = current.sides[player];
    const units = side.units
        .slice()
        .sort((a, b) => count(b, key) - count(a, key) || bestFirst(a, b));
    const max = units.length ? count(units[0], key) : 0;
    const leader = side.units.slice().sort(bestFirst)[0];
    const total = units.reduce((sum, u) => sum + count(u, key), 0);
    for (const b of body.querySelectorAll('[data-metric]'))
        b.setAttribute('aria-pressed', String(b.dataset.metric === key));
    $('reportTotal').textContent =
        key === 'healed'
            ? M.totalHealing({ n: number(total) })
            : M.metricTotal({ label: metrics[key](), value: metricValue(key, total) });
    $('reportRows').dataset.stat = key;
    const index = supportIndex(side.units);
    $('reportRows').innerHTML = units
        .map((u) => unitRow(u, key, max, u === leader && !!(u.dealt || u.healed || u.kills), index))
        .join('');
}
function showReport(focus = null) {
    if (!current) return;
    $('gameMenu').open = false;
    const side = current.sides[player];
    $('reportMode').textContent = M.reportMode({ round: current.round, raid: current.raid });
    $('reportTitle').textContent = M.reportTitle({ headline: headline(current, side) });
    const stats = [
        [M.allyLosses(), M.killCount({ n: side.losses })],
        current.raid
            ? [M.bossReward(), '+' + side.raidGold + 'G']
            : [M.enemyKills(), M.killCount({ n: side.kills })],
        [M.generalDamage(), number(side.kingDamage)],
        [M.roundIncome(), '+' + side.income + 'G'],
    ];
    body.innerHTML = `<div class="report-stats">${stats.map(([k, v]) => '<div><span>' + k + '</span><strong>' + v + '</strong></div>').join('')}</div>
    ${defenseDetails(current, player)}
    <div class="report-metrics" role="group" aria-label="${M.sortByContribution()}">${Object.entries(
        metrics,
    )
        .map(
            ([k, label]) =>
                '<button type="button" data-metric="' + k + '">' + label() + '</button>',
        )
        .join('')}</div>
    <div class="report-subline"><b id="reportTotal" aria-live="polite"></b><span>${M.tapPiece()}</span></div>
    <div id="reportRows"></div>
    <details class="report-note"><summary>${M.howToRead()}</summary>
    <p>${M.noteBoard()}</p>
    <p>${M.noteDamage()}</p>
    <p>${M.noteGuard()}</p>
    <p>${M.noteHealing()}</p>
    <p>${M.noteMvp()}</p>
    </details>`;
    renderRanking(focus?.metric ?? 'dealt');
    $('returnReport').textContent = $('augmentDialog').open
        ? M.toAugments()
        : S.phase === 'end'
          ? M.toResult()
          : M.toShop();
    if (!dialog.open) dialog.showModal();
    body.scrollTop = 0;
    if (focus) {
        const row = body.querySelector('[data-participant="' + focus.unit.id + '"]');
        row.open = true;
        row.querySelector('summary').focus({ preventScroll: true });
        row.scrollIntoView({ block: 'nearest' });
    }
}
body.addEventListener('click', (e) => {
    const button = e.target.closest('[data-metric]');
    if (button) renderRanking(button.dataset.metric);
});
for (const id of ['roundRecap', 'augmentRecap']) $(id).onclick = () => showReport(highlight);
for (const id of ['reportMenu', 'fieldReport', 'endReport']) $(id).onclick = () => showReport();
$('returnReport').onclick = $('closeReport').onclick = () => dialog.close();

export function renderRoundReport(picked, glyph, skinMode) {
    const report = S.lastRound;
    const shop = S.phase === 'shop';
    const canView =
        !!report &&
        (shop || S.phase === 'end') &&
        !document.body.classList.contains('showcase-mode');
    if (!canView && !current && !dialog.open) return;
    if (!canView && dialog.open) dialog.close();
    $('roundRecap').hidden =
        !canView || !shop || !!picked || $('mergeMsg').classList.contains('show');
    $('augmentRecap').hidden = !shop || !canView;
    $('fieldReport').hidden = !shop || !canView || !$('roundRecap').hidden;
    $('endReport').hidden = !canView || S.phase !== 'end';
    $('reportMenu').hidden = !canView;
    const changed = current !== report || player !== localSide;
    if (!changed && viewState.spotlight?.startMs === null && !$('augmentDialog').open)
        viewState.spotlight.startMs = viewState.frameTimeMs;
    if (canView && !changed && skin === skinMode && language === LOCALE.locale) return;
    language = LOCALE.locale;
    current = canView ? report : null;
    player = localSide;
    skin = skinMode;
    icon = glyph;
    if (!canView) {
        viewState.spotlight = null;
        return;
    }
    const side = current.sides[player];
    highlight = roundHighlight(side.units);
    if (changed) {
        viewState.spotlight =
            shop && highlight && !highlight.unit.dead && !reducedMotion.matches
                ? {
                      id: highlight.unit.id,
                      startMs: $('augmentDialog').open ? null : viewState.frameTimeMs,
                  }
                : null;
    }
    const result = current.raid
        ? M.bossRewardResult({ won: side.won, gold: side.raidGold })
        : M.enemiesDefeated({ n: side.kills });
    const outcome = [
        result,
        side.losses && M.alliesLost({ n: side.losses }),
        side.kingDamage && M.generalHpLoss({ n: side.kingDamage }),
    ]
        .filter(Boolean)
        .join(' · ');
    const summary = `<strong>${report.round}R</strong><span>${outcome}</span><b>${highlight?.label ?? M.battleReport()}</b>`;
    for (const id of ['roundRecap', 'augmentRecap']) {
        $(id).innerHTML = summary;
        $(id).setAttribute(
            'aria-label',
            M.openReport({
                round: report.round,
                outcome,
                highlight: highlight?.label ?? M.fullRecord(),
            }),
        );
    }
    if (dialog.open) showReport();
}
