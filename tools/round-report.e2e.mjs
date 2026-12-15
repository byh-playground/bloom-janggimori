import assert from 'node:assert/strict';

// Finish a controlled PvP fight, compare upgrade choices, inspect the result,
// then complete the purchase without losing the previous battle's numbers.
export async function verifyRoundReport(page) {
    const result = await page.evaluate(() => {
        const g = window.__game;
        g.reset(1, false, 4);
        const s = g.state;
        s.augments = [['quake'], []];
        const elephant = g.unit('e', 0, 2, 2, 6, 'fire');
        const rook = g.unit('r', 0, 2, 6, 6, 'water');
        const opponent = g.unit('e', 1, 1, 4, 3, 'earth');
        const pawn = g.unit('p', 1, 1, 5, 3, 'wood');
        pawn.hp = 30;
        s.units = [g.king(0), g.king(1), elephant, rook, opponent, pawn];
        g.startBattle();
        for (const u of s.units) u.readyAtMs = 40000;
        opponent.shield = 10;
        elephant.readyAtMs = 100;
        g.step();
        elephant.readyAtMs = 40000;
        let flashes = 0;
        while (s.phase === 'battle' && s.tick < 110) {
            g.step();
            flashes += s.fx.filter(
                (e) => e.kind === 'augmentProc' && e.augmentId === 'quake' && e.timeMs === s.timeMs,
            ).length;
        }
        s.shops[0][0] = { t: 'r', element: 'earth' };
        g.renderUI();
        const team = s.lastRound.sides[0];
        const row = team.units.find((u) => u.id === elephant.id);
        return [s.round, team.kills, team.losses, row.dealt, row.procs.quake, flashes];
    });
    // Direct hit after shield (70) plus splash limited by remaining HP (30).
    assert.deepEqual(result, [5, 1, 0, 100, 1, 1]);
    const card = page.locator('#augmentChoices [data-augment="locomotive"]');
    await card.locator('.augment-stock[data-state="active"]').waitFor();
    await page
        .locator('#augmentChoices [data-augment="judgment"] .augment-stock[data-state="empty"]')
        .waitFor();
    assert.match(await page.locator('#augmentRecap').innerText(), /MVP 상 2성 · 피해 100/);
    await page.locator('#augmentRecap').click();
    await page.locator('#roundReport').waitFor({ state: 'visible' });
    assert.match(await page.locator('#reportTotal').textContent(), /100/);
    assert.equal(await page.locator('.report-row').count(), 3);
    assert.match(await page.locator('.report-row[open] .report-info').innerText(), /대지 강타 1회/);
    assert.match(await page.locator('.report-row').first().textContent(), /MVP/);
    await page.locator('[data-metric="procs"]').click();
    await page.locator('.report-row summary').first().click();
    assert.match(await page.locator('.report-row[open] .report-info').innerText(), /대지 강타 1회/);
    await page.locator('#returnReport').click();
    await card.click();
    await page.locator('#shop .offer.augmented[data-i="0"] .shop-augment').waitFor();
    await page.locator('#roundRecap').click();
    assert.match(await page.locator('#reportTotal').textContent(), /100/);
    await page.locator('#closeReport').click();
    await page.locator('#shop [data-i="0"]').click();
    await page.locator('#bench .slot.augmented').waitFor();
    console.log('Round report, MVP, augment choice and shop:', result);
}
