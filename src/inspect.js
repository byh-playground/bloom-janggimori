import {
    TYPES,
    ATTACK_COST,
    MOVE_COST,
    COOLDOWN_VARIATION_PCT,
    localSide,
    unitAugments,
    unitStat,
    price,
    formatCooldown,
} from './game.js';
import { ELEMENTS } from './progression.js';
import { movementDiagram } from './movement-guide.js';
import { actionDisplay, gaugeLabel, secondsLeft } from './action-display.js';
import { cdState } from './combat.js';
import { augmentTierTable } from './augment-display.js';
import { $ } from './view-state.js';

const icons = {
    health: '<path fill="#ff7b81" d="M12 21 3 12C-2 4 7 0 12 6 17 0 26 4 21 12Z"/><path d="M6 8q0-2 2-2" stroke="white"/>',
    attack: '<path fill="#96ddff" d="M21 3 20 9 9 19 5 15 15 4Z"/><path d="M8 16 3 21" stroke-width="4"/><path d="m4 12 8 8" stroke-width="5"/><path d="m4 12 8 8" stroke="#ffcb52" stroke-width="2.2"/>',
    charge: '<path fill="#ffcf42" d="M12 2H20L14 10H21L7 22L10 14H4Z"/>',
    ready: '<circle cx="12" cy="14" r="8" fill="#cfb4ff"/><path d="M12 10v4l4 1M9 3h6m-3 0v3m6 2 2-2"/>',
};
function stat(icon, label, value) {
    return `<div class="piece-stat"><svg aria-hidden="true" viewBox="0 0 24 24" stroke="#42293d" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8">${icons[icon]}</svg><span>${label}</span><b>${value}</b></div>`;
}

// In both previews, these are the base stats at this rank, before randomized charge and combat bonuses.
export function pieceSummary(u, portrait, cost = null) {
    const type = TYPES[u.t];
    const element = ELEMENTS[u.element];
    const boss = u.raidFor != null;
    const emblem = element
        ? `<span class="piece-element" style="--trait:${element.color}">${element.glyph} ${element.name}</span>`
        : '';
    const role = boss ? '보스' : u.t === 'k' ? '궁성 수비' : type.role;
    const side = u.s === localSide ? '아군' : '상대';
    const count = cost === null ? unitAugments(u).length : 0;
    const more = count ? `<span class="piece-more">증강 ${count} ↓</span>` : '';
    const prep = type.melee
        ? `근접 ${secondsLeft(type.melee.windupMs)} · 특수 ${secondsLeft(type.windupMs)}`
        : '';
    return `<div class="piece-heading">
        <div class="piece-portrait${u.s === localSide ? '' : ' rival'}">${portrait}</div>
        <div><strong>${type.name}</strong>${boss || u.t === 'k' ? '' : `<span class="piece-stars" aria-label="${u.star}성">${'★'.repeat(u.star)}</span>`}
        <div class="piece-meta">${emblem} ${cost !== null ? '' : side + ' · '}${role}${u.summoned ? ' · 이번 전투만' : ''}${more}</div></div>
        ${cost === null ? '' : `<b class="piece-cost">${cost}G</b>`}
    </div>
    <div class="piece-stats">
        ${stat('health', '체력', cost !== null ? u.hp : u.hp + '/' + unitStat(u, 'hp'))}
        ${stat('attack', '공격력', unitStat(u, 'atk'))}
        ${stat('charge', ATTACK_COST + '% 충전', formatCooldown(u.t))}
        ${stat('ready', '공격 준비', type.melee ? secondsLeft(type.melee.windupMs) + ' / ' + secondsLeft(type.windupMs) : secondsLeft(type.windupMs))}
    </div>
    <div class="piece-range">${boss ? '' : movementDiagram(u.t)}
        <div><b>${boss ? (type.summary ? type.role : '보스 공격 패턴') : '이동과 공격'}</b>
        ${type.movement}${prep ? '<br>' + prep : ''}${u.t === 'k' ? '<br>' + type.role : ''}</div></div>`;
}
function abilities(u) {
    return unitAugments(u)
        .map((trait) => {
            const status = u.star < 2 ? '2성부터 적용' : u.star + '성 적용';
            return `<section class="piece-ability"><strong>${trait.name}</strong><span>${status}</span><p>${trait.condition}</p>${augmentTierTable(trait, u.star)}</section>`;
        })
        .join('');
}
export function initInspect(sell) {
    const sellBtn = document.createElement('button');
    sellBtn.type = 'button';
    sellBtn.id = 'sellBtn';
    sellBtn.hidden = true;
    sellBtn.onclick = () => sell(Number($('inspect').dataset.id));
    $('closeDetail').before(sellBtn);
}
export function renderInspect(u, shown, glyph, sellable) {
    const panel = $('inspect');
    const gauge = actionDisplay(shown);
    const pct = gauge.ended ? null : cdState(shown).pct;
    const label = gauge.ended
        ? gauge.label
        : (shown === u ? '게이지 ' : '예상 시작 ') + gaugeLabel(pct);
    const signature = JSON.stringify([
        u.id,
        u.t,
        u.star,
        u.hp,
        u.element,
        u.s,
        u.summoned,
        unitStat(u, 'hp'),
        unitStat(u, 'atk'),
        document.body.dataset.skin,
        unitAugments(u).map((a) => a.name),
        sellable ? price(u) : null,
    ]);
    if (panel.dataset.piece !== signature) {
        const changed = panel.dataset.id !== String(u.id);
        panel.dataset.piece = signature;
        panel.dataset.id = u.id;
        panel.innerHTML = `${pieceSummary(u, glyph(u))}
            <div class="piece-charge"><b></b><span>공격·반격 ${ATTACK_COST}% · 이동 ${MOVE_COST}%</span></div>
            <div class="piece-variation">충전 시간은 매번 최대 ${COOLDOWN_VARIATION_PCT}% 달라져요.</div>
            ${abilities(u)}`;
        $('sellBtn').hidden = !sellable;
        if (sellable) $('sellBtn').textContent = `판매 ${price(u)}G`;
        if (changed) panel.scrollTop = 0;
    }
    const value = panel.querySelector('.piece-charge b');
    if (value.textContent !== label) value.textContent = label;
}
