// set-m08m09.js — m08「霍普不信」/ m09「州警」的场景（子代理 B）
//   buildM08：复用 act1-set 的警局（buildStation），加上证物台、录音机、现场记录卡、照片、毛巾、档案袋、湿脚印、水杯
//             （室内静态网格随警局壳一起烘焙：assets/act2/m08/lightmap.*）
//   buildM09：州界路口的雨夜：双车道公路 + 东去县道、界牌、州警车、雨棚和桌上的简报、霍普的车、对面公用集结棚、一排路灯、树林
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { Stage, roundedBox, canvas, tex, speckle, grime, signTexture, asphaltTexture, concreteTextures } from './prologue-set.js';
import { makeLightRig } from './levelkit.js';
import { addProp, resolveProps } from './props.js';
import { buildStation, makePoliceCar } from './act1-set.js';

const TAU = Math.PI * 2;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
let seed = 80819;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// ---------------------------------------------------------------- 公共小零件
function tube(a, b, r, mat, seg = 8) {
  const d = b.clone().sub(a), L = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, seg), mat);
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize());
  m.castShadow = true; m.receiveShadow = true; return m;
}
function uvScale(g, sx, sy) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy); return g; }
function ctex(w, h, draw, srgb = true) { const c = canvas(w, h), g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const HAND = '"Segoe Print","Bradley Hand","Comic Sans MS",cursive';
const TYPE = '"Courier New",Courier,monospace';

// 现场记录卡（3 × 5 英寸横线卡，手写）
function cardTex(lines, tint = '#f4f0e4') {
  return ctex(384, 240, (g, w, h) => {
    g.fillStyle = tint; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(200,60,60,.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 44); g.lineTo(w, 44); g.stroke();
    g.strokeStyle = 'rgba(80,120,190,.35)'; g.lineWidth = 1; for (let y = 72; y < h; y += 28) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = '#1e2a52'; g.font = `600 22px ${HAND}`; g.fillText(lines[0], 14, 34);
    g.font = `20px ${HAND}`; lines.slice(1).forEach((t, i) => g.fillText(t, 16, 68 + i * 28));
    speckle(g, w, h, 300, 0.08, '80,70,50'); grime(g, w, h, 0.06);
  });
}
// 闪光灯拍的现场照片（4 × 5，白边）
export function photoTex(kind) {
  return ctex(320, 400, (g, w, h) => {
    g.fillStyle = '#f2efe6'; g.fillRect(0, 0, w, h);
    const x0 = 16, y0 = 16, W = w - 32, H = h - 84;
    g.save(); g.beginPath(); g.rect(x0, y0, W, H); g.clip();
    // 湿落叶地面 + 闪光灯的中心亮斑
    g.fillStyle = '#2a2016'; g.fillRect(x0, y0, W, H);
    let s = kind === 'tree' ? 7 : kind === 'wide' ? 11 : 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    if (kind === 'tree') {
      const gr = g.createLinearGradient(x0, 0, x0 + W, 0); gr.addColorStop(0, '#2a2018'); gr.addColorStop(0.3, '#5a4632'); gr.addColorStop(0.7, '#4a3a28'); gr.addColorStop(1, '#1e160e');
      g.fillStyle = gr; g.fillRect(x0 + 40, y0, W - 80, H);
      for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(20,14,8,${0.3 + r() * 0.4})`; g.lineWidth = 1 + r() * 2; const x = x0 + 40 + r() * (W - 80); g.beginPath(); g.moveTo(x, y0); g.lineTo(x + (r() - 0.5) * 8, y0 + H); g.stroke(); }
      for (let k = 0; k < 4; k++) { g.strokeStyle = 'rgba(226,196,150,.95)'; g.lineWidth = 5; g.beginPath(); g.moveTo(x0 + 90 + k * 26, y0 + 40 + k * 4); g.quadraticCurveTo(x0 + 80 + k * 26, y0 + H * 0.5, x0 + 92 + k * 26, y0 + H - 50 + k * 3); g.stroke(); }
      g.fillStyle = '#e8d64a'; g.fillRect(x0 + W - 60, y0 + 20, 12, H - 40); g.fillStyle = '#111'; for (let y = y0 + 24; y < y0 + H - 20; y += 12) g.fillRect(x0 + W - 60, y, y % 60 < 12 ? 9 : 5, 2);
    } else {
      for (let i = 0; i < 700; i++) { const k = r(); g.fillStyle = k < 0.4 ? `rgba(120,70,30,${0.5 + r() * 0.4})` : k < 0.75 ? `rgba(80,52,26,${0.5 + r() * 0.4})` : `rgba(150,110,50,${0.3 + r() * 0.3})`; g.beginPath(); g.ellipse(x0 + r() * W, y0 + r() * H, 3 + r() * 6, 1.5 + r() * 2.5, r() * TAU, 0, TAU); g.fill(); }
      const cx = x0 + W * 0.52, cy = y0 + H * (kind === 'wide' ? 0.55 : 0.5), sc = kind === 'wide' ? 0.62 : 1;
      if (kind === 'wide') { g.strokeStyle = 'rgba(30,20,10,.75)'; g.lineWidth = 6; g.beginPath(); g.moveTo(x0 + 10, y0 + H - 20); g.quadraticCurveTo(cx - 40, cy + 40, cx - 10, cy + 10); g.stroke();
        g.fillStyle = 'rgba(60,40,22,.85)'; g.beginPath(); g.ellipse(cx, cy + 34, 80, 22, -0.1, 0, TAU); g.fill();
        for (let k = 0; k < 5; k++) { g.fillStyle = 'rgba(20,14,8,.8)'; g.beginPath(); g.ellipse(cx + 70 + k * 22, cy - 6 - k * 16, 5, 9, 0.5, 0, TAU); g.fill(); } }
      g.strokeStyle = '#a82418'; g.lineWidth = 7 * sc; g.lineCap = 'round';
      const wl = [cx - 62 * sc, cy + 20 * sc], wr = [cx + 62 * sc, cy + 8 * sc];
      g.strokeStyle = '#151515'; g.lineWidth = 6 * sc; for (const [x, y] of [wl, wr]) { g.beginPath(); g.ellipse(x, y, 46 * sc, 30 * sc, 0.2, 0, TAU); g.stroke(); }
      g.strokeStyle = '#b02a1c'; g.lineWidth = 8 * sc;
      g.beginPath(); g.moveTo(wl[0], wl[1]); g.lineTo(cx - 10 * sc, cy - 30 * sc); g.lineTo(cx + 40 * sc, cy - 34 * sc); g.lineTo(wr[0], wr[1]); g.moveTo(cx - 10 * sc, cy - 30 * sc); g.lineTo(cx, cy + 14 * sc); g.lineTo(wl[0], wl[1]); g.moveTo(cx, cy + 14 * sc); g.lineTo(cx + 40 * sc, cy - 34 * sc); g.stroke();
      g.strokeStyle = '#cfcfcf'; g.lineWidth = 4 * sc; g.beginPath(); g.moveTo(cx + 40 * sc, cy - 34 * sc); g.lineTo(cx + 52 * sc, cy - 56 * sc); g.lineTo(cx + 72 * sc, cy - 60 * sc); g.stroke();
      g.fillStyle = '#e6c21a'; g.beginPath(); g.arc(cx + 74 * sc, cy - 62 * sc, 9 * sc, 0, TAU); g.fill();
    }
    const vg = g.createRadialGradient(x0 + W / 2, y0 + H / 2, 30, x0 + W / 2, y0 + H / 2, W * 0.8); vg.addColorStop(0, 'rgba(255,250,235,.18)'); vg.addColorStop(0.6, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.75)');
    g.fillStyle = vg; g.fillRect(x0, y0, W, H); g.restore();
    g.fillStyle = '#333'; g.font = `18px ${HAND}`;
    g.fillText(kind === 'tree' ? '#4  11/6  22:31  scratch / ruler' : kind === 'wide' ? '#1  11/6  22:05  marker 4 N.' : '#2  11/6  22:07  bell, yellow tape', 20, h - 34);
    grime(g, w, h, 0.05);
  });
}
// 打字的表格（州警简报 / 本地记录）
export function formTex(kind) {
  return ctex(512, 660, (g, w, h) => {
    g.fillStyle = kind === 'state' ? '#ece6d2' : '#f1ede0'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1c1c1c'; g.font = `bold 24px ${TYPE}`;
    const rows = kind === 'state'
      ? [['STATE POLICE  -  DISTRICT 4', 1], ['SEARCH SUMMARY / RELAY', 1], ['REF: COUNTY DISPATCH', 0], ['', 0], ['MARKER .... 4 (WHITE)', 0], ['TIME ...... 21:50', 0], ['ROUTE ..... NORTH OF MARKER', 0], ['RESULT .... NEG. NO VEH.', 0], ['            NO PERSON', 0], ['', 0], ['INSPECTOR . ____________', 0]]
      : [['HAWKINS POLICE DEPT.', 1], ['FIELD LOG  -  J. HOPPER', 1], ['CASE: BYERS, W. (12)', 0], ['', 0], ['MARKER .... 4 (WHITE)', 0], ['TIME ...... 22:05', 0], ['FOUND ..... BICYCLE IN', 0], ['            DITCH, E. SIDE', 0], ['PRINTS .... LEAVE ROAD, E.', 0], ['', 0], ['PHOTOS .... 1-4 ATTACHED', 0]];
    rows.forEach(([t, b], i) => { g.font = `${b ? 'bold ' : ''}${b ? 24 : 21}px ${TYPE}`; g.fillText(t, 34, 60 + i * 44); });
    g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1.5; g.strokeRect(20, 20, w - 40, h - 40); g.beginPath(); g.moveTo(20, 110); g.lineTo(w - 20, 110); g.stroke();
    if (kind === 'state') {   // 盖章
      g.save(); g.translate(360, 560); g.rotate(-0.22); g.strokeStyle = 'rgba(150,30,40,.8)'; g.lineWidth = 5; g.strokeRect(-110, -40, 220, 80); g.fillStyle = 'rgba(150,30,40,.8)'; g.font = `bold 30px ${TYPE}`; g.fillText('RECEIVED', -82, 12); g.restore();
      g.fillStyle = 'rgba(120,80,40,.18)'; g.beginPath(); g.arc(130, 590, 52, 0, TAU); g.fill(); g.fillStyle = '#ece6d2'; g.beginPath(); g.arc(130, 590, 44, 0, TAU); g.fill();   // 杯底压出的咖啡圈
    } else { g.fillStyle = '#20307a'; g.font = `22px ${HAND}`; g.fillText('22:05 - same stretch', 260, 300); }
    speckle(g, w, h, 900, 0.07, '70,60,40'); grime(g, w, h, 0.07);
  });
}
function noteTex(lines, col = '#f6e98a') {
  return ctex(256, 256, (g, w, h) => { g.fillStyle = col; g.fillRect(0, 0, w, h); g.fillStyle = '#1a2260'; g.font = `24px ${HAND}`; lines.forEach((t, i) => g.fillText(t, 16, 50 + i * 40)); grime(g, w, h, 0.08); });
}
function kraftMat() { return new THREE.MeshStandardMaterial({ map: ctex(256, 256, (g, w, h) => { g.fillStyle = '#a8865a'; g.fillRect(0, 0, w, h); speckle(g, w, h, 2200, 0.2, '60,40,20'); grime(g, w, h, 0.12); }), roughness: 0.85 }); }
function towelMat() { return new THREE.MeshStandardMaterial({ map: ctex(128, 128, (g, w, h) => { g.fillStyle = '#c9bfa6'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 4) { g.fillStyle = `rgba(90,80,60,${0.15 + (y % 16 === 0 ? 0.2 : 0)})`; g.fillRect(0, y, w, 1); } g.fillStyle = 'rgba(40,70,120,.6)'; g.fillRect(0, 18, w, 6); g.fillRect(0, h - 24, w, 6); speckle(g, w, h, 1200, 0.15, '60,50,40'); }), roughness: 1 }); }

// 一盏可烘焙的灯（灯罩发光 + 灯位）：鹅颈台灯 / 挂灯泡 / 马灯
// 把 act1-set 的整块警车（实心车身盒 + 实心驾驶舱盒）改成空心的：引擎盖 / 后备箱 / 地板 / 侧板 + 车顶板 + 立柱 + 半透明玻璃，
// 里面摆仪表台、方向盘、前后长条座椅、顶棚、车载电台 —— 从车窗外看得见车里坐着的人，坐进车里也看得见自己的肩膀
function hollowCar(c, { glassOpacity = 0.4 } = {}) {
  // Blender 做的 K5（glb）本来就是空心车身 + 完整内饰：只调车窗透明度、补一个电台话筒
  if (c.userData.glb) {
    const glass = []; c.traverse(o => { if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0x0a0e10) { o.material.opacity = glassOpacity; glass.push(o); } });
    const cab = new THREE.Group(); c.add(cab);
    const mic = new THREE.Mesh(roundedBox(0.05, 0.08, 0.03, 0.01), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 })); mic.position.set(0.16, 1.0, 0.36); cab.add(mic);
    return { cab, glass, mic };
  }
  const body = c.children.find(o => o.isMesh && Math.abs(o.position.y - 0.82) < 0.01 && Math.abs(o.position.z) < 0.01);
  const cabin = c.children.find(o => o.isMesh && Math.abs(o.position.y - 1.5) < 0.01 && Math.abs(o.position.z + 0.55) < 0.01);
  const bodyM = body.material, roofM = cabin.material;
  body.visible = false; cabin.visible = false;
  const add = (geo, m, x, y, z, rx = 0, parent = c) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
  add(roundedBox(1.98, 0.78, 1.7, 0.08), bodyM, 0, 0.82, 1.45);            // 引擎盖段
  add(roundedBox(1.98, 0.78, 0.46, 0.08), bodyM, 0, 0.82, -2.07);          // 尾段
  add(new THREE.BoxGeometry(1.9, 0.1, 2.46), bodyM, 0, 0.48, -0.62);        // 地板
  add(new THREE.BoxGeometry(0.06, 0.78, 2.46), bodyM, 0.96, 0.82, -0.62);   // 右侧板（全长）
  add(new THREE.BoxGeometry(0.06, 0.78, 1.27), bodyM, -0.96, 0.82, -1.22);  // 左侧板（车门后面那段，前面是车门）
  add(roundedBox(1.92, 0.07, 2.62, 0.03), roofM, 0, 1.79, -0.55);          // 车顶板
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.06, 0.6, 0.07), roofM, sx * 0.93, 1.5, 0.7, -0.32);    // A 柱
    add(new THREE.BoxGeometry(0.06, 0.58, 0.1), roofM, sx * 0.94, 1.5, -0.2);          // B 柱
    add(new THREE.BoxGeometry(0.08, 0.58, 0.14), roofM, sx * 0.93, 1.5, -1.8);         // C 柱
  }
  // 玻璃：半透明、不写深度
  const gl = new THREE.MeshStandardMaterial({ color: 0x0a0e10, roughness: 0.05, metalness: 0.5, envMapIntensity: 1.6, transparent: true, opacity: glassOpacity, depthWrite: false });
  const glass = []; c.traverse(o => { if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0x0a0e10 && o.material !== gl) { o.material = gl; o.renderOrder = 2; o.castShadow = false; glass.push(o); } });
  // 内饰
  const cab = new THREE.Group(); c.add(cab);
  const trimM = new THREE.MeshStandardMaterial({ color: 0x3a2c20, roughness: 0.7 }), vinyl = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.55 }), headM = new THREE.MeshStandardMaterial({ color: 0x8a7e68, roughness: 0.95 }), dark = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.5 });
  add(roundedBox(1.84, 0.24, 0.44, 0.05), trimM, 0, 1.1, 0.5, 0, cab);                     // 仪表台
  add(new THREE.BoxGeometry(1.72, 0.04, 0.3), dark, 0, 1.23, 0.6, -0.1, cab);
  const gauges = add(new THREE.PlaneGeometry(0.36, 0.11), new THREE.MeshStandardMaterial({ color: 0x0c0c0c, emissive: 0x6a8a62, emissiveIntensity: 0.06, roughness: 0.4 }), -0.42, 1.12, 0.275, 0, cab); gauges.rotation.y = Math.PI; gauges.castShadow = false;
  add(new THREE.TorusGeometry(0.19, 0.016, 8, 28), dark, -0.42, 1.12, 0.3, -1.15, cab);   // 方向盘
  const col = add(new THREE.CylinderGeometry(0.02, 0.025, 0.32, 8), dark, -0.42, 1.04, 0.42, 1.0, cab);
  for (const z of [-0.1, -1.25]) { add(roundedBox(1.74, 0.14, 0.56, 0.05), vinyl, 0, 0.62, z, 0, cab); add(roundedBox(1.74, 0.6, 0.14, 0.05), vinyl, 0, 0.96, z - 0.33, -0.12, cab); }
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.36, 2.3), trimM, sx * 0.91, 1.02, -0.55, 0, cab);   // 车门内衬
  const liner = add(new THREE.PlaneGeometry(1.84, 2.55), headM, 0, 1.75, -0.55, Math.PI / 2, cab); liner.castShadow = false;
  add(roundedBox(0.24, 0.07, 0.16, 0.01), dark, 0.1, 0.99, 0.5, 0, cab);                   // 车载电台
  const mic = add(roundedBox(0.05, 0.08, 0.03, 0.01), dark, 0.16, 1.02, 0.4, 0, cab);
  return { cab, glass, mic };
}
function fixture(S, pos, o = {}) {
  const lensM = new THREE.MeshStandardMaterial({ color: o.shadeCol || 0x1a1a14, emissive: o.color || 0xffd8a0, emissiveIntensity: 1, roughness: 0.6, side: THREE.DoubleSide });
  const lens = new THREE.Mesh(o.geo || new THREE.SphereGeometry(0.045, 12, 8), lensM); lens.position.copy(pos); lens.castShadow = false; (o.parent || S.scene).add(lens);
  const f = { pos: pos.clone(), color: o.color || 0xffd8a0, I: o.I || 1.5, power: 1, lens, lensE: o.lensE ?? 4, r: 0.06, zone: o.zone, angle: o.angle, spotUp: o.spotUp ?? 0.02, dir: o.dir, dist: o.dist };
  if (o.out) S.outdoorFix.push(f); else S.fixtures.push(f);
  return f;
}

// =====================================================================
//  m08 · 霍金斯警局 19:05（证物台在大厅、霍普办公室东玻璃隔墙外 (6.0, 1.6)）
// =====================================================================
export const M08 = {
  evid: { x: 6.05, z: 1.55 },         // 证物台中心（台面 0.76，长边沿 z）
  hopperChair: { x: 2.05, z: 2.95, yaw: Math.PI - 0.4 },
  visitor: { x: 3.0, z: 1.35 },       // 访客椅（乔伊斯）
  phone: { x: 4.0, z: 4.85 },         // 接待台上的红电话
  carDoor: { x: 16.5, z: 4.2 },
};
export function buildM08(renderer) {
  seed = 80819;
  const S = buildStation(renderer);
  const scene = S.scene, M = S.M;
  const E = M08.evid, TOP = 0.76;
  // ---- 证物台：折叠桌（胶合板面 + 钢腿）
  const lamM = new THREE.MeshStandardMaterial({ map: ctex(256, 256, (g, w, h) => { g.fillStyle = '#6a5640'; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(40,28,16,${0.1 + rnd() * 0.2})`; g.lineWidth = 1 + rnd() * 2; const y = rnd() * h; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 3); g.stroke(); } grime(g, w, h, 0.1); }), roughness: 0.55 });
  const top = new THREE.Mesh(roundedBox(0.76, 0.03, 1.5, 0.01), lamM); top.position.set(E.x, TOP - 0.015, E.z); top.castShadow = true; top.receiveShadow = true; scene.add(top);
  for (const [dx, dz] of [[-0.33, -0.68], [0.33, -0.68], [-0.33, 0.68], [0.33, 0.68]]) scene.add(tube(V3(E.x + dx, 0, E.z + dz), V3(E.x + dx * 0.95, TOP - 0.03, E.z + dz * 0.97), 0.013, M.steel));
  scene.add(tube(V3(E.x - 0.33, 0.25, E.z - 0.66), V3(E.x - 0.33, 0.25, E.z + 0.66), 0.01, M.steel)); scene.add(tube(V3(E.x + 0.33, 0.25, E.z - 0.66), V3(E.x + 0.33, 0.25, E.z + 0.66), 0.01, M.steel));
  S.solids.push([E.x - 0.4, E.z - 0.77, E.x + 0.4, E.z + 0.77]);
  // 台面：牛皮纸证物袋、标签、三张现场记录卡（JS 互动用它们的位置）、一卷证物胶带
  const kraft = kraftMat();
  for (const [dx, dz, r, w, d] of [[0.2, -0.55, 0.1, 0.24, 0.32], [0.22, -0.2, -0.15, 0.22, 0.3]]) { const b = new THREE.Mesh(roundedBox(w, 0.012, d, 0.004), kraft); b.position.set(E.x + dx, TOP + 0.006, E.z + dz); b.rotation.y = r; scene.add(b); }
  const cardDefs = [
    ['LIGHTS - ORDER', 'R  ->  U  ->  N', 'one at a time, ~1 s', 'J.B. + M.W. both saw'],
    ['OLD WALL', 'E. side, by side door', 'paper bulged ~arm long', 'no opening. table cup fell'],
    ['ORIG. TAPE', 'Byers recorder, side A', '18:35  rec. ON', 'beat + thump @ 0:41'],
  ];
  S.cards = cardDefs.map((l, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.127, 0.0762), new THREE.MeshStandardMaterial({ map: cardTex(l), roughness: 0.9 })); m.rotation.set(-Math.PI / 2, 0, Math.PI / 2 + (i - 1) * 0.06); m.position.set(E.x - 0.18, TOP + 0.002 + i * 0.0005, E.z - 0.45 + i * 0.2); scene.add(m); return m; });
  const tape = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.014, 8, 20), new THREE.MeshStandardMaterial({ color: 0xc23020, roughness: 0.5 })); tape.rotation.x = Math.PI / 2; tape.position.set(E.x + 0.25, TOP + 0.014, E.z + 0.55); scene.add(tape);
  // 记录本：两栏（共同目击 / 可能缘由），俯拍时霍普在上面划线
  const ledgerT = ctex(512, 360, (g, w, h) => { g.fillStyle = '#f3efe2'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(80,120,190,.35)'; for (let y = 60; y < h; y += 26) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } g.strokeStyle = 'rgba(200,60,60,.6)'; g.beginPath(); g.moveTo(w / 2, 20); g.lineTo(w / 2, h); g.stroke(); g.fillStyle = '#1e2a52'; g.font = `bold 22px ${TYPE}`; g.fillText('WITNESSED (ALL)', 18, 44); g.fillText('POSSIBLE CAUSE', w / 2 + 14, 44); grime(g, w, h, 0.05); });
  const ledger = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), new THREE.MeshStandardMaterial({ map: ledgerT, roughness: 0.9 })); ledger.rotation.set(-Math.PI / 2, 0, Math.PI / 2); ledger.position.set(E.x + 0.05, TOP + 0.003, E.z + 0.12); scene.add(ledger); S.evLedger = ledger;
  // 鹅颈台灯（证物台北端）：灯位朝下照台面
  const gm = new THREE.MeshStandardMaterial({ color: 0x2a3028, roughness: 0.4, metalness: 0.6 });
  const gb = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.03, 18), gm); gb.position.set(E.x - 0.22, TOP + 0.015, E.z - 0.62); scene.add(gb);
  scene.add(tube(V3(E.x - 0.22, TOP + 0.03, E.z - 0.62), V3(E.x - 0.2, TOP + 0.38, E.z - 0.55), 0.008, gm));
  scene.add(tube(V3(E.x - 0.2, TOP + 0.38, E.z - 0.55), V3(E.x - 0.08, TOP + 0.44, E.z - 0.38), 0.008, gm));
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.13, 18, 1, true), gm); shade.position.set(E.x - 0.06, TOP + 0.42, E.z - 0.35); shade.rotation.set(-0.9, 0, 0); scene.add(shade);
  fixture(S, V3(E.x - 0.05, TOP + 0.38, E.z - 0.33), { color: 0xffd09a, I: 0.9, lensE: 6, zone: 'office', geo: new THREE.SphereGeometry(0.03, 10, 8), dir: V3(0.05, -1, 0.25), angle: 0.9 });
  // 复制磁带用的双卡录音机（台面南端，副手的）
  addProp(S, 'boombox', { x: E.x + 0.12, z: E.z + 0.48, y: TOP, ry: -Math.PI / 2, fit: { w: 0.5 }, solid: false });
  addProp(S, 'vintage_stapler', { x: E.x + 0.26, z: E.z - 0.05, y: TOP, ry: 0.4, fit: { w: 0.16 }, solid: false });
  // 证物台边的椅子（副手听带用）+ 墙角纸箱
  addProp(S, 'painted_wooden_chair_01', { x: E.x + 0.62, z: E.z + 0.25, ry: -Math.PI / 2, fit: { h: 0.9 } });
  addProp(S, 'cardboard_box_01', { x: 5.3, z: 0.4, ry: 0.15, fit: { h: 0.4 } });
  addProp(S, 'cardboard_box_01', { x: 5.32, z: 0.42, y: 0.4, ry: -0.3, fit: { h: 0.3 }, solid: false });

  // ---- 会动的道具（不烘焙）
  const dyn = o => { o.userData.dyn = true; o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); scene.add(o); return o; };
  // 乔伊斯的录音机：Poly Haven 的卡带机（加载好之前用一个盒子顶着）；红色录音键
  const rec = new THREE.Group(); dyn(rec); S.recorder = rec;
  const recBox = new THREE.Mesh(roundedBox(0.24, 0.06, 0.15, 0.01), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.4 })); recBox.position.y = 0.03; rec.add(recBox);
  const redKey = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.012, 0.018), new THREE.MeshStandardMaterial({ color: 0x8a0a08, emissive: 0x400000, roughness: 0.4 })); redKey.position.set(-0.06, 0.066, 0.05); rec.add(redKey); S.redKey = redKey;
  addProp(S, 'cassette_player', { x: 0, z: 0, parent: rec, fit: { w: 0.24 }, solid: false, onReady: g => { recBox.visible = false; g.traverse(c => { if (c.isMesh) c.castShadow = true; }); } });
  // 毛巾（霍普推给乔伊斯）
  const towel = dyn(new THREE.Mesh(roundedBox(0.3, 0.04, 0.22, 0.015), towelMat())); towel.position.set(2.36, 0.805, 2.38); S.towel = towel;
  // 霍普桌上原来的咖啡杯 / 口供册挪个位置，给录音机、照片、档案袋让地方（打字机在 (2.55, 2.3)）
  S.coffee.position.set(3.72, 0.835, 2.24); S.ledger.position.set(3.0, 0.8, 2.38);
  // 正门的双扇玻璃门在警局壳里是关着的：补一块碰撞（不然人能直接穿过玻璃门走到雨里）；要出去走车库的卷帘门
  S.solids.push([5.8, 7.95, 7.4, 8.25]);
  // 霍普桌上的台灯：烘焙后灯罩自发光太亮（整块发白），压下来
  for (const f of S.fixtures) if (f.lens && Math.hypot(f.pos.x - 3.6, f.pos.z - 2.45) < 0.05) { f.lensE = 0.75; f.lensGain = 1; }
  // 照片（霍普铺在乔伊斯面前）：桌面上先收在档案袋旁边
  S.photos = ['wide', 'bell', 'tree'].map((k, i) => { const m = dyn(new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.125), new THREE.MeshStandardMaterial({ map: photoTex(k), roughness: 0.5 }))); m.rotation.set(-Math.PI / 2, 0, 0); m.position.set(2.27 + i * 0.002, 0.787 + i * 0.0015, 2.52); return m; });
  // 分格档案袋（牛皮纸风琴夹）
  const bag = new THREE.Group(); dyn(bag); bag.position.set(2.42, 0.786, 1.99); S.bag = bag;
  for (let k = 0; k < 5; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.004, 0.25), kraft); p.position.y = 0.002 + k * 0.006; bag.add(p); }
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.004, 0.12), kraft); flap.position.set(0, 0.035, -0.12); flap.rotation.x = -1.2; bag.add(flap); S.bagFlap = flap;
  // 复写便笺（州界会合）+ 副手隔着玻璃举起的便签
  const pad = dyn(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.008, 0.14), new THREE.MeshStandardMaterial({ map: noteTex(['STATE LINE', 'JCT. 20:15', 'call by 20:30']), roughness: 0.9 }))); pad.position.set(3.45, 0.79, 2.3); S.pad = pad;
  // 便签在大厅那一侧、隔着玻璃，没有灯直接照到：自发光一点（像被大厅的灯照亮），不然过场插入镜头里是一团黑（cps4-005）
  const stickyT = noteTex(['STATE PD', 'meet: line', 'jct.  20:15']);
  const sticky = dyn(new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.11), new THREE.MeshStandardMaterial({ map: stickyT, emissive: 0xffffff, emissiveMap: stickyT, emissiveIntensity: 0.5, roughness: 0.9, side: THREE.DoubleSide }))); sticky.visible = false; S.sticky = sticky;
  // 翻录的磁带（副手递回来）
  const cass = dyn(new THREE.Mesh(roundedBox(0.1, 0.012, 0.064, 0.003), new THREE.MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.5 }))); cass.visible = false; S.copyTape = cass;
  // 尺子
  const ruler = dyn(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.004, 0.03), new THREE.MeshStandardMaterial({ map: ctex(256, 32, (g, w, h) => { g.fillStyle = '#d8b878'; g.fillRect(0, 0, w, h); g.fillStyle = '#222'; for (let x = 4; x < w; x += 8) g.fillRect(x, 0, 1, x % 40 === 4 ? 14 : 7); }), roughness: 0.6 }))); ruler.position.set(E.x + 0.2, TOP + 0.004, E.z + 0.3); S.ruler = ruler;
  // 水杯（麦克放到乔伊斯手边）
  const cup = dyn(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.1, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0xe8f0f2, roughness: 0.1, transparent: true, opacity: 0.55, side: THREE.DoubleSide }))); cup.position.set(11.62, 0.95, 0.95); S.waterCup = cup;
  // 湿脚印 / 地上的水渍（门口到办公室）——不烘焙（透明）
  const wetM = new THREE.MeshStandardMaterial({ color: 0x0a0c0e, transparent: true, opacity: 0.38, roughness: 0.05, metalness: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (let i = 0; i < 14; i++) { const t = i / 13, x = 6.6 + (4.2 - 6.6) * t + (i % 2 ? 0.12 : -0.12), z = 7.6 + (4.1 - 7.6) * t; const m = dyn(new THREE.Mesh(new THREE.CircleGeometry(0.07 + rnd() * 0.03, 12), wetM)); m.rotation.x = -Math.PI / 2; m.scale.set(0.8, 1.6, 1); m.position.set(x, 0.004, z); }
  for (const [x, z, r] of [[3.1, 1.0, 0.32], [3.85, 1.65, 0.26]]) { const m = dyn(new THREE.Mesh(new THREE.CircleGeometry(r, 20), wetM)); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.005, z); }
  // 滴水（外套下摆）：小水滴粒子，JS 每帧更新
  const dropG = new THREE.BufferGeometry(), N = 40, dp = new Float32Array(N * 3); dropG.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const drops = new THREE.Points(dropG, new THREE.PointsMaterial({ color: 0xbfd2e0, size: 0.012, transparent: true, opacity: 0.7, depthWrite: false })); drops.frustumCulled = false; drops.userData.dyn = true; scene.add(drops);
  S.drops = { pts: drops, v: new Float32Array(N), src: [] };
  S.propsReady = Promise.all([S.propsReady, resolveProps(S)]).then(r => r[0]);
  const up0 = S.update;
  S.update = (dt, cam) => {
    up0(dt, cam);
    const D = S.drops; if (!D.src.length) { drops.visible = false; return; }
    drops.visible = true; const p = dropG.attributes.position;
    for (let i = 0; i < N; i++) {
      let y = p.getY(i) - D.v[i] * dt; D.v[i] += 9.8 * dt;
      if (y < 0.01 || D.v[i] === 0) { const s = D.src[i % D.src.length](); p.setXYZ(i, s.x + (rnd() - 0.5) * 0.3, s.y - rnd() * 0.05, s.z + (rnd() - 0.5) * 0.2); D.v[i] = rnd() * 0.5; continue; }
      p.setY(i, y);
    }
    p.needsUpdate = true;
  };
  return S;
}

// =====================================================================
//  m09 · 州界路口 20:15（大雨）
//   公路沿 z（x ∈ [−3.7, 3.7]），往北 z−；路口：东去县道沿 x（z ∈ [−3, 3]，x > 3.7）
//   州警车停在东路肩 (5.4, −6)，车头朝南；界牌 (6.6, −9.6)；雨棚 (9.4, −6.6)；霍普的车 (5.2, 7.5) 车头朝北
//   公用集结棚在西边 (−8.2, 2)，前面一段亮灯的人行步道 x ∈ [−6.2, −4.6]
// =====================================================================
export const M09 = {
  stateCar: { x: 5.4, z: -6.0, yaw: Math.PI }, myCar: { x: 6.7, z: 8.6, yaw: Math.atan2(-8.6 - 6.7 + 1.4, 2.0 - 8.6) },
  sign: { x: 7.4, z: -10.6 }, canopy: { x: 9.6, z: -6.4 }, table: { x: 9.6, z: -6.6 }, shed: { x: -8.6, z: 2.0 },
};
function skyEnv(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const s = new THREE.Scene(), g = new THREE.SphereGeometry(10, 32, 16), col = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < g.attributes.position.count; i++) { const y = g.attributes.position.getY(i) / 10; const sky = [0.014, 0.017, 0.024], hor = [0.05, 0.04, 0.03], gnd = [0.005, 0.005, 0.005]; col.set(y > 0 ? sky.map((v, k) => v + (hor[k] - v) * Math.pow(1 - y, 4)) : gnd.map((v, k) => v + (hor[k] - v) * Math.pow(1 + y, 6)), i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  // 远处的路灯在环境图里留几个暖点（湿路面的反光）
  for (const [x, z] of [[-6, -9], [-7, 4], [8, -3]]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.8, 0.35) })); b.position.set(x, 1.2, z); s.add(b); }
  const t = pm.fromScene(s, 0.03).texture; pm.dispose(); return t;
}
function leafGround() {
  return ctex(512, 512, (g, W) => {
    g.fillStyle = '#2b2218'; g.fillRect(0, 0, W, W);
    for (let i = 0; i < 2600; i++) { const x = rnd() * W, y = rnd() * W, r = 3 + rnd() * 7, a = rnd() * TAU, k = rnd(); g.fillStyle = k < 0.35 ? `rgba(110,66,30,${0.5 + rnd() * 0.4})` : k < 0.7 ? `rgba(76,50,26,${0.5 + rnd() * 0.4})` : `rgba(64,72,40,${0.35 + rnd() * 0.3})`; g.beginPath(); g.ellipse(x, y, r, r * 0.45, a, 0, TAU); g.fill(); }
    for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(60,76,40,${0.3 * rnd()})`; g.fillRect(rnd() * W, rnd() * W, 1, 3 + rnd() * 5); }
  });
}
function gravel() { return ctex(256, 256, (g, W) => { g.fillStyle = '#48443e'; g.fillRect(0, 0, W, W); for (let i = 0; i < 6000; i++) { const v = 50 + rnd() * 80; g.fillStyle = `rgba(${v},${v - 4},${v - 10},.8)`; g.beginPath(); g.arc(rnd() * W, rnd() * W, 0.6 + rnd() * 2, 0, TAU); g.fill(); } grime(g, W, W, 0.2); }); }
function roadLines() {   // 公路：中间双黄线 + 白边线（沿 v）
  return ctex(256, 512, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(214,170,40,.85)'; g.fillRect(w / 2 - 7, 0, 4, h); g.fillRect(w / 2 + 3, 0, 4, h); g.fillStyle = 'rgba(220,220,210,.75)'; g.fillRect(6, 0, 5, h); g.fillRect(w - 11, 0, 5, h); for (let i = 0; i < 400; i++) { g.clearRect(rnd() * w, rnd() * h, 2 + rnd() * 4, 2 + rnd() * 3); } });
}

export function buildM09(renderer) {
  seed = 70913;
  const S = new Stage(renderer); const scene = S.scene;
  scene.background = new THREE.Color(0x05070a); scene.fog = new THREE.FogExp2(0x0d1318, 0.05);
  S.outdoorFix = []; S.streetLights = []; S.fixtures = [];
  const env = skyEnv(renderer); S.envIn = env; S.envOut = env; scene.environment = env;
  const M = {
    steel: new THREE.MeshStandardMaterial({ color: 0x8d9290, roughness: 0.35, metalness: 0.85 }),
    pole: new THREE.MeshStandardMaterial({ color: 0x5c5f5b, roughness: 0.55, metalness: 0.5 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x5a3e26, roughness: 0.7 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xefe9d8, roughness: 0.95 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.6 }),
  };
  S.M = M;
  // ---------------------------------------------------------------- 地形
  const flat = (x, z) => 1 - THREE.MathUtils.smoothstep(Math.min(Math.abs(x), Math.abs(z) < 4.5 && x > 0 ? 0 : 99), 7, 13);
  function terrainY(x, z) {
    const n = (Math.sin(x * 0.11) * Math.cos(z * 0.07) + Math.sin(x * 0.031 + z * 0.043)) * 0.7 + Math.sin(x * 0.37 + z * 0.21) * 0.08;
    let k = THREE.MathUtils.smoothstep(Math.abs(x), 6.5, 14); if (x > 0 && Math.abs(z) < 4) k *= THREE.MathUtils.smoothstep(Math.abs(z), 3.5, 9);
    return n * k - 0.15 * k;
  }
  S.terrainY = terrainY; S.groundY = (x, z) => terrainY(x, z);
  {
    const GW = 220, seg = 110, geo = new THREE.PlaneGeometry(GW, GW, seg, seg); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, terrainY(x, z) - 0.01); const nn = 0.75 + 0.35 * (Math.sin(x * 1.3 + z * 0.7) * Math.sin(x * 0.4 - z * 1.1) * 0.5 + 0.5); col.set([0.62 * nn, 0.6 * nn, 0.5 * nn], i * 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals(); uvScale(geo, GW / 5, GW / 5);
    const g = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: leafGround(), vertexColors: true, roughness: 0.5, envMapIntensity: 0.6 })); g.receiveShadow = true; scene.add(g);
  }
  // ---------------------------------------------------------------- 路
  const asp = asphaltTexture();
  const roadM = new THREE.MeshStandardMaterial({ map: asp, roughness: 0.13, color: 0x7e7e7e, envMapIntensity: 1.5 });
  const hw = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(7.4, 220).rotateX(-Math.PI / 2), 1, 220 / 7.4), roadM); hw.position.set(0, 0.02, 0); hw.receiveShadow = true; scene.add(hw);
  const lineM = new THREE.MeshStandardMaterial({ map: roadLines(), transparent: true, roughness: 0.25, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const [z0, z1] of [[-110, -3.4], [3.4, 110]]) { const l = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(7.2, z1 - z0).rotateX(-Math.PI / 2), 1, (z1 - z0) / 14), lineM); l.position.set(0, 0.025, (z0 + z1) / 2); scene.add(l); }
  const county = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(80, 6).rotateX(-Math.PI / 2), 80 / 6, 1), roadM); county.position.set(3.7 + 40, 0.019, 0); county.receiveShadow = true; scene.add(county);
  const gravM = new THREE.MeshStandardMaterial({ map: gravel(), roughness: 0.45, color: 0x8a847a, envMapIntensity: 0.8 });
  for (const s of [-1, 1]) for (const [z0, z1] of s > 0 ? [[-110, -3], [3, 110]] : [[-110, 110]]) { const g2 = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(2.6, z1 - z0).rotateX(-Math.PI / 2), 1, (z1 - z0) / 2.6), gravM); g2.position.set(s * 5.0, 0.012, (z0 + z1) / 2); g2.receiveShadow = true; scene.add(g2); }
  // 东边的砾石停车坪（州警车 / 雨棚 / 界牌）
  const pad = new THREE.Mesh(uvScale(new THREE.PlaneGeometry(9, 12).rotateX(-Math.PI / 2), 3.5, 4.5), gravM); pad.position.set(9.5, 0.014, -8); pad.receiveShadow = true; scene.add(pad);
  // 西边：公用集结棚前一段干的水泥人行步道（亮灯）
  const ct = concreteTextures([128, 126, 120]);
  const walkM = new THREE.MeshStandardMaterial({ map: ct.map, normalMap: ct.normalMap, roughness: 0.8 });
  const walk = new THREE.Mesh(uvScale(new THREE.BoxGeometry(1.8, 0.12, 40), 1, 22), walkM); walk.position.set(-5.4, 0.06, 2); walk.receiveShadow = true; scene.add(walk);
  // ---------------------------------------------------------------- 路灯（西侧一排钠灯，北边远处两盏汞灯）
  const lamp = (x, z, yaw, color, I) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 7.2, 10), M.pole); pole.position.set(x, 3.6, z); pole.castShadow = true; scene.add(pole);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    scene.add(tube(V3(x, 7.0, z), V3(x + fx * 1.8, 7.25, z + fz * 1.8), 0.05, M.pole));
    const head = new THREE.Mesh(roundedBox(0.55, 0.16, 0.3, 0.06), M.pole); head.position.set(x + fx * 2.0, 7.2, z + fz * 2.0); head.rotation.y = yaw + Math.PI / 2; scene.add(head);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.2), new THREE.MeshStandardMaterial({ color: 0, emissive: color, emissiveIntensity: 5 })); lens.rotation.set(Math.PI / 2, 0, -yaw); lens.position.set(x + fx * 2.0, 7.11, z + fz * 2.0); scene.add(lens);
    S.solids.push([x - 0.16, z - 0.16, x + 0.16, z + 0.16]);
    const p = V3(x + fx * 2.0, 6.95, z + fz * 2.0); S.outdoorFix.push({ pos: p, color, I, angle: 0.95, penumbra: 0.6, keyGain: 1, spotUp: 0, street: true }); S.streetLights.push({ p, lens });
    return p;
  };
  for (const z of [-58, -30, 26, 52, 78]) lamp(-4.6, z, Math.PI / 2, 0xffb466, 18);
  lamp(-4.6, -2.0, Math.PI / 2, 0xffb466, 22);          // 路口那盏
  lamp(4.6, -34, -Math.PI / 2, 0xcfdcf0, 14); lamp(4.6, -82, -Math.PI / 2, 0xcfdcf0, 14);
  // ---------------------------------------------------------------- 界牌：绿底州界牌 + 白底 4 号牌（同一根立柱）
  {
    const sg = M09.sign;
    const green = new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'STATE LINE', font: 'bold 58px Arial' }, { text: 'HAWKINS CO.', font: 'bold 40px Arial' }], { w: 512, h: 220, bg: '#1f5a3a', fg: '#f2f2ea', border: '#f2f2ea' }), roughness: 0.35, envMapIntensity: 1.2 });
    const white = new THREE.MeshStandardMaterial({ map: signTexture([{ text: '4', font: 'bold 120px Arial' }, { text: 'MARKER', font: 'bold 44px Arial' }], { w: 300, h: 300, bg: '#efece2', fg: '#151515', border: '#151515' }), roughness: 0.4 });
    for (const sx of [-0.55, 0.55]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.9, 0.07), M.steel); p.position.set(sg.x + sx, 1.45, sg.z); p.castShadow = true; scene.add(p); }
    const a = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.66), green); a.position.set(sg.x, 2.4, sg.z + 0.04); scene.add(a);
    const ab = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.68, 0.02), M.steel); ab.position.set(sg.x, 2.4, sg.z + 0.02); scene.add(ab);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), white); b.position.set(sg.x, 1.55, sg.z + 0.04); scene.add(b);
    const bb = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.02), M.steel); bb.position.set(sg.x, 1.55, sg.z + 0.02); scene.add(bb);
    S.solids.push([sg.x - 0.62, sg.z - 0.08, sg.x + 0.62, sg.z + 0.08]);
    S.signPos = V3(sg.x, 1.8, sg.z + 0.05);
  }
  // ---------------------------------------------------------------- 雨棚（3 × 3 m 折叠帐篷，蓝色防水布顶）+ 折叠桌 + 简报 + 咖啡杯 + 马灯 + 电台
  {
    const C = M09.canopy, H = 2.55;
    const tarpM = new THREE.MeshStandardMaterial({ color: 0x24406a, roughness: 0.35, side: THREE.DoubleSide, envMapIntensity: 1.0 });
    for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) { scene.add(tube(V3(C.x + dx, 0, C.z + dz), V3(C.x + dx, H, C.z + dz), 0.025, M.steel)); S.solids.push([C.x + dx - 0.06, C.z + dz - 0.06, C.x + dx + 0.06, C.z + dz + 0.06]); }
    const roofG = new THREE.ConeGeometry(2.15, 0.5, 4, 1, true); roofG.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofG, tarpM); roof.position.set(C.x, H + 0.25, C.z); roof.castShadow = true; scene.add(roof);
    for (const [a, b] of [[[-1.5, -1.5], [1.5, -1.5]], [[1.5, -1.5], [1.5, 1.5]], [[1.5, 1.5], [-1.5, 1.5]], [[-1.5, 1.5], [-1.5, -1.5]]]) {
      const val = new THREE.Mesh(new THREE.PlaneGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.16), tarpM); val.position.set(C.x + (a[0] + b[0]) / 2, H - 0.07, C.z + (a[1] + b[1]) / 2); val.rotation.y = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); scene.add(val);
    }
    // 桌面下的干地（雨棚下）
    const dry = new THREE.Mesh(new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 0.95 })); dry.position.set(C.x, 0.016, C.z); scene.add(dry);
    const T = M09.table, TT = 0.74;
    const top = new THREE.Mesh(roundedBox(1.8, 0.04, 0.75, 0.01), new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.5 })); top.position.set(T.x, TT - 0.02, T.z); top.castShadow = true; top.receiveShadow = true; scene.add(top);
    for (const [dx, dz] of [[-0.82, -0.3], [0.82, -0.3], [-0.82, 0.3], [0.82, 0.3]]) scene.add(tube(V3(T.x + dx, 0, T.z + dz), V3(T.x + dx * 0.97, TT - 0.04, T.z + dz * 0.95), 0.014, M.steel));
    S.solids.push([T.x - 0.92, T.z - 0.4, T.x + 0.92, T.z + 0.4]);
    // 卷着的搜寻网格图、盖章简报（压在杯底）、本地记录、杯子、电台
    const grid = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 12), new THREE.MeshStandardMaterial({ map: ctex(128, 64, (g, w, h) => { g.fillStyle = '#e8e2cc'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(40,80,140,.5)'; for (let x = 0; x < w; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } }), roughness: 0.9 }));
    grid.rotation.z = Math.PI / 2; grid.position.set(T.x + 0.45, TT + 0.035, T.z - 0.15); grid.userData.dyn = true; scene.add(grid); S.gridRoll = grid;
    const brief = new THREE.Mesh(new THREE.PlaneGeometry(0.216, 0.279), new THREE.MeshStandardMaterial({ map: formTex('state'), roughness: 0.9 })); brief.rotation.set(-Math.PI / 2, 0, 0.12); brief.position.set(T.x - 0.25, TT + 0.002, T.z + 0.05); brief.userData.dyn = true; scene.add(brief); S.brief = brief;
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.038, 0.1, 14), new THREE.MeshStandardMaterial({ color: 0xe4ddc8, roughness: 0.4 })); mug.position.set(T.x - 0.3, TT + 0.05, T.z + 0.12); mug.userData.dyn = true; scene.add(mug); S.mug = mug;
    const radio = new THREE.Mesh(roundedBox(0.28, 0.1, 0.18, 0.01), M.dark); radio.position.set(T.x + 0.6, TT + 0.05, T.z + 0.15); scene.add(radio);
    scene.add(tube(V3(T.x + 0.68, TT + 0.1, T.z + 0.1), V3(T.x + 0.72, TT + 0.55, T.z + 0.08), 0.003, M.dark));
    addProp(S, 'clipboard', { x: T.x + 0.15, z: T.z + 0.18, y: TT, ry: 0.3, fit: { w: 0.23 }, solid: false });
    addProp(S, 'metal_jerrycan', { x: C.x + 1.95, z: C.z - 0.2, ry: 0.5, fit: { h: 0.46 } });
    addProp(S, 'plastic_crate_01', { x: C.x + 1.95, z: C.z - 1.0, ry: 0.1, fit: { h: 0.3 } });
    // 马灯：挂在雨棚横梁下（暖光，雨棚里的主光）
    const lantern = new THREE.Group(); lantern.position.set(C.x - 0.2, H - 0.5, C.z - 0.3); scene.add(lantern);
    lantern.add(tube(V3(0, 0.12, 0), V3(0, 0.5, 0), 0.004, M.dark));
    const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.02, 12), M.dark); frame.position.y = -0.1; lantern.add(frame);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.06, 12), M.dark); cap.position.y = 0.11; lantern.add(cap);
    S.lantern = fixture(S, V3(0, 0, 0), { parent: lantern, color: 0xffc27a, I: 3.2, lensE: 3, geo: new THREE.CylinderGeometry(0.05, 0.055, 0.17, 12), out: true });
    S.lantern.pos.copy(lantern.position);
  }
  // ---------------------------------------------------------------- 州警车（深蓝车身、白顶、红顶灯）
  {
    const c = makePoliceCar({ variant: 'state' }); const ud = c.userData;
    if (!ud.glb) c.traverse(o => { if (!o.isMesh) return; const m = o.material; if (m.color && m.color.getHex() === 0xcfc3a0) { o.material = m.clone(); o.material.color.setHex(0x1c2a48); } else if (m.color && m.color.getHex() === 0xe8e3d4) { o.material = m.clone(); o.material.color.setHex(0xdedbd2); } else if (m.color && m.color.getHex() === 0x4a2e1a) { o.material = m.clone(); o.material.color.setHex(0xb8a050); } });
    const decal = signTexture([{ text: 'STATE', font: 'bold 64px Arial' }, { text: 'POLICE', font: 'bold 54px Arial' }], { w: 512, h: 220, bg: '#1c2a48', fg: '#e8d890', border: '#e8d890' });
    c.traverse(o => { if (o.isMesh && o.material.map && o.geometry.parameters && o.geometry.parameters.width === 0.9) { o.material = o.material.clone(); o.material.map = decal; } });
    ud.bluM.emissive.setHex(0xff1010); ud.bluM.color.setHex(0x400000);    // 两盏都是红灯
    // 空心车身 + 内饰 + 半透明车窗（雨棚这边看得见车里拿着电话筒的同伴）
    hollowCar(c);
    const P = M09.stateCar; c.position.set(P.x, 0, P.z); c.rotation.y = P.yaw; c.userData.dyn = true; scene.add(c); S.stateCar = c;
    S.solids.push([P.x - 1.05, P.z - 2.4, P.x + 1.05, P.z + 2.4]);
    c.updateMatrixWorld(true);
    S.flasher = { pos: c.localToWorld(V3(0, 2.15, -0.2)), color: 0xff2414, I: 0, dist: 0, flash: true };
    S.outdoorFix.push(S.flasher);
    S.stateHead = { pos: c.localToWorld(V3(0, 0.9, 3.2)), color: 0xfff1d6, I: 2.4 }; S.outdoorFix.push(S.stateHead);
  }
  // ---------------------------------------------------------------- 霍普的车（米黄 K5 + 车内驾驶舱：坐进去时才看见）
  {
    const c = makePoliceCar(); const P = M09.myCar; c.position.set(P.x, 0, P.z); c.rotation.y = P.yaw; c.userData.dyn = true; scene.add(c); S.myCar = c;
    { const ca = Math.cos(P.yaw), sa = Math.sin(P.yaw), hx = Math.abs(ca) * 1.0 + Math.abs(sa) * 0.8, hz = Math.abs(sa) * 1.0 + Math.abs(ca) * 0.8;
      for (const lz of [-1.5, 0, 1.5]) { const cx = P.x + lz * sa, cz = P.z + lz * ca; S.solids.push([cx - hx, cz - hz, cx + hx, cz + hz]); } }   // 斜停：沿车身三段小盒子
    c.updateMatrixWorld(true);
    S.myHead = { pos: c.localToWorld(V3(0, 0.9, 3.4)), color: 0xfff1d6, I: 2.2 }; S.outdoorFix.push(S.myHead);
    // 空心车身 + 内饰（坐进去看得见自己的肩膀、方向盘、仪表台）；cockpit 组只放坐进车里才显示的前挡雨痕层
    const H = hollowCar(c); S.myGlass = H.glass; S.mic = H.mic;
    const cab = new THREE.Group(); c.add(cab); cab.visible = false; S.cockpit = cab;
    const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = false; cab.add(o); return o; };
    // 前挡风玻璃（里侧能看见的一层：雨痕往下流 + 一点反光）
    const rainT = ctex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 140; i++) { const x = rnd() * w, y = rnd() * h, l = 4 + rnd() * 26; const gr = g.createLinearGradient(x, y, x, y + l); gr.addColorStop(0, 'rgba(220,230,240,.0)'); gr.addColorStop(0.7, 'rgba(220,230,240,.35)'); gr.addColorStop(1, 'rgba(255,255,255,.6)'); g.fillStyle = gr; g.fillRect(x, y, 1.6, l); } }, true);
    const wsM = new THREE.MeshStandardMaterial({ map: rainT, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.2 });
    const ws = add(new THREE.PlaneGeometry(1.78, 0.48), wsM, 0, 1.52, 0.74, -0.32 - Math.PI / 2 + Math.PI / 2); ws.rotation.set(-0.32, Math.PI, 0); ws.renderOrder = 3; S.windshield = ws; S.rainTex = rainT;
    cab.traverse(o => { o.userData.dyn = true; });
  }
  // ---------------------------------------------------------------- 公用集结棚（西侧）：木框 + 波纹铁皮顶、挂灯泡、志愿者桌、手电箱、折好的干衣物
  {
    const Sx = M09.shed.x, Sz = M09.shed.z, W = 5.0, D = 3.0, H = 2.6;
    const tin = new THREE.MeshStandardMaterial({ map: ctex(256, 64, (g, w, h) => { for (let x = 0; x < w; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, '#5a5c58'); gr.addColorStop(0.5, '#8a8c86'); gr.addColorStop(1, '#4a4c48'); g.fillStyle = gr; g.fillRect(x, 0, 16, h); } grime(g, w, h, 0.25); }), roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide });
    const postM = new THREE.MeshStandardMaterial({ color: 0x6a5238, roughness: 0.75 });
    // 棚子开口朝东（对着公路）：前柱 x = Sx + 1.5（高 H + 0.25），后柱 x = Sx − 1.5（低 H − 0.2）
    for (const [dx, hh] of [[1.5, H + 0.25], [-1.5, H - 0.2]]) for (const dz of [-W / 2, 0, W / 2]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, hh, 0.12), postM); p.position.set(Sx + dx, hh / 2, Sz + dz); p.castShadow = true; scene.add(p);
      S.solids.push([p.position.x - 0.08, p.position.z - 0.08, p.position.x + 0.08, p.position.z + 0.08]);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, W + 0.2), postM); beam.position.set(Sx + 1.5, H + 0.18, Sz); scene.add(beam);
    const roof = new THREE.Mesh(uvScale(new THREE.BoxGeometry(3.5, 0.03, W + 0.5), 1, W / 1.2), tin); roof.rotation.z = Math.atan2(0.45, 3.0); roof.position.set(Sx + 0.05, H + 0.04, Sz); roof.castShadow = true; scene.add(roof);
    // 后墙（木板）
    const boards = new THREE.MeshStandardMaterial({ map: ctex(256, 256, (g, w, h) => { for (let x = 0; x < w; x += 32) { const v = 70 + rnd() * 25; g.fillStyle = `rgb(${v + 20},${v},${v - 18})`; g.fillRect(x, 0, 30, h); g.fillStyle = '#2a1e14'; g.fillRect(x + 30, 0, 2, h); } grime(g, w, h, 0.25); }), roughness: 0.85 });
    const back = new THREE.Mesh(uvScale(new THREE.BoxGeometry(0.08, H - 0.2, W), W / 1.6, 1), boards); back.position.set(Sx - 1.55, (H - 0.2) / 2, Sz); back.castShadow = true; back.receiveShadow = true; scene.add(back);
    S.solids.push([Sx - 1.62, Sz - W / 2, Sx - 1.48, Sz + W / 2]);
    for (const s of [-1, 1]) { const sd = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.1, 0.06), boards); sd.position.set(Sx, 0.55, Sz + s * W / 2); scene.add(sd); S.solids.push([Sx - 1.5, Sz + s * W / 2 - 0.05, Sx + 1.5, Sz + s * W / 2 + 0.05]); }
    const floor = new THREE.Mesh(uvScale(new THREE.BoxGeometry(3.1, 0.1, W), 2, 3), walkM); floor.position.set(Sx, 0.05, Sz); floor.receiveShadow = true; scene.add(floor);
    // 志愿者签到桌
    const tbl = new THREE.Mesh(roundedBox(0.75, 0.04, 1.8, 0.01), new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.5 })); tbl.position.set(Sx + 0.6, 0.82, Sz); tbl.castShadow = true; scene.add(tbl);
    for (const [dx, dz] of [[-0.33, -0.82], [0.33, -0.82], [-0.33, 0.82], [0.33, 0.82]]) scene.add(tube(V3(Sx + 0.6 + dx, 0.1, Sz + dz), V3(Sx + 0.6 + dx, 0.8, Sz + dz), 0.014, M.steel));
    S.solids.push([Sx + 0.2, Sz - 0.92, Sx + 1.0, Sz + 0.92]);
    const signM = new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'SEARCH', font: 'bold 60px Arial' }, { text: 'VOLUNTEERS', font: 'bold 44px Arial' }, { text: 'CHECK IN HERE', font: 'bold 30px Arial' }], { w: 400, h: 300, bg: '#f0ead8', fg: '#7a1a12', border: '#7a1a12' }), roughness: 0.6 });
    const sgn = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.6), signM); sgn.position.set(Sx + 1.58, 1.9, Sz - 1.4); sgn.rotation.y = Math.PI / 2; scene.add(sgn);
    // 叠好的干外套、毛毯（桌上）、热水壶
    const fold = (col, x, y, z, w = 0.4) => { const m = new THREE.Mesh(roundedBox(w, 0.08, 0.32, 0.03), new THREE.MeshStandardMaterial({ color: col, roughness: 0.95 })); m.position.set(x, y, z); m.castShadow = true; scene.add(m); return m; };
    fold(0x3a4a5a, Sx + 0.6, 0.88, Sz + 0.55); fold(0x6a2a20, Sx + 0.6, 0.96, Sz + 0.55, 0.36); fold(0x5a5a3a, Sx + 0.62, 0.88, Sz + 0.1);
    addProp(S, 'jug_01', { x: Sx + 0.55, z: Sz - 0.45, y: 0.84, fit: { h: 0.32 }, solid: false });
    addProp(S, 'cardboard_box_01', { x: Sx - 1.0, z: Sz - 1.6, ry: 0.2, fit: { h: 0.5 } });
    addProp(S, 'cardboard_box_01', { x: Sx - 1.05, z: Sz - 1.58, y: 0.5, ry: -0.4, fit: { h: 0.34 }, solid: false });
    addProp(S, 'wooden_crate_01', { x: Sx - 1.0, z: Sz + 1.6, ry: 0.1, fit: { w: 0.7 } });
    addProp(S, 'portable_searchlight', { x: Sx + 0.75, z: Sz - 0.75, y: 0.84, ry: 0.7, fit: { h: 0.24 }, solid: false });
    addProp(S, 'metal_trash_can', { x: Sx + 1.8, z: Sz + 2.2, ry: 0.3, fit: { h: 0.9 } });
    // 一串挂灯泡（棚檐下）：两盏进实时灯池，其余只发光
    const bulbs = [];
    for (let i = 0; i < 6; i++) { const z = Sz - W / 2 + 0.4 + i * (W - 0.8) / 5, y = H - 0.25 - Math.sin(i / 5 * Math.PI) * 0.18; const f = fixture(S, V3(Sx + 1.35, y, z), { color: 0xffc882, I: i === 1 || i === 4 ? 2.6 : 0, lensE: 9, geo: new THREE.SphereGeometry(0.04, 10, 8), out: true }); if (!f.I) { S.outdoorFix.splice(S.outdoorFix.indexOf(f), 1); } bulbs.push(V3(Sx + 1.35, y, z)); }
    for (let i = 0; i < 5; i++) scene.add(tube(bulbs[i].clone().add(V3(0, 0.05, 0)), bulbs[i + 1].clone().add(V3(0, 0.05, 0)), 0.003, M.dark, 4));
    S.shedLight = V3(Sx + 1.35, H - 0.3, Sz);
  }
  // ---------------------------------------------------------------- 杂项：护栏桩、电线杆
  for (let k = 0; k < 6; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.8, 0.14), new THREE.MeshStandardMaterial({ color: 0xd8d4c6, roughness: 0.6 })); p.position.set(6.4, 0.4, 4 + k * 2.6); p.castShadow = true; scene.add(p); }
  for (const z of [-44, -4, 36]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 9, 10), M.wood); p.position.set(-12.5, 4.5, z); p.castShadow = true; scene.add(p); const ar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.2), M.wood); ar.position.set(-12.5, 8.4, z); scene.add(ar); }
  const wireM = new THREE.LineBasicMaterial({ color: 0x0a0a0a });
  for (const [a, b] of [[-44, -4], [-4, 36]]) for (const dx of [-0.9, 0.9]) { const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(V3(-12.5, 8.45 - Math.sin(t * Math.PI) * 0.9, a + (b - a) * t + dx)); } scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireM)); }
  // ---------------------------------------------------------------- 树（GLB，按 12 m 格子实例化）
  const spots = [];
  for (let i = 0; i < 520; i++) {
    const x = (rnd() - 0.5) * 150, z = (rnd() - 0.5) * 190;
    if (Math.abs(x) < 13) continue; if (x > 0 && x < 30 && Math.abs(z) < 8) continue; if (x < -4 && x > -20 && Math.abs(z - 2) < 9) continue; if (x > 3 && x < 18 && z > -16 && z < 2) continue;
    const k = rnd(), f = k < 0.4 ? 'fir_medium' : k < 0.62 ? 'pine_tall' : k < 0.8 ? 'oak_medium' : k < 0.9 ? 'elm_medium' : 'shrub_bush';
    spots.push({ f, x, z, r: rnd() * TAU, h: f === 'shrub_bush' ? 0.8 + rnd() : f.startsWith('oak') || f === 'elm_medium' ? 8 + rnd() * 6 : 10 + rnd() * 9 });
  }
  for (const s of spots) if (s.f !== 'shrub_bush') S.solids.push([s.x - 0.32, s.z - 0.32, s.x + 0.32, s.z + 0.32]);
  S.treeChunks = [];
  const treesReady = (() => {
    const loader = new GLTFLoader(), kinds = [...new Set(spots.map(s => s.f))];
    return Promise.all(kinds.map(f => loader.loadAsync(`./assets/trees/${f}.glb`).then(g => [f, g]).catch(() => [f, null]))).then(list => {
      const dummy = new THREE.Object3D(), CELL = 16;
      for (const [f, gltf] of list) {
        if (!gltf) continue; const mine = spots.filter(s => s.f === f);
        gltf.scene.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(gltf.scene), mh = Math.max(0.01, bb.max.y - bb.min.y);
        const cells = new Map(); mine.forEach((s, i) => { const k = Math.floor(s.x / CELL) + ',' + Math.floor(s.z / CELL); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([s, i]); });
        gltf.scene.traverse(o => {
          if (!o.isMesh) return;
          const m0 = o.material, leaf = m0.alphaTest > 0;
          const mat = leaf ? new THREE.MeshLambertMaterial({ map: m0.map, color: m0.color.clone().multiplyScalar(0.45), alphaTest: 0.5, side: THREE.DoubleSide }) : m0.clone();
          if (!leaf) mat.color.multiplyScalar(0.5);
          const geo = o.geometry.clone().applyMatrix4(o.matrixWorld); geo.translate(0, -bb.min.y, 0); geo.scale(1 / mh, 1 / mh, 1 / mh);
          for (const [key, l2] of cells) {
            const im = new THREE.InstancedMesh(geo, mat, l2.length);
            l2.forEach(([s, i], j) => { dummy.position.set(s.x, terrainY(s.x, s.z) - 0.05, s.z); dummy.rotation.set(0, s.r, 0); const w = s.h * (0.9 + ((i * 37) % 10) / 50); dummy.scale.set(w, s.h, w); dummy.updateMatrix(); im.setMatrixAt(j, dummy.matrix); });
            im.computeBoundingSphere(); im.castShadow = false; im.receiveShadow = !leaf;
            const [cx, cz] = key.split(',').map(Number); im.userData.cell = V3((cx + 0.5) * CELL, 0, (cz + 0.5) * CELL);
            scene.add(im); S.treeChunks.push(im);
          }
        });
      }
    });
  })();
  // ---------------------------------------------------------------- 雨（镜头周围 28 m 方盒里循环）+ 车顶灯照亮的那圈雨
  const n = 2200, rg = new THREE.BufferGeometry(), rp = new Float32Array(n * 6), rv = new Float32Array(n), rc = new Float32Array(n * 6).fill(1);
  for (let i = 0; i < n; i++) { const x = (rnd() - 0.5) * 28, y = rnd() * 14 - 4, z = (rnd() - 0.5) * 28; rp.set([x, y, z, x + 0.03, y - 0.34, z + 0.01], i * 6); rv[i] = 10 + rnd() * 3; }
  rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  rg.setAttribute('color', new THREE.BufferAttribute(rc, 3));
  const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x9aaabc, vertexColors: true, transparent: true, opacity: 0.17, depthWrite: false })); rain.frustumCulled = false; scene.add(rain); S.rain = rain;
  // 车顶红灯：只把它周围 2.6 m 那一圈雨染红（按闪的节拍）
  S.rainTint = { pos: V3(0, -99, 0), k: 0, r: 2.6 };
  S.propsReady = Promise.all([resolveProps(S), treesReady]).then(r => r[0]);
  // ---------------------------------------------------------------- 灯组 / 区域
  S.lights = makeLightRig(scene, { shadowSize: 1024 });
  S.indoor = () => false; S.zoneOf = () => 'out'; S.ceilingAt = () => 9;
  // 室外的“顶”：雨棚、集结棚底下第三人称镜头不往防水布 / 铁皮里钻
  S.roofAt = (x, z) => {
    const C = M09.canopy, Sh = M09.shed;
    if (Math.abs(x - C.x) < 1.75 && Math.abs(z - C.z) < 1.75) return 2.22;
    if (Math.abs(x - Sh.x) < 1.75 && Math.abs(z - Sh.z) < 2.75) return 2.2;
    return null;
  };
  S.bounds = [-13.5, -24, 17, 22];
  S.bakeRegion = null;
  S.ambIn = { hemi: 0.1, sky: 0x4a5868, gnd: 0x15171a, moon: 0.05, fog: [0x0d1318, 0.05] };
  S.ambOut = { hemi: 0.085, sky: 0x4e5c6c, gnd: 0x16181a, moon: 0.07, fog: [0x0e141a, 0.05] };
  const _cp = V3();
  S.update = (dt, cam) => {
    _cp.set(cam.x, 0, cam.z);
    for (const c of S.treeChunks) c.visible = c.userData.cell.distanceToSquared(_cp) < 58 * 58;
    if (S.scatterMeshes) for (const c of S.scatterMeshes) c.visible = c.userData.cell.distanceToSquared(_cp) < 40 * 40;
    const p = rg.attributes.position;
    const RT = S.rainTint, cl = rg.attributes.color, r2 = RT.r * RT.r;
    for (let i = 0; i < n; i++) {
      let y = p.getY(i * 2) - rv[i] * dt, x = p.getX(i * 2), z = p.getZ(i * 2);
      if (x - cam.x > 14) x -= 28; if (x - cam.x < -14) x += 28; if (z - cam.z > 14) z -= 28; if (z - cam.z < -14) z += 28;
      if (y < terrainY(x, z) || y < cam.y - 6) y = cam.y + 6 + rnd() * 6;
      p.setXYZ(i * 2, x, y, z); p.setXYZ(i * 2 + 1, x + 0.03, y - 0.34, z + 0.01);
      const dx = x - RT.pos.x, dy = y - RT.pos.y, dz = z - RT.pos.z, d2 = dx * dx + dy * dy + dz * dz;
      const t = d2 < r2 ? (1 - d2 / r2) * RT.k : 0, rr = 1 + t * 5, gg = 1 - t * 0.7, bb = 1 - t * 0.8;
      cl.setXYZ(i * 2, rr, gg, bb); cl.setXYZ(i * 2 + 1, rr, gg, bb);
    }
    p.needsUpdate = true; cl.needsUpdate = true;
    if (S.rainTex) S.rainTex.offset.y -= dt * 0.08;
  };
  return S;
}
