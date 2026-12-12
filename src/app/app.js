// The Monetra page: one extension page with a hash router.
//
//   #/overview        Money Overview: the total, the route map, Insights
//   #/transactions    every order, searchable, exportable
//   #/connections     connect, sync and disconnect apps
//   #/app/<id>        one app: its timeline, favourites and orders
//   #/settings        theme, syncing, your data
//   #/feedback        request an app, leave a note
//
// State is read from storage on every change, so a sync running in the
// service worker shows up here as it lands.

import * as store from '../shared/store.js';
import { ICONS } from '../shared/icons.js';
import { appById } from '../shared/apps.js';
import { renderOverview } from './views/overview.js';
import { renderOrders } from './views/orders.js';
import { renderConnections } from './views/connections.js';
import { renderAppPage } from './views/app-page.js';
import { renderSettings } from './views/settings.js';
import { renderFeedback } from './views/feedback.js';
import { installTooltips, installSiteLinks, loadSample } from './ui.js';

const view = document.getElementById('view');
const nav = document.getElementById('nav');

const ROUTES = [
  { id: 'overview', label: 'Money Overview', icon: ICONS.pocket, render: renderOverview },
  { id: 'transactions', label: 'Transactions', icon: ICONS.orders, render: renderOrders },
  { id: 'connections', label: 'Connections', icon: ICONS.connections, render: renderConnections },
  { id: 'feedback', label: 'Feedback', icon: ICONS.feedback, render: renderFeedback },
  { id: 'settings', label: 'Settings', icon: ICONS.settings, render: renderSettings },
];

// View-local UI state survives re-renders (a sync landing should not reset
// your filters), but not reloads.
export const ui = {
  overview: { mode: 'flow', period: 'year', year: null },
  orders: { q: '', app: '', store: '', year: '', status: '', payment: '', from: '', to: '', sort: 'date', dir: -1, limit: 60 },
  app: {},
};

let state = null;
let current = null;

function parseHash() {
  const [, route = 'overview', arg] = location.hash.replace(/^#/, '').split('/');
  // older links from before the rename
  return { route: { pocket: 'overview', orders: 'transactions' }[route] || route, arg };
}

export function go(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function renderNav(route) {
  nav.innerHTML = ROUTES.map((r) => {
    const active = r.id === route || (route === 'app' && r.id === 'connections');
    return `<a class="nav-item${active ? ' active' : ''}" href="#/${r.id}" ${active ? 'aria-current="page"' : ''} title="${r.label}">${r.icon}<span>${r.label}</span></a>`;
  }).join('');
}

// theme: 'auto' follows the system, and flips with it while the page is open.
const systemDark = matchMedia('(prefers-color-scheme: dark)');
export function resolveTheme(setting) {
  return setting === 'dark' ? 'dark' : 'light';
}

function renderTheme() {
  const dark = resolveTheme(state.settings.theme) === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const btn = document.getElementById('theme-toggle');
  btn.innerHTML = dark ? ICONS.sun : ICONS.moon;
  btn.title = btn.ariaLabel = dark ? 'Switch to light' : 'Switch to dark';
}

export async function render() {
  state = await store.load();
  renderTheme();
  const { route, arg } = parseHash();
  renderNav(route);
  const def = route === 'app' ? { id: 'app', render: renderAppPage } : ROUTES.find((r) => r.id === route) || ROUTES[0];
  const ctx = { state, arg, ui, go, rerender: render };
  if (route === 'app' && !appById(arg)) return go('#/connections');
  const scroll = current === location.hash ? scrollY : 0;
  def.render(view, ctx);
  if (current !== location.hash) view.focus({ preventScroll: true });
  scrollTo(0, scroll);
  current = location.hash;
  document.title = `Monetra · ${def.label || appById(arg)?.name || ''}`;
}

document.getElementById('theme-toggle').addEventListener('click', async () => {
  await store.updateSettings({ theme: resolveTheme(state.settings.theme) === 'dark' ? 'light' : 'dark' });
});
systemDark.addEventListener('change', () => state && renderTheme());
document.getElementById('side-note').innerHTML = `${ICONS.shield}Read-only. Everything here lives only in this browser.`;

addEventListener('hashchange', render);
store.subscribe(render);

// Back from signing in to a shop in another tab: let the worker check any app
// that was waiting on that, so its orders arrive without another click.
if (!store.IS_PREVIEW) {
  const retry = () => {
    if (document.visibilityState !== 'visible' || !state) return;
    if (Object.values(state.connections).some((c) => c.connected && c.needsLogin && !c.syncing)) {
      store.send({ type: 'retryLogin' }).catch(() => {});
    }
  };
  document.addEventListener('visibilitychange', retry);
  addEventListener('focus', retry);
}
installTooltips(document.getElementById('tip'));
installSiteLinks();

if (store.IS_PREVIEW) {
  document.getElementById('side-note').innerHTML = `${ICONS.shield}Preview mode: data lives in this page’s localStorage.`;
  // app.html?demo#/overview opens straight onto the sample data while designing.
  const params = new URLSearchParams(location.search);
  if (params.has('demo') && !Object.keys((await store.load()).orders).length) await loadSample();
  if (params.get('theme')) await store.updateSettings({ theme: params.get('theme') });
  if (params.get('mode')) ui.overview.mode = params.get('mode');
}

render();
