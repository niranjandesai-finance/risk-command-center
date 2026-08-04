/* ---------------------------------------------------------------------
 * main.js — app wiring: tabs, KPI strip, slider bindings, portfolio /
 * correlation tables, and initial render.
 * ------------------------------------------------------------------- */

(function () {
  'use strict';

  Chart.defaults.font.family = '-apple-system, "Segoe UI", system-ui, sans-serif';
  Chart.defaults.color = '#9fb0c3';

  /* ---------------- Tabs ---------------- */
  const tabButtons = document.querySelectorAll('.tab-btn');
  const panels = {
    var: document.getElementById('panel-var'),
    mc: document.getElementById('panel-mc'),
    stress: document.getElementById('panel-stress'),
    portfolio: document.getElementById('panel-portfolio'),
  };

  let mcRenderedOnce = false;
  let stressRenderedOnce = false;

  function activateTab(name) {
    tabButtons.forEach((btn) => {
      const active = btn.dataset.tab === name;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    Object.entries(panels).forEach(([key, el]) => {
      const active = key === name;
      el.classList.toggle('active', active);
      el.hidden = !active;
    });
    if (name === 'mc' && !mcRenderedOnce) {
      runMonteCarlo();
      mcRenderedOnce = true;
    }
    if (name === 'stress' && !stressRenderedOnce) {
      runStress();
      stressRenderedOnce = true;
    }
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => activateTab(btn.dataset.tab));
  });

  /* ---------------- Clock (simulated market clock) ---------------- */
  function tickClock() {
    const now = new Date();
    document.getElementById('clock').textContent = now.toLocaleTimeString('en-US', { hour12: false });
  }
  tickClock();
  setInterval(tickClock, 1000);

  /* ---------------- KPI strip ---------------- */
  function renderKpiStrip() {
    const { mu, sigma } = portfolioStats();
    const lastReturn = HISTORY.portfolioReturns[HISTORY.portfolioReturns.length - 1];
    const annVol = sigma * Math.sqrt(TRADING_DAYS_YEAR);
    const annReturn = mu * TRADING_DAYS_YEAR;
    const sharpe = annVol > 0 ? annReturn / annVol : 0;

    const alpha = 0.05;
    const dailyVarPct = -percentile(HISTORY.portfolioReturns, alpha * 100);

    document.getElementById('kpi-value').textContent = fmtINR(PORTFOLIO_VALUE);
    const retEl = document.getElementById('kpi-1d-return');
    retEl.textContent = (lastReturn >= 0 ? '+' : '') + fmtPct(lastReturn);
    retEl.classList.add(lastReturn >= 0 ? 'up' : 'down');

    document.getElementById('kpi-vol').textContent = fmtPct(annVol, 1);
    document.getElementById('kpi-var').textContent = fmtINR(dailyVarPct * PORTFOLIO_VALUE);
    document.getElementById('kpi-sharpe').textContent = sharpe.toFixed(2);
    document.getElementById('kpi-positions').textContent = ASSETS.length;
  }

  /* ---------------- Portfolio / correlation tables ---------------- */
  function renderPortfolioTable() {
    const tbody = document.getElementById('portfolio-tbody');
    tbody.innerHTML = ASSETS.map((a) => {
      const value = PORTFOLIO_VALUE * a.weight;
      const annMu = a.muDaily * TRADING_DAYS_YEAR;
      const annSigma = a.volDaily * Math.sqrt(TRADING_DAYS_YEAR);
      const quote = LiveDataModule.getQuote(a.key);
      const priceCell = quote
        ? `${fmtINR(quote.price, 2)}<span class="live-price-badge live">LIVE</span>`
        : `${fmtINR(a.refPrice, 2)}<span class="live-price-badge sim">SIM</span>`;
      const changeCell = quote && quote.changePercent !== null
        ? `<span style="color:${quote.changePercent >= 0 ? 'var(--up)' : 'var(--down)'}">${quote.changePercent >= 0 ? '+' : ''}${quote.changePercent.toFixed(2)}%</span>`
        : '—';
      return `<tr>
        <td>${a.name}</td>
        <td>${a.ticker}</td>
        <td>${fmtPct(a.weight, 1)}</td>
        <td>${fmtINR(value)}</td>
        <td style="color:${annMu >= 0 ? 'var(--up)' : 'var(--down)'}">${fmtPct(annMu, 1)}</td>
        <td>${fmtPct(annSigma, 1)}</td>
        <td>${priceCell}</td>
        <td>${changeCell}</td>
      </tr>`;
    }).join('');

    const corrTable = document.getElementById('corr-table');
    const header = '<thead><tr><th></th>' + ASSETS.map((a) => `<th>${a.ticker}</th>`).join('') + '</tr></thead>';
    const body = '<tbody>' + CORRELATION.map((row, i) => {
      const cells = row.map((v) => {
        const intensity = Math.min(Math.abs(v), 1);
        const color = v >= 0 ? `rgba(57, 135, 229, ${0.10 + intensity * 0.45})` : `rgba(230, 103, 103, ${0.10 + intensity * 0.45})`;
        return `<td style="background:${color}">${v.toFixed(2)}</td>`;
      }).join('');
      return `<tr><th>${ASSETS[i].ticker}</th>${cells}</tr>`;
    }).join('') + '</tbody>';
    corrTable.innerHTML = header + body;
  }

  /* ---------------- Live data settings ---------------- */
  const liveApiKeyInput = document.getElementById('live-api-key');
  const liveSaveBtn = document.getElementById('live-save-btn');
  const liveRefreshBtn = document.getElementById('live-refresh-btn');
  const liveClearBtn = document.getElementById('live-clear-btn');
  const liveStatusDot = document.getElementById('live-status-dot');
  const liveStatusText = document.getElementById('live-status-text');

  function renderLiveStatus() {
    const s = LiveDataModule.getStatus();
    liveStatusDot.className = 'live-dot' + (s.state !== 'disabled' ? ` ${s.state}` : '');
    liveStatusText.textContent = s.message;
  }

  async function refreshLiveData() {
    liveRefreshBtn.disabled = true;
    await LiveDataModule.refresh();
    renderLiveStatus();
    renderPortfolioTable();
    liveRefreshBtn.disabled = false;
  }

  liveApiKeyInput.value = LiveDataModule.getApiKey();

  liveSaveBtn.addEventListener('click', () => {
    LiveDataModule.setApiKey(liveApiKeyInput.value);
    refreshLiveData();
  });
  liveRefreshBtn.addEventListener('click', refreshLiveData);
  liveClearBtn.addEventListener('click', () => {
    LiveDataModule.clear();
    liveApiKeyInput.value = '';
    renderLiveStatus();
    renderPortfolioTable();
  });

  /* ---------------- Portfolio history chart ---------------- */
  function renderHistoryChart() {
    const ctx = document.getElementById('historyChart').getContext('2d');
    new Chart(ctx, {
      type: 'line',
      data: {
        labels: DATE_LABELS,
        datasets: [{
          label: 'Portfolio value',
          data: PORTFOLIO_SERIES,
          borderColor: '#00f0ff',
          backgroundColor: 'rgba(0, 240, 255, 0.08)',
          borderWidth: 2,
          pointRadius: 0,
          fill: true,
          tension: 0.1,
        }],
      },
      options: {
        animation: false,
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
              label: (item) => fmtINR(item.raw),
            },
          },
        },
        scales: {
          x: {
            ticks: { color: '#6b7a8f', maxTicksLimit: 8, font: { size: 10 } },
            grid: { display: false },
          },
          y: {
            ticks: { color: '#6b7a8f', font: { size: 10 }, callback: (v) => '₹' + fmtCompactINR(v) },
            grid: { color: 'rgba(255,255,255,0.06)' },
          },
        },
      },
    });
  }

  /* ---------------- VaR tab bindings ---------------- */
  const varConfidence = document.getElementById('var-confidence');
  const varHorizon = document.getElementById('var-horizon');
  const varPvalue = document.getElementById('var-pvalue');

  function runVar() {
    const confidence = parseFloat(varConfidence.value) / 100;
    const horizon = parseInt(varHorizon.value, 10);
    const portfolioValue = parseInt(varPvalue.value, 10);
    document.getElementById('var-confidence-val').textContent = parseFloat(varConfidence.value).toFixed(1) + '%';
    document.getElementById('var-horizon-val').textContent = horizon + (horizon === 1 ? ' day' : ' days');
    document.getElementById('var-pvalue-val').textContent = fmtINR(portfolioValue);
    VarModule.render(confidence, horizon, portfolioValue);
  }

  [varConfidence, varHorizon, varPvalue].forEach((el) => el.addEventListener('input', runVar));

  /* ---------------- Monte Carlo tab bindings ---------------- */
  const mcPaths = document.getElementById('mc-paths');
  const mcHorizon = document.getElementById('mc-horizon');
  const mcVol = document.getElementById('mc-vol');
  const mcRunBtn = document.getElementById('mc-run');

  function runMonteCarlo() {
    const paths = parseInt(mcPaths.value, 10);
    const horizon = parseInt(mcHorizon.value, 10);
    const volMult = parseFloat(mcVol.value);
    document.getElementById('mc-paths-val').textContent = paths.toLocaleString('en-US');
    document.getElementById('mc-horizon-val').textContent = horizon;
    document.getElementById('mc-vol-val').textContent = volMult.toFixed(1) + '×';

    // Large path/horizon combos take a moment on the main thread — flip the
    // button to a busy state and yield one frame so it actually paints
    // before the synchronous simulation work blocks the UI thread.
    mcRunBtn.disabled = true;
    mcRunBtn.textContent = 'Computing…';
    setTimeout(() => {
      MonteCarloModule.render(paths, horizon, volMult);
      mcRunBtn.disabled = false;
      mcRunBtn.textContent = 'Re-run simulation';
    }, 20);
  }

  [mcPaths, mcHorizon, mcVol].forEach((el) => el.addEventListener('change', () => {
    document.getElementById('mc-paths-val').textContent = parseInt(mcPaths.value, 10).toLocaleString('en-US');
    document.getElementById('mc-horizon-val').textContent = mcHorizon.value;
    document.getElementById('mc-vol-val').textContent = parseFloat(mcVol.value).toFixed(1) + '×';
  }));
  mcRunBtn.addEventListener('click', runMonteCarlo);

  /* ---------------- Stress tab bindings ---------------- */
  const stressCrash = document.getElementById('stress-crash');
  const stressRate = document.getElementById('stress-rate');
  const stressVol = document.getElementById('stress-vol');
  const presetButtons = document.querySelectorAll('.preset-btn');

  function runStress() {
    const crashPct = parseFloat(stressCrash.value) / 100;
    const rateShockBps = parseFloat(stressRate.value);
    const volMultiplier = parseFloat(stressVol.value);

    document.getElementById('stress-crash-val').textContent = Math.round(crashPct * 100) + '%';
    document.getElementById('stress-rate-val').textContent = (rateShockBps >= 0 ? '+' : '') + rateShockBps + ' bps';
    document.getElementById('stress-vol-val').textContent = volMultiplier.toFixed(1) + '×';

    StressModule.render({ crashPct, rateShockBps, volMultiplier });
  }

  [stressCrash, stressRate, stressVol].forEach((el) => el.addEventListener('input', runStress));

  presetButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      presetButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      switch (btn.dataset.preset) {
        case 'gfc':
          stressCrash.value = -45; stressRate.value = -150; stressVol.value = 3.5;
          break;
        case 'rate':
          stressCrash.value = -5; stressRate.value = 275; stressVol.value = 1.8;
          break;
        case 'vol':
          stressCrash.value = -15; stressRate.value = 0; stressVol.value = 4.5;
          break;
        case 'reset':
          stressCrash.value = -20; stressRate.value = 100; stressVol.value = 1.5;
          break;
      }
      [stressCrash, stressRate, stressVol].forEach(styleRangeFill);
      runStress();
    });
  });

  /* ---------------- Slider fill (visual progress track) ---------------- */
  function styleRangeFill(input) {
    const min = parseFloat(input.min), max = parseFloat(input.max), val = parseFloat(input.value);
    const pct = ((val - min) / (max - min)) * 100;
    input.style.background = `linear-gradient(90deg, var(--accent-cyan) ${pct}%, rgba(255,255,255,0.08) ${pct}%)`;
  }
  document.querySelectorAll('input[type="range"]').forEach((input) => {
    styleRangeFill(input);
    input.addEventListener('input', () => styleRangeFill(input));
  });

  /* ---------------- Init ---------------- */
  renderKpiStrip();
  renderPortfolioTable();
  renderHistoryChart();
  runVar();
  // refresh() no-ops (no network call) when no key is set, but still sets
  // the right status message — always call it so the status line is never
  // left blank on first load.
  refreshLiveData();
  // Monte Carlo + Stress render lazily on first tab visit to keep initial load light.
})();
