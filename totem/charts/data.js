// The measurements behind the paper's figures, converted from the CSV files its LaTeX plots read.
const cache = new Map();
const base = '/data/nodestrike/';
export function load(name) {
    if (!cache.has(name)) {
        const request = fetch(`${base}${name}.json`).then(r => r.ok ? r.json() : Promise.reject(new Error(`${name}: ${r.status}`)));
        request.catch(() => cache.delete(name));
        cache.set(name, request);
    }
    return cache.get(name);
}

export const servers = { cpp: 'C++ SERVER', enet: 'ENET SERVER' };
const both = pick => ['cpp', 'enet'].map(id => ({ id, ...pick(id) }));
const steps = (from, to, by) => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);
const top = series => Math.max(...series.flatMap(s => s.hi)) * 1.1;

// The six measures every test reports. Tick marks are the ones the paper uses.
function six(series, perState, gapTicks, cpuTicks) {
    const plot = (title, measure, unit, digits, metric, y) => {
        const s = series(metric);
        return { title, measure, unit, digits, series: s, min: 0, max: top(s), ...y };
    };
    return [
        plot('LATENCY', 'PING PROXY, MS', 'MS', 1, 'ping', { ticks: [0, 20, 40] }),
        plot('PACKET GAPS', `MISSED SNAPSHOTS PER ${perState}`, '', 0, 'gaps', { ticks: gapTicks }),
        plot('PACKET HANDLING', 'SNAPSHOTS PER CLIENT PER SECOND', '/S', 1, 'recv', { max: 26, ticks: [0, 10, 20], limit: 20 }),
        plot('CLIENTS RESPONDING', '% OF CONNECTED', '%', 0, 'resp', { max: 105, ticks: [0, 50, 100] }),
        plot('SERVER TICK RATE', 'HZ, WARNING BELOW 18', 'HZ', 2, 'tick', { min: 15, max: 21, ticks: [16, 18, 20], limit: 18 }),
        plot('SERVER CPU', '% OF ONE VM', '%', 1, 'scpu', { ticks: cpuTicks }),
    ];
}

const minutes = { label: 'MINUTE', name: 'MINUTES INTO THE HOLD', min: 0, max: 20, ticks: steps(0, 20, 5), per: 6, from: 1, to: 120, start: 120, show: v => v.toFixed(1) };
const clients = { label: 'CLIENTS', name: 'CLIENTS', min: 10, max: 299, ticks: [10, ...steps(50, 250, 50), 299], per: 1, from: 10, to: 299, start: 299, show: String };

const holdSeries = (holds, target) => metric => both(id => {
    const h = holds[`${id}_${target}`];
    return { x: h.min, y: h[`${metric}_med`], lo: h[`${metric}_q1`], hi: h[`${metric}_q3`] };
});

export const figures = {
    async growth() {
        const x = steps(0, 300, 5);
        return {
            head: 'CALCULATED FROM THE PACKET FORMAT', one: 'cpp', cols: 1, ratio: 2.6,
            x: { ...clients, min: 0, max: 300, from: 1, to: 300, start: 300, ticks: steps(0, 300, 50) },
            panels: [{
                title: 'SERVER SENDS', measure: 'MB PER SECOND', unit: 'MB/S', digits: 2, min: 0, max: 24, ticks: [0, 10, 20], fill: true,
                series: [{ id: 'cpp', x, y: x.map(n => 20 * n * (16 + 12 * n) / 1e6), at: n => 20 * n * (16 + 12 * n) / 1e6 }],
                notes: [[100, '2.43'], [200, '9.66'], [300, '21.7']],
            }],
        };
    },
    async ladder() {
        const data = await load('ladder');
        // The 1-client warm-up state is left out, as in the paper.
        const series = metric => both(id => {
            const d = data[id], from = d.n.findIndex(n => n >= 10), cut = name => d[`${metric}_${name}`].slice(from);
            return { x: d.n.slice(from), y: cut('mean'), lo: cut('min'), hi: cut('max') };
        });
        return { head: 'TEST 1, LADDER: MEAN OF 8 RUNS', band: 'LOWEST TO HIGHEST RUN', cols: 2, ratio: 2.7, x: clients, panels: six(series, '10 S STATE', [0, 100, 200, 300, 400], [0, 10, 20, 30]) };
    },
    async clientcpu() {
        const data = await load('ladder');
        const line = (id, metric, name, dash) => ({ id, name, dash, x: data[id].n, y: data[id][`${metric}_mean`] });
        return {
            head: 'TEST 1, LADDER: MEAN OF 8 RUNS', cols: 1, ratio: 2.6, x: { ...clients, min: 0, max: 300, from: 1, ticks: steps(0, 300, 50) },
            panels: [{
                title: 'CPU', measure: '% OF ONE VM', unit: '%', digits: 1, min: 0, max: 100, ticks: steps(0, 100, 20),
                series: [line('cpp', 'ccpu', 'CLIENT VMS'), line('enet', 'ccpu', 'CLIENT VMS'), line('cpp', 'scpu', 'SERVER VM', [2, 2]), line('enet', 'scpu', 'SERVER VM', [2, 2])],
                tags: [[180, 62, 'CLIENT VMS'], [290, 29, 'SERVER VM']],
            }],
        };
    },
    async hold300() {
        const holds = await load('holds');
        return { head: 'TEST 2, HOLD AT 300 CLIENTS: MEDIAN OF 8 RUNS', band: '25TH TO 75TH PERCENTILE', cols: 2, ratio: 2.7, x: minutes, panels: six(holdSeries(holds, 300), '10 S WINDOW', [0, 50, 100, 150], [0, 5, 10, 15, 20]) };
    },
    async holdall() {
        const holds = await load('holds');
        const panels = [180, 260, 270, 300].flatMap(target => {
            const series = holdSeries(holds, target);
            return [
                { title: `GAPS, ${target} CLIENTS`, measure: 'MISSED SNAPSHOTS PER 10 S WINDOW', unit: '', digits: 0, min: 0, max: 160, ticks: [0, 50, 100, 150], series: series('gaps') },
                { title: `LATENCY, ${target} CLIENTS`, measure: 'PING PROXY, MS', unit: 'MS', digits: 1, min: 0, max: 50, ticks: [0, 20, 40], series: series('ping') },
            ];
        });
        return { head: 'TEST 2, EVERY HOLD: MEDIAN OF 8 RUNS', band: '25TH TO 75TH PERCENTILE', cols: 2, ratio: 3.4, x: minutes, panels };
    },
    async pingdiff() {
        const { cpp, enet } = await load('ladder');
        const from = cpp.n.findIndex(n => n >= 10), x = cpp.n.slice(from);
        const y = x.map((_, i) => cpp.ping_mean[from + i] - enet.ping_mean[from + i]);
        const smooth = y.map((_, i) => { const near = y.slice(Math.max(0, i - 7), i + 8); return near.reduce((a, b) => a + b, 0) / near.length; });
        return {
            head: 'C++ PING MINUS ENET PING', cols: 1, ratio: 3.2, x: clients, words: { up: 'ENET LOWER', down: 'C++ LOWER', mean: 'AVERAGE OF 15 NEARBY COUNTS' },
            panels: [{ title: 'PING DIFFERENCE', measure: 'MS', unit: 'MS', digits: 1, min: -3, max: 7, ticks: [-2, 0, 2, 4, 6], bars: { x, y }, series: [{ id: 'paper', x, y: smooth }] }],
        };
    },
};
