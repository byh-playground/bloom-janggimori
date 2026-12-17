import { $, viewState } from './view-state.js';
import { invalidate, localSide, shopFusion } from './game.js';
import { ELEMENTS } from './progression.js';
import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    result: {
        ko: ({ star, elements }) => '합성 미리보기 · ' + star + '성 ' + elements,
        en: ({ star, elements }) => 'Merge preview · ' + star + '-star ' + elements,
    },
    keeper: { ko: ' · 남긴 기물의 속성', en: " · Keeps the chosen piece's element" },
    buy: { ko: ' · 다시 탭: 구매', en: ' · Tap again to buy' },
});

export class ShopFusion {
    static #offer = null;
    static #touch = false;

    static paint() {
        const preview = viewState.shopFusion;
        const message = $('shopFusionStatus');
        if (preview) {
            const elements = preview.elements
                .map((id) => LOCALE.text(ELEMENTS[id].name))
                .join(' / ');
            const label =
                M.result({ star: preview.star, elements }) +
                (preview.elements.length > 1 ? M.keeper() : '') +
                (this.#touch ? M.buy() : '');
            if (message.textContent !== label) message.textContent = label;
        }
        message.hidden = !preview;
        $('boardHint').hidden = !!preview;
        for (const button of $('bench').querySelectorAll('[data-u]')) {
            if (preview) {
                button.dataset.fusion = preview.ids.has(Number(button.dataset.u))
                    ? 'material'
                    : 'dimmed';
            } else delete button.dataset.fusion;
        }
    }

    static clear() {
        if (!this.#offer) return;
        delete this.#offer.dataset.fusion;
        this.#offer.removeAttribute('aria-describedby');
        this.#offer = null;
        this.#touch = false;
        viewState.shopFusion = null;
        this.paint();
        invalidate();
    }

    static open(button, touch = false) {
        if (!button || button.disabled) return false;
        const preview = shopFusion(localSide, Number(button.dataset.i));
        if (!preview) return false;
        this.clear();
        this.#offer = button;
        this.#touch = touch;
        button.dataset.fusion = 'offer';
        button.setAttribute('aria-describedby', 'shopFusionStatus');
        viewState.shopFusion = preview;
        this.paint();
        invalidate();
        return true;
    }

    static allowBuy(button, event) {
        const touch = event.pointerType === 'touch' || event.sourceCapabilities?.firesTouchEvents;
        if (touch && (!this.#touch || this.#offer !== button)) {
            this.clear();
            return !this.open(button, true);
        }
        this.clear();
        return true;
    }

    static init() {
        const shop = $('shop');
        const offerAt = (node) => node?.closest?.('[data-i]');
        shop.addEventListener('pointerover', (event) => {
            if (event.pointerType !== 'mouse') return;
            const button = offerAt(event.target);
            if (button === offerAt(event.relatedTarget)) return;
            if (!this.open(button)) this.clear();
        });
        shop.addEventListener('pointerout', (event) => {
            if (event.pointerType !== 'mouse') return;
            if (
                offerAt(event.target) !== this.#offer ||
                offerAt(event.relatedTarget) === this.#offer
            )
                return;
            if (!this.#offer?.matches(':focus-visible')) this.clear();
        });
        shop.addEventListener('focusin', (event) => {
            const button = offerAt(event.target);
            if (button?.matches(':focus-visible') && !this.open(button)) this.clear();
        });
        shop.addEventListener('focusout', () => {
            if (!this.#touch) this.clear();
        });
        window.addEventListener(
            'pointerdown',
            (event) => {
                if (!shop.contains(event.target)) this.clear();
            },
            true,
        );
        window.addEventListener('blur', () => this.clear());
    }
}

ShopFusion.init();
