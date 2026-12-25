// The messy parts of real life that the 10,000 flights leave out: wind, bent noses, folds that spring open,
// paper that bends in the air, and not knowing the drag. Everything is drawn at random inside a range, because no two planes are alike.
import { build, bent, fly, luck, rng } from './sim.js';

const RAD = Math.PI / 180,
  GSM = 0.075;

export const RANGE = {
  // [low, high]. Where each one comes from is in the README
  drag: [0.9, 1.9], // times the textbook friction. The top end is a wind tunnel test of a paper glider
  slope: [0.9, 1.1], // times the textbook lift
  stall: [-3, 3], // degrees earlier or later
  suction: [0, 0.5], // how much of the leading edge's forward pull a sharp paper edge keeps
  open: [5, 20], // each half of the body swings out this far (degrees). Plastic film creases relax to 30 to 40 in total
  tips: [0, 25], // the wing tips lean back out (degrees)
  eye: [-6, 6], // you set the V by eye after the body opens, so each wing is a little off (degrees)
  keep: [0.5, 1], // how much of the bent-up back edge stays bent
  gap: [0.1, 0.3], // air between folded layers (mm)
  sheet: [1.35e-4, 5.4e-4], // how stiff one sheet is, N m. 3 GPa and 0.1 mm give 2.7e-4, then half and double
  crease: [0.01, 0.04], // how far a sheet bends as much as its crease does (m). About 200 times the thickness
  nose: 10, // a typical bend in the dart's nose after a crash (degrees). A nose with twice the layers bends half as far
  indoors: [0, 0.4], // m/s
  outdoors: [1.1, 2.3], // m/s at throwing height, in a light breeze
};

const draw = (r, [a, b]) => a + (b - a) * r();
const DART_NOSE = 4; // layers in the front 10 mm of the classic dart's body, on each side

// How many layers of paper lie over a point of the folded half sheet
const layers = (f, u, v) =>
  f.parts.filter((q) => {
    let inside = false;
    for (let i = 0, j = q.p.length - 1; i < q.p.length; j = i++) {
      const [ax, ay] = q.p[i],
        [bx, by] = q.p[j];
      if (ay > v !== by > v && u < ((bx - ax) * (v - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  }).length;

// Measured once per design: the size of the nose, the wing's weight times its arm, and the paper stacked in the wing
export function measure(p) {
  const f = p.f,
    FRONT = 10; // mm of nose that can crumple
  let noseTop = 0,
    noseSide = 0,
    noseStack = 0,
    fold = 0,
    wing = 0,
    thick = 0,
    arm = 0;
  const step = 1;
  for (let u = 0.5; u < f.len; u += step) {
    // every layer has its own crease and its own stiffness, so thick spots count more (layers times length, m)
    fold += (layers(f, u, 0.5) * step) / 1000;
    wing += (layers(f, u, f.span * 0.25) * step) / 1000;
    for (let v = 0.5; v < f.vmax; v += step) {
      const k = layers(f, u, v);
      if (!k) continue;
      arm += (k * GSM * v * step * step) / 1e9;
      if (u > f.len - FRONT) noseTop += (2 * step * step) / 1e6;
    }
    if (u > f.len - FRONT)
      for (let v = f.vmin + 0.5; v < 0; v += step) {
        const k = layers(f, u, v);
        if (k) noseSide += (step * step) / 1e6;
        noseStack += (k * step * step) / 1e6;
      }
  }
  for (let v = 0.5; v < f.span; v += step) {
    let k = 0;
    for (let u = 0.5; u < f.len; u += 4) k = Math.max(k, layers(f, u, v));
    thick += (2 * k * step) / 1000; // layers at the thickest spot, added up across both wings (m)
  }
  return { noseTop, noseSide, noseLayers: noseStack / noseSide, fold, wing, thick, arm };
}

// One real copy of a design. `use` says which effects are on
export function copy(base, size, r, use, guess) {
  const p = { ...base, strips: base.strips.map((s) => ({ ...s })) };
  if (use.drag) {
    const g = guess ?? guessAir(r);
    p.drag = g.drag;
    p.suction = g.suction;
    p.stall = base.stall + g.stall * RAD;
    for (const s of p.strips) {
      s.slope *= g.slope;
      s.dM *= g.slope;
    }
  }
  if (use.spring) {
    const open = draw(r, RANGE.open) * RAD,
      tips = draw(r, RANGE.tips) * RAD,
      keep = draw(r, RANGE.keep),
      eye = [draw(r, RANGE.eye) * RAD, draw(r, RANGE.eye) * RAD],
      height = -base.f.vmin / 1000,
      dihedral = base.d.dihedral * RAD,
      up = dihedral + 78 * RAD - tips,
      span = base.f.span / 1000;
    p.root = [base.root[0], base.root[1] + height * Math.sin(open)];
    p.strips = p.strips.map((s) => {
      s.dA *= keep;
      s.dM *= keep;
      if (s.part === 'body') return { ...s, wet: 2 }; // the inside of the body feels the air too
      if (s.part === 'tip') {
        const w = s.v - span;
        s.y = base.root[0] + span * Math.sin(dihedral) + w * Math.sin(up);
        s.z = s.side * (base.root[1] + span * Math.cos(dihedral) + w * Math.cos(up));
        s.ny = Math.cos(up);
        s.nz = -s.side * Math.sin(up);
      }
      s.z += s.side * height * Math.sin(open); // the body opens, so the wings move apart
      return bent(p, s, eye[s.side > 0 ? 0 : 1]);
    });
    // puffed-up layers make a blunt front edge
    const puff = size.thick * (0.1 + draw(r, RANGE.gap)) * 1e-3 * 0.3;
    p.nose = { x: p.f.len / 1000 - p.cx, up: 0, out: 0, drag: puff };
  }
  if (use.nose) {
    const most = (RANGE.nose * DART_NOSE) / size.noseLayers,
      tilt = () => Math.max(-30, Math.min(30, most * r.gauss())) * RAD,
      a = tilt(),
      b = tilt();
    p.nose = {
      x: p.f.len / 1000 - p.cx - 0.005,
      up: size.noseTop * 1.5 * Math.sin(a),
      out: size.noseSide * 1.5 * Math.sin(b),
      drag: (p.nose?.drag ?? 0) + 1.3 * (size.noseTop * Math.sin(a) ** 2 + size.noseSide * Math.sin(b) ** 2),
    };
  }
  if (use.flex) {
    const B = draw(r, RANGE.sheet),
      crease = (B / draw(r, RANGE.crease)) * size.fold, // N m for each radian the fold opens
      wing = (B * size.wing) / (base.f.span / 4000); // the wing itself. Beam theory: spread-out lift tilts it by moment x length / (4 x stiffness) on average
    p.flex = 1 / crease + 1 / wing;
    p.wingArm = size.arm;
  }
  return p;
}
export const guessAir = (r) => ({
  drag: draw(r, RANGE.drag),
  slope: draw(r, RANGE.slope),
  stall: draw(r, RANGE.stall),
  suction: draw(r, RANGE.suction),
});

// A steady wind from a random direction, plus gusts that fade in and out as the plane flies through them
export function breeze(r, kind) {
  const speed = draw(r, RANGE[kind]),
    from = 2 * Math.PI * r(),
    rough = kind === 'indoors' ? 0.4 : 0.25, // gusts compared to the steady wind
    last = kind === 'indoors' ? 0.05 : 0.35, // seconds a gust lasts for the plane
    tick = 0.01,
    fade = Math.exp(-tick / last),
    kick = rough * speed * Math.sqrt(1 - fade * fade);
  const gust = [0, 0, 0].map(() => rough * speed * r.gauss());
  let next = tick;
  return (t) => {
    while (t >= next) {
      for (let i = 0; i < 3; i++) gust[i] = gust[i] * fade + kick * r.gauss();
      next += tick;
    }
    return [speed * Math.cos(from) + gust[0], 0.5 * gust[1], speed * Math.sin(from) + gust[2]];
  };
}

// Throw one design n times in one kind of real life. Returns every distance in meters, in throwing order
export function throws(d, use, { seed = 1, n = 300, guess } = {}) {
  const base = build(d),
    size = measure(base),
    out = [];
  for (let i = 0; i < n; i++) {
    const r = rng(seed * 7919 + i), // the same luck for throw i of every design, so planes can be compared throw by throw
      p = copy(base, size, r, use, guess),
      f = fly(p, luck(r), { wind: use.wind ? breeze(r, use.wind) : null });
    out.push(f ? f.dist : 0);
  }
  return out;
}
