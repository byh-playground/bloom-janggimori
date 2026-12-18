import { TYPES, ownUnits, MERGE_COUNT } from './game.js';
import { AUGMENTS, describeAugment } from './progression.js';
import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    stockCount: {
        ko: ({ tier, count }) => `${tier}성 ${count}기`,
        en: ({ tier, count }) => `${count}× ${tier}-star`,
    },
    field: { ko: '전장', en: 'Battlefield' },
    bench: { ko: '대기석', en: 'Bench' },
    noPiece: { ko: '해당 기물 없음', en: 'No matching piece' },
    inShop: { ko: '현재 상점에서 구매 가능', en: 'Available in this shop' },
    active: { ko: '적용 중', en: 'Active' },
    activeOnPick: { ko: '선택 즉시 적용', en: 'Applies immediately on selection' },
    activeWhenDeployed: { ko: '배치하면 적용', en: 'Applies when deployed' },
    needMore: { ko: ({ n }) => `${n}기 더 필요`, en: ({ n }) => `Need ${n} more` },
    mergeReady: { ko: '합성 대기', en: 'Ready to Merge' },
    mergeNeed: {
        ko: ({ n }) => `1성 ${n}기 합성 필요`,
        en: ({ n }) => `Need ${n} 1-star pieces to Merge`,
    },
    star: { ko: ({ star }) => `${star}성`, en: ({ star }) => `${star}-star` },
    tier: { ko: '등급', en: 'Tier' },
});

const augmentIcons = {
    recruits:
        '<path fill="#55baff" d="M7 10 24 4l17 6v12Q41 36 24 44 7 36 7 22Z"/><path d="M24 14v17m-8-8h16" stroke="#fff" stroke-width="5"/>',
    fusion: '<path fill="#8be2fa" d="M4 22 13 9h22l9 13-20 22Z"/><path stroke="#236da4" d="M4 22h40M13 9l11 35L35 9M17 22l7-13 7 13"/>',
    affinity:
        '<path fill="#a5e487" d="M24 41Q5 35 5 16q12-1 19 13 7-14 19-13 0 19-19 25Z"/><path fill="#ffbd54" d="M24 4Q8 19 24 36 40 19 24 4Z"/>',
    command:
        '<path fill="#ffc344" d="M4 13 16 24 24 6 32 24 44 13 39 39H9Z"/><path fill="#fff" d="m24 25 4 5-4 5-4-5Z"/><path d="M10 39h28" stroke-width="5"/>',
    supply: '<circle fill="#ec9137" cx="24" cy="26" r="18"/><circle fill="#ffcf4c" cx="24" cy="22" r="18"/><path fill="#fff9bc" stroke="#dd811b" d="m24 10 4 8 8 4-8 4-4 8-4-8-8-4 8-4Z"/>',
    rescue: '<path fill="#ff7984" d="M24 43Q-6 18 10 8q8-4 14 5 6-9 14-5 16 10-14 35Z"/><path d="M24 17v13m-6-7h12" stroke="#fff" stroke-width="5"/>',
    opening: '<path fill="#ffd654" d="M23 4h15L27 19h13L12 45l7-18H8Z"/>',
};
const augmentIcon = (key) =>
    '<svg viewBox="0 0 48 48" aria-hidden="true" stroke="#402b40" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">' +
    augmentIcons[key] +
    '</svg>';

// One roster per render, shared by offered and owned augments. Transient
// summons, dead pieces and the opponent's hidden units never enter ownUnits.
function augmentRoster(side) {
    const roster = {};
    for (const u of ownUnits(side)) {
        if (u.t === 'k') continue;
        const group = (roster[u.t] ??= { field: {}, bench: {} });
        const stars = u.x === null ? group.bench : group.field;
        stars[u.star] = (stars[u.star] ?? 0) + 1;
    }
    return roster;
}
function stockSummary(a, group, owned, offered) {
    const field = group?.field ?? {},
        bench = group?.bench ?? {};
    const describe = (location, stars) => {
        const labels = Object.entries(stars).map(([tier, count]) => M.stockCount({ tier, count }));
        return labels.length ? location + ' ' + labels.join(' · ') : '';
    };
    const counts = [describe(M.field(), field), describe(M.bench(), bench)]
        .filter(Boolean)
        .join(' / ');
    const tiers = Object.keys(a.tiers);
    const missing = MERGE_COUNT - (field[1] ?? 0) - (bench[1] ?? 0);
    let state = 'empty',
        hint = M.noPiece();
    if (tiers.some((star) => field[star])) {
        state = 'active';
        hint = owned ? M.active() : M.activeOnPick();
    } else if (tiers.some((star) => bench[star])) {
        state = 'bench';
        hint = M.activeWhenDeployed();
    } else if (group) {
        state = 'progress';
        hint = missing > 0 ? M.needMore({ n: missing }) : M.mergeReady();
    }
    if (!group && offered && !owned) {
        state = 'progress';
        hint = M.inShop();
    }
    return `<span class="augment-stock" data-state="${state}"><b>${hint}</b> <span>${counts || M.mergeNeed({ n: MERGE_COUNT })}</span></span>`;
}
function augmentTierTable(a, activeStar) {
    if (!a.tiers) return '';
    const { columns, values } = a;
    const stars = Array.isArray(activeStar) ? activeStar : [activeStar];
    const entry = (star, cells, active = false) =>
        `<span class="augment-tier${active ? ' in-field' : ''}"><b>${star}</b>${cells.map((value) => `<span>${LOCALE.text(value)}</span>`).join('')}</span>`;
    const rows = Object.entries(a.tiers).map(([star, tier]) =>
        entry(M.star({ star }), values(tier, Number(star)), stars.includes(Number(star))),
    );
    return `<span class="augment-matrix">${entry(M.tier(), columns)}${rows.join('')}</span>`;
}

function augmentContent(id, roster, owned = false, shopTypes = null) {
    const a = AUGMENTS[id];
    const title = a.unit
        ? LOCALE.text(TYPES[a.unit].name) + ' · ' + LOCALE.text(a.name)
        : LOCALE.text(a.name);
    const line = LOCALE.text(describeAugment(id));
    const summary = `<span class="augment-head"><strong>${title}</strong><span>${line.replace(/\d+(?:\.\d+)?(?:%p?|-star|s(?![a-z])|기|성|회|초|칸|G)/g, '<b>$&</b>')}</span></span>`;
    if (!a.unit) return summary;
    const group = roster[a.unit];
    const activeStars = Object.keys(group?.field ?? {}).map(Number);
    return (
        summary +
        stockSummary(a, group, owned, shopTypes?.has(a.unit)) +
        augmentTierTable(a, activeStars)
    );
}
export { augmentIcon, augmentRoster, augmentContent, augmentTierTable };
