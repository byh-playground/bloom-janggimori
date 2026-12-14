import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { buildPwa } from '../vendor/pwa-build.mjs';

const source = await readFile('assets/app-icon.avif');
const image = 'data:image/avif;base64,' + source.toString('base64');
const temporary = await mkdtemp(join(tmpdir(), 'janggimori-pwa-'));
const icon = join(temporary, 'icon.svg');
const share = join(temporary, 'share.svg');
const themeColor = '#123e2d';

try {
    await writeFile(
        icon,
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><image width="512" height="512" href="${image}"/></svg>`,
    );
    await writeFile(
        share,
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="${themeColor}"/><image x="570" y="0" width="630" height="630" href="${image}"/><path d="M0 96H570M0 534H570" stroke="#d5a64f" stroke-width="4"/><text x="44" y="265" fill="#f8d78b" font-family="sans-serif" font-size="55" font-weight="800">JANGGIMORI</text><text x="48" y="337" fill="#fff1d0" font-family="sans-serif" font-size="40" font-weight="700">장기모리</text><text x="48" y="405" fill="#b6d2bf" font-family="sans-serif" font-size="22">BLOOM · AUTO BATTLER</text></svg>`,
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
