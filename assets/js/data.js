/* ---------------------------------------------------------------------
 * data.js — sample portfolio + synthetic-but-realistic historical returns.
 * Everything is generated client-side from a fixed seed, so the "market
 * history" is stable across reloads but not hand-authored day by day.
 * ------------------------------------------------------------------- */

const PORTFOLIO_VALUE = 10_000_000; // ₹1,00,00,000 (₹1 crore)
const HIST_DAYS = 504; // ~2 trading years
const TRADING_DAYS_YEAR = 252;

// Six well-known NSE (Nifty 50) large-caps across four sectors. Weights are
// illustrative (roughly cap-weighted), not investment advice. `liveSymbol`
// is the Twelve Data exchange-qualified symbol used for optional live quotes;
// `refPrice` is an illustrative simulated reference price shown when live
// data isn't enabled.
const ASSETS = [
  { key: 'reliance',  name: 'Reliance Industries', ticker: 'RELIANCE',  liveSymbol: 'RELIANCE:NSE',  weight: 0.22, muDaily: 0.00050, volDaily: 0.0170, refPrice: 2950 },
  { key: 'tcs',       name: 'Tata Consultancy Services', ticker: 'TCS', liveSymbol: 'TCS:NSE',       weight: 0.16, muDaily: 0.00040, volDaily: 0.0140, refPrice: 4150 },
  { key: 'hdfcbank',  name: 'HDFC Bank',          ticker: 'HDFCBANK',   liveSymbol: 'HDFCBANK:NSE',  weight: 0.20, muDaily: 0.00045, volDaily: 0.0160, refPrice: 1680 },
  { key: 'infy',      name: 'Infosys',            ticker: 'INFY',       liveSymbol: 'INFY:NSE',      weight: 0.13, muDaily: 0.00040, volDaily: 0.0150, refPrice: 1850 },
  { key: 'icicibank', name: 'ICICI Bank',         ticker: 'ICICIBANK',  liveSymbol: 'ICICIBANK:NSE', weight: 0.15, muDaily: 0.00050, volDaily: 0.0180, refPrice: 1250 },
  { key: 'itc',       name: 'ITC',                ticker: 'ITC',        liveSymbol: 'ITC:NSE',       weight: 0.14, muDaily: 0.00030, volDaily: 0.0120, refPrice: 465 },
];

// Symmetric correlation matrix, ordered to match ASSETS above. Built from a
// rough sector structure: TCS/INFY (IT) and HDFCBANK/ICICIBANK (banking) each
// cluster more tightly with their sector peer; RELIANCE (broad index-heavy
// conglomerate) sits moderately correlated with everything; ITC (defensive
// FMCG) sits looser than the rest. Illustrative, not fit to real data.
const CORRELATION = [
  [1.00, 0.35, 0.40, 0.33, 0.38, 0.22],
  [0.35, 1.00, 0.30, 0.75, 0.28, 0.18],
  [0.40, 0.30, 1.00, 0.28, 0.70, 0.25],
  [0.33, 0.75, 0.28, 1.00, 0.26, 0.16],
  [0.38, 0.28, 0.70, 0.26, 1.00, 0.22],
  [0.22, 0.18, 0.25, 0.16, 0.22, 1.00],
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

/** Builds a cumulative portfolio value series (in ₹) from daily returns. */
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
