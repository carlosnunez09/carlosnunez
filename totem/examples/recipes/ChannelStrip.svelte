<script lang="ts">
  import { Fader, Label, Meter, Sparkline, Switch, Value } from '@totemui/svelte'

  let { gain = $bindable(), monitor = $bindable(), output, samples }: {
    gain: number
    monitor: boolean
    output: number
    samples: readonly number[]
  } = $props()
</script>

<div class="strip">
  <div class="gain">
    <Fader label="GAIN" aria-label="Channel gain" bind:value={gain}
      om={{ label: true, value: { om: { unit: '%' } }, scale: true }} />
    <Sparkline {samples} om={{ latest: false }} />
  </div>
  <div class="monitor">
    <Switch label="MONITOR" bind:checked={monitor} om={{ label: true, state: true }} />
    <div class="level">
      <Label text="OUTPUT" tone="muted" />
      <div class="reading">
        <Meter value={output} aria-label="Channel output" om={{ scale: false, peak: 90 }} />
        <Value treatment="plain" value={output} om={{ unit: '%' }} />
      </div>
    </div>
  </div>
</div>

<style>
  .strip { display: flex; flex-wrap: wrap; align-items: start; gap: 24px 32px; --tt-label-tracking: 1px; }
  @media (min-width: 776px) {
    .strip { flex-wrap: nowrap; }
  }
  .gain, .monitor, .level { display: grid; gap: 8px; justify-items: start; }
  .monitor { gap: 24px; }
  .level { gap: 4px; }
  .reading { display: flex; align-items: start; gap: 4px; }
  .reading :global([data-totem="Value"]) { margin-top: 6px; }
</style>
