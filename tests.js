import { fold, build, fly, decode, rng, luck, DART, GENES, trial, SPEED } from './sim.js';
import { throws, copy, measure } from './real.js';
const say = globalThis.process ? console.log : print; // Node has console.log, the jsc that comes with macOS has print
let ok = 0,
  bad = 0;
const check = (n, t, note = '') => {
    t ? ok++ : bad++;
    if (!t) say('FAIL ' + n, note);
  },
  r = rng(5),
  calm = { speed: SPEED, aim: 0, yaw: 0, roll: 0, warp: 0, sag: 0 };
const area = (p) => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
};
let paper = 0,
  mid = 0,
  flatArea = 0,
  n = 0,
  gain = 0,
  slopeBad = 0;
for (let i = 0; i < 400; i++) {
  const d = decode(GENES.map(() => r())),
    f = fold(d);
  n++;
  paper = Math.max(paper, Math.abs(f.parts.reduce((s, q) => s + area(q.p), 0) - 107.95 * 279.4));
  flatArea = Math.max(
    flatArea,
    Math.abs(f.parts.reduce((s, q) => s + area(q.p.map((v) => [v[2], v[3]])), 0) - 107.95 * 279.4),
  );
  // nothing may cross the middle line of the sheet, since the other half is there
  const l = f.len,
    e = [(d.noseH - d.tailH) / l, f.nose / l],
    o = [f.nose / l, (d.tailH - d.noseH) / l];
  for (const q of f.parts) for (const v of q.p) mid = Math.min(mid, d.tailH + v[0] * e[0] + v[1] * o[0]);
  const p = build(d);
  if (!p) continue;
  const k = luck(r),
    t = fly(p, k, { every: 10 });
  if (!t) {
    gain = 99;
    continue;
  }
  let best = 0;
  // a glider can never have more energy than the throw gave it
  for (let j = 7; j < t.path.length; j += 7) {
    const v =
      Math.hypot(t.path[j] - t.path[j - 7], t.path[j + 1] - t.path[j - 6], t.path[j + 2] - t.path[j - 5]) /
      0.01;
    best = Math.max(best, (v * v) / 2 + 9.81 * t.path[j + 1]);
  }
  gain = Math.max(gain, best / (k.speed ** 2 / 2 + 9.81 * 1.75));
}
check('no paper is lost when folding', paper < 0.5, paper);
check('flat pieces add back up to the sheet', flatArea < 0.5, flatArea);
check('no fold crosses the middle', mid > -0.05, mid);
check('no plane gains energy', gain < 1.005, gain);
const p = build(DART);
check('a sheet weighs 4.52 g', Math.abs(p.m * 1000 - 4.524) < 0.01, p.m);
check('dart weight sits ahead of its lift', p.cx > 0);
const a = fly(p, { ...calm, warp: 0.5, yaw: 2, roll: 4 }),
  b = fly(p, { ...calm, warp: -0.5, yaw: -2, roll: -4 });
check('left and right mirror', Math.abs(a.side + b.side) < 1e-6 && Math.abs(a.dist - b.dist) < 1e-6);
const c = fly(p, calm);
check('a perfect throw goes straight', Math.abs(c.side) < 1e-9);
const h = fly(p, calm, { dt: 0.00025 });
check('smaller time steps agree', Math.abs(h.dist - c.dist) < 0.15, h.dist + ' ' + c.dist);
check('a dart goes a believable distance', c.dist > 5 && c.dist < 15, c.dist);
check('a throw at the floor lands short', fly(p, { ...calm, aim: -50 }).dist < 2.5);
{
  let s = 0;
  for (let i = 0; i < 40; i++) {
    const x = trial(DART, i, 60).mean;
    s += x;
  }
  check('averages are steady', Math.abs(trial(DART, 1, 300).mean - s / 40) < 0.3);
}
// ---------- real life (real.js) ----------
const ALL = { drag: 1, nose: 1, flex: 1, spring: 1 };
{
  const same = throws(DART, {}, { seed: 3, n: 20 }).every((x, i) => x === fly(p, luck(rng(3 * 7919 + i))).dist);
  check('with every effect off, nothing changes', same);
  check('air that stands still changes nothing', fly(p, calm, { wind: () => [0, 0, 0] }).dist === c.dist);
  const tail = fly(p, calm, { wind: () => [1.5, 0, 0] }).dist,
    head = fly(p, calm, { wind: () => [-1.5, 0, 0] }).dist;
  check('a tailwind helps and a headwind hurts', tail > c.dist && head < c.dist, [tail, c.dist, head]);
  const stiff = { ...p, flex: 1e-9, wingArm: 1e-5 };
  check('very stiff paper flies like the original', Math.abs(fly(stiff, calm).dist - c.dist) < 1e-3);
  const bentNose = (s) => fly({ ...p, nose: { x: 0.15, up: 0, out: s * 1e-5, drag: 0 } }, calm);
  check('noses bent left and right mirror', Math.abs(bentNose(1).side + bentNose(-1).side) < 1e-6);
  let most = 0,
    apart = 0;
  for (let i = 0; i < 60; i++) {
    const z = copy(p, measure(p), rng(i), ALL),
      k = luck(rng(900 + i)),
      f = fly(z, k, { every: 10 }),
      g = fly(z, k, { dt: 0.0005 });
    apart += Math.abs(f.dist - g.dist) / 60;
    for (let j = 7; j < f.path.length; j += 7) {
      const v = Math.hypot(...[0, 1, 2].map((n) => f.path[j + n] - f.path[j + n - 7])) / 0.01;
      most = Math.max(most, (v * v) / 2 + 9.81 * f.path[j + 1]);
    }
    gain = Math.max(gain, most / (k.speed ** 2 / 2 + 9.81 * 1.75));
    most = 0;
  }
  check('no beat-up plane gains energy', gain < 1.005, gain);
  check('smaller time steps agree for beat-up planes', apart < 0.2, apart);
}
say(ok + ' passed, ' + bad + ' failed');
