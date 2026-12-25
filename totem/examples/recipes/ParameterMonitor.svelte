<script lang="ts">
  import { Label, Value, Delta, Sparkline } from '@totemui/svelte'
  let { label, baseline, samples, window }: {
    label: string
    baseline: number
    samples: readonly number[]
    window?: number
  } = $props()
  const current = $derived(samples.at(-1))
</script>

<div class="parameter">
  <div>
    <Label text={label} tone="muted" />
    {#if current !== undefined}
      <Value value={current} om={{ unit: '%' }} />
      <Delta {baseline} {current} />
    {/if}
  </div>
  <Sparkline {samples} plot="filled" om={{ latest: false, extrema: true, window }} />
</div>

<style>
  .parameter { display: grid; justify-items: start; gap: 8px; --tt-label-tracking: 1px; }
  .parameter > div { display: flex; align-items: center; gap: 4px; }
  .parameter :global([data-totem=Label]:first-child) { align-self: start; }
  .parameter :global([data-totem=Delta]) { margin-left: 12px; }
</style>
