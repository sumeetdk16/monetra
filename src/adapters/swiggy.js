// Swiggy: food orders. Instamart (src/adapters/instamart.js) reads the same
// route and keeps the grocery orders this one leaves out, so each order lands
// under one app only.
//
// Reads the same order-history endpoint the "My Account → Orders" page uses,
// from inside a swiggy.com tab, so it carries the cookies of the account you
// are already signed in to. It pages backwards by last order id.
//
// NOTE: this endpoint is not a public API. Field names were written from the
// shape it has returned in the past and are read defensively; verify against
// a real account (DevTools → Network on /my-account/orders) before shipping.

import { makeOrder, normalizePayment, normalizeStatus, parseAmount } from '../shared/orders.js';

/** Runs inside the swiggy.com tab. Must not reference anything outside itself. */
export async function inPage({ knownIds = [], maxPages = 80, only = '' } = {}) {
  const known = new Set(knownIds);
  // only: 'food' or 'groceries' keeps one side of the account. Instamart rows
  // carry a DASH / INSTAMART type, or the store name "Instamart".
  const isGrocery = (o) => /instamart|dash|grocer|minis/i.test(
    [o.order_type, o.business_type, o.cart_type, o.restaurant_type, o.restaurant_name, o.store_name].filter(Boolean).join(' '));
  const out = [];
  let lastId = '';
  for (let page = 0; page < maxPages; page++) {
    let res;
    try {
      res = await fetch(`${location.origin}/dapi/order/all?order_id=${encodeURIComponent(lastId)}`, {
        credentials: 'include',
        headers: { accept: 'application/json' },
      });
    } catch (e) {
      return { ok: false, error: 'network', detail: String(e) };
    }
    if (res.status === 401 || res.status === 403) return { ok: false, error: 'signin' };
    if (!res.ok) return { ok: false, error: 'http', detail: `HTTP ${res.status}` };
    let json;
    try { json = await res.json(); } catch { return { ok: false, error: 'format', detail: 'Response was not JSON' }; }
    if (page === 0 && (json?.statusCode === 1 || json?.data == null)) return { ok: false, error: 'signin' };
    const orders = json?.data?.orders || [];
    if (!orders.length) break;

    let sawKnown = false;
    for (const o of orders) {
      const id = String(o.order_id ?? o.orderId ?? '');
      if (!id) continue;
      if (only && isGrocery(o) !== (only === 'groceries')) continue;
      if (known.has(id)) sawKnown = true;
      out.push({
        id,
        time: o.order_time ?? o.orderTime ?? o.ordered_time,
        total: o.order_total ?? o.net_total ?? o.orderTotal,
        store: o.restaurant_name ?? o.restaurantName ?? o.store_name,
        type: [o.order_type, o.business_type, o.cart_type, o.restaurant_type].filter(Boolean).join(' '),
        items: (o.order_items || o.orderItems || []).map((i) => ({ name: i.name, qty: i.quantity })),
        payment: o.payment_method ?? o.paymentMethod ?? o.payment_transactions?.[0]?.paymentMethod,
        status: o.order_status ?? o.orderStatus ?? o.order_delivery_status,
        refund: o.refund_amount ?? o.refundAmount ?? 0,
      });
    }
    // Incremental sync: once a page holds an order we already have, stop.
    if (sawKnown) break;
    lastId = String(orders[orders.length - 1].order_id ?? '');
    if (!lastId) break;
    // No pause between pages: each one needs the last id of the one before,
    // so they already go one at a time, and a background tab turned a 350 ms
    // sleep into a second or more per page.
  }
  return { ok: true, orders: out };
}

// The Swiggy card keeps food; Instamart has its own card.
export const options = { only: 'food' };

export function normalize(r) {
  const groceries = /instamart|dash|grocer|minis/i.test(`${r.type} ${r.store}`);
  // order_time is "YYYY-MM-DD HH:mm:ss" in local (IST) time.
  const at = typeof r.time === 'number' ? r.time : Date.parse(String(r.time || '').replace(' ', 'T'));
  return makeOrder({
    app: 'swiggy',
    id: r.id,
    store: groceries && !r.store ? 'Instamart' : r.store,
    category: groceries ? 'Groceries' : 'Food',
    items: r.items,
    gross: parseAmount(r.total),
    refund: parseAmount(r.refund),
    status: normalizeStatus(r.status),
    payment: normalizePayment(r.payment),
    at: Number.isFinite(at) ? at : Date.now(),
  });
}
