const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export function buildLilyBouquetGeometry() {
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
    cream: [0.93, 0.92, 0.74], white: [1.0, 0.99, 0.97], cool: [0.62, 0.70, 0.90],
    leafD: [0.04, 0.20, 0.07], leafL: [0.18, 0.46, 0.14], leafVein: [0.50, 0.70, 0.34],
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
        c = mix3(C.leafD, C.leafL, 0.2 + 0.5 * rand() * (0.4 + 0.6 * u));
        const lat = Math.abs(Math.sin((u * 7.5 - av * 1.6) * Math.PI));
        if (lat < 0.10 && av < 0.92) c = mix3(c, C.leafVein, 0.45 * (1 - av));
        if (av < 0.05) c = mix3(c, C.leafVein, 0.75);
        c = mix3(c, C.leafD, smooth(0.9, 1, av) * 0.4);
        if (!front) c = mix3(c, C.leafL, 0.25);
      } else if (mode === 'lily') {
        c = mix3(o.lp[0], o.lp[1], smooth(0.55, 1, av) * 0.9 + smooth(0.9, 1, u) * 0.2);
        c = mix3(c, o.lp[2], (1 - smooth(0, 0.35, av)) * smooth(0.04, 0.3, u) * (1 - smooth(0.55, 0.95, u)) * 0.75);
        c = mix3(c, [0.72, 0.86, 0.38], (1 - smooth(0, 0.22, u)) * 0.85);
        if (u > 0.1 && u < 0.6 && av < 0.65 && rand() < o.lp[4]) c = o.lp[3];
        if (!front) c = mix3(c, o.lp[1], 0.3);
      } else {
        const dd = Math.max(0, dot(n, LIGHT));
        const pc = o.pc || [C.cream, C.white, C.cream, C.cool];
        c = mix3(pc[0], pc[1], smooth(0, 0.35, u));
        c = mix3(c, pc[2], smooth(0.85, 1, av) * 0.4 + smooth(0.92, 1, u) * 0.3);
        const vn = Math.pow(Math.abs(Math.cos(v * Math.PI * o.nv)), 8);
        c = mix3(c, pc[3], 0.2 * vn * smooth(0.05, 0.5, u) * (1 - av));
        c = mix3(c, pc[3], (1 - dd) * 0.4);
        if (!front) c = mix3(c, pc[0], 0.2);
      }
      const diff = Math.max(0, dot(n, LIGHT));
      let sh = (0.36 + 0.8 * diff) * (0.55 + 0.45 * smooth(0, 0.3, u)) * (0.84 + 0.3 * rand()) * (o.ao || 1);
      if (rand() < 0.04) sh *= 1.5;
      put(PTS, W, shade(c, sh), [0, 0, 0], rand(), 0);
      if (i % 14 === 0) surfSamples.push(W);
    }
    const leaf = mode === 'leaf';
    const hb = leaf ? [0.5, 0.68, 0.36] : mode === 'lily' ? [0.9, 0.8, 0.85] : [0.9, 0.88, 0.7];
    const ht = leaf ? [0.86, 0.94, 0.72] : mode === 'lily' ? [1.0, 1.0, 1.0] : [1.0, 1.0, 0.97];
    for (let i = 0; i < nHair; i++) {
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

  function addRose(center, axis, Rd, N, pc) {
    const fr = frame(center, axis), s = (Rd / 0.38) * (Rd / 0.38);
    for (let i = 0; i < 4500; i++) {
      const th = Math.acos(rnd(-1, 1)), ph = rnd(0, TAU);
      const d = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
      const p = fr.pt([d[0] * Rd * 0.28, d[1] * Rd * 0.28, d[2] * Rd * 0.3 - Rd * 0.2]);
      put(PTS, p, shade(mix3(C.leafD, C.leafL, rand()), (0.3 + 0.7 * Math.max(0, dot(fr.dir(d), LIGHT))) * rnd(0.85, 1.15)), [0, 0, 0], rand(), 0);
      if (i % 25 === 0) surfSamples.push(p);
    }
    for (let i = 0; i < 5; i++) {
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
        wp: 1.4, wq: 0.45, nv: 4, ao: 0.5 + 0.6 * t, pc,
      }, 'petal', ((1500 + 2800 * t) * s) | 0, 24);
    }
  }

  function addLily(center, axis, L, lp) {
    const fr = frame(center, axis), az0 = rnd(0, TAU);
    for (let i = 0; i < 6; i++) {
      const inner = i % 2, l = L * rnd(0.95, 1.05);
      addPetal(fr, {
        L: l, W: l * (inner ? 0.3 : 0.23), az: az0 + i * TAU / 6 + rnd(-.04, .04),
        phi0: rnd(0.62, 0.78) - 0.05 * inner, a1: rnd(0.25, 0.45), a2: rnd(0.35, 0.65),
        tw: rnd(-.2, .2), bend: rnd(-.05, .05), k: 0.45, ruf: inner ? 0.12 : 0.06, fr: 16, ph: rnd(0, TAU),
        r0: 0.01, wp: 0.85, wq: 0.85, nv: 3, lp,
      }, 'lily', 4500, 10);
    }
    for (let i = 0; i < 7; i++) {
      const pist = i === 6, az = az0 + 0.5 + i * TAU / 6, ro = pist ? 0.03 : 0.2, zt = pist ? 0.7 : 0.55;
      const p0 = [0, 0, 0.05 * L], p1 = [0.5 * ro * L * Math.cos(az), 0.5 * ro * L * Math.sin(az), 0.4 * L], p2 = [ro * L * Math.cos(az), ro * L * Math.sin(az), zt * L];
      for (let k = 0; k < 220; k++) {
        const t = rand(), m = 1 - t;
        const p = [0, 1, 2].map(j => m * m * p0[j] + 2 * m * t * p1[j] + t * t * p2[j] + rnd(-0.006, 0.006));
        put(PTS, fr.pt(p), shade(pist ? [0.85, 0.95, 0.7] : [0.85, 0.9, 0.62], rnd(0.7, 1.1)), [0, 0, 0], rand(), 0);
      }
      const d = norm(p2.map((x, j) => x - p1[j]));
      for (let k = 0; k < 220; k++) {
        const e = norm([rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)]).map(x => x * 0.02 * L * Math.sqrt(rand())), s = rnd(-1, 1) * (pist ? 0.02 : 0.07) * L;
        put(PTS, fr.pt(p2.map((x, j) => x + d[j] * s + e[j])), pist ? shade([0.85, 0.9, 0.45], rnd(0.8, 1.1)) : rand() < 0.15 ? [1, 0.8, 0.2] : shade([0.75, 0.32, 0.06], rnd(0.7, 1.15)), [0, 0, 0], rand(), 0);
      }
    }
  }

  function addBud(center, axis, L, lp) {
    const fr = frame(center, axis);
    for (let i = 0; i < 6; i++)
      addPetal(fr, {
        L, W: L * 0.085, az: i * TAU / 6, phi0: 0.2, a1: 0.5, a2: -1.6, tw: rnd(-.3, .3), bend: 0, k: 0.3, ruf: 0.02, fr: 8, ph: rnd(0, TAU),
        r0: 0.01, wp: 0.9, wq: 0.7, nv: 3, lp,
      }, 'lily', 2200, 0);
  }

  function blossom(p, r) {
    for (let k = 0; k < 7; k++) {
      const d = norm([rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)]).map(x => x * (k ? r * rnd(0.5, 1) : 0));
      put(PTS, p.map((x, j) => x + d[j]), k ? shade([1, 1, 0.98], rnd(0.75, 1.05)) : [0.92, 0.85, 0.45], [0, 0, 0], rand(), 0);
    }
  }

  function addGyp(root, dir, len, depth) {
    const q = root.map((x, i) => x + dir[i] * len), mid = root.map((x, i) => (x + q[i]) / 2 + rnd(-0.03, 0.03));
    for (let i = 0, n = Math.max(6, len * 80 | 0); i < n; i++) {
      const t = rand(), m = 1 - t;
      put(PTS, root.map((x, j) => m * m * x + 2 * m * t * mid[j] + t * t * q[j]), shade([0.4, 0.58, 0.32], rnd(0.7, 1.1)), [0, 0, 0], rand(), 0);
    }
    if (depth < 2) for (let k = 0; k < (depth ? 2 : 4); k++) blossom(q.map(x => x + rnd(-0.03, 0.03)), 0.017);
    if (depth) for (let k = 0; k < 3; k++) addGyp(q, norm(dir.map((x, j) => x + rnd(-0.9, 0.9) + (j === 1 ? 0.15 : 0))), len * rnd(0.52, 0.68), depth - 1);
  }

  function addLeaf(origin, axis, az, L) {
    const fr = frame(origin, axis);
    addPetal(fr, {
      L, W: L * 0.5, az, phi0: rnd(1.0, 1.3), a1: rnd(0.3, 0.6), a2: rnd(0, 0.5),
      tw: rnd(-.5, .5), bend: rnd(-.1, .1), k: 0.35, ruf: 0.05, fr: 9, ph: rnd(0, TAU),
      wp: 0.55, wq: 0.65, serr: 0.2, sf: 140,
    }, 'leaf', (16000 * L * L + 1400) | 0, 200);
  }

  function addStem(a, ctrl, b, rad, thorn, cnt = 8000) {
    for (let i = 0; i < cnt; i++) {
      const t = rand(), m = 1 - t, th = rnd(0, TAU);
      const c = [0, 1, 2].map(q => m * m * a[q] + 2 * m * t * ctrl[q] + t * t * b[q]);
      const n = [Math.cos(th), 0, Math.sin(th)];
      const r = rad * (1 + 0.35 * t) * (1 + 0.06 * Math.cos(th * 7));
      const p = [c[0] + n[0] * r, c[1], c[2] + n[2] * r];
      const sh = (0.25 + 0.75 * Math.max(0, n[0] * LIGHT[0] + Math.abs(n[2]) * LIGHT[2])) * rnd(0.8, 1.15);
      put(PTS, p, [0.26 * sh, 0.42 * sh, 0.13 * sh], [0, 0, 0], rand(), 0);
      if (i % 40 === 0) surfSamples.push(p);
      if (i % (thorn ? 170 : 60) === 0) {
        const d = norm([n[0] + rnd(-.3, .3), (thorn ? rnd(-0.6, 0.1) : rnd(0.1, 0.8)), n[2] + rnd(-.3, .3)]).map(x => x * (thorn ? rnd(0.04, 0.08) : rnd(0.025, 0.05)));
        const seed = rand(); put(HAIR, p, (thorn ? [0.5, 0.2, 0.12] : [0.42, 0.6, 0.3]), d, seed, 0); put(HAIR, p, (thorn ? [0.95, 0.6, 0.45] : [0.85, 0.92, 0.7]), d, seed, 1);
      }
    }
  }

  const T = [0, -1.45, -0.35], O = [0, 0.15, -0.2];
  const PR = [[0.4, 0.03, 0.06], [0.82, 0.04, 0.1], [0.6, 0.02, 0.08], [0.28, 0, 0.05]];
  const PB = [[0.95, 0.82, 0.65], [1.0, 0.74, 0.76], [1.0, 0.88, 0.88], [0.72, 0.45, 0.58]];
  const PP = [[0.98, 0.8, 0.5], [1.0, 0.68, 0.5], [1.0, 0.84, 0.66], [0.72, 0.4, 0.36]];
  const BURG = [[0.5, 0.04, 0.1], [0.72, 0.08, 0.16], [0.9, 0.3, 0.38], [0.3, 0, 0.06]];
  const PINK = [[1, 0.84, 0.9], [1, 0.97, 0.98], [0.92, 0.25, 0.5], [0.55, 0.08, 0.25], 0.05];
  const WHITE = [[1, 0.99, 0.96], [1, 1, 1], [0.85, 0.9, 0.7], [0.6, 0.5, 0.3], 0.008];
  const BUD = [[0.55, 0.78, 0.4], [0.75, 0.88, 0.6], [0.95, 0.6, 0.7], [0.5, 0.3, 0.2], 0];
  const blooms = [
    ['l', [-0.1, 0.8, 0.35], [0, 0.25, 1], 0.5, 0, PINK],
    ['l', [-1.0, 0.1, 0.1], [-0.7, 0.15, 0.75], 0.45, 0, WHITE],
    ['l', [0.95, 0.25, 0.1], [0.7, 0.2, 0.75], 0.45, 0, PINK],
    ['b', [0.55, 0.95, -0.05], [0.35, 0.9, 0.2], 0.4, 0, BUD],
    ['r', [0.0, 0.0, 0.75], [0.05, 0.1, 1], 0.34, 34, PR],
    ['r', [-0.6, -0.4, 0.55], [-0.35, -0.1, 1], 0.31, 30, PR],
    ['r', [0.6, -0.4, 0.55], [0.4, -0.1, 1], 0.3, 30, PR],
    ['r', [-1.0, -0.5, 0.2], [-0.7, -0.1, 0.8], 0.27, 26, PR],
    ['r', [0.62, 0.55, 0.4], [0.35, 0.25, 1], 0.3, 28, PB],
    ['r', [0.0, -0.55, 0.7], [0, -0.15, 1], 0.3, 28, PB],
    ['r', [1.0, -0.45, 0.2], [0.7, -0.1, 0.8], 0.27, 26, PB],
    ['r', [-0.62, 0.5, 0.4], [-0.35, 0.25, 1], 0.3, 28, PP],
    ['r', [0.0, 0.45, 0.6], [0, 0.2, 1], 0.27, 24, PP],
  ];
  for (const [kind, c, a] of blooms) {
    const ax = norm(a), att = c.map((x, i) => x - ax[i] * 0.1), r = kind === 'r' ? 0.03 : 0.04;
    const tie = [T[0] + rnd(-0.09, 0.09), T[1], T[2] + rnd(-0.09, 0.09)];
    const end = [tie[0] * 1.4, -2.3, tie[2] * 1.4];
    const mid = att.map((x, i) => (x + tie[i]) / 2 - ax[i] * 0.4);
    addStem(att, mid, tie, r, kind === 'r', 6000);
    addStem(tie, tie.map((x, i) => (x + end[i]) / 2), end, r, kind === 'r', 4500);
  }
  for (const [o, d, az, L] of [
    [[-0.9, -0.6, -0.2], [-0.8, 0.3, 0.4], 1.0, 0.9], [[0.9, -0.6, -0.2], [0.8, 0.3, 0.4], 2.0, 0.9],
    [[-0.5, -0.85, -0.2], [-0.6, -0.4, 0.5], 0.5, 0.85], [[0.5, -0.85, -0.2], [0.6, -0.4, 0.5], 3.5, 0.85],
    [[-1.15, 0.1, -0.25], [-0.9, 0.5, 0.2], 0.3, 0.8], [[1.15, 0.1, -0.25], [0.9, 0.5, 0.2], 2.8, 0.8],
    [[-0.3, 0.95, -0.3], [-0.3, 0.8, 0.3], 0.2, 0.6], [[0.35, 1.0, -0.3], [0.3, 0.8, 0.3], 3.0, 0.6],
    [[-0.15, -0.75, 0.0], [-0.5, -0.7, 0.6], 1.2, 0.55], [[0.15, -0.75, 0.0], [0.5, -0.7, 0.6], 4.2, 0.55],
  ]) addLeaf(o, d, az, L);

  for (const [tx, ty, tz] of [[-1.55, -0.3, -0.1], [-1.5, 0.5, -0.2], [-1.2, 1.0, -0.3], [1.55, -0.2, -0.1], [1.5, 0.55, -0.2], [1.2, 1.05, -0.3], [-0.45, 1.1, -0.4], [0.35, 1.15, -0.4], [-0.95, -0.95, 0.15], [0.95, -0.9, 0.15]]) {
    const a = [T[0] + rnd(-0.05, 0.05), T[1] + 0.1, T[2] + rnd(-0.05, 0.05)], b = [tx, ty, tz];
    const ctl = [tx * 0.3, (a[1] + ty) / 2 + 0.35, (a[2] + tz) / 2];
    addStem(a, ctl, b, 0.012, false, 2500);
    for (let k = 0, t = 0.3; t < 0.99; t += 0.065, k++) {
      const m = 1 - t, p = [0, 1, 2].map(j => m * m * a[j] + 2 * m * t * ctl[j] + t * t * b[j]);
      const d = norm([0, 1, 2].map(j => 2 * m * (ctl[j] - a[j]) + 2 * t * (b[j] - ctl[j])));
      const X = norm(cross([0, 1, 0], d)), Y = cross(d, X), s = norm(cross(d, [0, 0, 1]));
      const l = 0.21 * (1 - 0.3 * t) * rnd(0.85, 1.1);
      addPetal(frame(p, d), {
        L: l, W: l * 0.42, az: Math.atan2(dot(s, Y), dot(s, X)) + (k % 2 ? Math.PI : 0) + rnd(-.35, .35),
        phi0: rnd(0.6, 0.9), a1: rnd(0, 0.2), a2: 0.2, tw: rnd(-.3, .3), bend: rnd(-.05, .05), k: 0.25, ruf: 0, fr: 8, ph: 0, wp: 0.8, wq: 0.5,
      }, 'leaf', 700, 4);
    }
  }

  for (let i = 0; i < 24; i++) {
    const e = rnd(-0.25, 0.95), h = Math.sqrt(1 - e * e), az = i * GOLDEN;
    const dir = norm([h * Math.cos(az), e, h * Math.sin(az) * 0.6]);
    const G = O.map((x, j) => x + dir[j] * rnd(0.95, 1.3)); G[1] = Math.min(G[1], 0.7); G[2] = Math.min(G[2], 0.25);
    const a = [T[0] + rnd(-0.06, 0.06), T[1] + 0.15, T[2] + rnd(-0.06, 0.06)];
    addStem(a, [(a[0] + G[0]) * 0.3, (a[1] + G[1]) / 2, (a[2] + G[2]) / 2], G, 0.006, false, 900);
    addGyp(G, dir, G[1] > 0.4 ? 0.28 : 0.36, 3);
  }
  for (const [kind, c, a, S, n, pal] of blooms) kind === 'r' ? addRose(c, a, S, n, pal) : kind === 'l' ? addLily(c, a, S, pal) : addBud(c, a, S, pal);

  for (let i = 0; i < 5000; i++) {
    const th = rnd(0, TAU), y = rnd(-1.75, -1.57), n = [Math.cos(th), 0, Math.sin(th)];
    const sh = (0.35 + 0.8 * Math.max(0, dot(n, LIGHT))) * rnd(0.85, 1.15);
    const p = [T[0] + n[0] * 0.17, y, T[2] + n[2] * 0.17];
    put(PTS, p, shade(mix3(BURG[1], BURG[2], rand() * 0.6), sh), [0, 0, 0], rand(), 0);
    if (i % 30 === 0) surfSamples.push(p);
  }
  const bc = [0, -1.66, T[2] + 0.22], bow = frame(bc, [0, 0, 1]);
  for (const [az, L, W, phi0] of [[0.25, 0.38, 0.17, 1.5], [Math.PI - 0.25, 0.38, 0.17, 1.5], [4.36, 0.55, 0.07, 1.75], [5.06, 0.5, 0.07, 1.75]])
    addPetal(bow, {
      L, W, az, phi0, a1: 0.3, a2: 0, tw: rnd(-.3, .3), bend: rnd(-.08, .08), k: 0.25, ruf: 0.02, fr: 8, ph: rnd(0, TAU),
      wp: 0.8, wq: 0.5, nv: 2, pc: BURG,
    }, 'petal', 1400, 10);
  for (let i = 0; i < 900; i++) {
    const th = Math.acos(rnd(-1, 1)), ph = rnd(0, TAU), d = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
    put(PTS, [bc[0] + d[0] * 0.07, bc[1] + d[1] * 0.07, bc[2] + d[2] * 0.07], shade(BURG[1], (0.4 + 0.8 * Math.max(0, dot(d, LIGHT))) * rnd(0.85, 1.15)), [0, 0, 0], rand(), 0);
  }

  const bins = new Map(), bh = 0.022;
  surfSamples.forEach((p, i) => { const k = Math.floor(p[1] / bh); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(i); });
  let made = 0, guard = 0;
  while (made < 2500 && guard++ < 200000) {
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

  return { points: PTS, hair: HAIR, connections: CONN };
}
