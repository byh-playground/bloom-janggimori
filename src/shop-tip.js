import { buyCost, localSide, shopMerges, shopPiece, synergyCounts, unitAugments } from './game.js';
import { LOCALE } from './i18n.js';
import { pieceSummary } from './inspect.js';
import { ELEMENTS, SYNERGY_THRESHOLDS, describeEffect, synergyValue } from './progression.js';

const M = LOCALE.messages({
    mergeOnBuy: {
        ko: '구매하면 합성돼요. 남긴 기물의 속성은 그대로예요.',
        en: "Buying this will merge it. The kept piece's element stays the same.",
    },
    deployMoreToActivate: {
        ko: ({ n }) => `${n}기 더 배치하면 활성화`,
        en: ({ n }) => `Deploy ${n} more to activate`,
    },
    placement: {
        ko: ({ element, count, effect }) => `배치 시 ${element} ${count}기 · ${effect}`,
        en: ({ element, count, effect }) => `On deploy: ${element} ×${count} · ${effect}`,
    },
    augmentFromTwoStars: {
        ko: ({ names }) => `2성부터 · ${names}`,
        en: ({ names }) => `From 2 stars · ${names}`,
    },
});

function placementSummary(u, index) {
    if (shopMerges(u.s, index)) return M.mergeOnBuy();
    const trait = ELEMENTS[u.element];
    const count = synergyCounts(u.s)[u.element] + 1;
    const bonus = synergyValue(u.element, count);
    const effect = bonus
        ? LOCALE.text(describeEffect(trait.effect, bonus))
        : M.deployMoreToActivate({ n: SYNERGY_THRESHOLDS[0] - count });
    return M.placement({ element: LOCALE.text(trait.name), count, effect });
}

export function showShopTip(index, rect, glyph) {
    hideShopTip();
    const u = shopPiece(localSide, index);
    if (!u) return;
    const bonuses = unitAugments(u).map((a) => LOCALE.text(a.name));
    const tip = document.createElement('aside');
    tip.id = 'shopTip';
    tip.setAttribute('role', 'tooltip');
    const cost = buyCost(u.s, u.t);
    tip.innerHTML = `${pieceSummary(u, glyph(u), cost)}
        <div class="shop-tip-effect">${placementSummary(u, index)}</div>
        ${bonuses.length ? `<div class="shop-tip-augment">${M.augmentFromTwoStars({ names: bonuses.join(' · ') })}</div>` : ''}`;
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
