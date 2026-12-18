// Rendering clock only. The model alone enters battle on a confirmed tick.
export class DeploymentDisplay {
    elapsedMs = 0;
    #confirmedMs;
    #confirmedAt;
    #durationMs;

    constructor(round, durationMs) {
        this.round = round;
        this.#durationMs = durationMs;
    }

    advanceConfirmed(confirmedMs, now, stepMs) {
        if (confirmedMs !== this.#confirmedMs) {
            // Identical projections from unrelated updates must not restart the clock.
            if (confirmedMs < this.#confirmedMs) this.elapsedMs = confirmedMs;
            this.#confirmedMs = confirmedMs;
            this.#confirmedAt = now;
        }
        const interpolated = confirmedMs + Math.min(stepMs, Math.max(0, now - this.#confirmedAt));
        this.elapsedMs = Math.max(this.elapsedMs, Math.min(this.#durationMs, interpolated));
    }

    advanceLocal(deltaMs) {
        this.elapsedMs = Math.min(this.#durationMs, this.elapsedMs + Math.max(0, deltaMs));
    }
}
