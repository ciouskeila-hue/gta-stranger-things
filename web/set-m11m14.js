// set-m11m14.js — 第三幕后半 m11–m14 的布景（A 批）
//
//   addWheeler(S)        叠在 act1-set.js 的 buildTown 上（m11「后门留着」、m12「门闩」）：
//     · 惠勒家后院（屋子北面 z < −6）到东侧院：滴水的树篱（x ≈ 7.2，z −11 … −3）、车道感应灯（东墙 z ≈ 1.9）、
//       地下室落地门外的蹭鞋垫；落地门里侧的旧搭闩、门顶的横铁（顺着导槽推进末端的凹槽才不挡门）、连杆、铁屑
//     · 地下室里：罩着布的台灯、矮桌（毛巾 / 饼干 / 缺口水杯放上去的位置）、两把折叠椅、杂物箱、橡胶门挡、镇地图
//   buildLab(renderer, o) 独立的室外场景（m13「围栏外」、m14「围栏缺口」），坐标和序章 prologue-set.js 对得上：
//     · 实验室主楼（白色，x[−8, 40] z[−34, 11.5]）、服务车道（z = 17）、西南围栏（z = 30，缺口 x 17.2–18.8）、
//       西侧围栏（x = −12）和正门车道口（新刷的黄黑漆、挂牌「市政水处理工程」）、后楼的装卸门 + 挂钟
//     · 围栏外的树坡（z 30 → 46 下到 −4）、公路（z ≈ 52，路堤 −1.2）、公路涵洞（x = 20），
//       涵洞西边路堤下的排水渠口（护坡工程牌「B3 回水」 + 导管旁的方框编号）
//     · 公路南边的林坡（z 58 → 84 抬到 +8）：旧界桩、两个隐蔽观察点、低石墙、缠着白布的树、路边公话亭
//   坐标：米，x 向东，z 向南，y 向上
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import { Stage, roundedBox, canvas, tex, normalFrom, speckle, grime, signTexture, fenceTexture, groundTexture, asphaltTexture, concreteTextures, clockTexture } from './prologue-set.js';
import { makeLightRig } from './levelkit.js';
import { addProp, scatter, resolveProps } from './props.js';
import { makeVan } from './set-m10.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
let seed = 1108;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mesh = (g, m, x = 0, y = 0, z = 0, cast = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; return o; };

// ---------------------------------------------------------------- 贴图
function leafTex(base = [34, 52, 30]) {
  const S = 256, c = canvas(S), g = c.getContext('2d');
  g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const v = rnd(); g.fillStyle = `rgba(${base[0] + 30 * v},${base[1] + 46 * v},${base[2] + 18 * v},${0.25 + rnd() * 0.5})`;
    g.beginPath(); g.ellipse(rnd() * S, rnd() * S, 2 + rnd() * 4, 1 + rnd() * 2, rnd() * 3, 0, TAU); g.fill();
  }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(6,10,6,${0.3 + rnd() * 0.4})`; g.fillRect(rnd() * S, rnd() * S, 2, 3); }
  return tex(c);
}
function clothTex(col = '#7a2a24', stripe = '#a8463a') {
  const S = 128, c = canvas(S), g = c.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, S, S);
  g.strokeStyle = stripe; g.lineWidth = 2; for (let x = 0; x < S; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); }
  speckle(g, S, S, 500, 0.2, '20,10,10', 1);
  return tex(c);
}
function townMapTex() {
  const W = 512, H = 384, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#e9e2cc'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(120,110,90,.35)'; g.lineWidth = 1; for (let x = 0; x < W; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 0; y < H; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  // 镇中心的街道（东南 2/3 画满，西北角的边缘还没描到）
  g.strokeStyle = '#4a4438'; g.lineWidth = 5;
  for (let i = 0; i < 9; i++) { const y = 120 + i * 30; g.beginPath(); g.moveTo(150 + i * 6, y); g.lineTo(W - 20, y + 4); g.stroke(); }
  for (let i = 0; i < 10; i++) { const x = 170 + i * 34; g.beginPath(); g.moveTo(x, 110); g.lineTo(x + 6, H - 14); g.stroke(); }
  g.lineWidth = 9; g.strokeStyle = '#6a3a22'; g.beginPath(); g.moveTo(W - 10, 60); g.quadraticCurveTo(300, 80, 120, 40); g.lineTo(20, 30); g.stroke();   // 县道
  g.fillStyle = '#2a2620'; g.font = 'bold 20px "Courier New",monospace'; g.fillText('HAWKINS', 330, 250); g.font = '13px "Courier New",monospace';
  g.fillText('MAPLE ST', 360, 196); g.fillText('MIRKWOOD', 40, 22); g.fillText('SCHOOL', 230, 330);
  // 西北角：空白，只有几道铅笔虚线（十一的手指停在这里）
  g.setLineDash([6, 8]); g.strokeStyle = 'rgba(60,60,60,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(140, 110); g.lineTo(60, 160); g.lineTo(40, 240); g.stroke(); g.setLineDash([]);
  grime(g, W, H, 0.1);
  return tex(c);
}
function paperTex(lines) {
  const W = 256, H = 192, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#efe9d6'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(80,110,170,.35)'; for (let y = 24; y < H; y += 18) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.fillStyle = '#2a2a3a'; g.font = 'bold 24px "Segoe Print","Comic Sans MS",cursive';
  lines.forEach((t, i) => g.fillText(t, 18, 52 + i * 34));
  return tex(c);
}
function filingsTex() {
  const S = 128, c = canvas(S), g = c.getContext('2d'); g.clearRect(0, 0, S, S);
  for (let i = 0; i < 520; i++) { const r = Math.pow(rnd(), 0.6) * 56, a = rnd() * TAU; g.fillStyle = `rgba(${40 + rnd() * 50},${36 + rnd() * 40},${30 + rnd() * 30},${0.6 + rnd() * 0.4})`; g.fillRect(64 + Math.cos(a) * r, 64 + Math.sin(a) * r * 0.6, 1 + rnd() * 2, 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// =====================================================================
//  惠勒家（m11 / m12）：叠到 buildTown 的 S 上
// =====================================================================
export const WH = {
  door: { x: 4.0, z0: -0.2, z1: 0.85 },           // 地下室落地门（东墙，合页在 z0，向外开）
  mat: { x: 4.6, z: 0.33 },                       // 门外的蹭鞋垫
  hedgeX: 7.2, hedgeZ0: -11.5, hedgeZ1: -3.0,     // 树篱：沿东侧院的西边（贴着树篱里面走）
  start: { x: 6.1, z: -11.2 },                    // m11 开头：从后院东北角进来（m10 的窄道那头）
  sensor: { x: 4.3, y: 2.55, z: 1.9 },             // 车道感应灯（东墙上）
  litZone: { x0: 4.1, x1: 9.8, z0: -2.9, z1: 6.5 }, // 感应灯亮时照到的那片（露天一段 + 车道）
  trip: { x0: 5.6, x1: 9.6, z0: 1.2, z1: 6.5 },    // 感应区（车道上）
  front: 5.4,                                      // z 超过这条线 = 前院（门廊灯、前厅窗都亮着）
  lowTable: { x: 0.55, z: -1.75, y: 0.42 },
  lamp: { x: -0.25, z: -2.7 },                     // 罩着布的台灯（放在矮桌边的木箱上）
  towel: { x: -2.0, z: -2.85, y: 0.36 },           // 洗衣篮上
  cookies: { x: 3.36, z: 1.62, y: 0.93 },          // 纸箱上
  water: { x: 3.42, z: -0.92, y: 0.5 },            // 木箱上（水壶 + 缺口杯）
  stair: { x: 2.4, z: -0.62 },                     // 离楼梯最近的一阶
  eChair: { x: 0.55, z: -2.42, r: 0 },             // 十一坐的椅子
  xChair: { x: 1.25, z: -2.2, r: -Math.PI / 2 },   // 空椅子（m11 末尾被十一用脚推给麦克）
  xChair2: { x: 1.62, z: -1.32, r: -Math.PI / 2 },
  box: { x: 3.4, z: 1.05 }, box2: { x: 2.55, z: 1.6 },     // 门边的杂物箱（m12 麦克拉开）
};

export function addWheeler(S, mission) {
  seed = 1107;
  const scene = S.scene, P = WH;
  // ---- 树篱（一团团压扁的二十面体拼成，合成一个网格）+ 滴水
  const hedgeM = new THREE.MeshStandardMaterial({ map: leafTex(), color: 0x9aa890, roughness: 0.62, envMapIntensity: 0.6 });
  const blobs = [];
  const hedgeRow = (x0, z0, x1, z1, h = 1.85) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 0.55);
    for (let i = 0; i <= n; i++) for (let k = 0; k < 3; k++) {
      const t = i / n, r = 0.42 + rnd() * 0.22;
      const g = new THREE.IcosahedronGeometry(r, 1); g.scale(1.1, 0.95 + rnd() * 0.3, 1.1);
      g.translate(x0 + (x1 - x0) * t + (rnd() - 0.5) * 0.25, 0.4 + k * (h - 0.6) / 2 + rnd() * 0.15, z0 + (z1 - z0) * t + (rnd() - 0.5) * 0.25);
      blobs.push(g);
    }
  };
  hedgeRow(P.hedgeX, P.hedgeZ0, P.hedgeX, P.hedgeZ1);
  hedgeRow(P.hedgeX, P.hedgeZ0, 13.5, P.hedgeZ0 - 0.4);
  hedgeRow(-7.6, -9.8, 3.2, -9.8, 1.6);
  const hedge = mesh(mergeGeometries(blobs), hedgeM); scene.add(hedge);
  S.solids.push([P.hedgeX - 0.55, P.hedgeZ0 - 0.5, P.hedgeX + 0.55, P.hedgeZ1 + 0.3], [P.hedgeX, P.hedgeZ0 - 0.9, 13.6, P.hedgeZ0 + 0.2], [-7.8, -10.3, 3.4, -9.3]);
  // 滴水：从树篱顶上落下的水珠（显卡里循环）
  {
    const N = 220, g = new THREE.BufferGeometry(), p = new Float32Array(N * 3), ph = new Float32Array(N);
    for (let i = 0; i < N; i++) { p.set([P.hedgeX + (rnd() - 0.5) * 1.1, 1.8, P.hedgeZ0 + rnd() * (P.hedgeZ1 - P.hedgeZ0)], i * 3); ph[i] = rnd(); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
    const U = { uT: { value: 0 } };
    const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
      vertexShader: 'attribute float aPh; uniform float uT; varying float vA; void main(){ float k = fract(aPh + uT * (0.35 + aPh * 0.3)); vec3 q = position; q.y = 1.75 - k * k * 1.75; vA = (1. - k) * 0.6; vec4 mv = modelViewMatrix * vec4(q, 1.); gl_PointSize = 2.2 * 6. / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(vec3(.75,.82,.9) * vA, vA); }' });
    const drips = new THREE.Points(g, m); drips.frustumCulled = false; drips.userData.dyn = true; scene.add(drips);
    S.dripU = U;
  }
  // 后院：几棵湿树、一个旧烤架、晾衣绳的木杆（让后院可辨认）
  for (const [x, z] of [[-5.5, -13], [1.5, -15.5], [11.5, -15]]) { const tr = mesh(new THREE.CylinderGeometry(0.18, 0.28, 5, 10), new THREE.MeshStandardMaterial({ color: 0x3a2e24, roughness: 0.9 }), x, 2.5, z); scene.add(tr); S.solids.push([x - 0.3, z - 0.3, x + 0.3, z + 0.3]);
    const crown = mesh(new THREE.IcosahedronGeometry(2.2, 1), hedgeM, x, 5.6, z); crown.scale.set(1, 0.8, 1); scene.add(crown); }
  for (const x of [-3, 2]) { const post = mesh(new THREE.BoxGeometry(0.09, 2.1, 0.09), new THREE.MeshStandardMaterial({ color: 0x6a5a48, roughness: 0.8 }), x, 1.05, -12.5); scene.add(post); }
  { const line = mesh(new THREE.CylinderGeometry(0.004, 0.004, 5, 4), new THREE.MeshStandardMaterial({ color: 0xcfcfc8 }), -0.5, 1.95, -12.5); line.rotation.z = Math.PI / 2; scene.add(line); }
  // ---- 车道感应灯：东墙上的双头灯 + 红色感应眼；亮时照露天一段和车道
  const senM = new THREE.MeshStandardMaterial({ color: 0x2a2a28, roughness: 0.5, metalness: 0.6 });
  const bulbM = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xfff2dc, emissiveIntensity: 0 });
  const eyeM = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2010, emissiveIntensity: 0.4 });
  const sg = new THREE.Group(); sg.position.set(P.sensor.x, P.sensor.y, P.sensor.z); scene.add(sg);
  sg.add(mesh(new THREE.BoxGeometry(0.06, 0.12, 0.2), senM));
  for (const s of [-1, 1]) { const h = mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.14, 12, 1, true), senM, 0.1, -0.06, s * 0.11); h.rotation.z = -0.9; sg.add(h); const b = mesh(new THREE.SphereGeometry(0.055, 10, 8), bulbM, 0.13, -0.09, s * 0.11, false); sg.add(b); }
  sg.add(mesh(new THREE.SphereGeometry(0.025, 8, 6), eyeM, 0.06, -0.14, 0, false));
  const sensorFix = { pos: V3(P.sensor.x + 0.35, P.sensor.y - 0.1, P.sensor.z), color: 0xfff0d8, I: 0, angle: 1.15, penumbra: 0.5, keyGain: 1.4, spotUp: 0, dir: V3(0.55, -1, -0.12) };
  S.outdoorFix.push(sensorFix);
  S.sensor = { fix: sensorFix, bulbM, eyeM, group: sg };
  // 风吹动的树枝（感应灯有时被它触发）
  { const br = new THREE.Group(); br.position.set(8.4, 3.2, 3.6); scene.add(br);
    const stick = mesh(new THREE.CylinderGeometry(0.02, 0.04, 2.2, 6), new THREE.MeshStandardMaterial({ color: 0x3a2e24 }), 0, -1.0, 0); br.add(stick);
    const lv = mesh(new THREE.IcosahedronGeometry(0.5, 1), hedgeM, 0, -2.0, 0); lv.scale.set(1, 0.6, 1); br.add(lv); S.branch = br; br.userData.dyn = true; }
  // ---- 蹭鞋垫
  { const mm = new THREE.MeshStandardMaterial({ map: clothTex('#5a3a22', '#3a2412'), roughness: 1 }); const mt = mesh(new THREE.BoxGeometry(0.55, 0.02, 0.8), mm, P.mat.x, 0.012, P.mat.z, false); scene.add(mt); }
  // ---- 落地门：里侧的旧搭闩、门顶的横铁 + 导槽 + 凹槽、连杆、门把（都挂在门扇上，跟着门转）
  const door = S.basementDoor;
  const iron = new THREE.MeshStandardMaterial({ color: 0x4a4640, roughness: 0.45, metalness: 0.85 });
  const ironDark = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.6, metalness: 0.7 });
  const leaf = new THREE.Group(); door.add(leaf);          // 门扇局部：x < 0 是屋里，z 从合页 0 到 1.04
  // 门把（里侧拉手）
  const handle = new THREE.Group(); handle.position.set(-0.05, 1.0, 0.92); leaf.add(handle);
  handle.add(mesh(new THREE.BoxGeometry(0.02, 0.14, 0.05), iron));
  const lever = mesh(new THREE.BoxGeometry(0.03, 0.025, 0.14), iron, -0.03, 0, -0.06); handle.add(lever);
  // 旧搭闩：门扇上的铰链板 + 门框上的锁扣
  const hasp = new THREE.Group(); hasp.position.set(-0.04, 1.28, 0.98); leaf.add(hasp);
  hasp.add(mesh(new THREE.BoxGeometry(0.01, 0.05, 0.08), ironDark, 0, 0, -0.06));
  const haspArm = new THREE.Group(); hasp.add(haspArm);
  haspArm.add(mesh(new THREE.BoxGeometry(0.012, 0.04, 0.16), iron, 0, 0, 0.06));
  // 门顶横铁：导槽（两个 U 形卡）+ 槽末端的凹槽
  const barG = new THREE.Group(); barG.position.set(-0.06, 1.93, 0); leaf.add(barG);
  for (const z of [0.6, 0.86]) { barG.add(mesh(new THREE.BoxGeometry(0.04, 0.012, 0.05), ironDark, -0.005, 0.03, z)); barG.add(mesh(new THREE.BoxGeometry(0.04, 0.012, 0.05), ironDark, -0.005, -0.03, z)); }
  const groove = mesh(new THREE.BoxGeometry(0.012, 0.075, 0.5), ironDark, 0.012, 0.0, 0.7); barG.add(groove);
  const notch = mesh(new THREE.BoxGeometry(0.03, 0.05, 0.04), ironDark, -0.01, 0.045, 0.47); barG.add(notch);
  const bar = mesh(new THREE.BoxGeometry(0.022, 0.035, 0.42), iron, -0.02, 0, 0.93); barG.add(bar);
  // 门框上的扣座（横铁伸进去 = 锁住）
  const keeper = mesh(new THREE.BoxGeometry(0.06, 0.08, 0.06), ironDark, B_X() - 0.07, 1.93, P.door.z1 + 0.06); scene.add(keeper);
  function B_X() { return P.door.x; }
  // 连杆：门把 → 横铁（滑出了槽，歪在一边）
  const rod = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.9, 6), iron, -0.06, 1.47, 0.97); rod.rotation.x = 0.09; leaf.add(rod);
  S.latch = { leaf, bar, barG, groove, notch, rod, handle, lever, hasp, haspArm, keeper, z0: 0.93, z1: 0.66 };
  // 铁屑（门底的地上）
  { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.35), new THREE.MeshStandardMaterial({ map: filingsTex(), transparent: true, alphaTest: 0.2, roughness: 0.6, metalness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })); f.rotation.x = -Math.PI / 2; f.position.set(3.75, 0.004, 0.72); scene.add(f); S.filings = f; }
  // 门挡（橡胶楔子）
  { const g = new THREE.BufferGeometry(); const v = [0, 0, 0, 0.16, 0, 0, 0, 0.05, 0, 0, 0, 0.07, 0.16, 0, 0.07, 0, 0.05, 0.07];
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex([0, 1, 2, 3, 5, 4, 0, 3, 4, 0, 4, 1, 0, 2, 5, 0, 5, 3, 2, 1, 4, 2, 4, 5]); g.computeVertexNormals();
    const st = mesh(g, new THREE.MeshStandardMaterial({ color: 0x1a1612, roughness: 0.9 }), 2.9, 0, 1.1); st.userData.dyn = true; scene.add(st); S.doorStop = st; }
  // 水汽（门开时从门缝漫进来）
  { const c = canvas(64), g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); const mist = [];
    for (let i = 0; i < 7; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color: 0x9aa8b4, transparent: true, opacity: 0, depthWrite: false })); sp.scale.setScalar(0.9 + rnd() * 0.6); sp.position.set(3.6 - rnd() * 0.6, 0.2 + rnd() * 1.2, 0.2 + rnd() * 0.6); sp.userData.base = sp.position.clone(); sp.userData.dyn = true; scene.add(sp); mist.push(sp); }
    S.mist = mist; }

  // ---- 地下室里：罩着布的台灯（放在木箱上）
  const crateM = new THREE.MeshStandardMaterial({ color: 0x6a5238, roughness: 0.8 });
  scene.add(mesh(roundedBox(0.5, 0.5, 0.4, 0.02), crateM, P.lamp.x, 0.25, P.lamp.z));
  S.solids.push([P.lamp.x - 0.27, P.lamp.z - 0.22, P.lamp.x + 0.27, P.lamp.z + 0.22]);
  const lampBase = mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.03, 14), new THREE.MeshStandardMaterial({ color: 0x8a7050, roughness: 0.4, metalness: 0.5 }), P.lamp.x, 0.515, P.lamp.z); scene.add(lampBase);
  scene.add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 6), lampBase.material, P.lamp.x, 0.68, P.lamp.z));
  const shadeM = new THREE.MeshStandardMaterial({ color: 0x2a2018, emissive: 0xffb070, emissiveIntensity: 0, roughness: 0.8, side: THREE.DoubleSide });
  const shade = mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.18, 18, 1, true), shadeM, P.lamp.x, 0.84, P.lamp.z, false); scene.add(shade);
  // 罩在灯罩上的布：一块下垂的红格子布（压暗的那一面朝外）
  const cloth = (() => { const g = new THREE.CylinderGeometry(0.13, 0.27, 0.32, 20, 4, true); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i); const w = 1 + Math.sin(a * 5) * 0.08 * (0.5 - y / 0.32); p.setX(i, p.getX(i) * w); p.setZ(i, p.getZ(i) * w); } g.computeVertexNormals(); return g; })();
  const clothM = new THREE.MeshStandardMaterial({ map: clothTex(), color: 0x9a7a6a, emissive: 0x5a1808, emissiveIntensity: 0, roughness: 1, side: THREE.DoubleSide });
  const clothMesh = mesh(cloth, clothM, P.lamp.x, 0.83, P.lamp.z, false); scene.add(clothMesh);
  const lampFix = { pos: V3(P.lamp.x, 0.85, P.lamp.z), color: 0xff9a5a, I: 0, power: 1, r: 0.1, zone: 'base', angle: 1.4, spotUp: 0.35, dir: V3(0, -1, 0.0001) };
  S.fixtures.push(lampFix);
  S.clothLamp = { fix: lampFix, shadeM, clothM, cloth: clothMesh, shade };
  // ---- 矮桌（毛巾 / 饼干 / 水杯放上去）
  const LT = P.lowTable, woodM = new THREE.MeshStandardMaterial({ color: 0x5a3e26, roughness: 0.55 });
  const lt = new THREE.Group(); lt.position.set(LT.x, 0, LT.z); scene.add(lt);
  lt.add(mesh(roundedBox(0.92, 0.04, 0.52, 0.012), woodM, 0, LT.y - 0.02, 0));
  for (const [x, z] of [[-0.41, -0.21], [0.41, -0.21], [-0.41, 0.21], [0.41, 0.21]]) lt.add(mesh(new THREE.BoxGeometry(0.04, LT.y - 0.04, 0.04), woodM, x, (LT.y - 0.04) / 2, z));
  S.solids.push([LT.x - 0.48, LT.z - 0.28, LT.x + 0.48, LT.z + 0.28]);
  // 毛巾（叠好的）、饼干（一盒 + 几块）、水壶和缺口杯
  const towelM = new THREE.MeshStandardMaterial({ map: clothTex('#cfc6b4', '#b8ac96'), roughness: 1 });
  const towel = mesh(roundedBox(0.3, 0.07, 0.22, 0.03), towelM, P.towel.x, P.towel.y, P.towel.z); towel.userData.dyn = true; scene.add(towel);
  const cookieBox = new THREE.Group(); cookieBox.position.set(P.cookies.x, P.cookies.y, P.cookies.z); cookieBox.userData.dyn = true; scene.add(cookieBox);
  cookieBox.add(mesh(new THREE.BoxGeometry(0.2, 0.06, 0.12), new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'Chips', font: 'bold 60px Arial' }, { text: 'Cookies', font: 'bold 40px Arial' }], { w: 256, h: 160, bg: '#1d4e9a', fg: '#ffd84a', border: '#0d2a5a' }), roughness: 0.6 }), 0, 0.03, 0));
  const ckM = new THREE.MeshStandardMaterial({ color: 0xb08850, roughness: 0.9 });
  const cookies = []; for (let i = 0; i < 3; i++) { const ck = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 14), ckM, -0.04 + i * 0.04, 0.066, 0.0); cookieBox.add(ck); cookies.push(ck); }
  const water = new THREE.Group(); water.position.set(P.water.x, P.water.y, P.water.z); water.userData.dyn = true; scene.add(water);
  const jug = mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.2, 16), new THREE.MeshStandardMaterial({ color: 0xc8d8e0, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.6 }), -0.08, 0.1, 0); water.add(jug);
  // 缺口杯：白色珐琅杯，杯口一个三角缺口（userData.chip 指向缺口那一侧）
  const cupG = new THREE.CylinderGeometry(0.038, 0.032, 0.09, 18, 1, true); { const p = cupG.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); if (p.getY(i) > 0 && Math.abs(a) < 0.3) p.setY(i, p.getY(i) - 0.025 * (1 - Math.abs(a) / 0.3)); } cupG.computeVertexNormals(); }
  const cup = new THREE.Group(); cup.position.set(0.06, 0.045, 0); water.add(cup);
  cup.add(mesh(cupG, new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.35, side: THREE.DoubleSide })));
  cup.add(mesh(new THREE.CircleGeometry(0.034, 16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8aa0b0, roughness: 0.05, metalness: 0.3 }), 0, 0.02, 0));
  S.items = { towel, cookieBox, cookies, water, jug, cup };
  // ---- 两把折叠椅（m11 里十一坐一把，另一把空着）
  const chairM = new THREE.MeshStandardMaterial({ color: 0x6a5a40, roughness: 0.5 }), steel = new THREE.MeshStandardMaterial({ color: 0x8a8c88, roughness: 0.4, metalness: 0.8 });
  const mkChair = (c) => { const ch = new THREE.Group(); ch.position.set(c.x, 0, c.z); ch.rotation.y = c.r; scene.add(ch);
    ch.add(mesh(roundedBox(0.4, 0.03, 0.38, 0.01), chairM, 0, 0.45, 0)); ch.add(mesh(roundedBox(0.38, 0.22, 0.02, 0.008), chairM, 0, 0.72, -0.19));
    for (const sx of [-0.18, 0.18]) { const l1 = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.9, 6), steel, sx, 0.43, -0.01); l1.rotation.x = 0.42; ch.add(l1); const l2 = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.5, 6), steel, sx, 0.23, 0.04); l2.rotation.x = -0.6; ch.add(l2); }
    ch.userData.dyn = true; return ch; };
  S.eChair = mkChair(P.eChair); S.xChair = mkChair(P.xChair);
  // 原来牌桌边那两把椅子挪开一点，免得挡路
  if (S.chairs) { S.chairs[3].position.set(-0.05, 0, 1.3); S.chairs[3].rotation.y = Math.PI; }
  // ---- 门边的杂物箱（塑料周转箱，装着旧玩具）
  const box = new THREE.Group(); box.position.set(P.box.x, 0, P.box.z); box.userData.dyn = true; scene.add(box);
  box.add(mesh(roundedBox(0.55, 0.36, 0.42, 0.02), new THREE.MeshStandardMaterial({ color: 0x3a5a7a, roughness: 0.5 }), 0, 0.18, 0));
  box.add(mesh(new THREE.BoxGeometry(0.2, 0.12, 0.14), new THREE.MeshStandardMaterial({ color: 0xb03a2a, roughness: 0.5 }), 0.1, 0.4, 0.05));
  S.junkBox = box;
  // ---- 镇地图（m12 末尾摊在矮桌上）
  const mapM = new THREE.MeshStandardMaterial({ map: townMapTex(), roughness: 0.9, side: THREE.DoubleSide });
  const map = mesh(new THREE.PlaneGeometry(0.62, 0.46), mapM, LT.x, -10, LT.z, false); map.rotation.x = -Math.PI / 2; map.userData.dyn = true; scene.add(map);
  S.townMap = map;
  // ---- 地下室灯：吊灯、原来的台灯、电视都关着（不开亮灯）；楼梯口的灯泡压到很暗（楼上厨房漏下来的光）
  for (const f of S.fixtures) if (f.zone === 'base' && f !== lampFix) {
    if (f.pos.y > 2.0 && Math.abs(f.pos.x - 2.4) < 0.2) { f.power = 0.25; f.lensGain = 0.25; }
    else { f.power = 0; f.lensGain = 0; }
  }
  S.ambIn = { hemi: 0.1, sky: 0xc8b8a0, gnd: 0x3a2a1a, moon: 0, fog: [0x0b0908, 0.01] };
  S.ambOut = { hemi: 0.16, sky: 0x5a6878, gnd: 0x1f221d, moon: 0.32, fog: [0x10161c, 0.032] };
  S.bounds = [-9, -17, 16, 14];
  S.wh = P;
  return S;
}

// =====================================================================
//  实验室外（m13 / m14）：独立场景，坐标同序章
// =====================================================================
export const LAB = {
  fenceZ: 30, gap: [17.2, 18.8], westX: -12, gateZ: 17,
  cul: { x: 20, zN: 48.4, zS: 58.4, r: 0.95 },
  roadZ: 52,
  // m13（公路南边的林坡）
  m13: {
    start: { x: -15, z: 80.5 }, marker: { x: -7.5, z: 76.5 },
    obsA: { x: 2.2, z: 72.2 }, obsB: { x: 11.2, z: 68.0 },
    wall: { x: 22.4, z: 63.4 }, rag: { x: 23.3, z: 63.9 }, exit: { x: 20, z: 59.6 },
  },
  // m14（围栏外的树坡）
  m14: {
    start: { x: 13.0, z: 38.6 }, prone: { x: 16.0, z: 33.7 }, light: { x: 18.0, z: 31.5, r: 2.35 },
    guardPost: { x: 18.95, z: 29.55 }, guardIdle: { x: 21.5, z: 27.2 },
    drain: { x: 8.6, z: 43.4 }, drainStand: { x: 8.9, z: 45.3 }, booth: { x: -6.0, z: 56.0 },
  },
  bounds: [-40, -20, 60, 92],
};

export function buildLab(renderer, o = {}) {
  seed = 3013;
  const S = new Stage(renderer);
  const scene = S.scene, P = LAB;
  const late = o.mission === 'm14';
  S.outdoorFix = []; S.streetLights = [];
  scene.fog = new THREE.FogExp2(late ? 0x7d7a74 : 0x9aa2a6, late ? 0.011 : 0.0085);
  // ---- 环境贴图（傍晚的天）
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); { const g = new THREE.SphereGeometry(10, 32, 16), col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < g.attributes.position.count; i++) { const y = g.attributes.position.getY(i) / 10, z = g.attributes.position.getZ(i) / 10; const sky = [0.32, 0.40, 0.50], hor = late ? [0.62, 0.46, 0.32] : [0.66, 0.62, 0.55], gnd = [0.12, 0.11, 0.09];
      const c = y > 0 ? sky.map((v, k) => v + (hor[k] - v) * Math.pow(1 - y, 3) * (0.7 + 0.3 * Math.max(0, z))) : gnd.map((v, k) => v + (hor[k] - v) * Math.pow(1 + y, 6)); col.set(c, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); envScene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }))); }
  S.envOut = pm.fromScene(envScene, 0.03).texture; S.envIn = S.envOut; scene.environment = S.envOut; pm.dispose();
  // ---- 天空（跟着镜头）：低处偏暖，西南方向太阳
  const sunDir = late ? V3(-0.62, 0.09, 0.78).normalize() : V3(-0.58, 0.22, 0.78).normalize();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), new THREE.ShaderMaterial({
    uniforms: { uSun: { value: sunDir }, uLate: { value: late ? 1 : 0 } }, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 uSun; uniform float uLate; varying vec3 vD;
      void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.);
        vec3 zen = mix(vec3(0.30, 0.42, 0.58), vec3(0.24, 0.30, 0.42), uLate), hor = mix(vec3(0.80, 0.76, 0.66), vec3(0.88, 0.62, 0.40), uLate);
        vec3 c = mix(hor, zen, pow(y, 0.55));
        float s = max(dot(d, uSun), 0.); c += vec3(1.0, 0.75, 0.45) * (pow(s, 10.) * 0.35 + pow(s, 400.) * 3.0);
        float cl = sin(d.x * 9. + d.z * 4.) * sin(d.z * 7. - d.x * 3.) * 0.5 + 0.5; c = mix(c, c * 0.88 + 0.06, smoothstep(0.55, 0.9, cl) * smoothstep(0.02, 0.3, y));
        if (d.y < 0.) c = mix(hor * 0.7, vec3(0.1), clamp(-d.y * 4., 0., 1.));
        gl_FragColor = vec4(c, 1.); }` }));
  sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.dyn = true; scene.add(sky);
  scene.background = new THREE.Color(0x8a96a0);

  // ---- 地形
  const C = P.cul;
  function groundY(x, z) {
    let y = 0;
    if (z > 30) y = -4 * sm(30, 46, z);
    const road = z > 46 ? sm(46.5, 49.5, z) * (1 - sm(54.5, 57.5, z)) : 0;
    y = y + (-1.2 - y) * road;
    if (z > 55) { y = -1.2 + (-3.0 + 1.2) * sm(55.5, 58.6, z); y += 11 * sm(59.5, 86, z); }
    const cx = Math.abs(x - C.x);
    if (z > 43 && z < C.zN + 0.05 && cx < 2.2) { const k = (1 - sm(1.5, 2.2, cx)) * sm(43, 45, z); y = y + (-4 - y) * k; }
    if (z > C.zS - 0.05 && z < 61.5 && cx < 2.4) { const k = (1 - sm(1.6, 2.4, cx)) * (1 - sm(59.5, 61.5, z)); y = y + (-3.05 - y) * k; }
    // 围栏外树坡上雨水冲出的细沟（m14：从缺口下面往西南，到排水渠口）
    if (z > 33 && z < 44.5) { const gx = 16.0 - (z - 33) * 0.62, d = Math.abs(x - gx); y -= 0.28 * Math.max(0, 1 - d * d / 0.5) * sm(33, 35, z); }
    y += (Math.sin(x * 0.37) * Math.cos(z * 0.29) + Math.sin(x * 0.11 + z * 0.17)) * (z > 31 ? (z > 58 ? 0.35 : 0.12) : 0.02);
    return y;
  }
  const walkY = (x, z) => (Math.abs(x - C.x) < C.r && z > C.zN - 0.1 && z < C.zS + 0.1) ? -3.95 : groundY(x, z);
  S.groundY = walkY; S.terrainY = groundY;
  const gtex = groundTexture();
  const GX0 = -70, GX1 = 90, GZ0 = -60, GZ1 = 110, gw = GX1 - GX0, gd = GZ1 - GZ0;
  const gGeo = new THREE.PlaneGeometry(gw, gd, 160, 200); gGeo.rotateX(-Math.PI / 2);
  const gp = gGeo.attributes.position, gcol = new Float32Array(gp.count * 3), guv = gGeo.attributes.uv;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i) + (GX0 + GX1) / 2, z = gp.getZ(i) + (GZ0 + GZ1) / 2;
    gp.setXYZ(i, x, groundY(x, z) - 0.01, z); guv.setXY(i, x / 4, -z / 4);
    const yard = z < 29.5 && x > P.westX;
    const n = 0.85 + 0.3 * (Math.sin(x * 1.7 + z * 0.9) * Math.sin(x * 0.6 - z * 1.3) * 0.5 + 0.5);
    const c = yard ? [0.44, 0.43, 0.41] : z > 46 && z < 58 ? [0.36, 0.33, 0.27] : [0.42 + 0.05 * Math.sin(x * 0.2), 0.36, 0.22];
    gcol.set(c.map(v => v * n), i * 3);
  }
  gGeo.setAttribute('color', new THREE.BufferAttribute(gcol, 3)); gGeo.computeVertexNormals();
  const ground = mesh(gGeo, new THREE.MeshStandardMaterial({ map: gtex, vertexColors: true, roughness: 0.92, envMapIntensity: 0.3 }), 0, 0, 0, false); scene.add(ground);
  S.groundMesh = ground;
  // ---- 路面：服务车道（z = 17）+ 正门车道（往西出围栏）+ 公路（z = 52）
  const aspM = (rx, ry) => { const t = asphaltTexture(); t.repeat.set(rx, ry); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.75, color: 0x9a9a9a, envMapIntensity: 0.4 }); };
  { const r1 = mesh(new THREE.PlaneGeometry(100, 5).rotateX(-Math.PI / 2), aspM(18, 1), 5, 0.02, P.gateZ, false); scene.add(r1);
    const r2 = mesh(new THREE.PlaneGeometry(160, 6).rotateX(-Math.PI / 2), aspM(28, 1), 10, -1.17, P.roadZ, false); scene.add(r2);
    for (const zz of [P.roadZ - 3.3, P.roadZ + 3.3]) { const sh = mesh(new THREE.PlaneGeometry(160, 0.8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: gtex, color: 0x8a8070, roughness: 0.95 }), 10, -1.18, zz, false); scene.add(sh); }
    for (let x = -60; x < 80; x += 3) { const p = mesh(new THREE.BoxGeometry(0.12, 0.8, 0.12), new THREE.MeshStandardMaterial({ color: 0xd8d4c6, roughness: 0.6 }), x, -0.8, 48.8); if (Math.abs(x - C.x) > 2) scene.add(p); } }
  // ---- 实验室：主楼 + 后楼（白色混凝土，一排排黑窗），屋顶排气管、水塔
  const ct = concreteTextures([214, 212, 204]); ct.map.repeat.set(8, 2); ct.normalMap.repeat.set(8, 2);
  const whiteM = new THREE.MeshStandardMaterial({ map: ct.map, normalMap: ct.normalMap, color: 0xf0efe8, roughness: 0.8 });
  const darkGlass = new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.12, metalness: 0.6, envMapIntensity: 1.2 });
  const steelM = new THREE.MeshStandardMaterial({ color: 0x8a8e8a, roughness: 0.45, metalness: 0.8 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x3a3c3a, roughness: 0.6, metalness: 0.6 });
  const block = (x0, z0, x1, z1, h) => { const b = mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), whiteM, (x0 + x1) / 2, h / 2, (z0 + z1) / 2); scene.add(b); S.solids.push([x0, z0, x1, z1]);
    // 南立面和西立面的窗带
    const wins = [];
    for (let y = 1.6; y < h - 0.8; y += 2.6) {
      for (let x = x0 + 1.6; x < x1 - 1; x += 3.2) { const w = new THREE.PlaneGeometry(1.6, 1.1); w.translate(x, y, z1 + 0.02); wins.push(w); }
      for (let z = z0 + 1.6; z < z1 - 1; z += 3.2) { const w = new THREE.PlaneGeometry(1.6, 1.1); w.rotateY(-Math.PI / 2); w.translate(x0 - 0.02, y, z); wins.push(w); }
    }
    if (wins.length) scene.add(mesh(mergeGeometries(wins), darkGlass, 0, 0, 0, false));
    const lid = mesh(new THREE.BoxGeometry(x1 - x0 + 0.3, 0.3, z1 - z0 + 0.3), new THREE.MeshStandardMaterial({ color: 0xc8c6be, roughness: 0.7 }), (x0 + x1) / 2, h + 0.15, (z0 + z1) / 2); scene.add(lid);
    return b; };
  block(-8, -34, 40, 11.5, 7.4);
  block(30, 11.5, 44, 15.2, 4.2);          // 后楼（装卸门朝西）
  block(-8, -52, 12, -34, 10.5);           // 北边的高楼（远景）
  for (const x of [2, 20, 31]) { scene.add(mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.6, 14), darkSteel, x, 8.4, 6)); }
  { const st = mesh(new THREE.CylinderGeometry(0.9, 1.2, 22, 16), new THREE.MeshStandardMaterial({ color: 0xb8b0a4, roughness: 0.7 }), 26, 11, -20); scene.add(st); }
  // 维修门外的水泥坡（序章里她出来的地方）、楼边壁灯
  scene.add(mesh(new THREE.BoxGeometry(2.2, 0.16, 2.6), new THREE.MeshStandardMaterial({ color: 0x8a8880, roughness: 0.9 }), 13.0, -0.075, 12.7));
  // 后楼的装卸门（朝西）+ 门上的挂钟 + 推着床栏移动车进去的人走的那条路
  { const dg = mesh(new THREE.BoxGeometry(0.06, 2.6, 2.4), new THREE.MeshStandardMaterial({ color: 0x5a5e5a, roughness: 0.5, metalness: 0.5 }), 29.97, 1.3, 13.4); scene.add(dg);
    const clk = mesh(new THREE.CircleGeometry(0.42, 28), new THREE.MeshStandardMaterial({ map: clockTexture(late ? 4 : 3, late ? 35 : 58), roughness: 0.5 }), 29.95, 3.35, 13.4, false); clk.rotation.y = -Math.PI / 2; scene.add(clk);
    S.loadingDoor = V3(29.9, 0, 13.4); }
  // ---- 西南围栏 z = 30（x −12 … 48，缺口 x 17.2–18.8：下半截网片朝林侧弯折）+ 西侧围栏 x = −12（正门车道口）
  const fTex = fenceTexture();
  const fenceMat = new THREE.MeshStandardMaterial({ map: fTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.7, color: 0xc4c8c2 });
  const fenceSeg = (x0, z0, x1, z1, h = 3) => {
    const L = Math.hypot(x1 - x0, z1 - z0), g = new THREE.PlaneGeometry(L, h);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L / 0.12, uv.getY(i) * h / 0.12);
    const m = mesh(g, fenceMat, (x0 + x1) / 2, h / 2, (z0 + z1) / 2); m.rotation.y = -Math.atan2(z1 - z0, x1 - x0); scene.add(m);
    S.solids.push([Math.min(x0, x1) - 0.06, Math.min(z0, z1) - 0.06, Math.max(x0, x1) + 0.06, Math.max(z0, z1) + 0.06]);
  };
  fenceSeg(P.westX, P.fenceZ, P.gap[0], P.fenceZ); fenceSeg(P.gap[1], P.fenceZ, 48, P.fenceZ);
  fenceSeg(P.westX, -40, P.westX, P.gateZ - 3); fenceSeg(P.westX, P.gateZ + 3, P.westX, P.fenceZ);
  // 网片的接缝：每 3.2 m 一根立柱 + 立柱两边一条压条
  const posts = [];
  for (let x = P.westX; x <= 48; x += 3.2) posts.push([x, P.fenceZ]);
  for (let z = -40; z <= P.fenceZ; z += 3.2) if (Math.abs(z - P.gateZ) > 3.2) posts.push([P.westX, z]);
  { const gs = []; for (const [x, z] of posts) { const g = new THREE.CylinderGeometry(0.045, 0.045, 3.4, 8); g.translate(x, 1.7, z); gs.push(g); const a = new THREE.BoxGeometry(0.04, 0.5, 0.04); a.rotateX(z === P.fenceZ ? 0.7 : 0); a.rotateZ(z === P.fenceZ ? 0 : -0.7); a.translate(x + (z === P.fenceZ ? 0 : -0.15), 3.55, z + (z === P.fenceZ ? 0.15 : 0)); gs.push(a); }
    for (const y of [1.25, 2.98]) { const g = new THREE.CylinderGeometry(0.025, 0.025, 60, 6); g.rotateZ(Math.PI / 2); g.translate(18, y, P.fenceZ); gs.push(g); }
    for (let k = 0; k < 3; k++) { const g = new THREE.CylinderGeometry(0.006, 0.006, 60, 4); g.rotateZ(Math.PI / 2); g.translate(18, 3.35 + k * 0.13, P.fenceZ + 0.25 + k * 0.08); gs.push(g); }
    scene.add(mesh(mergeGeometries(gs.map(g => g.index ? g.toNonIndexed() : g)), steelM)); }
  // 缺口：上半截固定、下半截网片朝林侧（+z）弯折，下摆挂着病号服的第二块布
  const gapTop = new THREE.PlaneGeometry(P.gap[1] - P.gap[0], 1.75); { const u = gapTop.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 1.6 / 0.12, u.getY(i) * 1.75 / 0.12); }
  scene.add(mesh(gapTop, fenceMat, 18, 3 - 0.875, P.fenceZ));
  const flapPivot = new THREE.Group(); flapPivot.position.set(18, 1.25, P.fenceZ); flapPivot.rotation.x = -0.55; scene.add(flapPivot);
  const flapG = new THREE.PlaneGeometry(P.gap[1] - P.gap[0], 1.25, 4, 4); { const u = flapG.attributes.uv, p = flapG.attributes.position; for (let i = 0; i < u.count; i++) { u.setXY(i, u.getX(i) * 1.6 / 0.12, u.getY(i) * 1.25 / 0.12); const y = p.getY(i); p.setZ(i, Math.pow(Math.max(0, -y) / 0.625, 2) * 0.12 * (1 + 0.3 * Math.sin(p.getX(i) * 4))); } flapG.computeVertexNormals(); }
  const flap = mesh(flapG, fenceMat, 0, -0.625, 0); flapPivot.add(flap);
  const rag2 = mesh(new THREE.PlaneGeometry(0.14, 0.1), new THREE.MeshStandardMaterial({ color: 0xe8ecef, roughness: 0.95, side: THREE.DoubleSide }), 0.28, -1.18, 0.16, false); rag2.rotation.z = 0.4; flapPivot.add(rag2);
  S.solids.push([P.gap[0], P.fenceZ - 0.06, P.gap[1], P.fenceZ + 0.06]);
  S.gapRag = rag2; S.flapPivot = flapPivot;
  // 缺口里侧：新手电（横放）+ 一双工作靴 + 看守脚下那块石头
  const torch = new THREE.Group(); torch.position.set(17.7, 0.04, 29.3); torch.rotation.y = 0.6; scene.add(torch);
  torch.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.24, 12).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4, metalness: 0.6 })));
  torch.add(mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.06, 12).rotateZ(Math.PI / 2), steelM, 0.14, 0, 0));
  addProp(S, 'rubber_boots', { x: 18.45, z: 29.15, ry: 2.6, fit: { h: 0.36 }, solid: false });
  scene.add(mesh(new THREE.DodecahedronGeometry(0.22, 0), new THREE.MeshStandardMaterial({ color: 0x6a665e, roughness: 0.9 }), 18.2, 0.06, 31.1));
  S.gapTorch = torch;
  // 便携探照灯（三脚架）：照着缺口外面那片地（“连我踩过的那块石头都照着”）
  addProp(S, 'portable_searchlight', { x: 19.6, z: 27.6, ry: -2.6, fit: { h: 1.5 } });
  const gapFix = { pos: V3(19.5, 1.5, 27.8), color: 0xfff0d6, I: late ? 26 : 14, angle: 0.55, penumbra: 0.5, keyGain: 1.5, spotUp: 0, dir: V3(-0.45, -0.5, 1).normalize() };
  S.outdoorFix.push(gapFix); S.gapFix = gapFix;
  // 光锥（加色）
  const coneMat = (color, a) => new THREE.ShaderMaterial({ uniforms: { uColor: { value: new THREE.Color(color) }, uA: { value: a } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = uv.y; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uA; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(abs(dot(vN,vV)), 2.2); gl_FragColor = vec4(uColor * uA * f * pow(vY, 2.0), 1.); }' });
  const cone = (pos, dir, len, rad, color, a) => { const g = new THREE.ConeGeometry(rad, len, 20, 1, true); g.translate(0, -len / 2, 0); const m = new THREE.Mesh(g, coneMat(color, a)); m.position.copy(pos); m.quaternion.setFromUnitVectors(V3(0, -1, 0), dir.clone().normalize()); m.renderOrder = 5; m.userData.dyn = true; scene.add(m); return m; };
  S.gapCone = cone(gapFix.pos, gapFix.dir, 5.5, 1.6, 0xfff0d6, late ? 0.08 : 0.04);
  // ---- 正门车道口：新刷的黄黑漆立柱、栏杆、门岗亭、挂牌「市政水处理工程」
  { const paint = new THREE.MeshStandardMaterial({ map: (() => { const c = canvas(64, 256), g = c.getContext('2d'); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#141414' : '#f2c21a'; g.fillRect(0, i * 32, 64, 32); } return tex(c); })(), roughness: 0.35 });
    for (const z of [P.gateZ - 3, P.gateZ + 3]) scene.add(mesh(new THREE.BoxGeometry(0.35, 1.5, 0.35), paint, P.westX, 0.75, z));
    const arm = mesh(new THREE.BoxGeometry(0.1, 0.1, 5.6), paint, P.westX - 0.25, 1.1, P.gateZ); scene.add(arm);
    const booth = mesh(roundedBox(2.0, 2.5, 2.0, 0.05), whiteM, P.westX + 2.2, 1.25, P.gateZ + 4.5); scene.add(booth); S.solids.push([P.westX + 1.2, P.gateZ + 3.5, P.westX + 3.2, P.gateZ + 5.5]);
    const bw = mesh(new THREE.PlaneGeometry(1.4, 0.8), darkGlass, P.westX + 1.18, 1.6, P.gateZ + 4.5, false); bw.rotation.y = -Math.PI / 2; scene.add(bw);
    const signM = new THREE.MeshStandardMaterial({ map: signTexture([{ text: '霍金斯市政水处理工程', font: 'bold 64px "Microsoft YaHei",sans-serif' }, { text: 'HAWKINS PUBLIC WORKS · WATER TREATMENT', font: 'bold 30px Arial' }, { text: '施工重地 · 闲人免进', font: '36px "Microsoft YaHei",sans-serif' }], { w: 1024, h: 300, bg: '#f4f2ea', fg: '#18305a', border: '#18305a' }), roughness: 0.5, side: THREE.DoubleSide });
    const sgn = mesh(new THREE.PlaneGeometry(3.4, 1.0), signM, P.westX - 0.3, 2.5, P.gateZ - 4.6, false); sgn.rotation.y = -Math.PI / 2; scene.add(sgn);
    for (const dz of [-1.5, 1.5]) scene.add(mesh(new THREE.BoxGeometry(0.1, 3.0, 0.1), steelM, P.westX - 0.32, 1.5, P.gateZ - 4.6 + dz));
    const gateRoad = mesh(new THREE.PlaneGeometry(40, 5).rotateX(-Math.PI / 2), aspM(7, 1), P.westX - 20, 0.021, P.gateZ, false); scene.add(gateRoad);
    // 新漆的车道口：地上两道黄线
    for (const dz of [-2.3, 2.3]) scene.add(mesh(new THREE.PlaneGeometry(6, 0.16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2c21a, roughness: 0.4 }), P.westX - 2, 0.03, P.gateZ + dz, false));
    S.gate = V3(P.westX, 1.2, P.gateZ); S.gateSign = sgn; }
  // ---- 公路涵洞（x = 20）：水泥管、两头端墙、翼墙
  { const ct2 = concreteTextures([128, 126, 118]); const cM = new THREE.MeshStandardMaterial({ map: ct2.map, normalMap: ct2.normalMap, roughness: 0.9 });
    const L = C.zS - C.zN, pipe = mesh(new THREE.CylinderGeometry(C.r + 0.12, C.r + 0.12, L, 24, 1, true).rotateX(Math.PI / 2), cM, C.x, -4 + C.r - 0.15, (C.zN + C.zS) / 2); scene.add(pipe);
    const inner = mesh(new THREE.CylinderGeometry(C.r, C.r, L, 24, 1, true).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a3a36, roughness: 0.95, side: THREE.BackSide }), C.x, -4 + C.r - 0.15, (C.zN + C.zS) / 2); scene.add(inner);
    for (const [z, d, yb] of [[C.zN - 0.1, 0.35, -4], [C.zS - 0.25, 0.35, -3.05]]) { const hw = new THREE.Shape(); hw.moveTo(-3, -0.4); hw.lineTo(3, -0.4); hw.lineTo(3, 2.9); hw.lineTo(-3, 2.9); hw.lineTo(-3, -0.4); const h = new THREE.Path(); h.absarc(0, C.r - 0.15 - (yb + 4), C.r + 0.05, 0, TAU, true); hw.holes.push(h);
      scene.add(mesh(new THREE.ExtrudeGeometry(hw, { depth: d, bevelEnabled: false }), cM, C.x, yb, z)); }
    for (const s of [-1, 1]) { scene.add(mesh(new THREE.BoxGeometry(0.3, 2.2, 4), cM, C.x + s * 2.2, -3.2, C.zN - 2.0)); S.solids.push([C.x + s * 2.2 - 0.3, C.zN - 4, C.x + s * 2.2 + 0.3, C.zN]); }
    S.solids.push([C.x - C.r - 0.4, C.zN, C.x - C.r + 0.1, C.zS], [C.x + C.r - 0.1, C.zN, C.x + C.r + 0.4, C.zS]);
    // 公路是路堤：除了涵洞以外，不让人在路堤坡面上横穿（m13 / m14 都走涵洞）
    // —— 改成“走上公路 = 被巡逻车看见”的失败判定（关卡里），这里不加碰撞
    // 沟里的积水
    const wM = new THREE.MeshStandardMaterial({ color: 0x1a2024, roughness: 0.06, metalness: 0.6, envMapIntensity: 1.6 });
    scene.add(mesh(new THREE.PlaneGeometry(30, 2.4).rotateX(-Math.PI / 2), wM, 18, -3.95, 45.6, false));
    scene.add(mesh(new THREE.PlaneGeometry(3.0, 3.0).rotateX(-Math.PI / 2), wM, C.x, -3.0, 59.6, false));
    S.culvertM = cM;
    // ---- 排水渠口（涵洞西边 11 m 的路堤下）：小端墙 + Ø0.7 导管 + 铁箅子 + 碎石；护坡工程牌「B3 回水」；导管旁的方框编号
    const D = P.m14.drain, dy = groundY(D.x, D.z);
    const dw = mesh(new THREE.BoxGeometry(2.6, 1.6, 0.4), cM, D.x, dy + 0.4, D.z - 0.25); scene.add(dw); S.solids.push([D.x - 1.3, D.z - 0.5, D.x + 1.3, D.z]);
    const dp = mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.5, 18, 1, true).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a2a28, roughness: 0.8, side: THREE.DoubleSide }), D.x, dy + 0.15, D.z + 0.05); scene.add(dp);
    const grate = new THREE.Group(); grate.position.set(D.x, dy + 0.15, D.z + 0.3); scene.add(grate);
    for (let k = -3; k <= 3; k++) grate.add(mesh(new THREE.BoxGeometry(0.02, 0.7, 0.02), darkSteel, k * 0.1, 0, 0));
    grate.add(mesh(new THREE.TorusGeometry(0.36, 0.02, 6, 20), darkSteel));
    scatter(S, 'rock_moss_set_01', [[D.x - 1.0, D.z + 0.8, 0.4, 0.2], [D.x + 1.1, D.z + 0.7, 2.1, 0.18]], { fit: { w: 6 }, sink: 0.1, cast: false });
    const gravel = []; for (let i = 0; i < 26; i++) { const g = new THREE.DodecahedronGeometry(0.05 + rnd() * 0.07, 0); g.translate(D.x + (rnd() - 0.5) * 2.0, groundY(D.x, D.z + 0.8) + 0.03, D.z + 0.4 + rnd() * 1.0); gravel.push(g); }
    scene.add(mesh(mergeGeometries(gravel), new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 0.95 }), 0, 0, 0, false));
    const plateM = new THREE.MeshStandardMaterial({ map: signTexture([{ text: '护坡工程', font: 'bold 52px "Microsoft YaHei",sans-serif' }, { text: 'B3 回水', font: 'bold 92px "Microsoft YaHei",Arial' }, { text: 'NO. 3-B · 霍金斯市政', font: '30px "Microsoft YaHei",Arial' }], { w: 512, h: 400, bg: '#e8e2cc', fg: '#3a2a14', border: '#3a2a14' }), roughness: 0.6, side: THREE.DoubleSide });
    const plate = mesh(new THREE.PlaneGeometry(0.62, 0.48), plateM, D.x + 1.75, dy + 1.05, D.z + 0.05, false); plate.rotation.y = -0.25; scene.add(plate);
    scene.add(mesh(new THREE.BoxGeometry(0.06, 1.4, 0.06), steelM, D.x + 1.75, dy + 0.4, D.z + 0.02));
    const boxM = new THREE.MeshStandardMaterial({ map: (() => { const c = canvas(256, 128), g = c.getContext('2d'); g.clearRect(0, 0, 256, 128); g.strokeStyle = 'rgba(30,30,30,.92)'; g.lineWidth = 9; g.strokeRect(20, 20, 88, 88); g.fillStyle = 'rgba(30,30,30,.92)'; g.font = 'bold 70px Arial'; g.fillText('3', 44, 92); g.font = 'bold 48px Arial'; g.fillText('-B', 128, 86); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })(), transparent: true, alphaTest: 0.1, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
    const stencil = mesh(new THREE.PlaneGeometry(0.42, 0.21), boxM, D.x + 0.7, dy + 0.32, D.z - 0.04, false); scene.add(stencil);
    S.drain = { plate, stencil, pipe: V3(D.x, dy + 0.15, D.z + 0.3), y: dy };
  }
  // ---- 公路南边林坡：旧界桩、观察点（大石头 + 灌木）、低石墙、缠着白布的树
  const M13 = P.m13;
  { const post = mesh(new THREE.BoxGeometry(0.16, 0.9, 0.16), new THREE.MeshStandardMaterial({ color: 0xbab4a4, roughness: 0.85 }), M13.marker.x + 0.5, groundY(M13.marker.x + 0.5, M13.marker.z - 0.6) + 0.4, M13.marker.z - 0.6); post.rotation.z = 0.12; scene.add(post);
    const cap = mesh(new THREE.PlaneGeometry(0.15, 0.3), new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'U.S.', font: 'bold 40px Arial' }, { text: '1952', font: 'bold 40px Arial' }], { w: 128, h: 256, bg: '#cfc8b4', fg: '#3a3424', border: null }), roughness: 0.8 }), M13.marker.x + 0.5, groundY(M13.marker.x + 0.5, M13.marker.z - 0.6) + 0.6, M13.marker.z - 0.6 + 0.085, false); scene.add(cap);
    S.solids.push([M13.marker.x + 0.38, M13.marker.z - 0.72, M13.marker.x + 0.62, M13.marker.z - 0.48]); S.markerPost = post; }
  const rockM = new THREE.MeshStandardMaterial({ color: 0x7a766c, roughness: 0.92 });
  for (const ob of [M13.obsA, M13.obsB]) { const r = mesh(new THREE.DodecahedronGeometry(1.0, 1), rockM, ob.x + 0.2, groundY(ob.x, ob.z - 1) + 0.35, ob.z - 1.1); r.scale.set(1.4, 0.8, 0.9); scene.add(r); S.solids.push([ob.x - 1.1, ob.z - 1.8, ob.x + 1.5, ob.z - 0.45]); }
  scatter(S, 'fern_02', [[M13.obsA.x - 1.3, M13.obsA.z - 0.6, 0.3, 1.1], [M13.obsA.x + 1.6, M13.obsA.z - 0.4, 1.2, 1.0], [M13.obsB.x - 1.2, M13.obsB.z - 0.5, 2.0, 1.1], [M13.obsB.x + 1.5, M13.obsB.z - 0.3, 0.7, 1.0], [M13.marker.x - 0.8, M13.marker.z - 0.8, 0.5, 1.0], [M13.marker.x + 1.3, M13.marker.z - 0.7, 2.5, 0.9]], { fit: { w: 1.0 }, cast: false, tint: 0.8 });
  { const W = M13.wall, stones = []; for (let i = 0; i < 34; i++) { const t = i / 34, g = new THREE.DodecahedronGeometry(0.22 + rnd() * 0.1, 0); g.scale(1.3, 0.8, 1); const x = W.x - 3.4 + t * 6.8, z = W.z - 0.4 + Math.sin(t * 3) * 0.3; g.translate(x, groundY(x, z) + 0.18 + (i % 2) * 0.26, z); stones.push(g); }
    scene.add(mesh(mergeGeometries(stones), rockM)); S.solids.push([W.x - 3.5, W.z - 0.75, W.x + 3.5, W.z]);
    // 墙头一截旧铁栏（锈）：两人从它后面走过，影子在脸上滑过去
    const bars = []; for (let i = 0; i < 13; i++) { const x = W.x - 3.0 + i * 0.5, z = W.z - 0.4 + Math.sin((i / 13) * 3) * 0.3, y0 = groundY(x, z) + 0.55; const g = new THREE.CylinderGeometry(0.018, 0.018, 1.0, 6); g.translate(x, y0 + 0.5, z); bars.push(g); }
    { const g = new THREE.BoxGeometry(6.4, 0.04, 0.04); g.translate(W.x + 0.0, groundY(W.x, W.z) + 1.5, W.z - 0.3); bars.push(g.toNonIndexed()); }
    scene.add(mesh(mergeGeometries(bars.map(g => g.index ? g.toNonIndexed() : g)), new THREE.MeshStandardMaterial({ color: 0x5a3a26, roughness: 0.7, metalness: 0.6 }))); }
  // 缠着白布的树：树干 + 一段被撕开的白布（十一捏起布边对袖口）
  { const R = M13.rag, ty = groundY(R.x, R.z);
    const tr = mesh(new THREE.CylinderGeometry(0.2, 0.28, 8, 12), new THREE.MeshStandardMaterial({ color: 0x4a3e32, roughness: 0.95 }), R.x, ty + 4, R.z); scene.add(tr); S.solids.push([R.x - 0.3, R.z - 0.3, R.x + 0.3, R.z + 0.3]);
    const rg = new THREE.PlaneGeometry(0.16, 0.22, 3, 3); { const p = rg.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getY(i) * 20) * 0.01); rg.computeVertexNormals(); }
    const rag = mesh(rg, new THREE.MeshStandardMaterial({ color: 0xe6eaec, roughness: 0.95, side: THREE.DoubleSide }), R.x - 0.2, ty + 1.05, R.z - 0.12, false); rag.rotation.y = -0.9; rag.rotation.z = 0.25; rag.userData.dyn = true; scene.add(rag);
    S.rag = rag; }
  // ---- 路边公话亭（公路南侧的路肩上）
  { const B = P.m14.booth, by = groundY(B.x, B.z);
    const frame = new THREE.MeshStandardMaterial({ color: 0x8a8a84, roughness: 0.4, metalness: 0.7 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x9ab0b8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 1.4 });
    const g = new THREE.Group(); g.position.set(B.x, by, B.z); scene.add(g);
    for (const [x, z] of [[-0.48, -0.48], [0.48, -0.48], [-0.48, 0.48], [0.48, 0.48]]) g.add(mesh(new THREE.BoxGeometry(0.05, 2.3, 0.05), frame, x, 1.15, z));
    g.add(mesh(new THREE.BoxGeometry(1.04, 0.1, 1.04), frame, 0, 2.33, 0));
    const roofSign = mesh(new THREE.BoxGeometry(1.0, 0.22, 1.0), new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'TELEPHONE', font: 'bold 64px Arial' }], { w: 512, h: 96, bg: '#1d4e9a', fg: '#f2f2f2', border: null }), roughness: 0.5 }), 0, 2.5, 0); g.add(roofSign);
    for (const [w, d, x, z] of [[0.96, 0.01, 0, 0.48], [0.01, 0.96, -0.48, 0], [0.01, 0.96, 0.48, 0]]) { const p = mesh(new THREE.BoxGeometry(w, 1.9, d), glass, x, 1.2, z, false); p.renderOrder = 2; g.add(p); }
    g.add(mesh(new THREE.BoxGeometry(0.96, 2.1, 0.04), frame, 0, 1.15, -0.48));
    const phone = new THREE.Group(); phone.position.set(0, 1.35, -0.43); g.add(phone);
    phone.add(mesh(roundedBox(0.22, 0.34, 0.1, 0.02), new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.4, metalness: 0.5 })));
    const recv = mesh(roundedBox(0.05, 0.22, 0.05, 0.015), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 }), -0.13, 0.02, 0.05); phone.add(recv);
    g.add(mesh(new THREE.BoxGeometry(0.6, 0.03, 0.26), frame, 0, 1.0, -0.33));     // 台面
    const note = mesh(new THREE.PlaneGeometry(0.14, 0.1), new THREE.MeshStandardMaterial({ map: paperTex(['南希，回电', '学校']), roughness: 0.9 }), 0.2, 1.42, -0.455, false); g.add(note);
    S.solids.push([B.x - 0.52, B.z - 0.52, B.x + 0.52, B.z - 0.42], [B.x - 0.52, B.z - 0.52, B.x - 0.42, B.z + 0.52], [B.x + 0.42, B.z - 0.52, B.x + 0.52, B.z + 0.52]);
    S.booth = { g, phone, recv, note, pos: V3(B.x, by, B.z) }; }
  // ---- 白车（实验室的巡逻车，车顶探照灯）+ 推床栏移动车的人走的路
  const van = makeVan(); van.position.set(36, groundY(36, 17), 18.4); van.rotation.y = -Math.PI / 2; scene.add(van); van.userData.dyn = true; S.van = van;
  const patrol = makeVan(); patrol.position.set(34, -1.2, P.roadZ + 1.4); patrol.rotation.y = -Math.PI / 2; scene.add(patrol); patrol.userData.dyn = true; S.patrol = patrol;
  { const lamp = new THREE.Group(); lamp.position.set(0.4, 2.35, 1.0); patrol.add(lamp); lamp.add(mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 14).rotateX(Math.PI / 2), darkSteel));
    const lens = mesh(new THREE.CircleGeometry(0.1, 14), new THREE.MeshBasicMaterial({ color: 0xfff6e0 }), 0, 0, 0.105, false); lamp.add(lens); S.patrolLamp = lamp; S.patrolLens = lens; }
  const patrolFix = { pos: V3(), color: 0xfff2dc, I: 0, angle: 0.22, penumbra: 0.35, keyGain: 1.8, spotUp: 0, dir: V3(0, -0.3, 1) };
  S.outdoorFix.push(patrolFix); S.patrolFix = patrolFix;
  S.patrolCone = cone(V3(), V3(0, -0.2, 1), 18, 2.2, 0xfff2dc, late ? 0.07 : 0.05);
  // 床栏移动车（推进后楼）
  { const gur = new THREE.Group(); scene.add(gur); gur.userData.dyn = true;
    gur.add(mesh(new THREE.BoxGeometry(0.7, 0.06, 1.9), steelM, 0, 0.8, 0)); gur.add(mesh(new THREE.BoxGeometry(0.66, 0.12, 1.8), new THREE.MeshStandardMaterial({ color: 0xe4e6e2, roughness: 0.9 }), 0, 0.88, 0));
    for (const s of [-1, 1]) { gur.add(mesh(new THREE.BoxGeometry(0.02, 0.28, 1.6), steelM, s * 0.36, 1.05, 0)); }
    for (const [x, z] of [[-0.3, -0.8], [0.3, -0.8], [-0.3, 0.8], [0.3, 0.8]]) gur.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 6), steelM, x, 0.4, z));
    S.gurney = gur; }
  // ---- 树：围栏外的树坡（北坡，z 31–46）+ 公路南边的林坡（z 60–100）+ 围栏里几棵 + 外围
  const spots = [];
  const clearN = (x, z) => (Math.abs(x - (16.0 - (z - 33) * 0.62)) < 1.6 && z < 45) || (Math.abs(x - 18) < 2.8 && z < 34.5) || (Math.abs(x - C.x) < 4 && z > 41) || (Math.abs(x - P.m14.drain.x) < 2.8 && z > 41);
  for (let i = 0; i < 120; i++) { const x = -14 + rnd() * 64, z = 31.5 + rnd() * 13.5; if (clearN(x, z)) continue; const k = rnd();
    // 从南坡往北看的视线走廊（x −10 … 25）：北坡上只种矮一点的树
    const corridor = x > -10 && x < 26; const f = k < 0.4 ? 'elm_medium' : k < 0.62 ? 'oak_medium' : k < 0.84 ? 'oak_young' : 'shrub_bush';
    spots.push({ f, x, z, r: rnd() * TAU, h: f === 'shrub_bush' ? 0.9 + rnd() : corridor ? 6 + rnd() * 3.5 : 9 + rnd() * 8 }); }
  const route = [M13.start, M13.marker, M13.obsA, M13.obsB, M13.wall, M13.exit];
  const nearRoute = (x, z) => { for (let i = 0; i < route.length - 1; i++) { const a = route[i], b = route[i + 1], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz))); if (Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < 2.6) return true; } return false; };
  for (let i = 0; i < 260; i++) { const x = -40 + rnd() * 100, z = 60 + rnd() * 40; if (nearRoute(x, z) || Math.hypot(x - P.m14.booth.x, z - P.m14.booth.z) < 4 || (Math.abs(x - C.x) < 3.5 && z < 63)) continue;
    const k = rnd(), f = k < 0.36 ? 'elm_medium' : k < 0.58 ? 'oak_medium' : k < 0.8 ? 'oak_young' : 'shrub_bush';
    // 视线前方（观察点北边 6 m 以内）不种高树
    const front = route.some(p => z < p.z && z > p.z - 8 && Math.abs(x - p.x) < 7);
    spots.push({ f: front ? 'shrub_bush' : f, x, z, r: rnd() * TAU, h: front ? 0.8 + rnd() * 0.8 : f === 'shrub_bush' ? 0.9 + rnd() : f === 'oak_young' ? 7 + rnd() * 5 : 10 + rnd() * 9 }); }
  for (let i = 0; i < 14; i++) { const x = -10 + rnd() * 58; if (Math.abs(x - 18) < 4 || Math.abs(x - 13) < 3) continue; spots.push({ f: 'oak_medium', x, z: 23.5 + rnd() * 4.5, r: rnd() * TAU, h: 10 + rnd() * 6 }); }
  for (let i = 0; i < 160; i++) { const x = -70 + rnd() * 30, z = -40 + rnd() * 130; spots.push({ f: rnd() < 0.5 ? 'elm_medium' : 'oak_medium', x, z, r: rnd() * TAU, h: 11 + rnd() * 8 }); }
  for (let i = 0; i < 80; i++) { const x = 50 + rnd() * 30, z = 20 + rnd() * 70; if (z > 46 && z < 58) continue; spots.push({ f: rnd() < 0.5 ? 'elm_medium' : 'oak_young', x, z, r: rnd() * TAU, h: 9 + rnd() * 8 }); }
  for (const s of spots) if (s.f !== 'shrub_bush') S.solids.push([s.x - 0.3, s.z - 0.3, s.x + 0.3, s.z + 0.3]);
  S.ready = plantLod(S, spots, groundY);
  // 林地：蕨、枯枝、倒木（实例化）
  { const pick = (n, x0, x1, z0, z1) => { const out = []; for (let i = 0; i < n * 3 && out.length < n; i++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (!nearRoute(x, z) && !clearN(x, z)) out.push([x, z, rnd() * TAU, 0.7 + rnd() * 0.6]); } return out; };
    scatter(S, 'fern_02', pick(80, -20, 40, 60, 90), { fit: { w: 0.95 }, cast: false, tint: 0.85 });
    scatter(S, 'fern_02', pick(40, -10, 40, 32, 45), { fit: { w: 0.95 }, cast: false, tint: 0.85 });
    scatter(S, 'dry_branches_medium_01', pick(30, -20, 40, 60, 90), { fit: { w: 1.1 }, cast: false, tint: 0.9 });
    scatter(S, 'dead_tree_trunk', pick(6, -20, 40, 64, 92), { fit: { w: 3.0 }, sink: 0.1 });
    // 缺口外的草秆（趴下时镜头贴着它们）
    const grass = []; for (let i = 0; i < 260; i++) { const x = 14.5 + rnd() * 4.5, z = 32.2 + rnd() * 3.2; if (Math.hypot(x - P.m14.light.x, z - P.m14.light.z) < 1.0) continue; const h = 0.25 + rnd() * 0.35, g = new THREE.PlaneGeometry(0.03, h); g.translate(0, h / 2, 0); g.rotateY(rnd() * TAU); g.rotateZ((rnd() - 0.5) * 0.4); g.translate(x, groundY(x, z), z); grass.push(g); }
    scene.add(mesh(mergeGeometries(grass), new THREE.MeshStandardMaterial({ color: 0x8a8a52, roughness: 0.9, side: THREE.DoubleSide }), 0, 0, 0, false)); }
  S.propsReady = resolveProps(S);
  // ---- 灯
  S.lights = makeLightRig(scene, { torch: true, shadowSize: 1024 });
  const sun = S.lights.moon; sun.color.setHex(late ? 0xffb27a : 0xffe2bc); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  const sc = sun.shadow.camera; sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 140; sc.updateProjectionMatrix();
  S.sunDir = sunDir;
  S.indoor = () => false;
  S.zoneOf = () => 'out';
  S.ceilingAt = () => 99;
  S.bounds = P.bounds.slice();
  S.ambOut = late ? { hemi: 0.55, sky: 0xb8b0a8, gnd: 0x3a3428, moon: 1.15, fog: [0x7d7a74, 0.011] } : { hemi: 0.75, sky: 0xc4ccd4, gnd: 0x4a4434, moon: 1.9, fog: [0x9aa2a6, 0.0085] };
  S.ambIn = S.ambOut;
  S.lab = P;
  const _c = V3();
  S.update = (dt, cam) => {
    sky.position.copy(cam);
    sun.position.copy(cam).addScaledVector(sunDir, 70); sun.target.position.copy(cam).add(_c.set(0, -2, 0)); sun.target.updateMatrixWorld();
    if (S.updateTrees) S.updateTrees(cam);
    if (S.scatterMeshes) for (const c of S.scatterMeshes) { const d2 = c.userData.cell.distanceToSquared(_c.set(cam.x, 0, cam.z)); c.visible = d2 < 55 * 55; c.castShadow = c.userData.shadowOk && d2 < 16 * 16; }
  };
  return S;
}

// 树：镜头 R 米内画完整模型（近处投影），外面换成十字交叉的替身面片（启动时从模型正面拍一张）
function plantLod(S, spots, groundY) {
  const scene = S.scene, renderer = S.renderer, loader = new GLTFLoader();
  const kinds = [...new Set(spots.map(s => s.f))];
  const sets = [], last = V3(1e9, 0, 0), R = 30;
  S.updateTrees = (cam, force) => {
    if (!sets.length) return;
    if (!force && Math.hypot(cam.x - last.x, cam.z - last.z) < 1.5) return;
    last.copy(cam);
    for (const s of sets) {
      let nf = 0, ni = 0;
      for (let i = 0; i < s.spots.length; i++) {
        const dx = s.spots[i].x - cam.x, dz = s.spots[i].z - cam.z, d2 = dx * dx + dz * dz;
        if (d2 < R * R) { for (const m of s.full) m.setMatrixAt(nf, s.mats[i]); nf++; } else s.imp.setMatrixAt(ni++, s.mats[i]);
      }
      for (const m of s.full) { m.count = nf; m.visible = nf > 0; m.instanceMatrix.needsUpdate = true; if (nf) m.computeBoundingSphere(); }
      s.imp.count = ni; s.imp.visible = ni > 0; s.imp.instanceMatrix.needsUpdate = true; if (ni) s.imp.computeBoundingSphere();
    }
  };
  return Promise.all(kinds.map(f => loader.loadAsync(`./assets/trees/${f}.glb`).then(g => [f, g]).catch(() => [f, null]))).then(list => {
    const dummy = new THREE.Object3D();
    for (const [f, gltf] of list) {
      const mine = spots.filter(s => s.f === f); if (!gltf || !mine.length) continue;
      gltf.scene.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(gltf.scene), mh = Math.max(0.01, bb.max.y - bb.min.y), n = mine.length;
      const mats = mine.map((s, i) => { dummy.position.set(s.x, groundY(s.x, s.z) - 0.05, s.z); dummy.rotation.set(0, s.r, 0); const w = s.h * (0.9 + ((i * 37) % 10) / 50); dummy.scale.set(w, s.h, w); dummy.updateMatrix(); return dummy.matrix.clone(); });
      const full = [];
      gltf.scene.traverse(o => {
        if (!o.isMesh) return;
        const m0 = o.material;
        const mat = m0.alphaTest > 0 ? new THREE.MeshLambertMaterial({ map: m0.map, color: m0.color.clone().multiplyScalar(0.78), alphaTest: 0.45, side: THREE.DoubleSide }) : m0.clone();
        if (!(m0.alphaTest > 0)) mat.color.multiplyScalar(0.75);
        const geo = o.geometry.clone().applyMatrix4(o.matrixWorld); geo.translate(0, -bb.min.y, 0); geo.scale(1 / mh, 1 / mh, 1 / mh);
        const im = new THREE.InstancedMesh(geo, mat, n); im.count = 0; im.visible = false; im.castShadow = !(m0.alphaTest > 0) || f === 'shrub_bush' ? true : true; im.receiveShadow = !(m0.alphaTest > 0);
        scene.add(im); full.push(im);
      });
      const Wd = Math.max(Math.abs(bb.min.x), Math.abs(bb.max.x), Math.abs(bb.min.z), Math.abs(bb.max.z)) / mh;
      const tw = 256, th = Math.min(512, Math.max(128, Math.round(tw / (2 * Wd))));
      const rt = new THREE.WebGLRenderTarget(tw, th, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      {
        const sc = new THREE.Scene(), g = new THREE.Group(), root = gltf.scene.clone(true);
        root.traverse(o => { if (o.isMesh) { const m = o.material; o.material = new THREE.MeshBasicMaterial({ map: m.map || null, color: m.color.clone(), alphaTest: m.alphaTest > 0 ? 0.4 : 0, side: THREE.DoubleSide }); } });
        root.position.y = -bb.min.y; g.add(root); g.scale.setScalar(1 / mh); sc.add(g);
        const cam = new THREE.OrthographicCamera(-Wd, Wd, 1, 0, 0.1, 20); cam.position.set(0, 0, 8);
        const pT = renderer.getRenderTarget(), pC = renderer.getClearColor(new THREE.Color()), pA = renderer.getClearAlpha();
        renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, cam);
        renderer.setRenderTarget(pT); renderer.setClearColor(pC, pA);
        root.traverse(o => { if (o.isMesh) o.material.dispose(); });
      }
      const pa = new THREE.PlaneGeometry(2 * Wd, 1); pa.translate(0, 0.5, 0);
      const ig = mergeGeometries([pa, pa.clone().rotateY(Math.PI / 2)], false);
      const nr = ig.attributes.normal; for (let i = 0; i < nr.count; i++) { const v = V3(nr.getX(i) * 0.35, 0.9, nr.getZ(i) * 0.35).normalize(); nr.setXYZ(i, v.x, v.y, v.z); }
      const k = f === 'shrub_bush' ? 0.8 : 0.72;
      const imp = new THREE.InstancedMesh(ig, new THREE.MeshLambertMaterial({ map: rt.texture, alphaTest: 0.35, side: THREE.DoubleSide, color: new THREE.Color(k, k, k) }), n);
      imp.count = 0; imp.castShadow = false; imp.receiveShadow = false; imp.userData.dispose = () => rt.dispose();
      scene.add(imp);
      sets.push({ spots: mine, mats, full, imp });
    }
    last.set(1e9, 0, 0);
  });
}
