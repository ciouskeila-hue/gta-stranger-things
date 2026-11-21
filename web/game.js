// ===========================================================================
//  HAWKINS — the real overworld, rebuilt in 3D
//
//  The world is no longer a synthetic 10x8 grid. It is the game's own
//  168 x 96 tile overworld, recovered from the APK:
//
//    * fourteen WorldMap screens, placed by the Column/Index the game's own
//      Worlds.xml specifies (columns 0-3, screens stacking to 96 tiles)
//    * their artwork stitched into one 1344x768 image — that image is the
//      ground texture, so roads, lawns and water are the source drawings
//    * 349 building footprints extruded to 3D, roof/wall colours sampled from
//      the same art, so the city's palette is the game's palette
//
//  Interiors are separate cells reached through the Entry/Exit objects the map
//  data carries (the same enex mechanism GTA SA uses), not a cut in the facade.
// ===========================================================================

import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from './vendor/addons/utils/SkeletonUtils.js';
import * as physics from './physics.js';
import {
  HEROES, HERO_ORDER, MISSIONS, ACTS, missionById,
  missionUnlocked, nextMission, availableMissions,
} from './story.js';
import {
  attachFace, updateFace, applyGesture, voiceOf,
  computePoseAxes, setBoneDelta, addBoneDelta,
} from './face.js';

const EYE = 1.62;
const WALK = 5.2;
const RUN  = 10.5;
const GRAV = 24;

const app = document.getElementById('app');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
// Verdant Forest lighting (FOREST_LIGHTING, Leon Lin): ACES filmic tone
// mapping, exposure 1.16.
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.16;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const DAY = { sky: 0xc4d8e7, fog: 0x839c98, amb: 1.4, sun: 0xfff1c4 };
const UD  = { sky: 0x1a0509, fog: 0x24070c, amb: 0.42, sun: 0xff3b32 };

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 1600);
scene.fog = new THREE.FogExp2(DAY.fog, 0.0022);
scene.background = new THREE.Color(DAY.sky);

const hemi = new THREE.HemisphereLight(0xc4d8e7, 0x363421, DAY.amb);
scene.add(hemi);
const sun = new THREE.DirectionalLight(DAY.sun, 4.1);
sun.position.set(180, 320, 120);
// The world is 672 x 384 m. Covering all of it with one shadow map either
// loses all detail or costs a 4k render every frame. Instead the shadow camera
// is a 110 m box that follows the player, which is the only region whose
// shadows are actually visible at eye level.
const SHADOW_HALF = 110;
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -SHADOW_HALF;
sun.shadow.camera.right = SHADOW_HALF;
sun.shadow.camera.top = SHADOW_HALF;
sun.shadow.camera.bottom = -SHADOW_HALF;
sun.shadow.camera.near = 20;
sun.shadow.camera.far = 620;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.35;
sun.shadow.autoUpdate = true;
scene.add(sun);
scene.add(sun.target);

// Keeps the shadow box centred on the camera's ground position. The light
// direction is fixed; only the box translates, so the shadow of a distant
// building cannot slide across the ground when it enters the box.
// Sun direction kept from the game, not Verdant's [-34, 49, -39]: Verdant's
// direction puts the spawn in the neighbouring building's shadow.
const SUN_DIR = new THREE.Vector3(0.42, 0.80, 0.43).normalize();
function trackSun() {
  const cx = Math.round(camera.position.x / 8) * 8;
  const cz = Math.round(camera.position.z / 8) * 8;
  sun.target.position.set(cx, 0, cz);
  sun.position.set(cx + SUN_DIR.x * 320, SUN_DIR.y * 320, cz + SUN_DIR.z * 320);
  sun.target.updateMatrixWorld();
}
const fill = new THREE.DirectionalLight(0x9dc0dd, 0.38);
fill.position.set(-160, 120, -140);
scene.add(fill);

// ---------------------------------------------------------------- input
const keys = Object.create(null);
const state = {
  running: false, yaw: 0, pitch: -0.08,
  pos: new THREE.Vector3(), vel: new THREE.Vector3(),
  onGround: true, upsideDown: false, night: false, showMap: true, t: 0,
};

addEventListener('keydown', e => {
  keys[e.code] = true;
  if (!state.running) return;

  // cutscene input comes first: while a scene plays, nothing else may steal
  // Space (jump), E (melee) or Z (map), or the scene becomes unskippable
  if (story.busy) {
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE' || e.code === 'KeyJ') {
      e.preventDefault();
      if (cineAdvance) cineAdvance();
    }
    if (e.code === 'Backspace') { e.preventDefault(); skipScene(); }
    return;
  }

  if (mapOpen) {
    if (e.code === 'KeyZ' || e.code === 'Escape' || e.code === 'KeyM') { e.preventDefault(); closeMap(); }
    return;
  }

  if (e.code === 'KeyZ') { e.preventDefault(); openMap(); return; }
  if (e.code === 'Tab') { e.preventDefault(); cycleHero(); return; }
  if (e.code === 'KeyF') toggleUpsideDown();
  if (e.code === 'KeyN') toggleNight();
  if (e.code === 'KeyM') { state.showMap = !state.showMap; mm.style.display = state.showMap ? '' : 'none'; }
  if (e.code === 'KeyJ' || e.code === 'KeyE') doMelee();
  if (e.code === 'KeyR') { player.hp = player.maxHp; updateHpBar(); log('恢复体力'); }
});
addEventListener('mousedown', e => {
  if (!state.running || e.button !== 0) return;
  if (story.busy) { if (cineAdvance) cineAdvance(); return; }
  if (document.pointerLockElement === canvas) doMelee();
});
addEventListener('wheel', e => {
  if (!state.running) return;
  // camera pull-back / push-in, clamped to the third-person range
  state.camDist = THREE.MathUtils.clamp((state.camDist || 5.4) + e.deltaY * 0.004, 2.6, 12);
}, { passive: true });
addEventListener('keyup', e => { keys[e.code] = false; });

const canvas = renderer.domElement;
let locked = false;
function lockPointer(){ try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(()=>{}); } catch(e){} }
canvas.addEventListener('click', () => { if (state.running && !locked) lockPointer(); });
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; });
document.addEventListener('mousemove', e => {
  if (!locked) return;
  state.yaw   -= e.movementX * 0.0022;
  state.pitch -= e.movementY * 0.0022;
  state.pitch = Math.max(-0.9, Math.min(0.6, state.pitch));
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const logEl = document.getElementById('log');
function log(msg, cls) {
  const d = document.createElement('div');
  if (cls) d.className = cls;
  d.textContent = msg;
  logEl.appendChild(d);
  while (logEl.childElementCount > 9) logEl.removeChild(logEl.firstChild);
}

// =========================================================================
//  WORLD DATA
// =========================================================================
const WORLD = { tileM: 4, cols: 168, rows: 96, worldW: 672, worldD: 384 };
const toSceneX = tx => tx - WORLD.worldW / 2;
const toSceneZ = ty => ty - WORLD.worldD / 2;

const buildingRoot = new THREE.Group();
scene.add(buildingRoot);

let buildings = [];              // { minX, maxX, minZ, maxZ, h }
let treeSpots = [];              // { x, z } — trunk positions, for colliders
let propBoxes = [];              // { minX, maxX, minZ, maxZ, h } — solid props
const grid = new Map();          // spatial bucket for collision
const CELL = 16;

function bucketKey(x, z) { return Math.floor(x / CELL) + ',' + Math.floor(z / CELL); }
function addToGrid(b) {
  const x0 = Math.floor(b.minX / CELL), x1 = Math.floor(b.maxX / CELL);
  const z0 = Math.floor(b.minZ / CELL), z1 = Math.floor(b.maxZ / CELL);
  for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
    const k = gx + ',' + gz;
    let a = grid.get(k);
    if (!a) { a = []; grid.set(k, a); }
    a.push(b);
  }
}

const texLoader = new THREE.TextureLoader();
const statusEl = document.getElementById('status');
const totalEl = document.getElementById('panels');

let worldArt = null;

async function boot() {
  statusEl.textContent = '读取霍金斯世界数据…';
  const data = await fetch('./assets/world/world3d.json').then(r => r.json());
  Object.assign(WORLD, {
    tileM: data.tileM, cols: data.cols, rows: data.rows,
    worldW: data.worldW, worldD: data.worldD,
  });
  statusEl.textContent = '载入地面贴图…';

  // ---- ground: the stitched map art, exactly one copy over the world ----
  worldArt = await new Promise((res, rej) => texLoader.load(data.art, res, undefined, rej));
  worldArt.colorSpace = THREE.SRGBColorSpace;
  worldArt.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  worldArt.wrapS = worldArt.wrapT = THREE.ClampToEdgeWrapping;

  const groundMat = new THREE.MeshStandardMaterial({ map: worldArt, roughness: 0.97, metalness: 0.0 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.worldW, WORLD.worldD), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  ground.receiveShadow = true;
  scene.add(ground);

  // ---- Verdant Forest ground detail (Leon Lin / Leonxlnx; textures: PBR
  // sets by Rob Tuytel, Poly Haven, CC0 — see assets/textures/credits.txt).
  // The map art keeps the town layout; this tiled forest-floor PBR overlay
  // (colour brightened 50% toward white for Multiply) breaks up the flat
  // 4 m colour tiles. Visual only, no physics.
  const detailColor = await new Promise((res, rej) => texLoader.load('./assets/textures/verdant-ground-color.jpg', res, undefined, rej));
  detailColor.colorSpace = THREE.SRGBColorSpace;
  detailColor.wrapS = detailColor.wrapT = THREE.RepeatWrapping;
  detailColor.repeat.set(200, 114);
  detailColor.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const detailNormal = await new Promise((res, rej) => texLoader.load('./assets/textures/verdant-ground-normal.jpg', res, undefined, rej));
  detailNormal.wrapS = detailNormal.wrapT = THREE.RepeatWrapping;
  detailNormal.repeat.set(200, 114);
  detailNormal.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const detailMat = new THREE.MeshStandardMaterial({
    map: detailColor, normalMap: detailNormal, normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.98, metalness: 0, transparent: true, opacity: 0.5,
    blending: THREE.MultiplyBlending, depthWrite: false,
  });
  const detail = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.worldW, WORLD.worldD), detailMat);
  detail.rotation.x = -Math.PI / 2;
  detail.position.y = 0.05;
  detail.receiveShadow = true;
  scene.add(detail);

  // a skirt so the horizon does not show the void past the map edge
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x839c98, roughness: 1 });
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.worldW + 4000, WORLD.worldD + 4000), skirtMat);
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.y = -0.6;
  scene.add(skirt);

  statusEl.textContent = `生成 ${data.buildings.length} 栋建筑…`;
  buildCity(data);
  buildVegetation(data);
  buildWater(data);
  buildProps(data);

  spawnPlayer(data);
  statusEl.textContent = '载入真人角色…';
  await loadScans();
  loadStory();
  buildActor(story.hero);
  initParticles();
  spawnNPCs(6);
  updateHpBar();
  statusEl.textContent = '就绪 — 点击开始';
  log(`世界载入：${data.cols}×${data.rows} 格 / ${data.buildings.length} 栋建筑 / ${data.roadCount || data.roads.length} 条道路格`);
  initPhysics();
}

// Rapier boots in the background: the WASM module is 3.4 MB of base64 and
// compiling it costs a second or two, which must not stall the first frame.
// Until it resolves, updatePlayer keeps using the hand-written gravity and
// 2D grid, so the two paths have to agree on what state.pos means — both are
// feet-on-ground world units.
let physReady = false;
async function initPhysics() {
  try {
    const info = await physics.init({ start: state.pos });
    for (const b of buildings) physics.addStaticBox(b.minX, 0, b.minZ, b.maxX, b.h, b.maxZ);
    // Tree trunks and solid props were visual-only before — the player walked
    // straight through every trunk and trash can. Give them colliders too.
    for (const t of treeSpots) physics.addStaticBox(t.x - 0.25, 0, t.z - 0.25, t.x + 0.25, 3, t.z + 0.25);
    for (const p of propBoxes) physics.addStaticBox(p.minX, 0, p.minZ, p.maxX, p.h, p.maxZ);
    physics.setPlayerPosition(state.pos.x, state.pos.y, state.pos.z);
    physReady = true;
    log(`物理：Rapier ${info.version} · ${buildings.length} 栋建筑 + ${treeSpots.length} 棵树 + ${propBoxes.length} 个物件碰撞体`);
  } catch (err) {
    console.warn('Rapier 初始化失败，回退到网格碰撞', err);
    log('物理引擎未启用 — 使用简化碰撞', 'warn');
  }
}

// =========================================================================
//  SHARED GEOMETRY BUILDER
//
//  Every building is one merged mesh: a wall body, a gable or flat roof, and a
//  cornice. Merging keeps the whole city at two draw calls while each house
//  still gets its own pitch, height and palette — which is what separates this
//  from a field of identical boxes.
// =========================================================================
class GeoAcc {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.col = []; }

  // `uvFace(i)` receives the vertex index within the (non-indexed) geometry
  // and returns a [u, v] pair, so each face can sample a different atlas cell.
  add(geo, matrix, color, uvFace) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    const v = new THREE.Vector3(), nv = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      this.pos.push(v.x, v.y, v.z);
      nv.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.nrm.push(nv.x, nv.y, nv.z);
      const t = uvFace ? uvFace(i, u.getX(i), u.getY(i)) : [u.getX(i), u.getY(i)];
      this.uv.push(t[0], t[1]);
      this.col.push(color.r, color.g, color.b);
    }
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

// =========================================================================
//  FACADE AND ROOF TEXTURES
//
//  Every texture below is drawn to cover exactly one 3.6 m square in the
//  world, and is tinted per building by the vertex colour, so a single set of
//  grey-scale patterns yields any number of paint colours. Walls and roofs are
//  separate material families (one draw call each per pattern) rather than an
//  atlas, because tiling a sub-rect of an atlas needs a custom shader and its
//  mip level jumps at every cell seam — with real textures the GPU filters
//  them for free.
//
//    walls: clapboard · brick · stucco · board & batten · cedar shake
//    roofs: asphalt · architectural shingle · standing seam · wood shingle · slate
//
//  A house additionally gets a porch, a chimney, steps and a door, so shape
//  carries as much of the variety as the surface does.
// =========================================================================
const TILE_M = 3.6;                  // metres covered by one wall/roof tile

// deterministic per-building pseudo-random stream
function hash32(n) {
  n = (n ^ 61) ^ (n >>> 16);
  n = n + (n << 3);
  n = n ^ (n >>> 4);
  n = Math.imul(n, 0x27d4eb2d);
  n = n ^ (n >>> 15);
  return n >>> 0;
}
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function noiseFill(g, x, y, w, h, amount, alpha) {
  const img = g.getImageData(x, y, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, x, y);
}

// One storey of wall in a given finish, with a window centred.
function drawWall(g, ox, oy, S, kind, opts = {}) {
  const { windows = 1, glass = false, boards = 0 } = opts;
  g.save();
  g.beginPath(); g.rect(ox, oy, S, S); g.clip();
  g.translate(ox, oy);

  // ---- base surface
  if (kind === 'clapboard') {
    g.fillStyle = '#efece4'; g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 12) {
      g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(0, y, S, 2);
      g.fillStyle = 'rgba(255,255,255,0.30)'; g.fillRect(0, y + 2, S, 1);
    }
  } else if (kind === 'brick') {
    g.fillStyle = '#e8e2d8'; g.fillRect(0, 0, S, S);   // mortar
    const bw = 30, bh = 13;
    for (let row = 0, y = 0; y < S; y += bh, row++) {
      const off = (row % 2) * (bw / 2);
      for (let x = -bw; x < S; x += bw) {
        const v = 235 + Math.floor(Math.random() * 18);
        g.fillStyle = `rgb(${v},${Math.round(v * 0.96)},${Math.round(v * 0.9)})`;
        g.fillRect(x + off + 1.5, y + 1.5, bw - 3, bh - 3);
      }
    }
  } else if (kind === 'stucco') {
    g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) {
      const r = Math.random() * 2.2;
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.07})`;
      g.beginPath(); g.arc(Math.random() * S, Math.random() * S, r, 0, 7); g.fill();
    }
  } else {                                                        // board & batten
    g.fillStyle = '#f0ede5'; g.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 26) {
      g.fillStyle = 'rgba(0,0,0,0.13)'; g.fillRect(x, 0, 2, S);
      g.fillStyle = 'rgba(255,255,255,0.26)'; g.fillRect(x + 2, 0, 2, S);
    }
  }

  // ---- window(s)
  const wy = 62, wh = 108, ww = 66;
  const slots = windows === 1 ? [S / 2] : windows === 2 ? [S * 0.29, S * 0.71] : [];
  for (const cx of slots) {
    const x = cx - ww / 2;
    // trim / casing
    g.fillStyle = '#e6e2d6'; g.fillRect(x - 9, wy - 9, ww + 18, wh + 22);
    // sash: frame
    g.fillStyle = '#d8d3c5'; g.fillRect(x, wy, ww, wh);
    // glass with sky reflection
    const gr = g.createLinearGradient(0, wy, 0, wy + wh);
    gr.addColorStop(0, '#a9c6dd'); gr.addColorStop(0.42, '#5c7d96');
    gr.addColorStop(1, '#2b3b48');
    g.fillStyle = gr; g.fillRect(x + 6, wy + 6, ww - 12, wh - 12);
    // muntins
    g.strokeStyle = '#ded9cb'; g.lineWidth = 5;
    g.beginPath();
    g.moveTo(x + ww / 2, wy + 6); g.lineTo(x + ww / 2, wy + wh - 6);
    g.moveTo(x + 6, wy + wh / 2); g.lineTo(x + ww - 6, wy + wh / 2);
    g.stroke();
    // sill
    g.fillStyle = '#e9e5d8'; g.fillRect(x - 11, wy + wh, ww + 22, 10);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x - 11, wy + wh + 10, ww + 22, 4);
    // shutters, optional
    if (boards) {
      for (const sx of [x - 34, x + ww + 10]) {
        g.fillStyle = '#5c6a54'; g.fillRect(sx, wy - 4, 24, wh + 8);
        for (let sy = 0; sy < wh + 8; sy += 6) {
          g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(sx + 2, wy - 4 + sy, 20, 2);
        }
      }
    }
  }
  g.restore();
}

// A storefront: big plate glass, a bulkhead below, a fascia band above.
function drawShopfront(g, ox, oy, S) {
  g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip(); g.translate(ox, oy);
  g.fillStyle = '#cfc6b6'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 14) { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, y, S, 3); }

  // fascia
  g.fillStyle = '#31404c'; g.fillRect(0, 118, S, 44);
  g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(0, 120, S, 3);
  // glass panes
  const gy = 176, gh = 58, pw = 54;
  for (let x = 12; x + pw < S - 8; x += pw + 8) {
    const gr = g.createLinearGradient(0, gy, 0, gy + gh);
    gr.addColorStop(0, '#8fb2c8'); gr.addColorStop(0.4, '#3f5f75'); gr.addColorStop(1, '#22303b');
    g.fillStyle = gr; g.fillRect(x, gy, pw, gh);
    g.strokeStyle = '#b9b2a2'; g.lineWidth = 5; g.strokeRect(x, gy, pw, gh);
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.beginPath(); g.moveTo(x + 6, gy + gh); g.lineTo(x + 26, gy); g.lineTo(x + 38, gy); g.lineTo(x + 18, gy + gh); g.fill();
  }
  // bulkhead + kick plate
  g.fillStyle = '#7a6f60'; g.fillRect(0, 234, S, 22);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 234, S, 4);
  g.restore();
}

// These two cells are drawn filling the whole cell, because they are mapped
// onto a quad of exactly the cell's aspect — a door or a garage door is a
// panel applied to a wall, not a repeating facade tile.
function drawGarage(g, ox, oy, S) {
  g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip(); g.translate(ox, oy);
  g.fillStyle = '#ded9cc'; g.fillRect(0, 0, S, S);
  g.fillStyle = '#e6e1d4'; g.fillRect(6, 6, S - 12, S - 12);
  for (let i = 0; i < 5; i++) {
    const py = 10 + i * ((S - 26) / 5);
    g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 3;
    g.strokeRect(16, py, S - 32, (S - 26) / 5 - 6);
    g.fillStyle = 'rgba(255,255,255,0.30)';
    g.fillRect(16, py, S - 32, 3);
  }
  g.fillStyle = 'rgba(0,0,0,0.30)'; g.fillRect(0, S - 10, S, 10);
  g.fillStyle = '#8f887a'; g.fillRect(S / 2 - 4, 172, 8, 26);
  g.restore();
}

function drawDoor(g, ox, oy, S) {
  g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip(); g.translate(ox, oy);
  // casing around the leaf
  g.fillStyle = '#e8e3d6'; g.fillRect(0, 0, S, S);
  g.fillStyle = '#d2ccbc'; g.fillRect(12, 8, S - 24, S - 8);
  // the leaf itself
  g.fillStyle = '#43322a'; g.fillRect(22, 16, S - 44, S - 16);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = 'rgba(255,255,255,0.05)';
    g.fillRect(30, 26 + i * 42, S - 60, 10);
  }
  // glazing in the top third
  const gr = g.createLinearGradient(0, 30, 0, 96);
  gr.addColorStop(0, '#9dc0d8'); gr.addColorStop(0.55, '#4a6478'); gr.addColorStop(1, 'rgba(30,44,56,0.75)');
  g.fillStyle = gr; g.fillRect(34, 30, S - 68, 62);
  g.strokeStyle = '#b9b09d'; g.lineWidth = 4;
  g.beginPath();
  g.moveTo(S / 2, 30); g.lineTo(S / 2, 92);
  g.moveTo(34, 61); g.lineTo(S - 34, 61);
  g.stroke();
  // knob + kick plate
  g.fillStyle = '#c9b26a'; g.beginPath(); g.arc(S - 42, 148, 6, 0, 7); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(22, S - 22, S - 44, 6);
  g.restore();
}

// Roof surfaces. All are drawn in near-white so the per-building roof colour
// tints them, but the pattern differs so a street of houses is not uniform.
function drawRoof(g, ox, oy, S, kind) {
  g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip(); g.translate(ox, oy);
  g.fillStyle = '#f6f6f4'; g.fillRect(0, 0, S, S);

  if (kind === 'asphalt') {
    for (let y = 0; y < S; y += 16) {
      const off = (Math.floor(y / 16) % 2) * 16;
      for (let x = -32; x < S; x += 32) {
        const v = 232 + Math.floor(Math.random() * 20);
        g.fillStyle = `rgb(${v},${v},${v - 2})`;
        g.fillRect(x + off + 1, y + 1, 30, 13);
      }
      g.fillStyle = 'rgba(0,0,0,0.20)'; g.fillRect(0, y + 14, S, 2);
    }
  } else if (kind === 'metal') {
    for (let x = 0; x < S; x += 16) {
      const v = 236 + Math.round(16 * Math.sin(x / 16));
      g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 14, S);
      g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(x + 13, 0, 3, S);
    }
    for (let y = 0; y < S; y += 64) { g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(0, y, S, 3); }
  } else if (kind === 'weathered') {
    for (let y = 0; y < S; y += 10) {
      const v = 205 + Math.floor(Math.random() * 45);
      g.fillStyle = `rgb(${v},${v},${Math.max(0, v - 6)})`; g.fillRect(0, y, S, 9);
      g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(0, y + 9, S, 1);
    }
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(90,80,60,${0.05 + Math.random() * 0.1})`;
      g.fillRect(Math.random() * S, Math.random() * S, 2 + Math.random() * 20, 2 + Math.random() * 8);
    }
  } else {
    // clay tile: overlapping scallops
    for (let y = 0; y < S; y += 18) {
      const off = (Math.floor(y / 18) % 2) * 9;
      for (let x = -18; x < S; x += 18) {
        g.fillStyle = 'rgba(0,0,0,0.22)';
        g.beginPath(); g.arc(x + off + 9, y + 18, 9, Math.PI, 0); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.20)';
        g.beginPath(); g.arc(x + off + 9, y + 16, 8, Math.PI, 0); g.fill();
      }
    }
  }
  g.restore();
}

// -------------------------------------------------------------------------
//  Each finish is its own tile, never an atlas cell. A wall's UVs are written
//  in metres / TILE_M by the geometry builder, so one tile covers exactly
//  3.6 m on a shed and on a warehouse alike, courses line up between
//  neighbouring buildings, and the GPU mip filter has no seams to jump over.
// -------------------------------------------------------------------------
const SURF = new Map();

function makeSurface(draw, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, 0, 0, size);
  noiseFill(g, 0, 0, size, size, 7);       // kill the plastic-flat look
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function surface(key, draw) {
  let t = SURF.get(key);
  if (!t) { t = makeSurface(draw); SURF.set(key, t); }
  return t;
}

// A wall finish keyed by (material, window count, shutters): the painter bakes
// the window in, so the key must carry it or every street shares one facade.
const wallSurface = (kind, opts = {}) =>
  surface(`w:${kind}:${opts.windows || 1}:${opts.boards ? 1 : 0}`,
    g => drawWall(g, 0, 0, 256, kind, opts));
const roofSurface = kind => surface('r:' + kind, g => drawRoof(g, 0, 0, 256, kind));
const SHOP_KEY = 'shop', GARAGE_KEY = 'garage', DOOR_KEY = 'door';
surface(SHOP_KEY, drawShopfront);
surface(GARAGE_KEY, drawGarage);
surface(DOOR_KEY, drawDoor);

// Four side quads of a body, no top and no bottom: a house's top is hidden by
// its roof and a shop's roof is drawn with roof material, so a wall texture is
// never stretched over either. UVs are metres / TILE_M on every face.
function makeWalls(w, h, d) {
  const hw = w / 2, hd = d / 2;
  const pos = [], nrm = [], uv = [];
  const quad = (a, b, c, e, n, uw, uh) => {
    // a,b,c,e counter-clockwise seen from outside; uw/uh are face extent in m
    for (const [p, u, v] of [[a, 0, 0], [b, uw, 0], [c, uw, uh], [a, 0, 0], [c, uw, uh], [e, 0, uh]]) {
      pos.push(...p); nrm.push(...n);
      uv.push(u / TILE_M, v / TILE_M);
    }
  };
  quad([-hw, 0, hd], [hw, 0, hd], [hw, h, hd], [-hw, h, hd], [0, 0, 1], w, h);   // +z
  quad([hw, 0, -hd], [-hw, 0, -hd], [-hw, h, -hd], [hw, h, -hd], [0, 0, -1], w, h); // -z
  quad([hw, 0, hd], [hw, 0, -hd], [hw, h, -hd], [hw, h, hd], [1, 0, 0], d, h);   // +x
  quad([-hw, 0, -hd], [-hw, 0, hd], [-hw, h, hd], [-hw, h, -hd], [-1, 0, 0], d, h); // -x
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// A flat plane facing up, used for a shop roof. UVs in metres / TILE_M.
function makeDeck(w, d) {
  const hw = w / 2, hd = d / 2;
  const g = new THREE.PlaneGeometry(w, d);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / TILE_M, uv.getY(i) * d / TILE_M);
  return g.rotateX(-Math.PI / 2).translate(0, 0, 0).clone();
}

// A gable roof: two slopes meeting at a ridge, plus the two triangular ends.
// UVs are metres / TILE_M on both slopes, so shingle rows run at the same
// scale no matter how big the house is.
function makeGable(w, d, rise) {
  const hw = w / 2, hd = d / 2;
  const pos = [], nrm = [], uv = [];
  const K = 1 / TILE_M;
  const tri = (a, b, c, ua, ub, uc, n) => {
    pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) nrm.push(n[0], n[1], n[2]);
    uv.push(...ua, ...ub, ...uc);
  };
  // ridge runs along x when the house is wider than deep
  const alongX = w >= d;
  const slope = Math.hypot(hd, rise);
  const len = (alongX ? w : d) * K;          // distance along the ridge, in tiles
  const run = slope * K;                     // distance up the slope, in tiles

  if (alongX) {
    const nFront = [0, hd / slope, rise / slope], nBack = [0, -hd / slope, rise / slope];
    tri([-hw, 0, hd], [hw, 0, hd], [hw, rise, 0], [0, 0], [len, 0], [len, run], nFront);
    tri([-hw, 0, hd], [hw, rise, 0], [-hw, rise, 0], [0, 0], [len, run], [0, run], nFront);
    tri([hw, 0, -hd], [-hw, 0, -hd], [-hw, rise, 0], [0, 0], [len, 0], [len, run], nBack);
    tri([hw, 0, -hd], [-hw, rise, 0], [hw, rise, 0], [0, 0], [len, run], [0, run], nBack);
  } else {
    const nRight = [rise / slope, hd / slope, 0], nLeft = [-rise / slope, hd / slope, 0];
    tri([hw, 0, hd], [hw, 0, -hd], [0, rise, -hd], [0, 0], [len, 0], [len, run], nRight);
    tri([hw, 0, hd], [0, rise, -hd], [0, rise, hd], [0, 0], [len, run], [0, run], nRight);
    tri([-hw, 0, -hd], [-hw, 0, hd], [0, rise, hd], [0, 0], [len, 0], [len, run], nLeft);
    tri([-hw, 0, -hd], [0, rise, hd], [0, rise, -hd], [0, 0], [len, run], [0, run], nLeft);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// The triangular ends under a gable. They are wall, not roof, so they are a
// separate geometry added with the facade texture; without them the house is
// open at both ends and the interior shows through.
function makeGableEnds(w, d, rise) {
  const hw = w / 2, hd = d / 2;
  const pos = [], nrm = [], uv = [];
  const K = 1 / TILE_M;
  const alongX = w >= d;
  const tri = (a, b, c, n) => {
    pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) nrm.push(...n);
    // plan-projected UVs so the wall texture keeps its scale on the triangle
    uv.push(a[0] * K, a[1] * K, b[0] * K, b[1] * K, c[0] * K, c[1] * K);
  };
  if (alongX) {
    tri([hw, 0, hd], [hw, 0, -hd], [hw, rise, 0], [1, 0, 0]);
    tri([-hw, 0, -hd], [-hw, 0, hd], [-hw, rise, 0], [-1, 0, 0]);
  } else {
    tri([-hw, 0, hd], [hw, 0, hd], [0, rise, hd], [0, 0, 1]);
    tri([hw, 0, -hd], [-hw, 0, -hd], [0, rise, -hd], [0, 0, -1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// =========================================================================
//  CITY
// =========================================================================
function buildCity(data) {
  const acc = new GeoAcc();
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // Painters for the pieces that are not part of the merged body. A body's
  // finish is chosen per building and streamed into its own merge bucket, so
  // one street is clapboard, brick, stucco and batten at once rather than the
  // whole town sharing a single facade.
  const WALL_KINDS = ['clapboard', 'brick', 'stucco', 'batten'];
  const ROOF_KINDS = ['asphalt', 'shingle', 'metal', 'weathered'];
  const styleOf = b => {
    const r = rng(hash32((b.x * 73856093) ^ (b.y * 19349663) ^ (b.w * 83492791) ^ b.d));
    const wallKind = b.style === 'house' ? WALL_KINDS[(r() * WALL_KINDS.length) | 0]
                                         : (r() < 0.6 ? 'brick' : 'stucco');
    const roofKind = ROOF_KINDS[(r() * ROOF_KINDS.length) | 0];
    const wallWindows = b.w > 6.5 ? 2 : 1;
    return { wallKind, roofKind, wallWindows, shutters: b.style === 'house' && r() < 0.35 };
  };

  // merge buckets, one per surface. Each becomes one mesh, so a town of 136
  // buildings costs roughly a dozen draw calls and each surface still tiles
  // at a real physical scale.
  const buckets = new Map();
  const bucket = (key, surfaceKey) => {
    let bk = buckets.get(key);
    if (!bk) { bk = { acc: new GeoAcc(), surfaceKey }; buckets.set(key, bk); }
    return bk.acc;
  };

  const place = (geo, x, y, z, color, acc) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    acc.add(geo, dummy.matrix, color);
  };

  for (const b of data.buildings) {
    const cx = toSceneX(b.x + b.w / 2);
    const cz = toSceneZ(b.y + b.d / 2);
    const h = b.h;
    const w = b.w, d = b.d;
    const st = styleOf(b);
    const wallCol = col.set(b.wall).clone();
    const roofCol = col.set(b.roof).clone();
    const wacc = bucket(`w:${st.wallKind}:${st.wallWindows}:${st.shutters ? 1 : 0}`,
                        `w:${st.wallKind}:${st.wallWindows}:${st.shutters ? 1 : 0}`);
    const racc = bucket('r:' + st.roofKind, 'r:' + st.roofKind);

    // ---- body: four wall quads in real-metre UVs ----
    place(makeWalls(w, h, d), cx, 0, cz, wallCol, wacc);

    if (b.style === 'house') {
      // pitch by footprint: small sheds get steep roofs, wide ones shallow
      const rise = Math.min(3.4, Math.max(1.5, Math.min(w, d) * 0.26));
      // gable ends are wall, drawn just inside the wall plane so they close the attic
      place(makeGableEnds(w * 0.995, d * 0.995, rise), cx, h, cz, wallCol, wacc);
      // then the shingled slopes, overhanging the walls
      place(makeGable(w * 1.06, d * 1.06, rise), cx, h, cz, roofCol, racc);
      // eave shadow band under the overhang
      place(makeWalls(w * 1.1, 0.22, d * 1.1), cx, h - 0.22, cz,
            roofCol.clone().multiplyScalar(0.55), racc);

      // chimney on two houses in three, offset off the ridge so it reads
      const rr = rng(hash32((b.x * 92837111) ^ (b.y * 689287499) ^ 3));
      if (rr() < 0.66) {
        const chW = 0.62, chH = Math.min(1.9, rise + 0.55);
        const ox = (rr() - 0.5) * w * 0.5, oz = (rr() - 0.5) * d * 0.34;
        place(makeWalls(chW, chH, chW), cx + ox, h + rise * 0.42, cz + oz, wallCol, wacc);
        place(makeWalls(chW * 1.28, 0.14, chW * 1.28), cx + ox, h + rise * 0.42 + chH, cz + oz,
              roofCol.clone().multiplyScalar(0.5), racc);
      }
    } else {
      // commercial block: flat roof deck, a parapet rim and a cornice
      place(makeDeck(w, d), cx, h + 0.02, cz, roofCol, racc);
      place(makeWalls(w * 1.05, 0.44, d * 1.05), cx, h, cz,
            roofCol.clone().multiplyScalar(0.86), racc);
      // rooftop plant: a small box offset from centre, deterministic per index
      const seed = Math.abs(b.tiles * 7 + b.w + b.d) % 5;
      if (seed < 3) {
        place(makeWalls(w * 0.22, 0.9, d * 0.22),
              cx + (seed - 1) * w * 0.16, h + 0.44, cz + (seed - 1) * d * 0.14,
              roofCol.clone().multiplyScalar(0.6), racc);
      }
    }

    const minX = cx - w / 2, maxX = cx + w / 2;
    const minZ = cz - d / 2, maxZ = cz + d / 2;
    const rec = { minX, maxX, minZ, maxZ, h };
    buildings.push(rec);
    addToGrid(rec);
  }

  for (const { acc, surfaceKey } of buckets.values()) {
    const isRoof = surfaceKey.startsWith('r:');
    const key = surfaceKey.slice(2);
    const tex = isRoof ? roofSurface(key)
                       : wallSurface(key.split(':')[0], {
                           windows: +key.split(':')[1] || 1,
                           boards: +key.split(':')[2] || 0,
                         });
    const mesh = new THREE.Mesh(acc.build(), new THREE.MeshStandardMaterial({
      map: tex, vertexColors: true, roughness: isRoof ? 0.96 : 0.9, metalness: 0.02,
    }));
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    buildingRoot.add(mesh);
  }

  totalEl.textContent = data.buildings.length;
  log(`城市：${data.buildings.length} 栋建筑（坡屋顶 / 平屋顶 · 程序化立面 · ${buckets.size} 种材质）`);
}

// =========================================================================
//  VEGETATION
//
//  A forest cell becomes a tree only if the map art under it is dark green;
//  the veg class also contains lawns and brown grass, which stay flat. Trees
//  are three stacked cones with per-instance tone and rotation, which reads as
//  a conifer rather than a traffic cone.
// =========================================================================
// Merge plain geometries (no per-vertex colour) so one instanced mesh can
// carry a whole multi-part tree.
function mergeGeos(parts) {
  const pos = [], nrm = [], uv = [];
  for (const { geo, matrix } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    const v = new THREE.Vector3(), nv = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      pos.push(v.x, v.y, v.z);
      nv.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      nrm.push(nv.x, nv.y, nv.z);
      if (u) uv.push(u.getX(i), u.getY(i)); else uv.push(0, 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

// A conifer: seven overlapping skirts of decreasing radius. Flat shading on
// cones alone reads as a plastic Christmas tree, so the skirts are irregular
// and offset; the silhouette gets the tiered edge a real spruce has.
function makeConifer() {
  const m = new THREE.Matrix4();
  const parts = [];
  const tiers = 7;
  for (let i = 0; i < tiers; i++) {
    const f = i / (tiers - 1);
    const r = 1.85 * (1 - f * 0.78) * (i % 2 ? 0.88 : 1.0);
    const h = 2.5 * (1 - f * 0.34);
    const y = 1.5 + f * 5.4;
    const geo = new THREE.ConeGeometry(r, h, 7, 1, true);   // open: no lid
    m.makeTranslation(0, y, 0);
    parts.push({ geo, matrix: m.clone() });
  }
  return mergeGeos(parts);
}

// A broadleaf: four icosahedron blobs around a short crown. These fill the
// roadside and yards, so the forest is not a single repeated species.
function makeBroadleaf() {
  const m = new THREE.Matrix4();
  const parts = [];
  const blobs = [
    [0, 3.9, 0, 1.85],
    [-1.15, 3.35, 0.35, 1.35],
    [1.05, 3.5, -0.5, 1.4],
    [0.2, 4.85, 0.55, 1.25],
  ];
  for (const [x, y, z, r] of blobs) {
    const geo = new THREE.IcosahedronGeometry(r, 0);
    m.makeTranslation(x, y, z);
    parts.push({ geo, matrix: m.clone() });
  }
  return mergeGeos(parts);
}

// Real scanned trees. The procedural cones read as plastic Christmas trees;
// these are photogrammetry captures from Poly Haven (CC0), decimated from
// ~2M triangles to 60k so 1200 instances stay inside a browser's budget.
const TREE_FILES = {
  conifer: 'assets/models/trees/fir_tree.glb',
  broad: 'assets/models/trees/tree_broad.glb',
};

// The leaf/twig primitives are card soup: thousands of disconnected leaf
// polygons with no shared edges, so an edge-collapse simplifier has nothing to
// collapse — which is why the offline Blender pass could not touch them. Their
// textures are RGB PNGs with no alpha channel either, so the "leaves" are real
// geometry, not alpha cards. Snapping vertices to a grid and dropping the
// triangles that degenerate does reduce them, in O(n), so it runs once here at
// load. Normals and UVs are averaged per cell; a cell whose normals cancel out
// falls back to +Y so the leaf does not shade black.
function clusterDecimate(geo, cell) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const n = pos.count;
  const map = new Map();
  const remap = new Int32Array(n);
  const P = [], N = [], U = [], C = [];
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const gx = Math.round(x / cell), gy = Math.round(y / cell), gz = Math.round(z / cell);
    const k = gx + ',' + gy + ',' + gz;
    let idx = map.get(k);
    if (idx === undefined) {
      idx = P.length / 3;
      map.set(k, idx);
      P.push(gx * cell, gy * cell, gz * cell);
      N.push(0, 0, 0);
      U.push(0, 0);
      C.push(0);
    }
    remap[i] = idx;
    if (nor) { N[idx * 3] += nor.getX(i); N[idx * 3 + 1] += nor.getY(i); N[idx * 3 + 2] += nor.getZ(i); }
    if (uv) { U[idx * 2] += uv.getX(i); U[idx * 2 + 1] += uv.getY(i); }
    C[idx]++;
  }
  for (let i = 0; i < C.length; i++) {
    const c = C[i] || 1;
    if (nor) {
      let nx = N[i * 3] / c, ny = N[i * 3 + 1] / c, nz = N[i * 3 + 2] / c;
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-4) { nx /= len; ny /= len; nz /= len; } else { nx = 0; ny = 1; nz = 0; }
      N[i * 3] = nx; N[i * 3 + 1] = ny; N[i * 3 + 2] = nz;
    }
    if (uv) { U[i * 2] /= c; U[i * 2 + 1] /= c; }
  }
  const src = geo.index ? geo.index.array : null;
  const triCount = src ? src.length / 3 : n / 3;
  const I = [];
  for (let t = 0; t < triCount; t++) {
    const a = remap[src ? src[t * 3] : t * 3];
    const b = remap[src ? src[t * 3 + 1] : t * 3 + 1];
    const c = remap[src ? src[t * 3 + 2] : t * 3 + 2];
    if (a === b || b === c || a === c) continue;
    I.push(a, b, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  g.computeBoundingSphere();
  return g;
}

const LEAF_RE = /twig|leaf|leaves|needle/i;
function decimateFoliage(o) {
  const name = (o.material && o.material.name) || '';
  if (!LEAF_RE.test(name)) return o.geometry;
  const geo = o.geometry;
  if (geo.userData.__dec) return geo.userData.__dec;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const maxDim = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z);
  const cell = maxDim * 0.03;
  const before = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
  const t0 = performance.now();
  const g = clusterDecimate(geo, cell);
  console.log(`[veg] ${name}: ${before} -> ${g.index.count / 3} tris (cell ${cell.toFixed(3)}, ${(performance.now() - t0).toFixed(1)} ms)`);
  geo.userData.__dec = g;
  return g;
}

// Every vegetation chunk, so the frame loop can distance-cull them.
const vegChunks = [];

function buildVegetation(data) {
  const tiles = data.forest || [];
  if (!tiles.length) return;

  // scatter: one tree per 2x2 forest cells, offset so trunks do not line up
  const spots = [];
  for (const t of tiles) {
    if ((t.x * 7 + t.y * 13) % 4 !== 0) continue;
    spots.push({
      x: toSceneX((t.x + 0.35 + Math.random() * 0.3) * WORLD.tileM),
      z: toSceneZ((t.y + 0.35 + Math.random() * 0.3) * WORLD.tileM),
      s: 0.75 + Math.random() * 0.6,
      rot: Math.random() * Math.PI * 2,
      tone: Math.random(),
    });
  }

  // Tree trunks are solid: record them for the Rapier colliders (initPhysics)
  // and for the 2D grid, so NPCs and the camera boom treat trunks as walls.
  treeSpots = spots.map(p => ({ x: p.x, z: p.z }));
  for (const p of spots) {
    addToGrid({ minX: p.x - 0.25, maxX: p.x + 0.25, minZ: p.z - 0.25, maxZ: p.z + 0.25, h: 3 });
  }

  // Two species, split deterministically by cell position so a patch of
  // woodland keeps a consistent mix instead of flickering when it reloads.
  const coniferSpots = [], broadSpots = [];
  for (const p of spots) ((p.x * 31 + p.z * 17) | 0) % 7 < 5 ? coniferSpots.push(p) : broadSpots.push(p);

  // Load both tree models, then instance them. The GLB carries its own
  // bark/leaf materials, so instances need no per-tree material work.
  const loader = new GLTFLoader();
  const loadTree = url => new Promise(res => loader.load(url, g => res(g), undefined,
    err => { console.warn('tree failed', url, err); res(null); }));

  Promise.all([loadTree(TREE_FILES.conifer), loadTree(TREE_FILES.broad)]).then(([cg, bg]) => {
    const dummy = new THREE.Object3D();

    // Pull the first mesh out of each GLB and reuse its geometry + materials.
    // Each glTF primitive becomes its own InstancedMesh so the alpha-tested
    // leaf cards keep their own material state.
    // Instancing every tree into one batch means the GPU draws all 1284 of
    // them even when almost all are behind the camera — an InstancedMesh is
    // one draw call with one bounding sphere, so there is nothing to cull.
    // Split each species into spatial chunks of CHUNK metres and let the
    // per-chunk bounding sphere take the frustum test.
    const CHUNK = 48;
    const collect = (gltf, list) => {
      const out = [];
      if (!gltf) return out;
      gltf.scene.updateMatrixWorld(true);

      const chunks = new Map();
      for (const p of list) {
        const key = (Math.floor(p.x / CHUNK) + ',' + Math.floor(p.z / CHUNK));
        let c = chunks.get(key);
        if (!c) { c = []; chunks.set(key, c); }
        c.push(p);
      }

      gltf.scene.traverse(o => {
        if (!o.isMesh) return;
        for (const pts of chunks.values()) {
          const mes = new THREE.InstancedMesh(decimateFoliage(o), o.material, pts.length);
          // Bounds for the whole chunk: the geometry's own sphere is a single
          // tree at the origin, which would cull the chunk the moment the
          // player looks away from world centre. Build one by hand from the
          // instance positions plus the tallest tree's half-extent.
          let cxs = 0, czs = 0, maxS = 0;
          for (const p of pts) { cxs += p.x; czs += p.z; maxS = Math.max(maxS, p.s); }
          cxs /= pts.length; czs /= pts.length;
          let r2 = 0;
          for (const p of pts) r2 = Math.max(r2, (p.x - cxs) ** 2 + (p.z - czs) ** 2);
          const half = maxS * 1.35 * (gltf.userData.baseScale || 1);
          mes.boundingSphere = new THREE.Sphere(
            new THREE.Vector3(cxs, half, czs), Math.sqrt(r2) + half * Math.SQRT2);
          pts.forEach((p, i) => {
            const s = p.s * (gltf.userData.baseScale || 1);
            dummy.position.set(p.x, 0, p.z);
            dummy.rotation.set(0, p.rot, 0);
            // Per-axis scale jitter keeps a chunk from reading as copies of
            // one tree while still letting three.js compute one bounds.
            dummy.scale.set(s * (0.92 + p.tone * 0.16), s * (0.9 + (1 - p.tone) * 0.22), s * (0.92 + p.tone * 0.16));
            dummy.updateMatrix();
            mes.setMatrixAt(i, dummy.matrix);
          });
          mes.instanceMatrix.needsUpdate = true;
          // Foliage does not cast shadows. The shadow pass re-renders every
          // instance into the 2048 map, and measured on this machine that pass
          // alone is worth ~6 fps of the ~17 the scene runs at. At eye level
          // the tree shadows land on ground the player is not looking at, so
          // the trade is invisible and the frame is a third faster.
          mes.castShadow = false;
          mes.receiveShadow = true;
          mes.frustumCulled = true;
          scene.add(mes);
          out.push(mes);
          vegChunks.push(mes);
        }
      });
      return out;
    };

    // The decimated scans are modelled at 4.6 m and 7 m; the console-style
    // scale wants a 6-9 m canopy, so trees get a modest boost.
    const conifers = collect(cg, coniferSpots);
    const broads = collect(bg, broadSpots);
    const n = conifers.length + broads.length;
    log(`植被：${tiles.length} 格林地 → ${spots.length} 棵树（${coniferSpots.length} 针叶 / ${broadSpots.length} 阔叶 · 真实扫描模型 ${n} 批）`);
  });
}

// =========================================================================
//  WATER
// =========================================================================
function buildWater(data) {
  if (!data.water.length) return;
  // One quad per drawn water cell. The cells tile exactly, so the surface
  // follows the shoreline the artist drew instead of the bounding box of an
  // irregular lake (which previously drowned the surrounding woods).
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x2f6f96, roughness: 0.16, metalness: 0.28, transparent: true, opacity: 0.88,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, data.water.length);
  const dummy = new THREE.Object3D();
  data.water.forEach((w, i) => {
    const c = w.c || WORLD.tileM;
    dummy.position.set(toSceneX(w.x + c / 2), 0.05, toSceneZ(w.y + c / 2));
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.scale.set(c, c, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.receiveShadow = true;
  scene.add(mesh);
  log(`水域：${data.water.length} 格水面`);
}

// =========================================================================
//  PROPS  — the map's own Unit objects (bushes, mailboxes, chests, ramps…)
// =========================================================================
const PROP_SIZE = {
  Bush: [1.4, 1.0, 1.4], Trashcan: [0.9, 1.1, 0.9], MailboxBreakable: [0.5, 1.3, 0.5],
  Chest: [1.2, 0.9, 0.8], Gnome: [0.5, 0.9, 0.5], Grave: [0.9, 1.4, 0.5],
  Toolbox: [0.8, 0.4, 0.5], Barrel: [0.9, 1.2, 0.9], HawkinsBarrel: [0.9, 1.2, 0.9],
  Crate: [1.1, 1.1, 1.1], BikeRamp: [2.4, 0.7, 1.6], WillPipe: [0.7, 2.0, 0.7],
  Telephone: [0.7, 2.0, 0.7], TV: [0.9, 0.7, 0.6], Fridge: [1.0, 1.9, 0.8],
  ArcadeMachines: [1.0, 2.0, 0.9], Sawhorse: [1.9, 1.0, 0.5], Tentacle: [1.6, 2.4, 1.6],
  BikeRamp_1: [2.4, 0.7, 1.6], BikeRamp_2: [2.4, 0.7, 1.6],
};

function buildProps(data) {
  const units = (data.objects || []).filter(o => o.type === 'Unit' && o.props && o.props.Proto);
  if (!units.length) return;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshStandardMaterial({ color: 0x6b7a5e, roughness: 0.95 });
  const mesh = new THREE.InstancedMesh(geo, mat, units.length);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const palette = { Bush: 0x35502f, Trashcan: 0x4a4f52, Chest: 0x7a5a2e, Grave: 0x8a8a86,
                    BikeRamp: 0x9b5a2a, WillPipe: 0x8a6a3a, Gnome: 0x9a4a4a, TV: 0x2a2d30 };

  units.forEach((u, i) => {
    const s = PROP_SIZE[u.props.Proto] || [0.9, 1.0, 0.9];
    dummy.position.set(toSceneX(u.mx), s[1] / 2, toSceneZ(u.my));
    // Solid props get a collider too — otherwise the player walks through
    // every trash can and chest. Bushes are soft foliage, gnomes and toolboxes
    // are too small to block anyone, so those stay pass-through.
    if (!['Bush', 'Gnome', 'Toolbox'].includes(u.props.Proto)) {
      const px = toSceneX(u.mx), pz = toSceneZ(u.my);
      const rec = { minX: px - s[0] / 2, maxX: px + s[0] / 2,
                    minZ: pz - s[2] / 2, maxZ: pz + s[2] / 2, h: s[1] };
      propBoxes.push(rec);
      addToGrid(rec);
    }
    dummy.scale.set(s[0], s[1], s[2]);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    col.set(palette[u.props.Proto] || 0x6b7a5e);
    mesh.setColorAt(i, col);
  });
  mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  log(`场景物件：${units.length} 个（原地图 Unit 层）`);
}

// =========================================================================
//  SKELETAL CHARACTER
// =========================================================================
let actor = null;
const HIP_Y = 0.95;

// Outfit palettes. The rig is one skinned mesh with per-vertex colours, so a
// new character costs a geometry rebuild and nothing else.
const PLAYER_LOOK = {
  skin: 0xc9a184, hair: 0x2b211c, shirt: 0x3d6b8c, pants: 0x33383f, shoe: 0x1d1a18,
};
const NPC_LOOKS = [
  { skin: 0xb98d6f, hair: 0x241a14, shirt: 0x6d4a30, pants: 0x2f3a48, shoe: 0x211c19 },
  { skin: 0xd0ab8a, hair: 0x4a3426, shirt: 0x8a3d38, pants: 0x3c3f46, shoe: 0x24201e },
  { skin: 0x9c7457, hair: 0x151110, shirt: 0x44523c, pants: 0x2b2f38, shoe: 0x1a1817 },
  { skin: 0xc8a689, hair: 0x6b4a2e, shirt: 0x54637a, pants: 0x3a3d42, shoe: 0x201d1b },
  { skin: 0xb08064, hair: 0x302218, shirt: 0xa07a4a, pants: 0x39424a, shoe: 0x231f1c },
  { skin: 0xd6b795, hair: 0x584033, shirt: 0x6a4a6b, pants: 0x30343c, shoe: 0x1e1b19 },
];

// -------------------------------------------------------------------------
//  RIG FACTORY
//
//  One skeleton, any number of bodies. The bone hierarchy and the skinned
//  geometry are the same for every humanoid, so the geometry is built once
//  and shared; only the skeleton and the material colour differ per instance.
//  That keeps a crowd of NPCs cheap enough to walk around in.
// -------------------------------------------------------------------------
const RIG_ORDER = ['hips', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'armL', 'forearmL',
  'shoulderR', 'armR', 'forearmR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];

// -------------------------------------------------------------------------
//  The body is built in *bind space* (absolute metres, feet at y=0) and each
//  piece is fully weighted to the bone that drives it. That pairing is the
//  whole trick: Skeleton() takes each bone's inverse bind matrix, so a vertex
//  authored in bind space sits exactly where it was modelled at rest and then
//  follows its bone the moment the pose changes. Authoring the pieces in
//  bone-local space instead (the obvious-looking thing to do) double-applies
//  the bone transform, and the figure scatters into loose blocks.
//
//  Shapes are capsules and spheres rather than boxes, so the silhouette reads
//  as a person at 20 m rather than as a stack of crates.
// -------------------------------------------------------------------------
const RIG_PARTS = [
  // [shape, args, [x,y,z], colorKey, bone]
  ['box', [0.30, 0.22, 0.20], [0, 0.96, 0], 'pants', 0],          // pelvis
  ['box', [0.34, 0.26, 0.21], [0, 1.16, 0], 'shirt', 1],          // waist
  ['box', [0.40, 0.28, 0.23], [0, 1.40, 0], 'shirt', 2],          // chest
  ['caps', [0.05, 0.06], [0, 1.58, 0], 'skin', 3],                // neck
  ['caps', [0.105, 0.10], [0, 1.72, 0], 'skin', 4],               // head
  ['sph', [0.118], [0, 1.775, -0.012], 'hair', 4],                // hair cap
  ['sph', [0.075], [-0.20, 1.55, 0], 'shirt', 5],                 // shoulder L
  ['sph', [0.075], [0.20, 1.55, 0], 'shirt', 8],                  // shoulder R
  ['caps', [0.055, 0.17], [-0.20, 1.43, 0], 'shirt', 6],          // upper arm L
  ['caps', [0.055, 0.17], [0.20, 1.43, 0], 'shirt', 9],           // upper arm R
  ['caps', [0.045, 0.18], [-0.20, 1.155, 0], 'skin', 7],          // forearm L
  ['caps', [0.045, 0.18], [0.20, 1.155, 0], 'skin', 10],          // forearm R
  ['sph', [0.055], [-0.20, 1.02, 0], 'skin', 7],                  // hand L
  ['sph', [0.055], [0.20, 1.02, 0], 'skin', 10],                  // hand R
  ['caps', [0.075, 0.29], [-0.105, 0.68, 0], 'pants', 11],        // thigh L
  ['caps', [0.075, 0.29], [0.105, 0.68, 0], 'pants', 14],         // thigh R
  ['caps', [0.055, 0.31], [-0.105, 0.25, 0], 'pants', 12],        // shin L
  ['caps', [0.055, 0.31], [0.105, 0.25, 0], 'pants', 15],         // shin R
  ['box', [0.11, 0.075, 0.25], [-0.105, 0.045, 0.045], 'shoe', 13],
  ['box', [0.11, 0.075, 0.25], [0.105, 0.045, 0.045], 'shoe', 16],
];

function partGeo(shape, args) {
  if (shape === 'box') return new THREE.BoxGeometry(...args);
  if (shape === 'caps') return new THREE.CapsuleGeometry(args[0], args[1], 4, 10);
  return new THREE.SphereGeometry(args[0], 12, 9);
}

function rigGeometry(palette) {
  const posArr = [], nrmArr = [], colArr = [], skinIdx = [], skinW = [];
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  for (const [shape, args, p, key, bone] of RIG_PARTS) {
    const g = partGeo(shape, args);
    g.applyMatrix4(m.makeTranslation(p[0], p[1], p[2]));
    const ng = g.index ? g.toNonIndexed() : g;
    const pp = ng.attributes.position.array, nn = ng.attributes.normal.array;
    c.set(palette[key]);
    for (let i = 0; i < pp.length; i += 3) {
      posArr.push(pp[i], pp[i + 1], pp[i + 2]);
      nrmArr.push(nn[i], nn[i + 1], nn[i + 2]);
      colArr.push(c.r, c.g, c.b);
      skinIdx.push(bone, 0, 0, 0);
      skinW.push(1, 0, 0, 0);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrmArr, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
  return geo;
}

// -------------------------------------------------------------------------
//  SCANNED PEOPLE
//
//  RenderPeople photogrammetry scans: real skin, real cloth, real faces —
//  ~6k triangles each with an 88-bone rig. They replace the procedural body
//  whenever their GLB has loaded, because a photographed human reads as a
//  person at any distance and a modelled one never does.
//
//  Their bone names are not ours, so `bindScanned()` re-exports them under the
//  names poseRig() drives. The A-pose bind is corrected once at bind time by
//  rotating the upper arms down; after that the same walk cycle applies.
// -------------------------------------------------------------------------
const SCAN_FILES = {
  mike: 'assets/models/people/mike_real.glb',
  eric: 'assets/models/people/eric.glb',
  claudia: 'assets/models/people/claudia.glb',
  carla: 'assets/models/people/carla.glb',
};
// The player is Mike himself: an AI-reconstructed photoreal body wearing the
// game's own outfit (brown jacket, red striped tee, jeans, white sneakers).
// The RenderPeople scans remain for the crowd, minus Mike's own slot.
const PLAYER_SCAN = 'mike';
const CROWD_SCANS = ['eric', 'claudia', 'carla'];
const SCAN_BONE_MAP = {
  hips: 'hip', spine: 'spine_01', chest: 'spine_03', neck: 'neck', head: 'head',
  shoulderL: 'shoulder_l', armL: 'upperarm_l', forearmL: 'lowerarm_l',
  shoulderR: 'shoulder_r', armR: 'upperarm_r', forearmR: 'lowerarm_r',
  thighL: 'upperleg_l', shinL: 'lowerleg_l', footL: 'foot_l',
  thighR: 'upperleg_r', shinR: 'lowerleg_r', footR: 'foot_r',
};
const SCAN_REST = {};          // filled by alignArms() at bind time

// Scans bind in a T-pose, and their bone-local axes are not world axes (the
// hips carry a 90° yaw and the thighs a 180° flip), so a fixed local euler
// correction cannot work. Measure the limb in world space instead and rotate
// the upper arm until it hangs down, keeping as much of the rest twist as
// possible. Everything below the shoulder follows automatically.
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion();
const DOWN = new THREE.Vector3(0, -1, 0);

function alignArms(model, bones) {
  model.updateMatrixWorld(true);
  for (const [armKey, foreKey] of [['armL', 'forearmL'], ['armR', 'forearmR']]) {
    const arm = bones[armKey], fore = bones[foreKey];
    if (!arm) continue;
    // current world direction of the upper arm
    arm.getWorldPosition(_v);
    if (fore) fore.getWorldPosition(_v2); else arm.children[0]?.getWorldPosition(_v2);
    if (!_v2 || _v2.distanceToSquared(_v) < 1e-8) continue;
    const dir = _v2.clone().sub(_v).normalize();
    // rotation that takes the limb direction to straight down
    _q.setFromUnitVectors(dir, DOWN);
    // apply it in the bone's parent space: qLocal' = inv(qParentWorld) * align * qWorld
    arm.getWorldQuaternion(_qp);
    const parent = arm.parent;
    const pq = new THREE.Quaternion();
    if (parent) parent.getWorldQuaternion(pq);
    const worldNew = _q.clone().multiply(_qp);
    arm.quaternion.copy(pq.invert().multiply(worldNew));
    model.updateMatrixWorld(true);
    // a slight forward bend at the elbow reads as relaxed rather than robotic
    if (fore) fore.rotateX(0.16);
    model.updateMatrixWorld(true);
  }
}

const scanCache = new Map();
let scanReady = false;

function loadScans() {
  const loader = new GLTFLoader();
  const jobs = Object.entries(SCAN_FILES).map(([key, url]) =>
    new Promise(res => loader.load(url, g => {
      scanCache.set(key, g);
      res(key);
    }, undefined, err => { console.warn('scan failed', key, err); res(null); })));
  return Promise.all(jobs).then(list => {
    scanReady = list.some(Boolean);
    log(`真人扫描：${list.filter(Boolean).length} 个（${list.filter(Boolean).join(' / ')}）`);
    return scanReady;
  });
}

// Build a body from a loaded scan, with our bone names, standing at the origin.
function bindScanned(key) {
  const gltf = scanCache.get(key);
  if (!gltf) return null;
  // RenderPeople scans bind in a T-pose; Mike's reconstruction was generated
  // already standing with arms down, so only the scans need the correction.
  // Hints ride on the glTF scene's `extras`, which GLTFLoader exposes as
  // scene.userData.
  const hints = gltf.scene.userData || {};
  const model = cloneSkinned(gltf.scene);
  const bones = {};
  model.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      if (o.material) {
        o.material = o.material.clone();
        o.material.envMapIntensity = 0.85;
      }
    }
  });
  for (const [ours, theirs] of Object.entries(SCAN_BONE_MAP)) {
    let b = null;
    model.traverse(o => { if (!b && o.isBone && o.name === theirs) b = o; });
    if (b) bones[ours] = b;
  }
  // Hands-in-pockets body: the sleeves share cloth with the jacket, so a full
  // arm swing would drag the whole hem. Flag it for poseRig to damp.
  // non-enumerable: bindScanned() iterates Object.values(bones) to snapshot
  // rest poses, and a stray boolean there would crash the clone
  if (hints.pockets) Object.defineProperty(bones, 'pocketDamp', { value: true });
  if (!hints.armsAlreadyDown) alignArms(model, bones);
  // remember the rest pose of every driven bone: the poses below are deltas
  // from here, not absolute rotations, or correcting the A-pose would be
  // undone on the first frame
  for (const b of Object.values(bones)) {
    b.userData.rest = b.rotation.clone();
    b.userData.restY = b.position.y;
  }
  // capture the character-frame basis per bone, after the A-pose correction so
  // it describes the pose the game actually starts from
  computePoseAxes(model, bones);
  return { model, bones };
}

function makeRig(palette) {
  const bones = {};
  const mk = (name, parent) => {
    const b = new THREE.Bone();
    b.name = name;
    if (parent) parent.add(b);
    bones[name] = b;
    return b;
  };
  const hips = mk('hips'); hips.position.y = HIP_Y;
  const spine = mk('spine', hips); spine.position.y = 0.22;
  const chest = mk('chest', spine); chest.position.y = 0.24;
  const neck = mk('neck', chest); neck.position.y = 0.20;
  const head = mk('head', neck); head.position.y = 0.10;

  const shL = mk('shoulderL', chest); shL.position.set(-0.20, 0.16, 0);
  const armL = mk('armL', shL);
  const faL = mk('forearmL', armL); faL.position.y = -0.28;
  const shR = mk('shoulderR', chest); shR.position.set(0.20, 0.16, 0);
  const armR = mk('armR', shR);
  const faR = mk('forearmR', armR); faR.position.y = -0.28;

  const thL = mk('thighL', hips); thL.position.set(-0.105, -0.05, 0);
  const snL = mk('shinL', thL); snL.position.y = -0.44;
  const ftL = mk('footL', snL); ftL.position.y = -0.42;
  const thR = mk('thighR', hips); thR.position.set(0.105, -0.05, 0);
  const snR = mk('shinR', thR); snR.position.y = -0.44;
  const ftR = mk('footR', snR); ftR.position.y = -0.42;

  const mesh = new THREE.SkinnedMesh(rigGeometry(palette), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.82, metalness: 0.02,
  }));
  mesh.castShadow = true;
  mesh.add(hips);
  // Skeleton() derives each boneInverse from bone.matrixWorld, so the chain
  // must be evaluated *before* the skeleton is built. Skip this and every
  // inverse is identity and the body explodes into loose parts on frame one.
  mesh.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(RIG_ORDER.map(n => bones[n]));
  mesh.bind(skeleton, mesh.matrixWorld.clone());

  // keep the tint of the whole outfit so the hit-flash can restore it
  mesh.userData.baseColors = new Float32Array(mesh.geometry.attributes.color.array);

  // the procedural rig's local axes already line up with the character frame,
  // so this is a no-op rotation-wise — but going through the same path means
  // there is only ever one pose path to reason about
  computePoseAxes(mesh, bones);
  return { mesh, bones };
}

// Walk/run/idle/dead pose for any rig. `p` is the shared pose record updated
// once per frame, so the player and every NPC animate from the same code.
function poseRig(bones, t, speed, add = null) {
  const moving = speed > 0.4;
  const freq = moving ? (4.2 + speed * 0.55) : 1.2;
  const amp = moving ? Math.min(1, speed / RUN) * 0.72 : 0.03;
  const ph = t * freq;
  const sw = Math.sin(ph) * amp, sw2 = Math.sin(ph + Math.PI) * amp;
  // rotate by delta from each bone's rest pose. Deltas are authored in the
  // character's own frame (pitch, twist, roll) and mapped into each bone's
  // parent space by setBoneDelta — the scans' bind axes point in directions a
  // local euler cannot express, and a plain rotation.set() turned their arms
  // out sideways the moment a gesture touched them.
  const R = (name, x, y, z) => setBoneDelta(bones[name], x, y, z);
  R('thighL', sw, 0, 0);
  R('thighR', sw2, 0, 0);
  R('shinL', -Math.max(0, sw) * 0.9 - 0.05, 0, 0);
  R('shinR', -Math.max(0, sw2) * 0.9 - 0.05, 0, 0);
  // Pockets: sleeves are part of the jacket cloth, so the arm swing is damped
  // hard and the elbow bend nearly removed — the body reads as walking with
  // its hands in its pockets rather than tearing the coat open.
  const aSwing = bones.pocketDamp ? 0.18 : 1.0;
  const aBend = bones.pocketDamp ? 0.15 : 1.0;
  R('armL', -sw2 * 0.85 * aSwing, 0, 0);
  R('armR', -sw * 0.85 * aSwing, 0, 0);
  R('forearmL', (-0.32 - Math.abs(sw2) * 0.4) * aBend, 0, 0);
  R('forearmR', (-0.32 - Math.abs(sw) * 0.4) * aBend, 0, 0);
  R('chest', moving ? 0.06 : Math.sin(t * 1.6) * 0.02, 0, 0);
  R('spine', moving ? 0.05 * Math.min(1, speed / RUN) : 0, 0, 0);
  R('head', 0, moving ? 0 : Math.sin(t * 0.55) * 0.22, 0);
  if (bones.hips) {
    const rest = bones.hips.userData.restY;
    bones.hips.position.y = (rest === undefined ? HIP_Y : rest)
      + Math.abs(Math.sin(ph)) * 0.045 * (moving ? 1 : 0);
  }
  if (add) add(bones);
}

function buildActor(heroKey = 'mike') {
  const hero = HEROES[heroKey] || HEROES.mike;
  const scanned = scanReady ? bindScanned(hero.scan) : null;
  // bindScanned() returns { model, bones } — keep the same shape the NPC
  // constructor uses, or `mesh` is undefined and three.js silently skips
  // adding it, leaving only the shadow blob.
  const { mesh, bones } = scanned ? { mesh: scanned.model, bones: scanned.bones }
                                  : makeRig(hero.look || PLAYER_LOOK);
  const root = new THREE.Group();
  root.add(mesh);

  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.03;
  root.add(blob);

  root.position.copy(state.pos);
  scene.add(root);
  actor = {
    root, mesh, bones, t: 0, speed: 0, swing: 0, flinch: 0, hero: heroKey,
    // the player wears a face too: he speaks during cutscenes and his mouth has
    // to move on the lines captioned with his own name
    face: attachFace(bones, { front: 1, seed: Math.random() * 40, root, mesh }),
    gesture: HEROES[heroKey].voice || 'explain',
    // offphase the gesture rhythm per hero so switching does not look like the
    // same hand waving with a different face
    seed: Math.random() * 3,
  };
}

function animateActor(dt) {
  if (!actor) return;
  actor.t += dt;
  poseRig(actor.bones, actor.t, actor.speed, b => {
    // melee swing: a short, sharp sweep of the whole upper body. The arms are
    // replaced outright (setBoneDelta), the torso is composed on top of the
    // walk cycle so it keeps the existing sway.
    if (actor.swing > 0) {
      const k = actor.swing / SWING_TIME;             // 1 → 0
      const s = Math.sin(k * Math.PI);
      setBoneDelta(b.armR, -2.5 * s, 0, 0.5 * s);
      setBoneDelta(b.forearmR, -0.5 - 0.9 * s, 0, 0);
      addBoneDelta(b.chest, 0, -0.65 * s, 0);
      addBoneDelta(b.spine, 0, -0.3 * s, 0);
      addBoneDelta(b.head, 0, -0.25 * s, 0);
    }
    // flinch when the player takes a hit
    if (actor.flinch > 0) {
      const f = actor.flinch;
      addBoneDelta(b.spine, -0.45 * f, 0, 0);
      addBoneDelta(b.head, 0.5 * f, 0, 0);
    }
  });
  // Speech. Applied after poseRig so the gesture replaces the walk-cycle arms
  // rather than being overwritten by them a frame later.
  const heroTalking = !!(cine && cine.talking && cine.talking.hero);
  if (actor.face) updateFace(actor.face, dt, heroTalking, 1);
  if (heroTalking) applyGesture(actor.bones, actor.t, true, actor.gesture, actor.seed || 0);
  if (actor.swing > 0) actor.swing = Math.max(0, actor.swing - dt);
  if (actor.flinch > 0) actor.flinch = Math.max(0, actor.flinch - dt * 3.2);
}

// =========================================================================
//  PARTICLES
//
//  One pool, one draw call, two blend modes. Every impact is a burst of
//  particles with its own colour, drag and gravity, so blood, sparks and
//  dust are the same system with different numbers rather than three systems.
// =========================================================================
const PARTICLE_VS = `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vAlpha = aAlpha; vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (320.0 / max(0.1, -mv.z));
    gl_Position = projectionMatrix * mv;
  }`;
const PARTICLE_FS = `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = dot(d, d);
    if (r > 0.25) discard;
    float a = vAlpha * smoothstep(0.25, 0.02, r);
    gl_FragColor = vec4(vColor, a);
  }`;

class ParticlePool {
  constructor(max, blending) {
    this.max = max;
    this.n = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.size0 = new Float32Array(max);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.geo = g;
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS,
      transparent: true, depthWrite: false, blending,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(o) {
    const {
      x, y, z, vx, vy, vz, spread = 1, count = 20,
      color = 0x8b1414, colorJitter = 0.15, size = 0.1, sizeJitter = 0.5,
      life = 0.7, lifeJitter = 0.4, drag = 2.2, gravity = 9, dir = null,
    } = o;
    const c = new THREE.Color(color);
    for (let k = 0; k < count; k++) {
      if (this.n >= this.max) break;
      const i = this.n++;
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      let ux = (Math.random() - 0.5) * 2, uy = (Math.random() - 0.5) * 2, uz = (Math.random() - 0.5) * 2;
      const l = Math.hypot(ux, uy, uz) || 1;
      ux /= l; uy /= l; uz /= l;
      if (dir) { ux = ux * 0.55 + dir.x; uy = uy * 0.55 + dir.y + 0.35; uz = uz * 0.55 + dir.z; }
      const sp = spread * (0.45 + Math.random());
      this.vel[i * 3] = ux * sp + (vx || 0);
      this.vel[i * 3 + 1] = uy * sp + (vy || 0);
      this.vel[i * 3 + 2] = uz * sp + (vz || 0);
      const j = 1 + (Math.random() - 0.5) * 2 * colorJitter;
      this.col[i * 3] = Math.min(1, c.r * j);
      this.col[i * 3 + 1] = Math.min(1, c.g * j);
      this.col[i * 3 + 2] = Math.min(1, c.b * j);
      this.size0[i] = size * (1 + (Math.random() - 0.5) * sizeJitter);
      this.size[i] = this.size0[i];
      this.life[i] = this.maxLife[i] = life * (1 + Math.random() * lifeJitter);
      this.alpha[i] = 1;
      this.drag[i] = drag;
      this.grav[i] = gravity;
    }
    this.geo.setDrawRange(0, this.n);
  }

  update(dt) {
    let n = this.n;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // swap-remove with the last live particle
        n--;
        if (i !== n) {
          for (let c = 0; c < 3; c++) {
            this.pos[i * 3 + c] = this.pos[n * 3 + c];
            this.vel[i * 3 + c] = this.vel[n * 3 + c];
            this.col[i * 3 + c] = this.col[n * 3 + c];
          }
          this.size[i] = this.size[n]; this.size0[i] = this.size0[n];
          this.alpha[i] = this.alpha[n];
          this.life[i] = this.life[n]; this.maxLife[i] = this.maxLife[n];
          this.drag[i] = this.drag[n]; this.grav[i] = this.grav[n];
        }
        i--;
        continue;
      }
      const d = 1 - Math.min(0.95, this.drag[i] * dt);
      this.vel[i * 3] *= d;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt;
      this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.02) {          // splash on the ground
        this.pos[i * 3 + 1] = 0.02;
        this.vel[i * 3 + 1] *= -0.22;
        this.vel[i * 3] *= 0.5; this.vel[i * 3 + 2] *= 0.5;
      }
      const t = this.life[i] / this.maxLife[i];  // 1 → 0
      this.alpha[i] = t * t;
      this.size[i] = this.size0[i] * (0.55 + 0.75 * t);
    }
    this.n = n;
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }
}

let bloodPS = null, sparkPS = null, dustPS = null;
function initParticles() {
  bloodPS = new ParticlePool(900, THREE.NormalBlending);
  sparkPS = new ParticlePool(400, THREE.AdditiveBlending);
  dustPS = new ParticlePool(300, THREE.NormalBlending);
}

// =========================================================================
//  COMBAT — NPCs, melee, hit reaction, damage, death
//
//  The model is deliberately simple and physical:
//   · every NPC has mass, velocity and a ground/building collision test, so a
//     knockback slides and stops against a wall instead of passing through;
//   · a hit applies an impulse, a stagger timer that overrides the walk pose,
//     an emissive flash, a blood burst, a spark ring and hit-stop;
//   · health drives a three-stage state machine: upright → hurt → down.
// =========================================================================
const SWING_TIME = 0.34;
const SWING_REACH = 2.55;
const SWING_ARC = 0.55;          // cos of the half-angle in front of the player
let npcs = [];
let gameTime = 0;
let hitStop = 0;
let shake = 0;

class NPC {
  constructor(x, z, opts = {}) {
    const look = opts.look || NPC_LOOKS[(Math.random() * NPC_LOOKS.length) | 0];
    const scanKeys = CROWD_SCANS;
    const scanKey = opts.scan || scanKeys[(Math.random() * scanKeys.length) | 0];
    const scanned = scanReady ? bindScanned(scanKey) : null;
    const rig = scanned ? { mesh: scanned.model, bones: scanned.bones }
                        : makeRig(look);
    const { mesh, bones } = rig;
    const root = new THREE.Group();
    root.add(mesh);

    const blob = new THREE.Mesh(new THREE.CircleGeometry(0.44, 16),
      new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.3, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.025;
    root.add(blob);

    root.position.set(x, 0, z);
    scene.add(root);

    this.root = root;
    this.mesh = mesh;
    this.bones = bones;
    this.blob = blob;
    this.vel = new THREE.Vector3();
    this.hp = 100;
    this.maxHp = 100;
    this.t = Math.random() * 10;
    this.speed = 0;
    this.stagger = 0;
    this.flash = 0;
    this.dead = false;
    this.deadT = 0;
    this.home = new THREE.Vector3(x, 0, z);
    this.wander = new THREE.Vector3(x, 0, z);
    this.wanderT = 0;
    this.attackCd = 0;
    this.hostile = false;
    this.baseColors = mesh.userData.baseColors;
  }

  hurt(point, dir, power) {
    if (this.dead) return false;
    this.hostile = true;   // being hit is what turns a pedestrian into a fight
    this.hp -= power;
    this.stagger = 1;
    this.flash = 1;
    // knockback: heavier hits push further, and the impulse is vertical too so
    // the body lifts slightly before the ground check catches it
    const kb = 2.2 + power * 0.055;
    this.vel.x += dir.x * kb;
    this.vel.z += dir.z * kb;
    this.vel.y = Math.max(this.vel.y, 1.1 + power * 0.012);

    bloodPS.emit({
      x: point.x, y: point.y, z: point.z, dir, spread: 5.5, count: 46,
      color: 0x8a0f12, colorJitter: 0.35, size: 0.085, sizeJitter: 0.9,
      life: 0.85, lifeJitter: 0.6, drag: 1.6, gravity: 13,
    });
    sparkPS.emit({
      x: point.x, y: point.y, z: point.z, dir, spread: 3.4, count: 14,
      color: 0xffc27a, colorJitter: 0.2, size: 0.05, sizeJitter: 0.7,
      life: 0.22, lifeJitter: 0.4, drag: 5, gravity: 3,
    });
    dustPS.emit({
      x: point.x, y: point.y, z: point.z, spread: 1.6, count: 8,
      color: 0x9c8f7c, colorJitter: 0.15, size: 0.14, sizeJitter: 0.6,
      life: 0.5, lifeJitter: 0.5, drag: 3.2, gravity: -0.4,
    });

    if (this.hp <= 0) this.die(dir);
    return true;
  }

  die(dir) {
    this.dead = true;
    this.deadT = 0;
    this.hp = 0;
    this.fallDir = new THREE.Vector3(dir.x, 0, dir.z).normalize();
    // face away from the blow so the fall tips in the same direction the hit pushed.
    // The tilt is applied about local X, so the yaw has to be evaluated first —
    // the default XYZ order would spin the already-lying body about the world
    // Y axis and leave it hovering on its side.
    this.root.rotation.order = 'YXZ';
    this.fallYaw = Math.atan2(dir.x, dir.z) + Math.PI;
    bloodPS.emit({
      x: this.root.position.x, y: 1.0, z: this.root.position.z, dir: this.fallDir,
      spread: 3.2, count: 60, color: 0x6e0a0d, colorJitter: 0.4,
      size: 0.1, sizeJitter: 0.9, life: 1.4, lifeJitter: 0.7, drag: 1.2, gravity: 11,
    });
    log('NPC 被击倒', 'warn');
  }

  // ground + building collision, the same test the player uses
  move(dt) {
    const p = this.root.position;
    this.vel.y -= GRAV * dt;
    const nx = p.x + this.vel.x * dt;
    const nz = p.z + this.vel.z * dt;
    if (!collides(nx, p.z)) p.x = nx; else { this.vel.x *= -0.25; }
    if (!collides(p.x, nz)) p.z = nz; else { this.vel.z *= -0.25; }
    p.y += this.vel.y * dt;
    if (p.y <= 0) { p.y = 0; this.vel.y = 0; this.onGround = true; }
    else this.onGround = false;
    // ground friction — this is what makes a knockback slide and settle
    const fr = this.onGround ? 5.5 : 0.4;
    const damp = 1 - Math.min(0.9, fr * dt);
    this.vel.x *= damp; this.vel.z *= damp;
  }

  update(dt, playerPos) {
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 4);
      const f = this.flash * this.flash;
      if (this.baseColors) {
        // the hit flash is painted into the vertex colours rather than emissive,
        // so a blood-red flash cannot bleed onto the ground through lighting
        const a = this.mesh.geometry.attributes.color.array;
        const b = this.baseColors;
        for (let i = 0; i < a.length; i += 3) {
          a[i] = b[i] + (1 - b[i]) * f * 0.85;
          a[i + 1] = b[i + 1] * (1 - f * 0.72);
          a[i + 2] = b[i + 2] * (1 - f * 0.78);
        }
        this.mesh.geometry.attributes.color.needsUpdate = true;
      } else {
        // scanned bodies carry textures, not per-vertex colours; an emissive
        // pulse reads the same hit and cannot corrupt the skin.
        this.mesh.traverse?.(o => {
          if (o.material && o.material.emissive) o.material.emissive.setRGB(f * 0.55, 0, 0);
        });
      }
    }
    this.t += dt;

    if (this.dead) {
      this.deadT += dt;
      // collapse: the body goes limp *first*, then the whole figure tips over
      // about its feet. Posing limply matters — without it the corpse falls
      // like a plank with its arms still out.
      const limp = Math.min(1, this.deadT / 0.45);
      const R = (name, x, y, z) => setBoneDelta(this.bones[name], x, y, z);
      R('armL', -0.35 * limp, 0, -0.55 * limp);
      R('armR', -0.35 * limp, 0, 0.55 * limp);
      R('forearmL', -0.55 * limp, 0, 0);
      R('forearmR', -0.55 * limp, 0, 0);
      R('thighL', -0.12 * limp, 0, 0);
      R('thighR', -0.28 * limp, 0, 0);
      R('shinL', 0.55 * limp, 0, 0);
      R('shinR', 0.35 * limp, 0, 0);
      R('head', 0.25 * limp, 0, 0);
      R('spine', 0.1 * limp, 0, 0);

      const k = Math.min(1, this.deadT / 0.85);
      const ease = 1 - Math.pow(1 - k, 3);
      // The tilt pivots about the ankles, which sit at the root origin, so a
      // prone body lies in the horizontal plane y = root.position.y. Anything
      // more than a body's half-thickness there reads as floating; this small
      // lift just keeps the back from sinking into the grass.
      this.root.rotation.y = this.fallYaw || 0;
      const tilt = -ease * (Math.PI / 2) * 0.94;
      this.root.rotation.x = tilt;
      this.root.position.y = 0.14 * ease;
      this.blob.material.opacity = 0.3 * (1 - Math.min(1, this.deadT / 3));
      if (this.deadT > 3) {
        const f = Math.min(1, (this.deadT - 3) / 1.2);
        // a scanned body is a glTF scene graph, not one skinned mesh — fade
        // every material under it, or the corpse never disappears
        this.mesh.traverse?.(o => { if (o.material) o.material.opacity = 1 - f; });
        if (this.mesh.material) {
          this.mesh.material.transparent = true;
          this.mesh.material.opacity = 1 - f;
        }
      }
      // A corpse must not run the gravity step: move() would drag it back to
      // y = 0 every frame while the tilt formula lifts it to the pelvis
      // height, and the body would bounce in place. Slide horizontally only.
      const damp = 1 - Math.min(0.9, 5.5 * dt);
      this.vel.x *= damp; this.vel.z *= damp;
      this.root.position.x += this.vel.x * dt;
      this.root.position.z += this.vel.z * dt;
      return;
    }

    const dx = playerPos.x - this.root.position.x;
    const dz = playerPos.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);

    let wantX = 0, wantZ = 0;
    if (this.stagger > 0) {
      // staggered: no steering, the impulse owns the motion
      this.stagger = Math.max(0, this.stagger - dt * 2.6);
      this.speed *= 0.85;
    } else if (this.hostile && dist < 14 && dist > 1.35) {
      // only someone you have already hit comes after you; the rest are
      // pedestrians going about their day
      wantX = dx / dist; wantZ = dz / dist;
    } else if (wantX === 0 && wantZ === 0 && dist >= 1.35 && this.t > this.wanderT) {
      const wx = this.wander.x - this.root.position.x;
      const wz = this.wander.z - this.root.position.z;
      const wl = Math.hypot(wx, wz);
      if (wl < 0.7) {
        // arrived: pause briefly, then pick the next spot. The old 3–8 s
        // pause meant a pedestrian stood still most of the time.
        this.wanderT = this.t + 0.5 + Math.random() * 1.5;
        const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 7;
        this.wander.set(this.home.x + Math.cos(a) * r, 0, this.home.z + Math.sin(a) * r);
      } else { wantX = wx / wl; wantZ = wz / wl; }
    }

    const accel = this.onGround ? 9 : 1.5;
    this.vel.x += (wantX * 2.6 - this.vel.x) * Math.min(1, accel * dt * 0.5);
    this.vel.z += (wantZ * 2.6 - this.vel.z) * Math.min(1, accel * dt * 0.5);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.move(dt);

    // Face where the feet are going. Facing the player while walking to a
    // wander target makes the body walk sideways — a crab. Only stare at the
    // player when close and hostile (a fight) or standing still nearby.
    const targetYaw = (this.hostile && dist < 6) ? Math.atan2(dx, dz)
      : (this.speed > 0.4 ? Math.atan2(this.vel.x, this.vel.z)
        : (dist < 4 ? Math.atan2(dx, dz) : this.root.rotation.y));
    let d = targetYaw - this.root.rotation.y;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.root.rotation.y += d * Math.min(1, 7 * dt);

    poseRig(this.bones, this.t, this.speed, b => {
      if (this.stagger > 0) {
        const s = this.stagger;
        setBoneDelta(b.spine, -0.7 * s, 0, 0);
        setBoneDelta(b.chest, -0.5 * s, 0, 0);
        setBoneDelta(b.head, 0.8 * s, 0, 0);
        setBoneDelta(b.armL, -0.9 * s, 0, 0.9 * s);
        setBoneDelta(b.armR, -1.1 * s, 0, -0.9 * s);
      }
      // reaching swipe at melee range
      if (this.attackCd > 0) this.attackCd = Math.max(0, this.attackCd - dt);
      if (this.hostile && dist < 1.9 && this.attackCd <= 0) {
        this.attackCd = 0.9;
        playerHurt(6, this.root.position);
      }
      if (this.attackCd > 0.55) {
        const s = (this.attackCd - 0.55) / 0.35;
        setBoneDelta(b.armR, -1.9 * s, 0, 0);
        setBoneDelta(b.chest, 0, -0.5 * s, 0);
      }
    });
  }
}

function spawnNPCs(count = 6) {
  // ring around the spawn so a test hit is findable in the first second
  const base = state.pos.clone();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.4;
    const r = 5 + (i % 3) * 3.4;
    let x = base.x + Math.cos(a) * r;
    let z = base.z + Math.sin(a) * r;
    // nudge out of a building if the ring landed inside one
    for (let k = 0; k < 12 && collides(x, z); k++) { x += Math.cos(a) * 1.2; z += Math.sin(a) * 1.2; }
    npcs.push(new NPC(x, z));
  }
  log(`NPC：${npcs.length} 名（骨骼动画 · 受击 / 击倒）`);
}

// ---- player combat state ----
const player = { hp: 100, maxHp: 100, hurtT: 0 };

function playerHurt(amount, from) {
  if (player.hp <= 0) return;
  player.hp = Math.max(0, player.hp - amount);
  player.hurtT = 1;
  actor && (actor.flinch = 1);
  shake = Math.max(shake, 0.28);
  flashScreen(0.35);
  updateHpBar();
  if (player.hp <= 0) log('你受了重伤 — 按 R 恢复', 'err');
}

let hurtEl = null;
function flashScreen(a) {
  if (!hurtEl) {
    hurtEl = document.createElement('div');
    hurtEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:26;'
      + 'background:radial-gradient(ellipse at center, rgba(120,0,0,0) 35%, rgba(120,0,0,.85) 100%);'
      + 'opacity:0;transition:opacity .18s';
    document.body.appendChild(hurtEl);
  }
  hurtEl.style.opacity = String(a);
  clearTimeout(flashScreen._t);
  flashScreen._t = setTimeout(() => { hurtEl.style.opacity = '0'; }, 130);
}

let hpBarEl = null, hpFillEl = null;
function updateHpBar() {
  if (!hpBarEl) {
    hpBarEl = document.createElement('div');
    hpBarEl.style.cssText = 'position:fixed;left:24px;bottom:112px;width:220px;height:10px;'
      + 'z-index:25;background:rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.25);'
      + 'border-radius:5px;overflow:hidden;pointer-events:none';
    hpBarEl.id = 'hpbar';
    hpFillEl = document.createElement('div');
    hpFillEl.style.cssText = 'height:100%;width:100%;background:linear-gradient(90deg,#b3271f,#e0584a);'
      + 'transition:width .15s';
    hpBarEl.appendChild(hpFillEl);
    document.body.appendChild(hpBarEl);
  }
  hpFillEl.style.width = (100 * player.hp / player.maxHp) + '%';
}

// a melee swing: hit the nearest NPC inside the arc, once per swing
function doMelee() {
  if (!state.running) return;
  if (actor.swing > 0.05) return;
  actor.swing = SWING_TIME;
  const origin = new THREE.Vector3(state.pos.x, 0, state.pos.z);
  const fwd = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  let best = null, bestD = 1e9, bestPoint = null;
  for (const n of npcs) {
    if (n.dead) continue;
    const dx = n.root.position.x - origin.x;
    const dz = n.root.position.z - origin.z;
    const d = Math.hypot(dx, dz);
    if (d > SWING_REACH + 0.45) continue;
    const dot = (dx / d) * fwd.x + (dz / d) * fwd.z;
    if (dot < SWING_ARC) continue;
    if (d < bestD) {
      bestD = d; best = n;
      bestPoint = new THREE.Vector3(
        n.root.position.x - dx / d * 0.16,
        1.25 + Math.random() * 0.25,
        n.root.position.z - dz / d * 0.16);
    }
  }
  if (!best) {
    // whiff: a little dust at the feet so the swing still reads
    dustPS.emit({
      x: origin.x + fwd.x * 1.2, y: 0.1, z: origin.z + fwd.z * 1.2,
      spread: 1.1, count: 6, color: 0x8d8577, size: 0.1,
      life: 0.35, drag: 3, gravity: -0.2,
    });
    return;
  }
  best.hurt(bestPoint, fwd, 34 + Math.random() * 12);
  hitStop = Math.max(hitStop, 0.055);
  shake = Math.max(shake, 0.34);
  updateHpBar();
}

// =========================================================================
//  PLAYER
// =========================================================================
function spawnPlayer(data) {
  // Start on the map's own Start object (WorldMap1A), else the map centre.
  const s = (data.starts && data.starts[0]) || null;
  const sx = s ? s.mx : WORLD.worldW / 2;
  const sz = s ? s.my : WORLD.worldD / 2;
  state.pos.set(toSceneX(sx), 0, toSceneZ(sz));
  // The map's Start tile can sit inside a building footprint: the Rapier
  // capsule would spawn embedded in the wall collider and the character
  // controller can never push it out, so the player is frozen at spawn and
  // no key or joystick moves him. Spiral out to the nearest open ground
  // first — the grid already holds buildings, trees and solid props, and
  // the tree/prop lists cover the low ones the grid ignores (h <= 1.2).
  const spawnBlocked = (x, z) => {
    if (collides(x, z)) return true;
    for (const t of treeSpots) if (Math.abs(x - t.x) < 0.8 && Math.abs(z - t.z) < 0.8) return true;
    for (const p of propBoxes) if (x > p.minX - 0.5 && x < p.maxX + 0.5 && z > p.minZ - 0.5 && z < p.maxZ + 0.5) return true;
    return false;
  };
  const ox = state.pos.x, oz = state.pos.z;
  for (let k = 0; k < 60 && spawnBlocked(state.pos.x, state.pos.z); k++) {
    const a = k * 2.399963, r = 1 + k * 0.9;
    state.pos.x = ox + Math.cos(a) * r;
    state.pos.z = oz + Math.sin(a) * r;
  }
  if (state.pos.x !== ox || state.pos.z !== oz) log(`出生点被建筑压住，已挪到空地 (${state.pos.x.toFixed(1)}, ${state.pos.z.toFixed(1)})`);
  state.yaw = Math.PI;

  const dist = 5.4;
  camera.position.set(
    state.pos.x + Math.sin(state.yaw) * Math.cos(state.pitch) * dist,
    EYE + 0.55 + Math.sin(-state.pitch) * dist * 0.85,
    state.pos.z + Math.cos(state.yaw) * Math.cos(state.pitch) * dist
  );
  camera.lookAt(state.pos.x, 1.35, state.pos.z);
  log('出生点：WorldMap1A Start');
}

const tmpF = new THREE.Vector3();
const tmpR = new THREE.Vector3();

const camGoal = new THREE.Vector3();
const lookGoal = new THREE.Vector3();

function updatePlayer(dt) {
  if (state.freecam) return;
  if (!state.running) return;
  const fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const str = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const speed = (keys.ShiftLeft || keys.ShiftRight) ? RUN : WALK;

  tmpF.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  tmpR.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
  const want = new THREE.Vector3().addScaledVector(tmpF, fwd).addScaledVector(tmpR, str);
  if (want.lengthSq() > 0) want.normalize().multiplyScalar(speed);

  const accel = state.onGround ? 14 : 3;
  state.vel.x += (want.x - state.vel.x) * Math.min(1, accel * dt);
  state.vel.z += (want.z - state.vel.z) * Math.min(1, accel * dt);

  if (keys.Space && state.onGround) { state.vel.y = 7.4; state.onGround = false; }

  if (physReady) {
    // Capsule + character controller. The controller sweeps the capsule and
    // resolves it against every building collider, so walls stop the player at
    // their actual surface instead of at a padded grid cell, and the autostep
    // lets him mount a kerb without a jump.
    state.vel.y -= GRAV * dt;
    const px = state.pos.x, pz = state.pos.z;
    const res = physics.moveCharacter(state.pos, {
      x: state.vel.x * dt, y: state.vel.y * dt, z: state.vel.z * dt,
    }, dt);
    if (res) {
      // Recover the velocity actually achieved: when the sweep cancels a
      // component, the input must be zeroed too or it keeps accumulating into
      // the wall and the next frame's push-back reads as a slide.
      const dx = res.x - px, dz = res.z - pz;
      if (dt > 1e-4) {
        if (Math.abs(dx) < Math.abs(state.vel.x * dt) * 0.5) state.vel.x *= 0.2;
        if (Math.abs(dz) < Math.abs(state.vel.z * dt) * 0.5) state.vel.z *= 0.2;
      }
      state.pos.x = res.x;
      state.pos.z = res.z;
      state.pos.y = res.feetY;
      state.onGround = res.grounded;
      if (res.grounded && state.vel.y < 0) state.vel.y = 0;
    }
  } else {
    state.vel.y -= GRAV * dt;

    const nx = state.pos.x + state.vel.x * dt;
    const nz = state.pos.z + state.vel.z * dt;
    if (!collides(nx, state.pos.z)) state.pos.x = nx; else state.vel.x = 0;
    if (!collides(state.pos.x, nz)) state.pos.z = nz; else state.vel.z = 0;

    state.pos.y += state.vel.y * dt;
    if (state.pos.y <= 0) { state.pos.y = 0; state.vel.y = 0; state.onGround = true; }
  }

  const limX = WORLD.worldW / 2 + 30, limZ = WORLD.worldD / 2 + 30;
  state.pos.x = Math.max(-limX, Math.min(limX, state.pos.x));
  state.pos.z = Math.max(-limZ, Math.min(limZ, state.pos.z));

  // ---- third-person boom: pull in when the camera would sit inside a wall ----
  let dist = state.camDist || 5.4;
  for (let k = 0; k < 6; k++) {
    const px = state.pos.x + Math.sin(state.yaw) * Math.cos(state.pitch) * dist;
    const pz = state.pos.z + Math.cos(state.yaw) * Math.cos(state.pitch) * dist;
    if (!collides(px, pz)) break;
    dist *= 0.78;
  }
  const cx = state.pos.x + Math.sin(state.yaw) * Math.cos(state.pitch) * dist;
  const cz = state.pos.z + Math.cos(state.yaw) * Math.cos(state.pitch) * dist;
  const cy = state.pos.y + EYE + 0.55 + Math.sin(-state.pitch) * dist * 0.85;
  camGoal.set(cx, cy, cz);

  // hit shake: a decaying random offset, applied after the lerp so it reads
  if (shake > 0) {
    shake = Math.max(0, shake - dt * 2.4);
    const s = shake * shake * 0.55;
    camGoal.x += (Math.random() - 0.5) * s;
    camGoal.y += (Math.random() - 0.5) * s;
    camGoal.z += (Math.random() - 0.5) * s;
  }
  camera.position.lerp(camGoal, Math.min(1, 12 * dt));
  lookGoal.set(state.pos.x, state.pos.y + 1.35, state.pos.z);
  if (shake > 0) lookGoal.y += (Math.random() - 0.5) * shake * 0.14;
  camera.lookAt(lookGoal);

  if (actor) {
    const hs = Math.hypot(state.vel.x, state.vel.z);
    actor.speed += (hs - actor.speed) * Math.min(1, 10 * dt);
    actor.root.position.copy(state.pos);
    // Face where the player is steering, not the velocity the wall let
    // through: sliding along a wall deflects the velocity sideways and the
    // body would turn 90° to face it — a crab walk. A pure strafe keeps the
    // body facing forward (sidestep); the camera never swings behind him.
    const ty = (want.lengthSq() > 0 && Math.abs(fwd) > 0.01)
      ? Math.atan2(want.x, want.z)
      : state.yaw + Math.PI;
    let d = ty - actor.root.rotation.y;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    actor.root.rotation.y += d * Math.min(1, 10 * dt);
  }
}

function updateCombat(dt) {
  if (!actor) return;
  if (!npcs.length) return;
  const ppos = state.pos;
  for (const n of npcs) n.update(dt, ppos);
  separateCharacters(ppos);
  if (player.hurtT > 0) player.hurtT = Math.max(0, player.hurtT - dt * 1.6);
  if (player.hp <= 0 && player.hurtT <= 0) {
    // down but not dead: heal slowly so a test never dead-ends
    player.hp = Math.min(player.maxHp, player.hp + dt * 4);
    updateHpBar();
  }
}

// NPCs have no Rapier body — without this the player walks straight through
// them, they walk through the player while attacking, and they overlap each
// other. Circle push-out in 2D; the player is physics-driven so only NPCs
// move. A push that would put an NPC inside a wall is reverted.
const SEP_R = 0.8;   // player capsule 0.34 + NPC body ~0.45
function separateCharacters(ppos) {
  for (const n of npcs) {
    if (n.dead) continue;
    const np = n.root.position;
    const ox = np.x, oz = np.z;
    const dx = np.x - ppos.x, dz = np.z - ppos.z;
    const d = Math.hypot(dx, dz);
    if (d < SEP_R) {
      if (d < 1e-4) np.x += SEP_R;
      else { const push = SEP_R - d; np.x += dx / d * push; np.z += dz / d * push; }
      if (collides(np.x, np.z)) { np.x = ox; np.z = oz; }
    }
  }
  for (let i = 0; i < npcs.length; i++) {
    const a = npcs[i];
    if (a.dead) continue;
    for (let j = i + 1; j < npcs.length; j++) {
      const b = npcs[j];
      if (b.dead) continue;
      const ap = a.root.position, bp = b.root.position;
      const aox = ap.x, aoz = ap.z, box = bp.x, boz = bp.z;
      const dx = bp.x - ap.x, dz = bp.z - ap.z;
      const d = Math.hypot(dx, dz);
      if (d < SEP_R) {
        if (d < 1e-4) bp.x += SEP_R;
        else {
          const push = (SEP_R - d) / 2, ux = dx / d, uz = dz / d;
          ap.x -= ux * push; ap.z -= uz * push;
          bp.x += ux * push; bp.z += uz * push;
        }
        if (collides(ap.x, ap.z)) { ap.x = aox; ap.z = aoz; }
        if (collides(bp.x, bp.z)) { bp.x = box; bp.z = boz; }
      }
    }
  }
}

const PAD = 0.42;
function collides(x, z) {
  const k = bucketKey(x, z);
  const list = grid.get(k);
  if (!list) return false;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (x > b.minX - PAD && x < b.maxX + PAD && z > b.minZ - PAD && z < b.maxZ + PAD && b.h > 1.2) return true;
  }
  return false;
}

// =========================================================================
//  PALETTE
// =========================================================================
function applyPalette(p) {
  scene.background.setHex(p.sky);
  scene.fog.color.setHex(p.fog);
  hemi.intensity = p.amb;
  sun.color.setHex(p.sun);
}

function toggleUpsideDown() {
  state.upsideDown = !state.upsideDown;
  document.body.classList.toggle('ud', state.upsideDown);
  const f = document.getElementById('flash');
  f.classList.add('on');
  setTimeout(() => f.classList.remove('on'), 380);
  applyPalette(state.upsideDown ? UD : (state.night ? nightPal() : DAY));
  log(state.upsideDown ? '进入 上下颠倒世界' : '返回 霍金斯', 'warn');
  document.getElementById('mode').textContent =
    (state.upsideDown ? '颠倒世界' : (state.night ? '夜晚' : '白昼'));
}

function nightPal() {
  return { sky: 0x0e1622, fog: 0x121c2a, amb: 0.34, sun: 0x9fb6d8 };
}

function toggleNight() {
  state.night = !state.night;
  if (!state.upsideDown) applyPalette(state.night ? nightPal() : DAY);
  log(state.night ? '夜幕降临' : '天亮了');
  document.getElementById('mode').textContent =
    (state.upsideDown ? '颠倒世界' : (state.night ? '夜晚' : '白昼'));
}

// =========================================================================
//  MINIMAP  — the real map art, cropped to the player
// =========================================================================
const mm = document.getElementById('minimap');
const mmc = document.getElementById('mmc');
const mctx = mmc.getContext('2d');
let mmArt = null;
new Image().src = './assets/world/hawkins_world.png';

function drawMinimap() {
  if (!state.showMap) return;
  const W = mmc.width, H = mmc.height;
  mctx.clearRect(0, 0, W, H);
  mctx.fillStyle = 'rgba(6,10,16,.92)';
  mctx.fillRect(0, 0, W, H);

  if (!drawMinimap.art) {
    const img = new Image();
    img.onload = () => { drawMinimap.art = img; };
    img.src = './assets/world/hawkins_world.png';
  }
  const img = drawMinimap.art;
  const spanM = 220;                                  // metres visible across the minimap
  const pxPerM = W / spanM;
  const pxPerArt = img ? img.width / WORLD.worldW : 0;

  if (img) {
    const srcW = spanM * pxPerArt;
    const sx = (state.pos.x + WORLD.worldW / 2) * pxPerArt - srcW / 2;
    const sy = (state.pos.z + WORLD.worldD / 2) * pxPerArt - srcW / 2;
    mctx.imageSmoothingEnabled = false;
    mctx.drawImage(img, sx, sy, srcW, srcW, 0, 0, W, H);
  }

  // player arrow
  mctx.save();
  mctx.translate(W / 2, H / 2);
  mctx.rotate(-state.yaw);
  mctx.fillStyle = '#ff4a3d';
  mctx.strokeStyle = 'rgba(0,0,0,.6)';
  mctx.beginPath();
  mctx.moveTo(0, -13); mctx.lineTo(8, 9); mctx.lineTo(0, 5); mctx.lineTo(-8, 9);
  mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();

  // quest marker on the rim: if the target is inside the visible span it is
  // drawn in place, otherwise it is clamped to the edge so the player always
  // has a direction even when the waypoint is two hundred metres away
  const mk = story.marker;
  if (mk && !story.busy) {
    const mx = (mk.x - state.pos.x) * pxPerM, mz = (mk.z - state.pos.z) * pxPerM;
    const r = Math.hypot(mx, mz), lim = W / 2 - 14;
    const k = r > lim ? lim / r : 1;
    mctx.save();
    mctx.translate(W / 2 + mx * k, H / 2 + mz * k);
    mctx.fillStyle = '#ffd166';
    mctx.strokeStyle = 'rgba(0,0,0,.75)';
    mctx.lineWidth = 2;
    mctx.beginPath();
    mctx.moveTo(0, -10); mctx.lineTo(7, 0); mctx.lineTo(0, 10); mctx.lineTo(-7, 0);
    mctx.closePath(); mctx.fill(); mctx.stroke();
    mctx.restore();
  }
}

// =========================================================================
//  STORY MODE
//
//  Three heroes, a chapter list, and a waypoint you can drop anywhere on the
//  world map. Walk within range of the waypoint while a chapter is armed and
//  the chapter plays as a letterboxed scene with a locked camera; otherwise
//  the town is yours to wander. Chapter completion and the active hero persist
//  to localStorage, so a reload resumes where the story left off.
// =========================================================================

const SAVE_KEY = 'hawkins.season1';
const story = {
  hero: 'mike',            // who the player is right now
  marker: null,            // { x, z, label, missionId | null } — null is free roam
  busy: false,             // a cutscene is playing; world input is locked
  done: new Set(),         // finished mission ids
};

function saveStory() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      hero: story.hero, done: [...story.done],
    }));
  } catch (e) { /* private mode: the run still works, it just will not resume */ }
}

function loadStory() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (s && HEROES[s.hero]) story.hero = s.hero;
    if (s && Array.isArray(s.done)) {
      story.done = new Set(s.done.filter(id => MISSIONS.some(m => m.id === id)));
    }
  } catch (e) { /* corrupt save: start clean rather than crash the boot */ }
}

const $ = id => document.getElementById(id);
const cineEl = $('cine');
const subtitleEl = $('subtitle');
const subNameEl = $('subName');
const subTextEl = $('subText');
const titleCardEl = $('titleCard');
const questEl = $('quest');
const questChEl = $('questCh');
const questObjEl = $('questObj');
const questDistEl = $('questDist');
const promptEl = $('prompt');

// ---- which mission is live -------------------------------------------------
// The tracker shows the mission you have armed; if none is armed it suggests
// the next open one instead of forcing it, because a player standing in the
// middle of town with a marker 400 m away is not being helped by a nag.
function refreshObjective() {
  const armed = story.marker && story.marker.missionId ? missionById(story.marker.missionId) : null;
  if (armed) {
    questEl.classList.add('on');
    questChEl.textContent = armed.act;
    questObjEl.textContent = armed.objective;
    return;
  }
  const avail = availableMissions(story.done);
  const nm = nextMission(story.done);
  if (avail.length > 1) {
    questEl.classList.add('on');
    questChEl.textContent = '自由活动';
    questObjEl.textContent = `${avail.length} 个任务可接 · 按 Z 在地图上选一个`;
  } else if (avail.length === 1) {
    questEl.classList.add('on');
    questChEl.textContent = avail[0].act;
    questObjEl.textContent = `${avail[0].objective} — 按 Z 标记`;
  } else if (!nm) {
    questEl.classList.add('on');
    questChEl.textContent = '第一季 · 已完结';
    questObjEl.textContent = '自由活动 —— 在霍金斯随便逛逛';
  }
}

// ---- cameraman --------------------------------------------------------------
// A cutscene does not reuse the third-person boom. The camera is placed on the
// line between the speaker and the listener, pulled back far enough that both
// are inside a 40-degree lens, and it aims at the midpoint of the two heads
// rather than at the player's chest. That framing is what makes a conversation
// read as two people talking instead of one person standing still.
let cine = null;

function cineCam(origin) {
  if (!cine) return;
  // a debug or screenshot driver can take the camera over mid-scene; without
  // this it is snapped back to the over-the-shoulder frame every single frame
  if (state.freecam) return;
  // the second participant stands across from the player, facing back at him
  const other = cine.other;
  if (!other) return;
  const px = state.pos.x, pz = state.pos.z;
  const ox = other.x, oz = other.z;
  const dx = ox - px, dz = oz - pz;
  const len = Math.hypot(dx, dz) || 1;
  const nx = dx / len, nz = dz / len;      // player -> listener
  // Over-the-shoulder: stand behind and to the right of the player, looking
  // past his shoulder at the listener. The 0.72 offset puts the player's head
  // on the left third and the listener near centre, which is the framing a
  // conversation needs — a symmetric two-shot reads as a cutscene, not a talk.
  const back = 1.28, side = 0.86;
  camera.position.set(
    px - nx * back - nz * side,
    1.60,
    pz - nz * back + nx * side
  );
  // aim between the two chests, not at the listener's feet: the pair should
  // fill most of the frame height. At 4.4 m with the gameplay lens they read as
  // two distant pedestrians, which is why the shot pulls in and narrows.
  camera.lookAt(ox * 0.35 + px * 0.65 + nx * 0.1, 1.30, oz * 0.35 + pz * 0.65 + nz * 0.1);
}

// Who stands opposite, by scan. The crowd scans are two women and one man, so
// the mapping is explicit rather than random: a scene captioned 「威尔」 with a
// woman's body on screen breaks the shot faster than any camera choice can fix.
const SPEAKER_SCAN = {
  '威尔': 'eric', '麦克': 'eric', '霍普': 'eric',
  '乔伊斯': 'carla', '南希': 'claudia', '十一': 'claudia',
};

// A body for the other half of the conversation. Drawn from the crowd scans so
// it is not the player's own model mirrored back at him; falls back to the
// procedural rig on a machine where the scans failed to load.
function makeListener(x, z, lookX, lookZ, speaker) {
  const key = SPEAKER_SCAN[speaker] || CROWD_SCANS[(Math.random() * CROWD_SCANS.length) | 0];
  const scanned = scanReady ? bindScanned(key) : null;
  const { mesh, bones } = scanned ? { mesh: scanned.model, bones: scanned.bones }
                                  : makeRig(NPC_LOOKS[(Math.random() * NPC_LOOKS.length) | 0]);
  const root = new THREE.Group();
  root.name = '__listener';
  root.add(mesh);
  // without a contact shadow the stand-in reads as a hologram hovering over the
  // asphalt — the crowd NPCs all have one and this body is built outside that path
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.44, 16),
    new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.32, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.025;
  root.add(blob);
  root.position.set(x, 0, z);
  // Face the player. The model's front is +Z rotated by root.rotation.y (the
  // same convention updatePlayer writes for the actor), so the yaw that points
  // the front at him is atan2(dx, dz) of the direction to him.
  root.rotation.y = Math.atan2(lookX - x, lookZ - z);
  scene.add(root);
  // the listener is not animated by poseRig, so it holds its bind pose — but
  // the scan material needs the same shadow flags a crowd NPC gets, or it
  // reads as a flat cut-out standing on the player
  mesh.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.userData.bones = bones;
  root.userData.face = attachFace(bones, { front: 1, seed: Math.random() * 40, root, mesh });
  root.userData.gesture = voiceOf(speaker);
  root.userData.gestureSeed = Math.random() * 3;
  root.userData.isListener = true;
  return root;
}

function removeListener() {
  if (!cine || !cine.standIn) return;
  scene.remove(cine.standIn);
  cine.standIn.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
  cine.standIn = null;
}

// Restore whatever lens the gameplay camera uses, and do it even on the paths
// that bail out early — a scene abandoned mid-title-card must not leave the
// player walking around with a 40° lens.
function endCine() {
  if (cine && cine.fov) { camera.fov = cine.fov; camera.updateProjectionMatrix(); }
}

// ---- player line advance ----------------------------------------------------
let cineAdvance = null;

function waitCine(ms) {
  return new Promise(res => {
    let done = false;
    const finish = () => { if (done) return; done = true; cineAdvance = null; clearTimeout(t); promptEl.classList.remove('on'); res(); };
    cineAdvance = finish;
    const t = setTimeout(finish, ms);
  });
}

function skipScene() {
  if (cineAdvance) cineAdvance();
  if (cine && cine.skip) cine.skip();
}

// ---- playing a mission ------------------------------------------------------
async function playChapter(ch) {
  if (story.busy) return;
  // Each mission is written for one hero. If the player walked to it as someone
  // else, the story takes that hero over on the spot rather than teleporting
  // them home — the scene is happening right here.
  if (ch.hero && ch.hero !== story.hero) {
    story.hero = ch.hero;
    saveStory();
    if (actor) {
      scene.remove(actor.root);
      actor.root.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
      actor = null;
    }
    buildActor(ch.hero);
  }
  story.busy = true;
  state.showMap = false;
  mm.style.display = 'none';
  document.body.classList.add('cinema');
  cineEl.classList.add('on');
  subtitleEl.classList.remove('on');
  titleCardEl.classList.remove('on');

  // Who is on the other side of the conversation. The mission's own hero is
  // the player; the listener is the first other named speaker in the scene.
  const cast = ['麦克', '霍普', '十一', '威尔', '乔伊斯', '南希', '布伦纳', '霍兰德', '州警'];
  const heroName = HEROES[story.hero].name;
  const speaker = ch.scene.map(s => s.who).find(w => w && cast.includes(w) && w !== heroName) || '麦克';
  const dirYaw = state.yaw;
  // The listener stands in front of the player. Forward is (-sin, -cos) — the
  // same basis updatePlayer() moves along — not (+sin, +cos), which put every
  // conversation partner behind the player's back with the camera staring into
  // his shoulders. 2.6 m is conversational distance for an adult; further out
  // and the shot becomes a wide.
  const REACH_X = 2.6;
  const other = {
    x: state.pos.x - Math.sin(dirYaw) * REACH_X,
    z: state.pos.z - Math.cos(dirYaw) * REACH_X,
    name: speaker,
  };
  // A framing needs a second body in it. Build one from the scan pool and face
  // it back at the player; it is removed the moment the scene ends.
  cine = { other, standIn: null, skip: null, fov: camera.fov };
  // A conversation lens: 40° vertical instead of the gameplay 60°. Same reason
  // a film cuts to a tighter lens for dialogue — at 4 m a 60° lens shrinks two
  // people to a third of the frame and the mouth stops being readable.
  camera.fov = 40;
  camera.updateProjectionMatrix();
  cine.standIn = makeListener(other.x, other.z, state.pos.x, state.pos.z, speaker);

  // title card — short, because a 42-mission game cannot spend 2.6 s on a
  // card every time the player walks up to an errand
  titleCardEl.classList.add('on');
  $('tcCh').textContent = ch.act;
  $('tcSc').textContent = ch.title;
  $('tcPl').textContent = '霍金斯 · 1983';
  await waitCine(1250);
  titleCardEl.classList.remove('on');
  if (cine === null) { endCine(); return; }   // skipped during the title card

  // lines
  let aborted = false;
  cine.skip = () => { aborted = true; };
  const playerFace = actor && actor.face;
  for (let i = 0; i < ch.scene.length; i++) {
    if (aborted) break;
    const s = ch.scene[i];
    const isNarr = !s.who;
    subtitleEl.classList.toggle('narr', isNarr);
    subNameEl.textContent = s.who || '';
    subNameEl.style.color = s.who === heroName ? HEROES[story.hero].color : '#e8b06a';
    subTextEl.textContent = s.text;
    subtitleEl.classList.add('on');
    promptEl.innerHTML = '<kbd>空格</kbd> 或点击继续';
    promptEl.classList.add('on');

    // Lips and hands. Whoever is captioned is the one who moves: the player
    // when his own name is on screen, the stand-in when it is anyone else's,
    // and nobody during narration — a narrator mouthing silently is uncanny.
    const heroSpeaking = s.who === heroName;
    const otherSpeaking = !!s.who && !heroSpeaking;
    cine.talking = { hero: heroSpeaking, other: otherSpeaking };
    await waitCine(900 + Math.min(3000, s.text.length * 78));
  }
  cine.talking = null;
  if (playerFace) updateFace(playerFace, 1, false);
  subtitleEl.classList.remove('on');
  promptEl.classList.remove('on');

  // done
  story.done.add(ch.id);
  saveStory();
  removeListener();
  endCine();
  cine = null;
  story.busy = false;
  document.body.classList.remove('cinema');
  cineEl.classList.remove('on');
  story.marker = null;                    // clear the waypoint the mission owned
  mm.style.display = state.showMap ? '' : 'none';
  refreshObjective();
  const left = availableMissions(story.done).length;
  log(`任务完成：${ch.title}` + (left ? ` — 还有 ${left} 个任务可接` : ''));
  if (!left && !nextMission(story.done)) onSeasonEnd();
}

// ---- waypoint proximity -----------------------------------------------------
const REACH = 14;
function updateStory(dt) {
  // lips and hands keep running while the scene plays even though the world is
  // locked, so this is deliberately above the busy check
  // The player's own lips and hands are driven inside animateActor, after the
  // walk pose is applied. The stand-in has no walk cycle of its own, so it gets
  // posed here: idle first, then the gesture on top.
  const l = cine && cine.standIn;
  if (l) {
    const lt = performance.now() / 1000;
    const speaking = !!(cine.talking && cine.talking.other);
    poseRig(l.userData.bones, lt, 0);
    if (speaking) applyGesture(l.userData.bones, lt, true,
                               l.userData.gesture, l.userData.gestureSeed || 0);
    updateFace(l.userData.face, dt, speaking, 1);
  }

  if (story.busy) return;
  const mk = story.marker;
  if (!mk) { questDistEl.textContent = ''; return; }
  const d = Math.hypot(mk.x - state.pos.x, mk.z - state.pos.z);
  questDistEl.textContent = `${Math.round(d)} 米`;
  if (mk.missionId && d < REACH) {
    const m = missionById(mk.missionId);
    if (m) playChapter(m);
  }
}

// The season finale: rather than dropping the player back into an empty town
// with no acknowledgement, show the end card and let them keep wandering.
function onSeasonEnd() {
  const ec = $('endcard');
  $('endText').innerHTML = '第一季 · 全部任务完成<br>霍金斯的街道还开着，随时可以继续闲逛。';
  ec.classList.add('on');
  setTimeout(() => ec.classList.remove('on'), 6000);
  log('第一季 · 完');
}

// ---- hero switching ---------------------------------------------------------
// GTA's swap is a teleport with a shot of where you land. Ours keeps the
// camera and rebuilds the body, because every hero wears the same rig and the
// point of the feature is the point of view, not a loading screen.
// `teleport` is false when the swap happens as part of starting a mission: the
// story hands control to the character the scene is written for, but the player
// is already standing on the marker and must not be yanked back to a spawn
// point.
function switchHero(key, teleport = true) {
  if (story.busy || !HEROES[key]) return false;
  // `key === story.hero` is not enough to skip: resetStory() can set
  // story.hero back to mike without rebuilding the body, and then the actor on
  // screen is still someone else. Compare the built body, not the intent.
  if (key === story.hero && actor && actor.hero === key) return false;
  story.hero = key;
  saveStory();
  if (actor) {
    scene.remove(actor.root);
    actor.root.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    actor = null;
  }
  if (teleport) {
    const home = HEROES[key].home;
    state.pos.set(home.x, 0, home.z);
    state.vel.set(0, 0, 0);
    if (physReady) physics.setPlayerPosition(home.x, 0, home.z);
  }
  buildActor(key);
  log(`切换主角：${HEROES[key].full} — ${HEROES[key].blurb}`);
  refreshObjective();
  return true;
}

function cycleHero() {
  const i = HERO_ORDER.indexOf(story.hero);
  return switchHero(HERO_ORDER[(i + 1) % HERO_ORDER.length]);
}

// ---- the world map ----------------------------------------------------------
const mapViewEl = $('mapview');
const mapc = $('mapc');
const mapctx = mapc.getContext('2d');
let mapArt = null, mapOpen = false;
let mapZoom = 1, mapPanX = 0, mapPanY = 0;

function loadMapArt() {
  if (mapArt) return;
  const img = new Image();
  img.onload = () => { mapArt = img; drawMap(); };
  img.src = './assets/world/hawkins_world.png';
}

function worldToMap(x, z) {
  // art pixel space == world/tile space (worldW x worldD metres)
  const mx = (x + WORLD.worldW / 2) / WORLD.worldW * mapc.width;
  const mz = (z + WORLD.worldD / 2) / WORLD.worldD * mapc.height;
  return { mx, mz };
}

function mapToWorld(mx, mz) {
  return {
    x: mx / mapc.width * WORLD.worldW - WORLD.worldW / 2,
    z: mz / mapc.height * WORLD.worldD - WORLD.worldD / 2,
  };
}

function drawMap() {
  const W = mapc.width, H = mapc.height;
  mapctx.clearRect(0, 0, W, H);
  mapctx.fillStyle = '#071018';
  mapctx.fillRect(0, 0, W, H);
  mapctx.save();
  mapctx.translate(W / 2 + mapPanX, H / 2 + mapPanY);
  mapctx.scale(mapZoom, mapZoom);
  mapctx.translate(-W / 2, -H / 2);
  if (mapArt) {
    mapctx.imageSmoothingEnabled = false;
    mapctx.drawImage(mapArt, 0, 0, W, H);
  } else {
    mapctx.fillStyle = '#132030';
    mapctx.fillRect(0, 0, W, H);
  }

  // Mission pins. Forty-two full pins with labels would bury the map art, so
  // only missions the player can act on get a pin and a name: the available
  // ones, the done ones, and whatever is armed. The rest are small dim dots, so
  // the shape of the season is still legible without drowning the streets.
  const avail = new Set(availableMissions(story.done).map(m => m.id));
  const armedId = story.marker && story.marker.missionId;
  for (const c of MISSIONS) {
    const { mx, mz } = worldToMap(c.marker.x, c.marker.z);
    const done = story.done.has(c.id);
    const open = !done && avail.has(c.id);
    if (!open && !done && c.id !== armedId) {
      mapctx.beginPath();
      mapctx.arc(mx, mz, 4, 0, Math.PI * 2);
      mapctx.fillStyle = 'rgba(90,100,110,.55)';
      mapctx.fill();
      continue;
    }
    // A pin has to survive the map art, which is dense and colourful at this
    // scale. Dark halo ring, bright disc, number in the middle, then an opaque
    // label plate — a bare 11 px dot disappears into the town.
    mapctx.beginPath();
    mapctx.arc(mx, mz, 15, 0, Math.PI * 2);
    mapctx.fillStyle = 'rgba(0,0,0,.55)';
    mapctx.fill();
    mapctx.beginPath();
    mapctx.arc(mx, mz, 12, 0, Math.PI * 2);
    mapctx.fillStyle = done ? 'rgba(110,200,140,.95)' : open ? 'rgba(232,53,42,.96)' : 'rgba(90,100,110,.8)';
    mapctx.fill();
    mapctx.strokeStyle = '#fff';
    mapctx.lineWidth = 2;
    mapctx.stroke();
    mapctx.fillStyle = '#fff';
    mapctx.font = 'bold 13px Consolas,monospace';
    mapctx.textAlign = 'center';
    mapctx.textBaseline = 'middle';
    // mission ids are m01..m42; the number on the pin is the numeric part
    mapctx.fillText(c.id.slice(1), mx, mz + 0.5);

    mapctx.font = 'bold 13px "Microsoft YaHei",Consolas,monospace';
    const tw = mapctx.measureText(c.marker.label).width;
    mapctx.fillStyle = 'rgba(0,0,0,.88)';
    mapctx.beginPath();
    mapctx.roundRect(mx - tw / 2 - 7, mz + 17, tw + 14, 20, 4);
    mapctx.fill();
    mapctx.strokeStyle = done ? 'rgba(110,200,140,.7)' : open ? 'rgba(232,53,42,.8)' : 'rgba(120,130,140,.5)';
    mapctx.lineWidth = 1.5;
    mapctx.stroke();
    mapctx.fillStyle = done ? '#8fd8a8' : open ? '#ffd9d4' : '#c3ccd5';
    mapctx.fillText(c.marker.label, mx, mz + 28);
  }

  // player
  const pp = worldToMap(state.pos.x, state.pos.z);
  mapctx.beginPath();
  mapctx.arc(pp.mx, pp.mz, 7, 0, Math.PI * 2);
  mapctx.fillStyle = HEROES[story.hero].color;
  mapctx.fill();
  mapctx.strokeStyle = '#000';
  mapctx.lineWidth = 2;
  mapctx.stroke();

  // user-dropped waypoint
  if (story.marker) {
    const w = worldToMap(story.marker.x, story.marker.z);
    mapctx.strokeStyle = '#ffd166';
    mapctx.lineWidth = 3;
    mapctx.beginPath();
    mapctx.arc(w.mx, w.mz, 10, 0, Math.PI * 2);
    mapctx.stroke();
    mapctx.beginPath();
    mapctx.moveTo(w.mx - 14, w.mz); mapctx.lineTo(w.mx + 14, w.mz);
    mapctx.moveTo(w.mx, w.mz - 14); mapctx.lineTo(w.mx, w.mz + 14);
    mapctx.stroke();
  }
  mapctx.restore();
}

function openMap() {
  if (story.busy) return;
  loadMapArt();
  mapOpen = true;
  mapViewEl.classList.remove('hidden');
  document.exitPointerLock?.();
  drawMap();
}

function closeMap() {
  if (!mapOpen) return;
  mapOpen = false;
  mapViewEl.classList.add('hidden');
  if (state.running) lockPointer();
}

// Clicking the map does one of two things: on a chapter pin it arms that
// chapter, anywhere else it drops a plain waypoint you can walk to. Either way
// the pin becomes the minimap marker and the quest tracker target.
mapc.addEventListener('click', e => {
  const rect = mapc.getBoundingClientRect();
  const px = (e.clientX - rect.left) / rect.width * mapc.width;
  const py = (e.clientY - rect.top) / rect.height * mapc.height;
  // undo the pan/zoom to get map space back
  let mx = (px - mapc.width / 2 - mapPanX) / mapZoom + mapc.width / 2;
  let mz = (py - mapc.height / 2 - mapPanY) / mapZoom + mapc.height / 2;
  mx = Math.max(0, Math.min(mapc.width, mx));
  mz = Math.max(0, Math.min(mapc.height, mz));

  // hit-test mission pins first (map-space radius 14)
  let hit = null;
  for (const c of MISSIONS) {
    const p = worldToMap(c.marker.x, c.marker.z);
    if (Math.hypot(p.mx - mx, p.mz - mz) < 16) { hit = c; break; }
  }
  if (hit && story.done.has(hit.id)) {
    log(`「${hit.title}」已经做过了`, 'warn');
    return;
  }
  if (hit && !missionUnlocked(hit, story.done)) {
    log('这个任务还没解锁 —— 先把前面的做完', 'warn');
    return;
  }
  if (hit) {
    story.marker = { x: hit.marker.x, z: hit.marker.z, label: hit.marker.label, missionId: hit.id };
    refreshObjective();
    log(`任务标记：${hit.title} — ${hit.objective}`);
  } else {
    const w = mapToWorld(mx, mz);
    story.marker = { x: Math.round(w.x), z: Math.round(w.z), label: '自定义地点', missionId: null };
    log(`路点：x ${Math.round(w.x)}  z ${Math.round(w.z)}`);
  }
  drawMap();
  refreshObjective();
  closeMap();
});

mapc.addEventListener('wheel', e => {
  e.preventDefault();
  mapZoom = Math.max(1, Math.min(3.2, mapZoom * (e.deltaY < 0 ? 1.18 : 1 / 1.18)));
  drawMap();
}, { passive: false });

// =========================================================================
//  HUD
// =========================================================================
const fpsEl = document.getElementById('fps');
const drawsEl = document.getElementById('draws');
const actEl = document.getElementById('actors');
const coordsEl = document.getElementById('coords');
const areaEl = document.getElementById('area');
let fpsN = 0, fpsT = performance.now();

// A readable place name from the world-grid position: the game's own screens.
const SCREEN_NAMES = {
  '-': '森林', '1A': '霍金斯郊外', '1B': '旧采石场', '1C': '威尔小屋',
  '2A': '霍金斯镇中心', '2B': '梅尔瓦德商店街', '2C': '中学区', '2D': '南郊',
  '3A': '城镇西街', '3B': '警局与电影院', '3C': '镇北住宅区', '3D': '实验室外围',
  '4A': '霍金斯实验室', '4B': '东部林地', '4C': '采石场',
};
const COL_X = [0, 36, 72, 120];
const COL_W = [36, 36, 48, 48];

function areaName() {
  const tx = state.pos.x + WORLD.worldW / 2;
  const ty = state.pos.z + WORLD.worldD / 2;
  let col = 0;
  for (let i = 0; i < 4; i++) if (tx >= COL_X[i]) col = i;
  const row = ty < 32 ? 'A' : ty < 64 ? 'B' : ty < 80 ? 'C' : 'D';
  const key = (col + 1) + row;
  return SCREEN_NAMES[key] || ('WorldMap' + key);
}

function updateHUD(dt) {
  // Count frames, not reciprocal dt. `dt` arrives already clamped to 0.05 s
  // so a 5 fps frame would report as 20 fps — the number has to come from the
  // wall clock or the HUD lies about exactly the case it exists to show.
  fpsN++;
  const now = performance.now();
  if (now - fpsT >= 500) {
    fpsEl.textContent = Math.round((fpsN * 1000) / (now - fpsT));
    fpsN = 0; fpsT = now;
    drawsEl.textContent = renderer.info.render.calls;
    actEl.textContent = actor ? 1 : 0;
  }
  coordsEl.textContent = `x ${state.pos.x.toFixed(0)}  z ${state.pos.z.toFixed(0)}`;
  areaEl.textContent = areaName();
}

// =========================================================================
//  MAIN LOOP
// =========================================================================
// Frustum culling only removes what is off-screen. Fog does not start until
// 220 m, so a chunk 300 m out is still rasterised at full triangle count while
// contributing little but fog colour. One distance test per chunk per frame
// against the chunk's own bounding sphere is enough to drop those.
const VEG_FAR = 260;
function cullVegetation() {
  if (!vegChunks.length) return;
  const cx = camera.position.x, cz = camera.position.z;
  for (let i = 0; i < vegChunks.length; i++) {
    const m = vegChunks[i], s = m.boundingSphere;
    if (!s) continue;
    const dx = s.center.x - cx, dz = s.center.z - cz;
    m.visible = Math.sqrt(dx * dx + dz * dz) - s.radius < VEG_FAR;
  }
}

const clock = new THREE.Clock();
let started = false;

function frame() {
  requestAnimationFrame(frame);
  let dt = Math.min(clock.getDelta(), 0.05);
  // hit-stop: freeze the simulation for a couple of frames on a solid connect,
  // which is what makes an impact feel heavy rather than soft
  if (hitStop > 0) { hitStop = Math.max(0, hitStop - dt); dt *= 0.22; }
  gameTime += dt;
  if (cine) cineCam(); else updatePlayer(dt);
  updateStory(dt);
  updateCombat(dt);
  trackSun();
  animateActor(dt);
  if (bloodPS) { bloodPS.update(dt); sparkPS.update(dt); dustPS.update(dt); }
  drawMinimap();
  cullVegetation();
  updateHUD(dt);
  renderer.render(scene, camera);
}

const startEl = document.getElementById('start');
startEl.addEventListener('click', () => {
  if (!started) {
    started = true;
    startEl.classList.add('hidden');
    state.running = true;
    lockPointer();
    log('引擎启动 — WebGL2 ' + (renderer.capabilities.isWebGL2 ? '已启用' : '未启用'));
    refreshObjective();
    const avail = availableMissions(story.done);
    log(avail.length
      ? `有 ${avail.length} 个任务可接 — 按 Z 在地图上选一个`
      : '第一季已完结 — 在霍金斯随便逛');
  }
});

// Debug hook: lets an external driver (cdp.js) place the camera for
// verification screenshots without touching the game loop.
window.__game = {
  state, camera, scene, renderer,
  get npcs() { return npcs; },
  get buildings() { return buildings; },
  get treeSpots() { return treeSpots; },
  get physReady() { return physReady; },
  get player() { return player; },
  get actor() { return actor; },
  look(x, z, yaw, pitch, y) {
    state.freecam = true;
    state.pos.set(x, 0, z);
    state.vel.set(0, 0, 0);
    state.yaw = yaw; state.pitch = pitch ?? -0.05;
    camera.position.set(x, y ?? EYE, z);
    camera.rotation.set(state.pitch, state.yaw, 0, 'YXZ');
  },
  // park the camera behind the player facing a world point, then swing
  // aimAt/teleport must move the Rapier capsule too: state.pos alone is only
  // read, and the controller's answer would snap the player straight back.
  teleport(x, z, y = 0) {
    state.freecam = false;
    state.pos.set(x, y, z);
    state.vel.set(0, 0, 0);
    if (physReady) physics.setPlayerPosition(x, y, z);
    if (actor) actor.root.position.copy(state.pos);
    return { x, y, z };
  },
  aimAt(x, z) {
    return this.teleport(x, z);
  },
  faceNPC(i = 0) {
    const n = npcs[i];
    if (!n) return null;
    const dx = n.root.position.x - state.pos.x;
    const dz = n.root.position.z - state.pos.z;
    state.yaw = Math.atan2(-dx, -dz);
    return { x: n.root.position.x, z: n.root.position.z, hp: n.hp };
  },
  melee() { doMelee(); return npcs.map(n => ({ hp: Math.round(n.hp), dead: n.dead })); },
  npcState() {
    return npcs.map(n => ({
      hp: Math.round(n.hp), dead: n.dead,
      x: +n.root.position.x.toFixed(2), z: +n.root.position.z.toFixed(2),
      y: +n.root.position.y.toFixed(2), stagger: +n.stagger.toFixed(2),
    }));
  },
  playerHp() { return Math.round(player.hp); },
  // story hooks, used by the verification drivers
  get story() { return story; },
  get hero() { return story.hero; },
  get cineStandIn() { return cine ? cine.standIn : null; },
  get cineTalking() { return cine ? cine.talking : null; },
  get THREE() { return THREE; },
  face: { attachFace, updateFace, applyGesture, setBoneDelta, addBoneDelta, computePoseAxes },
  missions: MISSIONS, acts: ACTS,
  switchHero, cycleHero, playChapter, openMap, closeMap, availableMissions,
  // perf hooks for the profiling driver: time each loop step in isolation
  perf: {
    updatePlayer: (dt = 0.016) => { const t = performance.now(); updatePlayer(dt); return performance.now() - t; },
    updateStory: (dt = 0.016) => { const t = performance.now(); updateStory(dt); return performance.now() - t; },
    drawMinimap: () => { const t = performance.now(); drawMinimap(); return performance.now() - t; },
    cullVegetation: () => { const t = performance.now(); cullVegetation(); return performance.now() - t; },
    updateCombat: (dt = 0.016) => { const t = performance.now(); updateCombat(dt); return performance.now() - t; },
    animateActor: (dt = 0.016) => { const t = performance.now(); animateActor(dt); return performance.now() - t; },
  },
  markMission(id) {
    const c = MISSIONS.find(x => x.id === id);
    if (!c) return null;
    story.marker = { x: c.marker.x, z: c.marker.z, label: c.marker.label, missionId: c.id };
    refreshObjective();
    return story.marker;
  },
  markChapter(id) { return this.markMission(id); },
  resetStory() {
    story.done.clear();
    story.marker = null;
    saveStory();
    if (actor && actor.hero !== 'mike') switchHero('mike'); else story.hero = 'mike';
    refreshObjective();
  },
};

// =========================================================================
//  CHAPTER SELECT
// =========================================================================
const chaptersEl = $('chapters');
const chapterListEl = $('chapterList');

function renderChapterList() {
  chapterListEl.innerHTML = '';
  const total = MISSIONS.length;
  const doneN = story.done.size;
  const head = document.createElement('div');
  head.className = 'act';
  head.innerHTML = `<span class="ttl">第一季</span><span class="meta">${doneN} / ${total} 完成</span>`;
  chapterListEl.appendChild(head);
  for (const act of ACTS) {
    const list = MISSIONS.filter(m => m.act === act);
    const actDone = list.filter(m => story.done.has(m.id)).length;
    const h = document.createElement('div');
    h.className = 'act';
    h.innerHTML = `<span class="ttl">${act}</span><span class="meta">${actDone} / ${list.length}</span>`;
    chapterListEl.appendChild(h);
    for (const c of list) {
      const done = story.done.has(c.id);
      const open = !done && missionUnlocked(c, story.done);
      const row = document.createElement('div');
      row.className = 'row' + (done ? ' done' : '') + (open ? ' open' : '');
      row.innerHTML = `<span class="num">${c.id.slice(1)}</span>`
        + `<span class="ttl">${c.title}</span>`
        + `<span class="meta">${done ? '已完成'
            : open ? `主角 ${HEROES[c.hero] ? HEROES[c.hero].name : '—'}`
            : '未解锁'}</span>`;
      if (open) {
        row.addEventListener('click', () => {
          closeChapters();
          switchHero(c.hero);
          story.marker = { x: c.marker.x, z: c.marker.z, label: c.marker.label, missionId: c.id };
          refreshObjective();
          log(`已定位：${c.title} — 走到标记处触发`);
        });
      }
      chapterListEl.appendChild(row);
    }
  }
}

function openChapters() {
  if (story.busy) return;
  renderChapterList();
  chaptersEl.classList.add('on');
  document.exitPointerLock?.();
}

function closeChapters() {
  chaptersEl.classList.remove('on');
  if (state.running) lockPointer();
}

$('chapterBtn').addEventListener('click', e => { e.stopPropagation(); openChapters(); });
$('chapterClose').addEventListener('click', () => closeChapters());
$('endAgain').addEventListener('click', () => { $('endcard').classList.remove('on'); location.reload(); });

// Tab opens chapter select; if a chapter is already armed, Tab switches hero
// instead, which keeps one key for "who am I" and does not bury the chapter
// list behind a menu the player will never find.
addEventListener('keydown', e => {
  if (!state.running || story.busy || mapOpen) return;
  if (e.code === 'Tab' && e.altKey) { e.preventDefault(); openChapters(); }
}, true);

boot().then(() => {
  applyPalette(DAY);
  refreshObjective();
  // default waypoint: the next unfinished chapter, so a fresh player has a
  // direction without opening the map first
  const nc = nextMission(story.done);
  if (nc && !story.marker) {
    story.marker = { x: nc.marker.x, z: nc.marker.z, label: nc.marker.label, missionId: nc.id };
    refreshObjective();
  }
  frame();
  if (new URLSearchParams(location.search).get('autostart') === '1') {
    started = true;
    startEl.classList.add('hidden');
    state.running = true;
    log('引擎启动 — WebGL2 ' + (renderer.capabilities.isWebGL2 ? '已启用' : '未启用'));
    refreshObjective();
  }
}).catch(err => {
  console.error(err);
  log('载入失败: ' + err.message, 'err');
  log(String(err.stack || '').split('\n').slice(0, 3).join(' ⟵ '), 'err');
  statusEl.textContent = '载入失败: ' + err.message;
});