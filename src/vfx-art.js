// Authored effect texture shapes are rasterized and uploaded once during loading.
const COLORS = {
    gold: { hex: '#ffc86a', core: '#fff6c9', rgb: [1, 0.66, 0.22] },
    azure: { hex: '#73d6ff', core: '#effdff', rgb: [0.26, 0.72, 1] },
    jade: { hex: '#7af0b1', core: '#edffdf', rgb: [0.26, 1, 0.55] },
    flame: { hex: '#ff8552', core: '#fff0a1', rgb: [1, 0.34, 0.08] },
};
function radial(ctx, size, color, core, opacity = 1) {
    const half = size / 2,
        g = ctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0, core);
    g.addColorStop(0.15, core);
    g.addColorStop(0.42, color);
    g.addColorStop(1, 'transparent');
    ctx.globalAlpha = opacity;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    ctx.globalAlpha = 1;
}
export function prepareVfx(world, rasterSurface) {
    const size = 96,
        mid = size / 2;
    for (const [name, c] of Object.entries(COLORS)) {
        const emissive = { emissiveColor: c.rgb };
        world.register(
            'fx:flare:' + name,
            rasterSurface(size, size, (ctx) => radial(ctx, size, c.hex, c.core)),
            mid,
            mid,
            false,
            emissive,
        );
        world.register(
            'fx:ring:' + name,
            rasterSurface(size, size, (ctx) => {
                const g = ctx.createRadialGradient(mid, mid, 0, mid, mid, mid);
                g.addColorStop(0, 'transparent');
                g.addColorStop(0.56, 'transparent');
                g.addColorStop(0.72, c.hex + '28');
                g.addColorStop(0.81, c.core);
                g.addColorStop(0.86, c.hex + 'b8');
                g.addColorStop(1, 'transparent');
                ctx.fillStyle = g;
                ctx.fillRect(0, 0, size, size);
            }),
            mid,
            mid,
            false,
            emissive,
        );
        world.register(
            'fx:slash:' + name,
            rasterSurface(size, size, (ctx) => {
                const grad = ctx.createLinearGradient(8, 80, 88, 18);
                grad.addColorStop(0, 'transparent');
                grad.addColorStop(0.35, c.hex + 'aa');
                grad.addColorStop(0.72, c.core);
                grad.addColorStop(1, c.hex + '55');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.moveTo(5, 78);
                ctx.bezierCurveTo(25, 34, 55, 7, 92, 12);
                ctx.bezierCurveTo(59, 22, 44, 57, 5, 78);
                ctx.fill();
                ctx.strokeStyle = c.core + 'dd';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(11, 69);
                ctx.quadraticCurveTo(49, 22, 89, 13);
                ctx.stroke();
            }),
            mid,
            mid,
            false,
            emissive,
        );
        world.register(
            'fx:spark:' + name,
            rasterSurface(48, 24, (ctx) => {
                const g = ctx.createLinearGradient(0, 12, 48, 12);
                g.addColorStop(0, 'transparent');
                g.addColorStop(0.52, c.hex);
                g.addColorStop(0.9, c.core);
                g.addColorStop(1, 'transparent');
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.moveTo(0, 12);
                ctx.lineTo(40, 6);
                ctx.lineTo(48, 12);
                ctx.lineTo(40, 18);
                ctx.closePath();
                ctx.fill();
            }),
            24,
            12,
            false,
            emissive,
        );
        world.register(
            'fx:star:' + name,
            rasterSurface(48, 48, (ctx) => {
                ctx.fillStyle = c.core;
                ctx.beginPath();
                for (let i = 0; i < 8; i++) {
                    const a = (i * Math.PI) / 4 - Math.PI / 2,
                        r = i % 2 ? 4 : 21,
                        x = 24 + Math.cos(a) * r,
                        y = 24 + Math.sin(a) * r;
                    if (i) ctx.lineTo(x, y);
                    else ctx.moveTo(x, y);
                }
                ctx.closePath();
                ctx.fill();
            }),
            24,
            24,
            false,
            emissive,
        );
    }
    for (const [name, color] of [
        ['smoke', '#806d62'],
        ['dust', '#bda47f'],
        ['soul', '#d6eee1'],
    ]) {
        world.register(
            'fx:' + name,
            rasterSurface(size, size, (ctx) => {
                for (const [x, y, r] of [
                    [42, 48, 32],
                    [24, 45, 18],
                    [62, 35, 22],
                    [62, 60, 19],
                    [35, 23, 17],
                ]) {
                    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
                    g.addColorStop(0, color + 'b0');
                    g.addColorStop(0.55, color + '58');
                    g.addColorStop(1, 'transparent');
                    ctx.fillStyle = g;
                    ctx.fillRect(0, 0, size, size);
                }
            }),
            mid,
            mid,
            false,
        );
    }
}
