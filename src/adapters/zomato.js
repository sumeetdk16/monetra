// Zomato: delivery orders.
//
// Reads the paginated order-history route the zomato.com "Order history" page
// loads, from inside a zomato.com tab with your own session.
//
// NOTE: not a public API. The shape below (sections → entity ids → entities)
// is what the route has returned historically; verify in DevTools → Network on
// your profile's order history before shipping.

import { makeOrder, normalizePayment, normalizeStatus, parseAmount } from '../shared/orders.js';

/**
 * Runs inside the zomato.com tab. Self-contained.
 *
 * Page 1 says how many pages there are. An incremental sync usually stops
 * there; a first sync fetches the rest a few at a time in parallel instead of
 * one after another, and without sleeping between them: in a background tab
 * Chrome stretches every setTimeout to a second or more, so a 350 ms pause per
 * page added up to a minute on a long history.
 */
export async function inPage({ knownIds = [], maxPages = 60, parallel = 4 } = {}) {
  const known = new Set(knownIds);
  // Signed out, zomato.com shows "Log in" / "Sign up" in its header.
  const signedOut = () => [...document.querySelectorAll('a, button, [role="button"], span, p')]
    .some((e) => e.offsetParent && /^(log ?in|sign ?up)$/i.test((e.textContent || '').trim()));

  async function getPage(page) {
    let res;
    for (let attempt = 0; ; attempt++) {
      try {
        res = await fetch(`${location.origin}/webroutes/user/orders?page=${page}`, {
          credentials: 'include',
          headers: { accept: 'application/json' },
        });
      } catch (e) {
        return { fail: { ok: false, error: 'network', detail: String(e) } };
      }
      // Asked too fast: back off once, then give up like any other refusal.
      if (res.status === 429 && attempt === 0) { await new Promise((r) => setTimeout(r, 1500)); continue; }
      break;
    }
    if (res.status === 401 || res.status === 403) return { fail: { ok: false, error: 'signin' } };
    if (!res.ok) return { fail: signedOut() ? { ok: false, error: 'signin' } : { ok: false, error: 'http', detail: `HTTP ${res.status}` } };
    try { return { json: await res.json() }; } catch {
      return { fail: signedOut() ? { ok: false, error: 'signin' } : { ok: false, error: 'format', detail: 'Response was not JSON' } };
    }
  }

  /** Rows of one page, in order, and whether one of them is already stored. */
  function rows(json) {
    const section = json?.sections?.SECTION_USER_ORDER_HISTORY;
    const ids = (section?.entities || []).flatMap((e) => e.entity_ids || []);
    const entities = json?.entities?.ORDER || {};
    const list = [];
    let sawKnown = false;
    for (const id of ids) {
      const o = entities[id];
      if (!o) continue;
      if (known.has(String(o.orderId ?? id))) sawKnown = true;
      list.push({
        id: String(o.orderId ?? id),
        total: o.totalCost ?? o.total_cost,
        date: o.orderDate ?? o.order_date,
        dishes: o.dishString ?? '',
        store: o.resInfo?.name ?? o.restaurant?.name,
        status: o.deliveryDetails?.deliveryLabel ?? o.deliveryDetails?.deliveryMessage ?? o.orderStatus ?? o.status,
        payment: o.paymentMethod ?? o.paymentStatusText ?? '',
      });
    }
    return { section, list, sawKnown };
  }

  const first = await getPage(1);
  if (first.fail) return first.fail;
  const p1 = rows(first.json);
  if (!p1.section) return { ok: false, error: 'signin' };
  // Signed out, this route still answers 200 with an empty history, the same
  // as an account with no orders. Tell the two apart by your saved addresses,
  // which it refuses (401) to a visitor, and by the page's header; signed in,
  // an empty history is simply 0 orders. Checked with orders already stored
  // too: a session that ran out must not look like "nothing new".
  if (!Number(p1.section.count)) {
    const door = await fetch(`${location.origin}/webroutes/user/address`, {
      credentials: 'include', headers: { accept: 'application/json' },
    }).then((r) => r.status, () => 0);
    return door === 401 || door === 403 || signedOut() ? { ok: false, error: 'signin' } : { ok: true, orders: [] };
  }
  const out = [...p1.list];
  if (p1.sawKnown) return { ok: true, orders: out };

  const last = Math.min(Number(p1.section.totalPages) || 1, maxPages);
  for (let from = 2; from <= last; from += parallel) {
    const pages = [];
    for (let p = from; p < from + parallel && p <= last; p++) pages.push(p);
    const got = await Promise.all(pages.map(getPage));
    let stop = false;
    for (const g of got) {
      if (g.fail) return g.fail;
      const r = rows(g.json);
      if (!r.section || !r.list.length) { stop = true; break; } // ran past the end
      out.push(...r.list);
      if (r.sawKnown) { stop = true; break; }
    }
    if (stop) break;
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
