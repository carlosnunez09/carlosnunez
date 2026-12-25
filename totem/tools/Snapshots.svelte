<script>
    // A client draws the world a little in the past so late snapshots still arrive in time.
    // This runs that idea for real: every snapshot gets its own delay and its own chance of being lost.
    import { untrack } from 'svelte';
    import { Encoder, EventLanes, Fader, Grid, Label, Meter, Selector, Sparkline, StateLamp, Switch, TriggerPad } from '@totemui/svelte';
    import { prefersReducedMotion } from 'svelte/motion';
    import Box from '../lib/Box.svelte';
    import Readings from '../lib/Readings.svelte';
    import { onScreen } from '../lib/clock.svelte.js';

    const WINDOW = 1.6;   // seconds of history on the lanes
    const STEP = 0.005;   // simulation step, so stalls are timed to 5 ms rather than to a drawn frame
    const range = { min: -64, max: 64 };
    const rates = [10, 20, 30, 60].map(hz => ({ id: String(hz), label: String(hz) }));

    let latency = $state(60);
    let jitter = $state(30);
    let loss = $state(4);
    let buffer = $state(120);
    let rate = $state('20');
    let running = $state(!prefersReducedMotion.current);

    let time = $state(0);
    let packets = $state.raw([]);      // { sent, due, lost }
    let truth = $state.raw({ x: 0, y: 0 });
    let drawn = $state.raw({ x: 0, y: 0 });
    let trail = $state.raw([]);
    let stalled = $state(false);
    let margins = $state.raw([]);      // how early (+) or late (-) each arrival was, in ms
    let stalls = $state.raw([]);       // { from, to }
    let nextSend = 0;
    let spikeUntil = 0;

    // The server's player: a slow figure that never repeats exactly.
    const where = t => ({ x: 46 * Math.sin(t * 1.1), y: 40 * Math.sin(t * 1.63 + 0.6) });
    const whole = p => ({ x: Math.round(p.x), y: Math.round(p.y) });

    function send(t) {
        const late = t < spikeUntil ? 250 : 0;
        const wobble = jitter * (Math.random() + Math.random() + Math.random()) / 1.5;   // 0 to 2x, centred on the setting
        return { sent: t, due: t + (latency + late + wobble) / 1000, lost: Math.random() * 100 < loss };
    }

    function advance(dt) {
        let t = time;
        const end = time + Math.min(dt, 0.25);
        let list = [...packets];
        let wait = stalled;
        let last = stalls;
        const fresh = [];
        while (t < end - 1e-9) {
            t += STEP;
            while (nextSend <= t) { list.push(send(nextSend)); nextSend += 1 / rate; }
            const view = t - buffer / 1000;
            for (const p of list) {
                if (p.lost || p.seen || p.due > t) continue;
                p.seen = true;
                fresh.push((p.sent + buffer / 1000 - p.due) * 1000);
            }
            const ahead = list.some(p => p.seen && p.sent >= view);
            if (!ahead && t > 0.6) {
                if (!wait) last = [...last, { from: t, to: t }];
                else last = [...last.slice(0, -1), { ...last.at(-1), to: t }];
                wait = true;
            } else wait = false;
        }
        const view = t - buffer / 1000;
        const arrived = list.filter(p => p.seen);
        const before = arrived.findLast(p => p.sent <= view);
        const after = arrived.find(p => p.sent > view);
        if (before && after) {
            const a = where(before.sent), b = where(after.sent), f = (view - before.sent) / (after.sent - before.sent);
            drawn = whole({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
        } else if (before) drawn = whole(where(before.sent));
        truth = whole(where(t));
        trail = [...trail.slice(-22), drawn];
        packets = list.filter(p => p.sent > t - WINDOW - 0.6);
        stalls = last.filter(s => s.to > t - 10);
        if (fresh.length) margins = [...margins, ...fresh].slice(-240);
        stalled = wait;
        time = t;
    }

    const observe = onScreen(() => running, advance);

    function clear() {
        margins = []; stalls = []; packets = []; trail = [];
        nextSend = time;
        stalled = false; // the next stall starts its own entry
    }
    // Old arrivals say nothing about new settings.
    $effect(() => { latency; jitter; loss; rate; untrack(() => { margins = []; }); });

    const view = $derived([time - WINDOW, time]);
    const lanes = $derived.by(() => {
        const on = packets.filter(p => p.sent >= view[0]);
        return [
            { id: 'sent', label: 'TX', events: on.map(p => ({ time: p.sent, shape: 'tick', tone: 'muted' })) },
            { id: 'got', label: 'RX', events: packets.filter(p => p.seen && p.due >= view[0] && p.due <= time).map(p => ({
                time: p.due, shape: 'square', tone: p.due - p.sent > buffer / 1000 ? 'pink' : 'green',
            })) },
            { id: 'lost', label: 'ERR', events: on.filter(p => p.lost).map(p => ({ time: p.sent, shape: 'cross', tone: 'red' })) },
        ];
    });
    const stallTime = $derived(stalls.reduce((sum, s) => sum + s.to - s.from, 0));
    const stallShare = $derived(time > 1 ? Math.min(100, stallTime / Math.min(10, time) * 100) : 0);
    // One interval to have a snapshot to move towards, plus the slowest of the recent arrivals.
    const advice = $derived.by(() => {
        if (margins.length < 30) return null;
        const trips = margins.map(m => buffer - m).sort((a, b) => a - b);
        const gap = 1000 / rate;
        return Math.ceil((trips[Math.floor(trips.length * 0.99)] + gap * (loss > 0 ? 2 : 1)) / 10) * 10;
    });
    const recent = $derived(margins.slice(-60).map(m => Math.max(-150, Math.min(250, m))));
    const ms = value => `${Math.round(value)} MS`;
</script>

<div class="tool" {@attach observe}>
    <Box title="NETWORK" area="net">
        <div class="knobs">
            <Encoder label="LATENCY" bind:value={latency} max={300} step={5} sensitivity={2} om={{ label: true, value: { om: { unit: 'MS' } } }} />
            <Encoder label="JITTER" bind:value={jitter} max={150} step={5} sensitivity={3} om={{ label: true, value: { om: { unit: 'MS' } } }} />
            <Encoder label="LOSS" bind:value={loss} max={40} step={1} om={{ label: true, value: { om: { unit: '%' } } }} />
        </div>
        <div class="row">
            <div class="field"><Label text="SNAPSHOTS / S" /><Selector label="Snapshots per second" options={rates} columns={4} bind:value={rate} /></div>
            <TriggerPad action="SPIKE" onhit={() => { spikeUntil = time + 0.4; }} title="Delay the next 0.4 s of snapshots by 250 ms" />
        </div>
    </Box>

    <Box title="CLIENT VIEW" note={running ? '' : 'PAUSED'} area="view">
        <div class="view">
            <div>
                <Grid display="grid" point={drawn} previous={truth} {trail} xRange={range} yRange={range}
                    om={{ point: true, previous: true, trail: true, divisions: true }} />
            </div>
            <div class="legend">
                <span><i class="there"></i>SERVER</span>
                <span><i class="here"></i>YOU SEE</span>
                <div class="lamp"><StateLamp state={stalled ? 'pending' : 'on'} om={false} />{stalled ? 'STALLED' : 'SMOOTH'}</div>
                <Switch label="RUN" bind:checked={running} om={{ label: true }} />
            </div>
        </div>
    </Box>

    <Box title="SNAPSHOTS" note="LAST {WINDOW} S" area="lanes">
        <EventLanes tracks={lanes} window={view} om={{ labels: true, playhead: { at: time - buffer / 1000, treatment: 'solid', om: { now: false } } }} />
        <p class="muted key">The line is the moment the client is drawing. <em>Pink</em> arrived too late to use.</p>
    </Box>

    <Box title="BUFFER" area="buffer">
        <Fader label="DRAW THIS FAR BEHIND" bind:value={buffer} max={400} step={10} om={{ label: true, value: { om: { unit: 'MS' } }, scale: true }} />
        <div class="advice">
            {#if advice === null}<span class="muted">{running ? 'MEASURING ARRIVALS' : 'SWITCH RUN ON TO MEASURE'}</span>
            {:else if advice > 400}<span>NEEDS ABOUT {advice} MS</span>
            {:else}<span>SUGGESTED {advice} MS</span><button class="plain" onclick={() => { buffer = advice; clear(); }}>USE IT</button>{/if}
        </div>
    </Box>

    <Box title="RESULT" note="LAST 10 S" area="result">
        <div class="result">
            <div>
                <p class={['big', { bad: stallShare >= 1 }]}>{stallShare.toFixed(1)}<small>% STALLED</small></p>
                <Meter value={Math.min(20, stallShare)} max={20} om={{ scale: false, threshold: 1 }} aria-label="Share of time stalled" />
            </div>
            <div>
                <Sparkline samples={recent} plot="stepped" min={-150} max={250} om={{ latest: false }} aria-label="Spare time of recent arrivals" />
                <p class="muted">SPARE TIME PER ARRIVAL</p>
            </div>
            <div class="readings"><Readings items={[
                ['STALLS', String(stalls.length)],
                ['YOU LAG BY', ms(buffer)],
                ['ROUND TRIP', `ABOUT ${ms(latency * 2 + jitter)}`],
            ]} /></div>
        </div>
    </Box>
</div>

<style>
    .tool { display: grid; gap: 8px; grid-template: "view" "lanes" "net" "buffer" "result" / minmax(0, 1fr); }
    @container (min-width: 500px) {
        .tool { grid-template: "net view" "buffer lanes" "result result" / minmax(0, 1fr) minmax(0, 1fr); }
    }
    @container (min-width: 900px) { .tool { grid-template: "net view lanes" "buffer result result" / 1fr 1fr 1.2fr; } }
    .knobs { display: flex; flex-wrap: wrap; gap: 12px 20px; }
    .row { display: flex; flex-wrap: wrap; align-items: end; gap: 16px 20px; margin-top: 16px; }
    .field { display: grid; justify-items: start; gap: 6px; }
    .view { display: flex; flex-wrap: wrap; gap: 16px; }
    .legend { display: grid; align-content: start; justify-items: start; gap: 8px; }
    .legend span, .lamp { display: flex; align-items: center; gap: 8px; }
    .legend i { width: 6px; height: 6px; background: var(--tt-paper); }
    .legend .there { background: none; border: 1px solid var(--tt-pink); }
    .advice { display: flex; align-items: center; gap: 10px; min-height: 24px; margin-top: 14px; }
    .muted { color: var(--tt-muted); }
    .key { margin-top: 10px; }
    .key em { color: var(--tt-pink); font-style: normal; }
    .result { display: flex; flex-wrap: wrap; align-items: end; gap: 16px 32px; }
    .result > div { display: grid; gap: 8px; }
    .big { font-size: 33px; line-height: 33px; letter-spacing: 0; }
    .big small { margin-inline-start: 6px; color: var(--tt-muted); font-size: 11px; letter-spacing: 1px; }
    .result .readings { min-width: 180px; }
    .bad { color: var(--tt-red); }
    .plain { appearance: none; padding: 4px 6px; border: 1px solid var(--tt-line); background: none; color: var(--tt-paper); font: inherit; letter-spacing: inherit; cursor: pointer; }
    .plain:hover { border-color: var(--tt-paper); }
    .plain:focus-visible { outline: 1px solid var(--tt-blue); outline-offset: 2px; }
</style>
