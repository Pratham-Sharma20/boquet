export function createPointScene(cv, geometry, opts = {}) {
  if (!(cv instanceof HTMLCanvasElement)) {
    throw new TypeError('A canvas element is required to render the scene.');
  }

  const gl = cv.getContext('webgl', { antialias: true, alpha: true, preserveDrawingBuffer: true });
  if (!gl) {
    throw new Error('WebGL is unavailable. Try a modern browser with hardware acceleration enabled.');
  }

  const { points: PTS, hair: HAIR, connections: CONN } = geometry;
  const o = { flow: 0.055, jitter: 0.0012, size: 2.6, connAlpha: 0.2, ...opts };

const VS = `
attribute vec3 aPos, aCol, aVec; attribute vec2 aSF;
uniform mat3 uR; uniform float uT, uF, uAsp, uPs, uAlpha, uBias, uHair, uFlow, uJit;
varying vec4 vC;
vec3 flow(vec3 p, float t){
  return vec3(
    sin(p.y*1.9 + t*0.55) + 0.6*sin(p.z*3.1 + p.x*1.3 + t*0.37),
    sin(p.x*2.2 + t*0.47 + 1.7) + 0.6*sin(p.z*2.7 - t*0.41 + p.y*0.9),
    sin(p.x*2.9 + p.y*1.1 + t*0.43) + 0.6*sin(p.y*2.5 - t*0.52));
}
void main(){
  float s = aSF.x, tip = aSF.y;
  vec3 p = aPos;
  p += uFlow * flow(p, uT);
  p += 0.004 * flow(p*3.7 + 4.0, uT*1.9);
  p += uJit * vec3(sin(uT*2.3 + s*90.0), cos(uT*2.9 + s*70.0), sin(uT*1.7 + s*50.0));
  vec3 hv = aVec * uHair * (0.7 + 0.5*sin(uT*1.4 + s*40.0));
  hv += length(aVec) * 0.4 * vec3(sin(uT*2.1 + s*61.0), cos(uT*1.7 + s*47.0), sin(uT*1.3 + s*29.0));
  p += tip * hv;
  vec3 q = uR * p;
  float w = 6.0 - q.z;
  gl_Position = vec4(q.x*uF/uAsp, (q.y + 0.45)*uF, (-q.z*0.15 - uBias)*w, w);
  gl_PointSize = uPs * 6.0 / w;
  vC = vec4(aCol, uAlpha * (1.0 - 0.45*tip));
}`;
const FS = `precision mediump float; varying vec4 vC; void main(){ gl_FragColor = vC; }`;
function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
const prog = gl.createProgram();
gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
gl.linkProgram(prog); gl.useProgram(prog);
const loc = {}; for (const n of ['aPos', 'aCol', 'aVec', 'aSF']) loc[n] = gl.getAttribLocation(prog, n);
const U = {}; for (const n of ['uR', 'uT', 'uF', 'uAsp', 'uPs', 'uAlpha', 'uBias', 'uHair', 'uFlow', 'uJit']) U[n] = gl.getUniformLocation(prog, n);

function buf(o) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, o.a.subarray(0, o.n), gl.STATIC_DRAW); return { b, n: o.n / 11 }; }
const B = { pts: buf(PTS), hair: buf(HAIR), conn: buf(CONN) };
function bind(o) {
  gl.bindBuffer(gl.ARRAY_BUFFER, o.b); const S = 44;
  gl.enableVertexAttribArray(loc.aPos); gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, S, 0);
  gl.enableVertexAttribArray(loc.aCol); gl.vertexAttribPointer(loc.aCol, 3, gl.FLOAT, false, S, 12);
  gl.enableVertexAttribArray(loc.aVec); gl.vertexAttribPointer(loc.aVec, 3, gl.FLOAT, false, S, 24);
  gl.enableVertexAttribArray(loc.aSF); gl.vertexAttribPointer(loc.aSF, 2, gl.FLOAT, false, S, 36);
}

let W, H, DPR;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = cv.clientWidth || innerWidth; H = cv.clientHeight || innerHeight; cv.width = W * DPR; cv.height = H * DPR;
  gl.viewport(0, 0, cv.width, cv.height);
}
window.addEventListener('resize', resize); resize();

const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
window.addEventListener('pointermove', e => { mouse.tx = e.clientX / W * 2 - 1; mouse.ty = e.clientY / H * 2 - 1; });
let paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches, t = 0, last = performance.now(), running = false;
window.addEventListener('keydown', e => { if (running && e.key === ' ') { paused = !paused; e.preventDefault(); } });

function frameLoop(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!paused) t += dt;
  mouse.x += (mouse.tx - mouse.x) * 0.05; mouse.y += (mouse.ty - mouse.y) * 0.05;
  const ay = Math.sin(t * 0.23) * 0.10 + mouse.x * 0.28, ax = Math.sin(t * 0.17 + 1) * 0.04 + mouse.y * 0.16;
  const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
  const R = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy];
  const asp = cv.width / cv.height;
  gl.depthMask(true);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  gl.uniformMatrix3fv(U.uR, false, R);
  gl.uniform1f(U.uT, t); gl.uniform1f(U.uAsp, asp);
  gl.uniform1f(U.uF, Math.min(6 / 2.0, 6 * asp / 1.8));
  gl.uniform1f(U.uPs, Math.max(1.8, Math.min(cv.height, cv.width * 1.2) / 900 * o.size));
  gl.uniform1f(U.uFlow, o.flow); gl.uniform1f(U.uJit, o.jitter);
  gl.uniform1f(U.uHair, 1.0 + 0.45 * Math.sin(t * 0.55));

  gl.disable(gl.BLEND); gl.depthMask(true);
  gl.uniform1f(U.uAlpha, 1); gl.uniform1f(U.uBias, 0);
  bind(B.pts); gl.drawArrays(gl.POINTS, 0, B.pts.n);

  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  gl.uniform1f(U.uAlpha, o.connAlpha);
  bind(B.conn); gl.drawArrays(gl.LINES, 0, B.conn.n);
  gl.uniform1f(U.uAlpha, 0.7); gl.uniform1f(U.uBias, 0.004);
  bind(B.hair); gl.drawArrays(gl.LINES, 0, B.hair.n);
  requestAnimationFrame(frameLoop);
}

// Only the visible scene draws, so two WebGL scenes never fight over the battery.
return {
  setActive(on) {
    if (on && !running) { running = true; last = performance.now(); resize(); requestAnimationFrame(frameLoop); }
    else if (!on) running = false;
  },
};
}
