// act1-set.js — 第一幕（m01–m05）的场景
//
//   镇子（m01 / m04 / m05 共用一张户外图，坐标：米，x 向东，z 向南，y 向上）
//     惠勒家（x≈0, z≈0；地下室朝东的落地门通侧院）→ 门前的林荫街（z = 18，东西向）
//     → 街角路灯（x ≈ 112）左拐上北向县道（x = 115）→ 白底数字牌的岔口（z ≈ −60）
//     → 米尔克伍德林道（往北进林子；东侧有排水沟）→ 威尔的单车（m04）→ 林深处的刮痕树（m05）
//   拜尔斯家（m02）：门廊 + 厨房 / 客厅（独立场景）
//   霍金斯警局（m03）：值班室 + 车库 + 警车（独立场景）
//
// 全部程序生成：木墙板、长毛地毯、碎花墙纸、护墙板外墙、沥青 / 碎石路 / 落叶地面的贴图都在 canvas 上画。
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from './vendor/addons/environments/RoomEnvironment.js';
import { Stage, roundedBox, canvas, tex, normalFrom, speckle, grime, signTexture, asphaltTexture, groundTexture, concreteTextures, clockTexture } from './prologue-set.js';
import { propMaterials, crtMonitor, rackPanel, cable, knob, toggle } from './prologue-props.js';
import { makeLightRig } from './levelkit.js';
import { addProp, scatter, resolveProps } from './props.js';

const TAU = Math.PI * 2;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
let seed = 61183;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// ---------------------------------------------------------------- 贴图
function woodPanelTex() {          // 70 年代的胡桃木纹墙板：20 cm 宽的竖条 + 凹槽
  const W = 512, c = canvas(W), g = c.getContext('2d'), hc = canvas(W), hg = hc.getContext('2d');
  hg.fillStyle = '#c8c8c8'; hg.fillRect(0, 0, W, W);
  for (let i = 0; i < 4; i++) {
    const x0 = i * 128, base = [92, 60, 38].map(v => v + (rnd() - 0.5) * 14);
    g.fillStyle = `rgb(${base})`; g.fillRect(x0, 0, 128, W);
    for (let k = 0; k < 60; k++) { const x = x0 + rnd() * 128, w = 1 + rnd() * 3; g.fillStyle = `rgba(${rnd() < 0.5 ? '40,24,14' : '140,96,60'},${0.12 + rnd() * 0.2})`; g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= W; y += 32) g.lineTo(x + Math.sin(y * 0.02 + k) * 4, y); g.lineTo(x + w, W); g.lineTo(x + w, 0); g.fill(); }
    g.fillStyle = 'rgba(20,12,6,.85)'; g.fillRect(x0, 0, 4, W); hg.fillStyle = '#404040'; hg.fillRect(x0, 0, 4, W);
  }
  grime(g, W, W, 0.08);
  return { map: tex(c), normalMap: tex(normalFrom(hc, 2.5), [1, 1], false) };
}
function carpetTex() {             // 橘棕色长毛地毯
  const W = 256, c = canvas(W), g = c.getContext('2d');
  g.fillStyle = '#8a5a2e'; g.fillRect(0, 0, W, W);
  for (let i = 0; i < 14000; i++) { const v = rnd(); g.fillStyle = v < 0.5 ? `rgba(60,34,14,${0.3 * rnd()})` : `rgba(190,130,70,${0.25 * rnd()})`; g.fillRect(rnd() * W, rnd() * W, 1 + rnd() * 2, 1 + rnd() * 2); }
  return tex(c);
}
function wallpaperTex() {          // 拜尔斯家的米色碎花墙纸
  const W = 256, c = canvas(W), g = c.getContext('2d');
  g.fillStyle = '#d9c9a2'; g.fillRect(0, 0, W, W);
  g.fillStyle = 'rgba(150,120,70,.25)'; for (let x = 0; x < W; x += 32) g.fillRect(x, 0, 2, W);
  for (let y = 16; y < W; y += 32) for (let x = (y / 32 % 2) * 16; x < W; x += 32) {
    g.fillStyle = 'rgba(160,70,50,.55)'; for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; g.beginPath(); g.arc(x + Math.cos(a) * 3.5, y + Math.sin(a) * 3.5, 2.4, 0, TAU); g.fill(); }
    g.fillStyle = 'rgba(90,110,60,.55)'; g.fillRect(x - 1, y + 4, 2, 8);
  }
  grime(g, W, W, 0.14);
  return tex(c);
}
function checkerTex(a = '#c9b58c', b = '#6e4f33') {
  const W = 256, c = canvas(W), g = c.getContext('2d'), n = 8, t = W / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = (x + y) % 2 ? a : b; g.fillRect(x * t, y * t, t, t); }
  speckle(g, W, W, 2200, 0.15, '40,30,20'); grime(g, W, W, 0.16);
  return tex(c);
}
function clapboardTex(col = [216, 210, 190]) {   // 护墙板外墙：20 cm 一条
  const W = 256, c = canvas(W), g = c.getContext('2d'), hc = canvas(W), hg = hc.getContext('2d');
  for (let y = 0; y < W; y += 32) {
    const v = (rnd() - 0.5) * 8; const gr = g.createLinearGradient(0, y, 0, y + 32);
    gr.addColorStop(0, `rgb(${col.map(k => k + v - 26)})`); gr.addColorStop(0.18, `rgb(${col.map(k => k + v)})`); gr.addColorStop(1, `rgb(${col.map(k => k + v - 8)})`);
    g.fillStyle = gr; g.fillRect(0, y, W, 32);
    const hgr = hg.createLinearGradient(0, y, 0, y + 32); hgr.addColorStop(0, '#303030'); hgr.addColorStop(0.15, '#d0d0d0'); hgr.addColorStop(1, '#a0a0a0'); hg.fillStyle = hgr; hg.fillRect(0, y, W, 32);
  }
  grime(g, W, W, 0.12);
  return { map: tex(c), normalMap: tex(normalFrom(hc, 3), [1, 1], false) };
}
function shingleTex() {
  const W = 256, c = canvas(W), g = c.getContext('2d');
  g.fillStyle = '#2f2b28'; g.fillRect(0, 0, W, W);
  for (let y = 0; y < W; y += 16) for (let x = (y / 16 % 2) * 16; x < W + 32; x += 32) { const v = 38 + rnd() * 22; g.fillStyle = `rgb(${v},${v - 4},${v - 8})`; g.fillRect(x - 15, y, 30, 15); }
  return tex(c);
}
function grassTex() {
  const W = 256, c = canvas(W), g = c.getContext('2d');
  g.fillStyle = '#2d3a22'; g.fillRect(0, 0, W, W);
  for (let i = 0; i < 9000; i++) { g.fillStyle = rnd() < 0.5 ? `rgba(20,30,14,${0.5 * rnd()})` : `rgba(80,96,50,${0.35 * rnd()})`; g.fillRect(rnd() * W, rnd() * W, 1, 2 + rnd() * 4); }
  return tex(c);
}
function leavesTex() {             // 林地：湿落叶 + 泥
  const W = 512, c = canvas(W), g = c.getContext('2d');
  g.fillStyle = '#2a2017'; g.fillRect(0, 0, W, W);
  for (let i = 0; i < 2600; i++) { const x = rnd() * W, y = rnd() * W, r = 3 + rnd() * 7, a = rnd() * TAU; const k = rnd(); g.fillStyle = k < 0.35 ? `rgba(120,70,30,${0.5 + rnd() * 0.4})` : k < 0.7 ? `rgba(80,52,26,${0.5 + rnd() * 0.4})` : `rgba(150,110,50,${0.35 + rnd() * 0.3})`; g.beginPath(); g.ellipse(x, y, r, r * 0.45, a, 0, TAU); g.fill(); }
  for (let i = 0; i < 40; i++) { const x = rnd() * W, y = rnd() * W, r = 20 + rnd() * 50, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(15,12,8,.55)'); gr.addColorStop(1, 'rgba(15,12,8,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, W); }
  return tex(c);
}
function gravelTex() {
  const W = 256, c = canvas(W), g = c.getContext('2d');
  g.fillStyle = '#4a4540'; g.fillRect(0, 0, W, W);
  for (let i = 0; i < 6000; i++) { const v = 50 + rnd() * 90; g.fillStyle = `rgba(${v},${v - 4},${v - 10},.8)`; g.beginPath(); g.arc(rnd() * W, rnd() * W, 0.6 + rnd() * 2, 0, TAU); g.fill(); }
  grime(g, W, W, 0.2);
  return tex(c);
}
function plaidTex() {              // 格子沙发布
  const W = 128, c = canvas(W), g = c.getContext('2d');
  g.fillStyle = '#6b4a2b'; g.fillRect(0, 0, W, W);
  for (const [o, w, col] of [[0, 18, 'rgba(160,110,50,.6)'], [40, 6, 'rgba(40,60,40,.7)'], [70, 24, 'rgba(120,40,30,.5)'], [104, 4, 'rgba(230,200,140,.6)']]) { g.fillStyle = col; g.fillRect(o, 0, w, W); g.fillRect(0, o, W, w); }
  speckle(g, W, W, 1500, 0.2, '20,10,5', 0.8);
  return tex(c);
}
function dndMapTex() {             // 方格纸上的地下城：墨线房间、火把、纸门
  const W = 512, H = 384, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#ece3c8'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(90,120,150,.35)'; g.lineWidth = 1;
  for (let x = 0; x < W; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0; y < H; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.strokeStyle = '#2a2420'; g.lineWidth = 4; g.fillStyle = 'rgba(70,60,50,.18)';
  for (const [x, y, w, h] of [[32, 48, 128, 96], [208, 32, 96, 64], [208, 160, 160, 112], [400, 64, 80, 192], [64, 224, 96, 112]]) { g.fillRect(x, y, w, h); g.strokeRect(x, y, w, h); }
  g.lineWidth = 3; for (const [a, b, d, e] of [[160, 96, 208, 64], [256, 96, 256, 160], [368, 208, 400, 208], [112, 144, 112, 224]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(d, e); g.stroke(); }
  g.fillStyle = '#b8401c'; for (const [x, y] of [[48, 64], [288, 48], [224, 176], [464, 80], [352, 256]]) { g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill(); }
  g.fillStyle = '#2a2420'; g.font = 'italic 16px serif'; g.fillText('the Lost Halls', 220, 300); g.fillText('exit', 430, 270);
  grime(g, W, H, 0.1);
  return tex(c);
}
function decalTex(draw, w = 128, h = 128) { const c = canvas(w, h), g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

// ---------------------------------------------------------------- 公共小零件
function mats() {
  const M = {};
  M.white = new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.7 });
  M.trim = new THREE.MeshStandardMaterial({ color: 0xf0ece0, roughness: 0.5 });
  M.dark = new THREE.MeshStandardMaterial({ color: 0x202020, roughness: 0.6 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0x8d9290, roughness: 0.35, metalness: 0.85 });
  M.chrome = new THREE.MeshStandardMaterial({ color: 0xd8dcdc, roughness: 0.15, metalness: 1 });
  M.rubber = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.85 });
  M.wood = new THREE.MeshStandardMaterial({ color: 0x6a4428, roughness: 0.6 });
  M.woodLight = new THREE.MeshStandardMaterial({ color: 0xa07448, roughness: 0.55 });
  M.glassDark = new THREE.MeshStandardMaterial({ color: 0x06090b, roughness: 0.05, metalness: 0.4, envMapIntensity: 1.5 });
  M.paper = new THREE.MeshStandardMaterial({ color: 0xefe9d8, roughness: 0.95 });
  M.concrete = (() => { const ct = concreteTextures([120, 118, 112]); return new THREE.MeshStandardMaterial({ map: ct.map, normalMap: ct.normalMap, roughness: 0.88 }); })();
  return M;
}
// 两点之间的圆管（单车车架、栏杆、电线）
function tube(a, b, r, mat, seg = 8) {
  const d = b.clone().sub(a), L = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, seg), mat);
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize());
  m.castShadow = true; m.receiveShadow = true; return m;
}
function gable(w, d, h, mat) {   // 人字屋顶：宽 w（x）、深 d（z）、高 h
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.lineTo(-w / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
}
function uvScale(g, sx, sy) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy); return g; }

// 单车：前 +z，后轮 z = −0.48，前轮 z = +0.50，轮径 0.31（24 寸）
export function makeBike(color = 0xb02a20, opts = {}) {
  const g = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.35 });
  const M = { steel: new THREE.MeshStandardMaterial({ color: 0xb8bcbc, roughness: 0.25, metalness: 0.9 }), rubber: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 }), seat: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 }) };
  const R = 0.31, rear = V3(0, R, -0.48), bb = V3(0, 0.3, -0.06), seatTop = V3(0, 0.74, -0.24), head = V3(0, 0.72, 0.36), headLow = V3(0, 0.6, 0.4);
  for (const [a, b, r] of [[bb, seatTop, 0.017], [seatTop.clone().add(V3(0, -0.05, 0.02)), head, 0.016], [bb, headLow, 0.019], [bb, rear, 0.012], [seatTop.clone().add(V3(0, -0.06, 0)), rear, 0.011]]) {
    for (const s of (a === bb && b === rear) || (b === rear && a !== bb) ? [-0.045, 0.045] : [0]) { const t = tube(a.clone().setX(s), b.clone().setX(s), r, frame); g.add(t); }
  }
  // 车轮：轮胎 + 轮圈 + 辐条
  const wheel = () => {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.TorusGeometry(R - 0.02, 0.022, 8, 32), M.rubber); tire.rotation.y = Math.PI / 2; tire.castShadow = true; w.add(tire);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R - 0.045, 0.008, 6, 32), M.steel); rim.rotation.y = Math.PI / 2; w.add(rim);
    const sp = []; for (let i = 0; i < 28; i++) { const a = i / 28 * TAU, s = (i % 2 ? 1 : -1) * 0.018; sp.push(0, 0, 0, s, Math.sin(a) * (R - 0.05), Math.cos(a) * (R - 0.05)); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    w.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0x9ca0a0 })));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 10), M.steel); hub.rotation.z = Math.PI / 2; w.add(hub);
    return w;
  };
  const wr = wheel(); wr.position.copy(rear); g.add(wr);
  // 前叉 + 前轮 + 车把（一起绕车头管转）
  const fork = new THREE.Group(); fork.position.copy(head); g.add(fork);
  const wf = wheel(); wf.position.set(0, R - head.y, 0.5 - head.z); fork.add(wf);
  for (const s of [-0.04, 0.04]) fork.add(tube(V3(s, 0, 0), V3(s, R - head.y, 0.5 - head.z), 0.011, M.steel));
  fork.add(tube(V3(0, 0, 0), V3(0, 0.16, -0.04), 0.014, M.steel));
  const bars = new THREE.Group(); bars.position.set(0, 0.16, -0.04); fork.add(bars);
  bars.add(tube(V3(-0.27, 0.05, -0.06), V3(0.27, 0.05, -0.06), 0.011, M.steel));
  for (const s of [-1, 1]) { bars.add(tube(V3(s * 0.08, 0, 0), V3(s * 0.2, 0.05, -0.06), 0.011, M.steel)); const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.1, 8), M.rubber); grip.rotation.z = Math.PI / 2; grip.position.set(s * 0.3, 0.05, -0.06); bars.add(grip); }
  // 车铃（威尔的缠着黄胶带）
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.022, 14), opts.tape ? new THREE.MeshStandardMaterial({ color: 0xe7c62a, roughness: 0.5 }) : M.steel); bell.position.set(-0.17, 0.08, -0.06); bars.add(bell);
  // 车头灯
  const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.07, 12), new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.3, metalness: 0.8 })); lampBody.rotation.x = Math.PI / 2; lampBody.position.set(0, -0.04, 0.08); fork.add(lampBody);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.032, 14), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xfff1d0, emissiveIntensity: 0 })); lens.position.set(0, -0.04, 0.116); fork.add(lens);
  // 车座、曲柄、脚踏、后反光片
  const seat = new THREE.Mesh(roundedBox(0.13, 0.05, 0.26, 0.02), M.seat); seat.position.copy(seatTop).add(V3(0, 0.03, -0.02)); g.add(seat);
  const seatPt = new THREE.Object3D(); seatPt.position.copy(seatTop).add(V3(0, 0.06, 0)); g.add(seatPt);
  const crank = new THREE.Group(); crank.position.copy(bb); g.add(crank);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.008, 20), M.steel); ring.rotation.z = Math.PI / 2; ring.position.x = 0.05; crank.add(ring);
  for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.15, 0.025), M.steel); arm.position.set(s * 0.07, s * 0.075, 0); crank.add(arm); const ped = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.05), M.rubber); ped.position.set(s * 0.11, s * 0.15, 0); crank.add(ped); }
  const refl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.01), new THREE.MeshStandardMaterial({ color: 0x700000, emissive: 0xff2200, emissiveIntensity: 0.25, roughness: 0.2 })); refl.position.set(0, 0.62, -0.56); g.add(refl);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData = { wheels: [wr, wf], crank, fork, seat: seatPt, lens, lampPos: lens, wheelR: R, reflector: refl, bell, riderYaw: 0, riderDrop: 0.8 };
  return g;
}

// 霍金斯警局的雪佛兰 K5 Blazer：下半截棕色、白顶、顶上警灯
export function makePoliceCar() {
  const g = new THREE.Group();
  const brown = new THREE.MeshStandardMaterial({ color: 0x5b3d25, roughness: 0.35, metalness: 0.35, envMapIntensity: 1.2 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xe8e3d4, roughness: 0.3, metalness: 0.25, envMapIntensity: 1.2 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a0e10, roughness: 0.05, metalness: 0.6, envMapIntensity: 1.8 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xcfd4d4, roughness: 0.15, metalness: 1 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.9 });
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  add(roundedBox(1.98, 0.78, 4.6, 0.08), brown, 0, 0.82, 0);
  add(roundedBox(1.9, 0.62, 2.6, 0.08), cream, 0, 1.5, -0.55);
  add(new THREE.BoxGeometry(1.86, 0.5, 0.04), glass, 0, 1.52, 0.76).rotation.x = -0.32;
  for (const s of [-1, 1]) { add(new THREE.BoxGeometry(0.03, 0.42, 2.3), glass, s * 0.955, 1.52, -0.55); }
  add(new THREE.BoxGeometry(1.7, 0.38, 0.04), glass, 0, 1.55, -1.86);
  add(roundedBox(2.04, 0.18, 0.18, 0.04), chrome, 0, 0.5, 2.34); add(roundedBox(2.04, 0.18, 0.18, 0.04), chrome, 0, 0.5, -2.34);
  add(new THREE.BoxGeometry(1.4, 0.3, 0.04), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4, metalness: 0.6 }), 0, 0.88, 2.31);
  const headM = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xfff1d6, emissiveIntensity: 0 }), tailM = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1a0a, emissiveIntensity: 0 });
  const heads = [-0.72, 0.72].map(x => add(new THREE.CircleGeometry(0.11, 16), headM, x, 0.9, 2.315));
  for (const x of [-0.85, 0.85]) add(new THREE.BoxGeometry(0.16, 0.26, 0.04), tailM, x, 0.88, -2.32);
  const bar = add(roundedBox(1.2, 0.12, 0.28, 0.04), new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.4 }), 0, 1.88, -0.2);
  const redM = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1010, emissiveIntensity: 0.15 }), bluM = new THREE.MeshStandardMaterial({ color: 0x000a40, emissive: 0x1030ff, emissiveIntensity: 0.15 });
  add(roundedBox(0.45, 0.1, 0.24, 0.03), redM, -0.34, 1.95, -0.2); add(roundedBox(0.45, 0.1, 0.24, 0.03), bluM, 0.34, 1.95, -0.2);
  for (const [x, z] of [[-0.88, 1.45], [0.88, 1.45], [-0.88, -1.45], [0.88, -1.45]]) { const w = add(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 20), tire, x, 0.4, z); w.rotation.z = Math.PI / 2; const hub = add(new THREE.CylinderGeometry(0.2, 0.2, 0.31, 14), chrome, x, 0.4, z); hub.rotation.z = Math.PI / 2; }
  const decal = signTexture([{ text: 'HAWKINS', font: 'bold 64px Arial' }, { text: 'POLICE', font: 'bold 54px Arial' }], { w: 512, h: 220, bg: '#e8e3d4', fg: '#3a2414', border: '#3a2414' });
  for (const s of [-1, 1]) { const d = add(new THREE.PlaneGeometry(0.9, 0.38), new THREE.MeshStandardMaterial({ map: decal, roughness: 0.4 }), s * 1.0, 0.9, 0.2); d.rotation.y = s * Math.PI / 2; }
  // 驾驶座车门（左，铰链在前）
  const door = new THREE.Group(); door.position.set(-0.995, 0, 0.62); g.add(door);
  const dp = new THREE.Mesh(roundedBox(0.06, 0.76, 1.2, 0.03), brown); dp.position.set(0, 0.84, -0.6); dp.castShadow = true; door.add(dp);
  const dw = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 1.1), glass); dw.position.set(0, 1.5, -0.6); door.add(dw);
  // 雨刮
  const wipers = [-0.4, 0.4].map(x => { const w = new THREE.Group(); w.position.set(x, 1.27, 0.86); g.add(w); const b = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.015, 0.02), tire); b.position.x = 0.27; w.add(b); w.rotation.x = -0.32; return w; });
  g.userData = { headM, tailM, heads, redM, bluM, door, wipers, seatL: V3(-0.42, 0.62, -0.05), front: V3(0, 0.9, 2.4) };
  return g;
}

// 五十年代起的郊区独栋：护墙板外墙、人字屋顶、白窗框、前门廊灯
function makeHouse(S, M, o) {
  const { x, z, rot = 0, w = 10, d = 8, h = 5.6, col = [216, 210, 190], lit = 0.5 } = o;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; S.scene.add(g);
  const cb = clapboardTex(col);
  const wallM = new THREE.MeshStandardMaterial({ map: cb.map, normalMap: cb.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.75 });
  if (o.eastDoor) {
    // 墙体分块搭（东墙留出地下室落地门的洞），不用整块盒子
    const t = 0.2, seg = (w2, h2, d2, px, py, pz) => { const m = new THREE.Mesh(uvScale(new THREE.BoxGeometry(w2, h2, d2), Math.max(w2, d2) / 1.6, h2 / 1.6), wallM); m.position.set(px, py, pz); m.castShadow = true; m.receiveShadow = true; g.add(m); };
    seg(w, h, t, 0, h / 2, d / 2 - t / 2); seg(w, h, t, 0, h / 2, -d / 2 + t / 2); seg(t, h, d, -w / 2 + t / 2, h / 2, 0);
    const [a, b] = o.eastDoor, ez0 = -d / 2, ez1 = d / 2;
    seg(t, h, a - ez0, w / 2 - t / 2, h / 2, (ez0 + a) / 2); seg(t, h, ez1 - b, w / 2 - t / 2, h / 2, (b + ez1) / 2); seg(t, h - 2.1, b - a, w / 2 - t / 2, 2.1 + (h - 2.1) / 2, (a + b) / 2);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), M.trim); lid.position.y = h - 0.1; g.add(lid);
  } else {
    const body = new THREE.Mesh(uvScale(new THREE.BoxGeometry(w, h, d), w / 1.6, h / 1.6), wallM); body.position.y = h / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
  }
  const roof = gable(w + 0.8, d + 0.9, 2.2, M.roof); roof.position.y = h; g.add(roof);
  // 窗：上下两层；一部分亮着（暖光），其余是黑玻璃
  const litM = new THREE.MeshStandardMaterial({ color: 0x1a120a, emissive: 0xffb466, emissiveIntensity: 1.1, roughness: 0.3 });
  const dimM = new THREE.MeshStandardMaterial({ color: 0x1a120a, emissive: 0x7a5530, emissiveIntensity: 0.35, roughness: 0.3 });
  for (const yy of [1.5, 4.0]) for (let k = 0; k < Math.floor(w / 2.6); k++) {
    const wx = -w / 2 + 1.4 + k * 2.6; if (yy < 2 && Math.abs(wx) < 1) continue;
    const r = rnd(); const win = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.25), r < lit * 0.6 ? litM : r < lit ? dimM : M.glassDark);
    win.position.set(wx, yy, d / 2 + 0.012); g.add(win);
    for (const [ww, hh, ox, oy] of [[1.16, 0.08, 0, 0.66], [1.16, 0.08, 0, -0.66], [0.08, 1.4, 0.58, 0], [0.08, 1.4, -0.58, 0], [0.05, 1.25, 0, 0]]) { const f = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, 0.06), M.trim); f.position.set(wx + ox, yy + oy, d / 2 + 0.02); g.add(f); }
  }
  // 前门 + 门廊顶 + 门廊灯
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.05, 0.06), new THREE.MeshStandardMaterial({ color: o.doorCol || 0x4a2a1c, roughness: 0.5 })); door.position.set(0, 1.03, d / 2 + 0.02); g.add(door);
  const porch = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.15, 1.6), M.trim); porch.position.set(0, 2.5, d / 2 + 0.8); porch.castShadow = true; g.add(porch);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.45, 0.12), M.trim); p.position.set(s * 1.2, 1.23, d / 2 + 1.5); g.add(p); }
  const step = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 1.6), M.concrete); step.position.set(0, 0.11, d / 2 + 0.8); step.receiveShadow = true; g.add(step);
  const lampM = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffc27a, emissiveIntensity: 3 });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), lampM); lamp.position.set(0.75, 2.1, d / 2 + 0.08); g.add(lamp);
  g.updateMatrixWorld(true);
  const lp = lamp.getWorldPosition(V3());
  if (o.porchLight !== false) S.outdoorFix.push({ pos: lp.clone().add(V3(0, -0.1, 0)).add(V3(Math.sin(rot), 0, Math.cos(rot)).multiplyScalar(0.4)), color: 0xffbf7a, I: o.porchI || 2.2 });
  // 碰撞（旋转后的包围盒）
  if (o.solid === false) return g;
  const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot)), hw = (w * c + d * s) / 2, hd = (w * s + d * c) / 2;
  S.solids.push([x - hw, z - hd, x + hw, z + hd]);
  return g;
}

function makeStreetLight(S, M, x, z, yaw, color = 0xd9e4ff, I = 22) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 7.2, 10), M.pole); pole.position.set(x, 3.6, z); pole.castShadow = true; S.scene.add(pole);
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const arm = tube(V3(x, 7.0, z), V3(x + fx * 1.8, 7.25, z + fz * 1.8), 0.05, M.pole); S.scene.add(arm);
  const head = new THREE.Mesh(roundedBox(0.55, 0.16, 0.3, 0.06), M.pole); head.position.set(x + fx * 2.0, 7.2, z + fz * 2.0); head.rotation.y = yaw + Math.PI / 2; S.scene.add(head);
  const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.2), new THREE.MeshStandardMaterial({ color: 0, emissive: color, emissiveIntensity: 5 })); lens.rotation.set(Math.PI / 2, 0, -yaw); lens.position.set(x + fx * 2.0, 7.11, z + fz * 2.0); S.scene.add(lens);
  S.solids.push([x - 0.16, z - 0.16, x + 0.16, z + 0.16]);
  const p = V3(x + fx * 2.0, 6.95, z + fz * 2.0);
  S.outdoorFix.push({ pos: p, color, I, angle: 0.95, penumbra: 0.6, keyGain: 1, spotUp: 0 });
  S.streetLights.push(p);
  return p;
}

// 林子：GLB 树按 12 m 格子分块实例化（远处整块隐藏）
function plantTrees(S, spots, done) {
  const loader = new GLTFLoader();
  const kinds = [...new Set(spots.map(s => s.f))];
  S.treeChunks = [];
  return Promise.all(kinds.map(f => loader.loadAsync(`./assets/trees/${f}.glb`).then(g => [f, g]).catch(() => [f, null]))).then(list => {
    const dummy = new THREE.Object3D(), CELL = 12;
    for (const [f, gltf] of list) {
      if (!gltf) continue;
      const mine = spots.filter(s => s.f === f); if (!mine.length) continue;
      gltf.scene.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(gltf.scene), mh = Math.max(0.01, bb.max.y - bb.min.y);
      const cells = new Map();
      mine.forEach((s, i) => { const k = Math.floor(s.x / CELL) + ',' + Math.floor(s.z / CELL); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([s, i]); });
      gltf.scene.traverse(o => {
        if (!o.isMesh) return;
        const mat0 = o.material;
        // 树叶：Lambert（便宜一半）、不接收阴影（双面 alpha 卡片层层叠叠，PCF 采样最费）；树干照旧
        const mat = mat0.alphaTest > 0 ? new THREE.MeshLambertMaterial({ map: mat0.map, color: mat0.color.clone().multiplyScalar(0.5), alphaTest: 0.5, side: THREE.DoubleSide }) : mat0.clone();
        if (mat0.alphaTest <= 0) mat.color.multiplyScalar(0.55);
        const geo = o.geometry.clone().applyMatrix4(o.matrixWorld); geo.translate(0, -bb.min.y, 0); geo.scale(1 / mh, 1 / mh, 1 / mh);
        for (const [key, list2] of cells) {
          const im = new THREE.InstancedMesh(geo, mat, list2.length);
          list2.forEach(([s, i], j) => { dummy.position.set(s.x, S.terrainY(s.x, s.z) - 0.05, s.z); dummy.rotation.set((rnd() - 0.5) * 0.06, s.r, (rnd() - 0.5) * 0.06); const w = s.h * (0.9 + ((i * 37) % 10) / 50); dummy.scale.set(w, s.h, w); dummy.updateMatrix(); im.setMatrixAt(j, dummy.matrix); });
          im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = !(mat0.alphaTest > 0);
          const [cx, cz] = key.split(',').map(Number); im.userData.cell = V3((cx + 0.5) * CELL, 0, (cz + 0.5) * CELL);
          S.scene.add(im); S.treeChunks.push(im);
        }
      });
    }
    if (done) done();
  });
}

// 雨（镜头周围 30 m 方盒里循环）
function makeRain(S, n = 2400) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 6), v = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (rnd() - 0.5) * 30, y = rnd() * 14 - 4, z = (rnd() - 0.5) * 30; p.set([x, y, z, x + 0.02, y - 0.32, z + 0.01], i * 6); v[i] = 9 + rnd() * 3; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x8a9aac, transparent: true, opacity: 0.14, depthWrite: false }));
  m.frustumCulled = false; S.scene.add(m);
  S.rain = m; S.rainV = v;
  S.updateRain = (dt, c) => {
    const rp = g.attributes.position;
    for (let i = 0; i < n; i++) {
      let y = rp.getY(i * 2) - v[i] * dt, x = rp.getX(i * 2), z = rp.getZ(i * 2);
      if (x - c.x > 15) x -= 30; if (x - c.x < -15) x += 30; if (z - c.z > 15) z -= 30; if (z - c.z < -15) z += 30;
      if (y < S.terrainY(x, z) || y < c.y - 6) y = c.y + 6 + rnd() * 6;
      rp.setXYZ(i * 2, x, y, z); rp.setXYZ(i * 2 + 1, x + 0.02, y - 0.32, z + 0.01);
    }
    rp.needsUpdate = true;
  };
}

function envs(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  roomEnv.traverse(o => { if (o.material) { const m = o.material; if (m.color) m.color.multiplyScalar(0.25); if (m.emissive) m.emissive.multiplyScalar(0.5); } });
  const envIn = pm.fromScene(roomEnv, 0.04).texture;
  const s = new THREE.Scene(), g = new THREE.SphereGeometry(10, 32, 16), col = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < g.attributes.position.count; i++) { const y = g.attributes.position.getY(i) / 10; const sky = [0.012, 0.015, 0.022], hor = [0.04, 0.03, 0.02], gnd = [0.004, 0.004, 0.004]; col.set(y > 0 ? sky.map((v, k) => v + (hor[k] - v) * Math.pow(1 - y, 4)) : gnd.map((v, k) => v + (hor[k] - v) * Math.pow(1 + y, 6)), i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const envOut = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  return { envIn, envOut };
}

// 室内房间（地板 / 天花 / 四面墙 + 门洞），墙用 Stage.wall（贴图 1.6 m 一张）
function room(S, x0, z0, x1, z1, h, M, holes = {}) {
  const fg = uvScale(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), (x1 - x0) / (M.floorRep || 1.2), (z1 - z0) / (M.floorRep || 1.2));
  const floor = new THREE.Mesh(fg, M.floor); floor.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); floor.receiveShadow = true; S.scene.add(floor);
  const cg = uvScale(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(Math.PI / 2), (x1 - x0) / 0.6, (z1 - z0) / 0.6);
  const ceil = new THREE.Mesh(cg, M.ceil); ceil.position.set((x0 + x1) / 2, h, (z0 + z1) / 2); S.scene.add(ceil);
  const W = (a, b, c, d, hole) => hole ? S.wallWithHole(a, b, c, d, hole[0], hole[1], hole[2] || 2.05, h, { mat: M.wall, noWainscot: true }) : S.wall(a, b, c, d, h, { mat: M.wall, noWainscot: true });
  W(x0, z0, x1, z0, holes.n); W(x1, z0, x1, z1, holes.e); W(x1, z1, x0, z1, holes.s); W(x0, z1, x0, z0, holes.w);
  // 踢脚线（没给材质时用深色乙烯 —— 以前落到 three 默认的白色不受光材质，看着像一圈荧光灯管）
  for (const [a, b, c, d] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) { const L = Math.hypot(c - a, d - b); const m = new THREE.Mesh(new THREE.BoxGeometry(L, 0.09, 0.02), M.base || M.trim || (S._baseM || (S._baseM = new THREE.MeshStandardMaterial({ color: 0x2c2a26, roughness: 0.6 })))); m.position.set((a + c) / 2, 0.045, (b + d) / 2); m.rotation.y = -Math.atan2(d - b, c - a); const nx = -(d - b) / L, nz = (c - a) / L; m.position.x += nx * 0.11; m.position.z += nz * 0.11; S.scene.add(m); }
}

// 一盏灯具（台灯 / 吊灯 / 灯泡）：发光的灯罩 + 灯位
function lampFixture(S, pos, o = {}) {
  const shadeM = new THREE.MeshStandardMaterial({ color: o.shadeCol || 0x2a2018, emissive: o.color || 0xffc98a, emissiveIntensity: 1, roughness: 0.8, side: THREE.DoubleSide });
  let lens;
  if (o.kind === 'bulb') { lens = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), shadeM); lens.position.copy(pos); S.scene.add(lens); }
  else if (o.kind === 'pendant') {
    lens = new THREE.Mesh(new THREE.ConeGeometry(o.r || 0.28, 0.24, 20, 1, true), shadeM); lens.position.copy(pos); S.scene.add(lens);
    S.scene.add(tube(pos.clone().add(V3(0, 0.12, 0)), V3(pos.x, o.ceil || 2.35, pos.z), 0.006, o.cordM || new THREE.MeshStandardMaterial({ color: 0x111111 })));
  } else {   // 台灯：底座 + 灯杆 + 布灯罩
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.04, 16), o.baseM || new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.4, metalness: 0.4 })); base.position.copy(pos).add(V3(0, -0.42, 0)); S.scene.add(base);
    S.scene.add(tube(pos.clone().add(V3(0, -0.4, 0)), pos.clone().add(V3(0, -0.05, 0)), 0.012, base.material));
    lens = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 0.24, 20, 1, true), shadeM); lens.position.copy(pos); S.scene.add(lens);
  }
  lens.castShadow = false;
  const f = { pos: pos.clone().add(V3(0, o.kind === 'pendant' ? -0.1 : 0, 0)), color: o.color || 0xffc98a, I: o.I || 1.5, power: 1, lens, lensE: o.lensE ?? 2.2, r: 0.08, zone: o.zone, flicker: o.flicker, angle: o.angle, spotUp: o.spotUp ?? 0.02, dir: o.dir };
  S.fixtures.push(f);
  return f;
}

// =====================================================================
//  镇子 + 林道（m01 的户外 + 惠勒家地下室；m04 / m05 的雨夜林道）
// =====================================================================
export const TOWN = {
  wheeler: { x: 0, z: 0 }, streetZ: 18, cornerX: 112, roadX: 115, forkZ: -60, signX: 111.6,
  mirkStart: -62, mirkEnd: -230, ditchX: 119.4, bikeAt: { x: 119.6, z: -112 }, carAt: { x: 112.9, z: -70 },
  treeAt: { x: 151, z: -129 }, printsEnd: { x: 147.6, z: -127.2 },
  basement: { x0: -4, x1: 4, z0: -3.4, z1: 3.4, h: 2.35 },
  byers: { x: 168, z: -232 },
};

export function buildTown(renderer, opt = {}) {
  seed = 61183;
  const S = new Stage(renderer);
  const scene = S.scene;
  const rainy = !!opt.rain;
  scene.background = new THREE.Color(0x030405);
  scene.fog = new THREE.FogExp2(0x0a1016, 0.03);
  S.outdoorFix = []; S.streetLights = [];
  const E = envs(renderer); S.envIn = E.envIn; S.envOut = E.envOut; scene.environment = E.envOut;
  const M = mats(); S.M = M;
  M.roof = new THREE.MeshStandardMaterial({ map: shingleTex(), roughness: 0.85 });
  M.pole = new THREE.MeshStandardMaterial({ color: 0x5f625e, roughness: 0.6, metalness: 0.5 });
  const T = TOWN, B = T.basement;

  // ---------------------------------------------------------------- 地形
  const RX = T.roadX;
  function terrainY(x, z) {
    let y = 0;
    if (z < -40) {                                                       // 林区：缓坡 + 起伏
      const k = THREE.MathUtils.smoothstep(-z, 40, 80);
      y += k * ((Math.sin(x * 0.07) * Math.cos(z * 0.05) + Math.sin(x * 0.023 + z * 0.031)) * 0.9 + Math.sin(x * 0.31 + z * 0.17) * 0.12);
      // 林道路面压平
      const dr = Math.abs(x - RX); y = THREE.MathUtils.lerp(y, y * 0.15, 1 - THREE.MathUtils.smoothstep(dr, 3.2, 7));
      // 东侧排水沟（z < −64）
      if (z < -64) { const dd = x - T.ditchX; y -= 0.95 * Math.max(0, 1 - (dd * dd) / 2.1) * THREE.MathUtils.smoothstep(-z, 64, 70); }
    }
    return y;
  }
  S.terrainY = terrainY;
  S.groundY = (x, z) => (x > B.x0 && x < B.x1 && z > B.z0 && z < B.z1) ? 0 : terrainY(x, z);

  const GX0 = -30, GX1 = 230, GZ0 = -250, GZ1 = 60;
  const gw = GX1 - GX0, gd = GZ1 - GZ0, seg = [260, 310];
  const gGeo = new THREE.PlaneGeometry(gw, gd, seg[0], seg[1]); gGeo.rotateX(-Math.PI / 2);
  const gp = gGeo.attributes.position, gcol = new Float32Array(gp.count * 3);
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i) + (GX0 + GX1) / 2, z = gp.getZ(i) + (GZ0 + GZ1) / 2;
    gp.setXYZ(i, x, terrainY(x, z) - 0.01, z);
    const forest = THREE.MathUtils.smoothstep(-z, 30, 55), n = 0.8 + 0.4 * (Math.sin(x * 1.3 + z * 0.7) * Math.sin(x * 0.4 - z * 1.1) * 0.5 + 0.5);
    const c = [0.36 + forest * 0.2, 0.42 - forest * 0.02, 0.27 - forest * 0.05].map(v => v * n);
    gcol.set(c, i * 3);
  }
  gGeo.setAttribute('color', new THREE.BufferAttribute(gcol, 3)); gGeo.computeVertexNormals();
  const guv = gGeo.attributes.uv; for (let i = 0; i < guv.count; i++) guv.setXY(i, guv.getX(i) * gw / 5, guv.getY(i) * gd / 5);
  const ground = new THREE.Mesh(gGeo, new THREE.MeshStandardMaterial({ map: leavesTex(), vertexColors: true, roughness: rainy ? 0.45 : 0.9, envMapIntensity: rainy ? 0.6 : 0.2 }));
  ground.receiveShadow = true; scene.add(ground);
  // 草坪（镇区）
  const lawn = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(150, 75).rotateX(-Math.PI / 2), 50, 25), new THREE.MeshStandardMaterial({ map: grassTex(), roughness: 0.9, color: 0xb0b8a0 }));
  lawn.position.set(45, 0.004, 15); lawn.receiveShadow = true; scene.add(lawn);

  // ---------------------------------------------------------------- 路
  const asp = asphaltTexture();
  const roadM = new THREE.MeshStandardMaterial({ map: asp, roughness: rainy ? 0.16 : 0.55, color: 0x8e8e8e, envMapIntensity: rainy ? 1.4 : 0.5 });
  const street = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(150, 7).rotateX(-Math.PI / 2), 150 / 7, 1), roadM); street.position.set(45, 0.02, T.streetZ); street.receiveShadow = true; scene.add(street);
  const county = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(6, 90).rotateX(-Math.PI / 2), 1, 15), roadM); county.position.set(RX, 0.021, (T.streetZ + 3.5 + T.forkZ) / 2); county.rotation.y = 0; county.receiveShadow = true; scene.add(county);
  for (const zz of [T.streetZ - 4.6, T.streetZ + 4.6]) { const sw = new THREE.Mesh(uvScale(new THREE.BoxGeometry(150, 0.12, 1.6), 75, 1), M.concrete); sw.position.set(45, 0.06, zz); sw.receiveShadow = true; scene.add(sw); }
  // 往东的县道分支（岔口右边，麦克不走这条）
  const east = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(110, 6).rotateX(-Math.PI / 2), 18, 1), roadM); east.position.set(RX + 58, 0.02, T.forkZ); scene.add(east);
  // 米尔克伍德林道：碎石 + 旧沥青，起伏贴地
  {
    const L = T.mirkStart - T.mirkEnd, segs = 120, w = 4.6;
    const geo = new THREE.PlaneGeometry(w, L, 4, segs); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) + RX, z = p.getZ(i) + (T.mirkStart + T.mirkEnd) / 2; p.setXYZ(i, x, terrainY(x, z) + 0.03, z); }
    geo.computeVertexNormals(); uvScale(geo, 1, L / 5);
    const mirk = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: gravelTex(), roughness: rainy ? 0.35 : 0.85, color: 0x8a847a, envMapIntensity: rainy ? 0.9 : 0.3 }));
    mirk.receiveShadow = true; scene.add(mirk);
  }

  // ---------------------------------------------------------------- 房子（街两侧）
  const houseCols = [[216, 210, 190], [180, 190, 196], [200, 178, 150], [170, 176, 150], [206, 196, 168], [188, 160, 140]];
  // 惠勒家：两层半，米黄色；东墙 x = 4.1 正好贴着地下室，落地门开在那里（z ∈ [−0.2, 0.85]）
  makeHouse(S, M, { x: -1.9, z: -1.2, w: 12, d: 9.8, h: 6.2, col: [210, 196, 160], lit: 0.7, rot: 0, porchI: 2.6, doorCol: 0x6b2a1e, porchLight: true, eastDoor: [1.0, 2.05], solid: false });
  S.solids.push([-7.9, -6.1, -4.0, 3.7], [-4.0, -6.1, 4.1, -3.4], [-4.0, 3.4, 4.1, 3.7], [4.0, -6.1, 4.25, -0.25], [4.0, 0.9, 4.25, 3.7]);
  for (let i = 1; i < 6; i++) makeHouse(S, M, { x: i * 21 + (rnd() - 0.5) * 3, z: -1 + (rnd() - 0.5) * 2, w: 9 + rnd() * 3, d: 8, h: 5.4 + rnd() * 0.8, col: houseCols[i % 6], lit: 0.25 + rnd() * 0.5 });
  for (let i = 0; i < 6; i++) makeHouse(S, M, { x: i * 21 + 8 + (rnd() - 0.5) * 3, z: 36 + (rnd() - 0.5) * 2, rot: Math.PI, w: 9 + rnd() * 3, d: 8, h: 5.4 + rnd() * 0.8, col: houseCols[(i + 3) % 6], lit: 0.2 + rnd() * 0.5 });
  // 惠勒家侧院的车道（地下室落地门出来是这里）
  const drive = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(3.2, 14).rotateX(-Math.PI / 2), 2, 9), M.concrete); drive.position.set(7.6, 0.03, 9); drive.receiveShadow = true; scene.add(drive);
  // 路灯：街上隔 30 m 一盏（汞灯偏冷），街角一盏钠灯（暖），县道上两盏
  for (let x = 14; x < 110; x += 30) makeStreetLight(S, M, x, T.streetZ + 5.3, Math.PI, 0xcfdcf0, 20);
  makeStreetLight(S, M, T.cornerX - 2.2, T.streetZ - 5.0, Math.PI / 2, 0xffb466, 26);
  makeStreetLight(S, M, RX + 4.1, -22, -Math.PI / 2, 0xffb466, 20);
  makeStreetLight(S, M, RX - 4.0, T.forkZ + 3, Math.PI / 2, 0xffb466, 22);
  // 邮箱、街边停的车、栅栏
  for (let i = 0; i < 6; i++) { const x = i * 21 + 3; const mb = new THREE.Mesh(roundedBox(0.22, 0.25, 0.45, 0.05), M.dark); mb.position.set(x, 1.05, T.streetZ - 4.4); scene.add(mb); const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1, 0.08), M.wood); post.position.set(x, 0.5, T.streetZ - 4.4); scene.add(post); }
  for (const [x, z, c] of [[36, 22.3, 0x5a6a7a], [78, 13.6, 0x7a3a2a], [94, 22.4, 0x6c6a4a]]) {
    const car = new THREE.Group(); car.position.set(x, 0, z); car.rotation.y = Math.PI / 2; scene.add(car);
    const pm = new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.4, envMapIntensity: 1.2 });
    const b1 = new THREE.Mesh(roundedBox(1.85, 0.7, 4.8, 0.1), pm); b1.position.y = 0.6; car.add(b1);
    const b2 = new THREE.Mesh(roundedBox(1.7, 0.55, 2.4, 0.12), pm); b2.position.set(0, 1.2, -0.2); car.add(b2);
    const gl = new THREE.Mesh(roundedBox(1.72, 0.42, 2.2, 0.1), M.glassDark); gl.position.set(0, 1.22, -0.2); car.add(gl);
    for (const [wx, wz] of [[-0.85, 1.5], [0.85, 1.5], [-0.85, -1.5], [0.85, -1.5]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 16), M.rubber); w.rotation.z = Math.PI / 2; w.position.set(wx, 0.34, wz); car.add(w); }
    car.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    S.solids.push([x - 2.4, z - 0.95, x + 2.4, z + 0.95]);
  }
  // 白底数字牌（岔口西侧）
  const signM = new THREE.MeshStandardMaterial({ map: signTexture([{ text: '4', font: 'bold 120px Arial' }, { text: 'MIRKWOOD', font: 'bold 54px Arial' }], { w: 360, h: 300, bg: '#efece2', fg: '#151515', border: '#151515' }), roughness: 0.5 });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.52), signM); sign.position.set(T.signX, 2.0, T.forkZ - 0.5); sign.rotation.y = Math.PI / 2 - 0.25; scene.add(sign);
  const sback = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.54, 0.02), M.steel); sback.position.copy(sign.position); sback.rotation.copy(sign.rotation); sback.translateZ(-0.012); scene.add(sback);
  const spost = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.1, 0.06), M.steel); spost.position.set(T.signX, 1.05, T.forkZ - 0.5); spost.castShadow = true; scene.add(spost);
  S.sign = sign; S.solids.push([T.signX - 0.1, T.forkZ - 0.6, T.signX + 0.1, T.forkZ - 0.4]);
  // 林道口的护栏桩
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.8, 0.14), new THREE.MeshStandardMaterial({ color: 0xd8d4c6, roughness: 0.6 })); p.position.set(RX + s * 3.4, terrainY(RX + s * 3.4, T.mirkStart - k * 2.6) + 0.4, T.mirkStart - k * 2.6); p.castShadow = true; scene.add(p); }

  // ---------------------------------------------------------------- 树
  const spots = [];
  const roadClear = (x, z) => {
    if (z > -40) return false;
    if (Math.abs(x - RX) < 5.8 && z < -50) return true;
    if (Math.abs(z - T.forkZ) < 5 && x > RX - 6) return true;                                 // 东去县道
    if (Math.hypot(x - T.treeAt.x, z - T.treeAt.z) < 3.8) return true;
    // m04 → m05 鞋印那条线
    const t = clamp01(((x - T.bikeAt.x) * (T.printsEnd.x - T.bikeAt.x) + (z - T.bikeAt.z) * (T.printsEnd.z - T.bikeAt.z)) / ((T.printsEnd.x - T.bikeAt.x) ** 2 + (T.printsEnd.z - T.bikeAt.z) ** 2));
    const px = T.bikeAt.x + (T.printsEnd.x - T.bikeAt.x) * t, pz = T.bikeAt.z + (T.printsEnd.z - T.bikeAt.z) * t;
    return Math.hypot(x - px, z - pz) < 2.4;
  };
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  for (let i = 0; i < 1300; i++) {
    const x = 55 + rnd() * 170, z = -44 - rnd() * 200;
    if (roadClear(x, z)) continue;
    const k = rnd(); const f = k < 0.36 ? 'fir_medium' : k < 0.58 ? 'pine_tall' : k < 0.74 ? 'oak_medium' : k < 0.84 ? 'elm_medium' : k < 0.93 ? 'shrub_bush' : 'fir_sapling';
    const h = f === 'shrub_bush' ? 0.8 + rnd() : f === 'fir_sapling' ? 1 + rnd() * 1.5 : f.startsWith('oak') || f === 'elm_medium' ? 8 + rnd() * 6 : 10 + rnd() * 10;
    spots.push({ f, x, z, r: rnd() * TAU, h });
  }
  // 镇区：院子里的橡树、白桦
  for (let i = 0; i < 26; i++) { const x = -10 + rnd() * 120, z = rnd() < 0.5 ? 8 + rnd() * 4 : 27 + rnd() * 3; if (Math.abs(x - 7.6) < 3 && z < 17) continue; spots.push({ f: rnd() < 0.5 ? 'oak_medium' : 'elm_medium', x, z, r: rnd() * TAU, h: 9 + rnd() * 5 }); }
  for (const s of spots) if (s.f !== 'shrub_bush' && s.f !== 'fir_sapling') S.solids.push([s.x - 0.32, s.z - 0.32, s.x + 0.32, s.z + 0.32]);
  // 刮痕树（m05）：粗橡树干，四道平行的新刮痕，最高快两米
  {
    const tx = T.treeAt.x, tz = T.treeAt.z, ty = terrainY(tx, tz);
    // 树皮：Poly Haven 照片扫描的橡树皮（CC0），带法线和粗糙度
    const tl = new THREE.TextureLoader(), BT = './assets/textures/bark_brown_02_';
    const bt = (n, srgb) => { const t = tl.load(BT + n + '_1k.jpg'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 6); t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const barkM = new THREE.MeshStandardMaterial({ map: bt('diffuse', true), normalMap: bt('nor_gl'), roughnessMap: bt('rough'), normalScale: new THREE.Vector2(1.4, 1.4), color: 0x8a7a6a });
    const trunkG = new THREE.CylinderGeometry(0.42, 0.62, 9, 28, 12); const tp = trunkG.attributes.position;
    for (let i = 0; i < tp.count; i++) { const a = Math.atan2(tp.getZ(i), tp.getX(i)), r = Math.hypot(tp.getX(i), tp.getZ(i)), y = tp.getY(i), k = 1 + Math.sin(a * 5 + y) * 0.05 + Math.sin(a * 11 + y * 2.3) * 0.02 + (y < -3.8 ? (-3.8 - y) * 0.35 * (0.6 + 0.4 * Math.sin(a * 4)) : 0); tp.setX(i, Math.cos(a) * r * k); tp.setZ(i, Math.sin(a) * r * k); }
    trunkG.computeVertexNormals();
    const trunk = new THREE.Mesh(trunkG, barkM); trunk.position.set(tx, ty + 4.3, tz); trunk.castShadow = true; trunk.receiveShadow = true; scene.add(trunk);
    S.solids.push([tx - 0.62, tz - 0.62, tx + 0.62, tz + 0.62]);
    // 刮痕：朝向林道这面（−x 方向），四道，带木屑
    const scarT = decalTex((g, w, h) => { g.clearRect(0, 0, w, h); for (let k = 0; k < 4; k++) { const x = 18 + k * 28; const gr = g.createLinearGradient(x, 0, x + 10, 0); gr.addColorStop(0, 'rgba(60,40,20,0)'); gr.addColorStop(0.3, 'rgba(220,190,140,1)'); gr.addColorStop(0.7, 'rgba(200,160,110,1)'); gr.addColorStop(1, 'rgba(60,40,20,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(x + 4, 6 + k * 3); g.quadraticCurveTo(x - 3, h * 0.5, x + 2, h - 10 + k * 2); g.lineTo(x + 10, h - 14); g.quadraticCurveTo(x + 5, h * 0.5, x + 12, 8 + k * 3); g.fill(); } }, 128, 256);
    const scar = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.85), new THREE.MeshStandardMaterial({ map: scarT, transparent: true, alphaTest: 0.1, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
    const face = V3(-1, 0, 0.25).normalize();
    scar.position.set(tx + face.x * 0.5, ty + 1.52, tz + face.z * 0.5); scar.lookAt(scar.position.clone().add(face)); scene.add(scar);
    S.scar = scar; S.scarTree = trunk;
    // 树身上搜救标尺的位置
    S.treeFace = face;
  }
  S.ready = plantTrees(S, spots);

  // ---------------------------------------------------------------- 惠勒家地下室（x[−4,4] z[−3.4,3.4]，东墙落地门通侧院）
  const wp = woodPanelTex(); wp.map.repeat.set(1, 1);
  const IM = {
    wall: new THREE.MeshStandardMaterial({ map: wp.map, normalMap: wp.normalMap, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.5, envMapIntensity: 0.8 }),
    floor: new THREE.MeshStandardMaterial({ map: carpetTex(), roughness: 1, color: 0xc0a080 }), floorRep: 1.5,
    ceil: new THREE.MeshStandardMaterial({ map: (() => { const c = canvas(128), g = c.getContext('2d'); g.fillStyle = '#d8d2c2'; g.fillRect(0, 0, 128, 128); speckle(g, 128, 128, 900, 0.3, '110,100,90', 1); g.fillStyle = '#9a948a'; g.fillRect(0, 0, 128, 3); g.fillRect(0, 0, 3, 128); return tex(c); })(), roughness: 0.95 }),
    base: new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.6 }),
  };
  room(S, B.x0, B.z0, B.x1, B.z1, B.h, IM, { e: [3.2, 4.25, 2.05] });
  // 楼梯口：天花上开的黑洞（楼梯往上通一楼）
  { const hole = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.4).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x050403 })); hole.position.set(2.4, B.h - 0.005, -2.6); scene.add(hole); }
  // 落地门（东墙 z ∈ [−0.2, 0.85]）：木门框 + 上半截玻璃，向外开
  const doorPivot = new THREE.Group(); doorPivot.position.set(B.x1, 0, -0.2); scene.add(doorPivot);
  const dpan = new THREE.Mesh(roundedBox(0.05, 2.0, 1.02, 0.01), new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 0.5 })); dpan.position.set(0.03, 1.0, 0.52); dpan.castShadow = true; doorPivot.add(dpan);
  const dgl = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.8), M.glassDark); dgl.position.set(0.06, 1.45, 0.52); dgl.rotation.y = Math.PI / 2; doorPivot.add(dgl);
  S.basementDoor = doorPivot; doorPivot.userData.dyn = true;
  // 北墙楼梯（x ∈ [1.8, 3.0]，往上通一楼）：踏步 + 扶手 + 顶上的门
  for (let k = 0; k < 11; k++) { const st = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 0.27), M.woodLight); st.position.set(2.4, 0.2 + k * 0.2, -0.6 - k * 0.25); st.castShadow = true; scene.add(st); const rz = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.2, 0.02), M.wood); rz.position.set(2.4, 0.1 + k * 0.2, -0.47 - k * 0.25); scene.add(rz); }
  const strG = new THREE.BoxGeometry(0.05, 0.25, 3.2); const stringer = new THREE.Mesh(strG, M.wood); stringer.position.set(1.8, 1.2, -1.85); stringer.rotation.x = Math.atan2(2.2, 2.75); scene.add(stringer);
  for (let k = 0; k < 6; k++) { const bal = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.85, 0.03), M.woodLight); bal.position.set(1.82, 0.65 + k * 0.4, -0.75 - k * 0.5); scene.add(bal); }
  scene.add(tube(V3(1.82, 1.1, -0.6), V3(1.82, 3.15, -3.2), 0.025, M.woodLight));
  S.solids.push([1.75, -3.4, 3.05, -0.45]);
  // 牌桌（折叠桌）+ 四把折叠椅 + 地图 + 纸杯 + 骰子 + 书 + 城主屏风
  const table = new THREE.Group(); table.position.set(-1.0, 0, 0.4); scene.add(table);
  const top = new THREE.Mesh(roundedBox(1.5, 0.035, 1.05, 0.012), new THREE.MeshStandardMaterial({ color: 0x3a3028, roughness: 0.55 })); top.position.y = 0.72; table.add(top);
  for (const [x, z] of [[-0.68, -0.46], [0.68, -0.46], [-0.68, 0.46], [0.68, 0.46]]) table.add(tube(V3(x, 0, z), V3(x * 0.95, 0.71, z * 0.95), 0.012, M.steel));
  const map = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.46), new THREE.MeshStandardMaterial({ map: dndMapTex(), roughness: 0.9 })); map.rotation.x = -Math.PI / 2; map.position.set(0.05, 0.741, -0.02); table.add(map);
  const screenT = signTexture([{ text: 'DUNGEON', font: 'bold 44px serif' }, { text: 'MASTER', font: 'bold 44px serif' }], { w: 256, h: 160, bg: '#6a2a1c', fg: '#e8c870', border: '#2a1008' });
  for (const s of [-1, 0, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.006), new THREE.MeshStandardMaterial({ map: screenT, roughness: 0.7 })); p.position.set(-0.5 + s * 0.24, 0.84, -0.38 - Math.abs(s) * 0.06); p.rotation.y = s * 0.35; table.add(p); }
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.03, 0.09, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.7, side: THREE.DoubleSide })); cup.position.set(0.24, 0.86, 0.02); table.add(cup);
  // 红骰（d20，磕掉半角）、白骰（d6）、棋子、纸门
  const d20 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.014, 0), new THREE.MeshStandardMaterial({ color: 0xb01818, roughness: 0.25, metalness: 0.05, flatShading: true })); d20.position.set(0.38, 0.757, 0.3); table.add(d20);
  const d6 = new THREE.Mesh(roundedBox(0.016, 0.016, 0.016, 0.003), new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.3 })); d6.position.set(0.44, 0.75, 0.26); table.add(d6);
  const figM = new THREE.MeshStandardMaterial({ color: 0x8a8a90, roughness: 0.5, metalness: 0.4 });
  const willFig = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.035, 8), figM); willFig.position.set(0.06, 0.758, 0.04); table.add(willFig);
  const mikeFig = willFig.clone(); mikeFig.position.set(-0.1, 0.758, 0.1); table.add(mikeFig);
  const paperDoor = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.035), new THREE.MeshStandardMaterial({ color: 0xd8c8a0, roughness: 0.9, side: THREE.DoubleSide })); paperDoor.position.set(0.1, 0.76, 0.02); paperDoor.rotation.y = 0.3; table.add(paperDoor);
  for (let i = 0; i < 4; i++) { const bk = new THREE.Mesh(roundedBox(0.22, 0.03, 0.29, 0.004), new THREE.MeshStandardMaterial({ color: [0x2a3a5a, 0x6a1e1e, 0x2a4a2a, 0x5a4a2a][i], roughness: 0.7 })); bk.position.set(0.55, 0.755 + i * 0.031, -0.3); bk.rotation.y = (rnd() - 0.5) * 0.3; table.add(bk); }
  table.updateMatrixWorld(true);
  S.table = table; S.d20 = d20; S.d6 = d6; S.willFig = willFig; S.mikeFig = mikeFig; S.paperDoor = paperDoor; S.cup = cup;
  for (const o of [d20, d6, willFig, mikeFig, paperDoor, cup]) o.userData.dyn = true;
  S.solids.push([-1.8, -0.15, -0.2, 0.95]);
  const chairs = [];
  for (const [x, z, r] of [[-1.0, 1.25, Math.PI], [-1.0, -0.42, 0], [-2.05, 0.4, Math.PI / 2], [0.05, 0.4, -Math.PI / 2]]) {
    const ch = new THREE.Group(); ch.position.set(x, 0, z); ch.rotation.y = r; scene.add(ch);
    const seatM = new THREE.MeshStandardMaterial({ color: 0x6a5a40, roughness: 0.5 });
    const st = new THREE.Mesh(roundedBox(0.4, 0.03, 0.38, 0.01), seatM); st.position.y = 0.45; ch.add(st);
    const bk = new THREE.Mesh(roundedBox(0.38, 0.22, 0.02, 0.008), seatM); bk.position.set(0, 0.72, -0.19); ch.add(bk);
    for (const sx of [-0.18, 0.18]) { ch.add(tube(V3(sx, 0, 0.18), V3(sx, 0.85, -0.2), 0.009, M.steel)); ch.add(tube(V3(sx, 0, -0.18), V3(sx, 0.45, 0.1), 0.009, M.steel)); }
    chairs.push(ch);
  }
  S.chairs = chairs;
  // 格子沙发 + 茶几 + 电视（木壳）+ 书架 + 堡垒毯子 + 热水器
  const couch = new THREE.Group(); couch.position.set(-2.9, 0, -2.2); couch.rotation.y = Math.PI / 4; scene.add(couch);
  const plaid = new THREE.MeshStandardMaterial({ map: plaidTex(), roughness: 0.95 });
  for (const [w, h, d, x, y, z] of [[2.0, 0.42, 0.85, 0, 0.21, 0], [2.0, 0.5, 0.22, 0, 0.62, -0.32], [0.22, 0.32, 0.85, -0.95, 0.55, 0], [0.22, 0.32, 0.85, 0.95, 0.55, 0], [0.86, 0.14, 0.6, -0.46, 0.48, 0.05], [0.86, 0.14, 0.6, 0.46, 0.48, 0.05]]) { const m = new THREE.Mesh(roundedBox(w, h, d, 0.06), plaid); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; couch.add(m); }
  S.solids.push([-3.9, -3.3, -1.9, -1.4]);
  // 电视：Poly Haven 的老式显像管电视，放在边桌上（朝东，对着沙发和牌桌）
  addProp(S, 'side_table_01', { x: -3.55, z: 1.6, ry: Math.PI / 2, fit: { h: 0.55 } });
  addProp(S, 'television_02', { x: -3.55, z: 1.6, y: 0.55, ry: Math.PI / 2, fit: { w: 0.52 }, solid: false });
  const tvs = null;
  const shelf = new THREE.Group(); shelf.position.set(-1.4, 0, -3.15); scene.add(shelf);
  for (let k = 0; k < 4; k++) { const sb = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.03, 0.3), M.woodLight); sb.position.set(0, 0.35 + k * 0.45, 0); shelf.add(sb); for (let b = 0; b < 9; b++) { if (rnd() < 0.2) continue; const bk = new THREE.Mesh(new THREE.BoxGeometry(0.05 + rnd() * 0.04, 0.22 + rnd() * 0.1, 0.2), new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(rnd(), 0.4, 0.3), roughness: 0.8 })); bk.position.set(-0.6 + b * 0.15, 0.48 + k * 0.45, 0); shelf.add(bk); } }
  for (const s of [-1, 1]) { const side = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.8, 0.3), M.woodLight); side.position.set(s * 0.7, 0.9, 0); shelf.add(side); }
  S.solids.push([-2.15, -3.4, -0.65, -2.95]);
  const heater = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.5, 18), new THREE.MeshStandardMaterial({ color: 0xc8c4b8, roughness: 0.4, metalness: 0.3 })); heater.position.set(3.5, 0.75, 2.9); heater.castShadow = true; scene.add(heater); S.solids.push([3.2, 2.6, 3.8, 3.2]);
  // 储物角（热水器边）、书架上的东西、墙上的飞镖盘、沙发上的靠垫、楼梯口的拉线灯座
  addProp(S, 'cardboard_box_01', { x: 3.35, z: 1.6, ry: 0.2, fit: { h: 0.52 } });
  addProp(S, 'cardboard_box_01', { x: 3.4, z: 1.62, y: 0.52, ry: -0.35, fit: { h: 0.4 }, solid: false });
  addProp(S, 'plastic_crate_01', { x: 2.65, z: 2.95, ry: 0.1, fit: { h: 0.3 } });
  addProp(S, 'wooden_crate_01', { x: 3.5, z: -0.9, ry: Math.PI / 2, fit: { w: 0.8 } });
  addProp(S, 'wicker_basket_01', { x: -2.0, z: -2.85, ry: 0.4, fit: { w: 0.38 } });
  addProp(S, 'book_encyclopedia_set_01', { x: -1.6, z: -3.15, y: 0.835, fit: { w: 0.55 }, solid: false });
  addProp(S, 'boombox', { x: -1.05, z: -3.12, y: 1.735, fit: { w: 0.62 }, solid: false });
  addProp(S, 'cassette_player', { x: -1.75, z: -3.12, y: 1.735, ry: 0.3, fit: { h: 0.06 }, solid: false });
  addProp(S, 'dartboard', { x: -3.86, z: -0.2, y: 1.35, ry: Math.PI / 2, fit: { w: 0.45 }, solid: false });
  addProp(S, 'throw_pillows_01', { x: -2.95, z: -2.15, y: 0.42, ry: Math.PI / 4 + Math.PI, fit: { w: 1.1 }, solid: false });
  addProp(S, 'side_table_01', { x: -3.5, z: -0.9, ry: 0, fit: { h: 0.55 } });
  addProp(S, 'pull_chain_light_socket', { x: 2.4, z: -2.9, y: B.h - 0.17, fit: { h: 0.17 }, solid: false });
  // 地下室灯：牌桌上方的吊灯（主光）、沙发边台灯、楼梯口灯泡、电视的冷光
  const tableLamp = lampFixture(S, V3(-1.0, 1.62, 0.4), { kind: 'pendant', color: 0xffc27a, I: 2.4, lensE: 1.6, ceil: B.h, r: 0.3, zone: 'base', angle: 1.0 });
  lampFixture(S, V3(-3.5, 0.97, -0.9), { kind: 'table', color: 0xffbe78, I: 1.1, lensE: 2.4, zone: 'base' });
  lampFixture(S, V3(2.4, 2.25, -2.9), { kind: 'bulb', color: 0xffd8a0, I: 0.9, lensE: 8, zone: 'base' });
  S.fixtures.push({ pos: V3(-3.1, 0.75, 1.6), color: 0x8aa8d8, I: 0.35, zone: 'base', r: 0.2, flicker: false, tv: true });
  S.tvScreen = tvs;
  // 高窗（贴天花，外面是草地的黑）
  for (const x of [-2.8, -0.2]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.32), M.glassDark); w.position.set(x, 2.08, B.z1 - 0.11); w.rotation.y = Math.PI; scene.add(w); }
  // 侧院：两辆单车靠在墙边（落地门外）
  const mikeBike = makeBike(0x1d3f7a); mikeBike.position.set(5.4, 0, 1.7); mikeBike.rotation.set(0, 0.15, -0.18); scene.add(mikeBike);
  const willBike = makeBike(0xb02a20, { tape: true }); willBike.position.set(5.6, 0, 3.0); willBike.rotation.set(0, 0.1, -0.2); scene.add(willBike);
  S.mikeBike = mikeBike; S.willBike = willBike; mikeBike.userData.dyn = true; willBike.userData.dyn = true;
  // 落地门外的门灯
  lampFixture(S, V3(4.35, 2.15, 1.25), { kind: 'bulb', color: 0xffc27a, I: 1.6, lensE: 6, zone: 'out' });
  S.outdoorFix.push(S.fixtures[S.fixtures.length - 1]);
  S.fixtures.pop();

  // ---------------------------------------------------------------- 街上和林子里的真实道具
  for (const x of [30, 72]) addProp(S, 'fire_hydrant', { x, z: T.streetZ - 4.2, ry: Math.PI / 2, fit: { h: 0.8 } });
  addProp(S, 'metal_trash_can', { x: 9.6, z: 14.6, ry: 0.1, fit: { w: 1.4 } });
  addProp(S, 'utility_box_01', { x: T.cornerX - 3.4, z: T.streetZ - 6.2, ry: Math.PI / 2, fit: { h: 1.12 } });
  for (const x of [26, 88]) addProp(S, 'water_manhole_cover', { x, z: T.streetZ + 0.8, y: 0.025, fit: { w: 0.69 }, solid: false });
  {
    // 林地：倒木、树桩、蕨、苔石、枯枝、树根（实例化）
    const free = (x, z) => !roadClear(x, z) && Math.abs(x - RX) > 6.5;
    const pick = (n, x0, x1, z0, z1, f = free) => { const out = []; for (let i = 0; i < n * 4 && out.length < n; i++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (f(x, z)) out.push([x, z, rnd() * TAU, 0.75 + rnd() * 0.5]); } return out; };
    scatter(S, 'fern_02', pick(70, 100, 175, -60, -200), { fit: { w: 0.95 }, cast: false, tint: 0.5 });
    scatter(S, 'dead_tree_trunk', pick(14, 100, 175, -64, -200), { fit: { w: 3.0 }, sink: 0.1 });
    scatter(S, 'tree_stump_01', pick(10, 100, 175, -64, -200), { fit: { w: 1.0 }, solid: true });
    scatter(S, 'dry_branches_medium_01', pick(40, 100, 175, -60, -200), { fit: { w: 1.1 }, cast: false, tint: 0.7 });
    scatter(S, 'rock_moss_set_01', pick(6, 120, 175, -80, -200), { fit: { w: 6 }, sink: 0.15 });
    scatter(S, 'pine_roots', pick(16, 100, 175, -64, -200), { fit: { w: 1.8 }, cast: false, sink: 0.2 });
    // 刮痕树下：一截倒木、几丛蕨（不挡鞋印那条线）
    scatter(S, 'fern_02', [[T.treeAt.x + 1.4, T.treeAt.z - 1.0, 0.3, 0.7], [T.treeAt.x + 0.6, T.treeAt.z + 1.6, 1.4, 0.6]], { fit: { w: 0.95 }, cast: false, tint: 0.5 });
  }
  S.propsReady = resolveProps(S);

  // ---------------------------------------------------------------- 灯组 + 区域
  S.lights = makeLightRig(scene, { torch: !!opt.torch });
  S.indoor = (x, z, y = 1) => x > B.x0 - 0.05 && x < B.x1 + 0.05 && z > B.z0 && z < B.z1 && y < B.h + 0.3;
  S.zoneOf = () => 'base';
  S.ceilingAt = () => B.h;
  S.bounds = [GX0 + 2, GZ0 + 2, GX1 - 2, GZ1 - 2];
  S.bakeRegion = opt.bake === false ? null : { x0: B.x0 - 0.4, x1: B.x1 + 0.4, z0: B.z0 - 0.4, z1: B.z1 + 0.4, y0: -0.2, y1: B.h + 0.2 };
  S.ambIn = { hemi: 0.18, sky: 0xc8b8a0, gnd: 0x3a2a1a, moon: 0, fog: [0x0b0908, 0.01] };
  S.ambOut = rainy ? { hemi: 0.07, sky: 0x5a6878, gnd: 0x181a17, moon: 0.12, fog: [0x10161c, 0.04] } : { hemi: 0.05, sky: 0x55657a, gnd: 0x1a1c18, moon: 0.09, fog: [0x0b1018, 0.022] };
  if (rainy) makeRain(S);
  // 每帧：远处的树 / 林地道具整块隐藏（雾里 50 m 外本来就看不见），只有近处的投影；雨
  const _cp = V3();
  S.cullD = rainy ? 44 : 70; S.treeShadowD = 14; S.foliageShadowD = 0;   // 树叶的阴影（alpha 测试、双面）最贵，手电下主要看树干的影子
  S.update = (dt, cam) => {
    _cp.set(cam.x, 0, cam.z);
    const cd = S.cullD * S.cullD, sd = S.treeShadowD * S.treeShadowD, fd = S.foliageShadowD * S.foliageShadowD;
    if (S.treeChunks) for (const c of S.treeChunks) { const d2 = c.userData.cell.distanceToSquared(_cp); c.visible = d2 < cd; c.castShadow = d2 < (c.material.alphaTest > 0 ? fd : sd); }
    if (S.scatterMeshes) for (const c of S.scatterMeshes) { const d2 = c.userData.cell.distanceToSquared(_cp); c.visible = d2 < 40 * 40; c.castShadow = c.userData.shadowOk && d2 < 16 * 16; }
    if (S.updateRain) S.updateRain(dt, cam);
  };
  // 室内的静态网格不含会动的：标出来
  for (const o of [cup, d20, d6]) o.userData.dyn = true;
  return S;
}

// =====================================================================
//  拜尔斯家（m02）：门廊 + 厨房 / 客厅  x[0, 9] z[0, 6]，门廊在南（z > 6）
// =====================================================================
export function buildByers(renderer) {
  seed = 9120;
  const S = new Stage(renderer); const scene = S.scene;
  scene.background = new THREE.Color(0x030405); scene.fog = new THREE.FogExp2(0x0a1016, 0.03);
  S.outdoorFix = []; S.streetLights = [];
  const E = envs(renderer); S.envIn = E.envIn; S.envOut = E.envOut; scene.environment = E.envIn;
  const M = mats(); S.M = M;
  const H = 2.45;
  const IM = {
    wall: new THREE.MeshStandardMaterial({ map: wallpaperTex(), roughness: 0.85 }),
    floor: new THREE.MeshStandardMaterial({ map: checkerTex(), roughness: 0.6, envMapIntensity: 0.6 }), floorRep: 1.2,
    ceil: new THREE.MeshStandardMaterial({ color: 0xd8d0bc, roughness: 0.95 }),
    base: new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.6 }),
  };
  room(S, 0, 0, 9, 6, H, IM, { s: [4.0, 4.95, 2.05] });
  // 厨房 / 客厅分隔：半截墙 + 门洞
  S.wallWithHole(5.2, 0, 5.2, 6, 1.6, 3.2, 2.05, H, { mat: IM.wall, noWainscot: true });
  // 客厅地板换成木地板（x < 5.2）
  const wf = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(5.2, 6).rotateX(-Math.PI / 2), 5, 6), new THREE.MeshStandardMaterial({ color: 0x6a4a30, roughness: 0.5, map: (() => { const c = canvas(256), g = c.getContext('2d'); for (let y = 0; y < 256; y += 32) { const v = 90 + rnd() * 30; g.fillStyle = `rgb(${v},${v * 0.68},${v * 0.45})`; g.fillRect(0, y, 256, 31); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, y + 31, 256, 1); } grime(g, 256, 256, 0.15); return tex(c); })() }));
  wf.position.set(2.6, 0.004, 3); wf.receiveShadow = true; scene.add(wf);
  // 厨房（x ∈ [5.2, 9]）：灶台、冰箱、水槽 + 窗、餐桌、电话（墙上，长卷线）
  const counterM = new THREE.MeshStandardMaterial({ color: 0xc8a060, roughness: 0.4 }), cabM = new THREE.MeshStandardMaterial({ color: 0x7a5432, roughness: 0.5 });
  const cnt = S.box(3.6, 0.9, 0.6, cabM, 7.1, 0.45, 0.32, { solid: true }); S.box(3.65, 0.04, 0.64, counterM, 7.1, 0.92, 0.32);
  for (let k = 0; k < 6; k++) S.box(0.56, 0.7, 0.02, new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.5 }), 5.6 + k * 0.6, 0.45, 0.63, { cast: false });
  S.box(0.8, 1.7, 0.7, new THREE.MeshStandardMaterial({ color: 0xc8b878, roughness: 0.3, metalness: 0.2 }), 8.5, 0.85, 1.4, { solid: true });   // 冰箱（芥末黄）
  // 灶台：Poly Haven 的白色电炉（朝西，对着厨房），上面一口搪瓷锅
  addProp(S, 'electric_stove', { x: 8.6, z: 2.6, ry: -Math.PI / 2, fit: { h: 0.9 } });
  addProp(S, 'pot_enamel_01', { x: 8.5, z: 2.45, y: 0.9, fit: { w: 0.26 }, solid: false });
  addProp(S, 'vintage_microwave', { x: 6.2, z: 0.34, y: 0.94, ry: 0, fit: { w: 0.56 }, solid: false });
  addProp(S, 'vintage_electric_kettle', { x: 7.7, z: 0.3, y: 0.94, ry: 0.6, fit: { h: 0.24 }, solid: false });
  addProp(S, 'wall_clock', { x: 7.1, z: 0.13, y: 2.0, fit: { w: 0.3 }, solid: false });
  const kwin = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.8), M.glassDark); kwin.position.set(7.1, 1.55, 0.11); scene.add(kwin);
  const tableK = new THREE.Group(); tableK.position.set(7.0, 0, 3.9); scene.add(tableK);
  const ttop = new THREE.Mesh(roundedBox(1.3, 0.04, 0.85, 0.015), new THREE.MeshStandardMaterial({ color: 0xd8d0b8, roughness: 0.3 })); ttop.position.y = 0.74; tableK.add(ttop);
  for (const [x, z] of [[-0.58, -0.36], [0.58, -0.36], [-0.58, 0.36], [0.58, 0.36]]) tableK.add(tube(V3(x, 0, z), V3(x, 0.72, z), 0.015, M.chrome));
  const soup = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.05, 0.06, 16), new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.3 })); soup.position.set(0.4, 0.79, 0.1); tableK.add(soup);
  // 电话簿 + 送货路线图（摊开在桌上）
  const bookM = new THREE.MeshStandardMaterial({ color: 0xd8c050, roughness: 0.8 });
  const book = new THREE.Mesh(roundedBox(0.28, 0.04, 0.36, 0.01), bookM); book.position.set(-0.2, 0.78, 0.0); tableK.add(book);
  const routeMap = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), new THREE.MeshStandardMaterial({ color: 0xece4cc, roughness: 0.9 })); routeMap.rotation.x = -Math.PI / 2; routeMap.position.set(-0.15, 0.802, 0.02); tableK.add(routeMap);
  S.routeMap = routeMap; S.solids.push([6.3, 3.4, 7.7, 4.4]);
  routeMap.userData.dyn = true;   // 要互动、要取世界坐标：别被烘焙合批吃掉
  for (const [x, z, r] of [[6.25, 3.9, Math.PI / 2], [7.75, 3.9, -Math.PI / 2]]) addProp(S, 'painted_wooden_chair_01', { x, z, ry: r, fit: { h: 0.92 }, solid: false });
  addProp(S, 'jug_01', { x: 7.3, z: 3.95, y: 0.76, ry: 2.2, fit: { h: 0.2 }, solid: false });
  // 墙上的电话（厨房门洞边，x = 5.25 的东侧墙面）
  const phone = new THREE.Group(); phone.position.set(5.32, 1.45, 4.9); phone.rotation.y = Math.PI / 2; scene.add(phone);
  const pb = new THREE.Mesh(roundedBox(0.16, 0.24, 0.08, 0.02), new THREE.MeshStandardMaterial({ color: 0xc8a878, roughness: 0.4 })); phone.add(pb);
  const receiver = new THREE.Mesh(roundedBox(0.06, 0.22, 0.05, 0.02), pb.material); receiver.position.set(-0.07, 0.0, 0.05); phone.add(receiver);
  S.phone = phone; S.receiver = receiver; receiver.userData.dyn = true;
  // 小夜灯（客厅踢脚线上）
  const nl = new THREE.Mesh(roundedBox(0.06, 0.08, 0.03, 0.01), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffd8a0, emissiveIntensity: 2 })); nl.position.set(4.9, 0.32, 5.88); scene.add(nl);
  S.nightLight = nl;
  S.nightLight.userData.dyn = true;   // 小夜灯要闪
  // 门后挂着威尔的书包
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.04), M.wood); hook.position.set(3.4, 1.7, 5.89); scene.add(hook);
  const bag = new THREE.Mesh(roundedBox(0.32, 0.4, 0.14, 0.06), new THREE.MeshStandardMaterial({ color: 0x2a4a6a, roughness: 0.8 })); bag.position.set(3.4, 1.42, 5.8); bag.castShadow = true; scene.add(bag);
  // 客厅：沙发、电视、落地灯、窗帘
  // 客厅：Poly Haven 的旧花布沙发（拜尔斯家那种二手货），靠北墙
  addProp(S, 'sofa_03', { x: 2.4, z: 0.62, ry: 0, fit: { w: 2.25 } });
  addProp(S, 'side_table_01', { x: 2.4, z: 5.45, ry: Math.PI, fit: { h: 0.55 } });
  addProp(S, 'television_02', { x: 2.4, z: 5.45, y: 0.55, ry: Math.PI, fit: { w: 0.55 }, solid: false });
  addProp(S, 'standing_picture_frame_01', { x: 0.55, z: 1.9, y: 0.55, ry: 0.5, fit: { h: 0.22 }, solid: false });
  addProp(S, 'side_table_01', { x: 0.6, z: 1.9, ry: 0.2, fit: { h: 0.55 } });
  addProp(S, 'hanging_picture_frame_01', { x: 2.4, z: 0.13, y: 1.65, fit: { h: 0.55 }, solid: false });
  addProp(S, 'mantel_clock_01', { x: 2.6, z: 5.5, y: 0.98, ry: Math.PI, fit: { w: 0.3 }, solid: false });
  const tvs = null;
  lampFixture(S, V3(0.6, 0.97, 1.9), { kind: 'table', color: 0xffbe78, I: 1.2, lensE: 2.2 });
  const ceilK = lampFixture(S, V3(7.0, 2.28, 3.4), { kind: 'pendant', color: 0xfff0d0, I: 2.8, lensE: 2.4, ceil: H, r: 0.32, angle: 1.2 });
  lampFixture(S, V3(7.2, 1.95, 0.45), { kind: 'bulb', color: 0xfff2d8, I: 0.8, lensE: 6 });
  S.fixtures.push({ pos: V3(4.9, 0.4, 5.75), color: 0xffd8a0, I: 0.12, r: 0.05, nightLight: true });
  // 门（南墙 x ∈ [4.0, 4.95]），向里开
  const doorPivot = new THREE.Group(); doorPivot.position.set(5.0, 0, 6); scene.add(doorPivot);
  const dpan = new THREE.Mesh(roundedBox(0.95, 2.02, 0.05, 0.01), new THREE.MeshStandardMaterial({ color: 0x6b4a30, roughness: 0.5 })); dpan.position.set(-0.475, 1.01, 0); dpan.castShadow = true; doorPivot.add(dpan);
  S.frontDoor = doorPivot; doorPivot.userData.dyn = true;
  // 门廊（z ∈ [6, 8.2]）+ 门廊灯 + 厨房窗（从门廊能看见乔伊斯打电话）+ 外墙
  const cb = clapboardTex([150, 136, 110]);
  const extM = new THREE.MeshStandardMaterial({ map: cb.map, normalMap: cb.normalMap, roughness: 0.8 });
  const facade = new THREE.Mesh(uvScale(new THREE.BoxGeometry(14, 5, 0.2), 14 / 1.6, 5 / 1.6), extM); facade.position.set(4.5, 2.5, 6.12); scene.add(facade);
  // 外墙开门洞 / 窗洞：用前面的黑底板挡住（门洞处挖掉：外墙拆两半 + 上楣）
  scene.remove(facade);
  for (const [x0, x1] of [[-2.5, 4.05], [5.0, 11.5]]) { const w = x1 - x0; const f = new THREE.Mesh(uvScale(new THREE.BoxGeometry(w, 5, 0.2), w / 1.6, 5 / 1.6), extM); f.position.set((x0 + x1) / 2, 2.5, 6.12); f.castShadow = true; f.receiveShadow = true; scene.add(f); }
  { const f = new THREE.Mesh(uvScale(new THREE.BoxGeometry(0.95, 2.95, 0.2), 0.6, 1.8), extM); f.position.set(4.525, 3.525, 6.12); scene.add(f); }
  const porchF = new THREE.Mesh(uvScale(new THREE.BoxGeometry(6.5, 0.2, 2.4), 6, 2), new THREE.MeshStandardMaterial({ color: 0x6a5a48, roughness: 0.8 })); porchF.position.set(4.5, 0.0, 7.4); porchF.receiveShadow = true; scene.add(porchF);
  const porchR = new THREE.Mesh(new THREE.BoxGeometry(6.7, 0.16, 2.6), M.trim); porchR.position.set(4.5, 2.6, 7.4); porchR.castShadow = true; scene.add(porchR);
  for (const x of [1.4, 7.6]) S.box(0.14, 2.5, 0.14, M.trim, x, 1.25, 8.5, { solid: true });
  const pl = lampFixture(S, V3(5.4, 2.15, 6.3), { kind: 'bulb', color: 0xffc27a, I: 1.8, lensE: 7 });
  S.fixtures.pop(); S.outdoorFix.push(pl);
  // 外面的院子 / 碎石车道 / 树影
  const yard = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(40, 30).rotateX(-Math.PI / 2), 10, 8), new THREE.MeshStandardMaterial({ map: leavesTex(), roughness: 0.9, color: 0x8a8070 })); yard.position.set(4.5, -0.02, 20); yard.receiveShadow = true; scene.add(yard);
  const mikeBike = makeBike(0x1d3f7a); mikeBike.position.set(2.3, 0.02, 9.2); mikeBike.rotation.set(0, 1.2, Math.PI / 2 - 0.12); scene.add(mikeBike); S.mikeBike = mikeBike;
  mikeBike.userData.lens.material.emissiveIntensity = 2.5;
  S.outdoorFix.push({ pos: V3(2.5, 0.25, 9.6), color: 0xfff1d0, I: 0.8, dir: V3(0.9, -0.1, 0.3), angle: 0.5, penumbra: 0.6 });
  const spots = []; for (let i = 0; i < 40; i++) { const x = -20 + rnd() * 50, z = 12 + rnd() * 30; if (Math.abs(x - 4.5) < 5 && z < 20) continue; spots.push({ f: rnd() < 0.6 ? 'fir_medium' : 'oak_medium', x, z, r: rnd() * TAU, h: 9 + rnd() * 6 }); }
  S.terrainY = () => 0;
  S.ready = plantTrees(S, spots);
  S.propsReady = resolveProps(S);
  S.lights = makeLightRig(scene, {});
  S.indoor = (x, z, y = 1) => x > -0.05 && x < 9.05 && z > -0.05 && z < 6.05 && y < H + 0.3;
  S.ceilingAt = () => H;
  S.groundY = () => 0;
  S.bounds = [-6, -1, 16, 26];
  S.bakeRegion = { x0: -0.4, x1: 9.4, z0: -0.4, z1: 6.3, y0: -0.2, y1: H + 0.2 };
  S.ambIn = { hemi: 0.16, sky: 0xd8c8a8, gnd: 0x3a2a1a, moon: 0, fog: [0x0b0908, 0.01] };
  S.ambOut = { hemi: 0.05, sky: 0x55657a, gnd: 0x1a1c18, moon: 0.09, fog: [0x0b1018, 0.03] };
  S.update = () => {};
  S.tvScreen = tvs;
  return S;
}

// =====================================================================
//  霍金斯警局（m03）：值班室 x[0, 12] z[0, 8]；车库 x[12, 22] z[0, 8]，卷帘门朝南
// =====================================================================
export function buildStation(renderer) {
  seed = 33017;
  const S = new Stage(renderer); const scene = S.scene;
  scene.background = new THREE.Color(0x030405); scene.fog = new THREE.FogExp2(0x0a1016, 0.03);
  S.outdoorFix = []; S.streetLights = [];
  const E = envs(renderer); S.envIn = E.envIn; S.envOut = E.envOut; scene.environment = E.envIn;
  const M = mats(); S.M = M; const PM = propMaterials();
  const H = 2.9;
  S.mats.tube = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xe8f2e4, emissiveIntensity: 3.2, roughness: 0.4 });
  S.mats.metalLight = new THREE.MeshStandardMaterial({ color: 0xcfd2cc, roughness: 0.45, metalness: 0.6 });
  const officeWall = (() => { const c = canvas(256), g = c.getContext('2d'); g.fillStyle = '#c8c4a8'; g.fillRect(0, 0, 256, 256); speckle(g, 256, 256, 2000, 0.1, '90,90,70'); g.fillStyle = '#5a6a5a'; g.fillRect(0, 168, 256, 88); g.fillStyle = '#3a4a3a'; g.fillRect(0, 166, 256, 4); grime(g, 256, 256, 0.12); return tex(c); })();
  const IM = {
    wall: new THREE.MeshStandardMaterial({ map: officeWall, roughness: 0.8 }),
    floor: new THREE.MeshStandardMaterial({ map: checkerTex('#9a9a88', '#6a6a5a'), roughness: 0.45, envMapIntensity: 0.8 }), floorRep: 0.6,
    ceil: new THREE.MeshStandardMaterial({ map: (() => { const c = canvas(128), g = c.getContext('2d'); g.fillStyle = '#d9d6cc'; g.fillRect(0, 0, 128, 128); speckle(g, 128, 128, 900, 0.3, '110,105,95', 1); g.fillStyle = '#9a978e'; g.fillRect(0, 0, 128, 3); g.fillRect(0, 0, 3, 128); return tex(c); })(), roughness: 0.95 }),
  };
  room(S, 0, 0, 12, 8, H, IM, { e: [3.0, 4.2, 2.1] });
  // 车库（水泥）
  const GM = { wall: M.concrete, floor: M.concrete, ceil: new THREE.MeshStandardMaterial({ color: 0x5a5a56, roughness: 0.9 }), floorRep: 3, base: M.concrete };
  const GH = 3.4;
  const gfloor = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(10, 8).rotateX(-Math.PI / 2), 3, 2.5), GM.floor); gfloor.position.set(17.1, 0.002, 4); gfloor.receiveShadow = true; scene.add(gfloor);
  const gceil = new THREE.Mesh(new THREE.PlaneGeometry(10, 8).rotateX(Math.PI / 2), GM.ceil); gceil.position.set(17.1, GH, 4); scene.add(gceil);
  S.wall(12.1, 0, 22, 0, GH, { mat: GM.wall, noWainscot: true }); S.wall(22, 0, 22, 8, GH, { mat: GM.wall, noWainscot: true });
  S.wallWithHole(22, 8, 12.1, 8, 1.5, 7.5, 2.9, GH, { mat: GM.wall, noWainscot: true });          // 卷帘门洞 x ∈ [14.6, 20.5]
  // 卷帘门（拉起一半，外面是雨）
  const rollM = new THREE.MeshStandardMaterial({ color: 0x8a8a84, roughness: 0.5, metalness: 0.5, map: (() => { const c = canvas(64, 256), g = c.getContext('2d'); for (let y = 0; y < 256; y += 16) { g.fillStyle = '#9a9a94'; g.fillRect(0, y, 64, 14); g.fillStyle = '#4a4a44'; g.fillRect(0, y + 14, 64, 2); } return tex(c, [6, 1]); })() });
  const roll = new THREE.Mesh(new THREE.PlaneGeometry(5.9, 1.4), rollM); roll.position.set(17.55, 2.2, 7.9); roll.rotation.y = Math.PI; scene.add(roll); S.rollDoor = roll; roll.userData.dyn = true;
  // 值班室：前台、两张办公桌（打字机、电话、台灯）、文件柜、咖啡机、地图板、窗（雨痕）
  const deskM = new THREE.MeshStandardMaterial({ color: 0x6a6a5e, roughness: 0.5, metalness: 0.4 }), topM = new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.5 });
  const desk = (x, z, r) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = r; scene.add(g); const t = new THREE.Mesh(roundedBox(1.6, 0.05, 0.8, 0.015), topM); t.position.y = 0.76; g.add(t); for (const s of [-1, 1]) { const p = new THREE.Mesh(roundedBox(0.42, 0.74, 0.76, 0.02), deskM); p.position.set(s * 0.58, 0.37, 0); g.add(p); } g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return g; };
  // 两张 70 年代的钢制办公桌（Poly Haven），桌面高 0.79
  addProp(S, 'metal_office_desk', { x: 3.0, z: 2.2, ry: 0, fit: { w: 1.8 } });
  addProp(S, 'metal_office_desk', { x: 3.0, z: 5.6, ry: Math.PI, fit: { w: 1.8 } });
  addProp(S, 'vintage_stapler', { x: 2.25, z: 2.0, y: 0.79, ry: 0.4, fit: { w: 0.18 }, solid: false });
  addProp(S, 'clipboard', { x: 3.6, z: 5.7, y: 0.79, ry: 0.3, fit: { w: 0.23 }, solid: false });
  addProp(S, 'binder_notebook', { x: 2.4, z: 5.5, y: 0.79, ry: 0.15, fit: { w: 0.5 }, solid: false });
  // 打字机、电话、咖啡杯、文件
  const typew = new THREE.Mesh(roundedBox(0.42, 0.14, 0.36, 0.03), new THREE.MeshStandardMaterial({ color: 0x2a3a3a, roughness: 0.4, metalness: 0.3 })); typew.position.set(2.7, 0.86, 2.2); scene.add(typew);
  const coffee = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.1, 14), new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.4 })); coffee.position.set(3.55, 0.84, 2.0); scene.add(coffee); S.coffee = coffee; coffee.userData.dyn = true;
  for (let k = 0; k < 5; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.003, 0.29), M.paper); p.position.set(3.2 + rnd() * 0.1, 0.79 + k * 0.004, 2.35); p.rotation.y = (rnd() - 0.5) * 0.3; scene.add(p); }
  // 口供册（m03 第三拍要合上）
  const ledger = new THREE.Mesh(roundedBox(0.3, 0.03, 0.4, 0.01), new THREE.MeshStandardMaterial({ color: 0x2a3a5a, roughness: 0.7 })); ledger.position.set(3.1, 0.8, 2.15); scene.add(ledger); S.ledger = ledger; ledger.userData.dyn = true;
  ledger.userData.dyn = true; coffee.userData.dyn = true;   // 口供册要互动、咖啡杯过场里会被推开
  for (const x of [0.75, 1.95]) addProp(S, 'drawer_cabinet', { x, z: 7.62, ry: Math.PI, fit: { w: 1.1 } });
  addProp(S, 'fire_alarm', { x: 11.88, z: 2.4, y: 1.35, ry: -Math.PI / 2, fit: { h: 0.14 }, solid: false });
  // 大地图（桌上，m03 俯拍标线）+ 交班板
  const bigTable = new THREE.Group(); bigTable.position.set(7.6, 0, 3.8); scene.add(bigTable);
  const btop = new THREE.Mesh(roundedBox(2.0, 0.05, 1.3, 0.02), topM); btop.position.y = 0.88; bigTable.add(btop);
  for (const [x, z] of [[-0.9, -0.55], [0.9, -0.55], [-0.9, 0.55], [0.9, 0.55]]) bigTable.add(tube(V3(x, 0, z), V3(x, 0.86, z), 0.025, deskM));
  const mapMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.95), new THREE.MeshStandardMaterial({ color: 0xece4cc, roughness: 0.9 })); mapMesh.rotation.x = -Math.PI / 2; mapMesh.position.set(0, 0.911, 0); bigTable.add(mapMesh);
  S.mapMesh = mapMesh; S.solids.push([6.5, 3.05, 8.7, 4.55]);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.0), new THREE.MeshStandardMaterial({ color: 0xf0eee6, roughness: 0.3 })); board.position.set(7.6, 1.6, 0.11); scene.add(board); S.board = board;
  const corkM = new THREE.MeshStandardMaterial({ color: 0x9a6a3a, roughness: 0.95 }); const cork = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), corkM); cork.position.set(10.6, 1.6, 0.11); scene.add(cork);
  for (let i = 0; i < 9; i++) { const n = new THREE.Mesh(new THREE.PlaneGeometry(0.18 + rnd() * 0.08, 0.22), M.paper); n.position.set(10.1 + (i % 3) * 0.42 + (rnd() - 0.5) * 0.08, 1.85 - Math.floor(i / 3) * 0.28, 0.115); n.rotation.z = (rnd() - 0.5) * 0.15; scene.add(n); }
  // 窗（西墙，外面是雨夜）+ 雨痕
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1), new THREE.MeshStandardMaterial({ color: 0x0a0e12, roughness: 0.04, metalness: 0.3, envMapIntensity: 1.6 })); win.position.set(0.11, 1.55, 3.9); win.rotation.y = Math.PI / 2; scene.add(win); S.window = win;
  const winText = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.2), new THREE.MeshBasicMaterial({ map: signTexture([{ text: 'HAWKINS  POLICE' }], { w: 512, h: 90, bg: 'rgba(0,0,0,0)', fg: '#c8a860', border: null, font: 'bold 52px serif' }), transparent: true, opacity: 0.6, depthWrite: false })); winText.position.set(0.13, 1.85, 3.9); winText.rotation.y = Math.PI / 2; scene.add(winText);
  // 挂钟 21:35
  addProp(S, 'wall_clock', { x: 5.2, z: 0.13, y: 2.15, fit: { w: 0.32 }, solid: false });
  // 灯：日光灯盘 ×4（一盏闪）、两张桌上的台灯
  for (const [x, z, fl] of [[3, 2.2, false], [3, 5.6, false], [7.6, 3.8, false], [10.4, 5.6, true]]) { const f = S.troffer(x, z, H - 0.02, 0, { flicker: fl, power: 0.9 }); f.I = 3.6; f.area = 0.65; f.lensE = 3.4; f.zone = 'office'; }
  lampFixture(S, V3(3.6, 1.2, 2.45), { kind: 'table', color: 0xffd8a0, I: 0.7, lensE: 2.0, zone: 'office' });
  // 车库：警车、挂架（手电、防雨衣）、工作台、一盏吊灯
  const car = makePoliceCar(); car.position.set(17.4, 0, 3.8); car.rotation.y = 0; scene.add(car); S.car = car; car.userData.dyn = true;
  S.solids.push([16.35, 1.4, 18.45, 6.2]);
  const rack = new THREE.Group(); rack.position.set(21.7, 0, 2.2); rack.rotation.y = -Math.PI / 2; scene.add(rack);
  rack.add(tube(V3(-0.6, 1.7, 0), V3(0.6, 1.7, 0), 0.02, M.steel));
  const coat = new THREE.Mesh(roundedBox(0.55, 1.0, 0.18, 0.08), new THREE.MeshStandardMaterial({ color: 0x2a2a20, roughness: 0.6, envMapIntensity: 1.2 })); coat.position.set(-0.3, 1.15, 0.05); coat.castShadow = true; rack.add(coat);
  const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4, metalness: 0.6 })); torch.rotation.x = Math.PI / 2; torch.position.set(0.35, 1.5, 0.08); rack.add(torch);
  S.coat = coat; S.torch = torch; coat.userData.dyn = true; torch.userData.dyn = true;
  S.box(1.8, 0.9, 0.6, new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.7 }), 13.3, 0.45, 0.4, { solid: true });
  // 车库：钢架货架、工具箱、工具车、煤气罐、油桶、旧轮胎、雨靴、吊灯（Poly Haven）
  for (const x of [15.4, 18.0]) addProp(S, 'steel_frame_shelves_01', { x, z: 0.45, ry: 0, fit: { h: 2.1 } });
  addProp(S, 'metal_tool_chest', { x: 13.0, z: 0.45, y: 0.92, ry: 0, fit: { w: 0.68 }, solid: false });
  addProp(S, 'tool_cart', { x: 13.6, z: 6.2, ry: Math.PI / 2, fit: { w: 1.2 } });
  addProp(S, 'propane_tank', { x: 20.9, z: 6.6, ry: 0.4, fit: { h: 0.55 } });
  addProp(S, 'metal_jerrycan', { x: 21.4, z: 5.8, ry: -Math.PI / 2, fit: { h: 0.46 } });
  addProp(S, 'old_tyre', { x: 21.3, z: 4.6, ry: Math.PI / 2, rx: 0, fit: { w: 0.62 } });
  addProp(S, 'rubber_boots', { x: 21.5, z: 2.9, ry: -Math.PI / 2, fit: { w: 0.42 }, solid: false });
  addProp(S, 'hanging_industrial_lamp', { x: 17.2, z: 4.0, y: GH - 0.95, fit: { h: 0.95 }, solid: false });
  addProp(S, 'security_light', { x: 17.5, z: 8.32, y: 3.0, ry: 0, fit: { h: 0.45 }, solid: false });
  { const f = lampFixture(S, V3(17.2, 2.55, 4.0), { kind: 'bulb', color: 0xfff0d8, I: 3.0, lensE: 6, zone: 'garage' }); f.lens.scale.setScalar(0.9); }
  const gt = S.troffer(14.2, 2.0, GH - 0.02, 0, { power: 0.6 }); gt.I = 1.5; gt.area = 0.65; gt.lensE = 2.0; gt.zone = 'garage';
  // 车库外：雨中的停车场 + 一盏路灯
  const lot = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(40, 30).rotateX(-Math.PI / 2), 8, 6), new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.18, color: 0x7a7a7a, envMapIntensity: 1.3 })); lot.position.set(17, 0, 23); lot.receiveShadow = true; scene.add(lot);
  S.outdoorFix.push({ pos: V3(17.5, 3.2, 8.6), color: 0xffc070, I: 4, angle: 1.0 });
  S.terrainY = () => 0; makeRain(S, 1600);
  S.propsReady = resolveProps(S);
  S.lights = makeLightRig(scene, {});
  S.indoor = (x, z, y = 1) => x > -0.05 && x < 22.05 && z > -0.05 && z < 8.05 && y < (x > 12.1 ? GH : H) + 0.3;
  S.zoneOf = (x) => x > 12.1 ? 'garage' : 'office';
  S.ceilingAt = (x) => x > 12.1 ? GH : H;
  S.groundY = () => 0;
  S.bounds = [0.2, 0.2, 21.8, 30];
  S.bakeRegion = { x0: -0.4, x1: 22.4, z0: -0.4, z1: 8.3, y0: -0.2, y1: GH + 0.2 };
  S.ambIn = { hemi: 0.2, sky: 0xc9d2cc, gnd: 0x55594f, moon: 0, fog: [0x0b0e10, 0.01] };
  S.ambOut = { hemi: 0.04, sky: 0x4a5868, gnd: 0x141614, moon: 0.04, fog: [0x0b1117, 0.04] };
  S.update = (dt, cam) => { if (S.updateRain) S.updateRain(dt, cam); };
  return S;
}
