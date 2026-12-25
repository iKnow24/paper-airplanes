import run from '../run-data.js';
import { L, CUT, SLOW, beats } from './timeline.js';
import { film, stage, pose, unfold, qmul, qax, slerp } from './scene.js';
const W = 1080,
  H = 1350,
  FT = 0.3048,
  HERO = run.win.id,
  $ = (i) => document.getElementById(i),
  q = new URLSearchParams(location.search),
  N = +(q.get('n') || 32);
await document.fonts.load('800 80px "Schibsted Grotesk"');
const t0 = performance.now();
const F = film(run, { wide: 5, hero: HERO }),
  S = stage($('c'), W, H);
S.load(F.verts);
window.INFO = { verts: F.verts.length / 10, load: Math.round(performance.now() - t0) };
const land = F.planes.map((p) => L[p.round] + p.wait + p.time),
  sorted = [...land].sort((a, b) => a - b);
window.LAND = land;
const buf = new Float32Array(1024 * 64 * 4).fill(0);
for (let i = 0; i < 32768; i++) buf[i * 8 + 1] = -50;
let mode = 'all',
  last = -1;
const poses = (t) => {
  F.planes.forEach((p, i) => {
    const s = t - L[p.round];
    pose(p, s, buf, i * 8);
  });
  return buf;
};
const ease = (x) => {
    x = Math.min(1, Math.max(0, x));
    return x * x * (3 - 2 * x);
  },
  mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const win = F.planes[HERO - 1],
  mean = Array.from(
    { length: 20 },
    (_, i) => run.planes.slice(i * 500, i * 500 + 500).reduce((s, p) => s + p[2], 0) / 500 / FT,
  ),
  feet = (m) => Math.round(m / FT);
const { THROW, DOWN, OPEN, WING, FOLDS, EACH, WORDS, END } = beats(win.time);
window.CUES = { DOWN, OPEN, END };
const heroAt = new Float32Array(8),
  where = (t) => {
    const s = (t - THROW) * SLOW,
      slow = s < win.time ? s : win.time + (t - DOWN) * 0.8;
    pose(win, slow, heroAt, 0);
    if (s < 0) heroAt[1] = win.path[1];
    return heroAt;
  };
const SPOT = [13.1, 1.32, 0.1],
  FACE = [Math.SQRT1_2, Math.SQRT1_2, 0, 0]; // standing up, printed side to the camera
function cam(t) {
  if (t < CUT[1]) {
    const u = ease(t / 6);
    return {
      eye: mix([7.4, 0.3, 0.9], [9.6, 0.55, 0.5], u),
      at: mix([0, 1.62, 0.1], [0, 1.55, 0], u),
      fov: 50,
      focus: mix([4.6], [4], u)[0],
      lens: 0.01,
      box: { c: [4.5, 0.5, 0], r: 8.2 },
    };
  }
  if (t < CUT[2]) {
    const u = ease((t - CUT[1]) / 5.4);
    return {
      eye: mix([15.5, 4.2, 4.8], [15.2, 8.6, 1.2], u),
      at: mix([4, 0.4, 0.2], [5.2, 0, 0], u),
      fov: 44,
      focus: 11,
      lens: 0.008,
      box: { c: [6, 0.5, 0], r: 9.5 },
    };
  }
  if (t < OPEN) {
    const p = where(Math.max(t, THROW)),
      u = ease((t - THROW) / (DOWN - THROW)),
      v = ease((t - DOWN + 0.5) / 1.8),
      x = p[0],
      y = p[1],
      z = p[2];
    const eye = [x + 1.12 - 0.16 * v, Math.max(0.17, y + 0.02 + 0.2 * v), z + 0.62 - 1.0 * u],
      at = [x + 0.03, y + 0.045 - 0.06 * v, z];
    return {
      eye,
      at,
      fov: 38,
      focus: Math.hypot(eye[0] - x, eye[1] - y, eye[2] - z),
      lens: 0.011,
      box: { c: [x - 1, 0.6, z], r: 4.2 },
    };
  }
  const u = ease((t - OPEN) / 3);
  return {
    eye: [SPOT[0] + 1.02 - 0.06 * u, SPOT[1] + 0.02, SPOT[2] + 0.02],
    at: [SPOT[0], SPOT[1] + 0.035, SPOT[2]],
    fov: 28,
    focus: 1,
    lens: 0.01,
    box: { c: SPOT, r: 3 },
  };
}
window.render = (t, n = N) => {
  const gone = sorted.findIndex((x) => x > t),
    crashed = gone < 0 ? run.planes.length : gone;
  let rd = 0;
  while (rd < 19 && t >= L[rd + 1] + 0.25) rd++;
  const solo = t >= CUT[2],
    paper = t >= OPEN;
  let extra = null;
  const at = (tt) => {
    if (!solo) return poses(tt);
    const b = poses(Math.max(tt, 13));
    buf[(HERO - 1) * 8 + 1] = -50;
    if (!paper) buf.set(where(tt), (HERO - 1) * 8);
    else {
      const u = ease((tt - OPEN) / 1.3),
        k = slerp(qmul(qax(0, 1, 0, 0.9), qax(0, 0, 1, 0.3)), FACE, u);
      buf.set([SPOT[0], SPOT[1] + 0.012 * Math.sin(tt * 2), SPOT[2], 1, ...k], 32000 * 8);
    }
    return b;
  };
  if (paper) extra = unfold(win.p, 1 - ease((t - WING) / 0.55), Math.max(0, (t - FOLDS) / EACH), 32000);
  S.draw({
    cam,
    poses: at,
    t,
    n: solo ? n * 2 : n,
    shutter: solo ? 0.45 / 30 : 0.5 / 30,
    hero: paper ? 32000 : solo ? HERO - 1 : -1,
    exposure: t < CUT[1] ? 0.6 : t < CUT[2] ? 0.62 : 0.66,
    seed: Math.round(t * 30),
    extra,
  });
  $('hook').textContent =
    t < 2.7 ? 'i made Opus 5.6 crash 10,000 paper airplanes' : t >= WORDS ? 'now i fold it for real' : '';
  if (!solo) {
    $('n').innerHTML = crashed
      .toLocaleString('en-US')
      .replace(',', '<span style="font-variant-numeric:normal">,</span>');
    $('l').textContent = 'crashes';
    $('r').innerHTML = `round ${rd + 1}<br>average ${Math.round(mean[rd])} ft`;
  } else if (!paper) {
    const d = Math.min(win.dist, Math.max(0, where(t)[0]));
    $('n').textContent = feet(d) + ' ft';
    $('l').textContent = 'plane #' + HERO.toLocaleString('en-US');
    $('r').innerHTML =
      t > DOWN + 0.15
        ? `it averages ${feet(run.win.easyTrial.mean)} ft<br>a normal one: ${feet(run.dart.t.mean)} ft`
        : '';
  } else {
    $('n').textContent = '';
    $('l').textContent = '';
    $('r').textContent = '';
  }
  $('shade').style.opacity = paper ? 0 : 1;
  S.gl.finish();
  return crashed;
};
window.READY = 1;
