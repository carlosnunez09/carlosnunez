<script lang="ts">
  import { EventLanes, Label, Time, type Interval, type LaneEvent } from '@totemui/svelte'

  // The lane uses seconds relative to submission. A cursor can advance without an acknowledgement.
  let { sentAt, instruction, cursor, appliedAt, excerpt, window: interval = [-2, 15.3] }: {
    sentAt: Date
    instruction: string
    cursor: number
    appliedAt?: Date
    excerpt?: string
    window?: Interval
  } = $props()
  const events = $derived.by(() => {
    const list: LaneEvent[] = [{ time: 0, shape: 'dot', tone: 'paper' }]
    if (appliedAt) list.push({ time: (appliedAt.getTime() - sentAt.getTime()) / 1000, shape: 'chevron' })
    return list
  })
</script>

<div class="trace">
  <div class="row" aria-live="polite">
    <Label text={appliedAt ? 'APPLIED' : 'PENDING'} tone={appliedAt ? 'blue' : 'paper'} />
    <Label text="SENT" tone="muted" />
    <Time format="clock" value={sentAt} />
  </div>
  <EventLanes tracks={[{id:'message', label:'Message', events}]} window={interval}
    om={{ labels: false, playhead: { at: cursor, om: { now: false } } }} />
  <div class="row">
    <Label text={appliedAt ? 'OUT' : 'IN'} tone="muted" />
    <Label class="excerpt" text={appliedAt ? excerpt ?? '' : instruction} />
  </div>
</div>

<style>
  .trace { display: grid; width: 174px; gap: 2px; --tt-label-tracking: 1px; }
  .row { display: flex; align-items: start; gap: 6px; }
  .row:first-child :global([data-totem="Label"]:first-child) { margin-right: 6px; }
  .row :global(.excerpt) { min-width: 0; display: block; }
  .row :global(.excerpt [data-part="text"]) { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
