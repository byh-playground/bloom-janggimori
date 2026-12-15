import assert from 'node:assert/strict';

export const ARENA_VIEWPORTS = [
    { width: 390, height: 844 },
    { width: 360, height: 640 },
    { width: 320, height: 568 },
    { width: 667, height: 375 },
    { width: 844, height: 390 },
    { width: 1280, height: 720 },
];

export async function measureArena(page, viewport, { candidate = true } = {}) {
    await page.setViewportSize(viewport);
    if (candidate) {
        await page.waitForFunction(() => {
            const camera = document.getElementById('arenaCamera');
            return (
                camera?.clientWidth > 0 &&
                camera?.clientHeight > 0 &&
                getComputedStyle(camera).getPropertyValue('--camera-width').trim() === '700'
            );
        });
    }
    await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    return page.evaluate(async () => {
        const art = await import('/src/board-art.js');
        const rect = (el) => {
            if (!el || !el.getClientRects().length) return null;
            const r = el.getBoundingClientRect();
            return {
                x: Math.round(r.x * 100) / 100,
                y: Math.round(r.y * 100) / 100,
                width: Math.round(r.width * 100) / 100,
                height: Math.round(r.height * 100) / 100,
                right: Math.round(r.right * 100) / 100,
                bottom: Math.round(r.bottom * 100) / 100,
            };
        };
        const byId = (id) => rect(document.getElementById(id));
        const field = document.querySelector('.field');
        const availableHeight = field.clientHeight - parseFloat(getComputedStyle(field).paddingTop);
        const canvas = byId('board');
        const board = byId('arenaCamera') ?? canvas;
        const viewBox = document.getElementById('boardLabels').getAttribute('viewBox');
        const height = art.CH;
        const scaleX = canvas.width / art.CW;
        const scaleY = canvas.height / height;
        const project = (x, y) => {
            const p = art.proj(x, y);
            return { x: canvas.x + p.x * scaleX, y: canvas.y + p.y * scaleY };
        };
        const points = [];
        for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) points.push(project(x, y));
        const corners = [
            project(-0.45, -0.45),
            project(8.45, -0.45),
            project(-0.45, 9.45),
            project(8.45, 9.45),
        ];
        // Include the raised front rim and its base shadow.
        corners.push(...corners.slice(2).map((p) => ({ x: p.x, y: p.y + 20 * scaleY })));
        const a = project(4, 8);
        const columnPitch = project(5, 8).x - a.x;
        const rowPitch = project(4, 9).y - a.y;
        const pieceDepth = art.unitViewScale(8);
        const g = window.__game;
        // Check glyph bounds, not just the outer button boxes. Long, intentionally
        // elided explanatory hints remain available in the existing detail panel.
        const textIssues = [];
        const blocks = [
            ...document.querySelectorAll(
                '#reroll, #lock, #quickSell, #infoBtn, #tutorialExit, #start, #speed, #gold, .wallet .income, #benchCount, #shop button, #bench button, #synergyBar, #clock, #roundLabel, #hp0, #hp1, #battleGold, #enemyTeam, #myTeam, #onlineReady',
            ),
        ].filter((el) => el.getClientRects().length);
        const overlaps = (a, b) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
        const glyphs = [];
        for (const block of blocks) {
            const box = block.getBoundingClientRect();
            const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
            let node;
            while ((node = walker.nextNode())) {
                if (
                    !node.textContent.trim() ||
                    !node.parentElement?.getClientRects().length ||
                    getComputedStyle(node.parentElement).visibility === 'hidden' ||
                    node.parentElement.closest('.sr-only')
                )
                    continue;
                const range = document.createRange();
                range.selectNodeContents(node);
                for (const bounds of range.getClientRects()) {
                    if (!bounds.width || !bounds.height) continue;
                    const name = block.id || block.className;
                    const item = { name, text: node.textContent.trim(), box: bounds };
                    if (
                        bounds.left < box.left - 2 ||
                        bounds.right > box.right + 2 ||
                        bounds.top < box.top - 2 ||
                        bounds.bottom > box.bottom + 2
                    )
                        textIssues.push({ kind: 'text-outside-control', name, text: item.text });
                    if (
                        bounds.left < -1 ||
                        bounds.right > innerWidth + 1 ||
                        bounds.top < -1 ||
                        bounds.bottom > innerHeight + 1
                    )
                        textIssues.push({ kind: 'text-outside-viewport', name, text: item.text });
                    for (const other of glyphs)
                        if (overlaps(bounds, other.box))
                            textIssues.push({
                                kind: 'text-overlap',
                                a: other.text,
                                b: item.text,
                                controls: [other.name, name],
                            });
                    glyphs.push(item);
                }
            }
        }
        return {
            viewport: [innerWidth, innerHeight],
            board,
            canvas,
            labels: byId('boardLabels'),
            field: rect(field),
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
            viewBox,
            logicalHeight: art.CH,
            idealHeight: Math.min(
                art.MAX_HEIGHT,
                Math.max(art.BOARD_HEIGHT, Math.floor((availableHeight * 700) / field.clientWidth)),
            ),
            textIssues,
            points,
            corners,
            scaleX,
            scaleY,
            columnPitch,
            rowPitch,
            // Actual drawRig root transform, expressed in CSS pixels per authored art unit.
            rigCssScale: 0.407 * pieceDepth * scaleX,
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
function overlap(a, b) {
    return a.x < b.right - 1 && a.right > b.x + 1 && a.y < b.bottom - 1 && a.bottom > b.y + 1;
}
export function verifyArenaGeometry(sample) {
    const { viewport, board, canvas, labels, controls, viewBox, points, corners, scaleX, scaleY } =
        sample;
    assert.deepEqual(
        sample.textIssues,
        [],
        'labels must fit without clipping or overlap at ' + viewport.join('x'),
    );
    assert.ok(within(board, viewport), 'visible camera must be fully on screen');
    assert.equal(viewBox, '0 0 760 ' + sample.logicalHeight, 'projection and text must agree');
    assert.ok(
        Math.abs(sample.logicalHeight - sample.idealHeight) <= 2,
        'board must use available field height',
    );
    if (viewport[0] === 390 && viewport[1] === 844)
        assert.ok(sample.rowPitch > 40, 'portrait rows must extend beyond the compact board');
    assert.ok(Math.abs(scaleX - scaleY) < 0.002, 'camera must scale uniformly');
    for (const key of ['x', 'y', 'width', 'height'])
        assert.ok(
            Math.abs(canvas[key] - labels[key]) <= 1,
            'SVG overlay must match full canvas: ' + key,
        );
    for (const p of [...corners, ...points]) {
        assert.ok(
            p.x >= board.x - 1 &&
                p.x <= board.right + 1 &&
                p.y >= board.y - 1 &&
                p.y <= board.bottom + 1,
            'full wooden rim and all 90 intersections must remain visible',
        );
    }
    for (const [name, rect] of Object.entries(controls)) {
        if (name === 'quickSell' && !rect) continue;
        assert.ok(within(rect, viewport), name + ' must stay on screen');
        if (name === 'synergyBar') {
            for (const p of points) {
                const radius = 12 * scaleX;
                assert.ok(
                    !overlap(rect, {
                        x: p.x - radius,
                        right: p.x + radius,
                        y: p.y - radius,
                        bottom: p.y + radius,
                    }),
                    'side traits must not cover any playable point: ' +
                        JSON.stringify({ viewport, rect, p, radius }),
                );
            }
        } else assert.ok(!overlap(rect, board), name + ' must not cover the visible camera');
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
            canvas: sample.canvas,
            scaleX: sample.scaleX,
            scaleY: sample.scaleY,
            columnPitch: sample.columnPitch,
            rowPitch: sample.rowPitch,
            rigCssScale: sample.rigCssScale,
        });
    }
    await measureArena(page, original);
    assert.equal(await page.evaluate(() => JSON.stringify(window.__game.state)), before);
    console.log('Arena geometry:', JSON.stringify(samples));
}
