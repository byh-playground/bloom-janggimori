import { initHome, showCast, renderHomeLanguage } from './home.js';
import { LOCALE } from './i18n.js';
import { $, viewState } from './view-state.js';
import { tutorialCompleted } from './tutorial.js';
import { initPwa } from './pwa-ui.js';
import { initSound } from './sound.js';
import { initRenderer } from './render.js';
import { ART_ICONS } from './rig-art.js';
import { initUI, renderUI } from './ui.js';
import { startLocal, updateSimulationLanguage } from './runtime.js';
import { createOnlineLobby } from './online-lobby.js';

let lobby;
// Only go back to a menu created by this document. A refreshed deep link
// can retain history.state even though its previous document is gone.
let hasLocalMenu = false;
function playAddress(mode) {
    const current = new URLSearchParams(location.search);
    const params = new URLSearchParams();
    if (current.has('lang')) params.set('lang', LOCALE.locale);
    if (current.has('debug')) params.set('debug', current.get('debug'));
    if (mode) params.set(mode, '1');
    return location.pathname + (params.size ? '?' + params : '');
}
async function home(rematch = false) {
    if (!rematch && hasLocalMenu && history.state?.localMatch) {
        history.back();
        return;
    }
    history.replaceState(null, '', playAddress(rematch ? 'match' : ''));
    await startLocal(true);
    if (rematch) lobby.open({ auto: true });
}
async function play(mode) {
    hasLocalMenu = true;
    history.pushState({ localMatch: true }, '', playAddress(mode));
    await enterGame();
}
export async function prepareGame(boot) {
    initPwa();
    initHome();
    $('menuVersion').textContent = $('version').textContent.trim();
    await Promise.all([initSound(boot), initRenderer(boot)]);
    boot.begin('scene');
    showCast(ART_ICONS);
    initUI();
    LOCALE.observe((language) => {
        renderHomeLanguage();
        updateSimulationLanguage(language);
        renderUI();
    });
    viewState.returnHome = home;
    lobby = createOnlineLobby();
    $('menuStart').onclick = () => {
        $('modeDialog').showModal();
        $('modeSolo').focus();
    };
    $('modeSolo').onclick = () => play(tutorialCompleted() ? 'play' : 'tutorial');
    $('modeRaid').onclick = () => play('raid');
    $('modeClose').onclick = () => $('modeDialog').close();
    $('modeOnline').onclick = () => {
        $('modeDialog').close();
        lobby.open();
    };
    $('menuTutorial').onclick = () => play('tutorial');
    window.addEventListener('popstate', () => {
        // Returning to a same-document menu must not resurrect the old language URL.
        const address = new URL(location.href);
        if (
            address.searchParams.has('lang') &&
            address.searchParams.get('lang') !== LOCALE.locale
        ) {
            address.searchParams.set('lang', LOCALE.locale);
            history.replaceState(history.state, '', address);
        }
        if (viewState.online) viewState.online.exit();
        else enterGame();
    });
    // Warm the actual board and HUD before revealing either the title or a direct link.
    await enterGame();
    boot.finish('scene');
}

export async function enterGame() {
    const params = new URLSearchParams(location.search);
    const bossMode = params.has('raid');
    const playing = bossMode || params.has('play') || params.has('tutorial');
    if (playing || !document.body.classList.contains('showcase-mode'))
        await startLocal(!playing, bossMode);
    const code = params.get('room');
    if (!playing && (code || params.has('match'))) lobby.open({ code, auto: params.has('match') });
}
