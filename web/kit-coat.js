// kit-coat.js — 十一的外套（m10 起霍普给的旧帆布工装外套；m23 起换成麦克给的干外衣，用同一件模型）
//   复刻 lv-m10 / lv-m11m14 的穿法：外套 SkinnedMesh 绑到十一自己的骨头上，被盖住的身体三角形藏起来（不改骨骼，不改共享模型缓存）
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';

let srcP = null;
function loadCoat() {
  if (srcP) return srcP;
  const fold = new THREE.TextureLoader().loadAsync('assets/models/people/eleven_coat_folds.jpg').then(t => { t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t; }, () => null);
  srcP = Promise.all([new GLTFLoader().loadAsync('assets/models/people/eleven_coat.glb'), fold]).catch(() => [null, null]);
  return srcP;
}
const HEM = 0.5;
function coverMask(mesh) {
  const g = mesh.geometry, sk = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position;
  const names = mesh.skeleton.bones.map(b => b.name.replace(/^mixamorig:?/, ''));
  const isGown = /gown/i.test(mesh.material.name || '');
  const n = pos.count, m = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let best = -1, bw = 0;
    for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = sk.getComponent(i, k); } }
    const nm = names[best] || '', y = pos.getY(i);
    let c = false;
    if (/Hand/.test(nm) || /Head|Neck/.test(nm)) c = false;
    else if (/ForeArm|Arm$/.test(nm)) c = true;
    else if (/Spine|Shoulder/.test(nm)) c = y < 1.185;
    else if (nm === 'Hips') c = y > HEM + (isGown ? 0.03 : 0.05);
    else if (/UpLeg/.test(nm)) c = y > HEM + (isGown ? 0.03 : 0.07);
    m[i] = c ? 1 : 0;
  }
  return m;
}
function hideCovered(mesh) {
  const g0 = mesh.geometry; if (!g0.index) return null;
  const m = coverMask(mesh), src = g0.index.array, out = [];
  const groups = g0.groups.length ? g0.groups : [{ start: 0, count: src.length, materialIndex: 0 }], ng = [];
  for (const gr of groups) { const st = out.length; for (let t = gr.start; t < Math.min(src.length, gr.start + gr.count); t += 3) { const a = src[t], b = src[t + 1], c = src[t + 2]; if (!(m[a] && m[b] && m[c])) out.push(a, b, c); } ng.push({ start: st, count: out.length - st, materialIndex: gr.materialIndex }); }
  const g = new THREE.BufferGeometry();
  for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]);
  g.morphAttributes = g0.morphAttributes; g.morphTargetsRelative = g0.morphTargetsRelative;
  g.setIndex(out); if (g0.groups.length) for (const gr of ng) g.addGroup(gr.start, gr.count, gr.materialIndex);
  g.boundingBox = g0.boundingBox; g.boundingSphere = g0.boundingSphere;
  mesh.geometry = g;
  return { mesh, g0, g };
}
// 穿上 / 脱下（脱下 = 把外套藏起来、身体三角形还原）
export function makeCoat(eleven, o = {}) {
  const C = { worn: null, want: false };
  const wetK = o.wet ?? 1.0;
  C.wear = async () => {
    C.want = true;
    if (C.worn) { C.worn.parts.forEach(p => { p.visible = true; }); C.worn.hidden.forEach(h => { h.mesh.geometry = h.g; }); return; }
    const [g, ft] = await loadCoat();
    if (!g || !C.want || C.worn || !eleven.ok) return;
    eleven.root.updateMatrixWorld(true);
    const bodies = []; eleven.model.traverse(x => { if (x.isSkinnedMesh && !x.userData.coat) bodies.push(x); });
    const body = bodies.find(x => /skin/i.test(x.material.name || '')) || bodies[0]; if (!body) return;
    const byName = {}; eleven.model.traverse(x => { if (x.isBone) byName[x.name] = x; });
    const inv = {}; body.skeleton.bones.forEach((b, i) => { inv[b.name] = body.skeleton.boneInverses[i]; });
    const parts = [];
    g.scene.traverse(src => {
      if (!src.isSkinnedMesh) return;
      const mat = src.material.clone();
      if (/canvas|cord/.test(mat.name)) {
        mat.roughness = 0.95; mat.envMapIntensity = 0.45; if (mat.normalScale) mat.normalScale.set(1.15, 1.15);
        const ga = src.geometry.attributes, fold = !!(ft && (ga.uv2 || ga.foldv));
        mat.onBeforeCompile = sh => {
          const geoHasFold = fold;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + (geoHasFold ? 'attribute vec2 foldv;\nvarying vec2 vFold;' : ''))
            .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (geoHasFold ? 'vFold = foldv;' : ''));
          let fs = sh.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor *= ${wetK.toFixed(2)};`);
          if (geoHasFold) {
            sh.uniforms.foldMap = { value: ft };
            fs = fs.replace('#include <common>', '#include <common>\nvarying vec2 vFold;\nuniform sampler2D foldMap;')
              .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
              { vec4 fT = texture2D(foldMap, vFold);
                vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vFold), s1 = dFdy(vFold);
                vec3 N0 = normalize(normal), q1p = cross(q1, N0), q0p = cross(N0, q0);
                vec3 T0 = q1p * s0.x + q0p * s1.x, B0 = q1p * s0.y + q0p * s1.y;
                float det = max(dot(T0, T0), dot(B0, B0)); float sc = det == 0.0 ? 0.0 : inversesqrt(det);
                vec2 fxy = (fT.xy * 2.0 - 1.0) * vec2(1.0, -1.0);
                normal = normalize(N0 + (T0 * fxy.x + B0 * fxy.y) * sc);
                float cav = 1.0 - fT.z; diffuseColor.rgb *= 1.0 - cav * 0.32; roughnessFactor *= 1.0 - cav * 0.25; }`);
          }
          sh.fragmentShader = fs;
        };
        mat.customProgramCacheKey = () => 'kitcoat' + wetK + (fold ? 'f' : '');
      }
      // 第三套 UV 改名 foldv（three 只认 uv / uv1 / uv2 … 作内置；这里复制一份几何，不动 GLB 缓存）
      const geo = src.geometry.clone(); const ga = geo.attributes;
      if (ga.uv2 && !ga.foldv) { geo.setAttribute('foldv', ga.uv2); geo.deleteAttribute('uv2'); }
      if (ga.uv1 && !ga.wetv) { geo.setAttribute('wetv', ga.uv1); geo.deleteAttribute('uv1'); }
      const bones = src.skeleton.bones.map(b => byName[b.name] || byName['mixamorig:Hips']);
      const binv = src.skeleton.bones.map((b, i) => (inv[b.name] || src.skeleton.boneInverses[i]).clone());
      const m = new THREE.SkinnedMesh(geo, mat);
      m.name = 'eleven_coat'; m.userData.coat = true; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      body.parent.add(m); m.position.copy(body.position); m.quaternion.copy(body.quaternion); m.scale.copy(body.scale); m.updateMatrixWorld(true);
      m.bind(new THREE.Skeleton(bones, binv), body.bindMatrix.clone());
      parts.push(m);
    });
    const hidden = [];
    for (const b of bodies) if (/skin|gown/i.test(b.material.name || '')) { const h = hideCovered(b); if (h) hidden.push(h); }
    C.worn = { parts, hidden };
  };
  C.off = () => { C.want = false; if (!C.worn) return; C.worn.parts.forEach(p => { p.visible = false; }); C.worn.hidden.forEach(h => { h.mesh.geometry = h.g0; }); };
  C.ready = loadCoat();
  return C;
}
