import { createValueCodec, hashBytes } from '../vendor/deterministic.js';
import {
    S,
    applyShopCommand,
    advanceOnlineShop,
    advanceDeployment,
    captureMatchState,
    restoreMatchState,
    validMatchState,
} from './game.js';
import { step } from './combat.js';

export const MAX_SNAPSHOT_BYTES = 512 * 1024;
export const MAX_COMMAND_BYTES = 256;
const stateCodec = createValueCodec({
    maxBytes: MAX_SNAPSHOT_BYTES,
    maxDepth: 20,
    maxEntries: 100_000,
    omitUndefined: true,
});
const commandCodec = createValueCodec({
    maxBytes: MAX_COMMAND_BYTES,
    maxDepth: 3,
    maxEntries: 16,
});
export const encodeCommand = (command) => commandCodec.encode(command);
export const matchStateHash = () => hashBytes(stateCodec.encode(captureMatchState()));

export const matchAdapter = {
    saveInto(out) {
        stateCodec.encodeInto(captureMatchState(), out);
    },
    load(bytes) {
        restoreMatchState(stateCodec.decode(bytes));
    },
    validateSnapshot(bytes, context) {
        try {
            const candidate = stateCodec.decode(bytes);
            return validMatchState(candidate) && candidate.state.tick <= context.tick;
        } catch {
            return false;
        }
    },
    step(frame, onApplied) {
        // Both peers consume identical confirmed command order, even at the deadline.
        const shopping = S.phase === 'shop';
        for (const [side, role] of ['host', 'guest'].entries()) {
            const input = frame.inputs.find((entry) => entry.playerId === role);
            for (const command of input?.commands ?? []) {
                let accepted = false;
                if (shopping) {
                    let decoded;
                    try {
                        decoded = commandCodec.decode(command.payload);
                    } catch {
                        // A malformed input still gets a rejected acknowledgement.
                    }
                    accepted = applyShopCommand(side, decoded);
                }
                onApplied?.(role, command.sequence, accepted);
            }
        }
        if (shopping) advanceOnlineShop();
        else if (S.phase === 'deploy') advanceDeployment();
        else if (S.phase === 'battle') step();
    },
};
