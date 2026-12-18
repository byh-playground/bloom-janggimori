import { LOCALE } from './i18n.js';
import { $ } from './view-state.js';
import { titleMotto, titleMark } from './title-mark.js';

const M = LOCALE.messages({
    gameTitle: { ko: '장기모리', en: 'Janggimori' },
    settings: { ko: '설정', en: 'Settings' },
});

function valley() {
    return `<svg class="m-scenery" viewBox="0 0 390 844" preserveAspectRatio="none" aria-hidden="true">
    <defs>
    <linearGradient id="homeSky" x2="0" y2="1"><stop stop-color="#63c8ff"/><stop offset=".5" stop-color="#c9fcff"/><stop offset=".85" stop-color="#fff8be"/></linearGradient>
    <linearGradient id="homeLawn" x2="0" y2="1"><stop stop-color="#66c375"/><stop offset=".46" stop-color="#c3f776"/><stop offset="1" stop-color="#7ad163"/></linearGradient>
    <path id="homeCloud" d="M0 35Q-4 17 19 18Q28 -7 55 6Q76 -1 83 22Q105 14 115 35Z"/>
    <g id="homeBush"><path fill="#38ab73" d="M-50 13Q-61 -18 -30 -12Q-30 -39 -2 -35Q13 -35 17 -15Q47 -28 42 4L39 26H-46Z"/><path d="M-49 4Q-64 -21 -28 -20Q-33 -42 -4 -41Q14 -41 18 -25Q47 -38 43 -10Q32 4 13 -2Q1 17 -23 7Q-41 19 -49 4" fill="#75d561"/><path d="M-33 0q0 -11 9 -6q2 9 -9 6M-13 -25q-3 -10 7 -8q4 10 -7 8M26 -13q1 -10 8 -6q2 9 -8 6" fill="#cbf478"/></g>
    <g id="homeFlower"><path d="M-3 -3C-6 -15 5 -14 4 -4C14 -5 14 4 4 4C6 14 -5 14 -4 4C-14 4 -14 -5 -3 -3" fill="white"/><circle r="3.6" fill="#ffbd31"/></g>
    <g id="homeGrass"><path d="M0 0q-10 -12 2 -5q2 -13 6 -3q13 -9 4 7" fill="#53b362" /></g>
    </defs>
    <rect width="390" height="844" fill="url(#homeSky)"/>
    <circle cx="322" cy="210" r="52" fill="#fffdc7" opacity=".45"/><circle cx="322" cy="210" r="41" fill="#fff48a"/>
    <g fill="#fff" class="m-cloud"><use href="#homeCloud" x="-40" y="179"/><use href="#homeCloud" x="289" y="224"/><use href="#homeCloud" x="214" y="19" opacity=".6"/><use href="#homeCloud" x="44" y="224"/></g>
    <path fill="#90dfeb" d="M0 363Q51 241 126 302Q184 190 277 317Q368 248 390 315V490H0Z"/>
    <path fill="#54c8b2" d="M0 343Q34 303 70 355Q127 284 218 370Q335 265 390 350V530H0Z"/>
    <path fill="#8edf77" d="M0 343Q68 375 183 454Q310 405 390 365V580H0Z"/>
    <path fill="url(#homeLawn)" d="M0 458Q200 420 390 458V844H0Z"/>
    <path d="M136 495Q196 570 97 714L13 844H338Q166 670 234 505" fill="#fff39c" opacity=".5"/>
    ${[0, 1]
        .map(
            (side) => `<g transform="translate(${side * 390} 0) scale(${side ? -1 : 1} 1)">
    ${[408, 454, 496, 563, 758, 814, 861].map((y, i) => `<use href="#homeBush" x="${[0, -19, 7, -8, -26, 5, 44][i]}" y="${y + side * 12}"/>`).join('')}
    <use href="#homeFlower" x="14" y="409"/><use href="#homeFlower" x="15" y="485"/><use href="#homeFlower" x="27" y="794"/><use href="#homeFlower" x="68" y="829"/>
    <use href="#homeGrass" x="12" y="664"/><use href="#homeGrass" x="47" y="729"/><use href="#homeGrass" x="103" y="797"/>
    </g>`,
        )
        .join('')}
    <path d="M105 36q6 -7 13 1q6 -10 15 -5 M97 45q4 -4 9 1q4 -7 10 -4" stroke="#419bc7" stroke-width="2.5" fill="none" stroke-linecap="round"/>
    </svg>`;
}

export function initHome() {
    const menu = $('mainMenu');
    const icon = (raw) =>
        `<svg viewBox="0 0 32 32" aria-hidden="true" stroke="#442f43" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.5">${raw}</svg>`;
    menu.querySelector('.menu-stage').insertAdjacentHTML('afterbegin', valley());
    menu.querySelector('h1').innerHTML = titleMark();
    renderHomeLanguage();
    $('menuStart').insertAdjacentHTML(
        'afterbegin',
        icon('<path d="M8 6Q8 2 12 5L27 14Q30 16 27 18L12 27Q8 30 8 26Z" fill="#fff"/>'),
    );
    $('menuTutorial').insertAdjacentHTML(
        'afterbegin',
        icon(
            '<path d="M2 6Q8 4 16 9Q24 4 30 6V26Q23 24 16 28Q9 24 2 26Z" fill="#fffbe5"/><path d="M16 9V27 M7 12L11 13 M7 17L11 18 M21 13L25 12M21 18L25 17"/>',
        ),
    );
    $('pwaInstall').insertAdjacentHTML(
        'afterbegin',
        icon(
            '<path d="M3 21V27H29V21 M16 4V21 L9 14 M16 21L23 14" stroke-width="3.5" fill="none"/>',
        ),
    );
    $('menuSettings').innerHTML = icon(
        '<path d="M13 2H19L20 6L23 7L27 6L30 11L27 15V17L30 21L27 26L23 25L20 26L19 30H13L12 26L9 25L5 26L2 21L5 17V15L2 11L5 6L9 7L12 6Z" fill="#85bcea"/><circle cx="16" cy="16" r="5" fill="#fff"/>',
    );
}

export function renderHomeLanguage() {
    const menu = $('mainMenu');
    menu.querySelector('h1').setAttribute('aria-label', M.gameTitle());
    menu.querySelector('.menu-brand p').textContent = titleMotto();
    $('menuSettings').setAttribute('aria-label', M.settings());
}

export function showCast(portraits) {
    const menu = $('mainMenu');
    if (menu.querySelector('.m-cast')) return;
    const cast = [0, 1]
        .map(
            (side) =>
                `<span class="cast-piece"><img src="${portraits['k' + side]}" alt="" draggable="false"></span>`,
        )
        .join('');
    menu.querySelector('.menu-stage').insertAdjacentHTML(
        'beforeend',
        `<div aria-hidden="true" class="m-cast">${cast}</div>`,
    );
}
