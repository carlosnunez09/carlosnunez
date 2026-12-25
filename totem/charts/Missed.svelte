<script>
    // Extra chart: every snapshot one player should get in a 20-minute hold is one dot. The lit dots never arrived.
    import { Label, Selector } from '@totemui/svelte';
    import { load } from './data.js';
    import Frame from './Frame.svelte';

    let { theme } = $props();
    const EXPECTED = 20 * 1200;
    const DOT = 2;
    const targets = ['180', '260', '270', '300'].map(id => ({ id, label: id }));
    let data = $state.raw(null);
    let failed = $state(false);
    load('runs').then(json => { data = json; }, () => { failed = true; });
    let target = $state('300');

    const median = list => { const s = [...list].sort((a, b) => a - b); return (s[3] + s[4]) / 2; };
    const sides = $derived(data && [['cpp', 'CPP', 'C++ SERVER'], ['enet', 'ENet', 'ENET SERVER']].map(([id, key, name]) => {
        const per = median(data[`hold_${target}_gaps_${key}`]) / Number(target);
        return { id, name, per, missed: Math.round(per) };
    }));
    const height = width => Math.ceil(EXPECTED / Math.max(1, Math.floor(width / DOT))) * DOT;

    // The data has counts, not times, so the places are random (but the same on every visit).
    function places(count, seed) {
        let s = seed;
        const next = () => { // mulberry32
            s = s + 0x6D2B79F5 | 0;
            let t = Math.imul(s ^ s >>> 15, 1 | s);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
        const set = new Set();
        while (set.size < count) set.add(Math.floor(next() * EXPECTED));
        return set;
    }
    const paint = (server, missed) => (g, width, tall, ink) => {
        const columns = Math.floor(width / DOT), lost = places(missed, 7 + Number(target));
        g.fillStyle = ink.line;
        for (let i = 0; i < EXPECTED; i++) g.fillRect(i % columns * DOT, Math.floor(i / columns) * DOT, 1, 1);
        for (const i of lost) {
            const x = i % columns * DOT, y = Math.floor(i / columns) * DOT;
            g.fillStyle = ink.ink; g.fillRect(x - 3, y - 3, 7, 7);
            g.fillStyle = ink[server]; g.fillRect(x - 1, y - 1, 3, 3);
        }
    };
    const every = missed => { const s = 1200 / missed; return s >= 90 ? `${(s / 60).toFixed(1)} MINUTES` : `${Math.round(s)} SECONDS`; };
</script>

{#if data}
    <div class="figure">
        <div class="bar">
            <div class="field"><Label text="CLIENTS CONNECTED" /><Selector label="Clients connected" options={targets} columns={4} bind:value={target} /></div>
            <p class="muted">EACH DOT IS ONE SNAPSHOT FOR ONE PLAYER. READ LEFT TO RIGHT, TOP TO BOTTOM.<br />COUNTS ARE MEASURED, PLACES ARE RANDOM.</p>
        </div>
        <div class="plots">
            {#each sides as { id, name, per, missed } (id)}
                <Frame title={name} gutter={0} {height} {theme} paint={paint(id, missed)}
                    label="{name}, {target} clients: a typical player misses {missed} of 24,000 snapshots in 20 minutes">
                    {#snippet reading()}<span class="muted">20 MINUTES</span>{/snippet}
                    {#snippet foot()}
                        <p class="sum"><b>{missed}</b><span>OF 24,000 MISSED<br /><em>{missed ? `ABOUT ONE EVERY ${every(per)}` : 'NONE IN THE TYPICAL RUN'}</em></span></p>
                    {/snippet}
                </Frame>
            {/each}
        </div>
    </div>
{:else}<p class="muted">{failed ? 'THE DATA FOR THIS CHART DID NOT LOAD.' : 'LOADING'}</p>{/if}

<style>
    .figure, .plots { display: grid; gap: 8px; }
    .bar { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 10px 24px; padding-bottom: 4px; }
    .field { display: grid; justify-items: start; gap: 6px; }
    @container (min-width: 620px) { .plots { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
    .muted, em { color: var(--tt-muted); font-style: normal; }
    .sum { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
    b { font-size: 33px; font-weight: 400; line-height: 33px; letter-spacing: 0; }
</style>
