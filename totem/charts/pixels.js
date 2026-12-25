// Drawing on whole art pixels: one-pixel lines, checkerboard bands, square marks. Nothing here is smoothed.

/** Map a value range onto pixels 0 .. size-1. `flip` puts the low end at the bottom, `inset` keeps room for a mark. */
export function scale(min, max, size, { flip = false, inset = 0 } = {}) {
    const fit = value => inset + Math.round((value - min) / (max - min) * (size - 1 - 2 * inset));
    return flip ? value => size - 1 - fit(value) : fit;
}

/** Colours come from the page's --tt-* variables, so both themes work without a second palette. */
export function inks(node) {
    const style = getComputedStyle(node);
    const read = name => style.getPropertyValue(name).trim();
    return { cpp: read('--tt-cpp'), enet: read('--tt-enet'), paper: read('--tt-paper'), muted: read('--tt-muted'), line: read('--tt-line'), ink: read('--tt-ink') };
}

/** Size a canvas in art pixels and hand back a clean context. */
export function surface(canvas, width, height) {
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    return g;
}

/** Bresenham polyline through [x, y] points. `dash` is [on, off] in pixels along x. Lines that pass the same `shared`
    set take turns every 4 pixels where they coincide, so neither one hides the other. */
export function line(g, points, color, { dash, shared } = {}) {
    g.fillStyle = color;
    const own = new Set();
    const dot = (x, y) => {
        if (dash && x % (dash[0] + dash[1]) >= dash[0]) return;
        const key = x * 4096 + y;
        own.add(key);
        if (shared?.has(key) && x % 8 < 4) return;
        g.fillRect(x, y, 1, 1);
    };
    for (let i = 1; i < points.length; i++) {
        let [x, y] = points[i - 1];
        const [x2, y2] = points[i];
        const dx = Math.abs(x2 - x), dy = -Math.abs(y2 - y), sx = x < x2 ? 1 : -1, sy = y < y2 ? 1 : -1;
        let error = dx + dy;
        for (;;) {
            dot(x, y);
            if (x === x2 && y === y2) break;
            const twice = 2 * error;
            if (twice >= dy) { error += dy; x += sx; }
            if (twice <= dx) { error += dx; y += sy; }
        }
    }
    own.forEach(key => shared?.add(key));
}

/** One pixel in every 2x2 cell. Different `phase` values interleave, so two overlapping bands both stay visible. */
export function dither(g, color, phase = 0) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 2;
    const t = tile.getContext('2d');
    t.fillStyle = color;
    t.fillRect(phase, phase, 1, 1);
    return g.createPattern(tile, 'repeat');
}

/** Fill between two curves, column by column. */
export function band(g, xs, lows, highs, fill) {
    g.fillStyle = fill;
    for (let i = 1; i < xs.length; i++) {
        const from = xs[i - 1], to = xs[i], last = i === xs.length - 1;
        for (let x = from; x < to || (last && x === to); x++) {
            const t = to === from ? 0 : (x - from) / (to - from);
            const top = Math.round(highs[i - 1] + (highs[i] - highs[i - 1]) * t), bottom = Math.round(lows[i - 1] + (lows[i] - lows[i - 1]) * t);
            g.fillRect(x, top, 1, bottom - top + 1);
        }
    }
}

/** Dotted rule across the plot. */
export function rule(g, y, width, color, step = 4) {
    g.fillStyle = color;
    for (let x = 0; x < width; x += step) g.fillRect(x, y, 1, 1);
}

/** Square for C++, diamond for ENet, each with a one-pixel gap around it so crossings stay readable. */
export function mark(g, x, y, server, ink, { hollow = false, size = 2, halo = true } = {}) {
    const square = server === 'cpp';
    const cells = r => {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
            if (square || Math.abs(dx) + Math.abs(dy) <= r) g.fillRect(x + dx, y + dy, 1, 1);
        }
    };
    if (halo) { g.fillStyle = ink.ink; cells(size + 1); }
    g.fillStyle = ink[server]; cells(size);
    if (hollow) { g.fillStyle = ink.ink; cells(size - 1); }
}

/** Playhead: a one-pixel line with a small head, like Totem's timelines. */
export function playhead(g, x, height, color) {
    g.fillStyle = color;
    g.fillRect(x, 0, 1, height);
    g.fillRect(x - 1, 0, 3, 3);
}
