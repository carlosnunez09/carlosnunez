<script>
    import { Selector } from '@totemui/svelte';
    import { prefs, setSize } from '../lib/prefs.svelte.js';
</script>

<div><Selector label="Tool size" options={[{ id: 'normal', label: '1×' }, { id: 'large', label: '2×' }]}
    bind:value={() => prefs.size, setSize} /></div>

<style>
    div { display: flex; justify-content: flex-end; }
</style>
