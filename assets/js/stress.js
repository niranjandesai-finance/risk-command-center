/* ---------------------------------------------------------------------
 * stress.js — stress-test scenarios: market crash, interest-rate shock,
 * volatility spike. Sliders drive an instantaneous repricing of the
 * sample portfolio plus a recomputed post-shock parametric VaR.
 * ------------------------------------------------------------------- */

const StressModule = (() => {
  let barChart = null;

  // Per-stock sensitivity assumptions (illustrative, not calibrated to real
  // beta/rate-sensitivity data). crashBeta scales exposure to a broad market
  // crash; rateSensitivity is an approximate return impact per +100bps of
  // rate shock — negative for higher-multiple IT names (valuation
  // compression), mildly positive for banks (net interest margin), small
  // for defensive FMCG.
  const SENSITIVITY = {
    reliance:  { crashBeta: 1.05, rateSensitivity: -0.02 },
    tcs:       { crashBeta: 0.85, rateSensitivity: -0.04 },
    hdfcbank:  { crashBeta: 1.10, rateSensitivity: 0.02 },
    infy:      { crashBeta: 0.85, rateSensitivity: -0.04 },
    icicibank: { crashBeta: 1.15, rateSensitivity: 0.02 },
    itc:       { crashBeta: 0.65, rateSensitivity: -0.01 },
  };

  function computeShock({ crashPct, rateShockBps, volMultiplier }) {
    const perAsset = ASSETS.map((a) => {
      const s = SENSITIVITY[a.key];
      const crashComponent = crashPct * s.crashBeta;
      const rateComponent = s.rateSensitivity * (rateShockBps / 100);
      const totalReturn = crashComponent + rateComponent;
      const baseValue = PORTFOLIO_VALUE * a.weight;
      const stressedValue = baseValue * (1 + totalReturn);
      return { ...a, baseValue, stressedValue, totalReturn };
    });

    const baseTotal = PORTFOLIO_VALUE;
    const stressedTotal = perAsset.reduce((s, a) => s + a.stressedValue, 0);
    const impactDollar = stressedTotal - baseTotal;
    const impactPct = impactDollar / baseTotal;

    const { mu, sigma } = portfolioStats();
    const stressedSigma = sigma * volMultiplier;
    const z = -normInv(0.05); // 95% confidence, fixed for the stress read-out
    const stressedVarPct = Math.max(z * stressedSigma - mu, 0);
    const stressedVarDollar = stressedVarPct * stressedTotal;

    return { perAsset, baseTotal, stressedTotal, impactDollar, impactPct, stressedVarPct, stressedVarDollar };
  }

  // Fixed status palette (good/warning/serious/critical) — matches palette.md, mode-invariant.
  function severityLabel(impactPct) {
    const a = Math.abs(impactPct);
    if (a < 0.03) return { text: 'LOW', color: '#0ca30c' };
    if (a < 0.10) return { text: 'MODERATE', color: '#fab219' };
    if (a < 0.20) return { text: 'SEVERE', color: '#ec835a' };
    return { text: 'EXTREME', color: '#d03b3b' };
  }

  function render(params) {
    const result = computeShock(params);

    document.getElementById('stress-impact-dollar').textContent =
      (result.impactDollar >= 0 ? '+' : '') + fmtINR(result.impactDollar);
    document.getElementById('stress-impact-pct').textContent =
      (result.impactPct >= 0 ? '+' : '') + fmtPct(result.impactPct);
    document.getElementById('stress-new-value').textContent = fmtINR(result.stressedTotal);
    document.getElementById('stress-var').textContent = fmtINR(result.stressedVarDollar);

    const sev = severityLabel(result.impactPct);
    const badge = document.getElementById('stress-severity');
    badge.textContent = sev.text;
    badge.style.color = sev.color;
    badge.style.borderColor = sev.color;

    const impactEl = document.getElementById('stress-impact-dollar');
    impactEl.style.color = result.impactDollar < 0 ? '#e34948' : '#0ca30c';
    const impactPctEl = document.getElementById('stress-impact-pct');
    impactPctEl.style.color = result.impactDollar < 0 ? '#e34948' : '#0ca30c';

    const ctx = document.getElementById('stressChart').getContext('2d');
    const labels = result.perAsset.map((a) => a.ticker);
    const baseData = result.perAsset.map((a) => a.baseValue);
    const stressedData = result.perAsset.map((a) => a.stressedValue);

    if (barChart) barChart.destroy();
    barChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Baseline',
            data: baseData,
            backgroundColor: 'rgba(57, 135, 229, 0.55)',
            borderColor: '#3987e5',
            borderWidth: 1,
            borderRadius: 3,
          },
          {
            label: 'Stressed',
            data: stressedData,
            backgroundColor: result.perAsset.map((a) => a.totalReturn < 0 ? 'rgba(217, 89, 38, 0.55)' : 'rgba(25, 158, 112, 0.5)'),
            borderColor: result.perAsset.map((a) => a.totalReturn < 0 ? '#d95926' : '#199e70'),
            borderWidth: 1,
            borderRadius: 3,
          },
        ],
      },
      options: {
        animation: { duration: 200 },
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#9fb0c3', font: { size: 11 } } },
          tooltip: {
            backgroundColor: '#0d1119',
            borderColor: '#1f2937',
            borderWidth: 1,
            titleColor: '#e6edf7',
            bodyColor: '#9fb0c3',
            callbacks: {
              label: (item) => `${item.dataset.label}: ${fmtINR(item.raw)}`,
            },
          },
        },
        scales: {
          x: {
            ticks: { color: '#6b7a8f', font: { size: 10 } },
            grid: { display: false },
          },
          y: {
            ticks: { color: '#6b7a8f', font: { size: 10 }, callback: (v) => '₹' + fmtCompactINR(v) },
            grid: { color: 'rgba(255,255,255,0.06)' },
            title: { display: true, text: 'Position value', color: '#6b7a8f', font: { size: 11 } },
          },
        },
      },
    });

    return result;
  }

  return { render, computeShock };
})();
