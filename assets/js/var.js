/* ---------------------------------------------------------------------
 * var.js — Value-at-Risk calculator: historical simulation + parametric
 * (variance-covariance) methods, with adjustable confidence & horizon.
 * ------------------------------------------------------------------- */

const VarModule = (() => {
  let chart = null;

  function computeHistoricalVar(confidence, horizonDays, portfolioValue) {
    const alpha = 1 - confidence;
    const dailyReturns = HISTORY.portfolioReturns;
    const dailyVarPct = -percentile(dailyReturns, alpha * 100); // positive number = loss fraction
    const scaled = dailyVarPct * Math.sqrt(horizonDays);
    return { pct: scaled, dollar: scaled * portfolioValue };
  }

  function computeParametricVar(confidence, horizonDays, portfolioValue) {
    const { mu, sigma } = portfolioStats();
    const z = -normInv(1 - confidence); // positive z for the loss tail
    const horizonMu = mu * horizonDays;
    const horizonSigma = sigma * Math.sqrt(horizonDays);
    const pct = z * horizonSigma - horizonMu;
    return { pct: Math.max(pct, 0), dollar: Math.max(pct, 0) * portfolioValue };
  }

  function expectedShortfall(confidence, horizonDays, portfolioValue) {
    const alpha = 1 - confidence;
    const sorted = [...HISTORY.portfolioReturns].sort((a, b) => a - b);
    const cut = Math.max(1, Math.floor(alpha * sorted.length));
    const tail = sorted.slice(0, cut);
    const esDailyPct = -mean(tail);
    const scaled = esDailyPct * Math.sqrt(horizonDays);
    return { pct: scaled, dollar: scaled * portfolioValue };
  }

  // Vertical marker-line plugin (no external annotation plugin dependency).
  const markerLinePlugin = {
    id: 'markerLines',
    afterDatasetsDraw(c, args, options) {
      const markers = options && options.markers;
      if (!markers || !markers.length) return;
      const { ctx, chartArea, scales } = c;
      ctx.save();
      markers.forEach((m) => {
        const x = scales.x.getPixelForValue(m.x);
        if (x < chartArea.left || x > chartArea.right) return;
        ctx.beginPath();
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 2;
        ctx.setLineDash(m.dash || []);
        ctx.moveTo(x, chartArea.top);
        ctx.lineTo(x, chartArea.bottom);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = m.color;
        ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = m.align || 'left';
        ctx.fillText(m.label, x + (m.align === 'right' ? -6 : 6), chartArea.top + 14 + (m.offset || 0));
      });
      ctx.restore();
    },
  };

  function buildHistogram(returns, bins = 40) {
    const min = Math.min(...returns), max = Math.max(...returns);
    const width = (max - min) / bins;
    const counts = new Array(bins).fill(0);
    returns.forEach((r) => {
      let idx = Math.floor((r - min) / width);
      if (idx >= bins) idx = bins - 1;
      if (idx < 0) idx = 0;
      counts[idx]++;
    });
    const labels = counts.map((_, i) => min + width * (i + 0.5));
    return { labels, counts };
  }

  function render(confidence, horizonDays, portfolioValue = PORTFOLIO_VALUE) {
    const hist = computeHistoricalVar(confidence, horizonDays, portfolioValue);
    const param = computeParametricVar(confidence, horizonDays, portfolioValue);
    const es = expectedShortfall(confidence, horizonDays, portfolioValue);

    document.getElementById('var-hist-dollar').textContent = fmtINR(hist.dollar);
    document.getElementById('var-hist-pct').textContent = fmtPct(hist.pct);
    document.getElementById('var-param-dollar').textContent = fmtINR(param.dollar);
    document.getElementById('var-param-pct').textContent = fmtPct(param.pct);
    document.getElementById('var-es-dollar').textContent = fmtINR(es.dollar);
    document.getElementById('var-es-pct').textContent = fmtPct(es.pct);

    const { labels, counts } = buildHistogram(HISTORY.portfolioReturns, 42);
    const ctx = document.getElementById('varChart').getContext('2d');

    const dailyHistVarReturn = -hist.pct / Math.sqrt(horizonDays);
    const dailyParamVarReturn = -param.pct / Math.sqrt(horizonDays);

    const binLabels = labels.map((l) => (l * 100).toFixed(2) + '%');

    // getPixelForValue needs the same category scale as the bars, so map
    // the VaR return level onto the nearest histogram bin label position.
    const nearestBinLabel = (target) => {
      let best = 0, bestDist = Infinity;
      labels.forEach((l, i) => {
        const dist = Math.abs(l - target);
        if (dist < bestDist) { bestDist = dist; best = i; }
      });
      return binLabels[best];
    };

    const markers = [
      { x: nearestBinLabel(dailyHistVarReturn), color: '#d95926', label: `Historical VaR ${Math.round(confidence * 100)}%`, dash: [], align: 'left', offset: 0 },
      { x: nearestBinLabel(dailyParamVarReturn), color: '#199e70', label: `Parametric VaR ${Math.round(confidence * 100)}%`, dash: [6, 4], align: 'left', offset: 16 },
    ];

    const cfg = {
      type: 'bar',
      data: {
        labels: binLabels,
        datasets: [{
          label: 'Daily portfolio return frequency',
          data: counts,
          backgroundColor: labels.map((l) =>
            l < 0 ? 'rgba(217, 89, 38, 0.55)' : 'rgba(57, 135, 229, 0.55)'),
          borderColor: labels.map((l) => (l < 0 ? '#d95926' : '#3987e5')),
          borderWidth: 1,
          borderRadius: 2,
          categoryPercentage: 1.0,
          barPercentage: 1.0,
        }],
      },
      options: {
        animation: { duration: 250 },
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0d1119',
            borderColor: '#1f2937',
            borderWidth: 1,
            titleColor: '#e6edf7',
            bodyColor: '#9fb0c3',
            callbacks: {
              title: (items) => `Daily return ≈ ${items[0].label}`,
              label: (item) => `Occurrences: ${item.raw}`,
            },
          },
          markerLines: { markers },
        },
        scales: {
          x: {
            offset: true,
            ticks: { color: '#6b7a8f', maxTicksLimit: 10, font: { size: 10 } },
            grid: { color: 'rgba(255,255,255,0.04)' },
            title: { display: true, text: 'Daily portfolio return', color: '#6b7a8f', font: { size: 11 } },
          },
          y: {
            ticks: { color: '#6b7a8f', font: { size: 10 } },
            grid: { color: 'rgba(255,255,255,0.06)' },
            title: { display: true, text: 'Trading days', color: '#6b7a8f', font: { size: 11 } },
          },
        },
      },
      plugins: [markerLinePlugin],
    };

    if (chart) chart.destroy();
    chart = new Chart(ctx, cfg);
  }

  return { render };
})();
