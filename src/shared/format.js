// Formatting. Rupees are grouped the Indian way (1,19,211) and shortened the
// Indian way too: thousands as K, lakhs as L, crores as Cr.

const full = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export function inr(n) {
  const v = Math.round(Number(n) || 0);
  return (v < 0 ? '-₹' : '₹') + full.format(Math.abs(v));
}

export function inrShort(n) {
  const v = Math.abs(Number(n) || 0);
  const sign = n < 0 ? '-' : '';
  const trim = (x) => (x >= 100 ? x.toFixed(0) : x.toFixed(1)).replace(/\.0$/, '');
  if (v < 1000) return `${sign}₹${Math.round(v)}`;
  if (v < 1e5) return `${sign}₹${trim(v / 1e3)}K`;
  if (v < 1e7) return `${sign}₹${trim(v / 1e5)}L`;
  return `${sign}₹${trim(v / 1e7)}Cr`;
}

export function num(n) {
  return full.format(Math.round(Number(n) || 0));
}

export function pct(part, whole) {
  if (!whole) return '0%';
  const p = (part / whole) * 100;
  return (p > 0 && p < 1 ? '<1' : Math.round(p)) + '%';
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function date(ts) {
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function dateShort(ts) {
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** Local yyyy-mm-dd: the key every per-day map uses. */
export function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ago(ts) {
  if (!ts) return 'never';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** Escape anything that came from a shop before it touches innerHTML. */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function plural(n, one, many = one + 's') {
  return `${num(n)} ${n === 1 ? one : many}`;
}
