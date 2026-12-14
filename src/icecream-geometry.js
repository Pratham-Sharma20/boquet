const TAU = Math.PI * 2;

let _s = 20261216;
function rand() { _s = (_s * 1664525 + 1013904223) >>> 0; return _s / 4294967296; }
const rnd = (a, b) => a + rand() * (b - a);
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const LIGHT = norm([-0.35, 0.55, 0.78]);
const HALF = norm([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);

const store = () => ({ a: new Float32Array(1 << 21), n: 0 });
const PTS = store(), HAIR = store(), CONN = store();
const surfSamples = [];
function put(o, p, c, v, seed, flag) {
  if (o.n + 11 > o.a.length) { const g = new Float32Array(o.a.length * 2); g.set(o.a); o.a = g; }
  o.a.set([p[0], p[1], p[2], c[0], c[1], c[2], v[0], v[1], v[2], seed, flag], o.n); o.n += 11;
}
const shade = (c, s) => [Math.min(1, c[0] * s), Math.min(1, c[1] * s), Math.min(1, c[2] * s)];

const K = {
  cone: [0.9, 0.62, 0.28], coneD: [0.48, 0.26, 0.09], toast: [1.0, 0.8, 0.45],
  milk: [0.55, 0.31, 0.16], dark: [0.34, 0.17, 0.08], chunk: [0.17, 0.08, 0.04],
  sauce: [0.16, 0.07, 0.035],
  sprinkle: [[1, 0.35, 0.55], [1, 0.85, 0.2], [0.95, 0.95, 0.95], [0.2, 0.85, 0.8], [0.5, 0.4, 1], [1, 0.55, 0.15], [0.45, 0.9, 0.3]],
};

// diffuse + glossy highlight + a soft warm rim so the chocolate keeps its shape
function lit(c, n, gloss) {
  const s = 0.3 + 0.85 * Math.max(0, dot(n, LIGHT)), sp = gloss * Math.pow(Math.max(0, dot(n, HALF)), 40), rm = 0.15 * Math.pow(1 - Math.abs(n[2]), 3);
  return [Math.min(1, c[0] * s + sp + rm * 0.9), Math.min(1, c[1] * s + sp + rm * 0.55), Math.min(1, c[2] * s + sp + rm * 0.35)];
}

// Samples a parametric surface P(a, b); colour from col(a, b, p), outward normal from finite differences.
// fuzz = every Nth point also grows a tiny crystal hair.
function surf(n, gen, P, cen, col, gloss, fuzz) {
  for (let i = 0; i < n; i++) {
    const [a, b] = gen(), p = P(a, b), e = 0.003, pa = P(a + e, b), pb = P(a, b + e);
    let nl = norm(cross([pa[0] - p[0], pa[1] - p[1], pa[2] - p[2]], [pb[0] - p[0], pb[1] - p[1], pb[2] - p[2]]));
    if (dot(nl, [p[0] - cen[0], p[1] - cen[1], p[2] - cen[2]]) < 0) nl = nl.map(x => -x);
    put(PTS, p, lit(col(a, b, p), nl, gloss), [0, 0, 0], rand(), 0);
    if (i % 16 === 0) surfSamples.push(p);
    if (fuzz && i % (fuzz * 4) === 0) {
      const d = norm(nl.map(x => x + rnd(-.5, .5))).map(x => x * rnd(0.012, 0.03)), sd = rand();
      put(HAIR, p, [0.55, 0.3, 0.2], d, sd, 0); put(HAIR, p, [1, 0.62, 0.74], d, sd, 1);
    }
  }
}

function buildScene() {
  const tip = -2.2, rim = -0.55, Rc = 0.62, ang = () => rnd(0, TAU);

  // waffle cone: diamond lattice pressed into a cone
  const waf = (a, t) => Math.min(Math.abs(Math.sin(a * 10 + t * 22)), Math.abs(Math.sin(a * 10 - t * 22)));
  const cone = (a, t) => {
    const r = Rc * t * (1 - 0.035 * (1 - smooth(0, 0.18, waf(a, t))));
    return [r * Math.cos(a), tip + (rim - tip) * t, r * Math.sin(a)];
  };
  surf(90000, () => [ang(), Math.sqrt(rand())], cone, [0, (tip + rim) / 2, 0],
    (a, t) => waf(a, t) < 0.14 ? K.coneD : shade(mix3(K.cone, K.toast, smooth(0.1, 0.45, waf(a, t)) * 0.5), rnd(0.92, 1.08)), 0.05, 0);
  surf(8000, () => [ang(), ang()], (a, b) => [(Rc + 0.05 * Math.cos(b)) * Math.cos(a), rim + 0.05 * Math.sin(b), (Rc + 0.05 * Math.cos(b)) * Math.sin(a)],
    [0, rim, 0], () => shade(K.toast, rnd(0.85, 1.0)), 0.1, 0);

  // two lumpy scoops, each sitting on a frilled skirt
  const cA = [0, -0.15, 0], cB = [0, 0.68, 0];
  const scoop = (c, R, s) => (a, f) => {
    const k = 1 + 0.035 * Math.sin(a * 5 + f * 7 + s) + 0.025 * Math.sin(a * 11 - f * 9 + 2 * s) + 0.03 * Math.sin(f * 16 + 2 * Math.sin(a * 3 + s)) * smooth(0.9, 2.3, f);
    return [c[0] + R * k * Math.sin(f) * Math.cos(a), c[1] + 0.92 * R * k * Math.cos(f), c[2] + R * k * Math.sin(f) * Math.sin(a)];
  };
  const choc = (lo, hi, s) => (a, f, p) => Math.sin(p[0] * 23 + s) * Math.sin(p[1] * 19) * Math.sin(p[2] * 21) > 0.55
    ? K.chunk : mix3(lo, hi, 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(f * 14 + 2 * Math.sin(a * 3 + s))) + 0.3 * rand());
  const cap = () => [ang(), Math.acos(1 - rand() * (1 - Math.cos(2.2)))];
  const scA = scoop(cA, 0.72, 0), scB = scoop(cB, 0.55, 2);
  surf(130000, cap, scA, cA, choc(K.dark, K.milk, 0), 0.5, 14);
  surf(90000, cap, scB, cB, choc([0.26, 0.12, 0.06], [0.45, 0.24, 0.12], 2), 0.5, 14);
  const skirt = (cy, R, s) => (a, b) => {
    const tr = 0.1 * (1 + 0.35 * Math.sin(a * 15 + s)), r = R + tr * Math.cos(b);
    return [r * Math.cos(a), cy + 0.8 * tr * Math.sin(b), r * Math.sin(a)];
  };
  surf(20000, () => [ang(), ang()], skirt(-0.5, 0.62, 0), [0, -0.5, 0], choc(K.dark, K.milk, 0), 0.5, 14);
  surf(14000, () => [ang(), ang()], skirt(0.38, 0.47, 2), [0, 0.38, 0], choc([0.26, 0.12, 0.06], [0.45, 0.24, 0.12], 2), 0.5, 14);

  // a sweet little face on the lower scoop (faces the viewer: a = PI/2)
  const FA = Math.PI / 2, R0 = 0.72;
  const dab = (a0, f0, r, col, lift, dx = 0, dy = 0) => {
    const n = Math.round(Math.PI * r * r * 70000);
    for (let i = 0; i < n; i++) {
      const rr = r * Math.sqrt(rand()), th = ang();
      const ox = rr * Math.cos(th) + dx, oy = rr * Math.sin(th) + dy;
      const p = scA(a0 + ox / (R0 * Math.sin(f0)), f0 + oy / (R0 * 0.92)), d = norm(p.map((x, j) => x - cA[j]));
      put(PTS, p.map((x, j) => x + d[j] * lift), col, [0, 0, 0], rand(), 0);
    }
  };
  for (const side of [-1, 1]) {
    const a0 = FA + side * 0.34;
    dab(a0, 1.3, 0.105, [1, 0.97, 0.94], 0.02);                      // white of the eye
    dab(a0, 1.3, 0.075, [0.12, 0.05, 0.08], 0.03);                   // pupil
    dab(a0, 1.3, 0.024, [1, 1, 1], 0.04, -0.025, -0.028);            // sparkle
    dab(FA + side * 0.62, 1.52, 0.075, [1, 0.5, 0.62], 0.018);       // blush
  }
  for (let i = 0; i < 700; i++) {                                    // tiny smile
    const s = rnd(-1, 1), f0 = 1.6 - 0.11 * s * s, a0 = FA + s * 0.2, p = scA(a0 + rnd(-0.01, 0.01), f0 + rnd(-0.015, 0.015));
    const d = norm(p.map((x, j) => x - cA[j]));
    put(PTS, p.map((x, j) => x + d[j] * 0.03), [1, 0.55, 0.65], [0, 0, 0], rand(), 0);
  }

  // melted ice cream running down the cone: angle, length, radius
  for (const [th, L, rad] of [[0.65, 0.3, 0.05], [1.2, 0.5, 0.06], [1.75, 0.34, 0.05], [2.4, 0.6, 0.065]])
    surf(3500, () => [rand(), ang()], (t, q) => {
      const y = rim + 0.02 - t * L, r = Rc * (y - tip) / (rim - tip) + 0.012;
      const k = rad * (1 - 0.35 * t + 0.45 * Math.exp(-Math.pow((t - 0.8) / 0.15, 2))) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.82) / 0.18), 2)));
      const u = r + k * Math.cos(q);
      return [u * Math.cos(th) - k * Math.sin(q) * Math.sin(th), y, u * Math.sin(th) + k * Math.sin(q) * Math.cos(th)];
    }, [0, rim - L / 2, 0], () => mix3(K.dark, K.milk, 0.5 + 0.3 * rand()), 0.6, 0);

  // glossy chocolate sauce cap with drips: angle, extra length, width
  const drips = [[1.2, 0.8, 0.13], [1.9, 0.55, 0.11], [2.6, 0.9, 0.12], [0.5, 0.5, 0.12], [3.6, 0.4, 0.12], [5.3, 0.6, 0.12]];
  const edge = a => 0.95 + 0.12 * Math.sin(a * 3 + 1) + drips.reduce((s, [t, L, w]) => s + L * Math.exp(-(1 - Math.cos(a - t)) / (w * w / 2)), 0);
  const over = k => (a, f) => scB(a, f).map((x, i) => cB[i] + (x - cB[i]) * k);
  const sauceCol = () => mix3(K.sauce, [0.24, 0.1, 0.05], rand() * 0.4);
  surf(60000, () => { const a = ang(); return [a, Math.acos(1 - rand() * (1 - Math.cos(edge(a))))]; }, over(1.03), cB, sauceCol, 1.1, 0);
  surf(5000, () => { const a = ang(); return [a, edge(a) * rnd(0.96, 1)]; }, over(1.05), cB, sauceCol, 1.1, 0);

  // sprinkles: short strokes of points lying on the sauce
  for (let i = 0; i < 420; i++) {
    const a = ang(), f = i % 3 ? rand() * edge(a) * 0.9 : rand() * 0.5, p0 = over(1.04)(a, f), nn = norm(p0.map((x, j) => x - cB[j]));
    let d = norm([rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)]); d = norm(d.map((x, j) => x - nn[j] * dot(d, nn)));
    for (let k = 0; k < 8; k++)
      put(PTS, p0.map((x, j) => x + d[j] * (k / 7 - 0.5) * 0.08 + nn[j] * 0.012), lit(K.sprinkle[i % 7], nn, 0.6), [0, 0, 0], rand(), 0);
  }

  // fine pink-brown threads stretched behind the cone between surfaces at similar heights
  const bins = new Map(), bh = 0.022;
  surfSamples.forEach((p, i) => { const k = Math.floor(p[1] / bh); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(i); });
  let made = 0, guard = 0;
  while (made < 1200 && guard++ < 200000) {
    const a = surfSamples[rand() * surfSamples.length | 0];
    const row = bins.get(Math.floor(a[1] / bh) + (rand() * 3 | 0) - 1); if (!row) continue;
    const b = surfSamples[row[rand() * row.length | 0]], dx = Math.abs(a[0] - b[0]);
    if (dx < 0.25 || dx > 1.3) continue;
    const z = Math.min(a[2], b[2]) - rnd(0.2, 0.5), g = rnd(0.55, 0.95);
    const col = rand() < 0.5 ? [g, g * 0.45, g * 0.6] : [g * 0.7, g * 0.4, g * 0.3];
    put(CONN, [a[0], a[1], z], col, [0, 0, 0], rand(), 0);
    put(CONN, [b[0], b[1], z], col, [0, 0, 0], rand(), 0);
    made++;
  }
}

export function buildIceCreamGeometry() {
  buildScene();
  return { points: PTS, hair: HAIR, connections: CONN };
}
