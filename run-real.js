// Throws the winner and the classic dart in real life (see real.js). Prints real-data.js, which the README quotes.
// Takes about 2 minutes. To split it up, add part names after --, such as: jsc -m run-real.js -- effects
import run from './run-data.js';
import { build, decode, fly, luck, rng } from './sim.js';
import { RANGE, guessAir, throws } from './real.js';
const say = globalThis.process ? console.log : print, // Node has console.log, the jsc that comes with macOS has print
  asked = globalThis.process ? process.argv.slice(2) : [...(globalThis.arguments ?? [])],
  part = (name) => !asked.length || asked.includes(name),
  out = {};
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length,
  feet = (m) => +(m * 3.28084).toFixed(1),
  win = run.win.easy,
  dart = run.dart.d,
  ALL = { drag: 1, nose: 1, flex: 1, spring: 1 };

// 1. each effect alone, then all of them. Throw i has the same luck for both planes
const KINDS = {
    calm: {},
    drag: { drag: 1 },
    nose: { nose: 1 },
    flex: { flex: 1 },
    spring: { spring: 1 },
    indoors: { wind: 'indoors' },
    outdoors: { wind: 'outdoors' },
    allIndoors: { ...ALL, wind: 'indoors' },
    allOutdoors: { ...ALL, wind: 'outdoors' },
  },
  versus = (use, n) => {
    const a = throws(win, use, { seed: 1, n }),
      b = throws(dart, use, { seed: 1, n });
    return {
      win: feet(mean(a)),
      dart: feet(mean(b)),
      winsPercent: Math.round((100 * a.filter((x, i) => x > b[i]).length) / n),
    };
  };
if (part('effects'))
  out.effects = Object.fromEntries(Object.entries(KINDS).map(([name, use]) => [name, versus(use, 2000)]));

// 2. everything on, indoors, with one guess at a time pushed to the end of its range. This shows what the answer depends on
const PUSH = {
  floppyPaper: { sheet: [1.35e-4, 1.35e-4], crease: [0.04, 0.04] },
  stiffPaper: { sheet: [5.4e-4, 5.4e-4], crease: [0.01, 0.01] },
  softNose: { nose: 18.3 }, // the winner's thick nose now bends as far as the dart's thin one
  lowDrag: { drag: [0.9, 0.9] },
  highDrag: { drag: [1.9, 1.9] },
  bodyOpensLittle: { open: [5, 5] },
  bodyOpensWide: { open: [20, 20] },
};
if (part('push')) {
  out.push = {};
  for (const [name, change] of Object.entries(PUSH)) {
    const before = { ...RANGE };
    Object.assign(RANGE, change);
    out.push[name] = versus(KINDS.allIndoors, 1000);
    Object.assign(RANGE, before);
  }
}

// 3. nobody knows the true drag, so guess it 200 times. For each guess, does the winner still have the better average?
const r = rng(2),
  guesses = { calm: 0, allIndoors: 0, of: 200 };
for (let i = 0; part('guesses') && i < guesses.of; i++) {
  const guess = guessAir(r);
  for (const name of ['calm', 'allIndoors']) {
    const use = { ...KINDS[name], drag: 1 },
      o = { seed: 100 + i, n: 40, guess };
    if (mean(throws(win, use, o)) > mean(throws(dart, use, o))) guesses[name]++;
  }
}

if (part('guesses')) out.guesses = guesses;

// 4. does the order of the planes survive? 200 planes picked at random from the 10,000, ranked in calm air and in real life
const rank = (a) => {
    const o = a.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]),
      out = [];
    o.forEach((p, i) => (out[p[1]] = i));
    return out;
  },
  match = (a, b) => {
    // Spearman: 1 is the same order, 0 is no link at all
    const x = rank(a),
      y = rank(b),
      n = a.length;
    return +(1 - (6 * x.reduce((s, v, i) => s + (v - y[i]) ** 2, 0)) / (n * (n * n - 1))).toFixed(2);
  },
  both = (list) => {
    const calm = list.map((d) => mean(throws(d, {}, { seed: 3, n: 60 }))),
      real = list.map((d) => mean(throws(d, KINDS.allIndoors, { seed: 3, n: 60 })));
    return { calm, real };
  };
if (part('ranking')) {
  const some = [],
    q = rng(4);
  while (some.length < 200) some.push(decode(run.planes[Math.floor(q() * run.planes.length)][0]));
  const s = both(some);
  out.ranking = match(s.calm, s.real);
}
if (part('finalists')) {
  const best = run.planes
    .map((p, i) => ({ id: i + 1, d: decode(p[0]), dist: p[2] }))
    .sort((a, b) => b.dist - a.dist)
    .slice(0, 60),
  f = both(best.map((x) => x.d)),
  order = best.map((x, i) => [x.id, feet(f.real[i])]).sort((a, b) => b[1] - a[1]);
  out.finalists = {
    ranking: match(f.calm, f.real),
    place: order.findIndex((x) => x[0] === run.win.id) + 1,
    order,
  };
}
say('export default ' + JSON.stringify(out));
