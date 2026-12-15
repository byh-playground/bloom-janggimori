import { S, localSide, TYPES, H, W } from './game.js';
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

function unitRow(u, key, max, leader) {
    const total = count(u, key);
    const pct = max ? (100 * total) / max : 0;
    const element = ELEMENTS[u.element];
    const position =
        String.fromCharCode(65 + (player ? W - 1 - u.x : u.x)) + (player ? u.y + 1 : H - u.y);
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
    <span>HP ${u.startHp} → ${u.hp}</span>
    ${Object.entries(metrics)
        .map(([k, label]) => '<span>' + label + ' ' + number(count(u, k)) + '</span>')
        .join('')}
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
    $('reportTotal').textContent = metrics[key] + ' 합계 ' + number(total);
    $('reportRows').dataset.stat = key;
    $('reportRows').innerHTML = units
        .map((u) => unitRow(u, key, max, u === leader && !!(u.dealt || u.healed || u.kills)))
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
    <div class="report-metrics" role="group" aria-label="기여도 정렬">${Object.entries(metrics)
        .map(([k, label]) => '<button type="button" data-metric="' + k + '">' + label + '</button>')
        .join('')}</div>
    <div class="report-subline"><b id="reportTotal" aria-live="polite"></b><span>기물 선택 시 상세</span></div>
    <div id="reportRows"></div>
    <p class="report-note">시작 위치는 내 왼쪽 아래가 A1입니다. 피해는 보호막과 초과 피해를 뺀 HP 감소량입니다. MVP는 가한 피해, 회복, 처치 순으로 정합니다.</p>`;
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
    const summary = `<strong>${report.round}R</strong><span>${outcome}</span><b>${highlight?.label ?? '전투 기록'} ›</b>`;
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
