// Shared by every tool on the page: the artwork is drawn on whole screen pixels at any size.
const key = 'tt-size';
const read = () => { try { return localStorage.getItem(key); } catch { return null; } };

export const prefs = $state({ size: read() === 'large' ? 'large' : 'normal' });

export function setSize(size) {
    prefs.size = size;
    try { localStorage.setItem(key, size); } catch { /* private mode */ }
}

/** The largest zoom up to `limit` that maps one art pixel to a whole number of screen pixels, but never tiny. */
export function crispZoom(limit) {
    const ratio = window.devicePixelRatio || 1;
    const pixels = Math.max(1, Math.floor(limit * ratio + 1e-6));
    return (pixels / ratio < 0.85 ? pixels + 1 : pixels) / ratio;
}
