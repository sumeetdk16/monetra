/*!
 * background-paths.js: the "Background Paths" backdrop from 21st.dev
 * (Kokonut UI), redone without React or Framer Motion. Two mirrored sets of
 * 36 thin curves sweep across the page; each keeps tracing itself along its
 * length at its own slow pace.
 *
 * Drawn on one <canvas> (like the starfield it replaced), not as 72 animated
 * SVG paths: the page's glass panels refract what is behind them, and an SVG
 * that repaints every frame underneath them overloads the GPU. Capped at
 * 30fps and 1x pixel density, paused while the tab is hidden, and drawn once,
 * fully, under reduced motion.
 *
 * Usage: <script src="background-paths.js" data-mount></script>
 */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var VW = 696, VH = 316; // the original component's viewBox
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function curves() {
    var list = [], probe = document.createElementNS(NS, 'path');
    [1, -1].forEach(function (position) {
      for (var i = 0; i < 36; i++) {
        var s = i * 5 * position, t = i * 6;
        var d = 'M-' + (380 - s) + ' -' + (189 + t) +
          'C-' + (380 - s) + ' -' + (189 + t) + ' -' + (312 - s) + ' ' + (216 - t) + ' ' + (152 - s) + ' ' + (343 - t) +
          'C' + (616 - s) + ' ' + (470 - t) + ' ' + (684 - s) + ' ' + (875 - t) + ' ' + (684 - s) + ' ' + (875 - t);
        probe.setAttribute('d', d);
        list.push({
          path: new Path2D(d),
          len: probe.getTotalLength(),
          width: 0.5 + i * 0.03,
          alpha: Math.min(1, 0.1 + i * 0.03),
          period: (20 + Math.random() * 10) * 1000,
          phase: Math.random(),
        });
      }
    });
    return list;
  }

  function mount() {
    var canvas = document.createElement('canvas');
    canvas.className = 'bg-paths';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
    var ctx = canvas.getContext('2d');
    var paths = curves();
    var w = 0, h = 0, scale = 1, ox = 0, oy = 0;

    function size() {
      w = canvas.width = innerWidth;   // 1x pixels: hairlines do not need more
      h = canvas.height = innerHeight;
      scale = Math.max(w / VW, h / VH); // "slice": cover the viewport
      ox = (w - VW * scale) / 2; oy = (h - VH * scale) / 2;
    }

    function draw(now) {
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.translate(ox, oy); ctx.scale(scale, scale);
      ctx.strokeStyle = '#fff';
      for (var i = 0; i < paths.length; i++) {
        var p = paths[i];
        // 0 → 1 → 0 over one period: grow from 30% to full length while
        // sliding along itself, then back, fading 0.3 → 0.6 → 0.3
        var k = calm ? 1 : ((now / p.period + p.phase) % 1);
        var tri = k < 0.5 ? k * 2 : 2 - k * 2;
        var dash = p.len * (0.3 + 0.7 * tri);
        ctx.globalAlpha = 0.6 * p.alpha * (calm ? 0.6 : 0.3 + 0.3 * tri); // 0.6: under body text
        ctx.lineWidth = p.width;
        ctx.setLineDash([dash, p.len]);
        ctx.lineDashOffset = -p.len * tri;
        ctx.stroke(p.path);
      }
      ctx.restore();
    }

    size();
    addEventListener('resize', function () { size(); if (calm) draw(0); });
    if (calm) { draw(0); return; }

    var last = 0;
    (function loop(now) {
      requestAnimationFrame(loop);
      if (document.hidden || now - last < 33) return; // ~30fps
      last = now;
      draw(now);
    })(0);
  }

  if (document.currentScript && document.currentScript.hasAttribute('data-mount')) {
    if (document.body) mount(); else addEventListener('DOMContentLoaded', mount);
  }
  window.backgroundPaths = mount;
})();
