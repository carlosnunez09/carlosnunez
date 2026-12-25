<script>
    // Fig. 27: one mark per run. Runs 1 to 8 sit side by side, and the chosen run is filled in at every load.
    import { Label, Selector } from '@totemui/svelte';
    import { load } from './data.js';
    import { mark, rule, scale } from './pixels.js';
    import Frame from './Frame.svelte';
    import Key from './Key.svelte';

    let { theme } = $props();
    const loads = [
        { id: 'ladder_%_10to150', label: '10-150', group: 'LADDER' }, { id: 'ladder_%_200to299', label: '200-299', group: 'LADDER' },
        { id: 'hold_180_%', label: '180', group: 'HOLD' }, { id: 'hold_260_%', label: '260', group: 'HOLD' },
        { id: 'hold_270_%', label: '270', group: 'HOLD' }, { id: 'hold_300_%', label: '300', group: 'HOLD' },
    ];
    const runs = Array.from({ length: 8 }, (_, i) => ({ id: String(i + 1), label: String(i + 1) }));
    let data = $state.raw(null);
    let failed = $state(false);
    load('runs').then(json => { data = json; }, () => { failed = true; });

    let chosen = $state('hold_300_%');
    let run = $state('1');
    const values = (metric, id, server) => data[`${id.replace('%', metric)}_${server === 'cpp' ? 'CPP' : 'ENet'}`];
    const height = width => Math.max(150, Math.round(width / 4));
    const log = v => Math.log10(v + 1);

    // Where a run sits: a slot of 8 for each server, side by side inside each load.
    function place(width, c, server, i) {
        const cell = width / loads.length, gap = step(width), middle = Math.round((c + .5) * cell);
        return server === 'cpp' ? middle - 8 * gap + i * gap : middle + gap + i * gap;
    }
    const step = width => Math.max(2, Math.min(7, Math.floor(width / loads.length / 17)));
    const panels = [
        { metric: 'ping', title: '(A) MEAN PING PER RUN', measure: 'MS', ticks: [30, 35, 40], y: h => scale(27, 41, h, { flip: true }), read: v => v.toFixed(1), unit: 'MS', gutter: 28 },
        { metric: 'gaps', title: '(B) SNAPSHOT GAPS PER RUN', measure: 'MISSED SNAPSHOTS, LOG SCALE', ticks: [0, 10, 100, 1000, 10000], y: h => { const s = scale(-.25, 4.5, h, { flip: true }); return v => s(log(v)); }, read: v => v.toLocaleString('en-US'), unit: '', gutter: 48 },
    ];
    function paint(panel) {
        return (g, width, tall, ink) => {
            const y = panel.y(tall);
            for (const t of panel.ticks) rule(g, y(t), width, ink.line);
            g.fillStyle = ink.muted; g.fillRect(0, tall - 1, width, 1);
            loads.forEach((l, c) => {
                for (const server of ['cpp', 'enet']) {
                    const all = values(panel.metric, l.id, server), pick = Number(run) - 1;
                    const roomy = step(width) >= 6, style = roomy ? { hollow: true, halo: false } : { size: 1, halo: false };
                    all.forEach((v, i) => { if (i !== pick) mark(g, place(width, c, server, i), y(v), server, ink, style); });
                    mark(g, place(width, c, server, pick), y(all[pick]), server, ink);
                }
                if (l.id === chosen) { const cell = width / loads.length; g.fillStyle = ink.paper; g.fillRect(Math.round(c * cell) + 4, tall - 2, Math.round(cell) - 8, 2); }
            });
        };
    }
    function point(panel) {
        return (px, py, width) => {
            const cell = width / loads.length, c = Math.max(0, Math.min(loads.length - 1, Math.floor(px / cell)));
            let best = [Infinity, 0];
            for (const server of ['cpp', 'enet']) for (let i = 0; i < 8; i++) { const d = Math.abs(place(width, c, server, i) - px); if (d < best[0]) best = [d, i]; }
            chosen = loads[c].id;
            run = String(best[1] + 1);
        };
    }
    const now = $derived(loads.find(l => l.id === chosen));
</script>

{#if data}
    <div class="figure">
        <div class="bar">
            <div class="picks">
                <div class="field"><Label text="LOAD, CLIENTS" /><Selector label="Load" options={loads} columns={6} bind:value={chosen} /></div>
                <div class="field"><Label text="RUN" /><Selector label="Run" options={runs} columns={8} bind:value={run} /></div>
            </div>
            <Key />
        </div>
        <div class="plots">
            {#each panels as panel (panel.metric)}
                <Frame title={panel.title} measure={panel.measure} gutter={panel.gutter} {height} {theme} paint={paint(panel)} onpoint={point(panel)}
                    label="{panel.title}. {now.group} {now.label}, run {run}: C++ {panel.read(values(panel.metric, chosen, 'cpp')[run - 1])}, ENet {panel.read(values(panel.metric, chosen, 'enet')[run - 1])} {panel.unit}">
                    {#snippet reading()}
                        <i class="cpp"></i>{panel.read(values(panel.metric, chosen, 'cpp')[run - 1])}<i class="enet"></i>{panel.read(values(panel.metric, chosen, 'enet')[run - 1])} {panel.unit}
                    {/snippet}
                    {#snippet area(width, tall)}
                        {#each panel.ticks as t (t)}<span class="y" style:top="{panel.y(tall)(t)}px">{t.toLocaleString('en-US')}</span>{/each}
                    {/snippet}
                    {#snippet foot()}
                        <div class="x" style:margin-inline-start="{panel.gutter}px">
                            {#each loads as l (l.id)}<span class={{ on: l.id === chosen }}>{l.group}<br />{l.label}</span>{/each}
                        </div>
                    {/snippet}
                </Frame>
            {/each}
        </div>
    </div>
{:else}<p>{failed ? 'THE DATA FOR THIS CHART DID NOT LOAD.' : 'LOADING'}</p>{/if}

<style>
    .figure, .plots { display: grid; gap: 8px; }
    .bar { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 10px 24px; padding-bottom: 4px; }
    .picks { display: flex; flex-wrap: wrap; gap: 12px 24px; }
    .field { display: grid; justify-items: start; gap: 6px; }
    i { width: 9px; height: 2px; background: var(--tt-cpp); }
    i.enet { background: var(--tt-enet); }
    .y { position: absolute; right: calc(100% + 4px); color: var(--tt-muted); line-height: 11px; white-space: nowrap; transform: translateY(-5px); }
    .x { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); margin-top: 5px; color: var(--tt-muted); text-align: center; letter-spacing: 0; }
    .x .on { color: var(--tt-paper); }
    p { color: var(--tt-muted); }
</style>
