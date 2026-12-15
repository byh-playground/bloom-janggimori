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
        label = '5/5 생존 기물은 돌아와요! 병력을 보충하고 4라운드부터 상대 장군에 도전하세요.';
    } else if (S.phase === 'deploy') {
        label = '4/5 보스는 그대로 있고 새로 배치한 기물이 합류합니다.';
    } else if (S.phase === 'battle') {
        if (S.raid?.[0].done) {
            label = '4/5 내 레이드 종료! 상대 전투가 끝나면 병력이 돌아와요.';
        } else {
            target = 'cdHud';
            label = '4/5 보스 공격을 피하고 체력을 20%씩 깎아 골드를 얻어요.';
        }
    } else if (own.some((u) => u.x !== null)) {
        target = 'start';
        label = '3/5 안전하게 배치했다면 보스 레이드 시작!';
    } else if (own.length) {
        target = 'board';
        label = '2/5 보스 위치를 보고 안전한 칸에 배치하세요.';
    } else {
        target = 'shop';
        label = '1/5 같은 속성의 기물을 모으며 기물을 구매하세요.';
    }
    if ($('boardHint').textContent !== label) $('boardHint').textContent = label;
    document.querySelectorAll('[data-coach]').forEach((el) => {
        if (el.id !== target) delete el.dataset.coach;
    });
    if (target) $(target).dataset.coach = 'true';
    $('tutorialExit').hidden = false;
    $('tutorialExit').textContent = done ? '완료' : '건너뛰기';
}
