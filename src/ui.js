import { initArenaTheme } from './arena-theme.js';
import { showShopTip, hideShopTip } from './shop-tip.js';
import { finishFocus } from './finish-focus.js';
import { actionDisplay, gaugeLabel, secondsLeft } from './action-display.js';
import {
    S,
    emitPresentation,
    localSide,
    setLocalSide,
    W,
    H,
    roundDurationMs,
    RAID_REWARD_GOLD,
    BENCH,
    TYPES,
    stat,
    unitStat,
    raidSpec,
    bossFor,
    selection,
    placementId,
    shopPiece,
    shopMerges,
    buyPlace,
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
    reservedDeploymentCell,
    place,
    buy,
    sell,
    chooseMerge,
    resolveMerges,
    reroll,
    MERGE_COUNT,
    income,
    price,
    say,
    aiShop,
    formatCooldown,
    unitAugments,
    COOLDOWN_VARIATION_PCT,
    ATTACK_COST,
    MOVE_COST,
    actionCooldownMs,
    chooseAugment,
    synergyCounts,
    rerollCost,
    buyCost,
} from './game.js';
import { countSynergies, ELEMENTS, SYNERGY_THRESHOLDS, synergyLevel } from './progression.js';
import { renderRoundReport, renderDefeat } from './round-report-ui.js';
import { elementBadge, initProgressionUI, renderProgressionUI } from './progression-ui.js';
import {
    cdState,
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
    ART_ICONS,
    SYMBOL_ICONS,
    artSVG,
    artPartSVG,
    artPose,
    skinMode,
    setSkin,
    deploymentOptions,
    forecastActor,
    previewFor,
    clearPreview,
    renderStats,
} from './render.js';
import { $, viewState, deploymentDurationMs, isCriticalHp, isKingInDanger } from './view-state.js';
import { renderTutorial, initTutorial } from './tutorial.js';
import { renderMovementGuide } from './movement-guide.js';
import {
    BASE_ROW_PX,
    ROW_PX,
    unitViewScale,
    viewCell,
    MERGE_COLORS,
    viewY,
    viewTeam,
} from './board-art.js';
import { resetGoldFeedback, renderGoldFeedback } from './gold-feedback.js';
import { audioStats } from './sound.js';
const gaugeRule = `공격·반격 ${ATTACK_COST}% · 이동 ${MOVE_COST}%`;
let resetClock;
function resetGame(seed = Date.now() >>> 0, online = false, round = 1) {
    reset(seed, { online, round });
    resetGoldFeedback();
    viewState.speed = 1;
    viewState.offsetMs = 0;
    viewState.deployment = null;
    viewState.hover = null;
    clearPreview();
    $('gameMenu').open = false;
    toggleDetail(false);
    resetClock();
    renderUI();
}
function canInput() {
    return !S.online || viewState.online?.canInput();
}
function canEditInputs() {
    return (
        S.phase === 'shop' &&
        !S.ready[localSide] &&
        !S.augmentOffers[localSide].length &&
        canInput()
    );
}
function command(kind, args = {}) {
    const accepted = executeCommand(kind, args);
    if (!accepted) emitPresentation({ kind: 'denied', side: localSide });
    return accepted;
}
function executeCommand(kind, args) {
    if (S.online) return viewState.online.submit({ kind, round: S.round, ...args });
    if (kind === 'augment') return chooseAugment(localSide, args.id);
    if (kind === 'buyPlace') return buyPlace(localSide, args.index, args.x, args.y);
    if (kind === 'buy') return buy(localSide, args.index);
    if (kind === 'reroll') return reroll(localSide);
    if (kind === 'lock') return toggleLock(localSide);
    if (kind === 'sell') return sell(args.id, localSide);
    if (kind === 'merge') return chooseMerge(args.id, localSide);
    if (kind === 'place') return place(get(args.id), args.x, args.y);
    return false;
}
function placeFromUI(u, q) {
    if (!u || !q || !canEditInputs() || !canPlace(u, q.x, q.y, visibleOcc())) {
        emitPresentation({ kind: 'denied', side: localSide });
        return false;
    }
    return command('place', { id: u.id, x: q.x, y: q.y });
}
export function startRound() {
    if (S.online) {
        command('ready', { ready: !S.ready[localSide] });
        return;
    }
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
    const r = cv.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        return null;
    const x = ((e.clientX - r.left) / r.width) * CW,
        y = ((e.clientY - r.top) / r.height) * CH;
    let best = null,
        bd = Infinity;
    for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
            let p = proj(i, j),
                d = Math.hypot((p.x - x) / 1.0, (p.y - 7 - y) / ((0.9 * ROW_PX) / BASE_ROW_PX));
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
    if (S.phase === 'deploy' || (S.online && S.phase === 'shop' && !canEditInputs())) return;
    const q = pointAt(e),
        u = get(placementId);
    const b = visibleOcc();
    let target = q ? at(b, q.x, q.y) : null;
    if (
        (skinMode === 'cute' || S.phase === 'battle') &&
        !(S.phase === 'shop' && u?.s === localSide && u.x === null && !mergePending)
    ) {
        const r = cv.getBoundingClientRect(),
            mx = ((e.clientX - r.left) / r.width) * CW,
            my = ((e.clientY - r.top) / r.height) * CH,
            time = S.phase === 'battle' ? S.timeMs + viewState.offsetMs : S.timeMs;
        const pick = visibleBoard()
            .map((v) => ({ v, p: visual(v, time) }))
            .sort((a, b) => viewY(b.p.y) - viewY(a.p.y));
        for (const { v, p } of pick) {
            const c = proj(p.x, p.y),
                scale = unitViewScale(p.y) * ART_SCALE[v.star];
            const boss = v.raidFor != null;
            if (skinMode !== 'cute' && !boss) {
                const radius =
                    unitViewScale(p.y) * (v.t === 'k' ? 24 : 22) * (1 + 0.065 * (v.star - 1));
                if (
                    Math.abs(mx - c.x) <= radius &&
                    Math.abs(my - c.y + 8 * unitViewScale(p.y) + p.z) <= radius * 0.7
                ) {
                    target = v;
                    break;
                }
                continue;
            }
            if (
                Math.abs(mx - c.x) < (boss ? 45 : 23) * scale &&
                my > c.y - (boss ? 87 : 42) * scale - p.z &&
                my < c.y + 3 * scale
            ) {
                target = v;
                break;
            }
        }
    }
    if (!q && !target) return;
    if (S.phase === 'shop' && mergePending) {
        if (target) command('merge', { id: target.id });
        return;
    }
    if (S.phase === 'shop' && u?.s === localSide && u.x === null && !target && q) {
        if (!placeFromUI(u, q))
            say(
                reservedDeploymentCell(u.s, q.x, q.y)
                    ? '지난 대전의 기물이 돌아올 자리예요.'
                    : u.t === 'g'
                      ? '‘사’는 내 궁성의 빈칸에만 놓을 수 있어요.'
                      : '내 진영의 빈칸에 놓아 주세요.',
            );
    } else if (target) {
        select(selection === target.id ? null : target.id);
    } else select(null);
    invalidate();
});
// The compact line describes the path; the full rules stay in the piece details.
const movementSummary = {
    p: '앞·좌우 1칸',
    g: '궁성 안 1칸',
    k: '궁성 안 1칸',
    h: '직선 1 → 대각 1',
    e: '직선 1 → 대각 2',
    c: '기물 1기 넘기',
    r: '직선 이동',
    bt: '주변 8칸',
    bb: '돌진·휩쓸기',
    bg: '도약·휩쓸기',
};
function projectedUnit(u) {
    if (S.phase !== 'shop' || !u) return u;
    const board = visibleOcc();
    // Opening charge depends on the roster, not the chosen intersection.
    if (u.x === null) return deploymentOptions(u, board)?.[0]?.candidate ?? u;
    return forecastActor(u, board);
}
function renderCooldownHUD(u, shown) {
    const hud = $('cdHud'),
        chip = $('hud-action'),
        label = $('hud-action-label'),
        value = $('hud-action-value'),
        bar = $('hud-action-fill');
    hud.dataset.active = String(!!u);
    const name = $('cdUnit');
    name.textContent = u
        ? `${ELEMENTS[u.element]?.glyph ?? ''}${TYPES[u.t].name}${u.star > 1 ? ' ' + u.star + '★' : ''}
HP ${u.hp}/${unitStat(u, 'hp')}`
        : '행동';
    name.classList.toggle('critical-hp', !!u && isCriticalHp(u));
    const fresh = u !== shown;
    const v = shown && actionDisplay(shown);
    const gauge = shown && !v.ended ? cdState(shown) : null;
    const cast = v?.cast && u.raidFor != null;
    chip.classList.toggle('is-ready', !!v?.available);
    chip.classList.toggle('is-active', !!u?.act);
    chip.style.setProperty('--c', v?.color ?? '');
    chip.classList.toggle('fresh', fresh);
    chip.classList.toggle('charging', !!gauge && gauge.pct < ATTACK_COST);
    chip.classList.toggle('casting', !!cast);
    const split = ATTACK_COST / MOVE_COST;
    chip.style.setProperty('--attack-edge', split * 100 + '%');
    const fill = cast ? v.progress : (gauge?.progress ?? 0);
    bar.style.setProperty('--attack-fill', Math.min(1, split / (fill || 1)) * 100 + '%');
    bar.style.width = 100 * fill + '%';
    label.textContent = gauge ? (fresh ? '시작 ' : '') + gaugeLabel(gauge.pct) : '행동 게이지';
    if (!u || fresh) value.textContent = `공격 ${ATTACK_COST}% · 이동 ${MOVE_COST}%`;
    else if (v.remainingMs === undefined) value.textContent = '전투 종료';
    else if (u.act) value.textContent = v.label + ' ' + secondsLeft(v.remainingMs);
    else if (u.x === null) value.textContent = '배치 대기';
    else
        value.textContent = v.moveReady
            ? '이동 가능'
            : v.ready
              ? '이동 ' + secondsLeft(v.moveRemainingMs)
              : '공격 ' + secondsLeft(v.remainingMs);
    chip.title = v?.ended
        ? v.label
        : label.textContent + ' · ' + value.textContent + ' · ' + gaugeRule;
    chip.setAttribute('aria-label', chip.title);
    const movement = $('selectedMove');
    movement.hidden = !u || S.phase !== 'shop';
    const description = movement.hidden ? '' : movementSummary[u.t];
    if (movement.textContent !== description) movement.textContent = description;
    movement.title = movement.hidden ? '' : TYPES[u.t].movement;
}
function glyph(u, enemy = false) {
    if (Object.hasOwn(TYPES, u.t || u) && (u.t || u) !== 'k' && TYPES[u.t || u].cost === 0)
        return `<span class="token enemy">${TYPES[u.t || u].glyph}</span>`;
    const t = u.t || u,
        s = enemy || (typeof u !== 'string' && viewTeam(u.s) === 1) ? 1 : 0;
    if (skinMode === 'classic')
        return `<span class="token${s ? ' enemy' : ''}">${TYPES[t].glyph}</span>`;
    const src = (skinMode === 'symbol' ? SYMBOL_ICONS : ART_ICONS)[t + s];
    return `<span class="art-token${skinMode === 'symbol' ? ' symbol' : ''}" style="--unit-scale:${skinMode === 'cute' ? ART_SCALE[u.star || 1] : 1}" aria-hidden="true"><img draggable="false" alt="" src="${src}"></span>`;
}
// No unit allocation: a shop preview must not consume an id or advance combat RNG.
function hasPlacement(t, board) {
    const probe = { t, s: localSide, hp: TYPES[t].hp, x: null };
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) if (canPlace(probe, x, y, board)) return true;
    return false;
}

function mergeSummary(roster, counts) {
    const candidates = deploymentOptions(null, visibleOcc());
    if (!candidates) return '';
    const affected = [...new Set(candidates.map(({ candidate }) => candidate.element))].filter(
        (id) => synergyLevel(counts[id]) > 0,
    );
    const title = TYPES[mergePending.t].name + ' ' + (mergePending.star + 1) + '성 합성';
    return candidates
        .map(({ candidate, action }, i) => {
            const anchor = get(candidate.id);
            const remaining = roster.filter(
                (u) => u === anchor || !mergePending.ids.includes(u.id),
            );
            const next = countSynergies(remaining, localSide);
            const changes = affected.map((id) => {
                const before = SYNERGY_THRESHOLDS[synergyLevel(counts[id]) - 1];
                const after = SYNERGY_THRESHOLDS[synergyLevel(next[id]) - 1];
                const name = ELEMENTS[id].name;
                const kept = before === after;
                const effect = kept ? ' 유지' : after ? '→' + after : ' 해제';
                return `<span class="${kept ? 'keep' : 'loss'}">${name}${before}${effect}</span>`;
            });
            const cell = viewCell(anchor);
            const element = ELEMENTS[anchor.element]?.name ?? '';
            return `<button type="button" class="merge-choice" data-merge-id="${anchor.id}" style="--merge-color:${MERGE_COLORS[i]}" title="${title} · ${cell} · ${element} 기물 남기기">
                <b>${cell} · ${element} 기물 남기기</b>
                <span class="merge-action">예상 행동 · ${action}</span>
                <span>${changes.join(' · ') || '시너지 변화 없음'}</span>
            </button>`;
        })
        .join('');
}

// Compare only consecutive frames of the same encounter. Boss HP and round
// restoration must never trigger a general's damage flash.
const healthFrames = [];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
function renderTeamHealth(slot, unit, max) {
    const hp = unit?.hp ?? max;
    const label = $('hp' + slot);
    const fill = $('hpbar' + slot);
    const bar = fill.parentElement;
    const trail = fill.previousElementSibling;
    const prior = healthFrames[slot];
    const battle = S.phase === 'battle' || S.phase === 'end';
    const same = battle && prior?.round === S.round && prior.id === unit?.id;
    label.textContent = hp + '/' + max;
    fill.style.width = (100 * hp) / max + '%';
    bar.parentElement.classList.toggle('king-danger', !!unit && isKingInDanger(unit));
    if (!same && prior?.battle) {
        trail.getAnimations().forEach((animation) => animation.cancel());
        label.getAnimations().forEach((animation) => animation.cancel());
    }
    if (same && unit?.t === 'k' && hp < prior.hp && !reduceMotion.matches) {
        trail.animate(
            [
                { transform: 'scaleX(' + prior.hp / max + ')', offset: 0 },
                { transform: 'scaleX(' + prior.hp / max + ')', offset: 0.35 },
                { transform: 'scaleX(' + hp / max + ')', opacity: 0 },
            ],
            640,
        );
        label.animate(
            [
                { color: '#fff', backgroundColor: '#bb3929' },
                { color: '#ffd7a7', backgroundColor: 'transparent' },
            ],
            480,
        );
    }
    healthFrames[slot] = { hp, id: unit?.id, round: S.round, battle };
}

function renderUI() {
    if (drag && !validDrag()) cancelDrag();
    consumeDirty();
    renderProgressionUI();
    finishFocus();
    $('endOverlay').classList.toggle('show', S.phase === 'end');
    if (S.phase === 'end') {
        const won = S.winner === localSide;
        const lost = S.winner === 1 - localSide;
        $('endOverlay').dataset.outcome = won ? 'win' : lost ? 'loss' : 'draw';
        $('resultCause').textContent = won ? '적 장군 처치' : lost ? '아군 장군 전사' : '대전 종료';
        $('resultTitle').textContent = won ? '승리!' : lost ? '패배' : '무승부';
        renderDefeat(S.lastRound, localSide);
    }
    const phaseShop = S.phase === 'shop';
    const shop = canEditInputs();
    $('gold').textContent = `${S.gold[localSide]}G`;
    $('battleGold').textContent = `${S.gold[localSide]}G`;
    $('battleGold').hidden = phaseShop;
    $('income').textContent = `+${income(localSide)}G`;
    const raid = raidSpec(S.round);
    const arena = S.raid?.[localSide];
    const durationMs = roundDurationMs(S.round);
    $('roundLabel').dataset.round = S.round;
    $('gold').dataset.gold = S.gold[localSide];
    $('roundLabel').textContent = `${S.round}라운드${raid ? ' · 보스전' : ''}`;
    $('clock').textContent =
        S.phase === 'battle'
            ? arena?.done
                ? '대기'
                : (Math.max(0, durationMs - S.elapsedMs) / 1000).toFixed(1) + '초'
            : S.phase === 'end'
              ? '종료'
              : S.phase === 'deploy'
                ? '등장'
                : raid
                  ? '보스전 준비'
                  : '비밀 배치';
    $('timerBar').style.width =
        (S.phase === 'battle'
            ? 100 * (1 - S.elapsedMs / durationMs)
            : S.phase === 'end'
              ? 0
              : 100) + '%';
    for (let s = 0; s < 2; s++) {
        const k = s === 1 && raid ? bossFor(localSide) : king(s === 0 ? localSide : 1 - localSide);
        const max = k ? unitStat(k, 'hp') : raid.hp;
        renderTeamHealth(s, k, max);
    }
    $('myTeam').textContent = S.online ? '나' : '초 · 나';
    $('enemyTeam').textContent = raid
        ? `${TYPES[raid.type].name} ${arena?.rewardGold ?? 0}/${RAID_REWARD_GOLD}G`
        : S.online
          ? '상대'
          : '한 · AI';
    $('enemyTeam').title = raid ? `보스 체력 ${100 / RAID_REWARD_GOLD}% 감소마다 1G 획득` : '';
    $('hpbar1').parentElement.classList.toggle('raid-hpbar', !!raid);
    if (phaseShop)
        $('arenaCamera').classList.toggle(
            'frontline',
            visibleBoard().some((u) => viewY(u.y) === 0),
        );
    const roster = ownUnits(localSide);
    const pending = roster.filter((u) => u.x === null);
    const starters = {};
    const pairs = {};
    for (const u of roster) {
        if (u.star === 1) starters[u.t] = (starters[u.t] ?? 0) + 1;
        if (u.star === 2) pairs[u.t] = (pairs[u.t] ?? 0) + 1;
    }
    const owned = S.augments[localSide];
    $('shopStatus').textContent = shop ? '구매 → 대기석 → 배치' : '전투 중';
    const counts = phaseShop ? synergyCounts(localSide) : null;
    const shopSig = JSON.stringify([
        counts,
        phaseShop && roster.map((u) => [u.id, u.x, u.y]),
        S.shops[localSide],
        S.gold[localSide],
        S.augmentUses[localSide],
        owned,
        shop,
        !!mergePending,
        pending.length,
        starters,
        pairs,
    ]);
    if ($('shop').dataset.sig !== shopSig) {
        $('shop').dataset.sig = shopSig;
        const board = shop ? visibleOcc() : null;
        $('shop').innerHTML = S.shops[localSide]
            .map((offer, i) => {
                if (!offer) return '<button class="offer sold" disabled>구매 완료</button>';
                const { t, element } = offer;
                const type = TYPES[t],
                    cost = buyCost(localSide, t);
                const count = starters[t] ?? 0;
                const merge = count >= MERGE_COUNT - 1;
                const chain = merge && (pairs[t] ?? 0) >= MERGE_COUNT - 1;
                const disabled =
                    !shop ||
                    mergePending ||
                    S.gold[localSide] < cost ||
                    (pending.length >= BENCH && !merge);
                // Buying the third copy consumes it. The survivor's own element is retained.
                const threshold =
                    !disabled &&
                    !merge &&
                    SYNERGY_THRESHOLDS.includes(counts[element] + 1) &&
                    hasPlacement(t, board)
                        ? counts[element] + 1
                        : 0;
                const bonuses = unitAugments({ s: localSide, t }).map((a) => a.name);
                const augmented = bonuses.length > 0;
                const title = [
                    ELEMENTS[element].name + ' 속성 ' + type.name,
                    ...(threshold
                        ? ['배치 시 ' + ELEMENTS[element].name + ' ' + threshold + '기 시너지']
                        : []),
                    ...(chain ? ['구매 시 3성 연쇄 합성'] : []),
                    type.role,
                    type.movement,
                    '체력 ' + type.hp,
                    '공격력 ' + type.atk,
                    `게이지 ${ATTACK_COST}% 충전 ` +
                        formatCooldown(t) +
                        ' ±' +
                        COOLDOWN_VARIATION_PCT +
                        '%',
                    '공격 준비 ' + secondsLeft(type.windupMs),
                    ...(augmented ? ['선택한 증강 ' + bonuses.join(', ')] : []),
                ].join(' · ');
                const copies = count
                    ? `<span class="owned">${chain ? '3성' : merge ? '합성' : count + '/' + MERGE_COUNT}</span>`
                    : '';
                const badge = augmented
                    ? '<span class="shop-augment">증<span>강</span></span>'
                    : '';
                const classes = ['offer'];
                if (merge) classes.push('ready');
                if (chain) classes.push('chain-merge');
                if (threshold) classes.push('synergy-up');
                if (augmented) classes.push('augmented');
                return `<button class="${classes.join(' ')}" data-cost="${cost}" data-i="${i}" ${disabled ? 'disabled' : ''} title="${title}">
                    ${copies}${elementBadge(element)}${threshold ? '<span class="next-tier" aria-label="배치 시 시너지 ' + threshold + '기">↑' + threshold + '</span>' : ''}${glyph(t)}
                    <span class="offer-caption">
                        <span class="offername">${type.name}</span>
                        <span class="coinlabel">${cost}G</span>
                        <span class="offer-cd">${badge}${formatCooldown(t)}</span>
                    </span></button>`;
            })
            .join('');
        for (const el of $('shop').querySelectorAll('[data-i]'))
            el.onclick = () => {
                command('buy', { index: Number(el.dataset.i) });
                renderUI();
            };
    }
    const cost = rerollCost(localSide);
    const freeReroll = shop && cost === 0;
    $('reroll').classList.toggle('free-reroll', freeReroll);
    $('reroll').disabled = !shop || !!mergePending || S.gold[localSide] < cost;
    $('reroll').dataset.price = cost ? `${cost}G` : '무료';
    $('reroll').textContent = cost ? `리롤 ${cost}G` : '리롤 무료';
    $('lock').disabled = !shop || !!mergePending;
    $('lock').classList.toggle('locked', S.lock[localSide]);
    $('lock').textContent = S.lock[localSide] ? '잠금 중' : '잠금';
    $('lock').setAttribute('aria-pressed', String(S.lock[localSide]));
    $('benchCount').textContent = `${pending.length} / ${BENCH}`;
    const mergePanel = $('mergeMsg');
    mergePanel.classList.toggle('show', !!mergePending);
    mergePanel.inert = !shop;
    const comparison = mergePending ? mergeSummary(roster, counts) : '';
    if (mergePanel.dataset.comparison !== comparison) {
        mergePanel.dataset.comparison = comparison;
        mergePanel.innerHTML = comparison;
    }
    const n = Math.max(BENCH, pending.length),
        benchSig = JSON.stringify([
            pending.map((u) => [u.id, u.star, u.element, u.hp]),
            placementId,
            mergePending?.eligible,
            owned,
            shop,
        ]);
    if ($('bench').dataset.sig !== benchSig) {
        $('bench').dataset.sig = benchSig;
        $('bench').innerHTML = Array.from({ length: n }, (_, i) => {
            const u = pending[i];
            if (!u)
                return `<button disabled class="slot"><span class="slotnum">${i + 1}</span></button>`;
            const bonuses = unitAugments(u).map((a) => a.name);
            const eligible = mergePending?.eligible.includes(u.id);
            const classes = ['slot', 'occupied'];
            const maxHp = unitStat(u, 'hp');
            if (isCriticalHp(u)) classes.push('critical-hp');
            const injury =
                u.hp < maxHp
                    ? `<span class="injury-bar" aria-hidden="true"><i style="width:${(100 * u.hp) / maxHp}%"></i></span>`
                    : '';
            if (placementId === u.id) classes.push('selected');
            if (eligible) classes.push('mergeable');
            if (bonuses.length) classes.push('augmented');
            const label = `${ELEMENTS[u.element]?.name ?? '무'} 속성 ${TYPES[u.t].name} ${u.star}성 · 체력 ${u.hp}/${maxHp} · 게이지 ${ATTACK_COST}% 충전 ${formatCooldown(u)}${bonuses.length ? ' · 증강 ' + bonuses.join(', ') : ''}`;
            return `<button class="${classes.join(' ')}" data-u="${u.id}" ${mergePending && !eligible ? 'disabled' : ''} aria-label="${label}" title="${label}">
                ${elementBadge(u.element)}${glyph(u)}<span class="stars">${'★'.repeat(u.star)}</span>${injury}
            </button>`;
        }).join('');
        for (const el of $('bench').querySelectorAll('[data-u]'))
            el.onclick = () => {
                const id = Number(el.dataset.u);
                if (mergePending) {
                    command('merge', { id });
                } else {
                    select(id);
                    if (shop && selection) say('내 진영의 빈칸에 놓아 주세요.');
                }
                invalidate();
                renderUI();
            };
    }
    $('start').disabled =
        !phaseShop || !!mergePending || !!S.augmentOffers[localSide].length || !canInput();
    $('start').textContent =
        S.phase === 'battle'
            ? arena?.done
                ? '상대 전투가 끝나길 기다려요…'
                : '자동 전투 중…'
            : S.phase === 'end'
              ? '전투 종료'
              : S.phase === 'deploy'
                ? '기물 합류 중…'
                : S.online
                  ? S.ready[localSide]
                      ? '준비 취소'
                      : '준비 완료'
                  : raid
                    ? `${S.round}라운드 · 보스전 시작`
                    : `${S.round}라운드 · ${durationMs / 1000}초 전투 시작`;
    $('start').dataset.go = S.online ? $('start').textContent : raid ? '보스전 시작' : '전투 시작';
    if (freeReroll && !mergePending) {
        const hint = document.createElement('small');
        hint.textContent = '무료 리롤 1회 남음';
        $('start').append(hint);
    }
    $('speed').textContent = `${viewState.speed}×`;
    $('speed').hidden = S.online;
    $('onlineReady').hidden = !S.online || !phaseShop;
    $('onlineReady').textContent =
        `나 • ${S.ready[localSide] ? '준비 완료' : '배치 중'}\u3000상대 • ${S.ready[1 - localSide] ? '준비 완료' : '배치 중'}`;
    $('again').textContent = S.online ? viewState.online.againLabel : '다시 시작';
    $('boardHint').textContent =
        S.phase === 'battle' && arena?.done
            ? `${arena.won ? '보스 처치' : '장군 전사 · 다음 라운드에 체력 1로 복귀'} · ${arena.rewardGold}G 획득 · 상대 전투가 끝나길 기다려요`
            : msg || '장군을 지켜요';
    document.body.classList.toggle('battle-mode', S.phase !== 'shop');
    $('bench').inert = S.phase === 'deploy' || (S.phase === 'shop' && !shop);
    $('speed').disabled = S.phase === 'deploy';
    $('helpBtn').disabled = S.phase === 'deploy';
    if (viewState.shopDrag && S.online) viewState.shopDrag.unit = shopPiece(localSide, drag.index);
    const candidate = viewState.shopDrag?.unit ?? get(selection);
    const picked = isVisible(candidate) ? candidate : null;
    renderTutorial();
    if (shop && placementId && selection !== placementId && !viewState.shopDrag)
        $('boardHint').textContent = `빈칸을 누르면 ‘${TYPES[get(placementId).t].name}’ 배치`;
    if (viewState.shopDrag)
        $('boardHint').textContent = viewState.shopDrag.merge
            ? '빈칸에 놓으면 합성'
            : '빈칸에 놓으면 바로 구매하고 배치해요';
    if (mergePending) $('boardHint').textContent = '합성 후 남길 기물을 골라 주세요.';
    $('boardHint').title = $('boardHint').textContent;
    const shown = projectedUnit(picked || king(localSide));
    renderCooldownHUD(picked, picked ? shown : null);
    renderRoundReport(picked, glyph, skinMode);
    const sellable =
        shop &&
        !viewState.shopDrag &&
        !mergePending &&
        picked?.s === localSide &&
        picked.t !== 'k' &&
        picked.raidFor == null;
    $('quickSell').disabled = !sellable;
    $('quickSell').textContent = sellable ? `판매 ${price(picked)}G` : '판매';
    $('quickSell').hidden = !sellable;
    const u = picked || king(localSide);
    if (u) {
        const gauge = actionDisplay(shown);
        const gaugeInfo = gauge.ended
            ? gauge.label
            : (shown !== u ? '예상 시작 게이지 ' : '게이지 ') + gaugeLabel(cdState(shown).pct);
        const abilityText = unitAugments(u)
            .map((trait) => {
                const tier = trait.tiers[u.star];
                return (
                    trait.name +
                    ' · ' +
                    (tier
                        ? trait.condition + ' · ' + trait.describe(tier, u.star)
                        : '2성부터 활성화')
                );
            })
            .join('<br>');
        let type = TYPES[u.t],
            canSell =
                shop && !mergePending && u.s === localSide && u.t !== 'k' && u.raidFor == null;
        const info = `${glyph(u)}<div><strong>${u.summoned ? '지원군 · 이번 전투만 · ' : ''}${ELEMENTS[u.element]?.name ? ELEMENTS[u.element].name + ' 속성 · ' : ''}${type.name} ${u.raidFor == null ? '★'.repeat(u.star) : '· 보스'} · ${u.s === localSide ? '아군' : '상대'}</strong><div class="details">${type.role} · ${type.movement}<br>체력 ${u.hp}/${unitStat(u, 'hp')} · 공격력 ${unitStat(u, 'atk')} · 공격 준비 ${type.melee ? '근접 ' + secondsLeft(type.melee.windupMs) + ' / 특수 ' : ''}${secondsLeft(type.windupMs)}<br>게이지 ${ATTACK_COST}% 충전 시간 ${formatCooldown(u.t)} · 충전 시간은 매번 최대 ${COOLDOWN_VARIATION_PCT}% 달라져요.${abilityText ? '<br>' + abilityText : ''}</div><div class="cooldowns"><span class="cd"><b style="color:${gauge.color}">${gaugeInfo}</b>${gauge.ended ? '' : ' · ' + gaugeRule}</span></div></div>${canSell ? `<button class="sell" id="sellBtn">판매 · ${price(u)}G</button>` : ''}`;
        if ($('inspect').innerHTML !== info) {
            $('inspect').innerHTML = info;
            if ($('sellBtn'))
                $('sellBtn').onclick = () => {
                    command('sell', { id: selection });
                    renderUI();
                };
        }
    }
    renderGoldFeedback();
}
function toggleDetail(open) {
    $('detailPop').classList.toggle('show', open);
    $('infoBtn').setAttribute('aria-expanded', String(open));
}
$('infoBtn').onclick = () => toggleDetail(!$('detailPop').classList.contains('show'));
$('closeDetail').onclick = () => toggleDetail(false);
$('quickSell').onclick = () => {
    command('sell', { id: selection });
    renderUI();
};
// A press commits to one gesture. Only a short, stationary press keeps its native click.
const HOLD_MS = 450;
const DRAG_DISTANCE_PX = 7;
let drag = null;
let suppressClick = false;
function validDrag() {
    return (
        canEditInputs() &&
        !mergePending &&
        drag.round === S.round &&
        (drag.index == null
            ? get(drag.unit.id)?.x === null
            : drag.offer === S.shops[localSide][drag.index])
    );
}
function clearDrag() {
    clearTimeout(drag.timer);
    hideShopTip();
    $('dragGhost').classList.remove('show');
    viewState.shopDrag = null;
    viewState.hover = null;
    drag = null;
    invalidate();
}
function cancelDrag() {
    if (!drag) return;
    suppressClick = true;
    clearDrag();
}
function startDrag(e) {
    if (drag || !e.isPrimary || e.button !== 0 || !canEditInputs() || mergePending) return;
    const el = e.target.closest('[data-u], [data-i]');
    if (!el) return;
    const index = el.hasAttribute('data-i') ? Number(el.dataset.i) : null;
    const unit = index === null ? get(Number(el.dataset.u)) : shopPiece(localSide, index);
    if (!unit || unit.x !== null) return;
    drag = {
        unit,
        index,
        round: S.round,
        pointer: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        mode: 'press',
        el,
    };
    if (index === null) return;
    drag.offer = S.shops[localSide][index];
    drag.timer = setTimeout(() => {
        if (!validDrag()) return cancelDrag();
        drag.mode = 'info';
        suppressClick = true;
        toggleDetail(false);
        showShopTip(index, el.getBoundingClientRect());
    }, HOLD_MS);
}
function moveDrag(e) {
    if (!drag || drag.pointer !== e.pointerId || drag.mode === 'info') return;
    if (!validDrag()) return cancelDrag();
    if (drag.mode === 'press') {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_DISTANCE_PX) return;
        clearTimeout(drag.timer);
        suppressClick = true;
        if (drag.el.disabled) return cancelDrag();
        drag.mode = 'move';
        if (drag.index === null) select(drag.unit.id);
        else viewState.shopDrag = { unit: drag.unit, merge: shopMerges(localSide, drag.index) };
        $('dragGhost').innerHTML = glyph(drag.unit);
        $('dragGhost').classList.add('show');
        toggleDetail(false);
        renderUI();
    }
    e.preventDefault();
    $('dragGhost').style.left = e.clientX + 'px';
    $('dragGhost').style.top = e.clientY + 'px';
    viewState.hover = pointAt(e);
}
function stopDrag(e) {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (!validDrag()) return cancelDrag();
    const d = drag;
    clearDrag();
    if (d.mode !== 'move') return;
    const q = pointAt(e);
    if (d.index === null) {
        if (!placeFromUI(d.unit, q)) say('내 진영의 빈칸에 놓아 주세요.');
    } else if (q && canPlace(d.unit, q.x, q.y, visibleOcc())) {
        command('buyPlace', { index: d.index, ...q });
    } else say('구매 취소 · 내 진영의 빈칸에 놓아 주세요.');
    renderUI();
}
window.addEventListener(
    'pointerdown',
    (e) => {
        if (e.isPrimary) suppressClick = false;
        if (drag && e.pointerId !== drag.pointer) cancelDrag();
    },
    true,
);
for (const dock of [$('bench'), $('shop')]) {
    dock.addEventListener('pointerdown', startDrag);
    dock.addEventListener(
        'click',
        (e) => {
            if (suppressClick && e.detail) {
                e.preventDefault();
                e.stopImmediatePropagation();
            }
        },
        true,
    );
}
$('shop').addEventListener('contextmenu', (event) => event.preventDefault());
window.addEventListener('pointermove', moveDrag, { passive: false });
window.addEventListener('pointerup', stopDrag);
window.addEventListener('pointercancel', cancelDrag);
window.addEventListener('blur', cancelDrag);
document.addEventListener('visibilitychange', cancelDrag);
$('mergeMsg').onclick = (event) => {
    const button = event.target.closest('[data-merge-id]');
    if (!button || !canEditInputs()) return;
    const id = Number(button.dataset.mergeId);
    if (!mergePending?.eligible.includes(id)) return;
    command('merge', { id });
    renderUI();
};
$('reroll').onclick = () => {
    if (command('reroll') && !S.online) say('상점에 새 기물 5기가 나왔어요.');
    renderUI();
};
$('lock').onclick = () => {
    if (canEditInputs() && command('lock')) {
        if (!S.online)
            say(S.lock[localSide] ? '남은 기물은 다음 라운드에도 살 수 있어요.' : '상점 잠금 해제');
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
$('again').onclick = () => (S.online ? viewState.online.again() : resetGame());
$('resetBtn').onclick = () => (S.online ? viewState.online.exit() : viewState.returnHome());
document.addEventListener('pointerdown', (event) => {
    const menu = $('gameMenu');
    if (menu.open && !menu.contains(event.target)) menu.open = false;
});
document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') $('gameMenu').open = false;
});
$('skinBtn').onclick = () => {
    setSkin({ cute: 'classic', classic: 'symbol', symbol: 'cute' }[skinMode]);
    renderUI();
};
function openHelp(firstRun = false) {
    if ($('help').open || S.phase === 'deploy') return;
    $('gameMenu').open = false;
    if ($('augmentDialog').open) $('augmentDialog').close();
    $('guideSynergy').textContent =
        '같은 속성 ' + SYNERGY_THRESHOLDS.join('·') + '기일 때 강화 (같은 종류 포함)';
    renderMovementGuide(glyph);
    $('closeHelp').textContent = firstRun ? '배치 시작' : '확인';
    $('help').showModal();
    resetClock();
}
$('helpBtn').onclick = () => openHelp();
$('closeHelp').onclick = () => $('help').close();
$('help').addEventListener('close', () => {
    resetClock();
    renderUI();
});
$('synergyDialog').addEventListener('close', () => renderUI());
// Expose a small deterministic harness for regression testing. No network or persistence.
window.__game = {
    audioStats,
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
    get localSide() {
        return localSide;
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
    chooseAugment,
    synergyCounts,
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
export function initUI() {
    initArenaTheme(artSVG);
    initProgressionUI({
        glyph,
        canInput,
        choose(id) {
            command('augment', { id });
            renderUI();
        },
        exit: () => $('resetBtn').click(),
    });
    $('cdHud').setAttribute('aria-label', gaugeRule);
    $('gaugeGuide').textContent =
        `공격이나 반격에는 게이지 ${ATTACK_COST}%, 이동에는 ${MOVE_COST}%를 써요. ${MOVE_COST}%에서 공격하면 ${MOVE_COST - ATTACK_COST}%가 남아요. 처음 출전하는 기물은 게이지가 0~${ATTACK_COST}% 찬 상태로 시작해요. 살아남은 기물은 남은 게이지를 유지해요. 이동을 마쳐야 공격을 피할 수 있어요.`;
}
export function startSession(resetTiming, { seed, side = 0, online = null } = {}) {
    cancelDrag();
    resetClock = resetTiming;
    viewState.online = online;
    setLocalSide(side);
    initTutorial();
    if (online || document.body.classList.contains('showcase-mode'))
        viewState.tutorialActive = false;
    resetGame(seed, !!online);
    setSkin(skinMode);
    renderUI();
    if (viewState.tutorialActive) openHelp(true);
}
export { renderUI };
