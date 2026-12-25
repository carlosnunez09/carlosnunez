import { createClock } from '@totemui/svelte'
import { prefersReducedMotion } from 'svelte/motion'

export const clock = createClock()

/** Subscribe while the plot is visible and motion is enabled. */
export function visibleMotion(playing: () => boolean, tick: (ms: number) => void) {
  let visible = $state(false)
  $effect(() => {
    if (!visible || !playing() || prefersReducedMotion.current) return
    return clock.subscribe('motion', tick)
  })
  return (node: HTMLElement) => {
    const observer = new IntersectionObserver(([entry]) => visible = entry.isIntersecting)
    observer.observe(node)
    return { destroy() { observer.disconnect(); visible = false } }
  }
}

export function createSweep(scanning: () => boolean) {
  let angle = $state(0)
  const observe = visibleMotion(scanning, ms => angle = (angle + ms * 0.06) % 360)
  return {
    get angle() { return scanning() ? angle : 45 },
    observe
  }
}
