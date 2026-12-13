// Swiggy Instamart: grocery orders.
//
// Instamart lives on swiggy.com and its orders come back from the same
// order-history route as Swiggy food (see swiggy.js), tagged DASH / INSTAMART.
// This adapter reads that route and keeps only those, filed under Instamart.
//
// NOTE: unverified against a live account, like the Swiggy reader: check the
// first sync against the Instamart orders in the Swiggy app.

import { makeOrder, normalizePayment, normalizeStatus, parseAmount } from '../shared/orders.js';
import { inPage } from './swiggy.js';

export { inPage };
export const options = { only: 'groceries' };

/** Orders Swiggy filed before Instamart had its own card: move them here. */
export const replaces = 'swiggy';

export function normalize(r) {
  const at = typeof r.time === 'number' ? r.time : Date.parse(String(r.time || '').replace(' ', 'T'));
  return makeOrder({
    app: 'instamart',
    id: r.id,
    store: 'Instamart',
    category: 'Groceries',
    items: r.items,
    gross: parseAmount(r.total),
    refund: parseAmount(r.refund),
    status: normalizeStatus(r.status),
    payment: normalizePayment(r.payment),
    at: Number.isFinite(at) ? at : Date.now(),
  });
}
