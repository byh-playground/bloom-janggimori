import {
    S,
    ownUnits,
    localSide,
    observePresentation,
    invalidate,
    ATTACK_COST,
    MOVE_COST,
} from './game.js';
import { AUGMENT_ROUNDS } from './progression.js';
import { LOCALE } from './i18n.js';
import { $, viewState } from './view-state.js';

const STORAGE_KEY = 'janggimori.tutorial.completed';

const M = LOCALE.messages({
    afterTutorial: {
        ko: '기물을 더 모아 상대 장군을 쓰러뜨려요.',
        en: 'Collect more pieces and bring down the enemy General 將.',
    },
    collectMore: {
        ko: '5/5 기물을 더 모아요. 4라운드부터 대전이에요.',
        en: '5/5 Collect more pieces. Versus battles start in Round 4.',
    },
    newPieceJoins: { ko: '4/5 새 기물이 합류해요', en: '4/5 A new piece joins you' },
    waitOpponent: {
        ko: '4/5 상대 전투가 끝나길 기다려요',
        en: "4/5 Waiting for the opponent's battle to finish",
    },
    gaugeCosts: {
        ko: ({ attack, move }) => `4/5 공격 ${attack}% · 이동 ${move}%`,
        en: ({ attack, move }) => `4/5 Attack ${attack}% · Move ${move}%`,
    },
    startBossBattle: { ko: '3/5 보스전을 시작해요', en: '3/5 Start the Boss Battle' },
    tapEmptySquare: {
        ko: '2/5 내 진영의 빈칸을 눌러요',
        en: '2/5 Tap an empty square in your territory',
    },
    buyPiece: { ko: '1/5 기물을 구매해요', en: '1/5 Buy a piece' },
    done: { ko: '완료', en: 'Done' },
    skip: { ko: '건너뛰기', en: 'Skip' },
});

export function tutorialCompleted() {
    try {
        return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
        return false;
    }
}
function finishTutorial() {
    viewState.tutorialActive = false;
    try {
        localStorage.setItem(STORAGE_KEY, '1');
    } catch {
        // The tutorial is still dismissible when storage is unavailable.
    }
    clearCoach();
    invalidate();
    $('boardHint').textContent = M.afterTutorial();
}
function clearCoach() {
    document.querySelectorAll('[data-coach]').forEach((el) => delete el.dataset.coach);
    $('tutorialExit').hidden = true;
}
// Learn from committed actions, not a round number or the surviving roster.
let lesson = 'buy';
let unsubscribe;
function recordLesson(event) {
    if (!viewState.tutorialActive) return;
    if (event.kind === 'reset') lesson = 'buy';
    if (event.side === localSide) {
        if (lesson === 'buy' && event.kind === 'buy') lesson = 'place';
        else if (lesson === 'place' && event.kind === 'place') lesson = 'start';
    }
    if (event.kind !== 'phase') return;
    if (lesson === 'start' && event.phase === 'battle') lesson = 'watch';
    else if (lesson === 'watch' && (event.phase === 'shop' || event.phase === 'end'))
        lesson = 'done';
}
export function initTutorial() {
    lesson = 'buy';
    unsubscribe?.();
    unsubscribe = observePresentation(recordLesson);
    viewState.tutorialActive = new URLSearchParams(location.search).has('tutorial');
    $('tutorialExit').onclick = finishTutorial;
}
// The opening draft is the introduction to the five board lessons, not a sixth step.
export function isTutorialOpeningDraft() {
    return (
        viewState.tutorialActive &&
        S.phase === 'shop' &&
        S.round === AUGMENT_ROUNDS[0] &&
        S.augmentOffers[localSide].length > 0
    );
}
export function renderTutorial() {
    if (!viewState.tutorialActive) return;
    if (isTutorialOpeningDraft()) {
        clearCoach();
        return;
    }
    let target = null;
    let label;
    const done = lesson === 'done';
    if (done) {
        target = S.phase === 'end' ? 'again' : 'shop';
        label = M.collectMore();
    } else if (lesson === 'start' && S.phase === 'deploy') {
        label = M.newPieceJoins();
    } else if (lesson === 'watch' && S.phase === 'battle') {
        if (S.raid?.[0].done) {
            label = M.waitOpponent();
        } else {
            target = 'cdHud';
            label = M.gaugeCosts({ attack: ATTACK_COST, move: MOVE_COST });
        }
    } else if (S.phase !== 'shop') {
        // The missing action is unavailable now. Leave the normal combat HUD alone.
        label = null;
    } else if (lesson === 'start') {
        target = 'start';
        label = M.startBossBattle();
    } else if (lesson === 'place' && ownUnits(localSide).some((u) => u.x === null)) {
        target = 'board';
        label = M.tapEmptySquare();
    } else {
        target = 'shop';
        label = M.buyPiece();
    }
    if (label && $('boardHint').textContent !== label) $('boardHint').textContent = label;
    document.querySelectorAll('[data-coach]').forEach((el) => {
        if (el.id !== target) delete el.dataset.coach;
    });
    if (target) $(target).dataset.coach = 'true';
    $('tutorialExit').hidden = false;
    $('tutorialExit').textContent = done ? M.done() : M.skip();
}
