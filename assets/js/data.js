/* ---------------------------------------------------------------------
 * data.js — sample portfolio + synthetic-but-realistic historical returns.
 * Everything is generated client-side from a fixed seed, so the "market
 * history" is stable across reloads but not hand-authored day by day.
 * ------------------------------------------------------------------- */

const PORTFOLIO_VALUE = 10_000_000;
const HIST_DAYS = 504; // ~2 trading years
const TRADING_DAYS_YEAR = 252;

const ASSETS = [
  { key: 'us_eq',    name: 'US Equities',    ticker: 'DOM-EQ', weight: 0.38, muDaily: 0.00045, volDaily: 0.0112 },
  { key: 'intl_eq',  name: 'Intl Equities',  ticker: 'INTL-EQ', weight: 0.14, muDaily: 0.00032, volDaily: 0.0128 },
  { key: 'bonds',    name: 'Aggregate Bonds', ticker: 'AGG-FI', weight: 0.24, muDaily: 0.00012, volDaily: 0.0031 },
  { key: 'credit',   name: 'Corp Credit',    ticker: 'CORP-CR', weight: 0.08, muDaily: 0.00018, volDaily: 0.0052 },
  { key: 'commod',   name: 'Commodities',    ticker: 'GOLD-CM', weight: 0.08, muDaily: 0.00020, volDaily: 0.0095 },
  { key: 'crypto',   name: 'Digital Assets', ticker: 'CRYP-DA', weight: 0.08, muDaily: 0.00060, volDaily: 0.0360 },
];

// Symmetric correlation matrix, ordered to match ASSETS above.
const CORRELATION = [
  [1.00, 0.72, -0.12, 0.35, 0.10, 0.22],
  [0.72, 1.00, -0.08, 0.30, 0.14, 0.20],
  [-0.12, -0.08, 1.00, 0.55, -0.05, -0.10],
  [0.35, 0.30, 0.55, 1.00, 0.08, 0.05],
  [0.10, 0.14, -0.05, 0.08, 1.00, 0.18],
  [0.22, 0.20, -0.10, 0.05, 0.18, 1.00],
];

const SEED = 20260804;

/**
 * Generates correlated daily returns for every asset over `days` sessions.
 * Returns { assetReturns: number[assets][days], portfolioReturns: number[days] }
 */
function generateHistoricalReturns(days = HIST_DAYS, seed = SEED) {
  const rng = makeRng(seed);
  const L = cholesky(CORRELATION);
  const n = ASSETS.length;
  const assetReturns = Array.from({ length: n }, () => new Array(days));

  for (let t = 0; t < days; t++) {
    const z = Array.from({ length: n }, () => randNormal(rng));
    const shocks = correlatedShocks(L, z);
    for (let i = 0; i < n; i++) {
      const a = ASSETS[i];
      assetReturns[i][t] = a.muDaily - 0.5 * a.volDaily * a.volDaily + a.volDaily * shocks[i];
    }
  }

  const portfolioReturns = new Array(days).fill(0);
  for (let t = 0; t < days; t++) {
    let r = 0;
    for (let i = 0; i < n; i++) r += ASSETS[i].weight * assetReturns[i][t];
    portfolioReturns[t] = r;
  }

  return { assetReturns, portfolioReturns };
}

/** Builds a cumulative portfolio value series (in $) from daily returns. */
function portfolioValueSeries(portfolioReturns, startValue = PORTFOLIO_VALUE) {
  const series = new Array(portfolioReturns.length + 1);
  series[0] = startValue;
  for (let t = 0; t < portfolioReturns.length; t++) {
    series[t + 1] = series[t] * (1 + portfolioReturns[t]);
  }
  return series;
}

/** Trading-day date labels ending "today", for x-axes. */
function tradingDayLabels(days) {
  const labels = [];
  const d = new Date(2026, 7, 4); // fixed anchor date, avoids Date.now() drift
  let count = 0;
  let cursor = new Date(d);
  cursor.setDate(cursor.getDate() - Math.ceil(days * 1.45)); // skip weekends roughly
  while (count < days) {
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) {
      labels.push(cursor.toISOString().slice(0, 10));
      count++;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return labels;
}

const HISTORY = generateHistoricalReturns();
const PORTFOLIO_SERIES = portfolioValueSeries(HISTORY.portfolioReturns);
const DATE_LABELS = tradingDayLabels(HIST_DAYS + 1);

/** Blended portfolio daily vol/mean, used by the parametric VaR method. */
function portfolioStats() {
  return {
    mu: mean(HISTORY.portfolioReturns),
    sigma: stdDev(HISTORY.portfolioReturns),
  };
}
