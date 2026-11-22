// prologue-props.js — 序章实验室里的细节道具（1983 年政府实验室的设备）
//   CRT 显示器（弧面屏 + 玻璃反光 + 旋钮）、开盘录音机（带辐条窗口的磁带盘、磁头、VU 表）、
//   机柜面板（旋钮 / 拨杆开关 / 跳线盘 + 垂下来的跳线）、控制台上的杂物（键盘、电话、烟灰缸、马克杯、记录本）。
//   全部程序生成，倒角盒子 + 车削体，材质有限几种，方便合批 / 烘焙。
import * as THREE from './vendor/three.module.min.js';
import { roundedBox } from './prologue-set.js';

const TAU = Math.PI * 2;
let seed = 4011;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export function propMaterials() {
  const M = {};
  M.beige = new THREE.MeshStandardMaterial({ color: 0xc9c0a8, roughness: 0.55 });        // 设备外壳（米色烤漆）
  M.beigeDark = new THREE.MeshStandardMaterial({ color: 0x8f8775, roughness: 0.6 });
  M.panel = new THREE.MeshStandardMaterial({ color: 0x4a4f4d, roughness: 0.5, metalness: 0.3 }); // 面板（深灰）
  M.alu = new THREE.MeshStandardMaterial({ color: 0xb8bcbc, roughness: 0.35, metalness: 0.85 }); // 拉丝铝
  M.blackPl = new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.45 });
  M.knob = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.3, metalness: 0.2 });
  M.reel = new THREE.MeshStandardMaterial({ color: 0x8c9296, roughness: 0.3, metalness: 0.9, side: THREE.DoubleSide });
  M.tape = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.35 });
  M.cable = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 });
  M.cableG = new THREE.MeshStandardMaterial({ color: 0x5d6a52, roughness: 0.6 });
  M.cableR = new THREE.MeshStandardMaterial({ color: 0x7a2a22, roughness: 0.6 });
  M.paper = new THREE.MeshStandardMaterial({ color: 0xefeadb, roughness: 0.95 });
  M.mug = new THREE.MeshStandardMaterial({ color: 0x8a2c22, roughness: 0.4 });
  M.phone = new THREE.MeshStandardMaterial({ color: 0x5a5148, roughness: 0.4 });
  M.glassCRT = new THREE.MeshStandardMaterial({ color: 0x0a0d0c, roughness: 0.04, metalness: 0.0, transparent: true, opacity: 0.22, envMapIntensity: 2.2, depthWrite: false });
  M.ledR = new THREE.MeshBasicMaterial({ color: 0xff3020 }); M.ledG = new THREE.MeshBasicMaterial({ color: 0x40ff70 }); M.ledA = new THREE.MeshBasicMaterial({ color: 0xffb030 });
  M.meter = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#e9dcb2'; g.fillRect(0, 0, 128, 64); g.strokeStyle = '#2a2418'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(64, 70, 50, Math.PI * 1.18, Math.PI * 1.82); g.stroke();
    for (let i = 0; i <= 10; i++) { const a = Math.PI * (1.18 + 0.064 * i); g.beginPath(); g.moveTo(64 + Math.cos(a) * 50, 70 + Math.sin(a) * 50); g.lineTo(64 + Math.cos(a) * (i % 5 ? 45 : 41), 70 + Math.sin(a) * (i % 5 ? 45 : 41)); g.stroke(); }
    g.strokeStyle = '#b3261c'; g.lineWidth = 3; g.beginPath(); g.arc(64, 70, 50, Math.PI * 1.66, Math.PI * 1.82); g.stroke();
    g.fillStyle = '#2a2418'; g.font = 'bold 11px Arial'; g.textAlign = 'center'; g.fillText('VU', 64, 52);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: t, color: 0xb8ad8a }); m.userData.bakeEmit = 0.5; return m;
  })();
  return M;
}

const add = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; m.userData.prop = true; parent.add(m); return m; };
const rb = (w, h, d, r = 0.008) => roundedBox(w, h, d, r);
const cyl = (r, h, s = 16) => new THREE.CylinderGeometry(r, r, h, s);

// 旋钮：带一圈刻线的小黑旋钮（面朝 +z）
export function knob(parent, M, x, y, z, r = 0.012) {
  const k = add(parent, new THREE.CylinderGeometry(r * 0.85, r, r * 1.1, 14), M.knob, x, y, z + r * 0.55, Math.PI / 2);
  add(parent, new THREE.BoxGeometry(r * 0.18, r * 0.9, 0.002), M.alu, x, y + r * 0.35, z + r * 1.12);
  return k;
}
// 拨杆开关
export function toggle(parent, M, x, y, z) {
  add(parent, cyl(0.006, 0.006, 10), M.alu, x, y, z + 0.003, Math.PI / 2);
  add(parent, new THREE.CylinderGeometry(0.0018, 0.0025, 0.022, 6), M.alu, x, y + 0.006, z + 0.012, Math.PI / 2 - 0.5);
}

// CRT 显示器：screenMat 一般是 MeshBasicMaterial（画布贴图），屏幕面朝 +z
export function crtMonitor(M, screenMat, { w = 0.46, h = 0.4, d = 0.44 } = {}) {
  const g = new THREE.Group();
  add(g, rb(w, h, d * 0.55, 0.02), M.beige, 0, h / 2, -d * 0.2);
  // 显像管的屁股：前大后小的四棱台（老式 CRT 的剪影就靠它）
  const neck = new THREE.CylinderGeometry(w * 0.2, w * 0.6, d * 0.62, 4, 1);
  neck.rotateY(Math.PI / 4); neck.rotateX(-Math.PI / 2); neck.scale(1, h / w * 0.95, 1);
  add(g, neck, M.beige, 0, h * 0.5, -d * 0.74);
  add(g, rb(w * 0.18, h * 0.18, 0.05, 0.01), M.beigeDark, 0, h * 0.5, -d * 1.06);
  add(g, rb(w * 0.96, h * 0.92, 0.04, 0.012), M.beigeDark, 0, h / 2, d * 0.07);          // 前框
  // 弧面屏：球面的一小块
  const R = 0.9, sw = w * 0.74, sh = h * 0.6;
  const phi = sw / R, th = sh / R;
  const scrG = new THREE.SphereGeometry(R, 20, 14, Math.PI / 2 - phi / 2, phi, Math.PI / 2 - th / 2, th);
  scrG.translate(0, 0, -R);                                   // 球面这一小块的 UV 本来就是 0..1，正面朝 +z
  const scr = new THREE.Mesh(scrG, screenMat); scr.position.set(0, h * 0.53, d * 0.095); g.add(scr);
  const gl = new THREE.Mesh(scrG, M.glassCRT); gl.position.copy(scr.position); gl.position.z += 0.003; gl.renderOrder = 3; g.add(gl);
  for (let i = 0; i < 3; i++) knob(g, M, -w * 0.3 + i * 0.05, h * 0.12, d * 0.09, 0.009);
  add(g, rb(0.05, 0.012, 0.004, 0.002), M.ledG, w * 0.33, h * 0.12, d * 0.092).castShadow = false;
  g.userData.screen = scr;
  return g;
}

// 开盘录音机（立式，机柜里那种）：reels[] 返回给外面转
export function reelDeck(M, { w = 0.56, h = 0.62 } = {}) {
  const g = new THREE.Group(), reels = [];
  add(g, rb(w, h, 0.2, 0.01), M.beige, 0, 0, -0.1);
  add(g, new THREE.BoxGeometry(w * 0.96, h * 0.95, 0.008), M.alu, 0, 0, 0.004);
  // 带三个窗口的磁带盘：外圈 + 3 根辐条 + 毂 + 磁带卷
  const ringShape = new THREE.Shape(); ringShape.absarc(0, 0, 0.135, 0, TAU, false);
  const hole = new THREE.Path(); hole.absarc(0, 0, 0.122, 0, TAU, true); ringShape.holes.push(hole);
  const ringG = new THREE.ExtrudeGeometry(ringShape, { depth: 0.004, bevelEnabled: false, curveSegments: 28 });
  for (const sx of [-1, 1]) {
    const r = new THREE.Group(); r.position.set(sx * w * 0.24, h * 0.18, 0.02); g.add(r);
    add(r, cyl(0.085 + rnd() * 0.02, 0.012, 28), M.tape, 0, 0, 0.012, Math.PI / 2);      // 磁带卷
    for (const zz of [0, 0.024]) {
      add(r, ringG, M.reel, 0, 0, zz);
      for (let k = 0; k < 3; k++) { const s = add(r, new THREE.BoxGeometry(0.018, 0.11, 0.004), M.reel, 0, 0, zz + 0.002); s.rotation.z = k * TAU / 3; s.geometry.translate(0, 0.0, 0); s.position.set(Math.sin(k * TAU / 3) * 0.065, Math.cos(k * TAU / 3) * 0.065, zz + 0.002); }
    }
    add(r, cyl(0.022, 0.03, 12), M.alu, 0, 0, 0.012, Math.PI / 2);
    reels.push(r);
  }
  // 磁头组 + 导轮 + 走带的磁带
  add(g, rb(0.16, 0.06, 0.03, 0.006), M.panel, 0, -h * 0.07, 0.02);
  for (const sx of [-1, 1]) add(g, cyl(0.012, 0.025, 12), M.alu, sx * 0.11, -h * 0.07, 0.025, Math.PI / 2);
  for (const sx of [-1, 1]) { const t = add(g, new THREE.BoxGeometry(0.003, 0.16, 0.006), M.tape, sx * 0.17, h * 0.03, 0.03); t.rotation.z = sx * 0.6; }
  add(g, new THREE.BoxGeometry(0.22, 0.003, 0.006), M.tape, 0, -h * 0.04, 0.032);
  // 走带键 + 两块 VU 表
  const cols = [M.blackPl, M.blackPl, M.ledR, M.blackPl, M.blackPl];
  for (let i = 0; i < 5; i++) add(g, rb(0.04, 0.022, 0.016, 0.003), i === 2 ? M.ledR : cols[i], -0.1 + i * 0.05, -h * 0.32, 0.012);
  for (const sx of [-1, 1]) add(g, new THREE.PlaneGeometry(0.09, 0.045), M.meter, sx * 0.17, -h * 0.2, 0.009).castShadow = false;
  for (let i = 0; i < 4; i++) knob(g, M, -0.18 + i * 0.12, -h * 0.42, 0.008, 0.01);
  g.userData.reels = reels;
  return g;
}

// 机柜面板：一排旋钮 / 开关 / 指示灯，装在 x∈[-w/2, w/2] 的面上（面朝 +z）
export function rackPanel(M, w, h, kind = 'knobs', leds = []) {
  const g = new THREE.Group();
  add(g, new THREE.BoxGeometry(w * 0.97, h * 0.94, 0.006), M.panel, 0, 0, 0.003);
  // 机架耳朵 + 螺丝
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) add(g, cyl(0.004, 0.003, 8), M.alu, sx * w * 0.45, sy * h * 0.38, 0.007, Math.PI / 2).castShadow = false;
  if (kind === 'knobs') {
    const n = Math.max(2, Math.floor(w / 0.09));
    for (let i = 0; i < n; i++) knob(g, M, -w * 0.4 + i * (w * 0.8 / (n - 1)), h * 0.1, 0.006, 0.011 + (i % 3 === 0 ? 0.004 : 0));
    for (let i = 0; i < n; i++) toggle(g, M, -w * 0.4 + i * (w * 0.8 / (n - 1)), -h * 0.22, 0.006);
  } else if (kind === 'leds') {
    for (let r = 0; r < 2; r++) for (let i = 0; i < 12; i++) {
      const m = add(g, new THREE.PlaneGeometry(0.012, 0.012), [M.ledR, M.ledG, M.ledA][(i + r) % 3], -w * 0.42 + i * (w * 0.84 / 11), h * (0.18 - r * 0.3), 0.0075);
      m.castShadow = false; m.userData.dyn = true; leds.push({ m, rate: 0.4 + rnd() * 3, ph: rnd() * 10 });
    }
  } else if (kind === 'patch') {
    for (let r = 0; r < 3; r++) for (let i = 0; i < 14; i++) add(g, cyl(0.004, 0.004, 8), M.blackPl, -w * 0.42 + i * (w * 0.84 / 13), h * (0.25 - r * 0.25), 0.007, Math.PI / 2).castShadow = false;
  } else if (kind === 'meters') {
    for (let i = 0; i < 3; i++) add(g, new THREE.PlaneGeometry(w * 0.22, h * 0.5), M.meter, -w * 0.3 + i * w * 0.3, 0.02, 0.0075).castShadow = false;
  }
  return g;
}

// 跳线：从 a 垂到 b（世界坐标），下垂 sag
export function cable(parent, M, a, b, sag = 0.15, mat = null, r = 0.005) {
  const mid = a.clone().add(b).multiplyScalar(0.5); mid.y -= sag;
  const curve = new THREE.CatmullRomCurve3([a, a.clone().lerp(mid, 0.5).setY((a.y + mid.y) / 2 - sag * 0.2), mid, b.clone().lerp(mid, 0.5).setY((b.y + mid.y) / 2 - sag * 0.2), b]);
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, r, 6, false), mat || M.cable); m.castShadow = true; m.receiveShadow = true; m.userData.prop = true;
  parent.add(m); return m;
}

// 控制台桌面上的杂物
export function deskClutter(parent, M, x, y, z) {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
  // 终端键盘
  const kb = add(g, rb(0.46, 0.035, 0.18, 0.008), M.beige, -0.2, 0.018, 0.05, 0.08);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 13; i++) add(g, rb(0.026, 0.012, 0.026, 0.003), r === 3 && i > 3 && i < 9 ? M.beigeDark : M.beigeDark, -0.2 - 0.19 + i * 0.031, 0.04 + r * 0.0025, 0.05 + 0.055 - r * 0.033, 0.08).castShadow = false;
  // 拨号电话（机身 + 听筒 + 拨号盘）
  add(g, rb(0.18, 0.08, 0.22, 0.03), M.phone, 0.35, 0.04, 0.0);
  add(g, cyl(0.045, 0.008, 20), M.blackPl, 0.35, 0.084, 0.04).rotation.x = -0.25;
  const hs = add(g, rb(0.21, 0.04, 0.05, 0.018), M.phone, 0.35, 0.1, -0.06);
  cable(g, M, new THREE.Vector3(0.28, 0.08, -0.06), new THREE.Vector3(0.24, 0.02, 0.06), 0.05, M.phone, 0.003);
  // 马克杯、烟灰缸 + 烟头、一沓记录纸、圆珠笔
  const mug = add(g, new THREE.CylinderGeometry(0.04, 0.036, 0.095, 18, 1, true), M.mug, 0.62, 0.048, 0.05); mug.material = M.mug;
  add(g, new THREE.CircleGeometry(0.036, 18), M.tape, 0.62, 0.085, 0.05, -Math.PI / 2);
  add(g, new THREE.TorusGeometry(0.025, 0.007, 8, 14, Math.PI), M.mug, 0.665, 0.05, 0.05, 0, 0, -Math.PI / 2);
  add(g, new THREE.CylinderGeometry(0.06, 0.05, 0.025, 16), new THREE.MeshStandardMaterial({ color: 0x3b4a44, roughness: 0.15, metalness: 0.1 }), 0.1, 0.012, -0.12);
  for (let i = 0; i < 3; i++) add(g, cyl(0.0035, 0.03, 6), M.paper, 0.1 + Math.cos(i * 2) * 0.03, 0.028, -0.12 + Math.sin(i * 2) * 0.03, 0, i, Math.PI / 2 - 0.3);
  for (let i = 0; i < 6; i++) add(g, new THREE.BoxGeometry(0.21, 0.002, 0.28), M.paper, -0.65 + (rnd() - 0.5) * 0.02, 0.001 + i * 0.0021, 0.0 + (rnd() - 0.5) * 0.02, 0, (rnd() - 0.5) * 0.12, 0).castShadow = false;
  add(g, cyl(0.004, 0.14, 6), M.blackPl, -0.6, 0.016, 0.02, 0, 0.6, Math.PI / 2);
  return g;
}
