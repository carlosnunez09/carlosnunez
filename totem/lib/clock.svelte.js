import { createClock } from '@totemui/svelte';
import { prefersReducedMotion } from 'svelte/motion';

// One 15 fps clock for the whole page. The stepped motion is part of the look.
export const clock = createClock(15);

/** Attach to an element: `tick(seconds)` runs only while it is on screen, `running()` is true and motion is allowed. */
export function onScreen(running, tick, { essential = false } = {}) {
    let visible = $state(false);
    $effect(() => {
        if (!visible || !running() || (prefersReducedMotion.current && !essential)) return;
        return clock.subscribe('motion', ms => tick(ms / 1000));
    });
    return node => {
        const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
        observer.observe(node);
        return () => { observer.disconnect(); visible = false; };
    };
}
