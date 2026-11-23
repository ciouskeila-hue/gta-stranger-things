// props.js — 关卡里摆真实道具（assets/props/*.glb，来自 Poly Haven，CC0，照片扫描）
//
//   addProp(S, id, { x, z, y?, ry?, fit?: { h | w | d }, s?, solid?, pad?, name?, onReady? })
//   scatter(S, id, [[x, z, ry, s], ...], { fit?, solid?, sink? })   重复的植被 / 石头：实例化（一个子网格一次绘制）
//   S.propsReady = resolveProps(S)                                   搭景函数最后调一次；返回 Promise
// 每关自己加载、自己释放：模板只在这一关里共享几何 / 材质 / 贴图，关卡结束时随场景一起释放。
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';

const BASE = './assets/props/';

export function addProp(S, id, o = {}) { (S._props || (S._props = [])).push({ kind: 'one', id, o }); }
export function scatter(S, id, list, o = {}) { (S._props || (S._props = [])).push({ kind: 'many', id, list, o }); }

export function resolveProps(S) {
  const reqs = S._props || [];
  S._props = [];                       // 先取走：同一关里第二次调用不会把前一批再摆一遍
  const ids = [...new Set(reqs.map(r => r.id))];
  const loader = new GLTFLoader();
  const tpl = new Map();
  S.propNodes = S.propNodes || {};
  return Promise.all(ids.map(id => loader.loadAsync(BASE + id + '.glb').then(g => {
    const root = g.scene; root.updateMatrixWorld(true);
    root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { if (m.map) m.map.anisotropy = 4; if (m.transparent && m.opacity > 0.98) m.transparent = false; } } });
    const box = new THREE.Box3().setFromObject(root);
    tpl.set(id, { root, box, size: box.getSize(new THREE.Vector3()) });
  }).catch(e => console.warn('prop load failed', id, e && e.message)))).then(() => {
    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
    const gy = (x, z) => S.groundY ? S.groundY(x, z) : 0;
    const scaleOf = (t, o) => {
      if (o.s) return o.s;
      const f = o.fit; if (!f) return 1;
      if (f.h) return f.h / Math.max(1e-4, t.size.y);
      if (f.w) return f.w / Math.max(1e-4, t.size.x);
      if (f.d) return f.d / Math.max(1e-4, t.size.z);
      return 1;
    };
    for (const r of reqs) {
      const t = tpl.get(r.id); if (!t) continue;
      if (r.kind === 'one') {
        const o = r.o, s = scaleOf(t, o);
        const g = new THREE.Group(); g.name = 'prop:' + r.id;
        const inner = t.root.clone(true);
        // 模型底面中心对到原点
        const cx = (t.box.min.x + t.box.max.x) / 2, cz = (t.box.min.z + t.box.max.z) / 2;
        inner.position.set(-cx, -t.box.min.y, -cz);
        g.add(inner);
        g.scale.setScalar(s);
        if (o.rx) g.rotation.x = o.rx; if (o.rz) g.rotation.z = o.rz;
        g.rotation.y = o.ry || 0;
        const y = o.y != null ? o.y : gy(o.x, o.z);
        g.position.set(o.x, y + (o.yOff || 0), o.z);
        g.userData.prop = !o.dyn; if (o.dyn) g.userData.dyn = true;
        (o.parent || S.scene).add(g);
        g.updateMatrixWorld(true);
        if (o.solid !== false && !o.parent) {
          const b = new THREE.Box3().setFromObject(g), p = o.pad ?? 0.02;
          if (b.max.y - b.min.y > (o.minSolidH ?? 0.25)) S.solids.push([b.min.x - p, b.min.z - p, b.max.x + p, b.max.z + p]);
        }
        if (o.name) S.propNodes[o.name] = g;
        if (o.onReady) o.onReady(g, t);
      } else {
        const o = r.o, s0 = scaleOf(t, o), list = r.list;
        const meshes = []; t.root.traverse(m => { if (m.isMesh) meshes.push(m); });
        // 按 16 m 的格子分块：每块一个 InstancedMesh（视锥裁剪 + 距离裁剪 + 只有近处的投影）
        const CELL = o.cell || 16, cells = new Map();
        list.forEach(it => { const k = Math.floor(it[0] / CELL) + ',' + Math.floor(it[1] / CELL); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(it); });
        for (const m of meshes) {
          let mat = m.material;
          // 植被在手电直射下太鲜：压暗、去点饱和（tint = 亮度倍数）
          if (o.tint) { mat = mat.clone(); const hsl = {}; mat.color.getHSL(hsl); mat.color.setHSL(hsl.h, hsl.s * 0.7, hsl.l).multiplyScalar(o.tint); }
          const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
          geo.translate(-(t.box.min.x + t.box.max.x) / 2, -t.box.min.y, -(t.box.min.z + t.box.max.z) / 2);
          for (const [key, part] of cells) {
            const im = new THREE.InstancedMesh(geo, mat, part.length);
            part.forEach(([x, z, ry = 0, sm = 1], i) => {
              const y = gy(x, z) - (o.sink || 0) * s0 * sm;
              _q.setFromEuler(new THREE.Euler(0, ry, 0)); _s.setScalar(s0 * sm); _p.set(x, y, z);
              _m.compose(_p, _q, _s); im.setMatrixAt(i, _m);
            });
            im.computeBoundingSphere(); im.castShadow = o.cast !== false; im.receiveShadow = true;
            im.userData.prop = true; im.userData.shadowOk = o.cast !== false; im.userData.cullR = o.cullR || 0;
            const [cx, cz] = key.split(',').map(Number); im.userData.cell = new THREE.Vector3((cx + 0.5) * CELL, 0, (cz + 0.5) * CELL);
            im.name = 'scatter:' + r.id;
            S.scene.add(im);
            (S.scatterMeshes || (S.scatterMeshes = [])).push(im);
          }
        }
        if (o.solid) for (const [x, z, , sm = 1] of list) { const hw = t.size.x * s0 * sm * 0.4, hd = t.size.z * s0 * sm * 0.4; S.solids.push([x - hw, z - hd, x + hw, z + hd]); }
      }
    }
    return tpl.size;
  });
}
