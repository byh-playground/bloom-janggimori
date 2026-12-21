import { bootCommunityGame } from './community/bridge.js';

// Loading the building must not create the game, a Worker or a matchmaking request.
await bootCommunityGame({
    showcase: {
        src: './?showcaseDemo=1',
        title: { ko: '장기모리 · 자동 전투', en: 'Janggimori · Auto battle' },
        tips: [
            {
                ko: '상점에서 기물을 사서 파란 진영에 놓으세요. 같은 종류와 등급의 기물 세 개가 모이면 합성됩니다.',
                en: 'Buy pieces and place them on the blue side. Three identical pieces of the same rank merge.',
            },
            {
                ko: '장군을 보호하고 상대 장군을 잡으세요. 기물은 장기 이동 규칙에 따라 자동으로 싸웁니다.',
                en: 'Guard your general and defeat the enemy general. Pieces fight automatically using Janggi moves.',
            },
            {
                ko: '혼자라면 AI 대전이나 보스 12연전, 둘이 함께라면 전용 1대1 대전을 즐기세요.',
                en: 'Play the AI or a 12-boss raid solo, or enter together for a private duel.',
            },
        ],
        ready: (win) => win.document.body?.dataset.showcaseReady === 'true',
    },
    actions: [
        { id: 'solo', surface: 'game' },
        { id: 'raid', surface: 'game' },
        { id: 'online', surface: 'game', party: true },
    ],
    async load(connection, importGame) {
        if (
            !connection &&
            window.parent !== window &&
            new URLSearchParams(location.search).get('showcaseDemo') === '1'
        ) {
            document.body.classList.add('showcase-demo');
            const { startPreview } = await import('./preview.js');
            return startPreview();
        }
        const { startGame } = await importGame();
        if (!connection?.signal.aborted) await startGame(connection);
    },
});
