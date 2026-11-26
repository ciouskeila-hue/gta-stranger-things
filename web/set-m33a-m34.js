// set-m33a-m34.js — 第五幕 m33a–m33e、m34 的布景（E 批）
//   m33a 镇银行外（商业街、对街的银行钟）+ 营业厅（夜间交割柜台、两只编号钱箱、账页、警报灯）+ 乔纳森的车
//   m33b 霍金斯商业街路网（4 × 4 街区、临街店面、过河的两座桥、路口）—— 街机追逐 / 搜索
//   m33c 武装国度（柜台、枪架、弹药箱）+ 体育馆外设备间（两格储物）+ 电影院招牌
//   m33d 霍金斯警局（act1-set 的 buildStation）+ 电影院街口（x 80）+ 体育馆走廊（x 140）
//   m33e 警局后巷 → 旧铁道货场（碎石路、货柜、平交道栏杆、围栏）→ 去体育馆的公路
//   m34 实验室正门接收台（耐压隔栅、接待区、内线、监视器、签字台）
import * as THREE from './vendor/three.module.min.js';
import { Stage, canvas, speckle, grime, signTexture, clockTexture, wallTextures, wainscotTexture, floorTextures, concreteTextures, asphaltTexture, groundTexture, roundedBox } from './prologue-set.js';
import { makeLightRig } from './levelkit.js';
import { makePoliceCar, buildStation } from './act1-set.js';
import { makeCar } from './set-m06m07.js';
import { makeVan } from './set-m10.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const MSM = o => new THREE.MeshStandardMaterial(o);
let seed = 3333;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const CN = '"Microsoft YaHei","PingFang SC",sans-serif';
const TYPE = '"Courier New",Courier,monospace';

export const SP = {
  m33a: { car: [-5.5, -2.2], bankDoor: [0, 6], counter: [0, 14.6], boxA: [-1.1, 14.6], boxB: [1.1, 14.6], ledger: [0.1, 14.55], contractor: [0, 15.8], teller: [-3.2, 15.8], bounds: [-40, -9, 40, 21] },
  m33b: { start: [0, 6], streetsX: [-40, 0, 40, 80], streetsZ: [0, -40, -80, -120, -160], half: 5, river: [-104, -96], route: [[0, -36], [0, -80], [40, -80], [40, -120], [40, -160], [-40, -160]], bounds: [-50, -170, 90, 12] },
  m33c: { shopDoor: [0, 4], counter: [0, -1.6], clerk: [0, -2.6], car: [3.0, 9.0], shed: [60, 0], cells: [[58.6, -1.2], [61.4, -1.2]], cinema: [100, 0], steve: [98.2, 3.2], bounds: [-6, -5, 110, 14] },
  m33d: { cine: [100, 0], desk: [7.6, 3.8], box: [7.6, 3.8], corridor: [140, 0], backDoor: [11.2, 0.4], ext: [10.4, 6.2], bounds: [-0.2, -6, 160, 14] },
  m33e: { alley: [0, 2], start: [0, 4], yardZ: 30, crossing: [0, 104], stop: [0, 98], containers: [[-6, 70, 2.4, 6], [6.5, 78, 2.4, 6], [-5, 92, 6, 2.4], [5, 94, 2.4, 6], [-1.5, 88, 2.2, 1.2], [3.2, 101, 1.6, 1.0], [-3.8, 101.5, 1.6, 1.0]], road: [0, 140], bounds: [-14, -2, 14, 150] },
  m34: { grille: -2.2, brenner: [0.6, -3.6], desk: [0, -0.6], joyce: [-5.2, 3.6], hope0: [1.8, 4.6], sign: [3.4, -0.8], monitor: [-3.2, -2.0], bounds: [-7.8, -5.8, 7.8, 5.8] },
};

// ---------------------------------------------------------------- 小工具（同 set-m28m33）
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
function plane(S, w, d, mat, x, y, z, ry = 0) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, y, z); m.receiveShadow = true; S.scene.add(m); return m; }
function decal(S, w, h, map, x, y, z, ry = 0, o = {}) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), MSM({ map, roughness: 0.85, emissive: o.glow ? 0xffffff : 0x000000, emissiveMap: o.glow ? map : null, emissiveIntensity: o.glow || 0, side: o.double ? THREE.DoubleSide : THREE.FrontSide, transparent: !!o.alpha })); m.position.set(x, y, z); m.rotation.y = ry; (o.parent || S.scene).add(m); return m; }
export function paperTex(lines, { w = 512, h = 384, bg = '#f2eddf', ink = '#1e2a52', title = null, red = [] } = {}) {
  return ctex(w, h, g => { g.fillStyle = bg; g.fillRect(0, 0, w, h); let y = 44; if (title) { g.fillStyle = '#222'; g.font = `bold 26px ${CN}`; g.fillText(title, 16, y); y += 38; } lines.forEach((ln, i) => { g.fillStyle = red.includes(i) ? '#b0231a' : ink; g.font = `${ln.length > 22 ? 18 : 22}px ${CN}`; g.fillText(ln, 18, y + i * 32); }); speckle(g, w, h, 400, 0.06, '80,70,50'); grime(g, w, h, 0.05); });
}
function mats() {
  const wt = wallTextures(), ft = floorTextures(), ct = concreteTextures();
  return { wall: MSM({ map: wt.map, normalMap: wt.normalMap, roughness: 0.85 }), wainscot: MSM({ map: wainscotTexture(), roughness: 0.7 }),
    floor: MSM({ map: rep(ft.map, 6, 1), roughnessMap: rep(ft.roughnessMap, 6, 1), roughness: 0.55 }), conc: MSM({ map: rep(ct.map, 3, 2), normalMap: rep(ct.normalMap, 3, 2), roughness: 0.92 }), ctex: ct,
    metal: MSM({ color: 0x8c918e, roughness: 0.38, metalness: 0.75 }), steel: MSM({ color: 0xb8bcbc, roughness: 0.22, metalness: 0.9 }), dark: MSM({ color: 0x1c1d1e, roughness: 0.6 }),
    wood: MSM({ color: 0x6a4a2c, roughness: 0.7 }), paper: MSM({ color: 0xefe9d8, roughness: 0.95 }), red: MSM({ color: 0x9a1c16, roughness: 0.5 }), yellow: MSM({ color: 0xe2b322, roughness: 0.55 }),
    glass: MSM({ color: 0x9fb4bc, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false }), tube: MSM({ color: 0xffffff, emissive: 0xeef4ea, emissiveIntensity: 1, roughness: 0.4 }),
    mud: MSM({ map: rep(groundTexture(), 10, 10), color: 0x5a4a38, roughness: 0.97 }), asphalt: MSM({ map: rep(asphaltTexture(), 4, 4), roughness: 0.85 }), gravel: MSM({ map: rep(groundTexture(), 8, 30), color: 0x7a7468, roughness: 0.98 }) };
}
function base(renderer, o) {
  seed = o.seed || 3333;
  const S = new Stage(renderer), scene = S.scene;
  scene.background = new THREE.Color(o.bg ?? 0x05070a); scene.fog = new THREE.FogExp2(o.fog ?? 0x0b0e10, o.fogD ?? 0.03);
  S.outdoorFix = []; S.fixtures = [];
  S.lights = makeLightRig(scene, { shadowSize: 1024, torch: !!o.torch });
  const M = mats(); S.M = M;
  S.mats.wall = M.wall; S.mats.wainscot = M.wainscot; S.mats.metalLight = M.metal; S.mats.tube = M.tube;
  S.indoor = o.indoor || (() => true); S.zoneOf = () => 'a'; S.ceilingAt = o.ceil || (() => 3);
  S.bounds = o.bounds; S.bakeRegion = null; S.groundY = o.groundY || (() => 0);
  S.ambIn = o.ambIn || { hemi: 0.22, sky: 0xc9d2cc, gnd: 0x55594f, moon: 0, fog: [0x0b0e10, 0.012] };
  S.ambOut = o.ambOut || { hemi: 0.08, sky: 0x4e5c6c, gnd: 0x16181a, moon: 0.12, fog: [0x0b1016, 0.02] };
  S.propsReady = Promise.resolve(); S.anim = [];
  S.update = (dt, cam) => { for (const f of S.anim) f(dt, cam); };
  return S;
}
function room(S, x0, z0, x1, z1, h, o = {}) {
  const holes = o.holes || [];
  const side = (k, ax, az, bx, bz) => { const q = holes.find(q => q.side === k); if (!q) S.wall(ax, az, bx, bz, h, { mat: o.wallMat, noWainscot: !!o.noWainscot }); else S.wallWithHole(ax, az, bx, bz, q.a, q.b, q.dh || 2.15, h, { mat: o.wallMat, noWainscot: !!o.noWainscot }); };
  side('s', x0, z0, x1, z0); side('n', x0, z1, x1, z1); side('w', x0, z0, x0, z1); side('e', x1, z0, x1, z1);
  plane(S, x1 - x0, z1 - z0, o.floorMat || S.M.floor, (x0 + x1) / 2, 0.001, (z0 + z1) / 2);
  if (!o.noCeil) { const c = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), o.ceilMat || MSM({ color: 0xcfcbc0, roughness: 0.9 })); c.rotation.x = Math.PI / 2; c.position.set((x0 + x1) / 2, h, (z0 + z1) / 2); S.scene.add(c); }
}
function table(S, x, z, w, d, h = 0.76, mat) { const m = mat || S.M.wood; S.box(w, 0.05, d, m, x, h, z, { solid: true }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.box(0.05, h, 0.05, m, x + sx * (w / 2 - 0.06), h / 2, z + sz * (d / 2 - 0.06)); }
// 临街店面：一整块立面贴图 + 发光的橱窗 + 招牌
const SHOPS = ['五金 · HARDWARE', '理发 · BARBER', '药房 · PHARMACY', '餐馆 · DINER', '洗衣 · LAUNDROMAT', '唱片 · RECORDS', '保险 · INSURANCE', '面包 · BAKERY', '电器 · TV & RADIO', '书店 · BOOKS', '服装 · CLOTHING', '花店 · FLORIST'];
function facadeTex(name, k) {
  return ctex(512, 384, (g, w, h) => {
    const cols = ['#7a4a34', '#8a6a4a', '#5a5a52', '#6a3a30', '#7a7262', '#4a4a5a'];
    g.fillStyle = cols[k % cols.length]; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 14) for (let x = (y / 14) % 2 ? 0 : 20; x < w; x += 40) { g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x, y, 38, 1); }
    g.fillStyle = '#1a1a18'; g.fillRect(30, 220, w - 60, 140);
    g.fillStyle = 'rgba(255,214,150,.75)'; g.fillRect(40, 230, w - 180, 120); g.fillStyle = '#2a1a10'; g.fillRect(w - 128, 230, 78, 130);
    g.fillStyle = '#e8dcc0'; g.fillRect(30, 170, w - 60, 40); g.fillStyle = '#1a2a3a'; g.font = `bold 26px ${CN}`; g.fillText(name, 44, 199);
    for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(40,50,60,.9)'; g.fillRect(40 + i * 118, 40, 80, 90); g.fillStyle = rnd() < 0.4 ? 'rgba(255,220,160,.55)' : 'rgba(80,90,110,.4)'; g.fillRect(44 + i * 118, 44, 72, 82); }
    grime(g, w, h, 0.12);
  });
}
function block(S, x0, z0, x1, z1, k0 = 0) {
  // 一个街区：实心盒子 + 四面临街立面
  const h = 7 + rnd() * 5, M = S.M;
  S.box(x1 - x0, h, z1 - z0, MSM({ color: 0x5a4e44, roughness: 0.9 }), (x0 + x1) / 2, h / 2, (z0 + z1) / 2, { solid: true, cast: false });
  const faces = [[x0, z0, x1, z0, Math.PI], [x0, z1, x1, z1, 0], [x0, z0, x0, z1, -Math.PI / 2], [x1, z0, x1, z1, Math.PI / 2]];
  faces.forEach(([ax, az, bx, bz, ry], fi) => {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.floor(len / 10));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = lerp(ax, bx, t), z = lerp(az, bz, t), off = 0.03;
      const nx = Math.sin(ry) * off, nz = Math.cos(ry) * off;
      const m = decal(S, len / n - 0.4, 6.4, facadeTex(SHOPS[(k0 + fi * 3 + i) % SHOPS.length], k0 + i + fi), x + nx, 3.2, z + nz, ry, { glow: 0.06 });
      m.userData.noBlock = true;
    }
  });
}
const lerp = (a, b, t) => a + (b - a) * t;
function streetLamp(S, x, z) { S.scene.add(tube(V3(x, 0, z), V3(x, 5.2, z), 0.07, S.M.metal)); fixture(S, V3(x, 5.1, z), { color: 0xffc88a, I: 7, out: true, geo: new THREE.SphereGeometry(0.16, 10, 8) }); }
function makePickup(col = 0x6a2a1a) {
  const g = new THREE.Group(), paint = MSM({ color: col, roughness: 0.45, metalness: 0.3 }), dark = MSM({ color: 0x0c0c0c, roughness: 0.6 }), glass = MSM({ color: 0x0c1014, roughness: 0.08, metalness: 0.4 });
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  add(roundedBox(1.9, 0.7, 5.0, 0.08), paint, 0, 0.75, 0);
  add(roundedBox(1.84, 0.7, 1.7, 0.1), paint, 0, 1.45, 0.55); add(roundedBox(1.8, 0.5, 1.62, 0.08), glass, 0, 1.5, 0.56);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.08, 0.45, 2.2), paint, s * 0.92, 1.3, -1.35);
  const wg = new THREE.CylinderGeometry(0.38, 0.38, 0.26, 16); wg.rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(wg, dark, sx * 0.88, 0.38, sz * 1.6);
  const head = MSM({ color: 0x222, emissive: 0xfff0c8, emissiveIntensity: 0 });
  for (const s of [-1, 1]) add(new THREE.CircleGeometry(0.12, 14), head, s * 0.62, 0.85, 2.51);
  const wind = add(new THREE.PlaneGeometry(1.7, 0.5), MSM({ color: 0x0c1014, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.9 }), 0, 1.55, 1.42); wind.rotation.x = -0.35;
  g.userData = { head, wind };
  return g;
}
function container(S, x, z, w, d, col) { const c = S.box(w, 2.6, d, MSM({ color: col, roughness: 0.6, metalness: 0.4 }), x, 1.3, z, { solid: true }); for (let i = -2; i <= 2; i++) S.box(0.04, 2.5, 0.04, MSM({ color: 0x2a2a2a, roughness: 0.6 }), x + (w > d ? i * w / 5 : w / 2 + 0.02), 1.3, z + (w > d ? d / 2 + 0.02 : i * d / 5)); return c; }

// =====================================================================
//  m33a · 封口款（镇银行）
// =====================================================================
function buildM33a(renderer) {
  const P = SP.m33a;
  const S = base(renderer, { seed: 3301, bounds: P.bounds, fogD: 0.02, torch: false, indoor: (x, z) => z > 6.1 && z < 20 && x > -8 && x < 8, ceil: (x, z) => (z > 6 ? 3.6 : 40),
    ambIn: { hemi: 0.2, sky: 0xd8d0b8, gnd: 0x4a4030, moon: 0, fog: [0x0b0b08, 0.01] }, ambOut: { hemi: 0.1, sky: 0x5a6478, gnd: 0x1a1a1a, moon: 0.12, fog: [0x10141a, 0.02] } });
  const M = S.M, sc = S.scene;
  plane(S, 80, 30, M.asphalt, 0, 0, -1);
  plane(S, 80, 3, MSM({ map: rep(M.ctex.map, 20, 1), roughness: 0.9, color: 0x8a8680 }), 0, 0.12, 4.5);
  S.box(80, 0.12, 3, MSM({ color: 0x7a7670, roughness: 0.9 }), 0, 0.06, 4.5, { cast: false });
  const lineM = MSM({ color: 0xd8d0b0, roughness: 0.7 }); for (let x = -38; x < 40; x += 6) plane(S, 2.4, 0.14, lineM, x, 0.008, -1);
  // 营业厅
  room(S, -8, 6, 8, 20, 3.6, { holes: [{ side: 's', a: 6.8, b: 9.2, dh: 2.6 }], floorMat: MSM({ map: rep(floorTextures().map, 4, 4), roughness: 0.35, color: 0xd8d4c8 }) });
  for (const [x, z] of [[-4, 10], [4, 10], [-4, 16], [4, 16]]) S.troffer(x, z, 3.58, 0);
  // 银行立面 + 对街的银行钟
  S.box(18, 5.5, 0.3, MSM({ color: 0x8a7a64, roughness: 0.85 }), 0, 6.35, 5.85, { cast: false });
  decal(S, 5.2, 0.7, signTexture([{ text: '霍金斯镇银行 · HAWKINS BANK', font: `bold 44px ${CN}` }], { w: 1024, h: 140, bg: '#1a2a3a', fg: '#e8d8a8' }), 0, 4.0, 5.68, Math.PI, { glow: 0.4 });
  S.clockFace = decal(S, 0.9, 0.9, clockTexture(19, 48), 4.6, 4.2, 5.68, Math.PI, { glow: 0.3 });
  // 柜台（夜间交割）+ 玻璃隔断
  S.box(12, 1.1, 0.7, MSM({ color: 0x5a3a24, roughness: 0.5 }), 0, 0.55, P.counter[1] + 0.2, { solid: true });
  S.box(12, 0.06, 0.8, MSM({ color: 0x2a2a28, roughness: 0.3 }), 0, 1.13, P.counter[1] + 0.2);
  for (let x = -5.5; x <= 5.5; x += 2.2) S.scene.add(tube(V3(x, 1.16, P.counter[1] + 0.5), V3(x, 2.4, P.counter[1] + 0.5), 0.02, M.steel));
  const glassP = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 1.2), M.glass); glassP.position.set(0, 1.8, P.counter[1] + 0.52); glassP.userData.noBlock = true; sc.add(glassP);
  // 两只编号钱箱 + 账页
  const boxM = MSM({ color: 0x3a4a3a, roughness: 0.5, metalness: 0.5 });
  S.cashBoxes = {};
  for (const [k, [x, z], num] of [['A', P.boxA, 'HB-0419'], ['B', P.boxB, 'HB-0731']]) {
    const g = new THREE.Group(); g.position.set(x, 1.16, z); sc.add(g); g.userData.dyn = true;
    const b = new THREE.Mesh(roundedBox(0.5, 0.28, 0.34, 0.02), boxM); b.position.y = 0.14; b.castShadow = true; g.add(b);
    const lab = decal(S, 0.3, 0.08, signTexture([{ text: num, font: `bold 40px ${TYPE}` }], { w: 256, h: 64, bg: '#e8e4d4', fg: '#1a1a1a' }), 0, 0.15, 0.172, 0, { parent: g });
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 6, 12, Math.PI), M.steel); h.position.set(0, 0.29, 0); g.add(h);
    S.cashBoxes[k] = { g, num };
  }
  S.ledger = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.3), MSM({ map: paperTex(['夜间交割 · 账页', '11/9 19:55', '特别安置费', '箱号 HB-0419', '承包商：▤▤▤'], { w: 384, h: 512, red: [3] }), roughness: 0.9 }));
  S.ledger.rotation.x = -Math.PI / 2; S.ledger.position.set(P.ledger[0], 1.165, P.ledger[1] - 0.15); sc.add(S.ledger); S.ledger.userData.dyn = true;
  S.alarm = fixture(S, V3(0, 3.4, 13), { color: 0xff2010, I: 0, geo: new THREE.CylinderGeometry(0.08, 0.1, 0.1, 12) });
  // 大厅：等候椅、立柱、地毯
  for (const x of [-5, 5]) S.box(0.5, 3.6, 0.5, MSM({ color: 0xd8d0c0, roughness: 0.6 }), x, 1.8, 11, { solid: true });
  for (const x of [-6.6, -5.8, -5.0]) S.box(0.6, 0.45, 0.6, M.wood, x, 0.23, 8.2);
  plane(S, 4, 7, MSM({ color: 0x6a1a1a, roughness: 0.95 }), 0, 0.005, 10.5);
  // 乔纳森的车 + 巡逻车
  S.car = makeCar(0x5a4a2e); S.car.position.set(P.car[0], 0, P.car[1]); S.car.rotation.y = Math.PI / 2; sc.add(S.car);
  S.solids.push([P.car[0] - 2.2, P.car[1] - 0.9, P.car[0] + 2.2, P.car[1] + 0.9]);
  S.police = makePoliceCar(); S.police.visible = false; sc.add(S.police);
  S.copLight = fixture(S, V3(30, 1.9, -1), { color: 0xff2020, I: 0, out: true, geo: new THREE.SphereGeometry(0.01) });
  S.copLight2 = fixture(S, V3(30, 1.9, -1), { color: 0x2040ff, I: 0, out: true, geo: new THREE.SphereGeometry(0.01) });
  for (const x of [-24, -12, 12, 24]) streetLamp(S, x, 3.4);
  for (const x of [-24, 24]) { S.box(12, 8, 8, MSM({ color: 0x4a4038, roughness: 0.9 }), x, 4, 10.2, { solid: true, cast: false }); decal(S, 11, 6, facadeTex(SHOPS[(x > 0 ? 3 : 5)], x > 0 ? 2 : 4), x, 3.2, 6.17, Math.PI, { glow: 0.06 }); }
  for (let x = -36; x <= 36; x += 12) { S.box(10, 7, 8, MSM({ color: 0x4a443c, roughness: 0.9 }), x, 3.5, -12, { solid: true, cast: false }); decal(S, 9.6, 6, facadeTex(SHOPS[(x + 36) / 12 % SHOPS.length], x), x, 3.2, -7.97, 0, { glow: 0.06 }); }
  return S;
}

// =====================================================================
//  m33b · 霍金斯商业街路网（街机追逐 / 搜索）
// =====================================================================
function buildM33b(renderer) {
  const P = SP.m33b;
  const S = base(renderer, { seed: 3302, bounds: P.bounds, fogD: 0.012, torch: false, indoor: () => false, ceil: () => 60,
    ambOut: { hemi: 0.12, sky: 0x5a6478, gnd: 0x1a1a1a, moon: 0.14, fog: [0x10141a, 0.012] } });
  const M = S.M, sc = S.scene, H = P.half;
  plane(S, 160, 200, M.asphalt, 20, 0, -80);
  // 河（两座桥：x = 0 和 x = 40 的街）
  const water = plane(S, 160, P.river[1] - P.river[0], MSM({ color: 0x0a1820, roughness: 0.05, metalness: 0.6 }), 20, -0.6, (P.river[0] + P.river[1]) / 2);
  S.anim.push(dt => { water.material.roughness = 0.05 + Math.sin(performance.now() * 0.001) * 0.02; });
  // 街区（街道之间）
  const xs = P.streetsX, zs = P.streetsZ;
  let k = 0;
  const edgesX = [-50].concat(xs.flatMap(x => [x - H, x + H])).concat([90]);
  const edgesZ = [12].concat(zs.flatMap(z => [z + H, z - H])).concat([-170]);
  for (let i = 0; i < edgesX.length; i += 2) for (let j = 0; j < edgesZ.length; j += 2) {
    const x0 = edgesX[i], x1 = edgesX[i + 1], z1 = edgesZ[j], z0 = edgesZ[j + 1];
    if (x1 - x0 < 2 || z1 - z0 < 2) continue;
    // 河从这块地中间穿过：分成南北两块，中间是水
    if (z0 < P.river[1] && z1 > P.river[0]) {
      if (z1 > P.river[1] + 2) block(S, x0 + 1, P.river[1] + 1, x1 - 1, z1 - 1, k++);
      if (z0 < P.river[0] - 2) block(S, x0 + 1, z0 + 1, x1 - 1, P.river[0] - 1, k++);
      S.solids.push([x0, P.river[0], x1, P.river[1]]);
    } else block(S, x0 + 1, z0 + 1, x1 - 1, z1 - 1, k++);
  }
  // 桥：栏杆 + 桥面
  for (const x of [0, 40]) {
    S.box(H * 2, 0.4, P.river[1] - P.river[0] + 2, MSM({ color: 0x6a665e, roughness: 0.85 }), x, -0.2, (P.river[0] + P.river[1]) / 2, { cast: false });
    for (const s of [-1, 1]) { S.box(0.25, 1.1, P.river[1] - P.river[0] + 2, M.metal, x + s * (H - 0.2), 0.55, (P.river[0] + P.river[1]) / 2, { cast: false }); }
  }
  // 车道线 + 路灯 + 交通灯
  const lineM = MSM({ color: 0xd8d0b0, roughness: 0.7 });
  for (const x of xs) for (let z = 10; z > -168; z -= 6) plane(S, 0.14, 2.4, lineM, x, 0.008, z);
  for (const z of zs) for (let x = -48; x < 88; x += 6) plane(S, 2.4, 0.14, lineM, x, 0.008, z);
  for (const x of xs) for (const z of zs) { streetLamp(S, x + H + 0.6, z + H + 0.6); const tl = fixture(S, V3(x - H - 0.4, 4.2, z - H - 0.4), { color: [0xff3020, 0x30ff60, 0xffc020][(x + z) % 3 === 0 ? 0 : 1], I: 1.4, out: true, geo: new THREE.SphereGeometry(0.12) }); sc.add(tube(V3(x - H - 0.4, 0, z - H - 0.4), V3(x - H - 0.4, 4.2, z - H - 0.4), 0.06, M.metal)); }
  S.car = makeCar(0x5a4a2e); sc.add(S.car);
  S.cops = [makePoliceCar(), makePoliceCar(), makePoliceCar(), makePoliceCar()]; for (const c of S.cops) { c.visible = false; sc.add(c); }
  S.copLights = S.cops.map(() => [fixture(S, V3(0, -50, 0), { color: 0xff2020, I: 0, out: true, geo: new THREE.SphereGeometry(0.01) }), fixture(S, V3(0, -50, 0), { color: 0x2040ff, I: 0, out: true, geo: new THREE.SphereGeometry(0.01) })]);
  // 车流事件：路口横穿的车队 / 桥上的卡车
  S.traffic = [0, 1, 2].map(i => { const c = makeCar([0x7a2a20, 0x2a4a6a, 0x8a8a7a][i]); sc.add(c); c.visible = false; return c; });
  S.truck = makeVan(); S.truck.visible = false; sc.add(S.truck);
  // 路标（任务提示）
  const markM = new THREE.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  S.gate = new THREE.Mesh(new THREE.TorusGeometry(H - 0.4, 0.12, 8, 40), markM); S.gate.userData.noBlock = true; sc.add(S.gate);
  return S;
}

// =====================================================================
//  m33c · 武装国度 / 体育馆外设备间 / 电影院招牌
// =====================================================================
function buildM33c(renderer) {
  const P = SP.m33c;
  const S = base(renderer, { seed: 3303, bounds: P.bounds, fogD: 0.016, indoor: (x, z) => (x > -5 && x < 5 && z < 4 && z > -4) || (x > 57 && x < 63 && z < 1 && z > -3), ceil: (x, z) => (x < 6 && z < 4 ? 3.0 : x > 56 && x < 64 && z < 1 ? 2.6 : 40),
    ambIn: { hemi: 0.22, sky: 0xd8d0b8, gnd: 0x4a4030, moon: 0, fog: [0x0b0b08, 0.01] }, ambOut: { hemi: 0.1, sky: 0x5a6478, gnd: 0x1a1a1a, moon: 0.12, fog: [0x10141a, 0.016] } });
  const M = S.M, sc = S.scene;
  plane(S, 130, 22, M.asphalt, 52, 0, 6);
  // 商店
  room(S, -5, -4, 5, 4, 3.0, { holes: [{ side: 'n', a: 4.3, b: 5.7 }] });
  for (const [x, z] of [[-2.5, 0], [2.5, 0]]) S.troffer(x, z, 2.98, 0);
  S.box(6, 1.0, 0.7, MSM({ color: 0x4a3626, roughness: 0.5 }), 0, 0.5, P.counter[1], { solid: true });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.02, 0.6), M.glass); glass.position.set(0, 1.01, P.counter[1]); sc.add(glass);
  // 枪架（墙上的长枪剪影）、弹药箱、价目牌
  const gunM = MSM({ color: 0x1a1816, roughness: 0.4, metalness: 0.6 }), stockM = MSM({ color: 0x5a3a20, roughness: 0.6 });
  for (let i = 0; i < 9; i++) { const x = -4 + i; S.box(0.05, 1.1, 0.06, gunM, x, 1.9, -3.9); S.box(0.06, 0.32, 0.08, stockM, x, 1.3, -3.9); }
  for (let i = 0; i < 6; i++) S.box(0.5, 0.3, 0.35, MSM({ color: 0x3a4a2a, roughness: 0.6 }), -4.2 + (i % 3) * 0.55, 0.15 + Math.floor(i / 3) * 0.3, 2.8);
  decal(S, 2.0, 0.5, signTexture([{ text: '武装国度 · ARMED NATION', font: `bold 40px ${CN}` }], { w: 1024, h: 200, bg: '#1a1a1a', fg: '#e8c040' }), 0, 2.5, -3.94, 0, { glow: 0.3 });
  S.priceList = decal(S, 0.9, 1.2, paperTex(['价目', '猎枪 ............ $129', '左轮 ............ $189', '霰弹 / 箱 ...... $18', '捕猎套具 ........ $42', 'RPG（特批）..... $——', '弹药（任务）.... $——'], { w: 384, h: 512, red: [5, 6] }), 3.6, 1.8, -3.94, 0);
  S.door = S.box(1.2, 2.2, 0.06, MSM({ color: 0x3a2a1a, roughness: 0.6 }), 0, 1.1, 4.0); S.door.userData.dyn = true;
  S.bell = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), MSM({ color: 0xc8a040, metalness: 0.9, roughness: 0.3 })); S.bell.rotation.x = Math.PI; S.bell.position.set(0.5, 2.3, 3.9); sc.add(S.bell);
  S.radioLamp = fixture(S, V3(-3.4, 1.15, -1.6), { color: 0xff9020, I: 0.4, geo: new THREE.BoxGeometry(0.06, 0.03, 0.02) });
  S.box(0.4, 0.2, 0.25, M.dark, -3.4, 1.1, -1.6);
  S.case = S.box(0.7, 0.2, 0.42, MSM({ color: 0x3a2a1a, roughness: 0.5 }), 1.2, 1.12, P.counter[1]); S.case.userData.dyn = true; S.case.visible = false;
  S.crates = [0, 1, 2].map(i => { const c = S.box(1.0, 0.5, 0.6, MSM({ color: 0x4a5a3a, roughness: 0.6 }), -1.6 + i * 1.1, 0.25, -2.7); c.userData.dyn = true; c.visible = false; return c; });
  // 外面：乔纳森的车
  S.car = makeCar(0x5a4a2e); S.car.position.set(P.car[0], 0, P.car[1]); S.car.rotation.y = Math.PI / 2; sc.add(S.car);
  S.solids.push([P.car[0] - 2.2, P.car[1] - 0.9, P.car[0] + 2.2, P.car[1] + 0.9]);
  S.carCase = S.box(0.7, 0.2, 0.42, MSM({ color: 0x3a2a1a, roughness: 0.5 }), 0, 0.98, -0.4, { parent: S.car }); S.carCase.visible = false;
  streetLamp(S, 6, 6); streetLamp(S, -6, 6);
  // 体育馆外设备间（两格储物）
  room(S, 57, -3, 63, 1, 2.6, { holes: [{ side: 'n', a: 2.3, b: 3.7 }], wallMat: M.conc, noWainscot: true });
  S.box(30, 8, 0.3, MSM({ color: 0x8a6a4a, roughness: 0.85 }), 60, 4, -3.4, { cast: false });
  decal(S, 6, 1.0, signTexture([{ text: '霍金斯中学 · 体育馆', font: `bold 44px ${CN}` }], { w: 1024, h: 170, bg: '#1a3a2a', fg: '#e8d8a8' }), 60, 5.2, -3.22, 0);
  S.cellLabels = P.cells.map(([x, z], i) => { S.box(1.3, 2.0, 0.6, MSM({ color: 0x5a6a60, roughness: 0.5, metalness: 0.5 }), x, 1.0, z - 0.6, { solid: true }); return decal(S, 0.5, 0.16, signTexture([{ text: '空', font: `bold 40px ${CN}` }], { w: 256, h: 80, bg: '#e8e4d4', fg: '#222' }), x, 1.6, z - 0.28, 0); });
  S.shedDoor = new THREE.Group(); S.shedDoor.position.set(59.3, 0, 1); sc.add(S.shedDoor); S.box(1.4, 2.1, 0.06, MSM({ color: 0x5a6a5e, roughness: 0.45, metalness: 0.5 }), 0.7, 1.05, 0, { parent: S.shedDoor });
  S.bigCrate = S.box(1.4, 0.7, 0.8, MSM({ color: 0x3a4a2a, roughness: 0.6 }), 60, 0.35, 3.0); S.bigCrate.userData.dyn = true;
  fixture(S, V3(60, 2.5, 1.3), { color: 0xffd8a0, I: 3, out: true });
  // 电影院招牌
  S.box(14, 9, 6, MSM({ color: 0x5a2a2a, roughness: 0.85 }), P.cinema[0], 4.5, P.cinema[1] - 3, { solid: true, cast: false });
  S.box(10, 2.2, 1.4, MSM({ color: 0x1a1a1a, roughness: 0.5 }), P.cinema[0], 5.0, P.cinema[1] + 0.7);
  S.marquee = decal(S, 9.6, 1.6, ctex(1024, 170, (g, w, h) => { g.fillStyle = '#f2ecd8'; g.fillRect(0, 0, w, h); g.fillStyle = '#1a1a1a'; g.font = 'bold 58px Arial'; g.fillText('NANCY WHEELER IS A', 40, 76); g.fillStyle = '#7a1a10'; g.fillText('S—', 760, 76); g.font = 'bold 40px Arial'; g.fillStyle = '#1a1a1a'; g.fillText('NOW SHOWING · MIDNIGHT', 60, 150); }), P.cinema[0], 5.0, P.cinema[1] + 1.42, 0, { glow: 0.5 });
  for (let i = 0; i < 18; i++) fixture(S, V3(P.cinema[0] - 4.8 + i * 0.56, 6.15, P.cinema[1] + 1.45), { color: 0xffe0a0, I: 0.25, out: true, geo: new THREE.SphereGeometry(0.05) });
  fixture(S, V3(P.cinema[0], 4.0, P.cinema[1] + 1.6), { color: 0xffd8a0, I: 6, out: true });
  return S;
}

// =====================================================================
//  m33d · 霍金斯警局（buildStation）+ 电影院街口（x 80..110）+ 体育馆走廊（x 134..150）
// =====================================================================
function buildM33d(renderer) {
  const P = SP.m33d;
  const S = buildStation(renderer); const sc = S.scene;
  S.bounds = P.bounds;
  const M = mats();
  // 讯问桌上的普通装备箱（警察从乔纳森的车里找出来的）
  S.evCase = new THREE.Mesh(roundedBox(0.7, 0.2, 0.42, 0.02), MSM({ color: 0x3a2a1a, roughness: 0.5 })); S.evCase.position.set(P.box[0], 1.02, P.box[1]); sc.add(S.evCase); S.evCase.userData.dyn = true;
  S.evGuns = new THREE.Group(); sc.add(S.evGuns); S.evGuns.position.set(P.box[0] + 0.5, 0.92, P.box[1] + 0.1);
  for (let i = 0; i < 3; i++) { const g = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.6 + i * 0.12), MSM({ color: 0x1a1816, roughness: 0.4, metalness: 0.6 })); g.position.set(i * 0.12, 0, 0); g.rotation.y = 0.2; S.evGuns.add(g); }
  S.evGuns.visible = false;
  S.extinguisher = new THREE.Group(); sc.add(S.extinguisher); S.extinguisher.position.set(P.ext[0], 0, P.ext[1]);
  const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.5, 14), MSM({ color: 0xc01a10, roughness: 0.4 })); ex.position.y = 0.55; S.extinguisher.add(ex);
  // 灭火器、证物枪会被拿走 / 显示隐藏：标成动态物件，不进烘焙几何 —— 这样警局的几何哈希和 m03 一致，能直接用 m03 烘好的光照贴图
  for (const o of [S.extinguisher, ex, S.evGuns, ...S.evGuns.children]) o.userData.dyn = true;
  // 电影院街口
  const asph = MSM({ map: rep(asphaltTexture(), 4, 4), roughness: 0.85 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(36, 20), asph); ground.rotation.x = -Math.PI / 2; ground.position.set(P.cine[0], 0.002, P.cine[1] + 4); sc.add(ground);
  const cin = new THREE.Mesh(new THREE.BoxGeometry(14, 9, 6), MSM({ color: 0x5a2a2a, roughness: 0.85 })); cin.position.set(P.cine[0], 4.5, P.cine[1] - 3); sc.add(cin);
  const marq = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.6), MSM({ map: ctex(1024, 170, (g, w, h) => { g.fillStyle = '#f2ecd8'; g.fillRect(0, 0, w, h); g.fillStyle = '#1a1a1a'; g.font = 'bold 58px Arial'; g.fillText('NANCY WHEELER IS A', 40, 76); g.fillStyle = '#7a1a10'; g.fillText('S—', 760, 76); }), emissive: 0xffffff, emissiveIntensity: 0.4 }));
  marq.material.emissiveMap = marq.material.map; marq.position.set(P.cine[0], 5.0, P.cine[1] + 1.42); sc.add(marq);
  const cl = { pos: V3(P.cine[0], 4.2, P.cine[1] + 2.0), color: 0xffd8a0, I: 7, power: 1, r: 0.06, lensE: 0 }; (S.outdoorFix || S.fixtures).push(cl);
  const cl2 = { pos: V3(P.cine[0] + 6, 5.0, P.cine[1] + 8), color: 0xffc88a, I: 6, power: 1, r: 0.06, lensE: 0 }; (S.outdoorFix || S.fixtures).push(cl2);
  S.cineCar = makeCar(0x5a4a2e); S.cineCar.position.set(P.cine[0] - 6, 0, P.cine[1] + 6); S.cineCar.rotation.y = Math.PI / 2; sc.add(S.cineCar);
  S.cineCop = makePoliceCar(); S.cineCop.position.set(P.cine[0] + 9, 0, P.cine[1] + 7); S.cineCop.rotation.y = -Math.PI / 2; S.cineCop.visible = false; sc.add(S.cineCop);
  // 体育馆走廊（长椅、电话、窗）
  const cor = new THREE.Group(); sc.add(cor);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 3), MSM({ map: rep(floorTextures().map, 4, 1), roughness: 0.4, color: 0xc8c0a8 })); floor.rotation.x = -Math.PI / 2; floor.position.set(P.corridor[0], 0.002, P.corridor[1]); cor.add(floor);
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(16, 3, 0.1), M.wall); w.position.set(P.corridor[0], 1.5, P.corridor[1] + s * 1.5); cor.add(w); }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(16, 3), MSM({ color: 0xd8d4c8, roughness: 0.9 })); ceil.rotation.x = Math.PI / 2; ceil.position.set(P.corridor[0], 3, P.corridor[1]); cor.add(ceil);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.45, 0.45), M.wood); bench.position.set(P.corridor[0] + 1, 0.23, P.corridor[1] + 1.15); cor.add(bench);
  const phone = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.35, 0.15), MSM({ color: 0x2a2a2a, roughness: 0.4 })); phone.position.set(P.corridor[0] - 4, 1.4, P.corridor[1] + 1.42); cor.add(phone); S.corPhone = phone;
  for (const x of [-5, 0, 5]) { const f = { pos: V3(P.corridor[0] + x, 2.9, P.corridor[1]), color: 0xe8f0e8, I: 2.2, power: 1, r: 0.06, lensE: 0 }; S.fixtures.push(f); }
  S.solids.push([P.corridor[0] - 8, P.corridor[1] - 1.6, P.corridor[0] + 8, P.corridor[1] - 1.45], [P.corridor[0] - 8, P.corridor[1] + 1.45, P.corridor[0] + 8, P.corridor[1] + 1.6]);
  return S;
}

// =====================================================================
//  m33e · 警局后巷 → 旧铁道货场 → 去体育馆的公路
// =====================================================================
function buildM33e(renderer) {
  const P = SP.m33e;
  const S = base(renderer, { seed: 3305, bounds: P.bounds, fogD: 0.022, torch: false, indoor: () => false, ceil: () => 60,
    ambOut: { hemi: 0.09, sky: 0x4e5a6c, gnd: 0x16161a, moon: 0.14, fog: [0x0e1216, 0.022] } });
  const M = S.M, sc = S.scene;
  // 后巷：两侧砖墙
  plane(S, 8, 30, M.asphalt, 0, 0, 14);
  for (const s of [-1, 1]) S.box(0.4, 6, 28, MSM({ color: 0x6a3a2a, roughness: 0.9 }), s * 3.6, 3, 14, { solid: true, cast: false });
  S.box(7.6, 6, 0.4, MSM({ color: 0x6a3a2a, roughness: 0.9 }), 0, 3, -0.2, { solid: true });
  S.backDoor = new THREE.Group(); S.backDoor.position.set(-0.6, 0, 0.0); sc.add(S.backDoor); S.box(1.2, 2.2, 0.06, MSM({ color: 0x4a4a44, roughness: 0.5, metalness: 0.5 }), 0.6, 1.1, 0, { parent: S.backDoor });
  fixture(S, V3(0, 2.6, 0.4), { color: 0xffd8a0, I: 2.4, out: true, geo: new THREE.CylinderGeometry(0.08, 0.1, 0.12, 12) });
  for (let i = 0; i < 4; i++) S.box(0.8, 1.2, 0.8, MSM({ color: 0x3a4a3a, roughness: 0.6 }), (i % 2 ? 2.6 : -2.6), 0.6, 6 + i * 5);
  // 货场：碎石路、铁轨、货柜、围栏、平交道栏杆
  plane(S, 30, 120, M.gravel, 0, 0.001, 90);
  const railM = MSM({ color: 0x5a5048, roughness: 0.4, metalness: 0.7 }), tieM = MSM({ color: 0x3a2a1a, roughness: 0.9 });
  for (const zc of [106, 112]) { for (const s of [-0.72, 0.72]) S.box(30, 0.12, 0.08, railM, 0, 0.06, zc + s, { cast: false }); for (let x = -14; x < 14; x += 0.7) S.box(0.22, 0.06, 2.0, tieM, x, 0.03, zc, { cast: false }); }
  S.containers = P.containers.map(([x, z, w, d], i) => container(S, x, z, w, d, [0x7a2a1a, 0x2a4a6a, 0x4a6a3a, 0x8a6a2a, 0x5a5a5a, 0x6a2a2a, 0x3a3a5a][i % 7]));
  for (const s of [-1, 1]) for (let z = 32; z < 140; z += 3) S.scene.add(tube(V3(s * 12, 0, z), V3(s * 12, 2.2, z), 0.04, M.metal));
  S.solids.push([-12.2, 30, -11.8, 150], [11.8, 30, 12.2, 150]);
  const fenceM = MSM({ color: 0x8a8a88, roughness: 0.5, metalness: 0.6, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
  for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(110, 2.2), fenceM); f.rotation.y = Math.PI / 2; f.position.set(s * 12, 1.1, 85); f.userData.noBlock = true; sc.add(f); }
  // 平交道栏杆（玩家要绕过去）
  S.barrier = new THREE.Group(); S.barrier.position.set(-5, 1.0, P.crossing[1] - 3.5); sc.add(S.barrier);
  S.box(7, 0.12, 0.12, MSM({ color: 0xe8e0d0, roughness: 0.5 }), 3.5, 0, 0, { parent: S.barrier });
  for (let i = 0; i < 4; i++) S.box(0.5, 0.13, 0.13, M.red, 0.8 + i * 1.6, 0, 0, { parent: S.barrier });
  S.box(0.3, 1.2, 0.3, M.yellow, -5, 0.6, P.crossing[1] - 3.5);
  S.barrierLamp = fixture(S, V3(-5, 1.4, P.crossing[1] - 3.5), { color: 0xff2010, I: 0, out: true, geo: new THREE.SphereGeometry(0.08) });
  for (const z of [40, 64, 88, 112, 136]) { fixture(S, V3(-11, 7, z), { color: 0xd8d8c0, I: 6, out: true }); S.scene.add(tube(V3(-11, 0, z), V3(-11, 7, z), 0.08, M.metal)); }
  // 公路（去体育馆）
  plane(S, 10, 20, M.asphalt, 0, 0.003, 142);
  // 车：乔纳森的车 + 两辆皮卡
  S.car = makeCar(0x5a4a2e); sc.add(S.car);
  S.carBox = S.box(0.7, 0.2, 0.42, MSM({ color: 0x3a2a1a, roughness: 0.5 }), 0, 0.98, -0.6, { parent: S.car });
  S.trucks = [makePickup(0x6a2a1a), makePickup(0x3a3a2a)]; for (const t of S.trucks) sc.add(t);
  S.looseBox = S.box(0.7, 0.2, 0.42, MSM({ color: 0x3a2a1a, roughness: 0.5 }), 0, 0.1, 0); S.looseBox.visible = false; S.looseBox.userData.dyn = true;
  // 灭火器的白雾
  const fogT = ctex(64, 64, (g, w, h) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 30); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
  S.puffs = [];
  for (let i = 0; i < 26; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: fogT, color: 0xf0f2f4, transparent: true, opacity: 0, depthWrite: false })); sp.userData = { t: 9, v: V3(0, 0, 0), noBlock: true }; sc.add(sp); S.puffs.push(sp); }
  S.anim.push(dt => { for (const s of S.puffs) { const u = s.userData; if (u.t > 2.6) { s.material.opacity = 0; continue; } u.t += dt; s.position.addScaledVector(u.v, dt); u.v.multiplyScalar(1 - dt * 1.4); s.scale.setScalar(0.4 + u.t * 1.4); s.material.opacity = Math.max(0, 0.6 * (1 - u.t / 2.6)); } });
  return S;
}

// =====================================================================
//  m34 · 实验室正门接收台
// =====================================================================
function buildM34(renderer) {
  const P = SP.m34;
  const S = base(renderer, { seed: 3434, bounds: P.bounds, fogD: 0.01, torch: false, ceil: () => 3.4,
    ambIn: { hemi: 0.2, sky: 0xd8e0dc, gnd: 0x4a504c, moon: 0, fog: [0x0b0e0e, 0.008] } });
  const M = S.M, sc = S.scene;
  room(S, -8, -6, 8, 6, 3.4, { holes: [{ side: 'n', a: 7.0, b: 9.0 }], wallMat: MSM({ color: 0xc8ccc4, roughness: 0.8 }), noWainscot: true, floorMat: MSM({ map: rep(floorTextures().map, 6, 4), roughness: 0.35, color: 0xb8bcb4 }) });
  for (const [x, z] of [[-4, 2], [4, 2], [-4, -3], [4, -3]]) S.troffer(x, z, 3.38, 0);
  // 耐压隔栅（z = −2.2）：钢框 + 竖栅 + 厚玻璃；布伦纳在后面
  S.box(16, 0.3, 0.3, M.steel, 0, 3.25, P.grille, {});
  for (let x = -7.6; x <= 7.6; x += 0.4) S.scene.add(tube(V3(x, 0, P.grille), V3(x, 3.2, P.grille), 0.025, M.steel));
  S.solids.push([-8, P.grille - 0.1, 8, P.grille + 0.1]);
  const g2 = new THREE.Mesh(new THREE.PlaneGeometry(16, 3.2), MSM({ color: 0x9fb4bc, roughness: 0.03, metalness: 0.3, transparent: true, opacity: 0.16, depthWrite: false })); g2.position.set(0, 1.6, P.grille - 0.15); g2.userData.noBlock = true; sc.add(g2); S.glassG = g2;
  // 接收台（玻璃前）+ 递件槽
  S.box(3.2, 1.0, 0.8, MSM({ color: 0x5a5e5a, roughness: 0.5, metalness: 0.4 }), P.desk[0], 0.5, P.desk[1], { solid: true });
  S.box(0.8, 0.08, 0.6, M.dark, P.desk[0], 1.04, P.desk[1] - 0.6);
  S.docs = {
    receipt: new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.28), MSM({ map: paperTex(['县方受理回执', '案由：HNL 主门 · 假尸', '受理：11/9 20:40'], { w: 384, h: 512 }), roughness: 0.9 })),
    photo1: new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.12), MSM({ map: ctex(200, 240, (g, w, h) => { g.fillStyle = '#efe9d8'; g.fillRect(0, 0, w, h); g.fillStyle = '#4a4440'; g.fillRect(12, 12, w - 24, h - 70); g.fillStyle = '#c0281a'; g.fillRect(40, 60, 120, 18); g.fillStyle = '#333'; g.font = '16px Arial'; g.fillText('SEAL 7-B3', 20, h - 30); }), roughness: 0.8 })),
    photo2: new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.12), MSM({ map: ctex(200, 240, (g, w, h) => { g.fillStyle = '#efe9d8'; g.fillRect(0, 0, w, h); g.fillStyle = '#5a5248'; g.fillRect(12, 12, w - 24, h - 70); g.fillStyle = '#d8d0b8'; for (let i = 0; i < 30; i++) g.fillRect(30 + Math.random() * 130, 30 + Math.random() * 120, 6, 4); g.fillStyle = '#333'; g.font = '16px Arial'; g.fillText('LOT 7-B3-1108', 14, h - 30); }), roughness: 0.8 })),
    page: new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.21), MSM({ map: ctex(512, 360, (g, w, h) => { g.fillStyle = '#20345a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d8e4f0'; g.lineWidth = 3; g.beginPath(); g.arc(380, 180, 70, 0, 7); g.stroke(); g.strokeRect(40, 120, 150, 110); g.fillStyle = '#d8e4f0'; g.font = `18px ${CN}`; g.fillText('体育馆副站', 50, 112); g.fillText('主门（B3）', 340, 290); g.strokeStyle = '#ff5040'; g.beginPath(); g.moveTo(190, 175); g.lineTo(310, 180); g.stroke(); g.fillStyle = '#ff9080'; g.fillText('关停页 · 双边压合', 170, 40); }), roughness: 0.85 })),
    permit: new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.28), MSM({ map: paperTex(['县方移交许可', '体育馆启用 · 钥匙配置页', '签字：___ 布伦纳'], { w: 384, h: 512, red: [2] }), roughness: 0.9 })),
  };
  for (const k in S.docs) { const m = S.docs[k]; m.rotation.x = -Math.PI / 2; m.visible = false; m.userData.dyn = true; sc.add(m); }
  // 内线、监视器（维护员画面 + 锁环压力）
  S.box(0.2, 0.3, 0.1, M.dark, 2.0, 1.6, P.grille - 0.4);
  S.monitors = [];
  for (let i = 0; i < 3; i++) {
    const t = ctex(256, 192, (g, w, h) => { g.fillStyle = '#081008'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a8a4a'; g.font = '14px Courier New'; g.fillText(['B2 冷却阀间 · CAM 4', '锁环压力 · RING P', 'B3 主门 · CAM 1'][i], 8, 18); });
    const m = decal(S, 0.7, 0.52, t, P.monitor[0] + i * 0.78, 1.9, P.grille - 0.7, 0, { glow: 0.9 }); m.userData.tex = t; S.monitors.push(m);
    S.box(0.74, 0.56, 0.2, M.dark, P.monitor[0] + i * 0.78, 1.9, P.grille - 0.82);
  }
  // 布伦纳那边：操作台
  S.box(3.4, 0.95, 0.7, MSM({ color: 0x4a4e4a, roughness: 0.5, metalness: 0.5 }), 0, 0.48, -4.6, { solid: true });
  // 接待区：长椅、植物、海报
  for (const x of [-6.2, -5.4, -4.6]) S.box(0.6, 0.45, 0.6, MSM({ color: 0x3a4a5a, roughness: 0.7 }), x, 0.23, 4.4);
  decal(S, 1.6, 1.0, signTexture([{ text: '霍金斯国家实验室', font: `bold 44px ${CN}` }, { text: '能源部 · DEPT. OF ENERGY', font: `bold 28px Arial` }], { w: 768, h: 420, bg: '#e8ece8', fg: '#1a2a3a' }), 7.94, 1.8, 2.5, -Math.PI / 2);
  // 签字台（玻璃这边，小屏旁）
  table(S, P.sign[0], P.sign[1], 1.0, 0.6, 0.85, MSM({ color: 0x6a6e6a, roughness: 0.5 }));
  return S;
}

export function buildSet(mission, renderer) {
  const f = { m33a: buildM33a, m33b: buildM33b, m33c: buildM33c, m33d: buildM33d, m33e: buildM33e, m34: buildM34 }[mission] || buildM33a;
  return f(renderer);
}
export { makePickup };
