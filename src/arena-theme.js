import { $ } from './view-state.js';
export function initArenaTheme(portraits) {
    const root = $('gameScreen');
    const icon = (content, fill = '#fff') =>
        'url("data:image/svg+xml,' +
        encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" stroke="#442f43" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="' +
                fill +
                '">' +
                content +
                '</svg>',
        ) +
        '")';
    const icons = {
        coin: icon(
            '<circle cx="16" cy="16" r="14" fill="#ffbe2d"/><circle cx="16" cy="16" r="10" stroke="#ffeb82" stroke-width="2" fill="none"/><path d="M16 7L19 13L25 16L19 19L16 25L13 19L7 16L13 13Z" stroke="#df8a19" stroke-width="1"/>',
            '#fff499',
        ),
        lock: icon(
            '<path d="M10 14V9a6 6 0 0 1 12 0v5" fill="none" stroke-width="5"/><rect x="5" y="13" width="22" height="16" rx="5"/><path d="M16 19v4"/>',
        ),
        unlock: icon(
            '<path d="M11 14V9a6 6 0 0 1 12 0" fill="none" stroke-width="5"/><rect x="5" y="13" width="22" height="16" rx="5"/><path d="M16 19v4"/>',
        ),
        roll: icon(
            '<path d="M6 11Q13 -2 25 7L29 4L29 15L18 14L21 11Q15 6 10 14Z M26 21Q19 34 7 25L3 28L3 17L14 18L11 21Q17 26 22 18Z"/>',
        ),
        play: icon('<path d="M8 7Q8 3 12 5L27 14Q30 16 27 18L12 27Q8 29 8 25Z"/>'),
        menu: icon('<path d="M6 7H26M6 16H26M6 25H26" stroke-width="4"/>'),
    };
    for (const [k, v] of Object.entries(icons)) root.style.setProperty('--arena-' + k, v);
    for (const [side, team] of [...root.querySelectorAll('.team')].entries()) {
        const avatar = document.createElement('span');
        avatar.className = 'king-avatar';
        avatar.setAttribute('aria-hidden', 'true');
        const portrait = document.createElement('img');
        portrait.src = portraits['k' + side];
        portrait.alt = '';
        portrait.draggable = false;
        avatar.append(portrait);
        team.append(avatar);
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 540" preserveAspectRatio="none">
 <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#70cdff"/><stop offset=".4" stop-color="#defcff"/><stop offset="1" stop-color="#70cb8e"/></linearGradient>
 <g id="cloud"><path fill="#dcf3ff" d="M1 22Q0 8 22 9Q32 -6 51 6Q79 0 82 22Q92 18 98 27Q119 25 119 36H0Z"/><path fill="white" d="M0 16Q0 2 22 3Q32 -12 51 0Q79 -6 82 16Q92 12 98 21Q119 19 119 30H0Z"/></g>
 <g id="bush"><path d="M-4 40 Q-25 20 -8 12Q-4 -8 11 2Q25 -3 25 15Q39 19 27 41Z" fill="#48bc76"/><path d="M-4 31 Q-24 20 -8 12Q-4 -8 11 2Q25 -3 25 15Q39 19 25 32Q13 20 -4 31Z" fill="#8ad960"/>
 <path d="M2 5q9 1 5 7q-6 0 -5 -7M17 11q8 -2 4 6q-7 3 -4 -6" fill="#d5f57e"/></g>
 <g id="flower"><path d="M-3 -3C-4 -10 4 -10 3 -3C10 -4 10 4 3 3C4 10 -4 10 -3 3C-10 4 -10 -4 -3 -3" fill="#fff"/><circle r="2.7" fill="#ffab37"/></g></defs>
 <path fill="url(#sky)" d="M0 0h390v540H0z"/><circle cx="333" cy="77" r="25" fill="#fff394"/>
 <use href="#cloud" x="-10" y="89"/><use href="#cloud" x="230" y="104"/><use href="#cloud" x="353" y="78"/>
 <path fill="#8adee2" d="M0 134Q42 88 90 132Q197 45 260 127Q313 76 361 132Q390 107 390 119V300H0Z"/>
 <path fill="#6ad4aa" d="M0 160Q42 95 99 143Q192 76 301 158Q356 109 390 150V470H0Z"/>
 <path fill="#72cf7d" d="M0 205Q190 95 390 169V540H0Z"/>
 ${Array.from({ length: 15 }, (_, i) => `<use href="#bush" x="${(i % 3) * 5 - 3}" y="${145 + i * 27}"/><use href="#bush" x="${383 + (i % 4) * 2}" y="${134 + i * 27}"/>`).join('')}
 <use href="#flower" x="13" y="189"/><use href="#flower" x="377" y="246"/><use href="#flower" x="11" y="331"/><use href="#flower" x="382" y="389"/>
 <path d="M140 95q3 -5 8 0q3 -6 9 -2m-28 6q3 -3 5 0q3 -4 6 -1" fill="none" stroke="#428ec3" stroke-linecap="round" stroke-width="2"/>
 </svg>`;
    root.style.background =
        'url("data:image/svg+xml,' +
        encodeURIComponent(svg) +
        '") center top/100% 74% no-repeat,#81db89';
}
