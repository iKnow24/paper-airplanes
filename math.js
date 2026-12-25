// Prints the worked numbers in the README's math section, straight from the simulator
import run from './run-data.js';
import { G, HAND, NU, RHO, SPEED, build, fly } from './sim.js';
const say = globalThis.process ? console.log : print; // Node has console.log, the jsc that comes with macOS has print
const DEG = 180 / Math.PI;
for (const [name, d, t] of [
  ['winner', run.win.easy, run.win.easyTrial],
  ['classic dart', run.dart.d, run.dart.t],
]) {
  const p = build(d),
    f = fly(p, { speed: SPEED, aim: 0, yaw: 0, roll: 0, warp: 0, sag: 0 }, { every: 10 }),
    wings = p.strips.filter((s) => s.part === 'wing' && s.side > 0),
    chord = wings.reduce((s, x) => s + x.c, 0) / wings.length,
    Re = (SPEED * chord) / NU,
    Cf = 2 * (1.328 / Math.sqrt(Re)) * 1.25 + 0.006,
    q = 0.5 * RHO * SPEED ** 2,
    push = q * p.S,
    lift = (deg) => {
      const s = Math.sin(deg / DEG),
        on = 1 / (1 + Math.exp((deg / DEG - p.stall) / 0.05));
      return on * (p.slope * s * Math.cos(deg / DEG) + p.kv * s * s) + (1 - on) * 1.3 * s;
    },
    E = HAND + SPEED ** 2 / (2 * G),
    // speed and slope over the last half second before landing
    n = f.path.length / 7 - 2,
    at = (i) => [f.path[7 * i], f.path[7 * i + 1]],
    [x0, y0] = at(n - 50),
    [x1, y1] = at(n);
  say(name);
  for (const [k, v] of Object.entries({
    'mass g': p.m * 1e3,
    'wing area cm2': p.S * 1e4,
    'wingspan cm': 0.2 * p.f.span,
    'winglet mm': d.winglet,
    'aspect ratio': p.AR,
    'lift slope per radian': p.slope,
    'stall angle deg': p.stall * DEG,
    'vortex lift': p.kv,
    'average chord cm': chord * 100,
    'nose to balance point cm': p.f.len / 10 - p.cx * 100,
    'Reynolds number': Re,
    'friction coefficient': Cf,
    'air pressure Pa': q,
    'pressure x wing N': push,
    'weight N': p.m * G,
    'lift coefficient needed': (p.m * G) / push,
    'lift coefficient at 5 deg': lift(5),
    'friction drag N': Cf * push,
    'energy height m': E,
    'average distance m': t.mean,
    'meters forward per meter of energy height': t.mean / E,
    'perfect throw m': f.dist,
    'last half second: speed m/s': Math.hypot(x1 - x0, y1 - y0) / 0.5,
    'last half second: meters forward per meter down': (x1 - x0) / (y0 - y1),
  })) say("  " + k + ": " + +v.toPrecision(4));
}
