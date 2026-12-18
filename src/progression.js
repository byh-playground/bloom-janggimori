import { statelessRandom } from '../vendor/deterministic.js';

// Gameplay data, not rendering or transport. One registry for all future trait definitions.
export const SYNERGY_THRESHOLDS = Object.freeze([2, 3, 4]);
export const ELEMENTS = Object.freeze({
    fire: {
        name: { ko: '화', en: 'Fire' },
        glyph: '火',
        color: '#f28a71',
        effect: 'attackPct',
        values: [15, 30, 60],
    },
    water: {
        name: { ko: '수', en: 'Water' },
        glyph: '水',
        color: '#76b5f4',
        effect: 'hastePct',
        values: [10, 20, 35],
    },
    wood: {
        name: { ko: '목', en: 'Wood' },
        glyph: '木',
        color: '#8ad69a',
        effect: 'regenPctPerSec',
        values: [4, 8, 15],
    },
    earth: {
        name: { ko: '토', en: 'Earth' },
        glyph: '土',
        color: '#e2bd76',
        effect: 'guardPct',
        values: [25, 35, 50],
    },
    metal: {
        name: { ko: '금', en: 'Metal' },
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
const damage = (percent) => ({ ko: `공격력의 ${percent}%`, en: `${percent}% of Attack` });
const critical = (percent, tier) => [
    percent ? { ko: percent + '%', en: percent + '%' } : { ko: '없음', en: 'None' },
    percent
        ? { ko: tier.critMultiplier + '배', en: tier.critMultiplier + '×' }
        : { ko: '—', en: '—' },
];
export const AUGMENTS = Object.freeze({
    recruits: { name: { ko: '신병 엄호', en: 'Recruit Cover' }, effects: { spawnShieldPct: 25 } },
    fusion: { name: { ko: '합성 보급', en: 'Merge Supply' }, effects: { mergeReroll: 1 } },
    affinity: {
        name: { ko: '오행 모집', en: 'Five Elements Recruitment' },
        effects: { recruitElementCount: 2 },
    },
    command: { name: { ko: '정예 지휘', en: 'Elite Command' }, effects: { eliteChargePct: 50 } },
    supply: { name: { ko: '병력 지원', en: 'Troop Support' }, effects: { freeRecruit: 1 } },
    rescue: { name: { ko: '긴급 구조', en: 'Emergency Rescue' }, effects: { rescue: 1 } },
    opening: { name: { ko: '전투 개시', en: 'Battle Start' }, effects: { openingReset: 1 } },

    assault: {
        unit: 'p',
        name: { ko: '돌격', en: 'Assault' },
        condition: {
            ko: '이동 직후 공격할 수 있으면 게이지 충전',
            en: 'Charge the gauge if it can attack right after moving',
        },
        tiers: { 2: { moveAttackResetPct: 50 }, 3: { moveAttackResetPct: 100 } },
        columns: [{ ko: '즉시 충전 확률', en: 'Instant charge chance' }],
        values: (t) => [{ ko: t.moveAttackResetPct + '%', en: t.moveAttackResetPct + '%' }],
    },
    guardian: {
        unit: 'g',
        name: { ko: '수호의 빛', en: 'Guardian Light' },
        condition: {
            ko: '반격할 때 보호한 아군의 체력 회복',
            en: 'Heal the guarded ally when guard-countering',
        },
        tiers: { 2: { guardHealPct: 10 }, 3: { guardHealPct: 20 } },
        columns: [{ ko: '보호한 아군의 회복량', en: 'Guarded ally healing' }],
        values: (t) => [
            { ko: `최대 체력의 ${t.guardHealPct}%`, en: `${t.guardHealPct}% of max HP` },
        ],
    },
    steppingStone: {
        unit: 'h',
        name: { ko: '징검다리', en: 'Stepping Stone' },
        condition: {
            ko: '아군을 발판 삼아 더 멀리 공격',
            en: 'Attack farther by using an ally as a stepping stone',
        },
        tiers: {
            2: { steppingStone: true, viaCritPct: 0 },
            3: { steppingStone: true, viaCritPct: 50, critMultiplier: 2 },
        },
        columns: [
            { ko: '발판 공격 치명타', en: 'Stepping-stone crit' },
            { ko: '치명타 피해', en: 'Crit damage' },
        ],
        values: (t) => critical(t.viaCritPct, t),
    },
    quake: {
        unit: 'e',
        name: { ko: '대지 강타', en: 'Earth Slam' },
        condition: {
            ko: '착지 시 주변 적에게 피해를 주고 띄움 · 빗나가도 발동',
            en: 'On landing, damage and launch nearby enemies · triggers even on a miss',
        },
        tiers: {
            2: { quakePct: 50, diagonal: false, shock: { push: 4, lift: 7 } },
            3: { quakePct: 100, diagonal: true, shock: { push: 6, lift: 9 } },
        },
        columns: [
            { ko: '착지 범위', en: 'Landing area' },
            { ko: '피해', en: 'Damage' },
        ],
        values: (t) => [
            t.diagonal
                ? { ko: '주변 8칸', en: '8 surrounding cells' }
                : { ko: '상하좌우 4칸', en: '4 orthogonal cells' },
            damage(t.quakePct),
        ],
    },
    piercing: {
        unit: 'c',
        name: { ko: '관통 포격', en: 'Piercing Shot' },
        condition: {
            ko: '포격이 명중하면 표적 뒤까지 관통',
            en: 'When the shot hits, it pierces through behind the target',
        },
        tiers: { 2: { pierceCount: 1, piercePct: 50 }, 3: { pierceCount: 2, piercePct: 50 } },
        columns: [
            { ko: '표적 뒤의 적', en: 'Enemies behind target' },
            { ko: '관통 피해', en: 'Pierce damage' },
        ],
        values: (t) => [
            {
                ko: `최대 ${t.pierceCount}기`,
                en: `Up to ${t.pierceCount} piece${t.pierceCount === 1 ? '' : 's'}`,
            },
            damage(t.piercePct),
        ],
    },
    breakthrough: {
        unit: 'r',
        name: { ko: '연속 돌파', en: 'Breakthrough' },
        condition: {
            ko: '적 처치 시 즉시 충전 · 바로 다음 공격만 치명타 가능',
            en: 'Charge instantly on kill · only the next attack can crit',
        },
        tiers: {
            2: { killReset: true, followCritPct: 50, critMultiplier: 2 },
            3: { killReset: true, followCritPct: 100, critMultiplier: 2 },
        },
        columns: [
            { ko: '치명타 확률', en: 'Crit chance' },
            { ko: '치명타 피해', en: 'Crit damage' },
        ],
        values: (t) => critical(t.followCritPct, t),
    },
    locomotive: {
        unit: 'r',
        name: { ko: '폭주 기관차', en: 'Runaway Locomotive' },
        condition: {
            ko: '적을 밀고 그 자리로 이동 · 충돌 피해는 첫 표적을 제외하고 각 1회',
            en: 'Push enemies and move into their place · collision damage once each, except the first target',
        },
        tiers: { 2: { locomotive: RAM }, 3: { locomotive: RAM, chainPct: 50 } },
        columns: [
            { ko: '보스 밀치기', en: 'Boss push' },
            { ko: '연쇄 충돌 피해', en: 'Chain collision damage' },
        ],
        values: (t) => [
            t.locomotive
                ? { ko: '밀고 띄우기', en: 'Push and launch' }
                : { ko: '없음', en: 'None' },
            t.chainPct ? damage(t.chainPct) : { ko: '없음', en: 'None' },
        ],
    },
    reinforcements: {
        unit: 'p',
        name: { ko: '최후의 지원군', en: 'Last Reinforcements' },
        condition: {
            ko: '쓰러지면 주변 빈칸에 졸 소환 · 이번 전투만',
            en: 'On death, summon Soldiers on nearby empty cells · this battle only',
        },
        tiers: { 2: { reinforcementCount: 2 }, 3: { reinforcementCount: 2 } },
        columns: [
            { ko: '소환할 졸', en: 'Soldiers summoned' },
            { ko: '지원군 전사 시', en: 'When a reinforcement dies' },
        ],
        values: (t, star) => {
            const next = AUGMENTS.reinforcements.tiers[star - 1];
            return [
                {
                    ko: `${star - 1}성 최대 ${t.reinforcementCount}기`,
                    en: `Up to ${t.reinforcementCount} ${star - 1}-star`,
                },
                next
                    ? {
                          ko: `각각 ${star - 2}성 최대 ${next.reinforcementCount}기`,
                          en: `Up to ${next.reinforcementCount} ${star - 2}-star each`,
                      }
                    : { ko: '추가 소환 없음', en: 'No further summons' },
            ];
        },
    },
    judgment: {
        unit: 'g',
        name: { ko: '천상의 심판', en: 'Heavenly Judgment' },
        condition: {
            ko: `반격 ${JUDGMENT_DELAY_MS / 1000}초 후 표시한 칸에 낙뢰 · 적을 공중에 띄움`,
            en: `${JUDGMENT_DELAY_MS / 1000}s after countering, lightning strikes the marked cell · launches enemies`,
        },
        tiers: {
            2: { judgmentPct: 100, cross: false, shock: { push: 0, lift: 9 } },
            3: { judgmentPct: 150, cross: true, shock: { push: 0, lift: 9 } },
        },
        columns: [
            { ko: '낙뢰 범위', en: 'Lightning area' },
            { ko: '추가 피해', en: 'Bonus damage' },
        ],
        values: (t) => [
            t.cross
                ? { ko: '중앙 + 상하좌우', en: 'Center + orthogonal' }
                : { ko: '중앙 1칸', en: 'Center cell only' },
            damage(t.judgmentPct),
        ],
    },
    fragmentation: {
        unit: 'c',
        name: { ko: '분열탄', en: 'Fragmentation Shell' },
        condition: {
            ko: '빗나가도 착탄 지점 주위 8칸에 파편 발사 · 첫 표적 제외',
            en: 'Even on a miss, fires fragments into the 8 cells around the impact · excluding the first target',
        },
        tiers: {
            2: { fragmentCount: 2, fragmentPct: 50 },
            3: { fragmentCount: 5, fragmentPct: 50 },
        },
        columns: [
            { ko: '파편 수', en: 'Fragments' },
            { ko: '한 발당 피해', en: 'Damage per fragment' },
        ],
        values: (t) => [
            { ko: `최대 ${t.fragmentCount}발`, en: `Up to ${t.fragmentCount} fragments` },
            damage(t.fragmentPct),
        ],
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
// First shop has neither fused pieces nor a history to reason from. Prefer
// playable openers, and only show a unit trait if its piece is obtainable here.
const FIRST_COMBAT_EFFECTS = ['spawnShieldPct', 'openingReset'];
export function offerAugments(seed, round, owned, obtainableTypes) {
    const first = round === AUGMENT_ROUNDS[0];
    const ranked = AUGMENT_IDS.filter((id) => {
        const unit = AUGMENTS[id].unit;
        return !owned.includes(id) && (!first || !unit || obtainableTypes.has(unit));
    })
        .map((id) => ({
            id,
            rank: statelessRandom(
                seed ^ 0xb714f32d,
                round * AUGMENT_IDS.length + AUGMENT_IDS.indexOf(id),
            ),
        }))
        .sort((a, b) => a.rank - b.rank || AUGMENT_IDS.indexOf(a.id) - AUGMENT_IDS.indexOf(b.id))
        .map((entry) => entry.id);
    const offers = ranked.slice(0, 3);
    if (!first) return offers;
    const opener = ranked.find((id) =>
        FIRST_COMBAT_EFFECTS.some((key) => AUGMENTS[id].effects?.[key]),
    );
    if (opener && !offers.includes(opener)) offers[offers.length - 1] = opener;
    return offers;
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
    if (effect === 'attackPct')
        return { ko: `공격 피해 +${value}%`, en: `Attack damage +${value}%` };
    if (effect === 'guardPct') return { ko: `받는 피해 −${value}%`, en: `Damage taken −${value}%` };
    if (effect === 'hastePct') return { ko: `행동 속도 +${value}%`, en: `Action speed +${value}%` };
    if (effect === 'regenPctPerSec')
        return {
            ko: `매초 최대 체력의 ${value}% 회복`,
            en: `Recover ${value}% of max HP per second`,
        };
    if (effect === 'counterPct')
        return { ko: `반격 피해 +${value}%`, en: `Counter damage +${value}%` };
    if (effect === 'spawnShieldPct')
        return {
            ko: `새로 배치한 1성 기물은 최대 체력의 ${value}%만큼 보호막을 얻어요. 첫 행동을 시작하면 사라져요.`,
            en: `Newly placed 1-star pieces gain a shield equal to ${value}% of max HP. It disappears when they start their first action.`,
        };
    if (effect === 'mergeReroll')
        return {
            ko: '매 라운드 첫 합성 시 무료 리롤 1회',
            en: 'One free reroll on your first Merge each round',
        };
    if (effect === 'recruitElementCount')
        return {
            ko: `매 라운드 첫 리롤 때, 내가 가장 많이 배치한 속성의 기물이 최소 ${value}기 나와요.`,
            en: `On your first reroll each round, at least ${value} pieces of your most-deployed element appear.`,
        };
    if (effect === 'eliteChargePct')
        return {
            ko: `2성 이상 아군이 적을 처치하면 상하좌우로 한 칸 떨어진 아군의 게이지가 ${value}%p 차요. 라운드당 한 번만 발동해요.`,
            en: `When a 2-star or higher ally kills an enemy, allies one orthogonal cell away charge their action gauge by ${value}%p. Once per round.`,
        };
    if (effect === 'freeRecruit')
        return {
            ko: '매 라운드 1G짜리 기물을 처음 살 때는 무료예요.',
            en: 'The first 1G piece you buy each round is free.',
        };
    if (effect === 'rescue')
        return {
            ko: '라운드당 한 번, 1성 기물이 쓰러지면 체력 1로 대기석에 돌아와요. 대기석에 빈자리가 있어야 해요.',
            en: 'Once per round, when a 1-star piece falls, it returns to the bench with 1 HP. Requires an empty bench slot.',
        };
    if (effect === 'openingReset')
        return {
            ko: '새로 배치한 기물은 첫 행동이 끝나면 행동 게이지가 바로 가득 차요.',
            en: 'The action gauge of a newly placed piece fills completely right after its first action ends.',
        };
    throw new Error('Unknown progression effect: ' + effect);
}
export function describeAugment(id) {
    const a = AUGMENTS[id];
    if (a.unit) return a.condition;
    const pairs = Object.entries(a.effects).map(([effect, value]) => describeEffect(effect, value));
    return {
        ko: pairs.map((pair) => pair.ko).join(' · '),
        en: pairs.map((pair) => pair.en).join(' · '),
    };
}
