import { S, localSide, synergyCounts, TYPES } from './game.js';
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

function augmentContent(id) {
    const a = AUGMENTS[id];
    const title = a.unit ? TYPES[a.unit].name + ' · ' + a.name : a.name;
    const summary = '<strong>' + title + '</strong><span>' + describeAugment(id) + '</span>';
    if (!a.unit) return summary;
    return (
        summary +
        Object.entries(a.tiers)
            .map(
                ([star, effect]) =>
                    '<span class="augment-tier"><b>' +
                    star +
                    '성</b> ' +
                    a.describe(effect, star) +
                    '</span>',
            )
            .join('')
    );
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
    $('augmentDialog').addEventListener('cancel', (event) => event.preventDefault());
    $('augmentExit').onclick = options.exit;
    $('synergyBar').onclick = () => {
        if (!$('synergyDialog').open) $('synergyDialog').showModal();
        renderProgressionUI();
    };
    $('synergyClose').onclick = () => $('synergyDialog').close();
}
export function renderProgressionUI() {
    if (!callbacks || !S) return;
    const side = localSide;
    const counts = S.phase === 'shop' ? synergyCounts(side) : S.roundSynergies[side];
    const owned = S.augments[side];
    const bar = $('synergyBar');
    const signature = JSON.stringify([counts, owned, S.phase === 'shop']);
    if (bar.dataset.sig !== signature) {
        bar.dataset.sig = signature;
        bar.innerHTML =
            ELEMENT_IDS.map((id) => {
                const e = ELEMENTS[id];
                return `<span class="synergy-chip ${synergyLevel(counts[id]) ? 'active' : ''}" style="--element-color:${e.color}" title="${e.name} ${counts[id]}종"><b>${e.glyph}</b><span>${counts[id]}</span></span>`;
            }).join('') +
            `<span class="augment-count" title="증강 ${owned.length}개"><b>증</b><span>${owned.length}</span></span>`;
        $('synergyDetail').innerHTML = ELEMENT_IDS.map((id) => {
            const e = ELEMENTS[id];
            const level = synergyLevel(counts[id]);
            return `<div class="trait-detail" style="--element-color:${e.color}"><b>${e.glyph} ${e.name} · ${counts[id]}종</b><div>${SYNERGY_THRESHOLDS.map((n, i) => `<span class="${i < level ? 'active' : ''}">${n}종 · ${describeEffect(e.effect, e.values[i])}</span>`).join('')}</div></div>`;
        }).join('');
        $('ownedAugments').innerHTML = owned.length
            ? owned.map((id) => `<div>${augmentContent(id)}</div>`).join('')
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
    const offerSig = JSON.stringify([S.round, offers, allowed]);
    if ($('augmentChoices').dataset.sig !== offerSig) {
        $('augmentChoices').dataset.sig = offerSig;
        $('augmentTitle').textContent = `${S.round}라운드 · 전술 증강`;
        $('augmentChoices').innerHTML = offers
            .map(
                (id) =>
                    `<button type="button" class="augment-choice" data-augment="${id}" ${allowed ? '' : 'disabled'}>${AUGMENTS[id].unit ? callbacks.glyph(AUGMENTS[id].unit) : ''}${augmentContent(id)}</button>`,
            )
            .join('');
        for (const button of $('augmentChoices').querySelectorAll('[data-augment]'))
            button.onclick = () => callbacks.choose(button.dataset.augment);
    }
    if (!dialog.open && !blocked && allowed) dialog.showModal();
}
