<script lang="ts">
  import { IdeaWheel, WheelSlot, type IdeaWheelOM, type WheelItem } from '@totemui/svelte'
  import { directions } from './data.js'

  let { items = directions, slot = $bindable(3), showSlots = true, om = { caption: false }, label = 'Idea direction' }: {
    items?: readonly WheelItem[]
    label?: string
    slot?: number
    showSlots?: boolean
    om?: IdeaWheelOM
  } = $props()

  // Slot centers in the 254 × 192 instrument. Labels may change width when pinned.
  const centers = [[126.75, 13.5], [201.75, 30], [217.25, 96], [201.75, 159],
    [126.75, 177], [51.75, 159], [36.25, 96], [52.75, 30]]

  let angle = $state<number>()
  const active = $derived(angle === undefined ? slot - 1 : Math.round(angle / 45) % 8)

  function aim(event: PointerEvent) {
    if (!event.isPrimary) return
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
    const dx = event.clientX - box.left - box.width / 2
    // The catalog's square dial may have a caption underneath.
    const dy = event.clientY - box.top - (showSlots ? box.height : box.width) / 2
    const scale = box.width / (showSlots ? 254 : 112)
    angle = Math.hypot(dx, dy) < 6 * scale ? undefined : (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360
  }

  function start(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return
    const wheel = event.currentTarget as HTMLElement
    wheel.setPointerCapture(event.pointerId)
    aim(event)
  }

  function finish(event: PointerEvent) {
    if (!(event.currentTarget as HTMLElement).hasPointerCapture(event.pointerId)) return
    aim(event)
    slot = active + 1
    angle = undefined
  }

  function step(event: KeyboardEvent) {
    switch (event.key) {
      case 'ArrowRight': case 'ArrowUp': slot = slot % 8 + 1; break
      case 'ArrowLeft': case 'ArrowDown': slot = (slot + 6) % 8 + 1; break
      case 'Home': slot = 1; break
      case 'End': slot = 8; break
      default: return
    }
    angle = undefined
    event.preventDefault()
  }
</script>

<div class="compass" class:compact={!showSlots}
  role="slider" tabindex="0" aria-label={label} aria-valuemin="1" aria-valuemax="8"
  aria-valuenow={slot} aria-valuetext={items[slot - 1].label}
  onpointerdown={start} onpointermove={aim} onpointerup={finish}
  onpointerleave={() => angle = undefined} onpointercancel={() => angle = undefined}
  onkeydown={step}>
  <IdeaWheel {items} selection={items[active].id} {angle} {om} />
  {#if showSlots}
    {#each items as item, i (item.id)}
      <div class="slot" style:left="{centers[i][0]}px" style:top="{centers[i][1]}px">
        <WheelSlot label={item.label} state={active === i ? 'selected' : 'idle'} om={{pinned:item.pinned}} />
      </div>
    {/each}
  {/if}
</div>

<style>
  .compass {
    position: relative;
    display: grid;
    place-content: center;
    width: 254px;
    height: 192px;
    cursor: crosshair;
    touch-action: none;
    user-select: none;
  }
  .compass.compact { width: max-content; height: auto; }
  .compass:focus-visible { outline: 1px solid var(--tt-blue); }
  .compass :global(img) { pointer-events: none; }
  .slot { position: absolute; display: grid; width: 0; height: 0; place-content: center; }
</style>
