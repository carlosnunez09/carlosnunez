<script lang="ts">
  import { createSweep } from '../motion.svelte.js'
  import { Scope, DataTag } from '@totemui/svelte'
  import { targets } from './data.js'
  import first from './9335ded034b6fd89.svg'
  import second from './00d298d64a015ec7.svg'
  import third from './cd4b36e514e321d9.svg'
  import fourth from './8fb6250fbfc864c4.svg'
  import fifth from './1a13ceba7c33f8ff.svg'

  let { scanning = true, angle, labels = true }: {
    scanning?: boolean; angle?: number; labels?: boolean
  } = $props()

  const dial = createSweep(() => scanning && angle === undefined)

  // Original leaders are drawn on the 2× instrument board.
  const leaders = [
    {src:first,x:104,y:41.5}, {src:second,x:203,y:109.5}, {src:third,x:117,y:177.5},
    {src:fourth,x:239,y:241.5}, {src:fifth,x:165,y:276.5}
  ]
</script>

<div class="tracking" use:dial.observe>
  <Scope blips={targets} sweep={scanning ? 'scanning' : 'still'} angle={angle ?? dial.angle} />
  {#if labels}
    <div class="leaders" aria-hidden="true">
      {#each leaders as leader}
        <img src={leader.src} alt="" style:left="{leader.x}px" style:top="{leader.y}px" />
      {/each}
    </div>
    <div class="tags">
      {#each targets as target, i (target.id)}
        <DataTag title={'IDEA ' + target.id} value={target.value} state={i === 1 ? 'selected' : i === 4 ? 'pinned' : 'idle'}
          om={{leader:false}} />
      {/each}
    </div>
  {/if}
</div>

<style>
  .tracking { position: relative; box-sizing: border-box; width: 296px; height: 192px; padding: 32px 0 0 18px; }
  .leaders { position: absolute; inset: 0; zoom: .5; pointer-events: none; }
  .leaders::after { content:''; position: absolute; inset: 32px auto auto 413px; width: 2px; height: 320px; background: var(--tt-muted); }
  img { position: absolute; }
  .tags { position: absolute; left: 215px; top: 15px; display: grid; grid-auto-rows: 34px; justify-items: start; align-items: start; }
</style>
