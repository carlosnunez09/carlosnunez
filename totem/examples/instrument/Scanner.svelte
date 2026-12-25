<script lang="ts">
  import { EventLanes, TimeAxis } from '@totemui/svelte'
  import { scanner } from './data.js'
  const elapsed = 12
  const span = 30
  const start = -7.8
</script>

<div class="scanner">
  <EventLanes tracks={scanner} window={[start,start+span]} om={{playhead:{at:elapsed}}} />
  <TimeAxis {elapsed} {span} />
</div>

<style>
  .scanner { display: grid; width: 200px; }
  .scanner :global([data-totem="TimeAxis"] .axis) { width: 200px; }
</style>
