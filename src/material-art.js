// Procedural surface authoring at boot, not a per-frame post filter.
// The SVG palette identifies material families. Silhouette and internal ink contours
// drive rounded relief; albedo luminance is deliberately not used as a height map.
const PALETTES = [
    { colors: ['#f8ca60', '#d99c42'], rough: 0.28, metal: 0.68, relief: 0.85 },
    { colors: ['#b7c5d2', '#7c91a8', '#e5edf4'], rough: 0.24, metal: 0.76, relief: 0.78 },
    {
        colors: [
            '#4f86d2',
            '#3562a6',
            '#84adea',
            '#78a8e6',
            '#db6258',
            '#af4548',
            '#ef9b82',
            '#ea7766',
            '#e17a6c',
        ],
        rough: 0.72,
        metal: 0.04,
        relief: 0.62,
    },
    { colors: ['#ad7951', '#d3a16d', '#79533f', '#947056'], rough: 0.65, metal: 0.02, relief: 0.7 },
    {
        colors: ['#fff0d7', '#fff1d7', '#b8bdcf', '#939bb4', '#e2aeb1', '#fff9eb'],
        rough: 0.58,
        metal: 0.01,
        relief: 0.74,
    },
    { colors: ['#352b29', '#392b2b'], rough: 0.86, metal: 0, relief: 0.22 },
].flatMap(({ colors, ...props }, family) =>
    colors.map((hex) => {
        const n = parseInt(hex.slice(1), 16);
        return { ...props, family, rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255] };
    }),
);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const byte = (x) => Math.round(clamp(x, 0, 1) * 255);
function smooth(x) {
    x = clamp(x, 0, 1);
    return x * x * (3 - 2 * x);
}
function paletteAt(r, g, b) {
    let best = PALETTES[0],
        distance = Infinity;
    for (const p of PALETTES) {
        const d = (r - p.rgb[0]) ** 2 + (g - p.rgb[1]) ** 2 + (b - p.rgb[2]) ** 2;
        if (d < distance) {
            best = p;
            distance = d;
        }
    }
    return best;
}
function distances(mask, w, h) {
    const d = Float32Array.from(mask, (v) => (v ? 1e4 : 0));
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const i = y * w + x;
            if (x) d[i] = Math.min(d[i], d[i - 1] + 1);
            if (y) d[i] = Math.min(d[i], d[i - w] + 1);
            if (x && y) d[i] = Math.min(d[i], d[i - w - 1] + Math.SQRT2);
            if (x + 1 < w && y) d[i] = Math.min(d[i], d[i - w + 1] + Math.SQRT2);
        }
    for (let y = h - 1; y >= 0; y--)
        for (let x = w - 1; x >= 0; x--) {
            const i = y * w + x;
            if (x + 1 < w) d[i] = Math.min(d[i], d[i + 1] + 1);
            if (y + 1 < h) d[i] = Math.min(d[i], d[i + w] + 1);
            if (x + 1 < w && y + 1 < h) d[i] = Math.min(d[i], d[i + w + 1] + Math.SQRT2);
            if (x && y + 1 < h) d[i] = Math.min(d[i], d[i + w - 1] + Math.SQRT2);
        }
    return d;
}
function partSurface(plane, kind) {
    const { width: w, height: h, data } = plane;
    const n = w * h,
        labels = new Uint8Array(n),
        mask = new Uint8Array(n);
    const rough = new Float32Array(n),
        metal = new Float32Array(n),
        relief = new Float32Array(n);
    const cache = new Map();
    for (let i = 0; i < n; i++) {
        const at = i * 4,
            a = data[at + 3] / 255;
        if (a < 0.15) continue;
        const key = (data[at] << 16) | (data[at + 1] << 8) | data[at + 2];
        let p = cache.get(key);
        if (!p) {
            p = paletteAt(data[at], data[at + 1], data[at + 2]);
            cache.set(key, p);
        }
        labels[i] = p.family + 1;
        mask[i] = a > 0.5 && p.family !== 5 ? 1 : 0;
        rough[i] = p.rough;
        metal[i] = p.metal;
        relief[i] = p.relief;
    }
    const d = distances(mask, w, h),
        heights = new Float32Array(n);
    const edge = new Uint8Array(n);
    // Smooth the bevel across the interior of differently authored material regions.
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const i = y * w + x,
                k = labels[i];
            edge[i] =
                k > 0 &&
                x > 0 &&
                y > 0 &&
                x + 1 < w &&
                y + 1 < h &&
                labels[i - 1] === k &&
                labels[i + 1] === k &&
                labels[i - w] === k &&
                labels[i + w] === k
                    ? 1
                    : 0;
        }
    const inner = distances(edge, w, h);
    for (let i = 0; i < n; i++) {
        const at = i * 4,
            a = data[at + 3] / 255;
        if (!a) continue;
        const x = i % w,
            y = Math.floor(i / w),
            family = labels[i] - 1;
        const bevel = smooth(d[i] / (kind === 'token' ? 8 : 6));
        const ridge = smooth(inner[i] / 4);
        const fine =
            family === 2
                ? 0.01 * Math.sin(x * 1.7) * Math.sin(y * 1.8)
                : family === 3
                  ? 0.016 * Math.sin(y * 0.71 + Math.sin(x * 0.12))
                  : 0.004 * Math.sin(x * 0.61 + y * 0.77);
        const dome = smooth(d[i] / 20);
        heights[i] =
            a * clamp(0.08 + relief[i] * (0.47 * bevel + 0.3 * dome) + ridge * 0.1 + fine, 0, 1);
        rough[i] = clamp(rough[i] + fine * 1.6 - dome * 0.06, 0.1, 1);
        // Fine texture, not noise over the line art.
        const shading =
            family === 5 ? 1 : 0.87 + 0.085 * bevel + 0.065 * dome + 0.025 * ridge + fine * 0.7;
        for (let c = 0; c < 3; c++)
            data[at + c] = Math.round(clamp(data[at + c] * shading, 0, 255));
    }
    return { heights, rough, metal, ao: (i) => 0.73 + 0.27 * smooth(d[i] / 5) };
}
function boardSurface(plane) {
    const { width: w, height: h, data } = plane,
        n = w * h;
    const heights = new Float32Array(n),
        rough = new Float32Array(n),
        metal = new Float32Array(n);
    const aoValues = new Float32Array(n);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const i = y * w + x,
                at = i * 4;
            // The stage trapezoid follows the same fixed board projection (760x650).
            const y0 = 48,
                y1 = 622,
                t = clamp((y - y0) / (y1 - y0), 0, 1);
            const half = 286 + t * 58,
                edge = Math.min(x - (380 - half), 380 + half - x, y - y0, y1 - y);
            const wood = edge >= 0;
            const grain =
                Math.sin(y * 0.48 + Math.sin(x * 0.018) * 1.9) +
                0.35 * Math.sin(y * 1.62 + Math.sin(x * 0.027) * 2.2);
            const plank = wood ? smooth(edge / 12) : 0;
            heights[i] = wood
                ? 0.18 + 0.57 * plank + 0.01 * grain
                : 0.02 + 0.004 * Math.sin(x * 0.17) * Math.sin(y * 0.21);
            rough[i] = wood ? 0.6 + 0.045 * grain : 0.92;
            metal[i] = wood ? 0.025 : 0;
            aoValues[i] = wood ? 0.77 + 0.23 * plank : 1;
            if (wood && edge > 4) {
                const shade = 1 + grain * 0.012;
                for (let c = 0; c < 3; c++)
                    data[at + c] = Math.round(clamp(data[at + c] * shade, 0, 255));
            }
        }
    return { heights, rough, metal, ao: (i) => aoValues[i] };
}
// The PNG guardian parts do not share the soldier SVG palette. Treat the outline,
// shell, ivory and fur as dielectrics, keeping authored hue and alpha intact.
function bossSurface(plane, parts) {
    const { width: w, height: h, data } = plane;
    const n = w * h;
    const heights = new Float32Array(n);
    const rough = new Float32Array(n);
    const metal = new Float32Array(n);
    const aoValues = new Float32Array(n).fill(1);
    rough.fill(1);
    for (const part of parts) {
        const [px, py, pw, ph] = part.frame;
        const mask = new Uint8Array(pw * ph);
        const labels = new Uint8Array(mask.length);
        for (let y = 0; y < ph; y++) {
            for (let x = 0; x < pw; x++) {
                const i = y * pw + x;
                const at = ((py + y) * w + px + x) * 4;
                const r = data[at];
                const g = data[at + 1];
                const b = data[at + 2];
                const alpha = data[at + 3];
                if (alpha < 64) continue;
                const dark = Math.max(r, g, b) < 104;
                const shell = part.tag === 'shell' || (g > r * 1.05 && g > b * 1.1);
                const ivory = r > 178 && g > 150 && b > 120 && r - b < 100;
                labels[i] = dark ? 1 : shell ? 2 : ivory ? 3 : 4;
                mask[i] = alpha > 127 && !dark ? 1 : 0;
            }
        }
        const d = distances(mask, pw, ph);
        for (let y = 0; y < ph; y++) {
            for (let x = 0; x < pw; x++) {
                const i = y * pw + x;
                const j = (py + y) * w + px + x;
                const at = j * 4;
                const alpha = data[at + 3] / 255;
                const kind = labels[i];
                if (!alpha || !kind) continue;
                const bevel = smooth(d[i] / 8);
                const dome = smooth(d[i] / Math.max(12, Math.min(pw, ph) * 0.22));
                const texture =
                    kind === 2
                        ? 0.009 * Math.sin(x * 0.38 + Math.sin(y * 0.19)) * Math.sin(y * 0.41)
                        : kind === 4
                          ? 0.007 * Math.sin(x * 0.72 + y * 0.37) * Math.sin(y * 0.28)
                          : 0;
                const grain = texture * bevel;
                heights[j] =
                    alpha * (kind === 1 ? 0.035 : 0.1 + 0.38 * bevel + 0.37 * dome + grain);
                rough[j] =
                    kind === 1
                        ? 0.92
                        : kind === 2
                          ? 0.47 + grain
                          : kind === 3
                            ? 0.55
                            : 0.82 + grain;
                aoValues[j] = kind === 1 ? 0.9 : 0.84 + 0.16 * bevel;
                if (kind !== 1) {
                    const shade = 0.95 + 0.045 * bevel + 0.02 * dome + grain * 0.6;
                    for (let c = 0; c < 3; c++)
                        data[at + c] = Math.round(clamp(data[at + c] * shade, 0, 255));
                }
            }
        }
    }
    return { heights, rough, metal, ao: (i) => aoValues[i] };
}
export function authorSurface(plane, kind, parts = []) {
    const { width: w, height: h, data } = plane;
    const { heights, rough, metal, ao } =
        kind === 'board'
            ? boardSurface(plane)
            : kind === 'boss'
              ? bossSurface(plane, parts)
              : partSurface(plane, kind);
    const normal = new Uint8Array(w * h * 4),
        ormh = new Uint8Array(w * h * 4);
    const strength = kind === 'board' ? 2.8 : kind === 'boss' ? 5.2 : 3.8;
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const i = y * w + x,
                j = i * 4;
            const dx =
                (heights[y * w + Math.min(w - 1, x + 1)] - heights[y * w + Math.max(0, x - 1)]) *
                strength;
            const dy =
                (heights[Math.min(h - 1, y + 1) * w + x] - heights[Math.max(0, y - 1) * w + x]) *
                strength;
            const norm = Math.hypot(dx, dy, 1),
                alpha = data[j + 3];
            normal[j] = byte(0.5 - (dx / norm) * 0.5);
            normal[j + 1] = byte(0.5 + (dy / norm) * 0.5);
            normal[j + 2] = byte(0.5 + 0.5 / norm);
            normal[j + 3] = 255;
            ormh[j] = byte(alpha ? ao(i) : 1);
            ormh[j + 1] = byte(alpha ? rough[i] : 1);
            ormh[j + 2] = byte(metal[i]);
            ormh[j + 3] = byte(heights[i]);
        }
    return {
        albedo: plane,
        normal: { width: w, height: h, data: normal },
        ormh: { width: w, height: h, data: ormh },
    };
}
