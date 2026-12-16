import { initHome, showCast } from './home.js';
import { $ } from './view-state.js';
import { tutorialCompleted } from './tutorial.js';
import { initPwa } from './pwa-ui.js';
import { initSound } from './sound.js';

const params = new URLSearchParams(location.search);
const showcase = params.has('showcase');
const playing = showcase || params.has('play') || params.has('tutorial');
const screen = $('gameScreen');

if (!showcase) {
    if (window.self === window.top) initPwa();
    void initSound();
}

if (playing) {
    $('mainMenu').hidden = true;
    screen.hidden = false;
    document.body.classList.toggle('showcase-mode', showcase);
    await import('./runtime.js');
    screen.inert = showcase;
    if (showcase && window.frameElement) {
        const { artSVG } = await import('./rig-art.js');
        window.frameElement.dispatchEvent(new CustomEvent('castready', { detail: artSVG }));
    }
} else {
    initHome();
    $('menuVersion').textContent = $('version').textContent.trim();
    $('menuStart').onclick = () => $('modeDialog').showModal();
    $('modeSolo').onclick = () => location.assign(tutorialCompleted() ? '?play=1' : '?tutorial=1');
    $('modeClose').onclick = () => $('modeDialog').close();
    let lobby;
    async function openLobby(options) {
        if ($('modeDialog').open) $('modeDialog').close();
        if (!lobby) {
            const { createOnlineLobby } = await import('./online-lobby.js');
            lobby = createOnlineLobby();
        }
        lobby.open(options);
    }
    $('modeOnline').onclick = () => void openLobby();
    const roomCode = params.get('room');
    if (roomCode || params.has('match')) {
        void openLobby({ code: roomCode ?? '', auto: params.has('match') });
    }
    $('menuTutorial').onclick = () => location.assign('?tutorial=1');
    const mountShowcase = () => {
        if ($('showcaseHost').firstChild) return;
        const frame = document.createElement('iframe');
        frame.addEventListener('castready', (event) => showCast(event.detail), { once: true });
        frame.src = '?showcase=1';
        frame.title = '실제 전투 자동 시연';
        frame.tabIndex = -1;
        frame.setAttribute('aria-hidden', 'true');
        $('showcaseHost').append(frame);
    };
    mountShowcase();
    window.addEventListener('pagehide', () => $('showcaseHost').replaceChildren());
    window.addEventListener('pageshow', mountShowcase);
}
