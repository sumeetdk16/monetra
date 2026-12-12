// Hand-drawn SVG charts. Each returns a string; tooltips ride on data-tip /
// data-sub attributes and are shown by one shared element in app.js.
// Every label that came from a shop goes through esc().

import { esc, inr, inrShort, dayKey, MONTHS, WEEKDAYS, pct } from '../shared/format.js';
import { categoryOf } from '../shared/apps.js';

const tip = (main, sub = '') => `data-tip="${esc(main)}" data-sub="${esc(sub)}"`;

// ------------------------------------------------------------- year heatmap
/** A year of days, Monday-first columns, white ramp by spend. */
export function heatmap(dayMap, year, now = Date.now()) {
  const cell = 12, gap = 3, step = cell + gap, left = 34, top = 20;
  const jan1 = new Date(year, 0, 1);
  const offset = (jan1.getDay() + 6) % 7; // Monday = 0
  const start = new Date(year, 0, 1 - offset);
  const end = new Date(year, 11, 31);
  const todayK = dayKey(now);

  const values = [...dayMap.entries()].filter(([k]) => k.startsWith(String(year))).map(([, v]) => v.net).sort((a, b) => a - b);
  const q = (p) => values[Math.min(values.length - 1, Math.floor(p * values.length))] || 0;
  const cuts = [q(0.25), q(0.5), q(0.8)];
  const level = (v) => (!v ? 0 : v <= cuts[0] ? 1 : v <= cuts[1] ? 2 : v <= cuts[2] ? 3 : 4);

  let cells = '', months = '', week = 0, lastMonth = -1;
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const row = (d.getDay() + 6) % 7;
    if (row === 0 && d > start) week++;
    if (d.getFullYear() !== year) continue;
    if (d.getMonth() !== lastMonth && d.getDate() <= 7) {
      lastMonth = d.getMonth();
      months += `<text x="${left + week * step}" y="11" class="hm-label">${MONTHS[lastMonth]}</text>`;
    }
    const k = dayKey(d);
    const v = dayMap.get(k);
    const future = d.getTime() > now;
    const lv = future ? 0 : level(v?.net);
    const label = `${d.getDate()} ${MONTHS[d.getMonth()]}, ${WEEKDAYS[d.getDay()].slice(0, 3)}`;
    const t = v ? tip(`${inr(v.net)} · ${v.count} order${v.count > 1 ? 's' : ''}`, label) : tip(future ? 'Still to come' : 'Nothing spent', label);
    cells += `<rect x="${left + week * step}" y="${top + row * step}" width="${cell}" height="${cell}" rx="2" class="hm l${lv}${future ? ' future' : ''}${k === todayK ? ' today' : ''}" ${t}/>`;
  }
  const rows = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun']
    .map((l, i) => (l ? `<text x="0" y="${top + i * step + 10}" class="hm-label">${l}</text>` : ''))
    .join('');
  const w = left + (week + 1) * step;
  const h = top + 7 * step;
  return `<svg class="heatmap" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMinYMin meet" role="img" aria-label="Days you spent in ${year}">${months}${rows}${cells}</svg>`;
}

// --------------------------------------------------------------------- bars
/** Vertical bars. data: [{ label, value, sub }]; the peak is drawn in full. */
export function bars(data, { height = 150, unit = inr, peakClass = 'peak' } = {}) {
  const n = data.length || 1;
  const W = 600, H = height, base = H - 22;
  const max = Math.max(1, ...data.map((d) => d.value));
  const peak = data.reduce((b, d, i) => (d.value > (data[b]?.value ?? -1) ? i : b), 0);
  const slot = W / n, bw = Math.min(34, slot * 0.58);
  let out = '';
  data.forEach((d, i) => {
    const x = i * slot + (slot - bw) / 2;
    const h = d.value ? Math.max(3, (d.value / max) * (base - 8)) : 0;
    out += `<rect class="bar-hit" x="${i * slot}" y="0" width="${slot}" height="${H}" ${tip(unit(d.value), d.sub || d.label)}/>`;
    out += `<rect class="bar${i === peak && d.value ? ' ' + peakClass : ''}" x="${x}" y="${base - h}" width="${bw}" height="${h}" rx="2"/>`;
    out += `<text class="bar-label" x="${i * slot + slot / 2}" y="${H - 6}" text-anchor="middle">${esc(d.label)}</text>`;
  });
  return `<svg class="bars" viewBox="0 0 ${W} ${H}" role="img">${out}<line class="axis" x1="0" x2="${W}" y1="${base}" y2="${base}"/></svg>`;
}

// -------------------------------------------------------------------- donut
export function donut(slices, { size = 168, thick = 20 } = {}) {
  const total = slices.reduce((s, x) => s + x.value, 0) || 1;
  const r = (size - thick) / 2, c = 2 * Math.PI * r, gapLen = slices.length > 1 ? 3 : 0;
  let off = 0, arcs = '';
  for (const s of slices) {
    const len = (s.value / total) * c;
    arcs += `<circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="${s.color}" stroke-width="${thick}"
      stroke-dasharray="${Math.max(0, len - gapLen)} ${c}" stroke-dashoffset="${-off}" ${tip(`${s.label} · ${inr(s.value)}`, pct(s.value, total) + ' of spend')}/>`;
    off += len;
  }
  return `<svg class="donut" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img">
    <circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="var(--hair)" stroke-width="${thick}"/>
    <g transform="rotate(-90 ${size / 2} ${size / 2})">${arcs}</g></svg>`;
}

// --------------------------------------------------------------------- line
/** Monthly spend as a line; the latest month carries a station ring. */
export function line(points, { height = 170 } = {}) {
  if (points.length < 2) return '<div class="chart-empty">Needs two months of orders to draw a trend.</div>';
  const W = 600, H = height, padT = 14, padB = 24, padX = 10;
  const max = Math.max(1, ...points.map((p) => p.value)) * 1.08;
  const x = (i) => padX + (i / (points.length - 1)) * (W - padX * 2);
  const y = (v) => padT + (1 - v / max) * (H - padT - padB);
  const pts = points.map((p, i) => [x(i), y(p.value)]);
  const d = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('');
  const area = `${d}L${x(points.length - 1)},${H - padB}L${x(0)},${H - padB}Z`;
  const grid = [0.25, 0.5, 0.75].map((f) => `<line class="grid" x1="0" x2="${W}" y1="${padT + f * (H - padT - padB)}" y2="${padT + f * (H - padT - padB)}"/>`).join('');
  const every = Math.ceil(points.length / 12);
  const labels = points.map((p, i) => (i % every === 0 || i === points.length - 1)
    ? `<text class="bar-label" x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}">${esc(p.label)}</text>` : '').join('');
  const hits = points.map((p, i) => {
    const w = (W - padX * 2) / (points.length - 1);
    return `<rect class="bar-hit" x="${x(i) - w / 2}" y="0" width="${w}" height="${H}" ${tip(inr(p.value), p.sub || p.label)}/>`;
  }).join('');
  const [lx, ly] = pts[pts.length - 1];
  return `<svg class="line" viewBox="0 0 ${W} ${H}" role="img">
    <defs><linearGradient id="lg-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--accent-ink)" stop-opacity=".18"/><stop offset="1" stop-color="var(--accent-ink)" stop-opacity="0"/></linearGradient></defs>
    ${grid}<path d="${area}" fill="url(#lg-area)"/><path d="${d}" class="trend" vector-effect="non-scaling-stroke"/>
    ${labels}${hits}</svg>
    <span class="line-dot" style="left:${(lx / W) * 100}%;top:${(ly / H) * 100}%"></span>`;
}

// ------------------------------------------------------------------ flow map
// You → kind of spending → store, drawn as a transit map: lines run
// level, change rows through rounded 45° elbows, and every stop is a station.

function roundedPath(pts, r) {
  // Drop repeated points: a zero-length leg has no direction and gives NaN.
  pts = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const l1 = Math.hypot(x1 - x0, y1 - y0), l2 = Math.hypot(x2 - x1, y2 - y1);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    const ax = x1 - ((x1 - x0) / l1) * rr, ay = y1 - ((y1 - y0) / l1) * rr;
    const bx = x1 + ((x2 - x1) / l2) * rr, by = y1 + ((y2 - y1) / l2) * rr;
    d += `L${ax.toFixed(1)},${ay.toFixed(1)}Q${x1},${y1} ${bx.toFixed(1)},${by.toFixed(1)}`;
  }
  const [lx, ly] = pts[pts.length - 1];
  return d + `L${lx},${ly}`;
}

/** Level, one 45° change of row centred on midX, level again. */
export function transit(x1, y1, x2, y2, midX) {
  const dy = Math.abs(y2 - y1);
  if (dy < 0.5) return `M${x1},${y1}H${x2}`;
  const span = Math.min(dy, (x2 - x1) * 0.8);
  const a = midX - span / 2, b = midX + span / 2;
  return roundedPath([[x1, y1], [a, y1], [b, y2], [x2, y2]], 14);
}

export function flowMap(f, width = 820) {
  const cats = f.categories;
  if (!cats.length) return '';
  const rowH = 48, padY = 34;
  // flow() builds fresh objects on every call, so positions go straight on them.
  const stores = cats.flatMap((c) => c.stores.map((s) => Object.assign(s, { cat: c })));
  const H = Math.max(stores.length, cats.length) * rowH + padY * 2;
  const W = Math.max(640, width);
  const pocketW = 176, pocketH = 56;
  const pocketX = 8, pocketY = H / 2;
  const catX = Math.round(W * 0.44);
  const storeX = Math.round(W * 0.7);

  stores.forEach((s, i) => { s.y = padY + rowH / 2 + i * rowH; });
  cats.forEach((c) => {
    const ys = stores.filter((s) => s.cat === c).map((s) => s.y);
    c.y = ys.reduce((a, b) => a + b, 0) / ys.length;
  });

  let lines = '', stations = '', labels = '';
  const startX = pocketX + pocketW;

  cats.forEach((c) => {
    const color = categoryOf(c.key).color;
    const w = 3 + 10 * c.share;
    lines += `<path d="${transit(startX, pocketY, catX, c.y, (startX + catX) / 2 + 10)}" class="fl" stroke="${color}" stroke-width="${w.toFixed(1)}" ${tip(`${c.key} · ${inr(c.net)}`, `${pct(c.net, f.total)} of spend · ${c.count} orders`)}/>`;
    labels += `<g class="fl-pill" transform="translate(${catX - 74},${c.y})"><rect x="-20" y="-10" width="40" height="20" rx="3"/><text text-anchor="middle" y="4">${pct(c.net, f.total)}</text></g>`;

    c.stores.forEach((s) => {
      const sw = 2 + 8 * (f.total ? s.net / f.total : 0);
      lines += `<path d="${transit(catX, c.y, storeX, s.y, (catX + storeX) / 2)}" class="fl store${s.more ? ' more' : ''}" stroke="${color}" stroke-width="${sw.toFixed(1)}" ${tip(`${s.key} · ${inr(s.net)}`, `${s.count} orders`)}/>`;
      stations += `<circle cx="${storeX}" cy="${s.y}" r="5.5" class="st-store${s.more ? ' more' : ''}"/>`;
      labels += `<text x="${storeX + 16}" y="${s.y - 1}" class="fl-store${s.more ? ' more' : ''}">${esc(s.key)}</text>
        <text x="${storeX + 16}" y="${s.y + 15}" class="fl-sub">${inrShort(s.net)} · ${s.count} order${s.count > 1 ? 's' : ''}</text>`;
    });

    stations += `<circle cx="${catX}" cy="${c.y}" r="11" class="st-cat" stroke="${color}"/>`;
    labels += `<text x="${catX}" y="${c.y - 22}" text-anchor="middle" class="fl-cat">${esc(c.key)}</text>
      <text x="${catX}" y="${c.y + 30}" text-anchor="middle" class="fl-sub">${inrShort(c.net)}</text>`;
  });

  const pocket = `<g class="fl-pocket" transform="translate(${pocketX},${pocketY - pocketH / 2})">
      <rect width="${pocketW}" height="${pocketH}" rx="10"/>
      <circle cx="28" cy="${pocketH / 2}" r="9" class="ring"/>
      <text x="48" y="${pocketH / 2 - 3}" class="t">All spending</text>
      <text x="48" y="${pocketH / 2 + 14}" class="s">${inr(f.total)}</text>
    </g>`;

  return `<svg class="flowmap" viewBox="0 0 ${W} ${H}" width="100%" style="max-height:${H}px" role="img" aria-label="Where your money went">${lines}${stations}${pocket}${labels}</svg>`;
}
