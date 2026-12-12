// Amazon India: order history, read from the order-history pages themselves.
//
// Amazon has no JSON route for this, so the adapter fetches the same HTML
// pages you would scroll through (one year at a time, ten orders a page) and
// reads each order card. It matches on visible text ("Order placed",
// "Total", the order number pattern) as well as class names, because the
// class names change more often than the words.
//
// NOTE: payment method is not shown on the list page, so Amazon orders come
// in as "Other" until the adapter also reads each order's details page.

import { makeOrder, normalizeStatus, parseAmount } from '../shared/orders.js';

/** Runs inside the amazon.in tab. Self-contained. */
export async function inPage({ knownIds = [], yearsBack = 2, maxPagesPerYear = 30 } = {}) {
  const known = new Set(knownIds);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const out = [];
  const thisYear = new Date().getFullYear();

  for (let year = thisYear; year >= thisYear - yearsBack; year--) {
    for (let page = 0; page < maxPagesPerYear; page++) {
      const url = `${location.origin}/your-orders/orders?timeFilter=year-${year}&startIndex=${page * 10}`;
      let res;
      try {
        res = await fetch(url, { credentials: 'include' });
      } catch (e) {
        return { ok: false, error: 'network', detail: String(e) };
      }
      // Signed out, Amazon redirects to /ap/signin, or (newer) /ax/claim.
      if (/\/(ap\/(signin|mfa|cvf)|ax\/claim)/.test(res.url)) return { ok: false, error: 'signin' };
      if (!res.ok) return { ok: false, error: 'http', detail: `HTTP ${res.status}` };
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      if (doc.querySelector('form[name="signIn"], #ap_email, #ap_email_login, form[action*="/ax/claim"], form[action*="/ap/signin"], input[type="password"]')) {
        return { ok: false, error: 'signin' };
      }

      const cards = [...doc.querySelectorAll('.order-card, .js-order-card, .a-box-group.order')];
      if (!cards.length) {
        // A real orders page says how many orders the year holds; a first read
        // that finds no orders page at all is a sign-in or a redesign.
        if (year === thisYear && page === 0 && !known.size &&
            !doc.querySelector('#controlsContainer, #time-filter, .num-orders, [name="timeFilter"]') &&
            !/orders? placed in|looks like you haven.t placed an order/i.test(clean(doc.body?.textContent))) {
          return { ok: false, error: 'signin' };
        }
        break;
      }

      let sawKnown = false;
      for (const card of cards) {
        const text = clean(card.textContent);
        const id = (text.match(/\b([0-9D]\d{2}-\d{7}-\d{7})\b/) || [])[1];
        if (!id) continue;
        if (known.has(id)) sawKnown = true;
        const placed = (text.match(/Order placed\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i) || [])[1];
        const total = (text.match(/Total\s+(?:₹|Rs\.?)\s*([\d,]+(?:\.\d+)?)/i) || [])[1];
        const titles = [...card.querySelectorAll('.yohtmlc-product-title, [data-component="itemTitle"], .a-fixed-left-grid-col.a-col-right a.a-link-normal')]
          .map((a) => clean(a.textContent))
          .filter((t) => t && t.length > 2 && !/^(buy it again|view your item|track package)$/i.test(t));
        const statusEl = card.querySelector('.delivery-box__primary-text, .yohtmlc-shipment-status-primaryText, .js-shipment-info-container .a-text-bold');
        const status = clean(statusEl?.textContent) || (text.match(/\b(Cancelled|Refunded|Returned|Return complete|Delivered|Arriving[^.]*|Shipped)\b/i) || [])[1] || '';
        out.push({ id, placed, total, items: [...new Set(titles)].slice(0, 8), status });
      }
      if (sawKnown) return { ok: true, orders: out };
      if (cards.length < 10) break;
      await sleep(600);
    }
  }
  return { ok: true, orders: out };
}

export function normalize(r) {
  const at = Date.parse(r.placed || '');
  return makeOrder({
    app: 'amazon',
    id: r.id,
    store: 'Amazon',
    category: 'Shopping',
    items: (r.items || []).map((name) => ({ name, qty: 1 })),
    gross: parseAmount(r.total),
    status: normalizeStatus(r.status),
    payment: 'Other',
    // Amazon shows a date, not a time: pin it to midday so it lands on the right day.
    at: Number.isFinite(at) ? at + 12 * 3600 * 1000 : Date.now(),
  });
}
