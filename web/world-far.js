// world-far.js — 第一批「远景」：地图边界外的环带（buildTown 场景：m01、m04 / m05，以及复用 buildTown 的后续关卡）
//   数据：world-far-data.js（tools/world/build_far.js 由 USGS 3DEP 高程 + OpenStreetMap 生成，来源写在 FAR.sources 里）
//   内容：起伏的山丘地形（分块，近处 3 m 网格、远处 7.5 m，带裙边）· 交叉面片的远景树（实例化）· 玉米地（实例化）·
//         铁路（路基 + 钢轨 + 枕木实例化 + 沿线电报杆和电线）· 水塔 · 电台塔（红色航空障碍灯，雾里也看得见）
//   原则：
//     · 只放在地图本体 R（地面 x[−30, 230] × z[−250, 60]）外面，主角和 NPC 走不到；禁区（轨迹外扩 5 m）压到的已经在数据里剔掉
//     · 过场（L.inCine / L.skipping）期间整组隐藏：在场景 onBeforeRender 里切（渲染列表建之前），过场的每一帧和改前一模一样。
//       tests/world_probe.js 从录下来的每个过场机位渲染 id 缓冲证明了「不藏就会入画」（m01 + m04/m05 的过场机位合起来能拍到
//       2407 个远景物体里的 1182 个，树与树之间一层层透出来），按物体剔除会在可玩时留下大片空洞，所以整组只在可操作的时候显示；
//       连没录到的机位（别的屏幕比例、别的时序）、复用 buildTown 的后续关卡的过场也一并保住。
//       S.farWorld.cineDraws 记过场期间远景网格被画了几次（测试断言为 0）。
//     · 不进光照贴图烘焙（物体中心都在地下室烘焙区外；而且都是 InstancedMesh / 合批网格），不投影、不收影，雾照常吃
//     · 按材质合批、按方位（N / E / S / W）分块，视锥剔除掉身后的；?world=0 整个关掉（对比截图 / 出问题时回退），
//       ?worldprobe=1 不装过场开关（给可见性探测用）
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { FAR } from './world-far-data.js';

const qs = (() => { try { return new URLSearchParams(location.search); } catch (e) { return new URLSearchParams(''); } })();
let seed = 4242; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
// 每帧（tick，场景 onBeforeRender 里）更新的共享 uniform：
//   uVis  = 雾里看得见的最远距离（FogExp2 在 2.15 / density 处已经是 99 % 雾色），再远的面片实例在顶点着色器里直接塌成一点，不光栅化（省填充率）
//   uCull = 镇子真树的隐藏距离（S.cullD，晴天 70 m、雨天 44 m）：补位面片树只在真树那一格被隐藏的时候才画
const FU = { uVis: { value: 1e5 }, uCull: { value: 0 }, uNear: { value: 40 }, uR: { value: new THREE.Vector4(-30, -250, 230, 60) }, uFK: { value: 0.5 } };
// 远景的雾：离地图本体 R 越远，雾的深度扣掉越多（fogDepth − uFK × 出界距离）。R 边界上和镇子的雾完全一样（接缝连得上），
//   往外雾变薄，山脊、树线、水塔才读得出来；真实的几公里本来就压进了 105 m 环带，这里只是让它不至于全融进雾里
const CULL_VS = `
#ifdef USE_INSTANCING
  {
    vec3 wp0 = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec2 o0 = max(max(uR.xy - wp0.xz, wp0.xz - uR.zw), 0.0);
    if (distance(wp0.xz, cameraPosition.xz) - uFK * length(o0) > uVis) transformed *= 0.0;
#ifdef FAR_IMPOSTOR
    if (distance(aCC, cameraPosition.xz) < uCull) transformed *= 0.0;
#endif
#ifdef FAR_BAKED
    if (distance(wp0.xz, cameraPosition.xz) < uNear) transformed *= 0.0;
#endif
#ifdef FAR_NEAR3D
    if (distance(wp0.xz, cameraPosition.xz) >= uNear) transformed *= 0.0;
#endif
  }
#endif`;
const FOG_VS = `
  {
    vec4 wpF = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
    wpF = instanceMatrix * wpF;
#endif
    wpF = modelMatrix * wpF;
    vec2 oF = max(max(uR.xy - wpF.xz, wpF.xz - uR.zw), 0.0); vFarOut = length(oF);
  }`;
const FOG_FS = `
#ifdef USE_FOG
  float fdF = max(vFogDepth - uFK * vFarOut, 0.0);
#ifdef FOG_EXP2
  float fogFactor = 1.0 - exp(- fogDensity * fogDensity * fdF * fdF);
#else
  float fogFactor = smoothstep(fogNear, fogFar, fdF);
#endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
#endif`;
// 平放在地上的远景网格（路面、路肩、路口）：双面三角形的绕序不一，背面朝镜头时 three 会把法线翻向地下、整块发黑 —— 法线固定朝上
function upNormal(m) {
  const ob = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { if (ob) ob.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);'); };
  return m;
}
function farFog(m, key) {
  if (!m || m.fog === false || m.userData.farFog) return m;
  m.userData.farFog = 1;
  const ob = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (ob) ob.call(m, sh, r);
    sh.uniforms.uR = FU.uR; sh.uniforms.uFK = FU.uFK; sh.uniforms.uVis = FU.uVis; sh.uniforms.uCull = FU.uCull;
    sh.vertexShader = 'uniform vec4 uR;\nuniform float uFK;\nvarying float vFarOut;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>' + FOG_VS);
    sh.fragmentShader = 'uniform float uFK;\nvarying float vFarOut;\n' + sh.fragmentShader.replace('#include <fog_fragment>', FOG_FS);
  };
  m.customProgramCacheKey = () => 'farfog:' + key;
  m.needsUpdate = true;
  return m;
}

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
// 远景树面片：4 格（松 / 冷杉 / 落了叶的阔叶树 / 挂着枯叶的橡树），11 月的印第安纳 / 佐治亚
function treeAtlas() {
  const W = 128, H = 256, c = canvas(W * 4, H), g = c.getContext('2d');
  seed = 77;
  const conifer = (ox, wide, col) => {
    g.fillStyle = '#2a1e14'; g.fillRect(ox + W / 2 - 3, H * 0.78, 6, H * 0.22);
    for (let i = 0; i < 26; i++) { const t = i / 25, y = H * 0.06 + t * H * 0.76, w = (6 + t * (W * wide)) * (0.85 + rnd() * 0.3); g.fillStyle = col[i % col.length]; g.beginPath(); g.moveTo(ox + W / 2, y - 14); g.lineTo(ox + W / 2 + w / 2, y + 6 + rnd() * 6); g.lineTo(ox + W / 2 - w / 2, y + 6 + rnd() * 6); g.closePath(); g.fill(); }
  };
  conifer(0, 0.42, ['#1d2c1e', '#223324', '#1a281b']);
  conifer(W, 0.7, ['#203222', '#26392a', '#1c2b1e']);
  // 光秃秃的阔叶树：分叉的枝条
  const branch = (x, y, a, len, w, d) => { const x2 = x + Math.sin(a) * len, y2 = y - Math.cos(a) * len; g.strokeStyle = '#3a2c22'; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); if (d > 0) { const n = 2 + (rnd() < 0.4 ? 1 : 0); for (let k = 0; k < n; k++) branch(x2, y2, a + (rnd() - 0.5) * 1.3, len * (0.62 + rnd() * 0.18), Math.max(1, w * 0.65), d - 1); } };
  branch(W * 2 + W / 2, H, 0, H * 0.3, 7, 6);
  // 橡树：枝条 + 一团团没落的褐叶
  branch(W * 3 + W / 2, H, 0, H * 0.26, 7, 4);
  for (let i = 0; i < 70; i++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()), x = W * 3 + W / 2 + Math.cos(a) * r * W * 0.44, y = H * 0.36 + Math.sin(a) * r * H * 0.25; g.fillStyle = ['#5a3a1e', '#6a4424', '#4a3020', '#70502a'][i % 4]; g.beginPath(); g.arc(x, y, 6 + rnd() * 9, 0, 7); g.fill(); }
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
// 玉米秆（收割前的枯秆，11 月）：4 格
function cornAtlas() {
  const W = 64, H = 128, c = canvas(W * 4, H), g = c.getContext('2d');
  seed = 91;
  for (let k = 0; k < 4; k++) {
    for (let s = 0; s < 3; s++) {
      const x = k * W + 14 + s * 17 + (rnd() - 0.5) * 6, top = 8 + rnd() * 22;
      g.strokeStyle = ['#8a7448', '#9a8456', '#7a6640'][s]; g.lineWidth = 3; g.beginPath(); g.moveTo(x, H); g.lineTo(x + (rnd() - 0.5) * 6, top); g.stroke();
      for (let l = 0; l < 6; l++) { const y = H - 18 - l * (H - top) / 7, dir = l % 2 ? 1 : -1; g.strokeStyle = ['#a08a5a', '#8c7650', '#b09a68'][l % 3]; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + dir * 14, y - 8, x + dir * (18 + rnd() * 8), y + 10 + rnd() * 10); g.stroke(); }
      if (rnd() < 0.7) { g.fillStyle = '#b8a070'; g.beginPath(); g.ellipse(x + 3, H * 0.5 + rnd() * 14, 3, 9, 0.3, 0, 7); g.fill(); }
    }
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
// 交叉面片几何：两张竖着的方片，底边在 y = 0，宽高 1（实例矩阵缩放）
function crossGeo() {
  const pos = [], uv = [], nrm = [];
  for (const a of [0, Math.PI / 2]) { const dx = Math.cos(a) * 0.5, dz = Math.sin(a) * 0.5; const q = [[-dx, 0, -dz], [dx, 0, dz], [dx, 1, dz], [-dx, 1, -dz]], qu = [[0, 0], [1, 0], [1, 1], [0, 1]]; for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...q[i]); uv.push(...qu[i]); nrm.push(0, 1, 0); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); return g;
}
// 实例化面片材质：每个实例一个图集格（aCell），Lambert（便宜），alphaTest；雾外的实例塌掉（CULL_VS）
//   impostor = true：镇子里真树的补位面片，aCC = 真树所在 12 m 格的中心，离镜头 < uCull（真树那一格还显示）时塌掉
function cardMat(map, cells, key, impostor = false) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xffffff });
  m.onBeforeCompile = sh => {
    sh.uniforms.uVis = FU.uVis; sh.uniforms.uCull = FU.uCull;
    sh.vertexShader = (impostor ? '#define FAR_IMPOSTOR\nattribute vec2 aCC;\n' : '') + 'attribute float aCell;\nuniform float uVis;\nuniform float uCull;\n' +
      sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n  vMapUv.x = (vMapUv.x + aCell) * ${(1 / cells).toFixed(4)};`).replace('#include <begin_vertex>', '#include <begin_vertex>' + CULL_VS);
  };
  m.customProgramCacheKey = () => key;
  return m;
}
// 一根杆件（盒子）从 a 到 b，合进 out（位置 / 法线 / wid）
function bar(out, a, b, t, wid) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length(); if (L < 1e-4) return;
  const g = new THREE.BoxGeometry(t, L, t); g.translate(0, L / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(a, q, new THREE.Vector3(1, 1, 1)));
  out.push(withWid(g.toNonIndexed(), wid));
}
function withWid(g, wid) { const n = g.attributes.position.count; g.setAttribute('wid', new THREE.Float32BufferAttribute(new Float32Array(n).fill(wid), 1)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'wid', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2)); return g; }
function merge(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), I = new Float32Array(n); let o = 0;
  for (const g of list) { const c = g.attributes.position.count; P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); U.set(g.attributes.uv.array, o * 2); I.set(g.attributes.wid.array, o); o += c; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('wid', new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g;
}

// 3D 树的远景低模：叶片卡片按连通块每 KEEP 片留 1 片、绕自己中心放大 GROW 倍（远处覆盖面积差不多，面数约 1/KEEP）；
//   树皮只留下半截（上半截的枝条藏在树冠里，远处看不见）。归一化成高 1、底在 y = 0（和 act1-set.js 的 plantTrees 一样）
function lodTree(gltf, KEEP = 4, GROW = 1.75, BARK_Y = 0.42) {
  gltf.scene.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(gltf.scene), mh = Math.max(0.01, bb.max.y - bb.min.y), out = [];
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const m0 = o.material, leaf = m0.alphaTest > 0 || m0.transparent;
    let g = o.geometry.clone().applyMatrix4(o.matrixWorld); g.translate(0, -bb.min.y, 0); g.scale(1 / mh, 1 / mh, 1 / mh);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    const I = g.index.array, P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, nT = I.length / 3;
    let keepTri;
    if (leaf) {
      const par = new Int32Array(P.count).map((_, i) => i), f = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
      for (let t = 0; t < nT; t++) { const a = f(I[t * 3]), b = f(I[t * 3 + 1]), c = f(I[t * 3 + 2]); par[b] = a; par[f(c)] = a; }
      const comp = new Map(); for (let t = 0; t < nT; t++) { const r = f(I[t * 3]); if (!comp.has(r)) comp.set(r, comp.size); }
      keepTri = t => comp.get(f(I[t * 3])) % KEEP === 0;
      // 放大：每个留下的连通块绕自己的中心
      const cen = new Map(); for (let t = 0; t < nT; t++) { if (!keepTri(t)) continue; const r = f(I[t * 3]); const c = cen.get(r) || [0, 0, 0, 0]; for (let k = 0; k < 3; k++) { const v = I[t * 3 + k]; c[0] += P.getX(v); c[1] += P.getY(v); c[2] += P.getZ(v); c[3]++; } cen.set(r, c); }
      const done = new Uint8Array(P.count);
      for (let t = 0; t < nT; t++) { if (!keepTri(t)) continue; const c = cen.get(f(I[t * 3])); for (let k = 0; k < 3; k++) { const v = I[t * 3 + k]; if (done[v]) continue; done[v] = 1; const cx = c[0] / c[3], cy = c[1] / c[3], cz = c[2] / c[3]; P.setXYZ(v, cx + (P.getX(v) - cx) * GROW, cy + (P.getY(v) - cy) * GROW, cz + (P.getZ(v) - cz) * GROW); } }
    } else if (BARK_Y <= 0) {   // 最远一级：树皮换成一根 6 棱的锥台（12 个三角形），树枝本来就藏在树冠里
      const cone = /pine|fir/.test(gltf.__name || '') ? [0.016, 0.004, 0.62] : [0.02, 0.008, 0.5];
      const cg = new THREE.CylinderGeometry(cone[1], cone[0], cone[2], 6, 1, true); cg.translate(0, cone[2] / 2, 0);
      const mat = new THREE.MeshLambertMaterial({ map: m0.map, color: m0.color.clone().multiplyScalar(0.55) });
      out.push({ g: cg.toNonIndexed(), mat, leaf: false, tris: 12 });
      return;
    } else keepTri = t => Math.min(P.getY(I[t * 3]), P.getY(I[t * 3 + 1]), P.getY(I[t * 3 + 2])) < BARK_Y;
    const pos = [], nrm = [], uv = [];
    for (let t = 0; t < nT; t++) { if (!keepTri(t)) continue; for (let k = 0; k < 3; k++) { const v = I[t * 3 + k]; pos.push(P.getX(v), P.getY(v), P.getZ(v)); if (N) nrm.push(N.getX(v), N.getY(v), N.getZ(v)); uv.push(UV ? UV.getX(v) : 0, UV ? UV.getY(v) : 0); } }
    const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ng.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (N) ng.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); else ng.computeVertexNormals();
    // 和镇子里的真树同样的取色（plantTrees：叶片 Lambert ×0.5、树皮 ×0.55）
    const mat = leaf ? new THREE.MeshLambertMaterial({ map: m0.map, color: m0.color.clone().multiplyScalar(0.5), alphaTest: 0.5, side: THREE.DoubleSide }) : new THREE.MeshLambertMaterial({ map: m0.map, color: m0.color.clone().multiplyScalar(0.55) });
    out.push({ g: ng, mat, leaf, tris: pos.length / 9 });
  });
  return out;
}
// 3D 低模树的材质：雾外 / 补位格还显示真树时在顶点着色器里塌掉（CULL_VS），远景的雾（farFog）；near3d：离镜头 ≥ uNear 的塌掉（交给烘焙面片）
function cullMat(m, key, impostor, near3d = false) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uVis = FU.uVis; sh.uniforms.uCull = FU.uCull; sh.uniforms.uNear = FU.uNear;
    sh.vertexShader = (impostor ? '#define FAR_IMPOSTOR\nattribute vec2 aCC;\n' : '') + (near3d ? '#define FAR_NEAR3D\n' : '') + 'uniform float uVis;\nuniform float uCull;\nuniform float uNear;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>' + CULL_VS);
  };
  m.customProgramCacheKey = () => key + (near3d ? ':n3' : '');
  return farFog(m, key + (near3d ? ':n3' : ''));
}
// 交叉面片（两张竖片，底边 y = 0，宽高 1）；aQuad：第一张 0、第二张 1（贴图里各用一张侧视图）
function crossGeo2() {
  const g = crossGeo(), n = g.attributes.position.count, aq = new Float32Array(n);
  for (let i = n / 2; i < n; i++) aq[i] = 1;
  g.setAttribute('aQuad', new THREE.Float32BufferAttribute(aq, 1)); return g;
}
// 烘焙面片材质：图集里每种树两格（0° / 90°），aCell = 树种序号；离镜头 < uNear 的塌掉（那里画 3D）；impostor 同 cardMat
function bakedMat(map, nSp, impostor) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xffffff });
  m.onBeforeCompile = sh => {
    sh.uniforms.uVis = FU.uVis; sh.uniforms.uCull = FU.uCull; sh.uniforms.uNear = FU.uNear;
    sh.vertexShader = '#define FAR_BAKED\n' + (impostor ? '#define FAR_IMPOSTOR\nattribute vec2 aCC;\n' : '') + 'attribute float aCell;\nattribute float aQuad;\nuniform float uVis;\nuniform float uCull;\nuniform float uNear;\n' +
      sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n  vMapUv.x = (vMapUv.x + aCell * 2.0 + aQuad) * ${(1 / (nSp * 2)).toFixed(6)};`).replace('#include <begin_vertex>', '#include <begin_vertex>' + CULL_VS);
    // 双面面片的背面会把法线翻向地面、只吃到地面反光，整棵树发黑：法线固定朝上（和树冠受天光一样），正反面一样亮
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
  };
  const key = 'far-baked' + (impostor ? ':imp' : '');
  m.customProgramCacheKey = () => key;
  return farFog(m, key);
}
// 把每种树的 3D 低模烘成两张正交侧视图（不受光：MeshBasicMaterial 输出的就是反照率，面片在场景里再照常受光）
//   返回 { tex, frame: [[宽, 高] 相对树高的取景框], ms }；面片按 frame 缩放，树在框里底边对齐、水平居中
function bakeCards(renderer, lods) {
  const t0 = performance.now(), CW = 256, CH = 512, n = lods.length;
  const rt = new THREE.WebGLRenderTarget(CW * 2 * n, CH, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  rt.texture.colorSpace = THREE.NoColorSpace; rt.texture.anisotropy = 4;
  const prevT = renderer.getRenderTarget(), prevC = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha(), prevAuto = renderer.autoClear;
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.autoClear = false; rt.scissorTest = true;
  rt.viewport.set(0, 0, CW * 2 * n, CH); rt.scissor.set(0, 0, CW * 2 * n, CH); renderer.clear();
  const frame = [];
  lods.forEach((parts, si) => {
    const sc = new THREE.Scene(); let rx = 0.05;
    for (const pt of parts) {
      const mat = new THREE.MeshBasicMaterial({ map: pt.mat.map, color: pt.mat.color, alphaTest: 0.5, side: THREE.DoubleSide });
      sc.add(new THREE.Mesh(pt.g, mat));
      const p = pt.g.attributes.position; for (let i = 0; i < p.count; i++) rx = Math.max(rx, Math.abs(p.getX(i)), Math.abs(p.getZ(i)));
    }
    const W = Math.max(0.5, rx * 2.04), H = Math.max(1.02, W * 2);   // 宽高比 1 : 2（和格子一样）
    frame.push([W, H]);
    for (const v of [0, 1]) {
      const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H, 0, -10, 10);
      if (v === 0) { cam.position.set(0, 0, 5); cam.lookAt(0, 0, 0); } else { cam.position.set(5, 0, 0); cam.lookAt(0, 0, 0); }
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      const x = (si * 2 + v) * CW; rt.viewport.set(x, 0, CW, CH); rt.scissor.set(x, 0, CW, CH);
      renderer.setRenderTarget(rt); renderer.render(sc, cam);
    }
    sc.traverse(o => { if (o.isMesh) o.material.dispose(); });
  });
  rt.scissorTest = false; rt.viewport.set(0, 0, CW * 2 * n, CH); rt.scissor.set(0, 0, CW * 2 * n, CH);
  renderer.setRenderTarget(prevT); renderer.setClearColor(prevC, prevA); renderer.autoClear = prevAuto;
  return { tex: rt.texture, rt, frame, ms: +(performance.now() - t0).toFixed(1) };
}

export function addFarWorld(S, opt = {}) {
  if (qs.get('world') === '0' || opt.world === false) return null;
  const t0 = performance.now();
  const probe = qs.get('worldprobe') === '1';
  const R = FAR.R;
  FU.uR.value.set(R.x0, R.z0, R.x1, R.z1);
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const edgeY = (x, z) => S.terrainY(cl(x, R.x0, R.x1), cl(z, R.z0, R.z1)) - 0.012;
  const outD = (x, z) => Math.hypot(x - cl(x, R.x0, R.x1), z - cl(z, R.z0, R.z1));
  // 地形块的快速查找（块按 xs × zs 网格排）+ 双线性高度（相对边界点，不含 edgeY）
  const TX = [...new Set(FAR.tiles.flatMap(t => [t.x0, t.x1]))].sort((a, b) => a - b), TZ = [...new Set(FAR.tiles.flatMap(t => [t.z0, t.z1]))].sort((a, b) => a - b);
  const TM = new Map(); for (const t of FAR.tiles) TM.set(TX.indexOf(t.x0) + ',' + TZ.indexOf(t.z0), t);
  const bs = (A, v) => { let lo = 0, hi = A.length - 2; if (v < A[0] || v > A[A.length - 1]) return -1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (A[m] <= v) lo = m; else hi = m - 1; } return lo; };
  const tileAt = (x, z) => { const i = bs(TX, x), j = bs(TZ, z); return i < 0 || j < 0 ? null : TM.get(i + ',' + j) || null; };
  const hBil = (x, z) => { const T = tileAt(x, z); if (!T) return null; const fx = (x - T.x0) / (T.x1 - T.x0) * T.nx, fz = (z - T.z0) / (T.z1 - T.z0) * T.nz, a = Math.max(0, Math.min(T.nx - 1, Math.floor(fx))), b = Math.max(0, Math.min(T.nz - 1, Math.floor(fz))), tx = fx - a, tz = fz - b, W = T.nx + 1, h = T.h;
    return (h[b * W + a] * (1 - tx) + h[b * W + a + 1] * tx) * (1 - tz) + (h[(b + 1) * W + a] * (1 - tx) + h[(b + 1) * W + a + 1] * tx) * tz; };
  const Hfar = (x, z) => { const hb = hBil(x, z); return edgeY(x, z) + (hb == null ? 0 : hb); };
  const group = new THREE.Group(); group.name = 'far-world';
  group.userData.dyn = true;   // 光照贴图烘焙（prologue-bake.js 的 prepareBake）跳过整组：远景不进地下室的烘焙合批，哈希不变
  const parts = [];   // { mesh, kind, alpha, layer }：给可见性探测用
  const stats = {};
  const atlasT = treeAtlas(), atlasC = cornAtlas();
  // 地面：和地图本体同一个材质（act1-set.js 的 S.groundMat：落叶贴图 × 顶点色，MeshStandard）、同一套顶点色公式、同一套世界坐标 UV，
  //   这样接缝两边亮度和纹理都连得上（之前用没贴图的 Lambert + 手调亮度，sRGB 贴图转线性后对不上，远景地面比镇子亮一截）
  const ss = THREE.MathUtils.smoothstep;
  const groundM = S.groundMat ? (() => { const m = S.groundMat.clone(); m.side = THREE.DoubleSide; return m; })() : null;
  // 开阔地（牧场、路边、镇子南 / 西边的草坪外面）用草坪的草地贴图：顶点属性 aGrass 在落叶贴图和草地贴图之间混合（两张都是 sRGB，采样时已解码）
  const grassMap = S.lawnMat && S.lawnMat.map;
  if (groundM && grassMap) {
    groundM.onBeforeCompile = sh => {
      sh.uniforms.uGrass = { value: grassMap };
      sh.vertexShader = 'attribute float aGrass;\nvarying float vGrass;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGrass = aGrass;');
      sh.fragmentShader = 'uniform sampler2D uGrass;\nvarying float vGrass;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
  vec4 sA = texture2D(map, vMapUv); vec4 sB = texture2D(uGrass, vMapUv * ${(5 / 3).toFixed(5)});
  diffuseColor *= mix(sA, sB, vGrass);
#endif`);
    };
    groundM.customProgramCacheKey = () => 'far-ground-grass';
  }
  const lawnLin = S.lawnMat ? S.lawnMat.color.toArray() : [0.43, 0.48, 0.35];
  // 草：镇子边上和草坪同色；再往外是 11 月的佐治亚牧场 —— 按 70–140 m 的地块分：休眠的狗牙根（枯黄）、混播的黑麦草（黄绿）、刚割过的（偏绿），地块之间有 4 m 的过渡
  const hash2 = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const FIELD = [[0.70, 0.60, 0.36], [0.55, 0.55, 0.32], [0.44, 0.50, 0.30], [0.62, 0.56, 0.34]];
  const fieldCol = (x, z) => {
    const u = x * 0.96 + z * 0.28, v = -x * 0.28 + z * 0.96;   // 地块网格转 16°，不和地图边平行
    const su = 70 + 50 * hash2(Math.floor(v / 110), 3), sv = 90 + 50 * hash2(Math.floor(u / 120), 7);
    const iu = Math.floor(u / su), iv = Math.floor(v / sv), fu = u / su - iu, fv = v / sv - iv;
    const pick = (a, b) => FIELD[Math.floor(hash2(a, b) * FIELD.length) % FIELD.length];
    const c0 = pick(iu, iv), eu = Math.min(fu, 1 - fu) * su, ev = Math.min(fv, 1 - fv) * sv;
    const nb = pick(iu + (fu > 0.5 ? 1 : -1), iv), nb2 = pick(iu, iv + (fv > 0.5 ? 1 : -1));
    let c = c0.map((x0, k) => x0 + (nb[k] - x0) * 0.5 * (1 - ss(eu, 0, 4)));
    c = c.map((x0, k) => x0 + (nb2[k] - x0) * 0.5 * (1 - ss(ev, 0, 4)));
    const n = 0.9 + 0.2 * (0.5 + 0.5 * Math.sin(x * 0.11 + z * 0.07) * Math.sin(x * 0.043 - z * 0.091));
    return c.map(v0 => v0 * n * 0.78);
  };
  const grassCol = (x, z, d) => { const lawn = lawnLin.map(v => v * (0.9 + 0.2 * (0.5 + 0.5 * Math.sin(x * 0.11 + z * 0.07)))); const k = ss(d, 20, 70); if (k <= 0) return lawn; const f = fieldCol(x, z); return lawn.map((v, i) => v + (f[i] - v) * k); };
  // 林冠颜色（松林暗绿为主、夹橡树褐叶）+ 地块林地（和 build_far.js 的 parcelForest 同一个哈希）：1.2 km 环带外的外围地面接着用，环带外缘不再是一圈硬边
  const canopyColG = (x, z) => { const t0 = 0.5 + 0.5 * Math.sin(x * 0.043 + z * 0.029) * Math.sin(x * 0.017 - z * 0.061), t = t0 * t0, n = 0.85 + 0.3 * (0.5 + 0.5 * Math.sin(x * 0.31 + z * 0.23)); return [0.20 + t * 0.22, 0.27 + t * 0.05, 0.15 - t * 0.01].map(v => v * n); };
  const parcelForestRT = (x, z) => { const h = (i, j) => { const s = Math.sin(i * 91.7 + j * 47.3 + 13.1) * 43758.5453; return s - Math.floor(s); }; const u = x * 0.96 + z * 0.28, v = -x * 0.28 + z * 0.96; const su = 150 + 110 * h(Math.floor(v / 200), 5), sv = 160 + 100 * h(Math.floor(u / 210), 9); return h(Math.floor(u / su), Math.floor(v / sv)) < 0.5; };
  const adjLawn = (x, z) => (z >= R.z1 - 0.01) || (x <= R.x0 + 0.01 && z > -25) || (x >= R.x1 - 0.01 && z > -25);   // 地图里挨着草坪的三边（南、西、东），边界上的顶点也算
  const groundCol = (x, z) => { const forest = ss(-z, 30, 55), n = 0.8 + 0.4 * (Math.sin(x * 1.3 + z * 0.7) * Math.sin(x * 0.4 - z * 1.1) * 0.5 + 0.5); return [0.36 + forest * 0.2, 0.42 - forest * 0.02, 0.27 - forest * 0.05].map(v => v * n); };
  const groundUV = (x, z) => [(x - R.x0) / 5, (R.z1 - z) / 5];   // = 地图本体 PlaneGeometry 的 uv × (gw / 5, gd / 5)
  const groundMesh = g => new THREE.Mesh(g, groundM || new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const NEWID = (FAR.nid || 0) + 1;   // 新加的部件（补位树、外围地面）在可见性探测的 id 缓冲里共用一个 id
  const oakSlots = [];   // 每个方位块里要换成 3D 橡树 / 榆树的远景树（第 4 格）：{ lname, grp, trees }
  const chunks3d = [];   // 3D 低模树按 90 m 一块：{ mesh, cx, cz, r, imp }，每帧按距离整块开关（雾外 / 补位格全是真树时不画，连顶点都不跑）
  const layer = (lname, want) => {
  const grp = new THREE.Group(); grp.name = 'far-world:' + lname; group.add(grp);
  const st = stats[lname] = {};
  const add = (mesh, kind, alpha = null) => { mesh.castShadow = false; mesh.receiveShadow = false; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.name = 'far:' + lname + ':' + kind; farFog(mesh.material, kind); grp.add(mesh); parts.push({ mesh, kind, alpha, layer: lname }); return mesh; };
  const skip = id => !want(id);

  // ---------------------------------------------------------------- 地形环带
  {
    const geos = [];
    const corn = FAR.corn, rail = (FAR.rail || []).flat().flatMap(s => s.pts);
    const nearRail = (() => { const G = new Map(), C = 30; for (let i = 0; i < rail.length; i += 2) { const p = rail[i], k = Math.floor(p[0] / C) + ',' + Math.floor(p[1] / C); if (!G.has(k)) G.set(k, []); G.get(k).push(p); }
      return (x, z) => { let b = 1e9; const X = Math.floor(x / C), Z = Math.floor(z / C); for (let i = X - 1; i <= X + 1; i++) for (let j = Z - 1; j <= Z + 1; j++) for (const p of G.get(i + ',' + j) || []) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < b) b = d; } return Math.sqrt(b); }; })();
    // 林冠（11 月的佐治亚：松树的暗绿 + 橡树 / 枫香的褐叶，按噪声斑驳）、牧场 / 干草地（枯黄偏绿）
    const canopyCol = (x, z) => { const t0 = 0.5 + 0.5 * Math.sin(x * 0.043 + z * 0.029) * Math.sin(x * 0.017 - z * 0.061), t = t0 * t0, n = 0.85 + 0.3 * (0.5 + 0.5 * Math.sin(x * 0.31 + z * 0.23)); return [0.20 + t * 0.22, 0.27 + t * 0.05, 0.15 - t * 0.01].map(v => v * n); };   // 松林的暗绿为主，夹一块块橡树的褐叶
    const pastureCol = (x, z) => { const n = 0.88 + 0.24 * (0.5 + 0.5 * Math.sin(x * 0.07 + z * 0.05) * Math.sin(x * 0.023 - z * 0.031)); return [0.52, 0.50, 0.30].map(v => v * n); };
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const colAt = (x, z, y, cw = 0, cf = 0) => {
      let c;
      if (corn && qs.get('worldcorn') === '1' && Math.abs(x - corn.x) < corn.w / 2 + 2 && Math.abs(z - corn.z) < corn.d / 2 + 2) c = [0.42, 0.34, 0.22];   // 玉米地的翻土（只在画玉米秆时）
      else if (nearRail(x, z) < 4.5) c = [0.36, 0.35, 0.33];                                                         // 路基碎石
      else {   // 落叶 / 枯草（和地图本体同一套）→ 草地 / 牧场（草坪贴图）→ 林冠
        const d = outD(x, z); let g = groundCol(x, z), gr = 0;
        if (cf && groundM && grassMap) { gr = adjLawn(x, z) ? 1 : ss(d, 8, 70); g = mix(g, grassCol(x, z, d), gr); }
        else if (groundM && grassMap && adjLawn(x, z) && d < 30) { gr = 1 - ss(d, 12, 30); g = mix(g, grassCol(x, z, d), gr); }   // 草坪边上：先接一段草再进林子
        else if (cf) g = mix(g, pastureCol(x, z), ss(d, 40, 90));
        if (cw > 0) { const k = Math.min(1, cw * 1.4); g = mix(g, canopyCol(x, z), k); gr *= 1 - k; }
        return [...g, gr];
      }
      if (groundM) return [...c, 0];
      const n = 0.85 + 0.3 * (Math.sin(x * 0.9 + z * 0.4) * Math.sin(x * 0.27 - z * 0.8) * 0.5 + 0.5);
      return [...c.map(v => v * 0.3 * n), 0];   // 没拿到地面材质（别的场景）时的退路：不带贴图，压暗
    };
    for (const T of FAR.tiles) {
      if (skip(T.id)) continue;
      const { x0, z0, x1, z1, nx, nz, h } = T, W = nx + 1, cw = T.cw || [], cf = T.cf || [];
      const P = [], C = [], U = [], Gr = [], idx = [];
      const vy = (a, b) => edgeY(x0 + (x1 - x0) * a / nx, z0 + (z1 - z0) * b / nz) + h[b * W + a];
      for (let b = 0; b <= nz; b++) for (let a = 0; a <= nx; a++) { const x = x0 + (x1 - x0) * a / nx, z = z0 + (z1 - z0) * b / nz, y = vy(a, b), i = b * W + a; P.push(x, y, z); const c = colAt(x, z, h[i], cw[i], cf[i]); C.push(c[0], c[1], c[2]); Gr.push(c[3]); U.push(...groundUV(x, z)); }
      for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) { const i = b * W + a; idx.push(i, i + W, i + 1, i + 1, i + W, i + W + 1); }
      // 裙边：每块四条边往下垂 1.5 m（外缘 25 m），挡住不同网格密度之间的缝和外缘下面的黑
      const ring = [];
      for (let a = 0; a <= nx; a++) ring.push([a, 0, 1]); for (let b = 0; b <= nz; b++) ring.push([nx, b, 2]); for (let a = nx; a >= 0; a--) ring.push([a, nz, 3]); for (let b = nz; b >= 0; b--) ring.push([0, b, 0]);
      const drop = s => T.outer[s] ? 25 : 1.5;
      for (let k = 0; k < ring.length - 1; k++) {
        const [a1, b1, s1] = ring[k], [a2, b2, s2] = ring[k + 1]; if (s1 !== s2) continue;
        const i1 = b1 * W + a1, i2 = b2 * W + a2, base = P.length / 3;
        P.push(P[i1 * 3], P[i1 * 3 + 1] - drop(s1), P[i1 * 3 + 2], P[i2 * 3], P[i2 * 3 + 1] - drop(s1), P[i2 * 3 + 2]); C.push(...C.slice(i1 * 3, i1 * 3 + 3), ...C.slice(i2 * 3, i2 * 3 + 3)); U.push(...U.slice(i1 * 2, i1 * 2 + 2), ...U.slice(i2 * 2, i2 * 2 + 2)); Gr.push(Gr[i1], Gr[i2]);
        idx.push(i1, i2, base, i2, base + 1, base);
      }
      // 法线：按全局高度场（跨块的 Hfar）中心差分算，相邻块的接缝处法线一致；裙边顶点用它上面那个点的法线
      //   （以前每块单独 computeVertexNormals、还把竖着的裙边面一起平均进去，块边一圈偏亮 / 偏暗，俯视一格一格的）
      const Nn = [];
      for (let b = 0; b <= nz; b++) for (let a = 0; a <= nx; a++) { const x = x0 + (x1 - x0) * a / nx, z = z0 + (z1 - z0) * b / nz, e = Math.max(1.5, (x1 - x0) / nx);
        const hx = Hfar(x + e, z) - Hfar(x - e, z), hz = Hfar(x, z + e) - Hfar(x, z - e), L = Math.hypot(hx, 2 * e, hz); Nn.push(-hx / L, 2 * e / L, -hz / L); }
      for (let k = 0; k < ring.length - 1; k++) { const [a1, b1, s1] = ring[k], [a2, b2, s2] = ring[k + 1]; if (s1 !== s2) continue; const i1 = b1 * W + a1, i2 = b2 * W + a2; Nn.push(...Nn.slice(i1 * 3, i1 * 3 + 3), ...Nn.slice(i2 * 3, i2 * 3 + 3)); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('aGrass', new THREE.Float32BufferAttribute(Gr, 1)); g.setIndex(idx);
      const ng = g.toNonIndexed(); ng.setAttribute('wid', new THREE.Float32BufferAttribute(new Float32Array(ng.attributes.position.count).fill(T.id), 1));
      geos.push(ng);
    }
    if (geos.length) {
      let n = 0; for (const g of geos) n += g.attributes.position.count;
      const Pp = new Float32Array(n * 3), Nn = new Float32Array(n * 3), Cc = new Float32Array(n * 3), Uu = new Float32Array(n * 2), Gg = new Float32Array(n), Ii = new Float32Array(n); let o = 0;
      for (const g of geos) { const c = g.attributes.position.count; Pp.set(g.attributes.position.array, o * 3); Nn.set(g.attributes.normal.array, o * 3); Cc.set(g.attributes.color.array, o * 3); Uu.set(g.attributes.uv.array, o * 2); Gg.set(g.attributes.aGrass.array, o); Ii.set(g.attributes.wid.array, o); o += c; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Pp, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.setAttribute('color', new THREE.BufferAttribute(Cc, 3)); g.setAttribute('uv', new THREE.BufferAttribute(Uu, 2)); g.setAttribute('aGrass', new THREE.BufferAttribute(Gg, 1)); g.setAttribute('wid', new THREE.BufferAttribute(Ii, 1)); g.computeBoundingSphere();
      add(groundMesh(g), 'terrain');
      st.terrainTris = n / 3;
    }
  }
  // ---------------------------------------------------------------- 远景树
  {
    const list = FAR.trees.filter(t => !skip(t[5]) && t[4] === 2);   // 面片只剩光秃的阔叶树；松 / 冷杉 / 橡树换成镇子同款 3D 树（loadOaks，异步）
    if (FAR.trees.some(t => !skip(t[5]) && t[4] !== 2)) oakSlots.push({ lname, grp, trees: FAR.trees.filter(t => !skip(t[5]) && t[4] !== 2) });
    if (list.length) {
      const g = crossGeo(); const cell = new Float32Array(list.length), wid = new Float32Array(list.length);
      const m = cardMat(atlasT, 4, 'far-trees');
      const im = new THREE.InstancedMesh(g, m, list.length);
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
      seed = 5150;
      list.forEach((t, i) => {
        const [x, z, d, h, kind, id] = t; const w = h * (kind < 2 ? (kind === 0 ? 0.42 : 0.58) : 0.7);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
        M.compose(new THREE.Vector3(x, edgeY(x, z) + d - 0.6, z), q, new THREE.Vector3(w, h, w)); im.setMatrixAt(i, M);
        const v = 0.7 + rnd() * 0.35; im.setColorAt(i, col.setRGB(v, v * (0.96 + rnd() * 0.06), v * 0.92));
        cell[i] = kind; wid[i] = id;
      });
      g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 1)); g.setAttribute('wid', new THREE.InstancedBufferAttribute(wid, 1));
      im.computeBoundingSphere();
      add(im, 'trees', m.map); st.trees = list.length;
    }
  }
  // ---------------------------------------------------------------- 玉米地
  if (FAR.corn && qs.get('worldcorn') === '1') {   // 玉米秆面片默认不画：11 月这一带的玉米早收完了，只剩翻过的地（地形颜色里还在）；?worldcorn=1 打开
    const pl = []; for (const ch of FAR.corn.chunks) { if (skip(ch.id)) continue; for (const p of ch.p) pl.push([...p, ch.id]); }
    if (pl.length) {
      const g = crossGeo(); const cell = new Float32Array(pl.length), wid = new Float32Array(pl.length);
      const m = cardMat(atlasC, 4, 'far-corn');
      const im = new THREE.InstancedMesh(g, m, pl.length);
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(); seed = 808;
      pl.forEach((p, i) => { const [x, z, d, h, k, id] = p; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI); M.compose(new THREE.Vector3(x, edgeY(x, z) + d - 0.05, z), q, new THREE.Vector3(1.1, h, 1.1)); im.setMatrixAt(i, M); cell[i] = k; wid[i] = id; });
      g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 1)); g.setAttribute('wid', new THREE.InstancedBufferAttribute(wid, 1));
      im.computeBoundingSphere(); add(im, 'corn', m.map); st.corn = pl.length;
    }
  }
  // ---------------------------------------------------------------- 铁路：路基 + 钢轨 + 枕木 + 电报杆线
  {
    const ballast = [], rails = [], ties = [];
    for (const path of FAR.rail || []) for (const seg of path) {
      if (skip(seg.id)) continue;
      const P = seg.pts.map(([x, z, d]) => [x, edgeY(x, z) + d, z]);
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1], b = P[i], dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L;
        // 路基横断面：坡脚 ±3.2 m（贴地下 0.3），顶面 ±1.7 m（高 0.45）
        const prof = [[-3.2, -0.3], [-1.7, 0.45], [1.7, 0.45], [3.2, -0.3]];
        const q = (p, [o, h]) => [p[0] + nx * o, p[1] + h, p[2] + nz * o];
        const pos = [];
        for (let k = 0; k < 3; k++) { const a1 = q(a, prof[k]), a2 = q(a, prof[k + 1]), b1 = q(b, prof[k]), b2 = q(b, prof[k + 1]); pos.push(...a1, ...b1, ...a2, ...a2, ...b1, ...b2); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); ballast.push(withWid(g, seg.id));
        for (const o of [-0.72, 0.72]) bar(rails, new THREE.Vector3(a[0] + nx * o, a[1] + 0.56, a[2] + nz * o), new THREE.Vector3(b[0] + nx * o, b[1] + 0.56, b[2] + nz * o), 0.09, seg.id);
        if (outD(a[0], a[2]) < 45) for (let s = 0; s < L; s += 0.66) { const t = s / L; ties.push({ x: a[0] + dx * t, y: a[1] + (b[1] - a[1]) * t + 0.47, z: a[2] + dz * t, yaw: Math.atan2(dx, dz), id: seg.id }); }
      }
    }
    if (ballast.length) {
      add(new THREE.Mesh(merge(ballast), new THREE.MeshLambertMaterial({ color: 0x5c5850 })), 'ballast');
      add(new THREE.Mesh(merge(rails), new THREE.MeshLambertMaterial({ color: 0x4a4440 })), 'rails');
      if (ties.length) {
        const g = new THREE.BoxGeometry(2.6, 0.14, 0.22); const im = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0x3a2c22 }), ties.length);
        const wid = new Float32Array(ties.length), M = new THREE.Matrix4(), q = new THREE.Quaternion();
        ties.forEach((t, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); M.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, M); wid[i] = t.id; });
        g.setAttribute('wid', new THREE.InstancedBufferAttribute(wid, 1)); im.computeBoundingSphere(); add(im, 'ties');
      }
      st.railSegs = ballast.length; st.ties = ties.length;
    }
    // 电报杆：9 m 木杆 + 两根横担；相邻两根之间拉 4 根下垂的线
    const poles = (FAR.poles || []).filter(p => !skip(p.id));
    if (poles.length) {
      const parts2 = [];
      const pg = new THREE.CylinderGeometry(0.11, 0.15, 9, 6); pg.translate(0, 4.5, 0); parts2.push(pg.toNonIndexed());
      for (const y of [8.4, 7.6]) { const a = new THREE.BoxGeometry(2.2, 0.12, 0.12); a.translate(0, y, 0); parts2.push(a.toNonIndexed()); }
      const g = new THREE.BufferGeometry(); const all = parts2.map(p => { p.deleteAttribute('uv'); return p; });
      let n = 0; for (const p of all) n += p.attributes.position.count; const Pp = new Float32Array(n * 3), Nn = new Float32Array(n * 3); let o = 0; for (const p of all) { Pp.set(p.attributes.position.array, o * 3); Nn.set(p.attributes.normal.array, o * 3); o += p.attributes.position.count; }
      g.setAttribute('position', new THREE.BufferAttribute(Pp, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
      const im = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0x3e3026 }), poles.length);
      const wid = new Float32Array(poles.length), M = new THREE.Matrix4(), q = new THREE.Quaternion();
      poles.forEach((p, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw + Math.PI / 2); M.compose(new THREE.Vector3(p.x, edgeY(p.x, p.z) + p.y - 0.4, p.z), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, M); wid[i] = p.id; p._top = edgeY(p.x, p.z) + p.y - 0.4; });
      g.setAttribute('wid', new THREE.InstancedBufferAttribute(wid, 1)); im.computeBoundingSphere(); add(im, 'poles');
      const lp = [], lw = [];
      for (let i = 1; i < poles.length; i++) {
        const a = poles[i - 1], b = poles[i]; const L = Math.hypot(b.x - a.x, b.z - a.z); if (L > 60) continue;
        for (const [off, y] of [[-0.9, 8.4], [0.9, 8.4], [-0.6, 7.6], [0.6, 7.6]]) {
          const ca = Math.cos(a.yaw), sa = Math.sin(a.yaw), cb = Math.cos(b.yaw), sb = Math.sin(b.yaw);
          const A = [a.x + ca * off, a._top + y + 0.06, a.z - sa * off], B = [b.x + cb * off, b._top + y + 0.06, b.z - sb * off];
          for (let k = 0; k < 8; k++) { const t1 = k / 8, t2 = (k + 1) / 8, sag = t => -4 * 0.9 * t * (1 - t); lp.push(A[0] + (B[0] - A[0]) * t1, A[1] + (B[1] - A[1]) * t1 + sag(t1), A[2] + (B[2] - A[2]) * t1, A[0] + (B[0] - A[0]) * t2, A[1] + (B[1] - A[1]) * t2 + sag(t2), A[2] + (B[2] - A[2]) * t2); lw.push(a.id, a.id); }
        }
      }
      if (lp.length) { const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); g2.setAttribute('wid', new THREE.Float32BufferAttribute(lw, 1)); g2.computeBoundingSphere(); add(new THREE.LineSegments(g2, new THREE.LineBasicMaterial({ color: 0x1a1a1a })), 'wires'); }
      st.poles = poles.length;
    }
  }
  // ---------------------------------------------------------------- 真实道路（OSM 路网，align.json 对齐过，两头接游戏主街西口 / 东去县道东口）：
  //   碎石路肩 + 沥青（和游戏路同一个材质 S.roadMat，出口处接得上）+ 白色边线 + 黄色虚线中线（3 m 线、9 m 空，美国两车道公路的标准）+ 路口铺一块沥青盖住线
  {
    const yAt = (x, z, d) => { const hb = hBil(x, z); return edgeY(x, z) + Math.max(d, hb == null ? d : hb) + 0.07; };
    const shoulder = [], asp = [], lines = [], dashes = [], patches = [];
    const strip = (out, P, N, off, lift, id, vScale) => {   // off(i) → [左偏移, 右偏移]；v 沿路长（米 / vScale）
      const pos = [], uv = [];
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1], b = P[i], [la, ra] = off(i - 1), [lb, rb] = off(i); if (la == null || lb == null) continue;
        const A1 = [a.x + N[i - 1][0] * la, a.y + lift, a.z + N[i - 1][1] * la], A2 = [a.x + N[i - 1][0] * ra, a.y + lift, a.z + N[i - 1][1] * ra];
        const B1 = [b.x + N[i][0] * lb, b.y + lift, b.z + N[i][1] * lb], B2 = [b.x + N[i][0] * rb, b.y + lift, b.z + N[i][1] * rb];
        const va = a.s / vScale, vb = b.s / vScale;
        // 三角形统一成从上往下看逆时针（正面朝上），单面材质就和游戏里的路一样受光
        const tri = (p, q, r, tp, tq, tr) => { const ny = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]); if (ny > 0) { pos.push(...p, ...q, ...r); uv.push(...tp, ...tq, ...tr); } else { pos.push(...p, ...r, ...q); uv.push(...tp, ...tr, ...tq); } };
        tri(A1, B1, A2, [0, va], [0, vb], [1, va]); tri(A2, B1, B2, [1, va], [0, vb], [1, vb]);
      }
      if (!pos.length) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const nrm = new Float32Array(pos.length); for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));   // 路面法线朝上（和游戏里的平面路一样）
      out.push(withWid(g, id));
    };
    for (const r of FAR.roads || []) {
      if (skip(r.id)) continue;
      const P = r.pts.map(p => { const [x, z, d, w = r.w, yb = 0] = p; let y = yAt(x, z, d); if (yb > 0 && r.exitY != null) y += (r.exitY + 0.035 - y) * yb; return { x, y, z, w }; });
      if (P.length < 2) continue;
      P[0].s = 0; for (let i = 1; i < P.length; i++) P[i].s = P[i - 1].s + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z);
      const N = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1; return [-dz / L, dx / L]; });
      strip(shoulder, P, N, i => [-(P[i].w / 2 + 1.2), P[i].w / 2 + 1.2], -0.03, r.id, 4);
      strip(asp, P, N, i => [-P[i].w / 2, P[i].w / 2], 0, r.id, Math.max(4, r.w));
      if (r.w >= 6.5) {
        // 白色边线：出口那头 14 m 内不画（游戏里的路没有边线，渐渐接上）
        const on = i => !r.exit || P[i].s > 14;
        for (const sd of [-1, 1]) strip(lines, P, N, i => on(i) ? (sd < 0 ? [-P[i].w / 2 + 0.22, -P[i].w / 2 + 0.36] : [P[i].w / 2 - 0.36, P[i].w / 2 - 0.22]) : [null, null], 0.004, r.id, 4);
        // 黄色虚线：按弧长切 3 m 一段
        const L = P[P.length - 1].s, at = s => { let i = 1; while (i < P.length - 1 && P[i].s < s) i++; const a = P[i - 1], b = P[i], t = (s - a.s) / ((b.s - a.s) || 1); return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, n: [N[i - 1][0] + (N[i][0] - N[i - 1][0]) * t, N[i - 1][1] + (N[i][1] - N[i - 1][1]) * t] }; };
        const pos = [];
        for (let s = r.exit ? 18 : 4; s + 3 < L - 4; s += 12) {
          const q = [at(s), at(s + 1.5), at(s + 3)];
          for (let k = 1; k < 3; k++) { const a = q[k - 1], b = q[k], h = 0.065; pos.push(a.x - a.n[0] * h, a.y + 0.006, a.z - a.n[1] * h, b.x - b.n[0] * h, b.y + 0.006, b.z - b.n[1] * h, a.x + a.n[0] * h, a.y + 0.006, a.z + a.n[1] * h, a.x + a.n[0] * h, a.y + 0.006, a.z + a.n[1] * h, b.x - b.n[0] * h, b.y + 0.006, b.z - b.n[1] * h, b.x + b.n[0] * h, b.y + 0.006, b.z + b.n[1] * h); }
        }
        if (pos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const nn = new Float32Array(pos.length); for (let i = 1; i < nn.length; i += 3) nn[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); dashes.push(withWid(g, r.id)); }
      }
    }
    // 路口：一块圆形沥青（世界坐标 UV），盖住相交处的边线 / 中线
    for (const j of FAR.junctions || []) {
      const [x, z, d, rad] = j;
      const y = yAt(x, z, d) + 0.002, seg = 20, pos = [], uv = [];
      for (let k = 0; k < seg; k++) { const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2; pos.push(x, y, z, x + Math.cos(a1) * rad, y, z + Math.sin(a1) * rad, x + Math.cos(a0) * rad, y, z + Math.sin(a0) * rad); uv.push(0.5, 0.5, 0.5 + Math.cos(a1) * rad / 8, 0.5 + Math.sin(a1) * rad / 8, 0.5 + Math.cos(a0) * rad / 8, 0.5 + Math.sin(a0) * rad / 8); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const nn = new Float32Array(pos.length); for (let i = 1; i < nn.length; i += 3) nn[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
      patches.push({ g, x, z });
    }
    const myPatches = patches.filter(p => { let best = null, bd = 1e9; for (const r of FAR.roads || []) for (const q of r.pts) { const dd = (q[0] - p.x) ** 2 + (q[1] - p.z) ** 2; if (dd < bd) { bd = dd; best = r; } } return best && !skip(best.id); }).map(p => withWid(p.g, NEWID));
    const asphaltM = () => { if (S.roadMat) { const m = S.roadMat.clone(); m.side = THREE.FrontSide; m.color = S.roadMat.color.clone(); return m; } return new THREE.MeshLambertMaterial({ color: 0x3a3936 }); };
    const po = (m, f) => { m.polygonOffset = true; m.polygonOffsetFactor = f; m.polygonOffsetUnits = f * 4; return m; };
    if (asp.length) {
      add(new THREE.Mesh(merge(shoulder), po(new THREE.MeshLambertMaterial({ color: 0x38342d }), -1)), 'shoulder');
      add(new THREE.Mesh(merge(asp), po(asphaltM(), -2)), 'roads');
      if (lines.length) add(new THREE.Mesh(merge(lines), po(new THREE.MeshLambertMaterial({ color: 0xcfcfc6 }), -3)), 'roadedge');
      if (dashes.length) add(new THREE.Mesh(merge(dashes), po(upNormal(new THREE.MeshLambertMaterial({ color: 0xc9a43a, side: THREE.DoubleSide })), -3)), 'roadline');
      if (myPatches.length) add(new THREE.Mesh(merge(myPatches), po(upNormal((() => { const m = asphaltM(); m.side = THREE.DoubleSide; return m; })()), -4)), 'junctions');
      st.roads = asp.length;
    }
  }
  // ---------------------------------------------------------------- 水塔（四腿球罐）+ 电台塔（三角桁架）
  const lights = [];
  {
    const out = [];
    const W = FAR.waterTower;
    if (W && !skip(W.id)) {
      const y0 = edgeY(W.x, W.z) + W.y - 0.3, top = y0 + 22;
      const prof = [[0.01, -2.4], [2.6, -1.9], [4.3, -0.6], [5, 1.2], [5, 4.6], [4.6, 5.4], [2.4, 6.9], [0.5, 7.6], [0.01, 7.9]].map(([r, y]) => new THREE.Vector2(r, y));
      const tank = new THREE.LatheGeometry(prof, 18); tank.translate(W.x, top, W.z); out.push(withWid(tank.toNonIndexed(), W.id));
      const ring = new THREE.TorusGeometry(5.5, 0.08, 4, 24); ring.rotateX(Math.PI / 2); ring.translate(W.x, top + 0.2, W.z); out.push(withWid(ring.toNonIndexed(), W.id));
      const legs = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sz]) => [new THREE.Vector3(W.x + sx * 5.6, y0, W.z + sz * 5.6), new THREE.Vector3(W.x + sx * 3.4, top + 0.6, W.z + sz * 3.4)]);
      for (const [a, b] of legs) bar(out, a, b, 0.42, W.id);
      for (const t of [0.3, 0.62]) { const p = legs.map(([a, b]) => a.clone().lerp(b, t)); for (let k = 0; k < 4; k++) bar(out, p[k], p[[1, 3, 0, 2][k]], 0.16, W.id); }
      for (let k = 0; k < 4; k++) { const [a1, b1] = legs[k], [a2, b2] = legs[[1, 3, 0, 2][k]]; bar(out, a1.clone().lerp(b1, 0.02), a2.clone().lerp(b2, 0.3), 0.07, W.id); bar(out, a1.clone().lerp(b1, 0.3), a2.clone().lerp(b2, 0.62), 0.07, W.id); }
      const riser = new THREE.CylinderGeometry(0.7, 0.7, top - y0, 10); riser.translate(W.x, y0 + (top - y0) / 2, W.z); out.push(withWid(riser.toNonIndexed(), W.id));
    }
    for (const T of FAR.radio || []) {
      if (skip(T.id)) continue;
      const y0 = edgeY(T.x, T.z) + T.y - 0.3, H = T.h;
      const leg = k => { const a = k * Math.PI * 2 / 3; return h => { const r = 1.5 - h / H * 0.9; return new THREE.Vector3(T.x + Math.cos(a) * r, y0 + h, T.z + Math.sin(a) * r); }; };
      const L = [leg(0), leg(1), leg(2)];
      for (const l of L) bar(out, l(0), l(H), 0.14, T.id);
      for (let h = 0; h < H - 0.1; h += 3) for (let k = 0; k < 3; k++) { bar(out, L[k](h), L[(k + 1) % 3](h), 0.06, T.id); bar(out, L[k](h), L[(k + 1) % 3](Math.min(H, h + 3)), 0.05, T.id); }
      const ant = new THREE.CylinderGeometry(0.06, 0.06, 4, 5); ant.translate(T.x, y0 + H + 2, T.z); out.push(withWid(ant.toNonIndexed(), T.id));
      for (const f of [1, 0.66, 0.33]) lights.push({ x: T.x, y: y0 + H * f + (f === 1 ? 4.1 : 0), z: T.z, id: T.id, ph: T.id * 0.37 });
    }
    if (out.length) add(new THREE.Mesh(merge(out), new THREE.MeshLambertMaterial({ color: 0x8a8e8c })), 'towers');
  }
  // 航空障碍灯：红色，雾里也看得见（fog: false），1 秒一闪
  if (lights.length) {
    const g = new THREE.IcosahedronGeometry(0.55, 1);
    const m = new THREE.MeshBasicMaterial({ color: 0xff2a1a, fog: false, toneMapped: false, transparent: true });
    const im = new THREE.InstancedMesh(g, m, lights.length); const wid = new Float32Array(lights.length), M = new THREE.Matrix4();
    lights.forEach((l, i) => { M.makeTranslation(l.x, l.y, l.z); im.setMatrixAt(i, M); wid[i] = l.id; });
    g.setAttribute('wid', new THREE.InstancedBufferAttribute(wid, 1)); im.computeBoundingSphere();
    im.onBeforeRender = () => { const t = performance.now() / 1000; m.opacity = 0.25 + 0.75 * Math.max(0, Math.sin(t * Math.PI * 1.0)) ** 3; };
    add(im, 'lights'); st.lights = lights.length;
  }
  return grp;
  };
  const game = new THREE.Group(); game.name = 'far-world:game'; group.add(game);
  // 按方位分四块（N / E / S / W，各自一套网格）：视锥剔除才剔得掉身后那一半；同一种材质的程序共用，不多编着色器
  //   每块记一个包围矩形（rect）：镜头离这块比雾的可见距离还远时整块不画（雨夜的 m04 林子里基本整圈都在雾外）
  const sec = new Map(), rect = {};
  { const side = (x, z) => { const dx = x < R.x0 ? R.x0 - x : x > R.x1 ? x - R.x1 : 0, dz = z < R.z0 ? R.z0 - z : z > R.z1 ? z - R.z1 : 0; return dx > dz ? (x < R.x0 ? 'W' : 'E') : (z < R.z0 ? 'N' : 'S'); };
    const put = (id, k, x0, z0, x1 = x0, z1 = z0) => { sec.set(id, k); const r = rect[k] || (rect[k] = [1e9, 1e9, -1e9, -1e9]); r[0] = Math.min(r[0], x0); r[1] = Math.min(r[1], z0); r[2] = Math.max(r[2], x1); r[3] = Math.max(r[3], z1); };
    const at = (id, x, z) => put(id, side(x, z), x, z);
    for (const t of FAR.tiles) put(t.id, side((t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2), t.x0, t.z0, t.x1, t.z1);
    for (const t of FAR.trees) at(t[5], t[0], t[1]);
    if (FAR.corn) for (const c of FAR.corn.chunks) { const k = side(c.p[0][0], c.p[0][1]); for (const p of c.p) put(c.id, k, p[0], p[1]); }
    for (const p of FAR.rail || []) for (const s of p) { const k = side(s.pts[0][0], s.pts[0][1]); for (const q of s.pts) put(s.id, k, q[0], q[1]); }
    for (const p of FAR.poles || []) at(p.id, p.x, p.z);
    if (FAR.waterTower) at(FAR.waterTower.id, FAR.waterTower.x, FAR.waterTower.z);
    for (const r of FAR.radio || []) at(r.id, r.x, r.z);
    for (const r of FAR.roads || []) { const k = side(r.pts[0][0], r.pts[0][1]); for (const q of r.pts) put(r.id, k, q[0], q[1]); } }
  const sectors = [];
  for (const k of ['N', 'E', 'S', 'W']) { const grp = layer(k, id => sec.get(id) === k); game.add(grp); sectors.push({ k, grp, rect: rect[k] || [0, 0, 0, 0], cull: grp.children.filter(m => !m.name.endsWith(':lights')) }); }
  const extra = { name: 'X', meshes: [] };
  const addX = (mesh, kind, alpha = null) => { mesh.castShadow = false; mesh.receiveShadow = false; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.name = 'far:X:' + kind; farFog(mesh.material, kind); game.add(mesh); parts.push({ mesh, kind, alpha, layer: 'X' }); extra.meshes.push(mesh); return mesh; };
  const sx = stats.X = {};

  // ---------------------------------------------------------------- 补位面片树：地图本体里真树 70 m（雨天 44 m）外整格隐藏，
  //   隐藏的那几格用同一棵树位置上的面片树顶上，镇子 / 林道和远景树之间不再空出一圈；真树那一格显示时面片塌掉（CULL_VS 的 uCull）
  if (S.treeSpots && qs.get('worldfill') !== '0') {
    const KIND = {}, WID = [0.42, 0.58], CELL = 12;   // 松 / 冷杉的补位也换成 3D 树（loadOaks），面片补位不再用
    const list = S.treeSpots.filter(s => KIND[s.f] != null);
    if (list.length) {
      const g = crossGeo(); const cell = new Float32Array(list.length), cc = new Float32Array(list.length * 2), wid = new Float32Array(list.length).fill(NEWID);
      const m = cardMat(atlasT, 4, 'far-impostor', true);
      const im = new THREE.InstancedMesh(g, m, list.length);
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color(); seed = 6262;
      list.forEach((s, i) => {
        const k = KIND[s.f], w = s.h * WID[k];
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.r);
        M.compose(new THREE.Vector3(s.x, S.terrainY(s.x, s.z) - 0.05, s.z), q, new THREE.Vector3(w, s.h, w)); im.setMatrixAt(i, M);
        const v = 0.62 + rnd() * 0.3; im.setColorAt(i, col.setRGB(v, v * (0.96 + rnd() * 0.06), v * 0.92));
        cell[i] = k; cc[i * 2] = (Math.floor(s.x / CELL) + 0.5) * CELL; cc[i * 2 + 1] = (Math.floor(s.z / CELL) + 0.5) * CELL;
      });
      g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 1)); g.setAttribute('aCC', new THREE.InstancedBufferAttribute(cc, 2)); g.setAttribute('wid', new THREE.InstancedBufferAttribute(wid, 1));
      im.computeBoundingSphere(); addX(im, 'impostors', m.map); sx.impostors = list.length;
    }
  }

  // ---------------------------------------------------------------- 外围地面：远景环带外缘再往外铺到 1.4 km（很粗的网格），
  //   高处 / 俯瞰机位不再看到「一块桌面模型」的边和下面的黑；内圈塞在环带外缘下面 0.4 m，被环带的裙边盖住
  if (FAR.tiles.length) {
    let ox0 = 1e9, oz0 = 1e9, ox1 = -1e9, oz1 = -1e9; for (const T of FAR.tiles) { ox0 = Math.min(ox0, T.x0); oz0 = Math.min(oz0, T.z0); ox1 = Math.max(ox1, T.x1); oz1 = Math.max(oz1, T.z1); }
    extra.outer = [ox0, oz0, ox1, oz1];
    const tileAt = (x, z) => FAR.tiles.find(T => x >= T.x0 - 0.01 && x <= T.x1 + 0.01 && z >= T.z0 - 0.01 && z <= T.z1 + 0.01);
    const hAt = (x, z) => { const T = tileAt(x, z); if (!T) return edgeY(x, z); const a = Math.round(cl((x - T.x0) / (T.x1 - T.x0), 0, 1) * T.nx), b = Math.round(cl((z - T.z0) / (T.z1 - T.z0), 0, 1) * T.nz); return edgeY(x, z) + T.h[b * (T.nx + 1) + a]; };
    const STEP = 40, E = [-1.5, 300, 800, 1600, 3000];   // 1.2 km 环带外面：DEM 外缘慢慢回到平均高度（不再加假的正弦起伏）
    const per = []; // 内圈矩形上一圈采样参数：[边, t]
    const sides = [[ox0, oz0, ox1, oz0], [ox1, oz0, ox1, oz1], [ox1, oz1, ox0, oz1], [ox0, oz1, ox0, oz0]];
    sides.forEach((sd, si) => { const L = Math.hypot(sd[2] - sd[0], sd[3] - sd[1]), n = Math.max(2, Math.ceil(L / STEP)); for (let j = 0; j < n; j++) per.push([si, j / n]); });
    const ptAt = (si, t, e) => { const x0 = ox0 - e, z0 = oz0 - e, x1 = ox1 + e, z1 = oz1 + e; const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], a = c[si], b = c[(si + 1) % 4]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    const h0 = per.map(([si, t]) => { const [x, z] = ptAt(si, t, E[0]); return hAt(x, z); });
    const hm = h0.reduce((s, v) => s + v, 0) / h0.length;
    const P = [], C = [], U = [], AG = [], idx = [], NP = per.length;
    E.forEach((e, ri) => per.forEach(([si, t], j) => {
      const [x, z] = ptAt(si, t, e), k = ri === 0 ? 0 : ss(e, 0, 1500);
      const y = h0[j] * (1 - k) + hm * k - 0.4;
      P.push(x, y, z); const pf = parcelForestRT(x, z), gr = !pf && grassMap && groundM ? 1 : 0, c = pf ? canopyColG(x, z) : gr ? grassCol(x, z, 300) : groundCol(x, z), dk = 1 - 0.2 * k; C.push(...c.map(v => v * dk)); U.push(...groundUV(x, z)); AG.push(gr);
    }));
    for (let ri = 0; ri < E.length - 1; ri++) for (let j = 0; j < NP; j++) { const a = ri * NP + j, b = ri * NP + (j + 1) % NP, c = a + NP, d = b + NP; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('aGrass', new THREE.Float32BufferAttribute(AG, 1)); g.setIndex(idx); g.computeVertexNormals();
    const ng = g.toNonIndexed(); ng.setAttribute('wid', new THREE.Float32BufferAttribute(new Float32Array(ng.attributes.position.count).fill(NEWID), 1)); ng.computeBoundingSphere();
    extra.apron = addX(groundMesh(ng), 'apron'); sx.apronTris = ng.attributes.position.count / 3;
  }

  // ---------------------------------------------------------------- 地平线雾光：跟着镜头的一个大球，只画在天空像素上（不写深度、透明队列、深度测试），
  //   地平线处 = 当前雾色，往上 ~17° 淡到背景。雾里的远景本来就会融成雾色，天空却是近黑的背景色，
  //   所以以前远处的树和山是「比天空亮的灰蓝剪影」、像贴的纸片；现在地平线和雾一个颜色，暗的树和山脊反过来压在雾光前面
  let dome = null;
  if (!probe && qs.get('worldsky') !== '0') {
    const g = new THREE.SphereGeometry(1, 36, 28); const p = g.attributes.position, ca = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) { const a = 1 - ss(p.getY(i), -0.01, 0.3); ca.set([1, 1, 1, a * a * (3 - 2 * a)], i * 4); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(ca, 4));
    const m = new THREE.MeshBasicMaterial({ color: 0x0d131b, vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.BackSide });
    dome = new THREE.Mesh(g, m); dome.name = 'far:sky'; dome.frustumCulled = false; dome.renderOrder = -10; dome.castShadow = dome.receiveShadow = false;
    game.add(dome); sx.sky = 1;
  }

  // 每帧（主场景的透视相机，渲染列表建之前）：雾外整块不画、补位树 / 面片的距离 uniform、雾光球跟镜头
  const tick = cam => {
    if (!cam || !cam.isPerspectiveCamera) return;
    const fog = S.scene.fog, dens = fog && fog.isFogExp2 ? fog.density : 0;
    const vis = dens > 0 ? Math.min(3000, 2.15 / dens) : 3000;
    FU.uVis.value = vis; FU.uCull.value = S.cullD || 0;
    // 雾薄（白天 / 远处看得见）的时候镜头远裁剪面跟着放远，1:1 的真实地形才看得到地平线；第一章的夜雾（可见距离 < 260 m）下一点不变
    { const need = Math.min(3200, vis * 1.05); if (need > cam.far + 1) { cam.far = need; cam.updateProjectionMatrix(); } }
    const visFar = vis / Math.max(0.2, 1 - FU.uFK.value);   // 出界距离 ≤ 镜头距离，所以有效雾深 ≥ (1 − uFK) × 距离
    const cx = cam.position.x, cz = cam.position.z;
    for (const s of sectors) { const r = s.rect, dx = Math.max(r[0] - cx, 0, cx - r[2]), dz = Math.max(r[1] - cz, 0, cz - r[3]); const on = dx * dx + dz * dz < visFar * visFar; for (const m of s.cull) m.visible = on; }
    if (extra.apron) { const o = extra.outer, din = Math.max(0, Math.min(cx - o[0], o[2] - cx, cz - o[1], o[3] - cz)); extra.apron.visible = din < visFar; }
    // 3D 近景树块：块离镜头比 uNear 还远就整块不画（远处是烘焙面片）
    for (const c of chunks3d) { const d = Math.hypot(c.cx - cx, c.cz - cz); c.mesh.visible = d - c.r < FU.uNear.value; }
    if (dome) {
      dome.position.copy(cam.position); dome.scale.setScalar(cam.far * 0.92); dome.updateMatrix(); dome.matrixWorld.multiplyMatrices(dome.parent.matrixWorld, dome.matrix);
      if (fog) dome.material.color.copy(fog.color);
    }
  };
  // 过场一开始（L.inCine）就把远景藏起来：场景 onBeforeRender 在 three 建渲染列表之前调用，所以过场的第一帧就已经不画
  const inCine = () => { const L = window.__lvl; return !!(L && L.S === S && (L.inCine || L.skipping)); };
  const FWo = { cineDraws: 0, cineFrames: 0, frames: 0 };
  if (!probe) {
    const prev = S.scene.onBeforeRender;
    S.scene.onBeforeRender = function (...a) { const c = inCine(); group.visible = !c; FWo.frames++; if (c) FWo.cineFrames++; else tick(a[2]); return prev && prev.apply(this, a); };
    for (const p of [...parts, ...(dome ? [{ mesh: dome }] : [])]) { const ob = p.mesh.onBeforeRender; p.mesh.onBeforeRender = function (...a) { if (inCine()) FWo.cineDraws++; return ob && ob.apply(this, a); }; }
  }
  S.scene.add(group);
  // ---------------------------------------------------------------- 3D 橡树 / 榆树（镇子同款 oak_medium / elm_medium 的低模）：
  //   远景树的第 4 格（以前是代码画的圆点橡树面片），和镇子真树 70 m 外隐藏后的橡树 / 榆树补位
  const hookCine = mesh => { if (probe) return; const ob = mesh.onBeforeRender; mesh.onBeforeRender = function (...a) { if (inCine()) FWo.cineDraws++; return ob && ob.apply(this, a); }; };
  // ---------------------------------------------------------------- 远景树 = 镇子同款 3D 树（pine_tall / fir_medium / oak_medium / elm_medium）：
  //   · 离镜头 NEAR3D 以内：3D 低模（叶片卡片稀疏化，见 lodTree）
  //   · 更远：把同一棵 3D 低模在加载时烘成两张正交侧视图（0° / 90°，不受光的反照率），贴到交叉面片上 —— 长得和 3D 树一样，每棵只有 4 个三角形
  //   · 镇子真树 70 m（雨天 44 m）外隐藏后的补位也用这套烘出来的面片
  const TREE3D = ['pine_tall', 'fir_medium', 'oak_medium', 'elm_medium'], NEAR3D = 40;
  FU.uNear.value = NEAR3D;
  const oakFill = (S.treeSpots || []).filter(s => TREE3D.includes(s.f));
  const loadOaks = (oakSlots.length || oakFill.length) && qs.get('world3d') !== '0' && S.renderer ? (() => {
    const ld = new GLTFLoader();
    const LP = f => /pine|fir/.test(f) ? [2, 1.2] : [2, 1.3];   // 近景低模：叶片留一半、只放大一点（放太大会看到一张张方形的叶片卡）
    return Promise.all(TREE3D.map(f => ld.loadAsync(`./assets/trees/${f}.glb`).then(g => { g.__name = f; return [f, lodTree(g, LP(f)[0], LP(f)[1], 0.42)]; }).catch(e => { console.warn('far 3d tree', f, e && e.message); return [f, null]; }))).then(list => {
      const LOD = Object.fromEntries(list.filter(([, v]) => v)); const names = TREE3D.filter(f => LOD[f]); if (!names.length) return;
      const B = bakeCards(S.renderer, names.map(f => LOD[f])); FWo.bake = B;
      const SP = Object.fromEntries(names.map((f, i) => [f, i]));
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
      // 3D 近景：按 90 m 分块，块离镜头 > NEAR3D 整块不画，块里离镜头 > NEAR3D 的那几棵在顶点着色器里塌掉（那里由面片接手）
      const build3d = (f, all, grp, lname) => {
        if (!LOD[f] || !all.length) return 0; let tris = 0; const LV = LOD[f];
        const CH = 90, byC = new Map(); for (const it of all) { const k = Math.floor(it.x / CH) + ',' + Math.floor(it.z / CH); if (!byC.has(k)) byC.set(k, []); byC.get(k).push(it); }
        const mats = LV.map(pt => cullMat(pt.mat.clone(), 'far3d:' + f + (pt.leaf ? ':leaf' : ':bark'), false, true));
        for (const items of byC.values()) {
          let cx = 0, cz = 0; for (const it of items) { cx += it.x; cz += it.z; } cx /= items.length; cz /= items.length;
          let r = 0; for (const it of items) r = Math.max(r, Math.hypot(it.x - cx, it.z - cz) + it.sy * 0.5);
          LV.forEach((pt, pi) => {
            const g = pt.g.clone(), wid = new Float32Array(items.length);
            const im = new THREE.InstancedMesh(g, mats[pi], items.length);
            items.forEach((it, i) => { q.setFromAxisAngle(Y, it.r); M.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.sx, it.sy, it.sx)); im.setMatrixAt(i, M); wid[i] = it.id; });
            g.setAttribute('wid', new THREE.InstancedBufferAttribute(wid, 1));
            im.computeBoundingSphere(); im.castShadow = im.receiveShadow = false; im.matrixAutoUpdate = false; im.name = 'far:' + lname + ':3d-' + f + (pt.leaf ? '-leaf' : '-bark');
            grp.add(im); parts.push({ mesh: im, kind: '3d-' + f, alpha: null, layer: lname }); hookCine(im);
            chunks3d.push({ mesh: im, cx, cz, r });
            tris += pt.tris * items.length;
          });
        }
        return tris;
      };
      // 烘焙面片：一组（一个方位块 / 补位）一个 InstancedMesh；朝向和 3D 那棵一样，面片的宽高按烘焙时的取景框缩放
      const buildCards = (all, grp, lname, impostor) => {
        if (!all.length) return null;
        const g = crossGeo2(), cell = new Float32Array(all.length), wid = new Float32Array(all.length), cc = impostor ? new Float32Array(all.length * 2) : null;
        const m = bakedMat(B.tex, names.length, impostor);
        const im = new THREE.InstancedMesh(g, m, all.length);
        all.forEach((it, i) => { const s = SP[it.f], fr = B.frame[s]; q.setFromAxisAngle(Y, it.r); M.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.sx * fr[0], it.sy * fr[1], it.sx * fr[0])); im.setMatrixAt(i, M); cell[i] = s; wid[i] = it.id; if (cc) { cc[i * 2] = it.cc[0]; cc[i * 2 + 1] = it.cc[1]; } });
        g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 1)); g.setAttribute('wid', new THREE.InstancedBufferAttribute(wid, 1)); if (cc) g.setAttribute('aCC', new THREE.InstancedBufferAttribute(cc, 2));
        im.computeBoundingSphere(); im.castShadow = im.receiveShadow = false; im.matrixAutoUpdate = false; im.name = 'far:' + lname + ':baked' + (impostor ? '-fill' : '');
        grp.add(im); parts.push({ mesh: im, kind: impostor ? 'baked-fill' : 'baked', alpha: null, layer: lname }); hookCine(im);
        const s = sectors.find(s => s.grp === grp); if (s) s.cull.push(im);
        return im;
      };
      seed = 9191; let n = 0, tris = 0, cards = 0;
      for (const sl of oakSlots) {
        const by = {}, flat = [];
        for (const t of sl.trees) {
          const [x, z, d, h, kind, id] = t;
          const f = kind === 0 ? 'pine_tall' : kind === 1 ? 'fir_medium' : (rnd() < 0.6 || !LOD.elm_medium ? 'oak_medium' : 'elm_medium');
          if (!LOD[f]) continue;
          const sc = h * (0.85 + rnd() * 0.2), it = { f, x, y: edgeY(x, z) + d - 0.3, z, r: rnd() * Math.PI * 2, sx: sc * (0.9 + rnd() * 0.2), sy: sc, id };
          (by[f] = by[f] || []).push(it); flat.push(it);
        }
        if (buildCards(flat, sl.grp, sl.lname, false)) cards += flat.length;
        for (const f in by) { tris += build3d(f, by[f], sl.grp, sl.lname); n += by[f].length; }
      }
      // 补位：位置、朝向、大小和 plantTrees 里那棵真树一样（i 是它在同种树里的序号）
      const CELL = 12, fill = [];
      for (const f of names) S.treeSpots.filter(s => s.f === f).forEach((s, i) => { const w = s.h * (0.9 + ((i * 37) % 10) / 50); fill.push({ f, x: s.x, y: S.terrainY(s.x, s.z) - 0.05, z: s.z, r: s.r, sx: w, sy: s.h, id: NEWID, cc: [(Math.floor(s.x / CELL) + 0.5) * CELL, (Math.floor(s.z / CELL) + 0.5) * CELL] }); });
      if (buildCards(fill, game, 'X', true)) cards += fill.length;
      stats.X.trees3d = n; stats.X.trees3dTris = tris; stats.X.bakedCards = cards; stats.X.bakeMs = B.ms;
    });
  })() : null;
  if (loadOaks) { S.ready = Promise.all([S.ready, loadOaks]).then(v => v[0]); FWo.ready = loadOaks; }
  group.updateMatrixWorld(true);
  stats.ms = +(performance.now() - t0).toFixed(1); stats.draws = parts.length; stats.probe = probe;
  S.farWorld = Object.assign(FWo, { group, game, parts, stats, data: FAR });
  return S.farWorld;
}
