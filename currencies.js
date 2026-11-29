(() => {
'use strict';
const PINNED = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'NZD', 'JPY', 'CHF', 'INR', 'MXN', 'CNY', 'HKD', 'SGD', 'ZAR', 'BRL', 'KRW', 'SEK', 'NOK', 'DKK', 'PLN', 'AED', 'SAR', 'THB', 'PHP', 'TWD'];
const names = typeof Intl !== 'undefined' && Intl.DisplayNames
  ? new Intl.DisplayNames(['en'], { type: 'currency' }) : null;
const metaCache = {};
function isCcy(code) {
  return /^[A-Z]{3}$/.test(code);
}
function meta(code) {
  code = String(code || '').toUpperCase();
  if (metaCache[code]) return metaCache[code];
  let name = code, symbol = code, ok = false;
  try {
    const p = new Intl.NumberFormat('en-US', { style: 'currency', currency: code, currencyDisplay: 'symbol' }).formatToParts(0);
    symbol = (p.find(x => x.type === 'currency') || {}).value || code;
    ok = true;
  } catch {}
  try { if (names) name = names.of(code) || code; } catch {}
  return metaCache[code] = { code, name, symbol, ok };
}
function listFromRates(rates) {
  const codes = new Set(PINNED);
  Object.keys(rates || {}).forEach(k => { const c = k.toUpperCase(); if (isCcy(c) && meta(c).ok) codes.add(c); });
  const ratesReady = !!(rates && Object.keys(rates).length > 2);
  const pinned = PINNED.filter(c => codes.has(c) && (c === 'USD' || c === 'CAD' || !ratesReady || (rates[c] > 0 || rates[c.toLowerCase()] > 0)));
  const rest = [...codes].filter(c => !PINNED.includes(c)).sort((a, b) => meta(a).name.localeCompare(meta(b).name) || a.localeCompare(b));
  return [...pinned, ...rest].map(meta);
}
function search(items, q) {
  q = String(q || '').trim().toLowerCase();
  if (!q) return items;
  return items.filter(it => it.code.toLowerCase().includes(q) || it.name.toLowerCase().includes(q) || String(it.symbol).toLowerCase().includes(q));
}
window.GTFX = { PINNED, meta, isCcy, listFromRates, search };
})();
