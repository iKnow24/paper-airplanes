// The official run: 20 rounds of 500 planes = 10,000 crashes. The seed is the date it was made. Prints run-data.js (see README).
import { evolve, decode, trial, build, DART, fly, GENES } from './sim.js';
const say = globalThis.process ? console.log : print; // Node has console.log, the jsc that comes with macOS has print
const all = evolve({ seed: 20261225, rounds: 20, each: 500 }),
  rounds = [];
for (let i = 0; i < 20; i++) {
  const d = all
    .filter((x) => x.round === i)
    .map((x) => x.dist)
    .sort((a, b) => a - b);
  rounds.push({ mid: +d[250].toFixed(2), best: +d[499].toFixed(2) });
}
// one lucky throw doesn't make a good plane, so the 60 longest flights each get 300 more throws and the best average wins
const top = [...all]
    .sort((a, b) => b.dist - a.dist)
    .slice(0, 60)
    .map((x) => ({ id: x.id, dist: x.dist, d: decode(x.g), t: trial(decode(x.g), 4242, 300) }))
    .sort((a, b) => b.t.mean - a.t.mean),
  win = top[0];
// rounded so a person can fold it from a printed sheet
const step = {
    tuck: 1,
    corner: 0.5,
    tip: 1,
    corner2: 0.01,
    noseH: 1,
    tailH: 1,
    dihedral: 1,
    elevator: 1,
    winglet: 1,
    aim: 1,
  },
  easy = Object.fromEntries(
    Object.entries(win.d).map(([k, v]) => [k, +(Math.round(v / step[k]) * step[k]).toFixed(2)]),
  );
let dart = null;
for (const w of [0, 6, 12, 18])
  for (let e = 0; e <= 6; e += 1.5)
    for (let a = -6; a <= 36; a += 6) {
      const d = { ...DART, dihedral: w, elevator: e, aim: a },
        t = trial(d, 7, 80); // the classic dart gets its best setup too
      if (!dart || t.mean > dart.t.mean) dart = { d, t };
    }
dart.t = trial(dart.d, 4242, 300);
say(
  'export default ' +
    JSON.stringify({
      rounds,
      win: { ...win, easy, easyTrial: trial(easy, 4242, 300) },
      dart,
      planes: all.map((x) => [
        x.g,
        [x.k.speed, x.k.aim, x.k.yaw, x.k.roll, x.k.warp, x.k.sag],
        +x.dist.toFixed(3),
      ]),
    }),
);
