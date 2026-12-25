<script>
    // Entry for the `paperchart` shortcode: loads a figure's data and picks the component that draws it.
    import { figures } from './data.js';
    import Lines from './Lines.svelte';
    import Runs from './Runs.svelte';
    import Intervals from './Intervals.svelte';
    import Missed from './Missed.svelte';
    import Tradeoff from './Tradeoff.svelte';

    let { id } = $props();
    const Figure = $derived({ runs: Runs, intervals: Intervals, missed: Missed, tradeoff: Tradeoff }[id]);

    // The canvas has to be painted again when the page switches between dark and light.
    let theme = $state(document.body.classList.contains('dark'));
    $effect(() => {
        const observer = new MutationObserver(() => { theme = document.body.classList.contains('dark'); });
        observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    });
</script>

{#if Figure}
    <Figure {theme} />
{:else}
    {#await figures[id]()}
        <p>LOADING</p>
    {:then figure}
        <Lines {figure} {theme} />
    {:catch}
        <p class="failed">THE DATA FOR THIS CHART DID NOT LOAD. THE CAPTION BELOW SAYS WHAT IT SHOWS.</p>
    {/await}
{/if}

<style>
    p { color: var(--tt-muted); }
    .failed { padding: 12px; border: 1px solid var(--tt-line); }
</style>
