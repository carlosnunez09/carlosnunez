<script>
    // Free-space path loss: 20 log10(metres) + 20 log10(MHz) - 27.55 dB. Walls are typical losses, so treat the
    // result as a good first guess and measure the real room.
    import { Encoder, Fader, Label, Meter, Selector, Sparkline, StateLamp, Stepper } from '@totemui/svelte';
    import Box from '../lib/Box.svelte';
    import Readings from '../lib/Readings.svelte';

    const bands = [{ id: '2437', label: '2.4 GHZ' }, { id: '5500', label: '5 GHZ' }, { id: '6135', label: '6 GHZ' }];
    const walls = [
        { id: 'drywall', name: 'DRYWALL', loss: { 2437: 3, 5500: 4, 6135: 5 } },
        { id: 'brick', name: 'BRICK', loss: { 2437: 8, 5500: 12, 6135: 14 } },
        { id: 'concrete', name: 'CONCRETE', loss: { 2437: 14, 5500: 22, 6135: 25 } },
    ];
    const NOISE = -94;   // 20 MHz of thermal noise plus a 7 dB receiver
    const grades = [
        { at: -55, name: 'EXCELLENT', use: 'Full speed.', lamp: 'on' },
        { at: -67, name: 'GOOD', use: 'Fine for games, calls and video.', lamp: 'on' },
        { at: -75, name: 'WEAK', use: 'Browsing works. Expect ping spikes in games.', lamp: 'pending' },
        { at: -85, name: 'POOR', use: 'It connects, slowly, and drops out.', lamp: 'pending' },
        { at: -Infinity, name: 'NO LINK', use: 'Too quiet to connect.', lamp: 'off' },
    ];

    let power = $state(20);
    let send = $state(3);
    let receive = $state(2);
    let reach = $state(36);      // position on a log scale: 0 is 1 m, 100 is 1 km
    let band = $state('5500');
    let count = $state({ drywall: 1, brick: 0, concrete: 0 });

    const metres = $derived(10 ** (reach * 3 / 100));
    const blocked = $derived(walls.reduce((sum, wall) => sum + wall.loss[band] * count[wall.id], 0));
    const path = d => 20 * Math.log10(d) + 20 * Math.log10(Number(band)) - 27.55;
    const at = d => power + send + receive - path(d) - blocked;
    const signal = $derived(at(metres));
    const grade = $derived(grades.find(g => signal >= g.at));
    const curve = $derived(Array.from({ length: 51 }, (_, i) => at(10 ** (i * 2 * 3 / 100))));
    const range = $derived(target => 10 ** ((power + send + receive - blocked - target + 27.55 - 20 * Math.log10(Number(band))) / 20));

    const distance = d => d < 1 ? 'UNDER 1 M' : d < 10 ? `${d.toFixed(1)} M` : d < 1000 ? `${Math.round(d)} M` : `${(d / 1000).toFixed(1)} KM`;
    const watts = $derived(10 ** (power / 10));
</script>

<div class="tool">
    <Box title="RADIO" area="radio">
        <div class="stack">
            <div class="field"><Label text="BAND" /><Selector label="Band" options={bands} columns={3} bind:value={band} /></div>
            <div class="knobs">
                <Encoder label="POWER" bind:value={power} max={30} sensitivity={6} om={{ label: true, value: { om: { unit: 'DBM' } } }} />
                <Encoder label="SEND ANT" bind:value={send} max={24} sensitivity={6} om={{ label: true, value: { om: { unit: 'DBI' } } }} />
                <Encoder label="RECV ANT" bind:value={receive} max={24} sensitivity={6} om={{ label: true, value: { om: { unit: 'DBI' } } }} />
            </div>
            <p class="muted">{power} DBM IS {watts < 10 ? watts.toFixed(1) : Math.round(watts)} MW</p>
        </div>
    </Box>

    <Box title="IN THE WAY" note="-{blocked} DB" area="walls">
        <div class="stack">
            {#each walls as wall (wall.id)}
                <div class="wall">
                    <Stepper label={wall.name} bind:value={count[wall.id]} min={0} max={6} om={{ label: true }} />
                    <span class="muted">{wall.loss[band]} DB EACH</span>
                </div>
            {/each}
        </div>
    </Box>

    <Box title="SIGNAL" note={distance(metres)} area="signal">
        <div class="signal">
            <div class="stack">
                <p class="big">{Math.round(signal)}<small>DBM</small></p>
                <Meter value={Math.max(-100, Math.min(-20, signal))} min={-100} max={-20} fill="segmented" om={{ scale: false, threshold: -67 }} aria-label="Signal strength" />
                <div class="lamp"><StateLamp state={grade.lamp} om={false} />{grade.name}</div>
                <p class="muted use">{grade.use}</p>
            </div>
            <div class="stack">
                <Fader label="DISTANCE" bind:value={reach} om={{ label: true }} aria-valuetext={distance(metres)} />
                <Sparkline samples={curve} plot="filled" min={-100} max={0} om={{ latest: false }} aria-label="Signal from 1 metre to 1 kilometre" />
                <p class="ends muted"><span>1 M</span><span>1 KM</span></p>
            </div>
            <div class="readings"><Readings items={[
                ['GOOD UP TO', distance(range(-67))],
                ['DROPS AT', distance(range(-85))],
                ['OVER NOISE', `${Math.round(signal - NOISE)} DB`],
                ['PATH LOSS', `${Math.round(path(metres))} DB`],
            ]} /></div>
        </div>
    </Box>
</div>

<style>
    .tool { display: grid; gap: 8px; grid-template: "signal" "radio" "walls" / minmax(0, 1fr); }
    @container (min-width: 460px) { .tool { grid-template: "radio walls" "signal signal" / minmax(0, 1fr) minmax(0, 1fr); } }
    @container (min-width: 900px) { .tool { grid-template: "radio walls signal" / 1fr .8fr 1.9fr; } }
    .readings { min-width: 180px; }
    .stack { display: grid; justify-items: start; align-content: start; gap: 12px; }
    .field { display: grid; justify-items: start; gap: 6px; }
    .knobs { display: flex; flex-wrap: wrap; gap: 12px 20px; }
    .wall { display: flex; flex-wrap: wrap; align-items: end; gap: 6px 16px; }
    .signal { display: flex; flex-wrap: wrap; gap: 20px 40px; }
    .lamp { display: flex; align-items: center; gap: 8px; }
    .muted { color: var(--tt-muted); }
    .use { max-width: 26ch; }
    .ends { display: flex; justify-content: space-between; width: 165px; margin-top: -8px; }
    .big { font-size: 33px; line-height: 33px; letter-spacing: 0; }
    .big small { margin-inline-start: 6px; color: var(--tt-muted); font-size: 11px; letter-spacing: 1px; }
</style>
