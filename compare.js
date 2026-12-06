(() => {
'use strict';
const G = 31.1034768, DWT = 1.55517384;
const KARATS = {
  gold: { '8k': 8 / 24, '9k': 9 / 24, '10k': 10 / 24, '12k': 12 / 24, '14k': 0.585, '15k': 15 / 24, '16k': 16 / 24, '18k': 18 / 24, '20k': 20 / 24, '21k': 21 / 24, '22k': 22 / 24, '23k': 23 / 24, '24k': 0.999 },
  silver: { '.999': 0.999, '.958': 0.958, '.925': 0.925, '.900': 0.9, '.800': 0.8 }
};
const purityOf = (m, k) => (KARATS[m] || {})[k] || 0;
const roundSpot = v => (v > 0 ? Math.round(v * 100) / 100 : 0);
const roundCents = v => Math.round(v * 100) / 100;

function storedInput() {
  try { return JSON.parse(localStorage.getItem('buy.input') || 'null'); } catch { return null; }
}
function readInput(search) {
  const q = new URLSearchParams(search != null ? search : location.search);
  const saved = storedInput();
  const memMetal = localStorage.getItem('metal') === 'silver' ? 'silver' : 'gold';
  const qMetal = q.get('metal') === 'silver' ? 'silver' : (q.get('metal') === 'gold' ? 'gold' : '');
  const qW = parseFloat(q.get('w'));
  if (qW > 0 && qMetal) {
    const unit = ['g', 'dwt', 'oz'].includes(q.get('unit')) ? q.get('unit') : 'g';
    const karat = q.get('k') || '';
    const purity = purityOf(qMetal, karat);
    if (purity > 0) return { metal: qMetal, weight: qW, unit, karat, purity, form: 'jewelry', fallback: false };
  }
  if (saved && saved.weight > 0) {
    const metal = saved.metal === 'silver' ? 'silver' : 'gold';
    const unit = ['g', 'dwt', 'oz'].includes(saved.unit) ? saved.unit : 'g';
    const purity = purityOf(metal, saved.karat);
    if (purity > 0) return { metal, weight: +saved.weight, unit, karat: saved.karat, purity, form: 'jewelry', fallback: false };
  }
  const metal = qMetal || (saved && saved.metal === 'silver' ? 'silver' : memMetal);
  return { metal, weight: 1, unit: 'oz', karat: null, purity: 1, form: 'bullion', fallback: true };
}
function basisText(input) {
  const name = input.metal === 'silver' ? 'silver' : 'gold';
  if (input.fallback) return '1 troy oz pure ' + name;
  const unit = input.unit === 'oz' ? 'ozt' : input.unit;
  return input.weight + ' ' + unit + ' ' + input.karat + ' ' + name;
}
function meltOf(input, spotPrice) {
  const sp = roundSpot(spotPrice);
  const grams = input.unit === 'g' ? input.weight : input.unit === 'dwt' ? input.weight * DWT : input.weight * G;
  const pureG = grams * input.purity;
  const pureOz = pureG / G;
  const melt = roundCents(pureOz * sp);
  return { grams, pureG, pureOz, melt, spot: sp };
}
function feeInCurrency(feeUsd, perUsd) {
  if (!(feeUsd > 0)) return 0;
  if (!(perUsd > 0)) return null;
  return roundCents(feeUsd * perUsd);
}
/* perUsd: display-currency units for 1 USD. Spot is already in that currency. */
function estimate(formula, input, melted, perUsd) {
  const quote = text => ({ kind: 'quote', text, amount: null });
  if (!formula || formula.type === 'quote') return quote('Quote on receipt');
  if (!melted || !(melted.melt > 0)) return { kind: 'wait', text: '—', amount: null };
  const melt = melted.melt;
  if (formula.type === 'up_to_pct') {
    if (input.metal !== 'gold') return quote('Quote on receipt');
    const pct = input.form === 'bullion' ? formula.bullionPct : formula.jewelryPct;
    if (!(pct > 0)) return quote('Quote on receipt');
    const amount = roundCents(melt * pct / 100);
    return { kind: 'up_to', amount, pct, text: 'Up to' };
  }
  if (formula.type === 'pct') {
    const pct = input.metal === 'silver' ? formula.silverPct : formula.goldPct;
    if (!(pct > 0)) return quote('Quote on receipt');
    return { kind: 'amount', amount: roundCents(melt * pct / 100), pct, text: '' };
  }
  if (formula.type === 'pct_minus_fee') {
    const pct = input.metal === 'silver' ? formula.silverPct : formula.goldPct;
    if (!(pct > 0)) return quote('Quote on receipt');
    if (formula.minPureOz != null && melted.pureOz < formula.minPureOz - 1e-9)
      return quote('Custom quote (' + formula.minPureOz + ' oz min)');
    const fee = feeInCurrency(formula.feeUsd, perUsd == null ? 1 : perUsd);
    if (fee == null) return quote('Quote on receipt');
    const gross = roundCents(melt * pct / 100);
    const amount = Math.max(0, roundCents(gross - fee));
    const ofMelt = melt ? Math.round(amount / melt * 1000) / 10 : 0;
    return { kind: 'amount', amount, pct: ofMelt, text: '' };
  }
  return quote('Quote on receipt');
}
function rank(buyers, input, spotPrice, perUsd) {
  const melted = meltOf(input, spotPrice);
  return (buyers || []).map((buyer, index) => ({
    buyer, index, melted, est: estimate(buyer.payout, input, melted, perUsd)
  })).sort((a, b) => {
    const aq = a.est.kind === 'quote' || a.est.amount == null;
    const bq = b.est.kind === 'quote' || b.est.amount == null;
    if (aq !== bq) return aq ? 1 : -1;
    if (aq) return a.index - b.index;
    if (b.est.amount !== a.est.amount) return b.est.amount - a.est.amount;
    return a.index - b.index;
  });
}
function pctOfMelt(est) {
  if (est.kind === 'quote' || est.pct == null) return '';
  const n = Math.round(est.pct * 10) / 10;
  const s = (n % 1 === 0 ? String(n) : n.toFixed(1)) + '% of melt';
  return est.kind === 'up_to' ? 'up to ' + s : s;
}
window.Compare = { G, DWT, KARATS, purityOf, roundSpot, readInput, basisText, meltOf, estimate, rank, pctOfMelt };
})();
