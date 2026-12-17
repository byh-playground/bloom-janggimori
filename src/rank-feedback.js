import { S, localSide, TYPES, unitAugments } from './game.js';
import { $, viewState } from './view-state.js';
import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    title: {
        ko: ({ stars, name, star }) => `${stars} ${name} ${star}성 완성!`,
        en: ({ stars, name, star }) => `${stars} ${star}-Star ${name} Complete!`,
    },
    restored: { ko: ' · 체력 완전 회복', en: ' · HP Fully Restored' },
    upgraded: { ko: ' 강화', en: ' Upgraded' },
    activated: { ko: ' 활성화', en: ' Activated' },
});
const t = (v) => (typeof v === 'string' ? v : LOCALE.text(v));

const durationMs = 700;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let pending, crest;

export function clearRank() {
    pending = crest = null;
}

// The old bench is still present when the model commits the merge. The purchased
// copy can be consumed immediately, before its first visible frame in an empty slot.
function benchPoint(id) {
    const bench = $('bench');
    const slot =
        bench.querySelector('[data-u="' + id + '"]') ??
        bench.querySelector('.slot:not(.occupied)') ??
        bench;
    const rect = slot.getBoundingClientRect();
    return { left: rect.left + rect.width / 2, top: rect.top + rect.height / 2 };
}
export function collectRank(event) {
    const materials = event.materials.map((piece) =>
        piece.x == null ? benchPoint(piece.id) : piece,
    );
    // An automatic 2→3 chain has one final destination and a single announcement.
    pending = {
        ...event,
        materials: [...(pending?.materials ?? []), ...materials],
        restored: event.restored || !!pending?.restored,
    };
}

export function crestSpread(id, wallMs) {
    if (id !== crest?.id || reduced.matches) return 1;
    const t = Math.min(1, Math.max(0, (wallMs - crest.startMs) / durationMs));
    if (t >= 1) crest = null;
    const f = Math.max(0, (t - 0.24) / 0.76);
    return 0.15 + 0.85 * (1 + 2.7 * (f - 1) ** 3 + 1.7 * (f - 1) ** 2);
}

function point(piece, project) {
    if (piece.x != null) return project(piece);
    const rect = piece.left == null ? benchPoint(piece.id) : piece;
    return { x: rect.left, y: rect.top };
}

export function renderRank(project, appendFx) {
    if (!pending) return;
    const rank = pending;
    pending = null;
    if (S.phase !== 'shop') return;
    const elite = rank.star === 3;
    const name = t(TYPES[rank.t].name);
    const upgrades = unitAugments({ s: localSide, t: rank.t }).map((a) => t(a.name));
    const title = M.title({ stars: '★'.repeat(rank.star), name, star: rank.star });
    const headline = title + (rank.restored ? M.restored() : '');
    const message = upgrades.length
        ? headline + '\n' + upgrades.join(' · ') + (elite ? M.upgraded() : M.activated())
        : headline;
    if (!reduced.matches) {
        if (elite) crest = { id: rank.id, startMs: viewState.frameTimeMs };
        const target = point(rank, project);
        const root = document.createElement('div');
        root.className = 'rank-effect' + (elite ? ' rank-elite' : '');
        root.style.left = target.x + 'px';
        root.style.top = target.y + 'px';
        root.style.setProperty('--rank-time', durationMs + 'ms');
        const add = (kind, x, y) => {
            const part = document.createElement('i');
            part.className = kind;
            part.style.setProperty('--dx', x + 'px');
            part.style.setProperty('--dy', y + 'px');
            root.append(part);
        };
        for (const piece of rank.materials) {
            const from = point(piece, project);
            add('rank-light', from.x - target.x, from.y - target.y);
        }
        add('rank-wave', 0, 0);
        const rays = elite ? 12 : 6;
        for (let i = 0; i < rays; i++) {
            const angle = (i / rays) * 2 * Math.PI;
            const radius = (elite ? 58 : 35) * (i % 2 ? 0.72 : 1);
            add('rank-spark', radius * Math.cos(angle), radius * Math.sin(angle));
        }
        for (let i = 0; i < rank.star; i++) add('rank-star', (i - (rank.star - 1) / 2) * 15, -30);
        appendFx(root);
        const animation = root.animate([{ opacity: 1, offset: 0.86 }, { opacity: 0 }], durationMs);
        animation.finished.then(
            () => root.remove(),
            () => root.remove(),
        );
    }
    return { message, restored: rank.restored, rank };
}
