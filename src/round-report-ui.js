import { ART_ICONS } from './rig-art.js';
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
function metricValue(key, value) {
    return number(value) + (key === 'kills' ? '기' : key === 'procs' ? '회' : '');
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
            label: nameOf(survivor) + ' · 체력 ' + survivor.hp + '로 생존',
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
    return {
        unit,
        metric,
        label:
            'MVP ' +
            nameOf(unit) +
            ' · ' +
            metrics[metric] +
            ' ' +
            metricValue(metric, unit[metric]),
    };
}

function headline(report, side) {
    if (report.raid)
        return side.won
            ? '보스 처치'
            : side.units.some((u) => u.t === 'k' && u.dead)
              ? '장군 전사'
              : '시간 초과';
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
        const boss = TYPES[raidSpec(report.round, S.bossMode, S.matchSeed).type].name;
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
        <span>${unit.t === 'k' ? '장군 ' : ''}체력 ${number(unit.startHp)} → <b class="${unit.dead ? 'lost-hp' : 'survived-hp'}">${number(hp)}</b></span>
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
            `<div class="support-pair"><span>${participantLabel(target)}</span><span>보호 시도 ${item.attempts}회 · 반격 적중 ${item.hits}회${item.healed ? ' · 회복 +' + number(item.healed) : ''}</span></div>`,
        );
    }
    return `<div class="support-details">
        <div class="healing-totals">
            <span>아군 회복량 <b>${number(u.healed - info.self)}</b></span>
            <span>받은 회복량 <b>${number(info.received)}</b></span>
            <span>자가 회복량 <b>${number(info.self)}</b></span>
        </div>
        ${info.received ? '<div>회복해 준 아군 · ' + healingSources(info) + '</div>' : ''}
        <div>보호 시도 ${u.protections}회 · 반격 적중 ${u.counters}회${unguarded ? ' (빈칸을 노린 공격에 ' + unguarded + '회)' : ''}</div>
        ${allies.length ? '<div class="support-targets">아군별 보호 기록</div>' + allies.join('') : ''}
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
        ${source ? '<span>장군에게 가장 많은 피해를 준 적 · ' + source + ' (총 ' + number(amount) + ')</span>' : ''}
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
        ['라운드', S.round],
        S.bossMode ? ['보스 처치', S.round - Number(!report.sides[side].won)] : ['적 처치', kills],
        ['아군 손실', lost],
    ]
        .map(([k, v]) => '<div><small>' + k + '</small><strong>' + v + '</strong></div>')
        .join('');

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
    <b class="report-amount">${metricValue(key, total)}</b>
    </summary>
    <div class="report-info">
    ${hpChange(u, index.get(u.id))}
    ${Object.entries(metrics)
        .filter(([k]) => k !== 'healed' && k !== 'taken')
        .map(([k, label]) => '<span>' + label + ' ' + metricValue(k, count(u, k)) + '</span>')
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
            ? '총 회복량 ' + number(total) + ' (아군 + 자신)'
            : metrics[key] + ' 합계 ' + metricValue(key, total);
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
    $('reportMode').textContent = current.round + '라운드 · ' + (current.raid ? '보스전' : '대전');
    $('reportTitle').textContent = headline(current, side) + ' · 아군 기록';
    const stats = [
        ['아군 손실', side.losses + '기'],
        current.raid ? ['보스 보상', '+' + side.raidGold + 'G'] : ['적 처치', side.kills + '기'],
        ['장군이 받은 피해', number(side.kingDamage)],
        ['라운드 수입', '+' + side.income + 'G'],
    ];
    body.innerHTML = `<div class="report-stats">${stats.map(([k, v]) => '<div><span>' + k + '</span><strong>' + v + '</strong></div>').join('')}</div>
    ${defenseDetails(current, player)}
    <div class="report-metrics" role="group" aria-label="기여도 정렬">${Object.entries(metrics)
        .map(([k, label]) => '<button type="button" data-metric="' + k + '">' + label + '</button>')
        .join('')}</div>
    <div class="report-subline"><b id="reportTotal" aria-live="polite"></b><span>기물을 눌러 자세히 보기</span></div>
    <div id="reportRows"></div>
    <details class="report-note"><summary>전투 기록 읽는 법</summary>
    <p>장기판 왼쪽 아래가 A1이에요. 기물 옆 좌표는 전투에 합류한 위치예요.</p>
    <p>실제로 줄어든 체력만 피해량으로 기록해요. 보호막이 막은 피해와 남은 체력을 넘는 피해는 제외해요.</p>
    <p>아군을 지키려고 반격을 시작하면 보호 시도 1회로 기록해요. 적이 빈칸을 노려도 반격할 수 있어요. 반격한 기물이 적과 맞닿아야 적중으로 기록해요.</p>
    <p>아군 회복량은 다른 아군의 체력을 회복해 준 양이에요. 받은 회복량은 다른 아군이 내 체력을 회복해 준 양이에요. 스스로 회복한 양은 따로 표시해요.</p>
    <p>피해를 가장 많이 준 기물이 MVP예요. 동점이면 회복량, 그다음에는 처치 수를 비교해요.</p>
    </details>`;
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
        : '적 ' + side.kills + '기 처치';
    const outcome = [
        result,
        side.losses && '아군 ' + side.losses + '기 손실',
        side.kingDamage && '장군 체력 −' + side.kingDamage,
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
