// Motion layer, the JS half (see motion.css). Progressive: the page works the
// same without it. Does nothing under prefers-reduced-motion or on touch for
// the pointer-driven bits.
(function () {
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  if (calm) return;

  // ---- scroll progress bar + the nav tightening once you leave the top
  var bar = document.createElement('div');
  bar.className = 'progress'; bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);
  var notchbar = document.getElementById('notchbar');
  var ticking = false;
  function onScroll() {
    ticking = false;
    var max = document.documentElement.scrollHeight - innerHeight;
    bar.style.setProperty('--p', max > 0 ? Math.min(1, scrollY / max).toFixed(4) : 0);
    if (notchbar) notchbar.classList.toggle('scrolled', scrollY > 40);
  }
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  // ---- click ripple on every button (works for touch too)
  document.addEventListener('pointerdown', function (e) {
    var b = e.target.closest && e.target.closest('.btn');
    if (!b || b.disabled) return;
    var r = b.getBoundingClientRect(), d = document.createElement('span');
    d.className = 'ripple'; d.style.left = (e.clientX - r.left) + 'px'; d.style.top = (e.clientY - r.top) + 'px';
    b.appendChild(d);
    setTimeout(function () { d.remove(); }, 700);
  });

  // ---- count-up for any number marked data-count (reserved for future use)
  var io = 'IntersectionObserver' in window && new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      var el = e.target, to = parseFloat(el.dataset.count), t0 = performance.now();
      (function step(t) {
        var k = Math.min(1, (t - t0) / 1200), v = to * (1 - Math.pow(1 - k, 3));
        el.textContent = Math.round(v).toLocaleString('en-IN');
        if (k < 1) requestAnimationFrame(step);
      })(t0);
    });
  }, { threshold: 0.6 });
  if (io) $$('[data-count]').forEach(function (el) { io.observe(el); });

  if (!fine) return;

  // ---- cursor spotlight inside cards
  document.addEventListener('pointermove', function (e) {
    var c = e.target.closest && e.target.closest('.card, .sb, .rights');
    if (!c) return;
    var r = c.getBoundingClientRect();
    c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    c.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, { passive: true });

  // ---- magnetic call-to-action buttons: they lean toward the pointer
  $$('.hero-cta .btn, .close .btn, .notch-cta').forEach(function (b) {
    b.setAttribute('data-magnet', '');
    b.addEventListener('pointermove', function (e) {
      var r = b.getBoundingClientRect();
      var x = (e.clientX - (r.left + r.width / 2)) * 0.22, y = (e.clientY - (r.top + r.height / 2)) * 0.32;
      b.style.translate = x.toFixed(1) + 'px ' + y.toFixed(1) + 'px';
    });
    b.addEventListener('pointerleave', function () { b.style.translate = ''; });
  });
})();
