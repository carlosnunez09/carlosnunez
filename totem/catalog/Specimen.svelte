<script>
    // Draws any component from plain props and keeps its two-way value working.
    import { component } from './entries.js';
    import { onScreen } from '../lib/clock.svelte.js';

    let { name, props, live, text } = $props();

    const View = $derived(component(name));
    let t = $state(0);
    const moving = $derived(live && t > 0 ? live(t, props) : {});
    const shown = $derived({ ...props, ...moving });
    const observe = onScreen(() => !!live, dt => { t += dt; });

    let playback = $state();
    let position = $state();
    const playing = $derived(playback ?? props.playback);
    const at = $derived(position ?? props.position);
    const play = onScreen(() => name === 'Transport' && playing === 'playing', dt => { position = (at + dt) % props.duration; }, { essential: true });
    function command(action) {
        if (action === 'back' || action === 'forward') position = Math.max(0, Math.min(props.duration, at + (action === 'forward' ? 5 : -5)));
        else if (action === 'stop') { playback = 'stopped'; position = 0; } else playback = action === 'play' ? 'playing' : 'paused';
    }

    let value = $state(props.value);
    let checked = $state(props.checked);
    let selected = $state(props.selected);
</script>

<span class="specimen" {@attach observe} {@attach play}>
    {#if name === 'Transport'}
        <View {...props} playback={playing} position={at} oncommand={command} />
    {:else if name === 'Switch'}
        <View {...props} bind:checked />
    {:else if name === 'OptionRow'}
        <View {...props} bind:selected />
    {:else if name === 'Panel'}
        <View {...props}>{text}</View>
    {:else if live}
        <View {...shown} />
    {:else if value !== undefined && ['Fader', 'Encoder', 'XYPad', 'TextInput', 'Selector', 'Stepper', 'Scrubber', 'RangeSelector'].includes(name)}
        <View {...props} bind:value />
    {:else}
        <View {...props} />
    {/if}
</span>

<style>
    .specimen { display: inline-block; max-width: 100%; }
</style>
