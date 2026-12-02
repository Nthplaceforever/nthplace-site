// The page at /try/flow: Delta-flow in the browser. A map of how data moves
// through a system, drawn from the same JSON files the headset reads
// (body/Assets/Resources/Flows, copied here by site/try/build-try.mjs), with
// the structure inside each point, a crowd of machines, and the event run in
// time (site/try/flow/stories.js) laid on top.
//
// Two kinds of thing are drawn, and kept apart: what the map's sources say
// (solid shapes, bright pipes, named in the panel with their source) and
// illustrative structure that stands for what no source describes (hollow
// outlines, thin traces, the crowd's layout, the pace). See stories.js.
//
// Far away, each point's parts melt into a glow; closer, its components,
// files and functions appear, with labels for the nearest. Picking something
// flies to it. The timeline runs the event; data moves along the pipes as
// particles, more where more is flowing.
//
// ?map=<id> opens a map; &step=<n> (1 is the first) lights a step and moves
// the timeline there; &point=<id> picks a point; &time=04:40 (or an ISO date)
// sets the time; ?still=1 stops everything moving (for pictures).
import * as THREE from "three";
import { EffectComposer } from "../vendor/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "../vendor/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "../vendor/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "../vendor/addons/postprocessing/OutputPass.js";
import { STORIES } from "./stories.js";

const FAMOUS = [
  { id: "crowdstrike-2024", title: "CrowdStrike outage", when: "19 July 2024" },
  { id: "knight-2012", title: "Knight Capital", when: "1 August 2012" },
];
const OWN = [{ id: "nthplace", title: "Nthplace: one prompt, start to merge", when: "" }];
const MAPS = [...FAMOUS, ...OWN];

const params = new URLSearchParams(location.search);
const still = params.has("still");
const $ = (id) => document.getElementById(id);

// ---------- colours (sRGB, as the headset has them) ----------

const FAULT = [0.95, 0.27, 0.24], PIPE = [0.56, 0.63, 0.74];
const OWNER_COLOURS = [[0.36, 0.62, 0.95], [0.33, 0.78, 0.62], [0.93, 0.72, 0.33], [0.72, 0.55, 0.93], [0.55, 0.8, 0.9], [0.9, 0.55, 0.7]];
const BOUGHT = [0.38, 0.85, 0.7], SOLD = [0.98, 0.6, 0.38];
const KIND_NAMES = { source: "Where data comes in", step: "A step", check: "A check", store: "Where data is kept", fault: "Where it went wrong", outcome: "What came of it", slot: "One input", file: "A file", stock: "A stock" };
const SHAPE = { outcome: 0, stock: 0, check: 1, step: 2, slot: 2, file: 2, store: 3, fault: 4, source: 5 };
const DIM = 0.3;
const lin = (c) => c.map((x) => Math.pow(x, 2.2));
const css = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- seeded randomness, so the same map is always laid out the same ----------

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// A value that changes in time, from [[t, v], ...]: straight lines between, flat outside.
function keyed(keys, t) {
  if (!keys || !keys.length) return 0;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) {
    const [t0, v0] = keys[i - 1], [t1, v1] = keys[i];
    return t1 === t0 ? v1 : v0 + (v1 - v0) * ((t - t0) / (t1 - t0));
  }
  return keys[keys.length - 1][1];
}

// ---------- the model: the map's points and everything laid out inside them ----------

const SX = 30, SZ = 36;
const place = (at) => V(clamp(at[0], -1, 1) * SX, clamp(at[2], 0, 1) * 0.8, (0.55 - clamp(at[1], 0, 1)) * SZ);
const DISTRICT_R = 0.5;

function buildModel(file, story) {
  const nodes = [], byId = new Map(), traces = [], halos = [];
  const owners = [];
  for (const n of file.nodes) if (n.owner && !owners.includes(n.owner)) owners.push(n.owner);
  const colourOf = (kind, owner) => kind === "fault" ? FAULT : owners.indexOf(owner) < 0 ? PIPE : OWNER_COLOURS[owners.indexOf(owner) % OWNER_COLOURS.length];
  const add = (n) => { n.index = nodes.length; nodes.push(n); byId.set(n.id, n); return n; };
  const trace = (pts, district, tier, colour) => traces.push({ pts, district, tier, colour });
  const elbow = (a, b, r) => (r() < 0.5 ? V(b.x, a.y, a.z) : V(a.x, a.y, b.z));

  const districts = file.nodes.map((fn) => add({
    id: fn.id, label: fn.label, kind: fn.kind, owner: fn.owner || "", tier: 0, src: "sourced", cite: fn.cite, note: fn.note,
    files: fn.files, inside: fn.inside, pos: place(fn.at), size: DISTRICT_R, colour: colourOf(fn.kind, fn.owner), parent: -1, delay: 0,
  }));
  for (const d of districts) d.district = d.index;

  for (const d of districts) {
    const spec = (story && story.districts && story.districts[d.id]) || {};
    if (spec.size) d.size = DISTRICT_R * spec.size;
    const r = rng(hash(file.id + "/" + d.id));
    const y = d.pos.y;
    let extent = 1.2;
    const child = (n) => add(Object.assign({ owner: d.owner, district: d.index, parent: d.index, colour: d.colour, delay: 0 }, n));

    // Sourced parts: the map's own files for a map of a project, or the story's.
    let sub = spec.sub;
    if (!sub && d.files && d.files.length) sub = { layout: "arc", items: d.files.map((f) => ({ label: f.split("/").filter(Boolean).pop(), kind: "file", note: "One of the files this point stands for: " + f + ".", path: f })) };
    let front = false;
    if (sub && sub.layout === "row") {
      front = true;
      const items = [...sub.items, ...(sub.ghost ? [sub.ghost] : [])];
      const s = sub.spacing || Math.min(0.17, 4 / items.length), rowZ = d.pos.z + 1.3;
      const bus = rowZ - 0.4;
      items.forEach((it, i) => {
        const ghost = it === sub.ghost;
        const p = V(d.pos.x + (i - (items.length - 1) / 2) * s, y, rowZ);
        const big = !!sub.spacing;
        const n = child({ id: ghost ? d.id + "~ghost" : d.id + "~s" + i, label: it.label, kind: it.kind, tier: 1, src: "sourced", ghost, cite: it.cite || sub.cite, note: it.note, pos: p, size: big ? 0.13 : 0.05, colour: it.kind === "fault" ? FAULT : d.colour });
        n.delay = Math.abs(i - items.length / 2) * 0.05;
        trace([p, V(p.x, y, bus), V(d.pos.x, y, bus), d.pos.clone()], d.index, 1, ghost ? FAULT : d.colour);
        if (ghost) n.colour = FAULT;
      });
      extent = Math.max(extent, (items.length * s) / 2 + 0.3);
    } else if (sub && sub.layout === "arc") {
      front = sub.items.length > 0;
      const n = sub.items.length, span = Math.min(130, n * 30), rad = 1.35;
      sub.items.forEach((it, i) => {
        const a = ((n === 1 ? 0 : -span / 2 + (span * i) / (n - 1)) * Math.PI) / 180;
        const p = V(d.pos.x + Math.sin(a) * rad, y, d.pos.z + Math.cos(a) * rad);
        child({ id: d.id + "~s" + i, label: it.label, kind: it.kind, tier: 1, src: "sourced", cite: it.cite || sub.cite, note: it.note, path: it.path, pos: p, size: 0.12, colour: it.kind === "fault" ? FAULT : d.colour, delay: 0.4 });
        trace([p, elbow(p, d.pos, r), d.pos.clone()], d.index, 1, it.kind === "fault" ? FAULT : d.colour);
      });
    }

    // The 154 stocks of Knight's map: the count is sourced, which dot is which is not.
    if (story && story.stocks && story.stocks.district === d.id) {
      const st = story.stocks, total = st.bought + st.sold;
      // Two shuffles, so the counts are exact (80 and 74; 37 and 75) while which dot is which is not meant to say anything.
      const shuffle = () => { const a = Array.from({ length: total }, (_, i) => i); for (let i = total - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
      const order = shuffle(), impact = shuffle();
      for (let k = 0; k < total; k++) {
        const bought = order[k] < st.bought;
        const over10 = impact[k] < st.over10, over5 = impact[k] < st.over5;
        const rad = 1.5 + 0.26 * Math.sqrt(k + 1), a = k * 2.39996;
        const p = V(d.pos.x + Math.sin(a) * rad, y, d.pos.z + Math.cos(a) * rad * 0.85);
        const start = story.open + 0.4 + r() * 7;
        child({
          id: d.id + "~stock" + k, label: (bought ? "A stock bought" : "A stock sold"), kind: "stock", tier: 1, src: "count", cite: "sec",
          note: (bought ? "One of 80 stocks Knight ended up owning without meaning to (about $3.5 billion in all)." : "One of 74 stocks Knight ended up owing without meaning to (about $3.15 billion in all).")
            + (over10 ? " A larger dot: one of the 37 stocks where Knight moved the price by more than 10 percent." : over5 ? " A middle-sized dot: one of the 75 stocks where Knight's orders were over a fifth of all trading and moved the price by more than 5 percent." : "")
            + " The counts are the SEC's; which dot is which stock is not shown.",
          pos: p, size: over10 ? 0.15 : over5 ? 0.11 : 0.075, colour: [0.42, 0.45, 0.5], fill: bought ? BOUGHT : SOLD, fillAt: [start, story.end], delay: 0,
        });
        trace([p, d.pos.clone()], d.index, 3, bought ? BOUGHT : SOLD);
      }
      extent = 1.5 + 0.26 * Math.sqrt(total) + 0.4;
    }

    // Illustrative structure: parts, their files, their functions.
    const ill = spec.ill;
    if (ill) {
      const [nA, nB = 0, nC = 0] = ill.n;
      const names = ill.names;
      const count = Math.max(1, nA + Math.round((r() - 0.5) * 2));
      const ring = 1.45 + 0.1 * count + (story && story.stocks && story.stocks.district === d.id ? -0.6 : 0);
      const span = front ? 250 : 360;
      for (let i = 0; i < count; i++) {
        const L = String.fromCharCode(65 + i);
        const a = ((180 - span / 2 + (span * (i + 0.5)) / count + (r() - 0.5) * (span / count) * 0.35) * Math.PI) / 180;
        const pr = ring * (0.9 + r() * 0.2);
        const pp = V(d.pos.x + Math.sin(a) * pr, y, d.pos.z + Math.cos(a) * pr);
        const part = child({
          id: d.id + "~" + L, label: `${names[0]} ${L}`, kind: nB ? "step" : d.kind === "outcome" ? "outcome" : "step", tier: 1, src: "illustrative",
          note: spec.illNote || `Stands for one of the many parts inside ${d.label}. No source describes them; it is drawn so the point has an inside to look into.`,
          pos: pp, size: nB ? 0.17 : 0.14, delay: pr * 0.9,
        });
        trace([pp, elbow(pp, d.pos, r), d.pos.clone()], d.index, 1, d.colour);
        halos.push({ node: part.index, radius: nB ? 0.85 : 0.4 });
        extent = Math.max(extent, pr + 0.7);
        if (!nB) continue;
        const files = Math.max(2, nB + Math.round((r() - 0.5) * 3));
        const turn = r() * Math.PI * 2;
        for (let j = 0; j < files; j++) {
          const fr = 0.3 + 0.17 * Math.sqrt(j + 0.6), fa = turn + j * 2.39996;
          const fp = V(pp.x + Math.sin(fa) * fr, y, pp.z + Math.cos(fa) * fr);
          const f = child({
            id: `${d.id}~${L}${j + 1}`, label: `${names[1]} ${L}${j + 1}`, kind: "file", tier: 2, src: "illustrative", parent: part.index,
            note: `Stands for a ${names[1].toLowerCase()} inside ${d.label}. Illustrative: no source names it.`, pos: fp, size: 0.07, delay: part.delay + fr * 1.5,
          });
          trace([fp, elbow(fp, pp, r), pp.clone()], d.index, 2, d.colour);
          if (!nC) continue;
          const fns = Math.max(2, nC + Math.round((r() - 0.5) * 4));
          for (let k = 0; k < fns; k++) {
            const ga = (k / fns) * Math.PI * 2 + r() * 0.3, gr = 0.11 + 0.006 * fns + r() * 0.02;
            const gp = V(fp.x + Math.sin(ga) * gr, y, fp.z + Math.cos(ga) * gr);
            child({
              id: `${d.id}~${L}${j + 1}.${k + 1}`, label: `${names[2]} ${L}${j + 1}.${k + 1}`, kind: "outcome", tier: 3, src: "illustrative", parent: f.index,
              note: `Stands for a ${names[2].toLowerCase()} in a file inside ${d.label}. Illustrative: no source names the code's functions.`, pos: gp, size: 0.022, delay: f.delay + 0.3,
            });
            trace([gp, fp.clone()], d.index, 3, d.colour);
          }
        }
      }
    }
    d.extent = extent;
    halos.push({ node: d.index, radius: extent * 1.25 });
  }

  // The pipes between the points: raised arcs, so they read over the clusters.
  const links = file.links.map((l) => {
    const a = byId.get(l.from), b = byId.get(l.to);
    const p0 = a.pos.clone(), p2 = b.pos.clone(), length = p0.distanceTo(p2);
    const side = V(-(p2.z - p0.z), 0, p2.x - p0.x).normalize().multiplyScalar(length * 0.05 * ((hash(l.from + l.to) & 1) ? 1 : -1));
    const p1 = p0.clone().add(p2).multiplyScalar(0.5).add(side).add(V(0, Math.min(5, 0.7 + 0.15 * length), 0));
    const t0 = Math.min(0.3, (a.size * 1.6) / length), t1 = 1 - Math.min(0.3, (b.size * 1.8) / length);
    const line = [];
    for (let i = 0; i <= 40; i++) line.push(bez(p0, p1, p2, t0 + ((t1 - t0) * i) / 40));
    return { from: a.index, to: b.index, key: l.from + ">" + l.to, kind: l.kind, label: l.label, p0, p1, p2, t0, t1, line, length };
  });

  // The crowd of machines, fanned out like a river's delta.
  let crowd = null;
  if (story && story.crowd && byId.has(story.crowd.district)) {
    const c = story.crowd, r = rng(hash(file.id + "/crowd"));
    const n = c.count, pos = new Float32Array(n * 3), fall = new Float32Array(n), back = new Float32Array(n), seed = new Float32Array(n);
    const apex = V(c.apex[0], 0.05, c.apex[1]);
    for (let i = 0; i < n; i++) {
      const u = (i + r()) / n;                        // the order of falling, front first
      let jit = u + (r() - 0.5) * 0.08;
      jit = jit < 0 ? -jit : jit > 1 ? 2 - jit : jit;  // reflected, so no ring piles up at the edges
      const rad = c.radius[0] + (c.radius[1] - c.radius[0]) * Math.sqrt(jit);
      const ang = ((r() * 2 - 1) * c.spread * Math.PI) / 180;
      pos[i * 3] = apex.x + Math.sin(ang) * rad;
      pos[i * 3 + 1] = 0.02 + r() * 0.05;
      pos[i * 3 + 2] = apex.z + Math.cos(ang) * rad * 0.82;
      fall[i] = c.fall(u);
      const late = r() < c.lateShare;
      back[i] = Math.max(fall[i] + 10, c.back(r(), late));
      seed[i] = r();
    }
    const sortedFall = Float32Array.from(fall).sort(), sortedBack = Float32Array.from(back).sort();
    crowd = { spec: c, n, pos, fall, back, seed, sortedFall, sortedBack, district: byId.get(c.district).index };
  }

  // Particles that each stand for one event in time (a download, an email, an order).
  const events = [];
  if (crowd) {
    const c = crowd.spec, from = byId.get(c.download.from).pos, fix = byId.get(c.repair.from).pos;
    for (let i = 0; i < crowd.n; i++) {
      const to = V(crowd.pos[i * 3], crowd.pos[i * 3 + 1], crowd.pos[i * 3 + 2]);
      events.push({ from, to, t0: crowd.fall[i] - c.download.minutes, t1: crowd.fall[i], colour: [0.75, 0.9, 1], size: 1, kind: "download" });
      const t0 = Math.max(crowd.back[i] - c.repair.minutes, c.repair.notBefore ?? -Infinity, crowd.fall[i] + 2);
      events.push({ from: fix, to, t0, t1: Math.max(crowd.back[i], t0 + 1), colour: [0.4, 1, 0.8], size: 1, kind: "repair" });
    }
  }
  if (story && story.events) {
    const r = rng(hash(file.id + "/events"));
    const stocks = nodes.filter((n) => n.kind === "stock").map((n) => n.pos);
    events.push(...story.events({ rng: r, pos: (id) => byId.get(id).pos, stocks: () => stocks }));
  }
  const kinds = {};
  for (const e of events) (kinds[e.kind] ||= []).push(e.t0);
  for (const k in kinds) kinds[k].sort((a, b) => a - b);

  return { file, story, nodes, byId, districts: districts.map((d) => d.index), links, traces, halos, owners, crowd, events, eventTimes: kinds };
}

function bez(p0, p1, p2, t) {
  const u = 1 - t;
  return V(p0.x * u * u + p1.x * 2 * u * t + p2.x * t * t, p0.y * u * u + p1.y * 2 * u * t + p2.y * t * t, p0.z * u * u + p1.z * 2 * u * t + p2.z * t * t);
}
// How many of a sorted list are at or before t.
function countTo(sorted, t) { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] <= t) lo = m + 1; else hi = m; } return lo; }

// ---------- the solid shapes of the sourced points (as the headset draws them) ----------

class ShapeMesh {
  constructor() { this.points = []; this.colours = []; }
  tri(a, b, c, colour, inside) {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    const mid = a.clone().add(b).add(c).multiplyScalar(1 / 3);
    if (n.dot(mid.sub(inside)) < 0) n.multiplyScalar(-1);
    const shade = 0.42 + 0.58 * clamp(0.5 + 0.5 * n.dot(LIGHT), 0, 1);
    this.points.push(a, b, c);
    const s = colour.map((x) => x * shade);
    this.colours.push(s, s, s);
  }
  quad(a, b, c, d, colour, inside) { this.tri(a, b, c, colour, inside); this.tri(a, c, d, colour, inside); }
  octa(o, r, colour) {
    const tips = [V(1, 0, 0), V(-1, 0, 0), V(0, 1, 0), V(0, -1, 0), V(0, 0, 1), V(0, 0, -1)];
    for (let x = 0; x < 2; x++) for (let y = 2; y < 4; y++) for (let z = 4; z < 6; z++)
      this.tri(o.clone().addScaledVector(tips[x], r), o.clone().addScaledVector(tips[y], r), o.clone().addScaledVector(tips[z], r), colour, o);
  }
  spiky(o, r, colour) {
    const tips = [V(1, 0, 0), V(-1, 0, 0), V(0, 1, 0), V(0, -1, 0), V(0, 0, 1), V(0, 0, -1)];
    for (let x = 0; x < 2; x++) for (let y = 2; y < 4; y++) for (let z = 4; z < 6; z++) {
      const a = o.clone().addScaledVector(tips[x], r * 0.7), b = o.clone().addScaledVector(tips[y], r * 0.7), c = o.clone().addScaledVector(tips[z], r * 0.7);
      const tip = o.clone().addScaledVector(tips[x].clone().add(tips[y]).add(tips[z]).normalize(), r * 1.5);
      this.tri(a, b, tip, colour, o); this.tri(b, c, tip, colour, o); this.tri(c, a, tip, colour, o);
    }
  }
  box(o, half, turn, colour) {
    const k = [];
    for (let i = 0; i < 8; i++) k.push(V(i & 1 ? half : -half, i & 2 ? half : -half, i & 4 ? half : -half).applyQuaternion(turn).add(o));
    for (const f of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) this.quad(k[f[0]], k[f[1]], k[f[2]], k[f[3]], colour, o);
  }
  disc(o, r, h, colour) {
    const S = 24, top = o.clone().add(V(0, h / 2, 0)), bottom = o.clone().add(V(0, -h / 2, 0)), light = colour.map((c) => c + (1 - c) * 0.25);
    for (let i = 0; i < S; i++) {
      const a0 = (i * Math.PI * 2) / S, a1 = ((i + 1) * Math.PI * 2) / S;
      const d0 = V(Math.cos(a0) * r, 0, Math.sin(a0) * r), d1 = V(Math.cos(a1) * r, 0, Math.sin(a1) * r);
      this.quad(bottom.clone().add(d0), bottom.clone().add(d1), top.clone().add(d1), top.clone().add(d0), colour, o);
      this.tri(top, top.clone().add(d0), top.clone().add(d1), light, o);
    }
  }
  ball(o, r, colour) {
    const RINGS = 10, SIDES = 16, on = (a, b) => V(Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b));
    for (let ring = 0; ring < RINGS; ring++) for (let s = 0; s < SIDES; s++) {
      const v0 = (ring * Math.PI) / RINGS, v1 = ((ring + 1) * Math.PI) / RINGS, u0 = (s * Math.PI * 2) / SIDES, u1 = ((s + 1) * Math.PI * 2) / SIDES;
      const a = o.clone().addScaledVector(on(v0, u0), r), b = o.clone().addScaledVector(on(v0, u1), r), c = o.clone().addScaledVector(on(v1, u1), r), d = o.clone().addScaledVector(on(v1, u0), r);
      if (ring > 0) this.tri(a, b, c, colour, o);
      if (ring < RINGS - 1) this.tri(a, c, d, colour, o);
    }
  }
  geometry() {
    const pos = new Float32Array(this.points.length * 3), col = new Float32Array(this.points.length * 3);
    this.points.forEach((p, i) => { pos.set([p.x, p.y, p.z], i * 3); col.set(lin(this.colours[i]), i * 3); });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
    return g;
  }
}
const LIGHT = V(-0.35, 0.8, 0.5).normalize();
// Built round the origin; the mesh is put at the point, so it can shrink when you come close.
function shapeFor(node) {
  const m = new ShapeMesh(), o = V(0, node.size * 0.9, 0), R = node.size, c = node.colour;
  switch (node.kind) {
    case "source": m.octa(o, R * 1.15, c); break;
    case "check": m.box(o, R * 0.78, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 4)), c); break;
    case "store": m.disc(V(0, R * 0.36, 0), R * 1.45, R * 0.7, c); break;
    case "fault": m.spiky(o, R * 1.1, c); break;
    case "outcome": m.ball(o, R, c); break;
    default: m.box(o, R * 0.8, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (24 * Math.PI) / 180, 0)), c);
  }
  return m.geometry();
}

// ---------- shaders ----------

const UNI = 128;          // pipes and points a map may have (the format allows 80 and 40)
const common = {
  uPxPerUnit: { value: 800 }, uScale: { value: 1 }, uPR: { value: 1 }, uT: { value: 0 }, uFlow: { value: 0 },
  uRes: { value: new THREE.Vector2(1, 1) },
  uLoad: { value: new Float32Array(UNI) }, uLinkLight: { value: new Float32Array(UNI) }, uDistLight: { value: new Float32Array(UNI) },
  uFault: { value: new THREE.Vector3(...lin(FAULT)) },
};

// Each node a little flat shape that always faces you. Far off, when it is
// smaller than a pixel, it keeps its light but not its shape: the parts of a
// cluster add up to a glow.
const BILL_VS = /* glsl */`
attribute vec3 iPos; attribute float iSize; attribute vec3 iColor; attribute vec3 iFill; attribute vec2 iShape; attribute vec4 iDyn;
uniform float uPxPerUnit, uScale, uPR; uniform vec3 uFault;
varying vec2 vUv; varying vec3 vCol; varying float vAlpha, vShape, vHollow, vPx, vPick;
void main() {
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  float depth = max(-mv.z, 1e-3);
  float r = iSize * uScale;
  float px = r * uPxPerUnit / depth;
  float minPx = 1.1 * uPR;
  float k = px < minPx ? (px / minPx) * (px / minPx) : 1.0;
  float rr = max(r, minPx * depth / uPxPerUnit);
  float grow = 1.0 + 0.55 * iDyn.w;
  mv.xy += position.xy * rr * 1.6 * grow;
  gl_Position = projectionMatrix * mv;
  vUv = position.xy * 1.6 * grow;
  vec3 c = mix(iColor, iFill, iDyn.z);
  c = mix(c, uFault, iDyn.y * 0.85);
  vCol = c * (0.3 + 0.7 * iDyn.x) * (1.0 + iDyn.y * (iShape.y > 0.5 ? 0.5 : 1.2) + iDyn.z * 0.6) * (iShape.y > 0.5 ? 0.8 : 1.0);
  vAlpha = k * (0.4 + 0.6 * iDyn.x);
  vShape = iShape.x; vHollow = iShape.y; vPx = max(px, minPx); vPick = iDyn.w;
}`;
const BILL_FS = /* glsl */`
varying vec2 vUv; varying vec3 vCol; varying float vAlpha, vShape, vHollow, vPx, vPick;
float sdf(vec2 p, float s) {
  if (s < 0.5) return length(p) - 1.0;
  if (s < 1.5) return (abs(p.x) + abs(p.y)) * 0.8 - 0.9;
  if (s < 2.5) return max(abs(p.x), abs(p.y)) - 0.82;
  if (s < 3.5) return abs(length(p) - 0.72) - 0.28;
  if (s < 4.5) { vec2 q = abs(p); return pow(pow(q.x, 0.55) + pow(q.y, 0.55), 1.0 / 0.55) * 0.95 - 1.0; }
  vec2 q = vec2(abs(p.x), -p.y); return max(q.x * 0.866 + q.y * 0.5, -q.y) - 0.55;
}
void main() {
  float d = sdf(vUv, vShape);
  float aa = max(2.0 / vPx, 0.02);
  float a;
  vec3 col = vCol;
  if (vHollow > 0.5) {
    float w = max(0.045, 1.0 / vPx);
    a = 1.0 - smoothstep(w - aa, w + aa, abs(d));
    a = max(a, 0.07 * (1.0 - smoothstep(-aa, aa, d)));
    if (vPx < 2.5) a = 1.0 - smoothstep(-aa, aa, length(vUv) - 1.0);
  } else {
    a = 1.0 - smoothstep(-aa, aa, d);
    col *= 1.0 + 0.35 * smoothstep(-0.35, 0.0, d);
  }
  if (vPick > 0.5) {
    float ring = abs(length(vUv) - 1.32) - 0.06;
    float pa = 1.0 - smoothstep(-aa, aa, ring);
    col = mix(col, vec3(0.87, 0.46, 0.15) * 2.0, pa);
    a = max(a, pa);
  }
  a *= vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(col * a, a);
}`;

// A soft pool of light under a cluster, strongest when the cluster is small on screen.
const HALO_VS = /* glsl */`
attribute vec3 iPos; attribute float iRadius; attribute vec3 iColor; attribute float iNear;
uniform float uPxPerUnit, uScale;
varying vec2 vUv; varying vec3 vCol;
void main() {
  vec3 p = iPos + vec3(position.x, 0.0, position.y) * iRadius;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec4 c = modelViewMatrix * vec4(iPos, 1.0);
  float px = iRadius * uScale * uPxPerUnit / max(-c.z, 1e-3);
  float far = 1.0 - smoothstep(iNear, iNear * 5.0, px);
  gl_Position = projectionMatrix * mv;
  vUv = position.xy;
  vCol = iColor * (0.02 + 0.98 * far) * smoothstep(1.0, 4.0, px);
}`;
const HALO_FS = /* glsl */`
varying vec2 vUv; varying vec3 vCol;
void main() { float r = length(vUv); float a = exp(-r * r * 4.0) * (1.0 - smoothstep(0.8, 1.0, r)); gl_FragColor = vec4(vCol * a, a); }`;

// Lines drawn a set number of pixels wide: the pipes (wider with more load)
// and the thin traces inside the clusters (which fade when they shrink to a few pixels).
const LINE_VS = /* glsl */`
attribute vec3 aOther; attribute float aSide; attribute float aAlong; attribute float aPipe; attribute vec3 aColor; attribute float aWidth;
uniform vec2 uRes; uniform float uPR, uFlow; uniform float uLoad[${UNI}]; uniform float uLinkLight[${UNI}]; uniform float uDistLight[${UNI}];
varying vec3 vCol; varying float vSide, vAlong, vLoad, vMain;
void main() {
  vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec4 b = projectionMatrix * modelViewMatrix * vec4(aOther, 1.0);
  if (a.w <= 0.0 || b.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 sa = a.xy / a.w * uRes * 0.5, sb = b.xy / b.w * uRes * 0.5;
  vec2 d = sb - sa; float L = length(d);
  vec2 n = L > 1e-4 ? vec2(-d.y, d.x) / L : vec2(0.0);
  bool isMain = aPipe >= 0.0;
  int p = int(abs(aPipe) + 0.5) - (isMain ? 0 : 1);
  float load = isMain ? uLoad[p] : 0.0;
  float light = isMain ? uLinkLight[p] : uDistLight[p];
  float w = isMain ? (1.4 + 7.0 * load) * uPR : aWidth * uPR;
  a.xy += n * aSide * w / uRes * a.w;
  gl_Position = a;
  float fade = isMain ? 1.0 : smoothstep(1.5 * uPR, 7.0 * uPR, L);
  vCol = aColor * (0.22 + 0.78 * light) * fade * (isMain ? 0.45 + 1.1 * load : 0.55);
  vSide = aSide; vAlong = aAlong; vLoad = load; vMain = isMain ? 1.0 : 0.0;
}`;
const LINE_FS = /* glsl */`
uniform float uFlow;
varying vec3 vCol; varying float vSide, vAlong, vLoad, vMain;
void main() {
  float edge = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
  float core = 1.0 - smoothstep(0.0, 0.45, abs(vSide));
  float pulse = vMain * vLoad * 0.6 * pow(0.5 + 0.5 * sin(vAlong * 90.0 - uFlow * 7.0), 10.0);
  vec3 c = vCol * (edge + core * 0.6 * vMain + pulse);
  gl_FragColor = vec4(c, edge);
}`;

// Particles running along the pipes: as many show as the pipe's load says.
const FLOW_VS = /* glsl */`
attribute vec3 aP0, aP1, aP2; attribute vec4 aInfo; attribute vec2 aRange; attribute vec3 aColor;
uniform float uFlow, uPxPerUnit, uScale, uPR; uniform float uLoad[${UNI}]; uniform float uLinkLight[${UNI}];
varying vec3 vCol; varying float vA;
void main() {
  int p = int(aInfo.x + 0.5);
  float load = uLoad[p];
  float vis = step(aInfo.y, load) * step(0.015, load);
  float s = fract(aInfo.z + uFlow * aInfo.w);
  float t = mix(aRange.x, aRange.y, s), u = 1.0 - t;
  vec3 pos = aP0 * u * u + aP1 * 2.0 * u * t + aP2 * t * t;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = 0.07 * uScale * uPxPerUnit / max(-mv.z, 1e-3);
  gl_PointSize = vis * clamp(px, 2.2 * uPR, 9.0 * uPR);
  vA = vis * (0.35 + 0.65 * uLinkLight[p]) * smoothstep(0.0, 0.05, s) * (1.0 - smoothstep(0.93, 1.0, s)) * clamp(px / (2.2 * uPR), 0.5, 1.0);
  vCol = aColor;
}`;
const DOT_FS = /* glsl */`
varying vec3 vCol; varying float vA;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q);
  if (r > 1.0 || vA < 0.01) discard;
  float a = vA * (exp(-r * 3.5) + 0.5 * (1.0 - smoothstep(0.15, 0.3, r)));
  gl_FragColor = vec4(vCol * a, a);
}`;

// Particles that each stand for something that happened at a time: a
// download, a repair, an email, an order. Shown while on their way.
const EVENT_VS = /* glsl */`
attribute vec3 aP0, aP1, aP2; attribute vec2 aTime; attribute vec3 aColor; attribute float aSize;
uniform float uT, uPxPerUnit, uScale, uPR;
varying vec3 vCol; varying float vA;
void main() {
  float s = (uT - aTime.x) / max(aTime.y - aTime.x, 1e-4);
  float vis = step(0.0, s) * step(s, 1.0);
  float t = clamp(s, 0.0, 1.0), u = 1.0 - t;
  vec3 pos = aP0 * u * u + aP1 * 2.0 * u * t + aP2 * t * t;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = 0.08 * aSize * uScale * uPxPerUnit / max(-mv.z, 1e-3);
  gl_PointSize = vis * clamp(px, 2.0 * uPR * aSize, 10.0 * uPR);
  vA = vis * smoothstep(0.0, 0.08, s) * (0.55 + 0.45 * smoothstep(0.6, 1.0, s));
  vCol = aColor;
}`;

// The crowd of machines: each dot's state comes from the time.
const CROWD_VS = /* glsl */`
attribute float aFall, aBack, aSeed;
uniform float uT, uFlow, uPxPerUnit, uScale, uPR, uDim;
varying vec3 vCol; varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = 0.15 * uScale * uPxPerUnit / max(-mv.z, 1e-3);
  float size = clamp(px, 2.0 * uPR, 16.0 * uPR);
  vec3 ok = vec3(0.2, 0.36, 0.7);
  vec3 c = ok; float a = 0.75;
  float since = uT - aFall;
  if (since >= 0.0 && uT < aBack) {
    float flash = exp(-since * 0.9);
    float loop = 0.55 + 0.45 * sin(uFlow * 3.0 + aSeed * 40.0);
    c = mix(vec3(1.25, 0.12, 0.08) * loop, vec3(3.0, 1.4, 1.0), flash);
    size *= 1.0 + 1.3 * flash;
    a = 1.0;
  } else if (uT >= aBack) {
    float fresh = exp(-(uT - aBack) / 300.0);
    c = mix(vec3(0.12, 0.42, 0.34), vec3(0.6, 1.6, 1.2), fresh);
  } else if (since > -2.0) {
    c = mix(ok, vec3(1.2, 1.3, 1.5), (since + 2.0) / 2.0);
  }
  gl_PointSize = size;
  vA = a * uDim * clamp(px / (2.0 * uPR), 0.6, 1.0);
  vCol = c;
}`;

// ---------- one map, drawn ----------

class Flow {
  constructor(file, story, opens) {
    this.model = buildModel(file, story);
    this.file = file;
    this.story = story;
    this.opens = opens;
    this.root = new THREE.Group();
    const m = this.model, nodes = m.nodes;
    this.nodeIndex = new Map(nodes.map((n) => [n.id, n.index]));
    this.linkIndex = new Map(m.links.map((l, i) => [l.key, i]));
    this.owners = m.owners;
    this.step = -1; this.picked = -1;
    this.disposables = [];
    const keep = (...things) => { this.disposables.push(...things); };

    // The sourced points: solid shapes.
    this.shapes = [];
    for (const i of m.districts) {
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(shapeFor(nodes[i]), mat);
      mesh.position.copy(nodes[i].pos);
      keep(mesh.geometry, mat);
      this.root.add(mesh);
      this.shapes.push(mesh);
    }

    // Everything else: two sets of flat shapes, the filled (sourced) and the hollow (illustrative).
    const others = nodes.filter((n) => n.tier > 0);
    const makeBill = (list, blending) => {
      const n = list.length;
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      const P = new Float32Array(n * 3), S = new Float32Array(n), C = new Float32Array(n * 3), F = new Float32Array(n * 3), H = new Float32Array(n * 2), D = new Float32Array(n * 4);
      list.forEach((node, k) => {
        P.set([node.pos.x, node.pos.y + node.size * 0.6, node.pos.z], k * 3);
        S[k] = node.size;
        C.set(lin(node.colour), k * 3);
        F.set(lin(node.fill || node.colour), k * 3);
        H.set([node.ghost ? 2 : SHAPE[node.kind] ?? 2, node.src === "illustrative" || node.ghost ? 1 : 0], k * 2);
        node.slot = k;
      });
      g.setAttribute("iPos", new THREE.InstancedBufferAttribute(P, 3));
      g.setAttribute("iSize", new THREE.InstancedBufferAttribute(S, 1));
      g.setAttribute("iColor", new THREE.InstancedBufferAttribute(C, 3));
      g.setAttribute("iFill", new THREE.InstancedBufferAttribute(F, 3));
      g.setAttribute("iShape", new THREE.InstancedBufferAttribute(H, 2));
      const dyn = new THREE.InstancedBufferAttribute(D, 4);
      dyn.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("iDyn", dyn);
      g.instanceCount = n;
      const mat = new THREE.ShaderMaterial({ uniforms: common, vertexShader: BILL_VS, fragmentShader: BILL_FS, transparent: true, premultipliedAlpha: true, depthWrite: false, blending });
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      keep(g, mat);
      this.root.add(mesh);
      return { mesh, list, dyn };
    };
    this.solid = makeBill(others.filter((n) => n.src !== "illustrative" && !n.ghost), THREE.NormalBlending);
    this.hollow = makeBill(others.filter((n) => n.src === "illustrative" || n.ghost), THREE.AdditiveBlending);
    this.solid.mesh.renderOrder = 4; this.hollow.mesh.renderOrder = 3;

    // Halos.
    {
      const n = m.halos.length, g = new THREE.InstancedBufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
      g.setIndex([0, 2, 1, 0, 3, 2]);
      const P = new Float32Array(n * 3), R = new Float32Array(n), C = new Float32Array(n * 3), N = new Float32Array(n);
      m.halos.forEach((h, k) => { const node = nodes[h.node]; P.set([node.pos.x, node.pos.y - 0.03, node.pos.z], k * 3); R[k] = h.radius; N[k] = node.tier === 0 ? 70 : 18; });
      g.setAttribute("iPos", new THREE.InstancedBufferAttribute(P, 3));
      g.setAttribute("iRadius", new THREE.InstancedBufferAttribute(R, 1));
      this.haloColour = new THREE.InstancedBufferAttribute(C, 3);
      this.haloColour.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("iColor", this.haloColour);
      g.setAttribute("iNear", new THREE.InstancedBufferAttribute(N, 1));
      g.instanceCount = n;
      const mat = new THREE.ShaderMaterial({ uniforms: common, vertexShader: HALO_VS, fragmentShader: HALO_FS, transparent: true, premultipliedAlpha: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false; mesh.renderOrder = 0;
      keep(g, mat);
      this.root.add(mesh);
    }

    // Lines: the pipes, then the traces.
    {
      const pos = [], other = [], side = [], along = [], pipe = [], colour = [], width = [], index = [];
      const seg = (a, b, al0, al1, p, c, w) => {
        const base = pos.length / 3;
        pos.push(a.x, a.y, a.z, a.x, a.y, a.z, b.x, b.y, b.z, b.x, b.y, b.z);
        other.push(b.x, b.y, b.z, b.x, b.y, b.z, a.x, a.y, a.z, a.x, a.y, a.z);
        side.push(1, -1, 1, -1);
        along.push(al0, al0, al1, al1);
        for (let k = 0; k < 4; k++) { pipe.push(p); colour.push(...c); width.push(w); }
        index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      };
      m.links.forEach((l, i) => {
        const c = lin(l.kind === "fault" ? FAULT : PIPE).map((x) => x * 1.3);
        for (let k = 0; k < l.line.length - 1; k++) seg(l.line[k], l.line[k + 1], k / (l.line.length - 1) * l.length / 10, (k + 1) / (l.line.length - 1) * l.length / 10, i, c, 0);
      });
      const TW = [0, 1.5, 1.1, 0.8];
      for (const t of m.traces) {
        const c = lin(t.colour).map((x) => x * 0.8);
        for (let k = 0; k < t.pts.length - 1; k++) seg(t.pts[k].clone().add(V(0, -0.01, 0)), t.pts[k + 1].clone().add(V(0, -0.01, 0)), 0, 0, -(t.district + 1), c, TW[t.tier]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("aOther", new THREE.Float32BufferAttribute(other, 3));
      g.setAttribute("aSide", new THREE.Float32BufferAttribute(side, 1));
      g.setAttribute("aAlong", new THREE.Float32BufferAttribute(along, 1));
      g.setAttribute("aPipe", new THREE.Float32BufferAttribute(pipe, 1));
      g.setAttribute("aColor", new THREE.Float32BufferAttribute(colour, 3));
      g.setAttribute("aWidth", new THREE.Float32BufferAttribute(width, 1));
      g.setIndex(index);
      const mat = new THREE.ShaderMaterial({ uniforms: common, vertexShader: LINE_VS, fragmentShader: LINE_FS, transparent: true, premultipliedAlpha: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false; mesh.renderOrder = 1;
      keep(g, mat);
      this.root.add(mesh);
    }

    // Particles on the pipes.
    {
      const PER = 420, n = m.links.length * PER;
      const P0 = new Float32Array(n * 3), P1 = new Float32Array(n * 3), P2 = new Float32Array(n * 3), I = new Float32Array(n * 4), Rg = new Float32Array(n * 2), C = new Float32Array(n * 3);
      const r = rng(hash(file.id + "/flow"));
      m.links.forEach((l, i) => {
        const c = l.kind === "fault" ? [1.6, 0.42, 0.32] : [0.8, 1.0, 1.3];
        for (let k = 0; k < PER; k++) {
          const j = i * PER + k;
          P0.set([l.p0.x, l.p0.y, l.p0.z], j * 3); P1.set([l.p1.x, l.p1.y, l.p1.z], j * 3); P2.set([l.p2.x, l.p2.y, l.p2.z], j * 3);
          I.set([i, (k + 0.5) / PER, r(), (4.5 + r() * 1.5) / Math.max(4, l.length)], j * 4);
          Rg.set([l.t0, l.t1], j * 2);
          C.set(c, j * 3);
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(P0, 3));
      g.setAttribute("aP0", new THREE.BufferAttribute(P0, 3)); g.setAttribute("aP1", new THREE.BufferAttribute(P1, 3)); g.setAttribute("aP2", new THREE.BufferAttribute(P2, 3));
      g.setAttribute("aInfo", new THREE.BufferAttribute(I, 4)); g.setAttribute("aRange", new THREE.BufferAttribute(Rg, 2)); g.setAttribute("aColor", new THREE.BufferAttribute(C, 3));
      const mat = new THREE.ShaderMaterial({ uniforms: common, vertexShader: FLOW_VS, fragmentShader: DOT_FS, transparent: true, premultipliedAlpha: true, depthWrite: false, blending: THREE.AdditiveBlending });
      this.flowPoints = new THREE.Points(g, mat);
      this.flowPoints.frustumCulled = false; this.flowPoints.renderOrder = 5;
      this.flowCount = n;
      keep(g, mat);
      this.root.add(this.flowPoints);
    }

    // Particles for events.
    if (m.events.length) {
      const n = m.events.length;
      const P0 = new Float32Array(n * 3), P1 = new Float32Array(n * 3), P2 = new Float32Array(n * 3), T = new Float32Array(n * 2), C = new Float32Array(n * 3), S = new Float32Array(n);
      m.events.forEach((e, j) => {
        const a = e.from, b = e.to, length = a.distanceTo(b);
        let c;
        if (e.via) c = e.via.clone().multiplyScalar(2).sub(a.clone().add(b).multiplyScalar(0.5)).add(V(0, 0.6, 0));
        else c = a.clone().add(b).multiplyScalar(0.5).add(V(0, Math.min(5, 0.5 + 0.14 * length), 0));
        P0.set([a.x, a.y + 0.1, a.z], j * 3); P1.set([c.x, c.y, c.z], j * 3); P2.set([b.x, b.y + 0.05, b.z], j * 3);
        T.set([e.t0, e.t1], j * 2); C.set(e.colour, j * 3); S[j] = e.size;
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(P0, 3));
      g.setAttribute("aP0", new THREE.BufferAttribute(P0, 3)); g.setAttribute("aP1", new THREE.BufferAttribute(P1, 3)); g.setAttribute("aP2", new THREE.BufferAttribute(P2, 3));
      g.setAttribute("aTime", new THREE.BufferAttribute(T, 2)); g.setAttribute("aColor", new THREE.BufferAttribute(C, 3)); g.setAttribute("aSize", new THREE.BufferAttribute(S, 1));
      const mat = new THREE.ShaderMaterial({ uniforms: common, vertexShader: EVENT_VS, fragmentShader: DOT_FS, transparent: true, premultipliedAlpha: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const pts = new THREE.Points(g, mat);
      pts.frustumCulled = false; pts.renderOrder = 6;
      keep(g, mat);
      this.root.add(pts);
    }

    // The crowd.
    if (m.crowd) {
      const c = m.crowd, g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(c.pos, 3));
      g.setAttribute("aFall", new THREE.BufferAttribute(c.fall, 1));
      g.setAttribute("aBack", new THREE.BufferAttribute(c.back, 1));
      g.setAttribute("aSeed", new THREE.BufferAttribute(c.seed, 1));
      this.crowdUniforms = { ...common, uDim: { value: 1 } };
      const mat = new THREE.ShaderMaterial({ uniforms: this.crowdUniforms, vertexShader: CROWD_VS, fragmentShader: DOT_FS, transparent: true, premultipliedAlpha: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const pts = new THREE.Points(g, mat);
      pts.frustumCulled = false; pts.renderOrder = 2;
      keep(g, mat);
      this.root.add(pts);
    }

    // For the labels and picking: where each node is on the screen.
    const N = nodes.length;
    this.sx = new Float32Array(N); this.sy = new Float32Array(N); this.spx = new Float32Array(N); this.on = new Uint8Array(N);
    this.light = new Float32Array(N).fill(1); this.lightTarget = new Float32Array(N).fill(1);
    this.linkLight = new Float32Array(m.links.length).fill(1); this.linkLightTarget = new Float32Array(m.links.length).fill(1);
    this.show(-1, -1);
    this.light.set(this.lightTarget); this.linkLight.set(this.linkLightTarget);
  }

  node(i) { return this.model.nodes[i]; }
  deeper(i) { const n = this.node(i); return !!(n && n.tier === 0 && n.inside && this.opens(n.inside)); }
  ownerColour(i) { return OWNER_COLOURS[i % OWNER_COLOURS.length]; }

  // Lights one step of the story (-1: everything), or what a picked node touches.
  show(step, picked) {
    const m = this.model, f = this.file;
    this.step = clamp(step, -1, f.steps.length - 1);
    this.picked = picked >= 0 && picked < m.nodes.length ? picked : -1;
    const lit = new Set(), litLinks = new Set();
    if (this.step >= 0) {
      const now = f.steps[this.step];
      for (const id of now.nodes || []) if (this.nodeIndex.has(id)) lit.add(this.nodeIndex.get(id));
      for (const key of now.links || []) if (this.linkIndex.has(key)) litLinks.add(this.linkIndex.get(key));
    }
    if (this.picked >= 0) {
      const d = this.node(this.picked).district;
      lit.add(d);
      m.links.forEach((l, i) => { if (l.from === d || l.to === d) { litLinks.add(i); lit.add(l.from); lit.add(l.to); } });
    }
    const all = this.step < 0 && this.picked < 0;
    for (const n of m.nodes) this.lightTarget[n.index] = all || lit.has(n.district) ? 1 : DIM;
    m.links.forEach((l, i) => { this.linkLightTarget[i] = all || litLinks.has(i) ? 1 : DIM * 0.7; });
  }

  // Once a frame: the time's loads and fires, eased lighting, into the GPU.
  tick(dt, t, flowClock) {
    const m = this.model, s = this.story;
    const ease = (a, b) => (Math.abs(b - a) <= dt * 2.6 ? b : a + Math.sign(b - a) * dt * 2.6);
    for (let i = 0; i < this.light.length; i++) this.light[i] = ease(this.light[i], this.lightTarget[i]);
    for (let i = 0; i < this.linkLight.length; i++) this.linkLight[i] = ease(this.linkLight[i], this.linkLightTarget[i]);
    const load = common.uLoad.value, ll = common.uLinkLight.value, dl = common.uDistLight.value;
    m.links.forEach((l, i) => { load[i] = s ? keyed(s.loads && s.loads[l.key], t) : 0.45; ll[i] = this.linkLight[i]; });
    for (const d of m.districts) dl[d] = this.light[d];
    common.uT.value = t;
    common.uFlow.value = flowClock;
    if (this.crowdUniforms) this.crowdUniforms.uDim.value = 0.45 + 0.55 * this.light[m.crowd.district];

    // Heat: from the story, spreading out through each point's parts.
    const heatKeys = (s && s.heat) || {};
    const heatOf = (n) => { const k = heatKeys[m.nodes[n.district].id]; return k ? keyed(k, t - n.delay * 1.6) : 0; };
    for (const b of [this.solid, this.hollow]) {
      const D = b.dyn.array;
      b.list.forEach((n, k) => {
        const fill = n.fillAt ? clamp((t - n.fillAt[0]) / (n.fillAt[1] - n.fillAt[0]), 0, 1) : 0;
        D[k * 4] = this.light[n.index];
        D[k * 4 + 1] = n.ghost ? Math.max(0.35, heatOf(n)) : n.fillAt ? 0 : heatOf(n);
        D[k * 4 + 2] = Math.sqrt(fill);
        D[k * 4 + 3] = n.index === this.picked ? 1 : 0;
      });
      b.dyn.needsUpdate = true;
    }
    const C = this.haloColour.array, fault = lin(FAULT);
    m.halos.forEach((h, k) => {
      const n = m.nodes[h.node], heat = heatOf(n), c = lin(n.colour), l = this.light[n.index];
      for (let j = 0; j < 3; j++) C[k * 3 + j] = (c[j] * (1 - heat) + fault[j] * heat * 1.6) * (0.25 + 0.75 * l) * (n.tier === 0 ? 0.55 : 0.4);
    });
    this.haloColour.needsUpdate = true;
    m.districts.forEach((d, k) => {
      const node = m.nodes[d], near = renderer.xr.isPresenting ? 1e9 : camera.position.distanceTo(node.pos);
      this.shapes[k].scale.setScalar(clamp(near / ((node.extent || 1.2) * 4.5), 0.3, 1));
      const heat = heatOf(node), l = this.light[d], pulse = heat > 0.05 ? 1 + 0.35 * heat * (0.5 + 0.5 * Math.sin(flowClock * 5)) : 1;
      this.shapes[k].material.color.setRGB(l * pulse * (1 + heat * 0.4), l * pulse * (1 - heat * 0.55), l * pulse * (1 - heat * 0.55));
    });
  }

  // Where everything is on the screen this frame (CSS pixels).
  project(camera, worldMatrix, w, h) {
    const M = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(worldMatrix);
    const e = M.elements, e5 = camera.projectionMatrix.elements[5], scale = worldMatrix.elements[0];
    for (const n of this.model.nodes) {
      const x = n.pos.x, y = n.pos.y + (n.tier === 0 ? n.size : n.size * 0.6), z = n.pos.z;
      const cw = e[3] * x + e[7] * y + e[11] * z + e[15];
      const i = n.index;
      if (cw <= 0.01) { this.on[i] = 0; continue; }
      const cx = (e[0] * x + e[4] * y + e[8] * z + e[12]) / cw, cy = (e[1] * x + e[5] * y + e[9] * z + e[13]) / cw;
      this.sx[i] = ((cx + 1) / 2) * w; this.sy[i] = ((1 - cy) / 2) * h;
      this.spx[i] = (n.size * scale * e5 * h) / 2 / cw;
      this.on[i] = cx > -1.1 && cx < 1.1 && cy > -1.1 && cy < 1.1 ? 1 : 0;
    }
  }

  dispose() { for (const d of this.disposables) d.dispose(); }
}

// ---------- renderer ----------

const canvas = $("view");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  $("nogl").hidden = false;
  throw e;
}
renderer.setClearColor(new THREE.Color(0x05070b).convertSRGBToLinear(), 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 500);
scene.add(camera);
const world = new THREE.Group();          // the map; scaled down to a table in VR
scene.add(world);

const MAX_RATIO = Math.min(window.devicePixelRatio || 1, 2);
let ratio = MAX_RATIO;
const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, target);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.55, 0.55);
bloom.enabled = !params.has("nobloom");
composer.addPass(bloom);
composer.addPass(new OutputPass());

const narrow = () => window.matchMedia("(max-width: 700px)").matches;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(ratio);
  composer.setSize(w, h);
  frameView();
}
// The panel covers the left of a wide screen and the bottom of a phone: centre the view on what is left.
let offX = 0, offY = 0;
function frameView() {
  const w = window.innerWidth, h = window.innerHeight, panel = $("panel");
  offX = 0; offY = 0;
  if (!renderer.xr.isPresenting) {
    const bar = $("time").hidden ? 0 : $("time").offsetHeight + 16;
    if (narrow()) offY = Math.round((Math.min(panel.offsetHeight, h * 0.5) - bar) / 2);
    else { offX = Math.round((panel.offsetLeft + panel.offsetWidth) / 2); offY = Math.round(bar / 2); }
  }
  const ay = Math.abs(offY);
  camera.aspect = (w + 2 * offX) / (h + 2 * ay);
  camera.fov = narrow() ? 58 : 45;
  if (offX || offY) camera.setViewOffset(w + 2 * offX, h + 2 * ay, 0, offY > 0 ? 2 * ay : 0, w, h); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);

// ---------- the camera: looking down at the map, from far to very near ----------

const cam = { target: V(0, 0, 4), dist: 60, yaw: 0, pitch: 0.95 };
let goal = null;                          // where a fly-to is heading
const MIN_DIST = 0.22, MAX_DIST = 240;
function placeCamera(c = cam) {
  const cp = Math.cos(c.pitch);
  camera.position.set(c.target.x + c.dist * Math.sin(c.yaw) * cp, c.target.y + c.dist * Math.sin(c.pitch), c.target.z + c.dist * Math.cos(c.yaw) * cp);
  camera.lookAt(c.target);
  camera.near = Math.max(0.01, c.dist * 0.03);
  camera.far = c.dist * 4 + 120;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
const ray = new THREE.Raycaster();
const ground = (x, y, height = cam.target.y) => {
  ray.setFromCamera(new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1), camera);
  const hit = new THREE.Vector3();
  return ray.ray.intersectPlane(new THREE.Plane(V(0, 1, 0), -height), hit) ? hit : null;
};
// The whole map in view.
function fitWhole() {
  const out = { target: V(0, 0, 0), dist: 60, yaw: 0, pitch: 0.95 };
  if (!flow) return out;
  const box = new THREE.Box3();
  for (const n of flow.model.nodes) box.expandByPoint(n.pos);
  const cr = flow.model.crowd;
  if (cr) for (let i = 0; i < cr.n; i += 7) box.expandByPoint(V(cr.pos[i * 3], 0, Math.min(cr.pos[i * 3 + 2], narrow() ? 26 : 1e9)));
  box.expandByScalar(1.5);
  box.getCenter(out.target); out.target.y = 0;
  const corners = [];
  for (let i = 0; i < 8; i++) corners.push(V(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
  for (let d = 15; d < MAX_DIST; d *= 1.04) {
    out.dist = d;
    placeCamera(out);
    if (corners.every((p) => { const q = p.clone().project(camera); return Math.abs(q.x) < 0.96 && Math.abs(q.y) < 0.9; })) break;
  }
  placeCamera();
  return out;
}
function setView(v) { goal = null; Object.assign(cam, { ...v, target: v.target.clone() }); placeCamera(); }
function flyTo(v) { goal = { target: (v.target || cam.target).clone(), dist: v.dist ?? cam.dist, yaw: v.yaw ?? cam.yaw, pitch: v.pitch ?? cam.pitch }; }
const DIST_FOR_TIER = [9, 2.6, 0.95, 0.36];
function flyToNode(i) {
  const n = flow.node(i);
  const d = n.tier === 0 ? Math.max(DIST_FOR_TIER[0], n.extent * 3.2) : DIST_FOR_TIER[n.tier];
  flyTo({ target: V(n.pos.x, n.pos.y, n.pos.z + (n.tier === 0 ? n.extent * 0.15 : 0)), dist: d });
}
function moveCamera(dt) {
  if (keys.size) {
    let f = 0, r = 0, turn = 0, z = 0;
    if (keys.has("w")) f += 1; if (keys.has("s")) f -= 1; if (keys.has("d")) r += 1; if (keys.has("a")) r -= 1;
    if (keys.has("q")) turn -= 1; if (keys.has("e")) turn += 1;
    if (keys.has("arrowup") || keys.has("=") || keys.has("+")) z -= 1; if (keys.has("arrowdown") || keys.has("-")) z += 1;
    const sp = cam.dist * 0.9 * dt;
    cam.target.x += (-Math.sin(cam.yaw) * f + Math.cos(cam.yaw) * r) * sp;
    cam.target.z += (-Math.cos(cam.yaw) * f - Math.sin(cam.yaw) * r) * sp;
    cam.yaw += turn * dt * 1.2;
    cam.dist = clamp(cam.dist * Math.exp(z * dt * 1.4), MIN_DIST, MAX_DIST);
    if (f || r || turn || z) goal = null;
  }
  if (goal) {
    const k = 1 - Math.exp(-dt * 3.2);
    cam.target.lerp(goal.target, k);
    cam.dist = Math.exp(Math.log(cam.dist) + (Math.log(goal.dist) - Math.log(cam.dist)) * k);
    cam.yaw += (goal.yaw - cam.yaw) * k;
    cam.pitch += (goal.pitch - cam.pitch) * k;
    if (cam.target.distanceTo(goal.target) < cam.dist * 0.002 && Math.abs(Math.log(cam.dist / goal.dist)) < 0.003) goal = null;
  }
  placeCamera();
}

const pointers = new Map();
let gesture = null, downAt = null;
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointerdown", (e) => {
  try { canvas.setPointerCapture(e.pointerId); } catch { /* not ours */ }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  goal = null; hideHint();
  downAt = pointers.size === 1 ? { x: e.clientX, y: e.clientY, moved: 0 } : null;
  startGesture(e.button === 2 || e.shiftKey || e.ctrlKey);
});
function startGesture(turning) {
  const ps = [...pointers.values()];
  if (ps.length === 1) gesture = turning ? { kind: "turn" } : { kind: "pan", at: ground(ps[0].x, ps[0].y) };
  else if (ps.length === 2) {
    const mid = { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2 };
    gesture = { kind: "pinch", span: Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y), dist: cam.dist, at: ground(mid.x, mid.y), angle: Math.atan2(ps[1].y - ps[0].y, ps[1].x - ps[0].x), yaw: cam.yaw };
  }
}
canvas.addEventListener("pointermove", (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) { hover(e); return; }
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (downAt) downAt.moved += Math.abs(dx) + Math.abs(dy);
  if (!gesture) return;
  if (gesture.kind === "pan" && gesture.at) {
    const now = ground(p.x, p.y);
    if (now) { cam.target.add(gesture.at.clone().sub(now)); placeCamera(); }
  } else if (gesture.kind === "turn") {
    cam.yaw -= dx * 0.005;
    cam.pitch = clamp(cam.pitch + dy * 0.004, 0.2, 1.5);
    placeCamera();
  } else if (gesture.kind === "pinch") {
    const ps = [...pointers.values()];
    const span = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
    cam.dist = clamp(gesture.dist * (gesture.span / Math.max(span, 1)), MIN_DIST, MAX_DIST);
    cam.yaw = gesture.yaw - (Math.atan2(ps[1].y - ps[0].y, ps[1].x - ps[0].x) - gesture.angle);
    placeCamera();
    const mid = ground((ps[0].x + ps[1].x) / 2, (ps[0].y + ps[1].y) / 2);
    if (mid && gesture.at) { cam.target.add(gesture.at.clone().sub(mid)); placeCamera(); }
  }
});
const lift = (e) => {
  if (downAt && pointers.size === 1 && downAt.moved < 8) clickAt(e.clientX, e.clientY, e.detail >= 2);
  pointers.delete(e.pointerId);
  downAt = null;
  startGesture(false);
  if (!pointers.size) gesture = null;
};
canvas.addEventListener("pointerup", lift);
canvas.addEventListener("pointercancel", (e) => { downAt = null; lift(e); });
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  goal = null; hideHint();
  const before = ground(e.clientX, e.clientY);
  cam.dist = clamp(cam.dist * Math.exp(e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)), MIN_DIST, MAX_DIST);
  placeCamera();
  const after = ground(e.clientX, e.clientY);
  if (before && after) { cam.target.add(before.sub(after)); placeCamera(); }
}, { passive: false });

const keys = new Set();
window.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "=", "+", "-"].includes(k)) { keys.add(k); hideHint(); if (k.startsWith("arrow")) e.preventDefault(); }
  else if (k === "arrowright") { e.preventDefault(); stepBy(1); }
  else if (k === "arrowleft") { e.preventDefault(); stepBy(-1); }
  else if (k === " " && timeline) { e.preventDefault(); togglePlay(); }
  else if (k === "escape") { if (flow && flow.picked >= 0) pick(-1); else if (path.length > 1) stepOut(); }
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => keys.clear());

// ---------- picking ----------

// The node under a point of the screen: the nearest one big enough to be seen there.
function hitAt(x, y) {
  if (!flow) return -1;
  let best = -1, bestScore = Infinity;
  for (const n of flow.model.nodes) {
    const i = n.index;
    if (!flow.on[i]) continue;
    const px = flow.spx[i];
    if (n.tier > 0 && px < 1.2) continue;
    const reach = n.tier === 0 ? Math.max(18, px * 2.2) : Math.max(n.tier === 1 ? 9 : 7, px * 1.6);
    const d = Math.hypot(flow.sx[i] - x, flow.sy[i] - y);
    if (d > reach) continue;
    const score = d / reach + (n.tier === 0 ? -0.15 : 0);
    if (score < bestScore) { bestScore = score; best = i; }
  }
  return best;
}
// A dot of the crowd under a point of the screen (only on a click).
function crowdAt(x, y) {
  const c = flow && flow.model.crowd;
  if (!c) return -1;
  const M = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(world.matrixWorld);
  const v = new THREE.Vector3(), w = window.innerWidth, h = window.innerHeight;
  let best = -1, bd = 8;
  for (let i = 0; i < c.n; i++) {
    v.set(c.pos[i * 3], c.pos[i * 3 + 1], c.pos[i * 3 + 2]).applyMatrix4(M);
    if (v.z > 1) continue;
    const d = Math.hypot(((v.x + 1) / 2) * w - x, ((1 - v.y) / 2) * h - y);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
function hover(e) {
  if (matchMedia("(pointer: coarse)").matches) return;
  canvas.classList.toggle("over", hitAt(e.clientX, e.clientY) >= 0);
}
let pickedDot = -1;
function clickAt(x, y, twice) {
  const node = hitAt(x, y);
  if (node < 0) {
    const dot = crowdAt(x, y);
    if (dot >= 0) { pickedDot = dot; if (flow.picked >= 0) flow.show(flow.step, -1); render(); return; }
    if (flow && (flow.picked >= 0 || pickedDot >= 0)) pick(-1);
    return;
  }
  if (flow.picked === node && flow.deeper(node)) { stepInside(node); return; }
  if (flow.picked === node && !twice) { pick(-1); return; }
  pick(node, true);
}

// ---------- labels: plain text by the nearest nodes, as many as fit ----------

const labelLayer = $("labels");
const pool = [];
function labelEl(k) {
  while (pool.length <= k) {
    const el = document.createElement("button");
    el.type = "button"; el.className = "lab"; el.tabIndex = -1;
    el.addEventListener("click", () => { const i = Number(el.dataset.node); if (flow && i >= 0) { if (flow.picked === i && flow.deeper(i)) stepInside(i); else pick(i, true); } });
    labelLayer.append(el);
    pool.push({ el, text: null, cls: null });
  }
  return pool[k];
}
function placeLabels() {
  if (!flow || renderer.xr.isPresenting) { for (const p of pool) p.el.hidden = true; return; }
  const w = window.innerWidth, h = window.innerHeight, max = narrow() ? 26 : 64;
  const cand = [];
  for (const n of flow.model.nodes) {
    const i = n.index;
    if (!flow.on[i]) continue;
    const px = flow.spx[i];
    if (n.tier === 0) cand.push([i, 1e6 + px]);
    else if (i === flow.picked) cand.push([i, 2e6]);
    else if (n.kind !== "stock" && px > [0, 3.2, 4.5, 6.5][n.tier]) cand.push([i, (n.src === "illustrative" ? 1 : 3) * px * (n.tier === 1 ? 2 : 1) - n.tier * 3]);
  }
  cand.sort((a, b) => b[1] - a[1]);
  const placed = [];
  let k = 0;
  for (const [i] of cand) {
    if (k >= max) break;
    const n = flow.node(i), px = flow.spx[i];
    const tier0 = n.tier === 0;
    const fs = tier0 ? 12.5 : n.tier === 1 ? 11.5 : 10.5;
    const wd = n.label.length * fs * 0.54 + 6, ht = fs + 4;
    const x = flow.sx[i] - wd / 2, y = flow.sy[i] + Math.max(px, 2) * (tier0 ? 1.2 : 1.1) + 2;
    if (x < -wd || x > w || y < -ht || y > h) continue;
    if (placed.some((r) => x < r[2] && x + wd > r[0] && y < r[3] && y + ht > r[1])) continue;
    placed.push([x - 3, y - 1, x + wd + 3, y + ht + 1]);
    const slot = labelEl(k++);
    if (slot.text !== n.label) { slot.el.textContent = n.label; slot.text = n.label; }
    const cls = "lab t" + n.tier + (n.src === "illustrative" ? " ill" : "") + (n.kind === "fault" ? " bad" : "") + (i === flow.picked ? " on" : "") + (flow.light[n.district] < 0.6 ? " dim" : "");
    if (slot.cls !== cls) { slot.el.className = cls; slot.cls = cls; }
    slot.el.dataset.node = String(i);
    slot.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    slot.el.hidden = false;
  }
  for (let j = k; j < pool.length; j++) pool[j].el.hidden = true;
}

// ---------- time ----------

let timeline = null;        // { story, t, playing, total }
const PLAY_SECONDS = 90;
function segFrac(s, t) {
  let acc = 0;
  const segs = s.segments;
  for (let i = 0; i < segs.length; i++) {
    const from = i ? segs[i - 1].to : segs[0].from, to = segs[i].to;
    if (t <= to || i === segs.length - 1) return acc + segs[i].w * clamp((t - from) / (to - from), 0, 1);
    acc += segs[i].w;
  }
  return 1;
}
function fracTime(s, f) {
  let acc = 0;
  const segs = s.segments;
  for (let i = 0; i < segs.length; i++) {
    const from = i ? segs[i - 1].to : segs[0].from, to = segs[i].to;
    if (f <= acc + segs[i].w || i === segs.length - 1) return from + (to - from) * clamp((f - acc) / segs[i].w, 0, 1);
    acc += segs[i].w;
  }
  return segs[segs.length - 1].to;
}
const segAt = (s, t) => s.segments.find((g) => t <= g.to) || s.segments[s.segments.length - 1];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function clockText(s, t) {
  const d = new Date(s.epoch + t * 60000), grain = segAt(s, t).grain;
  const date = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  const hh = d.getUTCHours(), mm = String(d.getUTCMinutes()).padStart(2, "0");
  const ny = s.zone !== "UTC";
  const hm = ny ? `${((hh + 11) % 12) + 1}:${mm} ${hh < 12 ? "a.m." : "p.m."}` : `${String(hh).padStart(2, "0")}:${mm}`;
  if (grain === "year") return String(d.getUTCFullYear());
  if (grain === "day") return date;
  if (grain === "hour") return `${date}, around ${String(hh).padStart(2, "0")}:00 ${s.zone}`;
  if (grain === "open") {
    if (t < s.open) return `${date}, ${hm} ${s.zone}`;
    if (t <= s.end) return `${date}, market open + ${Math.floor(t - s.open)} min`;
    return `${date}, about 45 minutes after the open`;
  }
  return `${date}, ${hm} ${s.zone}`;
}
function buildTimeline() {
  const s = flow && flow.story;
  $("time").hidden = !s;
  document.body.classList.toggle("timed", !!s);
  if (!s) { timeline = null; return; }
  const was = timeline && timeline.story === s ? timeline : null;
  timeline = { story: s, t: was ? was.t : s.start, playing: was ? was.playing : false };
  const ticks = $("ticks");
  ticks.textContent = "";
  let acc = 0;
  s.segments.forEach((g, i) => {
    const band = document.createElement("i");
    band.className = "band" + (i % 2 ? " odd" : "");
    band.style.left = acc * 100 + "%"; band.style.width = g.w * 100 + "%";
    band.title = g.label;
    ticks.append(band);
    acc += g.w;
  });
  let lastX = -1;
  const gap = 68 / Math.max(200, ticks.clientWidth || 600);
  for (const tk of s.ticks) {
    const f = segFrac(s, tk.t);
    const mark = document.createElement("span");
    mark.className = "tick";
    mark.style.left = f * 100 + "%";
    ticks.append(mark);
    if (tk.label && (lastX < 0 || f - lastX > gap) && (f < 0.96 || 1 - lastX > gap * 1.6)) {
      const l = document.createElement("span");
      l.className = "tl" + (f < 0.04 ? " first" : f > 0.96 ? " last" : ""); l.textContent = tk.label; l.style.left = f * 100 + "%";
      ticks.append(l);
      lastX = f;
    }
  }
  updateClock();
}
function setTime(t, follow = true) {
  if (!timeline) return;
  const s = timeline.story;
  timeline.t = clamp(t, s.segments[0].from, s.segments[s.segments.length - 1].to);
  if (follow) followStory();
  updateClock();
}
// While the time runs, the story follows it.
function followStory() {
  if (!timeline || !flow || flow.picked >= 0) return;
  const at = timeline.story.stepAt;
  let step = -1;
  for (let i = 0; i < at.length; i++) if (at[i] <= timeline.t + 1e-6) step = i;
  if (flow.step < 0 && !timeline.playing) return;
  if (step !== flow.step && step >= 0) { flow.show(step, -1); render(); }
}
let clockShown = "";
function updateClock() {
  if (!timeline) return;
  const s = timeline.story, t = timeline.t, m = flow.model;
  const f = segFrac(s, t);
  const scrub = $("scrub");
  if (document.activeElement !== scrub || !scrubbing) scrub.value = String(Math.round(f * 1000));
  const crowd = m.crowd ? { fallen: countTo(m.crowd.sortedFall, t), back: countTo(m.crowd.sortedBack, t) } : null;
  const ev = {
    count: (kind, at) => countTo(m.eventTimes[kind] || [], at),
    share: (kind, at) => { const a = m.eventTimes[kind] || []; return a.length ? countTo(a, at) / a.length : 0; },
  };
  const text = clockText(s, t) + "|" + segAt(s, t).label + "|" + s.readout(t, crowd, ev).join("|");
  if (text === clockShown) return;
  clockShown = text;
  const [clk, seg, ...lines] = text.split("|");
  $("clock").textContent = clk;
  $("seg").textContent = seg;
  const out = $("tnote");
  out.textContent = "";
  for (const line of lines) { const p = document.createElement("span"); p.textContent = line; out.append(p); }
  $("play").textContent = timeline.playing ? "Pause" : f >= 0.999 ? "Again" : "Play";
}
function togglePlay() {
  if (!timeline) return;
  if (!timeline.playing && segFrac(timeline.story, timeline.t) >= 0.999) setTime(timeline.story.segments[0].from);
  timeline.playing = !timeline.playing;
  clockShown = "";
  if (timeline.playing && flow.step < 0) followStory();
  updateClock();
}
let scrubbing = false;
$("scrub").addEventListener("input", () => {
  if (!timeline) return;
  scrubbing = true;
  timeline.playing = false;
  if (flow.picked >= 0) flow.show(flow.step, -1);
  const t = fracTime(timeline.story, Number($("scrub").value) / 1000);
  timeline.t = t;
  const at = timeline.story.stepAt;
  let step = -1;
  for (let i = 0; i < at.length; i++) if (at[i] <= t + 1e-6) step = i;
  if (step !== flow.step) { flow.show(step, -1); render(); }
  clockShown = "";
  updateClock();
});
$("scrub").addEventListener("change", () => { scrubbing = false; });
$("play").addEventListener("click", togglePlay);

// ---------- maps ----------

const files = new Map();
function load(id) {
  if (!files.has(id)) files.set(id, fetch(`maps/${id}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }));
  return files.get(id);
}
const known = new Set();
let flow = null, path = [];

async function open(ids, step = -1, pickId = null, time = null) {
  path = ids;
  const id = ids[ids.length - 1];
  let file;
  try { file = await load(id); } catch { $("status").textContent = "That map could not be loaded."; return; }
  if (path !== ids) return;
  await Promise.all(file.nodes.filter((n) => n.inside && known.has(n.inside)).map((n) => load(n.inside).catch(() => null)));
  if (path !== ids) return;
  const next = new Flow(file, STORIES[file.id] || null, (inside) => known.has(inside));
  if (flow) { world.remove(flow.root); flow.dispose(); }
  flow = next;
  pickedDot = -1;
  world.add(flow.root);
  world.updateMatrixWorld();
  buildTimeline();
  const picked = pickId ? flow.nodeIndex.get(pickId) ?? -1 : -1;
  flow.show(step, picked);
  flow.light.set(flow.lightTarget); flow.linkLight.set(flow.linkLightTarget);
  if (timeline) setTime(time ?? (step >= 0 && timeline.story.stepAt[step] !== undefined ? timeline.story.stepAt[step] : timeline.story.start), false);
  render();
  setView(fitWhole());
  if (picked >= 0) { flyToNode(picked); if (still) setView(goal); }
  else if (step >= 0) { aimAtStep(); if (still && goal) setView(goal); }
  $("status").textContent = "";
  document.body.classList.add("ready");
  markList();
  vrLabels();
  render();
}
// Fly to frame what a step lights.
function aimAtStep() {
  if (!flow || flow.step < 0) return;
  const ids = flow.file.steps[flow.step].nodes || [];
  const box = new THREE.Box3();
  for (const id of ids) if (flow.nodeIndex.has(id)) { const n = flow.node(flow.nodeIndex.get(id)); box.expandByPoint(n.pos.clone().addScalar(n.extent || 1)); box.expandByPoint(n.pos.clone().addScalar(-(n.extent || 1))); }
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
  const whole = fitWhole();
  const span = Math.max(size.x, size.z * 1.6);
  flyTo({ target: V(centre.x, 0, centre.z), dist: clamp(span * 1.25, 7, whole.dist), yaw: 0, pitch: 0.95 });
}

function stepBy(by) {
  if (!flow) return;
  const n = flow.file.steps.length;
  if (!n) return;
  let to = flow.step + by;
  if (to >= n || to < -1) to = -1;
  pickedDot = -1;
  flow.show(to, -1);
  if (timeline && to >= 0) { timeline.playing = false; setTime(timeline.story.stepAt[to], false); clockShown = ""; updateClock(); }
  render();
  if (to >= 0) aimAtStep(); else flyTo(fitWhole());
}
function pick(node, fly = false) {
  if (!flow) return;
  pickedDot = -1;
  flow.show(flow.step, node);
  render();
  if (fly && node >= 0) flyToNode(node);
}
function stepInside(node) {
  if (!flow || !flow.deeper(node) || path.length >= 8) return;
  open([...path, flow.node(node).inside]);
}
function stepOut() { if (path.length > 1) open(path.slice(0, -1)); }

// ---------- the panel ----------

const sourceOf = (id) => (flow.file.sources || []).find((s) => s.id === id);
function citeLine(el, id) {
  el.textContent = "";
  el.className = "";
  const s = id && sourceOf(id);
  if (!s) return;
  el.append("Source: ");
  if (/^https:\/\//.test(s.url || "")) {
    const a = document.createElement("a");
    a.href = s.url; a.textContent = s.title; a.rel = "noopener"; a.target = "_blank";
    el.append(a);
  } else el.append(s.title);
}
function render() {
  const f = flow.file;
  $("map-name").textContent = f.name;
  document.title = f.name + " · Delta-flow · Nthplace";
  const trail = $("trail");
  trail.textContent = "";
  trail.hidden = path.length < 2;
  if (path.length > 1) {
    trail.append("Inside ");
    path.slice(0, -1).forEach((id, i) => {
      const b = document.createElement("button");
      b.type = "button";
      files.get(id).then((m) => { b.textContent = m.name; });
      b.addEventListener("click", () => open(path.slice(0, i + 1)));
      if (i) trail.append(" › ");
      trail.append(b);
    });
  }
  $("out").hidden = path.length < 2;

  const counter = $("counter"), list = $("s-files"), cite = $("s-cite");
  list.textContent = "";
  $("s-inside").hidden = true;
  if (pickedDot >= 0 && flow.model.crowd) {
    const c = flow.model.crowd;
    counter.textContent = "One dot of the crowd · responsible: " + flow.node(c.district).owner;
    $("s-title").textContent = "About 1,000 Windows devices";
    $("s-text").textContent = c.spec.note;
    cite.textContent = "";
    citeLine(cite, flow.node(c.district).cite);
    cite.prepend("Total from the source; place and timing illustrative. ");
  } else if (flow.picked >= 0) {
    const node = flow.node(flow.picked), top = flow.node(node.district);
    counter.textContent = "";
    const kind = document.createElement("span");
    kind.textContent = node.src === "illustrative" ? "Illustrative" + (node.tier ? ": " + ["", "a part", "a file", "a function"][node.tier] : "") : KIND_NAMES[node.kind] || "A step";
    if (node.kind === "fault") kind.className = "fault";
    if (node.src === "illustrative") kind.className = "ill";
    counter.append(kind, node.owner ? " · responsible: " + node.owner : "");
    $("s-title").textContent = node.label;
    $("s-text").textContent = node.note || "Nothing more is written about this point.";
    if (node.tier > 0) {
      const chain = [];
      for (let p = node.parent; p >= 0; p = flow.node(p).parent) chain.unshift(flow.node(p).label);
      const li = document.createElement("li"); li.textContent = "Inside " + chain.join(" › "); list.append(li);
      if (node.path) { const lp = document.createElement("li"); lp.textContent = node.path; list.append(lp); }
    }
    for (const file of node.tier === 0 ? node.files || [] : []) { const li = document.createElement("li"); li.textContent = file; list.append(li); }
    if (node.src === "illustrative") { cite.textContent = "Illustrative, not from the sources: it stands for structure inside " + top.label + " that no report describes."; cite.className = "ill"; }
    else if (node.src === "count") { citeLine(cite, node.cite); cite.prepend("The count is from the source; which dot is which is not. "); }
    else citeLine(cite, node.cite);
    if (flow.deeper(flow.picked)) $("s-inside").hidden = false;
  } else if (flow.step < 0) {
    counter.textContent = f.steps.length ? `The whole map · ${f.steps.length} steps` : "The whole map";
    $("s-title").textContent = "";
    $("s-text").textContent = f.summary || "";
    const verb = matchMedia("(pointer: coarse)").matches ? "Tap" : "Click";
    cite.className = "";
    cite.textContent = (flow.story ? "Press Play to run it in time, or Next to walk through it. " : f.steps.length ? "Press Next to walk through it. " : "") + verb + " anything to fly to it; zoom in to see inside each point.";
  } else {
    const now = f.steps[flow.step];
    counter.textContent = `Step ${flow.step + 1} of ${f.steps.length}` + (now.time ? ` · ${now.time}` : "");
    $("s-title").textContent = now.title;
    $("s-text").textContent = now.text || "";
    citeLine(cite, now.cite);
  }
  $("s-title").hidden = !$("s-title").textContent;
  $("prev").disabled = flow.step < 0 || !f.steps.length;
  $("next").disabled = !f.steps.length;
  $("next").innerHTML = flow.step === f.steps.length - 1 ? "Whole map &rarr;" : "Next &rarr;";
  $("whole").hidden = flow.step < 0 && flow.picked < 0 && pickedDot < 0;

  const legend = $("legend");
  legend.textContent = "";
  flow.owners.forEach((owner, i) => {
    const li = document.createElement("li"), sw = document.createElement("i");
    sw.style.background = css(flow.ownerColour(i));
    li.append(sw, owner);
    legend.append(li);
  });
  if (f.nodes.some((n) => n.kind === "fault")) {
    const li = document.createElement("li"), sw = document.createElement("i");
    sw.style.background = css(FAULT);
    li.append(sw, "Where it went wrong");
    legend.append(li);
  }
  const hasIll = flow.model.nodes.some((n) => n.src === "illustrative") || flow.model.crowd;
  $("honest").hidden = !hasIll;

  const url = new URL(location.href);
  if (path[0] === MAPS[0].id && path.length === 1) url.searchParams.delete("map"); else url.searchParams.set("map", path[path.length - 1]);
  if (flow.step >= 0) url.searchParams.set("step", String(flow.step + 1)); else url.searchParams.delete("step");
  if (flow.picked >= 0) url.searchParams.set("point", flow.node(flow.picked).id); else url.searchParams.delete("point");
  url.searchParams.delete("time");
  history.replaceState(null, "", url.pathname + url.search);
  frameView();
  window.__flow = { id: f.id, step: flow.step, picked: flow.picked, path: [...path], nodes: flow.model.nodes.length, crowd: flow.model.crowd ? flow.model.crowd.n : 0, events: flow.model.events.length, particles: flow.flowCount };
}

function markList() {
  for (const b of document.querySelectorAll("#maps button")) b.setAttribute("aria-current", b.dataset.id === path[0] ? "true" : "false");
}
function makeList() {
  const add = (entries, list) => {
    for (const entry of entries) {
      const li = document.createElement("li"), b = document.createElement("button");
      b.type = "button";
      b.dataset.id = entry.id;
      b.innerHTML = `<span class="t"></span> <span class="w"></span>`;
      b.querySelector(".t").textContent = entry.title;
      b.querySelector(".w").textContent = entry.when;
      b.addEventListener("click", () => { if (path[0] !== entry.id || path.length > 1) open([entry.id]); if (narrow()) collapse(true); });
      li.append(b);
      list.append(li);
    }
  };
  add(FAMOUS, $("famous-list"));
  add(OWN, $("own-list"));
}
function collapse(on) {
  document.body.classList.toggle("collapsed", on);
  $("toggle").textContent = on ? (narrow() ? "Maps" : "Show") : "Hide";
  $("toggle").setAttribute("aria-expanded", on ? "false" : "true");
  frameView();
}
let hintShown = true;
setTimeout(() => hideHint(), 9000);
function hideHint() { if (hintShown) { hintShown = false; $("hint").classList.add("gone"); } }

makeList();
$("toggle").addEventListener("click", () => collapse(!document.body.classList.contains("collapsed")));
$("prev").addEventListener("click", () => stepBy(-1));
$("next").addEventListener("click", () => stepBy(1));
$("whole").addEventListener("click", () => { if (flow) { pickedDot = -1; flow.show(-1, -1); render(); flyTo(fitWhole()); } });
$("out").addEventListener("click", stepOut);
$("s-inside").addEventListener("click", () => { if (flow && flow.picked >= 0) stepInside(flow.picked); });
$("reset").addEventListener("click", () => flyTo(fitWhole()));
if (narrow()) collapse(true);
$("hint").textContent = matchMedia("(pointer: coarse)").matches ? "Drag to move, pinch to zoom in. Tap anything." : "Drag to move, scroll to zoom in, right-drag to turn. Click anything.";

// ---------- VR: the map on a table in front of you ----------

let vrSigns = [];
function vrLabels() {
  for (const s of vrSigns) { world.remove(s); s.geometry.dispose(); s.material.map.dispose(); s.material.dispose(); }
  vrSigns = [];
  if (!flow || !renderer.xr.isPresenting) return;
  for (const i of flow.model.districts) {
    const n = flow.node(i), c = document.createElement("canvas");
    c.width = 512; c.height = 64;
    const ctx = c.getContext("2d");
    ctx.font = '500 34px "IBM Plex Sans", sans-serif'; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 6; ctx.strokeStyle = "rgba(5,7,11,0.9)"; ctx.strokeText(n.label, 256, 32);
    ctx.fillStyle = n.kind === "fault" ? "#ff8a80" : "#ecebe7"; ctx.fillText(n.label, 256, 32);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.5), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    mesh.position.set(n.pos.x, n.pos.y + 1.4, n.pos.z);
    mesh.rotation.x = -0.5;
    world.add(mesh);
    vrSigns.push(mesh);
  }
}
if (navigator.xr && navigator.xr.isSessionSupported) {
  navigator.xr.isSessionSupported("immersive-vr").then((ok) => {
    if (!ok) return;
    const b = $("vr");
    b.hidden = false;
    b.addEventListener("click", async () => {
      if (renderer.xr.getSession()) { renderer.xr.getSession().end(); return; }
      try {
        const session = await navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor"] });
        renderer.xr.enabled = true;
        renderer.xr.setReferenceSpaceType("local-floor");
        await renderer.xr.setSession(session);
        b.textContent = "Leave VR";
        world.scale.setScalar(0.045); world.position.set(0, 0.85, -1.6); world.updateMatrixWorld();
        vrLabels();
        for (let i = 0; i < 2; i++) {
          const c = renderer.xr.getController(i);
          c.addEventListener("select", () => {
            if (!flow) return;
            const o = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld), dir = new THREE.Vector3(0, 0, -1).applyMatrix4(new THREE.Matrix4().extractRotation(c.matrixWorld));
            let best = -1, bd = 0.035;
            for (const n of flow.model.nodes) {
              if (n.tier > 1) continue;
              const p = n.pos.clone().applyMatrix4(world.matrixWorld), to = p.clone().sub(o), along = to.dot(dir);
              if (along <= 0) continue;
              const d = to.sub(dir.clone().multiplyScalar(along)).length() / along;
              if (d < bd * (n.tier === 0 ? 1.5 : 0.6)) { bd = d; best = n.index; }
            }
            if (best >= 0) { if (flow.picked === best && flow.deeper(best)) stepInside(best); else pick(flow.picked === best ? -1 : best); }
            else if (timeline) togglePlay(); else stepBy(1);
          });
          scene.add(c);
        }
        session.addEventListener("end", () => { b.textContent = "Enter VR"; renderer.xr.enabled = false; world.scale.setScalar(1); world.position.set(0, 0, 0); world.updateMatrixWorld(); vrLabels(); resize(); });
      } catch { b.textContent = "VR could not start"; }
    });
  }).catch(() => {});
}

// ---------- the loop ----------

let last = performance.now(), frames = 0, slowFrames = 0, checkedAt = performance.now();
const clockStart = performance.now();
const frameTimes = [];
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  frameTimes.push(now - last);
  if (frameTimes.length > 120) frameTimes.shift();
  last = now;
  const inVR = renderer.xr.isPresenting;
  if (!inVR) moveCamera(dt);
  if (timeline && timeline.playing && !still) {
    const s = timeline.story;
    const f = segFrac(s, timeline.t) + dt / PLAY_SECONDS;
    if (f >= 1) { timeline.playing = false; setTime(s.segments[s.segments.length - 1].to); clockShown = ""; }
    else setTime(fracTime(s, f));
    updateClock();
  }
  const flowClock = still ? 7.3 : (now - clockStart) / 1000;
  common.uScale.value = world.scale.x;
  common.uPR.value = renderer.getPixelRatio();
  const h = window.innerHeight;
  common.uPxPerUnit.value = inVR ? 900 : (camera.projectionMatrix.elements[5] * h * renderer.getPixelRatio()) / 2;
  renderer.getDrawingBufferSize(common.uRes.value);
  if (flow) {
    flow.tick(dt, timeline ? timeline.t : 0, flowClock);
    flow.project(camera, world.matrixWorld, window.innerWidth, h);
  }
  placeLabels();
  if (inVR) renderer.render(scene, camera);
  else composer.render(dt);
  adapt(dt, inVR);
}
// Keep it smooth on a slow machine: fewer pixels first, then no bloom.
function adapt(dt, inVR) {
  if (inVR || still) return;
  frames++;
  if (dt > 1 / 40) slowFrames++;
  if (performance.now() - checkedAt < 2500) return;
  const slow = slowFrames / frames > 0.5;
  frames = 0; slowFrames = 0; checkedAt = performance.now();
  if (!slow) return;
  if (ratio > 1) { ratio = Math.max(1, ratio - 0.5); resize(); }
  else if (bloom.enabled) bloom.enabled = false;
}

resize();
placeCamera();
renderer.setAnimationLoop(frame);
const fontReady = Promise.race([document.fonts.load('500 12px "IBM Plex Sans"').catch(() => null), new Promise((r) => setTimeout(r, 1500))]);
function parseTime(v, story) {
  if (!v || !story) return null;
  const hm = /^(\d{1,2}):(\d{2})$/.exec(v);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : v + "Z");
  return Number.isFinite(ms) ? (ms - story.epoch) / 60000 : null;
}
fetch("maps/index.json").then((r) => r.json()).then(async (ids) => {
  for (const id of ids) known.add(id);
  await fontReady;
  const wanted = params.get("map");
  let start = [MAPS[0].id];
  if (wanted && known.has(wanted)) {
    if (MAPS.some((m) => m.id === wanted)) start = [wanted];
    else {
      for (const top of MAPS) {
        const file = await load(top.id).catch(() => null);
        if (file && file.nodes.some((n) => n.inside === wanted)) { start = [top.id, wanted]; break; }
      }
      if (start[start.length - 1] !== wanted) start = [wanted];
    }
  }
  const step = params.has("step") ? Number(params.get("step")) - 1 : -1;
  await open(start, Number.isFinite(step) ? step : -1, params.get("point"), parseTime(params.get("time"), STORIES[start[start.length - 1]]));
}).catch((e) => { console.warn(e); $("status").textContent = "The maps could not be loaded."; });

// For the picture tests.
window.__where = (id) => {
  if (!flow || !flow.nodeIndex.has(id)) return null;
  const i = flow.nodeIndex.get(id);
  return { x: flow.sx[i], y: flow.sy[i] };
};
window.__view = {
  get: () => ({ target: cam.target.toArray(), dist: cam.dist, yaw: cam.yaw, pitch: cam.pitch }),
  set: (o) => setView({ target: o.target ? new THREE.Vector3(...o.target) : cam.target, dist: o.dist ?? cam.dist, yaw: o.yaw ?? cam.yaw, pitch: o.pitch ?? cam.pitch }),
  node: (id) => { if (flow && flow.nodeIndex.has(id)) { flyToNode(flow.nodeIndex.get(id)); if (goal) setView(goal); } },
  pick: (id) => { if (flow && flow.nodeIndex.has(id)) { pick(flow.nodeIndex.get(id), true); if (goal) setView(goal); } },
  time: (v) => { if (timeline) { timeline.playing = false; setTime(parseTime(v, timeline.story) ?? Number(v)); clockShown = ""; updateClock(); } },
  play: () => togglePlay(),
  frameMs: () => { const a = frameTimes.slice(10); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; },
  quality: () => ({ ratio, bloom: bloom.enabled }),
};
