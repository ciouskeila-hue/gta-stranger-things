// prologue-props.js — 序章实验室里的细节道具（1983 年政府实验室的设备）
//   CRT 显示器（弧面屏 + 玻璃反光 + 旋钮）、开盘录音机（带辐条窗口的磁带盘、磁头、VU 表）、
//   机柜面板（旋钮 / 拨杆开关 / 跳线盘 + 垂下来的跳线）、控制台上的杂物（键盘、电话、烟灰缸、马克杯、记录本）。
//   全部程序生成，倒角盒子 + 车削体，材质有限几种，方便合批 / 烘焙。
import * as THREE from './vendor/three.module.min.js';
import { roundedBox, blobMaterial } from './prologue-set.js';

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
  for (const m of [M.ledR, M.ledG, M.ledA]) m.color.multiplyScalar(0.5);   // 指示灯降亮：别比灯盘还抢眼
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
  { const wr = wearTextures(); for (const m of [M.beige, M.beigeDark]) { m.map = wr.map; m.roughnessMap = wr.rough; } }
  return M;
}

// ---------------------------------------------------------------- 序章专用细化（labifyProps(M) 之后 M.lab = true；act1 等其他关卡不调用，外观不变）
//   VU 表压暗 + 表针 / 表框内阴影；面板拉丝 + 磨损贴图；指示灯三档亮度 + 熄灭的灯；面板丝印标签；CRT 后壳散热槽 / 接缝 / 铭牌
const lrng = s => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const LABELS = ['GAIN', 'LEVEL', 'CH 1', 'CH 2', 'CH 3', 'CH 4', 'PWR', 'FILTER', 'SYNC', 'SWEEP', 'TRIG', 'MODE', 'H.V.', 'ALARM', 'RESET', 'CAL',
  'EEG', 'EMG', 'BIAS', 'ZERO', 'SENS', 'OFFSET', 'TAPE', 'MON', 'LOCK', 'TEST', 'AUX', 'LINE', 'PEAK', 'HOLD', 'RANGE', 'STBY'];
export function labifyProps(M) {
  if (M.lab) return M;
  M.lab = true; M.labR = lrng(5309);
  // VU 表：以前是 0xb8ad8a 的不受光材质，灯下像一块发亮的黄贴纸 → 压到 0x857c63，表盘上画表针、表框压出的内阴影
  { const [c, g] = cvs(256, 128);
    g.fillStyle = '#d6caa2'; g.fillRect(0, 0, 256, 128);   // r3：表盘底色降亮度 / 饱和度（原 #e4d6aa）
    g.strokeStyle = '#2a2418'; g.lineWidth = 2.5; g.beginPath(); g.arc(128, 140, 100, Math.PI * 1.18, Math.PI * 1.82); g.stroke();
    for (let i = 0; i <= 20; i++) { const a = Math.PI * (1.18 + 0.032 * i), L = i % 5 ? 7 : 14; g.lineWidth = i % 5 ? 1.5 : 2.5; g.beginPath(); g.moveTo(128 + Math.cos(a) * 100, 140 + Math.sin(a) * 100); g.lineTo(128 + Math.cos(a) * (100 - L), 140 + Math.sin(a) * (100 - L)); g.stroke(); }
    g.strokeStyle = '#a8261c'; g.lineWidth = 6; g.beginPath(); g.arc(128, 140, 100, Math.PI * 1.66, Math.PI * 1.82); g.stroke();
    g.fillStyle = '#2a2418'; g.font = 'bold 20px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('VU', 128, 100);
    g.font = '12px "Helvetica Neue", Arial, sans-serif'; g.fillText('-20', 46, 58); g.fillText('0', 186, 44); g.fillText('+3', 222, 60);
    { const gr = g.createLinearGradient(0, 0, 0, 34); gr.addColorStop(0, 'rgba(0,0,0,.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 34); }
    for (const x of [0, 256]) { const gr = g.createLinearGradient(x, 0, x ? 236 : 20, 0); gr.addColorStop(0, 'rgba(0,0,0,.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 128); }
    // r2：表盘从不受光的 MeshBasic（暗场里一排整齐发亮的黄块）改成受光材质 + 很弱的背光自发光；表针三种读数，不再每块一模一样
    // r3：表针 2 → 4.5 px + 3 px 偏移投影，5 种读数铺满刻度弧；底色 / 背光每块不同（近景不再是一排整齐亮黄块）
    const mkVar = ([ang, col, ei]) => { const [c2, g2] = cvs(256, 128); g2.drawImage(c, 0, 0);
      const nx = 128 + Math.cos(Math.PI * ang) * 112, ny = 140 + Math.sin(Math.PI * ang) * 112;
      g2.lineCap = 'round'; g2.strokeStyle = 'rgba(0,0,0,.25)'; g2.lineWidth = 4.5; g2.beginPath(); g2.moveTo(131, 139); g2.lineTo(nx + 3, ny + 3); g2.stroke();
      g2.strokeStyle = '#101010'; g2.lineWidth = 4.5; g2.beginPath(); g2.moveTo(128, 136); g2.lineTo(nx, ny); g2.stroke();
      const t = new THREE.CanvasTexture(c2); t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.MeshStandardMaterial({ map: t, color: col, roughness: 0.35, emissive: 0xffe2a0, emissiveMap: t, emissiveIntensity: ei }); m.userData.bakeEmit = 0.12; return m; };   // bakeEmit 不动：和已烘焙 lightmap 一致
    M.meterVar = [[1.24, 0x857a5f, 0.015], [1.36, 0x7b7158, 0.010], [1.47, 0x8a7f63, 0.020], [1.58, 0x807559, 0.006], [1.70, 0x877c60, 0.014]].map(mkVar); M.meter = M.meterVar[1]; M.meterN = 0; }
  // 面板：横向拉丝 + 边缘发暗 + 几道亮划痕 + 手摸的油亮斑（面板每面 UV 0..1，横向拉伸也不怕）
  { const [c, g] = cvs(512, 128), R = lrng(2287);
    g.fillStyle = '#d6d6d4'; g.fillRect(0, 0, 512, 128);
    for (let y = 0; y < 128; y++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + R() * 0.05})`; g.fillRect(0, y, 512, 1); }
    for (const [x0, y0, x1, y1] of [[0, 0, 0, 14], [0, 128, 0, 114], [0, 0, 22, 0], [512, 0, 490, 0]]) { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(20,18,14,.35)'); gr.addColorStop(1, 'rgba(20,18,14,0)'); g.fillStyle = gr; g.fillRect(0, 0, 512, 128); }
    g.lineCap = 'round'; for (let i = 0; i < 26; i++) { const x = R() * 512, y = R() * 128, a = (R() - 0.5) * 0.8, L = 6 + R() * 40; g.strokeStyle = `rgba(255,255,255,${0.12 + R() * 0.2})`; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
    for (let i = 0; i < 5; i++) { const x = R() * 512, y = R() * 128, r = 10 + R() * 26, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 512, 128); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    M.panel.map = t; M.panel.needsUpdate = true; }
  // 指示灯：每种颜色三档亮度（0.42 / 0.30 / 0.20，原来统一 0.5）+ 熄灭的灯
  M.ledVar = [0xff3020, 0x40ff70, 0xffb030].map(hx => [0.42, 0.3, 0.2].map(k => { const m = new THREE.MeshBasicMaterial({ color: hx }); m.color.multiplyScalar(k); return m; }));
  M.ledOff = new THREE.MeshStandardMaterial({ color: 0x2a1d16, roughness: 0.3 });
  // 丝印标签图集：4 列 × 8 行，米白字、透明底
  { const [c, g] = cvs(512, 128); g.clearRect(0, 0, 512, 128); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 12px "DIN Condensed", "Arial Narrow", Arial, sans-serif';
    LABELS.forEach((t, i) => g.fillText(t, (i % 4) * 128 + 64, ((i / 4) | 0) * 16 + 8.5));
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    M.label = new THREE.MeshStandardMaterial({ map: t, color: 0xd9d4c4, alphaTest: 0.35, roughness: 0.6 }); }
  // CRT 后壳：散热槽（侧面 / 顶面）、背面铭牌 + 螺丝；法线贴图让槽有深度
  { const mk = back => { const [c, g] = cvs(256, 256), [hc, hg] = cvs(256, 256), R = lrng(back ? 611 : 977);
      g.fillStyle = back ? '#cdc7b5' : '#f2f0ea'; g.fillRect(0, 0, 256, 256); hg.fillStyle = '#c0c0c0';   // r2：背板底色压一档，铭牌才和底色分得开 hg.fillRect(0, 0, 256, 256);
      const slots = (y0, n, x0, x1) => { for (let i = 0; i < n; i++) { const y = y0 + i * 14; g.fillStyle = '#211f1b'; g.fillRect(x0, y, x1 - x0, 6); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x0, y + 6, x1 - x0, 1.2); hg.fillStyle = '#202020'; hg.fillRect(x0, y, x1 - x0, 6); } };
      if (back) {
        slots(176, 5, 40, 216);
        g.fillStyle = '#efe9d4'; g.fillRect(64, 40, 128, 84); g.strokeStyle = '#3d3a32'; g.lineWidth = 2.5; g.strokeRect(66, 42, 124, 80); hg.fillStyle = '#d4d4d4'; hg.fillRect(64, 40, 128, 84);   // 铭牌：亮底深框 + 高度图里凸起 1 档
        g.fillStyle = '#2b2a26'; g.textAlign = 'center'; g.font = 'bold 13px Arial'; g.fillText('MODEL 4110', 128, 60); g.font = '10px Arial'; g.fillText('SER. 83-0457', 128, 78); g.fillText('117 V  60 Hz  1.2 A', 128, 93);
        g.fillStyle = '#9c1d16'; g.font = 'bold 9px Arial'; g.fillText('CAUTION · HIGH VOLTAGE', 128, 112);
        for (const [x, y] of [[24, 24], [232, 24], [24, 232], [232, 232]]) { g.fillStyle = '#8b8b86'; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); g.fillStyle = '#333'; g.fillRect(x - 5, y - 0.8, 10, 1.6); hg.fillStyle = '#e0e0e0'; hg.beginPath(); hg.arc(x, y, 6, 0, Math.PI * 2); hg.fill(); }
      } else slots(40, 12, 36, 220);
      for (let i = 0; i < 1200; i++) { g.fillStyle = `rgba(70,62,48,${0.05 * R()})`; g.fillRect(R() * 256, R() * 256, 1.5, 1.5); }
      { const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(80,70,50,.10)'); gr.addColorStop(1, 'rgba(80,70,50,.22)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
      const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
      // 高度图 → 法线（简单差分）
      const d = hg.getImageData(0, 0, 256, 256).data, [nc, ng] = cvs(256, 256), img = ng.createImageData(256, 256), H = (x, y) => d[(((y + 256) % 256) * 256 + ((x + 256) % 256)) * 4] / 255;
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const dx = (H(x + 1, y) - H(x - 1, y)) * 2.5, dy = (H(x, y + 1) - H(x, y - 1)) * 2.5, l = Math.hypot(dx, dy, 1), i = (y * 256 + x) * 4; img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255; }
      ng.putImageData(img, 0, 0);
      return new THREE.MeshStandardMaterial({ color: 0x8a8270, map, normalMap: new THREE.CanvasTexture(nc), roughness: 0.6 }); };
    M.crtVent = mk(false); M.crtBack = mk(true); }
  return M;
}
const _labelGeo = new Map();
function labelGeo(i, w, h) {
  const key = i + ':' + w.toFixed(4) + ':' + h.toFixed(4); if (_labelGeo.has(key)) return _labelGeo.get(key);
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, c = i % 4, r = (i >> 2) % 8;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, (c + uv.getX(k)) / 4, 1 - (r + 1) / 8 + uv.getY(k) / 8);
  _labelGeo.set(key, g); return g;
}
const add = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; m.userData.prop = true; parent.add(m); return m; };
const rb = (w, h, d, r = 0.008) => roundedBox(w, h, d, r);
const cyl = (r, h, s = 16) => new THREE.CylinderGeometry(r, r, h, s);

// 外壳磨损：一面一张（倒角盒子的 UV 是每面 0..1）。边缘积灰发暗、棱角掉漆、划痕、手摸处发亮
let _wear = null;
export function wearTextures() {
  if (_wear) return _wear;
  let s = 7717; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);   // 自己的随机数，不动模块 rnd
  const S = 256, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return [c, c.getContext('2d')]; };
  const [c, g] = mk(), [rc, rg] = mk();
  g.fillStyle = '#f4f4f2'; g.fillRect(0, 0, S, S);
  rg.fillStyle = '#e0e0e0'; rg.fillRect(0, 0, S, S);
  for (const [x0, y0, x1, y1] of [[0, 0, 0, 40], [0, S, 0, S - 40], [0, 0, 40, 0], [S, 0, S - 40, 0]]) {
    const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(85,74,52,.38)'); gr.addColorStop(1, 'rgba(85,74,52,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
  }
  for (let i = 0; i < 16; i++) { const x = r() * S, y = r() * S, rr = 15 + r() * 60, gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(95,85,60,${0.05 + r() * 0.1})`); gr.addColorStop(1, 'rgba(95,85,60,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  for (let i = 0; i < 6; i++) { const x = r() * S, y = r() * S, rr = 30 + r() * 60, gr = rg.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(120,120,120,.6)'); gr.addColorStop(1, 'rgba(120,120,120,0)'); rg.fillStyle = gr; rg.fillRect(0, 0, S, S); }
  g.lineCap = rg.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    const x = r() * S, y = r() * S, a = r() * TAU, L = 4 + r() * 36, light = r() < 0.5;
    g.strokeStyle = light ? 'rgba(255,255,250,.35)' : 'rgba(45,38,25,.22)'; g.lineWidth = 0.6 + r() * 0.8;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
    rg.strokeStyle = 'rgba(255,255,255,.6)'; rg.lineWidth = 1; rg.beginPath(); rg.moveTo(x, y); rg.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); rg.stroke();
  }
  for (let i = 0; i < 160; i++) { const e = r() * 4 | 0, u = r() * S, v = r() * 7; const [x, y] = e === 0 ? [u, v] : e === 1 ? [u, S - v] : e === 2 ? [v, u] : [S - v, u];
    g.fillStyle = `rgba(70,62,48,${0.2 + r() * 0.35})`; g.beginPath(); g.arc(x, y, 0.6 + r() * 1.8, 0, TAU); g.fill(); }
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(60,55,40,${0.06 * r()})`; g.fillRect(r() * S, r() * S, 1, 1); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return (_wear = { map, rough: new THREE.CanvasTexture(rc) });
}
// 前大后小的倒角盒子（CRT 后壳）：沿 -z 收窄，法线按变形的逆转置修正，倒角仍是圆的
function taperBox(w, h, d, r, k) {
  const g = roundedBox(w, h, d, r).clone(), P = g.attributes.position, N = g.attributes.normal, sp = (1 - k) / d, n = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), s = k + (1 - k) * (P.getZ(i) / d + 0.5);
    P.setXY(i, x * s, y * s);
    n.set(N.getX(i) / s, N.getY(i) / s, 0); n.z = N.getZ(i) - sp * (x * n.x + y * n.y); n.normalize(); N.setXYZ(i, n.x, n.y, n.z);
  }
  P.needsUpdate = N.needsUpdate = true; g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}
// 旋钮：带一圈刻线的小黑旋钮（面朝 +z）
export function knob(parent, M, x, y, z, r = 0.012) {
  // 软投影：灯在头顶，影子落在面板上、旋钮偏下一点
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(r * 3.4, r * 3.8), blobMaterial(0.55)); sh.position.set(x + r * 0.12, y - r * 0.5, z + 0.0008); sh.renderOrder = 1; sh.userData.prop = true; parent.add(sh);
  add(parent, new THREE.CylinderGeometry(r * 1.22, r * 1.32, r * 0.32, 18), M.knob, x, y, z + r * 0.16, Math.PI / 2);   // 底座裙边
  const k = add(parent, new THREE.CylinderGeometry(r * 0.72, r * 0.92, r * 1.25, 18), M.knob, x, y, z + r * 0.32 + r * 0.625, Math.PI / 2);   // 前小后大，侧面接得到光
  add(parent, new THREE.BoxGeometry(r * 0.16, r * 0.62, 0.0015), M.alu, x, y + r * 0.36, z + r * 1.57 + 0.0008);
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
  add(g, rb(w, h, d * 0.55, 0.03), M.beige, 0, h / 2, -d * 0.2);
  // 显像管后壳：前大后小、四角倒圆、深一号的米色 + 磨损（以前的四棱台在灯下是一整块白）
  add(g, taperBox(w * 0.84, h * 0.8, d * 0.62, 0.04, 0.36), M.beigeDark, 0, h * 0.5, -d * 0.74);
  // 顶面靠后的散热百叶
  for (let i = 0; i < 7; i++) add(g, new THREE.BoxGeometry(w * 0.55, 0.003, 0.007), M.blackPl, 0, h + 0.0004, -d * 0.1 - i * d * 0.045).castShadow = false;
  if (!M.lab) add(g, rb(w * 0.18, h * 0.18, 0.05, 0.01), M.beigeDark, 0, h * 0.5, -d * 1.06);
  else {
    // 序章：后壳两侧贴散热槽（贴在锥形后壳表面外 1.2 mm，沿锥度分 8 段，不歪）+ 背面铭牌；尾部接口座缩小挪到下面，不挡铭牌
    const W = w * 0.84, Hh = h * 0.8, D = d * 0.62, k = 0.36, zc = -d * 0.74, yc = h * 0.5, N = 8;
    for (const sx of [-1, 1]) {
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N, s = k + (1 - k) * t, z = zc + (t - 0.5) * D, x = sx * (W / 2 * s + 0.0012), hh = Hh / 2 * s * 0.7, u = sx > 0 ? 1 - t : t;
        pos.push(x, yc - hh, z, x, yc + hh, z); uv.push(u, 0, u, 1);
        if (i) { const a = (i - 1) * 2; idx.push(...(sx > 0 ? [a, a + 1, a + 2, a + 1, a + 3, a + 2] : [a, a + 2, a + 1, a + 1, a + 2, a + 3])); }
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      add(g, geo, M.crtVent, 0, 0, 0).castShadow = false;
    }
    add(g, new THREE.PlaneGeometry(W * k * 0.94, Hh * k * 0.94), M.crtBack, 0, yc, zc - D / 2 - 0.0012, 0, Math.PI, 0).castShadow = false;   // r2：0.78 → 0.94，铭牌 / 散热槽占满背面
    { // r2：锥形后壳顶面也贴一条散热槽（从后上方看，原来是一整块光板）
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= N; i++) { const t = i / N, s = k + (1 - k) * t, z = zc + (t - 0.5) * D, y = yc + Hh / 2 * s + 0.0012, hw = W / 2 * s * 0.7;
        pos.push(-hw, y, z, hw, y, z); uv.push(t, 0, t, 1);
        if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      add(g, geo, M.crtVent, 0, 0, 0).castShadow = false; }
    add(g, rb(w * 0.12, h * 0.05, 0.035, 0.006), M.beigeDark, 0, yc - Hh * k * 0.31, zc - D / 2 - 0.016);
  }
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
  // 接触阴影：压在桌面 / 推车顶上
  { const b = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.12, d * 1.35), blobMaterial(0.6)); b.rotation.x = -Math.PI / 2; b.position.set(0, 0.0015, -d * 0.48); b.renderOrder = 1; b.userData.prop = true; g.add(b); }
  g.userData.screen = scr;
  return g;
}

// 开盘录音机（立式，机柜里那种）：reels[] 返回给外面转
export function reelDeck(M, { w = 0.56, h = 0.62 } = {}) {
  const g = new THREE.Group(), reels = [];
  add(g, rb(w, h, 0.2, 0.01), M.lab ? M.beigeDark : M.beige, 0, 0, -0.1);
  // r3：序章控制室里录音机背对试验室、后仰迎着顶灯 → 原来是一整块 0.5 m 的亮米色平板（brief 里说的"中间 CRT 白背板"其实是它）
  //   和 CRT 后壳一致：深一号机壳 + 背板贴散热槽 / 铭牌 / 螺丝（prop，不进图集；不调用 rnd）
  if (M.lab && M.crtBack) add(g, new THREE.PlaneGeometry(w * 0.92, h * 0.92), M.crtBack, 0, 0, -0.2 - 0.0012, 0, Math.PI, 0).castShadow = false;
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
  add(g, rb(w * 0.97, h * 0.94, 0.006, 0.0022), M.panel, 0, 0, 0.003);
  // 机架耳朵 + 螺丝
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) add(g, cyl(0.004, 0.003, 8), M.alu, sx * w * 0.45, sy * h * 0.38, 0.007, Math.PI / 2).castShadow = false;
  if (M.lab) return labPanel(g, M, w, h, kind, leds);
  if (kind === 'knobs') {
    const n = Math.max(2, Math.floor(w / 0.09));
    for (let i = 0; i < n; i++) knob(g, M, -w * 0.4 + i * (w * 0.8 / (n - 1)), h * 0.1, 0.006, 0.011 + (i % 3 === 0 ? 0.004 : 0));
    for (let i = 0; i < n; i++) toggle(g, M, -w * 0.4 + i * (w * 0.8 / (n - 1)), -h * 0.22, 0.006);
  } else if (kind === 'leds') {
    for (let r = 0; r < 2; r++) for (let i = 0; i < 12; i++) {
      const m = add(g, new THREE.PlaneGeometry(0.012, 0.012), [M.ledR, M.ledG, M.ledA][(i + r) % 3], -w * 0.42 + i * (w * 0.84 / 11), h * (0.18 - r * 0.3), 0.0075);
      m.castShadow = false; m.userData.dyn = true; leds.push({ m, rate: 0.4 + rnd() * 3, ph: rnd() * 10 });
      add(g, new THREE.RingGeometry(0.0062, 0.0095, 14), M.blackPl, m.position.x, m.position.y, 0.0068).castShadow = false;   // 灯座黑圈
    }
  } else if (kind === 'patch') {
    for (let r = 0; r < 3; r++) for (let i = 0; i < 14; i++) add(g, cyl(0.004, 0.004, 8), M.blackPl, -w * 0.42 + i * (w * 0.84 / 13), h * (0.25 - r * 0.25), 0.007, Math.PI / 2).castShadow = false;
  } else if (kind === 'meters') {
    for (let i = 0; i < 3; i++) add(g, new THREE.PlaneGeometry(w * 0.22, h * 0.5), M.meter, -w * 0.3 + i * w * 0.3, 0.02, 0.0075).castShadow = false;
  }
  return g;
}

// 序章版面板内容：旋钮上方有丝印标签、拨杆开关带六角螺母和软投影、指示灯分组 + 亮度不一 + 有几颗不亮、VU 表有黑框
function labLabel(g, M, x, y, z, w = 0.034, h = 0.0085) { const m = add(g, labelGeo((M.labR() * LABELS.length) | 0, w, h), M.label, x, y, z); m.castShadow = false; return m; }
function labPanel(g, M, w, h, kind, leds) {
  const R = M.labR;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const sl = add(g, new THREE.BoxGeometry(0.006, 0.0012, 0.001), M.blackPl, sx * w * 0.45, sy * h * 0.38, 0.0087, 0, 0, R() * Math.PI); sl.castShadow = false; }   // 螺丝的一字槽
  if (kind === 'knobs') {
    const n = Math.max(2, Math.floor(w / 0.09));
    for (let i = 0; i < n; i++) {
      const x = -w * 0.4 + i * (w * 0.8 / (n - 1)), r = 0.011 + (i % 3 === 0 ? 0.004 : 0);
      knob(g, M, x, h * 0.1, 0.006, r);
      labLabel(g, M, x, h * 0.1 + r * 1.32 + 0.0075, 0.0062);
      toggle(g, M, x, -h * 0.22, 0.006);
      add(g, new THREE.CylinderGeometry(0.0078, 0.0078, 0.002, 6), M.alu, x, -h * 0.22, 0.0068, Math.PI / 2).castShadow = false;   // 六角螺母
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.016, 0.024), blobMaterial(0.4)); sh.position.set(x + 0.001, -h * 0.22 - 0.009, 0.0062); sh.renderOrder = 1; sh.userData.prop = true; g.add(sh);
    }
  } else if (kind === 'leds') {
    for (let gp = 0; gp < 3; gp++) labLabel(g, M, -w * 0.42 + gp * w * 0.3 + w * 0.0825, h * 0.36, 0.0062, 0.05);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 12; i++) {
      const x = -w * 0.42 + (i >> 2) * w * 0.3 + (i & 3) * w * 0.055, y = h * (0.12 - r * 0.3);
      add(g, new THREE.RingGeometry(0.0062, 0.0095, 14), M.blackPl, x, y, 0.0068).castShadow = false;   // 灯座黑圈
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.024), blobMaterial(0.3)); sh.position.set(x + 0.0008, y - 0.0035, 0.0063); sh.renderOrder = 1; sh.userData.prop = true; g.add(sh);
      const off = R() < 0.14, ci = R() < 0.55 ? 1 : (R() < 0.67 ? 2 : 0);
      const m = add(g, new THREE.PlaneGeometry(0.011, 0.011), off ? M.ledOff : M.ledVar[ci][(R() * 3) | 0], x, y, 0.0075); m.castShadow = false;
      if (!off) { m.userData.dyn = true; leds.push({ m, rate: 0.15 + R() * 2.4, ph: R() * 10 }); }
    }
  } else if (kind === 'patch') {
    for (let r = 0; r < 3; r++) { labLabel(g, M, -w * 0.47, h * (0.25 - r * 0.25), 0.0062, 0.022, 0.0075);
      for (let i = 0; i < 14; i++) add(g, cyl(0.004, 0.004, 8), M.blackPl, -w * 0.42 + i * (w * 0.84 / 13), h * (0.25 - r * 0.25), 0.007, Math.PI / 2).castShadow = false; }
  } else if (kind === 'meters') {
    for (let i = 0; i < 3; i++) {
      const mx = -w * 0.3 + i * w * 0.3, mw = w * 0.22, mh = h * 0.5;
      add(g, new THREE.PlaneGeometry(mw, mh), M.meterVar ? M.meterVar[(M.meterN++) % M.meterVar.length] : M.meter, mx, 0.02, 0.0075).castShadow = false;
      for (const [fw, fh, fx, fy] of [[mw + 0.008, 0.004, 0, mh / 2 + 0.002], [mw + 0.008, 0.004, 0, -mh / 2 - 0.002], [0.004, mh, -mw / 2 - 0.002, 0], [0.004, mh, mw / 2 + 0.002, 0]]) add(g, new THREE.BoxGeometry(fw, fh, 0.006), M.blackPl, mx + fx, 0.02 + fy, 0.009).castShadow = false;
      labLabel(g, M, mx, 0.02 - mh / 2 - 0.011, 0.0062);
    }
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
