// Interactive redraws of the NodeStrike paper's data figures (shortcode "paperchart").
// Data: static/data/nodestrike/*.json, converted from the CSVs the paper's pgfplots figures use.
// Colours follow the site theme (PaperMod toggles `dark` on <body>) and update live.
(() => {
  if (!window.Plotly) return;
  const figures = [...document.querySelectorAll('.paperchart')];
  if (!figures.length) return;

  const NARROW = window.matchMedia('(max-width: 639px)');
  const requests = new Map();
  const load = (base, name) => {
    const url = base + name;
    if (!requests.has(url)) requests.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(`paperchart: ${url} ${r.status}`); return r.json(); }));
    return requests.get(url);
  };

  function palette() {
    const dark = document.documentElement.classList.contains('dark') || document.body.classList.contains('dark');
    return dark
      ? { dark, text: '#ddd', grid: '#ffffff20', axis: '#ffffff40', background: '#1d1e20', blue: '#6aafff', orange: '#ffb16b', blueBand: 'rgba(106,175,255,0.22)', orangeBand: 'rgba(255,177,107,0.22)', ref: '#9a9a9a' }
      : { dark, text: '#333', grid: '#00000018', axis: '#00000040', background: '#fff', blue: '#1967b3', orange: '#b94f0c', blueBand: 'rgba(25,103,179,0.18)', orangeBand: 'rgba(185,79,12,0.18)', ref: '#8a8a8a' };
  }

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

  const fmt = (v, d) => (v == null || Number.isNaN(v) ? '–' : Number(v).toFixed(d));

  // Multi-panel line charts with a band per series (ladder and holds).
  function panelFigure(spec, p, size) {
    const narrow = size.narrow;
    const cols = narrow ? 1 : spec.cols;
    const rows = Math.ceil(spec.panels.length / cols);
    const m = { l: narrow ? 58 : 66, r: 12, t: narrow ? 86 : 58, b: 48, hgap: 78, vgap: spec.xTitleBottomOnly && !narrow ? 70 : 92 };
    const cells = grid(rows, cols, size.w, size.h, m);
    const traces = [], shapes = [], annotations = [], layout = {};
    spec.panels.forEach((panel, i) => {
      const cell = cells[i], n = i + 1, xa = 'x' + (i ? n : ''), ya = 'y' + (i ? n : '');
      for (const key of ['cpp', 'enet']) {
        const s = SERIES[key], d = panel.data[key];
        const x = d.x, lo = d.lo, hi = d.hi, y = d.y;
        traces.push({ type: 'scatter', mode: 'lines', x, y: lo, xaxis: xa, yaxis: ya, line: { width: 0, color: p[s.band] }, hoverinfo: 'skip', showlegend: false, legendgroup: key });
        traces.push({ type: 'scatter', mode: 'lines', x, y: hi, xaxis: xa, yaxis: ya, line: { width: 0, color: p[s.band] }, fill: 'tonexty', fillcolor: p[s.band], hoverinfo: 'skip', showlegend: false, legendgroup: key });
        traces.push({
          type: 'scatter', mode: 'lines', x, y, xaxis: xa, yaxis: ya, name: spec.names ? spec.names[key] : s.name, legendgroup: key, showlegend: i === 0,
          line: { color: p[s.color], width: 2, dash: s.dash, simplify: false },
          customdata: lo.map((v, j) => [v, hi[j]]),
          hovertemplate: `${s.short}: %{y:.${panel.digits}f}${panel.unit} <span style="opacity:.7">(${spec.bandShort} %{customdata[0]:.${panel.digits}f}–%{customdata[1]:.${panel.digits}f})</span><extra></extra>`
        });
      }
      const showX = narrow || !spec.xTitleBottomOnly || cell.row === rows - 1;
      layout['xaxis' + (i ? n : '')] = {
        domain: cell.x, anchor: ya, range: spec.xRange, autorange: false, tick0: 0, dtick: spec.dtick, title: { text: showX ? spec.xTitle : '', standoff: 6 },
        gridcolor: p.grid, linecolor: p.axis, zeroline: false, showline: true, mirror: true, ticks: 'outside', tickcolor: p.axis,
        unifiedhovertitle: { text: spec.hoverTitle }
      };
      layout['yaxis' + (i ? n : '')] = {
        domain: cell.y, anchor: xa, title: { text: panel.yTitle, standoff: 6 }, gridcolor: p.grid, linecolor: p.axis, zeroline: false,
        showline: true, mirror: true, ticks: 'outside', tickcolor: p.axis, rangemode: 'tozero',
        ...(panel.yRange ? { range: panel.yRange, autorange: false } : { autorange: true })
      };
      annotations.push({ text: `<b>${panel.title}</b>`, xref: 'paper', yref: 'paper', x: (cell.x[0] + cell.x[1]) / 2, y: cell.y[1], xanchor: 'center', yanchor: 'bottom', yshift: 6, showarrow: false, font: { size: 13, color: p.text } });
      if (panel.refLine != null) shapes.push({ type: 'line', xref: xa, yref: ya, x0: spec.xRange[0], x1: spec.xRange[1], y0: panel.refLine, y1: panel.refLine, line: { color: p.ref, width: 1.2, dash: 'dash' }, layer: 'below' });
    });
    return {
      traces,
      layout: { ...layout, shapes, annotations, margin: { l: m.l, r: m.r, t: m.t, b: m.b }, legend: legendTop(p, narrow), hovermode: 'x unified' }
    };
  }

  // One legend per figure, on a single line above the panels (the band note is HTML above the chart).
  function legendTop(p, narrow) {
    return { orientation: 'h', x: 0.5, xanchor: 'center', y: 1, yanchor: 'top', yref: 'container', bgcolor: 'rgba(0,0,0,0)', font: { color: p.text, size: narrow ? 12 : 13 } };
  }

  function ladderPanels(d) {
    // pgfplots draws xmin=10..xmax=299: the 1-client warm-up state is left out (the 300-client state is not in the data).
    const pick = (key, metric) => {
      const s = d[key], keep = s.n.map((n, i) => (n >= 10 && n <= 299 ? i : -1)).filter(i => i >= 0);
      const col = c => keep.map(i => s[`${metric}_${c}`][i]);
      return { x: keep.map(i => s.n[i]), y: col('mean'), lo: col('min'), hi: col('max') };
    };
    return sixPanels(key => metric => pick(key, metric), 'missed snapshots per state');
  }

  function holdPanels(h, target) {
    const pick = (key, metric) => { const s = h[`${key}_${target}`]; return { x: s.min, y: s[`${metric}_med`], lo: s[`${metric}_q1`], hi: s[`${metric}_q3`] }; };
    return pick;
  }

  function sixPanels(get, gapsTitle) {
    const both = metric => ({ cpp: get('cpp')(metric), enet: get('enet')(metric) });
    return [
      { title: 'Latency (ping proxy)', yTitle: 'ms', unit: ' ms', digits: 1, data: both('ping') },
      { title: 'Packet gaps', yTitle: gapsTitle, unit: '', digits: 1, data: both('gaps') },
      { title: 'Packet handling', yTitle: 'snapshots/s per client', unit: '/s', digits: 2, yRange: [0, 26], refLine: 20, data: both('recv') },
      { title: 'Clients responding', yTitle: '% of connected', unit: '%', digits: 1, yRange: [0, 105], data: both('resp') },
      { title: 'Server tick rate', yTitle: 'Hz', unit: ' Hz', digits: 2, yRange: [15, 21], refLine: 18, data: both('tick') },
      { title: 'Server CPU', yTitle: '% of one VM', unit: '%', digits: 1, data: both('scpu') }
    ];
  }

  const BUILDERS = {
    async growth(base, p, size) {
      const x = [], y = [];
      for (let n = 0; n <= 300; n += 5) { x.push(n); y.push(20 * n * (16 + 12 * n) / 1e6); }
      const pts = [[100, 2.43], [200, 9.66], [300, 21.7]];
      return {
        traces: [
          { type: 'scatter', mode: 'lines', x, y, name: 'Calculated', line: { color: p.blue, width: 2.2 }, hovertemplate: '%{x} clients: %{y:.2f} MB/s<extra></extra>' },
          { type: 'scatter', mode: 'markers+text', x: pts.map(q => q[0]), y: pts.map(q => q[1]), text: pts.map(q => String(q[1])), textposition: 'top left', textfont: { color: p.blue, size: 12 }, marker: { color: p.blue, size: 8 }, name: 'Labelled', hovertemplate: '%{x} clients: %{y} MB/s<extra></extra>' }
        ],
        layout: {
          showlegend: false, hovermode: 'closest', margin: { l: 62, r: 16, t: 16, b: 50 },
          xaxis: { title: { text: 'clients' }, range: [0, 300], autorange: false, dtick: 50, ...axisStyle(p) },
          yaxis: { title: { text: 'data sent per second (MB)' }, range: [0, 24], autorange: false, ...axisStyle(p) }
        }
      };
    },
    async ladder(base, p, size) {
      const d = await load(base, 'ladder.json');
      return panelFigure({ cols: 2, panels: ladderPanels(d), xRange: [10, 299], dtick: 50, xTitle: 'clients', hoverTitle: '%{x} clients', bandShort: 'runs' }, p, size);
    },
    async clientcpu(base, p, size) {
      const d = await load(base, 'ladder.json');
      const line = (key, metric, name, color, width, dash) => ({ type: 'scatter', mode: 'lines', x: d[key].n, y: d[key][metric], name, line: { color: p[color], width, dash, simplify: false }, hovertemplate: `${name}: %{y:.1f}%<extra></extra>` });
      return {
        traces: [
          line('cpp', 'ccpu_mean', 'client VMs, C++ test', 'blue', 2.2, 'solid'),
          line('enet', 'ccpu_mean', 'client VMs, ENet test', 'orange', 2.2, 'dash'),
          line('cpp', 'scpu_mean', 'C++ server VM', 'blue', 1.3, 'dot'),
          line('enet', 'scpu_mean', 'ENet server VM', 'orange', 1.3, 'dashdot')
        ],
        layout: {
          hovermode: 'x unified', margin: { l: 58, r: 16, t: 16, b: 50 },
          legend: { x: 0.02, y: 0.98, xanchor: 'left', yanchor: 'top', bgcolor: p.dark ? 'rgba(29,30,32,0.85)' : 'rgba(255,255,255,0.85)', bordercolor: p.grid, borderwidth: 1, font: { color: p.text, size: size.narrow ? 11 : 12 } },
          xaxis: { title: { text: 'clients' }, range: [0, 300], autorange: false, dtick: 50, unifiedhovertitle: { text: '%{x} clients' }, ...axisStyle(p) },
          yaxis: { title: { text: 'CPU (%)' }, range: [0, 100], autorange: false, ...axisStyle(p) }
        }
      };
    },
    async hold300(base, p, size) {
      const h = await load(base, 'holds.json');
      const pick = holdPanels(h, 300);
      return panelFigure({ cols: 2, panels: sixPanels(key => metric => pick(key, metric), 'missed snapshots per 10 s window'), xRange: [0, 20], dtick: 5, xTitle: 'minutes into the hold', hoverTitle: 'minute %{x:.2f}', bandShort: 'IQR', names: HOLD_NAMES }, p, size);
    },
    async holdall(base, p, size) {
      const h = await load(base, 'holds.json');
      const panels = [];
      for (const t of [180, 260, 270, 300]) {
        const pick = holdPanels(h, t);
        const both = metric => ({ cpp: pick('cpp', metric), enet: pick('enet', metric) });
        panels.push({ title: `Packet gaps, ${t} clients`, yTitle: 'missed snapshots<br>per 10 s window', unit: '', digits: 1, yRange: [0, 160], data: both('gaps') });
        panels.push({ title: `Latency, ${t} clients`, yTitle: 'ms', unit: ' ms', digits: 1, yRange: [0, 50], data: both('ping') });
      }
      return panelFigure({ cols: 2, panels, xRange: [0, 20], dtick: 5, xTitle: 'minutes into the hold', xTitleBottomOnly: true, hoverTitle: 'minute %{x:.2f}', bandShort: 'IQR', names: HOLD_NAMES }, p, size);
    },
    async runs(base, p, size) {
      const d = await load(base, 'runs.json');
      const narrow = size.narrow;
      const cats = [['Ladder<br>10–150', 'ladder_%_10to150'], ['Ladder<br>200–299', 'ladder_%_200to299'], ['Hold<br>180', 'hold_180_%'], ['Hold<br>260', 'hold_260_%'], ['Hold<br>270', 'hold_270_%'], ['Hold<br>300', 'hold_300_%']];
      const m = { l: 62, r: 12, t: 58, b: 58, hgap: 84, vgap: 110 };
      const cells = grid(narrow ? 2 : 1, narrow ? 1 : 2, size.w, size.h, m);
      const traces = [];
      const panels = [{ metric: 'ping', title: '(a) Mean ping per run (H1)', yTitle: 'ms' }, { metric: 'gaps', title: '(b) Snapshot gaps per run (H2)', yTitle: 'gaps + 1 (log scale)' }];
      const layout = { hovermode: 'closest', margin: { l: m.l, r: m.r, t: m.t, b: m.b }, legend: legendTop(p, narrow), annotations: [] };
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
            marker: { symbol, size: key === 'cpp' ? 7 : 8, color: p[s.color], line: { width: 1.4, color: p[s.color] } },
            hovertemplate: panel.metric === 'gaps' ? `${s.short}, %{customdata[2]}, run %{customdata[0]}: %{customdata[1]:,} gaps<extra></extra>` : `${s.short}, %{customdata[2]}, run %{customdata[0]}: %{y:.2f} ms<extra></extra>`
          });
        }
        layout[i ? 'xaxis2' : 'xaxis'] = { domain: cell.x, anchor: ya, range: [0.4, 6.6], autorange: false, tickvals: [1, 2, 3, 4, 5, 6], ticktext: cats.map(c => c[0]), showgrid: false, ...axisStyle(p), tickfont: { size: narrow ? 10 : 11 } };
        layout[i ? 'yaxis2' : 'yaxis'] = i
          ? { domain: cell.y, anchor: xa, type: 'log', range: [Math.log10(0.7), Math.log10(40000)], autorange: false, tickvals: [1, 10, 100, 1000, 10000], ticktext: ['1', '10', '100', '1,000', '10,000'], title: { text: panel.yTitle }, ...axisStyle(p) }
          : { domain: cell.y, anchor: xa, range: [27, 41], autorange: false, title: { text: panel.yTitle }, ...axisStyle(p) };
        layout.annotations.push({ text: `<b>${panel.title}</b>`, xref: 'paper', yref: 'paper', x: (cell.x[0] + cell.x[1]) / 2, y: cell.y[1], xanchor: 'center', yanchor: 'bottom', yshift: 6, showarrow: false, font: { size: 13, color: p.text } });
      });
      return { traces, layout };
    }
  };

  function axisStyle(p) {
    return { gridcolor: p.grid, linecolor: p.axis, tickcolor: p.axis, zeroline: false, showline: true, mirror: true, ticks: 'outside' };
  }

  function baseLayout(p, size) {
    return {
      autosize: true, height: size.h, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
      font: { color: p.text, family: 'system-ui, -apple-system, "Segoe UI", sans-serif', size: size.narrow ? 11 : 12 },
      hoverlabel: { bgcolor: p.background, bordercolor: p.axis, font: { color: p.text, size: 12 } },
      modebar: { bgcolor: 'rgba(0,0,0,0)', color: p.dark ? '#ffffff70' : '#00000060', activecolor: p.text },
      dragmode: 'zoom', uirevision: 'paperchart'
    };
  }

  const charts = [];
  async function render(chart) {
    const p = palette();
    const size = { w: chart.plot.clientWidth, h: chart.plot.clientHeight, narrow: NARROW.matches };
    if (!size.w || !size.h) return;
    const fig = await BUILDERS[chart.key](chart.base, p, size);
    const layout = { ...baseLayout(p, size), ...fig.layout };
    await Plotly.react(chart.plot, fig.traces, layout, {
      responsive: false, displaylogo: false, displayModeBar: 'hover', scrollZoom: false,
      modeBarButtonsToRemove: ['select2d', 'lasso2d', 'autoScale2d'],
      toImageButtonOptions: { format: 'svg', filename: `nodestrike-${chart.key}` }
    });
    chart.drawn = { w: size.w, h: size.h, narrow: size.narrow, dark: p.dark };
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
        if (!d || force || d.dark !== dark || d.narrow !== NARROW.matches || d.w !== chart.plot.clientWidth || d.h !== chart.plot.clientHeight) render(chart).catch(fail(chart));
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
