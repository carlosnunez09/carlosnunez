<script>
    // A 16-step drum machine. Sound is made with Web Audio as it plays; the pattern is kept in this browser.
    import { onDestroy, untrack } from 'svelte';
    import { Encoder, Fader, Label, Meter, Sparkline, Stepper, Transport, TriggerPad } from '@totemui/svelte';
    import Box from '../lib/Box.svelte';
    import { onScreen } from '../lib/clock.svelte.js';
    import { createDrums, voices } from '../lib/drums.js';

    const STEPS = 16;
    const AHEAD = 0.12;
    const keys = ['Z', 'X', 'C', 'V'];
    const faces = ['red', 'pink', 'blue', 'green'];
    const starter = ['1000001010000010', '0000100000001001', '1011101110111011', '1001001000101000'];
    const store = 'tt-pattern';

    const parse = rows => rows.map(row => [...row].map(c => c === '1'));
    function saved() {
        try {
            const rows = JSON.parse(localStorage.getItem(store));
            if (Array.isArray(rows) && rows.length === voices.length && rows.every(r => /^[01]{16}$/.test(r))) return rows;
        } catch { /* nothing saved */ }
        return starter;
    }

    let pattern = $state(parse(saved()));
    let levels = $state([90, 75, 60, 70]);
    let bpm = $state(118);
    let swing = $state(0);
    let cutoff = $state(100);
    let resonance = $state(10);
    let playback = $state('stopped');
    let step = $state(-1);
    let sound = $state.raw({ wave: [], peak: 0 });
    let hold = $state(0);

    const drums = createDrums();
    let next = 0;        // step to schedule next
    let nextAt = 0;      // and when, in audio time
    let queue = [];      // steps scheduled but not heard yet
    let timer;

    const length = $derived(15 / bpm);

    $effect(() => { levels.forEach((level, v) => drums.level(v, level)); });
    $effect(() => { drums.cutoff(cutoff); drums.resonance(resonance); });
    $effect(() => {
        const rows = pattern.map(row => row.map(on => on ? '1' : '0').join(''));
        try { localStorage.setItem(store, JSON.stringify(rows)); } catch { /* private mode */ }
    });

    function schedule() {
        while (nextAt < drums.now + AHEAD) {
            const at = nextAt + (next % 2 ? length * swing / 100 : 0);
            pattern.forEach((row, v) => { if (row[next]) drums.hit(v, at, next); });
            queue.push({ step: next, at });
            next = (next + 1) % STEPS;
            nextAt += length;
        }
    }

    async function start() {
        await drums.resume();
        untrack(() => { levels.forEach((level, v) => drums.level(v, level)); drums.cutoff(cutoff); drums.resonance(resonance); });
        nextAt = drums.now + 0.06;
        playback = 'playing';
        clearInterval(timer);
        timer = setInterval(schedule, 25);
        schedule();
    }
    function halt(state) {
        clearInterval(timer);
        const heard = Math.max(0, step);
        queue = [];
        playback = state;
        if (state === 'stopped') { next = 0; step = -1; } else next = (heard + 1) % STEPS;
    }
    function command(action) {
        if (action === 'play') start();
        else if (action === 'pause') halt('paused');
        else if (action === 'stop') halt('stopped');
        else { next = (Math.max(0, step) + (action === 'forward' ? 4 : 12)) % STEPS; queue = []; if (playback !== 'playing') step = next; }
    }

    const observe = onScreen(() => true, () => {
        while (queue.length && queue[0].at <= drums.now) step = queue.shift().step;
        if (playback === 'playing' || sound.peak > 0.001) {
            sound = drums.read();
            hold = Math.max(sound.peak, hold - 0.03);
        }
    }, { essential: true });

    async function hit(v) {
        await drums.resume();
        drums.level(v, levels[v]);
        drums.hit(v, undefined, Math.max(0, step));
        sound = { wave: [], peak: 0.01 };
    }
    function shortcut(event) {
        if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
        const v = keys.indexOf(event.key.toUpperCase());
        if (v < 0) return;
        event.preventDefault();
        hit(v);
    }
    function shuffle() {
        const odds = [s => s % 4 === 0 ? .8 : .15, s => s % 8 === 4 ? .95 : .08, s => s % 2 ? .4 : .85, s => s % 4 === 0 ? .6 : .3];
        pattern = odds.map(odd => Array.from({ length: STEPS }, (_, s) => Math.random() < odd(s)));
    }

    // Browsers slow timers in hidden tabs, which would garble the beat.
    function onvisibilitychange() { if (document.hidden && playback === 'playing') halt('paused'); }
    onDestroy(() => { clearInterval(timer); drums.close(); });
</script>

<svelte:document {onvisibilitychange} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="tool" {@attach observe} onkeydown={shortcut}>
    <Box title="PATTERN" note={step < 0 ? '16 STEPS' : `STEP ${String(step + 1).padStart(2, '0')}`} area="steps">
        <div class="cells">
            {#each voices as voice, v (voice)}
                <div class="lane" role="group" aria-label={voice}>
                    <span class="voice">{voice}</span>
                    {#each pattern[v] as on, s (s)}
                        <button class={{ on, now: s === step, beat: s % 4 === 0 }} aria-pressed={on} aria-label="{voice} step {s + 1}" onclick={() => { pattern[v][s] = !on; }}></button>
                    {/each}
                </div>
            {/each}
        </div>
        <div class="actions">
            <Transport label="Pattern" {playback} position={Math.max(0, step) * length} duration={STEPS * length} oncommand={command} />
            <button class="plain" onclick={shuffle}>SHUFFLE</button>
            <button class="plain" onclick={() => { pattern = parse(starter); }}>RESET</button>
            <button class="plain" onclick={() => { pattern = parse(voices.map(() => '0'.repeat(STEPS))); }}>CLEAR</button>
        </div>
    </Box>

    <Box title="PADS" note="KEYS Z X C V" area="pads">
        <div class="pads">
            {#each voices as voice, v (voice)}
                <TriggerPad action={voice} onhit={() => hit(v)} om={{ binding: { input: 'key', keys: [keys[v]], face: faces[v] } }} />
            {/each}
        </div>
    </Box>

    <Box title="MIX" area="mix">
        <div class="mix">
            {#each voices as voice, v (voice)}
                <Fader label={voice} aria-label="{voice} volume" bind:value={levels[v]} om={{ label: true, value: true }} />
            {/each}
        </div>
    </Box>

    <Box title="TEMPO AND TONE" area="tempo">
        <div class="tempo">
            <Stepper label="BPM" bind:value={bpm} min={60} max={200} step={2} om={{ label: true }} />
            <Stepper label="SWING %" bind:value={swing} min={0} max={60} step={5} om={{ label: true }} />
            <Encoder label="FILTER" bind:value={cutoff} om={{ label: true, value: true }} />
            <Encoder label="RESONANCE" bind:value={resonance} om={{ label: true, value: true }} />
        </div>
    </Box>

    <Box title="OUTPUT" area="out">
        <div class="stack">
            <div class="level"><Label text="WAVE" /><Sparkline samples={sound.wave.length ? sound.wave : [0, 0]} min={-1} max={1} om={{ latest: false }} aria-label="Output waveform" /></div>
            <div class="level"><Label text="LEVEL" /><Meter value={sound.peak * 100} fill="segmented" om={{ scale: false, peak: hold * 100 }} aria-label="Output level" /></div>
        </div>
    </Box>
</div>

<style>
    .tool { display: grid; gap: 8px; grid-template: "steps" "pads" "tempo" "mix" "out" / minmax(0, 1fr); }
    @container (min-width: 440px) { .tool { grid-template: "steps steps" "pads pads" "tempo tempo" "mix out" / minmax(0, 1fr) minmax(0, 1fr); } }
    @container (min-width: 640px) { .tool { grid-template: "steps steps steps" "pads mix out" auto "tempo mix out" 1fr / minmax(0, 1fr) 208px 208px; } }
    .cells { display: grid; gap: 3px; }
    .lane { display: grid; grid-template-columns: 44px repeat(16, minmax(0, 1fr)); gap: 3px; align-items: center; }
    .voice { color: var(--tt-muted); }
    .lane button { height: 28px; min-width: 0; padding: 0; border: 1px solid var(--tt-line); border-radius: 0; background: none; cursor: pointer; }
    .lane .beat { border-color: var(--tt-muted); }
    .lane button:hover { border-color: var(--tt-paper); }
    .lane .on { border-color: var(--tt-paper); background: var(--tt-paper); }
    .lane .now { border-color: var(--tt-pink); }
    .lane .on.now { background: var(--tt-pink); }
    .lane button:focus-visible { outline: 1px solid var(--tt-blue); outline-offset: 1px; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 14px; }
    .actions > :global([data-totem]) { margin-inline-end: 8px; }
    .pads { display: flex; flex-wrap: wrap; gap: 8px 14px; }
    .mix, .stack { display: grid; justify-items: start; gap: 14px; }
    .tempo { display: flex; flex-wrap: wrap; gap: 14px 28px; }
    .level { display: grid; justify-items: start; gap: 8px; }
    .plain { appearance: none; padding: 4px 6px; border: 1px solid var(--tt-line); background: none; color: var(--tt-paper); font: inherit; letter-spacing: inherit; cursor: pointer; }
    .plain:hover { border-color: var(--tt-paper); }
    .plain:focus-visible { outline: 1px solid var(--tt-blue); outline-offset: 2px; }
    @container (max-width: 439px) { .lane { grid-template-columns: 44px repeat(8, minmax(0, 1fr)); } .voice { grid-row: span 2; } }
</style>
