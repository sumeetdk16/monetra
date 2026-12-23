// The toolbar popup: this month so far, a 30-day strip, and each line's state.

import * as store from '../shared/store.js';
import { APPS, appById } from '../shared/apps.js';
import { summary, byDay } from '../shared/analytics.js';
import { inr, num, ago, dayKey, plural, MONTHS_LONG, MONTHS } from '../shared/format.js';
import { installTooltips, installSiteLinks, appTile, appName, toast } from '../app/ui.js';

const main = document.getElementById('main');
document.getElementById('version').textContent = store.IS_PREVIEW ? 'preview' : `v${chrome.runtime.getManifest().version}`;
installTooltips(document.getElementById('tip'));
installSiteLinks();

async function render() {
  const { orders, connections, settings } = await store.load();
  document.documentElement.dataset.theme = settings.theme === 'dark' ? 'dark' : 'light';
  const all = Object.values(orders);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const lastStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
  // compare like with like: last month up to the same day
  const lastCut = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate() + 1).getTime();
  const thisM = summary(all.filter((o) => o.at >= monthStart));
  const lastM = summary(all.filter((o) => o.at >= lastStart && o.at < Math.min(lastCut, monthStart)));
  const delta = lastM.spent ? (thisM.spent - lastM.spent) / lastM.spent : null;

  const days = byDay(all.filter((o) => o.at >= Date.now() - 30 * 86400000));
  const strip = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    strip.push({ d, v: days.get(dayKey(d))?.net || 0 });
  }
  const max = Math.max(1, ...strip.map((s) => s.v));

  const lines = [...APPS.filter((a) => connections[a.id]?.connected), ...(connections.sample?.connected ? [appById('sample')] : [])];
  const connectedReal = APPS.filter((a) => connections[a.id]?.connected).length;
  document.getElementById('sync').disabled = !connectedReal;
  document.body.classList.toggle('none-connected', !connectedReal);

  main.innerHTML = all.length ? `
    <section class="month">
      <div class="month-top"><span class="micro">${MONTHS_LONG[now.getMonth()]} so far</span>${delta != null ? `<span class="delta ${delta > 0 ? 'up' : 'down'}" title="vs ${MONTHS[(now.getMonth() + 11) % 12]} to date">${delta > 0 ? '↑' : '↓'} ${Math.abs(Math.round(delta * 100))}%</span>` : ''}</div>
      <div class="total"><span class="cur">₹</span>${inr(thisM.spent).slice(1)}</div>
      <div class="meta">${plural(thisM.orders, 'order')}${thisM.orders ? ` · avg ${inr(thisM.spent / thisM.orders)}` : ''}</div>
      <div class="spark">${strip.map((s, i) => `<i class="${i === 29 ? 'today' : ''}" style="height:${Math.max(6, (s.v / max) * 100)}%" data-tip="${inr(s.v)}" data-sub="${s.d.getDate()} ${MONTHS[s.d.getMonth()]}"></i>`).join('')}</div>
      <div class="spark-axis"><span>30 days ago</span><span>Today</span></div>
    </section>
    <section>
      <p class="micro sect">Apps · ${connectedReal} of ${APPS.length} connected</p>
      <div class="lines-card"><ul class="lines">${lines.map((a) => {
        const c = connections[a.id];
        const state = c.syncing ? '<span class="chip hl busy">Syncing</span>' : c.needsLogin ? '<span class="chip err">Sign in</span>' : c.error ? '<span class="chip err">Check</span>' : `<span class="faint">${ago(c.lastSync)}</span>`;
        return `<li>${appTile(a.id, 'sm')}<span class="grow">${appName(a.id)}<small>${plural(c.count || 0, 'order')}</small></span>${state}</li>`;
      }).join('') || '<li class="faint">No apps connected yet.</li>'}</ul></div>
    </section>
    <p class="privacy-note">Everything here lives only in this browser.</p>` : `
    <div class="empty">
      <p class="empty-kicker ${APPS.some((a) => connections[a.id]?.connected && connections[a.id]?.needsLogin) ? 'wait' : connectedReal ? 'some' : ''}"><i aria-hidden="true"></i>${kicker(connections, connectedReal)}</p>
      <h2><span>Track Smart.</span> <span>Spend Wise.</span></h2>
      <div class="logo-row">${APPS.map((a) => appTile(a.id, '', { tip: true })).join('')}</div>
      <p class="empty-copy">Connect your food, grocery and shopping apps to see where your money goes.</p>
      <ul class="facts"><li>Read-only</li><li>Stays in this browser</li><li>No account</li></ul>
      <button class="btn primary wide" id="connect">Connect an app<span aria-hidden="true">→</span></button>
    </div>`;

  main.querySelector('#connect')?.addEventListener('click', () => openPocket('#/connections'));
}

/** The empty card's first line: what is actually going on, in a few words. */
function kicker(connections, n) {
  if (!n) return 'Nothing connected yet';
  const waiting = APPS.find((a) => connections[a.id]?.connected && connections[a.id]?.needsLogin);
  if (waiting) return `${waiting.name} is waiting for you to sign in`;
  return `${plural(n, 'app')} connected · no orders yet`;
}

async function openPocket(hash = '#/overview') {
  if (store.IS_PREVIEW) return open(`../app/app.html${hash}`, '_blank');
  await store.send({ type: 'openPocket', hash });
  window.close();
}

document.getElementById('open').addEventListener('click', () => openPocket());
document.getElementById('sync').addEventListener('click', async () => {
  toast('Syncing…');
  const res = await store.send({ type: 'syncAll' }).catch((e) => ({ ok: false, error: String(e?.message || e) }));
  if (res?.error) return toast(res.error, { error: true });
  const failed = Object.entries(res?.results || {}).filter(([, r]) => !r.ok).map(([id]) => appById(id)?.name || id);
  if (failed.length) toast(`Could not sync ${failed.join(', ')}. Open Monetra for details.`, { error: true });
  else toast('All synced.');
});

store.subscribe(render);
render();
if (!store.IS_PREVIEW) store.send({ type: 'retryLogin' }).catch(() => {}); // a shop you just signed in to
