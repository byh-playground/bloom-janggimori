import { statelessRandom } from '../vendor/deterministic.js';
import { proj } from './board-art.js';

// Pure presentation sampling. Attack/HP/cooldown/positions remain the model's responsibility.
const STYLES = {
    p: { color: 'gold', kind: 'thrust', power: 0.88, sparks: 7 },
    g: { color: 'azure', kind: 'slash', power: 0.85, sparks: 8 },
    h: { color: 'azure', kind: 'charge', power: 1.1, sparks: 10 },
    e: { color: 'jade', kind: 'shock', power: 1.22, sparks: 12 },
    c: { color: 'flame', kind: 'burst', power: 1.5, sparks: 15 },
    r: { color: 'gold', kind: 'charge', power: 1.18, sparks: 10 },
    k: { color: 'gold', kind: 'slash', power: 1.16, sparks: 11 },
};
const RGB = {
    gold: [1, 0.68, 0.26],
    azure: [0.25, 0.65, 1],
    jade: [0.23, 1, 0.5],
    flame: [1, 0.36, 0.12],
};
const sat = (x) => Math.max(0, Math.min(1, x));
const random = (seed, i) => statelessRandom(seed, i) / 4294967296;
const shape = (world, key, x, y, w, h, angle = 0, alpha = 1, emission = 0) => {
    if (alpha <= 0.005 || w <= 0 || h <= 0) return;
    const sprite = world.get('fx:' + key),
        c = Math.cos(angle),
        s = Math.sin(angle);
    world.sprite(
        sprite,
        (c * w) / sprite.width,
        (s * w) / sprite.width,
        (-s * h) / sprite.height,
        (c * h) / sprite.height,
        x,
        y,
        sat(alpha),
        emission,
    );
};
const fx = (world, kind, color, x, y, w, h, angle, alpha, emission) =>
    shape(world, kind + ':' + color, x, y, w, h, angle, alpha, emission);
function poseAngle(a) {
    const from = proj(a.fromX, a.fromY),
        to = proj(a.toX, a.toY);
    return Math.atan2(to.y - from.y, to.x - from.x);
}
export function drawAttackMotion(world, u, pos, timeMs) {
    const a = u.act;
    if (!a) return;
    const style = STYLES[u.t],
        phase = sat((timeMs - a.startMs) / Math.max(1, a.endMs - a.startMs));
    const p = proj(pos.x, pos.y),
        angle = poseAngle(a),
        swing = Math.sin(phase * Math.PI);
    const attacking = a.kind === 'attack' || a.kind.startsWith('counter');
    const move = a.kind === 'move' || a.kind === 'return';
    if (attacking) {
        const dx = Math.cos(angle),
            dy = Math.sin(angle),
            strength = style.power * swing;
        // A short directional trail anchored to the moving body, not a fake projectile.
        fx(
            world,
            'spark',
            style.color,
            p.x - dx * 11,
            p.y - 13 - dy * 10,
            36 + strength * 23,
            9 + strength * 5,
            angle,
            0.5 * swing,
            0.45 * swing,
        );
        if (style.kind === 'thrust' || style.kind === 'slash')
            fx(
                world,
                'slash',
                style.color,
                p.x + dx * 8,
                p.y - 21 + dy * 7,
                43,
                40,
                angle + 0.65,
                0.5 * swing,
                0.65 * swing,
            );
        if (style.kind === 'charge' || style.kind === 'shock' || style.kind === 'burst') {
            shape(
                world,
                'dust',
                p.x - dx * 15,
                p.y + 4 - dy * 5,
                34 + strength * 20,
                17 + strength * 5,
                angle,
                0.35 * swing,
            );
        }
    } else if (
        move &&
        (style.kind === 'charge' || style.kind === 'shock' || style.kind === 'burst')
    ) {
        const f = Math.sin(phase * Math.PI * 2) ** 2;
        shape(world, 'dust', p.x - Math.cos(angle) * 12, p.y + 2, 30 + f * 15, 15, angle, 0.24 * f);
    }
}
function impactStyle(e) {
    if (e.kind === 'counter') return { color: 'azure', kind: 'slash', power: 1.12, sparks: 10 };
    return STYLES[e.sourceType] ?? STYLES.p;
}
export function collectImpactLights(world, events, timeMs) {
    for (const e of events) {
        if (e.kind !== 'hit' && e.kind !== 'counter' && e.kind !== 'death') continue;
        const age = Math.max(0, timeMs - e.timeMs);
        if (age >= 230) continue;
        const st = impactStyle(e),
            p = proj(e.x, e.y),
            fall = (1 - age / 230) ** 2;
        const power = e.kind === 'death' ? 1.35 : st.power;
        world.pointLight(p.x, p.y - 15, 40, 82 * power, RGB[st.color], (0.6 + power * 0.82) * fall);
    }
}
export function drawImpactEffects(world, events, timeMs) {
    for (const e of events) {
        const age = Math.max(0, timeMs - e.timeMs),
            t = sat(age / e.lifeMs),
            p = proj(e.x, e.y);
        if (t >= 1) continue;
        const seed =
            ((e.sourceId ?? e.art?.id ?? 1) * 65537 + e.x * 97 + e.y * 181 + e.timeMs) >>> 0;
        if (e.kind === 'miss') {
            shape(world, 'dust', p.x, p.y + 2, 30 + t * 28, 16 + t * 8, 0, 0.4 * (1 - t) ** 2);
            continue;
        }
        const st = impactStyle(e),
            color = st.color;
        const power = st.power * (1 + 0.11 * ((e.sourceStar ?? 1) - 1));
        const angle = Math.atan2(
            p.y - proj(e.fromX ?? e.x, e.fromY ?? e.y).y,
            p.x - proj(e.fromX ?? e.x, e.fromY ?? e.y).x,
        );
        if (e.kind === 'death') {
            const f = sat(age / 550);
            shape(
                world,
                'soul',
                p.x,
                p.y - 15 - f * 25,
                38 + f * 25,
                40 + f * 16,
                0,
                0.56 * (1 - f),
            );
            fx(
                world,
                'ring',
                color,
                p.x,
                p.y + 1,
                29 + f * 76,
                13 + f * 32,
                0,
                0.65 * (1 - f),
                0.65 * (1 - f),
            );
            for (let i = 0; i < 8; i++) {
                const a = random(seed, i) * Math.PI * 2,
                    dist = 8 + f * (17 + random(seed, i + 10) * 17);
                fx(
                    world,
                    'star',
                    color,
                    p.x + Math.cos(a) * dist,
                    p.y - 16 - f * 32 + Math.sin(a) * dist * 0.5,
                    7 * (1 - f) + 2,
                    8 * (1 - f) + 2,
                    a,
                    0.9 * (1 - f),
                    0.5 * (1 - f),
                );
            }
            continue;
        }
        if (e.kind !== 'hit' && e.kind !== 'counter') continue;
        const flash = (1 - sat(age / 150)) ** 2;
        const wave = sat(age / (st.kind === 'burst' ? 380 : 270));
        const x = p.x,
            y = p.y - 18;
        // Flash at the true contact point; separate shape, light, and lingering debris.
        fx(
            world,
            'flare',
            color,
            x,
            y,
            34 * power * (1 + flash * 0.35),
            32 * power,
            0,
            0.83 * flash,
            2.6 * flash,
        );
        if (st.kind === 'slash' || st.kind === 'thrust' || e.kind === 'counter') {
            fx(
                world,
                'slash',
                color,
                x,
                y,
                65 * power,
                58 * power,
                angle + 0.7,
                0.94 * (1 - sat(age / 230)),
                1.6 * flash,
            );
        }
        if (
            st.kind === 'shock' ||
            st.kind === 'burst' ||
            st.kind === 'charge' ||
            e.kind === 'counter'
        ) {
            fx(
                world,
                'ring',
                color,
                p.x,
                p.y + 1,
                (22 + wave * 86) * power,
                (10 + wave * 41) * power,
                0,
                0.84 * (1 - wave),
                0.8 * (1 - wave),
            );
        }
        if (st.kind === 'burst') {
            const f = sat(age / 520);
            for (let i = 0; i < 4; i++) {
                const a = random(seed, i + 40) * Math.PI * 2;
                shape(
                    world,
                    'smoke',
                    x + Math.cos(a) * (8 + f * 17),
                    y - 8 - f * 18 + Math.sin(a) * f * 15,
                    28 + f * 27,
                    26 + f * 25,
                    a,
                    0.55 * (1 - f),
                );
            }
        } else if (st.kind === 'shock' || st.kind === 'charge') {
            shape(
                world,
                'dust',
                p.x,
                p.y + 3,
                35 + wave * 40,
                16 + wave * 15,
                0,
                0.46 * (1 - wave),
            );
        }
        const f = sat(age / 460);
        for (let i = 0; i < st.sparks; i++) {
            const a = random(seed, i) * Math.PI * 2,
                speed = 22 + random(seed, i + 32) * 30;
            const dist = 6 + (1 - (1 - f) ** 2) * speed * power;
            const xx = x + Math.cos(a) * dist,
                yy = y + Math.sin(a) * dist * 0.72 + f * f * 13;
            fx(
                world,
                'spark',
                color,
                xx,
                yy,
                (7 + random(seed, i + 64) * 12) * (1 - f * 0.65),
                3.2 * (1 - f * 0.5),
                a,
                0.88 * (1 - f),
                1.15 * (1 - f),
            );
        }
    }
}
