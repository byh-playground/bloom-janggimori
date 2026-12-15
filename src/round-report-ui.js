import { S, localSide, TYPES, H, W, raidSpec } from './game.js';
import { AUGMENTS, ELEMENTS } from './progression.js';
import { $, viewState } from './view-state.js';

const metrics = {
    dealt: '가한 피해',
    taken: '받은 피해',
    healed: '회복',
    kills: '처치',
    procs: '증강 발동',
};
const dialog = $('roundReport');
const body = $('reportBody');
let current, player, skin, icon, highlight;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const count = (u, k) =>
    k === 'procs' ? Object.values(u.procs).reduce((sum, n) => sum + n, 0) : u[k];
const bestFirst = (a, b) =>
    b.dealt - a.dealt || b.healed - a.healed || b.kills - a.kills || a.id - b.id;
const nameOf = (u) =>
    (u.summoned ? '지원 ' : '') + TYPES[u.t].name + (u.t === 'k' ? '' : ' ' + u.star + '성');
const number = (n) => n.toLocaleString('ko-KR');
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
            label: nameOf(survivor) + ' · HP ' + survivor.hp + ' 생존',
        };
    let streak = null;
    for (const unit of ranked) {
        for (const [id, n] of Object.entries(unit.procs)) {
            if (n >= 2 && (!streak || n > streak.n))
                streak = {
                    unit,
                    metric: 'procs',
                    n,
                    label: nameOf(unit) + ' · ' + AUGMENTS[id].name + ' ' + n + '회',
                };
        }
    }
    if (streak) return streak;
    const unit = ranked[0];
    if (!unit) return null;
    const metric = ['dealt', 'healed', 'kills'].find((key) => unit[key] > 0);
    if (!metric) return null;
    const stat = metric === 'dealt' ? '피해' : metrics[metric];
    return {
        unit,
        metric,
        label: 'MVP ' + nameOf(unit) + ' · ' + stat + ' ' + number(unit[metric]),
    };
}

function headline(report, side) {
    if (report.raid)
        return side.won
            ? '보스 처치'
            : side.units.some((u) => u.t === 'k' && u.dead)
              ? '장군 전사'
              : '시간 종료';
    if (side.won === null) return '대전 결과';
    return side.won ? '승리' : '패배';
}

function defenseSummary(report, side) {
    const team = report.sides[side];
    const total = (key) => team.units.reduce((sum, u) => sum + u[key], 0);
    const stats =
        '장군 피격 ' +
        team.kingHits +
        '회 · 보호 시도 ' +
        total('protections') +
        '회 · 반격 적중 ' +
        total('counters') +
        '회';
    if (!team.kingDamage) return { stats };
    // Raid bosses are not participants in the opposing player's report.
    if (report.raid) {
        const boss = TYPES[raidSpec(report.round).type].name;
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
    const identify = (u) => '적 ' + nameOf(u) + ' (' + positionOf(u, side) + ')';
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
        <span>${unit.t === 'k' ? '장군 ' : ''}HP ${number(unit.startHp)} → <b class="${unit.dead ? 'lost-hp' : 'survived-hp'}">${number(hp)}</b></span>
        <span class="lost-hp">피해 ${unit.taken ? '−' + number(unit.taken) : '0'}</span>
        <span class="restored-hp">회복 ${recovery ? '+' + number(recovery) : '0'}</span>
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
            `<div class="support-pair"><span>${participantLabel(target)}</span><span>보호 ${item.attempts} · 반격 ${item.hits}${item.healed ? ' · 회복 +' + number(item.healed) : ''}</span></div>`,
        );
    }
    return `<div class="support-details">
        <div class="healing-totals">
            <span>준 회복 <b>${number(u.healed - info.self)}</b></span>
            <span>받은 회복 <b>${number(info.received)}</b></span>
            <span>자가 회복 <b>${number(info.self)}</b></span>
        </div>
        ${info.received ? '<div>회복 출처 · ' + healingSources(info) + '</div>' : ''}
        <div>보호 시도 ${u.protections}회 · 반격 적중 ${u.counters}회${unguarded ? ' (빈칸 ' + unguarded + '회)' : ''}</div>
        ${allies.length ? '<div class="support-targets">보호 대상별 기여</div>' + allies.join('') : ''}
    </div>`;
}

function defenseDetails(report, side) {
    const team = report.sides[side];
    const general = team.units.find((u) => u.t === 'k');
    const support = general && supportIndex(team.units).get(general.id);
    const { stats, finisher, source, amount } = defenseSummary(report, side);
    return `<div class="defense-report">
        ${general ? hpChange(general, support) : ''}
        ${support?.received ? '<span class="restored-hp">장군 회복 · ' + healingSources(support) + '</span>' : ''}
        ${finisher ? '<b>결정타 · ' + finisher + '</b>' : ''}
        ${source ? '<span>장군 최대 누적 피해 · ' + source + ' ' + number(amount) + ' 피해</span>' : ''}
        <span>${stats}</span>
    </div>`;
}

export function renderDefeat(report, side) {
    const panel = $('resultDefense');
    panel.hidden = report.sides[side].won !== false;
    if (panel.hidden) return;
    const { finisher, stats } = defenseSummary(report, side);
    panel.innerHTML =
        (finisher ? '<b>결정타 · ' + finisher + '</b>' : '') + '<span>' + stats + '</span>';
}

function unitRow(u, key, max, leader, index) {
    const total = count(u, key);
    const pct = max ? (100 * total) / max : 0;
    const element = ELEMENTS[u.element];
    const position = positionOf(u, player);
    const tags = [element?.glyph, position, u.rescued ? '구조' : u.dead ? '전사' : null]
        .filter(Boolean)
        .join(' · ');
    const procs = Object.entries(u.procs)
        .map(([id, n]) => AUGMENTS[id].name + ' ' + n + '회')
        .join(' · ');
    return `<details class="report-row" data-participant="${u.id}">
    <summary>
    ${icon({ ...u, s: player })}
    <span class="report-unit"><b>${nameOf(u)}${leader ? ' <em>MVP</em>' : ''}</b><small>${tags}</small></span>
    <span class="report-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
    <b class="report-amount">${number(total)}</b>
    </summary>
    <div class="report-info">
    ${hpChange(u, index.get(u.id))}
    ${Object.entries(metrics)
        .filter(([k]) => k !== 'healed' && k !== 'taken')
        .map(([k, label]) => '<span>' + label + ' ' + number(count(u, k)) + '</span>')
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
        (key === 'healed' ? '준 회복 + 자가 회복' : metrics[key] + ' 합계') + ' ' + number(total);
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
    $('reportMode').textContent =
        'ROUND ' + current.round + '  /  ' + (current.raid ? 'PvE · 레이드' : 'PvP · 대전');
    $('reportTitle').textContent = headline(current, side) + ' · 아군 기록';
    const stats = [
        ['아군 손실', side.losses + '기'],
        current.raid ? ['보스 보상', '+' + side.raidGold + 'G'] : ['적 처치', side.kills + '기'],
        ['장군 피해', number(side.kingDamage)],
        ['라운드 수입', '+' + side.income + 'G'],
    ];
    body.innerHTML = `<div class="report-stats">${stats.map(([k, v]) => '<div><span>' + k + '</span><strong>' + v + '</strong></div>').join('')}</div>
    ${defenseDetails(current, player)}
    <div class="report-metrics" role="group" aria-label="기여도 정렬">${Object.entries(metrics)
        .map(([k, label]) => '<button type="button" data-metric="' + k + '">' + label + '</button>')
        .join('')}</div>
    <div class="report-subline"><b id="reportTotal" aria-live="polite"></b><span>기물 선택 시 상세</span></div>
    <div id="reportRows"></div>
    <p class="report-note">시작 위치는 내 왼쪽 아래가 A1입니다. 피해는 보호막과 초과 피해를 뺀 HP 감소량입니다. 보호 시도는 아군이 공격받아 반격을 시작할 때 셉니다. 반격은 적과 접촉해야 적중하며 빈칸을 노린 공격에도 발동합니다. 준 회복과 받은 회복은 아군 간 회복만 셉니다. MVP는 가한 피해, 회복, 처치 순으로 정합니다.</p>`;
    renderRanking(focus?.metric ?? 'dealt');
    $('returnReport').textContent = $('augmentDialog').open
        ? '증강 선택으로'
        : S.phase === 'end'
          ? '경기 결과로'
          : '상점으로';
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
    $('augmentRecap').hidden = $('fieldReport').hidden = !shop || !canView;
    $('endReport').hidden = !canView || S.phase !== 'end';
    $('reportMenu').hidden = !canView;
    const changed = current !== report || player !== localSide;
    if (!changed && viewState.spotlight?.startMs === null && !$('augmentDialog').open)
        viewState.spotlight.startMs = viewState.frameTimeMs;
    if (canView && !changed && skin === skinMode) return;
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
        ? (side.won ? '보스 처치 ' : '보상 ') + '+' + side.raidGold + 'G'
        : '처치 ' + side.kills;
    const outcome = [
        result,
        side.losses && '손실 ' + side.losses,
        side.kingDamage && '장군 피해 ' + side.kingDamage,
    ]
        .filter(Boolean)
        .join(' · ');
    const summary = `<strong>${report.round}R</strong><span>${outcome}</span><b>${highlight?.label ?? '전투 기록'}</b>`;
    for (const id of ['roundRecap', 'augmentRecap']) {
        $(id).innerHTML = summary;
        $(id).setAttribute(
            'aria-label',
            report.round +
                '라운드 전투 기록 열기, ' +
                outcome +
                ', ' +
                (highlight?.label ?? '전체 기록'),
        );
    }
    if (dialog.open) showReport();
}
