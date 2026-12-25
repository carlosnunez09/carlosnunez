// Every Totem component with working example props. `om` lists the optional extras each one can switch on.
// `live(t)` returns props that change with time, so readouts on the page have something to read.
import * as kit from '@totemui/svelte';

const wave = (t, speed = 1, phase = 0) => 50 + 34 * Math.sin(t * speed + phase) + 10 * Math.sin(t * speed * 2.7 + phase);
const samples = Array.from({ length: 28 }, (_, i) => Math.round(wave(i * 0.45)));
const flow = t => Array.from({ length: 28 }, (_, i) => Math.round(wave(t * 1.4 + i * 0.32)));
const orbit = (t, r = 44) => ({ x: Math.round(Math.sin(t) * r), y: Math.round(Math.cos(t * 1.6) * r * 0.8) });
const track = (id, label, times, shape, tone) => ({ id, label, events: times.map(time => ({ time, shape, tone })) });
const tracks = [
    track('in', 'IN', [3, 9, 15, 21, 27], 'square', 'green'),
    track('out', 'OUT', [5, 11, 17, 23, 29], 'dot', 'blue'),
    track('err', 'ERR', [13, 26], 'cross', 'red'),
];
const wheel = ['HOME', 'POSTS', 'TOOLS', 'ABOUT', 'SEARCH', 'CONTACT', 'GAMES', 'PAPER'].map(label => ({ id: label.toLowerCase(), label }));
const faceKeys = [['J', 'JUMP', 'blue'], ['I', 'USE', 'green'], ['L', 'DROP', 'red'], ['K', 'FIRE', 'pink']].map(([key, action, face]) => ({ key, action, face }));
const key = { input: 'key', keys: ['K'], face: 'green' };
const range = { min: -64, max: 64 };

const pick = (prop, ...values) => values.map(value => ({ label: String(value).toUpperCase(), set: { [prop]: value } }));
const tones = pick('tone', 'paper', 'muted', 'blue', 'green', 'red', 'pink');
const treatments = pick('treatment', 'inverse', 'plain', 'accent');
const facing = pick('orientation', 'horizontal', 'vertical');

const input = (name, about, rest) => ({ name, about, kind: 'input', ...rest });
const readout = (name, about, rest) => ({ name, about, kind: 'readout', ...rest });

export const entries = [
    input('Button', 'Runs an action.', { props: { action: 'DEPLOY' }, om: { id: '01', binding: key, activity: { state: 'live' }, target: 'MASTER', count: 3 }, on: ['binding'] }),
    input('Switch', 'Turns one thing on or off.', { props: { label: 'SOUND', checked: true }, om: { label: true, state: true, binding: key, activity: { state: 'live' }, effect: 'ALL TABS' }, on: ['label', 'state'] }),
    input('Fader', 'Sets a value along a track.', { props: { label: 'GAIN', value: 70, orientation: 'horizontal' }, variants: facing, om: { label: true, value: true, scale: true, meter: { value: 62 }, peak: 90, delta: { baseline: 50 }, history: { samples } }, on: ['label', 'value', 'scale'] }),
    input('Encoder', 'Sets a value by dragging a knob.', { props: { label: 'CUTOFF', value: 40 }, om: { label: true, value: true, limits: true, step: true, delta: { baseline: 25 }, binding: { input: 'midi', keys: ['CC 07'] } }, on: ['label', 'value'] }),
    input('XYPad', 'Sets two values at once.', { props: { label: 'Aim', value: { x: 20, y: -12 } }, om: { axisLabels: true, grid: true, coordinates: true }, on: ['grid', 'coordinates'] }),
    input('TextInput', 'Takes a line of text.', { props: { label: 'Command', value: '', placeholder: 'npm run dev' }, om: { label: true, shortcut: { input: 'key', keys: ['ENTER'] }, mode: 'SHELL' }, on: ['label'] }),
    input('Selector', 'Picks one of a few options.', { props: { label: 'Server', value: 'udp', columns: 2, options: [{ id: 'udp', label: 'C++ UDP' }, { id: 'enet', label: 'ENET' }] }, om: { label: true, mode: 'LIVE', previous: 'ENET' }, on: ['label'] }),
    input('TriggerPad', 'Fires while pressed, and knows for how long.', { props: { action: 'KICK' }, om: { binding: { input: 'key', keys: ['Z'], face: 'red' }, pressure: 0.7, hold: 0.4, repeat: 8 }, on: ['binding'] }),
    input('Stepper', 'Moves a value one step at a time.', { props: { label: 'LIVES', value: 3, min: 0, max: 9, defaultValue: 3 }, om: { label: true, limits: true, default: true, delta: { baseline: 3 } }, on: ['label'] }),
    input('OptionRow', 'Keeps or drops one option in a list.', { props: { name: 'SHOW GRID', selected: true }, om: { binding: key, metadata: { label: 'LAYER', value: '02' }, confidence: 86 }, on: [] }),
    input('Scrubber', 'Seeks through time.', { props: { label: 'REPLAY', value: 22, duration: 60 }, om: { label: true, timecode: true, scale: true, bufferedRange: [0, 44], markers: [{ time: 12, shape: 'square' }, { time: 50, shape: 'cross' }] }, on: ['label', 'timecode'] }),
    input('RangeSelector', 'Picks a start and an end.', { props: { label: 'LOOP', value: [12, 36], max: 60, minSpan: 1 }, om: { label: true, endpoints: true, span: true, scale: true }, on: ['label', 'endpoints'] }),
    input('Transport', 'Plays, pauses, stops and skips.', { props: { label: 'Replay', playback: 'paused', position: 14, duration: 60 }, om: { status: true, clock: true, progress: true, speed: 1 }, on: ['status', 'clock'] }),

    readout('Label', 'Names something.', { props: { text: 'GAIN', tone: 'paper' }, variants: tones, om: { rule: true, id: '01' }, on: ['rule'] }),
    readout('Value', 'Shows one reading.', { props: { value: 42, treatment: 'inverse' }, variants: treatments, om: { prefix: 'PING', unit: 'MS' }, on: ['prefix', 'unit'], live: t => ({ value: Math.round(28 + 9 * Math.sin(t) + 3 * Math.sin(t * 4.1)) }) }),
    readout('Chip', 'Pairs a name with a value.', { props: { label: 'TICK', value: '20 HZ', treatment: 'inverse' }, variants: treatments }),
    readout('Status', 'Lists several readings.', { props: { items: [{ label: 'SERVER', value: 'C++' }, { label: 'CLIENTS', value: '300' }, { label: 'TICK', value: '20 HZ' }], treatment: 'plain' }, variants: treatments, om: { footer: { rate: 20, depth: 300 } }, on: [] }),
    readout('StateLamp', 'Shows a state at a glance.', { props: { state: 'on' }, variants: pick('state', 'on', 'off', 'selected', 'pending'), om: { word: true, elapsed: 42 }, on: ['word'] }),
    readout('Live', 'Says whether data is arriving.', { props: { state: 'live' }, variants: pick('state', 'live', 'held', 'offline'), om: { word: true }, on: ['word'] }),
    readout('Meter', 'Shows a level against its range.', { props: { value: 64, orientation: 'horizontal', fill: 'segmented' }, variants: [...facing, ...pick('fill', 'continuous', 'segmented')], om: { scale: true, peak: 90, threshold: 85 }, on: ['peak', 'threshold'], live: t => ({ value: Math.round(wave(t, 1.8)) }) }),
    readout('Sparkline', 'Draws recent history.', { props: { samples, plot: 'line' }, variants: pick('plot', 'line', 'stepped', 'bars', 'filled'), om: { latest: true, extrema: true, window: 28 }, on: ['latest'], live: t => ({ samples: flow(t) }) }),
    readout('Counter', 'Counts towards a total.', { props: { current: 212, total: 300, layout: 'inline' }, variants: pick('layout', 'inline', 'stacked'), om: { remaining: true }, on: [], live: t => ({ current: Math.floor(t * 12) % 301 }) }),
    readout('Delta', 'Shows change from a baseline.', { props: { baseline: 50, current: 64, layout: 'inline' }, variants: pick('layout', 'inline', 'stacked'), om: { current: true }, on: [], live: t => ({ current: Math.round(wave(t)) }) }),
    readout('Time', 'Shows a clock or a duration.', { props: { format: 'elapsed', value: 84 }, variants: pick('format', 'elapsed', 'remaining', 'relative'), om: { label: true, fraction: true }, on: ['label'], live: t => ({ value: Math.floor((84 + t) * 100) / 100 }) }),
    readout('TimeAxis', 'Marks elapsed time under a plot.', { props: { elapsed: 8, span: 32, ticks: 'major' }, variants: pick('ticks', 'major', 'none'), live: t => ({ elapsed: Math.floor(t) % 32 }) }),
    readout('Scale', 'Marks a range.', { props: { min: 0, max: 100, orientation: 'horizontal' }, variants: facing, om: { labels: true, limits: true, divisions: true }, on: ['labels', 'limits'] }),
    readout('Grid', 'Plots a point.', { props: { system: 'cartesian', display: 'both', xRange: range, yRange: range, point: { x: 30, y: 18 } }, variants: pick('system', 'cartesian', 'polar'), om: { axes: true, center: true, divisions: true, quadrants: true, point: true }, on: ['axes', 'center', 'divisions', 'point'], live: t => ({ point: orbit(t) }) }),
    readout('MovementTrail', 'Shows where a point has been.', { props: { points: Array.from({ length: 24 }, (_, i) => orbit(i * 0.12)), path: 'fading' }, variants: pick('path', 'fading', 'solid'), om: { grid: true, points: true, previous: true }, on: ['grid'], live: t => ({ points: Array.from({ length: 24 }, (_, i) => orbit(t + i * 0.09)) }) }),
    readout('Scope', 'Sweeps an area and tags what it finds.', { props: { blips: [{ id: 'a', kind: 'plus', point: { x: -28, y: 26 }, tag: 'A1' }, { id: 'b', kind: 'cross', point: { x: 30, y: -14 }, tag: 'B2' }, { id: 'c', kind: 'diamond', point: { x: -18, y: -30 } }], angle: 60 }, om: { rangeGrid: true, tags: true }, on: ['rangeGrid', 'tags'], live: t => ({ angle: (t * 60) % 360 }) }),
    readout('EventLanes', 'Lines up events on parallel tracks.', { props: { tracks, window: [0, 30], density: 'full' }, om: { labels: true, playhead: { at: 14 } }, on: ['labels', 'playhead'], live: (t, props) => props.om?.playhead ? { om: { ...props.om, playhead: { at: (t * 3) % 30 } } } : {} }),
    readout('Playhead', 'Marks now.', { props: { treatment: 'checker' }, variants: pick('treatment', 'checker', 'solid', 'overlay'), om: { now: true }, on: ['now'], room: 90 }),
    readout('Marker', 'Twelve small shapes for plots.', { props: { shape: 'diamond' }, variants: pick('shape', 'square', 'tick', 'dot', 'diamond', 'cross', 'chevron', 'plus', 'rise', 'outline', 'bar', 'peak', 'cap') }),
    readout('Blip', 'A target on a scope.', { props: { kind: 'plus' }, variants: pick('kind', 'tick', 'chevron', 'cross', 'plus', 'dot', 'diamond') }),
    readout('DataTag', 'Tags a target with a name and value.', { props: { title: 'BOT 24', value: '29 MS', state: 'selected' }, variants: pick('state', 'selected', 'idle', 'pinned'), om: { value: true, leader: true }, on: ['value', 'leader'] }),
    readout('FrequencyTag', 'Tags a channel.', { props: { frequency: '2437', state: 'selected' }, variants: pick('state', 'selected', 'idle', 'live'), om: { leader: true }, on: ['leader'] }),
    readout('Callout', 'Notes two or three lines.', { props: { lines: ['TICK 412', 'READ 300', 'SENT 300'], accent: 'neutral' }, variants: pick('accent', 'neutral', 'signal', 'secondary'), om: { third: true }, on: ['third'] }),
    readout('Panel', 'Frames a group.', { props: { title: 'SERVER', titleStyle: 'tab' }, variants: pick('titleStyle', 'tab', 'caption'), text: '300 CLIENTS' }),
    readout('Header', 'Titles a console and lists its keys.', { props: { title: 'NODESTRIKE', treatment: 'inverse' }, variants: pick('treatment', 'inverse', 'plain'), om: { keys: { keys: faceKeys }, status: 'READY', readouts: { simulation: 20, motion: 15 } }, on: ['keys', 'status'] }),
    readout('Binding', 'Shows which key or button does it.', { props: { input: 'key', keys: ['K'], face: 'blue' }, variants: [{ label: 'KEY', set: { input: 'key', keys: ['K'] } }, { label: 'CHORD', set: { input: 'chord', keys: ['SHIFT', 'K'] } }, { label: 'GAMEPAD', set: { input: 'gamepad', keys: [] } }, { label: 'MIDI', set: { input: 'midi', keys: ['CC 07'] } }, ...pick('face', 'blue', 'green', 'red', 'pink')], om: { channel: 'P1', action: 'JUMP' }, on: ['action'] }),
    readout('FaceKeys', 'Lists the four face buttons.', { props: { keys: faceKeys, layout: 'legend', title: 'KEYS' }, variants: pick('layout', 'legend', 'keys', 'inline') }),
    readout('WheelSlot', 'One slot of a wheel menu.', { props: { label: 'POSTS', state: 'selected', edge: 'square' }, variants: [...pick('state', 'selected', 'idle'), ...pick('edge', 'square', 'notched')], om: { pinned: true }, on: [] }),
    readout('IdeaWheel', 'An eight-way wheel menu.', { props: { items: wheel, selection: 'tools' }, om: { needle: true, caption: true }, on: ['needle'], live: t => ({ selection: wheel[Math.floor(t / 1.2) % 8].id }) }),
    readout('Controls', 'Sums up display settings.', { props: { palette: 'SITE', motion: '15 FPS', variants: 'ALL', layout: 'inline' }, variants: pick('layout', 'inline', 'panel') }),
    readout('ChatOutput', 'Sets text with highlighted runs.', { props: { runs: [{ text: 'The C++ server kept ' }, { text: '20 ticks a second', highlight: 'green' }, { text: ' at ' }, { text: '300 clients', highlight: 'blue' }, { text: '.' }], highlight: 'marker', size: 'compact' }, variants: [...pick('highlight', 'marker', 'ink', 'off'), ...pick('size', 'compact', 'reading')], om: { header: 'RESULT', time: 12 }, on: [] }),
];

export const component = name => kit[name];
export const byName = new Map(entries.map(entry => [entry.name.toLowerCase(), entry]));

/** Props for the extras that are switched on. */
export const extras = (entry, on) => Object.fromEntries(Object.keys(entry.om ?? {}).map(part => [part, on.includes(part) ? entry.om[part] : false]));

/** The Hugo shortcode that draws the same thing in a post. */
export function shortcode(entry, props, on) {
    const parts = [`ui="${entry.name}"`];
    const rest = {};
    for (const [name, value] of Object.entries(props)) {
        if (name === 'om') continue;
        // Hugo lowercases nothing, but only plain words, numbers and booleans read well as attributes.
        if (typeof value === 'number' || typeof value === 'boolean') parts.push(`${name}=${value}`);
        else if (typeof value === 'string' && !/["`{}]/.test(value)) { if (value) parts.push(`${name}="${value}"`); }
        else rest[name] = value;
    }
    const plain = on.filter(part => entry.om[part] === true);
    const om = Object.fromEntries(on.filter(part => entry.om[part] !== true).map(part => [part, entry.om[part]]));
    if (plain.length) parts.push(`om="${plain.join(' ')}"`);
    if (Object.keys(om).length) rest.om = om;
    if (entry.text) parts.push(`text="${entry.text}"`);
    if (Object.keys(rest).length) parts.push('props=`' + JSON.stringify(rest) + '`');
    return `{{< totem ${parts.join(' ')} >}}`;
}
