import { createBoot, bindBootProgress, yieldFrame } from '../vendor/boot.js';
import { initSplash } from './splash.js';

initSplash();
const splash = document.getElementById('splash');
const boot = createBoot({
    stages: [
        { id: 'modules', weight: 15 },
        { id: 'audio', weight: 20 },
        { id: 'parts', weight: 20 },
        { id: 'sprites', weight: 25 },
        { id: 'boss', weight: 10 },
        { id: 'scene', weight: 10 },
    ],
});
const unbind = bindBootProgress(boot, {
    progress: document.getElementById('bootProgress'),
    label: document.getElementById('bootStatus'),
    labels: {
        modules: '게임 준비 중',
        audio: '소리 준비 중',
        parts: '기물 불러오는 중',
        sprites: '기물 준비 중',
        boss: '보스 준비 중',
        scene: '전장 준비 중',
    },
    done: '준비 완료',
});
try {
    boot.begin('modules');
    const { prepareGame, enterGame } = await import('./app.js');
    boot.finish('modules');
    await prepareGame(boot);
    boot.complete();
    await yieldFrame();
    enterGame();
    splash.hidden = true;
} catch (error) {
    console.error(error);
    boot.fail(error);
    document.getElementById('bootStatus').textContent =
        '게임을 준비하지 못했어요. 연결과 그래픽 가속을 확인해 주세요.';
    const retry = document.getElementById('bootRetry');
    retry.hidden = false;
    retry.onclick = () => location.reload();
} finally {
    unbind();
}
