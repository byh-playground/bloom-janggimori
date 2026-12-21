import { createLocale } from '../vendor/i18n.js';

// 페이지 언어의 단일 소유자. 문구는 각 기능 모듈이 TextPair로 소유하고 여기서 푼다.
// Node 도구(tick-rate-study 등)가 game.js를 import할 수 있게 브라우저 전역이 없으면 빈 값을 넘긴다.
const BROWSER = typeof location !== 'undefined';
// 샌드박스 iframe에서는 localStorage 접근 자체가 던질 수 있어 감싸서 넘긴다.
function guardedStorage() {
    try {
        return globalThis.localStorage;
    } catch {
        return null;
    }
}
const options = {
    locales: ['ko', 'en'],
    fallback: 'en',
    storageKey: 'bloom-janggimori:locale',
    isolated:
        BROWSER &&
        (new URLSearchParams(location.search).has('debug') ||
            new URLSearchParams(location.search).has('showcaseDemo')),
    ...(BROWSER
        ? { storage: guardedStorage() }
        : {
              location: { search: '', href: 'http://localhost/' },
              navigator: { languages: [], language: undefined },
              storage: null,
              document: undefined,
          }),
};

const listeners = new Set();
const browserLocale = createLocale(
    BROWSER
        ? {
              ...options,
              location: {
                  get search() {
                      return location.search;
                  },
                  get href() {
                      return location.href;
                  },
                  // GameKit still resolves and persists the locale. Only the page's
                  // navigation port changes: switching language must not remount a match.
                  replace(href) {
                      const language = new URL(href).searchParams.get('lang');
                      try {
                          history.replaceState(history.state, '', href);
                      } catch {
                          // An embedded host may restrict history without restricting rendering.
                      }
                      if (language === activeLocale.locale) return;
                      setLocale(language);
                      for (const listener of listeners) listener(language);
                  },
              },
          }
        : options,
);
let activeLocale = browserLocale;

// Runtime phrases are presentation-only. A dedicated Worker has no saved page locale.
export function setLocale(language) {
    if (language === activeLocale.locale) return;
    activeLocale = createLocale({
        ...options,
        isolated: true,
        location: { search: '?lang=' + language, href: 'http://localhost/?lang=' + language },
        storage: null,
        document: undefined,
    });
}
export const LOCALE = {
    get locale() {
        return activeLocale.locale;
    },
    locales: browserLocale.locales,
    text: (...args) => activeLocale.text(...args),
    messages(table) {
        const messages = browserLocale.messages(table);
        return new Proxy(
            {},
            {
                get(_, name) {
                    const entry = Reflect.get(messages, name);
                    if (typeof name !== 'string' || typeof entry !== 'function') return entry;
                    return (values) => activeLocale.text(table[name], values);
                },
            },
        );
    },
    number: (...args) => activeLocale.number(...args),
    plural: (...args) => activeLocale.plural(...args),
    applyPage: (...args) => activeLocale.applyPage(...args),
    observe(listener) {
        listeners.add(listener);
    },
    choose: browserLocale.choose,
};
