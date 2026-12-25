<script>
    // The `totem` shortcode: one component inside a post.
    import { byName } from './entries.js';
    import Specimen from './Specimen.svelte';

    let { ui, on = '', om = {}, text, live = false, ...given } = $props();

    const entry = byName.get(String(ui).toLowerCase());
    if (!entry) throw new Error(`No Totem component named "${ui}". See /tools/components/ for the list.`);
    const props = $derived.by(() => {
        // `on` is the shortcode's om="label value scale"; `om` is the object form from its props JSON.
        const words = Object.fromEntries(on.split(/[\s,]+/).filter(Boolean).map(part => [part, entry.om?.[part] ?? true]));
        const off = Object.fromEntries(Object.keys(entry.om ?? {}).map(part => [part, false]));
        return { ...entry.props, ...given, om: { ...off, ...words, ...om } };
    });
</script>

<Specimen name={entry.name} {props} {text} live={live ? entry.live : undefined} />
