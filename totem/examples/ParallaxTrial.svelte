<script lang="ts">
  import {
    Fader, Label, Layer, Meter, ParallaxContext, Selector, Sparkline, Switch, Value, XYPad,
    type ParallaxInput, type Point, type SwitchReading
  } from '@totemui/svelte'
  import ChannelStrip from './recipes/ChannelStrip.svelte'
  import { clock } from './motion.svelte.js'

  const sources = [
    { id: 'pointer', label: 'POINTER' },
    { id: 'manual', label: 'MANUAL' },
    { id: 'tilt', label: 'TILT' },
    { id: 'pad', label: 'PAD' }
  ]
  const depths = [
    { id: 'half', label: 'HALF' },
    { id: 'full', label: 'FULL' }
  ]
  const modes = [
    { id: 'compare', label: 'COMPARE' },
    { id: 'still', label: 'STILL' },
    { id: 'decor', label: 'DECOR' },
    { id: 'live', label: 'LIVE' }
  ]
  const initial = [38, 42, 32, 35, 48, 52, 45, 45, 60, 80, 68, 35, 18, 25, 40, 45, 35, 50, 60, 52, 65, 90, 78, 62, 65, 55, 60, 70]

  let samples = $state.raw(initial)
  const gain = $derived(samples[samples.length - 1])
  let monitor = $state(true)
  let output = $state(50)
  let motion = $state(true)
  let source = $state('pointer')
  let depth = $state('full')
  let mode = $state('compare')
  let pad = $state<Point>({ x: 0, y: 0 })
  let manual = $state({ x: 0.6, y: -0.4 })

  const travel = 4
  const back = $derived(depth === 'half' ? -0.5 : -1)
  const front = $derived(depth === 'half' ? 0.5 : 1)
  const controlDepth = $derived(depth === 'half' ? 0.5 : 1)
  const switchDepth = $derived(depth === 'half' ? 0.25 : 0.5)
  const sparkDepth = $derived(depth === 'half' ? -0.25 : -0.5)
  const meterDepth = $derived(depth === 'half' ? -0.5 : -1)
  const input = $derived.by((): ParallaxInput => {
    if (source === 'manual') return { source: 'manual', x: manual.x, y: manual.y }
    if (source === 'tilt') return 'tilt'
    if (source === 'pad') return { source: 'pad', x: pad.x, y: pad.y }
    return 'pointer'
  })
  const showStill = $derived(mode === 'compare' || mode === 'still')
  const showDecor = $derived(mode === 'compare' || mode === 'decor')
  const showLive = $derived(mode === 'compare' || mode === 'live')

  function setGain(value: number) {
    if (value !== gain) samples = [...samples.slice(1), value]
  }
</script>

{#snippet settingLabel(r: SwitchReading)}
  <label for={r.label}><Label text={r.label} tone="muted" /></label>
{/snippet}

{#snippet marks()}
  <div class="marks" aria-hidden="true">
    <span class="tick nw"></span>
    <span class="tick ne"></span>
    <span class="tick sw"></span>
    <span class="tick se"></span>
  </div>
{/snippet}

{#snippet liveStrip()}
  <div class="strip">
    <div class="gain">
      <Layer d={controlDepth} interactive>
        <Fader label="GAIN" aria-label="Interactive channel gain" bind:value={() => gain, setGain}
          om={{ label: true, value: { om: { unit: '%' } }, scale: true }} />
      </Layer>
      <Layer d={sparkDepth} interactive>
        <Sparkline {samples} om={{ latest: false }} />
      </Layer>
    </div>
    <div class="monitor">
      <Layer d={switchDepth} interactive>
        <Switch label="INTERACTIVE MONITOR" bind:checked={monitor} om={{ label: true, state: true }} />
      </Layer>
      <Layer d={meterDepth} interactive>
        <div class="level">
          <Label text="OUTPUT" tone="muted" />
          <div class="reading">
            <Meter value={output} aria-label="Interactive channel output" om={{ scale: false, peak: 90 }} />
            <Value treatment="plain" value={output} om={{ unit: '%' }} />
          </div>
        </div>
      </Layer>
    </div>
  </div>
{/snippet}

<section class="trial" id="parallax" aria-label="Parallax trial">
  <div class="heading">
    <h2><Label text="PARALLAX" tone="green" om={{ rule: true }} /></h2>
    <Switch id="MOTION" label="MOTION" bind:checked={motion} leading={settingLabel} />
    <Selector label="View" options={modes} bind:value={mode} />
    <Selector label="Input" options={sources} bind:value={source} />
    <Selector label="Depth" options={depths} bind:value={depth} />
  </div>

  <p class="note">Still keeps every part fixed. Decorative moves only the backdrop and marks. Live puts Channel Strip controls and readouts on separate interactive layers. Drag the live gain fader or toggle its switch; pointer math stays on the stationary parent.</p>

  {#if source === 'pad'}
    <XYPad label="Parallax pad" bind:value={pad} xLabel="X" yLabel="Y" om={{ axisLabels: true, coordinates: true }} />
  {/if}

  <div class={['pair', { compare: mode === 'compare' }]}>
    {#if showStill}
      <div class="copy" data-parallax-copy="still">
        <Label text="STILL" tone="muted" />
        <div class="frame">
          <div class="backdrop" aria-hidden="true"></div>
          <ChannelStrip bind:gain={() => gain, setGain} bind:monitor {samples} {output} />
          {@render marks()}
        </div>
      </div>
    {/if}

    {#if showDecor}
      <div class="copy" data-parallax-copy="decor">
        <Label text="DECORATIVE" tone="muted" />
        <div class="frame moving">
          <ParallaxContext {clock} {travel} disabled={!motion} {input}>
            <Layer d={back}>
              <div class="backdrop"></div>
            </Layer>
            <ChannelStrip bind:gain={() => gain, setGain} bind:monitor {samples} {output} />
            <Layer d={front}>
              {@render marks()}
            </Layer>
          </ParallaxContext>
        </div>
      </div>
    {/if}

    {#if showLive}
      <div class="copy" data-parallax-copy="live">
        <Label text="INTERACTIVE" tone="muted" />
        <div class="frame moving live">
          <ParallaxContext {clock} {travel} disabled={!motion} {input}>
            <Layer d={back}>
              <div class="backdrop"></div>
            </Layer>
            {@render liveStrip()}
            <Layer d={front}>
              {@render marks()}
            </Layer>
          </ParallaxContext>
        </div>
      </div>
    {/if}
  </div>
</section>

<style>
  h2 { margin: 0; font: inherit; text-transform: uppercase; }
  .heading { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; min-height: 28px; }
  h2 { margin-inline-end: auto; }
  label { cursor: pointer; }
  .note { margin: 0 0 16px; color: var(--tt-muted); max-width: 72ch; }
  .pair { display: grid; grid-template-columns: 1fr; gap: 28px; align-items: start; }
  .pair.compare { grid-template-columns: 1fr; }
  .copy { display: grid; gap: 8px; justify-items: start; }
  .frame {
    position: relative;
    padding: 12px;
    min-width: 280px;
    overflow: visible;
  }
  .backdrop {
    position: absolute;
    inset: -4px;
    border: 1px solid var(--tt-line);
    background:
      linear-gradient(var(--tt-line) 1px, transparent 1px) 0 0 / 16px 16px,
      linear-gradient(90deg, var(--tt-line) 1px, transparent 1px) 0 0 / 16px 16px;
    opacity: 0.35;
    pointer-events: none;
  }
  .marks { position: absolute; inset: -4px; pointer-events: none; }
  .tick { position: absolute; width: 8px; height: 8px; border: 1px solid var(--tt-pink); }
  .nw { top: 0; left: 0; border-right: 0; border-bottom: 0; }
  .ne { top: 0; right: 0; border-left: 0; border-bottom: 0; }
  .sw { bottom: 0; left: 0; border-right: 0; border-top: 0; }
  .se { bottom: 0; right: 0; border-left: 0; border-top: 0; }
  .strip { display: flex; flex-wrap: wrap; align-items: start; gap: 24px 32px; --tt-label-tracking: 1px; }
  .gain, .monitor, .level { display: grid; gap: 8px; justify-items: start; }
  .monitor { gap: 24px; }
  .level { gap: 4px; }
  .reading { display: flex; align-items: start; gap: 4px; }
  .reading :global([data-totem="Value"]) { margin-top: 6px; }
  .moving :global(.parallax) { position: relative; }
  .moving :global([data-parallax-layer]:not([data-interactive])) { position: absolute; inset: 0; }
  .live :global([data-interactive]) { position: relative; }
  @media (min-width: 1100px) {
    .pair.compare { grid-template-columns: 1fr 1fr; }
    .pair.compare .copy:last-child { grid-column: 1 / -1; }
  }
</style>
