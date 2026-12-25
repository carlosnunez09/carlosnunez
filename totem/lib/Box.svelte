<script>
    // Totem's Panel sizes to its content. This is the same frame, but it fills its grid cell.
    let { title, note, area, children } = $props();
</script>

<section class="box" style:grid-area={area}>
    <h3><span>{title}</span>{#if note}<small>{note}</small>{/if}</h3>
    <div class="body">{@render children()}</div>
</section>

<style>
    .box { min-width: 0; border: 1px solid var(--tt-line); padding: 1px; background: var(--tt-ink); }
    h3 { display: flex; align-items: center; justify-content: space-between; gap: 8px; line-height: 11px; letter-spacing: .875px; }
    span { padding: 1px 3px; background: var(--tt-paper); color: var(--tt-ink); white-space: nowrap; }
    small { overflow: hidden; padding-inline-end: 4px; color: var(--tt-muted); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
    .body { padding: 12px; }
</style>
