// Settings: how it looks, how it syncs, and your data: export it, bring a
// backup back, or delete all of it.

import * as store from '../../shared/store.js';
import { APPS, appById, SAMPLE_APP } from '../../shared/apps.js';
import { cleanOrder } from '../../shared/orders.js';
import { toCSV } from '../../shared/analytics.js';
import { num, plural } from '../../shared/format.js';
import { ICONS } from '../../shared/icons.js';
import { download, stamp, toast, loadSample, disconnectApp } from '../ui.js';

export function renderSettings(root, { state }) {
  const st = state.settings;
  const orders = Object.values(state.orders);
  const hasSample = !!state.connections.sample?.connected;

  root.innerHTML = `<div class="page narrow">
    <header class="view-head"><h1>Settings</h1></header>

    <section class="card settings-card">
      <h3 class="card-title">Appearance</h3>
      <div class="set-row">
        <span class="text"><b>Theme</b><span>Light, dark, or follow your device.</span></span>
        <div class="seg">${[['light', 'Light'], ['dark', 'Dark']].map(([id, label]) => `<button data-theme-set="${id}" aria-pressed="${(st.theme === 'dark' ? 'dark' : 'light') === id}">${label}</button>`).join('')}</div>
      </div>
    </section>

    <section class="card settings-card">
      <h3 class="card-title">Syncing</h3>
      <label class="toggle set-row">
        <span class="text"><b>Refresh when I open an app</b><span>When you visit a connected app, Monetra reads new orders, at most every 30 minutes.</span></span>
        <input type="checkbox" id="auto" ${st.autoSync ? 'checked' : ''} /><span class="switch"></span>
      </label>
      <label class="toggle set-row">
        <span class="text"><b>Show my spending on the Monetra website</b><span>The website asks this extension, in this browser, for your orders and draws them on the page. Nothing is uploaded.</span></span>
        <input type="checkbox" id="share" ${st.shareWithSite !== false ? 'checked' : ''} /><span class="switch"></span>
      </label>
      <div class="set-row">
        <span class="text"><b>How far back</b><span>Used on the first sync of an app that pages by year, like Amazon.</span></span>
        <select id="years">${[1, 2, 3, 5].map((y) => `<option value="${y}" ${st.yearsBack === y ? 'selected' : ''}>${y} year${y > 1 ? 's' : ''}</option>`).join('')}</select>
      </div>
    </section>

    <section class="card settings-card">
      <h3 class="card-title">Your data <span class="faint">${plural(orders.length, 'order')}</span></h3>
      <div class="set-row">
        <span class="text"><b>Export everything</b><span>Every order, every app. Yours to keep.</span></span>
        <div class="row"><button class="btn" id="csv">${ICONS.download}CSV</button><button class="btn" id="json">${ICONS.download}JSON backup</button></div>
      </div>
      <div class="set-row">
        <span class="text"><b>Restore a backup</b><span>Merge a Monetra (or Spendline) JSON backup into this browser.</span></span>
        <label class="btn">${ICONS.upload}Choose file<input type="file" id="import" accept="application/json,.json" hidden /></label>
      </div>
      <div class="set-row">
        <span class="text"><b>Sample data</b><span>Made-up orders, kept apart from real ones.</span></span>
        ${hasSample ? '<button class="btn" id="sample-off">Remove sample</button>' : `<button class="btn" id="sample-on">${ICONS.sparkle}Load sample</button>`}
      </div>
    </section>

    <section class="card settings-card danger-zone">
      <h3 class="card-title">Disconnect all and delete</h3>
      <div class="set-row">
        <span class="text"><b>Start over</b><span>Gives up access to every app and deletes every order and setting from this browser. This cannot be undone.</span></span>
        <button class="btn danger" id="wipe">${ICONS.trash}Disconnect all and delete</button>
      </div>
    </section>
  </div>`;

  root.querySelectorAll('[data-theme-set]').forEach((b) => b.addEventListener('click', () => store.updateSettings({ theme: b.dataset.themeSet })));
  root.querySelector('#auto').addEventListener('change', (e) => store.updateSettings({ autoSync: e.target.checked }));
  root.querySelector('#share').addEventListener('change', (e) => store.updateSettings({ shareWithSite: e.target.checked }));
  root.querySelector('#years').addEventListener('change', (e) => store.updateSettings({ yearsBack: Number(e.target.value) }));
  root.querySelector('#csv').addEventListener('click', () =>
    download(`monetra-all-${stamp()}.csv`, toCSV(orders.sort((a, b) => b.at - a.at), (id) => appById(id)?.name || id), 'text/csv'));
  root.querySelector('#json').addEventListener('click', () =>
    download(`monetra-backup-${stamp()}.json`, JSON.stringify({ kind: 'monetra-backup', version: 1, exportedAt: new Date().toISOString(), orders }, null, 2), 'application/json'));
  root.querySelector('#import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    await importBackup(file);
    e.target.value = ''; // so the same file can be picked again
  });
  root.querySelector('#sample-on')?.addEventListener('click', loadSample);
  root.querySelector('#sample-off')?.addEventListener('click', () => disconnectApp(SAMPLE_APP));
  root.querySelector('#wipe').addEventListener('click', wipeAll);
}

async function importBackup(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data) ? data : data.orders;
    if (!Array.isArray(list)) throw new Error('there are no orders in it.');
    const valid = list.map(cleanOrder).filter((o) => o && appById(o.app)); // rows it can read, from apps it knows
    if (list.length && !valid.length) throw new Error('none of its orders are ones Monetra knows.');
    const byApp = Object.groupBy(valid, (o) => o.app);
    let added = 0;
    const { connections } = await store.load();
    for (const [app, orders] of Object.entries(byApp)) {
      const res = await store.mergeOrders(app, orders, { keep: true });
      added += res.added;
      // Give restored orders a card, so they show up and can be deleted.
      // Sample data needs no access; a real app stays "not connected" until
      // you connect it again, but keeps its orders and count.
      const c = connections[app];
      if (app === 'sample') await store.updateConnection(app, { connected: true, complete: true, error: null, count: res.total, lastSync: c?.lastSync || Date.now() });
      else await store.updateConnection(app, { count: res.total, ...(c ? {} : { connected: false }) });
    }
    const had = valid.length - added, odd = list.length - valid.length;
    toast(`${added ? `Restored ${plural(added, 'order')}.` : 'Nothing new in that backup.'}${had ? ` ${num(had)} already here.` : ''}${odd ? ` ${num(odd)} could not be read.` : ''}`);
  } catch (e) {
    toast(`Could not read that backup: ${e.message}`, { error: true });
  }
}

async function wipeAll() {
  if (!confirm('Disconnect every app and delete all orders from this browser? This cannot be undone.')) return;
  if (!store.IS_PREVIEW) {
    const origins = APPS.flatMap((a) => a.origins);
    try { await chrome.permissions.remove({ origins }); } catch { /* none granted */ }
  }
  await store.wipe();
  toast('Everything deleted. Nothing to track yet.');
}
