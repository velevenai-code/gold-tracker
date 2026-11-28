(() => {
'use strict';
const G = 31.1034768;
const APP_VERSION = '1.4.0', BUILD_DATE = '2026-11-28T07:50:00Z'; // keep in sync with VERSION in sw.js
const PURITY = {
  gold: [['24k / .999 fine', 0.999], ['22k (91.7%)', 0.9167], ['18k (75%)', 0.75], ['14k (58.5%)', 0.585], ['10k (41.7%)', 0.417]],
  silver: [['.999 fine', 0.999], ['.925 sterling', 0.925], ['.900 coin', 0.9], ['.800', 0.8]]
};
const DEFAULT_AI = { endpoint: 'https://text.pollinations.ai/openai', model: 'openai' };
const $ = id => document.getElementById(id);
const state = {
  metal: localStorage.getItem('metal') || 'gold',
  range: localStorage.getItem('range') || '1Y',
  log: localStorage.getItem('log') === '1',
  view: 'buy',
  data: null, live: JSON.parse(localStorage.getItem('live') || '{}'),
  holdings: JSON.parse(localStorage.getItem('holdings') || '[]'),
  chat: [], plot: null, series: {}
};
const usd = (v, d) => v == null || isNaN(v) ? '—' : v.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: d ?? 2, maximumFractionDigits: d ?? 2 });
const signed = (v, d) => (v >= 0 ? '+' : '−') + usd(Math.abs(v), d);
const pct = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2) + '%';
const fmtDate = (t, monthly) => new Date(t * 1000).toLocaleDateString('en-US', monthly ? { month: 'short', year: 'numeric', timeZone: 'UTC' } : { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const fmtTime = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); };
const toT = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 1000;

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
  if (!state.series.silver) $('metalSeg').hidden = true;
}
const LIVE_MS = 45000;
const liveCtl = { busy: false, timer: 0, freshTimer: 0, fail: 0, pollMs: LIVE_MS, lastSource: '', fetches: 0 };
async function fetchJson(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
async function fetchFromCoinbase() {
  const [g, s] = await Promise.all([
    fetchJson('https://api.coinbase.com/v2/prices/XAU-USD/spot'),
    fetchJson('https://api.coinbase.com/v2/prices/XAG-USD/spot')
  ]);
  const gp = parseFloat(g?.data?.amount), sp = parseFloat(s?.data?.amount);
  if (!(gp > 0 && sp > 0)) throw new Error('coinbase');
  const at = new Date().toISOString();
  return { gold: { price: gp, updatedAt: at }, silver: { price: sp, updatedAt: at }, source: 'coinbase' };
}
async function fetchFromGoldApi() {
  const [g, s] = await Promise.all(['XAU', 'XAG'].map(sym => fetchJson('https://api.gold-api.com/price/' + sym)));
  if (!(g?.price > 0 && s?.price > 0)) throw new Error('gold-api');
  return { gold: { price: g.price, updatedAt: g.updatedAt }, silver: { price: s.price, updatedAt: s.updatedAt }, source: 'gold-api' };
}
function cents(v) { return v == null || isNaN(v) ? null : Math.round(Number(v) * 100); }
function pulsePrices() {
  ['priceOz', 'buySpot'].forEach(id => { const el = $(id); if (!el) return; el.classList.remove('price-pulse'); void el.offsetWidth; el.classList.add('price-pulse'); });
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
}
function scheduleLive() {
  clearTimeout(liveCtl.timer);
  if (document.visibilityState !== 'visible') return;
  const delay = liveCtl.fail ? Math.min(liveCtl.pollMs * 2 ** liveCtl.fail, 5 * 60 * 1000) : liveCtl.pollMs;
  liveCtl.timer = setTimeout(() => fetchLive(), delay);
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
    state.live = { gold: quote.gold, silver: quote.silver, fetchedAt: new Date().toISOString(), source: quote.source };
    liveCtl.lastSource = quote.source;
    localStorage.setItem('live', JSON.stringify(state.live));
    state.offline = false;
    liveCtl.fail = 0;
    const m = state.metal;
    const changed = cents(prev?.[m]?.price) != null && cents(state.live[m].price) != null && cents(prev[m].price) !== cents(state.live[m].price);
    render();
    if (changed) pulsePrices();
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
function spotOf(m) {
  const l = state.live?.[m], d = state.data?.metals?.[m]?.spot;
  if (l && d) return new Date(l.updatedAt) >= new Date(d.updatedAt) ? l : d;
  return l || d || null;
}
function refCloseOf(m) { return state.data?.metals?.[m]?.refClose || null; }
function priceAt(m, t) { // last price on or before t
  const s = state.series[m]; if (!s) return null;
  let lo = 0, hi = s.t.length - 1, ans = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (s.t[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  return { t: s.t[ans], v: s.v[ans], monthly: !!s.mo[ans] };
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
  return { t: s.t.slice(i), v: s.v.slice(i), mo: s.mo.slice(i) };
}

/* ---------- render ---------- */
function render() {
  if (!state.data) return;
  const m = state.metal, sp = spotOf(m), rc = refCloseOf(m);
  document.querySelectorAll('#metalSeg button').forEach(b => b.setAttribute('aria-selected', b.dataset.metal === m));
  $('metalName').textContent = m === 'gold' ? 'Gold' : 'Silver';
  const p = sp?.price;
  $('priceOz').textContent = usd(p);
  $('priceG').textContent = usd(p / G);
  const chg = $('chgDay');
  if (p && rc) {
    const d = p - rc.price;
    chg.className = 'chg ' + (d >= 0 ? 'up' : 'down');
    chg.innerHTML = `${signed(d)} (${pct(d / rc.price * 100)}) <span class="muted">vs prior close</span> <sup class="cite" data-cite="3">3</sup>`;
  } else { chg.textContent = ''; chg.className = 'chg'; }
  paintFresh();
  $('statusLine').textContent = state.offline ? 'Offline · last data ' + fmtTime(state.data.generatedAt) : 'USD · per troy oz & gram';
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
  const opts = {
    width: w, height: h, padding: [8, 4, 0, 0],
    cursor: { y: false, points: { size: 9, fill: accent, stroke: css('--card'), width: 2 }, drag: { x: false, y: false } },
    legend: { show: false }, select: { show: false },
    scales: { x: { time: true }, y: { distr: state.log ? 3 : 1, range: (u, mn, mx) => { if (state.log) return [mn * 0.92, mx * 1.08]; const pad = (mx - mn) * 0.08 || mx * 0.02; return [Math.max(0, mn - pad), mx + pad]; } } },
    axes: [
      { stroke: muted, grid: { show: false }, ticks: { show: false }, size: 26, font: '11px -apple-system,system-ui,sans-serif', space: 56,
        values: yearsSpan > 3 ? (u, vals) => vals.map(v => new Date(v * 1000).getUTCFullYear()) : (u, vals) => vals.map(v => new Date(v * 1000).toLocaleDateString('en-US', { month: 'short', ...(yearsSpan > 0.6 ? { year: '2-digit' } : { day: 'numeric' }), timeZone: 'UTC' })) },
      { stroke: muted, side: 1, size: 52, grid: { stroke: line, width: 1 }, ticks: { show: false }, font: '11px -apple-system,system-ui,sans-serif',
        values: (u, vals) => vals.map(v => v >= 1000 ? '$' + (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : '$' + (v >= 100 ? v.toFixed(0) : v.toFixed(v >= 10 ? 1 : 2))) }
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
  $('chartNote').innerHTML = (hasMonthly && hasDaily ? 'Monthly avg before 2000, daily after' : hasMonthly ? 'Monthly averages' : 'Daily closes (COMEX futures)') +
    ' ' + cites.join(',').split(',').map(c => `<sup class="cite" data-cite="${c}">${c}</sup>`).join('');
}
function showScrub(idx) {
  const sl = state.slice; if (!sl) return;
  const live = idx == null || idx < 0;
  if (live) {
    const sp = spotOf(state.metal)?.price ?? sl.v[sl.v.length - 1];
    $('scrubDate').textContent = 'Price history · ' + (state.range === 'MAX' ? 'all data' : state.range);
    $('scrubPrice').textContent = usd(sp) + ' /oz';
    $('scrubGram').textContent = usd(sp / G) + ' per gram · today';
  } else {
    const v = sl.v[idx], mo = !!sl.mo[idx];
    $('scrubDate').textContent = fmtDate(sl.t[idx], mo) + (mo ? ' · monthly avg' : ' · close');
    $('scrubPrice').textContent = usd(v) + ' /oz';
    $('scrubGram').textContent = usd(v / G) + ' per gram';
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
    const start = state.series[h.metal] ? (state.range === 'MAX' ? { v: state.series[h.metal].v[0] } : priceAt(h.metal, t0)) : null;
    if (sp && start) rng += oz * (sp - start.v); else rngOk = false;
    const pl = PURITY[h.metal].find(p => p[1] === h.purity)?.[0] || h.purity;
    return `<li><div><div class="t">${h.amount} ${h.unit === 'g' ? 'g' : 'oz'} ${h.metal}</div><div class="s">${pl}${h.note ? ' · ' + esc(h.note) : ''} · ${oz.toFixed(3)} oz pure</div></div>
      <div class="r"><div class="t">${usd(v)}</div></div><button class="x" data-del="${i}" aria-label="Remove">×</button></li>`;
  }).join('');
  const cls = x => x >= 0 ? 'up' : 'down';
  tot.innerHTML = `<div class="tot"><div class="k">Value now</div><div class="v">${usd(value, 0)}</div></div>
    <div class="tot"><div class="k">Today</div><div class="v ${dayOk ? cls(day) : ''}">${dayOk ? signed(day, 0) : '—'}</div></div>
    <div class="tot"><div class="k">${state.range === 'MAX' ? 'All data' : state.range} change</div><div class="v ${rngOk ? cls(rng) : ''}">${rngOk ? signed(rng, 0) : '—'}</div></div>`;
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/* ---------- AI chat ---------- */
function aiCfg() { const c = JSON.parse(localStorage.getItem('ai') || '{}'); return { endpoint: c.endpoint || DEFAULT_AI.endpoint, model: c.model || DEFAULT_AI.model }; }
function contextText() {
  const lines = [`Today: ${new Date().toDateString()}. All prices USD per troy ounce (1 oz = 31.1035 g).`];
  for (const m of ['gold', 'silver']) {
    const sp = spotOf(m), rc = refCloseOf(m), s = state.series[m]; if (!sp || !s) continue;
    let l = `${m.toUpperCase()}: spot ${usd(sp.price)} (${usd(sp.price / G)}/g) as of ${sp.updatedAt}`;
    if (rc) l += `; prior close ≈ ${usd(rc.price)} (${rc.date}), change ${pct((sp.price - rc.price) / rc.price * 100)}`;
    const now = Date.now() / 1000, hist = [];
    for (const y of [1, 5, 10, 20, 30, 50]) { const p = priceAt(m, now - y * 31557600); if (p) hist.push(`${y}y ago (${fmtDate(p.t, p.monthly)}): ${usd(p.v)}`); }
    let hiI = 0; s.v.forEach((v, i) => { if (v > s.v[hiI]) hiI = i; });
    l += `. History: ${hist.join('; ')}. Highest close in data: ${usd(s.v[hiI])} on ${fmtDate(s.t[hiI], !!s.mo[hiI])}. Earliest data: ${fmtDate(s.t[0], true)} at ${usd(s.v[0])}.`;
    lines.push(l);
  }
  if (state.holdings.length) {
    lines.push('USER HOLDINGS: ' + state.holdings.map(h => { const sp = spotOf(h.metal)?.price; const oz = pureOz(h); return `${h.amount} ${h.unit} ${h.metal} at purity ${h.purity} = ${oz.toFixed(4)} oz pure ≈ ${usd(sp * oz)}`; }).join('; '));
  } else lines.push('USER HOLDINGS: none entered.');
  lines.push('Data notes: monthly averages from World Bank before Aug 2000, daily COMEX futures closes after; live spot from gold-api.com.');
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
async function ask(q) {
  if (!q.trim()) return;
  addMsg('me', esc(q));
  state.chat.push({ role: 'user', content: q });
  const pending = addMsg('bot', 'Thinking…', 'typing');
  const cfg = aiCfg();
  const sys = 'You are a friendly, concise assistant inside a personal gold & silver price app. Answer in plain language for a non-expert, in a few short sentences or bullets. Use the live data below for any numbers and say when something is outside it. You cannot browse the web, so for questions about why prices moved today, give general well-known drivers and say you lack today\'s news. Do not give personalized financial advice; you may explain general considerations. Never invent prices.\n\nLIVE APP DATA:\n' + contextText();
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 60000);
  try {
    const r = await fetch(cfg.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
      body: JSON.stringify({ model: cfg.model, messages: [{ role: 'system', content: sys }, ...state.chat.slice(-8)], private: true, referrer: 'gold-tracker-pwa' }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const a = j.choices?.[0]?.message?.content || j.content || j.reply;
    if (!a) throw new Error('empty reply');
    state.chat.push({ role: 'assistant', content: a });
    pending.className = 'msg bot'; pending.innerHTML = md(a);
  } catch (e) {
    state.chat.pop();
    pending.className = 'msg bot err';
    pending.textContent = navigator.onLine ? 'The AI service didn’t answer (' + (e.name === 'AbortError' ? 'timed out' : e.message) + '). Please try again in a moment.' : 'You’re offline. The AI needs an internet connection.';
  } finally { clearTimeout(to); $('chat').scrollTop = 1e9; }
}

/* ---------- events ---------- */
function setView(v) {
  state.view = v;
  document.querySelectorAll('#viewSeg button').forEach(b => b.setAttribute('aria-selected', b.dataset.view === v));
  $('viewBuy').hidden = v !== 'buy'; $('viewPrices').hidden = v !== 'prices';
  document.body.classList.toggle('buy-view', v === 'buy');
  if (v === 'prices') drawChart(); else window.Buy?.focus();
}
function bind() {
  $('viewSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); });
  $('metalSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; state.metal = b.dataset.metal; localStorage.setItem('metal', state.metal); render(); });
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
  fetchLive
};
async function init() {
  bind(); fillPurity();
  window.Buy?.init(); setView('buy');
  await loadData();
  render();
  fetchLive();
  $('appVersion').textContent = `v${APP_VERSION} · built ${fmtTime(BUILD_DATE)}`;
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
