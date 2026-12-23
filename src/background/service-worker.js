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
//   { type: 'openLogin',  app }  bring up the shop so you can sign in
//   { type: 'retryLogin' }       you came back: sync any app waiting on a sign-in
//   { type: 'openPocket', hash }
//
// Signing in: when a shop says you are signed out, the worker does not just
// give up. It brings that shop's tab to the front (or opens one), marks the
// connection `needsLogin`, and syncs by itself once you are in: when that tab
// lands on a new page, or when you come back to Monetra.

import { APPS, appById, appsForUrl, sharesOrigin } from '../shared/apps.js';
import { ADAPTERS } from '../adapters/index.js';
import { stopIds } from '../shared/orders.js';
import * as store from '../shared/store.js';

const AUTO_SYNC_GAP = 30 * 60 * 1000; // refresh on visit at most every 30 min
const TAB_TIMEOUT = 45 * 1000;
const LOGIN_RETRY_GAP = 6 * 1000; // at most one sign-in check per app this often
const FAIL_RETRY_GAP = 5 * 60 * 1000; // after a failed sync, wait this long before syncing on a visit again
const READ_TIMEOUT = 2 * 60 * 1000; // give up on a page that has not answered by then
const POCKET_URL = chrome.runtime.getURL('src/app/app.html');
const running = new Set();
const leaving = new Set(); // apps being disconnected on purpose
const lastLoginTry = new Map(); // app id -> time of the last sign-in check

class SyncError extends Error {
  constructor(code, detail) {
    super(detail || code);
    this.code = code;
  }
}

// A worker that wakes up has no sync in flight, whatever storage says.
// It also drops apps Monetra no longer reads (Meesho and Instamart, whose
// websites do not list orders), so no card is left pointing at nothing.
const ready = (async () => {
  const { connections } = await store.load();
  for (const id of Object.keys(connections)) {
    if (!appById(id)) {
      await store.removeAppOrders(id);
      await store.updateConnection(id, null);
      delete connections[id];
    }
  }
  for (const [id, c] of Object.entries(connections)) {
    if (c.syncing) await store.updateConnection(id, { syncing: false, ...(c.error ? {} : { error: 'Sync was interrupted. Try again.' }) });
  }
})().catch((e) => console.warn('start-up clean-up:', e));

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.tabs.create({ url: `${POCKET_URL}#/connections` });
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  handle(msg).then(reply, (e) => reply({ ok: false, error: String(e?.message || e) }));
  return true; // reply asynchronously
});

async function handle(msg) {
  await ready; // or the clean-up could mark a sync that just began as interrupted
  switch (msg?.type) {
    case 'connect':
      return syncApp(msg.app, { first: true, interactive: true });
    case 'sync':
      return syncApp(msg.app, { interactive: true });
    case 'syncAll':
      return syncAll();
    case 'disconnect':
      return disconnect(msg.app);
    case 'openLogin':
      return openLogin(msg.app);
    case 'retryLogin':
      return retryLogins();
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
  const ids = APPS.filter((a) => a.ready && connections[a.id]?.connected && !running.has(a.id)).map((a) => a.id);
  // Each shop reads in its own tab, so they can all run at once: the slowest
  // app sets the pace instead of the sum of all of them. Each shop still gets
  // one reader at a time.
  const done = await Promise.all(ids.map((id) => syncApp(id)));
  return { ok: true, results: Object.fromEntries(ids.map((id, i) => [id, done[i]])) };
}

/**
 * interactive: you pressed Connect / Sync / Try again, so a sign-in wall may
 * bring the shop's tab to the front. Background syncs never pop tabs up.
 */
async function syncApp(id, { tabId, first = false, interactive = false } = {}) {
  const app = appById(id);
  const adapter = ADAPTERS[id];
  if (!app || !adapter) return { ok: false, error: 'No reader for this app yet.' };
  if (running.has(id)) return { ok: false, error: 'Already syncing.' };

  running.add(id); // before the first await, so a second click cannot start a second read
  try {
    return await readOrders(app, adapter, { tabId, first, interactive });
  } catch (e) {
    return { ok: false, error: String(e?.message || e), code: 'error' };
  } finally {
    running.delete(id);
  }
}

async function readOrders(app, adapter, { tabId, first, interactive }) {
  const id = app.id;
  if (!(await chrome.permissions.contains({ origins: app.origins }))) {
    await store.updateConnection(id, { connected: false, syncing: false, error: 'Access was removed. Connect again to read orders.' });
    return { ok: false, error: `Monetra has no access to ${app.name}. Press Connect to allow it.` };
  }

  if (first) leaving.delete(id); // connected again right after a disconnect: this read counts
  const patch = { connected: true, syncing: true, error: null, lastTry: Date.now() };
  if (first) patch.connectedAt = Date.now();
  const conn = await store.updateConnection(id, patch);
  let target = tabId;

  // A long read (years of Amazon pages) can outlast the worker's 30 s idle
  // timer while it waits on the tab; a cheap API call every 20 s keeps it up.
  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo().catch(() => {}), 20 * 1000);
  let opened = null;
  try {
    if (!target) {
      const tab = await findOrOpenTab(app, adapter);
      target = tab.id;
      if (tab.opened) opened = tab.id;
    }

    // After one full read, only fetch until we meet an order that is already here and settled.
    const { orders, settings } = await store.load();
    const knownIds = conn.complete
      ? stopIds(Object.values(orders).filter((o) => o.app === id))
      : [];

    // The shop may have sent the tab to a sign-in page on another host.
    const tab = await chrome.tabs.get(target).catch(() => null);
    if (!tab) throw new SyncError('closed');
    if (tab.url && !appOwnsUrl(app, tab.url)) throw new SyncError('signin');

    const read = async () => {
      let injection;
      try {
        let timer;
        [injection] = await Promise.race([
          chrome.scripting.executeScript({
            target: { tabId: target },
            func: adapter.inPage,
            args: [{ knownIds, yearsBack: settings.yearsBack, ...(adapter.options || {}) }],
          }),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new SyncError('timeout')), READ_TIMEOUT); }),
        ]).finally(() => clearTimeout(timer));
      } catch (e) {
        throw e instanceof SyncError ? e : scriptError(e);
      }
      // A reader always answers. No answer means its page was replaced under it.
      if (!injection?.result) throw new SyncError('closed');
      return injection.result;
    };
    let result;
    try {
      result = await read();
    } catch (e) {
      // Some shops (Zepto) reload themselves once while they start up, which
      // takes the reader with it. If the tab is still where it can be read,
      // read again.
      const t = e.code === 'closed' ? await chrome.tabs.get(target).catch(() => null) : null;
      if (!t || !appOwnsUrl(app, t.url) || (adapter.pageOnly && !onOrdersPage(app, t.url))) throw e;
      await waitForLoad(target, app);
      result = await read();
    }
    // The shop moved its orders page (JioMart did): its "page not found"
    // screen still links to "My Orders", so follow that once and read again.
    if (result?.error === 'notfound' && result.href && appOwnsUrl(app, result.href)) {
      await chrome.tabs.update(target, { url: result.href });
      await waitForLoad(target, app, result.href);
      result = await read();
    }
    if (!result.ok) throw new SyncError(result.error, result.detail);

    // Disconnected while we were reading: drop what came back, keep it gone.
    if (leaving.has(id)) return { ok: false, error: 'Disconnected.' };

    const list = [];
    for (const raw of result.orders) {
      try { list.push(adapter.normalize(raw)); } catch { /* skip a row we cannot read */ }
    }
    const { added, total } = await store.mergeOrders(id, list);
    await store.updateConnection(id, {
      connected: true, syncing: false, complete: true, error: null, errorCode: null,
      needsLogin: false, loginTab: null,
      lastSync: Date.now(), lastAdded: added, count: total,
    });
    return { ok: true, added, total };
  } catch (err) {
    if (leaving.has(id)) return { ok: false, error: 'Disconnected.' };
    let e = err;
    // "Closed" also covers a page that navigated away under the reader, as
    // Blinkit does when it sends a signed-out visit back to its home page.
    // If the tab is still there, say what really happened.
    if (e.code === 'closed' && target) {
      const t = await chrome.tabs.get(target).catch(() => null);
      if (t) {
        const away = t.url && (!appOwnsUrl(app, t.url) || (adapter.pageOnly && !onOrdersPage(app, t.url)));
        e = new SyncError(away ? 'signin' : 'reloaded');
      }
    }
    if (e.code === 'signin') {
      // Keep the shop's tab for you to sign in to, instead of closing it.
      let loginTab = conn.loginTab || null;
      if (interactive) {
        loginTab = await showLoginTab(app, opened || target);
        if (loginTab === opened) opened = null;
      }
      const message = loginTab
        ? `Sign in to ${app.name} in the tab that just opened. Monetra reads your orders as soon as you are in.`
        : explain(app, e);
      await store.updateConnection(id, { syncing: false, error: message, errorCode: 'signin', needsLogin: true, loginTab });
      return { ok: false, error: message, code: 'signin' };
    }
    const message = explain(app, e);
    // The page answered (no orders, an odd shape, a refusal): sign-in is not
    // what stands in the way, so stop showing "Sign in needed".
    const answered = ['empty', 'format', 'http', 'notfound'].includes(e.code);
    await store.updateConnection(id, {
      syncing: false, error: message, errorCode: e.code || 'error',
      ...(answered ? { needsLogin: false, loginTab: null } : {}),
    });
    return { ok: false, error: message, code: e.code || 'error' };
  } finally {
    clearInterval(keepAlive);
    // A quiet tab we opened goes away again, unless you switched to it (to
    // sign in, say): closing it then would look like the shop crashed.
    if (opened) {
      const t = await chrome.tabs.get(opened).catch(() => null);
      if (t && !t.active) chrome.tabs.remove(opened).catch(() => {});
    }
  }
}

/** chrome.scripting failures, in words a person can act on. */
function scriptError(e) {
  const m = String(e?.message || e);
  if (/cannot access|cannot be scripted|missing host permission/i.test(m)) {
    return /chrome-error:\/\//i.test(m) ? new SyncError('network') : new SyncError('signin');
  }
  if (/error page/i.test(m)) return new SyncError('network'); // "Frame with ID 0 is showing error page"
  if (/no tab with id|tab was closed|frame with id .* was removed|no frame/i.test(m)) return new SyncError('closed');
  return new SyncError('error', m);
}

// ------------------------------------------------------------------ sign in
/**
 * Put a tab of the shop in front of you: the one the sync used if it is still
 * open, else a new one on the orders page (which sends you to sign in).
 */
async function showLoginTab(app, tabId) {
  let tab = tabId ? await chrome.tabs.get(tabId).catch(() => null) : null;
  if (tab) {
    await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
  } else {
    tab = await chrome.tabs.create({ url: app.syncUrl, active: true }).catch(() => null);
  }
  if (!tab) return null;
  if (tab.windowId != null) chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  return tab.id;
}

async function openLogin(id) {
  const app = appById(id);
  if (!app?.syncUrl) return { ok: false, error: 'Unknown app.' };
  if (!(await chrome.permissions.contains({ origins: app.origins }))) {
    return { ok: false, error: `Connect ${app.name} first.` };
  }
  const { connections } = await store.load();
  const loginTab = await showLoginTab(app, connections[id]?.loginTab);
  await store.updateConnection(id, { needsLogin: true, loginTab });
  return { ok: true };
}

/**
 * Try every app that is waiting on a sign-in, quietly. This runs each time
 * you come back to Monetra or open the popup, so it only reads from a tab of
 * the shop you already have open: opening one here put a fresh Blinkit or
 * Zepto tab up on every focus while you were still signed out.
 */
async function retryLogins() {
  const { connections } = await store.load();
  const waiting = APPS.filter((a) => a.ready && connections[a.id]?.connected && connections[a.id]?.needsLogin && !running.has(a.id));
  const results = {};
  for (const app of waiting) {
    if (Date.now() - (lastLoginTry.get(app.id) || 0) < LOGIN_RETRY_GAP) continue;
    const tab = await findReadyTab(app, ADAPTERS[app.id]);
    if (!tab) continue;
    lastLoginTry.set(app.id, Date.now());
    results[app.id] = await syncApp(app.id, { tabId: tab.id });
  }
  return { ok: true, results };
}

function explain(app, e) {
  switch (e.code) {
    case 'signin': return `Sign in to ${app.name} in this browser, then sync again.`;
    case 'empty':
      if (app.id === 'zomato') return 'You look signed in, but zomato.com returned no order history. Zomato has removed order history from its website, so it may not be readable here any more.';
      return `${app.name} shows no orders here. If you have ordered before, sign in to ${app.name} in this browser, then sync again.`;
    case 'notfound': return `${app.name} has moved its orders page and Monetra could not find the new one. Send us a note from the Feedback page.`;
    case 'timeout': return `${app.name} took too long to load. Try again.`;
    case 'reloaded': return `${app.name} reloaded the page while Monetra was reading it. Try again.`;
    case 'closed': return `The ${app.name} tab was closed before Monetra finished reading. Try again.`;
    case 'network': return `Could not reach ${app.name}. Check your connection.`;
    case 'blocked': return `${app.name} turned this visit away. Open ${app.name}, clear any check it shows, then sync again.`;
    case 'http': return `${app.name} refused the request (${e.message}). It may have changed; try again later.`;
    case 'format': return `${app.name} answered in a shape Monetra cannot read yet. ${e.message === 'format' ? '' : e.message}`.trim();
    default: return String(e?.message || e);
  }
}

/** Is this tab on the app's own orders page? Page readers need exactly that. */
function onOrdersPage(app, url) {
  try {
    const want = new URL(app.syncUrl), got = new URL(url);
    return appOwnsUrl(app, url) && got.pathname.replace(/\/$/, '') === want.pathname.replace(/\/$/, '');
  } catch { return false; }
}

/** Is this URL on one of the hosts you gave this app access to? */
function appOwnsUrl(app, url) {
  return appsForUrl(url).some((a) => a.id === app.id);
}

/**
 * A loaded tab of the shop: one you already have open, or a quiet new one.
 * Readers that call the site's own order route can use any tab of the site;
 * page readers need its orders page, so they get one of their own.
 */
async function findReadyTab(app, adapter) {
  const tabs = await chrome.tabs.query({ url: app.origins });
  return tabs.find((t) => t.status === 'complete' && !t.discarded && (!adapter?.pageOnly || onOrdersPage(app, t.url))) || null;
}

async function findOrOpenTab(app, adapter) {
  const ready = await findReadyTab(app, adapter);
  if (ready) return { id: ready.id, opened: false };
  const tab = await chrome.tabs.create({ url: app.syncUrl, active: false });
  try {
    await waitForLoad(tab.id, app);
  } catch (e) {
    chrome.tabs.remove(tab.id).catch(() => {}); // do not leave a stuck tab behind
    throw e;
  }
  return { id: tab.id, opened: true };
}

/**
 * Resolve once the shop's page is ready to read. That is when its document
 * has been parsed on the shop's own host, not when "complete" fires: complete
 * also waits for every image, ad and tracker, which on Zomato or Blinkit is
 * seconds more. The readers wait for their own data from there (the page
 * reader watches for the order list to draw), so starting early is safe.
 */
function waitForLoad(tabId, app, want) {
  // `want`: a page we just sent the tab to. Until the tab is on it, a
  // "complete" or an answer from the page before does not count.
  const samePath = (u) => {
    if (!want) return true;
    try { return new URL(u).pathname.replace(/\/$/, '') === new URL(want).pathname.replace(/\/$/, ''); } catch { return false; }
  };
  return new Promise((resolve, reject) => {
    let finished = false;
    const timer = setTimeout(() => done(new SyncError('timeout')), TAB_TIMEOUT);
    function onUpdated(id, info, tab) {
      if (id !== tabId) return;
      if (info.status === 'complete' && samePath(tab.url)) done();
      else if (app) probe();
    }
    function done(err) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clearInterval(poll);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      err ? reject(err) : resolve();
    }
    // Ask the tab itself whether its DOM is in. executeScript runs at
    // document_idle (after DOMContentLoaded), so an answer from the shop's
    // host means the page is parsed. Before the tab commits to that host
    // (about:blank, a redirect) the call fails or answers another URL: keep
    // asking until it is there.
    let asking = false;
    async function probe() {
      if (asking || finished) return;
      asking = true;
      try {
        const [r] = await chrome.scripting.executeScript({
          target: { tabId },
          func: () => (document.readyState === 'loading' ? '' : location.href),
        });
        if (r?.result && appOwnsUrl(app, r.result) && samePath(r.result)) done();
      } catch { /* not there yet */ }
      asking = false;
    }
    const poll = app ? setInterval(probe, 400) : null;
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.get(tabId).then((t) => t.status === 'complete' && samePath(t.url) && done(), () => done(new SyncError('timeout')));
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
  // If another card shares this site, keep the permission while it is
  // still connected.
  const { connections } = await store.load();
  const stillUsed = new Set(sharesOrigin(app).filter((a) => connections[a.id]?.connected).flatMap((a) => a.origins));
  const origins = app.origins.filter((o) => !stillUsed.has(o));
  if (origins.length) {
    try { await chrome.permissions.remove({ origins }); } catch { /* already gone */ }
  }
  await store.removeAppOrders(id);
  await store.updateConnection(id, null);
  return { ok: true };
}

// ---------------------------------------------------- refresh when you visit
// Opening a connected shop is the moment its orders are freshest. We can only
// see the URL of tabs whose site you granted, so nothing else is watched.
// While an app waits on a sign-in, each new page in its tab is a chance that
// you are now in, whatever the auto-sync setting says.
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== 'complete' || !tab.url) return;
  const apps = appsForUrl(tab.url).filter((a) => a.ready && !running.has(a.id));
  if (!apps.length) return;
  const { connections, settings } = await store.load();
  // One site can serve more than one card.
  for (const app of apps) {
    const pageOk = !ADAPTERS[app.id]?.pageOnly || onOrdersPage(app, tab.url);
    const c = connections[app.id];
    if (!c?.connected || c.syncing) continue;

    if (c.needsLogin) {
      if (!pageOk || /\/(login|signin|sign-in|ap\/|ax\/claim)/i.test(new URL(tab.url).pathname)) continue;
      if (Date.now() - (lastLoginTry.get(app.id) || 0) < LOGIN_RETRY_GAP) continue;
      lastLoginTry.set(app.id, Date.now());
      syncApp(app.id, { tabId });
      continue;
    }

    if (!pageOk || !settings.autoSync) continue;
    if (Date.now() - (c.lastSync || 0) < AUTO_SYNC_GAP) continue;
    // A sync that failed (no lastSync moved) is not retried on every page load.
    if (c.error && Date.now() - (c.lastTry || 0) < FAIL_RETRY_GAP) continue;
    syncApp(app.id, { tabId });
  }
});

// The sign-in tab closed: stop pointing at it.
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { connections } = await store.load();
  for (const [id, c] of Object.entries(connections)) {
    if (c.loginTab === tabId) await store.updateConnection(id, { loginTab: null });
  }
});

// Access can also be removed from chrome://extensions; keep the card honest.
chrome.permissions.onRemoved.addListener(async ({ origins = [] }) => {
  for (const app of APPS) {
    if (!leaving.has(app.id) && app.origins.some((o) => origins.includes(o))) {
      await store.updateConnection(app.id, { connected: false, syncing: false, error: 'Access was removed. Connect again to read orders.' });
    }
  }
});
