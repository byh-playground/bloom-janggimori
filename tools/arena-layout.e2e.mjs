import assert from 'node:assert/strict';

export const ARENA_VIEWPORTS = [
    { width: 390, height: 844 },
    { width: 360, height: 640 },
    { width: 844, height: 390 },
    { width: 1280, height: 720 },
];

export async function measureArena(page, viewport, { candidate = true } = {}) {
    await page.setViewportSize(viewport);
    if (candidate) {
        await page.waitForFunction(() => {
            const board = document.getElementById('board');
            const field = board.parentElement;
            const height = Number(field.dataset.viewHeight);
            const expected = Math.round(
                Math.max(650, Math.min(1000, (field.clientHeight * 760) / field.clientWidth)),
            );
            return height === expected && board.getBoundingClientRect().width > 0;
        });
    }
    await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    return page.evaluate(() => {
        const rect = (el) => {
            if (!el || !el.getClientRects().length) return null;
            const r = el.getBoundingClientRect();
            return {
                x: Math.round(r.x * 10) / 10,
                y: Math.round(r.y * 10) / 10,
                width: Math.round(r.width * 10) / 10,
                height: Math.round(r.height * 10) / 10,
                right: Math.round(r.right * 10) / 10,
                bottom: Math.round(r.bottom * 10) / 10,
            };
        };
        const byId = (id) => rect(document.getElementById(id));
        const board = byId('board');
        const g = window.__game;
        return {
            viewport: [innerWidth, innerHeight],
            board,
            labels: byId('boardLabels'),
            field: rect(document.querySelector('.field')),
            header: rect(document.querySelector('.head')),
            dock: rect(document.querySelector('.side')),
            context: rect(document.querySelector('.arena-context')),
            controls: Object.fromEntries(
                [
                    'hp0',
                    'hp1',
                    'roundLabel',
                    'clock',
                    'synergyBar',
                    'shop',
                    'bench',
                    'start',
                    'speed',
                    'reroll',
                    'lock',
                    'infoBtn',
                    'quickSell',
                ].map((id) => [id, byId(id)]),
            ),
            viewBox: document.getElementById('boardLabels').getAttribute('viewBox'),
            area: Math.round(board.width * board.height),
            scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
            seedState: {
                round: g.state.round,
                tick: g.state.tick,
                phase: g.state.phase,
                augments: g.state.augments[0],
            },
        };
    });
}

function within(rect, viewport) {
    return (
        rect &&
        rect.width > 0 &&
        rect.height > 0 &&
        rect.x >= -1 &&
        rect.y >= -1 &&
        rect.right <= viewport[0] + 1 &&
        rect.bottom <= viewport[1] + 1
    );
}
export function verifyArenaGeometry(sample) {
    const { viewport, board, labels, controls, viewBox } = sample;
    assert.ok(within(board, viewport), 'board must be fully visible');
    assert.ok(
        Math.abs(board.width / board.height - 760 / Number(viewBox.split(' ')[3])) < 0.01,
        'CSS and logical arena aspect match',
    );
    for (const key of ['x', 'y', 'width', 'height']) {
        assert.ok(Math.abs(board[key] - labels[key]) <= 1, 'SVG overlay must match board: ' + key);
    }
    for (const [name, rect] of Object.entries(controls)) {
        assert.ok(within(rect, viewport), name + ' must stay on screen');
        assert.ok(
            rect.right <= board.x + 1 ||
                rect.x >= board.right - 1 ||
                rect.bottom <= board.y + 1 ||
                rect.y >= board.bottom - 1,
            name + ' must not cover the playable board',
        );
    }
    assert.ok(
        sample.scroll[0] <= viewport[0] && sample.scroll[1] <= viewport[1],
        'no document scrolling',
    );
}
export async function verifyArenaLayouts(page) {
    const original = page.viewportSize();
    const before = await page.evaluate(() => JSON.stringify(window.__game.state));
    const samples = [];
    for (const viewport of ARENA_VIEWPORTS) {
        const sample = await measureArena(page, viewport);
        verifyArenaGeometry(sample);
        samples.push({
            viewport: sample.viewport,
            board: sample.board,
            viewBox: sample.viewBox,
            area: sample.area,
        });
    }
    await measureArena(page, original);
    assert.equal(await page.evaluate(() => JSON.stringify(window.__game.state)), before);
    console.log('Arena geometry:', JSON.stringify(samples));
}
