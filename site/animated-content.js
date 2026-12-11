// Animated content: a vanilla port of reactbits.dev/animations/animated-content.
// Shared by every page (index.html, privacy.html). Respects reduced motion.
(function () {
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// A vanilla port of reactbits.dev/animations/animated-content: content slides
// in from `distance` px along one axis, fading, scaling and de-blurring into
// place once it scrolls into view. Per element, via data-ac-* attributes:
//   direction  vertical | horizontal      (default vertical)
//   reverse    present = come from -distance instead of +distance
//   distance   px                          (default 100)
//   duration   seconds                     (default 0.8)
//   ease       any CSS easing              (default power3.out)
//   opacity    starting opacity            (default 0)
//   scale      starting scale              (default 1)
//   blur       starting blur in px         (default 0)
//   delay      seconds
//   threshold  0..1 of the element visible before it fires (default 0.1)
const AC_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'; // easeOutQuint: soft landing
const acPlay = (el) => {
  const d = el.dataset, n = (k, f) => (d[k] === undefined || d[k] === '' ? f : parseFloat(d[k]));
  const off = (n('acDistance', 100)) * (d.acReverse !== undefined ? -1 : 1);
  const axis = d.acDirection === 'horizontal' ? 'X' : 'Y';
  const s = n('acScale', 1), b = n('acBlur', 0), o = n('acOpacity', 0);
  const from = { opacity: o, transform: `translate3d(${axis === 'X' ? off : 0}px, ${axis === 'Y' ? off : 0}px, 0) scale(${s})` };
  const to = { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' };
  if (b) { from.filter = `blur(${b}px)`; to.filter = 'blur(0px)'; } // opt-in: blur repaints every frame, so it's off by default
  el.classList.add('in');
  const anim = el.animate([from, to], { duration: n('acDuration', 0.9) * 1000, delay: n('acDelay', 0) * 1000, easing: d.acEase || AC_EASE, fill: 'backwards' });
  // fill:'backwards' holds the start frame during the delay, then lets go,
  // so nothing lingers on the element and the hover effects stay in charge
  el.style.opacity = '';
  anim.onfinish = anim.oncancel = () => el.classList.remove('ac');
};
const acObservers = new Map();
const acWatch = (el) => {
  const t = parseFloat(el.dataset.acThreshold ?? 0.1);
  if (!acObservers.has(t)) acObservers.set(t, new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { acObservers.get(t).unobserve(e.target); acPlay(e.target); }
  }, { threshold: t }));
  acObservers.get(t).observe(el);
};
const AC = [
  // home page
  ['.works .micro', { acDistance: 24 }],
  ['.works .ticker', { acDistance: 32, acDuration: 1 }],
  ['.works .ticks', { acDistance: 24 }],
  ['.sect-head', { acDistance: 40, acDuration: 0.9 }],
  ['.show .copy', { acDirection: 'horizontal', acDistance: 48, acReverse: '' }],
  ['.show.rev .copy', { acDirection: 'horizontal', acDistance: 48 }],
  ['.show .vis', { acDirection: 'horizontal', acDistance: 48, acScale: 0.97 }],
  ['.show.rev .vis', { acDirection: 'horizontal', acDistance: 48, acReverse: '', acScale: 0.97 }],
  ['.also li, .steps li', { acDistance: 36, acScale: 0.97, acDuration: 0.9 }],
  ['#yours-body', { acDistance: 48, acDuration: 1 }],
  ['.acc details', { acDistance: 24, acDuration: 0.8 }],
  ['.privacy-sec .head', { acDistance: 36 }],
  ['.privacy-sec .sb', { acDistance: 64, acScale: 0.97, acDuration: 1 }],
  ['.privacy-sec .rights', { acDistance: 40, acDuration: 0.9 }],
  ['.close', { acDistance: 56, acScale: 0.98, acDuration: 1.1 }],
  ['.site-foot .footer-brand, .site-foot nav, .site-foot .foot-apps', { acDistance: 28, acDuration: 0.8 }],
  ['.site-foot .footer-base', { acDistance: 20, acDuration: 0.8 }],
  // privacy policy page: every block of the policy rises in turn
  ['.policy > *', { acDistance: 28, acDuration: 0.8 }],
  ['.policy > h1', { acDistance: 40, acDuration: 0.9 }],
];
const acSeen = new Set();
AC.forEach(([sel, opts]) => $$(sel).forEach((el) => {
  // the last matching rule wins ('.show.rev' is listed after '.show', so it overrides)
  Object.keys(el.dataset).filter((k) => k.startsWith('ac')).forEach((k) => delete el.dataset[k]);
  Object.assign(el.dataset, opts);
  acSeen.add(el);
}));
[...acSeen].forEach((el, i) => {
  if (calm) return;
  if (el.dataset.acDelay === undefined) el.dataset.acDelay = ((i % 3) * 0.06).toFixed(2);
  el.classList.add('ac');
  acWatch(el);
});
})();
