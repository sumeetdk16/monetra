// Forest-green waves for the hero. A small WebGL fragment shader that
// reproduces the "frorest-green" recipe from 21st.dev (waves preset,
// palette #0D1B0F / #3E8E41 / #C7F464 / #FFFDE1, light grain). Own code, no
// external requests. Motion exists to give the surface a slow, living feel;
// it is paused offscreen and drawn once under reduced motion. If WebGL is
// missing, the CSS gradient on .hero-bg shows instead.
(function () {
  const cv = document.getElementById('hero-bg');
  if (!cv) return;
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;

  const vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const fs = `precision mediump float;
uniform vec2 r; uniform float t;
const vec3 c0=vec3(.051,.106,.059), c1=vec3(.243,.557,.255), c2=vec3(.78,.957,.392), c3=vec3(1.,.992,.882);
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n(p);p=p*2.03+17.;a*=.5;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy/r; float asp=r.x/r.y; vec2 p=vec2(uv.x*asp,uv.y);
  float w=fbm(vec2(p.x*.9+t*.045,p.y*1.5-t*.035));
  float w2=fbm(p*2.1+vec2(-t*.05,t*.03)+w*1.6);
  float y=clamp(uv.y*.72-.07+(w-.5)*.55+(w2-.5)*.18,0.,1.);
  vec3 c=mix(c0,c1,smoothstep(.12,.5,y));
  c=mix(c,c2,smoothstep(.5,.78,y));
  c=mix(c,c3,smoothstep(.84,1.02,y));
  c+=(h(floor(gl_FragCoord.xy))-.5)*.075;
  gl_FragColor=vec4(c,1.);
}`;
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
  gl.useProgram(pr);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uR = gl.getUniformLocation(pr, 'r'), uT = gl.getUniformLocation(pr, 't');

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, visible = true, t0 = performance.now();
  const size = () => {
    const k = Math.min(devicePixelRatio || 1, 1.5) * 0.6; // soft by design, cheap to draw
    cv.width = Math.max(2, Math.round(cv.clientWidth * k));
    cv.height = Math.max(2, Math.round(cv.clientHeight * k));
    gl.viewport(0, 0, cv.width, cv.height);
  };
  const draw = (now) => {
    gl.uniform2f(uR, cv.width, cv.height);
    gl.uniform1f(uT, calm ? 14 : (now - t0) / 1000 + 14);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!calm && visible) raf = requestAnimationFrame(draw); else raf = 0;
  };
  size();
  draw(performance.now());
  cv.classList.add('on');
  new ResizeObserver(() => { size(); if (!raf) draw(performance.now()); }).observe(cv);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf && !calm) raf = requestAnimationFrame(draw);
  }).observe(cv);
})();
