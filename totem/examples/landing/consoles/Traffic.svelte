<script lang="ts">
  import {
    Binding, Blip, Callout, ChatOutput, Counter, DataTag, Delta, FaceKeys, Header, Label, Marker,
    Meter, MovementTrail, OptionRow, Panel, Scale, Selector, Status, TriggerPad, Value, WheelSlot,
    XYPad, type BlipKind, type Face, type FaceKeysReading, type Point, type WheelItem
  } from '@totemui/svelte'
  import Direction from '../../instrument/Direction.svelte'
  import { clock } from '../../motion.svelte.js'
  import { MediaQuery } from 'svelte/reactivity'
  import { consoleKeys, consoleMotion } from './motion.svelte.js'

  type Target = {
    id: string; x: number; y: number; hdg: number; spd: number; alt: number; clearedAlt: number
    clearedHdg: number; squawk: string; kind: BlipKind; hold: boolean; handed: boolean; trail: Point[]
  }
  type Message = { text: string; highlight?: Face }

  const classes = [
    { id: 'ALL', label: 'ALL' }, { id: 'diamond', label: 'HVY' }, { id: 'plus', label: 'MED' },
    { id: 'dot', label: 'LGT' }, { id: 'tick', label: 'VFR' }
  ]
  const clearances: WheelItem[] = ['CLB', 'DES', 'LFT', 'RGT', 'HOLD', 'DCT', 'HDOF', 'SPD']
    .map(id => ({ id, label: id }))
  const keys: FaceKeysReading['keys'] = [
    { key: 'A', action: 'NEXT', face: 'blue' }, { key: 'S', action: 'PREV', face: 'green' },
    { key: 'D', action: 'ISSUE', face: 'red' }, { key: 'F', action: 'HDOF', face: 'pink' }
  ]
  const seed: [string, number, number, number, number, number, string, BlipKind][] = [
    ['TX41', -40, 30, 110, 260, 340, '4211', 'diamond'], ['KR07', 34, 44, 215, 230, 280, '3306', 'plus'],
    ['VL22', -12, -38, 20, 180, 120, '7012', 'dot'], ['MN63', 50, -20, 290, 250, 310, '5520', 'diamond'],
    ['PQ18', -54, -10, 75, 150, 60, '1200', 'tick'], ['ZB90', 6, 12, 160, 210, 240, '6644', 'plus']
  ]
  const wide = new MediaQuery('min-width: 1200px')
  const narrow = new MediaQuery('max-width: 359px')
  const exit: Point = { x: 64, y: 40 }

  let targets = $state<Target[]>(seed.map(([id, x, y, hdg, spd, alt, squawk, kind]) => ({
    id, x, y, hdg, spd, alt, clearedAlt: alt, clearedHdg: hdg, squawk, kind, hold: false, handed: false,
    trail: [{ x, y }]
  })))
  let selected = $state(0)
  let cursor = $state<Point>({ x: 30, y: -12 })
  let transponder = $state(true)
  let vector = $state(false)
  let corridor = $state(true)
  let alerts = $state(true)
  let filter = $state('ALL')
  let slot = $state(1)
  let issued = $state(0)
  let sample = 0
  let messages = $state<Message[]>([
    { text: 'TX41 CONTACT SECTOR 12 FL340', highlight: 'blue' },
    { text: 'ZB90 MAINTAIN FL240', highlight: 'green' }
  ])

  const span = $derived(wide.current ? 384 : 256)
  const current = $derived(targets[selected])
  const clearance = $derived(clearances[slot - 1])
  const conflicts = $derived.by(() => {
    const pairs: [Target, Target][] = []
    for (let i = 0; i < targets.length; i++) for (let j = i + 1; j < targets.length; j++) {
      const a = targets[i], b = targets[j]
      if (Math.hypot(a.x - b.x, a.y - b.y) < 16 && Math.abs(a.alt - b.alt) < 40) pairs.push([a, b])
    }
    return pairs
  })
  const vectors = $derived(targets.map(t => {
    const from = px(t), a = t.hdg * Math.PI / 180
    return { id: t.id, x1: from.left, y1: from.top, x2: from.left + Math.sin(a) * t.spd / 12,
      y2: from.top - Math.cos(a) * t.spd / 12, chosen: t === current, dim: dimmed(t) }
  }))
  const inSector = $derived(targets.filter(t => !t.handed).length)

  const px = (p: Point) => ({ left: (p.x + 64) * span / 128, top: (64 - p.y) * span / 128 })
  const bearing = (from: Point, to: Point) => (Math.atan2(to.x - from.x, to.y - from.y) * 180 / Math.PI + 360) % 360
  const three = (n: number) => String(Math.round(n) % 360).padStart(3, '0')
  const dimmed = (t: Target) => t.handed || (filter !== 'ALL' && t.kind !== filter)

  function say(text: string, highlight?: Face) {
    messages = [...messages.slice(-5), { text, highlight }]
  }

  const observe = consoleMotion(() => true, dt => {
    sample += dt
    const record = sample >= .5
    if (record) sample = 0
    targets = targets.map((t, i) => {
      const want = vector && i === selected ? bearing(t, cursor) : t.clearedHdg
      const turn = ((want - t.hdg + 540) % 360) - 180
      const hdg = t.hold ? (t.hdg + 9 * dt) % 360 : (t.hdg + Math.max(-6 * dt, Math.min(6 * dt, turn)) + 360) % 360
      const alt = t.alt + Math.max(-2 * dt, Math.min(2 * dt, t.clearedAlt - t.alt))
      const a = hdg * Math.PI / 180
      let x = t.x + Math.sin(a) * t.spd * dt / 90
      let y = t.y + Math.cos(a) * t.spd * dt / 90
      let trail = t.trail
      if (Math.abs(x) > 64 || Math.abs(y) > 64) {
        x = Math.abs(x) > 64 ? -Math.sign(x) * 63 : x
        y = Math.abs(y) > 64 ? -Math.sign(y) * 63 : y
        trail = []
      }
      if (record || !trail.length) trail = [...trail.slice(-13), { x: Math.round(x), y: Math.round(y) }]
      return { ...t, x, y, hdg, alt, clearedHdg: vector && i === selected ? want : t.clearedHdg, trail }
    })
  })

  function issue() {
    const t = targets[selected]
    const next = { ...t, hold: false }
    switch (clearance.id) {
      case 'CLB': next.clearedAlt = Math.min(400, t.clearedAlt + 40); break
      case 'DES': next.clearedAlt = Math.max(20, t.clearedAlt - 40); break
      case 'LFT': next.clearedHdg = (t.clearedHdg + 330) % 360; break
      case 'RGT': next.clearedHdg = (t.clearedHdg + 30) % 360; break
      case 'HOLD': next.hold = true; break
      case 'DCT': next.clearedHdg = bearing(t, exit); break
      case 'HDOF': next.handed = true; break
      case 'SPD': next.spd = Math.max(140, t.spd - 20); break
    }
    targets[selected] = next
    issued++
    const detail = clearance.id === 'CLB' || clearance.id === 'DES' ? ' FL' + next.clearedAlt
      : clearance.id === 'LFT' || clearance.id === 'RGT' ? ' HDG ' + three(next.clearedHdg)
      : clearance.id === 'SPD' ? ' ' + next.spd + ' KT' : clearance.id === 'HDOF' ? ' SECTOR 13' : ''
    say(`${t.id} ${clearance.id}${detail}`, clearance.id === 'HDOF' ? 'pink' : 'green')
  }

  function hotkey(i: number) {
    if (i === 0) selected = (selected + 1) % targets.length
    else if (i === 1) selected = (selected + targets.length - 1) % targets.length
    else if (i === 2) issue()
    else { slot = 7; issue() }
  }
</script>

<section class="console" id="console-traffic" aria-labelledby="traffic-title"
  tabindex="-1" {@attach observe} {@attach consoleKeys(keys.map(k => k.key), hotkey)}>
  <div class="masthead">
    <h2 id="traffic-title"><span>02</span> SECTOR TRAFFIC / TELEMETRY</h2>
    <Header title="SECTOR 12" om={{ keys: { keys }, status: `${inSector} TRK  /  ${conflicts.length} CNF  /  ${issued} CLR`,
      readouts: { simulation: 15, motion: clock.fps } }} />
  </div>

  <div class="deck">
    <Panel style="grid-area:radar" title="SECTOR 12">
      <div class="radar" style:width="{span}px" style:height="{span}px">
        <div class="plot" style:zoom={span / 128}>
          <MovementTrail points={current.trail.length > 1 ? current.trail : [current.trail[0], current.trail[0]]}
            om={{ grid: { om: { divisions: true, quadrants: { upperLeft: 'N W', upperRight: 'N E', lowerLeft: 'S W', lowerRight: 'S E' } } }, points: true }} />
        </div>
        <svg class="overlay" viewBox="0 0 {span} {span}" width={span} height={span} shape-rendering="crispEdges" aria-hidden="true">
          {#if corridor}
            <polygon points="0,170 0,150 256,70 256,90" class="corridor" />
          {/if}
          {#each vectors as v (v.id)}
            <line x1={v.x1} y1={v.y1} x2={v.x2} y2={v.y2} class={{ vector: true, chosen: v.chosen, dim: v.dim }} />
          {/each}
          {#each conflicts as [a, b] (a.id + b.id)}
            <line x1={px(a).left} y1={px(a).top} x2={px(b).left} y2={px(b).top} class="conflict" />
          {/each}
          <line x1={px(current).left + 4} y1={px(current).top + 4} x2={px(current).left + 18} y2={px(current).top + 18} class="leader" />
          {#if vector}
            <line x1={px(current).left} y1={px(current).top} x2={px(cursor).left} y2={px(cursor).top} class="lock" />
          {/if}
        </svg>
        {#each targets as t, i (t.id)}
          <button class={{ target: true, dim: dimmed(t) }} style:left="{px(t).left}px" style:top="{px(t).top}px"
            aria-label={'Select ' + t.id} aria-pressed={i === selected} onclick={() => selected = i}>
            <Blip kind={t.kind} tone={t === current ? 'pink' : conflicts.some(p => p.includes(t)) ? 'red' : undefined} />
          </button>
          {#if transponder && !dimmed(t) && t !== current}
            <div class="tag" style:left="{Math.min(px(t).left + 6, span - 52)}px" style:top="{px(t).top - 17}px">
              <DataTag title={t.id} value={'FL' + Math.round(t.alt)} state={conflicts.some(p => p.includes(t)) ? 'selected' : 'idle'} />
            </div>
          {/if}
        {/each}
        <div class="cursor" style:left="{px(cursor).left}px" style:top="{px(cursor).top}px"><Marker shape="plus" tone="blue" /></div>
        <div class="callout" style:left="{Math.min(px(current).left + 18, span - 70)}px" style:top="{Math.min(px(current).top + 18, span - 40)}px">
          <Callout accent="signal" lines={[current.id + ' ' + current.squawk, 'FL' + Math.round(current.alt) + ' ' + three(current.hdg), current.spd + 'KT ' + (current.hold ? 'HOLD' : current.handed ? 'HDOF' : 'S12')]}
            om={{ third: true }} />
        </div>
        {#if alerts}
          {#each conflicts.slice(0, 1) as [a, b] (a.id + b.id)}
            <div class="alert" style:left="{Math.max(2, Math.min(px(a).left - 30, span - 66))}px" style:top="{Math.max(2, px(a).top - 40)}px">
              <Callout accent="secondary" lines={['CONFLICT', a.id + ' ' + b.id]} />
            </div>
          {/each}
        {/if}
      </div>
      <div class="cx-row">
        <Scale min={0} max={128} ticks={[0, 64, 128]} format={n => n + (n === 128 ? 'NM' : '')} om={{ labels: true }} />
        <Value value={String(targets.length)} om={{ prefix: 'TRK' }} />
        <Value value={String(cursor.x)} om={{ prefix: 'X' }} />
        <Value value={String(cursor.y)} om={{ prefix: 'Y' }} />
        <Label text={vector ? 'LOCK' : 'FREE'} tone={vector ? 'blue' : 'muted'} />
      </div>
    </Panel>

    <Panel style="grid-area:telemetry" title="TELEMETRY / {current.id}">
      <div class="cx-row cx-top">
        <div class="cx-col">
          <DataTag title="ALT" value={'FL' + Math.round(current.alt)} state="selected" />
          <DataTag title="HDG" value={three(current.hdg)} />
          <DataTag title="SPD" value={current.spd + ' KT'} />
          <DataTag title="SQUAWK" value={current.squawk} state={current.squawk === '1200' ? 'pinned' : 'idle'} />
          <DataTag title="SECTOR" value={current.handed ? '13' : '12'} />
          <Delta baseline={current.clearedAlt} current={Math.round(current.alt)} om={{ current: true }} />
          <Counter current={inSector} total={8} />
        </div>
        <div class="cx-row cx-top altitude">
          <Scale orientation="vertical" min={0} max={400} ticks={[0, 100, 200, 300, 400]} om={{ labels: true }} />
          <Meter value={current.alt} max={400} orientation="vertical" om={{ threshold: current.clearedAlt, scale: false }} aria-label="Altitude" />
        </div>
      </div>
    </Panel>

    <Panel style="grid-area:cursor" title="CURSOR">
      <div class="pad">
        <XYPad label="Sector cursor" bind:value={cursor} xLabel="E" yLabel="N"
          om={{ axisLabels: true, coordinates: true }} />
      </div>
      <Value value={three(bearing(current, cursor))} treatment="accent" om={{ prefix: 'BRG', unit: 'DEG' }} />
      <Status treatment="accent" items={[
        { label: 'TFC', value: inSector }, { label: 'CONF', value: conflicts.length },
        { label: 'HDOF', value: targets.length - inSector }, { label: 'CLR', value: clearance.id }
      ]} />
    </Panel>

    <Panel style="grid-area:filters" title="FILTER">
      <div class="cx-col">
        <OptionRow name="XPDR" bind:selected={transponder} om={{ metadata: { label: 'TAG', value: transponder ? 'ON' : 'OFF' } }} />
        <OptionRow name="VECTOR" bind:selected={vector} om={{ metadata: { label: 'LCK', value: vector ? current.id : '--' } }} />
        <OptionRow name="CORRIDOR" bind:selected={corridor} om={{ metadata: { label: 'J41', value: corridor ? 'ON' : 'OFF' } }} />
        <OptionRow name="ALERTS" bind:selected={alerts} om={{ confidence: Math.min(100, conflicts.length * 50) }} />
      </div>
      <Selector label="CLASS" options={classes} columns={narrow.current ? 3 : 5} bind:value={filter}>
        {#snippet option(item, on)}
          {#if item.id === 'ALL'}<Marker shape="outline" tone={on ? 'paper' : 'muted'} />
          {:else}<Marker shape={item.id as 'diamond'} tone={on ? 'pink' : 'muted'} />{/if}
          {item.label}
        {/snippet}
      </Selector>
    </Panel>

    <Panel style="grid-area:clear" title="CLEAR">
      <div class="cx-row cx-top">
        <Direction items={clearances} bind:slot label="Clearance" showSlots={!narrow.current} />
        <div class="cx-col issue">
          <WheelSlot label={clearance.label} state="selected" />
          <TriggerPad action="ISSUE" onhit={issue} om={{ binding: { input: 'key', keys: ['D'], face: 'red' } }} />
          <Label text={current.id} tone="pink" />
        </div>
      </div>
    </Panel>

    <Panel style="grid-area:comms" title="COMMS">
      <div class="cx-col">
        <ChatOutput size="compact" style="--tt-chat-width: {wide.current ? 420 : 280}px" highlight="ink" runs={messages.slice(-4).map((m, i, all) => ({ text: m.text + (i < all.length - 1 ? '  /  ' : ''), highlight: m.highlight }))}
          om={{ header: 'S12 / 128.40', time: issued }} />
        <FaceKeys keys={keys} layout="inline" />
        <div class="cx-row">
          {#each keys as k (k.key)}<Binding input="key" keys={[k.key]} face={k.face} om={{ action: k.action }} />{/each}
        </div>
      </div>
    </Panel>
  </div>
</section>

<style>
  .radar { position: relative; overflow: hidden; }
  .pad { zoom: 1.35; max-width: 100%; }
  .altitude { gap: 2px; }
  .issue { width: max-content; }
  @media (min-width: 1200px) {
    .deck {
      grid-template-columns: 392px 176px 214px minmax(0, 1fr);
      grid-template-rows: auto auto;
      grid-template-areas:
        "radar telemetry cursor filters"
        "radar clear clear comms";
    }
  }
  .overlay { position: absolute; inset: 0; pointer-events: none; }
  .corridor { fill: none; stroke: var(--tt-line); stroke-dasharray: 2 2; }
  .vector { stroke: var(--tt-muted); }
  .vector.chosen { stroke: var(--tt-pink); }
  .vector.dim { stroke: var(--tt-line); }
  .conflict { stroke: var(--tt-red); stroke-dasharray: 1 2; }
  .leader, .lock { stroke: var(--tt-paper); }
  .lock { stroke: var(--tt-blue); stroke-dasharray: 2 2; }
  .target {
    all: unset; position: absolute; display: grid; place-content: center;
    width: 11px; height: 11px; translate: -5px -5px; cursor: pointer;
  }
  .target:focus-visible { outline: 1px solid var(--tt-blue); }
  .target.dim { opacity: .35; }
  .tag, .cursor, .callout, .alert { position: absolute; pointer-events: none; }
  .cursor { translate: -50% -50%; }
</style>
