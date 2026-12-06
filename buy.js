(() => {
'use strict';
const G = 31.1034768, DWT = 1.55517384; // grams per troy oz / per pennyweight
const KARATS = {
  /* 14k stays 0.585 and 24k stays .999 so existing tickets keep the same math. New karats are k/24. */
  gold: [['8k', 8 / 24], ['9k', 9 / 24], ['10k', 10 / 24], ['14k', 0.585], ['18k', 18 / 24], ['22k', 22 / 24], ['24k', 0.999], ['12k', 12 / 24], ['15k', 15 / 24], ['16k', 16 / 24], ['20k', 20 / 24], ['21k', 21 / 24], ['23k', 23 / 24]],
  silver: [['.999', 0.999], ['.958', 0.958], ['.925', 0.925], ['.900', 0.9], ['.800', 0.8]]
};
const PRESETS = [60, 65, 70, 75, 80, 85, 90], PMIN = 40, PMAX = 100;
const UNIT_LABEL = { g: 'g', dwt: 'dwt', oz: 'ozt' };
const $ = id => document.getElementById(id);
const ls = (k, d) => { try { const v = localStorage.getItem('buy.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const save = (k, v) => localStorage.setItem('buy.' + k, JSON.stringify(v));
const st = {
  unit: ls('unit', 'g'), pay: ls('pay', 75), karat: ls('karat', { gold: '14k', silver: '.925' }),
  ticket: ls('ticket', []), mathOpen: ls('mathOpen', true), quoteProfit: ls('quoteProfit', false),
  added: ls('added', 0), open: new Set(ls('openItems', []))
};
const cur = () => window.GT?.currency?.() || 'USD';
const itemCur = i => i.currency || 'USD';
function money(v, c) {
  if (window.GT?.money) return window.GT.money(v, 2, c || cur());
  if (v == null || isNaN(v)) return '—';
  c = (c || cur() || 'USD').toUpperCase();
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: c, currencyDisplay: 'symbol', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v)); }
  catch { return c + ' ' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
}
function toDisp(v, from) {
  return window.GT?.convert?.(v, from || 'USD', cur()) ?? v;
}
const usd = v => money(v); // current display currency (preview math only)
const num = (n, d) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: Math.min(d, 2) });
const pctTxt = v => (Math.round(v * 10) / 10).toString().replace(/\.0$/, '') + '%';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const metal = () => window.GT?.metal() || 'gold';
const spot = m => { const v = window.GT?.spotOf(m || metal())?.price; return v ? Math.round(v * 100) / 100 : v; };
const purityOf = (m, k) => (KARATS[m].find(x => x[0] === k) || [])[1];
const purityTxt = (m, p) => m === 'gold' ? (p * 100).toFixed(1).replace(/\.0$/, '') + '%' : 'fine';
const parseNum = s => { const v = parseFloat(String(s || '').replace(',', '.')); return v > 0 ? v : 0; };
const weightVal = () => parseNum($('weight').value);
const fmtWhen = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); };

/* Display conversions only. Stored i.w / i.unit never change unless the user edits the weight. */
function toGrams(w, unit) { return unit === 'g' ? +w : unit === 'dwt' ? +w * DWT : +w * G; }
function fromGrams(g, unit) { return unit === 'g' ? g : unit === 'dwt' ? g / DWT : g / G; }
function dispW(i, unit) { unit = unit || st.unit; return i.unit === unit ? +i.w : fromGrams(toGrams(i.w, i.unit), unit); }
function rawW(w, unit, exact) {
  if (exact) return String(w);
  const d = unit === 'oz' ? 4 : unit === 'dwt' ? 2 : 3;
  return Number(w).toLocaleString('en-US', { maximumFractionDigits: d, useGrouping: false });
}
function fmtDisp(i, unit) { unit = unit || st.unit; return rawW(dispW(i, unit), unit, i.unit === unit); }
function labelW(i, unit) { unit = unit || st.unit; return fmtDisp(i, unit) + ' ' + UNIT_LABEL[unit]; }

/* Melt is rounded to cents first so melt − payout = profit exactly as displayed. */
function calc(w, unit, m, k, pay, sp) {
  const grams = unit === 'g' ? w : unit === 'dwt' ? w * DWT : w * G;
  const p = purityOf(m, k) || 0, pureG = grams * p, pureOz = pureG / G;
  const melt = Math.round(pureOz * sp * 100) / 100;
  const payout = Math.round(melt * pay) / 100;
  const profit = Math.round((melt - payout) * 100) / 100;
  return { grams, p, pureG, pureOz, melt, payout, profit, margin: melt ? profit / melt * 100 : 0, roi: payout ? profit / payout * 100 : 0 };
}
function mathHtml(w, unit, m, k, pay, sp, c, ccy) {
  const $ = v => money(v, ccy);
  const conv = unit === 'g' ? '' : `${num(w, 3)} ${UNIT_LABEL[unit]} × ${unit === 'dwt' ? '1.5552' : '31.1035'} = <b>${num(c.grams, 3)} g</b><br>`;
  return conv +
    `${num(c.grams, 3)} g × ${num(c.p, 4)} (${k}) = <b>${num(c.pureG, 3)} g pure</b><br>` +
    `${num(c.pureG, 3)} g ÷ 31.1035 = <b>${num(c.pureOz, 4)} ozt pure</b><br>` +
    `${num(c.pureOz, 4)} ozt × ${$(sp)} spot = <b>${$(c.melt)} melt</b><br>` +
    `${$(c.melt)} × ${pay}% = <b>${$(c.payout)} payout</b><br>` +
    `${$(c.melt)} − ${$(c.payout)} = <b>${$(c.profit)} est. profit</b><br>` +
    `<span class="muted">= ${pctTxt(c.margin)} of melt (100 − ${pay}) · ${$(c.profit)} ÷ ${$(c.payout)} = ${pctTxt(c.roi)} return on payout · before refining/dealer fees</span>`;
}

/* fast taps: act on touchend, never take focus from the weight field (keeps the keypad up) */
function fastTap(el, fn) {
  let sx = 0, sy = 0, moved = false, lastTouch = 0;
  el.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; moved = false; }, { passive: true });
  el.addEventListener('touchmove', e => { const t = e.touches[0]; if (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10) moved = true; }, { passive: true });
  el.addEventListener('touchend', e => { if (moved) return; e.preventDefault(); lastTouch = Date.now(); fn(e); }, { passive: false });
  el.addEventListener('mousedown', e => e.preventDefault());
  el.addEventListener('click', e => { if (Date.now() - lastTouch > 800) fn(e); });
}

/* Custom slider: touch/mouse handlers call preventDefault, so it never takes focus and the keypad stays open. */
function slider(el, get, set) {
  const thumb = el.querySelector('.ps-thumb'), fill = el.querySelector('.ps-fill'), val = el.querySelector('.ps-thumb span'), track = el.querySelector('.ps-track');
  const paint = () => {
    const v = get(), f = (Math.min(PMAX, Math.max(PMIN, v)) - PMIN) / (PMAX - PMIN);
    thumb.style.left = f * 100 + '%'; fill.style.width = f * 100 + '%'; val.textContent = Math.round(v) + '%';
    el.setAttribute('aria-valuenow', Math.round(v));
  };
  const fromX = x => { const r = track.getBoundingClientRect(); const f = Math.min(1, Math.max(0, (x - r.left) / r.width)); set(Math.round(PMIN + f * (PMAX - PMIN))); paint(); };
  el.addEventListener('touchstart', e => { e.preventDefault(); el.classList.add('drag'); fromX(e.touches[0].clientX); }, { passive: false });
  el.addEventListener('touchmove', e => { e.preventDefault(); fromX(e.touches[0].clientX); }, { passive: false });
  el.addEventListener('touchend', e => { e.preventDefault(); el.classList.remove('drag'); }, { passive: false });
  el.addEventListener('mousedown', e => {
    e.preventDefault(); el.classList.add('drag'); fromX(e.clientX);
    const mv = ev => fromX(ev.clientX), up = () => { el.classList.remove('drag'); removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  });
  paint();
  return paint;
}
const sliderHtml = id => `<div class="payslider" ${id ? `id="${id}"` : ''} role="slider" aria-label="Pay percent" aria-valuemin="${PMIN}" aria-valuemax="${PMAX}"><div class="ps-track"><div class="ps-fill"></div><div class="ps-thumb"><span></span></div></div></div>`;
const karatBtns = (m, sel) => KARATS[m].map(([k, p]) => `<button type="button" data-k="${k}" class="${sel === k ? 'on' : ''}">${k}<small>${purityTxt(m, p)}</small></button>`).join('');

/* ---------- quick add ---------- */
let paintMainSlider = () => {};
function renderKarats() {
  const m = metal(), box = $('karats');
  box.className = 'karats' + (m === 'silver' ? ' silver' : '');
  box.innerHTML = karatBtns(m, st.karat[m]);
  box.querySelectorAll('button').forEach(b => fastTap(b, () => karatTap(b.dataset.k, b)));
  $('karatHint').textContent = 'Tap a ' + (m === 'gold' ? 'karat' : 'purity') + ' to preview · tap it again to add';
  $('karatHint').hidden = st.added >= 3;
}
function karatTap(k, btn) {
  const m = metal();
  if (st.karat[m] === k && weightVal() > 0) { flash(btn); addItem(); return; }
  st.karat[m] = k; save('karat', st.karat);
  $('karats').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
  update(); focusWeight();
}
function renderHead() {
  $('unitSeg').querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', b.dataset.unit === st.unit));
  $('weightUnit').textContent = UNIT_LABEL[st.unit];
  const preset = PRESETS.includes(+st.pay);
  $('payChips').querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.pay === +st.pay));
  $('payCustom').closest('.paycustom').classList.toggle('on', !preset);
  if (document.activeElement !== $('payCustom')) $('payCustom').value = preset ? '' : st.pay;
  paintMainSlider();
}
/* Same cents rounding as the ticket. A typed weight uses that karat; otherwise 1 troy oz at spot. */
function meltSnapshot() {
  const m = metal();
  const sp = spot(m);
  const raw = window.GT?.spotOf?.(m)?.price;
  const k = st.karat?.[m];
  const p = (k && purityOf(m, k)) || 0;
  const w = weightVal();
  if (!(sp > 0) && !(raw > 0)) return null;
  if (w > 0 && p > 0 && k && sp > 0) {
    const c = calc(w, st.unit, m, k, st.pay, sp);
    const d = st.unit === 'oz' ? 4 : 3;
    const wTxt = Number(w).toLocaleString('en-US', { maximumFractionDigits: d });
    const pctFine = (p * 100).toFixed(1).replace(/\.0$/, '');
    const basis = wTxt + ' ' + UNIT_LABEL[st.unit] + ' ' + k;
    return { value: c.melt, basis, title: 'Melt at spot for ' + basis + ' (' + pctFine + '% fine).' };
  }
  return { value: raw > 0 ? raw : sp, basis: '1 troy oz spot', title: 'Melt at the live spot for 1 troy ounce.' };
}
let cmpData = null;
function feePerUsd() {
  const c = cur();
  if (c === 'USD') return 1;
  try {
    const live = JSON.parse(localStorage.getItem('live') || 'null');
    if (c === 'CAD' && live?.fx?.cadPerUsd > 0) return live.fx.cadPerUsd;
    const fx = JSON.parse(localStorage.getItem('fxRates') || 'null');
    const r = fx?.rates?.[c];
    if (r > 0) return r;
  } catch {}
  return null;
}
function rememberInput() {
  const w = weightVal();
  save('input', { metal: metal(), unit: st.unit, karat: st.karat[metal()], weight: w > 0 ? w : null });
}
function sellHref() {
  const w = weightVal();
  if (!(w > 0)) return 'buyers.html';
  const q = new URLSearchParams({ metal: metal(), w: String(w), unit: st.unit, k: st.karat[metal()] });
  return 'buyers.html?' + q.toString();
}
function paintCompare() {
  const box = $('sellCompare');
  if (!box) return;
  const w = weightVal(), sp = spot(metal());
  if (!(w > 0 && sp && cmpData && window.Compare)) { box.hidden = true; return; }
  const input = { metal: metal(), weight: w, unit: st.unit, karat: st.karat[metal()], purity: Compare.purityOf(metal(), st.karat[metal()]), form: 'jewelry', fallback: false };
  if (!(input.purity > 0)) { box.hidden = true; return; }
  const melted = Compare.meltOf(input, sp);
  const ranked = Compare.rank(cmpData.buyers, input, sp, feePerUsd());
  $('sellBasis').textContent = 'Melt ' + Compare.basisText(input);
  $('sellMelt').textContent = usd(melted.melt);
  const dot = $('sellDot');
  if (dot) {
    const live = !window.GT?.offline?.();
    dot.classList.toggle('on', live);
    dot.classList.toggle('off', !live);
  }
  const ul = $('sellRows');
  ul.textContent = '';
  const quotes = [];
  const special = [];
  ranked.forEach(row => {
    if (row.est.kind === 'quote') {
      if (row.est.text === 'Quote on receipt') quotes.push(row.buyer.name);
      else special.push(row.buyer.name + ': ' + row.est.text);
      return;
    }
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = sellHref() + '#buyer-' + row.buyer.id;
    const name = document.createElement('span');
    name.textContent = row.buyer.name;
    const val = document.createElement('span');
    const pct = Compare.pctOfMelt(row.est).replace(/^up to /, '').replace(' of melt', '');
    const dollars = row.est.kind === 'up_to' ? 'Up to ' + usd(row.est.amount) : usd(row.est.amount);
    val.textContent = pct ? dollars + ' · ' + pct : dollars;
    a.append(name, val);
    li.append(a);
    ul.append(li);
  });
  special.forEach(text => {
    const li = document.createElement('li');
    li.textContent = text;
    ul.append(li);
  });
  if (quotes.length) {
    const li = document.createElement('li');
    li.textContent = 'Quote on receipt · ' + quotes.join(', ');
    ul.append(li);
  }
  box.hidden = false;
}
function paintSell() {
  const el = $('whereToSell');
  if (!el) return;
  rememberInput();
  el.href = sellHref();
  const show = (weightVal() > 0 && !!spot(metal())) || st.ticket.length > 0;
  if (show !== !el.hidden) {
    el.hidden = !show;
    if (show) {
      el.classList.remove('reveal');
      void el.offsetWidth;
      el.classList.add('reveal');
    }
  }
  paintCompare();
}
function update() {
  window.GT?.paintMelt?.();
  const m = metal(), sp = spot(m), w = weightVal(), k = st.karat[m];
  const fresh = window.GT?.freshness?.() || '';
  $('buySpot').innerHTML = sp ? `${m === 'gold' ? 'Gold' : 'Silver'} ${usd(sp)}/ozt <sup class="cite" data-cite="4">4</sup><br>${usd(sp / G)}/g · ${usd(sp / G * DWT)}/dwt${window.GT?.offline() ? ' · offline' : ''}${fresh ? `<span class="fresh">${fresh}</span>` : ''}` : 'Loading spot…';
  $('addItem').disabled = !(w > 0 && sp);
  if (!sp) { $('payout').textContent = '—'; $('profitLine').textContent = ''; $('payoutSub').textContent = 'Waiting for the spot price'; paintSell(); return; }
  if (!(w > 0)) {
    $('payout').textContent = usd(0);
    $('profitLine').innerHTML = `Est. profit <span class="muted">${pctTxt(100 - st.pay)} of melt at ${st.pay}%</span>`;
    $('payoutSub').textContent = `${k} at ${st.pay}% · type a weight`;
    $('mathBody').innerHTML = `Enter a weight to see the math. Spot ${usd(sp)} per troy oz.`;
    paintSell();
    return;
  }
  const c = calc(w, st.unit, m, k, st.pay, sp);
  $('payout').textContent = usd(c.payout);
  $('profitLine').innerHTML = `Est. profit ${usd(c.profit)} <span class="muted">· ${pctTxt(c.margin)} of melt · ${pctTxt(c.roi)} return</span>`;
  $('payoutSub').textContent = `${w} ${UNIT_LABEL[st.unit]} ${k} at ${st.pay}% · melt ${usd(c.melt)} · before refining/dealer fees`;
  $('mathBody').innerHTML = mathHtml(w, st.unit, m, k, st.pay, sp, c);
  paintSell();
}
function addItem() {
  const m = metal(), sp = spot(m), w = weightVal(), k = st.karat[m];
  if (!(w > 0 && sp)) { focusWeight(); return; }
  const item = { id: Date.now(), metal: m, w, unit: st.unit, karat: k, pay: st.pay, spot: sp, currency: cur(), spotAt: window.GT?.spotOf(m)?.updatedAt || new Date().toISOString(), at: new Date().toISOString(), note: '' };
  st.ticket.push(compute(item)); saveTicket();
  window.GTAnalytics?.track?.('ticket_item_added', { metal: m, currency: item.currency });
  st.added++; save('added', st.added); if (st.added >= 3) $('karatHint').hidden = true;
  $('weight').value = '';
  flash($('addItem'));
  renderTicket(item.id); update(); focusWeight();
}
function setPay(v) { v = Math.round(+v * 10) / 10; if (!(v > 0 && v <= 150)) return; st.pay = v; save('pay', st.pay); renderHead(); update(); }

/* ---------- ticket ---------- */
function compute(i) { const c = calc(i.w, i.unit, i.metal, i.karat, i.pay, i.spot); Object.assign(i, { melt: c.melt, payout: c.payout, profit: c.profit, pureOz: c.pureOz }); i._c = c; return i; }
function saveTicket() { save('ticket', st.ticket.map(({ _c, ...r }) => r)); }
function saveOpen() { save('openItems', [...st.open]); }
const byId = id => st.ticket.find(i => i.id === id);
function totals() {
  const t = st.ticket;
  $('ticketCount').textContent = t.length ? `· ${t.length} item${t.length > 1 ? 's' : ''}` : '';
  const total = t.reduce((a, i) => a + toDisp(i.payout, itemCur(i)), 0);
  const melt = t.reduce((a, i) => a + toDisp(i.melt, itemCur(i)), 0);
  const profit = Math.round((melt - total) * 100) / 100;
  $('ticketTotal').textContent = money(total);
  $('ticketProfit').innerHTML = t.length ? `Est. profit ${money(profit)} · ${pctTxt(melt ? profit / melt * 100 : 0)} of melt · ${pctTxt(total ? profit / total * 100 : 0)} return` : '';
  const grams = t.reduce((a, i) => a + toGrams(i.w, i.unit), 0);
  const pureG = t.reduce((a, i) => a + (i._c ? i._c.pureG : 0), 0);
  const u = st.unit, ul = UNIT_LABEL[u];
  $('ticketMeta').innerHTML = t.length ? `${rawW(fromGrams(grams, u), u, false)} ${ul} total<br>${rawW(fromGrams(pureG, u), u, false)} ${ul} pure<br>Melt ${money(melt)}` : '';
  $('expandAll').hidden = !t.length;
  $('expandAll').textContent = t.length && t.every(i => st.open.has(i.id)) ? 'Collapse all' : 'Expand all';
}
function summaryHtml(i) {
  return `<div class="t">${labelW(i)} · ${i.karat}${i.metal === 'silver' ? ' silver' : ''}${i.note ? ` <span class="note">${esc(i.note)}</span>` : ''}</div>
    <div class="s">${i.pay}% of ${money(i.melt, itemCur(i))} melt · <span class="pf">profit ${money(i.profit, itemCur(i))}</span></div>`;
}
function detailsHtml(i) {
  const c = i._c;
  return `<dl class="kv">
    <dt>Metal</dt><dd>${i.metal === 'gold' ? 'Gold' : 'Silver'}</dd>
    <dt>Weight</dt><dd>${labelW(i)}${st.unit !== i.unit ? ` <span class="muted">(${i.w} ${UNIT_LABEL[i.unit]} as entered)</span>` : (i.unit === 'g' ? '' : ` = ${num(c.grams, 3)} g`)}</dd>
    <dt>Purity</dt><dd>${i.karat} · ${num(c.p * 100, 2)}% · ${num(c.pureG, 3)} g / ${num(c.pureOz, 4)} ozt pure</dd>
    <dt>Spot</dt><dd>${money(i.spot, itemCur(i))}/ozt · ${itemCur(i)}${String(i.spotAt || '').endsWith('|manual') ? ' · entered manually ' + fmtWhen(i.spotAt.split('|')[0]) : ' · locked ' + fmtWhen(i.spotAt || i.at)}</dd>
    <dt>Pay</dt><dd>${i.pay}%</dd>
    <dt>Melt</dt><dd>${money(i.melt, itemCur(i))}</dd>
    <dt>Payout</dt><dd><b>${money(i.payout, itemCur(i))}</b></dd>
    <dt>Est. profit</dt><dd class="pf"><b>${money(i.profit, itemCur(i))}</b> · ${pctTxt(c.margin)} of melt · ${pctTxt(c.roi)} return</dd>
  </dl>`;
}
function itemHtml(i, isNew) {
  const open = st.open.has(i.id), m = i.metal;
  return `<li class="titem${open ? ' open' : ''}${isNew ? ' new' : ''}" data-item="${i.id}">
    <div class="trow" data-act="toggle"><div class="tsum">${summaryHtml(i)}</div><div class="r"><div class="t tpay">${money(i.payout, itemCur(i))}</div></div><span class="chev">›</span></div>
    ${open ? `<div class="tpanel">
      <div class="tdetails">${detailsHtml(i)}</div>
      <div class="edit">
        <div class="erow"><label>Weight<input data-f="w" type="text" inputmode="decimal" value="${fmtDisp(i)}"></label>
          <div class="seg mini" data-f="unit">${['g', 'dwt', 'oz'].map(u => `<button type="button" data-v="${u}" aria-selected="${st.unit === u}">${UNIT_LABEL[u]}</button>`).join('')}</div></div>
        <div class="erow"><span class="elabel">Metal</span><div class="seg mini" data-f="metal">${['gold', 'silver'].map(x => `<button type="button" data-v="${x}" aria-selected="${m === x}">${x === 'gold' ? 'Gold' : 'Silver'}</button>`).join('')}</div></div>
        <div class="karats small${m === 'silver' ? ' silver' : ''}" data-f="karat">${karatBtns(m, i.karat)}</div>
        <div class="paychips small" data-f="pay"><span class="paylabel">Pay</span>${PRESETS.map(p => `<button type="button" data-v="${p}" class="${+i.pay === p ? 'on' : ''}">${p}</button>`).join('')}
          <label class="paycustom${PRESETS.includes(+i.pay) ? '' : ' on'}"><input data-f="paycustom" type="text" inputmode="decimal" placeholder="__" value="${PRESETS.includes(+i.pay) ? '' : i.pay}">%</label></div>
        ${sliderHtml()}
        <div class="erow"><label>Locked spot (${itemCur(i) === 'CAD' ? 'C$' : '$'}/ozt)<input data-f="spot" type="text" inputmode="decimal" value="${i.spot}"></label>
          <button type="button" class="ghost small" data-act="respot">Use current spot</button></div>
        <label class="full">Note<input data-f="note" type="text" maxlength="60" placeholder="e.g. chain, 14k stamp" value="${esc(i.note)}"></label>
        <details class="math"><summary>Show math</summary><div class="math-body tmath">${mathHtml(i.w, i.unit, m, i.karat, i.pay, i.spot, i._c, itemCur(i))}</div></details>
        <div class="actions"><button type="button" class="ghost small" data-act="dup">Duplicate</button><button type="button" class="ghost small danger" data-act="del">Remove</button><button type="button" class="ghost small" data-act="toggle">Done</button></div>
      </div></div>` : ''}
  </li>`;
}
function wireItem(li) {
  const id = +li.dataset.item, i = byId(id), s = li.querySelector('.payslider');
  if (s) li._paint = slider(s, () => i.pay, v => { i.pay = v; itemChanged(li, true); });
}
function renderTicket(newId) {
  const list = $('ticketList');
  st.ticket.forEach(i => i._c || compute(i));
  list.innerHTML = st.ticket.length ? st.ticket.slice().reverse().map(i => itemHtml(i, i.id === newId)).join('') : '<li class="empty">Items you add show up here with a running total.</li>';
  list.querySelectorAll('li.titem.open').forEach(wireItem);
  totals();
}
function rerenderItem(li) {
  const i = byId(+li.dataset.item); const tmp = document.createElement('ul'); tmp.innerHTML = itemHtml(i);
  const nli = tmp.firstElementChild; li.replaceWith(nli); if (nli.classList.contains('open')) wireItem(nli); return nli;
}
/* live recalculation without rebuilding the inputs being typed in */
function itemChanged(li, syncPay) {
  const i = byId(+li.dataset.item); compute(i); saveTicket();
  li.querySelector('.tsum').innerHTML = summaryHtml(i);
  li.querySelector('.tpay').textContent = money(i.payout, itemCur(i));
  li.querySelector('.tdetails').innerHTML = detailsHtml(i);
  li.querySelector('.tmath').innerHTML = mathHtml(i.w, i.unit, i.metal, i.karat, i.pay, i.spot, i._c, itemCur(i));
  if (syncPay) {
    const preset = PRESETS.includes(+i.pay);
    li.querySelectorAll('[data-f="pay"] button').forEach(b => b.classList.toggle('on', +b.dataset.v === +i.pay));
    const pc = li.querySelector('[data-f="paycustom"]'); pc.closest('.paycustom').classList.toggle('on', !preset);
    if (document.activeElement !== pc) pc.value = preset ? '' : i.pay;
    li._paint?.();
  }
  totals();
}
function bindTicket() {
  const list = $('ticketList');
  list.addEventListener('click', e => {
    const li = e.target.closest('li.titem'); if (!li) return;
    const id = +li.dataset.item, i = byId(id);
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'toggle') { st.open.has(id) ? st.open.delete(id) : st.open.add(id); saveOpen(); rerenderItem(li); totals(); return; }
    if (act === 'del') { if (!confirm('Remove this item?')) return; st.ticket = st.ticket.filter(x => x.id !== id); st.open.delete(id); saveOpen(); saveTicket(); renderTicket(); paintSell(); return; }
    if (act === 'dup') { const c = { ...i, id: Date.now(), at: new Date().toISOString() }; delete c._c; st.ticket.splice(st.ticket.indexOf(i) + 1, 0, compute(c)); saveTicket(); renderTicket(c.id); return; }
    if (act === 'respot') { const sp = spot(i.metal); if (!sp) return; i.spot = sp; i.currency = cur(); i.spotAt = window.GT?.spotOf(i.metal)?.updatedAt || new Date().toISOString(); const nli = rerenderItem(li); itemChanged(nli); return; }
    const b = e.target.closest('button[data-v], button[data-k]'); if (!b) return;
    const f = b.parentElement.closest('[data-f]')?.dataset.f;
    if (f === 'unit') { st.unit = b.dataset.v; save('unit', st.unit); renderHead(); update(); renderTicket(); return; }
    else if (f === 'metal' && i.metal !== b.dataset.v) {
      i.metal = b.dataset.v; i.karat = st.karat[i.metal] || KARATS[i.metal][0][0];
      const sp = spot(i.metal); if (sp) { i.spot = sp; i.currency = cur(); i.spotAt = window.GT?.spotOf(i.metal)?.updatedAt; }
      compute(i); saveTicket(); rerenderItem(li); totals();
    }
    else if (f === 'karat') { i.karat = b.dataset.k; li.querySelectorAll('[data-f="karat"] button').forEach(x => x.classList.toggle('on', x === b)); itemChanged(li); }
    else if (f === 'pay') { i.pay = +b.dataset.v; itemChanged(li, true); }
  });
  list.addEventListener('input', e => {
    const li = e.target.closest('li.titem'); if (!li) return; const i = byId(+li.dataset.item), f = e.target.dataset.f, v = e.target.value;
    if (f === 'w') {
      const n = parseNum(v); if (!n) return;
      const shown = parseNum(fmtDisp(i));
      if (n === shown) return; // ignore formatted/rounded display written back into the field
      const grams = toGrams(n, st.unit);
      if (Math.abs(grams - toGrams(i.w, i.unit)) < 1e-9) return;
      i.w = i.unit === st.unit ? n : fromGrams(grams, i.unit);
      itemChanged(li);
    }
    else if (f === 'spot') { const n = parseNum(v); if (n) { i.spot = n; i.spotAt = new Date().toISOString() + '|manual'; itemChanged(li); } }
    else if (f === 'paycustom') { const n = parseNum(v); if (n && n <= 150) { i.pay = n; itemChanged(li, true); } }
    else if (f === 'note') { i.note = v; saveTicket(); li.querySelector('.tsum').innerHTML = summaryHtml(i); }
  });
  $('expandAll').addEventListener('click', () => {
    const all = st.ticket.every(i => st.open.has(i.id));
    st.open = all ? new Set() : new Set(st.ticket.map(i => i.id)); saveOpen(); renderTicket();
  });
}
function ticketText() {
  const t = st.ticket; if (!t.length) return '';
  const P = st.quoteProfit;
  const lines = t.map((i, n) => `${n + 1}. ${i.w} ${UNIT_LABEL[i.unit]} ${i.karat}${i.metal === 'silver' ? ' silver' : ''}${i.note ? ' (' + i.note + ')' : ''} @ ${i.pay}% = ${money(i.payout, itemCur(i))}${P ? ` · est. profit ${money(i.profit, itemCur(i))}` : ''}`);
  const total = t.reduce((a, i) => a + toDisp(i.payout, itemCur(i)), 0), melt = t.reduce((a, i) => a + toDisp(i.melt, itemCur(i)), 0);
  let s = `Gold buy ticket ${new Date().toLocaleString('en-US')} (${cur()})\n${lines.join('\n')}\nTotal payout: ${money(total)}`;
  if (P) s += `\nMelt value: ${money(melt)}\nEst. profit: ${money(melt - total)} (${pctTxt(melt ? (melt - total) / melt * 100 : 0)} of melt, before refining/dealer fees)`;
  return s;
}
function focusWeight() { const w = $('weight'); if (document.activeElement !== w) w.focus({ preventScroll: true }); }
function flash(el) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 120); }

function bind() {
  $('weight').addEventListener('input', update);
  $('buyForm').addEventListener('submit', e => { e.preventDefault(); addItem(); });
  $('weight').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } });
  fastTap($('addItem'), addItem);
  $('unitSeg').querySelectorAll('button').forEach(b => fastTap(b, () => { st.unit = b.dataset.unit; save('unit', st.unit); renderHead(); update(); renderTicket(); focusWeight(); }));
  $('payChips').querySelectorAll('button').forEach(b => fastTap(b, () => { setPay(+b.dataset.pay); focusWeight(); }));
  $('payCustom').addEventListener('input', e => { const v = parseNum(e.target.value); if (v) setPay(v); });
  $('payCustom').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); focusWeight(); } });
  paintMainSlider = slider($('paySlider'), () => st.pay, v => { st.pay = v; save('pay', v); renderHead(); update(); });
  $('mathBox').open = st.mathOpen;
  $('mathBox').addEventListener('toggle', () => save('mathOpen', $('mathBox').open));
  $('quoteProfit').checked = st.quoteProfit;
  $('quoteProfit').addEventListener('change', e => { st.quoteProfit = e.target.checked; save('quoteProfit', st.quoteProfit); });
  bindTicket();
  $('clearTicket').addEventListener('click', () => { if (st.ticket.length && confirm('Clear this ticket?')) { st.ticket = []; st.open = new Set(); saveOpen(); saveTicket(); renderTicket(); paintSell(); focusWeight(); } });
  $('shareTicket').addEventListener('click', async () => {
    const text = ticketText(); if (!text) return;
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); $('shareTicket').textContent = 'Copied'; setTimeout(() => $('shareTicket').textContent = 'Share', 1500); } } catch {}
  });
}
window.Buy = {
  init() {
    bind(); renderHead(); st.lastMetal = metal(); st.lastCur = cur(); renderKarats(); renderTicket(); update();
    fetch('data/buyers.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(j => { if (j) { cmpData = j; paintCompare(); } }).catch(() => {});
  },
  refresh() {
    if (st.lastMetal !== metal()) { st.lastMetal = metal(); renderKarats(); }
    if (st.lastCur !== cur()) { st.lastCur = cur(); renderTicket(); }
    update();
  },
  focus: focusWeight,
  _ticketText: ticketText,
  _toGrams: toGrams, _fromGrams: fromGrams, _dispW: dispW, _fmtDisp: fmtDisp,
  _stored: () => st.ticket.map(({ w, unit, payout, melt, currency, spot }) => ({ w, unit, payout, melt, currency: currency || 'USD', spot })),
  _unit: () => st.unit,
  _cur: cur,
  _money: money,
  _karats: () => KARATS,
  _purityOf: purityOf,
  meltSnapshot
};
})();
