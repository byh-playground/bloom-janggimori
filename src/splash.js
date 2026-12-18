import { LOCALE } from './i18n.js';
import { titleMotto, titleMark } from './title-mark.js';

const M = LOCALE.messages({
    gameTitle: { ko: '장기모리', en: 'Janggimori' },
});

export function initSplash() {
    const brand = document.getElementById('splashBrand');
    brand.dataset.motto = titleMotto();
    brand.setAttribute('role', 'img');
    brand.setAttribute('aria-label', M.gameTitle());
    // Both logos can coexist while the first menu frame is prepared.
    brand.innerHTML = titleMark().replaceAll('logo', 'splashLogo');
    brand.insertAdjacentHTML(
        'beforebegin',
        `<svg class="splash-valley" viewBox="0 0 390 320" preserveAspectRatio="none" aria-hidden="true">
        <defs>
            <path id="splashFlower" d="M-3-3C-6-13 6-13 3-3C14-6 14 6 3 3C6 13-6 13-3 3C-14 6-14-6-3-3" fill="#fff"/>
            <g id="splashHedge">
                <path d="M0 320V202Q26 184 43 212Q69 192 78 222Q115 210 110 252Q154 242 157 274Q192 261 193 320" fill="#42b976"/>
                <path d="M0 320V244Q41 216 56 254Q87 230 111 280Q148 262 168 320" fill="#92de63"/>
                <path d="M28 274q-2-20 13-10q-1 10-13 10M66 269q8-11 10 1q-6 8-10-1M119 314q-4-24 12-13q0 12-12 13" fill="#d8fb73"/>
                <use href="#splashFlower" x="71" y="288"/><circle cx="71" cy="288" r="3.4" fill="#ffb832"/>
                <use href="#splashFlower" x="15" y="224"/><circle cx="15" cy="224" r="3.4" fill="#ffb832"/>
            </g>
        </defs>
        <path d="M0 82Q35 41 98 117Q173 17 263 124Q359-4 390 79V320H0Z" fill="#8cdfe9"/>
        <path d="M0 138Q61 57 154 171Q272 59 390 140V320H0Z" fill="#68d4b8"/>
        <path d="M0 134Q105 136 191 205Q284 147 390 142V320H0Z" fill="#80d779"/>
        <path d="M0 248Q188 127 390 223V320H0Z" fill="#b7ed75"/>
        <path d="M176 192Q242 215 189 244Q157 264 250 320H103Q101 280 169 235Q215 210 176 192" fill="#fff29b" opacity=".76"/>
    </svg>
    <svg class="splash-hedge" viewBox="0 180 195 140" aria-hidden="true"><use href="#splashHedge"/></svg>
    <svg class="splash-hedge" viewBox="0 180 195 140" aria-hidden="true"><use href="#splashHedge"/></svg>`,
    );
}
