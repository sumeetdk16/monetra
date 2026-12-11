// Monetra service worker.
//
// It does one job: read orders from a shop you have connected, and only
// from a tab of that shop, signed in as you. Access is per site and optional.
// The pocket page asks Chrome for it when you press Connect, so until then
// this worker cannot see any shop at all.
//
// Messages (from the pocket page and the popup):
//   { type: 'connect',    app }  permission already granted; first sync
//   { type: 'sync',       app }
//   { type: 'syncAll' }
//   { type: 'disconnect', app }  drop the permission and that app's orders
//   { type: 'openPocket', hash }

import { APPS, appById, appForUrl } from '../shared/apps.js';
import { ADAPTERS } from '../adapters/index.js';
import * as store from '../shared/store.js';

const AUTO_SYNC_GAP = 30 * 60 * 1000; // refresh on visit at most every 30 min
const TAB_TIMEOUT = 45 * 1000;
const POCKET_URL = chrome.runtime.getURL('src/app/app.html');
const running = new Set();
const leaving = new Set(); // apps being disconnected on purpose

class SyncError extends Error {
  constructor(code, detail) {
    super(detail || code);
    this.code = code;
  }
}

// A worker that wakes up has no sync in flight, whatever storage says.
(async () => {
  const { connections } = await store.load();
  for (const [id, c] of Object.entries(connections)) {
    if (c.syncing) await store.updateConnection(id, { syncing: false });
  }
})();

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.tabs.create({ url: `${POCKET_URL}#/connections` });
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  handle(msg).then(reply, (e) => reply({ ok: false, error: String(e?.message || e) }));
  return true; // reply asynchronously
});

async function handle(msg) {
  switch (msg?.type) {
    case 'connect':
      return syncApp(msg.app, { first: true });
    case 'sync':
      return syncApp(msg.app);
    case 'syncAll':
      return syncAll();
    case 'disconnect':
      return disconnect(msg.app);
    case 'openPocket':
      await chrome.tabs.create({ url: POCKET_URL + (msg.hash || '') });
      return { ok: true };
    default:
      return { ok: false, error: 'unknown message' };
  }
}

// -------------------------------------------------------------------- sync
async function syncAll() {
  const { connections } = await store.load();
  const ids = APPS.filter((a) => a.ready && connections[a.id]?.connected).map((a) => a.id);
  const results = {};
  for (const id of ids) results[id] = await syncApp(id); // one shop at a time, politely
  return { ok: true, results };
}

async function syncApp(id, { tabId, first = false } = {}) {
  const app = appById(id);
  const adapter = ADAPTERS[id];
  if (!app || !adapter) return { ok: false, error: 'No reader for this app yet.' };
  if (running.has(id)) return { ok: false, error: 'Already syncing.' };

  if (!(await chrome.permissions.contains({ origins: app.origins }))) {
    await store.updateConnection(id, { connected: false, syncing: false, error: 'Access was removed. Connect again to read orders.' });
    return { ok: false, error: 'no access' };
  }

  running.add(id);
  const patch = { connected: true, syncing: true, error: null };
  if (first) patch.connectedAt = Date.now();
  const conn = await store.updateConnection(id, patch);

  // A long read (years of Amazon pages) can outlast the worker's 30 s idle
  // timer while it waits on the tab; a cheap API call every 20 s keeps it up.
  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo().catch(() => {}), 20 * 1000);
  let opened = null;
  try {
    let target = tabId;
    if (!target) {
      const tab = await findOrOpenTab(app, adapter);
      target = tab.id;
      if (tab.opened) opened = tab.id;
    }

    // After one full read, only fetch until we meet an order we already have.
    const { orders, settings } = await store.load();
    const knownIds = conn.complete
      ? Object.values(orders).filter((o) => o.app === id).sort((a, b) => b.at - a.at).slice(0, 25).map((o) => o.id)
      : [];

    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: target },
      func: adapter.inPage,
      args: [{ knownIds, yearsBack: settings.yearsBack, ...(adapter.options || {}) }],
    });
    const result = injection?.result;
    if (!result) throw new SyncError('format', 'The page did not answer. Reload it and try again.');
    if (!result.ok) throw new SyncError(result.error, result.detail);

    // Disconnected while we were reading: drop what came back, keep it gone.
    if (leaving.has(id)) return { ok: false, error: 'Disconnected.' };

    const list = [];
    for (const raw of result.orders) {
      try { list.push(adapter.normalize(raw)); } catch { /* skip a row we cannot read */ }
    }
    const { added, total } = await store.mergeOrders(id, list);
    await store.updateConnection(id, {
      connected: true, syncing: false, complete: true, error: null,
      lastSync: Date.now(), lastAdded: added, count: total,
    });
    return { ok: true, added, total };
  } catch (e) {
    if (leaving.has(id)) return { ok: false, error: 'Disconnected.' };
    const message = explain(app, e);
    await store.updateConnection(id, { syncing: false, error: message, errorCode: e.code || 'error' });
    return { ok: false, error: message };
  } finally {
    clearInterval(keepAlive);
    running.delete(id);
    if (opened) chrome.tabs.remove(opened).catch(() => {});
  }
}

function explain(app, e) {
  switch (e.code) {
    case 'signin': return `Sign in to ${app.name} in this browser, then sync again.`;
    case 'empty': return `${app.name} shows no orders here. If you have ordered before, sign in to ${app.name} in this browser, then sync again.`;
    case 'timeout': return `${app.name} took too long to load. Try again.`;
    case 'network': return `Could not reach ${app.name}. Check your connection.`;
    case 'http': return `${app.name} refused the request (${e.message}). It may have changed; try again later.`;
    case 'format': return `${app.name} answered in a shape Monetra cannot read yet. ${e.message === 'format' ? '' : e.message}`.trim();
    default: return String(e?.message || e);
  }
}

/** Is this tab on the app's own orders page? Page readers need exactly that. */
function onOrdersPage(app, url) {
  try {
    const want = new URL(app.syncUrl), got = new URL(url);
    return got.host === want.host && got.pathname.replace(/\/$/, '') === want.pathname.replace(/\/$/, '');
  } catch { return false; }
}

/**
 * A loaded tab of the shop: one you already have open, or a quiet new one.
 * Readers that call the site's own order route can use any tab of the site;
 * page readers need its orders page, so they get one of their own.
 */
async function findOrOpenTab(app, adapter) {
  const tabs = await chrome.tabs.query({ url: app.origins });
  const ready = tabs.find((t) => t.status === 'complete' && !t.discarded && (!adapter.pageOnly || onOrdersPage(app, t.url)));
  if (ready) return { id: ready.id, opened: false };
  const tab = await chrome.tabs.create({ url: app.syncUrl, active: false });
  await waitForLoad(tab.id);
  return { id: tab.id, opened: true };
}

function waitForLoad(tabId) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new SyncError('timeout')), TAB_TIMEOUT);
    function onUpdated(id, info) {
      if (id === tabId && info.status === 'complete') done();
    }
    function done(err) {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      err ? reject(err) : resolve();
    }
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.get(tabId).then((t) => t.status === 'complete' && done(), () => done(new SyncError('timeout')));
  });
}

// --------------------------------------------------------------- disconnect
async function disconnect(id) {
  const app = appById(id);
  if (!app) return { ok: false };
  leaving.add(id);
  // keep the mark while a sync of this app is still in flight (it checks it)
  const release = () => (running.has(id) ? setTimeout(release, 1000) : leaving.delete(id));
  setTimeout(release, 3000);
  if (app.origins.length) {
    try { await chrome.permissions.remove({ origins: app.origins }); } catch { /* already gone */ }
  }
  await store.removeAppOrders(id);
  await store.updateConnection(id, null);
  return { ok: true };
}

// ---------------------------------------------------- refresh when you visit
// Opening a connected shop is the moment its orders are freshest. We can only
// see the URL of tabs whose site you granted, so nothing else is watched.
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== 'complete' || !tab.url) return;
  const app = appForUrl(tab.url);
  if (!app || !app.ready || running.has(app.id)) return;
  if (ADAPTERS[app.id]?.pageOnly && !onOrdersPage(app, tab.url)) return;
  const { connections, settings } = await store.load();
  const c = connections[app.id];
  if (!settings.autoSync || !c?.connected || c.syncing) return;
  if (Date.now() - (c.lastSync || 0) < AUTO_SYNC_GAP) return;
  syncApp(app.id, { tabId });
});

// Access can also be removed from chrome://extensions; keep the card honest.
chrome.permissions.onRemoved.addListener(async ({ origins = [] }) => {
  for (const app of APPS) {
    if (!leaving.has(app.id) && app.origins.some((o) => origins.includes(o))) {
      await store.updateConnection(app.id, { connected: false, syncing: false, error: 'Access was removed. Connect again to read orders.' });
    }
  }
});
