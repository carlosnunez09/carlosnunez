<script lang="ts">
  import { clock } from '../motion.svelte.js'
  import { RangeSelector, Scrubber, Transport } from '@totemui/svelte'
  import type { Interval, TransportCommand, TransportReading } from '@totemui/svelte'

  let { position = $bindable(), looping = true }: { position: number; looping?: boolean } = $props()
  const duration = 60
  let loop = $state<Interval>([12, 36])
  let playback = $state<TransportReading['playback']>('paused')

  function seek(next: number) {
    playback = 'paused'
    position = Math.max(0, Math.min(duration, next))
  }

  function command(action: TransportCommand) {
    if (action === 'forward' || action === 'back') {
      seek(position + (action === 'forward' ? 1 : -1))
    } else if (action === 'play') {
      if (looping && (position < loop[0] || position >= loop[1])) position = loop[0]
      else if (position >= duration) position = 0
      playback = 'playing'
    } else {
      if (action === 'stop') position = 0
      playback = action === 'stop' ? 'stopped' : 'paused'
    }
  }

  // Keep the one-second seek resolution independent of playhead sampling.
  $effect(() => {
    if (playback !== 'playing') return
    return clock.subscribe('motion', ms => {
      const next = position + ms / 1000
      if (looping && next < loop[0]) position = loop[0]
      else if (looping && next >= loop[1]) position = loop[0] + (next - loop[1]) % (loop[1] - loop[0])
      else if (next >= duration) seek(duration)
      else position = next
    })
  })
</script>

<div class="editor">
  <div class="timeline">
    <Scrubber label="SEEK" bind:value={() => position, seek} {duration}
      om={{ label: true, scale: true, bufferedRange: [0, 48], markers: [
        { time: 12, shape: 'square' }, { time: 36, shape: 'dot' }, { time: 53, shape: 'tick' }
      ] }} />
    <RangeSelector label="LOOP" bind:value={loop} max={duration} minSpan={1}
      om={{ label: true, endpoints: true, span: true }} />
  </div>
  <Transport label="Playback" {position} {duration} {playback} oncommand={command}
    om={{ status: true, clock: true, speed: 1, progress: true,
      binding: {input: 'key', keys: ['SPACE'], face: 'green'} }} />
</div>

<style>
  .editor { display: flex; flex-wrap: wrap; align-items: start; gap: 24px 32px; }
  .timeline { display: grid; gap: 12px; }
</style>
