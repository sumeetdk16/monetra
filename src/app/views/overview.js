// Money Overview: the total, then either the route map (where the money
// went, drawn as a transit map) or Insights (SpendMap, Refund Radar, Where It
// Goes, Money Recap, SpendFlow).

import { PERIODS, periodRange, inRange, summary, groupSum, byDay, longestStreak, biggestDay, byMonth, monthSeries, habit, topItems, flow } from '../../shared/analytics.js';
import { esc, inr, inrShort, num, pct, plural, MONTHS, MONTHS_LONG } from '../../shared/format.js';
import { categoryOf, appById } from '../../shared/apps.js';
import { CATEGORY_GLYPHS, ICONS } from '../../shared/icons.js';
import { PAYMENTS } from '../../shared/orders.js';
import { heatmap, bars, donut, line, flowMap } from '../charts.js';
import { emptyState, wireSample, appTile, orderTile } from '../ui.js';

const PAY_COLORS = { UPI: 'var(--accent)', Card: 'var(--text)', Wallet: 'var(--fashion)', 'Cash / COD': 'var(--food)', 'Net banking': 'var(--shopping)', Other: 'var(--faint)' };

export function renderOverview(root, { state, ui, rerender }) {
  const s = ui.overview;
  const all = Object.values(state.orders);
  const range = periodRange(s.period);
  const list = inRange(all, range);
  const sum = summary(list);
  const periodLabel = PERIODS.find((p) => p.id === s.period)?.label || 'This year';
  const hasSample = all.some((o) => o.sample);

  const head = `
    <header class="overview-head">
      <p class="eyebrow">Money Overview · ${esc(periodLabel)}${hasSample ? ' · <span class="sample-flag">includes sample data</span>' : ''}</p>
      <h1 class="big" aria-label="${inr(sum.spent)} spent"><span class="cur">₹</span><span id="big-num">${inr(sum.spent).slice(1)}</span></h1>
      <p class="sub">${plural(sum.orders, 'order')} across ${plural(sum.apps, 'app')}
        ${sum.refunded ? ` · <span class="chip hl plain">${inr(sum.refunded)} refunded</span>` : ''}
        ${sum.voided ? ` · ${num(sum.voided)} cancelled or fully refunded` : ''}</p>
    </header>
    <div class="toolbar">
      <div class="seg" role="group" aria-label="View">
        <button data-mode="flow" aria-pressed="${s.mode === 'flow'}">Route map</button>
        <button data-mode="dash" aria-pressed="${s.mode === 'dash'}">Insights</button>
      </div>
      <select id="period" aria-label="Period">${PERIODS.map((p) => `<option value="${p.id}" ${p.id === s.period ? 'selected' : ''}>${p.label}</option>`).join('')}</select>
    </div>`;

  if (!all.length) {
    root.innerHTML = `<div class="page">${head}${emptyState()}</div>`;
    wireSample(root);
    wireHead(root, s, rerender);
    return;
  }

  const body = !list.length
    ? `<div class="empty-state small"><h2>Nothing ${esc(range.phrase)}</h2><p>No orders fall in this period. Try another one.</p></div>`
    : s.mode === 'dash' ? dashboard(all, list, sum, range, s) : flowView(list, sum);

  root.innerHTML = `<div class="page">${head}${body}</div>`;
  wireHead(root, s, rerender);

  // Count up to the total when it is new to you (first view, or a new period);
  // a sync landing or a filter change redraws without the show.
  const key = `${s.period}:${Math.round(sum.spent)}`;
  if (s.counted !== key && !matchMedia('(prefers-reduced-motion: reduce)').matches) countUp(root.querySelector('#big-num'), sum.spent);
  s.counted = key;

  const map = root.querySelector('#map');
  if (map) {
    const ro = new ResizeObserver(() => draw());
    const draw = () => {
      if (!map.isConnected) return ro.disconnect(); // page changed
      map.innerHTML = flowMap(flow(list), map.clientWidth);
    };
    draw();
    ro.observe(map);
  }
  root.querySelector('#heat-year')?.addEventListener('change', (e) => { s.year = Number(e.target.value); rerender(); });
}

function wireHead(root, s, rerender) {
  root.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { s.mode = b.dataset.mode; rerender(); }));
  root.querySelector('#period')?.addEventListener('change', (e) => { s.period = e.target.value; s.year = null; rerender(); });
}

// ---------------------------------------------------------------- route map
function flowView(list, sum) {
  const cats = groupSum(list, (o) => o.category);
  const stores = groupSum(list, (o) => o.store).slice(0, 6);
  const apps = groupSum(list, (o) => o.app);

  const catRows = cats.map((c) => {
    const meta = categoryOf(c.key);
    return `<li class="line-row" style="--c:${meta.color}">
      <span class="glyph">${CATEGORY_GLYPHS[meta.glyph]}</span>
      <span class="grow"><b>${esc(c.key)}</b><small>${pct(c.net, sum.spent)} of spend · ${plural(c.count, 'order')}</small></span>
      <span class="amt">${inrShort(c.net)}</span>
    </li>`;
  }).join('');

  const storeRows = stores.map((st) => {
    const o = list.find((x) => x.store === st.key);
    return `<li class="store-row">${o ? orderTile(o) : `<span class="dotline" style="--c:${categoryOf(o?.category).color}"></span>`}
      <span class="grow">${esc(st.key)}</span><span class="amt">${inrShort(st.net)}</span></li>`;
  }).join('');

  return `
    <div class="tiles3">
      <div class="stat-tile">
        <span class="cap">Refunds ${sum.refundOrders ? `<span class="chip hl plain">${plural(sum.refundOrders, 'order')}</span>` : ''}</span>
        <b>${inr(sum.refunded)}</b>
      </div>
      <div class="stat-tile"><span class="cap">Orders</span><b>${num(sum.orders)}</b></div>
      <div class="stat-tile"><span class="cap">Apps</span><b>${num(sum.apps)}</b>
        <span class="tiles-apps">${apps.filter((a) => appById(a.key)).map((a) => appTile(a.key, 'sm', { tip: true })).join('')}</span></div>
    </div>
    <div class="flow-grid">
      <section class="card map-card">
        <div class="card-head"><span class="cap">${ICONS.connections} Route map</span><span class="faint small">Line weight is share of spend. Hover a line.</span></div>
        <div class="map" id="map"></div>
      </section>
      <aside class="card side-card">
        <h3 class="card-title">Lines <span class="faint">${cats.length}</span></h3>
        <ul class="list">${catRows}</ul>
        <p class="micro sect">Top stores</p>
        <ul class="list">${storeRows}</ul>
      </aside>
    </div>`;
}

// ---------------------------------------------------------------- dashboard
function dashboard(all, list, sum, range, s) {
  const years = [...new Set(all.map((o) => new Date(o.at).getFullYear()))].sort((a, b) => b - a);
  const year = s.year || (years.includes(range.year) ? range.year : years[0]);
  const yearOrders = all.filter((o) => new Date(o.at).getFullYear() === year);
  const days = byDay(yearOrders);
  const streak = longestStreak(days);
  const big = biggestDay(days);
  const bigDate = big ? new Date(big.day + 'T12:00:00') : null;

  // payment
  const pay = groupSum(list, (o) => o.payment).sort((a, b) => PAYMENTS.indexOf(a.key) - PAYMENTS.indexOf(b.key));
  const topPay = [...pay].sort((a, b) => b.net - a.net)[0];
  const payBar = pay.map((p) => `<i style="flex:${p.net};background:${PAY_COLORS[p.key]}" data-tip="${esc(p.key)} · ${inr(p.net)}" data-sub="${pct(p.net, sum.spent)} of spend"></i>`).join('');
  const payLegend = pay.map((p) => `<li><span class="sw" style="background:${PAY_COLORS[p.key]}"></span>${esc(p.key)}<b>${pct(p.net, sum.spent)}</b></li>`).join('');

  // categories
  const cats = groupSum(list, (o) => o.category);
  const slices = cats.map((c) => ({ label: c.key, value: c.net, color: categoryOf(c.key).color }));
  const catLegend = cats.map((c) => `<li><span class="sw" style="background:${categoryOf(c.key).color}"></span>${esc(c.key)}<b>${inrShort(c.net)}</b></li>`).join('');

  // months (calendar year of the heatmap)
  const months = byMonth(yearOrders, year);
  const peak = months.reduce((b, m) => (m.net > b.net ? m : b), months[0]);
  const yearSum = summary(yearOrders);

  // trend + habit
  const series = monthSeries(list, range.from, range.to);
  const latest = series[series.length - 1];
  const prev = series.slice(0, -1).filter((m) => m.net > 0);
  const avg = prev.length ? prev.reduce((t, m) => t + m.net, 0) / prev.length : 0;
  const now = new Date();
  const partial = latest && latest.y === now.getFullYear() && latest.m === now.getMonth();
  const h = habit(list);
  const insight = [
    h ? `You usually order on <b>${esc(h.phrase)}</b> (${pct(h.count, sum.orders)} of orders).` : '',
    latest && avg ? `${MONTHS_LONG[latest.m]}${partial ? ' so far' : ''}: <b>${inrShort(latest.net)}</b>, ${latest.net >= avg ? `${pct(latest.net - avg, avg)} above` : `${pct(avg - latest.net, avg)} below`} your monthly average of ${inrShort(avg)}.` : '',
  ].filter(Boolean).join(' ');

  const items = topItems(list, 6);
  const maxItem = items[0]?.orders || 1;

  return `
    <div class="dash">
      <section class="card heat-card">
        <span class="cap"><span class="ic">${ICONS.calendar}</span>SpendMap · ${year}</span>
        <div class="heat-top">
          <div class="kv"><span>Days you spent</span><b>${num(days.size)}</b></div>
          <div class="kv"><span>Longest streak</span><b>${plural(streak, 'day')}</b></div>
          <div class="kv"><span>Biggest day</span><b>${big ? inr(big.net) : '—'}${bigDate ? ` <small>${bigDate.getDate()} ${MONTHS[bigDate.getMonth()]}</small>` : ''}</b></div>
          <select id="heat-year" class="pill-select" aria-label="Year">${years.map((y) => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select>
        </div>
        <div class="heat-wrap">${heatmap(days, year)}</div>
        <div class="heat-legend">Less <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> More</div>
      </section>

      <section class="card stat-card">
        <span class="cap"><span class="ic">${ICONS.list}</span>Total orders</span>
        <div class="split"><b class="num">${num(sum.orders)}</b><span class="aside">Average<b>${inr(sum.avg)}</b></span></div>
      </section>
      <section class="card stat-card">
        <span class="cap"><span class="ic">${ICONS.card}</span>Payment</span>
        <div class="split"><b class="num word">${esc(topPay?.key || '—')}</b><span class="aside"><b>${topPay ? pct(topPay.net, sum.spent) : ''}</b>of spend</span></div>
        <div class="paybar">${payBar}</div>
        <ul class="legend two">${payLegend}</ul>
      </section>
      <section class="card stat-card">
        <span class="cap"><span class="ic">${ICONS.refund}</span>Refund Radar</span>
        <div class="split"><b class="num">${inrShort(sum.refunded)}</b><span class="aside">Refunded on<b>${plural(sum.refundOrders, 'order')}</b></span></div>
        <div class="split"><span class="aside left">Cancelled or fully refunded</span><span class="aside"><b>${plural(sum.voided, 'order')}</b></span></div>
      </section>

      <section class="card where-card">
        <span class="cap"><span class="ic">${ICONS.clock}</span>Where it goes</span>
        <div class="where">
          <div class="donut-wrap">${donut(slices)}<div class="donut-c"><b>${inrShort(sum.spent)}</b><span>${esc(range.phrase)}</span></div></div>
          <ul class="legend">${catLegend}</ul>
        </div>
      </section>
      <section class="card paper-card">
        <span class="cap"><span class="ic">${ICONS.chart}</span>Money Recap · ${year}</span>
        <div class="mm-top">
          <div class="mm-stat"><b>${inrShort(peak.net)}</b><span>Peak month · ${peak.net ? peak.label : '—'}</span></div>
          <div class="mm-stat"><b>${num(yearSum.orders)}</b><span>Orders in ${year}</span></div>
        </div>
        ${bars(months.map((m) => ({ label: m.label[0], value: m.net, sub: `${MONTHS_LONG[m.month]} · ${plural(m.count, 'order')}` })), { height: 150 })}
      </section>

      <section class="card trend-card">
        <span class="cap"><span class="ic">${ICONS.trend}</span>SpendFlow</span>
        <p class="insight">${insight || 'A few more orders and Monetra will spot your habits.'}</p>
        <div class="line-wrap">${line(series.map((m) => ({ label: m.label, value: m.net, sub: `${MONTHS_LONG[m.m]} ${m.y} · ${plural(m.count, 'order')}` })))}</div>
      </section>
      <section class="card fav-card">
        <span class="cap"><span class="ic">${ICONS.heart}</span>Favourites</span>
        <ol class="favs">${items.map((it) => `<li><span class="grow">${esc(it.name)}</span><span class="favbar"><i style="width:${(it.orders / maxItem) * 100}%"></i></span><b>${it.orders}×</b></li>`).join('') || '<li class="faint">No items yet.</li>'}</ol>
      </section>
    </div>`;
}

function countUp(el, to, dur = 1100) {
  if (!el || !to) return;
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, Math.max(0, (t - t0) / dur));
    el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))).toLocaleString('en-IN');
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
