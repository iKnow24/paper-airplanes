// Turns a design into pages you can print and fold: the sheet with its lines at real size, then the steps.
import run from '../run-data.js';
import { fold, build } from '../sim.js';
const W = 215.9,
  H = 279.4,
  MID = W / 2,
  FT = 0.3048,
  feet = (m) => Math.round(m / FT),
  svg = (w, h, body, cls = '') =>
    `<svg class="${cls}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
const both = ([a, b, c, d]) => [
    [MID + a, H - b, MID + c, H - d],
    [MID - a, H - b, MID - c, H - d],
  ],
  f1 = (x) => x.toFixed(2);
const WORDS = {
  tuck: ['Fold the top down', 'Fold the top edge behind the page on line 1.'],
  corner: ['Fold in the corners', 'Fold both top corners behind on the lines marked {n}.'],
  tip: ['Fold the top down again', 'Fold the whole top behind on line {n}.'],
  corner2: ['Fold in the corners again', 'Fold both sides behind on the lines marked {n}. Press hard.'],
  half: ['Fold it in half', 'Fold on the middle line. The printed side stays on the outside.'],
  wing: ['Fold the wings out', 'Fold each side down on the lines marked {n}. You hold the part below.'],
  winglet: ['Fold the tips up', 'Fold both wing tips straight up on the lines marked {n}.'],
};
function pages(name, d, note, stats) {
  const f = fold(d),
    p = build(d),
    order = [...f.steps.map((s) => s.name), 'half', 'wing', ...(d.winglet ? ['winglet'] : [])],
    num = Object.fromEntries(order.map((n, i) => [n, i + 1]));
  let lines = '',
    tags = '';
  for (const c of [...f.creases, { name: 'half', lines: [[0, 0, 0, H]] }]) {
    const away = c.name === 'wing',
      st = away ? 'stroke-dasharray="6 1.6 1 1.6"' : 'stroke-dasharray="3 1.8"',
      real = c.lines.filter((l) => Math.hypot(l[0] - l[2], l[1] - l[3]) > 1.5);
    let big = null;
    for (const l of real)
      for (const [a, b, x, y] of c.name === 'half' ? [both(l)[0]] : both(l))
        lines += `<line x1="${f1(a)}" y1="${f1(b)}" x2="${f1(x)}" y2="${f1(y)}" ${st}/>`;
    for (const l of real)
      if (!big || Math.hypot(l[0] - l[2], l[1] - l[3]) > Math.hypot(big[0] - big[2], big[1] - big[3]))
        big = l;
    if (big) {
      const t = c.name === 'half' ? 0.82 : c.name === 'wing' ? 0.75 : 0.5;
      for (const [a, b, x, y] of c.name === 'half' || Math.abs(big[1] - big[3]) < 0.1
        ? [both(big)[0]]
        : both(big)) {
        const X = c.name === 'half' ? MID : a + (x - a) * t,
          Y = b + (y - b) * t;
        tags += `<circle cx="${f1(X)}" cy="${f1(Y)}" r="3.6"/><text x="${f1(X)}" y="${f1(Y + 1.55)}">${num[c.name]}</text>`;
      }
    }
  }
  const sheet = `<section class="page sheet">${svg(W, H, `<g class="l">${lines}</g><g class="t">${tags}</g><g class="cap"><text x="22" y="${H - 24}">${name}</text><text x="22" y="${H - 19.5}">Print at 100% (actual size).</text><text x="22" y="${H - 15.5}">This bar should be 40 mm:</text><path d="M22 ${H - 13}v3h40v-3"/></g>`, 'full')}</section>`;
  // small pictures of the paper after each fold
  const tall = Math.max(...f.looks[0].flatMap((q) => q.p.map((v) => v[1]))) + 3,
    pic = (body) =>
      `<svg viewBox="0 ${H - tall} ${W} ${tall + 2}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  const poly = (q, cls) =>
    [1, -1]
      .map(
        (s) =>
          `<polygon class="${cls}" points="${q.p.map((v) => f1(MID + s * v[0]) + ',' + f1(H - v[1])).join(' ')}"/>`,
      )
      .join('');
  const flat = (looks) =>
      pic(
        looks
          .slice()
          .sort((a, b) => a.layer - b.layer)
          .map((q) => poly(q, q.face > 0 ? 'in' : 'out'))
          .join(''),
      ),
    half = (looks) =>
      pic(
        looks
          .slice()
          .sort((a, b) => b.layer - a.layer)
          .map(
            (q) =>
              `<polygon class="out" points="${q.p.map((v) => f1(MID - 40 + v[0]) + ',' + f1(H - v[1])).join(' ')}"/>`,
          )
          .join(''),
      );
  const span = f.span,
    top = () => {
      const g = f.parts
        .filter((q) => q.part !== 'body')
        .slice()
        .sort((a, b) => a.layer - b.layer);
      return pic(
        g
          .map((q) =>
            [1, -1]
              .map(
                (s) =>
                  `<polygon class="${q.face > 0 ? 'in' : 'out'}" points="${q.p.map((v) => f1(MID + s * Math.min(v[1], span + (v[1] - span) * 0.25)) + ',' + f1(H - v[0])).join(' ')}"/>`,
              )
              .join(''),
          )
          .join(''),
      );
    },
    last = f.looks[f.looks.length - 1];
  const front = () => {
    const c = Math.cos((d.dihedral * Math.PI) / 180),
      s = Math.sin((d.dihedral * Math.PI) / 180),
      x = 110,
      y = 60,
      k = [1, -1]
        .map(
          (m) =>
            `M${x} ${y - f.vmin}L${x + m * 1.2} ${y}L${x + m * span * c} ${y - span * s}${d.winglet ? `l${m * d.winglet * Math.cos(((d.dihedral + 78) * Math.PI) / 180)} ${-d.winglet * Math.sin(((d.dihedral + 78) * Math.PI) / 180)}` : ''}`,
        )
        .join('');
    return svg(220, 110, `<path d="${k}" class="edge"/>`, 'front');
  };
  const pics = order
    .map((n) => {
      const i = f.steps.findIndex((s) => s.name === n),
        art = i >= 0 ? flat(f.looks[i]) : n === 'half' ? half(last) : top();
      return `<li>${art}<h3>${num[n]}. ${WORDS[n][0]}</h3><p>${WORDS[n][1].replace('{n}', num[n])}</p></li>`;
    })
    .join('');
  return (
    sheet +
    `<section class="page steps"><h1>${name}</h1><p class="lead">${note}</p><ol>${pics}</ol><div class="last"><div>${front()}<p>From the front, the wings should make a wide V like this.</p></div><div><h3>Set it up</h3><p>${d.elevator >= 1 ? `Bend the back edge of both wings up a tiny bit, about ${d.elevator} degrees. That's barely visible.` : 'Leave the back edge of the wings flat.'}</p><h3>Throw it</h3><p>Hold it under the middle and throw it firmly, ${Math.abs(d.aim) < 2 ? 'level with the floor' : d.aim < 0 ? `aimed a little down (about ${-d.aim} degrees)` : `aimed a little up (about ${d.aim} degrees)`}.</p><h3>In the simulator</h3><p>${stats}</p></div></div></section>`
  );
}
const w = run.win,
  dart = run.dart;
document.body.innerHTML =
  pages(
    'Plane #' + w.id.toLocaleString('en-US'),
    w.easy,
    'The best plane out of 10,000. Keep the printed side facing you and fold everything behind it, in number order. The pictures show the other side after each fold.',
    `It averages ${feet(w.easyTrial.mean)} feet. Real life may be different, and that's the point of throwing it.`,
  ) +
  pages(
    'The classic dart',
    dart.d,
    'The one most people learn first. Fold it the same way, so the contest is fair.',
    `It averages ${feet(dart.t.mean)} feet with its best setup.`,
  );
window.READY = 1;
