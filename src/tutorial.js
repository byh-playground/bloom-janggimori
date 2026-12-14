import { S, ownUnits } from './game.js';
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
        label = '4/5 게이지가 차면 자동으로 공격·이동·반격합니다.';
    } else if (own.some((u) => u.x !== null)) {
        target = 'start';
        label = '3/5 전투 시작! 상대의 신규 배치는 아직 보이지 않아요.';
    } else if (own.length) {
        target = 'board';
        label = '2/5 대기석 기물을 선택해 빛나는 내 진영에 놓으세요.';
    } else {
        target = 'shop';
        label = '1/5 상점에서 원하는 기물을 구매하세요.';
    }
    if ($('boardHint').textContent !== label) $('boardHint').textContent = label;
    document.querySelectorAll('[data-coach]').forEach((el) => {
        if (el.id !== target) delete el.dataset.coach;
    });
    if (target) $(target).dataset.coach = 'true';
    $('tutorialExit').hidden = false;
    $('tutorialExit').textContent = done ? '완료' : '건너뛰기';
}
