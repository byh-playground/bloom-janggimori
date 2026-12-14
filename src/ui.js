import {
    S,
    W,
    H,
    ROUND_MS,
    BENCH,
    TYPES,
    clamp,
    stat,
    selection,
    mergePending,
    msg,
    consumeDirty,
    invalidate,
    select,
    toggleLock,
    reset,
    startBattle,
    beginDeployment,
    visibleBoard,
    visibleOcc,
    isVisible,
    ownUnits,
    get,
    king,
    occ,
    at,
    unit,
    legal,
    canPlace,
    place,
    buy,
    sell,
    chooseMerge,
    resolveMerges,
    reroll,
    groups,
    income,
    price,
    say,
    aiShop,
    formatCooldown,
    actionCooldownMs,
} from './game.js';
import {
    cdState,
    actionLabel,
    step,
    decide,
    planActions,
    threats,
    guardsAt,
    protectedAllies,
    beginAttack,
    impact,
    chooseMove,
    canStart,
    move,
} from './combat.js';
import {
    cv,
    CW,
    CH,
    proj,
    visual,
    ART_SCALE,
    ART_RIGS,
    ART_PARTS,
    ART_PALETTES,
    ART_NAMES,
    ART_ICONS,
    SYMBOL_ICONS,
    artSVG,
    artPartSVG,
    artPose,
    skinMode,
    setSkin,
    previewFor,
    clearPreview,
    renderStats,
} from './render.js';
import { $, viewState, deploymentDurationMs } from './view-state.js';
import { renderTutorial, initTutorial } from './tutorial.js';
import { renderMovementGuide } from './movement-guide.js';
let resetClock;
function resetGame(seed = Date.now() >>> 0) {
    reset(seed);
    viewState.speed = 1;
    viewState.offsetMs = 0;
    viewState.deployment = null;
    viewState.hover = null;
    clearPreview();
    resetClock();
    renderUI();
}
export function startRound() {
    if (!beginDeployment()) return;
    viewState.offsetMs = 0;
    viewState.hover = null;
    viewState.deployment = { startedMs: performance.now(), elapsedMs: 0 };
    clearPreview();
    resetClock();
    renderUI();
}
export function updateDeployment(nowMs) {
    const deployment = viewState.deployment;
    if (S.phase !== 'deploy' || !deployment) return;
    deployment.elapsedMs = Math.min(deploymentDurationMs, nowMs - deployment.startedMs);
    if (deployment.elapsedMs < deploymentDurationMs) return;
    viewState.deployment = null;
    startBattle();
    resetClock();
}
function pointAt(e) {
    const r = cv.getBoundingClientRect(),
        x = ((e.clientX - r.left) / r.width) * CW,
        y = ((e.clientY - r.top) / r.height) * CH;
    let best = null,
        bd = Infinity;
    for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
            let p = proj(i, j),
                d = Math.hypot((p.x - x) / 1.0, (p.y - 7 - y) / 0.9);
            if (d < bd) {
                bd = d;
                best = { x: i, y: j };
            }
        }
    return bd < 34 ? best : null;
}
cv.addEventListener('pointermove', (e) => {
    viewState.hover = pointAt(e);
});
cv.addEventListener('pointerleave', () => (viewState.hover = null));
cv.addEventListener('pointerdown', (e) => {
    if (S.phase === 'deploy') return;
    const q = pointAt(e),
        u = get(selection);
    const b = visibleOcc();
    let target = q ? at(b, q.x, q.y) : null;
    if (
        skinMode === 'cute' &&
        !(S.phase === 'shop' && u?.s === 0 && u.x === null && !mergePending)
    ) {
        const r = cv.getBoundingClientRect(),
            mx = ((e.clientX - r.left) / r.width) * CW,
            my = ((e.clientY - r.top) / r.height) * CH,
            time = S.phase === 'battle' ? S.timeMs + viewState.offsetMs : S.timeMs;
        const pick = visibleBoard()
            .map((v) => ({ v, p: visual(v, time) }))
            .sort((a, b) => b.p.y - a.p.y);
        for (const { v, p } of pick) {
            const c = proj(p.x, p.y),
                scale = (0.9 + clamp(p.y / 9, 0, 1) * 0.22) * ART_SCALE[v.star];
            if (
                Math.abs(mx - c.x) < 23 * scale &&
                my > c.y - 42 * scale - p.z &&
                my < c.y + 3 * scale
            ) {
                target = v;
                break;
            }
        }
    }
    if (!q && !target) return;
    if (S.phase === 'shop' && mergePending) {
        if (target) chooseMerge(target.id);
        return;
    }
    if (S.phase === 'shop' && u?.s === 0 && u.x === null && !target && q) {
        if (place(u, q.x, q.y)) {
            say(`${TYPES[u.t].name} 배치 완료 · 게이지가 찰 때까지 행동 불가`);
            select(u.id);
        } else
            say(
                u.t === 'g'
                    ? '사는 아군 궁성의 빈자리에만 배치할 수 있습니다.'
                    : '아군 진영의 빈자리에 배치하세요.',
            );
    } else if (target) {
        select(selection === target.id ? null : target.id);
    } else select(null);
    invalidate();
});
function cdText(u) {
    const v = cdState(u);
    if (u.x === null) return '배치 후 충전';
    return v.available
        ? '준비 완료'
        : u.act && v.ready
          ? '행동 중'
          : `${(Math.ceil(v.remainingMs / 100 - 1e-8) / 10).toFixed(1)}초`;
}
function renderCooldownHUD(u) {
    const hud = $('cdHud'),
        chip = $('hud-action'),
        label = $('hud-action-label'),
        value = $('hud-action-value'),
        bar = $('hud-action-fill');
    hud.dataset.active = String(!!u);
    $('cdUnit').textContent = u
        ? `${TYPES[u.t].name}${u.star > 1 ? ' ' + u.star + '★' : ''}`
        : '행동';
    chip.classList.toggle('is-ready', !!u && cdState(u).available);
    chip.classList.toggle('is-active', !!u?.act);
    label.textContent = u
        ? `${u.act ? actionLabel(u.act.kind) + ' 중' : '행동 게이지'} · ${formatCooldown(u)}`
        : '행동 게이지';
    value.textContent = u ? cdText(u) : '가득 차면 공격·이동·반격';
    bar.style.width = (u ? 100 * cdState(u).progress : 100) + '%';
    chip.title = u
        ? `${value.textContent} · 공격·이동 공용 / ${formatCooldown(u)}`
        : '공격 또는 이동 중 한 수 · 기물별 행동 쿨타임';
    chip.setAttribute('aria-label', chip.title);
    const movement = $('selectedMove');
    movement.hidden = !u || S.phase !== 'shop';
    const description = movement.hidden ? '' : `${TYPES[u.t].name} · ${TYPES[u.t].movement}`;
    if (movement.textContent !== description) movement.textContent = description;
}
function glyph(u, enemy = false) {
    const t = u.t || u,
        s = enemy || u.s === 1 ? 1 : 0;
    if (skinMode === 'classic')
        return `<span class="token${s ? ' enemy' : ''}">${TYPES[t].glyph}</span>`;
    const src = (skinMode === 'symbol' ? SYMBOL_ICONS : ART_ICONS)[t + s];
    return `<span class="art-token${skinMode === 'symbol' ? ' symbol' : ''}" style="--unit-scale:${skinMode === 'cute' ? ART_SCALE[u.star || 1] : 1}" aria-hidden="true"><img draggable="false" alt="" src="${src}"></span>`;
}
function renderUI() {
    consumeDirty();
    $('endOverlay').classList.toggle('show', S.phase === 'end');
    if (S.phase === 'end') {
        $('resultTitle').textContent =
            S.winner === 0 ? '승리!' : S.winner === 1 ? '패배' : '무승부';
        $('resultText').textContent =
            `라운드 ${S.round} · 적 기물 ${S.stats[0].kills}개 처치 · 아군 ${S.stats[0].lost}개 손실`;
    }
    const shop = S.phase === 'shop';
    $('gold').textContent = `${S.gold[0]} G`;
    $('income').textContent = `+${income(0)} G`;
    $('roundLabel').textContent = `ROUND ${S.round}`;
    $('clock').textContent =
        S.phase === 'battle'
            ? (Math.max(0, ROUND_MS - S.elapsedMs) / 1000).toFixed(1) + '초'
            : S.phase === 'end'
              ? '종료'
              : S.phase === 'deploy'
                ? '등장'
                : '비밀 배치';
    $('timerBar').style.width =
        (S.phase === 'battle' ? 100 * (1 - S.elapsedMs / ROUND_MS) : S.phase === 'end' ? 0 : 100) +
        '%';
    for (let s = 0; s < 2; s++) {
        let k = king(s);
        $('hp' + s).textContent = `${k.hp}/${stat('k', 1, 'hp')}`;
        $('hpbar' + s).style.width = (100 * k.hp) / stat('k', 1, 'hp') + '%';
    }
    const pending = ownUnits(0).filter((u) => u.x === null);
    $('shopStatus').textContent = shop ? '구매 → 대기석 → 배치' : '전투 중';
    const shopSig = JSON.stringify([
        S.shops[0],
        S.gold[0],
        shop,
        !!mergePending,
        pending.length,
        groups(0).length,
        ownUnits(0)
            .filter((u) => u.star === 1)
            .map((u) => u.t)
            .join(''),
    ]);
    if ($('shop').dataset.sig !== shopSig) {
        $('shop').dataset.sig = shopSig;
        $('shop').innerHTML = S.shops[0]
            .map((t, i) =>
                t
                    ? `<button class="offer ${ownUnits(0).filter((u) => u.t === t && u.star === 1).length >= 2 ? 'ready' : ''}" data-cost="${TYPES[t].cost}" data-i="${i}" ${!shop || mergePending || S.gold[0] < TYPES[t].cost || (pending.length >= BENCH && ownUnits(0).filter((u) => u.t === t && u.star === 1).length < 2) ? 'disabled' : ''} title="${TYPES[t].name} / ${ART_NAMES[t]} · ${TYPES[t].role} · ${TYPES[t].movement} · 체력 ${TYPES[t].hp} · 공격력 ${TYPES[t].atk} · 행동 ${formatCooldown(t)}">${ownUnits(0).filter((u) => u.t === t && u.star === 1).length ? `<span class="owned">${ownUnits(0).filter((u) => u.t === t && u.star === 1).length >= 2 ? '합성' : '1/3'}</span>` : ''}${glyph(t)}<span class="offername">${TYPES[t].name} <span class="offer-cd">${formatCooldown(t)}</span></span><small>HP ${TYPES[t].hp} · ${TYPES[t].atk}</small><span class="coinlabel">${TYPES[t].cost} G</span></button>`
                    : `<button class="offer sold" disabled>판매됨</button>`,
            )
            .join('');
        for (const el of $('shop').querySelectorAll('[data-i]'))
            el.onclick = () => {
                buy(0, Number(el.dataset.i));
                renderUI();
            };
    }
    $('reroll').disabled = !shop || !!mergePending || S.gold[0] < 2;
    $('lock').disabled = !shop || !!mergePending;
    $('lock').classList.toggle('locked', S.lock[0]);
    $('lock').textContent = S.lock[0] ? '◆ 잠금 중' : '◇ 잠금';
    $('benchCount').textContent = `${pending.length} / ${BENCH}`;
    $('mergeMsg').classList.toggle('show', !!mergePending);
    $('mergeMsg').textContent = mergePending
        ? `${TYPES[mergePending.t].name} ${mergePending.star + 1}성 합성 · 남길 기물을 선택`
        : ' ';
    const n = Math.max(BENCH, pending.length),
        benchSig = JSON.stringify([
            pending.map((u) => [u.id, u.star]),
            selection,
            mergePending?.eligible,
            shop,
        ]);
    if ($('bench').dataset.sig !== benchSig) {
        $('bench').dataset.sig = benchSig;
        $('bench').innerHTML = Array.from({ length: n }, (_, i) => {
            const u = pending[i];
            return u
                ? `<button class="slot occupied ${selection === u.id ? 'selected' : ''} ${mergePending?.eligible.includes(u.id) ? 'mergeable' : ''}" data-u="${u.id}" aria-label="${TYPES[u.t].name} ${u.star}성 · 행동 ${formatCooldown(u)}">${glyph(u)}<span class="stars">${'★'.repeat(u.star)}</span></button>`
                : `<button disabled class="slot"><span class="slotnum">${i + 1}</span></button>`;
        }).join('');
        for (const el of $('bench').querySelectorAll('[data-u]'))
            el.onclick = () => {
                const id = Number(el.dataset.u);
                if (mergePending) {
                    chooseMerge(id);
                } else {
                    select(selection === id ? null : id);
                    if (shop && selection) say('선택한 기물을 아군 진영에 배치하세요.');
                }
                invalidate();
                renderUI();
            };
    }
    $('start').disabled = !shop || !!mergePending;
    $('start').textContent =
        S.phase === 'battle'
            ? '자동 전투 중…'
            : S.phase === 'end'
              ? '전투 종료'
              : S.phase === 'deploy'
                ? '병력 합류 중…'
                : `${S.round}라운드 · 10초 전투 시작`;
    $('speed').textContent = `${viewState.speed}×`;
    $('boardHint').textContent = msg || '장군을 지켜라';
    document.body.classList.toggle('battle-mode', S.phase !== 'shop');
    $('bench').inert = S.phase === 'deploy';
    $('speed').disabled = S.phase === 'deploy';
    $('helpBtn').disabled = S.phase === 'deploy';
    const candidate = get(selection);
    const picked = isVisible(candidate) ? candidate : null;
    renderTutorial();
    renderCooldownHUD(picked);
    const sellable = shop && !mergePending && picked?.s === 0 && picked.t !== 'k';
    $('quickSell').disabled = !sellable;
    $('quickSell').textContent = sellable ? `판매 ${price(picked)} G` : '판매';
    const u = picked || king(0);
    if (u) {
        let type = TYPES[u.t],
            canSell = shop && !mergePending && u.s === 0 && u.t !== 'k';
        const info = `${glyph(u, u.s === 1)}<div><strong>${type.name} · ${ART_NAMES[u.t]} ${'★'.repeat(u.star)} · ${u.s ? '한' : '초'}</strong><div class="details">${type.role} · ${type.movement}<br>체력 ${u.hp}/${stat(u.t, u.star, 'hp')} · 공격력 ${stat(u.t, u.star, 'atk')}</div><div class="cooldowns"><span class="cd"><b style="color:#f1b456">행동</b> ${cdText(u)} / ${formatCooldown(u)}</span></div></div>${canSell ? `<button class="sell" id="sellBtn">판매 · ${price(u)} G</button>` : ''}`;
        if ($('inspect').innerHTML !== info) {
            $('inspect').innerHTML = info;
            if ($('sellBtn'))
                $('sellBtn').onclick = () => {
                    sell();
                    renderUI();
                };
        }
    }
}
function toggleDetail(open) {
    $('detailPop').classList.toggle('show', open);
    $('infoBtn').setAttribute('aria-expanded', String(open));
}
$('infoBtn').onclick = () => toggleDetail(!$('detailPop').classList.contains('show'));
$('closeDetail').onclick = () => toggleDetail(false);
$('quickSell').onclick = () => {
    sell();
    renderUI();
};
// Pointer drag from bench to valid intersections, while preserving tap-to-place.
let drag = null,
    skipClickUntil = 0;
$('bench').addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-u]');
    if (!el || S.phase !== 'shop' || mergePending || e.button !== 0) return;
    const u = get(Number(el.dataset.u));
    if (!u || u.x !== null) return;
    drag = { id: u.id, pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
});
window.addEventListener(
    'pointermove',
    (e) => {
        if (!drag || drag.pointer !== e.pointerId) return;
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return;
        if (!drag.moved) {
            drag.moved = true;
            select(drag.id);
            const u = get(drag.id);
            if (!u) {
                drag = null;
                return;
            }
            $('dragGhost').innerHTML = glyph(u);
            $('dragGhost').classList.add('show');
            toggleDetail(false);
            invalidate();
            renderUI();
        }
        e.preventDefault();
        $('dragGhost').style.left = e.clientX + 'px';
        $('dragGhost').style.top = e.clientY + 'px';
        viewState.hover = pointAt(e);
    },
    { passive: false },
);
function stopDrag(e, cancel = false) {
    if (!drag || drag.pointer !== e.pointerId) return;
    const d = drag;
    drag = null;
    $('dragGhost').classList.remove('show');
    viewState.hover = null;
    if (!d.moved) return;
    skipClickUntil = performance.now() + 350;
    const u = get(d.id),
        r = cv.getBoundingClientRect();
    if (
        !cancel &&
        u &&
        e.clientX >= r.left &&
        e.clientX <= r.right &&
        e.clientY >= r.top &&
        e.clientY <= r.bottom
    ) {
        const q = pointAt(e);
        if (q && place(u, q.x, q.y)) {
            say(`${TYPES[u.t].name} 배치 완료 · 게이지가 찰 때까지 행동 불가`);
            select(u.id);
        } else say('아군 진영의 배치 가능한 빈자리를 선택하세요.');
    }
    invalidate();
    renderUI();
}
window.addEventListener('pointerup', (e) => stopDrag(e));
window.addEventListener('pointercancel', (e) => stopDrag(e, true));
$('bench').addEventListener(
    'click',
    (e) => {
        if (performance.now() < skipClickUntil) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    },
    true,
);
$('reroll').onclick = () => {
    if (reroll(0)) say('새 기물 5개가 등장했습니다.');
    renderUI();
};
$('lock').onclick = () => {
    if (S.phase === 'shop') {
        toggleLock(0);
        say(S.lock[0] ? '다음 라운드까지 현재 상점을 유지합니다.' : '상점 잠금 해제');
        renderUI();
    }
};
$('start').onclick = () => {
    toggleDetail(false);
    startRound();
    renderUI();
};
$('speed').onclick = () => {
    viewState.speed = viewState.speed === 1 ? 2 : viewState.speed === 2 ? 4 : 1;
    resetClock();
    invalidate();
    renderUI();
};
$('again').onclick = () => resetGame();
$('resetBtn').onclick = () => location.assign(location.pathname);
$('skinBtn').onclick = () => {
    setSkin({ cute: 'classic', classic: 'symbol', symbol: 'cute' }[skinMode]);
    renderUI();
};
function openHelp(firstRun = false) {
    if ($('help').open || S.phase === 'deploy') return;
    renderMovementGuide(glyph);
    $('closeHelp').textContent = firstRun ? '배치 시작' : '확인';
    $('help').showModal();
    resetClock();
}
$('helpBtn').onclick = () => openHelp();
$('closeHelp').onclick = () => $('help').close();
$('help').addEventListener('close', () => resetClock());
// Expose a small deterministic harness for regression testing. No network or persistence.
window.__game = {
    reset: resetGame,
    legal,
    occ,
    unit,
    place,
    buy,
    sell,
    chooseMerge,
    resolveMerges,
    reroll,
    startBattle,
    visibleBoard,
    visibleOcc,
    step,
    king,
    stat,
    canPlace,
    decide,
    planActions,
    previewFor,
    threats,
    guardsAt,
    protectedAllies,
    types: TYPES,
    get state() {
        return S;
    },
    get pending() {
        return mergePending;
    },
    get selected() {
        return selection;
    },
    set selected(v) {
        select(v);
        invalidate();
    },
    renderUI,
    beginAttack,
    impact,
    chooseMove,
    aiShop,
    canStart,
    move,
    cdState,
    actionCooldownMs,
    artSVG,
    artPartSVG,
    artRigs: ART_RIGS,
    artParts: ART_PARTS,
    artScale: ART_SCALE,
    artPose,
    renderStats,
    setSkin,
    get skin() {
        return skinMode;
    },
    get artPalettes() {
        return ART_PALETTES;
    },
};
export function initUI(resetTiming) {
    resetClock = resetTiming;
    initTutorial();
    resetGame();
    setSkin(skinMode);
    renderUI();
    if (viewState.tutorialActive) openHelp(true);
}
export { renderUI };
