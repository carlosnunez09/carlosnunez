<script>
    // A figure with one or more plots that share one playhead: drag the fader, press play, or point at any plot.
    import { Fader } from '@totemui/svelte';
    import { clock } from '../lib/clock.svelte.js';
    import { servers } from './data.js';
    import Plot from './Plot.svelte';

    let { figure, theme } = $props();
    const x = figure.x;
    let step = $state(x.start);
    let playing = $state(false);
    let hidden = $state.raw([]);
    const at = $derived(step / x.per);

    const lines = figure.panels.some(p => p.series.some(s => s.id !== 'paper')) && !figure.one;
    const go = value => { step = Math.max(x.from, Math.min(x.to, Math.round(value))); };
    const toggle = id => { hidden = hidden.includes(id) ? hidden.filter(h => h !== id) : hidden.length ? [] : [id]; };
    $effect(() => {
        if (!playing) return;
        return clock.subscribe('motion', () => { if (step >= x.to) playing = false; else step += 1; });
    });
    function play() {
        if (!playing && step >= x.to) step = x.from;
        playing = !playing;
    }
</script>

<div class="figure">
    <div class="bar">
        <p class="head">{figure.head}</p>
        {#if lines}
            <div class="key">
                {#each Object.entries(servers) as [id, name] (id)}
                    <button class={{ off: hidden.includes(id) }} aria-pressed={!hidden.includes(id)} title="Show or hide" onclick={() => toggle(id)}><i class={id}></i>{name}</button>
                {/each}
                {#if figure.band}<span><i class="band"></i>{figure.band}</span>{/if}
            </div>
        {:else if figure.words}
            <div class="key">
                <span><i class="enet area"></i>{figure.words.up}</span><span><i class="cpp area"></i>{figure.words.down}</span><span><i class="mean"></i>{figure.words.mean}</span>
            </div>
        {/if}
    </div>
    <div class="run">
        <Fader label={x.label} bind:value={() => step, v => { playing = false; go(v); }} min={x.from} max={x.to} step={1}
            om={{ label: true, value: { format: v => x.show(v / x.per) } }} aria-valuetext="{x.show(at)} {x.label.toLowerCase()}" />
        <button class="plain" onclick={play}>{playing ? 'PAUSE' : 'PLAY'}</button>
    </div>
    <div class={['plots', { two: figure.cols === 2 }]}>
        {#each figure.panels as panel (panel.title)}
            <Plot {panel} {x} {at} {hidden} {theme} ratio={figure.ratio} onat={v => { playing = false; go(v * x.per); }} />
        {/each}
    </div>
</div>

<style>
    .figure { display: grid; gap: 8px; }
    .head { color: var(--tt-paper); }
    .bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px 24px; }
    .run { display: flex; align-items: end; gap: 14px; padding-bottom: 4px; }
    .key { display: flex; flex-wrap: wrap; gap: 6px 16px; }
    .key button, .key span { display: inline-flex; align-items: center; gap: 6px; padding: 4px 0; border: 0; background: none; color: var(--tt-paper); font: inherit; letter-spacing: inherit; }
    .key span { color: var(--tt-muted); }
    .key button { cursor: pointer; }
    .key .off { color: var(--tt-muted); text-decoration: line-through; }
    .key .off i { opacity: .35; }
    i { width: 13px; height: 2px; background: var(--tt-paper); }
    i.cpp { background: var(--tt-cpp); }
    i.enet { background: var(--tt-enet); }
    i.band, i.area { height: 8px; }
    i.band { background: conic-gradient(var(--tt-muted) 25%, transparent 0) 0 0 / 2px 2px; }
    i.area.enet { background: conic-gradient(var(--tt-enet) 25%, transparent 0) 0 0 / 2px 2px; border-top: 1px solid var(--tt-enet); }
    i.area.cpp { background: conic-gradient(var(--tt-cpp) 25%, transparent 0) 0 0 / 2px 2px; border-bottom: 1px solid var(--tt-cpp); }
    .plots { display: grid; gap: 8px; }
    @container (min-width: 620px) { .two { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
    .plain { padding: 4px 6px; border: 1px solid var(--tt-line); background: none; color: var(--tt-paper); font: inherit; letter-spacing: inherit; cursor: pointer; }
    .plain:hover { border-color: var(--tt-paper); }
    button:focus-visible { outline: 1px solid var(--tt-blue); outline-offset: 2px; }
</style>
