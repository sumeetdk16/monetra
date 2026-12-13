// Connections: every app is a line into the hub. A connected line runs solid
// in the app's own hue; a line that is not connected yet is a dashed ghost.

import { APPS, SAMPLE_APP } from '../../shared/apps.js';
import { esc, num, ago, plural } from '../../shared/format.js';
import { ICONS } from '../../shared/icons.js';
import * as store from '../../shared/store.js';
import { appTile, appName, connectApp, syncApp, openLogin, disconnectApp, loadSample, toast } from '../ui.js';
import { transit } from '../charts.js';

function cardState(app, c) {
  if (!app.ready) return { key: 'soon', chip: '<span class="chip plain">Coming soon</span>' };
  if (!c?.connected) return { key: 'off', chip: '<span class="chip">Not connected</span>' };
  if (c.syncing) return { key: 'busy', chip: '<span class="chip hl busy">Syncing</span>' };
  if (c.needsLogin) return { key: 'err', login: true, chip: '<span class="chip err">Sign in needed</span>' };
  if (c.error) return { key: 'err', chip: '<span class="chip err">Needs attention</span>' };
  return { key: 'on', chip: '<span class="chip ok">Connected</span>' };
}

function card(app, c) {
  const st = cardState(app, c);
  let body, actions;
  switch (st.key) {
    case 'soon':
      body = `A reader for ${esc(app.name)} is in progress.`;
      actions = `<button class="btn sm" disabled>Soon</button><a class="btn link" href="#/feedback">Ask for it</a>`;
      break;
    case 'off':
      // Orders can outlive access (restored from a backup, or access removed
      // in chrome://extensions). Keep them, but let you delete them here.
      if (c?.count) {
        body = `${plural(c.count, 'order')} kept in this browser. Connect to keep them up to date.`;
        actions = `<button class="btn primary sm" data-act="connect">Connect</button><button class="btn link" data-act="disconnect">Delete orders</button>`;
      } else {
        body = `Connect to bring in your ${esc(app.name)} orders.`;
        actions = `<button class="btn primary sm" data-act="connect">Connect</button>`;
      }
      break;
    case 'busy':
      body = `Reading your orders from ${esc(app.name)}…`;
      actions = `<button class="btn sm" disabled><span class="spin">${ICONS.sync}</span>Syncing</button>`;
      break;
    case 'err':
      if (st.login) {
        body = `<span class="err-text">${esc(c.error || `Sign in to ${app.name} in this browser.`)}</span>`;
        actions = `<button class="btn primary sm" data-act="login">Sign in to ${esc(app.name)}</button><button class="btn sm" data-act="sync">${ICONS.sync}I've signed in</button><button class="btn link" data-act="disconnect">Disconnect</button>`;
      } else {
        body = `<span class="err-text">${esc(c.error)}</span>`;
        actions = `<button class="btn sm" data-act="sync">${ICONS.sync}Try again</button><button class="btn link" data-act="disconnect">Disconnect</button>`;
      }
      break;
    default:
      body = `${plural(c.count || 0, 'order')} · synced ${ago(c.lastSync)}`;
      actions = `<button class="btn sm" data-act="sync">${ICONS.sync}Sync now</button><a class="btn sm ghost" href="#/app/${app.id}">Open</a><button class="btn link" data-act="disconnect">Disconnect</button>`;
  }
  const beta = app.beta && st.key !== 'soon' ? '<span class="chip hl plain beta" title="Reads the app\'s own orders page. Check the first sync against the site.">Beta</span>' : '';
  return `<article class="conn ${st.key}" data-app="${app.id}" style="--tint:${app.color}">
    <header>${appTile(app.id)}${appName(app.id)}${beta}${st.chip}</header>
    <p>${body}</p>
    <p class="note">${esc(app.note)}</p>
    <footer>${actions}</footer>
  </article>`;
}

export function renderConnections(root, { state }) {
  const conns = state.connections;
  const connected = APPS.filter((a) => conns[a.id]?.connected).length;
  const half = Math.ceil(APPS.length / 2);
  const left = APPS.slice(0, half), right = APPS.slice(half);
  const sample = conns.sample?.connected;

  root.innerHTML = `<div class="page">
    <header class="view-head">
      <div>
        <h1>Connections</h1>
        <p class="lede"><span class="chip hl plain">${connected} of ${APPS.length} apps connected.</span> Monetra reads your order history in this browser, read-only. Connect, sync or disconnect an app right on its card.</p>
      </div>
      <button class="btn" id="sync-all" ${connected ? '' : 'disabled'}>${ICONS.sync}Sync all</button>
    </header>

    <div class="board" id="board">
      <svg class="wires" id="wires" aria-hidden="true"></svg>
      <div class="col">${left.map((a) => card(a, conns[a.id])).join('')}</div>
      <div class="hub" id="hub">
        <div class="hub-id">
          <img src="../../icons/icon128.png" alt="" width="28" height="28" />
          <b>Monetra</b>
        </div>
        <p class="hub-count"><strong>${connected}</strong><span>of ${APPS.length} connected</span></p>
        <ol class="hub-ticks" aria-label="Apps">${APPS.map((a) => {
          const st = cardState(a, conns[a.id]);
          const word = { on: 'connected', busy: 'syncing', err: 'needs attention', off: 'not connected', soon: 'coming soon' }[st.key];
          return `<li class="${st.key}" style="--tint:${a.color}" data-tip="${esc(a.name)}" data-sub="${word}"><span class="sr">${esc(a.name)}: ${word}</span></li>`;
        }).join('')}</ol>
      </div>
      <div class="col">${right.map((a) => card(a, conns[a.id])).join('')}</div>
    </div>

    <section class="card sample-card ${sample ? 'on' : ''}">
      <span class="tile lg sample" aria-hidden="true"></span>
      <div class="grow">
        <header><b>Sample data</b><span class="chip plain">test data</span>${sample ? '<span class="chip ok">Loaded</span>' : ''}</header>
        <p class="dim">${sample ? `${plural(conns.sample.count || 0, 'made-up order')} across food, groceries and shopping · loaded ${ago(conns.sample.lastSync)}` : 'About a year of made-up orders, to see every chart before you connect a real app.'}</p>
      </div>
      ${sample ? '<button class="btn" id="sample-off">Remove</button>' : `<button class="btn primary" id="sample-on">${ICONS.sparkle}Load sample</button>`}
    </section>

    <section class="privacy">
      <div><h3>${ICONS.shield}Only what a receipt shows</h3><p>When, what, how much, how you paid, and whether it was refunded or cancelled. Monetra reads an app only after you connect it, and only through the session you are already signed in with.</p></div>
      <div><h3>${ICONS.close}Never your keys</h3><p>No passwords, OTPs, card numbers, UPI IDs or bank details. No other sites and no browsing history. Monetra cannot buy, change or cancel anything.</p></div>
      <div><h3>${ICONS.pocket}Kept on this device</h3><p>Your orders sit in this browser's extension storage. There is no Monetra account and no server holding them. Disconnect an app to erase its orders, or uninstall to erase all of it.</p></div>
    </section>
  </div>`;

  root.querySelectorAll('.conn').forEach((el) => {
    const app = APPS.find((a) => a.id === el.dataset.app);
    el.querySelector('[data-act="connect"]')?.addEventListener('click', () => connectApp(app));
    el.querySelector('[data-act="sync"]')?.addEventListener('click', () => syncApp(app));
    el.querySelector('[data-act="login"]')?.addEventListener('click', () => openLogin(app));
    el.querySelector('[data-act="disconnect"]')?.addEventListener('click', () => disconnectApp(app));
  });
  root.querySelector('#sync-all')?.addEventListener('click', async () => {
    toast('Syncing every connected app…');
    await store.send({ type: 'syncAll' });
  });
  root.querySelector('#sample-on')?.addEventListener('click', loadSample);
  root.querySelector('#sample-off')?.addEventListener('click', () => disconnectApp(SAMPLE_APP));

  const board = root.querySelector('#board');
  // The board is thrown away when you change page; stop watching it then.
  const ro = new ResizeObserver(() => draw());
  const draw = () => {
    if (!board.isConnected) return ro.disconnect();
    drawWires(board, conns);
  };
  requestAnimationFrame(draw);
  ro.observe(board);
}

function drawWires(board, conns) {
  const svg = board.querySelector('#wires');
  const hub = board.querySelector('#hub');
  if (!svg || !hub || getComputedStyle(svg).display === 'none') return;
  const b = board.getBoundingClientRect();
  const h = hub.getBoundingClientRect();
  if (!b.width || !b.height || !h.width) return; // hidden or not laid out yet
  svg.setAttribute('viewBox', `0 0 ${b.width} ${b.height}`);
  const hubY = h.top - b.top + h.height / 2;
  let out = '';
  board.querySelectorAll('.conn').forEach((el, i) => {
    const r = el.getBoundingClientRect();
    const isLeft = r.left + r.width / 2 < h.left;
    const y = r.top - b.top + r.height / 2;
    const app = APPS.find((a) => a.id === el.dataset.app);
    const on = conns[app.id]?.connected;
    // fan the lines into the hub a few pixels apart, like platforms
    const slot = (i % 4) - 1.5;
    const hy = hubY + slot * 7;
    const d = isLeft
      ? transit(r.right - b.left, y, h.left - b.left, hy, (r.right + h.left) / 2 - b.left)
      : transit(h.right - b.left, hy, r.left - b.left, y, (h.right + r.left) / 2 - b.left);
    const busy = conns[app.id]?.syncing;
    out += `<path d="${d}" class="wire${on ? ' on' : ''}${busy ? ' busy' : ''}" style="--tint:${app.color}"/>`;
  });
  svg.innerHTML = out;
}
