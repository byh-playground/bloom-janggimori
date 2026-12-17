import { collectRank, renderRank, clearRank } from './rank-feedback.js';
import { S, localSide, observePresentation } from './game.js';
import { $ } from './view-state.js';
import { viewProj, CW, CH } from './board-art.js';
import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    recovery: {
        ko: '긴급 구조 · 체력 1로 대기석 복귀',
        en: 'Emergency Rescue · Back to Bench at 1 HP',
    },
    sourceBoss: { ko: '보스', en: 'Boss' },
    sourceIncome: { ko: '수입', en: 'Income' },
    sourceSell: { ko: '판매', en: 'Sell' },
    sourceGain: { ko: '획득', en: 'Gained' },
    rerollGrant: { ko: '합성 보급 · 무료 리롤 1회 획득', en: 'Merge Supply · 1 Free Reroll' },
    goldStatus: {
        ko: ({ total, gold }) => `${total}골드를 얻었어요. 현재 ${gold}골드가 있어요.`,
        en: ({ total, gold }) => `Gained ${total} gold. You now have ${gold} gold.`,
    },
});

let pendingReroll = null;
let pendingRecovery = null;
// Consume only the local grant signal, after the new board and bench have been laid out.
observePresentation((event) => {
    if (event.kind === 'merge' && event.side === localSide) {
        if (event.grantsReroll) pendingReroll = event;
        collectRank(event);
    }
    if (event.kind === 'effect' && event.effect.kind === 'rescue' && event.effect.s === localSide)
        pendingRecovery = M.recovery();
});
let seen = 0;
let walletPulse = null;
let rewardPulse = null;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const center = (rect) => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
const limit = (value, min, max) => Math.max(min, Math.min(max, value));

export function resetGoldFeedback() {
    clearRank();
    pendingRecovery = null;
    pendingReroll = null;
    seen = S.goldReceipts[localSide].at(-1)?.seq ?? 0;
    walletPulse?.cancel();
    rewardPulse?.cancel();
    $('goldFxLayer').replaceChildren();
    $('goldStatus').textContent = '';
}
function animate(node, keyframes, options) {
    const animation = node.animate(keyframes, options);
    animation.finished.then(
        () => node.remove(),
        () => node.remove(),
    );
}
function appendFx(node) {
    const layer = $('goldFxLayer');
    while (layer.childElementCount >= 72) {
        const first = layer.firstElementChild;
        first.getAnimations().forEach((animation) => animation.cancel());
        first.remove();
    }
    layer.append(node);
}
function receiptOrigin(receipt, destination) {
    if (receipt.x == null) {
        if (receipt.source === 'income') {
            const camera = $('arenaCamera').getBoundingClientRect();
            return { x: camera.left + camera.width * 0.5, y: camera.top + camera.height * 0.45 };
        }
        return { x: destination.x, y: destination.y - 28 };
    }
    const board = $('board').getBoundingClientRect();
    const p = viewProj(receipt.x, receipt.y);
    return {
        x: limit(board.left + (p.x / CW) * board.width, 10, innerWidth - 10),
        y: limit(board.top + ((p.y - 25) / CH) * board.height, 10, innerHeight - 10),
    };
}
function flyCoins(receipt, origin, destination) {
    if (reducedMotion()) return;
    const count = Math.min(10, 3 + receipt.amount);
    const dx = destination.x - origin.x;
    const dy = destination.y - origin.y;
    for (let i = 0; i < count; i++) {
        const coin = document.createElement('span');
        coin.className = 'gold-flight-coin';
        coin.dataset.source = receipt.source;
        coin.style.left = origin.x + 'px';
        coin.style.top = origin.y + 'px';
        appendFx(coin);
        const angle = (i / count) * Math.PI * 2;
        const spread = 16 + (i % 3) * 5;
        const sx = Math.cos(angle) * spread;
        const sy = Math.sin(angle) * spread - 18;
        const transform = (x, y, scale, spin = 1) =>
            `translate(${x}px, ${y}px) scale(${scale * spin}, ${scale})`;
        animate(
            coin,
            [
                { transform: transform(0, 0, 0.55), opacity: 0, offset: 0 },
                { transform: transform(sx, sy, 1, 0.65), opacity: 1, offset: 0.24 },
                {
                    transform: transform(dx * 0.55 + sx * 0.6, dy * 0.55 - 30, 0.95),
                    opacity: 1,
                    offset: 0.63,
                },
                { transform: transform(dx, dy, 0.38, 0.75), opacity: 0, offset: 1 },
            ],
            {
                duration: 610 + i * 35,
                delay: i * 17,
                easing: 'cubic-bezier(.32,.06,.32,1)',
                fill: 'both',
            },
        );
    }
}
function gainChip(receipt, destination) {
    const chip = document.createElement('span');
    chip.className = 'gold-gain-chip';
    chip.dataset.source = receipt.source;
    const source = {
        raid: M.sourceBoss(),
        income: M.sourceIncome(),
        sell: M.sourceSell(),
        combined: M.sourceGain(),
    }[receipt.source];
    chip.textContent = `${source} +${receipt.amount}G`;
    const direction = destination.y < 65 ? 1 : -1;
    chip.style.left = limit(destination.x, 56, innerWidth - 56) + 'px';
    chip.style.top = limit(destination.y + direction * 20, 14, innerHeight - 26) + 'px';
    appendFx(chip);
    const movement = reducedMotion() ? 0 : direction * 12;
    animate(
        chip,
        [
            { transform: 'translate(-50%, 0) scale(.75)', opacity: 0, offset: 0 },
            { transform: 'translate(-50%, 0) scale(1.08)', opacity: 1, offset: 0.17 },
            { transform: 'translate(-50%, 0) scale(1)', opacity: 1, offset: 0.68 },
            { transform: `translate(-50%, ${movement}px) scale(.98)`, opacity: 0, offset: 1 },
        ],
        { duration: 1150, easing: 'ease-out', fill: 'both' },
    );
}
function pulse(target, delay = 0) {
    return target.animate(
        [
            { transform: 'scale(1)', filter: 'brightness(1)' },
            {
                transform: reducedMotion() ? 'scale(1)' : 'scale(1.2)',
                filter: 'brightness(1.65)',
                offset: 0.3,
            },
            { transform: 'scale(1)', filter: 'brightness(1)' },
        ],
        { duration: 480, delay, easing: 'ease-out' },
    );
}
function showNotice(message, source, top) {
    if (S.phase === 'end') return;
    $('goldFxLayer')
        .querySelector('[data-source="' + source + '"]')
        ?.remove();
    const camera = $('arenaCamera').getBoundingClientRect();
    const chip = document.createElement('span');
    chip.className = 'gold-gain-chip';
    chip.dataset.source = source;
    if (source === 'recovery') chip.classList.add('recovery-chip');
    chip.textContent = message;
    chip.style.left = center(camera).x + 'px';
    chip.style.top = camera.top + top + 'px';
    chip.style.transform = 'translateX(-50%)';
    $('goldStatus').textContent = message;
    appendFx(chip);
    animate(chip, [{ opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 1600 });
}
function renderRerollGrant(noticeOffset) {
    const grant = pendingReroll;
    pendingReroll = null;
    if (S.phase !== 'shop' || !S.augmentUses[localSide].freeReroll) {
        for (const fx of $('goldFxLayer').querySelectorAll('[data-source="reroll"]'))
            fx.getAnimations().forEach((animation) => animation.cancel());
        return;
    }
    if (!grant) return;
    showNotice(M.rerollGrant(), 'reroll', noticeOffset);
    if (reducedMotion()) return;
    const benchUnit = $('bench').querySelector('[data-u="' + grant.id + '"]');
    const destination = center($('reroll').getBoundingClientRect());
    const origin =
        grant.x == null
            ? center((benchUnit ?? $('bench')).getBoundingClientRect())
            : receiptOrigin(grant, destination);
    const light = document.createElement('span');
    light.dataset.source = 'reroll';
    light.className = 'reroll-spark';
    light.style.left = origin.x + 'px';
    light.style.top = origin.y + 'px';
    appendFx(light);
    const dx = destination.x - origin.x;
    const dy = destination.y - origin.y;
    animate(
        light,
        [
            { transform: 'scale(.4)', opacity: 0 },
            { transform: 'scale(1.2)', opacity: 1, offset: 0.2 },
            {
                transform: `translate(${dx * 0.55}px, ${dy * 0.55 - 36}px)`,
                opacity: 1,
                offset: 0.6,
            },
            { transform: `translate(${dx}px, ${dy}px) scale(.5)`, opacity: 0 },
        ],
        { duration: 700, easing: 'ease-in-out' },
    );
}

export function renderGoldFeedback() {
    if (document.body.classList.contains('showcase-mode')) return;
    const rank = renderRank(receiptOrigin, appendFx);
    if (rank) {
        if (pendingReroll) pendingReroll = rank.rank;
        $('goldFxLayer').querySelector('[data-source="rank"]')?.remove();
        $('goldFxLayer').querySelector('[data-source="recovery"]')?.remove();
        showNotice(rank.message, rank.restored ? 'recovery' : 'rank', 12);
        const reroll = $('goldFxLayer').querySelector('.gold-gain-chip[data-source="reroll"]');
        if (reroll) reroll.style.top = $('arenaCamera').getBoundingClientRect().top + 58 + 'px';
    }
    if (pendingReroll || $('goldFxLayer').childElementCount) renderRerollGrant(rank ? 58 : 12);
    if (pendingRecovery) {
        showNotice(pendingRecovery, 'recovery', 12);
        pendingRecovery = null;
    }
    const receipts = S.goldReceipts[localSide].filter((r) => r.seq > seen);
    if (!receipts.length) return;
    // Never replay old grants on repeated render or a reconnect snapshot.
    seen = receipts.at(-1).seq;
    const target = S.phase === 'shop' ? $('gold') : $('battleGold');
    const destination = center(target.getBoundingClientRect());
    for (const receipt of receipts) {
        flyCoins(receipt, receiptOrigin(receipt, destination), destination);
    }
    // A final hit and round income can share a frame. Preserve both actual grants
    // and show their combined total once instead of overlapping reward labels.
    const total = receipts.reduce((sum, receipt) => sum + receipt.amount, 0);
    const latest = receipts.at(-1);
    if (receipts.length > 1) {
        const combined = { ...latest, source: 'combined', amount: total };
        gainChip(combined, destination);
    } else gainChip(latest, destination);
    $('goldStatus').textContent = M.goldStatus({ total, gold: S.gold[localSide] });
    walletPulse?.cancel();
    walletPulse = pulse(target, reducedMotion() ? 0 : 220);
    if (receipts.some((r) => r.source === 'raid') && S.raid) {
        rewardPulse?.cancel();
        rewardPulse = pulse($('enemyTeam'));
    }
}
