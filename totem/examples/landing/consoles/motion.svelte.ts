import { prefersReducedMotion } from 'svelte/motion'
import { clock } from '../../motion.svelte.js'

/** Tick on the shared motion clock while the console is on screen, unless motion is reduced. */
export function consoleMotion(running: () => boolean, tick: (seconds: number) => void) {
  let visible = $state(false)
  $effect(() => {
    if (!visible || !running() || prefersReducedMotion.current) return
    return clock.subscribe('motion', ms => tick(ms / 1000))
  })
  return (node: HTMLElement) => {
    const observer = new IntersectionObserver(([entry]) => visible = entry.isIntersecting)
    observer.observe(node)
    return () => { observer.disconnect(); visible = false }
  }
}

/** Repeatable noise in 0…1 for a bin and frame. */
export function noise(a: number, b = 0) {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return n - Math.floor(n)
}

/** Console shortcuts, live while focus is inside the console, unless the key belongs to a text field or carries modifiers. */
export function consoleKeys(keys: readonly string[], run: (index: number) => void) {
  return (node: HTMLElement) => {
    function down(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.metaKey || event.altKey || event.ctrlKey ||
          event.isComposing || event.target instanceof HTMLInputElement) return
      const index = keys.indexOf(event.key.toUpperCase())
      if (index < 0) return
      event.preventDefault()
      run(index)
    }
    node.addEventListener('keydown', down)
    return () => node.removeEventListener('keydown', down)
  }
}
