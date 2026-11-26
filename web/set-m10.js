// set-m10.js — 第三幕 m10「雨里的女孩」的布景：叠在 act1-set.js 的 buildTown（雨夜）上，不改它
//
//   镇边公用路（县道 x = 115 南北向）西侧，街角路灯以北、林道岔口以南（z ≈ −15 … −45），坐标同 act1-set（米，x 东，z 南）：
//     · 亮着灯的公用路牌（路肩 x ≈ 111.6, z ≈ −26.2）：鹅颈灯、寻人启事、挂着装手电和干外套的塑料袋
//     · 西侧排水沟（x 107.8–111.2，深 1.25 m），被一条往西的碎石支路截断；支路下面是涵洞（混凝土管 Ø1.2 m），
//       南口朝南（z = −31.6），口上是混凝土端墙 + 铁栏杆；支路过涵洞那一段放了两个“道路封闭”木架
//     · 有瓦檐的公交站亭（沟西，x 102.6–106.4, z −27.6 … −25.9，朝东对着公路），后墙是能映出路上车灯的玻璃
//     · 站亭西边一栋关了灯的小屋 + 屋后和木板围栏之间 1.4 m 宽的窄道（往南出去，灯少）
//     · 公路边志愿搜索的集结棚（x ≈ 120.6, z ≈ −9）：挂灯一直亮着（m09 结尾提到的“亮灯棚”）
//     · 白色厢式车（序章里实验室的车）：只在演出 / 警示时开过来
//   地形：沟和支路是一块细分的地面补丁；原来的大地面在这一片往下压 2.5 m（藏在补丁下面）。groundY / terrainY 都套了一层
import * as THREE from './vendor/three.module.min.js';
import { roundedBox, canvas, tex, normalFrom, speckle, grime, signTexture, makeWetLights, wetify } from './prologue-set.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
// ---------------------------------------------------------------- 1976 GMC Vandura（bunnyuwuj，CC BY 4.0；tools/blender/import_vehicles.py van → assets/models/vehicles/vandura.glb）
const VAN = {};
await new GLTFLoader().loadAsync('./assets/models/vehicles/vandura.glb').then(g => { VAN.scene = g.scene; }).catch(e => console.warn('vandura load failed', e));
function makeVanGlb() {
  if (!VAN.scene) return null;
  const g = new THREE.Group(); const v = VAN.scene.clone(true); g.add(v);
  const mats = new Map();
  v.traverse(o => { if (!o.isMesh) return; let m = mats.get(o.material); if (!m) { m = o.material.clone(); mats.set(o.material, m); } o.material = m; o.castShadow = true; o.receiveShadow = true; });
  const find = n => { for (const m of mats.values()) if (m.name === n || m.name.startsWith(n + '.')) return m; return null; };
  const headM = find('head') || new THREE.MeshStandardMaterial(), tailM = find('tail') || new THREE.MeshStandardMaterial();
  headM.emissive = new THREE.Color(0xfff2dc); headM.emissiveIntensity = 0; tailM.emissive = new THREE.Color(0xff1a0a); tailM.emissiveIntensity = 0;
  for (const m of mats.values()) if (/^glass/.test(m.name)) { m.transparent = true; m.opacity = 0.6; m.depthWrite = false; }
  const ex = (v.getObjectByName('vehicle') || {}).userData || {};
  g.userData = { glb: true, headM, tailM, front: ex.front ? V3(...ex.front) : V3(0, 1.0, 2.45) };
  return g;
}


const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
let seed = 2310;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const M10 = {
  roadX: 115, roadW: 6,
  ditch: { xc: 109.5, half0: 0.7, half1: 1.7, D: 1.25, z0: -23.2, z1: -41.8 },
  lane: { x0: 97, x1: 112, z0: -36.0, z1: -32.0, fill0: -36.4, fill1: -31.6 },
  pipe: { x: 109.5, r: 0.6, cy: -0.72, z0: -36.4, z1: -31.6, floor: -1.2 },
  mouth: { x: 109.5, z: -31.6 },
  rail: { y: 0.86, z: -31.74 },
  sign: { x: 111.65, z: -26.2 },
  shelter: { x0: 102.6, x1: 106.4, z0: -27.6, z1: -25.9, h: 2.45 },
  house: { x0: 93.4, x1: 100.5, z0: -31.0, z1: -22.6 },
  fenceX: 92.0,
  canopy: { x: 120.6, z: -9 },
  start: { x: 112.2, z: -15.2 },
  exitZ: -22.4,
  bounds: [89.2, -47, 122, -5],
};

// ---------------------------------------------------------------- 贴图
function concreteTex(base = [118, 116, 108], stain = true) {
  const S = 512, c = canvas(S), g = c.getContext('2d'), hc = canvas(S), hg = hc.getContext('2d');
  g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, S, S); hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) { const v = (rnd() - 0.5) * 46; g.fillStyle = `rgba(${base[0] + v},${base[1] + v},${base[2] + v},.35)`; g.fillRect(rnd() * S, rnd() * S, 2, 2); hg.fillStyle = v > 0 ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.12)'; hg.fillRect(rnd() * S, rnd() * S, 3, 3); }
  if (stain) for (let i = 0; i < 46; i++) { const x = rnd() * S, gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, 'rgba(30,36,26,0)'); gr.addColorStop(0.3 + rnd() * 0.5, 'rgba(30,36,26,.32)'); gr.addColorStop(1, 'rgba(20,24,16,.5)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + rnd() * 12, S); }
  // 下半截长了青苔、泡过泥水
  const gr = g.createLinearGradient(0, S * 0.55, 0, S); gr.addColorStop(0, 'rgba(40,52,28,0)'); gr.addColorStop(1, 'rgba(34,44,22,.75)'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
  grime(g, S, S, 0.2);
  return { map: tex(c), normalMap: tex(normalFrom(hc, 2.4), [1, 1], false) };
}
function gravelTex() {
  const S = 512, c = canvas(S), g = c.getContext('2d');
  g.fillStyle = '#4e4a42'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 16000; i++) { const v = 40 + rnd() * 90; g.fillStyle = `rgba(${v + 10},${v + 6},${v},${0.35 + rnd() * 0.5})`; const r = 0.8 + rnd() * 2.4; g.beginPath(); g.ellipse(rnd() * S, rnd() * S, r, r * (0.6 + rnd() * 0.5), rnd() * 3, 0, TAU); g.fill(); }
  for (let i = 0; i < 40; i++) { const x = rnd() * S, y = rnd() * S, r = 20 + rnd() * 60, gg = g.createRadialGradient(x, y, 0, x, y, r); gg.addColorStop(0, 'rgba(20,18,12,.45)'); gg.addColorStop(1, 'rgba(20,18,12,0)'); g.fillStyle = gg; g.fillRect(0, 0, S, S); }
  return tex(c);
}
function mudTex() {
  const S = 512, c = canvas(S), g = c.getContext('2d');
  g.fillStyle = '#2e2a20'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) { const k = rnd(); g.fillStyle = k < 0.5 ? `rgba(70,60,40,${0.4 * rnd()})` : k < 0.8 ? `rgba(36,46,26,${0.5 * rnd()})` : `rgba(110,96,70,${0.3 * rnd()})`; g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 4, 1 + rnd() * 6); }
  // 落叶
  for (let i = 0; i < 260; i++) { const x = rnd() * S, y = rnd() * S, a = rnd() * TAU, l = 5 + rnd() * 9; g.fillStyle = `rgba(${90 + rnd() * 60},${50 + rnd() * 30},${20 + rnd() * 15},.8)`; g.beginPath(); g.ellipse(x, y, l, l * 0.45, a, 0, TAU); g.fill(); }
  return tex(c);
}
function clapTex(col = [176, 170, 150]) {
  const S = 256, c = canvas(S), g = c.getContext('2d'), hc = canvas(S), hg = hc.getContext('2d');
  g.fillStyle = `rgb(${col})`; g.fillRect(0, 0, S, S); hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 32) { const gr = g.createLinearGradient(0, y, 0, y + 32); gr.addColorStop(0, 'rgba(0,0,0,.28)'); gr.addColorStop(0.12, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(255,255,255,.06)'); g.fillStyle = gr; g.fillRect(0, y, S, 32); const hgr = hg.createLinearGradient(0, y, 0, y + 32); hgr.addColorStop(0, '#000'); hgr.addColorStop(1, '#fff'); hg.fillStyle = hgr; hg.fillRect(0, y, S, 32); }
  speckle(g, S, S, 1500, 0.25, '60,55,45', 1.2); grime(g, S, S, 0.22);
  return { map: tex(c), normalMap: tex(normalFrom(hc, 1.6), [1, 1], false) };
}
function tileTex() {             // 站亭的陶瓦檐：一行行半圆筒瓦
  const S = 256, c = canvas(S), g = c.getContext('2d'), hc = canvas(S), hg = hc.getContext('2d');
  g.fillStyle = '#5a2c1e'; g.fillRect(0, 0, S, S); hg.fillStyle = '#000'; hg.fillRect(0, 0, S, S);
  for (let row = 0; row < 8; row++) for (let k = 0; k < 8; k++) {
    const x = k * 32 + (row % 2) * 16, y = row * 32;
    const gr = g.createLinearGradient(x, 0, x + 32, 0); gr.addColorStop(0, '#3a1a10'); gr.addColorStop(0.5, `rgb(${130 + rnd() * 30},${62 + rnd() * 16},${40 + rnd() * 10})`); gr.addColorStop(1, '#3a1a10'); g.fillStyle = gr; g.fillRect(x, y, 32, 30);
    const hgr = hg.createLinearGradient(x, 0, x + 32, 0); hgr.addColorStop(0, '#000'); hgr.addColorStop(0.5, '#fff'); hgr.addColorStop(1, '#000'); hg.fillStyle = hgr; hg.fillRect(x, y, 32, 30);
    g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x, y + 28, 32, 4);
  }
  speckle(g, S, S, 1200, 0.3, '20,30,15', 1.5); grime(g, S, S, 0.25);
  return { map: tex(c), normalMap: tex(normalFrom(hc, 2.2), [1, 1], false) };
}
function plankTex() {
  const S = 256, c = canvas(S), g = c.getContext('2d');
  for (let k = 0; k < 8; k++) { const v = 70 + rnd() * 30; g.fillStyle = `rgb(${v + 18},${v + 8},${v - 6})`; g.fillRect(k * 32, 0, 31, S); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(30,20,10,${0.15 + rnd() * 0.2})`; g.fillRect(k * 32 + rnd() * 30, rnd() * S, 1, 10 + rnd() * 40); } g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(k * 32 + 31, 0, 1, S); }
  grime(g, S, S, 0.3);
  return tex(c);
}
function posterTex() {           // 寻人启事（复印纸，被雨打湿）
  const c = canvas(256, 340), g = c.getContext('2d');
  g.fillStyle = '#e9e6dc'; g.fillRect(0, 0, 256, 340);
  g.fillStyle = '#111'; g.textAlign = 'center'; g.font = 'bold 54px Arial'; g.fillText('MISSING', 128, 60);
  g.fillStyle = '#6a6a66'; g.fillRect(58, 78, 140, 150);
  g.fillStyle = '#3a3a36'; g.beginPath(); g.ellipse(128, 140, 40, 50, 0, 0, TAU); g.fill(); g.fillRect(78, 180, 100, 48);
  g.fillStyle = '#111'; g.font = 'bold 28px Arial'; g.fillText('WILL BYERS', 128, 262);
  g.font = '16px Arial'; g.fillText('AGE 12 · LAST SEEN NOV 6', 128, 288); g.fillText('CALL HAWKINS POLICE', 128, 310); g.fillText('555-0143', 128, 330);
  for (let i = 0; i < 24; i++) { const x = rnd() * 256, gr = g.createLinearGradient(0, 0, 0, 340); gr.addColorStop(0, 'rgba(90,90,70,0)'); gr.addColorStop(0.5 + rnd() * 0.4, 'rgba(90,90,70,.25)'); gr.addColorStop(1, 'rgba(90,90,70,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + rnd() * 6, 340); }
  return tex(c);
}
function clothTex(base = [74, 86, 60]) {   // 外套：粗帆布
  const S = 128, c = canvas(S), g = c.getContext('2d');
  g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 2) { g.fillStyle = `rgba(0,0,0,${0.08 + rnd() * 0.06})`; g.fillRect(0, y, S, 1); }
  for (let x = 0; x < S; x += 2) { g.fillStyle = `rgba(255,255,255,${0.03 + rnd() * 0.03})`; g.fillRect(x, 0, 1, S); }
  grime(g, S, S, 0.2);
  return tex(c, [3, 3]);
}

// ---------------------------------------------------------------- 白色厢式车（福特 Econoline 那种：长方的车厢、短车头）
export function makeVan() { const gv = makeVanGlb(); if (gv) return gv; return makeVanProc(); }
function makeVanProc() {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0xd9dcd8, roughness: 0.32, metalness: 0.25, envMapIntensity: 1.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x07090b, roughness: 0.05, metalness: 0.7, envMapIntensity: 1.8 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc8cccc, roughness: 0.18, metalness: 1 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.9 });
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  add(roundedBox(2.02, 1.72, 3.7, 0.1), paint, 0, 1.38, -0.75);         // 车厢
  add(roundedBox(2.0, 0.9, 1.4, 0.12), paint, 0, 0.98, 1.72);           // 车头
  add(roundedBox(1.96, 0.75, 0.9, 0.1), paint, 0, 1.72, 1.15);          // 驾驶室顶
  add(new THREE.BoxGeometry(1.86, 0.62, 0.04), glass, 0, 1.78, 1.6).rotation.x = -0.35;   // 前挡
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.03, 0.5, 0.75), glass, s * 1.0, 1.75, 1.12);
  add(new THREE.BoxGeometry(2.08, 0.16, 5.25), dark, 0, 0.5, 0.0);       // 裙边
  add(roundedBox(2.1, 0.2, 0.16, 0.04), chrome, 0, 0.58, 2.45); add(roundedBox(2.1, 0.2, 0.16, 0.04), chrome, 0, 0.58, -2.62);
  add(new THREE.BoxGeometry(1.2, 0.3, 0.04), dark, 0, 1.02, 2.43);       // 进气格栅
  const headM = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xfff2dc, emissiveIntensity: 0 });
  const tailM = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1a0a, emissiveIntensity: 0 });
  for (const x of [-0.72, 0.72]) { const h = add(new THREE.BoxGeometry(0.28, 0.2, 0.03), headM, x, 1.02, 2.44); h.castShadow = false; }
  for (const x of [-0.9, 0.9]) add(new THREE.BoxGeometry(0.14, 0.32, 0.03), tailM, x, 1.0, -2.62);
  for (const [x, z] of [[-0.9, 1.75], [0.9, 1.75], [-0.9, -1.75], [0.9, -1.75]]) { const w = add(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 18), tire, x, 0.38, z); w.rotation.z = Math.PI / 2; const hb = add(new THREE.CylinderGeometry(0.16, 0.16, 0.29, 12), chrome, x, 0.38, z); hb.rotation.z = Math.PI / 2; }
  // 车厢侧面没有窗，只有一道细腰线
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.01, 0.05, 3.6), dark, s * 1.015, 1.22, -0.75);
  g.userData = { headM, tailM, front: V3(0, 1.0, 2.5) };
  return g;
}

// ---------------------------------------------------------------- 主体：叠到 buildTown 的 S 上
export function addM10(S, renderer) {
  seed = 2310;
  const P = M10, scene = S.scene, D = P.ditch;
  const terrain0 = S.terrainY, ground0 = S.groundY;
  // ---- 沟的深度（支路那一段是填起来的：两头各有一面端墙）
  const laneFill = z => (z < -34 ? 1 - sm(-36.62, -36.42, z) : sm(-31.78, -31.58, z));
  const depth = (x, z) => {
    if (z > D.z0 + 0.2 || z < D.z1 - 0.2) return 0;
    const ax = Math.abs(x - D.xc); if (ax > D.half1) return 0;
    const px = 1 - sm(D.half0, D.half1, ax);
    const pz = sm(D.z0 + 0.2, D.z0 - 1.2, z) * (1 - sm(D.z1 + 1.0, D.z1 - 0.2, z));
    return D.D * px * pz * (z < -31.4 && z > -36.6 ? (z > -34 ? sm(-31.78, -31.58, z) : 1 - sm(-36.62, -36.42, z)) : 1);
  };
  const inPipe = (x, z) => Math.abs(x - P.pipe.x) < P.pipe.r * 0.92 && z < P.pipe.z1 && z > P.pipe.z0;
  S.m10depth = depth;
  S.groundY = (x, z) => inPipe(x, z) ? P.pipe.floor : ground0(x, z) - depth(x, z);
  // 雨落到屋顶 / 站亭檐上就停（act1-set 的雨用 S.terrainY 当地面）
  const roofAt = (x, z) => {
    const sh = P.shelter; if (x > sh.x0 - 0.45 && x < sh.x1 + 0.5 && z > sh.z0 - 0.45 && z < sh.z1 + 0.45) return sh.h + 0.1;
    const h = P.house; if (x > h.x0 - 0.4 && x < h.x1 + 0.4 && z > h.z0 - 0.4 && z < h.z1 + 0.4) return 3.2;
    if (Math.abs(x - P.canopy.x) < 1.9 && Math.abs(z - P.canopy.z) < 1.6) return 2.35;
    return null;
  };
  S.terrainY = (x, z) => { const r = roofAt(x, z); return r != null ? r : terrain0(x, z) - depth(x, z); };
  S.terrain0 = terrain0;

  // ---- 大地面：这一片往下压（藏在补丁下面）
  const big = scene.children.find(o => o.isMesh && o.geometry && o.geometry.parameters && o.geometry.parameters.width === 260 && o.geometry.parameters.height === 310);
  const WL = makeWetLights(); S.wetLights = WL;
  if (big) {
    const p = big.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); if (x > 107.2 && x < 111.8 && z > -41.9 && z < -23.1) p.setY(i, p.getY(i) - 2.5); }
    p.needsUpdate = true; big.geometry.computeVertexNormals(); big.geometry.computeBoundingSphere();
    wetify(big.material, WL, { wet: 1, pud: 0.18, pudScale: 0.3, glint: 0.8 });
  }
  // 县道也打湿（车灯 / 路灯在路面上拉出竖长的倒影）
  const county = scene.children.find(o => o.isMesh && o.geometry && o.geometry.parameters && o.geometry.parameters.width === 6 && o.geometry.parameters.height === 90);
  if (county) { county.material = county.material.clone(); wetify(county.material, WL, { wet: 1, pud: 0.35, pudScale: 0.25, glint: 1.2 }); }
  // ---- 地面补丁（沟 + 支路填方），0.125 m 一格
  {
    const x0 = 107, x1 = 112, z0 = -42, z1 = -22.9, nx = 40, nz = 152;
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3), uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + (x0 + x1) / 2, z = p.getZ(i) + (z0 + z1) / 2, dd = depth(x, z);
      // 涵洞口：管子圆洞范围里地面不能顺着填方往上翘（会把洞口糊住）—— 压到管底下面，藏在管壁后
      const inHole = Math.abs(x - P.pipe.x) < P.pipe.r + 0.08 && z < P.pipe.z1 + 0.06 && z > P.pipe.z0 - 0.06;
      p.setXYZ(i, x, inHole ? P.pipe.floor - 0.35 : terrain0(x, z) - 0.01 - dd, z);
      const forest = sm(30, 55, -z), n = 0.8 + 0.4 * (Math.sin(x * 1.3 + z * 0.7) * Math.sin(x * 0.4 - z * 1.1) * 0.5 + 0.5);
      const mud = Math.min(1, dd / D.D * 1.3);
      const c = [0.36 + forest * 0.2, 0.42 - forest * 0.02, 0.27 - forest * 0.05].map(v => v * n * (1 - 0.45 * mud));
      col.set(c, i * 3); uv.setXY(i, x / 5, -z / 5);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, big ? big.material : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })); m.receiveShadow = true; scene.add(m);
    // 沟底的泥（湿、发亮）
    const mg = new THREE.PlaneGeometry(1.7, 18.4, 8, 92); mg.rotateX(-Math.PI / 2);
    const mp = mg.attributes.position; for (let i = 0; i < mp.count; i++) { const x = mp.getX(i) + D.xc, z = mp.getZ(i) - 32.6; const fill = z < -31.55 && z > -36.45; mp.setXYZ(i, x, fill ? P.pipe.floor - 0.45 : terrain0(x, z) - depth(x, z) + 0.012, z); }
    mg.computeVertexNormals();
    const mudM = wetify(new THREE.MeshStandardMaterial({ map: mudTex(), color: 0x9a9080, roughness: 0.4, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), WL, { wet: 1, pud: 0.55, pudScale: 0.6, glint: 1.4 });
    mudM.map.repeat.set(1, 10);
    const mudMesh = new THREE.Mesh(mg, mudM); mudMesh.receiveShadow = true; scene.add(mudMesh);
    // 积水（沟底中线一长条，几乎镜面）
    const pud = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 6.4).rotateX(-Math.PI / 2), wetify(new THREE.MeshStandardMaterial({ color: 0x0b0d0f, roughness: 0.06, metalness: 0.1, envMapIntensity: 1.6, transparent: true, opacity: 0.85 }), WL, { wet: 1, pud: 1, pudScale: 0.4, glint: 2 }));
    pud.position.set(D.xc + 0.05, -D.D + 0.025, -28.2); pud.receiveShadow = true; scene.add(pud);
    S.puddle = pud;
  }
  // ---- 碎石支路
  const gravM = wetify(new THREE.MeshStandardMaterial({ map: gravelTex(), roughness: 0.55, color: 0x9a948a, envMapIntensity: 0.8 }), WL, { wet: 1, pud: 0.3, pudScale: 0.5, glint: 1 });
  gravM.map.repeat.set(4, 1.2);
  { const L = P.lane, g = new THREE.Mesh(new THREE.PlaneGeometry(L.x1 - L.x0, L.z1 - L.z0).rotateX(-Math.PI / 2), gravM); g.position.set((L.x0 + L.x1) / 2, 0.022, (L.z0 + L.z1) / 2); g.receiveShadow = true; scene.add(g); }
  // ---- 涵洞：混凝土管 + 两头端墙 + 南口的铁栏杆
  const conc = concreteTex(); conc.map.repeat.set(1.5, 0.8); conc.normalMap.repeat.set(1.5, 0.8);
  const concM = new THREE.MeshStandardMaterial({ map: conc.map, normalMap: conc.normalMap, roughness: 0.82, color: 0xb0aca0 });
  const pipeIn = new THREE.MeshStandardMaterial({ map: conc.map, color: 0x4a4a44, roughness: 0.9, side: THREE.BackSide });
  {
    const pp = P.pipe;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(pp.r, pp.r, pp.z1 - pp.z0, 28, 1, true), pipeIn);
    tube.rotation.x = Math.PI / 2; tube.position.set(pp.x, pp.cy, (pp.z0 + pp.z1) / 2); tube.receiveShadow = true; scene.add(tube);
    // 管底的一层积水和泥
    const wat = new THREE.Mesh(new THREE.PlaneGeometry(0.9, pp.z1 - pp.z0).rotateX(-Math.PI / 2), wetify(new THREE.MeshStandardMaterial({ color: 0x15140f, roughness: 0.1, metalness: 0.1, envMapIntensity: 1.2 }), WL, { wet: 1, pud: 1, glint: 1.4 }));
    wat.position.set(pp.x, pp.floor + 0.005, (pp.z0 + pp.z1) / 2); scene.add(wat);
    // 端墙：带圆洞的混凝土板（南口面朝南）
    for (const [zf, dir] of [[pp.z1, 1], [pp.z0, -1]]) {
      const sh = new THREE.Shape(); const w0 = D.xc - 1.95, w1 = D.xc + 1.95, yb = -1.45, yt = 0.14;
      sh.moveTo(w0 - D.xc, yb); sh.lineTo(w1 - D.xc, yb); sh.lineTo(w1 - D.xc, yt); sh.lineTo(w0 - D.xc, yt); sh.lineTo(w0 - D.xc, yb);
      const hole = new THREE.Path(); hole.absarc(0, pp.cy, pp.r + 0.02, 0, TAU, true); sh.holes.push(hole);
      const eg = new THREE.ExtrudeGeometry(sh, { depth: 0.26, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1, curveSegments: 28 });
      const uv = eg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
      const wall = new THREE.Mesh(eg, concM); wall.castShadow = true; wall.receiveShadow = true;
      wall.position.set(D.xc, 0, dir > 0 ? zf - 0.26 : zf); scene.add(wall);
      S.solids.push([w0, dir > 0 ? zf - 0.3 : zf - 0.02, w1, dir > 0 ? zf + 0.02 : zf + 0.3]);
    }
    // 南口栏杆（镀锌管，锈）
    const railM = new THREE.MeshStandardMaterial({ color: 0x7a7a70, roughness: 0.45, metalness: 0.8 });
    const tubeTo = (a, b, r) => { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 10), railM); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize()); m.castShadow = true; scene.add(m); return m; };
    const rz = P.rail.z, ry = P.rail.y;
    for (const x of [D.xc - 1.7, D.xc, D.xc + 1.7]) tubeTo(V3(x, 0.12, rz), V3(x, ry + 0.02, rz), 0.024);
    tubeTo(V3(D.xc - 1.75, ry, rz), V3(D.xc + 1.75, ry, rz), 0.026);
    tubeTo(V3(D.xc - 1.75, 0.48, rz), V3(D.xc + 1.75, 0.48, rz), 0.02);
    // 支路过涵洞那一段：两个“道路封闭”木架（支路上过不去，只能下到沟里绕）
    const sawM = new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'ROAD CLOSED', font: 'bold 60px Arial' }], { w: 512, h: 96, bg: '#e8e2d0', fg: '#b0281c', border: null }), roughness: 0.6 });
    const legM = new THREE.MeshStandardMaterial({ color: 0x6a5a40, roughness: 0.8 });
    for (const zz of [-32.3, -35.7]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.24, 0.05), sawM); bar.position.set(D.xc, 0.95, zz); bar.castShadow = true; scene.add(bar);
      for (const s of [-1, 1]) for (const t of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.05, 0.06), legM); l.position.set(D.xc + s * 1.1, 0.5, zz + t * 0.14); l.rotation.x = t * 0.28; l.castShadow = true; scene.add(l); }
      S.solids.push([D.xc - 1.35, zz - 0.25, D.xc + 1.35, zz + 0.25]);
    }
    S.solids.push([D.xc - 1.2, -35.5, D.xc + 1.2, -32.5]);       // 涵洞上面那一段支路（木架之间）
  }
  // ---- 亮着灯的公用路牌（绿底白字路名牌 + 鹅颈灯 + 寻人启事 + 挂袋）
  const steel = new THREE.MeshStandardMaterial({ color: 0x5c605c, roughness: 0.5, metalness: 0.7 });
  {
    const s = P.sign;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.9, 0.08), steel); post.position.set(s.x, 1.45, s.z); post.castShadow = true; scene.add(post);
    const pm = new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'OLD COUNTY RD', font: 'bold 50px Arial' }, { text: 'HAWKINS TWP · PUBLIC WAY', font: 'bold 24px Arial' }], { w: 512, h: 160, bg: '#1f5a36', fg: '#eef0e8', border: '#eef0e8' }), roughness: 0.4, emissive: 0x0a1a10, emissiveIntensity: 0.4 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.34, 1.06), [steel, steel, steel, steel, pm, pm]);
    board.material = [pm, pm, steel, steel, steel, steel]; board.position.set(s.x, 2.45, s.z); board.rotation.y = 0; scene.add(board);
    // 两面都贴：BoxGeometry 的 ±x 面是 0 / 1 号材质
    const neckA = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.018, 8, 16, Math.PI / 2), steel); neckA.position.set(s.x, 2.68, s.z + 0.22); neckA.rotation.y = Math.PI / 2; scene.add(neckA);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.12, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0x2e3a30, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide })); shade.position.set(s.x, 2.86, s.z + 0.45); scene.add(shade);
    const bulbM = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffc887, emissiveIntensity: 6 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), bulbM); bulb.position.set(s.x, 2.8, s.z + 0.45); scene.add(bulb);
    S.outdoorFix.push({ pos: V3(s.x, 2.72, s.z + 0.45), color: 0xffc887, I: 5.5, angle: 1.05, penumbra: 0.7, keyGain: 1.2, spotUp: 0, dir: V3(0, -1, -0.15) });
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.32), new THREE.MeshStandardMaterial({ map: posterTex(), roughness: 0.75 })); poster.position.set(s.x - 0.045, 1.42, s.z); poster.rotation.y = -Math.PI / 2; scene.add(poster);
    S.solids.push([s.x - 0.16, s.z - 0.16, s.x + 0.16, s.z + 0.16]);
    // 挂袋：白色塑料购物袋（里面露出手电的黑色尾巴和叠好的绿外套）
    const bag = new THREE.Group(); bag.position.set(s.x - 0.12, 1.5, s.z + 0.02); scene.add(bag);
    const bg = new THREE.SphereGeometry(0.115, 16, 12); const bp = bg.attributes.position; for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i); const crin = 1 + Math.sin(x * 61 + y * 37) * 0.06 + Math.sin(z * 53 - y * 29) * 0.05; bp.setXYZ(i, x * (1 - y * 3.2) * crin, y * 1.55 - 0.03, z * 0.55 * crin); } bg.computeVertexNormals();
    const bagM = new THREE.MeshPhysicalMaterial({ color: 0xc9c8c0, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.15, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false });
    bag.add(new THREE.Mesh(bg, bagM));
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 6, 14), bagM); handle.position.set(0.02, 0.17, 0); handle.rotation.y = Math.PI / 2; bag.add(handle);
    const coatF = new THREE.Mesh(roundedBox(0.2, 0.08, 0.16, 0.03), new THREE.MeshStandardMaterial({ map: clothTex(), roughness: 0.9 })); coatF.position.set(0, 0.02, 0); bag.add(coatF); S.bagCoat = coatF;
    const tch = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 10), new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.4, metalness: 0.5 })); tch.position.set(0.04, 0.12, 0.03); tch.rotation.z = 0.4; bag.add(tch);
    bag.traverse(o => { if (o.isMesh) o.castShadow = true; });
    S.bag = bag;
  }
  // ---- 公交站亭（瓦檐、玻璃后墙、长凳、日光灯管、站牌）
  {
    const sh = P.shelter, w = sh.x1 - sh.x0, d = sh.z1 - sh.z0, cx = (sh.x0 + sh.x1) / 2, cz = (sh.z0 + sh.z1) / 2;
    const frameM = new THREE.MeshStandardMaterial({ color: 0x2c3a34, roughness: 0.45, metalness: 0.7 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.12, d + 0.5), concM); slab.position.set(cx, 0.06, cz); slab.receiveShadow = true; scene.add(slab);
    for (const [x, z] of [[sh.x0, sh.z0], [sh.x0, sh.z1], [sh.x1, sh.z0], [sh.x1, sh.z1]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, sh.h, 0.08), frameM); p.position.set(x, sh.h / 2, z); p.castShadow = true; scene.add(p); }
    // 瓦檐屋面（往后坡，四边出檐）
    const T = tileTex(); T.map.repeat.set(3, 2); T.normalMap.repeat.set(3, 2);
    const roofM = new THREE.MeshStandardMaterial({ map: T.map, normalMap: T.normalMap, roughness: 0.5, color: 0xd0b8a8, envMapIntensity: 0.9 });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.09, d + 0.9), [frameM, frameM, roofM, frameM, frameM, frameM]); roof.position.set(cx, sh.h + 0.06, cz); roof.rotation.z = 0.12; roof.castShadow = true; roof.receiveShadow = true; scene.add(roof);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, d + 0.9), frameM); fascia.position.set(sh.x1 + 0.45, sh.h - 0.02, cz); scene.add(fascia);
    // 后墙：反射玻璃（倒影只在需要的镜头里打开）+ 下面一截金属板
    // 车灯在玻璃里的倒影：两团加色光斑，关卡里按“车灯关于玻璃面的镜像点”逐帧摆到玻璃上（比整场景再渲染一遍省得多）
    const gc = canvas(64), gg = gc.getContext('2d'), gr0 = gg.createRadialGradient(32, 32, 0, 32, 32, 32); gr0.addColorStop(0, 'rgba(255,248,230,1)'); gr0.addColorStop(0.25, 'rgba(255,236,200,.55)'); gr0.addColorStop(1, 'rgba(255,220,170,0)'); gg.fillStyle = gr0; gg.fillRect(0, 0, 64, 64);
    const glowM = new THREE.MeshBasicMaterial({ map: tex(gc), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false });
    S.glassGlow = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowM.clone()); m.rotation.y = Math.PI / 2; m.position.set(sh.x0 + 0.06, 1.6, cz); scene.add(m); return m; });
    S.glassRect = { x: sh.x0 + 0.06, y0: 1.0, y1: sh.h, z0: sh.z0 + 0.05, z1: sh.z1 - 0.05 };
    // 玻璃后面贴一层暗色（夜里从亮处看玻璃就是一面暗镜子，不透出后面的小屋）
    const back = new THREE.Mesh(new THREE.PlaneGeometry(d - 0.1, sh.h - 1.0), new THREE.MeshStandardMaterial({ color: 0x070a0d, roughness: 0.06, metalness: 0.85, envMapIntensity: 1.6 }));
    back.position.set(sh.x0 + 0.03, 1.0 + (sh.h - 1.0) / 2, cz); back.rotation.y = Math.PI / 2; scene.add(back);
    const kick = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.0, d - 0.06), frameM); kick.position.set(sh.x0 + 0.03, 0.5, cz); kick.castShadow = true; scene.add(kick);
    // 侧墙：后半截玻璃（普通半透明）
    const sideG = new THREE.MeshPhysicalMaterial({ color: 0x1a2226, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.32, envMapIntensity: 1.4, side: THREE.DoubleSide, depthWrite: false });
    for (const z of [sh.z0, sh.z1]) { const pnl = new THREE.Mesh(new THREE.PlaneGeometry(1.5, sh.h - 0.5), sideG); pnl.position.set(sh.x0 + 0.78, 0.25 + (sh.h - 0.5) / 2, z); scene.add(pnl); const br = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.05), frameM); br.position.set(sh.x0 + 0.78, 0.25, z); scene.add(br); }
    // 长凳
    const woodM = new THREE.MeshStandardMaterial({ map: plankTex(), roughness: 0.7, color: 0xb09070 });
    const bench = new THREE.Mesh(roundedBox(0.42, 0.06, d - 0.3, 0.02), woodM); bench.position.set(sh.x0 + 0.32, 0.46, cz); bench.castShadow = true; bench.receiveShadow = true; scene.add(bench);
    for (const z of [sh.z0 + 0.3, sh.z1 - 0.3]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.05), frameM); l.position.set(sh.x0 + 0.32, 0.22, z); scene.add(l); }
    // 灯管
    const tubeM = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xdfeaff, emissiveIntensity: 4 });
    const lt = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 1.2), tubeM); lt.position.set(cx - 0.2, sh.h - 0.05, cz); scene.add(lt);
    S.outdoorFix.push({ pos: V3(cx - 0.2, sh.h - 0.15, cz), color: 0xd8e4ff, I: 4.2, angle: 1.2, penumbra: 0.9, keyGain: 1, spotUp: 0 });
    S.shelterTube = tubeM;
    // 站牌
    const stop = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.6, 0.05), steel); stop.position.set(sh.x1 + 0.55, 1.3, sh.z1 + 0.5); scene.add(stop);
    const stopM = new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'BUS', font: 'bold 70px Arial' }, { text: 'STOP', font: 'bold 70px Arial' }, { text: 'ROUTE 4 · HAWKINS', font: 'bold 22px Arial' }], { w: 256, h: 300, bg: '#f0ece0', fg: '#1a3a6a', border: '#1a3a6a' }), roughness: 0.4 });
    const sb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.42), [stopM, stopM, steel, steel, steel, steel]); sb.position.set(sh.x1 + 0.55, 2.35, sh.z1 + 0.5); scene.add(sb);
    S.solids.push([sh.x0 - 0.12, sh.z0 - 0.08, sh.x0 + 0.12, sh.z1 + 0.08]);                 // 后墙
    S.solids.push([sh.x0, sh.z0 - 0.2, sh.x0 + 1.53, sh.z0 + 0.2], [sh.x0, sh.z1 - 0.2, sh.x0 + 1.53, sh.z1 + 0.2]);   // 侧墙（厚一点，第三人称镜头才不会卡进玻璃里）
    S.solids.push([sh.x1 - 0.06, sh.z0 - 0.06, sh.x1 + 0.06, sh.z0 + 0.06], [sh.x1 - 0.06, sh.z1 - 0.06, sh.x1 + 0.06, sh.z1 + 0.06]);
    S.solids.push([sh.x1 + 0.5, sh.z1 + 0.45, sh.x1 + 0.6, sh.z1 + 0.55]);
  }
  // ---- 关了灯的小屋 + 木板围栏
  {
    const h = P.house, w = h.x1 - h.x0, d = h.z1 - h.z0, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2, H = 3.0;
    const cb = clapTex([168, 172, 158]); cb.map.repeat.set(w / 1.6, H / 1.6); cb.normalMap.repeat.set(w / 1.6, H / 1.6);
    const wallM = new THREE.MeshStandardMaterial({ map: cb.map, normalMap: cb.normalMap, roughness: 0.8 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), wallM); body.position.set(cx, H / 2, cz); body.castShadow = true; body.receiveShadow = true; scene.add(body);
    const sh = new THREE.Shape(); sh.moveTo(-w / 2 - 0.4, 0); sh.lineTo(w / 2 + 0.4, 0); sh.lineTo(0, 1.8); sh.lineTo(-w / 2 - 0.4, 0);
    const rg = new THREE.ExtrudeGeometry(sh, { depth: d + 0.6, bevelEnabled: false });
    const roofM = new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.7, envMapIntensity: 0.8 });
    const roof = new THREE.Mesh(rg, roofM); roof.position.set(cx, H, h.z0 - 0.3); roof.castShadow = true; scene.add(roof);
    const trim = new THREE.MeshStandardMaterial({ color: 0xd8d4c6, roughness: 0.6 }), dark = new THREE.MeshStandardMaterial({ color: 0x07090a, roughness: 0.1, metalness: 0.5, envMapIntensity: 1.5 });
    const dim = new THREE.MeshStandardMaterial({ color: 0x140c06, emissive: 0x5a3a1a, emissiveIntensity: 0.25, roughness: 0.3 });
    const win = (x, y, z, ry, m) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g); const p = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.1), m); g.add(p); for (const [ww, hh, ox, oy] of [[1.04, 0.07, 0, 0.58], [1.04, 0.07, 0, -0.58], [0.07, 1.2, 0.5, 0], [0.07, 1.2, -0.5, 0], [0.04, 1.1, 0, 0]]) { const f = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, 0.05), trim); f.position.set(ox, oy, 0.02); g.add(f); } };
    win(h.x1 + 0.012, 1.6, cz - 2, Math.PI / 2, dark); win(h.x1 + 0.012, 1.6, cz + 2, Math.PI / 2, dim);
    win(cx - 1.5, 1.6, h.z0 - 0.012, Math.PI, dark); win(cx + 1.6, 1.6, h.z0 - 0.012, Math.PI, dark);
    win(h.x0 - 0.012, 1.6, cz + 1.4, -Math.PI / 2, dark);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.0, 0.9), new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.6 })); door.position.set(h.x0 - 0.02, 1.0, cz - 2.2); scene.add(door);
    S.solids.push([h.x0, h.z0, h.x1, h.z1]);
    // 木板围栏（窄道西边）+ 窄道里的垃圾桶、旧轮胎（真实道具在关卡里加）
    const fm = new THREE.MeshStandardMaterial({ map: plankTex(), roughness: 0.85, color: 0x9a8a72, side: THREE.DoubleSide });
    fm.map.repeat.set(13 / 1.0, 1);
    const fence = new THREE.Mesh(new THREE.PlaneGeometry(14, 1.9), fm); fence.position.set(P.fenceX, 0.95, -26.0); fence.rotation.y = Math.PI / 2; fence.castShadow = true; fence.receiveShadow = true; scene.add(fence);
    for (let z = -33; z <= -19; z += 2) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.0, 0.1), new THREE.MeshStandardMaterial({ color: 0x5a4a36, roughness: 0.9 })); p.position.set(P.fenceX + 0.06, 1.0, z); scene.add(p); }
    S.solids.push([P.fenceX - 0.08, -33.1, P.fenceX + 0.12, -18.9]);
    // 后门上方一盏很暗的门灯（窄道里也不是全黑）
    S.outdoorFix.push({ pos: V3(h.x0 - 0.35, 2.3, cz - 2.2), color: 0xffb070, I: 0.9, angle: 1.1, penumbra: 1, keyGain: 0.6, spotUp: 0 });
    const bl = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffb070, emissiveIntensity: 2.4 })); bl.position.set(h.x0 - 0.12, 2.3, cz - 2.2); scene.add(bl);
  }
  // ---- 集结棚（雨布棚 + 挂灯 + 折叠桌）
  {
    const c = P.canopy;
    const poleM = new THREE.MeshStandardMaterial({ color: 0x8a8c88, roughness: 0.4, metalness: 0.8 });
    for (const [dx, dz] of [[-1.6, -1.3], [1.6, -1.3], [-1.6, 1.3], [1.6, 1.3]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.3, 8), poleM); p.position.set(c.x + dx, 1.15, c.z + dz); scene.add(p); }
    const tarp = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.05, 2.9), new THREE.MeshStandardMaterial({ color: 0x2a4a7a, roughness: 0.45, envMapIntensity: 0.9 })); tarp.position.set(c.x, 2.32, c.z); tarp.castShadow = true; scene.add(tarp);
    const table = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.05, 0.7), new THREE.MeshStandardMaterial({ color: 0xc8c2b0, roughness: 0.6 })); table.position.set(c.x, 0.74, c.z); scene.add(table);
    for (const [dx, dz] of [[-0.8, -0.3], [0.8, -0.3], [-0.8, 0.3], [0.8, 0.3]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.74, 0.03), poleM); l.position.set(c.x + dx, 0.37, c.z + dz); scene.add(l); }
    const thermos = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0xb02a20, roughness: 0.4 })); thermos.position.set(c.x - 0.5, 0.92, c.z); scene.add(thermos);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffc27a, emissiveIntensity: 6 })); bulb.position.set(c.x, 2.05, c.z); scene.add(bulb);
    S.outdoorFix.push({ pos: V3(c.x, 2.0, c.z), color: 0xffc27a, I: 7, angle: 1.25, penumbra: 0.8, keyGain: 1, spotUp: 0 });
    S.solids.push([c.x - 0.95, c.z - 0.4, c.x + 0.95, c.z + 0.4]);
  }
  // ---- 白车 + 车灯（灯在建场景时就加好、亮度 0：中途加灯会让所有材质重编着色器）
  // 车一直 visible（着色器在开场黑场里就编好；不用时停在 400 m 外的雾里），关卡里只挪位置
  const van = makeVan(); van.position.set(116.6, 0, 400); scene.add(van);
  // 过场里麦克的手电（levelkit 的手电总是朝镜头前方照；过场镜头换机位时用这一盏照他脚下）
  const beam = new THREE.SpotLight(0xfff0d8, 0, 14, 0.42, 0.5, 1.4); beam.castShadow = false; scene.add(beam, beam.target); S.mikeBeam = beam;
  const head = new THREE.SpotLight(0xfff0d8, 0, 46, 0.62, 0.55, 1.3); head.castShadow = false; scene.add(head, head.target);
  S.van = van; S.vanLight = head;
  // ---- 外套：挂在栏杆上的样子（衣身对折搭过横杆 + 两只垂下来的袖子 + 领子），十一穿上的样子在关卡里（蒙皮 GLB）
  //      材质先用占位，关卡载入 eleven_coat.glb 后换成同一块帆布贴图（S.coatHangMeshes）
  const coatM = new THREE.MeshStandardMaterial({ map: clothTex(), roughness: 0.88, side: THREE.DoubleSide, color: 0x6b6a4e });
  {
    const hang = new THREE.Group(); hang.position.set(P.mouth.x - 0.55, -40, P.rail.z); scene.add(hang);
    const uvScale = (g, su, sv) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); };
    // 衣身：0.6 m 宽、1.0 m 长，中线搭在杆上，两边往下垂（前片在外侧，后片贴着栏杆那一侧），下摆和领口那头略往外张
    const g = new THREE.PlaneGeometry(0.6, 1.0, 14, 26), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); const t = y / 0.5; // -1 … 1，过中线搭在杆上
      const a = Math.abs(t) * Math.PI / 2; const s = Math.sign(t) || 1;
      let zz = s * Math.sin(Math.min(a, Math.PI / 2)) * 0.035 + s * Math.max(0, Math.abs(t) - 0.12) * (0.03 + 0.05 * Math.abs(x));
      let yy = -Math.max(0, Math.abs(t) - 0.08) * 0.47 + Math.cos(Math.min(a, Math.PI / 2)) * 0.022;
      // 垂下来的布的竖褶 + 下端不齐
      zz += Math.sin(x * 23 + s) * 0.012 * Math.max(0, Math.abs(t) - 0.2) + Math.sin(x * 9) * 0.008 * Math.abs(t);
      yy += Math.sin(x * 11 + s * 2) * 0.012 * Math.max(0, Math.abs(t) - 0.85) * 6;
      p.setXYZ(i, x * (1 + Math.max(0, Math.abs(t) - 0.3) * 0.12), yy, zz); }
    g.computeVertexNormals(); uvScale(g, 0.6 / 0.27, 1.0 / 0.27);
    const body = new THREE.Mesh(g, coatM); body.castShadow = true; hang.add(body);
    // 两只袖子：从领口那一半的肩线垂下来的布管（压扁一点）
    const meshes = [body];
    for (const sx of [-1, 1]) {
      const pts = []; for (let k = 0; k <= 8; k++) { const f = k / 8; pts.push(new THREE.Vector3(sx * (0.25 + f * 0.04) + Math.sin(f * 3) * 0.01 * sx, -0.3 - f * 0.42, -0.075 - f * 0.012 - Math.sin(f * 2.4) * 0.015)); }
      const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.05, 10, false), tp = tg.attributes.position;
      // 压扁成布管、靠近袖口收一点
      for (let i = 0; i < tp.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(tp, i); const f = Math.min(1, Math.max(0, (-0.3 - v.y) / 0.42)); const c = pts[Math.round(f * 8)];
        const dz = v.z - c.z, dx = v.x - c.x; tp.setXYZ(i, c.x + dx * (1 - f * 0.12), v.y, c.z + dz * 0.45); }
      tg.computeVertexNormals(); uvScale(tg, 0.42 / 0.27, 0.35 / 0.27);
      const sl = new THREE.Mesh(tg, coatM); sl.castShadow = true; hang.add(sl); meshes.push(sl);
    }
    // 领子（灯芯绒）：前片最下端那一头翻出来的一条
    const cg = new THREE.TorusGeometry(0.1, 0.018, 6, 16, Math.PI); cg.scale(1.4, 0.5, 0.6); const coll = new THREE.Mesh(cg, coatM);
    coll.position.set(0, -0.455, -0.07); coll.rotation.set(Math.PI, 0, 0); hang.add(coll); meshes.push(coll); coll.userData.collar = true;
    S.coatHang = hang; S.coatHangMeshes = meshes;
  }
  S.coatM = coatM;
  // ---- 把这一片里的树 / 树干碰撞去掉（窄道、站亭、小屋附近）
  const clearBox = [88, -46, 112.5, -12];
  for (let i = S.solids.length - 1; i >= 0; i--) { const s = S.solids[i]; const w = s[2] - s[0], dd = s[3] - s[1]; if (Math.abs(w - 0.64) < 0.02 && Math.abs(dd - 0.64) < 0.02) { const cx = (s[0] + s[2]) / 2, cz = (s[1] + s[3]) / 2; if (cx > clearBox[0] && cx < clearBox[2] && cz > clearBox[1] && cz < clearBox[3]) S.solids.splice(i, 1); } }
  Promise.resolve(S.ready).then(() => {
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const im of S.treeChunks || []) { let ch = false; for (let j = 0; j < im.count; j++) { im.getMatrixAt(j, m); m.decompose(p, q, s); if (p.x > clearBox[0] && p.x < clearBox[2] && p.z > clearBox[1] && p.z < clearBox[3]) { im.setMatrixAt(j, zero); ch = true; } } if (ch) im.instanceMatrix.needsUpdate = true; }
  }).catch(() => {});
  S.bounds = P.bounds.slice();
  S.m10 = P;
  return S;
}
