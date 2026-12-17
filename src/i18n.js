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
export const LOCALE = createLocale({
    locales: ['ko', 'en'],
    fallback: 'en',
    storageKey: 'bloom-janggimori:locale',
    isolated: BROWSER && new URLSearchParams(location.search).has('debug'),
    ...(BROWSER
        ? { storage: guardedStorage() }
        : {
              location: { search: '', href: 'http://localhost/' },
              navigator: { languages: [], language: undefined },
              storage: null,
              document: undefined,
          }),
});
