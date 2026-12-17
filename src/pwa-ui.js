import { registerPwa } from '../vendor/pwa.js';
import { LOCALE } from './i18n.js';
import { $ } from './view-state.js';

const M = LOCALE.messages({
    installUnavailable: {
        ko: '지금은 앱을 설치할 수 없어요. 브라우저에서 계속 즐겨 주세요.',
        en: "The app can't be installed right now. Please keep playing in your browser.",
    },
    installHint: {
        ko: '브라우저 메뉴에서 ‘앱 설치’를 누르거나 공유 메뉴에서 ‘홈 화면에 추가’를 눌러 주세요.',
        en: "Tap 'Install app' in your browser menu, or 'Add to Home Screen' in the share menu.",
    },
    installFailed: {
        ko: '브라우저 메뉴에서 ‘홈 화면에 추가’를 눌러 주세요.',
        en: "Please tap 'Add to Home Screen' in your browser menu.",
    },
});

export function initPwa() {
    const button = $('pwaInstall');
    const notice = $('pwaNotice');
    // Embedded hosts (for example the OpenGame jam player) own the frame:
    // a service worker there would cache against the host's deployment and
    // the install prompt cannot work, so skip both. Top-level play (GitHub
    // Pages, installed PWA) is unchanged.
    if (window.top !== window.self) {
        button.hidden = true;
        notice.hidden = true;
        return;
    }
    const display = matchMedia('(display-mode: standalone)');
    const installed = () => display.matches || navigator.standalone === true;
    const setNotice = (message) => {
        notice.textContent = message;
        notice.hidden = !message;
    };
    const sync = () => {
        button.hidden = installed();
        if (installed()) setNotice('');
    };

    const pwa = registerPwa({
        serviceWorker: './sw.js',
        onError(error) {
            console.warn('PWA registration failed:', error);
            if (!installed()) setNotice(M.installUnavailable());
        },
        onInstallable() {
            sync();
        },
    });
    sync();
    display.addEventListener('change', sync);
    window.addEventListener('appinstalled', () => {
        button.hidden = true;
        setNotice('');
    });
    button.onclick = async () => {
        if (!pwa.installable) {
            setNotice(M.installHint());
            return;
        }
        button.disabled = true;
        try {
            const result = await pwa.install();
            if (result === 'accepted') {
                button.hidden = true;
                setNotice('');
            }
        } catch (error) {
            console.warn('PWA install failed:', error);
            setNotice(M.installFailed());
        } finally {
            button.disabled = false;
        }
    };
}
