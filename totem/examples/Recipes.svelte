<script lang="ts">
  // Site change: columns start at the left instead of spreading apart, and the page anchor code is gone.
  import { clock } from './motion.svelte.js'
  import {
    Button, ChatOutput, Encoder, EventLanes, Fader, Label, Live, OptionRow, Selector, Stepper, Switch,
    TextInput, TimeAxis, Value, XYPad, Grid, MovementTrail, Panel, Callout,
    type ChatOutputReading, type GridReading, type Point, type SwitchReading, type Track
  } from '@totemui/svelte'
  import Instrument from './instrument/Instrument.svelte'
  import SampleEditor from './recipes/SampleEditor.svelte'
  import Trace from './recipes/Trace.svelte'
  import Budget from './recipes/Budget.svelte'
  import ChannelStrip from './recipes/ChannelStrip.svelte'
  import ParameterMonitor from './recipes/ParameterMonitor.svelte'
  import PerformancePad from './recipes/PerformancePad.svelte'
  import { movement, response } from './example.js'

  let { resetCount = 0 }: { resetCount?: number } = $props()

  const highlights = ['marker', 'ink', 'off'].map(id => ({ id, label: id.toUpperCase() }))
  const systems = [{ id: 'cartesian', label: 'XY' }, { id: 'polar', label: 'POLAR' }]
  const displays = [{ id: 'grid', label: 'PLOT' }, { id: 'coordinates', label: 'PAIR' }, { id: 'both', label: 'BOTH' }]
  const range = { min: -64, max: 64 }
  const initial = [38,42,32,35,48,52,45,45,60,80,68,35,18,25,40,45,35,50,60,52,65,90,78,62,65,55,60,70]
  const tracks: Track[] = [
    { id: 'kick', label: 'KCK', events: [4, 12, 20, 28, 36, 44, 52].map(time => ({ time, shape: 'square' })) },
    { id: 'snare', label: 'SNR', events: [8, 16, 32, 40, 56].map(time => ({ time, shape: 'dot' })) },
    { id: 'hat', label: 'HAT', events: Array.from({length: 29}, (_, i) => ({
      time: 2 * (i + 1), shape: 'tick', detail: i % 4 !== 3
    })) },
    { id: 'cue', label: 'CUE', events: [12, 36, 53].map(time => ({ time, shape: 'dot', tone: 'green' })) }
  ]

  let samples = $state.raw(initial)
  const gain = $derived(samples[samples.length - 1])
  let output = $state(50)
  let used = $state(700)
  let monitor = $state(true)
  let highlight = $state<ChatOutputReading['highlight']>('marker')
  let reading = $state(false)
  let sparse = $state(false)
  let looping = $state(true)
  let position = $state(24)
  let instruction = $state('Use shorter steps.')
  let submitted = $state<string>()
  let sentAt = $state(new Date('2026-12-19T13:04:32Z'))
  let appliedAt = $state<Date | undefined>(new Date('2026-12-19T13:04:41.100Z'))
  let cursor = $state(13.3)
  let revealed = $state(response.length)
  const replaying = $derived(revealed < response.length)
  const pending = $derived(!!submitted && !appliedAt)
  let points = $state.raw(movement)
  const point = $derived(points[points.length - 1])
  let system = $state<GridReading['system']>('cartesian')
  let display = $state<GridReading['display']>('both')
  let plot = $state(false)
  let overlay = $state(false)
  let solid = $state(false)
  let content = $state(true)
  let third = $state(true)
  const path = $derived(solid ? 'solid' : 'fading')

  function setGain(value: number) {
    if (value !== gain) samples = [...samples.slice(1), value]
  }
  function move(next: Point) {
    if (next.x !== point.x || next.y !== point.y) points = [...points.slice(1), next]
  }
  function send(event: SubmitEvent) {
    event.preventDefault()
    if (!instruction.trim() || pending) return
    submitted = instruction.trim()
    sentAt = new Date()
    appliedAt = undefined
    cursor = 0
  }
  function acknowledge() {
    appliedAt = new Date()
    cursor = (appliedAt.getTime() - sentAt.getTime()) / 1000 + 1
    revealed = 0
  }

  $effect(() => {
    if (!pending) return
    return clock.subscribe('motion', () => cursor = (Date.now() - sentAt.getTime()) / 1000)
  })
  $effect(() => {
    if (!replaying) return
    return clock.subscribe('readout', () => revealed++)
  })
</script>

{#snippet title(text: string, signal = false)}
  <h2><Label {text} tone={signal ? 'blue' : 'green'} om={{ rule: true }} /></h2>
{/snippet}

{#snippet settingLabel(r: SwitchReading)}
  <label for={r.label}><Label text={r.label} tone="muted" /></label>
{/snippet}

<div class="recipes-view">
  <div class="recipes">
    <section aria-label="Channel strip">
      <div class="heading">
        {@render title('Channel strip', true)}
        <Live state={!monitor ? 'offline' : output === 0 ? 'held' : 'live'} />
      </div>
      <ChannelStrip bind:gain={() => gain, setGain} bind:monitor {samples} {output} />
      <Fader label="OUTPUT" bind:value={output} om={{ label: true, value: { om: { unit: '%' } } }} />
    </section>
    <section aria-label="Performance pad">
      <div class="heading">{@render title('Performance pad', true)}</div>
      {#key resetCount}<PerformancePad />{/key}
    </section>
    <section aria-label="Budget">
      <div class="heading">
        {@render title('Budget')}
        <Stepper label="Tokens" bind:value={used} min={0} max={1000} step={100} defaultValue={700} />
      </div>
      <div class="budgets">
        <Budget {used} total={1000} />
        <Budget used={900} total={1000} />
      </div>
    </section>
    <section aria-label="Parameter monitor">
      <div class="heading">{@render title('Parameter monitor')}</div>
      <div class="parameter">
        <ParameterMonitor label="GAIN" baseline={60} {samples} window={samples === initial ? 10 : undefined} />
        <Encoder label="Gain encoder" bind:value={() => gain, setGain} />
      </div>
    </section>
  </div>

  <div class="recipes timeline">
    <section aria-label="Sample editor">
      <div class="heading">
        {@render title('Sample editor', true)}
        <Switch id="LOOP" label="LOOP" bind:checked={looping} leading={settingLabel} />
      </div>
      {#key resetCount}<SampleEditor bind:position {looping} />{/key}
    </section>
    <section aria-label="Event lanes">
      <div class="heading">
        {@render title('Event lanes')}
        <Switch id="SPARSE" label="SPARSE" bind:checked={sparse} leading={settingLabel} />
      </div>
      <EventLanes {tracks} window={[0,60]} density={sparse ? 'sparse' : 'full'} om={{playhead:{at:position}}} />
      <div class="axis"><TimeAxis elapsed={position} span={60} ticks="major" /></div>
    </section>
  </div>

  <div class="recipes spatial" id="position">
    <section aria-label="XY pad">
      <div class="heading">
        {@render title('XY pad', true)}
        <Switch id="GRID" label="GRID" bind:checked={plot} leading={settingLabel} />
        <Switch id="SOLID" label="SOLID" bind:checked={solid} leading={settingLabel} />
      </div>
      <div class="positions">
        <XYPad label="Position" bind:value={() => point, move} xLabel="X PAN" yLabel="Y TILT"
          om={{ axisLabels: true, grid: plot, coordinates: true, trail: overlay && { points, path } }} />
        {#snippet previewTrail()}
          <MovementTrail {points} {path} />
        {/snippet}
        <OptionRow name="MOVEMENT TRAIL" bind:selected={overlay} om={{ preview: previewTrail }} />
      </div>
    </section>
    <section aria-label="Grid">
      <div class="heading">
        {@render title('Grid')}
        <Selector label="System" options={systems} bind:value={system} />
      </div>
      {#snippet previewGrid()}
        <Grid {point} {system} {display} xRange={range} yRange={range} om={{ point: true }} />
      {/snippet}
      <Selector label="Display" options={displays} bind:value={display} om={{ preview: previewGrid }} />
    </section>
    <section aria-label="Panel">
      <div class="heading">
        {@render title('Panel')}
        <Switch id="CONTENT" label="CONTENT" bind:checked={content} leading={settingLabel} />
      </div>
      <div class="positions">
        <Panel title="PAN" om={{ content }}><Value value={point.x} treatment="plain" /></Panel>
        <Panel title="TILT" titleStyle="caption" om={{ content }}><Value value={point.y} treatment="plain" /></Panel>
      </div>
    </section>
    <section aria-label="Callout">
      <div class="heading">
        {@render title('Callout')}
        <Switch id="THIRD" label="THIRD" bind:checked={third} leading={settingLabel} />
      </div>
      <div class="positions">
        {#each ['neutral', 'signal', 'secondary'] as const as accent}
          <Callout {accent} lines={['SIG 35', 'SNR -7', 'DUR 6.9s']} om={{ third }} />
        {/each}
      </div>
    </section>
  </div>

  {#key resetCount}<Instrument />{/key}


  <div class="recipes text">
    <section class:reading aria-label="Chat output">
      <div class="heading">
        {@render title('Chat output')}
        <Selector label="Highlight" options={highlights} bind:value={() => highlight, v => highlight = v as ChatOutputReading['highlight']} />
        <Button action={reading ? 'SM' : 'LG'} aria-label="Large text" aria-pressed={reading} onclick={() => reading = !reading} />
      </div>
      <ChatOutput runs={response.slice(0, revealed)} size={reading ? 'reading' : 'compact'} {highlight}
        om={{header:'TOTEMUI',time:12,streaming:replaying}} />
    </section>
    <section aria-label="Trace">
      <form onsubmit={send}>
        <div class="heading">
          {@render title('Trace', true)}
          {#if pending}
            <Button action="APPLY" onclick={acknowledge} />
          {:else}
            <Button type="submit" action="SEND" disabled={!instruction.trim()} />
          {/if}
        </div>
        {#snippet trace()}
          <Trace {sentAt} {appliedAt} {cursor} instruction={submitted ?? instruction}
            window={[-2, Math.max(15.3, cursor + 2)]} excerpt="Play a click…" />
        {/snippet}
        <section aria-label="Text input">
          <TextInput label="Message" name="message" bind:value={instruction} required
            placeholder="Enter a message" om={{ trace }} />
        </section>
      </form>
    </section>
  </div>
</div>

<style>
  h2 { margin: 0; font: inherit; text-transform: uppercase; }
  .heading, .budgets { display: flex; align-items: center; gap: 8px; }
  .heading { margin-bottom: 8px; min-height: 28px; flex-wrap: wrap; }
  h2 { margin-inline-end: auto; }
  label { cursor: pointer; }
  .recipes {
    display: grid;
    grid-template-columns: 430px 254px;
    justify-content: start;
    gap: 60px clamp(40px, 12vw, 160px);
    margin-top: 60px;
  }
  .recipes:first-child { margin-top: 0; }
  .budgets { flex-wrap: wrap; gap: 20px 40px; }
  .parameter { display: flex; gap: 24px; align-items: center; }
  .recipes.spatial { grid-template-columns: 430px 284px; }
  .spatial :global([data-part="axisLabels"]) { padding-block: 8px 9px; }
  .spatial :global([data-totem="Selector"]) { --tt-gap: 9px; }
  .positions {
    --tt-option-width: 150px;
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .axis { margin-left: 23px; }
  .text section { container-type: inline-size; min-width: 0; }
  .text :global([data-totem="ChatOutput"]) { --tt-chat-width: min(392px, 100cqi); }
  .text .reading { grid-column: 1 / -1; }
  .text .reading :global([data-totem="ChatOutput"]) { --tt-chat-width: min(768px, 100cqi); }
  @media (max-width: 775px) {
    .recipes, .recipes.spatial { grid-template-columns: 100%; gap: 36px; margin-top: 36px; }
  }
</style>
