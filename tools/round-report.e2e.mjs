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
    assert.equal(await card.locator('.augment-tier.in-field b').innerText(), '2성');
    assert.match(await card.locator('.augment-tier').last().innerText(), /50%/);
    await page
        .locator('#augmentChoices [data-augment="judgment"] .augment-stock[data-state="empty"]')
        .waitFor();
    assert.match(await page.locator('#augmentRecap').innerText(), /MVP 상 2성 · 가한 피해 100/);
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
    // The purchased earth rook is still on the bench. Locate the water rook
    // through the synergy card without changing the next piece to be placed.
    const placement = await page.evaluate(() => window.__game.selected);
    await page.locator('#synergyBar').click();
    const members = page.locator('#synergyDetail .trait-face');
    assert.equal(await members.count(), 2);
    assert.equal(
        await page.locator('#synergyDetail [data-element="earth"] .trait-face').count(),
        0,
    );
    await page.locator('#synergyDetail [data-element="water"]').click();
    await page.locator('#synergyDialog').waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.__game.selected), placement);
    await page.locator('#infoBtn').click();
    assert.equal(await page.locator('#inspect .piece-stat').count(), 4);
    assert.equal(await page.locator('#inspect .movement-diagram').count(), 1);
    assert.equal(await page.locator('#inspect .augment-tier.in-field').count(), 0);
    await page.locator('#closeDetail').click();
    console.log('Round report, MVP, augment choice and shop:', result);
    // The ninth copy chains two ranks; an unrelated offer stays ordinary.
    await page.evaluate(() => {
        const g = window.__game;
        g.reset(11, false, 4);
        const s = g.state;
        s.units = [
            g.king(0),
            g.king(1),
            g.unit('r', 0, 2, 4, 5, 'earth'),
            g.unit('r', 0, 2, 2, 6, 'fire'),
            g.unit('r', 0, 1, null, null, 'metal'),
            g.unit('r', 0, 1, null, null, 'water'),
        ];
        s.shops[0] = [{ t: 'r', element: 'earth' }, { t: 'h', element: 'earth' }, null, null, null];
        g.renderUI();
    });
    assert.equal(await page.locator('#shop .chain-merge').count(), 1);
    await page.locator('#shop .chain-merge').click();
    await page.locator('#mergeMsg button').first().click();
    assert.equal(
        await page.evaluate(() => window.__game.visibleBoard().find((u) => u.t === 'r').star),
        3,
    );

    // An earlier move reserves the destination and prevents targeting. Otherwise
    // the rook commits first and the pawn can leave on the contact tick.
    const races = await page.evaluate(async () => {
        const g = window.__game;
        const model = await import('/src/game.js');
        return [
            [200, 100],
            [100, 100],
            [100, 200],
            [100, 300],
        ].map(([attack, departure]) => {
            g.reset(11, false, 4);
            const rook = g.unit('r', 0, 1, 2, 4, 'fire');
            const pawn = g.unit('p', 1, 1, 2, 6, 'wood');
            g.state.units = [g.king(0), g.king(1), rook, pawn];
            g.startBattle();
            rook.readyAtMs = attack;
            pawn.readyAtMs = departure - (model.moveReadyAtMs(pawn) - pawn.readyAtMs);
            while (g.state.timeMs < departure) g.step();
            const origin = pawn.x;
            const reserved = model.moveReserved(g.occ(), 3, 6);
            while (g.state.timeMs < 400) g.step();
            const contact = [pawn.x, pawn.hp, pawn.act?.startMs ?? null];
            g.step();
            g.step();
            return [origin, reserved, ...contact, pawn.x, pawn.hp];
        });
    });
    assert.deepEqual(races, [
        [2, true, 3, 100, null, 3, 100],
        [2, false, 2, 60, 400, 3, 60],
        [2, false, 2, 60, 400, 3, 60],
        [2, false, 2, 60, 400, 3, 60],
    ]);

    // The firing screen can change while charging. Report the one actually crossed.
    const shot = await page.evaluate(() => {
        const g = window.__game;
        g.reset(11, false, 4);
        const s = g.state;
        const cannon = g.unit('c', 0, 2, 4, 6, 'fire');
        const screen = g.unit('p', 0, 1, 4, 4, 'wood');
        const other = g.unit('p', 0, 1, 5, 3, 'earth');
        s.units = [g.king(0), g.king(1), cannon, screen, other];
        g.king(1).hp = 60;
        const initial = g.previewFor(cannon).q.screen.id;
        g.startBattle();
        for (const u of s.units) u.readyAtMs = u === cannon ? 100 : 40000;
        g.step();
        screen.x = 3;
        other.x = 4;
        while (s.phase === 'battle' && s.tick < 20) g.step();
        return [
            initial === screen.id,
            s.lastRound.finish.screen.id === other.id,
            s.lastRound.finish.amount,
        ];
    });
    assert.deepEqual(shot, [true, true, 60]);
    // The largest hit and the final hit belong to different rooks. The latter
    // must only receive credit for the 25 remaining HP.
    await page.evaluate(() => {
        const g = window.__game;
        g.reset(11, false, 4);
        const s = g.state;
        g.king(0).hp = 185;
        const first = g.unit('r', 1, 3, 4, 4, 'fire');
        const last = g.unit('r', 1, 1, 8, 8, 'wood');
        s.units = [g.king(0), g.king(1), first, last];
        g.startBattle();
        for (const u of s.units) u.readyAtMs = 40000;
        first.readyAtMs = 100;
        last.readyAtMs = 1100;
        g.step();
        first.readyAtMs = 40000;
        while (s.phase === 'battle' && s.tick < 35) g.step();
        g.renderUI();
    });
    assert.equal(await page.evaluate(() => window.__game.state.lastRound.finish.amount), 25);
    await page.locator('#resultDefense').waitFor({ state: 'visible' });
    const portrait = page.locator('.result-general img');
    assert.equal(await portrait.count(), 1);
    assert.equal(await page.locator('.result-general svg').count(), 0);
    assert.equal(
        await portrait.evaluate(async (image) => {
            await image.decode();
            return image.src.startsWith('data:image/png;');
        }),
        true,
    );
    console.log('PNG-only result portrait: 1, SVG: 0');
    assert.match(await page.locator('#resultDefense').innerText(), /결정타 · 적 차 1성 .*I2/);
    await page.locator('#endReport').click();
    const defense = await page.locator('.defense-report').innerText();
    assert.match(defense, /적 차 3성 .*E6.*160/);
    assert.match(defense, /장군 피격 2회/);
    assert.match(defense, /장군 체력 185 → 0/);
    await page.locator('#closeReport').click();
}
