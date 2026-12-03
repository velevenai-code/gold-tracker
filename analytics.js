(() => {
'use strict';
const CFG = window.GT_ANALYTICS || {};
const LS = 'gt.analytics';
const CONSENT_KEY = 'gt.consent';
const WEEK = 7 * 24 * 60 * 60 * 1000;
let ph = null, ready = false, sessionPriced = false;
const queue = [];

function loadState() {
  try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch { return {}; }
}
function saveState(s) { localStorage.setItem(LS, JSON.stringify(s)); }

function loadConsent() {
  try { return JSON.parse(localStorage.getItem(CONSENT_KEY) || 'null'); } catch { return null; }
}
function hasConsentChoice() {
  const c = loadConsent();
  return !!(c && c.seen);
}
function analyticsAllowed() {
  const c = loadConsent();
  return !!(c && c.seen && c.analytics !== false);
}
function saveConsent(analyticsOn) {
  localStorage.setItem(CONSENT_KEY, JSON.stringify({
    seen: true,
    analytics: !!analyticsOn,
    at: new Date().toISOString()
  }));
}

function track(event, props) {
  if (hasConsentChoice() && !analyticsAllowed()) return;
  const payload = Object.assign({ app_version: (window.GT && window.GT.version && window.GT.version()) || undefined }, props || {});
  // never send names, emails, or other identifiers
  delete payload.email; delete payload.name; delete payload.phone;
  if (ready && ph && typeof ph.capture === 'function') {
    try { ph.capture(event, payload); } catch (e) {}
    return;
  }
  queue.push({ event, payload, at: Date.now() });
}

function flush() {
  if (!ready || !ph || !analyticsAllowed()) return;
  while (queue.length) {
    const x = queue.shift();
    try { ph.capture(x.event, x.payload); } catch (e) {}
  }
  const pending = JSON.parse(localStorage.getItem('gt.feedbackQueue') || '[]');
  if (pending.length) {
    pending.forEach(p => { try { ph.capture('app_feedback', p); } catch (e) {} });
    localStorage.removeItem('gt.feedbackQueue');
  }
}

function disablePosthog() {
  ready = false;
  queue.length = 0;
  try {
    if (window.posthog && typeof window.posthog.opt_out_capturing === 'function') {
      window.posthog.opt_out_capturing();
    }
  } catch (e) {}
  ph = null;
}

function initPosthog() {
  if (!analyticsAllowed()) return Promise.resolve(false);
  if (!CFG.token || !CFG.apiHost) return Promise.resolve(false);
  if (ready && ph) return Promise.resolve(true);
  return new Promise(resolve => {
    const s = document.createElement('script');
    s.async = true;
    s.src = CFG.apiHost.replace(/\/$/, '') + '/static/array.js';
    s.onload = () => {
      try {
        window.posthog.init(CFG.token, {
          api_host: CFG.apiHost,
          person_profiles: 'identified_only',
          persistence: 'localStorage',
          autocapture: false,
          capture_pageview: false,
          capture_pageleave: false,
          disable_session_recording: true,
          respect_dnt: true,
          ip: false,
          property_denylist: ['$ip', '$email', '$name'],
          loaded: inst => {
            if (!analyticsAllowed()) { disablePosthog(); resolve(false); return; }
            ph = inst;
            ready = true;
            flush();
            resolve(true);
          }
        });
        // if loaded() is slow, still resolve
        setTimeout(() => {
          if (!ready) {
            if (!analyticsAllowed()) { disablePosthog(); resolve(false); return; }
            ph = window.posthog;
            ready = !!ph;
            flush();
            resolve(!!ph);
          }
        }, 2500);
      } catch (e) { resolve(false); }
    };
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
}

function recordOpen() {
  const s = loadState();
  const today = new Date().toISOString().slice(0, 10);
  s.opens = (s.opens || 0) + 1;
  if (!s.firstOpen) s.firstOpen = new Date().toISOString();
  const firstToday = s.lastOpenDay !== today;
  s.lastOpenDay = today;
  saveState(s);
  track('app_open', { currency: window.GT?.currency?.() || 'USD' });
  if (firstToday) track('daily_active', { day: today });
}

function shouldPrompt() {
  if (!analyticsAllowed()) return false;
  const s = loadState();
  if (s.dontAsk) return false;
  if (s.submittedAt) return false; // already reviewed; footer still works
  if ((s.opens || 0) < 2) return false; // not on first open
  if (s.lastPrompt && Date.now() - new Date(s.lastPrompt).getTime() < WEEK) return false;
  return true;
}

function markPromptShown() {
  const s = loadState();
  s.lastPrompt = new Date().toISOString();
  saveState(s);
  track('feedback_prompt_shown');
}

function dismissPrompt(forever) {
  const s = loadState();
  s.lastPrompt = new Date().toISOString();
  if (forever) s.dontAsk = true;
  saveState(s);
  track(forever ? 'feedback_dont_ask' : 'feedback_prompt_dismissed');
}

function submitFeedback({ stars, comment, source }) {
  stars = Math.max(1, Math.min(5, parseInt(stars, 10) || 0));
  if (!stars) return false;
  comment = String(comment || '').trim().slice(0, 1000);
  const payload = { stars, comment, source: source || 'footer', currency: window.GT?.currency?.() || 'USD' };
  const s = loadState();
  s.submittedAt = new Date().toISOString();
  s.lastPrompt = s.submittedAt;
  s.lastStars = stars;
  s.lastComment = comment;
  saveState(s);
  paintYourReview();
  if (!analyticsAllowed()) return 'opted_out';
  if (ready && ph) {
    try { ph.capture('app_feedback', payload); }
    catch (e) { queueFeedback(payload); }
  } else queueFeedback(payload);
  return true;
}
function queueFeedback(payload) {
  if (!analyticsAllowed() && hasConsentChoice()) return;
  const q = JSON.parse(localStorage.getItem('gt.feedbackQueue') || '[]');
  q.push(payload);
  localStorage.setItem('gt.feedbackQueue', JSON.stringify(q.slice(-20)));
}

function paintStars(box, value) {
  box.querySelectorAll('button[data-star]').forEach(b => {
    const n = +b.dataset.star;
    b.setAttribute('aria-pressed', n <= value ? 'true' : 'false');
    b.textContent = n <= value ? '★' : '☆';
  });
}

function wireForm(root, source) {
  let stars = 0;
  const starBox = root.querySelector('.rev-stars');
  const ta = root.querySelector('textarea');
  const status = root.querySelector('.rev-status');
  starBox.addEventListener('click', e => {
    const b = e.target.closest('button[data-star]'); if (!b) return;
    stars = +b.dataset.star; paintStars(starBox, stars);
  });
  root.querySelector('.rev-send').addEventListener('click', () => {
    if (!stars) { if (status) status.textContent = 'Please choose a star rating.'; return; }
    const ok = submitFeedback({ stars, comment: ta ? ta.value : '', source });
    if (ok) {
      if (status) status.textContent = ok === 'opted_out'
        ? 'Saved on this device. Turn analytics on in Privacy if you want it sent to the app team.'
        : 'Thank you — your review was sent.';
      if (ta) ta.value = '';
      stars = 0; paintStars(starBox, 0);
      hidePopup();
    }
  });
}

function hidePopup() {
  const el = document.getElementById('feedbackPopup');
  if (el) el.hidden = true;
}

function showPopup() {
  const el = document.getElementById('feedbackPopup');
  if (!el) return;
  el.hidden = false;
  markPromptShown();
}

function maybePrompt() {
  if (!shouldPrompt()) return;
  setTimeout(showPopup, 1800);
}

function hideConsentBanner() {
  const el = document.getElementById('consentBanner');
  if (el) el.hidden = true;
}
function showConsentBanner() {
  const el = document.getElementById('consentBanner');
  if (el) el.hidden = false;
}

function setConsent(analyticsOn) {
  saveConsent(analyticsOn);
  hideConsentBanner();
  if (analyticsOn) {
    recordOpen();
    initPosthog().then(() => { maybePrompt(); });
  } else {
    disablePosthog();
    localStorage.removeItem('gt.feedbackQueue');
  }
  window.dispatchEvent(new CustomEvent('gt-consent-change', { detail: { analytics: !!analyticsOn } }));
}

function setupConsent() {
  const ok = document.getElementById('consentOk');
  const out = document.getElementById('consentOptOut');
  if (ok) ok.addEventListener('click', () => setConsent(true));
  if (out) out.addEventListener('click', () => setConsent(false));
  if (!hasConsentChoice()) showConsentBanner();
  else hideConsentBanner();
}

function paintYourReview() {
  const el = document.getElementById('revYours');
  if (!el) return;
  const s = loadState();
  if (!s.lastStars) { el.hidden = true; el.innerHTML = ''; return; }
  const n = s.lastStars;
  const stars = '★'.repeat(n) + '☆'.repeat(5 - n);
  const comment = s.lastComment ? `<p class="fine" style="margin:8px 0 0">${escapeHtml(s.lastComment)}</p>` : '';
  el.innerHTML = `<div class="rev-avg">${n}.0</div><div class="fine">You rated this app ${n} star${n === 1 ? '' : 's'}. Thank you — it was sent to the app team.</div><div aria-hidden="true" style="color:var(--sand);letter-spacing:2px;margin-top:6px">${stars}</div>${comment}`;
  el.hidden = false;
}
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function setup() {
  const footer = document.getElementById('reviewCard');
  if (footer) wireForm(footer, 'reviews_tab');
  const pop = document.getElementById('feedbackPopup');
  if (pop) {
    wireForm(pop, 'popup');
    pop.querySelector('.rev-later')?.addEventListener('click', () => { dismissPrompt(false); hidePopup(); });
    pop.querySelector('.rev-never')?.addEventListener('click', () => { dismissPrompt(true); hidePopup(); });
    pop.addEventListener('click', e => { if (e.target === pop) { dismissPrompt(false); hidePopup(); } });
  }
}

async function init() {
  setup();
  setupConsent();
  paintYourReview();
  if (hasConsentChoice() && analyticsAllowed()) {
    recordOpen();
    await initPosthog();
    maybePrompt();
  }
}

window.GTAnalytics = {
  init, track,
  analyticsAllowed, hasConsentChoice, setConsent,
  priceRefreshed() {
    if (sessionPriced) return;
    sessionPriced = true;
    track('price_refreshed', { source: window.GT?.source?.() || '', currency: window.GT?.currency?.() || 'USD' });
  },
  maybePrompt, shouldPrompt, submitFeedback, dismissPrompt, hidePopup, showPopup,
  _state: loadState
};
})();
