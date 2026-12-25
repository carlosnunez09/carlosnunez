<script>
    // One plot of a line figure: ticks in the left gutter, live readings in the title row, and a playhead.
    import { band, dither, line, mark, playhead, rule, scale } from './pixels.js';
    import Frame from './Frame.svelte';

    let { panel, x, at, hidden = [], ratio, theme, onat } = $props();

    const shown = $derived(panel.series.filter(s => !hidden.includes(s.id)));
    const fx = width => scale(x.min, x.max, width, { inset: 3 });
    const fy = tall => scale(panel.min, panel.max, tall, { flip: true, inset: 2 });

    const nearest = (xs, value) => {
        let best = 0;
        for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - value) < Math.abs(xs[best] - value)) best = i;
        return best;
    };
    const read = s => s.at ? s.at(at) : s.y[nearest(s.x, at)];
    const number = v => v.toLocaleString('en-US', { minimumFractionDigits: panel.digits, maximumFractionDigits: panel.digits });
    const gap = $derived(panel.bars && panel.bars.y[nearest(panel.bars.x, at)]);

    function paint(g, width, tall, ink) {
        const px = fx(width), py = fy(tall), floor = py(panel.min);
        for (const t of panel.ticks) rule(g, py(t), width, ink.line);
        g.fillStyle = ink.muted;
        g.fillRect(0, floor, width, 1);
        shown.forEach(s => {
            const xs = s.x.map(px);
            if (panel.fill) band(g, xs, xs.map(() => floor), s.y.map(py), dither(g, ink[s.id]));
            if (s.lo) band(g, xs, s.lo.map(py), s.hi.map(py), dither(g, ink[s.id], s.id === 'cpp' ? 0 : 1));
        });
        if (panel.bars) bars(g, px, py, width, ink);
        if (panel.limit != null) line(g, [[0, py(panel.limit)], [width - 1, py(panel.limit)]], ink.muted, { dash: [6, 4] });
        const shared = new Set();
        for (const s of shown) line(g, s.x.map((v, i) => [px(v), py(s.y[i])]), ink[s.id], { dash: s.dash, shared });
        g.fillStyle = ink.muted;
        for (const t of x.ticks) g.fillRect(px(t), floor - 3, 1, 3);
        for (const [n] of panel.notes ?? []) mark(g, px(n), py(panel.series[0].at(n)), 'cpp', ink, { size: 1 });
        playhead(g, px(at), floor + 1, ink.paper);
        for (const s of shown) if (s.id !== 'paper') mark(g, px(at), py(read(s)), s.id, ink);
    }
    // Bars around zero wear the colour of the server that did better.
    function bars(g, px, py, width, ink) {
        const { x: xs, y: ys } = panel.bars, zero = py(0), fills = { enet: dither(g, ink.enet), cpp: dither(g, ink.cpp) };
        xs.forEach((n, i) => {
            const left = px(n), wide = (i + 1 < xs.length ? px(xs[i + 1]) : left + 1) - left, y = py(ys[i]), better = ys[i] > 0 ? 'enet' : 'cpp';
            g.fillStyle = fills[better];
            g.fillRect(left, Math.min(y, zero), wide, Math.abs(y - zero) + 1);
            g.fillStyle = ink[better];
            g.fillRect(left, y, wide, 1);
        });
        g.fillStyle = ink.muted;
        g.fillRect(0, zero, width, 1);
    }

    const label = $derived(`${panel.title}, ${panel.measure}. At ${x.show(at)} ${x.label.toLowerCase()}: ` + (panel.bars
        ? `${number(gap)} ${panel.unit}`
        : shown.map(s => `${s.id === 'cpp' ? 'C++' : 'ENet'} ${s.name ?? ''} ${number(read(s))} ${panel.unit}`).join(', ')));
</script>

<Frame title={panel.title} measure={panel.measure} name={x.name} height={width => Math.max(96, Math.round(width / ratio))} {theme} {paint} {label}
    onpoint={(px, py, width) => onat(x.min + (px - 3) / (width - 7) * (x.max - x.min))}>
    {#snippet reading()}
        {#if panel.bars}
            <i class={gap > 0 ? 'enet' : 'cpp'}></i>{number(Math.abs(gap))} {panel.unit} {gap > 0 ? 'ENET LOWER' : 'C++ LOWER'}
        {:else}
            {#each shown as s, i (i)}<i class={[s.id, { dash: s.dash }]}></i>{number(read(s))}{/each}{#if panel.unit}<em>{panel.unit}</em>{/if}
        {/if}
    {/snippet}
    {#snippet area(width, tall)}
        {#each panel.ticks as t (t)}<span class="y" style:top="{fy(tall)(t)}px">{t}</span>{/each}
        {#each x.ticks as t, i (t)}<span class={['x', { first: i === 0, last: i === x.ticks.length - 1 }]} style:left="{fx(width)(t)}px">{t}</span>{/each}
        {#each panel.notes ?? [] as [n, text] (n)}<span class="note" style:left="{fx(width)(n)}px" style:top="{fy(tall)(panel.series[0].at(n))}px">{text}</span>{/each}
        {#each panel.tags ?? [] as [n, v, text] (text)}<span class="tag" style:left="{fx(width)(n)}px" style:top="{fy(tall)(v)}px">{text}</span>{/each}
    {/snippet}
</Frame>

<style>
    em { margin-inline-start: -3px; color: var(--tt-muted); font-style: normal; }
    i { flex: none; width: 9px; height: 2px; background: var(--tt-cpp); }
    i.enet { background: var(--tt-enet); }
    i.dash { background: repeating-linear-gradient(90deg, var(--tt-cpp) 0 2px, transparent 2px 4px); }
    i.enet.dash { background: repeating-linear-gradient(90deg, var(--tt-enet) 0 2px, transparent 2px 4px); }
    span { position: absolute; color: var(--tt-muted); line-height: 11px; white-space: nowrap; pointer-events: none; }
    .y { right: calc(100% + 4px); transform: translateY(-5px); }
    .x { top: calc(100% + 4px); transform: translateX(-50%); }
    .first { transform: none; }
    .last { transform: translateX(-100%); }
    .tag { transform: translateX(-100%); }
    .note { color: var(--tt-paper); transform: translate(calc(-100% - 6px), -14px); }
</style>
