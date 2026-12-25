<script>
    import { extras, shortcode } from './entries.js';
    import Specimen from './Specimen.svelte';

    let { entry } = $props();

    // Options are grouped by the prop they set, so a component can vary along two axes.
    const groups = Object.entries(Object.groupBy(entry.variants ?? [], v => Object.keys(v.set)[0]));
    let picked = $state({});
    let on = $state(entry.on ?? []);
    let copied = $state(false);

    const base = $derived(Object.assign({}, entry.props, ...Object.values(picked).map(v => v.set)));
    const props = $derived(entry.om ? { ...base, om: extras(entry, on) } : base);
    const code = $derived(shortcode(entry, base, on));
    const same = (variant) => Object.entries(variant.set).every(([name, value]) => JSON.stringify(base[name]) === JSON.stringify(value));

    const toggle = part => { on = on.includes(part) ? on.filter(p => p !== part) : [...on, part]; };
    async function copy() {
        try { await navigator.clipboard.writeText(code); copied = true; setTimeout(() => { copied = false; }, 1500); } catch { /* the code is selectable below */ }
    }
</script>

<article id={entry.name.toLowerCase()}>
    <header><h3>{entry.name}</h3><p>{entry.about}</p></header>
    <div class="stage" style:min-height={entry.room ? `${entry.room}px` : null}>
        {#key JSON.stringify(props)}<Specimen name={entry.name} {props} live={entry.live} text={entry.text} />{/key}
    </div>
    <div class="options">
        {#each groups as [prop, variants] (prop)}
            <div role="group" aria-label="{entry.name} {prop}">
                {#each variants as variant (variant.label)}
                    <button aria-pressed={same(variant)} onclick={() => { picked[prop] = variant; }}>{variant.label}</button>
                {/each}
            </div>
        {/each}
        {#if entry.om}
            <div role="group" aria-label="{entry.name} extras" class="extras">
                {#each Object.keys(entry.om) as part (part)}
                    <button aria-pressed={on.includes(part)} onclick={() => toggle(part)}>+ {part.replace(/([A-Z])/g, ' $1').toUpperCase()}</button>
                {/each}
            </div>
        {/if}
    </div>
    <footer><code>{code}</code><button class="copy" onclick={copy}>{copied ? 'COPIED' : 'COPY'}</button></footer>
</article>

<style>
    article { display: grid; grid-template-rows: auto 1fr auto auto; min-width: 0; border: 1px solid var(--tt-line); }
    header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; padding: 10px 12px 0; }
    header p { color: var(--tt-muted); }
    .stage { display: grid; place-items: center; min-width: 0; min-height: 112px; padding: 20px 12px; overflow: clip; }
    .options { display: grid; align-content: end; gap: 6px; padding: 0 12px 12px; }
    .options > div { display: flex; flex-wrap: wrap; gap: 4px; }
    button { appearance: none; padding: 3px 4px 2px 5px; border: 1px solid var(--tt-line); border-radius: 0; background: none; color: var(--tt-muted); font: inherit; letter-spacing: inherit; cursor: pointer; }
    button:hover { border-color: var(--tt-muted); color: var(--tt-paper); }
    button:focus-visible { outline: 1px solid var(--tt-blue); outline-offset: 1px; }
    button[aria-pressed="true"] { border-color: var(--tt-paper); background: var(--tt-paper); color: var(--tt-ink); }
    .extras button[aria-pressed="true"] { background: none; color: var(--tt-paper); }
    footer { display: flex; min-width: 0; border-top: 1px solid var(--tt-line); }
    code { flex: 1; min-width: 0; padding: 6px 12px; overflow-x: auto; color: var(--tt-muted); font: inherit; white-space: nowrap; scrollbar-width: none; }
    .copy { flex: none; padding-inline: 10px; border-width: 0 0 0 1px; color: var(--tt-paper); }
</style>
