<script>
    import { crispZoom, prefs } from './prefs.svelte.js';

    // size: 'auto' follows the reader's 1x or 2x choice, 'fixed' ignores it, and 'natural' is never zoomed
    // because it is laid out for a full-width page.
    let { View, props, host, size = 'auto' } = $props();

    let width = $state(host.clientWidth);
    let ratio = $state(window.devicePixelRatio);
    const zoom = $derived.by(() => {
        if (size === 'natural') return 1;
        const normal = crispZoom(width >= 820 ? 1.6 : 1.2);
        if (prefs.size !== 'large' || size === 'fixed') return normal;
        const large = Math.max(crispZoom(2), normal + 1 / ratio);
        return width / large >= 320 ? large : normal; // the tools need 320px to lay out
    });

    $effect(() => {
        const observer = new ResizeObserver(() => { width = host.clientWidth; ratio = window.devicePixelRatio; });
        observer.observe(host);
        return () => observer.disconnect();
    });
</script>

<div class="shell" style:zoom={zoom}><View {...props} /></div>

<style>
    .shell {
        container-type: inline-size;
        color: var(--tt-paper);
        font: 400 11px/13px var(--tt-font);
        font-synthesis: none;
        letter-spacing: 1px;
        text-align: start;
        -webkit-font-smoothing: antialiased;
        text-rendering: geometricPrecision;
    }
    /* :where keeps these resets weaker than any tool's own class. */
    :global(:where(.shell *)) { box-sizing: border-box; }
    :global(:where(.shell :is(p, h3, dl, dd, ul))) { margin: 0; padding: 0; font: inherit; }
</style>
