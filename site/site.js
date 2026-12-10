// The Monetra website. It has no server and no copy of anyone's orders: when
// the extension is installed in this browser, its site bridge
// (src/bridge/site-bridge.js) answers this page with your orders and the page
// draws them here. Without the extension, or with the website switched off in
// Settings, the same charts show made-up sample data, labelled as such.

import { APPS } from '../src/shared/apps.js';
import { ICONS } from '../src/shared/icons.js';
import { generateSample } from '../src/shared/sample.js';
import { periodRange, inRange, summary, groupSum, byDay, longestStreak, biggestDay, monthSeries, habit } from '../src/shared/analytics.js';
import { categoryOf, appById } from '../src/shared/apps.js';
import { esc, inr, inrShort, num, pct, plural, ago, MONTHS, MONTHS_LONG } from '../src/shared/format.js';
import { heatmap, donut, line, bars } from '../src/app/charts.js';
import { installTooltips } from '../src/app/ui.js';

const $ = (s) => document.querySelector(s);

// ------------------------------------------------------------------ theme
const themeBtn = $('#theme');
function paintTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  themeBtn.innerHTML = dark ? ICONS.sun : ICONS.moon;
  themeBtn.ariaLabel = themeBtn.title = dark ? 'Switch to light' : 'Switch to dark';
}
themeBtn.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('monetra-site-theme', next); } catch {}
  paintTheme();
});
paintTheme();

// ------------------------------------------------------- icons, app strip
document.querySelectorAll('[data-icon]').forEach((el) => {
  const svg = ICONS[el.dataset.icon] || '';
  if (el.tagName === 'H3') el.insertAdjacentHTML('afterbegin', svg);
  else el.innerHTML = svg;
});

const tile = (a) => `<span class="tile" style="--c:${a.color}" aria-hidden="true">${esc(a.mono)}</span>`;
const strip = [...APPS.slice(0, 1), { name: 'Instamart', mono: 'I', color: '#5ac85a' }, ...APPS.slice(1)]
  .map((a) => `<li>${tile(a)}<span>${esc(a.name)}</span></li>`).join('');
$('#apps').innerHTML = strip + strip.replace(/<li>/g, '<li aria-hidden="true">');

installTooltips($('#tip'));

// ------------------------------------------------- ask the extension (if any)
/**
 * Resolves { mode: 'live', orders, connections, version } when the
 * extension shares data, { mode: 'off', version } when it is installed but
 * the website is switched off, or { mode: 'none' } without it.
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

// later pushes (a sync finishing while the page is open) redraw in place
addEventListener('message', (e) => {
  if (e.source === window && e.data?.source === 'monetra-ext' && e.data.type === 'data' && current?.mode === 'live') {
    current = { mode: 'live', ...e.data };
    draw();
  }
});

let current = null;

// ------------------------------------------------------------------- draw
function draw() {
  const live = current.mode === 'live' && current.orders.length > 0;
  const all = live ? current.orders : generateSample();
  const range = periodRange('year');
  let list = inRange(all, range);
  let phrase = range.phrase;
  if (!list.length) { list = all; phrase = 'so far'; }
  const sum = summary(list);
  const appsOn = live ? Object.entries(current.connections).filter(([id, c]) => c.connected && id !== 'sample').length : 0;

  // hero card
  const months = monthSeries(list, range.from, range.to);
  $('#hero-card').innerHTML = `
    <div class="hc-top"><span class="cap"><span class="ic">${ICONS.pocket}</span>Spent online ${esc(phrase)}</span>
      <span class="chip ${live ? 'ok' : 'plain'}">${live ? 'Your data' : 'Sample'}</span></div>
    <p class="hc-total"><span class="cur">₹</span>${inr(sum.spent).slice(1)}</p>
    <p class="hc-sub">${live ? `${plural(appsOn, 'app')} connected · ` : ''}${plural(sum.orders, 'order')}${sum.refunded ? ` · <span class="mint-ink">${inrShort(sum.refunded)} back</span>` : ''}</p>
    <div class="hc-bars">${bars(months.map((m) => ({ label: m.label[0], value: m.net, sub: `${MONTHS_LONG[m.m]} · ${plural(m.count, 'order')}` })), { height: 120 })}</div>
    <figcaption>${live ? `From Monetra in this browser · updated ${ago(Math.max(0, ...Object.values(current.connections).map((c) => c.lastSync || 0)))}` : 'Sample figures. Yours appear once you connect an app.'}</figcaption>`;

  // your spending
  $('#yours-title').textContent = live ? 'Here’s where your money went.' : 'Every order, one clear picture.';
  $('#yours-lede').innerHTML = live
    ? 'Drawn from the Monetra extension in this browser, just now. Nothing was uploaded. <a href="#privacy">How this works</a>'
    : current.mode === 'off'
      ? 'Monetra is installed, but showing your spending on this website is switched off in its Settings. Below is sample data.'
      : 'This is sample data. Install Monetra and connect an app, and your own spending appears right here, drawn from the extension in this browser. Nothing is uploaded.';

  const year = range.year;
  const yearOrders = all.filter((o) => new Date(o.at).getFullYear() === year);
  const days = byDay(yearOrders);
  const big = biggestDay(days);
  const bigDate = big ? new Date(big.day + 'T12:00:00') : null;
  const cats = groupSum(list, (o) => o.category);
  const apps = groupSum(list, (o) => o.app);
  const series = monthSeries(list, range.from, range.to);
  const h = habit(list);
  const latest = series[series.length - 1];
  const prev = series.slice(0, -1).filter((m) => m.net > 0);
  const avg = prev.length ? prev.reduce((t, m) => t + m.net, 0) / prev.length : 0;
  const insight = [
    h ? `You usually order on <b>${esc(h.phrase)}</b>.` : '',
    latest && avg ? `${MONTHS_LONG[latest.m]} is ${latest.net >= avg ? `<b>${pct(latest.net - avg, avg)} above</b>` : `<b>${pct(avg - latest.net, avg)} below</b>`} your monthly average of ${inrShort(avg)}.` : '',
  ].filter(Boolean).join(' ');

  $('#yours-body').innerHTML = `
    <div class="tiles4">
      <div class="stat-tile"><span class="cap">Spent ${esc(phrase)}</span><b>${inrShort(sum.spent)}</b></div>
      <div class="stat-tile"><span class="cap">Orders</span><b>${num(sum.orders)}</b><span class="tiles-apps">Average ${inr(sum.avg)}</span></div>
      <div class="stat-tile"><span class="cap">Refund Radar</span><b>${inrShort(sum.refunded)}</b><span class="tiles-apps">${plural(sum.refundOrders, 'order')} refunded</span></div>
      <div class="stat-tile"><span class="cap">Apps</span><b>${num(sum.apps)}</b><span class="tiles-apps">${apps.map((a) => appById(a.key)?.name).filter(Boolean).map(esc).join(' · ')}</span></div>
    </div>
    <section class="card heat-card">
      <span class="cap"><span class="ic">${ICONS.calendar}</span>SpendMap · ${year}</span>
      <div class="heat-top">
        <div class="kv"><span>Days you spent</span><b>${num(days.size)}</b></div>
        <div class="kv"><span>Longest streak</span><b>${plural(longestStreak(days), 'day')}</b></div>
        <div class="kv"><span>Biggest day</span><b>${big ? inr(big.net) : '—'}${bigDate ? ` <small>${bigDate.getDate()} ${MONTHS[bigDate.getMonth()]}</small>` : ''}</b></div>
      </div>
      <div class="heat-wrap">${heatmap(days, year)}</div>
    </section>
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

  $('#art-heat').innerHTML = heatmap(byDay(generateSample().filter((o) => new Date(o.at).getFullYear() === year)), year);
}

// ------------------------------------------------------------ store link
// Set STORE_URL once the listing is live; until then the button explains.
const STORE_URL = '';
if (STORE_URL) {
  $('#store-link').href = STORE_URL;
  $('#store-note').hidden = true;
  document.querySelectorAll('[data-cta]').forEach((a) => { a.href = STORE_URL; });
}

current = await askExtension();
if (current.mode !== 'none') {
  document.querySelectorAll('[data-cta]').forEach((a) => { a.textContent = 'Open your spending'; a.href = '#yours'; });
}
draw();
