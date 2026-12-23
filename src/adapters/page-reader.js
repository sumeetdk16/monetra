// The page reader: one adapter for apps whose orders live only on a page that
// the site draws in the browser (Blinkit, Zepto, Flipkart, Myntra, JioMart).
//
// The worker opens the app's own "My orders" page in a background tab, signed
// in as you, and injects inPage(). It waits for the list to draw, then reads it
// the way you would: it looks for the largest run of look-alike siblings that
// each show a date and a rupee amount (one card per order), and pulls the date,
// total, status, refund, items and payment out of each card's visible text.
// It scrolls, or presses "Load more", until it meets an order it already has,
// passes the "how far back" limit, or runs out of orders.
//
// Matching on what the page *says* rather than its class names keeps it working
// across most redesigns. It is still unverified against live accounts: the
// first sync of each app should be checked by eye against the site.

import { makeOrder, normalizePayment, normalizeStatus, parseAmount } from '../shared/orders.js';

/**
 * Runs inside the app's tab. Serialised by chrome.scripting, so it must not
 * reference anything outside itself; everything app-specific arrives in opts.
 */
export async function inPage(opts = {}) {
  const { knownIds = [], yearsBack = 2, maxRounds = 40, settleMs = 1500, waitMs = 20000, budgetMs = 60000 } = opts;
  // Time limits, not counts: a tab left in the background for a while gets its
  // timers slowed to about once a minute, and 25 short waits became 25 minutes
  // of "Syncing".
  const started = Date.now();
  const late = (ms) => Date.now() - started > ms;
  const known = new Set(knownIds);
  /**
   * Wait until the page draws something new, or `ms` at most. A fixed sleep
   * paid its full length every round even when the next orders were already
   * on screen, and background tabs stretch timers to a second or more; a
   * MutationObserver wakes us the moment the list grows, timers or not.
   * Only nodes that carry a price count, so a loading spinner appearing does
   * not pass for "the next orders are in".
   */
  const changed = (ms) => new Promise((resolve) => {
    let timer;
    const obs = new MutationObserver((recs) => {
      for (const r of recs) {
        for (const n of r.addedNodes) if (/₹|rs\.?\s?\d/i.test(n.textContent || '')) return done();
      }
    });
    function done() { obs.disconnect(); clearTimeout(timer); resolve(); }
    obs.observe(document.body, { childList: true, subtree: true });
    timer = setTimeout(done, ms);
  });
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const now = new Date();
  const cutoff = new Date(now.getFullYear() - yearsBack, 0, 1).getTime();

  const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const M = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
  const DATE_RES = [
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${M},?\\s*(\\d{4})?`, 'i'),     // 12 Mar 2025, 12th March
    new RegExp(`\\b${M}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s*(\\d{4})?`, 'i'),     // Mar 12, 2025
    /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/,                              // 12/03/2025
  ];
  const MONEY = /(?:₹|rs\.?\s|inr\s)\s*([\d,]+(?:\.\d{1,2})?)/gi;

  function findDate(text) {
    // Prefer the date that follows "ordered / placed on", then any date.
    const lead = text.match(/(?:ordered|placed|order date)(?:\s+on)?\s*:?\s*(.{0,70})/i);
    for (const t of lead ? [lead[1], text] : [text]) {
      for (let k = 0; k < DATE_RES.length; k++) {
        const m = t.match(DATE_RES[k]);
        if (!m) continue;
        let d, mo, y;
        if (k === 0) { d = +m[1]; mo = MON[m[2].slice(0, 3).toLowerCase()]; y = m[3]; }
        else if (k === 1) { mo = MON[m[1].slice(0, 3).toLowerCase()]; d = +m[2]; y = m[3]; }
        else { d = +m[1]; mo = +m[2] - 1; y = m[3]; }
        if (!(d >= 1 && d <= 31 && mo >= 0 && mo <= 11)) continue;
        y = y ? +(String(y).length === 2 ? `20${y}` : y) : now.getFullYear();
        const tm = t.slice(m.index, m.index + 60).match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
        let h = 12, min = 0; // a date with no time lands at midday
        if (tm) { h = +tm[1] % 12 + (/pm/i.test(tm[3] || '') ? 12 : 0); if (!tm[3]) h = +tm[1]; min = +tm[2]; }
        let at = new Date(y, mo, d, h, min).getTime();
        if (!m[3] && k < 2 && at > Date.now() + 864e5) at = new Date(y - 1, mo, d, h, min).getTime();
        return at;
      }
    }
    return null;
  }
  const hasDate = (t) => DATE_RES.some((re) => re.test(t));
  const hasMoney = (t) => { MONEY.lastIndex = 0; return MONEY.test(t); };

  /** Money in this card, skipping struck-out MRPs. */
  function amounts(card) {
    const struck = new Set([...card.querySelectorAll('s, del, strike, [style*="line-through"]')].map((e) => clean(e.textContent)));
    const out = [];
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    let prev = '';
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const txt = clean(n.textContent);
      if (!txt) continue;
      const host = n.parentElement;
      const isStruck = struck.has(txt) || getComputedStyle(host).textDecorationLine.includes('line-through');
      MONEY.lastIndex = 0;
      // "₹" can sit in its own node next to the number
      const joined = /^(₹|rs\.?|inr)$/i.test(prev) ? `₹${txt}` : txt;
      for (const m of joined.matchAll(MONEY)) if (!isStruck) out.push({ v: parseFloat(m[1].replace(/,/g, '')), at: joined });
      prev = txt;
    }
    return out;
  }

  /**
   * The biggest group of same-shaped siblings that each look like an order.
   * innerText forces layout, and asking it of every element on a heavy page
   * (Blinkit, Zepto) can freeze or crash the tab; so filter on textContent,
   * which costs nothing, and ask innerText only of the few that pass.
   */
  function findCards() {
    let best = null;
    for (const el of document.body.querySelectorAll('*')) {
      if (el.children.length < 2) continue;
      const groups = new Map();
      for (const c of el.children) {
        const sig = `${c.tagName}.${String(c.className?.baseVal ?? c.className ?? '').replace(/\d+/g, '')}`;
        if (!groups.has(sig)) groups.set(sig, []);
        groups.get(sig).push(c);
      }
      for (const list of groups.values()) {
        if (list.length < 2 && !(list.length === 1 && el.children.length === 1)) continue;
        const hits = list.filter((c) => {
          const raw = c.textContent || '';
          if (raw.length > 6000 || !hasMoney(raw)) return false;
          const t = c.innerText || '';
          return t.length < 2500 && hasMoney(t) && hasDate(t);
        });
        if (hits.length >= 2 && (!best || hits.length > best.length)) best = hits;
      }
    }
    if (best) return best;
    // Zepto lists each order as a link to /order/<id>, and an account with a
    // single order has no run of siblings: take the smallest box around each
    // order link that shows a date and an amount and holds only that order.
    const out = new Set();
    for (const a of document.querySelectorAll('a[href*="/order"]')) {
      let el = a;
      for (let up = 0; el && el !== document.body && up < 6; up++, el = el.parentElement) {
        if (el.querySelectorAll('a[href*="/order"]').length > 1) break;
        const raw = el.textContent || '';
        if (raw.length > 6000) break;
        if (hasMoney(raw) && hasDate(el.innerText || '')) { out.add(el); break; }
      }
    }
    return [...out];
  }

  // The page's own content, without its header, footer and menus: those
  // carry a "My Orders" link and offer prices on every page of the site, which
  // made an empty orders page look like one that failed to draw.
  const CHROME = 'header, footer, nav, [role="banner"], [role="contentinfo"], [role="navigation"]';
  const inContent = (el) => !el.closest(CHROME);
  function contentText() {
    const body = document.body.cloneNode(true);
    body.querySelectorAll(`${CHROME}, script, style, noscript`).forEach((e) => e.remove());
    // Join text nodes with a space: textContent runs "the page" and the next
    // line together into "the pageTry", which no word match can see.
    const parts = [];
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) parts.push(n.textContent);
    return clean(parts.join(' '));
  }
  /** Links to orders in the content, other than this very page. */
  const contentOrderLinks = () => [...document.querySelectorAll('a[href*="/order"]')]
    .filter((a) => inContent(a) && a.pathname.replace(/\/$/, '') !== location.pathname.replace(/\/$/, ''));

  /** A "page not found" screen: the shop has moved its orders page. */
  const notFound = () => /\b(page not found|(couldn['’]?t|could not|can['’]?t|cannot) find (the|this) page|page (you are looking for |you requested )?(does not|doesn['’]?t) exist|404)\b/i.test(contentText());
  /** Where the site's own "My Orders" link points now. */
  function ordersLink() {
    const a = [...document.querySelectorAll('a[href]')]
      .find((l) => /^(my )?orders?$/i.test(clean(l.textContent)) && l.pathname.replace(/\/$/, '') !== location.pathname.replace(/\/$/, ''));
    return a && a.origin === location.origin ? a.href : null;
  }

  /** What the page showed, for an error a person can send back to us. */
  function describe() {
    const text = contentText();
    MONEY.lastIndex = 0;
    const prices = (text.match(MONEY) || []).length;
    return `on ${location.host}${location.pathname} (${prices} prices, ${contentOrderLinks().length} order links, ${hasDate(text) ? 'dates' : 'no dates'} seen)`;
  }

  function read(card) {
    const text = clean(card.innerText);
    const lines = (card.innerText || '').split('\n').map(clean).filter(Boolean);
    const money = amounts(card);
    const totalHit = money.find((m) => /total|paid|amount|grand|bill/i.test(m.at)) ||
      (() => { const t = text.match(/(?:total|paid|amount|grand total|bill)\D{0,20}(?:₹|rs\.?)\s*([\d,]+(?:\.\d+)?)/i); return t && { v: parseFloat(t[1].replace(/,/g, '')) }; })();
    const total = totalHit ? totalHit.v : money.reduce((mx, m) => Math.max(mx, m.v), 0);
    const refundM = text.match(/refund(?:ed| of| amount)?[^₹\d]{0,30}(?:₹|rs\.?)\s*([\d,]+(?:\.\d+)?)/i);
    const idM = text.match(/order\s*(?:id|no\.?|number|#)\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{5,})/i);
    const href = [...card.querySelectorAll('a[href]'), ...(card.matches('a[href]') ? [card] : [])]
      .map((a) => a.getAttribute('href')).find((h) => /order/i.test(h || ''));
    const hrefId = href && (href.match(/order_?id=([\w-]+)/i) || href.match(/orders?\/(?:details\/)?([\w-]{6,})/i) || [])[1];
    const at = findDate(text);
    const status = (text.match(/\b(delivered|cancell?ed|refunded|refund (?:initiated|processed|credited)|returned|return (?:complete|requested)|exchanged|on the way|out for delivery|shipped|arriving[^.,]{0,20}|order placed|confirmed|packed|failed|replaced)\b/i) || [])[1] || '';
    const payment = (text.match(/\b(upi|g ?pay|google pay|phonepe|paytm|cash on delivery|cod|pay on delivery|credit card|debit card|card|net ?banking|wallet|amazon pay|pay ?later|supercoins?)\b/i) || [])[1] || '';
    const skip = /₹|rs\.?\s?\d|order\s*(id|no|#)|^(view|track|help|reorder|rate|return|cancel|invoice|details|need help|buy again|write a review|exchange|paid|payment|pay |mode of payment)|^(upi|cash on delivery|cod|card|wallet|net ?banking)$/i;
    const items = lines.filter((l) => l.length > 2 && l.length < 90 && !skip.test(l) && !hasDate(l) && !/^\d+\s*(items?|products?)$/i.test(l) && l !== status && !/^(delivered|cancell?ed|refunded|returned|shipped)/i.test(l)).slice(0, 6);
    const id = idM?.[1] || hrefId || `p${at || 0}-${Math.round(total * 100)}-${(items[0] || '').slice(0, 24)}`;
    return { id, at, total, refund: refundM ? parseFloat(refundM[1].replace(/,/g, '')) : 0, status, payment, items, text: text.slice(0, 400) };
  }

  // 1. wait for the list (or a sign-in wall, or an honest "no orders yet")
  // Blinkit and Zepto sign in with a phone number and OTP in a modal, and send
  // a signed-out visit to the orders page back to the home page.
  const visible = (sel) => [...document.querySelectorAll(sel)].some((e) => e.offsetParent);
  const signinWall = () =>
    /login|signin|sign-in|auth/i.test(location.pathname) ||
    location.pathname.replace(/\/$/, '') === '' ||
    visible('input[type="password"], input[autocomplete="one-time-code"], input[type="tel"]') ||
    /\bplease (log|sign) ?in\b|\b(log ?in|sign ?in)\b.{0,40}\b(to (view|see) (your )?orders|to access your account|continue)\b/i.test(document.body.innerText || '');
  // Sites write "haven’t" with a curly apostrophe; match either.
  const emptyText = () => /\b(no (past |previous |recent )?orders?( yet| found| placed)?|haven['’]?t (placed|ordered|made)|have not (placed|ordered|made)|not (placed|made) any orders?|start shopping|order something)\b/i.test(document.body.innerText || '');
  // The shop's guard turned this visit away. Its page has no prices or order
  // links either, and must not pass for an account with nothing ordered.
  const blocked = () => {
    const text = clean(document.body.innerText);
    return text.length < 1500 && /\b(access denied|you have been blocked|verify (that )?you are (a )?human|unusual traffic)\b/i.test(text);
  };
  let cards = [];
  // Bounded by time, not by count: the wait below returns early whenever the
  // page draws prices, which can happen many times before the list itself.
  while (!late(waitMs)) {
    cards = findCards();
    if (cards.length) break;
    // Give the page a moment to swap its loading state for a wall or an
    // empty list before believing either.
    if (late(2000) && blocked()) return { ok: false, error: 'blocked' };
    if (late(2000) && signinWall()) return { ok: false, error: 'signin' };
    if (late(2000) && emptyText()) return { ok: true, orders: [] };
    if (late(2000) && notFound()) return { ok: false, error: 'notfound', href: ordersLink() };
    await changed(800);
  }
  if (!cards.length) {
    if (blocked()) return { ok: false, error: 'blocked' };
    if (signinWall()) return { ok: false, error: 'signin' };
    if (emptyText()) return { ok: true, orders: [] };
    if (notFound()) return { ok: false, error: 'notfound', href: ordersLink() };
    // Signed in, on the orders page, and not one price or order link in its
    // content after waiting: an account with nothing ordered yet, worded in a
    // way we did not expect. That is 0 orders, not an error.
    MONEY.lastIndex = 0;
    // A page that never drew anything says nothing either way.
    if (!clean(document.body.innerText)) return { ok: false, error: 'format', detail: 'Its orders page stayed blank. Try again.' };
    if (!MONEY.test(contentText()) && !contentOrderLinks().length) {
      return { ok: true, orders: [] };
    }
    return { ok: false, error: 'format', detail: `Could not find a list of orders ${describe()}.` };
  }

  // 2. read, then scroll or press "Load more" until there is nothing new
  const seen = new Map();
  let idle = 0;
  // Two quiet rounds in a row (nothing new drawn, nothing new read) is the end.
  for (let round = 0; round < maxRounds && idle < 2 && !late(budgetMs); round++) {
    let fresh = 0, stop = false;
    for (const card of findCards()) {
      const o = read(card);
      if (!o.at || !o.total) continue;
      if (known.has(o.id)) stop = true;
      if (o.at < cutoff) { stop = true; continue; }
      if (!seen.has(o.id)) { seen.set(o.id, o); fresh++; }
    }
    if (stop) break;
    idle = fresh ? 0 : idle + 1;
    const more = [...document.querySelectorAll('button, a, [role="button"]')]
      .find((b) => /^(load|show|view|see) more( orders)?$/i.test(clean(b.textContent)) && b.offsetParent);
    if (more) more.click();
    const last = cards[cards.length - 1];
    last?.scrollIntoView({ block: 'end' });
    window.scrollTo(0, document.documentElement.scrollHeight);
    for (let el = last?.parentElement; el && el !== document.body; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(el).overflowY)) { el.scrollTop = el.scrollHeight; break; }
    }
    await changed(settleMs);
    cards = findCards();
  }
  return { ok: true, orders: [...seen.values()] };
}

/**
 * Build an adapter for one app. `store` is the shop's own name, `category`
 * its usual kind of spending; `groceries` / `shopping` re-file one order
 * when its card mentions them (Flipkart Minutes is groceries).
 */
export function pageReader({ app, store, category, groceries, shopping }) {
  return {
    inPage,
    options: {},
    pageOnly: true,
    normalize(r) {
      let cat = category;
      if (groceries && new RegExp(groceries, 'i').test(r.text || '')) cat = 'Groceries';
      else if (shopping && new RegExp(shopping, 'i').test(r.text || '')) cat = 'Shopping';
      return makeOrder({
        app,
        id: r.id,
        store,
        category: cat,
        items: (r.items || []).map((name) => ({ name, qty: 1 })),
        gross: parseAmount(r.total),
        refund: parseAmount(r.refund),
        status: normalizeStatus(r.status),
        payment: normalizePayment(r.payment),
        at: Number.isFinite(r.at) ? r.at : Date.now(),
      });
    },
  };
}
