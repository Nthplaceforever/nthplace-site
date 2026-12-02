// The page at /try: a room from the Quest app, drawn in the browser. Drag or
// swipe to look round from where the headset puts you, wheel or pinch to zoom,
// WASD or the arrow keys to move a few steps. "Enter VR" where the browser has
// WebXR (the Quest's own browser does).
//
// ?room=<id> opens a room; ?yaw=&pitch= set the view; ?still=1 skips the
// arrival and the slow turn (for pictures).
import * as THREE from "three";
import { EffectComposer } from "./vendor/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "./vendor/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "./vendor/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "./vendor/addons/postprocessing/OutputPass.js";
import { buildRoom, shared, arriveValue } from "./room.js";

// The rooms, in order; the first opens by default. `view` is where the camera
// first looks: degrees right of ahead, and up.
const ROOMS = [
  { id: "race2-claude", title: "Inside the Armillary", by: "Claude Code (Opus 5.5)", race: true, view: [20, -64] },
  { id: "race2-gemini", title: "The Tesseract Loom", by: "Gemini (Antigravity CLI)", race: true, view: [0, -38] },
  { id: "race2-ergo", title: "Folded Hyperspace", by: "Kiro on Amazon Ergo", race: true, view: [0, 10],
    note: "Shown as it was loaded in the headset: its inner ring made solid and its outer ring 5% smaller, to fit the headset's limit on glowing shapes." },
  { id: "race2-kiro-auto", title: "The Hollow Well", by: "Kiro on Auto", race: true, view: [20, 5] },
  { id: "silver-lattice", title: "Silver Lattice", by: "built into Nthplace", view: [20, 4] },
  { id: "canyon-dusk", title: "Canyon at Dusk", by: "an example room in the Nthplace repository", view: [95, 3] },
  { id: "ribbon-tide", title: "Ribbon Tide", by: "an example room in the Nthplace repository", view: [0, 10] },
  { id: "geode", title: "Citrine Geode", by: "an example room in the Nthplace repository", view: [0, 0] },
];
const EYE = 1.2;                 // the headset puts the eyes 1.2 m above the room's floor
const params = new URLSearchParams(location.search);
const still = params.has("still");

// ---------- renderer ----------

const canvas = document.getElementById("view");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  document.getElementById("nogl").hidden = false;
  throw e;
}
renderer.setClearColor(0x000000, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
// A little brighter than the headset: a screen is seen in a lit room, the
// headset's in the dark. Applied by the output pass only, never in VR.
renderer.toneMapping = THREE.NeutralToneMapping;   // lifts the dark, keeps bright colours their own hue
renderer.toneMappingExposure = params.has("exposure") ? Number(params.get("exposure")) : 1.3;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 500);
camera.rotation.order = "YXZ";
scene.add(camera);

const MAX_RATIO = Math.min(window.devicePixelRatio || 1, 2);
let ratio = MAX_RATIO;
const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, target);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), +(params.get("bloom") || 0.22), 0.6, 0.05);
bloom.enabled = !params.has("nobloom");
composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(ratio);
  composer.setSize(w, h);
  camera.aspect = w / h;
  baseFov = fovFor(camera.aspect);
  applyFov();
}
// A wide view on a wide screen, and not too narrow on a tall phone.
function fovFor(aspect) {
  const v = (2 * Math.atan(Math.tan((100 * Math.PI) / 360) / aspect) * 180) / Math.PI;
  return Math.min(90, Math.max(62, v));
}
let baseFov = 70, zoom = 1;
function applyFov() {
  camera.fov = Math.min(100, Math.max(25, baseFov / zoom));
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);

// ---------- looking and moving ----------

const look = { yaw: 0, pitch: 0, x: 0, z: 0 };
let interacted = still;
function setView(v) { look.yaw = v[0]; look.pitch = v[1]; look.x = 0; look.z = 0; zoom = 1; applyFov(); }

const pointers = new Map();
let pinchFrom = 0, zoomFrom = 1;
canvas.addEventListener("pointerdown", (e) => {
  try { canvas.setPointerCapture(e.pointerId); } catch { /* a pointer the page did not see go down */ }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  interacted = true;
  hideHint();
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinchFrom = Math.hypot(a.x - b.x, a.y - b.y); zoomFrom = zoom; }
});
canvas.addEventListener("pointermove", (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (pointers.size === 1) {
    // Grab the world and drag it: degrees per pixel follow the field of view.
    const perPixel = camera.fov / window.innerHeight;
    look.yaw -= dx * perPixel;
    look.pitch = Math.max(-89, Math.min(89, look.pitch + dy * perPixel));
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchFrom > 0) { zoom = Math.max(0.8, Math.min(3, zoomFrom * (d / pinchFrom))); applyFov(); }
  }
});
const lift = (e) => { pointers.delete(e.pointerId); if (pointers.size < 2) pinchFrom = 0; };
canvas.addEventListener("pointerup", lift);
canvas.addEventListener("pointercancel", lift);
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  interacted = true;
  zoom = Math.max(0.8, Math.min(3, zoom * Math.exp(-e.deltaY * 0.0012)));
  applyFov();
}, { passive: false });

const keys = new Set();
window.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "q", "e"].includes(k)) {
    keys.add(k); interacted = true; hideHint();
    if (k.startsWith("arrow")) e.preventDefault();
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => keys.clear());

function moveAndTurn(dt) {
  if (!interacted) look.yaw += dt * 2.2;            // a slow turn until the first touch
  let f = 0, r = 0, turn = 0;
  if (keys.has("w") || keys.has("arrowup")) f += 1;
  if (keys.has("s") || keys.has("arrowdown")) f -= 1;
  if (keys.has("d")) r += 1;
  if (keys.has("a")) r -= 1;
  if (keys.has("arrowleft") || keys.has("q")) turn -= 1;
  if (keys.has("arrowright") || keys.has("e")) turn += 1;
  look.yaw += turn * 60 * dt;
  if (f || r) {
    const y = (look.yaw * Math.PI) / 180, speed = 1.6 * dt;
    // ahead is +z in the room's own space; right is +x
    look.x += (Math.sin(y) * f + Math.cos(y) * r) * speed;
    look.z += (Math.cos(y) * f - Math.sin(y) * r) * speed;
    // a few steps only: the room is built round one seat
    const reach = Math.max(1, (room ? room.keepClear : 3.5) - 0.8), d = Math.hypot(look.x, look.z);
    if (d > reach) { look.x *= reach / d; look.z *= reach / d; }
  }
}

// ---------- rooms ----------

let room = null, current = null, shownAt = 0, clockStart = performance.now();
const cache = new Map();
async function recipeOf(id) {
  if (!cache.has(id)) cache.set(id, fetch(`rooms/${id}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }));
  return cache.get(id);
}

async function show(entry, keepView) {
  current = entry;
  markList();
  setText(entry);
  let recipe;
  try { recipe = await recipeOf(entry.id); } catch { document.getElementById("status").textContent = "That room could not be loaded."; return; }
  if (current !== entry) return;
  setText(entry);
  const next = buildRoom(recipe);
  if (room) { scene.remove(room.root, room.skyRoot); room.dispose(); }
  room = next;
  scene.add(room.root, room.skyRoot);
  shownAt = performance.now();
  if (!keepView) setView(paramView() || entry.view || [0, 0]);
  document.getElementById("status").textContent = "";
  document.body.classList.add("ready");
  const url = new URL(location.href);
  if (entry === ROOMS[0]) url.searchParams.delete("room"); else url.searchParams.set("room", entry.id);
  history.replaceState(null, "", url.pathname + url.search);
  window.__room = { id: entry.id, triangles: room.triangles };
}
let firstView = true;
function paramView() {
  if (!firstView) return null;
  firstView = false;
  if (!params.has("yaw") && !params.has("pitch")) return null;
  return [Number(params.get("yaw") || 0), Number(params.get("pitch") || 0)];
}

// ---------- the panel ----------

const $ = (id) => document.getElementById(id);
function setText(entry) {
  $("room-title").textContent = entry.title || "";
  $("room-by").textContent = entry.race ? "Made by " + entry.by : entry.by[0].toUpperCase() + entry.by.slice(1);
  $("room-desc").textContent = "";
  cache.get(entry.id)?.then((r) => { if (current === entry) $("room-desc").textContent = r.description ? `“${r.description}”` : ""; }).catch(() => {});
  $("room-note").textContent = entry.note || "";
  $("room-note").hidden = !entry.note;
  document.title = (entry.title ? entry.title + " · " : "") + "Rooms made by AI agents · Nthplace";
}
function markList() {
  for (const b of document.querySelectorAll("#rooms button")) b.setAttribute("aria-current", b.dataset.id === current.id ? "true" : "false");
}
function makeList() {
  const race = $("race-list"), more = $("more-list");
  for (const entry of ROOMS) {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.id = entry.id;
    if (entry.race) {
      b.innerHTML = `<span class="t"></span> <span class="w"></span>`;
      b.querySelector(".t").textContent = entry.title;
      b.querySelector(".w").textContent = entry.by;
    } else {
      b.innerHTML = `<span class="t"></span>`;
      b.querySelector(".t").textContent = entry.title;
    }
    b.addEventListener("click", () => { if (current !== entry) show(entry); if (narrow()) collapse(true); });
    li.append(b);
    (entry.race ? race : more).append(li);
  }
}
const narrow = () => window.matchMedia("(max-width: 700px)").matches;
function collapse(on) {
  document.body.classList.toggle("collapsed", on);
  $("toggle").textContent = on ? (narrow() ? "Rooms" : "Show") : "Hide";
  $("toggle").setAttribute("aria-expanded", on ? "false" : "true");
}
function step(by) {
  const i = ROOMS.indexOf(current);
  show(ROOMS[(i + by + ROOMS.length) % ROOMS.length]);
}
let hintShown = true;
setTimeout(() => hideHint(), 9000);
function hideHint() { if (hintShown) { hintShown = false; $("hint").classList.add("gone"); } }

makeList();
$("toggle").addEventListener("click", () => collapse(!document.body.classList.contains("collapsed")));
$("prev").addEventListener("click", () => step(-1));
$("next").addEventListener("click", () => step(1));
$("reset").addEventListener("click", () => { setView(current.view || [0, 0]); });
if (narrow()) collapse(true);
$("hint").textContent = matchMedia("(pointer: coarse)").matches ? "Swipe to look around. Pinch to zoom." : "Drag to look around. Scroll to zoom. WASD to move a little.";

// ---------- VR ----------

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
        session.addEventListener("end", () => { b.textContent = "Enter VR"; renderer.xr.enabled = false; resize(); });
      } catch { b.textContent = "VR could not start"; }
    });
  }).catch(() => {});
}

// ---------- the loop ----------

const eye = new THREE.Vector3();
let last = performance.now(), frames = 0, slowFrames = 0, checkedAt = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  moveAndTurn(dt);
  const inVR = renderer.xr.isPresenting;
  if (!inVR) {
    camera.position.set(look.x, EYE, -look.z);
    camera.rotation.set((look.pitch * Math.PI) / 180, (-look.yaw * Math.PI) / 180, 0);
  }
  camera.updateMatrixWorld();
  if (room) {
    const time = (now - clockStart) / 1000;
    if (inVR) renderer.xr.getCamera().getWorldPosition(eye); else eye.copy(camera.position);
    room.update(time, eye);
    const arriving = !still && arriveValue(room.arrive, (now - shownAt) / 1000, shared.arrive.value);
    if (!arriving) shared.arrive.value.set(0, 0, 0, 0);
  }
  const height = inVR ? 1600 : renderer.domElement.height;
  shared.pixelScale.value = (camera.projectionMatrix.elements[5] * height) / 2;
  if (inVR) renderer.render(scene, camera);
  else composer.render(dt);
  adapt(dt, inVR);
}
// Keep it smooth on a slow phone: fewer pixels first, then no bloom.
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
const start = ROOMS.find((r) => r.id === params.get("room")) || ROOMS[0];
show(start);
renderer.setAnimationLoop(frame);
window.__view = { set(yaw, pitch) { look.yaw = yaw; look.pitch = pitch; }, get: () => ({ ...look, fov: camera.fov }) };
