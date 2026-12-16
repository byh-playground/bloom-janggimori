import { S, ownUnits, invalidate, ATTACK_COST, MOVE_COST } from './game.js';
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
    $('boardHint').textContent = '기물을 더 모아 상대 장군을 쓰러뜨려요.';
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
        label = '5/5 기물을 더 모아요. 4라운드부터 대전이에요.';
    } else if (S.phase === 'deploy') {
        label = '4/5 새 기물이 합류해요';
    } else if (S.phase === 'battle') {
        if (S.raid?.[0].done) {
            label = '4/5 상대 전투가 끝나길 기다려요';
        } else {
            target = 'cdHud';
            label = `4/5 공격 ${ATTACK_COST}% · 이동 ${MOVE_COST}%`;
        }
    } else if (own.some((u) => u.x !== null)) {
        target = 'start';
        label = '3/5 보스전을 시작해요';
    } else if (own.length) {
        target = 'board';
        label = '2/5 내 진영의 빈칸을 눌러요';
    } else {
        target = 'shop';
        label = '1/5 기물을 구매해요';
    }
    if ($('boardHint').textContent !== label) $('boardHint').textContent = label;
    document.querySelectorAll('[data-coach]').forEach((el) => {
        if (el.id !== target) delete el.dataset.coach;
    });
    if (target) $(target).dataset.coach = 'true';
    $('tutorialExit').hidden = false;
    $('tutorialExit').textContent = done ? '완료' : '건너뛰기';
}
