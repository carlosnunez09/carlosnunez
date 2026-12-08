// Interactive redraws of the NodeStrike paper's data figures (shortcode "paperchart").
// Data: static/data/nodestrike/*.json, converted from the CSVs the paper's pgfplots figures use.
// The look follows the paper's pgfplots code: serif text, inward ticks on a boxed frame, the paper's tick lists,
// bold panel titles and the legend below the figure. Light mode uses the paper's colours; dark mode uses the site palette.
// Colours follow the site theme (PaperMod toggles `dark` on <body>) and update live.
(() => {
  if (!window.Plotly) return;
  const figures = [...document.querySelectorAll('.paperchart')];
  if (!figures.length) return;

  const NARROW = window.matchMedia('(max-width: 639px)');
  const SERIF = '"Times New Roman", "Liberation Serif", Tinos, Georgia, serif';
  const requests = new Map();
  const load = (base, name) => {
    const url = base + name;
    if (!requests.has(url)) requests.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(`paperchart: ${url} ${r.status}`); return r.json(); }));
    return requests.get(url);
  };

  function palette() {
    const dark = document.documentElement.classList.contains('dark') || document.body.classList.contains('dark');
    // Light mode uses the paper's own colours (cppc 31,73,125; enetc 176,84,20; blue!70!black for Fig. 15; gray!25 grid).
    return dark
      ? { dark, text: '#ddd', grid: '#ffffff20', axis: '#ffffff66', background: '#161616', blue: '#6aafff', orange: '#ffb16b', pure: '#8ab8ff', blueBand: 'rgba(106,175,255,0.22)', orangeBand: 'rgba(255,177,107,0.22)', ref: '#9a9a9a' }
      : { dark, text: '#000', grid: '#dfdfdf', axis: '#000', background: '#fff', blue: '#1f497d', orange: '#b05414', pure: '#0000b2', blueBand: 'rgba(31,73,125,0.22)', orangeBand: 'rgba(176,84,20,0.22)', ref: '#808080' };
  }

  // Text sizes (px): tick labels, axis titles, panel titles, legend.
  const fonts = narrow => (narrow ? { tick: 11, label: 12, title: 13, legend: 12 } : { tick: 12, label: 13, title: 14, legend: 13 });

  const SERIES = {
    cpp: { name: 'C++ server', short: 'C++', color: 'blue', band: 'blueBand', dash: 'solid' },
    enet: { name: 'ENet server', short: 'ENet', color: 'orange', band: 'orangeBand', dash: 'dash' }
  };

  const HOLD_NAMES = { cpp: 'C++ server, Godot clients', enet: 'ENet server, ENet clients' };

  // Lay out rows x cols panels with fixed pixel gaps so titles and tick labels never overlap.
  function grid(rows, cols, w, h, m) {
    const areaW = w - m.l - m.r, areaH = h - m.t - m.b;
    const pw = (areaW - (cols - 1) * m.hgap) / cols, ph = (areaH - (rows - 1) * m.vgap) / rows;
    const cells = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x0 = c * (pw + m.hgap), y1 = areaH - r * (ph + m.vgap);
      cells.push({ x: [x0 / areaW, (x0 + pw) / areaW], y: [(y1 - ph) / areaH, y1 / areaH], row: r, col: c });
    }
    return cells;
  }

  // The paper's boxed pgfplots axes: ticks point inwards and are repeated on the opposite side.
  function axisStyle(p, f, extra) {
    return {
      gridcolor: p.grid, gridwidth: 1, linecolor: p.axis, linewidth: 1, tickcolor: p.axis, zeroline: false, showline: true, mirror: 'allticks',
      ticks: 'inside', ticklen: 4, tickwidth: 1, tickfont: { family: SERIF, size: f.tick, color: p.text }, title: { font: { family: SERIF, size: f.label, color: p.text } },
      ...extra
    };
  }

  const titleNote = (p, f, text) => ({ type: 'scatter', mode: 'lines', x: [null], y: [null], name: text, meta: 'note', showlegend: true, hoverinfo: 'skip', line: { width: 0, color: 'rgba(0,0,0,0)' } });

  function legendBottom(p, f) {
    return { orientation: 'h', x: 0.5, xanchor: 'center', y: 0, yanchor: 'bottom', yref: 'container', bgcolor: 'rgba(0,0,0,0)', itemwidth: 30, tracegroupgap: 4, font: { family: SERIF, color: p.text, size: f.legend } };
  }

  // Panel plot size follows the paper's pgfplots panels (wider than tall); stacked panels get more height.
  function panelGeometry(spec, w, narrow) {
    const cols = narrow ? 1 : spec.cols;
    const rows = Math.ceil(spec.panels.length / cols);
    const m = { l: narrow ? 56 : 62, r: narrow ? 14 : 18, t: 34, b: narrow ? 120 : 92, hgap: 72, vgap: spec.xTitleBottomOnly && !narrow ? 60 : 74 };
    const pw = (w - m.l - m.r - (cols - 1) * m.hgap) / cols;
    const ph = Math.max(narrow ? 130 : 100, pw / (narrow ? 1.7 : spec.ratio));
    const h = m.t + m.b + rows * ph + (rows - 1) * m.vgap;
    return { cols, rows, m, h: Math.round(h) };
  }

  const fmt = (v, d) => (v == null || Number.isNaN(v) ? '–' : Number(v).toFixed(d));

  // Multi-panel line charts with a band per series (ladder and holds).
  function panelFigure(spec, p, size) {
    const narrow = size.narrow, f = fonts(narrow);
    const { cols, rows, m } = panelGeometry(spec, size.w, narrow);
    const cells = grid(rows, cols, size.w, size.h, m);
    const traces = [], shapes = [], annotations = [], layout = {};
    spec.panels.forEach((panel, i) => {
      const cell = cells[i], n = i + 1, xa = 'x' + (i ? n : ''), ya = 'y' + (i ? n : '');
      let top = 0;
      for (const key of ['cpp', 'enet']) {
        const s = SERIES[key], d = panel.data[key];
        const x = d.x, lo = d.lo, hi = d.hi, y = d.y;
        for (const v of hi) if (v > top) top = v;
        traces.push({ type: 'scatter', mode: 'lines', x, y: lo, xaxis: xa, yaxis: ya, line: { width: 0, color: p[s.band] }, hoverinfo: 'skip', showlegend: false, legendgroup: key });
        traces.push({ type: 'scatter', mode: 'lines', x, y: hi, xaxis: xa, yaxis: ya, line: { width: 0, color: p[s.band] }, fill: 'tonexty', fillcolor: p[s.band], hoverinfo: 'skip', showlegend: false, legendgroup: key });
        traces.push({
          type: 'scatter', mode: 'lines', x, y, xaxis: xa, yaxis: ya, name: spec.names ? spec.names[key] : s.name, legendgroup: key, showlegend: i === 0,
          line: { color: p[s.color], width: 1.8, dash: s.dash, simplify: false },
          customdata: lo.map((v, j) => [v, hi[j]]),
          hovertemplate: `${s.short}: %{y:.${panel.digits}f}${panel.unit} <span style="opacity:.7">(${spec.bandShort} %{customdata[0]:.${panel.digits}f}–%{customdata[1]:.${panel.digits}f})</span><extra></extra>`
        });
      }
      // pgfplots leaves 10% of headroom above the data when ymax is not fixed.
      const yRange = panel.yRange || [panel.yMin == null ? 0 : panel.yMin, top * 1.1];
      const showX = narrow || !spec.xTitleBottomOnly || cell.row === rows - 1;
      layout['xaxis' + (i ? n : '')] = axisStyle(p, f, {
        domain: cell.x, anchor: ya, range: spec.xRange, autorange: false, tickvals: spec.xTicks, title: { text: showX ? spec.xTitle : '', standoff: 6, font: { family: SERIF, size: f.label, color: p.text } },
        unifiedhovertitle: { text: spec.hoverTitle }
      });
      layout['yaxis' + (i ? n : '')] = axisStyle(p, f, {
        domain: cell.y, anchor: xa, range: yRange, autorange: false, tickvals: panel.ticks, title: { text: panel.yTitle, standoff: 6, font: { family: SERIF, size: f.label, color: p.text } }
      });
      annotations.push({ text: `<b>${panel.title}</b>`, xref: 'paper', yref: 'paper', x: (cell.x[0] + cell.x[1]) / 2, y: cell.y[1], xanchor: 'center', yanchor: 'bottom', yshift: 7, showarrow: false, font: { family: SERIF, size: f.title, color: p.text } });
      if (panel.refLine != null) shapes.push({ type: 'line', xref: xa, yref: ya, x0: spec.xRange[0], x1: spec.xRange[1], y0: panel.refLine, y1: panel.refLine, line: { color: p.ref, width: 1.2, dash: 'dash' }, layer: 'above' });
    });
    traces.push(titleNote(p, f, spec.legendNote));
    return {
      traces,
      layout: { ...layout, shapes, annotations, margin: { l: m.l, r: m.r, t: m.t, b: m.b }, legend: legendBottom(p, f), hovermode: 'x unified' }
    };
  }

  function ladderPanels(d) {
    // pgfplots draws xmin=10..xmax=299: the 1-client warm-up state is left out (the 300-client state is not in the data).
    const pick = (key, metric) => {
      const s = d[key], keep = s.n.map((n, i) => (n >= 10 && n <= 299 ? i : -1)).filter(i => i >= 0);
      const col = c => keep.map(i => s[`${metric}_${c}`][i]);
      return { x: keep.map(i => s.n[i]), y: col('mean'), lo: col('min'), hi: col('max') };
    };
    return sixPanels(key => metric => pick(key, metric), 'missed snapshots per state', { gaps: [0, 100, 200, 300, 400], scpu: [0, 10, 20, 30] });
  }

  function holdPanels(h, target) {
    const pick = (key, metric) => { const s = h[`${key}_${target}`]; return { x: s.min, y: s[`${metric}_med`], lo: s[`${metric}_q1`], hi: s[`${metric}_q3`] }; };
    return pick;
  }

  // Tick lists are the ones pgfplots chose for the paper's figures (they differ a little between Test 1 and Test 2).
  function sixPanels(get, gapsTitle, ticks) {
    const both = metric => ({ cpp: get('cpp')(metric), enet: get('enet')(metric) });
    return [
      { title: 'Latency (ping proxy)', yTitle: 'ms', unit: ' ms', digits: 1, ticks: [0, 20, 40], data: both('ping') },
      { title: 'Packet gaps', yTitle: gapsTitle, unit: '', digits: 1, ticks: ticks.gaps, data: both('gaps') },
      { title: 'Packet handling', yTitle: 'snapshots/s per client', unit: '/s', digits: 2, yRange: [0, 26], ticks: [0, 10, 20], refLine: 20, data: both('recv') },
      { title: 'Clients responding', yTitle: '% of connected', unit: '%', digits: 1, yRange: [0, 105], ticks: [0, 50, 100], data: both('resp') },
      { title: 'Server tick rate', yTitle: 'Hz', unit: ' Hz', digits: 2, yRange: [15, 21], ticks: [16, 18, 20], refLine: 18, data: both('tick') },
      { title: 'Server CPU', yTitle: '% of one VM', unit: '%', digits: 1, ticks: ticks.scpu, data: both('scpu') }
    ];
  }

  const range = (a, b, step) => { const r = []; for (let v = a; v <= b + 1e-9; v += step) r.push(v); return r; };

  // Height of each chart for a given width (the plot area keeps the paper's proportions).
  const HEIGHTS = {
    growth: w => Math.round(w / 1.62),
    clientcpu: w => Math.round(w / 1.75),
    ladder: (w, narrow) => panelGeometry({ cols: 2, ratio: 2.2, panels: new Array(6) }, w, narrow).h,
    hold300: (w, narrow) => panelGeometry({ cols: 2, ratio: 2.2, panels: new Array(6) }, w, narrow).h,
    holdall: (w, narrow) => panelGeometry({ cols: 2, ratio: 2.9, panels: new Array(8), xTitleBottomOnly: true }, w, narrow).h,
    runs: (w, narrow) => (narrow ? 700 : Math.round(w / 2.15) + 40)
  };

  const BUILDERS = {
    async growth(base, p, size) {
      const f = fonts(size.narrow);
      const x = [], y = [];
      for (let n = 0; n <= 300; n += 5) { x.push(n); y.push(20 * n * (16 + 12 * n) / 1e6); }
      const pts = [[100, 2.43], [200, 9.66], [300, 21.7]];
      return {
        traces: [
          { type: 'scatter', mode: 'lines', x, y, name: 'Calculated', line: { color: p.pure, width: 1.8 }, hovertemplate: '%{x} clients: %{y:.2f} MB/s<extra></extra>' },
          { type: 'scatter', mode: 'markers+text', x: pts.map(q => q[0]), y: pts.map(q => q[1]), text: pts.map(q => String(q[1])), textposition: 'top left', textfont: { family: SERIF, color: p.pure, size: f.tick }, marker: { color: p.pure, size: 7 }, name: 'Labelled', cliponaxis: false, hovertemplate: '%{x} clients: %{y} MB/s<extra></extra>' }
        ],
        layout: {
          showlegend: false, hovermode: 'closest', margin: { l: 58, r: 14, t: 14, b: 50 },
          xaxis: axisStyle(p, f, { title: { text: 'clients', standoff: 6, font: { family: SERIF, size: f.label, color: p.text } }, range: [0, 300], autorange: false, tickvals: range(0, 300, 50) }),
          yaxis: axisStyle(p, f, { title: { text: 'data sent per second (MB)', standoff: 6, font: { family: SERIF, size: f.label, color: p.text } }, range: [0, 24], autorange: false, tickvals: [0, 10, 20] })
        }
      };
    },
    async ladder(base, p, size) {
      const d = await load(base, 'ladder.json');
      return panelFigure({ cols: 2, ratio: 2.2, panels: ladderPanels(d), xRange: [10, 299], xTicks: range(50, 250, 50), xTitle: 'clients', hoverTitle: '%{x} clients', bandShort: 'runs', legendNote: 'shaded band: lowest to highest run' }, p, size);
    },
    async clientcpu(base, p, size) {
      const f = fonts(size.narrow);
      const d = await load(base, 'ladder.json');
      // pgfplots plots every row of the CSV here (xmin=0, xmax=300), so the 1-client state is included.
      const line = (key, metric, name, color, width, dash) => ({ type: 'scatter', mode: 'lines', x: d[key].n, y: d[key][metric], name, line: { color: p[color], width, dash, simplify: false }, hovertemplate: `${name}: %{y:.1f}%<extra></extra>` });
      return {
        traces: [
          line('cpp', 'ccpu_mean', 'client VMs, C++ test', 'blue', 1.8, 'solid'),
          line('enet', 'ccpu_mean', 'client VMs, ENet test', 'orange', 1.8, 'dash'),
          line('cpp', 'scpu_mean', 'C++ server VM', 'blue', 1, 'dot'),
          line('enet', 'scpu_mean', 'ENet server VM', 'orange', 1, 'dashdot')
        ],
        layout: {
          hovermode: 'x unified', margin: { l: 58, r: 16, t: 14, b: 50 },
          legend: { x: 0.02, y: 0.98, xanchor: 'left', yanchor: 'top', bgcolor: p.dark ? 'rgba(22,22,22,0.9)' : '#fff', bordercolor: p.axis, borderwidth: 1, itemwidth: 30, tracegroupgap: 0, font: { family: SERIF, color: p.text, size: f.tick } },
          xaxis: axisStyle(p, f, { title: { text: 'clients', standoff: 6, font: { family: SERIF, size: f.label, color: p.text } }, range: [0, 300], autorange: false, tickvals: range(0, 300, 50), unifiedhovertitle: { text: '%{x} clients' } }),
          yaxis: axisStyle(p, f, { title: { text: 'CPU (%)', standoff: 6, font: { family: SERIF, size: f.label, color: p.text } }, range: [0, 100], autorange: false, tickvals: range(0, 100, 20) })
        }
      };
    },
    async hold300(base, p, size) {
      const h = await load(base, 'holds.json');
      const pick = holdPanels(h, 300);
      const panels = sixPanels(key => metric => pick(key, metric), 'missed snapshots per 10 s window', { gaps: [0, 50, 100, 150], scpu: [0, 5, 10, 15, 20] });
      return panelFigure({ cols: 2, ratio: 2.2, panels, xRange: [0, 20], xTicks: range(0, 20, 2), xTitle: 'minutes into the hold', hoverTitle: 'minute %{x:.2f}', bandShort: 'IQR', names: HOLD_NAMES, legendNote: 'band: 25th to 75th percentile' }, p, size);
    },
    async holdall(base, p, size) {
      const h = await load(base, 'holds.json');
      const panels = [];
      for (const t of [180, 260, 270, 300]) {
        const pick = holdPanels(h, t);
        const both = metric => ({ cpp: pick('cpp', metric), enet: pick('enet', metric) });
        panels.push({ title: `Packet gaps, ${t} clients`, yTitle: 'missed snapshots<br>per 10 s window', unit: '', digits: 1, yRange: [0, 160], ticks: [0, 50, 100, 150], data: both('gaps') });
        panels.push({ title: `Latency, ${t} clients`, yTitle: 'ms', unit: ' ms', digits: 1, yRange: [0, 50], ticks: [0, 20, 40], data: both('ping') });
      }
      return panelFigure({ cols: 2, ratio: 2.9, panels, xRange: [0, 20], xTicks: range(0, 20, 2), xTitle: 'minutes into the hold', xTitleBottomOnly: true, hoverTitle: 'minute %{x:.2f}', bandShort: 'IQR', names: HOLD_NAMES, legendNote: 'band: 25th to 75th percentile' }, p, size);
    },
    async runs(base, p, size) {
      const d = await load(base, 'runs.json');
      const narrow = size.narrow, f = fonts(narrow);
      const cats = [['Ladder<br>10–150', 'ladder_%_10to150'], ['Ladder<br>200–299', 'ladder_%_200to299'], ['Hold<br>180', 'hold_180_%'], ['Hold<br>260', 'hold_260_%'], ['Hold<br>270', 'hold_270_%'], ['Hold<br>300', 'hold_300_%']];
      const m = { l: 62, r: 16, t: 34, b: narrow ? 130 : 96, hgap: 76, vgap: 96 };
      const cells = grid(narrow ? 2 : 1, narrow ? 1 : 2, size.w, size.h, m);
      const traces = [];
      const panels = [{ metric: 'ping', title: '(a) Mean ping per run (H1)', yTitle: 'ms' }, { metric: 'gaps', title: '(b) Snapshot gaps per run (H2)', yTitle: 'gaps + 1 (log scale)' }];
      const layout = { hovermode: 'closest', margin: { l: m.l, r: m.r, t: m.t, b: m.b }, legend: legendBottom(p, f), annotations: [] };
      panels.forEach((panel, i) => {
        const xa = i ? 'x2' : 'x', ya = i ? 'y2' : 'y', cell = cells[i];
        for (const [key, suffix, off, symbol] of [['cpp', 'CPP', -0.14, 'circle-open'], ['enet', 'ENet', 0.14, 'triangle-up-open']]) {
          const s = SERIES[key], x = [], y = [], cd = [];
          cats.forEach(([label, pattern], c) => {
            const values = d[`${pattern.replace('%', panel.metric)}_${suffix}`];
            values.forEach((v, run) => { x.push(c + 1 + off); y.push(panel.metric === 'gaps' ? v + 1 : v); cd.push([run + 1, v, label.replace('<br>', ' ')]); });
          });
          traces.push({
            type: 'scatter', mode: 'markers', x, y, xaxis: xa, yaxis: ya, name: s.name, legendgroup: key, showlegend: i === 0, customdata: cd,
            marker: { symbol, size: key === 'cpp' ? 6 : 7, color: p[s.color], line: { width: 1.2, color: p[s.color] } },
            hovertemplate: panel.metric === 'gaps' ? `${s.short}, %{customdata[2]}, run %{customdata[0]}: %{customdata[1]:,} gaps<extra></extra>` : `${s.short}, %{customdata[2]}, run %{customdata[0]}: %{y:.2f} ms<extra></extra>`
          });
        }
        // Only horizontal grid lines (ymajorgrids); the log axis shows 10^0, 10^2, 10^4 as pgfplots does.
        layout[i ? 'xaxis2' : 'xaxis'] = axisStyle(p, f, { domain: cell.x, anchor: ya, range: [0.4, 6.6], autorange: false, tickvals: [1, 2, 3, 4, 5, 6], ticktext: cats.map(c => c[0]), showgrid: false, ticks: '', mirror: true, tickfont: { family: SERIF, size: narrow ? 10 : 11, color: p.text } });
        layout[i ? 'yaxis2' : 'yaxis'] = i
          ? axisStyle(p, f, { domain: cell.y, anchor: xa, type: 'log', range: [Math.log10(0.7), Math.log10(40000)], autorange: false, tickvals: [1, 100, 10000], ticktext: ['10<sup>0</sup>', '10<sup>2</sup>', '10<sup>4</sup>'], minor: { ticks: '' }, title: { text: panel.yTitle, standoff: 6, font: { family: SERIF, size: f.label, color: p.text } } })
          : axisStyle(p, f, { domain: cell.y, anchor: xa, range: [27, 41], autorange: false, tickvals: [30, 35, 40], title: { text: panel.yTitle, standoff: 6, font: { family: SERIF, size: f.label, color: p.text } } });
        layout.annotations.push({ text: `<b>${panel.title}</b>`, xref: 'paper', yref: 'paper', x: (cell.x[0] + cell.x[1]) / 2, y: cell.y[1], xanchor: 'center', yanchor: 'bottom', yshift: 7, showarrow: false, font: { family: SERIF, size: f.title, color: p.text } });
      });
      traces.push(titleNote(p, f, 'one mark per run, 8 runs per server'));
      return { traces, layout };
    }
  };

  function baseLayout(p, size) {
    return {
      autosize: true, height: size.h, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
      font: { color: p.text, family: SERIF, size: size.narrow ? 11 : 12 },
      hoverlabel: { bgcolor: p.background, bordercolor: p.axis, font: { family: SERIF, color: p.text, size: 13 } },
      modebar: { bgcolor: 'rgba(0,0,0,0)', color: p.dark ? '#ffffff70' : '#00000060', activecolor: p.text },
      dragmode: 'zoom', uirevision: 'paperchart'
    };
  }

  const charts = [];
  async function render(chart) {
    const p = palette();
    const narrow = NARROW.matches;
    const w = chart.plot.clientWidth;
    if (!w) return;
    const size = { w, h: HEIGHTS[chart.key](w, narrow), narrow };
    chart.plot.style.height = size.h + 'px';
    const fig = await BUILDERS[chart.key](chart.base, p, size);
    const layout = { ...baseLayout(p, size), ...fig.layout };
    await Plotly.react(chart.plot, fig.traces, layout, {
      responsive: false, displaylogo: false, displayModeBar: 'hover', scrollZoom: false,
      modeBarButtonsToRemove: ['select2d', 'lasso2d', 'autoScale2d'],
      toImageButtonOptions: { format: 'svg', filename: `nodestrike-${chart.key}` }
    });
    // The legend line that only carries a note (no marks) is not clickable.
    if (!chart.legendBound) {
      chart.legendBound = true;
      chart.plot.on('plotly_legendclick', e => (e.data[e.curveNumber].meta === 'note' ? false : true));
      chart.plot.on('plotly_legenddoubleclick', e => (e.data[e.curveNumber].meta === 'note' ? false : true));
    }
    chart.drawn = { w: size.w, narrow: size.narrow, dark: p.dark };
  }

  let queued = false;
  function rerender(force) {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const dark = palette().dark;
      for (const chart of charts) {
        const d = chart.drawn;
        if (!d || force || d.dark !== dark || d.narrow !== NARROW.matches || d.w !== chart.plot.clientWidth) render(chart).catch(fail(chart));
      }
    });
  }

  const fail = chart => error => {
    console.error(error);
    try { Plotly.purge(chart.plot); } catch (_) { /* nothing drawn */ }
    chart.figure.querySelector('.paperchart-error').hidden = false;
  };

  for (const figure of figures) {
    const chart = { figure, key: figure.dataset.chart, base: figure.dataset.base, plot: figure.querySelector('.paperchart-plot') };
    if (!BUILDERS[chart.key]) continue;
    charts.push(chart);
    render(chart).catch(fail(chart));
  }

  // Theme: PaperMod toggles `dark` on <body> (and the head script may set it on <html>); recolour in place.
  const observer = new MutationObserver(() => rerender(false));
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  const toggle = document.getElementById('theme-toggle');
  if (toggle) toggle.addEventListener('click', () => setTimeout(() => rerender(false), 0));
  // Layout: re-lay out panels when the width changes or the page crosses the narrow breakpoint.
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => rerender(false));
    charts.forEach(c => ro.observe(c.plot));
  } else {
    window.addEventListener('resize', () => rerender(false));
  }
  NARROW.addEventListener('change', () => rerender(true));
})();
