import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { titleMark } from '../src/title-mark.js';
import { buildPwa } from '../vendor/pwa-build.mjs';

const source = await readFile('assets/app-icon.avif');
const image = 'data:image/avif;base64,' + source.toString('base64');
const temporary = await mkdtemp(join(tmpdir(), 'janggimori-pwa-'));
const icon = join(temporary, 'icon.svg');
const share = join(temporary, 'share.svg');
const themeColor = '#79d3ff';

try {
    await writeFile(
        icon,
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><image width="512" height="512" href="${image}"/></svg>`,
    );
    await writeFile(
        share,
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
        <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${themeColor}"/><stop offset="1" stop-color="#fffadb"/></linearGradient></defs>
        <rect width="1200" height="630" fill="url(#sky)"/>
        <circle cx="110" cy="105" r="64" fill="#fff49c"/>
        <path fill="#99e9bc" d="M0 474Q140 300 320 440Q550 290 725 420Q935 325 1200 460V630H0Z"/>
        <path fill="#90da63" d="M0 560Q205 420 570 546Q876 390 1200 526V630H0Z"/>
        <g transform="translate(40 180)">
        ${titleMark().replace('<svg ', '<svg width="634" height="262" ')}
        <text x="317" y="223" fill="white" font-family="sans-serif" text-anchor="middle" font-size="23" font-weight="900">BLOOM · AUTO BATTLER</text></g>
        <rect x="699" y="65" width="478" height="500" rx="98" fill="#fff6d2" stroke="#563c43" stroke-width="10"/>
        <clipPath id="badge"><rect x="715" y="81" width="446" height="468" rx="85"/></clipPath>
        <image x="704" y="81" width="468" height="468" clip-path="url(#badge)" href="${image}"/>
        </svg>`,
    );
    const result = await buildPwa({
        chromium,
        name: '장기모리',
        shortName: '장기모리',
        description:
            '한 수의 배치, 열 초의 전투. 장기 기물을 모아 상대 장군을 쓰러뜨리는 실시간 전략 오토배틀러.',
        lang: 'ko',
        icon,
        share,
        themeColor,
        backgroundColor: themeColor,
        startUrl: './',
        scope: './',
        siteUrl: 'https://byh-playground.github.io/bloom-janggimori/',
        html: 'index.html',
        out: '.',
        check: process.argv.includes('--check'),
    });
    console.log('PWA files:', result);
} finally {
    await rm(temporary, { recursive: true, force: true });
}
