// One shape for an order, whichever app it came from. Every adapter ends by
// calling makeOrder, so the pocket page never has to know where a row began.
//
//   uid       app:id, unique across apps
//   gross     what the order cost when placed
//   refund    what came back (cancellations, returns, partial refunds)
//   net       gross - refund: the only number that counts as "spent"
//   status    completed | cancelled | refunded | partial | pending
//   payment   UPI | Card | Wallet | Cash / COD | Net banking | Other
//   at        epoch ms, local time of the order

export const STATUSES = ['completed', 'pending', 'partial', 'refunded', 'cancelled'];
export const PAYMENTS = ['UPI', 'Card', 'Wallet', 'Cash / COD', 'Net banking', 'Other'];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function makeOrder({ app, id, store, category, items = [], gross, refund = 0, status = 'completed', payment = 'Other', at, sample = false }) {
  const g = Math.max(0, round2(gross));
  let r = Math.min(g, Math.max(0, round2(refund)));
  if (status === 'cancelled' || status === 'refunded') r = g;
  if (status === 'completed' && r > 0) status = r >= g ? 'refunded' : 'partial';
  return {
    uid: `${app}:${id}`,
    app,
    id: String(id),
    store: String(store || 'Unknown store').trim(),
    category: category || 'Other',
    items: items
      .filter((i) => i && i.name)
      .map((i) => ({ name: String(i.name).trim(), qty: Math.max(1, Number(i.qty) || 1) })),
    gross: g,
    refund: r,
    net: round2(g - r),
    status,
    payment,
    at: Number(at) || Date.now(),
    sample: !!sample,
  };
}

/** "₹1,234.50", "Rs. 1234", 1234 → 1234.5 */
export function parseAmount(v) {
  if (typeof v === 'number') return v;
  const m = String(v ?? '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : 0;
}

export function normalizePayment(raw) {
  const s = String(raw || '').toLowerCase();
  if (!s) return 'Other';
  if (/cash|cod|pay on delivery/.test(s)) return 'Cash / COD';
  if (/upi|gpay|google pay|phonepe|bhim/.test(s)) return 'UPI';
  if (/net ?bank/.test(s)) return 'Net banking';
  if (/card|credit|debit|visa|master|rupay|amex/.test(s)) return 'Card';
  if (/wallet|money|paytm|amazon pay|pay later|lazypay|simpl|cred|mobikwik|freecharge|balance/.test(s)) return 'Wallet';
  return 'Other';
}

export function normalizeStatus(raw) {
  const s = String(raw || '').toLowerCase();
  if (/cancel/.test(s)) return 'cancelled';
  if (/partial/.test(s) && /refund/.test(s)) return 'partial';
  if (/refund|returned|return complete/.test(s)) return 'refunded';
  if (/processing|placed|confirmed|on the way|out for delivery|shipped|arriving|preparing|pending/.test(s)) return 'pending';
  return 'completed';
}

/** Cancelled, or refunded in full: these leave the order count and the total. */
export function isVoid(o) {
  return o.status === 'cancelled' || o.status === 'refunded' || (o.gross > 0 && o.net <= 0);
}

export const STATUS_LABEL = {
  completed: 'Completed',
  pending: 'In progress',
  partial: 'Part refunded',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
};
