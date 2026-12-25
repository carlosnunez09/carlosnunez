// NodeStrike simulator (shortcode "nodestrike-sim").
// Positions and packets are illustrative. Ping, gaps, CPU, snapshots/s and tick rate are looked up in the paper's
// Test 1 ladder data (static/data/nodestrike/ladder.json): linear interpolation of the mean over client count, with a
// value drawn between the lowest and highest of the 8 runs at every refresh.
(() => {
  const root = document.querySelector('.nssim');
  if (!root) return;
  const app = root.querySelector('.nssim-app');
  const $ = s => root.querySelector(s);
  const $$ = s => [...root.querySelectorAll(s)];

  const STEP = 0.05;          // one server tick: 20 Hz
  const MAX_N = 300, GRID = 20, SAMPLE = 24, DGRAM = 1200;
  const FLIGHT = 0.2, FADE = 0.4;       // packet flight and cross fade-out, in simulated seconds
  const LADDER_MS = 40;                 // real ms per client at 1x
  const DEFAULT_N = 100;

  fetch(root.dataset.base + 'ladder.json')
    .then(r => { if (!r.ok) throw new Error(`nodestrike-sim: ladder.json ${r.status}`); return r.json(); })
    .then(init)
    .catch(err => { console.error(err); const e = $('.nssim-error'); if (e) e.hidden = false; });

  function init(data) {
    // ---- measured data lookup -------------------------------------------------------------------------------
    const nIndex = n => {   // data rows: n = 1, 10, 11 ... 299 -> fractional row index
      const ns = data.cpp.n, last = ns[ns.length - 1];
      n = Math.min(Math.max(n, ns[0]), last);
      if (n <= ns[1]) return (n - ns[0]) / (ns[1] - ns[0]);
      return 1 + (n - ns[1]);
    };
    const at = (arr, f) => { const i = Math.min(Math.floor(f), arr.length - 1), j = Math.min(i + 1, arr.length - 1), t = f - i; return arr[i] + (arr[j] - arr[i]) * t; };
    const mean = (srv, metric, n) => at(data[srv][metric + '_mean'], nIndex(n));
    const tri = () => Math.random() + Math.random() - 1;   // -1..1, centred on the mean
    const sample = (srv, metric, n) => {
      const s = data[srv], f = nIndex(n), m = at(s[metric + '_mean'], f);
      if (!s[metric + '_min']) return m;
      const lo = at(s[metric + '_min'], f), hi = at(s[metric + '_max'], f), r = tri();
      return Math.max(0, r < 0 ? m + r * (m - lo) : m + r * (hi - m));
    };
    const lossP = (srv, n) => Math.min(0.5, mean(srv, 'gaps', n) / (n * 200));

    // ---- theme ----------------------------------------------------------------------------------------------
    let pal;
    function palette() {
      const dark = document.documentElement.classList.contains('dark') || document.body.classList.contains('dark');
      return dark
        ? { dark, text: '#ddd', grid: '#ffffff20', axis: '#ffffff40', blue: '#6aafff', orange: '#ffb16b', ref: '#9a9a9a', red: '#ff6b6b' }
        : { dark, text: '#333', grid: '#00000018', axis: '#00000040', blue: '#1967b3', orange: '#b94f0c', ref: '#8a8a8a', red: '#c62828' };
    }
    function applyTheme() {
      pal = palette();
      root.style.setProperty('--ns-blue', pal.blue);
      root.style.setProperty('--ns-orange', pal.orange);
      root.style.setProperty('--ns-red', pal.red);
      root.style.setProperty('--ns-text', pal.text);
      draw(true);
    }

    // ---- state ----------------------------------------------------------------------------------------------
    const st = {
      n: DEFAULT_N, server: 'cpp', speed: 1, playing: true, visible: true, ladder: false, ladderMax: 0,
      simT: 0, acc: 0, seq: 0, nextRefresh: 0, ladderAcc: 0, hover: -1
    };
    const col = () => (st.server === 'cpp' ? pal.blue : pal.orange);

    // bots
    const bx = new Int8Array(MAX_N), by = new Int8Array(MAX_N), px = new Int8Array(MAX_N), py = new Int8Array(MAX_N);
    const gx = new Int8Array(MAX_N), gy = new Int8Array(MAX_N), jx = new Float32Array(MAX_N), jy = new Float32Array(MAX_N);
    const counts = new Uint16Array(GRID * GRID);
    const rnd = n => (Math.random() * n) | 0;
    for (let i = 0; i < MAX_N; i++) {
      bx[i] = px[i] = rnd(GRID); by[i] = py[i] = rnd(GRID); gx[i] = rnd(GRID); gy[i] = rnd(GRID);
      jx[i] = (Math.random() - 0.5) * 0.66; jy[i] = (Math.random() - 0.5) * 0.66;
    }

    // packets and sampled clients
    const POOL = SAMPLE * 14;
    const pT = new Float32Array(POOL).fill(-1e9), pC = new Uint8Array(POOL), pS = new Uint32Array(POOL);
    const pDrop = new Uint8Array(POOL), pDone = new Uint8Array(POOL).fill(1);
    let pHead = 0;
    const lastSeq = new Int32Array(SAMPLE).fill(-1), gapsSeen = new Uint32Array(SAMPLE), flash = new Float32Array(SAMPLE).fill(-1e9);
    let sampleCount = 0;

    function resetSample() {
      sampleCount = Math.min(SAMPLE, st.n);
      lastSeq.fill(-1); gapsSeen.fill(0); flash.fill(-1e9); pDone.fill(1); pT.fill(-1e9);
    }

    // ---- simulation -----------------------------------------------------------------------------------------
    function tick() {
      const n = st.n;
      counts.fill(0);
      for (let i = 0; i < n; i++) {
        px[i] = bx[i]; py[i] = by[i];
        const dx = gx[i] - bx[i], dy = gy[i] - by[i];
        if (dx !== 0 && (Math.abs(dx) >= Math.abs(dy) || dy === 0)) bx[i] += dx > 0 ? 1 : -1;
        else if (dy !== 0) by[i] += dy > 0 ? 1 : -1;
        if (bx[i] === gx[i] && by[i] === gy[i]) {
          do { gx[i] = rnd(GRID); gy[i] = rnd(GRID); } while (gx[i] === bx[i] && gy[i] === by[i]);
        }
        counts[by[i] * GRID + bx[i]]++;
      }
      // server sends snapshot #seq to every client; sample clients are drawn
      st.seq++;
      const p = lossP(st.server, n), now = st.simT + STEP;
      for (let c = 0; c < sampleCount; c++) {
        const k = pHead; pHead = (pHead + 1) % POOL;
        pT[k] = now; pC[k] = c; pS[k] = st.seq; pDone[k] = 0; pDrop[k] = Math.random() < p ? 1 : 0;
      }
      st.simT = now;
      // arrivals: a missing sequence number is a gap (counted when the next snapshot arrives)
      for (let k = 0; k < POOL; k++) {
        if (pDone[k] || now - pT[k] < FLIGHT) continue;
        pDone[k] = 1;
        const c = pC[k];
        if (pDrop[k]) { flash[c] = now; continue; }
        if (lastSeq[c] >= 0 && pS[k] > lastSeq[c] + 1) gapsSeen[c] += pS[k] - lastSeq[c] - 1;
        lastSeq[c] = pS[k];
      }
      if (st.simT >= st.nextRefresh) { refresh(); st.nextRefresh = st.simT + 0.5; }
    }

    // ---- readouts -------------------------------------------------------------------------------------------
    const outs = {}; $$('[data-r]').forEach(e => { outs[e.dataset.r] = e; });
    const setText = (k, v) => { const e = outs[k]; if (e.textContent !== v) e.textContent = v; };
    const fmt = (v, d) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    const stepsEl = $('.nssim-steps'), factsEl = $('.nssim-tickfacts'), fanStat = $('.nssim-fanstat');
    const STEP_NAMES = ['1 Read', '2 Update table', '3 Build snapshot', '4 Send', '5 Wait'];
    let live = { ping: 0, gaps: 0, tick: 20 };

    // Illustrative step lengths (ms): about 12 ms of work at 300 clients (paper Fig. 14), send grows fastest.
    function stepTimes(n, srv) {
      const k = srv === 'enet' ? 1.25 : 1, dg = Math.ceil((16 + 12 * n) / DGRAM);
      const read = 1.5 * n / 300 * k, upd = 1.0 * n / 300 * k, build = 2.5 * n / 300 * k, send = 7.5 * (n * dg) / (300 * 4) * k;
      return [read, upd, build, send, Math.max(0, 50 - read - upd - build - send)];
    }

    function refresh() {
      const n = st.n, srv = st.server;
      const bytes = 16 + 12 * n, dg = Math.ceil(bytes / DGRAM), mb = 20 * n * bytes / 1e6;
      live = {
        ping: sample(srv, 'ping', n), gaps: Math.round(sample(srv, 'gaps', n)), tick: Math.min(20.05, sample(srv, 'tick', n))
      };
      const recv = Math.min(20, sample(srv, 'recv', n));
      setText('clients', String(n));
      setText('bytes', bytes.toLocaleString('en-US'));
      setText('dgrams', String(dg));
      setText('mb', fmt(mb, 2));
      setText('ping', fmt(live.ping, 1));
      setText('gaps', String(live.gaps));
      setText('recv', fmt(recv, 2));
      setText('scpu', fmt(sample(srv, 'scpu', n), 1));
      setText('ccpu', fmt(mean(srv, 'ccpu', n), 1));
      setText('tick', fmt(live.tick, 2));
      const t = Math.min(1, Math.max(0, (live.tick - 15) / 6));
      meterNow.style.left = (t * 100) + '%';
      meterMark.style.left = ((18 - 15) / 6 * 100) + '%';
      // tick strip legend and facts
      const times = stepTimes(n, srv);
      stepsEl.innerHTML = times.map((ms, i) => `<li><b>${STEP_NAMES[i]}</b> ${fmt(ms, ms < 10 ? 2 : 1)} ms</li>`).join('');
      factsEl.innerHTML = `Snapshot <b>16 + 12 × ${n} = ${bytes.toLocaleString('en-US')} B</b> in <b>${dg}</b> datagram${dg > 1 ? 's' : ''}; ` +
        `<b>${(n * dg).toLocaleString('en-US')}</b> sendto() calls per tick (${n} × ${dg}); <b>${fmt(mb, 2)} MB</b> per second. Step lengths are illustrative.`;
      const worst = gapsSeen.slice(0, sampleCount).reduce((a, b) => Math.max(a, b), 0);
      let total = 0; for (let c = 0; c < sampleCount; c++) total += gapsSeen[c];
      fanStat.textContent = `Snapshot #${st.seq.toLocaleString('en-US')} · gaps seen by these ${sampleCount} clients: ${total} (most at one client: ${worst}). ` +
        `Drop chance per snapshot: ${fmt(lossP(srv, n) * 100, 2)}%.`;
      sync();
    }
    const meterNow = $('.nssim-meter-now'), meterMark = $('.nssim-meter-mark');

    // ---- canvases -------------------------------------------------------------------------------------------
    const cGrid = $('.nssim-grid'), cFan = $('.nssim-fan'), cStrip = $('.nssim-strip'), cPing = $('.nssim-chart-ping'), cGaps = $('.nssim-chart-gaps');
    const dpr = () => Math.min(2, window.devicePixelRatio || 1);
    const ctxs = new Map();
    function fit(c) {
      const r = c.getBoundingClientRect(), d = dpr(), w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      let g = ctxs.get(c); if (!g) { g = c.getContext('2d'); ctxs.set(c, g); }
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, r.width, r.height);
      return { g, w: r.width, h: r.height };
    }
    const font = () => `11px ${getComputedStyle(root).fontFamily}`;   // Departure Mono is only sharp at multiples of 11px
    // A square of `size` centred on x, y, snapped to whole screen pixels.
    const square = (g, x, y, size) => { const d = dpr(), px = v => Math.round(v * d) / d; g.fillRect(px(x - size / 2), px(y - size / 2), px(size), px(size)); };

    function drawGrid(alpha) {
      const { g, w, h } = fit(cGrid), cell = w / GRID, n = st.n, color = col();
      g.fillStyle = color;
      for (let i = 0; i < counts.length; i++) {
        const c = counts[i]; if (!c) continue;
        g.globalAlpha = Math.min(0.5, 0.07 + c * 0.07);
        g.fillRect((i % GRID) * cell, ((i / GRID) | 0) * cell, cell, cell);
      }
      g.globalAlpha = 1;
      g.strokeStyle = pal.grid; g.lineWidth = 1; g.beginPath();
      for (let i = 1; i < GRID; i++) { g.moveTo(i * cell, 0); g.lineTo(i * cell, h); g.moveTo(0, i * cell); g.lineTo(w, i * cell); }
      g.stroke();
      const size = Math.max(3, Math.round(cell * 0.18)), hv = st.hover;
      g.fillStyle = color;
      for (let i = 0; i < n; i++) {
        if (hv >= 0 && by[i] * GRID + bx[i] === hv) continue;
        const x = (px[i] + (bx[i] - px[i]) * alpha + 0.5 + jx[i]) * cell, y = (py[i] + (by[i] - py[i]) * alpha + 0.5 + jy[i]) * cell;
        square(g, x, y, size);
      }
      if (hv >= 0) {
        g.strokeStyle = pal.text; g.lineWidth = 2; g.strokeRect((hv % GRID) * cell + 1, ((hv / GRID) | 0) * cell + 1, cell - 2, cell - 2);
        g.fillStyle = pal.text;
        for (let i = 0; i < n; i++) {
          if (by[i] * GRID + bx[i] !== hv) continue;
          const x = (px[i] + (bx[i] - px[i]) * alpha + 0.5 + jx[i]) * cell, y = (py[i] + (by[i] - py[i]) * alpha + 0.5 + jy[i]) * cell;
          square(g, x, y, size + 2);
        }
      }
    }

    function drawFan(simNow) {
      const { g, w, h } = fit(cFan), color = col(), srvW = Math.min(90, w * 0.3), srvH = 24, sx = w / 2, sy = 6 + srvH;
      const cw = Math.max(5, Math.min(18, (w - 8) / SAMPLE - 3)), slot = (w - 8) / SAMPLE, cy = h - 20;
      const cx = c => 4 + slot * (c + 0.5) + (SAMPLE - sampleCount) * slot / 2;
      g.lineWidth = 1; g.strokeStyle = pal.grid; g.beginPath();
      for (let c = 0; c < sampleCount; c++) { g.moveTo(sx, sy); g.lineTo(cx(c), cy - 6); }
      g.stroke();
      // server box
      g.fillStyle = color; g.globalAlpha = 0.18; g.fillRect(sx - srvW / 2, 6, srvW, srvH); g.globalAlpha = 1;
      g.strokeStyle = color; g.lineWidth = 1; g.setLineDash(st.server === 'enet' ? [4, 3] : []);
      g.strokeRect(Math.round(sx - srvW / 2) + 0.5, 6.5, Math.round(srvW), srvH); g.setLineDash([]);
      g.fillStyle = pal.text; g.font = font(); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(st.server === 'cpp' ? 'C++ server' : 'ENet server', sx, 6 + srvH / 2);
      // clients
      for (let c = 0; c < sampleCount; c++) {
        const x = cx(c), age = simNow - flash[c];
        g.fillStyle = age < FADE * 2 ? pal.red : pal.ref; g.globalAlpha = age < FADE * 2 ? 1 - age / (FADE * 2) * 0.5 : 0.85;
        g.fillRect(x - cw / 2, cy - 5, cw, 10); g.globalAlpha = 1;
        if (gapsSeen[c] > 0) { g.fillStyle = pal.red; g.fillRect(x - cw / 2, cy + 7, cw, 2); }
      }
      // packets
      g.fillStyle = color;
      const ps = 3;
      for (let k = 0; k < POOL; k++) {
        const age = simNow - pT[k]; if (age < 0 || age > FLIGHT + FADE) continue;
        const c = pC[k], x2 = cx(c);
        if (age < FLIGHT) {
          const f = age / FLIGHT, x = sx + (x2 - sx) * f, y = sy + (cy - 6 - sy) * f;
          square(g, x, y, ps);
        } else if (pDrop[k]) {
          const a = 1 - (age - FLIGHT) / FADE, s = Math.max(4, cw * 0.55);
          g.globalAlpha = a; g.strokeStyle = pal.red; g.lineWidth = 2; g.beginPath();
          g.moveTo(x2 - s, cy - 8 - s * 2); g.lineTo(x2 + s, cy - 8); g.moveTo(x2 + s, cy - 8 - s * 2); g.lineTo(x2 - s, cy - 8);
          g.stroke(); g.globalAlpha = 1;
        }
      }
      g.fillStyle = pal.text; g.font = font(); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.fillText(sampleCount < st.n ? `${sampleCount} of ${st.n} clients shown` : `all ${st.n} client${st.n > 1 ? 's' : ''} shown`, w / 2, h - 1);
    }

    function drawStrip(frac) {
      const { g, w, h } = fit(cStrip), times = stepTimes(st.n, st.server), color = col(), alphas = [0.55, 0.4, 0.7, 0.95];
      const top = 15, bh = h - 19;
      let x = 0, active = 4;
      times.forEach((ms, i) => {
        const sw = ms / 50 * w;
        if (frac * 50 >= times.slice(0, i).reduce((a, b) => a + b, 0)) active = i;
        if (i < 4) { g.fillStyle = color; g.globalAlpha = alphas[i]; g.fillRect(x, top, Math.max(sw, 0.5), bh); g.globalAlpha = 1; }
        else {
          g.strokeStyle = pal.axis; g.lineWidth = 1; g.strokeRect(x + 0.5, top + 0.5, Math.max(0, sw - 1), bh - 1);
          g.save(); g.beginPath(); g.rect(x, top, sw, bh); g.clip(); g.strokeStyle = pal.grid; g.beginPath();
          for (let k = -bh; k < sw; k += 6) { g.moveTo(x + k, top + bh); g.lineTo(x + k + bh, top); }
          g.stroke(); g.restore();
        }
        if (sw >= 12) { g.fillStyle = i < 4 ? (pal.dark ? '#111' : '#fff') : pal.text; g.font = font(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), x + sw / 2, top + bh / 2); }
        x += sw;
      });
      g.strokeStyle = pal.text; g.lineWidth = 2; g.beginPath(); g.moveTo(frac * w, top - 4); g.lineTo(frac * w, h - 1); g.stroke();
      g.strokeStyle = pal.axis; g.lineWidth = 1; g.strokeRect(0.5, top - 0.5, w - 1, bh + 1);
      g.fillStyle = pal.text; g.font = font(); g.textAlign = 'right'; g.textBaseline = 'top'; g.fillText('50 ms', w - 2, 0);
      void active;
    }

    // mini charts: ping and gaps against clients for both servers (measured means)
    const series = {};
    for (const srv of ['cpp', 'enet']) {
      const s = data[srv], idx = s.n.map((n, i) => (n >= 10 ? i : -1)).filter(i => i >= 0);
      series[srv] = { n: idx.map(i => s.n[i]), ping: idx.map(i => s.ping_mean[i]), gaps: idx.map(i => s.gaps_mean[i]) };
    }
    const niceMax = v => { const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; };
    const ranges = {
      ping: [Math.floor(Math.min(...series.cpp.ping, ...series.enet.ping) / 5) * 5, Math.ceil(Math.max(...series.cpp.ping, ...series.enet.ping) / 5) * 5],
      gaps: [0, niceMax(Math.max(...series.cpp.gaps, ...series.enet.gaps) * 1.05)]
    };

    function drawChart(canvas, metric, title, liveVal) {
      const { g, w, h } = fit(canvas), m = { l: 38, r: 10, t: 22, b: 34 }, pw = w - m.l - m.r, ph = h - m.t - m.b;
      const [y0, y1] = ranges[metric], X = n => m.l + n / MAX_N * pw, Y = v => m.t + ph - (v - y0) / (y1 - y0) * ph;
      g.font = font(); g.fillStyle = pal.text;
      g.textAlign = 'left'; g.textBaseline = 'top'; g.font = font(); g.fillText(title, 2, 2); g.font = font();
      g.strokeStyle = pal.grid; g.lineWidth = 1; g.textAlign = 'right'; g.textBaseline = 'middle';
      const yt = niceMax((y1 - y0) / 3);
      g.beginPath();
      for (let v = Math.ceil(y0 / yt) * yt; v <= y1 + 1e-9; v += yt) { g.moveTo(m.l, Y(v)); g.lineTo(m.l + pw, Y(v)); }
      g.stroke();
      for (let v = Math.ceil(y0 / yt) * yt; v <= y1 + 1e-9; v += yt) g.fillText(String(Math.round(v * 10) / 10), m.l - 5, Y(v));
      g.textAlign = 'center'; g.textBaseline = 'top';
      for (let n = 0; n <= MAX_N; n += 100) g.fillText(String(n), X(n), m.t + ph + 9);
      g.fillText('clients', m.l + pw / 2, m.t + ph + 21);
      g.strokeStyle = pal.axis; g.strokeRect(m.l + 0.5, m.t + 0.5, pw, ph);
      for (const srv of ['cpp', 'enet']) {
        const s = series[srv], c = srv === 'cpp' ? pal.blue : pal.orange;
        const path = lim => { g.beginPath(); let first = true; for (let i = 0; i < s.n.length; i++) { if (s.n[i] > lim) break; const x = X(s.n[i]), y = Y(s[metric][i]); if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y); } };
        g.setLineDash(srv === 'enet' ? [6, 4] : []);
        g.strokeStyle = c; g.globalAlpha = 0.3; g.lineWidth = 1.5; path(MAX_N); g.stroke();
        if (st.ladderMax >= 10) { g.globalAlpha = 1; g.lineWidth = 2.4; path(st.ladderMax); g.stroke(); }
        g.setLineDash([]); g.globalAlpha = 1;
        const mv = mean(srv, metric, st.n);
        g.fillStyle = c; square(g, X(Math.min(st.n, 299)), Y(mv), 7);
        if (srv === st.server) { g.strokeStyle = c; g.lineWidth = 2; g.strokeRect(Math.round(X(Math.min(st.n, 299))) - 6, Math.round(Y(Math.min(y1, Math.max(y0, liveVal)))) - 6, 12, 12); }
      }
      g.strokeStyle = pal.text; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(st.n), m.t); g.lineTo(X(st.n), m.t + ph); g.stroke(); g.setLineDash([]);
      if (metric === 'gaps') {
        g.strokeStyle = pal.ref; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(X(160), m.t); g.lineTo(X(160), m.t + ph); g.stroke(); g.setLineDash([]);
        g.fillStyle = pal.text; g.font = font(); g.textAlign = 'right'; g.textBaseline = 'top'; g.fillText(X(160) - m.l > 180 ? 'ENet gaps rise above ~160' : 'ENet gaps rise', X(160) - 5, m.t + 4);
      }
    }

    let dirty = true;
    function draw(force) {
      if (force) dirty = true;
      const alpha = st.playing ? Math.min(1, st.acc / STEP) : 1;
      const simNow = st.simT + (st.playing ? st.acc : 0);
      drawGrid(alpha); drawFan(simNow); drawStrip(st.playing ? Math.min(1, st.acc / STEP) : 0);
      if (dirty) { drawChart(cPing, 'ping', 'Ping (ms), measured mean', live.ping); drawChart(cGaps, 'gaps', 'Gaps per 10 s, measured mean', live.gaps); dirty = false; }
    }

    // ---- controls -------------------------------------------------------------------------------------------
    const slider = $('#nssim-slider'), number = $('#nssim-number'), playBtn = $('.nssim-play'), stepBtn = $('.nssim-step'), status = $('.nssim-status');
    const ladderBtn = $('.nssim-ladder');
    const say = t => { status.textContent = t; };

    function sync() {
      if (slider.value !== String(st.n)) slider.value = st.n;
      if (document.activeElement !== number && number.value !== String(st.n)) number.value = st.n;
      $$('[data-preset]').forEach(b => b.classList.toggle('is-active', Number(b.dataset.preset) === st.n));
      dirty = true;
    }
    function setN(n, fromUser) {
      n = Math.max(1, Math.min(MAX_N, Math.round(Number(n)) || 1));
      if (fromUser && st.ladder) stopLadder('Ladder stopped.');
      const changedSample = Math.min(SAMPLE, n) !== Math.min(SAMPLE, st.n);
      st.n = n;
      if (changedSample) resetSample();
      if (!st.playing) { counts.fill(0); for (let i = 0; i < n; i++) counts[by[i] * GRID + bx[i]]++; }
      else { counts.fill(0); for (let i = 0; i < n; i++) counts[by[i] * GRID + bx[i]]++; }
      refresh(); draw();
    }
    function setPlaying(p) {
      st.playing = p; st.acc = 0; last = 0;
      playBtn.textContent = p ? 'Pause' : 'Play'; playBtn.setAttribute('aria-pressed', String(p));
      stepBtn.hidden = p;
      if (p) kick(); else draw();
    }
    function stopLadder(msg) { st.ladder = false; ladderBtn.classList.remove('is-active'); ladderBtn.textContent = 'Run ladder'; if (msg) say(msg); }
    function startLadder() {
      st.ladder = true; st.ladderMax = 10; st.ladderAcc = 0;
      ladderBtn.classList.add('is-active'); ladderBtn.textContent = 'Stop ladder';
      say('Ladder running: clients from 10 to 299.');
      setN(10, false);
      if (!st.playing) setPlaying(true);
    }

    slider.addEventListener('input', () => setN(slider.value, true));
    number.addEventListener('input', () => { if (number.value !== '') setN(number.value, true); });
    number.addEventListener('change', () => { number.value = st.n; });
    $$('[data-preset]').forEach(b => b.addEventListener('click', () => setN(b.dataset.preset, true)));
    $$('input[name="nssim-server"]').forEach(r => r.addEventListener('change', () => {
      st.server = r.value; resetSample(); refresh(); draw(true); if (!st.playing) draw();
    }));
    $$('input[name="nssim-speed"]').forEach(r => r.addEventListener('change', () => { st.speed = Number(r.value); }));
    playBtn.addEventListener('click', () => setPlaying(!st.playing));
    stepBtn.addEventListener('click', () => { tick(); refresh(); st.acc = 0; draw(); });
    ladderBtn.addEventListener('click', () => (st.ladder ? stopLadder('Ladder stopped.') : startLadder()));
    $('.nssim-reset').addEventListener('click', () => {
      stopLadder(''); st.ladderMax = 0; st.simT = 0; st.acc = 0; st.seq = 0; st.nextRefresh = 0; st.speed = 1;
      st.server = 'cpp'; $('input[name="nssim-server"][value="cpp"]').checked = true; $('input[name="nssim-speed"][value="1"]').checked = true;
      resetSample(); setN(DEFAULT_N, false); say('Reset.'); draw(true);
    });

    // hover / tap a tile
    const tileAt = e => {
      const r = cGrid.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * GRID), y = Math.floor((e.clientY - r.top) / r.height * GRID);
      return x >= 0 && y >= 0 && x < GRID && y < GRID ? y * GRID + x : -1;
    };
    const hoverEl = $('.nssim-hover');
    const setHover = t => {
      st.hover = t;
      hoverEl.textContent = t < 0 ? 'Hover or tap a tile to highlight its bots.' : `Tile (${t % GRID}, ${(t / GRID) | 0}): ${counts[t]} bot${counts[t] === 1 ? '' : 's'}`;
      if (!st.playing || !running) draw();
    };
    cGrid.addEventListener('pointermove', e => setHover(tileAt(e)));
    cGrid.addEventListener('pointerdown', e => setHover(tileAt(e)));
    cGrid.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') setHover(-1); });

    // ---- loop -----------------------------------------------------------------------------------------------
    let running = false, last = 0;
    function frame(ts) {
      if (!st.playing || !st.visible || document.hidden) { running = false; return; }
      if (!last) last = ts;
      const dt = Math.min(0.25, (ts - last) / 1000); last = ts;
      st.acc += dt * st.speed;
      let ticks = 0;
      while (st.acc >= STEP && ticks < 5) { tick(); st.acc -= STEP; ticks++; }
      if (st.acc > STEP * 5) st.acc = 0;
      if (st.ladder) {
        st.ladderAcc += dt * 1000 * st.speed;
        let moved = false;
        while (st.ladderAcc >= LADDER_MS && st.n < 299) { st.ladderAcc -= LADDER_MS; st.n++; moved = true; }
        if (moved) {
          st.ladderMax = st.n; const cs = Math.min(SAMPLE, st.n) !== sampleCount; if (cs) resetSample();
          counts.fill(0); for (let i = 0; i < st.n; i++) counts[by[i] * GRID + bx[i]]++;
          refresh();
        }
        if (st.n >= 299) { stopLadder('Ladder complete at 299 clients: compare the two servers in the charts.'); }
      }
      draw();
      requestAnimationFrame(frame);
    }
    function kick() { if (!running && st.playing && st.visible && !document.hidden) { running = true; last = 0; requestAnimationFrame(frame); } }

    new IntersectionObserver(es => { st.visible = es[es.length - 1].isIntersecting; if (st.visible) { draw(true); kick(); } }, { threshold: 0 }).observe(root);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
    new ResizeObserver(() => draw(true)).observe(app);
    new MutationObserver(applyTheme).observe(document.body, { attributes: true, attributeFilter: ['class'] });

    // ---- start ----------------------------------------------------------------------------------------------
    app.hidden = false;
    pal = palette();
    applyTheme();
    resetSample();
    for (let i = 0; i < 3; i++) tick();
    refresh();
    st.nextRefresh = st.simT + 0.5;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setPlaying(!reduce);
    if (reduce) say('Motion is reduced: the simulation starts paused. Press Play to run it.');
    draw(true);
    window.__nssim = { st, setN, sample, mean, lossP };
  }
})();
