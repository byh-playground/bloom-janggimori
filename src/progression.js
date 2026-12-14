import { statelessRandom } from '../vendor/deterministic.js';

// Gameplay data, not rendering or transport. One registry for all future trait definitions.
export const SYNERGY_THRESHOLDS = Object.freeze([2, 4, 6]);
export const ELEMENTS = Object.freeze({
    fire: { name: '화', glyph: '火', color: '#f28a71', effect: 'attackPct', values: [10, 20, 30] },
    water: {
        name: '수',
        glyph: '水',
        color: '#76b5f4',
        effect: 'cooldownMs',
        values: [100, 200, 300],
    },
    wood: { name: '목', glyph: '木', color: '#8ad69a', effect: 'actionHealPct', values: [2, 4, 6] },
    earth: { name: '토', glyph: '土', color: '#e2bd76', effect: 'guardPct', values: [10, 20, 30] },
    metal: {
        name: '금',
        glyph: '金',
        color: '#c5d4e5',
        effect: 'counterPct',
        values: [15, 30, 45],
    },
});
export const ELEMENT_IDS = Object.freeze(Object.keys(ELEMENTS));
export const AUGMENT_ROUNDS = Object.freeze([1, 3, 5]);
export const AUGMENTS = Object.freeze({
    assault: { name: '맹공', effects: { attackPct: 10 } },
    fortress: { name: '철벽', effects: { guardPct: 10 } },
    quick: { name: '기민', effects: { cooldownMs: 100 } },
    escort: { name: '호위', effects: { counterPct: 25 } },
    supply: { name: '군수 지원', effects: { freeReroll: 1 } },
    income: { name: '정기 보급', effects: { roundGold: 2 } },
    recovery: { name: '재정비', effects: { roundHealPct: 10 } },
    capital: { name: '긴급 자금', effects: { instantGold: 5 } },
});
export const AUGMENT_IDS = Object.freeze(Object.keys(AUGMENTS));

export function elementFor(seed, side, rollIndex) {
    return ELEMENT_IDS[
        statelessRandom(seed ^ (side === 0 ? 0xa3c5f192 : 0x96e8047b), rollIndex) %
            ELEMENT_IDS.length
    ];
}
export function offerAugments(seed, round, owned) {
    return AUGMENT_IDS.filter((id) => !owned.includes(id))
        .map((id) => ({
            id,
            rank: statelessRandom(
                seed ^ 0xb714f32d,
                round * AUGMENT_IDS.length + AUGMENT_IDS.indexOf(id),
            ),
        }))
        .sort((a, b) => a.rank - b.rank || AUGMENT_IDS.indexOf(a.id) - AUGMENT_IDS.indexOf(b.id))
        .slice(0, 3)
        .map((entry) => entry.id);
}
export function countSynergies(units, side) {
    const sets = Object.fromEntries(ELEMENT_IDS.map((id) => [id, new Set()]));
    for (const u of units) {
        if (u.s === side && !u.dead && u.hp > 0 && u.x !== null && u.t !== 'k' && sets[u.element]) {
            sets[u.element].add(u.t);
        }
    }
    return Object.fromEntries(ELEMENT_IDS.map((id) => [id, sets[id].size]));
}
export function synergyLevel(count) {
    return SYNERGY_THRESHOLDS.filter((threshold) => count >= threshold).length;
}
export function synergyValue(element, count) {
    return ELEMENTS[element]?.values[synergyLevel(count) - 1] ?? 0;
}
export function augmentBonus(owned, effect) {
    return owned.reduce((sum, id) => sum + (AUGMENTS[id]?.effects[effect] ?? 0), 0);
}
export function unitBonus(owned, counts, element, effect) {
    const synergy = ELEMENTS[element];
    return (
        augmentBonus(owned, effect) +
        (synergy?.effect === effect ? synergyValue(element, counts[element]) : 0)
    );
}
export function describeEffect(effect, value) {
    if (effect === 'attackPct') return `공격 피해 +${value}%`;
    if (effect === 'guardPct') return `받는 피해 −${value}%`;
    if (effect === 'cooldownMs') return `행동 쿨타임 −${value}ms`;
    if (effect === 'actionHealPct') return `행동 시작 시 최대 체력 ${value}% 회복`;
    if (effect === 'counterPct') return `반격 피해 +${value}%`;
    if (effect === 'freeReroll') return '매 라운드 첫 리롤 무료';
    if (effect === 'roundGold') return `라운드 종료 +${value} G`;
    if (effect === 'roundHealPct') return `라운드 종료 생존 일반 기물 체력 ${value}% 회복`;
    if (effect === 'instantGold') return `선택 즉시 +${value} G`;
    throw new Error('Unknown progression effect: ' + effect);
}
export function describeAugment(id) {
    return Object.entries(AUGMENTS[id].effects)
        .map(([effect, value]) => describeEffect(effect, value))
        .join(' · ');
}
