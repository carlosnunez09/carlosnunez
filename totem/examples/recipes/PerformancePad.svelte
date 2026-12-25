<script lang="ts">
  import { Label, TriggerPad } from '@totemui/svelte'

  let last = $state({ pressure: 0.7 as number | null, hold: 0.4, repeat: 4 })
  let pending: number | null = null
</script>

<TriggerPad action="HIT" shortcut="K"
  om={{
    binding: { input: 'key', keys: ['K'], face: 'green' },
    pressure: last.pressure ?? unknownPressure,
    hold: last.hold,
    repeat: last.repeat
  }}
  onhit={({ pressure }) => pending = pressure}
  onrelease={({ held, cancelled }) => {
    if (!cancelled) last = { pressure: pending, hold: held, repeat: last.repeat }
  }}
/>

{#snippet unknownPressure()}
  <Label text="LAST PRESSURE —" tone="muted" />
{/snippet}
