import { rasterSurface } from './sprite-world.js';
import { BOSS_TYPES } from './raid.js';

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
export function drawBossArt(world, u, pos, p, depth, pose, wall, opacity, death) {
    const rig = rigs[u.t];
    const move = pose.kind === 'move';
    const strike = pose.kind === 'raidStrike';
    const windup = pose.kind === 'raidWindup';
    const swing = Math.sin(pose.phase * Math.PI);
    const pattern = BOSS_TYPES[u.t].pattern;
    const lean = pose.lean + (strike && pattern === 'charge' ? 0.16 * swing : 0);
    const stretch = pose.stretch * (strike && pattern === 'charge' ? 1 + 0.18 * swing : 1);
    const squash = pose.squash * (windup ? 1 - 0.1 * swing : 1);
    const scale = (87 * depth) / rig.baseHeight;
    const a = scale * pose.face * Math.cos(lean) * stretch * (1 + 0.25 * death);
    const b = scale * Math.sin(lean) * stretch * (1 + 0.25 * death);
    const c = -scale * pose.face * Math.sin(lean) * squash * (1 - 0.78 * death);
    const d = scale * Math.cos(lean) * squash * (1 - 0.78 * death);
    const tx = p.x;
    const ty = p.y - pos.z + pose.bob;
    for (const part of rig.parts) {
        let [x, y] = part.offset;
        const [sx, sy] = part.scale;
        const tag = part.tag;
        let rot = 0;
        if (tag.startsWith('leg')) {
            let sign = tag.includes('Back') ? -1 : 1;
            if (tag.endsWith('2')) sign *= -1;
            const step = Math.sin(pose.phase * Math.PI * 4) * sign;
            rot = move ? 0.22 * step : strike ? 0.28 * swing * sign : 0;
            y -= move ? 5 * Math.max(0, step) : strike && pattern === 'pounce' ? 6 * swing : 0;
        } else if (tag === 'tail') {
            rot = Math.sin(wall * 0.005 + u.id) * 0.055 + (move ? 0.13 * swing : 0);
        }
        const pc = Math.cos(rot),
            ps = Math.sin(rot);
        world.sprite(
            world.get('boss:' + part.name),
            (a * pc + c * ps) * sx,
            (b * pc + d * ps) * sx,
            (-a * ps + c * pc) * sy,
            (-b * ps + d * pc) * sy,
            tx + a * x + c * y,
            ty + b * x + d * y,
            opacity,
            0.19 * pose.hit ** 3,
        );
    }
}
