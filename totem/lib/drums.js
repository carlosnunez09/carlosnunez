// Four small Web Audio voices and a lookahead scheduler. No samples to download.
export const voices = ['KICK', 'SNARE', 'HAT', 'BASS'];

export function createDrums() {
    let context, out, filter, meter, noise, levels, wave;

    function open() {
        if (context) return context;
        context = new AudioContext();
        out = context.createDynamicsCompressor();
        filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: 12000, Q: 1 });
        meter = new AnalyserNode(context, { fftSize: 1024, smoothingTimeConstant: 0 });
        filter.connect(out).connect(meter).connect(context.destination);
        levels = voices.map(() => { const gain = context.createGain(); gain.connect(filter); return gain; });
        wave = new Float32Array(meter.fftSize);
        noise = context.createBuffer(1, context.sampleRate / 2, context.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        return context;
    }

    function fade(at, peak, length) {
        const gain = context.createGain();
        gain.gain.setValueAtTime(peak, at);
        gain.gain.exponentialRampToValueAtTime(0.0008, at + length);
        return gain;
    }
    function tone(voice, at, type, from, to, sweep, peak, length) {
        const osc = new OscillatorNode(context, { type, frequency: from });
        osc.frequency.setValueAtTime(from, at);
        osc.frequency.exponentialRampToValueAtTime(to, at + sweep);
        osc.connect(fade(at, peak, length)).connect(levels[voice]);
        osc.start(at);
        osc.stop(at + length);
    }
    function hiss(voice, at, cutoff, peak, length) {
        const source = new AudioBufferSourceNode(context, { buffer: noise });
        source.connect(new BiquadFilterNode(context, { type: 'highpass', frequency: cutoff })).connect(fade(at, peak, length)).connect(levels[voice]);
        source.start(at, 0, length);
    }

    const play = [
        at => tone(0, at, 'sine', 150, 42, 0.11, 1, 0.34),
        at => { hiss(1, at, 1400, 0.55, 0.17); tone(1, at, 'triangle', 220, 130, 0.08, 0.5, 0.12); },
        at => hiss(2, at, 7500, 0.35, 0.05),
        (at, step) => { const hz = [55, 55, 65.41, 49][Math.floor(step / 4) % 4]; tone(3, at, 'sawtooth', hz, hz, 0.01, 0.38, 0.19); },
    ];

    return {
        open,
        async resume() { await open().resume(); },
        get now() { return context?.currentTime ?? 0; },
        hit(voice, at, step = 0) { open(); play[voice](Math.max(at ?? 0, context.currentTime + 0.002), step); },
        level(voice, percent) { if (context) levels[voice].gain.setTargetAtTime((percent / 100) ** 2, context.currentTime, 0.01); },
        cutoff(percent) { if (context) filter.frequency.setTargetAtTime(120 * 100 ** (percent / 100), context.currentTime, 0.02); },
        resonance(percent) { if (context) filter.Q.setTargetAtTime(percent / 6, context.currentTime, 0.02); },
        /** The output waveform, and its peak from 0 to 1. */
        read() {
            if (!context) return { wave: [], peak: 0 };
            meter.getFloatTimeDomainData(wave);
            const samples = [];
            let peak = 0;
            for (let i = 0; i < wave.length; i++) { peak = Math.max(peak, Math.abs(wave[i])); if (i % 8 === 0) samples.push(wave[i]); }
            return { wave: samples, peak: Math.min(1, peak) };
        },
        close() { context?.close(); context = undefined; },
    };
}
