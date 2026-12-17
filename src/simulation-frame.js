import { createValueCodec } from '../vendor/deterministic.js';

// Window receives presentation fields, never the rollback snapshot or RNG state.
export const SIMULATION_FRAME_BYTES = 192 * 1024;
const headerBytes = 4;
const codec = createValueCodec({
    maxBytes: SIMULATION_FRAME_BYTES - headerBytes,
    maxDepth: 20,
    maxEntries: 60_000,
    omitUndefined: true,
});

export function publishPresentation(io, projection) {
    return io.publish((bytes) => {
        const payload = codec.encode(projection);
        new DataView(bytes.buffer, bytes.byteOffset).setUint32(0, payload.length, true);
        bytes.set(payload, headerBytes);
    });
}

export function readPresentation(bytes) {
    const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
    if (size < 1 || size > bytes.length - headerBytes)
        throw new RangeError('Invalid presentation size');
    return codec.decode(bytes.subarray(headerBytes, headerBytes + size));
}
