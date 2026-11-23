// prologue-bake.js — 序章室内的烘焙光照（Blender Cycles 烘出来的光照贴图）
//
//   1. prepareBake(scene)：把室内所有静态网格按材质合并成世界坐标的大网格，
//      自动展第二套 UV（按法线主轴分面 → 连通块 → 货架装箱进一张 2048 图集），
//      同时减少绘制调用。展 UV 是确定性的：同样的场景每次得到同样的布局（有哈希校验）。
//   2. exportForBlender()：几何 + 材质反照率 / 自发光 + 灯具 → tools/blender/bake_prologue.py 烘焙。
//   3. applyLightmap()：载入 assets/prologue/lightmap_*.png（平方根编码），
//      静态材质改成“只吃光照贴图 + 环境高光”，实时灯只照角色和会动的东西。
//      角色在地上的影子由一层 ShadowMaterial 接影面补上。
import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';

export const BAKE_REGION = { x0: -3.6, x1: 14.8, z0: -7.4, z1: 11.4, y0: -0.2, y1: 3.4 };
const ATLAS = 2048, PAD = 3, MAX_D = 56;

const _v = new THREE.Vector3(), _c = new THREE.Color();
function avgColor(mat) {
  // 反照率（线性）：贴图平均色 × color
  const out = new THREE.Color(1, 1, 1);
  if (mat.color) out.copy(mat.color);
  const img = mat.map && mat.map.image;
  if (img && (img.width || img.videoWidth)) {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 8;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, 8, 8);
      const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0;
      for (let i = 0; i < 64; i++) { r += d[i * 4]; gg += d[i * 4 + 1]; b += d[i * 4 + 2]; }
      _c.setRGB(r / 64 / 255, gg / 64 / 255, b / 64 / 255, THREE.SRGBColorSpace);
      out.multiply(_c);
    } catch (e) { }
  }
  return out;
}
function isDyn(o) { for (let p = o; p; p = p.parent) if (p.userData && p.userData.dyn) return true; return false; }
function isProp(o) { for (let p = o; p; p = p.parent) if (p.userData && p.userData.prop) return true; return false; }
function visibleChain(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
function inRegion(box, R = BAKE_REGION) {
  const c = box.getCenter(_v);
  return c.x > R.x0 && c.x < R.x1 && c.z > R.z0 && c.z < R.z1 && c.y > R.y0 && c.y < R.y1;
}

// 世界坐标、非索引的三角形片段（每个材质组一份）
function piecesOf(mesh) {
  let g = mesh.geometry;
  g = g.index ? g.toNonIndexed() : g.clone();
  g.applyMatrix4(mesh.matrixWorld);
  if (!g.attributes.normal) g.computeVertexNormals();
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const groups = Array.isArray(mesh.material) && g.groups.length ? g.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
  // toNonIndexed 之后组的 start/count 仍然按“索引位置”记，正好等于顶点位置
  const out = [];
  for (const gr of groups) {
    const mat = mats[gr.materialIndex]; if (!mat) continue;
    const n = gr.count, s = gr.start;
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    for (let i = 0; i < n; i++) {
      pos[i * 3] = P.getX(s + i); pos[i * 3 + 1] = P.getY(s + i); pos[i * 3 + 2] = P.getZ(s + i);
      nrm[i * 3] = N.getX(s + i); nrm[i * 3 + 1] = N.getY(s + i); nrm[i * 3 + 2] = N.getZ(s + i);
      if (U) { uv[i * 2] = U.getX(s + i); uv[i * 2 + 1] = U.getY(s + i); }
    }
    out.push({ mat, pos, nrm, uv, mesh });
  }
  return out;
}

// 展第二套 UV：每个片段的三角形按面法线主轴（±X ±Y ±Z）分组，再按共享顶点分连通块，投影成矩形 chart
function chartsOf(piece) {
  const { pos } = piece, triN = pos.length / 9;
  const key = new Int8Array(triN);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let t = 0; t < triN; t++) {
    a.fromArray(pos, t * 9); b.fromArray(pos, t * 9 + 3); c.fromArray(pos, t * 9 + 6);
    n.subVectors(b, a).cross(c.clone().sub(a));
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    key[t] = ax >= ay && ax >= az ? (n.x > 0 ? 0 : 1) : ay >= az ? (n.y > 0 ? 2 : 3) : (n.z > 0 ? 4 : 5);
  }
  // 并查集：同主轴、共享顶点（量化到 1 mm）的三角形连成一块
  const parent = new Int32Array(triN); for (let i = 0; i < triN; i++) parent[i] = i;
  const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const vmap = new Map();
  for (let t = 0; t < triN; t++) for (let k = 0; k < 3; k++) {
    const o = t * 9 + k * 3;
    const h = key[t] + ':' + Math.round(pos[o] * 1000) + ',' + Math.round(pos[o + 1] * 1000) + ',' + Math.round(pos[o + 2] * 1000);
    const u = vmap.get(h);
    if (u === undefined) vmap.set(h, t); else { const ra = find(u), rb = find(t); if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb); }
  }
  const comps = new Map();
  for (let t = 0; t < triN; t++) { const r = find(t); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(t); }
  const charts = [];
  for (const tris of comps.values()) {
    const k = key[tris[0]];
    const proj = k < 2 ? (o => [pos[o + 2], pos[o + 1]]) : k < 4 ? (o => [pos[o], pos[o + 2]]) : (o => [pos[o], pos[o + 1]]);
    let u0 = 1e9, v0 = 1e9, u1 = -1e9, v1 = -1e9;
    for (const t of tris) for (let q = 0; q < 3; q++) { const [u, v] = proj(t * 9 + q * 3); u0 = Math.min(u0, u); v0 = Math.min(v0, v); u1 = Math.max(u1, u); v1 = Math.max(v1, v); }
    charts.push({ piece, tris, proj, u0, v0, w: u1 - u0, h: v1 - v0 });
  }
  return charts;
}

function pack(charts, d) {
  const S = ATLAS;
  const list = charts.map(c => ({ c, w: Math.max(1, Math.ceil(c.w * d)) + PAD * 2, h: Math.max(1, Math.ceil(c.h * d)) + PAD * 2 }));
  list.sort((p, q) => (q.h - p.h) || (q.w - p.w));
  let x = 0, y = 0, sh = 0;
  for (const r of list) {
    if (r.w > S || r.h > S) return null;
    if (x + r.w > S) { x = 0; y += sh; sh = 0; }
    if (y + r.h > S) return null;
    r.x = x; r.y = y; x += r.w; sh = Math.max(sh, r.h);
  }
  return list;
}

export function prepareBake(scene, region = BAKE_REGION) {
  scene.updateMatrixWorld(true);
  const cands = [], emitters = [], props = [];
  scene.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh) return;
    if (!visibleChain(o) || isDyn(o)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const box = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
    if (!inRegion(box, region)) return;
    // 小道具（旋钮、跳线、CRT、GLB 家具……）：不烘光照贴图，按材质合批后吃实时灯；导出给 Blender 只当遮挡物
    if (isProp(o)) { props.push(o); return; }
    const basic = mats.every(m => m.isMeshBasicMaterial);
    if (basic) { if (!mats.some(m => m.transparent && m.opacity < 0.05)) emitters.push(o); return; }
    if (!mats.every(m => m.isMeshStandardMaterial && !m.transparent && !(m.alphaTest > 0))) return;
    cands.push(o);
  });
  const pieces = []; for (const m of cands) pieces.push(...piecesOf(m));
  const charts = []; for (const p of pieces) charts.push(...chartsOf(p));
  // 密度：让图集大约填六成，封顶 MAX_D 像素/米
  const area = charts.reduce((s, c) => s + Math.max(c.w, 0.02) * Math.max(c.h, 0.02), 0);
  let d = Math.min(MAX_D, Math.sqrt(ATLAS * ATLAS * 0.6 / area)), placed = null;
  for (let it = 0; it < 30 && !(placed = pack(charts, d)); it++) d *= 0.93;
  if (!placed) throw new Error('lightmap atlas overflow');
  // 写第二套 UV
  for (const p of pieces) p.uv1 = new Float32Array(p.pos.length / 3 * 2);
  for (const r of placed) {
    const c = r.c, p = c.piece;
    for (const t of c.tris) for (let q = 0; q < 3; q++) {
      const vi = t * 3 + q, [u, v] = c.proj(vi * 3);
      p.uv1[vi * 2] = (r.x + PAD + (u - c.u0) * d) / ATLAS;
      p.uv1[vi * 2 + 1] = (r.y + PAD + (v - c.v0) * d) / ATLAS;
    }
  }
  // 按材质合并，替换原网格
  const byMat = new Map();
  for (const p of pieces) { if (!byMat.has(p.mat)) byMat.set(p.mat, []); byMat.get(p.mat).push(p); }
  const merged = [];
  for (const [mat, list] of byMat) {
    const geos = list.map(p => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(p.nrm, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2));
      g.setAttribute('uv1', new THREE.BufferAttribute(p.uv1, 2));
      return g;
    });
    const g = mergeGeometries(geos, false);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = list.some(p => p.mesh.castShadow); m.receiveShadow = true;
    m.userData.baked = true; m.name = 'baked:' + (mat.name || mat.uuid.slice(0, 6));
    scene.add(m); merged.push({ mesh: m, mat, pieces: list });
  }
  for (const o of cands) o.parent && o.parent.remove(o);
  // 小道具按材质合批（不带第二套 UV）
  const propMerged = [];
  {
    const pp = []; for (const o of props) pp.push(...piecesOf(o));
    const bm = new Map();
    for (const p of pp) { if (!bm.has(p.mat)) bm.set(p.mat, []); bm.get(p.mat).push(p); }
    for (const [mat, list] of bm) {
      const g = mergeGeometries(list.map(p => {
        const q = new THREE.BufferGeometry();
        q.setAttribute('position', new THREE.BufferAttribute(p.pos, 3));
        q.setAttribute('normal', new THREE.BufferAttribute(p.nrm, 3));
        q.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2));
        return q;
      }), false);
      const m = new THREE.Mesh(g, mat);
      m.castShadow = !mat.isMeshBasicMaterial && !mat.transparent; m.receiveShadow = true;
      m.renderOrder = list[0].mesh.renderOrder || 0;
      m.name = 'prop:' + (mat.name || mat.uuid.slice(0, 6));
      scene.add(m); propMerged.push({ mesh: m, mat });
    }
    for (const o of props) o.parent && o.parent.remove(o);
  }
  // 哈希：三角形数 + chart 布局
  let hsh = 0; const mix = v => { hsh = (Math.imul(hsh ^ v, 2654435761) >>> 0); };
  for (const r of placed) { mix(r.x); mix(r.y); mix(r.w); mix(r.h); }
  const tri = pieces.reduce((s, p) => s + p.pos.length / 9, 0); mix(tri);
  const hash = hsh.toString(16) + '-' + tri;

  const B = { merged, emitters, propMerged, charts: placed.length, density: d, hash, tri, atlas: ATLAS, applied: false, mats: [], shadowK: { value: 0.65 } };

  // ---- 导出给 Blender
  B.exportForBlender = (lights, lensMats) => {
    const meshes = [], mats = [], floats = [];
    const matIndex = new Map();
    const addMat = (m, emitOnly) => {
      if (matIndex.has(m)) return matIndex.get(m);
      const alb = avgColor(m), em = new THREE.Color(0, 0, 0);
      let es = 0;
      if (m.isMeshBasicMaterial) { em.copy(alb); es = m.userData.bakeEmit ?? 1.2; }
      else if (m.emissive && m.emissiveIntensity > 0 && !lensMats.includes(m)) {
        em.copy(m.emissive); es = m.emissiveIntensity;
        if (m.emissiveMap) em.multiply(avgColor({ color: new THREE.Color(1, 1, 1), map: m.emissiveMap }));
      }
      const e = { name: m.name || ('m' + mats.length), albedo: emitOnly ? [0, 0, 0] : alb.toArray().map(v => +v.toFixed(4)), emit: em.toArray().map(v => +(v * es).toFixed(4)),
        rough: m.roughness ?? 0.8, metal: m.metalness ?? 0 };
      matIndex.set(m, mats.length); mats.push(e); return mats.length - 1;
    };
    let off = 0;
    for (const { mesh, mat } of merged) {
      const g = mesh.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv1;
      for (let i = 0; i < P.count; i++) floats.push(P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i), U.getX(i), U.getY(i));
      meshes.push({ name: mesh.name, mat: addMat(mat, false), count: P.count, offset: off, bake: true }); off += P.count;
    }
    for (const o of emitters) {
      for (const p of piecesOf(o)) {
        const n = p.pos.length / 3;
        for (let i = 0; i < n; i++) floats.push(p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2], p.nrm[i * 3], p.nrm[i * 3 + 1], p.nrm[i * 3 + 2], 0, 0);
        meshes.push({ name: o.name || 'emitter', mat: addMat(p.mat, true), count: n, offset: off, bake: false }); off += n;
      }
    }
    // 道具：只当遮挡 / 反弹面（不烘），自发光的屏幕、指示灯照样发光
    for (const { mesh, mat } of propMerged) {
      if (mat.transparent) continue;
      const g = mesh.geometry, P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++) floats.push(P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i), 0, 0);
      meshes.push({ name: mesh.name, mat: addMat(mat, false), count: P.count, offset: off, bake: false }); off += P.count;
    }
    const bin = new Float32Array(floats);
    const json = { version: 1, hash, atlas: ATLAS, density: +d.toFixed(2), meshes, materials: mats, lights };
    let s = ''; const u8 = new Uint8Array(bin.buffer); for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return { json: JSON.stringify(json), bin64: btoa(s) };
  };

  // ---- 运行时：套上光照贴图
  B.applyLightmap = (tex, meta) => {
    if (!meta || meta.hash !== hash) { console.warn('prologue lightmap: hash mismatch', meta && meta.hash, hash); return false; }
    tex.channel = 1; tex.flipY = true; tex.colorSpace = THREE.NoColorSpace;
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    const base = Math.PI * meta.K;
    for (const e of merged) {
      const m = e.mat.clone();
      m.lightMap = tex; m.lightMapIntensity = base; m.userData.lmBase = base;
      m.onBeforeCompile = sh => {
        sh.uniforms.uShadowK = B.shadowK;
        sh.fragmentShader = 'uniform float uShadowK;\n' + sh.fragmentShader.replace('#include <lights_fragment_maps>',
          // 静态面的光全部来自光照贴图：实时直射光 / 半球光清零（高光留一点，地面打蜡的反光要靠它）
          'reflectedLight.directDiffuse = vec3(0.0); reflectedLight.directSpecular *= 0.25; irradiance = vec3(0.0);\n'
          + 'float lmShadow = 1.0;\n#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0\n'
          + ' lmShadow = getShadow( spotShadowMap[ 0 ], spotLightShadows[ 0 ].shadowMapSize, spotLightShadows[ 0 ].shadowBias, spotLightShadows[ 0 ].shadowRadius, vSpotLightCoord[ 0 ] );\n#endif\n'
          + THREE.ShaderChunk.lights_fragment_maps
            .replace('lightMapTexel.rgb * lightMapIntensity', 'lightMapTexel.rgb * lightMapTexel.rgb * lightMapIntensity * mix( 1.0, lmShadow, uShadowK )')
            .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', ''));
      };
      m.customProgramCacheKey = () => 'baked2';
      e.mesh.material = m; e.mesh.castShadow = false; B.mats.push(m);   // 静态面不进阴影图：阴影图里只有角色和会动的东西
    }
    B.applied = true;
    return true;
  };
  B.setGain = k => { for (const m of B.mats) m.lightMapIntensity = m.userData.lmBase * k; };
  return B;
}
