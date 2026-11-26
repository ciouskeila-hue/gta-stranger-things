// set-m28m33.js — 第五幕 m28–m33 的布景（D 批次，主会话）
//   每关一个独立的小场景（Stage），局部坐标；只做剧本里写到、玩家看得见的东西：
//   m28 警局值班台（校区挂图、电台、信封）+ 车棚 + 镇外封闭工路（三段：抬起的接板 / 左右移动的障板 / 路闸）+ 南瓜地田埂外沿
//   m29 南瓜地（田埂、冒气的沟、藤蔓、靴印、运输轮痕、遮泥板后的旧检修线警示牌、转接口、地窖门与红线）
//   m30 地窖现世侧（梯子、两台冷却柜、转接口与金属闸板、红线圈、低货架、台沿的破布、吊链活动挡片、标记牌）
//   m31 警局应急处置室（处置床、支路图、桌灯和处置单、体育馆图、电话、工具袋）
//   m32 地窖外侧隔离控制台（控制桌、观察玻璃、裂口与闸板、废物热处理装置、服务柜、侧面通行闸、院门、掩体）
//   m33 霍兰德家（玄关小凳、衣钩、餐桌与物证、外廊、乔纳森的车）
import * as THREE from './vendor/three.module.min.js';
import { Stage, canvas, speckle, grime, signTexture, wallTextures, wainscotTexture, floorTextures, concreteTextures, asphaltTexture, groundTexture } from './prologue-set.js';
import { makeLightRig } from './levelkit.js';
import { makePoliceCar } from './act1-set.js';
import { makeVan } from './set-m10.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const MSM = o => new THREE.MeshStandardMaterial(o);
let seed = 2833;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const TYPE = '"Courier New",Courier,monospace';
const CN = '"Microsoft YaHei","PingFang SC",sans-serif';

// 校区挂图：贴图坐标 → 墙面坐标（挂图 4.8 × 1.6 m，中心 (0, 1.6, 4.86)，面朝 -z）
const mapPt = (u, v) => [+(2.4 - u / 768 * 4.8).toFixed(2), +(1.6 + (0.5 - v / 256) * 1.6).toFixed(2)];

export const SP = {
  m28: {
    hope0: [0, -2.2], disp0: [-2.2, -3.0], desk: [0, -3.9], envelope: [0.7, -3.75],
    map: { outer: mapPt(70, 140), north: mapPt(400, 46), south: mapPt(400, 214) },
    door: [6, 0], carport: [11.5, 1.5], hopeGarage: [4.6, 0.2],
    roadX: 14, roadHalf: 4, start: [14, -10], seg2: [14, -100], seg3: [14, -200],
    plates: [[11.8, -40, 3.4, 4], [16.2, -58, 3.4, 4], [11.8, -78, 3.4, 4]], joint: -90,
    movers: [{ z: -125, w: 3.6, amp: 2.3, sp: 1.25, ph: 0 }, { z: -150, w: 3.6, amp: 2.3, sp: 1.05, ph: 2.1 }, { z: -175, w: 3.6, amp: 2.3, sp: 1.45, ph: 4.0 }],
    chicane: [[11.2, -218, 2.2, 1.2], [16.8, -236, 2.2, 1.2], [11.2, -252, 2.2, 1.2], [16.8, -264, 2.2, 1.2]],
    gateZ: -275, park: [14, -312], tapeZ: -318, bounds: [-8, -345, 30, 10],
  },
  m29: {
    car: [0, 2.5], hope0: [-1.5, 1.2], ridgeX: -5,
    furrow: [[4, -6], [4.5, -14], [3.4, -20], [2.5, -27], [2, -31.6]],
    vine: [5.7, -12], prints: [4.9, -18.6], flap: [1.0, -26.8], adapter: [3.4, -30.6], hatch: [2, -33.2],
    bounds: [-14, -40, 14, 8],
  },
  m30: {
    ladder: [-2.6, 4.3], cabs: [[-2.9, -0.6], [-2.9, -2.0]], gate: [0, -4.75], ring: [0, 1.15, -4.55], shelf: [2.7, -1.2],
    obsA: [-1.7, -1.3], obsB: [2.2, -2.7], table: [1.0, -3.4], cloth0: [0.9, -3.3], cloth1: [3.2, -3.55], sign: [3.75, -2.9],
    baffle: { x0: -1.2, x1: 3.9, z: 3.0 }, bounds: [-3.75, -4.55, 3.75, 4.75],
  },
  m31: {
    hope0: [-0.6, 0.4], medic0: [-1.6, 0.9], desk: [0, -2.4], planMap: [-0.5, -2.45], lamp: [0.9, -2.55], phone: [-1.6, -2.5],
    gymMap: [3.85, 0.4], bag: [-3.1, 2.0], door: [0, 3.5], bed: [-3.0, -0.6], bounds: [-3.8, -3.3, 3.8, 3.3],
  },
  m32: {
    hope0: [-3.2, 3.4], keeper0: [2.8, 0.6], console: [0, -2.9], cabinet: [2.3, -3.2], sideGate: [6.5, -2.6], waitArea: [10, 6.5],
    car: [-4.5, 1.8], eqBox: [-4.6, 4.4], yardGate: [0, 12.5], vanStop: [1.5, 15], countyStop: [9.5, 11],
    covers: [[-5.5, 6.5, 1.6, 1.0], [4.8, 7.2, 1.6, 1.0], [-1.6, 8.8, 1.4, 1.0], [2.6, 10.2, 1.6, 1.0], [-7.6, 9.6, 1.4, 1.0], [-1.8, 2.0, 1.4, 0.9], [2.4, 3.2, 1.4, 0.9]],
    spots: [[-5.5, 7.4], [4.8, 8.1], [-1.6, 9.7], [2.6, 11.1], [-7.6, 10.5]],
    bounds: [-11.5, -3.6, 13.5, 16],
  },
  m33: {
    hope0: [0, -4.4], holland0: [-1.9, -1.7], nancy0: [-1.5, -2.4], stool: [-1.5, -2.45], hook: [-2.4, -2.85], table: [0.9, 0.9],
    porch: [0, -4.2], car: [2.6, -9.5], bounds: [-3.8, -12, 3.8, 2.8],
  },
};

// ---------------------------------------------------------------- 小工具
function ctex(w, h, draw, srgb = true) { const c = canvas(w, h), g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function rep(t, x, y) { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(x, y); c.needsUpdate = true; return c; }
function tube(a, b, r, mat, seg = 8) {
  const d = b.clone().sub(a), len = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize());
  m.castShadow = true; m.receiveShadow = true; return m;
}
function fixture(S, pos, o = {}) {
  const lensM = MSM({ color: o.shadeCol || 0x1a1a14, emissive: o.color || 0xffd8a0, emissiveIntensity: 1, roughness: 0.6, side: THREE.DoubleSide });
  const lens = new THREE.Mesh(o.geo || new THREE.SphereGeometry(0.06, 12, 8), lensM); lens.position.copy(pos); lens.castShadow = false; (o.parent || S.scene).add(lens);
  const f = { pos: pos.clone(), color: o.color || 0xffd8a0, I: o.I ?? 2, power: 1, lens, lensE: o.lensE ?? 4, r: 0.06, angle: o.angle, spotUp: o.spotUp ?? 0.02, dir: o.dir, dist: o.dist, flicker: !!o.flicker };
  if (o.out) S.outdoorFix.push(f); else S.fixtures.push(f);
  return f;
}
function plane(S, w, d, mat, x, y, z, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, y, z); m.receiveShadow = true; S.scene.add(m); return m;
}
function decal(S, w, h, map, x, y, z, ry = 0, o = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), MSM({ map, roughness: 0.85, emissive: o.glow ? 0xffffff : 0x000000, emissiveMap: o.glow ? map : null, emissiveIntensity: o.glow || 0, side: o.double ? THREE.DoubleSide : THREE.FrontSide, transparent: !!o.alpha }));
  m.position.set(x, y, z); m.rotation.y = ry; (o.parent || S.scene).add(m); return m;
}
function paperTex(lines, { w = 512, h = 384, bg = '#f2eddf', ink = '#1e2a52', title = null, red = [] } = {}) {
  return ctex(w, h, g => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    let y = 44;
    if (title) { g.fillStyle = '#222'; g.font = `bold 26px ${CN}`; g.fillText(title, 16, y); y += 38; }
    lines.forEach((ln, i) => { g.fillStyle = red.includes(i) ? '#b0231a' : ink; g.font = `${ln.length > 22 ? 18 : 22}px ${CN}`; g.fillText(ln, 18, y + i * 32); });
    speckle(g, w, h, 400, 0.06, '80,70,50'); grime(g, w, h, 0.05);
  });
}
function mats() {
  const wt = wallTextures(), ft = floorTextures(), ct = concreteTextures();
  return {
    wall: MSM({ map: wt.map, normalMap: wt.normalMap, roughness: 0.85 }),
    wainscot: MSM({ map: wainscotTexture(), roughness: 0.7 }),
    floor: MSM({ map: rep(ft.map, 6, 1), roughnessMap: rep(ft.roughnessMap, 6, 1), roughness: 0.55 }),
    conc: MSM({ map: rep(ct.map, 3, 2), normalMap: rep(ct.normalMap, 3, 2), roughness: 0.92 }),
    ctex: ct,
    metal: MSM({ color: 0x8c918e, roughness: 0.38, metalness: 0.75 }),
    steel: MSM({ color: 0xb8bcbc, roughness: 0.22, metalness: 0.9 }),
    dark: MSM({ color: 0x1c1d1e, roughness: 0.6 }),
    wood: MSM({ color: 0x6a4a2c, roughness: 0.7 }),
    paper: MSM({ color: 0xefe9d8, roughness: 0.95 }),
    red: MSM({ color: 0x9a1c16, roughness: 0.5 }),
    yellow: MSM({ color: 0xe2b322, roughness: 0.55 }),
    white: MSM({ color: 0xe8e8e2, roughness: 0.8 }),
    glass: MSM({ color: 0x9fb4bc, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false }),
    tube: MSM({ color: 0xffffff, emissive: 0xeef4ea, emissiveIntensity: 1, roughness: 0.4 }),
    mud: MSM({ map: rep(groundTexture(), 10, 10), color: 0x5a4a38, roughness: 0.97 }),
    asphalt: MSM({ map: rep(asphaltTexture(), 2, 40), roughness: 0.85 }),
  };
}
function base(renderer, o) {
  seed = o.seed || 2833;
  const S = new Stage(renderer), scene = S.scene;
  scene.background = new THREE.Color(o.bg ?? 0x05070a); scene.fog = new THREE.FogExp2(o.fog ?? 0x0b0e10, o.fogD ?? 0.03);
  S.outdoorFix = []; S.fixtures = [];
  S.lights = makeLightRig(scene, { shadowSize: 1024, torch: !!o.torch });
  const M = mats(); S.M = M;
  S.mats.wall = M.wall; S.mats.wainscot = M.wainscot; S.mats.metalLight = M.metal; S.mats.tube = M.tube;
  S.indoor = o.indoor || (() => true); S.zoneOf = () => 'a'; S.ceilingAt = o.ceil || (() => 3);
  S.bounds = o.bounds; S.bakeRegion = null; S.groundY = o.groundY || (() => 0);
  S.ambIn = o.ambIn || { hemi: 0.22, sky: 0xc9d2cc, gnd: 0x55594f, moon: 0, fog: [0x0b0e10, 0.012] };
  S.ambOut = o.ambOut || { hemi: 0.07, sky: 0x4e5c6c, gnd: 0x16181a, moon: 0.1, fog: [0x0b1016, 0.03] };
  S.propsReady = Promise.resolve();
  S.anim = [];
  S.update = (dt, cam) => { for (const f of S.anim) f(dt, cam); };
  return S;
}
function room(S, x0, z0, x1, z1, h, o = {}) {
  const M = S.M, holes = o.holes || [];
  const side = (k, ax, az, bx, bz) => { const q = holes.find(q => q.side === k); if (!q) S.wall(ax, az, bx, bz, h, { mat: o.wallMat, noWainscot: !!o.noWainscot }); else S.wallWithHole(ax, az, bx, bz, q.a, q.b, q.dh || 2.15, h, { mat: o.wallMat, noWainscot: !!o.noWainscot }); };
  side('s', x0, z0, x1, z0); side('n', x0, z1, x1, z1); side('w', x0, z0, x0, z1); side('e', x1, z0, x1, z1);
  plane(S, x1 - x0, z1 - z0, o.floorMat || M.floor, (x0 + x1) / 2, 0.001, (z0 + z1) / 2);
  if (!o.noCeil) { const c = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), o.ceilMat || MSM({ color: 0xcfcbc0, roughness: 0.9 })); c.rotation.x = Math.PI / 2; c.position.set((x0 + x1) / 2, h, (z0 + z1) / 2); S.scene.add(c); }
}
function table(S, x, z, w, d, h = 0.76, mat) {
  const M = S.M, m = mat || M.wood;
  S.box(w, 0.05, d, m, x, h, z, { solid: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.box(0.05, h, 0.05, m, x + sx * (w / 2 - 0.06), h / 2, z + sz * (d / 2 - 0.06));
}
// 三道斜纹的白车（m28 起的承包商保全车）
function stripedVan() {
  const van = makeVan(); const stripeM = MSM({ color: 0x1a2a4a, roughness: 0.5 });
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.9), stripeM); st.position.set(s * 1.02, 1.1 + i * 0.22, -0.4 + i * 0.12); st.rotation.x = -0.55; van.add(st); }
  return van;
}
function pumpkin(S, x, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.22 * s, 14, 10), MSM({ color: 0xc8621a, roughness: 0.6 })); m.scale.y = 0.72; m.position.y = 0.15 * s; m.castShadow = true; g.add(m);
  const st = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.08), MSM({ color: 0x4a5020 })); st.position.y = 0.32 * s; g.add(st);
  g.rotation.y = rnd() * 6; S.scene.add(g); return g;
}
function steamPuffs(S, pts, n = 20, col = 0xd8dcd8) {
  const tx = ctex(64, 64, (g, w, h) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 30); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
  const list = [];
  for (let i = 0; i < n; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, color: col, transparent: true, opacity: 0, depthWrite: false }));
    const p = pts[i % pts.length]; sp.userData = { x: p[0] + (rnd() - 0.5) * 0.6, z: p[1] + (rnd() - 0.5) * 0.6, t: rnd() * 3 };
    sp.userData.noBlock = true; S.scene.add(sp); list.push(sp);
  }
  S.anim.push(dt => { for (const s of list) { const u = s.userData; u.t += dt; if (u.t > 3) u.t = 0; const k = u.t / 3; s.position.set(u.x, 0.1 + k * 1.6, u.z); s.scale.setScalar(0.4 + k * 1.2); s.material.opacity = Math.sin(k * Math.PI) * 0.22; } });
  return list;
}
// 怪物：没有模型，用几何体拼一个瘦长的暗色剪影（只在闪光和逆光里露出来）
export function makeMonster() {
  const g = new THREE.Group();
  const skin = MSM({ color: 0x2a2220, roughness: 0.45, metalness: 0.1, emissive: 0x080303 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.0, 6, 12), skin); body.position.y = 1.25; body.castShadow = true; g.add(body);
  const neck = new THREE.Group(); neck.position.y = 1.95; g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), skin); head.scale.set(0.9, 1.25, 0.9); neck.add(head);
  const petals = [];
  for (let i = 0; i < 5; i++) { const p = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 6), MSM({ color: 0x3a2622, roughness: 0.5, side: THREE.DoubleSide })); const a = i / 5 * Math.PI * 2; p.position.set(Math.cos(a) * 0.08, 0.22, Math.sin(a) * 0.08); p.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); neck.add(p); petals.push(p); }
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.26, 1.7, 0); g.add(sh);
    const up = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.8), skin); up.position.y = -0.4; sh.add(up);
    const fore = new THREE.Group(); fore.position.y = -0.8; sh.add(fore);
    const lo = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.02, 0.85), skin); lo.position.y = -0.42; fore.add(lo);
    for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.18, 4), skin); c.position.set((k - 1) * 0.03, -0.9, 0); c.rotation.x = Math.PI; fore.add(c); }
    sh.rotation.z = s * 0.15; fore.rotation.x = -0.3; arms.push({ sh, fore });
  }
  for (const s of [-1, 1]) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.035, 0.9), skin); lg.position.set(s * 0.12, 0.45, 0); g.add(lg); }
  g.userData = { body, neck, head, petals, arms, t: 0 };
  return g;
}
// 红线圈（颠倒侧转接口的边）
function redRing(S, r, pos, ry = 0) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.022, 8, 64), MSM({ color: 0x300000, emissive: 0xff2a12, emissiveIntensity: 2.2, roughness: 0.4, transparent: true }));
  m.position.copy(pos); m.rotation.y = ry; m.userData.noBlock = true; S.scene.add(m);
  return m;
}
// 保全队员（无模型：黑制服剪影 + 枪灯）
export function makeGuard() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const blk = MSM({ color: 0x17191c, roughness: 0.75 }), skin = MSM({ color: 0x6a5448, roughness: 0.7 });
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.86, 0.18), blk); l.position.set(s * 0.1, 0.43, 0); l.castShadow = true; body.add(l); }
  const t = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.27), blk); t.position.y = 1.18; t.castShadow = true; body.add(t);
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 8), skin); h.position.y = 1.62; body.add(h);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.08, 12), blk); cap.position.y = 1.7; body.add(cap);
  for (const s of [-1, 1]) { const a = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.42), blk); a.position.set(s * 0.17, 1.28, 0.18); body.add(a); }
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.72), MSM({ color: 0x0c0c0c, roughness: 0.4, metalness: 0.6 })); gun.position.set(0.06, 1.3, 0.42); body.add(gun);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), MSM({ color: 0x111111, emissive: 0xf4f0d8, emissiveIntensity: 3 })); lamp.position.set(0.06, 1.3, 0.79); body.add(lamp);
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), MSM({ color: 0x000000, emissive: 0xffc860, emissiveIntensity: 6, transparent: true, opacity: 0 })); flash.position.set(0.06, 1.3, 0.86); flash.userData.noBlock = true; body.add(flash);
  g.userData = { body, flash };
  return g;
}

// =====================================================================
//  m28 · 值夜班（警局值班台 / 车棚 / 封闭工路 / 田埂外沿）
// =====================================================================
function buildM28(renderer) {
  const P = SP.m28;
  const S = base(renderer, { seed: 2828, bounds: P.bounds, fogD: 0.012, fog: 0x1a1c22, bg: 0x141820, torch: true,
    indoor: (x, z) => x > -6 && x < 6 && z > -5 && z < 5, ceil: () => 3,
    ambOut: { hemi: 0.12, sky: 0x6a7488, gnd: 0x1c1c1a, moon: 0.16, fog: [0x1a1c22, 0.012] } });
  const M = S.M, sc = S.scene;
  // 值班室
  room(S, -6, -5, 6, 5, 3, { holes: [{ side: 'e', a: 4.3, b: 5.7 }] });
  for (const [x, z] of [[-3, -2.5], [3, -2.5], [-3, 2.5], [3, 2.5]]) S.troffer(x, z, 2.98, 0);
  table(S, P.desk[0], P.desk[1], 3.2, 1.1);
  table(S, -4.4, -3.9, 1.6, 0.9);
  const radio = new THREE.Group(); radio.position.set(-1.0, 0.79, -3.9); sc.add(radio);
  S.box(0.5, 0.2, 0.3, MSM({ color: 0x3a3a34, roughness: 0.5, metalness: 0.4 }), 0, 0.1, 0, { parent: radio });
  S.box(0.08, 0.05, 0.02, MSM({ color: 0x111, emissive: 0xff9020, emissiveIntensity: 2 }), 0.12, 0.14, 0.152, { parent: radio });
  radio.add(tube(V3(0.2, 0.2, 0), V3(0.2, 0.62, 0), 0.006, M.metal));
  S.radio = radio;
  S.phone = S.box(0.24, 0.1, 0.2, MSM({ color: 0x2a1a14, roughness: 0.4 }), -4.6, 0.82, -3.9);
  S.envelope = S.box(0.24, 0.012, 0.16, MSM({ color: 0xc9b48a, roughness: 0.9 }), P.envelope[0], 0.79, P.envelope[1]);
  S.reports = S.box(0.3, 0.03, 0.22, M.paper, 0.2, 0.795, -3.7);
  S.box(0.4, 0.45, 0.4, M.dark, 1.2, 0.225, -3.2);
  // 校区挂图
  S.box(5.0, 1.8, 0.04, MSM({ color: 0x3a2c20, roughness: 0.8 }), 0, 1.6, 4.9);
  const schoolMap = ctex(768, 256, (g, w, h) => {
    g.fillStyle = '#e8e2cc'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2a3550'; g.lineWidth = 4; g.fillStyle = '#2a3550';
    g.font = `bold 20px ${CN}`; g.fillText('霍金斯中学 · 校区挂图（值班台）', 14, 26);
    g.strokeRect(190, 64, 430, 132); g.strokeRect(430, 84, 160, 92); g.fillText('体育馆', 478, 136);
    g.lineWidth = 2; g.setLineDash([8, 6]); g.strokeRect(120, 40, 570, 190); g.setLineDash([]);
    g.font = `18px ${CN}`; g.fillText('北门', 380, 58); g.fillText('南门', 380, 236); g.fillText('外围', 30, 120); g.fillText('主楼', 250, 136);
    g.fillStyle = '#b02a20'; g.font = `16px ${TYPE}`; g.fillText('B-LVL ?', 492, 160);
    speckle(g, w, h, 300, 0.05, '80,70,50');
  });
  decal(S, 4.8, 1.6, schoolMap, 0, 1.6, 4.86, Math.PI);
  S.pins = {};
  for (const k of ['outer', 'north', 'south']) { const [x, y] = P.map[k]; const p = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), MSM({ color: 0xc02018, emissive: 0x500000, roughness: 0.4 })); p.position.set(x, y, 4.82); p.visible = false; sc.add(p); S.pins[k] = p; }
  // 车棚 + 停车场
  plane(S, 16, 14, M.asphalt, 13, 0.003, 1);
  S.box(0.12, 2.8, 0.12, M.metal, 9.4, 1.4, 4.4); S.box(0.12, 2.8, 0.12, M.metal, 13.6, 1.4, 4.4);
  S.box(4.6, 0.08, 4.2, M.metal, 11.5, 2.8, 2.4);
  fixture(S, V3(11.5, 2.7, 2.2), { color: 0xffe0b0, I: 4, out: true });
  fixture(S, V3(7.0, 2.6, 0), { color: 0xffe0b0, I: 3, out: true });
  const car = makePoliceCar(); sc.add(car); S.car = car;
  S.vans = [stripedVan(), stripedVan()]; for (const v of S.vans) sc.add(v);
  // 车灯（关卡逻辑按车的位置摆）
  S.headL = new THREE.SpotLight(0xfff0d0, 0, 45, 0.55, 0.5, 1.4); S.headT = new THREE.Object3D(); sc.add(S.headL, S.headT); S.headL.target = S.headT;
  // 工路
  const L0 = 4, L1 = -335, len = L0 - L1;
  plane(S, 60, 360, M.mud, 14, -0.01, -165);
  plane(S, P.roadHalf * 2, len, M.asphalt, P.roadX, 0.004, (L0 + L1) / 2);
  const lineM = MSM({ color: 0xd8d0b0, roughness: 0.7 });
  for (let z = -8; z > -330; z -= 6) plane(S, 0.14, 2.4, lineM, P.roadX, 0.008, z);
  for (const s of [-1, 1]) plane(S, 0.12, len, lineM, P.roadX + s * (P.roadHalf - 0.25), 0.008, (L0 + L1) / 2);
  // 路边的施工护栏（视觉，偏离路面由关卡判定）
  const hz = MSM({ map: ctex(128, 32, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#d02a1a' : '#f2f0e8'; g.beginPath(); g.moveTo(i * 20, 0); g.lineTo(i * 20 + 20, 0); g.lineTo(i * 20, h); g.lineTo(i * 20 - 20, h); g.fill(); } }), roughness: 0.6 });
  for (let z = -14; z > -300; z -= 12) for (const s of [-1, 1]) S.box(0.1, 0.5, 2.4, hz, P.roadX + s * (P.roadHalf + 0.5), 0.5, z, { cast: false });
  S.box(P.roadHalf * 2 + 1, 1.2, 0.3, hz, P.roadX, 0.6, -4.2);   // 入口挡板（车不能往回开）
  // 第一段：抬起的路面接板
  const plateM = MSM({ color: 0x5a5a56, roughness: 0.6, metalness: 0.5 });
  S.plates = [];
  for (const [x, z, w, d] of P.plates) { const m = S.box(w, 0.42, d, plateM, x, 0.21, z); S.box(w, 0.03, 0.2, hz, x, 0.44, z + d / 2 - 0.1, { cast: false }); m.rotation.x = 0.04; S.plates.push(m); }
  S.box(P.roadHalf * 2, 0.12, 0.8, plateM, P.roadX, 0.06, P.joint, { cast: false });
  // 第二段：左右移动的障板（关卡每帧按 P.movers 摆位置）
  S.movers = P.movers.map(o => { const g = new THREE.Group(); g.position.set(P.roadX, 0, o.z); sc.add(g); S.box(o.w, 1.3, 0.25, hz, 0, 0.95, 0, { parent: g }); for (const s of [-1, 1]) g.add(tube(V3(s * o.w * 0.4, 0, 0), V3(s * o.w * 0.4, 0.4, 0), 0.05, M.metal)); return g; });
  // 第三段：锥桶弯道 + 路闸
  const coneM = MSM({ color: 0xe06018, roughness: 0.6 });
  for (const [x, z, w, d] of P.chicane) { S.box(w, 0.9, d, hz, x, 0.45, z); for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.55, 10), coneM); c.position.set(x + (i - 1) * 0.7, 0.28, z - d / 2 - 0.5); sc.add(c); } }
  for (const s of [-1, 1]) S.box(0.35, 3.6, 0.35, M.metal, P.roadX + s * (P.roadHalf + 0.4), 1.8, P.gateZ);
  S.box(P.roadHalf * 2 + 1.2, 0.3, 0.4, M.metal, P.roadX, 4.6, P.gateZ);
  const panel = new THREE.Group(); panel.position.set(P.roadX, 3.3, P.gateZ); sc.add(panel); S.gatePanel = panel;
  S.box(P.roadHalf * 2, 2.2, 0.18, hz, 0, 0, 0, { parent: panel });
  const signs = (txt, z) => { const t = signTexture([{ text: txt, font: `bold 40px ${CN}` }], { w: 512, h: 128, bg: '#e8b020', fg: '#1a1a1a' }); const s = decal(S, 2.2, 0.55, t, P.roadX - P.roadHalf - 1.1, 1.6, z, 0, { double: true }); sc.add(tube(V3(s.position.x, 0, z - 0.03), V3(s.position.x, 1.35, z - 0.03), 0.04, M.metal)); };
  signs('封闭路段 · 接板抬起', -24); signs('障板移动 · 看标志通行', -108); signs('前方路闸', -206);
  // 夜里的施工灯
  for (const z of [-20, -60, -100, -140, -180, -220, -260, -300]) { const x = P.roadX + P.roadHalf + 1.4; fixture(S, V3(x, 4.4, z), { color: 0xffd090, I: 6, out: true }); sc.add(tube(V3(x, 0, z), V3(x, 4.4, z), 0.06, M.metal)); }
  // 南瓜地田埂外沿：警戒带、南瓜、远处冒气的湿泥
  for (let x = 6; x < 23; x += 2.4) sc.add(tube(V3(x, 0, P.tapeZ), V3(x, 1.0, P.tapeZ), 0.025, M.metal));
  const tape = new THREE.Mesh(new THREE.PlaneGeometry(17, 0.08), MSM({ color: 0xf0d020, side: THREE.DoubleSide, roughness: 0.6 })); tape.position.set(14.5, 0.95, P.tapeZ); sc.add(tape);
  for (let i = 0; i < 60; i++) pumpkin(S, 4 + rnd() * 22, P.tapeZ - 2 - rnd() * 20, 0.8 + rnd() * 0.5);
  steamPuffs(S, [[16, -334], [17.5, -336], [15, -337]], 14);
  S.groundY = () => 0;
  return S;
}

// =====================================================================
//  m29 · 南瓜地
// =====================================================================
function furrowDist(P, x, z) {
  let best = 1e9; const f = P.furrow;
  for (let i = 0; i < f.length - 1; i++) { const [ax, az] = f[i], [bx, bz] = f[i + 1]; const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; let t = ((x - ax) * dx + (z - az) * dz) / l2; t = Math.max(0, Math.min(1, t)); best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t)); }
  return best;
}
export function m29FurrowDist(x, z) { return furrowDist(SP.m29, x, z); }
function buildM29(renderer) {
  const P = SP.m29;
  const S = base(renderer, { seed: 2929, bounds: P.bounds, fogD: 0.035, fog: 0x0e1014, bg: 0x0a0c10, torch: true, indoor: () => false,
    ambOut: { hemi: 0.06, sky: 0x4a5468, gnd: 0x141210, moon: 0.1, fog: [0x0e1014, 0.035] } });
  const M = S.M, sc = S.scene;
  plane(S, 40, 56, M.mud, 0, 0, -16);
  // 田埂（略高的一条土埂）
  S.box(1.4, 0.15, 42, MSM({ color: 0x6a5a44, roughness: 0.95 }), P.ridgeX, 0.075, -15, { cast: false });
  S.groundY = (x, z) => (Math.abs(x - P.ridgeX) < 0.7 && z < 6 && z > -36 ? 0.15 : 0);
  // 沟：一串暗色的翻土带 + 两条刮痕在半路并成一双足印
  const furM = MSM({ color: 0x1a120c, roughness: 0.6, metalness: 0.15 });
  const f = P.furrow;
  for (let i = 0; i < f.length - 1; i++) { const [ax, az] = f[i], [bx, bz] = f[i + 1]; const len = Math.hypot(bx - ax, bz - az); const m = plane(S, 0.7, len, furM, (ax + bx) / 2, 0.012, (az + bz) / 2); m.rotation.z = Math.atan2(bx - ax, bz - az); }
  const scratchM = MSM({ color: 0x0e0a08, roughness: 0.5 });
  for (const s of [-1, 1]) { const m = plane(S, 0.06, 5, scratchM, 4.2 + s * 0.35, 0.016, -9); m.rotation.z = 0.05 * s; }
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.11, 10), scratchM); m.scale.set(0.6, 1.4, 1); m.rotation.x = -Math.PI / 2; m.position.set(4.35 + (i % 2 ? 0.16 : -0.16), 0.017, -11.6 - i * 0.55); sc.add(m); }
  S.steam = steamPuffs(S, f.slice(1).concat([P.hatch, P.hatch]), 26);
  // 南瓜（避开沟和田埂）
  for (let i = 0; i < 140; i++) { const x = -12 + rnd() * 24, z = 4 - rnd() * 40; if (furrowDist(P, x, z) < 1.4 || Math.abs(x - P.ridgeX) < 1.1 || Math.hypot(x - P.car[0], z - P.car[1]) < 3.2 || Math.hypot(x - P.hatch[0], z - P.hatch[1]) < 3) continue; pumpkin(S, x, z, 0.7 + rnd() * 0.7); }
  // 抽紧的南瓜藤
  const vineM = MSM({ color: 0x3a4a20, roughness: 0.8 });
  const vc = new THREE.CatmullRomCurve3([V3(P.vine[0] + 0.8, 0.05, P.vine[1] + 0.6), V3(P.vine[0], 0.08, P.vine[1]), V3(P.vine[0] - 1.1, 0.04, P.vine[1] - 0.4), V3(P.vine[0] - 1.6, 0.02, P.vine[1] - 0.6)]);
  S.vine = new THREE.Mesh(new THREE.TubeGeometry(vc, 24, 0.025, 6), vineM); sc.add(S.vine);
  S.vinePumpkin = pumpkin(S, P.vine[0] - 1.7, P.vine[1] - 0.7, 1.0);
  // 新靴印 + 两道运输轮痕（交叉点就是拍照点）
  const bootM = MSM({ color: 0x241a12, roughness: 0.7 });
  for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.28), bootM); m.rotation.x = -Math.PI / 2; m.position.set(P.prints[0] - 0.9 + (i % 2) * 0.22, 0.018, P.prints[1] + 2 - i * 0.6); sc.add(m); }
  const trackM = MSM({ color: 0x2a2018, roughness: 0.75 });
  for (const [ang, dx] of [[0.55, 0], [-0.4, 0.3]]) for (const s of [-0.7, 0.7]) { const m = plane(S, 0.22, 9, trackM, P.prints[0] - 0.6 + dx + s * Math.cos(ang), 0.014, P.prints[1] + s * Math.sin(ang)); m.rotation.z = ang; }
  const tagT = signTexture([{ text: 'HNL-SEC 04', font: `bold 34px ${TYPE}` }], { w: 256, h: 64, bg: '#d8d4c4', fg: '#1a1a1a' });
  S.tag = decal(S, 0.34, 0.09, tagT, P.prints[0] - 0.4, 0.06, P.prints[1] - 0.3, 0.3); S.tag.rotation.x = -1.2;
  // 遮泥板 + 后面的旧检修线警示牌
  const warnT = signTexture([{ text: '旧检修线 · 禁止开挖', font: `bold 34px ${CN}` }, { text: 'HNL MAINT. LINE 7', font: `bold 24px Arial` }], { w: 512, h: 160, bg: '#e8c020', fg: '#1a1a1a' });
  S.warnSign = decal(S, 0.8, 0.25, warnT, P.flap[0], 0.4, P.flap[1] - 0.15, 0.4);
  const flap = new THREE.Group(); flap.position.set(P.flap[0] - 0.45, 0, P.flap[1] + 0.05); flap.rotation.y = 0.4; sc.add(flap); S.flap = flap;
  S.box(1.0, 0.7, 0.04, MSM({ color: 0x2c2620, roughness: 0.9 }), 0.45, 0.35, 0, { parent: flap });
  flap.rotation.z = 0;
  // 转接口（仍在供能）
  const ad = new THREE.Group(); ad.position.set(P.adapter[0], 0, P.adapter[1]); sc.add(ad); S.adapter = ad;
  S.box(0.5, 0.42, 0.34, MSM({ color: 0x4a4e4a, roughness: 0.5, metalness: 0.6 }), 0, 0.21, 0, { parent: ad });
  decal(S, 0.36, 0.09, signTexture([{ text: 'HNL · 0419-B', font: `bold 30px ${TYPE}` }], { w: 256, h: 64, bg: '#d0d0c0', fg: '#111' }), 0, 0.3, 0.172, 0, { parent: ad });
  S.adLamp = S.box(0.05, 0.05, 0.02, MSM({ color: 0x111, emissive: 0x40ff60, emissiveIntensity: 2.5 }), 0.17, 0.36, 0.172, { parent: ad });
  sc.add(tube(V3(P.adapter[0] - 0.2, 0.08, P.adapter[1] - 0.15), V3(P.hatch[0] + 0.5, 0.05, P.hatch[1] + 0.6), 0.03, M.dark));
  // 地窖门（斜门框 + 半开门板 + 暗口 + 红线）
  const hx = P.hatch[0], hz = P.hatch[1];
  S.box(2.6, 0.5, 0.3, M.conc, hx, 0.25, hz - 1.0, { solid: true });
  for (const s of [-1, 1]) S.box(0.3, 0.5, 2.0, M.conc, hx + s * 1.15, 0.25, hz, { solid: true });
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.7), MSM({ color: 0x010101, roughness: 1 })); hole.rotation.x = -Math.PI / 2 + 0.25; hole.position.set(hx, 0.2, hz); sc.add(hole);
  const door = new THREE.Group(); door.position.set(hx - 1.0, 0.5, hz + 0.9); sc.add(door); S.hatchDoor = door;
  S.box(1.0, 0.05, 1.8, M.wood, 0.5, 0, -0.9, { parent: door });
  door.rotation.z = 0.2;
  S.ring = redRing(S, 0.62, V3(hx, 0.45, hz - 0.2), 0); S.ring.rotation.x = -Math.PI / 2 + 0.25;
  // 井绳（放下去 / 抽回来，绳端挂灰屑）
  S.rope = new THREE.Group(); sc.add(S.rope); S.rope.visible = false;
  S.rope.add(tube(V3(hx + 0.3, 0.9, hz + 1.2), V3(hx + 0.1, -0.6, hz - 0.1), 0.012, MSM({ color: 0x8a7a5a, roughness: 0.9 })));
  S.ash = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), MSM({ color: 0x3a3a40, roughness: 1 })); S.ash.visible = false; sc.add(S.ash);
  // 霍普的车 + 车灯
  const car = makePoliceCar(); sc.add(car); S.car = car;
  S.headL = new THREE.SpotLight(0xfff0d0, 0, 40, 0.5, 0.5, 1.3); S.headL.castShadow = true; S.headT = new THREE.Object3D(); sc.add(S.headL, S.headT); S.headL.target = S.headT;
  S.headL.position.set(P.car[0], 1.0, P.car[1] - 2.4); S.headT.position.set(3, 0, -22);
  fixture(S, V3(-9, 5, 6), { color: 0xa8b8d0, I: 2, out: true });
  return S;
}

// =====================================================================
//  m30 · 地窖里
// =====================================================================
function buildM30(renderer) {
  const P = SP.m30;
  const S = base(renderer, { seed: 3030, bounds: P.bounds, fogD: 0.07, fog: 0x050506, bg: 0x020203, torch: true, ceil: () => 2.6,
    ambIn: { hemi: 0.04, sky: 0x8a8070, gnd: 0x1a1612, moon: 0, fog: [0x050506, 0.06] } });
  const M = S.M, sc = S.scene;
  const concW = MSM({ map: rep(M.ctex.map, 4, 2), normalMap: rep(M.ctex.normalMap, 4, 2), roughness: 0.95, color: 0x8a847a });
  room(S, -4, -5, 4, 5, 2.6, { wallMat: concW, noWainscot: true, floorMat: MSM({ map: rep(M.ctex.map, 4, 4), roughness: 0.95, color: 0x6a645a }), ceilMat: concW });
  // 梯子（通到门口）
  const [lx, lz] = P.ladder;
  for (const s of [-1, 1]) sc.add(tube(V3(lx + s * 0.25, 0, lz + 0.35), V3(lx + s * 0.25, 2.7, lz + 0.05), 0.025, M.metal));
  for (let i = 1; i < 9; i++) { const y = i * 0.3; sc.add(tube(V3(lx - 0.25, y, lz + 0.35 - y * 0.11), V3(lx + 0.25, y, lz + 0.35 - y * 0.11), 0.018, M.metal)); }
  fixture(S, V3(lx, 2.5, lz + 0.2), { color: 0x8a98b0, I: 1.2 });
  // 两台冷却柜（一明一灭）
  S.cabLamps = [];
  P.cabs.forEach(([x, z], i) => {
    S.box(0.9, 1.5, 1.1, MSM({ color: 0xb8bab4, roughness: 0.5, metalness: 0.4 }), x, 0.75, z, { solid: true });
    S.cabLamps.push(fixture(S, V3(x + 0.47, 1.3, z), { color: 0x9ad0ff, I: 0.8, flicker: i === 1, geo: new THREE.BoxGeometry(0.02, 0.06, 0.2) }));
  });
  S.box(0.8, 0.04, 0.5, MSM({ color: 0xb0b2ac, roughness: 0.5, metalness: 0.4 }), P.cabs[0][0] + 0.55, 0.2, P.cabs[0][1] + 0.2).rotation.z = 0.6;   // 掉下来的柜盖
  // 转接口 + 金属闸板 + 红线
  S.box(2.6, 2.2, 0.15, MSM({ color: 0x3a3c3a, roughness: 0.35, metalness: 0.8 }), P.gate[0], 1.1, P.gate[1]);
  S.box(0.5, 0.4, 0.3, MSM({ color: 0x4a4e4a, roughness: 0.5, metalness: 0.6 }), 1.7, 0.6, -4.7);
  S.box(0.05, 0.05, 0.02, MSM({ color: 0x111, emissive: 0x40ff60, emissiveIntensity: 2.5 }), 1.82, 0.74, -4.54);
  S.ring = redRing(S, 0.95, V3(...[P.ring[0], P.ring[1], P.ring[2]]));
  // 低货架（可从下面绕到观察面）
  const [sx, sz] = P.shelf;
  for (const y of [0.55, 1.15]) S.box(0.6, 0.04, 2.2, M.metal, sx, y, sz);
  for (const a of [-1, 1]) for (const b of [-1, 1]) S.box(0.04, 1.2, 0.04, M.metal, sx + a * 0.28, 0.6, sz + b * 1.08);
  for (let i = 0; i < 5; i++) S.box(0.3, 0.22, 0.25, M.paper, sx + (rnd() - 0.5) * 0.3, 1.28, sz - 0.9 + i * 0.45);
  // 台沿和破布
  table(S, P.table[0], P.table[1], 1.4, 0.7, 0.8, MSM({ color: 0x5a5a54, roughness: 0.6, metalness: 0.4 }));
  S.cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.35), MSM({ color: 0x8a8276, roughness: 0.95, side: THREE.DoubleSide })); S.cloth.rotation.x = -Math.PI / 2; sc.add(S.cloth);
  S.blood = new THREE.Mesh(new THREE.CircleGeometry(0.1, 12), MSM({ color: 0x5a0808, roughness: 0.3 })); S.blood.rotation.x = -Math.PI / 2; S.blood.visible = false; sc.add(S.blood);
  S.glove = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.2), MSM({ color: 0x4a4a44, roughness: 0.9 })); sc.add(S.glove);
  // 标记牌（会被撞掉）
  const mk = signTexture([{ text: '隔离区 · B', font: `bold 40px ${CN}` }], { w: 256, h: 128, bg: '#e8e0c8', fg: '#a01810' });
  const sg = new THREE.Group(); sg.position.set(P.sign[0], 1.4, P.sign[1]); sc.add(sg); S.markSign = sg;
  decal(S, 0.5, 0.25, mk, 0, 0, 0, -Math.PI / 2, { parent: sg, double: true });
  // 吊链活动挡片（放下后挡住怪物）
  const bf = new THREE.Group(); const B = P.baffle; bf.position.set((B.x0 + B.x1) / 2, 2.35, B.z); sc.add(bf); S.baffle = bf;
  S.box(B.x1 - B.x0, 1.7, 0.06, MSM({ color: 0x5a5c58, roughness: 0.4, metalness: 0.8 }), 0, -0.85, 0, { parent: bf });
  for (const s of [-1, 1]) sc.add(tube(V3((B.x0 + B.x1) / 2 + s * (B.x1 - B.x0) * 0.4, 2.35, B.z), V3((B.x0 + B.x1) / 2 + s * (B.x1 - B.x0) * 0.4, 2.6, B.z), 0.012, M.metal));
  bf.scale.y = 0.18;
  // 上方掉下的灰
  S.dust = steamPuffs(S, [[-2.2, -3.2], [-1.6, -3.6]], 10, 0x8a8478);
  for (const d of S.dust) d.userData.dust = true;
  // 怪物
  S.monster = makeMonster(); sc.add(S.monster);
  S.redLight = fixture(S, V3(0, 1.2, -4.3), { color: 0xff3018, I: 1.6, geo: new THREE.SphereGeometry(0.01) });
  return S;
}

// =====================================================================
//  m31 · 止血（警局应急处置室）
// =====================================================================
function buildM31(renderer) {
  const P = SP.m31;
  const S = base(renderer, { seed: 3131, bounds: P.bounds, fogD: 0.01, ceil: () => 2.9 });
  const M = S.M, sc = S.scene;
  room(S, -4, -3.5, 4, 3.5, 2.9, { holes: [{ side: 'n', a: 3.4, b: 4.6 }] });
  for (const [x, z] of [[-2, 0], [2, 0]]) S.troffer(x, z, 2.88, 0);
  // 处置床、器械盘
  S.box(0.9, 0.6, 1.9, M.white, P.bed[0], 0.3, P.bed[1], { solid: true });
  S.box(0.5, 0.04, 0.35, M.steel, -2.0, 0.9, -1.6);
  table(S, -2.0, -1.6, 0.6, 0.45, 0.88, M.metal);
  S.sleeve = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.4), MSM({ color: 0x5a5040, roughness: 0.9, side: THREE.DoubleSide })); S.sleeve.rotation.x = -Math.PI / 2; S.sleeve.position.set(-2.1, 0.925, -1.6); sc.add(S.sleeve);
  S.cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.1, 12), M.white); S.cup.position.set(-1.85, 0.97, -1.55); sc.add(S.cup);
  // 桌：支路图、桌灯（压着处置单）、电话
  table(S, P.desk[0], P.desk[1], 2.6, 1.0);
  const planT = ctex(768, 512, (g, w, h) => {
    g.fillStyle = '#e6e0c8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2a3550'; g.fillStyle = '#2a3550'; g.lineWidth = 4;
    g.font = `bold 24px ${CN}`; g.fillText('支路图 · 旧检修回路', 18, 34);
    g.strokeRect(470, 90, 230, 150); g.fillText('体育馆', 540, 175);
    g.beginPath(); g.arc(160, 380, 46, 0, 7); g.stroke(); g.fillText('地窖转接口', 92, 460);
    g.strokeRect(470, 330, 230, 120); g.fillText('实验室主门（开）', 482, 400);
    g.setLineDash([12, 8]); g.beginPath(); g.moveTo(206, 380); g.lineTo(470, 390); g.moveTo(585, 240); g.lineTo(585, 330); g.moveTo(190, 345); g.lineTo(470, 200); g.stroke(); g.setLineDash([]);
    g.font = `18px ${CN}`; g.fillText('隔离仅限本地转接口', 220, 300);
    speckle(g, w, h, 400, 0.05, '80,70,50');
  });
  S.planMap = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8), MSM({ map: planT, roughness: 0.9 })); S.planMap.rotation.x = -Math.PI / 2; S.planMap.position.set(P.planMap[0], 0.792, P.planMap[1]); sc.add(S.planMap);
  // 预演用的小记号（关卡逻辑移动）
  S.prevDots = []; for (let i = 0; i < 4; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), MSM({ color: 0x300000, emissive: 0xff2010, emissiveIntensity: 2 })); d.visible = false; sc.add(d); S.prevDots.push(d); }
  S.sealMark = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.08, 20), MSM({ color: 0x0a3a0a, emissive: 0x30d040, emissiveIntensity: 1.5, side: THREE.DoubleSide })); S.sealMark.rotation.x = -Math.PI / 2; S.sealMark.visible = false; sc.add(S.sealMark);
  S.sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.4), MSM({ map: paperTex(['地窖处置记录', '隔离闸 / 封舱联锁', '物品：冷扳手、闸钥匙', '避险通道：西侧小路'], { w: 384, h: 512 }), roughness: 0.9 })); S.sheet.rotation.x = -Math.PI / 2; S.sheet.position.set(P.lamp[0], 0.792, P.lamp[1]); sc.add(S.sheet);
  const lamp = new THREE.Group(); lamp.position.set(P.lamp[0], 0.79, P.lamp[1]); sc.add(lamp); S.lamp = lamp;
  S.box(0.22, 0.03, 0.22, M.dark, 0, 0.015, 0, { parent: lamp }); lamp.add(tube(V3(0, 0, 0), V3(0, 0.38, 0), 0.012, M.metal));
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.16, 16, 1, true), MSM({ color: 0x1e3a24, roughness: 0.5, side: THREE.DoubleSide })); shade.position.y = 0.4; lamp.add(shade);
  S.lampFix = fixture(S, V3(P.lamp[0], 1.1, P.lamp[1]), { color: 0xffd8a0, I: 1.2, geo: new THREE.SphereGeometry(0.01) });
  S.phone = S.box(0.24, 0.1, 0.2, MSM({ color: 0x2a1a14, roughness: 0.4 }), P.phone[0], 0.84, P.phone[1]);
  // 体育馆图（东墙）+ 诱饵观察条
  const gymT = ctex(512, 384, (g, w, h) => { g.fillStyle = '#ece6d2'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2a3550'; g.lineWidth = 4; g.strokeRect(60, 60, 390, 260); g.fillStyle = '#2a3550'; g.font = `bold 26px ${CN}`; g.fillText('体育馆 · 平面', 70, 46); g.font = `20px ${CN}`; g.fillText('器材间', 330, 290); g.fillText('北门 ↑', 220, 90); speckle(g, w, h, 300, 0.05, '80,70,50'); });
  decal(S, 1.4, 1.05, gymT, 3.88, 1.6, P.gymMap[1], -Math.PI / 2);
  S.baitNote = decal(S, 0.42, 0.12, signTexture([{ text: '验证一次，准备备选', font: `bold 30px ${CN}` }], { w: 384, h: 96, bg: '#f2e060', fg: '#1a1a1a' }), 3.86, 1.25, P.gymMap[1] + 0.2, -Math.PI / 2); S.baitNote.visible = false;
  // 工具袋
  S.bag = S.box(0.55, 0.3, 0.28, MSM({ color: 0x3a3022, roughness: 0.85 }), P.bag[0], 0.15, P.bag[1]);
  S.box(1.2, 0.9, 0.5, M.metal, -3.3, 0.45, 2.9, { solid: true });
  return S;
}

// =====================================================================
//  m32 · 烧掉它（地窖外侧隔离控制台）
// =====================================================================
function buildM32(renderer) {
  const P = SP.m32;
  const S = base(renderer, { seed: 3232, bounds: P.bounds, fogD: 0.03, fog: 0x0c0e12, bg: 0x07090c, torch: true,
    indoor: (x, z) => z < -3.4, ceil: () => 3,
    ambOut: { hemi: 0.07, sky: 0x4e5a6c, gnd: 0x161616, moon: 0.1, fog: [0x0c0e12, 0.03] },
    ambIn: { hemi: 0.06, sky: 0x806060, gnd: 0x201010, moon: 0, fog: [0x100606, 0.04] } });
  const M = S.M, sc = S.scene;
  plane(S, 40, 30, M.mud, 1, 0, 6);
  plane(S, 12, 8, MSM({ map: rep(M.ctex.map, 3, 2), roughness: 0.9, color: 0x7a7670 }), 0, 0.004, -1);
  // 掩体（箱子、混凝土块）
  S.covers = P.covers.map(([x, z, w, d], i) => S.box(w, 1.1, d, i % 2 ? M.conc : MSM({ color: 0x4a5a3a, roughness: 0.8 }), x, 0.55, z, { solid: true }));
  // 地窖外侧：混凝土前墙 + 观察玻璃 + 后面的封舱室（裂口、黑蔓、闸板、热处理装置）
  S.wallWithHole(-6, -3.6, 6, -3.6, 4.8, 7.2, 0, 3, { mat: M.conc, noWainscot: true });
  S.box(2.4, 0.9, 0.2, M.conc, 0, 0.45, -3.6, { solid: true });
  S.box(2.4, 0.9, 0.2, M.conc, 0, 2.55, -3.6);
  S.glass = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), M.glass); S.glass.position.set(0, 1.5, -3.6); S.glass.userData.noBlock = true; sc.add(S.glass);
  room(S, -3.5, -9, 3.5, -3.7, 3, { wallMat: M.conc, noWainscot: true, floorMat: M.conc, ceilMat: M.conc });
  S.blast = S.box(3.0, 2.6, 0.2, MSM({ color: 0x4a4c4a, roughness: 0.3, metalness: 0.85 }), 0, 4.1, -8.2);   // 闸板（待命位在上方）
  S.ring = redRing(S, 1.0, V3(0, 1.3, -8.4));
  S.riftGlow = fixture(S, V3(0, 1.3, -8.0), { color: 0xff2a12, I: 2.2, geo: new THREE.SphereGeometry(0.01) });
  S.vines = new THREE.Group(); sc.add(S.vines);
  const vM = MSM({ color: 0x120a0a, roughness: 0.5 });
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; const c = new THREE.CatmullRomCurve3([V3(Math.cos(a) * 1.0, 1.3 + Math.sin(a) * 1.0, -8.45), V3(Math.cos(a) * 1.5, 1.3 + Math.sin(a) * 1.3, -8.6), V3(Math.cos(a) * 2.2, 1.3 + Math.sin(a) * 1.2, -8.9)]); S.vines.add(new THREE.Mesh(new THREE.TubeGeometry(c, 12, 0.04, 5), vM)); }
  S.monster = makeMonster(); S.monster.position.set(0.3, 0, -8.7); S.monster.scale.setScalar(0.95); sc.add(S.monster);
  S.heat = S.box(2.6, 0.12, 0.6, MSM({ color: 0x222, emissive: 0xfff4e0, emissiveIntensity: 0, roughness: 0.4 }), 0, 2.85, -7.6);
  S.heatFix = fixture(S, V3(0, 2.6, -7.0), { color: 0xfff0d8, I: 0, geo: new THREE.SphereGeometry(0.01) });
  // 控制桌 + 雨棚 + 两盏状态灯
  S.box(2.2, 0.95, 0.7, MSM({ color: 0x5a5e5a, roughness: 0.5, metalness: 0.5 }), P.console[0], 0.475, P.console[1], { solid: true });
  S.box(2.2, 0.06, 0.4, MSM({ color: 0x2a2c2a, roughness: 0.4 }), P.console[0], 1.02, P.console[1] - 0.1).rotation.x = 0.4;
  S.box(3.4, 0.08, 2.6, M.metal, 0, 2.9, -2.6);
  for (const s of [-1, 1]) S.box(0.1, 2.9, 0.1, M.metal, s * 1.6, 1.45, -1.4);
  S.status = [0, 1].map(i => { const m = new THREE.Mesh(i ? new THREE.BoxGeometry(0.1, 0.1, 0.04) : new THREE.CylinderGeometry(0.05, 0.05, 0.04, 16), MSM({ color: 0x111, emissive: i ? 0xffa020 : 0x30ff50, emissiveIntensity: 0 })); m.position.set(-0.4 + i * 0.8, 1.12, P.console[1] - 0.02); if (!i) m.rotation.x = Math.PI / 2; sc.add(m); return m; });
  S.alarm = fixture(S, V3(0, 2.75, -2.6), { color: 0xff2010, I: 0, geo: new THREE.SphereGeometry(0.06) });
  fixture(S, V3(0, 2.8, -2.2), { color: 0xe8f0e8, I: 2.4, out: true, geo: new THREE.BoxGeometry(0.6, 0.04, 0.12) });
  // 服务柜（门可开）+ 柜里的资料
  const [cx, cz] = P.cabinet;
  S.box(0.8, 1.6, 0.5, MSM({ color: 0x6a7068, roughness: 0.5, metalness: 0.5 }), cx + 0.9, 0.8, cz, { solid: true });
  const cd = new THREE.Group(); cd.position.set(cx + 0.5, 0.8, cz + 0.26); sc.add(cd); S.cabDoor = cd;
  S.box(0.8, 1.56, 0.03, MSM({ color: 0x7a8078, roughness: 0.45, metalness: 0.5 }), 0.4, 0, 0, { parent: cd });
  S.docs = {
    stub: decal(S, 0.22, 0.3, paperTex(['转运存根（副本）', '11/8 02:06', '从主门倒影侧取回', '遗体，死亡确认', '转实验室保全室'], { w: 384, h: 512, red: [1] }), -0.6, 1.0, P.console[1] + 0.36, 0),
    photo: decal(S, 0.2, 0.15, ctex(256, 192, (g, w, h) => { g.fillStyle = '#d8d0c0'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a3530'; g.fillRect(14, 14, w - 28, h - 28); g.fillStyle = '#8a7a68'; g.fillRect(70, 60, 110, 70); g.strokeStyle = '#d8d0c0'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(80 + i * 16, 70); g.lineTo(88 + i * 16, 120); g.stroke(); } }), -0.1, 1.0, P.console[1] + 0.36, 0),
    attach: decal(S, 0.22, 0.3, paperTex(['交割附页（影印）', '11/9 19:55', '霍金斯镇银行', '特别安置费', '承包商：▤▤▤'], { w: 384, h: 512, red: [2, 3] }), 0.4, 1.0, P.console[1] + 0.36, 0),
  };
  for (const k in S.docs) { S.docs[k].rotation.x = -1.2; S.docs[k].visible = false; }
  // 侧面通行闸（横杆）
  const [gx, gz] = P.sideGate;
  S.box(0.3, 1.1, 0.3, M.yellow, gx, 0.55, gz);
  const arm = new THREE.Group(); arm.position.set(gx, 1.0, gz); sc.add(arm); S.sideArm = arm;
  S.box(3.6, 0.1, 0.1, MSM({ color: 0xe8e0d0, roughness: 0.5 }), 1.8, 0, 0, { parent: arm });
  // 围栏 + 院门
  for (let x = -11; x <= 13; x += 2) if (Math.abs(x) > 2) sc.add(tube(V3(x, 0, 13), V3(x, 2.2, 13), 0.04, M.metal));
  for (const s of [-1, 1]) S.box(0.3, 2.4, 0.3, M.conc, s * 2.2, 1.2, 13);
  S.solids.push([-11.5, 12.9, -2.4, 13.1], [2.4, 12.9, 13.5, 13.1]);
  // 等候区（地面标线）
  const wa = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.75, 4, 1), MSM({ color: 0xe8c020, side: THREE.DoubleSide })); wa.rotation.set(-Math.PI / 2, 0, Math.PI / 4); wa.position.set(P.waitArea[0], 0.01, P.waitArea[1]); sc.add(wa);
  // 霍普的车 + 车尾的警局装备箱
  const car = makePoliceCar(); car.position.set(P.car[0], 0, P.car[1]); car.rotation.y = Math.PI; sc.add(car); S.car = car;
  S.solids.push([P.car[0] - 1.0, P.car[1] - 2.4, P.car[0] + 1.0, P.car[1] + 2.4]);
  S.eqBox = S.box(0.9, 0.5, 0.55, MSM({ color: 0x2a3a5a, roughness: 0.6 }), P.eqBox[0], 0.25, P.eqBox[1]);
  decal(S, 0.18, 0.12, signTexture([{ text: '补领备用', font: `bold 28px ${CN}` }], { w: 192, h: 128, bg: '#f0f0e0', fg: '#111' }), 0.46, 0, 0, Math.PI / 2, { parent: S.eqBox });
  // 白车 + 县方接应车
  S.van = stripedVan(); S.van.visible = false; sc.add(S.van);
  S.county = makePoliceCar(); S.county.visible = false; sc.add(S.county);
  // 泛光
  fixture(S, V3(-9, 5.5, 12), { color: 0xffd8a0, I: 7, out: true }); sc.add(tube(V3(-9, 0, 12), V3(-9, 5.5, 12), 0.08, M.metal));
  fixture(S, V3(11, 5.5, 2), { color: 0xffd8a0, I: 6, out: true }); sc.add(tube(V3(11, 0, 2), V3(11, 5.5, 2), 0.08, M.metal));
  S.muzzle = new THREE.PointLight(0xffc060, 0, 8, 2); sc.add(S.muzzle);
  return S;
}

// =====================================================================
//  m33 · 芭芭拉的父亲（霍兰德家）
// =====================================================================
function buildM33(renderer) {
  const P = SP.m33;
  const S = base(renderer, { seed: 3333, bounds: P.bounds, fogD: 0.02, torch: false,
    indoor: (x, z) => x > -4 && x < 4 && z > -3 && z < 3, ceil: () => 2.7,
    ambIn: { hemi: 0.2, sky: 0xe0c8a0, gnd: 0x4a3a28, moon: 0, fog: [0x0e0b08, 0.01] },
    ambOut: { hemi: 0.06, sky: 0x4a5868, gnd: 0x161818, moon: 0.1, fog: [0x0b1016, 0.035] } });
  const M = S.M, sc = S.scene;
  room(S, -4, -3, 4, 3, 2.7, { holes: [{ side: 's', a: 3.45, b: 4.55 }] });
  fixture(S, V3(0.9, 2.2, 0.9), { color: 0xffc888, I: 2.6, geo: new THREE.SphereGeometry(0.09) });
  fixture(S, V3(-2.0, 2.4, -2.0), { color: 0xffc888, I: 1.4 });
  // 玄关：小凳、衣钩、湿外套
  S.box(0.4, 0.42, 0.32, M.wood, P.stool[0], 0.21, P.stool[1]);
  S.box(0.9, 0.06, 0.08, M.wood, P.hook[0], 1.75, -2.9);
  S.coat = S.box(0.5, 0.8, 0.06, MSM({ color: 0x3a3020, roughness: 0.8 }), P.hook[0] + 0.15, 1.35, -2.86);
  S.coat.visible = false;
  // 餐桌、椅子、物证
  table(S, P.table[0], P.table[1], 1.6, 1.0, 0.76);
  for (const [x, z] of [[0.9, 0.0], [0.9, 1.8], [-0.2, 0.9], [2.0, 0.9]]) { S.box(0.42, 0.04, 0.42, M.wood, x, 0.46, z); S.box(0.42, 0.5, 0.04, M.wood, x, 0.71, z + (z < 0.9 ? -0.2 : z > 0.9 ? 0.2 : 0)); }
  S.bagDoc = S.box(0.26, 0.01, 0.34, MSM({ color: 0xd8e4e8, roughness: 0.2, transparent: true, opacity: 0.75 }), 0.6, 0.79, 0.75); S.bagDoc.visible = false;
  S.photo = decal(S, 0.18, 0.13, ctex(256, 192, (g, w, h) => { g.fillStyle = '#d8d0c0'; g.fillRect(0, 0, w, h); g.fillStyle = '#5a5048'; g.fillRect(12, 12, w - 24, h - 24); g.fillStyle = '#8a7a68'; g.fillRect(70, 60, 110, 70); }), 0.95, 0.792, 0.6, 0); S.photo.rotation.x = -Math.PI / 2; S.photo.visible = false;
  S.portrait = decal(S, 0.14, 0.18, ctex(192, 256, (g, w, h) => { g.fillStyle = '#e8e0d0'; g.fillRect(0, 0, w, h); g.fillStyle = '#7a6a58'; g.fillRect(10, 10, w - 20, h - 20); g.fillStyle = '#c8a888'; g.beginPath(); g.arc(96, 110, 44, 0, 7); g.fill(); g.strokeStyle = '#a01818'; g.lineWidth = 5; g.strokeRect(58, 96, 34, 22); g.strokeRect(100, 96, 34, 22); }), 1.3, 0.792, 1.1, 0); S.portrait.rotation.x = -Math.PI / 2; S.portrait.visible = false;
  S.kerchief = S.box(0.2, 0.02, 0.2, M.white, 0.35, 0.79, 1.2);
  S.glasses = new THREE.Group(); S.glasses.position.set(0.35, 0.81, 1.2); sc.add(S.glasses);
  for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.005, 6, 16), MSM({ color: 0xa01818, roughness: 0.4 })); r.position.x = s * 0.038; r.rotation.x = Math.PI / 2; S.glasses.add(r); }
  S.glasses.visible = false;
  S.receipt = decal(S, 0.15, 0.2, paperTex(['情况告知 · 家属签收', '（县方正式接收待定）'], { w: 256, h: 320 }), 1.4, 0.792, 0.55, 0); S.receipt.rotation.x = -Math.PI / 2; S.receipt.visible = false;
  // 墙上的相框
  for (let i = 0; i < 3; i++) S.box(0.3, 0.38, 0.03, M.wood, 3.97, 1.6, -1 + i * 0.8, { cast: false });
  // 外廊 + 院子 + 乔纳森的车
  plane(S, 8, 9, M.mud, 0, -0.01, -7.5);
  S.box(3, 0.12, 2, M.wood, 0, 0.06, -4, { cast: false });
  for (const s of [-1, 1]) S.box(0.12, 2.5, 0.12, M.wood, s * 1.4, 1.25, -4.9);
  S.box(3.2, 0.1, 2.2, M.wood, 0, 2.55, -4);
  fixture(S, V3(0, 2.4, -4.2), { color: 0xffd8a0, I: 2.2, out: true });
  const car = makePoliceCar(); car.position.set(P.car[0], 0, P.car[1]); car.rotation.y = 0.2; sc.add(car); S.jcar = car;
  // 乔纳森的车不是警车：把警灯 / 警徽盖掉（压暗颜色）
  car.traverse(o => { if (o.isMesh && o.material && o.material.color) { o.material = o.material.clone(); const c = o.material.color; if (c.r > 0.6 && c.g > 0.6 && c.b > 0.6) c.setRGB(0.32, 0.26, 0.2); if (o.material.emissive) o.material.emissive.setRGB(0, 0, 0); } });
  S.solids.push([P.car[0] - 1.1, P.car[1] - 2.5, P.car[0] + 1.1, P.car[1] + 2.5]);
  return S;
}

export function buildSet(mission, renderer) {
  const f = { m28: buildM28, m29: buildM29, m30: buildM30, m31: buildM31, m32: buildM32, m33: buildM33 }[mission] || buildM28;
  return f(renderer);
}
