import { test } from 'node:test';
import assert from 'node:assert/strict';

import { makeOrder, parseAmount, normalizePayment, normalizeStatus, isVoid } from '../src/shared/orders.js';
import { summary, byDay, longestStreak, biggestDay, byMonth, flow, habit, toCSV, periodRange, inRange } from '../src/shared/analytics.js';
import { inr, inrShort, esc } from '../src/shared/format.js';
import { generateSample } from '../src/shared/sample.js';
import { appForUrl } from '../src/shared/apps.js';
import * as swiggy from '../src/adapters/swiggy.js';
import * as zomato from '../src/adapters/zomato.js';
import * as amazon from '../src/adapters/amazon.js';
import * as instamart from '../src/adapters/instamart.js';
import { appsForUrl, sharesOrigin, appById } from '../src/shared/apps.js';

const at = (s) => new Date(s).getTime();
const o = (p) => makeOrder({ app: 'x', id: Math.random().toString(36).slice(2), store: 'S', category: 'Food', gross: 100, at: at('2026-03-05T20:00'), ...p });

test('format: Indian grouping and short forms', () => {
  assert.equal(inr(119211), '₹1,19,211');
  assert.equal(inr(0), '₹0');
  assert.equal(inrShort(950), '₹950');
  assert.equal(inrShort(56118), '₹56.1K');
  assert.equal(inrShort(119211), '₹1.2L');
  assert.equal(inrShort(25000000), '₹2.5Cr');
  assert.equal(esc('<img onerror=x>'), '&lt;img onerror=x&gt;');
});

test('orders: amounts, payment and status normalise', () => {
  assert.equal(parseAmount('₹1,234.50'), 1234.5);
  assert.equal(parseAmount('Rs. 99'), 99);
  assert.equal(normalizePayment('PhonePe UPI'), 'UPI');
  assert.equal(normalizePayment('HDFC Credit Card'), 'Card');
  assert.equal(normalizePayment('Cash on Delivery'), 'Cash / COD');
  assert.equal(normalizePayment('Amazon Pay balance'), 'Wallet');
  assert.equal(normalizeStatus('Order Cancelled'), 'cancelled');
  assert.equal(normalizeStatus('Delivered'), 'completed');
  assert.equal(normalizeStatus('Arriving tomorrow'), 'pending');
});

test('orders: cancellations and refunds net out', () => {
  const c = o({ status: 'cancelled', gross: 930 });
  assert.equal(c.net, 0);
  assert.equal(c.refund, 930);
  assert.ok(isVoid(c));
  const p = o({ gross: 500, refund: 200 });
  assert.equal(p.status, 'partial');
  assert.equal(p.net, 300);
  assert.ok(!isVoid(p));
});

test('summary: spent excludes void orders, refunds counted', () => {
  const list = [o({ gross: 100 }), o({ gross: 200 }), o({ gross: 50, status: 'cancelled' }), o({ gross: 400, refund: 100 })];
  const s = summary(list);
  assert.equal(s.spent, 100 + 200 + 300);
  assert.equal(s.orders, 3);
  assert.equal(s.voided, 1);
  assert.equal(s.refunded, 150);
  assert.equal(s.refundOrders, 2);
});

test('days: streak and biggest day', () => {
  const list = ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-05'].map((d, i) => o({ at: at(`${d}T12:00`), gross: 100 * (i + 1) }));
  const m = byDay(list);
  assert.equal(m.size, 4);
  assert.equal(longestStreak(m), 3);
  assert.equal(biggestDay(m).day, '2026-01-05');
});

test('months and period ranges', () => {
  const list = [o({ at: at('2026-02-10T10:00'), gross: 300 }), o({ at: at('2025-02-10T10:00'), gross: 999 })];
  const months = byMonth(list, 2026);
  assert.equal(months[1].net, 300);
  assert.equal(months.reduce((s, m) => s + m.net, 0), 300);
  const now = at('2026-12-10T12:00');
  assert.equal(inRange(list, periodRange('year', now)).length, 1);
  assert.equal(inRange(list, periodRange('lastyear', now)).length, 1);
  assert.equal(inRange(list, periodRange('all', now)).length, 2);
});

test('flow: categories hold top stores and fold the rest', () => {
  const list = ['A', 'B', 'C', 'D', 'E'].map((s, i) => o({ store: s, gross: 100 * (5 - i) }));
  const f = flow(list, 3);
  assert.equal(f.categories.length, 1);
  const stores = f.categories[0].stores;
  assert.equal(stores.length, 4);
  assert.equal(stores[3].more, true);
  assert.equal(stores[3].net, 200 + 100);
});

test('habit names the busiest weekday and time', () => {
  // 2026-03-05 is a Thursday
  const list = Array.from({ length: 8 }, () => o({ at: at('2026-03-05T20:30') }));
  assert.equal(habit(list).phrase, 'Thursday evenings');
});

test('csv quotes cells that need it', () => {
  const csv = toCSV([o({ store: 'Roll, "Republic"', items: [{ name: 'Fries', qty: 2 }] })]);
  assert.match(csv, /"Roll, ""Republic"""/);
  assert.match(csv, /2x Fries/);
});

test('sample pocket is deterministic and well formed', () => {
  const now = at('2026-12-10T12:00');
  const a = generateSample(now), b = generateSample(now);
  assert.equal(a.length, b.length);
  assert.ok(a.length > 150, `expected a full year, got ${a.length}`);
  assert.ok(a.every((x) => x.sample && x.app === 'sample' && x.at <= now && x.net >= 0));
  assert.ok(new Set(a.map((x) => x.uid)).size === a.length);
});

test('apps: url → app', () => {
  assert.equal(appForUrl('https://www.swiggy.com/my-account/orders')?.id, 'swiggy');
  assert.equal(appForUrl('https://www.amazon.in/gp/css/order-history')?.id, 'amazon');
  assert.equal(appForUrl('https://example.com/'), null);
  assert.deepEqual(appsForUrl('https://www.swiggy.com/instamart').map((a) => a.id), ['swiggy', 'instamart']);
  assert.equal(appForUrl('https://www.meesho.com/my-orders')?.id, 'meesho');
  assert.deepEqual(sharesOrigin(appById('instamart')).map((a) => a.id), ['swiggy']);
  assert.deepEqual(sharesOrigin(appById('meesho')), []);
});

test('swiggy and instamart split one order route', async () => {
  const rows = [
    { order_id: 1, order_time: '2026-10-26 20:15:00', order_total: 160, restaurant_name: 'Demo Eats', order_type: 'regular' },
    { order_id: 2, order_time: '2026-10-26 08:00:00', order_total: 300, restaurant_name: 'Instamart', order_type: 'DASH' },
  ];
  const saved = { fetch: globalThis.fetch, location: globalThis.location };
  let calls = 0;
  globalThis.location = { origin: 'https://www.swiggy.com' };
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ statusCode: 0, data: { orders: calls++ ? [] : rows } }) });
  try {
    const food = await swiggy.inPage({ ...swiggy.options });
    calls = 0;
    const im = await instamart.inPage({ ...instamart.options });
    assert.deepEqual(food.orders.map((o) => o.id), ['1']);
    assert.deepEqual(im.orders.map((o) => o.id), ['2']);
    const o = instamart.normalize(im.orders[0]);
    assert.equal(o.uid, 'instamart:2');
    assert.equal(o.category, 'Groceries');
    assert.equal(instamart.replaces, 'swiggy');
  } finally {
    globalThis.fetch = saved.fetch;
    globalThis.location = saved.location;
  }
});

test('adapters: inPage functions are self-contained', () => {
  // executeScript serialises the function: any free variable would be a ReferenceError in the tab.
  for (const a of [swiggy, zomato, amazon]) {
    const src = a.inPage.toString();
    assert.doesNotMatch(src, /\b(makeOrder|parseAmount|normalize\w*|store|chrome)\b\s*\(/, 'inPage references module scope');
  }
});

test('swiggy normalise', () => {
  const r = swiggy.normalize({ id: '123', time: '2026-10-26 20:15:00', total: 160, store: 'Demo Eats', type: '', items: [{ name: 'Paneer', qty: '2' }], payment: 'UPI', status: 'Delivered' });
  assert.equal(r.uid, 'swiggy:123');
  assert.equal(r.category, 'Food');
  assert.equal(r.items[0].qty, 2);
  assert.equal(new Date(r.at).getDate(), 26);
  const im = swiggy.normalize({ id: '9', time: '2026-10-26 08:00:00', total: 300, store: 'Instamart', type: 'DASH' });
  assert.equal(im.category, 'Groceries');
});

test('zomato normalise and dish parsing', () => {
  assert.deepEqual(zomato.parseDishes('2 x Masala Dosa, 1 x Cold Coffee, Extra, cheese'), [
    { name: 'Masala Dosa', qty: 2 },
    { name: 'Cold Coffee, Extra, cheese', qty: 1 },
  ]);
  const r = zomato.normalize({ id: '77', total: '₹413.50', date: 'June 03, 2026 at 09:15 PM', dishes: '1 x Thali', store: 'Demo', status: 'Delivered' });
  assert.equal(r.gross, 413.5);
  assert.equal(new Date(r.at).getMonth(), 5);
  assert.equal(new Date(r.at).getHours(), 21);
});

test('amazon normalise', () => {
  const r = amazon.normalize({ id: '403-1234567-1234567', placed: '12 October 2026', total: '1,299.00', items: ['Desk Lamp'], status: 'Cancelled' });
  assert.equal(r.status, 'cancelled');
  assert.equal(r.net, 0);
  assert.equal(new Date(r.at).getDate(), 12);
});
