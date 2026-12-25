<script lang="ts">
  import { Callout, FrequencyTag, Status, type Treatment } from '@totemui/svelte'
  import { parameters } from './data.js'
  let { treatment = 'inverse', footer = true }: { treatment?: Treatment; footer?: boolean } = $props()
</script>

<div class="channel">
  <div class="stack">
    <FrequencyTag frequency="134.95" state="idle" />
    <FrequencyTag frequency="130.02" state="selected" />
    <FrequencyTag frequency="120.10" state="live" />
    <Callout lines={['SIG 35','SNR -7','DUR 6.9s']} accent="signal" />
  </div>
  <Status {treatment} items={parameters} om={{footer:footer && {rate:122,depth:49}}} />
</div>

<style>
  .channel { width: 296px; height: 112px; display: flex; align-items: center; justify-content: center; gap: 36px; }
  .stack { display: grid; width: 73px; gap: 3px; justify-items: center; }
</style>
