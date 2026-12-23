// Every number the pocket shows is computed here, from the order list alone.
// Pure functions, no DOM and no chrome.*, so they run under `node --test`.

import { isVoid } from './orders.js';
import { dayKey, MONTHS, WEEKDAYS } from './format.js';

const DAY = 86400000;

// ---------------------------------------------------------------- periods
export const PERIODS = [
  { id: 'year', label: 'This year' },
  { id: 'lastyear', label: 'Last year' },
  { id: '90d', label: 'Last 90 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'all', label: 'All time' },
];

export function periodRange(id, now = Date.now()) {
  const y = new Date(now).getFullYear();
  switch (id) {
    case 'lastyear': return { from: new Date(y - 1, 0, 1).getTime(), to: new Date(y, 0, 1).getTime(), year: y - 1, phrase: 'last year' };
    case '90d': return { from: now - 90 * DAY, to: now + 1, year: y, phrase: 'in the last 90 days' };
    case '30d': return { from: now - 30 * DAY, to: now + 1, year: y, phrase: 'in the last 30 days' };
    case 'all': return { from: 0, to: Infinity, year: y, phrase: 'so far' };
    default: return { from: new Date(y, 0, 1).getTime(), to: new Date(y + 1, 0, 1).getTime(), year: y, phrase: 'this year' };
  }
}

export function inRange(orders, { from, to }) {
  return orders.filter((o) => o.at >= from && o.at < to);
}

// ---------------------------------------------------------------- summary
export function summary(orders) {
  const counted = orders.filter((o) => !isVoid(o));
  const spent = counted.reduce((s, o) => s + o.net, 0);
  const refunded = orders.reduce((s, o) => s + o.refund, 0);
  const refundOrders = orders.filter((o) => o.refund > 0).length;
  return {
    spent,
    orders: counted.length,
    all: orders.length,
    voided: orders.length - counted.length,
    refunded,
    refundOrders,
    apps: new Set(orders.map((o) => o.app)).size,
    avg: counted.length ? spent / counted.length : 0,
  };
}

/** Group, sum net, sort biggest first. keyFn may return null to skip. */
export function groupSum(orders, keyFn) {
  const m = new Map();
  for (const o of orders) {
    if (isVoid(o)) continue;
    const k = keyFn(o);
    if (k == null) continue;
    const g = m.get(k) || { key: k, net: 0, count: 0 };
    g.net += o.net;
    g.count++;
    m.set(k, g);
  }
  return [...m.values()].sort((a, b) => b.net - a.net);
}

// ------------------------------------------------------------------ days
export function byDay(orders) {
  const m = new Map();
  for (const o of orders) {
    if (isVoid(o)) continue;
    const k = dayKey(o.at);
    const g = m.get(k) || { net: 0, count: 0 };
    g.net += o.net;
    g.count++;
    m.set(k, g);
  }
  return m;
}

export function longestStreak(dayMap) {
  const days = [...dayMap.keys()].sort();
  let best = 0, run = 0, prev = null;
  for (const k of days) {
    const t = new Date(k + 'T12:00:00').getTime();
    run = prev != null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  return best;
}

export function biggestDay(dayMap) {
  let best = null;
  for (const [k, v] of dayMap) if (!best || v.net > best.net) best = { day: k, ...v };
  return best;
}

// ---------------------------------------------------------------- months
export function byMonth(orders, year) {
  const out = MONTHS.map((m, i) => ({ month: i, label: m, net: 0, count: 0 }));
  for (const o of orders) {
    if (isVoid(o)) continue;
    const d = new Date(o.at);
    if (d.getFullYear() !== year) continue;
    out[d.getMonth()].net += o.net;
    out[d.getMonth()].count++;
  }
  return out;
}

/** Month buckets between two times, for the trend line. */
export function monthSeries(orders, from, to) {
  const counted = orders.filter((o) => !isVoid(o));
  if (!counted.length) return [];
  const start = new Date(Math.max(from, Math.min(...counted.map((o) => o.at))));
  const end = new Date(Math.min(to === Infinity ? Date.now() : to - 1, Date.now()));
  const series = [];
  for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d <= end; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    series.push({ y: d.getFullYear(), m: d.getMonth(), label: MONTHS[d.getMonth()], net: 0, count: 0 });
  }
  for (const o of counted) {
    const d = new Date(o.at);
    const s = series.find((x) => x.y === d.getFullYear() && x.m === d.getMonth());
    if (s) { s.net += o.net; s.count++; }
  }
  return series;
}

// ----------------------------------------------------------------- habit
const BUCKETS = [
  { id: 'mornings', test: (h) => h >= 5 && h < 12 },
  { id: 'afternoons', test: (h) => h >= 12 && h < 17 },
  { id: 'evenings', test: (h) => h >= 17 && h < 22 },
  { id: 'late nights', test: () => true },
];

/** The most common weekday + time of day, in words: "Thursday evenings". */
export function habit(orders) {
  const counted = orders.filter((o) => !isVoid(o));
  if (counted.length < 6) return null;
  const tally = new Map();
  for (const o of counted) {
    const d = new Date(o.at);
    const b = BUCKETS.find((x) => x.test(d.getHours())).id;
    const k = `${d.getDay()}|${b}`;
    tally.set(k, (tally.get(k) || 0) + 1);
  }
  const [k, n] = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
  const [day, bucket] = k.split('|');
  return { phrase: `${WEEKDAYS[day]} ${bucket}`, share: n / counted.length, count: n };
}

// ------------------------------------------------------------------ items
export function topItems(orders, n = 6) {
  const m = new Map();
  for (const o of orders) {
    if (isVoid(o)) continue;
    for (const it of o.items) {
      const k = it.name.toLowerCase();
      const g = m.get(k) || { name: it.name, qty: 0, orders: 0 };
      g.qty += it.qty;
      g.orders++;
      m.set(k, g);
    }
  }
  return [...m.values()].sort((a, b) => b.orders - a.orders || b.qty - a.qty).slice(0, n);
}

// ------------------------------------------------------------------- flow
/**
 * Pocket → kind of spending → store. Each category keeps its top stores and
 * folds the rest into one "+N more" stop, so the map stays readable.
 */
export function flow(orders, storesPerCategory = 3) {
  const total = orders.filter((o) => !isVoid(o)).reduce((s, o) => s + o.net, 0);
  const cats = groupSum(orders, (o) => o.category);
  return {
    total,
    categories: cats.map((c) => {
      const stores = groupSum(orders.filter((o) => o.category === c.key), (o) => o.store);
      const shown = stores.slice(0, storesPerCategory);
      const rest = stores.slice(storesPerCategory);
      const more = rest.length
        ? { key: `+${rest.length} more`, net: rest.reduce((s, x) => s + x.net, 0), count: rest.reduce((s, x) => s + x.count, 0), more: true }
        : null;
      return { ...c, share: total ? c.net / total : 0, stores: more ? [...shown, more] : shown };
    }),
  };
}

// ------------------------------------------------------------------ export
const CSV_COLS = ['date', 'app', 'store', 'category', 'items', 'payment', 'status', 'amount', 'refund', 'net', 'order_id'];

/** "2026-12-18 20:15", in your own time zone: what a spreadsheet reads as a date. */
function localTime(at) {
  const d = new Date(at), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function toCSV(orders, appName = (id) => id) {
  const cell = (v) => {
    let s = String(v ?? '');
    // A name that starts like a formula would run as one in a spreadsheet.
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = orders.map((o) => [
    localTime(o.at),
    appName(o.app),
    o.store,
    o.category,
    o.items.map((i) => (i.qty > 1 ? `${i.qty}x ${i.name}` : i.name)).join('; '),
    o.payment,
    o.status,
    o.gross,
    o.refund,
    o.net,
    o.id,
  ].map(cell).join(','));
  return [CSV_COLS.join(','), ...rows].join('\n');
}
