import assert from 'node:assert/strict';

function readRun() {
    const { state, hostMode } = window.__game;
    return {
        hostMode,
        seed: state.matchSeed,
        tick: state.tick,
        round: state.round,
        phase: state.phase,
        gold: state.gold,
        units: state.units.map(({ id, t, x, y, hp }) => [id, t, x, y, hp]),
    };
}

async function checkShopAndRecap(page) {
    // A projected round number can advance before its visible report is laid out.
    await page.locator('#roundRecap').waitFor({ state: 'visible' });
    const geometry = await page.evaluate(() => {
        const recap = document.getElementById('roundRecap');
        const hint = document.querySelector('.arena-context .boardhint');
        const cards = Array.from(document.querySelectorAll('.offer:not(.sold)')).map((card) => {
            const name = card.querySelector('.offername');
            const cost = card.querySelector('.coinlabel');
            const cardBox = card.getBoundingClientRect();
            const nameBox = name.getBoundingClientRect();
            const costBox = cost.getBoundingClientRect();
            return {
                name: name.textContent,
                separate: nameBox.bottom <= costBox.top + 1,
                fits:
                    name.scrollWidth <= name.clientWidth + 1 &&
                    nameBox.left >= cardBox.left - 1 &&
                    nameBox.right <= cardBox.right + 1,
            };
        });
        return {
            cards,
            recapVisible: !recap.hidden,
            recapBox: recap.getBoundingClientRect().toJSON(),
            hintBox: hint.getBoundingClientRect().toJSON(),
            recapClear:
                recap.getBoundingClientRect().bottom <= hint.getBoundingClientRect().top + 1,
            duplicateHidden: document.getElementById('fieldReport').hidden,
        };
    });
    assert.equal(geometry.cards.length, 5);
    for (const card of geometry.cards) assert.ok(card.separate && card.fits, JSON.stringify(card));
    assert.ok(
        geometry.recapVisible && geometry.recapClear && geometry.duplicateHidden,
        JSON.stringify(geometry),
    );
}

function waitForShop(page, round) {
    return page.waitForFunction((expected) => {
        const state = window.__game.state;
        return state.phase === 'shop' && state.round === expected;
    }, round);
}

async function verifyNextPlacementGuide(page) {
    const previous = await page.evaluate(
        () => window.__game.state.units.find((u) => u.s === 0 && u.t !== 'k' && u.x !== null).id,
    );
    await page.locator('#shop button[data-i="1"]:enabled').click();
    const newId = await page.waitForFunction(
        () => window.__game.state.units.find((u) => u.s === 0 && u.x === null)?.id,
    );
    const next = await newId.jsonValue();
    const guide = await page.evaluate(async () => {
        const game = await import('./src/game.js');
        const { deploymentOptions } = await import('./src/render.js');
        return {
            picked: game.selection,
            pending: game.placementId,
            options: deploymentOptions(game.get(game.selection), game.visibleOcc())?.length ?? 0,
        };
    });
    assert.equal(
        guide.picked,
        next,
        'A confirmed purchase must replace the old placement selection',
    );
    assert.equal(guide.pending, next);
    assert.ok(guide.options > 0, 'The selected bench piece must have real board guide options');

    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await page.waitForFunction(
        ([before, placed]) =>
            [before, placed].every((id) =>
                window.__game.state.units.some((u) => u.id === id && u.x !== null),
            ),
        [previous, next],
    );
    const remaining = await page.evaluate(async () => {
        const { selection, placementId } = await import('./src/game.js');
        return { selection, placementId };
    });
    assert.deepEqual(remaining, { selection: null, placementId: null });
    console.log(
        '390×844 extra purchase: old selection replaced, legal guide visible, second place',
    );
}

export async function verifyLocaleAndLayout(browser, pages) {
    const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        locale: 'en-US',
        reducedMotion: 'reduce',
    });
    try {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(pages + '?lang=ko', { waitUntil: 'commit' });
        await page.locator('#splash').waitFor({ state: 'hidden' });
        await page.keyboard.press('1');
        await page.locator('#modeDialog').waitFor({ state: 'visible' });
        await page.keyboard.press('1');
        await page.locator('#augmentDialog').waitFor({ state: 'visible' });
        assert.match(await page.locator('#augmentTitle').innerText(), /튜토리얼/);
        assert.equal(await page.locator('#shop[data-coach]').count(), 0);
        const augments = page.locator('#augmentChoices [data-augment]');
        assert.equal(await augments.count(), 3);
        // The first random choice can be Emergency Rescue, which puts a piece on the
        // bench and correctly replaces the round recap with a placement prompt.
        // Use the guaranteed opening combat choice to keep this a recap scenario.
        const opening = await augments.evaluateAll((cards) =>
            cards.findIndex((card) => ['recruits', 'opening'].includes(card.dataset.augment)),
        );
        assert.ok(opening >= 0);
        assert.equal(await page.locator('#augmentChoices [data-state="empty"]').count(), 0);
        await page.keyboard.press(String(opening + 1));
        await page.locator('#augmentDialog').waitFor({ state: 'hidden' });
        await page.locator('#shop[data-coach]').waitFor({ state: 'visible' });
        assert.match(await page.locator('#tutorialStep').textContent(), /1\/5/);
        assert.match(await page.locator('#tutorialArmy').innerText(), /0\/3/);
        const recommended = page.locator('#shop .offer[data-coach-choice]:enabled:not(.ready)');
        assert.equal(await recommended.count(), 1);
        await page.keyboard.press('1');
        const sold = page.locator('.offer.sold').first();
        assert.equal(await sold.getAttribute('aria-label'), '구매 완료');
        assert.equal(await sold.textContent(), '✓');
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() =>
            window.__game.state.units.some(
                (unit) => unit.s === 0 && unit.t !== 'k' && unit.x != null,
            ),
        );
        await page.waitForFunction(() =>
            document.getElementById('tutorialArmy').textContent.endsWith('1/3'),
        );
        await verifyNextPlacementGuide(page);
        await page.keyboard.press('KeyF');
        await page.keyboard.press('KeyF');
        // Three pieces are recommended, not a precondition for starting.
        await page.waitForFunction(() =>
            document.getElementById('tutorialArmy').textContent.endsWith('2/3'),
        );
        await page.locator('#start:enabled').click();
        await waitForShop(page, 2);
        const completion = page.locator('#tutorialGoal[data-stage="done"]');
        await completion.waitFor({ state: 'visible' });
        assert.equal(await page.locator('#tutorialExit').isHidden(), true);
        assert.equal(await completion.locator('.tutorial-countdown').isVisible(), true);
        assert.equal(
            await page.evaluate(() => localStorage.getItem('janggimori.tutorial.completed')),
            '1',
        );

        // The completion notice uses five seconds of wall time. At high battle
        // speed the next round may finish before the notice expires.
        await page.locator('#tutorialGoal').waitFor({ state: 'hidden', timeout: 7000 });
        await page.locator('#start:enabled').press('Enter');
        await waitForShop(page, 3);
        assert.equal(await page.locator('#tutorialGoal').isHidden(), true);
        await checkShopAndRecap(page);

        const before = await page.evaluate(readRun);
        const menu = page.locator('#gameMenu');
        await menu.locator('summary').click();
        await page.locator('#settingsBtn').click();
        const language = page.locator('html');
        for (const [locale, button, round] of [
            ['ko', '#langKo', /3라운드/],
            ['en', '#langEn', /Round 3/],
        ]) {
            await page.locator(button).click();
            assert.equal(await language.getAttribute('lang'), locale);
            assert.match(await page.locator('#roundLabel').textContent(), round);
            assert.equal(await page.locator(button).getAttribute('aria-pressed'), 'true');
            assert.deepEqual(await page.evaluate(readRun), before);
            const names = (await page.locator('.offername').allTextContents()).join(' ');
            assert.equal(/[가-힣]/u.test(names), locale === 'ko');
        }
        await page.locator('#soundClose').click();
        await page.locator('#roundRecap').click();
        assert.match(
            await page.locator('#roundReport [data-metric="dealt"]').textContent(),
            /Damage Dealt/,
        );
        assert.doesNotMatch(await page.locator('#reportBody').innerText(), /[가-힣]/u);
        await page.keyboard.press('Escape');
        await menu.locator('summary').click();
        await page.locator('#helpBtn').click();
        assert.doesNotMatch(await page.locator('#help').innerText(), /[가-힣]/u);
        await page.locator('#closeHelp').click();
        const firstOffer = await page.locator('#shop .offer:not(.sold)').first().boundingBox();
        await page.mouse.move(
            firstOffer.x + firstOffer.width / 2,
            firstOffer.y + firstOffer.height / 2,
        );
        await page.mouse.down();
        const tip = page.locator('#shopTip');
        await tip.waitFor({ state: 'visible' });
        assert.match(await tip.innerText(), /Movement & Attack/);
        assert.doesNotMatch(await tip.innerText(), /[가-힣]/u);
        await page.mouse.up();
        await page.locator('#start').press('Enter');
        await page.waitForFunction((started) => {
            const state = window.__game.state;
            return state.phase === 'battle' && state.round === 3 && state.tick > started;
        }, before.tick);
        assert.deepEqual(errors, []);
        console.log(
            '390×844: keyboard menu, augment, buy/deploy/start; English cards/recap fit; EN→KO→EN preserved round 3, gold, units and authority; next tick advanced',
        );
    } finally {
        await context.close();
    }
}
