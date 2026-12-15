import { statelessRandom } from '../vendor/deterministic.js';

// Gameplay data, not rendering or transport. One registry for all future trait definitions.
export const SYNERGY_THRESHOLDS = Object.freeze([2, 3, 4]);
export const ELEMENTS = Object.freeze({
    fire: { name: '화', glyph: '火', color: '#f28a71', effect: 'attackPct', values: [15, 30, 60] },
    water: {
        name: '수',
        glyph: '水',
        color: '#76b5f4',
        effect: 'hastePct',
        values: [10, 20, 35],
    },
    wood: {
        name: '목',
        glyph: '木',
        color: '#8ad69a',
        effect: 'regenPctPerSec',
        values: [4, 8, 15],
    },
    earth: { name: '토', glyph: '土', color: '#e2bd76', effect: 'guardPct', values: [25, 35, 50] },
    metal: {
        name: '금',
        glyph: '金',
        color: '#c5d4e5',
        effect: 'counterPct',
        values: [50, 75, 120],
    },
});
export const ELEMENT_IDS = Object.freeze(Object.keys(ELEMENTS));
export const AUGMENT_ROUNDS = Object.freeze([1, 5, 9]);
export const AUGMENTS = Object.freeze({
    recruits: { name: '신병 엄호', effects: { spawnShieldPct: 25 } },
    fusion: { name: '합성 보급', effects: { mergeReroll: 1 } },
    affinity: { name: '오행 모집', effects: { recruitElementCount: 2 } },
    command: { name: '정예 지휘', effects: { eliteChargePct: 50 } },
    supply: { name: '병력 지원', effects: { freeRecruit: 1 } },
    rescue: { name: '긴급 구조', effects: { rescue: 1 } },
    opening: { name: '전투 개시', effects: { openingReset: 1 } },
});
export const STAR_MULTIPLIERS = Object.freeze({ hp: 2.5, atk: 2 });
const STAR_ABILITIES = Object.freeze({
    p: [{ moveAttackResetPct: 50 }, { moveAttackResetPct: 100 }],
    g: [{ guardHealPct: 10 }, { guardHealPct: 20 }],
    h: [{ hitResetPct: 30 }, { hitResetPct: 65 }],
    e: [{ splashPct: 50 }, { splashPct: 100 }],
    c: [
        { pierceCount: 1, piercePct: 50 },
        { pierceCount: 2, piercePct: 50 },
    ],
    r: [
        { killReset: true, followCritPct: 50, critMultiplier: 2 },
        { killReset: true, followCritPct: 100, critMultiplier: 2 },
    ],
});
const NO_ABILITY = Object.freeze({});
export function abilityFor(u) {
    return STAR_ABILITIES[u.t]?.[u.star - 2] ?? NO_ABILITY;
}
export function describeAbility(u) {
    const a = abilityFor(u);
    if (a.moveAttackResetPct)
        return `돌격 · 이동 후 공격 가능 시 ${a.moveAttackResetPct}% 즉시 충전`;
    if (a.guardHealPct) return `수호의 빛 · 반격 시 보호 대상 최대 HP ${a.guardHealPct}% 회복`;
    if (a.hitResetPct) return `연속 기습 · 적중 후 ${a.hitResetPct}% 즉시 충전`;
    if (a.splashPct) return `충격파 · 인접 4칸 공격력 ${a.splashPct}% 피해`;
    if (a.pierceCount) return `관통 포격 · 후방 ${a.pierceCount}기 공격력 ${a.piercePct}% 피해`;
    if (a.killReset) return `연속 돌파 · 처치 후 즉시 충전, 후속 치명타 ${a.followCritPct}% (2배)`;
    return '';
}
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
    const counts = Object.fromEntries(ELEMENT_IDS.map((id) => [id, 0]));
    for (const u of units) {
        if (
            u.s === side &&
            !u.dead &&
            u.hp > 0 &&
            u.x !== null &&
            Object.hasOwn(counts, u.element)
        ) {
            counts[u.element]++;
        }
    }
    return counts;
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
    if (effect === 'hastePct') return `행동 속도 +${value}%`;
    if (effect === 'regenPctPerSec') return `초당 최대 HP ${value}% 회복`;
    if (effect === 'counterPct') return `반격 피해 +${value}%`;
    if (effect === 'spawnShieldPct') return `신규 1성 최대 HP ${value}% 보호막 · 첫 행동 시 소멸`;
    if (effect === 'mergeReroll') return '매 라운드 첫 합성 시 무료 리롤 1회';
    if (effect === 'recruitElementCount') return `첫 리롤 시 주력 오행 최소 ${value}개`;
    if (effect === 'eliteChargePct') return `첫 2성 이상 처치 시 인접 아군 게이지 +${value}%p`;
    if (effect === 'freeRecruit') return '매 라운드 첫 1G 기물 무료 구매';
    if (effect === 'rescue') return '매 라운드 첫 사망 1성 기물 HP 1로 대기석 복귀';
    if (effect === 'openingReset') return '신규 배치 기물 첫 행동 완료 시 즉시 충전';
    throw new Error('Unknown progression effect: ' + effect);
}
export function describeAugment(id) {
    return Object.entries(AUGMENTS[id].effects)
        .map(([effect, value]) => describeEffect(effect, value))
        .join(' · ');
}
