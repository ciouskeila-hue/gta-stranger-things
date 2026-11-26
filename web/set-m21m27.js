// set-m21m27.js — 第五幕前段 m21–m27 的布景（C 批次）
//   每关一个独立的小场景（Stage，局部坐标），只做剧本里写到、玩家看得见的东西：
//   m21 实验室地下三层：带移动警示灯的楼梯（两段）、工程标识、B3 走廊、耐压望孔、主门室（机械锁环 + 金属爪 + 红色裂边，
//       裂口里是另一侧同位置的走廊）、技术员的检尺台、旧检修回路图柜、红区遮板、货梯与档案工作台、横向巡逻廊
//   m22 主楼货梯厅：货箱、卷帘（腰高）、外梯门、推车、档案台、收容走廊与 B 隔间；警局调度桌（远处另一块）
//   m23 惠勒家地下室（复用 m01 的 basement.glb 壳）+ 实验室主楼：维修口、洗衣标牌背面、A/B/C 油漆柱、收容大厅、
//       洗衣车、轻栅、内门、收容走廊、B 隔间
//   m24 同一座主楼：B 隔间（滑闩、门窗）、维修道（两个观察口、维修梯绕路）、维修铃出口、室外泄压口
//   m25 霍金斯警局（act1-set 的 buildStation）：霍普办公室桌上的三件证据、私人页、县方签收托盘、调查图
//   m26 惠勒家地下室：落地门锁和半开止挡、床位与小桌、水 / 毯子 / 华夫饼、白骰、接线盖板（旧检修印记）、窗井
//   m27 体育馆器材间（和 m17 同一间：静水盆、收音机、旧回路牌）+ 乔伊斯的备用灯 + 颠倒侧器材间下层（感知画面）
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from './vendor/addons/environments/RoomEnvironment.js';
import { Stage, roundedBox, canvas, speckle, grime, signTexture, wallTextures, wainscotTexture, floorTextures, concreteTextures, groundTexture } from './prologue-set.js';
import { makeLightRig } from './levelkit.js';
import { addProp, resolveProps } from './props.js';
import { buildStation } from './act1-set.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const MSM = o => new THREE.MeshStandardMaterial(o);
const TAU = Math.PI * 2;
let seed = 2127;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const HAND = '"Segoe Print","Bradley Hand","Comic Sans MS",cursive';
const TYPE = '"Courier New",Courier,monospace';
const CN = '"Microsoft YaHei","PingFang SC",sans-serif';

// ---------------------------------------------------------------- 各关地点（关卡逻辑和布景共用）
export const SP = {
  m21: {
    start: [1.2, 1.0], rail: 1.6, flights: [[0, -5, 0, -2.4], [-7, -12, -2.4, -4.8]], b3: -4.8,
    port: [2.15, -19.0], portLook: [13, -5.6, -20], drawing: [0.25, -16.6], gate: { x: 13, y: -5.6, z: -20, r: 1.8 },
    tech: [12.0, -19.2], chamberY: -7.8, elevator: [1.2, -26.6], bench: [0.45, -24.6], junction: -12.6,
    patrol: [[-7.0, -12.6], [1.1, -12.6]], bounds: [0.25, -26.6, 2.15, 1.9],
  },
  m22: {
    start: [3.0, 3.8], worker: [9.55, 1.35], cart: [8.9, 1.95], bench: [5.6, 7.35], elevator: [8.6, 8.0], shutter: { x: 10, z0: 3.0, z1: 5.4 },
    door: [10.3, 4.2], keys: [9.55, 4.7], cellB: [4.4, -5.2], cellDoor: [5.6, -5.2], corridor: [6.6, -1], desk: [40, 0],
    bounds: [0.3, -8.2, 13.6, 7.7],
  },
  m23: {
    base: { table: [-1.0, 0.4] },
    yard: [62.5, 3.0], mdoor: [66, 2.5], sign: [70.5, 2.5], cols: { A: [75, 1.4], B: [77.5, 1.4], C: [80, 1.4] }, colDoor: [77.5, 0.6],
    hall: { x0: 72, x1: 92, z0: -14, z1: 0 }, side: { x0: 72, x1: 92, z0: -14, z1: -11.8 },
    cart: [82.5, -4.6], gate: [90.2, -8.8], inner: [92, -8.0], cellB: [99.5, -8.6], cellDoor: [99.5, -7.15],
    bounds: [60.3, -14.8, 104.5, 5.6],
  },
  m24: {
    cellDoor: [99.5, -7.15], bolt: [99.95, -7.15], hopIn: [99.5, -5.9], passage: { z: -9.8, x0: 101, x1: 118 },
    win: [[106, -10.75], [109, -10.75]], ladder: [103.2, -9.2], exit: [118, -9.8], vent: [121.5, -9.8],
    bounds: [92.3, -14.6, 125.5, -6.0],
  },
  m25: { desk: [3.0, 2.2], map: [7.6, 3.8], tray: [5.9, 1.55], seatE: [2.55, 1.35], joyce: [8.4, 4.9], mike: [6.6, 4.9] },
  m26: { door: [4.0, 0.3], lock: [3.95, 0.75], bed: [-2.75, 2.35], table: [-1.75, 2.55], chair: [-1.55, 1.55], stairsTop: [2.4, -3.0],
    cover: [3.92, 1.55], window: [-0.2, 3.3], bounds: [-3.75, -3.15, 3.8, 3.15] },
  m27: {
    door: [1.3, 4.9], seat: [3.5, 1.85], basin: [3.5, 2.6], radio: [3.02, 2.0], die: [3.95, 2.05], joyce: [4.9, 3.4], mike: [2.25, 1.35],
    panel: [5.6, 5.3], lamp: [5.1, 5.15], vision: [40, 0], bounds: [0.3, 0.3, 6.7, 5.2],
  },
};

// ---------------------------------------------------------------- 小工具
function ctex(w, h, draw, srgb = true) { const c = canvas(w, h), g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function rep(t, x, y) { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(x, y); c.needsUpdate = true; return c; }
function tube(a, b, r, mat, seg = 8) {
  const d = b.clone().sub(a), L = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, seg), mat);
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize());
  m.castShadow = true; m.receiveShadow = true; return m;
}
function fixture(S, pos, o = {}) {
  const lensM = MSM({ color: o.shadeCol || 0x1a1a14, emissive: o.color || 0xffd8a0, emissiveIntensity: 1, roughness: 0.6, side: THREE.DoubleSide });
  const lens = new THREE.Mesh(o.geo || new THREE.SphereGeometry(0.06, 12, 8), lensM); lens.position.copy(pos); lens.castShadow = false; (o.parent || S.scene).add(lens);
  lens.userData.dyn = true;
  const f = { pos: pos.clone(), color: o.color || 0xffd8a0, I: o.I ?? 2, power: 1, lens, lensE: o.lensE ?? 4, r: 0.06, angle: o.angle, spotUp: o.spotUp ?? 0.02, dir: o.dir, dist: o.dist, flicker: !!o.flicker, zone: o.zone, keyGain: o.keyGain };
  if (o.out) S.outdoorFix.push(f); else S.fixtures.push(f);
  return f;
}
function plane(S, w, d, mat, x, y, z, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, y, z); m.receiveShadow = true; S.scene.add(m); return m;
}
function ceilPlane(S, w, d, mat, x, y, z) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = Math.PI / 2; m.position.set(x, y, z); S.scene.add(m); return m; }
function decal(S, w, h, map, x, y, z, ry = 0, o = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), MSM({ map, roughness: 0.85, emissive: o.glow ? 0xffffff : 0x000000, emissiveMap: o.glow ? map : null, emissiveIntensity: o.glow || 0, side: o.double ? THREE.DoubleSide : THREE.FrontSide, transparent: !!o.alpha, depthWrite: !o.alpha }));
  m.position.set(x, y, z); m.rotation.y = ry; (o.parent || S.scene).add(m); m.userData.dyn = true; return m;
}
// 竖墙（平面，单面朝 n 方向）：从 (x0,z0) 到 (x1,z1)，y0..y1
function wallPlane(S, x0, z0, x1, z1, y0, y1, mat, solid = true, t = 0.12) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const g = new THREE.BoxGeometry(len, y1 - y0, t);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 1.6, uv.getY(i) * (y1 - y0) / 1.6);
  const m = new THREE.Mesh(g, mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
  m.castShadow = true; m.receiveShadow = true; S.scene.add(m);
  if (solid) S.solids.push([Math.min(x0, x1) - t / 2, Math.min(z0, z1) - t / 2, Math.max(x0, x1) + t / 2, Math.max(z0, z1) + t / 2]);
  return m;
}
function paperTex(lines, { w = 512, h = 384, bg = '#f2eddf', ink = '#1e2a52', title = null, red = [], font = 22 } = {}) {
  return ctex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(80,120,190,.22)'; g.lineWidth = 1; for (let y = 64; y < h; y += 30) { g.beginPath(); g.moveTo(10, y); g.lineTo(w - 10, y); g.stroke(); }
    let y = 40;
    if (title) { g.fillStyle = '#222'; g.font = `bold 26px ${TYPE}`; g.fillText(title, 16, y); y += 36; }
    lines.forEach((ln, i) => { g.fillStyle = red.includes(i) ? '#b0231a' : ink; g.font = `${font}px ${CN}`; g.fillText(ln, 18, y + i * 30); });
    speckle(g, w, h, 500, 0.06, '80,70,50'); grime(g, w, h, 0.05);
  });
}
function stencilTex(lines, col = '#e8b820', bg = 'rgba(0,0,0,0)') {
  return ctex(512, 192, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = col; g.font = `bold 64px ${TYPE}`; g.fillText(lines[0], 18, 82);
    if (lines[1]) { g.font = `bold 40px ${CN}`; g.fillText(lines[1], 22, 150); }
    g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.6})`; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 6, 1 + rnd() * 3); }
    g.globalCompositeOperation = 'source-over';
  });
}
function mats() {
  const wt = wallTextures(), ft = floorTextures(), ct = concreteTextures(), ct2 = concreteTextures([92, 96, 92]);
  return {
    wall: MSM({ map: wt.map, normalMap: wt.normalMap, roughness: 0.85 }),
    wainscot: MSM({ map: wainscotTexture(), roughness: 0.7 }),
    floor: MSM({ map: rep(ft.map, 6, 2), roughnessMap: rep(ft.roughnessMap, 6, 2), roughness: 0.55 }),
    conc: MSM({ map: rep(ct.map, 3, 2), normalMap: rep(ct.normalMap, 3, 2), roughness: 0.92 }),
    concDark: MSM({ map: rep(ct2.map, 3, 2), normalMap: rep(ct2.normalMap, 3, 2), roughness: 0.9, color: 0x9aa0a0 }),
    ctex: ct,
    metal: MSM({ color: 0x8c918e, roughness: 0.38, metalness: 0.75 }),
    steel: MSM({ color: 0xb8bcbc, roughness: 0.22, metalness: 0.9 }),
    darkSteel: MSM({ color: 0x3a3e3e, roughness: 0.42, metalness: 0.8 }),
    dark: MSM({ color: 0x1c1d1e, roughness: 0.6 }),
    wood: MSM({ color: 0x6a4a2c, roughness: 0.7 }),
    paper: MSM({ color: 0xefe9d8, roughness: 0.95 }),
    kraft: MSM({ color: 0xa8865a, roughness: 0.85 }),
    red: MSM({ color: 0x9a1c16, roughness: 0.5 }),
    yellow: MSM({ color: 0xe2b322, roughness: 0.55 }),
    green: MSM({ color: 0x3e5a48, roughness: 0.5, metalness: 0.3 }),
    labWall: MSM({ color: 0xc9cfc6, roughness: 0.8 }),
    labTile: MSM({ color: 0x8c948c, roughness: 0.45 }),
    glass: MSM({ color: 0x9fb4bc, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false }),
    tube: MSM({ color: 0xffffff, emissive: 0xeef4ea, emissiveIntensity: 1, roughness: 0.4 }),
    cloth: MSM({ color: 0x5a6a7a, roughness: 0.95 }),
  };
}
function envMap(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  roomEnv.traverse(o => { if (o.material) { const m = o.material; if (m.color) m.color.multiplyScalar(0.22); if (m.emissive) m.emissive.multiplyScalar(0.45); } });
  const t = pm.fromScene(roomEnv, 0.04).texture; pm.dispose(); return t;
}
function base(renderer, o) {
  seed = o.seed || 2127;
  const S = new Stage(renderer), scene = S.scene;
  scene.background = new THREE.Color(o.bg ?? 0x05070a); scene.fog = new THREE.FogExp2(o.fog ?? 0x0b0e10, o.fogD ?? 0.03);
  S.outdoorFix = []; S.fixtures = [];
  S.lights = makeLightRig(scene, { shadowSize: 1024, torch: !!o.torch });
  const M = mats(); S.M = M;
  S.mats.wall = M.wall; S.mats.wainscot = M.wainscot; S.mats.metalLight = M.metal; S.mats.tube = M.tube;
  const env = envMap(renderer); S.envIn = env; S.envOut = env; scene.environment = env;
  S.indoor = o.indoor || (() => true); S.zoneOf = o.zoneOf || (() => 'a'); S.ceilingAt = o.ceil || (() => 3);
  S.bounds = o.bounds; S.bakeRegion = null; S.groundY = o.groundY || (() => 0);
  S.ambIn = o.ambIn || { hemi: 0.2, sky: 0xc9d2cc, gnd: 0x55594f, moon: 0, fog: [0x0b0e10, 0.012] };
  S.ambOut = o.ambOut || { hemi: 0.06, sky: 0x4e5c6c, gnd: 0x16181a, moon: 0.08, fog: [0x0b1016, 0.035] };
  S.propsReady = Promise.resolve();
  S.anim = [];
  S.update = (dt, cam) => { for (const f of S.anim) f(dt, cam); };
  return S;
}
const dyn = o => { o.userData.dyn = true; o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); return o; };

// 三斜纹臂章（实验室外勤；和白车同样的三道斜纹）
export function stripeBand() {
  const g = new THREE.Group();
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.07, 14, 1, true), MSM({ color: 0x15171c, roughness: 0.8, side: THREE.DoubleSide }));
  g.add(band);
  const sm = MSM({ color: 0xc8ccd0, roughness: 0.5, emissive: 0x202428 });
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.075, 0.004), sm); s.position.set(-0.02 + i * 0.02, 0, 0.061); s.rotation.z = 0.6; g.add(s); }
  return g;
}
// 照相机（霍普）/ 手电 / 防水袋 / 钥匙串 / 白骰 等手持小件
export function makeCamera() { const g = new THREE.Group(); g.add(new THREE.Mesh(roundedBox(0.13, 0.08, 0.06, 0.01), MSM({ color: 0x1a1a1a, roughness: 0.5 }))); const l = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.05, 16), MSM({ color: 0x222, roughness: 0.3, metalness: 0.6 })); l.rotation.x = Math.PI / 2; l.position.set(0.02, 0, 0.05); g.add(l); return g; }
export function makeBag() { const g = new THREE.Group(); const b = new THREE.Mesh(roundedBox(0.3, 0.36, 0.07, 0.025), MSM({ color: 0x2a4a5a, roughness: 0.35, metalness: 0.05 })); g.add(b); const s = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.075), MSM({ color: 0x182a32, roughness: 0.5 })); s.position.y = 0.15; g.add(s); return g; }
export function makeKeys() { const g = new THREE.Group(); const r = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.004, 6, 16), MSM({ color: 0xc8c0a0, roughness: 0.25, metalness: 0.9, emissive: 0x302810 })); g.add(r); for (let i = 0; i < 3; i++) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.055, 0.002), r.material); k.position.set(-0.012 + i * 0.012, -0.04, 0); k.rotation.z = (i - 1) * 0.3; g.add(k); } return g; }

// =====================================================================
//  m21 · 实验室地下三层 00:05
//   楼梯沿 −z 往下：第一段 z 0 → −5（y 0 → −2.4），平台 z −5..−7，第二段 z −7 → −12（y −2.4 → −4.8）；
//   B3 走廊 z −12..−26.8（x 0..2.4），东墙 z −19 有耐压望孔；望孔外是主门室（地面 y −7.8，锁环嵌在 x = 13 的墙上），
//   锁环里看得见另一侧同位置的走廊（x 13..24，颠倒侧：灰蓝、浮尘）。西墙 z −12.6 有横向巡逻廊口；走廊南端是主楼货梯和档案台。
// =====================================================================
function m21Y(x, z) {
  const P = SP.m21;
  if (x > 2.4) return P.chamberY;
  if (z > 0) return 0;
  if (z > -5) return -2.4 * (-z / 5);
  if (z > -7) return -2.4;
  if (z > -12) return -2.4 - 2.4 * ((-z - 7) / 5);
  return P.b3;
}
function buildM21(renderer) {
  const P = SP.m21;
  const S = base(renderer, { seed: 2121, bounds: [-7.6, -26.6, 2.15, 1.9], fog: 0x070a0b, fogD: 0.045, groundY: m21Y, torch: true,
    indoor: () => true, ceil: (x, z) => m21Y(Math.min(x, 2.3), z) + 2.7,
    ambIn: { hemi: 0.09, sky: 0xa8b4ac, gnd: 0x2a2e2a, moon: 0, fog: [0x070a0b, 0.04] } });
  const M = S.M, sc = S.scene;
  const concM = MSM({ map: rep(M.ctex.map, 4, 2), normalMap: rep(M.ctex.normalMap, 4, 2), roughness: 0.9, color: 0xb4b8b0 });
  const wallM = MSM({ map: rep(M.ctex.map, 6, 1.5), normalMap: rep(M.ctex.normalMap, 6, 1.5), roughness: 0.92, color: 0xa8aea6 });
  // ---- 楼梯：两段斜面 + 踏步条 + 平台
  const ramp = (z0, z1, y0, y1) => {
    const len = Math.hypot(z0 - z1, y0 - y1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, len), concM); m.rotation.x = -Math.PI / 2 + Math.atan2(y0 - y1, z0 - z1) * -1;
    m.rotation.set(-Math.PI / 2 - Math.atan2(y0 - y1, z0 - z1), 0, 0); m.position.set(1.2, (y0 + y1) / 2, (z0 + z1) / 2); m.receiveShadow = true; sc.add(m);
    const n = 14; for (let i = 0; i < n; i++) { const z = z0 + (z1 - z0) * (i + 0.5) / n, y = y0 + (y1 - y0) * (i + 0.5) / n; S.box(2.36, 0.18, 0.34, concM, 1.2, y - 0.06, z, { cast: false }); S.box(2.3, 0.015, 0.04, M.yellow, 1.2, y + 0.035, z + 0.15, { cast: false }); }
  };
  ramp(0, -5, 0, -2.4); ramp(-7, -12, -2.4, -4.8);
  plane(S, 2.4, 3.2, concM, 1.2, 0.001, 1.4); plane(S, 2.4, 2, concM, 1.2, -2.4, -6); plane(S, 2.4, 14.8, concM, 1.2, P.b3 + 0.001, -19.4);
  // 墙：西墙（x = 0，巡逻廊口 z −11.8..−13.4）、东墙（x = 2.4，望孔 z −19）
  const wy = (z) => m21Y(1, z);
  for (const [z0, z1] of [[1.9, -5], [-5, -7], [-7, -11.8]]) { const ya = Math.min(wy(z0), wy(z1)) - 0.2, yb = Math.max(wy(z0), wy(z1)) + 2.75; wallPlane(S, 0, z0, 0, z1, ya, yb, wallM); wallPlane(S, 2.4, z0, 2.4, z1, ya, yb, wallM); }
  wallPlane(S, 0, -13.4, 0, -26.8, P.b3, P.b3 + 2.7, wallM);
  wallPlane(S, 2.4, -11.8, 2.4, -18.4, P.b3, P.b3 + 2.7, wallM); wallPlane(S, 2.4, -19.6, 2.4, -26.8, P.b3, P.b3 + 2.7, wallM);
  wallPlane(S, 2.4, -18.4, 2.4, -19.6, P.b3, P.b3 + 1.15, wallM, false); wallPlane(S, 2.4, -18.4, 2.4, -19.6, P.b3 + 1.95, P.b3 + 2.7, wallM, false);
  S.solids.push([2.34, -19.6, 2.46, -18.4]);
  wallPlane(S, -0.1, 1.95, 2.5, 1.95, -0.2, 2.8, wallM); wallPlane(S, -0.1, -26.85, 2.5, -26.85, P.b3, P.b3 + 2.7, wallM);
  // 天花（跟着台阶）
  for (const [z0, z1, y0, y1] of [[1.95, 0, 2.7, 2.7], [0, -5, 2.7, 0.3], [-5, -7, 0.3, 0.3], [-7, -12, 0.3, -2.1], [-12, -26.85, -2.1, -2.1]]) {
    const len = Math.hypot(z0 - z1, y0 - y1); const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, len), concM);
    m.rotation.set(Math.PI / 2 - Math.atan2(y0 - y1, z0 - z1), 0, 0); m.position.set(1.2, (y0 + y1) / 2, (z0 + z1) / 2); sc.add(m);
  }
  // 翻过的栏杆（开头身后）
  sc.add(tube(V3(0.1, 1.0, P.rail), V3(2.3, 1.0, P.rail), 0.025, M.metal), tube(V3(0.1, 0.5, P.rail), V3(2.3, 0.5, P.rail), 0.02, M.metal));
  for (const x of [0.1, 1.2, 2.3]) sc.add(tube(V3(x, 0, P.rail), V3(x, 1.0, P.rail), 0.025, M.metal));
  S.solids.push([0, P.rail - 0.05, 2.4, P.rail + 0.05]);
  // 湿管（沿东墙）、扶手
  sc.add(tube(V3(2.28, 2.3, 1.9), V3(2.28, 2.3, 0), 0.07, M.darkSteel), tube(V3(2.28, 2.3, 0), V3(2.28, -0.1, -5), 0.07, M.darkSteel), tube(V3(2.28, -0.1, -5), V3(2.28, -0.1, -7), 0.07, M.darkSteel), tube(V3(2.28, -0.1, -7), V3(2.28, -2.5, -12), 0.07, M.darkSteel), tube(V3(2.28, -2.5, -12), V3(2.28, -2.5, -18), 0.07, M.darkSteel));
  for (const [a, b] of [[[0.12, 0.9, 0], [0.12, -1.5, -5]], [[0.12, -1.5, -7], [0.12, -3.9, -12]]]) sc.add(tube(V3(...a), V3(...b), 0.022, M.metal));
  // 工程标识：和排水渠同样的黄色喷漆（CKT 7-B3 ▼）
  const stT = stencilTex(['CKT 7-B3  ▼', '旧检修回路']);
  for (const [z, x, ry] of [[1.2, 0.02, Math.PI / 2], [-3.5, 2.38, -Math.PI / 2], [-6.2, 0.02, Math.PI / 2], [-10, 2.38, -Math.PI / 2], [-14.5, 0.02, Math.PI / 2], [-21.5, 0.02, Math.PI / 2]]) {
    const y = m21Y(1.2, z) + 1.25; decal(S, 0.9, 0.34, stT, x, y, z, ry, { alpha: true });
  }
  // 移动警示灯（琥珀色，转动的反光罩）：楼梯切成明暗两段
  S.beacons = [];
  for (const [z, x] of [[-0.6, 2.25], [-6.0, 0.15], [-12.2, 2.25]]) {
    const y = m21Y(1.2, z) + 2.35;
    const g = new THREE.Group(); g.position.set(x, y, z); sc.add(g); dyn(g);
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.14, 14), MSM({ color: 0x3a2000, emissive: 0xff9a20, emissiveIntensity: 2, roughness: 0.3, transparent: true, opacity: 0.85 })); g.add(dome);
    const refl = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.6, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xff9a20, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    refl.rotation.z = Math.PI / 2; refl.position.x = 0.8; refl.userData.noBlock = true;
    const piv = new THREE.Group(); piv.add(refl); g.add(piv);
    const f = fixture(S, V3(x, y - 0.12, z), { color: 0xff9a40, I: 1.6, lensE: 0, geo: new THREE.SphereGeometry(0.001, 4, 2) });
    S.beacons.push({ piv, f, dome });
  }
  // 吸顶灯（只有部分亮：楼梯一段亮一段暗）
  S.ceilLamps = [];
  for (const [z, on] of [[1.0, 1], [-3.0, 0], [-6.0, 1], [-9.5, 0], [-13.0, 1], [-16.5, 1], [-20.5, 1], [-24.5, 1]]) {
    const y = m21Y(1.2, z) + 2.62;
    const f = fixture(S, V3(1.2, y, z), { color: 0xd8e6d4, I: on ? 1.8 : 0.0, lensE: on ? 3 : 0.1, geo: new THREE.BoxGeometry(0.7, 0.05, 0.14) });
    S.ceilLamps.push(f);
  }
  // ---- 横向巡逻廊（西墙 z −11.8..−13.4，x −7.6..0）
  plane(S, 7.6, 1.6, concM, -3.8, P.b3 + 0.001, -12.6);
  wallPlane(S, -7.6, -11.8, 0, -11.8, P.b3, P.b3 + 2.7, wallM); wallPlane(S, -7.6, -13.4, 0, -13.4, P.b3, P.b3 + 2.7, wallM); wallPlane(S, -7.6, -11.8, -7.6, -13.4, P.b3, P.b3 + 2.7, wallM);
  ceilPlane(S, 7.6, 1.6, concM, -3.8, P.b3 + 2.7, -12.6);
  fixture(S, V3(-5.5, P.b3 + 2.6, -12.6), { color: 0xd8e6d4, I: 1.0, lensE: 2, geo: new THREE.BoxGeometry(0.5, 0.05, 0.12) });
  decal(S, 0.9, 0.3, signTexture([{ text: '主楼 ← 收容区', font: `bold 40px ${CN}` }], { w: 512, h: 160, bg: '#e8e4d4', fg: '#202a3a' }), -2.5, P.b3 + 1.9, -11.86, Math.PI);
  // ---- 望孔（耐压玻璃，钢圈）+ 安全栏
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 10, 32), M.darkSteel); ring.position.set(2.4, P.b3 + 1.55, P.port[1]); ring.rotation.y = Math.PI / 2; sc.add(ring);
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; const b = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 8), M.steel); b.rotation.z = Math.PI / 2; b.position.set(2.34, P.b3 + 1.55 + Math.sin(a) * 0.42, P.port[1] + Math.cos(a) * 0.42); sc.add(b); }
  const pg = new THREE.Mesh(new THREE.CircleGeometry(0.4, 32), MSM({ color: 0x8aa0a0, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.16, depthWrite: false }));
  pg.position.set(2.42, P.b3 + 1.55, P.port[1]); pg.rotation.y = -Math.PI / 2; pg.userData.noBlock = true; sc.add(pg); S.portGlass = pg;
  sc.add(tube(V3(2.05, P.b3 + 0.95, -16.5), V3(2.05, P.b3 + 0.95, -24.5), 0.025, M.yellow));
  for (const z of [-16.5, -20.5, -24.5]) sc.add(tube(V3(2.05, P.b3, z), V3(2.05, P.b3 + 0.95, z), 0.025, M.yellow));
  decal(S, 0.7, 0.24, signTexture([{ text: '观察孔 · 闪光禁用', font: `bold 34px ${CN}` }], { w: 512, h: 160, bg: '#b01e18', fg: '#fff', border: null }), 2.33, P.b3 + 2.2, P.port[1], -Math.PI / 2, { glow: 0.3 });
  // ---- 主门室（x 2.4..13，地面 y −7.8）
  const CH = P.chamberY;
  plane(S, 10.6, 16, MSM({ map: rep(M.ctex.map, 5, 6), roughness: 0.8, color: 0x80867e }), 7.7, CH, -20);
  for (const [x0, z0, x1, z1] of [[2.4, -12, 13, -12], [2.4, -28, 13, -28]]) wallPlane(S, x0, z0, x1, z1, CH, P.b3 + 2.7, wallM, false);
  wallPlane(S, 2.45, -12, 2.45, -28, CH, P.b3, wallM, false);
  ceilPlane(S, 10.6, 16, concM, 7.7, P.b3 + 2.7, -20);
  // 门墙（x = 13）：中间开圆洞（锁环）
  const G = P.gate;
  { const shape = new THREE.Shape(); shape.moveTo(-8, CH - G.y); shape.lineTo(8, CH - G.y); shape.lineTo(8, P.b3 + 2.7 - G.y); shape.lineTo(-8, P.b3 + 2.7 - G.y); shape.lineTo(-8, CH - G.y);
    const hole = new THREE.Path(); hole.absarc(0, 0, G.r + 0.05, 0, TAU, true); shape.holes.push(hole);
    const wg = new THREE.ShapeGeometry(shape, 32); const wm = new THREE.Mesh(wg, MSM({ map: rep(M.ctex.map, 4, 2), roughness: 0.85, color: 0x70766e, side: THREE.DoubleSide }));
    wm.position.set(G.x, G.y, G.z); wm.rotation.y = -Math.PI / 2; sc.add(wm); }
  // 机械锁环：粗钢圈 + 8 只金属爪（往外拉住红色裂边）
  const lock = new THREE.Group(); lock.position.set(G.x - 0.1, G.y, G.z); lock.rotation.y = Math.PI / 2; sc.add(lock); dyn(lock); S.lockRing = lock;
  lock.add(new THREE.Mesh(new THREE.TorusGeometry(G.r + 0.18, 0.2, 14, 48), M.darkSteel));
  const outer = new THREE.Mesh(new THREE.TorusGeometry(G.r + 0.45, 0.08, 10, 48), M.metal); lock.add(outer);
  S.claws = [];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU, c = new THREE.Group(); c.rotation.z = a; lock.add(c);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.16), M.steel); arm.position.y = G.r + 0.08; c.add(arm);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, 0.2), M.darkSteel); tip.position.set(0, G.r - 0.22, 0.06); tip.rotation.x = 0.4; c.add(tip);
    S.claws.push(c);
  }
  // 红色裂边（不成整圈的锯齿环，发光）+ 裂口里的雾面
  const rimG = new THREE.RingGeometry(G.r - 0.28, G.r - 0.06, 96, 3);
  { const p = rimG.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), a = Math.atan2(y, x), r = Math.hypot(x, y); const j = 1 + Math.sin(a * 13) * 0.03 + Math.sin(a * 31 + 1) * 0.02 + (rnd() - 0.5) * 0.02; p.setXY(i, Math.cos(a) * r * j, Math.sin(a) * r * j); } }
  const rimM = new THREE.MeshBasicMaterial({ color: 0xff2a14, transparent: true, opacity: 0.95, side: THREE.DoubleSide, toneMapped: false });
  const rim = new THREE.Mesh(rimG, rimM); rim.position.z = 0.02; lock.add(rim); S.rim = rim; rim.userData.noBlock = true;
  const haze = new THREE.Mesh(new THREE.CircleGeometry(G.r - 0.06, 48), new THREE.MeshBasicMaterial({ color: 0x8090a0, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }));
  haze.position.z = -0.02; haze.userData.noBlock = true; lock.add(haze);
  fixture(S, V3(G.x - 0.5, G.y, G.z), { color: 0xff3a20, I: 3.2, lensE: 0, geo: new THREE.SphereGeometry(0.001, 4, 2), zone: 'a' });
  // 锁环铭牌（拍照 / 对图纸用）
  const plateT = signTexture([{ text: 'HNL · B3 主门锁环', font: `bold 34px ${CN}` }, { text: 'CKT 7-B3 / 0419', font: `bold 34px ${TYPE}` }], { w: 512, h: 160, bg: '#d8d2b8', fg: '#2a2a22' });
  S.gatePlate = decal(S, 1.1, 0.34, plateT, G.x - 0.06, G.y - G.r - 0.85, G.z, -Math.PI / 2, { glow: 0.25 });
  // 技术员的平台、检尺、控制台（门墙前）
  S.box(2.4, 0.08, 3.6, M.darkSteel, G.x - 1.4, CH + 1.15, G.z, { cast: false });
  for (const [dx, dz] of [[-1.1, -1.7], [-1.1, 1.7], [1.1, -1.7], [1.1, 1.7]]) sc.add(tube(V3(G.x - 1.4 + dx, CH, G.z + dz), V3(G.x - 1.4 + dx, CH + 1.15, G.z + dz), 0.03, M.metal));
  sc.add(tube(V3(G.x - 2.55, CH + 2.15, G.z - 1.8), V3(G.x - 2.55, CH + 2.15, G.z + 1.8), 0.025, M.yellow));
  S.techFloor = CH + 1.19;
  const ruler = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.03, 0.05), MSM({ map: ctex(256, 16, (g, w, h) => { g.fillStyle = '#e8d070'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; for (let x = 4; x < w; x += 9) g.fillRect(x, 0, 1, x % 45 === 4 ? 10 : 5); g.fillStyle = '#b02010'; g.fillRect(0, 0, 18, h); }), roughness: 0.6 }));
  ruler.geometry.translate(0.7, 0, 0); dyn(ruler); sc.add(ruler); S.ruler = ruler;
  const flakeG = new THREE.BufferGeometry(); const fp = new Float32Array(30 * 3); for (let i = 0; i < 30; i++) fp.set([(rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06], i * 3); flakeG.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  const flakes = new THREE.Points(flakeG, new THREE.PointsMaterial({ color: 0x9a9a98, size: 0.02, transparent: true, opacity: 0 })); flakes.position.x = 1.38; ruler.add(flakes); S.flakes = flakes;
  S.box(1.2, 1.0, 0.6, M.green, G.x - 3.6, CH + 0.5, G.z + 3.2, { cast: false });
  fixture(S, V3(G.x - 3.6, CH + 1.4, G.z + 3.2), { color: 0x9ad0a0, I: 0.6, lensE: 2, geo: new THREE.BoxGeometry(0.5, 0.2, 0.02) });
  // 门室顶上的工作灯（照亮锁环）
  for (const z of [G.z - 4, G.z + 4]) fixture(S, V3(G.x - 2.5, P.b3 + 2.4, z), { color: 0xe0e8f0, I: 4.0, lensE: 3, geo: new THREE.BoxGeometry(0.6, 0.06, 0.2), dir: V3(1, -0.6, 0), angle: 0.9 });
  // 红区遮板（值班员拉下）：门室北侧控制间窗
  S.box(3.0, 1.2, 0.08, M.glass, 7.5, CH + 2.4, -27.9, { cast: false });
  const shutter = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.25, 0.05), MSM({ color: 0x8a2a20, roughness: 0.55, metalness: 0.4 })); shutter.position.set(7.5, CH + 3.65, -27.82); sc.add(dyn(shutter)); S.redShutter = shutter;
  decal(S, 1.4, 0.3, signTexture([{ text: '红区 · RED ZONE', font: `bold 40px ${CN}` }], { w: 512, h: 128, bg: '#b01e18', fg: '#fff', border: null }), 7.5, CH + 3.3, -27.8, 0, { glow: 0.4 });
  // ---- 另一侧同位置的走廊（裂口里）：灰蓝、有浮尘、墙上挂着灰色的絮
  const ud = new THREE.Group(); sc.add(ud); S.upside = ud;
  const udM = MSM({ color: 0x3a4650, roughness: 0.95, emissive: 0x0a1218, emissiveIntensity: 1 });
  for (const [x0, z0, x1, z1] of [[13.1, G.z - 1.9, 24, G.z - 1.9], [13.1, G.z + 1.9, 24, G.z + 1.9], [24, G.z - 1.9, 24, G.z + 1.9]]) { const w = wallPlane(S, x0, z0, x1, z1, G.y - 1.9, G.y + 1.9, udM, false); ud.add(w); }
  { const f = new THREE.Mesh(new THREE.PlaneGeometry(11, 3.8), udM); f.rotation.x = -Math.PI / 2; f.position.set(18.5, G.y - 1.85, G.z); ud.add(f); const c = f.clone(); c.rotation.x = Math.PI / 2; c.position.y = G.y + 1.9; ud.add(c); }
  // 颠倒侧那头也有一圈锁环的影子（同位置）+ 一盏冷光
  const udRing = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.12, 8, 32), MSM({ color: 0x2a3036, roughness: 0.9 })); udRing.position.set(23.9, G.y, G.z); udRing.rotation.y = Math.PI / 2; ud.add(udRing);
  for (let i = 0; i < 14; i++) { const v = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.05, 1 + rnd() * 1.6, 5), MSM({ color: 0x20262a, roughness: 1 })); v.position.set(14 + rnd() * 9.5, G.y + 1.9 - 0.6, G.z + (rnd() < 0.5 ? -1.8 : 1.8)); v.rotation.z = (rnd() - 0.5) * 0.4; ud.add(v); }
  fixture(S, V3(20, G.y + 1.4, G.z), { color: 0x7890b0, I: 1.8, lensE: 0, geo: new THREE.SphereGeometry(0.001, 4, 2) });
  const sporeG = new THREE.BufferGeometry(), sn = 220, spp = new Float32Array(sn * 3);
  for (let i = 0; i < sn; i++) spp.set([13.3 + rnd() * 10.5, G.y - 1.8 + rnd() * 3.6, G.z - 1.8 + rnd() * 3.6], i * 3);
  sporeG.setAttribute('position', new THREE.BufferAttribute(spp, 3));
  const spores = new THREE.Points(sporeG, new THREE.PointsMaterial({ color: 0xc8d0d8, size: 0.03, transparent: true, opacity: 0.7, depthWrite: false })); spores.frustumCulled = false; spores.userData.noBlock = true; ud.add(spores);
  S.anim.push(dt => { const p = sporeG.attributes.position; for (let i = 0; i < sn; i++) { let y = p.getY(i) + dt * 0.05; if (y > G.y + 1.8) y = G.y - 1.8; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(i + y * 3) * dt * 0.02); } p.needsUpdate = true; });
  // 掠过的东西（21D）：一个瘦长的黑影，只在裂口里一闪
  const shade = new THREE.Group(); const sm = MSM({ color: 0x050505, roughness: 1 });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.3, 8), sm); torso.position.y = 1.3; shade.add(torso);
  const hd = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), sm); hd.scale.set(1, 1.3, 1); hd.position.y = 2.1; shade.add(hd);
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.3, 6), sm); l.position.set(0, 0.6, s * 0.14); shade.add(l); const a = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.4, 6), sm); a.position.set(0.05, 1.2, s * 0.3); a.rotation.x = s * 0.25; shade.add(a); }
  shade.position.set(19, G.y - 1.85, G.z - 6); shade.visible = false; ud.add(shade); S.shadeFig = shade;
  // ---- 旧检修回路图柜（西墙，望孔对面）
  const cab = new THREE.Group(); cab.position.set(0.08, P.b3, P.drawing[1]); sc.add(cab);
  S.box(0.14, 1.1, 1.2, M.green, 0.07, 1.55, 0, { parent: cab });
  const drawT = ctex(768, 512, (g, w, h) => {
    g.fillStyle = '#20345a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d8e4f0'; g.fillStyle = '#d8e4f0'; g.lineWidth = 3;
    g.font = `bold 28px ${CN}`; g.fillText('HNL 旧检修回路 · 总图（1979 修订）', 24, 44);
    g.beginPath(); g.arc(560, 260, 70, 0, TAU); g.stroke(); g.font = `20px ${TYPE}`; g.fillText('CKT 7-B3 / 0419', 488, 360);
    g.strokeRect(60, 110, 200, 90); g.strokeRect(60, 330, 200, 90); g.font = `20px ${CN}`; g.fillText('支路 A', 70, 140); g.fillText('支路 B', 70, 360);
    g.setLineDash([10, 8]); g.beginPath(); g.moveTo(260, 155); g.bezierCurveTo(360, 155, 420, 230, 490, 250); g.moveTo(260, 375); g.bezierCurveTo(360, 375, 420, 300, 490, 270); g.stroke(); g.setLineDash([]);
    g.font = `16px ${TYPE}`; g.fillText('0233', 300, 150); g.fillText('0418', 300, 395);
  });
  S.drawingMesh = decal(S, 1.05, 0.7, drawT, 0.16, 1.58, 0, Math.PI / 2, { parent: cab, glow: 0.12 });
  fixture(S, V3(0.6, P.b3 + 2.3, P.drawing[1]), { color: 0xe8e0c8, I: 1.0, lensE: 2, geo: new THREE.SphereGeometry(0.04, 8, 6), dir: V3(-1, -1, 0), angle: 0.8 });
  // ---- 南端：主楼货梯 + 档案工作台
  const elev = new THREE.Group(); elev.position.set(P.elevator[0], P.b3, -26.78); sc.add(elev);
  S.box(1.5, 2.3, 0.08, M.darkSteel, 0, 1.15, 0, { parent: elev });
  for (const s of [-1, 1]) S.box(0.72, 2.2, 0.04, M.steel, s * 0.37, 1.1, 0.06, { parent: elev });
  decal(S, 0.9, 0.24, signTexture([{ text: '主楼货梯 · FREIGHT', font: `bold 36px ${CN}` }], { w: 512, h: 128, bg: '#e8e4d4', fg: '#202a3a' }), 0, 2.55, 0.05, 0, { parent: elev });
  const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 12), MSM({ color: 0x400000, emissive: 0xff5a20, emissiveIntensity: 1.5 })); btn.rotation.x = Math.PI / 2; btn.position.set(0.95, 1.25, 0.06); elev.add(btn);
  const bench = new THREE.Group(); bench.position.set(P.bench[0] + 0.05, P.b3, P.bench[1]); sc.add(bench);
  S.box(0.7, 0.05, 1.4, M.wood, 0.0, 0.88, 0, { parent: bench });
  for (const [dx, dz] of [[-0.3, -0.62], [0.3, -0.62], [-0.3, 0.62], [0.3, 0.62]]) S.box(0.04, 0.86, 0.04, M.metal, dx, 0.43, dz, { parent: bench });
  for (let i = 0; i < 5; i++) { const f = new THREE.Mesh(roundedBox(0.24, 0.03, 0.32, 0.005), M.kraft); f.position.set((rnd() - 0.5) * 0.2, 0.92 + i * 0.03, -0.3 + rnd() * 0.5); f.rotation.y = (rnd() - 0.5) * 0.4; bench.add(f); }
  S.solids.push([0, P.bench[1] - 0.75, 0.8, P.bench[1] + 0.75]);
  // 撤离图（货梯旁）
  decal(S, 0.6, 0.42, paperTex(['撤离 → 主楼货梯', 'B3 → 主楼 收容区', '外梯 → 回水口'], { w: 384, h: 256, bg: '#f2f0e4', font: 26 }), 2.33, P.b3 + 1.6, -25.4, -Math.PI / 2, { glow: 0.2 });
  // 主门室的低频光（锁环那一圈红）
  S.ambIn = { hemi: 0.1, sky: 0xa8b4ac, gnd: 0x2a2e2a, moon: 0, fog: [0x070a0b, 0.035] };
  return S;
}

// =====================================================================
//  m22 · 主楼货梯厅 00:25（x 0..10, z 0..8）：北墙货梯（门开着）+ 档案台；东墙卷帘（z 3.0..5.4，腰高），卷帘后紧挨着外梯门（x 10.3）
//   南墙门洞（x 6..7.2）→ 收容走廊（z 0..−8.4），西侧 B 隔间（z −5.2）；远处 x = 40 是警局调度桌
// =====================================================================
function buildM22(renderer) {
  const P = SP.m22;
  const S = base(renderer, { seed: 2222, bounds: P.bounds, fogD: 0.02, ceil: (x, z) => (z < 0 ? 2.8 : 4), zoneOf: x => (x > 30 ? 'd' : 'a'),
    indoor: (x, z) => !(x > 10.3 && x < 14 && z > 2.5 && z < 6),
    ambIn: { hemi: 0.14, sky: 0xb8c4bc, gnd: 0x3a3e3a, moon: 0, fog: [0x0a0d0e, 0.02] } });
  const M = S.M, sc = S.scene;
  const floorM = MSM({ map: rep(M.ctex.map, 5, 4), normalMap: rep(M.ctex.normalMap, 5, 4), roughness: 0.75, color: 0x9a9e96 });
  plane(S, 10, 8, floorM, 5, 0.001, 4); ceilPlane(S, 10, 8, M.concDark, 5, 4, 4);
  const wm = MSM({ map: rep(M.ctex.map, 4, 2), normalMap: rep(M.ctex.normalMap, 4, 2), roughness: 0.9, color: 0xb0b4a8 });
  // 北墙（货梯门洞 x 7.4..9.8）、西墙、南墙（收容走廊门洞 x 6..7.2）、东墙（卷帘门洞 z 3.0..5.4）
  wallPlane(S, 0, 8, 7.4, 8, 0, 4, wm); wallPlane(S, 9.8, 8, 10, 8, 0, 4, wm); wallPlane(S, 7.4, 8, 9.8, 8, 2.6, 4, wm, false);
  wallPlane(S, 0, 0, 0, 8, 0, 4, wm);
  wallPlane(S, 0, 0, 6, 0, 0, 4, wm); wallPlane(S, 7.2, 0, 10, 0, 0, 4, wm); wallPlane(S, 6, 0, 7.2, 0, 2.2, 4, wm, false);
  wallPlane(S, 10, 0, 10, 3.0, 0, 4, wm); wallPlane(S, 10, 5.4, 10, 8, 0, 4, wm); wallPlane(S, 10, 3.0, 10, 5.4, 2.4, 4, wm, false);
  // 货梯（北墙门洞；轿厢 z 8..10.4）
  plane(S, 2.4, 2.4, M.darkSteel, P.elevator[0], 0.002, 9.2); ceilPlane(S, 2.4, 2.4, M.darkSteel, P.elevator[0], 2.6, 9.2);
  wallPlane(S, 7.4, 10.4, 9.8, 10.4, 0, 2.6, M.steel); wallPlane(S, 7.4, 8, 7.4, 10.4, 0, 2.6, M.steel); wallPlane(S, 9.8, 8, 9.8, 10.4, 0, 2.6, M.steel);
  fixture(S, V3(P.elevator[0], 2.5, 9.2), { color: 0xe8f0e8, I: 1.4, lensE: 3, geo: new THREE.BoxGeometry(0.6, 0.04, 0.3) });
  S.elevDoors = [-1, 1].map(s => { const d = S.box(1.2, 2.5, 0.06, M.steel, P.elevator[0] + s * 0.6, 1.25, 7.95, {}); dyn(d); return d; });
  S.elevSolid = [7.4, 7.85, 9.8, 8.05];
  decal(S, 0.9, 0.24, signTexture([{ text: '主楼货梯 · FREIGHT', font: `bold 36px ${CN}` }], { w: 512, h: 128, bg: '#e8e4d4', fg: '#202a3a' }), P.elevator[0], 2.85, 7.93, Math.PI);
  // 货箱（低机位从货箱间越到卷帘下）
  for (const [x, z, w, h, d, ry, solid, y0] of [[2.4, 1.4, 1.2, 1.0, 1.0, 0.1, 1, 0], [2.5, 1.4, 0.9, 0.7, 0.9, -0.2, 0, 1.0], [4.6, 2.0, 1.4, 1.2, 1.0, 0, 1, 0], [2.0, 6.6, 1.2, 1.4, 1.0, 0.2, 1, 0], [3.4, 6.8, 1.0, 0.8, 1.0, -0.1, 1, 0], [6.2, 4.6, 1.0, 1.0, 1.0, 0.15, 1, 0]]) {
    const b = S.box(w, h, d, M.wood, x, h / 2 + y0, z, { solid: !!solid }); b.rotation.y = ry;
  }
  decal(S, 0.5, 0.2, stencilTex(['HNL  B-02'], '#1a1a1a'), 4.6, 0.9, 1.49, Math.PI, { alpha: true });
  // 档案台（货梯外，m21 撤离时看见的那张）+ 移交夹页
  const bench = new THREE.Group(); bench.position.set(P.bench[0], 0, P.bench[1]); sc.add(bench);
  S.box(1.6, 0.05, 0.7, M.wood, 0, 0.88, 0, { parent: bench });
  for (const [dx, dz] of [[-0.75, -0.3], [0.75, -0.3], [-0.75, 0.3], [0.75, 0.3]]) S.box(0.04, 0.86, 0.04, M.metal, dx, 0.43, dz, { parent: bench });
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(roundedBox(0.24, 0.03, 0.32, 0.005), M.kraft); f.position.set(-0.5 + i * 0.22, 0.92, (rnd() - 0.5) * 0.2); f.rotation.y = (rnd() - 0.5) * 0.4; bench.add(f); }
  S.solids.push([P.bench[0] - 0.82, P.bench[1] - 0.4, P.bench[0] + 0.82, P.bench[1] + 0.4]);
  const folder = new THREE.Mesh(roundedBox(0.24, 0.02, 0.32, 0.004), MSM({ color: 0xd8c890, roughness: 0.8, map: paperTex(['移交夹页', '个体 011'], { w: 256, h: 320, font: 26 }) }));
  folder.position.set(P.bench[0] + 0.25, 0.92, P.bench[1] - 0.12); sc.add(dyn(folder)); S.folder = folder;
  fixture(S, V3(P.bench[0], 2.2, P.bench[1] - 0.1), { color: 0xffe0b0, I: 1.2, lensE: 3, geo: new THREE.SphereGeometry(0.05, 8, 6) });
  // 推车（夜班员缩在后面，靠东墙）
  const cart = new THREE.Group(); cart.position.set(P.cart[0], 0, P.cart[1]); sc.add(cart);
  S.box(1.1, 0.04, 0.6, M.metal, 0, 0.75, 0, { parent: cart }); S.box(1.1, 0.04, 0.6, M.metal, 0, 0.25, 0, { parent: cart });
  for (const [dx, dz] of [[-0.5, -0.25], [0.5, -0.25], [-0.5, 0.25], [0.5, 0.25]]) S.box(0.03, 0.75, 0.03, M.metal, dx, 0.4, dz, { parent: cart });
  for (let i = 0; i < 3; i++) S.box(0.3, 0.25, 0.35, M.kraft, -0.35 + i * 0.35, 0.9, 0, { parent: cart });
  S.solids.push([P.cart[0] - 0.6, P.cart[1] - 0.35, P.cart[0] + 0.6, P.cart[1] + 0.35]);
  // 卷帘（东墙门洞 z 3.0..5.4，腰高）——关卡里按开口高度缩放；卷帘后面紧挨着外梯门（x = 10.25）
  const rollT = ctex(64, 256, (g) => { for (let y = 0; y < 256; y += 16) { g.fillStyle = '#9a9a94'; g.fillRect(0, y, 64, 14); g.fillStyle = '#4a4a44'; g.fillRect(0, y + 14, 64, 2); } });
  const shutter = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), MSM({ map: rep(rollT, 4, 1), roughness: 0.5, metalness: 0.5, color: 0x9a9a94, side: THREE.DoubleSide }));
  shutter.geometry.translate(0, -1.2, 0); shutter.rotation.y = Math.PI / 2; shutter.position.set(9.97, 2.4, 4.2); sc.add(dyn(shutter)); S.shutter = shutter;
  const sbox = S.box(0.3, 0.3, 2.6, M.darkSteel, 9.85, 2.55, 4.2, {}); dyn(sbox);
  S.box(0.08, 2.4, 0.08, M.darkSteel, 9.97, 1.2, 2.98); S.box(0.08, 2.4, 0.08, M.darkSteel, 9.97, 1.2, 5.42);
  const handle = S.box(0.05, 0.04, 0.6, M.yellow, 9.94, 0.9, 4.2, {}); dyn(handle); S.shutterHandle = handle;
  // 外梯门（卷帘后面；门洞 z 3.6..4.8）
  wallPlane(S, 10.0, 3.0, 10.4, 3.0, 0, 2.6, wm); wallPlane(S, 10.0, 5.4, 10.4, 5.4, 0, 2.6, wm);
  wallPlane(S, 10.3, 3.0, 10.3, 3.6, 0, 2.6, wm); wallPlane(S, 10.3, 4.8, 10.3, 5.4, 0, 2.6, wm); wallPlane(S, 10.3, 3.6, 10.3, 4.8, 2.15, 2.6, wm, false);
  plane(S, 0.3, 2.4, floorM, 10.15, 0.001, 4.2); ceilPlane(S, 0.4, 2.4, M.concDark, 10.15, 2.6, 4.2);
  const dp = new THREE.Group(); dp.position.set(10.3, 0, 3.6); sc.add(dyn(dp)); S.extDoor = dp;
  S.box(0.06, 2.12, 1.2, MSM({ color: 0x5a6a5e, roughness: 0.45, metalness: 0.5 }), 0, 1.06, 0.6, { parent: dp });
  S.box(0.08, 0.04, 0.14, M.steel, -0.05, 1.0, 1.05, { parent: dp });
  decal(S, 0.6, 0.18, signTexture([{ text: '外梯 → B3', font: `bold 40px ${CN}` }], { w: 512, h: 160, bg: '#2a6a3a', fg: '#fff', border: null }), 9.9, 2.6, 4.2, -Math.PI / 2, { glow: 0.6 });
  S.extDoorSolid = [10.22, 3.6, 10.38, 4.8];
  // 门外：外梯平台（暗，室外）+ 往下的扶手
  plane(S, 3.6, 3.4, MSM({ color: 0x3a3c38, roughness: 0.9 }), 12.1, -0.02, 4.2);
  for (const z of [2.6, 5.8]) sc.add(tube(V3(10.4, 1.0, z), V3(13.8, 1.0, z), 0.025, M.metal));
  fixture(S, V3(12.2, 2.6, 4.2), { color: 0xffc890, I: 1.6, out: true, lensE: 3 });
  // 钥匙（掉在卷帘口）
  const keys = makeKeys(); keys.position.set(P.keys[0], 0.02, P.keys[1]); keys.rotation.x = -Math.PI / 2; sc.add(dyn(keys)); keys.visible = false; S.keys = keys;
  // 货梯厅的灯
  for (const [x, z] of [[2.5, 2.5], [6.5, 2.5], [2.5, 6.0], [6.8, 6.0]]) fixture(S, V3(x, 3.9, z), { color: 0xd8e6d4, I: 2.2, lensE: 3, geo: new THREE.BoxGeometry(0.9, 0.05, 0.2) });
  S.shutterLamp = fixture(S, V3(9.4, 2.6, 4.2), { color: 0xffe8c0, I: 1.6, lensE: 4, geo: new THREE.SphereGeometry(0.05, 8, 6) });
  S.alarm = fixture(S, V3(9.7, 3.0, 2.6), { color: 0xff3010, I: 0, lensE: 0.3, geo: new THREE.CylinderGeometry(0.06, 0.07, 0.12, 12) });
  // 收容走廊（x 5.6..7.6, z 0..−8.4）+ B 隔间
  plane(S, 2, 8.4, M.labTile, 6.6, 0.001, -4.2); ceilPlane(S, 2, 8.4, M.concDark, 6.6, 2.8, -4.2);
  wallPlane(S, 7.6, 0, 7.6, -8.4, 0, 2.8, M.labWall); wallPlane(S, 5.6, 0, 5.6, -4.6, 0, 2.8, M.labWall); wallPlane(S, 5.6, -5.8, 5.6, -8.4, 0, 2.8, M.labWall); wallPlane(S, 5.6, -4.6, 5.6, -5.8, 2.2, 2.8, M.labWall, false);
  wallPlane(S, 5.6, -8.4, 7.6, -8.4, 0, 2.8, M.labWall);
  plane(S, 2.4, 2.4, M.labTile, 4.4, 0.001, -5.2); ceilPlane(S, 2.4, 2.4, M.concDark, 4.4, 2.6, -5.2);
  wallPlane(S, 3.2, -4.0, 5.6, -4.0, 0, 2.6, M.labWall); wallPlane(S, 3.2, -6.4, 5.6, -6.4, 0, 2.6, M.labWall); wallPlane(S, 3.2, -4.0, 3.2, -6.4, 0, 2.6, M.labWall);
  const cd = new THREE.Group(); cd.position.set(5.6, 0, -5.8); sc.add(dyn(cd)); S.cellDoor = cd;
  S.box(0.08, 2.15, 1.2, MSM({ color: 0x7d8f86, roughness: 0.42, metalness: 0.55 }), 0, 1.07, 0.6, { parent: cd });
  S.box(0.09, 0.3, 0.24, M.glass, 0, 1.6, 0.6, { parent: cd, cast: false });
  decal(S, 0.36, 0.36, signTexture([{ text: 'B', font: `bold 140px Arial` }], { w: 256, h: 256, bg: '#e8e4d4', fg: '#1a2a3a' }), 5.66, 2.0, -6.25, Math.PI / 2);
  decal(S, 0.6, 0.16, signTexture([{ text: '收容 B 隔间', font: `bold 40px ${CN}` }], { w: 512, h: 128, bg: '#e8e4d4', fg: '#1a2a3a' }), 5.66, 2.45, -5.2, Math.PI / 2);
  fixture(S, V3(6.6, 2.7, -2.5), { color: 0xd8e6d4, I: 1.4, lensE: 3, geo: new THREE.BoxGeometry(0.6, 0.04, 0.14) });
  S.cellLamp = fixture(S, V3(6.6, 2.7, -5.6), { color: 0xd8e6d4, I: 1.8, lensE: 3, geo: new THREE.BoxGeometry(0.6, 0.04, 0.14) });
  fixture(S, V3(4.4, 2.5, -5.2), { color: 0xc8d4c8, I: 0.8, lensE: 2, geo: new THREE.BoxGeometry(0.4, 0.04, 0.12) });
  // ---- 警局调度桌（远处 x = 40）：平面图、电话、防水袋、公共路线副本
  const D = P.desk;
  plane(S, 6, 5, MSM({ color: 0x5a5448, roughness: 0.7 }), D[0], 0.001, D[1]);
  wallPlane(S, D[0] - 3, D[1] - 2.5, D[0] + 3, D[1] - 2.5, 0, 3, M.wall, false); wallPlane(S, D[0] - 3, D[1] - 2.5, D[0] - 3, D[1] + 2.5, 0, 3, M.wall, false);
  S.box(1.8, 0.05, 0.9, M.wood, D[0], 0.76, D[1] - 1.4); for (const [dx, dz] of [[-0.8, -0.38], [0.8, -0.38], [-0.8, 0.38], [0.8, 0.38]]) S.box(0.04, 0.74, 0.04, M.metal, D[0] + dx, 0.37, D[1] - 1.4 + dz);
  const planT = ctex(512, 384, (g, w, h) => { g.fillStyle = '#e8e4d4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2a3a5a'; g.lineWidth = 3; g.strokeRect(40, 40, 180, 120); g.strokeRect(260, 60, 200, 260); g.font = `bold 26px ${CN}`; g.fillStyle = '#2a3a5a'; g.fillText('HNL 平面图', 40, 30); g.fillText('主楼', 320, 120); g.fillText('B', 340, 230); g.fillText('B3', 100, 110); });
  S.plan = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.45), MSM({ map: planT, roughness: 0.9 })); S.plan.rotation.x = -Math.PI / 2; S.plan.position.set(D[0] - 0.2, 0.79, D[1] - 1.4); sc.add(dyn(S.plan));
  const circle = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.058, 32), new THREE.MeshBasicMaterial({ color: 0xc01a10, transparent: true, opacity: 0 })); circle.rotation.x = -Math.PI / 2; circle.position.set(D[0] - 0.16, 0.792, D[1] - 1.42); sc.add(circle); S.planCircle = circle;
  const phone = S.box(0.22, 0.09, 0.18, MSM({ color: 0x7a1a14, roughness: 0.4 }), D[0] + 0.55, 0.83, D[1] - 1.35); dyn(phone); S.phone = phone;
  const deskBag = makeBag(); deskBag.position.set(D[0] + 0.25, 0.82, D[1] - 1.15); deskBag.rotation.set(-Math.PI / 2, 0, 0.3); sc.add(dyn(deskBag)); S.deskBag = deskBag;
  const copyBag = makeBag(); copyBag.scale.setScalar(0.7); copyBag.position.set(D[0] - 0.65, 0.81, D[1] - 1.1); copyBag.rotation.set(-Math.PI / 2, 0, -0.2); sc.add(dyn(copyBag)); S.copyBag = copyBag;
  fixture(S, V3(D[0], 1.6, D[1] - 1.4), { color: 0xffd8a0, I: 1.4, lensE: 3, zone: 'd', dir: V3(0, -1, 0.1), angle: 0.9 });
  fixture(S, V3(D[0] + 1.5, 2.8, D[1]), { color: 0xd8e6d4, I: 1.0, lensE: 2, zone: 'd', geo: new THREE.BoxGeometry(0.6, 0.04, 0.14) });
  return S;
}

// =====================================================================
//  惠勒家地下室（m23 开场、m26）：复用 m01 的 basement.glb 壳（墙板 / 吊顶 / 地毯 / 楼梯 / 窗 / 热水器），牌桌、椅子、沙发、灯
// =====================================================================
const BSM = { x0: -4, x1: 4, z0: -3.4, z1: 3.4, h: 2.35 };
function addBasement(S, o = {}) {
  const sc = S.scene, M = S.M;
  const doorPivot = new THREE.Group(); doorPivot.position.set(BSM.x1, 0, -0.2); sc.add(dyn(doorPivot)); S.basementDoor = doorPivot;
  const dpan = new THREE.Mesh(roundedBox(0.05, 2.0, 1.02, 0.01), MSM({ color: 0x5a3a24, roughness: 0.5 })); dpan.position.set(0.03, 1.0, 0.52); doorPivot.add(dpan);
  const ready = new GLTFLoader().loadAsync('./assets/act1/m01/basement.glb').then(g => {
    const root = g.scene; root.name = 'basement-shell';
    const leaf = root.getObjectByName('door_leaf');
    if (leaf) { leaf.parent.remove(leaf); leaf.position.set(0, 0, 0); leaf.rotation.set(0, 0, 0); doorPivot.remove(dpan); doorPivot.add(leaf); leaf.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); }
    root.traverse(c => { if (!c.isMesh) return; c.castShadow = true; c.receiveShadow = true; for (const m of Array.isArray(c.material) ? c.material : [c.material]) { for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k]) m[k].anisotropy = 4; m.envMapIntensity = /glass|alu|brass|copper|galv|enamel/.test(m.name) ? 1.0 : 0.45; } });
    sc.add(root); S.basementShell = root;
  }).catch(e => {
    console.warn('basement.glb failed — fallback', e && e.message);
    const wm = MSM({ color: 0x6a4a30, roughness: 0.6 });
    wallPlane(S, BSM.x0, BSM.z0, BSM.x1, BSM.z0, 0, BSM.h, wm, false); wallPlane(S, BSM.x0, BSM.z1, BSM.x1, BSM.z1, 0, BSM.h, wm, false); wallPlane(S, BSM.x0, BSM.z0, BSM.x0, BSM.z1, 0, BSM.h, wm, false);
    plane(S, 8, 6.8, MSM({ color: 0x8a6a48, roughness: 1 }), 0, 0.001, 0); ceilPlane(S, 8, 6.8, MSM({ color: 0xd8d2c2, roughness: 0.95 }), 0, BSM.h, 0);
  });
  // 碰撞：外墙、楼梯、热水器、沙发、书架、牌桌
  S.solids.push([BSM.x0 - 0.2, BSM.z0 - 0.2, BSM.x1 + 0.2, BSM.z0], [BSM.x0 - 0.2, BSM.z1, BSM.x1 + 0.2, BSM.z1 + 0.2], [BSM.x0 - 0.2, BSM.z0, BSM.x0, BSM.z1],
    [BSM.x1, BSM.z0, BSM.x1 + 0.2, -0.2], [BSM.x1, 0.85, BSM.x1 + 0.2, BSM.z1], [1.75, -3.4, 3.05, -0.32], [3.2, 2.6, 3.8, 3.2], [-3.9, -3.3, -1.9, -1.4], [-2.15, -3.4, -0.65, -2.95]);
  // 牌桌 + 四把折叠椅
  const table = new THREE.Group(); table.position.set(-1.0, 0, 0.4); sc.add(table); S.table = table;
  const top = new THREE.Mesh(roundedBox(1.5, 0.035, 1.05, 0.012), MSM({ color: 0x3a3028, roughness: 0.55 })); top.position.y = 0.72; table.add(top);
  for (const [x, z] of [[-0.68, -0.46], [0.68, -0.46], [-0.68, 0.46], [0.68, 0.46]]) table.add(tube(V3(x, 0, z), V3(x * 0.95, 0.71, z * 0.95), 0.012, M.steel));
  S.solids.push([-1.8, -0.15, -0.2, 0.95]);
  S.chairs = [];
  for (const [x, z, r] of [[-1.0, 1.25, Math.PI], [-1.0, -0.42, 0], [-2.05, 0.4, Math.PI / 2], [0.05, 0.4, -Math.PI / 2]]) {
    const ch = new THREE.Group(); ch.position.set(x, 0, z); ch.rotation.y = r; sc.add(dyn(ch));
    const seatM = MSM({ color: 0x6a5a40, roughness: 0.5 });
    const st = new THREE.Mesh(roundedBox(0.4, 0.03, 0.38, 0.01), seatM); st.position.y = 0.45; ch.add(st);
    const bk = new THREE.Mesh(roundedBox(0.38, 0.22, 0.02, 0.008), seatM); bk.position.set(0, 0.72, -0.19); ch.add(bk);
    for (const sx of [-0.18, 0.18]) { ch.add(tube(V3(sx, 0, 0.18), V3(sx, 0.85, -0.2), 0.009, M.steel)); ch.add(tube(V3(sx, 0, -0.18), V3(sx, 0.45, 0.1), 0.009, M.steel)); }
    S.chairs.push(ch);
  }
  // 格子沙发
  const couch = new THREE.Group(); couch.position.set(-2.9, 0, -2.2); couch.rotation.y = Math.PI / 4; sc.add(couch);
  const plaid = MSM({ map: ctex(128, 128, (g, w, h) => { g.fillStyle = '#7a3a24'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(220,180,90,.35)'; for (let i = 0; i < w; i += 32) { g.fillRect(i, 0, 8, h); g.fillRect(0, i, w, 8); } g.fillStyle = 'rgba(30,40,60,.35)'; for (let i = 16; i < w; i += 32) { g.fillRect(i, 0, 4, h); g.fillRect(0, i, w, 4); } }), roughness: 0.95 });
  for (const [w, h, d, x, y, z] of [[2.0, 0.42, 0.85, 0, 0.21, 0], [2.0, 0.5, 0.22, 0, 0.62, -0.32], [0.22, 0.32, 0.85, -0.95, 0.55, 0], [0.22, 0.32, 0.85, 0.95, 0.55, 0]]) { const m = new THREE.Mesh(roundedBox(w, h, d, 0.06), plaid); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; couch.add(m); }
  addProp(S, 'side_table_01', { x: -3.55, z: 1.6, ry: Math.PI / 2, fit: { h: 0.55 } });
  addProp(S, 'television_02', { x: -3.55, z: 1.6, y: 0.55, ry: Math.PI / 2, fit: { w: 0.52 }, solid: false });
  addProp(S, 'wooden_crate_01', { x: 3.5, z: -0.9, ry: Math.PI / 2, fit: { w: 0.8 } });
  addProp(S, 'book_encyclopedia_set_01', { x: -1.6, z: -3.15, y: 0.835, fit: { w: 0.55 }, solid: false });
  // 书架
  const shelf = new THREE.Group(); shelf.position.set(-1.4, 0, -3.15); sc.add(shelf);
  const woodL = MSM({ color: 0x8a6a48, roughness: 0.6 });
  for (let k = 0; k < 4; k++) { const sb = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.03, 0.3), woodL); sb.position.set(0, 0.35 + k * 0.45, 0); shelf.add(sb); }
  for (const s of [-1, 1]) { const side = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.8, 0.3), woodL); side.position.set(s * 0.7, 0.9, 0); shelf.add(side); }
  // 灯：牌桌吊灯、楼梯口灯泡、沙发边台灯
  const pend = fixture(S, V3(-1.0, 1.62, 0.4), { color: 0xffc27a, I: 2.4, lensE: 1.6, zone: 'base', angle: 1.0, geo: new THREE.ConeGeometry(0.22, 0.16, 18, 1, true) });
  sc.add(tube(V3(-1.0, 1.7, 0.4), V3(-1.0, BSM.h, 0.4), 0.006, M.dark));
  S.pendant = pend;
  S.stairBulb = fixture(S, V3(2.4, 2.2, -0.95), { color: 0xffd8a0, I: 0.9, lensE: 8, zone: 'base', geo: new THREE.SphereGeometry(0.035, 8, 6) });
  S.tableLamp = fixture(S, V3(-3.5, 0.97, -0.9), { color: 0xffbe78, I: 1.1, lensE: 2.4, zone: 'base', geo: new THREE.CylinderGeometry(0.1, 0.14, 0.18, 14, 1, true) });
  addProp(S, 'side_table_01', { x: -3.5, z: -0.9, ry: 0, fit: { h: 0.55 } });
  return ready;
}

// =====================================================================
//  实验室主楼（m23 / m24 共用，x 60..125）
//   维修口外的小院 x 60..66（夜，室外），维修门 x = 66 → 维修廊 x 66..72（z 1.5..3.5）：洗衣标牌背面、A / B / C 油漆柱
//   收容大厅 x 72..92, z −14..0：北边侧道（z −14..−11.8，立柱后面暗）、空洗衣车、轻栅、内门（x = 92, z −8.8..−7.2）
//   收容走廊 x 92..101（z −8.8..−7.2 → 北侧 B 隔间 z −7.15 门，室内 z −7.2..−4.4）
//   维修道（m24）x 101..118, z −10.4..−9.2：两个观察口（南墙 z −10.75 后面是亮着的控制间）、维修梯绕路（x 102..116 上方的检修走道）
//   出口（维修铃）x = 118 → 室外泄压口 x 118..125
// =====================================================================
function labMain(S, o = {}) {
  const P = SP.m23, M = S.M, sc = S.scene;
  const tile = MSM({ map: rep(floorTextures().map, 10, 6), roughness: 0.5, color: 0xa8aca4 });
  const wl = M.labWall, cd = M.concDark;
  // ---- 维修口小院（室外）
  plane(S, 6, 7, MSM({ map: rep(groundTexture(), 3, 3), roughness: 0.95, color: 0x6a6a60 }), 63, 0, 2.2);
  wallPlane(S, 60, -1.2, 66, -1.2, 0, 2.2, MSM({ color: 0x5a5e58, roughness: 0.9 })); wallPlane(S, 60, -1.2, 60, 5.6, 0, 2.2, MSM({ color: 0x5a5e58, roughness: 0.9 }));
  wallPlane(S, 60, 5.6, 66, 5.6, 0, 2.2, MSM({ color: 0x5a5e58, roughness: 0.9 }));
  wallPlane(S, 66, -1.2, 66, 1.5, 0, 4, M.labWall); wallPlane(S, 66, 3.5, 66, 5.6, 0, 4, M.labWall); wallPlane(S, 66, 1.5, 66, 3.5, 2.2, 4, M.labWall, false);
  fixture(S, V3(65.7, 2.6, 2.5), { color: 0xffc890, I: 2.4, lensE: 4, out: true, geo: new THREE.CylinderGeometry(0.08, 0.1, 0.12, 12) });
  decal(S, 0.7, 0.2, signTexture([{ text: '维修口 · SERVICE', font: `bold 38px ${CN}` }], { w: 512, h: 128, bg: '#e8e4d4', fg: '#202a3a' }), 65.93, 2.45, 2.5, -Math.PI / 2);
  const md = new THREE.Group(); md.position.set(66, 0, 1.5); sc.add(dyn(md)); S.mDoor = md;
  S.box(0.06, 2.15, 2.0, MSM({ color: 0x5a6a5e, roughness: 0.45, metalness: 0.5 }), 0, 1.07, 1.0, { parent: md }); md.rotation.y = -1.3;
  // ---- 维修廊 x 66..72, z 1.5..3.5
  plane(S, 6, 2, tile, 69, 0.001, 2.5); ceilPlane(S, 6, 2, cd, 69, 2.8, 2.5);
  wallPlane(S, 66, 3.5, 72, 3.5, 0, 2.8, wl); wallPlane(S, 66, 1.5, 72, 1.5, 0, 2.8, wl, true);
  fixture(S, V3(68.5, 2.7, 2.5), { color: 0xd8e6d4, I: 1.2, lensE: 3, geo: new THREE.BoxGeometry(0.6, 0.04, 0.14) });
  // 洗衣标牌（挂在廊顶上，背面朝维修口：序章洗衣标牌的背面）
  const sg = new THREE.Group(); sg.position.set(P.sign[0], 2.3, P.sign[1]); sc.add(dyn(sg)); S.laundrySign = sg;
  const signT = signTexture([{ text: '洗衣房 LAUNDRY', font: `bold 44px ${CN}` }, { text: '→ 服务侧', font: `bold 30px ${CN}` }], { w: 512, h: 160, bg: '#e8e4d4', fg: '#2a3a5a' });
  const back = ctex(512, 160, (g, w, h) => { g.fillStyle = '#c8c4b4'; g.fillRect(0, 0, w, h); g.save(); g.translate(w, 0); g.scale(-1, 1); g.globalAlpha = 0.35; g.drawImage(signT.image, 0, 0); g.restore(); g.fillStyle = '#7a1a14'; g.font = `bold 26px ${TYPE}`; g.fillText('LDRY-2  BACK', 16, 150); grime(g, w, h, 0.2); });
  S.box(0.06, 0.32, 1.0, MSM({ color: 0xc8c4b4, roughness: 0.6 }), 0, 0, 0, { parent: sg });
  decal(S, 0.98, 0.3, back, -0.035, 0, 0, -Math.PI / 2, { parent: sg, glow: 0.15 });
  decal(S, 0.98, 0.3, signT, 0.035, 0, 0, Math.PI / 2, { parent: sg });
  sc.add(tube(V3(P.sign[0], 2.46, P.sign[1] - 0.4), V3(P.sign[0], 2.8, P.sign[1] - 0.4), 0.008, M.metal), tube(V3(P.sign[0], 2.46, P.sign[1] + 0.4), V3(P.sign[0], 2.8, P.sign[1] + 0.4), 0.008, M.metal));
  // ---- 收容大厅 x 72..92, z −14..0（北墙 z = 0 上有维修廊口 x 72..72 → 廊在 z 1.5..3.5，从 x = 72 进大厅）
  const H = o.hallH || 3.4;
  plane(S, 20, 14, tile, 82, 0.001, -7); ceilPlane(S, 20, 14, cd, 82, H, -7);
  // 维修廊尽头：东墙 x = 72 的门洞通大厅（z 1.5..3.5 → 拐进大厅北墙 z 0 的口 x 72..74）
  wallPlane(S, 72, 3.5, 74, 3.5, 0, 2.8, wl); wallPlane(S, 74, 0, 74, 3.5, 0, 2.8, wl); ceilPlane(S, 2, 3.5, cd, 73, 2.8, 1.75); plane(S, 2, 3.5, tile, 73, 0.001, 1.75);
  wallPlane(S, 74, 0, 92, 0, 0, H, wl); wallPlane(S, 72, -14, 92, -14, 0, H, wl); wallPlane(S, 72, 0, 72, -14, 0, H, wl); wallPlane(S, 72, 1.5, 72, 0, 0, 2.8, wl);
  wallPlane(S, 92, 0, 92, -7.2, 0, H, wl); wallPlane(S, 92, -8.8, 92, -14, 0, H, wl); wallPlane(S, 92, -7.2, 92, -8.8, 2.2, H, wl, false);
  // A / B / C 油漆柱（廊口到大厅北侧一排；副本图上 B 柱 = 进收容区的那根）
  S.cols = {};
  for (const [k, [x, z]] of Object.entries(P.cols)) {
    const c = S.box(0.5, H, 0.5, MSM({ color: 0xb8bcb0, roughness: 0.75 }), x, H / 2, z - 2.4, { solid: true });
    const t = signTexture([{ text: k, font: 'bold 150px Arial' }], { w: 256, h: 256, bg: k === 'B' ? '#2a5a8a' : '#6a6a60', fg: '#f2efe6', border: null });
    for (const [dx, dz, ry] of [[0, 0.255, 0], [0, -0.255, Math.PI], [0.255, 0, Math.PI / 2], [-0.255, 0, -Math.PI / 2]]) decal(S, 0.42, 0.42, t, x + dx, 1.7, z - 2.4 + dz, ry);
    S.cols[k] = { x, z: z - 2.4 };
  }
  // 立柱（大厅里的掩体，纵深不同）+ 北侧侧道的隔板（立柱后面暗）
  for (const [x, z] of [[78, -6], [84, -6], [78, -10], [84, -10], [89, -4]]) S.box(0.6, H, 0.6, MSM({ color: 0xb0b4a8, roughness: 0.8 }), x, H / 2, z, { solid: true });
  for (const [x0, x1] of [[74, 79.5], [81, 86.5], [88, 91.2]]) S.box(x1 - x0, 1.6, 0.12, MSM({ color: 0x6a7068, roughness: 0.7 }), (x0 + x1) / 2, 0.8, -11.8, { solid: true });
  // 洗衣车（空，带铁盖）
  const cart = new THREE.Group(); cart.position.set(P.cart[0], 0, P.cart[1]); sc.add(dyn(cart)); S.laundryCart = cart;
  const cm = MSM({ color: 0x8a908a, roughness: 0.4, metalness: 0.7 });
  S.box(1.1, 0.7, 0.7, cm, 0, 0.55, 0, { parent: cart });
  const lidP = new THREE.Group(); lidP.position.set(0, 0.92, -0.35); cart.add(lidP); S.cartLid = lidP;
  S.box(1.12, 0.03, 0.72, cm, 0, 0, 0.36, { parent: lidP }); lidP.rotation.x = -1.6;
  for (const [dx, dz] of [[-0.48, -0.28], [0.48, -0.28], [-0.48, 0.28], [0.48, 0.28]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10), M.dark); w.rotation.z = Math.PI / 2; w.position.set(dx, 0.05, dz); cart.add(w); }
  S.solids.push([P.cart[0] - 0.6, P.cart[1] - 0.4, P.cart[0] + 0.6, P.cart[1] + 0.4]);
  // 轻栅（平日通行的折叠栅，带轮子）：在内门前，关卡按 gateX 推动
  const gate = new THREE.Group(); gate.position.set(P.gate[0], 0, P.gate[1]); sc.add(dyn(gate)); S.lightGate = gate;
  for (let i = 0; i < 7; i++) gate.add(tube(V3(0, 0.1, -0.9 + i * 0.3), V3(0, 1.1, -0.9 + i * 0.3), 0.012, M.yellow));
  gate.add(tube(V3(0, 1.1, -0.95), V3(0, 1.1, 0.95), 0.016, M.yellow), tube(V3(0, 0.15, -0.95), V3(0, 0.15, 0.95), 0.016, M.yellow));
  // 内门（x = 92）+ 门卡槽
  const idp = new THREE.Group(); idp.position.set(92, 0, -8.8); sc.add(dyn(idp)); S.innerDoor = idp;
  S.box(0.06, 2.15, 1.6, MSM({ color: 0x7d8f86, roughness: 0.42, metalness: 0.55 }), 0, 1.07, 0.8, { parent: idp }); idp.rotation.y = -1.25;
  decal(S, 0.9, 0.24, signTexture([{ text: '收容区 · B', font: `bold 40px ${CN}` }], { w: 512, h: 128, bg: '#e8e4d4', fg: '#1a2a3a' }), 91.94, 2.5, -8.0, -Math.PI / 2);
  // 大厅灯（不全亮）
  for (const [x, z, I] of [[76, -3, 2.0], [82, -3, 1.6], [88, -3, 2.0], [80, -8, 1.4], [87, -9, 1.8], [76, -12.8, 0.4], [86, -12.8, 0.3]]) fixture(S, V3(x, H - 0.1, z), { color: 0xd8e6d4, I, lensE: I > 1 ? 3 : 0.6, geo: new THREE.BoxGeometry(0.9, 0.05, 0.2) });
  // ---- 收容走廊 x 92..101, z −8.8..−7.2；北侧 B 隔间（z −7.2..−4.4, x 98..101）
  plane(S, 9, 1.6, tile, 96.5, 0.001, -8.0); ceilPlane(S, 9, 1.6, cd, 96.5, 2.8, -8.0);
  wallPlane(S, 92, -8.8, 101, -8.8, 0, 2.8, wl, true);
  wallPlane(S, 92, -7.2, 98.9, -7.2, 0, 2.8, wl); wallPlane(S, 100.1, -7.2, 101, -7.2, 0, 2.8, wl); wallPlane(S, 98.9, -7.2, 100.1, -7.2, 2.2, 2.8, wl, false);
  if (!o.passage) wallPlane(S, 101, -8.8, 101, -7.2, 0, 2.8, wl);
  plane(S, 3, 2.8, tile, 99.5, 0.001, -5.8); ceilPlane(S, 3, 2.8, cd, 99.5, 2.6, -5.8);
  wallPlane(S, 98, -7.2, 98, -4.4, 0, 2.6, wl); wallPlane(S, 101, -7.2, 101, -4.4, 0, 2.6, wl); wallPlane(S, 98, -4.4, 101, -4.4, 0, 2.6, wl);
  fixture(S, V3(99.5, 2.5, -5.8), { color: 0xc8d4c8, I: 1.0, lensE: 2, geo: new THREE.BoxGeometry(0.4, 0.04, 0.12) });
  S.corridorEnd = fixture(S, V3(100.6, 2.7, -8.0), { color: 0xd8e6d4, I: 1.6, lensE: 4, geo: new THREE.BoxGeometry(0.6, 0.04, 0.14) });
  fixture(S, V3(94.5, 2.7, -8.0), { color: 0xd8e6d4, I: 0.9, lensE: 2, geo: new THREE.BoxGeometry(0.6, 0.04, 0.14) });
  // B 隔间门：合页在 x = 98.9（门往走廊里开），滑闩在门内侧（从门窗看得见）
  const cdp = new THREE.Group(); cdp.position.set(98.9, 0, -7.2); sc.add(dyn(cdp)); S.cellDoor = cdp;
  S.box(1.2, 2.15, 0.08, MSM({ color: 0x7d8f86, roughness: 0.42, metalness: 0.55 }), 0.6, 1.07, 0, { parent: cdp });
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.2), MSM({ color: 0x9fb4bc, roughness: 0.05, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide })); win.position.set(0.6, 1.62, 0); win.userData.noBlock = true; cdp.add(win);
  S.box(0.3, 0.03, 0.09, M.darkSteel, 0.6, 1.75, 0, { parent: cdp }); S.box(0.3, 0.03, 0.09, M.darkSteel, 0.6, 1.5, 0, { parent: cdp });
  const slot = S.box(0.05, 0.12, 0.03, M.dark, 1.08, 1.15, -0.06, { parent: cdp });
  S.cardSlot = slot;
  const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.06), M.steel); bolt.position.set(1.06, 1.12, 0.08); cdp.add(bolt); S.bolt = bolt; S.boltX0 = 1.06;
  const keeper = S.box(0.08, 0.14, 0.1, M.darkSteel, 100.2, 1.12, -7.12, {}); dyn(keeper);
  decal(S, 0.3, 0.3, signTexture([{ text: 'B', font: 'bold 150px Arial' }], { w: 256, h: 256, bg: '#e8e4d4', fg: '#1a2a3a' }), 99.5, 2.4, -7.26, Math.PI);
  S.cellAlarm = fixture(S, V3(100.3, 2.45, -7.35), { color: 0xff3010, I: 0, lensE: 0.3, geo: new THREE.CylinderGeometry(0.05, 0.06, 0.1, 12) });
  // ---- 维修道（m24）：x 101..118, z −10.4..−9.2（走廊东头 x 101 往南拐）
  if (o.passage) {
    const PH = 4.2;   // 维修道顶高（维修梯上去的检修走道在 2.2）
    plane(S, 1.6, 3.2, tile, 101.8, 0.001, -8.8); ceilPlane(S, 1.6, 3.2, cd, 101.8, 2.8, -8.8);
    wallPlane(S, 101, -7.2, 102.6, -7.2, 0, 2.8, wl); wallPlane(S, 102.6, -7.2, 102.6, -9.2, 0, PH, wl); wallPlane(S, 101, -8.8, 101, -10.4, 0, PH, wl);
    plane(S, 17, 1.2, tile, 109.5, 0.001, -9.8); ceilPlane(S, 17, 1.2, cd, 109.5, PH, -9.8);
    wallPlane(S, 102.6, -9.2, 118, -9.2, 0, PH, wl);
    // 南墙：两个观察口（x 106 / 109，口子 0.9 宽，窗台 1.0..1.6），后面是亮着的控制间
    const segs = [[101, 105.55], [106.45, 108.55], [109.45, 118]];
    for (const [a, b] of segs) wallPlane(S, a, -10.4, b, -10.4, 0, PH, wl);
    for (const [x] of SP.m24.win) { wallPlane(S, x - 0.45, -10.4, x + 0.45, -10.4, 0, 1.0, wl, true); wallPlane(S, x - 0.45, -10.4, x + 0.45, -10.4, 1.6, PH, wl, false); const g = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), M.glass); g.position.set(x, 1.3, -10.4); g.userData.noBlock = true; sc.add(g); S.solids.push([x - 0.45, -10.46, x + 0.45, -10.34]); }
    plane(S, 6, 3, tile, 107.5, 0.001, -12.2); ceilPlane(S, 6, 3, cd, 107.5, 2.6, -12.2);
    wallPlane(S, 104.5, -10.4, 104.5, -13.7, 0, 2.6, wl, false); wallPlane(S, 110.5, -10.4, 110.5, -13.7, 0, 2.6, wl, false); wallPlane(S, 104.5, -13.7, 110.5, -13.7, 0, 2.6, wl, false);
    S.box(3.0, 0.9, 0.7, M.green, 107.5, 0.45, -13.1, { cast: false });
    for (const x of [106.4, 108.6]) fixture(S, V3(x, 1.4, -13.2), { color: 0x9ad0a0, I: 0.5, lensE: 3, geo: new THREE.BoxGeometry(0.4, 0.25, 0.02) });
    S.ctrlLamp = fixture(S, V3(107.5, 2.5, -12.2), { color: 0xe8f0e8, I: 2.4, lensE: 3, geo: new THREE.BoxGeometry(0.8, 0.04, 0.2) });
    fixture(S, V3(104.5, 2.5, -9.8), { color: 0xc8d4c8, I: 0.5, lensE: 1, geo: new THREE.BoxGeometry(0.4, 0.04, 0.1) });
    fixture(S, V3(114.5, 2.5, -9.8), { color: 0xc8d4c8, I: 0.6, lensE: 1, geo: new THREE.BoxGeometry(0.4, 0.04, 0.1) });
    // 维修梯（剪影）：x 103.2 爬上去，检修走道在 y 2.2 —— 关卡里按位置走（groundY 给走道高度）
    for (const lx of [SP.m24.ladder[0], 116.4]) {
      for (let i = 0; i < 9; i++) S.box(0.5, 0.03, 0.03, M.metal, lx, 0.25 + i * 0.26, -9.28);
      for (const s of [-1, 1]) sc.add(tube(V3(lx + s * 0.25, 0, -9.28), V3(lx + s * 0.25, 3.2, -9.28), 0.02, M.metal));
    }
    fixture(S, V3(109.5, 3.9, -9.5), { color: 0x8a9a90, I: 0.5, lensE: 0.8, geo: new THREE.BoxGeometry(0.3, 0.04, 0.1) });
    // 出口：维修门 + 维修铃
    wallPlane(S, 118, -9.2, 118, -9.35, 0, 2.6, wl); wallPlane(S, 118, -10.25, 118, -10.4, 0, 2.6, wl);
    const xd = new THREE.Group(); xd.position.set(118, 0, -9.35); sc.add(dyn(xd)); S.exitDoor = xd;
    S.box(0.06, 2.1, 0.9, MSM({ color: 0x5a6a5e, roughness: 0.45, metalness: 0.5 }), 0, 1.05, -0.45, { parent: xd });
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8, 0, TAU, 0, Math.PI / 2), MSM({ color: 0xc8a040, roughness: 0.3, metalness: 0.9 })); bell.rotation.x = Math.PI; bell.position.set(117.9, 2.25, -9.6); sc.add(bell); S.bell = bell;
    // 室外泄压口 x 118..125
    plane(S, 7, 4, MSM({ map: rep(groundTexture(), 3, 2), roughness: 0.95, color: 0x5a5c54 }), 121.5, -0.01, -9.8);
    wallPlane(S, 118, -11.8, 125, -11.8, 0, 2.4, MSM({ color: 0x5a5e58, roughness: 0.9 })); wallPlane(S, 118, -7.8, 125, -7.8, 0, 2.4, MSM({ color: 0x5a5e58, roughness: 0.9 })); wallPlane(S, 125, -11.8, 125, -7.8, 0, 2.4, MSM({ color: 0x5a5e58, roughness: 0.9 }));
    S.box(1.4, 0.5, 0.9, M.darkSteel, 118.6, 0.25, -11.2, { solid: true });
    fixture(S, V3(122, 2.6, -9.8), { color: 0xffc890, I: 1.8, out: true, lensE: 3 });
  }
  return S;
}
function buildM23(renderer) {
  const P = SP.m23;
  const inLab = x => x > 59;
  const S = base(renderer, { seed: 2323, bounds: [-3.8, -14.6, 104.6, 5.5], fogD: 0.02,
    indoor: (x, z) => !(x > 59.5 && x < 66 && z > -1.3 && z < 5.7) && !(x > 118),
    ceil: (x, z) => (!inLab(x) ? BSM.h : (x > 74 && x < 92 && z < 0 ? 3.4 : 2.8)),
    zoneOf: x => (inLab(x) ? 'lab' : 'base'),
    ambIn: { hemi: 0.12, sky: 0xb8c4bc, gnd: 0x3a3e3a, moon: 0, fog: [0x0a0d0e, 0.02] },
    ambOut: { hemi: 0.06, sky: 0x4e5c6c, gnd: 0x16181a, moon: 0.1, fog: [0x0b1016, 0.03] } });
  const ready = addBasement(S);
  labMain(S, {});
  for (const f of S.fixtures) if (!f.zone) f.zone = f.pos.x > 59 ? 'lab' : 'base';
  // 桌上的副本、手电、旧表、干外衣、纸腕带
  const sc = S.scene, M = S.M;
  const copyT = ctex(512, 384, (g, w, h) => { g.fillStyle = '#ecead8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2a3a5a'; g.lineWidth = 3; g.strokeRect(40, 60, 420, 280); g.fillStyle = '#2a3a5a'; g.font = `bold 26px ${CN}`; g.fillText('主楼 · 公共路线（副本）', 40, 40); for (const [k, x] of [['A', 140], ['B', 240], ['C', 340]]) { g.strokeRect(x - 20, 120, 40, 40); g.fillText(k, x - 9, 150); } g.strokeStyle = '#c01a10'; g.lineWidth = 4; g.beginPath(); g.arc(240, 140, 34, 0, TAU); g.stroke(); g.fillStyle = '#c01a10'; g.fillText('B 隔间', 300, 300); });
  const copy = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.31), MSM({ map: copyT, roughness: 0.9 })); copy.rotation.set(-Math.PI / 2, 0, 0); copy.position.set(-1.05, 0.741, 0.38); sc.add(dyn(copy)); S.copy = copy; S.copyTex = copyT;
  const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.018, 0.2, 10), MSM({ color: 0x1a1a1a, roughness: 0.4, metalness: 0.6 })); torch.rotation.set(0, 0, Math.PI / 2); torch.position.set(-0.55, 0.76, 0.62); sc.add(dyn(torch)); S.torchProp = torch;
  const watch = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.006, 6, 14), MSM({ color: 0xc0a060, metalness: 0.9, roughness: 0.3 })); watch.rotation.x = Math.PI / 2; watch.position.set(-0.7, 0.745, 0.66); sc.add(dyn(watch)); S.watch = watch;
  const coat = new THREE.Mesh(roundedBox(0.4, 0.06, 0.3, 0.03), MSM({ color: 0x6a5a3a, roughness: 0.95 })); coat.position.set(-0.85, 0.77, 0.7); sc.add(dyn(coat)); S.coatFolded = coat;
  S.propsReady = Promise.all([resolveProps(S), ready]);
  return S;
}
function buildM24(renderer) {
  const S = base(renderer, { seed: 2424, bounds: SP.m24.bounds, fogD: 0.02,
    indoor: (x) => x < 118, ceil: (x, z) => (z < -9.0 && x > 101 ? 4.2 : 2.8),
    ambIn: { hemi: 0.12, sky: 0xb8c4bc, gnd: 0x3a3e3a, moon: 0, fog: [0x0a0d0e, 0.02] },
    ambOut: { hemi: 0.06, sky: 0x4e5c6c, gnd: 0x16181a, moon: 0.1, fog: [0x0b1016, 0.03] } });
  labMain(S, { passage: true });
  // 检修走道（维修梯绕路）：x 103.2..116.4，贴北墙 y 2.2 的窄格栅（观察口看不到这么高）
  const M = S.M;
  S.box(13.6, 0.05, 0.5, M.darkSteel, 109.8, 2.18, -9.45, { cast: false });
  for (let x = 103.5; x < 116.5; x += 1.6) S.scene.add(tube(V3(x, 2.2, -9.72), V3(x, 3.1, -9.72), 0.015, M.metal));
  S.scene.add(tube(V3(103.2, 3.1, -9.72), V3(116.4, 3.1, -9.72), 0.018, M.metal));
  S.propsReady = resolveProps(S);
  return S;
}

// =====================================================================
//  m25 · 警局侧室 01:20（act1-set 的 buildStation；霍普办公室当侧室，大厅的大地图桌当调查图）
// =====================================================================
function buildM25(renderer) {
  const S = buildStation(renderer);
  const sc = S.scene, P = SP.m25;
  const kraft = MSM({ color: 0xa8865a, roughness: 0.85 });
  const ev = [];
  // 县方签收用的折叠桌（大厅，霍普办公室东玻璃隔墙外）
  const tTop = new THREE.Mesh(roundedBox(0.76, 0.03, 1.2, 0.01), MSM({ color: 0x6a5640, roughness: 0.55 })); tTop.position.set(P.tray[0] + 0.15, 0.745, P.tray[1]); tTop.userData.dyn = true; sc.add(tTop);
  for (const [dx, dz] of [[-0.33, -0.55], [0.33, -0.55], [-0.33, 0.55], [0.33, 0.55]]) { const l = tube(V3(P.tray[0] + 0.15 + dx, 0, P.tray[1] + dz), V3(P.tray[0] + 0.15 + dx, 0.73, P.tray[1] + dz), 0.013, MSM({ color: 0x8d9290, roughness: 0.35, metalness: 0.8 })); l.userData.dyn = true; sc.add(l); }
  S.solids.push([P.tray[0] - 0.25, P.tray[1] - 0.62, P.tray[0] + 0.55, P.tray[1] + 0.62]);
  // 主门照片（批次号）、支路图（缺最近一版的关停页）、移交夹页（个体 011），私人页（夹页里单独一张）
  const photoT = ctex(320, 400, (g, w, h) => { g.fillStyle = '#f2efe6'; g.fillRect(0, 0, w, h); g.fillStyle = '#120808'; g.fillRect(16, 16, w - 32, h - 84); g.strokeStyle = '#3a3a3a'; g.lineWidth = 14; g.beginPath(); g.arc(w / 2, 150, 90, 0, TAU); g.stroke(); g.strokeStyle = '#d0281a'; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, 150, 70, 0.2, TAU - 0.4); g.stroke(); g.fillStyle = '#333'; g.font = `18px ${HAND}`; g.fillText('B3 · 0419 · 批 7-B3', 20, h - 34); });
  const drawT = ctex(400, 300, (g, w, h) => { g.fillStyle = '#20345a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d8e4f0'; g.lineWidth = 2; g.beginPath(); g.arc(280, 150, 40, 0, TAU); g.stroke(); g.strokeRect(30, 60, 100, 50); g.strokeRect(30, 190, 100, 50); g.fillStyle = '#d8e4f0'; g.font = `16px ${CN}`; g.fillText('体育馆', 40, 90); g.fillText('地窖', 40, 220); g.fillText('关停页：缺', 220, 270); });
  const folderT = paperTex(['个体 011', '1976 起 · 寻访纪录', '……', '收件'], { w: 256, h: 320, font: 24 });
  const privT = paperTex(['申请人签名：', '（重复七年）'], { w: 256, h: 320, font: 24, bg: '#f4eee0' });
  for (const [k, t, x, z, w, d] of [['photo', photoT, 2.95, 2.05, 0.1, 0.125], ['drawing', drawT, 3.2, 2.0, 0.2, 0.15], ['folder', folderT, 3.5, 2.08, 0.16, 0.2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), MSM({ map: t, roughness: 0.8 })); m.rotation.set(-Math.PI / 2, 0, 0); m.position.set(x, 0.79, z); m.userData.dyn = true; sc.add(m); ev.push(m); S['ev_' + k] = m;
  }
  const priv = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.19), MSM({ map: privT, roughness: 0.8 })); priv.rotation.set(-Math.PI / 2, 0, 0); priv.position.set(3.5, 0.792, 2.08); priv.userData.dyn = true; sc.add(priv); S.privPage = priv;
  const bag = makeBag(); bag.position.set(2.42, 0.83, 1.95); bag.rotation.set(-Math.PI / 2, 0, 0.2); sc.add(dyn(bag)); S.evBag = bag;
  // 县方签收托盘（证物台上）+ 复印件
  const tray = S.box(0.4, 0.04, 0.3, MSM({ color: 0x3a4a3a, roughness: 0.6 }), P.tray[0] + 0.15, 0.78, P.tray[1]); dyn(tray);
  const copies = new THREE.Mesh(roundedBox(0.22, 0.02, 0.3, 0.004), MSM({ color: 0xf0ece0, roughness: 0.9 })); copies.position.set(P.tray[0] + 0.15, 0.81, P.tray[1]); copies.visible = false; sc.add(dyn(copies)); S.copies = copies;
  // 调查图上的两个标记（体育馆 / 地窖支路）
  S.marks = {};
  for (const [k, x, z, col] of [['gym', 0.36, -0.22, 0xc01a10], ['cellar', -0.42, 0.18, 0x1a4ac0]]) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 10), MSM({ color: col, roughness: 0.4, emissive: col, emissiveIntensity: 0.4 }));
    pin.position.set(P.map[0] + x, 0.93, P.map[1] + z); pin.visible = false; sc.add(dyn(pin)); S.marks[k] = pin;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.06, 24), new THREE.MeshBasicMaterial({ color: col })); ring.rotation.x = -Math.PI / 2; ring.position.set(P.map[0] + x, 0.915, P.map[1] + z); ring.visible = false; sc.add(ring); pin.userData.ring = ring;
  }
  // 灯墙那晚的记录（乔伊斯）
  const recs = new THREE.Mesh(roundedBox(0.22, 0.02, 0.3, 0.004), MSM({ color: 0xe8dcb8, roughness: 0.9, map: paperTex(['R  U  N', '两短一长'], { w: 256, h: 320, font: 30 }) })); recs.position.set(P.map[0] + 0.55, 0.92, P.map[1] + 0.35); recs.visible = false; sc.add(dyn(recs)); S.joyceRecs = recs;
  return S;
}

// =====================================================================
//  m26 · 惠勒家地下室 01:40 → 16:30
// =====================================================================
function buildM26(renderer) {
  const P = SP.m26;
  const S = base(renderer, { seed: 2626, bounds: [-3.75, -3.15, 3.8, 3.15], fogD: 0.01, ceil: () => BSM.h, zoneOf: () => 'base',
    indoor: (x, z) => x > BSM.x0 - 0.05 && x < BSM.x1 + 0.05 && z > BSM.z0 && z < BSM.z1,
    ambIn: { hemi: 0.16, sky: 0xc8b8a0, gnd: 0x3a2a1a, moon: 0, fog: [0x0b0908, 0.01] } });
  const ready = addBasement(S);
  const sc = S.scene, M = S.M;
  // 落地门的锁（门内侧滑扣）+ 半开止挡
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.12), M.steel); lock.position.set(-0.03, 1.02, 0.9); S.basementDoor.add(lock); S.doorLock = lock;
  const stop = S.box(0.12, 0.05, 0.12, M.darkSteel, 4.55, 0.03, 0.3); dyn(stop); S.doorStop = stop;
  // 床位（地上的垫子 + 枕头 + 毯子）、小桌
  const bedM = MSM({ color: 0xd8d0c0, roughness: 0.95 });
  S.box(0.9, 0.14, 1.9, bedM, P.bed[0], 0.07, P.bed[1] - 0.2, { solid: true });
  S.box(0.5, 0.1, 0.3, MSM({ color: 0xece6da, roughness: 0.95 }), P.bed[0], 0.19, P.bed[1] + 0.55);
  const blanket = new THREE.Mesh(roundedBox(0.95, 0.05, 1.1, 0.02), MSM({ color: 0x4a6a8a, roughness: 0.95 })); blanket.position.set(P.bed[0], 0.17, P.bed[1] - 0.5); sc.add(dyn(blanket)); S.blanket = blanket;
  const blanketFold = new THREE.Mesh(roundedBox(0.4, 0.12, 0.3, 0.04), blanket.material); blanketFold.position.set(-3.3, 0.62, -1.6); sc.add(dyn(blanketFold)); S.blanketFold = blanketFold;
  const st = new THREE.Group(); st.position.set(P.table[0], 0, P.table[1]); sc.add(st);
  S.box(0.6, 0.03, 0.45, M.wood, 0, 0.5, 0, { parent: st }); for (const [dx, dz] of [[-0.26, -0.18], [0.26, -0.18], [-0.26, 0.18], [0.26, 0.18]]) S.box(0.03, 0.5, 0.03, M.wood, dx, 0.25, dz, { parent: st });
  S.solids.push([P.table[0] - 0.32, P.table[1] - 0.25, P.table[0] + 0.32, P.table[1] + 0.25]);
  // 托盘：水杯、一碟华夫饼（两块）、白骰
  const tray = new THREE.Group(); tray.position.set(-0.55, 0.737, 0.55); sc.add(dyn(tray)); S.tray = tray;
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.1, 14, 1, true), MSM({ color: 0xe8f0f2, roughness: 0.1, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false })); cup.position.set(0, 0.05, 0); sc.add(dyn(cup)); S.cup = cup;
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.033, 16), MSM({ color: 0x9fb6bc, roughness: 0.02, transparent: true, opacity: 0.7 })); water.rotation.x = -Math.PI / 2; water.position.y = 0.035; cup.add(water);
  const plateM = MSM({ color: 0xf2efe6, roughness: 0.3 });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.015, 24), plateM); sc.add(dyn(plate)); S.plate = plate;
  const wafM = MSM({ color: 0xc88a3a, roughness: 0.7, map: ctex(64, 64, (g, w, h) => { g.fillStyle = '#c88a3a'; g.fillRect(0, 0, w, h); g.fillStyle = '#9a6420'; for (let i = 0; i < w; i += 12) for (let j = 0; j < h; j += 12) g.fillRect(i + 2, j + 2, 8, 8); }) });
  S.waffles = [0, 1].map(i => { const w = new THREE.Mesh(roundedBox(0.09, 0.016, 0.09, 0.004), wafM); w.position.set(-0.025 + i * 0.05, 0.016, 0); plate.add(w); return w; });
  const d6 = new THREE.Mesh(roundedBox(0.016, 0.016, 0.016, 0.003), MSM({ color: 0xf2f0ea, roughness: 0.3 })); d6.visible = false; sc.add(dyn(d6)); S.whiteDie = d6;
  const empty = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.015, 24), plateM); empty.visible = false; sc.add(dyn(empty)); S.emptyPlate = empty;
  // 接线盖板（热水器边的纸箱后面）：旧检修印记，和体育馆的一样
  const coverT = ctex(256, 256, (g, w, h) => { g.fillStyle = '#8a8c84'; g.fillRect(0, 0, w, h); g.strokeStyle = '#4a4c44'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16); g.fillStyle = '#e8b820'; g.font = `bold 40px ${TYPE}`; g.fillText('CKT 7', 40, 120); g.font = `bold 30px ${TYPE}`; g.fillText('-B3 / 0419', 30, 170); grime(g, w, h, 0.3); });
  S.cover = decal(S, 0.32, 0.32, coverT, P.cover[0], 0.45, P.cover[1], -Math.PI / 2);
  const box = S.box(0.55, 0.5, 0.45, MSM({ color: 0xa8865a, roughness: 0.85 }), 3.62, 0.25, P.cover[1], {}); dyn(box); S.coverBox = box;
  S.solids.push([3.3, P.cover[1] - 0.3, 3.95, P.cover[1] + 0.3]);
  // 窗井（南墙高窗 x = −0.2，窗台 1.92）：外面的光从深夜换成下午
  const winL = fixture(S, V3(-0.2, 2.05, 3.2), { color: 0x506080, I: 0.25, lensE: 0, zone: 'base', geo: new THREE.SphereGeometry(0.001, 4, 2), dir: V3(0, -0.8, -1), angle: 0.8 });
  S.winLight = winL;
  const winGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.32), new THREE.MeshBasicMaterial({ color: 0x0a1020, transparent: true, opacity: 0.9 })); winGlow.position.set(-0.2, 2.08, 3.37); winGlow.rotation.y = Math.PI; sc.add(dyn(winGlow)); S.winGlow = winGlow;
  // 门外的探照灯（霍普降暗）
  addProp(S, 'portable_searchlight', { x: 5.6, z: 1.6, ry: -2.2, fit: { h: 1.1 }, solid: false, dyn: true });
  S.searchLight = fixture(S, V3(5.5, 1.2, 1.5), { color: 0xfff0d8, I: 4.0, out: false, zone: 'base', lensE: 0, geo: new THREE.SphereGeometry(0.001, 4, 2), dir: V3(-1, -0.25, -0.4), angle: 0.5 });
  plane(S, 5, 5, MSM({ color: 0x3a3c34, roughness: 0.95 }), 6.5, -0.01, 0.5);
  // 楼梯顶上的楼门（霍普轻轻带上）
  const upDoor = new THREE.Group(); upDoor.position.set(1.85, 2.35, -3.3); sc.add(dyn(upDoor)); S.upDoor = upDoor;
  S.box(1.1, 0.06, 0.04, MSM({ color: 0x5a3a24, roughness: 0.6 }), 0.55, 0, 0, { parent: upDoor });
  S.propsReady = Promise.all([resolveProps(S), ready]);
  return S;
}

// =====================================================================
//  m27 · 体育馆器材间 17:00（和 m17 同一间：7 × 5.5，北墙门洞 x 0.8..1.8）
//   感知画面（x = 40）：颠倒侧器材间下层 —— 更衣廊、排水隔板、粉笔路线、旧灯、器材清单「B 层」、立柱校徽、暖风格栅
// =====================================================================
function buildM27(renderer) {
  const P = SP.m27;
  const S = base(renderer, { seed: 2727, bounds: P.bounds, fogD: 0.02, zoneOf: x => (x > 20 ? 'v' : 'a'),
    indoor: () => true, ceil: x => (x > 20 ? 2.6 : 3.2),
    ambIn: { hemi: 0.16, sky: 0xc4ccc4, gnd: 0x4e4a40, moon: 0, fog: [0x0b0e10, 0.02] } });
  const M = S.M, sc = S.scene;
  // 房间
  const wm = M.wall;
  plane(S, 7, 5.5, MSM({ color: 0x8a7a5e, roughness: 0.7 }), 3.5, 0.001, 2.75); ceilPlane(S, 7, 5.5, MSM({ color: 0xcfcbc0, roughness: 0.9 }), 3.5, 3.2, 2.75);
  S.wall(0, 0, 7, 0, 3.2, {}); S.wall(0, 0, 0, 5.5, 3.2, {}); S.wall(7, 0, 7, 5.5, 3.2, {}); S.wallWithHole(0, 5.5, 7, 5.5, 0.8, 1.8, 2.15, 3.2, {});
  S.lintel = fixture(S, V3(1.3, 2.62, 5.34), { color: 0xe6efe0, I: 2.0, geo: new THREE.BoxGeometry(0.5, 0.06, 0.12), zone: 'a' });
  S.ceilLamp = fixture(S, V3(3.5, 3.05, 2.6), { color: 0xd8e2d4, I: 2.6, geo: new THREE.BoxGeometry(0.9, 0.05, 0.2), zone: 'a' });
  plane(S, 6, 5, MSM({ color: 0x6a5a3e, roughness: 0.6 }), 1.3, 0.0, 8.0);
  // 旧检修柜 + 回路牌 + 导管
  S.box(0.9, 1.4, 0.3, MSM({ color: 0x5a6660, roughness: 0.5, metalness: 0.5 }), P.panel[0], 1.0, 5.33, { solid: true });
  const plateT = signTexture([{ text: '体育馆旧检修回路 ↔ B3', font: `bold 38px ${CN}` }, { text: 'CKT 7-B3 / 0419', font: `bold 30px ${TYPE}` }], { w: 512, h: 160, bg: '#d8d2b8', fg: '#2a2a22' });
  decal(S, 0.62, 0.2, plateT, P.panel[0], 1.92, 5.17, Math.PI);
  sc.add(tube(V3(2.0, 2.65, 5.42), V3(7.0, 2.65, 5.42), 0.035, M.metal), tube(V3(P.panel[0] + 0.2, 1.7, 5.4), V3(P.panel[0] + 0.2, 2.65, 5.4), 0.035, M.metal));
  // 乔伊斯的备用灯（接在旧回路上，开关旁）
  const lampG = new THREE.Group(); lampG.position.set(P.lamp[0], 0, P.lamp[1]); sc.add(dyn(lampG));
  S.box(0.3, 0.6, 0.3, MSM({ color: 0x3a3a34, roughness: 0.6 }), 0, 0.3, 0, { parent: lampG });
  const bulbM = MSM({ color: 0x2a2010, emissive: 0xffd8a0, emissiveIntensity: 0.2, roughness: 0.3 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), bulbM); bulb.position.y = 0.68; lampG.add(bulb); S.joyceBulb = bulb;
  sc.add(tube(V3(P.lamp[0], 0.05, P.lamp[1]), V3(P.panel[0] - 0.1, 0.3, 5.2), 0.01, M.dark));
  S.joyceLamp = fixture(S, V3(P.lamp[0], 0.85, P.lamp[1]), { color: 0xffd8a0, I: 0.0, lensE: 0, zone: 'a', geo: new THREE.SphereGeometry(0.001, 4, 2) });
  const sw = S.box(0.1, 0.14, 0.04, MSM({ color: 0xe8e2d0, roughness: 0.5 }), P.panel[0] - 0.6, 1.2, 5.16); dyn(sw); S.switchBox = sw;
  // 静水金属盆、木箱、收音机（旋钮）、白骰
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.33, 0.17, 28, 1, true), MSM({ color: 0x9aa09c, roughness: 0.3, metalness: 0.85, side: THREE.DoubleSide }));
  basin.position.set(P.basin[0], 0.085, P.basin[1]); sc.add(basin);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.33, 28), MSM({ color: 0x7a807c, roughness: 0.3, metalness: 0.85 })); bottom.rotation.x = -Math.PI / 2; bottom.position.set(P.basin[0], 0.005, P.basin[1]); sc.add(bottom);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.385, 28), MSM({ color: 0x15262c, roughness: 0.02, metalness: 0.4, transparent: true, opacity: 0.85 })); water.rotation.x = -Math.PI / 2; water.position.set(P.basin[0], 0.15, P.basin[1]); sc.add(dyn(water)); S.basinWater = water;
  S.solids.push([P.basin[0] - 0.4, P.basin[1] - 0.4, P.basin[0] + 0.4, P.basin[1] + 0.4]);
  S.box(0.5, 0.44, 0.4, M.wood, P.seat[0], 0.22, P.seat[1] - 0.12);
  S.box(0.4, 0.4, 0.4, M.wood, P.die[0] + 0.1, 0.2, P.die[1]);
  const radio = new THREE.Group(); radio.position.set(P.radio[0], 0, P.radio[1]); sc.add(dyn(radio)); S.radio = radio;
  S.box(0.3, 0.17, 0.1, MSM({ color: 0x3a2e24, roughness: 0.6 }), 0, 0.085, 0, { parent: radio });
  S.box(0.2, 0.1, 0.01, MSM({ color: 0x111111, roughness: 0.4 }), -0.03, 0.09, 0.052, { parent: radio });
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 14), M.steel); knob.rotation.x = Math.PI / 2; knob.position.set(0.105, 0.1, 0.06); radio.add(knob); S.knob = knob;
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.06, 0.003), M.red); needle.position.set(-0.1, 0.09, 0.058); radio.add(needle); S.needle = needle;
  const die = new THREE.Mesh(roundedBox(0.02, 0.02, 0.02, 0.004), MSM({ color: 0xf2f0ea, roughness: 0.3 })); die.position.set(P.die[0], 0.41, P.die[1]); sc.add(dyn(die)); S.die = die;
  // 架子、篮球、锥桶、垫子
  for (const y of [0.4, 1.1, 1.8]) S.box(0.5, 0.04, 2.6, M.wood, 6.7, y, 2.6, { cast: false });
  for (const z of [1.35, 3.85]) S.box(0.04, 1.9, 0.04, M.wood, 6.95, 0.95, z);
  S.solids.push([6.4, 1.2, 7, 4.0]);
  const ballM = MSM({ color: 0xc0581c, roughness: 0.7 });
  for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), ballM); b.position.set(6.7, 1.24, 1.7 + i * 0.45); sc.add(b); }
  S.box(1.0, 0.6, 1.8, MSM({ color: 0x2a4a7a, roughness: 0.85 }), 0.75, 0.3, 1.2, { solid: true });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.42, 14), MSM({ color: 0xe0541a, roughness: 0.6 })); cone.position.set(1.0, 0.21, 3.5); sc.add(cone);
  // 脱页的体育馆平面（麦克画地标）
  const planT = ctex(512, 384, (g, w, h) => { g.fillStyle = '#ece8d8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2a3a5a'; g.lineWidth = 3; g.strokeRect(30, 40, 300, 220); g.strokeRect(340, 40, 140, 120); g.fillStyle = '#2a3a5a'; g.font = `bold 24px ${CN}`; g.fillText('体育馆', 120, 150); g.fillText('器材间', 360, 100); });
  const plan = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.31), MSM({ map: planT, roughness: 0.9 })); plan.rotation.x = -Math.PI / 2; plan.position.set(2.25, 0.62, 2.15); sc.add(dyn(plan)); S.gymPlan = plan; S.gymPlanTex = planT;
  S.box(0.6, 0.6, 0.45, M.wood, 2.25, 0.3, 2.2);
  // ---- 感知画面：颠倒侧器材间下层（x = 40 一带）
  const VX = P.vision[0];
  const v = new THREE.Group(); sc.add(v); S.vision = v;
  const udW = MSM({ color: 0x3a4652, roughness: 0.95, emissive: 0x081016, emissiveIntensity: 1 });
  const udF = MSM({ color: 0x2a3238, roughness: 0.9 });
  // 更衣廊（x 34..40, z −1..1）→ 下层（x 40..46, z −2.5..2.5）
  const add = m => { v.add(m); return m; };
  const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return add(o); };
  box(12, 0.05, 5, udF, VX, -0.02, 0); box(12, 0.05, 5, udW, VX, 2.6, 0);
  box(12, 2.6, 0.1, udW, VX, 1.3, -2.5); box(12, 2.6, 0.1, udW, VX, 1.3, 2.5); box(0.1, 2.6, 5, udW, VX + 6, 1.3, 0); box(0.1, 2.6, 5, udW, VX - 6, 1.3, 0);
  for (let i = 0; i < 6; i++) box(0.5, 1.9, 0.45, MSM({ color: 0x4a5866, roughness: 0.6, metalness: 0.4 }), VX - 5 + i * 0.55, 0.95, -2.2);
  // 排水隔板
  const grate = box(1.2, 0.03, 0.8, M.darkSteel, VX + 1.5, 0.02, 0.6);
  for (let i = 0; i < 8; i++) box(0.02, 0.035, 0.8, M.dark, VX + 1.0 + i * 0.14, 0.04, 0.6);
  // 粉笔路线（林道 → 拜尔斯家 → 学校）
  const chalkT = ctex(512, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(235,235,225,.85)'; g.lineWidth = 5; g.beginPath(); g.moveTo(30, 200); g.quadraticCurveTo(140, 120, 230, 150); g.quadraticCurveTo(330, 180, 460, 70); g.stroke(); g.fillStyle = 'rgba(235,235,225,.9)'; g.font = `bold 28px ${CN}`; g.fillText('林道', 20, 240); g.fillText('家', 210, 200); g.fillText('学校', 420, 50); g.beginPath(); g.arc(460, 70, 14, 0, TAU); g.fill(); });
  const chalk = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.7), new THREE.MeshBasicMaterial({ map: chalkT, transparent: true, depthWrite: false })); chalk.rotation.x = -Math.PI / 2; chalk.position.set(VX - 0.6, 0.012, 0.9); add(chalk); S.chalk = chalk;
  // 器材清单（「B 层」）、立柱校徽、暖风格栅
  const listT = paperTex(['器材清单', 'B 层 · 下层储物', '垫子 6 / 球 12', '跳箱 2'], { w: 384, h: 384, bg: '#c8c4b0', font: 28, red: [1] });
  S.equipList = decal(S, 0.55, 0.55, listT, VX + 3.2, 1.35, -2.44, 0, { parent: v, glow: 0.12 });
  const pil = box(0.4, 2.6, 0.4, udW, VX + 2.2, 1.3, 1.4);
  const crestT = ctex(256, 256, (g, w, h) => { g.fillStyle = '#2a3a2a'; g.fillRect(0, 0, w, h); g.fillStyle = '#c8a840'; g.beginPath(); g.moveTo(128, 20); g.lineTo(220, 70); g.lineTo(200, 190); g.lineTo(128, 236); g.lineTo(56, 190); g.lineTo(36, 70); g.closePath(); g.fill(); g.fillStyle = '#2a3a2a'; g.font = 'bold 54px serif'; g.fillText('HMS', 72, 150); grime(g, w, h, 0.35); });
  S.crest = decal(S, 0.36, 0.36, crestT, VX + 2.2, 1.55, 1.19, Math.PI, { parent: v, glow: 0.1 });
  const grille = box(0.9, 0.5, 0.05, M.darkSteel, VX + 4.6, 0.35, 2.44);
  for (let i = 0; i < 6; i++) box(0.88, 0.02, 0.06, M.dark, VX + 4.6, 0.15 + i * 0.08, 2.42);
  S.grillePos = V3(VX + 4.6, 0.35, 2.2);
  // 威尔头顶的旧灯（重复灯闪）
  const oldLampM = MSM({ color: 0x2a2010, emissive: 0xffd8a0, emissiveIntensity: 0.1, roughness: 0.3 });
  const oldLamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), oldLampM); oldLamp.position.set(VX + 3.2, 2.4, 0.0); add(oldLamp); S.willBulb = oldLamp;
  add(tube(V3(VX + 3.2, 2.47, 0), V3(VX + 3.2, 2.6, 0), 0.006, M.dark));
  S.willLamp = fixture(S, V3(VX + 3.2, 2.3, 0), { color: 0xffd0a0, I: 0.1, lensE: 0, zone: 'v', geo: new THREE.SphereGeometry(0.001, 4, 2) });
  fixture(S, V3(VX - 3, 2.3, 0), { color: 0x7890b0, I: 1.2, lensE: 0, zone: 'v', geo: new THREE.SphereGeometry(0.001, 4, 2) });
  fixture(S, V3(VX + 1, 2.3, -1), { color: 0x6a80a0, I: 0.9, lensE: 0, zone: 'v', geo: new THREE.SphereGeometry(0.001, 4, 2) });
  // 浮尘 + 墙上的灰絮
  const sn = 200, sg = new THREE.BufferGeometry(), sp = new Float32Array(sn * 3);
  for (let i = 0; i < sn; i++) sp.set([VX - 6 + rnd() * 12, rnd() * 2.5, -2.4 + rnd() * 4.8], i * 3);
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const spores = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xd0d8e0, size: 0.025, transparent: true, opacity: 0.75, depthWrite: false })); spores.frustumCulled = false; spores.userData.noBlock = true; add(spores);
  S.anim.push(dt => { if (!v.visible) return; const p = sg.attributes.position; for (let i = 0; i < sn; i++) { let y = p.getY(i) + dt * 0.04; if (y > 2.5) y = 0; p.setY(i, y); } p.needsUpdate = true; });
  for (let i = 0; i < 18; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.04, 0.6 + rnd(), 5), MSM({ color: 0x1e262c, roughness: 1 })); s.position.set(VX - 5.5 + rnd() * 11, 2.2, rnd() < 0.5 ? -2.4 : 2.4); add(s); }
  // 瘪水壶、空饼干袋（威尔塞回口袋前放在地上）
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.2, 10), MSM({ color: 0x5a6a4a, roughness: 0.5, metalness: 0.4 })); can.scale.set(1, 1, 0.7); can.position.set(VX + 0.6, 0.1, -0.4); add(can); S.canteen = can;
  const bagC = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.01, 0.2), MSM({ color: 0xc8a040, roughness: 0.6 })); bagC.position.set(VX + 0.8, 0.01, -0.2); add(bagC); S.crackers = bagC;
  v.visible = true;
  return S;
}

export function buildSet(mission, renderer) {
  const f = { m21: buildM21, m22: buildM22, m23: buildM23, m24: buildM24, m25: buildM25, m26: buildM26, m27: buildM27 }[mission] || buildM21;
  return f(renderer);
}

