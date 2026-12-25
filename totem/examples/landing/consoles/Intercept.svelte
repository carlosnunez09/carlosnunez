<script lang="ts">
  import {
    Chip, Counter, DataTag, Delta, Encoder, EventLanes, Fader, FrequencyTag, Header, Label, Live,
    Meter, Panel, RangeSelector, Scope, Selector, Sparkline, StateLamp, Status, Switch, TextInput,
    Time, TriggerPad, type BlipKind, type FaceKeysReading, type Interval, type LaneEvent,
    type ScopeBlip, type Track
  } from '@totemui/svelte'
  import { clock } from '../../motion.svelte.js'
  import { consoleKeys, consoleMotion, noise } from './motion.svelte.js'

  type Mode = 'AM' | 'FM' | 'SSB' | 'PSK' | 'CW'
  type Emitter = {
    id: string; f: number; mode: Mode; width: number; power: number
    period: number; on: number; phase: number; bearing: number; range: number; until?: number
  }

  const modes = (['AM', 'FM', 'SSB', 'PSK', 'CW'] as const).map(id => ({ id, label: id }))
  const kinds: Record<Mode, BlipKind> = { AM: 'dot', FM: 'diamond', SSB: 'cross', PSK: 'plus', CW: 'tick' }
  const bins = 64
  const binMHz = .02
  const window = 20
  const pads = ['CAPTURE', 'DECODE', 'INJECT', 'REPLAY'] as const
  const keys: FaceKeysReading['keys'] = [
    { key: 'Q', action: 'CAPT', face: 'red' }, { key: 'W', action: 'DEC', face: 'green' },
    { key: 'E', action: 'INJ', face: 'pink' }, { key: 'R', action: 'RPL', face: 'blue' }
  ]
  const memories = ['433.92', '434.15', '435.05']
  const fixed: Emitter[] = [
    { id: 'A1', f: 433.92, mode: 'FM', width: 1.8, power: 84, period: 5, on: 3.4, phase: 0, bearing: 38, range: 44 },
    { id: 'B2', f: 434.15, mode: 'PSK', width: .9, power: 66, period: 2.2, on: 1.2, phase: .7, bearing: 122, range: 30 },
    { id: 'C3', f: 433.6, mode: 'CW', width: .5, power: 54, period: 1.3, on: .5, phase: .2, bearing: 212, range: 52 },
    { id: 'D4', f: 434.38, mode: 'AM', width: 2.4, power: 72, period: 7, on: 6, phase: 2, bearing: 300, range: 22 },
    { id: 'E5', f: 433.36, mode: 'SSB', width: 1.2, power: 58, period: 4, on: 2.6, phase: 1, bearing: 255, range: 38 },
    { id: 'F6', f: 435.05, mode: 'PSK', width: .8, power: 70, period: 3.1, on: 2.4, phase: 1.6, bearing: 160, range: 56 }
  ]

  let t = $state(0)
  let coarse = $state(49)
  let fine = $state(50)
  let gain = $state(68)
  let squelch = $state(42)
  let intermediate = $state(56)
  let radio = $state(72)
  let passband = $state<Interval>([27, 37])
  let mode = $state<string>('FM')
  let agc = $state(true)
  let notch = $state(false)
  let gate = $state(true)
  let lock = $state(false)
  let capturing = $state(true)
  let captureStart = $state(0)
  let decoded = $state(0)
  let baseline = $state(48)
  let command = $state('')
  let reply = $state('READY')
  let injected = $state<Emitter[]>([])
  let history = $state.raw<number[]>(Array.from({ length: 48 }, (_, i) => Math.round(30 + 14 * noise(i))))
  let lanes = $state.raw<Record<string, LaneEvent[]>>({ BST: [], PKT: [], SYN: [{ time: 0, shape: 'diamond', tone: 'blue' }], ERR: [] })
  let wasOpen = false
  let nextPacket = 0
  let lastCapture: LaneEvent[] = []

  const tuned = $derived(430 + coarse * .08 + (fine - 50) * .002)
  const frame = $derived(Math.floor(t * 15))
  const emitters = $derived([...fixed, ...injected])
  const active = $derived(emitters.filter(e => e.until !== undefined ? t < e.until : (t + e.phase) % e.period < e.on))
  const floor = $derived(5 + radio * .12)
  const raw = $derived(Array.from({ length: bins }, (_, i) => {
    const f = tuned + (i - bins / 2) * binMHz
    let level = floor * (.6 + .8 * noise(i, frame))
    for (const e of active) {
      const d = (f - e.f) / (e.width * binMHz)
      level += e.power * (.35 + radio / 110) * Math.exp(-d * d) * (gain / 68)
    }
    return level
  }))
  const notched = $derived.by(() => {
    if (!notch) return raw
    let strongest = -1
    raw.forEach((level, i) => {
      if ((i < passband[0] || i > passband[1]) && (strongest < 0 || level > raw[strongest])) strongest = i
    })
    return raw.map((level, i) => Math.abs(i - strongest) <= 2 ? Math.min(level, floor) : level)
  })
  const spectrum = $derived.by(() => {
    const peak = Math.max(...notched.slice(passband[0], passband[1] + 1))
    const scale = agc && peak > 70 ? 70 / peak : 1
    return notched.map(level => Math.min(100, level * scale))
  })
  const center = $derived((passband[0] + passband[1]) / 2)
  const rssi = $derived(Math.min(100, Math.round(
    Math.max(...spectrum.slice(passband[0], passband[1] + 1)) * (.6 + intermediate / 125))))
  const snr = $derived(Math.max(0, Math.round(rssi - floor)))
  const open = $derived(!gate || rssi >= squelch)
  const target = $derived(active
    .map(e => ({ e, bin: (e.f - tuned) / binMHz + bins / 2 }))
    .filter(({ bin }) => bin >= passband[0] - 1 && bin <= passband[1] + 1)
    .sort((a, b) => Math.abs(a.bin - center) - Math.abs(b.bin - center))[0]?.e)
  const drift = $derived(target ? Math.round((tuned + (center - bins / 2) * binMHz - target.f) * 1000) : 0)
  const errorRate = $derived(!target || !open ? .5 : target.mode !== mode ? .08 : Math.pow(10, -snr / 9))
  const ber = $derived(errorRate >= .1 ? errorRate.toFixed(2) : errorRate.toExponential(0).toUpperCase().replace('E-', 'E-'))
  const live = $derived(radio === 0 ? 'offline' as const : capturing ? 'live' as const : 'held' as const)
  const tracks = $derived<Track[]>(Object.entries(lanes).map(([id, events]) => ({ id, label: id, events })))
  const blips = $derived<ScopeBlip[]>(emitters.map(e => {
    const a = e.bearing * Math.PI / 180
    const on = active.includes(e)
    return {
      id: e.id, kind: kinds[e.mode], tag: e === target ? e.id : undefined,
      point: { x: Math.round(Math.sin(a) * e.range), y: Math.round(Math.cos(a) * e.range) },
      tone: e === target ? 'pink' : on ? undefined : 'muted'
    }
  }))
  const width = $derived(Math.round((passband[1] - passband[0]) * binMHz * 1000))

  function log(track: string, shape: LaneEvent['shape'], tone: LaneEvent['tone']) {
    lanes = { ...lanes, [track]: [...lanes[track].filter(e => e.time > t - window), { time: t, shape, tone }] }
    if (capturing) lastCapture = [...lastCapture.slice(-11), { time: t, shape, tone }]
  }

  const observe = consoleMotion(() => true, dt => {
    t += dt
    injected = injected.filter(e => e.until! > t)
    history = [...history.slice(1), rssi]
    if (open && !wasOpen) log('BST', 'square', 'red')
    wasOpen = open
    if (open && target && t >= nextPacket) {
      nextPacket = t + .6 + 1.2 * noise(frame)
      if (target.mode === mode) { decoded = (decoded + 1) % 1000; log('PKT', 'tick', 'green') }
      else log('ERR', 'cross', 'red')
    }
  })

  function hit(i: number) {
    if (i === 0) {
      capturing = !capturing
      if (capturing) { captureStart = t; lastCapture = [] }
      baseline = rssi
      log('SYN', 'diamond', capturing ? 'blue' : 'pink')
    } else if (i === 1) {
      if (target && target.mode === mode && open) { decoded++; log('PKT', 'tick', 'green') }
      else log('ERR', 'cross', 'red')
    } else if (i === 2) {
      injected = [...injected.slice(-2), {
        id: 'X' + (injected.length + 7), f: tuned + (center - bins / 2) * binMHz, mode: mode as Mode, width: 1,
        power: 92, period: 1, on: 1, phase: 0, bearing: Math.round(noise(t) * 360), range: 18, until: t + 4
      }]
      log('BST', 'plus', 'pink')
    } else {
      for (const e of lastCapture.slice(-4)) log(e.shape === 'tick' ? 'PKT' : 'BST', e.shape, 'blue')
      log('SYN', 'square', 'blue')
    }
  }

  function tune(text: string) {
    const f = Number(text)
    if (!(f >= 430 && f <= 438)) return false
    coarse = Math.round((f - 430) / .08)
    fine = Math.max(0, Math.min(100, Math.round(50 + (f - 430 - coarse * .08) / .002)))
    return true
  }

  function run() {
    const text = command.trim().toUpperCase()
    if (!text) return
    const bw = text.match(/^BW\s*(\d+)$/)
    let ok = !lock && tune(text)
    if (bw) {
      const span = Math.max(1, Math.min(30, Math.round(Number(bw[1]) / (binMHz * 1000))))
      const start = Math.max(0, Math.min(bins - span, Math.round(center - span / 2)))
      passband = [start, start + span]
      ok = true
    } else if (modes.some(m => m.id === text)) { mode = text; ok = true }
    else if (text === 'LOCK' || text === 'UNLOCK') { lock = text === 'LOCK'; ok = true }
    reply = (ok ? 'OK ' : 'ERR ') + text
    command = ''
  }

  function setLock(next: boolean) {
    lock = next
    baseline = rssi
    log('SYN', 'diamond', next ? 'pink' : 'blue')
  }
</script>

<section class="console" id="console-intercept" aria-labelledby="intercept-title"
  tabindex="-1" {@attach observe} {@attach consoleKeys(keys.map(k => k.key), hit)}>
  <div class="masthead">
    <h2 id="intercept-title"><span>01</span> RF SPECTRUM / SIGNAL INTERCEPT</h2>
    <Header title="SDR INTERCEPT" om={{ keys: { keys }, status: `RX 01  /  ${tuned.toFixed(3)} MHZ  /  ${mode}`,
      readouts: { simulation: 15, motion: clock.fps } }} />
  </div>

  <div class="deck">
    <Panel style="grid-area:spectrum" title="SPECTRUM">
      <div class="bars"><Sparkline samples={spectrum} min={0} max={100} plot="bars" om={false} /></div>
      <RangeSelector label="PASSBAND" max={bins} minSpan={1} bind:value={passband}
        om={{ endpoints: true, span: true, distribution: { samples: spectrum, min: 0, max: 100, plot: 'filled', om: false } }} />
      <div class="cx-row">
        <FrequencyTag frequency={tuned.toFixed(3)} state="live" />
        {#if target}<FrequencyTag frequency={target.f.toFixed(3)} state="selected" />{/if}
        {#each memories as memory (memory)}
          <button class="memory" aria-label={'Tune ' + memory} disabled={lock} onclick={() => tune(memory)}>
            <FrequencyTag frequency={memory} state="idle" />
          </button>
        {/each}
      </div>
      <Sparkline samples={history} min={0} max={100} plot="stepped" om={{ latest: true, extrema: true }} />
      <Meter value={rssi} fill="segmented" om={{ peak: Math.max(...history), threshold: squelch, scale: false }} aria-label="RSSI meter" />
      <div class="cx-row">
        <Delta baseline={baseline} current={rssi} om={{ current: true }} />
        <Counter current={decoded % 64} total={64} />
        <Live state={live} />
        <Time format="elapsed" value={capturing ? t - captureStart : 0} om={{ label: 'CAPT' }} />
      </div>
    </Panel>

    <Panel style="grid-area:scope" title="BEARING">
      <div class="cx-row cx-top">
        <div class="scope"><Scope {blips} sweep="scanning" angle={(t * 72) % 360} om={{ tags: true, rangeGrid: true }} /></div>
        <div class="cx-col tags">
          <DataTag title="RSSI" value={rssi} state={open ? 'selected' : 'idle'} />
          <DataTag title="SNR" value={snr + ' DB'} />
          <DataTag title="DRIFT" value={(drift > 0 ? '+' : '') + drift + ' K'} state={Math.abs(drift) > 20 ? 'selected' : 'idle'} />
          <DataTag title="BER" value={ber} state={lock ? 'pinned' : 'idle'} />
          <Chip label="TGT" value={target?.id ?? '--'} treatment={target ? 'inverse' : 'plain'} />
          <Chip label="BW" value={width + 'K'} />
        </div>
      </div>
    </Panel>

    <Panel style="grid-area:frontend" title="RF CHAIN">
      <div class="cx-row cx-top chain">
        <div class="cx-strip"><Fader label="GAIN" orientation="vertical" bind:value={gain} om={{ label: true, value: true }} /></div>
        <div class="cx-strip"><Fader label="SQL" orientation="vertical" bind:value={squelch} om={{ label: true, value: true, peak: rssi }} /></div>
        <div class="cx-strip"><Fader label="IF" orientation="vertical" bind:value={intermediate} om={{ label: true, value: true }} /></div>
        <div class="cx-strip"><Fader label="RF" orientation="vertical" bind:value={radio} om={{ label: true, value: true }} /></div>
        <Meter value={rssi} orientation="vertical" fill="segmented" om={{ peak: Math.max(...history), threshold: squelch, scale: false }} aria-label="Signal strength" />
      </div>
    </Panel>

    <Panel style="grid-area:tuning" title="TUNE">
      <div class="cx-row cx-top">
        <Encoder label="COARSE" bind:value={coarse} disabled={lock} om={{ label: true, value: { format: () => tuned.toFixed(2) } }} />
        <Encoder label="FINE" bind:value={fine} disabled={lock} om={{ label: true, value: true, delta: { baseline: 50 } }} />
      </div>
      <Selector label="MODE" options={modes} columns={5} bind:value={mode} />
      <Chip label="TGT" value={target?.mode ?? '--'} treatment={target && target.mode === mode ? 'inverse' : 'plain'} />
    </Panel>

    <Panel style="grid-area:switches" title="PATH">
      <div class="cx-col">
        <Switch label="AGC" bind:checked={agc} om={{ label: true, state: true }} />
        <Switch label="NOTCH" bind:checked={notch} om={{ label: true, state: true }} />
        <Switch label="SQL" bind:checked={gate} om={{ label: true, state: true }} />
        <Switch label="LOCK" bind:checked={lock} oncommit={setLock} om={{ label: true, state: true }} />
      </div>
      <Status treatment="accent" items={[
        { label: 'SQL', value: open ? 'OPEN' : 'SHUT' },
        { label: 'RATE', value: '2.4M' }, { label: 'DEPTH', value: '12B' }
      ]} />
    </Panel>

    <Panel style="grid-area:pads" title="ACTIONS">
      <div class="cx-pads">
        {#each pads as pad, i (pad)}
          <TriggerPad action={pad} onhit={() => hit(i)} om={{ binding: { input: 'key', keys: [keys[i].key], face: keys[i].face } }} />
        {/each}
      </div>
      <div class="cx-row">
        <StateLamp state={open ? 'on' : 'off'} om={{ word: true }} />
        <StateLamp state={lock ? 'selected' : capturing ? 'pending' : 'off'} om={{ word: true }} />
      </div>
    </Panel>

    <Panel style="grid-area:log" title="BURST">
      <EventLanes {tracks} window={[t - window, t]} om={{ labels: true, playhead: { at: t - .1, om: { now: false } } }} />
    </Panel>

    <Panel style="grid-area:command" title="CMD">
      <div class="cx-row">
        <TextInput label="FREQ / FILTER" placeholder="433.920  BW 200  PSK" bind:value={command} maxlength={20}
          onkeydown={e => { if (e.key === 'Enter' && !e.isComposing) run() }}
          om={{ mode: lock ? 'LOCKED' : 'TUNE', target: 'RX 01' }} />
        <Label text={reply} tone={reply.startsWith('ERR') ? 'red' : 'green'} />
      </div>
      <Sparkline samples={spectrum.slice(passband[0], passband[1] + 1)} min={0} max={100} plot="filled" om={false} />
    </Panel>
  </div>
</section>

<style>
  .bars { zoom: 2.2; }
  .scope { zoom: 1.1; }
  .tags { width: max-content; }
  .chain { gap: 8px; }
  @media (max-width: 479px) { .bars { zoom: 1.2; } .scope { zoom: 1; } }
  @media (min-width: 1200px) {
    .deck {
      grid-template-columns: minmax(0, 1.15fr) max-content 220px max-content 148px;
      grid-template-rows: auto auto;
      grid-template-areas:
        "spectrum scope tuning frontend switches"
        "log pads command command command";
    }
  }
  .memory { all: unset; cursor: pointer; }
  .memory:focus-visible { outline: 1px solid var(--tt-blue); }
  .memory:disabled { cursor: default; opacity: .5; }
</style>
