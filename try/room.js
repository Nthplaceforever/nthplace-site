// Builds an Nthplace room from its recipe (the same JSON the Quest app reads) in
// three.js, for the 3D viewer at /try.
//
// It is a port of the headset's builders in body/Assets/Scripts/Rooms:
// RoomGeometry.cs (shapes, layouts, jitter, mirror, motion, baked light and
// haze), RoomGround.cs, RoomSky.cs (gradient, clouds, stars, band, bright
// stars), RoomParticles.cs and RoomArrive.cs. The random numbers are drawn the
// same way (the same .NET generator, the same hashes, in the same order), so a
// layer's copies land where they land in the headset.
//
// Everything is built in the headset's own space (Unity: x right, y up, z
// ahead, left-handed) under a group scaled by -1 in z, which turns it into
// three.js's right-handed space: ahead is -z, right is still +x. Triangle
// winding and mirrors stay right because three.js flips the front face of
// anything drawn with a negative scale.
//
// Not built: the painted nebula, sun, planets and glass platform (RoomVista),
// shooting stars and sound.
import * as THREE from "three";

const SKY_RADIUS = 70;
const STAR_CEILING = 0.7;
const DEFAULT_BACKGROUND = [0.012, 0.014, 0.022];
const DEFAULT_LAYER = [0.2, 0.2, 0.22];
const DEFAULT_AMBIENT = [0.22, 0.22, 0.25];
const DEFAULT_SUN = [0.9, 0.93, 1];
const DEFAULT_GLOW = [0.034, 0.045, 0.072];
const DEG = Math.PI / 180;

// ---------- small helpers ----------

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const point = (a, def) => (Array.isArray(a) && a.length === 3 ? V(a[0], a[1], a[2]) : def.clone());
const colour = (a, def) => (Array.isArray(a) && a.length === 3 ? [a[0], a[1], a[2]] : [def[0], def[1], def[2]]);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (a, b, t) => { t = clamp01(t); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; };
const scale3 = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const smooth = (from, to, x) => { const t = clamp01((x - from) / (to - from)); return t * t * (3 - 2 * t); };
const inverseLerp = (a, b, x) => (a === b ? 0 : clamp01((x - a) / (b - a)));
// Unity's Mathf.SmoothStep(0, 1, t)
const smoothStep01 = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

function grader(grade) {
  const g = grade || {};
  const exposure = g.exposure ?? 1, saturation = g.saturation ?? 1, t = colour(g.tint, [1, 1, 1]);
  if (exposure === 1 && saturation === 1 && t[0] === 1 && t[1] === 1 && t[2] === 1) return (c) => c;
  return (c) => {
    const grey = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    return [0, 1, 2].map((i) => clamp01((grey + (c[i] - grey) * saturation) * exposure * t[i]));
  };
}

// .NET's System.Random with a seed (the generator Unity's Mono uses), so the
// copies and stars come out where the headset puts them.
class NetRandom {
  constructor(seed) {
    const MBIG = 2147483647, MSEED = 161803398;
    const a = new Array(56).fill(0);
    const sub = seed === -2147483648 ? MBIG : Math.abs(seed);
    let mj = (MSEED - sub) | 0, mk = 1;   // C#'s int arithmetic wraps; |0 does the same
    a[55] = mj;
    for (let i = 1; i < 55; i++) {
      const ii = (21 * i) % 55;
      a[ii] = mk;
      mk = (mj - mk) | 0;
      if (mk < 0) mk = (mk + MBIG) | 0;
      mj = a[ii];
    }
    for (let k = 1; k < 5; k++)
      for (let i = 1; i < 56; i++) {
        a[i] = (a[i] - a[1 + ((i + 30) % 55)]) | 0;
        if (a[i] < 0) a[i] = (a[i] + MBIG) | 0;
      }
    this.a = a; this.i = 0; this.j = 21;
  }
  next() {
    const MBIG = 2147483647;
    let i = this.i + 1, j = this.j + 1;
    if (i >= 56) i = 1;
    if (j >= 56) j = 1;
    let r = (this.a[i] - this.a[j]) | 0;
    if (r === MBIG) r--;
    if (r < 0) r = (r + MBIG) | 0;
    this.a[i] = r; this.i = i; this.j = j;
    return r * (1 / MBIG);
  }
  int(max) { return Math.floor(this.next() * max); }
}

function fnv(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) h = Math.imul((h ^ text.charCodeAt(i)) >>> 0, 16777619) >>> 0;
  return h;
}

// RoomNoise: whole-number hashes, as on the headset.
const Noise = {
  mix(x, y, z, key) {
    let h = (key ^ Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f)) >>> 0;
    h ^= h >>> 16; h = Math.imul(h, 0x7feb352d) >>> 0;
    h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
  },
  key(seed, name) { return Noise.mix(fnv(name) | 0, seed | 0, 7, 0x9e3779b9); },
  fade: (t) => t * t * t * (t * (t * 6 - 15) + 10),
  slope(ix, iz, fx, fz, key) {
    const angle = (Noise.mix(ix, iz, 0, key) & 1023) * ((2 * Math.PI) / 1024);
    return Math.cos(angle) * fx + Math.sin(angle) * fz;
  },
  plane(x, z, key) {
    const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = Noise.fade(fx), w = Noise.fade(fz);
    const a = Noise.slope(ix, iz, fx, fz, key), b = Noise.slope(ix + 1, iz, fx - 1, fz, key);
    const c = Noise.slope(ix, iz + 1, fx, fz - 1, key), d = Noise.slope(ix + 1, iz + 1, fx - 1, fz - 1, key);
    return lerp(lerp(a, b, u), lerp(c, d, u), w);
  },
  hills(x, z, octaves, key) {
    let sum = 0, amp = 1;
    for (let o = 0; o < octaves; o++) {
      sum += amp * Noise.plane(x, z, (key + o * 1013) >>> 0);
      x *= 2; z *= 2; amp *= 0.5;
    }
    return sum;
  },
  value: (x, y, z, key) => (Noise.mix(x, y, z, key) & 0xffff) / 65535,
  cloud(q, key) {
    let sum = 0, amp = 1, total = 0, qx = q.x, qy = q.y, qz = q.z;
    for (let o = 0; o < 3; o++) {
      const ix = Math.floor(qx), iy = Math.floor(qy), iz = Math.floor(qz);
      const fx = Noise.fade(qx - ix), fy = Noise.fade(qy - iy), fz = Noise.fade(qz - iz);
      const k = (key + o * 7919) >>> 0, val = Noise.value;
      const x00 = lerp(val(ix, iy, iz, k), val(ix + 1, iy, iz, k), fx);
      const x10 = lerp(val(ix, iy + 1, iz, k), val(ix + 1, iy + 1, iz, k), fx);
      const x01 = lerp(val(ix, iy, iz + 1, k), val(ix + 1, iy, iz + 1, k), fx);
      const x11 = lerp(val(ix, iy + 1, iz + 1, k), val(ix + 1, iy + 1, iz + 1, k), fx);
      sum += amp * lerp(lerp(x00, x10, fy), lerp(x01, x11, fy), fz);
      total += amp;
      qx *= 2; qy *= 2; qz *= 2; amp *= 0.5;
    }
    return sum / total;
  },
};

// Stands in for Unity's Mathf.PerlinNoise (0 to 1, smooth); not the same numbers.
function perlin2(x, y) {
  return clamp01(0.5 + 0.75 * Noise.plane(x, y, 0x51ed27f3));
}

// ---------- shapes (RoomShape) ----------

class Shape {
  constructor() { this.points = []; this.normals = []; this.tones = []; this.bothSides = false; this.colours = null; this.smooth = null; }
  get triangles() { return this.normals.length; }

  triangle(a, b, c, inside, tone) {
    const centre = a.clone().add(b).add(c).divideScalar(3);
    let normal = b.clone().sub(a).cross(c.clone().sub(a));
    const away = centre.clone().sub(inside);
    if (normal.lengthSq() < 1e-12) normal = away.lengthSq() > 1e-12 ? away : V(0, 1, 0);
    else if (normal.dot(away) < 0) { const s = b; b = c; c = s; normal.negate(); }
    this.points.push(a, b, c);
    this.normals.push(normal.normalize());
    this.tones.push(tone);
  }
  quad(a, b, c, d, inside, tone) { this.triangle(a, b, c, inside, tone); this.triangle(a, c, d, inside, tone); }
  box(centre, half, tone) {
    const P = (x, y, z) => V(centre.x + x * half.x, centre.y + y * half.y, centre.z + z * half.z);
    for (let s = -1; s <= 1; s += 2) {
      this.quad(P(s, -1, -1), P(s, 1, -1), P(s, 1, 1), P(s, -1, 1), centre, tone);
      this.quad(P(-1, s, -1), P(1, s, -1), P(1, s, 1), P(-1, s, 1), centre, tone);
      this.quad(P(-1, -1, s), P(1, -1, s), P(1, 1, s), P(-1, 1, s), centre, tone);
    }
  }
  tube(sides, lowY, highY, lowX, lowZ, highX, highZ, tone) {
    const inside = V(0, (lowY + highY) / 2, 0);
    for (let i = 0; i < sides; i++) {
      const a = (i * 2 * Math.PI) / sides, b = (((i + 1) % sides) * 2 * Math.PI) / sides;
      this.quad(V(lowX * Math.cos(a), lowY, lowZ * Math.sin(a)), V(lowX * Math.cos(b), lowY, lowZ * Math.sin(b)),
        V(highX * Math.cos(b), highY, highZ * Math.sin(b)), V(highX * Math.cos(a), highY, highZ * Math.sin(a)), inside, tone);
    }
  }
  fan(sides, tip, ringY, ringX, ringZ, inside, tone) {
    for (let i = 0; i < sides; i++) {
      const a = (i * 2 * Math.PI) / sides, b = (((i + 1) % sides) * 2 * Math.PI) / sides;
      this.triangle(tip.clone(), V(ringX * Math.cos(a), ringY, ringZ * Math.sin(a)), V(ringX * Math.cos(b), ringY, ringZ * Math.sin(b)), inside, tone);
    }
  }
  face(a, b, c, na, nb, nc, ca, cb, cc, outward) {
    let normal = b.clone().sub(a).cross(c.clone().sub(a));
    if (normal.lengthSq() < 1e-14) normal = outward.lengthSq() > 1e-12 ? outward.clone() : V(0, 1, 0);
    else if (normal.dot(outward) < 0) {
      let s = b; b = c; c = s;
      s = nb; nb = nc; nc = s;
      s = cb; cb = cc; cc = s;
      normal.negate();
    }
    this.points.push(a, b, c);
    this.normals.push(normal.normalize());
    this.tones.push(1);
    if (this.smooth) this.smooth.push(na, nb, nc);
    if (this.colours) this.colours.push(ca, cb, cc);
  }
}

function layerSize(layer) {
  return point(layer.size, layer.shape === "terrain" ? V(60, 6, 60) : V(1, 1, 1));
}
const isData = (layer) => layer.shape === "mesh" || layer.shape === "tube" || layer.shape === "terrain";

function makeShape(layer, seed, keepClear) {
  const shape = new Shape();
  const size = layerSize(layer), h = size.clone().multiplyScalar(0.5);
  const n = layer.segments ?? 8, t = layer.thickness ?? 0.05;
  switch (layer.shape) {
    case "mesh": ownMesh(shape, layer); break;
    case "tube": sweep(shape, layer); break;
    case "terrain": land(shape, layer, seed, keepClear); break;
    case "box": shape.box(V(), h, 1); break;
    case "frame":
      for (let a = -1; a <= 1; a += 2)
        for (let b = -1; b <= 1; b += 2) {
          shape.box(V(0, a * h.y, b * h.z), V(h.x + t / 2, t / 2, t / 2), 1);
          shape.box(V(a * h.x, 0, b * h.z), V(t / 2, h.y + t / 2, t / 2), 1);
          shape.box(V(a * h.x, b * h.y, 0), V(t / 2, t / 2, h.z + t / 2), 1);
        }
      break;
    case "cylinder":
      shape.tube(n, -h.y, h.y, h.x, h.z, h.x, h.z, 1);
      shape.fan(n, V(0, h.y, 0), h.y, h.x, h.z, V(), 1);
      shape.fan(n, V(0, -h.y, 0), -h.y, h.x, h.z, V(), 1);
      break;
    case "cone":
      shape.fan(n, V(0, h.y, 0), -h.y, h.x, h.z, V(), 1);
      shape.fan(n, V(0, -h.y, 0), -h.y, h.x, h.z, V(), 1);
      break;
    case "ball": {
      const stacks = Math.max(2, Math.floor(n / 2));
      for (let s = 0; s < stacks; s++) {
        const low = Math.PI * (s / stacks - 0.5), high = Math.PI * ((s + 1) / stacks - 0.5);
        shape.tube(n, h.y * Math.sin(low), h.y * Math.sin(high), h.x * Math.cos(low), h.z * Math.cos(low), h.x * Math.cos(high), h.z * Math.cos(high), 1);
      }
      break;
    }
    case "crystal": {
      const top = V(0, h.y, 0), around = [V(h.x, 0, 0), V(0, 0, h.z), V(-h.x, 0, 0), V(0, 0, -h.z)];
      for (let i = 0; i < 4; i++) {
        shape.triangle(top.clone(), around[i].clone(), around[(i + 1) % 4].clone(), V(), 1);
        shape.triangle(top.clone().negate(), around[i].clone(), around[(i + 1) % 4].clone(), V(), 1);
      }
      break;
    }
    case "ring": {
      const section = (i) => {
        const angle = ((i % n) * 2 * Math.PI) / n;
        const ox = Math.cos(angle), oy = Math.sin(angle);
        const cx = h.x * ox, cy = h.y * oy, ax = ox * (t / 2), ay = oy * (t / 2), d = t / 2;
        return [V(cx - ax, cy - ay, -d), V(cx + ax, cy + ay, -d), V(cx + ax, cy + ay, d), V(cx - ax, cy - ay, d)];
      };
      for (let i = 0; i < n; i++) {
        const a = section(i), b = section(i + 1);
        const inside = V();
        for (const p of [...a, ...b]) inside.add(p);
        inside.divideScalar(8);
        for (let s = 0; s < 4; s++) shape.quad(a[s].clone(), a[(s + 1) % 4].clone(), b[(s + 1) % 4].clone(), b[s].clone(), inside, 1);
      }
      break;
    }
    case "card":
      shape.bothSides = true;
      shape.quad(V(-h.x, -h.y, 0), V(-h.x, h.y, 0), V(h.x, h.y, 0), V(h.x, -h.y, 0), V(0, 0, 1), 1);
      break;
    case "blade":
      shape.bothSides = true;
      shape.triangle(V(-h.x, -h.y, 0), V(0, h.y, 0), V(h.x, -h.y, 0), V(0, 0, 1), 1);
      break;
    case "tree": {
      const sides = 8, foot = -h.y, height = h.y * 2;
      shape.tube(sides, foot, foot + 0.3 * height, 0.16 * h.x, 0.16 * h.z, 0.12 * h.x, 0.12 * h.z, 0.45);
      const lowBase = V(0, foot + 0.2 * height, 0), lowIn = lowBase.clone().add(V(0, 0.1 * height, 0));
      shape.fan(sides, V(0, foot + 0.72 * height, 0), lowBase.y, h.x, h.z, lowIn, 1);
      shape.fan(sides, lowBase, lowBase.y, h.x, h.z, lowIn, 0.7);
      const highBase = V(0, foot + 0.5 * height, 0), highIn = highBase.clone().add(V(0, 0.1 * height, 0));
      shape.fan(sides, V(0, h.y, 0), highBase.y, 0.7 * h.x, 0.7 * h.z, highIn, 1);
      shape.fan(sides, highBase, highBase.y, 0.7 * h.x, 0.7 * h.z, highIn, 0.7);
      break;
    }
  }
  return shape;
}

function ownMesh(shape, layer) {
  const m = layer.mesh || {};
  const v = m.vertices, tri = m.triangles, c = m.colors;
  if (!v || !tri) return;
  const n = Math.floor(v.length / 3), s = layerSize(layer), middle = V();
  const p = [];
  for (let i = 0; i < n; i++) { p.push(V(v[3 * i] * s.x, v[3 * i + 1] * s.y, v[3 * i + 2] * s.z)); middle.add(p[i]); }
  if (n > 0) middle.divideScalar(n);
  const coloured = Array.isArray(c) && c.length === v.length;
  if (coloured) shape.colours = [];
  if (m.smooth) shape.smooth = [];
  const order = tri.slice(), faces = Math.floor(tri.length / 3), faceNormals = [], sums = p.map(() => V());
  for (let f = 0; f < faces; f++) {
    const a = order[3 * f], b = order[3 * f + 1], d = order[3 * f + 2];
    const normal = p[b].clone().sub(p[a]).cross(p[d].clone().sub(p[a]));
    const away = p[a].clone().add(p[b]).add(p[d]).divideScalar(3).sub(middle);
    if (normal.dot(away) < -1e-6 * normal.length() * away.length()) { order[3 * f + 1] = d; order[3 * f + 2] = b; normal.negate(); }
    faceNormals.push(normal);
    sums[order[3 * f]].add(normal); sums[order[3 * f + 1]].add(normal); sums[order[3 * f + 2]].add(normal);
  }
  const N = (i) => (sums[i].lengthSq() > 1e-14 ? sums[i].clone().normalize() : V(0, 1, 0));
  const C = (i) => (coloured ? [c[3 * i], c[3 * i + 1], c[3 * i + 2]] : [1, 1, 1]);
  for (let f = 0; f < faces; f++) {
    const a = order[3 * f], b = order[3 * f + 1], d = order[3 * f + 2];
    shape.face(p[a].clone(), p[b].clone(), p[d].clone(), N(a), N(b), N(d), C(a), C(b), C(d), faceNormals[f]);
  }
}

export function tubeCurve(path, closed, steps) {
  const out = [];
  const n = path ? Math.floor(path.length / 3) : 0;
  if (n < 2 || steps < 1) return out;
  const At = (i) => V(path[3 * i], path[3 * i + 1], path[3 * i + 2]);
  const Get = (i) => {
    if (closed) return At(((i % n) + n) % n);
    if (i < 0) return At(0).multiplyScalar(2).sub(At(1));
    if (i >= n) return At(n - 1).multiplyScalar(2).sub(At(n - 2));
    return At(i);
  };
  const spans = closed ? n : n - 1;
  for (let s = 0; s < spans; s++) {
    const p0 = Get(s - 1), p1 = Get(s), p2 = Get(s + 1), p3 = Get(s + 2);
    const last = !closed && s === spans - 1 ? steps : steps - 1;
    for (let k = 0; k <= last; k++) out.push(catmullRom(p0, p1, p2, p3, k / steps));
  }
  return out;
}

function catmullRom(p0, p1, p2, p3, u) {
  const gap = (a, b) => Math.max(1e-4, Math.sqrt(b.distanceTo(a)));
  const t1 = gap(p0, p1), t2 = t1 + gap(p1, p2), t3 = t2 + gap(p2, p3);
  const t = t1 + (t2 - t1) * u;
  const M = (a, b, ta, tb) => a.clone().multiplyScalar((tb - t) / (tb - ta)).add(b.clone().multiplyScalar((t - ta) / (tb - ta)));
  const a1 = M(p0, p1, 0, t1), a2 = M(p1, p2, t1, t2), a3 = M(p2, p3, t2, t3);
  const b1 = M(a1, a2, 0, t2), b2 = M(a2, a3, t1, t3);
  return M(b1, b2, t1, t2);
}

function signedAngle(from, to, axis) {
  const d = from.length() * to.length();
  if (d < 1e-15) return 0;
  const angle = Math.acos(Math.min(1, Math.max(-1, from.dot(to) / d))) / DEG;
  return from.clone().cross(to).dot(axis) < 0 ? -angle : angle;
}

function sweep(shape, layer) {
  const tube = { radius: 0.1, width: 1, ribbon: false, steps: 6, closed: false, taper: 0, ...(layer.tube || {}) };
  const c = tubeCurve(tube.path, tube.closed, tube.steps);
  const m = c.length;
  if (m < 2) return;
  const s = layerSize(layer);
  for (const q of c) q.multiply(s);
  const closed = tube.closed;
  const along = [];
  for (let i = 0; i < m; i++) {
    const before = closed ? c[(i - 1 + m) % m] : c[Math.max(0, i - 1)];
    const after = closed ? c[(i + 1) % m] : c[Math.min(m - 1, i + 1)];
    const d = after.clone().sub(before);
    along.push(d.lengthSq() > 1e-12 ? d.normalize() : i > 0 ? along[i - 1].clone() : V(0, 0, 1));
  }
  const across = (tangent) => {
    let x = V(0, 1, 0).cross(tangent);
    if (x.lengthSq() < 1e-6) x = V(1, 0, 0).cross(tangent);
    return x.normalize();
  };
  const side = [across(along[0])];
  for (let i = 1; i < m; i++) {
    const x = side[i - 1].clone().sub(along[i].clone().multiplyScalar(side[i - 1].dot(along[i])));
    side.push(x.lengthSq() > 1e-8 ? x.normalize() : across(along[i]));
  }
  if (closed) {
    const end = side[m - 1].clone().sub(along[0].clone().multiplyScalar(side[m - 1].dot(along[0])));
    const twist = signedAngle(side[0], end, along[0]);
    for (let i = 1; i < m; i++) side[i].applyQuaternion(new THREE.Quaternion().setFromAxisAngle(along[i], (-twist * i / m) * DEG));
  }
  const up = along.map((a, i) => a.clone().cross(side[i]).normalize());
  const first = colour(layer.color, DEFAULT_LAYER), second = colour(layer.color2, first);
  const tint = [], reach = [];
  const thick = tube.ribbon ? tube.width / 2 : tube.radius;
  for (let i = 0; i < m; i++) {
    const u = closed ? i / m : i / (m - 1);
    tint.push(mix(first, second, u));
    reach.push(thick * (1 - tube.taper * u));
  }
  shape.colours = [];
  shape.smooth = [];
  const spans = closed ? m : m - 1;
  if (tube.ribbon) {
    shape.bothSides = true;
    for (let i = 0; i < spans; i++) {
      const j = (i + 1) % m;
      const li = c[i].clone().addScaledVector(side[i], -reach[i]), ri = c[i].clone().addScaledVector(side[i], reach[i]);
      const lj = c[j].clone().addScaledVector(side[j], -reach[j]), rj = c[j].clone().addScaledVector(side[j], reach[j]);
      const out = up[i].clone().add(up[j]);
      shape.face(li, ri, rj.clone(), up[i], up[i], up[j], tint[i], tint[i], tint[j], out);
      shape.face(li.clone(), rj, lj, up[i], up[j], up[j], tint[i], tint[j], tint[j], out);
    }
    return;
  }
  const sides = layer.segments ?? 8;
  const Out = (i, k) => {
    const angle = ((k % sides) * 2 * Math.PI) / sides;
    return side[i].clone().multiplyScalar(Math.cos(angle)).addScaledVector(up[i], Math.sin(angle));
  };
  for (let i = 0; i < spans; i++) {
    const j = (i + 1) % m;
    for (let k = 0; k < sides; k++) {
      const na = Out(i, k), nb = Out(i, k + 1), nc = Out(j, k + 1), nd = Out(j, k);
      const a = c[i].clone().addScaledVector(na, reach[i]), b = c[i].clone().addScaledVector(nb, reach[i]);
      const cc = c[j].clone().addScaledVector(nc, reach[j]), d = c[j].clone().addScaledVector(nd, reach[j]);
      const out = na.clone().add(nb).add(nc).add(nd);
      shape.face(a, b, cc, na, nb, nc, tint[i], tint[i], tint[j], out);
      shape.face(a.clone(), cc.clone(), d, na, nc, nd, tint[i], tint[j], tint[j], out);
    }
  }
  if (closed) return;
  for (const i of [0, m - 1]) {
    const outward = i === 0 ? along[0].clone().negate() : along[m - 1].clone();
    for (let k = 0; k < sides; k++)
      shape.face(c[i].clone(), c[i].clone().addScaledVector(Out(i, k), reach[i]), c[i].clone().addScaledVector(Out(i, k + 1), reach[i]), outward, outward, outward, tint[i], tint[i], tint[i], outward);
  }
}

function byHeight(stops, height) {
  const C = (s) => colour(s.color, [0.5, 0.5, 0.5]);
  if (height <= stops[0].at) return C(stops[0]);
  for (let i = 1; i < stops.length; i++)
    if (height <= stops[i].at) return mix(C(stops[i - 1]), C(stops[i]), (height - stops[i - 1].at) / (stops[i].at - stops[i - 1].at));
  return C(stops[stops.length - 1]);
}

function land(shape, layer, seed, keepClear) {
  const t = { resolution: 32, octaves: 4, scale: 20, ridges: 0, terraces: 0, bowl: 0, colors: [], ...(layer.terrain || {}) };
  const s = layerSize(layer);
  const rings = t.resolution, spokes = 4 * rings, count = 1 + rings * spokes;
  const Vi = (ring, spoke) => (ring === 0 ? 0 : 1 + (ring - 1) * spokes + (spoke % spokes));
  const key = Noise.key(seed, layer.name);
  const home = point(layer.layout && layer.layout.center, V());
  const p = [], raw = [], out = [];
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < count; i++) {
    let r = 0, angle = 0;
    if (i > 0) {
      const ring = Math.floor((i - 1) / spokes) + 1, spoke = (i - 1) % spokes;
      r = Math.pow(ring / rings, 1.4);
      angle = (spoke * 2 * Math.PI) / spokes;
    }
    p.push(V((s.x / 2) * r * Math.cos(angle), 0, (s.z / 2) * r * Math.sin(angle)));
    out.push(r);
    raw.push(Noise.hills(p[i].x / t.scale, p[i].z / t.scale, t.octaves, key));
    low = Math.min(low, raw[i]); high = Math.max(high, raw[i]);
  }
  for (let i = 0; i < count; i++) {
    let h = high > low ? (raw[i] - low) / (high - low) : 0;
    h = lerp(h, 1 - Math.abs(2 * h - 1), t.ridges);
    h = lerp(h, smooth(0.2, 1, out[i]) * (0.55 + 0.45 * h), t.bowl);
    if (t.terraces > 0) { const x = h * t.terraces, step = Math.floor(x); h = (step + smooth(0.7, 1, x - step)) / t.terraces; }
    if (keepClear > 0) h *= smooth(keepClear + 0.5, keepClear + 4, Math.hypot(home.x + p[i].x, home.z + p[i].z));
    p[i].y = h * s.y;
  }
  const faces = [];
  for (let k = 0; k < spokes; k++) faces.push(0, Vi(1, k), Vi(1, k + 1));
  for (let ring = 1; ring < rings; ring++)
    for (let k = 0; k < spokes; k++) faces.push(Vi(ring, k), Vi(ring, k + 1), Vi(ring + 1, k + 1), Vi(ring, k), Vi(ring + 1, k + 1), Vi(ring + 1, k));
  const sums = p.map(() => V());
  for (let f = 0; f < faces.length; f += 3) {
    const nrm = p[faces[f + 1]].clone().sub(p[faces[f]]).cross(p[faces[f + 2]].clone().sub(p[faces[f]]));
    if (nrm.y < 0) nrm.negate();
    sums[faces[f]].add(nrm); sums[faces[f + 1]].add(nrm); sums[faces[f + 2]].add(nrm);
  }
  const first = colour(layer.color, DEFAULT_LAYER), second = colour(layer.color2, first);
  const cliffs = Array.isArray(t.cliffColor) && t.cliffColor.length === 3;
  const cliff = colour(t.cliffColor, first);
  const shade = [], nrm = [];
  for (let i = 0; i < count; i++) {
    nrm.push(sums[i].lengthSq() > 1e-14 ? sums[i].clone().normalize() : V(0, 1, 0));
    const height = s.y > 0 ? p[i].y / s.y : 0;
    let c = t.colors.length > 0 ? byHeight(t.colors, height) : mix(first, second, height);
    if (cliffs) c = mix(c, cliff, smooth(0.3, 0.6, 1 - nrm[i].y));
    shade.push(c);
  }
  shape.colours = [];
  shape.smooth = [];
  for (let f = 0; f < faces.length; f += 3) {
    const a = faces[f], b = faces[f + 1], d = faces[f + 2];
    shape.face(p[a].clone(), p[b].clone(), p[d].clone(), nrm[a], nrm[b], nrm[d], shade[a], shade[b], shade[d], V(0, 1, 0));
  }
}

function patternValues(shape, layer, seed) {
  const pattern = layer.pattern;
  if (!pattern || !pattern.type || pattern.type === "none") return null;
  const axis = pattern.axis === "x" ? "x" : pattern.axis === "z" ? "z" : "y";
  const sc = Math.max(0.05, pattern.scale ?? 1);
  const values = new Array(shape.points.length);
  const key = Noise.key(seed, layer.name + "/pattern");
  let lowest = Infinity, highest = -Infinity;
  for (const q of shape.points) { lowest = Math.min(lowest, q[axis]); highest = Math.max(highest, q[axis]); }
  const perPoint = layer.shape === "terrain";
  const rep = (x) => x - Math.floor(x);
  for (let t = 0; t < shape.triangles; t++) {
    const centre = shape.points[3 * t].clone().add(shape.points[3 * t + 1]).add(shape.points[3 * t + 2]).divideScalar(3 * sc);
    for (let k = 0; k < 3; k++) {
      const q = shape.points[3 * t + k].clone().divideScalar(sc);
      const m = perPoint ? q : centre;
      let value;
      switch (pattern.type) {
        case "stripes": value = rep(m[axis]) < 0.5 ? 0 : 1; break;
        case "checker": value = ((Math.floor(m.x) + Math.floor(m.y) + Math.floor(m.z)) & 1) === 0 ? 0 : 1; break;
        case "rings": {
          const across = axis === "x" ? Math.hypot(m.y, m.z) : axis === "y" ? Math.hypot(m.x, m.z) : Math.hypot(m.x, m.y);
          value = rep(across) < 0.5 ? 0 : 1;
          break;
        }
        case "noise": value = smooth(0.3, 0.7, Noise.cloud(q, key)); break;
        default: value = highest > lowest ? (shape.points[3 * t + k][axis] - lowest) / (highest - lowest) : 0;
      }
      values[3 * t + k] = value;
    }
  }
  return values;
}

// ---------- where the copies go (RoomCopy.Place) ----------

function placeCopies(layer, seed) {
  const layout = { type: "single", number: 12, radius: 8, innerRadius: 0, bearingDeg: 0, arcDeg: 360, faceCenter: true, ...(layer.layout || {}) };
  const jitter = { yawDeg: 0, tiltDeg: 0, scaleMin: 1, scaleMax: 1, ...(layer.jitter || {}) };
  const random = new NetRandom((seed ^ (fnv(layer.name) | 0)) | 0);
  const next = () => random.next();
  const centre = point(layout.center, V());
  const step = point(layout.spacing, V(2, 2, 2));
  const shake = point(jitter.position, V());
  const height = layerSize(layer).y;
  const standing = !isData(layer);
  const copies = [];
  const yAxis = V(0, 1, 0), xAxis = V(1, 0, 0);
  const add = (position, rotation, onItsBase) => {
    position = position.clone().add(V((next() * 2 - 1) * shake.x, (next() * 2 - 1) * shake.y, (next() * 2 - 1) * shake.z));
    rotation = new THREE.Quaternion().setFromAxisAngle(yAxis, (next() * 2 - 1) * jitter.yawDeg * DEG).multiply(rotation);
    const tilt = next() * jitter.tiltDeg, towards = next() * 360;
    const tiltAxis = xAxis.clone().applyAxisAngle(yAxis, towards * DEG);
    rotation = new THREE.Quaternion().setFromAxisAngle(tiltAxis, tilt * DEG).multiply(rotation);
    const scale = lerp(jitter.scaleMin, jitter.scaleMax, next());
    if (onItsBase) position.y += (height * scale) / 2;
    copies.push({ position, rotation, scale, mix: next() });
  };
  const yaw = (deg) => new THREE.Quaternion().setFromAxisAngle(yAxis, deg * DEG);
  switch (layout.type) {
    case "grid": {
      const count = layout.count || [1, 1, 1];
      for (let x = 0; x < count[0]; x++)
        for (let y = 0; y < count[1]; y++)
          for (let z = 0; z < count[2]; z++)
            add(centre.clone().add(V((x - (count[0] - 1) / 2) * step.x, (y - (count[1] - 1) / 2) * step.y, (z - (count[2] - 1) / 2) * step.z)), new THREE.Quaternion(), false);
      break;
    }
    case "ring":
      for (let i = 0; i < layout.number; i++) {
        const along = layout.arcDeg >= 360 ? i / layout.number - 0.5 : layout.number === 1 ? 0 : i / (layout.number - 1) - 0.5;
        const bearing = layout.bearingDeg + along * layout.arcDeg;
        const out = V(Math.sin(bearing * DEG), 0, Math.cos(bearing * DEG));
        add(centre.clone().addScaledVector(out, layout.radius), layout.faceCenter ? yaw(bearing + 180) : new THREE.Quaternion(), standing);
      }
      break;
    case "scatter":
      for (let i = 0; i < layout.number; i++) {
        const distance = Math.sqrt(lerp(layout.innerRadius * layout.innerRadius, layout.radius * layout.radius, next()));
        const b = next() * 360;
        const out = V(Math.sin(b * DEG), 0, Math.cos(b * DEG));
        add(centre.clone().addScaledVector(out, distance), new THREE.Quaternion(), standing);
      }
      break;
    default:
      add(centre, new THREE.Quaternion(), false);
  }
  return copies;
}

// ---------- a layer's triangles, lit and hazed once (RoomBody.Layer) ----------

function makeHaze(recipe, grade) {
  const h = recipe.haze || {};
  const amount = h.amount ?? 0, start = h.start ?? 20, end = h.end ?? 60;
  const c = grade(colour(h.color, colour(recipe.background, DEFAULT_BACKGROUND)));
  const fade = (p) => (amount <= 0 ? 0 : amount * smoothStep01(inverseLerp(start, end, p.length())));
  return {
    fade,
    at(col, p, adds) {
      const f = fade(p);
      if (f > 0) col = adds ? scale3(col, 1 - f) : mix(col, c, f);
      return col;
    },
  };
}

function unmoved(layer) {
  const centre = point(layer.layout && layer.layout.center, V());
  for (const m of layer.motion || []) {
    if (m.type === "drift") return false;
    if (m.type === "rotate" && (Math.abs(point(m.axis, V(0, 1, 0)).normalize().y) < 0.999 || Math.hypot(centre.x, centre.z) > 1e-3)) return false;
  }
  return true;
}

function nearest(a, b, c) {
  const side = (p, q) => (q.x - p.x) * (0 - p.y) - (q.y - p.y) * (0 - p.x);
  const s1 = side(a, b), s2 = side(b, c), s3 = side(c, a);
  if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) return 0;
  const edge = (p, q) => {
    const dx = q.x - p.x, dy = q.y - p.y, l = dx * dx + dy * dy;
    const t = l > 1e-12 ? clamp01((-p.x * dx - p.y * dy) / l) : 0;
    return Math.hypot(p.x + dx * t, p.y + dy * t);
  };
  return Math.min(edge(a, b), edge(b, c), edge(c, a));
}

function intrudes(placed, keepClear) {
  for (let i = 0; i + 2 < placed.length; i += 3) {
    const a = placed[i], b = placed[i + 1], c = placed[i + 2];
    if (Math.max(a.y, b.y, c.y) <= -0.5 || Math.min(a.y, b.y, c.y) >= 3.5) continue;
    if (nearest({ x: a.x, y: a.z }, { x: b.x, y: b.z }, { x: c.x, y: c.z }) < keepClear) return true;
  }
  return false;
}

function inClearSpace(keepClear, layer, copy, centre, middle, footprint, tall, layoutCentre) {
  const reachUp = tall * copy.scale;
  let low = centre.y - reachUp, high = centre.y + reachUp, clear = keepClear, turning = false;
  for (const m of layer.motion || []) {
    const axis = point(m.axis, V(0, 1, 0)).normalize();
    if (m.type === "drift") {
      clear += (m.amount ?? 0) * Math.hypot(axis.x, axis.z);
      if (axis.y > 0) high += (m.amount ?? 0) * axis.y; else low += (m.amount ?? 0) * axis.y;
    } else if (m.type === "rotate") turning = true;
  }
  if (turning) {
    const diagonal = Math.hypot(footprint.x, footprint.y) * copy.scale;
    const arm = centre.distanceTo(layoutCentre);
    let near = Math.abs(Math.hypot(layoutCentre.x, layoutCentre.z) - Math.hypot(centre.x - layoutCentre.x, centre.z - layoutCentre.z));
    let upright = true;
    for (const m of layer.motion || []) if (m.type === "rotate" && Math.abs(point(m.axis, V(0, 1, 0)).normalize().y) < 0.999) upright = false;
    if (!upright) {
      near = Math.max(0, Math.hypot(layoutCentre.x, layoutCentre.z) - arm);
      low = layoutCentre.y - arm - reachUp;
      high = layoutCentre.y + arm + reachUp;
    }
    return high > -0.5 && low < 3.5 && near - diagonal < clear;
  }
  if (!(high > -0.5 && low < 3.5)) return false;
  const local = middle.clone().sub(copy.position).applyQuaternion(copy.rotation.clone().invert());
  const dx = Math.max(0, Math.abs(local.x) - footprint.x * copy.scale);
  const dz = Math.max(0, Math.abs(local.z) - footprint.y * copy.scale);
  return dx * dx + dz * dz < clear * clear;
}

function layerExtent(layer, shape) {
  const s = layerSize(layer);
  if (layer.shape === "terrain") return V(s.x / 2, s.y, s.z / 2);
  if (layer.shape === "mesh" || layer.shape === "tube") {
    // Measured from what was built, about the copy's own [0, 0, 0].
    const most = V();
    for (const q of shape.points) most.max(V(Math.abs(q.x), Math.abs(q.y), Math.abs(q.z)));
    return most;
  }
  return s.clone().multiplyScalar(0.5);
}

function buildLayer(recipe, layer, grade, lights) {
  const seed = recipe.seed ?? 4477, keepClear = recipe.keepClear ?? 3.5;
  const shape = makeShape(layer, seed, keepClear);
  const copies = placeCopies(layer, seed);
  const adds = layer.blend === "add";
  const shading = layer.shading || "shaded";
  const lit = shading === "lit" && !adds;
  const shaded = shading !== "flat" && !adds;
  const first = colour(layer.color, DEFAULT_LAYER), second = colour(layer.color2, first);
  const ambient = lights.ambient, sun = lights.sunColour, toSun = lights.toSun;
  const haze = makeHaze(recipe, grade);
  const size = layerSize(layer);
  const extra = layer.shape === "frame" || layer.shape === "ring" ? (layer.thickness ?? 0.05) / 2 : 0;
  let footprint = { x: size.x / 2 + extra, y: (layer.shape === "ring" || layer.shape === "card" || layer.shape === "blade" ? 0 : size.z / 2) + extra };
  let tall = size.y / 2 + extra;
  if (isData(layer)) { const e = layerExtent(layer, shape); footprint = { x: e.x, y: e.z }; tall = e.y; }
  const terrain = layer.shape === "terrain";
  const exact = isData(layer) && !terrain && unmoved(layer);
  const mirror = { axes: "", dim: 0.6, ...(layer.mirror || {}) };
  const mirrorAt = point(mirror.at, V());
  const layoutCentre = point(layer.layout && layer.layout.center, V());
  const images = 1 << mirror.axes.length;
  const corners = shape.points.length;
  const patterned = patternValues(shape, layer, seed);
  const pat = layer.pattern || {};
  const ownFirst = Array.isArray(pat.color) && pat.color.length === 3, ownSecond = Array.isArray(pat.color2) && pat.color2.length === 3;
  const colours = new Array(corners), plain = new Array(corners), placed = new Array(corners);
  const pos = [], col = [], nrm = [], lightable = [];
  const both = shape.bothSides || layer.shape === "card" || layer.shape === "blade" || layer.shape === "mesh" || (layer.shape === "tube" && layer.tube && layer.tube.ribbon);
  const rotatedNormal = V();
  for (const copy of copies) {
    const own = mix(first, second, copy.mix);
    for (let i = 0; i < corners; i++) {
      const t = Math.floor(i / 3);
      let c = scale3(shape.colours ? shape.colours[i] : own, shape.tones[t]);
      if (patterned) {
        const one = ownFirst ? pat.color : c;
        const two = ownSecond ? pat.color2 : scale3(one, 0.45);
        c = mix(one, two, patterned[i]);
      }
      plain[i] = grade(c);
      if (shaded) {
        rotatedNormal.copy(shape.smooth ? shape.smooth[i] : shape.normals[t]).applyQuaternion(copy.rotation);
        let facing = rotatedNormal.dot(toSun);
        facing = shape.bothSides ? Math.abs(facing) : Math.max(0, facing);
        c = [c[0] * (ambient[0] + sun[0] * facing), c[1] * (ambient[1] + sun[1] * facing), c[2] * (ambient[2] + sun[2] * facing)];
      }
      colours[i] = grade(c);
    }
    for (let image = 0; image < images; image++) {
      const flip = [1, 1, 1];
      let reflections = 0;
      for (let a = 0; a < mirror.axes.length; a++) {
        if ((image & (1 << a)) === 0) continue;
        reflections++;
        const ax = mirror.axes[a];
        if (ax === "x") flip[0] = -1; else if (ax === "y") flip[1] = -1; else flip[2] = -1;
      }
      const reflect = (p) => V(flip[0] < 0 ? 2 * mirrorAt.x - p.x : p.x, flip[1] < 0 ? 2 * mirrorAt.y - p.y : p.y, flip[2] < 0 ? 2 * mirrorAt.z - p.z : p.z);
      const centre = reflect(copy.position);
      if (!terrain && !exact && inClearSpace(keepClear, layer, copy, centre, reflect(V(0, centre.y, 0)), footprint, tall, layoutCentre)) continue;
      for (let i = 0; i < corners; i++) {
        const p = reflect(shape.points[i].clone().multiplyScalar(copy.scale).applyQuaternion(copy.rotation).add(copy.position));
        if (terrain && p.x * p.x + p.z * p.z < (keepClear + 0.5) * (keepClear + 0.5)) p.y = Math.min(p.y, 0);
        placed[i] = p;
      }
      if (exact && intrudes(placed, keepClear)) continue;
      const dim = Math.pow(mirror.dim, reflections);
      const turned = reflections % 2 === 1;
      for (let t = 0; t < shape.triangles; t++) {
        let ia = 3 * t, ib = 3 * t + 1, ic = 3 * t + 2;
        if (turned) { const s = ib; ib = ic; ic = s; }
        for (const i of [ia, ib, ic]) {
          const p = placed[i];
          pos.push(p.x, p.y, p.z);
          const cc = haze.at(reflections === 0 ? colours[i] : scale3(colours[i], dim), p, adds);
          col.push(cc[0], cc[1], cc[2]);
          if (!lit) continue;
          const n = (shape.smooth ? shape.smooth[i] : shape.normals[t]).clone().applyQuaternion(copy.rotation);
          nrm.push(n.x * flip[0], n.y * flip[1], n.z * flip[2]);
          const l = scale3(reflections === 0 ? plain[i] : scale3(plain[i], dim), 1 - haze.fade(p));
          lightable.push(l[0], l[1], l[2]);
        }
      }
    }
  }
  return { pos, col, nrm: lit ? nrm : null, lightable: lit ? lightable : null, adds, both, triangles: pos.length / 9 };
}

function buildGround(recipe, grade) {
  const g = { type: "none", radius: 30, patchiness: 0, spacing: 1, lineWidth: 0.02, ...(recipe.ground || {}) };
  const haze = makeHaze(recipe, grade);
  const background = colour(recipe.background, DEFAULT_BACKGROUND);
  const base = grade(colour(g.color, [0.03, 0.03, 0.035]));
  const edge = grade(colour(g.edgeColor, background));
  const line = grade(colour(g.lineColor, [0.1, 0.12, 0.16]));
  const offset = ((recipe.seed ?? 4477) % 1000) * 0.137 + 3.1;
  const pos = [], col = [], nrm = [], lightable = [];
  const lit = ((recipe.lights || {}).points || []).length > 0 && g.type === "disc";
  if (g.type === "disc") {
    const RINGS = 20, SIDES = 48;
    const R = (ring) => g.radius * Math.pow(ring / RINGS, 1.6);
    const At = (ring, side) => { const a = ((side % SIDES) * 2 * Math.PI) / SIDES; return V(Math.cos(a) * R(ring), 0, Math.sin(a) * R(ring)); };
    const plainAt = (p) => {
      const out = p.length() / g.radius;
      let c = mix(base, edge, out * out);
      if (g.patchiness > 0) {
        const n = perlin2(p.x * 0.33 + offset, p.z * 0.33 + offset) * 0.65 + perlin2(p.x * 1.1 - offset, p.z * 1.1 + offset * 0.5) * 0.35;
        c = scale3(c, 1 + g.patchiness * (n - 0.5) * 1.2 * (1 - out * out));
      }
      return c;
    };
    const corner = (p) => {
      const c = plainAt(p);
      const h = haze.at(c, p, false);
      pos.push(p.x, p.y, p.z); col.push(h[0], h[1], h[2]);
      if (lit) { nrm.push(0, 1, 0); const l = scale3(c, 3 * (1 - haze.fade(p))); lightable.push(l[0], l[1], l[2]); }
    };
    for (let ring = 0; ring < RINGS; ring++)
      for (let side = 0; side < SIDES; side++) {
        const a = At(ring, side), b = At(ring + 1, side), c = At(ring + 1, side + 1), d = At(ring, side + 1);
        corner(a); corner(c); corner(b);
        if (ring === 0) continue;
        corner(a); corner(d); corner(c);
      }
  } else if (g.type === "grid") {
    const half = g.lineWidth / 2, lines = Math.floor(g.radius / g.spacing), LIFT = 0.002, STEP = 4;
    const C = (p) => { const out = p.length() / g.radius; return haze.at(mix(line, edge, out * out * out), p, false); };
    for (let axis = 0; axis < 2; axis++)
      for (let i = -lines; i <= lines; i++) {
        const across = i * g.spacing, reach = Math.sqrt(Math.max(0, g.radius * g.radius - across * across));
        const steps = Math.max(1, Math.ceil((2 * reach) / STEP));
        for (let s = 0; s < steps; s++) {
          const from = lerp(-reach, reach, s / steps), to = lerp(-reach, reach, (s + 1) / steps);
          const P = (along, sd) => (axis === 0 ? V(along, LIFT, across + sd) : V(across + sd, LIFT, along));
          const a = P(from, -half), b = P(from, half), c = P(to, half), d = P(to, -half);
          for (const q of [a, b, c, a, c, d]) { const h = C(q); pos.push(q.x, q.y, q.z); col.push(h[0], h[1], h[2]); }
        }
      }
  } else return null;
  return { pos, col, nrm: lit ? nrm : null, lightable: lit ? lightable : null, adds: false, both: true, triangles: pos.length / 9 };
}

// ---------- materials ----------

// Shared by every room material: how the room is arriving, and the point lights.
export const shared = {
  arrive: { value: new THREE.Vector4(0, 0, 0, 0) },
  lightPos: { value: [new THREE.Vector4(0, -1000, 0, 1), new THREE.Vector4(0, -1000, 0, 1)] },
  lightCol: { value: [new THREE.Vector3(), new THREE.Vector3()] },
  pixelScale: { value: 500 },   // pixels per metre at 1 m: for points
};

const GLSL_COMMON = /* glsl */ `
  uniform vec4 uArrive;
  vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
  float arriveEdge(vec3 place) {
    // Arriving (RoomArrive.cs): what is not reached yet is not drawn; the edge is bright.
    vec2 away = vec2(length(place.xz), place.y + 4.0);
    float edge = 0.0;
    if (uArrive.y > 0.0) { if (away.x > uArrive.y) discard; edge = max(edge, smoothstep(uArrive.y - 1.5, uArrive.y, away.x)); }
    if (uArrive.z > 0.0) { if (away.y > uArrive.z) discard; edge = max(edge, smoothstep(uArrive.z - 0.6, uArrive.z, away.y)); }
    return edge;
  }
`;

function roomMaterial(lit, adds, both) {
  const vertex = /* glsl */ `
    attribute vec3 color;
    ${lit ? "attribute vec3 lightable; uniform vec4 uLightPos[2]; uniform vec3 uLightCol[2];" : ""}
    varying vec3 vColor;
    varying vec3 vPlace;
    ${lit ? "varying vec3 vAdded;" : ""}
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vPlace = vec3(world.x, world.y, -world.z);       // back in the headset's space
      vColor = color;
      ${lit ? `
      vec3 facing = normalize(mat3(modelMatrix) * normal);
      facing.z = -facing.z;
      vec3 light = vec3(0.0);
      for (int i = 0; i < 2; i++) {
        vec3 to = uLightPos[i].xyz - vPlace;
        float far = max(length(to), 0.0001);
        float reach = max(uLightPos[i].w, 0.0001);
        float near = clamp(1.0 - (far * far) / (reach * reach), 0.0, 1.0);
        light += uLightCol[i] * (near * near * clamp(dot(facing, to / far), 0.0, 1.0));
      }
      vAdded = lightable * light;` : ""}
      gl_Position = projectionMatrix * viewMatrix * world;
    }`;
  const fragment = /* glsl */ `
    ${GLSL_COMMON}
    uniform vec3 uTint;
    varying vec3 vColor;
    varying vec3 vPlace;
    ${lit ? "varying vec3 vAdded;" : ""}
    void main() {
      float edge = arriveEdge(vPlace);
      vec3 c = ${lit ? "clamp(vColor + vAdded, 0.0, 1.0)" : "vColor"};
      vec3 seen = clamp(c * uTint * (1.0 - uArrive.x) * (1.0 + 3.0 * edge), 0.0, 1.0);
      gl_FragColor = vec4(toLinear(seen), 1.0);
      #include <colorspace_fragment>
    }`;
  const uniforms = { uTint: { value: new THREE.Vector3(1, 1, 1) }, uArrive: shared.arrive };
  if (lit) { uniforms.uLightPos = shared.lightPos; uniforms.uLightCol = shared.lightCol; }
  return new THREE.ShaderMaterial({
    uniforms, vertexShader: vertex, fragmentShader: fragment,
    side: both ? THREE.DoubleSide : THREE.FrontSide,
    transparent: adds, depthWrite: !adds,
    blending: adds ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

function meshFrom(data, name) {
  if (!data || data.pos.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(data.pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(data.col, 3));
  const lit = !!data.nrm;
  if (lit) {
    g.setAttribute("normal", new THREE.Float32BufferAttribute(data.nrm, 3));
    g.setAttribute("lightable", new THREE.Float32BufferAttribute(data.lightable, 3));
  }
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, roomMaterial(lit, data.adds, data.both));
  mesh.name = name;
  if (data.adds) mesh.renderOrder = 2;
  return mesh;
}

// ---------- the sky (RoomSky) ----------

function skyDirection(u, v) {
  const around = u * 2 * Math.PI, elevation = (v - 0.5) * Math.PI;
  return V(Math.cos(elevation) * Math.sin(around), Math.sin(elevation), Math.cos(elevation) * Math.cos(around));
}
const bearing = (right, up) => skyDirection(right / 360, up / 180 + 0.5);

function skyDefaults(sky) {
  const s = sky || {};
  return {
    gradient: s.gradient || [],
    glow: { heightDeg: 0, ...(s.glow || {}) },
    clouds: { brightness: 0, detail: 1.8, octaves: 5, starts: 0, full: 0.32, colourDetail: 1.1, bandBoost: 0, thinning: 0, bandWidthDeg: 18, colours: [], ...(s.clouds || {}) },
    stars: { count: 0, sizeMin: 0.08, sizeMax: 0.18, levelMin: 0.13, levelMax: 0.45, sizeFollowsBrightness: 0.6, ...(s.stars || {}) },
    band: { count: 0, sizeMin: 0.065, sizeMax: 0.12, levelMin: 0.08, levelMax: 0.28, bearingDeg: 0, tiltDeg: 55, spreadDeg: 6, wideShare: 0.25, wideFactor: 2.2, ...(s.band || {}) },
    bright: { count: 0, apartDeg: 35, scaleMin: 0.75, scaleMax: 1.15, levelMin: 0.5, levelMax: 0.66, ...(s.bright || {}) },
    turnDegPerSecond: s.turnDegPerSecond ?? 0,
  };
}

function bandFrame(band) {
  const top = bearing(band.bearingDeg, band.tiltDeg), side = bearing(band.bearingDeg + 90, 0);
  return { top, side, pole: top.clone().cross(side).normalize() };
}

class PerlinNet {
  constructor(random) {
    const order = new Array(512);
    for (let i = 0; i < 256; i++) order[i] = i;
    for (let i = 255; i > 0; i--) { const j = random.int(i + 1); const h = order[i]; order[i] = order[j]; order[j] = h; }
    for (let i = 0; i < 256; i++) order[256 + i] = order[i];
    this.o = order;
  }
  static slope(hash, x, y, z) {
    const h = hash & 15, a = h < 8 ? x : y, b = h < 4 ? y : h === 12 || h === 14 ? x : z;
    return ((h & 1) === 0 ? a : -a) + ((h & 2) === 0 ? b : -b);
  }
  at(px, py, pz) {
    const o = this.o, S = PerlinNet.slope, f = Noise.fade;
    let cx = Math.floor(px), cy = Math.floor(py), cz = Math.floor(pz);
    const x = px - cx, y = py - cy, z = pz - cz;
    cx &= 255; cy &= 255; cz &= 255;
    const a = o[cx] + cy, aa = o[a] + cz, ab = o[a + 1] + cz, b = o[cx + 1] + cy, ba = o[b] + cz, bb = o[b + 1] + cz;
    const u = f(x), v = f(y), w = f(z);
    return lerp(
      lerp(lerp(S(o[aa], x, y, z), S(o[ba], x - 1, y, z), u), lerp(S(o[ab], x, y - 1, z), S(o[bb], x - 1, y - 1, z), u), v),
      lerp(lerp(S(o[aa + 1], x, y, z - 1), S(o[ba + 1], x - 1, y, z - 1), u), lerp(S(o[ab + 1], x, y - 1, z - 1), S(o[bb + 1], x - 1, y - 1, z - 1), u), v), w);
  }
}

function skyBase(sky, background, gradient, glow, elevation) {
  const stops = sky.gradient;
  let c = background;
  if (stops.length > 0) {
    c = gradient[stops.length - 1];
    for (let i = 0; i < stops.length; i++) {
      if (elevation > stops[i].at) continue;
      c = i === 0 ? gradient[0] : mix(gradient[i - 1], gradient[i], inverseLerp(stops[i - 1].at, stops[i].at, elevation));
      break;
    }
  }
  const height = sky.glow.heightDeg;
  if (height > 0) { const f = 1 - Math.abs(elevation) / height; if (f > 0) c = mix(c, glow, f * f); }
  return c;
}

// The clouds' texture, 512 x 256, as RoomSky.CloudPixels paints it (the base colour included).
function cloudTexture(recipe, sky, grade) {
  const W = 512, H = 256;
  const c = sky.clouds;
  const random = new NetRandom((recipe.seed ?? 4477) + 1);
  const noise = new PerlinNet(random);
  const pole = bandFrame(sky.band).pole;
  const bandWidth = Math.sin(c.bandWidthDeg * DEG);
  const background = grade(colour(recipe.background, DEFAULT_BACKGROUND));
  const gradient = sky.gradient.map((s) => grade(colour(s.color, [0, 0, 0])));
  const cloudColours = c.colours.map((s) => grade(colour(s.color, [0, 0, 0])));
  const glow = grade(colour(sky.glow.color, DEFAULT_GLOW));
  const flat = sky.gradient.length === 0 && sky.glow.heightDeg <= 0;
  let most = c.brightness;
  for (const g of gradient) most = Math.max(most, ...g);
  most = Math.max(most, ...background);
  if (sky.glow.heightDeg > 0) most = Math.max(most, ...glow);
  const ceiling = Math.floor(most * 255);
  const cloudColour = (hue) => {
    const stops = c.colours;
    for (let i = 0; i + 1 < stops.length; i++)
      if (hue < stops[i + 1].at || i + 2 === stops.length)
        return mix(cloudColours[i], cloudColours[i + 1], smoothStep01(inverseLerp(stops[i].at, stops[i + 1].at, hue)));
    return cloudColours[0];
  };
  const dither = (v) => Math.min(ceiling, Math.max(0, Math.round(v * 255 + random.next() - 0.5)));
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const elevation = ((y + 0.5) / H - 0.5) * 180;
    const behind = flat ? background : skyBase(sky, background, gradient, glow, elevation);
    for (let x = 0; x < W; x++) {
      const d = skyDirection((x + 0.5) / W, (y + 0.5) / H);
      let shape = 0, weight = 0.5, total = 0, sc = c.detail;
      for (let o = 0; o < c.octaves; o++) {
        shape += weight * noise.at(d.x * sc + o * 17.3, d.y * sc + o * 17.3, d.z * sc + o * 17.3);
        total += weight; weight *= 0.5; sc *= 2;
      }
      const off = d.dot(pole) / bandWidth, near = Math.exp(-off * off);
      const density = smoothStep01(inverseLerp(c.starts, c.full, shape / total + c.bandBoost * near - c.thinning));
      let col = behind;
      if (density > 0 && cloudColours.length > 1) {
        const hue = noise.at(d.x * c.colourDetail + 41.7, d.y * c.colourDetail + 9.2, d.z * c.colourDetail + 23.5);
        col = mix(behind, scale3(cloudColour(hue), c.brightness), density);
      }
      const k = (y * W + x) * 4;
      data[k] = dither(col[0]); data[k + 1] = dither(col[1]); data[k + 2] = dither(col[2]); data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function skySphere(recipe, sky, grade) {
  const background = grade(colour(recipe.background, DEFAULT_BACKGROUND));
  const stops = sky.gradient.slice(0, 8);
  const at = new Array(8).fill(0), cols = new Array(8).fill(0).map(() => new THREE.Vector3());
  stops.forEach((s, i) => { at[i] = s.at; const c = grade(colour(s.color, [0, 0, 0])); cols[i].set(c[0], c[1], c[2]); });
  const glow = grade(colour(sky.glow.color, DEFAULT_GLOW));
  const clouds = sky.clouds.brightness > 0 ? cloudTexture(recipe, sky, grade) : null;
  const uniforms = {
    uCount: { value: stops.length }, uAt: { value: at }, uCol: { value: cols },
    uBackground: { value: new THREE.Vector3(...background) },
    uGlow: { value: new THREE.Vector3(...glow) }, uGlowHeight: { value: sky.glow.heightDeg },
    uClouds: { value: clouds }, uHasClouds: { value: clouds ? 1 : 0 },
    uTurn: { value: new THREE.Matrix3() },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform int uCount; uniform float uAt[8]; uniform vec3 uCol[8];
      uniform vec3 uBackground, uGlow; uniform float uGlowHeight;
      uniform sampler2D uClouds; uniform int uHasClouds; uniform mat3 uTurn;
      varying vec3 vDir;
      vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
      void main() {
        vec3 d = normalize(vDir);
        vec3 c;
        if (uHasClouds == 1) {
          vec3 q = uTurn * d;    // the clouds turn with the stars
          float u = atan(q.x, q.z) / 6.2831853;
          float v = asin(clamp(q.y, -1.0, 1.0)) / 3.1415927 + 0.5;
          c = texture2D(uClouds, vec2(fract(u), v)).rgb;
        } else {
          float e = degrees(asin(clamp(d.y, -1.0, 1.0)));
          c = uBackground;
          if (uCount > 0) {
            c = uCol[0];
            for (int i = 1; i < 8; i++) {
              if (i >= uCount) break;
              if (e > uAt[i - 1]) c = mix(uCol[i - 1], uCol[i], clamp((e - uAt[i - 1]) / max(uAt[i] - uAt[i - 1], 0.001), 0.0, 1.0));
            }
          }
          if (uGlowHeight > 0.0) { float f = 1.0 - abs(e) / uGlowHeight; if (f > 0.0) c = mix(c, uGlow, f * f); }
          // half a step of noise, as the headset dithers its gradient
          float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
          c += (n - 0.5) / 255.0;
        }
        gl_FragColor = vec4(toLinear(max(c, 0.0)), 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 48, 24), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return { mesh, uniforms, texture: clouds };
}

// Stars as points, sized by how wide they look (as the headset's squares).
function starPoints(recipe, sky, grade) {
  const field = sky.stars, band = sky.band, bright = sky.bright;
  const tints = field.tints && field.tints.length ? field.tints : [{ color: [1, 1, 1], share: 1 }];
  const tintColours = tints.map((t) => grade(colour(t.color, [1, 1, 1])));
  const { top, side, pole } = bandFrame(band);
  const random = new NetRandom(recipe.seed ?? 4477);
  const next = () => random.next();
  const second = tints.length > 1 ? tints[1].share : 0, third = tints.length > 2 ? second + tints[2].share : second;
  const tint = () => { const p = next(); return p < second ? 1 : p < third ? 2 : 0; };
  const anywhere = () => { const y = next() * 2 - 1, b = next() * 2 * Math.PI, f = Math.sqrt(1 - y * y); return V(f * Math.cos(b), y, f * Math.sin(b)); };
  const sizeOf = (low, high, follows, brightness) => lerp(low, high, follows >= 1 ? brightness : follows * brightness + (1 - follows) * next());
  const pos = [], col = [], size = [];
  const push = (d, s, level, t) => {
    next();   // the square's random turn
    pos.push(d.x * SKY_RADIUS, d.y * SKY_RADIUS, d.z * SKY_RADIUS);
    const c = scale3(tintColours[t] || tintColours[0], Math.min(level, STAR_CEILING));
    col.push(c[0], c[1], c[2]);
    size.push(s);
  };
  for (let i = 0; i < field.count; i++) {
    const d = anywhere();
    const brightness = Math.pow(next(), 3);
    const s = sizeOf(field.sizeMin, field.sizeMax, field.sizeFollowsBrightness, brightness);
    const t = tint();
    push(d, s, lerp(field.levelMin, field.levelMax, brightness), t);
  }
  for (let i = 0; i < band.count; i++) {
    const along = next() * 2 * Math.PI;
    const r1 = next(), r2 = next();
    const bell = Math.sqrt(-2 * Math.log(1 - r1)) * Math.cos(2 * Math.PI * r2);
    const off = bell * band.spreadDeg * (next() < band.wideShare ? band.wideFactor : 1) * DEG;
    const onCircle = top.clone().multiplyScalar(Math.cos(along)).addScaledVector(side, Math.sin(along));
    const d = onCircle.multiplyScalar(Math.cos(off)).addScaledVector(pole, Math.sin(off));
    const brightness = Math.pow(next(), 3);
    const s = lerp(band.sizeMin, band.sizeMax, brightness);
    const t = tint();
    push(d, s, lerp(band.levelMin, band.levelMax, brightness), t);
  }
  // The bright ones, kept apart.
  const placed = [], bpos = [], bcol = [], bsize = [];
  for (let tries = 0; placed.length < bright.count && tries < 1000; tries++) {
    const d = anywhere();
    if (placed.some((o) => o.angleTo(d) / DEG < bright.apartDeg)) continue;
    placed.push(d);
    next();   // its turn
    const sc = lerp(bright.scaleMin, bright.scaleMax, next());
    const level = lerp(bright.levelMin, bright.levelMax, next());
    const t = tint();
    bpos.push(d.x * SKY_RADIUS, d.y * SKY_RADIUS, d.z * SKY_RADIUS);
    const c = scale3(tintColours[t] || tintColours[0], Math.min(level, STAR_CEILING));
    bcol.push(c[0], c[1], c[2]);
    bsize.push(SKY_RADIUS * DEG * sc * 2.8);   // the arms reach 1.4 of a degree-unit each way
  }
  const group = new THREE.Group();
  if (pos.length) group.add(pointsMesh(pos, col, size, "star"));
  if (bpos.length) group.add(pointsMesh(bpos, bcol, bsize, "bright"));
  return group;
}

// Points that keep their size in metres; one that would be smaller than a
// couple of pixels is drawn at that size and dimmed to match, as the
// headset's sub-pixel squares are.
function pointsMesh(pos, col, size, kind, dynamic = false) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("size", new THREE.Float32BufferAttribute(size, 1));
  if (dynamic) { g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.color.setUsage(THREE.DynamicDrawUsage); }
  const shape = {
    // a soft round star
    star: "float a = 1.0 - smoothstep(0.25, 0.5, r); ",
    // a diamond, bright in the middle and black at the corners (RoomParticles)
    particle: "float a = max(0.0, 1.0 - (abs(p.x) + abs(p.y)) * 2.0); ",
    // a bright star's middle and four soft arms (RoomSky.StarData)
    bright: `float r2 = r * 2.8;
      float arm = pow(max(abs(p.x), abs(p.y)) / max(r, 1e-4), 8.0);
      float reach1 = mix(0.17, 0.4, arm), reach2 = mix(0.45, 1.4, arm), share = mix(0.2, 0.4, arm);
      float a = r2 < 0.07 ? 1.0 : r2 < reach1 ? mix(1.0, share, (r2 - 0.07) / (reach1 - 0.07)) : r2 < reach2 ? mix(share, 0.0, (r2 - reach1) / (reach2 - reach1)) : 0.0; `,
  }[kind];
  const material = new THREE.ShaderMaterial({
    uniforms: { uArrive: shared.arrive, uScale: shared.pixelScale, uMin: { value: kind === "particle" ? 2.0 : 1.6 }, uFade: { value: kind === "particle" ? 1.0 : 0.0 } },
    vertexShader: /* glsl */ `
      attribute float size; attribute vec3 color;
      uniform float uScale, uMin;
      varying vec3 vColor; varying vec3 vPlace;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPlace = vec3(world.x, world.y, -world.z);
        vec4 view = viewMatrix * world;
        float px = size * uScale / max(-view.z, 0.01);
        float shown = max(px, uMin);
        vColor = color * min(1.0, (px * px) / (shown * shown) * 1.6);
        gl_PointSize = shown;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform float uFade;
      varying vec3 vColor; varying vec3 vPlace;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float r = length(p);
        ${shape}
        float edge = uFade > 0.5 ? arriveEdge(vPlace) : 0.0;
        vec3 c = clamp(vColor * a * (1.0 - uFade * uArrive.x) * (1.0 + 3.0 * edge), 0.0, 1.0);
        gl_FragColor = vec4(toLinear(c), 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = false;
  points.renderOrder = kind === "particle" ? 3 : -9;
  return points;
}

// ---------- particles (RoomParticles) ----------

function chance(id, which) {
  let x = (id ^ Math.imul(which, 0x9e3779b9)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return (x & 0xffffff) / 16777216;
}

function makeEmitter(recipe, from, index, grade) {
  const kind = from.kind;
  const e = {
    count: from.count ?? 100,
    size: from.size ?? 0.03,
    colour: grade(colour(from.color, kind === "ember" ? [1, 0.45, 0.1] : kind === "firefly" ? [0.75, 0.9, 0.35] : kind === "snow" ? [0.8, 0.85, 0.9] : [0.4, 0.38, 0.35])),
    velocity: point(from.velocity, kind === "ember" ? V(0, 0.5, 0) : kind === "snow" ? V(0, -0.3, 0) : kind === "dust" ? V(0.03, 0.01, 0) : V()),
    wander: from.wander >= 0 ? from.wander : kind === "firefly" ? 0.4 : kind === "snow" ? 0.15 : 0.1,
    twinkle: from.twinkle >= 0 ? from.twinkle : kind === "ember" ? 0.5 : kind === "firefly" ? 0.9 : kind === "snow" ? 0 : 0.2,
    lifeMin: from.lifeMin ?? 4, lifeMax: from.lifeMax ?? 8,
    region: { shape: "box", radius: 8, thickness: 1, ...(from.region || {}) },
    salt: ((recipe.seed ?? 4477) * 31 + index * 7919 + 17) >>> 0,
  };
  e.centre = point(e.region.center, V(0, 2, 0));
  e.box = point(e.region.size, V(10, 4, 10));
  const pos = new Array(e.count * 3).fill(0), col = new Array(e.count * 3).fill(0), size = new Array(e.count).fill(e.size);
  e.points = pointsMesh(pos, col, size, "particle", true);
  return e;
}

function fillEmitter(e, time, keepClear) {
  const P = e.points.geometry.attributes.position.array, C = e.points.geometry.attributes.color.array;
  for (let i = 0; i < e.count; i++) {
    const id = (Math.imul(i, 2654435761) + e.salt) >>> 0;
    const life = lerp(e.lifeMin, e.lifeMax, chance(id, 1));
    const since = time + chance(id, 2) * life;
    const lives = Math.floor(since / life);
    const age = since - lives * life;
    const birth = (id + Math.imul(lives, 40503)) >>> 0;
    let x, y, z;
    if (e.region.shape === "box") {
      x = e.centre.x + (chance(birth, 3) - 0.5) * e.box.x;
      y = e.centre.y + (chance(birth, 4) - 0.5) * e.box.y;
      z = e.centre.z + (chance(birth, 5) - 0.5) * e.box.z;
    } else {
      const angle = chance(birth, 3) * 2 * Math.PI;
      const out = e.region.shape === "ring" ? e.region.radius + (chance(birth, 4) - 0.5) * e.region.thickness : e.region.radius * Math.sqrt(chance(birth, 4));
      x = e.centre.x + Math.sin(angle) * out;
      y = e.centre.y + (chance(birth, 5) - 0.5) * e.region.thickness;
      z = e.centre.z + Math.cos(angle) * out;
    }
    x += e.velocity.x * age; y += e.velocity.y * age; z += e.velocity.z * age;
    if (e.wander > 0) {
      const a = 0.5 + chance(id, 6) * 0.8, b = 0.5 + chance(id, 7) * 0.8, c = 0.5 + chance(id, 8) * 0.8;
      x += e.wander * Math.sin(age * a + chance(id, 9) * 6.28);
      y += e.wander * 0.5 * Math.sin(age * b + chance(id, 10) * 6.28);
      z += e.wander * Math.cos(age * c + chance(id, 11) * 6.28);
    }
    const through = age / life;
    let level = clamp01(Math.min(through / 0.15, (1 - through) / 0.25));
    if (e.twinkle > 0) level *= 1 - e.twinkle * (0.5 + 0.5 * Math.sin(age * (2 + 3 * chance(id, 12)) + chance(id, 13) * 6.28));
    if (level > 0 && x * x + z * z < keepClear * keepClear && y > -0.5 && y < 3.5) level = 0;
    P[3 * i] = x; P[3 * i + 1] = y; P[3 * i + 2] = z;
    C[3 * i] = e.colour[0] * level; C[3 * i + 1] = e.colour[1] * level; C[3 * i + 2] = e.colour[2] * level;
  }
  e.points.geometry.attributes.position.needsUpdate = true;
  e.points.geometry.attributes.color.needsUpdate = true;
}

// ---------- the whole room ----------

export function buildRoom(recipe) {
  const grade = grader(recipe.grade);
  const keepClear = recipe.keepClear ?? 3.5;
  const L = recipe.lights || {};
  const sunRecipe = { intensity: 0.9, bearingDeg: 150, elevationDeg: 50, ...(L.sun || {}) };
  const lights = {
    ambient: colour(L.ambient, DEFAULT_AMBIENT),
    sunColour: scale3(colour(sunRecipe.color, DEFAULT_SUN), sunRecipe.intensity),
    toSun: V(0, 0, 1).applyEuler(new THREE.Euler(-sunRecipe.elevationDeg * DEG, sunRecipe.bearingDeg * DEG, 0, "YXZ")),
    points: (L.points || []).slice(0, 2).map((p) => ({ position: point(p.position, V()), colour: grade(colour(p.color, [1, 1, 1])), intensity: p.intensity ?? 1, range: p.range ?? 5, flicker: p.flicker ?? 0, speed: p.speed ?? 1 })),
  };

  // The room's own space: the headset's, turned into three.js's by a flip in z.
  const root = new THREE.Group();
  root.scale.z = -1;
  const sky = skyDefaults(recipe.sky);
  const skyRoot = new THREE.Group();     // follows the eye, as the headset's sky does
  skyRoot.scale.z = -1;
  const sphere = skySphere(recipe, sky, grade);
  skyRoot.add(sphere.mesh);
  const turning = new THREE.Group();
  skyRoot.add(turning);
  turning.add(starPoints(recipe, sky, grade));
  const pole = bandFrame(sky.band).pole;

  const movers = [];
  let triangles = 0;
  const ground = buildGround(recipe, grade);
  const groundMesh = meshFrom(ground, "ground");
  if (groundMesh) { root.add(groundMesh); triangles += ground.triangles; }
  for (const layer of recipe.geometry || []) {
    const data = buildLayer(recipe, layer, grade, lights);
    const mesh = meshFrom(data, layer.name);
    if (!mesh) continue;
    triangles += data.triangles;
    const motion = layer.motion || [];
    if (motion.length) {
      const home = point(layer.layout && layer.layout.center, V());
      const pivot = new THREE.Group();
      pivot.position.copy(home);
      const under = new THREE.Group();
      under.position.copy(home).negate();
      pivot.add(under);
      under.add(mesh);
      root.add(pivot);
      movers.push({ layer, pivot, home, material: mesh.material });
    } else root.add(mesh);
  }
  const emitters = (recipe.particles || []).map((p, i) => makeEmitter(recipe, p, i, grade)).filter((e) => e.count > 0);
  for (const e of emitters) root.add(e.points);

  const q = new THREE.Quaternion(), turn = new THREE.Quaternion();
  const axisV = V();
  function update(time, eye) {
    skyRoot.position.copy(eye);
    const angle = (sky.turnDegPerSecond * time) % 360;
    turning.quaternion.setFromAxisAngle(pole, angle * DEG);
    if (sphere.texture) sphere.uniforms.uTurn.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(turning.quaternion.clone().invert()));
    for (const m of movers) {
      const place = m.home.clone();
      turn.identity();
      let level = 1;
      for (const motion of m.layer.motion) {
        axisV.copy(point(motion.axis, V(0, 1, 0))).normalize();
        const speed = motion.speed ?? 0, amount = motion.amount ?? 0, phase = motion.phase ?? 0;
        if (motion.type === "drift") { const d = (time * speed + phase * amount) % amount; place.addScaledVector(axisV, amount > 0 ? d : 0); }
        else if (motion.type === "rotate") { q.setFromAxisAngle(axisV, (time * speed + phase * 360) * DEG); turn.premultiply(q); }
        else if (motion.type === "pulse") level *= 1 - amount * (0.5 - 0.5 * Math.cos(2 * Math.PI * (time * speed + phase)));
        else if (motion.type === "flicker") level *= 1 - amount * perlin2(time * speed + phase * 17, 0.37);
      }
      m.pivot.position.copy(place);
      m.pivot.quaternion.copy(turn);
      m.material.uniforms.uTint.value.setScalar(level);
    }
    for (let i = 0; i < 2; i++) {
      const p = lights.points[i];
      if (!p) { shared.lightPos.value[i].set(0, -1000, 0, 1); shared.lightCol.value[i].set(0, 0, 0); continue; }
      let level = p.intensity;
      if (p.flicker > 0) level *= 1 - p.flicker * perlin2(time * p.speed + i * 7.3, 0.71);
      shared.lightPos.value[i].set(p.position.x, p.position.y, p.position.z, p.range);
      shared.lightCol.value[i].set(p.colour[0] * level, p.colour[1] * level, p.colour[2] * level);
    }
    for (const e of emitters) fillEmitter(e, time, keepClear);
  }

  function dispose() {
    for (const group of [root, skyRoot])
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    if (sphere.texture) sphere.texture.dispose();
  }

  const arrive = { type: "none", seconds: 3, ...(recipe.arrive || {}) };
  return { root, skyRoot, update, dispose, arrive, triangles, keepClear };
}

// RoomArrive: the value of the arrive uniform t seconds after the room was shown.
export function arriveValue(arrive, t, out) {
  out.set(0, 0, 0, 0);
  if (!arrive || arrive.type === "none") return false;
  const x = clamp01(t / Math.max(0.1, arrive.seconds));
  if (x >= 1) return false;
  const eased = x * x * (3 - 2 * x);
  if (arrive.type === "fade") out.x = 1 - eased;
  else if (arrive.type === "grow") out.y = Math.max(0.01, 62 * x * x);
  else if (arrive.type === "rise") out.z = Math.max(0.01, 68 * x * x);
  return true;
}
