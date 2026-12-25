<script lang="ts">
  import { Counter, Meter } from '@totemui/svelte'
  let { used, total, warning = 0.85 }: { used: number; total: number; warning?: number } = $props()
</script>

<div class="budget">
  <Counter current={used} {total} om={{ remaining: true }} />
  {#if total > 0}
    <Meter aria-label="Budget used" value={100 * used / total} om={{ threshold: 100 * warning }} />
  {/if}
</div>

<style>
  .budget { display: grid; justify-items: start; gap: 6px; }
</style>
