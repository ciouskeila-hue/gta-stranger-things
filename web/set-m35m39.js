// set-m35m39.js — 终局 m35–m39 的布景（F 批）
//   m35 实验室侧门：楼梯 → 冷却阀间（警示灯、踏板下的压力、两名维护员、沉重门页）→ 侧门外的接收口（担架、签字本）+ 专线控制台（技师、布伦纳的钥匙位）
//   m36–m39 体育馆两界：现实侧（x 0 附近）正场、北看台、计分板、南门（医护）、器材间（专线灯、旧回路插座、副站控制件、门框）、外设备间
//            颠倒侧（x +200，同一格局）：更衣通道 → 北看台（诱饵平车停的台口）、断裂的看台边板压着下层门、B 层（威尔、校徽柱、器材表、暖风格栅）、空球场
//            实验室锁环控制位（x −100）：机械锁环、解除柄、本地授权钥匙、专线
//   门框：现实侧器材间西墙 x = −20（z −1..1），对应颠倒侧 x = 180
import * as THREE from './vendor/three.module.min.js';
import { Stage, canvas, speckle, grime, signTexture, wallTextures, wainscotTexture, floorTextures, concreteTextures, groundTexture, roundedBox } from './prologue-set.js';
import { makeLightRig } from './levelkit.js';
import { makePoliceCar, makeAmbulance } from './act1-set.js';
import { makeVan } from './set-m10.js';
import { makeMonster } from './set-m28m33.js';
import { paperTex } from './set-m33a-m34.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const MSM = o => new THREE.MeshStandardMaterial(o);
let seed = 3535;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const CN = '"Microsoft YaHei","PingFang SC",sans-serif';
const TYPE = '"Courier New",Courier,monospace';
export const UD = 200;           // 颠倒侧的 x 偏移
export const SP = {
  m35: { stairs: [0, 3.5], valve: [0, -9], w1: [-3.2, -10.6], w2: [3.4, -11.2], heavy: [0, -6.2], safe: -5.0, side: [0, 4], recv: [0, 9.5], stretcher: [2.2, 9.2], book: [-1.6, 9.0], hot: [11, -1], tech: [12.6, 0.2], brenner: [13.4, -2.4], bounds: [-7.5, -13.5, 15.5, 14] },
  gym: { court: [0, 0], er: { x0: -20, x1: -13, z0: -2.75, z1: 2.75 }, frameX: -20, frame: [-20, 0], plug: [-15.6, 2.55], table: [-16.5, 0.2], lamps: [-14.2, -2.2], southDoor: [0, -8], medics: [0, -14], shed: [24, -15], north: 10, bleach: { z0: 8, z1: 12 }, score: [14, 2.8, 0], bLevel: { x0: 6 + UD, x1: 16 + UD, z0: -22, z1: -12 }, will: [14.2 + UD, -20.6], crest: [9 + UD, -14.0], list: [12 + UD, -21.8], grille: [15.2 + UD, -21.6], boardDoor: [10 + UD, -8.0], lab: [-100, 0], bounds: [-120, -30, 230, 20] },
};

function ctex(w, h, draw, srgb = true) { const c = canvas(w, h), g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function rep(t, x, y) { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(x, y); c.needsUpdate = true; return c; }
function tube(a, b, r, mat, seg = 8) { const d = b.clone().sub(a), len = d.length(); const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize()); m.castShadow = true; m.receiveShadow = true; return m; }
function fixture(S, pos, o = {}) {
  const lensM = MSM({ color: o.shadeCol || 0x1a1a14, emissive: o.color || 0xffd8a0, emissiveIntensity: 1, roughness: 0.6, side: THREE.DoubleSide });
  const lens = new THREE.Mesh(o.geo || new THREE.SphereGeometry(0.06, 12, 8), lensM); lens.position.copy(pos); (o.parent || S.scene).add(lens);
  const f = { pos: pos.clone(), color: o.color || 0xffd8a0, I: o.I ?? 2, power: 1, lens, lensE: o.lensE ?? 4, r: 0.06, angle: o.angle, spotUp: o.spotUp ?? 0.02, dir: o.dir, dist: o.dist, flicker: !!o.flicker };
  if (o.out) S.outdoorFix.push(f); else S.fixtures.push(f);
  return f;
}
function plane(S, w, d, mat, x, y, z, ry = 0, parent) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, y, z); m.receiveShadow = true; (parent || S.scene).add(m); return m; }
function decal(S, w, h, map, x, y, z, ry = 0, o = {}) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), MSM({ map, roughness: 0.85, emissive: o.glow ? 0xffffff : 0x000000, emissiveMap: o.glow ? map : null, emissiveIntensity: o.glow || 0, side: o.double ? THREE.DoubleSide : THREE.FrontSide, transparent: !!o.alpha })); m.position.set(x, y, z); m.rotation.y = ry; (o.parent || S.scene).add(m); return m; }
function wallB(S, x0, z0, x1, z1, h, mat, solid = true, y0 = 0) { const len = Math.hypot(x1 - x0, z1 - z0); const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, 0.14), mat); m.position.set((x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2); m.rotation.y = -Math.atan2(z1 - z0, x1 - x0); m.receiveShadow = true; m.castShadow = true; S.scene.add(m); if (solid) S.solids.push([Math.min(x0, x1) - 0.07, Math.min(z0, z1) - 0.07, Math.max(x0, x1) + 0.07, Math.max(z0, z1) + 0.07]); return m; }
function mats() {
  const wt = wallTextures(), ft = floorTextures(), ct = concreteTextures();
  return { wall: MSM({ map: wt.map, normalMap: wt.normalMap, roughness: 0.85 }), conc: MSM({ map: rep(ct.map, 3, 2), normalMap: rep(ct.normalMap, 3, 2), roughness: 0.92 }), ctex: ct,
    metal: MSM({ color: 0x8c918e, roughness: 0.38, metalness: 0.75 }), steel: MSM({ color: 0xb8bcbc, roughness: 0.22, metalness: 0.9 }), dark: MSM({ color: 0x1c1d1e, roughness: 0.6 }), darkSteel: MSM({ color: 0x3a3c3e, roughness: 0.4, metalness: 0.8 }),
    wood: MSM({ color: 0x6a4a2c, roughness: 0.7 }), court: MSM({ map: ctex(512, 512, (g, w, h) => { g.fillStyle = '#c8945a'; g.fillRect(0, 0, w, h); for (let i = 0; i < w; i += 16) { g.fillStyle = `rgba(90,50,20,${0.08 + (i % 48 ? 0 : 0.06)})`; g.fillRect(i, 0, 1, h); } speckle(g, w, h, 900, 0.05, '80,40,10'); }), roughness: 0.42 }),
    paper: MSM({ color: 0xefe9d8, roughness: 0.95 }), red: MSM({ color: 0x9a1c16, roughness: 0.5 }), yellow: MSM({ color: 0xe2b322, roughness: 0.55 }), glass: MSM({ color: 0x9fb4bc, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false }),
    tube: MSM({ color: 0xffffff, emissive: 0xeef4ea, emissiveIntensity: 1, roughness: 0.4 }) };
}
function base(renderer, o) {
  seed = o.seed || 3535;
  const S = new Stage(renderer), scene = S.scene;
  scene.background = new THREE.Color(o.bg ?? 0x05070a); scene.fog = new THREE.FogExp2(o.fog ?? 0x0b0e10, o.fogD ?? 0.02);
  S.outdoorFix = []; S.fixtures = [];
  S.lights = makeLightRig(scene, { shadowSize: 1024, torch: !!o.torch });
  const M = mats(); S.M = M;
  S.mats.wall = M.wall; S.mats.wainscot = MSM({ map: wainscotTexture(), roughness: 0.7 }); S.mats.metalLight = M.metal; S.mats.tube = M.tube;
  S.indoor = o.indoor || (() => true); S.zoneOf = o.zoneOf || (() => 'a'); S.ceilingAt = o.ceil || (() => 3);
  S.bounds = o.bounds; S.bakeRegion = null; S.groundY = o.groundY || (() => 0);
  S.ambIn = o.ambIn || { hemi: 0.2, sky: 0xc9d2cc, gnd: 0x55594f, moon: 0, fog: [0x0b0e10, 0.012] };
  S.ambOut = o.ambOut || { hemi: 0.08, sky: 0x4e5c6c, gnd: 0x16181a, moon: 0.12, fog: [0x0b1016, 0.02] };
  S.propsReady = Promise.resolve(); S.anim = [];
  S.update = (dt, cam) => { for (const f of S.anim) f(dt, cam); };
  return S;
}
function redRing(S, r, pos, ry = 0) { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 8, 64), MSM({ color: 0x300000, emissive: 0xff2a12, emissiveIntensity: 2.4, roughness: 0.4, transparent: true })); m.position.copy(pos); m.rotation.y = ry; m.userData.noBlock = true; S.scene.add(m); return m; }
function spores(S, x0, x1, z0, z1, n = 260, h = 3.5) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) p.set([x0 + rnd() * (x1 - x0), rnd() * h, z0 + rnd() * (z1 - z0)], i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xd0d8e0, size: 0.03, transparent: true, opacity: 0.7, depthWrite: false })); pts.frustumCulled = false; pts.userData.noBlock = true; S.scene.add(pts);
  S.anim.push(dt => { const a = g.attributes.position; for (let i = 0; i < n; i++) { let y = a.getY(i) + dt * 0.05; if (y > h) y = 0; a.setY(i, y); } a.needsUpdate = true; });
  return pts;
}

// =====================================================================
//  m35 · 专线接力（实验室侧门 / 冷却阀间 / 接收口 / 专线控制台）
// =====================================================================
function buildM35(renderer) {
  const P = SP.m35;
  const S = base(renderer, { seed: 3535, bounds: P.bounds, fogD: 0.02, indoor: (x, z) => z < 4.2, ceil: (x, z) => (z < -4 ? 3.0 : 2.8),
    ambIn: { hemi: 0.12, sky: 0xb8c4bc, gnd: 0x3a3e3a, moon: 0, fog: [0x0a0d0e, 0.02] }, ambOut: { hemi: 0.08, sky: 0x4e5c6c, gnd: 0x16181a, moon: 0.12, fog: [0x0b1016, 0.02] } });
  const M = S.M, sc = S.scene;
  const tile = MSM({ map: rep(floorTextures().map, 6, 6), roughness: 0.5, color: 0xa8aca4 }), lw = MSM({ color: 0xb8bcb4, roughness: 0.8 });
  // 冷却阀间 x −6..6, z −12..−4；安全线 z = −5
  plane(S, 12, 8, tile, 0, 0.001, -8);
  wallB(S, -6, -12, 6, -12, 3, lw); wallB(S, -6, -12, -6, -4, 3, lw); wallB(S, 6, -12, 6, -4, 3, lw);
  wallB(S, -6, -4, -1.0, -4, 3, lw); wallB(S, 1.0, -4, 6, -4, 3, lw);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), MSM({ color: 0x5a5e58, roughness: 0.9 })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 3, -8); sc.add(ceil);
  for (let x = -5; x <= 5; x += 2.5) S.scene.add(tube(V3(x, 2.6, -12), V3(x, 2.6, -4.2), 0.08, M.metal));
  // 冷却阀、踏板（压力积在下面）
  S.valves = [-3.6, 0, 3.6].map(x => { const v = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.4, 16), M.darkSteel); v.position.set(x, 0.7, -11.3); sc.add(v); S.solids.push([x - 0.45, -11.8, x + 0.45, -10.8]); return v; });
  S.plates = [];
  for (let i = 0; i < 6; i++) { const p = S.box(1.6, 0.05, 1.0, MSM({ color: 0x5a5a56, roughness: 0.5, metalness: 0.6 }), -4 + i * 1.6, 0.03, -8.4, { cast: false }); S.plates.push(p); }
  S.safeLine = plane(S, 12, 0.12, M.yellow, 0, 0.01, P.safe);
  S.warns = [[-5.6, -6], [5.6, -6], [0, -11.8]].map(([x, z]) => fixture(S, V3(x, 2.5, z), { color: 0xff7020, I: 0, geo: new THREE.CylinderGeometry(0.08, 0.1, 0.12, 12) }));
  // 沉重门页（z = −4，x −1..1）
  const hd = new THREE.Group(); hd.position.set(-1.0, 0, -4); sc.add(hd); S.heavyDoor = hd;
  S.box(2.0, 2.4, 0.18, MSM({ color: 0x6a7068, roughness: 0.4, metalness: 0.7 }), 1.0, 1.2, 0, { parent: hd });
  // 楼梯走廊 x −1..1, z −4..4（楼梯只做斜面视觉）
  plane(S, 2, 8, tile, 0, 0.001, 0);
  wallB(S, -1, -4, -1, 4, 2.8, lw); wallB(S, 1, -4, 1, -1.4, 2.8, lw); wallB(S, 1, 1.4, 1, 4, 2.8, lw);
  for (let i = 0; i < 8; i++) S.box(2, 0.18, 0.3, MSM({ color: 0x8a8a84, roughness: 0.8 }), 0, 0.09 + i * 0.18, 2.4 + i * 0.3, { cast: false });
  fixture(S, V3(0, 2.6, -1), { color: 0xd8e6d4, I: 1.6, geo: new THREE.BoxGeometry(0.5, 0.04, 0.12) });
  fixture(S, V3(0, 2.8, -8), { color: 0xd8e6d4, I: 1.2, geo: new THREE.BoxGeometry(0.9, 0.05, 0.2) });
  // 侧门外接收口 z 4..14
  plane(S, 16, 10, MSM({ map: rep(groundTexture(), 4, 3), roughness: 0.95, color: 0x5a5c54 }), 0, -0.01, 9);
  S.box(16, 4, 0.3, MSM({ color: 0xd8dcd4, roughness: 0.8 }), 0, 2, 4.15, { cast: false });
  S.box(1.6, 2.3, 0.2, M.dark, 0, 1.15, 4.0); // 侧门洞（黑）
  S.stretcher = new THREE.Group(); S.stretcher.position.set(P.stretcher[0], 0, P.stretcher[1]); sc.add(S.stretcher);
  S.box(0.7, 0.08, 2.0, M.steel, 0, 0.8, 0, { parent: S.stretcher }); S.box(0.72, 0.22, 1.9, MSM({ color: 0xe8ecea, roughness: 0.9 }), 0, 0.95, 0, { parent: S.stretcher });
  for (const [dx, dz] of [[-0.3, -0.85], [0.3, -0.85], [-0.3, 0.85], [0.3, 0.85]]) S.stretcher.add(tube(V3(dx, 0.08, dz), V3(dx, 0.78, dz), 0.015, M.steel));
  S.medStretchers = [0, 1].map(i => { const g = new THREE.Group(); g.position.set(-4 - i * 1.2, 0, 8.6); sc.add(g); S.box(0.7, 0.08, 2.0, M.steel, 0, 0.8, 0, { parent: g }); S.box(0.7, 0.06, 1.9, MSM({ color: 0x5a7aa0, roughness: 0.9 }), 0, 0.87, 0, { parent: g }); return g; });
  const tbl = S.box(1.2, 0.05, 0.7, M.wood, P.book[0], 0.85, P.book[1], { solid: true }); for (const s of [-1, 1]) S.box(0.05, 0.85, 0.05, M.wood, P.book[0] + s * 0.55, 0.425, P.book[1]);
  S.book = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.24), MSM({ map: paperTex(['转运签字本', 'HPD-83-1108-B', '芭芭拉·霍兰德', '县方签收：______'], { w: 512, h: 384, red: [2] }), roughness: 0.9 })); S.book.rotation.x = -Math.PI / 2; S.book.position.set(P.book[0], 0.88, P.book[1]); sc.add(S.book);
  const amb = makeAmbulance() || makeVan(); amb.position.set(-5.5, 0, 12); amb.rotation.y = Math.PI / 2; sc.add(amb); S.ambulance = amb;
  const cty = makePoliceCar(); cty.position.set(5.5, 0, 12.2); cty.rotation.y = -Math.PI / 2; sc.add(cty);
  S.solids.push([-8.5, 11, -2.5, 13], [3, 11.2, 8, 13.2]);
  fixture(S, V3(0, 3.2, 4.6), { color: 0xffd8a0, I: 4, out: true, geo: new THREE.CylinderGeometry(0.1, 0.12, 0.14, 12) });
  S.ambLight = fixture(S, V3(-5.5, 2.4, 12), { color: 0xff2020, I: 0, out: true, geo: new THREE.SphereGeometry(0.01) });
  // 专线控制台（x 8..15，z −4..2；门在 x = 8）
  plane(S, 7, 6, tile, 11.5, 0.001, -1);
  wallB(S, 8, -4, 15, -4, 2.8, lw); wallB(S, 15, -4, 15, 2, 2.8, lw); wallB(S, 8, 2, 15, 2, 2.8, lw); wallB(S, 8, -4, 8, -2.4, 2.8, lw); wallB(S, 8, -0.4, 8, 2, 2.8, lw);
  const c2 = new THREE.Mesh(new THREE.PlaneGeometry(7, 6), MSM({ color: 0x5a5e58, roughness: 0.9 })); c2.rotation.x = Math.PI / 2; c2.position.set(11.5, 2.8, -1); sc.add(c2);
  S.box(3.0, 0.95, 0.8, MSM({ color: 0x5a5e5a, roughness: 0.5, metalness: 0.5 }), P.hot[0], 0.48, P.hot[1], { solid: true });
  S.hotLamp = fixture(S, V3(P.hot[0] - 0.8, 1.05, P.hot[1] + 0.2), { color: 0x30ff50, I: 0.2, geo: new THREE.BoxGeometry(0.08, 0.05, 0.03) });
  S.box(0.25, 0.18, 0.2, M.dark, P.hot[0] + 0.4, 1.05, P.hot[1]);
  S.yellowLine = plane(S, 3.6, 0.1, M.yellow, 12.2, 0.01, -0.4);
  S.keyPost = S.box(0.3, 1.1, 0.3, M.darkSteel, P.brenner[0] + 0.4, 0.55, P.brenner[1] - 0.2, { solid: true });
  fixture(S, V3(11.5, 2.7, -1), { color: 0xd8e6d4, I: 1.8, geo: new THREE.BoxGeometry(0.8, 0.04, 0.2) });
  // 走廊连到控制台（x 1..8，z −2.4..−0.4）
  plane(S, 7, 2, tile, 4.5, 0.001, -1.4); wallB(S, 1, -2.4, 8, -2.4, 2.8, lw); wallB(S, 1, -0.4, 8, -0.4, 2.8, lw, true);
  return S;
}

// =====================================================================
//  m36–m39 · 体育馆两界 + 实验室锁环控制位
// =====================================================================
function gymSide(S, X, ud) {
  const M = S.M, sc = S.scene, G = SP.gym;
  const dk = c => (ud ? new THREE.Color(c).multiplyScalar(0.32).getHex() : c);
  const wallM = ud ? MSM({ color: 0x2c343c, roughness: 0.95, emissive: 0x060a10, emissiveIntensity: 1 }) : MSM({ color: 0xc8c0a8, roughness: 0.85 });
  const floorM = ud ? MSM({ color: 0x2a2620, roughness: 0.8 }) : M.court;
  // 正场 x −14..14, z −8..8；北看台 z 8..12；高 8
  plane(S, 28, 16, floorM, X, 0.002, 0);
  if (!ud) { const lineM = MSM({ color: 0xf2f0e8, roughness: 0.5 }); for (const [w, d, x, z] of [[28, 0.08, 0, -7.9], [28, 0.08, 0, 7.9], [0.08, 16, 0, 0], [0.08, 16, -13.9, 0], [0.08, 16, 13.9, 0]]) plane(S, w, d, lineM, X + x, 0.004, z); const cc = new THREE.Mesh(new THREE.RingGeometry(1.75, 1.83, 40), lineM); cc.rotation.x = -Math.PI / 2; cc.position.set(X, 0.005, 0); sc.add(cc); }
  if (ud) { wallB(S, X - 14, -8, X - 1.2, -8, 8, wallM); wallB(S, X + 1.2, -8, X + 9.2, -8, 8, wallM); wallB(S, X + 10.8, -8, X + 14, -8, 8, wallM); wallB(S, X + 9.2, -8, X + 10.8, -8, 5.8, wallM, false, 2.2); }
  else { wallB(S, X - 14, -8, X - 1.2, -8, 8, wallM); wallB(S, X + 1.2, -8, X + 14, -8, 8, wallM); }
  wallB(S, X + 14, -8, X + 14, 12, 8, wallM); wallB(S, X - 14, 12, X + 14, 12, 8, wallM);
  wallB(S, X - 14, -8, X - 14, -2.75, 8, wallM); wallB(S, X - 14, -0.9, X - 14, 12, 8, wallM); wallB(S, X - 14, -2.75, X - 14, -0.9, 5.85, wallM, false, 2.15);
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(28, 20), MSM({ color: ud ? 0x1a2028 : 0xb8b4a8, roughness: 0.9 })); ce.rotation.x = Math.PI / 2; ce.position.set(X, 8, 2); sc.add(ce);
  // 北看台（台阶）
  for (let i = 0; i < 4; i++) S.box(26, 0.5 + i * 0.5, 1.0, MSM({ color: dk(0x6a5a44), roughness: 0.8 }), X, (0.5 + i * 0.5) / 2, G.bleach.z0 + 0.5 + i * 1.0, { solid: i === 0, cast: false });
  S.solids.push([X - 13, G.bleach.z0 + 1.0, X + 13, G.bleach.z1]);
  // 计分板（东墙）
  const sb = decal(S, 3.0, 1.4, ctex(512, 240, (g, w, h) => { g.fillStyle = '#101010'; g.fillRect(0, 0, w, h); g.fillStyle = ud ? '#3a1a10' : '#ff5a30'; g.font = 'bold 80px Courier New'; g.fillText('00', 40, 120); g.fillText('00', 330, 120); g.fillStyle = ud ? '#3a3a3a' : '#e8e0c0'; g.font = 'bold 28px Arial'; g.fillText('HOME   TIGERS   GUEST', 60, 200); }), X + 13.92, 5.0, 0, -Math.PI / 2, { glow: ud ? 0.05 : 0.6 });
  S.box(0.6, 2.4, 3.6, MSM({ color: dk(0x2a2a2a), roughness: 0.6 }), X + 13.5, 1.2, 3.0, { solid: true });   // 计分台（颠倒侧怪物从后面绕出来）
  // 篮架
  for (const s of [-1, 1]) { S.scene.add(tube(V3(X + s * 13.2, 0, 0), V3(X + s * 13.2, 3.9, 0), 0.08, M.metal)); S.box(0.06, 1.05, 1.8, MSM({ color: dk(0xe8e8e8), roughness: 0.3, transparent: true, opacity: 0.8 }), X + s * 12.6, 3.6, 0); }
  // 灯
  for (const [x, z] of [[-8, -4], [0, -4], [8, -4], [-8, 4], [0, 4], [8, 4]]) fixture(S, V3(X + x, 7.6, z), { color: ud ? 0x6a80a0 : 0xe8f0e8, I: ud ? 0.5 : 3.2, lensE: ud ? 0.2 : 2.6, zone: ud ? 'v' : 'a', geo: new THREE.CylinderGeometry(0.35, 0.45, 0.3, 14) });
  // 器材间（x −20..−14 → 用 er 区域），东墙门洞通正场
  const er = G.er;
  plane(S, er.x1 - er.x0 + 1, er.z1 - er.z0, ud ? floorM : MSM({ color: 0x8a7a5e, roughness: 0.7 }), X + (er.x0 + er.x1) / 2 - 0.5, 0.002, 0);
  wallB(S, X + er.x0, er.z0, X - 14, er.z0, 3.2, wallM); wallB(S, X + er.x0, er.z1, X - 14, er.z1, 3.2, wallM);
  // 西墙：门框（z −1..1）两边是墙
  wallB(S, X + er.x0, er.z0, X + er.x0, -1.05, 3.2, wallM); wallB(S, X + er.x0, 1.05, X + er.x0, er.z1, 3.2, wallM); wallB(S, X + er.x0, -1.05, X + er.x0, 1.05, 0.9, wallM, false, 2.3);
  const erc = new THREE.Mesh(new THREE.PlaneGeometry(7, 5.5), MSM({ color: ud ? 0x1a2028 : 0xcfcbc0, roughness: 0.9 })); erc.rotation.x = Math.PI / 2; erc.position.set(X - 17, 3.2, 0); sc.add(erc);
  fixture(S, V3(X - 17, 3.05, 0), { color: ud ? 0x6a80a0 : 0xd8e2d4, I: ud ? 0.4 : 2.2, zone: ud ? 'v' : 'a', geo: new THREE.BoxGeometry(0.9, 0.05, 0.2) });
  // 门框（钢框）
  const fm = MSM({ color: 0x4a4c4a, roughness: 0.4, metalness: 0.8 });
  S.box(0.2, 2.3, 0.12, fm, X + er.x0 + 0.05, 1.15, -1.05); S.box(0.2, 2.3, 0.12, fm, X + er.x0 + 0.05, 1.15, 1.05); S.box(0.2, 0.12, 2.2, fm, X + er.x0 + 0.05, 2.3, 0);
  if (!ud) {
    // 现实侧：门框后面原有的挡板（实心板面）
    S.backPlate = S.box(0.08, 2.2, 2.0, MSM({ color: 0x7a7c78, roughness: 0.6, metalness: 0.4 }), X + er.x0 - 0.15, 1.1, 0);
    S.solids.push([X + er.x0 - 0.25, -1.05, X + er.x0 - 0.05, 1.05]);
    // 器材间：桌（地图）、旧回路插座、副站控制件、三段灯、专线
    S.box(1.4, 0.05, 0.9, M.wood, X + G.table[0], 0.78, G.table[1], { solid: true }); for (const a of [-1, 1]) for (const b of [-1, 1]) S.box(0.05, 0.78, 0.05, M.wood, X + G.table[0] + a * 0.62, 0.39, G.table[1] + b * 0.38);
    S.planMap = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8), MSM({ map: ctex(768, 512, (g, w, h) => { g.fillStyle = '#e6e0c8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2a3550'; g.lineWidth = 3; g.strokeRect(40, 60, 320, 380); g.strokeStyle = '#6a2a2a'; g.strokeRect(408, 60, 320, 380); g.fillStyle = '#2a3550'; g.font = `bold 22px ${CN}`; g.fillText('现实侧 · 体育馆', 60, 46); g.fillStyle = '#6a2a2a'; g.fillText('颠倒侧 · 同一座体育馆', 420, 46); g.font = `18px ${CN}`; g.fillText('B 层', 640, 420); g.fillText('北看台', 520, 100); g.fillText('空球场', 520, 260); g.fillStyle = '#2a3550'; g.fillText('安全线', 70, 400); g.fillText('器材间', 70, 250); }), roughness: 0.9 }));
    S.planMap.rotation.x = -Math.PI / 2; S.planMap.position.set(X + G.table[0], 0.81, G.table[1]); sc.add(S.planMap);
    S.planLines = new THREE.Group(); sc.add(S.planLines); S.planLines.position.set(X + G.table[0], 0.815, G.table[1]);
    S.plug = S.box(0.3, 0.3, 0.12, MSM({ color: 0x5a6660, roughness: 0.5, metalness: 0.5 }), X + G.plug[0], 0.5, G.plug[1]);
    decal(S, 0.46, 0.14, signTexture([{ text: 'CKT 7-B3 · 副站', font: `bold 32px ${TYPE}` }], { w: 384, h: 96, bg: '#d8d2b8', fg: '#2a2a22' }), X + G.plug[0], 0.8, G.plug[1] - 0.075, Math.PI);
    S.ctrl = S.box(0.4, 0.5, 0.3, MSM({ color: 0x3a4a3a, roughness: 0.5, metalness: 0.5 }), X + G.plug[0] + 0.8, 0.25, G.plug[1] - 0.3); S.ctrl.visible = false;
    S.lampsG = [0, 1, 2].map(i => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), MSM({ color: 0x2a2010, emissive: 0xffd8a0, emissiveIntensity: 0.2 })); m.position.set(X + G.lamps[0] - i * 0.5, 0.9, G.lamps[1]); sc.add(m); return { m, f: fixture(S, m.position.clone().add(V3(0, 0.1, 0)), { color: 0xffd8a0, I: 0, lensE: 0, geo: new THREE.SphereGeometry(0.001) }) }; });
    S.hotline = S.box(0.25, 0.35, 0.15, M.dark, X - 13.3, 1.4, 2.4); S.hotLamp = fixture(S, V3(X - 13.3, 1.65, 2.32), { color: 0x30ff50, I: 0.8, geo: new THREE.BoxGeometry(0.05, 0.04, 0.02) });
    S.yellow = plane(S, 0.1, 2.4, M.yellow, X + er.x0 + 1.0, 0.012, 0);
    S.ruler = S.box(1.6, 0.04, 0.06, M.yellow, X + er.x0 + 1.2, 1.2, 0); S.ruler.visible = false;
    S.blanket = S.box(0.6, 0.14, 0.5, MSM({ color: 0x4a6a8a, roughness: 0.95 }), X + er.x0 + 2.0, 0.07, 1.8); S.water = S.box(0.08, 0.22, 0.08, MSM({ color: 0x9ab0c8, roughness: 0.1, transparent: true, opacity: 0.6 }), X + er.x0 + 2.4, 0.11, 1.9);
    // 低轨 + 平车（诱饵）
    for (const s of [-0.3, 0.3]) S.box(5, 0.04, 0.05, M.metal, X + er.x0 + 1.5, 0.02, s, { cast: false });
    // 南门：医护
    const md = makeVan(); md.position.set(X, 0, G.medics[1] - 2); md.rotation.y = 0; sc.add(md); S.medVan = md;
    plane(S, 6, 8, MSM({ map: rep(groundTexture(), 2, 3), roughness: 0.95, color: 0x5a5c54 }), X, -0.01, -12);
    wallB(S, X - 1.2, -8, X - 1.2, -16, 3, wallM); wallB(S, X + 1.2, -8, X + 1.2, -16, 3, wallM);
    S.medLight = fixture(S, V3(X, 2.6, -13), { color: 0xff2020, I: 0, out: true, geo: new THREE.SphereGeometry(0.01) });
    S.medLight2 = fixture(S, V3(X, 2.6, -13), { color: 0x2040ff, I: 0, out: true, geo: new THREE.SphereGeometry(0.01) });
    // 外设备间（36E：乔纳森取重装备）
    const sh = G.shed;
    plane(S, 8, 6, MSM({ map: rep(groundTexture(), 2, 2), roughness: 0.95, color: 0x5a5c54 }), X + sh[0], -0.005, sh[1]);
    wallB(S, X + sh[0] - 2, sh[1] - 2, X + sh[0] + 2, sh[1] - 2, 2.6, M.conc); wallB(S, X + sh[0] - 2, sh[1] - 2, X + sh[0] - 2, sh[1] + 1.5, 2.6, M.conc); wallB(S, X + sh[0] + 2, sh[1] - 2, X + sh[0] + 2, sh[1] + 1.5, 2.6, M.conc);
    S.rpgCrate = new THREE.Group(); S.rpgCrate.position.set(X + sh[0], 0, sh[1] - 1.2); sc.add(S.rpgCrate);
    S.box(1.4, 0.6, 0.8, MSM({ color: 0x3a4a2a, roughness: 0.6 }), 0, 0.3, 0, { parent: S.rpgCrate });
    S.rpgLid = new THREE.Group(); S.rpgLid.position.set(0, 0.6, -0.4); S.rpgCrate.add(S.rpgLid); S.box(1.42, 0.05, 0.82, MSM({ color: 0x3a4a2a, roughness: 0.6 }), 0, 0, 0.41, { parent: S.rpgLid });
    S.rpgs = [0, 1].map(i => { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 10), MSM({ color: 0x3a4030, roughness: 0.6 })); r.rotation.z = Math.PI / 2; r.position.set(0, 0.45, -0.15 + i * 0.3); S.rpgCrate.add(r); return r; });
    S.cart = new THREE.Group(); S.cart.position.set(X + sh[0] + 1.6, 0, sh[1] + 0.8); sc.add(S.cart);
    S.box(1.0, 0.08, 1.4, M.metal, 0, 0.5, 0, { parent: S.cart }); for (const [dx, dz] of [[-0.42, -0.6], [0.42, -0.6], [-0.42, 0.6], [0.42, 0.6]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 10), M.dark); w.rotation.z = Math.PI / 2; w.position.set(dx, 0.08, dz); S.cart.add(w); }
    S.cartLoad = S.box(0.9, 0.4, 1.2, MSM({ color: 0x3a4a2a, roughness: 0.6 }), 0, 0.74, 0, { parent: S.cart }); S.cartLoad.visible = false;
    fixture(S, V3(X + sh[0], 2.4, sh[1] + 1.8), { color: 0xffd8a0, I: 3, out: true });
  } else {
    // 颠倒侧：黑蔓、浮尘、红光；断裂的看台边板压着下层门；B 层
    spores(S, X - 20, X + 14, -22, 12, 520, 7);
    const vineM = MSM({ color: 0x120a0a, roughness: 0.5 });
    for (let i = 0; i < 30; i++) { const x = X - 13 + rnd() * 26, z = rnd() < 0.5 ? -7.8 : 11.8; const c = new THREE.CatmullRomCurve3([V3(x, 0, z), V3(x + (rnd() - 0.5), 2 + rnd() * 2, z + (z < 0 ? 0.2 : -0.2)), V3(x + (rnd() - 0.5) * 2, 4 + rnd() * 3, z)]); sc.add(new THREE.Mesh(new THREE.TubeGeometry(c, 10, 0.05 + rnd() * 0.05, 5), vineM)); }
    fixture(S, V3(X, 6, 0), { color: 0x8a1810, I: 1.2, zone: 'v', lensE: 0, geo: new THREE.SphereGeometry(0.001) });
    // 北看台下的台口（诱饵平车停的地方）
    S.cartStop = V3(X - 6, 0, 7.4);
    // 下层门（东南角 x 10, z −8）+ 断裂的看台边板
    S.box(1.6, 2.2, 0.1, MSM({ color: 0x1a1a1a, roughness: 1 }), X + 10, 1.1, -7.95);
    S.board = new THREE.Group(); S.board.position.set(X + 10, 0, -7.4); sc.add(S.board);
    S.box(2.6, 0.12, 0.6, MSM({ color: 0x3a3028, roughness: 0.9 }), 0, 1.0, 0, { parent: S.board }); S.board.rotation.z = 0.5;
    // 格栅（38A / 38B：念力送进地槽）
    S.grilleG = new THREE.Group(); S.grilleG.position.set(X + 10, 0, -6.9); sc.add(S.grilleG);
    for (let i = 0; i < 9; i++) S.grilleG.add(tube(V3(-1.2 + i * 0.3, 0, 0), V3(-1.2 + i * 0.3, 2.4, 0), 0.025, M.darkSteel));
    S.grilleG.add(tube(V3(-1.25, 2.4, 0), V3(1.25, 2.4, 0), 0.03, M.darkSteel), tube(V3(-1.25, 0.2, 0), V3(1.25, 0.2, 0), 0.03, M.darkSteel));
    S.grilleG.position.y = 2.5;
    S.slot = S.box(2.8, 0.04, 0.2, M.dark, X + 10, 0.01, -6.9, { cast: false });
    // B 层（x 6..16，z −22..−12）：校徽柱、器材表、暖风格栅、粉笔路线 —— 和 m27 感知画面里同一处
    const B = SP.gym.bLevel;
    plane(S, B.x1 - B.x0, B.z1 - B.z0, MSM({ color: 0x22262a, roughness: 0.9 }), (B.x0 + B.x1) / 2, 0.002, (B.z0 + B.z1) / 2);
    wallB(S, B.x0, B.z0, B.x1, B.z0, 2.6, wallM); wallB(S, B.x0, B.z0, B.x0, B.z1, 2.6, wallM); wallB(S, B.x1, B.z0, B.x1, B.z1, 2.6, wallM); wallB(S, B.x0, B.z1, X + 9.2, B.z1, 2.6, wallM); wallB(S, X + 10.8, B.z1, B.x1, B.z1, 2.6, wallM);
    // 连接下层门（z −8）到 B 层（z −12）的短廊
    plane(S, 1.6, 4, MSM({ color: 0x22262a, roughness: 0.9 }), X + 10, 0.002, -10); wallB(S, X + 9.2, -8, X + 9.2, -12, 2.6, wallM); wallB(S, X + 10.8, -8, X + 10.8, -12, 2.6, wallM);
    const bc = new THREE.Mesh(new THREE.PlaneGeometry(B.x1 - B.x0, B.z1 - B.z0 + 4), MSM({ color: 0x14181c, roughness: 0.9 })); bc.rotation.x = Math.PI / 2; bc.position.set((B.x0 + B.x1) / 2, 2.6, (B.z0 + B.z1) / 2 + 2); sc.add(bc);
    const G2 = SP.gym;
    S.box(0.5, 2.6, 0.5, wallM, G2.crest[0], 1.3, G2.crest[1], { solid: true });
    decal(S, 0.38, 0.38, ctex(256, 256, (g, w, h) => { g.fillStyle = '#2a3a2a'; g.fillRect(0, 0, w, h); g.fillStyle = '#c8a840'; g.beginPath(); g.moveTo(128, 20); g.lineTo(220, 70); g.lineTo(200, 190); g.lineTo(128, 236); g.lineTo(56, 190); g.lineTo(36, 70); g.closePath(); g.fill(); g.fillStyle = '#2a3a2a'; g.font = 'bold 54px serif'; g.fillText('HMS', 72, 150); grime(g, w, h, 0.35); }), G2.crest[0], 1.55, G2.crest[1] - 0.26, Math.PI, { glow: 0.1 });
    decal(S, 0.55, 0.55, paperTex(['器材清单', 'B 层 · 下层储物', '垫子 6 / 球 12', '跳箱 2'], { w: 384, h: 384, bg: '#c8c4b0', red: [1] }), G2.list[0], 1.35, G2.list[1] + 0.13, 0, { glow: 0.12 });
    S.box(0.9, 0.5, 0.06, M.darkSteel, G2.grille[0], 0.35, G2.grille[1]);
    S.box(1.4, 1.1, 0.12, MSM({ color: 0x2a2e30, roughness: 0.8 }), G2.will[0] - 0.9, 0.55, G2.will[1] + 0.2, { solid: true });  // 隔板
    decal(S, 1.4, 0.7, ctex(512, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(235,235,225,.85)'; g.lineWidth = 5; g.beginPath(); g.moveTo(30, 200); g.quadraticCurveTo(140, 120, 230, 150); g.quadraticCurveTo(330, 180, 460, 70); g.stroke(); g.fillStyle = 'rgba(235,235,225,.9)'; g.font = `bold 28px ${CN}`; g.fillText('林道', 20, 240); g.fillText('家', 210, 200); g.fillText('学校', 420, 50); }), G2.will[0] - 2.4, 0.012, G2.will[1] + 1.4, 0, { alpha: true }).rotation.x = -Math.PI / 2;
    S.bLamp = fixture(S, V3(G2.will[0] - 1.6, 2.3, G2.will[1] + 1.0), { color: 0xffd0a0, I: 0.25, zone: 'v', lensE: 0, geo: new THREE.SphereGeometry(0.001) });
    S.floorLamps = [0, 1, 2, 3].map(i => fixture(S, V3(X + 10, 0.1, -9 - i * 1.0 - (i > 2 ? 2 : 0)), { color: 0xffe0a0, I: 0.1, zone: 'v', lensE: 2, geo: new THREE.BoxGeometry(0.2, 0.03, 0.08) }));
    // 更衣通道（器材间 → 北看台下）
    S.box(0.1, 2.6, 6, wallM, X - 13.6, 1.3, 7, { cast: false });
    // 重装备阵地（球场西南）
    S.position = V3(X - 6, 0, -5);
  }
}
function buildGym(renderer, mission) {
  const G = SP.gym;
  const S = base(renderer, { seed: 3636, bounds: G.bounds, fogD: 0.012, fog: 0x0b0e10, zoneOf: x => (x > UD / 2 ? 'v' : 'a'),
    indoor: (x, z) => !(z < -8.2 && Math.abs(x % UD) < 30 && x < UD / 2) && !(x > 18 && x < 32 && z < -10), ceil: (x, z) => (x > UD / 2 && z < -11 ? 2.6 : (x < UD / 2 && x > -21 && x < -13 ? 3.2 : 8)),
    ambIn: { hemi: 0.16, sky: 0xc4ccc4, gnd: 0x4e4a40, moon: 0, fog: [0x0b0e10, 0.01] }, ambOut: { hemi: 0.08, sky: 0x4e5c6c, gnd: 0x16181a, moon: 0.12, fog: [0x0b1016, 0.02] } });
  S.scene.environment = null;
  gymSide(S, 0, false);
  gymSide(S, UD, true);
  // 两侧门框里的红轮廓（同一道临时裂口的两面）
  S.rings = [0, UD].map(X => { const r = redRing(S, 1.0, V3(X + G.er.x0 + 0.08, 1.15, 0), Math.PI / 2); r.scale.set(1, 1.15, 1); r.visible = false; return r; });
  S.riftFill = [0, UD].map(X => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.2), MSM({ color: 0x000000, emissive: 0x401008, emissiveIntensity: 1, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); m.position.set(X + G.er.x0 + 0.07, 1.15, 0); m.rotation.y = Math.PI / 2; m.userData.noBlock = true; S.scene.add(m); return m; });
  // 实验室锁环控制位（x −100）
  const L0 = G.lab[0], M = S.M;
  plane(S, 14, 10, MSM({ map: rep(floorTextures().map, 4, 3), roughness: 0.5, color: 0x9a9e98 }), L0, 0.001, 0);
  for (const [a, b, c, d] of [[-7, -5, 7, -5], [-7, 5, 7, 5], [-7, -5, -7, 5], [7, -5, 7, 5]]) wallB(S, L0 + a, b, L0 + c, d, 4, MSM({ color: 0xb8bcb4, roughness: 0.8 }));
  const lc = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), MSM({ color: 0x5a5e58, roughness: 0.9 })); lc.rotation.x = Math.PI / 2; lc.position.set(L0, 4, 0); S.scene.add(lc);
  S.labRing = new THREE.Group(); S.labRing.position.set(L0, 2.0, -3.8); S.scene.add(S.labRing);
  S.labRing.add(new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.14, 12, 48), M.darkSteel));
  S.claws = []; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, c = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.2), M.steel); c.position.set(Math.cos(a) * 1.55, Math.sin(a) * 1.55, 0.1); c.rotation.z = a; S.labRing.add(c); S.claws.push(c); }
  S.labRift = redRing(S, 1.25, V3(L0, 2.0, -3.75)); S.labRift.scale.set(1, 1, 1);
  S.box(3.0, 0.95, 0.8, MSM({ color: 0x5a5e5a, roughness: 0.5, metalness: 0.5 }), L0, 0.48, 0.5, { solid: true });
  S.lever = new THREE.Group(); S.lever.position.set(L0 + 0.8, 1.0, 0.5); S.scene.add(S.lever); S.lever.add(tube(V3(0, 0, 0), V3(0, 0.5, 0.1), 0.03, M.red)); S.lever.rotation.x = 0.6;
  S.labKey = S.box(0.06, 0.14, 0.03, M.steel, L0 - 0.8, 1.05, 0.5);
  for (const [x, z] of [[-3, 0], [3, 0]]) S.troffer(L0 + x, z, 3.98, 0);
  S.labAlarm = fixture(S, V3(L0, 3.6, -3.6), { color: 0xff2010, I: 0, geo: new THREE.CylinderGeometry(0.08, 0.1, 0.1, 12) });
  // 怪物（颠倒侧）
  S.monster = makeMonster(); S.monster.visible = false; S.scene.add(S.monster);
  // 平车（诱饵）+ 训练包 / 血包
  S.baitCart = new THREE.Group(); S.scene.add(S.baitCart);
  S.box(0.8, 0.06, 1.0, M.metal, 0, 0.18, 0, { parent: S.baitCart }); for (const [dx, dz] of [[-0.32, -0.4], [0.32, -0.4], [-0.32, 0.4], [0.32, 0.4]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10), M.dark); w.rotation.z = Math.PI / 2; w.position.set(dx, 0.06, dz); S.baitCart.add(w); }
  S.baitBag = S.box(0.6, 0.3, 0.5, MSM({ color: 0x2a3a5a, roughness: 0.8 }), 0, 0.36, 0, { parent: S.baitCart });
  S.bloodPack = S.box(0.2, 0.06, 0.14, MSM({ color: 0x7a0a0a, roughness: 0.3, emissive: 0x200000 }), 0.15, 0.52, 0.1, { parent: S.baitCart }); S.bloodPack.visible = false;
  S.baitCart.position.set(G.er.x0 + 2.5, 0, 0);
  // 重装备车（乔纳森推过门）
  S.heavyCart = new THREE.Group(); S.scene.add(S.heavyCart); S.box(1.0, 0.08, 1.4, M.metal, 0, 0.5, 0, { parent: S.heavyCart }); S.box(0.9, 0.4, 1.2, MSM({ color: 0x3a4a2a, roughness: 0.6 }), 0, 0.74, 0, { parent: S.heavyCart }); S.heavyCart.visible = false;
  S.tarp = S.box(1.0, 0.04, 1.3, MSM({ color: 0x5a5a3a, roughness: 0.9 }), 0, 0.96, 0, { parent: S.heavyCart });
  return S;
}

export function buildSet(mission, renderer) {
  if (mission === 'm35') return buildM35(renderer);
  return buildGym(renderer, mission);
}
