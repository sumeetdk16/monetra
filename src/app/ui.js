// Small pieces every view shares: toast, tooltip, downloads, the order table,
// and access requests (which must happen inside the click that asked).

import { esc, inr, date, num } from '../shared/format.js';
import { appById, SAMPLE_APP } from '../shared/apps.js';
import { STATUS_LABEL } from '../shared/orders.js';
import { generateSample } from '../shared/sample.js';
import * as store from '../shared/store.js';
import { ICONS } from '../shared/icons.js';

// ------------------------------------------------------------------ toast
let toastTimer;
export function toast(msg, { error = false } = {}) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.toggle('err', error);
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), error ? 6500 : 3200); // an error is a sentence to read
}

// ---------------------------------------------------------------- tooltip
export function installTooltips(tip) {
  let target = null;
  document.addEventListener('mouseover', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (t === target) return;
    target = t;
    if (!t) return tip.classList.remove('on');
    tip.innerHTML = `${esc(t.dataset.tip)}${t.dataset.sub ? `<small>${esc(t.dataset.sub)}</small>` : ''}`;
    tip.classList.add('on');
  });
  document.addEventListener('mousemove', (e) => {
    if (!target) return;
    const r = tip.getBoundingClientRect();
    let x = e.clientX + 14, y = e.clientY - r.height - 12;
    if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14;
    if (y < 8) y = e.clientY + 18;
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  });
  document.addEventListener('scroll', () => { target = null; tip.classList.remove('on'); }, true);
}

// --------------------------------------------------------------- download
export function download(name, text, type = 'text/plain') {
  if (type === 'text/csv') text = `\uFEFF${text}`; // or Excel garbles ₹, é and Hindi
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function stamp() {
  return new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, your own day rather than UTC's
}

// ------------------------------------------------------------------ tiles
/**
 * The app's real logo (icons/logos), or its monogram if it has none.
 * `logo` overrides which logo, e.g. Instamart for a Swiggy grocery order.
 * `tip` adds the app's name as a hover label.
 */
export function appTile(id, size = '', { logo, tip = false } = {}) {
  const app = appById(id);
  if (!app) return '';
  const label = tip ? ` data-tip="${esc(app.name)}"` : ' aria-hidden="true"';
  if (app.sample) return `<span class="tile ${size} sample"${label}></span>`;
  // Mouse shortcut to the shop; the name next to it is the keyboard link.
  const url = logo === 'instamart' ? 'https://www.swiggy.com/instamart' : app.site;
  const site = url ? ` data-site="${esc(url)}"` : '';
  const file = logo || app.logo;
  if (file) {
    return `<span class="tile logo ${size}"${label}${site}><img src="../../icons/logos/${file}.png" alt="" width="128" height="128" /></span>`;
  }
  return `<span class="tile ${size}" style="--c:${app.color}"${label}${site}>${esc(app.mono)}</span>`;
}

/** An app's name that opens its website. */
export function appName(id, tag = 'b') {
  const app = appById(id);
  if (!app) return '';
  if (!app.site) return `<${tag}>${esc(app.name)}</${tag}>`;
  return `<${tag} class="site-name" data-site="${esc(app.site)}" role="link" tabindex="0" title="Open ${esc(app.name)}">${esc(app.name)}</${tag}>`;
}

/** Clicking any [data-site] (an app's logo or name) opens that shop in a new tab. */
export function installSiteLinks() {
  const open = (el) => {
    const url = el.dataset.site;
    if (!/^https:\/\//.test(url || '')) return;
    if (globalThis.chrome?.tabs?.create) chrome.tabs.create({ url });
    else window.open(url, '_blank', 'noopener');
  };
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-site]');
    if (!el) return;
    e.preventDefault();
    open(el);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target.closest?.('[data-site][role="link"]');
    if (!el) return;
    e.preventDefault();
    open(el);
  });
}

/** The logo that fits one order: Swiggy's grocery orders are Instamart. */
export function orderTile(o, size = 'sm') {
  const instamart = o.app === 'swiggy' && (o.category === 'Groceries' || /instamart/i.test(o.store || ''));
  return appTile(o.app, size, instamart ? { logo: 'instamart' } : {});
}

const STATUS_CLASS = { completed: 'ok', pending: 'hl', partial: 'hl', refunded: '', cancelled: '' };
export function statusChip(status) {
  return `<span class="chip ${STATUS_CLASS[status] ?? ''}">${STATUS_LABEL[status] || esc(status)}</span>`;
}

// ------------------------------------------------------------ order table
export function orderTable(list, { sort = 'date', dir = -1, showApp = true, empty = 'No orders match.' } = {}) {
  if (!list.length) return `<div class="table-empty">${esc(empty)}</div>`;
  const arrow = (k) => (sort === k ? `<span class="sort">${dir < 0 ? '↓' : '↑'}</span>` : '<span class="sort off">↕</span>');
  const rows = list.map((o) => {
    const items = o.items.map((i) => (i.qty > 1 ? `${i.qty}× ${i.name}` : i.name)).join(', ') || '—';
    return `<tr>
      <td class="nowrap">${date(o.at)}</td>
      <td><span class="store">${showApp ? orderTile(o) : ''}<b>${esc(o.store)}</b></span></td>
      <td class="items" title="${esc(items)}">${esc(items)}</td>
      <td class="nowrap dim">${esc(o.payment)}</td>
      <td>${statusChip(o.status)}</td>
      <td class="amt">${inr(o.net)}${o.refund ? `<small>${inr(o.refund)} refunded</small>` : ''}</td>
    </tr>`;
  }).join('');
  return `<div class="table-wrap"><table class="orders">
    <thead><tr>
      <th><button data-sort="date">Date ${arrow('date')}</button></th>
      <th>Store</th><th>Items</th><th>Payment</th><th>Status</th>
      <th class="amt"><button data-sort="amount">Amount ${arrow('amount')}</button></th>
    </tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}

export function sortOrders(list, sort, dir) {
  const key = sort === 'amount' ? (o) => o.net : (o) => o.at;
  return [...list].sort((a, b) => (key(a) - key(b)) * dir);
}

// --------------------------------------------------------------- connect
/**
 * Ask Chrome for read access to one shop, then hand over to the worker.
 * chrome.permissions.request must be the first await inside the click.
 */
export async function connectApp(app) {
  if (app.sample) return loadSample();
  if (!store.IS_PREVIEW) {
    let granted = false;
    try {
      granted = await chrome.permissions.request({ origins: app.origins });
    } catch (e) {
      toast(String(e.message || e), { error: true });
      return;
    }
    if (!granted) return toast(`No access given, so nothing was read from ${app.name}.`);
  }
  toast(`Reading your ${app.name} orders…`);
  const res = await ask({ type: 'connect', app: app.id });
  if (res?.ok) toast(`${app.name}: ${num(res.added)} new order${res.added === 1 ? '' : 's'}.`);
  else if (res?.error && !res.preview) toast(res.error, { error: true });
}

export async function syncApp(app) {
  toast(`Syncing ${app.name}…`);
  const res = await ask({ type: 'sync', app: app.id });
  if (res?.ok) toast(`${app.name}: ${res.added ? `${num(res.added)} new` : 'up to date'}.`);
  else if (res?.error && !res.preview) toast(res.error, { error: true });
}

export async function syncAll() {
  toast('Syncing every connected app…');
  const res = await ask({ type: 'syncAll' });
  if (res?.preview) return;
  if (!res?.ok) return toast(res?.error || 'Could not sync. Try again.', { error: true });
  const all = Object.entries(res.results);
  if (!all.length) return toast('Already syncing.');
  const good = all.filter(([, r]) => r.ok), bad = all.filter(([, r]) => !r.ok).map(([id]) => appById(id)?.name || id);
  const added = good.reduce((t, [, r]) => t + r.added, 0);
  const done = good.length ? `${added ? `${num(added)} new order${added === 1 ? '' : 's'}` : 'Everything is up to date'}. ` : '';
  toast(`${done}${bad.length ? `${bad.join(', ')} could not be read: see ${bad.length > 1 ? 'their cards' : 'its card'}.` : ''}`.trim(), { error: bad.length > 0 });
}

/** Bring the shop's tab up so you can sign in; Monetra syncs once you are in. */
export async function openLogin(app) {
  const res = await ask({ type: 'openLogin', app: app.id });
  if (res?.ok) toast(`Sign in to ${app.name}, then come back here. Monetra syncs by itself.`);
  else if (res?.error && !res.preview) toast(res.error, { error: true });
}

/** A message to the worker that never throws: a dead line becomes an error reply. */
async function ask(msg) {
  try {
    return await store.send(msg);
  } catch (e) {
    const m = String(e?.message || e);
    return { ok: false, error: /receiving end|context invalidated/i.test(m) ? 'Monetra was updated. Reload this page and try again.' : m };
  }
}

export async function disconnectApp(app) {
  const what = app.sample ? 'Remove the sample data?' : `Disconnect ${app.name}? Monetra gives up access to the site and deletes its orders from this browser.`;
  if (!confirm(what)) return;
  const res = await ask({ type: 'disconnect', app: app.id });
  if (res && res.ok === false && res.error) return toast(res.error, { error: true });
  toast(app.sample ? 'Sample data removed.' : `${app.name} disconnected and its orders deleted.`);
}

export async function loadSample() {
  const orders = generateSample();
  await store.mergeOrders(SAMPLE_APP.id, orders);
  await store.updateConnection(SAMPLE_APP.id, { connected: true, lastSync: Date.now(), count: orders.length, error: null, complete: true });
  toast(`Sample data loaded: ${num(orders.length)} made-up orders.`);
}

export function emptyState() {
  return `<div class="empty-state">
    <div class="empty-line" aria-hidden="true"><i></i><b></b><i></i></div>
    <h2>Nothing to track yet</h2>
    <p>Connect an app and Monetra reads your order history, read-only, from the site you are already signed in to. Or load sample data to see how it looks.</p>
    <div class="row">
      <a class="btn primary" href="#/connections">${ICONS.connections}Connect an app</a>
      <button class="btn" data-action="load-sample">${ICONS.sparkle}Load sample data</button>
    </div>
  </div>`;
}

/** Wire [data-action="load-sample"] buttons inside root. */
export function wireSample(root) {
  root.querySelectorAll('[data-action="load-sample"]').forEach((b) => b.addEventListener('click', loadSample));
}
