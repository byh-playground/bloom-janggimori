import {
    TYPES,
    buyCost,
    formatCooldown,
    localSide,
    shopMerges,
    shopPiece,
    synergyCounts,
    unitAugments,
} from './game.js';
import { movementDiagram } from './movement-guide.js';
import { ELEMENTS, SYNERGY_THRESHOLDS, describeEffect, synergyValue } from './progression.js';

function placementSummary(u, index) {
    if (shopMerges(u.s, index)) return '구매하면 합성돼요. 남긴 기물의 속성은 그대로예요.';
    const trait = ELEMENTS[u.element];
    const count = synergyCounts(u.s)[u.element] + 1;
    const bonus = synergyValue(u.element, count);
    const effect = bonus
        ? describeEffect(trait.effect, bonus)
        : `${SYNERGY_THRESHOLDS[0] - count}기 더 배치하면 활성화`;
    return `배치 시 ${trait.name} ${count}기 · ${effect}`;
}

export function showShopTip(index, rect) {
    hideShopTip();
    const u = shopPiece(localSide, index);
    if (!u) return;
    const type = TYPES[u.t];
    const trait = ELEMENTS[u.element];
    const bonuses = unitAugments(u).map((a) => a.name);
    const tip = document.createElement('aside');
    tip.id = 'shopTip';
    tip.setAttribute('role', 'tooltip');
    tip.style.setProperty('--trait', trait.color);
    tip.innerHTML = `
        <div class="shop-tip-heading">
            <strong><b>${trait.glyph} ${trait.name}</b> ${type.name}</strong>
            <span>${type.role} · ${buyCost(u.s, u.t)}G</span>
        </div>
        <div class="shop-tip-body">
            ${movementDiagram(u.t)}
            <div>
                <div class="shop-tip-stats">체력 <b>${type.hp}</b> · 공격력 <b>${type.atk}</b> · 게이지 100% 충전 <b>${formatCooldown(u.t)}</b></div>
                <div class="shop-tip-range">이동·공격 범위</div>
                ${type.movement}
            </div>
        </div>
        <div class="shop-tip-effect">${placementSummary(u, index)}</div>
        ${bonuses.length ? `<div class="shop-tip-augment">2성부터 · ${bonuses.join(' · ')}</div>` : ''}`;
    document.body.append(tip);

    // Above the pressed offer, or beside the dock on short landscape screens.
    const gap = 10;
    const { width, height } = tip.getBoundingClientRect();
    let x = rect.left + (rect.width - width) / 2;
    let y = rect.top - gap - height;
    if (y < gap && rect.left >= width + 2 * gap) {
        x = rect.left - gap - width;
        y = rect.top + (rect.height - height) / 2;
    }
    tip.style.left = Math.max(gap, Math.min(x, innerWidth - width - gap)) + 'px';
    tip.style.top = Math.max(gap, Math.min(y, innerHeight - height - gap)) + 'px';
}

export function hideShopTip() {
    document.getElementById('shopTip')?.remove();
}
