// Zomato: delivery orders.
//
// Reads the paginated order-history route the zomato.com "Order history" page
// loads, from inside a zomato.com tab with your own session.
//
// NOTE: not a public API. The shape below (sections → entity ids → entities)
// is what the route has returned historically; verify in DevTools → Network on
// your profile's order history before shipping.

import { makeOrder, normalizePayment, normalizeStatus, parseAmount } from '../shared/orders.js';

/** Runs inside the zomato.com tab. Self-contained. */
export async function inPage({ knownIds = [], maxPages = 60 } = {}) {
  const known = new Set(knownIds);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Signed out, zomato.com shows "Log in" / "Sign up" in its header.
  const signedOut = () => [...document.querySelectorAll('a, button, [role="button"], span, p')]
    .some((e) => e.offsetParent && /^(log ?in|sign ?up)$/i.test((e.textContent || '').trim()));
  const out = [];
  let totalPages = 1;
  for (let page = 1; page <= Math.min(totalPages, maxPages); page++) {
    let res;
    try {
      res = await fetch(`${location.origin}/webroutes/user/orders?page=${page}`, {
        credentials: 'include',
        headers: { accept: 'application/json' },
      });
    } catch (e) {
      return { ok: false, error: 'network', detail: String(e) };
    }
    if (res.status === 401 || res.status === 403) return { ok: false, error: 'signin' };
    if (!res.ok) return signedOut() ? { ok: false, error: 'signin' } : { ok: false, error: 'http', detail: `HTTP ${res.status}` };
    let json;
    try { json = await res.json(); } catch {
      return signedOut() ? { ok: false, error: 'signin' } : { ok: false, error: 'format', detail: 'Response was not JSON' };
    }

    const section = json?.sections?.SECTION_USER_ORDER_HISTORY;
    if (!section) return page === 1 ? { ok: false, error: 'signin' } : { ok: true, orders: out };
    // Signed out, this route still answers 200 with an empty history, the same
    // as an account with no orders. Tell the two apart by the page's header,
    // so a signed-out read opens the sign-in flow; signed in, an empty history
    // is simply 0 orders.
    if (page === 1 && !known.size && !Number(section.count)) {
      return signedOut() ? { ok: false, error: 'signin' } : { ok: true, orders: [] };
    }
    totalPages = Number(section.totalPages) || 1;
    const ids = (section.entities || []).flatMap((e) => e.entity_ids || []);
    const entities = json?.entities?.ORDER || {};

    let sawKnown = false;
    for (const id of ids) {
      const o = entities[id];
      if (!o) continue;
      if (known.has(String(o.orderId ?? id))) sawKnown = true;
      out.push({
        id: String(o.orderId ?? id),
        total: o.totalCost ?? o.total_cost,
        date: o.orderDate ?? o.order_date,
        dishes: o.dishString ?? '',
        store: o.resInfo?.name ?? o.restaurant?.name,
        status: o.deliveryDetails?.deliveryLabel ?? o.deliveryDetails?.deliveryMessage ?? o.orderStatus ?? o.status,
        payment: o.paymentMethod ?? o.paymentStatusText ?? '',
      });
    }
    if (sawKnown) break;
    await sleep(350);
  }
  return { ok: true, orders: out };
}

/** "2 x Masala Dosa, 1 x Cold Coffee" → [{ name, qty }] */
export function parseDishes(s) {
  return String(s || '')
    .split(/,\s*(?=\d+\s*x\s)/i)
    .map((part) => {
      const m = part.trim().match(/^(\d+)\s*x\s*(.+)$/i);
      return m ? { name: m[2].trim(), qty: Number(m[1]) } : { name: part.trim(), qty: 1 };
    })
    .filter((i) => i.name);
}

export function normalize(r) {
  // "June 03, 2026 at 09:15 PM"
  const at = Date.parse(String(r.date || '').replace(/\s+at\s+/i, ' '));
  return makeOrder({
    app: 'zomato',
    id: r.id,
    store: r.store,
    category: 'Food',
    items: parseDishes(r.dishes),
    gross: parseAmount(r.total),
    status: normalizeStatus(r.status),
    payment: normalizePayment(r.payment),
    at: Number.isFinite(at) ? at : Date.now(),
  });
}
