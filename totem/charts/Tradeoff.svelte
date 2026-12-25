<script>
    // Extra chart: both sides of the trade at once. Every value is the median of 8 holds, as in Table XV.
    import { Label, Selector } from '@totemui/svelte';
    import { load } from './data.js';
    import { line, mark, rule, scale } from './pixels.js';
    import Frame from './Frame.svelte';
    import Key from './Key.svelte';

    let { theme } = $props();
    const targets = ['180', '260', '270', '300'].map(id => ({ id, label: id }));
    const xs = [30, 32, 34, 36, 38, 40], ys = [0, .05, .1, .15];
    let data = $state.raw(null);
    let failed = $state(false);
    load('runs').then(json => { data = json; }, () => { failed = true; });
    let target = $state('300');

    const median = list => { const s = [...list].sort((a, b) => a - b); return (s[3] + s[4]) / 2; };
    const points = $derived(data && ['cpp', 'enet'].map(id => ({ id, at: targets.map(t => {
        const key = id === 'cpp' ? 'CPP' : 'ENet';
        return { id: t.id, ping: median(data[`hold_${t.id}_ping_${key}`]), share: median(data[`hold_${t.id}_gaps_${key}`]) / (t.id * 24000) * 100 };
    }) })));
    const fx = width => scale(30, 40, width);
    const fy = tall => scale(-.032, .18, tall, { flip: true });
    const height = width => Math.max(170, Math.round(width / 3));
    const now = id => points.find(p => p.id === id).at.find(p => p.id === target);

    function paint(g, width, tall, ink) {
        const x = fx(width), y = fy(tall);
        for (const t of ys) rule(g, y(t), width, ink.line);
        g.fillStyle = ink.muted; g.fillRect(0, tall - 1, width, 1);
        for (const t of xs) g.fillRect(x(t), tall - 4, 1, 3);
        const [a, b] = [now('cpp'), now('enet')];
        line(g, [[x(b.ping), y(b.share)], [x(a.ping), y(a.share)]], ink.muted, { dash: [2, 2] });
        for (const s of points) line(g, s.at.map(p => [x(p.ping), y(p.share)]), ink[s.id]);
        for (const s of points) for (const p of s.at) mark(g, x(p.ping), y(p.share), s.id, ink, { hollow: p.id !== target, size: 3 });
    }
    function point(px, py, width) {
        const x = fx(width), y = fy(height(width));
        let best = [Infinity];
        for (const s of points) for (const p of s.at) { const d = Math.hypot(x(p.ping) - px, y(p.share) - py); if (d < best[0]) best = [d, p.id]; }
        target = best[1];
    }
    const say = p => `${p.ping.toFixed(1)} MS, ${p.share < .00005 ? '0' : p.share.toFixed(2)}% MISSED`;
</script>

{#if data}
    <div class="figure">
        <div class="bar">
            <div class="field"><Label text="CLIENTS CONNECTED" /><Selector label="Clients connected" options={targets} columns={4} bind:value={target} /></div>
            <Key />
        </div>
        <Frame title="PING AGAINST MISSED SNAPSHOTS" measure="% OF SNAPSHOTS MISSED" name="PING PROXY, MS" gutter={36} {height} {theme} {paint} onpoint={point}
            label="At {target} clients the C++ server has {say(now('cpp'))} and the ENet server {say(now('enet'))}">
            {#snippet area(width, tall)}
                {#each ys as t (t)}<span class="y" style:top="{fy(tall)(t)}px">{t ? t.toFixed(2) : '0'}</span>{/each}
                {#each points as s (s.id)}{#each s.at as p (p.id)}
                    <span class={['at', s.id, { on: p.id === target, close: p.id === '260' }]} style:left="{fx(width)(p.ping)}px" style:top="{fy(tall)(p.share)}px">{p.id}</span>
                {/each}{/each}
                {#each xs as t, i (t)}<span class={['x', { first: !i, last: i === xs.length - 1 }]} style:left="{fx(width)(t)}px" style:top="{tall + 4}px">{t}</span>{/each}
            {/snippet}
            {#snippet foot()}
                <dl>
                    {#each points as s (s.id)}<div><dt>{s.id === 'cpp' ? 'C++' : 'ENET'}</dt><dd>{say(now(s.id))}</dd></div>{/each}
                </dl>
            {/snippet}
        </Frame>
    </div>
{:else}<p>{failed ? 'THE DATA FOR THIS CHART DID NOT LOAD.' : 'LOADING'}</p>{/if}

<style>
    .figure { display: grid; gap: 8px; }
    .bar { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 10px 24px; padding-bottom: 4px; }
    .field { display: grid; justify-items: start; gap: 6px; }
    .y, .x, .at { position: absolute; color: var(--tt-muted); line-height: 11px; white-space: nowrap; pointer-events: none; }
    .y { right: calc(100% + 4px); transform: translateY(-5px); }
    .x { transform: translateX(-50%); }
    .x.first { transform: none; }
    .x.last { transform: translateX(-100%); }
    .at { transform: translate(-50%, 7px); }
    .at.enet { transform: translate(calc(-100% - 8px), -10px); }
    @container (max-width: 460px) { .at.cpp.close { transform: translate(-80%, 7px); } }
    .at.on { color: var(--tt-paper); }
    dl { display: flex; flex-wrap: wrap; gap: 4px 28px; margin-top: 10px; }
    dl div { display: flex; gap: 8px; }
    dt { color: var(--tt-muted); }
    p { color: var(--tt-muted); }
</style>
