/* ---------------------------------------------------------------------
 * livedata.js — OPTIONAL live/delayed price quotes for the six NSE
 * positions, via Twelve Data's free tier (twelvedata.com — free signup,
 * no card required, no paid tier involved anywhere in this code).
 *
 * This module only ever touches CURRENT market price + today's % change,
 * shown as an informational overlay on the Positions table. It never
 * feeds into VaR / Monte Carlo / stress-test math — those stay exactly
 * as before, driven by the synthetic seeded-random return history in
 * data.js. Mixing a handful of live quotes into a model calibrated on
 * synthetic history would be misleading, not more "real".
 *
 * Safety / rate-limit design:
 *  - Nothing fetches until the user pastes in their own free API key.
 *  - One request fetches all 6 symbols at once (Twelve Data batch quote).
 *  - A fetch only happens on page load (if the cache is stale) or on an
 *    explicit "Refresh" click — and even then only if the cache is older
 *    than REFRESH_INTERVAL_MS. No background timers, no polling. Worst
 *    case realistic usage stays two orders of magnitude under the free
 *    tier's 800 requests/day, 8/minute caps.
 *  - Every parse path is wrapped so a malformed/unexpected response
 *    degrades to "live fetch failed" and falls back to the simulated
 *    reference price — it never throws into the caller.
 * ------------------------------------------------------------------- */

const LiveDataModule = (() => {
  const API_BASE = 'https://api.twelvedata.com/quote';
  const REFRESH_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes — see safety note above
  const LS_KEY_API = 'rcc_twelvedata_api_key';
  const LS_KEY_CACHE = 'rcc_twelvedata_cache_v1';

  let status = { state: 'disabled', message: '', lastUpdated: null }; // disabled | stale | loading | live | error

  function getApiKey() {
    try { return localStorage.getItem(LS_KEY_API) || ''; } catch { return ''; }
  }

  function setApiKey(key) {
    try {
      if (key) localStorage.setItem(LS_KEY_API, key.trim());
      else localStorage.removeItem(LS_KEY_API);
    } catch { /* localStorage unavailable (private browsing etc.) — key just won't persist */ }
  }

  function readCache() {
    try {
      const raw = localStorage.getItem(LS_KEY_CACHE);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.timestamp !== 'number' || typeof parsed.quotes !== 'object') return null;
      return parsed;
    } catch { return null; }
  }

  function writeCache(quotes) {
    try {
      localStorage.setItem(LS_KEY_CACHE, JSON.stringify({ timestamp: Date.now(), quotes }));
    } catch { /* non-fatal: just won't survive a reload */ }
  }

  function getStatus() { return status; }

  function getQuote(assetKey) {
    const cache = readCache();
    return cache && cache.quotes ? cache.quotes[assetKey] || null : null;
  }

  /** Parses one Twelve Data quote object into {price, changePercent}. Returns null if unusable. */
  function parseQuoteEntry(entry) {
    if (!entry || typeof entry !== 'object') return null;
    if (entry.status === 'error' || entry.code) return null;
    const price = parseFloat(entry.close);
    const changePercent = parseFloat(entry.percent_change);
    if (!isFinite(price)) return null;
    return { price, changePercent: isFinite(changePercent) ? changePercent : null };
  }

  /**
   * Twelve Data returns the *single* quote object directly for one symbol,
   * but an object keyed by symbol when multiple symbols are requested in
   * one call (which is always our case, batching all 6 positions). Handle
   * both shapes defensively since this can't be verified without a live key.
   */
  function parseBatchResponse(data, symbols) {
    const quotes = {};
    if (!data || typeof data !== 'object') {
      throw new Error('Unexpected response shape');
    }
    if (data.status === 'error' || data.code) {
      throw new Error(data.message || `Provider error (code ${data.code || '?'})`);
    }
    ASSETS.forEach((a) => {
      const bySymbol = data[a.liveSymbol];
      const parsed = parseQuoteEntry(bySymbol) || (symbols.length === 1 ? parseQuoteEntry(data) : null);
      if (parsed) quotes[a.key] = parsed;
    });
    return quotes;
  }

  async function fetchLive(apiKey) {
    const symbols = ASSETS.map((a) => a.liveSymbol);
    const url = `${API_BASE}?symbol=${encodeURIComponent(symbols.join(','))}&apikey=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const quotes = parseBatchResponse(data, symbols);
    if (Object.keys(quotes).length === 0) throw new Error('No recognizable quotes in response');
    return quotes;
  }

  /**
   * Refreshes quotes if due. `force` still respects the minimum refresh
   * interval — it only skips the "not due yet" early-return from a stale
   * check, it never bypasses the interval itself, so this can't be used
   * to hammer the API by clicking repeatedly.
   */
  async function refresh() {
    const apiKey = getApiKey();
    if (!apiKey) {
      status = { state: 'disabled', message: 'No API key set — showing simulated reference prices.', lastUpdated: null };
      return status;
    }

    const cache = readCache();
    const age = cache ? Date.now() - cache.timestamp : Infinity;
    if (cache && age < REFRESH_INTERVAL_MS) {
      status = {
        state: 'live',
        message: `Live (delayed) via Twelve Data — cached ${Math.round(age / 1000)}s ago, next refresh available in ${Math.round((REFRESH_INTERVAL_MS - age) / 1000)}s.`,
        lastUpdated: cache.timestamp,
      };
      return status;
    }

    status = { state: 'loading', message: 'Fetching live quotes…', lastUpdated: cache ? cache.timestamp : null };
    try {
      const quotes = await fetchLive(apiKey);
      writeCache(quotes);
      status = { state: 'live', message: 'Live (delayed) via Twelve Data free tier.', lastUpdated: Date.now() };
    } catch (err) {
      status = {
        state: 'error',
        message: `Live fetch failed (${err.message}) — showing simulated reference prices.`,
        lastUpdated: cache ? cache.timestamp : null,
      };
    }
    return status;
  }

  function clear() {
    setApiKey('');
    try { localStorage.removeItem(LS_KEY_CACHE); } catch { /* ignore */ }
    status = { state: 'disabled', message: 'Live data disabled — showing simulated reference prices.', lastUpdated: null };
  }

  return { getApiKey, setApiKey, refresh, getStatus, getQuote, clear, REFRESH_INTERVAL_MS };
})();
