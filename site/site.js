// The Monetra website. It has no server and no copy of anyone's orders: when
// the extension is installed in this browser, its site bridge
// (src/bridge/site-bridge.js) answers this page with your orders and the page
// draws them here. Without the extension, or with the website switched off in
// Settings, the same pieces show made-up sample data, labelled as such.

import { APPS, categoryOf, appById } from '../src/shared/apps.js';
import { ICONS } from '../src/shared/icons.js';
import { generateSample } from '../src/shared/sample.js';
import { isVoid } from '../src/shared/orders.js';
import { periodRange, inRange, summary, groupSum, byDay, monthSeries, habit } from '../src/shared/analytics.js';
import { esc, inr, inrShort, pct, plural, ago, date, MONTHS_LONG } from '../src/shared/format.js';
import { heatmap, line } from '../src/app/charts.js';
import { installTooltips } from '../src/app/ui.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SVG_NS = 'http://www.w3.org/2000/svg';

// ------------------------------------------------------------ pill bar, menu
const menuB = $('#menu-b'), sheet = $('#sheet');
function setMenu(open) {
  menuB.setAttribute('aria-expanded', String(open));
  sheet.hidden = !open;
}
menuB.addEventListener('click', () => setMenu(sheet.hidden));
sheet.addEventListener('click', (e) => e.target.closest('a') && setMenu(false));
addEventListener('keydown', (e) => e.key === 'Escape' && setMenu(false));
addEventListener('click', (e) => !sheet.hidden && !e.target.closest('.pillbar') && setMenu(false));
addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 24), { passive: true });

// ------------------------------------------------------------ icons, ticker
$$('[data-icon]').forEach((el) => { el.innerHTML = ICONS[el.dataset.icon] || ''; });
// Real app icons live in site/logos/<id>.png; they only say which apps Monetra
// can read (see the footer note). Anything without one falls back to a tile.
const LOGOS = new Set(['swiggy', 'instamart', 'zomato', 'amazon', 'flipkart', 'blinkit', 'zepto', 'jiomart', 'myntra']);
const tile = (a, size = '') => LOGOS.has(a.id)
  ? `<img class="logo ${size}" src="logos/${a.id}.png" alt="" width="64" height="64" loading="lazy" decoding="async" />`
  : `<span class="tile ${size}" style="--c:${a.color}" aria-hidden="true">${esc(a.mono)}</span>`;
const strip = [APPS[0], { id: 'instamart', name: 'Instamart', mono: 'I', color: '#5ac85a' }, ...APPS.slice(1)]
  .map((a) => `<li>${tile(a, 'lg')}<span>${esc(a.name)}</span></li>`).join('');
$('#apps').innerHTML = strip + strip.replace(/<li>/g, '<li aria-hidden="true">');
$('#win-rail').innerHTML = '<span class="on"></span><span></span><span></span><span></span>';
installTooltips($('#tip'));

// ------------------------------------------------------------- tilt + glare
const scene = $('.scene'), tilt = $('#tilt');
if (!calm && matchMedia('(pointer: fine)').matches) {
  scene.addEventListener('pointermove', (e) => {
    const r = scene.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    tilt.style.setProperty('--ry', `${(x * 14 - 6).toFixed(2)}deg`);
    tilt.style.setProperty('--rx', `${(-y * 10 + 3).toFixed(2)}deg`);
    tilt.style.setProperty('--gx', `${(x + 0.5) * 100}%`);
    tilt.style.setProperty('--gy', `${(y + 0.5) * 100}%`);
  });
  scene.addEventListener('pointerleave', () => ['--rx', '--ry', '--gx', '--gy'].forEach((p) => tilt.style.removeProperty(p)));
}

// --------------------------------------------------------- reveal on scroll
const reveal = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); }
}, { rootMargin: '0px 0px -10% 0px' });
$$('.sect-head, .show .copy, .show .vis, .also li, .steps li, .sb, .rights, .acc details, .close .spot').forEach((el, i) => {
  el.classList.add('rv');
  el.style.transitionDelay = `${(i % 3) * 70}ms`;
  reveal.observe(el);
});

// the step you are reading fills in
const stepObserver = new IntersectionObserver((entries) => {
  for (const e of entries) e.target.classList.toggle('on', e.isIntersecting);
}, { rootMargin: '-40% 0px -40% 0px' });
$$('.steps li').forEach((li) => stepObserver.observe(li));

// ------------------------------------------------------ accordion, smoothly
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

// ---------------------------------------------------------------- count-up
function countUp(el, to, { prefix = '', dur = 1400, onStep } = {}) {
  const set = (v) => { el.textContent = prefix + Math.round(v).toLocaleString('en-IN'); onStep?.(v); };
  if (calm) return set(to);
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, Math.max(0, (t - t0) / dur));
    set(to * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
/** Run fn once, when el first scrolls into view (or now, if not animating). */
function whenSeen(el, fn, animate = true) {
  if (!animate || calm) return fn();
  new IntersectionObserver((es, o) => { if (es.some((e) => e.isIntersecting)) { o.disconnect(); fn(); } }, { threshold: 0.35 }).observe(el);
}

// --------------------------------------------- ask the extension (if any)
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
  if (e.source === window && e.data?.source === 'monetra-ext' && e.data.type === 'data' && current?.mode === 'live') {
    current = { mode: 'live', ...e.data };
    draw({ animate: false });
  }
});

/** Sample orders all belong to the "sample" app; spread them over real apps
 *  of the same kind so the flow has something to draw. Labelled as sample. */
const SAMPLE_APPS = { Food: ['zomato', 'swiggy'], Groceries: ['zepto', 'blinkit'], Shopping: ['amazon', 'flipkart'], Fashion: ['myntra'] };
function spreadSample(orders) {
  return orders.map((o, i) => {
    const pool = SAMPLE_APPS[o.category] || ['amazon'];
    return { ...o, app: pool[i % pool.length] };
  });
}

// ---------------------------------------------------------------- the flow
/** Apps on the left, one line each running into the total on the right. */
function flowSvg(rows, H) {
  const W = 1000, x0 = 0, x1 = W, cy = H / 2;
  const paths = rows.map((r, i) => {
    const y = (i + 0.5) * (H / rows.length);
    const d = `M${x0},${y} C${x0 + 460},${y} ${x1 - 420},${cy} ${x1},${cy}`;
    return `<path class="fl-line" d="${d}" stroke="url(#fg${i})"/><path class="fl-run" d="${d}" style="animation-delay:${-i * 0.7}s"/>
      <linearGradient id="fg${i}" gradientUnits="userSpaceOnUse" x1="${x0}" x2="${x1}" y1="0" y2="0"><stop offset="0" stop-color="${r.color}"/><stop offset="1" stop-color="rgba(255,255,255,.5)"/></linearGradient>`;
  }).join('');
  return `<svg class="fl-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>`;
}

// --------------------------------------------------------------------- draw
function draw({ animate = true } = {}) {
  const live = current.mode === 'live' && current.orders.length > 0;
  const all = live ? current.orders : spreadSample(generateSample());
  const range = periodRange('year');
  let list = inRange(all, range);
  let phrase = range.phrase;
  if (!list.length) { list = all; phrase = 'so far'; }
  const sum = summary(list);
  const cats = groupSum(list, (o) => o.category);
  const apps = groupSum(list, (o) => o.app).filter((a) => appById(a.key) && !appById(a.key).sample);
  const series = monthSeries(list, range.from, range.to);
  const year = range.year;
  const days = byDay(all.filter((o) => new Date(o.at).getFullYear() === year));
  const sampleNote = 'Sample figures. Yours appear once you connect an app.';

  // ---- hero window: the number, and your money branching into kinds
  const appsOn = live ? Object.entries(current.connections).filter(([id, c]) => c.connected && id !== 'sample').length : apps.length;
  const top3 = cats.slice(0, 3);
  const nodeY = (i) => 18 + i * 32; // % of the map's height
  $('#win-content').innerHTML = `
    <p class="wc-num"><span class="cur">₹</span><span id="odo">0</span></p>
    <p class="wc-sub">Spent online ${esc(phrase)}</p>
    <div class="mind">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${top3.map((c, i) =>
        `<path d="M24,50 C40,50 36,${nodeY(i)} 52,${nodeY(i)}" stroke="${categoryOf(c.key).color}"/><path class="tail" d="M78,${nodeY(i)} H100"/>`).join('')}</svg>
      <span class="root">Your money</span>
      ${top3.map((c, i) => `<span class="leaf" style="top:${nodeY(i)}%;--c:${categoryOf(c.key).color}" data-tip="${esc(inr(c.net))}" data-sub="${esc(c.key)} · ${esc(phrase)}">${esc(c.key)}</span>`).join('')}
    </div>`;
  $('#win-cap').textContent = live
    ? `From Monetra in this browser · updated ${ago(Math.max(0, ...Object.values(current.connections).map((c) => c.lastSync || 0)))}`
    : sampleNote;
  const odo = $('#odo');
  if (animate) countUp(odo, sum.spent); else odo.textContent = Math.round(sum.spent).toLocaleString('en-IN');
  $('#float-1').textContent = `${plural(appsOn, 'app')} connected`;
  $('#float-2').textContent = plural(sum.orders, 'order');

  // ---- where it goes: apps flowing into the total
  const rows = apps.slice(0, 6).map((a) => ({ ...appById(a.key), net: a.net, count: a.count }));
  const H = Math.max(rows.length, 1) * 104;
  $('#where-lede').innerHTML = live
    ? 'Drawn from the Monetra extension in this browser, just now. Nothing was uploaded.'
    : current.mode === 'off'
      ? 'Monetra is installed, but showing your spending here is switched off in its Settings. These are sample figures.'
      : 'Food, groceries, shopping. Monetra pulls your orders from each app and adds them up, so you can see which apps and which habits take your money. These are sample figures.';
  $('#flow').style.setProperty('--h', `${H}px`);
  $('#flow').innerHTML = `
    <ul class="fl-apps">${rows.map((r) => `<li data-tip="${esc(inr(r.net))}" data-sub="${esc(plural(r.count, 'order'))}"><span class="fl-dot" style="--c:${r.color}">${tile(r)}</span><span>${esc(r.name)}</span></li>`).join('')}</ul>
    ${flowSvg(rows, H)}
    <div class="fl-total"><b class="wc-num"><span id="fl-num">₹0</span></b><span>spent online ${esc(phrase)}</span><small>across ${plural(apps.length, 'app')}</small></div>`;
  const flNum = $('#fl-num');
  whenSeen($('#flow'), () => countUp(flNum, sum.spent, { prefix: '₹' }), animate);

  // ---- SpendMap
  $('#vis-heat').innerHTML = heatmap(days, year);

  // ---- the pile: three most recent orders
  const recent = all.filter((o) => !isVoid(o)).sort((a, b) => b.at - a.at).slice(0, 3);
  $('#pile').innerHTML = recent.map((o, i) => {
    const app = appById(o.app);
    const items = o.items.map((it) => (it.qty > 1 ? `${it.qty}× ${it.name}` : it.name)).join(', ') || o.store;
    return `<span class="slip s${i + 1}" style="--c:${app?.color || 'var(--hair-hi)'}">
      <header>${app ? tile(app, 'sm') : ''}<b>${esc(app?.name || o.store)}</b><small>${date(o.at)}</small></header>
      <span class="it">${esc(items)}</span>
      <span class="am"><span class="faint small">${esc(o.payment)}</span><b>${inr(o.net)}</b></span>
    </span>`;
  }).join('');

  // ---- SpendFlow: the line, plus a sentence about your habits
  const h = habit(list);
  const latest = series[series.length - 1];
  const prev = series.slice(0, -1).filter((m) => m.net > 0);
  const avg = prev.length ? prev.reduce((t, m) => t + m.net, 0) / prev.length : 0;
  const insight = [
    h ? `You usually order on <b>${esc(h.phrase)}</b>.` : '',
    latest && avg ? `${MONTHS_LONG[latest.m]} is ${latest.net >= avg ? `<b>${pct(latest.net - avg, avg)} above</b>` : `<b>${pct(avg - latest.net, avg)} below</b>`} your monthly average of ${inrShort(avg)}.` : '',
  ].filter(Boolean).join(' ');
  $('#vis-line').innerHTML = `<div class="line-wrap">${line(series.map((m) => ({ label: m.label, value: m.net, sub: `${MONTHS_LONG[m.m]} ${m.y} · ${plural(m.count, 'order')}` })), { height: 240 })}</div>
    ${insight ? `<p class="insight">${insight}</p>` : ''}`;

  // ---- step 3: orders filling in
  const total = Math.max(sum.all, 1), R = 52, C = 2 * Math.PI * R;
  $('#fillring').innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="track-c" cx="60" cy="60" r="${R}"/><circle class="arc" cx="60" cy="60" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>
    <div class="ringnum"><b id="ring-n">0</b><span>of ${total.toLocaleString('en-IN')}</span></div>`;
  const arc = $('#fillring .arc'), ringN = $('#ring-n');
  whenSeen($('#fillring'), () => countUp(ringN, total, { dur: 2200, onStep: (v) => { arc.style.strokeDashoffset = C * (1 - v / total); } }), animate);
}

// the pile fans out on tap
$('#pile').addEventListener('click', (e) => {
  const p = e.currentTarget;
  p.setAttribute('aria-pressed', String(p.getAttribute('aria-pressed') !== 'true'));
});

// --------------------------------------------------------------- store link
// Set STORE_URL once the listing is live; until then the button explains.
const STORE_URL = '';
if (STORE_URL) {
  $('#store-link').href = STORE_URL;
  $('#store-note').hidden = true;
  $$('[data-cta]').forEach((a) => { a.href = STORE_URL; });
}

current = await askExtension();
if (current.mode !== 'none') {
  $$('[data-cta]').forEach((a) => { a.textContent = 'See your spending'; a.href = '#where'; });
}
draw();
