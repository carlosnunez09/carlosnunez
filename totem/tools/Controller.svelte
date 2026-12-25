<script>
    // Reads the browser's Gamepad API, plus the last key pressed. Nothing leaves the page.
    import { Binding, Grid, Label, Meter, StateLamp, Stepper, Value, XYPad } from '@totemui/svelte';
    import Box from '../lib/Box.svelte';
    import Readings from '../lib/Readings.svelte';
    import { onScreen } from '../lib/clock.svelte.js';

    const range = { min: -100, max: 100 };
    // The "standard" mapping, in the order the browser reports buttons.
    const names = ['A', 'B', 'X', 'Y', 'L1', 'R1', 'L2', 'R2', 'SELECT', 'START', 'L3', 'R3', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'HOME'];
    const faces = ['blue', 'red', 'pink', 'green'];

    let pad = $state.raw(null);
    let zone = $state(10);
    let left = $state.raw({ x: 0, y: 0 });
    let right = $state.raw({ x: 0, y: 0 });
    let trails = $state.raw([[], []]);
    let rate = $state(0);
    let key = $state.raw(null);
    let onView = $state(false);

    let seen = 0;
    let stamps = [];

    // Sample every drawn frame so short taps and the update rate are not missed, and publish 15 times a second.
    $effect(() => {
        if (!onView) return;
        let frame;
        const poll = () => {
            const active = navigator.getGamepads?.().find(Boolean);
            if (active && active.timestamp !== seen) { seen = active.timestamp; stamps.push(performance.now()); }
            frame = requestAnimationFrame(poll);
        };
        poll();
        return () => cancelAnimationFrame(frame);
    });

    const stick = (axes, i) => ({ x: Math.round((axes[i] ?? 0) * 100), y: Math.round(-(axes[i + 1] ?? 0) * 100) });

    const observe = onScreen(() => true, () => {
        const active = navigator.getGamepads?.().find(Boolean);
        if (!active) { if (pad) { pad = null; stamps = []; rate = 0; } return; }
        const horizon = performance.now() - 1000;
        stamps = stamps.filter(t => t > horizon);
        rate = stamps.length;
        pad = {
            name: active.id.replace(/\s*\(.*\)\s*/, '').trim() || 'CONTROLLER',
            standard: active.mapping === 'standard',
            buttons: active.buttons.map(b => ({ on: b.pressed, value: b.value })),
        };
        left = stick(active.axes, 0);
        right = stick(active.axes, 2);
        trails = [[...trails[0].slice(-14), left], [...trails[1].slice(-14), right]];
    }, { essential: true });

    const seeing = node => {
        const observer = new IntersectionObserver(([entry]) => { onView = entry.isIntersecting; });
        observer.observe(node);
        return () => observer.disconnect();
    };

    function onkeydown(event) {
        if (!onView || event.repeat) return;
        key = { key: event.key === ' ' ? 'SPACE' : event.key.length === 1 ? event.key.toUpperCase() : event.key, code: event.code, old: event.keyCode };
    }

    const reach = p => Math.min(100, Math.round(Math.hypot(p.x, p.y)));
    const live = p => reach(p) > zone;
    const trigger = i => Math.round((pad?.buttons[i]?.value ?? 0) * 100);
    const name = i => pad?.standard === false ? `BUTTON ${i}` : names[i] ?? `BUTTON ${i}`;
</script>

<svelte:window {onkeydown} />

<div class="tool" {@attach observe} {@attach seeing}>
    <Box title="CONTROLLER" note={pad ? `${rate} UPDATES/S` : 'NOT CONNECTED'} area="pad">
        {#if pad}
            <div class="lamp"><StateLamp state="on" om={false} />{pad.name.slice(0, 40).toUpperCase()}</div>
        {:else}
            <div class="lamp"><StateLamp state="pending" om={false} />PLUG ONE IN AND PRESS ANY BUTTON</div>
            <p class="muted">Until then, drag the sticks below with your mouse or finger.</p>
        {/if}
        <div class="sticks">
            {#each [['LEFT STICK', left, 0], ['RIGHT STICK', right, 1]] as [title, point, i] (title)}
                <div class="stick">
                    <div class="head"><Label text={title} /><StateLamp state={live(point) ? 'on' : 'off'} om={false} /></div>
                    {#if pad}
                        <Grid display="grid" xRange={range} yRange={range} {point} trail={trails[i]} om={{ point: true, trail: true }} />
                    {:else if i === 0}
                        <XYPad label={title} xRange={range} yRange={range} bind:value={left} oncommit={() => { left = { x: 0, y: 0 }; }} />
                    {:else}
                        <XYPad label={title} xRange={range} yRange={range} bind:value={right} oncommit={() => { right = { x: 0, y: 0 }; }} />
                    {/if}
                    <p>{live(point) ? `${reach(point)}%` : 'AT REST'} <span class="muted">X {point.x} Y {point.y}</span></p>
                </div>
            {/each}
        </div>
        <Stepper label="DEAD ZONE %" bind:value={zone} min={0} max={50} step={5} om={{ label: true }} />
    </Box>

    <Box title="BUTTONS" area="buttons">
        <ul class="buttons">
            {#each { length: Math.max(17, pad?.buttons.length ?? 0) } as _, i (i)}
                <li class={{ on: pad?.buttons[i]?.on }}>
                    {#if i < 4 && pad?.standard !== false}<Binding input="gamepad" keys={[]} face={faces[i]} />{:else}<StateLamp state={pad?.buttons[i]?.on ? 'on' : 'off'} om={false} />{/if}
                    <span>{name(i)}</span>
                </li>
            {/each}
        </ul>
        <div class="triggers">
            {#each [['L2', 6], ['R2', 7]] as [title, i] (title)}
                <div><Label text={title} /><Meter value={trigger(i)} fill="segmented" om={{ scale: false }} aria-label="{title} pressure" /><Value treatment="plain" value={trigger(i)} om={{ unit: '%' }} /></div>
            {/each}
        </div>
    </Box>

    <Box title="LAST KEY" note="FOR GAME CODE" area="key">
        {#if key}
            <p class="big">{key.key.toUpperCase()}</p>
            <Readings items={[['EVENT.CODE', key.code || 'NONE'], ['EVENT.KEY', key.key], ['KEYCODE', String(key.old)]]} />
        {:else}
            <p class="muted">Press any key to see the values your game would read.</p>
        {/if}
    </Box>
</div>

<style>
    .tool { display: grid; gap: 8px; grid-template: "pad" "buttons" "key" / minmax(0, 1fr); }
    @container (min-width: 620px) { .tool { grid-template: "pad buttons" 1fr "pad key" auto / minmax(0, 1fr) minmax(0, 1fr); } }
    .lamp { display: flex; align-items: center; gap: 8px; }
    .lamp + p { margin-top: 6px; }
    .muted { color: var(--tt-muted); }
    .sticks { display: flex; flex-wrap: wrap; gap: 16px 24px; margin-block: 16px; }
    .stick { display: grid; gap: 6px; }
    .head { display: flex; align-items: center; justify-content: space-between; }
    .buttons { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 2px 8px; list-style: none; }
    .buttons li { display: flex; align-items: center; gap: 8px; min-height: 22px; color: var(--tt-muted); white-space: nowrap; }
    .buttons li.on { color: var(--tt-paper); }
    .buttons li:not(.on) > :global([data-totem="Binding"]) { opacity: .45; }
    .triggers { display: grid; gap: 6px; margin-top: 14px; }
    .triggers > div { display: flex; align-items: center; gap: 10px; }
    .big { margin-bottom: 12px; font-size: 33px; line-height: 33px; letter-spacing: 0; overflow-wrap: anywhere; }
</style>
