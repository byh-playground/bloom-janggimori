import { S, ownUnits, invalidate, ATTACK_COST, MOVE_COST } from './game.js';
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
export function initTutorial() {
    viewState.tutorialActive = new URLSearchParams(location.search).has('tutorial');
    $('tutorialExit').onclick = finishTutorial;
}
export function renderTutorial() {
    if (!viewState.tutorialActive) return;
    const own = ownUnits(0).filter((u) => u.t !== 'k');
    let target = null;
    let label;
    const done = S.round > 1 || S.phase === 'end';
    if (done) {
        target = S.phase === 'end' ? 'again' : 'shop';
        label = M.collectMore();
    } else if (S.phase === 'deploy') {
        label = M.newPieceJoins();
    } else if (S.phase === 'battle') {
        if (S.raid?.[0].done) {
            label = M.waitOpponent();
        } else {
            target = 'cdHud';
            label = M.gaugeCosts({ attack: ATTACK_COST, move: MOVE_COST });
        }
    } else if (own.some((u) => u.x !== null)) {
        target = 'start';
        label = M.startBossBattle();
    } else if (own.length) {
        target = 'board';
        label = M.tapEmptySquare();
    } else {
        target = 'shop';
        label = M.buyPiece();
    }
    if ($('boardHint').textContent !== label) $('boardHint').textContent = label;
    document.querySelectorAll('[data-coach]').forEach((el) => {
        if (el.id !== target) delete el.dataset.coach;
    });
    if (target) $(target).dataset.coach = 'true';
    $('tutorialExit').hidden = false;
    $('tutorialExit').textContent = done ? M.done() : M.skip();
}
