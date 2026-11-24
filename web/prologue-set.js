// prologue-set.js — 序章（m00）的场景：霍金斯国家实验室观察层 + 西南围栏 + 公路涵洞。
//
//   试验室（带观察玻璃）→ 控制室（玻璃后面：技师、CRT、开盘录音机、示波器）
//   → 转运走廊（布柜凹位）→ 丁字口：北去反锁的观察房（押送路线）/ 南去洗衣侧廊
//   → 维修门（门内支杆 + 地面停靠槽）→ 室外水泥坡 → 服务车道、探照灯
//   → 西南围栏（下半截脱开的网片）→ 树坡 → 公路涵洞。
//
// 所有贴图都是程序画的（1983 年政府实验室：奶白瓷砖墙、灰绿色油毡地、吸音天花
// 和格栅灯盘、手写标牌），法线也从高度图算出来，没有外部贴图依赖。
// 坐标：米，x 向东，z 向南，y 向上。室内地面 y = 0。
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from './vendor/addons/environments/RoomEnvironment.js';
import { propMaterials, crtMonitor, reelDeck, rackPanel, cable, deskClutter } from './prologue-props.js';
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

const TAU = Math.PI * 2;
const BEVEL = !(typeof location !== 'undefined' && /nobevel/.test(location.search));
const rnd = (() => { let s = 1983; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

// ---------------------------------------------------------------- 室外：湿地面（水洼 + 灯的拉长倒影）
// 共享的“室外灯表”：8 盏（壁灯 / 探照灯 / 雨棚灯 / 车灯），prologue.js 每帧填。雨丝、湿地面、水沟都读它。
//   uWL[i] = (位置, 亮度)  uWC[i] = 颜色  uWD[i] = (朝向, 聚光的 cos 截止；0 = 全向)
export function makeWetLights() {
  return {
    uWL: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uWC: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) },
    uWD: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uWT: { value: 0 },
  };
}
const WET_HEAD = /* glsl */`
varying vec3 vWetP;
uniform vec4 uWL[8]; uniform vec3 uWC[8]; uniform vec4 uWD[8]; uniform float uWT; uniform vec4 uWet; uniform vec2 uWZ;
float wHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(wHash(i), wHash(i + vec2(1., 0.)), f.x), mix(wHash(i + vec2(0., 1.)), wHash(i + vec2(1., 1.)), f.x), f.y); }
float wetPud(vec3 p){
  float amt = uWet.y * mix(1., uWZ.y, smoothstep(uWZ.x, uWZ.x + 2.5, p.z));
  if (amt <= 0.) return 0.;
  vec2 q = p.xz * uWet.z;
  float n = wNoise(q) * 0.6 + wNoise(q * 2.7 + 3.1) * 0.3 + wNoise(q * 7.3 + 1.7) * 0.1;
  return smoothstep(1. - amt, 1. - amt + 0.07, n);
}
vec3 wetGlint(vec3 p, float pud){
  vec3 V = normalize(cameraPosition - p);
  vec3 R = vec3(-V.x, V.y, -V.z);
  vec2 hz = normalize(V.xz + 1e-5); vec3 sd = vec3(-hz.y, 0., hz.x);
  float k = uWet.w * mix(0.3 * uWet.x, 1., pud);
  float rip = 0.78 + 0.22 * sin(p.x * 31. + uWT * 7.) * sin(p.z * 27. - uWT * 5.3);
  float sx = mix(260., 1500., pud), sy = mix(4., 16., pud);
  vec3 g = vec3(0.);
  for (int i = 0; i < 8; i++) {
    vec4 L = uWL[i]; if (L.w <= 0.) continue;
    vec3 dl = L.xyz - p; float d2 = dot(dl, dl); vec3 ld = dl * inversesqrt(d2);
    vec3 dd = R - ld; float ds = dot(dd, sd); float dv = length(dd - ds * sd);
    float sp = uWD[i].w > 0. ? smoothstep(uWD[i].w, uWD[i].w + 0.1, dot(-ld, uWD[i].xyz)) : 1.;
    g += uWC[i] * (L.w * sp * exp(-ds * ds * sx - dv * dv * sy) / (1. + d2 * 0.008));
  }
  return g * k * rip;
}`;
// 给 MeshStandardMaterial 打补丁：湿（变暗、变光滑）+ 程序水洼（几乎镜面）+ 灯在湿面上的竖向拉长倒影
export function wetify(mat, WL, { wet = 1, pud = 0.4, pudScale = 0.35, glint = 1, zFade = 1e4, zK = 1 } = {}) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, WL, { uWet: { value: new THREE.Vector4(wet, pud, pudScale, glint) }, uWZ: { value: new THREE.Vector2(zFade, zK) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWetP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWetP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + WET_HEAD)
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat wPud = wetPud(vWetP);\ndiffuseColor.rgb *= mix(1. - 0.4 * uWet.x, 0.32, wPud);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor * mix(1., 0.55, uWet.x), 0.08, wPud);')
      .replace('#include <opaque_fragment>', 'outgoingLight += wetGlint(vWetP, wPud);\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'wet1';
  return mat;
}

// ---------------------------------------------------------------- textures
export function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
export function tex(c, rep = [1, 1], srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep[0], rep[1]);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// 高度图（灰度 canvas）→ 法线贴图
export function normalFrom(hc, strength = 2) {
  const w = hc.width, h = hc.height;
  const src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = canvas(w, h), og = out.getContext('2d'), img = og.createImageData(w, h);
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
    img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  og.putImageData(img, 0, 0);
  return out;
}
export function speckle(g, w, h, n, a, col = '0,0,0', rmax = 1.4) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${col},${a * rnd()})`;
    g.beginPath(); g.arc(rnd() * w, rnd() * h, 0.3 + rnd() * rmax, 0, TAU); g.fill();
  }
}
export function grime(g, w, h, a = 0.12) {
  for (let i = 0; i < 26; i++) {
    const x = rnd() * w, y = rnd() * h, r = 20 + rnd() * w * 0.25;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(60,55,40,${a * rnd()})`); gr.addColorStop(1, 'rgba(60,55,40,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
}

// 墙：上半截刷漆的煤渣砖（奶白），下半截一圈灰绿色墙裙，中间一道深色腰线
export function wallTextures() {
  const S = 512, c = canvas(S), g = c.getContext('2d'), hc = canvas(S), hg = hc.getContext('2d');
  g.fillStyle = '#e4dfcf'; g.fillRect(0, 0, S, S);
  hg.fillStyle = '#c0c0c0'; hg.fillRect(0, 0, S, S);
  const bw = 128, bh = 64;                                    // 40×20 cm 砌块（一张图 = 1.6 m 宽 × 3.2 m 高 ÷ 2）
  for (let row = 0; row < S / bh; row++) for (let col = -1; col < S / bw + 1; col++) {
    const x = col * bw + (row % 2) * bw / 2, y = row * bh;
    const v = 222 + rnd() * 12;
    g.fillStyle = `rgb(${v},${v - 5},${v - 20})`; g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
    hg.fillStyle = '#d8d8d8'; hg.fillRect(x + 3, y + 3, bw - 6, bh - 6);
  }
  speckle(g, S, S, 3000, 0.1, '90,80,60');
  speckle(hg, S, S, 4000, 0.25, '255,255,255', 1.2);
  grime(g, S, S, 0.08);
  return { map: tex(c), normalMap: tex(normalFrom(hc, 3), [1, 1], false) };
}
export function wainscotTexture() {
  const c = canvas(256, 64), g = c.getContext('2d');
  g.fillStyle = '#7f9488'; g.fillRect(0, 0, 256, 64);
  speckle(g, 256, 64, 600, 0.12, '20,30,25');
  g.fillStyle = '#3c4a45'; g.fillRect(0, 0, 256, 4);                  // 腰线
  grime(g, 256, 64, 0.12);
  return tex(c);
}
// 地：30 cm 灰绿 / 米灰两色油毡块，蜡面发亮，带鞋印擦痕
export function floorTextures() {
  const S = 512, c = canvas(S), g = c.getContext('2d'), rc = canvas(S), rg = rc.getContext('2d');
  const n = 8, t = S / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = (x + y) % 2 === 0;
    const v = a ? [178, 186, 170] : [150, 162, 150];
    const j = (rnd() - 0.5) * 10;
    g.fillStyle = `rgb(${v[0] + j},${v[1] + j},${v[2] + j})`; g.fillRect(x * t, y * t, t, t);
    // 油毡里的碎花纹
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${a ? '120,125,110' : '205,210,195'},${0.35 * rnd()})`; g.fillRect(x * t + rnd() * t, y * t + rnd() * t, 2 + rnd() * 6, 1 + rnd() * 2); }
  }
  g.strokeStyle = 'rgba(60,64,55,.55)'; g.lineWidth = 1.5;
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * t, 0); g.lineTo(i * t, S); g.stroke(); g.beginPath(); g.moveTo(0, i * t); g.lineTo(S, i * t); g.stroke(); }
  // 擦痕
  g.strokeStyle = 'rgba(40,40,35,.18)'; g.lineWidth = 2;
  for (let i = 0; i < 30; i++) { const x = rnd() * S, y = rnd() * S, a = rnd() * TAU; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30); g.stroke(); }
  grime(g, S, S, 0.12);
  // 粗糙度：蜡面整体光亮，接缝和脏处更糙
  rg.fillStyle = '#4a4a4a'; rg.fillRect(0, 0, S, S);
  for (let i = 0; i < 20; i++) { const x = rnd() * S, y = rnd() * S, r = 30 + rnd() * 90; const gr = rg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(150,150,150,.6)'); gr.addColorStop(1, 'rgba(150,150,150,0)'); rg.fillStyle = gr; rg.fillRect(0, 0, S, S); }
  rg.strokeStyle = '#a0a0a0'; rg.lineWidth = 3;
  for (let i = 0; i <= n; i++) { rg.beginPath(); rg.moveTo(i * t, 0); rg.lineTo(i * t, S); rg.stroke(); rg.beginPath(); rg.moveTo(0, i * t); rg.lineTo(S, i * t); rg.stroke(); }
  return { map: tex(c), roughnessMap: tex(rc, [1, 1], false) };
}
export function ceilingTexture() {
  const S = 256, c = canvas(S), g = c.getContext('2d');
  g.fillStyle = '#d9d6cc'; g.fillRect(0, 0, S, S);
  speckle(g, S, S, 2500, 0.35, '110,105,95', 1);                      // 吸音板的虫蛀小孔
  g.fillStyle = '#9a978e'; g.fillRect(0, 0, S, 5); g.fillRect(0, 0, 5, S); // T 型龙骨
  grime(g, S, S, 0.06);
  return tex(c);
}
export function concreteTextures(base = [128, 126, 120]) {
  const S = 512, c = canvas(S), g = c.getContext('2d'), hc = canvas(S), hg = hc.getContext('2d');
  g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, S, S); hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) { const v = (rnd() - 0.5) * 50; g.fillStyle = `rgba(${base[0] + v},${base[1] + v},${base[2] + v},.35)`; g.fillRect(rnd() * S, rnd() * S, 2, 2); hg.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},.12)`; hg.fillRect(rnd() * S, rnd() * S, 3, 3); }
  // 雨水冲刷的竖向水渍
  for (let i = 0; i < 40; i++) { const x = rnd() * S, gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, 'rgba(40,45,35,0)'); gr.addColorStop(0.4 + rnd() * 0.4, 'rgba(40,45,35,.25)'); gr.addColorStop(1, 'rgba(40,45,35,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + rnd() * 10, S); }
  grime(g, S, S, 0.18);
  return { map: tex(c), normalMap: tex(normalFrom(hc, 2.5), [1, 1], false) };
}
export function groundTexture() {
  const S = 512, c = canvas(S), g = c.getContext('2d');
  g.fillStyle = '#7d7b70'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 14000; i++) { const k = rnd(); g.fillStyle = k < 0.5 ? `rgba(60,55,40,${0.5 * rnd()})` : k < 0.8 ? `rgba(40,52,30,${0.6 * rnd()})` : `rgba(90,85,70,${0.4 * rnd()})`; g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1 + rnd() * 5); }
  for (let i = 0; i < 60; i++) { const x = rnd() * S, y = rnd() * S, r = 10 + rnd() * 50, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(25,25,18,.35)'); gr.addColorStop(1, 'rgba(15,15,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  return tex(c);
}
export function asphaltTexture() {
  const S = 512, c = canvas(S), g = c.getContext('2d');
  g.fillStyle = '#1d1e1f'; g.fillRect(0, 0, S, S);
  speckle(g, S, S, 9000, 0.5, '70,70,70', 1.3);
  g.fillStyle = 'rgba(210,190,90,.85)'; for (let y = 0; y < S; y += 128) g.fillRect(S / 2 - 3, y, 6, 70);   // 中线
  return tex(c);
}
// 菱形网格铁丝网（alpha）
export function fenceTexture() {
  const S = 128, c = canvas(S), g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  g.strokeStyle = 'rgba(170,175,170,1)'; g.lineWidth = 3.2;
  for (const [a, b, d, e] of [[0, 0, S, S], [S, 0, 0, S], [-S / 2, 0, S / 2, S], [S / 2, 0, S * 1.5, S], [S / 2, 0, -S / 2, S], [S * 1.5, 0, S / 2, S]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(d, e); g.stroke(); }
  const t = tex(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function signTexture(lines, { w = 512, h = 128, bg = '#f1efe6', fg = '#1e2a3a', border = '#1e2a3a', font = 'bold 54px "Arial Narrow", Arial, sans-serif', glow = false } = {}) {
  const c = canvas(w, h), g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  if (border) { g.strokeStyle = border; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (glow) { g.shadowColor = fg; g.shadowBlur = 18; }
  lines.forEach((ln, i) => { g.font = ln.font || font; g.fillText(ln.text, w / 2, h * (i + 0.5) / lines.length + (ln.dy || 0)); });
  grime(g, w, h, 0.08);
  return tex(c);
}
export function clockTexture(hh, mm) {
  const S = 256, c = canvas(S), g = c.getContext('2d'), r = S / 2;
  g.fillStyle = '#f4f1e6'; g.beginPath(); g.arc(r, r, r - 4, 0, TAU); g.fill();
  g.lineWidth = 10; g.strokeStyle = '#222'; g.stroke();
  for (let i = 0; i < 60; i++) { const a = i / 60 * TAU, L = i % 5 ? 8 : 20; g.lineWidth = i % 5 ? 2 : 5; g.beginPath(); g.moveTo(r + Math.sin(a) * (r - 14), r - Math.cos(a) * (r - 14)); g.lineTo(r + Math.sin(a) * (r - 14 - L), r - Math.cos(a) * (r - 14 - L)); g.stroke(); }
  g.fillStyle = '#222'; g.font = 'bold 15px Arial'; g.textAlign = 'center'; g.fillText('U.S. GOVERNMENT', r, r + 52);
  const hand = (a, L, wd, col) => { g.strokeStyle = col; g.lineWidth = wd; g.lineCap = 'round'; g.beginPath(); g.moveTo(r, r); g.lineTo(r + Math.sin(a) * L, r - Math.cos(a) * L); g.stroke(); };
  hand((hh % 12 + mm / 60) / 12 * TAU, r * 0.5, 9, '#1a1a1a');
  hand(mm / 60 * TAU, r * 0.75, 6, '#1a1a1a');
  hand(0.3 * TAU, r * 0.8, 2, '#b02020');
  return tex(c);
}
// CRT 屏幕：绿色荧光、扫描线；内容每帧重画（脑电波形 / 读数）
export function makeCRT(kind) {
  const c = canvas(256, 192), g = c.getContext('2d'), t = tex(c);
  let ph = rnd() * 10;
  const draw = (dt, level) => {
    ph += dt;
    g.fillStyle = 'rgba(2,10,4,0.55)'; g.fillRect(0, 0, 256, 192);
    g.strokeStyle = 'rgba(80,255,140,.9)'; g.lineWidth = 2; g.shadowColor = '#4f8'; g.shadowBlur = 6;
    if (kind === 'eeg') {
      for (let ch = 0; ch < 6; ch++) {
        g.beginPath();
        for (let x = 0; x < 256; x += 2) {
          const k = ph * 3 + x * 0.05;
          const amp = 6 + level * 18 * (ch === 2 ? 1.6 : 1);
          const y = 18 + ch * 30 + Math.sin(k * (1 + ch * 0.3)) * amp * 0.5 + Math.sin(k * 3.7 + ch) * amp * 0.3 + (rnd() - 0.5) * amp * 0.4 * (0.4 + level);
          x ? g.lineTo(x, y) : g.moveTo(x, y);
        }
        g.stroke();
      }
    } else {
      g.font = '16px monospace'; g.fillStyle = 'rgba(90,255,150,.95)';
      g.fillText('SUBJECT 011   SESSION 46', 10, 24);
      g.fillText(`PSI LOAD   ${(level * 100).toFixed(1).padStart(5, ' ')}`, 10, 54);
      g.fillText(`OBJ DISP   ${(level * 0.61).toFixed(3)} M`, 10, 80);
      g.fillText(`TIME 20:${String(22 + Math.floor(ph / 60)).padStart(2, '0')}:${String(Math.floor(ph % 60)).padStart(2, '0')}`, 10, 106);
      g.fillRect(10, 130, 236 * Math.min(1, level), 14);
      g.strokeRect(10, 130, 236, 14);
      if (Math.floor(ph * 2) % 2) g.fillText('> RECORDING _', 10, 172);
    }
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < 192; y += 3) g.fillRect(0, y, 256, 1);
    t.needsUpdate = true;
  };
  draw(0, 0.2);
  return { tex: t, draw };
}

// ---------------------------------------------------------------- helpers
// 圆角盒子（倒角能接住高光，是“不像方块”的关键）：BoxGeometry 细分后把顶点推到圆角面上
const _rbCache = new Map();
export function roundedBox(w, h, d, r, seg = 2) {
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const key = [w, h, d, r, seg].map(v => v.toFixed(4)).join(',');
  if (_rbCache.has(key)) return _rbCache.get(key);
  const n = seg * 2 + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed();
  const P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv.array;
  const box = new THREE.Vector3(w, h, d).divideScalar(2).subScalar(r);
  const half = 0.5 / n, p = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0, j = 0; i < P.length; i += 3, j += 2) {
    p.fromArray(P, i); nn.copy(p);
    nn.x -= Math.sign(nn.x) * half; nn.y -= Math.sign(nn.y) * half; nn.z -= Math.sign(nn.z) * half;
    nn.normalize();
    P[i] = box.x * Math.sign(p.x) + nn.x * r; P[i + 1] = box.y * Math.sign(p.y) + nn.y * r; P[i + 2] = box.z * Math.sign(p.z) + nn.z * r;
    N[i] = nn.x; N[i + 1] = nn.y; N[i + 2] = nn.z;
  }
  // 贴图坐标：按世界尺寸铺（和普通盒子一样 0..1 / 面）
  g.attributes.position.needsUpdate = true;
  _rbCache.set(key, g);
  return g;
}
// 观察玻璃（单向镜那种）：平面反射渲染到 1/3 分辨率的贴图，按菲涅尔和玻璃后面的暗度混合
export function makeReflectiveGlass(renderer, w, h) {
  const size = new THREE.Vector2(); renderer.getDrawingBufferSize(size);
  const rt = new THREE.WebGLRenderTarget(Math.max(256, (size.x / 3) | 0), Math.max(144, (size.y / 3) | 0), { type: THREE.HalfFloatType });
  const textureMatrix = new THREE.Matrix4();
  const mat = new THREE.ShaderMaterial({
    uniforms: { tRefl: { value: rt.texture }, textureMatrix: { value: textureMatrix }, uK: { value: 0.46 } },
    vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; varying vec3 vN; void main(){ vUv = textureMatrix * vec4(position,1.); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform sampler2D tRefl; uniform float uK; varying vec4 vUv; varying vec3 vW; varying vec3 vN;
      void main(){ vec3 v = normalize(cameraPosition - vW); float f = 0.06 + 0.94 * pow(1. - abs(dot(v, vN)), 5.);
        vec3 r = texture2D(tRefl, vUv.xy / vUv.w).rgb;
        float smudge = 0.85 + 0.15 * sin(vW.x * 23. + sin(vW.y * 7.) * 2.) * sin(vW.y * 3.1 + vW.x * 1.3);
        float k = (uK + f * 0.6) * smudge;
        gl_FragColor = vec4(r * k + vec3(0.002, 0.003, 0.003), clamp(0.2 + f * 0.6 + uK * 0.5, 0., 0.9)); }`,
    transparent: true, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  const plane = new THREE.Plane(), normal = new THREE.Vector3(), wpos = new THREE.Vector3(), cpos = new THREE.Vector3();
  const rot = new THREE.Matrix4(), look = new THREE.Vector3(), view = new THREE.Vector3(), target = new THREE.Vector3();
  const clip = new THREE.Vector4(), q = new THREE.Vector4(), vcam = new THREE.PerspectiveCamera();
  let busy = false, tick = 0;
  mesh.userData.dyn = true;
  mesh.onBeforeRender = (r, sc, camera) => {
    if (busy || mesh.userData.off) return;
    // 省显卡：反射隔一帧更新一次（玻璃里的倒影慢半拍看不出来）
    if ((tick++ & 1) && !mesh.userData.every) return;
    wpos.setFromMatrixPosition(mesh.matrixWorld); cpos.setFromMatrixPosition(camera.matrixWorld);
    rot.extractRotation(mesh.matrixWorld); normal.set(0, 0, 1).applyMatrix4(rot);
    view.subVectors(wpos, cpos); if (view.dot(normal) > 0) return;
    view.reflect(normal).negate().add(wpos);
    rot.extractRotation(camera.matrixWorld); look.set(0, 0, -1).applyMatrix4(rot).add(cpos);
    target.subVectors(wpos, look).reflect(normal).negate().add(wpos);
    vcam.position.copy(view); vcam.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal); vcam.lookAt(target);
    vcam.near = camera.near; vcam.far = camera.far; vcam.updateMatrixWorld(); vcam.projectionMatrix.copy(camera.projectionMatrix);
    textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    textureMatrix.multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse).multiply(mesh.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(normal, wpos).applyMatrix4(vcam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const P = vcam.projectionMatrix.elements;
    q.x = (Math.sign(clip.x) + P[8]) / P[0]; q.y = (Math.sign(clip.y) + P[9]) / P[5]; q.z = -1; q.w = (1 + P[10]) / P[14];
    clip.multiplyScalar(2 / clip.dot(q)); P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1 - 0.003; P[14] = clip.w;
    busy = true; mesh.visible = false;
    const prev = r.getRenderTarget(), sh = r.shadowMap.autoUpdate, nu = r.shadowMap.needsUpdate;
    r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
    r.setRenderTarget(rt); r.clear(); r.render(sc, vcam);
    r.shadowMap.autoUpdate = sh; r.shadowMap.needsUpdate = nu;
    r.setRenderTarget(prev); mesh.visible = true; busy = false;
  };
  mesh.userData.dispose = () => rt.dispose();
  return mesh;
}
export class Stage {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020304);
    this.scene.fog = new THREE.FogExp2(0x0b0e10, 0.035);
    this.solids = [];              // 碰撞：[minX, minZ, maxX, maxZ]（室外的也在这里）
    this.fixtures = [];            // 灯具位置（点光源跟着最近的几个走）
    this.updaters = [];
    this.mats = {};
    this.ready = null;
  }
  box(w, h, d, mat, x, y, z, opts = {}) {
    const mn = Math.min(w, h, d);
    const r = BEVEL ? (opts.bevel ?? (mn >= 0.02 ? Math.min(0.012, mn * 0.18) : 0)) : 0;
    const m = new THREE.Mesh(r > 0.0015 ? roundedBox(w, h, d, r) : new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (opts.ry) m.rotation.y = opts.ry;
    m.castShadow = opts.cast !== false; m.receiveShadow = true;
    (opts.parent || this.scene).add(m);
    if (opts.solid) this.solids.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);
    return m;
  }
  // 墙：按长度给贴图 repeat（一张图 = 1.6 m × 1.6 m）
  wall(x0, z0, x1, z1, h = 3, opts = {}) {
    const len = Math.hypot(x1 - x0, z1 - z0), t = opts.t || 0.2;
    const g = new THREE.BoxGeometry(len, h, t);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 1.6, uv.getY(i) * h / 1.6);
    const m = new THREE.Mesh(g, opts.mat || this.mats.wall);
    m.position.set((x0 + x1) / 2, (opts.y0 || 0) + h / 2, (z0 + z1) / 2);
    m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    m.castShadow = true; m.receiveShadow = true;
    this.scene.add(m);
    // 墙裙（只贴在内侧两面）
    if (!opts.noWainscot && !opts.y0) {
      const wg = new THREE.BoxGeometry(len, 1.05, t + 0.02);
      const wu = wg.attributes.uv;
      for (let i = 0; i < wu.count; i++) wu.setXY(i, wu.getX(i) * len / 1.6, wu.getY(i));
      const wm = new THREE.Mesh(wg, this.mats.wainscot);
      wm.position.set(m.position.x, 0.525, m.position.z); wm.rotation.y = m.rotation.y;
      wm.receiveShadow = true;
      this.scene.add(wm);
    }
    if (opts.solid !== false) {
      const minX = Math.min(x0, x1), maxX = Math.max(x0, x1), minZ = Math.min(z0, z1), maxZ = Math.max(z0, z1);
      this.solids.push([minX - t / 2, minZ - t / 2, maxX + t / 2, maxZ + t / 2]);
    }
    return m;
  }
  // 有门洞的墙：沿墙方向在 [a, b] 处开一个高 dh 的洞
  wallWithHole(x0, z0, x1, z1, a, b, dh = 2.15, h = 3, opts = {}) {
    const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    const P = s => [x0 + ux * s, z0 + uz * s];
    if (a > 0.01) this.wall(...P(0), ...P(a), h, opts);
    if (b < len - 0.01) this.wall(...P(b), ...P(len), h, opts);
    const top = this.wall(...P(a), ...P(b), h - dh, { ...opts, y0: dh, solid: false, noWainscot: true });
    return top;
  }
  // 吸顶格栅灯盘（发光面 + 一个点光源位置）
  troffer(x, z, y = 2.98, rot = 0, opts = {}) {
    const g = new THREE.Group();
    g.position.set(x, y, z); g.rotation.y = rot;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 1.22), this.mats.metalLight);
    g.add(frame);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 1.16), opts.flicker ? (opts.mat || this.mats.tube).clone() : (opts.mat || this.mats.tube));
    lens.rotation.x = Math.PI / 2; lens.position.y = -0.027;
    g.add(lens);
    this.scene.add(g);
    const f = { pos: new THREE.Vector3(x, y - 0.3, z), color: opts.color || 0xe3efe6, power: opts.power ?? 1, lens, flicker: !!opts.flicker, zone: opts.zone || '' };
    this.fixtures.push(f);
    return f;
  }
}

// ---------------------------------------------------------------- build
export function buildPrologueSet(renderer, onProgress) {
  const S = new Stage(renderer);
  const scene = S.scene;
  const pm = new THREE.PMREMGenerator(renderer);
  // three r160 还没有 scene.environmentIntensity：反射环境的亮度只能在生成时定
  //   室内：RoomEnvironment（白房间 + 灯盘）整体压暗，只留下天花灯的高光轮廓
  //   室外：夜空（顶上暗蓝灰、地平线一点城市橘光），几乎不反光
  const roomEnv = new RoomEnvironment();
  roomEnv.traverse(o => { if (o.material) { const m = o.material; if (m.color) m.color.multiplyScalar(0.25); if (m.emissive) m.emissive.multiplyScalar(0.6); } });
  const envTex = pm.fromScene(roomEnv, 0.04).texture;
  const nightEnv = (() => {
    const s = new THREE.Scene();
    const g = new THREE.SphereGeometry(10, 32, 16);
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < g.attributes.position.count; i++) {
      const y = g.attributes.position.getY(i) / 10;
      const sky = [0.010, 0.013, 0.020], hor = [0.035, 0.026, 0.018], gnd = [0.004, 0.004, 0.004];
      const c = y > 0 ? sky.map((v, k) => v + (hor[k] - v) * Math.pow(1 - y, 4)) : gnd.map((v, k) => v + (hor[k] - v) * Math.pow(1 + y, 6));
      col.set(c, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    return pm.fromScene(s, 0.02).texture;
  })();
  scene.environment = envTex;
  S.envIn = envTex; S.envOut = nightEnv;

  // ---- materials
  const wt = wallTextures(), ft = floorTextures(), ct = concreteTextures(), ct2 = concreteTextures([150, 148, 140]);
  const M = S.mats;
  M.wall = new THREE.MeshStandardMaterial({ map: wt.map, normalMap: wt.normalMap, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.82 });
  M.wainscot = new THREE.MeshStandardMaterial({ map: wainscotTexture(), roughness: 0.55 });
  ft.map.repeat.set(1 / 2.4, 1 / 2.4); ft.roughnessMap.repeat.copy(ft.map.repeat);
  M.floor = new THREE.MeshStandardMaterial({ map: ft.map, roughnessMap: ft.roughnessMap, roughness: 1, metalness: 0, envMapIntensity: 1.6 });
  const ceil = ceilingTexture(); ceil.repeat.set(1 / 0.6, 1 / 0.6);
  M.ceiling = new THREE.MeshStandardMaterial({ map: ceil, roughness: 0.95 });
  M.tube = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xe8f2e4, emissiveIntensity: 3.2, roughness: 0.4 });
  M.tubeDim = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xe8f2e4, emissiveIntensity: 1.2 });
  M.metalLight = new THREE.MeshStandardMaterial({ color: 0xcfd2cc, roughness: 0.45, metalness: 0.6 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0x8d9290, roughness: 0.32, metalness: 0.85 });
  M.darkSteel = new THREE.MeshStandardMaterial({ color: 0x3d4140, roughness: 0.4, metalness: 0.8 });
  M.door = new THREE.MeshStandardMaterial({ color: 0x7d8f86, roughness: 0.42, metalness: 0.55 });
  M.formica = new THREE.MeshStandardMaterial({ color: 0xece9df, roughness: 0.25, metalness: 0 });
  M.whiteLine = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x222222, roughness: 0.4 });
  M.black = new THREE.MeshStandardMaterial({ color: 0x111213, roughness: 0.6 });
  M.plastic = new THREE.MeshStandardMaterial({ color: 0xbdb5a2, roughness: 0.5 });
  M.woodVeneer = new THREE.MeshStandardMaterial({ color: 0x6b4c32, roughness: 0.55 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x05080a, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.32, envMapIntensity: 2.4, depthWrite: false });
  M.concrete = new THREE.MeshStandardMaterial({ map: ct.map, normalMap: ct.normalMap, roughness: 0.86 });
  ct2.map.repeat.set(0.25, 0.25); ct2.normalMap.repeat.set(0.25, 0.25);
  M.exterior = new THREE.MeshStandardMaterial({ map: ct2.map, normalMap: ct2.normalMap, color: 0xdedbd2, roughness: 0.7 });
  M.linen = new THREE.MeshStandardMaterial({ color: 0xe9ecef, roughness: 0.95 });
  M.canvasCart = new THREE.MeshStandardMaterial({ color: 0x9fa59a, roughness: 0.92, side: THREE.DoubleSide });
  M.rubber = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });

  // =====================================================================
  //  室内
  // =====================================================================
  const H = 3;
  const interior = new THREE.Group(); scene.add(interior);
  // 地 / 天花：整块覆盖，墙把它切成房间
  const floorG = new THREE.PlaneGeometry(17.6, 18.3); floorG.rotateX(-Math.PI / 2);
  const fuv = floorG.attributes.uv; for (let i = 0; i < fuv.count; i++) fuv.setXY(i, fuv.getX(i) * 17.6, fuv.getY(i) * 18.3);
  const floor = new THREE.Mesh(floorG, M.floor); floor.position.set(5.6, 0, 1.95); floor.receiveShadow = true; scene.add(floor);
  const ceilG = new THREE.PlaneGeometry(17.6, 18.3); ceilG.rotateX(Math.PI / 2);
  const cuv = ceilG.attributes.uv; for (let i = 0; i < cuv.count; i++) cuv.setXY(i, cuv.getX(i) * 17.6, cuv.getY(i) * 18.3);
  const ceiling = new THREE.Mesh(ceilG, M.ceiling); ceiling.position.set(5.6, H, 1.95); scene.add(ceiling);

  // ---- 试验室 x[-3,3] z[-2.5,2.5] ； 控制室 z[-6,-2.5]
  S.wall(-3, -6, -3, 2.5); S.wall(-3, 2.5, 3, 2.5);                         // 西 / 南
  S.wall(-3, -6, 3, -6);                                                    // 控制室北
  S.wall(3, -6, 3, -2.5);                                                    // 控制室东
  S.wallWithHole(3, -2.5, 3, 2.5, 2.9, 3.9);                                // 试验室东墙，门洞 z∈[0.4,1.4]
  // 观察窗墙（z = -2.5）：窗台以下、窗顶以上是墙，中间是玻璃
  S.wall(-3, -2.5, -2.1, -2.5); S.wall(2.1, -2.5, 3, -2.5);
  S.wall(-2.1, -2.5, 2.1, -2.5, 0.95, { solid: true, noWainscot: true });
  S.wall(-2.1, -2.5, 2.1, -2.5, H - 2.25, { y0: 2.25, solid: false, noWainscot: true });
  // 观察玻璃：平面反射（试验室这边的人、灯盘、红光会映在玻璃上），同时还能看见后面暗着的控制室
  const glass = makeReflectiveGlass(renderer, 4.2, 1.3);
  glass.position.set(0, 1.6, -2.5); glass.renderOrder = 2; scene.add(glass);
  S.solids.push([-2.1, -2.6, 2.1, -2.4]);
  // 窗框
  for (const [w, h, x, y] of [[4.3, 0.07, 0, 0.95], [4.3, 0.07, 0, 2.25], [0.07, 1.35, -2.12, 1.6], [0.07, 1.35, 2.12, 1.6], [0.05, 1.3, 0, 1.6]]) S.box(w, h, 0.14, M.darkSteel, x, y, -2.5, { cast: false });
  // 玻璃下沿的红色反光带（00C 里扫过去一下，平时看不见）
  const redSweepMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const redSweep = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.16), redSweepMat);
  redSweep.position.set(-2, 1.05, -2.48); redSweep.renderOrder = 3; scene.add(redSweep);

  // 试验室门：东墙门洞，铰链在 z = 0.4，向走廊里开
  const doorPivot = new THREE.Group(); doorPivot.position.set(3, 0, 0.4); scene.add(doorPivot);
  const testDoor = S.box(0.06, 2.12, 1.0, M.door, 0.04, 1.06, 0.5, { parent: doorPivot });
  S.box(0.04, 0.3, 0.2, M.glass, 0.075, 1.6, 0.5, { parent: doorPivot, cast: false });
  S.box(0.08, 0.04, 0.14, M.steel, 0.1, 1.0, 0.85, { parent: doorPivot });     // 门把手
  // 门关着时的实体由 prologue.js 的 dynSolids 按门的开合加进来（这里不放：门开着时门洞必须能过人）
  const doorSolid = [2.9, 0.4, 3.1, 1.4];

  // 桌子（白色富美家台面，钢腿）：滑槽沿 x，白线在 x = 0.1，挡块在 x = 0.46
  const table = new THREE.Group(); table.position.set(0, 0, 0.15); scene.add(table);
  S.box(1.7, 0.04, 0.95, M.formica, 0, 0.74, 0, { parent: table });
  S.box(1.7, 0.06, 0.95, M.darkSteel, 0, 0.7, 0, { parent: table, cast: false });
  for (const [x, z] of [[-0.8, -0.42], [0.8, -0.42], [-0.8, 0.42], [0.8, 0.42]]) S.box(0.04, 0.7, 0.04, M.steel, x, 0.35, z, { parent: table });
  S.solids.push([-0.85, -0.33, 0.85, 0.63]);
  // 滑槽：两条钢轨
  for (const z of [-0.07, 0.07]) S.box(1.2, 0.012, 0.012, M.steel, -0.05, 0.766, z, { parent: table, cast: false });
  const whiteLine = S.box(0.02, 0.002, 0.3, M.whiteLine, 0.1, 0.761, 0, { parent: table, cast: false });
  const stopper = S.box(0.04, 0.05, 0.2, M.darkSteel, 0.5, 0.785, 0, { parent: table });
  // 钢制滑块（试验物）
  const slider = S.box(0.12, 0.07, 0.1, M.steel, -0.42, 0.795, 0, { parent: table });
  // 水杯（玻璃 + 水面）
  const cup = new THREE.Group(); cup.position.set(0.55, 0.76, 0.3); table.add(cup);
  const cupGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.1, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0xdfe8ea, transparent: true, opacity: 0.3, roughness: 0.05, envMapIntensity: 2, side: THREE.DoubleSide, depthWrite: false }));
  cupGlass.position.y = 0.05; cup.add(cupGlass);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.034, 20), new THREE.MeshStandardMaterial({ color: 0x9fb6bc, roughness: 0.02, metalness: 0.2, transparent: true, opacity: 0.75, envMapIntensity: 2.5 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.07; cup.add(water);
  // 记录纸（桌角，会被风吹得翻起来）
  const papers = [];
  for (let i = 0; i < 4; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.28), new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.9, side: THREE.DoubleSide }));
    p.rotation.x = -Math.PI / 2; p.position.set(-0.62 + i * 0.006, 0.763 + i * 0.001, 0.26 - i * 0.01);
    p.rotation.z = (rnd() - 0.5) * 0.2; table.add(p); papers.push(p);
  }
  // 椅子（十一的）：坐面中心 (0, 0.45, 0.95)
  const chair = new THREE.Group(); chair.position.set(0, 0, 0.98); scene.add(chair);
  S.box(0.44, 0.04, 0.42, M.plastic, 0, 0.45, 0, { parent: chair });
  S.box(0.44, 0.4, 0.04, M.plastic, 0, 0.7, 0.21, { parent: chair });
  for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) S.box(0.025, 0.45, 0.025, M.steel, x, 0.225, z, { parent: chair });
  // 布伦纳那边的脑电仪推车：米色机箱 + 弧面 CRT + 一束线缆垂到地上
  const PM = propMaterials(), leds0 = [];
  const eegCart = new THREE.Group(); eegCart.position.set(-2.3, 0, 0.9); scene.add(eegCart);
  S.box(0.6, 0.06, 0.5, M.steel, 0, 0.1, 0, { parent: eegCart });
  S.box(0.58, 0.72, 0.46, PM.beige, 0, 0.5, 0, { parent: eegCart, solid: false });
  { const _p = rackPanel(PM, 0.56, 0.2, 'knobs'); _p.position.set(0, 0.72, 0.232); eegCart.add(_p); }
  { const _p = rackPanel(PM, 0.56, 0.16, 'meters'); _p.position.set(0, 0.48, 0.232); eegCart.add(_p); }
  for (const [x, z] of [[-0.26, -0.21], [0.26, -0.21], [-0.26, 0.21], [0.26, 0.21]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), M.rubber); w.rotation.z = Math.PI / 2; w.position.set(x, 0.035, z); eegCart.add(w); }
  S.solids.push([-2.6, 0.65, -2.0, 1.15]);
  const eeg = makeCRT('eeg');
  const eegMon = crtMonitor(PM, new THREE.MeshBasicMaterial({ map: eeg.tex, toneMapped: false }), { w: 0.46, h: 0.38, d: 0.42 });
  eegMon.position.set(0, 0.86, 0.02); eegCart.add(eegMon);
  eegCart.rotation.y = 0.9;
  eegCart.updateMatrixWorld(true);
  // 电极线：推车侧面垂下来，绕到椅子后腿
  for (let k = 0; k < 3; k++) cable(scene, PM, eegCart.localToWorld(V3(0.29, 0.62 - k * 0.05, 0.1 - k * 0.04)), V3(-0.25 + k * 0.05, 0.02, 1.05 + k * 0.06), 0.35, [PM.cable, PM.cableG, PM.cableR][k], 0.004);
  // 墙上：挂钟（20:22）、标牌、监控摄像头、喇叭
  const clock = new THREE.Mesh(new THREE.CircleGeometry(0.17, 32), new THREE.MeshStandardMaterial({ map: clockTexture(8, 22), roughness: 0.4 }));
  clock.position.set(-2.88, 2.35, -0.6); clock.rotation.y = Math.PI / 2; scene.add(clock);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.22), new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'TEST ROOM 3' }]), roughness: 0.6 }));
  sign.position.set(-2.89, 2.0, 1.4); sign.rotation.y = Math.PI / 2; scene.add(sign);
  const cam = new THREE.Group(); cam.position.set(2.75, 2.8, 2.25); scene.add(cam);
  S.box(0.12, 0.12, 0.28, M.plastic, 0, 0, 0, { parent: cam }).rotation.set(-0.5, 0.75, 0);
  const camLed = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2010, toneMapped: false }));
  camLed.position.set(-0.08, -0.05, -0.1); cam.add(camLed);
  S.box(0.3, 0.3, 0.06, M.metalLight, -1.6, 2.7, 2.42, { cast: false });                       // 喇叭
  S.troffer(-0.8, 0.2, H - 0.02, 0, { zone: 'test' });
  S.troffer(0.9, 0.2, H - 0.02, 0, { zone: 'test', power: 0.9 });

  // ---- 控制室（玻璃后，暗）：长控制台、CRT、开盘录音机、示波器、技师座位
  const consoleG = new THREE.Group(); consoleG.position.set(0, 0, -3.25); scene.add(consoleG);
  S.box(5, 0.82, 0.7, M.woodVeneer, 0, 0.41, 0, { parent: consoleG });
  S.box(5, 0.04, 0.75, M.darkSteel, 0, 0.84, 0, { parent: consoleG });
  S.solids.push([-2.5, -3.6, 2.5, -2.9]);
  const reelsWall = [];
  const crt = makeCRT('read');
  const screens = [eeg, crt];
  for (const [x, kind] of [[-1.6, 'eeg'], [-0.5, 'read'], [1.4, 'eeg']]) {
    const c = kind === 'eeg' && x < 0 ? makeCRT('eeg') : kind === 'read' ? crt : makeCRT('eeg');
    if (!screens.includes(c)) screens.push(c);
    const mon = crtMonitor(PM, new THREE.MeshBasicMaterial({ map: c.tex, toneMapped: false }));
    mon.position.set(x, 0.86, 0.05); mon.rotation.y = Math.PI; consoleG.add(mon);   // 屏幕朝着坐在北边的技师
  }
  // 控制台斜面上的一排面板（朝技师）+ 桌面杂物
  for (let i = 0; i < 4; i++) { const p = rackPanel(PM, 0.9, 0.16, i % 2 ? 'leds' : 'knobs', leds0); p.position.set(-1.9 + i * 1.25, 0.8, -0.36); p.rotation.set(-0.35, Math.PI, 0); consoleG.add(p); }
  deskClutter(consoleG, PM, 0.2, 0.86, -0.18).rotation.y = Math.PI;
  // 开盘录音机（桌面上那台）
  const reel = reelDeck(PM, { w: 0.5, h: 0.5 }); reel.position.set(0.55, 1.12, 0.1); reel.rotation.set(-0.2, Math.PI, 0); consoleG.add(reel);
  const reels = [...reel.userData.reels];
  // 示波器 + 一排旋钮
  S.box(0.36, 0.26, 0.3, M.darkSteel, 2.1, 0.99, -3.3);
  for (let i = 0; i < 14; i++) S.box(0.025, 0.02, 0.025, M.black, -2.2 + i * 0.12, 0.865, -3.0, { cast: false });
  // 技师的椅子 + 夹板
  S.box(0.45, 0.05, 0.45, M.black, 0.9, 0.46, -4.25);
  S.box(0.3, 0.005, 0.4, M.plastic, 1.2, 0.865, -3.05, { cast: false });
  S.troffer(0, -4.3, H - 0.02, 0, { zone: 'control', power: 0.25, mat: M.tubeDim, color: 0xd7e0f0 });
  // 控制室的门（北墙）：只是摆设
  S.box(1.0, 2.1, 0.08, M.door, 2.0, 1.05, -5.93, { cast: false });
  // 北墙一排机柜：开盘磁带机、旋钮面板、跳线盘、指示灯（隔着观察玻璃能看到）
  const leds = leds0;
  for (let i = 0; i < 5; i++) {
    const x = -2.4 + i * 0.75; if (Math.abs(x - 2.0) < 0.55) continue;
    const cab = new THREE.Group(); cab.position.set(x, 0, -5.6); cab.userData.cab = true; scene.add(cab);
    S.box(0.7, 2.0, 0.6, i % 2 ? PM.beige : PM.beigeDark, 0, 1.0, 0, { parent: cab });
    S.box(0.72, 0.06, 0.62, M.darkSteel, 0, 2.03, 0, { parent: cab });
    S.box(0.72, 0.08, 0.62, M.black, 0, 0.04, 0, { parent: cab });
    S.solids.push([x - 0.35, -5.9, x + 0.35, -5.3]);
    const front = 0.302;
    if (i % 2 === 0) {
      const d = reelDeck(PM, { w: 0.62, h: 0.66 }); d.position.set(0, 1.3, front); cab.add(d); reelsWall.push(...d.userData.reels);
      { const _p = rackPanel(PM, 0.66, 0.18, 'leds', leds); _p.position.set(0, 1.82, front); cab.add(_p); }
      { const _p = rackPanel(PM, 0.66, 0.22, 'knobs'); _p.position.set(0, 0.78, front); cab.add(_p); }
      { const _p = rackPanel(PM, 0.66, 0.4, 'patch'); _p.position.set(0, 0.45, front); cab.add(_p); }
    } else {
      { const _p = rackPanel(PM, 0.66, 0.3, 'meters'); _p.position.set(0, 1.7, front); cab.add(_p); }
      { const _p = rackPanel(PM, 0.66, 0.18, 'leds', leds); _p.position.set(0, 1.42, front); cab.add(_p); }
      { const _p = rackPanel(PM, 0.66, 0.5, 'patch'); _p.position.set(0, 1.05, front); cab.add(_p); }
      { const _p = rackPanel(PM, 0.66, 0.24, 'knobs'); _p.position.set(0, 0.65, front); cab.add(_p); }
      // 跳线盘上垂下来的跳线
      for (let k = 0; k < 6; k++) { const a = V3(x - 0.28 + k * 0.1, 1.15 + (k % 3) * 0.12, -5.6 + front + 0.01), b = V3(x - 0.2 + ((k * 7) % 5) * 0.09, 0.95 - (k % 2) * 0.12, -5.6 + front + 0.01); cable(scene, PM, a, b, 0.18 + (k % 3) * 0.06, [PM.cable, PM.cableR, PM.cableG][k % 3], 0.004); }
    }
  }
  // 地上沿墙脚走的粗线缆（控制台 → 机柜）
  for (let k = 0; k < 3; k++) cable(scene, PM, V3(-2.6 + k * 0.08, 0.6, -3.6), V3(-2.2 + k * 0.1, 0.5, -5.3), 0.55, PM.cable, 0.012);

  // ---- 转运走廊 x[3,14.2] z[-0.4,2.0]
  S.wall(3, -0.4, 11.8, -0.4);
  S.wallWithHole(3, 2.0, 11.8, 2.0, 5.6, 6.8, 2.6, H);                      // 布柜凹位 x∈[8.6, 9.8]
  // 布柜凹位（深 0.95 m）：三面墙；层板只在最里面 0.3 m（人能整个站进去，背贴着叠好的床单，不会插进层板里）
  S.wall(8.6, 2.0, 8.6, 2.95, H, { noWainscot: true }); S.wall(9.8, 2.0, 9.8, 2.95, H, { noWainscot: true }); S.wall(8.6, 2.95, 9.8, 2.95, H, { noWainscot: true });
  for (const y of [0.45, 1.0, 1.55, 2.1]) {
    S.box(1.1, 0.03, 0.3, M.metalLight, 9.2, y, 2.77, { cast: false });
    for (let k = 0; k < 3; k++) S.box(0.32, 0.1 + rnd() * 0.06, 0.26, M.linen, 8.86 + k * 0.34, y + 0.07, 2.77, { cast: false });
  }
  for (const x of [8.68, 9.72]) S.box(0.03, 2.2, 0.3, M.metalLight, x, 1.1, 2.77, { cast: false });   // 层板立柱
  // 走廊东端 —— 丁字口：北支 x[11.8,14.2] z[-7,-0.4]，南支（洗衣侧廊）z[2.0,11]
  S.wall(14.2, -7, 14.2, 11);                                                // 东墙（贯穿）
  S.wall(11.8, -7, 11.8, -0.4);                                              // 北支西墙
  S.wall(11.8, -7, 14.2, -7);                                                // 北支尽头
  S.wall(11.8, 2.0, 11.8, 11);                                               // 南支西墙
  // 北支尽头：观察房的门（关着、从外面锁）+ 挡条
  S.box(1.1, 2.1, 0.1, M.door, 13.0, 1.05, -6.9);
  const obsSign = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.2), new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'OBSERVATION · 011' }], { w: 512, h: 128, font: 'bold 46px Arial' }), roughness: 0.6 }));
  obsSign.position.set(13.0, 2.35, -6.84); scene.add(obsSign);
  const bar = S.box(2.3, 0.12, 0.1, M.steel, 13.0, 0.35, -6.1, { solid: true });
  for (const x of [11.95, 14.05]) S.box(0.08, 0.5, 0.1, M.steel, x, 0.25, -6.1);
  // 布车（空的帆布洗衣车）
  const cart = new THREE.Group(); cart.position.set(13.0, 0, -1.6); scene.add(cart);
  S.box(0.7, 0.04, 1.0, M.steel, 0, 0.22, 0, { parent: cart });
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.7, 0.96, 1, 1, 1), M.canvasCart);
  bag.position.y = 0.6; cart.add(bag);
  for (const [x, z] of [[-0.3, -0.42], [0.3, -0.42], [-0.3, 0.42], [0.3, 0.42]]) {
    S.box(0.03, 0.2, 0.03, M.steel, x, 0.12, z, { parent: cart });
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 12), M.rubber);
    wh.rotation.z = Math.PI / 2; wh.position.set(x, 0.045, z); cart.add(wh);
  }
  // 洗衣标牌（带灯）：南支入口上方
  const laundry = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.26, 0.08), [
    M.metalLight, M.metalLight, M.metalLight, M.metalLight,
    new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'LAUNDRY  ▼  SERVICE' }], { w: 512, h: 128, bg: '#1d2a22', fg: '#f3f0d0', border: '#c8c29a', font: 'bold 50px Arial', glow: true }), emissive: 0xffffff, emissiveIntensity: 0.9, emissiveMap: null, roughness: 0.5 }),
    M.metalLight]);
  laundry.material[4].emissiveMap = laundry.material[4].map;
  laundry.position.set(13.0, 2.55, 2.3); scene.add(laundry);
  // 走廊里的设备：消防栓箱、长椅、配电箱、管道
  S.box(0.5, 0.8, 0.18, new THREE.MeshStandardMaterial({ color: 0x9a1d18, roughness: 0.5 }), 6.0, 1.3, -0.3, { cast: false });
  S.box(1.6, 0.45, 0.4, M.woodVeneer, 10.5, 0.225, -0.18, { solid: true });
  S.box(0.6, 0.9, 0.2, M.metalLight, 4.6, 1.5, 1.9, { cast: false });
  for (const z of [-0.2, 0.0]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 11, 10), M.steel); p.rotation.z = Math.PI / 2; p.position.set(8.6, 2.78, z); scene.add(p); }
  const corSign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.28), new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'LEVEL 1  ·  AUTHORIZED PERSONNEL ONLY' }], { w: 1024, h: 200, bg: '#f2efe4', fg: '#7a1411', font: 'bold 64px Arial' }), roughness: 0.6 }));
  corSign.position.set(7.4, 2.15, -0.29); scene.add(corSign);
  // 楼梯间的门（布伦纳从这里下楼去看警报）
  S.box(1.0, 2.1, 0.08, M.door, 7.0, 1.05, -0.31, { cast: false });
  const stairSign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.24), new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'STAIRWELL B', font: 'bold 50px Arial' }, { text: 'LEVELS B1 - B3', font: '34px Arial' }], { w: 512, h: 140 }), roughness: 0.6 }));
  stairSign.position.set(7.0, 2.32, -0.28); scene.add(stairSign);  S.troffer(4.6, 0.8, H - 0.02, Math.PI / 2, { zone: 'corridor' });
  S.troffer(7.8, 0.8, H - 0.02, Math.PI / 2, { zone: 'corridor', flicker: true });
  S.troffer(11.0, 0.8, H - 0.02, Math.PI / 2, { zone: 'corridor', power: 0.85 });
  S.troffer(13.0, -3.5, H - 0.02, 0, { zone: 'north', power: 0.7 });
  // 南支：洗衣侧廊，墙上挂着待收的布袋、洗衣机房门；尽头是维修门
  S.troffer(13.0, 5.0, H - 0.02, 0, { zone: 'south', power: 0.8, color: 0xf2ead6 });
  for (let i = 0; i < 3; i++) S.box(0.5, 0.7, 0.4, M.canvasCart, 12.1, 0.35, 4.0 + i * 0.6, { solid: true });
  S.box(0.08, 2.1, 1.0, M.door, 14.15, 1.05, 7.0, { cast: false });
  // ---- 维修门（南支尽头 z = 11，x∈[12.4,13.6]），铰链在 x = 12.4，向外（+z）开
  S.wall(11.8, 11, 12.4, 11, H, { noWainscot: false }); S.wall(13.6, 11, 14.2, 11);
  S.wall(12.4, 11, 13.6, 11, H - 2.2, { y0: 2.2, solid: false, noWainscot: true });
  const mDoorPivot = new THREE.Group(); mDoorPivot.position.set(12.4, 0, 11.25); scene.add(mDoorPivot);
  const mDoor = S.box(1.2, 2.18, 0.07, new THREE.MeshStandardMaterial({ color: 0x5f6c66, roughness: 0.5, metalness: 0.6 }), 0.6, 1.09, 0, { parent: mDoorPivot });
  S.box(0.3, 0.06, 0.04, M.steel, 1.0, 1.0, -0.06, { parent: mDoorPivot });          // 推杆
  // 门上方的闭门器
  const closer = S.box(0.34, 0.07, 0.07, M.darkSteel, 0.35, 2.05, -0.07, { parent: mDoorPivot });
  // 支杆：挂在门内侧下沿，离铰链 0.95 m；能向下插进地上的停靠槽
  const strutPivot = new THREE.Group(); strutPivot.position.set(0.95, 0.42, -0.06); mDoorPivot.add(strutPivot);
  const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 8), M.steel);
  strut.position.y = -0.21; strut.castShadow = true; strutPivot.add(strut);
  const strutTip = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.8 }));
  strutTip.position.y = -0.42; strutPivot.add(strutTip);
  strutPivot.rotation.x = 1.15;                                              // 平时收起（翘着）
  // 地面停靠槽：门开到 55° 时支杆正好落进去
  const SLOT_ANGLE = 0.96;
  const slotPos = new THREE.Vector3(12.4 + Math.cos(SLOT_ANGLE) * 0.95 + Math.sin(SLOT_ANGLE) * 0.06, 0.002, 11.25 + Math.sin(SLOT_ANGLE) * 0.95 - Math.cos(SLOT_ANGLE) * 0.06);
  const slot = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.05), new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.9 }));
  slot.rotation.x = -Math.PI / 2; slot.rotation.z = -SLOT_ANGLE; slot.position.copy(slotPos); scene.add(slot);
  const slotRim = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.1, 4), M.steel);
  slotRim.rotation.x = -Math.PI / 2; slotRim.position.copy(slotPos).setY(0.003); scene.add(slotRim);
  const maintLamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffc77a, emissiveIntensity: 4 }));
  maintLamp.position.set(13.0, 2.5, 10.6); scene.add(maintLamp);
  S.fixtures.push({ pos: new THREE.Vector3(13.0, 2.35, 10.4), color: 0xffdcb0, power: 0.6, lens: null, zone: 'maint' });
  // 维修门上方的“SERVICE EXIT”
  const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.16), new THREE.MeshBasicMaterial({ map: signTexture([{ text: 'SERVICE EXIT' }], { w: 512, h: 128, bg: '#3a0a08', fg: '#ff5a3a', border: null, font: 'bold 62px Arial', glow: true }), toneMapped: false }));
  exitSign.position.set(13.0, 2.62, 10.88); scene.add(exitSign);

  // ---- 建筑外壳（从室外看）：白色预制板墙，一排暗窗
  const shell = new THREE.Group(); scene.add(shell);
  const shellBox = (w, h, d, x, y, z) => { const bg = new THREE.BoxGeometry(w, h, d), bu = bg.attributes.uv; for (let i = 0; i < bu.count; i++) { const f = Math.floor(i / 4), sx = f < 2 ? d : w, sy = f === 2 || f === 3 ? d : h; bu.setXY(i, bu.getX(i) * sx, bu.getY(i) * sy); } const m = new THREE.Mesh(bg, M.exterior); m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = true; shell.add(m); return m; };
  shellBox(38.4, 7, 0.3, -6.8, 3.5, 11.25);                                  // 南立面（维修门左边）
  shellBox(40, 7, 0.3, 33.6, 3.5, 11.25);                                    // 右边
  shellBox(1.2, 4.8, 0.3, 13.0, 4.6, 11.25);                                 // 门头
  S.solids.push([-26, 11.1, 12.38, 11.42], [13.62, 11.1, 54, 11.42]);           // 外立面（镜头 / 人都不能穿）
  shellBox(80, 0.4, 22, 13.0, 7.2, 0.3);                                     // 屋顶
  for (let i = 0; i < 14; i++) {
    const x = -22 + i * 4.2; if (Math.abs(x - 13) < 2.5) continue;
    const w = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.0), new THREE.MeshStandardMaterial({ color: 0x0a0d10, roughness: 0.1, metalness: 0.4, envMapIntensity: 1.2, emissive: i % 5 === 2 ? 0x2a3a30 : 0x000000 }));
    w.position.set(x, 4.6, 11.41); shell.add(w);
  }
  const labSign = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.0), new THREE.MeshStandardMaterial({
    map: signTexture([{ text: 'HAWKINS NATIONAL LABORATORY', font: 'bold 76px Arial' }, { text: 'U.S. DEPARTMENT OF ENERGY', font: '42px Arial' }], { w: 1400, h: 220, bg: '#e9e6dc', fg: '#1d2c44', border: null }), roughness: 0.6 }));
  labSign.position.set(26, 2.6, 11.41); shell.add(labSign);
  // 屋顶的排气管（冒白汽）
  const vents = [];
  for (const x of [2, 20, 31]) { const v = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.6, 14), M.darkSteel); v.position.set(x, 7.6, 9); shell.add(v); vents.push(new THREE.Vector3(x, 8.5, 9)); }

  // =====================================================================
  //  室外
  // =====================================================================
  const WL = makeWetLights();
  wetify(M.concrete, WL, { wet: 0.75, pud: 0.12, pudScale: 0.9, glint: 0.7 });
  // 月亮：在树坡后面偏西的高处（镜头大多朝南看 → 月光从背后勾出树、围栏、人的轮廓）
  const moonDir = new THREE.Vector3(-0.32, 0.4, 0.86).normalize();
  // 天空：深蓝的夜空 + 被月亮照亮边缘的云 + 北边镇上一点橘色的地平线光（树的剪影要靠它读出来）
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.ShaderMaterial({
    uniforms: { uMoon: { value: moonDir }, uT: WL.uWT },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */`uniform vec3 uMoon; uniform float uT; varying vec3 vD;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1., 1.)), f.x), f.y); }
      void main(){
        vec3 d = normalize(vD); float y = d.y;
        vec3 c = mix(vec3(0.020, 0.030, 0.052), vec3(0.0035, 0.006, 0.013), smoothstep(-0.02, 0.55, y));
        float m = max(dot(d, uMoon), 0.);
        vec2 q = d.xz / max(y + 0.12, 0.04) * 0.9 + vec2(uT * 0.006, uT * 0.002);
        float cl = n2(q) * 0.55 + n2(q * 2.3 + 4.1) * 0.3 + n2(q * 5.1 + 1.3) * 0.15;
        cl = smoothstep(0.38, 0.78, cl) * smoothstep(-0.03, 0.12, y);
        vec3 cc = vec3(0.016, 0.022, 0.034) * (0.5 + 4.0 * pow(m, 5.)) + vec3(0.05, 0.065, 0.09) * pow(m, 14.) * 2.0;
        c = mix(c, cc, cl * 0.92);
        c += vec3(0.55, 0.65, 0.85) * (smoothstep(0.99955, 0.9997, m) * 5. * (1. - cl * 0.9) + pow(m, 60.) * 0.05 + pow(m, 8.) * 0.018);
        c += vec3(0.05, 0.026, 0.01) * pow(1. - abs(y), 10.) * smoothstep(0.3, -0.9, d.z);
        c *= smoothstep(-0.25, 0.0, y) * 0.8 + 0.2;
        gl_FragColor = vec4(c, 1.); }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.dyn = true; sky.visible = false; sky.position.set(18, 0, 30); scene.add(sky);
  // 地形：服务区平地（y=0）→ z>30 树坡往下 → 公路路堤（z 49–55，y −1.2）→ 涵洞所在的沟（y −4）
  const CUL = { x: 20, zMouth: 48.4, r: 0.95 };
  function groundY(x, z) {
    if (z < 11.6) return 0;
    let y = 0;
    if (z > 30) { const k = THREE.MathUtils.smoothstep(z, 30, 46); y = -4 * k; }
    // 公路路堤
    const road = z > 46 ? THREE.MathUtils.smoothstep(z, 46.5, 49.5) * (1 - THREE.MathUtils.smoothstep(z, 54.5, 57.5)) : 0;
    y = THREE.MathUtils.lerp(y, -1.2, road);
    // 涵洞口前的槽：|x−20| < 1.7、z ∈ [44, 48.4] 保持沟底高度
    const cx = Math.abs(x - CUL.x);
    if (z > 43 && z < CUL.zMouth + 0.05 && cx < 2.2) {
      const k = (1 - THREE.MathUtils.smoothstep(cx, 1.5, 2.2)) * THREE.MathUtils.smoothstep(z, 43, 45);
      y = THREE.MathUtils.lerp(y, -4, k);
    }
    // 起伏
    y += (Math.sin(x * 0.37) * Math.cos(z * 0.29) + Math.sin(x * 0.11 + z * 0.17)) * 0.12 * (z > 31 ? 1 : 0.2);
    return y;
  }
  // 走路用的高度：涵洞管子里是管底（地形网格本身不挖，路堤照常盖在管子上面）
  const walkY = (x, z) => (Math.abs(x - CUL.x) < CUL.r && z > CUL.zMouth - 0.1 && z < CUL.zMouth + 10) ? -3.95 : groundY(x, z);
  S.groundY = walkY;
  const GW = 90, GD = 62, gseg = [180, 124];
  const gGeo = new THREE.PlaneGeometry(GW, GD, gseg[0], gseg[1]); gGeo.rotateX(-Math.PI / 2);
  const gp = gGeo.attributes.position, gcol = new Float32Array(gp.count * 3);
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i) + 15, z = gp.getZ(i) + 11.35 + GD / 2;
    gp.setY(i, groundY(x, z)); gp.setX(i, x); gp.setZ(i, z);
    // 顶点色：服务区是碎石和湿泥，树坡是落叶，沟底是积水的深色
    const wet = z > 44 && z < 49 ? 0.5 : 0;
    // 服务区：湿碎石 / 旧水泥（深灰）；树坡：湿落叶和泥；沟底更深
    const n = 0.85 + 0.3 * (Math.sin(x * 1.7 + z * 0.9) * Math.sin(x * 0.6 - z * 1.3) * 0.5 + 0.5);
    const c = z < 29 ? [0.40 * n, 0.40 * n, 0.39 * n] : [(0.40 - wet * 0.14) * n, (0.34 - wet * 0.12) * n, (0.25 - wet * 0.08) * n];
    gcol.set(c, i * 3);
  }
  gGeo.setAttribute('color', new THREE.BufferAttribute(gcol, 3));
  gGeo.computeVertexNormals();
  const gTex = groundTexture(); gTex.repeat.set(GW / 4, GD / 4);
  const gUv = gGeo.attributes.uv; for (let i = 0; i < gUv.count; i++) gUv.setXY(i, gUv.getX(i) * GW / 4, gUv.getY(i) * GD / 4);
  gTex.repeat.set(1, 1);
  const groundMat = wetify(new THREE.MeshStandardMaterial({ map: gTex, vertexColors: true, roughness: 0.55, metalness: 0, envMapIntensity: 0.35 }), WL, { wet: 1, pud: 0.42, pudScale: 0.32, glint: 1, zFade: 29.5, zK: 0.5 });
  const ground = new THREE.Mesh(gGeo, groundMat); ground.receiveShadow = true; scene.add(ground);
  // 外围延伸地面：主地形四周再铺 400×280 m（同材质、UV 对齐、接缝处高度一致），雾里看不到地图边
  {
    const X0 = -190, Z0 = -28.65, OW = 400, OD = 280, step = 2;
    const og = new THREE.PlaneGeometry(OW, OD, OW / step, OD / step); og.rotateX(-Math.PI / 2);
    const op = og.attributes.position, ou = og.attributes.uv, oc = new Float32Array(op.count * 3);
    for (let i = 0; i < op.count; i++) {
      const x = op.getX(i) + X0 + OW / 2, z = op.getZ(i) + Z0 + OD / 2, e = 1e-3;
      const inMain = x > -30 + e && x < 60 - e && z > 11.35 + e && z < 73.35 - e;
      op.setXYZ(i, x, groundY(x, z) - (inMain || z < 11.35 - e ? 0.5 : 0), z);
      ou.setXY(i, (x + 30) / 4, (73.35 - z) / 4);
      const n = 0.85 + 0.3 * (Math.sin(x * 1.7 + z * 0.9) * Math.sin(x * 0.6 - z * 1.3) * 0.5 + 0.5);
      const base = z < 29 ? [0.40, 0.40, 0.39] : [0.40, 0.34, 0.25];
      const dOut = Math.max(-30 - x, x - 60, 11.35 - z, z - 73.35, 0), gk = Math.min(1, dOut / 14);
      const g = 0.5 + 0.5 * Math.sin(x * 0.07 + 1.3) * Math.cos(z * 0.05);
      const grass = [0.27 + 0.05 * g, 0.33 + 0.05 * g, 0.19];
      oc.set([0, 1, 2].map(k => (base[k] + (grass[k] - base[k]) * gk) * n), i * 3);
    }
    og.setAttribute('color', new THREE.BufferAttribute(oc, 3)); og.computeVertexNormals();
    const outerGround = new THREE.Mesh(og, groundMat); outerGround.receiveShadow = true;
    outerGround.raycast = () => {}; outerGround.userData.dyn = true; scene.add(outerGround);
  }
  // 维修门外的水泥坡（带扶手）
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 2.6), M.concrete); ramp.position.set(13.0, -0.075, 12.7); ramp.receiveShadow = true; scene.add(ramp);
  for (const x of [11.95, 14.05]) { const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.6, 8), M.steel); rail.rotation.x = Math.PI / 2; rail.position.set(x, 0.95, 12.85); scene.add(rail); for (const z of [11.8, 13.9]) S.box(0.04, 0.95, 0.04, M.steel, x, 0.48, z, { cast: false }); }
  // 楼边的大垃圾箱、一摞货板、几个油桶：躲白车车灯的掩体
  const dumpM = new THREE.MeshStandardMaterial({ color: 0x2a3d32, roughness: 0.62, metalness: 0.15 });
  S.box(2.0, 1.3, 1.1, dumpM, 9.2, 0.65, 13.3, { solid: true });
  S.box(2.1, 0.08, 1.2, dumpM, 9.2, 1.36, 13.3);
  for (let k = 0; k < 6; k++) S.box(1.2, 0.14, 1.0, new THREE.MeshStandardMaterial({ color: 0x7a6248, roughness: 0.9 }), 16.8, 0.07 + k * 0.15, 13.4 + (k % 2) * 0.05, { solid: k === 0 });
  for (const [x, z] of [[20.6, 13.0], [21.3, 13.2], [20.9, 13.8]]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.9, 16), new THREE.MeshStandardMaterial({ color: 0x5b2a1c, roughness: 0.6, metalness: 0.4 })); d.position.set(x, 0.45, z); d.castShadow = true; d.receiveShadow = true; scene.add(d); S.solids.push([x - 0.3, z - 0.3, x + 0.3, z + 0.3]); }  // 服务车道（沥青，湿）
  const asp = asphaltTexture(); asp.repeat.set(14, 1); asp.rotation = 0;
  const road1 = new THREE.Mesh(new THREE.PlaneGeometry(80, 5), wetify(new THREE.MeshStandardMaterial({ map: asp, roughness: 0.42, metalness: 0.0, envMapIntensity: 1.4, color: 0x9a9a9a }), WL, { wet: 1, pud: 0.5, pudScale: 0.42, glint: 1.25 }));
  road1.rotation.x = -Math.PI / 2; road1.position.set(15, 0.02, 17); road1.receiveShadow = true; scene.add(road1);
  // 公路（路堤上）
  const asp2 = asphaltTexture(); asp2.repeat.set(20, 1);
  const road2 = new THREE.Mesh(new THREE.PlaneGeometry(110, 6), wetify(new THREE.MeshStandardMaterial({ map: asp2, roughness: 0.42, envMapIntensity: 1.3, color: 0x8a8a8a }), WL, { wet: 1, pud: 0.45, pudScale: 0.42, glint: 1.25 }));
  road2.rotation.x = -Math.PI / 2; road2.position.set(15, -1.17, 52); road2.receiveShadow = true; scene.add(road2);
  // 护栏柱
  for (let x = -30; x < 60; x += 3) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.12), new THREE.MeshStandardMaterial({ color: 0xd8d4c6, roughness: 0.6 })); p.position.set(x, -0.8, 48.8); p.castShadow = true; scene.add(p); }

  // ---- 西南围栏：z = 30，x ∈ [-12, 48]，3 m 高，顶上三道刺铁丝；松掉的网片在 x ∈ [17.2, 18.8]
  const FENCE_Z = 30, GAP = [17.2, 18.8];
  const fTex = fenceTexture(); fTex.repeat.set(1, 1);
  const fenceMat = new THREE.MeshStandardMaterial({ map: fTex, alphaTest: 0.5, transparent: false, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.7, color: 0xb9bdb8 });
  const fenceSeg = (x0, x1) => {
    const g = new THREE.PlaneGeometry(x1 - x0, 3, 1, 1);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) / 0.12, uv.getY(i) * 3 / 0.12);
    const m = new THREE.Mesh(g, fenceMat); m.position.set((x0 + x1) / 2, 1.5, FENCE_Z); m.castShadow = true; scene.add(m);
    S.solids.push([x0, FENCE_Z - 0.06, x1, FENCE_Z + 0.06]);
  };
  fenceSeg(-12, GAP[0]); fenceSeg(GAP[1], 48);
  // 网片上半截（固定）
  const gapTopG = new THREE.PlaneGeometry(GAP[1] - GAP[0], 1.75); const gtu = gapTopG.attributes.uv; for (let i = 0; i < gtu.count; i++) gtu.setXY(i, gtu.getX(i) * 1.6 / 0.12, gtu.getY(i) * 1.75 / 0.12);
  const gapTop = new THREE.Mesh(gapTopG, fenceMat); gapTop.position.set((GAP[0] + GAP[1]) / 2, 3 - 0.875, FENCE_Z); scene.add(gapTop);
  // 脱开的下半截网片：铰在 y = 1.25 那条横杆上，能向外（+z）翻起
  const flapPivot = new THREE.Group(); flapPivot.position.set((GAP[0] + GAP[1]) / 2, 1.25, FENCE_Z); scene.add(flapPivot);
  const flapG = new THREE.PlaneGeometry(GAP[1] - GAP[0], 1.25); const flu = flapG.attributes.uv; for (let i = 0; i < flu.count; i++) flu.setXY(i, flu.getX(i) * 1.6 / 0.12, flu.getY(i) * 1.25 / 0.12);
  const flap = new THREE.Mesh(flapG, fenceMat); flap.position.y = -0.625; flap.castShadow = true; flapPivot.add(flap);
  const flapBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, GAP[1] - GAP[0], 6), M.steel); flapBar.rotation.z = Math.PI / 2; flapBar.position.y = -1.22; flapPivot.add(flapBar);
  const flapSolid = [GAP[0], FENCE_Z - 0.06, GAP[1], FENCE_Z + 0.06];
  S.solids.push(flapSolid);
  // 网片下摆挂着的一小片白布（钻过去时病号服被挂下来的那块，先藏着）
  const rag = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.09), new THREE.MeshStandardMaterial({ color: 0xe8ecef, roughness: 0.95, side: THREE.DoubleSide }));
  rag.position.set(0.3, -1.12, 0.03); rag.visible = false; flapPivot.add(rag);
  // 立柱、横杆、刺铁丝、外侧的树根（网片要顶到这块硬边上）
  for (let x = -12; x <= 48; x += 3.2) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 3.4, 8), M.steel); p.position.set(x, 1.7, FENCE_Z); p.castShadow = true; scene.add(p); const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.04), M.steel); arm.position.set(x, 3.55, FENCE_Z + 0.15); arm.rotation.x = 0.7; scene.add(arm); }
  for (const x of GAP) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 3.4, 8), M.steel); p.position.set(x, 1.7, FENCE_Z); scene.add(p); }
  for (const y of [1.25, 2.98]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 60, 6), M.steel); r.rotation.z = Math.PI / 2; r.position.set(18, y, FENCE_Z); scene.add(r); }
  for (let k = 0; k < 3; k++) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 60, 4), M.darkSteel); w.rotation.z = Math.PI / 2; w.position.set(18, 3.35 + k * 0.13, FENCE_Z + 0.25 + k * 0.08); scene.add(w); }
  const warn = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.45), new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'WARNING', font: 'bold 70px Arial' }, { text: 'RESTRICTED AREA', font: 'bold 44px Arial' }, { text: 'U.S. GOVERNMENT PROPERTY', font: '30px Arial' }], { w: 512, h: 330, bg: '#f2efe5', fg: '#a3160f' }), roughness: 0.6, side: THREE.DoubleSide }));
  warn.position.set(21.5, 1.8, FENCE_Z - 0.03); scene.add(warn);
  const root = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.2, 8), new THREE.MeshStandardMaterial({ color: 0x3b2b1e, roughness: 0.95 }));
  root.rotation.z = Math.PI / 2 - 0.2; root.position.set(18.4, 0.25, FENCE_Z + 1.05); root.castShadow = true; scene.add(root);

  // ---- 探照灯杆（服务区）、公用电线杆 + 雨棚灯（涵洞口）
  const poles = [];
  const pole = (x, z, h, color, aim = null) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, h, 10), M.darkSteel); p.position.set(x, h / 2, z); p.castShadow = true; scene.add(p);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.25, 0.4), M.darkSteel); head.position.set(x, h, z - 0.2); scene.add(head);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.18), new THREE.MeshStandardMaterial({ color: 0, emissive: color, emissiveIntensity: 14 }));
    lens.rotation.x = Math.PI / 2 + 0.5; lens.position.set(x, h - 0.13, z - 0.1); scene.add(lens);
    poles.push({ pos: new THREE.Vector3(x, h - 0.2, z - 0.2), color, aim });
  };
  pole(6, 21, 7.5, 0xffc27e); pole(30, 21, 7.5, 0xffc27e);
  // 围栏口的保安灯：从院子这边斜着照网片 —— 网片和铁丝网被打亮，外面的树林是黑的；人走过去影子甩在网上
  pole(22.2, 26.4, 6.2, 0xffb468, new THREE.Vector3(18.4, 0, 29.6));
  // 楼外墙上的钠灯壁灯（橘黄），照出墙面和门口的湿地面
  const wallPacks = [];
  for (const x of [3.5, 13.0, 24.5]) {
    S.box(0.36, 0.22, 0.2, M.darkSteel, x, 3.05, 11.52);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.6, 1.6) })); lens.rotation.x = Math.PI / 2; lens.position.set(x, 2.935, 11.55); lens.userData.dyn = true; scene.add(lens);
    wallPacks.push({ pos: new THREE.Vector3(x, 2.85, 11.75), color: 0xff9a48 });
  }
  // 涵洞口的雨棚灯：电线杆 + 小铁皮灯罩
  const upX = 23.2, upZ = 46.2, upY = groundY(upX, upZ);
  const upole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 7, 8), new THREE.MeshStandardMaterial({ color: 0x3e2f22, roughness: 0.9 }));
  upole.position.set(upX, upY + 3.5, upZ); upole.castShadow = true; scene.add(upole);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.2, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0x334033, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }));
  shade.position.set(upX - 0.7, upY + 4.6, upZ); scene.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffd28a, emissiveIntensity: 8 }));
  bulb.position.set(upX - 0.7, upY + 4.5, upZ); scene.add(bulb);
  const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.04, 0.04), M.darkSteel); arm2.position.set(upX - 0.35, upY + 4.72, upZ); scene.add(arm2);
  const shedLamp = new THREE.Vector3(upX - 0.7, upY + 4.4, upZ);

  // ---- 涵洞：水泥管 + 端墙 + 翼墙 + 沟里的水
  const culvert = new THREE.Group(); scene.add(culvert);
  const pipeG = new THREE.CylinderGeometry(CUL.r + 0.12, CUL.r + 0.12, 10, 28, 1, true); pipeG.rotateX(Math.PI / 2);
  const pipeIn = new THREE.CylinderGeometry(CUL.r, CUL.r, 10, 28, 1, true); pipeIn.rotateX(Math.PI / 2);
  const pipeMat = new THREE.MeshStandardMaterial({ map: ct.map, normalMap: ct.normalMap, roughness: 0.9, side: THREE.BackSide, color: 0x55544e });
  const pipe = new THREE.Mesh(pipeIn, pipeMat); pipe.position.set(CUL.x, -4 + CUL.r - 0.15, CUL.zMouth + 5); pipe.receiveShadow = true; culvert.add(pipe);
  const pipeOut = new THREE.Mesh(pipeG, M.concrete); pipeOut.position.copy(pipe.position); culvert.add(pipeOut);
  // 端墙（中间挖一个圆洞）
  const hw = new THREE.Shape(); hw.moveTo(-3, -0.4); hw.lineTo(3, -0.4); hw.lineTo(3, 2.9); hw.lineTo(-3, 2.9); hw.lineTo(-3, -0.4);
  const hole = new THREE.Path(); hole.absarc(0, CUL.r - 0.15, CUL.r + 0.05, 0, TAU, true); hw.holes.push(hole);
  const hwG = new THREE.ExtrudeGeometry(hw, { depth: 0.35, bevelEnabled: false });
  const headwall = new THREE.Mesh(hwG, M.concrete); headwall.position.set(CUL.x, -4, CUL.zMouth - 0.1); headwall.castShadow = true; headwall.receiveShadow = true; culvert.add(headwall);
  for (const s of [-1, 1]) { const ww = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.2, 4), M.concrete); ww.position.set(CUL.x + s * 2.2, -3.2, CUL.zMouth - 2.0); ww.rotation.y = s * 0.25; ww.castShadow = true; ww.receiveShadow = true; culvert.add(ww); S.solids.push([CUL.x + s * 2.2 - 0.3, CUL.zMouth - 4, CUL.x + s * 2.2 + 0.3, CUL.zMouth]); }
  // 涵洞内碰撞（两侧壁）
  S.solids.push([CUL.x - CUL.r - 0.4, CUL.zMouth, CUL.x - CUL.r + 0.1, CUL.zMouth + 10]);
  S.solids.push([CUL.x + CUL.r - 0.1, CUL.zMouth, CUL.x + CUL.r + 0.4, CUL.zMouth + 10]);
  S.solids.push([CUL.x - 2.5, CUL.zMouth - 0.12, CUL.x - CUL.r - 0.05, CUL.zMouth + 0.3]);
  S.solids.push([CUL.x + CUL.r + 0.05, CUL.zMouth - 0.12, CUL.x + 2.5, CUL.zMouth + 0.3]);
  // 沟里的积水（会被雨点打出涟漪的镜面）
  const waterMat = wetify(new THREE.MeshStandardMaterial({ color: 0x0a0f12, roughness: 0.05, metalness: 0.6, envMapIntensity: 1.8 }), WL, { wet: 1, pud: 1, pudScale: 1, glint: 1.4 });
  const ditch = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 12), waterMat); ditch.rotation.x = -Math.PI / 2; ditch.position.set(CUL.x, -3.96, CUL.zMouth + 2); scene.add(ditch);
  const ditch2 = new THREE.Mesh(new THREE.PlaneGeometry(30, 2.6), waterMat); ditch2.rotation.x = -Math.PI / 2; ditch2.position.set(CUL.x, -3.95, 45.6); scene.add(ditch2);

  // ---- 白色厢式货车（无标识）
  const van = buildVan(M);
  van.position.set(44, 0, 17); van.rotation.y = -Math.PI / 2; scene.add(van);

  // ---- 雨：全在显卡里循环（顶点着色器按时间下落、绕着摄像机取模，CPU 每帧零开销）。
  //   每根雨丝被附近的灯照亮，逆着灯看时最亮（前向散射）→ 车灯、壁灯下面一片发亮的雨帘
  const RAIN_N = 7000;
  const rainG = new THREE.BufferGeometry();
  const rp = new Float32Array(RAIN_N * 6), rEnd = new Float32Array(RAIN_N * 2), rv = new Float32Array(RAIN_N * 2);
  for (let i = 0; i < RAIN_N; i++) { const x = rnd(), y = rnd(), z = rnd(), s = 8.5 + rnd() * 3.5; rp.set([x, y, z, x, y, z], i * 6); rEnd[i * 2 + 1] = 1; rv[i * 2] = rv[i * 2 + 1] = s; }
  rainG.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  rainG.setAttribute('aEnd', new THREE.BufferAttribute(rEnd, 1));
  rainG.setAttribute('aSpd', new THREE.BufferAttribute(rv, 1));
  const rainU = { uCam: { value: new THREE.Vector3() }, uAmb: { value: new THREE.Vector3(0.010, 0.013, 0.02) }, uK: { value: 1 } };
  const rain = new THREE.LineSegments(rainG, new THREE.ShaderMaterial({
    uniforms: { ...WL, ...rainU },
    vertexShader: /* glsl */`attribute float aEnd; attribute float aSpd;
      uniform vec3 uCam, uAmb; uniform float uWT, uK; uniform vec4 uWL[8]; uniform vec3 uWC[8]; uniform vec4 uWD[8];
      varying vec3 vC;
      void main(){
        const vec3 B = vec3(26., 15., 26.);
        vec3 p;
        p.x = uCam.x + (fract(position.x - uCam.x / B.x) - 0.5) * B.x;
        p.z = uCam.z + (fract(position.z - uCam.z / B.z) - 0.5) * B.z;
        p.y = uCam.y - 5. + fract(position.y - uWT * aSpd / B.y) * B.y;
        vec3 vel = normalize(vec3(0.9, -aSpd, 0.35));
        p -= vel * aEnd * (0.03 * aSpd);
        vec3 view = normalize(p - uCam);
        vec3 c = uAmb;
        for (int i = 0; i < 8; i++) {
          vec4 L = uWL[i]; if (L.w <= 0.) continue;
          vec3 dl = L.xyz - p; float d2 = dot(dl, dl); vec3 ld = dl * inversesqrt(d2);
          float fw = pow(max(dot(view, ld), 0.), 6.);
          float sp = uWD[i].w > 0. ? smoothstep(uWD[i].w, uWD[i].w + 0.06, dot(-ld, uWD[i].xyz)) : 1.;
          c += uWC[i] * (L.w * sp * (0.2 + 2.6 * fw) / (1. + d2 * 0.3));
        }
        float dc = distance(p, uCam);
        float a = smoothstep(0.45, 1.5, dc) * (1. - smoothstep(8., 13., dc)) * mix(1., 0.25, aEnd);
        if (p.z < 11.45 || (abs(p.x - 20.) < 1.25 && p.z > 48.3 && p.z < 58.6 && p.y < -2.)) a = 0.;
        vC = c * a * uK;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  rain.frustumCulled = false; rain.renderOrder = 6; rain.userData.dyn = true; scene.add(rain);
  // 落地的水花（小白点，一闪即逝）
  const SPL_N = 260, splG = new THREE.BufferGeometry(), sp = new Float32Array(SPL_N * 3), sl = new Float32Array(SPL_N);
  splG.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  for (let i = 0; i < SPL_N; i++) sp[i * 3 + 1] = -99;
  const splash = new THREE.Points(splG, new THREE.PointsMaterial({ color: 0xc8d8e8, size: 0.04, transparent: true, opacity: 0.45, depthWrite: false }));
  splash.frustumCulled = false; scene.add(splash);
  // 室内浮尘（灯下慢慢飘）
  const DUST_N = 500, dG = new THREE.BufferGeometry(), dp = new Float32Array(DUST_N * 3);
  for (let i = 0; i < DUST_N; i++) dp.set([(rnd() - 0.5) * 6, 0.3 + rnd() * 2.6, (rnd() - 0.5) * 5], i * 3);
  dG.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dustTex = (() => { const c = canvas(32), g = c.getContext('2d'); const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const dust = new THREE.Points(dG, new THREE.PointsMaterial({ map: dustTex, color: 0xdfe8e0, size: 0.018, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dust);
  // 探照灯 / 车灯的体积光锥（加色、菲涅尔边缘淡出）
  //   雾里的光柱：沿轴从灯口往外衰减；慢慢翻滚的雾气噪声；镜头钻进光锥里时淡掉（不糊一屏）
  const coneMat = (color, a) => new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uA: { value: a }, uT: WL.uWT },
    vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; varying vec3 vW; varying float vZ; void main(){ vY = uv.y; vec4 mv = modelViewMatrix*vec4(position,1.); vW = (modelMatrix*vec4(position,1.)).xyz; vZ = -mv.z; vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: `uniform vec3 uColor; uniform float uA, uT; varying float vY; varying vec3 vN; varying vec3 vV; varying vec3 vW; varying float vZ;
      void main(){ float f = pow(abs(dot(vN,vV)), 2.6);
        float n = 0.55 + 0.45 * sin(vW.x * 1.3 + uT * 0.7 + sin(vW.z * 0.8 - uT * 0.4) * 2.) * sin(vW.y * 1.9 - uT * 1.1) * sin(vW.z * 1.1 + uT * 0.5);
        float near = smoothstep(1.2, 6.0, vZ);
        gl_FragColor = vec4(uColor * uA * f * pow(vY, 2.2) * n * near, 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const cones = [];
  const cone = (pos, dir, len, rad, color, a) => {
    const g = new THREE.ConeGeometry(rad, len, 24, 1, true); g.translate(0, -len / 2, 0);
    const m = new THREE.Mesh(g, coneMat(color, a)); m.position.copy(pos);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize());
    m.renderOrder = 5; scene.add(m); cones.push(m); return m;
  };
  for (const p of poles) cone(p.pos, p.aim ? p.aim.clone().sub(p.pos) : new THREE.Vector3(0, -1, -0.35), 8.5, 3.4, 0xffc890, 0.05);
  cone(shedLamp, new THREE.Vector3(0.05, -1, 0.1), 5, 2.0, 0xffcf90, 0.05);
  for (const w of wallPacks) cone(w.pos.clone().setY(2.9), new THREE.Vector3(0, -1, 0.55), 3.4, 2.1, 0xffb070, 0.06);
  const vanCones = [cone(new THREE.Vector3(), new THREE.Vector3(0, 0, 1), 20, 3.4, 0xfff0d8, 0.07), cone(new THREE.Vector3(), new THREE.Vector3(0, 0, 1), 20, 3.4, 0xfff0d8, 0.07)];
  vanCones.forEach(c => { c.visible = false; c.geometry.rotateX(0); });

  // ---- 树坡（复用野外的树模型，实例化）
  const loader = new GLTFLoader();
  const treeLod = { sets: [], last: new THREE.Vector3(1e9, 0, 0), R: 17 };
  // 每帧调用：镜头走出 1 m 才重新分一次“近处整棵 / 远处替身”
  function updateTrees(cam, force) {
    if (!treeLod.sets.length) return;
    if (!force && Math.hypot(cam.x - treeLod.last.x, cam.z - treeLod.last.z) < 1.0) return;
    treeLod.last.copy(cam);
    const R2 = treeLod.R * treeLod.R;
    for (const s of treeLod.sets) {
      let nf = 0, ni = 0;
      for (let i = 0; i < s.spots.length; i++) {
        const dx = s.spots[i][0] - cam.x, dz = s.spots[i][1] - cam.z;
        if (dx * dx + dz * dz < R2) { for (const m of s.full) m.setMatrixAt(nf, s.mats[i]); nf++; }
        else s.imp.setMatrixAt(ni++, s.mats[i]);
      }
      for (const m of s.full) { m.count = nf; m.visible = nf > 0; m.instanceMatrix.needsUpdate = true; if (nf) m.computeBoundingSphere(); }
      s.imp.count = ni; s.imp.visible = ni > 0; s.imp.instanceMatrix.needsUpdate = true; if (ni) s.imp.computeBoundingSphere();
    }
  }
  const treeFiles = ['fir_medium', 'pine_tall', 'oak_young', 'shrub_bush'];
  S.ready = Promise.all(treeFiles.map(f => loader.loadAsync(`./assets/trees/${f}.glb`).then(g => [f, g]).catch(() => [f, null]))).then(list => {
    const spots = { fir_medium: [], pine_tall: [], oak_young: [], shrub_bush: [] };
    for (let i = 0; i < 130; i++) {
      const x = -14 + rnd() * 62, z = 31.5 + rnd() * 16;
      if (Math.abs(x - 18) < 2.6 && z < 34) continue;                     // 网片外留出落脚
      if (Math.abs(x - (18 + (z - 31) / 17 * 2)) < 2.4) continue;          // 从网片到涵洞的下坡路留空
      if (Math.abs(x - CUL.x) < 4 && z > 41) continue;                    // 涵洞口
      const k = rnd(); const f = k < 0.4 ? 'fir_medium' : k < 0.65 ? 'pine_tall' : k < 0.85 ? 'oak_young' : 'shrub_bush';
      // 00H 伏击：她站在半坡（20, 36）往公路看，车停在 x 13–28。坡下这片扇形里只留矮灌木，高树会把车整个挡住
      if (f !== 'shrub_bush' && z > 35 && Math.abs(x - 20) < 3 + (z - 35) * 0.95) { rnd(); rnd(); continue; }
      spots[f].push([x, z, rnd() * TAU, f === 'shrub_bush' ? 0.8 + rnd() : f === 'oak_young' ? 6 + rnd() * 5 : 9 + rnd() * 9]);
    }
    // 围栏内侧也有几棵，挡住远景
    for (let i = 0; i < 16; i++) { let x = -20 + rnd() * 70; if (Math.abs(x - 18) < 3.2) x += x < 18 ? -3.2 : 3.2; if (Math.abs(x - 13) < 2.6) x += 3; spots.pine_tall.push([x, 24.5 + rnd() * 4, rnd() * TAU, 11 + rnd() * 8]); }   // 留出走向网片的路
    // 外围远景林：一圈雾里的树剪影（离镜头远的自动换替身面片，很便宜），把服务区和树坡围在林子中间
    { let sd = 9173; const r2 = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 1100; i++) {
        const x = -110 + r2() * 260, z = 12 + r2() * 150;
        if (x > -18 && x < 52 && z < 49) continue;              // 原有场地、围栏、树坡
        if (z > 45 && z < 59 && x > -45 && x < 85) continue;    // 公路路堤和沟（路的两头被林子挡住）
        if (z < 24 && x > -32 && x < 62) continue;              // 楼前服务车道
        if (Math.hypot(x - 18, z - 30) > 125) continue;
        const k = r2(); const f = k < 0.42 ? 'fir_medium' : k < 0.72 ? 'pine_tall' : k < 0.88 ? 'oak_young' : 'shrub_bush';
        spots[f].push([x, z, r2() * TAU, f === 'shrub_bush' ? 0.8 + r2() : f === 'oak_young' ? 6 + r2() * 5 : 9 + r2() * 9]);
      } }
    const dummy = new THREE.Object3D();
    // 树的 LOD：镜头 R 米内的树画完整模型（并投影），外面的树换成两片交叉的“替身”面片（启动时从模型正面拍一张）。
    //   一棵松树几千个面、146 棵 ≈ 70 万面 + 阴影图里再画一遍，是 MX250 上室外掉帧的主因；夜里远处的树本来就只剩剪影。
    for (const [f, gltf] of list) {
      if (!gltf || !spots[f].length) continue;
      gltf.scene.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(gltf.scene), mh = Math.max(0.01, bb.max.y - bb.min.y);
      const n = spots[f].length;
      const mats = spots[f].map(([x, z, r, h], i) => {
        dummy.position.set(x, groundY(x, z) - 0.05, z); dummy.rotation.set(0, r, 0);
        const w = h * (0.9 + ((i * 37) % 10) / 50); dummy.scale.set(w, h, w); dummy.updateMatrix(); return dummy.matrix.clone();
      });
      const full = [];
      gltf.scene.traverse(o => {
        if (!o.isMesh) return;
        const mat = o.material.clone();
        if (mat.alphaTest > 0) { mat.alphaTest = 0.4; mat.color.multiplyScalar(0.55); }
        else mat.color.multiplyScalar(0.6);
        const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
        geo.translate(0, -bb.min.y, 0); geo.scale(1 / mh, 1 / mh, 1 / mh);
        const im = new THREE.InstancedMesh(geo, mat, n); im.count = 0; im.visible = false;
        im.castShadow = true; im.receiveShadow = true; im.userData.tree = true;
        scene.add(im); full.push(im);
      });
      // 替身：正交相机从正面拍一张反照率（透明底），贴到两片十字交叉的面片上
      const Wd = Math.max(Math.abs(bb.min.x), Math.abs(bb.max.x), Math.abs(bb.min.z), Math.abs(bb.max.z)) / mh;
      const tw = 256, th = Math.min(512, Math.max(128, Math.round(tw / (2 * Wd))));
      const rt = new THREE.WebGLRenderTarget(tw, th, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      {
        const sc = new THREE.Scene(), g = new THREE.Group(), root = gltf.scene.clone(true);
        root.traverse(o => { if (o.isMesh) { const m = o.material; o.material = new THREE.MeshBasicMaterial({ map: m.map || null, color: m.color.clone(), alphaTest: m.alphaTest > 0 ? 0.4 : 0, side: THREE.DoubleSide }); } });
        root.position.y = -bb.min.y; g.add(root); g.scale.setScalar(1 / mh); sc.add(g);
        const cam = new THREE.OrthographicCamera(-Wd, Wd, 1, 0, 0.1, 20); cam.position.set(0, 0, 8);
        const prevT = renderer.getRenderTarget(), prevC = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
        renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, cam);
        renderer.setRenderTarget(prevT); renderer.setClearColor(prevC, prevA);
        root.traverse(o => { if (o.isMesh) o.material.dispose(); });
      }
      const pa = new THREE.PlaneGeometry(2 * Wd, 1); pa.translate(0, 0.5, 0);
      const pb = pa.clone().rotateY(Math.PI / 2);
      const ig = mergeGeometries([pa, pb], false);
      const nr = ig.attributes.normal; for (let i = 0; i < nr.count; i++) { const v = new THREE.Vector3(nr.getX(i) * 0.35, 0.9, nr.getZ(i) * 0.35).normalize(); nr.setXYZ(i, v.x, v.y, v.z); }
      const imat = new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.92, color: new THREE.Color(f === 'shrub_bush' ? 0.6 : 0.56, f === 'shrub_bush' ? 0.6 : 0.56, f === 'shrub_bush' ? 0.6 : 0.56) });
      const imp = new THREE.InstancedMesh(ig, imat, n); imp.count = 0; imp.castShadow = false; imp.receiveShadow = true; imp.userData.tree = true;
      imp.userData.dispose = () => rt.dispose();
      scene.add(imp);
      treeLod.sets.push({ spots: spots[f], mats, full, imp });
      if (f !== 'shrub_bush') for (const [x, z] of spots[f]) S.solids.push([x - 0.3, z - 0.3, x + 0.3, z + 0.3]);
    }
    treeLod.last.set(1e9, 0, 0);
    onProgress && onProgress('trees');
  });

  // ---- 灯光“灯组”：数量固定，跟着摄像机挑最近的灯具（数量不变就不会重新编译着色器）
  const hemi = new THREE.HemisphereLight(0xb8c4c8, 0x24231d, 0.25); scene.add(hemi);
  const points = [];
  for (let i = 0; i < 4; i++) { const p = new THREE.PointLight(0xe3efe6, 0, 9, 2); scene.add(p); points.push(p); }
  const keySpot = new THREE.SpotLight(0xe8f0ea, 0, 14, 0.9, 0.55, 1.6);
  keySpot.castShadow = true; keySpot.shadow.mapSize.set(1024, 1024); keySpot.shadow.bias = -0.0004; keySpot.shadow.normalBias = 0.02;
  scene.add(keySpot, keySpot.target);
  const vanL = new THREE.SpotLight(0xfff1d6, 0, 38, 0.42, 0.45, 1.3), vanR = new THREE.SpotLight(0xfff1d6, 0, 38, 0.42, 0.45, 1.3);
  scene.add(vanL, vanL.target, vanR, vanR.target);
  const moon = new THREE.DirectionalLight(0x8fa8e0, 0); moon.position.copy(moonDir).multiplyScalar(60); scene.add(moon, moon.target);
  const fill = new THREE.PointLight(0xc8d4e0, 0, 4.5, 2); scene.add(fill);

  // 小道具 = 不进光照贴图（合批，吃实时灯）；它们挂在这些组下面
  for (const o of [eegCart, consoleG, ...scene.children.filter(c => c.userData.cab)]) o.userData.prop = true;
  for (const c of S.cables || []) c.userData.prop = true;
  // 会动 / 运行时会改材质的东西：不进烘焙，继续吃实时灯
  for (const o of [doorPivot, slider, cup, chair, cart, laundry, mDoorPivot, flapPivot, van, ...papers, ...reels, ...reelsWall]) o.userData.dyn = true;
  for (const f of S.fixtures) if (f.lens) f.lens.userData.dyn = true;

  const handles = {
    scene, solids: S.solids, fixtures: S.fixtures, groundY: walkY, terrainY: groundY,
    glass, redSweep, testDoor: doorPivot, doorSolid, table, slider, whiteLine, stopper, cup, water, papers, chair,
    clock, reels, reelsWall, leds, screens, eeg, crt, camLed,
    cart, bar, laundry, alcove: [8.6, 2.0, 9.8, 2.95],
    mDoor: mDoorPivot, strutPivot, strut, strutTip, slotPos, SLOT_ANGLE,
    flapPivot, flap, flapSolid, rag, root, fenceZ: FENCE_Z, gap: GAP,
    van, vanCones, vents, culvert: CUL, shedLamp, poles, wallPacks,
    rain, rainU, wetU: WL, sky, moonDir, updateTrees, treeLod, splash, splashLife: sl, dust,
    lights: { hemi, points, keySpot, vanL, vanR, moon, fill }, cones,
    M, ready: S.ready, envIn: S.envIn, envOut: S.envOut,
  };
  return handles;
}

// 1980 年代的福特 Econoline 式白色厢式货车：车身 / 前脸 / 车窗 / 轮子 / 车灯
function buildVan(M) {
  const van = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: 0.28, metalness: 0.25, envMapIntensity: 1.3 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x07090b, roughness: 0.05, metalness: 0.5, envMapIntensity: 2 });
  const add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; van.add(o); return o; };
  add(new THREE.BoxGeometry(2.0, 1.75, 3.6), paint, 0, 1.35, -0.6);             // 车厢
  add(new THREE.BoxGeometry(2.0, 1.1, 1.5), paint, 0, 1.0, 1.85);               // 车头
  const hood = add(new THREE.BoxGeometry(1.98, 0.6, 1.0), paint, 0, 1.75, 1.6); hood.rotation.x = -0.5;
  add(new THREE.BoxGeometry(1.9, 0.55, 0.05), glassM, 0, 1.85, 2.08).rotation.x = -0.5;
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.5, 0.8), glassM, s * 1.01, 1.8, 1.3);
  add(new THREE.BoxGeometry(2.04, 0.22, 0.15), M.steel, 0, 0.55, 2.62);           // 保险杠
  add(new THREE.BoxGeometry(1.3, 0.35, 0.05), M.darkSteel, 0, 1.0, 2.61);         // 格栅
  const lightM = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xfff2d0, emissiveIntensity: 0 });
  const tailM = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1a0a, emissiveIntensity: 0 });
  const heads = [-0.72, 0.72].map(x => { const o = add(new THREE.CircleGeometry(0.11, 16), lightM, x, 1.02, 2.625); return o; });
  for (const x of [-0.85, 0.85]) add(new THREE.BoxGeometry(0.15, 0.3, 0.04), tailM, x, 1.0, -2.42);
  for (const [x, z] of [[-0.95, 1.6], [0.95, 1.6], [-0.95, -1.5], [0.95, -1.5]]) {
    const w = add(new THREE.CylinderGeometry(0.38, 0.38, 0.26, 18), M.rubber, x, 0.38, z); w.rotation.z = Math.PI / 2;
  }
  van.userData = { lightM, tailM, heads, front: new THREE.Vector3(0, 1.02, 2.65) };
  return van;
}
