// The Monetra website. It has no server and no copy of anyone's orders: when
// the extension is installed in this browser, its site bridge
// (src/bridge/site-bridge.js) answers this page with your orders and the page
// draws them here. Without the extension, or with the website switched off in
// Settings, the same pieces show made-up sample data, labelled as such.

import { APPS, categoryOf, appById } from '../src/shared/apps.js';
import { ICONS } from '../src/shared/icons.js';
import { generateSample } from '../src/shared/sample.js';
import { isVoid } from '../src/shared/orders.js';
import { periodRange, inRange, summary, groupSum, byDay, longestStreak, biggestDay, monthSeries, habit } from '../src/shared/analytics.js';
import { esc, inr, inrShort, num, pct, plural, ago, date, MONTHS, MONTHS_LONG } from '../src/shared/format.js';
import { heatmap, donut, line, bars } from '../src/app/charts.js';
import { installTooltips } from '../src/app/ui.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------------ theme
const themeBtns = $$('[data-theme-btn]');
function paintTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  for (const b of themeBtns) {
    b.innerHTML = dark ? ICONS.sun : ICONS.moon;
    b.ariaLabel = b.title = dark ? 'Switch to light' : 'Switch to dark';
  }
}
themeBtns.forEach((b) => b.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('monetra-site-theme', next); } catch {}
  paintTheme();
}));
paintTheme();

// ------------------------------------------------------------ notch bar
const bar = $('#notchbar'), island = $('#notch-m'), menuB = $('#menu-b'), sheet = $('#sheet');
const menuLabel = $('#menu-label'), chip = $('#notch-chip'), items = $('#notch-items');
const wide = matchMedia('(min-width: 1081px)');

function setMenu(open) {
  island.classList.toggle('open', open);
  bar.classList.toggle('menu-open', open);
  menuB.setAttribute('aria-expanded', String(open));
  sheet.inert = !open;
}
menuB.addEventListener('click', () => setMenu(!island.classList.contains('open')));
sheet.addEventListener('click', (e) => e.target.closest('a') && setMenu(false));
$('#scrim').addEventListener('click', () => setMenu(false));
addEventListener('keydown', (e) => e.key === 'Escape' && setMenu(false));
wide.addEventListener('change', () => { setMenu(false); placeChip(); });

// the sliding chip sits behind whichever link is active (desktop)
let chipReady = false;
function placeChip() {
  const a = items.querySelector('a.on');
  chip.style.opacity = a ? '1' : '0';
  if (!a || !a.offsetWidth) return;
  if (!chipReady) chip.style.transition = 'none';
  chip.style.setProperty('--x', `${a.offsetLeft}px`);
  chip.style.setProperty('--w', `${a.offsetWidth}px`);
  if (!chipReady) { chip.offsetWidth; chip.style.transition = ''; chipReady = true; }
}
addEventListener('resize', placeChip);
document.fonts?.ready.then(placeChip);

// the section you are reading lights up in the bar (and names the drop-down)
const navLinks = $$('.notch-items a, .nm-list a:not(.notch-cta)');
function setActive(hash) {
  let label = 'Menu';
  for (const a of navLinks) {
    const on = a.getAttribute('href') === hash;
    a.classList.toggle('on', on);
    on ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current');
    if (on) label = a.textContent;
  }
  menuLabel.textContent = label;
  placeChip();
}
const navObserver = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) setActive(`#${e.target.id}`);
}, { rootMargin: '-45% 0px -50% 0px' });
$$('main section[id]').forEach((s) => navObserver.observe(s));

// ------------------------------------------------------- icons, ticker
$$('[data-icon]').forEach((el) => { el.innerHTML = ICONS[el.dataset.icon] || ''; });
// Real app logos live in site/logos (website only; the extension ships none).
const LOGOS = new Set(['swiggy', 'instamart', 'zomato', 'amazon', 'flipkart', 'blinkit', 'zepto', 'jiomart', 'myntra']);
const tile = (a, size = '') => LOGOS.has(a.id)
  ? `<span class="tile logo ${size}" aria-hidden="true"><img src="logos/${a.id}.png" alt="" width="128" height="128" loading="lazy" decoding="async" /></span>`
  : `<span class="tile ${size}" style="--c:${a.color}" aria-hidden="true">${esc(a.mono)}</span>`;
const strip = [APPS[0], { id: 'instamart', name: 'Instamart', mono: 'I', color: '#5ac85a' }, ...APPS.slice(1)]
  .map((a) => `<li>${tile(a)}<span>${esc(a.name)}</span></li>`).join('');
$('#apps').innerHTML = strip + strip.replace(/<li>/g, '<li aria-hidden="true">');
$('#win-rail').innerHTML = ['pocket', 'orders', 'connections', 'settings'].map((k, i) => `<span class="${i ? '' : 'on'}">${ICONS[k]}</span>`).join('');
installTooltips($('#tip'));

// -------------------------------------------------------- tilt + glare
const scene = $('.scene'), tilt = $('#tilt');
if (!calm && matchMedia('(pointer: fine)').matches) {
  scene.addEventListener('pointermove', (e) => {
    const r = scene.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    tilt.style.setProperty('--ry', `${(x * 14 - 4).toFixed(2)}deg`);
    tilt.style.setProperty('--rx', `${(-y * 10 + 2).toFixed(2)}deg`);
    tilt.style.setProperty('--gx', `${(x + 0.5) * 100}%`);
    tilt.style.setProperty('--gy', `${(y + 0.5) * 100}%`);
  });
  scene.addEventListener('pointerleave', () => ['--rx', '--ry', '--gx', '--gy'].forEach((p) => tilt.style.removeProperty(p)));
}

// ------------------------------------------------ band: words light up
const band = $('#band-text');
(function splitWords(node) {
  for (const child of [...node.childNodes]) {
    if (child.nodeType === 3) {
      const frag = document.createDocumentFragment();
      child.textContent.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) frag.append(part);
        else frag.append(Object.assign(document.createElement('span'), { className: 'w', textContent: part }));
      });
      child.replaceWith(frag);
    } else splitWords(child);
  }
})(band);
const words = $$('#band-text .w');
function lightBand() {
  const r = band.getBoundingClientRect();
  const p = Math.min(1, Math.max(0, (innerHeight * 0.85 - r.top) / (innerHeight * 0.5)));
  words.forEach((w, i) => w.classList.toggle('lit', calm || i < Math.round(p * words.length)));
}
addEventListener('scroll', lightBand, { passive: true });
lightBand();

// ------------------------------------------------ animated content
// A vanilla port of reactbits.dev/animations/animated-content: content slides
// in from `distance` px along one axis, fading, scaling and de-blurring into
// place once it scrolls into view. Per element, via data-ac-* attributes:
//   direction  vertical | horizontal      (default vertical)
//   reverse    present = come from -distance instead of +distance
//   distance   px                          (default 100)
//   duration   seconds                     (default 0.8)
//   ease       any CSS easing              (default power3.out)
//   opacity    starting opacity            (default 0)
//   scale      starting scale              (default 1)
//   blur       starting blur in px         (default 0)
//   delay      seconds
//   threshold  0..1 of the element visible before it fires (default 0.1)
const AC_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'; // easeOutQuint: soft landing
const acPlay = (el) => {
  const d = el.dataset, n = (k, f) => (d[k] === undefined || d[k] === '' ? f : parseFloat(d[k]));
  const off = (n('acDistance', 100)) * (d.acReverse !== undefined ? -1 : 1);
  const axis = d.acDirection === 'horizontal' ? 'X' : 'Y';
  const s = n('acScale', 1), b = n('acBlur', 0), o = n('acOpacity', 0);
  const from = { opacity: o, transform: `translate3d(${axis === 'X' ? off : 0}px, ${axis === 'Y' ? off : 0}px, 0) scale(${s})` };
  const to = { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' };
  if (b) { from.filter = `blur(${b}px)`; to.filter = 'blur(0px)'; } // opt-in: blur repaints every frame, so it's off by default
  el.classList.add('in');
  const anim = el.animate([from, to], { duration: n('acDuration', 0.9) * 1000, delay: n('acDelay', 0) * 1000, easing: d.acEase || AC_EASE, fill: 'backwards' });
  // fill:'backwards' holds the start frame during the delay, then lets go,
  // so nothing lingers on the element and the hover effects stay in charge
  el.style.opacity = '';
  anim.onfinish = anim.oncancel = () => el.classList.remove('ac');
};
const acObservers = new Map();
const acWatch = (el) => {
  const t = parseFloat(el.dataset.acThreshold ?? 0.1);
  if (!acObservers.has(t)) acObservers.set(t, new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { acObservers.get(t).unobserve(e.target); acPlay(e.target); }
  }, { threshold: t }));
  acObservers.get(t).observe(el);
};
const AC = [
  ['.sect-head', { acDistance: 40, acDuration: 0.9 }],
  ['.show .copy', { acDirection: 'horizontal', acDistance: 48, acReverse: '' }],
  ['.show.rev .copy', { acDirection: 'horizontal', acDistance: 48 }],
  ['.show .vis', { acDirection: 'horizontal', acDistance: 48, acScale: 0.97 }],
  ['.show.rev .vis', { acDirection: 'horizontal', acDistance: 48, acReverse: '', acScale: 0.97 }],
  ['.also li, .steps li', { acDistance: 36, acScale: 0.97, acDuration: 0.9 }],
  ['.acc details', { acDistance: 24, acDuration: 0.8 }],
  ['.privacy-sec .head', { acDistance: 36 }],
  ['.close', { acDistance: 56, acScale: 0.98, acDuration: 1.1 }],
];
const acSeen = new Set();
AC.forEach(([sel, opts]) => $$(sel).forEach((el) => {
  // the last matching rule wins ('.show.rev' is listed after '.show', so it overrides)
  Object.keys(el.dataset).filter((k) => k.startsWith('ac')).forEach((k) => delete el.dataset[k]);
  Object.assign(el.dataset, opts);
  acSeen.add(el);
}));
[...acSeen].forEach((el, i) => {
  if (calm) return;
  if (el.dataset.acDelay === undefined) el.dataset.acDelay = ((i % 3) * 0.06).toFixed(2);
  el.classList.add('ac');
  acWatch(el);
});

// ------------------------------------------------- accordion, smoothly
$$('.acc details').forEach((d) => {
  const s = d.querySelector('summary'), body = d.querySelector('.ap');
  s.addEventListener('click', (e) => {
    if (calm) return;
    e.preventDefault();
    if (d.open) {
      body.animate([{ height: `${body.offsetHeight}px` }, { height: '0px' }], { duration: 220, easing: 'ease-out' }).onfinish = () => { d.open = false; };
    } else {
      d.open = true;
      body.animate([{ height: '0px' }, { height: `${body.offsetHeight}px` }], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
  });
});

// ------------------------------------------------------------ count-up
function countUp(el, to, { prefix = '', dur = 1400 } = {}) {
  if (calm) { el.textContent = prefix + Math.round(to).toLocaleString('en-IN'); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, Math.max(0, (t - t0) / dur));
    const v = to * (1 - Math.pow(1 - k, 3));
    el.textContent = prefix + Math.round(v).toLocaleString('en-IN');
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ------------------------------------------------ ask the extension (if any)
/**
 * Resolves { mode: 'live', orders, connections, version } when the extension
 * shares data, { mode: 'off', version } when it is installed but the website
 * is switched off, or { mode: 'none' } without it.
 */
function askExtension(timeout = 900) {
  return new Promise((resolve) => {
    let installed = null;
    const done = (v) => { removeEventListener('message', on); clearTimeout(t); resolve(v); };
    function on(e) {
      if (e.source !== window || e.data?.source !== 'monetra-ext') return;
      if (e.data.type === 'data') return done({ mode: 'live', ...e.data });
      if (e.data.type === 'hello') {
        installed = e.data;
        if (!e.data.allowed) return done({ mode: 'off', version: e.data.version });
        postMessage({ source: 'monetra-site', type: 'get' }, location.origin);
      }
    }
    addEventListener('message', on);
    const t = setTimeout(() => done(installed ? { mode: 'off', version: installed.version } : { mode: 'none' }), timeout);
    postMessage({ source: 'monetra-site', type: 'hello' }, location.origin);
  });
}

let current = null;
// later pushes (a sync finishing while the page is open) redraw in place
addEventListener('message', (e) => {
  // (also when sharing was off and has just been switched back on)
  if (e.source === window && e.data?.source === 'monetra-ext' && e.data.type === 'data' && current) {
    current = { mode: 'live', ...e.data };
    draw({ animate: false });
  } else if (e.source === window && e.data?.source === 'monetra-ext' && e.data.type === 'hello' && !e.data.allowed && current?.mode === 'live') {
    // sharing switched off while the page is open: take your data off screen
    current = { mode: 'off', version: e.data.version };
    draw({ animate: false });
  }
});

// ------------------------------------------------------------------- draw
function draw({ animate = true } = {}) {
  const live = current.mode === 'live' && current.orders.length > 0;
  const all = live ? current.orders : generateSample();
  const range = periodRange('year');
  let list = inRange(all, range);
  let phrase = range.phrase;
  if (!list.length) { list = all; phrase = 'so far'; }
  const sum = summary(list);
  const cats = groupSum(list, (o) => o.category);
  const apps = groupSum(list, (o) => o.app);
  const series = monthSeries(list, range.from, range.to);
  const year = range.year;
  const yearOrders = all.filter((o) => new Date(o.at).getFullYear() === year);
  const days = byDay(yearOrders);
  const big = biggestDay(days);
  const bigDate = big ? new Date(big.day + 'T12:00:00') : null;
  const streak = longestStreak(days);

  // ---- hero window
  const appsOn = live ? Object.entries(current.connections).filter(([id, c]) => c.connected && id !== 'sample').length : 0;
  $('#win-content').innerHTML = `
    <div class="wc-top"><span>Spent online ${esc(phrase)}</span><span class="chip ${live ? 'ok' : 'plain'}">${live ? 'Your data' : 'Sample'}</span></div>
    <p class="wc-num"><span class="cur">₹</span><span id="odo">0</span></p>
    <p class="wc-sub">${live ? `${plural(appsOn, 'app')} connected · ` : ''}${plural(sum.orders, 'order')}</p>
    <div class="wc-bars">${bars(series.map((m) => ({ label: m.label[0], value: m.net, sub: `${MONTHS_LONG[m.m]} · ${plural(m.count, 'order')}` })), { height: 150 })}</div>
    <p class="wc-cap">${live ? `From Monetra in this browser · updated ${ago(Math.max(0, ...Object.values(current.connections).map((c) => c.lastSync || 0)))}` : 'Sample figures. Yours appear once you connect an app.'}</p>`;
  const odo = $('#odo');
  if (animate) countUp(odo, sum.spent); else odo.textContent = Math.round(sum.spent).toLocaleString('en-IN');
  $('#float-1').innerHTML = `<span class="ic">${ICONS.refund}</span><span>Refund Radar<br /><b class="mint">${inrShort(sum.refunded)} back</b></span>`;
  const topApp = apps[0] && appById(apps[0].key);
  $('#float-2').innerHTML = topApp ? `${topApp.sample ? `<span class="ic">${ICONS.sparkle}</span>` : tile(topApp)}<span>${esc(topApp.sample ? 'Sample data' : topApp.name)}<br /><b>${plural(apps[0].count, 'order')}</b></span>` : '';

  // ---- SpendMap show row
  $('#vis-heat').innerHTML = `
    <div class="heat-stats">
      <div class="kv"><span>Days you spent</span><b>${num(days.size)}</b></div>
      <div class="kv"><span>Longest streak</span><b>${plural(streak, 'day')}</b></div>
      <div class="kv"><span>Biggest day</span><b>${big ? inrShort(big.net) : '—'}${bigDate ? ` <small>${bigDate.getDate()} ${MONTHS[bigDate.getMonth()]}</small>` : ''}</b></div>
    </div>${heatmap(days, year)}`;

  // ---- the pile: three most recent orders
  const recent = all.filter((o) => !isVoid(o)).sort((a, b) => b.at - a.at).slice(0, 3);
  const FOODS = [
    [/biryani/i, 'biryani'], [/roll/i, 'roll'], [/dosa|idli|pongal/i, 'dosa'], [/momo|thukpa/i, 'momos'],
    [/coffee|pantry/i, 'coffee'], [/bowl|salad|juice/i, 'bowl'], [/paneer|thali|masala|eats/i, 'paneer'], [/jamun|meetha|sweet/i, 'jamun'],
  ];
  const foodOf = (o, items) => { const hay = `${o.store} ${items}`; const f = FOODS.find(([re]) => re.test(hay)); return f && f[1]; };
  $('#pile').innerHTML = recent.map((o, i) => {
    const app = appById(o.app);
    const items = o.items.map((it) => (it.qty > 1 ? `${it.qty}× ${it.name}` : it.name)).join(', ') || o.store;
    return `<span class="slip s${i + 1}">
      <header>${foodOf(o, items) ? `<img class="food" src="food/${foodOf(o, items)}.jpg" alt="" width="44" height="44" loading="lazy" />` : app ? (app.sample ? '<span class="tile sm sample"></span>' : tile(app, 'sm')) : ''}<b>${esc(o.store)}</b><small>${date(o.at)}</small></header>
      <span class="it">${esc(items)}</span>
      <span class="am"><span class="faint small">${esc(o.payment)}</span><b>${inr(o.net)}</b></span>
    </span>`;
  }).join('');

  // ---- ring: biggest kind of spending
  const top = cats[0];
  const share = top ? top.net / (sum.spent || 1) : 0;
  const R = 89, C = 2 * Math.PI * R;
  const h = habit(list);
  const latest = series[series.length - 1];
  const prev = series.slice(0, -1).filter((m) => m.net > 0);
  const avg = prev.length ? prev.reduce((t, m) => t + m.net, 0) / prev.length : 0;
  const insight = [
    h ? `You usually order on <b>${esc(h.phrase)}</b>.` : '',
    latest && avg ? `${MONTHS_LONG[latest.m]} is ${latest.net >= avg ? `<b>${pct(latest.net - avg, avg)} above</b>` : `<b>${pct(avg - latest.net, avg)} below</b>`} your monthly average of ${inrShort(avg)}.` : '',
  ].filter(Boolean).join(' ');
  $('#vis-ring').innerHTML = `
    <div class="ringwrap">
      <svg viewBox="0 0 220 220" aria-hidden="true"><circle class="track-c" cx="110" cy="110" r="${R}"/>
        <circle class="arc" cx="110" cy="110" r="${R}" stroke="${top ? categoryOf(top.key).color : 'var(--accent)'}" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-to="${C * (1 - share)}"/></svg>
      <div class="ringnum"><b>${Math.round(share * 100)}%</b><span>on ${esc(top?.key || '—').toLowerCase()}</span></div>
    </div>
    <div class="ring-copy">
      <p class="insight">${insight || 'A few more orders and Monetra will spot your habits.'}</p>
      <ul class="legend">${cats.slice(0, 4).map((c) => `<li><span class="sw" style="background:${categoryOf(c.key).color}"></span>${esc(c.key)}<b>${inrShort(c.net)}</b></li>`).join('')}</ul>
    </div>`;
  const arc = $('#vis-ring .arc');
  const fill = () => requestAnimationFrame(() => { arc.style.strokeDashoffset = arc.dataset.to; });
  if (!animate || calm) fill();
  else new IntersectionObserver((es, o) => { if (es.some((e) => e.isIntersecting)) { fill(); o.disconnect(); } }, { threshold: 0.4 }).observe(arc);

  // ---- your spending
  $('#yours-title').textContent = live ? 'Here’s where your money went.' : 'Every order, one clear picture.';
  $('#yours-lede').innerHTML = live
    ? 'Drawn from the Monetra extension in this browser, just now. Nothing was uploaded. <a href="#privacy">How this works</a>'
    : current.mode === 'off'
      ? 'Monetra is installed, but showing your spending on this website is switched off in its Settings. Below is sample data.'
      : 'This is sample data. Install Monetra and connect an app, and your own spending appears right here, drawn from the extension in this browser. Nothing is uploaded.';

  $('#yours-body').innerHTML = `
    <div class="tiles4">
      <div class="stat-tile"><span class="cap">Spent ${esc(phrase)}</span><b>${inrShort(sum.spent)}</b></div>
      <div class="stat-tile"><span class="cap">Orders</span><b>${num(sum.orders)}</b><span class="tiles-apps">Average ${inr(sum.avg)}</span></div>
      <div class="stat-tile"><span class="cap">Refund Radar</span><b>${inrShort(sum.refunded)}</b><span class="tiles-apps">${plural(sum.refundOrders, 'order')} refunded</span></div>
      <div class="stat-tile"><span class="cap">Apps</span><b>${num(sum.apps)}</b><span class="tiles-apps">${apps.map((a) => appById(a.key)?.name).filter(Boolean).map(esc).join(' · ')}</span></div>
    </div>
    <div class="yours-grid">
      <section class="card where-card">
        <span class="cap"><span class="ic">${ICONS.clock}</span>Where It Goes</span>
        <div class="where">
          <div class="donut-wrap">${donut(cats.map((c) => ({ label: c.key, value: c.net, color: categoryOf(c.key).color })))}<div class="donut-c"><b>${inrShort(sum.spent)}</b><span>${esc(phrase)}</span></div></div>
          <ul class="legend">${cats.map((c) => `<li><span class="sw" style="background:${categoryOf(c.key).color}"></span>${esc(c.key)}<b>${inrShort(c.net)}</b></li>`).join('')}</ul>
        </div>
      </section>
      <section class="card trend-card">
        <span class="cap"><span class="ic">${ICONS.trend}</span>SpendFlow</span>
        <p class="insight">${insight || 'A few more orders and Monetra will spot your habits.'}</p>
        <div class="line-wrap">${line(series.map((m) => ({ label: m.label, value: m.net, sub: `${MONTHS_LONG[m.m]} ${m.y} · ${plural(m.count, 'order')}` })))}</div>
      </section>
    </div>`;
}

// hovering the pile pops every card open, each in its own random direction
$('#pile').addEventListener('pointerenter', () => {
  const base = Math.random() * Math.PI * 2;
  const order = [0, 1, 2].sort(() => Math.random() - 0.5);
  $$('#pile .slip').forEach((slip, i) => {
    const a = base + (order[i] * Math.PI * 2) / 3 + (Math.random() - 0.5) * 0.5, d = 0.85 + Math.random() * 0.35;
    slip.style.setProperty('--px', `${Math.round(Math.cos(a) * 130 * d)}px`);
    slip.style.setProperty('--py', `${Math.round(Math.sin(a) * 105 * d)}px`);
    slip.style.setProperty('--pr', `${Math.round((Math.random() - 0.5) * 18)}deg`);
  });
});

// the pile fans out on tap
$('#pile').addEventListener('click', (e) => {
  const p = e.currentTarget;
  p.setAttribute('aria-pressed', String(p.getAttribute('aria-pressed') !== 'true'));
});

// ------------------------------------------------------------ store link
// Set STORE_URL once the listing is live; until then the button explains.
const STORE_URL = '';
if (STORE_URL) {
  $('#store-link').href = STORE_URL;
  $('#store-note').hidden = true;
  $$('[data-cta]').forEach((a) => { a.href = STORE_URL; });
}

current = await askExtension();
if (current.mode !== 'none') {
  $$('[data-cta]').forEach((a) => { a.textContent = 'Open your spending'; a.href = '#yours'; });
}
draw();


// ------------------------------------------------- closing sheet of paper
// The sheet behind "Track smart. Spend wise." crumples while you hold it, and
// the headline, line, button and note are painted into the sheet's texture, so
// they crumple with it. The real elements stay in the page (transparent) for
// screen readers, text selection and the link. three.js and the port of React
// Bits' Paper Crumple load only when the section is about to scroll into view,
// and the sheet is rebuilt when the box is resized.
(function paperSheet() {
  const stage = $('#paper'), close = $('.close');
  if (!stage || !close || !window.IntersectionObserver) return;
  const INSET = 24; // the sheet sits this far inside the box on every side
  // the canvas reaches past the box so a crumpled, dragged sheet is never cut
  // off at its edge; it can't reach past the window sideways (no scrollbar)
  let padX = 0, padY = 0;

  const paperPhoto = new Image();
  const paperReady = new Promise((ok, no) => { paperPhoto.onload = ok; paperPhoto.onerror = no; paperPhoto.src = 'paper.jpg'; });

  // paint the plain sheet, then everything the section says, at k x CSS pixels
  function sheetImage(w, h, k) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    const x = c.getContext('2d');
    x.save();
    x.beginPath(); x.roundRect(0, 0, c.width, c.height, c.width * 0.03); x.clip();
    // crumpled-paper photo, turned on its side so the landscape sheet crops it less, cover-fitted
    const pw = paperPhoto.naturalHeight, ph = paperPhoto.naturalWidth;
    const s = Math.max(c.width / pw, c.height / ph);
    x.fillStyle = '#f1f1f1'; x.fillRect(0, 0, c.width, c.height);
    x.translate(c.width / 2, c.height / 2); x.rotate(-Math.PI / 2); x.scale(s, s);
    x.drawImage(paperPhoto, -paperPhoto.naturalWidth / 2, -paperPhoto.naturalHeight / 2);
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.restore();

    // the section's content, word by word, where the browser laid it out
    const o = stage.getBoundingClientRect();
    const ox = o.left + padX + INSET, oy = o.top + padY + INSET;
    const word = (el, color) => {
      const cs = getComputedStyle(el);
      x.font = `${cs.fontWeight} ${parseFloat(cs.fontSize) * k}px ${cs.fontFamily}`;
      x.letterSpacing = (parseFloat(cs.letterSpacing) || 0) * k + 'px';
      x.fillStyle = color; x.textBaseline = 'alphabetic';
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n; (n = tw.nextNode()); ) {
        const re = /\S+/g;
        for (let m; (m = re.exec(n.data)); ) {
          const r = document.createRange();
          r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
          const b = r.getBoundingClientRect();
          x.fillText(m[0], (b.left - ox) * k, (b.top - oy) * k + x.measureText('x').fontBoundingBoxAscent);
        }
      }
    };
    const spot = close.querySelector('.spot');
    word(spot, '#111');
    const mint = spot.querySelector('.mint');
    if (mint) { // lilac underline under "Spend wise."
      const b = mint.getBoundingClientRect(), fs = parseFloat(getComputedStyle(mint).fontSize);
      const base = (b.top - oy) + fs * 0.98; // close to the baseline
      x.fillStyle = '#b693d4';
      x.fillRect((b.left - ox) * k, (base + fs * 0.08) * k, b.width * k, fs * 0.09 * k);
    }
    word(close.querySelector('.pair'), 'rgba(17, 17, 17, 0.7)');
    const btn = close.querySelector('.btn');
    const bb = btn.getBoundingClientRect();
    x.fillStyle = '#111';
    x.beginPath(); x.roundRect((bb.left - ox) * k, (bb.top - oy) * k, bb.width * k, bb.height * k, bb.height * k / 2); x.fill();
    word(btn, '#f6f3ec');
    const fine = close.querySelector('.fine');
    if (!fine.hidden) word(fine, 'rgba(17, 17, 17, 0.55)');
    return c.toDataURL('image/png');
  }

  let mod = null, handle = null, timer = 0, lastW = 0;
  async function build() {
    const box = close.getBoundingClientRect();
    if (!box.width || !box.height) return;
    lastW = Math.round(box.width);
    handle?.destroy();
    padY = 280;
    padX = Math.max(0, Math.min(280, Math.floor((document.documentElement.clientWidth - box.width) / 2)));
    stage.style.inset = `-${padY}px -${padX}px`;
    await Promise.all([document.fonts.ready, paperReady]);
    mod ||= await import('./crumple.js');
    const w = Math.round(box.width) - INSET * 2, h = Math.round(box.height) - INSET * 2;
    const k = Math.min(2, 2048 / w);
    handle = mod.mountPaperCrumple(stage, {
      src: sheetImage(w, h, k),
      alt: 'Track smart. Spend wise.',
      width: w, height: h,
      // React Bits "Paper Crumple" customize config
      releaseBehavior: 'restore', crumpleAmount: 0.85, crumpleDuration: 0.55, releaseDuration: 0.4,
      creaseStrength: 0.18, foldCount: 6, foldSharpness: 0.6, wrinkleDepth: 0.5,
      paperTexture: 0.08, roughness: 0.92, paperColor: '#ffffff',
      lightIntensity: 2.4, lightAngle: -35, shadow: true, shadowOpacity: 0.16,
      draggable: true, dragRotation: 10, dragRadius: 180, returnToOrigin: true,
      imageFit: 'contain', rotation: 0, seed: 7, detail: 64
    });
    close.classList.add('on-paper');
  }
  const fail = () => close.classList.remove('on-paper');

  new IntersectionObserver((entries, io) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    build().catch((e) => { console.error(e); fail(); });
    new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (Math.abs(close.clientWidth - lastW) > 8) build().catch((e) => { console.error(e); fail(); }); }, 250);
    }).observe(close);
  }, { rootMargin: '600px 0px' }).observe(stage);
})();
