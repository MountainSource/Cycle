// Cycle — user interface.
import {
  todayISO, addDays, diffDays, fmt, fmtShort, fmtLong, fmtDayShort, fmtRange,
  computeStats, predict, currentState, phaseOnDate, sortPeriods,
  addStart, setEnd, removePeriod, LogError,
} from './cycle.js';
import { Vault, WrongSecret, makeBackup, openBackup, looksLikeBackup } from './vault.js';
import { PHASES, PHASE_ORDER, LATE_INFO, ABOUT_ESTIMATES } from './content.js';

const VERSION = '1.0.1';
const AUTO_LOCK_MS = 60 * 1000;
const MOOD = ['Low', 'Flat', 'Okay', 'Good', 'Great'];
const ENERGY = ['Drained', 'Low', 'Steady', 'Good', 'High'];

const app = document.getElementById('app');
const S = {
  data: null,
  view: 'today',
  calMonth: todayISO().slice(0, 7),
  hiddenAt: null,
};

// ---------- Small utilities ----------

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function emptyData() {
  return {
    v: 1,
    periods: [],
    logs: {},
    settings: { showFertile: true, badge: false },
    meta: { created: todayISO(), lastBackup: null, backupNudgeDismissed: null },
  };
}

function normalise(d) {
  const base = emptyData();
  return {
    ...base,
    ...d,
    periods: Array.isArray(d.periods) ? d.periods : [],
    logs: d.logs && typeof d.logs === 'object' ? d.logs : {},
    settings: { ...base.settings, ...(d.settings || {}) },
    meta: { ...base.meta, ...(d.meta || {}) },
  };
}

const WHEEL = `<svg class="wheel" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="32" cy="32" r="6" fill="currentColor"/>${[0, 60, 120].map((a) => `<line x1="32" y1="8" x2="32" y2="56" stroke="currentColor" stroke-width="3" stroke-linecap="round" transform="rotate(${a} 32 32)"/>`).join('')}</svg>`;

const ICONS = {
  today: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="4" r="2.4" fill="currentColor"/></svg>',
  calendar: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  insights: '<svg viewBox="0 0 24 24"><path d="M5 20V13M12 20V5M19 20v-9" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="16" cy="7" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="10" cy="17" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  fwd: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

// ---------- Theme ----------

function getPrefs() {
  try { return JSON.parse(localStorage.getItem('cycle.prefs')) || {}; } catch { return {}; }
}
function setPrefs(p) {
  try { localStorage.setItem('cycle.prefs', JSON.stringify({ ...getPrefs(), ...p })); } catch { /* ignore */ }
}
function applyTheme() {
  const t = getPrefs().theme || 'system';
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  const m = document.createElement('meta');
  m.name = 'theme-color';
  m.content = dark ? '#121618' : '#f5f3ee';
  document.head.appendChild(m);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

// ---------- Toasts, sheets and dialogs ----------

let toastTimer;
function toast(msg, kind = '') {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.className = `toast show ${kind}`;
  t.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, 3200);
}

function openSheet(html, onMount) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-backdrop"></div><div class="sheet" role="dialog" aria-modal="true"><div class="sheet-grip"></div>${html}</div>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  const close = () => {
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), 220);
  };
  wrap.querySelector('.sheet-backdrop').addEventListener('click', close);
  wrap.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
  onMount?.(wrap.querySelector('.sheet'), close);
  return close;
}

function confirmSheet({ title, text, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const close = openSheet(
      `<h2>${esc(title)}</h2>${text ? `<p class="muted">${text}</p>` : ''}
       <div class="sheet-actions">
         <button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(confirmLabel)}</button>
         <button class="btn ghost" data-close>Cancel</button>
       </div>`,
      (el, c) => {
        el.querySelector('[data-yes]').addEventListener('click', () => { finish(true); c(); });
        el.closest('.sheet-wrap').querySelectorAll('[data-close], .sheet-backdrop').forEach((b) => b.addEventListener('click', () => finish(false)));
      },
    );
    return close;
  });
}

function passwordSheet({ title, text, confirm = false, label = 'Continue' }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    openSheet(
      `<h2>${esc(title)}</h2>${text ? `<p class="muted">${text}</p>` : ''}
       <form class="form" autocomplete="off">
         <label>Password<input type="password" name="p1" autocomplete="new-password" required minlength="${confirm ? 8 : 1}"></label>
         ${confirm ? '<label>Repeat password<input type="password" name="p2" autocomplete="new-password" required></label>' : ''}
         <p class="form-error" aria-live="polite"></p>
         <div class="sheet-actions">
           <button class="btn primary" type="submit">${esc(label)}</button>
           <button class="btn ghost" type="button" data-close>Cancel</button>
         </div>
       </form>`,
      (el, close) => {
        const f = el.querySelector('form');
        setTimeout(() => f.p1.focus(), 250);
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          const err = el.querySelector('.form-error');
          if (confirm && f.p1.value.length < 8) { err.textContent = 'Use at least 8 characters.'; return; }
          if (confirm && f.p1.value !== f.p2.value) { err.textContent = "Those passwords don't match."; return; }
          finish(f.p1.value);
          close();
        });
        el.closest('.sheet-wrap').querySelectorAll('[data-close], .sheet-backdrop').forEach((b) => b.addEventListener('click', () => finish(null)));
      },
    );
  });
}

function dateSheet({ title, text, label = 'Save' }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const t = todayISO();
    openSheet(
      `<h2>${esc(title)}</h2>${text ? `<p class="muted">${esc(text)}</p>` : ''}
       <form class="form">
         <div class="quick-dates">
           <button type="button" class="chip" data-d="${addDays(t, -1)}">Yesterday</button>
           <button type="button" class="chip" data-d="${addDays(t, -2)}">2 days ago</button>
           <button type="button" class="chip" data-d="${addDays(t, -3)}">3 days ago</button>
         </div>
         <label>Date<input type="date" name="d" max="${t}" value="${addDays(t, -1)}" required></label>
         <div class="sheet-actions">
           <button class="btn primary" type="submit">${esc(label)}</button>
           <button class="btn ghost" type="button" data-close>Cancel</button>
         </div>
       </form>`,
      (el, close) => {
        const f = el.querySelector('form');
        el.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => { finish(b.dataset.d); close(); }));
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          if (f.d.value) { finish(f.d.value); close(); }
        });
        el.closest('.sheet-wrap').querySelectorAll('[data-close], .sheet-backdrop').forEach((b) => b.addEventListener('click', () => finish(null)));
      },
    );
  });
}

function pickFile() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json,text/plain';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      input.remove();
      resolve(f ? await f.text() : null);
    });
    input.click();
  });
}

async function shareOrDownload(text, filename) {
  const file = new File([text], filename, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return true;
    } catch (e) {
      if (e.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

// ---------- PIN pad ----------

const FAILS_KEY = 'cycle.pinfails';
function getFails() {
  try { return JSON.parse(localStorage.getItem(FAILS_KEY)) || { count: 0, until: 0 }; } catch { return { count: 0, until: 0 }; }
}
function setFails(f) {
  try { localStorage.setItem(FAILS_KEY, JSON.stringify(f)); } catch { /* ignore */ }
}

/**
 * Renders a full-screen PIN pad. onComplete(pin) resolves to true (accept and
 * stop), or a string error message to shake and clear.
 */
function pinScreen({ title, subtitle = '', onComplete, footer = '', onFooter, throttle = false, onBack }) {
  app.innerHTML = `
    <section class="pin-screen">
      ${onBack ? `<button class="icon-btn pin-back" aria-label="Back">${ICONS.back}</button>` : ''}
      <div class="pin-top">
        <div class="logo">${WHEEL}</div>
        <h1>${esc(title)}</h1>
        <p class="muted pin-sub">${esc(subtitle)}</p>
        <div class="dots" aria-hidden="true">${'<span></span>'.repeat(4)}</div>
        <p class="pin-msg" aria-live="assertive"></p>
      </div>
      <div class="pad">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button class="key" data-k="${n}">${n}</button>`).join('')}
        <span></span><button class="key" data-k="0">0</button>
        <button class="key key-del" data-del aria-label="Delete">⌫</button>
      </div>
      ${footer ? `<button class="link pin-footer">${esc(footer)}</button>` : ''}
    </section>`;
  const dots = [...app.querySelectorAll('.dots span')];
  const msg = app.querySelector('.pin-msg');
  let pin = '';
  let busy = false;

  const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i < pin.length));
  const lockedFor = () => Math.max(0, Math.ceil((getFails().until - Date.now()) / 1000));
  let timer;
  const showLockout = () => {
    const s = lockedFor();
    if (s > 0) {
      msg.textContent = `Too many attempts. Try again in ${s}s.`;
      clearTimeout(timer);
      timer = setTimeout(showLockout, 1000);
    } else if (msg.textContent.startsWith('Too many')) msg.textContent = '';
  };
  if (throttle) showLockout();

  const press = async (k) => {
    if (busy) return;
    if (throttle && lockedFor() > 0) return;
    if (k === 'del') { pin = pin.slice(0, -1); paint(); return; }
    if (pin.length >= 4) return;
    pin += k;
    paint();
    if (pin.length === 4) {
      busy = true;
      msg.textContent = 'Checking…';
      const res = await onComplete(pin);
      busy = false;
      if (res === true) return;
      msg.textContent = typeof res === 'string' ? res : '';
      const box = app.querySelector('.dots');
      box.classList.add('shake');
      setTimeout(() => box.classList.remove('shake'), 400);
      pin = '';
      paint();
      if (throttle) showLockout();
    }
  };
  app.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => press(b.dataset.k)));
  app.querySelector('[data-del]').addEventListener('click', () => press('del'));
  app.querySelector('.pin-footer')?.addEventListener('click', onFooter);
  app.querySelector('.pin-back')?.addEventListener('click', onBack);
  keyHandler = (e) => {
    if (/^\d$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') press('del');
  };
}
let keyHandler = null;
document.addEventListener('keydown', (e) => keyHandler?.(e));

function choosePin(data, { title = 'Choose a PIN', onBack } = {}) {
  let first = null;
  const ask = () => pinScreen({
    title: first ? 'Repeat the PIN' : title,
    subtitle: first ? '' : "Four digits. There's no way to recover your data without it, so pick one you'll remember.",
    onBack: first ? () => { first = null; ask(); } : onBack,
    onComplete: async (pin) => {
      if (!first) { first = pin; setTimeout(ask, 120); return true; }
      if (pin !== first) { first = null; setTimeout(ask, 900); return "PINs didn't match. Start again."; }
      await Vault.create(pin, data);
      S.data = data;
      setFails({ count: 0, until: 0 });
      enterApp();
      return true;
    },
  });
  ask();
}

// ---------- Boot, welcome and lock ----------

const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function boot() {
  applyTheme();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  navigator.storage?.persist?.().catch(() => {});
  if (Vault.exists()) showLock();
  else showWelcome();
}

function showWelcome() {
  keyHandler = null;
  S.view = 'today';
  const browserOnIOS = isIOS && !isStandalone();
  app.innerHTML = `
    <section class="welcome">
      <div class="logo big">${WHEEL}</div>
      <h1>Cycle</h1>
      <p class="lead">A private cycle tracker. Everything stays on this device, encrypted with your PIN. No accounts, no tracking, nothing sent anywhere.</p>
      ${browserOnIOS ? `
        <div class="card note">
          <strong>Add Cycle to your Home Screen first.</strong>
          <p>Tap the Share button in Safari, then <em>Add to Home Screen</em>, and open Cycle from there. Data entered in Safari stays in Safari and won't carry over to the Home Screen app — and Safari may clear it if it isn't used for a while.</p>
        </div>` : ''}
      <div class="stack">
        <button class="btn primary" data-start>${browserOnIOS ? 'Continue in Safari anyway' : 'Get started'}</button>
        <button class="btn ghost" data-restore>Restore from a backup</button>
      </div>
    </section>`;
  app.querySelector('[data-start]').addEventListener('click', () => choosePin(emptyData(), { onBack: showWelcome }));
  app.querySelector('[data-restore]').addEventListener('click', async () => {
    const data = await restoreFlow();
    if (data) choosePin(data, { title: 'Choose a PIN for this device', onBack: showWelcome });
  });
}

function showLock() {
  Vault.lock();
  S.view = 'today';
  S.data = null;
  document.body.classList.remove('obscured');
  pinScreen({
    title: 'Cycle',
    subtitle: 'Enter your PIN',
    throttle: true,
    footer: 'Forgotten PIN?',
    onFooter: forgottenPin,
    onComplete: async (pin) => {
      try {
        const data = await Vault.unlock(pin);
        setFails({ count: 0, until: 0 });
        S.data = normalise(data);
        enterApp();
        return true;
      } catch (e) {
        if (!(e instanceof WrongSecret)) return 'Something went wrong reading your data.';
        const f = getFails();
        f.count += 1;
        if (f.count >= 5) f.until = Date.now() + Math.min(30000 * 2 ** (f.count - 5), 15 * 60000);
        setFails(f);
        return 'Incorrect PIN';
      }
    },
  });
}

async function forgottenPin() {
  const ok = await confirmSheet({
    title: 'Forgotten PIN',
    text: "Your data is encrypted with your PIN, so it can't be recovered without it — that's what keeps it private. You can erase everything and start again, then restore from a backup if you have one.",
    confirmLabel: 'Erase and start again',
    danger: true,
  });
  if (!ok) return;
  Vault.erase();
  setFails({ count: 0, until: 0 });
  showWelcome();
}

// ---------- Main app shell ----------

function enterApp() {
  keyHandler = null;
  app.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <h1 class="title"></h1>
        <button class="icon-btn" data-lock aria-label="Lock">${ICONS.lock}</button>
      </header>
      <main class="view" id="view"></main>
      <nav class="tabbar">
        ${['today', 'calendar', 'insights', 'settings'].map((v) => `
          <button class="tab" data-view="${v}">${ICONS[v]}<span>${v[0].toUpperCase() + v.slice(1)}</span></button>`).join('')}
      </nav>
    </div>`;
  app.querySelector('[data-lock]').addEventListener('click', showLock);
  app.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
    S.view = b.dataset.view;
    if (S.view === 'calendar') S.calMonth = todayISO().slice(0, 7);
    render();
    document.getElementById('view').scrollTo?.(0, 0);
    window.scrollTo(0, 0);
  }));
  render();
}

function render() {
  if (!S.data) return;
  const view = document.getElementById('view');
  if (!view) return;
  app.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === S.view));
  const titles = { today: 'Today', calendar: 'Calendar', insights: 'Insights', settings: 'Settings' };
  app.querySelector('.title').textContent = titles[S.view];
  const ctx = context();
  ({ today: renderToday, calendar: renderCalendar, insights: renderInsights, settings: renderSettings })[S.view](view, ctx);
  updateBadge(ctx);
}

function context() {
  const today = todayISO();
  const periods = S.data.periods;
  const stats = computeStats(periods);
  const cur = currentState(periods, stats, today);
  const preds = predict(periods, stats, today, 4);
  return { today, periods, stats, cur, preds, showFertile: S.data.settings.showFertile };
}

async function commit(mutator, message) {
  const next = structuredClone(S.data);
  try {
    const msg = mutator(next) || message;
    await Vault.save(next);
    S.data = next;
    render();
    if (msg) toast(msg);
  } catch (e) {
    if (e instanceof LogError) toast(e.message, 'warn');
    else { console.error(e); toast("Couldn't save that change.", 'warn'); }
  }
}

function logStart(date) {
  return commit((d) => {
    const r = addStart(d.periods, date, computeStats(d.periods), todayISO());
    d.periods = r.periods;
    return r.message;
  });
}
function logEnd(date) {
  return commit((d) => {
    const r = setEnd(d.periods, date, todayISO());
    d.periods = r.periods;
    return r.message;
  });
}

// ---------- Today ----------

function ring(ctx) {
  const { cur, stats } = ctx;
  const size = 260, cx = 130, cy = 130, r = 108, sw = 20;
  const C = 2 * Math.PI * r;
  const cycleLen = stats.cycleLength;
  const total = Math.max(cycleLen, cur.cycleDay);
  const loggedLen = cur.lastEnd ? diffDays(cur.lastEnd, cur.lastStart) + 1 : null;
  const pLen = loggedLen || (cur.periodDay ? Math.max(cur.periodDay, stats.periodLength) : stats.periodLength);
  const ov = cur.ovDay;
  const segs = [
    ['menstrual', 1, pLen],
    ['follicular', pLen + 1, ov - 2],
    ['ovulatory', Math.max(ov - 1, pLen + 1), ov + 1],
    ['luteal', ov + 2, cycleLen],
    ['late', cycleLen + 1, total],
  ].filter(([, a, b]) => b >= a);
  const arc = (a, b, cls, radius = r, width = sw, gap = 2.5) => {
    const circ = 2 * Math.PI * radius;
    const start = ((a - 1) / total) * circ + gap / 2;
    const len = Math.max(((b - a + 1) / total) * circ - gap, 0.5);
    return `<circle class="${cls}" cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke-width="${width}" stroke-dasharray="${len} ${circ}" stroke-dashoffset="${-start}" transform="rotate(-90 ${cx} ${cy})"/>`;
  };
  let svg = '';
  for (const [p, a, b] of segs) {
    svg += arc(a, b, `seg ${p} dim`);
    const done = Math.min(b, cur.cycleDay);
    if (done >= a) svg += arc(a, done, `seg ${p}`, r, sw, done === b ? 2.5 : 1.25);
  }
  if (ctx.showFertile) {
    const fs = Math.max(1, ov - 5), fe = ov + 1;
    svg += arc(fs, fe, 'fertile-arc', r - 19, 4, 0);
    const oa = (2 * Math.PI * (ov - 0.5)) / total - Math.PI / 2;
    svg += `<circle class="ov-dot" cx="${cx + (r - 19) * Math.cos(oa)}" cy="${cy + (r - 19) * Math.sin(oa)}" r="4"/>`;
  }
  const ang = (2 * Math.PI * (cur.cycleDay - 0.5)) / total - Math.PI / 2;
  const mx = cx + r * Math.cos(ang), my = cy + r * Math.sin(ang);
  svg += `<circle class="marker" cx="${mx}" cy="${my}" r="13"/><circle class="marker-in" cx="${mx}" cy="${my}" r="6"/>`;
  const phaseName = cur.timing === 'late' ? 'Late' : PHASES[cur.phase].name;
  return `
    <div class="ring" role="img" aria-label="Cycle day ${cur.cycleDay}, ${phaseName} phase">
      <svg viewBox="0 0 ${size} ${size}">${svg}</svg>
      <div class="ring-centre">
        <span class="ring-label">${cur.periodDay ? 'Period day' : 'Cycle day'}</span>
        <span class="ring-day">${cur.cycleDay}</span>
        <span class="ring-phase ${cur.phase}">${phaseName}</span>
      </div>
    </div>`;
}

function statusBlock(ctx) {
  const { cur, stats, today } = ctx;
  const range = fmtRange(cur.rangeStart, cur.rangeEnd);
  if (cur.staleOpen) {
    return `<div class="status"><p class="status-main">Period started ${fmtShort(cur.lastStart)} — has it ended?</p>
      <p class="muted">It hasn't been marked as ended yet. Log the end date to keep predictions accurate.</p></div>`;
  }
  if (cur.timing === 'period') {
    const left = stats.periodLength - cur.cycleDay;
    const tail = cur.openPeriod
      ? (left > 0 ? `Typically lasts about ${plural(stats.periodLength, 'day')}.` : 'Around the usual length now.')
      : `Logged as ending ${fmtDayShort(cur.lastEnd)}.`;
    return `<div class="status"><p class="status-main">Period day ${cur.cycleDay}</p><p class="muted">${tail} Next period likely ${fmtRange(cur.rangeStart, cur.rangeEnd)}.</p></div>`;
  }
  if (cur.timing === 'late') {
    return `<div class="status"><p class="status-main">${plural(cur.daysLate, 'day')} past the predicted range</p>
      <p class="muted">Expected ${range}. <button class="link" data-late>What can cause this?</button></p></div>`;
  }
  if (cur.timing === 'due') {
    return `<div class="status"><p class="status-main">Period could start any day</p>
      <p class="muted">Predicted range ${range}${today === cur.expected ? ' — today is the most likely day' : `, most likely ${fmtDayShort(cur.expected)}`}.</p></div>`;
  }
  const a = cur.daysToRangeStart, b = cur.daysToRangeEnd;
  return `<div class="status"><p class="status-main">Next period likely ${range}</p>
    <p class="muted">In ${a === b ? plural(a, 'day') : `${a}–${b} days`}${stats.confidence === 'early' ? ' · estimate will sharpen as cycles are logged' : ''}.</p></div>`;
}

function checkinBlock(date, compact = false) {
  const log = S.data.logs[date] || {};
  const row = (key, labels) => `
    <div class="scale" data-key="${key}">
      ${labels.map((l, i) => `<button class="chip ${log[key] === i + 1 ? 'on' : ''}" data-v="${i + 1}" aria-pressed="${log[key] === i + 1}">${l}</button>`).join('')}
    </div>`;
  return `
    <div class="checkin" data-date="${date}">
      ${compact ? '' : '<h3>How are things today?</h3><p class="muted small">Optional. Builds a picture of patterns across the cycle.</p>'}
      <p class="scale-label">Mood</p>${row('mood', MOOD)}
      <p class="scale-label">Energy</p>${row('energy', ENERGY)}
    </div>`;
}

function bindCheckin(root) {
  root.querySelectorAll('.checkin').forEach((box) => {
    const date = box.dataset.date;
    box.querySelectorAll('.scale').forEach((sc) => {
      const key = sc.dataset.key;
      sc.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', async () => {
        const v = Number(b.dataset.v);
        const next = structuredClone(S.data);
        const log = { ...(next.logs[date] || {}) };
        if (log[key] === v) delete log[key]; else log[key] = v;
        if (Object.keys(log).length) next.logs[date] = log; else delete next.logs[date];
        await Vault.save(next);
        S.data = next;
        sc.querySelectorAll('[data-v]').forEach((x) => {
          const on = log[key] === Number(x.dataset.v);
          x.classList.toggle('on', on);
          x.setAttribute('aria-pressed', on);
        });
      }));
    });
  });
}

function renderToday(view, ctx) {
  const { cur, periods } = ctx;
  if (!cur) {
    view.innerHTML = `
      <div class="card hero-empty">
        <div class="logo">${WHEEL}</div>
        <h2>Let's begin</h2>
        <p>Log the first day of the most recent period. Predictions start from typical values and adjust to your own pattern as cycles are logged.</p>
        <div class="stack">
          <button class="btn primary" data-start-today>Period started today</button>
          <button class="btn ghost" data-start-other>It started on an earlier day…</button>
        </div>
      </div>
      ${phaseGuideCard()}`;
    view.querySelector('[data-start-today]').addEventListener('click', () => logStart(ctx.today));
    view.querySelector('[data-start-other]').addEventListener('click', async () => {
      const d = await dateSheet({ title: 'When did it start?' });
      if (d) logStart(d);
    });
    bindPhaseGuide(view);
    return;
  }

  const inPeriodOpen = cur.openPeriod;
  const actions = cur.staleOpen
    ? `<button class="btn primary" data-end-other>Log when it ended…</button>
       <button class="btn ghost" data-start-other>A new period has started…</button>`
    : inPeriodOpen
    ? `<button class="btn primary" data-end-today>Period ended today</button>
       <button class="btn ghost" data-end-other>It ended on an earlier day…</button>`
    : `<button class="btn primary" data-start-today>Period started today</button>
       <button class="btn ghost" data-start-other>It started on an earlier day…</button>`;

  const phase = cur.timing === 'late' ? 'luteal' : cur.phase;
  const P = PHASES[phase];

  let fertile = '';
  if (ctx.showFertile && !cur.periodDay) {
    const t = ctx.today;
    const upcoming = cur.fertileEnd >= t;
    const nextCycle = ctx.preds[1];
    const fs = upcoming ? cur.fertileStart : nextCycle?.fertileStart;
    const fe = upcoming ? cur.fertileEnd : nextCycle?.fertileEnd;
    const ov = upcoming ? cur.ovulation : nextCycle?.ovulation;
    if (fs) {
      fertile = `
        <div class="card fertile-card">
          <div class="row-between"><h3>${upcoming ? 'Fertile window' : 'Next fertile window'} <span class="tag">estimate</span></h3></div>
          <p>${cur.inFertile ? '<strong>Now</strong> · ' : ''}${fmtRange(fs, fe)} · ovulation around ${fmtDayShort(ov)}</p>
          <p class="muted small">Calendar estimate only — not reliable as contraception.</p>
        </div>`;
    }
  }

  const backupNudge = shouldNudgeBackup(ctx)
    ? `<div class="card note row-between">
         <p class="small">Your data only exists on this phone. A backup protects it if the phone is lost or reset.</p>
         <div class="stack-inline"><button class="btn small primary" data-backup>Back up</button><button class="link small" data-dismiss-nudge>Not now</button></div>
       </div>` : '';

  view.innerHTML = `
    ${ring(ctx)}
    ${statusBlock(ctx)}
    <div class="stack actions">${actions}</div>
    <button class="card phase-card ${phase}" data-phase="${phase}">
      <span class="phase-dot"></span>
      <span class="phase-text">
        <span class="eyebrow">${cur.timing === 'late' ? 'Late luteal' : 'Current phase'}</span>
        <strong>${P.name}</strong>
        <span class="muted">${P.tagline}</span>
      </span>
      <span class="chev">${ICONS.fwd}</span>
    </button>
    ${fertile}
    <div class="card">${checkinBlock(ctx.today)}</div>
    ${backupNudge}`;

  view.querySelector('[data-start-today]')?.addEventListener('click', () => logStart(ctx.today));
  view.querySelector('[data-start-other]')?.addEventListener('click', async () => {
    const d = await dateSheet({ title: 'When did it start?' });
    if (d) logStart(d);
  });
  view.querySelector('[data-end-today]')?.addEventListener('click', () => logEnd(ctx.today));
  view.querySelector('[data-end-other]')?.addEventListener('click', async () => {
    const d = await dateSheet({ title: 'When did it end?', text: `Period started ${fmtDayShort(cur.lastStart)}.` });
    if (d) logEnd(d);
  });
  view.querySelector('[data-phase]').addEventListener('click', () => phaseSheet(phase, cur.timing === 'late'));
  view.querySelector('[data-late]')?.addEventListener('click', () => phaseSheet('luteal', true));
  view.querySelector('[data-backup]')?.addEventListener('click', backupFlow);
  view.querySelector('[data-dismiss-nudge]')?.addEventListener('click', () => commit((d) => { d.meta.backupNudgeDismissed = todayISO(); }));
  bindCheckin(view);
}

function shouldNudgeBackup(ctx) {
  const m = S.data.meta;
  if (ctx.periods.length < 2) return false;
  const last = m.lastBackup ? diffDays(ctx.today, m.lastBackup) : Infinity;
  const dismissed = m.backupNudgeDismissed ? diffDays(ctx.today, m.backupNudgeDismissed) : Infinity;
  return last > 45 && dismissed > 21;
}

// ---------- Phase guide ----------

function phaseGuideCard() {
  return `
    <div class="card">
      <h3>The four phases</h3>
      <div class="phase-list">
        ${PHASE_ORDER.map((p) => `<button class="phase-pill ${p}" data-phase="${p}"><span class="phase-dot"></span>${PHASES[p].name}</button>`).join('')}
      </div>
      <button class="link small" data-about-est>How predictions work</button>
    </div>`;
}
function bindPhaseGuide(root) {
  root.querySelectorAll('.phase-pill[data-phase]').forEach((b) => b.addEventListener('click', () => phaseSheet(b.dataset.phase)));
  root.querySelector('[data-about-est]')?.addEventListener('click', () => openSheet(
    `<h2>How predictions work</h2><p>${esc(ABOUT_ESTIMATES)}</p><div class="sheet-actions"><button class="btn ghost" data-close>Close</button></div>`,
  ));
}

function phaseSheet(phase, late = false) {
  const P = PHASES[phase];
  const idx = PHASE_ORDER.indexOf(phase);
  const prev = PHASE_ORDER[(idx + 3) % 4];
  const next = PHASE_ORDER[(idx + 1) % 4];
  openSheet(`
    <div class="phase-sheet ${phase}">
      ${late ? `<div class="card note"><strong>${LATE_INFO.title}</strong><p>${esc(LATE_INFO.text)}</p></div>` : ''}
      <p class="eyebrow"><span class="phase-dot"></span> Phase ${idx + 1} of 4</p>
      <h2>${P.name}</h2>
      <p class="lead">${P.tagline}</p>
      <p class="muted small">${P.timing}</p>
      <h3>Hormones</h3><p>${P.hormones}</p>
      <h3>In the body</h3><p>${P.body}</p>
      <h3>Worth knowing</h3><ul>${P.someFind.map((s) => `<li>${s}</li>`).join('')}</ul>
      <p class="check">${P.check}</p>
      <div class="row-between phase-nav">
        <button class="btn ghost small" data-go="${prev}">${ICONS.back}${PHASES[prev].name}</button>
        <button class="btn ghost small" data-go="${next}">${PHASES[next].name}${ICONS.fwd}</button>
      </div>
    </div>`,
  (el, close) => {
    el.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => {
      close();
      setTimeout(() => phaseSheet(b.dataset.go), 230);
    }));
  });
}

// ---------- Calendar ----------

function buildMarks(ctx) {
  const { periods, stats, preds, today, showFertile, cur } = ctx;
  const logged = new Map();
  const pred = new Set(), range = new Set(), fertile = new Set(), ovul = new Set();
  for (const p of sortPeriods(periods)) {
    let end = p.end;
    let est = !!p.endEstimated;
    if (!end) {
      const isStale = cur && cur.lastStart === p.start && cur.staleOpen;
      end = isStale ? addDays(p.start, stats.periodLength - 1) : (today > p.start ? today : p.start);
      est = isStale;
      if (!isStale) for (let d = addDays(end, 1); d <= addDays(p.start, stats.periodLength - 1); d = addDays(d, 1)) pred.add(d);
    }
    for (let d = p.start; d <= end; d = addDays(d, 1)) logged.set(d, { start: d === p.start, est: est && d !== p.start, end: d === end && !!p.end });
  }
  for (const pr of preds) {
    for (let d = pr.rangeStart; d <= pr.rangeEnd; d = addDays(d, 1)) if (d > today && !logged.has(d)) range.add(d);
    for (let i = 0; i < pr.periodLength; i++) {
      const d = addDays(pr.center, i);
      if (d > today && !logged.has(d)) pred.add(d);
    }
    if (showFertile) {
      for (let d = pr.fertileStart; d <= pr.fertileEnd; d = addDays(d, 1)) if (d >= today && !logged.has(d)) fertile.add(d);
      if (pr.ovulation >= today) ovul.add(pr.ovulation);
    }
  }
  return { logged, pred, range, fertile, ovul };
}

function renderCalendar(view, ctx) {
  const [y, m] = S.calMonth.split('-').map(Number);
  const first = `${S.calMonth}-01`;
  const dow = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const marks = buildMarks(ctx);
  const cells = [];
  for (let i = 0; i < dow; i++) cells.push('<span class="cal-cell blank"></span>');
  for (let i = 0; i < daysInMonth; i++) {
    const d = addDays(first, i);
    const lg = marks.logged.get(d);
    const cls = ['cal-cell'];
    if (lg) { cls.push('logged'); if (lg.start) cls.push('first'); if (lg.est) cls.push('est'); }
    else if (marks.pred.has(d)) cls.push('pred');
    else if (marks.range.has(d)) cls.push('range');
    if (d === ctx.today) cls.push('today');
    if (d > ctx.today) cls.push('future');
    const log = S.data.logs[d];
    cells.push(`<button class="${cls.join(' ')}" data-d="${d}" aria-label="${fmtLong(d)}">
      <span class="num">${i + 1}</span>
      <span class="marks">${marks.ovul.has(d) ? '<i class="m-ov"></i>' : marks.fertile.has(d) ? '<i class="m-fert"></i>' : ''}${log && (log.mood || log.energy) ? '<i class="m-log"></i>' : ''}</span>
    </button>`);
  }
  const upcoming = ctx.preds.filter((p) => p.rangeEnd > ctx.today).slice(0, 3);
  view.innerHTML = `
    <div class="card cal">
      <div class="cal-head">
        <button class="icon-btn" data-mo="-1" aria-label="Previous month">${ICONS.back}</button>
        <h2>${fmt(first, { month: 'long', year: 'numeric' })}</h2>
        <button class="icon-btn" data-mo="1" aria-label="Next month">${ICONS.fwd}</button>
      </div>
      <div class="cal-grid dow">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x) => `<span>${x}</span>`).join('')}</div>
      <div class="cal-grid">${cells.join('')}</div>
      ${S.calMonth !== ctx.today.slice(0, 7) ? '<button class="link small cal-today" data-cal-today>Back to this month</button>' : ''}
    </div>
    <div class="legend">
      <span><i class="lg logged"></i>Period</span>
      <span><i class="lg pred"></i>Predicted</span>
      <span><i class="lg range"></i>Possible range</span>
      ${ctx.showFertile ? '<span><i class="m-fert"></i>Fertile (est.)</span><span><i class="m-ov"></i>Ovulation (est.)</span>' : ''}
      <span><i class="m-log"></i>Check-in</span>
    </div>
    <p class="muted small center">Tap any day to log a start, an end, or a check-in.</p>
    ${upcoming.length ? `
      <div class="card">
        <h3>Coming up</h3>
        <ul class="list">
          ${upcoming.map((p) => `
            ${ctx.showFertile && p.fertileEnd >= ctx.today ? `<li class="sub"><span>Fertile window (est.)</span><span>${fmtRange(p.fertileStart, p.fertileEnd)}</span></li>` : ''}
            <li><span>Period</span><span>${fmtRange(p.rangeStart, p.rangeEnd)}</span></li>`).join('')}
        </ul>
      </div>` : ''}`;

  view.querySelectorAll('[data-mo]').forEach((b) => b.addEventListener('click', () => {
    const dt = new Date(Date.UTC(y, m - 1 + Number(b.dataset.mo), 1));
    S.calMonth = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    render();
  }));
  view.querySelector('[data-cal-today]')?.addEventListener('click', () => { S.calMonth = ctx.today.slice(0, 7); render(); });
  view.querySelectorAll('.cal-cell[data-d]').forEach((b) => b.addEventListener('click', () => daySheet(b.dataset.d)));

  // Swipe between months
  const grid = view.querySelector('.cal');
  let sx = null;
  grid.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  grid.addEventListener('touchend', (e) => {
    if (sx === null) return;
    const dx = e.changedTouches[0].clientX - sx;
    sx = null;
    if (Math.abs(dx) > 60) view.querySelector(`[data-mo="${dx < 0 ? 1 : -1}"]`).click();
  });
}

function daySheet(date) {
  const ctx = context();
  const { periods, today, stats } = ctx;
  const marks = buildMarks(ctx);
  const future = date > today;
  const ps = sortPeriods(periods);
  const owner = ps.filter((p) => p.start <= date).pop();
  const ownerEnd = owner && (owner.end || (date <= today ? today : owner.start));
  const inLogged = owner && date <= ownerEnd && marks.logged.has(date);
  const canEnd = owner && !inLogged ? diffDays(date, owner.start) < 14 : inLogged;

  const notes = [];
  if (inLogged) {
    const day = diffDays(date, owner.start) + 1;
    notes.push(`Period day ${day}${owner.start === date ? ' (first day)' : ''}${owner.end === date ? ' (last day)' : ''}.`);
    if (owner.endEstimated) notes.push(`The end of this period (${fmtShort(owner.end)}) was estimated. Mark the actual last day if you remember it.`);
    if (!owner.end) notes.push('No end logged yet.');
  } else if (marks.pred.has(date)) notes.push('Predicted period day.');
  else if (marks.range.has(date)) notes.push('Within the predicted range for the next period.');
  if (marks.ovul.has(date)) notes.push('Estimated ovulation.');
  else if (marks.fertile.has(date)) notes.push('Estimated fertile window.');
  if (!future) {
    const ph = phaseOnDate(periods, stats, date);
    if (ph && !inLogged) notes.push(`${PHASES[ph].name} phase (estimated).`);
  }

  let actions = '';
  if (!future) {
    if (inLogged) {
      actions = `
        ${owner.end !== date || owner.endEstimated ? '<button class="btn primary" data-act="end">Period ended on this day</button>' : ''}
        ${owner.start !== date ? '<button class="btn ghost" data-act="start">Period actually started this day</button>' : ''}
        <button class="btn ghost danger-text" data-act="remove">Remove this period</button>`;
    } else {
      actions = `
        <button class="btn primary" data-act="start">Period started on this day</button>
        ${canEnd ? '<button class="btn ghost" data-act="end">Period ended on this day</button>' : ''}`;
    }
  }

  openSheet(`
    <h2>${fmtLong(date)}</h2>
    ${notes.length ? `<div class="day-notes">${notes.map((n) => `<p class="muted">${esc(n)}</p>`).join('')}</div>` : ''}
    ${future ? '<p class="muted">Future days can\'t be logged.</p>' : `<div class="stack">${actions}</div><div class="divider"></div>${checkinBlock(date, true)}`}
    <div class="sheet-actions"><button class="btn ghost" data-close>Done</button></div>`,
  (el, close) => {
    bindCheckin(el);
    el.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
      const act = b.dataset.act;
      if (act === 'start') {
        if (inLogged && owner.start !== date) {
          // Moving the start of an existing period later
          close();
          await commit((d) => {
            const p = d.periods.find((x) => x.id === owner.id);
            p.start = date;
            if (p.end && p.end < date) p.end = date;
            return `Period start moved to ${fmtDayShort(date)}.`;
          });
        } else { close(); await logStart(date); }
      } else if (act === 'end') { close(); await logEnd(date); }
      else if (act === 'remove') {
        close();
        const ok = await confirmSheet({
          title: 'Remove this period?',
          text: `The period starting ${esc(fmtDayShort(owner.start))} will be deleted. Check-ins are kept.`,
          confirmLabel: 'Remove', danger: true,
        });
        if (ok) commit((d) => { d.periods = removePeriod(d.periods, owner.id); return 'Period removed.'; });
      }
    }));
  });
}

// ---------- Insights ----------

function renderInsights(view, ctx) {
  const { stats, periods } = ctx;
  const ps = sortPeriods(periods);
  const cycleRows = stats.cycles.slice().reverse().slice(0, 12);
  const confidence = {
    early: `Based on ${plural(stats.cyclesUsed, 'complete cycle')}, blended with typical values. Averages become fully personal after 3 cycles.`,
    building: `Based on ${plural(stats.cyclesUsed, 'cycle')}. Predictions will keep sharpening up to 6 cycles.`,
    good: 'Based on the most recent 6 cycles.',
  }[stats.confidence];

  // Mood and energy by phase
  const agg = Object.fromEntries(PHASE_ORDER.map((p) => [p, { mood: [], energy: [] }]));
  for (const [date, log] of Object.entries(S.data.logs)) {
    const ph = phaseOnDate(periods, stats, date);
    if (!ph) continue;
    if (log.mood) agg[ph].mood.push(log.mood);
    if (log.energy) agg[ph].energy.push(log.energy);
  }
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const totalLogs = Object.keys(S.data.logs).length;
  const bar = (v, labels) => (v == null
    ? '<span class="bar-empty">—</span>'
    : `<span class="bar"><span style="width:${((v - 1) / 4) * 100}%"></span></span><span class="bar-val">${labels[Math.round(v) - 1]}</span>`);

  view.innerHTML = `
    <div class="card">
      <h3>Cycle summary</h3>
      ${ps.length ? `
      <div class="stats">
        <div><span class="stat">${stats.cycleLength}</span><span class="muted small">day cycle</span></div>
        <div><span class="stat">${stats.variation == null ? '—' : `±${stats.variation < 1 ? '<1' : Math.round(stats.variation)}`}</span><span class="muted small">day variation</span></div>
        <div><span class="stat">${stats.periodLength}</span><span class="muted small">day period</span></div>
      </div>
      <p class="muted small">${confidence}</p>` : '<p class="muted">Nothing logged yet.</p>'}
    </div>

    <div class="card">
      <h3>Mood and energy by phase</h3>
      ${totalLogs < 5
        ? `<p class="muted small">Check in on the Today screen to see patterns here. ${totalLogs ? `${plural(totalLogs, 'day')} logged so far.` : ''}</p>`
        : `<div class="by-phase">
            ${PHASE_ORDER.map((p) => `
              <div class="bp-row">
                <span class="bp-name"><span class="phase-dot ${p}"></span>${PHASES[p].name}</span>
                <span class="bp-metric"><span class="muted small">Mood</span>${bar(avg(agg[p].mood), MOOD)}</span>
                <span class="bp-metric"><span class="muted small">Energy</span>${bar(avg(agg[p].energy), ENERGY)}</span>
              </div>`).join('')}
          </div>
          <p class="muted small">Averages of check-ins. Patterns are more meaningful after a few cycles.</p>`}
    </div>

    ${cycleRows.length ? `
    <div class="card">
      <h3>Recent cycles</h3>
      <table class="table">
        <thead><tr><th>Started</th><th>Cycle</th><th>Period</th></tr></thead>
        <tbody>
          ${cycleRows.map((c) => {
            const p = ps.find((x) => x.start === c.start);
            const pl = p?.end ? diffDays(p.end, p.start) + 1 : null;
            return `<tr class="${c.used ? '' : 'excluded'}">
              <td>${fmt(c.start, { day: 'numeric', month: 'short', year: '2-digit' })}</td>
              <td>${c.length} days${c.used ? '' : ` <span class="tag" title="${esc(c.reason)}">not used</span>`}</td>
              <td>${pl ? `${pl} days${p.endEstimated ? ' <span class="tag">est.</span>' : ''}` : '—'}</td></tr>`;
          }).join('')}
        </tbody>
      </table>
      ${cycleRows.some((c) => !c.used) ? '<p class="muted small">Cycles marked "not used" look like a missed log or are far outside the usual pattern, so they\'re left out of predictions.</p>' : ''}
    </div>` : ''}

    ${phaseGuideCard()}`;
  bindPhaseGuide(view);
}

// ---------- Settings ----------

function renderSettings(view) {
  const st = S.data.settings;
  const theme = getPrefs().theme || 'system';
  const lb = S.data.meta.lastBackup;
  view.innerHTML = `
    <div class="card settings">
      <h3>Display</h3>
      <label class="toggle-row">
        <span><strong>Ovulation and fertile window</strong><span class="muted small">Show calendar-based estimates on Today and the calendar.</span></span>
        <input type="checkbox" class="switch" data-set="showFertile" ${st.showFertile ? 'checked' : ''}>
      </label>
      <div class="toggle-row">
        <span><strong>Appearance</strong></span>
        <div class="segmented" role="radiogroup">
          ${['system', 'light', 'dark'].map((t) => `<button role="radio" aria-checked="${theme === t}" class="${theme === t ? 'on' : ''}" data-theme-opt="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}
        </div>
      </div>
      <label class="toggle-row">
        <span><strong>Home Screen badge</strong><span class="muted small">A small "1" on the app icon when a period is due or an end needs logging. It updates when the app is opened, not in the background. iPhone asks for notification permission to allow badges, but Cycle never sends notifications.</span></span>
        <input type="checkbox" class="switch" data-badge ${st.badge ? 'checked' : ''}>
      </label>
    </div>

    <div class="card settings">
      <h3>Security</h3>
      <button class="row-btn" data-change-pin>Change PIN <span class="chev">${ICONS.fwd}</span></button>
      <button class="row-btn" data-lock-now>Lock now <span class="chev">${ICONS.fwd}</span></button>
      <p class="muted small">Cycle locks itself a minute after it's closed or put in the background.</p>
    </div>

    <div class="card settings">
      <h3>Backup</h3>
      <p class="muted small">Last backup: ${lb ? fmt(lb, { day: 'numeric', month: 'long', year: 'numeric' }) : 'never'}. Backups are encrypted with a password you choose, separate from your PIN. Save them somewhere you trust, such as Files or iCloud Drive.</p>
      <button class="row-btn" data-backup>Create encrypted backup <span class="chev">${ICONS.fwd}</span></button>
      <button class="row-btn" data-restore>Restore from backup <span class="chev">${ICONS.fwd}</span></button>
    </div>

    <div class="card settings">
      <h3>Data</h3>
      <button class="row-btn danger-text" data-erase>Erase all data <span class="chev">${ICONS.fwd}</span></button>
    </div>

    <div class="card about">
      <h3>Privacy</h3>
      <p class="small muted">Cycle has no server, no accounts, no analytics and makes no network requests after it has loaded. Everything is stored on this device, encrypted with AES-256 using a key derived from your PIN. A four-digit PIN stops casual access; it isn't designed to hold out against someone with forensic tools and the unlocked phone, so the phone's own passcode matters too.</p>
      <p class="small muted">Version ${VERSION}</p>
    </div>`;

  view.querySelector('[data-set="showFertile"]').addEventListener('change', (e) => commit((d) => { d.settings.showFertile = e.target.checked; }));
  view.querySelectorAll('[data-theme-opt]').forEach((b) => b.addEventListener('click', () => {
    setPrefs({ theme: b.dataset.themeOpt });
    applyTheme();
    render();
  }));
  view.querySelector('[data-badge]').addEventListener('change', async (e) => {
    const on = e.target.checked;
    if (on) {
      const ok = await enableBadge();
      if (!ok) { e.target.checked = false; return; }
    } else navigator.clearAppBadge?.().catch(() => {});
    commit((d) => { d.settings.badge = on; });
  });
  view.querySelector('[data-change-pin]').addEventListener('click', changePinFlow);
  view.querySelector('[data-lock-now]').addEventListener('click', showLock);
  view.querySelector('[data-backup]').addEventListener('click', backupFlow);
  view.querySelector('[data-restore]').addEventListener('click', async () => {
    const data = await restoreFlow();
    if (!data) return;
    const ok = await confirmSheet({
      title: 'Replace current data?',
      text: `The backup contains ${plural(data.periods.length, 'period')}. Everything currently in the app will be replaced.`,
      confirmLabel: 'Replace', danger: true,
    });
    if (!ok) return;
    await Vault.save(data);
    S.data = data;
    render();
    toast('Backup restored.');
  });
  view.querySelector('[data-erase]').addEventListener('click', async () => {
    const ok = await confirmSheet({
      title: 'Erase all data?',
      text: 'Every logged period, check-in and setting on this device will be permanently deleted. This can\'t be undone unless you have a backup.',
      confirmLabel: 'Erase everything', danger: true,
    });
    if (!ok) return;
    navigator.clearAppBadge?.().catch(() => {});
    Vault.erase();
    S.data = null;
    showWelcome();
  });
}

function changePinFlow() {
  const data = S.data;
  pinScreen({
    title: 'Current PIN',
    subtitle: 'Enter your current PIN',
    throttle: true,
    onBack: enterApp,
    onComplete: async (pin) => {
      try {
        await Vault.unlock(pin);
        setTimeout(() => choosePin(data, { title: 'Choose a new PIN', onBack: enterApp }), 120);
        return true;
      } catch {
        return 'Incorrect PIN';
      }
    },
  });
}

async function backupFlow() {
  const pw = await passwordSheet({
    title: 'Create encrypted backup',
    text: 'Choose a password for this backup file (at least 8 characters). You\'ll need it to restore. It can\'t be recovered if forgotten.',
    confirm: true,
    label: 'Create backup',
  });
  if (!pw) return;
  toast('Encrypting…');
  const data = structuredClone(S.data);
  data.meta.lastBackup = todayISO();
  const text = await makeBackup(pw, data);
  const ok = await shareOrDownload(text, `cycle-backup-${todayISO()}.json`);
  if (ok) {
    await commit((d) => { d.meta.lastBackup = todayISO(); }, 'Backup created.');
  }
}

async function restoreFlow() {
  const text = await pickFile();
  if (!text) return null;
  if (!looksLikeBackup(text)) { toast("That file isn't a Cycle backup.", 'warn'); return null; }
  for (let attempt = 0; attempt < 5; attempt++) {
    const pw = await passwordSheet({
      title: 'Backup password',
      text: attempt ? 'That password didn\'t work. Try again.' : 'Enter the password used when this backup was created.',
      label: 'Unlock backup',
    });
    if (!pw) return null;
    try {
      const data = await openBackup(pw, text);
      if (!Array.isArray(data.periods)) throw new Error('bad');
      return normalise(data);
    } catch (e) {
      if (!(e instanceof WrongSecret)) { toast("That backup couldn't be read.", 'warn'); return null; }
    }
  }
  return null;
}

// ---------- App badge ----------

async function enableBadge() {
  if (!('setAppBadge' in navigator)) {
    toast(isIOS && !isStandalone()
      ? 'Badges only work once Cycle is added to the Home Screen.'
      : "This browser doesn't support app badges.", 'warn');
    return false;
  }
  if ('Notification' in window && Notification.permission !== 'granted') {
    const res = await Notification.requestPermission();
    if (res !== 'granted') {
      toast('Badges need notification permission. You can allow it in Settings › Notifications › Cycle.', 'warn');
      return false;
    }
  }
  return true;
}

function updateBadge(ctx) {
  if (!('setAppBadge' in navigator)) return;
  if (!S.data.settings.badge) { navigator.clearAppBadge().catch(() => {}); return; }
  const { cur, stats } = ctx;
  let show = false;
  if (cur) {
    if (cur.staleOpen) show = true;
    else if (cur.openPeriod && cur.cycleDay >= stats.periodLength) show = true;
    else if (!cur.periodDay && cur.daysToRangeStart <= 2) show = true;
  }
  (show ? navigator.setAppBadge(1) : navigator.clearAppBadge()).catch(() => {});
}

// ---------- Auto-lock and app-switcher privacy ----------

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    S.hiddenAt = Date.now();
    if (S.data) document.body.classList.add('obscured');
  } else {
    document.body.classList.remove('obscured');
    if (S.data && S.hiddenAt && Date.now() - S.hiddenAt > AUTO_LOCK_MS) showLock();
    else if (S.data) render(); // the date may have changed
    S.hiddenAt = null;
  }
});

boot();
