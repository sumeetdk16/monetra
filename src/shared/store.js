// Storage, and the line to the service worker.
//
// Everything lives in chrome.storage.local; nothing is sent anywhere. The
// same module runs in the popup, the pocket page and the service worker.
//
// When the pages are opened outside the extension (python3 -m http.server,
// for working on the design), chrome.storage is missing: a localStorage shim
// stands in, and syncing is simulated. IS_PREVIEW tells the UI which it is.

const hasChrome = typeof chrome !== 'undefined' && !!chrome?.storage?.local;
export const IS_PREVIEW = !hasChrome;

export const DEFAULT_SETTINGS = {
  theme: 'light',    // light (like the website) | dark
  autoSync: true,    // refresh an app when you open it in a tab
  yearsBack: 2,      // how far back the first sync reads
  shareWithSite: true, // let the Monetra website (same browser) draw your spending
};

const DEFAULTS = () => ({ orders: {}, connections: {}, settings: { ...DEFAULT_SETTINGS }, requests: [] });

// ------------------------------------------------------------- backend
const PREFIX = 'monetra:';
const backend = hasChrome
  ? {
      get: (keys) => chrome.storage.local.get(keys),
      set: (obj) => chrome.storage.local.set(obj),
      clear: () => chrome.storage.local.clear(),
      onChange(fn) {
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area === 'local') fn(Object.keys(changes));
        });
      },
    }
  : {
      async get(keys) {
        const out = {};
        for (const k of keys) {
          const raw = localStorage.getItem(PREFIX + k);
          if (raw != null) out[k] = JSON.parse(raw);
        }
        return out;
      },
      async set(obj) {
        for (const [k, v] of Object.entries(obj)) localStorage.setItem(PREFIX + k, JSON.stringify(v));
        dispatchEvent(new CustomEvent('monetra-change', { detail: Object.keys(obj) }));
      },
      async clear() {
        Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
        dispatchEvent(new CustomEvent('monetra-change', { detail: ['orders', 'connections', 'settings', 'requests'] }));
      },
      onChange(fn) {
        addEventListener('monetra-change', (e) => fn(e.detail));
        addEventListener('storage', (e) => e.key?.startsWith(PREFIX) && fn([e.key.slice(PREFIX.length)]));
      },
    };

// ---------------------------------------------------------------- reads
export async function load() {
  const d = DEFAULTS();
  const got = await backend.get(Object.keys(d));
  return {
    orders: got.orders || d.orders,
    connections: got.connections || d.connections,
    settings: { ...d.settings, ...(got.settings || {}) },
    requests: got.requests || d.requests,
  };
}

export async function getOrders() {
  return (await backend.get(['orders'])).orders || {};
}

export function subscribe(fn) {
  let t;
  backend.onChange((keys) => {
    clearTimeout(t);
    t = setTimeout(() => fn(keys), 60); // a sync writes several keys at once
  });
}

// --------------------------------------------------------------- writes
// Writes within one context are queued so read-modify-write never races.
let chain = Promise.resolve();
function locked(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

/**
 * Upsert orders for one app. Returns { added, total } for that app.
 * `replaces` names an app that may hold the same orders under its own id
 * (Swiggy kept Instamart orders before Instamart had a card): those copies
 * are dropped so nothing is counted twice.
 */
export function mergeOrders(appId, list, { replaces } = {}) {
  return locked(async () => {
    const orders = await getOrders();
    let added = 0;
    for (const o of list) {
      const old = replaces && `${replaces}:${o.id}`;
      if (old && orders[old]) delete orders[old];
      else if (!orders[o.uid]) added++;
      orders[o.uid] = o;
    }
    await backend.set({ orders });
    const total = Object.values(orders).filter((o) => o.app === appId).length;
    return { added, total };
  });
}

export function removeAppOrders(appId) {
  return locked(async () => {
    const orders = await getOrders();
    for (const k of Object.keys(orders)) if (orders[k].app === appId) delete orders[k];
    await backend.set({ orders });
  });
}

export function replaceAll(state) {
  return locked(() => backend.set(state));
}

export function updateConnection(appId, patch) {
  return locked(async () => {
    const { connections = {} } = await backend.get(['connections']);
    if (patch === null) delete connections[appId];
    else connections[appId] = { ...(connections[appId] || {}), ...patch };
    await backend.set({ connections });
    return connections[appId];
  });
}

export function updateSettings(patch) {
  return locked(async () => {
    const { settings = {} } = await backend.get(['settings']);
    const next = { ...DEFAULT_SETTINGS, ...settings, ...patch };
    await backend.set({ settings: next });
    return next;
  });
}

export function addRequest(entry) {
  return locked(async () => {
    const { requests = [] } = await backend.get(['requests']);
    requests.unshift({ ...entry, at: Date.now() });
    await backend.set({ requests: requests.slice(0, 50) });
  });
}

export function wipe() {
  return locked(() => backend.clear());
}

// -------------------------------------------------------------- messages
/** Ask the service worker to do something: connect, sync, syncAll, disconnect. */
export async function send(msg) {
  if (hasChrome && chrome.runtime?.sendMessage) {
    return chrome.runtime.sendMessage(msg);
  }
  // Preview: there is no service worker and no shop tab to read from.
  if (msg.type === 'connect' || msg.type === 'sync') {
    await updateConnection(msg.app, { connected: true, error: 'Preview mode: load the extension in Chrome to read real orders.' });
  } else if (msg.type === 'disconnect') {
    await removeAppOrders(msg.app);
    await updateConnection(msg.app, null);
  }
  return { ok: false, preview: true };
}
