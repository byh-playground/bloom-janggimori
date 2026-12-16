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
export const JUDGMENT_DELAY_MS = 500;
export const AUGMENT_ROUNDS = Object.freeze([1, 5, 9]);
const RAM = Object.freeze({ direction: 'forward', push: 8, lift: 5 });
// Define the comparison axes once per augment. Values always come from the
// actual effect tiers, including multiplicative bonuses and summon counts.
const damage = (percent) => `공격력의 ${percent}%`;
const critical = (percent, tier) => [
    percent ? percent + '%' : '없음',
    percent ? tier.critMultiplier + '배' : '—',
];
export const AUGMENTS = Object.freeze({
    recruits: { name: '신병 엄호', effects: { spawnShieldPct: 25 } },
    fusion: { name: '합성 보급', effects: { mergeReroll: 1 } },
    affinity: { name: '오행 모집', effects: { recruitElementCount: 2 } },
    command: { name: '정예 지휘', effects: { eliteChargePct: 50 } },
    supply: { name: '병력 지원', effects: { freeRecruit: 1 } },
    rescue: { name: '긴급 구조', effects: { rescue: 1 } },
    opening: { name: '전투 개시', effects: { openingReset: 1 } },

    assault: {
        unit: 'p',
        name: '돌격',
        condition: '이동 직후 공격할 수 있으면 게이지 충전',
        tiers: { 2: { moveAttackResetPct: 50 }, 3: { moveAttackResetPct: 100 } },
        columns: ['즉시 충전 확률'],
        values: (t) => [t.moveAttackResetPct + '%'],
    },
    guardian: {
        unit: 'g',
        name: '수호의 빛',
        condition: '반격할 때 보호한 아군의 체력 회복',
        tiers: { 2: { guardHealPct: 10 }, 3: { guardHealPct: 20 } },
        columns: ['보호한 아군의 회복량'],
        values: (t) => [`최대 체력의 ${t.guardHealPct}%`],
    },
    steppingStone: {
        unit: 'h',
        name: '징검다리',
        condition: '아군을 발판 삼아 더 멀리 공격',
        tiers: {
            2: { steppingStone: true, viaCritPct: 0 },
            3: { steppingStone: true, viaCritPct: 50, critMultiplier: 2 },
        },
        columns: ['발판 공격 치명타', '치명타 피해'],
        values: (t) => critical(t.viaCritPct, t),
    },
    quake: {
        unit: 'e',
        name: '대지 강타',
        condition: '착지 시 주변 적에게 피해를 주고 띄움 · 빗나가도 발동',
        tiers: {
            2: { quakePct: 50, diagonal: false, shock: { push: 4, lift: 7 } },
            3: { quakePct: 100, diagonal: true, shock: { push: 6, lift: 9 } },
        },
        columns: ['착지 범위', '피해'],
        values: (t) => [t.diagonal ? '주변 8칸' : '상하좌우 4칸', damage(t.quakePct)],
    },
    piercing: {
        unit: 'c',
        name: '관통 포격',
        condition: '포격이 명중하면 표적 뒤까지 관통',
        tiers: { 2: { pierceCount: 1, piercePct: 50 }, 3: { pierceCount: 2, piercePct: 50 } },
        columns: ['표적 뒤의 적', '관통 피해'],
        values: (t) => [`최대 ${t.pierceCount}기`, damage(t.piercePct)],
    },
    breakthrough: {
        unit: 'r',
        name: '연속 돌파',
        condition: '적 처치 시 즉시 충전 · 바로 다음 공격만 치명타 가능',
        tiers: {
            2: { killReset: true, followCritPct: 50, critMultiplier: 2 },
            3: { killReset: true, followCritPct: 100, critMultiplier: 2 },
        },
        columns: ['치명타 확률', '치명타 피해'],
        values: (t) => critical(t.followCritPct, t),
    },
    locomotive: {
        unit: 'r',
        name: '폭주 기관차',
        condition: '적을 밀고 그 자리로 이동 · 충돌 피해는 첫 표적을 제외하고 각 1회',
        tiers: { 2: { locomotive: RAM }, 3: { locomotive: RAM, chainPct: 50 } },
        columns: ['보스 밀치기', '연쇄 충돌 피해'],
        values: (t) => [
            t.locomotive ? '밀고 띄우기' : '없음',
            t.chainPct ? damage(t.chainPct) : '없음',
        ],
    },
    reinforcements: {
        unit: 'p',
        name: '최후의 지원군',
        condition: '쓰러지면 주변 빈칸에 졸 소환 · 이번 전투만',
        tiers: { 2: { reinforcementCount: 2 }, 3: { reinforcementCount: 2 } },
        columns: ['소환할 졸', '지원군 전사 시'],
        values: (t, star) => {
            const next = AUGMENTS.reinforcements.tiers[star - 1];
            return [
                `${star - 1}성 최대 ${t.reinforcementCount}기`,
                next ? `각각 ${star - 2}성 최대 ${next.reinforcementCount}기` : '추가 소환 없음',
            ];
        },
    },
    judgment: {
        unit: 'g',
        name: '천상의 심판',
        condition: `반격 ${JUDGMENT_DELAY_MS / 1000}초 후 표시한 칸에 낙뢰 · 적을 공중에 띄움`,
        tiers: {
            2: { judgmentPct: 100, cross: false, shock: { push: 0, lift: 9 } },
            3: { judgmentPct: 150, cross: true, shock: { push: 0, lift: 9 } },
        },
        columns: ['낙뢰 범위', '추가 피해'],
        values: (t) => [t.cross ? '중앙 + 상하좌우' : '중앙 1칸', damage(t.judgmentPct)],
    },
    fragmentation: {
        unit: 'c',
        name: '분열탄',
        condition: '빗나가도 착탄 지점 주위 8칸에 파편 발사 · 첫 표적 제외',
        tiers: {
            2: { fragmentCount: 2, fragmentPct: 50 },
            3: { fragmentCount: 5, fragmentPct: 50 },
        },
        columns: ['파편 수', '한 발당 피해'],
        values: (t) => [`최대 ${t.fragmentCount}발`, damage(t.fragmentPct)],
    },
});
export const STAR_MULTIPLIERS = Object.freeze({ hp: 2.5, atk: 2 });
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
            !u.summoned &&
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
    return owned.reduce((sum, id) => sum + (AUGMENTS[id]?.effects?.[effect] ?? 0), 0);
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
    if (effect === 'regenPctPerSec') return `매초 최대 체력의 ${value}% 회복`;
    if (effect === 'counterPct') return `반격 피해 +${value}%`;
    if (effect === 'spawnShieldPct')
        return `새로 배치한 1성 기물은 최대 체력의 ${value}%만큼 보호막을 얻어요. 첫 행동을 시작하면 사라져요.`;
    if (effect === 'mergeReroll') return '매 라운드 첫 합성 시 무료 리롤 1회';
    if (effect === 'recruitElementCount')
        return `매 라운드 첫 리롤 때, 내가 가장 많이 배치한 속성의 기물이 최소 ${value}기 나와요.`;
    if (effect === 'eliteChargePct')
        return `2성 이상 아군이 적을 처치하면 상하좌우로 한 칸 떨어진 아군의 게이지가 ${value}%p 차요. 라운드당 한 번만 발동해요.`;
    if (effect === 'freeRecruit') return '매 라운드 1G짜리 기물을 처음 살 때는 무료예요.';
    if (effect === 'rescue')
        return '라운드당 한 번, 1성 기물이 쓰러지면 체력 1로 대기석에 돌아와요. 대기석에 빈자리가 있어야 해요.';
    if (effect === 'openingReset')
        return '새로 배치한 기물은 첫 행동이 끝나면 행동 게이지가 바로 가득 차요.';
    throw new Error('Unknown progression effect: ' + effect);
}
export function describeAugment(id) {
    const a = AUGMENTS[id];
    if (a.unit) return a.condition;
    return Object.entries(a.effects)
        .map(([effect, value]) => describeEffect(effect, value))
        .join(' · ');
}
