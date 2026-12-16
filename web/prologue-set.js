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
import { addSway, swayTick } from './env-sway.js';   // batch2：树坡风摆
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from './vendor/addons/environments/RoomEnvironment.js';
import { propMaterials, labifyProps, crtMonitor, reelDeck, rackPanel, cable, deskClutter, wearTextures } from './prologue-props.js';
// bugfix1：序章白车 / 伏击车换真模型（Tripo 1983 van-1983_30k）。模块载入时开始下载、不 await（不阻塞序章）；到了由 swapVan83 换掉程序化车身，失败就留程序化车
const VAN83 = new GLTFLoader().loadAsync('./assets/models/vehicles/van-1983_30k.glb').then(g => g.scene).catch(e => { console.warn('van-1983 load failed', e); return null; });
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

const TAU = Math.PI * 2;
const BEVEL = !(typeof location !== 'undefined' && /nobevel/.test(location.search));
const rnd = (() => { let s = 1983; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
// 新版贴图改用自己的随机数后，把模块 rnd 空转到和旧版一样的位置：后面靠 rnd 定尺寸的静态网格（布草堆等）不变 → 光照贴图哈希不变
const rndBurn = n => { for (let i = 0; i < n; i++) rnd(); };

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
// 局部随机数：新加的贴图细节用它，不打乱全局 rnd（后面树 / 布景的摆放都靠那个序列）
export function lrng(s) { return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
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
export function speckle(g, w, h, n, a, col = '0,0,0', rmax = 1.4, R = rnd) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${col},${a * R()})`;
    g.beginPath(); g.arc(R() * w, R() * h, 0.3 + R() * rmax, 0, TAU); g.fill();
  }
}
export function grime(g, w, h, a = 0.12, R = rnd) {
  for (let i = 0; i < 26; i++) {
    const x = R() * w, y = R() * h, r = 20 + R() * w * 0.25;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(60,55,40,${a * R()})`); gr.addColorStop(1, 'rgba(60,55,40,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
}

// 墙：上半截刷漆的煤渣砖（奶白），下半截一圈灰绿色墙裙，中间一道深色腰线
function labWallTextures() {
  // 刷了好几遍乳胶漆的砌块墙：灰缝被漆填得很浅（只比砖面深一点），砖面有滚筒橘皮纹；不是室外清水砖墙
  const S = 512, c = canvas(S), g = c.getContext('2d'), hc = canvas(S), hg = hc.getContext('2d'), r2 = lrng(4127);
  g.fillStyle = '#aca793'; g.fillRect(0, 0, S, S);                      // 灰缝：r2 压回 before 的对比（砖面−灰缝 ≈ 40，r1 只有 ≈ 22 → 一片白）
  hg.fillStyle = '#b4b4b4'; hg.fillRect(0, 0, S, S);
  const bw = S / 5, bh = S / 10;                              // 32×16 cm 砌块（一张图 = 1.6 m × 1.6 m）
  for (let row = 0; row < 10; row++) for (let col = -1; col < 6; col++) {
    const x = col * bw + (row % 2) * bw / 2, y = row * bh;
    const v = 208 + r2() * 8;                                  // r2：224–231 → 208–216，偏灰绿（G 最高、B 低），不再奶白发亮
    g.fillStyle = `rgb(${(v - 6) | 0},${(v - 1) | 0},${(v - 14) | 0})`; g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
    g.fillStyle = 'rgba(70,64,50,.16)'; g.fillRect(x + 1.5, y + 1.5, bw - 3, 1);          // 上沿一丝阴影（灰缝浅凹）
    g.fillStyle = 'rgba(255,252,240,.10)'; g.fillRect(x + 1.5, y + bh - 2.5, bw - 3, 1);   // 下沿一丝亮边
    hg.fillStyle = '#d0d0d0'; hg.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
    hg.fillStyle = '#d6d6d6'; hg.fillRect(x + 3.5, y + 3.5, bw - 7, bh - 7);              // 漆把棱角填圆了：倒角很缓
  }
  // 滚筒橘皮纹：很细的明暗颗粒（颜色 + 法线都有一点）
  for (let i = 0; i < 9000; i++) { const x = r2() * S, y = r2() * S, l = r2() < 0.5; g.fillStyle = l ? 'rgba(255,253,245,.05)' : 'rgba(90,82,62,.05)'; g.fillRect(x, y, 1.5, 1.5); hg.fillStyle = l ? 'rgba(255,255,255,.18)' : 'rgba(0,0,0,.14)'; hg.fillRect(x, y, 1.5, 1.5); }
  // 竖向滚筒道：极淡的宽条（漆厚薄不匀）
  for (let i = 0; i < 10; i++) { const x = r2() * S, w = 20 + r2() * 40; g.fillStyle = `rgba(${r2() < 0.5 ? '255,250,235' : '120,110,85'},${0.015 + r2() * 0.02})`; g.fillRect(x, 0, w, S); }
  speckle(g, S, S, 1200, 0.06, '90,80,60', 1);
  grime(g, S, S, 0.05);
  // 轻微污渍：几道很淡的水渍 + 两三块手摸 / 碰蹭的灰印
  for (let i = 0; i < 8; i++) { const x = r2() * S, y0 = r2() * S * 0.7, L = 50 + r2() * 140, gr = g.createLinearGradient(0, y0, 0, y0 + L); gr.addColorStop(0, 'rgba(120,100,60,0)'); gr.addColorStop(0.25, `rgba(120,100,60,${0.03 + r2() * 0.05})`); gr.addColorStop(1, 'rgba(120,100,60,0)'); g.fillStyle = gr; g.fillRect(x, y0, 2 + r2() * 5, L); }
  for (let i = 0; i < 3; i++) { const x = r2() * S, y = S * (0.55 + r2() * 0.4), r = 18 + r2() * 30, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(80,72,55,.06)'); gr.addColorStop(1, 'rgba(80,72,55,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  rndBurn(28152 - 4904);                                      // 旧版 wallTextures 用掉 28152 次 rnd，新版 4904 次
  return { map: tex(c), normalMap: tex(normalFrom(hc, 1.6), [1, 1], false) };
}
export function wallTextures(lab = false) {
  if (lab) return labWallTextures();   // 序章试验室专用版本（其他关卡沿用旧图，不受影响）
  const S = 512, c = canvas(S), g = c.getContext('2d'), hc = canvas(S), hg = hc.getContext('2d');
  g.fillStyle = '#b6af9c'; g.fillRect(0, 0, S, S);                      // 砖缝灰浆（比砖面深，凹进去）
  hg.fillStyle = '#8a8a8a'; hg.fillRect(0, 0, S, S);
  const bw = 128, bh = 64;                                    // 40×20 cm 砌块（一张图 = 1.6 m 宽 × 3.2 m 高 ÷ 2）
  for (let row = 0; row < S / bh; row++) for (let col = -1; col < S / bw + 1; col++) {
    const x = col * bw + (row % 2) * bw / 2, y = row * bh;
    const v = 222 + rnd() * 12;
    g.fillStyle = `rgb(${v},${v - 5},${v - 20})`; g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    g.fillStyle = 'rgba(80,70,50,.10)'; g.fillRect(x + 2, y + bh - 6, bw - 4, 4);          // 砖下沿积灰
    hg.fillStyle = '#c6c6c6'; hg.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    hg.fillStyle = '#dadada'; hg.fillRect(x + 5, y + 5, bw - 10, bh - 10);              // 砖面边缘倒圆
  }
  speckle(g, S, S, 3000, 0.1, '90,80,60');
  speckle(hg, S, S, 4000, 0.25, '255,255,255', 1.2);
  grime(g, S, S, 0.08);
  // 水渍：从砖缝往下淌的黄褐色竖条
  { const r2 = lrng(5521);
    for (let i = 0; i < 16; i++) { const x = r2() * S, y0 = r2() * S * 0.7, L = 60 + r2() * 180, gr = g.createLinearGradient(0, y0, 0, y0 + L); gr.addColorStop(0, 'rgba(120,100,60,0)'); gr.addColorStop(0.25, `rgba(120,100,60,${0.06 + r2() * 0.08})`); gr.addColorStop(1, 'rgba(120,100,60,0)'); g.fillStyle = gr; g.fillRect(x, y0, 2 + r2() * 7, L); } }
  return { map: tex(c), normalMap: tex(normalFrom(hc, 3), [1, 1], false) };
}
function labWainscotTexture() {
  const W = 256, Hh = 128, c = canvas(W, Hh), g = c.getContext('2d'), r2 = lrng(7331);
  g.fillStyle = '#7f9488'; g.fillRect(0, 0, W, Hh);
  // 墙裙也是刷了漆的砌块：淡淡的砖缝（32×16 cm，和上面奶白墙的砖缝对得上），高光漆比上半墙亮一点
  g.fillStyle = 'rgba(25,35,30,.15)';
  const rowH = Hh * 0.16 / 1.05, colW = W * 0.32 / 1.6;
  for (let k = 0; k * rowH < Hh; k++) { const y = Hh - k * rowH; g.fillRect(0, y - 1, W, 1); for (let x = (k % 2) * colW / 2; x < W; x += colW) g.fillRect(x, y - rowH, 1, rowH); }
  g.fillStyle = 'rgba(210,230,220,.06)';
  for (let k = 0; k * rowH < Hh; k++) g.fillRect(0, Hh - k * rowH, W, 0.8);              // 灰缝下沿一丝反光
  speckle(g, W, Hh, 600, 0.10, '20,30,25');
  // 底部：积灰 + 一圈鞋蹭的黑印
  { const gr = g.createLinearGradient(0, Hh, 0, Hh - 26); gr.addColorStop(0, 'rgba(40,42,30,.35)'); gr.addColorStop(1, 'rgba(40,42,30,0)'); g.fillStyle = gr; g.fillRect(0, Hh - 26, W, 26); }
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) { const x = r2() * W, y = Hh - 3 - r2() * 18, L = 3 + r2() * 14; g.strokeStyle = `rgba(15,15,12,${0.12 + r2() * 0.25})`; g.lineWidth = 0.8 + r2() * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + L, y + (r2() - 0.5) * 3); g.stroke(); }
  // 腰线下面往下淌的水渍
  for (let i = 0; i < 6; i++) { const x = r2() * W, L = 20 + r2() * 60, gr = g.createLinearGradient(0, 6, 0, 6 + L); gr.addColorStop(0, 'rgba(60,55,30,.18)'); gr.addColorStop(1, 'rgba(60,55,30,0)'); g.fillStyle = gr; g.fillRect(x, 6, 1.5 + r2() * 4, L); }
  // 腰线 + 一道高光 + 压出来的阴影：墙裙和奶白墙之间的过渡
  g.fillStyle = '#3c4a45'; g.fillRect(0, 0, W, 5);
  g.fillStyle = 'rgba(220,235,225,.18)'; g.fillRect(0, 5, W, 1);
  { const gr = g.createLinearGradient(0, 6, 0, 16); gr.addColorStop(0, 'rgba(10,15,12,.28)'); gr.addColorStop(1, 'rgba(10,15,12,0)'); g.fillStyle = gr; g.fillRect(0, 6, W, 10); }
  grime(g, W, Hh, 0.12);
  return tex(c);
}
export function wainscotTexture(lab = false) {
  if (lab) return labWainscotTexture();   // 序章试验室专用版本（其他关卡沿用旧图，不受影响）
  const W = 256, Hh = 128, c = canvas(W, Hh), g = c.getContext('2d'), r2 = lrng(7331);
  g.fillStyle = '#7f9488'; g.fillRect(0, 0, W, Hh);
  // 墙裙也是刷了漆的砌块：淡淡的砖缝（40×20 cm），和上面奶白墙的砖缝对得上
  g.fillStyle = 'rgba(25,35,30,.22)';
  const rowH = Hh * 0.2 / 1.05, colW = W * 0.4 / 1.6;
  for (let k = 0; k * rowH < Hh; k++) { const y = Hh - k * rowH; g.fillRect(0, y - 1, W, 1.2); for (let x = (k % 2) * colW / 2; x < W; x += colW) g.fillRect(x, y - rowH, 1.2, rowH); }
  speckle(g, W, Hh, 600, 0.12, '20,30,25');
  // 底部：积灰 + 一圈鞋蹭的黑印
  { const gr = g.createLinearGradient(0, Hh, 0, Hh - 26); gr.addColorStop(0, 'rgba(40,42,30,.35)'); gr.addColorStop(1, 'rgba(40,42,30,0)'); g.fillStyle = gr; g.fillRect(0, Hh - 26, W, 26); }
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) { const x = r2() * W, y = Hh - 3 - r2() * 18, L = 3 + r2() * 14; g.strokeStyle = `rgba(15,15,12,${0.12 + r2() * 0.25})`; g.lineWidth = 0.8 + r2() * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + L, y + (r2() - 0.5) * 3); g.stroke(); }
  // 腰线下面往下淌的水渍
  for (let i = 0; i < 6; i++) { const x = r2() * W, L = 20 + r2() * 60, gr = g.createLinearGradient(0, 6, 0, 6 + L); gr.addColorStop(0, 'rgba(60,55,30,.18)'); gr.addColorStop(1, 'rgba(60,55,30,0)'); g.fillStyle = gr; g.fillRect(x, 6, 1.5 + r2() * 4, L); }
  // 腰线 + 一道高光 + 压出来的阴影：墙裙和奶白墙之间的过渡
  g.fillStyle = '#3c4a45'; g.fillRect(0, 0, W, 5);
  g.fillStyle = 'rgba(220,235,225,.18)'; g.fillRect(0, 5, W, 1);
  { const gr = g.createLinearGradient(0, 6, 0, 16); gr.addColorStop(0, 'rgba(10,15,12,.28)'); gr.addColorStop(1, 'rgba(10,15,12,0)'); g.fillStyle = gr; g.fillRect(0, 6, W, 10); }
  grime(g, W, Hh, 0.12);
  return tex(c);
}
// 地：30 cm 灰绿 / 米灰两色油毡块，蜡面发亮，带鞋印擦痕
function labFloorTextures() {
  const S = 512, c = canvas(S), g = c.getContext('2d'), rc = canvas(S), rg = rc.getContext('2d');
  const n = 8, t = S / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = (x + y) % 2 === 0;
    const v = a ? [146, 158, 143] : [134, 147, 134];                  // r2：压回深灰绿油毡，两色 Δ≈11（before Δ≈10，r1 Δ≈6 几乎看不出格子）
    const j = (rnd() - 0.5) * 8;                                     // 仍只调一次 rnd：模块随机数序列不变
    g.fillStyle = `rgb(${v[0] + j},${v[1] + j},${v[2] + j})`; g.fillRect(x * t, y * t, t, t);
    // 油毡里的碎花纹
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${a ? '120,125,110' : '205,210,195'},${0.22 * rnd()})`; g.fillRect(x * t + rnd() * t, y * t + rnd() * t, 2 + rnd() * 6, 1 + rnd() * 2); }
  }
  g.strokeStyle = 'rgba(48,54,46,.5)'; g.lineWidth = 1.4;
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * t, 0); g.lineTo(i * t, S); g.stroke(); g.beginPath(); g.moveTo(0, i * t); g.lineTo(S, i * t); g.stroke(); }
  // 擦痕
  g.strokeStyle = 'rgba(40,40,35,.18)'; g.lineWidth = 2;
  for (let i = 0; i < 30; i++) { const x = rnd() * S, y = rnd() * S, a = rnd() * TAU; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30); g.stroke(); }
  // 细划痕（亮 / 暗）+ 鞋跟黑印 + 走道磨亮的区域；划痕同时写进粗糙度
  const r2 = lrng(2903), scr = [];
  for (let i = 0; i < 160; i++) { const x = r2() * S, y = r2() * S, a = r2() * TAU, L = 6 + r2() * 46, bend = (r2() - 0.5) * 10; scr.push([x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, x + Math.cos(a) * L / 2 - Math.sin(a) * bend, y + Math.sin(a) * L / 2 + Math.cos(a) * bend, r2() < 0.55]); }
  for (const [x0, y0, x1, y1, cx, cy, light] of scr) { g.strokeStyle = light ? 'rgba(235,240,228,.13)' : 'rgba(35,38,30,.16)'; g.lineWidth = light ? 0.9 : 1.1; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke(); }
  g.lineCap = 'round';
  for (let i = 0; i < 28; i++) { const x = r2() * S, y = r2() * S, a = r2() * TAU, L = 3 + r2() * 9; g.strokeStyle = `rgba(12,12,10,${0.15 + r2() * 0.25})`; g.lineWidth = 1.5 + r2() * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
  for (let i = 0; i < 10; i++) { const x = r2() * S, y = r2() * S, r = 40 + r2() * 110, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(196,200,186,.10)'); gr.addColorStop(1, 'rgba(196,200,186,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  grime(g, S, S, 0.12);
  // 粗糙度：蜡面整体光亮，接缝和脏处更糙
  rg.fillStyle = '#4a4a4a'; rg.fillRect(0, 0, S, S);                   // 0.29：蜡面但不镜面，倒影不再一块亮一块黑
  for (let i = 0; i < 20; i++) { const x = rnd() * S, y = rnd() * S, r = 30 + rnd() * 90; const gr = rg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(130,130,130,.35)'); gr.addColorStop(1, 'rgba(150,150,150,0)'); rg.fillStyle = gr; rg.fillRect(0, 0, S, S); }
  rg.strokeStyle = '#a0a0a0'; rg.lineWidth = 3;
  for (let i = 0; i <= n; i++) { rg.beginPath(); rg.moveTo(i * t, 0); rg.lineTo(i * t, S); rg.stroke(); rg.beginPath(); rg.moveTo(0, i * t); rg.lineTo(S, i * t); rg.stroke(); }
  // 新打蜡的亮斑（更光滑 → 灯盘倒影更清楚），划痕处发乌
  for (let i = 0; i < 14; i++) { const x = r2() * S, y = r2() * S, r = 30 + r2() * 80, gr = rg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(30,30,30,.32)'); gr.addColorStop(1, 'rgba(30,30,30,0)'); rg.fillStyle = gr; rg.fillRect(0, 0, S, S); }
  rg.lineWidth = 1.2; rg.strokeStyle = 'rgba(150,150,150,.7)';
  for (const [x0, y0, x1, y1, cx, cy] of scr) { rg.beginPath(); rg.moveTo(x0, y0); rg.quadraticCurveTo(cx, cy, x1, y1); rg.stroke(); }
  return { map: tex(c), roughnessMap: tex(rc, [1, 1], false) };
}
export function floorTextures(lab = false) {
  if (lab) return labFloorTextures();   // 序章试验室专用版本（其他关卡沿用旧图，不受影响）
  const S = 512, c = canvas(S), g = c.getContext('2d'), rc = canvas(S), rg = rc.getContext('2d');
  const n = 8, t = S / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = (x + y) % 2 === 0;
    const v = a ? [170, 178, 163] : [158, 168, 155];                  // 两色差别收小，别像棋盘
    const j = (rnd() - 0.5) * 10;
    g.fillStyle = `rgb(${v[0] + j},${v[1] + j},${v[2] + j})`; g.fillRect(x * t, y * t, t, t);
    // 油毡里的碎花纹
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${a ? '120,125,110' : '205,210,195'},${0.22 * rnd()})`; g.fillRect(x * t + rnd() * t, y * t + rnd() * t, 2 + rnd() * 6, 1 + rnd() * 2); }
  }
  g.strokeStyle = 'rgba(60,64,55,.55)'; g.lineWidth = 1.5;
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * t, 0); g.lineTo(i * t, S); g.stroke(); g.beginPath(); g.moveTo(0, i * t); g.lineTo(S, i * t); g.stroke(); }
  // 擦痕
  g.strokeStyle = 'rgba(40,40,35,.18)'; g.lineWidth = 2;
  for (let i = 0; i < 30; i++) { const x = rnd() * S, y = rnd() * S, a = rnd() * TAU; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30); g.stroke(); }
  // 细划痕（亮 / 暗）+ 鞋跟黑印 + 走道磨亮的区域；划痕同时写进粗糙度
  const r2 = lrng(2903), scr = [];
  for (let i = 0; i < 160; i++) { const x = r2() * S, y = r2() * S, a = r2() * TAU, L = 6 + r2() * 46, bend = (r2() - 0.5) * 10; scr.push([x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, x + Math.cos(a) * L / 2 - Math.sin(a) * bend, y + Math.sin(a) * L / 2 + Math.cos(a) * bend, r2() < 0.55]); }
  for (const [x0, y0, x1, y1, cx, cy, light] of scr) { g.strokeStyle = light ? 'rgba(235,240,228,.13)' : 'rgba(35,38,30,.16)'; g.lineWidth = light ? 0.9 : 1.1; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke(); }
  g.lineCap = 'round';
  for (let i = 0; i < 28; i++) { const x = r2() * S, y = r2() * S, a = r2() * TAU, L = 3 + r2() * 9; g.strokeStyle = `rgba(12,12,10,${0.15 + r2() * 0.25})`; g.lineWidth = 1.5 + r2() * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
  for (let i = 0; i < 10; i++) { const x = r2() * S, y = r2() * S, r = 40 + r2() * 110, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(196,200,186,.10)'); gr.addColorStop(1, 'rgba(196,200,186,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  grime(g, S, S, 0.12);
  // 粗糙度：蜡面整体光亮，接缝和脏处更糙
  rg.fillStyle = '#383838'; rg.fillRect(0, 0, S, S);
  for (let i = 0; i < 20; i++) { const x = rnd() * S, y = rnd() * S, r = 30 + rnd() * 90; const gr = rg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(150,150,150,.6)'); gr.addColorStop(1, 'rgba(150,150,150,0)'); rg.fillStyle = gr; rg.fillRect(0, 0, S, S); }
  rg.strokeStyle = '#a0a0a0'; rg.lineWidth = 3;
  for (let i = 0; i <= n; i++) { rg.beginPath(); rg.moveTo(i * t, 0); rg.lineTo(i * t, S); rg.stroke(); rg.beginPath(); rg.moveTo(0, i * t); rg.lineTo(S, i * t); rg.stroke(); }
  // 新打蜡的亮斑（更光滑 → 灯盘倒影更清楚），划痕处发乌
  for (let i = 0; i < 14; i++) { const x = r2() * S, y = r2() * S, r = 30 + r2() * 80, gr = rg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(20,20,20,.55)'); gr.addColorStop(1, 'rgba(20,20,20,0)'); rg.fillStyle = gr; rg.fillRect(0, 0, S, S); }
  rg.lineWidth = 1.2; rg.strokeStyle = 'rgba(150,150,150,.7)';
  for (const [x0, y0, x1, y1, cx, cy] of scr) { rg.beginPath(); rg.moveTo(x0, y0); rg.quadraticCurveTo(cx, cy, x1, y1); rg.stroke(); }
  return { map: tex(c), roughnessMap: tex(rc, [1, 1], false) };
}
// 桌面富美家：米白底上极细的亚麻纹 + 浅灰碎点，边缘发暗、手肘常放的地方磨得发亮，几个杯底水印圈和铅笔印
//   （以前和椅子共用一张外壳磨损图，灯下是一整块亮白）。自己的随机数，不动模块 rnd
function formicaTexture() {
  const S = 512, c = canvas(S), g = c.getContext('2d'), r2 = lrng(9157);
  g.fillStyle = '#e8e4d7'; g.fillRect(0, 0, S, S);   // r3：斑点 / 云斑 / 暗角大幅收敛 → 干净米白台面 + 细纹（r2 太脏像石材）
  for (let y = 0; y < S; y += 2) { g.fillStyle = `rgba(120,112,95,${0.018 + r2() * 0.015})`; g.fillRect(0, y, S, 1); }   // r2：亚麻纹加深（远看 mip 后也留得下一点）
  for (let x = 0; x < S; x += 3) { g.fillStyle = `rgba(120,112,95,${0.012 + r2() * 0.012})`; g.fillRect(x, 0, 1, S); }
  for (let i = 0; i < 1400; i++) { const l = r2() < 0.35; g.fillStyle = l ? 'rgba(255,255,250,.10)' : `rgba(95,92,82,${0.03 + r2() * 0.04})`; g.fillRect(r2() * S, r2() * S, 1 + r2() * 0.8, 1 + r2() * 0.8); }
  for (let i = 0; i < 24; i++) { const x = r2() * S, y = r2() * S, r = 20 + r2() * 50, gr = g.createRadialGradient(x, y, 0, x, y, r), dk = r2() < 0.6; gr.addColorStop(0, dk ? `rgba(110,100,80,${0.012 + r2() * 0.012})` : 'rgba(255,252,242,.025)'); gr.addColorStop(1, 'rgba(110,100,80,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }   // 低频云斑：中距离也看得出是塑料贴面不是白板
  { const gr = g.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.72); gr.addColorStop(0, 'rgba(90,80,60,0)'); gr.addColorStop(1, 'rgba(90,80,60,.06)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  for (let i = 0; i < 3; i++) { const x = S * (0.2 + r2() * 0.6), y = S * (0.25 + r2() * 0.5), r = 14 + r2() * 4; g.strokeStyle = `rgba(110,98,75,${0.04 + r2() * 0.03})`; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, r, r2() * TAU, r2() * TAU + TAU * 0.8); g.stroke(); }
  g.lineCap = 'round';
  for (let i = 0; i < 40; i++) { const x = r2() * S, y = r2() * S, a = r2() * TAU, L = 6 + r2() * 30; g.strokeStyle = r2() < 0.5 ? 'rgba(70,70,75,.05)' : 'rgba(255,255,250,.10)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
  return tex(c);
}
export function ceilingTexture() {
  // 一张图 = 4×4 块 60 cm 吸音板（2.4 m）：每块色调略有差别，T 型龙骨两侧有压出来的细影，
  //   其中两块有黄褐色的水渍圈、一块整体发黄（旧板），不再每 60 cm 重复一模一样的图案
  const N = 4, T = 256, S = N * T, c = canvas(S), g = c.getContext('2d'), r2 = lrng(6619);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const v = 214 + (r2() - 0.5) * 8, yel = (i === 2 && j === 1) ? 10 : 0;
    g.fillStyle = `rgb(${v | 0},${(v - 3 - yel * 0.3) | 0},${(v - 10 - yel) | 0})`; g.fillRect(i * T, j * T, T, T);
  }
  for (let k = 0; k < 30000; k++) { g.fillStyle = `rgba(110,105,95,${0.35 * r2()})`; g.fillRect(r2() * S, r2() * S, 1 + r2() * 1.2, 1 + r2() * 1.2); }   // 虫蛀小孔
  for (const [i, j, rr] of [[1, 2, 70], [3, 0, 46]]) {          // 水渍圈：深色外沿 + 浅褐内部
    const x = i * T + T * (0.35 + r2() * 0.3), y = j * T + T * (0.35 + r2() * 0.3), gr = g.createRadialGradient(x, y, rr * 0.2, x, y, rr);
    gr.addColorStop(0, 'rgba(150,120,70,.10)'); gr.addColorStop(0.82, 'rgba(150,120,70,.16)'); gr.addColorStop(0.92, 'rgba(110,80,40,.28)'); gr.addColorStop(1, 'rgba(110,80,40,0)');
    g.fillStyle = gr; g.fillRect(i * T, j * T, T, T);
  }
  for (let i = 0; i <= N; i++) {                                // T 型龙骨（两侧各 2.5 px，接缝跨图连续）+ 板边细影
    g.fillStyle = '#9a978e'; g.fillRect(i * T - 2.5, 0, 5, S); g.fillRect(0, i * T - 2.5, S, 5);
    g.fillStyle = 'rgba(40,38,30,.10)'; g.fillRect(i * T + 2.5, 0, 3, S); g.fillRect(0, i * T + 2.5, S, 3);
  }
  grime(g, S, S, 0.06);
  rndBurn(10104 - 104);                                       // 旧版 ceilingTexture 用掉 10104 次 rnd，新版 104 次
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
// ---- 序章专用的高清挂钟 / 标牌（其他关卡仍用上面的 clockTexture / signTexture）
export function clockTextureHD(hh, mm, ss = 12) {
  const S = 512, c = canvas(S), g = c.getContext('2d'), r = S / 2;
  { const gr = g.createRadialGradient(r, r * 0.9, r * 0.1, r, r, r); gr.addColorStop(0, '#f6f3e9'); gr.addColorStop(1, '#e3dfd2'); g.fillStyle = gr; g.beginPath(); g.arc(r, r, r - 2, 0, TAU); g.fill(); }
  g.strokeStyle = '#1b1b1b'; g.lineCap = 'butt';
  for (let i = 0; i < 60; i++) { const a = i / 60 * TAU, big = !(i % 5), L = big ? 30 : 12; g.lineWidth = big ? 9 : 3;
    g.beginPath(); g.moveTo(r + Math.sin(a) * (r - 18), r - Math.cos(a) * (r - 18)); g.lineTo(r + Math.sin(a) * (r - 18 - L), r - Math.cos(a) * (r - 18 - L)); g.stroke(); }
  g.fillStyle = '#1b1b1b'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 50px "Helvetica Neue", Helvetica, Arial, sans-serif';
  for (let i = 1; i <= 12; i++) { const a = i / 12 * TAU; g.fillText(String(i), r + Math.sin(a) * (r - 88), r - Math.cos(a) * (r - 88) + 2); }
  g.font = '600 15px "Helvetica Neue", Helvetica, Arial, sans-serif'; g.fillText('STANDARD ELECTRIC TIME', r, r - 82);
  g.font = '500 13px "Helvetica Neue", Helvetica, Arial, sans-serif'; g.fillText('U.S. GOVERNMENT', r, r + 96);
  // 指针：锥形（不是一根粗线），先画一层软投影，指针像浮在表盘上
  const hand = (a, L, w0, w1, tail, col, sh) => { g.save(); g.translate(r + (sh ? 4 : 0), r + (sh ? 6 : 0)); g.rotate(a); g.fillStyle = col; g.beginPath(); g.moveTo(-w0, tail); g.lineTo(-w1, -L); g.lineTo(0, -L - w1 * 2); g.lineTo(w1, -L); g.lineTo(w0, tail); g.closePath(); g.fill(); g.restore(); };
  const ah = (hh % 12 + mm / 60) / 12 * TAU, am = (mm + ss / 60) / 60 * TAU, as = ss / 60 * TAU;
  g.filter = 'blur(3px)'; hand(ah, r * 0.5, 9, 6, 28, 'rgba(0,0,0,.28)', 1); hand(am, r * 0.74, 7, 4, 30, 'rgba(0,0,0,.28)', 1); g.filter = 'none';
  hand(ah, r * 0.5, 9, 6, 28, '#151515'); hand(am, r * 0.74, 7, 4, 30, '#151515');
  g.save(); g.translate(r, r); g.rotate(as); g.fillStyle = '#b3201b'; g.fillRect(-1.6, -r * 0.8, 3.2, r * 0.8 + 50); g.beginPath(); g.arc(0, 38, 9, 0, TAU); g.fill(); g.restore();
  g.fillStyle = '#222'; g.beginPath(); g.arc(r, r, 11, 0, TAU); g.fill(); g.fillStyle = '#b3201b'; g.beginPath(); g.arc(r, r, 5, 0, TAU); g.fill();
  // 表框压在表盘外沿的一圈内阴影（顶上重）
  { const gr = g.createRadialGradient(r, r + 14, r * 0.82, r, r, r); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.30)'); g.fillStyle = gr; g.beginPath(); g.arc(r, r, r - 2, 0, TAU); g.fill(); }
  grime(g, S, S, 0.05, lrng(8822));
  return tex(c);
}
// 刻字塑料铭牌：上亮下暗的微渐变、内沿一圈细线、字是压进去的（下沿一像素亮边）、四角螺丝、边缘磨损
export function plaqueTexture(lines, { w = 512, h = 128, bg = '#ebe7da', fg = '#1e2a3a', border = '#1e2a3a', font = 'bold 54px Arial', glow = false, bw = 0.025, ba = 0.85, frame = 0 } = {}) {
  const c = canvas(w, h), g = c.getContext('2d'), R = lrng(w * 7 + h * 13 + lines.length);
  const fam = f => f.replace(/"?Arial Narrow"?,\s*/, '').replace(/Arial(, sans-serif)?/, '"DIN Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(0,0,0,.10)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
  if (frame) { const f = h * frame;   // r3：完整金属牌框（连续实线；原内缩深色细框 + 边缘污点远看断成虚线）
    g.lineWidth = f; g.strokeStyle = '#8e908b'; g.strokeRect(f / 2, f / 2, w - f, h - f);
    g.lineWidth = Math.max(2, h * 0.012); g.strokeStyle = 'rgba(255,255,255,.45)'; g.strokeRect(1.5, 1.5, w - 3, h - 3);
    g.strokeStyle = 'rgba(25,25,22,.55)'; g.strokeRect(f, f, w - 2 * f, h - 2 * f); }
  if (border && !frame) { g.strokeStyle = border; g.globalAlpha = ba; g.lineWidth = Math.max(2, h * bw); const k = h * 0.09; g.strokeRect(k, k, w - 2 * k, h - 2 * k); g.globalAlpha = 1; }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = Math.round(h * 0.03) + 'px';
  lines.forEach((ln, i) => { const y = h * (i + 0.5) / lines.length + (ln.dy || 0); g.font = fam(ln.font || font);
    const k = Math.min(1, w * 0.86 / Math.max(1, g.measureText(ln.text).width));   // 太长就横向压窄（不溢出铭牌）
    g.save(); g.translate(w / 2, y); g.scale(k, 1);
    if (glow) { g.shadowColor = fg; g.shadowBlur = 14; g.fillStyle = fg; g.fillText(ln.text, 0, 0); }
    else { g.fillStyle = 'rgba(255,255,255,.35)'; g.fillText(ln.text, 0, 1.5); g.fillStyle = fg; g.fillText(ln.text, 0, 0); }
    g.restore(); });
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  for (const [x, y] of [[h * 0.2, h * 0.2], [w - h * 0.2, h * 0.2], [h * 0.2, h * 0.8], [w - h * 0.2, h * 0.8]]) { if (border === null) break; const rr = h * 0.045; g.fillStyle = '#8d8f8c'; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill(); g.strokeStyle = '#3a3b3a'; g.lineWidth = Math.max(1, rr * 0.3); g.beginPath(); g.moveTo(x - rr, y); g.lineTo(x + rr, y); g.stroke(); }
  if (!frame) for (let i = 0; i < 60; i++) { const e = R() * 4 | 0, u = R(), v = R() * 4; const [x, y] = e === 0 ? [u * w, v] : e === 1 ? [u * w, h - v] : e === 2 ? [v, u * h] : [w - v, u * h]; g.fillStyle = `rgba(70,62,48,${0.15 + R() * 0.25})`; g.fillRect(x, y, 1 + R() * 3, 1 + R() * 2); }
  grime(g, w, h, 0.06, R);
  rndBurn(104);                                               // 旧版 signTexture 里 grime 用掉 26×4 次模块 rnd；铭牌改用私有 R 后要补上，否则后面布草堆尺寸漂移 → 光照贴图哈希变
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
// 接触阴影：贴地（或贴桌面）的一片软黑斑，补阴影贴图分辨率不够、桌椅柜子像飘着的问题
let _blobTex = null;
const _blobMats = new Map();
function blobTexture() {
  if (_blobTex) return _blobTex;
  const N = 128, c = canvas(N), g = c.getContext('2d'), img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1, d = Math.pow(u ** 4 + v ** 4, 0.25);
    const a = 1 - Math.min(1, Math.max(0, (d - 0.3) / 0.7)), i = (y * N + x) * 4;
    img.data[i + 3] = 255 * a * a * (3 - 2 * a);
  }
  g.putImageData(img, 0, 0);
  return (_blobTex = new THREE.CanvasTexture(c));
}
export function blobMaterial(opacity = 0.5) {
  const key = opacity.toFixed(2);
  if (!_blobMats.has(key)) _blobMats.set(key, new THREE.MeshBasicMaterial({ color: 0x000000, map: blobTexture(), transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  return _blobMats.get(key);
}
export function contactBlob(parent, w, d, x = 0, y = 0.003, z = 0, opacity = 0.5) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), blobMaterial(opacity));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 1;
  m.castShadow = false; m.receiveShadow = false; m.userData.dyn = true; m.userData.blob = true;
  parent.add(m); return m;
}
// 墙面环境光遮蔽：贴地 / 贴天花 / 阴角变暗（阴角坐标在 buildPrologueSet 末尾从墙段算出来）
const AO_N = 40;
export function roomAO(mat, stage, H = 3) {
  if (!stage.aoC) stage.aoC = { value: Array.from({ length: AO_N }, () => new THREE.Vector2(1e4, 1e4)) };
  const uC = stage.aoC, uH = { value: H };
  mat.onBeforeCompile = sh => {
    sh.uniforms.uAOC = uC; sh.uniforms.uAOH = uH;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAOP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvAOP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAOP; uniform vec2 uAOC[${AO_N}]; uniform float uAOH;`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        { float dC = 1e4; for (int i = 0; i < ${AO_N}; i++) dC = min(dC, distance(vAOP.xz, uAOC[i]));
          float ao = mix(0.5, 1., smoothstep(0.0, 0.55, vAOP.y)) * mix(0.62, 1., smoothstep(0.0, 0.4, uAOH - vAOP.y)) * mix(0.5, 1., smoothstep(0.05, 0.85, dC));
          reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao; reflectedLight.directDiffuse *= mix(1., ao, 0.55); }`);
  };
  mat.customProgramCacheKey = () => 'roomAO2';
  return mat;
}
// 灯盘的抛物面格栅：4×8 小格，合成一个几何体（每个灯盘只多一个 mesh）
let _louvG = null;
function louverGeometry() {
  if (_louvG) return _louvG;
  const parts = [];
  for (const x of [-0.14, 0, 0.14]) parts.push(new THREE.BoxGeometry(0.006, 0.036, 1.16).translate(x, 0, 0));
  for (let i = 1; i < 8; i++) parts.push(new THREE.BoxGeometry(0.56, 0.036, 0.006).translate(0, 0, -0.58 + i * 0.145));
  const P = [], Nn = [], U = [];
  for (const p of parts) { const q = p.toNonIndexed(); P.push(...q.attributes.position.array); Nn.push(...q.attributes.normal.array); U.push(...q.attributes.uv.array); }
  _louvG = new THREE.BufferGeometry();
  _louvG.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  _louvG.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  _louvG.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return _louvG;
}
// 灯盘发光面：每一格中间亮、往格栅边上衰减，灯管两头稍暗（不再是一整块过曝的白）
function trofferLensTexture() {
  const W = 64, Hh = 128, c = canvas(W, Hh), g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, Hh);
  const cw = W / 4, ch = Hh / 8;
  for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) {
    const cx = (i + 0.5) * cw, cy = (j + 0.5) * ch, gr = g.createRadialGradient(cx, cy, 0, cx, cy, ch * 0.62);
    const e = 0.56 + 0.14 * Math.sin((j + 0.5) / 8 * Math.PI);          // r3：峰值 0.84→0.70（线性 0.674→0.448；运行时 emissive≈3.23 → 灯心约 2.18→1.45），prologue.js 每帧覆盖 emissiveIntensity，只能在贴图压          // 峰值 1.0→0.84，格子边缘 0.45→0.28：不再一整块过曝
    gr.addColorStop(0, `rgba(255,255,255,${e})`); gr.addColorStop(0.5, `rgba(200,200,200,${e * 0.5})`); gr.addColorStop(1, `rgba(90,90,90,${e * 0.22})`);
    g.fillStyle = gr; g.fillRect(i * cw + 2, j * ch + 2, cw - 4, ch - 4);   // r3：格缝 2→4 px，格栅对比更清楚
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 观察玻璃（单向镜那种）：平面反射渲染到 1/3 分辨率的贴图，按菲涅尔和玻璃后面的暗度混合
export function makeReflectiveGlass(renderer, w, h) {
  const size = new THREE.Vector2(); renderer.getDrawingBufferSize(size);
  const rt = new THREE.WebGLRenderTarget(Math.max(256, (size.x / 3) | 0), Math.max(144, (size.y / 3) | 0), { type: THREE.HalfFloatType });
  const textureMatrix = new THREE.Matrix4();
  const mat = new THREE.ShaderMaterial({
    uniforms: { tRefl: { value: rt.texture }, textureMatrix: { value: textureMatrix }, uK: { value: 0.30 } },   // 0.46→0.30：倒影淡一点，后面控制室看得清
    vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; varying vec3 vN; void main(){ vUv = textureMatrix * vec4(position,1.); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform sampler2D tRefl; uniform float uK; varying vec4 vUv; varying vec3 vW; varying vec3 vN;
      void main(){ vec3 v = normalize(cameraPosition - vW); float f = 0.06 + 0.94 * pow(1. - abs(dot(v, vN)), 5.);
        vec3 r = texture2D(tRefl, vUv.xy / vUv.w).rgb;
        // 擦干净的玻璃：去掉以前的污痕调制（smudge）和整片灰雾
        float lum = dot(r, vec3(0.299, 0.587, 0.114));
        // 倒影里的亮处（灯盘、红光、白大褂）再抬一档 = 玻璃上看得见的高光
        vec3 hi = r * smoothstep(0.22, 0.9, lum) * 0.6;
        // 斜射高光带：一宽一窄两道干净的亮带（窄、边缘利落，不是雾状拖痕），倒影再暗也认得出这是玻璃
        float s = vW.x * 0.85 + vW.y * 1.35;
        float streak = 0.32 * pow(max(0., sin(s * 1.3 + 0.6)), 60.) + 0.16 * pow(max(0., sin(s * 1.3 + 0.95)), 220.);
        float k = uK + f * 0.7;
        vec3 col = r * k * (1. + streak * 1.2) + hi + vec3(0.05, 0.055, 0.058) * streak;
        // 预乘输出：倒影直接叠加；a 只决定后面控制室被压暗多少（0.06 起：正看几乎透明）
        float a = clamp(0.06 + f * 0.45 + uK * 0.12 + streak * 0.05, 0., 0.75);
        gl_FragColor = vec4(col, a); }`,
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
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
    if (!opts.y0 && !opts.mat) (this.wallSegs || (this.wallSegs = [])).push([x0, z0, x1, z1]);   // 给墙角 AO 用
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
      // 踢脚线（深色橡胶）+ 腰线压条：凸出墙面一点，接缝处有实在的明暗
      const strip = (hh, yy, dt, mat) => { const b = new THREE.Mesh(new THREE.BoxGeometry(len, hh, t + dt), mat); b.position.set(m.position.x, yy, m.position.z); b.rotation.y = m.rotation.y; b.receiveShadow = true; b.userData.prop = true; this.scene.add(b); return b; };   // prop：不进光照贴图图集（加进去会让图集重排、旧 lightmap 哈希对不上），吃实时灯
      strip(0.1, 0.05, 0.05, this.mats.baseboard || this.mats.black);
      strip(0.035, 1.05, 0.045, this.mats.rail || this.mats.darkSteel);
      if (this.labTrim) {   // 序章专用（其他关卡不开）：腰线顶上一道更宽的浅色压条接住顶光 + 踢脚线顶唇，墙裙到白墙有层次地过渡
        strip(0.01, 1.0725, 0.06, this.mats.railCap || this.mats.rail);
        strip(0.008, 0.104, 0.056, this.mats.baseCap || this.mats.baseboard);
      }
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
    // A线：原来只有闪烁那盏 clone，其余共用 M.tube；prologue.js 每帧逐灯写 emissiveIntensity，共用材质互相覆盖（power 差异失效、最后一盏定全场）→ 一律 clone
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 1.16), (opts.mat || this.mats.tube).clone());
    lens.rotation.x = Math.PI / 2; lens.position.y = -0.027;
    g.add(lens);
    // 抛物面格栅：挡掉一部分直射，斜着看不刺眼
    const louv = new THREE.Mesh(louverGeometry(), this.mats.louver || this.mats.metalLight); louv.position.y = -0.046; louv.userData.prop = true; g.add(louv);   // 同上：格栅不进图集
    // 序章专用：灯盘周围天花上一圈很淡的光晕（灯盘 → 格栅 → 天花被照亮的三层亮度），闪烁的那盏不加
    if (this.labTrim && !opts.flicker) {
      if (!Stage._haloTex) { const c = canvas(128), q = c.getContext('2d'); const gr = q.createRadialGradient(64, 64, 6, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = gr; q.fillRect(0, 0, 128, 128); Stage._haloTex = new THREE.CanvasTexture(c); }
      const hm = new THREE.MeshBasicMaterial({ map: Stage._haloTex, color: opts.color || 0xe3efe6, transparent: true, opacity: 0.045 * Math.min(1, opts.power ?? 1), blending: THREE.AdditiveBlending, depthWrite: false });   // A线：天花灯过曝，光晕系数 0.07→0.045
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.1), hm); halo.rotation.x = Math.PI / 2; halo.position.y = 0.0185; halo.renderOrder = 1; halo.userData.prop = true; g.add(halo);
    }
    this.scene.add(g);
    const f = { pos: new THREE.Vector3(x, y - 0.45, z), color: opts.color || 0xe3efe6, power: opts.power ?? 1, lens, flicker: !!opts.flicker, zone: opts.zone || '' };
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
  const wt = wallTextures(true), ft = floorTextures(true), ct = concreteTextures(), ct2 = concreteTextures([150, 148, 140]);
  const M = S.mats;
  M.wall = new THREE.MeshStandardMaterial({ map: wt.map, normalMap: wt.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.74 });   // 蛋壳光乳胶漆
  M.wainscot = new THREE.MeshStandardMaterial({ map: wainscotTexture(true), roughness: 0.55 });
  ft.map.repeat.set(1 / 2.4, 1 / 2.4); ft.roughnessMap.repeat.copy(ft.map.repeat);
  M.floor = new THREE.MeshStandardMaterial({ map: ft.map, roughnessMap: ft.roughnessMap, roughness: 1, metalness: 0, envMapIntensity: 1.5 });   // r2：1.25→1.5，蜡面划痕 / 灯盘倒影回来一点
  const ceil = ceilingTexture(); ceil.repeat.set(1 / 2.4, 1 / 2.4);   // 一张图 4×4 块板
  M.ceiling = new THREE.MeshStandardMaterial({ map: ceil, roughness: 0.95 });
  const tubeTex = trofferLensTexture();
  M.tube = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xe8f2e4, emissiveMap: tubeTex, emissiveIntensity: 2.1, roughness: 0.4 });
  M.tubeDim = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xe8f2e4, emissiveMap: tubeTex, emissiveIntensity: 1.0 });
  M.metalLight = new THREE.MeshStandardMaterial({ color: 0xcfd2cc, roughness: 0.45, metalness: 0.6 });
  M.louver = new THREE.MeshStandardMaterial({ color: 0x9a9e98, roughness: 0.5, metalness: 0.55 });   // r3：格栅比灯框暗一档，和发光格子拉开对比（prop，不进图集）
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
  M.baseboard = new THREE.MeshStandardMaterial({ color: 0x23272a, roughness: 0.55 });
  M.rail = new THREE.MeshStandardMaterial({ color: 0x3c4a45, roughness: 0.45 });
  M.railCap = new THREE.MeshStandardMaterial({ color: 0x6e8279, roughness: 0.4 });
  M.baseCap = new THREE.MeshStandardMaterial({ color: 0x2e3336, roughness: 0.45 });
  S.labTrim = true;
  { const wr = wearTextures(); for (const m of [M.plastic, M.formica]) { m.map = wr.map; m.roughnessMap = wr.rough; } }
  M.formica.map = formicaTexture(); M.formica.color.setHex(0xd4d0c2); M.formica.roughness = 0.34;   // 桌面压暗一档 + 自己的纹理（粗糙度图仍用磨损图）
  roomAO(M.wall, S, 3); roomAO(M.wainscot, S, 3);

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
  // 玻璃密封胶条（黑橡胶，嵌在窗框内沿、玻璃靠试验室一侧）+ 窗台压板：全部是小道具，不进光照贴图图集
  { const pb = (w, h, d, mat, x, y, z) => { const m = S.box(w, h, d, mat, x, y, z, { cast: false, bevel: 0 }); m.userData.prop = true; return m; };
    for (const [x0, x1] of [[-2.085, -0.025], [0.025, 2.085]]) {
      const cx = (x0 + x1) / 2, w = x1 - x0;
      pb(w, 0.012, 0.02, M.rubber, cx, 0.991, -2.49); pb(w, 0.012, 0.02, M.rubber, cx, 2.209, -2.49);
      pb(0.012, 1.218, 0.02, M.rubber, x0 + 0.006, 1.6, -2.49); pb(0.012, 1.218, 0.02, M.rubber, x1 - 0.006, 1.6, -2.49);
    }
    pb(4.3, 0.025, 0.1, M.darkSteel, 0, 0.9625, -2.38);
  }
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
  S.box(1.7, 0.04, 0.95, M.formica, 0, 0.74, 0, { parent: table });   // 烘焙面：倒角保持默认，改了会让光照贴图图集重排（哈希失配）
  M.tableApron = M.tableApron || new THREE.MeshStandardMaterial({ color: 0x5f6461, roughness: 0.45, metalness: 0.5 });   // r2：裙板从深钢 0x3d4140 提亮（只换材质，几何 / 图集不变）
  S.box(1.7, 0.06, 0.95, M.tableApron, 0, 0.7, 0, { parent: table, cast: false });
  for (const [x, z] of [[-0.8, -0.42], [0.8, -0.42], [-0.8, 0.42], [0.8, 0.42]]) S.box(0.04, 0.7, 0.04, M.steel, x, 0.35, z, { parent: table });
  S.solids.push([-0.85, -0.33, 0.85, 0.63]);
  contactBlob(table, 1.95, 1.2, 0, 0.003, 0, 0.42);
  // 桌面铝封边（T 型包边，一圈高光把台面和钢裙板分开）+ 两侧 / 后侧横撑 + 调平脚：小道具，不动上面的烘焙面
  { M.edgeBand = M.edgeBand || new THREE.MeshStandardMaterial({ color: 0xbfc2bc, roughness: 0.36, metalness: 0.35 });   // r2：metalness 0.8 反射暗环境 = 黑框 → 0.35，铝灰
    const pb = (w, h, d, mat, x, y, z) => { const m = S.box(w, h, d, mat, x, y, z, { parent: table, cast: false, bevel: 0 }); m.userData.prop = true; return m; };
    for (const z of [-0.477, 0.477]) pb(1.708, 0.044, 0.004, M.edgeBand, 0, 0.74, z);   // r2：封边厚 9 mm → 4 mm
    for (const x of [-0.852, 0.852]) pb(0.004, 0.044, 0.95, M.edgeBand, x, 0.74, 0);
    for (const x of [-0.8, 0.8]) pb(0.025, 0.025, 0.8, M.steel, x, 0.13, 0);              // 侧横撑
    pb(1.56, 0.025, 0.025, M.steel, 0, 0.13, -0.42);                                     // 后横撑（前面留给坐的人放腿）
    for (const [x, z] of [[-0.8, -0.42], [0.8, -0.42], [-0.8, 0.42], [0.8, 0.42]]) pb(0.05, 0.012, 0.05, M.rubber, x, 0.006, z);   // 调平脚
  }
  // 滑槽：两条钢轨
  for (const z of [-0.07, 0.07]) S.box(1.2, 0.012, 0.012, M.steel, -0.05, 0.766, z, { parent: table, cast: false });
  const whiteLine = S.box(0.02, 0.002, 0.3, M.whiteLine, 0.1, 0.761, 0, { parent: table, cast: false });
  // 滑槽两端的压板座（螺丝固定）+ 槽边的刻度尺：让滑槽像装在桌上的实验装置，不是贴上去的两根黑线
  { const pb = (w, h, d, mat, x, y, z) => { const m = S.box(w, h, d, mat, x, y, z, { parent: table, cast: false }); m.userData.prop = true; return m; };
    for (const x of [-0.665, 0.565]) { pb(0.035, 0.022, 0.2, M.darkSteel, x, 0.771, 0);
      for (const z of [-0.075, 0.075]) { const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.003, 8), M.steel); sc.position.set(x, 0.7835, z); sc.userData.prop = true; table.add(sc); } }
    const rc = canvas(1024, 32), rg = rc.getContext('2d');
    rg.fillStyle = '#e4e0d2'; rg.fillRect(0, 0, 1024, 32); rg.fillStyle = '#26282a';
    for (let i = 0; i <= 120; i++) { const x = 4 + i * (1016 / 120), L = i % 10 ? (i % 5 ? 8 : 13) : 18; rg.fillRect(x - 0.6, 0, 1.2, L); if (!(i % 10)) { rg.font = 'bold 10px "Courier New", monospace'; rg.textAlign = 'center'; rg.fillText(String(i), x, 29); } }
    grime(rg, 1024, 32, 0.05, lrng(3301));
    const ruler = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.028), new THREE.MeshStandardMaterial({ map: tex(rc), roughness: 0.55 }));
    ruler.rotation.x = -Math.PI / 2; ruler.position.set(-0.05, 0.7604, 0.115); ruler.userData.prop = true; ruler.receiveShadow = true; table.add(ruler);
  }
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
  //   70 年代钢管椅：塑料座板（大倒角接高光）压在深色钢底板上（两层），靠背微后仰、由两根钢管立柱托着；
  //   圆管椅腿 + 侧向 / 后向横撑 + 橡胶脚垫。椅子整组是 dyn，不进光照贴图
  // r2：座板不再用 M.plastic（灯下惨白）→ 暖灰 0xa69e8b；靠背改浅色塑料壳（微弧 + 顶沿高光唇边），去掉深色大衬板
  M.chairSeat = M.chairSeat || new THREE.MeshStandardMaterial({ color: 0xa69e8b, roughness: 0.48, map: M.plastic.map, roughnessMap: M.plastic.roughnessMap });
  M.chairShell = M.chairShell || new THREE.MeshStandardMaterial({ color: 0xd3cbb7, roughness: 0.38, map: M.plastic.map });
  M.chairLip = M.chairLip || new THREE.MeshStandardMaterial({ color: 0xe4dece, roughness: 0.22 });
  S.box(0.44, 0.032, 0.42, M.chairSeat, 0, 0.454, 0, { parent: chair, bevel: 0.014 });            // 座板，顶面 0.47
  S.box(0.40, 0.018, 0.38, M.darkSteel, 0, 0.429, 0, { parent: chair, bevel: 0.006 });          // 钢底板
  { const back = new THREE.Group(); back.position.set(0, 0.77, 0.215); back.rotation.x = 0.1; chair.add(back);
    const bend = x => -((x / 0.21) ** 2) * 0.02;                                                    // 两侧往坐的人那边包 2 cm
    const sg = new THREE.BoxGeometry(0.42, 0.26, 0.022, 12, 1, 1), P = sg.attributes.position;
    for (let i = 0; i < P.count; i++) P.setZ(i, P.getZ(i) + bend(P.getX(i)));
    sg.computeVertexNormals();
    const shell = new THREE.Mesh(sg, M.chairShell); shell.castShadow = shell.receiveShadow = true; back.add(shell);   // 靠背：浅色塑料壳
    const pts = []; for (let i = 0; i <= 8; i++) { const x = -0.21 + i * 0.0525; pts.push(new THREE.Vector3(x, 0.13, bend(x))); }
    const lip = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0085, 8), M.chairLip); lip.castShadow = true; back.add(lip);   // 顶沿圆唇：接一道高光
  }
  S.box(0.30, 0.035, 0.008, M.steel, 0, 0.7, 0.232, { parent: chair, bevel: 0.002 }).rotation.x = 0.1;   // 靠背下沿的钢托条（代替原来的深色大衬板）
  contactBlob(chair, 0.62, 0.58, 0, 0.003, 0, 0.5);
  { const tube = (r, len, mat, x, y, z, ax = 'y', tilt = 0) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat); m.position.set(x, y, z);
      if (ax === 'x') m.rotation.z = Math.PI / 2; else if (ax === 'z') m.rotation.x = Math.PI / 2; else m.rotation.x = tilt;
      m.castShadow = true; m.receiveShadow = true; chair.add(m); return m; };
    for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) { tube(0.0115, 0.42, M.steel, x, 0.21, z); tube(0.014, 0.014, M.rubber, x, 0.007, z); }
    for (const x of [-0.2, 0.2]) tube(0.008, 0.36, M.steel, x, 0.15, 0, 'z');                  // 侧横撑
    tube(0.008, 0.4, M.steel, 0, 0.12, 0.18, 'x');                                              // 后横撑
    for (const x of [-0.19, 0.19]) tube(0.011, 0.42, M.steel, x, 0.65, 0.222, 'y', 0.1);       // 靠背立柱
  }
  // 布伦纳那边的脑电仪推车：米色机箱 + 弧面 CRT + 一束线缆垂到地上
  const PM = labifyProps(propMaterials()), leds0 = [];   // 序章专用：面板标签 / VU 表 / 指示灯分档 / CRT 后壳（act1 不调用）
  const eegCart = new THREE.Group(); eegCart.position.set(-2.3, 0, 0.9); scene.add(eegCart);
  S.box(0.6, 0.06, 0.5, M.steel, 0, 0.1, 0, { parent: eegCart });
  S.box(0.58, 0.72, 0.46, PM.beige, 0, 0.5, 0, { parent: eegCart, solid: false, bevel: 0.03 });
  { const _p = rackPanel(PM, 0.56, 0.2, 'knobs'); _p.position.set(0, 0.72, 0.232); eegCart.add(_p); }
  { const _p = rackPanel(PM, 0.56, 0.16, 'meters'); _p.position.set(0, 0.48, 0.232); eegCart.add(_p); }
  for (const [x, z] of [[-0.26, -0.21], [0.26, -0.21], [-0.26, 0.21], [0.26, 0.21]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), M.rubber); w.rotation.z = Math.PI / 2; w.position.set(x, 0.035, z); eegCart.add(w); }
  S.solids.push([-2.6, 0.65, -2.0, 1.15]);
  contactBlob(eegCart, 0.82, 0.72, 0, 0.003, 0, 0.55);
  const eeg = makeCRT('eeg');
  const eegMon = crtMonitor(PM, new THREE.MeshBasicMaterial({ map: eeg.tex, toneMapped: false }), { w: 0.46, h: 0.38, d: 0.42 });
  eegMon.position.set(0, 0.86, 0.02); eegCart.add(eegMon);
  eegCart.rotation.y = 0.9;
  eegCart.updateMatrixWorld(true);
  // 电极线：推车侧面垂下来，绕到椅子后腿
  for (let k = 0; k < 3; k++) cable(scene, PM, eegCart.localToWorld(V3(0.29, 0.62 - k * 0.05, 0.1 - k * 0.04)), V3(-0.25 + k * 0.05, 0.02, 1.05 + k * 0.06), 0.35, [PM.cable, PM.cableG, PM.cableR][k], 0.004);
  // 墙上：挂钟（20:22）、标牌、监控摄像头、喇叭
  const clockMap = clockTextureHD(8, 22);
  const clock = new THREE.Mesh(new THREE.CircleGeometry(0.17, 32), new THREE.MeshStandardMaterial({ map: clockMap, roughness: 0.4 }));
  clock.position.set(-2.88, 2.35, -0.6); clock.rotation.y = Math.PI / 2; scene.add(clock);   // 旧的 0.17 m 表盘（烘焙面，尺寸不能改）：藏在下面的新表壳里
  // 新挂钟：Ø 0.40 m 表壳（黑色胶木圈 + 前唇）、高清表盘、一层很淡的玻璃罩；都是小道具，不进图集
  { const cg = new THREE.Group(); cg.position.set(-2.9, 2.35, -0.6); cg.rotation.y = Math.PI / 2; scene.add(cg);
    const bez = new THREE.MeshStandardMaterial({ color: 0x1d1e1f, roughness: 0.35, metalness: 0.1 });
    const mk = (geo, mat, z, o = {}) => { const m = new THREE.Mesh(geo, mat); m.position.z = z; m.userData.prop = true; m.castShadow = !!o.cast; m.receiveShadow = true; if (o.rx) m.rotation.x = o.rx; if (o.ro) m.renderOrder = o.ro; cg.add(m); return m; };
    mk(new THREE.CylinderGeometry(0.205, 0.2, 0.045, 48, 1, true), bez, 0.0225, { rx: Math.PI / 2, cast: true });
    mk(new THREE.TorusGeometry(0.2, 0.009, 8, 48), bez, 0.044);
    mk(new THREE.CircleGeometry(0.197, 48), new THREE.MeshStandardMaterial({ map: clockMap, roughness: 0.55 }), 0.033);
    mk(new THREE.CircleGeometry(0.197, 48), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, roughness: 0.05, envMapIntensity: 1.5, depthWrite: false }), 0.041, { ro: 2 });
  }
  // 标牌：刻字塑料铭牌 + 后面一块深色底板（露出一圈厚度）
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.22), new THREE.MeshStandardMaterial({ map: plaqueTexture([{ text: 'TEST ROOM 3' }], { w: 1024, h: 250, font: 'bold 120px Arial', bw: 0.055, ba: 0.45, frame: 0.07 }), roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  sign.position.set(-2.89, 2.0, 1.4); sign.rotation.y = Math.PI / 2; scene.add(sign);   // 必须留在 -2.89：挪 4 mm 会改 chart 取整 → 图集哈希变（r1 的 -2.886 就是 stale 原因之一）
  { M.signBack = M.signBack || new THREE.MeshStandardMaterial({ color: 0x8f918b, roughness: 0.45, metalness: 0.55 });   // 铝色底板（不再是深色细边，远看不会断成黑线）
    const m = S.box(0.004, 0.23, 0.91, M.signBack, -2.8935, 2.0, 1.4, { cast: false, bevel: 0 }); m.userData.prop = true; }
  // 墙上的实验室细节（适量）：门边的电灯开关、墙裙上两个插座、西墙顶上一根镀锌穿线管 + 管卡 + 一段下到接线盒的立管
  { M.plate = M.plate || new THREE.MeshStandardMaterial({ color: 0xd8d0bc, roughness: 0.42 });
    M.conduit = M.conduit || new THREE.MeshStandardMaterial({ color: 0x46524a, roughness: 0.75, metalness: 0.1 });   // r3：深灰绿、贴墙刷漆（原 0xbdbaa9 在暗场里是一条亮白折线）   // r2：和墙一起刷过漆的穿线管（不再是亮镀锌线）
    const pb = (w, h, d, mat, x, y, z, o = {}) => { const m = S.box(w, h, d, mat, x, y, z, { cast: !!o.cast, bevel: o.bevel ?? 0 }); m.userData.prop = true; return m; };
    const tube = (len, r, mat, x, y, z, ax) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat); m.position.set(x, y, z); if (ax === 'z') m.rotation.x = Math.PI / 2; m.castShadow = true; m.receiveShadow = true; m.userData.prop = true; scene.add(m); return m; };
    // 开关（东墙内面 x = 2.9，门锁那一侧）
    pb(0.006, 0.115, 0.07, M.plate, 2.897, 1.25, 1.65, { bevel: 0.0025 });
    pb(0.012, 0.022, 0.01, M.plate, 2.889, 1.258, 1.65, { bevel: 0.002 }).rotation.z = -0.25;
    // 插座：西墙 / 南墙墙裙上（墙裙面比墙面凸 1 cm）
    const outlet = (x, z, alongZ) => {
      const W = alongZ ? [0.006, 0.115, 0.07] : [0.07, 0.115, 0.006];
      pb(...W, M.plate, x, 0.38, z, { bevel: 0.0025 });
      for (const dy of [-0.024, 0.024]) {
        const F = alongZ ? [0.005, 0.034, 0.038] : [0.038, 0.034, 0.005], o = alongZ ? [Math.sign(-x) * 0.003, 0] : [0, -Math.sign(z) * 0.003];
        pb(...F, M.plastic, x + o[0], 0.38 + dy, z + o[1], { bevel: 0.002 });
        for (const s of [-0.007, 0.007]) { const L = alongZ ? [0.004, 0.012, 0.003] : [0.003, 0.012, 0.004]; pb(...L, M.black, x + o[0] * 1.9 + (alongZ ? 0 : s), 0.383 + dy, z + o[1] * 1.9 + (alongZ ? s : 0)); }
      }
    };
    outlet(-2.887, -1.6, true); outlet(1.3, 2.387, false);
    // 穿线管：西墙内面 x = -2.9，y = 2.78 横走；z = 0.3 处一段立管下到接线盒
    // r2：管径 22 → 14 mm、贴墙（外皮离墙 1.5 mm）、横段 4.7 m → 1.5 m（z −1.2…0.3），左端拐上吊顶；只留管卡 2 个
    tube(1.5, 0.0045, M.conduit, -2.8945, 2.78, -0.45, 'z');
    for (const z of [-1.0, -0.3]) pb(0.011, 0.016, 0.012, M.conduit, -2.8945, 2.78, z);
    tube(1.2, 0.0045, M.conduit, -2.8945, 2.17, 0.3);
    tube(0.22, 0.0045, M.conduit, -2.8945, 2.89, -1.2);
    for (const z of [0.3, -1.2]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 10, 8), M.conduit); e.position.set(-2.8945, 2.78, z); e.userData.prop = true; scene.add(e); }
    pb(0.05, 0.11, 0.11, M.metalLight, -2.875, 1.52, 0.3, { cast: true, bevel: 0.004 });
    for (const [dy, dz] of [[-0.04, -0.04], [0.04, 0.04]]) pb(0.004, 0.008, 0.008, M.steel, -2.849, 1.52 + dy, 0.3 + dz);
  }
  const cam = new THREE.Group(); cam.position.set(2.75, 2.8, 2.25); scene.add(cam);
  S.box(0.12, 0.12, 0.28, M.plastic, 0, 0, 0, { parent: cam }).rotation.set(-0.5, 0.75, 0);
  const camLed = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2010, toneMapped: false }));
  camLed.position.set(-0.08, -0.05, -0.1); cam.add(camLed);
  S.box(0.3, 0.3, 0.06, M.metalLight, -1.6, 2.7, 2.42, { cast: false });                       // 喇叭
  S.troffer(-0.8, 0.2, H - 0.02, 0, { zone: 'test' });
  S.troffer(0.9, 0.2, H - 0.02, 0, { zone: 'test', power: 0.9 });

  // ---- 控制室（玻璃后，暗）：长控制台、CRT、开盘录音机、示波器、技师座位
  const consoleG = new THREE.Group(); consoleG.position.set(0, 0, -3.25); scene.add(consoleG);
  S.box(5, 0.82, 0.7, M.woodVeneer, 0, 0.41, 0, { parent: consoleG, bevel: 0.02 });
  S.box(5, 0.04, 0.75, M.darkSteel, 0, 0.84, 0, { parent: consoleG, bevel: 0.012 });
  contactBlob(consoleG, 5.3, 1.05, 0, 0.003, 0, 0.5);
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
  S.box(0.36, 0.26, 0.3, M.darkSteel, 2.1, 0.99, -3.3);   // 烘焙面：同上
  contactBlob(scene, 0.44, 0.38, 2.1, 0.862, -3.3, 0.5);
  for (let i = 0; i < 14; i++) S.box(0.025, 0.02, 0.025, M.black, -2.2 + i * 0.12, 0.865, -3.0, { cast: false });
  // 技师的椅子 + 夹板
  S.box(0.45, 0.05, 0.45, M.black, 0.9, 0.46, -4.25);   // 烘焙面：同上
  contactBlob(scene, 0.6, 0.6, 0.9, 0.003, -4.25, 0.45);
  S.box(0.3, 0.005, 0.4, M.plastic, 1.2, 0.865, -3.05, { cast: false });
  S.troffer(0, -4.3, H - 0.02, 0, { zone: 'control', power: 0.45, mat: M.tubeDim, color: 0xd7e0f0 });
  // 控制室的门（北墙）：只是摆设
  S.box(1.0, 2.1, 0.08, M.door, 2.0, 1.05, -5.93, { cast: false });
  // 北墙一排机柜：开盘磁带机、旋钮面板、跳线盘、指示灯（隔着观察玻璃能看到）
  const leds = leds0;
  for (let i = 0; i < 5; i++) {
    const x = -2.4 + i * 0.75; if (Math.abs(x - 2.0) < 0.55) continue;
    const cab = new THREE.Group(); cab.position.set(x, 0, -5.6); cab.userData.cab = true; scene.add(cab);
    S.box(0.7, 2.0, 0.6, i % 2 ? PM.beige : PM.beigeDark, 0, 1.0, 0, { parent: cab, bevel: 0.03 });
    S.box(0.72, 0.06, 0.62, M.darkSteel, 0, 2.03, 0, { parent: cab, bevel: 0.02 });
    S.box(0.72, 0.08, 0.62, M.black, 0, 0.04, 0, { parent: cab, bevel: 0.02 });
    contactBlob(cab, 0.95, 0.85, 0, 0.003, 0.04, 0.6);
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
  const obsSign = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.2), new THREE.MeshStandardMaterial({ map: plaqueTexture([{ text: 'OBSERVATION · 011' }], { w: 512, h: 128, font: 'bold 46px Arial' }), roughness: 0.6 }));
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
  const corSign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.28), new THREE.MeshStandardMaterial({ map: plaqueTexture([{ text: 'LEVEL 1  ·  AUTHORIZED PERSONNEL ONLY' }], { w: 1024, h: 200, bg: '#f2efe4', fg: '#7a1411', font: 'bold 64px Arial' }), roughness: 0.6 }));
  corSign.position.set(7.4, 2.15, -0.29); scene.add(corSign);
  // 楼梯间的门（布伦纳从这里下楼去看警报）
  S.box(1.0, 2.1, 0.08, M.door, 7.0, 1.05, -0.31, { cast: false });
  const stairSign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.24), new THREE.MeshStandardMaterial({ map: plaqueTexture([{ text: 'STAIRWELL B', font: 'bold 50px Arial' }, { text: 'LEVELS B1 - B3', font: '34px Arial' }], { w: 512, h: 140 }), roughness: 0.6 }));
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
  // bugfix1：真模型到了就把场景里所有程序化白车（主车 + 已克隆的伏击车）换掉；之后再克隆的直接是真模型
  const vanSwap = VAN83.then(src => { if (!src) return; const roots = []; scene.traverse(o => { if (o.name === 'vanBodyProc' && o.parent) roots.push(o.parent); }); for (const r of roots) swapVan83(r, src); }).catch(e => console.warn('van-1983 swap failed', e));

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
  const dust = new THREE.Points(dG, new THREE.PointsMaterial({ map: dustTex, color: 0xc9d2cb, size: 0.012, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }));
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
    swayTick();   // batch2：风摆时间（每帧都调，LOD 下面 1 m 才重分）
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
  const treeFiles = ['elm_medium', 'oak_medium', 'oak_young', 'shrub_bush'];
  S.ready = Promise.all(treeFiles.map(f => loader.loadAsync(`./assets/trees/${f}.glb`).then(g => [f, g]).catch(() => [f, null]))).then(list => {
    const spots = { elm_medium: [], oak_medium: [], oak_young: [], shrub_bush: [] };
    for (let i = 0; i < 130; i++) {
      const x = -14 + rnd() * 62, z = 31.5 + rnd() * 16;
      if (Math.abs(x - 18) < 2.6 && z < 34) continue;                     // 网片外留出落脚
      if (Math.abs(x - (18 + (z - 31) / 17 * 2)) < 2.4) continue;          // 从网片到涵洞的下坡路留空
      if (Math.abs(x - CUL.x) < 4 && z > 41) continue;                    // 涵洞口
      const k = rnd(); const f = k < 0.4 ? 'elm_medium' : k < 0.65 ? 'oak_medium' : k < 0.85 ? 'oak_young' : 'shrub_bush';
      // 00H 伏击：她站在半坡（20, 36）往公路看，车停在 x 13–28。坡下这片扇形里只留矮灌木，高树会把车整个挡住
      if (f !== 'shrub_bush' && z > 35 && Math.abs(x - 20) < 3 + (z - 35) * 0.95) { rnd(); rnd(); continue; }
      spots[f].push([x, z, rnd() * TAU, f === 'shrub_bush' ? 0.8 + rnd() : f === 'oak_young' ? 6 + rnd() * 5 : 9 + rnd() * 9]);
    }
    // 围栏内侧也有几棵，挡住远景
    for (let i = 0; i < 16; i++) { let x = -20 + rnd() * 70; if (Math.abs(x - 18) < 3.2) x += x < 18 ? -3.2 : 3.2; if (Math.abs(x - 13) < 2.6) x += 3; spots.oak_medium.push([x, 24.5 + rnd() * 4, rnd() * TAU, 11 + rnd() * 8]); }   // 留出走向网片的路
    // 外围远景林：一圈雾里的树剪影（离镜头远的自动换替身面片，很便宜），把服务区和树坡围在林子中间
    { let sd = 9173; const r2 = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 1100; i++) {
        const x = -110 + r2() * 260, z = 12 + r2() * 150;
        if (x > -18 && x < 52 && z < 49) continue;              // 原有场地、围栏、树坡
        if (z > 45 && z < 59 && x > -45 && x < 85) continue;    // 公路路堤和沟（路的两头被林子挡住）
        if (z < 24 && x > -32 && x < 62) continue;              // 楼前服务车道
        if (Math.hypot(x - 18, z - 30) > 125) continue;
        const k = r2(); const f = k < 0.42 ? 'elm_medium' : k < 0.72 ? 'oak_medium' : k < 0.88 ? 'oak_young' : 'shrub_bush';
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
        addSway(mat, { flutter: mat.alphaTest > 0 ? 0.0015 : 0 });   // batch2：树干 + 树叶同一套主摆，叶片再细抖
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
      addSway(imat);   // batch2：远处替身面片也跟着摆（不抖）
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
  // 阴角：墙段端点落在另一段（不平行的）墙上 → 一个墙角，喂给墙面 AO
  { const segs = S.wallSegs || [], out = [];
    for (const a of segs) for (const [px, pz] of [[a[0], a[1]], [a[2], a[3]]]) for (const b of segs) {
      if (a === b) continue;
      const bx = b[2] - b[0], bz = b[3] - b[1], L2 = bx * bx + bz * bz, ax = a[2] - a[0], az = a[3] - a[1];
      if (!L2 || Math.abs(ax * bz - az * bx) / Math.sqrt(L2 * (ax * ax + az * az)) < 0.5) continue;
      const t = Math.max(0, Math.min(1, ((px - b[0]) * bx + (pz - b[1]) * bz) / L2));
      if (Math.hypot(b[0] + bx * t - px, b[1] + bz * t - pz) > 0.06) continue;
      if (!out.some(([x, z]) => Math.hypot(x - px, z - pz) < 0.1)) out.push([px, pz]);
    }
    out.sort((p, q) => Math.hypot(p[0], p[1] + 1.5) - Math.hypot(q[0], q[1] + 1.5));   // 试验室 / 控制室优先
    if (S.aoC) out.slice(0, S.aoC.value.length).forEach(([x, z], i) => S.aoC.value[i].set(x, z));
  }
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
    M, ready: Promise.all([S.ready, vanSwap]).then(r => r[0]), envIn: S.envIn, envOut: S.envOut,
  };
  return handles;
}

// bugfix1：把一辆程序化白车（或它的克隆）换成真模型 van-1983_30k。
//   GLB 实测：单网格，长 0.981 沿 X，车头 +X（x>0.30 车顶降到引擎盖高度、后视镜在 x≈+0.30），底 y=0，x/z 居中；轮子落地点 x≈-0.27 / +0.29、轮距 z ±0.19
//   → 缩放 5.0/0.98 = 5.10（长 5.0 m ≈ 现车 5.04 m；车身宽 2.19 m、高 2.42 m），rotation.y = -π/2 让车头朝 +Z（与 buildVan 一致）
//   轮子烘在单网格里转不了：vanWheel pivot 保留（名字、绕本地 x 转的语义不变，挪到真模型轮心 z +1.48 / -1.38、x ±0.86），程序化轮胎藏掉
//   车灯片（vanHead / vanTail）挪到真车头 / 车尾表面、改成叠加发光（灭时透明）；lightM / tailM 接口不变
const VAN83_S = 5.0 / 0.98;
function swapVan83(root, src) {
  const old = root.getObjectByName('vanBodyProc'); if (!old || old.parent !== root) return;
  let cast = false; old.traverse(o => { if (o.isMesh && o.castShadow) cast = true; });
  root.remove(old);
  const car = src.clone(true); car.name = 'vanBodyGlb'; car.scale.setScalar(VAN83_S); car.rotation.y = -Math.PI / 2;
  car.traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = true; } });
  root.add(car);
  const ZF = 0.4911 * VAN83_S + 0.01, ZR = -0.4903 * VAN83_S - 0.01;
  for (const o of root.children) {
    if (o.name === 'vanWheel') { o.position.set(Math.sign(o.position.x) * 0.86, 0.37, o.position.z > 0 ? 1.48 : -1.38); for (const c of o.children) c.visible = false; }
    else if (o.name === 'vanHead' || o.name === 'vanTail') {
      const hd = o.name === 'vanHead';
      o.position.set(Math.sign(o.position.x) * (hd ? 0.72 : 0.86), hd ? 0.86 : 0.95, hd ? ZF : ZR);
      const m = o.material; m.color.setHex(0); m.transparent = true; m.blending = THREE.AdditiveBlending; m.depthWrite = false; m.needsUpdate = true;
      o.renderOrder = 3; o.castShadow = false;
    }
  }
  if (root.userData && root.userData.front) root.userData.front.set(0, 0.86, ZF + 0.03);
}

// 1980 年代的福特 Econoline 式白色厢式货车：车身 / 前脸 / 车窗 / 轮子 / 车灯
function buildVan(M) {
  const van = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: 0.28, metalness: 0.25, envMapIntensity: 1.3 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x07090b, roughness: 0.05, metalness: 0.5, envMapIntensity: 2 });
  const body = new THREE.Group(); body.name = 'vanBodyProc'; van.add(body);   // bugfix1：程序化车身单独一组，真模型到了整组换掉
  const add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; body.add(o); return o; };
  add(roundedBox(2.0, 1.75, 3.6, 0.07), paint, 0, 1.35, -0.6);                 // 车厢（倒角 7 cm，不再是直角盒子）
  add(roundedBox(2.0, 1.1, 1.5, 0.06), paint, 0, 1.0, 1.85);                   // 车头
  const hood = add(new THREE.BoxGeometry(1.98, 0.6, 1.0), paint, 0, 1.75, 1.6); hood.rotation.x = -0.5;
  add(new THREE.BoxGeometry(1.9, 0.55, 0.05), glassM, 0, 1.85, 2.08).rotation.x = -0.5;
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.5, 0.8), glassM, s * 1.01, 1.8, 1.3);
  add(new THREE.BoxGeometry(2.04, 0.22, 0.15), M.steel, 0, 0.55, 2.62);           // 保险杠
  add(new THREE.BoxGeometry(1.3, 0.35, 0.05), M.darkSteel, 0, 1.0, 2.61);         // 格栅
  const lightM = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xfff2d0, emissiveIntensity: 0 });
  const tailM = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1a0a, emissiveIntensity: 0 });
  const heads = [-0.72, 0.72].map(x => { const o = add(new THREE.CircleGeometry(0.11, 16), lightM, x, 1.02, 2.625); o.name = 'vanHead'; van.add(o); return o; });
  for (const x of [-0.85, 0.85]) { const o = add(new THREE.BoxGeometry(0.15, 0.3, 0.04), tailM, x, 1.0, -2.42); o.name = 'vanTail'; van.add(o); }
  // batch2：每个轮子是一个绕车轴（本地 x）转的 pivot（名字 vanWheel，克隆的伏击车也按名字找得到）；轮胎 / 轮毂盖 / 轮毂螺母都挂在它下面
  const wheels = [];
  for (const [x, z] of [[-0.95, 1.6], [0.95, 1.6], [-0.95, -1.5], [0.95, -1.5]]) {
    const piv = new THREE.Group(); piv.name = 'vanWheel'; piv.position.set(x, 0.38, z); van.add(piv); wheels.push(piv);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.26, 18), M.rubber); w.rotation.z = Math.PI / 2; w.castShadow = true; w.receiveShadow = true; piv.add(w);
  }
  // 序章 r1（未截图验证）：底盘暗块、腰线饰条、后门缝 + 把手、后视镜、轮毂盖 —— 都是货车自己的子物体（van 是 dyn，不进烘焙）
  add(new THREE.BoxGeometry(1.7, 0.18, 4.4), M.rubber, 0, 0.42, 0.1).castShadow = false;
  add(new THREE.BoxGeometry(2.03, 0.05, 5.0), M.darkSteel, 0, 0.95, 0.1);
  add(new THREE.BoxGeometry(0.012, 1.5, 0.01), M.darkSteel, 0, 1.35, -2.405).castShadow = false;
  for (const x of [-0.12, 0.12]) add(new THREE.BoxGeometry(0.12, 0.03, 0.03), M.steel, x, 1.25, -2.415).castShadow = false;
  for (const sx of [-1, 1]) { add(new THREE.BoxGeometry(0.12, 0.025, 0.025), M.steel, sx * 1.05, 1.78, 1.75); add(new THREE.BoxGeometry(0.04, 0.22, 0.14), M.rubber, sx * 1.12, 1.82, 1.75); }
  wheels.forEach((piv, i) => {
    const sx = Math.sign(piv.position.x);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.02, 18), M.steel); h.position.x = sx * 0.135; h.rotation.z = Math.PI / 2; h.receiveShadow = true; piv.add(h);
    // batch2：5 颗轮毂螺母（深色）——光溜溜的圆柱转起来看不出来，有了螺母才读得出轮子在滚
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + i; const n = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.035, 0.035), M.darkSteel); n.position.set(sx * 0.15, Math.sin(a) * 0.1, Math.cos(a) * 0.1); n.rotation.x = a; piv.add(n); }
  });
  van.userData = { lightM, tailM, heads, wheels, front: new THREE.Vector3(0, 1.02, 2.65) };
  return van;
}
