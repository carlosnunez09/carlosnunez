<script>
    // Extra chart: the 95% confidence intervals Section X gives in words. Means are recomputed from the runs.
    import { rule, scale } from './pixels.js';
    import Frame from './Frame.svelte';

    let { theme } = $props();
    const rows = [
        ['LADDER 10-150', .526, .25, .81], ['LADDER 200-299', 1.70, 1.41, 1.99], ['HOLD 180', .824, .38, 1.27],
        ['HOLD 260', 1.84, 1.45, 2.23], ['HOLD 270', 2.18, 1.90, 2.46], ['HOLD 300', 2.24, 1.82, 2.66],
    ];
    const row = 24, ticks = [0, 1, 2, 3], gutter = 118;
    const column = 40; // for the numbers on the right
    const fit = width => scale(-.25, 3, width - column);
    const mid = i => i * row + row / 2;

    function paint(g, width, tall, ink) {
        const x = fit(width);
        for (const t of ticks) { g.fillStyle = t ? ink.line : ink.muted; for (let y = 0; y < tall; y += t ? 4 : 1) g.fillRect(x(t), y, 1, 1); }
        rows.forEach(([, mean, low, high], i) => {
            const y = mid(i);
            g.fillStyle = ink.paper;
            g.fillRect(x(low), y, x(high) - x(low) + 1, 1);
            g.fillRect(x(low), y - 3, 1, 7);
            g.fillRect(x(high), y - 3, 1, 7);
            g.fillStyle = ink.ink; g.fillRect(x(mean) - 3, y - 3, 7, 7);
            g.fillStyle = ink.paper; g.fillRect(x(mean) - 2, y - 2, 5, 5);
        });
        rule(g, tall - 1, width, ink.muted, 1);
    }
    const label = `Difference in mean ping, C++ minus ENet, with 95% confidence intervals. ${rows.map(([n, m, l, h]) => `${n}: ${m.toFixed(2)} ms, ${l.toFixed(2)} to ${h.toFixed(2)}`).join('. ')}. No interval includes zero.`;
</script>

<Frame title="PING DIFFERENCE, 95% CONFIDENCE" measure="C++ MINUS ENET, MS. TO THE RIGHT OF 0, ENET IS LOWER." height={rows.length * row + 1} {gutter} {theme} {paint} {label}>
    {#snippet reading()}<span class="muted">8 RUNS PER SERVER</span>{/snippet}
    {#snippet area()}
        {#each rows as [name, mean], i (name)}
            <span class="y" style:top="{mid(i)}px">{name}</span>
            <span class="v" style:top="{mid(i)}px">{mean.toFixed(2)}</span>
        {/each}
    {/snippet}
    {#snippet foot()}<div class="x" style:margin-inline-start="{gutter}px">{#each ticks as t (t)}<span style:left="calc((100% - {column}px) * {(t + .25) / 3.25})">{t}</span>{/each}</div>{/snippet}
</Frame>

<style>
    .muted { color: var(--tt-muted); }
    .y, .v { position: absolute; line-height: 11px; transform: translateY(-5px); white-space: nowrap; }
    .y { right: calc(100% + 10px); color: var(--tt-muted); }
    .v { right: 0; }
    @container (max-width: 400px) { .muted { display: none; } }
    .x { position: relative; height: 13px; margin-top: 4px; color: var(--tt-muted); }
    .x span { position: absolute; transform: translateX(-50%); }
</style>
