import assert from 'node:assert/strict';

// Fixed real-browser flow: first gesture, original buffer bank, actual confirmed
// model events, persisted mix settings, then the existing full game scenarios.
export async function verifyAudio(page) {
    await page.waitForFunction(() => window.__game.audioStats().ready);
    await page.locator('#gameMenu summary').click();
    await page.locator('#settingsBtn').click();
    assert.equal(await page.locator('#gameMenu').evaluate((el) => el.open), false);
    await page.waitForFunction(() => {
        const stats = window.__game.audioStats();
        return stats.state === 'running' && stats.beds.includes('bgm') && stats.meter.rms > 0;
    });
    const read = () => page.evaluate(() => window.__game.audioStats());
    const initial = await read();
    assert.equal(initial.assets, 31);
    assert.ok(initial.meter.peak <= 1);
    assert.equal(initial.muted, false);

    const change = (id, value) =>
        page.locator(id).evaluate((el, value) => {
            el.value = String(value);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
        }, value);
    await change('#soundVolume', 45);
    await change('#musicVolume', 33);
    await change('#effectsVolume', 50);
    assert.equal(await page.locator('#soundVolumeValue').textContent(), '45%');
    assert.equal(await page.locator('#musicVolumeValue').textContent(), '33%');
    assert.equal(await page.locator('#effectsVolumeValue').textContent(), '50%');
    await page.locator('#soundMute').check();
    await page.waitForFunction(() => {
        const data = JSON.parse(localStorage.getItem('janggimori:audio-settings') || 'null');
        return (
            data?.volume === 0.45 &&
            data?.categories.music === 0.33 &&
            data?.categories.impact === 0.425 &&
            data?.muted === true
        );
    });
    assert.equal((await read()).muted, true);
    await page.locator('#soundMute').uncheck();
    await change('#soundVolume', 85);
    await change('#musicVolume', 65);
    await change('#effectsVolume', 100);
    await page.locator('#soundClose').click();
    await page.waitForFunction(
        () => document.activeElement === document.querySelector('#gameMenu summary'),
    );
    assert.equal(await page.locator('#gameMenu').evaluate((el) => el.open), false);

    await page.waitForTimeout(100);
    const beforeBuy = (await read()).bySound.buy ?? 0;
    await page.locator('#shop .offer:not([disabled])').first().click();
    await page.waitForFunction(
        (before) => (window.__game.audioStats().bySound.buy ?? 0) > before,
        beforeBuy,
    );
    const beforePlace = (await read()).bySound.place ?? 0;
    // Use a legal board point selected by the same authoritative placement rule.
    // Separate gestures in real time so the shared UI anti-spam gap cannot hide a cue.
    await page.waitForTimeout(100);
    assert.equal(
        await page.evaluate(() => {
            const g = window.__game;
            const u = g.state.units.find((unit) => unit.s === 0 && unit.x === null && !unit.dead);
            if (!u) return false;
            for (let y = 5; y < 10; y++)
                for (let x = 0; x < 9; x++)
                    if (g.canPlace(u, x, y) && g.place(u, x, y)) return true;
            return false;
        }),
        true,
    );
    await page.waitForFunction(
        (before) => (window.__game.audioStats().bySound.place ?? 0) > before,
        beforePlace,
    );

    const beforeHit = (await read()).bySound.cannon ?? 0;
    await page.evaluate(() => {
        const g = window.__game;
        g.reset(11, false, 7);
        const s = g.state;
        s.augments = [[], []];
        s.augmentOffers = [[], []];
        const cannon = g.unit('c', 0, 1, 4, 7);
        const target = g.unit('p', 1, 1, 4, 3);
        s.units = [
            cannon,
            target,
            g.unit('p', 0, 1, 4, 5),
            g.unit('k', 0, 1, 3, 8),
            g.unit('k', 1, 1, 5, 1),
        ];
        g.startBattle();
        for (const u of s.units) if (u !== cannon) u.readyAtMs = 10000;
        const firstDeadline = cannon.readyAtMs;
        while (s.timeMs < firstDeadline) g.step();
        for (let i = 0; i < 20 && s.fx.length === 0; i++) g.step();
        if (!s.fx.some((e) => e.kind === 'hit' && e.sourceType === 'c'))
            throw Error('Cannon sound fixture did not hit');
        s.phase = 'shop';
    });
    await page.waitForFunction(
        (before) => (window.__game.audioStats().bySound.cannon ?? 0) > before,
        beforeHit,
    );
    const stats = await read();
    assert.ok(stats.maxObserved <= 16);
    assert.ok(Number.isFinite(stats.meter.peak));
    console.log('GameKit audio actual buffer graph and cues:', JSON.stringify(stats));
}
