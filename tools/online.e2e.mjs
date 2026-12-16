import assert from 'node:assert/strict';

export async function verifyOnlineDuel(browser, url) {
    const page = await browser.newPage({ viewport: { width: 820, height: 870 } });
    const errors = [];
    page.on('pageerror', (error) => {
        errors.push(error.message);
        console.error('Online browser error:', error.message);
    });
    let host;
    let guest;
    try {
        // A neutral same-origin host avoids starting a third game's async resources.
        await page.route(url, (route) => route.fulfill({ body: '<!doctype html>' }), { times: 1 });
        await page.goto(url);
        // Two independent game documents, actual RTC channels, isolated local signaling.
        await page.setContent(
            '<style>body{margin:0;display:flex}iframe{width:400px;height:850px;border:0}</style>' +
                '<iframe id="host" src="' +
                url +
                '?duel-test=1"></iframe>' +
                '<iframe id="guest" src="' +
                url +
                '?duel-test=2"></iframe>',
        );
        const frame = async (role) => {
            const handle = await page.locator('#' + role).elementHandle();
            return handle.contentFrame();
        };
        host = await frame('host');
        guest = await frame('guest');
        await Promise.all(
            [host, guest].map((peer) => peer.locator('#menuStart').waitFor({ state: 'visible' })),
        );
        const namespace = 'janggimori-test-' + Date.now();
        const connect = (peer, role) =>
            peer.evaluate(
                async ({ namespace, role }) => {
                    const { createNostrRoom } = await import('/vendor/transport.js');
                    const { NETWORK_VERSION } = await import('/src/online-config.js');
                    // A test-only same-origin signaling bus. The production RTC and GameKit
                    // session implementations are unchanged.
                    const signalerFactory = async ({
                        room,
                        namespace,
                        onStatus,
                        signal,
                        identity,
                    }) => {
                        const channel = new BroadcastChannel(namespace + ':' + room);
                        const id =
                            identity?.id ??
                            Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
                                byte.toString(16).padStart(2, '0'),
                            ).join('');
                        const listeners = new Set();
                        let closed = false;
                        channel.onmessage = ({ data }) => {
                            if (data.from === id || (data.to !== id && data.to !== '*')) return;
                            for (const listener of listeners) listener(data);
                        };
                        function close() {
                            if (closed) return;
                            closed = true;
                            channel.close();
                            listeners.clear();
                            signal?.removeEventListener('abort', close);
                            identity?.close();
                        }
                        signal?.addEventListener('abort', close, { once: true });
                        onStatus({
                            type: 'signaler',
                            transport: 'test-local',
                            status: 'connected',
                        });
                        return {
                            id,
                            room,
                            async send(to, message) {
                                if (closed) throw Error('Local signaling closed');
                                channel.postMessage({ from: id, to, message });
                            },
                            subscribe(listener) {
                                listeners.add(listener);
                                return () => listeners.delete(listener);
                            },
                            close,
                        };
                    };
                    const room = await createNostrRoom({
                        role,
                        room: '3141',
                        namespace,
                        version: NETWORK_VERSION,
                        signalerFactory,
                        rtcConfig: { iceServers: [] },
                        collisionCheckMs: 0,
                        retryMs: 150,
                        timeoutMs: 15000,
                        reconnectTimeoutMs: 30000,
                    });
                    await room.opened;
                    const { startOnlineRuntime } = await import('/src/online-runtime.js');
                    window.__testPeer = await startOnlineRuntime(room, { autoMatch: true });
                },
                { namespace, role },
            );
        await Promise.all([connect(host, 'host'), connect(guest, 'join')]);
        const waitRunning = (peer) =>
            peer.waitForFunction(
                () =>
                    window.__testPeer?.session.status === 'running' &&
                    !document.getElementById('connectionDialog').open,
                {},
                { timeout: 20000 },
            );
        await Promise.all([waitRunning(host), waitRunning(guest)]);
        const initial = await Promise.all(
            [host, guest].map((peer) =>
                peer.evaluate(async () => {
                    const g = window.__game;
                    const { matchStateHash } = await import('/src/online-model.js');
                    const model = await import('/src/game.js');
                    const boss = model.bossFor(g.localSide);
                    return {
                        side: g.localSide,
                        units: g.state.units.length,
                        visible: g.visibleBoard().length,
                        boss: [boss.id, boss.x, boss.y, boss.hp],
                        snapshotValid: model.validMatchState(model.captureMatchState()),
                        gold: g.state.gold,
                        hash: matchStateHash(),
                        rtc: window.__testPeer.room.peerConnection.connectionState,
                    };
                }),
            ),
        );
        assert.deepEqual(
            initial.map((s) => s.side),
            [0, 1],
        );
        assert.ok(
            initial.every(
                (s) => s.units === 4 && s.visible === 2 && s.snapshotValid && s.rtc === 'connected',
            ),
        );
        assert.deepEqual(
            initial.map((s) => s.boss.slice(1)),
            [
                [4, 3, 350],
                [4, 6, 350],
            ],
        );
        assert.ok(initial.every((s) => s.gold.join(',') === '10,10'));
        assert.equal(initial[0].hash, initial[1].hash);
        console.log('Online duel: initial RTC state synchronized');
        for (const peer of [host, guest]) {
            await peer.locator('#augmentDialog').waitFor({ state: 'visible' });
            assert.equal(await peer.locator('#augmentChoices [data-augment]').count(), 3);
            await peer.locator('#augmentChoices [data-augment]').first().click();
            await peer.locator('#augmentDialog').waitFor({ state: 'hidden' });
        }
        await Promise.all(
            [host, guest].map((peer) =>
                peer.waitForFunction(() =>
                    window.__game.state.augments.every((owned) => owned.length === 1),
                ),
            ),
        );
        const augments = await Promise.all(
            [host, guest].map((peer) => peer.evaluate(() => window.__game.state.augments)),
        );
        assert.deepEqual(augments[0], augments[1]);

        async function deploy(peer) {
            const offer = peer.locator('#shop button[data-i="0"]');
            if (peer === host) {
                await offer.click();
                await peer.waitForFunction(() => {
                    const g = window.__game;
                    return (
                        g.state.units.some((u) => u.s === g.localSide && u.x === null && !u.dead) &&
                        !document.getElementById('start').disabled
                    );
                });
            }
            // Screen-local (3,7), a legal empty palace point for every piece type.
            const board = peer.locator('#board');
            const rect = await board.boundingBox();
            const [x, y] = await peer.evaluate(async () => {
                const { proj, CW, CH } = await import('/src/board-art.js');
                const p = proj(3, 7);
                return [p.x / CW, (p.y - 7) / CH];
            });
            const targetX = rect.x + rect.width * x;
            const targetY = rect.y + rect.height * y;
            if (peer === host) await page.mouse.click(targetX, targetY);
            else {
                // The guest sends one buyPlace command from the mirrored shop.
                await offer.hover();
                const slot = await offer.boundingBox();
                // Queue the first motion with the press. Waiting for a slow software-rendered
                // frame between them can turn a drag into the game's long-press inspection.
                await Promise.all([
                    page.mouse.down(),
                    page.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 4),
                ]);
                await page.mouse.move(targetX, targetY, { steps: 4 });
                await peer.locator('#dragGhost.show').waitFor({ state: 'visible' });
                await page.mouse.up();
            }
            await peer.waitForFunction(() => {
                const g = window.__game;
                return (
                    g.state.units.some(
                        (u) =>
                            u.s === g.localSide &&
                            u.raidFor == null &&
                            u.deployedRound === g.state.round &&
                            u.x !== null &&
                            !u.dead,
                    ) && !document.getElementById('start').disabled
                );
            });
        }
        await deploy(host);
        await deploy(guest);
        console.log('Online duel: both deployed');
        await Promise.all(
            [host, guest].map((peer) =>
                peer.waitForFunction(
                    () =>
                        window.__game.state.units.filter((u) => u.deployedRound === 1 && !u.dead)
                            .length === 2,
                ),
            ),
        );
        const secret = await Promise.all(
            [host, guest].map((peer) =>
                peer.evaluate(() => {
                    const g = window.__game;
                    const own = g.state.units.find(
                        (u) => u.s === g.localSide && u.deployedRound === 1,
                    );
                    const enemy = g.state.units.find(
                        (u) => u.s !== g.localSide && u.deployedRound === 1,
                    );
                    return {
                        own: [own.x, own.y],
                        element: own.element,
                        enemyId: enemy.id,
                        visible: g.visibleBoard().some((u) => u.id === enemy.id),
                        occupied: g.visibleOcc().some((u) => u?.id === enemy.id),
                        preview: g.previewFor(enemy),
                        zero: g.cdState(own).progress === 0,
                    };
                }),
            ),
        );
        assert.deepEqual(
            secret.map((s) => s.own),
            [
                [3, 7],
                [5, 2],
            ],
        );
        assert.ok(
            secret.every(
                (s) => s.element && !s.visible && !s.occupied && s.preview === null && s.zero,
            ),
        );

        // A remote ID is never treated as an owned sell/merge/placement command.
        const unauthorized = await guest.evaluate(async (id) => {
            const { encodeCommand } = await import('/src/online-model.js');
            return window.__testPeer.session.queueCommand(
                encodeCommand({ kind: 'sell', id, round: 1 }),
            );
        }, secret[1].enemyId);
        await host.waitForFunction(
            (sequence) => window.__testPeer.session.getCommandSequences().guest >= sequence,
            unauthorized,
        );
        assert.ok(
            await host.evaluate(
                (id) => window.__game.state.units.some((u) => u.id === id && !u.dead),
                secret[1].enemyId,
            ),
        );

        await host.locator('#start').click();
        await guest.waitForFunction(() => window.__game.state.ready[0]);
        assert.equal(await guest.evaluate(() => window.__game.state.phase), 'shop');
        assert.equal(await guest.evaluate(() => window.__game.state.tick), 0);
        await host.locator('#start').click(); // cancel ready
        await guest.waitForFunction(() => !window.__game.state.ready[0]);
        await host.locator('#start').click();
        await guest.waitForFunction(() => window.__game.state.ready[0]);
        await guest.locator('#start').click();
        console.log('Online duel: both ready');
        await Promise.all(
            [host, guest].map((peer) =>
                peer.waitForFunction(
                    () =>
                        window.__game.state.phase === 'deploy' &&
                        window.__game.state.tick === 0 &&
                        window.__game.visibleBoard().length === 3 &&
                        [0, 1].every((side) => {
                            const g = window.__game;
                            const opening = g.state.units
                                .filter((u) => u.s === side && u.raidFor == null && u.x !== null)
                                .map((u) => g.cdState(u).pct);
                            return (
                                opening.every((pct) => pct >= 0 && pct <= 100) &&
                                Math.max(...opening) >= 49.9 &&
                                Math.min(...opening) <= 50.1
                            );
                        }),
                ),
            ),
        );
        await Promise.all(
            [host, guest].map((peer, i) =>
                peer.waitForFunction((expected) => {
                    const g = window.__game;
                    const units = g.visibleBoard();
                    return (
                        g.state.phase === 'battle' &&
                        g.state.raid?.length === 2 &&
                        units.some(
                            (u) =>
                                u.raidFor === g.localSide &&
                                u.t === 'bt' &&
                                u.id === expected[0] &&
                                u.x === expected[1] &&
                                u.y === expected[2],
                        ) &&
                        units.every((u) => (u.raidFor ?? u.s) === g.localSide)
                    );
                }, initial[i].boss),
            ),
        );
        await Promise.all(
            [host, guest].map((peer) =>
                peer.waitForFunction(
                    () => window.__game.state.phase === 'shop' && window.__game.state.round === 2,
                    {},
                    { timeout: 60000 },
                ),
            ),
        );
        console.log('Online duel: round 2 entered');
        for (const peer of [host, guest]) {
            const ownReport = await peer.evaluate(() => {
                const g = window.__game;
                const report = g.state.lastRound;
                return (
                    report?.round === 1 &&
                    report.raid &&
                    report.sides[g.localSide].units.some((u) => u.t === 'k')
                );
            });
            assert.equal(ownReport, true);
        }
        const hashes = await Promise.all(
            [host, guest].map((peer) =>
                peer.evaluate(async () => {
                    const { matchStateHash } = await import('/src/online-model.js');
                    return matchStateHash();
                }),
            ),
        );
        assert.equal(hashes[0], hashes[1]);
        const timing = await host.evaluate(async () => {
            const { TICK_RATE, roundDurationMs, STEP_MS } = await import('/src/game.js');
            return {
                tickRate: TICK_RATE,
                ticks: window.__game.state.tick,
                timeMs: window.__game.state.timeMs,
                limitMs: roundDurationMs(1),
                stepMs: STEP_MS,
                networkTps: window.__testPeer.session.profile.tickRate,
            };
        });
        assert.equal(timing.tickRate, 10);
        assert.equal(timing.networkTps, timing.tickRate);
        assert.equal(timing.timeMs, timing.ticks * timing.stepMs);
        assert.ok(timing.timeMs > 0 && timing.timeMs <= timing.limitMs);
        assert.equal(timing.limitMs, 30000);
        assert.ok(await guest.evaluate(() => window.__game.state.ready.every((ready) => !ready)));

        // A real peer reconnect must preserve the confirmed round, not recreate the board.
        await guest.evaluate(() => window.__testPeer.room.reconnect({ reason: 'e2e-reconnect' }));
        await Promise.all(
            [host, guest].map((peer) =>
                peer.waitForFunction(
                    () =>
                        window.__testPeer.room.generation > 1 &&
                        window.__testPeer.session.status === 'running',
                    {},
                    { timeout: 25000 },
                ),
            ),
        );
        await Promise.all([waitRunning(host), waitRunning(guest)]);
        const recovered = await Promise.all(
            [host, guest].map((peer) =>
                peer.evaluate(async () => {
                    const { matchStateHash } = await import('/src/online-model.js');
                    return matchStateHash();
                }),
            ),
        );
        assert.deepEqual(recovered, hashes);
        await guest.locator('#gameMenu summary').click();
        await guest.locator('#resetBtn').click();
        await host.locator('#connectionDialog').waitFor({ state: 'visible' });
        assert.match(await host.locator('#connectionMessage').textContent(), /나갔어요/);
        await host.locator('#connectionRetry').waitFor({ state: 'visible' });
        assert.equal(await host.locator('#connectionRetry').innerText(), '새 상대 찾기');
        assert.deepEqual(errors, []);
        console.log(
            'Online duel E2E: actual RTC, mirrored placement, hidden enemy, ownership, both ready, 10 TPS/raid cap or early finish, same state hash, reconnect and explicit leave',
            hashes[0],
            JSON.stringify(timing),
        );
    } catch (error) {
        for (const peer of [host, guest].filter(Boolean)) {
            try {
                console.error(
                    'Online duel diagnostic:',
                    JSON.stringify(
                        await peer.evaluate(() => ({
                            state: window.__game?.state,
                            room: window.__testPeer?.room.state,
                            session: window.__testPeer?.session.status,
                            failure: window.__testPeer?.session.failure,
                            metrics: window.__testPeer?.session.metrics,
                            message: document.getElementById('connectionMessage')?.textContent,
                            frame: window.__game?.renderStats().frame,
                            visible: !document.hidden,
                            inspectingOffer: !!document.getElementById('shopTip'),
                            hint: document.getElementById('boardHint')?.textContent,
                        })),
                    ),
                );
            } catch (diagnosticError) {
                console.error('Online duel diagnostic unavailable:', diagnosticError.message);
            }
        }
        throw error;
    } finally {
        await page.close();
    }
}
