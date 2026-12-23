// One page per app: its line through time, your favourites there, and every
// order it holds.

import { appById } from '../../shared/apps.js';
import { summary, groupSum, monthSeries, topItems, habit } from '../../shared/analytics.js';
import { esc, inr, inrShort, num, date, ago, plural, pct, MONTHS_LONG } from '../../shared/format.js';
import { ICONS } from '../../shared/icons.js';
import { bars } from '../charts.js';
import { appTile, appName, orderTable, sortOrders, syncApp, connectApp, openLogin, disconnectApp } from '../ui.js';

export function renderAppPage(root, { state, arg, ui, rerender }) {
  const app = appById(arg);
  const c = state.connections[app.id] || {};
  const s = (ui.app[app.id] ||= { sort: 'date', dir: -1, limit: 40 });
  const list = Object.values(state.orders).filter((o) => o.app === app.id);
  const sum = summary(list);
  const first = list.length ? Math.min(...list.map((o) => o.at)) : null;
  const series = monthSeries(list, 0, Infinity).slice(-18);
  const stores = groupSum(list, (o) => o.store).slice(0, 6);
  const items = topItems(list, 6);
  const h = habit(list);
  const sorted = sortOrders(list, s.sort, s.dir);

  const status = !c.connected
    ? '<span class="chip">Not connected</span>'
    : c.syncing ? '<span class="chip hl busy">Syncing</span>'
    : c.needsLogin ? '<span class="chip err">Sign in needed</span>'
    : c.error ? '<span class="chip err">Needs attention</span>'
    : `<span class="chip ok">Synced ${ago(c.lastSync)}</span>`;

  const actions = app.sample
    ? '<button class="btn danger" data-act="disconnect">Remove sample</button>'
    : !c.connected
      ? (app.ready ? '<button class="btn primary" data-act="connect">Connect</button>' : '')
      : `${c.needsLogin && !c.syncing ? `<button class="btn primary" data-act="login">Sign in to ${esc(app.name)}</button>` : ''}
         <button class="btn" data-act="sync" ${c.syncing ? 'disabled' : ''}>${ICONS.sync}${c.needsLogin ? "I've signed in" : 'Sync now'}</button>
         <a class="btn ghost" href="${esc(app.syncUrl)}" target="_blank" rel="noreferrer">${ICONS.external}Open ${esc(app.name)}</a>
         <button class="btn danger" data-act="disconnect">Disconnect</button>`;

  root.innerHTML = `<div class="page">
    <a class="back" href="#/connections">${ICONS.chevronLeft}Connections</a>
    <header class="app-head" style="--tint:${app.color}">
      ${appTile(app.id, 'lg')}
      <div class="grow">${appName(app.id, 'h1')}<p class="row">${status}<span class="faint">${esc(app.note)}</span></p></div>
      <div class="row">${actions}</div>
    </header>
    ${c.error ? `<p class="callout err">${esc(c.error)}</p>` : ''}

    ${!list.length ? `<div class="empty-state small"><h2>No orders yet</h2><p>${c.connected ? 'Sync to read your order history.' : `Connect ${esc(app.name)} to bring your orders in.`}</p></div>` : `
    <div class="tiles4">
      <div class="stat-tile"><span class="cap">Spent</span><b>${inrShort(sum.spent)}</b></div>
      <div class="stat-tile"><span class="cap">Orders</span><b>${num(sum.orders)}</b></div>
      <div class="stat-tile"><span class="cap">Average order</span><b>${inr(sum.avg)}</b></div>
      <div class="stat-tile"><span class="cap">Since</span><b class="small-b">${first ? date(first) : '—'}</b></div>
    </div>
    <div class="app-grid">
      <section class="card timeline-card" style="--tint:${app.color}">
        <span class="cap"><span class="ic">${ICONS.chart}</span>Timeline</span>
        <p class="insight">${h ? `Most orders land on <b>${esc(h.phrase)}</b>.` : ''} ${sum.refunded ? `${inr(sum.refunded)} came back as refunds.` : ''}</p>
        ${bars(series.map((m) => ({ label: m.label.slice(0, 3), value: m.net, sub: `${MONTHS_LONG[m.m]} ${m.y} · ${plural(m.count, 'order')}` })), { height: 160 })}
      </section>
      <section class="card fav-card">
        <span class="cap"><span class="ic">${ICONS.heart}</span>Favourites</span>
        <ol class="favs">${items.map((it) => `<li><span class="grow">${esc(it.name)}</span><b>${it.orders}×</b></li>`).join('') || '<li class="faint">No items recorded.</li>'}</ol>
        ${stores.length > 1 ? `<p class="micro sect">Top stores</p><ul class="list">${stores.map((st) => `<li class="store-row"><span class="grow">${esc(st.key)}</span><span class="faint">${pct(st.net, sum.spent)}</span><span class="amt">${inrShort(st.net)}</span></li>`).join('')}</ul>` : ''}
      </section>
    </div>
    <h2 class="sect-title">Every order <span class="faint">${num(list.length)}</span></h2>
    ${orderTable(sorted.slice(0, s.limit), { sort: s.sort, dir: s.dir, showApp: false })}
    ${list.length > s.limit ? `<div class="more"><button class="btn" id="more">Show more</button><span class="faint">${num(s.limit)} of ${num(list.length)}</span></div>` : ''}`}
  </div>`;

  root.querySelector('[data-act="connect"]')?.addEventListener('click', () => connectApp(app));
  root.querySelector('[data-act="login"]')?.addEventListener('click', () => openLogin(app));
  root.querySelector('[data-act="sync"]')?.addEventListener('click', () => syncApp(app));
  root.querySelector('[data-act="disconnect"]')?.addEventListener('click', async () => {
    await disconnectApp(app);
  });
  root.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.sort;
    s.dir = s.sort === k ? -s.dir : -1;
    s.sort = k;
    rerender();
  }));
  root.querySelector('#more')?.addEventListener('click', () => { s.limit += 40; rerender(); });
}
