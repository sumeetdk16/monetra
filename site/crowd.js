// The footer crowd: hand-drawn people strolling across the bottom of the page.
// A canvas port of the "Canvas Crowd" idea. Sprites are Open Peeps by Pablo
// Stanley (CC0), one sheet of 15 x 7 busts. Each walker crosses the band at
// its own pace with a little bob, and is swapped for a new face once it is
// off screen. Paused while the footer is out of view; under reduced motion
// the crowd is drawn once and stands still.
(function () {
  var host = document.querySelector('.crowd');
  if (!host) return;
  var canvas = host.querySelector('canvas');
  var ctx = canvas.getContext('2d');
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  var COLS = 15, ROWS = 7;
  var sheet = new Image();
  var cells = [];        // [sx, sy, sw, sh] for every peep on the sheet
  var walkers = [];
  var W = 0, H = 0, dpr = 1;
  var running = false, last = 0, raf = 0;

  function rand(a, b) { return a + Math.random() * (b - a); }

  // a face not already on screen
  function pickCell() {
    var used = walkers.map(function (w) { return w.cell; });
    var free = cells.filter(function (c) { return used.indexOf(c) < 0; });
    var pool = free.length ? free : cells;
    return pool[(Math.random() * pool.length) | 0];
  }

  function peepHeight() { return Math.min(H * 0.92, 260); }

  // depth 0 = far (smaller, higher, slower, drawn first), 1 = near
  function makeWalker(progress, depth) {
    if (depth == null) depth = Math.random();
    var h = peepHeight() * (0.78 + depth * 0.22);
    var cell = pickCell();
    var w = h * (cell[2] / cell[3]);
    var dir = Math.random() < 0.5 ? 1 : -1;
    var from = dir > 0 ? -w : W;
    var to = dir > 0 ? W : -w;
    return {
      cell: cell, w: w, h: h, dir: dir, depth: depth,
      from: from, to: to,
      x: from + (to - from) * progress,
      speed: rand(28, 62) * (0.7 + depth * 0.5),   // px per second
      sink: (1 - depth) * H * 0.16 + rand(0, 10), // far ones sit lower in the band
      bob: rand(5, 9), stride: rand(2.6, 3.6), phase: rand(0, Math.PI * 2)
    };
  }

  function populate() {
    var count = Math.max(6, Math.min(26, Math.round(W / 80)));
    walkers = [];
    for (var i = 0; i < count; i++) walkers.push(makeWalker(Math.random()));
    walkers.sort(function (a, b) { return a.depth - b.depth; });
  }

  function size() {
    var r = host.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingQuality = 'high';
  }

  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < walkers.length; i++) {
      var p = walkers[i], c = p.cell;
      var lift = calm ? 0 : Math.abs(Math.sin(t / 1000 * p.stride + p.phase)) * p.bob;
      // busts are cut at the chest, so the bottom of the sprite sits past the band's edge
      var y = H - p.h + p.sink + p.h * 0.06 - lift;
      ctx.save();
      if (p.dir < 0) {
        ctx.translate(p.x + p.w, y);
        ctx.scale(-1, 1);
      } else {
        ctx.translate(p.x, y);
      }
      ctx.drawImage(sheet, c[0], c[1], c[2], c[3], 0, 0, p.w, p.h);
      ctx.restore();
    }
  }

  function step(now) {
    var dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    for (var i = 0; i < walkers.length; i++) {
      var p = walkers[i];
      p.x += p.dir * p.speed * dt;
      if ((p.dir > 0 && p.x >= p.to) || (p.dir < 0 && p.x <= p.to)) {
        walkers[i] = makeWalker(0, p.depth); // same depth keeps the draw order stable
      }
    }
    draw(now);
    raf = requestAnimationFrame(step);
  }

  function start() {
    if (running || calm) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(step);
  }
  function stop() { running = false; cancelAnimationFrame(raf); }

  sheet.onload = function () {
    var sw = sheet.naturalWidth / COLS, sh = sheet.naturalHeight / ROWS;
    for (var r = 0; r < ROWS; r++)
      for (var col = 0; col < COLS; col++) cells.push([col * sw, r * sh, sw, sh]);
    size();
    populate();
    draw(performance.now());
    host.classList.add('on');

    new IntersectionObserver(function (es) {
      es[0].isIntersecting ? start() : stop();
    }, { rootMargin: '120px' }).observe(host);

    var lastW = W, timer;
    addEventListener('resize', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        size();
        if (Math.abs(W - lastW) > 40) { lastW = W; populate(); }
        draw(performance.now());
      }, 120);
    });
  };
  sheet.src = canvas.dataset.src || 'peeps.png';
})();
