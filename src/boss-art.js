import { rasterSurface } from './sprite-world.js';
import { BOSS_TYPES } from './raid.js';
import { viewProj } from './board-art.js';

let rigs;
export const isBoss = (u) => Object.hasOwn(BOSS_TYPES, u.t || u);
export async function loadBossArt(world) {
    const image = new Image();
    image.src = new URL('../assets/raid/boss-atlas.png', import.meta.url).href;
    const [response] = await Promise.all([
        fetch(new URL('../assets/raid/boss-atlas.json', import.meta.url)),
        image.decode(),
    ]);
    if (!response.ok) throw new Error('Missing boss atlas mapping');
    const data = await response.json();
    if (image.width !== data.width || image.height !== data.height)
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
                ![part.pivot, part.offset, part.scale].every(
                    (pair) =>
                        Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite),
                ) ||
                part.scale.some((value) => value <= 0)
            )
                throw new Error('Invalid boss part ' + part.name);
            parts.push(part);
        }
    }
    world.registerAtlas(
        rasterSurface(data.width, data.height, (ctx) => ctx.drawImage(image, 0, 0)),
        parts,
    );
    rigs = data.rigs;
}
// Visual motion only. The authoritative arrival and damage remain at the model's strike end.
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => {
    const t = clamp01(v);
    return t * t * (3 - 2 * t);
};
const pulse = (v) => Math.sin(Math.PI * clamp01(v));
export function bossVisualMotion(u, action, phase) {
    if (action.kind !== 'raidStrike') return null;
    const pattern = BOSS_TYPES[u.t].pattern;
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
    slam: { windup: 0.18, stretch: 0.08, tilt: 0.07, recovery: 0.24, legSwing: 0.16 },
    charge: { windup: 0.22, stretch: 0.23, tilt: 0.2, recovery: 0.16, legSwing: 0.29 },
    pounce: { windup: 0.27, stretch: 0.15, tilt: 0.17, recovery: 0.29, legSwing: 0.32 },
};
export function drawBossArt(world, u, pos, p, depth, pose, wall, opacity, death, recovery = 0) {
    const rig = rigs[u.t];
    const pattern = BOSS_TYPES[u.t].pattern;
    const profile = PROFILES[pattern];
    const move = pose.kind === 'move';
    const strike = pose.kind === 'raidStrike';
    const windup = pose.kind === 'raidWindup';
    const phase = pose.phase;
    const swing = pulse(phase);
    const charge = windup ? smooth(phase / 0.6) * (1 - 0.08 * pulse(phase * 2)) : 0;
    const landing = strike ? smooth((phase - 0.78) / 0.22) : recovery;
    const action = u.act;
    const from = action ? viewProj(action.fromX, action.fromY) : p;
    const to = action
        ? viewProj(action.landingX ?? action.toX, action.landingY ?? action.toY)
        : p;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const distance = Math.hypot(dx, dy);
    const lateral = distance ? Math.abs(dx) / distance : 1;
    const boardDx = action ? (action.landingX ?? action.toX) - action.fromX : 0;
    const face = boardDx ? Math.sign(dx) : pose.face;
    // Foreshorten a vertical charge; a 2D side-view sprite cannot be turned into a rear view.
    const foreshorten = pattern === 'charge' && (windup || strike) ? 0.84 + 0.16 * lateral : 1;
    const lean =
        pose.lean * 0.65 +
        (windup ? -profile.tilt * charge : strike ? profile.tilt * swing : 0);
    const stretch =
        pose.stretch *
        foreshorten *
        (1 + profile.stretch * (strike ? swing : 0) + profile.recovery * 0.45 * landing);
    const squash =
        pose.squash * (1 - profile.windup * charge - profile.recovery * landing);
    const scale = (87 * depth) / rig.baseHeight;
    const a = scale * face * Math.cos(lean) * stretch * (1 + 0.25 * death);
    const b = scale * Math.sin(lean) * stretch * (1 + 0.25 * death);
    const c = -scale * face * Math.sin(lean) * squash * (1 - 0.78 * death);
    const d = scale * Math.cos(lean) * squash * (1 - 0.78 * death);
    const tx = p.x;
    const ty = p.y - pos.z + pose.bob + 4 * depth * charge;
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
                    ? profile.legSwing * swing * sign
                    : -0.12 * landing * sign;
            legY = move ? -1.5 * Math.max(0, step) : 0;
        } else if (tag === 'tail') {
            rot = Math.sin(wall * 0.005 + u.id) * 0.055 + (move || strike ? 0.2 * swing : 0);
        } else if (tag === 'mountHead') {
            // Only the tiger's head is a self-contained sprite. Boar muzzle/tusks
            // and turtle shell curls have separate authored attachments; keep their rigid fit.
            if (pattern === 'pounce') rot = -0.13 * charge + 0.16 * swing * Number(strike);
        }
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
