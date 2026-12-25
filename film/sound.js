// Every tap you hear is one real crash from the run, placed where it landed. Prints a 48 kHz stereo WAV as base64.
import run from '../run-data.js';
import { film, pose } from './scene.js';
import { L, CUT, SLOW, beats } from './timeline.js';
import { rng } from '../sim.js';
const say = globalThis.process ? console.log : print; // Node has console.log, the jsc that comes with macOS has print
const SR = 48000,
  F = film(run, { wide: 5, hero: run.win.id }),
  win = F.planes[run.win.id - 1],
  B = beats(win.time),
  N = Math.ceil(B.END * SR),
  dry = [new Float32Array(N), new Float32Array(N)],
  wet = new Float32Array(N),
  r = rng(3),
  TAU = 2 * Math.PI;
function burst(t, len, f0, q, gain, pan, send = 0.35, rise = 0.0006) {
  let i0 = Math.round(t * SR),
    n = Math.round(len * 5 * SR),
    a = 0,
    b = 0;
  const w = (TAU * f0) / SR,
    k = Math.exp(-w / q),
    c1 = 2 * k * Math.cos(w),
    c2 = -k * k,
    g = gain * (1 - k) * 2.2,
    l = Math.cos(((pan + 1) * Math.PI) / 4),
    R = Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < n; i++) {
    const y = c1 * a + c2 * b + (r() * 2 - 1);
    b = a;
    a = y;
    const j = i0 + i;
    if (j < 0) continue;
    if (j >= N) break;
    const v = y * g * Math.exp(-i / SR / len) * Math.min(1, i / SR / rise);
    dry[0][j] += v * l;
    dry[1][j] += v * R;
    wet[j] += v * send;
  }
}
function hum(t, len, f, gain, { a = 0.02, d = len, bend = 0, send = 0.3, pan = 0 } = {}) {
  let ph = 0;
  const l = Math.cos(((pan + 1) * Math.PI) / 4),
    R = Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0, j = Math.round(t * SR); i < len * SR && j < N; i++, j++) {
    const x = i / SR;
    ph += (TAU * f * (1 + bend * Math.exp(-x * 28))) / SR;
    if (j < 0) continue;
    const v =
      Math.sin(ph) * gain * Math.min(1, x / a) * Math.exp((-x / d) * 3) * Math.min(1, (len - x) / 0.03);
    dry[0][j] += v * l;
    dry[1][j] += v * R;
    wet[j] += v * send;
  }
}
// crashes
F.planes.forEach((p) => {
  const t = L[p.round] + p.wait + p.time;
  if (t < 0 || t > CUT[2] - 0.02) return;
  const cam = t < CUT[1] ? [8.4, 0.4, 0.7] : [15.3, 6.5, 3],
    d = Math.hypot(p.end.X - cam[0], cam[1], p.end.Z - cam[2]),
    g = 0.3 / (1 + d * d * 0.1);
  burst(
    t,
    0.004 + 0.012 * r(),
    500 + 2600 * r() ** 1.5,
    2.2,
    g * (0.5 + r()),
    Math.max(-0.9, Math.min(0.9, -(p.end.Z - cam[2]) / 5)),
  );
});
// each throw: a push of air and a low thump
L.forEach((t, i) => {
  const k = i / 19;
  if (t > -0.1) {
    hum(t, 0.5, 52, 0.34 + 0.12 * k, { a: 0.003, d: 0.42, bend: 1.3, send: 0.12 });
    for (let j = 0; j < 5; j++)
      burst(t + 0.02 * j, 0.09, 380 + 240 * j, 1.1, 0.035 + 0.02 * k, (j - 2) * 0.3, 0.5, 0.05);
  }
});
// a low chord that builds until the winner, then stops
for (const [f, g, pan] of [
  [55, 0.1, 0],
  [82.4, 0.07, -0.4],
  [110, 0.05, 0.4],
  [164.8, 0.03, -0.6],
  [220, 0.022, 0.6],
]) {
  let ph = r() * 6;
  for (let j = 0; j < CUT[2] * SR; j++) {
    const x = j / SR / CUT[2];
    ph += (TAU * f) / SR;
    const v =
      (Math.sin(ph) + 0.35 * Math.sin(2.003 * ph) * x + 0.2 * Math.sin(3.01 * ph) * x * x) *
      g *
      (0.12 + 0.88 * x ** 1.7) *
      Math.min(1, (CUT[2] * SR - j) / 900);
    dry[0][j] += v * (1 - pan) * 0.5;
    dry[1][j] += v * (1 + pan) * 0.5;
    wet[j] += v * 0.2;
  }
}
// the winner: quiet air that follows its real speed
{
  let a = 0,
    b = 0;
  for (let j = Math.round(B.THROW * SR); j < B.DOWN * SR; j++) {
    const u = (j / SR - B.THROW) / (B.DOWN - B.THROW),
      k = Math.exp((-TAU * (420 + 260 * Math.sin(u * 9))) / SR);
    a = a * k + (r() * 2 - 1) * (1 - k);
    b = b * 0.97 + a * 0.03;
    const v = (a - b) * 0.5 * Math.min(1, u * 14) * (1 - 0.45 * u);
    dry[0][j] += v * (1 - u * 0.5);
    dry[1][j] += v * (0.5 + u * 0.5);
    wet[j] += v * 0.5;
  }
}
for (const [f, p] of [
  [220, -0.4],
  [277.2, 0.4],
  [329.6, 0],
  [440, 0.2],
])
  hum(B.THROW, B.OPEN - B.THROW + 0.6, f, 0.03, { a: 1.1, d: 9, send: 0.8, pan: p });
burst(B.DOWN, 0.012, 900, 2, 0.85, 0, 0.6);
burst(B.DOWN + 0.05, 0.1, 1500, 0.9, 0.1, 0.1, 0.5, 0.02);
// paper opening
const crinkle = (t, len, g) => {
  for (let i = 0; i < 46; i++)
    burst(t + len * r(), 0.0015 + 0.004 * r(), 1400 + 4200 * r(), 1.6, g * (0.3 + r()), r() - 0.5, 0.25);
  burst(t, len * 0.5, 2300, 0.8, g * 0.1, 0, 0.3, 0.05);
};
crinkle(B.WING, 0.45, 0.22);
const folds = win.p.f.steps.length;
for (let i = 0; i < folds; i++) crinkle(B.FOLDS + i * B.EACH, 0.26, 0.26);
for (const [f, g, p, w] of [
  [220, 0.1, 0, 0],
  [329.6, 0.075, -0.3, 0.05],
  [440, 0.065, 0.3, 0.1],
  [554.4, 0.05, -0.1, 0.15],
  [659.3, 0.04, 0.2, 0.2],
]) {
  hum(B.WORDS + w, 2.4, f, g, { a: 0.006, d: 2.2, send: 0.7, pan: p });
  hum(B.WORDS + w, 1, f * 2, g * 0.25, { a: 0.004, d: 0.7, send: 0.5, pan: p });
}
// a big room
const room = [new Float32Array(N), new Float32Array(N)];
[0, 1].forEach((c) => {
  for (const [d, g] of [
    [1687, 0.86],
    [2053, 0.85],
    [2467, 0.84],
    [2917, 0.83],
    [3331, 0.82],
    [3907, 0.81],
  ].map(([d, g]) => [d + c * 67, g])) {
    const b = new Float32Array(d);
    let i = 0,
      lp = 0;
    for (let j = 0; j < N; j++) {
      const y = b[i];
      lp += (y - lp) * 0.42;
      b[i] = wet[j] + lp * g;
      i = (i + 1) % d;
      room[c][j] += y / 6;
    }
  }
  for (const d of [241, 577]) {
    const b = new Float32Array(d);
    let i = 0;
    for (let j = 0; j < N; j++) {
      const x = room[c][j],
        y = b[i];
      b[i] = x + y * 0.5;
      room[c][j] = y - x * 0.5;
      i = (i + 1) % d;
    }
  }
});
let peak = 0;
const out = [0, 1].map((c) => {
  const o = new Float32Array(N);
  let hp = 0,
    prev = 0;
  for (let j = 0; j < N; j++) {
    const x = dry[c][j] + room[c][j] * 0.9;
    hp = 0.9975 * (hp + x - prev);
    prev = x;
    o[j] = Math.tanh(hp * 0.95) * Math.min(1, j / 200, (N - j) / 9000);
    peak = Math.max(peak, Math.abs(o[j]));
  }
  return o;
});
const bytes = new Uint8Array(44 + N * 4),
  dv = new DataView(bytes.buffer),
  str = (o, s) => [...s].forEach((c, i) => (bytes[o + i] = c.charCodeAt(0)));
str(0, 'RIFF');
dv.setUint32(4, 36 + N * 4, true);
str(8, 'WAVEfmt ');
dv.setUint32(16, 16, true);
dv.setUint16(20, 1, true);
dv.setUint16(22, 2, true);
dv.setUint32(24, SR, true);
dv.setUint32(28, SR * 4, true);
dv.setUint16(32, 4, true);
dv.setUint16(34, 16, true);
str(36, 'data');
dv.setUint32(40, N * 4, true);
for (let j = 0; j < N; j++)
  for (const c of [0, 1])
    dv.setInt16(44 + j * 4 + c * 2, Math.round((out[c][j] / peak) * 0.89 * 32767), true);
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',
  S = [];
for (let i = 0; i < bytes.length; i += 3) {
  const v = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
  S.push(A[v >> 18] + A[(v >> 12) & 63] + A[(v >> 6) & 63] + A[v & 63]);
}
say(JSON.stringify({ end: B.END, beats: B, dist: win.dist, folds }));
say(S.join(''));
