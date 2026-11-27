(() => {
'use strict';
const G = 31.1034768, DWT = 1.55517384; // grams per troy oz / per pennyweight
const KARATS = {
  gold: [['8k', 8 / 24], ['10k', 10 / 24], ['12k', 0.5], ['14k', 0.585], ['16k', 16 / 24], ['18k', 0.75], ['22k', 22 / 24], ['24k', 0.999]],
  silver: [['.999', 0.999], ['.958', 0.958], ['.925', 0.925], ['.900', 0.9], ['.800', 0.8]]
};
const UNIT_LABEL = { g: 'g', dwt: 'dwt', oz: 'ozt' };
const $ = id => document.getElementById(id);
const ls = (k, d) => { try { const v = localStorage.getItem('buy.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const save = (k, v) => localStorage.setItem('buy.' + k, JSON.stringify(v));
const st = {
  unit: ls('unit', 'g'), pay: ls('pay', 75), karat: ls('karat', { gold: '14k', silver: '.925' }),
  ticket: ls('ticket', []), mathOpen: ls('mathOpen', true)
};
const usd = v => v == null || isNaN(v) ? '—' : v.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const metal = () => window.GT?.metal() || 'gold';
const spot = m => window.GT?.spotOf(m || metal())?.price;
const purityOf = (m, k) => (KARATS[m].find(x => x[0] === k) || [])[1];
const weightVal = () => { const v = parseFloat(($('weight').value || '').replace(',', '.')); return v > 0 ? v : 0; };
function calc(w, unit, m, k, pay, sp) {
  const grams = unit === 'g' ? w : unit === 'dwt' ? w * DWT : w * G;
  const p = purityOf(m, k), pureG = grams * p, pureOz = pureG / G, melt = pureOz * sp, payout = melt * pay / 100;
  return { grams, p, pureG, pureOz, melt, payout };
}

/* fast taps: act on touchend, keep the weight field focused so the keypad stays up */
function fastTap(el, fn) {
  let sx = 0, sy = 0, moved = false, lastTouch = 0;
  el.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; moved = false; }, { passive: true });
  el.addEventListener('touchmove', e => { const t = e.touches[0]; if (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10) moved = true; }, { passive: true });
  el.addEventListener('touchend', e => { if (moved) return; e.preventDefault(); lastTouch = Date.now(); fn(e); }, { passive: false });
  el.addEventListener('mousedown', e => e.preventDefault()); // desktop: don't steal focus from the weight field
  el.addEventListener('click', e => { if (Date.now() - lastTouch > 800) fn(e); });
}

function renderKarats() {
  const m = metal(), box = $('karats');
  box.className = 'karats' + (m === 'silver' ? ' silver' : '');
  box.innerHTML = KARATS[m].map(([k, p]) => `<button type="button" data-k="${k}" class="${st.karat[m] === k ? 'on' : ''}">${k}<small>${m === 'gold' ? (p * 100).toFixed(1).replace(/\.0$/, '') + '%' : 'fine'}</small></button>`).join('');
  box.querySelectorAll('button').forEach(b => fastTap(b, () => karatTap(b.dataset.k, b)));
  $('karatHint').textContent = 'Tap a ' + (m === 'gold' ? 'karat' : 'purity') + ' to preview · tap it again to add';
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
  const preset = [60, 65, 70, 75, 80, 85, 90].includes(+st.pay);
  $('payChips').querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.pay === +st.pay));
  $('payCustom').closest('.paycustom').classList.toggle('on', !preset);
  if (!preset && document.activeElement !== $('payCustom')) $('payCustom').value = st.pay;
  if (preset && document.activeElement !== $('payCustom')) $('payCustom').value = '';
}
function update() {
  const m = metal(), sp = spot(m), w = weightVal(), k = st.karat[m];
  const sg = window.GT?.spotOf(m);
  $('buySpot').innerHTML = sp ? `${m === 'gold' ? 'Gold' : 'Silver'} ${usd(sp)}/ozt <sup class="cite" data-cite="4">4</sup><br>${usd(sp / G)}/g · ${usd(sp / G * DWT)}/dwt${window.GT?.offline() ? ' · offline' : ''}` : 'Loading spot…';
  $('addItem').disabled = !(w > 0 && sp);
  if (!sp) { $('payout').textContent = '—'; $('payoutSub').textContent = 'Waiting for the spot price'; return; }
  if (!(w > 0)) {
    $('payout').textContent = usd(0);
    $('payoutSub').textContent = `${k} at ${st.pay}% · type a weight`;
    $('mathBody').innerHTML = `Enter a weight to see the math. Spot ${usd(sp)} per troy oz.`;
    return;
  }
  const c = calc(w, st.unit, m, k, st.pay, sp);
  $('payout').textContent = usd(c.payout);
  $('payoutSub').textContent = `${w} ${UNIT_LABEL[st.unit]} ${k} at ${st.pay}% · melt ${usd(c.melt)}`;
  const f = (n, d) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: Math.min(d, 2) });
  const conv = st.unit === 'g' ? '' : `${f(w, 3)} ${UNIT_LABEL[st.unit]} × ${st.unit === 'dwt' ? '1.5552' : '31.1035'} = <b>${f(c.grams, 3)} g</b><br>`;
  $('mathBody').innerHTML = conv +
    `${f(c.grams, 3)} g × ${f(c.p, 4)} (${k}) = <b>${f(c.pureG, 3)} g pure</b><br>` +
    `${f(c.pureG, 3)} g ÷ 31.1035 = <b>${f(c.pureOz, 4)} ozt pure</b><br>` +
    `${f(c.pureOz, 4)} ozt × ${usd(sp)} spot = <b>${usd(c.melt)} melt</b><br>` +
    `${usd(c.melt)} × ${st.pay}% = <b>${usd(c.payout)} payout</b>`;
}
function addItem() {
  const m = metal(), sp = spot(m), w = weightVal(), k = st.karat[m];
  if (!(w > 0 && sp)) { focusWeight(); return; }
  const c = calc(w, st.unit, m, k, st.pay, sp);
  st.ticket.push({ id: Date.now(), metal: m, w, unit: st.unit, karat: k, pay: st.pay, spot: sp, melt: +c.melt.toFixed(2), payout: +c.payout.toFixed(2), pureOz: c.pureOz, at: new Date().toISOString() });
  save('ticket', st.ticket);
  $('weight').value = '';
  flash($('addItem'));
  renderTicket(true); update(); focusWeight();
}
function renderTicket(isNew) {
  const t = st.ticket, list = $('ticketList');
  $('ticketCount').textContent = t.length ? `· ${t.length} item${t.length > 1 ? 's' : ''}` : '';
  const total = t.reduce((a, i) => a + i.payout, 0), melt = t.reduce((a, i) => a + i.melt, 0);
  $('ticketTotal').textContent = usd(total);
  $('ticketMeta').innerHTML = t.length ? `Melt ${usd(melt)}<br>${t.reduce((a, i) => a + i.pureOz, 0).toFixed(3)} ozt pure` : '';
  list.innerHTML = t.length ? t.slice().reverse().map((i, n) => `<li class="${isNew && n === 0 ? 'new' : ''}"><div><div class="t">${i.w} ${UNIT_LABEL[i.unit]} · ${i.karat}${i.metal === 'silver' ? ' silver' : ''}</div><div class="s">${i.pay}% of ${usd(i.melt)} melt · spot ${usd(i.spot)}</div></div><div class="r"><div class="t">${usd(i.payout)}</div></div><button class="x" data-id="${i.id}" aria-label="Remove">×</button></li>`).join('')
    : '<li class="empty">Items you add show up here with a running total.</li>';
}
function ticketText() {
  const t = st.ticket; if (!t.length) return '';
  const lines = t.map((i, n) => `${n + 1}. ${i.w} ${UNIT_LABEL[i.unit]} ${i.karat}${i.metal === 'silver' ? ' silver' : ''} @ ${i.pay}% = ${usd(i.payout)}`);
  return `Gold buy ticket ${new Date().toLocaleString('en-US')}\n${lines.join('\n')}\nTotal payout: ${usd(t.reduce((a, i) => a + i.payout, 0))}`;
}
function focusWeight() { const w = $('weight'); if (document.activeElement !== w) w.focus({ preventScroll: true }); }
function flash(el) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 120); }
function setPay(v) { if (!(v > 0 && v <= 150)) return; st.pay = +v; save('pay', st.pay); renderHead(); update(); }

function bind() {
  $('weight').addEventListener('input', update);
  $('buyForm').addEventListener('submit', e => { e.preventDefault(); addItem(); });
  $('weight').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } });
  fastTap($('addItem'), addItem);
  $('unitSeg').querySelectorAll('button').forEach(b => fastTap(b, () => { st.unit = b.dataset.unit; save('unit', st.unit); renderHead(); update(); focusWeight(); }));
  $('payChips').querySelectorAll('button').forEach(b => fastTap(b, () => { setPay(+b.dataset.pay); focusWeight(); }));
  $('payCustom').addEventListener('input', e => { const v = parseFloat(e.target.value.replace(',', '.')); if (v > 0) setPay(v); });
  $('payCustom').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); focusWeight(); } });
  $('mathBox').open = st.mathOpen;
  $('mathBox').addEventListener('toggle', () => save('mathOpen', $('mathBox').open));
  $('ticketList').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (!b) return; st.ticket = st.ticket.filter(i => i.id !== +b.dataset.id); save('ticket', st.ticket); renderTicket(); });
  $('clearTicket').addEventListener('click', () => { if (st.ticket.length && confirm('Clear this ticket?')) { st.ticket = []; save('ticket', st.ticket); renderTicket(); focusWeight(); } });
  $('shareTicket').addEventListener('click', async () => {
    const text = ticketText(); if (!text) return;
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); $('shareTicket').textContent = 'Copied'; setTimeout(() => $('shareTicket').textContent = 'Share', 1500); } } catch {}
  });
}
window.Buy = {
  init() { bind(); renderHead(); st.lastMetal = metal(); renderKarats(); renderTicket(); update(); },
  refresh() { if (st.lastMetal !== metal()) { st.lastMetal = metal(); renderKarats(); } update(); },
  focus: focusWeight
};
})();
