// Folds a sheet of letter paper with math, then throws it. Works in a browser and in JavaScriptCore (no dependencies).
// Units: folding is in millimeters, flying is in meters, kilograms and seconds.
// Body axes: x = nose, y = up, z = right wing. World: X = downrange, Y = up, Z = right.
const HALF = 107.95,
  LEN = 279.4,
  GSM = 0.075; // half the width of letter paper, its length, 20 lb paper in kg/m2
export const RHO = 1.2, // air: kg/m3, then how thick it is (m2/s)
  NU = 1.5e-5,
  G = 9.81;
const RAD = Math.PI / 180;

export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.gauss = () => Math.sqrt(-2 * Math.log(1 - f())) * Math.cos(2 * Math.PI * f());
  return f;
}

// ---------- what can change from plane to plane ----------
export const GENES = [
  ['tuck', 0, 90], // fold the top edge down this far first (mm)
  ['corner', 45, 68], // first corner fold, degrees from the middle line (45 = edge meets the middle)
  ['tip', 0, 95], // then fold the tip down this far (mm)
  ['corner2', 0, 1.15], // second corner fold: 0 = edge meets the middle, above 1 = skip it
  ['noseH', 0, 34], // body height at the nose (mm)
  ['tailH', 14, 46], // body height at the tail (mm)
  ['dihedral', 0, 22], // wings tilted up (degrees)
  ['elevator', 0, 24], // back edge of the wings bent up (degrees)
  ['winglet', 0, 24], // wing tips folded up (mm)
  ['aim', -8, 45], // throw angle (degrees)
];
export const decode = (g) =>
  Object.fromEntries(
    GENES.map(([k, a, b], i) => {
      let v = a + (b - a) * g[i];
      if ((k === 'tuck' || k === 'tip') && v < 8) v = 0;
      if (k === 'winglet' && v < 6) v = 0;
      return [k, v];
    }),
  );
export const DART = {
  tuck: 0,
  corner: 45,
  tip: 0,
  corner2: 0,
  noseH: 0,
  tailH: 40,
  dihedral: 6,
  elevator: 0,
  winglet: 0,
  aim: 10,
};

// ---------- folding ----------
const EPS = 1e-6;
function cut(poly, ax, ay, nx, ny) {
  // split a convex shape by a line; [behind, in front]
  const a = [],
    b = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length],
      dp = (p[0] - ax) * nx + (p[1] - ay) * ny,
      dq = (q[0] - ax) * nx + (q[1] - ay) * ny;
    if (dp <= EPS) a.push(p);
    if (dp >= -EPS) b.push(p);
    if ((dp > EPS && dq < -EPS) || (dp < -EPS && dq > EPS)) {
      const t = dp / (dp - dq),
        m = p.map((v, k) => v + (q[k] - v) * t);
      a.push(m);
      b.push(m);
    }
  }
  return [area(a) > 0.01 ? a : null, area(b) > 0.01 ? b : null];
}
const area = (p) => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
};

// Each corner carries [folded x, folded y, flat x, flat y], so the same shapes give the wing and the printed crease lines.
export function fold(d) {
  let polys = [
      {
        p: [
          [0, 0, 0, 0],
          [HALF, 0, HALF, 0],
          [HALF, LEN, HALF, LEN],
          [0, LEN, 0, LEN],
        ],
        layer: 0,
        face: 1,
        flips: [],
      },
    ],
    top = 0;
  const steps = [],
    creases = [],
    looks = [];
  const crease = (ax, ay, nx, ny, name) => {
    const next = [],
      lines = [];
    let moved = false;
    top++;
    for (const o of polys) {
      const [keep, flip] = cut(o.p, ax, ay, nx, ny);
      if (keep) next.push({ ...o, p: keep });
      if (flip) {
        moved = true;
        if (keep && !o.flips.length) lines.push(edgeOn(flip, ax, ay, nx, ny));
        next.push({
          p: flip.map((v) => {
            const k = 2 * ((v[0] - ax) * nx + (v[1] - ay) * ny);
            return [v[0] - k * nx, v[1] - k * ny, v[2], v[3]];
          }),
          layer: top * 8 - o.layer,
          face: -o.face,
          flips: [...o.flips, steps.length],
        });
      }
    }
    if (moved) {
      polys = next;
      steps.push({ name, ax, ay, nx, ny });
      creases.push({ name, lines: lines.filter(Boolean) });
      looks.push(polys);
    }
  };
  let nose = LEN;
  if (d.tuck > 0) {
    nose -= d.tuck;
    crease(0, nose, 0, 1, 'tuck');
  }
  crease(0, nose, Math.cos(d.corner * RAD), Math.sin(d.corner * RAD), 'corner');
  if (d.tip > 0) {
    nose -= d.tip;
    crease(0, nose, 0, 1, 'tip');
  }
  if (d.corner2 <= 1) {
    let wide = 0;
    for (const o of polys)
      for (const v of o.p)
        if (v[0] > 0.01 && nose - v[1] > -0.01)
          wide = Math.max(wide, Math.atan2(v[0], Math.max(0, nose - v[1])));
    const f = wide / 2 + (d.corner2 * wide) / 2;
    if (wide - f > 0.02) crease(0, nose, Math.cos(f), Math.sin(f), 'corner2');
  }
  // the wing fold runs from noseH at the front to tailH at the back
  const l = Math.hypot(nose, d.noseH - d.tailH),
    e = [(d.noseH - d.tailH) / l, nose / l],
    o = [nose / l, (d.tailH - d.noseH) / l];
  const uv = (v) => [(v[0] - d.tailH) * e[0] + v[1] * e[1], (v[0] - d.tailH) * o[0] + v[1] * o[1]];
  {
    const lines = [];
    for (const q of polys) {
      const [k, f] = cut(q.p, d.tailH, 0, o[0], o[1]);
      if (k && f && !q.flips.length) lines.push(edgeOn(f, d.tailH, 0, o[0], o[1]));
    }
    creases.push({ name: 'wing', lines: lines.filter(Boolean) });
  }
  let flat = polys.map((q) => ({ ...q, p: q.p.map((v) => [...uv(v), v[2], v[3]]) }));
  const vmax = Math.max(...flat.flatMap((q) => q.p.map((v) => v[1]))),
    vmin = Math.min(...flat.flatMap((q) => q.p.map((v) => v[1]))),
    span = vmax - d.winglet;
  const parts = [],
    split = (list, at) =>
      list.flatMap((q) => {
        const [a, b] = cut(q.p, 0, at, 0, 1);
        return [a && { ...q, p: a }, b && { ...q, p: b }].filter(Boolean);
      });
  flat = split(flat, 0);
  if (d.winglet) flat = split(flat, span);
  if (d.winglet) {
    const lines = [];
    for (const q of flat)
      if (!q.flips.length)
        for (let i = 0; i < q.p.length; i++) {
          const a = q.p[i],
            b = q.p[(i + 1) % q.p.length];
          if (
            Math.abs(a[1] - span) < 1e-3 &&
            Math.abs(b[1] - span) < 1e-3 &&
            q.p.some((v) => v[1] > span + 0.01)
          )
            lines.push([a[2], a[3], b[2], b[3]]);
        }
    creases.push({ name: 'winglet', lines });
  }
  for (const q of flat) {
    const m = q.p.reduce((s, v) => s + v[1], 0) / q.p.length;
    parts.push({ ...q, part: m < 0 ? 'body' : m > span ? 'tip' : 'wing' });
  }
  return { d, parts, creases, steps, looks, nose, span, vmax, vmin, len: l };
}
const edgeOn = (p, ax, ay, nx, ny) => {
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    if (
      Math.abs((a[0] - ax) * nx + (a[1] - ay) * ny) < 1e-3 &&
      Math.abs((b[0] - ax) * nx + (b[1] - ay) * ny) < 1e-3 &&
      Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.5
    )
      return [a[2], a[3], b[2], b[3]];
  }
  return null;
};

// flat (u along the nose, v out along the wing) to 3D for the right half, in mm
export function place(f, part, u, v) {
  const c = Math.cos(f.d.dihedral * RAD),
    s = Math.sin(f.d.dihedral * RAD);
  if (part === 'body') return [u, v, 0.6];
  if (part === 'wing') return [u, v * s, 0.6 + v * c];
  const w = v - f.span,
    a = (f.d.dihedral + 78) * RAD;
  return [u, f.span * s + w * Math.sin(a), 0.6 + f.span * c + w * Math.cos(a)];
}

// ---------- weight, balance and wings, worked out from the folds ----------
export function build(d) {
  const f = fold(d);
  if (f.span < 28 || f.vmin > -13) return null;
  let m = 0,
    cx = 0,
    cy = 0;
  const M = [0, 0, 0, 0],
    tri = [];
  for (const q of f.parts)
    for (let i = 1; i + 1 < q.p.length; i++) {
      const t = [q.p[0], q.p[i], q.p[i + 1]],
        a = area(t) * 1e-6 * GSM * 2,
        P = t.map((v) => place(f, q.part, v[0], v[1]).map((x) => x / 1000)); // both sides
      m += a;
      const S = [0, 1, 2].map((k) => P[0][k] + P[1][k] + P[2][k]);
      cx += (a * S[0]) / 3;
      cy += (a * S[1]) / 3;
      const sq = (k) => (a / 12) * (P[0][k] ** 2 + P[1][k] ** 2 + P[2][k] ** 2 + S[k] ** 2);
      M[0] += sq(0);
      M[1] += sq(1);
      M[2] += sq(2);
      M[3] += (a / 12) * (P[0][0] * P[0][1] + P[1][0] * P[1][1] + P[2][0] * P[2][1] + S[0] * S[1]);
      tri.push(1);
    }
  cx /= m;
  cy /= m;
  const xx = M[0] - m * cx * cx,
    yy = M[1] - m * cy * cy,
    zz = M[2];
  const chord = (v) => {
    let a = 1e9,
      b = -1e9;
    for (const q of f.parts)
      for (let i = 0; i < q.p.length; i++) {
        const p = q.p[i],
          r = q.p[(i + 1) % q.p.length];
        if ((p[1] - v) * (r[1] - v) <= 0 && Math.abs(p[1] - r[1]) > 1e-9) {
          const u = p[0] + ((r[0] - p[0]) * (v - p[1])) / (r[1] - p[1]);
          a = Math.min(a, u);
          b = Math.max(b, u);
        }
      }
    return b > a ? [a, b] : null;
  };
  const strips = [];
  let S = 0,
    addY = 0,
    addX = 0,
    addZ = 0;
  const slice = (part, v0, v1, n) => {
    for (let i = 0; i < n; i++) {
      const w = (v1 - v0) / n,
        v = v0 + (i + 0.5) * w,
        c = chord(v);
      if (!c) continue;
      const len = (c[1] - c[0]) / 1000,
        ar = (len * w) / 1000;
      strips.push({ part, v, te: c[0], le: c[1], c: len, area: ar });
    }
  };
  slice('wing', 0, f.span, 5);
  if (d.winglet) slice('tip', f.span, f.vmax, 1);
  slice('body', f.vmin, 0, 2);
  for (const s of strips)
    if (s.part === 'wing') {
      S += 2 * s.area;
      const w = s.area / s.c;
      addY += ((2 * RHO * Math.PI) / 4) * s.c * s.area * 0.75;
      addX += ((2 * RHO * Math.PI) / 4) * s.c * s.area * 0.75 * (s.v / 1000) ** 2;
      addZ += ((2 * RHO * Math.PI) / 128) * s.c ** 4 * w;
    }
  const b = (2 * f.span) / 1000,
    AR = ((b * b) / S) * (1 + (1.2 * d.winglet) / 1000 / b),
    slope = (2 * Math.PI * AR) / (2 + Math.sqrt(AR * AR + 4));
  // where the lift sits along the wing: a quarter of the way back on long wings, further back on short pointy ones (slender delta theory puts it at half of each slice)
  const w = strips.filter((s) => s.part === 'wing'),
    taper = Math.max(0, Math.min(1, 1 - w[w.length - 1].c / w[0].c)),
    low = Math.max(0, Math.min(1, (3 - AR) / 3)),
    lift = 0.25 + low * (0.25 * taper - 0.1 * (1 - taper));
  const list = [];
  for (const s of strips)
    for (const side of s.part === 'body' ? [0] : [1, -1]) {
      const at = (u) => {
          const p = place(f, s.part, u, s.v);
          return [p[0] / 1000 - cx, p[1] / 1000 - cy, (side * p[2]) / 1000];
        },
        up = { wing: d.dihedral, tip: d.dihedral + 78, body: 90 }[s.part] * RAD;
      const flap = s.part === 'wing' ? Math.min(0.5, 0.012 / s.c) : 0,
        th = Math.acos(1 - 2 * (1 - flap)),
        le = at(s.le);
      list.push({
        part: s.part,
        v: s.v / 1000,
        wet: 1, // how much more surface the air rubs on (real.js opens the body up)
        lift: s.part === 'body' ? 0.25 : lift,
        x: le[0],
        y: le[1],
        z: le[2],
        c: s.c,
        area: s.area,
        ny: Math.cos(up),
        nz: s.part === 'body' ? -1 : -side * Math.sin(up),
        side,
        slope: s.part === 'body' ? 1.7 : slope,
        dA: flap ? -(1 - (th - Math.sin(th)) / Math.PI) * d.elevator * RAD * 0.7 : 0,
        dM: flap
          ? (0.5 * Math.sin(th) * (1 - Math.cos(th)) * d.elevator * RAD * 0.7 * slope) / (2 * Math.PI)
          : 0,
      });
    }
  const far = [
    [f.len, 0, 0],
    [0, f.vmin, 0],
    [f.len * 0.6, f.vmin, 0],
  ];
  {
    let tip = f.parts
      .flatMap((q) => (q.part !== 'body' ? q.p.map((v) => [v, q.part]) : []))
      .sort((a, b) => b[0][1] - a[0][1])[0];
    if (tip) {
      const p = place(f, tip[1], tip[0][0], tip[0][1]);
      far.push(p, [p[0], p[1], -p[2]]);
    }
  }
  return {
    d,
    f,
    m,
    S,
    AR,
    slope,
    strips: list,
    cx,
    cy,
    Ix: yy + zz + addX,
    Iy: xx + zz,
    Iz: xx + yy + addZ,
    addY,
    stall: (14 + 14 * Math.min(1, Math.max(0, (2.6 - AR) / 2))) * RAD,
    kv: 2.2 * Math.min(1, Math.max(0, (2.4 - AR) / 1.4)),
    drag: 1, // real.js changes these four
    suction: 0.25,
    flex: 0,
    nose: null,
    root: [-cy, 0.0006], // where the wing meets the body
    touch: far.map((p) => [p[0] / 1000 - cx, p[1] / 1000 - cy, p[2] / 1000]),
  };
}

// ---------- a throw. No two are the same: speed, aim and the folds are all a little off, like a person's ----------
export const SPEED = 8.5,
  HAND = 1.75;
export function luck(r) {
  return {
    speed: SPEED * (1 + 0.07 * r.gauss()),
    aim: 3 * r.gauss(),
    yaw: 3 * r.gauss(),
    roll: 5 * r.gauss(),
    warp: 0.55 * r.gauss(),
    sag: 0.5 * r.gauss(),
  };
}
// wind(t) gives the moving air in world directions, in m/s. Only real.js uses it.
export function fly(p, k, { dt = 0.001, every = 0, max = 14, wind = null } = {}) {
  const el = (p.d.aim + k.aim) * RAD,
    az = k.yaw * RAD,
    ro = k.roll * RAD;
  let X = 0,
    Y = HAND,
    Z = 0,
    t = 0,
    high = Y;
  let q = mul(mul(axis(0, 1, 0, -az), axis(0, 0, 1, el)), axis(1, 0, 0, ro));
  let V = turn(q, k.speed, 0, 0),
    wx = 0,
    wy = 0,
    wz = 0;
  const path = [],
    n = p.strips.length,
    m = p.m,
    my = m + p.addY;
  let step = 0,
    bendR = 0,
    bendL = 0,
    strips = p.strips;
  for (; t < max; t += dt, step++) {
    if (every && step % every === 0) path.push(X, Y, Z, q[0], q[1], q[2], q[3]);
    const air = wind ? wind(t) : null,
      v = air ? back(q, V[0] - air[0], V[1] - air[1], V[2] - air[2]) : back(q, V[0], V[1], V[2]);
    let liftR = 0,
      liftL = 0;
    if (p.flex && step % 5 === 0) strips = p.strips.map((s) => bent(p, s, s.side > 0 ? bendR : bendL));
    let Fx = 0,
      Fy = 0,
      Fz = 0,
      Tx = 0,
      Ty = 0,
      Tz = 0;
    for (let i = 0; i < n; i++) {
      const s = strips[i],
        rx = s.x - 0.75 * s.c,
        ax = v[0] + wy * s.z - wz * s.y,
        ay = v[1] + wz * rx - wx * s.z,
        az = v[2] + wx * s.y - wy * rx;
      const vn = -(ay * s.ny + az * s.nz),
        sp2 = ax * ax + vn * vn;
      if (sp2 < 1e-6) continue;
      const sp = Math.sqrt(sp2);
      const al = Math.atan2(vn, ax) + s.dA + (s.side * k.warp + (s.side ? k.sag : 0)) * RAD,
        sa = Math.sin(al),
        ca = Math.cos(al),
        aa = Math.abs(al);
      const on = 1 / (1 + Math.exp((aa - p.stall) / 0.05)),
        cn = on * (s.slope * sa * ca + p.kv * sa * Math.abs(sa)) + (1 - on) * 1.3 * sa;
      const qA = 0.5 * RHO * sp2 * s.area,
        re = Math.max(2000, (sp * s.c) / NU),
        cf = 2 * (1.328 / Math.sqrt(re)) * 1.25 + 0.006;
      const ct =
        p.suction *
          on *
          Math.max(0, s.slope - (s.slope * s.slope) / (Math.PI * Math.max(0.4, p.AR))) *
          sa *
          sa -
        (cf * s.wet * p.drag * ax) / sp;
      const cp = on * s.lift + (1 - on) * (0.5 - (0.75 * ca) / (4 + Math.PI * Math.abs(sa))),
        N = cn * qA,
        T = ct * qA,
        x = s.x - cp * s.c,
        fy = N * s.ny,
        fz = N * s.nz;
      if (s.side > 0) liftR += N * s.v;
      else if (s.side < 0) liftL += N * s.v;
      Fx += T;
      Fy += fy;
      Fz += fz;
      Tx += s.y * fz - s.z * fy;
      Ty += s.z * T - x * fz;
      Tz += x * fy - s.y * T + s.dM * qA * s.c * on;
    }
    if (p.nose) {
      const n = p.nose,
        qn = 0.5 * RHO * v[0] * v[0],
        up = qn * n.up,
        out = qn * n.out;
      Fx -= qn * n.drag;
      Fy += up;
      Fz += out;
      Ty -= n.x * out;
      Tz += n.x * up;
    }
    if (p.flex) {
      // each wing bends up until the folds and the paper push back as hard as the air does. The wing's own weight helps hold it down
      const hold = (p.wingArm * Fy) / m,
        ease = dt / 0.01;
      bendR += (Math.max(-0.6, Math.min(0.6, p.flex * (liftR - hold))) - bendR) * ease;
      bendL += (Math.max(-0.6, Math.min(0.6, p.flex * (liftL - hold))) - bendL) * ease;
    }
    const sp = Math.hypot(v[0], v[1], v[2]),
      body = 0.5 * RHO * 8e-5 * p.drag * sp;
    Fx -= body * v[0];
    Fy -= body * v[1];
    Fz -= body * v[2];
    const g = back(q, 0, -G, 0),
      A = turn(q, Fx / m + g[0], (Fy + m * g[1]) / my, Fz / m + g[2]);
    V[0] += A[0] * dt;
    V[1] += A[1] * dt;
    V[2] += A[2] * dt;
    const nx = wx + (dt * (Tx - (p.Iz - p.Iy) * wy * wz)) / p.Ix,
      ny = wy + (dt * (Ty - (p.Ix - p.Iz) * wz * wx)) / p.Iy,
      nz = wz + (dt * (Tz - (p.Iy - p.Ix) * wx * wy)) / p.Iz;
    wx = nx;
    wy = ny;
    wz = nz;
    X += V[0] * dt;
    Y += V[1] * dt;
    Z += V[2] * dt;
    if (Y > high) high = Y;
    const h = dt / 2,
      a = q[0],
      b = q[1],
      c = q[2],
      w = q[3];
    q = [
      a + h * (w * wx + b * wz - c * wy),
      b + h * (w * wy + c * wx - a * wz),
      c + h * (w * wz + a * wy - b * wx),
      w - h * (a * wx + b * wy + c * wz),
    ];
    const l = 1 / Math.hypot(q[0], q[1], q[2], q[3]);
    q[0] *= l;
    q[1] *= l;
    q[2] *= l;
    q[3] *= l;
    if (Y < 0.25 && step % 4 === 0) {
      let low = 1;
      for (const o of p.touch) low = Math.min(low, Y + turn(q, o[0], o[1], o[2])[1]);
      if (low <= 0) break;
    }
    if (!(sp < 60)) return null;
  }
  return { dist: X, side: Z, time: t, high, path, end: { X, Y, Z, q, V } };
}
// swing a wing strip up by an angle around the fold where the wing meets the body
export function bent(p, s, a) {
  if (!s.side || !a) return s;
  const c = Math.cos(a),
    n = Math.sin(a) * s.side,
    y = s.y - p.root[0],
    z = s.z - s.side * p.root[1];
  return {
    ...s,
    y: p.root[0] + y * c + z * n,
    z: s.side * p.root[1] + z * c - y * n,
    ny: s.ny * c + s.nz * n,
    nz: s.nz * c - s.ny * n,
  };
}
const axis = (x, y, z, a) => {
  const s = Math.sin(a / 2);
  return [x * s, y * s, z * s, Math.cos(a / 2)];
};
const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export function turn(q, x, y, z) {
  const a = q[0],
    b = q[1],
    c = q[2],
    w = q[3],
    tx = 2 * (b * z - c * y),
    ty = 2 * (c * x - a * z),
    tz = 2 * (a * y - b * x);
  return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx];
}
const back = (q, x, y, z) => turn([-q[0], -q[1], -q[2], q[3]], x, y, z);

// ---------- crash a crowd, keep the best, change them a little, repeat ----------
export function evolve({ seed = 1, rounds = 20, each = 500, onRound } = {}) {
  const r = rng(seed),
    all = [];
  let pop = [];
  const fresh = () => GENES.map(() => +r().toFixed(4)),
    draw = () => {
      for (;;) {
        const g = parents.length && r() > 0.06 ? child() : fresh(),
          p = build(decode(g));
        if (p) return { g, p };
      }
    };
  let parents = [],
    size = 0.2;
  const pick = () => parents[Math.floor(parents.length * r() ** 1.5)].g;
  const child = () => {
    const a = pick(),
      b = pick(),
      t = r();
    return a.map((v, i) => {
      let x = v + (b[i] - v) * t + (r() < 0.5 ? size * r.gauss() : 0);
      if (x < 0) x = -x;
      if (x > 1) x = 2 - x;
      return +Math.min(1, Math.max(0, x)).toFixed(4);
    });
  };
  for (let round = 0; round < rounds; round++) {
    size = 0.2 * Math.pow(0.86, round);
    pop = [];
    for (let i = 0; i < each; i++) {
      const { g, p } = draw(),
        k = Object.fromEntries(Object.entries(luck(r)).map(([a, b]) => [a, +b.toFixed(3)])),
        f = fly(p, k);
      pop.push({
        id: all.length + pop.length + 1,
        round,
        g,
        k,
        dist: f ? f.dist : 0,
        side: f ? f.side : 0,
        time: f ? f.time : 0,
      });
    }
    all.push(...pop);
    parents = [...pop, ...parents.map((x) => ({ ...x, dist: x.dist * 0.97 }))]
      .filter((x) => Math.abs(x.side) < Math.max(2.5, x.dist * 0.35))
      .sort((a, b) => b.dist - a.dist)
      .slice(0, Math.round(each * 0.14));
    onRound?.(round, pop);
  }
  return all;
}
export function trial(d, seed = 99, n = 300) {
  const p = build(d),
    r = rng(seed),
    out = [];
  for (let i = 0; i < n; i++) {
    const f = fly(p, luck(r));
    out.push(f ? f.dist : 0);
  }
  out.sort((a, b) => a - b);
  return {
    mean: out.reduce((a, b) => a + b, 0) / n,
    low: out[(n * 0.1) | 0],
    mid: out[n >> 1],
    high: out[(n * 0.9) | 0],
  };
}
