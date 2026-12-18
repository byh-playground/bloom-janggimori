import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    motto: { ko: '한 수로 뒤집는 승부', en: 'One move turns the tide' },
});

export const titleMotto = () => M.motto();

export function titleMark() {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 366 151" aria-hidden="true">
    <defs>
        <linearGradient id="logoGold" x1="0" y1="0" x2="0" y2="80" gradientUnits="userSpaceOnUse"><stop stop-color="#fffbc1"/><stop offset=".5" stop-color="#ffe766"/><stop offset=".56" stop-color="#ffc036"/><stop offset="1" stop-color="#ffac1b"/></linearGradient>
        <linearGradient id="logoWhite" x1="0" y1="0" x2="0" y2="80" gradientUnits="userSpaceOnUse"><stop stop-color="white"/><stop offset=".55" stop-color="#fff9e6"/><stop offset="1" stop-color="#ffdb99"/></linearGradient>
        <path id="logoJanggi" d="M4 4H40 M22 5Q22 20 3 29 M22 13Q27 23 39 28 M61 2V34 M62 16H73 M55 61A22 14 0 1 1 11 61A22 14 0 1 1 55 61 M95 7H128Q129 47 94 67 M153 2V73"/>
        <path id="logoMori" d="M181 5H230V40H181Z M205 43V68 M172 68H239 M259 5H295V36H259V68H299 M319 2V74"/>
        <path id="logoSpark" d="M0 -13Q1 -2 10 0Q1 2 0 13Q-2 2 -10 0Q-2 -2 0 -13" fill="#fff59e" stroke="#763c38" stroke-width="2.4"/>
    </defs>
    <g stroke="#472b40" stroke-width="4" fill="#ef5a4c" stroke-linejoin="round">
      <path d="M85 119L48 114L55 128L44 141L90 145L108 133 M282 119L318 114L311 128L322 141L277 145L258 133"/>
      <path d="M74 133L90 145V132M292 133L277 145V132" fill="#b93a48"/>
      <path d="M74 111Q183 103 292 111V136Q183 144 74 136Z"/>
      <path d="M79 115Q183 107 287 115" stroke="#ff9d7c" stroke-width="2.8" fill="none"/>
    </g>
    <g transform="translate(20 17) rotate(-2 160 38)" fill="none" stroke-linecap="round" stroke-linejoin="round">
    ${[
        ['#fffbee', 30, 5],
        ['#442b43', 25, 5],
        ['#442b43', 25, 0],
        ['#c76320', 16, 3],
        ['url(#logoGold)', 16, 0],
    ]
        .map(
            ([color, size, offset]) =>
                `<g transform="translate(0 ${offset})" stroke="${color}" stroke-width="${size}"><use href="#logoJanggi"/><use href="#logoMori" stroke="${color === 'url(#logoGold)' ? 'url(#logoWhite)' : color}"/></g>`,
        )
        .join('')}
    <path d="M2 1H13 M57 1V6 M97 3H113 M149 0V12 M182 1H201 M257 1H269 M315 0V10" stroke="#fff" stroke-width="4" opacity=".8"/>
    </g>
    <use href="#logoSpark" x="17" y="117"/><use href="#logoSpark" x="350" y="111"/>
    </svg>`;
}
