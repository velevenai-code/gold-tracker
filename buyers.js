(() => {
'use strict';
const UTM = { utm_source: 'goldtracker', utm_medium: 'referral', utm_campaign: 'sell_gold' };

function disclosureText(data) {
  const d = data && data.disclosure;
  const base = !d ? '' : typeof d === 'string' ? d : (d.text || '');
  const linked = (data.buyers || []).some(b => b.affiliate && b.affiliate.link);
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
function card(buyer) {
  const article = el('article', 'card buyer-card');
  article.append(
    el('h3', null, buyer.name),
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

function render(data) {
  document.getElementById('sellDisclosure').textContent = disclosureText(data);
  const list = document.getElementById('buyerList');
  const status = document.getElementById('buyerStatus');
  list.textContent = '';
  const buyers = data.buyers || [];
  if (!buyers.length) {
    list.append(el('p', 'sell-status', 'No buyers are listed right now.'));
    return;
  }
  if (status) status.remove();
  buyers.forEach(b => list.append(card(b)));
  const local = data.sellLocal;
  if (local && local.url) {
    const box = document.getElementById('sellLocal');
    document.getElementById('localNote').textContent = local.note || '';
    const link = document.getElementById('localLink');
    link.href = local.url;
    if (local.label) link.firstChild.textContent = local.label === 'Sell locally' ? 'Search a map' : local.label;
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
  } catch {
    fail();
  }
}

window.SellGold = { disclosureText, outboundHref, outboundRel };
load();
})();
