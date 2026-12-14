import { S, ownUnits, invalidate } from './game.js';
import { $, viewState } from './view-state.js';

const STORAGE_KEY = 'janggimori.tutorial.completed';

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
    $('boardHint').textContent = '병력을 보충하고 상대 장군을 처치하세요.';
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
        label = '5/5 생존 기물은 유지! 병력을 보충하고 장군을 처치하세요.';
    } else if (S.phase === 'deploy') {
        label = '4/5 양쪽의 비밀 배치가 공개되고 기물이 합류합니다.';
    } else if (S.phase === 'battle') {
        target = 'cdHud';
        label = '4/5 첫 라운드는 모두 0%부터 충전! 가득 차면 행동해요.';
    } else if (own.some((u) => u.x !== null)) {
        target = 'start';
        label = '3/5 상대의 움직임을 예상했다면 전투 시작!';
    } else if (own.length) {
        target = 'board';
        label = '2/5 충전 중에는 무방비! 안전한 칸에 배치하세요.';
    } else {
        target = 'shop';
        label = '1/5 같은 속성의 다른 병과를 모으며 기물을 구매하세요.';
    }
    if ($('boardHint').textContent !== label) $('boardHint').textContent = label;
    document.querySelectorAll('[data-coach]').forEach((el) => {
        if (el.id !== target) delete el.dataset.coach;
    });
    if (target) $(target).dataset.coach = 'true';
    $('tutorialExit').hidden = false;
    $('tutorialExit').textContent = done ? '완료' : '건너뛰기';
}
