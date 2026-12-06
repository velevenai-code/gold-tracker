(() => {
'use strict';
const UTM = { utm_source: 'goldtracker', utm_medium: 'referral', utm_campaign: 'sell_gold' };
const LIVE_MS = 45000;
let data = null;
let quote = null;
let offline = false;
let timer = 0;
let clock = 0;

function disclosureText(src) {
  const d = src && src.disclosure;
  const base = !d ? '' : typeof d === 'string' ? d : (d.text || '');
  const linked = (src.buyers || []).some(b => b.affiliate && b.affiliate.link);
  if (linked && d && typeof d === 'object' && d.commission) return base + ' ' + d.commission;
  return base;
}
function outboundHref(buyer) {
  const raw = (buyer.affiliate && buyer.affiliate.link) || buyer.url;
  const u = new URL(raw);
  Object.entries(UTM).forEach(([k, v]) => u.searchParams.set(k, v));
  return u.toString();
}
function outboundRel(buyer) {
  return buyer.affiliate && buyer.affiliate.link ? 'sponsored noopener' : 'noopener';
}
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function currency() {
  const c = String(localStorage.getItem('currency') || 'USD').toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : 'USD';
}
function money(v, cur) {
  if (v == null || isNaN(v)) return '—';
  cur = (cur || currency()).toUpperCase();
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, currencyDisplay: 'symbol', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v)); }
  catch { return cur + ' ' + Number(v).toFixed(2); }
}
function perUsd() {
  const cur = currency();
  if (cur === 'USD') return 1;
  try {
    const live = JSON.parse(localStorage.getItem('live') || 'null');
    if (cur === 'CAD' && live?.fx?.cadPerUsd > 0) return live.fx.cadPerUsd;
    const fx = JSON.parse(localStorage.getItem('fxRates') || 'null');
    const r = fx?.rates?.[cur];
    if (r > 0) return r;
  } catch {}
  return cur === 'USD' ? 1 : null;
}
function fmtAgo(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  const s = Math.max(0, Math.round((Date.now() - d) / 1000));
  if (s < 60) return 'Updated ' + s + 's ago';
  const m = Math.floor(s / 60);
  if (m < 60) return 'Updated ' + m + 'm ago';
  return 'Updated ' + Math.floor(m / 60) + 'h ago';
}
function fmtClock(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
}
function freshness(iso) {
  if (!iso) return '';
  const clockText = fmtClock(iso);
  if (offline) return 'Offline · showing last saved price · as of ' + clockText;
  return fmtAgo(iso) + ' · as of ' + clockText;
}
async function fetchJson(url) {
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  } finally { clearTimeout(to); }
}
function readCached() {
  try {
    const live = JSON.parse(localStorage.getItem('live') || 'null');
    const cur = currency();
    const m = metalKey();
    const blk = live?.[m];
    if (!blk) return null;
    if (cur === 'CAD' && blk.cad?.price > 0) return { price: blk.cad.price, at: blk.cad.updatedAt, cur: 'CAD' };
    if (blk.usd?.price > 0) {
      const rate = cur === 'USD' ? 1 : perUsd();
      if (cur === 'USD' || !(rate > 0)) return { price: blk.usd.price, at: blk.usd.updatedAt, cur: 'USD' };
      return { price: blk.usd.price * rate, at: blk.usd.updatedAt, cur };
    }
    if (blk.price > 0) return { price: blk.price, at: blk.updatedAt, cur: 'USD' };
  } catch {}
  return null;
}
function metalKey() {
  return Compare.readInput().metal === 'silver' ? 'silver' : 'gold';
}
function saveLive(goldUsd, silverUsd, goldCad, silverCad, cadPerUsd, at, source) {
  const pack = (usd, cad) => ({
    usd: { price: usd, updatedAt: at },
    cad: cad > 0 ? { price: cad, updatedAt: at } : (cadPerUsd > 0 ? { price: usd * cadPerUsd, updatedAt: at } : null)
  });
  const live = {
    gold: pack(goldUsd, goldCad),
    silver: pack(silverUsd, silverCad),
    fx: cadPerUsd > 0 ? { cadPerUsd, updatedAt: at, source } : null,
    fetchedAt: at,
    source
  };
  try { localStorage.setItem('live', JSON.stringify(live)); } catch {}
}
async function pullSpot() {
  const at = new Date().toISOString();
  try {
    const [gUsd, sUsd, gCad, sCad, fx] = await Promise.all([
      fetchJson('https://api.coinbase.com/v2/prices/XAU-USD/spot'),
      fetchJson('https://api.coinbase.com/v2/prices/XAG-USD/spot'),
      fetchJson('https://api.coinbase.com/v2/prices/XAU-CAD/spot').catch(() => null),
      fetchJson('https://api.coinbase.com/v2/prices/XAG-CAD/spot').catch(() => null),
      fetchJson('https://api.coinbase.com/v2/prices/USD-CAD/spot').catch(() => null)
    ]);
    const gu = parseFloat(gUsd?.data?.amount), su = parseFloat(sUsd?.data?.amount);
    if (!(gu > 0 && su > 0)) throw new Error('coinbase');
    const gc = parseFloat(gCad?.data?.amount), sc = parseFloat(sCad?.data?.amount);
    let cad = parseFloat(fx?.data?.amount);
    if (!(cad > 0) && gc > 0 && gu > 0) cad = gc / gu;
    saveLive(gu, su, gc, sc, cad, at, 'coinbase');
    offline = false;
    return;
  } catch {}
  try {
    const [g, s] = await Promise.all([
      fetchJson('https://api.gold-api.com/price/XAU'),
      fetchJson('https://api.gold-api.com/price/XAG')
    ]);
    if (!(g?.price > 0 && s?.price > 0)) throw new Error('gold-api');
    saveLive(g.price, s.price, 0, 0, 0, g.updatedAt || at, 'gold-api');
    offline = false;
    return;
  } catch {}
  offline = true;
}
function currentSpot() {
  const hit = readCached();
  if (!hit) return null;
  return { price: Compare.roundSpot(hit.price), at: hit.at, cur: hit.cur || currency() };
}
function amountText(est, cur) {
  if (est.kind === 'quote') return est.text;
  if (est.amount == null) return '—';
  const n = money(est.amount, cur);
  return est.kind === 'up_to' ? 'Up to ' + n : n;
}
function card(buyer) {
  const article = el('article', 'card buyer-card');
  article.id = 'buyer-' + buyer.id;
  article.dataset.id = buyer.id;
  const est = el('p', 'buyer-est');
  est.append(el('span', 'buyer-est-v', '—'), el('span', 'buyer-est-pct', ''));
  article.append(
    el('h3', null, buyer.name),
    est,
    el('p', 'buyer-est-note', 'Estimate from published terms, not an offer.'),
    el('p', 'buyer-why', buyer.why),
    el('p', 'buyer-terms', buyer.terms)
  );
  const meta = [buyer.bbb, buyer.yearsInBusiness != null ? buyer.yearsInBusiness + ' years in business' : ''].filter(Boolean).join(' · ');
  if (meta) article.append(el('p', 'buyer-meta', meta));
  const a = el('a', 'buyer-go');
  a.href = outboundHref(buyer);
  a.target = '_blank';
  a.rel = outboundRel(buyer);
  a.append(document.createTextNode(buyer.cta || 'Mail-in page'));
  a.append(el('span', 'sr-only', ' from ' + buyer.name + ', opens in a new tab'));
  article.append(a);
  if (buyer.sources && buyer.sources.length) {
    const det = el('details', 'buyer-sources');
    det.append(el('summary', null, 'Sources'));
    buyer.sources.forEach(url => {
      const link = el('a', null, url);
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener';
      det.append(link);
    });
    article.append(det);
  }
  return article;
}
function paint() {
  if (!data) return;
  const input = Compare.readInput();
  const spot = currentSpot();
  const cur = spot?.cur || currency();
  const rate = cur === 'USD' ? 1 : perUsd();
  document.getElementById('cmpBasis').textContent = '· ' + Compare.basisText(input);
  const meltEl = document.getElementById('cmpMelt');
  const freshEl = document.getElementById('cmpFresh');
  const dot = document.getElementById('cmpDot');
  if (!spot) {
    meltEl.textContent = '—';
    freshEl.textContent = offline ? 'Waiting for a live price' : '';
  } else {
    const melted = Compare.meltOf(input, spot.price);
    meltEl.textContent = money(melted.melt, cur);
    freshEl.textContent = freshness(spot.at);
  }
  if (dot) {
    const live = !!(spot && spot.at && !offline);
    dot.classList.toggle('on', live);
    dot.classList.toggle('off', !live);
  }
  const list = document.getElementById('buyerList');
  const ranked = Compare.rank(data.buyers, input, spot ? spot.price : 0, rate);
  ranked.forEach(row => {
    let node = list.querySelector('[data-id="' + row.buyer.id + '"]');
    if (!node) node = card(row.buyer);
    const value = node.querySelector('.buyer-est-v');
    const pct = node.querySelector('.buyer-est-pct');
    value.textContent = amountText(row.est, cur);
    value.classList.toggle('quote', row.est.kind === 'quote');
    pct.textContent = Compare.pctOfMelt(row.est);
    list.append(node);
  });
}
function render(src) {
  data = src;
  document.getElementById('sellDisclosure').textContent = disclosureText(src);
  const list = document.getElementById('buyerList');
  const status = document.getElementById('buyerStatus');
  if (status) status.remove();
  list.textContent = '';
  if (!(src.buyers || []).length) {
    list.append(el('p', 'sell-status', 'No buyers are listed right now.'));
    return;
  }
  paint();
  const local = src.sellLocal;
  if (local && local.url) {
    const box = document.getElementById('sellLocal');
    document.getElementById('localNote').textContent = local.note || '';
    const link = document.getElementById('localLink');
    link.href = local.url;
    box.hidden = false;
  }
}
function fail() {
  const status = document.getElementById('buyerStatus');
  if (!status) return;
  status.textContent = 'The buyer list didn’t load. ';
  const btn = el('button', 'ghost', 'Try again');
  btn.type = 'button';
  btn.addEventListener('click', load);
  status.append(btn);
}
async function load() {
  const status = document.getElementById('buyerStatus');
  if (status) status.textContent = 'Loading buyers…';
  try {
    const res = await fetch('data/buyers.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(String(res.status));
    render(await res.json());
  } catch { fail(); }
}
function schedule() {
  clearTimeout(timer);
  if (document.visibilityState !== 'visible') return;
  timer = setTimeout(async () => { await pullSpot(); paint(); schedule(); }, LIVE_MS);
}
async function bootPrices() {
  const cached = readCached();
  if (cached) paint();
  await pullSpot();
  paint();
  schedule();
  clearInterval(clock);
  clock = setInterval(() => {
    const spot = currentSpot();
    const el = document.getElementById('cmpFresh');
    if (el && spot) el.textContent = freshness(spot.at);
  }, 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { pullSpot().then(paint); schedule(); }
    else clearTimeout(timer);
  });
  window.addEventListener('storage', e => { if (e.key === 'buy.input' || e.key === 'currency' || e.key === 'live') paint(); });
}
window.SellGold = { disclosureText, outboundHref, outboundRel, amountText };
load();
bootPrices();
})();
