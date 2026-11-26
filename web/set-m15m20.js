// set-m15m20.js — 第四幕「颠倒世界」m15–m20 的布景（B 批次）
//   每关一个独立的小场景（Stage），用局部坐标；各场景原点对应 hawkins-map.js 里的地点（见 ANCHOR），
//   只做剧本里写到、玩家看得见的东西：
//   m15 霍金斯中学西侧走廊（义卖横幅、校钟、南门、公话亭、寻人单、办公室和归还记录夹板）
//   m16 泳池南门外（砖柱「出口」、灯柱、靠垫、公路、草坡、红框眼镜、拖痕、排水沟口、湿泥洼地）
//   m17 体育馆器材间（静水金属盆、收音机、旧回路牌「体育馆旧检修回路 ↔ B3」、导管）+ 残响里的空泳池
//   m18 采石场封锁线（警车、封锁带、一排车灯、记录桌、担架、转运计划板、记者）
//   m19 殡仪馆后侧冷藏室（担架台、假尸、斜照台灯、访问簿）+ 拜尔斯家台灯和餐具柜
//   m20 实验室西南排水渠（渠岸、安全台阶、渠底平台、桥、三斜纹白车、安全平台、B3 检修廊、施工图、防火门）
import * as THREE from './vendor/three.module.min.js';
import { Stage, roundedBox, canvas, tex, speckle, grime, signTexture, wallTextures, wainscotTexture, floorTextures, concreteTextures, asphaltTexture, groundTexture, fenceTexture, clockTexture } from './prologue-set.js';
import { makeLightRig } from './levelkit.js';
import { makePoliceCar } from './act1-set.js';
import { makeVan } from './set-m10.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const MSM = o => new THREE.MeshStandardMaterial(o);
let seed = 1520;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 场景原点对应的大地图位置（hawkins-map.js 的 building / PLACES）
export const ANCHOR = {
  m15: { map: 'middle_school 西翼走廊', x: 254, z: 247 },
  m16: { map: '中学泳池南门', x: 330, z: 232 },
  m17: { map: 'school_gym 器材间', x: 372, z: 252 },
  m18: { map: 'quarry 封锁线', x: 412, z: -281 },
  m19: { map: 'funeral_home 后门冷藏室', x: 238, z: 112 },
  m20: { map: 'lab_drain 西南排水渠', x: -458, z: 381 },
};

// ---------------------------------------------------------------- 各关地点（关卡逻辑和布景共用一张表）
export const SP = {
  m15: {
    start: [2.2, -0.4], nancy: [16.3, 0.95], nancyClock: [19.4, -0.9], office: [9.0, -0.75], officeIn: [8.0, -2.6],
    clock: [20, -1.1], south: [29.0, 0], phone: [1.4, 0.9], clip: [9.05, -1.3], janitor: [28.4, 0.8], sideLamp: [29.85, 1.1],
    doorGlass: [17.1, 1.6], bounds: [0.25, -5.0, 29.75, 1.4],
  },
  m16: {
    start: [0, 2.0], door: [0, 0], pillar: [2.3, -4.1], lamp: [0.8, -6.6], cushion: [1.25, -6.9],
    road: [-8.6, -7.0], pool: [3.7, -5.6], slope: [-1.0, -8.6],
    glasses: [-1.6, -10.8], trail: [[-1.6, -10.8], [-2.0, -12.6], [-2.4, -14.6], [-2.8, -16.6], [-3.0, -18.0]],
    drain: [-3.0, -18.4], mud: [-3.4, -20.6], bounds: [-11.6, -22.8, 17.5, 2.7],
  },
  m17: {
    door: [1.3, 4.9], seat: [3.5, 1.85], basin: [3.5, 2.6], radio: [3.02, 2.0], nancy: [4.35, 2.35], mike: [2.35, 1.35],
    panel: [5.6, 5.3], lintel: [1.3, 2.62, 5.34], balls: [[5.7, 1.0], [6.2, 3.1]], cone: [1.0, 3.5],
    vision: [40, 0], bounds: [0.3, 0.3, 6.7, 5.2],
  },
  m18: {
    car: [0, 0], hop0: [1.25, 0.6], tapeZ: -6, desk: [6.0, -7.4], deskStand: [6.0, -6.55], board: [9.6, -7.0],
    reporters: [[-4.2, -3.2], [-5.4, -4.0]], rim: -13, stretch0: [7.2, -17.5], stretch1: [6.0, -8.35],
    mikeWin: [-0.95, 1.2], bounds: [-10, -12.2, 15.5, 4.5],
  },
  m19: {
    back: [0, 0.6], mort: [1.1, 2.9], book: [0.55, 3.1], table: [3.6, 6.0], lamp: [4.35, 5.25],
    tag: [2.55, 0.93, 6.05], wrist: [4.3, 0.97, 6.32], stamp: [3.95, 0.95, 6.22], hopTable: [3.6, 5.05],
    byers: { joyce: [30.6, 2.6], mike: [31.8, 1.7], hopper: [29.7, 1.35], lamp: [31.3, 0.78, 3.4], cab: [33.2, 4.5] },
    bounds: [-0.85, 0.2, 6.85, 8.8],
  },
  m20: {
    car: [-1.0, 8.0], hop0: [0.3, 6.6], sign: [3.55, -1.7], bankEdge: 4.4, platX: [4.5, 6.1], platY: -2.2, waterY: -3.2,
    rampZ: [-2, -8], bridgeZ: -14, safe: [5.3, -25.2], tunnelZ: -27, glass: [4.62, -33], fireDoor: [5.7, -39.3],
    van0: [-6, -34], van1: [1.2, -15.5], guards1: [[3.1, -17.2], [2.4, -19.8]], guards2: [[10.9, -20.2], [10.7, -23.6]],
    pillars: [[5.25, -11.2], [5.25, -18.4], [5.25, -22.2]], gate: -8.6, bounds: [-9.5, -40.2, 12.5, 11.5],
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
const HAND = '"Segoe Print","Bradley Hand","Comic Sans MS",cursive';
const TYPE = '"Courier New",Courier,monospace';
const CN = '"Microsoft YaHei","PingFang SC",sans-serif';
function paperTex(lines, { w = 512, h = 384, bg = '#f2eddf', ink = '#1e2a52', title = null, red = [] } = {}) {
  return ctex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(80,120,190,.25)'; g.lineWidth = 1; for (let y = 64; y < h; y += 30) { g.beginPath(); g.moveTo(10, y); g.lineTo(w - 10, y); g.stroke(); }
    let y = 40;
    if (title) { g.fillStyle = '#222'; g.font = `bold 26px ${TYPE}`; g.fillText(title, 16, y); y += 36; }
    lines.forEach((ln, i) => { g.fillStyle = red.includes(i) ? '#b0231a' : ink; g.font = `${ln.length > 30 ? 18 : 22}px ${CN}`; g.fillText(ln, 18, y + i * 30); });
    speckle(g, w, h, 500, 0.06, '80,70,50'); grime(g, w, h, 0.05);
  });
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
function mats() {
  const wt = wallTextures(), ft = floorTextures(), ct = concreteTextures();
  return {
    wall: MSM({ map: wt.map, normalMap: wt.normalMap, roughness: 0.85 }),
    wainscot: MSM({ map: wainscotTexture(), roughness: 0.7 }),
    floor: MSM({ map: rep(ft.map, 8, 1), roughnessMap: rep(ft.roughnessMap, 8, 1), roughness: 0.55 }),
    conc: MSM({ map: ct.map, normalMap: ct.normalMap, roughness: 0.92 }),
    ctex: ct,
    metal: MSM({ color: 0x8c918e, roughness: 0.38, metalness: 0.75 }),
    steel: MSM({ color: 0xb8bcbc, roughness: 0.22, metalness: 0.9 }),
    dark: MSM({ color: 0x1c1d1e, roughness: 0.6 }),
    wood: MSM({ color: 0x6a4a2c, roughness: 0.7 }),
    paper: MSM({ color: 0xefe9d8, roughness: 0.95 }),
    red: MSM({ color: 0x9a1c16, roughness: 0.5 }),
    yellow: MSM({ color: 0xe2b322, roughness: 0.55 }),
    glass: MSM({ color: 0x9fb4bc, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false }),
    tube: MSM({ color: 0xffffff, emissive: 0xeef4ea, emissiveIntensity: 1, roughness: 0.4 }),
    grass: MSM({ color: 0x3a4628, roughness: 0.95 }),
    brick: MSM({ map: brickTex(), roughness: 0.9 }),
  };
}
function brickTex() {
  return ctex(256, 256, (g, w, h) => {
    g.fillStyle = '#5a4a40'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 16; r++) for (let c = -1; c < 5; c++) { const x = c * 64 + (r % 2) * 32, y = r * 16; const v = 110 + rnd() * 40; g.fillStyle = `rgb(${v + 30},${v * 0.55},${v * 0.42})`; g.fillRect(x + 2, y + 2, 60, 12); }
    grime(g, w, h, 0.15);
  });
}
function base(renderer, o) {
  seed = o.seed || 1520;
  const S = new Stage(renderer), scene = S.scene;
  scene.background = new THREE.Color(o.bg ?? 0x05070a); scene.fog = new THREE.FogExp2(o.fog ?? 0x0b0e10, o.fogD ?? 0.03);
  S.outdoorFix = []; S.fixtures = [];
  S.lights = makeLightRig(scene, { shadowSize: 1024, torch: !!o.torch });
  const M = mats(); S.M = M;
  S.mats.wall = M.wall; S.mats.wainscot = M.wainscot; S.mats.metalLight = M.metal; S.mats.tube = M.tube;
  S.indoor = o.indoor || (() => true); S.zoneOf = () => 'a'; S.ceilingAt = o.ceil || (() => 3);
  S.bounds = o.bounds; S.bakeRegion = null; S.groundY = o.groundY || (() => 0);
  S.ambIn = o.ambIn || { hemi: 0.22, sky: 0xc9d2cc, gnd: 0x55594f, moon: 0, fog: [0x0b0e10, 0.012] };
  S.ambOut = o.ambOut || { hemi: 0.06, sky: 0x4e5c6c, gnd: 0x16181a, moon: 0.08, fog: [0x0b1016, 0.035] };
  S.propsReady = Promise.resolve();
  S.anim = [];
  S.update = (dt, cam) => { for (const f of S.anim) f(dt, cam); };
  return S;
}
// 四面墙 + 地 + 顶的房间（墙洞：holes = [{side:'n'|'s'|'e'|'w', a, b, dh}]）
function room(S, x0, z0, x1, z1, h, o = {}) {
  const M = S.M, holes = o.holes || [];
  const side = (k, ax, az, bx, bz) => { const hl = holes.filter(q => q.side === k); if (!hl.length) S.wall(ax, az, bx, bz, h, { mat: o.wallMat, noWainscot: !!o.noWainscot }); else { const q = hl[0]; S.wallWithHole(ax, az, bx, bz, q.a, q.b, q.dh || 2.15, h, { mat: o.wallMat, noWainscot: !!o.noWainscot }); } };
  side('s', x0, z0, x1, z0); side('n', x0, z1, x1, z1); side('w', x0, z0, x0, z1); side('e', x1, z0, x1, z1);
  const fm = o.floorMat || M.floor; const f = plane(S, x1 - x0, z1 - z0, fm, (x0 + x1) / 2, 0.001 + (o.y0 || 0), (z0 + z1) / 2);
  if (!o.noCeil) { const c = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), o.ceilMat || MSM({ color: 0xcfcbc0, roughness: 0.9 })); c.rotation.x = Math.PI / 2; c.position.set((x0 + x1) / 2, h, (z0 + z1) / 2); S.scene.add(c); }
  return f;
}

// =====================================================================
//  m15 · 霍金斯中学西侧走廊  17:20
// =====================================================================
function buildM15(renderer) {
  const P = SP.m15;
  const S = base(renderer, { seed: 1515, bounds: P.bounds, fogD: 0.02,
    indoor: (x, z) => x > -0.2 && x < 30.2 && z > -5.4 && z < 1.75, ceil: () => 3 });
  const M = S.M, sc = S.scene;
  // 走廊 x 0..30, z -1.6..1.6；北墙玻璃门（通室外小路），南墙办公室门；东头南门，西头楼梯和公话亭
  S.wallWithHole(0, 1.6, 30, 1.6, 16.6, 17.6, 2.15, 3);
  S.wallWithHole(0, -1.6, 30, -1.6, 7.5, 8.5, 2.15, 3);
  S.wall(0, -1.6, 0, 1.6, 3); S.wall(30, -1.6, 30, 1.6, 3);
  plane(S, 30, 3.2, M.floor, 15, 0.001, 0);
  { const c = new THREE.Mesh(new THREE.PlaneGeometry(30, 3.2), MSM({ color: 0xd4d0c4, roughness: 0.9 })); c.rotation.x = Math.PI / 2; c.position.set(15, 3, 0); sc.add(c); }
  for (let x = 2.5; x < 30; x += 5) S.troffer(x, 0, 2.98, 0, { flicker: x > 26 });
  // 办公室 x 5.5..11, z -5.2..-1.6
  S.wall(5.5, -5.2, 11, -5.2, 3); S.wall(5.5, -5.2, 5.5, -1.6, 3); S.wall(11, -5.2, 11, -1.6, 3);
  plane(S, 5.5, 3.6, M.floor, 8.25, 0.001, -3.4);
  { const c = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 3.6), MSM({ color: 0xd4d0c4, roughness: 0.9 })); c.rotation.x = Math.PI / 2; c.position.set(8.25, 3, -3.4); sc.add(c); }
  S.troffer(8.25, -3.4, 2.98, 0);
  S.box(1.6, 0.76, 0.8, M.wood, 7.0, 0.38, -4.5, { solid: true });
  S.box(0.5, 1.9, 0.6, M.metal, 10.5, 0.95, -4.7, { solid: true });   // 档案柜
  decal(S, 0.9, 0.3, signTexture([{ text: 'OFFICE' }], { w: 256, h: 84 }), 8.0, 2.4, -1.48, 0);
  // 义卖横幅（还没拆）+ 两张折叠桌、纸箱
  const banner = ctex(1024, 128, (g, w, h) => { g.fillStyle = '#1f4e8c'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f0e0'; g.font = `bold 64px ${'Impact, Arial Black, sans-serif'}`; g.textAlign = 'center'; g.fillText('TIGERS SWIM TEAM  BAKE SALE', w / 2, 86); g.fillStyle = '#e8b822'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); grime(g, w, h, 0.06); });
  decal(S, 9, 1.1, banner, 8.5, 2.35, 1.48, Math.PI);
  for (const x of [10.2, 12.4]) { S.box(1.8, 0.05, 0.7, M.wood, x, 0.74, 1.05, { solid: true }); for (const dx of [-0.8, 0.8]) S.box(0.04, 0.72, 0.6, M.metal, x + dx, 0.36, 1.05); }
  S.box(0.5, 0.35, 0.4, MSM({ color: 0xa88a5c, roughness: 0.9 }), 10.0, 0.95, 1.1);
  S.box(0.6, 0.12, 0.45, MSM({ color: 0x6a8ac0, roughness: 0.9 }), 12.6, 0.83, 1.0);    // 借来的靠垫
  // 玻璃门：门框 + 玻璃；门外小路的黄色泳池标识（透过玻璃看得见）
  const gf = 17.1; S.box(1.0, 0.06, 0.08, M.metal, gf, 2.15, 1.6); for (const dx of [-0.5, 0.5]) S.box(0.06, 2.15, 0.08, M.metal, gf + dx, 1.075, 1.6);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 2.1), M.glass); glass.position.set(gf, 1.07, 1.6); glass.userData.noBlock = true; sc.add(glass);
  S.solids.push([16.55, 1.5, 17.65, 1.75]);
  plane(S, 8, 6, MSM({ color: 0x2c2f2a, roughness: 0.95 }), gf, -0.02, 5.0);
  plane(S, 1.4, 6, MSM({ map: asphaltTexture(), roughness: 0.9 }), gf, 0.0, 5.0);
  const ysign = ctex(256, 256, (g, w, h) => { g.fillStyle = '#f2c21c'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = `bold 60px Arial`; g.textAlign = 'center'; g.fillText('POOL', w / 2, 110); g.font = `bold 90px Arial`; g.fillText('→', w / 2, 210); });
  const ys = decal(S, 0.7, 0.7, ysign, gf + 0.6, 1.3, 5.2, Math.PI, { glow: 0.25 }); S.poolSign = ys;
  S.box(0.06, 1.2, 0.06, M.metal, gf + 0.6, 0.6, 5.22);
  fixture(S, V3(gf + 1.6, 2.6, 6.0), { color: 0xffd9a0, I: 1.4 });
  // 校钟（南墙，x=20）
  const clock = new THREE.Mesh(new THREE.CircleGeometry(0.26, 32), MSM({ map: clockTexture(5, 20), roughness: 0.4 })); clock.position.set(P.clock[0], 2.45, -1.49); sc.add(clock);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.025, 8, 32), M.dark); rim.position.copy(clock.position); sc.add(rim);
  S.ticketSpot = V3(P.clock[0], 1.98, -1.485);
  // 南门（东头）：双扇门 + SOUTH EXIT；门边壁灯（管理员吹哨后亮）
  for (const dz of [-0.48, 0.48]) S.box(0.06, 2.1, 0.9, MSM({ color: 0x3f5a6a, roughness: 0.5, metalness: 0.4 }), 29.95, 1.05, dz);
  decal(S, 1.2, 0.3, signTexture([{ text: 'SOUTH EXIT' }], { w: 256, h: 64, bg: '#1c1c1c', fg: '#e23a2a', border: null, glow: true }), 29.88, 2.45, 0, -Math.PI / 2, { glow: 0.9 });
  S.sideLamp = fixture(S, V3(29.85, 2.35, 1.1), { color: 0xffe0b0, I: 0, lensE: 0 });
  // 西头：上楼的楼梯（一段台阶 + 扶手）和楼梯口的公话亭；电话旁贴着寻人单
  for (let i = 0; i < 6; i++) S.box(0.9, 0.18, 0.3, M.conc, 0.55, 0.09 + i * 0.18, -1.2 + i * 0.3, { cast: false });
  S.solids.push([0.05, -1.5, 1.05, 0.2]);
  S.scene.add(tube(V3(1.05, 1.0, -1.4), V3(1.05, 2.0, 0.3), 0.02, M.metal));
  const booth = new THREE.Group(); booth.position.set(P.phone[0], 0, 1.45); sc.add(booth);
  S.box(0.6, 1.9, 0.08, MSM({ color: 0x8a9aa2, roughness: 0.4, metalness: 0.6 }), 0, 1.3, 0.04, { parent: booth });
  S.box(0.24, 0.42, 0.14, M.dark, 0, 1.4, -0.06, { parent: booth });
  S.box(0.06, 0.2, 0.06, M.dark, 0.13, 1.42, -0.15, { parent: booth });
  decal(S, 0.5, 0.12, signTexture([{ text: 'TELEPHONE' }], { w: 256, h: 64, bg: '#1d3f7a', fg: '#fff', border: null }), 0, 2.1, -0.01, Math.PI, { parent: booth });
  S.solids.push([P.phone[0] - 0.35, 1.25, P.phone[0] + 0.35, 1.6]);
  const flyer = ctex(256, 340, (g, w, h) => {
    g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = `bold 44px Arial`; g.textAlign = 'center'; g.fillText('MISSING', w / 2, 50);
    g.fillStyle = '#7a7268'; g.fillRect(58, 66, 140, 150); g.fillStyle = '#c8a886'; g.beginPath(); g.ellipse(128, 140, 44, 54, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#5a3a22'; g.fillRect(84, 86, 88, 36); g.fillStyle = '#222'; g.fillRect(108, 134, 8, 6); g.fillRect(140, 134, 8, 6);
    g.font = `bold 30px Arial`; g.fillText('WILL BYERS', w / 2, 252); g.font = `18px Arial`; g.fillText('Age 12 · Last seen Nov 6', w / 2, 280);
    g.font = `bold 18px Arial`; g.fillText('Call Jonathan  555-0142', w / 2, 316); grime(g, w, h, 0.08);
  });
  decal(S, 0.3, 0.4, flyer, P.phone[0] + 0.55, 1.45, 1.49, Math.PI);
  // 办公室门口的夹板（球队归还记录）
  const clipT = paperTex(['芭芭拉·霍兰德　靠垫 ×6', '归还：南门，22:12', '出校：', '  ', '——泳队器材归还记录 11/7'], { title: 'RETURN LOG', red: [1] });
  const clipG = new THREE.Group(); clipG.position.set(P.clip[0], 1.38, -1.47); sc.add(clipG);
  S.box(0.26, 0.36, 0.015, MSM({ color: 0x8a6a40, roughness: 0.8 }), 0, 0, 0, { parent: clipG });
  decal(S, 0.22, 0.29, clipT, 0, -0.01, 0.01, 0, { parent: clipG });
  S.box(0.1, 0.03, 0.03, M.steel, 0, 0.17, 0.015, { parent: clipG });
  S.clip = clipG;
  // 储物柜一排（南墙）
  for (let x = 12; x < 19; x += 0.42) S.box(0.4, 1.85, 0.32, MSM({ color: 0x4f6b5a, roughness: 0.5, metalness: 0.4 }), x, 0.93, -1.44, { cast: false });
  S.solids.push([11.8, -1.6, 19, -1.25]);
  // 南希手里的两张入场纸票（关卡里挂到她手上）
  S.ticketTex = ctex(128, 64, (g, w, h) => { g.fillStyle = '#e9d88a'; g.fillRect(0, 0, w, h); g.fillStyle = '#5a3a10'; g.font = `bold 18px Arial`; g.fillText('ADMIT ONE', 10, 26); g.font = '13px Arial'; g.fillText('BAKE SALE 11/7', 10, 48); });
  S.ambIn = { hemi: 0.2, sky: 0xd5d8ce, gnd: 0x5d6056, moon: 0, fog: [0x0b0e10, 0.01] };
  return S;
}

// =====================================================================
//  m16 · 泳池南门及草坡  18:05（夜）
// =====================================================================
function slopeY(x, z) {
  // 草坡：南门外 z<-6 往南往下斜，越靠西（公路那边）越平；排水沟口那一段最低，前面的洼地是一层湿泥
  if (x > 3.2 || z > -6) return 0;
  const k = sm(3.2, 1.8, x) * Math.min(1, Math.max(0, (-6 - z) / 12));
  let y = -k * 0.95;
  const dm = Math.hypot(x - SP.m16.mud[0], z - SP.m16.mud[1]); y -= (1 - sm(0.8, 2.0, dm)) * 0.12;
  return y * sm(-11.6, -7.6, x);
}
function buildM16(renderer) {
  const P = SP.m16;
  const S = base(renderer, { seed: 1616, bounds: P.bounds, torch: true, fog: 0x0a0f14, fogD: 0.04,
    indoor: (x, z) => z > 0.05 && Math.abs(x) < 2.1, ceil: () => 2.8, groundY: slopeY,
    ambOut: { hemi: 0.05, sky: 0x4e5c6c, gnd: 0x16181a, moon: 0.1, fog: [0x0b1016, 0.04] } });
  const M = S.M, sc = S.scene;
  // 门厅（南门里面）+ 体育馆 / 泳池楼的南墙
  S.wallWithHole(-12, 0, 12, 0, 11.4, 12.6, 2.3, 4.2, { mat: M.brick, noWainscot: true });
  S.wall(-2.1, 0, -2.1, 3, 2.8); S.wall(2.1, 0, 2.1, 3, 2.8); S.wall(-2.1, 3, 2.1, 3, 2.8);
  plane(S, 4.2, 3, M.floor, 0, 0.002, 1.5);
  { const c = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3), MSM({ color: 0xcfcbc0, roughness: 0.9 })); c.rotation.x = Math.PI / 2; c.position.set(0, 2.8, 1.5); sc.add(c); }
  S.troffer(0, 1.5, 2.78, 0);
  decal(S, 1.4, 0.32, signTexture([{ text: 'SOUTH DOOR' }], { w: 256, h: 64 }), 0, 2.55, -0.12, Math.PI);
  for (const dx of [-0.6, 0.6]) S.box(0.08, 2.3, 0.12, M.metal, dx, 1.15, -0.02);
  // 地面：近楼一圈水泥，往南是草坡，西边一条公路
  const gG = new THREE.PlaneGeometry(29, 25, 58, 50); gG.rotateX(-Math.PI / 2);
  const gp = gG.attributes.position; for (let i = 0; i < gp.count; i++) { const x = gp.getX(i) + 3, z = gp.getZ(i) - 10.5; gp.setY(i, slopeY(x, z) - 0.01); }
  gG.computeVertexNormals();
  const grassT = ctex(256, 256, (g, w, h) => { g.fillStyle = '#2f3a22'; g.fillRect(0, 0, w, h); for (let i = 0; i < 5000; i++) { const k = rnd(); g.fillStyle = k < 0.5 ? `rgba(70,86,40,${0.5 * rnd()})` : `rgba(28,32,18,${0.6 * rnd()})`; g.fillRect(rnd() * w, rnd() * h, 1, 3 + rnd() * 4); } });
  const ground = new THREE.Mesh(gG, MSM({ map: rep(grassT, 10, 9), roughness: 0.95 })); ground.position.set(3, 0, -10.5); ground.receiveShadow = true; sc.add(ground);
  plane(S, 14, 3.4, M.conc, 6, 0.005, -1.7);
  plane(S, 3.6, 25, MSM({ map: rep(asphaltTexture(), 1, 6), roughness: 0.9 }), -9.8, 0.006, -10.5);
  // 泳池（铁丝网围着；池水暗，池边一圈白瓷砖）
  const fenceM = MSM({ map: rep(fenceTexture(), 10, 2), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6 });
  const fz0 = -3.2, fz1 = -17.2, fx0 = 3.2, fx1 = 17.2;
  for (const [a, b, c, d] of [[fx0, fz0, fx1, fz0], [fx0, fz1, fx1, fz1], [fx0, fz0, fx0, fz1], [fx1, fz0, fx1, fz1]]) {
    const len = Math.hypot(c - a, d - b); const f = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.0), fenceM); f.position.set((a + c) / 2, 1.0, (b + d) / 2); f.rotation.y = -Math.atan2(d - b, c - a); f.userData.noBlock = true; sc.add(f);
    S.solids.push([Math.min(a, c) - 0.06, Math.min(b, d) - 0.06, Math.max(a, c) + 0.06, Math.max(b, d) + 0.06]);
  }
  plane(S, 13, 13, MSM({ color: 0xdedcd2, roughness: 0.5 }), 10.2, 0.02, -10.2);
  const water = plane(S, 10, 10, MSM({ color: 0x0b1a22, roughness: 0.04, metalness: 0.6, envMapIntensity: 1.6 }), 10.2, 0.03, -10.2);
  S.water = water;
  // 倒影里的红镜框（关卡里让它抖一下）
  const glint = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.1, 16), MSM({ color: 0x400000, emissive: 0xff2a1a, emissiveIntensity: 0, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
  glint.rotation.x = -Math.PI / 2; glint.position.set(7.2, 0.035, -8.4); sc.add(glint); S.poolGlint = glint;
  // 砖柱「出口」
  S.box(0.55, 2.3, 0.55, M.brick, P.pillar[0], 1.15, P.pillar[1], { solid: true });
  decal(S, 0.5, 0.22, signTexture([{ text: 'EXIT 出口' }], { w: 256, h: 96, bg: '#f2efe4', fg: '#1a2a4a' }), P.pillar[0], 1.7, P.pillar[1] - 0.285, Math.PI);
  // 灯柱 + 地上掉的靠垫
  S.scene.add(tube(V3(P.lamp[0], 0, P.lamp[1]), V3(P.lamp[0], 3.6, P.lamp[1]), 0.06, M.metal));
  S.solids.push([P.lamp[0] - 0.1, P.lamp[1] - 0.1, P.lamp[0] + 0.1, P.lamp[1] + 0.1]);
  S.box(0.5, 0.08, 0.28, M.metal, P.lamp[0] + 0.2, 3.62, P.lamp[1]);
  fixture(S, V3(P.lamp[0] + 0.38, 3.5, P.lamp[1]), { color: 0xffcc88, I: 7, out: true, angle: 1.0 });
  const cush = S.box(0.55, 0.12, 0.45, MSM({ color: 0x6a8ac0, roughness: 0.95 }), P.cushion[0], 0.07, P.cushion[1]); cush.rotation.y = 0.5; S.cushion = cush;
  fixture(S, V3(-7.6, 4.2, -2), { color: 0xffd6a0, I: 6, out: true });            // 公路边路灯
  S.scene.add(tube(V3(-7.6, 0, -2), V3(-7.6, 4.2, -2), 0.06, M.metal));
  fixture(S, V3(6, 3.4, 0.3), { color: 0xd8e4f0, I: 3, out: true });             // 墙上的壁灯
  // 红框眼镜（半陷在泥里，一只镜脚外翻）
  const gl = new THREE.Group(); gl.position.set(P.glasses[0], slopeY(...P.glasses) + 0.012, P.glasses[1]); gl.rotation.set(-0.12, 0.6, 0.18); sc.add(gl);
  const redM = MSM({ color: 0xb01a14, roughness: 0.35, emissive: 0x200000 });
  for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0045, 6, 18), redM); r.position.set(s * 0.03, 0.02, 0); r.rotation.x = Math.PI / 2; gl.add(r);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.022, 16), MSM({ color: 0xaac0c8, roughness: 0.05, transparent: true, opacity: 0.4 })); lens.position.copy(r.position); lens.rotation.x = -Math.PI / 2; gl.add(lens); }
  gl.add(tube(V3(-0.055, 0.02, 0), V3(-0.06, 0.03, -0.12), 0.003, redM)); gl.add(tube(V3(0.055, 0.02, 0), V3(0.13, 0.025, -0.06), 0.003, redM));
  S.glasses = gl;
  // 拖痕：压向同一方向的草（中间深、边上浅）
  const trailM = MSM({ color: 0x1e2414, roughness: 0.98, transparent: true, opacity: 0.85 });
  for (let i = 0; i < P.trail.length - 1; i++) {
    const [ax, az] = P.trail[i], [bx, bz] = P.trail[i + 1], len = Math.hypot(bx - ax, bz - az), cx = (ax + bx) / 2, cz = (az + bz) / 2;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.55, len + 0.1), trailM); m.rotation.set(-Math.PI / 2, 0, -Math.atan2(bx - ax, -(bz - az)) + Math.PI); m.position.set(cx, slopeY(cx, cz) + 0.015, cz); m.userData.noBlock = true; sc.add(m);
    for (let k = 0; k < 14; k++) { const t = rnd(), s = (rnd() - 0.5) * 0.5; const x = ax + (bx - ax) * t + s, z = az + (bz - az) * t; const bl = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.16), MSM({ color: 0x55603a, roughness: 0.9, side: THREE.DoubleSide })); bl.position.set(x, slopeY(x, z) + 0.03, z); bl.rotation.set(-1.25, Math.atan2(bx - ax, bz - az), 0); sc.add(bl); }
  }
  // 排水沟口（水泥口、格栅、反光的水）
  const D = P.drain;
  S.box(1.6, 0.5, 0.35, M.conc, D[0], slopeY(...D) + 0.1, D[1] - 0.2, { solid: true });
  S.box(1.2, 0.05, 0.9, MSM({ color: 0x2a2c2a, roughness: 0.4, metalness: 0.8 }), D[0], slopeY(...D) + 0.02, D[1] + 0.35);
  const dw = plane(S, 1.0, 0.6, MSM({ color: 0x0e1618, roughness: 0.03, metalness: 0.7 }), D[0], slopeY(...D) + 0.005, D[1] + 0.35); dw.userData.noBlock = true;
  // 湿泥洼地（平滑、反光，没有脚印）
  const mud = new THREE.Mesh(new THREE.CircleGeometry(1.7, 28), MSM({ color: 0x2c2216, roughness: 0.25, metalness: 0.1 })); mud.rotation.x = -Math.PI / 2; mud.position.set(P.mud[0], slopeY(...P.mud) + 0.012, P.mud[1]); sc.add(mud); S.mud = mud;
  // 标记小旗（关卡里插）
  S.flagM = MSM({ color: 0xd8d018, emissive: 0x5a5000, roughness: 0.6 });
  S.envIn = null;
  return S;
}

// =====================================================================
//  m17 · 体育馆器材间  19:30 + 残响里的空泳池
// =====================================================================
function buildM17(renderer) {
  const P = SP.m17;
  const S = base(renderer, { seed: 1717, bounds: P.bounds, fogD: 0.02,
    indoor: (x, z) => (x > -0.1 && x < 7.1 && z > -0.1 && z < 5.6) || (x > 33 && x < 47 && z > -7 && z < 7), ceil: () => 3.2 });
  const M = S.M, sc = S.scene;
  room(S, 0, 0, 7, 5.5, 3.2, { holes: [{ side: 'n', a: 0.8, b: 1.8 }], floorMat: MSM({ color: 0x8a7a5e, roughness: 0.7 }) });
  // 西墙上的挂钟（十一第二次重放时指针还在往前走）
  { const ck = new THREE.Mesh(new THREE.CircleGeometry(0.2, 28), MSM({ map: clockTexture(7, 30), roughness: 0.4 })); ck.position.set(0.11, 2.05, 2.6); ck.rotation.y = Math.PI / 2; sc.add(ck); S.clock = ck;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.02, 8, 28), M.dark); rim.position.copy(ck.position); rim.rotation.y = Math.PI / 2; sc.add(rim);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.17, 0.004), MSM({ color: 0xb01a14, roughness: 0.5 })); hand.geometry.translate(0, 0.075, 0); hand.position.set(0.125, 2.05, 2.6); hand.rotation.y = Math.PI / 2; sc.add(hand); S.clockHand = hand; }
  S.lintel = fixture(S, V3(...P.lintel), { color: 0xe6efe0, I: 2.4, flicker: false, geo: new THREE.BoxGeometry(0.5, 0.06, 0.12) });
  S.ceilLamp = fixture(S, V3(3.5, 3.05, 2.6), { color: 0xd8e2d4, I: 3.2, geo: new THREE.BoxGeometry(0.9, 0.05, 0.2) });
  // 门外的体育馆：一片暗
  plane(S, 6, 5, MSM({ color: 0x6a5a3e, roughness: 0.6 }), 1.3, 0.0, 8.0);
  // 旧检修柜 + 回路牌 + 导管
  S.box(0.9, 1.4, 0.3, MSM({ color: 0x5a6660, roughness: 0.5, metalness: 0.5 }), P.panel[0], 1.0, 5.33, { solid: true });
  const plate = signTexture([{ text: '体育馆旧检修回路 ↔ B3', font: `bold 38px ${CN}` }, { text: 'CKT 7-B3 / 0419', font: `bold 30px ${TYPE}` }], { w: 512, h: 160, bg: '#d8d2b8', fg: '#2a2a22' });
  S.plate = decal(S, 0.62, 0.2, plate, P.panel[0], 1.92, 5.33, Math.PI);
  S.box(0.66, 0.24, 0.02, M.metal, P.panel[0], 1.92, 5.355);
  sc.add(tube(V3(2.0, 2.65, 5.42), V3(7.0, 2.65, 5.42), 0.035, M.metal), tube(V3(P.panel[0] + 0.2, 1.7, 5.4), V3(P.panel[0] + 0.2, 2.65, 5.4), 0.035, M.metal));
  S.conduit = sc.children[sc.children.length - 1];
  // 静水金属盆、坐的木箱、收音机
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.33, 0.17, 28, 1, true), MSM({ color: 0x9aa09c, roughness: 0.3, metalness: 0.85, side: THREE.DoubleSide }));
  basin.position.set(P.basin[0], 0.085, P.basin[1]); sc.add(basin);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.33, 28), MSM({ color: 0x7a807c, roughness: 0.3, metalness: 0.85 })); bottom.rotation.x = -Math.PI / 2; bottom.position.set(P.basin[0], 0.005, P.basin[1]); sc.add(bottom);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.385, 28), MSM({ color: 0x15262c, roughness: 0.02, metalness: 0.4, transparent: true, opacity: 0.8 })); water.rotation.x = -Math.PI / 2; water.position.set(P.basin[0], 0.15, P.basin[1]); sc.add(water); S.basinWater = water;
  S.solids.push([P.basin[0] - 0.4, P.basin[1] - 0.4, P.basin[0] + 0.4, P.basin[1] + 0.4]);
  S.box(0.5, 0.44, 0.4, M.wood, P.seat[0], 0.22, P.seat[1] - 0.12);
  const radio = new THREE.Group(); radio.position.set(P.radio[0], 0, P.radio[1]); sc.add(radio); S.radio = radio;
  S.box(0.3, 0.17, 0.1, MSM({ color: 0x3a2e24, roughness: 0.6 }), 0, 0.085, 0, { parent: radio });
  S.box(0.2, 0.1, 0.01, MSM({ color: 0x111111, roughness: 0.4 }), -0.03, 0.09, 0.052, { parent: radio });
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 14), M.steel); knob.rotation.x = Math.PI / 2; knob.position.set(0.105, 0.1, 0.06); radio.add(knob); S.knob = knob;
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.016, 0.004), M.red); mark.position.set(0, 0.012, 0.011); knob.add(mark);
  // 架子、篮球、锥桶、叠起的垫子
  for (const y of [0.4, 1.1, 1.8]) S.box(0.5, 0.04, 2.6, M.wood, 6.7, y, 2.6, { cast: false });
  for (const z of [1.35, 3.85]) S.box(0.04, 1.9, 0.04, M.wood, 6.95, 0.95, z);
  S.solids.push([6.4, 1.2, 7, 4.0]);
  const ballM = MSM({ color: 0xc0581c, roughness: 0.7 });
  for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), ballM); b.position.set(6.7, 1.24, 1.7 + i * 0.45); sc.add(b); }
  S.balls = P.balls.map(([x, z]) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), ballM); b.position.set(x, 0.12, z); b.castShadow = true; sc.add(b); return b; });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.42, 14), MSM({ color: 0xe0541a, roughness: 0.6 })); cone.position.set(P.cone[0], 0.21, P.cone[1]); cone.castShadow = true; sc.add(cone); S.cone = cone;
  S.box(1.0, 0.6, 1.8, MSM({ color: 0x2a4a7a, roughness: 0.85 }), 0.75, 0.3, 1.2, { solid: true });
  // ---- 残响：空泳池的倒影（在 x=40 那边，十一的视点切过去）
  const V = P.vision, tile = ctex(256, 256, (g, w, h) => { g.fillStyle = '#c8d0cc'; g.fillRect(0, 0, w, h); g.strokeStyle = '#7a8682'; g.lineWidth = 3; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); } grime(g, w, h, 0.25); });
  const tileM = MSM({ map: rep(tile, 4, 2), roughness: 0.4, color: 0x7a8a88 });
  const pv = new THREE.Group(); pv.position.set(V[0], 0, V[1]); sc.add(pv); S.vision = pv;
  for (const [x, z, ry, w] of [[0, -5, 0, 10], [0, 5, Math.PI, 10], [-5, 0, Math.PI / 2, 10], [5, 0, -Math.PI / 2, 10]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.2), tileM); m.position.set(x, -0.6, z); m.rotation.y = ry; pv.add(m); }
  const vw = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), MSM({ color: 0x050a0c, roughness: 0.02, metalness: 0.8 })); vw.rotation.x = -Math.PI / 2; vw.position.y = -1.4; pv.add(vw); S.visionWater = vw;
  const hand = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.6), MSM({ color: 0x000000, transparent: true, opacity: 0.0, depthWrite: false })); hand.position.set(0, 0.6, -4.95); pv.add(hand); S.visionHand = hand;
  const vglint = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.08, 16), MSM({ color: 0x300000, emissive: 0xff2010, emissiveIntensity: 0, transparent: true, side: THREE.DoubleSide })); vglint.position.set(-1.3, 0.2, -4.9); pv.add(vglint); S.visionGlint = vglint;
  S.visionLamp = fixture(S, V3(V[0], 1.4, V[1] - 2), { color: 0x9ab4c8, I: 0, lensE: 0 });
  pv.visible = false;
  S.ambIn = { hemi: 0.16, sky: 0xc4ccc4, gnd: 0x4e4a40, moon: 0, fog: [0x0b0e10, 0.02] };
  return S;
}

// =====================================================================
//  m18 · 采石场封锁线  20:00
// =====================================================================
function quarryY(x, z) { const P = SP.m18; return z < P.rim ? -Math.min(6, (P.rim - z) * 0.55) : (Math.sin(x * 0.4) * Math.cos(z * 0.3)) * 0.04; }
function buildM18(renderer) {
  const P = SP.m18;
  const S = base(renderer, { seed: 1818, bounds: P.bounds, torch: true, fog: 0x0b1015, fogD: 0.045, groundY: quarryY,
    indoor: () => false, ambOut: { hemi: 0.06, sky: 0x4a5868, gnd: 0x15171a, moon: 0.1, fog: [0x0c1218, 0.045] } });
  const M = S.M, sc = S.scene;
  const gG = new THREE.PlaneGeometry(30, 30, 40, 40); gG.rotateX(-Math.PI / 2);
  const gp = gG.attributes.position; for (let i = 0; i < gp.count; i++) { const x = gp.getX(i) + 3, z = gp.getZ(i) - 5; gp.setY(i, quarryY(x, z) - 0.01); }
  gG.computeVertexNormals();
  const gravel = groundTexture();
  const ground = new THREE.Mesh(gG, MSM({ map: rep(gravel, 8, 8), roughness: 0.95, color: 0x8a8678 })); ground.position.set(3, 0, -5); ground.receiveShadow = true; sc.add(ground);
  // 采石场的水（坑底远处）
  const qw = plane(S, 40, 14, MSM({ color: 0x06090b, roughness: 0.05, metalness: 0.7 }), 3, -5.6, -26);
  // 霍普的警车
  const car = makePoliceCar(); car.position.set(P.car[0], 0, P.car[1]); car.rotation.y = 0; sc.add(car); S.car = car;
  S.solids.push([P.car[0] - 1.0, P.car[1] - 2.4, P.car[0] + 1.0, P.car[1] + 2.4]);
  // 警车台面：左边排水图、右边体育馆旧回路编号（特写用）
  //   车身是实心盒子（没有内饰），台面摆在挡风玻璃下沿外的引擎盖上，特写从车头上方往下拍
  const dash = new THREE.Group(); dash.position.set(P.car[0] + 0.05, 1.235, P.car[1] + 0.95); sc.add(dash); S.dash = dash;
  const mapT = ctex(256, 192, (g, w, h) => { g.fillStyle = '#e8e2cc'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2a3a6a'; g.lineWidth = 3; g.beginPath(); g.moveTo(20, 160); g.bezierCurveTo(80, 120, 120, 150, 230, 30); g.stroke(); g.fillStyle = '#b0231a'; g.font = `bold 16px ${CN}`; g.fillText('排水渠 → 实验室 B3', 30, 30); g.strokeRect(200, 20, 40, 26); });
  const numT = paperTex(['体育馆旧检修回路', 'CKT 7-B3 / 0419', '（调度抄录 19:52）'], { w: 256, h: 160 });
  decal(S, 0.36, 0.27, mapT, -0.22, 0, 0, 0, { parent: dash }).rotation.x = -Math.PI / 2 + 0.12;
  decal(S, 0.3, 0.19, numT, 0.24, 0.002, 0, 0, { parent: dash }).rotation.x = -Math.PI / 2 + 0.12;
  // 封锁带：一排桩 + 黄带（记录桌那段留口子）
  const tapeT = ctex(512, 32, (g, w, h) => { g.fillStyle = '#e8c41c'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = `bold 22px Arial`; for (let x = 0; x < w; x += 200) g.fillText('POLICE LINE DO NOT CROSS', x + 6, 24); });
  const tapeM = MSM({ map: rep(tapeT, 3, 1), roughness: 0.6, side: THREE.DoubleSide });
  const posts = [-8, -5, -2, 1, 4.7, 7.3, 10.5, 13.5];
  for (const x of posts) { sc.add(tube(V3(x, 0, P.tapeZ), V3(x, 1.0, P.tapeZ), 0.035, M.metal)); }
  for (let i = 0; i < posts.length - 1; i++) { if (posts[i] === 4.7) continue; const a = posts[i], b = posts[i + 1]; const t = new THREE.Mesh(new THREE.PlaneGeometry(b - a, 0.07), tapeM); t.position.set((a + b) / 2, 0.95, P.tapeZ); sc.add(t); S.solids.push([a, P.tapeZ - 0.05, b, P.tapeZ + 0.05]); }
  // 一字排开的车灯（三辆车，灯朝坑口）
  S.headLights = [];
  for (const [i, x] of [-1.5, 3.0, 10.8].entries()) {
    const c = i === 1 ? makeVan() : makePoliceCar(); c.position.set(x, 0, -9.8); c.rotation.y = Math.PI; sc.add(c);
    S.solids.push([x - 1.05, -12.4, x + 1.05, -7.3]);
    if (c.userData.headM) c.userData.headM.emissiveIntensity = 3;
    S.headLights.push(fixture(S, V3(x, 1.0, -12.6), { color: 0xfff0d6, I: 5, out: true, dir: V3(0, -0.4, -3), angle: 0.6, lensE: 0.1 }));
  }
  // 记录桌（雨布下）、台灯、表格
  const D = P.desk;
  S.box(1.4, 0.05, 0.7, MSM({ color: 0x7a7a72, roughness: 0.6, metalness: 0.4 }), D[0], 0.76, D[1], { solid: true });
  for (const dx of [-0.65, 0.65]) for (const dz of [-0.3, 0.3]) S.box(0.03, 0.75, 0.03, M.metal, D[0] + dx, 0.375, D[1] + dz);
  const tarp = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.2), MSM({ color: 0x24406a, roughness: 0.7, side: THREE.DoubleSide })); tarp.rotation.x = -Math.PI / 2 + 0.12; tarp.position.set(D[0], 2.3, D[1]); sc.add(tarp);
  for (const [dx, dz] of [[-1.2, -1], [1.2, -1], [-1.2, 1], [1.2, 1]]) sc.add(tube(V3(D[0] + dx, 0, D[1] + dz), V3(D[0] + dx, 2.3 + dz * 0.12, D[1] + dz), 0.025, M.metal));
  fixture(S, V3(D[0] - 0.5, 1.15, D[1] - 0.1), { color: 0xffd8a0, I: 2.4, out: true });
  S.formSheet = decal(S, 0.22, 0.28, paperTex(['发现记录：采石场 01', '19:18 救援队发现', '身份核实：', '　', '收件：本地殡仪馆'], { title: 'QUARRY 01' }), D[0] + 0.15, 0.79, D[1], 0);
  S.formSheet.rotation.set(-Math.PI / 2, 0, 0.1);
  // 担架（湿的塑料罩）
  const st = new THREE.Group(); sc.add(st); S.stretcher = st;
  S.box(0.6, 0.06, 2.0, MSM({ color: 0x8a8a84, roughness: 0.4, metalness: 0.6 }), 0, 0, 0, { parent: st });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 1.1, 4, 10), MSM({ color: 0x2a3036, roughness: 0.15, metalness: 0.1 })); body.rotation.x = Math.PI / 2; body.position.y = 0.16; st.add(body); S.cover = body;
  const tag = decal(S, 0.12, 0.08, signTexture([{ text: '采石场 01', font: `bold 40px ${CN}` }], { w: 256, h: 128 }), 0.31, 0.05, 0.6, Math.PI / 2, { parent: st, double: true });
  for (const dx of [-0.3, 0.3]) { st.add(tube(V3(dx, 0, -1.25), V3(dx, 0, 1.25), 0.018, M.metal)); }
  // 转运计划板（公开作业区）
  const B = P.board;
  const planT = paperTex(['采石场 01 → 本地殡仪馆冷藏', '23:00 由实验室所属单位接收', '移交新封条：HNL / 83-11', '报社收到通告：18:54', '救援队发现：19:18'], { w: 512, h: 320, title: 'TRANSFER PLAN', red: [2] });
  S.box(0.8, 1.0, 0.04, MSM({ color: 0x5a4a30, roughness: 0.8 }), B[0], 1.25, B[1], { solid: true });
  S.plan = decal(S, 0.7, 0.44, planT, B[0], 1.3, B[1] + 0.025, 0);
  for (const dx of [-0.35, 0.35]) sc.add(tube(V3(B[0] + dx, 0, B[1] - 0.2), V3(B[0] + dx, 1.6, B[1]), 0.02, M.wood));
  // 记者的闪光灯
  S.flash = fixture(S, V3(-4.8, 1.8, -3.4), { color: 0xf4f6ff, I: 0, out: true, lensE: 0 });
  return S;
}

// =====================================================================
//  m19 · 殡仪馆后侧冷藏室  21:25 + 拜尔斯家
// =====================================================================
function buildM19(renderer) {
  const P = SP.m19;
  const S = base(renderer, { seed: 1919, bounds: P.bounds, fogD: 0.015,
    indoor: () => true, ceil: x => x > 20 ? 2.5 : 2.8 });
  const M = S.M, sc = S.scene;
  const tileT = ctex(256, 256, (g, w, h) => { g.fillStyle = '#d6dcd8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#98a4a0'; g.lineWidth = 2; for (let i = 0; i <= 16; i++) { g.beginPath(); g.moveTo(i * 16, 0); g.lineTo(i * 16, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 16); g.lineTo(w, i * 16); g.stroke(); } grime(g, w, h, 0.12); });
  const tileM = MSM({ map: rep(tileT, 2, 1), roughness: 0.35 });
  // 后门小过道 + 冷藏室
  S.wall(-1, 0, -1, 2, 2.8, { mat: tileM, noWainscot: true }); S.wall(1, 0, 1, 2, 2.8, { mat: tileM, noWainscot: true }); S.wall(-1, 0, 1, 0, 2.8, { mat: tileM, noWainscot: true });
  plane(S, 2, 2, MSM({ color: 0x7a7e7a, roughness: 0.6 }), 0, 0.001, 1);
  room(S, -1, 2, 7, 9, 2.8, { wallMat: tileM, noWainscot: true, holes: [{ side: 's', a: 0.15, b: 1.85 }], floorMat: MSM({ color: 0x8a908c, roughness: 0.45 }), ceilMat: MSM({ color: 0xc8ccc8, roughness: 0.9 }) });
  { const c = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), MSM({ color: 0xc8ccc8, roughness: 0.9 })); c.rotation.x = Math.PI / 2; c.position.set(0, 2.8, 1); sc.add(c); }
  S.box(0.9, 2.0, 0.06, MSM({ color: 0x5a5a52, roughness: 0.5, metalness: 0.4 }), 0, 1.0, 0.05);   // 后门
  S.troffer(3, 5.5, 2.78, Math.PI / 2, { power: 0.55 }); S.troffer(0, 1, 2.78, 0, { power: 0.35 });
  // 冷藏抽屉墙
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { S.box(1.0, 0.8, 0.06, M.steel, 1.2 + i * 1.6, 0.6 + j * 1.0, 8.96); S.box(0.24, 0.04, 0.05, M.dark, 1.2 + i * 1.6, 0.75 + j * 1.0, 8.9); }
  S.solids.push([-1, 8.6, 7, 9]);
  // 担架台 + 假尸（湿衣服、手腕接缝、填塞纤维、模线、印字）
  const T = P.table;
  S.box(2.1, 0.05, 0.8, M.steel, T[0], 0.86, T[1], { solid: true });
  for (const dx of [-0.95, 0.95]) for (const dz of [-0.33, 0.33]) S.box(0.04, 0.84, 0.04, M.steel, T[0] + dx, 0.42, T[1] + dz);
  const bag = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.04, 0.78), MSM({ color: 0x141618, roughness: 0.3 })); bag.position.set(T[0], 0.9, T[1]); sc.add(bag); S.bag = bag;
  const flapL = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.02, 0.36), MSM({ color: 0x141618, roughness: 0.3 })); flapL.position.set(T[0], 0.94, T[1] + 0.2); sc.add(flapL); S.bagFlap = flapL; flapL.visible = false;
  const dummy = new THREE.Group(); dummy.position.set(T[0], 0.93, T[1] + 0.02); sc.add(dummy); S.dummy = dummy;
  const cloth = MSM({ color: 0x3a3e48, roughness: 0.35 }), skin = MSM({ color: 0xb8a898, roughness: 0.55 });
  const cap = (r, l, m, x, z, rz = Math.PI / 2) => { const c = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 10), m); c.rotation.z = rz; c.position.set(x, r * 0.6, z); dummy.add(c); return c; };
  cap(0.14, 0.42, cloth, 0.05, 0); cap(0.085, 0.08, skin, -0.55, 0);                       // 躯干、头
  cap(0.065, 0.62, cloth, 0.72, -0.1); cap(0.065, 0.62, cloth, 0.72, 0.1);                  // 腿
  cap(0.045, 0.42, cloth, 0.22, -0.24); cap(0.045, 0.42, cloth, 0.22, 0.24);              // 胳膊
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), skin); hand.position.set(0.7, 0.04, 0.3); dummy.add(hand);
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.006, 6, 16, 4.2), MSM({ color: 0xe8e0d0, roughness: 0.9 })); seam.position.set(0.66, 0.04, 0.3); seam.rotation.y = Math.PI / 2; dummy.add(seam);
  const fiber = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), MSM({ color: 0xf2eee4, roughness: 1 })); fiber.position.set(0.64, 0.06, 0.31); dummy.add(fiber); S.fiber = fiber;
  const mold = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.004, 0.004), MSM({ color: 0x7a6a5a, roughness: 0.8 })); mold.position.set(0.35, 0.09, 0.28); dummy.add(mold);
  const stampT = signTexture([{ text: 'HNL / 83-11 / 04', font: `bold 44px ${TYPE}` }], { w: 512, h: 96, bg: '#b8a898', fg: '#3a2014', border: null });
  const stamp = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.03), MSM({ map: stampT, roughness: 0.8, transparent: true, opacity: 0.0 })); stamp.rotation.x = -Math.PI / 2; stamp.position.set(0.35, 0.095, 0.22); dummy.add(stamp); S.stamp = stamp;
  // 挂签 + 原封条（担架台脚头）
  const tagT = signTexture([{ text: '采石场 01', font: `bold 34px ${CN}` }, { text: 'SEAL HNL/83-11', font: `bold 26px ${TYPE}` }], { w: 256, h: 128, bg: '#f2ecd0' });
  S.tag = decal(S, 0.12, 0.06, tagT, P.tag[0], P.tag[1], P.tag[2] - 0.38, Math.PI, { double: true });
  S.box(0.3, 0.012, 0.04, MSM({ color: 0xc81e1e, roughness: 0.6 }), P.tag[0] + 0.1, 0.925, P.tag[2] - 0.1);
  // 斜照台灯（摇臂）
  const L0 = P.lamp, arm = new THREE.Group(); arm.position.set(L0[0], 0, L0[1]); sc.add(arm); S.lampArm = arm;
  arm.add(tube(V3(0, 0, 0), V3(0, 1.5, 0), 0.02, M.metal));
  const head = new THREE.Group(); head.position.set(0, 1.5, 0); arm.add(head); S.lampHead = head;
  head.add(tube(V3(0, 0, 0), V3(-0.35, 0, 0.45), 0.015, M.metal));
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.14, 14, 1, true), MSM({ color: 0x2a3a2a, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide })); shade.position.set(-0.35, -0.05, 0.45); head.add(shade);
  S.lamp = fixture(S, V3(L0[0] - 0.35, 1.38, L0[1] + 0.45), { color: 0xfff0d0, I: 1.8, dir: V3(0, -1, 0.15), angle: 0.7 });
  S.lampLow = V3(L0[0] - 0.65, 1.02, L0[1] + 0.72);
  S.solids.push([L0[0] - 0.12, L0[1] - 0.12, L0[0] + 0.12, L0[1] + 0.12]);
  // 访问簿桌
  S.box(0.9, 0.05, 0.5, M.wood, P.book[0], 0.78, P.book[1], { solid: true });
  for (const dx of [-0.4, 0.4]) S.box(0.04, 0.76, 0.4, M.wood, P.book[0] + dx, 0.38, P.book[1]);
  S.book = decal(S, 0.3, 0.22, paperTex(['11/8 21:25 霍普警长到访', '在场：值班殡仪员', '开封：　', '所见：'], { title: 'VISITORS' }), P.book[0], 0.81, P.book[1], 0); S.book.rotation.x = -Math.PI / 2;
  // ---- 拜尔斯家（x 28..34）：台灯、餐具柜、沙发；墙上一串圣诞灯
  const BY = P.byers;
  room(S, 28, 0, 34.5, 5.2, 2.5, { floorMat: MSM({ color: 0x6a4e34, roughness: 0.7 }), wallMat: MSM({ color: 0x9a8a6a, roughness: 0.9 }), noWainscot: true });
  S.box(0.5, 0.6, 0.5, M.wood, BY.lamp[0], 0.3, BY.lamp[2], { solid: true });
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.24, 16, 1, true), MSM({ color: 0xf0e0b0, emissive: 0xffd890, emissiveIntensity: 0.9, side: THREE.DoubleSide })); lampShade.position.set(BY.lamp[0], 0.98, BY.lamp[2]); sc.add(lampShade);
  S.byersLamp = fixture(S, V3(BY.lamp[0], 0.95, BY.lamp[2]), { color: 0xffd28a, I: 2.6, lensE: 0 });
  const cab = S.box(1.4, 0.9, 0.45, MSM({ color: 0x5a3e24, roughness: 0.6 }), BY.cab[0], 0.45, BY.cab[1], { solid: true }); S.cabinet = cab;
  S.cabDoor = S.box(0.62, 0.7, 0.03, MSM({ color: 0x6a4a2c, roughness: 0.6 }), BY.cab[0] - 0.33, 0.45, BY.cab[1] - 0.24);
  S.box(2.0, 0.45, 0.8, MSM({ color: 0x6a5a3a, roughness: 0.9 }), 29.8, 0.22, 4.4, { solid: true });
  const bulbs = ['#ff3020', '#30d040', '#3060ff', '#ffd020'];
  for (let i = 0; i < 14; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), MSM({ color: 0x111111, emissive: bulbs[i % 4], emissiveIntensity: 0.25 })); b.position.set(28.6 + i * 0.4, 1.9 + Math.sin(i * 1.3) * 0.08, 5.15); sc.add(b); }
  S.envelope = S.box(0.22, 0.01, 0.12, MSM({ color: 0xc8b088, roughness: 0.9 }), BY.cab[0] + 0.2, 0.91, BY.cab[1]);
  S.ambIn = { hemi: 0.18, sky: 0xc8d2d0, gnd: 0x4a504c, moon: 0, fog: [0x0b0e10, 0.012] };
  return S;
}

// =====================================================================
//  m20 · 实验室西南排水渠 → B3 检修廊  23:10
// =====================================================================
function drainY(x, z) {
  const P = SP.m20;
  if (z < P.tunnelZ && x > 4.3 && x < 7.2) return P.platY;
  if (x > P.bankEdge && x < 9.6 && z < P.rampZ[0]) {
    if (x < P.platX[1] + 0.05) { if (z > P.rampZ[1]) return P.platY * Math.min(1, (P.rampZ[0] - z) / (P.rampZ[0] - P.rampZ[1])); return P.platY; }
    return P.waterY;
  }
  return 0;
}
function buildM20(renderer) {
  const P = SP.m20;
  const S = base(renderer, { seed: 2020, bounds: P.bounds, fog: 0x0a0e12, fogD: 0.04, groundY: drainY,
    indoor: (x, z) => z < P.tunnelZ - 0.2 && x > 4.3 && x < 7.2, ceil: () => P.platY + 2.6,
    ambIn: { hemi: 0.12, sky: 0xa8b8b0, gnd: 0x303430, moon: 0, fog: [0x0a0d0e, 0.03] },
    ambOut: { hemi: 0.05, sky: 0x46566a, gnd: 0x131518, moon: 0.09, fog: [0x0b1016, 0.04] } });
  const M = S.M, sc = S.scene, ct = M.ctex;
  const concM = MSM({ map: rep(ct.map, 6, 2), normalMap: rep(ct.normalMap, 6, 2), roughness: 0.92 });
  // 渠岸（近岸 x<4.4、远岸 x>9.6）
  plane(S, 14, 52, MSM({ map: rep(groundTexture(), 6, 18), roughness: 0.95, color: 0x6a6a5e }), -2.6, 0, -14);
  plane(S, 3, 52, MSM({ map: rep(groundTexture(), 2, 18), roughness: 0.95, color: 0x6a6a5e }), 11.1, 0, -14);
  plane(S, 5.2, 14, MSM({ map: rep(asphaltTexture(), 1, 3), roughness: 0.85 }), 1.0, 0.004, 5.0);
  // 渠头上方的地面（台阶口东边）+ 渠头端墙、坡道外侧护墙
  plane(S, 5.2, 13.5, MSM({ map: rep(groundTexture(), 2, 5), roughness: 0.95, color: 0x6a6a5e }), 7.0, 0, 4.75);
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(9.6 - P.platX[1], -P.waterY), concM); m.position.set((9.6 + P.platX[1]) / 2, P.waterY / 2, P.rampZ[0]); m.rotation.y = Math.PI; m.receiveShadow = true; sc.add(m); }
  // 渠：近岸墙、远岸墙、平台、水
  const wallMesh = (x, z0, z1, y0, y1, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(z0 - z1, y1 - y0), concM); m.position.set(x, (y0 + y1) / 2, (z0 + z1) / 2); m.rotation.y = ry; m.receiveShadow = true; sc.add(m); };
  wallMesh(P.bankEdge, P.rampZ[0], P.tunnelZ, P.platY, 0, Math.PI / 2);
  wallMesh(9.6, P.rampZ[0], P.tunnelZ, P.waterY, 0, -Math.PI / 2);
  wallMesh(P.platX[1], P.rampZ[1], P.tunnelZ, P.waterY, P.platY, Math.PI / 2);
  wallMesh(P.platX[1], P.rampZ[0], P.rampZ[1], P.waterY, 0, Math.PI / 2);
  // 台阶（渠口安全台阶）：坡道 + 横向踏步条
  const rampLen = Math.hypot(P.rampZ[0] - P.rampZ[1], -P.platY);
  const ramp = new THREE.Mesh(new THREE.PlaneGeometry(P.platX[1] - P.platX[0], rampLen), concM); ramp.rotation.x = -Math.PI / 2 - Math.atan2(-P.platY, P.rampZ[0] - P.rampZ[1]); ramp.position.set((P.platX[0] + P.platX[1]) / 2, P.platY / 2, (P.rampZ[0] + P.rampZ[1]) / 2); ramp.receiveShadow = true; sc.add(ramp);
  for (let i = 1; i < 10; i++) { const z = P.rampZ[0] + (P.rampZ[1] - P.rampZ[0]) * i / 10; S.box(1.55, 0.04, 0.05, M.yellow, 5.3, drainY(5.3, z) + 0.02, z, { cast: false }); }
  plane(S, P.platX[1] - P.platX[0], -(P.rampZ[1] - P.tunnelZ), concM, (P.platX[0] + P.platX[1]) / 2, P.platY, (P.rampZ[1] + P.tunnelZ) / 2);
  const water = plane(S, 3.5, 40, MSM({ color: 0x0b1416, roughness: 0.05, metalness: 0.6, envMapIntensity: 1.4 }), 7.85, P.waterY + 0.15, -14.5); S.water = water;
  const foam = plane(S, 3.4, 6, MSM({ color: 0xe8eef0, roughness: 0.6, transparent: true, opacity: 0.0, depthWrite: false }), 7.85, P.waterY + 0.25, -24); S.foam = foam; foam.userData.noBlock = true;
  // 碰撞：近岸栏杆挡住岸上 ↔ 渠底（只有台阶能下），坡道外侧护墙，远岸墙，渠尾端墙
  S.solids.push([P.bankEdge - 0.1, P.rampZ[1], P.bankEdge + 0.1, P.tunnelZ]);
  S.solids.push([P.platX[1], P.rampZ[0], P.platX[1] + 0.12, P.rampZ[1]]);
  S.solids.push([9.55, P.rampZ[0] - 0.5, 9.75, P.tunnelZ]);
  S.solids.push([P.platX[1] + 0.12, P.tunnelZ - 0.2, 9.75, P.tunnelZ]);
  S.solids.push([P.bankEdge - 0.1, P.rampZ[0] - 0.1, 4.5, P.rampZ[1]]);          // 台阶靠岸一侧的矮墙（从岸上只能从台阶口下）
  // 栏杆
  for (let z = -2; z > P.tunnelZ; z -= 2.5) sc.add(tube(V3(P.bankEdge, 0, z), V3(P.bankEdge, 1.0, z), 0.03, M.metal));
  sc.add(tube(V3(P.bankEdge, 1.0, -2), V3(P.bankEdge, 1.0, P.tunnelZ), 0.025, M.metal));
  // 平台上的混凝土墩（掩体）
  for (const [x, z] of P.pillars) { S.box(0.55, 1.25, 0.55, concM, x, P.platY + 0.62, z, { solid: true }); }
  // 桥
  const BZ = P.bridgeZ;
  S.box(8.4, 0.3, 1.6, concM, 7.0, -0.15, BZ);
  for (const dz of [-0.75, 0.75]) S.box(8.4, 0.9, 0.08, M.metal, 7.0, 0.45, BZ + dz);
  // 渠口标牌（松开了，挂歪）
  const signT = signTexture([{ text: 'B3 回水口', font: `bold 44px ${CN}` }, { text: 'OUTFALL · NO ENTRY', font: `bold 26px Arial` }], { w: 512, h: 160, bg: '#e8e4d4', fg: '#202a3a' });
  const sg = new THREE.Group(); sg.position.set(P.sign[0], 0.95, P.sign[1]); sc.add(sg); S.drainSign = sg;
  S.box(0.62, 0.22, 0.02, MSM({ color: 0xcfcbbc, roughness: 0.6 }), 0, 0, 0, { parent: sg });
  decal(S, 0.6, 0.19, signT, 0, 0, 0.012, 0, { parent: sg }); sg.rotation.z = 0.12;
  sc.add(tube(V3(P.sign[0], 0, P.sign[1] - 0.02), V3(P.sign[0], 1.1, P.sign[1] - 0.02), 0.025, M.metal));
  // 防火门标牌（和桥栏、渠底平台同框）
  decal(S, 1.0, 0.3, signTexture([{ text: 'B3 防火门 → FIRE DOOR', font: `bold 34px ${CN}` }], { w: 512, h: 128, bg: '#b01e18', fg: '#fff', border: null }), 5.6, P.platY + 2.1, P.tunnelZ + 0.05, 0, { glow: 0.5 });
  // 检修廊（z -27..-40）
  for (const x of [4.4, 7.0]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(13, 2.6), concM); m.position.set(x, P.platY + 1.3, P.tunnelZ - 6.5); m.rotation.y = x < 5 ? Math.PI / 2 : -Math.PI / 2; sc.add(m); }
  S.solids.push([4.2, -40.2, 4.45, P.tunnelZ], [6.95, -40.2, 7.2, P.tunnelZ]);
  const tc = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 13), concM); tc.rotation.x = Math.PI / 2; tc.position.set(5.7, P.platY + 2.6, P.tunnelZ - 6.5); sc.add(tc);
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.0), concM); m.position.set(5.7, P.platY + 2.6 - 0.5 + 0.5, P.tunnelZ); sc.add(m); }   // 洞口上沿
  plane(S, 2.6, 13, concM, 5.7, P.platY + 0.002, P.tunnelZ - 6.5);
  for (let z = P.tunnelZ - 2; z > -40; z -= 4) fixture(S, V3(5.7, P.platY + 2.5, z), { color: 0xd8e6d0, I: 1.6, geo: new THREE.BoxGeometry(0.6, 0.05, 0.12) });
  sc.add(tube(V3(6.9, P.platY + 2.3, P.tunnelZ), V3(6.9, P.platY + 2.3, -40), 0.06, M.metal), tube(V3(6.85, P.platY + 2.1, P.tunnelZ), V3(6.85, P.platY + 2.1, -40), 0.04, M.red));
  // 施工图（玻璃后面，起水汽）
  const drawT = ctex(768, 384, (g, w, h) => {
    g.fillStyle = '#20345a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d8e4f0'; g.lineWidth = 3; g.fillStyle = '#d8e4f0';
    g.font = `bold 26px ${CN}`; g.fillText('HNL 旧检修回路 · 总图', 24, 40);
    g.strokeRect(40, 90, 210, 120); g.fillText('学校体育馆 · 旧回路', 48, 240);
    g.strokeRect(500, 120, 220, 150); g.beginPath(); g.arc(610, 195, 50, 0, Math.PI * 2); g.stroke(); g.fillText('实验室环室 · B3', 515, 300);
    g.setLineDash([12, 8]); g.beginPath(); g.moveTo(250, 150); g.bezierCurveTo(330, 150, 400, 260, 500, 195); g.stroke(); g.setLineDash([]);
    g.font = `20px ${TYPE}`; g.fillText('CKT 7-B3 / 0419', 300, 140); g.fillText('OUTFALL SW', 300, 340);
  });
  S.drawing = decal(S, 1.5, 0.75, drawT, P.glass[0] + 0.02, P.platY + 1.45, P.glass[1], Math.PI / 2);
  const fog = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.8), MSM({ color: 0xd8dcd8, roughness: 0.9, transparent: true, opacity: 0.82, depthWrite: false })); fog.position.set(P.glass[0] + 0.05, P.platY + 1.45, P.glass[1]); fog.rotation.y = Math.PI / 2; fog.userData.noBlock = true; sc.add(fog); S.glassFog = fog;
  // 防火门（门缝透红色指示光）+ 格栅上方的夜班
  S.box(2.4, 2.4, 0.1, MSM({ color: 0x5a2420, roughness: 0.5, metalness: 0.5 }), 5.7, P.platY + 1.2, -39.95, { solid: true });
  S.doorLight = fixture(S, V3(5.7, P.platY + 0.15, -39.7), { color: 0xff2010, I: 1.4, lensE: 6, geo: new THREE.BoxGeometry(1.6, 0.02, 0.02) });
  S.box(1.6, 0.04, 0.5, MSM({ color: 0x2a2a2a, roughness: 0.4, metalness: 0.8 }), 5.7, P.platY + 2.58, -38.6);
  // 防护栅（排水周期时落下，把院外的人挡在外侧）
  const gate = new THREE.Group(); gate.position.set(5.3, 3.0, P.gate); sc.add(gate); S.gate = gate;
  for (let i = 0; i < 9; i++) gate.add(tube(V3(-0.8 + i * 0.2, 0, 0), V3(-0.8 + i * 0.2, 2.4, 0), 0.018, M.metal));
  gate.add(tube(V3(-0.85, 0.1, 0), V3(0.85, 0.1, 0), 0.025, M.metal));
  // 霍普的警车 + 三斜纹白车
  const car = makePoliceCar(); car.position.set(P.car[0], 0, P.car[1]); car.rotation.y = Math.PI; sc.add(car); S.car = car;
  S.solids.push([P.car[0] - 1.0, P.car[1] - 2.4, P.car[0] + 1.0, P.car[1] + 2.4]);
  const van = makeVan(); sc.add(van); S.van = van;
  const stripeM = MSM({ color: 0x1a2a4a, roughness: 0.5 });
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.9), stripeM); st.position.set(s * 1.02, 1.1 + i * 0.22, -0.4 + i * 0.12); st.rotation.x = -0.55; van.add(st); }
  van.position.set(P.van0[0], 0, P.van0[1]); van.visible = false;
  S.vanBeam = fixture(S, V3(P.van0[0], 2.6, P.van0[1]), { color: 0xf0f4ff, I: 0, out: true, lensE: 0, angle: 0.4 });
  // 路灯两盏（岸上）、渠口泛光
  fixture(S, V3(-2.6, 4.6, -4), { color: 0xffcf90, I: 6, out: true }); sc.add(tube(V3(-2.6, 0, -4), V3(-2.6, 4.6, -4), 0.07, M.metal));
  fixture(S, V3(-2.6, 4.6, -22), { color: 0xffcf90, I: 5, out: true }); sc.add(tube(V3(-2.6, 0, -22), V3(-2.6, 4.6, -22), 0.07, M.metal));
  fixture(S, V3(8.4, 0.9, BZ + 0.9), { color: 0xd8e8f0, I: 2.2, out: true });
  fixture(S, V3(5.4, P.platY + 2.0, -25.6), { color: 0xfff0d0, I: 2.0, out: true });
  // 实验室围墙（远处，带刺铁丝网）
  for (let x = -9; x < 13; x += 3) sc.add(tube(V3(x, 0, -41), V3(x, 2.8, -41), 0.04, M.metal));
  const fz = new THREE.Mesh(new THREE.PlaneGeometry(22, 2.6), MSM({ map: rep(fenceTexture(), 14, 2), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide })); fz.position.set(2, 1.3, -41); sc.add(fz);
  // 证物袋（霍普外套里）
  S.evBag = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.03), MSM({ color: 0x8aa0a8, roughness: 0.2, transparent: true, opacity: 0.8 }));
  return S;
}

export function buildSet(mission, renderer) {
  const f = { m15: buildM15, m16: buildM16, m17: buildM17, m18: buildM18, m19: buildM19, m20: buildM20 }[mission] || buildM15;
  const S = f(renderer);
  // 碰撞盒统一成 [minX, minZ, maxX, maxZ]（渠岸那几条是按坐标顺序写的，z 反了）
  S.solids = S.solids.map(s => [Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3])]);
  S.anchor = ANCHOR[mission];
  return S;
}
