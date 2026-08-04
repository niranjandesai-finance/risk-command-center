# Risk Command Center

An interactive, browser-only risk management dashboard for a sample multi-asset portfolio — dark, finance-terminal aesthetic, built with vanilla HTML/CSS/JS and [Chart.js](https://www.chartjs.org/). No backend, no build step, no dependencies beyond the Chart.js CDN — it's designed to run as-is on GitHub Pages.

**Live demo:** _see the repository's GitHub Pages link once enabled (Settings → Pages)._

## What's in it

### 01 · VaR Calculator
Value-at-Risk computed two ways from ~2 years of simulated daily portfolio returns:
- **Historical simulation** — empirical percentile of realized returns, scaled by √horizon.
- **Parametric (variance-covariance)** — normal-distribution assumption using sample mean/σ and the inverse normal CDF.
- **Expected Shortfall (CVaR)** — mean loss beyond the VaR cutoff.

Confidence level (90–99.5%), time horizon (1–60 trading days), and portfolio size are all adjustable sliders, with a live histogram of the return distribution and marker lines showing where each method's cutoff falls.

### 02 · Monte Carlo Simulation
Forward-simulates the portfolio using correlated Geometric Brownian Motion across all six positions (same correlation matrix as the historical data), with adjustable path count (200–3,000), horizon (21–252 trading days), and a volatility multiplier. Renders the full spaghetti plot of simulated paths plus 5th/median/95th percentile bands and a terminal-value distribution histogram.

### 03 · Stress Test
Three scenario sliders — market crash (equity shock), interest-rate shock (bps, duration-based), and volatility spike (multiplier) — reprice the portfolio instantaneously using illustrative per-asset sensitivities (equity beta, rate duration, credit-spread widening). Includes one-click presets (2008-style GFC, rate shock, vol spike).

### 04 · Portfolio
The sample book itself: six positions (US equities, international equities, aggregate bonds, corporate credit, commodities, digital assets), their weights/returns/vols, a correlation matrix heatmap, and a trailing 2-year value chart.

## Data

All "market data" is synthetic: a seeded pseudo-random generator (mulberry32 + Box-Muller + Cholesky-decomposed correlation) produces reproducible, correlated daily returns entirely in the browser. Nothing here is real market history, and nothing here is investment advice.

## Running locally

No build step — just serve the directory statically, e.g.:

```bash
python -m http.server 8080
# then open http://localhost:8080
```

## Stack

Pure HTML/CSS/JS + Chart.js (via CDN). No frameworks, no bundler, no backend.
