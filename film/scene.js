// Draws the flights. Every frame is the average of many quick pictures, each with a slightly different sun, sky, lens and moment,
// which is what makes the shadows soft and the fast planes blur like a real camera.
import { build, fly, decode, fold, place, turn, rng } from '../sim.js';

const FT = 0.3048,
  SHADOW = 4096;
const norm = (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((x) => x / l);
  },
  sub = (a, b) => a.map((x, i) => x - b[i]),
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mulM = (a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
const look = (e, t, u = [0, 1, 0]) => {
  const z = norm(sub(e, t)),
    x = norm(cross(u, z)),
    y = cross(z, x);
  return new Float32Array([
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -dot(x, e),
    -dot(y, e),
    -dot(z, e),
    1,
  ]);
};
const persp = (f, a, n, F) => {
  const s = 1 / Math.tan(f / 2);
  return new Float32Array([
    s / a,
    0,
    0,
    0,
    0,
    s,
    0,
    0,
    0,
    0,
    (F + n) / (n - F),
    -1,
    0,
    0,
    (2 * F * n) / (n - F),
    0,
  ]);
};
const ortho = (r, n, F) =>
  new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, 2 / (n - F), 0, 0, 0, (F + n) / (n - F), 1]);
const slerp = (a, b, t) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d = Math.abs(d);
  let p = 1 - t,
    q = t * s;
  if (d < 0.9995) {
    const o = Math.acos(d),
      k = Math.sin(o);
    p = Math.sin((1 - t) * o) / k;
    q = (s * Math.sin(t * o)) / k;
  }
  const r = [0, 1, 2, 3].map((i) => a[i] * p + b[i] * q),
    l = Math.hypot(...r);
  return r.map((x) => x / l);
};
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qax = (x, y, z, a) => {
  const s = Math.sin(a / 2);
  return [x * s, y * s, z * s, Math.cos(a / 2)];
};

// ---------- paper plane shapes ----------
// each corner: position (3), normal (3), distance to each side of its fold piece for the crease shading (3), plane number (1)
export function mesh(p, id, out) {
  const f = p.f,
    c = [p.cx, p.cy];
  for (const q of f.parts)
    for (const side of [1, -1]) {
      const P = q.p.map((v) => {
        const a = place(f, q.part, v[0], v[1]);
        return [a[0] / 1000 - c[0], a[1] / 1000 - c[1], (side * a[2]) / 1000];
      });
      let n = norm(cross(sub(P[1], P[0]), sub(P[2], P[0])));
      if (!isFinite(n[0])) continue;
      const up = q.part === 'body' ? [0, 0, side] : [0, 1, 0];
      if (dot(n, up) < 0) n = n.map((x) => -x);
      const lift = q.layer * 0.00005; // stack the layers so they don't flicker
      for (let i = 1; i + 1 < P.length; i++) {
        const t = [P[0], P[i], P[i + 1]],
          A = Math.hypot(...cross(sub(t[1], t[0]), sub(t[2], t[0]))),
          real = [i + 2 === P.length, true, i === 1]; // is this side of the triangle a real paper edge
        const e = [
            [2, 0],
            [1, 2],
            [0, 1],
          ],
          h = e.map(([a, b]) => A / Math.max(1e-9, Math.hypot(...sub(t[a], t[b])))),
          far = [1, 0, 2];
        for (let k = 0; k < 3; k++) {
          const d = e.map((_, j) => (real[j] ? (far[j] === k ? h[j] : 0) : 9));
          out.push(t[k][0] + n[0] * lift, t[k][1] + n[1] * lift, t[k][2] + n[2] * lift, ...n, ...d, id);
        }
      }
    }
}
// how it lies on the floor: resting on its body and one wing, or flat on its back
function rest(p, q, r) {
  const f = p.f,
    up = turn(q, 0, 1, 0)[1],
    nose = turn(q, 1, 0, 0),
    head = Math.atan2(-nose[2], nose[0]),
    s = r() < 0.5 ? 1 : -1,
    d = (f.d.dihedral * Math.PI) / 180,
    wing = [(f.span / 1000) * Math.sin(d), (f.span / 1000) * Math.cos(d)],
    keel = f.vmin / 1000;
  if (up > -0.35) {
    const roll = Math.atan2(wing[0] - keel, wing[1]);
    const Q = qmul(qax(0, 1, 0, head), qax(1, 0, 0, s * roll));
    return { q: Q, y: -Math.min(turn(Q, 0, keel - p.cy, 0)[1], turn(Q, 0, wing[0] - p.cy, s * wing[1])[1]) };
  }
  const Q = qmul(qax(0, 1, 0, head), qax(1, 0, 0, Math.PI));
  return { q: Q, y: Math.max(wing[0], 0) - p.cy + (f.d.winglet ? f.d.winglet / 1000 : 0) + 0.002 };
}

// ---------- every flight, ready to play back ----------
export const STEP = 1 / 60;
export function film(run, { wide = 11, hero } = {}) {
  const r = rng(77),
    planes = [],
    pile = new Map(),
    verts = [];
  run.planes.forEach(([g, k, dist], i) => {
    const p = build(decode(g)),
      luck = { speed: k[0], aim: k[1], yaw: k[2], roll: k[3], warp: k[4], sag: k[5] },
      f = fly(p, luck, { every: Math.round(STEP / 0.001) }),
      round = (i / 500) | 0;
    const lane = i + 1 === hero ? 0.35 : (r() * 2 - 1) * wide,
      wait = i + 1 === hero ? 0 : r() ** 1.3 * 0.5,
      end = f.end,
      down = rest(p, end.q, r),
      hv = Math.hypot(end.V[0], end.V[2]),
      slide = Math.min(1.1, hv * hv * 0.028) * (0.6 + 0.8 * r()),
      dir = hv > 0.01 ? [end.V[0] / hv, end.V[2] / hv] : [1, 0];
    const X = end.X + dir[0] * slide,
      Z = end.Z + lane + dir[1] * slide,
      key = Math.round(X / 0.22) + ',' + Math.round(Z / 0.22),
      n = pile.get(key) || 0;
    pile.set(key, n + 1);
    planes.push({
      id: i + 1,
      round,
      wait,
      lane,
      path: Float32Array.from(f.path),
      time: f.time,
      dist: end.X,
      p,
      end: { X: end.X, Y: end.Y, Z: end.Z + lane, q: end.q },
      rest: {
        X,
        Z,
        y: down.y + Math.min(n, 9) * 0.006,
        q: qmul(down.q, qax(0, 0, 1, (r() - 0.5) * 0.12)),
        drop: Math.max(-1, end.V[1]),
      },
    });
    mesh(p, i, verts);
  });
  return { planes, verts: new Float32Array(verts) };
}
// where a plane is t seconds after its round starts
export function pose(o, t, out, at) {
  const s = t - o.wait;
  let x, y, z, q;
  if (s <= 0) {
    x = o.path[0];
    y = o.path[1];
    z = o.lane;
    q = [o.path[3], o.path[4], o.path[5], o.path[6]];
    if (s < -0.02) y = -50;
  } else if (s < o.time) {
    const n = o.path.length / 7,
      f = Math.min(n - 1, s / 0.017),
      i = Math.min(n - 2, f | 0),
      u = Math.min(1, f - i),
      a = i * 7,
      b = a + 7,
      P = o.path;
    if (n < 2) {
      x = P[0];
      y = P[1];
      z = P[2];
      q = [P[3], P[4], P[5], P[6]];
    } else {
      x = P[a] + (P[b] - P[a]) * u;
      y = P[a + 1] + (P[b + 1] - P[a + 1]) * u;
      z = P[a + 2] + (P[b + 2] - P[a + 2]) * u;
      q = slerp([P[a + 3], P[a + 4], P[a + 5], P[a + 6]], [P[b + 3], P[b + 4], P[b + 5], P[b + 6]], u);
    }
    z += o.lane;
  } else {
    const u = s - o.time,
      g = 1 - Math.exp(-u / 0.16),
      k = Math.min(1, u / 0.42),
      e = k * k * (3 - 2 * k),
      hop = Math.max(0, 0.09 * -o.rest.drop * Math.sin(Math.min(1, u / 0.3) * Math.PI));
    x = o.end.X + (o.rest.X - o.end.X) * g;
    z = o.end.Z + (o.rest.Z - o.end.Z) * g;
    y = o.end.Y + (o.rest.y - o.end.Y) * e + hop;
    q = slerp(o.end.q, o.rest.q, e);
  }
  out[at] = x;
  out[at + 1] = y;
  out[at + 2] = z;
  out[at + 3] = 1;
  out[at + 4] = q[0];
  out[at + 5] = q[1];
  out[at + 6] = q[2];
  out[at + 7] = q[3];
}

// ---------- the winner opening back up into a flat sheet ----------
// w: 1 = folded plane, 0 = wings and body opened flat. open: how many folds (counted from the last) are undone
export function unfold(p, w, open, id) {
  const f = p.f,
    out = [],
    n = f.steps.length,
    turnBy = (j) => Math.PI * (1 - Math.min(1, Math.max(0, open - (n - 1 - j)))),
    e = w * w * (3 - 2 * w);
  for (const q of f.parts)
    for (const side of [1, -1]) {
      const P = q.p.map((v) => {
        let a = v[2],
          b = v[3],
          z = 0;
        for (const j of q.flips) {
          const s = f.steps[j],
            t = turnBy(j),
            dn = (a - s.ax) * s.nx + (b - s.ay) * s.ny,
            dt = -(a - s.ax) * s.ny + (b - s.ay) * s.nx,
            m = dn * Math.cos(t) - z * Math.sin(t);
          z = dn * Math.sin(t) + z * Math.cos(t);
          a = s.ax + s.nx * m - s.ny * dt;
          b = s.ay + s.ny * m + s.nx * dt;
        }
        const k = place(f, q.part, v[0], v[1]),
          flat = [(b - 139.7) / 1000, z / 1000, a / 1000],
          full = [k[0] / 1000 - p.cx, k[1] / 1000 - p.cy, k[2] / 1000],
          m = flat.map((x, i) => x + (full[i] - x) * e);
        return [m[0], m[1], side * m[2]];
      });
      let c = null;
      for (let i = 1; i + 1 < P.length && !c; i++) {
        const x = cross(sub(P[i], P[0]), sub(P[i + 1], P[0]));
        if (Math.hypot(...x) > 1e-9) c = norm(x);
      }
      if (!c) continue;
      if (c[1] < 0) c = c.map((x) => -x);
      for (let i = 1; i + 1 < P.length; i++) {
        const t = [P[0], P[i], P[i + 1]],
          A = Math.hypot(...cross(sub(t[1], t[0]), sub(t[2], t[0]))),
          real = [i + 2 === P.length, true, i === 1],
          E = [
            [2, 0],
            [1, 2],
            [0, 1],
          ],
          h = E.map(([a, b]) => A / Math.max(1e-9, Math.hypot(...sub(t[a], t[b])))),
          far = [1, 0, 2];
        for (let k = 0; k < 3; k++)
          out.push(
            t[k][0],
            t[k][1] + q.layer * 0.00004 * e,
            t[k][2],
            ...c,
            ...E.map((_, j) => (real[j] ? (far[j] === k ? h[j] : 0) : 9)),
            id,
          );
      }
    }
  return new Float32Array(out);
}
export { qmul, qax, slerp };

// ---------- the hangar ----------
const COMMON = `#version 300 es
precision highp float; precision highp sampler2D; precision highp sampler2DShadow;
const vec3 SUN = vec3(-0.9685, 0.215, -0.125);
float door(vec3 d){ float t=-1.0/min(d.x,-1e-3); vec2 p=vec2(d.y,d.z)*t; return d.x<0.0 ? smoothstep(.82,.62,p.x)*smoothstep(-.08,.0,p.x)*smoothstep(1.15,.95,abs(p.y)) : 0.0; }
vec3 env(vec3 d){ vec3 sky=mix(vec3(1.0,.83,.62)*3.4,vec3(.62,.78,1.0)*2.3,smoothstep(.0,.55,d.y)); vec3 roof=vec3(.30,.33,.38)*(.55+.45*smoothstep(-.2,.9,d.y)); return mix(roof,sky,door(normalize(d))); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+17.1; a*=.5; } return s; }
vec3 outside(vec3 d){ float s=max(0.,dot(d,SUN)); vec3 k=mix(vec3(1.0,.50,.20)*1.25,vec3(.86,.52,.36)*.82,smoothstep(.0,.13,d.y)); k=mix(k,vec3(.30,.38,.56)*.62,smoothstep(.10,.36,d.y)); float cl=fbm(vec2(d.z*3.2,d.y*13.+d.z*.6)+4.7); k=mix(k,mix(vec3(1.0,.60,.34)*1.55,vec3(.42,.34,.38)*.6,smoothstep(.45,.75,cl)),smoothstep(.40,.66,cl)*smoothstep(.02,.09,d.y)*.62); k=mix(k,vec3(.16,.11,.09),step(d.y,.014+.012*noise(vec2(d.z*70.,1.))+.010*noise(vec2(d.z*16.,5.)))); if(d.y<0.) k=mix(vec3(.50,.29,.15)*1.1,vec3(.13,.10,.09),smoothstep(0.,-.05,d.y)); return k+vec3(1.0,.62,.28)*(pow(s,2600.)*40.+pow(s,140.)*1.6+pow(s,14.)*.55); }
`;
const PLACE = `
uniform sampler2D uPose; uniform int uHero;
vec3 rot(vec4 q, vec3 v){ vec3 t=2.0*cross(q.xyz,v); return v+q.w*t+cross(q.xyz,t); }
ivec2 cell(int i){ return ivec2((i%512)*2, i/512); }
`;
const VS =
  COMMON +
  PLACE +
  `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aE; layout(location=3) in float aI;
uniform mat4 uVP; out vec3 vW; out vec3 vN; out vec3 vE; flat out int vI;
void main(){ int i=int(aI+.5); vec4 p=texelFetch(uPose,cell(i),0), q=texelFetch(uPose,cell(i)+ivec2(1,0),0); vW=rot(q,aP)+p.xyz; vN=rot(q,aN); vE=aE; vI=i; gl_Position = p.y<-10. ? vec4(2,2,2,1) : uVP*vec4(vW,1); }`;
const LIGHT = `
uniform sampler2DShadow uS0, uS1; uniform mat4 uL0, uL1; uniform vec3 uD0, uD1, uEye; uniform float uB;
float lit(sampler2DShadow s, mat4 m, vec3 w, vec3 n, float b){ vec4 p=m*vec4(w+n*b,1); vec3 c=p.xyz*.5+.5; if(any(lessThan(c.xy,vec2(.002)))||any(greaterThan(c.xy,vec2(.998)))||c.z>1.) return 1.; return texture(s,vec3(c.xy,c.z-uB)); }
vec3 haze(vec3 c, vec3 w){ vec3 d=w-uEye; float l=length(d); d/=l; float g=pow(max(0.,dot(d,normalize(vec3(-1.,.16,-.05)))),5.); vec3 f=mix(vec3(.045,.055,.075),vec3(1.0,.58,.28)*.95,g); return mix(c,f,1.-exp(-l*mix(.010,.016,g))); }
`;
const PAPER =
  COMMON +
  LIGHT +
  `
in vec3 vW; in vec3 vN; in vec3 vE; flat in int vI; out vec4 o; uniform int uHero; uniform vec3 uInk;
void main(){ vec3 n=normalize(vN), v=normalize(uEye-vW); if(dot(n,v)<0.) n=-n;
  vec3 base = vI==uHero ? vec3(1.0,.70,.05) : vec3(.90,.89,.865)*(.94+.06*hash(vec2(float(vI),3.)));
  float e=min(vE.x,min(vE.y,vE.z)), px=length(fwidth(vW)); base*=1.-(vI==uHero?.62:.34)*(1.-smoothstep(.0004,.0004+max(.0009,px*.8),e))*smoothstep(.006,.0015,px);
  float a=dot(n,uD0), s0=lit(uS0,uL0,vW,n*sign(a),.004); vec3 c=base*vec3(1.0,.74,.46)*9.0*s0*(a>0.?a:-a*.42)*(a>0.?vec3(1):vec3(1.0,.88,.68));
  float b=dot(n,uD1), s1=lit(uS1,uL1,vW,n*sign(b),.006); c+=base*env(uD1)*2.0*s1*(b>0.?b:-b*.28);
  c+=base*vec3(.26,.22,.18)*(.5-.5*n.y);
  o=vec4(haze(c,vW),1); }`;
const FLOOR_VS =
  COMMON +
  `layout(location=0) in vec3 aP; uniform mat4 uVP; out vec3 vW; void main(){ vW=aP; gl_Position=uVP*vec4(aP,1); }`;
const FLOOR =
  COMMON +
  LIGHT +
  `
in vec3 vW; out vec4 o; uniform sampler2D uPaint; uniform vec2 uJ;
void main(){ vec3 v=normalize(uEye-vW); vec3 c=vec3(0);
  if(vW.x<-13.9){ float in1=smoothstep(9.55,9.5,abs(vW.z))*smoothstep(6.45,6.4,vW.y); float rib=.8+.35*smoothstep(-.2,.3,sin(vW.z*14.)); vec3 wall=vec3(.022,.026,.034)*rib*(1.+1.4*smoothstep(3.5,0.,length(vec2(max(0.,abs(vW.z)-9.5),max(0.,vW.y-6.4)))));
    float bar=smoothstep(.05,.03,abs(abs(vW.z)-4.75))*step(5.2,vW.y)+smoothstep(.05,.03,abs(vW.y-5.2)); o=vec4(haze(mix(wall,outside(-v)*(1.-.8*clamp(bar,0.,1.)),in1),mix(vW,uEye,.45)),1); return; }
  float stain=fbm(vW.xz*.55), grit=fbm(vW.xz*9.), fine=noise(vW.xz*160.); vec3 base=vec3(.235,.232,.226)*(.72+.5*stain)*(.9+.2*grit)*(.95+.1*fine);
  vec2 j=abs(fract(vW.xz/vec2(4.572,4.572)+.5)-.5)*4.572; base*=1.-.45*smoothstep(.012,.004,min(j.x,j.y));
  vec4 p=texture(uPaint,vec2((vW.z+12.)/24.,(vW.x+.5)/16.5)); if(vW.x>-.5&&vW.x<16.&&abs(vW.z)<12.) base=mix(base,p.rgb*(.8+.25*grit),p.a*smoothstep(.22,.42,grit+.12)*.92);
  float s0=lit(uS0,uL0,vW,vec3(0,1,0),.003); c=base*vec3(1.0,.74,.46)*9.0*s0*max(0.,uD0.y); float s1=lit(uS1,uL1,vW,vec3(0,1,0),.004); c+=base*env(uD1)*2.0*s1*max(0.,uD1.y);
  vec3 n=normalize(vec3((noise(vW.xz*7.+3.)-.5)*.02+uJ.x*.05,1.,(noise(vW.xz*7.+9.)-.5)*.02+uJ.y*.05)), r=reflect(-v,n); float fr=.04+.62*pow(1.-max(0.,dot(v,n)),5.); c+=env(r)*fr*(.55+.45*stain)*mix(.55,1.,s0);
  o=vec4(haze(c,vW),1); }`;
const DEPTH = COMMON + `void main(){}`;
const FULL = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0,1); }`;
const TONE = `#version 300 es
precision highp float; uniform sampler2D uT; uniform float uN, uX, uSeed, uFade; uniform vec2 uR; out vec4 o;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec2 u=gl_FragCoord.xy/uR; vec3 c=texture(uT,u).rgb/uN; vec3 g=vec3(0); for(int i=2;i<7;i++) g+=max(vec3(0),textureLod(uT,u,float(i)).rgb/uN-1.1); c+=g*.035; c*=uX; c=aces(c); c=pow(c,vec3(1./2.2));
  c=mix(c,c*c*(3.-2.*c),.22); vec2 q=u-.5; c*=1.-.38*dot(q,q); float r=fract(sin(dot(gl_FragCoord.xy+uSeed*37.,vec2(12.9898,78.233)))*43758.5453); c+=(r-.5)*.018; o=vec4(c*uFade,1); }`;

export function stage(canvas, W, H) {
  canvas.width = W;
  canvas.height = H;
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');
  gl.getExtension('EXT_float_blend');
  const prog = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [
      [gl.VERTEX_SHADER, v],
      [gl.FRAGMENT_SHADER, f],
    ]) {
      const x = gl.createShader(t);
      gl.shaderSource(x, s);
      gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
      gl.attachShader(p, x);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name;
      u[n] = gl.getUniformLocation(p, n);
    }
    return { p, u };
  };
  const paper = prog(VS, PAPER),
    floor = prog(FLOOR_VS, FLOOR),
    depth = prog(VS, DEPTH),
    tone = prog(FULL, TONE),
    tex = (w, h, i, f, t, fl, data = null) => {
      const x = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, x);
      gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, t, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, fl);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, fl);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return x;
    };
  const shadows = [0, 1].map(() => {
    const t = tex(SHADOW, SHADOW, gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    return { t, f };
  });
  const hdr = tex(W, H, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.LINEAR),
    fb = gl.createFramebuffer(),
    rb = gl.createRenderbuffer(),
    one = tex(W, H, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR),
    ofb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, hdr, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, ofb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, one, 0);
  gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT32F, W, H);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
  const add = prog(
    FULL,
    `#version 300 es
precision highp float; uniform sampler2D uT; out vec4 o; void main(){ o=min(texelFetch(uT,ivec2(gl_FragCoord.xy),0),vec4(60.)); }`,
  );
  const none = gl.createVertexArray(),
    poseTex = tex(1024, 64, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
  const buffer = (data, layout) => {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const st = layout.reduce((a, x) => a + x, 0) * 4;
    let o = 0;
    layout.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, st, o);
      o += n * 4;
    });
    return { v, b, n: data.length / (st / 4) };
  };
  const quad = buffer(
    new Float32Array([
      -14, 0, -40, 60, 0, -40, 60, 0, 40, -14, 0, -40, 60, 0, 40, -14, 0, 40, -14, 0, -90, -14, 0, 90, -14,
      60, 90, -14, 0, -90, -14, 60, 90, -14, 60, -90,
    ]),
    [3],
  );
  // painted distance lines, in feet
  const art = document.createElement('canvas');
  art.width = 4096;
  art.height = 2816;
  const g = art.getContext('2d'),
    px = (z) => ((z + 12) / 24) * 4096,
    py = (x) => ((x + 0.5) / 16.5) * 2816;
  g.clearRect(0, 0, 4096, 2816);
  for (let f = 0; f <= 50; f += 10) {
    const x = f * FT;
    g.fillStyle = f ? '#f2efe6' : '#ffc51f';
    g.fillRect(0, py(x) - 9, 4096, 18);
    if (!f) continue;
    g.font = '800 200px "Schibsted Grotesk", Helvetica, Arial';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const z of [-9, -4.5, 0, 4.5, 9]) {
      g.save();
      g.translate(px(z), py(x) + 118);
      g.scale(-1, 1);
      g.fillText(f + ' FT', 0, 0);
      g.restore();
    }
  }
  const paint = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, paint);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  {
    const a = gl.getExtension('EXT_texture_filter_anisotropic');
    if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, 16);
  }
  const bind = (unit, t, loc) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(loc, unit);
    },
    halton = (i, b) => {
      let f = 1,
        r = 0;
      while (i > 0) {
        f /= b;
        r += f * (i % b);
        i = (i / b) | 0;
      }
      return r;
    };
  let geo = null,
    ex = null;
  return {
    gl,
    load(verts) {
      if (geo) {
        gl.deleteBuffer(geo.b);
        gl.deleteVertexArray(geo.v);
      }
      geo = buffer(verts, [3, 3, 3, 1]);
    },
    // cam(t) → { eye, at, fov, focus, lens, box: { c, r } }, poses(t) → Float32Array(1024*64*4)
    draw({
      cam,
      poses,
      t,
      shutter = 0.5 / 30,
      n = 32,
      hero = -1,
      exposure = 1,
      first = 0,
      count = geo.n,
      fade = 1,
      seed = 0,
      still = false,
      extra = null,
    }) {
      if (extra) {
        if (ex) {
          gl.deleteBuffer(ex.b);
          gl.deleteVertexArray(ex.v);
        }
        ex = buffer(extra, [3, 3, 3, 1]);
      }
      const shapes = [[geo.v, first, count]];
      if (extra) shapes.push([ex.v, 0, ex.n]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (still) {
        gl.bindTexture(gl.TEXTURE_2D, poseTex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, 64, gl.RGBA, gl.FLOAT, poses(t));
      }
      for (let i = 0; i < n; i++) {
        const k = i + 1,
          tt = t + ((i + 0.5) / n) * shutter,
          C = cam(tt);
        if (!still) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, poseTex);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, 64, gl.RGBA, gl.FLOAT, poses(tt));
        }
        const f = norm(sub(C.at, C.eye)),
          rt = norm(cross(f, [0, 1, 0])),
          up = cross(rt, f),
          a1 = 2 * Math.PI * halton(k, 2),
          r1 = Math.sqrt(halton(k, 3)),
          lens = C.lens || 0,
          eye = C.eye.map((e, j) => e + lens * r1 * (Math.cos(a1) * rt[j] + Math.sin(a1) * up[j])),
          at = C.eye.map((e, j) => e + f[j] * C.focus);
        const P = persp((C.fov * Math.PI) / 180, W / H, 0.04, 160);
        P[8] += ((halton(k, 5) - 0.5) * 2) / W;
        P[9] += ((halton(k, 7) - 0.5) * 2) / H;
        const VP = mulM(P, look(eye, at));
        const sj = 0.022,
          a2 = 2 * Math.PI * halton(k, 11),
          r2 = Math.sqrt(halton(k, 13)) * sj,
          d0 = norm([-0.9685, 0.215 + r2 * Math.sin(a2), -0.125 + r2 * Math.cos(a2)]),
          cy = (i + halton(k, 3)) / n,
          ph = i * 2.39996 + seed * 0.7,
          sy = Math.sqrt(1 - cy * cy),
          d1 = [sy * Math.cos(ph), Math.max(0.03, cy), sy * Math.sin(ph)];
        const Ls = [d0, d1].map((d) =>
          mulM(
            ortho(C.box.r, 0.1, 80),
            look(
              C.box.c.map((c, j) => c + d[j] * 40),
              C.box.c,
              Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0],
            ),
          ),
        );
        gl.enable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(geo.v);
        gl.useProgram(depth.p);
        bind(0, poseTex, depth.u.uPose);
        gl.viewport(0, 0, SHADOW, SHADOW);
        shadows.forEach((s, j) => {
          gl.bindFramebuffer(gl.FRAMEBUFFER, s.f);
          gl.clear(gl.DEPTH_BUFFER_BIT);
          gl.uniformMatrix4fv(depth.u.uVP, false, Ls[j]);
          for (const [v, a, c] of shapes) {
            gl.bindVertexArray(v);
            gl.drawArrays(gl.TRIANGLES, a, c);
          }
        });
        gl.bindFramebuffer(gl.FRAMEBUFFER, ofb);
        gl.viewport(0, 0, W, H);
        gl.clearColor(0.1, 0.1, 0.11, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        for (const [p, v, a, c] of [...shapes.map((x) => [paper, ...x]), [floor, quad.v, 0, 12]]) {
          gl.useProgram(p.p);
          gl.bindVertexArray(v);
          if (p === paper) bind(0, poseTex, p.u.uPose);
          else {
            bind(0, paint, p.u.uPaint);
            gl.uniform2f(p.u.uJ, halton(k, 17) - 0.5, halton(k, 19) - 0.5);
          }
          bind(1, shadows[0].t, p.u.uS0);
          bind(2, shadows[1].t, p.u.uS1);
          gl.uniformMatrix4fv(p.u.uVP, false, VP);
          gl.uniformMatrix4fv(p.u.uL0, false, Ls[0]);
          gl.uniformMatrix4fv(p.u.uL1, false, Ls[1]);
          gl.uniform3fv(p.u.uD0, d0);
          gl.uniform3fv(p.u.uD1, d1);
          gl.uniform3fv(p.u.uEye, eye);
          gl.uniform1f(p.u.uB, (C.box.r / SHADOW) * 0.03);
          if (p === paper) gl.uniform1i(p.u.uHero, hero);
          gl.drawArrays(gl.TRIANGLES, a, c);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(add.p);
        gl.bindVertexArray(none);
        bind(0, one, add.u.uT);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.BLEND);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.useProgram(tone.p);
      gl.bindVertexArray(none);
      bind(0, hdr, tone.u.uT);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.uniform1f(tone.u.uN, n);
      gl.uniform1f(tone.u.uX, exposure);
      gl.uniform1f(tone.u.uSeed, seed % 97);
      gl.uniform1f(tone.u.uFade, fade);
      gl.uniform2f(tone.u.uR, W, H);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
