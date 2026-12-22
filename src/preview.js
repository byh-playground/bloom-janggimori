import { createBoot } from '../vendor/boot.js';
import { initRenderer } from './render.js';
import { launchSimulation, stopSimulation, switchArena } from './runtime.js';

// The same Worker scenes and WebGL board as the home preview, without a live game session.
export async function startPreview() {
    const boot = createBoot({
        stages: [
            { id: 'parts', weight: 2 },
            { id: 'sprites', weight: 2 },
            { id: 'boss', weight: 1 },
        ],
    });
    await initRenderer(boot);
    boot.complete();
    const epoch = await switchArena(true);
    if (epoch === null) return;
    const host = await launchSimulation(
        epoch,
        { mode: 'preview', seed: 11 },
        { showcaseOnly: true },
    );
    if (!host) return;
    window.addEventListener('pagehide', () => void stopSimulation(epoch), { once: true });
    document.getElementById('splash').hidden = true;
    document.documentElement.dataset.showcaseReady = '1';
}
