// set-m06m07.js — 第二幕 m06「墙里的声音」/ m07「RUN」：拜尔斯家（灯墙版）
//
//   在 act1-set.js 的 buildByers 上加东西（不改它）：
//   · 室内壳换成 assets/act2/m06/byers_m06.glb（tools/blender/m06m07_byers.py：北墙书架 / 风景画搬走、北墙墙纸切网格、
//     西墙角的旧插座 + 扯开的墙纸、侧门门扇 back_leaf、东立面 + 侧廊 + 外露烟囱）
//   · 灯墙：北墙三行手写字母纸（A–H / I–Q / R–Z），每个字母上方一颗 C9 彩灯；客厅四周 + 天花两道垂线 + 厨房东墙也挂满灯
//     灯泡 / 墙上的光晕是 InstancedMesh（不进烘焙，一颗颗单独亮灭）；整屋彩灯的反弹光是第二张烘焙光照贴图（xmas），
//     运行时和主光照贴图按权重相加（hookBake 给烘焙材质打补丁）
//   · 墙纸鼓起 / 波纹 / 墙后的黑斑：顶点 + 片元着色器（烘焙墙面、字母纸、灯线、灯泡共用同一个位移函数）
//   · 客厅吸顶灯（“大灯”）、窗边侧桌、录音机（Poly Haven cassette_player）、纸盒、堵侧门的半把椅子、杯子、
//     侧门门廊灯、雨、乔伊斯的车、街对面志愿者的车
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import { buildByers } from './act1-set.js';
import { roundedBox } from './prologue-set.js';
import { addProp, resolveProps } from './props.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
let seed = 70611;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- 灯墙布局（北墙内面 z = 0，客厅 x ∈ [0, 5.14]）
export const ROWS = [{ y: 2.03, s: 'ABCDEFGH', x0: 0.82 }, { y: 1.64, s: 'IJKLMNOPQ', x0: 0.57 }, { y: 1.25, s: 'RSTUVWXYZ', x0: 0.57 }];
export const DX = 0.5;
export const SLOT = {};
ROWS.forEach((r, ri) => [...r.s].forEach((ch, i) => { SLOT[ch] = { x: r.x0 + i * DX + (((i * 7 + ri * 3) % 5) - 2) * 0.012, y: r.y + (((i * 5 + ri) % 3) - 1) * 0.012, row: ri, col: i }; }));
const PALETTE = [0xff2a14, 0x1fd23a, 0x2a5aff, 0xffb414, 0xff6414, 0xd830c8];
// 威尔回答时最先闪的那颗：最靠近麦克站的位置（西端，R 上面）
export const HOT = { x: 0.62, y: 1.3, z: 0.0 };

// 墙面位移（墙纸鼓起 / 波纹）—— JS 和 GLSL 两份，要一致
export function wallDisp(S, x, y, z = 0) {
  if (z > 0.13 || x < -0.02 || x > 5.16 || y < 0.98) return 0;
  const U = S.wallU; let d = 0;
  const b = U.uBulge.value; if (b.w) { const dx = x - b.x, dy = y - b.y; d += b.w * Math.exp(-(dx * dx + dy * dy) / (b.z * b.z)); }
  const r = U.uRipple.value; if (r.w) { const dx = (x - r.x) / r.z, dy = (y - r.y) / 0.42; d += r.w * Math.exp(-dx * dx - dy * dy) * Math.cos(dx * 2.2); }
  return d * smooth(1.0, 1.2, y) * (1 - smooth(2.26, 2.43, y)) * smooth(0.0, 0.22, x) * (1 - smooth(4.92, 5.12, x));
}
const DISP_GLSL = `
uniform vec4 uBulge; uniform vec4 uRipple; uniform vec4 uBlot;
float m06disp(vec3 p) {
  if (p.z > 0.13 || p.x < -0.02 || p.x > 5.16 || p.y < 0.98) return 0.0;
  float d = 0.0;
  if (uBulge.w != 0.0) { vec2 q = p.xy - uBulge.xy; d += uBulge.w * exp(-dot(q, q) / (uBulge.z * uBulge.z)); }
  if (uRipple.w != 0.0) { float dx = (p.x - uRipple.x) / uRipple.z, dy = (p.y - uRipple.y) / 0.42; d += uRipple.w * exp(-dx * dx - dy * dy) * cos(dx * 2.2); }
  return d * smoothstep(1.0, 1.2, p.y) * (1.0 - smoothstep(2.26, 2.43, p.y)) * smoothstep(0.0, 0.22, p.x) * (1.0 - smoothstep(4.92, 5.12, p.x));
}
`;
const PROJ_GLSL = `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
vec4 m6w = modelMatrix * mvPosition;
float m6d = m06disp(m6w.xyz);
m6w.z += m6d;
vM6W = m6w.xyz;
vM6S = 1.0 - clamp((m06disp(m6w.xyz + vec3(0.0, 0.03, -m6d)) - m6d) / 0.03 * 3.6 + abs(m06disp(m6w.xyz + vec3(0.03, 0.0, -m6d)) - m6d) / 0.03 * 1.4, -0.45, 0.65);
mvPosition = viewMatrix * m6w;
gl_Position = projectionMatrix * mvPosition;
`;
// 给一个材质装上墙面位移（顶点）+ 鼓包明暗 / 墙后的黑斑（片元）
export function wallFx(S, m, key, { blot = false, shade = true } = {}) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, S.wallU);
    sh.vertexShader = DISP_GLSL + 'varying vec3 vM6W; varying float vM6S;\n' + sh.vertexShader.replace('#include <project_vertex>', PROJ_GLSL);
    sh.fragmentShader = 'uniform vec4 uBlot; varying vec3 vM6W; varying float vM6S;\n' + sh.fragmentShader.replace('#include <dithering_fragment>',
      (shade ? 'gl_FragColor.rgb *= vM6S;\n' : '') + (blot ? 'if (uBlot.w > 0.0) { vec2 bq = (vM6W.xy - uBlot.xy) / uBlot.z; float bk = exp(-dot(bq, bq) * 1.6) * (0.85 + 0.15 * sin(vM6W.x * 23.0 + vM6W.y * 17.0)); gl_FragColor.rgb *= 1.0 - uBlot.w * clamp(bk, 0.0, 1.0); }\n' : '') + '#include <dithering_fragment>');
  };
  const k0 = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
  m.customProgramCacheKey = () => k0() + '|m6' + key;
  m.needsUpdate = true;
  return m;
}

// ---------------------------------------------------------------- 贴图
function letterAtlas() {
  // 26 张手写字母纸：米白打印纸、黑色家用漆刷出来的大写字母（笔画边缘有干刷的毛边）、两条透明胶
  const C = 128 * 8, c = document.createElement('canvas'); c.width = C; c.height = C * 4 / 8 * 1.0;
  c.height = 512 + 128;   // 8 × 5 格（每格 128 × 128）
  const g = c.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const ch = String.fromCharCode(65 + i), cx = (i % 8) * 128, cy = Math.floor(i / 8) * 128;
    g.save(); g.translate(cx, cy);
    const pg = g.createLinearGradient(0, 0, 128, 128); pg.addColorStop(0, '#ece5d2'); pg.addColorStop(1, '#d9d0b8');
    g.fillStyle = pg; g.fillRect(2, 2, 124, 124);
    for (let k = 0; k < 220; k++) { g.fillStyle = `rgba(120,100,70,${0.03 + rnd() * 0.05})`; g.fillRect(2 + rnd() * 122, 2 + rnd() * 122, 1 + rnd() * 2, 1); }
    // 漆字：粗笔画、略歪
    g.translate(64, 70); g.rotate((rnd() - 0.5) * 0.12);
    g.font = `900 ${92 + Math.floor(rnd() * 10)}px "Arial Black", Impact, "Microsoft YaHei", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#0d0b09'; g.fillText(ch, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(0,0,0,${0.25 + rnd() * 0.5})`; g.fillRect(-50 + rnd() * 100, -50 + rnd() * 100, 2 + rnd() * 10, 1); }
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(13,11,9,0.85)';
    for (let k = 0; k < 4; k++) { g.beginPath(); g.arc((rnd() - 0.5) * 70, 30 + rnd() * 16, 1.5 + rnd() * 2.5, 0, TAU); g.fill(); }  // 滴下的漆点
    g.restore();
    // 透明胶（上沿两条）
    g.fillStyle = 'rgba(255,250,225,0.35)'; g.fillRect(cx + 10, cy + 2, 26, 12); g.fillRect(cx + 92, cy + 2, 26, 12);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function haloTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.14)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------- 车（Tripo 真实模型；加载失败退回程序化）
const CAR_GLB = {};
await Promise.all([['sedan', 'sedan-1983_30k'], ['wagon', 'wagon-1983_30k'], ['pinto', 'pinto-1983_30k']].map(([k, f]) =>
  new GLTFLoader().loadAsync(`./assets/models/vehicles/${f}.glb`).then(g => { CAR_GLB[k] = g.scene; }).catch(e => console.warn('car glb failed', f, e))));
const CAR_GLB_LEN = { sedan: 4.9, wagon: 5.0, pinto: 4.2 };
const CAR_GLB_FRONTX = { sedan: true, wagon: false, pinto: true };
function makeCarGlb(color, o) {
  const kind = o.wagon ? 'wagon' : (o.pinto ? 'pinto' : 'sedan');
  const src = CAR_GLB[kind];
  if (!src) return null;
  const g = new THREE.Group();
  const obj = src.clone(true);
  const L = o.len || CAR_GLB_LEN[kind];
  const s = L / 0.98;
  obj.scale.setScalar(s);
  obj.rotation.y = CAR_GLB_FRONTX[kind] ? -Math.PI / 2 : 0;   // nose -> +Z like the procedural car
  const tint = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45);
  obj.traverse(m => {
    if (!m.isMesh) return;
    m.castShadow = true; m.receiveShadow = true;
    if (m.material) m.material = Array.isArray(m.material) ? m.material.map(x => { const c = x.clone(); c.color.multiply(tint); return c; })
      : (() => { const c = m.material.clone(); c.color.multiply(tint); return c; })();
  });
  g.add(obj);
  const bb = new THREE.Box3().setFromObject(obj);
  const W = bb.max.x - bb.min.x, H = bb.max.y;
  const head = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff0c8, emissiveIntensity: 0 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1a08, emissiveIntensity: 0 });
  for (const sx of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), head); h.position.set(sx * W * 0.34, H * 0.42, L / 2 + 0.01); g.add(h);
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.12), tail); t.position.set(sx * W * 0.34, H * 0.45, -L / 2 - 0.01); t.rotation.y = Math.PI; g.add(t);
  }
  g.userData = { head, tail, dyn: true };
  return g;
}
export function makeCar(color = 0x6a5a3a, o = {}) {
  const glb = makeCarGlb(color, o);
  if (glb) return glb;
  return makeCarProc(color, o);
}
function makeCarProc(color = 0x6a5a3a, o = {}) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.6 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xb8b8b0, roughness: 0.2, metalness: 1 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0c1014, roughness: 0.08, metalness: 0.4 });
  const L = o.len || 4.1, W = 1.68;
  const body = new THREE.Mesh(roundedBox(W, 0.62, L, 0.08), paint); body.position.y = 0.58; g.add(body);
  const cab = new THREE.Mesh(roundedBox(W - 0.14, 0.5, L * (o.wagon ? 0.62 : 0.5), 0.1), paint); cab.position.set(0, 1.12, o.wagon ? -0.25 : -0.15); g.add(cab);
  const gl = new THREE.Mesh(roundedBox(W - 0.1, 0.4, L * (o.wagon ? 0.6 : 0.48), 0.06), glass); gl.position.copy(cab.position).add(V3(0, 0.02, 0)); gl.scale.set(1.002, 1, 0.98); g.add(gl);
  for (const z of [-1, 1]) { const b = new THREE.Mesh(roundedBox(W + 0.04, 0.12, 0.12, 0.04), chrome); b.position.set(0, 0.36, z * (L / 2 + 0.02)); g.add(b); }
  const wg = new THREE.CylinderGeometry(0.31, 0.31, 0.2, 18); wg.rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = new THREE.Mesh(wg, dark); w.position.set(sx * (W / 2 - 0.08), 0.31, sz * (L / 2 - 0.72)); g.add(w); }
  const head = new THREE.MeshStandardMaterial({ color: 0x222, emissive: 0xfff0c8, emissiveIntensity: 0 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x300, emissive: 0xff1a08, emissiveIntensity: 0 });
  for (const sx of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), head); h.position.set(sx * 0.6, 0.62, L / 2 + 0.005); g.add(h);
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.12), tail); t.position.set(sx * 0.6, 0.66, -L / 2 - 0.005); t.rotation.y = Math.PI; g.add(t);
  }
  g.userData = { head, tail, dyn: true };
  g.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return g;
}

// =====================================================================
//  拜尔斯家（灯墙版）
// =====================================================================
export function buildByersM06(renderer, opt = {}) {
  const S = buildByers(renderer);
  const scene = S.scene;
  seed = 70611;
  S.wallU = { uBulge: { value: new THREE.Vector4(2.1, 1.5, 0.45, 0) }, uRipple: { value: new THREE.Vector4(0, 1.7, 0.34, 0) }, uBlot: { value: new THREE.Vector4(2.3, 1.6, 0.35, 0) } };
  S.lm = { main: { value: 1 }, xmas: { value: 0 }, tex2: { value: null }, K2: 1 };
  S.lightZone = 'lit';
  S.zoneOf = () => S.lightZone;
  for (const f of S.fixtures) f.zone = f.zone || 'lit';
  // ---- 碰撞：书架搬走；东墙留出侧门（z ∈ [3.55, 4.4]）
  const drop = b => { const i = S.solids.findIndex(s => s.every((v, k) => Math.abs(v - b[k]) < 1e-6)); if (i >= 0) S.solids.splice(i, 1); else console.warn('m06 solid not found', b); };
  drop([0.1, 0, 1.14, 0.35]); drop([3.76, 0, 5.0, 0.35]); drop([9.0, -0.2, 9.2, 6.2]);
  S.solids.push([9.0, -0.2, 9.2, 3.55], [9.0, 4.4, 9.2, 6.2],
    [9.2, 4.85, 9.72, 5.85],                                                        // 外露的砖烟囱
    [11.31, 2.3, 11.45, 3.12], [11.31, 3.9, 11.45, 4.73], [9.2, 2.3, 11.45, 2.44],   // 侧廊栏杆 / 廊柱
    [10.66, 2.52, 11.14, 3.0], [9.38, 2.43, 9.84, 2.77]);                           // 侧廊上的椅子、木箱
  S.bakeRegion = { ...S.bakeRegion, x1: 9.15 };
  S.bounds = [-6, -3, 18, 26];
  // ---- 室内壳：换成 m06 版
  const backPivot = new THREE.Group(); backPivot.position.set(9.09, 0, 4.4); backPivot.userData.dyn = true; scene.add(backPivot);
  S.backDoor = backPivot;
  const baseReady = S.propsReady;
  const shellReady = baseReady.then(() => new GLTFLoader().loadAsync('./assets/act2/m06/byers_m06.glb')).then(g => {
    if (S.shell) { scene.remove(S.shell); S.shell.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    const root = g.scene; root.name = 'byers-m06';
    const leaf = root.getObjectByName('back_leaf');
    if (leaf) { leaf.parent.remove(leaf); leaf.position.set(0, 0, 0); leaf.rotation.set(0, 0, 0); backPivot.add(leaf); }
    root.traverse(m => {
      if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      for (const mt of Array.isArray(m.material) ? m.material : [m.material]) {
        for (const k of ['map', 'normalMap', 'roughnessMap']) if (mt[k]) mt[k].anisotropy = 8;
        mt.envMapIntensity = /glass|alu|chrome|brass|steel|slat/.test(mt.name) ? 1.0 : 0.45;
        if (/sheer|curtain|slat/.test(mt.name)) m.castShadow = false;
        if (/iglass/.test(mt.name)) { mt.transparent = true; mt.opacity = 0.12; mt.depthWrite = false; mt.roughness = 0.05; mt.envMapIntensity = 1.2; m.castShadow = false; m.renderOrder = 2; }
        if (/sheer/.test(mt.name)) { mt.transparent = true; mt.opacity = 0.82; mt.side = THREE.DoubleSide; mt.depthWrite = false; m.renderOrder = 1; }
        if (/wallpaper/.test(mt.name)) S.wallpaperMat = mt;
      }
    });
    if (leaf) leaf.traverse(m => { if (m.isMesh) m.castShadow = true; });
    scene.add(root); S.shell = root;
  }).catch(e => { console.warn('byers_m06.glb failed', e && e.message); });

  // ---- 客厅吸顶灯（“大灯”）：乳白玻璃半球 + 铜圈
  {
    const P = V3(2.55, 2.45, 3.05);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 8, 32), new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.3, metalness: 0.9 }));
    rim.rotation.x = Math.PI / 2; rim.position.copy(P).add(V3(0, -0.075, 0)); scene.add(rim);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.02, 32), new THREE.MeshStandardMaterial({ color: 0xd8d0bc, roughness: 0.6 })); base.position.copy(P).add(V3(0, -0.01, 0)); scene.add(base);
    const lensM = new THREE.MeshStandardMaterial({ color: 0xf0e8d8, emissive: 0xffe6c0, emissiveIntensity: 3, roughness: 0.4 });
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.17, 28, 12, 0, TAU, Math.PI / 2, Math.PI / 2), lensM); lens.scale.y = 0.45; lens.position.copy(P).add(V3(0, -0.02, 0));
    lens.userData.dyn = true; scene.add(lens);
    S.dome = { pos: V3(P.x, P.y - 0.2, P.z), color: 0xffe2b8, I: 2.4, power: 1, lens, lensE: 3.2, r: 0.12, zone: 'lit', spotUp: 0.05, angle: 1.35 };
    S.fixtures.push(S.dome);
  }
  // ---- 窗边侧桌（西北角）、录音机、杯子
  addProp(S, 'side_table_01', { x: 0.36, z: 0.74, ry: 0.15, fit: { h: 0.55 } });
  S.tableTop = V3(0.36, 0.555, 0.74);
  addProp(S, 'cassette_player', { x: 0.42, z: 1.12, y: 0.0, ry: 0.4, fit: { w: 0.24 }, solid: false, dyn: true, name: 'recorder' });
  const cup = new THREE.Group(); cup.userData.dyn = true;
  {
    const cm = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.3 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.095, 18, 1, true), cm); body.position.y = 0.0475; cup.add(body);
    const bot = new THREE.Mesh(new THREE.CircleGeometry(0.036, 18), cm); bot.rotation.x = -Math.PI / 2; bot.position.y = 0.003; cup.add(bot);
    const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.039, 18), new THREE.MeshStandardMaterial({ color: 0x1a0e06, roughness: 0.15 })); coffee.rotation.x = -Math.PI / 2; coffee.position.y = 0.075; cup.add(coffee); cup.userData.coffee = coffee;
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 6, 12, Math.PI), cm); h.rotation.z = -Math.PI / 2; h.position.set(0.045, 0.05, 0); cup.add(h);
    cup.traverse(m => { if (m.isMesh) m.castShadow = true; });
  }
  scene.add(cup); S.cup = cup; S.cupHome = { x: 0.24, z: 0.62 };
  // ---- 纸盒（乔伊斯抱进来的）：两个叠着，上面那只露出一团绕好的彩灯线
  const boxes = new THREE.Group(); boxes.userData.dyn = true; scene.add(boxes); S.boxes = boxes;
  addProp(S, 'cardboard_box_01', { x: 0, z: 0, y: 0, fit: { w: 0.44 }, solid: false, dyn: true, parent: boxes, name: 'boxA' });
  addProp(S, 'cardboard_box_01', { x: 0.02, z: 0.01, y: 0.27, ry: 0.25, fit: { w: 0.38 }, solid: false, dyn: true, parent: boxes, name: 'boxB' });
  // ---- 堵着侧门的半把椅子（厨房，涂漆木椅：一条后腿断了，用胶带缠着）
  addProp(S, 'painted_wooden_chair_01', { x: 8.55, z: 3.98, ry: -2.2, fit: { h: 0.92 }, solid: false, dyn: true, name: 'sideChair' });
  // ---- 侧门门廊灯（东立面，门南侧）
  {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshStandardMaterial({ color: 0x222, emissive: 0xffc27a, emissiveIntensity: 6 }));
    bulb.position.set(9.34, 2.12, 4.62); bulb.userData.dyn = true; scene.add(bulb);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.08, 14), new THREE.MeshStandardMaterial({ color: 0x5a4422, roughness: 0.35, metalness: 0.8 })); cap.position.set(9.34, 2.2, 4.62); scene.add(cap);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.03), cap.material); arm.position.set(9.27, 2.24, 4.62); scene.add(arm);
    S.sidePorchLight = { pos: V3(9.36, 2.1, 4.6), color: 0xffc27a, I: 3.4, lens: null, r: 0.06, bulb, dir: V3(1.3, -1.35, -1.0), angle: 1.15, penumbra: 0.8, spotUp: 0.02 };
    S.outdoorFix.push(S.sidePorchLight);
  }
  // ---- 东边的院子（侧廊外）+ 乔伊斯的车；街对面志愿者的车
  {
    const yardM = scene.children.find(o => o.isMesh && o.geometry && o.geometry.parameters && o.geometry.parameters.width === 40);
    const gm = yardM ? yardM.material : new THREE.MeshStandardMaterial({ color: 0x2a2a22, roughness: 0.95 });
    const g2 = new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), gm); g2.position.set(16.3, -0.021, -1.5); g2.receiveShadow = true; scene.add(g2);
    const g3 = new THREE.Mesh(new THREE.PlaneGeometry(10, 7).rotateX(-Math.PI / 2), gm); g3.position.set(4.2, -0.022, -3.5); g3.receiveShadow = true; scene.add(g3);
    const drive = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 0.95 })); drive.position.set(13.6, -0.012, 4); drive.receiveShadow = true; scene.add(drive);
    const car = makeCar(0x5c4a30); car.position.set(13.6, 0, 2.2); car.rotation.y = Math.PI; scene.add(car); S.joyceCar = car;
    S.solids.push([12.7, 0.1, 14.5, 4.3]);
    const vcar = makeCar(0x40464e, { wagon: true, len: 4.8 }); vcar.position.set(8.5, 0, 18.5); vcar.rotation.y = -Math.PI / 2; scene.add(vcar); S.volCar = vcar;
    // 街对面的路灯（暗黄）
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 5.2, 8), new THREE.MeshStandardMaterial({ color: 0x2a2a28, roughness: 0.7 })); pole.position.set(3.5, 2.6, 25.5); scene.add(pole);
    const sl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshStandardMaterial({ color: 0x222, emissive: 0xffc070, emissiveIntensity: 5 })); sl.position.set(3.5, 5.1, 25.2); sl.userData.dyn = true; scene.add(sl);
    S.outdoorFix.push({ pos: V3(3.5, 5.0, 25.0), color: 0xffb860, I: 9, r: 0.1 });
    // 志愿者手里的提灯
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshStandardMaterial({ color: 0x111, emissive: 0xffd8a0, emissiveIntensity: 14 }));
    lantern.position.set(5.5, 0.9, 17.6); lantern.userData.dyn = true; scene.add(lantern); S.lantern = lantern;
    // 提灯的光晕（夜里远处只看得清一团光）
    const lg = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: 0xffc890, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
    lg.scale.set(0.9, 0.9, 1); lantern.add(lg);
  }
  // ---- 雨（户外：避开房子和两处门廊顶）
  {
    const N = 2600, pos = new Float32Array(N * 2 * 3), ph = new Float32Array(N * 2);
    const inside = (x, z) => (x > -3.3 && x < 9.3 && z > -0.3 && z < 6.3) || (x > 0.7 && x < 8.4 && z > 6.1 && z < 8.8) || (x > 9.1 && x < 11.7 && z > 2.1 && z < 4.95);
    let n = 0;
    while (n < N) {
      const x = -6 + rnd() * 26, z = -4 + rnd() * 26; if (inside(x, z)) continue;
      const p = rnd();
      pos.set([x, 0, z, x + 0.01, -0.22, z + 0.004], n * 6); ph[n * 2] = p; ph[n * 2 + 1] = p; n++;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uA: { value: 0.32 } },
      vertexShader: 'attribute float ph; uniform float uT; varying float vA; void main(){ vec3 p = position; float y = mod(ph * 6.0 - uT * 7.5, 6.0); p.y += y; vA = smoothstep(0.0, 0.4, y) * (1.0 - smoothstep(4.5, 6.0, y)); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'uniform float uA; varying float vA; void main(){ gl_FragColor = vec4(0.62, 0.68, 0.74, uA * vA); }' });
    const rain = new THREE.LineSegments(g, m); rain.frustumCulled = false; rain.userData.dyn = true; scene.add(rain); S.rain = rain;
  }

  // =====================================================================  灯墙
  const X = S.xmas = { bulbs: [], level: null, col: [], wire: null };
  const addBulb = (p, col, o = {}) => { X.bulbs.push({ p, col, dir: o.dir || V3(0, -1, 0), wallN: o.wallN || null, letter: o.letter || null, clip: o.clip || null, strand: o.strand || 'decor' }); return X.bulbs.length - 1; };
  const wires = [];
  // 1. 字母：每个字母上方一颗灯（灯线在三行之间来回绕）
  const sheets = {};
  const atlas = letterAtlas();
  const paperM = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.92, side: THREE.DoubleSide });
  wallFx(S, paperM, 'paper');
  S.paperM = paperM;
  let pi = 0;
  const rowPts = [];
  for (const [ri, r] of ROWS.entries()) {
    const pts = [];
    for (const ch of r.s) {
      const s = SLOT[ch], i = ch.charCodeAt(0) - 65;
      const gg = new THREE.PlaneGeometry(0.29, 0.27, 4, 4);
      const u0 = (i % 8) / 8, v0 = 1 - (Math.floor(i / 8) + 1) / 5, uv = gg.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) / 8, v0 + uv.getY(k) / 5);
      const sh = new THREE.Mesh(gg, paperM); sh.position.set(s.x, s.y, 0.006 + (i % 3) * 0.0015); sh.rotation.z = ((i * 37) % 11 - 5) * 0.006;
      sh.userData.dyn = true; sh.castShadow = false; sh.receiveShadow = true; sh.name = 'letter:' + ch;
      scene.add(sh); sheets[ch] = sh; sh.userData.home = { x: sh.position.x, y: sh.position.y, z: sh.position.z, rz: sh.rotation.z };
      const clip = V3(s.x + (rnd() - 0.5) * 0.04, s.y + 0.235, 0.012);
      const col = PALETTE[(pi++ * 5 + ri) % PALETTE.length];
      addBulb(V3(clip.x + 0.004, clip.y - 0.055, 0.04), col, { letter: ch, clip, wallN: V3(0, 0, 1), strand: 'wall', dir: V3(0, -0.85, 0.5).normalize() });
      pts.push(clip);
    }
    rowPts.push(pts);
  }
  S.letters = sheets;
  // 灯线：每行左→右（或右→左）一条垂弧，行与行在端头往下绕，最后从 R 下面垂到西墙角的插座
  {
    const seq = [];
    rowPts.forEach((pts, ri) => { const p = ri % 2 ? pts.slice().reverse() : pts; seq.push(...p); });
    const pl = [];
    for (let i = 0; i < seq.length - 1; i++) {
      const a = seq[i], b = seq[i + 1], n = 6, sag = Math.min(0.09, a.distanceTo(b) * 0.12);
      for (let k = 0; k < n; k++) { const t = k / n; pl.push(V3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * sag, 0.014 + Math.sin(t * Math.PI) * 0.01)); }
    }
    const last = seq[seq.length - 1];
    pl.push(last.clone(), V3(last.x - 0.18, last.y - 0.3, 0.02), V3(0.12, 0.7, 0.03), V3(0.03, 0.36, 0.06), V3(0.012, 0.32, 0.55));
    wires.push(pl);
  }
  // 2. 装饰：客厅西墙 / 南墙 / 分隔墙顶角、两道天花垂线、隔墙开口上沿、厨房东墙（侧门上方）
  const strand = (pts, n, o = {}) => {
    // pts：折线（钉子点）；n：灯数；每段垂弧
    const segs = [], L = [];
    for (let i = 0; i < pts.length - 1; i++) { segs.push([pts[i], pts[i + 1]]); L.push(pts[i].distanceTo(pts[i + 1])); }
    const tot = L.reduce((a, b) => a + b, 0), path = [];
    const at = s => { let i = 0; while (i < L.length - 1 && s > L[i]) { s -= L[i]; i++; } const [a, b] = segs[i], t = Math.min(1, s / L[i]); const p = a.clone().lerp(b, t); p.y -= Math.sin(t * Math.PI) * (o.sag ?? 0.06) * Math.min(1, L[i] / 0.8); return p; };
    for (let k = 0; k <= 80; k++) path.push(at(tot * k / 80));
    wires.push(path);
    for (let k = 0; k < n; k++) {
      const p = at(tot * (k + 0.5) / n); const col = PALETTE[(pi++ * 7) % PALETTE.length];
      addBulb(p.clone().add(o.off || V3(0, -0.045, 0)), col, { dir: o.dir || V3(0, -1, 0), wallN: o.wallN || null, strand: o.name || 'decor' });
    }
  };
  const H = 2.45, cy = 2.37;
  strand([V3(0.02, cy, 0.1), V3(0.02, cy, 2.0), V3(0.02, cy, 4.2), V3(0.02, cy, 5.9)], 22, { wallN: V3(1, 0, 0), dir: V3(0.4, -1, 0).normalize(), off: V3(0.035, -0.045, 0), name: 'west' });
  strand([V3(0.1, cy, 5.98), V3(2.0, cy, 5.98), V3(3.9, cy, 5.98), V3(5.1, cy, 5.98)], 18, { wallN: V3(0, 0, -1), dir: V3(0, -1, -0.4).normalize(), off: V3(0, -0.045, -0.035), name: 'south' });
  strand([V3(5.13, 2.06, 1.2), V3(5.13, 2.0, 2.4), V3(5.13, 2.0, 3.6), V3(5.13, 2.06, 4.7)], 12, { sag: 0.12, name: 'arch' });
  strand([V3(0.15, H - 0.02, 0.15), V3(1.4, H - 0.02, 1.6), V3(2.55, H - 0.06, 3.0), V3(3.8, H - 0.02, 4.4), V3(5.0, H - 0.02, 5.85)], 22, { sag: 0.28, name: 'ceilA' });
  strand([V3(5.0, H - 0.02, 0.15), V3(3.8, H - 0.02, 1.6), V3(2.55, H - 0.06, 3.0), V3(1.4, H - 0.02, 4.4), V3(0.15, H - 0.02, 5.85)], 22, { sag: 0.28, name: 'ceilB' });
  strand([V3(8.98, cy, 0.9), V3(8.98, cy, 2.4), V3(8.98, 2.25, 3.5), V3(8.98, 2.25, 4.45), V3(8.98, cy, 4.7)], 14, { wallN: V3(-1, 0, 0), dir: V3(-0.4, -1, 0).normalize(), off: V3(-0.035, -0.045, 0), name: 'kitchen' });
  strand([V3(5.4, cy, 0.38), V3(6.5, 2.3, 0.38), V3(7.6, 2.3, 0.38), V3(8.05, cy, 0.38)], 10, { name: 'cabinets' });
  // 灯线网格（细管，深绿，一起画）
  {
    const wm = new THREE.MeshStandardMaterial({ color: 0x14301c, roughness: 0.55 });
    wallFx(S, wm, 'wire', { shade: false });
    const gs = wires.map(pl => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pl), pl.length * 2, 0.0035, 4, false));
    const wmesh = new THREE.Mesh(mergeGeometries(gs), wm); wmesh.userData.dyn = true; wmesh.castShadow = false; scene.add(wmesh); X.wire = wmesh;
  }
  // 灯泡 / 灯座 / 墙上的光晕（InstancedMesh：不进烘焙，逐颗改颜色）
  {
    const N = X.bulbs.length;
    const prof = []; for (let i = 0; i <= 10; i++) { const t = i / 10, a = t * Math.PI; prof.push(new THREE.Vector2(Math.max(0.0005, Math.sin(a) * (0.013 + 0.005 * t)) * (t > 0.85 ? 0.6 : 1), -0.05 * t)); }
    const bg = new THREE.LatheGeometry(prof, 10);
    const sg = new THREE.CylinderGeometry(0.008, 0.009, 0.022, 8).translate(0, 0.011, 0);
    const bm = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const smat = new THREE.MeshStandardMaterial({ color: 0x173a20, roughness: 0.5 });
    wallFx(S, bm, 'bulb', { shade: false }); wallFx(S, smat, 'sock', { shade: false });
    const bulbs = new THREE.InstancedMesh(bg, bm, N), socks = new THREE.InstancedMesh(sg, smat, N);
    const hm = new THREE.MeshBasicMaterial({ map: haloTex(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    wallFx(S, hm, 'halo', { shade: false });
    const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), hm, N);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V3(0, 1, 0), one = V3(1, 1, 1);
    X.col = []; X.level = new Float32Array(N); X.target = new Float32Array(N); X.flick = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const b = X.bulbs[i];
      q.setFromUnitVectors(V3(0, -1, 0), b.dir);
      m4.compose(b.p, q, one); bulbs.setMatrixAt(i, m4);
      socks.setMatrixAt(i, m4);
      if (b.wallN) {
        const n = b.wallN, hp = b.p.clone().addScaledVector(n, -b.p.clone().sub(b.p).dot(n));
        // 光晕贴在墙面上（离墙 6 mm），比灯泡低一点（灯泡朝下照）
        const wallP = b.p.clone(); if (Math.abs(n.z) > 0.5) wallP.z = n.z > 0 ? 0.007 : 5.993; else wallP.x = n.x > 0 ? 0.007 : 8.993;
        wallP.y -= 0.05;
        q.setFromUnitVectors(V3(0, 0, 1), n); const sz = b.strand === 'wall' ? 0.62 : 0.5;
        m4.compose(wallP, q, V3(sz, sz * 1.15, 1)); halos.setMatrixAt(i, m4);
      } else { m4.compose(b.p, q, V3(0.001, 0.001, 1)); halos.setMatrixAt(i, m4); }
      X.col.push(new THREE.Color(b.col));
      bulbs.setColorAt(i, new THREE.Color(0, 0, 0)); halos.setColorAt(i, new THREE.Color(0, 0, 0));
      X.flick[i] = rnd() * 10;
    }
    for (const im of [bulbs, socks, halos]) { im.userData.dyn = true; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; scene.add(im); }
    halos.renderOrder = 3;
    X.bulbMesh = bulbs; X.haloMesh = halos; X.sockMesh = socks;
    X.letterBulb = {}; X.bulbs.forEach((b, i) => { if (b.letter) X.letterBulb[b.letter] = i; });
    // 松脱的一颗（m06 里要扣回金属环）：Q 上面那颗挂在线上
    X.loose = X.letterBulb.Q;
  }
  // 彩灯给角色的实时光（暗场时进灯池；烘焙不用）
  X.fix = [
    { pos: V3(HOT.x, HOT.y + 0.1, 0.25), color: 0xff7040, I: 1e-4, power: 1, zone: 'dark', r: 0.05, spotUp: 0.02, angle: 1.3, dir: V3(0.4, -1.2, 1.8), keyGain: 1 },
    { pos: V3(2.6, 1.9, 0.35), color: 0xffb070, I: 1e-4, power: 1, zone: 'dark', r: 0.05, angle: 1.3, dir: V3(0, -1.0, 2.0) },
    { pos: V3(0.3, 2.2, 3.0), color: 0xc07090, I: 1e-4, power: 1, zone: 'dark', r: 0.05 },
    { pos: V3(2.6, 2.2, 3.0), color: 0x90a060, I: 1e-4, power: 1, zone: 'dark', r: 0.05 },
    { pos: V3(4.6, 2.2, 1.0), color: 0x6080ff, I: 1e-4, power: 1, zone: 'dark', r: 0.05 },
    { pos: V3(8.6, 2.1, 4.0), color: 0xff8050, I: 1e-4, power: 1, zone: 'dark', r: 0.05 },
  ];
  S.fixtures.push(...X.fix);
  // 每帧：灯泡亮度 → 颜色（关着时也看得见玻璃本色）、墙上光晕
  const _c = new THREE.Color();
  X.apply = () => {
    const N = X.bulbs.length;
    for (let i = 0; i < N; i++) {
      const k = X.level[i], col = X.col[i];
      _c.copy(col).multiplyScalar(0.07 + k * 5.5); _c.r += 0.02; _c.g += 0.02; _c.b += 0.02;
      if (X.white && X.white[i]) _c.lerp(new THREE.Color(9, 8.5, 7.5), X.white[i]);
      X.bulbMesh.setColorAt(i, _c);
      _c.copy(col).multiplyScalar(k * (X.bulbs[i].strand === 'wall' ? 0.55 : 0.35));
      if (X.white && X.white[i]) _c.lerp(new THREE.Color(1.6, 1.5, 1.4), X.white[i]);
      X.haloMesh.setColorAt(i, _c);
    }
    X.bulbMesh.instanceColor.needsUpdate = true; X.haloMesh.instanceColor.needsUpdate = true;
  };
  X.white = new Float32Array(X.bulbs.length);
  X.setAll = (k) => { X.level.fill(k); X.target.fill(k); };
  X.apply();
  // 烘焙用的灯表：主光（灯具）/ 彩灯（每颗一个点光）
  S.bakeLights = which => {
    const out = [];
    if (which === 'xmas') {
      for (const b of X.bulbs) out.push({ type: 'point', pos: b.p.toArray().map(v => +v.toFixed(3)), color: new THREE.Color(b.col).toArray().map(v => +v.toFixed(4)), I: b.strand === 'wall' ? 0.09 : 0.07, r: 0.02 });
      return out;
    }
    for (const f of S.fixtures) {
      if (f.zone !== 'lit') continue;
      const col = new THREE.Color(f.color).toArray().map(v => +v.toFixed(4)), I = (f.I || 5) * (f.power ?? 1);
      if (f.lens && f.lens.geometry.parameters && f.lens.geometry.parameters.width) {
        const p = f.lens.getWorldPosition(V3()), pr = f.lens.geometry.parameters;
        out.push({ type: 'area', pos: [p.x, p.y - 0.006, p.z].map(v => +v.toFixed(3)), w: pr.width, h: pr.height, rotY: f.lens.parent ? f.lens.parent.rotation.y : 0, color: col, I });
      } else out.push({ type: 'point', pos: f.pos.toArray().map(v => +v.toFixed(3)), color: col, I, r: f.r || 0.06 });
    }
    return out;
  };
  // 第二张光照贴图（彩灯）
  S.xmasReady = fetch('./assets/act2/m06/xmas/lightmap.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(meta => {
    if (!meta) return null;
    return new Promise(res => new THREE.TextureLoader().load('./assets/act2/m06/xmas/lightmap_0.png?v=' + meta.stamp, t => {
      t.channel = 1; t.flipY = true; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
      S.lm.tex2.value = t; S.lm.meta2 = meta; S.lm.K2 = Math.PI * meta.K; res(meta);
    }, undefined, () => res(null)));
  }).catch(() => null);

  S.propsReady = Promise.all([shellReady, resolveProps(S)]).then(() => {
    S.recorder = S.propNodes.recorder; S.sideChair = S.propNodes.sideChair;
    // 道具的包围盒（烘焙合批之前记下来：镜头按家具高度判断能不能从上面越过）
    S.propBoxes = []; scene.updateMatrixWorld(true);
    scene.traverse(o => { if (o.name && o.name.startsWith('prop:') && !o.userData.dyn && o.parent === scene) S.propBoxes.push(new THREE.Box3().setFromObject(o)); });
    if (S.recorder) S.recorder.traverse(m => { if (m.isMesh) { m.castShadow = true; } });
    // 录音键上的红灯
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1a0a, emissiveIntensity: 0 }));
    if (S.recorder) { const b = new THREE.Box3().setFromObject(S.recorder); S.recBox = b.getSize(V3()); led.userData.dyn = true; scene.add(led); S.recLed = led; }
    return S;
  });
  // 室外判定：侧廊 / 院子是室外
  S.update = (dt, t) => { if (S.rain) S.rain.material.uniforms.uT.value = t; };
  return S;
}

// 烘焙材质补丁：两张光照贴图相加（主光 × uLM1K + 彩灯 × uLM2I），墙纸材质再加上位移 / 黑斑
export function hookBake(L, S) {
  L.propsReady.then(() => {
    const B = L.bake; if (!B) return;
    const orig = B.applyLightmap;
    B.applyLightmap = (tex, meta) => {
      const ok = orig(tex, meta);
      if (!ok) return ok;
      for (const m of B.mats) {
        const prev = m.onBeforeCompile;
        m.onBeforeCompile = (sh, r) => {
          prev(sh, r);
          sh.uniforms.uLM2 = S.lm.tex2; sh.uniforms.uLM2I = S.lm.xmas; sh.uniforms.uLM1K = S.lm.main;
          sh.fragmentShader = 'uniform sampler2D uLM2;\nuniform float uLM2I;\nuniform float uLM1K;\n' + sh.fragmentShader.replace('vec3 lightMapIrradiance = ',
            'vec4 lm2T = texture2D( uLM2, vLightMapUv );\n\t\tvec3 lightMapIrradiance = lm2T.rgb * lm2T.rgb * uLM2I + uLM1K * ');
        };
        m.customProgramCacheKey = () => 'baked2-m06x';
        if (m.emissive && m.emissiveIntensity > 0 && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.01) m.userData.em0 = m.emissiveIntensity;
        if (/wallpaper/.test(m.name)) { wallFx(S, m, 'wp', { blot: true }); S.wallBaked = m; }
      }
      return ok;
    };
  });
}
