import { showRaidPortrait } from './boss-art.js';
import { BOSS_COUNT } from './raid.js';
import { initInspect, renderInspect } from './inspect.js';
import { initArenaTheme } from './arena-theme.js';
import { showShopTip, hideShopTip } from './shop-tip.js';
import { ShopFusion } from './shop-fusion.js';
import { finishFocus } from './finish-focus.js';
import { actionDisplay, gaugeLabel, secondsLeft } from './action-display.js';
import {
    S,
    TIME,
    emitPresentation,
    localSide,
    setLocalSide,
    W,
    H,
    roundDurationMs,
    raidSpec,
    RAID_REWARD_GOLD,
    BENCH,
    TYPES,
    unitStat,
    bossFor,
    selection,
    placementId,
    shopPiece,
    shopMerges,
    mergePending,
    msg,
    consumeDirty,
    invalidate,
    select,
    visibleBoard,
    visibleOcc,
    isVisible,
    ownUnits,
    get,
    king,
    at,
    canPlace,
    reservedDeploymentCell,
    MERGE_COUNT,
    income,
    price,
    say,
    formatCooldown,
    unitAugments,
    COOLDOWN_VARIATION_PCT,
    ATTACK_COST,
    MOVE_COST,
    synergyCounts,
    rerollCost,
    buyCost,
} from './game.js';
import { countSynergies, ELEMENTS, SYNERGY_THRESHOLDS, synergyLevel } from './progression.js';
import { renderRoundReport, renderDefeat } from './round-report-ui.js';
import { elementBadge, initProgressionUI, renderProgressionUI } from './progression-ui.js';
import { cdState } from './combat.js';
import {
    cv,
    CW,
    CH,
    proj,
    visual,
    ART_SCALE,
    ART_ICONS,
    SYMBOL_ICONS,
    skinMode,
    setSkin,
    deploymentOptions,
    forecastActor,
    clearPreview,
    renderStats,
} from './render.js';
import { $, viewState, isCriticalHp, isKingInDanger } from './view-state.js';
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
import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    gaugeRule: {
        ko: ({ attack, move }) => `공격·반격 ${attack}% · 이동 ${move}%`,
        en: ({ attack, move }) => `Attack/Counter ${attack}% · Move ${move}%`,
    },
    guideGoalBoss: {
        ko: ({ n }) => `장군을 지키며 보스 ${n}종 처치`,
        en: ({ n }) => `Guard your General and defeat ${n} bosses`,
    },
    guideGoal: { ko: '상대 장군 처치', en: 'Defeat the enemy General' },
    guideTimeBoss: {
        ko: '보스마다 30초 · 시간 초과 시 도전 종료',
        en: '30s per boss · Time out ends the run',
    },
    guideTime: {
        ko: '대전 최대 10초 · 보스전 최대 30초',
        en: 'Matches up to 10s · Boss battles up to 30s',
    },
    reservedCell: {
        ko: '지난 대전의 기물이 돌아올 자리예요.',
        en: 'A piece from the last battle returns here.',
    },
    guardPalaceOnly: {
        ko: '‘사’는 내 궁성의 빈칸에만 놓을 수 있어요.',
        en: 'Guards can only go on empty cells in your palace.',
    },
    placeOnEmpty: {
        ko: '내 진영의 빈칸에 놓아 주세요.',
        en: 'Place it on an empty cell in your territory.',
    },
    movePawn: { ko: '앞·좌우 1칸', en: '1 forward/sideways' },
    movePalace: { ko: '궁성 안 1칸', en: '1 inside palace' },
    moveHorse: { ko: '직선 1 → 대각 1', en: '1 straight → 1 diagonal' },
    moveElephant: { ko: '직선 1 → 대각 2', en: '1 straight → 2 diagonal' },
    moveCannon: { ko: '기물 1기 넘기', en: 'Jump 1 piece' },
    moveChariot: { ko: '직선 이동', en: 'Straight lines' },
    moveSlam: { ko: '주변 8칸', en: 'Surrounding 8 cells' },
    moveCharge: { ko: '돌진·휩쓸기', en: 'Charge · Sweep' },
    movePounce: { ko: '도약·휩쓸기', en: 'Leap · Sweep' },
    action: { ko: '행동', en: 'Action' },
    gaugeStart: { ko: ({ pct }) => `시작 ${pct}`, en: ({ pct }) => `Start ${pct}` },
    actionGauge: { ko: '행동 게이지', en: 'Action Gauge' },
    gaugeCosts: {
        ko: ({ attack, move }) => `공격 ${attack}% · 이동 ${move}%`,
        en: ({ attack, move }) => `Attack ${attack}% · Move ${move}%`,
    },
    battleOver: { ko: '전투 종료', en: 'Battle Over' },
    deployWait: { ko: '배치 대기', en: 'Awaiting Deploy' },
    canMove: { ko: '이동 가능', en: 'Can Move' },
    moveIn: { ko: ({ time }) => `이동 ${time}`, en: ({ time }) => `Move ${time}` },
    attackIn: { ko: ({ time }) => `공격 ${time}`, en: ({ time }) => `Attack ${time}` },
    mergeTitle: {
        ko: ({ name, star }) => `${name} ${star}성 합성`,
        en: ({ name, star }) => `Merge to ${star}-Star ${name}`,
    },
    synergyKept: { ko: ' 유지', en: ' kept' },
    synergyLost: { ko: ' 해제', en: ' lost' },
    keepPiece: {
        ko: ({ cell, element }) => `${cell} · ${element} 기물 남기기`,
        en: ({ cell, element }) => `${cell} · Keep ${element} piece`,
    },
    expectedAction: {
        ko: ({ action }) => `예상 행동 · ${action}`,
        en: ({ action }) => `Expected · ${action}`,
    },
    noSynergyChange: { ko: '시너지 변화 없음', en: 'No synergy change' },
    enemyGeneralDefeated: { ko: '적 장군 처치', en: 'Enemy General Defeated' },
    allyGeneralFallen: { ko: '아군 장군 전사', en: 'Your General Has Fallen' },
    matchOver: { ko: '대전 종료', en: 'Match Over' },
    victory: { ko: '승리!', en: 'Victory!' },
    defeat: { ko: '패배', en: 'Defeat' },
    draw: { ko: '무승부', en: 'Draw' },
    allBossesDefeated: {
        ko: ({ n }) => `${n}종 모두 처치`,
        en: ({ n }) => `All ${n} bosses defeated`,
    },
    timeLimit: { ko: '제한 시간 초과', en: 'Time Limit Exceeded' },
    conquest: { ko: '정복 성공!', en: 'Conquest Complete!' },
    runOver: { ko: '도전 종료', en: 'Run Over' },
    raidRound: {
        ko: ({ round, total }) => `레이드 ${round}/${total}`,
        en: ({ round, total }) => `Raid ${round}/${total}`,
    },
    round: { ko: ({ round }) => `${round}라운드`, en: ({ round }) => `Round ${round}` },
    roundBoss: {
        ko: ({ round }) => `${round}라운드 · 보스전`,
        en: ({ round }) => `Round ${round} · Boss Battle`,
    },
    waiting: { ko: '대기', en: 'Waiting' },
    seconds: { ko: ({ n }) => `${n}초`, en: ({ n }) => `${n}s` },
    ended: { ko: '종료', en: 'Ended' },
    deploying: { ko: '등장', en: 'Deploying' },
    bossPrep: { ko: '보스전 준비', en: 'Boss Prep' },
    planningTime: { ko: ({ n }) => `배치 ${n}초`, en: ({ n }) => `Plan ${n}s` },
    battlePrep: { ko: '전투 준비', en: 'Battle Prep' },
    infoFor: {
        ko: ({ name }) => `${name} 정보`,
        en: ({ name }) => `${name} Info`,
    },
    secretDeploy: { ko: '비밀 배치', en: 'Secret Deploy' },
    me: { ko: '나', en: 'You' },
    choMe: { ko: '초 · 나', en: 'Cho · You' },
    opponent: { ko: '상대', en: 'Opponent' },
    hanAi: { ko: '한 · AI', en: 'Han · AI' },
    bossGoldTitle: {
        ko: ({ pct }) => `보스 체력 ${pct}% 감소마다 1G 획득`,
        en: ({ pct }) => `Gain 1G for every ${pct}% of boss HP removed`,
    },
    shopFlow: { ko: '구매 → 대기석 → 배치', en: 'Buy → Bench → Deploy' },
    inBattle: { ko: '전투 중', en: 'In Battle' },
    purchased: { ko: '구매 완료', en: 'Purchased' },
    elementPiece: {
        ko: ({ element, name }) => `${element} 속성 ${name}`,
        en: ({ element, name }) => `${element} ${name}`,
    },
    synergyOnDeploy: {
        ko: ({ element, n }) => `배치 시 ${element} ${n}기 시너지`,
        en: ({ element, n }) => `Deploy for ${element} x${n} synergy`,
    },
    chainMerge: { ko: '구매 시 3성 연쇄 합성', en: 'Buy to chain-merge to 3-Star' },
    hpStat: { ko: ({ n }) => `체력 ${n}`, en: ({ n }) => `HP ${n}` },
    atkStat: { ko: ({ n }) => `공격력 ${n}`, en: ({ n }) => `ATK ${n}` },
    gaugeCharge: {
        ko: ({ pct, time, variation }) => `게이지 ${pct}% 충전 ${time} ±${variation}%`,
        en: ({ pct, time, variation }) => `Gauge ${pct}% charge ${time} ±${variation}%`,
    },
    windup: { ko: ({ time }) => `공격 준비 ${time}`, en: ({ time }) => `Windup ${time}` },
    chosenAugments: {
        ko: ({ names }) => `선택한 증강 ${names}`,
        en: ({ names }) => `Chosen Augments ${names}`,
    },
    star3: { ko: '3성', en: '3★' },
    merge: { ko: '합성', en: 'Merge' },
    augmentBadge: { ko: '증강', en: 'Augment' },
    synergyAria: {
        ko: ({ n }) => `배치 시 시너지 ${n}기`,
        en: ({ n }) => `Deploy for x${n} synergy`,
    },
    free: { ko: '무료', en: 'Free' },
    rerollCost: { ko: ({ cost }) => `리롤 ${cost}G`, en: ({ cost }) => `Reroll ${cost}G` },
    rerollFree: { ko: '리롤 무료', en: 'Free Reroll' },
    locked: { ko: '잠금 중', en: 'Locked' },
    lock: { ko: '잠금', en: 'Lock' },
    noElement: { ko: '무', en: 'None' },
    benchLabel: {
        ko: ({ element, name, star, hp, maxHp, pct, time, augments }) =>
            `${element} 속성 ${name} ${star}성 · 체력 ${hp}/${maxHp} · 게이지 ${pct}% 충전 ${time}${augments ? ` · 증강 ${augments}` : ''}`,
        en: ({ element, name, star, hp, maxHp, pct, time, augments }) =>
            `${element} ${star}-Star ${name} · HP ${hp}/${maxHp} · Gauge ${pct}% charge ${time}${augments ? ` · Augments ${augments}` : ''}`,
    },
    waitingOpponentBattle: {
        ko: '상대 전투가 끝나길 기다려요…',
        en: "Waiting for opponent's battle…",
    },
    autoBattle: { ko: '자동 전투 중…', en: 'Auto Battle…' },
    piecesJoining: { ko: '기물 합류 중…', en: 'Pieces Joining…' },
    cancelReady: { ko: '준비 취소', en: 'Cancel Ready' },
    ready: { ko: '준비 완료', en: 'Ready' },
    startBossRound: {
        ko: ({ round }) => `${round}라운드 · 보스전 시작`,
        en: ({ round }) => `Round ${round} · Start Boss Battle`,
    },
    startRoundBattle: {
        ko: ({ round, seconds }) => `${round}라운드 · ${seconds}초 전투 시작`,
        en: ({ round, seconds }) => `Round ${round} · Start ${seconds}s Battle`,
    },
    startBoss: { ko: '보스전 시작', en: 'Start Boss Battle' },
    startBattle: { ko: '전투 시작', en: 'Start Battle' },
    freeRerollLeft: { ko: '무료 리롤 1회 남음', en: '1 free reroll left' },
    onlineReady: {
        ko: ({ me, opponent }) => `나 • ${me}  상대 • ${opponent}`,
        en: ({ me, opponent }) => `You • ${me}  Opponent • ${opponent}`,
    },
    deployingNow: { ko: '배치 중', en: 'Deploying' },
    retry: { ko: '다시 도전', en: 'Try Again' },
    restart: { ko: '다시 시작', en: 'Restart' },
    arenaDone: {
        ko: ({ won, gold }) =>
            `${won ? '보스 처치' : '장군 전사 · 다음 라운드에 체력 1로 복귀'} · ${gold}G 획득 · 상대 전투가 끝나길 기다려요`,
        en: ({ won, gold }) =>
            `${won ? 'Boss defeated' : 'General fallen · Returns at 1 HP next round'} · +${gold}G · Waiting for opponent's battle`,
    },
    protectGeneral: { ko: '장군을 지켜요', en: 'Protect your General' },
    tapToDeploy: {
        ko: ({ name }) => `빈칸을 누르면 ‘${name}’ 배치`,
        en: ({ name }) => `Tap an empty cell to deploy ${name}`,
    },
    dropToMerge: { ko: '빈칸에 놓으면 합성', en: 'Drop on an empty cell to merge' },
    dropToBuyDeploy: {
        ko: '빈칸에 놓으면 바로 구매하고 배치해요',
        en: 'Drop on an empty cell to buy and deploy',
    },
    chooseMergeKeeper: {
        ko: '합성 후 남길 기물을 골라 주세요.',
        en: 'Choose which piece to keep after merging.',
    },
    sellCost: { ko: ({ cost }) => `판매 ${cost}G`, en: ({ cost }) => `Sell ${cost}G` },
    sell: { ko: '판매', en: 'Sell' },
    buyCancelled: {
        ko: '구매 취소 · 내 진영의 빈칸에 놓아 주세요.',
        en: 'Purchase cancelled · Place it on an empty cell in your territory.',
    },
    newShopPieces: { ko: '상점에 새 기물 5기가 나왔어요.', en: '5 new pieces in the Shop.' },
    lockKept: {
        ko: '남은 기물은 다음 라운드에도 살 수 있어요.',
        en: 'Remaining pieces stay for the next round.',
    },
    lockReleased: { ko: '상점 잠금 해제', en: 'Shop unlocked' },
    synergyGuide: {
        ko: ({ thresholds }) => `같은 속성 ${thresholds}기일 때 강화 (같은 종류 포함)`,
        en: ({ thresholds }) => `Same element x${thresholds} grants a bonus (duplicates count)`,
    },
    ok: { ko: '확인', en: 'OK' },
    gaugeGuide: {
        ko: ({ attack, move, left }) =>
            `공격이나 반격에는 게이지 ${attack}%, 이동에는 ${move}%를 써요. ${move}%에서 공격하면 ${left}%가 남아요. 처음 출전하는 기물은 게이지가 0~${attack}% 찬 상태로 시작해요. 살아남은 기물은 남은 게이지를 유지해요. 이동을 마쳐야 공격을 피할 수 있어요.`,
        en: ({ attack, move, left }) =>
            `Attacks and counters cost ${attack}% gauge; moving costs ${move}%. Attacking at ${move}% leaves ${left}%. Pieces enter their first battle with 0–${attack}% gauge. Survivors keep their remaining gauge. Finish moving to dodge attacks.`,
    },
});
const textOf = (v) => (typeof v === 'string' ? v : LOCALE.text(v));

const gaugeRule = () => M.gaugeRule({ attack: ATTACK_COST, move: MOVE_COST });
let resetClock;
function configureSession(bossMode) {
    document.body.classList.toggle('boss-run', bossMode);
    resetGoldFeedback();
    viewState.speed = 1;
    viewState.offsetMs = 0;
    viewState.deployment = null;
    viewState.hover = null;
    viewState.keyCursor = null;
    clearPreview();
    $('gameMenu').open = false;
    toggleDetail(false);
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
    return viewState.submit?.({ kind, round: S.round, ...args }) ?? false;
}
function placeFromUI(u, q) {
    if (!u || !q || !canEditInputs() || !canPlace(u, q.x, q.y, visibleOcc())) {
        emitPresentation({ kind: 'denied', side: localSide });
        return false;
    }
    return command('place', { id: u.id, x: q.x, y: q.y });
}
function startRound() {
    if (S.online) command('ready', { ready: !S.ready[localSide] });
    else command('start');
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
                    ? M.reservedCell()
                    : u.t === 'g'
                      ? M.guardPalaceOnly()
                      : M.placeOnEmpty(),
            );
    } else if (target) {
        select(selection === target.id ? null : target.id);
    } else select(null);
    invalidate();
});
// The compact line describes the path; the full rules stay in the piece details.
const movementSummary = {
    p: M.movePawn,
    g: M.movePalace,
    k: M.movePalace,
    h: M.moveHorse,
    e: M.moveElephant,
    c: M.moveCannon,
    r: M.moveChariot,
    slam: M.moveSlam,
    charge: M.moveCharge,
    pounce: M.movePounce,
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
        ? `${ELEMENTS[u.element]?.glyph ?? ''}${textOf(TYPES[u.t].name)}${u.star > 1 ? ' ' + u.star + '★' : ''}
HP ${u.hp}/${unitStat(u, 'hp')}`
        : M.action();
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
    label.textContent = gauge
        ? fresh
            ? M.gaugeStart({ pct: gaugeLabel(gauge.pct) })
            : gaugeLabel(gauge.pct)
        : M.actionGauge();
    if (!u || fresh) value.textContent = M.gaugeCosts({ attack: ATTACK_COST, move: MOVE_COST });
    else if (v.remainingMs === undefined) value.textContent = M.battleOver();
    else if (u.act) value.textContent = v.label + ' ' + secondsLeft(v.remainingMs);
    else if (u.x === null) value.textContent = M.deployWait();
    else
        value.textContent = v.moveReady
            ? M.canMove()
            : v.ready
              ? M.moveIn({ time: secondsLeft(v.moveRemainingMs) })
              : M.attackIn({ time: secondsLeft(v.remainingMs) });
    chip.title = v?.ended
        ? v.label
        : label.textContent + ' · ' + value.textContent + ' · ' + gaugeRule();
    chip.setAttribute('aria-label', chip.title);
    const movement = $('selectedMove');
    movement.hidden = !u || S.phase !== 'shop';
    const description = movement.hidden
        ? ''
        : TYPES[u.t].summary
          ? textOf(TYPES[u.t].summary)
          : movementSummary[TYPES[u.t].pattern ?? u.t]?.();
    if (movement.textContent !== description) movement.textContent = description;
    movement.title = movement.hidden ? '' : textOf(TYPES[u.t].movement);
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
    const title = M.mergeTitle({
        name: textOf(TYPES[mergePending.t].name),
        star: mergePending.star + 1,
    });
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
                const name = textOf(ELEMENTS[id].name);
                const kept = before === after;
                const effect = kept ? M.synergyKept() : after ? '→' + after : M.synergyLost();
                return `<span class="${kept ? 'keep' : 'loss'}">${name}${before}${effect}</span>`;
            });
            const cell = viewCell(anchor);
            const element = ELEMENTS[anchor.element] ? textOf(ELEMENTS[anchor.element].name) : '';
            const keep = M.keepPiece({ cell, element });
            return `<button type="button" class="merge-choice" data-merge-id="${anchor.id}" style="--merge-color:${MERGE_COLORS[i]}" title="${title} · ${keep}">
                <b>${keep}</b>
                <span class="merge-action">${M.expectedAction({ action })}</span>
                <span>${changes.join(' · ') || M.noSynergyChange()}</span>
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
        $('resultCause').textContent = won
            ? M.enemyGeneralDefeated()
            : lost
              ? M.allyGeneralFallen()
              : M.matchOver();
        $('resultTitle').textContent = won ? M.victory() : lost ? M.defeat() : M.draw();
        if (S.bossMode) {
            $('resultCause').textContent = won
                ? M.allBossesDefeated({ n: BOSS_COUNT })
                : king(localSide).dead
                  ? M.allyGeneralFallen()
                  : M.timeLimit();
            $('resultTitle').textContent = won ? M.conquest() : M.runOver();
        }
        renderDefeat(S.lastRound, localSide);
    }
    const phaseShop = S.phase === 'shop';
    const shop = canEditInputs();
    $('shopKeyHints').hidden = !shop || !!mergePending;
    const timedPlan = S.online && phaseShop && S.shopLimitTicks > 0;
    const planRemaining = timedPlan ? Math.max(0, S.shopLimitTicks - S.shopElapsedTicks) : 0;
    const planText = timedPlan
        ? M.planningTime({ n: Math.ceil((planRemaining * TIME.stepMs) / 1000) })
        : '';
    document.body.classList.toggle('timed-plan', timedPlan);
    $('augmentClock').hidden = !timedPlan;
    if ($('augmentClock').textContent !== planText) $('augmentClock').textContent = planText;
    $('gold').textContent = `${S.gold[localSide]}G`;
    $('battleGold').textContent = `${S.gold[localSide]}G`;
    $('battleGold').hidden = phaseShop;
    $('income').textContent = `+${income(localSide)}G`;
    const raid = S.raid && raidSpec(S.round, S.bossMode, S.matchSeed);
    const arena = S.raid?.[localSide];
    const durationMs = roundDurationMs(S.round, S.bossMode);
    $('roundLabel').dataset.round = S.bossMode
        ? M.raidRound({ round: S.round, total: BOSS_COUNT })
        : M.round({ round: S.round });
    showRaidPortrait(S.bossMode ? raid.type : '');
    $('gold').dataset.gold = S.gold[localSide];
    $('roundLabel').textContent = S.bossMode
        ? $('roundLabel').dataset.round
        : raid
          ? M.roundBoss({ round: S.round })
          : M.round({ round: S.round });
    const clockText =
        planText ||
        (S.phase === 'battle'
            ? arena?.done
                ? M.waiting()
                : M.seconds({ n: (Math.max(0, durationMs - S.elapsedMs) / 1000).toFixed(1) })
            : S.phase === 'end'
              ? M.ended()
              : S.phase === 'deploy'
                ? M.deploying()
                : raid
                  ? M.bossPrep()
                  : S.online
                    ? M.secretDeploy()
                    : M.battlePrep());
    const clock = $('clock');
    if (clock.textContent !== clockText) clock.textContent = clockText;
    $('timerBar').style.width =
        (timedPlan
            ? (100 * planRemaining) / S.shopLimitTicks
            : S.phase === 'battle'
              ? 100 * (1 - S.elapsedMs / durationMs)
              : S.phase === 'end'
                ? 0
                : 100) + '%';
    for (let s = 0; s < 2; s++) {
        const k = s === 1 && raid ? bossFor(localSide) : king(s === 0 ? localSide : 1 - localSide);
        const max = k ? unitStat(k, 'hp') : raid.hp;
        renderTeamHealth(s, k, max);
    }
    $('myTeam').textContent = S.online ? M.me() : M.choMe();
    $('enemyTeam').textContent = raid
        ? `${textOf(TYPES[raid.type].name)} ${arena?.rewardGold ?? 0}/${RAID_REWARD_GOLD}G`
        : S.online
          ? M.opponent()
          : M.hanAi();
    $('enemyTeam').title = raid ? M.bossGoldTitle({ pct: 100 / RAID_REWARD_GOLD }) : '';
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
    $('shopStatus').textContent = shop ? M.shopFlow() : M.inBattle();
    const counts = phaseShop ? synergyCounts(localSide) : null;
    const shopSig = JSON.stringify([
        LOCALE.locale,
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
        ShopFusion.clear();
        $('shop').dataset.sig = shopSig;
        const board = shop ? visibleOcc() : null;
        $('shop').innerHTML = S.shops[localSide]
            .map((offer, i) => {
                if (!offer)
                    return `<button class="offer sold" disabled aria-label="${M.purchased()}" title="${M.purchased()}"><span aria-hidden="true">✓</span></button>`;
                const { t, element } = offer;
                const type = TYPES[t],
                    cost = buyCost(localSide, t);
                const count = starters[t] ?? 0;
                const merge = count >= MERGE_COUNT - 1;
                const chain = merge && (pairs[t] ?? 0) >= MERGE_COUNT - 1;
                const disabled = !shop || mergePending || !canBuyOffer(t, pending.length, merge);
                // Buying the third copy consumes it. The survivor's own element is retained.
                const threshold =
                    !disabled &&
                    !merge &&
                    SYNERGY_THRESHOLDS.includes(counts[element] + 1) &&
                    hasPlacement(t, board)
                        ? counts[element] + 1
                        : 0;
                const bonuses = unitAugments({ s: localSide, t }).map((a) => textOf(a.name));
                const augmented = bonuses.length > 0;
                const title = [
                    M.elementPiece({
                        element: textOf(ELEMENTS[element].name),
                        name: textOf(type.name),
                    }),
                    ...(threshold
                        ? [
                              M.synergyOnDeploy({
                                  element: textOf(ELEMENTS[element].name),
                                  n: threshold,
                              }),
                          ]
                        : []),
                    ...(chain ? [M.chainMerge()] : []),
                    textOf(type.role),
                    textOf(type.movement),
                    M.hpStat({ n: type.hp }),
                    M.atkStat({ n: type.atk }),
                    M.gaugeCharge({
                        pct: ATTACK_COST,
                        time: textOf(formatCooldown(t)),
                        variation: COOLDOWN_VARIATION_PCT,
                    }),
                    M.windup({ time: secondsLeft(type.windupMs) }),
                    ...(augmented ? [M.chosenAugments({ names: bonuses.join(', ') })] : []),
                ].join(' · ');
                const copies = count
                    ? `<span class="owned">${chain ? M.star3() : merge ? M.merge() : count + '/' + MERGE_COUNT}</span>`
                    : '';
                const badge = augmented
                    ? `<span class="shop-augment">${M.augmentBadge()}</span>`
                    : '';
                const classes = ['offer'];
                if (merge) classes.push('ready');
                if (chain) classes.push('chain-merge');
                if (threshold) classes.push('synergy-up');
                if (augmented) classes.push('augmented');
                return `<button class="${classes.join(' ')}" data-cost="${cost}" data-i="${i}" ${disabled ? 'disabled' : ''} title="${title}">
                    ${copies}${elementBadge(element)}${threshold ? '<span class="next-tier" aria-label="' + M.synergyAria({ n: threshold }) + '">↑' + threshold + '</span>' : ''}${glyph(t)}
                    <span class="offer-caption">
                        <span class="offername">${textOf(type.name)}</span>
                        <span class="coinlabel">${cost}G</span>
                        <span class="offer-cd">${badge}${textOf(formatCooldown(t))}</span>
                    </span></button>`;
            })
            .join('');
        for (const el of $('shop').querySelectorAll('[data-i]'))
            el.onclick = (event) => {
                if (!ShopFusion.allowBuy(el, event)) return;
                command('buy', { index: Number(el.dataset.i) });
                renderUI();
            };
    }
    const cost = rerollCost(localSide);
    const freeReroll = shop && cost === 0;
    $('reroll').classList.toggle('free-reroll', freeReroll);
    $('reroll').disabled = !shop || !!mergePending || S.gold[localSide] < cost;
    $('reroll').dataset.price = cost ? `${cost}G` : M.free();
    $('reroll').textContent = cost ? M.rerollCost({ cost }) : M.rerollFree();
    $('lock').disabled = !shop || !!mergePending;
    $('lock').classList.toggle('locked', S.lock[localSide]);
    $('lock').textContent = S.lock[localSide] ? M.locked() : M.lock();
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
            LOCALE.locale,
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
            const bonuses = unitAugments(u).map((a) => textOf(a.name));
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
            const label = M.benchLabel({
                element: ELEMENTS[u.element] ? textOf(ELEMENTS[u.element].name) : M.noElement(),
                name: textOf(TYPES[u.t].name),
                star: u.star,
                hp: u.hp,
                maxHp,
                pct: ATTACK_COST,
                time: textOf(formatCooldown(u)),
                augments: bonuses.join(', '),
            });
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
                    if (shop && selection) say(M.placeOnEmpty());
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
                ? M.waitingOpponentBattle()
                : M.autoBattle()
            : S.phase === 'end'
              ? M.battleOver()
              : S.phase === 'deploy'
                ? M.piecesJoining()
                : S.online
                  ? S.ready[localSide]
                      ? M.cancelReady()
                      : M.ready()
                  : raid
                    ? M.startBossRound({ round: S.round })
                    : M.startRoundBattle({ round: S.round, seconds: durationMs / 1000 });
    $('start').dataset.go = S.online
        ? $('start').textContent
        : raid
          ? M.startBoss()
          : M.startBattle();
    if (freeReroll && !mergePending) {
        const hint = document.createElement('small');
        hint.textContent = M.freeRerollLeft();
        $('start').append(hint);
    }
    $('speed').textContent = `${viewState.speed}×`;
    $('speed').hidden = S.online;
    $('onlineReady').hidden = !S.online || !phaseShop;
    $('onlineReady').textContent = M.onlineReady({
        me: S.ready[localSide] ? M.ready() : M.deployingNow(),
        opponent: S.ready[1 - localSide] ? M.ready() : M.deployingNow(),
    });
    $('again').textContent = S.online
        ? viewState.online.againLabel
        : S.bossMode
          ? M.retry()
          : M.restart();
    $('boardHint').textContent =
        S.phase === 'battle' && !S.bossMode && arena?.done
            ? M.arenaDone({ won: arena.won, gold: arena.rewardGold })
            : msg
              ? textOf(msg)
              : M.protectGeneral();
    document.body.classList.toggle('battle-mode', S.phase !== 'shop');
    $('bench').inert = S.phase === 'deploy' || (S.phase === 'shop' && !shop);
    $('speed').disabled = S.phase === 'deploy';
    $('helpBtn').disabled = S.phase === 'deploy';
    if (viewState.shopDrag && S.online) viewState.shopDrag.unit = shopPiece(localSide, drag.index);
    const candidate = viewState.shopDrag?.unit ?? get(selection);
    const picked = isVisible(candidate) ? candidate : null;
    if (shop && placementId && selection !== placementId && !viewState.shopDrag)
        $('boardHint').textContent = M.tapToDeploy({
            name: textOf(TYPES[get(placementId).t].name),
        });
    if (viewState.shopDrag)
        $('boardHint').textContent = viewState.shopDrag.merge
            ? M.dropToMerge()
            : M.dropToBuyDeploy();
    if (mergePending) $('boardHint').textContent = M.chooseMergeKeeper();
    renderTutorial(!!viewState.shopDrag || !!mergePending);
    $('boardHint').title = $('boardHint').textContent;
    const inspected = picked || king(localSide);
    const shown = projectedUnit(inspected);
    const infoButton = $('infoBtn');
    infoButton.disabled = !inspected || !!mergePending || !phaseShop;
    if (inspected) {
        const infoLabel = M.infoFor({ name: textOf(TYPES[inspected.t].name) });
        if (infoButton.textContent !== infoLabel) infoButton.textContent = infoLabel;
    }
    renderCooldownHUD(picked, picked ? shown : null);
    renderRoundReport(picked, glyph, skinMode);
    ShopFusion.paint();
    const sellable =
        shop &&
        !viewState.shopDrag &&
        !mergePending &&
        picked?.s === localSide &&
        picked.t !== 'k' &&
        picked.raidFor == null;
    $('quickSell').disabled = !sellable;
    $('quickSell').textContent = sellable ? M.sellCost({ cost: price(picked) }) : M.sell();
    $('quickSell').hidden = !sellable;
    if ($('detailPop').classList.contains('show')) {
        if (!infoButton.disabled) renderInspect(inspected, shown, glyph, sellable);
        else toggleDetail(false);
    }
    renderGoldFeedback();
}
function toggleDetail(open) {
    $('detailPop').classList.toggle('show', open);
    $('infoBtn').setAttribute('aria-expanded', String(open));
    if (open) {
        $('inspect').scrollTop = 0;
        renderUI();
    }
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
function canBuyOffer(type, benchCount, canMerge) {
    return S.gold[localSide] >= buyCost(localSide, type) && (benchCount < BENCH || canMerge);
}
function validDrag() {
    if (!canEditInputs() || mergePending || drag.round !== S.round) return false;
    if (drag.index === null) return get(drag.unit.id)?.x === null;
    const offer = S.shops[localSide][drag.index];
    if (
        !offer ||
        drag.shopGeneration !== S.shopGeneration?.[localSide] ||
        drag.unit.t !== offer.t ||
        drag.unit.element !== offer.element
    )
        return false;
    const benchCount = ownUnits(localSide).filter((u) => u.x === null).length;
    return canBuyOffer(offer.t, benchCount, shopMerges(localSide, drag.index));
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
    };
    if (index === null) return;
    drag.shopGeneration = S.shopGeneration?.[localSide];
    drag.timer = setTimeout(() => {
        if (!validDrag()) return cancelDrag();
        drag.mode = 'info';
        ShopFusion.clear();
        suppressClick = true;
        toggleDetail(false);
        const card = $('shop').querySelector(`[data-i="${index}"]`);
        if (card) showShopTip(index, card.getBoundingClientRect(), glyph);
    }, HOLD_MS);
}
function moveDrag(e) {
    if (!drag || drag.pointer !== e.pointerId || drag.mode === 'info') return;
    if (!validDrag()) return cancelDrag();
    if (drag.mode === 'press') {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_DISTANCE_PX) return;
        clearTimeout(drag.timer);
        suppressClick = true;
        drag.mode = 'move';
        ShopFusion.clear();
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
        if (!placeFromUI(d.unit, q)) say(M.placeOnEmpty());
    } else if (q && canPlace(d.unit, q.x, q.y, visibleOcc())) {
        command('buyPlace', { index: d.index, ...q });
    } else say(M.buyCancelled());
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
    command('reroll');
    renderUI();
};
$('lock').onclick = () => {
    if (canEditInputs() && command('lock')) {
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
$('again').onclick = () => (S.online ? viewState.online.again() : viewState.restart?.());
$('resetBtn').onclick = () => (S.online ? viewState.online.exit() : viewState.returnHome());
document.addEventListener('pointerdown', (event) => {
    const menu = $('gameMenu');
    if (menu.open && !menu.contains(event.target)) menu.open = false;
});
// Keyboard play goes through the same command() path as pointer input, so
// online submission and deterministic recording never fork by device.
function setKeyCursor(x, y) {
    const cursor = {
        x: Math.max(0, Math.min(W - 1, x)),
        y: Math.max(0, Math.min(H - 1, y)),
    };
    viewState.keyCursor = cursor;
    viewState.hover = cursor;
    $('board').focus({ preventScroll: true });
    invalidate();
}
function clearKeyCursor() {
    viewState.keyCursor = null;
    viewState.hover = null;
    invalidate();
}
function cycleFocus(items, step) {
    const enabled = items.filter((el) => el && !el.disabled && !el.closest('[hidden]'));
    if (!enabled.length) return;
    const index = enabled.indexOf(document.activeElement);
    enabled[(index + step + enabled.length) % enabled.length].focus();
}
function cycleBench(step) {
    if (!canEditInputs()) return;
    const bench = ownUnits(localSide).filter((u) => u.x === null);
    if (!bench.length) return;
    const index = bench.findIndex((u) => u.id === placementId);
    select(bench[(index + step + bench.length) % bench.length].id);
    if (!viewState.keyCursor) setKeyCursor(4, localSide === 0 ? 7 : 2);
    renderUI();
}
document.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    const nativeControl = target.matches?.('button, summary, a');
    if (target.matches?.('input, textarea, select, [contenteditable]')) return;
    const dialog = document.querySelector('dialog[open]');
    const digit = /^Digit([1-9])$/.test(event.code) ? Number(event.code.slice(5)) : 0;
    if (dialog) {
        if (dialog.id === 'augmentDialog' && digit >= 1 && digit <= 3) {
            event.preventDefault();
            dialog.querySelectorAll('[data-augment]')[digit - 1]?.click();
        } else if (dialog.id === 'modeDialog' && digit >= 1 && digit <= 3) {
            event.preventDefault();
            [$('modeSolo'), $('modeOnline'), $('modeRaid')][digit - 1].click();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            cycleFocus([...dialog.querySelectorAll('button')], event.key === 'ArrowDown' ? 1 : -1);
        }
        return;
    }
    if (!$('mainMenu').hidden) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            cycleFocus(
                [$('menuStart'), $('menuTutorial'), $('pwaInstall'), $('menuSettings')],
                event.key === 'ArrowDown' ? 1 : -1,
            );
        } else if (digit === 1) $('menuStart').click();
        else if (digit === 2) $('menuTutorial').click();
        return;
    }
    if (document.body.classList.contains('showcase-mode') || !S) return;
    if (
        event.repeat &&
        !event.code.startsWith('Arrow') &&
        !['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(event.code)
    )
        return;
    const arrows = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, localSide === 0 ? -1 : 1],
        ArrowDown: [0, localSide === 0 ? 1 : -1],
        KeyA: [-1, 0],
        KeyD: [1, 0],
        KeyW: [0, localSide === 0 ? -1 : 1],
        KeyS: [0, localSide === 0 ? 1 : -1],
    };
    if (arrows[event.code] && S.phase === 'shop') {
        event.preventDefault();
        const cursor = viewState.keyCursor ?? { x: 4, y: localSide === 0 ? 7 : 2 };
        setKeyCursor(cursor.x + arrows[event.code][0], cursor.y + arrows[event.code][1]);
        return;
    }
    switch (event.code) {
        case 'Escape':
            $('gameMenu').open = false;
            toggleDetail(false);
            clearKeyCursor();
            break;
        case 'Enter': {
            if (nativeControl) return;
            if (S.phase === 'end') {
                event.preventDefault();
                $('again').click();
                return;
            }
            if (S.phase !== 'shop' || !viewState.keyCursor) return;
            event.preventDefault();
            const cursor = viewState.keyCursor;
            if (mergePending) {
                const keeper = mergePending.eligible
                    .map((id) => get(id))
                    .find((u) => u && u.x === cursor.x && u.y === cursor.y);
                if (keeper) command('merge', { id: keeper.id });
                else say(M.chooseMergeKeeper());
            } else {
                const u = get(placementId);
                if (u && u.x === null) {
                    if (!placeFromUI(u, cursor)) say(M.placeOnEmpty());
                } else {
                    const found = at(visibleOcc(), cursor.x, cursor.y);
                    select(found ? found.id : null);
                }
            }
            renderUI();
            break;
        }
        case 'Space':
            if (nativeControl) return;
            event.preventDefault();
            if (!$('start').disabled) $('start').click();
            break;
        case 'KeyR':
            if (!$('reroll').disabled) $('reroll').click();
            break;
        case 'KeyL':
            if (!$('lock').disabled) $('lock').click();
            break;
        case 'KeyX':
            if (!$('quickSell').hidden && !$('quickSell').disabled) $('quickSell').click();
            break;
        case 'KeyQ':
            cycleBench(-1);
            break;
        case 'KeyE':
            cycleBench(1);
            break;
        case 'KeyI':
            toggleDetail(!$('detailPop').classList.contains('show'));
            break;
        case 'KeyH':
            openHelp();
            break;
        case 'KeyM':
            $('gameMenu').open = !$('gameMenu').open;
            if ($('gameMenu').open) $('helpBtn').focus();
            break;
        case 'KeyF':
            if (!$('speed').disabled && !$('speed').hidden) $('speed').click();
            break;
        default:
            if (digit >= 1 && digit <= 5 && canEditInputs() && !mergePending) {
                event.preventDefault();
                command('buy', { index: digit - 1 });
                const cursor = viewState.keyCursor;
                setKeyCursor(cursor?.x ?? 4, cursor?.y ?? (localSide === 0 ? 7 : 2));
                renderUI();
            } else if (digit >= 1 && mergePending?.eligible[digit - 1]) {
                event.preventDefault();
                command('merge', { id: mergePending.eligible[digit - 1] });
                renderUI();
            }
    }
});
$('skinBtn').onclick = () => {
    setSkin({ cute: 'classic', classic: 'symbol', symbol: 'cute' }[skinMode]);
    renderUI();
};
function openHelp() {
    if ($('help').open || S.phase === 'deploy') return;
    $('gameMenu').open = false;
    if ($('augmentDialog').open) $('augmentDialog').close();
    $('gaugeGuide').textContent = M.gaugeGuide({
        attack: ATTACK_COST,
        move: MOVE_COST,
        left: MOVE_COST - ATTACK_COST,
    });
    const bossMode = S.bossMode;
    $('guideGoal').textContent = bossMode ? M.guideGoalBoss({ n: BOSS_COUNT }) : M.guideGoal();
    $('guideTime').textContent = bossMode ? M.guideTimeBoss() : M.guideTime();
    $('guideSynergy').textContent = M.synergyGuide({
        thresholds: SYNERGY_THRESHOLDS.join('·'),
    });
    renderMovementGuide(glyph);
    $('closeHelp').textContent = M.ok();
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
// Production diagnostics expose only projection/presentation. Explicit local test
// fixtures may import their rule harness independently; live UI never runs it.
window.__game = {
    renderStats,
    audioStats,
    get hostMode() {
        return viewState.hostMode;
    },
    get state() {
        return S;
    },
    get localSide() {
        return localSide;
    },
    get selection() {
        return selection;
    },
    get placementId() {
        return placementId;
    },
    placementGuideOptions() {
        return deploymentOptions(get(selection), visibleOcc())?.length ?? 0;
    },
    async startOnlineRuntime(room, options) {
        const runtime = await import('./online-runtime.js');
        return runtime.startOnlineRuntime(room, options);
    },
};
export function initUI() {
    initArenaTheme(ART_ICONS);
    initInspect((id) => {
        if (id === selection && command('sell', { id })) toggleDetail(false);
        renderUI();
    });
    initProgressionUI({
        glyph,
        closeDetail: () => toggleDetail(false),
        canInput,
        choose(id) {
            command('augment', { id });
            renderUI();
        },
        exit: () => $('resetBtn').click(),
    });
    $('cdHud').setAttribute('aria-label', gaugeRule());
}
export function startSession(
    resetTiming,
    { side = 0, online = null, bossMode = false, submit, restart, hostMode, tutorial } = {},
) {
    cancelDrag();
    ShopFusion.clear();
    resetClock = resetTiming;
    viewState.online = online;
    setLocalSide(side);
    initTutorial(tutorial);
    if (bossMode || online || document.body.classList.contains('showcase-mode'))
        viewState.tutorialActive = false;
    configureSession(bossMode);
    viewState.submit = submit;
    viewState.restart = restart;
    viewState.hostMode = hostMode;
    setSkin(skinMode);
    renderUI();
}
export { renderUI };
