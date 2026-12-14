// Only text uses the browser's native fonts; the board and every character use GPU-instanced sprites.
const SVG_NS = 'http://www.w3.org/2000/svg';
const layer = document.getElementById('boardLabels');
const nodes = [];
const measurements = new Map();
const measure = document.createElementNS(SVG_NS, 'text');
measure.setAttribute('visibility', 'hidden');
layer.append(measure);
let used = 0;

function attributes(node, values) {
    for (const [key, value] of Object.entries(values)) {
        const next = String(value);
        if (node.getAttribute(key) !== next) node.setAttribute(key, next);
    }
}

export function beginLabels() {
    used = 0;
}
export function endLabels() {
    for (let i = used; i < nodes.length; i++) nodes[i].setAttribute('display', 'none');
}
export function measureLabel(value, size, weight) {
    const key = size + ':' + weight + ':' + value;
    if (!measurements.has(key)) {
        attributes(measure, {
            'font-size': size,
            'font-weight': weight,
            'font-family': 'system-ui',
        });
        measure.textContent = value;
        if (measurements.size >= 128) measurements.clear();
        measurements.set(key, measure.getComputedTextLength());
    }
    return measurements.get(key);
}
export function drawLabel(
    value,
    x,
    y,
    size,
    fill,
    {
        weight = 700,
        align = 'center',
        font = 'system-ui',
        stroke = 'none',
        strokeWidth = 0,
        alpha = 1,
    } = {},
) {
    let node = nodes[used];
    if (!node) {
        node = document.createElementNS(SVG_NS, 'text');
        nodes.push(node);
        layer.append(node);
    }
    used++;
    attributes(node, {
        x,
        y,
        fill,
        stroke,
        'stroke-width': strokeWidth,
        'stroke-linejoin': 'round',
        'paint-order': 'stroke fill',
        'font-size': size,
        'font-weight': weight,
        'font-family': font,
        'dominant-baseline': 'central',
        'text-anchor': align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start',
        opacity: alpha,
        display: 'inline',
    });
    if (node.textContent !== String(value)) node.textContent = value;
}
