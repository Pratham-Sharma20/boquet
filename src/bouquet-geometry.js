const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

let _s = 20261213;
function rand() { _s = (_s * 1664525 + 1013904223) >>> 0; return _s / 4294967296; }
const rnd = (a, b) => a + rand() * (b - a);
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const LIGHT = norm([-0.35, 0.55, 0.78]);

const store = () => ({ a: new Float32Array(1 << 21), n: 0 });
const PTS = store(), HAIR = store(), CONN = store();
const surfSamples = [];
function put(o, p, c, v, seed, flag) {
  if (o.n + 11 > o.a.length) { const g = new Float32Array(o.a.length * 2); g.set(o.a); o.a = g; }
  o.a.set([p[0], p[1], p[2], c[0], c[1], c[2], v[0], v[1], v[2], seed, flag], o.n); o.n += 11;
}
const shade = (c, s) => [Math.min(1, c[0] * s), Math.min(1, c[1] * s), Math.min(1, c[2] * s)];

function frame(center, axis) {
  const Z = norm(axis);
  let X = cross([0, 1, 0], Z); if (Math.hypot(...X) < 1e-3) X = [1, 0, 0]; X = norm(X);
  const Y = cross(Z, X);
  return {
    pt: p => [center[0] + X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2], center[1] + X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2], center[2] + X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2]],
    dir: p => [X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2], X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2], X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2]],
  };
}

function petalSurface(o) {
  const N = 140, R = new Float32Array(N + 1), Zt = new Float32Array(N + 1), PH = new Float32Array(N + 1);
  let r = (o.r0 || 0) + 0.03 * o.L, z = o.z0 || 0;
  for (let i = 0; i <= N; i++) {
    const u = i / N, ph = o.phi0 + o.a1 * u + o.a2 * u * u * u;
    R[i] = r; Zt[i] = z; PH[i] = ph;
    r += Math.sin(ph) * o.L / N; z += Math.cos(ph) * o.L / N;
  }
  const ca = Math.cos(o.az), sa = Math.sin(o.az);
  const wp = o.wp || 0.78, wq = o.wq || 0.72;
  const width = u => {
    const uc = clamp(u, 0, 1);
    let w = o.W * Math.pow(Math.sin(Math.PI * Math.pow(uc, wp)), wq);
    if (o.serr) w *= 1 + o.serr * (Math.abs(Math.sin(uc * o.sf)) - 0.5) * smooth(0.05, 0.3, uc);
    return w;
  };
  function pos(u, v) {
    const uc = clamp(u, 0, 1), f = uc * N, i = Math.min(N - 1, f | 0), t = f - i;
    const rr = R[i] + (R[i + 1] - R[i]) * t, zz = Zt[i] + (Zt[i + 1] - Zt[i]) * t, ph = PH[i] + (PH[i + 1] - PH[i]) * t;
    const w = width(uc);
    const nr = -Math.cos(ph), nz = Math.sin(ph);
    const tw = o.tw * uc, ct = Math.cos(tw), st = Math.sin(tw);
    const off = w * (-o.k * v * v
      + o.ruf * Math.sin(uc * o.fr + o.ph + v * 1.3) * v * v * smooth(0.15, 0.6, uc)
      - 0.10 * Math.exp(-(v * v) / 0.02));
    const sv = v * w;
    const sideAmt = sv * ct - off * st, nAmt = sv * st + off * ct;
    const rad = rr + nr * nAmt, zloc = zz + nz * nAmt, tang = sideAmt + o.bend * uc * uc * o.L;
    return [ca * rad - sa * tang, sa * rad + ca * tang, zloc];
  }
  function inner(u) { const i = Math.round(clamp(u, 0, 1) * N), ph = PH[i]; return [-Math.cos(ph) * ca, -Math.cos(ph) * sa, Math.sin(ph)]; }
  return { pos, width, inner };
}

const C = {
  blue: [0.16, 0.45, 1.0], blueD: [0.08, 0.22, 0.8], peri: [0.5, 0.72, 1.0],
  violet: [0.62, 0.42, 1.0], pale: [0.88, 0.95, 1.0],
  cream: [1.0, 0.96, 0.78], white: [1.0, 1.0, 1.0], cool: [0.72, 0.74, 1.0],
  leafD: [0.06, 0.45, 0.16], leafL: [0.30, 0.82, 0.28], leafVein: [0.75, 0.95, 0.5],
  inkB: [0.04, 0.07, 0.32], inkW: [0.38, 0.32, 0.58], inkG: [0.02, 0.16, 0.06],
};

function addPetal(fr, o, mode, nPts, nHair) {
  const S = petalSurface(o);
  for (let i = 0; i < nPts; i++) {
    const u = Math.pow(rand(), 0.85), v = rnd(-1, 1), av = Math.abs(v);
    const P = S.pos(u, v), e = 0.004;
    const Pu = S.pos(u + e, v), Pv = S.pos(u, v + e);
    let nl = norm(cross([Pu[0] - P[0], Pu[1] - P[1], Pu[2] - P[2]], [Pv[0] - P[0], Pv[1] - P[1], Pv[2] - P[2]]));
    const ni = S.inner(u); if (dot(nl, ni) < 0) nl = [-nl[0], -nl[1], -nl[2]];
    let n = fr.dir(nl);
    const W = fr.pt(P);
    const front = n[2] > 0; if (!front) n = [-n[0], -n[1], -n[2]];
    let c;
    if (mode === 'leaf') {
      c = mix3(C.leafD, C.leafL, u > 0.5 ? 0.8 : 0.5);
      const lat = Math.abs(Math.sin((u * 7.5 - av * 1.6) * Math.PI));
      if (lat < 0.10 && av < 0.92) c = mix3(c, C.leafVein, 0.45 * (1 - av));
      if (av < 0.05) c = mix3(c, C.leafVein, 0.75);
      c = mix3(c, C.leafD, smooth(0.9, 1, av) * 0.4);
      if (!front) c = mix3(c, C.leafL, 0.25);
    } else if (mode === 'sepal') {                                                                      // sepal: blue to violet, pale at base and rim
      c = mix3(C.blue, C.violet, o.hue);
      if (u > 0.55) c = mix3(c, C.peri, 0.5);
      if (u < 0.2) c = C.pale;
      if (av < 0.1 && u > 0.25 && u < 0.8) c = mix3(c, C.pale, 0.6);
      const vn = Math.pow(Math.abs(Math.cos(v * Math.PI * o.nv)), 8);
      if (vn > 0.6 && u > 0.3 && av < 0.7) c = mix3(c, C.blueD, 0.45);
      if (!front) c = mix3(c, C.pale, 0.25);
    } else {                                                                      // rose petal: cream claw, white body, cool shadows
      const dd = Math.max(0, dot(n, LIGHT));
      c = u < 0.14 ? C.cream : C.white;
      if (av > 0.9 || u > 0.94) c = mix3(c, C.cream, 0.45);
      const vn = Math.pow(Math.abs(Math.cos(v * Math.PI * o.nv)), 8);
      if (vn > 0.6 && u > 0.3 && av < 0.7) c = mix3(c, C.cool, 0.5);
      if (dd < 0.3) c = mix3(c, C.cool, 0.55);
      if (!front) c = mix3(c, C.cream, 0.2);
    }
    const diff = Math.max(0, dot(n, LIGHT));
    const sh = (diff > 0.6 ? 1.1 : diff > 0.28 ? 0.82 : 0.64) * (o.ao ? 0.7 + 0.3 * o.ao : 1);
    put(PTS, W, shade(c, sh), [0, 0, 0], rand(), 0);
    if (i % 14 === 0) surfSamples.push(W);
  }
  const ink = mode === 'leaf' ? C.inkG : mode === 'sepal' ? C.inkB : C.inkW;
  for (let i = 0, m = Math.max(30, nPts * 0.3 | 0); i < m; i++)
    put(PTS, fr.pt(S.pos(rand(), rand() < 0.5 ? -1 : 1)), ink, [0, 0, 0], rand(), 0);
  const leaf = mode === 'leaf';
  const hb = leaf ? [0.5, 0.68, 0.36] : mode === 'sepal' ? [0.35, 0.5, 1.0] : [0.9, 0.88, 0.7];
  const ht = leaf ? [0.86, 0.94, 0.72] : mode === 'sepal' ? [0.9, 0.95, 1.0] : [1.0, 1.0, 0.97];
  for (let i = 0; i < nHair >> 3; i++) {
    const u = 0.06 + 0.94 * Math.pow(rand(), 0.8), v = rand() < 0.5 ? -1 : 1;
    const P = S.pos(u, v), Q = S.pos(Math.min(1.02, u + 0.03 * rnd(-1, 2)), v * 1.3);
    let d = norm([Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]]);
    d = norm([d[0] + rnd(-.45, .45), d[1] + rnd(-.45, .45), d[2] + rnd(-.45, .45)]);
    const len = o.L * (leaf ? rnd(0.03, 0.07) : rnd(0.03, 0.09)) * (rand() < 0.08 ? 2.2 : 1);
    const W = fr.pt(P), V = fr.dir(d).map(x => x * len);
    const seed = rand();
    put(HAIR, W, hb, V, seed, 0); put(HAIR, W, ht, V, seed, 1);
  }
}

// A rose: petals spiral out on the golden angle, tight cupped bud in the middle, outer petals opening and rolling back.
function addRose(center, axis, Rd, N) {
  const fr = frame(center, axis), s = (Rd / 0.38) * (Rd / 0.38);
  for (let i = 0; i < 4500; i++) {                                       // green hip under the bloom
    const th = Math.acos(rnd(-1, 1)), ph = rnd(0, TAU);
    const d = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
    const p = fr.pt([d[0] * Rd * 0.28, d[1] * Rd * 0.28, d[2] * Rd * 0.3 - Rd * 0.2]);
    put(PTS, p, shade(mix3(C.leafD, C.leafL, rand()), (0.3 + 0.7 * Math.max(0, dot(fr.dir(d), LIGHT))) * rnd(0.85, 1.15)), [0, 0, 0], rand(), 0);
    if (i % 25 === 0) surfSamples.push(p);
  }
  for (let i = 0; i < 5; i++) {                                          // reflexed calyx
    const l = Rd * rnd(0.8, 1.0);
    addPetal(fr, {
      L: l, W: l * 0.14, az: i * TAU / 5 + rnd(-.15, .15), phi0: rnd(1.7, 2.0), a1: rnd(-0.1, 0.3), a2: 0,
      tw: rnd(-.5, .5), bend: rnd(-.1, .1), k: 0.3, ruf: 0.03, fr: 8, ph: rnd(0, TAU),
      r0: Rd * 0.15, z0: -Rd * 0.05, wp: 0.5, wq: 0.7,
    }, 'leaf', 900, 60);
  }
  for (let i = 0; i < N; i++) {
    const t = i / N, L = Rd * (0.5 + 0.7 * t) * rnd(0.92, 1.08);
    addPetal(fr, {
      L, W: L * (0.6 + 0.25 * t), az: i * GOLDEN + rnd(-.06, .06),
      phi0: 0.06 + 1.05 * Math.pow(t, 1.1), a1: -0.35 + 0.8 * t, a2: 0.7 * t * t,
      tw: rnd(-.25, .25), bend: rnd(-.06, .06), k: 0.7 - 0.3 * t, ruf: 0.04 + 0.08 * t, fr: rnd(9, 13), ph: rnd(0, TAU),
      r0: Rd * (0.04 + 0.42 * t), z0: Rd * (0.45 - 0.5 * t),
      wp: 1.4, wq: 0.45, nv: 4, ao: 0.5 + 0.6 * t,
    }, 'petal', ((1500 + 2800 * t) * s) | 0, 24);
  }
}

// A mophead: florets on a golden-angle spiral over a dome, four rounded sepals each, a tiny fertile centre in the middle.
function addHead(center, axis, Rd, n, hue) {
  const fr = frame(center, axis), TH = 1.5;
  const sp = Rd * Math.sqrt(TAU * (1 - Math.cos(TH)) / n), L = sp * 1.1;
  for (let i = 0; i < n * 70; i++) {                                     // dark cushion under the florets
    const th = Math.acos(1 - rand() * (1 - Math.cos(2.0))), ph = rnd(0, TAU);
    const d = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
    const s = (0.3 + 0.6 * Math.max(0, dot(fr.dir(d), LIGHT))) * rnd(0.8, 1.2);
    put(PTS, fr.pt(d.map(x => x * Rd * 0.9)), shade(mix3([0.04, 0.10, 0.22], [0.08, 0.24, 0.16], rand()), s), [0, 0, 0], rand(), 0);
  }
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, th = Math.acos(1 - f * (1 - Math.cos(TH))), ph = i * GOLDEN;
    const d = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
    const P = d.map(x => x * Rd * rnd(0.97, 1.03));
    const ff = frame(fr.pt(P), fr.dir(norm(d.map(x => x + rnd(-.1, .1)))));
    const ao = 0.7 + 0.45 * Math.cos(th), h = clamp(hue + 0.22 * f + rnd(-0.1, 0.1)), base = rnd(0, TAU);
    for (let k = 0; k < 4; k++) {
      const l = L * rnd(0.85, 1.12);
      addPetal(ff, {
        L: l, W: l * rnd(0.46, 0.56), az: base + k * TAU / 4 + rnd(-.18, .18),
        phi0: rnd(1.2, 1.45), a1: rnd(-0.3, 0.2), a2: rnd(-0.2, 0.3),
        tw: rnd(-.5, .5), bend: rnd(-.06, .06), k: rnd(0.3, 0.6), ruf: 0.03, fr: 9, ph: rnd(0, TAU),
        r0: l * 0.04, wp: 0.75, wq: 0.45, nv: 3, hue: h, ao,
      }, 'sepal', 220, 18);
    }
    const cp = ff.pt([0, 0, L * 0.12]);
    for (let k = 0; k < 14; k++)
      put(PTS, ff.pt([rnd(-1, 1) * L * 0.1, rnd(-1, 1) * L * 0.1, L * 0.1]), shade([1.0, 0.85, 0.15], rnd(0.95, 1.1)), [0, 0, 0], rand(), 0);
    for (let k = 0; k < 3; k++) {
      const v = ff.dir(norm([rnd(-.5, .5), rnd(-.5, .5), 1])).map(x => x * L * rnd(0.2, 0.4)), seed = rand();
      put(HAIR, cp, [0.6, 0.7, 0.5], v, seed, 0); put(HAIR, cp, [1.0, 0.97, 0.75], v, seed, 1);
    }
    if (i % 2 === 0) surfSamples.push(cp);
  }
}

function addLeaf(origin, axis, az, L) {
  const fr = frame(origin, axis);
  addPetal(fr, {
    L, W: L * 0.5, az, phi0: rnd(1.0, 1.3), a1: rnd(0.3, 0.6), a2: rnd(0, 0.5),
    tw: rnd(-.5, .5), bend: rnd(-.1, .1), k: 0.35, ruf: 0.05, fr: 9, ph: rnd(0, TAU),
    wp: 0.55, wq: 0.65, serr: 0.2, sf: 140,
  }, 'leaf', (16000 * L * L + 1400) | 0, 200);
}

function addStem(a, ctrl, b, rad, thorn) {
  for (let i = 0; i < 8000; i++) {
    const t = rand(), m = 1 - t, th = rnd(0, TAU);
    const c = [0, 1, 2].map(q => m * m * a[q] + 2 * m * t * ctrl[q] + t * t * b[q]);
    const n = [Math.cos(th), 0, Math.sin(th)];
    const r = rad * (1 + 0.35 * t) * (1 + 0.06 * Math.cos(th * 7));
    const p = [c[0] + n[0] * r, c[1], c[2] + n[2] * r];
    const sh = (0.25 + 0.75 * Math.max(0, n[0] * LIGHT[0] + Math.abs(n[2]) * LIGHT[2])) * rnd(0.8, 1.15);
    put(PTS, p, shade([0.22, 0.72, 0.22], sh > 0.6 ? 1.0 : 0.65), [0, 0, 0], rand(), 0);
    if (i % 40 === 0) surfSamples.push(p);
    if (i % (thorn ? 170 : 60) === 0) {
      const d = norm([n[0] + rnd(-.3, .3), (thorn ? rnd(-0.6, 0.1) : rnd(0.1, 0.8)), n[2] + rnd(-.3, .3)]).map(x => x * (thorn ? rnd(0.04, 0.08) : rnd(0.025, 0.05)));
      const seed = rand(); put(HAIR, p, (thorn ? [0.5, 0.2, 0.12] : [0.42, 0.6, 0.3]), d, seed, 0); put(HAIR, p, (thorn ? [0.95, 0.6, 0.45] : [0.85, 0.92, 0.7]), d, seed, 1);
    }
  }
}

function buildScene() {
  const T = [0, -1.3, -0.35];                                            // where the stems are tied
  // kind, centre, facing, radius, petals/florets, hue
  const blooms = [
    ['h', [-0.05, 0.55, 0.35], [0, 0.1, 1], 0.5, 150, 0.05],
    ['h', [-0.85, -0.25, 0.1], [-0.45, 0.05, 0.9], 0.42, 110, 0.35],
    ['h', [0.9, -0.15, 0.1], [0.45, 0.05, 0.9], 0.4, 100, 0.15],
    ['r', [0.35, 0.0, 0.7], [0.15, 0.1, 1], 0.36, 34],
    ['r', [-0.62, 0.62, 0.3], [-0.45, 0.35, 0.8], 0.3, 28],
    ['r', [0.68, 0.7, 0.3], [0.45, 0.35, 0.8], 0.3, 28],
    ['r', [-0.35, -0.5, 0.55], [-0.2, -0.1, 1], 0.33, 30],
    ['r', [0.5, -0.55, 0.45], [0.3, -0.2, 1], 0.31, 28],
    ['r', [-1.25, 0.25, -0.05], [-0.8, 0.2, 0.6], 0.25, 24],
    ['r', [1.25, 0.35, -0.05], [0.8, 0.2, 0.6], 0.25, 24],
  ];
  for (const [kind, c, a, Rd] of blooms) {
    const ax = norm(a), att = c.map((x, i) => x - ax[i] * 0.1);
    const tie = [T[0] + rnd(-0.07, 0.07), T[1], T[2] + rnd(-0.07, 0.07)];
    const end = [tie[0] * 1.4, -2.3, tie[2] * 1.4];
    const mid = att.map((x, i) => (x + tie[i]) / 2 - ax[i] * 0.4);
    addStem(att, mid, tie, 0.03, kind === 'r');
    addStem(tie, tie.map((x, i) => (x + end[i]) / 2), end, 0.03, kind === 'r');
  }
  // leaves ringing the dome: origin, direction, azimuth, length
  for (const [o, d, az, L] of [
    [[-0.9, -0.6, -0.2], [-0.8, 0.3, 0.4], 1.0, 0.9], [[0.9, -0.6, -0.2], [0.8, 0.3, 0.4], 2.0, 0.9],
    [[-0.5, -0.85, -0.2], [-0.6, -0.4, 0.5], 0.5, 0.85], [[0.5, -0.85, -0.2], [0.6, -0.4, 0.5], 3.5, 0.85],
    [[-1.15, 0.1, -0.25], [-0.9, 0.5, 0.2], 0.3, 0.8], [[1.15, 0.1, -0.25], [0.9, 0.5, 0.2], 2.8, 0.8],
    [[-0.3, 0.95, -0.3], [-0.3, 0.8, 0.3], 0.2, 0.6], [[0.35, 1.0, -0.3], [0.3, 0.8, 0.3], 3.0, 0.6],
    [[-0.15, -0.75, 0.0], [-0.5, -0.7, 0.6], 1.2, 0.55], [[0.15, -0.75, 0.0], [0.5, -0.7, 0.6], 4.2, 0.55],
  ]) addLeaf(o, d, az, L);
  for (const [kind, c, a, Rd, n, h] of blooms) kind === 'h' ? addHead(c, a, Rd, n, h) : addRose(c, a, Rd, n);

  for (let i = 0; i < 5000; i++) {                                       // satin binding
    const th = rnd(0, TAU), y = rnd(-1.6, -1.42), n = [Math.cos(th), 0, Math.sin(th)];
    const sh = (0.35 + 0.8 * Math.max(0, dot(n, LIGHT))) * rnd(0.85, 1.15);
    const p = [T[0] + n[0] * 0.14, y, T[2] + n[2] * 0.14];
    put(PTS, p, shade(mix3(C.blue, C.pale, 0.35 + 0.4 * rand()), sh), [0, 0, 0], rand(), 0);
    if (i % 30 === 0) surfSamples.push(p);
  }
  const bc = [0, -1.51, T[2] + 0.2], bow = frame(bc, [0, 0, 1]);
  for (const [az, L, W, phi0] of [[0.25, 0.38, 0.17, 1.5], [Math.PI - 0.25, 0.38, 0.17, 1.5], [4.36, 0.55, 0.07, 1.75], [5.06, 0.5, 0.07, 1.75]])
    addPetal(bow, {
      L, W, az, phi0, a1: 0.3, a2: 0, tw: rnd(-.3, .3), bend: rnd(-.08, .08), k: 0.25, ruf: 0.02, fr: 8, ph: rnd(0, TAU),
      wp: 0.8, wq: 0.5, nv: 2, hue: 0,
    }, 'sepal', 1400, 10);
  for (let i = 0; i < 900; i++) {                                        // knot
    const th = Math.acos(rnd(-1, 1)), ph = rnd(0, TAU), d = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
    put(PTS, [bc[0] + d[0] * 0.07, bc[1] + d[1] * 0.07, bc[2] + d[2] * 0.07], shade(mix3(C.blue, C.pale, 0.3), (0.4 + 0.8 * Math.max(0, dot(d, LIGHT))) * rnd(0.85, 1.15)), [0, 0, 0], rand(), 0);
  }

  // Fine threads stretched behind the plant between surfaces at similar heights.
  const bins = new Map(), bh = 0.022;
  surfSamples.forEach((p, i) => { const k = Math.floor(p[1] / bh); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(i); });
  let made = 0, guard = 0;
  while (made < 7000 && guard++ < 200000) {
    const a = surfSamples[rand() * surfSamples.length | 0];
    const row = bins.get(Math.floor(a[1] / bh) + (rand() * 3 | 0) - 1); if (!row) continue;
    const b = surfSamples[row[rand() * row.length | 0]], dx = Math.abs(a[0] - b[0]);
    if (dx < 0.25 || dx > 1.3) continue;
    const z = Math.min(a[2], b[2]) - rnd(0.2, 0.5), g = rnd(0.3, 0.9);
    const col = rand() < 0.3 ? [g, g * 0.88, g * 0.6] : [g * 0.88, g * 0.93, g];
    put(CONN, [a[0], a[1], z], col, [0, 0, 0], rand(), 0);
    put(CONN, [b[0], b[1], z], col, [0, 0, 0], rand(), 0);
    made++;
  }
}

export function buildBouquetGeometry() {
  buildScene();
  return { points: PTS, hair: HAIR, connections: CONN };
}
