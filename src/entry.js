import { createBoot, bindBootProgress, yieldFrame } from '../vendor/boot.js';
import { LOCALE } from './i18n.js';
import { initSplash } from './splash.js';

const PAGE = LOCALE.messages({
    documentTitle: {
        ko: '장기모리 · 자동 전투 장기 게임',
        en: 'Janggimori · Auto-Battle Janggi Game',
    },
    bootProgressLabel: { ko: '게임 준비 진행률', en: 'Game loading progress' },
    bootPreparing: { ko: '게임 준비 중', en: 'Preparing game' },
    bootRetry: { ko: '다시 시도', en: 'Try Again' },
    mainScreenLabel: { ko: '메인 화면', en: 'Main screen' },
    gameTitle: { ko: '장기모리', en: 'Janggimori' },
    menuStart: { ko: '게임 시작', en: 'Start Game' },
    menuTutorial: { ko: '튜토리얼', en: 'Tutorial' },
    menuKeys: {
        ko: '키보드: 방향키 선택 · Enter 확인 · Esc 닫기',
        en: 'Keyboard: Arrows to choose · Enter to confirm · Esc to close',
    },
    keyHints: {
        ko: '1–5 구매 · Q/E 대기석 · 방향키 커서 · Enter 배치 · R 리롤 · X 판매 · Space 전투 시작',
        en: '1–5 Buy · Q/E Bench · Arrows Cursor · Enter Deploy · R Reroll · X Sell · Space Battle',
    },
    pwaInstall: { ko: '앱 설치', en: 'Install App' },
    settings: { ko: '설정', en: 'Settings' },
    myTeam: { ko: '초 · 나', en: 'Cho · You' },
    roundOne: { ko: '1라운드', en: 'Round 1' },
    deploy: { ko: '배치', en: 'Deploy' },
    enemyTeam: { ko: '한 · AI', en: 'Han · AI' },
    gameMenuLabel: { ko: '게임 메뉴', en: 'Game menu' },
    menu: { ko: '메뉴', en: 'Menu' },
    changeGraphics: { ko: '그래픽 변경', en: 'Change graphics' },
    characters: { ko: '캐릭터', en: 'Characters' },
    previousBattleLog: { ko: '이전 전투 기록', en: 'Previous Battle Log' },
    piecesAndRules: { ko: '기물과 규칙', en: 'Pieces & Rules' },
    mainMenu: { ko: '메인으로', en: 'Main Menu' },
    boardLabel: {
        ko: '장기판: 대기석에서 기물을 고른 뒤 내 진영의 빈칸을 눌러 주세요',
        en: 'Janggi board: choose a piece from the bench, then tap an empty square in your territory',
    },
    synergyBarLabel: {
        ko: '오행 시너지와 증강 상세',
        en: 'Five Elements synergy and augment details',
    },
    battleLog: { ko: '전투 기록', en: 'Battle Log' },
    preparingGraphics: { ko: '그래픽 준비 중…', en: 'Preparing graphics…' },
    skipFinishingBlow: { ko: '결정타 연출 건너뛰기', en: 'Skip finishing blow' },
    victory: { ko: '승리', en: 'Victory' },
    finalBattleLog: { ko: '마지막 전투 기록', en: 'Final Battle Log' },
    playAgain: { ko: '다시 시작', en: 'Play Again' },
    pieceInfo: { ko: '기물 정보', en: 'Piece Info' },
    closePieceInfo: { ko: '기물 정보 닫기', en: 'Close piece info' },
    close: { ko: '닫기', en: 'Close' },
    dockLabel: { ko: '배치 및 상점', en: 'Placement & Shop' },
    actionGaugeLabel: { ko: '행동 게이지', en: 'Action gauge' },
    action: { ko: '행동', en: 'Action' },
    oneMove: { ko: '한 수', en: 'One Move' },
    chargeAmount: { ko: '충전량 표시', en: 'Charge' },
    boardHint: {
        ko: '기물을 사서 내 진영에 놓아 보세요.',
        en: 'Buy pieces and place them in your territory.',
    },
    skip: { ko: '건너뛰기', en: 'Skip' },
    sell: { ko: '판매', en: 'Sell' },
    income: { ko: '수입', en: 'Income' },
    bench: { ko: '대기석', en: 'Bench' },
    reroll: { ko: '리롤 2G', en: 'Reroll 2G' },
    lock: { ko: '잠금', en: 'Lock' },
    mergeChoiceLabel: {
        ko: '합성 후 남길 위치 선택',
        en: 'Choose which position to keep after merging',
    },
    shop: { ko: '상점', en: 'Shop' },
    startBattle: { ko: '전투 시작', en: 'Start Battle' },
    toShop: { ko: '상점으로', en: 'Back to Shop' },
    tacticalAugment: { ko: '전술 증강', en: 'Tactical Augment' },
    augmentPrompt: {
        ko: '하나를 고르세요.',
        en: 'Choose one.',
    },
    exitToMainMenu: { ko: '메인으로 나가기', en: 'Exit to Main Menu' },
    fiveElementsSynergy: { ko: '오행 시너지', en: 'Five Elements Synergy' },
    selectedAugments: { ko: '선택한 증강', en: 'Selected Augments' },
    ok: { ko: '확인', en: 'OK' },
    modeTitle: { ko: '어떻게 즐길까요?', en: 'How would you like to play?' },
    vsAi: { ko: 'AI 대전', en: 'VS AI' },
    vsAiCaption: { ko: '혼자서 차근차근', en: 'Learn at your own pace, solo' },
    onlineVersus: { ko: '1대1 온라인 대전', en: '1v1 Online Versus' },
    onlineVersusCaption: {
        ko: '자동 매칭 또는 친구와 대전',
        en: 'Auto-match or play against a friend',
    },
    bossRaid: { ko: '보스 레이드', en: 'Boss Raid' },
    bossRaidCaption: { ko: '12연전 · 보스당 30초', en: '12 battles · 30s per boss' },
    versusOneOnOne: { ko: '1대1 대전', en: '1v1 Versus' },
    onlineLobbyStatus: {
        ko: '대전 상대를 찾는 방법을 골라 주세요.',
        en: 'Choose how to find an opponent.',
    },
    autoMatch: { ko: '자동 매칭', en: 'Auto-match' },
    createFriendRoom: { ko: '친구 초대 방 만들기', en: 'Create a room to invite a friend' },
    roomCodePlaceholder: { ko: '4자리 방 코드', en: '4-digit room code' },
    friendRoomCodeLabel: { ko: '친구 방 코드', en: "Friend's room code" },
    join: { ko: '참가', en: 'Join' },
    copyInviteLink: { ko: '초대 링크 복사', en: 'Copy invite link' },
    inviteLinkLabel: { ko: '초대 링크', en: 'Invite link' },
    checkingConnection: { ko: '연결 확인 중', en: 'Checking connection' },
    findNewOpponent: { ko: '새 상대 찾기', en: 'Find a new opponent' },
    copyConnectionInfo: { ko: '연결 정보 복사', en: 'Copy connection info' },
    connectionInfoLabel: { ko: '연결 정보', en: 'Connection info' },
    movementGuideTitle: { ko: '기물 이동 한눈에 보기', en: 'Piece Movement at a Glance' },
    legendMine: { ko: '내 기물', en: 'My piece' },
    legendMovable: { ko: '이동 가능', en: 'Can move' },
    legendScreen: { ko: '포 발판', en: 'Cannon screen' },
    legendAttackable: { ko: '공격 가능', en: 'Can attack' },
    guideGoalLabel: { ko: '목표', en: 'Goal' },
    guideShopLabel: { ko: '상점', en: 'Shop' },
    guideShopText: {
        ko: '탭해서 구매 · 길게 눌러 정보 확인 · 끌어서 배치',
        en: 'Tap to buy · Long-press for info · Drag to deploy',
    },
    guideGrowthLabel: { ko: '성장', en: 'Growth' },
    guideGrowthText: {
        ko: '종류와 등급이 같은 기물 3기를 모으면 합성돼요.',
        en: 'Collect 3 pieces of the same type and star level to merge them.',
    },
    guideSynergyLabel: { ko: '오행', en: 'Five Elements' },
    guideBattleLabel: { ko: '전투', en: 'Battle' },
    preparingSound: { ko: '소리 준비 중…', en: 'Preparing sound…' },
    sound: { ko: '사운드', en: 'Sound' },
    masterVolume: { ko: '전체 음량', en: 'Master volume' },
    backgroundMusic: { ko: '배경 음악', en: 'Background music' },
    soundEffects: { ko: '효과음', en: 'Sound effects' },
    mute: { ko: '음소거', en: 'Mute' },
    bootAudio: { ko: '소리 준비 중', en: 'Preparing sound' },
    bootParts: { ko: '기물 그림 불러오는 중', en: 'Loading piece art' },
    bootSprites: { ko: '기물 조립 중', en: 'Assembling pieces' },
    bootBoss: { ko: '보스 준비 중', en: 'Preparing boss' },
    bootScene: { ko: '전장 준비 중', en: 'Preparing battlefield' },
    bootDone: { ko: '준비 완료', en: 'Ready' },
    bootWebglError: {
        ko: '게임 화면을 열 수 없어요. 브라우저에서 그래픽 가속을 켜거나 WebGL 2를 지원하는 브라우저로 열어 주세요.',
        en: 'Could not open the game screen. Turn on graphics acceleration in your browser, or open this in a browser that supports WebGL 2.',
    },
    bootLoadError: {
        ko: '게임을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.',
        en: 'Could not load the game. Check your internet connection and try again.',
    },
});

function applyLanguage() {
    LOCALE.applyPage(document, PAGE);
    document.title = PAGE.documentTitle();
}
export async function startGame(connection) {
    applyLanguage();
    LOCALE.observe(applyLanguage);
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
            modules: PAGE.bootPreparing(),
            audio: PAGE.bootAudio(),
            parts: PAGE.bootParts(),
            sprites: PAGE.bootSprites(),
            boss: PAGE.bootBoss(),
            scene: PAGE.bootScene(),
        },
        done: PAGE.bootDone(),
    });
    try {
        boot.begin('modules');
        const { prepareGame } = await import('./app.js');
        boot.finish('modules');
        await prepareGame(boot, connection);
        boot.complete();
        await yieldFrame();
        splash.hidden = true;
        if (connection && !connection.party) connection.ready();
    } catch (error) {
        if (connection) {
            if (!connection.signal.aborted) throw error;
            return;
        }
        console.error(error);
        boot.fail(error);
        document.getElementById('bootStatus').textContent =
            error.message === 'WebGL 2 required' ? PAGE.bootWebglError() : PAGE.bootLoadError();
        const retry = document.getElementById('bootRetry');
        retry.hidden = false;
        retry.onclick = () => location.reload();
    } finally {
        unbind();
    }
}
