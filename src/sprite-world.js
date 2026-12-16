import { authorSurface } from './material-art.js';
import { prepareVfx } from './vfx-art.js';
import { Pbr2DRenderer, PostProcess2D } from '../vendor/rendering.js';
import { CW, CH, BOARD_HEIGHT, paintBoardBase, paintClassicToken } from './board-art.js';

const CAPACITY = 4096;
const MATERIAL_CAPACITY = 128;
const MAX_IMPACT_LIGHTS = 8;
const ATLAS_SIZE = 2048;
const PROJECTION = new Float32Array([2 / CW, 0, 0, 0, -2 / CH, 0, -1, 1, 1]);

export function rasterSurface(width, height, paint) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    paint(ctx);
    return canvas;
}
export async function rasterSvg(markup, size) {
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
    await image.decode();
    return rasterSurface(size, size, (ctx) => ctx.drawImage(image, 0, 0, size, size));
}
function rasterPlane(canvas, trim) {
    const ctx = canvas.getContext('2d');
    let x = 0,
        y = 0,
        w = canvas.width,
        h = canvas.height;
    if (trim) {
        const pixels = ctx.getImageData(0, 0, w, h).data;
        let left = w,
            right = -1,
            top = h,
            bottom = -1;
        for (let py = 0; py < h; py++)
            for (let px = 0; px < w; px++) {
                if (pixels[(py * w + px) * 4 + 3]) {
                    left = Math.min(left, px);
                    right = Math.max(right, px);
                    top = Math.min(top, py);
                    bottom = Math.max(bottom, py);
                }
            }
        if (right < 0) throw new Error('Empty sprite');
        x = Math.max(0, left - 2);
        y = Math.max(0, top - 2);
        w = Math.min(canvas.width, right + 3) - x;
        h = Math.min(canvas.height, bottom + 3) - y;
    }
    const data = ctx.getImageData(x, y, w, h).data;
    return { x, y, width: w, height: h, data: new Uint8Array(data.buffer) };
}

const DISC_COLORS = [
    '#b44b3ecc',
    '#287c4ba0',
    '#d1f0ab88',
    '#20764b58',
    '#d0f2b6cc',
    '#ffec924b',
    '#d1f0ab77',
    '#3e2e2350',
    '#31261e50',
];
const LINE_COLORS = [
    '#10191b',
    '#f1f8f1',
    '#2777aa',
    '#fff1ce',
    '#bc681b',
    '#fff0cf',
    '#a8332c',
    '#126846',
    '#775a29',
    '#ffbd61',
    '#e17d67',
    '#76caa0',
    '#fff3c4',
];
const ARROW_COLORS = ['#a8332c', '#126846', '#775a29'];
const RING_COLORS = ['#fff0a0', '#ffb06d', '#bce8ff'];

// All world art is submitted as the same indexed unit quad. A material only chooses atlas
// regions; the CPU owns painter order and writes reusable instance records.
export class SpriteWorld {
    constructor(device) {
        this.device = device;
        this.renderer = new Pbr2DRenderer(device, {
            maxInstances: CAPACITY,
            materialCapacity: MATERIAL_CAPACITY,
            lightingProfile: 'sprite',
            maxLights: MAX_IMPACT_LIGHTS + 2,
            atlas: { width: ATLAS_SIZE, height: ATLAS_SIZE, colorLayers: 2, dataLayers: 3 },
        });
        this.hdr = device.halfFloatRenderTargetsSupported;
        this.post = new PostProcess2D(device, {
            width: CW,
            height: BOARD_HEIGHT,
            hdr: this.hdr,
            bloomScale: this.hdr ? 0.5 : 0,
        });
        this.lightPool = Array.from({ length: MAX_IMPACT_LIGHTS }, () => ({
            type: 'point',
            position: [0, 0, 0],
            radius: 1,
            color: [1, 1, 1],
            intensity: 0,
        }));
        this.sun = {
            type: 'directional',
            direction: [-0.62, -0.46, 0.64],
            color: [1, 0.92, 0.78],
            intensity: 1.32,
        };
        this.fill = {
            type: 'directional',
            direction: [0.55, 0.3, 0.78],
            color: [0.58, 0.76, 1],
            intensity: 0.27,
        };
        this.lights = [this.sun, this.fill];
        this.mapCount = 0;
        this.sprites = new Map();
        this.pool = Array.from({ length: CAPACITY }, () => ({
            material: null,
            matrix: new Float32Array(6),
            opacity: 1,
            emissiveIntensity: 0,
            z: 0,
        }));
        this.instances = [];
        this.last = { worldInstances: 0, sceneDraws: 0, resolveDraws: 0, instanceBytes: 0 };
        this.raid = false;
        this.defaultAmbient = [0.66, 0.69, 0.73];
        this.raidAmbient = [0.49, 0.53, 0.59];
        this.options = {
            target: this.post.target,
            projection: PROJECTION,
            lights: this.lights,
            ambient: this.defaultAmbient,
        };
    }
    register(key, canvas, originX = 0, originY = 0, trim = true, options = {}) {
        if (this.sprites.has(key)) throw new Error('Duplicate sprite ' + key);
        const plane = rasterPlane(canvas, trim);
        const surface =
            options.surface ??
            (key.startsWith('board:') ? 'board' : key.startsWith('token:') ? 'token' : null);
        const textures = surface ? authorSurface(plane, surface) : { albedo: plane };
        if (surface) this.mapCount++;
        const emissiveColor =
            options.emissiveColor ?? (surface === 'part' ? [1, 0.85, 0.63] : [0, 0, 0]);
        const sprite = {
            material: this.renderer.createMaterial({
                textures,
                factors: { emissiveColor, emissiveIntensity: 1 },
            }),
            x: plane.x - originX,
            y: plane.y - originY,
            width: plane.width,
            height: plane.height,
        };
        this.sprites.set(key, sprite);
        return sprite;
    }
    registerAtlas(canvas, frames) {
        const plane = rasterPlane(canvas, false);
        this.registerMappedAtlas(authorSurface(plane, 'boss', frames), frames, 'boss:', {
            normalStrength: 1.1,
            emissiveColor: [1, 0.85, 0.63],
            emissiveIntensity: 1,
        });
    }
    registerMappedAtlas(textures, frames, prefix, factors) {
        const plane = textures.albedo;
        const names = new Set();
        for (const part of frames) {
            const key = prefix + part.name;
            const [x, y, w, h] = part.frame;
            if (
                names.has(key) ||
                this.sprites.has(key) ||
                !part.frame.every(Number.isInteger) ||
                !Array.isArray(part.pivot) ||
                part.pivot.length !== 2 ||
                !part.pivot.every(Number.isFinite) ||
                x < 0 ||
                y < 0 ||
                w <= 0 ||
                h <= 0 ||
                x + w > plane.width ||
                y + h > plane.height
            )
                throw new Error('Invalid atlas frame ' + key);
            names.add(key);
        }
        const material = this.renderer.createMaterial({ textures, factors });
        this.mapCount++;
        for (const part of frames) {
            const key = prefix + part.name;
            const [, , w, h] = part.frame;
            this.sprites.set(key, {
                material,
                frame: part.frame,
                x: -part.pivot[0],
                y: -part.pivot[1],
                width: w,
                height: h,
            });
        }
    }
    alias(key, sprite) {
        this.sprites.set(key, sprite);
    }
    get(key) {
        const sprite = this.sprites.get(key);
        if (!sprite) throw new Error('Unprepared sprite ' + key);
        return sprite;
    }
    prepareBoard() {
        for (const cute of [false, true])
            for (const shop of [false, true]) {
                this.register(
                    'board:' + Number(cute) + Number(shop),
                    rasterSurface(CW, BOARD_HEIGHT, (ctx) => {
                        paintBoardBase(ctx, cute, shop);
                    }),
                    0,
                    0,
                    false,
                );
            }
        for (const side of [0, 1]) {
            for (const grade of [1, 2, 3]) {
                this.register(
                    'token:' + side + ':' + grade,
                    rasterSurface(64, 64, (ctx) => {
                        paintClassicToken(ctx, side, grade, false);
                    }),
                    32,
                    26,
                );
            }
            this.register(
                'token:' + side + ':king',
                rasterSurface(64, 64, (ctx) => {
                    paintClassicToken(ctx, side, 1, true);
                }),
                32,
                26,
            );
        }
        for (const color of DISC_COLORS) {
            this.register(
                'disc:' + color,
                rasterSurface(64, 64, (ctx) => {
                    if (color === '#3e2e2350' || color === '#31261e50') {
                        const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
                        gradient.addColorStop(0, '#261b179e');
                        gradient.addColorStop(0.46, '#34241e65');
                        gradient.addColorStop(1, '#392b2900');
                        ctx.fillStyle = gradient;
                        ctx.fillRect(0, 0, 64, 64);
                    } else {
                        ctx.fillStyle = color;
                        ctx.beginPath();
                        ctx.arc(32, 32, 30, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }),
                32,
                32,
                false,
            );
        }
        for (const color of LINE_COLORS) {
            this.register(
                'line:' + color,
                rasterSurface(4, 4, (ctx) => {
                    ctx.fillStyle = color;
                    ctx.fillRect(0, 0, 4, 4);
                }),
                0,
                2,
                false,
            );
        }
        for (const color of RING_COLORS)
            for (const dashed of [false, true]) {
                this.register(
                    'ring:' + color + ':' + Number(dashed),
                    rasterSurface(96, 96, (ctx) => {
                        ctx.strokeStyle = color;
                        ctx.lineWidth = 4;
                        ctx.setLineDash(dashed ? [8, 6] : []);
                        ctx.beginPath();
                        ctx.arc(48, 48, 44, 0, Math.PI * 2);
                        ctx.stroke();
                    }),
                    48,
                    48,
                    false,
                );
            }
        for (const color of ARROW_COLORS) {
            this.register(
                'arrow:' + color,
                rasterSurface(20, 20, (ctx) => {
                    ctx.translate(16, 10);
                    ctx.beginPath();
                    ctx.moveTo(0, 0);
                    ctx.lineTo(-13, -6);
                    ctx.lineTo(-13, 6);
                    ctx.closePath();
                    ctx.fillStyle = color;
                    ctx.fill();
                    ctx.strokeStyle = '#fff0cf';
                    ctx.lineWidth = 1;
                    ctx.stroke();
                }),
                16,
                10,
            );
            this.register(
                'ghost:' + color,
                rasterSurface(48, 40, (ctx) => {
                    ctx.translate(24, 20);
                    ctx.beginPath();
                    for (let i = 0; i < 8; i++) {
                        const a = ((i + 0.5) * Math.PI) / 4;
                        const x = 21 * Math.cos(a),
                            y = 15 * Math.sin(a);
                        if (i) ctx.lineTo(x, y);
                        else ctx.moveTo(x, y);
                    }
                    ctx.closePath();
                    ctx.fillStyle = '#f3e3b3d9';
                    ctx.fill();
                    ctx.strokeStyle = color;
                    ctx.lineWidth = 2;
                    ctx.stroke();
                }),
                24,
                20,
            );
        }
    }
    prepareEffects() {
        prepareVfx(this, rasterSurface);
    }
    begin(raid = false) {
        this.instances.length = 0;
        this.lights.length = 2;
        this.raid = raid;
        this.options.ambient = raid ? this.raidAmbient : this.defaultAmbient;
        this.sun.intensity = raid ? 1.54 : 1.32;
        this.fill.intensity = raid ? 0.44 : 0.27;
    }
    pointLight(x, y, z, radius, color, intensity) {
        if (intensity <= 0) return;
        let i = this.lights.length - 2;
        if (i >= MAX_IMPACT_LIGHTS) {
            i = 0;
            for (let k = 1; k < MAX_IMPACT_LIGHTS; k++)
                if (this.lightPool[k].intensity < this.lightPool[i].intensity) i = k;
            if (this.lightPool[i].intensity >= intensity) return;
        }
        const l = this.lightPool[i];
        l.position[0] = x;
        l.position[1] = y;
        l.position[2] = z;
        l.color[0] = color[0];
        l.color[1] = color[1];
        l.color[2] = color[2];
        l.radius = radius;
        l.intensity = intensity;
        this.lights[i + 2] = l;
    }
    sprite(sprite, a, b, c, d, x, y, opacity = 1, emission = 0) {
        if (opacity <= 0 || Math.abs(a * d - b * c) < 1e-8) return;
        const index = this.instances.length;
        // Grow only CPU records for exceptional densely populated scenes. The GPU batch
        // stays fixed-capacity and GameKit automatically splits its consecutive chunks.
        const record =
            this.pool[index] ??
            (this.pool[index] = {
                material: null,
                matrix: new Float32Array(6),
                opacity: 1,
                emissiveIntensity: 0,
                z: 0,
            });
        const m = record.matrix;
        m[0] = a * sprite.width;
        m[1] = b * sprite.width;
        m[2] = c * sprite.height;
        m[3] = d * sprite.height;
        m[4] = x + a * sprite.x + c * sprite.y;
        m[5] = y + b * sprite.x + d * sprite.y;
        record.material = sprite.material;
        record.frame = sprite.frame ?? null;
        record.opacity = opacity;
        record.emissiveIntensity = emission;
        this.instances.push(record);
    }
    board(cute, shop) {
        // Keep the preloaded board and post-process targets across orientation changes.
        PROJECTION[4] = -2 / CH;
        this.sprite(
            this.get('board:' + Number(cute) + Number(shop)),
            1,
            0,
            0,
            CH / BOARD_HEIGHT,
            0,
            0,
        );
    }
    disc(x, y, rx, ry, color, opacity = 1) {
        this.sprite(this.get('disc:' + color), rx / 30, 0, 0, ry / 30, x, y, opacity);
    }
    ring(x, y, rx, ry, color, dashed = false, opacity = 1) {
        this.sprite(
            this.get('ring:' + color + ':' + Number(dashed)),
            rx / 44,
            0,
            0,
            ry / 44,
            x,
            y,
            opacity,
        );
    }
    line(a, b, color, width = 1, dash = null, opacity = 1) {
        const dx = b.x - a.x,
            dy = b.y - a.y,
            length = Math.hypot(dx, dy);
        if (length < 0.001) return;
        const ux = dx / length,
            uy = dy / length;
        const sprite = this.get('line:' + color);
        const segment = (start, end) => {
            const n = end - start;
            if (n <= 0) return;
            this.sprite(
                sprite,
                (ux * n) / 4,
                (uy * n) / 4,
                (-uy * width) / 4,
                (ux * width) / 4,
                a.x + ux * start,
                a.y + uy * start,
                opacity,
            );
        };
        if (!dash) segment(0, length);
        else
            for (let start = 0; start < length; start += dash[0] + dash[1]) {
                segment(start, Math.min(length, start + dash[0]));
            }
    }
    arrow(x, y, ux, uy, color) {
        this.sprite(this.get('arrow:' + color), ux, uy, -uy, ux, x, y);
    }
    ghost(x, y, color) {
        this.sprite(this.get('ghost:' + color), 1, 0, 0, 1, x, y);
    }
    token(side, grade, king, x, y, scale) {
        this.sprite(
            this.get('token:' + side + ':' + (king ? 'king' : grade)),
            scale,
            0,
            0,
            scale,
            x,
            y,
        );
    }
    render() {
        const { device, post, renderer } = this;
        device.bindRenderTarget(post.target);
        let sceneDraws;
        try {
            device.clear({ color: [0, 0, 0, 1] });
            sceneDraws = renderer.draw(this.instances, this.options);
        } finally {
            device.unbindRenderTarget(post.target);
        }
        const resolveDraws = post.resolve({
            exposure: this.raid ? 0.94 : 0.9,
            toneMapping: 'filmic',
            bloomIntensity: this.hdr ? (this.raid ? 0.46 : 0.35) : 0,
            bloomThreshold: this.raid ? 1.24 : 1.12,
            bloomKnee: this.raid ? 0.4 : 0.5,
        });
        this.last = {
            worldInstances: this.instances.length,
            sceneDraws,
            resolveDraws,
            instanceBytes: this.instances.length * renderer.instanceFloats * 4,
        };
    }
    stats() {
        return {
            ...this.last,
            materialCount: this.renderer.materials.size,
            surfaceMaterials: this.mapCount,
            lighting: 'relief',
            hdr: this.hdr,
            activeLights: this.lights.length,
            bloom: this.hdr,
            normalOrmLayers: this.renderer.dataAtlasLayers,
            atlasLayers: this.renderer.colorAtlasLayers,
            atlasSize: ATLAS_SIZE,
            imageTexUploadCount: this.device.stats.imageTexUploadCount,
            imageTexUploadBytes: this.device.stats.imageTexUploadBytes,
        };
    }
}
