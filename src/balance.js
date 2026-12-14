// Product-domain numeric SSOT: ratios, total multipliers and authored milliseconds.
export const BASE_STATS = Object.freeze({ hp: 100, atk: 25, cooldownMs: 1000 });
export const STAR_MULTIPLIER = 2;
export const COOLDOWN_QUANTUM_MS = 100;
export const MIN_ACTION_COOLDOWN_MS = BASE_STATS.cooldownMs / 2;
export const REGEN_INTERVAL_MS = 1000;
export const MAX_DAMAGE_REDUCTION_RATIO = 0.6;
export const STAR_ABILITIES = Object.freeze({
    p: { name: '전우', effect: 'adjacentGuardRatio', baseRatio: 0.1 },
    g: { name: '호위', effect: 'guardRestoreRatio', baseRatio: 0.25 },
    h: { name: '돌격', effect: 'chargeDamageRatio', baseRatio: 0.25 },
    e: { name: '우회', effect: 'counterGuardRatio', baseRatio: 0.25 },
    c: { name: '폭격', effect: 'splashRatio', baseRatio: 0.25 },
    r: { name: '돌파', effect: 'killChargeRatio', baseRatio: 0.25 },
});
export const STAR_ABILITY_MIN = 2;
export const starMultiplier = (star) => STAR_MULTIPLIER ** (star - 1);
export const baseStats = (hpMultiplier, attackMultiplier, cooldownMultiplier) => ({
    hp: Math.round(BASE_STATS.hp * hpMultiplier),
    atk: Math.round(BASE_STATS.atk * attackMultiplier),
    cooldownMs: Math.round(BASE_STATS.cooldownMs * cooldownMultiplier),
});
// A balance-data resolution, not a rounding to simulation ticks. The tick rate
// remains independent; the game uses absolute ms deadlines.
export const quantizeMs = (value) => Math.round(value / COOLDOWN_QUANTUM_MS) * COOLDOWN_QUANTUM_MS;
export function cooldownWithReduction(baseMs, ratio) {
    return Math.max(MIN_ACTION_COOLDOWN_MS, quantizeMs(baseMs * (1 - ratio)));
}
export function starAbilityValue(u, effect) {
    const ability = STAR_ABILITIES[u.t];
    if (!ability || ability.effect !== effect || u.star < STAR_ABILITY_MIN) return 0;
    return ability.baseRatio * starMultiplier(u.star - STAR_ABILITY_MIN + 1);
}
export function describeStarAbility(type, star) {
    const ability = STAR_ABILITIES[type];
    if (!ability || star < STAR_ABILITY_MIN) return '';
    const p = Math.round(starAbilityValue({ t: type, star }, ability.effect) * 100);
    const descriptions = {
        adjacentGuardRatio: `인접 아군이 있으면 받는 피해 ${p}% 감소`,
        guardRestoreRatio: `반격 시 살아 있는 피격 아군이 실제 받은 피해의 ${p}% 회복`,
        chargeDamageRatio: `이동 후 첫 일반 공격 피해 +${p}%`,
        counterGuardRatio: `받는 반격 피해 ${p}% 감소`,
        splashRatio: `일반 공격 적중 시 대상 상하좌우 적에 공격력의 ${p}% 추가 피해`,
        killChargeRatio: `일반 공격 처치 시 현재 행동 게이지 ${p}% 추가 충전 (100ms 단위)`,
    };
    return ability.name + ' · ' + descriptions[ability.effect];
}
