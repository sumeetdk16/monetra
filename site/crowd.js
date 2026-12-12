// The footer crowd: a dependency-free port of Skiper UI's Skiper39 "Crowd
// Canvas" (itself inspired by https://codepen.io/zadvorsky/pen/xxwbBQV).
// Illustrations: Open Peeps by Pablo Stanley, https://www.openpeeps.com (CC0).
// Animation: Skiper UI, https://skiper-ui.com (free version, attribution kept
// in the footer).
//
// Same behaviour as the original, with GSAP's timelines replaced by a small
// clock: every peep on the 15 x 7 sheet walks at once, each crossing in 10s at
// a random 0.5–1.5x pace with a 10px bob every 0.25s, at a random height
// (power2.in, so most stay low), drawn back to front. A finished walker goes
// back to the pool and a random one steps in. The art is drawn at its own size,
// scaled down only when the band is shorter than it needs.
// Paused off screen; under reduced motion one still frame is drawn.
(function () {
  var host = document.querySelector('.crowd');
  if (!host) return;
  var canvas = host.querySelector('canvas');
  var ctx = canvas.getContext('2d');
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  var ROWS = 15, COLS = 7;           // the original's names: 15 across, 7 down
  var X_DURATION = 10, Y_DURATION = 0.25, BOB = 10;
  var NEEDED = 480;                  // band height (CSS px) that fits the art unscaled

  var img = new Image();
  var stage = { width: 0, height: 0 };
  var scale = 1, dpr = 1;
  var allPeeps = [], availablePeeps = [], crowd = [];
  var running = false, last = 0, raf = 0;

  var randomRange = function (min, max) { return min + Math.random() * (max - min); };
  var removeRandom = function (arr) { return arr.splice((Math.random() * arr.length) | 0, 1)[0]; };
  var power2In = function (t) { return t * t; };
  var power1InOut = function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };

  function createPeeps() {
    var w = img.naturalWidth / ROWS, h = img.naturalHeight / COLS;
    for (var i = 0; i < ROWS * COLS; i++) {
      allPeeps.push({ rect: [(i % ROWS) * w, ((i / ROWS) | 0) * h, w, h], width: w, height: h });
    }
  }

  // resetPeep + normalWalk from the original, as plain numbers
  function addPeepToCrowd(progress) {
    var peep = removeRandom(availablePeeps);
    var w = peep.width * scale, h = peep.height * scale;
    var direction = Math.random() > 0.5 ? 1 : -1;
    var offsetY = (100 - 250 * power2In(Math.random())) * scale;
    var startY = stage.height - h + offsetY;
    peep.w = w; peep.h = h;
    peep.scaleX = direction;
    peep.startX = direction === 1 ? -w : stage.width + w;
    peep.endX = direction === 1 ? stage.width : 0;
    peep.startY = startY;
    peep.anchorY = startY;
    peep.timeScale = randomRange(0.5, 1.5);
    peep.t = (progress || 0) * X_DURATION; // timeline seconds
    crowd.push(peep);
    crowd.sort(function (a, b) { return a.anchorY - b.anchorY; });
  }

  function place(peep) {
    var p = Math.min(peep.t / X_DURATION, 1);
    peep.x = peep.startX + (peep.endX - peep.startX) * p;
    var cycle = peep.t / Y_DURATION;           // yoyo: up on even, down on odd
    var k = cycle % 1, up = ((cycle | 0) % 2) === 0;
    var e = power1InOut(up ? k : 1 - k);
    peep.y = peep.startY - BOB * scale * e;
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (var i = 0; i < crowd.length; i++) {
      var peep = crowd[i], r = peep.rect;
      ctx.save();
      ctx.translate(peep.x, peep.y);
      ctx.scale(peep.scaleX, 1);
      ctx.drawImage(img, r[0], r[1], r[2], r[3], 0, 0, peep.w, peep.h);
      ctx.restore();
    }
  }

  function tick(now) {
    var dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    for (var i = crowd.length - 1; i >= 0; i--) {
      var peep = crowd[i];
      peep.t += dt * peep.timeScale;
      if (peep.t >= X_DURATION) {            // onComplete: back to the pool, someone new steps in
        crowd.splice(i, 1);
        availablePeeps.push(peep);
        addPeepToCrowd(0);
      }
    }
    for (var j = 0; j < crowd.length; j++) place(crowd[j]);
    render();
    raf = requestAnimationFrame(tick);
  }

  function resize() {
    stage.width = canvas.clientWidth;
    stage.height = canvas.clientHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(stage.width * dpr);
    canvas.height = Math.round(stage.height * dpr);
    scale = Math.min(1, stage.height / NEEDED);

    crowd.length = 0;
    availablePeeps.length = 0;
    availablePeeps.push.apply(availablePeeps, allPeeps);
    while (availablePeeps.length) addPeepToCrowd(Math.random()); // initCrowd
    crowd.forEach(place);
    render();
  }

  function start() {
    if (running || calm) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
  function stop() { running = false; cancelAnimationFrame(raf); }

  img.onload = function () {
    createPeeps();
    resize();
    var inView = false;
    var sync = function () { inView && !document.hidden ? start() : stop(); };
    new IntersectionObserver(function (es) { inView = es[0].isIntersecting; sync(); }, { rootMargin: '120px' }).observe(host);
    document.addEventListener('visibilitychange', sync);
    var lastW = stage.width, timer;
    addEventListener('resize', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        // phones fire resize when the URL bar hides; only rebuild on a real width change
        if (Math.abs(canvas.clientWidth - lastW) < 2 && canvas.clientHeight === stage.height) return;
        lastW = canvas.clientWidth;
        resize();
      }, 120);
    });
  };
  img.src = canvas.dataset.src || 'img/peeps.png';
})();
