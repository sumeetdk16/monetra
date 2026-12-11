// Monetra site bridge: a content script that runs only on the Monetra
// website's own origin (see content_scripts in manifest.json).
//
// The website has no server copy of your orders, so to draw your spending it
// asks the extension in this same browser. The page posts
//   { source: 'monetra-site', type: 'hello' | 'get' }
// and this script answers with
//   { source: 'monetra-ext', type: 'hello', version, allowed }
//   { source: 'monetra-ext', type: 'data', orders, connections }  (only if allowed)
// Nothing leaves the browser: the page and the extension both run here.
// Settings → "Show my spending on the Monetra website" turns it off.

(() => {
  const ORIGIN = location.origin;
  const reply = (msg) => window.postMessage({ source: 'monetra-ext', ...msg }, ORIGIN);

  async function state() {
    const { orders = {}, connections = {}, settings = {} } = await chrome.storage.local.get(['orders', 'connections', 'settings']);
    return { orders, connections, allowed: settings.shareWithSite !== false };
  }

  async function send(type) {
    // After the extension is reloaded or updated, this old copy of the script
    // has no extension to talk to; stay quiet instead of throwing.
    if (!chrome.runtime?.id) return;
    let s;
    try { s = await state(); } catch { return; }
    const version = chrome.runtime.getManifest().version;
    if (type === 'hello' || !s.allowed) return reply({ type: 'hello', version, allowed: s.allowed });
    // only what the charts need: no raw ids beyond the order's own
    reply({
      type: 'data',
      version,
      orders: Object.values(s.orders),
      connections: Object.fromEntries(Object.entries(s.connections).map(([id, c]) => [id, { connected: !!c.connected, count: c.count || 0, lastSync: c.lastSync || 0 }])),
    });
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== ORIGIN) return;
    const m = e.data;
    if (m?.source === 'monetra-site' && (m.type === 'hello' || m.type === 'get')) send(m.type);
  });

  // a sync landing while the site is open redraws it
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.orders || changes.connections || changes.settings)) send('get');
  });

  // announce, so a page that loaded first does not wait
  send('hello');
})();
