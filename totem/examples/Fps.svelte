<script lang="ts">
  import { FPS_CHOICES } from '@totemui/svelte'
  import { clock } from './motion.svelte.js'
  let { label = 'Motion FPS' }: { label?: string } = $props()
</script>

<select aria-label={label} bind:value={clock.fps}>
  {#each FPS_CHOICES as fps}
    <option value={fps}>{fps} FPS</option>
  {/each}
</select>

<style>
  select {
    appearance: none;
    border: 0;
    padding: 0;
    background: var(--tt-ink);
    font: inherit;
    letter-spacing: inherit;
    color: var(--tt-blue);
    cursor: pointer;
  }
  select:hover { color: var(--tt-paper); }
  select:focus-visible { outline: 1px solid var(--tt-blue); outline-offset: 2px; }
</style>
