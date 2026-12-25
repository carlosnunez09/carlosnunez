<script>
    // How much traffic does an authoritative game server send? The defaults are NodeStrike's real wire format:
    // a 16-byte header plus 12 bytes per player, split into datagrams of at most 1,200 bytes, 20 times a second.
    import { Fader, Label, Meter, Selector, Sparkline, StateLamp, Stepper } from '@totemui/svelte';
    import Box from '../lib/Box.svelte';
    import Readings from '../lib/Readings.svelte';

    let { data = '/data/nodestrike/ladder.json' } = $props();

    const DATAGRAM = 1200;
    const IP_UDP = 28;
    const MOST = 300;
    const rates = [10, 20, 30, 60, 128].map(hz => ({ id: String(hz), label: String(hz) }));

    let players = $state(100);
    let rate = $state('20');
    let bytes = $state(12);
    let header = $state(16);
    let seen = $state(100);

    function plan(n) {
        const visible = Math.max(1, Math.round(n * seen / 100));
        const snapshot = header + bytes * visible;
        const datagrams = Math.ceil(snapshot / DATAGRAM);
        const wire = snapshot + IP_UDP * datagrams;
        return { visible, snapshot, datagrams, client: wire * rate * 8 / 1e3, server: wire * rate * n * 8 / 1e6, packets: datagrams * n * rate };
    }

    const now = $derived(plan(players));
    const curve = $derived(Array.from({ length: 61 }, (_, i) => plan(Math.max(1, i * 5)).server));
    const full = $derived(now.snapshot / DATAGRAM);
    const paper = $derived(rate === '20' && bytes === 12 && header === 16 && seen === 100);

    const number = (value, digits = 0) => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    const short = value => number(value, value < 10 ? 2 : value < 100 ? 1 : 0);

    // Means of the paper's eight ladder runs. Rows are 1, 10, 11 ... 299 clients.
    let ladder = $state.raw(null);
    let missing = $state(false);
    $effect(() => {
        fetch(data).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(json => { ladder = json; }, () => { missing = true; });
    });
    const row = $derived(ladder ? ladder.cpp.n.findLastIndex(n => n <= players) : 0);
    const measured = $derived(ladder && ['cpp', 'enet'].map(id => ({
        id, name: id === 'cpp' ? 'C++ UDP' : 'ENET', ping: ladder[id].ping_mean[row], gaps: ladder[id].gaps_mean[row], cpu: ladder[id].scpu_mean[row],
    })));
    const gapCurve = $derived(ladder ? ladder.enet.gaps_mean.filter((_, i) => i % 5 === 0) : []);

    function reset() { players = 100; rate = '20'; bytes = 12; header = 16; seen = 100; }
</script>

<div class="tool">
    <Box title="LOAD" area="load">
        <div class="stack">
            <Fader label="PLAYERS" bind:value={players} min={1} max={MOST} om={{ label: true, value: true }} />
            <div class="field"><Label text="TICK RATE" /><Selector label="Tick rate in hertz" options={rates} columns={5} bind:value={rate} /></div>
            <Fader label="PLAYERS IN VIEW" bind:value={seen} min={5} step={5} max={100} om={{ label: true, value: { om: { unit: '%' } } }} />
            <div class="pair">
                <Stepper label="BYTES EACH" bind:value={bytes} min={4} max={64} step={4} om={{ label: true }} />
                <Stepper label="HEADER" bind:value={header} min={0} max={64} step={4} om={{ label: true }} />
            </div>
            <button class="plain" onclick={reset} disabled={paper && players === 100}>RESET TO NODESTRIKE</button>
        </div>
    </Box>

    <Box title="SERVER SENDS" note="{number(now.packets)} PKT/S" area="out">
        <p class="big">{short(now.server)}<small>MBIT/S</small></p>
        <Sparkline samples={curve} plot="filled" min={0} max={Math.max(...curve)} om={{ latest: false }}
            aria-label="Server traffic from 1 to 300 players" />
        <div class="axis" style:--at="{players / MOST * 100}%"><i></i><span>1</span><span>PLAYERS</span><span>300</span></div>
        <Readings items={[
            ['EACH CLIENT', `${short(now.client)} KBIT/S`],
            ['PER HOUR', `${short(now.server * 3600 / 8 / 1000)} GB`],
            ['TICK BUDGET', `${short(1000 / rate)} MS`],
        ]} />
    </Box>

    <Box title="ONE SNAPSHOT" area="snap">
        <p class="big">{number(now.snapshot)}<small>BYTES</small></p>
        <p class="muted">{header} + {bytes} × {now.visible}</p>
        <Meter value={Math.min(100, (full % 1 || 1) * 100)} fill="segmented" om={{ scale: false }} aria-label="How full the last datagram is" />
        <p class="muted full">LAST DATAGRAM {Math.round((full % 1 || 1) * 100)}% FULL</p>
        <div class="lamp">
            <StateLamp state={now.datagrams > 1 ? 'pending' : 'on'} om={{ word: false }} />
            <span>{now.datagrams === 1 ? 'FITS IN 1 DATAGRAM' : `SPLIT INTO ${now.datagrams} DATAGRAMS`}</span>
        </div>
        <p class="muted">{now.datagrams === 1 ? 'Lose one and the client waits a tick.' : 'Lose any one and the snapshot has a hole.'}</p>
    </Box>

    <Box title="MEASURED" note="NODESTRIKE, 20 HZ" area="real">
        {#if measured}
            <div class="measured">
            <table class={{ stale: !paper }}>
                <thead><tr><th scope="col">{ladder.cpp.n[row]} CLIENTS</th><th scope="col">PING</th><th scope="col">GAPS/10S</th><th scope="col">CPU</th></tr></thead>
                <tbody>
                    {#each measured as server (server.id)}
                        <tr><th scope="row">{server.name}</th><td>{number(server.ping, 1)} MS</td><td class={{ bad: server.gaps >= 5 }}>{number(server.gaps, server.gaps < 10 ? 1 : 0)}</td><td>{number(server.cpu, 1)}%</td></tr>
                    {/each}
                </tbody>
            </table>
            <div class="gaps" style:--tt-pink="var(--tt-enet)">
                <Sparkline samples={gapCurve} plot="bars" min={0} max={150} om={{ latest: false }} aria-label="ENet snapshot gaps from 1 to 299 clients" />
                <p class="muted">ENET GAPS AS CLIENTS JOIN.<br />C++ STAYS NEAR ZERO.</p>
            </div>
            </div>
            {#if !paper}<p class="muted">Your settings differ from the paper's, so these numbers are for its setup, not yours.</p>{/if}
        {:else}
            <p class="muted">{missing ? 'The measurements did not load. The planner still works.' : 'LOADING'}</p>
        {/if}
    </Box>
</div>

<style>
    .tool { display: grid; gap: 8px; grid-template: "load" "out" "snap" "real" / minmax(0, 1fr); }
    @container (min-width: 460px) { .tool { grid-template: "load out" "snap snap" "real real" / minmax(0, 1fr) minmax(0, 1fr); } }
    @container (min-width: 640px) { .tool { grid-template: "load out snap" auto "load real real" 1fr / 222px minmax(0, 1fr) minmax(0, 1fr); } }
    .stack { display: grid; justify-items: start; gap: 16px; }
    .field { display: grid; justify-items: start; gap: 6px; }
    .pair { display: flex; flex-wrap: wrap; gap: 12px 16px; }
    .big { font-size: 33px; line-height: 33px; letter-spacing: 0; }
    .big small { margin-inline-start: 6px; color: var(--tt-muted); font-size: 11px; letter-spacing: 1px; }
    .big + :global(*) { margin-top: 12px; }
    .muted { color: var(--tt-muted); }
    .muted + :global(*) { margin-top: 10px; }
    .full { margin-top: 5px; }
    .axis { position: relative; display: flex; justify-content: space-between; width: 165px; margin: 4px 0 14px; padding-top: 6px; color: var(--tt-muted); }
    .axis::before { content: ""; position: absolute; inset: 2px 0 auto; height: 1px; background: var(--tt-line); }
    .axis i { position: absolute; top: 0; left: var(--at); width: 5px; height: 5px; margin-left: -2px; background: var(--tt-paper); }
    .lamp { display: flex; align-items: center; gap: 8px; margin: 14px 0 6px; }
    table { width: 100%; max-width: 420px; border-collapse: collapse; }
    th, td { padding: 3px 12px 3px 0; font-weight: 400; text-align: start; white-space: nowrap; }
    thead th { color: var(--tt-muted); border-bottom: 1px solid var(--tt-line); }
    .bad { color: var(--tt-red); }
    .stale { opacity: .55; }
    .measured { display: flex; flex-wrap: wrap; align-items: end; gap: 12px 32px; }
    .measured table { flex: 1 1 300px; }
    .gaps { display: grid; gap: 6px; }
    .measured + p { margin-top: 10px; }
    .plain { appearance: none; padding: 4px 6px; border: 1px solid var(--tt-line); background: none; color: var(--tt-paper); font: inherit; letter-spacing: inherit; cursor: pointer; }
    .plain:hover:enabled { border-color: var(--tt-paper); }
    .plain:focus-visible { outline: 1px solid var(--tt-blue); outline-offset: 2px; }
    .plain:disabled { color: var(--tt-muted); cursor: default; }
</style>
