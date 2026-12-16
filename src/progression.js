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
        condition: '이동 직후 적을 공격할 수 있을 때',
        tiers: { 2: { moveAttackResetPct: 50 }, 3: { moveAttackResetPct: 100 } },
        describe: (a) => a.moveAttackResetPct + '% 확률로 즉시 충전',
    },
    guardian: {
        unit: 'g',
        name: '수호의 빛',
        condition: '아군을 보호하며 반격할 때',
        tiers: { 2: { guardHealPct: 10 }, 3: { guardHealPct: 20 } },
        describe: (a) => '보호받은 아군이 최대 체력의 ' + a.guardHealPct + '%를 회복해요.',
    },
    steppingStone: {
        unit: 'h',
        name: '징검다리',
        condition: '아군 한 기를 발판 삼아 더 멀리 공격해요.',
        tiers: {
            2: { steppingStone: true, viaCritPct: 0 },
            3: { steppingStone: true, viaCritPct: 50, critMultiplier: 2 },
        },
        describe: (a) =>
            a.viaCritPct
                ? '아군을 거쳐 공격하면 ' +
                  a.viaCritPct +
                  '% 확률로 ' +
                  a.critMultiplier +
                  '배 피해'
                : '아군을 거쳐 공격 가능 · 치명타 없음',
    },
    quake: {
        unit: 'e',
        name: '대지 강타',
        condition: '공격이 빗나가도 착지할 때 주변 적에게 피해를 주고 공중에 띄워요.',
        tiers: {
            2: { quakePct: 50, diagonal: false, shock: { push: 4, lift: 7 } },
            3: { quakePct: 100, diagonal: true, shock: { push: 6, lift: 9 } },
        },
        describe: (a) =>
            (a.diagonal ? '주변 8칸' : '십자 4칸') + ' · 공격력의 ' + a.quakePct + '% 피해',
    },
    piercing: {
        unit: 'c',
        name: '관통 포격',
        condition: '포격이 명중하면',
        tiers: { 2: { pierceCount: 1, piercePct: 50 }, 3: { pierceCount: 2, piercePct: 50 } },
        describe: (a) =>
            '표적 뒤의 적 최대 ' + a.pierceCount + '기에게 공격력의 ' + a.piercePct + '% 피해',
    },
    breakthrough: {
        unit: 'r',
        name: '연속 돌파',
        condition: '적을 처치하면 게이지가 가득 차요. 바로 다음 공격에만 치명타 확률이 적용돼요.',
        tiers: {
            2: { killReset: true, followCritPct: 50, critMultiplier: 2 },
            3: { killReset: true, followCritPct: 100, critMultiplier: 2 },
        },
        describe: (a) => '치명타 확률 ' + a.followCritPct + '% (' + a.critMultiplier + '배 피해)',
    },
    locomotive: {
        unit: 'r',
        name: '폭주 기관차',
        condition: '공격으로 적을 밀고 그 칸을 차지',
        tiers: { 2: { locomotive: RAM }, 3: { locomotive: RAM, chainPct: 50 } },
        describe: (a) =>
            a.chainPct
                ? '연쇄 충돌한 적마다 공격력의 ' + a.chainPct + '% 피해 1회 · 첫 표적 제외'
                : '보스도 밀어내고 띄우기',
    },
    reinforcements: {
        unit: 'p',
        name: '최후의 지원군',
        condition: '쓰러지면 주변 빈칸에 이번 전투에서만 싸울 졸을 불러요.',
        tiers: { 2: { reinforcementCount: 2 }, 3: { reinforcementCount: 2 } },
        describe: (a, star) =>
            star -
            1 +
            '성 졸 최대 ' +
            a.reinforcementCount +
            '기' +
            (Number(star) === 3
                ? ` · 각각 쓰러지면 1성 졸 최대 ${AUGMENTS.reinforcements.tiers[2].reinforcementCount}기씩 소환`
                : ''),
    },
    judgment: {
        unit: 'g',
        name: '천상의 심판',
        condition:
            '반격하고 ' +
            JUDGMENT_DELAY_MS / 1000 +
            '초 뒤에 표시된 칸에 번개가 떨어져 적을 공중에 띄워요.',
        tiers: {
            2: { judgmentPct: 100, cross: false, shock: { push: 0, lift: 9 } },
            3: { judgmentPct: 150, cross: true, shock: { push: 0, lift: 9 } },
        },
        describe: (a) =>
            (a.cross ? '중앙과 상하좌우 총 5칸' : '중심 1칸') +
            ' · 공격력의 ' +
            a.judgmentPct +
            '% 추가 피해',
    },
    fragmentation: {
        unit: 'c',
        name: '분열탄',
        condition: '빗나가도 포탄이 떨어진 칸 주위 8칸으로 파편이 튀어요. 처음 노린 적은 제외해요.',
        tiers: {
            2: { fragmentCount: 2, fragmentPct: 50 },
            3: { fragmentCount: 5, fragmentPct: 50 },
        },
        describe: (a) =>
            '최대 ' + a.fragmentCount + '발 · 한 발당 공격력의 ' + a.fragmentPct + '% 피해',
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
