import { loadPbrMaps } from '../vendor/rendering.js';
import { BOSS_TYPES } from './raid.js';
import { viewProj } from './board-art.js';

let rigs;
const portraits = new Map();
export const isBoss = (u) => Object.hasOwn(BOSS_TYPES, u.t || u);
export async function loadBossArt(world) {
    const [response, { image, textures }] = await Promise.all([
        fetch(new URL('../assets/raid/boss-atlas.json', import.meta.url)),
        loadPbrMaps({
            albedo: new URL('../assets/raid/boss-atlas.png', import.meta.url),
            normal: new URL('../assets/raid/boss-normal.png', import.meta.url),
            ormh: new URL('../assets/raid/boss-ormh.png', import.meta.url),
        }),
    ]);
    if (!response.ok) throw new Error('Missing boss atlas mapping');
    const data = await response.json();
    if (textures.albedo.width !== data.width || textures.albedo.height !== data.height)
        throw new Error('Boss atlas size mismatch');
    const parts = [];
    for (const type of Object.keys(BOSS_TYPES)) {
        const rig = data.rigs[type];
        if (
            !rig ||
            !Number.isFinite(rig.baseHeight) ||
            rig.baseHeight <= 0 ||
            !Array.isArray(rig.parts) ||
            !rig.parts.length
        )
            throw new Error('Invalid boss rig ' + type);
        for (const part of rig.parts) {
            if (
                !part.name.startsWith(type + '.') ||
                ![part.offset, part.scale].every(
                    (pair) =>
                        Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite),
                ) ||
                part.scale.some((value) => value <= 0)
            )
                throw new Error('Invalid boss part ' + part.name);
            parts.push(part);
        }
    }
    const frames = Object.fromEntries(
        parts.map(({ name, frame, pivot }) => [name, { frame, pivot }]),
    );
    if (Object.keys(frames).length !== parts.length) throw new Error('Duplicate boss part');
    const atlas = world.registerAtlas(
        {
            image,
            textures,
            mapping: { width: data.width, height: data.height, frames },
            factors: { normalStrength: 1.1, emissiveColor: [1, 0.85, 0.63], emissiveIntensity: 1 },
        },
        'boss:',
    );
    rigs = data.rigs;
    for (const [type, rig] of Object.entries(rigs)) {
        const portrait = document.createElement('canvas');
        portrait.width = portrait.height = 128;
        drawPortrait(atlas, rig, portrait);
        portraits.set(type, portrait);
    }
    document.getElementById('raidPortrait').getContext('2d').drawImage(portraits.get('b03'), 0, 0);
}
export function showRaidPortrait(type) {
    const avatar = document.querySelector('.team.right .king-avatar');
    if (avatar.dataset.boss === type) return;
    avatar.dataset.boss = type;
    avatar.querySelector('canvas')?.remove();
    if (type) avatar.append(portraits.get(type));
}
// Reuse the decoded atlas once on the mode picker, before the splash closes.
function drawPortrait(atlas, rig, canvas) {
    const ctx = canvas.getContext('2d');
    const scale = (canvas.height * 0.76) / rig.baseHeight;
    for (const part of rig.parts) {
        ctx.save();
        ctx.translate(canvas.width / 2, canvas.height * 0.88);
        ctx.scale(scale, scale);
        ctx.translate(...part.offset);
        ctx.rotate(part.rotation ?? 0);
        ctx.scale(...part.scale);
        const sprite = atlas.get(part.name);
        ctx.drawImage(
            atlas.image,
            ...sprite.frame,
            sprite.x,
            sprite.y,
            sprite.width,
            sprite.height,
        );
        ctx.restore();
    }
}
// Visual motion only. The authoritative arrival and damage remain at the model's strike end.
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => {
    const t = clamp01(v);
    return t * t * (3 - 2 * t);
};
const pulse = (v) => Math.sin(Math.PI * clamp01(v));
export function bossVisualMotion(u, action, phase) {
    if (action.kind !== 'attack') return null;
    const pattern = action.pattern;
    // A stationary sequence is a single cast, not another full jump on each tick.
    if (action.waveIndex > 0 && pattern === 'slam')
        return { x: action.fromX, y: action.fromY, z: 0 };
    const travel = pattern === 'charge' ? phase ** 1.35 : smooth(phase);
    const lift =
        pattern === 'pounce'
            ? 68 * 4 * phase * (1 - phase)
            : pattern === 'slam'
              ? 28 * (phase < 0.45 ? smooth(phase / 0.45) : 1 - ((phase - 0.45) / 0.55) ** 2)
              : 0;
    return {
        x: action.fromX + (action.toX - action.fromX) * travel,
        y: action.fromY + (action.toY - action.fromY) * travel,
        z: lift,
    };
}
const PROFILES = {
    melee: { windup: 0.13, stretch: 0.09, tilt: 0.25, recovery: 0.12, legSwing: 0.2 },
    shot: { windup: 0.13, stretch: 0.06, tilt: 0.12, recovery: 0.12, legSwing: 0.2 },
    sweep: { windup: 0.13, stretch: 0.09, tilt: 0.25, recovery: 0.12, legSwing: 0.1 },
    slam: { windup: 0.18, stretch: 0.08, tilt: 0.07, recovery: 0.24, legSwing: 0.16 },
    charge: { windup: 0.22, stretch: 0.23, tilt: 0.2, recovery: 0.16, legSwing: 0.29 },
    pounce: { windup: 0.27, stretch: 0.15, tilt: 0.17, recovery: 0.29, legSwing: 0.32 },
};
export function drawBossArt(world, u, pos, p, depth, pose, wall, opacity, death, recovery = 0) {
    const rig = rigs[u.t];
    const action = u.act;
    const pattern = action?.pattern ?? BOSS_TYPES[u.t].pattern;
    const sweep = pattern === 'sweep';
    const profile = PROFILES[pattern];
    const move = pose.kind === 'move';
    const channeling = action?.waveIndex > 0 && pattern === 'slam';
    const strike = !channeling && pose.kind === 'attack';
    const windup = !channeling && pose.kind === 'windup';
    const phase = pose.phase;
    const swing = pulse(phase);
    const charge = windup ? phase : strike ? 1 - smooth(phase / 0.35) : 0;
    const landing = strike ? smooth((phase - 0.78) / 0.22) : recovery;
    const from = action ? viewProj(action.fromX, action.fromY) : p;
    const to = sweep
        ? viewProj(action.fromX + action.dx, action.fromY + action.dy)
        : action
          ? viewProj(action.toX, action.toY)
          : p;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const distance = Math.hypot(dx, dy);
    const lateral = distance ? Math.abs(dx) / distance : 1;
    const boardDx = sweep ? action.dx : action ? action.toX - action.fromX : 0;
    const face = (boardDx ? Math.sign(dx) : pose.face) * (rig.facing ?? 1);
    // Foreshorten a vertical charge; a 2D side-view sprite cannot be turned into a rear view.
    const foreshorten = pattern === 'charge' && (windup || strike) ? 0.84 + 0.16 * lateral : 1;
    const lean = pose.lean * 0.65 - profile.tilt * charge + (strike ? profile.tilt * swing : 0);
    const stretch =
        pose.stretch *
        foreshorten *
        (1 + profile.stretch * (strike ? swing : 0) + profile.recovery * 0.45 * landing);
    const squash = pose.squash * (1 - profile.windup * charge - profile.recovery * landing);
    const scale = (87 * depth) / rig.baseHeight;
    const a = scale * face * Math.cos(lean) * stretch * (1 + 0.25 * death);
    const b = scale * Math.sin(lean) * stretch * (1 + 0.25 * death);
    const c = -scale * face * Math.sin(lean) * squash * (1 - 0.78 * death);
    const d = scale * Math.cos(lean) * squash * (1 - 0.78 * death);
    // Plant the feet near the origin while the upper body winds back and cuts across.
    const reach = sweep ? (depth * (12 * swing * Number(strike) - 5 * charge)) / distance : 0;
    const tx = p.x + dx * reach;
    const ty = p.y - pos.z + pose.bob + 4 * depth * charge + dy * reach;
    for (const part of rig.parts) {
        const [x, y] = part.offset;
        const [sx, sy] = part.scale;
        const tag = part.tag;
        let rot = 0;
        let legY = 0;
        if (tag.startsWith('leg')) {
            let sign = tag.includes('Back') ? -1 : 1;
            if (tag.endsWith('2')) sign *= -1;
            const step = Math.sin(phase * Math.PI * 4) * sign;
            // Rotate at the authored joint, never translate the attachment away from the body.
            rot = move
                ? profile.legSwing * step
                : windup
                  ? -0.13 * charge * sign
                  : strike
                    ? (profile.legSwing * swing - 0.13 * charge) * sign
                    : -0.12 * landing * sign;
            legY = move ? -1.5 * Math.max(0, step) : 0;
        } else if (tag === 'tail') {
            rot = Math.sin(wall * 0.005 + u.id) * 0.055 + (move || strike ? 0.2 * swing : 0);
        } else if (tag === 'mountHead') {
            // Only the tiger's head is a self-contained sprite. Boar muzzle/tusks
            // and turtle shell curls have separate authored attachments; keep their rigid fit.
            if (pattern === 'pounce' || sweep) rot = -0.13 * charge + 0.16 * swing * Number(strike);
        }
        rot += part.rotation ?? 0;
        const pc = Math.cos(rot);
        const ps = Math.sin(rot);
        world.sprite(
            world.get('boss:' + part.name),
            (a * pc + c * ps) * sx,
            (b * pc + d * ps) * sx,
            (-a * ps + c * pc) * sy,
            (-b * ps + d * pc) * sy,
            tx + a * x + c * (y + legY),
            ty + b * x + d * (y + legY),
            opacity,
            0.08 * pose.hit ** 2 + 0.06 * charge,
        );
    }
}
