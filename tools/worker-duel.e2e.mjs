import assert from 'node:assert/strict';

export async function verifyWorkerDuel(browser, base, loopback) {
    const page = await browser.newPage({ viewport: { width: 820, height: 870 } });
    try {
        await page.goto(base + '/frames.html');
        await page.setContent(
            '<style>body{margin:0;display:flex}iframe{width:400px;height:850px;border:0}</style>' +
                '<iframe id="host" src="/?lang=ko"></iframe><iframe id="guest" src="/?lang=en"></iframe>',
        );
        const peers = [];
        for (const role of ['host', 'guest']) {
            const frame = await (await page.locator('#' + role).elementHandle()).contentFrame();
            await frame.locator('#mainMenu').waitFor({ state: 'visible' });
            peers.push(frame);
        }
        await page.evaluate(async (useLoopback) => {
            const wait = async (check, description) => {
                const deadline = performance.now() + 8000;
                while (!check()) {
                    if (performance.now() >= deadline) throw new Error(description);
                    await new Promise((done) => setTimeout(done, 10));
                }
            };
            // Carrier fixture replaces only signaling. The online UI, Worker host,
            // packet bridge and lockstep remain the actual game modules.
            let left, right, host, guest;
            if (useLoopback) {
                const sim = new MessageChannel();
                const app = new MessageChannel();
                const pipe = (port) => {
                    port.start();
                    return {
                        readyState: 'open',
                        send: (bytes) => port.postMessage(bytes.slice().buffer),
                        addEventListener: (...args) => port.addEventListener(...args),
                        removeEventListener: (...args) => port.removeEventListener(...args),
                    };
                };
                host = { sim: pipe(sim.port1), app: pipe(app.port1) };
                guest = { sim: pipe(sim.port2), app: pipe(app.port2) };
                left = {
                    close: () => {
                        sim.port1.close();
                        app.port1.close();
                    },
                };
                right = {
                    close: () => {
                        sim.port2.close();
                        app.port2.close();
                    },
                };
            } else {
                const channels = (pc) => ({
                    sim: pc.createDataChannel('netcode', { negotiated: true, id: 0 }),
                    app: pc.createDataChannel('app', { negotiated: true, id: 1 }),
                });
                left = new RTCPeerConnection({ iceServers: [] });
                right = new RTCPeerConnection({ iceServers: [] });
                host = channels(left);
                guest = channels(right);
                await left.setLocalDescription(await left.createOffer());
                await wait(() => left.iceGatheringState === 'complete', 'Left ICE did not gather');
                await right.setRemoteDescription(left.localDescription);
                await right.setLocalDescription(await right.createAnswer());
                await wait(
                    () => right.iceGatheringState === 'complete',
                    'Right ICE did not gather',
                );
                await left.setRemoteDescription(right.localDescription);
                await wait(
                    () =>
                        [...Object.values(host), ...Object.values(guest)].every(
                            (ch) => ch.readyState === 'open',
                        ),
                    'Native RTC channels did not open',
                );
            }
            for (const [role, peer, channels] of [
                ['host', left, host],
                ['guest', right, guest],
            ]) {
                const frame = document.querySelector('#' + role).contentWindow;
                frame.testCarrier = { channels, peer, side: role === 'host' ? 'a' : 'b' };
            }
        }, loopback);
        await Promise.all(
            peers.map((frame) =>
                frame.evaluate(async () => {
                    const { channels, peer, side } = window.testCarrier;
                    const transport = (ch) => {
                        ch.binaryType = 'arraybuffer';
                        return {
                            get state() {
                                return ch.readyState;
                            },
                            send(bytes) {
                                if (ch.readyState !== 'open') return false;
                                ch.send(bytes);
                                return true;
                            },
                            subscribe(read) {
                                const receive = ({ data }) => read(new Uint8Array(data));
                                ch.addEventListener('message', receive);
                                return () => ch.removeEventListener('message', receive);
                            },
                        };
                    };
                    const room = {
                        localPlayerId: side,
                        sessionId: 'janggi-worker-duel-20261217',
                        room: '3141',
                        transport: transport(channels.sim),
                        app: transport(channels.app),
                        state: 'open',
                        subscribe: () => () => {},
                        close: () => peer.close(),
                    };
                    const { startOnlineRuntime } = await import('/src/online-runtime.js');
                    window.testDuel = await startOnlineRuntime(room);
                }),
            ),
        );
        // Both iframes share one physical Playwright pointer. Dispatch UI actions
        // in order so two pointer moves cannot steal one another's purchase.
        for (const [side, frame] of peers.entries()) {
            await frame.waitForFunction(() => window.testDuel?.session.status === 'running');
            assert.equal(await frame.evaluate(() => window.__game.hostMode), 'transfer');
            await frame.locator('#augmentDialog').waitFor({ state: 'visible' });
            await frame.locator('#augmentChoices [data-augment]').first().click();
            await frame.locator('#augmentDialog').waitFor({ state: 'hidden' });
            await frame.locator('#shop button[data-i="0"]').click();
            await frame.waitForFunction(
                (player) => window.__game.state.shops[player][0] === null,
                side,
            );
        }
        for (const frame of peers) {
            await frame.waitForFunction(() =>
                window.__game.state.shops.every((shop) => shop[0] === null),
            );
        }
        const observe = (frame) =>
            frame.evaluate(
                () =>
                    new Promise((resolve, reject) => {
                        const samples = {};
                        const deadline = performance.now() + 20_000;
                        function sample() {
                            const state = window.__game.state;
                            const elapsed = state.tick - state.roundStartTick;
                            if (state.phase === 'battle' && elapsed >= 2) {
                                samples[state.tick] = JSON.stringify([state.gold, state.units]);
                                if (elapsed >= 30) return resolve(samples);
                            }
                            if (performance.now() > deadline)
                                reject(
                                    new Error(
                                        'Did not observe the worker battle: ' +
                                            JSON.stringify({
                                                phase: state.phase,
                                                ready: state.ready,
                                                tick: state.tick,
                                                session: window.testDuel.session,
                                            }),
                                    ),
                                );
                            else requestAnimationFrame(sample);
                        }
                        sample();
                    }),
            );
        const observed = peers.map(observe);
        for (const frame of peers) await frame.locator('#start').click();
        const [host, guest] = await Promise.all(observed);
        const common = Object.keys(host).filter((tick) => Object.hasOwn(guest, tick));
        assert.ok(
            common.length >= 2,
            'Two or more equal-tick samples must be visible on both peers: ' +
                JSON.stringify({ host: Object.keys(host), guest: Object.keys(guest) }),
        );
        for (const tick of common)
            assert.equal(host[tick], guest[tick], 'Mismatch at combat tick ' + tick);
        console.log(
            '%s: independently controlled game workers agreed on combat ticks %s',
            loopback ? 'MessageChannel' : 'WebRTC',
            common.join(', '),
        );
    } finally {
        await page.close();
    }
}
