<script lang="ts">
  // Site change: same columns as the recipes above it, and no button to TOTEMui's Board page.
  import Fps from '../Fps.svelte'
  import { clock } from '../motion.svelte.js'
  import { Button, Controls, Header, Label, Live, Selector, Stepper, Switch, type Treatment } from '@totemui/svelte'
  import Direction from './Direction.svelte'
  import Tracking from './Tracking.svelte'
  import Scanner from './Scanner.svelte'
  import Channel from './Channel.svelte'
  import { directions, keys } from './data.js'

  const treatments = ['inverse','plain','accent'].map(id => ({id, label:id.toUpperCase()}))
  let treatment = $state<Treatment>('inverse')
  let slot = $state(3)
  let pins = $state(directions.map(item => item.pinned ?? false))
  let scanning = $state(true)
  let labels = $state(true)
  let panel = $state(false)
  const items = $derived(directions.map((item,i) => ({ ...item, pinned:pins[i] })))
  const selected = $derived(items[slot - 1])
</script>

<div id="instrument">
  <section aria-label="Header">
    <div class="heading">
      <h2><Label text="HEADER" tone="green" om={{ rule:true }} /></h2>
    </div>
    <Header title="TOTEMUI" om={{ keys:{keys}, status:'READY    /    RUN 04', readouts:{simulation:15,motion:scanning ? clock.fps : 0} }} />
  </section>
  <section aria-label="Controls">
    <div class="heading">
      <h2><Label text="CONTROLS" tone="green" om={{ rule:true }} /></h2>
      <Button action={panel ? 'INLINE' : 'PANEL'} aria-label="Panel layout" aria-pressed={panel} onclick={() => panel = !panel} />
    </div>
    <Controls palette="GLACIER" variants={panel ? 'PX 4' : 'PX 5'} motion={scanning ? clock.fps + ' FPS' : 'STILL'}
      layout={panel ? 'panel' : 'inline'}>
      {#snippet motionControl()}{#if scanning}<Fps />{:else}STILL{/if}{/snippet}
    </Controls>
  </section>
  <section aria-label="Idea wheel">
    <div class="heading">
      <h2><Label text="IDEA WHEEL" tone="green" om={{ rule:true }} /></h2>
      <Stepper label="Slot" bind:value={slot} min={1} max={8} />
      <Button action={selected.pinned ? 'UNPIN' : 'PIN'} aria-label="Pin slot" aria-pressed={selected.pinned}
        onclick={() => pins[slot - 1] = !selected.pinned} />
    </div>
    <Direction {items} bind:slot />
  </section>
  <section aria-label="Scope">
    <div class="heading">
      <h2><Label text="SCOPE" tone="green" om={{ rule:true }} /></h2>
      <label for="TAGS"><Label text="TAGS" tone="muted" /></label>
      <Switch id="TAGS" label="TAGS" bind:checked={labels} />
      <label for="SWEEP"><Label text="SWEEP" tone="muted" /></label>
      <Switch id="SWEEP" label="SWEEP" bind:checked={scanning} />
    </div>
    <Tracking {scanning} {labels} />
  </section>
  <section aria-label="Scanner">
    <div class="heading">
      <h2><Label text="SCANNER" tone="green" om={{ rule:true }} /></h2>
      <Live state="live" />
    </div>
    <Scanner />
  </section>
  <section aria-label="Status">
    <div class="heading">
      <h2><Label text="STATUS" tone="green" om={{ rule:true }} /></h2>
      <Selector label="Chip treatment" bind:value={treatment} options={treatments} />
    </div>
    <Channel {treatment} />
  </section>
</div>

<style>
  #instrument {
    display: grid;
    grid-template-columns: 430px 296px;
    justify-content: start;
    gap: 60px clamp(40px, 12vw, 160px);
    margin-top: 60px;
  }
  .heading { display: flex; align-items: center; gap: 8px; min-height: 28px; margin-bottom: 8px; }
  h2 { display: flex; margin: 0 auto 0 0; font:inherit; }
  label { display: flex; cursor:pointer; }
  @media (max-width: 775px) {
    #instrument { grid-template-columns: 100%; gap: 36px; margin-top: 36px; }
    .heading { margin-bottom: 6px; }
  }
</style>
