import {
    H,
    S,
    W,
    canPlace,
    get,
    ownUnits,
    placementId,
    selection,
    shopPiece,
    visibleOcc,
    localSide,
    observePresentation,
    invalidate,
} from './game.js';
import { AUGMENT_ROUNDS } from './progression.js';
import { LOCALE } from './i18n.js';
import { $, viewState } from './view-state.js';

const RECOMMENDED_ARMY_SIZE = 3;
const COMPLETION_DURATION_MS = 5000;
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
    recruit: { ko: '병력을 더 모으세요', en: 'Recruit another piece' },
    army: {
        ko: ({ n, total }) => `배치 ${n}/${total}`,
        en: ({ n, total }) => `Deployed ${n}/${total}`,
    },
    start: { ko: '전투 시작을 누르세요', en: 'Start the battle' },
    watch: { ko: '기물이 스스로 싸우는 모습을 보세요', en: 'Watch your pieces fight' },
    doneShop: {
        ko: '첫 전투 완료! 다음 병력을 모으세요',
        en: 'First battle complete! Build your army',
    },
    doneRun: { ko: '첫 전투 완료', en: 'First battle complete' },
    skip: { ko: '건너뛰기', en: 'Skip' },
});

export function tutorialCompleted() {
    try {
        return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
        return false;
    }
}
let completionTimer;
function persistTutorialCompletion() {
    try {
        localStorage.setItem(STORAGE_KEY, '1');
    } catch {
        // The tutorial is still dismissible when storage is unavailable.
    }
    const address = new URL(location.href);
    if (address.searchParams.has('tutorial')) {
        address.searchParams.delete('tutorial');
        address.searchParams.set('play', '1');
        try {
            history.replaceState(history.state, '', address);
        } catch {
            // Embedded games can restrict changes to their address.
        }
    }
}
function cancelCompletion() {
    clearTimeout(completionTimer);
    completionTimer = undefined;
}
function dismissTutorial() {
    cancelCompletion();
    viewState.tutorialActive = false;
    clearCoach();
    invalidate();
    $('boardHint').textContent = M.afterTutorial();
}
function showCompletion() {
    if (completionTimer !== undefined) return;
    persistTutorialCompletion();
    completionTimer = setTimeout(dismissTutorial, COMPLETION_DURATION_MS);
}
function clearCoach() {
    markTarget(null);
    $('tutorialArmy').hidden = true;
    $('tutorialGoal').hidden = true;
    delete $('tutorialGoal').dataset.stage;
    $('tutorialExit').hidden = true;
    $('boardHint').hidden = false;
}
// Only combat and its conclusion are historical; preparation reads the current roster.
let battleLesson;
let unsubscribe;
function recordLesson(event) {
    if (!viewState.tutorialActive) return;
    if (event.kind === 'reset') {
        if (completionTimer !== undefined) dismissTutorial();
        battleLesson = null;
    }
    if (event.kind !== 'phase' || battleLesson === 'done') return;
    if (event.phase === 'deploy' || event.phase === 'battle') battleLesson = 'watch';
    else if (battleLesson === 'watch' && (event.phase === 'shop' || event.phase === 'end'))
        battleLesson = 'done';
}
export function initTutorial(requested = new URLSearchParams(location.search).has('tutorial')) {
    cancelCompletion();
    clearCoach();
    $('tutorialGoal').style.setProperty('--completion-duration', COMPLETION_DURATION_MS + 'ms');
    battleLesson = null;
    unsubscribe?.();
    unsubscribe = observePresentation(recordLesson);
    viewState.tutorialActive = requested;
    $('tutorialExit').onclick = () => {
        persistTutorialCompletion();
        dismissTutorial();
    };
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
// Guidance reads the live board and existing enabled offers; it never gates Start.
const steps = ['buy', 'place', 'start', 'watch', 'done'];
function canDeploy(unit, board) {
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) if (canPlace(unit, x, y, board)) return true;
    return false;
}
function preparationGoal() {
    const roster = ownUnits(localSide).filter((u) => u.t !== 'k');
    const deployed = roster.filter((u) => u.x !== null).length;
    const start = { stage: 'start', caption: M.start(), target: 'start', deployed };
    if (deployed >= RECOMMENDED_ARMY_SIZE) return start;

    const board = visibleOcc();
    const reserve = new Set(
        roster.filter((u) => u.x === null && canDeploy(u, board)).map(({ id }) => id),
    );
    if (reserve.size) {
        const picked = get(placementId) ?? get(selection);
        return reserve.has(picked?.id)
            ? { stage: 'place', caption: M.place(), target: 'board', deployed }
            : {
                  stage: 'place',
                  caption: M.selectBench(),
                  target: 'bench',
                  choices: [...$('bench').querySelectorAll('button[data-u]:enabled')].filter(
                      (button) => reserve.has(Number(button.dataset.u)),
                  ),
                  deployed,
              };
    }
    const offers = [...$('shop').querySelectorAll('.offer[data-i]:enabled:not(.ready)')].filter(
        (button) => {
            const piece = shopPiece(localSide, Number(button.dataset.i));
            return piece && canDeploy(piece, board);
        },
    );
    if (!offers.length) return start;
    return {
        stage: roster.length ? 'place' : 'buy',
        caption: roster.length ? M.recruit() : M.buy(),
        target: 'shop',
        choices: offers.slice(0, 1),
        deployed,
    };
}
function markTarget(target, choices = []) {
    document.querySelectorAll('[data-coach]').forEach((el) => {
        if (el.id !== target) delete el.dataset.coach;
    });
    document.querySelectorAll('[data-coach-choice]').forEach((el) => {
        if (!choices.includes(el)) delete el.dataset.coachChoice;
    });
    if (target) $(target).dataset.coach = 'true';
    for (const button of choices) button.dataset.coachChoice = 'true';
}
export function guidePlacement() {
    return viewState.tutorialActive && $('board').dataset.coach === 'true';
}
export function renderTutorial(contextualHint = false) {
    if (!viewState.tutorialActive) return;
    const goal = $('tutorialGoal');
    const done = battleLesson === 'done';
    if (!done && (S.augmentOffers[localSide].length || contextualHint)) {
        clearCoach();
        return;
    }
    const watching = battleLesson === 'watch' || S.phase === 'deploy' || S.phase === 'battle';
    if (!done && !watching && S.phase !== 'shop') {
        clearCoach();
        return;
    }
    let hint;
    if (done) {
        hint =
            S.phase === 'end'
                ? { stage: 'done', caption: M.doneRun() }
                : { stage: 'done', caption: M.doneShop() };
    } else if (watching) {
        hint = { stage: 'watch', caption: M.watch() };
    } else {
        hint = preparationGoal();
    }
    const count = steps.indexOf(hint.stage) + 1 + '/' + steps.length;
    for (const [id, text] of [
        ['tutorialName', M.title()],
        ['tutorialStep', count],
        [
            'tutorialArmy',
            hint.deployed == null ? '' : M.army({ n: hint.deployed, total: RECOMMENDED_ARMY_SIZE }),
        ],
        ['tutorialAction', hint.caption],
        ['tutorialExit', M.skip()],
    ]) {
        if ($(id).textContent !== text) $(id).textContent = text;
    }
    $('tutorialArmy').hidden = hint.deployed == null;
    $('boardHint').hidden = !done || !contextualHint;
    goal.hidden = false;
    goal.dataset.stage = hint.stage;
    $('tutorialExit').hidden = done;
    markTarget(hint.target, hint.choices);
    if (done) showCompletion();
}
