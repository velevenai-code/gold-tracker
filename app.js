(() => {
'use strict';
const G = 31.1034768;
const APP_VERSION = '1.9.0', BUILD_DATE = '2026-12-06T22:45:00Z'; // keep in sync with VERSION in sw.js
const PURITY = {
  gold: [
    ['24k / .999 fine', 0.999], ['23k (95.8%)', 23 / 24], ['22k (91.7%)', 0.9167],
    ['21k (87.5%)', 21 / 24], ['20k (83.3%)', 20 / 24], ['18k (75%)', 0.75],
    ['16k (66.7%)', 16 / 24], ['15k (62.5%)', 15 / 24], ['14k (58.5%)', 0.585],
    ['12k (50%)', 0.5], ['10k (41.7%)', 0.417], ['9k (37.5%)', 9 / 24], ['8k (33.3%)', 8 / 24]
  ],
  silver: [['.999 fine', 0.999], ['.925 sterling', 0.925], ['.900 coin', 0.9], ['.800', 0.8]]
};
const DEFAULT_AI = { endpoint: 'https://text.pollinations.ai/openai', model: 'openai' };
const WORKER_URL = ''; // optional Cloudflare Worker; leave unset so the public PWA stays keyless
const AI_TIMEOUT = 12000, AI_CACHE_MS = 4 * 60 * 1000;
const $ = id => document.getElementById(id);
function migrateLive(raw) {
  try {
    const live = JSON.parse(raw || '{}');
    if (!live || !live.gold) return live || {};
    if (live.gold.usd) return live; // already v1.5 shape
    if (live.gold.price != null) {
      return {
        gold: { usd: { price: live.gold.price, updatedAt: live.gold.updatedAt } },
        silver: live.silver?.price != null ? { usd: { price: live.silver.price, updatedAt: live.silver.updatedAt } } : (live.silver || {}),
        fetchedAt: live.fetchedAt, source: live.source
      };
    }
    return live;
  } catch { return {}; }
}
const state = {
  metal: localStorage.getItem('metal') || 'gold',
  range: localStorage.getItem('range') || '1Y',
  log: localStorage.getItem('log') === '1',
  view: 'buy',
  currency: (() => { const c = String(localStorage.getItem('currency') || 'USD').toUpperCase(); return window.GTFX?.isCcy?.(c) ? c : 'USD'; })(),
  data: null, live: migrateLive(localStorage.getItem('live')),
  fxLive: null, fxRows: [], fxRates: null, fxRatesAt: null, fxRatesSource: null, fxStale: false,
  holdings: JSON.parse(localStorage.getItem('holdings') || '[]'),
  chat: [], plot: null, series: {},
  askOpts: null
};
function preferredCurrency() {
  const c = String(state.currency || 'USD').toUpperCase();
  return window.GTFX?.isCcy?.(c) ? c : 'USD';
}
function currency() {
  const c = preferredCurrency();
  if (c === 'USD' || c === 'CAD') return c;
  return rateOf(c) > 0 ? c : 'USD';
}
function money(v, d, cur) {
  if (v == null || isNaN(v)) return '—';
  cur = (cur || currency()).toUpperCase();
  const opts = { style: 'currency', currency: cur, currencyDisplay: 'symbol' };
  if (d != null) { opts.minimumFractionDigits = d; opts.maximumFractionDigits = d; }
  try { return new Intl.NumberFormat('en-US', opts).format(Number(v)); }
  catch { return cur + '\u00a0' + Number(v).toLocaleString('en-US', { minimumFractionDigits: d ?? 2, maximumFractionDigits: d ?? 2 }); }
}
function ccyPrefix(cur) {
  cur = cur || currency();
  try {
    const p = new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, currencyDisplay: 'symbol' }).formatToParts(0);
    return (p.find(x => x.type === 'currency') || {}).value || cur;
  } catch { return cur; }
}
const usd = (v, d) => money(v, d);
const signed = (v, d) => (v >= 0 ? '+' : '−') + money(Math.abs(v), d);
const pct = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2) + '%';
const fmtDate = (t, monthly) => new Date(t * 1000).toLocaleDateString('en-US', monthly ? { month: 'short', year: 'numeric', timeZone: 'UTC' } : { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const fmtTime = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); };
const toT = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 1000;
function rateOf(code) {
  code = (code || 'USD').toUpperCase();
  if (code === 'USD') return 1;
  if (code === 'CAD' && state.fxLive > 0) return state.fxLive;
  const r = state.fxRates && (state.fxRates[code] ?? state.fxRates[code.toLowerCase()]);
  if (r > 0) return r;
  if (code === 'CAD' && state.fxRows?.length) return state.fxRows[state.fxRows.length - 1][1];
  return null;
}
function fxRate(to) { return rateOf(to || currency()); }
function fxAt(t, cur) {
  cur = (cur || currency()).toUpperCase();
  if (cur === 'USD') return 1;
  if (cur !== 'CAD') return rateOf(cur);
  const rows = state.fxRows, live = rateOf('CAD');
  if (t == null || t <= 0) return live || (rows && rows[rows.length - 1][1]) || null;
  if (!rows || !rows.length) return live || null;
  const firstT = toT(rows[0][0]);
  if (t < firstT) return rows[0][1];
  let lo = 0, hi = rows.length - 1, ans = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (toT(rows[mid][0]) <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  const lastT = toT(rows[rows.length - 1][0]);
  if (t > lastT && live > 0) return live;
  return rows[ans][1];
}
function convert(amount, from, to) {
  from = (from || 'USD').toUpperCase(); to = (to || currency()).toUpperCase();
  if (amount == null || isNaN(amount) || from === to) return amount;
  const a = rateOf(from), b = rateOf(to);
  if (!(a > 0 && b > 0)) return amount;
  return amount * (b / a);
}
function toCur(usdPrice, t, cur) {
  cur = (cur || currency()).toUpperCase();
  if (usdPrice == null || isNaN(usdPrice) || cur === 'USD') return usdPrice;
  const fx = t != null ? fxAt(t, cur) : rateOf(cur);
  return fx > 0 ? usdPrice * fx : usdPrice;
}

/* ---------- data ---------- */
async function loadData() {
  try {
    const r = await fetch('data/prices.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    state.data = await r.json();
  } catch (e) {
    const c = await caches.match?.('data/prices.json').catch(() => null);
    if (c) state.data = await c.json();
  }
  if (!state.data) { $('statusLine').textContent = 'No data yet. Connect to the internet once.'; return; }
  for (const m of ['gold', 'silver']) {
    const md = state.data.metals[m]; if (!md) continue;
    const firstDaily = md.daily[0][0];
    const pts = md.monthly.filter(p => p[0] < firstDaily).map(p => [toT(p[0]), p[1], 1]).concat(md.daily.map(p => [toT(p[0]), p[1], 0]));
    state.series[m] = { t: pts.map(p => p[0]), v: pts.map(p => p[1]), mo: pts.map(p => p[2]), firstDaily: toT(firstDaily) };
  }
  state.fxRows = state.data.fx?.cadPerUsd || [];
  if (!state.fxLive && state.fxRows.length) state.fxLive = state.fxRows[state.fxRows.length - 1][1];
  loadCachedRates();
  if (!state.series.silver) $('metalSeg').hidden = true;
}
function loadCachedRates() {
  try {
    const c = JSON.parse(localStorage.getItem('fxRates') || 'null');
    if (c?.rates && c.at) {
      state.fxRates = c.rates; state.fxRatesAt = c.at; state.fxRatesSource = c.source;
      state.fxStale = Date.now() - new Date(c.at).getTime() > 6 * 3600 * 1000;
    }
  } catch {}
}
async function fetchWorldFx() {
  const save = (rates, source, at) => {
    const norm = {};
    Object.keys(rates || {}).forEach(k => { const c = k.toUpperCase(); const v = parseFloat(rates[k]); if (v > 0) norm[c] = v; });
    norm.USD = 1;
    if (!norm.CAD && state.fxLive > 0) norm.CAD = state.fxLive;
    state.fxRates = norm; state.fxRatesAt = at; state.fxRatesSource = source;
    state.fxStale = false;
    localStorage.setItem('fxRates', JSON.stringify({ rates: norm, at, source }));
    paintFxFresh();
  };
  try {
    const j = await fetchJson('https://open.er-api.com/v6/latest/USD', 10000);
    if (j?.result === 'success' && j.rates?.EUR) {
      save(j.rates, 'open.er-api.com', new Date().toISOString());
      return;
    }
  } catch (e) {}
  try {
    const j = await fetchJson('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json', 10000);
    if (j?.usd) { save(j.usd, 'currency-api', new Date().toISOString()); return; }
  } catch (e) {}
  if (state.fxRates) state.fxStale = true;
  paintFxFresh();
}
const LIVE_MS = 45000;
const liveCtl = { busy: false, timer: 0, freshTimer: 0, fail: 0, pollMs: LIVE_MS, lastSource: '', fetches: 0 };
async function fetchJson(url, ms = 10000) {
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  } finally { clearTimeout(to); }
}
async function softJson(url, ms) {
  try { return await fetchJson(url, ms); } catch { return null; }
}
async function fetchUsdCadFx() {
  const spot = await softJson('https://api.coinbase.com/v2/prices/USD-CAD/spot');
  const s = parseFloat(spot?.data?.amount);
  if (s > 0) return { cadPerUsd: s, source: 'coinbase' };
  const cb = await softJson('https://api.coinbase.com/v2/exchange-rates?currency=USD');
  const r = parseFloat(cb?.data?.rates?.CAD);
  if (r > 0) return { cadPerUsd: r, source: 'coinbase-rates' };
  const boc = await softJson('https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1');
  const v = parseFloat((boc?.observations?.[0]?.FXUSDCAD || {}).v);
  if (v > 0) return { cadPerUsd: v, source: 'bankofcanada' };
  if (state.fxLive > 0) return { cadPerUsd: state.fxLive, source: 'cached' };
  if (state.fxRows?.length) return { cadPerUsd: state.fxRows[state.fxRows.length - 1][1], source: 'history' };
  throw new Error('fx');
}
function packQuote(gu, su, gc, sc, cadPerUsd, at, usdSrc, fxSrc) {
  const fxOk = cadPerUsd > 0;
  const cad = (usd, native) => ({ price: native > 0 ? native : (fxOk ? usd * cadPerUsd : null), updatedAt: at });
  return {
    gold: { usd: { price: gu, updatedAt: at }, cad: cad(gu, gc) },
    silver: { usd: { price: su, updatedAt: at }, cad: cad(su, sc) },
    fx: fxOk ? { cadPerUsd, updatedAt: at, source: fxSrc } : null,
    source: usdSrc
  };
}
async function fetchFromCoinbase() {
  const [gUsd, sUsd, gCad, sCad, fx] = await Promise.all([
    fetchJson('https://api.coinbase.com/v2/prices/XAU-USD/spot'),
    fetchJson('https://api.coinbase.com/v2/prices/XAG-USD/spot'),
    softJson('https://api.coinbase.com/v2/prices/XAU-CAD/spot'),
    softJson('https://api.coinbase.com/v2/prices/XAG-CAD/spot'),
    softJson('https://api.coinbase.com/v2/prices/USD-CAD/spot')
  ]);
  const gu = parseFloat(gUsd?.data?.amount), su = parseFloat(sUsd?.data?.amount);
  const gc = parseFloat(gCad?.data?.amount), sc = parseFloat(sCad?.data?.amount);
  let cadPerUsd = parseFloat(fx?.data?.amount);
  if (!(cadPerUsd > 0) && gc > 0 && gu > 0) cadPerUsd = gc / gu;
  if (!(gu > 0 && su > 0)) throw new Error('coinbase');
  const at = new Date().toISOString();
  return packQuote(gu, su, gc, sc, cadPerUsd, at, 'coinbase', 'coinbase');
}
async function fetchFromGoldApi() {
  const [g, s, fx] = await Promise.all([
    fetchJson('https://api.gold-api.com/price/XAU'),
    fetchJson('https://api.gold-api.com/price/XAG'),
    fetchUsdCadFx()
  ]);
  if (!(g?.price > 0 && s?.price > 0)) throw new Error('gold-api');
  const atG = g.updatedAt || new Date().toISOString(), atS = s.updatedAt || atG;
  return {
    gold: { usd: { price: g.price, updatedAt: atG }, cad: { price: g.price * fx.cadPerUsd, updatedAt: atG } },
    silver: { usd: { price: s.price, updatedAt: atS }, cad: { price: s.price * fx.cadPerUsd, updatedAt: atS } },
    fx: { cadPerUsd: fx.cadPerUsd, updatedAt: new Date().toISOString(), source: fx.source },
    source: 'gold-api'
  };
}
function cents(v) { return v == null || isNaN(v) ? null : Math.round(Number(v) * 100); }
function pulsePrices() {
  ['priceG', 'meltValue', 'priceOz', 'buySpot'].forEach(id => { const el = $(id); if (!el) return; el.classList.remove('price-pulse'); void el.offsetWidth; el.classList.add('price-pulse'); });
  const card = document.querySelector('.price-card'); if (card) { card.classList.remove('price-pulse'); void card.offsetWidth; card.classList.add('price-pulse'); }
}
function fmtClock(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
}
function fmtAgo(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  const s = Math.max(0, Math.round((Date.now() - d) / 1000));
  if (s < 60) return `Updated ${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `Updated ${m}m ago`;
  return `Updated ${Math.floor(m / 60)}h ago`;
}
function freshnessText(iso, offline) {
  if (!iso) return '';
  const clock = fmtClock(iso);
  if (offline) return 'Offline · showing last saved price · as of ' + clock;
  return `${fmtAgo(iso)} · as of ${clock}`;
}
function paintFresh() {
  if (!state.data) return;
  const sp = spotOf(state.metal);
  const when = sp?.updatedAt;
  const line = freshnessText(when, state.offline);
  const el = $('updated');
  if (el) el.textContent = line || (state.offline ? 'Offline · showing last saved price from ' + (when ? fmtTime(when) : '') : '');
  const f = document.querySelector('#buySpot .fresh');
  if (f && line) f.textContent = line;
  const dot = $('meltDot');
  if (dot) {
    const live = !!(when && !state.offline);
    dot.classList.toggle('on', live);
    dot.classList.toggle('off', !live);
  }
}
function scheduleLive() {
  clearTimeout(liveCtl.timer);
  if (document.visibilityState !== 'visible') return;
  const delay = liveCtl.fail ? Math.min(liveCtl.pollMs * 2 ** liveCtl.fail, 5 * 60 * 1000) : liveCtl.pollMs;
  liveCtl.timer = setTimeout(() => fetchLive(), delay);
}
function livePriceCents(live, m, cur) {
  if (!live || !live[m]) return null;
  const blk = live[m];
  if (blk.usd) {
    if (cur === 'CAD' && blk.cad?.price > 0) return cents(blk.cad.price);
    return cents(blk.usd.price);
  }
  return cents(blk.price);
}
async function fetchLive() {
  if (liveCtl.busy) return;
  if (document.visibilityState !== 'visible') return;
  liveCtl.busy = true;
  liveCtl.fetches++;
  const prev = state.live;
  try {
    let quote;
    try { quote = await fetchFromCoinbase(); }
    catch (e) { quote = await fetchFromGoldApi(); }
    state.live = { gold: quote.gold, silver: quote.silver, fx: quote.fx, fetchedAt: new Date().toISOString(), source: quote.source };
    if (quote.fx?.cadPerUsd > 0) state.fxLive = quote.fx.cadPerUsd;
    liveCtl.lastSource = quote.source;
    localStorage.setItem('live', JSON.stringify(state.live));
    state.offline = false;
    liveCtl.fail = 0;
    const changed = livePriceCents(prev, state.metal, currency()) != null &&
      livePriceCents(state.live, state.metal, currency()) != null &&
      livePriceCents(prev, state.metal, currency()) !== livePriceCents(state.live, state.metal, currency());
    render();
    if (changed) pulsePrices();
    window.GTAnalytics?.priceRefreshed?.();
  } catch (e) {
    state.offline = true;
    liveCtl.fail++;
    render();
  } finally {
    liveCtl.busy = false;
    scheduleLive();
  }
}
function setupLive() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { fetchLive(); startFreshClock(); }
    else { clearTimeout(liveCtl.timer); stopFreshClock(); }
  });
  addEventListener('online', () => { if (document.visibilityState === 'visible') fetchLive(); });
  startFreshClock();
}
function startFreshClock() {
  stopFreshClock();
  liveCtl.freshTimer = setInterval(paintFresh, 1000);
}
function stopFreshClock() { clearInterval(liveCtl.freshTimer); liveCtl.freshTimer = 0; }
function normalizeLive(live) {
  if (!live || !live.gold) return live || {};
  if (live.gold.usd) return live;
  if (live.gold.price != null) {
    return {
      gold: { usd: { price: live.gold.price, updatedAt: live.gold.updatedAt } },
      silver: live.silver?.price != null ? { usd: { price: live.silver.price, updatedAt: live.silver.updatedAt } } : (live.silver || {})
    };
  }
  return live;
}
function spotUsd(m) {
  const live = normalizeLive(state.live);
  const l = live?.[m]?.usd;
  const d = state.data?.metals?.[m]?.spot;
  if (l && d) return new Date(l.updatedAt) >= new Date(d.updatedAt) ? l : d;
  return l || d || null;
}
function spotOf(m, cur) {
  cur = (cur || currency()).toUpperCase();
  const usdQ = spotUsd(m);
  if (cur === 'USD') return usdQ ? { ...usdQ, currency: 'USD' } : null;
  if (cur === 'CAD') {
    const cad = normalizeLive(state.live)?.[m]?.cad;
    if (cad?.price > 0 && (!usdQ || new Date(cad.updatedAt) >= new Date(usdQ.updatedAt) - 2000))
      return { price: cad.price, updatedAt: cad.updatedAt, currency: 'CAD' };
    if (!usdQ) return cad?.price > 0 ? { ...cad, currency: 'CAD' } : null;
  }
  if (!usdQ) return null;
  const fx = rateOf(cur);
  if (!(fx > 0)) return { ...usdQ, currency: cur, approximate: true };
  return { price: usdQ.price * fx, updatedAt: usdQ.updatedAt, currency: cur, fromUsd: true };
}
function refCloseOf(m) {
  const rc = state.data?.metals?.[m]?.refClose; if (!rc) return null;
  const cur = currency();
  if (cur === 'USD') return rc;
  const fx = fxAt(toT(rc.date), cur);
  return { ...rc, price: fx > 0 ? rc.price * fx : rc.price, currency: cur };
}
function priceAt(m, t) { // last USD price on or before t
  const s = state.series[m]; if (!s) return null;
  let lo = 0, hi = s.t.length - 1, ans = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (s.t[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  return { t: s.t[ans], v: s.v[ans], monthly: !!s.mo[ans] };
}
function priceAtDisplay(m, t) {
  const p = priceAt(m, t); if (!p) return null;
  return { ...p, v: toCur(p.v, p.t) };
}
function rangeStart(r) {
  const now = new Date(); const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const n = parseInt(r);
  if (r === 'MAX') return -Infinity;
  if (r.endsWith('M')) d.setUTCMonth(d.getUTCMonth() - n); else d.setUTCFullYear(d.getUTCFullYear() - n);
  return d.getTime() / 1000;
}
function rangeSlice(m, r) {
  const s = state.series[m]; const t0 = rangeStart(r);
  let i = s.t.findIndex(t => t >= t0); if (i < 0) i = 0;
  // include the point just before the window so the line starts at the edge
  if (i > 0 && s.t[i] > t0 && r !== 'MAX') i--;
  const t = s.t.slice(i);
  return { t, v: s.v.slice(i).map((val, k) => toCur(val, t[k])), mo: s.mo.slice(i) };
}

/* ---------- render ---------- */
function paintFxBtn() {
  const btn = $('fxBtn'); if (!btn) return;
  const c = preferredCurrency(), m = window.GTFX?.meta?.(c);
  btn.textContent = c;
  btn.title = m ? `${m.name} (${m.symbol})` : c;
}
function setCurrency(c, opts) {
  c = String(c || '').toUpperCase();
  if (!(window.GTFX?.isCcy?.(c))) return;
  if (c !== 'USD' && !(rateOf(c) > 0) && c !== 'CAD') return;
  const prev = currency();
  state.currency = c;
  localStorage.setItem('currency', c);
  paintFxBtn();
  if (prev !== c) {
    if (!opts?.silent) window.GTAnalytics?.track?.('currency_changed', { from: prev, to: c });
    render();
  } else render();
  closeFxPanel();
}
/* Melt uses the Buy tab's weight and karat when both are set; otherwise 1 troy oz at spot. */
function paintMelt() {
  const val = $('meltValue'), basis = $('meltBasis'), line = $('meltLine');
  if (!val || !basis) return;
  const snap = window.Buy?.meltSnapshot?.() || null;
  if (!snap || snap.value == null || isNaN(snap.value)) {
    basis.textContent = '';
    val.textContent = '—';
    if (line) line.removeAttribute('title');
    return;
  }
  basis.textContent = '· ' + snap.basis;
  val.textContent = money(snap.value);
  if (line) line.title = snap.title || '';
}
function render() {
  if (!state.data) return;
  const m = state.metal, sp = spotOf(m), rc = refCloseOf(m);
  document.querySelectorAll('#metalSeg button').forEach(b => b.setAttribute('aria-selected', b.dataset.metal === m));
  paintFxBtn();
  $('metalName').textContent = m === 'gold' ? 'Gold' : 'Silver';
  const p = sp?.price;
  $('priceOz').textContent = money(p);
  $('priceG').textContent = money(p / G);
  paintMelt();
  const chg = $('chgDay');
  if (p && rc) {
    const d = p - rc.price;
    chg.className = 'chg ' + (d >= 0 ? 'up' : 'down');
    chg.innerHTML = `${signed(d)} (${pct(d / rc.price * 100)}) <span class="muted">vs prior close</span> <sup class="cite" data-cite="3">3</sup>`;
  } else { chg.textContent = ''; chg.className = 'chg'; }
  paintFresh();
  const tag = currency();
  $('statusLine').textContent = state.offline ? 'Offline · last data ' + fmtTime(state.data.generatedAt) : tag + ' · per troy oz & gram';
  if ($('priceCcy')) $('priceCcy').textContent = 'Prices in ' + tag;
  $('dataStamp').textContent = 'History file refreshed ' + fmtTime(state.data.generatedAt) + '.';
  document.querySelectorAll('#ranges button').forEach(b => b.classList.toggle('on', b.dataset.r === state.range));
  $('logScale').checked = state.log;
  if (state.view === 'prices') drawChart();
  renderHoldings();
  window.Buy?.refresh();
}

function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
function drawChart() {
  const m = state.metal, el = $('chart'); if (!state.series[m] || state.view !== 'prices') return;
  const sl = rangeSlice(m, state.range); state.slice = sl;
  const accent = css('--accent'), muted = css('--muted'), line = css('--line');
  const w = el.clientWidth || 360, h = el.clientHeight || 240;
  const yearsSpan = (sl.t[sl.t.length - 1] - sl.t[0]) / 31557600;
  const pre = ccyPrefix();
  const opts = {
    width: w, height: h, padding: [8, 4, 0, 0],
    cursor: { y: false, points: { size: 9, fill: accent, stroke: css('--card'), width: 2 }, drag: { x: false, y: false } },
    legend: { show: false }, select: { show: false },
    scales: { x: { time: true }, y: { distr: state.log ? 3 : 1, range: (u, mn, mx) => { if (state.log) return [mn * 0.92, mx * 1.08]; const pad = (mx - mn) * 0.08 || mx * 0.02; return [Math.max(0, mn - pad), mx + pad]; } } },
    axes: [
      { stroke: muted, grid: { show: false }, ticks: { show: false }, size: 26, font: '11px -apple-system,system-ui,sans-serif', space: 56,
        values: yearsSpan > 3 ? (u, vals) => vals.map(v => new Date(v * 1000).getUTCFullYear()) : (u, vals) => vals.map(v => new Date(v * 1000).toLocaleDateString('en-US', { month: 'short', ...(yearsSpan > 0.6 ? { year: '2-digit' } : { day: 'numeric' }), timeZone: 'UTC' })) },
      { stroke: muted, side: 1, size: 58, grid: { stroke: line, width: 1 }, ticks: { show: false }, font: '11px -apple-system,system-ui,sans-serif',
        values: (u, vals) => vals.map(v => v >= 1000 ? pre + (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : pre + (v >= 100 ? v.toFixed(0) : v.toFixed(v >= 10 ? 1 : 2))) }
    ],
    series: [{}, { stroke: accent, width: 2, points: { show: false },
      fill: (u) => { const g = u.ctx.createLinearGradient(0, u.bbox.top, 0, u.bbox.top + u.bbox.height); g.addColorStop(0, accent + '55'); g.addColorStop(1, accent + '00'); return g; } }],
    hooks: { setCursor: [u => showScrub(u.cursor.idx)] }
  };
  if (state.plot) state.plot.destroy();
  el.innerHTML = '';
  state.plot = new uPlot(opts, [sl.t, sl.v], el);
  attachTouch(state.plot);
  showScrub(null);
  // range change uses current spot vs first point of range
  const sp = spotOf(m)?.price, first = sl.v[0], rcEl = $('rangeChg');
  if (sp && first) {
    const d = sp - first;
    rcEl.className = 'range-chg ' + (d >= 0 ? 'up' : 'down');
    rcEl.innerHTML = `${pct(d / first * 100)}<div class="fine">${signed(d, 0)} since ${fmtDate(sl.t[0], !!sl.mo[0])}</div>`;
  }
  const hasMonthly = sl.mo.some(x => x), hasDaily = sl.mo.some(x => !x);
  const cites = [];
  if (hasMonthly) cites.push(m === 'gold' && sl.t[0] < toT('1960-01-01') ? '1,2' : '1');
  if (hasDaily) cites.push('3');
  let note = (hasMonthly && hasDaily ? 'Monthly avg before 2000, daily after' : hasMonthly ? 'Monthly averages' : 'Daily closes (COMEX futures)');
  const cur = currency();
  if (cur === 'CAD') {
    cites.push('6');
    const start = state.fxRows[0]?.[0] || '1960';
    note += `. Shown in CAD using official CAD per USD rates (annual ${start.slice(0, 4)}–2016, daily from 2017`;
    if (sl.t[0] < toT(start)) note += `; earlier points use the ${start.slice(0, 4)} rate`;
    note += ')';
  } else if (cur !== 'USD') {
    cites.push('7');
    const fx = rateOf(cur);
    note += `. Shown in ${cur}` + (fx ? ` at today’s USD/${cur} rate of ${fx}` : '') + ' (historical points are approximate)';
  }
  $('chartNote').innerHTML = note + ' ' + cites.join(',').split(',').map(c => `<sup class="cite" data-cite="${c}">${c}</sup>`).join('');
}
function showScrub(idx) {
  const sl = state.slice; if (!sl) return;
  const live = idx == null || idx < 0;
  if (live) {
    const sp = spotOf(state.metal)?.price ?? sl.v[sl.v.length - 1];
    $('scrubDate').textContent = 'Price history · ' + (state.range === 'MAX' ? 'all data' : state.range);
    $('scrubPrice').textContent = money(sp) + ' /oz';
    $('scrubGram').textContent = money(sp / G) + ' per gram · today';
  } else {
    const v = sl.v[idx], mo = !!sl.mo[idx];
    $('scrubDate').textContent = fmtDate(sl.t[idx], mo) + (mo ? ' · monthly avg' : ' · close');
    $('scrubPrice').textContent = money(v) + ' /oz';
    $('scrubGram').textContent = money(v / G) + ' per gram';
  }
}
function attachTouch(u) {
  const over = u.over;
  const move = e => {
    const t = e.touches ? e.touches[0] : e; if (!t) return;
    const r = over.getBoundingClientRect();
    const left = Math.min(Math.max(0, t.clientX - r.left), r.width);
    u.setCursor({ left, top: 10 });
    if (e.cancelable) e.preventDefault();
  };
  const end = () => { u.setCursor({ left: -10, top: -10 }); showScrub(null); };
  over.addEventListener('touchstart', move, { passive: false });
  over.addEventListener('touchmove', move, { passive: false });
  over.addEventListener('touchend', end); over.addEventListener('touchcancel', end);
  over.addEventListener('mouseleave', end);
}

/* ---------- holdings ---------- */
function fillPurity() {
  const m = $('hMetal').value;
  $('hPurity').innerHTML = PURITY[m].map(([l, v]) => `<option value="${v}">${l}</option>`).join('');
}
function pureOz(h) { return (h.unit === 'g' ? h.amount / G : h.amount) * h.purity; }
function renderHoldings() {
  const list = $('holdList'), tot = $('holdTotals');
  if (!state.holdings.length) { list.innerHTML = '<li class="empty">Add the gold or silver you own to see what it’s worth.</li>'; tot.innerHTML = ''; return; }
  let value = 0, day = 0, rng = 0, dayOk = true, rngOk = true;
  const t0 = rangeStart(state.range);
  list.innerHTML = state.holdings.map((h, i) => {
    const sp = spotOf(h.metal)?.price, rc = refCloseOf(h.metal), oz = pureOz(h);
    const v = sp ? oz * sp : null; if (v != null) value += v;
    if (sp && rc) day += oz * (sp - rc.price); else dayOk = false;
    const start = state.series[h.metal] ? (state.range === 'MAX' ? { t: state.series[h.metal].t[0], v: state.series[h.metal].v[0] } : priceAt(h.metal, t0)) : null;
    if (sp && start) rng += oz * (sp - toCur(start.v, start.t)); else rngOk = false;
    const pl = PURITY[h.metal].find(p => p[1] === h.purity)?.[0] || h.purity;
    return `<li><div><div class="t">${h.amount} ${h.unit === 'g' ? 'g' : 'oz'} ${h.metal}</div><div class="s">${pl}${h.note ? ' · ' + esc(h.note) : ''} · ${oz.toFixed(3)} oz pure</div></div>
      <div class="r"><div class="t">${money(v)}</div></div><button class="x" data-del="${i}" aria-label="Remove">×</button></li>`;
  }).join('');
  const cls = x => x >= 0 ? 'up' : 'down';
  tot.innerHTML = `<div class="tot"><div class="k">Value now</div><div class="v">${money(value, 0)}</div></div>
    <div class="tot"><div class="k">Today</div><div class="v ${dayOk ? cls(day) : ''}">${dayOk ? signed(day, 0) : '—'}</div></div>
    <div class="tot"><div class="k">${state.range === 'MAX' ? 'All data' : state.range} change</div><div class="v ${rngOk ? cls(rng) : ''}">${rngOk ? signed(rng, 0) : '—'}</div></div>`;
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/* ---------- AI chat ---------- */
const aiCache = new Map();
let lastAi = null;
function aiCfg() { const c = JSON.parse(localStorage.getItem('ai') || '{}'); return { endpoint: c.endpoint || DEFAULT_AI.endpoint, model: c.model || DEFAULT_AI.model }; }
function cacheKey(q) { return currency() + '|' + q.trim().toLowerCase().replace(/\s+/g, ' '); }
function contextText() {
  const tag = currency();
  const lines = [`Today: ${new Date().toDateString()}. Prices below are ${tag} per troy ounce (1 oz = 31.1035 g). Use ${ccyPrefix(tag)} in any numbers you give.`];
  for (const m of ['gold', 'silver']) {
    const sp = spotOf(m), rc = refCloseOf(m), s = state.series[m]; if (!sp || !s) continue;
    let l = `${m.toUpperCase()}: spot ${money(sp.price)} (${money(sp.price / G)}/g) as of ${sp.updatedAt}`;
    if (rc) l += `; prior close ≈ ${money(rc.price)} (${rc.date}), change ${pct((sp.price - rc.price) / rc.price * 100)}`;
    const now = Date.now() / 1000, hist = [];
    for (const y of [1, 5, 10, 20, 30, 50]) { const p = priceAtDisplay(m, now - y * 31557600); if (p) hist.push(`${y}y ago (${fmtDate(p.t, p.monthly)}): ${money(p.v)}`); }
    let hiI = 0; s.v.forEach((v, i) => { if (v > s.v[hiI]) hiI = i; });
    l += `. History: ${hist.join('; ')}. Highest close in data: ${money(toCur(s.v[hiI], s.t[hiI]))} on ${fmtDate(s.t[hiI], !!s.mo[hiI])}. Earliest data: ${fmtDate(s.t[0], true)} at ${money(toCur(s.v[0], s.t[0]))}.`;
    lines.push(l);
  }
  if (state.holdings.length) {
    lines.push('USER HOLDINGS: ' + state.holdings.map(h => { const sp = spotOf(h.metal)?.price; const oz = pureOz(h); return `${h.amount} ${h.unit} ${h.metal} at purity ${h.purity} = ${oz.toFixed(4)} oz pure ≈ ${money(sp * oz)}`; }).join('; '));
  } else lines.push('USER HOLDINGS: none entered.');
  const fx = fxRate();
  if (fx && tag !== 'USD') lines.push(`USD/${tag} rate: ${fx} ${tag} per 1 US dollar.`);
  lines.push('Data notes: monthly averages from World Bank before Aug 2000, daily COMEX futures closes after; live spot from Coinbase, with gold-api.com as a fallback. Historical CAD uses World Bank annual official rates through 2016 and Bank of Canada daily rates after that. Other currencies use today’s mid-market USD rate, so older converted figures are approximate.');
  return lines.join('\n');
}
function md(s) {
  let h = esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const out = []; let inList = false;
  for (const ln of h.split('\n')) {
    const m = ln.match(/^\s*[-*•]\s+(.*)/);
    if (m) { if (!inList) { out.push('<ul>'); inList = true; } out.push('<li>' + m[1] + '</li>'); }
    else { if (inList) { out.push('</ul>'); inList = false; } if (ln.trim()) out.push(ln + '<br>'); }
  }
  if (inList) out.push('</ul>');
  return out.join('').replace(/(<br>)+$/, '');
}
function addMsg(role, html, cls) { const d = document.createElement('div'); d.className = 'msg ' + role + (cls ? ' ' + cls : ''); d.innerHTML = html; $('chat').appendChild(d); $('chat').scrollTop = 1e9; return d; }
function localAnswer(q) {
  const t = q.toLowerCase(), spG = spotOf('gold'), spS = spotOf('silver');
  const priceLine = () => {
    const bits = [];
    if (spG) bits.push(`Gold is ${money(spG.price)} per troy ounce (${money(spG.price / G)} per gram)` + (spG.updatedAt ? `, as of ${fmtTime(spG.updatedAt)}` : ''));
    if (spS) bits.push(`silver is ${money(spS.price)} per ounce (${money(spS.price / G)} per gram)`);
    const fx = fxRate();
    const src = state.live?.source || liveCtl.lastSource || 'the app';
    let s = bits.join(', and ') + '.';
    if (currency() !== 'USD' && fx) s += ` That’s based on a USD/${currency()} rate of ${fx.toFixed(6)} from ${state.fxRatesSource || state.live?.fx?.source || 'the exchange-rate feed'}.`;
    s += ` Live prices are from ${src}. This is not financial advice.`;
    return s;
  };
  if (/holding|what.*(worth|value)|how much.*(i (have|own)|my (gold|silver|holding))/.test(t)) {
    if (!state.holdings.length) return 'You haven’t added any holdings yet. Open the Prices tab and tap Add to enter what you own, and I’ll value it at the current ' + currency() + ' spot. ' + priceLine();
    let value = 0;
    const parts = state.holdings.map(h => {
      const sp = spotOf(h.metal)?.price, oz = pureOz(h), v = sp ? oz * sp : 0;
      value += v;
      return `${h.amount} ${h.unit === 'g' ? 'g' : 'oz'} ${h.metal} (${oz.toFixed(3)} oz pure) ≈ ${money(v)}`;
    });
    return `Your holdings are worth about ${money(value)} at the current ${currency()} spot: ${parts.join('; ')}. ${priceLine()}`;
  }
  if (/50 year|20 year|10 year|5 year|30 year|1 year|how has gold|over the (last|past)|histor|long[- ]term/.test(t)) {
    if (!spG || !state.series.gold) return null;
    const now = Date.now() / 1000, bits = [`Gold is ${money(spG.price)} per ounce today`];
    for (const y of [1, 5, 10, 20, 30, 50]) {
      const p = priceAtDisplay('gold', now - y * 31557600);
      if (p) bits.push(`${y} year${y > 1 ? 's' : ''} ago it was about ${money(p.v)} (${fmtDate(p.t, p.monthly)})`);
    }
    const s = state.series.gold; let hiI = 0; s.v.forEach((v, i) => { if (v > s.v[hiI]) hiI = i; });
    bits.push(`the highest close in this data is ${money(toCur(s.v[hiI], s.t[hiI]))} on ${fmtDate(s.t[hiI], !!s.mo[hiI])}`);
    if (currency() === 'CAD') bits.push('older CAD figures use official annual exchange rates through 2016 and daily Bank of Canada rates after that; years before 1960 use the 1960 rate');
    else if (currency() !== 'USD') bits.push('historical figures in ' + currency() + ' use today’s exchange rate, so older values are approximate');
    return bits.join('; ') + '. These are historical prices, not a forecast. This is not financial advice.';
  }
  if (/why.*(move|up|down|today|rally|drop)|news|what happened/.test(t)) {
    let s = 'I don’t have today’s news feed, so I can’t say exactly why the price moved. In general, gold often reacts to the U.S. dollar, interest-rate expectations, inflation data, and safe-haven demand.';
    if (spG && refCloseOf('gold')) {
      const rc = refCloseOf('gold'), d = spG.price - rc.price;
      s += ` Versus the prior close of ${money(rc.price)} (${rc.date}), gold is ${signed(d)} (${pct(d / rc.price * 100)}) at ${money(spG.price)} per ounce.`;
    } else s += ' ' + priceLine();
    return s + ' This is not financial advice.';
  }
  if (/\b(spot|price|how much|current|worth per|ounce|gram)\b/.test(t) && /gold|silver|metal/.test(t)) return priceLine();
  if (/what.*(troy|ounce)|how many gram|31\.103|pennyweight|\bdwt\b/.test(t)) {
    const g = spG ? ` At today’s gold spot, that’s ${money(spG.price)} per ounce or ${money(spG.price / G)} per gram.` : '';
    return 'A troy ounce is 31.1035 grams (and 20 pennyweight / dwt). It’s the standard unit for gold and silver prices, and it’s a bit heavier than a regular avoirdupois ounce (28.35 g).' + g;
  }
  return null;
}
function parseAiReply(j, text) {
  if (text && typeof text === 'string') {
    const trim = text.trim();
    if (trim && !trim.startsWith('{') && !trim.startsWith('[')) return trim;
    try { j = JSON.parse(trim); } catch { if (trim) return trim; }
  }
  return (j?.choices?.[0]?.message?.content || j?.content || j?.reply || j?.text || '').trim();
}
function aiProviders() {
  const cfg = aiCfg();
  const list = [];
  if (cfg.endpoint && cfg.endpoint !== DEFAULT_AI.endpoint) list.push({ name: 'custom', kind: 'post', url: cfg.endpoint, model: cfg.model });
  if (WORKER_URL) list.push({ name: 'worker', kind: 'post', url: WORKER_URL, model: cfg.model || 'openai' });
  list.push({ name: 'pollinations-post', kind: 'post', url: 'https://text.pollinations.ai/openai', model: 'openai' });
  list.push({ name: 'pollinations-post-fast', kind: 'post', url: 'https://text.pollinations.ai/openai', model: 'openai-fast' });
  list.push({ name: 'pollinations-get-openai', kind: 'get', model: 'openai' });
  list.push({ name: 'pollinations-get-fast', kind: 'get', model: 'openai-fast' });
  list.push({ name: 'pollinations-get', kind: 'get' });
  return list;
}
async function fetchWithTimeout(url, opts, ms) {
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctrl.signal, cache: 'no-store' }); }
  finally { clearTimeout(to); }
}
async function callProvider(p, sys, q, history, ms) {
  ms = ms || AI_TIMEOUT;
  if (p.kind === 'post') {
    const r = await fetchWithTimeout(p.url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: p.model || 'openai', messages: [{ role: 'system', content: sys }, ...history, { role: 'user', content: q }], private: true, referrer: 'gold-tracker-pwa' })
    }, ms);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const ct = r.headers.get('content-type') || '';
    if (ct.includes('json')) {
      const a = parseAiReply(await r.json());
      if (!a) throw new Error('empty');
      return a;
    }
    const a = parseAiReply(null, await r.text());
    if (!a) throw new Error('empty');
    return a;
  }
  const prompt = sys + '\n\nUser: ' + q;
  const url = 'https://text.pollinations.ai/' + encodeURIComponent(prompt) + (p.model ? '?model=' + encodeURIComponent(p.model) : '');
  const r = await fetchWithTimeout(url, { method: 'GET' }, ms);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const a = parseAiReply(null, await r.text());
  if (!a) throw new Error('empty');
  return a;
}
async function askWithChain(sys, q, history) {
  const opts = state.askOpts || {};
  if (opts.failAll) throw new Error('forced fail');
  const deadline = performance.now() + (opts.budgetMs || 30000);
  let lastErr;
  const list = aiProviders();
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const tries = (p.kind === 'post' && i < 3) ? 2 : 1;
    for (let attempt = 0; attempt < tries; attempt++) {
      const remain = deadline - performance.now();
      if (remain < 1500) throw lastErr || new Error('budget');
      const t0 = performance.now();
      try {
        const a = await callProvider(p, sys, q, history, Math.min(AI_TIMEOUT, remain));
        lastAi = { provider: p.name, ms: Math.round(performance.now() - t0), source: 'ai', attempt: attempt + 1 };
        return a;
      } catch (e) {
        lastErr = e;
        lastAi = { provider: p.name, ms: Math.round(performance.now() - t0), source: 'error', error: e.name === 'AbortError' ? 'timeout' : String(e.message || e), attempt: attempt + 1 };
        if (attempt === 0 && tries > 1) await new Promise(r => setTimeout(r, 400));
      }
    }
  }
  throw lastErr || new Error('all providers failed');
}
async function ask(q, opts = {}) {
  if (!q.trim()) return;
  if (!opts.silentUser) addMsg('me', esc(q));
  if (!opts.silentUser) window.GTAnalytics?.track?.('ai_question_asked', { currency: currency() });
  const key = cacheKey(q);
  const hit = !opts.skipCache && aiCache.get(key);
  if (hit && Date.now() - hit.at < AI_CACHE_MS) {
    lastAi = { provider: hit.provider, ms: 0, source: 'cache' };
    addMsg('bot', md(hit.text));
    state.chat.push({ role: 'user', content: q }, { role: 'assistant', content: hit.text });
    return hit.text;
  }
  state.chat.push({ role: 'user', content: q });
  const pending = addMsg('bot', 'Thinking…', 'typing');
  const sys = 'You are a friendly, concise assistant inside a personal gold & silver price app. Answer in plain language for a non-expert, in a few short sentences or bullets. Use the live data below for any numbers and say when something is outside it. You cannot browse the web, so for questions about why prices moved today, give general well-known drivers and say you lack today\'s news. Do not give personalized financial advice; you may explain general considerations. Never invent prices.\n\nLIVE APP DATA:\n' + contextText();
  try {
    const a = await askWithChain(sys, q, state.chat.slice(-8, -1));
    state.chat.push({ role: 'assistant', content: a });
    aiCache.set(key, { at: Date.now(), text: a, provider: lastAi?.provider });
    pending.className = 'msg bot'; pending.innerHTML = md(a);
    return a;
  } catch (e) {
    const local = localAnswer(q);
    if (local) {
      lastAi = { ...(lastAi || {}), source: 'local' };
      state.chat.push({ role: 'assistant', content: local });
      aiCache.set(key, { at: Date.now(), text: local, provider: 'local' });
      pending.className = 'msg bot'; pending.innerHTML = md(local) + '<div class="fine">Answered from the app’s own price data because the AI service was busy.</div>';
      return local;
    }
    state.chat.pop();
    lastAi = { ...(lastAi || {}), source: 'fail', error: e.name === 'AbortError' ? 'timeout' : String(e.message || e) };
    pending.className = 'msg bot err';
    const why = !navigator.onLine ? 'You’re offline. The AI needs an internet connection.' : 'AI is busy, try again.';
    pending.dataset.q = q;
    pending.innerHTML = esc(why) + ' <button type="button" class="ghost small retry-ai">Try again</button>';
  } finally { $('chat').scrollTop = 1e9; }
}

/* ---------- events ---------- */
function setView(v) {
  const allowed = { buy:1, prices:1, ask:1, reviews:1 };
  if (!allowed[v]) v = 'buy';
  state.view = v;
  document.querySelectorAll('#viewSeg button[data-view]').forEach(b => b.setAttribute('aria-selected', b.dataset.view === v));
  if ($('viewBuy')) $('viewBuy').hidden = v !== 'buy';
  if ($('viewPrices')) $('viewPrices').hidden = v !== 'prices';
  if ($('viewAsk')) $('viewAsk').hidden = v !== 'ask';
  if ($('viewReviews')) $('viewReviews').hidden = v !== 'reviews';
  document.body.classList.toggle('buy-view', v === 'buy');
  document.body.classList.toggle('prices-view', v === 'prices');
  document.body.classList.toggle('ask-view', v === 'ask');
  document.body.classList.toggle('reviews-view', v === 'reviews');
  if (v === 'prices') requestAnimationFrame(() => drawChart());
  else if (v === 'buy') { ignoreNavFieldFocus(); window.Buy?.focus(); }
  if (v === 'ask') { const c = $('chat'); if (c) c.scrollTop = 1e9; }
}
function paintFxFresh() {
  const el = $('fxFresh'); if (!el) return;
  const at = state.fxRatesAt, src = state.fxRatesSource || 'exchange rates';
  if (!at) { el.textContent = 'Rates not loaded yet.'; return; }
  const ago = Math.max(0, Date.now() - new Date(at).getTime());
  const when = ago < 60 * 1000 ? 'just now' : ago < 3600 * 1000 ? Math.round(ago / 60000) + 'm ago' : Math.round(ago / 3600000) + 'h ago';
  el.textContent = (state.fxStale ? 'Rates may be stale · ' : 'Rates updated ') + when + ' · ' + src;
}
function fxItems() { return window.GTFX?.listFromRates?.(state.fxRates || { USD: 1, CAD: rateOf('CAD') || 1 }) || []; }
function renderFxList(q) {
  const list = $('fxList'); if (!list) return;
  const items = window.GTFX?.search?.(fxItems(), q) || [];
  const cur = currency();
  list.innerHTML = items.slice(0, 200).map(it => `<li><button type="button" role="option" data-ccy="${it.code}" aria-selected="${it.code === cur}"><span class="code">${it.code}</span><span class="name">${it.name}</span><span class="sym">${it.symbol}</span></button></li>`).join('')
    || '<li class="empty">No matches</li>';
}
function openFxPanel() {
  const panel = $('fxPanel'), btn = $('fxBtn'); if (!panel) return;
  panel.hidden = false; btn.setAttribute('aria-expanded', 'true');
  renderFxList($('fxSearch')?.value || '');
  paintFxFresh();
  if (state.fxStale || !state.fxRates) fetchWorldFx();
  setTimeout(() => $('fxSearch')?.focus(), 50);
}
function closeFxPanel() {
  const panel = $('fxPanel'), btn = $('fxBtn'); if (!panel) return;
  panel.hidden = true; btn.setAttribute('aria-expanded', 'false');
}
function bindFxMenu() {
  const wrap = $('fxWrap'); if (!wrap) return;
  paintFxBtn();
  $('fxBtn').addEventListener('click', e => {
    e.stopPropagation();
    if ($('fxPanel').hidden) openFxPanel(); else closeFxPanel();
  });
  $('fxSearch').addEventListener('input', e => renderFxList(e.target.value));
  $('fxList').addEventListener('click', e => {
    const b = e.target.closest('button[data-ccy]'); if (b) setCurrency(b.dataset.ccy);
  });
  document.addEventListener('click', e => { if (!wrap.contains(e.target)) closeFxPanel(); });
}


/* Hide the floating bottom nav while the on-screen keyboard is open.
   The fixed #viewSeg shell stays transform:none; only the inner pill fades/slides. */
function isKeyboardField(el) {
  if (!el || el.nodeType !== 1) return false;
  const t = el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
  if (!t || t.disabled || t.readOnly) return false;
  if (t.matches('textarea, select, [contenteditable]:not([contenteditable="false"])')) return true;
  const type = (t.getAttribute('type') || 'text').toLowerCase();
  return !['button','submit','reset','checkbox','radio','file','hidden','image','range','color'].includes(type);
}
let ignoreFieldFocus = 0;
function ignoreNavFieldFocus(ms) {
  ignoreFieldFocus++;
  setTimeout(() => { ignoreFieldFocus = Math.max(0, ignoreFieldFocus - 1); }, ms == null ? 80 : ms);
}
function initNavKeyboardHide() {
  const nav = $('viewSeg'); if (!nav) return;
  const GAP = 140; // px; larger than a collapsing iOS URL bar, smaller than a keyboard
  let focusOpen = false, hideTimer = 0, sawViewportKeyboard = false;

  const viewportKeyboard = () => {
    const vv = window.visualViewport;
    if (!vv) return null;
    const gap = window.innerHeight - vv.height;
    if (gap >= GAP) { sawViewportKeyboard = true; return true; }
    if (sawViewportKeyboard && gap < 80) return false;
    return null;
  };
  const sync = () => {
    const vv = viewportKeyboard();
    const open = vv === true || (vv !== false && focusOpen);
    nav.classList.toggle('nav-kb-hidden', open);
    nav.toggleAttribute('inert', open);
    nav.setAttribute('aria-hidden', open ? 'true' : 'false');
    document.body.classList.toggle('kb-open', open);
  };

  document.addEventListener('focusin', e => {
    if (!isKeyboardField(e.target) || ignoreFieldFocus) return;
    clearTimeout(hideTimer);
    focusOpen = true;
    sync();
  });
  // If a field is already focused (Buy auto-focus), a later tap should still hide the bar.
  document.addEventListener('pointerdown', e => {
    if (!isKeyboardField(e.target) || ignoreFieldFocus) return;
    clearTimeout(hideTimer);
    focusOpen = true;
    sync();
  }, { capture: true, passive: true });
  document.addEventListener('focusout', () => {
    // Delay only to ignore the brief gap while focus moves between fields.
    // Do not treat a leftover programmatic focus (Buy tab auto-focuses #weight)
    // as a keyboard just because a field happens to be activeElement.
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!isKeyboardField(document.activeElement)) {
        focusOpen = false;
        sync();
      }
    }, 160);
  });
  const onVv = () => sync();
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', onVv);
    visualViewport.addEventListener('scroll', onVv);
  }
  addEventListener('resize', onVv);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
  sync();
}

function bind() {
  $('viewSeg').addEventListener('click', e => { const b = e.target.closest('button[data-view]'); if (b) setView(b.dataset.view); });
  $('metalSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; state.metal = b.dataset.metal; localStorage.setItem('metal', state.metal); render(); });
  bindFxMenu();
  $('ranges').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; state.range = b.dataset.r; localStorage.setItem('range', state.range); render(); });
  $('logScale').addEventListener('change', e => { state.log = e.target.checked; localStorage.setItem('log', state.log ? '1' : '0'); drawChart(); });
  $('addToggle').addEventListener('click', () => { $('addForm').hidden = !$('addForm').hidden; $('hMetal').value = state.metal; fillPurity(); });
  $('addCancel').addEventListener('click', () => { $('addForm').hidden = true; });
  $('hMetal').addEventListener('change', fillPurity);
  $('addForm').addEventListener('submit', e => {
    e.preventDefault();
    const amount = parseFloat($('hAmount').value); if (!(amount > 0)) return;
    state.holdings.push({ metal: $('hMetal').value, amount, unit: $('hUnit').value, purity: parseFloat($('hPurity').value), note: $('hNote').value.trim() });
    localStorage.setItem('holdings', JSON.stringify(state.holdings));
    $('addForm').reset(); $('addForm').hidden = true; renderHoldings();
  });
  $('holdList').addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; state.holdings.splice(+b.dataset.del, 1); localStorage.setItem('holdings', JSON.stringify(state.holdings)); renderHoldings(); });
  $('chatForm').addEventListener('submit', e => { e.preventDefault(); const q = $('chatInput').value; $('chatInput').value = ''; ask(q); });
  $('aiChips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) ask(b.textContent); });
  $('chat').addEventListener('click', e => { const b = e.target.closest('.retry-ai'); if (!b) return; const q = b.closest('.msg')?.dataset.q; if (q) ask(q, { skipCache: true, silentUser: true }); });
  $('aiSettingsBtn').addEventListener('click', () => { const c = JSON.parse(localStorage.getItem('ai') || '{}'); $('aiEndpoint').value = c.endpoint || ''; $('aiModel').value = c.model || ''; $('aiDialog').showModal(); });
  $('aiDialog').addEventListener('close', () => { if ($('aiDialog').returnValue === 'save') localStorage.setItem('ai', JSON.stringify({ endpoint: $('aiEndpoint').value.trim(), model: $('aiModel').value.trim() })); });
  document.addEventListener('click', e => { const c = e.target.closest('sup.cite'); if (!c) return; const li = $('src' + c.dataset.cite); if (!li) return; li.scrollIntoView({ behavior: 'smooth', block: 'center' }); li.classList.add('flash'); setTimeout(() => li.classList.remove('flash'), 1500); });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(drawChart, 150); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', drawChart);
  setupLive();
}

window.GT = {
  spotOf: m => spotOf(m), metal: () => state.metal, offline: () => !!state.offline,
  freshness: () => freshnessText(spotOf(state.metal)?.updatedAt, state.offline),
  source: () => state.live?.source || liveCtl.lastSource || '',
  fetches: () => liveCtl.fetches,
  busy: () => liveCtl.busy,
  setPollMs: ms => { liveCtl.pollMs = Math.max(250, +ms || LIVE_MS); if (document.visibilityState === 'visible') scheduleLive(); },
  pollMs: () => liveCtl.pollMs,
  fetchLive,
  currency, preferredCurrency, setCurrency, money, convert, fxRate, fxAt, rateOf,
  fxSource: () => state.fxRatesSource || state.live?.fx?.source || state.data?.fx?.source || '',
  fxRatesAt: () => state.fxRatesAt,
  fxStale: () => !!state.fxStale,
  fetchWorldFx,
  version: () => APP_VERSION,
  paintMelt,
  ask, localAnswer,
  lastAi: () => lastAi,
  aiCache,
  setAskOpts: o => { state.askOpts = o || null; },
  WORKER_URL: () => WORKER_URL,
  track: (e, p) => window.GTAnalytics?.track?.(e, p)
};

/* Unique-device counter (Abacus, keyless). Increment once per device on the live site. */
const USER_COUNT_API = 'https://abacus.jasoncameron.dev';
const USER_COUNT_NS = 'gold-tracker-veleven';
const USER_COUNT_KEY = 'unique-devices';
const USER_COUNT_FLAG = 'gt.userCounted';
function analyticsAllowed() {
  return window.GTAnalytics?.analyticsAllowed?.() === true;
}
async function initUserCount() {
  const el = $('userCount'); if (!el) return;
  const hide = () => { el.hidden = true; el.textContent = ''; };
  if (!analyticsAllowed()) return hide();
  const show = n => {
    n = parseInt(n, 10);
    if (!(n >= 1)) return hide();
    el.hidden = false;
    el.textContent = ' · Used by ' + n.toLocaleString('en-US') + (n === 1 ? ' person' : ' people');
  };
  const fetchCount = async path => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    try {
      const r = await fetch(USER_COUNT_API + path, { mode: 'cors', signal: ctrl.signal });
      if (r.status === 404) return { value: 0 };
      if (!r.ok) throw new Error('count ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  };
  try {
    const already = localStorage.getItem(USER_COUNT_FLAG) === '1';
    const live = location.hostname === 'velevenai-code.github.io';
    const canHit = live && !already;
    const data = canHit
      ? await fetchCount('/hit/' + USER_COUNT_NS + '/' + USER_COUNT_KEY)
      : await fetchCount('/get/' + USER_COUNT_NS + '/' + USER_COUNT_KEY);
    if (canHit && data && data.value >= 1) localStorage.setItem(USER_COUNT_FLAG, '1');
    if (data && data.value >= 1) show(data.value); else hide();
  } catch (e) { hide(); }
}

window.addEventListener('gt-consent-change', () => { initUserCount(); });

async function init() {
  bind(); initNavKeyboardHide(); fillPurity();
  window.Buy?.init(); setView('buy');
  await loadData();
  render();
  fetchLive();
  fetchWorldFx().then(() => render());
  setInterval(() => { if (document.visibilityState === 'visible') fetchWorldFx(); }, 30 * 60 * 1000);
  $('appVersion').textContent = `v${APP_VERSION} · built ${fmtTime(BUILD_DATE)}`;
  window.GTAnalytics?.init?.();
  initUserCount();
  setupUpdates();
}
/* ---------- auto-update ---------- */
async function setupUpdates() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  let reg, userAsked = false, waiting = null;
  const banner = $('updateBanner');
  const show = w => { waiting = w; banner.hidden = false; };
  const watch = r => {
    if (r.waiting && navigator.serviceWorker.controller) show(r.waiting);
    r.addEventListener('updatefound', () => {
      const nw = r.installing; if (!nw) return;
      nw.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) show(nw); });
    });
  };
  try { reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); watch(reg); } catch (e) { return; }
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (userAsked) { userAsked = false; location.reload(); } });
  banner.addEventListener('click', () => {
    userAsked = true; banner.textContent = 'Updating…';
    (waiting || reg.waiting)?.postMessage({ type: 'SKIP_WAITING' });
    setTimeout(() => location.reload(), 3000); // fallback
  });
  const check = () => reg.update().catch(() => {});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  addEventListener('focus', check);
  setInterval(check, 15 * 60 * 1000);
  $('checkUpdate').addEventListener('click', async e => {
    e.preventDefault(); const a = $('checkUpdate'); a.textContent = 'Checking…';
    await check(); setTimeout(() => { a.textContent = reg.waiting || reg.installing ? 'Update found' : 'You’re on the latest'; setTimeout(() => a.textContent = 'Check for updates', 2500); }, 1200);
  });
}
init();
})();
