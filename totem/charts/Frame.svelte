<script>
    // The frame every chart shares: title tab, readings on the right, and a canvas `paint` fills when size or theme change.
    import { inks, surface } from './pixels.js';

    let { title, reading, measure, name, height, paint, onpoint, label, theme, gutter = 28, area, foot } = $props();
    let width = $state(0);
    let canvas = $state();
    const tall = $derived(typeof height === 'function' ? height(width) : height);

    $effect(() => {
        theme;
        if (canvas && width > 1) paint(surface(canvas, width, tall), width, tall, inks(canvas));
    });
    function point(event) {
        const box = canvas.getBoundingClientRect();
        onpoint?.((event.clientX - box.left) / box.width * width, (event.clientY - box.top) / box.height * tall, width);
    }
</script>

<section class="plot">
    <h3><span>{title}</span><small>{@render reading?.()}</small></h3>
    <div class="body">
        {#if measure}<p class="measure">{measure}</p>{/if}
        <div class="field" style:padding-inline-start="{gutter}px">
            <div class="area" role="img" aria-label={label} bind:clientWidth={width} style:height="{tall}px">
                <canvas bind:this={canvas} class={{ live: onpoint }} onpointermove={point} onpointerdown={point}></canvas>
                {#if width > 1}{@render area?.(width, tall)}{/if}
            </div>
            {#if name}<p class="name">{name}</p>{/if}
        </div>
        {@render foot?.()}
    </div>
</section>

<style>
    .plot { min-width: 0; border: 1px solid var(--tt-line); padding: 1px; background: var(--tt-ink); }
    h3 { display: flex; align-items: center; justify-content: space-between; gap: 8px; line-height: 11px; letter-spacing: .875px; }
    h3 span { padding: 1px 3px; background: var(--tt-paper); color: var(--tt-ink); white-space: nowrap; }
    small { display: flex; align-items: center; justify-content: flex-end; gap: 6px; padding-inline-end: 4px; font-size: 11px; white-space: nowrap; }
    .body { padding: 8px 12px 8px 8px; }
    .measure, .name { color: var(--tt-muted); }
    .measure { margin-bottom: 8px; }
    .name { margin-top: 19px; } /* clears the tick labels */
    .area { position: relative; }
    canvas { display: block; width: 100%; height: 100%; image-rendering: pixelated; }
    canvas.live { cursor: crosshair; touch-action: pan-y; }
</style>
