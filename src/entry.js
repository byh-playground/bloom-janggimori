import { $ } from './view-state.js';
import { tutorialCompleted } from './tutorial.js';
import { initPwa } from './pwa-ui.js';

const params = new URLSearchParams(location.search);
const showcase = params.has('showcase');
const playing = showcase || params.has('play') || params.has('tutorial');
const screen = $('gameScreen');

if (!showcase && window.self === window.top) initPwa();

if (playing) {
    $('mainMenu').hidden = true;
    screen.hidden = false;
    document.body.classList.toggle('showcase-mode', showcase);
    await import('./runtime.js');
    screen.inert = showcase;
} else {
    $('menuVersion').textContent = $('version').textContent.trim();
    $('menuStart').onclick = () => location.assign(tutorialCompleted() ? '?play=1' : '?tutorial=1');
    $('menuTutorial').onclick = () => location.assign('?tutorial=1');
    const mountShowcase = () => {
        if ($('showcaseHost').firstChild) return;
        const frame = document.createElement('iframe');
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
