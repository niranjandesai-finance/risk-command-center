/* ---------------------------------------------------------------------
 * montecarlo.js — Monte Carlo forward simulation of portfolio value
 * using correlated GBM shocks across the same asset set as data.js.
 * Renders a spaghetti plot (decimated for perf) + percentile bands
 * + a terminal-value distribution histogram.
 * ------------------------------------------------------------------- */

const MonteCarloModule = (() => {
  let pathChart = null;
  let histChart = null;

  /**
   * Simulates `numPaths` portfolio value paths over `horizonDays` sessions.
   * Returns full-resolution paths (for stats) — caller decimates for plotting.
   */
  function simulate(numPaths, horizonDays, volMultiplier = 1, seed = 777) {
    const rng = makeRng(seed);
    const L = cholesky(CORRELATION);
    const n = ASSETS.length;
    const paths = Array.from({ length: numPaths }, () => new Float64Array(horizonDays + 1));

    // Preallocated scratch buffers — avoids ~1.5M small-array allocations
    // when numPaths * horizonDays gets large (e.g. 3000 paths x 252 days).
    const z = new Float64Array(n);
    const shocks = new Float64Array(n);
    const muDaily = new Float64Array(n);
    const volDaily = new Float64Array(n);
    const weight = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      muDaily[i] = ASSETS[i].muDaily;
      volDaily[i] = ASSETS[i].volDaily * volMultiplier;
      weight[i] = ASSETS[i].weight;
    }

    for (let p = 0; p < numPaths; p++) {
      let value = PORTFOLIO_VALUE;
      paths[p][0] = value;
      for (let t = 1; t <= horizonDays; t++) {
        for (let i = 0; i < n; i++) z[i] = randNormal(rng);
        for (let i = 0; i < n; i++) {
          let s = 0;
          for (let k = 0; k <= i; k++) s += L[i][k] * z[k];
          shocks[i] = s;
        }
        let r = 0;
        for (let i = 0; i < n; i++) {
          const vol = volDaily[i];
          const assetReturn = muDaily[i] - 0.5 * vol * vol + vol * shocks[i];
          r += weight[i] * assetReturn;
        }
        value = value * (1 + r);
        paths[p][t] = value;
      }
    }
    return paths;
  }

  function decimate(paths, stepEvery) {
    return paths.map((p) => {
      const out = [];
      for (let i = 0; i < p.length; i += stepEvery) out.push(p[i]);
      if ((p.length - 1) % stepEvery !== 0) out.push(p[p.length - 1]);
      return out;
    });
  }

  function render(numPaths, horizonDays, volMultiplier) {
    const t0 = performance.now();
    const paths = simulate(numPaths, horizonDays, volMultiplier);
    const terminal = paths.map((p) => p[p.length - 1]);

    const meanTerm = mean(terminal);
    const p5 = percentile(terminal, 5);
    const p95 = percentile(terminal, 95);
    const worstCase = Math.min(...terminal);
    const bestCase = Math.max(...terminal);
    const probLoss = terminal.filter((v) => v < PORTFOLIO_VALUE).length / terminal.length;

    document.getElementById('mc-mean').textContent = fmtINR(meanTerm);
    document.getElementById('mc-p5').textContent = fmtINR(p5);
    document.getElementById('mc-p95').textContent = fmtINR(p95);
    document.getElementById('mc-worst').textContent = fmtINR(worstCase);
    document.getElementById('mc-best').textContent = fmtINR(bestCase);
    document.getElementById('mc-probloss').textContent = fmtPct(probLoss, 1);
    document.getElementById('mc-count').textContent = numPaths.toLocaleString('en-US');

    // Decimate for rendering: cap plotted points per path so 1000+ lines stay smooth.
    const stepEvery = Math.max(1, Math.ceil(horizonDays / 60));
    const plotPaths = decimate(paths, stepEvery);
    const labelsFull = Array.from({ length: horizonDays + 1 }, (_, i) => i);
    const labels = [];
    for (let i = 0; i < labelsFull.length; i += stepEvery) labels.push(labelsFull[i]);
    if ((labelsFull.length - 1) % stepEvery !== 0) labels.push(labelsFull[labelsFull.length - 1]);

    // Percentile band per plotted time step, computed from FULL path set.
    const bandLow = [], bandHigh = [], bandMid = [];
    for (let col = 0; col < labels.length; col++) {
      const t = labels[col];
      const slice = paths.map((p) => p[t]);
      bandLow.push(percentile(slice, 5));
      bandHigh.push(percentile(slice, 95));
      bandMid.push(percentile(slice, 50));
    }

    const spaghettiDatasets = plotPaths.slice(0, numPaths).map((p) => ({
      data: p,
      borderColor: 'rgba(57, 135, 229, 0.06)',
      borderWidth: 1,
      pointRadius: 0,
      fill: false,
      tension: 0.15,
      order: 3,
    }));

    const bandDatasets = [
      {
        label: '5th percentile',
        data: bandLow,
        borderColor: 'rgba(217, 89, 38, 0.9)',
        borderWidth: 2,
        borderDash: [5, 4],
        pointRadius: 0,
        fill: false,
        tension: 0.15,
        order: 1,
      },
      {
        label: 'Median path',
        data: bandMid,
        borderColor: '#3987e5',
        borderWidth: 2.5,
        pointRadius: 0,
        fill: false,
        tension: 0.15,
        order: 0,
      },
      {
        label: '95th percentile',
        data: bandHigh,
        borderColor: 'rgba(25, 158, 112, 0.9)',
        borderWidth: 2,
        borderDash: [5, 4],
        pointRadius: 0,
        fill: false,
        tension: 0.15,
        order: 1,
      },
    ];

    const ctx = document.getElementById('mcPathChart').getContext('2d');
    if (pathChart) pathChart.destroy();
    pathChart = new Chart(ctx, {
      type: 'line',
      data: { labels, datasets: [...spaghettiDatasets, ...bandDatasets] },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            display: true,
            labels: {
              color: '#9fb0c3',
              font: { size: 11 },
              filter: (item) => ['5th percentile', 'Median path', '95th percentile'].includes(item.text),
            },
          },
          tooltip: {
            backgroundColor: '#0d1119',
            borderColor: '#1f2937',
            borderWidth: 1,
            titleColor: '#e6edf7',
            bodyColor: '#9fb0c3',
            filter: (item) => !!item.dataset.label,
            callbacks: {
              title: (items) => `Day ${items[0].label}`,
              label: (item) => `${item.dataset.label}: ${fmtINR(item.raw)}`,
            },
          },
        },
        scales: {
          x: {
            ticks: { color: '#6b7a8f', maxTicksLimit: 10, font: { size: 10 } },
            grid: { color: 'rgba(255,255,255,0.04)' },
            title: { display: true, text: 'Trading days forward', color: '#6b7a8f', font: { size: 11 } },
          },
          y: {
            ticks: { color: '#6b7a8f', font: { size: 10 }, callback: (v) => '₹' + fmtCompactINR(v) },
            grid: { color: 'rgba(255,255,255,0.06)' },
            title: { display: true, text: 'Portfolio value', color: '#6b7a8f', font: { size: 11 } },
          },
        },
      },
    });

    // Terminal-value distribution histogram
    const bins = 36;
    const min = Math.min(...terminal), max = Math.max(...terminal);
    const width = (max - min) / bins || 1;
    const counts = new Array(bins).fill(0);
    terminal.forEach((v) => {
      let idx = Math.floor((v - min) / width);
      if (idx >= bins) idx = bins - 1;
      if (idx < 0) idx = 0;
      counts[idx]++;
    });
    const histLabels = counts.map((_, i) => '₹' + fmtCompactINR(min + width * (i + 0.5)));

    const hctx = document.getElementById('mcHistChart').getContext('2d');
    if (histChart) histChart.destroy();
    histChart = new Chart(hctx, {
      type: 'bar',
      data: {
        labels: histLabels,
        datasets: [{
          data: counts,
          backgroundColor: (ctxD) => {
            const v = min + width * (ctxD.dataIndex + 0.5);
            return v < PORTFOLIO_VALUE ? 'rgba(217, 89, 38, 0.55)' : 'rgba(25, 158, 112, 0.45)';
          },
          borderColor: (ctxD) => {
            const v = min + width * (ctxD.dataIndex + 0.5);
            return v < PORTFOLIO_VALUE ? '#d95926' : '#199e70';
          },
          borderWidth: 1,
          borderRadius: 2,
          categoryPercentage: 1.0,
          barPercentage: 1.0,
        }],
      },
      options: {
        animation: { duration: 200 },
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0d1119',
            borderColor: '#1f2937',
            borderWidth: 1,
            titleColor: '#e6edf7',
            bodyColor: '#9fb0c3',
            callbacks: {
              title: (items) => `≈ ${items[0].label}`,
              label: (item) => `${item.raw} simulations`,
            },
          },
        },
        scales: {
          x: {
            ticks: { color: '#6b7a8f', maxTicksLimit: 8, font: { size: 10 } },
            grid: { display: false },
            title: { display: true, text: 'Ending portfolio value', color: '#6b7a8f', font: { size: 11 } },
          },
          y: {
            ticks: { color: '#6b7a8f', font: { size: 10 } },
            grid: { color: 'rgba(255,255,255,0.06)' },
            title: { display: true, text: 'Simulations', color: '#6b7a8f', font: { size: 11 } },
          },
        },
      },
    });

    const elapsed = (performance.now() - t0).toFixed(0);
    document.getElementById('mc-runtime').textContent = `${elapsed} ms`;
  }

  return { render, simulate };
})();
