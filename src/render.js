import { guidePlacement } from './tutorial.js';
import { motion } from './strike.js';
import { crestSpread } from './rank-feedback.js';
import { finishFocus } from './finish-focus.js';
import { drawSynergyPulse } from './synergy-feedback.js';
import { actionDisplay, actionEnded, actionPhase, secondsLeft } from './action-display.js';
import { sampleFlight } from './impact.js';
import {
    drawAttackMotion,
    drawContactMotion,
    jumpElbow,
    drawKingAim,
    drawKingWarning,
    drawKingDefeat,
    drawFinalPath,
    drawRankAura,
    drawFragments,
    collectImpactLights,
    drawImpactEffects,
    drawRaidWarning,
    drawJudgmentWarning,
} from './combat-vfx.js';
import { ELEMENTS, countSynergies } from './progression.js';
import { WebGLDevice, VectorContext } from '../vendor/rendering.js';
import { SpriteWorld } from './sprite-world.js';
import { isBoss, loadBossArt, drawBossArt, bossVisualMotion } from './boss-art.js';
import {
    CW,
    CH,
    ROW_PX,
    fitArena,
    BOARD_HEIGHT,
    unitViewScale,
    viewProj as proj,
    viewCell,
    MERGE_COLORS,
    viewMergeCandidates,
    viewX,
    viewY,
    viewTeam,
} from './board-art.js';
import { beginLabels, endLabels, drawLabel, measureLabel } from './board-labels.js';
import {
    ART_SCALE,
    ART_RIGS,
    rigFor,
    ART_PALETTES,
    ART_ICONS,
    ART_EMBLEMS,
    SYMBOL_ICONS,
    loadRigArt,
} from './rig-art.js';
import {
    S,
    W,
    H,
    localSide,
    STEP_MS,
    openingCharge,
    ATTACK_COST,
    MOVE_COST,
    moveReadyAtMs,
    gaugePct,
    TYPES,
    clamp,
    unitStat,
    bossFor,
    king,
    visibleEffects,
    selection,
    placementId,
    mergePending,
    visibleBoard,
    isVisible,
    onBoard,
    get,
    visibleOcc,
    key,
    canPlace,
    legal,
    invalidate,
} from './game.js';
import { guardsAt, planActions, boundaryMs, decide } from './combat.js';
import { $, viewState, isCriticalHp, isKingInDanger, DEPLOYMENT } from './view-state.js';
import { LOCALE } from './i18n.js';

const M = LOCALE.messages({
    recovering: { ko: '게임 화면을 복구하고 있어요…', en: 'Restoring the game screen…' },
    skinCute: { ko: '캐릭터', en: 'Characters' },
    skinClassic: { ko: '장기말', en: 'Pieces' },
    skinSymbol: { ko: '심볼', en: 'Symbols' },
    skinAria: {
        ko: ({ mode }) => `현재 ${mode} 모드예요. 누르면 표시 방식이 바뀌어요.`,
        en: ({ mode }) => `Currently ${mode} mode. Tap to change display style.`,
    },
    strikeIn: { ko: ({ time }) => `${time} 후 타격`, en: ({ time }) => `Hit in ${time}` },
    readyIn: { ko: ({ time }) => `${time} 후`, en: ({ time }) => `in ${time}` },
    readyNow: { ko: '즉시', en: 'Now' },
    attackSuffix: { ko: ' 공격', en: ' Attack' },
    moveSuffix: { ko: ' 이동', en: ' Move' },
    guard: { ko: '보호', en: 'Guard' },
    wait: { ko: '대기', en: 'Wait' },
    visibleBasis: { ko: '보이는 기물 기준', en: 'Visible Pieces' },
    waitKey: { ko: '▪ 대기', en: '▪ Wait' },
    guardKey: { ko: '┄ 보호', en: '┄ Guard' },
    attackForecast: {
        ko: ({ name }) => ` 공격 예상 · 대상 ${name}`,
        en: ({ name }) => ` Attack · Target ${name}`,
    },
    moveForecast: { ko: ' 이동 예상', en: ' Move' },
    chargeIn: { ko: ({ time }) => `충전까지 ${time} · `, en: ({ time }) => `Charge ${time} · ` },
    steppingStone: { ko: ' · 징검다리', en: ' · Stepping Stone' },
    screenSuffix: { ko: ({ cell }) => ` · ${cell} 발판`, en: ({ cell }) => ` · ${cell} Screen` },
    counterRisk: { ko: ' · 반격 위험', en: ' · Counter Risk' },
    screen: { ko: '발판', en: 'Screen' },
    procAssault: { ko: '돌격', en: 'Charge' },
    procGuardian: { ko: '수호', en: 'Guard' },
    procSteppingStone: { ko: '경유', en: 'Relay' },
    procQuake: { ko: '강타', en: 'Slam' },
    procPiercing: { ko: '관통', en: 'Pierce' },
    procBreakthrough: { ko: '돌파', en: 'Breakthrough' },
    procLocomotive: { ko: '폭주', en: 'Rampage' },
    procReinforcements: { ko: '지원', en: 'Support' },
    procJudgment: { ko: '심판', en: 'Judgment' },
    procFragmentation: { ko: '분열', en: 'Split' },
    fxCommandCharge: { ko: '정예 지휘 · 충전', en: 'Elite Command · Charge' },
    fxInstantCharge: { ko: '즉시 충전', en: 'Instant Charge' },
    fxRescue: { ko: '긴급 구조', en: 'Emergency Rescue' },
    fxMiss: { ko: '빗나감', en: 'Miss' },
    fxCritical: { ko: ({ n }) => `치명타 −${n}`, en: ({ n }) => `Critical −${n}` },
    fxCounter: { ko: ({ n }) => `반격 −${n}`, en: ({ n }) => `Counter −${n}` },
    finalBlow: {
        ko: ({ name, star }) => `결정타 · ${name}${star ? ` ${star}성` : ''}`,
        en: ({ name, star }) => `Final Blow · ${star ? `${star}-Star ` : ''}${name}`,
    },
    mergeOnDrop: {
        ko: '빈칸에 놓으면 구매와 함께 합성돼요',
        en: 'Drop on an empty cell to buy and merge',
    },
    generalThreat: { ko: '장군 위협 · ', en: 'General Threatened · ' },
    visibleBasisPrefix: { ko: '보이는 기물 기준 · ', en: 'Visible Pieces · ' },
    forecastLegend: {
        ko: ({ attack, move }) => `${attack} 공격 · ${move} 이동 · 갈색은 차단 · 파란색은 보호`,
        en: ({ attack, move }) => `${attack} Attack · ${move} Move · Brown blocks · Blue guards`,
    },
    defenseCounts: {
        ko: ({ threats, guards }) => `장군을 노리는 적 ${threats}기 · 방어 가능한 아군 ${guards}기`,
        en: ({ threats, guards }) =>
            `${threats} enemies targeting your General · ${guards} allies can guard`,
    },
});
const t = (v) => (typeof v === 'string' ? v : LOCALE.text(v));
// FX text is canonical Korean inside synchronized match state; localize the
// caption only, never the stored text.
function fxCaption(text) {
    if (text === '지휘 충전') return M.fxCommandCharge();
    if (text === '즉시 충전') return M.fxInstantCharge();
    if (text === '긴급 구조') return M.fxRescue();
    if (text === '빗나감') return M.fxMiss();
    const critical = /^치명타 −(.+)$/.exec(text);
    if (critical) return M.fxCritical({ n: critical[1] });
    const counter = /^반격 −(.+)$/.exec(text);
    if (counter) return M.fxCounter({ n: counter[1] });
    return text;
}

const displaced = (kind) => kind === 'airborne' || kind === 'shove';
const stepLength = (a) => Math.min(1, Math.hypot(a.toX - a.fromX, a.toY - a.fromY));
function recoveryStep(a, time) {
    if (a.fromX === a.toX && a.fromY === a.toY) return 0;
    return clamp((time - a.walkStartMs) / (a.endMs - a.walkStartMs), 0, 1);
}
// Parabolas use the same fractional clock as the attack and its return.
function leap(u, from, to, phase, height, arc = phase) {
    const x = from.x + (to.x - from.x) * phase;
    const y = from.y + (to.y - from.y) * phase;
    const headroom = Math.max(0, proj(x, y).y - 52 * unitViewScale(y) * ART_SCALE[u.star]);
    return { x, y, z: Math.min(height, headroom) * 4 * arc * (1 - arc), leaping: true };
}
// Replay the same blocked-leg geometry in reverse when a leap returns home.
function mountedLeap(u, from, to, phase, height) {
    const bend = jumpElbow(from, to);
    const distance = Math.hypot(to.x - bend.x, to.y - bend.y);
    const turn = 1 / (1 + distance);
    return phase < turn
        ? leap(u, from, bend, phase / turn, height, phase)
        : leap(u, bend, to, (phase - turn) / (1 - turn), height, phase);
}
function visual(u, t) {
    const deploymentMs = viewState.deployment?.elapsedMs;
    if (S.phase === 'deploy' && u.deployedRound === S.round && deploymentMs !== undefined) {
        const delayMs = ((u.s ? 8 - u.x : u.x) / 8) * DEPLOYMENT.staggerMs;
        const ageMs = deploymentMs - delayMs;
        const progress = clamp(ageMs / DEPLOYMENT.flightMs, 0, 1);
        const ease = 1 - (1 - progress) ** 2;
        const startY = u.s ? -1.7 : 11.0;
        return {
            x: u.x,
            y: startY + (u.y - startY) * ease,
            z: Math.sin(progress * Math.PI) * 74,
            arriving: progress < 1,
            landing: clamp((ageMs - DEPLOYMENT.flightMs) / DEPLOYMENT.settleMs, 0, 1),
        };
    }
    const a = motion(u.act, S.timeMs);
    if (!a || a.kind === 'windup') return { x: u.x, y: u.y, z: 0 };
    if (a.kind === 'recover') {
        const step = recoveryStep(a, t);
        const ease = step * step * (3 - 2 * step);
        const dx = a.toX - a.fromX,
            dy = a.toY - a.fromY;
        return {
            x: a.fromX + dx * ease,
            y: a.fromY + dy * ease,
            z: 3 * stepLength(a) * 4 * step * (1 - step),
        };
    }
    const p = actionPhase(a, t);
    if (displaced(a.kind)) {
        const flight = sampleFlight(a, t);
        let offsetZ = 0;
        // An interrupted lunge or move can be between intersections at impact.
        // Fade only that visual offset, so the reserved landing stays exact.
        const interrupted = motion(a.interrupted, a.startMs);
        if (interrupted && interrupted.kind !== 'windup' && !displaced(interrupted.kind)) {
            const previous = visual({ ...u, x: a.fromX, y: a.fromY, act: interrupted }, a.startMs);
            const weight = (1 - p) ** 2;
            flight.x += (previous.x - a.fromX) * weight;
            flight.y += (previous.y - a.fromY) * weight;
            offsetZ = previous.z * weight;
        }
        if (a.kind === 'shove') {
            flight.z = 0;
            return flight;
        }
        // Reserve space for the tallest rig above its feet near the far rim.
        // Scale only the displayed lift, leaving the physical trajectory intact.
        const clearance = 52 * unitViewScale(flight.y) * ART_SCALE[u.star || 1];
        const headroom = Math.max(0, proj(flight.x, flight.y).y - clearance - offsetZ);
        const liftScale = a.peakHeight > 0 ? Math.min(ROW_PX, headroom / a.peakHeight) : 0;
        flight.z = offsetZ + flight.z * liftScale;
        return flight;
    }
    if (a.kind === 'summon')
        return leap(u, { x: a.fromX, y: a.fromY }, { x: a.toX, y: a.toY }, p, 44);
    if (u.t === 'c') {
        // A shell carries the strike. Only a confirmed capture moves the carriage.
        if (a.kind === 'attack' || a.kind === 'return') return { x: u.x, y: u.y, z: 0 };
        if (a.kind === 'settle' && u.prev) return leap(u, u.prev, u, p, 32);
    }
    if (
        (u.t === 'h' || u.t === 'e') &&
        ['attack', 'return', 'move', 'counter', 'counterCapture'].includes(a.kind)
    ) {
        const returning = a.kind === 'return';
        const from = returning ? { x: a.toX, y: a.toY } : { x: a.fromX, y: a.fromY };
        const to = returning ? { x: a.fromX, y: a.fromY } : { x: a.toX, y: a.toY };
        const progress = returning ? 1 - p : a.kind === 'counter' ? Math.sin(Math.PI * p) : p;
        if (a.via) {
            const leg =
                progress < 0.5
                    ? mountedLeap(u, from, a.via, progress * 2, 45)
                    : mountedLeap(u, a.via, to, progress * 2 - 1, 45);
            // Step off the ally's shoulders at the midpoint, not through its body.
            leg.z +=
                Math.min(54, Math.max(0, proj(leg.x, leg.y).y - 55 - leg.z)) *
                Math.sin(Math.PI * p);
            return leg;
        }
        const lift = u.t === 'h' ? 40 : a.pattern === 'quake' ? 85 : 64;
        return mountedLeap(u, from, to, progress, lift * (returning ? 0.5 : 1));
    }
    const bossMotion = isBoss(u) ? bossVisualMotion(u, a, p) : null;
    if (bossMotion) return bossMotion;
    if (u.t === 'p' && a.kind === 'attack') {
        const travel = 1 - (1 - p) ** 1.4;
        return {
            x: a.fromX + (a.toX - a.fromX) * travel,
            y: a.fromY + (a.toY - a.fromY) * travel,
            z: 4 * Math.sin(p * Math.PI),
        };
    }
    if (u.t === 'r' && a.kind === 'attack') {
        // Roll into contact at speed, on the same deadline as the damage.
        const travel = p * (0.25 + 0.75 * p);
        return {
            x: a.fromX + (a.toX - a.fromX) * travel,
            y: a.fromY + (a.toY - a.fromY) * travel,
            z: 0,
        };
    }
    let v =
        a.kind === 'counter'
            ? Math.sin(p * Math.PI)
            : a.kind === 'attack' || a.kind === 'counterCapture'
              ? p * p * (3 - 2 * p)
              : 1 - (1 - p) * (1 - p);
    const z =
        Math.sin(p * Math.PI) *
        (a.kind === 'attack' || a.kind.startsWith('counter') ? 11 : a.kind === 'settle' ? 2 : 7);
    return { x: a.fromX + (a.toX - a.fromX) * v, y: a.fromY + (a.toY - a.fromY) * v, z };
}
// 2.5D rendering: a trapezoidal board in world coordinates, depth-sorted octagonal pieces.
const cv = $('board');
let ctx;
let device;
let world;
let frameStats = null;
const ARENA_SIDE_INSET = 30;
let cameraInset = 0;
let arenaObserver;
export function configureArenaCamera(showcase) {
    arenaObserver?.disconnect();
    const field = $('arenaCamera').parentElement;
    cameraInset = showcase ? 0 : ARENA_SIDE_INSET;
    const width = CW - cameraInset * 2;
    field.style.setProperty('--source-width', String(CW));
    field.style.setProperty('--camera-width', String(width));
    field.style.setProperty('--source-height', String(BOARD_HEIGHT));
    if (showcase) {
        fitArena(BOARD_HEIGHT);
        $('boardLabels').setAttribute('viewBox', '0 0 ' + CW + ' ' + CH);
        return;
    }
    // Observe only the content box, so a horizontal synergy rail costs no playable area.
    arenaObserver = new ResizeObserver(([entry]) => {
        const box = entry.contentRect;
        if (!box.width || !box.height) return;
        fitArena((width * box.height) / box.width);
        field.style.setProperty('--source-height', String(CH));
        $('boardLabels').setAttribute('viewBox', '0 0 ' + CW + ' ' + CH);
    });
    arenaObserver.observe(field);
}
async function initRenderer(boot) {
    device = new WebGLDevice(cv, { alpha: false, antialias: true, depth: false, stencil: false });
    ctx = new VectorContext(device);
    world = new SpriteWorld(device);
    world.prepareBoard();
    world.prepareEffects();
    cv.addEventListener('webglcontextlost', () => {
        $('renderStatus').textContent = M.recovering();
        $('renderStatus').hidden = false;
    });
    cv.addEventListener('webglcontextrestored', () => {
        $('renderStatus').hidden = false;
    });
    boot.begin('boss');
    const bosses = loadBossArt(world).then(() => boot.finish('boss'));
    await Promise.all([loadRigArt(world, boot), bosses]);

    $('renderStatus').hidden = true;
}
function renderStats() {
    return {
        ...frameStats,
        ...world?.stats(),
        state: device?.state ?? 'loading',
        backend: 'webgl2-pbr-sprites',
        pipelineCount: device?.stats.pipelineCount ?? 0,
    };
}
function text(
    t,
    x,
    y,
    size,
    color = '#f5e9d0',
    weight = 700,
    align = 'center',
    font = 'system-ui',
) {
    drawLabel(t, x, y, size, color, { weight, align, font });
}
function rr(x, y, w, h, r, fill, stroke) {
    if (w <= 0 || h <= 0) return;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
    }
    if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1;
        ctx.stroke();
    }
}
let skinMode = 'cute';
try {
    const stored = document.body.classList.contains('showcase-demo')
        ? null
        : localStorage.getItem('janggi-skin');
    if (['cute', 'classic', 'symbol'].includes(stored)) skinMode = stored;
} catch {
    /* storage unavailable; keep the current skin */
}
const SKIN_LABELS = { cute: M.skinCute(), classic: M.skinClassic(), symbol: M.skinSymbol() };
function setSkin(mode) {
    if (!SKIN_LABELS[mode]) return;
    skinMode = mode;
    document.body.dataset.skin = mode;
    try {
        localStorage.setItem('janggi-skin', mode);
    } catch {
        /* storage unavailable; keep the current skin */
    }
    $('skinBtn').textContent = SKIN_LABELS[mode];
    $('skinBtn').setAttribute('aria-label', M.skinAria({ mode: SKIN_LABELS[mode] }));
    $('shop').dataset.sig = '';
    $('bench').dataset.sig = '';
    invalidate();
}
function artPose(u, time, wall) {
    const a = motion(u.act, S.timeMs);
    let phase = 0,
        kind = 'idle',
        face = u.artFace || (u.s ? -1 : 1),
        lean = 0,
        stretch = 1,
        squash = 1,
        bob = 0;
    if (a) {
        kind = a.kind;
        phase = kind === 'recover' ? recoveryStep(a, time) : actionPhase(a, time);
        const dx = a.toX - a.fromX;
        if (dx && kind !== 'return' && kind !== 'recover' && !displaced(kind)) face = Math.sign(dx);
        const swing = Math.sin(phase * Math.PI);
        if (kind === 'summon') {
            lean = 0.25 * Math.sin(phase * Math.PI * 2);
            stretch = 1 - 0.13 * swing;
            squash = 1 + 0.1 * swing;
        } else if (a.pattern === 'quake' && kind === 'attack') {
            const brace = 1 - phase;
            lean = 0.18 * swing - 0.12 * brace;
            stretch = 1 + 0.12 * brace - 0.08 * swing;
            squash = 1 - 0.18 * brace + 0.1 * swing;
        } else if (kind === 'recover') {
            lean = 0.08 * clamp(dx, -1, 1) * face * swing;
        } else if (kind === 'move' || kind === 'return') {
            lean = 0.14 * swing * (kind === 'return' ? -1 : 1);
            bob = -Math.abs(Math.sin(phase * Math.PI * 2)) * 2.2;
            stretch = 1 + 0.035 * swing;
            squash = 1 - 0.035 * swing;
        } else if (kind === 'shove') {
            lean = -0.1 * clamp(dx, -1, 1) * face * swing;
        } else if (kind === 'airborne') {
            // Contacts can deflect an almost vertical throw across dx=0.
            lean = -0.3 * clamp(dx, -1, 1) * face * swing - 0.12 * Math.sin(phase * Math.PI * 2);
            stretch = 1 - 0.06 * swing;
            squash = 1 + 0.08 * swing;
        } else if (a.pattern === 'locomotive' && kind === 'attack') {
            const brace = 1 - phase;
            lean = 0.07 * brace;
            stretch = 1 + 0.07 * brace;
            squash = 1 - 0.15 * brace;
        } else if (u.t === 'c' && kind === 'attack') {
            const recoil = Math.sin(Math.PI * Math.sqrt(phase));
            lean = -0.12 * recoil;
            stretch = 1 - 0.1 * recoil;
            squash = 1 + 0.06 * recoil;
        } else if (!isBoss(u) && (kind === 'attack' || kind.startsWith('counter'))) {
            lean = 0.22 * swing;
            stretch = 1 + 0.13 * swing;
            squash = 1 - 0.08 * swing;
        } else if (kind === 'settle') {
            stretch = 1 + 0.12 * Math.sin(phase * Math.PI);
            squash = 1 - 0.18 * Math.sin(phase * Math.PI);
        }
    } else {
        const breath = Math.sin(wall * 0.0035 + u.id * 1.7);
        squash = 1 + 0.022 * breath;
        stretch = 1 - 0.012 * breath;
        bob = -0.9 * (breath + 1);
    }
    const hit = clamp(1 - (time - (u.artHitAtMs ?? -100000)) / 200, 0, 1);
    if (hit) {
        stretch *= 1 + 0.14 * hit;
        squash *= 1 - 0.16 * hit;
        lean -= 0.13 * hit;
    }
    return { kind, phase, face: localSide ? -face : face, lean, stretch, squash, bob, hit };
}
// Pose once, submit the gold silhouette behind all parts of an upgraded unit.
const partTransforms = [];
function drawRig(u, pos, time, wall, opacity = 1, death = 0, recovery = 0) {
    const p = proj(pos.x, pos.y),
        depth = unitViewScale(pos.y);
    const pose = artPose(u, time, wall);
    if (isBoss(u)) {
        drawBossArt(world, u, pos, p, depth, pose, wall, opacity, death, recovery);
        return;
    }
    const s = 0.407 * depth * ART_SCALE[u.star || 1];
    const move = pose.kind === 'move' || pose.kind === 'return' || pose.kind === 'recover',
        strike = pose.kind === 'attack' || pose.kind.startsWith('counter'),
        swing = Math.sin(pose.phase * Math.PI),
        step =
            pose.kind === 'recover'
                ? 0.6 * stepLength(u.act) * Math.sin(pose.phase * Math.PI * 2)
                : Math.sin(pose.phase * Math.PI * 4);
    const cos = Math.cos(pose.lean),
        sin = Math.sin(pose.lean);
    const rx = pose.stretch * (1 + 0.25 * death + 0.11 * recovery);
    const ry = pose.squash * (1 - 0.78 * death - 0.17 * recovery);
    const a = s * pose.face * cos * rx,
        b = s * sin * rx;
    const c = -s * pose.face * sin * ry,
        d = s * cos * ry;
    const tx = p.x,
        ty = p.y + 1 - pos.z + pose.bob * s;
    const wrists = {};
    const rig = rigFor(u.t, u.star);
    for (const [i, part] of rig.entries()) {
        let x = part.x,
            y = part.y,
            rot = part.r,
            sx = part.s,
            sy = part.s;
        const tag = part.tag;
        if (part.name === 'wingedCirclet' && S.phase === 'shop') sx *= crestSpread(u.id, wall);
        if (tag.startsWith('leg')) {
            let sign = tag.includes('Back') ? -1 : 1;
            if (tag.endsWith('2')) sign *= -1;
            rot += move ? step * 0.48 * sign : strike ? swing * 0.25 * sign : 0;
            if (pose.kind === 'airborne') rot += 0.38 * swing * sign;
            y += move ? -Math.max(0, step * sign) * 3 : 0;
        }
        if (tag === 'armBack' || tag === 'armFront') {
            const sign = tag === 'armBack' ? -1 : 1;
            if (pose.kind === 'airborne') rot += 0.55 * swing * sign;
            rot += move
                ? step * 0.3 * sign
                : strike
                  ? swing * (tag === 'armFront' ? -1.2 : 0.4)
                  : 0;
            const wrist = 19 * part.s;
            wrists[tag] = {
                dx: wrist * (Math.sin(part.r) - Math.sin(rot)),
                dy: wrist * (Math.cos(rot) - Math.cos(part.r)),
                dr: rot - part.r,
            };
        }
        if (tag === 'weapon') {
            const w = wrists.armFront || { dx: 0, dy: 0, dr: 0 };
            x += w.dx;
            y += w.dy;
            rot += w.dr * 0.95 + (strike ? -0.15 * swing : 0);
        }
        if (tag === 'shield') {
            const w = wrists.armBack || { dx: 0, dy: 0, dr: 0 };
            x += w.dx;
            y += w.dy;
            rot += w.dr * 0.5;
        }
        if (tag === 'plume' || tag === 'flag' || tag === 'cape' || tag === 'tail') {
            rot +=
                Math.sin(wall * 0.005 + u.id) * 0.055 +
                (move ? step * 0.12 : strike ? 0.2 * swing : 0);
        }
        if (tag === 'mountHead') {
            rot += move ? step * 0.07 : strike ? -0.16 * swing : 0;
        }
        if (tag === 'ear') {
            rot += move
                ? step * 0.11
                : strike
                  ? 0.16 * swing
                  : Math.sin(wall * 0.004 + u.id) * 0.04;
        }
        if (tag === 'trunk') {
            rot += move
                ? step * 0.14
                : strike
                  ? -0.48 * swing
                  : Math.sin(wall * 0.003 + u.id) * 0.07;
        }
        if (tag.startsWith('wheel')) {
            rot += (pos.x * 2.1 + pos.y * 2.0) * pose.face;
        }
        if (tag === 'barrel') {
            const recoil =
                pose.kind === 'return' || pose.kind === 'settle'
                    ? Math.pow(1 - pose.phase, 2)
                    : strike
                      ? Math.pow(swing, 2)
                      : 0;
            x -= 9 * recoil;
            rot -= 0.13 * recoil;
        }
        if (tag.startsWith('rider')) {
            y += move ? Math.abs(step) * -1.7 : strike ? -2 * swing : 0;
        }
        const pc = Math.cos(rot),
            ps = Math.sin(rot);
        const m = (partTransforms[i] ??= new Float32Array(6));
        m[0] = (a * pc + c * ps) * sx;
        m[1] = (b * pc + d * ps) * sx;
        m[2] = (-a * ps + c * pc) * sy;
        m[3] = (-b * ps + d * pc) * sy;
        m[4] = tx + a * x + c * y;
        m[5] = ty + b * x + d * y;
        if (u.star > 1)
            world.sprite(
                world.get('rim:' + part.name),
                m[0],
                m[1],
                m[2],
                m[3],
                m[4],
                m[5],
                opacity,
                0.85,
            );
    }
    for (const [i, part] of rig.entries()) {
        const m = partTransforms[i];
        world.sprite(
            world.get(part.name + viewTeam(u.s)),
            m[0],
            m[1],
            m[2],
            m[3],
            m[4],
            m[5],
            opacity,
            0.19 * pose.hit ** 3,
        );
    }
}
function drawPieceShadow(u, pos, p, offset, rx, ry, color) {
    const height = pos.leaping || u.act?.kind === 'airborne' ? clamp(pos.z / ROW_PX, 0, 1) : 0;
    const size = 1 - 0.32 * height;
    world.disc(p.x, p.y + offset, rx * size, ry * size, color, 1 - 0.62 * height);
}
function drawCutePiece(u, pos, time, wall, recovery = 0) {
    const p = proj(pos.x, pos.y),
        sc = unitViewScale(pos.y),
        grade = ART_SCALE[u.star || 1],
        r = (isBoss(u) ? 38 : 22) * sc * grade;
    if (isBoss(u)) {
        const height = clamp(pos.z / 80, 0, 1);
        world.disc(
            p.x,
            p.y + 3,
            r * (1.08 + height * 0.24),
            12 * sc,
            '#3e2e2350',
            0.9 - height * 0.48,
        );
        world.disc(p.x + 5 * sc, p.y + 5 * sc, r * 0.72, 8 * sc, '#31261e50', 1 - height * 0.75);
    } else drawPieceShadow(u, pos, p, 2, r * 0.98, 8 * sc, '#3e2e2350');
    drawSelection(u, p, r, 11 * sc);
    drawRig(u, pos, time, wall, mergeOpacity(u), 0, recovery);
}
// Keeper choice reuses the old fusion dimming: candidates stay full, the
// rest of the board drops to 0.35 so A/B stand out at the choice point.
function mergeOpacity(u) {
    return mergePending && !mergePending.eligible.includes(u.id) ? 0.35 : 1;
}
function drawSelection(u, p, r, h) {
    if (viewState.shopFusion) {
        if (viewState.shopFusion.ids.has(u.id)) world.ring(p.x, p.y, r + 4, h, '#fff0a0');
        return;
    }
    const spot = viewState.spotlight;
    if (
        spot &&
        spot.startMs !== null &&
        spot.id === u.id &&
        S.phase === 'shop' &&
        !selection &&
        !mergePending
    ) {
        const age = (viewState.frameTimeMs - spot.startMs) / 1800;
        if (age >= 0 && age < 1) {
            const pulse = (age * 2) % 1;
            world.disc(p.x, p.y, r + 10, h + 5, '#ffec924b', 1 - age);
            world.ring(
                p.x,
                p.y,
                r + 5 + pulse * 17,
                h + 4 + pulse * 9,
                '#fff0a0',
                false,
                1 - pulse,
            );
        }
    }
    if (mergePending?.eligible.includes(u.id)) {
        // On busy boards the two solid side brackets survive overlap with the base shadow.
        for (const side of [-1, 1]) {
            const tip = { x: p.x + side * (r - 1), y: p.y - h };
            const outer = tip.x + side * 7;
            for (const dy of [-8, 8]) {
                const base = { x: outer, y: tip.y + dy };
                world.line(base, tip, '#775a29', 7);
                world.line(base, tip, '#fff3c4', 4);
            }
        }
    } else if (selection === u.id) world.ring(p.x, p.y, r + 4, h, '#fff0a0');
}
function drawRank(u, x, y, sc) {
    if (u.t === 'k' || isBoss(u)) return;
    const elite = u.star > 1;
    if (!elite && S.phase === 'battle') return;
    drawLabel(
        '★'.repeat(u.star),
        x,
        y - (elite ? 7 : 5) * sc,
        (elite ? 12 : 9) * sc,
        u.star === 3 ? '#fff3a1' : '#ffce57',
        { weight: 900, stroke: elite ? '#43230c' : '#473527', strokeWidth: elite ? 3.6 : 2 },
    );
}
function drawElement(u, x, y, scale) {
    if (S.phase === 'battle' && selection !== u.id) return;
    const element = ELEMENTS[u.element];
    if (!element) return;
    drawLabel(element.glyph, x, y, 12 * scale, element.color, {
        weight: 900,
        stroke: '#17241f',
        strokeWidth: 3,
    });
}
function drawHealth(u, x, y, width, height, radius, color) {
    const critical = !isBoss(u) && isCriticalHp(u);
    if (critical) rr(x, y, width, height, radius, '#632523', '#ff8775');
    const life = width * clamp(u.hp / unitStat(u, 'hp'), 0, 1);
    rr(x, y, critical ? Math.max(2, life) : life, height, radius, color);
}
const threshold = ATTACK_COST / MOVE_COST;
function drawGauge(u, time, x, y, width, height, action) {
    rr(x, y, width, height, 1, '#465354');
    if (actionEnded(u)) return;
    if (action?.cast) {
        if (action.progress > 0) rr(x, y, width * action.progress, height, 1, action.color);
        return;
    }
    const pct = gaugePct(u, time);
    const main = Math.min(pct, ATTACK_COST) / MOVE_COST;
    if (main > 0) rr(x, y, width * main, height, 1, pct >= ATTACK_COST ? '#65e6ae' : '#f5b24d');
    const split = x + width * threshold;
    if (pct > ATTACK_COST)
        rr(split, y, (width * (pct - ATTACK_COST)) / MOVE_COST, height, 1, '#73bdff');
    rr(split - 1, y, 2, height, 0, '#132326');
}

function drawCuteStatus(u, pos, time) {
    const p = proj(pos.x, pos.y),
        sc = unitViewScale(pos.y),
        bw = (isBoss(u) ? 68 : 37) * sc,
        bh = 5.5 * sc,
        chargeHeight = (isBoss(u) ? 4 : 2.6) * sc,
        sx = p.x - bw / 2,
        sy = p.y + 1.5 * sc - pos.z;
    const v = isBoss(u) ? actionDisplay(u, time) : null;
    drawElement(u, sx - 8 * sc, sy + 3 * sc, sc);
    rr(sx - 1.5, sy - 1.5, bw + 3, bh + chargeHeight + 5, 2.5, '#182424');
    drawHealth(u, sx, sy, bw, bh, 1.5, viewTeam(u.s) ? '#ff7867' : '#4ae5a4');
    drawGauge(u, time, sx, sy + bh + 2, bw, chargeHeight, v);
    if (v?.cast)
        drawLabel(
            M.strikeIn({ time: secondsLeft(v.remainingMs) }),
            p.x,
            sy - 13 * sc,
            15 * sc,
            '#fff0ce',
            {
                weight: 900,
                stroke: '#561c16',
                strokeWidth: 4,
            },
        );
    drawRank(u, p.x, sy, sc);
}

// Only our own opening roll is knowable. Keep surviving gauges and never sample
// a private opponent lineup. The copy lives only on the public forecast board.
export function forecastActor(u, board) {
    if (S.phase !== 'shop') return u;
    if (
        u.raidFor === localSide ||
        (u.s === localSide && (S.round === 1 || u.deployedRound === S.round))
    ) {
        const counts = countSynergies(board.filter(Boolean), u.s);
        return { ...u, ...openingCharge(u, counts, board) };
    }
    return u;
}
function forecastDelay(u, moving = false) {
    const deadline = moving ? moveReadyAtMs(u) : u.readyAtMs;
    return boundaryMs(Math.max(0, deadline - S.timeMs));
}
function readinessText(delayMs) {
    return delayMs ? M.readyIn({ time: secondsLeft(delayMs) }) : M.readyNow();
}

// Only the visible shop board is passed here. A shield describes geometry,
// not readiness: after the enemy lands, a charging defender might still be busy.
function kingDefense(board) {
    const general = board.find((v) => v?.s === localSide && v.t === 'k');
    if (!general || S.raid) return null;
    const threats = [];
    const guards = new Set();
    for (const enemy of board) {
        if (!enemy || enemy.s === localSide) continue;
        const attack = legal(enemy, board).find((q) => q.v === general);
        if (!attack) continue;
        threats.push({ enemy, via: attack.via });
        for (const guard of guardsAt(enemy, general.x, general.y, board, Infinity))
            guards.add(guard);
    }
    return threats.length ? { general, threats, guards } : null;
}

function defenseOption(before, board, candidate) {
    if (!before) return null;
    const after = kingDefense(board);
    if (!after || after.threats.length < before.threats.length) return 'block';
    return after.guards.has(candidate) ? 'guard' : null;
}

let fieldCache;
export function deploymentOptions(u, b) {
    return deploymentField(u, b)?.options;
}
function deploymentField(u, b) {
    if (S.phase !== 'shop') return null;
    const placing = u && u.x === null && u.s === localSide;
    const sig = JSON.stringify([
        localSide,
        S.matchSeed,
        S.ready[localSide],
        S.round,
        S.timeMs,
        S.augments,
        mergePending,
        u?.id,
        u?.t,
        u?.element,
        u?.star,
        b
            .filter(Boolean)
            .map((v) => [
                v.id,
                v.t,
                v.s,
                v.star,
                v.element,
                v.x,
                v.y,
                v.hp,
                v.readyAtMs,
                v.chargeDurationMs,
                v.deployedRound,
                v.prev,
            ]),
    ]);
    if (fieldCache?.sig === sig) return fieldCache;
    const projected = b.map((actor) => actor && forecastActor(actor, b));
    const defense = S.ready[localSide] ? null : kingDefense(b);
    if (S.ready[localSide] || (!mergePending && !placing))
        return (fieldCache = { sig, projected, defense, options: null });
    const options = [];
    function add(candidate, board) {
        const k = key(candidate.x, candidate.y);
        board[k] = candidate;
        candidate = forecastActor(candidate, board);
        board[k] = candidate;
        const plan = decide(candidate, board, S.timeMs + STEP_MS, STEP_MS);
        // Charging units still have a prospective target on the public board.
        const action = plan.q
            ? readinessText(forecastDelay(candidate, !plan.q.v)) +
              (plan.q.v ? M.attackSuffix() : M.moveSuffix())
            : plan.protecting
              ? M.guard()
              : M.wait();
        const help = mergePending ? null : defenseOption(defense, board, candidate);
        options.push({ candidate, plan, action, help });
    }
    if (mergePending) {
        // Remove the consumed copies before planning with the upgraded ability.
        const remaining = b.map((v) => (v && mergePending.ids.includes(v.id) ? null : v));
        for (const anchor of viewMergeCandidates(mergePending.eligible)) {
            const survivor = { ...anchor, star: anchor.star + 1, act: null };
            survivor.hp = unitStat(survivor, 'hp');
            add(survivor, remaining.slice());
        }
    } else {
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                if (canPlace(u, x, y, b)) add({ ...u, x, y, deployedRound: S.round }, b.slice());
            }
        }
    }
    fieldCache = { sig, projected, options, defense };
    return fieldCache;
}
function drawThreats({ general, threats }) {
    const target = proj(general.x, general.y);
    for (const { enemy, via } of threats) {
        const origin = proj(enemy.x, enemy.y);
        const relay = via && proj(via.x, via.y);
        if (relay) world.line(origin, relay, '#a8332c', 5, [12, 7]);
        world.line(relay || origin, target, '#a8332c', 5, [12, 7]);
        world.disc(origin.x, origin.y, 30, 16, '#b44b3ecc');
    }
    world.disc(target.x, target.y, 33, 17, '#b44b3ecc');
}
function defenseBadge(x, y, block) {
    if (block) {
        rr(x - 11, y - 10, 22, 20, 4, '#70451c', '#fff2b7');
        rr(x - 7, y - 5, 14, 4, 1, '#ffe090');
        rr(x - 7, y + 1, 6, 4, 1, '#ffe090');
        rr(x + 1, y + 1, 6, 4, 1, '#ffe090');
        return;
    }
    ctx.beginPath();
    ctx.moveTo(x, y - 11);
    ctx.lineTo(x + 10, y - 7);
    ctx.lineTo(x + 8, y + 5);
    ctx.lineTo(x, y + 12);
    ctx.lineTo(x - 8, y + 5);
    ctx.lineTo(x - 10, y - 7);
    ctx.closePath();
    ctx.fillStyle = '#216095';
    ctx.fill();
    ctx.strokeStyle = '#effbff';
    ctx.lineWidth = 2;
    ctx.stroke();
    rr(x - 2, y - 6, 4, 12, 1, '#aff5ff');
}
function drawDefenseBadges(defense, options) {
    for (const guard of defense.guards) {
        const p = proj(guard.x, guard.y);
        defenseBadge(p.x + (p.x > CW / 2 ? -24 : 24), p.y - 30, false);
    }
    for (const { candidate, help } of options ?? []) {
        if (!help) continue;
        const p = proj(candidate.x, candidate.y);
        defenseBadge(p.x + (p.x > CW / 2 ? -21 : 21), p.y - 15, help === 'block');
    }
}
function drawForecast({ candidate, plan }) {
    const a = proj(candidate.x, candidate.y);
    for (const ally of plan.protecting ?? []) {
        world.line(a, proj(ally.x, ally.y), '#2777aa', 3, [6, 4]);
    }
    if (!plan.q) {
        world.disc(a.x, a.y, 10, 8, '#3e2e2350');
        world.line({ x: a.x - 4, y: a.y }, { x: a.x + 4, y: a.y }, '#f1f8f1', 7);
        return;
    }
    const t = proj(plan.q.x, plan.q.y);
    const length = Math.hypot(t.x - a.x, t.y - a.y);
    const dx = (t.x - a.x) / length,
        dy = (t.y - a.y) / length;
    const attack = !!plan.q.v;
    const color = attack ? '#126846' : '#775a29';
    const pending = attack && forecastDelay(candidate) > 0;
    const span = pending ? 27 : 19;
    const end = { x: a.x + dx * span, y: a.y + dy * span };
    world.disc(a.x, a.y, 11, 9, attack ? '#287c4ba0' : '#ffec924b');
    if (pending) world.disc(a.x, a.y, 6, 5, '#d0f2b6cc');
    world.line(a, end, attack ? color : '#ffbd61', 5, pending ? [5, 5] : null);
    world.arrow(end.x, end.y, dx, dy, color);
}
function drawForecastKey(candidate) {
    const parts = [
        [M.visibleBasis(), '#fff0a0', 176],
        [readinessText(forecastDelay(candidate)) + M.attackSuffix(), '#78efb2', 150],
        [readinessText(forecastDelay(candidate, true)) + M.moveSuffix(), '#ffda73', 150],
        [M.waitKey(), '#fff0a0'],
        [M.guardKey(), '#90d4ff'],
    ];
    const width = parts.reduce((sum, [, , span = 93]) => sum + span, 0);
    let x = (CW - width) / 2;
    rr(x, CH - 32, width, 29, 7, '#49354afa', '#ffdfa3');
    for (const [label, color, span = 93] of parts) {
        text(label, x + span / 2, CH - 17.5, 20, color, 800);
        x += span;
    }
}
function drawForecastLabel(label) {
    if (viewState.shopFusion) return;
    const width = CW - 2 * (cameraInset + 8);
    const size = Math.min(20, (20 * (width - 20)) / Math.max(1, measureLabel(label, 20, 800)));
    const w = Math.min(width, measureLabel(label, size, 800) + 24);
    rr((CW - w) / 2, CH - 32, w, 29, 7, '#49354afa', '#ffdfa3');
    text(label, CW / 2, CH - 17.5, size, '#fff3ce', 800);
}
let previewCache = { key: null, value: null };
function clearPreview() {
    fieldCache = null;
    previewCache = { key: null, value: null };
}
function previewFor(u, spot = null) {
    if (S.phase !== 'shop' || S.ready[localSide] || mergePending || !isVisible(u) || isBoss(u))
        return null;
    const ghost = u.x === null,
        b = visibleOcc();
    if (ghost && (!spot || !canPlace(u, spot.x, spot.y, b))) return null;
    const sig = JSON.stringify([
        S.round,
        S.matchSeed,
        S.timeMs,
        u.id,
        u.t,
        u.element,
        u.star,
        ghost ? spot : null,
        S.augments[u.s],
        b
            .filter(Boolean)
            .map((v) => [
                v.id,
                v.t,
                v.s,
                v.star,
                v.element,
                v.x,
                v.y,
                v.hp,
                v.readyAtMs,
                v.chargeDurationMs,
                v.deployedRound,
            ]),
    ]);
    if (previewCache.key === sig) return previewCache.value;
    if (ghost) {
        u = { ...u, x: spot.x, y: spot.y, deployedRound: S.round };
        b[key(u.x, u.y)] = u;
    }
    {
        // A candidate affects its allies' opening rolls as well as its own.
        for (let i = 0; i < b.length; i++) if (b[i]) b[i] = forecastActor(b[i], b);
        u = b[key(u.x, u.y)];
        const now = S.timeMs + STEP_MS,
            plans = planActions(b, now, STEP_MS, S.tick + 1, u.id),
            p = plans.get(u.id);
        const delayMs = forecastDelay(u, !!p.q && !p.q.v);
        const hypothetical = { t: 'p', s: 1 - u.s, x: null, y: null, hp: 1, star: 1, dead: false };
        const cover = guardsAt(hypothetical, u.x, u.y, b, now).map((v) => ({ x: v.x, y: v.y }));
        const risk = p.q?.v
            ? guardsAt(u, p.q.x, p.q.y, b, now)
                  .filter((v) => p.kind !== 'attack' || plans.get(v.id)?.kind !== 'attack')
                  .map((v) => ({ x: v.x, y: v.y }))
            : [];
        const prediction = p.q?.v
            ? M.attackForecast({ name: t(TYPES[p.q.v.t].name) })
            : M.moveForecast();
        const label =
            (p.q
                ? readinessText(delayMs) + prediction
                : (delayMs ? M.chargeIn({ time: secondsLeft(delayMs) }) : '') + p.reason) +
            (p.q?.via ? M.steppingStone() : '') +
            (p.q?.screen ? M.screenSuffix({ cell: viewCell(p.q.screen) }) : '') +
            (risk.length ? M.counterRisk() : '');
        const result = {
            ...p,
            x: u.x,
            y: u.y,
            ghost,
            defense: ghost ? kingDefense(b) : null,
            legal: legal(u, b),
            cover,
            risk,
            delayMs,
            label,
        };
        previewCache = { key: sig, value: result };
        return result;
    }
}
// Recheck an open firing line once per simulation tick. The screen can move
// during windup, and a different piece can legally take its place.
const cannonLines = new WeakMap();
function liveScreen(u, board) {
    const a = motion(u.act, S.timeMs);
    if (!a || u.t !== 'c') return null;
    if (a.kind === 'counter' || a.kind === 'counterCapture') return a.screen;
    if (a.kind !== 'attack') return null;
    let line = cannonLines.get(u.act);
    if (line?.tick !== S.tick) {
        const shot = legal(u, board).find((q) => q.x === a.toX && q.y === a.toY);
        line = { tick: S.tick, screen: shot?.screen };
        cannonLines.set(u.act, line);
    }
    return line.screen;
}

function markCannonScreen(screen, label) {
    const p = proj(screen.x, screen.y);
    const sc = unitViewScale(screen.y);
    world.ring(p.x, p.y, 30 * sc, 15 * sc, '#fff0a0');
    const y = p.y - 43 * sc;
    for (const sign of [-1, 1]) {
        const from = { x: p.x + sign * 10, y: y + 6 };
        const tip = { x: p.x, y: y - 2 };
        world.line(from, tip, '#775a29', 9);
        world.line(from, tip, '#ffbd61', 5);
    }
    if (label)
        drawLabel(M.screen(), p.x, y - 16, 19, '#fff1ab', {
            weight: 900,
            stroke: '#55371c',
            strokeWidth: 6,
        });
}
function drawIntent(p, unit) {
    if (!p) return;
    const a = proj(p.x, p.y);
    const color = p.q?.v ? (p.delayMs ? '#126846' : '#a8332c') : '#775a29';
    for (const q of p.legal) {
        const z = proj(q.x, q.y);
        world.disc(z.x, z.y, 6, 4, q.v ? '#b44b3ecc' : '#287c4ba0');
    }
    for (const g of [...(p.cover || []), ...(p.protecting || [])]) {
        const z = proj(g.x, g.y);
        world.line(z, a, '#f1f8f1', 5, [5, 4]);
        world.line(z, a, '#2777aa', 2.7, [5, 4]);
    }
    if (p.q?.v)
        for (const g of p.risk || []) {
            const z = proj(g.x, g.y),
                t = proj(p.q.x, p.q.y);
            world.line(z, t, '#fff1ce', 5, [5, 5]);
            world.line(z, t, '#bc681b', 3, [5, 5]);
        }
    let origin = a;
    const relay = p.q?.via ?? p.q?.screen;
    if (p.q?.screen) markCannonScreen(p.q.screen, true);
    const waypoints = relay ? [relay, p.q] : p.q ? [p.q] : [];
    for (const point of waypoints) {
        const z = proj(point.x, point.y),
            start = origin;
        origin = z;
        if (point === p.q.via) world.ring(z.x, z.y, 29, 18, '#bce8ff', false);
        const dx = z.x - start.x,
            dy = z.y - start.y,
            len = Math.hypot(dx, dy);
        if (len > 1) {
            const ux = dx / len,
                uy = dy / len,
                f = { x: start.x + ux * 20, y: start.y + uy * 20 },
                t = { x: z.x - ux * 17, y: z.y - uy * 17 };
            const dash = p.delayMs ? [7, 7] : null;
            world.line(f, t, '#fff0cf', 6, dash);
            world.line(f, t, color, 3.3, dash);
            world.arrow(t.x, t.y, ux, uy, color);
        }
    }
    if (p.ghost) {
        world.disc(a.x, a.y, 20, 14, '#d1f0ab88');
        world.ghost(a.x, a.y - 8, color);
        text(TYPES[unit.t].glyph, a.x, a.y - 8, 23, color, 900);
    }
}
// Two-syllable callouts leave room for adjacent damage numbers.
const PROC_CAPTION = {
    assault: M.procAssault,
    guardian: M.procGuardian,
    steppingStone: M.procSteppingStone,
    quake: M.procQuake,
    piercing: M.procPiercing,
    breakthrough: M.procBreakthrough,
    locomotive: M.procLocomotive,
    reinforcements: M.procReinforcements,
    judgment: M.procJudgment,
    fragmentation: M.procFragmentation,
};
// Multiple procs from one charging piece share the newest impact position.
// Keep the original events intact for sound, reports and world-space effects.
function combatCaptions(effects) {
    const chains = new Map();
    const hits = [];
    for (const e of effects) {
        if (e.kind === 'augmentProc') {
            const name = PROC_CAPTION[e.augmentId]?.();
            if (!name) continue;
            const previous = chains.get(e.sourceId);
            const caption = previous ? previous.caption + ' → ' + name : name;
            chains.set(e.sourceId, { e, caption });
        } else if (e.text) {
            // FX text is part of the synchronized match snapshot. Localize only its caption.
            const caption = fxCaption(e.text);
            hits.push({ e, caption });
        }
    }
    // Reserve the closest lines for ability names, then critical hits and counters.
    return [
        ...chains.values(),
        ...hits.sort((a, b) => Number(isHeavy(b.e)) - Number(isHeavy(a.e))),
    ];
}
function isHeavy(e) {
    return e.critical || e.kind === 'counter';
}
const labelBounds = [];
function effectLabelY(x, y, halfWidth) {
    for (const offset of [0, -30, 30, -60, 60, -90, 90]) {
        const line = y + offset;
        if (line < 16 || line > CH - 16) continue;
        if (
            labelBounds.some(
                (r) =>
                    Math.abs(x - r.x) < halfWidth + r.halfWidth &&
                    line > r.top - 15 &&
                    line < r.bottom + 15,
            )
        )
            continue;
        labelBounds.push({ x, halfWidth, top: line - 14, bottom: line + 14 });
        return line;
    }
    return clamp(y, 16, CH - 16);
}

function drawCombatCaptions(effects, time) {
    if (!effects.length) return;
    for (const { e, caption } of combatCaptions(effects)) {
        const proc = e.kind === 'augmentProc';
        const gold = e.kind === 'raidGold';
        const heavy = isHeavy(e);
        const f = clamp((time - e.timeMs) / e.lifeMs, 0, 1);
        const p = proj(e.x, e.y);
        const base = proc || heavy || gold ? 22 : 17;
        const pop = heavy || gold ? 5 * Math.sin(Math.PI * Math.min(1, f * 3)) : 0;
        const halfWidth = measureLabel(caption, base + (heavy || gold ? 5 : 0), 900) / 2 + 5;
        const margin = cameraInset + 4 + halfWidth;
        const x = clamp(p.x, margin, CW - margin);
        const lift = gold ? ROW_PX : Math.min(ROW_PX - 20, 52);
        const y = effectLabelY(x, p.y - lift - f * 9, halfWidth);
        const color = proc
            ? '#fff5b9'
            : gold
              ? '#ffdb72'
              : e.critical
                ? '#fff6e4'
                : e.kind === 'counter'
                  ? '#ffcf83'
                  : e.kind === 'hit'
                    ? '#fff0c9'
                    : '#d3f2ff';
        const stroke = proc
            ? viewTeam(e.s)
                ? '#862917'
                : '#17396b'
            : gold
              ? '#5c3516'
              : e.critical
                ? '#aa2d19'
                : heavy
                  ? '#743218'
                  : '#25312b';
        drawLabel(caption, x, y, base + pop, color, {
            weight: 900,
            stroke,
            strokeWidth: proc || heavy ? 6 : 4,
            alpha: Math.min(1, (1 - f) * (proc || heavy ? 3 : 1.6)),
        });
    }
}
const reducedKingMotion = matchMedia('(prefers-reduced-motion: reduce)');
function drawFinalBlow(focus, time, wall) {
    const { finish, progress, ageMs } = focus;
    const attacker = visibleBoard().find((u) => u.id === finish.sourceId);
    const source = S.lastRound.sides[S.winner].units.find((u) => u.id === finish.sourceId);
    const defeated = king(1 - S.winner);
    drawFinalPath(world, finish, attacker, progress);
    // The attacker may already have fallen or left the board after a delayed hit.
    const drawActor = (unit, x, y) => {
        const pos = { x, y, z: 0 };
        if (skinMode === 'cute') drawRig(unit, pos, time + ageMs, wall);
        else drawPiece(unit, pos);
    };
    if (finish.screen) {
        const piece = get(finish.screen.id);
        markCannonScreen(finish.screen, true);
        if (piece && piece.x === finish.screen.x && piece.y === finish.screen.y)
            drawActor(piece, piece.x, piece.y);
    }
    if (attacker) drawActor(attacker, attacker.x, attacker.y);
    drawKingDefeat(world, finish, progress);
    drawActor(defeated, finish.toX, finish.toY);
    const point = proj(finish.toX, finish.toY);
    const caption = M.finalBlow({
        name: t(TYPES[source.t].name),
        star: source.t === 'k' ? 0 : source.star,
    });
    const y = point.y > CH / 2 ? 56 : CH - 84;
    drawLabel(caption, CW / 2, y, 26, '#ffe4a3', {
        weight: 900,
        stroke: '#24150d',
        strokeWidth: 7,
    });
    if (progress >= 0.3) {
        const above = point.y > 120 && finish.fromY !== finish.toY;
        const labelY = above ? point.y - 90 : point.y + 54;
        drawLabel(
            '−' + finish.amount,
            point.x,
            clamp(labelY - 14 * progress, 24, CH - 34),
            34,
            '#fff4d4',
            {
                weight: 900,
                stroke: '#912712',
                strokeWidth: 8,
            },
        );
    }
}
function drawBoard() {
    if (!ctx.beginFrame({ width: CW, height: CH, clearColor: [0, 0, 0, 1] })) return;
    beginLabels();
    ctx.resetTransform();
    world.begin(!!S.raid);
    world.board(skinMode === 'cute', S.phase === 'shop');
    const boss = bossFor(localSide);
    const time = S.phase === 'battle' ? S.timeMs + viewState.offsetMs : S.timeMs;
    const wall = S.phase === 'battle' ? time : viewState.frameTimeMs;
    const effects = visibleEffects();
    const focus = finishFocus();
    if (boss?.act?.cells) drawRaidWarning(world, boss, time);
    const impact =
        boss && effects.findLast((e) => e.kind === 'raidImpact' && e.sourceId === boss.id);
    const recovery = impact ? (1 - clamp((time - impact.timeMs) / 300, 0, 1)) ** 2 : 0;
    // Team identity is displayed in the header; reserve the entire canvas for the board.
    const picked = viewState.shopDrag?.unit ?? get(selection),
        selected = isVisible(picked) ? picked : null,
        b = visibleOcc();
    const guide = viewState.shopDrag?.unit ?? get(placementId) ?? selected;
    const field = deploymentField(guide, b);
    const options = field?.options;
    const merging = viewState.shopDrag?.merge;
    const preview = merging ? null : previewFor(guide, viewState.hover);
    const defense = preview?.ghost ? preview.defense : field?.defense;
    if (defense) drawThreats(defense);
    if (options && mergePending) {
        for (const [i, { candidate }] of options.entries()) {
            const p = proj(candidate.x, candidate.y);
            const scale = unitViewScale(candidate.y);
            world.ring(p.x, p.y, 27 * scale, 15 * scale, MERGE_COLORS[i]);
        }
    } else if (merging) {
        for (const { candidate } of options ?? []) {
            const p = proj(candidate.x, candidate.y);
            world.disc(p.x, p.y, 7, 5, '#287c4ba0');
        }
    } else if (options && !preview) {
        const targets = new Set();
        for (const option of options) {
            drawForecast(option);
            if (option.plan.q?.v) targets.add(option.plan.q.v);
        }
        for (const target of targets) {
            const p = proj(target.x, target.y);
            world.ring(p.x, p.y, 32, 17, '#fff0a0');
        }
    }
    // Mark only the squares offered by the real placement rules. No tutorial-only legality.
    if (options?.length && !merging && !mergePending && guidePlacement()) {
        for (const { candidate } of options) {
            const p = proj(candidate.x, candidate.y);
            const scale = unitViewScale(candidate.y);
            world.ring(p.x, p.y, 15 * scale, 8 * scale, '#fff0a0');
        }
    }
    if (selected && onBoard(selected) && S.phase !== 'end') {
        const p = proj(selected.x, selected.y);
        world.disc(p.x, p.y, 25 + (viewY(selected.y) / 9) * 8, 17, '#ffec924b');
    }
    drawIntent(preview, guide);
    if (viewState.keyCursor && S.phase === 'shop') {
        const p = proj(viewState.keyCursor.x, viewState.keyCursor.y);
        const scale = unitViewScale(viewState.keyCursor.y);
        world.ring(p.x, p.y, 30 * scale, 16 * scale, '#fff0a0');
        world.ring(p.x, p.y, 24 * scale, 12 * scale, '#bce8ff');
    }
    const arr = visibleBoard()
        .map((u) => ({ u, p: visual(u, time) }))
        .sort((a, b) => viewY(a.p.y) - viewY(b.p.y) || viewX(a.p.x) - viewX(b.p.x));
    collectImpactLights(world, effects, time);
    drawImpactEffects(world, effects, time, 'ground');
    drawJudgmentWarning(world, S.judgments, time);
    const general = king(localSide);
    if (S.phase === 'battle' && general && onBoard(general)) {
        for (const { u, p } of arr) {
            if (u.s !== localSide) drawKingAim(world, u.act, p, general);
        }
    }
    for (const { u, p } of arr) {
        if (p.landing > 0 && p.landing < 1) {
            const pos = proj(u.x, u.y);
            world.ring(
                pos.x,
                pos.y,
                15 + p.landing * 20,
                7 + p.landing * 8,
                viewTeam(u.s) ? '#ffb06d' : '#bce8ff',
                false,
                (1 - p.landing) * 0.67,
            );
        }
        if (u.star === 3 && !isBoss(u))
            drawRankAura(world, u, proj(p.x, p.y), unitViewScale(p.y), wall);
        if (S.phase === 'battle' && u.t === 'c') {
            const screen = liveScreen(u, b);
            if (screen) markCannonScreen(screen, false);
        }
        drawAttackMotion(world, u, p, time);
    }
    if (skinMode === 'cute') {
        for (const e of effects)
            if (e.kind === 'death' && e.art) {
                const f = clamp((time - e.timeMs) / 380, 0, 1);
                if (f < 1) drawRig(e.art, { x: e.x, y: e.y, z: 0 }, time, wall, 1 - f, f);
            }
        for (const e of effects) {
            if (e.kind !== 'land') continue;
            const landed = arr.find(({ u }) => u.id === e.sourceId);
            if (landed) landed.p.recovery = (1 - clamp((time - e.timeMs) / e.lifeMs, 0, 1)) ** 2;
        }
        for (const { u, p } of arr)
            drawCutePiece(u, p, time, wall, u === boss ? recovery : p.recovery);
    } else
        for (const { u, p } of arr) {
            if (isBoss(u)) drawCutePiece(u, p, time, wall, u === boss ? recovery : 0);
            else drawPiece(u, p, !focus);
        }
    for (const { u, p } of arr) {
        if (isKingInDanger(u)) {
            drawKingWarning(world, p, viewTeam(u.s), skinMode, wall, reducedKingMotion.matches);
        }
    }
    if (!focus) for (const { u } of arr) drawContactMotion(world, u, time);
    if (focus) drawFinalBlow(focus, time, wall);
    // World-space FX belong to the same ordered sprite pass; UI is emitted after resolve.
    drawFragments(world, S.fragments, time, S.raid ? localSide : null);
    drawImpactEffects(world, effects, time, 'air');
    world.render();
    drawSynergyPulse(ctx, arr, wall);
    labelBounds.length = 0;
    for (const { u, p } of arr) {
        if (focus || p.arriving) continue;
        if (mergePending && !mergePending.eligible.includes(u.id)) continue;
        // The gauge follows the rendered pose, including contact and the return trip.
        const anchor = p;
        if (effects.length) {
            const point = proj(anchor.x, anchor.y);
            const sc = unitViewScale(anchor.y);
            const baseY = point.y - anchor.z;
            labelBounds.push({
                x: point.x,
                halfWidth: (isBoss(u) ? 36 : 22) * sc,
                top:
                    baseY -
                    (isBoss(u) ? 74 : skinMode === 'cute' ? (u.star === 3 ? 52 : 41) : 30) * sc,
                bottom: baseY + (skinMode === 'cute' ? 12 : 24) * sc,
            });
        }
        const shown = field ? field.projected[key(u.x, u.y)] : u;
        if (skinMode === 'cute' || isBoss(u)) drawCuteStatus(shown, anchor, time);
        else drawClassicStatus(shown, anchor, time);
    }
    if (defense) drawDefenseBadges(defense, preview ? null : options);
    if (merging) {
        drawForecastLabel(M.mergeOnDrop());
    } else if (preview) {
        drawForecastLabel((defense ? M.generalThreat() : M.visibleBasisPrefix()) + preview.label);
    } else if (options?.length) {
        if (mergePending) {
            options.forEach(({ candidate }, i) => {
                const cell = viewCell(candidate);
                const point = proj(candidate.x, candidate.y);
                const x = clamp(point.x - 25, cameraInset + 22, CW - cameraInset - 22);
                const y = point.y - 35;
                rr(x - 18, y - 12, 36, 24, 6, MERGE_COLORS[i], '#183530');
                text(cell, x, y, 17, '#142820', 900);
            });
        } else {
            if (defense) {
                drawForecastLabel(
                    M.forecastLegend({
                        attack: readinessText(forecastDelay(options[0].candidate)),
                        move: readinessText(forecastDelay(options[0].candidate, true)),
                    }),
                );
            } else drawForecastKey(options[0].candidate);
        }
    }
    if (defense && !merging && !preview && !options?.length)
        drawForecastLabel(
            M.defenseCounts({ threats: defense.threats.length, guards: defense.guards.size }),
        );
    drawCombatCaptions(effects, time);
    endLabels();
    frameStats = ctx.endFrame();
    if (!$('renderStatus').hidden) $('renderStatus').hidden = true;
}
function drawPiece(u, pos, glyph = true) {
    const p = proj(pos.x, pos.y),
        sc = unitViewScale(pos.y);
    const r = (u.t === 'k' ? 24 : 22) * sc * (1 + 0.065 * (u.star - 1)),
        h = r * 0.7;
    const cy = p.y - 8 * sc - pos.z;
    drawPieceShadow(u, pos, p, 5 * sc, r * 0.93, h * 0.47, '#31261e50');
    drawSelection(u, p, r, h + 4);
    const opacity = mergeOpacity(u);
    world.token(viewTeam(u.s), u.star, u.t === 'k', p.x, cy, sc, opacity);
    if (skinMode === 'symbol') {
        const [n, z, x, y] = ART_EMBLEMS[u.t];
        const scale = 0.4 * sc;
        world.sprite(
            world.get(n + viewTeam(u.s)),
            scale * z,
            0,
            0,
            scale * z,
            p.x + x * scale,
            cy + y * scale,
            opacity,
        );
    } else if (glyph)
        text(
            TYPES[u.t].glyph,
            p.x,
            cy + 1,
            Math.round((u.t === 'k' ? 28 : 25) * sc),
            viewTeam(u.s)
                ? opacity === 1
                    ? '#a03b34'
                    : '#a03b3460'
                : opacity === 1
                  ? '#23684f'
                  : '#23684f60',
            900,
            'center',
            'Georgia, "Noto Serif CJK KR", serif',
        );
}
function drawClassicStatus(u, pos, time) {
    const p = proj(pos.x, pos.y),
        sc = unitViewScale(pos.y);
    const r = (u.t === 'k' ? 24 : 22) * sc * (1 + 0.065 * (u.star - 1)),
        h = r * 0.7;
    const depth = 7 * sc,
        cy = p.y - 8 * sc - pos.z;
    const bw = r * 1.6,
        bh = 5.5 * sc,
        yy = cy - h - 7.5 * sc;
    rr(p.x - bw / 2, yy, bw, bh, 1.8, '#29362d');
    drawHealth(u, p.x - bw / 2, yy, bw, bh, 1.8, viewTeam(u.s) ? '#e56d61' : '#5bc78d');
    drawElement(u, p.x - bw / 2 - 7 * sc, yy + 2 * sc, sc);
    const v = actionDisplay(u, time),
        dw = r * 1.6,
        dh = 3.2 * sc,
        sy = cy + h + depth + 1.7 * sc,
        sx = p.x - dw / 2;
    if (u.star > 1) drawRank(u, p.x, sy, sc);
    rr(sx - 1.9 * sc, sy - 1.5 * sc, dw + 3.8 * sc, dh + 3 * sc, 2.4 * sc, '#152226');
    drawGauge(u, time, sx, sy, dw, dh);
    if (u.act) rr(sx - 0.5, sy - 0.5, dw + 1, dh + 1, 1.6 * sc, null, v.color);
}

export {
    cv,
    CW,
    CH,
    proj,
    visual,
    ART_SCALE,
    ART_RIGS,
    ART_PALETTES,
    ART_ICONS,
    SYMBOL_ICONS,
    artPose,
    skinMode,
    setSkin,
    previewFor,
    clearPreview,
    drawBoard,
    initRenderer,
    renderStats,
};
