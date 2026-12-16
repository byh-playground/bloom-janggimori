import { S, TYPES } from './game.js';
import { $ } from './view-state.js';
import {
    ELEMENT_IDS,
    ELEMENTS,
    SYNERGY_THRESHOLDS,
    synergyLevel,
    describeEffect,
} from './progression.js';
import { augmentContent } from './augment-display.js';

const icons = {
    fire: '<path fill="#ff8057" d="M14 2q12 5 8 15l5-5q6 17-11 18Q0 29 5 14l4 5Q7 12 14 2Z"/><path fill="#ffeb80" d="M16 15q12 14 0 14-8-1 0-14Z"/>',
    water: '<path fill="#62c8ff" d="M16 2Q3 17 5 22c4 12 22 9 22-2Q27 14 16 2Z"/><path d="M10 21q0 4 5 4" stroke="#fff" stroke-width="3"/>',
    wood: '<path fill="#83df8a" d="M7 24C-2 5 21 9 27 3Q33 30 7 24Z"/><path d="M4 29L21 12M12 21v-6m4 2h5"/>',
    earth: '<path fill="#efb565" d="M2 26 10 9l5 7 6-12 9 22Z"/><path fill="#fff3be" d="m16 14 5-10 4 9-4-1-2 3Z"/><path d="M14 26l4-7 3 7"/>',
    metal: '<path fill="#e6f2ff" d="M3 12 9 5h14l6 7-13 16Z"/><path fill="#9bb5dc" d="m3 12 13 16-5-16 5-7 5 7-5 16 13-16Z"/>',
};
const metric = {
    attackPct: '공격 피해',
    hastePct: '행동 속도',
    regenPctPerSec: '초당 회복 · 최대 체력 기준',
    guardPct: '받는 피해',
    counterPct: '반격 피해',
};
function row(id, count, members, glyph) {
    const e = ELEMENTS[id];
    const level = synergyLevel(count);
    const portraits = members
        .map(
            (u) =>
                `<span class="trait-face" title="${TYPES[u.t].name} ${u.star}성${u.summoned ? ' 지원군' : ''}">${glyph(u)}${u.summoned ? '<sup>+</sup>' : ''}</span>`,
        )
        .join('');
    const steps = SYNERGY_THRESHOLDS.map((n, i) => {
        const active = level === i + 1;
        return `<span class="trait-step${active ? ' active' : ''}" ${active ? 'aria-current="step"' : ''}><span>${n}기</span><b>${e.effect === 'guardPct' ? '−' : '+'}${e.values[i]}%</b></span>`;
    }).join('');
    const status = level ? describeEffect(e.effect, e.values[level - 1]) : '비활성';
    const targets = members.map((u) => TYPES[u.t].name + ' ' + u.star + '성').join(', ');
    return `<button type="button" class="trait-detail${level ? ' enabled' : ''}" data-element="${id}" style="--trait:${e.color}" ${members.length ? '' : 'disabled'} aria-label="${e.name} ${count}기 · ${status}${targets ? ' · 전장에서 보기 ' + targets : ''}">
        <span class="trait-mark"><svg aria-hidden="true" viewBox="0 0 32 32" stroke="#412c40" stroke-linejoin="round" stroke-linecap="round" stroke-width="2" fill="none">${icons[id]}</svg>${e.glyph} ${e.name}</span>
        <span class="trait-body"><span class="trait-title"><strong>${metric[e.effect]}</strong><b class="trait-current">${count}기 · ${level ? (level === SYNERGY_THRESHOLDS.length ? '최대' : '적용 중') : '미적용'}</b></span>
        <span class="trait-steps">${steps}</span>
        ${portraits ? '<span class="trait-members">' + portraits + '<span>전장에서 보기 ›</span></span>' : ''}</span>
    </button>`;
}
export function renderSynergyDetails(counts, members, glyph, owned, roster) {
    const detail = $('synergyDetail');
    const shop = S.phase === 'shop';
    const sig = JSON.stringify([
        counts,
        shop,
        document.body.dataset.skin,
        members.map((u) => [u.id, u.element, u.t, u.star, u.summoned]),
        owned,
        roster,
    ]);
    if (detail.dataset.sig === sig) return;
    detail.dataset.sig = sig;
    $('synergyRule').textContent = shop
        ? '같은 속성의 아군만 강해져요. 대기석 기물은 제외해요.'
        : '단계는 전투 시작 때 고정돼요. 지원군은 수에 포함되지 않지만 같은 속성의 효과를 받아요.';
    detail.innerHTML = ELEMENT_IDS.map((id) =>
        row(
            id,
            counts[id],
            members.filter((u) => u.element === id),
            glyph,
        ),
    ).join('');
    $('ownedAugments').innerHTML = owned.length
        ? owned.map((id) => `<div>${augmentContent(id, roster, true)}</div>`).join('')
        : '선택한 증강이 없어요.';
}
