// Sunlit cutting mat: the page background.
// A WebGL shader of a green self-healing cutting mat in sunlight: a printed
// grid with ruler ticks and soft diagonal bands of light through a blind. After the "Sunlit Cutting Mat" background idea on 21st.dev;
// the shader here is written from scratch for Monetra. No dependencies.
//
// It draws into <canvas id="mat">, fixed behind the whole page. Without WebGL
// (or if the context is lost) the canvas is dropped and the CSS fallback on
// <html> (a flat green with a faint grid) is what you see. Under
// prefers-reduced-motion it paints one still frame.
(function () {
  var canvas = document.getElementById('mat');
  if (!canvas) return;
  var root = document.documentElement;
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  var gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) { fallback(); return; }

  var VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';

  var FRAG = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'uniform vec2 uRes;',     // canvas size in CSS px
    'uniform float uDpr;',
    'uniform float uTime;',
    'uniform float uScroll;', // page scroll in CSS px
    'uniform float uDark;',   // 0 light theme .. 1 dark theme

    'float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float noise(vec2 p){',
    '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);',
    '}',
    'float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; } return s; }',
    // 1 on a printed line, 0 between; x in CSS px, one device pixel of anti-aliasing
    'float gridLine(float x, float cell, float w){',
    '  float d = abs(fract(x / cell + 0.5) - 0.5) * cell;',
    '  float aa = 0.75 / uDpr;',
    '  return 1.0 - smoothstep(w * 0.5 - aa, w * 0.5 + aa, d);',
    '}',

    'void main(){',
    '  vec2 px = gl_FragCoord.xy / uDpr;',
    '  px.y = uRes.y - px.y;',
    '  float t = uTime;',

    // ---- soft diagonal bands of sun and shade running top left to bottom right
    '  vec2 q = px + vec2(0.0, uScroll * 0.25);',
    '  float warp = (noise(q / 420.0 + t * 0.02) - 0.5) * 70.0;',
    '  float d = q.x * 0.669 - q.y * 0.743 + warp + t * 9.0;',
    '  float band = 0.5 + 0.5 * sin(d / 260.0 * 6.2832);',
    '  band = smoothstep(0.10, 0.90, band);',

    '  vec3 litL = vec3(0.250, 0.580, 0.380), shL = vec3(0.180, 0.450, 0.320);',
    '  vec3 litD = vec3(0.105, 0.270, 0.175), shD = vec3(0.058, 0.165, 0.115);',
    '  vec3 col = mix(mix(shL, litL, band), mix(shD, litD, band), uDark);',
    '  float grain = 0.5 * noise(px * 0.9) + 0.5 * noise(px * 2.3 + 11.0);',
    '  col *= 0.985 + 0.03 * grain;',

    // ---- the printed grid: 48px squares, heavier every 5, a 45 degree guide
    '  vec2 m = px + vec2(0.0, uScroll * 0.35);',
    '  float minor = max(gridLine(m.x, 48.0, 1.0), gridLine(m.y, 48.0, 1.0));',
    '  float major = max(gridLine(m.x, 240.0, 1.8), gridLine(m.y, 240.0, 1.8));',
    '  float diag = gridLine(m.x + m.y, 1440.0, 1.2);',
    '  float ink = minor * 0.26 + major * 0.40 + diag * 0.38;',

    // ---- ruler ticks along the top and left edges of the window
    '  float tx = gridLine(px.x, 48.0, 1.2), ty = gridLine(px.y, 48.0, 1.2);',
    '  float txM = gridLine(px.x, 240.0, 1.6), tyM = gridLine(px.y, 240.0, 1.6);',
    '  float topT = tx * step(px.y, 7.0) + txM * step(px.y, 14.0);',
    '  float leftT = ty * step(px.x, 7.0) + tyM * step(px.x, 14.0);',
    '  ink += clamp(topT + leftT, 0.0, 1.0) * 0.55;',

    '  vec3 lineC = vec3(0.930, 0.970, 0.880);',
    '  col = mix(col, lineC, clamp(ink * mix(1.0, 0.45, uDark), 0.0, 1.0));',
    '  col *= 1.0 - 0.10 * smoothstep(0.55, 1.25, length(px / uRes - 0.5) * 1.4);',
    '  col += (hash(gl_FragCoord.xy + fract(t)) - 0.5) / 255.0;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.warn('mat shader:', gl.getShaderInfoLog(sh)); return null; }
    return sh;
  }
  var vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) { fallback(); return; }
  var prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, 'p');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { fallback(); return; }
  gl.useProgram(prog);

  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // one big triangle
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  var U = {};
  ['uRes', 'uDpr', 'uTime', 'uScroll', 'uDark'].forEach(function (k) { U[k] = gl.getUniformLocation(prog, k); });

  var w = 0, h = 0, dpr = 1;
  var dark = root.dataset.theme === 'dark' ? 1 : 0, darkTo = dark;
  var lastScroll = -1, lastDraw = 0, running = false, dirty = true;
  var t0 = performance.now(), still = 3.2; // the frame shown under reduced motion

  function resize() {
    var nw = innerWidth, nh = innerHeight;
    // phones: the URL bar grows and shrinks the height while scrolling; ignore small changes
    if (w && nw === w && Math.abs(nh - h) < 150) return;
    w = nw; h = nh;
    dpr = Math.min(window.devicePixelRatio || 1, nw < 700 ? 1 : 1.25);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    dirty = true;
    // resizing clears the canvas; repaint in the same task so it never shows black
    draw(performance.now());
  }

  function draw(now) {
    var sy = window.scrollY || 0;
    var time = calm ? still : (now - t0) / 1000;
    gl.uniform2f(U.uRes, w, h);
    gl.uniform1f(U.uDpr, dpr);
    gl.uniform1f(U.uTime, time);
    gl.uniform1f(U.uScroll, sy);
    gl.uniform1f(U.uDark, dark);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    lastScroll = sy; lastDraw = now; dirty = false;
  }

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    // ease between themes
    if (dark !== darkTo) {
      dark += Math.sign(darkTo - dark) * 0.06;
      if (Math.abs(darkTo - dark) < 0.06) dark = darkTo;
      dirty = true;
    }
    var scrolled = (window.scrollY || 0) !== lastScroll;
    // slow ambient drift needs ~30fps; scrolling and theme changes get every frame
    // scrolling used to redraw every frame; the bands drift slowly, so ~30fps looks the same
    // and leaves the GPU free for the page (the paper sheet's WebGL shares it)
    if ((dirty && now - lastDraw > 16) || (scrolled && now - lastDraw > 30) || now - lastDraw > 40) draw(now);
  }

  function start() {
    if (running || calm || document.hidden) return;
    running = true; requestAnimationFrame(frame);
  }
  function stop() { running = false; }

  // theme toggle (site.js sets data-theme on <html>)
  new MutationObserver(function () {
    darkTo = root.dataset.theme === 'dark' ? 1 : 0;
    if (calm) { dark = darkTo; draw(performance.now()); }
    else { dirty = true; draw(performance.now()); }
  }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); stop(); fallback(); });

  resize();
  if (!calm) start();
  root.classList.add('mat-on');

  function fallback() {
    root.classList.add('mat-fallback');
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
  }
})();
