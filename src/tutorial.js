import {
    S,
    get,
    ownUnits,
    placementId,
    selection,
    localSide,
    observePresentation,
    invalidate,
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
    title: { ko: '첫 전투', en: 'First battle' },
    buy: { ko: '상점에서 기물 하나를 사세요', en: 'Buy a piece from the shop' },
    selectBench: { ko: '대기석의 기물을 고르세요', en: 'Choose a piece from your bench' },
    place: { ko: '내 진영의 빛나는 칸에 놓으세요', en: 'Place it on a marked square' },
    start: { ko: '전투 시작을 누르세요', en: 'Start the battle' },
    watch: { ko: '기물이 스스로 싸우는 모습을 보세요', en: 'Watch your pieces fight' },
    doneShop: {
        ko: '첫 전투 완료! 다음 병력을 모으세요',
        en: 'First battle complete! Build your army',
    },
    doneRun: { ko: '첫 전투 완료', en: 'First battle complete' },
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
    $('tutorialGoal').hidden = true;
    $('tutorialExit').hidden = true;
    $('boardHint').hidden = false;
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
    clearCoach();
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
// The same lesson drives the objective, the control highlight, and the board markers.
const steps = ['buy', 'place', 'start', 'watch', 'done'];
export function guidePlacement() {
    return viewState.tutorialActive && lesson === 'place' && S.phase === 'shop';
}
export function renderTutorial(contextualHint = false) {
    if (!viewState.tutorialActive) return;
    const goal = $('tutorialGoal');
    if (S.augmentOffers[localSide].length || contextualHint) {
        clearCoach();
        return;
    }
    const done = lesson === 'done';
    const observing = lesson === 'watch' || (lesson === 'start' && S.phase === 'deploy');
    const hasBench = lesson === 'place' && ownUnits(localSide).some((u) => u.x === null);
    const stage = observing ? 'watch' : lesson === 'place' && !hasBench ? 'buy' : lesson;
    const pending = get(placementId) ?? get(selection);
    const chooseBench =
        stage === 'place' && !(pending && pending.x === null && pending.s === localSide);
    if (!observing && !done && S.phase !== 'shop') {
        clearCoach();
        return;
    }
    let target = null;
    if (stage === 'buy') target = 'shop';
    if (stage === 'place') target = chooseBench ? 'bench' : 'board';
    if (stage === 'start') target = 'start';
    if (done) target = S.phase === 'end' ? 'again' : 'shop';
    const caption = done
        ? S.phase === 'end'
            ? M.doneRun()
            : M.doneShop()
        : chooseBench
          ? M.selectBench()
          : M[stage]();
    const count = steps.indexOf(stage) + 1 + '/' + steps.length;
    for (const [id, text] of [
        ['tutorialName', M.title()],
        ['tutorialStep', count],
        ['tutorialAction', caption],
        ['tutorialExit', done ? M.done() : M.skip()],
    ]) {
        if ($(id).textContent !== text) $(id).textContent = text;
    }
    $('boardHint').hidden = true;
    goal.hidden = false;
    goal.dataset.stage = stage;
    $('tutorialExit').hidden = false;
    document.querySelectorAll('[data-coach]').forEach((el) => {
        if (el.id !== target) delete el.dataset.coach;
    });
    if (target) $(target).dataset.coach = 'true';
}
