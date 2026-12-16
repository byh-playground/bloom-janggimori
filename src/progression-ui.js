import { S, localSide, synergyCounts, visibleBoard } from './game.js';
import {
    ELEMENTS,
    ELEMENT_IDS,
    AUGMENTS,
    SYNERGY_THRESHOLDS,
    describeEffect,
    synergyLevel,
} from './progression.js';
import { $ } from './view-state.js';
import { updateSynergyFeedback, highlightElement } from './synergy-feedback.js';
import { augmentIcon, augmentRoster, augmentContent } from './augment-display.js';
import { renderSynergyDetails } from './synergy-display.js';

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
        $('synergyDialog').scrollTop = 0;
    };
    $('synergyDetail').onclick = (event) => {
        const row = event.target.closest('button[data-element]');
        if (!row || row.disabled) return;
        options.closeDetail();
        $('synergyDialog').close();
        highlightElement(row.dataset.element);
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
    const signature = JSON.stringify([counts, owned.length]);
    if (bar.dataset.sig !== signature) {
        bar.dataset.sig = signature;
        bar.innerHTML =
            ELEMENT_IDS.map((id) => {
                const e = ELEMENTS[id];
                const level = synergyLevel(counts[id]);
                const max = level === SYNERGY_THRESHOLDS.length;
                const effect = level ? describeEffect(e.effect, e.values[level - 1]) : '비활성';
                return `<span data-element="${id}" class="synergy-chip${level ? ' active' : ''}${max ? ' max' : ''}" style="--element-color:${e.color};--tier-fill:${(100 * level) / SYNERGY_THRESHOLDS.length}%" title="${e.name} ${counts[id]}기 · ${effect}"><b>${e.glyph}</b><span>${counts[id]}</span></span>`;
            }).join('') +
            `<span class="augment-count" title="증강 ${owned.length}개"><b>증강</b><span>${owned.length}</span></span>`;
    }
    if ($('synergyDialog').open) {
        const members = visibleBoard().filter(
            (u) => u.s === side && u.raidFor == null && ELEMENTS[u.element],
        );
        renderSynergyDetails(counts, members, callbacks.glyph, owned, roster);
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
    const offerSig = JSON.stringify([S.round, offers, allowed, roster, document.body.dataset.skin]);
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
