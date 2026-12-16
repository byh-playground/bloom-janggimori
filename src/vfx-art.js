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
    // Embossed gold medallion. The existing material authoring builds its normal/ORM
    // once, so actual coin particles share the same PBR quad batch and HDR lighting.
    world.register(
        'fx:gold-coin',
        rasterSurface(64, 64, (ctx) => {
            const edge = ctx.createLinearGradient(9, 6, 55, 58);
            edge.addColorStop(0, '#fff0aa');
            edge.addColorStop(0.28, '#f8ca60');
            edge.addColorStop(0.62, '#d99c42');
            edge.addColorStop(1, '#79502c');
            ctx.fillStyle = '#70401d';
            ctx.beginPath();
            ctx.ellipse(32, 34, 26, 27, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = edge;
            ctx.beginPath();
            ctx.arc(32, 30, 25, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#ffebac';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(32, 30, 21, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = '#a96928';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(32, 30, 17, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = '#a96928';
            ctx.beginPath();
            ctx.moveTo(32, 17);
            ctx.lineTo(44, 30);
            ctx.lineTo(32, 43);
            ctx.lineTo(20, 30);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#fff1bf';
            ctx.beginPath();
            ctx.moveTo(32, 19);
            ctx.lineTo(40, 30);
            ctx.lineTo(32, 40);
            ctx.lineTo(24, 30);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#fff8da';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(32, 30, 23, 3.7, 4.9);
            ctx.stroke();
        }),
        32,
        32,
        false,
        { surface: 'part', emissiveColor: [1, 0.68, 0.18] },
    );
    // Solo raid tiles stay distinguishable by edge pattern as well as by colour.
    for (const urgent of [false, true]) {
        world.register(
            urgent ? 'fx:raid-urgent' : 'fx:raid-later',
            rasterSurface(size, size, (ctx) => {
                const fill = ctx.createLinearGradient(0, 0, 0, size);
                fill.addColorStop(0, urgent ? '#ff183ad6' : '#ffb228b5');
                fill.addColorStop(1, urgent ? '#cc0528fa' : '#f76b00e8');
                ctx.beginPath();
                ctx.roundRect(5, 5, size - 10, size - 10, 14);
                ctx.fillStyle = fill;
                ctx.fill();
                ctx.lineWidth = 8;
                ctx.strokeStyle = urgent ? '#931129' : '#ae4608';
                ctx.stroke();
                ctx.beginPath();
                ctx.roundRect(10, 10, size - 20, size - 20, 10);
                if (!urgent) ctx.setLineDash([14, 10]);
                ctx.strokeStyle = urgent ? '#fff4ea' : '#fff2a3';
                ctx.lineWidth = urgent ? 5 : 4;
                ctx.stroke();
            }),
            mid,
            mid,
            false,
            { emissiveColor: urgent ? [1, 0.01, 0.04] : [1, 0.3, 0.01] },
        );
    }
    // Shared atlas decals; no per-frame rasterization or material creation.
    world.register(
        'fx:raid-cell',
        rasterSurface(size, size, (ctx) => {
            const glow = ctx.createLinearGradient(0, 4, 0, size - 4);
            glow.addColorStop(0, '#f538258c');
            glow.addColorStop(1, '#ac1021df');
            ctx.beginPath();
            ctx.roundRect(4, 4, 88, 88, 12);
            ctx.fillStyle = glow;
            ctx.fill();
            ctx.lineWidth = 6;
            ctx.strokeStyle = '#970e19';
            ctx.stroke();
            ctx.save();
            ctx.clip();
            ctx.strokeStyle = '#ffd59655';
            ctx.lineWidth = 3;
            for (let x = -96; x < 192; x += 19) {
                ctx.beginPath();
                ctx.moveTo(x, 0);
                ctx.lineTo(x + 96, 96);
                ctx.stroke();
            }
            ctx.restore();
            ctx.strokeStyle = '#fff3c6';
            ctx.lineWidth = 5;
            for (const [x, y, dx, dy] of [
                [9, 9, 1, 1],
                [87, 9, -1, 1],
                [9, 87, 1, -1],
                [87, 87, -1, -1],
            ]) {
                ctx.beginPath();
                ctx.moveTo(x + dx * 16, y);
                ctx.lineTo(x, y);
                ctx.lineTo(x, y + dy * 16);
                ctx.stroke();
            }
        }),
        mid,
        mid,
        false,
        { emissiveColor: [1, 0.04, 0.02] },
    );
    world.register(
        'fx:chip',
        rasterSurface(32, 24, (ctx) => {
            ctx.beginPath();
            ctx.moveTo(3, 18);
            ctx.lineTo(10, 4);
            ctx.lineTo(29, 8);
            ctx.lineTo(23, 18);
            ctx.closePath();
            ctx.fillStyle = '#ffae42';
            ctx.fill();
            ctx.strokeStyle = '#8a3116';
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(11, 7);
            ctx.lineTo(23, 10);
            ctx.strokeStyle = '#fff8c9';
            ctx.stroke();
        }),
        16,
        12,
        false,
        { emissiveColor: [1, 0.3, 0.04] },
    );
    world.register(
        'fx:raid-crack',
        rasterSurface(size, size, (ctx) => {
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            for (let i = 0; i < 7; i++) {
                const a = (i * Math.PI * 2) / 7;
                const points = [[48, 48]];
                for (let j = 1; j <= 4; j++) {
                    const r = j * (8 + (i % 3));
                    const angle = a + Math.sin(i * 5 + j * 2) * 0.24;
                    points.push([48 + Math.cos(angle) * r, 48 + Math.sin(angle) * r]);
                }
                ctx.beginPath();
                points.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
                ctx.strokeStyle = '#55362cba';
                ctx.lineWidth = 2.8;
                ctx.stroke();
                ctx.strokeStyle = '#f4c69360';
                ctx.lineWidth = 0.9;
                ctx.stroke();
            }
        }),
        mid,
        mid,
        false,
    );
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
