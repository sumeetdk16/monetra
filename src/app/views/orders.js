// Orders: every order from every app, one list. Search, filter, sort, export.

import { summary, toCSV } from '../../shared/analytics.js';
import { esc, inr, num, plural } from '../../shared/format.js';
import { ALL_APPS, appById } from '../../shared/apps.js';
import { STATUSES, STATUS_LABEL, PAYMENTS } from '../../shared/orders.js';
import { ICONS } from '../../shared/icons.js';
import { orderTable, sortOrders, download, stamp, emptyState, wireSample } from '../ui.js';

export function filterOrders(all, f) {
  const q = f.q.trim().toLowerCase();
  const from = f.from ? new Date(f.from + 'T00:00:00').getTime() : -Infinity;
  const to = f.to ? new Date(f.to + 'T23:59:59').getTime() : Infinity;
  return all.filter((o) =>
    (!f.app || o.app === f.app) &&
    (!f.store || o.store === f.store) &&
    (!f.year || new Date(o.at).getFullYear() === Number(f.year)) &&
    (!f.status || o.status === f.status) &&
    (!f.payment || o.payment === f.payment) &&
    o.at >= from && o.at <= to &&
    (!q || o.store.toLowerCase().includes(q) || o.items.some((i) => i.name.toLowerCase().includes(q)) || o.id.toLowerCase().includes(q)));
}

const opt = (value, label, cur) => `<option value="${esc(value)}" ${String(cur) === String(value) ? 'selected' : ''}>${esc(label)}</option>`;

export function renderOrders(root, { state, ui, rerender }) {
  const f = ui.orders;
  const all = Object.values(state.orders);
  if (!all.length) {
    root.innerHTML = `<div class="page"><header class="view-head"><h1>Transactions</h1></header>${emptyState()}</div>`;
    wireSample(root);
    return;
  }

  const apps = ALL_APPS.filter((a) => all.some((o) => o.app === a.id));
  // A filter whose choice is gone (you disconnected that app) would hide every
  // order while its menu says "All".
  if (f.app && !apps.some((a) => a.id === f.app)) f.app = '';
  if (f.store && !all.some((o) => o.store === f.store)) f.store = '';
  if (f.year && !all.some((o) => new Date(o.at).getFullYear() === Number(f.year))) f.year = '';
  const stores = [...new Set(all.filter((o) => !f.app || o.app === f.app).map((o) => o.store))].sort((a, b) => a.localeCompare(b));
  const years = [...new Set(all.map((o) => new Date(o.at).getFullYear()))].sort((a, b) => b - a);
  const list = sortOrders(filterOrders(all, f), f.sort, f.dir);
  const sum = summary(list);
  const filtered = ['app', 'store', 'year', 'status', 'payment', 'from', 'to', 'q'].some((k) => f[k]);

  root.innerHTML = `<div class="page">
    <header class="view-head">
      <h1>Transactions</h1>
      <div class="row">
        <button class="btn" id="csv">${ICONS.download}CSV</button>
        <button class="btn" id="json">${ICONS.download}JSON</button>
      </div>
    </header>
    <div class="filters">
      <label class="search">${ICONS.search}<input type="search" id="q" placeholder="Search items, stores, order ids" value="${esc(f.q)}" /></label>
      <select data-f="app" aria-label="App">${opt('', 'All apps', f.app)}${apps.map((a) => opt(a.id, a.name, f.app)).join('')}</select>
      <select data-f="store" aria-label="Store">${opt('', 'All stores', f.store)}${stores.map((s) => opt(s, s, f.store)).join('')}</select>
      <select data-f="year" aria-label="Year">${opt('', 'All years', f.year)}${years.map((y) => opt(y, y, f.year)).join('')}</select>
      <select data-f="status" aria-label="Status">${opt('', 'Any status', f.status)}${STATUSES.map((s) => opt(s, STATUS_LABEL[s], f.status)).join('')}</select>
      <select data-f="payment" aria-label="Payment">${opt('', 'Any payment', f.payment)}${PAYMENTS.map((p) => opt(p, p, f.payment)).join('')}</select>
      <span class="dates"><input type="date" data-f="from" value="${esc(f.from)}" aria-label="From" /><span class="faint">to</span><input type="date" data-f="to" value="${esc(f.to)}" aria-label="To" /></span>
      ${filtered ? '<button class="btn ghost sm" id="reset">Clear filters</button>' : ''}
    </div>
    <p class="summary-line">${plural(list.length, 'order')} · <span class="chip hl plain">${inr(sum.spent)}</span> spent${sum.refunded ? ` · ${inr(sum.refunded)} refunded` : ''}${sum.voided ? ` (${num(sum.voided)} cancelled or fully refunded)` : ''}</p>
    ${orderTable(list.slice(0, f.limit), { sort: f.sort, dir: f.dir })}
    ${list.length > f.limit ? `<div class="more"><button class="btn" id="more">Show ${Math.min(60, list.length - f.limit)} more</button><span class="faint">${num(f.limit)} of ${num(list.length)}</span></div>` : ''}
  </div>`;

  const q = root.querySelector('#q');
  let t;
  q.addEventListener('input', () => {
    f.q = q.value; // now, so a sync landing mid-word cannot bring the old text back
    f.limit = 60;
    clearTimeout(t);
    t = setTimeout(rerender, 180);
  });
  root.querySelectorAll('[data-f]').forEach((el) => el.addEventListener('change', () => {
    f[el.dataset.f] = el.value;
    if (el.dataset.f === 'app') f.store = '';
    f.limit = 60;
    rerender();
  }));
  root.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.sort;
    f.dir = f.sort === k ? -f.dir : -1;
    f.sort = k;
    rerender();
  }));
  root.querySelector('#reset')?.addEventListener('click', () => {
    Object.assign(f, { q: '', app: '', store: '', year: '', status: '', payment: '', from: '', to: '', limit: 60 });
    rerender();
  });
  root.querySelector('#more')?.addEventListener('click', () => { f.limit += 60; rerender(); });
  root.querySelector('#csv').addEventListener('click', () =>
    download(`monetra-transactions-${stamp()}.csv`, toCSV(list, (id) => appById(id)?.name || id), 'text/csv'));
  root.querySelector('#json').addEventListener('click', () =>
    download(`monetra-transactions-${stamp()}.json`, JSON.stringify(list, null, 2), 'application/json'));
}
