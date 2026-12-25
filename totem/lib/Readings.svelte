<script>
    // Names on the left, readings on the right, lined up.
    let { items } = $props();
</script>

<dl>
    {#each items as [name, value] (name)}<div><dt>{name}</dt><dd>{value}</dd></div>{/each}
</dl>

<style>
    dl { display: grid; gap: 5px; width: 100%; max-width: 240px; }
    div { display: flex; justify-content: space-between; gap: 12px; }
    dt { color: var(--tt-muted); }
    dd { text-align: end; white-space: nowrap; }
</style>
