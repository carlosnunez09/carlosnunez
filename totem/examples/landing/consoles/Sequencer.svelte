<script lang="ts">
  import {
    Chip, Encoder, EventLanes, Fader, Header, Layer, Meter, Panel, ParallaxContext, Playhead, Scope,
    Scrubber, Sparkline, StateLamp, Stepper, Switch, TimeAxis, Transport, TriggerPad, Value,
    type FaceKeysReading, type LaneEvent, type ScopeBlip, type Track, type TransportCommand
  } from '@totemui/svelte'
  import { clock } from '../../motion.svelte.js'
  import { consoleKeys, consoleMotion, noise } from './motion.svelte.js'

  const voices = ['KICK', 'SNARE', 'HAT', 'BASS', 'LEAD'] as const
  const lanes = ['KCK', 'SNR', 'HAT', 'BAS', 'LED'] as const
  const faces = ['red', 'pink', 'blue', 'green', 'paper'] as const
  const shapes = ['square', 'diamond', 'tick', 'bar', 'plus'] as const
  const keys: FaceKeysReading['keys'] = [
    { key: 'Z', action: 'KICK', face: 'red' }, { key: 'X', action: 'SNARE', face: 'pink' },
    { key: 'C', action: 'HAT', face: 'blue' }, { key: 'V', action: 'BASS', face: 'green' },
    { key: 'B', action: 'LEAD', face: 'blue' }
  ]
  const steps = 16
  const seed = ['1000100010001010', '0000100000001000', '1010101110101011', '1001001000100100', '0000001000010010']

  let pattern = $state(seed.map(row => [...row].map(c => c === '1')))
  let playback = $state<'playing' | 'paused' | 'stopped'>('playing')
  let position = $state(0)
  let bpm = $state(124)
  let swing = $state(12)
  let octave = $state(0)
  let cutoff = $state(62)
  let resonance = $state(34)
  let drive = $state(28)
  let lfo = $state(40)
  let decay = $state(45)
  let levels = $state([82, 64, 48, 76, 58])
  let sync = $state(true)
  let bypass = $state(false)
  let arp = $state(false)
  let rec = $state(false)
  let envelopes = $state([0, 0, 0, 0, 0])
  let last = -1
  let phase = $state(0)

  const stepLength = $derived(15 / bpm)
  const duration = $derived(stepLength * steps)
  const step = $derived(Math.floor(position / stepLength + 1e-6) % steps)
  const progress = $derived(position / stepLength)
  const tracks = $derived<Track[]>(voices.map((id, v) => ({
    id, label: lanes[v],
    events: pattern[v].flatMap((on, s) => on ? [{ time: s, shape: shapes[v], tone: s === step && playback === 'playing' ? 'pink' : faces[v] } as LaneEvent] : [])
  })))
  const channel = $derived(envelopes.map((e, v) => Math.round(e * levels[v])))
  const left = $derived(Math.min(100, Math.round(channel[0] * .8 + channel[1] * .6 + channel[2] * .3 + channel[3] * .7 + channel[4] * .4)))
  const right = $derived(Math.min(100, Math.round(channel[0] * .8 + channel[1] * .5 + channel[2] * .6 + channel[3] * .5 + channel[4] * .7)))
  const wave = $derived.by(() => {
    const out: number[] = []
    const mod = 1 + Math.sin(phase * (.5 + lfo / 20)) * lfo / 200
    const ratio = Math.pow(2, octave)
    let y = 0, v = 0
    for (let i = 0; i < 64; i++) {
      const saw = ((i * ratio * 3 / 64) % 1) * 2 - 1
      const driven = Math.tanh(saw * (1 + drive / 12))
      if (bypass) { out.push(Math.round(50 + saw * 40)); continue }
      const f = Math.min(.95, cutoff / 100 * mod)
      v = v * (resonance / 105) + (driven - y) * f
      y += v
      out.push(Math.round(Math.max(0, Math.min(100, 50 + y * 36 * (.4 + envelopes[3] * .6 + envelopes[4] * .4)))))
    }
    return out
  })
  const orbit = $derived<ScopeBlip[]>(voices.map((id, v) => {
    const a = (step / steps + v / voices.length) * Math.PI * 2
    const r = 12 + channel[v] * .48
    return { id, kind: (['diamond', 'plus', 'tick', 'dot', 'cross'] as const)[v], tone: envelopes[v] > .5 ? faces[v] : 'muted',
      point: { x: Math.round(Math.sin(a) * r), y: Math.round(Math.cos(a) * r) }, tag: envelopes[v] > .8 ? id : undefined }
  }))

  function strike(v: number) {
    envelopes[v] = 1
  }

  function advance(s: number) {
    if (arp && s % 2 === 0) pattern[4][(s + 3) % steps] = noise(s, phase) > .45
    pattern.forEach((row, v) => { if (row[s]) strike(v) })
  }

  const observe = consoleMotion(() => playback === 'playing', dt => {
    phase += dt
    position = (position + dt) % duration
    const swung = step % 2 ? Math.max(0, position / stepLength - step - swing / 200) : 1
    if (step !== last && swung > 0) { last = step; advance(step) }
    const fall = Math.pow(.02, dt / (.05 + decay / 160))
    envelopes = envelopes.map(e => e * fall)
  })

  function command(cmd: TransportCommand) {
    if (cmd === 'play') playback = 'playing'
    else if (cmd === 'pause') playback = 'paused'
    else if (cmd === 'stop') { playback = 'stopped'; position = 0; last = -1 }
    else position = Math.max(0, Math.min(duration - .001, position + (cmd === 'forward' ? 4 : -4) * stepLength))
  }

  function hit(v: number) {
    strike(v)
    if (!rec) return
    const at = sync ? step : Math.round(progress) % steps
    pattern[v][at] = !pattern[v][at]
  }
</script>

<section class="console" id="console-sequencer" aria-labelledby="sequencer-title"
  tabindex="-1" {@attach observe} {@attach consoleKeys(keys.map(k => k.key), hit)}>
  <div class="masthead">
    <h2 id="sequencer-title"><span>03</span> MODULAR SYNTH / SEQUENCER</h2>
    <Header title="PATTERN A1" om={{ keys: { keys }, status: `${bpm} BPM  /  STEP ${String(step + 1).padStart(2, '0')}  /  ${rec ? 'REC' : 'PLAY'}`,
      readouts: { simulation: 15, motion: clock.fps } }} />
  </div>

  <div class="deck">
    <Panel style="grid-area:steps" title="STEPS / {rec ? 'WRITE' : 'EDIT'}">
      <div class="cells" role="group" aria-label="Step pattern">
        {#each voices as voice, v (voice)}
          <div class="cell-row">
            <span class="voice">{lanes[v]}</span>
            {#each pattern[v] as on, s (s)}
              <button class={{ cell: true, on, now: s === step, bar: s % 4 === 0 }}
                aria-label={`${voice} step ${s + 1}`} aria-pressed={on} onclick={() => pattern[v][s] = !on}></button>
            {/each}
          </div>
        {/each}
        <div class="cell-row lamps">
          <span class="voice"></span>
          {#each { length: steps } as _, s (s)}
            <span class="lamp"><StateLamp state={s === step ? (playback === 'playing' ? 'on' : 'pending') : 'off'} om={false} /></span>
          {/each}
        </div>
        <div class="track">
          <span class="head" style:left="calc({step} * var(--cell) + var(--cell) / 2 - 24px)"><Playhead treatment="overlay" om={{ now: playback === 'playing' }} /></span>
        </div>
      </div>
    </Panel>

    <Panel style="grid-area:pads" title="PADS">
      <div class="cx-pads five">
        {#each voices as voice, v (voice)}
          <TriggerPad action={voice} onhit={() => hit(v)} om={{ binding: { input: 'key', keys: [keys[v].key], face: keys[v].face } }} />
        {/each}
      </div>
    </Panel>

    <Panel style="grid-area:lanes" title="LANES">
      <EventLanes {tracks} window={[-.5, steps - .5]} om={{ labels: true, playhead: { at: progress - .5, om: { now: false } } }} />
      <TimeAxis elapsed={position} span={Math.ceil(duration)} ticks="major" />
    </Panel>

    <Panel style="grid-area:voice" title="FILTER">
      <div class="cx-row cx-top encoders">
        <Encoder label="CUT" bind:value={cutoff} om={{ label: true, value: true }} />
        <Encoder label="RES" bind:value={resonance} max={95} om={{ label: true, value: true }} />
        <Encoder label="DRV" bind:value={drive} om={{ label: true, value: true }} />
        <Encoder label="LFO" bind:value={lfo} om={{ label: true, value: true }} />
        <Encoder label="DEC" bind:value={decay} om={{ label: true, value: true }} />
      </div>
      <Sparkline samples={wave} min={0} max={100} plot="stepped" om={{ latest: true }} />
    </Panel>

    <Panel style="grid-area:scope" title="ORBIT">
      <ParallaxContext {clock} travel={3} disabled={playback !== 'playing'}>
        <div class="stack">
          <Layer d={-1}><div class="depth"></div></Layer>
          <Layer d={1}><Scope blips={orbit} sweep="scanning" angle={(step / steps) * 360} om={{ tags: true }} /></Layer>
        </div>
      </ParallaxContext>
      <Value value={left + right} treatment="accent" om={{ prefix: 'SUM', unit: 'VU' }} />
    </Panel>

    <Panel style="grid-area:mixer" title="MIX">
      <div class="cx-row cx-top mix-row">
        {#each voices as voice, v (voice)}
          <div class="cx-row cx-top channel">
            <Fader label={lanes[v]} orientation="vertical" bind:value={levels[v]} om={{ label: true, value: true }} />
            <Meter value={channel[v]} orientation="vertical" fill="segmented" om={{ scale: false }} aria-label={voice + ' level'} />
          </div>
        {/each}
        <div class="cx-row cx-top channel">
          <Meter value={left} orientation="vertical" fill="segmented" om={{ peak: Math.max(left, right), scale: false }} aria-label="Left output" />
          <Meter value={right} orientation="vertical" fill="segmented" om={{ peak: Math.max(left, right), scale: false }} aria-label="Right output" />
        </div>
      </div>
    </Panel>

    <Panel style="grid-area:transport" title="XPORT">
      <Transport label="Pattern transport" {playback} position={position} duration={duration} oncommand={command}
        om={{ status: true, clock: true, progress: true }} />
      <Scrubber label="Pattern position" bind:value={position} duration={duration} step={stepLength} om={{ timecode: true, scale: false }} />
      <div class="cx-col">
        <Stepper label="BPM" bind:value={bpm} min={60} max={200} defaultValue={124} om={{ label: true, delta: { baseline: 124 } }} />
        <Stepper label="SWING" bind:value={swing} min={0} max={60} step={4} defaultValue={12} om={{ label: true }} />
        <Stepper label="OCT" bind:value={octave} min={-2} max={2} defaultValue={0} om={{ label: true }} />
      </div>
    </Panel>

    <Panel style="grid-area:mode" title="MODE">
      <div class="cx-col">
        <Switch label="SYNC" bind:checked={sync} om={{ label: true, state: true }} />
        <Switch label="BYPASS" bind:checked={bypass} om={{ label: true, state: true }} />
        <Switch label="ARP" bind:checked={arp} om={{ label: true, state: true }} />
        <Switch label="REC" bind:checked={rec} om={{ label: true, state: true }} />
      </div>
      <div class="patch">
        <Chip label="OSC" value={'SAW' + (octave >= 0 ? '+' : '') + octave} treatment="inverse" />
        <Chip label="VCF" value={bypass ? 'BYP' : 'LP24'} treatment={bypass ? 'plain' : 'accent'} />
        <Chip label="LFO" value={String(lfo)} />
        <Chip label="ENV" value={'D' + decay} />
        <Chip label="STEP" value={String(step + 1).padStart(2, '0') + '/16'} />
        <Chip label="ARP" value={arp ? 'ON' : 'OFF'} treatment={arp ? 'accent' : 'plain'} />
      </div>
    </Panel>
  </div>
</section>

<style>
  @media (min-width: 1200px) {
    .deck {
      width: 100%;
      grid-template-columns: max-content minmax(0, 1fr) 240px 148px;
      grid-template-rows: auto auto;
      grid-template-areas:
        "steps lanes voice scope"
        "pads mixer transport mode";
    }
  }
  .mix-row { flex-wrap: nowrap !important; gap: 2px; max-width: 100%; }
  .cells { --cell: 26px; --voice: 36px; position: relative; display: grid; gap: 1px; width: 100%; }
  .cell-row { display: flex; align-items: center; height: calc(var(--cell) - 1px); }
  .voice { width: var(--voice); flex: none; color: var(--tt-muted); }
  .cell {
    all: unset; box-sizing: border-box; flex: none; width: calc(var(--cell) - 1px); height: calc(var(--cell) - 1px);
    margin-right: 1px; border: 1px solid var(--tt-line); cursor: pointer;
  }
  .cell.bar { border-color: var(--tt-muted); }
  .cell.on { background: var(--tt-paper); border-color: var(--tt-paper); }
  .cell.now { outline: 1px solid var(--tt-pink); outline-offset: -1px; }
  .cell.on.now { background: var(--tt-pink); }
  .cell:focus-visible { outline: 1px solid var(--tt-blue); }
  .lamps { height: 12px; margin-top: 2px; }
  .lamp { width: var(--cell); flex: none; display: grid; place-content: center; }
  .track { position: absolute; inset: 0 0 0 var(--voice); overflow: hidden; pointer-events: none; }
  .head { --tt-playhead-height: calc(5 * var(--cell) + 14px); --tt-playhead-now-left: 28px; position: absolute; top: 0; }
  .encoders { max-width: 100%; }
  .channel { gap: 1px; }
  .stack { display: grid; }
  .stack > :global(*) { grid-area: 1 / 1; }
  .depth {
    width: 128px; height: 128px;
    background: repeating-linear-gradient(90deg, var(--tt-line) 0 1px, transparent 1px 16px); opacity: .35;
  }
  .patch {
    display: grid; grid-template-columns: 1fr; gap: 2px; width: 100%; margin-top: 4px;
  }
  .patch :global([data-totem="Chip"]) { width: 100%; }
  .patch :global(.chip) { min-width: 0; width: 100%; gap: 10px; }
  @media (max-width: 599px) {
    .cells { --cell: 15px; --voice: 36px; }
  }
</style>
