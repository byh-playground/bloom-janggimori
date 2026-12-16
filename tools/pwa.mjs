import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { MOTTO, titleMark } from '../src/title-mark.js';
import { buildPwa } from '../vendor/pwa-build.mjs';

const avif = async (path) => 'data:image/avif;base64,' + (await readFile(path)).toString('base64');
const [image, scene] = await Promise.all([
    avif('assets/app-icon.avif'),
    avif('assets/share-art.avif'),
]);
const temporary = await mkdtemp(join(tmpdir(), 'janggimori-pwa-'));
const icon = join(temporary, 'icon.svg');
const share = join(temporary, 'share.svg');
const themeColor = '#79d3ff';

// Each illustration has its own impact point between the scepters.
const general = (x, y, size) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="900" font-family="serif" fill="#442035" stroke="#442035" stroke-width="1.6" stroke-linejoin="round" text-anchor="middle" dominant-baseline="central">將</text>`;

try {
    await writeFile(
        icon,
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><image width="512" height="512" href="${image}"/>${general(261, 218, 56)}</svg>`,
    );
    await writeFile(
        share,
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
        <image width="1200" height="630" preserveAspectRatio="xMidYMid slice" href="${scene}"/>
        ${general(867, 263, 52)}
        <g transform="translate(24 174)">
            ${titleMark().replace('<svg ', '<svg width="548" height="226" ')}
            <text x="274" y="191" fill="white" font-family="sans-serif" text-anchor="middle" font-size="22" font-weight="900">${MOTTO}</text>
        </g>
        </svg>`,
    );
    const result = await buildPwa({
        chromium,
        name: '장기모리',
        shortName: '장기모리',
        description:
            '장기 기물을 모아 내 진영에 놓아 보세요. 기물들이 알아서 싸워요. 상대 장군을 쓰러뜨리면 승리!',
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
