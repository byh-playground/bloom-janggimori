import { S, localSide, synergyCounts, TYPES, ownUnits, MERGE_COUNT } from './game.js';
import {
    ELEMENTS,
    ELEMENT_IDS,
    AUGMENTS,
    SYNERGY_THRESHOLDS,
    describeEffect,
    describeAugment,
    synergyLevel,
} from './progression.js';
import { $ } from './view-state.js';
import { updateSynergyFeedback } from './synergy-feedback.js';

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
function stockSummary(a, group, owned) {
    const field = group?.field ?? {},
        bench = group?.bench ?? {};
    const describe = (location, stars) => {
        const labels = Object.entries(stars).map(([tier, count]) => tier + '성 ' + count + '기');
        return labels.length ? location + ' ' + labels.join(' · ') : '';
    };
    const counts = [describe('전장', field), describe('대기석', bench)].filter(Boolean).join(' / ');
    const tiers = Object.keys(a.tiers);
    const missing = MERGE_COUNT - (field[1] ?? 0) - (bench[1] ?? 0);
    let state = 'empty',
        hint = '미보유';
    if (tiers.some((star) => field[star])) {
        state = 'active';
        hint = owned ? '활성 중' : '즉시 활성';
    } else if (tiers.some((star) => bench[star])) {
        state = 'bench';
        hint = '배치 시 활성';
    } else if (group) {
        state = 'progress';
        hint = missing > 0 ? missing + '기 더 필요' : '합성 대기';
    }
    return `<span class="augment-stock" data-state="${state}"><b>${hint}</b> <span>${counts || '1성 ' + MERGE_COUNT + '기 합성 필요'}</span></span>`;
}
function augmentContent(id, roster, owned = false) {
    const a = AUGMENTS[id];
    const title = a.unit ? TYPES[a.unit].name + ' · ' + a.name : a.name;
    const summary = `<strong>${title}</strong><span>${describeAugment(id)}</span>`;
    if (!a.unit) return summary;
    const group = roster[a.unit];
    const tiers = Object.entries(a.tiers)
        .map(
            ([star, effect]) =>
                `<span class="augment-tier${group?.field[star] ? ' in-field' : ''}"><b>${star}성</b> ${a.describe(effect, star)}</span>`,
        )
        .join('');
    return summary + stockSummary(a, group, owned) + tiers;
}
let callbacks;
export function elementBadge(element) {
    const e = ELEMENTS[element];
    return e
        ? `<span class="element-badge" style="--element-color:${e.color}" title="${e.name} 속성">${e.glyph}</span>`
        : '';
}

export function initProgressionUI(options) {
    callbacks = options;
    $('synergyRule').textContent =
        '전장에 같은 속성 기물이 ' +
        SYNERGY_THRESHOLDS.join('·') +
        '기 모이면 해당 속성의 아군만 강화돼요. 최대 ' +
        SYNERGY_THRESHOLDS.at(-1) +
        '기 효과까지 적용합니다. 대기석과 지원군은 세지 않으며 전투 시작 시 단계가 고정됩니다.';
    $('augmentDialog').addEventListener('cancel', (event) => event.preventDefault());
    $('augmentExit').onclick = options.exit;
    $('synergyBar').onclick = () => {
        if (!$('synergyDialog').open) $('synergyDialog').showModal();
        renderProgressionUI();
        $('synergyDialog').scrollTop = 0;
    };
    $('synergyClose').onclick = () => $('synergyDialog').close();
}
export function renderProgressionUI() {
    if (!callbacks || !S) return;
    const side = localSide;
    const counts = S.phase === 'shop' ? synergyCounts(side) : S.roundSynergies[side];
    const owned = S.augments[side];
    updateSynergyFeedback(counts);
    const bar = $('synergyBar');
    const roster =
        $('synergyDialog').open || S.augmentOffers[side].length ? augmentRoster(side) : {};
    const signature = JSON.stringify([counts, owned, roster, S.phase === 'shop']);
    if (bar.dataset.sig !== signature) {
        bar.dataset.sig = signature;
        bar.innerHTML =
            ELEMENT_IDS.map((id) => {
                const e = ELEMENTS[id];
                const level = synergyLevel(counts[id]);
                const max = level === SYNERGY_THRESHOLDS.length;
                const effect = level ? describeEffect(e.effect, e.values[level - 1]) : '비활성';
                return `<span class="synergy-chip${level ? ' active' : ''}${max ? ' max' : ''}" style="--element-color:${e.color};--tier-fill:${(100 * level) / SYNERGY_THRESHOLDS.length}%" title="${e.name} ${counts[id]}기 · ${effect}"><b>${e.glyph}</b><span>${counts[id]}</span></span>`;
            }).join('') +
            `<span class="augment-count" title="증강 ${owned.length}개"><b>증</b><span>${owned.length}</span></span>`;
        $('synergyDetail').innerHTML = ELEMENT_IDS.map((id) => {
            const e = ELEMENTS[id];
            const level = synergyLevel(counts[id]);
            return `<div class="trait-detail" style="--element-color:${e.color}"><b>${e.glyph} ${e.name} · ${counts[id]}기</b><div>${SYNERGY_THRESHOLDS.map((n, i) => `<span class="${i === level - 1 ? 'active' : ''}">${n}기 · ${describeEffect(e.effect, e.values[i])}${i === level - 1 ? '<strong>' + (level === SYNERGY_THRESHOLDS.length ? '최대 적용' : '현재 적용') + '</strong>' : ''}</span>`).join('')}</div></div>`;
        }).join('');
        $('ownedAugments').innerHTML = owned.length
            ? owned.map((id) => `<div>${augmentContent(id, roster, true)}</div>`).join('')
            : '선택한 증강이 없어요.';
    }
    const dialog = $('augmentDialog');
    const offers = S.augmentOffers[side];
    const pending = S.phase === 'shop' && offers.length > 0;
    const blocked = $('help').open || $('connectionDialog').open || $('synergyDialog').open;
    const allowed = callbacks.canInput();
    if (!pending || document.body.classList.contains('showcase-mode')) {
        if (dialog.open) dialog.close();
        return;
    }
    const offerSig = JSON.stringify([S.round, offers, allowed, roster]);
    if ($('augmentChoices').dataset.sig !== offerSig) {
        $('augmentChoices').dataset.sig = offerSig;
        $('augmentTitle').textContent = `${S.round}라운드 · 전술 증강`;
        $('augmentChoices').innerHTML = offers
            .map(
                (id) =>
                    `<button type="button" class="augment-choice" data-augment="${id}" ${allowed ? '' : 'disabled'}>${AUGMENTS[id].unit ? callbacks.glyph(AUGMENTS[id].unit) : `<span class="trait-icon">${augmentIcon(id)}</span>`}${augmentContent(id, roster)}</button>`,
            )
            .join('');
        for (const button of $('augmentChoices').querySelectorAll('[data-augment]'))
            button.onclick = () => callbacks.choose(button.dataset.augment);
    }
    if (!dialog.open && !blocked && allowed) {
        dialog.showModal();
        dialog.scrollTop = 0;
    }
}
