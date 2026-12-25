<script>
    import Card from './Card.svelte';
    import { entries } from './entries.js';

    let query = $state('');
    let kind = $state('all');
    const kinds = [['all', 'ALL'], ['input', 'INPUTS'], ['readout', 'READOUTS']];
    const count = id => id === 'all' ? entries.length : entries.filter(e => e.kind === id).length;
    const found = $derived(entries.filter(entry => (kind === 'all' || entry.kind === kind)
        && `${entry.name} ${entry.about}`.toLowerCase().includes(query.trim().toLowerCase())));
</script>

<div class="bar">
    <input type="search" aria-label="Find a component" placeholder="FIND A COMPONENT" bind:value={query} />
    <div role="group" aria-label="Kind">
        {#each kinds as [id, label] (id)}
            <button aria-pressed={kind === id} onclick={() => { kind = id; }}>{label} {count(id)}</button>
        {/each}
    </div>
</div>
<div class="cards">
    {#each found as entry (entry.name)}<Card {entry} />{/each}
</div>
{#if !found.length}<p class="none">Nothing matches "{query}".</p>{/if}

<style>
    .bar { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; }
    .bar > div { display: flex; gap: 4px; }
    input { flex: 1 1 200px; min-width: 0; padding: 6px 8px; border: 1px solid var(--tt-line); border-radius: 0; background: none; color: var(--tt-paper); font: inherit; letter-spacing: inherit; appearance: none; }
    input::placeholder { color: var(--tt-muted); opacity: 1; }
    input:focus-visible { outline: none; border-color: var(--tt-blue); }
    button { appearance: none; padding: 5px 8px; border: 1px solid var(--tt-line); border-radius: 0; background: none; color: var(--tt-paper); font: inherit; letter-spacing: inherit; cursor: pointer; }
    button:hover { border-color: var(--tt-muted); }
    button:focus-visible { outline: 1px solid var(--tt-blue); outline-offset: 1px; }
    button[aria-pressed="true"] { background: var(--tt-paper); border-color: var(--tt-paper); color: var(--tt-ink); }
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 8px; }
    .none { padding: 24px 0; color: var(--tt-muted); }
</style>
