import { TYPES, diagonals, legal, occ } from './game.js';
import { LOCALE } from './i18n.js';
import { $ } from './view-state.js';

// Examples are positions, not a second movement implementation.
// All destination markers come from the same legal() used by combat.
const EXAMPLES = [
    { type: 'p', x: 4, y: 5, bounds: [3, 4, 5, 6] },
    { type: 'h', x: 4, y: 4, bounds: [2, 2, 6, 6] },
    { type: 'e', x: 4, y: 4, bounds: [1, 1, 7, 7] },
    { type: 'r', x: 4, y: 4, bounds: [1, 1, 7, 7] },
    {
        type: 'c',
        x: 4,
        y: 6,
        bounds: [2, 2, 6, 6],
        screen: [4, 5],
        target: [4, 2],
    },
    { type: 'g', x: 4, y: 8, bounds: [3, 7, 5, 9], shared: 'k' },
];

function piece(t, s, x, y) {
    return { t, s, x, y, hp: 1, dead: false };
}

function diagram(example) {
    const { type, x, y, bounds, screen, target } = example;
    const [left, top, right, bottom] = bounds;
    const step = 64 / Math.max(right - left, bottom - top);
    const px = (v) => 10 + (v - left) * step;
    const py = (v) => 10 + (v - top) * step;
    const inBounds = (v) => v.x >= left && v.x <= right && v.y >= top && v.y <= bottom;
    const u = piece(type, 0, x, y);
    const units = [u];
    if (screen) units.push(piece('p', 0, ...screen));
    if (target) units.push(piece('p', 1, ...target));
    const moves = legal(u, occ(units)).filter(inBounds);
    const line = (a, b, c, d) => {
        return `<line x1="${px(a)}" y1="${py(b)}" x2="${px(c)}" y2="${py(d)}"/>`;
    };
    const grid = [];
    for (let i = left; i <= right; i++) grid.push(line(i, top, i, bottom));
    for (let i = top; i <= bottom; i++) grid.push(line(left, i, right, i));
    if (example.shared) {
        for (const path of diagonals) {
            if (path.every(([a, b]) => inBounds({ x: a, y: b }))) {
                grid.push(line(...path[0], ...path[2]));
            }
        }
    }

    // One representative leg makes horse/elephant paths and blocking readable.
    const route = moves.find((v) => v.x > x && v.y < y);
    let path = '';
    if ((type === 'h' || type === 'e') && route) {
        const dx = route.x - x,
            dy = route.y - y;
        const a = x + (Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0),
            b = y + (Math.abs(dy) > Math.abs(dx) ? Math.sign(dy) : 0);
        path = `<path class="guide-path" d="M${px(x)} ${py(y)} L${px(a)} ${py(b)} L${px(route.x)} ${py(route.y)}"/>`;
    }
    if (screen && target) {
        path = `<path class="guide-path" d="M${px(x)} ${py(y)} L${px(target[0])} ${py(target[1])}"/>`;
    }

    const dots = moves
        .map(
            (v) =>
                `<circle data-move="" class="${v.v ? 'guide-attack' : 'guide-destination'}" cx="${px(v.x)}" cy="${py(v.y)}" r="3.6"/>`,
        )
        .join('');
    const hurdle = screen
        ? `<rect class="guide-screen" x="${px(screen[0]) - 4.5}" y="${py(screen[1]) - 4.5}" width="9" height="9" rx="1.5"/>`
        : '';
    return `<svg class="movement-diagram" viewBox="0 0 84 84" aria-hidden="true"><rect width="84" height="84" rx="8" class="guide-background"/><g class="guide-grid">${grid.join('')}</g>${path}${dots}${hurdle}<circle class="guide-origin" cx="${px(x)}" cy="${py(y)}" r="7"/><text class="guide-letter" x="${px(x)}" y="${py(y)}">${TYPES[type].glyph}</text></svg>`;
}

export function movementDiagram(type) {
    const example = EXAMPLES.find((entry) => entry.type === type || entry.shared === type);
    return diagram({ ...example, type });
}

function card(example, glyph) {
    const { type, shared } = example;
    const info = TYPES[type];
    const name = shared
        ? `${LOCALE.text(info.name)} · ${LOCALE.text(TYPES[shared].name)}`
        : LOCALE.text(info.name);
    const icons = glyph(type) + (shared ? glyph(shared) : '');
    return `<article class="movement-card" data-type="${type}"><header class="movement-heading">${icons}<strong>${name}</strong></header>${diagram(example)}<p>${LOCALE.text(info.movement)}</p></article>`;
}

export function renderMovementGuide(glyph) {
    $('movementCards').innerHTML = EXAMPLES.map((example) => card(example, glyph)).join('');
}
