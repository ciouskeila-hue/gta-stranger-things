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
import { createForestAtmosphere } from './forest-atmosphere.js';
import { createDaySky, createGroundCoverage, createGroundMaterial } from './forest-environment.js';
import { createForestGroundCover } from './forest-ground-cover.js';
import { createForestTerrain } from './forest-terrain.js';
import { createWoodland } from './forest-trees.js';
import { buildRoads } from './forest-roads.js';
import * as HMAP from './hawkins-map.js';
import { buildHawkins, makeHawkinsArt, alignCheck as hawkinsAlignCheck } from './hawkins-world.js';
import { createLooseObjects } from './tk-objects.js';
import { warmShaders } from './shader-warm.js';
import { LEVELS, CHAIN, hasLevel } from './level-registry.js';
import { attachNancyWind, updateNancyWind } from './nancy-wind.js';
import { loadHeroMotions, createHeroMotion, HERO_ACTIONS, setMotionCamera, setMotionAttention } from './hero-motion.js';
import { createRagdoll } from './ragdoll.js';
import { makeFace } from './face-life.js';
import { spawnDebris, updateDebris, debrisCount, spawnProp } from './debris.js';
import { sfx } from './sfx.js';
import { initGunFx, makePistol, muzzleFlash, tracer, decal, updateGunFx, gunFxStats } from './gunfx.js';
import { createVoid } from './void.js';
import { createPrologue } from './prologue.js';
import { createAct1 } from './act1.js';
import {
  HEROES, HERO_ORDER, MISSIONS, ACTS, missionById,
  missionUnlocked, nextMission, availableMissions,
} from './story.js';
import {
  attachFace, updateFace, applyGesture, voiceOf,
  computePoseAxes, setBoneDelta, addBoneDelta,
} from './face.js';
import { attachEyes, updateEyes, lookAt } from './eyes.js';

// ?legacy=1 keeps the old APK-tile overworld (assets/world/world3d.json) for
// comparison; otherwise the town is generated from hawkins-map.js, and every
// mission waypoint / hero home is moved onto that layout's real places.
const LEGACY_WORLD = new URLSearchParams(location.search).get('legacy') === '1';
let hk = null;                   // hawkins-world.js result (roads, props, landmarks, map art)
if (!LEGACY_WORLD) HMAP.remapMissions(MISSIONS, HEROES);

const EYE = 1.62;
// 默认是慢走（真人步行约 1.4–1.8 m/s），按住 Shift 才跑。原来默认 5.2 m/s 实际是在小跑
const WALK = 1.7;
const RUN  = 5.6;
const GRAV = 24;
// 镜头：第三人称是 GTA 式过肩近景（角色偏左、离镜头约 2.7 m），第一人称从眼睛看出去
const TP_DIST = 2.7, TP_SIDE = 0.42, TP_FOV = 56, TP_NEAR = 0.1;
const FP_FOV = 72, FP_NEAR = 0.03;
const PITCH_TP = [-0.9, 0.6], PITCH_FP = [-1.5, 1.25];

const app = document.getElementById('app');
const coarsePointer = matchMedia('(pointer: coarse)').matches;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
app.appendChild(renderer.domElement);
const atmosphere = createForestAtmosphere(renderer);

const scene = new THREE.Scene();
// 白天：1983 年 11 月初的下午三点多 —— 太阳低（32°），暖黄，影子长；天空偏冷的蓝灰，远处有一层薄薄的秋雾
const DAY = { sky: 0xa8b5b8, fog: 0x9aa8ab, amb: 1.32, sun: 0xffdfb0 };
const UD  = { sky: 0x1a0509, fog: 0x24070c, amb: 0.42, sun: 0xff3b32 };
const DAY_SUN = new THREE.Vector3(-46, 34, -44).normalize();
const NIGHT_SUN = new THREE.Vector3(0.42, 0.80, 0.43).normalize();
const daySky = createDaySky(DAY_SUN);
scene.add(daySky);

const camera = new THREE.PerspectiveCamera(TP_FOV, innerWidth / innerHeight, TP_NEAR, 1600);
scene.fog = new THREE.FogExp2(DAY.fog, 0.0022);
scene.background = new THREE.Color(DAY.sky);

const hemi = new THREE.HemisphereLight(0xb9cbe0, 0x3a3222, DAY.amb);
scene.add(hemi);
const sun = new THREE.DirectionalLight(DAY.sun, 3.9);
sun.castShadow = true;
const shadowSize = Math.min(coarsePointer ? 1536 : 2048, renderer.capabilities.maxTextureSize);
sun.shadow.mapSize.set(shadowSize, shadowSize);
scene.add(sun);
scene.add(sun.target);

let lastShadowUpdate = -Infinity;
function trackSun() {
  const now = performance.now();
  const day = daySky.visible;
  const direction = day ? DAY_SUN : NIGHT_SUN;
  const cx = Math.round(camera.position.x / 4) * 4;
  const cz = Math.round(camera.position.z / 4) * 4;
  if (sun.target.position.x === cx && sun.target.position.z === cz
      && now - lastShadowUpdate < (coarsePointer ? 125 : 80)) return;
  sun.target.position.set(cx, 0, cz);
  sun.position.copy(sun.target.position).addScaledVector(direction, day ? 90 : 320);
  renderer.shadowMap.needsUpdate = true;
  lastShadowUpdate = now;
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
  fp: false,                // 第一人称（V 切换）
};

addEventListener('keydown', e => {
  keys[e.code] = true;
  if (!state.running) return;
  // 序章进行中：所有按键交给序章（念力 E、跳过退格、台词空格），世界按键都不响应
  if (pro && pro.active) { pro.onKeyDown(e); return; }

  // cutscene input comes first: while a scene plays, nothing else may steal
  // Space (jump), E (melee) or Z (map), or the scene becomes unskippable
  if (story.busy) {
    if (e.code === 'Space' || e.code === 'KeyE' || e.code === 'KeyJ') {
      e.preventDefault();
      if (cineAdvance) cineAdvance();
    }
    // 跳过整段过场：退格或 Enter（小键盘的 Enter 也算）
    if ((e.code === 'Backspace' || e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) { e.preventDefault(); skipScene(); }
    return;
  }

  // 被枪打倒在地：只有 H（复活）有用
  if (player.down) {
    if (e.code === 'KeyH') { e.preventDefault(); revivePlayer(); }
    return;
  }

  if (mapOpen) {
    if (e.code === 'KeyZ' || e.code === 'Escape' || e.code === 'KeyM') { e.preventDefault(); closeMap(); }
    return;
  }

  // 选人菜单开着：数字键 / 点击选角色，R / Esc 关菜单
  if (heroMenuOpen()) {
    if (e.code === 'KeyR' || e.code === 'Escape') { e.preventDefault(); closeHeroMenu(); return; }
    const m = /^(Digit|Numpad)([1-9])$/.exec(e.code);
    if (m) { e.preventDefault(); pickHero(+m[2] - 1); }
    return;
  }
  // 动作菜单开着：数字键选动作，Q / Esc 关菜单，其余世界按键不响应
  if (actionMenuOpen()) {
    if (e.code === 'KeyQ' || e.code === 'Escape') { e.preventDefault(); closeActionMenu(); return; }
    const m = /^(Digit|Numpad)([1-9])$/.exec(e.code);
    if (m) { e.preventDefault(); playAction(+m[2] - 1); }
    return;
  }
  // R：选人（指定换成谁）；Q：动作菜单
  if (e.code === 'KeyR') { e.preventDefault(); openHeroMenu(); return; }
  if (e.code === 'KeyQ') { e.preventDefault(); openActionMenu(); return; }
  // G（或单击 Ctrl）：第一 / 第三人称
  if (e.code === 'KeyG') { e.preventDefault(); if (!e.repeat) toggleView(); return; }
  // T：测试用，生成 / 移除一个朝你开枪的枪手
  if (e.code === 'KeyT') { e.preventDefault(); if (!state.void) toggleGunman(); return; }
  // V：连按两下 = 心灵感应（进入 / 离开虚空）。念力已经并到左键（十一直接左键举起 / 抛出）
  if (e.code === 'KeyV') { e.preventDefault(); if (!e.repeat) onVPress(); return; }

  if (e.code === 'KeyZ') { e.preventDefault(); openMap(); return; }
  if (e.code === 'Tab') { e.preventDefault(); cycleHero(); return; }
  if (e.code === 'KeyF') toggleUpsideDown();
  if (e.code === 'KeyN') toggleNight();
  if (e.code === 'KeyM') { state.showMap = !state.showMap; mm.style.display = state.showMap ? '' : 'none'; }
  if (e.code === 'KeyJ' || e.code === 'KeyE') attackPress();
  if (e.code === 'KeyH') { player.hp = player.maxHp; player.hand = 0; updateHpBar(); updateHandHud(); log('恢复体力（手伤也包扎好了）'); }
});
addEventListener('mousedown', e => {
  if (pro && pro.active) { pro.onMouseDown(e); return; }
  if (!state.running || e.button !== 0) return;
  if (story.busy) { if (cineAdvance) cineAdvance(); return; }
  if (player.down) return;
  if (document.pointerLockElement === canvas) attackPress();
});
addEventListener('mouseup', e => { if (pro && pro.active) pro.onMouseUp(e); });
addEventListener('wheel', e => {
  if (!state.running || state.fp || (pro && pro.active)) return;
  // 第三人称拉远 / 拉近
  state.camDist = THREE.MathUtils.clamp((state.camDist || TP_DIST) + e.deltaY * 0.003, 1.8, 6);
}, { passive: true });
addEventListener('keyup', e => { keys[e.code] = false; if (pro && pro.active) pro.onKeyUp(e); });

const canvas = renderer.domElement;
let locked = false;
function lockPointer(){ try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(()=>{}); } catch(e){} }
canvas.addEventListener('click', () => { if (state.running && !locked) lockPointer(); });
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; });
document.addEventListener('mousemove', e => {
  if (!locked) return;
  state.yaw   -= e.movementX * 0.0022;
  state.pitch -= e.movementY * 0.0022;
  if (e.movementX || e.movementY) state.lookT = performance.now();   // 玩家正在自己转视角，镜头先不自动跟
  const [lo, hi] = state.fp ? PITCH_FP : PITCH_TP;
  state.pitch = Math.max(lo, Math.min(hi, state.pitch));
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  atmosphere.resize();
  if (voidFx) voidFx.resize();
  if (pro && pro.active) pro.resize();
});

const logEl = document.getElementById('log');
const DEBUG_HUD = /[?&]debug=1/.test(location.search);
function log(msg, cls) {
  const d = document.createElement('div');
  if (cls) d.className = cls;
  d.textContent = msg;
  logEl.appendChild(d);
  while (logEl.childElementCount > 9) logEl.removeChild(logEl.firstChild);
  // 正式画面不留一堆调试字：每条 7 秒后淡出（?debug=1 时保留）
  if (!DEBUG_HUD) {
    setTimeout(() => { d.style.transition = 'opacity .8s'; d.style.opacity = '0'; }, 7000);
    setTimeout(() => d.remove(), 7900);
  }
}
document.body.classList.toggle('dbg', DEBUG_HUD);
addEventListener('keydown', e => { if (e.code === 'F3') { e.preventDefault(); document.body.classList.toggle('dbg'); } });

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
let groundCover;
let terrain;
let woodland;
let forestTileAt;

function surfaceY(x, z) {
  return terrain?.heightAt(x, z) ?? 0;
}

function nearFootprint(footprints, x, z, margin) {
  return footprints.some(box =>
    x + margin > box.minX && x - margin < box.maxX && z + margin > box.minZ && z - margin < box.maxZ);
}

async function boot() {
  statusEl.textContent = '读取霍金斯世界数据…';
  const data = LEGACY_WORLD
    ? await fetch('./assets/world/world3d.json').then(r => r.json())
    : HMAP.generateWorldData();
  Object.assign(WORLD, {
    tileM: data.tileM, cols: data.cols, rows: data.rows,
    worldW: data.worldW, worldD: data.worldD,
  });
  statusEl.textContent = '载入地面贴图…';

  // The stitched artwork locates the roads, water and terrain on the map.
  // The ground uses a de-redded copy (hawkins_ground.png): the 2D map paints
  // building footprints red, which reads on the ground as flat red slabs.
  // The minimap keeps the original artwork, so buildings still show there.
  // (New layout: ground colour, minimap and Z map are all drawn from
  // hawkins-map.js, so they are the same picture of the same town.)
  const hkArt = LEGACY_WORLD ? null : makeHawkinsArt();
  worldArt = hkArt
    ? new THREE.CanvasTexture(hkArt.groundArt)
    : await new Promise((res, rej) => texLoader.load(data.groundArt || data.art, res, undefined, rej));
  worldArt.colorSpace = THREE.SRGBColorSpace;
  worldArt.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  worldArt.wrapS = worldArt.wrapT = THREE.ClampToEdgeWrapping;

  const cover = createGroundCoverage(data);
  forestTileAt = (x, z) => cover.sampleCover(x, z) && !nearFootprint(buildings, x, z, 1.2);
  terrain = createForestTerrain(data, cover);
  const groundMat = await createGroundMaterial(renderer, worldArt, data, cover, coarsePointer);
  const ground = new THREE.Mesh(terrain.geometry, groundMat);
  ground.name = 'Hawkins ground';
  ground.receiveShadow = true;
  scene.add(ground);

  groundCover = createForestGroundCover({
    sampleCover: forestTileAt,
    surfaceY,
    minX: -WORLD.worldW / 2, maxX: WORLD.worldW / 2,
    minZ: -WORLD.worldD / 2, maxZ: WORLD.worldD / 2,
    coarse: coarsePointer,
  });
  scene.add(groundCover.group);

  // a skirt so the horizon does not show the void past the map edge
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x8e9c94, roughness: 1 });
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.worldW + 4000, WORLD.worldD + 4000), skirtMat);
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.y = -0.6;
  scene.add(skirt);

  statusEl.textContent = `生成 ${data.buildings.length} 栋建筑…`;
  // City roads as geometry (asphalt + centre dashes + curbs). This only
  // adds meshes on top of the road tiles; the forest ground is untouched.
  buildCity(data);
  if (LEGACY_WORLD) buildRoads(scene, data);
  else {
    // roads, sidewalks, lots, props, landmark stand-ins / GLBs, far woods
    hk = buildHawkins(scene, { renderer, surfaceY, coarse: coarsePointer, wallSurface, roofSurface, buildingRoot, art: hkArt });
    statusEl.textContent = '载入霍金斯地标模型…';
    await hk.ready;              // landmark GLBs (assets/town/manifest.json) decide their own colliders
    for (const c of hk.colliders) {
      const rec = { minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, h: c.h, y: c.y || surfaceY((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2) };
      if (c.h >= 2.5 && (c.maxX - c.minX) * (c.maxZ - c.minZ) > 6) buildings.push(rec); else propBoxes.push(rec);
      addToGrid(rec);
    }
    if (mapc.width / mapc.height !== WORLD.worldW / WORLD.worldD) { mapc.width = 1100; mapc.height = Math.round(1100 * WORLD.worldD / WORLD.worldW); }
    log(`霍金斯布局：${HMAP.info().houses} 栋住宅 · ${HMAP.info().landmarks} 处地标 · ${hk.colliders.length} 个碰撞体`);
  }
  // No water surface: every non-road tile is grass, so the lake quads that
  // used to sit on the ground are gone (buildWater removed).
  buildProps(data);
  buildLoose(data);
  const solidFootprints = buildings.concat(propBoxes, looseFoot);
  woodland = createWoodland(scene, data, {
    coarse: coarsePointer,
    sampleCover: forestTileAt,
    surfaceY,
    blocked: (x, z, margin) => nearFootprint(solidFootprints, x, z, margin),
    nearBuilding: (x, z, margin) => nearFootprint(buildings, x, z, margin),
  });
  treeSpots = woodland.trunks;
  for (const { x, z, radius } of treeSpots) {
    addToGrid({ minX: x - radius, maxX: x + radius, minZ: z - radius, maxZ: z + radius, h: 3 });
  }

  spawnPlayer(data);
  statusEl.textContent = '载入真人角色…';
  await Promise.all([loadScans(), woodland.ready]);
  log(`植被：${treeSpots.length} 棵乔木 · 林下草丛与蕨类`);
  loadStory();
  buildActor(story.hero);
  initParticles();
  initGunFx(scene);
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
    const info = await physics.init({ start: state.pos, terrain });
    for (const b of buildings) physics.addStaticBox(b.minX, 0, b.minZ, b.maxX, b.h, b.maxZ);
    // Tree trunks and solid props were visual-only before — the player walked
    // straight through every trunk and trash can. Give them colliders too.
    for (const { x, y, z, radius } of treeSpots) {
      physics.addStaticBox(x - radius, y - 0.15, z - radius, x + radius, y + 3, z + radius);
    }
    for (const p of propBoxes) physics.addStaticBox(p.minX, p.y, p.minZ, p.maxX, p.y + p.h, p.maxZ);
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
// =========================================================================
//  WATER
// =========================================================================
// =========================================================================
//  PROPS  — the map's own Unit objects (bushes, mailboxes, chests, ramps…)
// =========================================================================
const PROP_SIZE = {
  Trashcan: [0.9, 1.1, 0.9], MailboxBreakable: [0.5, 1.3, 0.5],
  Chest: [1.2, 0.9, 0.8], Gnome: [0.5, 0.9, 0.5], Grave: [0.9, 1.4, 0.5],
  Toolbox: [0.8, 0.4, 0.5], Barrel: [0.9, 1.2, 0.9], HawkinsBarrel: [0.9, 1.2, 0.9],
  Crate: [1.1, 1.1, 1.1], BikeRamp: [2.4, 0.7, 1.6], WillPipe: [0.7, 2.0, 0.7],
  Telephone: [0.7, 2.0, 0.7], TV: [0.9, 0.7, 0.6], Fridge: [1.0, 1.9, 0.8],
  ArcadeMachines: [1.0, 2.0, 0.9], Sawhorse: [1.9, 1.0, 0.5], Tentacle: [1.6, 2.4, 1.6],
  BikeRamp_1: [2.4, 0.7, 1.6], BikeRamp_2: [2.4, 0.7, 1.6],
};

// 这些物件交给念力系统（tk-objects.js）：十一可以举起来扔
const PROP_LOOSE = { Trashcan: 'trash', Barrel: 'barrel', HawkinsBarrel: 'barrel', Crate: 'crate', Chest: 'chest',
  TV: 'tv', Toolbox: 'toolbox', Gnome: 'gnome', Sawhorse: 'sawhorse', MailboxBreakable: 'mailbox' };
let loose = null;                   // 念力能举的散落物件
const looseFoot = [];               // 它们的占地（种树时避开）
function buildLoose(data) {
  loose = createLooseObjects(scene, { surfaceY });
  const put = (kind, x, z, rot) => {
    const o = loose.add(kind, x, z, rot);
    if (o) looseFoot.push({ minX: x - o.radius, maxX: x + o.radius, minZ: z - o.radius, maxZ: z + o.radius, h: 1 });
  };
  for (const p of (hk && hk.loose) || []) put(p.kind, p.x, p.z, p.rot);
  for (const u of (data.objects || [])) {
    const k = u.type === 'Unit' && PROP_LOOSE[u.props?.Proto];
    if (k) put(k, toSceneX(u.mx), toSceneZ(u.my), (u.props.Rot || 0) * Math.PI / 180 || Math.random() * 6.28);
  }
  loose.build();
  log(`念力物件：${loose.stats().count} 个（垃圾桶 / 邮筒 / 长椅 / 木箱……）`);
}

function buildProps(data) {
  const units = (data.objects || []).filter(o => o.type === 'Unit' && o.props?.Proto && o.props.Proto !== 'Bush' && !PROP_LOOSE[o.props.Proto]);
  if (!units.length) return;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshStandardMaterial({ color: 0x6b7a5e, roughness: 0.95 });
  const mesh = new THREE.InstancedMesh(geo, mat, units.length);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const palette = { Trashcan: 0x4a4f52, Chest: 0x7a5a2e, Grave: 0x8a8a86,
                    BikeRamp: 0x9b5a2a, WillPipe: 0x8a6a3a, Gnome: 0x9a4a4a, TV: 0x2a2d30 };

  units.forEach((u, i) => {
    const s = PROP_SIZE[u.props.Proto] || [0.9, 1.0, 0.9];
    const px = toSceneX(u.mx), pz = toSceneZ(u.my);
    const y = surfaceY(px, pz);
    dummy.position.set(px, y + s[1] / 2, pz);
    // Solid props get a collider too — otherwise the player walks through
    // every trash can and chest. Gnomes and toolboxes stay pass-through.
    if (!['Gnome', 'Toolbox'].includes(u.props.Proto)) {
      const rec = { minX: px - s[0] / 2, maxX: px + s[0] / 2,
                    minZ: pz - s[2] / 2, maxZ: pz + s[2] / 2, y, h: s[1] };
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
  // 麦克：和十一同一做法 —— MakeHuman 男孩身体 + Mixamo 骨架和权重（MPFB 插件），只用 Tripo v4 的头（tools/blender/build_mike.py）
  //   旧的 Tripo 整身模型留在 mike_real.glb
  mike: 'assets/models/people/mike_mh.glb',
  // 乔纳森（m33a–m39）用旧的 Tripo 整身模型（lv-m33a-m34.js / lv-m35m39.js 里 L.actor('mike_real')）；
  //   之前没在这张表里，乔纳森整段都不显示
  mike_real: 'assets/models/people/mike_real.glb',
  eric: 'assets/models/people/eric.glb',
  claudia: 'assets/models/people/claudia.glb',
  carla: 'assets/models/people/carla.glb',
  nancy: 'assets/models/people/nancy.glb',
  // 十一和布伦纳：Uthana 自动绑骨（和南希同一套 Mixamo 52 骨）
  eleven: 'assets/models/people/eleven.glb',
  brenner: 'assets/models/people/brenner.glb',
  // 《怪奇物语》角色（ygsmoke69，Sketchfab，CC BY 4.0；骨骼改名成 Mixamo 名：tools/blender/import_rpm_char.py）
  will: 'assets/models/people/will_st.glb',
  // 霍普：Sketchfab sealandair 做的《Chief Jim Hopper》，Uthana 自动绑骨（52 根 mixamorig: 骨架，走下面
  //   usedMixamo 那条身高归一化逻辑，MIXAMO_HEIGHT.hopper = 1.88）。换掉 ygsmoke69 的卡通版 hopper_st
  //   （嘴 / 牙 / 眨眼：cut_mouth.py + add_face.py，hopper_s1 配方；低面数脸，眨眼幅度小）
  hopper: 'assets/models/people/hopper.glb',
  joyce: 'assets/models/people/joyce_st.glb',
  // 卢卡斯 / 达斯汀：第一章开场 D&D 的另外两个玩家（模型在做，文件不在时只是警告、角色不显示）
  lucas: 'assets/models/people/lucas_st.glb',
  dustin: 'assets/models/people/dustin_st.glb',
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
// 南希换成 Uthana 自动绑骨（Mixamo 骨架，52 根骨）后，骨骼名全是
// mixamorig:xxx，扫描名对不上。按这个表再找一遍，找不到才算缺失。
// 注意：three.js 的 GLTFLoader 会把骨骼名里的冒号去掉，所以这里写的是
// 去冒号后的名字（mixamorigHips，不是 mixamorig:Hips）。
const MIXAMO_BONE_MAP = {
  hips: 'mixamorigHips', spine: 'mixamorigSpine', chest: 'mixamorigSpine2',
  neck: 'mixamorigNeck', head: 'mixamorigHead',
  shoulderL: 'mixamorigLeftShoulder', armL: 'mixamorigLeftArm', forearmL: 'mixamorigLeftForeArm',
  shoulderR: 'mixamorigRightShoulder', armR: 'mixamorigRightArm', forearmR: 'mixamorigRightForeArm',
  thighL: 'mixamorigLeftUpLeg', shinL: 'mixamorigLeftLeg', footL: 'mixamorigLeftFoot',
  thighR: 'mixamorigRightUpLeg', shinR: 'mixamorigRightLeg', footR: 'mixamorigRightFoot',
};
// Uthana 导出的南希只有 0.94 m 高（麦克 1.45 m、霍普 1.86 m），按角色身高缩放
const MIXAMO_HEIGHT = { nancy: 1.62, eleven: 1.52, brenner: 1.85, will: 1.43, hopper: 1.88, joyce: 1.6, lucas: 1.46, dustin: 1.41 };   // 麦克不缩放：身高由 MakeHuman 按 12 岁男孩生成（build_mike.py）
const MIXAMO_MEASURE = new Map();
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

// The photogrammetry scans are not watertight: the head alone has ~1900
// boundary edges, so the face is a shell with gaps in it. three.js draws
// single-sided by default, and looking into one of those gaps shows the dark
// interior - a black hole across the mouth and cheek. Blender hides this because
// its materials are double-sided by default. Match that, and the holes close.
function makeDoubleSided(root) {
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m.side !== THREE.DoubleSide) { m.side = THREE.DoubleSide; m.needsUpdate = true; }
    }
  });
}

function loadScans() {
  const loader = new GLTFLoader();
  const jobs = Object.entries(SCAN_FILES).map(([key, url]) =>
    new Promise(res => loader.load(url, g => {
      if (key === 'eleven' || key === 'brenner') shrinkTextures(g.scene);
      makeDoubleSided(g.scene);
      scanCache.set(key, g);
      res(key);
    }, undefined, err => { console.warn('scan failed', key, err); res(null); })));
  // 主角的动捕动作（web/motions，UE5 骨架，载入后在 buildActor 里重定向到各自骨架）
  const motions = loadHeroMotions().catch(err => { console.warn('hero motions failed', err); return false; });
  return Promise.all([Promise.all(jobs), motions]).then(([list, motionOk]) => {
    scanReady = list.some(Boolean);
    log(`真人扫描：${list.filter(Boolean).length} 个（${list.filter(Boolean).join(' / ')}）`);
    if (motionOk) log('主角动作：待机 / 走 / 跑 + 8 个动作 已载入');
    return scanReady;
  });
}

// 十一 / 布伦纳的贴图是 4 张 4096²（颜色 / 法线 / 粗糙度 / 金属度），一个人就要
// 三四百 MB 显存，集成显卡吃不消。游戏镜头下人物最多占半个屏幕高，颜色 / 法线
// 缩到 2048、粗糙度 / 金属度缩到 1024，看不出区别。
function shrinkTextures(root) {
  const done = new Set();
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const [k, max] of [['map', 2048], ['normalMap', 2048], ['roughnessMap', 1024], ['metalnessMap', 1024], ['aoMap', 1024], ['emissiveMap', 1024]]) {
        const t = m[k];
        if (!t || !t.image || done.has(t)) continue;
        done.add(t);
        const img = t.image, w = img.width, h = img.height;
        if (!(w > max || h > max)) continue;
        const s = max / Math.max(w, h);
        const c = document.createElement('canvas');
        c.width = Math.round(w * s); c.height = Math.round(h * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        if (img.close) img.close();
        t.image = c;
        t.needsUpdate = true;
      }
    }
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
  let usedMixamo = false;
  for (const [ours, theirs] of Object.entries(SCAN_BONE_MAP)) {
    let b = null;
    model.traverse(o => { if (!b && o.isBone && o.name === theirs) b = o; });
    // 扫描名找不到就按 Mixamo 名再找（Uthana 绑的南希）
    if (!b) {
      const mix = MIXAMO_BONE_MAP[ours];
      if (mix) model.traverse(o => { if (!b && o.isBone && o.name === mix) b = o; });
      if (b) usedMixamo = true;
    }
    if (b) bones[ours] = b;
  }
  // Uthana/Mixamo 骨架有三个问题，在这里一次修正：
  //  1) 朝向：骨架面朝 +X，游戏约定模型正面是 +Z，不转的话一走路就横着走（螃蟹步）；
  //  2) 尺寸：整个人只有 0.94 m，按 MIXAMO_HEIGHT 缩放到角色身高；
  //  3) 原点在胯部，脚在原点下约 0.56m，整体抬起让鞋底贴地。
  if (usedMixamo) {
    model.updateMatrixWorld(true);
    if (bones.head && bones.hips && bones.thighL && bones.thighR && bones.armL && bones.armR) {
      const P = k => bones[k].getWorldPosition(new THREE.Vector3());
      const up = P('head').sub(P('hips')).normalize();
      const right = P('thighR').sub(P('thighL')).add(P('armR').sub(P('armL')));
      right.addScaledVector(up, -right.dot(up));
      const fwd = new THREE.Vector3().crossVectors(up, right);
      model.rotation.y = -Math.atan2(fwd.x, fwd.z);
      model.updateMatrixWorld(true);
    }
    // 量真实的蒙皮网格（按骨骼变形后的顶点），不看几何体自带的包围盒 —— 十一 / 布伦纳
    // 的网格节点和骨架不在同一个坐标系里，原始包围盒差了一个数量级。每个模型量一次就缓存
    let minY, maxY;
    const mc = MIXAMO_MEASURE.get(key);
    if (mc && Math.abs(mc.rotY - model.rotation.y) < 1e-6) ({ minY, maxY } = mc);
    else {
      const box = new THREE.Box3().setFromObject(model, true);
      minY = box.min.y; maxY = box.max.y;
      MIXAMO_MEASURE.set(key, { minY, maxY, rotY: model.rotation.y });
    }
    const want = MIXAMO_HEIGHT[key];
    const s = (want && isFinite(maxY - minY) && maxY - minY > 0.1) ? want / (maxY - minY) : 1;
    model.scale.setScalar(s);
    if (isFinite(minY)) model.position.y = -minY * s;
    model.updateMatrixWorld(true);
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
  // 南希：头发丝 + 衣服风动（nancy-wind.js；发丝是异步挂上去的）
  if (key === 'nancy') attachNancyWind(model, bones);
  model.userData.mixamo = usedMixamo;
  return { model, bones, mixamo: usedMixamo };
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
  // 不再加脚底的圆形假阴影：角色本身就投射真实阴影，两个叠在一起很假

  root.position.copy(state.pos);
  // 第一人称要绕身体的左右轴往后仰（见 FP_TUNE.lean），先 yaw 再 pitch
  root.rotation.order = 'YXZ';
  scene.add(root);
  actor = {
    root, mesh, bones, t: 0, speed: 0, swing: 0, flinch: 0, hero: heroKey,
    // the player wears a face too: he speaks during cutscenes and his mouth has
    // to move on the lines captioned with his own name
    face: attachFace(bones, { front: 1, seed: Math.random() * 40, root, mesh }),
    // modelled eyes, if this model has them (only the scans that were rebuilt
    // with ball geometry do; the rest return null and are simply skipped)
    eyes: attachEyes(root),
    gesture: HEROES[heroKey].voice || 'explain',
    // offphase the gesture rhythm per hero so switching does not look like the
    // same hand waving with a different face
    seed: Math.random() * 3,
  };
  // 头骨离脚底多高：第三人称镜头的高度、第一人称的眼睛位置都按它算
  root.updateMatrixWorld(true);
  actor.headH = bones.head ? bones.head.getWorldPosition(new THREE.Vector3()).y - root.position.y : 1.45;
  // 第一人称：自己身上离镜头太近的部分（脖子、肩膀顶、头发）在像素着色器里裁掉，
  // 低头时看到的是胸口、腿和脚，而不是从脖子里往下看
  mesh.traverse(o => {
    if (!o.isMesh || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) installFpClip(m);
  });
  // 所有主角都用动捕素材（重定向到各自骨架）驱动走跑待机和动作，不走程序化 poseRig
  if (scanned) {
    try {
      const src = scanCache.get(hero.scan).scene;
      const hints = src.userData || {};
      // 麦克的夹克袖子和衣身是一块布（pockets）：手臂动作收到一半以内
      actor.motion = createHeroMotion(mesh, src, scanned.mixamo ? 'mixamo' : 'scan',
        { armDamp: hints.pockets ? 0.45 : 0, groundY: surfaceY });
    } catch (err) {
      console.warn('hero motion retarget failed', heroKey, err);
      actor.motion = null;
    }
  }
}

const ACTOR_HEAD = out => (actor && actor.bones && actor.bones.head ? actor.bones.head.getWorldPosition(out) : null);
function animateActor(dt) {
  if (!actor) return;
  actor.t += dt;
  // 倒地：骨骼完全交给布娃娃
  if (player.rag) { FP_CLIP.uFpOn.value = 0; return; }
  const overlay = b => {
    // melee swing: a short, sharp sweep of the whole upper body. The arms are
    // replaced outright (setBoneDelta), the torso is composed on top of the
    // walk cycle so it keeps the existing sway.
    if (actor.swing > 0) {
      const k = actor.swing / SWING_TIME;             // 1 → 0
      const s = Math.sin(k * Math.PI);
      if (actor.motion) {
        // 动捕姿态上按权重混入挥拳，起手和收手都从当前动作平滑过渡，不会一下弹回静止姿态
        blendBoneDelta(b.armR, -2.5, 0, 0.5, s);
        blendBoneDelta(b.forearmR, -1.4, 0, 0, s);
      } else {
        setBoneDelta(b.armR, -2.5 * s, 0, 0.5 * s);
        setBoneDelta(b.forearmR, -0.5 - 0.9 * s, 0, 0);
      }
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
    // 中弹：0.06 秒内猛地一抽，然后慢慢缓过来；方向跟着子弹从哪边来
    if (actor.hitReact) {
      const h = actor.hitReact, s = h.side;
      const k = h.t < 0.06 ? h.t / 0.06 : Math.exp(-(h.t - 0.06) * 5);
      if (h.part === 'head') {
        addBoneDelta(b.head, 0.75 * k, 0.55 * s * k, 0.2 * s * k);
        addBoneDelta(b.chest, -0.2 * k, 0.2 * s * k, 0);
      } else if (h.part === 'leg') {
        const L = h.limb || 'L';
        addBoneDelta(b['shin' + L], 0.8 * k, 0, 0);
        addBoneDelta(b['thigh' + L], -0.35 * k, 0, 0);
        addBoneDelta(b.spine, -0.25 * k, 0, 0.15 * (L === 'L' ? 1 : -1) * k);
      } else if (h.part === 'arm') {
        addBoneDelta(b.chest, 0, 0.45 * s * k, 0);
        addBoneDelta(b['forearm' + (h.limb || 'R')], -0.9 * k, 0, 0);
        addBoneDelta(b.head, 0.2 * k, 0, 0);
      } else {
        addBoneDelta(b.spine, -0.4 * k, 0.32 * s * k, 0);
        addBoneDelta(b.chest, -0.3 * k, 0.3 * s * k, 0);
        addBoneDelta(b.head, 0.35 * k, 0.15 * s * k, 0);
      }
    }
    // 打到树 / 墙：右手疼得往回缩、甩手，手越伤抖得越久
    if (actor.handPain > 0) {
      const p = actor.handPain, s = Math.sin(Math.min(1, (1 - p) * 4) * Math.PI * 0.5) * p;
      const tremble = Math.sin(actor.t * 38) * 0.18 * p;
      blendBoneDelta(b.armR, -0.75 + tremble * 0.4, 0, -0.25, s);
      blendBoneDelta(b.forearmR, -1.75 + tremble, 0, 0, s);
      addBoneDelta(b.chest, 0.1 * s, -0.2 * s, 0);
      addBoneDelta(b.head, 0.25 * s, -0.3 * s, 0);
    }
  };
  if (actor.motion) {
    // 程序化层（锁脚 / 看向 / 待机四处看）：远处的人物跳过；第一人称时不动自己的头
    setMotionCamera(camera);
    actor.motion.headLife = !(state.fp && !cine && !state.freecam);
    // 第三人称自由走动：主角的头顺着镜头方向瞟；路人走近主角时会看过来（过场里都不做）
    actor.motion.camLook = !state.fp && !cine && !state.freecam;
    setMotionAttention(cine ? null : ACTOR_HEAD);
    actor.motion.update(dt, actor.speed);
    overlay(actor.bones);
  } else {
    poseRig(actor.bones, actor.t, actor.speed, overlay);
  }
  // 第一人称时把头缩没（镜头在眼睛里，不能看到自己脸的内侧）、打开近处裁切、
  // 身体绕脚往后仰一点（动捕待机是前倾的，头比脚靠前 25–30 cm，不仰的话低头时
  // 脚藏在胸口后面）；过场里全部恢复
  const fpBody = state.fp && !cine && !state.freecam;
  if (actor.bones.head) actor.bones.head.scale.setScalar(fpBody ? 0.001 : 1);
  FP_CLIP.uFpOn.value = fpBody ? 1 : 0;
  actor.root.rotation.x = fpBody ? -FP_TUNE.lean : 0;
  // Speech. Applied after poseRig so the gesture replaces the walk-cycle arms
  // rather than being overwritten by them a frame later.
  const heroTalking = !!(cine && cine.talking && cine.talking.hero);
  if (actor.face) updateFace(actor.face, dt, heroTalking, 1);
  // The player's eyes are only visible in third person and in cutscenes (first
  // person hides the head entirely), so skipping the work in first person saves
  // two bone updates a frame for no visible loss.
  if (actor.eyes) {
    if (fpBody) { actor.eyes.look = null; }
    else if (cine && cine.standIn) lookAt(actor.eyes, cine.standIn.position);
    updateEyes(actor.eyes, dt);
  }
  if (heroTalking) applyGesture(actor.bones, actor.t, true, actor.gesture, actor.seed || 0);
  if (actor.swing > 0) actor.swing = Math.max(0, actor.swing - dt);
  if (actor.flinch > 0) actor.flinch = Math.max(0, actor.flinch - dt * 3.2);
  if (actor.handPain > 0) actor.handPain = Math.max(0, actor.handPain - dt * (1.6 - Math.min(0.9, (player.hand || 0) / 110)));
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
      const floor = surfaceY(this.pos[i * 3], this.pos[i * 3 + 2]) + 0.02;
      if (this.pos[i * 3 + 1] < floor) {
        this.pos[i * 3 + 1] = floor;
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

    root.position.set(x, surfaceY(x, z), z);
    scene.add(root);

    this.root = root;
    this.mesh = mesh;
    this.bones = bones;
    this.blob = null;          // 圆形假阴影已去掉，只保留真实投影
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
    this.rag = null;           // 念力举起 / 抛飞时的布娃娃（ragdoll.js）
    this.ragState = null;      // 'held' | 'flying' | 'down' | 'dead'
    this.rising = null;        // 摔倒后爬起来的过渡
    this.baseColors = mesh.userData.baseColors;
    // 路人也用动捕的待机 / 走 / 跑（和主角同一套素材，重定向到各自的扫描骨架）
    this.motion = null;
    if (scanned) {
      try { this.motion = createHeroMotion(mesh, scanCache.get(scanKey).scene, 'scan', { randomPhase: true, groundY: surfaceY }); }
      catch (err) { console.warn('npc motion retarget failed', scanKey, err); }
    }
    // 路人也眨眼（face-life.js）：只有带 blinkL / blinkR 形态键或眼骨的扫描模型才有，程序化假人是 null
    this.faceLife = null;
    if (scanned) { try { this.faceLife = makeFace(mesh, this); } catch (err) { console.warn('npc makeFace failed', scanKey, err); } }
  }

  hurt(point, dir, power) {
    if (this.dead || this.rag) return false;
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
    // 记下倒下那一刻的姿态：瘫软从这里过渡过去，而不是先弹回静止姿态再倒
    this.deathFrom = {};
    for (const [k, b] of Object.entries(this.bones)) if (b && b.isBone) this.deathFrom[k] = b.quaternion.clone();
    bloodPS.emit({
      x: this.root.position.x, y: 1.0, z: this.root.position.z, dir: this.fallDir,
      spread: 3.2, count: 60, color: 0x6e0a0d, colorJitter: 0.4,
      size: 0.1, sizeJitter: 0.9, life: 1.4, lifeJitter: 0.7, drag: 1.2, gravity: 11,
    });
    log('NPC 被击倒', 'warn');
    // 有物理就倒成布娃娃：顺着这一拳的方向飞出、翻倒、四肢瘫软落地
    if (makeRagdollFor(this, 0.04)) {
      this.ragState = 'dead'; this.deadT = 0;
      this.rag.setVelocity({ x: this.fallDir.x * 4.2, y: 1.6, z: this.fallDir.z * 4.2 },
        { x: this.fallDir.z * 3.2, y: (Math.random() - 0.5) * 1.5, z: -this.fallDir.x * 3.2 });
    }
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
    const floor = surfaceY(p.x, p.z);
    if (p.y <= floor) { p.y = floor; this.vel.y = 0; this.onGround = true; }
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

    // 布娃娃状态：骨骼由物理驱动（见 TELEKINESIS 一节），这里什么都不做
    if (this.rag || this.gone) return;

    if (this.dead) {
      this.deadT += dt;
      // collapse: the body goes limp *first*, then the whole figure tips over
      // about its feet. Posing limply matters — without it the corpse falls
      // like a plank with its arms still out.
      const limp = Math.min(1, this.deadT / 0.45);
      const R = (name, x, y, z) => {
        const b = this.bones[name];
        if (!b) return;
        const from = this.motion && this.deathFrom && this.deathFrom[name];
        if (from) { setBoneDelta(b, x, y, z); b.quaternion.slerpQuaternions(from, _bq2.copy(b.quaternion), limp); }
        else setBoneDelta(b, x * limp, y * limp, z * limp);
      };
      R('armL', -0.35, 0, -0.55);
      R('armR', -0.35, 0, 0.55);
      R('forearmL', -0.55, 0, 0);
      R('forearmR', -0.55, 0, 0);
      R('thighL', -0.12, 0, 0);
      R('thighR', -0.28, 0, 0);
      R('shinL', 0.55, 0, 0);
      R('shinR', 0.35, 0, 0);
      R('head', 0.25, 0, 0);
      R('spine', 0.1, 0, 0);

      const k = Math.min(1, this.deadT / 0.85);
      const ease = 1 - Math.pow(1 - k, 3);
      // The tilt pivots about the ankles, which sit at the root origin, so a
      // prone body lies in the horizontal plane y = root.position.y. Anything
      // more than a body's half-thickness there reads as floating; this small
      // lift just keeps the back from sinking into the grass.
      this.root.rotation.y = this.fallYaw || 0;
      const tilt = -ease * (Math.PI / 2) * 0.94;
      this.root.rotation.x = tilt;
      if (this.blob) this.blob.material.opacity = 0.3 * (1 - Math.min(1, this.deadT / 3));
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
      // Slide along the surface while the body tilts around its ankles.
      const damp = 1 - Math.min(0.9, 5.5 * dt);
      this.vel.x *= damp; this.vel.z *= damp;
      this.root.position.x += this.vel.x * dt;
      this.root.position.z += this.vel.z * dt;
      this.root.position.y = surfaceY(this.root.position.x, this.root.position.z) + 0.14 * ease;
      return;
    }

    const dx = playerPos.x - this.root.position.x;
    const dz = playerPos.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);

    let wantX = 0, wantZ = 0;
    if (this.gun && !this.rising && this.stagger <= 0) {
      // 枪手：保持距离、举枪瞄准、点射（见 GUNFIGHT 一节）
      const w = gunmanThink(this, dt, dx, dz, dist);
      wantX = w.x; wantZ = w.z;
    } else if (this.rising) {
      // 从地上爬起来：这段时间不走动
    } else if (this.stagger > 0) {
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
    // 路人散步 1.3 m/s；被打急了追人是小跑 3.2 m/s（玩家慢走追不上，按 Shift 跑得掉）
    const pace = this.gun ? 1.4 : this.hostile ? 3.2 : 1.3;
    this.vel.x += (wantX * pace - this.vel.x) * Math.min(1, accel * dt * 0.5);
    this.vel.z += (wantZ * pace - this.vel.z) * Math.min(1, accel * dt * 0.5);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.move(dt);

    // Face where the feet are going. Facing the player while walking to a
    // wander target makes the body walk sideways — a crab. Only stare at the
    // player when close and hostile (a fight) or standing still nearby.
    const targetYaw = (this.hostile && (dist < 6 || (this.gun && this.gun.aiming))) ? Math.atan2(dx, dz)
      : (this.speed > 0.4 ? Math.atan2(this.vel.x, this.vel.z)
        : (dist < 4 ? Math.atan2(dx, dz) : this.root.rotation.y));
    let d = targetYaw - this.root.rotation.y;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.root.rotation.y += d * Math.min(1, 7 * dt);

    // 有动捕时，受击 / 挥手按权重混入当前动作姿态；没有（扫描没载入）就走老的程序化姿态
    const D = (b, x, y, z, s) => this.motion ? blendBoneDelta(b, x, y, z, s) : setBoneDelta(b, x * s, y * s, z * s);
    const overlay = b => {
      if (this.stagger > 0) {
        const s = this.stagger;
        D(b.spine, -0.7, 0, 0, s);
        D(b.chest, -0.5, 0, 0, s);
        D(b.head, 0.8, 0, 0, s);
        D(b.armL, -0.9, 0, 0.9, s);
        D(b.armR, -1.1, 0, -0.9, s);
      }
      // reaching swipe at melee range
      if (this.attackCd > 0) this.attackCd = Math.max(0, this.attackCd - dt);
      if (this.hostile && !this.gun && !this.rising && dist < 1.9 && this.attackCd <= 0) {
        this.attackCd = 0.9;
        playerHurt(6, this.root.position);
      }
      if (this.attackCd > 0.55) {
        const s = (this.attackCd - 0.55) / 0.35;
        D(b.armR, -1.9, 0, 0, s);
        D(b.chest, 0, -0.5, 0, s);
      }
    };
    if (this.motion) {
      // 被击退时的滑动不算走路：受击期间不让腿跟着速度迈步
      this.motion.update(dt, this.speed * (1 - this.stagger));
      if (this.rising) applyRising(this, dt);
      overlay(this.bones);
      if (this.gun) updateGunPose(this, dt);
      // 眨眼：离玩家 45 m 以内才更新（远处看不见，省 CPU）；死了、布娃娃时不眨
      if (this.faceLife && !this.dead && playerPos && this.root.position.distanceToSquared(playerPos) < 2025) this.faceLife.update(dt);
    } else {
      poseRig(this.bones, this.t, this.speed, overlay);
      if (this.rising) applyRising(this, dt);
      if (this.gun) updateGunPose(this, dt);
    }
  }
}

// 把一个“角色坐标系里的姿态增量”按权重 w 混到骨骼当前姿态上（当前姿态通常
// 是动捕刚写进去的那一帧）。w=0 不动，w=1 等于 setBoneDelta。
const _bq1 = new THREE.Quaternion(), _bq2 = new THREE.Quaternion();
function blendBoneDelta(b, x, y, z, w) {
  if (!b || !(w > 0)) return;
  if (w >= 1) { setBoneDelta(b, x, y, z); return; }
  _bq1.copy(b.quaternion);
  setBoneDelta(b, x, y, z);
  b.quaternion.slerpQuaternions(_bq1, _bq2.copy(b.quaternion), w);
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
  log(`NPC：${npcs.length} 名（动捕动画 · 受击 / 击倒）`);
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
  if (player.hp <= 0) log('你受了重伤 — 按 H 恢复', 'err');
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
  if (!state.running || state.void) return;
  if (actor.swing > 0.05) return;
  actor.swing = SWING_TIME;
  const origin = new THREE.Vector3(state.pos.x, 0, state.pos.z);
  const fwd = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  let best = null, bestD = 1e9, bestPoint = null;
  for (const n of npcs) {
    if (n.dead || n.rag) continue;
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
    // 没打到人：看拳头前面是不是树 / 墙（Rapier 射线打静态碰撞体）
    if (punchWorld(fwd)) return;
    // whiff: a little dust at the feet so the swing still reads
    dustPS.emit({
      x: origin.x + fwd.x * 1.2, y: 0.1, z: origin.z + fwd.z * 1.2,
      spread: 1.1, count: 6, color: 0x8d8577, size: 0.1,
      life: 0.35, drag: 3, gravity: -0.2,
    });
    return;
  }
  // 手打伤了，出拳也就没那么狠
  best.hurt(bestPoint, fwd, (34 + Math.random() * 12) * (1 - (player.hand || 0) / 170));
  hitStop = Math.max(hitStop, 0.055);
  shake = Math.max(shake, 0.34);
  updateHpBar();
}

// =========================================================================
//  拳头打树 / 打墙：树会被打得晃、掉叶子、崩树皮；墙崩出墙渣、留下裂纹；
//  南希的手会受伤（掉血、手疼甩手、伤重了滴血、出拳变弱，H 治好）
// =========================================================================
function punchWorld(fwd) {
  if (!physReady || !actor) return false;
  const H = actor.headH || 1.45;
  const oy = state.pos.y + H * 0.8;
  // 树：直接打树干的真实网格（碰撞盒比树干粗一圈，用它的话木屑会在半空崩出来）
  const th = trunkRay(state.pos.x, oy, state.pos.z, fwd, 1.25);
  let P, N, tree = null;
  if (th) {
    P = th.point; N = th.normal;
    let bd = 2;
    for (const t of treeSpots) { const d = Math.hypot(t.x - P.x, t.z - P.z); if (d < bd) { bd = d; tree = t; } }
    tree = tree || { x: P.x - N.x * 0.15, z: P.z - N.z * 0.15, y: state.pos.y };
  } else {
    const hit = physics.castStatic(state.pos.x, oy, state.pos.z, fwd.x, 0, fwd.z, 1.1);
    if (!hit || Math.abs(hit.ny) > 0.7) return false;
    // 打到的是树的碰撞盒、但拳头没碰到树干：落空
    for (const t of treeSpots) if (Math.hypot(t.x - hit.x, t.z - hit.z) < (t.radius || 0.3) + 0.2) return false;
    P = new THREE.Vector3(hit.x, hit.y, hit.z);
    N = new THREE.Vector3(hit.nx, hit.ny, hit.nz);
  }
  state.lastPunch = { kind: tree ? 'tree' : 'wall', mesh: !!th, p: P.toArray().map(v => +v.toFixed(2)),
    from: [+state.pos.x.toFixed(2), +state.pos.z.toFixed(2)], tree: tree ? [+tree.x.toFixed(2), +tree.z.toFixed(2)] : null };
  hitStop = Math.max(hitStop, 0.075);
  shake = Math.max(shake, 0.3);
  if (tree) {
    woodland.shake?.(tree.x, tree.z, fwd.x, fwd.z, 0.075);
    spawnDebris(scene, P, N, 'bark', 6 + (Math.random() * 5 | 0), { speed: 3.2 });
    spawnDebris(scene, P, N, 'wood', 3, { speed: 2.5 });
    dustPS.emit({ x: P.x, y: P.y, z: P.z, dir: N, spread: 1.2, count: 10, color: 0x6b5a44, colorJitter: 0.2,
      size: 0.07, sizeJitter: 0.6, life: 0.6, lifeJitter: 0.5, drag: 3, gravity: 1.5 });
    leafFall(tree, 40);
    handInjury(9, '一拳打在树上');
  } else {
    const brick = Math.random() < 0.35;
    spawnDebris(scene, P, N, brick ? 'brick' : 'concrete', 10 + (Math.random() * 6 | 0), { speed: 4.2 });
    dustPS.emit({ x: P.x, y: P.y, z: P.z, dir: N, spread: 1.6, count: 22, color: 0xa39d92, colorJitter: 0.15,
      size: 0.16, sizeJitter: 0.7, life: 1.3, lifeJitter: 0.5, drag: 2.4, gravity: 0.25 });
    wallCrack(P, N, 0.3 + Math.random() * 0.12);
    handInjury(15, '一拳砸在墙上');
  }
  return true;
}

// 水平射线打树干网格（只看树干，不看树叶卡片），返回命中点和朝外的法线
let trunkMeshes = null;
const _trc = new THREE.Raycaster();
function trunkRay(x, y, z, dir, far, flat = true) {
  if (!trunkMeshes) {
    const wg = scene.getObjectByName('Hawkins woodland');
    if (!wg) return null;
    trunkMeshes = wg.children.filter(o => o.isInstancedMesh && !(o.material && o.material.alphaTest > 0));
    if (!trunkMeshes.length) { trunkMeshes = null; return null; }
  }
  _trc.set(new THREE.Vector3(x, y, z), new THREE.Vector3(dir.x, flat ? 0 : dir.y, dir.z).normalize());
  _trc.far = far;
  const near = trunkMeshes.filter(m => m.visible && m.boundingSphere
    && Math.hypot(m.boundingSphere.center.x - x, m.boundingSphere.center.z - z) < m.boundingSphere.radius + far);
  const h = _trc.intersectObjects(near, false)[0];
  if (!h) return null;
  const n = h.face ? h.face.normal.clone() : _trc.ray.direction.clone().negate();
  if (h.face && h.instanceId != null) {
    const im = new THREE.Matrix4();
    h.object.getMatrixAt(h.instanceId, im);
    n.transformDirection(im);
  }
  if (flat) n.y = 0;
  if (n.lengthSq() < 1e-4 || n.dot(_trc.ray.direction) > 0) n.copy(_trc.ray.direction).negate();
  n.normalize();
  return { point: h.point.clone(), normal: n, dist: h.distance };
}

// 树冠里飘下来的叶子：慢慢打着旋落地
function leafFall(tree, count) {
  const top = (tree.y || 0) + 3;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, r = 0.4 + Math.random() * 2.4;
    dustPS.emit({ x: tree.x + Math.cos(a) * r, y: top + Math.random() * 5, z: tree.z + Math.sin(a) * r, spread: 0.6, count: 1,
      color: [0x5d7a2e, 0x6f8a36, 0x8a8a3a, 0x4d6a26][i % 4], colorJitter: 0.2, size: 0.13, sizeJitter: 0.5,
      life: 3.2, lifeJitter: 0.4, drag: 3.2, gravity: 1.3 });
  }
}

// 墙上的裂纹贴花
const wallCracks = [];
let crackTex = null;
function wallCrack(P, N, size) {
  if (!crackTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const hole = g.createRadialGradient(128, 128, 0, 128, 128, 46);
    hole.addColorStop(0, 'rgba(40,36,32,.95)'); hole.addColorStop(0.55, 'rgba(70,64,58,.7)'); hole.addColorStop(1, 'rgba(90,84,76,0)');
    g.fillStyle = hole; g.beginPath(); g.arc(128, 128, 46, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(30,26,22,.9)'; g.lineCap = 'round';
    for (let k = 0; k < 11; k++) {
      let x = 128, y = 128, a = k / 11 * Math.PI * 2 + Math.random() * 0.4, w = 3.2;
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 9; s++) { a += (Math.random() - 0.5) * 0.7; x += Math.cos(a) * 13; y += Math.sin(a) * 13; g.lineWidth = w; g.lineTo(x, y); w *= 0.82; }
      g.stroke();
    }
    crackTex = new THREE.CanvasTexture(c);
    crackTex.colorSpace = THREE.SRGBColorSpace;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size * 2, size * 2), new THREE.MeshStandardMaterial({
    map: crackTex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  m.position.copy(P).addScaledVector(N, 0.01);
  m.lookAt(P.x + N.x, P.y + N.y, P.z + N.z);
  m.rotateZ(Math.random() * Math.PI * 2);
  scene.add(m);
  wallCracks.push(m);
  while (wallCracks.length > 24) { const o = wallCracks.shift(); scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
}

let handHudEl = null;
function updateHandHud() {
  if (!handHudEl) {
    handHudEl = document.createElement('div');
    handHudEl.style.cssText = 'position:fixed;left:24px;bottom:128px;z-index:25;pointer-events:none;'
      + 'font:600 12px/1 system-ui,sans-serif;color:#ff8a7a;text-shadow:0 1px 3px #000;letter-spacing:1px';
    document.body.appendChild(handHudEl);
  }
  const h = Math.round(player.hand || 0);
  handHudEl.textContent = h > 0 ? `✋ 右手受伤 ${h}%${h >= 40 ? ' · 流血' : ''}（H 治疗）` : '';
}
function handInjury(amount, what) {
  const a = amount * (0.8 + Math.random() * 0.4);
  player.hand = Math.min(100, (player.hand || 0) + a);
  player.hp = Math.max(0, player.hp - a * 0.35);
  updateHpBar();
  flashScreen(0.16);
  if (actor) actor.handPain = 1;
  const hb = actor && (actor.bones.forearmR && actor.bones.forearmR.children.find(c => c.isBone) || actor.bones.forearmR);
  if (hb && player.hand > 25) {
    const p = hb.getWorldPosition(_tk1);
    bloodPS.emit({ x: p.x, y: p.y, z: p.z, spread: 1.2, count: 6 + (player.hand / 10 | 0), color: 0x8a0f12, colorJitter: 0.3,
      size: 0.04, sizeJitter: 0.6, life: 0.7, lifeJitter: 0.5, drag: 1.5, gravity: 11 });
  }
  updateHandHud();
  log(`${what} — 右手受伤 ${Math.round(player.hand)}%`, 'warn');
}

// =========================================================================
//  TELEKINESIS — 念力（十一的超能力）
//
//   十一直接左键（或 E / J）：举起视线前方最近的人或物件（垃圾桶、邮筒、长椅、木箱……），
//   画面转绿；再按左键顺着视线抛出去。前方没有目标时左键照常出拳。
//   人：布娃娃，四肢下垂，活人会蹬腿挣扎；
//   再按左键：顺着视线抛出去。全身刚体带着速度和翻滚飞出，撞地 / 撞墙由
//   Rapier 算，落地后按“飞出去多远 + 撞得多狠”算伤害：扔得越远伤得越重。
//   没死的人躺一会儿会爬起来（并且记仇），死了的躺着，过一会儿淡出。
//   飞出去的人撞到站着的路人，会把他也撞倒。
// =========================================================================
const TK = { on: false, held: null, obj: null, cand: null, holdT: 0, holdDist: 3.6, t: 0, cool: 0, fx: null, visT: 0 };
const TK_RANGE = 22, TK_CONE = 0.8;
const TK_FILTER = 'sepia(.42) hue-rotate(62deg) saturate(1.65) contrast(1.08) brightness(.93)';
const TK_THROW = 19;          // m/s，抛出速度（顺着视线，再加一点上抛）
const _tk1 = new THREE.Vector3(), _tk2 = new THREE.Vector3(), _tk3 = new THREE.Vector3();
const _rq = new THREE.Quaternion(), _rp = new THREE.Vector3();
const UPV = new THREE.Vector3(0, 1, 0);

function tkOverlay() {
  if (TK.fx) return TK.fx;
  const vig = document.createElement('div');
  vig.id = 'tkfx';
  vig.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:24;opacity:0;transition:opacity .35s;'
    + 'background:radial-gradient(ellipse at center, rgba(20,255,120,0) 40%, rgba(6,70,30,.5) 82%, rgba(0,30,12,.86) 100%);';
  const lines = document.createElement('div');
  lines.style.cssText = 'position:absolute;inset:0;opacity:.14;mix-blend-mode:overlay;'
    + 'background:repeating-linear-gradient(0deg, rgba(150,255,190,.3) 0 1px, transparent 1px 3px)';
  vig.appendChild(lines);
  const ret = document.createElement('div');
  ret.style.cssText = 'position:fixed;left:50%;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;'
    + 'border:1.5px solid rgba(150,255,185,.85);box-shadow:0 0 10px rgba(80,255,140,.7), inset 0 0 6px rgba(80,255,140,.5);'
    + 'pointer-events:none;z-index:27;opacity:0;transition:opacity .3s, transform .14s';
  const hud = document.createElement('div');
  hud.style.cssText = 'position:fixed;left:50%;top:12%;transform:translateX(-50%);z-index:27;pointer-events:none;opacity:0;'
    + 'transition:opacity .3s;font:600 14px/1.6 system-ui,sans-serif;letter-spacing:6px;color:#bfffd4;'
    + 'text-shadow:0 0 12px rgba(60,255,140,.9);text-align:center;white-space:nowrap';
  document.body.append(vig, ret, hud);
  TK.fx = { vig, ret, hud };
  return TK.fx;
}
function tkHud(sub) {
  tkOverlay().hud.innerHTML = '念 力<br><span style="font-weight:400;font-size:11px;letter-spacing:1px;color:#97e6b3">'
    + sub + '</span>';
}
function pulseReticle(scale = 1.5) {
  const r = tkOverlay().ret;
  r.style.transform = `scale(${scale})`;
  setTimeout(() => { r.style.transform = ''; }, 140);
}

// 念力不再单独开关：十一左键 = 举起前方的人 / 物件，再按左键抛出。
// TK.on 只表示“正在托举”时的绿色画面效果是否开着。
function toggleTK() { exitTK(); }
function tkVisual(on) {
  const fx = tkOverlay();
  clearTimeout(TK.visT);
  if (on) {
    TK.on = true;
    fx.vig.style.opacity = '1'; fx.ret.style.opacity = '1'; fx.hud.style.opacity = '1';
    canvas.style.transition = 'filter .35s';
    canvas.style.filter = TK_FILTER;
  } else {
    TK.on = false;
    fx.vig.style.opacity = '0'; fx.ret.style.opacity = '0'; fx.hud.style.opacity = '0';
    canvas.style.filter = '';
  }
}
function enterTK() { log('念力已并到左键：十一对着人或物件按左键举起，再按左键抛出', 'warn'); }
function exitTK() {
  if (TK.held) releaseHeld(null);
  if (TK.obj) { const o = TK.obj; TK.obj = null; loose.release(o, null, null); }
  setTkGlow(null);
  setTkMark(null);
  if (actor && actor.motion) actor.motion.setOverlay(null);
  if (TK.fx) tkVisual(false);
}
// 左键 / E / J：十一先试念力（前方有人或物件），没有目标才出拳；别的角色直接出拳
function attackPress() {
  if (story.hero === 'eleven' && !state.void && tkClick()) return;
  doMelee();
}

// =========================================================================
//  心灵感应 — 十一的虚空（连按两下 V 进入 / 离开）
//   黑色无边的空间，脚下一层浅水（真实镜面倒影 + 脚步涟漪）。外面的世界
//   在这期间暂停。具体玩法以后再设计。
// =========================================================================
let voidFx = null, vTapTimer = null, voidFadeEl = null, voidHudEl = null;
const V_DOUBLE_MS = 300;
function onVPress() {
  if (vTapTimer) {                        // 第二下：心灵感应
    clearTimeout(vTapTimer); vTapTimer = null;
    toggleVoid();
    return;
  }
  // 第一下先等 0.3 秒，看是不是双击；单击 V 现在只提示念力在左键
  vTapTimer = setTimeout(() => {
    vTapTimer = null;
    if (!state.void && story.hero === 'eleven') log('念力在左键：对着人或物件按左键举起 · 连按两下 V 进入虚空', 'warn');
    else if (!state.void) log('心灵感应是十一的超能力 — 按 Tab 切换到十一', 'warn');
  }, V_DOUBLE_MS);
}
function toggleVoid() { if (state.void) leaveVoid(); else enterVoid(); }
function voidFade(on, ms = 380) {
  if (!voidFadeEl) {
    voidFadeEl = document.createElement('div');
    voidFadeEl.style.cssText = 'position:fixed;inset:0;background:#000;pointer-events:none;z-index:29;opacity:0;';
    document.body.appendChild(voidFadeEl);
  }
  voidFadeEl.style.transition = `opacity ${ms}ms ease-in-out`;
  voidFadeEl.style.opacity = on ? '1' : '0';
}
function enterVoid() {
  if (!actor || state.void || state.voidBusy) return false;
  if (story.hero !== 'eleven') { log('心灵感应是十一的超能力 — 按 Tab 切换到十一', 'warn'); return false; }
  if (story.busy || cine || player.down) return false;
  if (TK.held || TK.obj) exitTK();
  closeActionMenu();
  if (!voidFx) voidFx = createVoid(renderer);
  state.voidBusy = true;
  voidFade(true);
  sfx.voidIn();
  setTimeout(() => {
    state.voidSave = { pos: state.pos.clone(), yaw: state.yaw, pitch: state.pitch, showMap: state.showMap };
    state.void = true;
    state.pos.set(0, 0, 0);
    state.vel.set(0, 0, 0);
    state.camPivot = null;
    voidFx.scene.add(actor.root);
    actor.root.position.copy(state.pos);
    mm.style.display = 'none';
    document.body.classList.add('in-void');
    if (!voidHudEl) {
      voidHudEl = document.createElement('div');
      voidHudEl.style.cssText = 'position:fixed;left:50%;top:9%;transform:translateX(-50%);z-index:27;pointer-events:none;'
        + 'font:600 14px/1.7 system-ui,sans-serif;letter-spacing:8px;color:#c9d2e0;text-align:center;opacity:0;transition:opacity 1.2s';
      document.body.appendChild(voidHudEl);
    }
    voidHudEl.innerHTML = '虚 空<br><span style="font-weight:400;font-size:11px;letter-spacing:2px;color:#8590a3">心灵感应 · 连按两下 V 返回</span>';
    voidHudEl.style.opacity = '1';
    voidFx.ripple(0, 0, 2.2);
    voidFx.ripple(0, 0, 1.2);
    voidFade(false, 900);
    state.voidBusy = false;
    log('十一进入了虚空（心灵感应）— 连按两下 V 返回', 'warn');
  }, 400);
  return true;
}
function leaveVoid(instant = false) {
  if (!state.void || (state.voidBusy && !instant)) return false;
  const back = () => {
    const s = state.voidSave || { pos: state.pos.clone(), yaw: state.yaw, pitch: state.pitch, showMap: true };
    state.void = false;
    if (actor) scene.add(actor.root);
    state.pos.copy(s.pos);
    state.vel.set(0, 0, 0);
    state.yaw = s.yaw; state.pitch = s.pitch;
    state.camPivot = null;
    if (physReady) physics.setPlayerPosition(state.pos.x, state.pos.y, state.pos.z);
    if (actor) actor.root.position.copy(state.pos);
    state.showMap = s.showMap;
    mm.style.display = state.showMap ? '' : 'none';
    document.body.classList.remove('in-void');
    if (voidHudEl) voidHudEl.style.opacity = '0';
    state.voidBusy = false;
  };
  if (instant) { back(); voidFade(false, 200); return true; }
  state.voidBusy = true;
  voidFade(true);
  sfx.voidOut();
  setTimeout(() => { back(); voidFade(false, 700); log('回到了现实'); }, 400);
  return true;
}
// 每一步在脚下荡开一圈涟漪：脚落地（脚踝高度最低、且刚刚换了支撑脚）时触发
function updateVoid(dt) {
  if (!voidFx || !actor) return;
  voidFx.update(dt, camera, state.pos);
  const sp = Math.hypot(state.vel.x, state.vel.z);
  const fl = actor.bones.footL, fr = actor.bones.footR;
  if (fl && fr) {
    const yl = fl.getWorldPosition(_tk1).y, yr = fr.getWorldPosition(_tk2).y;
    const lower = yl < yr ? 'L' : 'R';
    state.voidT = (state.voidT || 0) + dt;
    if (sp > 0.3 && lower !== state.voidFoot && state.voidT > 0.2) {
      const p = lower === 'L' ? _tk1 : _tk2;
      voidFx.ripple(p.x, p.z, Math.min(1.6, 0.55 + sp * 0.18));
      state.voidFoot = lower; state.voidT = 0;
    } else if (sp <= 0.3 && state.voidT > 2.6) {
      // 站着不动：偶尔一滴水落下来的那种小涟漪
      voidFx.ripple(state.pos.x + (Math.random() - 0.5) * 0.3, state.pos.z + (Math.random() - 0.5) * 0.3, 0.35);
      state.voidT = 0;
    }
  }
  if (state.onGround && state.voidAir) voidFx.ripple(state.pos.x, state.pos.z, 2);   // 跳起来落水
  state.voidAir = !state.onGround;
}

// 前方最近的人：视线左右约 ±37° 以内、22 m 以内，距离为主、偏离视线越多越不优先
function tkPick() {
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
  let best = null, bestScore = Infinity;
  for (const n of npcs) {
    if (n.gone || n.rising || (n.dead && !n.rag) || n === TK.held) continue;
    const p = n.rag ? n.rag.center(_tk1) : _tk1.copy(n.root.position);
    const dx = p.x - state.pos.x, dz = p.z - state.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > TK_RANGE || d < 0.3) continue;
    const dot = (dx * fx + dz * fz) / d;
    if (dot < TK_CONE) continue;
    const score = d * (1 + (1 - dot) * 4);
    if (score < bestScore) { bestScore = score; best = n; }
  }
  TK.pickScore = bestScore;
  return best;
}
// 念力目标：人和物件放在一起比（同样的距离 / 偏角打分，人稍微优先）
const TK_OBJ_RANGE = 18;
function tkTarget() {
  const n = tkPick(), ns = TK.pickScore;
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
  const ob = loose ? loose.pick(state.pos.x, state.pos.z, fx, fz, TK_OBJ_RANGE, TK_CONE) : null;
  if (ob && (!n || ob.score * 1.15 < ns)) return { o: ob.o };
  return n ? { npc: n } : null;
}
function paintEmissive(n, r, g, b) {
  n && n.mesh.traverse?.(o => { if (o.material && o.material.emissive) o.material.emissive.setRGB(r, g, b); });
}
function setTkGlow(n) {
  if (TK.cand === n) return;
  if (TK.cand) paintEmissive(TK.cand, 0, 0, 0);
  TK.cand = n;
}
// 屏幕上的目标框：十一看着的那个人 / 物件四角亮一圈绿色括号
let tkMarkEl = null;
function setTkMark(p, r = 0.6, label = '') {
  if (!tkMarkEl) {
    tkMarkEl = document.createElement('div');
    const G = 'linear-gradient(rgba(160,255,190,.9),rgba(160,255,190,.9))';
    tkMarkEl.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:26;opacity:0;transition:opacity .2s;'
      + `background:${G} 0 0/22% 2px,${G} 0 0/2px 22%,${G} 100% 0/22% 2px,${G} 100% 0/2px 22%,`
      + `${G} 0 100%/22% 2px,${G} 0 100%/2px 22%,${G} 100% 100%/22% 2px,${G} 100% 100%/2px 22%;`
      + 'background-repeat:no-repeat;filter:drop-shadow(0 0 4px rgba(60,255,140,.8))';
    document.body.appendChild(tkMarkEl);
  }
  if (!p) { tkMarkEl.style.opacity = '0'; return; }
  const v = _tk3.copy(p).project(camera);
  if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { tkMarkEl.style.opacity = '0'; return; }
  const d = camera.position.distanceTo(p);
  const px = Math.max(18, Math.min(160, (r / Math.max(0.5, d)) * innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * 2));
  const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
  tkMarkEl.style.width = px + 'px'; tkMarkEl.style.height = px + 'px';
  tkMarkEl.style.transform = `translate(${x - px / 2}px, ${y - px / 2}px)`;
  tkMarkEl.style.opacity = '1';
}

// 返回 true = 这一下被念力用掉了（不再出拳）
function tkClick() {
  if (!actor || player.down || story.busy || cine) return false;
  if (TK.held || TK.obj) { if (TK.cool <= 0) { TK.cool = 0.25; throwHeld(); } return true; }
  if (TK.cool > 0) return false;
  const t = tkTarget();
  if (!t) return false;
  TK.cool = 0.25;
  if (t.npc) liftNPC(t.npc); else liftObj(t.o);
  return true;
}

function liftObj(o) {
  if (!loose.lift(o)) { log('物理还没准备好，稍等一下', 'warn'); return; }
  TK.obj = o; TK.holdT = 0;
  const d = Math.hypot(o.pos.x - state.pos.x, o.pos.z - state.pos.z);
  TK.holdDist = THREE.MathUtils.clamp(d * 0.6, 2.4 + o.radius * 0.6, 4.0 + o.radius * 0.6);
  setTkGlow(null); setTkMark(null);
  tkVisual(true);
  if (actor.motion) { actor.motion.cancel(); actor.motion.setOverlay('tk_hold'); }
  shake = Math.max(shake, 0.16);
  pulseReticle(1.5);
  const c = o.pos;
  sparkPS.emit({ x: c.x, y: c.y, z: c.z, spread: 1.6 + o.radius, count: 34, color: 0x8dffb4, colorJitter: 0.25,
    size: 0.06, sizeJitter: 0.8, life: 0.7, lifeJitter: 0.5, drag: 2.5, gravity: -1.2 });
  dustPS.emit({ x: c.x, y: surfaceY(c.x, c.z) + 0.05, z: c.z, spread: 1.6 + o.radius, count: 18, color: 0x8b8270,
    colorJitter: 0.15, size: 0.14, sizeJitter: 0.6, life: 0.8, lifeJitter: 0.5, drag: 2.8, gravity: -0.3 });
  tkHud(`${o.name} · 左键 抛出 · 抬高视角扔得更远`);
  log(`念力：举起了${o.name} — 再按左键抛出`, 'warn');
}

function makeRagdollFor(n, tone) {
  if (n.gun) dropGun(n);
  n.root.updateMatrixWorld(true);
  const rag = createRagdoll(n.root, n.bones, { tone });
  if (!rag) return null;
  // 皮肤的包围球按站立位置算，人被扔远了会被视锥剔掉
  n.mesh.traverse?.(o => { if (o.isMesh) o.frustumCulled = false; });
  n.rag = rag;
  n.rising = null; n.stagger = 0; n.vel.set(0, 0, 0);
  n.ragT = 0; n.restT = 0; n.impactPeak = 0;
  return rag;
}

function liftNPC(n) {
  if (!n.rag && !makeRagdollFor(n, 0.5)) { log('这个人没法用念力举起（骨架不全）', 'err'); return; }
  n.ragState = 'held'; n.ragT = 0;
  TK.held = n; TK.holdT = 0;
  const c = n.rag.center(_tk1);
  TK.holdDist = THREE.MathUtils.clamp(Math.hypot(c.x - state.pos.x, c.z - state.pos.z) * 0.6, 2.8, 4.2);
  setTkGlow(n); setTkMark(null);
  tkVisual(true);
  if (actor.motion) { actor.motion.cancel(); actor.motion.setOverlay('tk_hold'); }
  shake = Math.max(shake, 0.2);
  pulseReticle(1.6);
  sparkPS.emit({ x: c.x, y: c.y, z: c.z, spread: 2.2, count: 40, color: 0x8dffb4, colorJitter: 0.25,
    size: 0.06, sizeJitter: 0.8, life: 0.7, lifeJitter: 0.5, drag: 2.5, gravity: -1.2 });
  const gx = n.root.position.x, gz = n.root.position.z;
  dustPS.emit({ x: gx, y: surfaceY(gx, gz) + 0.05, z: gz, spread: 2.4, count: 24, color: 0x8b8270,
    colorJitter: 0.15, size: 0.16, sizeJitter: 0.6, life: 0.8, lifeJitter: 0.5, drag: 2.8, gravity: -0.3 });
  tkHud('再按左键 抛出 · 抬高视角扔得更远');
  log(n.dead ? '念力：举起了尸体' : '念力：把人举到了半空 — 再按左键抛出', 'warn');
}

// 托举点：南希前方 holdDist，0.9 秒慢慢升到离地约 1 m，跟着视角上下
function tkHoldTarget(out) {
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
  let d = TK.holdDist;
  for (let k = 0; k < 6 && collides(state.pos.x + fx * d, state.pos.z + fz * d); k++) d *= 0.8;
  const x = state.pos.x + fx * d, z = state.pos.z + fz * d;
  const lift = Math.min(1, TK.holdT / 0.9), e = lift * lift * (3 - 2 * lift);
  const aim = THREE.MathUtils.clamp(Math.sin(state.pitch + 0.08) * d, -0.5, 1.8);
  const y = state.pos.y + 0.95 + e * (1.05 + aim) + Math.sin(TK.holdT * 1.7) * 0.06;
  return out.set(x, Math.max(y, surfaceY(x, z) + 0.95), z);
}

// 被举着的活人：蹬腿、乱抓（马达目标按角色轴：髋 / 肩 [前后, 扭转, 左右]，膝 / 肘一个角）
function struggleTargets(t) {
  const s1 = Math.sin(t * 7.3), s2 = Math.sin(t * 7.3 + 2.1), s3 = Math.sin(t * 4.1), s4 = Math.sin(t * 4.1 + 1.4);
  return {
    thighL: [-0.5 + 0.55 * s1, 0, 0.14], thighR: [-0.5 + 0.55 * s2, 0, -0.14],
    shinL: [0.75 + 0.55 * s2], shinR: [0.75 + 0.55 * s1],
    armL: [-0.95 + 0.7 * s3, 0, 0.55 + 0.3 * s4], armR: [-0.95 + 0.7 * s4, 0, -0.55 - 0.3 * s3],
    foreL: [-1.15 + 0.45 * s4], foreR: [-1.15 + 0.45 * s3],
    head: [-0.25 + 0.25 * s3, 0.45 * s4, 0],
  };
}

function releaseHeld(vel, spin) {
  const n = TK.held;
  if (!n) return;
  TK.held = null;
  n.ragState = 'flying'; n.ragT = 0; n.restT = 0; n.impactPeak = 0;
  n.relPos = n.rag.center(new THREE.Vector3());
  n.rag.setTone(n.dead ? 0 : 0.1);
  if (vel) n.rag.setVelocity(vel, spin);
  setTkGlow(null);
  if (actor && actor.motion) actor.motion.setOverlay(null);
  if (!vel) tkVisual(false);          // 放下（被打断）：立刻关；抛出：throwHeld 闪一下再关
}

// 抛出后的画面：一闪，0.4 秒后绿色退掉
function tkAfterThrow() {
  canvas.style.filter = TK_FILTER + ' brightness(1.45) saturate(1.3)';
  clearTimeout(TK.visT);
  setTimeout(() => { if (TK.on) canvas.style.filter = TK_FILTER; }, 110);
  TK.visT = setTimeout(() => { if (!TK.held && !TK.obj) tkVisual(false); }, 420);
}

// 抛出速度：视线前方 8° 以内有人 → 算一条抛物线正好砸中他的胸口（带一点提前量）；
// 没有 → 顺着视线 + 往上抛一点
function tkAimVelocity(from, speed, up, skip) {
  const dir = camera.getWorldDirection(_tk1);
  const h = Math.hypot(dir.x, dir.z) || 1;
  const hx = dir.x / h, hz = dir.z / h;
  let best = null, bestA = 0.14;
  for (const m of npcs) {
    if (m === skip || m.gone || m.dead || m.rag || m.rising) continue;
    const dx = m.root.position.x - from.x, dz = m.root.position.z - from.z;
    const d = Math.hypot(dx, dz);
    if (d < 1.5 || d > 30) continue;
    const a = Math.acos(THREE.MathUtils.clamp((dx * hx + dz * hz) / d, -1, 1));
    if (a < bestA) { bestA = a; best = m; }
  }
  if (!best) return { v: new THREE.Vector3().copy(dir).multiplyScalar(speed).add(new THREE.Vector3(0, up, 0)), target: null };
  const tp = best.root.position.clone();
  tp.y += 1.15;
  const dx0 = tp.x - from.x, dz0 = tp.z - from.z;
  let t = Math.hypot(dx0, dz0) / speed;
  if (best.vel) { tp.x += best.vel.x * t; tp.z += best.vel.z * t; }
  const dx = tp.x - from.x, dz = tp.z - from.z, dh = Math.hypot(dx, dz) || 1;
  t = dh / speed;
  const vy = THREE.MathUtils.clamp((tp.y - from.y + 0.5 * 9.81 * t * t) / t, -speed, speed);
  return { v: new THREE.Vector3(dx / dh * speed, vy, dz / dh * speed), target: best };
}

function throwObj() {
  const o = TK.obj;
  if (!o) return;
  TK.obj = null;
  const dir = camera.getWorldDirection(_tk1).clone();
  let mass = 80;
  try { mass = o.body.mass(); } catch (e) {}
  o.mass = mass;
  const k = THREE.MathUtils.clamp(1.2 - mass / 300, 0.72, 1.1);    // 越重扔得越慢
  const aim = tkAimVelocity(o.pos, TK_THROW * k, 3.6, null);
  const v = aim.v;
  if (aim.target) log(`念力：瞄准了路人`, 'warn');
  const spin = { x: (Math.random() - 0.5) * 9, y: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 9 };
  loose.release(o, { x: v.x, y: v.y, z: v.z }, spin);
  setTkMark(null);
  if (actor.motion) { actor.motion.setOverlay(null); actor.motion.play('push'); }
  shake = Math.max(shake, 0.36);
  pulseReticle(1.9);
  tkAfterThrow();
  const c = o.pos;
  sparkPS.emit({ x: c.x, y: c.y, z: c.z, dir, spread: 3, count: 50, color: 0x9dffbf, colorJitter: 0.25,
    size: 0.07, sizeJitter: 0.8, life: 0.55, lifeJitter: 0.5, drag: 2.2, gravity: -0.6 });
  const gy = surfaceY(state.pos.x, state.pos.z);
  dustPS.emit({ x: state.pos.x + dir.x, y: gy + 0.05, z: state.pos.z + dir.z, spread: 3, count: 22, color: 0x8b8270,
    colorJitter: 0.15, size: 0.18, sizeJitter: 0.6, life: 0.7, lifeJitter: 0.5, drag: 3, gravity: -0.25 });
  log(`念力：把${o.name}扔了出去！`, 'warn');
}

// 物件飞行中：撞地 / 撞墙 / 撞树的特效；扫到站着的人就把人砸飞
const looseHooks = {
  impact(o, dv, vPrev) {
    const p = o.pos, gy = surfaceY(p.x, p.z);
    const nearGround = p.y - gy < o.half.y + 0.35;
    const camD = camera.position.distanceTo(p);
    dustPS.emit({ x: p.x, y: nearGround ? gy + 0.06 : p.y, z: p.z, spread: 0.8 + dv * 0.12, count: Math.min(30, 4 + dv * 1.6) | 0,
      color: 0x8f8474, colorJitter: 0.2, size: 0.14, sizeJitter: 0.7, life: 0.8, lifeJitter: 0.5, drag: 2.6, gravity: -0.35 });
    if (o.K.mat === 'metal' && dv > 6) sparkPS.emit({ x: p.x, y: p.y, z: p.z, spread: 2.5, count: Math.min(24, dv * 1.5) | 0, color: 0xffc070,
      colorJitter: 0.2, size: 0.03, sizeJitter: 0.5, life: 0.35, lifeJitter: 0.4, drag: 1.2, gravity: 9 });
    if (o.K.mat === 'wood' && dv > 9) spawnDebris(scene, p, UPV, 'wood', Math.min(10, dv * 0.5) | 0, { speed: dv * 0.25 });
    if (dv > 8 && !nearGround) {
      let tree = null;
      for (const t of treeSpots) if (Math.hypot(t.x - p.x, t.z - p.z) < (t.radius || 0.3) + o.radius + 0.2) { tree = t; break; }
      if (tree) { woodland.shake?.(tree.x, tree.z, vPrev.x, vPrev.z, Math.min(0.14, dv * 0.007)); leafFall(tree, Math.min(40, dv * 2) | 0);
        spawnDebris(scene, p, vPrev.clone().normalize().negate(), 'bark', Math.min(10, dv * 0.5) | 0, { speed: dv * 0.2 }); }
      else if (physReady && vPrev.lengthSq() > 1) {
        const d = vPrev.clone().normalize();
        const hit = physics.castStatic(p.x, p.y, p.z, d.x, d.y, d.z, o.radius + 0.8);
        if (hit && hit.ny < 0.6) {
          const P = new THREE.Vector3(hit.x, hit.y, hit.z), N = new THREE.Vector3(hit.nx, hit.ny, hit.nz);
          spawnDebris(scene, P, N, 'concrete', Math.min(16, dv * 0.9) | 0, { speed: dv * 0.25 });
          if (dv > 12) wallCrack(P, N, Math.min(0.6, 0.15 + dv * 0.02));
        }
      }
    }
    sfx.impact(camD, o.K.mat === 'metal');
    shake = Math.max(shake, Math.min(0.35, dv * 0.022) * THREE.MathUtils.clamp(1 - camD / 30, 0, 1));
  },
  sweep(o, sp) {
    const mass = o.mass || 80;
    for (const m of npcs) {
      if (m.rag || m.dead || m.gone || m.rising || o.hitList.has(m)) continue;
      // 这一帧物件扫过的线段（快的时候一帧能走 0.6 m 以上）离这个人最近的点
      const a = o.prevPos || o.pos, b = o.pos;
      const sx = b.x - a.x, sz = b.z - a.z, L2 = sx * sx + sz * sz;
      const u = L2 > 1e-6 ? THREE.MathUtils.clamp(((m.root.position.x - a.x) * sx + (m.root.position.z - a.z) * sz) / L2, 0, 1) : 1;
      const qx = a.x + sx * u, qy = a.y + (b.y - a.y) * u, qz = a.z + sz * u;
      const dx = m.root.position.x - qx, dz = m.root.position.z - qz;
      if (Math.hypot(dx, dz) > o.radius * 0.8 + 0.45) continue;
      const h = qy - m.root.position.y;
      if (h < -0.4 || h > 2.0) continue;
      o.hitList.add(m);
      if (!makeRagdollFor(m, 0.15)) continue;
      const share = THREE.MathUtils.clamp(mass / 120, 0.3, 0.9);
      m.hp -= Math.round(sp * mass / 45);
      m.ragState = 'flying'; m.hostile = true;
      m.relPos = m.rag.center(new THREE.Vector3());
      m.impactPeak = sp * (0.5 + share);
      const v = o.vel, hv = Math.hypot(v.x, v.z) || 1;
      m.rag.setVelocity({ x: v.x * share, y: Math.max(1.8, v.y * 0.4 + 1), z: v.z * share },
        { x: (v.z / hv) * 4, y: (Math.random() - 0.5) * 2, z: (-v.x / hv) * 4 });
      o.body.setLinvel({ x: v.x * (1 - share * 0.6), y: v.y, z: v.z * (1 - share * 0.6) }, true);
      if (sp > 8) bloodPS.emit({ x: o.pos.x, y: o.pos.y, z: o.pos.z, dir: _tk3.copy(v).normalize(), spread: 3, count: 26,
        color: 0x7d0c10, colorJitter: 0.35, size: 0.07, sizeJitter: 0.9, life: 0.7, lifeJitter: 0.5, drag: 1.6, gravity: 12 });
      sfx.impact(camera.position.distanceTo(o.pos), false);
      shake = Math.max(shake, 0.32);
      hitStop = Math.max(hitStop, 0.03);
      log(`${o.name}砸中了路人！`, 'warn');
    }
  },
};

function throwHeld() {
  if (TK.obj) { throwObj(); return; }
  const n = TK.held;
  if (!n) return;
  const aim = tkAimVelocity(n.rag.center(new THREE.Vector3()), TK_THROW, 4.2, n);
  const dir = camera.getWorldDirection(_tk1).clone();
  const v = aim.v;
  // 往前翻滚：ω = up × 前进方向
  const h = Math.hypot(dir.x, dir.z) || 1;
  const spin = _tk3.set(dir.z / h, (Math.random() - 0.5) * 2.4, -dir.x / h);
  const sm = 2.5 + Math.random() * 2.5;
  spin.x *= sm; spin.z *= sm;
  releaseHeld(v.clone(), spin.clone());
  if (actor.motion) actor.motion.play('push');
  shake = Math.max(shake, 0.42);
  pulseReticle(1.9);
  tkAfterThrow();
  const c = n.relPos;
  sparkPS.emit({ x: c.x, y: c.y, z: c.z, dir, spread: 3, count: 60, color: 0x9dffbf, colorJitter: 0.25,
    size: 0.07, sizeJitter: 0.8, life: 0.55, lifeJitter: 0.5, drag: 2.2, gravity: -0.6 });
  // 脚下一圈冲击波扬尘
  const gy = surfaceY(state.pos.x, state.pos.z);
  dustPS.emit({ x: state.pos.x + dir.x, y: gy + 0.05, z: state.pos.z + dir.z, spread: 3.2, count: 26, color: 0x8b8270,
    colorJitter: 0.15, size: 0.18, sizeJitter: 0.6, life: 0.7, lifeJitter: 0.5, drag: 3, gravity: -0.25 });
  log('念力：抛出！', 'warn');
}

// 物理步进之前：托举力、肌肉马达
function updateTK(dt) {
  TK.t += dt;
  if (TK.cool > 0) TK.cool -= dt;
  if ((TK.held || TK.obj) && (story.busy || cine || !actor || story.hero !== 'eleven')) exitTK();
  if (TK.obj) {
    TK.holdT += dt;
    loose.hold(TK.obj, tkHoldTarget(_tk2), dt);
    if (Math.random() < 0.6) {
      const c = TK.obj.pos, r = TK.obj.radius + 0.2;
      sparkPS.emit({ x: c.x + (Math.random() - 0.5) * r * 2, y: c.y + (Math.random() - 0.5) * r, z: c.z + (Math.random() - 0.5) * r * 2,
        spread: 0.5, count: 2, color: 0x86ffae, colorJitter: 0.25, size: 0.05, sizeJitter: 0.6,
        life: 0.6, lifeJitter: 0.4, drag: 1.5, gravity: -0.9 });
    }
  }
  const held = TK.held;
  if (held && held.rag) {
    TK.holdT += dt;
    held.rag.hold(tkHoldTarget(_tk2), UPV, dt, 1);
    if (!held.dead) held.rag.setTone(0.55, struggleTargets(held.ragT || 0));
    if (Math.random() < 0.7) {
      const c = held.rag.center(_tk3);
      sparkPS.emit({ x: c.x + (Math.random() - 0.5) * 0.7, y: c.y + (Math.random() - 0.5) * 1.1, z: c.z + (Math.random() - 0.5) * 0.7,
        spread: 0.5, count: 2, color: 0x86ffae, colorJitter: 0.25, size: 0.05, sizeJitter: 0.6,
        life: 0.6, lifeJitter: 0.4, drag: 1.5, gravity: -0.9 });
    }
  }
  // 十一空手时：一直标出“左键会举起谁 / 什么”
  const canTK = actor && story.hero === 'eleven' && !TK.held && !TK.obj && !state.void && !story.busy && !cine && !player.down;
  if (canTK) {
    const t = tkTarget();
    setTkGlow(t && t.npc || null);
    if (t && t.o) setTkMark(_tk1.copy(t.o.pos), t.o.radius + 0.25);
    else if (t && t.npc) setTkMark(t.npc.rag ? t.npc.rag.center(_tk1) : _tk1.copy(t.npc.root.position).setY(t.npc.root.position.y + 0.95), 0.75);
    else setTkMark(null);
  } else if (!TK.held && !TK.obj) { setTkGlow(null); setTkMark(null); }
  {
    // 只给“正在被举着”的人一点绿光；候选目标只用屏幕上的四角框标出来
    // （扫描模型的材质带 emissiveMap，候选时也发光会让路人整个变绿）
    if (TK.cand && !TK.held) paintEmissive(TK.cand, 0, 0, 0);
    const n = TK.held;
    if (n) {
      const k = 0.05 + 0.02 * Math.sin(TK.t * 9);
      paintEmissive(n, 0.01 * k, k, 0.3 * k);
    }
  }
}

// 物理步进之后：刚体 → 骨骼；撞击特效 / 伤害；落定、爬起、死亡淡出
function syncRagdolls(dt) {
  // 过场 / 自由镜头时玩家不走，物理没推进：有布娃娃或碎块就自己补一步
  if (!physics.consumeStepped() && physReady && (debrisCount() || player.rag || npcs.some(n => n.rag) || (loose && loose.moving()))) physics.stepWorld(dt);
  updateDebris(scene, dt);
  if (loose) loose.update(dt, looseHooks);
  if (player.rag) {
    player.rag.sync();
    const imp = player.rag.impacts();
    if (imp && imp.dv > 4) {
      const p = imp.pos, gy = surfaceY(p.x, p.z);
      dustPS.emit({ x: p.x, y: gy + 0.05, z: p.z, spread: 1 + imp.dv * 0.12, count: Math.min(24, imp.dv * 2) | 0, color: 0x8f8474,
        colorJitter: 0.2, size: 0.14, sizeJitter: 0.7, life: 0.8, lifeJitter: 0.5, drag: 2.6, gravity: -0.35 });
      shake = Math.max(shake, Math.min(0.3, imp.dv * 0.03));
    }
  }
  for (const n of npcs) {
    if (!n.rag) continue;
    n.ragT = (n.ragT || 0) + dt;
    n.rag.sync();
    const imp = n.rag.impacts();
    const st = n.ragState;
    if (st !== 'held' && imp && imp.dv > 4.5) ragImpact(n, imp);
    if (st === 'flying') {
      if (imp) n.impactPeak = Math.max(n.impactPeak || 0, imp.dv);
      const v = n.rag.linvel(_tk2);
      if (v.length() > 5.5) knockOthers(n, n.rag.center(_tk1), v);
      n.restT = n.rag.resting(0.35) ? (n.restT || 0) + dt : 0;
      if (n.restT > 0.45 || n.ragT > 9) settleThrown(n);
    } else if (st === 'down') {
      n.downT += dt;
      if (n.downT > 2.2 && n.rag.resting(0.6)) beginGetUp(n);
    } else if (st === 'dead') {
      n.deadT += dt;
      if (n.deadT > 9) {
        const f = Math.min(1, (n.deadT - 9) / 1.5);
        n.mesh.traverse?.(o => { if (o.material) { o.material.transparent = true; o.material.opacity = 1 - f; } });
        if (f >= 1) { n.rag.destroy(); n.rag = null; n.ragState = null; n.gone = true; n.root.visible = false; }
      }
    }
  }
  for (let i = bloodPools.length - 1; i >= 0; i--) {
    const b = bloodPools[i];
    b.t += dt;
    b.m.scale.setScalar(Math.max(0.05, b.size * (1 - Math.exp(-b.t * 0.7))));
  }
}

function ragImpact(n, imp) {
  const k = imp.dv;
  const flying = n.ragState === 'flying';
  const p = imp.pos;
  const gy = surfaceY(p.x, p.z);
  const nearGround = p.y - gy < 0.5;
  // 撞到树：树晃、掉叶子、崩树皮；撞到墙：崩墙渣、留裂纹
  if (k > 7 && !nearGround) {
    let tree = null;
    for (const t of treeSpots) if (Math.hypot(t.x - p.x, t.z - p.z) < (t.radius || 0.3) + 0.55) { tree = t; break; }
    const hit = !tree && physReady && imp.dir.lengthSq() > 1
      ? physics.castStatic(p.x, p.y, p.z, ...imp.dir.clone().normalize().toArray(), 0.8) : null;
    const N = hit ? new THREE.Vector3(hit.nx, hit.ny, hit.nz) : imp.dir.clone().normalize().negate();
    if (tree) {
      woodland.shake?.(tree.x, tree.z, imp.dir.x, imp.dir.z, Math.min(0.16, k * 0.008));
      leafFall(tree, Math.min(60, k * 3) | 0);
      spawnDebris(scene, p, N, 'bark', Math.min(14, k * 0.7) | 0, { speed: k * 0.25 });
    } else if (hit) {
      const P = new THREE.Vector3(hit.x, hit.y, hit.z);
      spawnDebris(scene, P, N, 'concrete', Math.min(22, k * 1.1) | 0, { speed: k * 0.3 });
      if (k > 11) wallCrack(P, N, Math.min(0.75, 0.2 + k * 0.025));
    }
  }
  dustPS.emit({ x: p.x, y: nearGround ? gy + 0.06 : p.y, z: p.z, spread: 1 + k * 0.16, count: Math.min(42, 5 + k * 2.2) | 0,
    color: 0x8f8474, colorJitter: 0.2, size: 0.15, sizeJitter: 0.7, life: 0.9, lifeJitter: 0.5, drag: 2.6, gravity: -0.35 });
  if (k > 9 && !n.dead) {
    const dir = _tk3.set(imp.dir.x, Math.abs(imp.dir.y) * 0.3 + 1, imp.dir.z).normalize();
    bloodPS.emit({ x: p.x, y: p.y + 0.08, z: p.z, dir, spread: 3.6, count: Math.min(70, (k - 7) * 6) | 0,
      color: 0x7d0c10, colorJitter: 0.35, size: 0.075, sizeJitter: 0.9, life: 0.8, lifeJitter: 0.6, drag: 1.5, gravity: 12 });
  }
  const dist = camera.position.distanceTo(p);
  shake = Math.max(shake, Math.min(0.55, k * 0.035) * THREE.MathUtils.clamp(1 - dist / 30, 0, 1));
  if (k > 13 && flying) hitStop = Math.max(hitStop, 0.035);
}

function settleThrown(n) {
  const c = n.rag.center(_tk1);
  const rel = n.relPos || c;
  const dist = Math.hypot(c.x - rel.x, c.z - rel.z);
  // 伤害 = 飞出去的距离（主要）+ 最狠那一下撞击（砸地 / 撞墙）
  const dmg = Math.round(dist * 3.2 + Math.max(0, (n.impactPeak || 0) - 9) * 2.6);
  const wasDead = n.dead;
  if (!wasDead) n.hp -= dmg;
  n.lastThrow = { dist: +dist.toFixed(2), dmg, peak: +(n.impactPeak || 0).toFixed(1), dead: wasDead || n.hp <= 0 };
  n.impactPeak = 0;
  if (wasDead || n.hp <= 0) {
    if (!wasDead) log(`飞出 ${dist.toFixed(1)} m · 伤害 ${dmg} · 摔死了`, 'warn');
    n.hp = 0; n.dead = true; n.hostile = false;
    n.ragState = 'dead'; n.deadT = 0;
    n.rag.setTone(0);
    if (!wasDead) bloodPool(c, 1.1 + Math.random() * 0.5);
  } else {
    log(`飞出 ${dist.toFixed(1)} m · 伤害 ${dmg} · 剩余体力 ${Math.max(0, Math.round(n.hp))}`, 'warn');
    n.ragState = 'down'; n.downT = 0; n.hostile = true;
    n.rag.setTone(0.06);
    if (dmg > 30) bloodPool(c, 0.5 + Math.random() * 0.3);
  }
}

// 飞出去的人撞到站着的路人：把他也撞飞（动量分一部分过去）
function knockOthers(n, c, v) {
  for (const m of npcs) {
    if (m === n || m.rag || m.dead || m.gone || m.rising) continue;
    const dx = m.root.position.x - c.x, dz = m.root.position.z - c.z;
    if (Math.hypot(dx, dz) > 0.7) continue;
    const h = c.y - m.root.position.y;
    if (h < 0 || h > 1.9) continue;
    if (!makeRagdollFor(m, 0.15)) continue;
    m.ragState = 'flying'; m.hostile = true;
    m.relPos = m.rag.center(new THREE.Vector3());
    m.impactPeak = v.length() * 0.8;
    const hv = Math.hypot(v.x, v.z) || 1;
    m.rag.setVelocity({ x: v.x * 0.55, y: Math.max(1.6, v.y * 0.4), z: v.z * 0.55 },
      { x: (v.z / hv) * 3, y: (Math.random() - 0.5) * 2, z: (-v.x / hv) * 3 });
    n.rag.scaleVelocity(0.6);
    bloodPS.emit({ x: c.x, y: c.y, z: c.z, dir: _tk3.copy(v).normalize(), spread: 3, count: 30,
      color: 0x7d0c10, colorJitter: 0.35, size: 0.07, sizeJitter: 0.9, life: 0.7, lifeJitter: 0.5, drag: 1.6, gravity: 12 });
    shake = Math.max(shake, 0.3);
    log('撞倒了另一个路人！', 'warn');
  }
}

// 摔倒后爬起来：布娃娃最后的姿态作为起点，1.25 秒内过渡回动捕待机
function beginGetUp(n) {
  const rag = n.rag;
  const order = ['pelvis', 'abdomen', 'chest', 'head', 'armL', 'foreL', 'armR', 'foreR', 'thighL', 'shinL', 'thighR', 'shinR'];
  const list = order.map(k => rag.parts[k].bone);
  rag.sync();
  const worlds = list.map(b => b.matrixWorld.clone());
  const pel = rag.pos('pelvis', new THREE.Vector3()), head = rag.pos('head', new THREE.Vector3());
  const yaw = Math.atan2(head.x - pel.x, head.z - pel.z);   // 朝头那边爬起来
  rag.destroy();
  n.rag = null; n.ragState = null;
  n.root.position.set(pel.x, surfaceY(pel.x, pel.z), pel.z);
  n.root.rotation.set(0, yaw, 0);
  n.root.updateMatrixWorld(true);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const q0 = [];
  let p0 = null;
  list.forEach((b, i) => {
    m.copy(b.parent.matrixWorld).invert().multiply(worlds[i]);
    const q = new THREE.Quaternion();
    m.decompose(p, q, s);
    b.quaternion.copy(q);
    if (i === 0) { b.position.copy(p); p0 = p.clone(); }
    b.updateMatrixWorld(true);
    q0.push(q);
  });
  n.rising = { t: 0, dur: 1.25, list, q0, p0 };
  n.vel.set(0, 0, 0); n.stagger = 0;
}
function applyRising(n, dt) {
  const r = n.rising;
  r.t += dt;
  const x = Math.min(1, r.t / r.dur), e = x * x * (3 - 2 * x);
  r.list.forEach((b, i) => b.quaternion.slerpQuaternions(r.q0[i], _rq.copy(b.quaternion), e));
  r.list[0].position.lerpVectors(r.p0, _rp.copy(r.list[0].position), e);
  if (x >= 1) n.rising = null;
}

// =========================================================================
//  GUNFIGHT — 测试：一个朝南希开枪的枪手（G 生成 / 移除）
//
//   枪手：保持 6–22 m 距离，举枪（aim_pistol 动捕，上半身叠在走路上）、
//   瞄准 0.55 秒后点射 2–4 发，12 发一个弹匣，打空换弹 2.2 秒。精度随南希的
//   移动速度、距离变化：站着不动很容易被打中，跑起来就难多了。
//   每一枪：枪口火光 + 点光源照亮周围、枪口烟、抛壳（黄铜刚体，落地叮当响）、
//   曳光、套筒后坐；枪声按声速延迟（远处先看到火光后听到）。
//   子弹是逐段射线：先测南希身上 11 段胶囊（头 / 躯干 / 上臂 / 前臂 / 大腿 /
//   小腿），再测路人、树干网格、墙和地面，取最近的。
//   打中南希：按部位扣血（头 55 / 躯干 22 / 腿 13 / 手臂 11），入口血雾、出口
//   喷血，身后的墙 / 地上溅血；身体按中弹部位和方向抽一下，腿中弹会瘸；屏幕
//   红闪 + 指向枪手的受击方向提示；血少时屏幕边缘发红。血打空 → 南希变成
//   布娃娃倒地，枪手停火，按 H 复活。
//   打中墙 / 地 / 树：火星、墙渣 / 土块 / 树皮、弹孔贴花、偶尔跳弹声。
//   子弹从镜头边上飞过会有“啪”的破空声。
// =========================================================================
const gunLog = [];
const _g1 = new THREE.Vector3(), _g2 = new THREE.Vector3(), _g3 = new THREE.Vector3();
const _gm = new THREE.Matrix4(), _gq = new THREE.Quaternion();

function toggleGunman() {
  const existing = npcs.filter(n => n.isGunman);
  if (existing.length) {
    for (const n of existing) removeNPC(n);
    log('测试：枪手已移除');
    return null;
  }
  return spawnGunman(16);
}
function removeNPC(n) {
  if (TK.held === n) TK.held = null;
  if (TK.cand === n) TK.cand = null;
  if (n.rag) { n.rag.destroy(); n.rag = null; }
  if (n.gun) { scene.remove(n.gun.mesh); n.gun = null; }
  scene.remove(n.root);
  if (n.motion) n.motion.mixer.stopAllAction();
  npcs.splice(npcs.indexOf(n), 1);
}
function spawnGunman(d = 16, side = 0) {
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
  const open = findOpenGround(state.pos.x + fx * d + Math.cos(state.yaw) * side, state.pos.z + fz * d - Math.sin(state.yaw) * side);
  const n = new NPC(open.x, open.z);
  n.root.rotation.y = Math.atan2(state.pos.x - open.x, state.pos.z - open.z);
  n.isGunman = true;
  n.hostile = true;
  n.wanderT = 1e9;
  const mesh = makePistol();
  scene.add(mesh);
  const hand = (n.bones.forearmR && n.bones.forearmR.children.find(c => c.isBone)) || n.bones.forearmR;
  n.gun = { mesh, hand, cd: 0.9, aimT: 0, ammo: 12, burst: 3, reloading: 0, kick: 0, aiming: false,
    los: true, losT: 0, first: true, shots: 0, hits: 0 };
  npcs.push(n);
  log(`测试：枪手出现在前方 ${d} m — 他会朝你开枪（再按 G 移除，H 治疗 / 复活）`, 'warn');
  return n;
}

// 枪从手里掉下去：变成刚体，带着手的速度飞出去
function dropGun(n) {
  const g = n.gun;
  if (!g) return;
  n.gun = null;
  if (n.motion) n.motion.setOverlay(null);
  const v = n.vel || _g1.set(0, 0, 0);
  spawnProp(scene, g.mesh, g.mesh.userData.halfExtents,
    { x: v.x * 0.5 + (Math.random() - 0.5) * 2, y: 1.5 + Math.random(), z: v.z * 0.5 + (Math.random() - 0.5) * 2 },
    { x: (Math.random() - 0.5) * 12, y: (Math.random() - 0.5) * 12, z: (Math.random() - 0.5) * 12 }, 1400, 60);
}

function nancyAimPoint(out) {
  if (actor && actor.bones.chest && !player.rag) return actor.bones.chest.getWorldPosition(out);
  return out.set(state.pos.x, state.pos.y + 1.2, state.pos.z);
}

function gunmanThink(n, dt, dx, dz, dist) {
  const G = n.gun;
  G.cd -= dt;
  G.kick = Math.max(0, G.kick - dt * 9);
  // 刚复活的 2.5 秒枪手不开火（不然一站起来又被打倒）
  const alive = !player.down && !(player.invulnT > 0) && actor && !cine && !story.busy;
  // 视线：每 0.25 s 用物理射线查一次，中间隔着墙 / 树就不开枪
  G.losT -= dt;
  if (G.losT <= 0 && alive) {
    G.losT = 0.25;
    const h = n.root.position;
    const t = nancyAimPoint(_g1);
    const o = _g2.set(h.x, h.y + 1.45, h.z);
    const dir = _g3.copy(t).sub(o);
    const L = dir.length();
    dir.normalize();
    const hit = physics.castStatic(o.x, o.y, o.z, dir.x, dir.y, dir.z, L);
    G.los = !hit || hit.toi > L - 0.4;
  }
  const canSee = alive && G.los && dist < 40;
  let wx = 0, wz = 0;
  if (!alive) { /* 人倒了，停火、站着 */ }
  else if (!canSee || dist > 22) { wx = dx / dist; wz = dz / dist; }     // 走过去
  else if (dist < 6) { wx = -dx / dist * 0.7; wz = -dz / dist * 0.7; }   // 太近了往后退
  if (G.reloading > 0) {
    G.reloading -= dt;
    if (G.reloading <= 0) { G.ammo = 12; G.aimT = 0; }
  }
  G.aiming = canSee && dist <= 24 && G.reloading <= 0;
  G.aimT = G.aiming ? G.aimT + dt : 0;
  if (n.motion) n.motion.setOverlay(G.aiming ? 'aim_pistol' : null);
  // 身体正对着人才开枪
  let dy = Math.atan2(dx, dz) - n.root.rotation.y;
  while (dy > Math.PI) dy -= Math.PI * 2;
  while (dy < -Math.PI) dy += Math.PI * 2;
  if (G.aiming && G.aimT > 0.55 && G.cd <= 0 && Math.abs(dy) < 0.2 && (!n.motion || n.motion.overlayWeight > 0.8)) {
    fireShot(n, dist);
    G.ammo--; G.burst--;
    if (G.burst <= 0) { G.burst = 2 + (Math.random() * 3 | 0); G.cd = 0.9 + Math.random() * 0.9; }
    else G.cd = 0.26 + Math.random() * 0.22;
    if (G.ammo <= 0) {
      G.reloading = 2.2;
      sfx.reload(camera.position.distanceTo(n.root.position));
      log('枪手在换弹匣 — 现在冲上去！');
    }
  }
  return { x: wx, z: wz };
}

// 动画之后：枪放到右手里，枪口指向南希（举枪时），否则顺着前臂垂着
function updateGunPose(n, dt) {
  const G = n.gun;
  if (!G || !G.hand) return;
  n.root.updateMatrixWorld(true);
  const hp = G.hand.getWorldPosition(_g1);
  const fp = n.bones.forearmR.getWorldPosition(_g2);
  const handDir = _g3.copy(hp).sub(fp).normalize();
  const aw = n.motion ? n.motion.overlayWeight : (G.aiming ? 1 : 0);
  const fwd = new THREE.Vector3();
  if (aw > 0.01) {
    const t = nancyAimPoint(new THREE.Vector3());
    fwd.copy(t).sub(hp).normalize().lerp(handDir, 1 - aw).normalize();
  } else fwd.copy(handDir);
  // 后坐：枪口往上跳，然后回落
  if (G.kick > 0) { fwd.y += G.kick * 0.6; fwd.normalize(); }
  const up = new THREE.Vector3(0, 1, 0);
  if (Math.abs(fwd.y) > 0.95) up.set(0, 0, 1);
  const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
  up.crossVectors(fwd, right).normalize();
  _gm.makeBasis(right, up, fwd);
  G.mesh.quaternion.setFromRotationMatrix(_gm);
  G.mesh.position.copy(hp).addScaledVector(handDir, 0.07).addScaledVector(up, -0.01);
  G.mesh.updateMatrixWorld(true);
}

// 射线 vs 胶囊（线段 a-b，半径 r），返回射线上的进入距离或 null
function rayCapsule(o, d, a, b, r, maxT) {
  const vx = b.x - a.x, vy = b.y - a.y, vz = b.z - a.z;
  const wx = o.x - a.x, wy = o.y - a.y, wz = o.z - a.z;
  const B = d.x * vx + d.y * vy + d.z * vz, C = vx * vx + vy * vy + vz * vz;
  const D = d.x * wx + d.y * wy + d.z * wz, E = vx * wx + vy * wy + vz * wz;
  const den = C - B * B;
  let tc = den > 1e-9 ? (E - B * D) / den : 0;
  tc = C > 1e-9 ? Math.min(1, Math.max(0, tc)) : 0;
  const sc = Math.max(0, tc * B - D);
  if (sc > maxT) return null;
  const px = o.x + d.x * sc - (a.x + vx * tc), py = o.y + d.y * sc - (a.y + vy * tc), pz = o.z + d.z * sc - (a.z + vz * tc);
  const dist2 = px * px + py * py + pz * pz;
  if (dist2 > r * r) return null;
  return Math.max(0, sc - Math.sqrt(r * r - dist2));
}

// 南希身上的命中区（每发子弹现算，跟着当帧动画走）
function nancyHitZones() {
  const B = actor.bones;
  const W = k => B[k] ? B[k].getWorldPosition(new THREE.Vector3()) : null;
  const child = k => { const c = B[k] && B[k].children.find(x => x.isBone); return c ? c.getWorldPosition(new THREE.Vector3()) : null; };
  const head = W('head'), neck = W('neck') || W('chest');
  const top = head.clone().add(head.clone().sub(neck).normalize().multiplyScalar(0.17));
  const Z = [
    ['head', head, top, 0.105],
    ['torso', W('hips'), neck, 0.165],
  ];
  for (const S of ['L', 'R']) {
    const arm = W('arm' + S), fore = W('forearm' + S), hand = child('forearm' + S) || fore;
    const thigh = W('thigh' + S), shin = W('shin' + S), foot = W('foot' + S) || shin;
    Z.push(['arm', arm, fore, 0.055, S], ['arm', fore, hand, 0.045, S], ['leg', thigh, shin, 0.085, S], ['leg', shin, foot, 0.062, S]);
  }
  return Z.filter(z => z[1] && z[2]);
}

// 一发子弹：返回最近的命中
function traceBullet(o, d, maxT, shooter) {
  let best = { t: maxT, type: 'none' };
  // 1) 静态世界（Rapier）：树的碰撞盒比树干粗，打到盒子时再精确测一次树干网格，没打到就穿过去继续
  let from = o.clone(), left = maxT, travelled = 0;
  for (let k = 0; k < 4 && left > 0.05; k++) {
    const h = physics.castStatic(from.x, from.y, from.z, d.x, d.y, d.z, left);
    if (!h) break;
    let tree = null;
    for (const t of treeSpots) if (Math.hypot(t.x - h.x, t.z - h.z) < (t.radius || 0.3) + 0.25 && h.y < (t.y || 0) + 3.2) { tree = t; break; }
    if (tree) {
      const tr = trunkRay(from.x, from.y, from.z, d, h.toi + 1.2, false);
      if (tr) {
        const t = travelled + tr.dist;
        if (t < best.t) best = { t, type: 'tree', normal: tr.normal, tree };
        break;
      }
      // 擦着树过去了：从盒子另一边接着测
      const skip = h.toi + 2 * ((tree.radius || 0.3) + 0.1);
      from.addScaledVector(d, skip); travelled += skip; left -= skip;
      continue;
    }
    const t = travelled + h.toi;
    if (t < best.t) best = { t, type: h.ny > 0.6 ? 'ground' : 'wall', normal: new THREE.Vector3(h.nx, h.ny, h.nz) };
    break;
  }
  // 2) 南希
  if (actor && !player.rag) {
    for (const [part, a, b, r, side] of nancyHitZones()) {
      const t = rayCapsule(o, d, a, b, r, best.t);
      if (t != null && t < best.t) best = { t, type: 'player', part, side };
    }
  }
  // 3) 其他路人（站着的）
  for (const n of npcs) {
    if (n === shooter || n.gone || n.rag || n.dead) continue;
    const p = n.root.position;
    const t = rayCapsule(o, d, _g1.set(p.x, p.y + 0.2, p.z), _g2.set(p.x, p.y + 1.5, p.z), 0.21, best.t);
    if (t != null && t < best.t) best = { t, type: 'npc', npc: n };
  }
  best.point = o.clone().addScaledVector(d, best.t);
  return best;
}

function gaussian() { let u = 0; while (u === 0) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); }
function camPan(p) {
  const rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
  const dx = p.x - camera.position.x, dz = p.z - camera.position.z;
  const L = Math.hypot(dx, dz) || 1;
  return (dx * rx + dz * rz) / L * 0.8;
}

function fireShot(n, dist) {
  const G = n.gun;
  const muzzle = G.mesh.userData.muzzle.getWorldPosition(new THREE.Vector3());
  const target = nancyAimPoint(new THREE.Vector3());
  // 精度（弧度标准差）：基础 0.55°，南希跑起来 +1.7°，第一枪 +0.8°，远了略差
  const mv = Math.hypot(state.vel.x, state.vel.z) / RUN;
  const sigma = 0.0096 + 0.03 * mv + (G.first ? 0.014 : 0) + 0.0025 * dist / 10;
  const dir = target.sub(muzzle).normalize();
  const r = new THREE.Vector3().crossVectors(dir, UPV).normalize();
  const u = new THREE.Vector3().crossVectors(r, dir).normalize();
  dir.addScaledVector(r, gaussian() * sigma).addScaledVector(u, gaussian() * sigma * 0.8).normalize();
  const hit = traceBullet(muzzle, dir, 150, n);
  G.first = false; G.shots++; G.kick = 0.38;

  // ---- 枪口
  muzzleFlash(muzzle, dir);
  dustPS.emit({ x: muzzle.x, y: muzzle.y, z: muzzle.z, dir, spread: 0.5, count: 7, color: 0xb9b6ae, colorJitter: 0.1,
    size: 0.09, sizeJitter: 0.5, life: 1.3, lifeJitter: 0.4, drag: 2.6, gravity: -0.35 });
  sparkPS.emit({ x: muzzle.x, y: muzzle.y, z: muzzle.z, dir, spread: 1.2, count: 5, color: 0xffb35a, colorJitter: 0.2,
    size: 0.025, sizeJitter: 0.5, life: 0.08, lifeJitter: 0.4, drag: 4, gravity: 0 });
  // 抛壳：从枪的右侧抛壳窗往右上方甩出去
  const port = G.mesh.userData.port.getWorldPosition(new THREE.Vector3());
  const gr = new THREE.Vector3(1, 0, 0).applyQuaternion(G.mesh.quaternion);
  spawnDebris(scene, port, gr, 'brass', 1, { speed: 2.4, vel: new THREE.Vector3(0, 1.4, 0).addScaledVector(dir, -0.4), spin: 70 });
  const camD = camera.position.distanceTo(muzzle);
  sfx.gunshot(camD, camPan(muzzle));
  sfx.casing(camD);
  tracer(muzzle, hit.point);

  // 子弹从镜头旁边飞过：破空声
  if (hit.type !== 'player') {
    const c = camera.position;
    const tc = Math.max(0, Math.min(hit.t, _g1.copy(c).sub(muzzle).dot(dir)));
    const near = _g2.copy(muzzle).addScaledVector(dir, tc).distanceTo(c);
    if (near < 1.8 && tc < hit.t - 0.5) sfx.crack(camPan(hit.point));
  }

  const rec = { t: +gameTime.toFixed(2), d: +dist.toFixed(1), type: hit.type, part: hit.part || null, dmg: 0 };
  impactAt(hit, dir, rec);
  gunLog.push(rec);
  if (gunLog.length > 200) gunLog.shift();
}

function impactAt(hit, dir, rec) {
  const P = hit.point, N = hit.normal;
  const camD = camera.position.distanceTo(P);
  if (hit.type === 'player') { bulletHitsNancy(hit, dir, rec); return; }
  if (hit.type === 'npc') {
    hit.npc.hurt(P, dir, 38 + Math.random() * 10);
    bloodSplatBehind(P, dir);
    sfx.flesh(camD);
    return;
  }
  if (hit.type === 'none') return;
  if (hit.type === 'ground') {
    dustPS.emit({ x: P.x, y: P.y + 0.02, z: P.z, dir: _g1.set(-dir.x * 0.4, 1, -dir.z * 0.4).normalize(), spread: 1.6, count: 14,
      color: 0x6b5a44, colorJitter: 0.2, size: 0.07, sizeJitter: 0.6, life: 0.7, lifeJitter: 0.4, drag: 2.2, gravity: 7 });
    dustPS.emit({ x: P.x, y: P.y + 0.05, z: P.z, spread: 0.6, count: 5, color: 0x8b7c66, size: 0.16, sizeJitter: 0.5,
      life: 1.1, drag: 3, gravity: -0.3 });
    spawnDebris(scene, P, N, 'dirt', 3, { speed: 2.6 });
    decal('dirt', P, N, 0.16);
    sfx.impact(camD, false);
  } else {
    sparkPS.emit({ x: P.x, y: P.y, z: P.z, dir: N, spread: 3.2, count: 14, color: 0xffd08a, colorJitter: 0.2,
      size: 0.03, sizeJitter: 0.6, life: 0.16, lifeJitter: 0.5, drag: 3, gravity: 6 });
    const tree = hit.type === 'tree';
    dustPS.emit({ x: P.x, y: P.y, z: P.z, dir: N, spread: 1.2, count: 9, color: tree ? 0x6b5a44 : 0xa39d92, colorJitter: 0.15,
      size: 0.1, sizeJitter: 0.6, life: 0.9, lifeJitter: 0.4, drag: 2.8, gravity: 0.4 });
    spawnDebris(scene, P, N, tree ? 'bark' : 'concrete', 2 + (Math.random() * 2 | 0), { speed: 3, scale: 0.45 });
    decal('hole', P, N, tree ? 0.07 : 0.1);
    if (tree) woodland.shake?.(hit.tree.x, hit.tree.z, dir.x, dir.z, 0.006);
    sfx.impact(camD, !tree);
    if (!tree && Math.random() < 0.3) sfx.ricochet(camD);
  }
}

// 子弹穿过身体后血溅到身后的墙 / 地上
function bloodSplatBehind(P, dir) {
  const h = physics.castStatic(P.x, P.y, P.z, dir.x, dir.y, dir.z, 3.5);
  if (h && h.ny < 0.6) decal('blood', new THREE.Vector3(h.x, h.y, h.z), new THREE.Vector3(h.nx, h.ny, h.nz), 0.55 + Math.random() * 0.45, dir);
  const k = 0.5 + Math.random() * 0.9;
  const gx = P.x + dir.x * k, gz = P.z + dir.z * k;
  decal('blood', new THREE.Vector3(gx, surfaceY(gx, gz), gz), UPV, 0.32 + Math.random() * 0.3, dir);
}

const PART_NAME = { head: '头部', torso: '躯干', arm: '手臂', leg: '腿' };
const PART_DMG = { head: 55, torso: 22, arm: 11, leg: 13 };
function bulletHitsNancy(hit, dir, rec) {
  const P = hit.point;
  const dmg = Math.round(PART_DMG[hit.part] * (0.85 + Math.random() * 0.3));
  rec.dmg = dmg;
  player.hp = Math.max(0, player.hp - dmg);
  player.hurtT = 1;
  updateHpBar();
  // 入口：朝枪手方向的一小团血雾；出口：顺着子弹方向喷出去
  bloodPS.emit({ x: P.x, y: P.y, z: P.z, dir: _g1.copy(dir).negate(), spread: 2.2, count: 16, color: 0x9a1418, colorJitter: 0.3,
    size: 0.045, sizeJitter: 0.7, life: 0.35, lifeJitter: 0.5, drag: 3.5, gravity: 5 });
  // 细血雾：一团很快散开的暗红雾气（真实中弹最显眼的就是这一下“噗”）
  bloodPS.emit({ x: P.x + dir.x * 0.08, y: P.y, z: P.z + dir.z * 0.08, dir, spread: 1.4, count: 14, color: 0x5e0709, colorJitter: 0.2,
    size: 0.16, sizeJitter: 0.6, life: 0.28, lifeJitter: 0.4, drag: 7, gravity: 0.6 });
  bloodPS.emit({ x: P.x + dir.x * 0.1, y: P.y, z: P.z + dir.z * 0.1, dir, spread: 3.6, count: hit.part === 'head' ? 70 : 42,
    color: 0x6e0a0d, colorJitter: 0.35, size: 0.04, sizeJitter: 0.9, life: 0.9, lifeJitter: 0.6, drag: 1.4, gravity: 12 });
  bloodSplatBehind(P, dir);
  // 身体被打得一抽：按部位、按子弹从左还是从右来
  const rx = Math.cos(actor.root.rotation.y), rz = -Math.sin(actor.root.rotation.y);   // 角色的右边（世界）
  actor.hitReact = { t: 0, part: hit.part, side: Math.sign(dir.x * rx + dir.z * rz) || 1, limb: hit.side };
  if (hit.part === 'leg') player.limp = Math.min(1, (player.limp || 0) + 0.6);
  shake = Math.max(shake, hit.part === 'head' ? 0.6 : 0.36);
  hitStop = Math.max(hitStop, 0.04);
  flashScreen(hit.part === 'head' ? 0.75 : 0.5);
  damageIndicator(_g2.copy(P).addScaledVector(dir, -10));
  sfx.flesh(camera.position.distanceTo(P) * 0.5);
  if (TK.held || TK.obj) { exitTK(); log('中弹打断了念力', 'warn'); }
  log(`中弹：${PART_NAME[hit.part]} -${dmg}（剩余 ${Math.round(player.hp)}）`, 'err');
  if (player.hp <= 0) playerDown(dir, hit.part);
}

// 受击方向提示：屏幕中央一圈，红色弧段指向开枪的方向
function damageIndicator(from) {
  const el = document.createElement('div');
  const dx = from.x - state.pos.x, dz = from.z - state.pos.z;
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw), rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
  const ang = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
  el.style.cssText = 'position:fixed;left:50%;top:50%;width:300px;height:300px;margin:-150px 0 0 -150px;border-radius:50%;'
    + 'pointer-events:none;z-index:27;border:7px solid transparent;border-top-color:rgba(230,30,24,.85);'
    + `filter:drop-shadow(0 0 6px rgba(255,0,0,.7));transform:rotate(${ang}rad);transition:opacity 1.3s ease-in;opacity:1`;
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => { el.style.opacity = '0'; }));
  setTimeout(() => el.remove(), 1500);
}

// 血少时屏幕边缘发红、心跳一样一下一下
let lowHpEl = null, downEl = null;
function updateGunfight(dt) {
  if (!lowHpEl) {
    lowHpEl = document.createElement('div');
    lowHpEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:23;opacity:0;'
      + 'background:radial-gradient(ellipse at center, rgba(90,0,0,0) 45%, rgba(110,0,0,.55) 80%, rgba(60,0,0,.9) 100%)';
    document.body.appendChild(lowHpEl);
  }
  const hp = player.hp / player.maxHp;
  const beat = Math.pow(Math.max(0, Math.sin(gameTime * (hp < 0.3 ? 7 : 5))), 6);
  lowHpEl.style.opacity = hp < 0.6 && !player.down ? String((0.6 - hp) / 0.6 * (0.65 + 0.35 * beat)) : '0';
  if (player.limp > 0) player.limp = Math.max(0, player.limp - dt * 0.06);
  if (player.invulnT > 0) player.invulnT -= dt;
  if (actor && actor.hitReact) { actor.hitReact.t += dt; if (actor.hitReact.t > 1.1) actor.hitReact = null; }
}

// 南希被打倒：全身变布娃娃，顺着最后一枪的方向倒下
function playerDown(dir, part) {
  player.down = true;
  player.hp = 0;
  exitTK();
  closeActionMenu();
  if (state.fp) { state.fpBeforeDown = true; toggleView(); }
  if (actor.motion) actor.motion.setOverlay(null);
  actor.bones.head && actor.bones.head.scale.setScalar(1);
  actor.root.rotation.x = 0;
  actor.root.updateMatrixWorld(true);
  const rag = createRagdoll(actor.root, actor.bones, { tone: part === 'head' ? 0 : 0.08 });
  if (rag) {
    player.rag = rag;
    actor.root.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    const k = part === 'head' ? 2.2 : 1.4;
    rag.setVelocity({ x: dir.x * k, y: 0.2, z: dir.z * k }, { x: dir.z * 2.4, y: (Math.random() - 0.5), z: -dir.x * 2.4 });
  }
  state.vel.set(0, 0, 0);
  if (!downEl) {
    downEl = document.createElement('div');
    downEl.style.cssText = 'position:fixed;left:50%;top:38%;transform:translateX(-50%);z-index:28;pointer-events:none;'
      + 'font:700 26px/1.5 system-ui,sans-serif;letter-spacing:8px;color:#e9d6d2;text-align:center;'
      + 'text-shadow:0 2px 12px #000;opacity:0;transition:opacity 1.2s 0.8s';
    document.body.appendChild(downEl);
  }
  downEl.innerHTML = [...HEROES[story.hero].name].join(' ') + ' 倒 下 了<br><span style="font-weight:400;font-size:13px;letter-spacing:2px;color:#c9b3ae">按 H 复活</span>';
  downEl.style.opacity = '1';
  canvas.style.transition = 'filter 1.6s';
  canvas.style.filter = 'grayscale(.75) contrast(1.1) brightness(.85)';
  log((part === 'head' ? '头部中弹 — ' : '') + HEROES[story.hero].name + '倒下了（H 复活）', 'err');
}

function revivePlayer() {
  const c = player.rag ? player.rag.pos('pelvis', new THREE.Vector3()) : state.pos.clone();
  if (player.rag) { player.rag.destroy(); player.rag = null; }
  player.down = false;
  player.hp = player.maxHp; player.hand = 0; player.limp = 0;
  player.invulnT = 2.5;
  const open = findOpenGround(c.x, c.z);
  state.pos.set(open.x, surfaceY(open.x, open.z), open.z);
  state.vel.set(0, 0, 0);
  if (physReady) physics.setPlayerPosition(open.x, state.pos.y, open.z);
  if (actor) {
    scene.remove(actor.root);
    actor = null;
  }
  buildActor(story.hero);
  state.camPivot = null;
  if (state.fpBeforeDown) { state.fpBeforeDown = false; toggleView(); }
  if (downEl) downEl.style.opacity = '0';
  canvas.style.transition = 'filter .35s';
  canvas.style.filter = '';
  updateHpBar(); updateHandHud();
  log('复活 — 体力已恢复');
}

// 地上的血泊：不规则的暗红色贴花，几秒内慢慢洇开
const bloodPools = [];
let bloodTex = null;
function bloodPool(p, size) {
  if (!bloodTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 70;
      const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, rr = 22 + Math.random() * 46;
      const gr = g.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, 'rgba(70,4,6,0.95)');
      gr.addColorStop(0.7, 'rgba(84,6,8,0.85)');
      gr.addColorStop(1, 'rgba(84,6,8,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
    }
    bloodTex = new THREE.CanvasTexture(c);
    bloodTex.colorSpace = THREE.SRGBColorSpace;
  }
  const mat = new THREE.MeshStandardMaterial({ map: bloodTex, transparent: true, depthWrite: false, roughness: 0.18,
    metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  m.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
  m.position.set(p.x, surfaceY(p.x, p.z) + 0.03, p.z);
  m.scale.setScalar(0.05);
  m.receiveShadow = true;
  scene.add(m);
  bloodPools.push({ m, t: 0, size });
  while (bloodPools.length > 14) {
    const old = bloodPools.shift();
    scene.remove(old.m); old.m.geometry.dispose(); old.m.material.dispose();
  }
}

// =========================================================================
//  PLAYER
// =========================================================================
// A point is blocked when a building, tree trunk or solid prop covers it.
// Placing the Rapier capsule on a blocked point embeds it in the collider:
// the character controller can never push it out on its own (it only
// resolves penetration while the player moves), so the player sits frozen
// inside the building and the camera boom pulls in overhead. Spiral out
// to the nearest open ground first. Shared by spawnPlayer and switchHero:
// Nancy's home (-40,-60) sits inside a 13.6 m building, and switching to
// her used to drop the player straight into it.
function findOpenGround(x, z) {
  const ox = x, oz = z;
  const blocked = (bx, bz) => {
    if (collides(bx, bz)) return true;
    for (const t of treeSpots) if (Math.abs(bx - t.x) < 0.8 && Math.abs(bz - t.z) < 0.8) return true;
    for (const p of propBoxes) if (bx > p.minX - 0.5 && bx < p.maxX + 0.5 && bz > p.minZ - 0.5 && bz < p.maxZ + 0.5) return true;
    return false;
  };
  for (let k = 0; k < 60 && blocked(x, z); k++) {
    const a = k * 2.399963, r = 1 + k * 0.9;
    x = ox + Math.cos(a) * r;
    z = oz + Math.sin(a) * r;
  }
  return { x, z };
}

function spawnPlayer(data) {
  // Start on the map's own Start object (WorldMap1A), else the map centre.
  const s = (data.starts && data.starts[0]) || null;
  const sx = s ? s.mx : WORLD.worldW / 2;
  const sz = s ? s.my : WORLD.worldD / 2;
  state.pos.set(toSceneX(sx), 0, toSceneZ(sz));
  const ox = state.pos.x, oz = state.pos.z;
  const open = findOpenGround(ox, oz);
  state.pos.x = open.x; state.pos.z = open.z;
  if (state.pos.x !== ox || state.pos.z !== oz) log(`出生点被建筑压住，已挪到空地 (${state.pos.x.toFixed(1)}, ${state.pos.z.toFixed(1)})`);
  state.pos.y = surfaceY(state.pos.x, state.pos.z);
  state.yaw = Math.PI;

  const dist = 5.4;
  camera.position.set(
    state.pos.x + Math.sin(state.yaw) * Math.cos(state.pitch) * dist,
    state.pos.y + EYE + 0.55 + Math.sin(-state.pitch) * dist * 0.85,
    state.pos.z + Math.cos(state.yaw) * Math.cos(state.pitch) * dist
  );
  camera.lookAt(state.pos.x, state.pos.y + 1.35, state.pos.z);
  log('出生点：WorldMap1A Start');
}

const tmpF = new THREE.Vector3();
const tmpR = new THREE.Vector3();

const camGoal = new THREE.Vector3();
const lookGoal = new THREE.Vector3();
const camPivotGoal = new THREE.Vector3();
const camEuler = new THREE.Euler(0, 0, 0, 'YXZ');

// 第一人称近处裁切：只装在玩家自己的材质上。保留材质原有的 onBeforeCompile
// （南希衣服的风动就是靠它），并且区分着色器缓存键，免得和没裁切的材质共用程序。
const FP_CLIP = { uFpCam: { value: new THREE.Vector3() }, uFpR: { value: 0.3 }, uFpDrop: { value: 0.34 }, uFpOn: { value: 0 } };
// 眼睛位置：headMix 是水平位置在 胯部(0) 和 头骨(1) 之间取多少，fwd 再往前推多少；
// 裁切是一个“帽子”：镜头周围半径 clipR、往下 clipDrop 以内的自身网格（脖子、肩膀顶、
// 上胸、头发）不画，低头看到的是肚子、手、腿和脚。都按身高缩放。
// lean：第一人称时身体绕脚往后仰多少弧度，好让低头能看到脚。原来 0.21 是在抵消
// 动捕自带的前倾（头比脚靠前 25–30 cm）；体态校正后只剩 15–20 cm，跟着减到 0.15
const FP_TUNE = { headMix: 1, fwd: 0.2, up: 0.075, clipR: 0.3, clipDrop: 0.34, lean: 0.15 };
function installFpClip(mat) {
  if (mat.userData.fpClip) return;
  mat.userData.fpClip = true;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = function (shader, renderer) {
    if (prev) prev.call(this, shader, renderer);
    Object.assign(shader.uniforms, FP_CLIP);
    shader.vertexShader = 'varying vec3 vFpWP;\n' + shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n  vFpWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = 'varying vec3 vFpWP;\nuniform vec3 uFpCam;\nuniform float uFpR;\nuniform float uFpDrop;\nuniform float uFpOn;\n'
      + shader.fragmentShader.replace('void main() {',
        'void main() {\n  if (uFpOn > 0.5 && uFpCam.y - vFpWP.y < uFpDrop && distance(vFpWP.xz, uFpCam.xz) < uFpR) discard;');
  };
  mat.customProgramCacheKey = () => prevKey + '|fpclip';
  mat.needsUpdate = true;
}

// V：第一 / 第三人称切换
function toggleView() {
  state.fp = !state.fp;
  camera.fov = state.fp ? FP_FOV : TP_FOV;
  camera.near = state.fp ? FP_NEAR : TP_NEAR;
  camera.updateProjectionMatrix();
  const [lo, hi] = state.fp ? PITCH_FP : PITCH_TP;
  state.pitch = Math.max(lo, Math.min(hi, state.pitch));
  state.camPivot = null;
  state.fpY = null;
  log(state.fp ? '第一人称 — 低头能看到自己 · G 或 Ctrl 切回第三人称' : '第三人称');
}

// 第一人称：镜头放在眼睛位置，头部网格缩没，离镜头 20 cm 以内的自身网格裁掉，
// 低头能看到自己的胸口、腿和脚。高度取头骨（跟着当帧动画走）；水平位置取
// 头骨前方和胯部前方的中点：这些扫描/绑骨的头在待机里本身前探 15–30 cm，
// 完全贴着头骨放，低头时脚会落到镜头后面。在动画更新之后调用。
const _fpV = new THREE.Vector3(), _fpH = new THREE.Vector3();
function updateFpCam(dt) {
  if (!actor || !actor.bones.head) return;
  const h = actor.bones.head.getWorldPosition(_fpV);
  const hip = (actor.bones.hips || actor.bones.head).getWorldPosition(_fpH);
  const s = (actor.headH || 1.4) / 1.4;
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
  const y = h.y + FP_TUNE.up * s;
  // 竖直方向轻微平滑，走路时的头部起伏保留但不晃眼
  state.fpY = state.fpY == null ? y : state.fpY + (y - state.fpY) * Math.min(1, 16 * dt);
  const m = FP_TUNE.headMix;
  camera.position.set(hip.x + (h.x - hip.x) * m + fx * FP_TUNE.fwd * s, state.fpY,
                      hip.z + (h.z - hip.z) * m + fz * FP_TUNE.fwd * s);
  if (shake > 0) {
    shake = Math.max(0, shake - dt * 2.4);
    const k = shake * shake * 0.12;
    camera.position.x += (Math.random() - 0.5) * k;
    camera.position.y += (Math.random() - 0.5) * k;
  }
  camera.quaternion.setFromEuler(camEuler.set(state.pitch, state.yaw, 0, 'YXZ'));
  FP_CLIP.uFpCam.value.copy(camera.position);
  FP_CLIP.uFpR.value = FP_TUNE.clipR * s;
  FP_CLIP.uFpDrop.value = FP_TUNE.clipDrop * s;
}

function updatePlayer(dt) {
  if (state.freecam) return;
  if (!state.running) return;
  const down = player.down;
  const fwd = down ? 0 : (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const str = down ? 0 : (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  // 腿中弹会瘸：跑不快
  const speed = ((keys.ShiftLeft || keys.ShiftRight) ? RUN : WALK) * (1 - 0.45 * (player.limp || 0));

  tmpF.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  tmpR.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
  const want = new THREE.Vector3().addScaledVector(tmpF, fwd).addScaledVector(tmpR, str);
  if (want.lengthSq() > 0) want.normalize().multiplyScalar(speed);

  // ---- 第三人称镜头自动跟随（GTA 式）----
  // 按 A / D 时角色转身朝那边走，镜头慢慢转到角色身后；按住不放就是绕圈走，
  // 和 GTA5 一样。后退（S）不跟，否则镜头会整个翻到正面。玩家自己动鼠标后
  // 0.6 秒内不跟，免得和手抢镜头。第一人称不跟（本来就是平移）。
  if (!state.fp && want.lengthSq() > 0 && performance.now() - (state.lookT || 0) > 600) {
    const desired = Math.atan2(-want.x, -want.z);
    let dyaw = desired - state.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    if (Math.abs(dyaw) < 2.0) {
      const running = speed > WALK + 0.1;
      const maxRate = running ? 1.25 : 0.75;                 // 弧度/秒
      const rate = maxRate * Math.min(1, Math.abs(dyaw) / 0.6);
      state.yaw += Math.sign(dyaw) * Math.min(Math.abs(dyaw), rate * dt);
    }
  }

  const accel = state.onGround ? 14 : 3;
  // 原地掉头（站着 / 慢走时要转 100° 以上）：先原地转过去（脚一只一只挪过去），转到差不多朝向
  // 了再起步。原来一边以 400°/s 甩身子一边加速，着地的脚被拖着在地上转圈滑。跑起来时不管（保留惯性急转）。
  let turnGate = 1;
  if (actor && !state.fp && want.lengthSq() > 0 && !player.rag) {
    const hs0 = Math.hypot(state.vel.x, state.vel.z);
    let e = Math.atan2(want.x, want.z) - actor.root.rotation.y;
    while (e > Math.PI) e -= Math.PI * 2;
    while (e < -Math.PI) e += Math.PI * 2;
    e = Math.abs(e);
    if (hs0 < 1.0 && (e > 1.75 || state.turning)) state.turning = e > 0.6;
    else state.turning = false;
    if (state.turning) turnGate = 0.08;
  } else state.turning = false;
  state.vel.x += (want.x * turnGate - state.vel.x) * Math.min(1, accel * dt);
  state.vel.z += (want.z * turnGate - state.vel.z) * Math.min(1, accel * dt);

  if (keys.Space && state.onGround && !down) { state.vel.y = 7.4; state.onGround = false; }

  if (player.rag) {
    // 倒地：胶囊不动，镜头跟着布娃娃
  } else if (state.void) {
    // 虚空：一片无限大的平静水面，没有墙也没有坡
    state.vel.y -= GRAV * dt;
    state.pos.x += state.vel.x * dt;
    state.pos.z += state.vel.z * dt;
    state.pos.y = Math.max(0, state.pos.y + state.vel.y * dt);
    state.onGround = state.pos.y <= 0;
    if (state.onGround && state.vel.y < 0) state.vel.y = 0;
  } else if (physReady) {
    // Capsule + character controller. The controller sweeps the capsule and
    // resolves it against every building collider, so walls stop the player at
    // their actual surface instead of at a padded grid cell, and the autostep
    // lets him mount a kerb without a jump.
    state.vel.y -= GRAV * dt;
    const px = state.pos.x, pz = state.pos.z;
    const res = physics.moveCharacter({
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
    const floor = surfaceY(state.pos.x, state.pos.z);
    state.onGround = state.pos.y <= floor;
    if (state.onGround) { state.pos.y = floor; state.vel.y = 0; }
  }

  const limX = WORLD.worldW / 2 + 30, limZ = WORLD.worldD / 2 + 30;
  const boundedX = THREE.MathUtils.clamp(state.pos.x, -limX, limX);
  const boundedZ = THREE.MathUtils.clamp(state.pos.z, -limZ, limZ);
  if (!state.void && (boundedX !== state.pos.x || boundedZ !== state.pos.z)) {
    state.pos.set(boundedX, Math.max(state.pos.y, surfaceY(boundedX, boundedZ)), boundedZ);
    if (physReady) physics.setPlayerPosition(state.pos.x, state.pos.y, state.pos.z);
  }

  // ---- 第三人称：GTA 式过肩镜头 ----
  // 支点在角色右肩上方，镜头沿视线方向往后拉 TP_DIST；朝向直接取鼠标的
  // yaw/pitch，只平滑支点（跟随），转视角时画面不会摆。撞墙时镜头立刻拉近、
  // 离开墙后再慢慢退回去。
  if (!state.fp) {
    const H = actor ? actor.headH : 1.45;
    if (player.rag) {
      const c = player.rag.center(_tk3);
      camPivotGoal.set(c.x + Math.cos(state.yaw) * TP_SIDE, c.y + 0.75, c.z - Math.sin(state.yaw) * TP_SIDE);
    } else camPivotGoal.set(
      state.pos.x + Math.cos(state.yaw) * TP_SIDE,
      state.pos.y + H * 0.95,
      state.pos.z - Math.sin(state.yaw) * TP_SIDE);
    if (!state.camPivot || state.camPivot.distanceTo(camPivotGoal) > 4) state.camPivot = camPivotGoal.clone();
    const kf = Math.min(1, 16 * dt), ky = Math.min(1, 9 * dt);
    state.camPivot.x += (camPivotGoal.x - state.camPivot.x) * kf;
    state.camPivot.z += (camPivotGoal.z - state.camPivot.z) * kf;
    state.camPivot.y += (camPivotGoal.y - state.camPivot.y) * ky;
    const cp = Math.cos(state.pitch);
    const vx = -Math.sin(state.yaw) * cp, vy = Math.sin(state.pitch), vz = -Math.cos(state.yaw) * cp;
    let dist = state.camDist || TP_DIST;
    for (let k = 0; k < 8; k++) {
      if (state.void || !collides(state.camPivot.x - vx * dist, state.camPivot.z - vz * dist)) break;
      dist *= 0.8;
    }
    const curD = state.camDistCur ?? dist;
    state.camDistCur = dist < curD ? dist : curD + (dist - curD) * Math.min(1, 3 * dt);
    const d = state.camDistCur;
    const cx = state.camPivot.x - vx * d, cz = state.camPivot.z - vz * d;
    camera.position.set(cx, Math.max((state.void ? 0 : surfaceY(cx, cz)) + 0.25, state.camPivot.y - vy * d), cz);
    // hit shake: a decaying random offset
    if (shake > 0) {
      shake = Math.max(0, shake - dt * 2.4);
      const s = shake * shake * 0.3;
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s;
      camera.position.z += (Math.random() - 0.5) * s;
    }
    camera.quaternion.setFromEuler(camEuler.set(state.pitch, state.yaw, 0, 'YXZ'));
  }

  if (actor && !player.rag) {
    const hs = Math.hypot(state.vel.x, state.vel.z);
    actor.speed += (hs - actor.speed) * Math.min(1, 10 * dt);
    actor.root.position.copy(state.pos);
    // 第一人称：身体始终朝视线方向，低头看到的是自己的正面而不是侧身
    if (state.fp) { actor.root.rotation.y = state.yaw + Math.PI; return; }
    // 念力托举时身体对着目标（视线方向），和 GTA 瞄准时一样
    const aimTK = !!(TK.held || TK.obj);
    // 身体朝玩家想走的方向（按键方向），不是被墙挡偏后的速度方向。按 A / D
    // 也一样转身朝那边走——原来纯左右键时身体保持朝前，横着走像螃蟹。
    const ty = (want.lengthSq() > 0 && !aimTK)
      ? Math.atan2(want.x, want.z)
      : state.yaw + Math.PI;
    let d = ty - actor.root.rotation.y;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    // 原地掉头：限速 ~260°/s（先慢后快再慢），脚来得及踏步；平时照旧快速跟上
    if (state.turning) {
      const maxW = 4.5 * Math.min(1, 0.35 + Math.abs(d) / 1.2);
      actor.root.rotation.y += Math.sign(d) * Math.min(Math.abs(d), maxW * dt, Math.abs(d) * Math.min(1, 10 * dt) + 0.4 * dt);
    } else actor.root.rotation.y += d * Math.min(1, 10 * dt);
  }
}

function updateCombat(dt) {
  if (!actor) return;
  if (!npcs.length) return;
  const ppos = state.pos;
  for (const n of npcs) n.update(dt, ppos);
  separateCharacters(ppos);
  if (player.hurtT > 0) player.hurtT = Math.max(0, player.hurtT - dt * 1.6);
  // 手伤重了会一直滴血
  if ((player.hand || 0) >= 40 && actor.bones.forearmR) {
    player.dripT = (player.dripT || 0) - dt;
    if (player.dripT <= 0) {
      player.dripT = 0.25 + Math.random() * 0.5 * (100 / player.hand);
      const hb = actor.bones.forearmR.children.find(c => c.isBone) || actor.bones.forearmR;
      const p = hb.getWorldPosition(_tk3);
      bloodPS.emit({ x: p.x, y: p.y - 0.03, z: p.z, spread: 0.15, count: 1, color: 0x7d0c10, size: 0.035,
        life: 0.9, drag: 0.4, gravity: 9.8 });
    }
  }
  if (player.hp <= 0 && player.hurtT <= 0 && !player.down) {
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
    if (n.dead || n.rag || n.rising) continue;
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
    if (a.dead || a.rag || a.rising) continue;
    for (let j = i + 1; j < npcs.length; j++) {
      const b = npcs[j];
      if (b.dead || b.rag || b.rising) continue;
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
  for (const n of npcs) {
    if (n.dead || n.rag) continue;
    const pos = n.root.position;
    pos.y = Math.max(pos.y, surfaceY(pos.x, pos.z));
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
  const day = p === DAY;
  daySky.visible = day;
  scene.background.setHex(p.sky);
  scene.fog.color.setHex(p.fog);
  hemi.intensity = p.amb;
  sun.color.setHex(p.sun);
  fill.intensity = day ? 0.52 : 0.38;   // 白天：天光从背阴面补一点，树荫里的人不会变成黑影
  if (day) fill.position.copy(NIGHT_SUN);
  else fill.position.set(-160, 120, -140);

  const half = day ? 56 : 110;
  Object.assign(sun.shadow.camera, {
    left: -half, right: half, top: half, bottom: -half,
    near: day ? 1 : 20, far: day ? 170 : 620,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = day ? -0.00012 : -0.0006;
  sun.shadow.normalBias = day ? 0.025 : 0.35;
  lastShadowUpdate = -Infinity;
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

  if (!hk && !drawMinimap.art) {
    const img = new Image();
    img.onload = () => { drawMinimap.art = img; };
    img.src = './assets/world/hawkins_world.png';
  }
  // new layout: the minimap is the hawkins-map.js drawing (2 px per metre),
  // the same tables that built the 3D world, so it cannot disagree with it
  const img = hk ? hk.mapArt : drawMinimap.art;
  const spanM = 220;                                  // metres visible across the minimap
  const pxPerM = W / spanM;
  const pxPerArt = img ? img.width / WORLD.worldW : 0;

  if (img) {
    const srcW = spanM * pxPerArt;
    const sx = (state.pos.x + WORLD.worldW / 2) * pxPerArt - srcW / 2;
    const sy = (state.pos.z + WORLD.worldD / 2) * pxPerArt - srcW / 2;
    mctx.imageSmoothingEnabled = !!hk;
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
// 开发者模式（作弊码 root）：跳过序章 / 剧情，直接在霍金斯沙盒里自由逛、随时换人、任何章节都能从地图点开
var DEV = (() => { try { return localStorage.getItem('hawkins.dev') === '1'; } catch (e) { return false; } })();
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
      // 序章是后加的：老存档里已经玩过后面的章节，就当序章已经看过（不强制补）
      if (story.done.size && !story.done.has('m00')) story.done.add('m00');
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
  const cameraX = px - nx * back - nz * side;
  const cameraZ = pz - nz * back + nx * side;
  camera.position.set(
    cameraX, Math.max(surfaceY(cameraX, cameraZ) + 0.55, state.pos.y + 1.60), cameraZ
  );
  // aim between the two chests, not at the listener's feet: the pair should
  // fill most of the frame height. At 4.4 m with the gameplay lens they read as
  // two distant pedestrians, which is why the shot pulls in and narrows.
  camera.lookAt(ox * 0.35 + px * 0.65 + nx * 0.1,
    1.30 + 0.65 * state.pos.y + 0.35 * surfaceY(ox, oz), oz * 0.35 + pz * 0.65 + nz * 0.1);
}

// Who stands opposite, by scan. The crowd scans are two women and one man, so
// the mapping is explicit rather than random: a scene captioned 「威尔」 with a
// woman's body on screen breaks the shot faster than any camera choice can fix.
const SPEAKER_SCAN = {
  '威尔': 'will', '麦克': 'eric', '霍普': 'hopper',
  '乔伊斯': 'joyce', '南希': 'claudia', '十一': 'eleven', '布伦纳': 'brenner',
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
  root.position.set(x, surfaceY(x, z), z);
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
  // 过场里的对话对象也用动捕待机（说话时手势叠在上面）
  if (scanned) {
    try { root.userData.motion = createHeroMotion(mesh, scanCache.get(key).scene, scanned.mixamo ? 'mixamo' : 'scan', { randomPhase: true, groundY: surfaceY }); }
    catch (err) { console.warn('listener motion retarget failed', key, err); }
  }
  root.userData.face = attachFace(bones, { front: 1, seed: Math.random() * 40, root, mesh });
  root.userData.eyes = attachEyes(root);
  root.userData.gesture = voiceOf(speaker);
  root.userData.gestureSeed = Math.random() * 3;
  root.userData.isListener = true;
  return root;
}

function removeListener() {
  if (!cine || !cine.standIn) return;
  const mo = cine.standIn.userData.motion;
  if (mo) { mo.mixer.stopAllAction(); mo.mixer.uncacheRoot(mo.mixer.getRoot()); }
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
// =========================================================================
//  序章 m00（prologue.js）：独立的室内 / 室外关卡，跑完回到霍金斯，解锁 m01
// =========================================================================
let pro = null, bootReady = false, pendingPrologue = null, willSkipWorld = false;
function releaseGPU(root) {
  const texs = new Set();
  root.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) for (const k in m) { const t = m[k]; if (t && t.isTexture && !t.isRenderTargetTexture) texs.add(t); } });
  for (const t of texs) t.dispose();
  renderer.renderLists.dispose();
  return texs.size;
}
function startPrologue(from = 'intro') {
  if (pro && pro.active) return;
  if (!bootReady || !scanReady) { pendingPrologue = from; return; }
  resetDynRes();
  exitTK();
  if (state.void) leaveVoid(true);
  closeActionMenu(); closeHeroMenu(); closeChapters();
  story.busy = true;
  log('序章 · 从外面锁');
  // 显存：序章期间霍金斯不画，把它的贴图从显卡里卸掉（图像数据还在内存，回来时自动重新上传，被淡出黑场盖住）
  releaseGPU(scene);
  pro = createPrologue({
    renderer, camera, keys, state, bindScanned, scanCache, createHeroMotion, from,
    onExit(res) { clearResume();
      pro = null;
      story.busy = false;
      story.done.add('m00');
      saveStory();
      camera.fov = TP_FOV; camera.near = TP_NEAR; camera.updateProjectionMatrix();
      state.fp = false; state.camPivot = null;
      // 切回前一晚：麦克家，m01
      switchHero('mike');
      const nc = nextMission(story.done);
      story.marker = nc ? { x: nc.marker.x, z: nc.marker.z, label: nc.marker.label, missionId: nc.id } : null;
      refreshObjective();
      state.showMap = true; mm.style.display = '';
      log(res && res.completed === false ? '序章已退出' : '序章完成 — 前一晚 · 1983 年 11 月 6 日 20:45');
      if (DEV) { enterSandbox(); return; }
      // 冷开场结束，直接切回前一晚：第一幕 m01（马上建，中间不画霍金斯：否则那一帧要把霍金斯的贴图全部重新上传、着色器重编）
      if (!res || res.completed !== false) startAct1('m01');
    },
  });
}

// =========================================================================
//  第一幕（act1.js）：m01–m05 每关一个独立关卡，连着打；打完回到霍金斯，接 m06
// =========================================================================
const ACT1 = CHAIN;
let levelStarting = false;
async function startAct1(id = 'm01', from) {
  if (pro && pro.active) return;
  if (levelStarting) return;
  if (!bootReady || !scanReady) { setTimeout(() => startAct1(id, from), 300); return; }
  resetDynRes();
  if (!hasLevel(id)) { log('关卡未实现：' + id, 'warn'); return; }
  levelStarting = true;
  let factory;
  try { factory = await LEVELS[id](); }
  catch (err) { levelStarting = false; console.error('level load failed', id, err); log('关卡载入失败：' + id + ' ' + err.message, 'err'); story.busy = false; return; }
  levelStarting = false;
  exitTK();
  if (state.void) leaveVoid(true);
  closeActionMenu(); closeHeroMenu(); closeChapters();
  story.busy = true;
  const m = missionById(id); log((m ? m.act + ' · ' + m.title : id));
  releaseGPU(scene);
  pro = factory({
    renderer, camera, keys, state, bindScanned, scanCache, createHeroMotion, mission: id, from,
    onMission(mid) { story.done.add(mid); saveStory(); },
    onExit(res) { clearResume();
      pro = null;
      story.busy = false;
      camera.fov = TP_FOV; camera.near = TP_NEAR; camera.updateProjectionMatrix();
      state.fp = false; state.camPivot = null;
      if (res && res.completed !== false) {
        story.done.add(id); if (res.id === 'm04' && res.next === 'm06') { story.done.add('m04'); story.done.add('m05'); }
        saveStory();
        if (!DEV && ACT1.includes(res.next)) { setTimeout(() => startAct1(res.next), 60); return; }
      }
      if (DEV) { enterSandbox(); return; }
      const nc = nextMission(story.done);
      if (nc && nc.hero) switchHero(nc.hero);
      story.marker = nc ? { x: nc.marker.x, z: nc.marker.z, label: nc.marker.label, missionId: nc.id } : null;
      refreshObjective();
      state.showMap = true; mm.style.display = '';
      log(res && res.completed === false ? '已退出关卡' : (missionById(id) ? missionById(id).title + ' 完成' : '关卡完成'));
    },
  });
}

async function playChapter(ch) {
  if (ch && ch.prologue) { startPrologue(); return; }
  if (ch && (ch.act1 || hasLevel(ch.id))) { startAct1(ch.id); return; }
  if (story.busy) return;
  if (state.void) leaveVoid(true);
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
    if (l.userData.motion) l.userData.motion.update(dt, 0);
    else poseRig(l.userData.bones, lt, 0);
    if (speaking) applyGesture(l.userData.bones, lt, true,
                               l.userData.gesture, l.userData.gestureSeed || 0);
    updateFace(l.userData.face, dt, speaking, 1);
    // A listener looks at whoever is talking to them. Without a target the eyes
    // wander, which is right for a passer-by but wrong across a conversation.
    if (l.userData.eyes) {
      lookAt(l.userData.eyes, camera.position);
      updateEyes(l.userData.eyes, dt);
    }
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
  if (state.void) leaveVoid(true);
  closeActionMenu(); closeHeroMenu();
  exitTK();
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
    const open = findOpenGround(home.x, home.z);
    if (open.x !== home.x || open.z !== home.z) log(`${HEROES[key].full}的家被建筑压住，已挪到空地 (${open.x.toFixed(1)}, ${open.z.toFixed(1)})`);
    state.pos.set(open.x, surfaceY(open.x, open.z), open.z);
    state.vel.set(0, 0, 0);
    if (physReady) physics.setPlayerPosition(open.x, state.pos.y, open.z);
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
  if (hk) { mapArt = hk.mapArt; return; }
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
    mapctx.imageSmoothingEnabled = !!hk;
    mapctx.drawImage(mapArt, 0, 0, W, H);
    if (hk) {
      // place names, drawn from the same table as the world
      mapctx.textAlign = 'center'; mapctx.textBaseline = 'middle';
      for (const [text, x, z, major] of HMAP.MAP_LABELS) {
        const p = worldToMap(x, z);
        mapctx.font = `${major ? 'bold 15px' : '12px'} "Microsoft YaHei",sans-serif`;
        mapctx.lineWidth = 3; mapctx.strokeStyle = 'rgba(0,0,0,.75)'; mapctx.strokeText(text, p.mx, p.mz);
        mapctx.fillStyle = major ? '#f3ead2' : 'rgba(225,230,215,.85)'; mapctx.fillText(text, p.mx, p.mz);
      }
    }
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
  if (hit && !DEV && story.done.has(hit.id)) {
    log(`「${hit.title}」已经做过了`, 'warn');
    return;
  }
  if (hit && !DEV && !missionUnlocked(hit, story.done)) {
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
  if (hk) return HMAP.areaAt(state.pos.x, state.pos.z);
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
const clock = new THREE.Clock();
let started = false;
let woodlandMist = 0;
const lastMistPosition = new THREE.Vector2(Infinity, Infinity);
const forestSamples = [[0, 0], [-10, 0], [10, 0], [0, -10], [0, 10], [-8, -8], [8, -8], [-8, 8], [8, 8]];

function updateMist(dt) {
  const { x, z } = camera.position;
  let forest = 0;
  for (const [dx, dz] of forestSamples) {
    if (forestTileAt(x + dx, z + dz)) forest++;
  }
  let target = THREE.MathUtils.smoothstep(forest / forestSamples.length, 0.28, 0.86);
  if (nearFootprint(buildings, x, z, 12)) target *= 0.30;
  const moved = Math.hypot(x - lastMistPosition.x, z - lastMistPosition.y);
  woodlandMist = moved > 18 ? target : THREE.MathUtils.damp(woodlandMist, target, 3, dt);
  lastMistPosition.set(x, z);
  scene.fog.density = daySky.visible ? THREE.MathUtils.lerp(0.0022, 0.0072, woodlandMist) : 0.0022;
}

function frame() {
  requestAnimationFrame(frame);
  let dt = Math.min(clock.getDelta(), 0.05);
  // hit-stop: freeze the simulation for a couple of frames on a solid connect,
  // which is what makes an impact feel heavy rather than soft
  if (hitStop > 0) { hitStop = Math.max(0, hitStop - dt); dt *= 0.22; }
  if (state.timeScale != null) dt *= state.timeScale;    // 测试用慢动作
  // 序章：自己的场景、灯光、后期，外面的霍金斯整个停住
  if (pro && pro.active) { pro.frame(dt); return; }
  // 新游戏还停在开始画面：霍金斯不画（马上要进序章，没必要现在编它的着色器）
  if (!started && willSkipWorld) return;
  gameTime += dt;
  updateNancyWind();
  updateTK(dt);                     // 念力托举的力 / 肌肉马达，要在物理步进之前施加
  if (cine) cineCam(); else updatePlayer(dt);
  syncRagdolls(dt);                 // 物理步进之后：刚体姿态 → 骨骼，落地伤害 / 特效
  // 在虚空里时外面的世界暂停：不触发任务点，路人 / 枪手也不动
  if (!state.void) { updateStory(dt); updateCombat(dt); }
  trackSun();
  animateActor(dt);
  if (!cine && state.fp && !state.freecam && state.running) updateFpCam(dt);
  if (bloodPS) { bloodPS.update(dt); sparkPS.update(dt); dustPS.update(dt); }
  if (window.__shows) for (const m of window.__shows) m.update(dt, 0);
  updateGunFx(dt);
  updateGunfight(dt);
  if (!state.void) drawMinimap();
  woodland.update(camera, daySky.visible);
  groundCover.update(camera.position.x, camera.position.z);
  updateMist(dt);
  updateHUD(dt);
  daySky.position.copy(camera.position);
  // 调试 / 截图：固定机位（state.fixedCam = { pos, look }）
  if (state.fixedCam) { camera.position.set(...state.fixedCam.pos); camera.lookAt(...state.fixedCam.look); camera.updateMatrixWorld(); }
  if (state.void && voidFx) { updateVoid(dt); voidFx.render(camera); }
  else atmosphere.render(scene, camera, sun, daySky.visible ? 0.70 * woodlandMist : 0);
  updateDynRes(dt);
}

// 开放世界的动态分辨率：MX250 / 核显在镇上、林子里掉到 27 帧以下时，渲染分辨率一步步降（最低 0.72 倍），
// 帧率回到 37 以上再升回去。关卡 / 序章开始前恢复原分辨率（它们有自己的动态分辨率）
var owDyn = { base: renderer.getPixelRatio(), p: renderer.getPixelRatio(), t: 0, n: 0, off: /[?&]dynres=0/.test(location.search) };
window.__owDyn = owDyn;
function setDynPR(p) {
  owDyn.p = p; renderer.setPixelRatio(p); atmosphere.resize();
  if (voidFx) voidFx.resize();
}
function updateDynRes(dt) {
  if (owDyn.off || !state.running || gameTime < 6 || state.fixedCam) return;
  owDyn.t += dt; owDyn.n++;
  if (owDyn.t < 1.5) return;
  const f = owDyn.n / owDyn.t; owDyn.t = 0; owDyn.n = 0; owDyn.fps = +f.toFixed(1);
  let p = owDyn.p;
  if (f < 27 && p > owDyn.base * 0.72 + 1e-3) p = Math.max(owDyn.base * 0.72, p - 0.07);
  else if (f > 37 && p < owDyn.base - 1e-3) p = Math.min(owDyn.base, p + 0.07);
  if (p !== owDyn.p) setDynPR(p);
}
function resetDynRes() { if (!owDyn) return; owDyn.t = 0; owDyn.n = 0; if (owDyn.p !== owDyn.base) setDynPR(owDyn.base); }

const startEl = document.getElementById('start');

// ---- 继续游戏：序章检查点 / 关卡进度实时存档 ----
const RESUME_KEY = 'hawkins.season1.resume';
function loadResume() { try { const r = JSON.parse(localStorage.getItem(RESUME_KEY)); return r && (r.k === 'pro' || r.k === 'lv') ? r : null; } catch (e) { return null; } }
function clearResume() { try { localStorage.removeItem(RESUME_KEY); } catch (e) { } }
let _lastResume = '';
setInterval(() => {
  try {
    if (!pro || !pro.active) return;
    const r = pro === window.__pro ? { k: 'pro', cp: pro.cp || 'intro' } : (pro.id ? { k: 'lv', id: pro.id, cp: pro.cp || null } : null);
    if (!r) return;
    const s = JSON.stringify(r);
    if (s !== _lastResume) { _lastResume = s; localStorage.setItem(RESUME_KEY, s); }
  } catch (e) { }
}, 400);
const continueBtn = document.getElementById('continueBtn');
if (continueBtn) {
  if (!DEV && loadResume()) continueBtn.style.display = '';
  continueBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (started) return;
    const r = loadResume();
    started = true;
    startEl.classList.add('hidden');
    state.running = true;
    lockPointer();
    log('引擎启动 — WebGL2 ' + (renderer.capabilities.isWebGL2 ? '已启用' : '未启用'));
    refreshObjective();
    if (DEV || !r) { if (DEV) enterSandbox(); return; }
    if (r.k === 'pro') startPrologue(r.cp || 'intro');
    else startAct1(r.id, r.cp || undefined);
  });
}
startEl.addEventListener('click', () => {
  if (!started) {
    started = true;
    startEl.classList.add('hidden');
    state.running = true;
    lockPointer();
    log('引擎启动 — WebGL2 ' + (renderer.capabilities.isWebGL2 ? '已启用' : '未启用'));
    refreshObjective();
    // 新游戏从序章开始（存档里还什么都没做过）
    if (DEV) { enterSandbox(); return; }
    if (!story.done.has('m00') && story.done.size === 0) { startPrologue(); return; }
    const avail = availableMissions(story.done);
    log(avail.length
      ? `有 ${avail.length} 个任务可接 — 按 Z 在地图上选一个`
      : '第一季已完结 — 在霍金斯随便逛');
  }
});

// =========================================================================
//  开发者模式：作弊码 root → 沙盒（不做序章 / 剧情，自由逛，随时换人，地图上任何章节都能直接点开玩）
//  打开输入框：开始界面「开发者模式」按钮 · 游戏里 F2 或 ` 键 · 手机上长按左上角地名 1 秒
//  作弊码：root（开）  unroot（关）
// =========================================================================
(() => {
  const css = document.createElement('style');
  css.textContent = `
    #devBtn{margin:10px auto 0;font-size:12px;letter-spacing:2px;color:#9fb6c6;cursor:pointer;user-select:none;display:block;width:fit-content;
      border:1px dashed rgba(120,180,220,.3);border-radius:4px;padding:6px 16px}
    #devBtn:hover{color:#bfe9ff}
    #devBox{position:fixed;left:50%;top:22%;transform:translateX(-50%);z-index:80;display:none;
      width:min(86vw,360px);padding:16px 18px 14px;background:rgba(8,12,18,.94);border:1px solid rgba(127,212,255,.45);
      border-radius:8px;box-shadow:0 10px 40px rgba(0,0,0,.6);font-family:inherit;color:#cfe3f0}
    #devBox.on{display:block}
    #devBox .dvT{font-size:13px;letter-spacing:4px;color:#7fd4ff;margin-bottom:10px}
    #devInput{width:100%;box-sizing:border-box;font:16px/1.4 Consolas,monospace;padding:9px 10px;color:#eaf6ff;
      background:#0d1620;border:1px solid rgba(127,212,255,.35);border-radius:4px;outline:none}
    #devMsg{margin-top:8px;font-size:12px;color:#8fa4b8;min-height:17px}
    #devBox .dvRow{display:flex;gap:10px;margin-top:10px}
    #devBox .dvB{flex:1;text-align:center;padding:8px 0;font-size:13px;border-radius:4px;cursor:pointer;
      border:1px solid rgba(127,212,255,.35);background:rgba(20,34,48,.7)}
    #devBadge{position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:44;display:none;pointer-events:none;
      font:600 11px/1 Consolas,monospace;letter-spacing:2px;color:#0b1015;background:#7fd4ff;padding:4px 8px;border-radius:3px;opacity:.85}
    body.devmode #devBadge{display:block}
    body.prologue #devBadge,body.level #devBadge{display:none}`;
  document.head.appendChild(css);
  const box = document.createElement('div');
  box.id = 'devBox';
  box.innerHTML = '<div class="dvT">开发者模式</div>' +
    '<input id="devInput" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="输入作弊码">' +
    '<div id="devMsg">输入作弊码后回车</div>' +
    '<div class="dvRow"><div class="dvB" id="devOk">确定</div><div class="dvB" id="devClose">关闭</div></div>';
  document.body.appendChild(box);
  const badge = document.createElement('div'); badge.id = 'devBadge'; badge.textContent = 'DEV · 沙盒';
  document.body.appendChild(badge);
  const btn = document.createElement('div'); btn.id = 'devBtn'; btn.textContent = '开发者模式';
  const chap = document.getElementById('chapterBtn');
  if (chap && chap.parentNode) chap.parentNode.insertBefore(btn, chap.nextSibling);
  const input = box.querySelector('#devInput'), msg = box.querySelector('#devMsg');
  document.body.classList.toggle('devmode', DEV);

  function open() {
    if (document.pointerLockElement) document.exitPointerLock();
    for (const k in keys) keys[k] = false;
    box.classList.add('on'); input.value = '';
    msg.textContent = DEV ? '当前：沙盒模式（输入 unroot 关闭）' : '输入作弊码后回车';
    setTimeout(() => input.focus(), 30);
  }
  function close() { box.classList.remove('on'); input.blur(); }
  function submit() {
    const code = input.value.trim().toLowerCase();
    if (code === 'root') {
      setDev(true);
      msg.textContent = started ? '已开启沙盒模式' : '已开启 — 点击开始直接进沙盒（不放序章）';
      setTimeout(close, 900);
    } else if (code === 'unroot') {
      setDev(false); msg.textContent = '已关闭开发者模式'; setTimeout(close, 900);
    } else { msg.textContent = '作弊码无效'; input.select(); }
  }
  btn.addEventListener('click', e => { e.stopPropagation(); open(); });
  btn.addEventListener('touchend', e => { e.preventDefault(); e.stopPropagation(); open(); }, { passive: false });
  for (const [id, fn] of [['devOk', submit], ['devClose', close]]) {
    const b = box.querySelector('#' + id);
    b.addEventListener('click', e => { e.stopPropagation(); fn(); });
    b.addEventListener('touchend', e => { e.preventDefault(); e.stopPropagation(); fn(); }, { passive: false });
  }
  box.addEventListener('click', e => e.stopPropagation());
  box.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
  // 捕获阶段：输入框里打字时游戏完全收不到按键（不然打 r / o / t 会开菜单、刷枪手）
  addEventListener('keydown', e => {
    if (e.target === input) {
      e.stopImmediatePropagation();
      if (e.key === 'Enter') { e.preventDefault(); submit(); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
      return;
    }
    if ((e.code === 'F2' || e.code === 'Backquote') && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); box.classList.contains('on') ? close() : open(); }
  }, true);
  addEventListener('keyup', e => { if (e.target === input) e.stopImmediatePropagation(); }, true);
  // 手机：长按左上角地名 1 秒
  const tl = document.getElementById('hud-tl');
  if (tl) {
    let t = 0;
    tl.style.pointerEvents = 'auto';
    tl.addEventListener('touchstart', () => { clearTimeout(t); t = setTimeout(open, 1000); }, { passive: true });
    for (const ev of ['touchend', 'touchcancel', 'touchmove']) tl.addEventListener(ev, () => clearTimeout(t), { passive: true });
  }
  window.__dev = { open, close, set: setDev };
})();

function setDev(on) {
  DEV = !!on;
  try { DEV ? localStorage.setItem('hawkins.dev', '1') : localStorage.removeItem('hawkins.dev'); } catch (e) { /* private mode */ }
  document.body.classList.toggle('devmode', DEV);
  if (!DEV) { log('开发者模式已关闭 — 回到剧情'); const nc = nextMission(story.done); story.marker = nc ? { x: nc.marker.x, z: nc.marker.z, label: nc.marker.label, missionId: nc.id } : null; refreshObjective(); return; }
  if (!started) {                             // 开始界面：点「点击开始」时直接进沙盒
    // 新游戏本来不画霍金斯（要进序章）：现在要进沙盒了，趁还在开始界面把霍金斯的着色器编好
    if (willSkipWorld && bootReady) { willSkipWorld = false; warmShaders(renderer, scene, camera, { label: 'hawkins', timeout: 40000 }); }
    return;
  }
  if (pro && pro.active) { pro.dispose(); return; }   // 序章 / 关卡里：退出到霍金斯（onExit 里不再接下一关）
  enterSandbox();
}
function enterSandbox() {
  story.done.add('m00'); saveStory();
  story.busy = false;
  story.marker = null; refreshObjective();
  state.showMap = true; mm.style.display = '';
  log('开发者模式 · 沙盒：自由逛霍金斯 · R / 「换人」切换角色 · Z 地图点任意章节直接玩');
}

// Debug hook: lets an external driver (cdp.js) place the camera for
// verification screenshots without touching the game loop.
window.__game = {
  state, camera, scene, renderer,
  // 霍金斯布局（hawkins-map.js）测试钩子：布局统计、地图/世界对齐校验、地点坐标
  hawkinsMap: {
    info: () => ({ ...HMAP.info(), world: hk ? hk.stats() : null }),
    alignCheck: () => (hk ? hawkinsAlignCheck(hk, [buildingRoot]) : null),
    places: HMAP.PLACES, map: HMAP,
    get hk() { return hk; },
  },
  // 念力测试钩子
  get tk() { return { on: TK.on, held: TK.held ? npcs.indexOf(TK.held) : -1, obj: TK.obj ? loose.list().indexOf(TK.obj) : -1, cand: TK.cand ? npcs.indexOf(TK.cand) : -1, holdT: TK.holdT }; },
  loose: () => loose,
  surfaceY: (x, z) => surfaceY(x, z),
  attackPress,
  toggleTK, tkClick,
  // 虚空测试钩子
  get voidState() { return { on: !!state.void, busy: !!state.voidBusy, ripples: voidFx ? voidFx.ripples : 0,
    pos: state.pos.toArray().map(v => +v.toFixed(2)), inVoidScene: !!(voidFx && actor && actor.root.parent === voidFx.scene) }; },
  enterVoid, leaveVoid,
  // 体态校正测试：on=false 关掉（对比用）；返回每个人当前的前倾 / 视线角度
  posture(on) {
    const all = [actor && actor.motion, ...npcs.map(n => n.motion)].filter(Boolean);
    if (on != null) for (const m of all) m.postureOn = on;
    return {
      actor: actor && actor.motion ? { hero: actor.hero, now: actor.motion.measure(), calib: actor.motion.info.posture } : null,
      npcs: npcs.filter(n => n.motion && !n.rag).map(n => n.motion.measure()),
    };
  },
  get heroMenu() { return heroMenuOpen(); },
  get actionMenu() { return actionMenuOpen(); },
  // 测试：把某个模型摆到正前方 d 米处（看身高 / 朝向 / 贴地），返回量出来的身高
  showModel(key, d = 2.5, side = 0) {
    const s = bindScanned(key);
    if (!s) return null;
    const root = new THREE.Group();
    root.add(s.model);
    const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
    const x = state.pos.x + fx * d + Math.cos(state.yaw) * side, z = state.pos.z + fz * d - Math.sin(state.yaw) * side;
    root.position.set(x, surfaceY(x, z), z);
    root.rotation.y = Math.atan2(-fx, -fz);
    root.name = '__show_' + key;
    scene.add(root);
    const mo = createHeroMotion(s.model, scanCache.get(key).scene, s.mixamo ? 'mixamo' : 'scan', { randomPhase: true });
    if (mo) { root.userData.motion = mo; (window.__shows = window.__shows || []).push(mo); }
    root.updateMatrixWorld(true);
    const head = s.bones.head.getWorldPosition(new THREE.Vector3()).y - root.position.y;
    const box = new THREE.Box3().setFromObject(root);
    return { mixamo: s.mixamo, headY: +head.toFixed(2), minY: +(box.min.y - root.position.y).toFixed(2), maxY: +(box.max.y - root.position.y).toFixed(2), motion: !!mo };
  },
  // 枪战测试钩子
  toggleGunman, spawnGunman, revivePlayer,
  get gunLog() { return gunLog; },
  get gunFx() { return gunFxStats(); },
  get gunmen() { return npcs.filter(n => n.isGunman).map(n => ({ hp: Math.round(n.hp), rag: n.ragState, armed: !!n.gun,
    aiming: !!(n.gun && n.gun.aiming), ammo: n.gun ? n.gun.ammo : 0, aimW: n.motion ? +n.motion.overlayWeight.toFixed(2) : 0,
    los: n.gun ? n.gun.los : null, pos: n.root.position.toArray().map(v => +v.toFixed(2)),
    gunPos: n.gun ? n.gun.mesh.position.toArray().map(v => +v.toFixed(2)) : null })); },
  get down() { return { down: !!player.down, rag: !!player.rag, hp: Math.round(player.hp), limp: +(player.limp || 0).toFixed(2) }; },
  get debris() { return debrisCount(); },
  get woodland() { return woodland; },
  get hand() { return { hand: +(player.hand || 0).toFixed(1), hp: +player.hp.toFixed(1), pain: +(actor?.handPain || 0).toFixed(2) }; },
  // 测试：站到一棵树正南 / 一栋楼东墙跟前，面朝它
  standAtTree(k = 0) {
    const list = treeSpots.filter(t => (t.radius || 0) >= 0.4
      && !buildings.some(b => t.x > b.minX - 3 && t.x < b.maxX + 3 && t.z > b.minZ - 3 && t.z < b.maxZ + 3));
    const t = list[k % list.length];
    this.teleport(t.x, t.z + (t.radius || 0.3) + 0.62);
    state.yaw = 0; state.pitch = -0.05;
    return { x: t.x, z: t.z, r: t.radius };
  },
  standAtWall(k = 0) {
    const b = buildings.filter(b => b.h > 3 && b.maxX - b.minX > 6)[k];
    const z = (b.minZ + b.maxZ) / 2;
    this.teleport(b.maxX + 0.75, z);
    state.yaw = Math.PI / 2; state.pitch = -0.05;
    return { x: b.maxX, z, h: b.h };
  },
  ragState() {
    return npcs.map(n => ({ st: n.ragState, hp: Math.round(n.hp), dead: n.dead, gone: !!n.gone, rising: !!n.rising,
      last: n.lastThrow || null, c: n.rag ? n.rag.center().toArray().map(v => +v.toFixed(2)) : null,
      root: n.root.position.toArray().map(v => +v.toFixed(2)) }));
  },
  // 把第 i 个路人摆到南希正前方 d 米处（满血、站立）
  placeNPC(i, d = 5, side = 0) {
    const n = npcs[i];
    if (!n) return false;
    if (n.rag) { n.rag.destroy(); n.rag = null; }
    if (TK.held === n) TK.held = null;
    const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
    const x = state.pos.x + fx * d + Math.cos(state.yaw) * side, z = state.pos.z + fz * d - Math.sin(state.yaw) * side;
    n.root.position.set(x, surfaceY(x, z), z);
    n.root.rotation.set(0, Math.atan2(-fx, -fz), 0);
    n.root.visible = true; n.gone = false; n.dead = false; n.hp = n.maxHp; n.ragState = null; n.rising = null;
    n.hostile = false; n.vel.set(0, 0, 0); n.deadT = 0; n.home.set(x, 0, z); n.wander.set(x, 0, z); n.wanderT = n.t + 99;
    n.mesh.traverse?.(o => { if (o.material) o.material.opacity = 1; });
    return true;
  },
  get npcs() { return npcs; },
  get buildings() { return buildings; },
  get treeSpots() { return treeSpots; },
  get physReady() { return physReady; },
  get player() { return player; },
  get actor() { return actor; },
  look(x, z, yaw, pitch, y) {
    state.freecam = true;
    state.pos.set(x, surfaceY(x, z), z);
    state.vel.set(0, 0, 0);
    state.yaw = yaw; state.pitch = pitch ?? -0.05;
    camera.position.set(x, y ?? state.pos.y + EYE, z);
    camera.rotation.set(state.pitch, state.yaw, 0, 'YXZ');
  },
  // park the camera behind the player facing a world point, then swing
  // aimAt/teleport must move the Rapier capsule too: state.pos alone is only
  // read, and the controller's answer would snap the player straight back.
  teleport(x, z, y = surfaceY(x, z)) {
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
  fpTune: FP_TUNE,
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
      const open = missionUnlocked(c, story.done);   // 解锁限制暂时关掉（story.js ALL_UNLOCKED），已完成的也能重玩
      const row = document.createElement('div');
      row.className = 'row' + (done ? ' done' : '') + (open ? ' open' : '');
      row.innerHTML = `<span class="num">${c.id.slice(1)}</span>`
        + `<span class="ttl">${c.title}</span>`
        + `<span class="meta">${done ? '已完成 · 重玩'
            : open ? `主角 ${HEROES[c.hero] ? HEROES[c.hero].name : '—'}`
            : '未解锁'}</span>`;
      if (c.prologue) {
        // 序章随时可以重玩（不管完成没有）
        row.className = 'row open' + (done ? ' done' : '');
        row.querySelector('.meta').textContent = done ? '已完成 · 重玩' : '主角 十一';
        row.addEventListener('click', () => { closeChapters(); if (!started) { started = true; startEl.classList.add('hidden'); state.running = true; } startPrologue(); });
      } else if (open) {
        row.addEventListener('click', () => {
          closeChapters();
          // 有独立关卡的任务直接进关卡（不用再走到地图标记处）
          if (hasLevel(c.id)) { if (!started) { started = true; startEl.classList.add('hidden'); state.running = true; } startAct1(c.id); return; }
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

// =========================================================================
//  动作菜单（按 R）：南希的动捕动作，数字键或点击选择
// =========================================================================
let actionMenuEl = null;
function actionMenuOpen() { return !!actionMenuEl && actionMenuEl.classList.contains('on'); }
function buildActionMenu() {
  const st = document.createElement('style');
  st.textContent =
    '#actionMenu{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:50;display:none;'
    + 'min-width:260px;padding:14px 16px 10px;border-radius:10px;background:rgba(6,9,13,.88);'
    + 'border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);color:#e8edf2;'
    + 'font:14px/1.5 "Microsoft YaHei",system-ui,sans-serif;user-select:none}'
    + '#actionMenu.on{display:block}'
    + '#actionMenu h3{margin:0 0 8px;font-size:15px;letter-spacing:2px;color:#ffd37a}'
    + '#actionMenu .row{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:6px;cursor:pointer}'
    + '#actionMenu .row:hover{background:rgba(255,255,255,.09)}'
    + '#actionMenu .row.off{opacity:.35;cursor:default}'
    + '#actionMenu kbd{display:inline-block;min-width:20px;text-align:center;padding:1px 5px;border-radius:4px;'
    + 'background:rgba(255,255,255,.12);font:12px/1.4 monospace}'
    + '#actionMenu .tip{margin-top:6px;font-size:12px;color:#8fa3b3}';
  document.head.appendChild(st);
  actionMenuEl = document.createElement('div');
  actionMenuEl.id = 'actionMenu';
  document.body.appendChild(actionMenuEl);
}
function openActionMenu() {
  if (story.busy) return;
  if (!actor || !actor.motion) {
    log('这个角色的动作没载入成功');
    return;
  }
  if (!actionMenuEl) buildActionMenu();
  const acts = actor.motion.actions;
  actionMenuEl.innerHTML = '<h3>选择动作</h3>' + acts.map((a, i) =>
    `<div class="row${a.ok ? '' : ' off'}" data-i="${i}"><kbd>${i + 1}</kbd><span>${a.name}</span></div>`).join('')
    + '<div class="tip">数字键 / 点击选择 · Q 或 Esc 关闭 · 走动会打断动作</div>';
  actionMenuEl.querySelectorAll('.row').forEach(r => r.addEventListener('click', ev => {
    ev.stopPropagation();
    playAction(+r.dataset.i);
  }));
  actionMenuEl.classList.add('on');
  document.exitPointerLock?.();
}
function closeActionMenu() {
  if (!actionMenuOpen()) return;
  actionMenuEl.classList.remove('on');
  if (state.running) lockPointer();
}
function playAction(i) {
  const def = HERO_ACTIONS[i];
  closeActionMenu();
  if (!def || !actor || !actor.motion) return;
  if (actor.motion.play(def.id)) log(`动作：${def.name}`);
  else log(`动作「${def.name}」没载入成功`, 'err');
}

// ---- R：选人菜单（直接点名换成谁，不用 Tab 一个个轮）----
let heroMenuEl = null;
function heroMenuOpen() { return !!heroMenuEl && heroMenuEl.classList.contains('on'); }
function openHeroMenu() {
  if (story.busy || player.down) return;
  closeActionMenu();
  if (!heroMenuEl) {
    if (!actionMenuEl) buildActionMenu();          // 复用动作菜单的样式
    const st = document.createElement('style');
    st.textContent = '#heroMenu{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:50;display:none;'
      + 'min-width:340px;padding:14px 16px 10px;border-radius:10px;background:rgba(6,9,13,.9);'
      + 'border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);color:#e8edf2;'
      + 'font:14px/1.5 "Microsoft YaHei",system-ui,sans-serif;user-select:none}'
      + '#heroMenu.on{display:block}'
      + '#heroMenu h3{margin:0 0 8px;font-size:15px;letter-spacing:2px;color:#ffd37a}'
      + '#heroMenu .row{display:flex;align-items:flex-start;gap:10px;padding:7px 8px;border-radius:6px;cursor:pointer}'
      + '#heroMenu .row:hover{background:rgba(255,255,255,.09)}'
      + '#heroMenu .row.cur{background:rgba(255,211,122,.12);cursor:default}'
      + '#heroMenu .nm{font-weight:600}#heroMenu .bl{font-size:12px;color:#8fa3b3}'
      + '#heroMenu kbd{display:inline-block;min-width:20px;text-align:center;padding:1px 5px;margin-top:2px;border-radius:4px;'
      + 'background:rgba(255,255,255,.12);font:12px/1.4 monospace}'
      + '#heroMenu .tip{margin-top:6px;font-size:12px;color:#8fa3b3}';
    document.head.appendChild(st);
    heroMenuEl = document.createElement('div');
    heroMenuEl.id = 'heroMenu';
    document.body.appendChild(heroMenuEl);
  }
  heroMenuEl.innerHTML = '<h3>选择角色</h3>' + HERO_ORDER.map((k, i) => {
    const h = HEROES[k], cur = actor && actor.hero === k;
    return `<div class="row${cur ? ' cur' : ''}" data-i="${i}"><kbd>${i + 1}</kbd><div>`
      + `<div class="nm" style="color:${h.color || '#fff'}">${h.full}${cur ? '（当前）' : ''}</div><div class="bl">${h.blurb}</div></div></div>`;
  }).join('') + '<div class="tip">数字键 / 点击选择 · R 或 Esc 关闭 · Tab / Alt 依次轮换</div>';
  heroMenuEl.querySelectorAll('.row').forEach(r => r.addEventListener('click', ev => { ev.stopPropagation(); pickHero(+r.dataset.i); }));
  heroMenuEl.classList.add('on');
  document.exitPointerLock?.();
}
function closeHeroMenu() {
  if (!heroMenuOpen()) return;
  heroMenuEl.classList.remove('on');
  if (state.running) lockPointer();
}
function pickHero(i) {
  const k = HERO_ORDER[i];
  closeHeroMenu();
  if (!k) return;
  if (actor && actor.hero === k) { log(`已经是${HEROES[k].full}了`); return; }
  switchHero(k);
}

// 单击 Ctrl（按下再松开，中间没按别的键、没点鼠标）切换第一 / 第三人称，和 G 一样。
// 必须是“单击”：Ctrl+W 之类的组合键不能误触发。
let ctrlTap = false;
addEventListener('keydown', e => {
  if (e.key === 'Control') { if (!e.repeat) ctrlTap = true; return; }
  ctrlTap = false;
}, true);
addEventListener('mousedown', () => { ctrlTap = false; }, true);
addEventListener('keyup', e => {
  if (e.key !== 'Control') return;
  const tap = ctrlTap;
  ctrlTap = false;
  if (!tap || !state.running || story.busy || mapOpen || player.down) return;
  if (pro && pro.active) return;
  if (chaptersEl.classList.contains('on') || actionMenuOpen() || heroMenuOpen()) return;
  toggleView();
}, true);

// 单击 Alt（按下再松开，中间没按别的键）切换主角，和 Tab 一样。判断“单击”
// 是为了 Alt+Tab 切窗口时不误触发。任务选择用屏幕上的「章节选择」按钮。
let altTap = false;
addEventListener('keydown', e => {
  if (e.key === 'Alt') {
    e.preventDefault();               // 别让浏览器把焦点挪到它的菜单栏
    if (!e.repeat) altTap = true;
    return;
  }
  altTap = false;                     // Alt 按住期间按了别的键：是组合键，不算单击
}, true);
addEventListener('keyup', e => {
  if (e.key !== 'Alt') return;
  e.preventDefault();
  const tap = altTap;
  altTap = false;
  if (!tap || !state.running || story.busy || mapOpen) return;
  if (pro && pro.active) return;
  if (chaptersEl.classList.contains('on') || actionMenuOpen() || heroMenuOpen()) return;
  cycleHero();
}, true);
// 窗口失焦（比如 Alt+Tab 切出去）时收不到 keyup：清掉所有按住的键，
// 否则回来时角色会一直自己往前走
addEventListener('blur', () => {
  altTap = false; ctrlTap = false;
  for (const k in keys) keys[k] = false;
});

boot().then(async () => {
  applyPalette(DAY);
  refreshObjective();
  // default waypoint: the next unfinished chapter, so a fresh player has a
  // direction without opening the map first
  const nc = nextMission(story.done);
  if (nc && !story.marker) {
    story.marker = { x: nc.marker.x, z: nc.marker.z, label: nc.marker.label, missionId: nc.id };
    refreshObjective();
  }
  const qs = new URLSearchParams(location.search);
  // 新游戏 / 直接进序章、第一幕：霍金斯一帧都不画（不然第一帧会同步编译几百个着色器，卡死十几秒）
  const direct = qs.get('act1') || qs.get('prologue') === '1';
  willSkipWorld = !!direct || (!DEV && !story.done.has('m00') && story.done.size === 0 && qs.get('autostart') !== '1');
  if (!willSkipWorld) {
    statusEl.textContent = '编译着色器…';
    await warmShaders(renderer, scene, camera, { label: 'hawkins', timeout: 40000 });
    statusEl.textContent = '就绪 — 点击开始';
  }
  bootReady = true;
  // ?prologue=1 直接进序章（&from=trial / corridor / outside / slope 从检查点开始）
  if (qs.get('act1')) { started = true; startEl.classList.add('hidden'); state.running = true; startAct1(qs.get('act1'), qs.get('from') || undefined); }
  else if (qs.get('prologue') === '1') { started = true; startEl.classList.add('hidden'); state.running = true; startPrologue(qs.get('from') || 'intro'); }
  else if (pendingPrologue) startPrologue(pendingPrologue);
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

// deploy marker: prologue voice build c8674af
