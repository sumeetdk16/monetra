// Velaris: a living simplex-noise gradient drawn in WebGL, behind the hero.
// A dependency-free port of the Velaris React component (same shader: three
// layered noise fields blended into four colours, a centre glow, a vignette
// and film grain). One change for this light page: the vignette fades the
// edges toward the background colour instead of toward black.
//
//   <canvas class="hero-bg" data-velaris
//           data-bg="#ffffff" data-colors="#a7f3d0,#6ee7b7,#d1fae5,#ecfdf5"
//           data-speed="2" data-grain="0.3"></canvas>
//
// Without WebGL the canvas stays empty and the page gradient shows through.
// Under reduced motion one frame is drawn and left still. Paused off screen.
(function () {
  var VERT = [
    'attribute vec2 position;',
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = position * 0.5 + 0.5;',
    '  gl_Position = vec4(position, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FRAG = [
    'precision highp float;',
    'varying vec2 vUv;',
    'uniform vec2  u_resolution;',
    'uniform float u_time;',
    'uniform float u_grain;',
    'uniform vec3  u_colors[4];',
    'uniform vec3  u_bg;',
    'vec3 permute(vec3 x) { return mod(((x*34.0)+1.0)*x, 289.0); }',
    'float snoise(vec2 v){',
    '  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);',
    '  vec2 i  = floor(v + dot(v, C.yy));',
    '  vec2 x0 = v - i + dot(i, C.xx);',
    '  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);',
    '  vec4 x12 = x0.xyxy + C.xxzz;',
    '  x12.xy -= i1;',
    '  i = mod(i, 289.0);',
    '  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));',
    '  vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);',
    '  m = m*m; m = m*m;',
    '  vec3 x = 2.0 * fract(p * C.www) - 1.0;',
    '  vec3 h = abs(x) - 0.5;',
    '  vec3 ox = floor(x + 0.5);',
    '  vec3 a0 = x - ox;',
    '  m *= 1.79284291400159 - 0.85373472095314 * (a0*a0 + h*h);',
    '  vec3 g;',
    '  g.x  = a0.x  * x0.x  + h.x  * x0.y;',
    '  g.yz = a0.yz * x12.xz + h.yz * x12.yw;',
    '  return 130.0 * dot(m, g);',
    '}',
    'void main() {',
    '  vec2 uv = vUv;',
    '  float ratio = u_resolution.x / u_resolution.y;',
    '  vec2 p = uv - 0.5;',
    '  p.x *= ratio;',
    '  float t = u_time * 0.1;',
    '  float n1 = snoise(p * 0.4 + vec2(t * 0.2, -t * 0.3));',
    '  float n2 = snoise(p * 0.55 + vec2(-t * 0.15, t * 0.25) + n1 * 0.25);',
    '  float n3 = snoise(p * 0.75 + vec2(t * 0.1, -t * 0.2) + n2 * 0.2);',
    '  vec3 col = u_bg;',
    '  float dist = length(p) * 1.5;',
    '  float vignette = 1.0 - smoothstep(0.3, 1.2, dist);',
    '  col = mix(col, u_colors[0], smoothstep(-0.2, 0.5, n1) * 0.85);',
    '  col = mix(col, u_colors[1], smoothstep(-0.1, 0.6, n2) * 0.7);',
    '  col = mix(col, u_colors[2], smoothstep(-0.3, 0.4, n3) * 0.6);',
    '  col = mix(col, u_colors[3], smoothstep(0.0, 0.7, n1 * n2) * 0.5);',
    '  float glow = smoothstep(0.8, 0.0, dist) * 0.3;',
    '  col += u_colors[1] * glow;',
    '  col = mix(u_bg, col, vignette);',
    '  float grain = fract(sin(dot(uv, vec2(12.9898, 78.233))) * 43758.5453 + u_time);',
    '  col += (grain - 0.5) * u_grain * 0.1;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function hexToRgb(hex) {
    var h = hex.trim().replace('#', '');
    return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
  }

  function velaris(canvas) {
    var gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false });
    if (!gl) return;
    var d = canvas.dataset;
    var bg = hexToRgb(d.bg || '#000000');
    var colors = (d.colors || '#86efac,#4ade80,#059669,#000000').split(',').slice(0, 4);
    var flat = new Float32Array([].concat.apply([], colors.map(hexToRgb)));
    var speed = parseFloat(d.speed || '2');
    var grain = parseFloat(d.grain || '0.3');
    var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

    function shader(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    }
    var prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var pos = gl.getAttribLocation(prog, 'position');
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

    var uRes = gl.getUniformLocation(prog, 'u_resolution');
    var uTime = gl.getUniformLocation(prog, 'u_time');
    gl.uniform1f(gl.getUniformLocation(prog, 'u_grain'), grain);
    gl.uniform3fv(gl.getUniformLocation(prog, 'u_colors'), flat);
    gl.uniform3f(gl.getUniformLocation(prog, 'u_bg'), bg[0], bg[1], bg[2]);

    // the gradient is soft, so a capped pixel ratio costs nothing visible
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      if (!running) frame(performance.now());
    }

    var raf = 0, running = false;
    var t0 = 8000 + Math.random() * 20000; // start mid-drift, not at the same pattern every load
    function frame(now) {
      gl.uniform1f(uTime, (now + t0) * 0.001 * speed);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    function loop(now) { frame(now); raf = requestAnimationFrame(loop); }
    function start() { if (running || calm) return; running = true; raf = requestAnimationFrame(loop); }
    function stop() { running = false; cancelAnimationFrame(raf); }

    new ResizeObserver(resize).observe(canvas);
    resize();
    canvas.classList.add('on');
    var inView = false;
    var sync = function () { inView && !document.hidden ? start() : stop(); };
    new IntersectionObserver(function (es) { inView = es[0].isIntersecting; sync(); }).observe(canvas);
    document.addEventListener('visibilitychange', sync);
  }

  document.querySelectorAll('canvas[data-velaris]').forEach(velaris);
})();
