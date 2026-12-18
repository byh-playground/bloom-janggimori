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
import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    boss: { ko: '보스', en: 'Boss' },
    palaceDefense: { ko: '궁성 수비', en: 'Palace Defense' },
    ally: { ko: '아군', en: 'Ally' },
    opponent: { ko: '상대', en: 'Opponent' },
    augmentMore: {
        ko: ({ count }) => `증강 ${count} ↓`,
        en: ({ count }) => `Augments ${count} ↓`,
    },
    thisBattleOnly: { ko: ' · 이번 전투만', en: ' · This battle only' },
    stars: { ko: ({ star }) => `${star}성`, en: ({ star }) => `${star}-star` },
    prep: {
        ko: ({ melee, special }) => `근접 ${melee} · 특수 ${special}`,
        en: ({ melee, special }) => `Melee ${melee} · Special ${special}`,
    },
    health: { ko: '체력', en: 'HP' },
    attack: { ko: '공격력', en: 'Attack' },
    charge: {
        ko: ({ cost }) => `${cost}% 충전`,
        en: ({ cost }) => `${cost}% charge`,
    },
    windup: { ko: '공격 준비', en: 'Windup' },
    bossPattern: { ko: '보스 공격 패턴', en: 'Boss Attack Pattern' },
    movementAndAttack: { ko: '이동과 공격', en: 'Movement & Attack' },
    appliesFromTwoStars: { ko: '2성부터 적용', en: 'Applies from 2-star' },
    starActive: {
        ko: ({ star }) => `${star}성 적용`,
        en: ({ star }) => `${star}-star active`,
    },
    gauge: { ko: '게이지 ', en: 'Gauge ' },
    expectedStart: { ko: '예상 시작 ', en: 'Expected start ' },
    chargeCosts: {
        ko: ({ attack, move }) => `공격·반격 ${attack}% · 이동 ${move}%`,
        en: ({ attack, move }) => `Attack/Counter ${attack}% · Move ${move}%`,
    },
    variation: {
        ko: ({ pct }) => `충전 시간은 매번 최대 ${pct}% 달라져요.`,
        en: ({ pct }) => `Charge time varies by up to ${pct}% each time.`,
    },
    sell: { ko: ({ price }) => `판매 ${price}G`, en: ({ price }) => `Sell ${price}G` },
});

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
        ? `<span class="piece-element" style="--trait:${element.color}">${element.glyph} ${LOCALE.text(element.name)}</span>`
        : '';
    const role = boss ? M.boss() : u.t === 'k' ? M.palaceDefense() : LOCALE.text(type.role);
    const side = u.s === localSide ? M.ally() : M.opponent();
    const count = cost === null ? unitAugments(u).length : 0;
    const more = count ? `<span class="piece-more">${M.augmentMore({ count })}</span>` : '';
    const prep = type.melee
        ? M.prep({
              melee: secondsLeft(type.melee.windupMs),
              special: secondsLeft(type.windupMs),
          })
        : '';
    return `<div class="piece-heading">
        <div class="piece-portrait${u.s === localSide ? '' : ' rival'}">${portrait}</div>
        <div><strong>${LOCALE.text(type.name)}</strong>${boss || u.t === 'k' ? '' : `<span class="piece-stars" aria-label="${M.stars({ star: u.star })}">${'★'.repeat(u.star)}</span>`}
        <div class="piece-meta">${emblem} ${cost !== null ? '' : side + ' · '}${role}${u.summoned ? M.thisBattleOnly() : ''}${more}</div></div>
        ${cost === null ? '' : `<b class="piece-cost">${cost}G</b>`}
    </div>
    <div class="piece-stats">
        ${stat('health', M.health(), cost !== null ? u.hp : u.hp + '/' + unitStat(u, 'hp'))}
        ${stat('attack', M.attack(), unitStat(u, 'atk'))}
        ${stat('charge', M.charge({ cost: ATTACK_COST }), formatCooldown(u.t))}
        ${stat('ready', M.windup(), type.melee ? secondsLeft(type.melee.windupMs) + ' / ' + secondsLeft(type.windupMs) : secondsLeft(type.windupMs))}
    </div>
    <div class="piece-range">${boss ? '' : movementDiagram(u.t)}
        <div><b>${boss ? (type.summary ? LOCALE.text(type.role) : M.bossPattern()) : M.movementAndAttack()}</b>
        ${LOCALE.text(type.movement)}${prep ? '<br>' + prep : ''}${u.t === 'k' ? '<br>' + LOCALE.text(type.role) : ''}</div></div>`;
}
function abilities(u) {
    return unitAugments(u)
        .map((trait) => {
            const status = u.star < 2 ? M.appliesFromTwoStars() : M.starActive({ star: u.star });
            return `<section class="piece-ability"><strong>${LOCALE.text(trait.name)}</strong><span>${status}</span><p>${LOCALE.text(trait.condition)}</p>${augmentTierTable(trait, u.star)}</section>`;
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
        : (shown === u ? M.gauge() : M.expectedStart()) + gaugeLabel(pct);
    const signature = JSON.stringify([
        LOCALE.locale,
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
            <div class="piece-charge"><b></b><span>${M.chargeCosts({ attack: ATTACK_COST, move: MOVE_COST })}</span></div>
            <div class="piece-variation">${M.variation({ pct: COOLDOWN_VARIATION_PCT })}</div>
            ${abilities(u)}`;
        $('sellBtn').hidden = !sellable;
        if (sellable) $('sellBtn').textContent = M.sell({ price: price(u) });
        if (changed) panel.scrollTop = 0;
    }
    const value = panel.querySelector('.piece-charge b');
    if (value.textContent !== label) value.textContent = label;
}
