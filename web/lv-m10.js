// lv-m10.js — 第三幕 · 十一 · m10「雨里的女孩」（麦克）
//   1983 年 11 月 7 日 20:45，霍金斯镇边公用路，雨夜。剧本 agent-script.md 第三幕 m10：
//   1【可玩】路标下：越肩跟拍走到亮灯的公用路牌，取下塑料袋（手电 + 叠好的干外套）→ 开手电 → 沟里一只赤脚缩进涵洞阴影 →
//      把光往下压到自己的鞋尖 → 麦克蹲下，两手放在膝盖上「这是警长给我的……」
//   2【演出】头灯：序章里的引擎低鸣，白车第一次从涵洞口驶过；贴地长焦、车灯扫过积水和洞沿；女孩近景（背贴水泥、双手护头）；
//      麦克按灭手电、侧身挡住她；车开远，第二盏路灯的光重新照到麦克脸上「白车会回来。」「我们去有屋檐的地方……」
//   3【可玩】留下距离：外套挂到涵洞口的栏杆上 → 退到有瓦檐的公交站亭 → 她先扯住一只袖子把外套拖进去 → 裹着外套从公路背面
//      绕进站亭，自己决定停在离麦克多远的地方「我是麦克。你要我怎么叫你？」「十一。」
//   4【混合】往灯少的那边：两人身后缓移，站亭玻璃里映出掉头的白车；十一在玻璃映出头灯前先跨出一步，拉住麦克的背包带，
//      指向屋后的窄道「我家有一扇后门。你想去吗？」「别开前面的灯。」→ 交还操作，两人从窄道离开 → m11
//   失败 / 回接：手电直照涵洞 → 她往里缩、麦克自己压低光束，照样能继续；沿公路走 → 白车接近的提示，十一停在掩体后等。
//   检查点（&from=）：sign（开头）/ car（头灯）/ coat（挂外套）/ shelter（站亭玻璃）/ lane（窄道）
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { createLevel, V, clamp, lerp, ease, fovOf } from './levelkit.js';
import { buildTown } from './act1-set.js';
import { addProp, resolveProps } from './props.js';
import { addM10, M10 } from './set-m10.js';

const COLORS = { '麦克': '#9fd0ff', '女孩': '#f2d4e2', '十一': '#f2d4e2' };
const CPS = ['sign', 'car', 'coat', 'shelter', 'lane'];
const angWrap = d => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3();

// ---------------------------------------------------------------- 骨骼工具
function bone(actor, ...names) {
  let b = null;
  if (actor.model) actor.model.traverse(o => { if (b || !o.isBone) return; const n = o.name.replace(/^mixamorig:?/, ''); if (names.some(x => (x instanceof RegExp ? x.test(n) : n === x))) b = o; });
  return b;
}
// 把骨头（世界空间）从方向 from 转到 to，按权重 w
function turnBone(b, from, to, w) {
  if (!b || w <= 0) return;
  const f = from.clone().normalize(), t = to.clone().normalize();
  if (f.lengthSq() < 1e-8 || t.lengthSq() < 1e-8) return;
  _q.setFromUnitVectors(f, t); if (w < 1) _q.slerp(_q3.identity(), 1 - w);
  b.getWorldQuaternion(_q2); _q.multiply(_q2);                   // 新的世界朝向
  b.parent.getWorldQuaternion(_q2); _q2.invert();
  b.quaternion.copy(_q2.multiply(_q)); b.updateMatrixWorld(true);
}
// 两节骨 IK：手伸到 target，肘往 pole 方向弯
function armIK(A, target, pole, w) {
  if (!A || !A.up || !A.lo || !A.hand || w <= 0.001) return;
  A.up.updateMatrixWorld(true);
  const S = A.up.getWorldPosition(_v1), E = A.lo.getWorldPosition(_v2).clone(), H = A.hand.getWorldPosition(_v3).clone();
  const l1 = S.distanceTo(E), l2 = E.distanceTo(H);
  const dir = _v4.copy(target).sub(S); const d = clamp(dir.length(), 0.05, (l1 + l2) * 0.995); dir.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const pd = _v5.copy(pole).sub(S); pd.addScaledVector(dir, -pd.dot(dir)); if (pd.lengthSq() < 1e-8) pd.set(0, -1, 0); pd.normalize();
  const Ed = S.clone().addScaledVector(dir, a).addScaledVector(pd, hgt);
  turnBone(A.up, E.clone().sub(S), Ed.clone().sub(S), w);
  const E2 = A.lo.getWorldPosition(new THREE.Vector3()), H2 = A.hand.getWorldPosition(new THREE.Vector3());
  const T2 = S.clone().addScaledVector(dir, d);
  turnBone(A.lo, H2.clone().sub(E2), T2.sub(E2), w);
}
function armRig(actor, side) {
  const L = side === 'l';
  return {
    up: bone(actor, L ? 'LeftArm' : 'RightArm', L ? 'upperarm_l' : 'upperarm_r'),
    lo: bone(actor, L ? 'LeftForeArm' : 'RightForeArm', L ? 'lowerarm_l' : 'lowerarm_r'),
    hand: bone(actor, L ? 'LeftHand' : 'RightHand', L ? 'hand_l' : 'hand_r'),
  };
}
// 硬壳衣服：按骨头当前的世界姿态摆好，再挂到骨头上（之后跟着骨头动）
function hangOn(b, mesh, scene) {
  scene.add(mesh); mesh.updateMatrixWorld(true);
  if (b) b.attach(mesh);
  return mesh;
}
function tubeBetween(a, b, r0, r1, mat, open = false) {
  const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), 14, 1, open), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  m.castShadow = true; m.receiveShadow = true; return m;
}

export function createMission(api) {
  const P = M10;
  let L;
  // 十一的外套（蒙皮 GLB）：关卡一开始就载入，着色器预编译之前到位
  let coatSrc = null;
  // agent-d2：整件外套一张不重复的褶皱法线图（build_eleven_coat.py 生成；第三套 UV = TEXCOORD_2）
  //   R/G = 切线空间法线 xy，B = 褶子凹度（压暗 + 褶子里积水更亮）
  const foldTex = new THREE.TextureLoader().loadAsync('assets/models/people/eleven_coat_folds.jpg').then(t => { t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t; }, () => null);
  const COAT_FOLD = { k: 1.0 };
  const coatReady = Promise.all([new GLTFLoader().loadAsync('assets/models/people/eleven_coat.glb'), foldTex]).then(([g, ft]) => {
    coatSrc = g;
    g.scene.traverse(o => { if (o.isMesh && o.material) { const m = o.material; m.envMapIntensity = 0.45; if (m.map) m.map.anisotropy = 4;
      const ga = o.geometry.attributes; if (ga.uv1 && !ga.wetv) { o.geometry.setAttribute('wetv', ga.uv1); o.geometry.deleteAttribute('uv1'); }
      if (ga.uv2 && !ga.foldv) { o.geometry.setAttribute('foldv', ga.uv2); o.geometry.deleteAttribute('uv2'); }
      if (/canvas|cord/.test(m.name)) { m.roughness = 0.95; m.normalScale && m.normalScale.set(1.15, 1.15);
        const fold = !!(ft && o.geometry.attributes.foldv);
        // 第二套 UV 的 u = 干湿：淋透的肩背、袖子上面、下摆粗糙度压低一点（湿帆布是哑光里带一点微光，不是皮革 / 塑料的亮）
        m.onBeforeCompile = sh => {
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 wetv;\nvarying float vWet;' + (fold ? '\nattribute vec2 foldv;\nvarying vec2 vFold;' : ''))
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWet = wetv.x;' + (fold ? '\nvFold = foldv;' : ''));
          let fs = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWet;' + (fold ? '\nvarying vec2 vFold;\nuniform sampler2D foldMap;\nuniform float foldK;' : ''))
            .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= mix(1.0, 0.7, clamp(vWet, 0.0, 1.0));');
          if (fold) {
            sh.uniforms.foldMap = { value: ft }; sh.uniforms.foldK = { get value() { return COAT_FOLD.k; } };
            fs = fs.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
              { vec4 fT = texture2D(foldMap, vFold);
                vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vFold), s1 = dFdy(vFold);
                vec3 N0 = normalize(normal), q1p = cross(q1, N0), q0p = cross(N0, q0);
                vec3 T0 = q1p * s0.x + q0p * s1.x, B0 = q1p * s0.y + q0p * s1.y;
                float det = max(dot(T0, T0), dot(B0, B0)); float sc = det == 0.0 ? 0.0 : inversesqrt(det);
                vec2 fxy = (fT.xy * 2.0 - 1.0) * vec2(1.0, -1.0);
                normal = normalize(N0 + (T0 * fxy.x + B0 * fxy.y) * sc * foldK);
                float cav = 1.0 - fT.z;
                diffuseColor.rgb *= 1.0 - cav * 0.32 * foldK;
                roughnessFactor *= 1.0 - cav * 0.25 * foldK; }`);
          }
          sh.fragmentShader = fs;
        };
        m.customProgramCacheKey = () => 'm10coatwet' + (fold ? 'f' : ''); } } });
    return g;
  }, () => null);
  // 裹外套的手（相对 Spine2：f 往前 / r 往右 / y 往上，米；p* = 手肘极向量）
  const CLUTCH = { lf: 0.27, lr: 0.02, ly: 0.07, rf: 0.27, rr: -0.02, ry: -0.05, pr: 0.6, pf: 0.2, py: -0.3 };   // coat-probe 扫出来穿插最少的一组（旧手势 54 → 6 个袖子顶点）
  const W = {
    bag: false, foot: false, lowered: false, retreats: 0, coat: 'none', inShelter: false,
    e: 'pipe', ePath: null, eIdx: 0, eWait: false, eSpot: null, named: false, follow: false, warn: false, warnT: 0,
    cover: 0, coverT: 0, grab: 0, grabT: 0, point: 0, pointT: 0, reach: 0, reachT: 0, lowerT: 0, said: {},
    van: { mode: 'off', x: 116.6, z: 60, yaw: Math.PI, speed: 0, t: 0, lights: 0 },
  };
  const cfg = {
    id: 'm10', colors: COLORS, firstCp: 'sign',
    build: r => { const S = buildTown(r, { rain: true, bake: false, torch: true }); addM10(S, r);
      // 窄道 / 小屋边上几件真实道具（Poly Haven CC0）
      addProp(S, 'metal_trash_can', { x: 91.55, z: -33.7, ry: 0.4, fit: { h: 0.9 } });
      addProp(S, 'old_tyre', { x: 92.6, z: -24.4, ry: 1.2, fit: { w: 0.62 }, solid: false });
      addProp(S, 'propane_tank', { x: 100.9, z: -29.6, ry: 0, fit: { h: 0.95 } });
      addProp(S, 'utility_box_01', { x: 110.2, z: -18.6, ry: Math.PI / 2, fit: { h: 1.12 } });
      // 树（GLB，异步种）也要在着色器预编译之前种好，不然第一次走近林子时现编（卡顿）
      S.propsReady = Promise.all([S.propsReady, resolveProps(S), S.ready, coatReady]).then(r2 => r2[0]);
      return S; },
    expoIn: 1.0, expoOut: 3.1, fillOut: 0.55, torchI: 70, camOut: 2.6, walkSpeed: 1.45, runSpeed: 3.8,
    setup(cp) { setup(cp); },
    async run(cp) {
      const i = Math.max(0, CPS.indexOf(cp || 'sign'));
      if (i <= 0) await beatSign();
      if (i <= 1) await beatCar();
      if (i <= 2) await beatCoat();
      if (i <= 3) await beatGlass();
      await beatLane();
      L.finish({ next: 'm11' });
    },
    update(dt) { update(dt); },
    debug: () => ({ W: { bag: W.bag, foot: W.foot, lowered: W.lowered, retreats: W.retreats, coat: W.coat, e: W.e, eIdx: W.eIdx, eWait: W.eWait, named: W.named, follow: W.follow, warn: W.warn, van: W.van.mode, coatTris: W.coatTris }, clutch: CLUTCH, coatFold: COAT_FOLD,
      eleven: eleven.pos.toArray().map(v => +v.toFixed(2)), torch: !!L.torchOn, pitch: +api.state.pitch.toFixed(2) }),
  };
  L = createLevel(api, cfg);
  const { state } = api, S = L.S, au = L.au;
  // 挂在栏杆上的外套 / 袋子里叠着的外套：换成跟穿上身那件同一块帆布 + 灯芯绒（湿的，压暗一点）
  coatReady.then(g => {
    if (!g) return; let cm = null, cc = null;
    g.scene.traverse(o => { if (o.isMesh && o.material) { if (/canvas/.test(o.material.name)) cm = o.material; if (/cord/.test(o.material.name)) cc = o.material; } });
    if (!cm) return;
    const mk = (src, k) => { const m = src.clone(); m.vertexColors = false; m.side = THREE.DoubleSide; m.color.setScalar(k); return m; };
    const hm = mk(cm, 0.74), hc = cc ? mk(cc, 0.78) : hm;
    for (const m of S.coatHangMeshes || []) m.material = m.userData.collar ? hc : hm;
    if (S.bagCoat) S.bagCoat.material = mk(cm, 0.95);
  });
  const mike = L.actor('mike', { player: true, armDamp: 0.45, name: '麦克' });
  const eleven = L.actor('eleven', { name: '十一' });
  L.setPlayer(mike); L.speakers = { '麦克': mike, '女孩': eleven, '十一': eleven };
  const head = a => () => a.head(V());
  // 过肩镜头：从 fg 头后方 back 米、侧面 side 米看 bg；第一次求值时挑不在墙里的那一侧，之后不再换边
  const overShoulder = (fg, bg, back, side, up) => { let sg = 0; return () => {
    const a = fg.head(V()), b = bg.head(V()), d = a.clone().sub(b).setY(0).normalize(), s = V(-d.z, 0, d.x);
    if (!sg) { const ok = k => { const p = a.clone().addScaledVector(d, back).addScaledVector(s, side * k); return !S.solids.some(q => p.x > q[0] - 0.12 && p.x < q[2] + 0.12 && p.z > q[1] - 0.12 && p.z < q[3] + 0.12); };
      sg = ok(1) ? 1 : (ok(-1) ? -1 : 1); }
    return a.addScaledVector(d, back).addScaledVector(s, side * sg).add(V(0, up, 0)); }; };
  const off = (a, x, y, z) => () => a.head(V()).add(V(x, y, z));
  const mouthPt = V(P.mouth.x, P.pipe.cy, P.mouth.z);
  const rails = V(P.mouth.x - 0.55, P.rail.y, P.rail.z);
  const sh = P.shelter;
  const inShelter = (p, m = 0) => p.x > sh.x0 - m && p.x < sh.x1 + 0.35 + m && p.z > sh.z0 - m && p.z < sh.z1 + m;
  const onRoad = p => p.x > 111.9 || p.z < -42.5 || p.z > -13;
  const ER = armRig(eleven, 'r'), EL = armRig(eleven, 'l');
  const eHead = bone(eleven, 'Head'), eSpine = bone(eleven, 'Spine2');
  // 麦克的背包（帆布，两条肩带）
  const packM = new THREE.MeshStandardMaterial({ color: 0x2a3a5a, roughness: 0.85 });
  const strapM = new THREE.MeshStandardMaterial({ color: 0x1c2436, roughness: 0.8 });
  let pack = null, strapPt = null;
  function makePack() {
    if (pack || !mike.ok) return;
    mike.place(mike.pos.x, mike.pos.z, mike.root.rotation.y); mike.root.updateMatrixWorld(true);
    const sp = bone(mike, 'spine_03', 'spine_02', /Spine2$/), nk = bone(mike, 'neck_01', /Neck$/);
    if (!sp) return;
    const yaw = mike.root.rotation.y, back = V(-Math.sin(yaw), 0, -Math.cos(yaw)), rt = V(Math.cos(yaw), 0, -Math.sin(yaw));
    const c = sp.getWorldPosition(V()), n = nk ? nk.getWorldPosition(V()) : c.clone().add(V(0, 0.2, 0));
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.13), packM); body.castShadow = true; g.add(body);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.14), strapM); flap.position.set(0, 0.13, 0.005); g.add(flap);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.04), packM); pocket.position.set(0, -0.07, -0.08); g.add(pocket);
    g.position.copy(c).addScaledVector(back, 0.17).add(V(0, -0.06, 0)); g.rotation.y = yaw;
    hangOn(sp, g, L.scene); pack = g;
    for (const s of [-1, 1]) {
      const a = n.clone().addScaledVector(rt, s * 0.085).addScaledVector(back, 0.02).add(V(0, -0.03, 0));
      const b = c.clone().addScaledVector(rt, s * 0.11).addScaledVector(back, -0.1).add(V(0, -0.12, 0));
      const st = tubeBetween(a, b, 0.012, 0.012, strapM); hangOn(sp, st, L.scene);
      if (s > 0) { strapPt = new THREE.Object3D(); strapPt.position.copy(a.clone().lerp(b, 0.3)); hangOn(sp, strapPt, L.scene); }
    }
  }
  // 十一穿上的外套：霍普的旧帆布工装外套（tools/blender/build_eleven_coat.py 按她的身体放样、蒙皮到同一套 mixamorig 骨架），
  // 运行时把外套的 SkinnedMesh 绑到她自己的骨头上（骨骼逆矩阵用她身体网格的，两边几何在同一个绑定空间里）；
  // 外套盖住的身体三角形（躯干、上臂、前臂、大腿上段、病号服上半截）先藏掉，免得动起来穿出来
  let worn = null;
  const COAT_HEM = 0.5;                    // 外套下摆（绑定空间，米）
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
      else if (nm === 'Hips') c = y > COAT_HEM + (isGown ? 0.03 : 0.05);
      else if (/UpLeg/.test(nm)) c = y > COAT_HEM + (isGown ? 0.03 : 0.07);
      m[i] = c ? 1 : 0;
    }
    return m;
  }
  function hideCovered(mesh) {
    const g0 = mesh.geometry; if (!g0.index) return null;
    const m = coverMask(mesh), src = g0.index.array, out = [];
    const groups = g0.groups.length ? g0.groups : [{ start: 0, count: src.length, materialIndex: 0 }], ng = [];
    for (const gr of groups) {
      const st = out.length;
      for (let t = gr.start; t < Math.min(src.length, gr.start + gr.count); t += 3) { const a = src[t], b = src[t + 1], c = src[t + 2]; if (!(m[a] && m[b] && m[c])) out.push(a, b, c); }
      ng.push({ start: st, count: out.length - st, materialIndex: gr.materialIndex });
    }
    const g = new THREE.BufferGeometry();
    for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]);
    g.morphAttributes = g0.morphAttributes; g.morphTargetsRelative = g0.morphTargetsRelative;
    g.setIndex(out); if (g0.groups.length) for (const gr of ng) g.addGroup(gr.start, gr.count, gr.materialIndex);
    g.boundingBox = g0.boundingBox; g.boundingSphere = g0.boundingSphere;
    mesh.geometry = g;
    return { mesh, g0, g, kept: out.length / 3, total: src.length / 3 };
  }
  function wearCoat() {
    W.wantCoat = true;
    if (!coatSrc) { coatReady.then(() => { if (W.wantCoat && !worn) wearCoat(); }); return; }
    if (worn || !eleven.ok) return;
    eleven.root.updateMatrixWorld(true);
    const bodies = []; eleven.model.traverse(o => { if (o.isSkinnedMesh && !o.userData.coat) bodies.push(o); });
    const body = bodies.find(o => /skin/i.test(o.material.name || '')) || bodies[0];
    if (!body) return;
    const byName = {}; eleven.model.traverse(o => { if (o.isBone) byName[o.name] = o; });
    const inv = {}; body.skeleton.bones.forEach((b, i) => { inv[b.name] = body.skeleton.boneInverses[i]; });
    const parts = [];
    coatSrc.scene.traverse(src => {
      if (!src.isSkinnedMesh) return;
      const bones = src.skeleton.bones.map(b => byName[b.name] || byName['mixamorig:Hips']);
      const binv = src.skeleton.bones.map((b, i) => (inv[b.name] || src.skeleton.boneInverses[i]).clone());
      const m = new THREE.SkinnedMesh(src.geometry, src.material);
      m.name = 'eleven_coat'; m.userData.coat = true; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      body.parent.add(m); m.position.copy(body.position); m.quaternion.copy(body.quaternion); m.scale.copy(body.scale); m.updateMatrixWorld(true);
      m.bind(new THREE.Skeleton(bones, binv), body.bindMatrix.clone());
      parts.push(m);
    });
    const hidden = [];
    for (const b of bodies) if (/skin|gown/i.test(b.material.name || '')) { const h = hideCovered(b); if (h) hidden.push(h); }
    worn = { parts, hidden };
    W.coatTris = hidden.map(h => h.kept + '/' + h.total).join(' ');
  }
  function unwearCoat() {
    W.wantCoat = false;
    if (!worn) return;
    for (const m of worn.parts) { if (m.parent) m.parent.remove(m); m.skeleton.dispose(); }
    for (const h of worn.hidden) h.mesh.geometry = h.g0;
    worn = null;
  }
  // 病号服的撕口（剧本：袖口与下摆各有一处撕裂）—— 只在 m10 里，复制一份顶点位置改，不动共享的模型
  function tearGown() {
    if (W.torn || !eleven.ok) return; W.torn = true;
    let gm = null; eleven.model.traverse(o => { if (!gm && o.isSkinnedMesh && /gown/i.test(o.material.name || '')) gm = o; });
    if (!gm) return;
    const g0 = gm.geometry, pos = g0.attributes.position.clone(), sk = g0.attributes.skinIndex, sw = g0.attributes.skinWeight;
    const names = gm.skeleton.bones.map(b => b.name.replace(/^mixamorig:?/, ''));
    const bindPos = n => { const i = names.indexOf(n); return i < 0 ? null : new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(gm.skeleton.boneInverses[i]).invert()); };
    const dom = i => { let b = -1, bw = 0; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; b = sk.getComponent(i, k); } } return names[b] || ''; };
    const n = pos.count;
    // 锯齿形的口子：u ∈ [-1, 1] 是口子宽度方向，返回 0…1 的深度
    const jag = (u, seed) => { const a = 1 - Math.abs(u); if (a <= 0) return 0; return Math.max(0, Math.min(1, a * 1.25 + Math.sin(u * 19 + seed) * 0.16 + Math.sin(u * 41 + seed * 2) * 0.08)) * Math.min(1, a * 4); };
    // 下摆：左前方一道 7 cm 的撕口
    let minY = 1e9, zc = 0, cnt = 0;
    for (let i = 0; i < n; i++) minY = Math.min(minY, pos.getY(i));
    for (let i = 0; i < n; i++) if (pos.getY(i) < minY + 0.02) { zc += pos.getZ(i); cnt++; }
    zc /= Math.max(1, cnt);
    const D = 0.07, band = D * 1.35, th0 = 0.42, tw = 0.3;
    for (let i = 0; i < n; i++) {
      const y = pos.getY(i); if (y > minY + band) continue;
      let dth = Math.atan2(pos.getX(i), pos.getZ(i) - zc) - th0; while (dth > Math.PI) dth -= 2 * Math.PI; while (dth < -Math.PI) dth += 2 * Math.PI;
      const d = D * jag(dth / tw, 1.3); if (d <= 0) continue;
      pos.setY(i, y + d * (1 - (y - minY) / band));
    }
    // 右袖口：外侧一道 3.5 cm 的撕口（沿胳膊方向往肩膀收）
    const S0 = bindPos('RightArm'), E0 = bindPos('RightForeArm');
    if (S0 && E0) {
      const ax = E0.clone().sub(S0).normalize(); let sMax = -1e9; const ids = [];
      for (let i = 0; i < n; i++) if (/RightArm$|RightForeArm/.test(dom(i))) { ids.push(i); sMax = Math.max(sMax, _v1.fromBufferAttribute(pos, i).sub(S0).dot(ax)); }
      const up = new THREE.Vector3(0, 1, 0), e1 = up.clone().addScaledVector(ax, -up.dot(ax)).normalize(), e2 = new THREE.Vector3().crossVectors(ax, e1);
      const Dc = 0.035, bc = Dc * 1.4;
      for (const i of ids) {
        const p = _v1.fromBufferAttribute(pos, i), r = p.clone().sub(S0), s = r.dot(ax); if (s < sMax - bc) continue;
        const perp = r.clone().addScaledVector(ax, -s); const a = Math.atan2(perp.dot(e2), perp.dot(e1));   // 绕胳膊的角度，0 = 上面
        const d = Dc * jag((a + 0.9) / 0.7, 2.7); if (d <= 0) continue;
        p.addScaledVector(ax, -d * (1 - (sMax - s) / bc)); pos.setXYZ(i, p.x, p.y, p.z);
      }
    }
    const g = new THREE.BufferGeometry();
    for (const k in g0.attributes) g.setAttribute(k, k === 'position' ? pos : g0.attributes[k]);
    g.setIndex(g0.index); for (const gr of g0.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    g.boundingBox = g0.boundingBox; g.boundingSphere = g0.boundingSphere;
    gm.geometry = g;
  }
  const goto = (a, x, z, speed = 1.0) => { a.want = { x, z, speed, res: () => {}, rej: () => {}, ep: L.epoch }; };

  // ---------------------------------------------------------------- 检查点
  function setup(cp) {
    tearGown();
    L.cp = cp || 'sign';
    const i = Math.max(0, CPS.indexOf(L.cp));
    W.van.mode = 'off'; S.vanLight.intensity = 0; L.engineGain = 0; L.engineSpeed = 0;
    W.cover = 0; W.grab = 0; W.point = 0; W.reach = 0; W.warn = false; W.follow = false; W.eWait = false; W.ePath = null; W.passed = false; W.eSpot = null; W.trail = null; W.closeT = 0; W.prevDm = null;
    W.glassFx = false;
    S.coatHang.position.set(P.mouth.x - 0.55, -40, P.rail.z); S.coatHang.rotation.set(0, 0, 0); W.beam = 0;
    mike.release(); eleven.release(); eleven.show(true);
    L.torchAllowed = i >= 1; L.torchOn = false; mike.overlay(null);
    S.bag.visible = i < 1; W.bag = i >= 1;
    state.pitch = -0.12;
    if (i <= 2) {
      unwearCoat(); W.coat = 'none'; W.e = 'pipe';
      eleven.place(P.pipe.x, i === 0 ? -31.98 : -32.55, 0); eleven.hold('search', { instant: true, loop: true });
    } else {
      wearCoat(); W.coat = 'worn'; W.e = 'shelter';
    }
    if (i === 0) { mike.place(P.start.x, P.start.z, Math.PI); state.yaw = 0; W.foot = false; W.lowered = false; }
    if (i === 1) { mike.place(110.5, -29.5, Math.PI * 0.9); state.yaw = -0.3; W.foot = true; W.lowered = true; L.torchOn = true; mike.overlay('flashlight'); }
    if (i === 2) { mike.place(110.75, -29.1, Math.PI * 0.85); state.yaw = -0.4; W.foot = true; W.lowered = true; }
    if (i === 3) { mike.place(103.9, -27.1, -Math.PI / 2); eleven.place(104.5, -26.35, -Math.PI / 2); W.named = true; state.yaw = Math.PI / 2; }
    if (i === 4) { mike.place(102.4, -29.3, -Math.PI / 2); eleven.place(103.4, -28.8, -Math.PI / 2); W.named = true; state.yaw = Math.PI / 2; }
    makePack();
    L.dynSolids = () => [];
  }

  // ---------------------------------------------------------------- 1 路标下
  async function beatSign() {
    L.phase = 'm10-1';
    au().fade('rain', 0.55, 2); au().fade('wind', 0.12, 2);
    L.fade(true, 0); await L.lmReady; await prewarm(); await L.wait(0.3); L.fade(false, 1800);
    await L.cine(async () => {
      L.card('第三幕 · 十一', '雨里的女孩', '霍金斯镇边公用路 · 1983 年 11 月 7 日 20:45');
      // 从公路边的人行步道（集结棚的灯还亮着）落到麦克肩后
      await L.shot({ pos: V(117.2, 3.4, -4.5), pos2: V(113.3, 1.75, -12.6), look: V(P.canopy.x, 1.4, P.canopy.z), look2: () => mike.head(V()).add(V(-0.4, -0.15, -6)), mm: 32, mm2: 30, dur: 5.2, ap: 0.1 });
      L.cardOff();
    });
    L.canMove = true; L.camMode = 'tp'; L.ply.camCur = null;
    L.objective('沿路灯走到亮着灯的路牌<br><span style="font-size:12px;color:#9fb0aa">霍普说干衣服和备用手电挂在那儿</span>');
    L.hint('W/A/S/D 走 · Shift 跑 · 鼠标看'); setTimeout(() => L.hint(''), 5000);
    L.addInteract({ pos: V(P.sign.x - 0.12, 1.2, P.sign.z), r: 1.7, cone: 1.2, label: '取下塑料袋', on: () => !W.bag, use: () => {
      W.bag = true; S.bag.visible = false; au().ev.papers(); mike.play('pickup');
      L.toast('袋子里：一支手电，一件叠好的干外套');
    } });
    await L.until(() => W.bag);
    L.clearInteract();
    L.torchAllowed = true;
    L.objective('打开手电'); L.hint('F 开关手电');
    await L.until(() => L.torchOn);
    L.hint('');
    L.objective('看看路肩下面的沟');
    const t0 = L.t;
    await L.until(() => (L.torchOn && looking(mouthPt, 0.8, 15)) || L.t - t0 > 9);
    // 涵洞口：一只赤脚缩进阴影
    W.foot = true; au().ev.gravel(0.35);
    L.tween(0.9, k => { eleven.pos.z = lerp(-31.98, -32.55, k); }).catch(() => {});
    L.sayBg('', '沟底的涵洞口，一只赤脚缩进了阴影里。');
    await L.wait(1.2);
    L.objective('把手电往下压 — 照着自己的鞋尖<br><span style="font-size:12px;color:#9fb0aa">走到涵洞口附近，别把光直接照进去</span>');
    L.hint('鼠标往下 · 光照着脚下');
    let held = 0;
    await L.until(() => {
      const near = mike.pos.distanceTo(_v1.set(P.mouth.x, mike.pos.y, P.mouth.z + 1.2)) < 4.2;
      if (near && L.torchOn && state.pitch < -0.72) held += 1 / 60; else held = Math.max(0, held - 1 / 30);
      if (!L.torchOn && near && !W.said.torchOff) { W.said.torchOff = true; L.hintFlash('先把手电打开（F）——照着地面，让她看见你', 3); }
      return held > 0.8;
    });
    W.lowered = true; L.hint(''); L.objective('');
    L.canMove = false;
    await L.cine(async () => {
      // 麦克蹲下来，两手放在膝盖上（蹲在沟坡上，面朝洞口）
      const sp = V(110.45, 0, -29.55);
      if (mike.pos.distanceTo(V(sp.x, mike.pos.y, sp.z)) > 0.4) await Promise.race([mike.walkTo(sp.x, sp.z, 1.0), L.wait(3)]);
      mike.face(P.mouth.x, P.mouth.z - 0.6); await L.wait(0.5);
      mike.hold('search');
      state.pitch = -0.85;
      await L.shot({ pos: () => mike.head(V()).add(V(0.55, 0.15, 0.75)), look: V(P.mouth.x, -0.75, P.mouth.z - 0.4), mm: 40, dur: 2.0, focus: 2.0, ap: 0.5 });
      await L.shot({ pos: V(P.mouth.x + 0.2, -0.85, P.mouth.z - 0.9), look: () => mike.head(V()), mm: 45, dur: 0.1, ap: 0.6 });
      await L.say('麦克', '这是警长给我的。我把灯照着地，你能看见我吗？');
      await L.wait(0.8);
    });
  }
  // 镜头 / 手电是不是对着某一点（方向余弦 > c，距离 < d）
  function looking(p, c, d) {
    const cam = api.camera.position; if (p.distanceTo(cam) > d) return false;
    const dir = _v1.copy(p).sub(cam).normalize(); return dir.dot(api.camera.getWorldDirection(_v2)) > c;
  }
  // 手电直照涵洞：她往里缩，麦克自己把光压下去
  function torchGuard(dt) {
    if (!L.torchOn || !L.canMove || L.inCine || W.e !== 'pipe' || W.lowerT > 0) return;
    if (looking(mouthPt, 0.955, 11) && state.pitch > -0.62) {
      W.retreats++; W.lowerT = 1.6; au().ev.gravel(0.3);
      L.tween(0.6, k => { eleven.pos.z = Math.min(eleven.pos.z, lerp(-32.55, -33.1, k)); }).catch(() => {});
      L.hintFlash('她往涵洞里缩了一下 — 麦克把光压了下去', 2.8);
    }
  }

  // ---------------------------------------------------------------- 2 头灯
  async function beatCar() {
    L.phase = 'm10-2';
    if (L.cp === 'car') { L.fade(true, 0); await L.lmReady; await prewarm(); await L.wait(0.2); L.fade(false, 900); }
    L.canMove = false;
    mike.hold('search');
    W.van = { mode: 'pass', x: 116.6, z: 21.5, yaw: Math.PI, speed: 12.5, t: 0, lights: 1 };   // 从大街路口拐上县道（雾里远处看不出是凭空出现）
    if (L.torchOn) { L.torchOn = false; W.beam = 1; }
    await L.cine(async () => {
      au().ev.engineStart && au().ev.engineStart();
      // 贴地长焦：从麦克身侧抬起，远处车灯越来越近
      await L.shot({ pos: V(112.3, 0.16, -28.6), pos2: V(112.25, 0.62, -28.8), look: () => V(W.van.x, 0.9, W.van.z), look2: () => V(W.van.x, 1.0, W.van.z), mm: 85, mm2: 70, dur: 2.6, ap: 0.15 });
      await L.until(() => W.van.z < -14 || L.skipping);
      // 车灯扫过积水和洞沿
      await L.shot({ pos: V(P.mouth.x - 0.55, -0.85, -26.6), look: V(P.mouth.x + 0.05, -0.9, P.mouth.z), mm: 30, dur: 1.9, ap: 0.12 });
      // 女孩近景：背贴水泥，双手护住头
      W.cover = 1; S.outdoorFix.push(pipeGlow);
      await L.shot({ pos: () => { const h = eleven.head(V()); return V(P.pipe.x + 0.22, h.y - 0.05, Math.min(P.mouth.z - 0.1, h.z + 0.95)); }, look: () => eleven.head(V()).add(V(0, -0.1, 0)), mm: 30, dur: 2.6, ap: 0.2 });
      await L.say('女孩', '白车会回来。');
      // 麦克按灭手电，侧身挡住她
      L.torchOn = false; W.beam = 0; au().ev.lockClick(); mike.overlay(null); mike.release();
      const sx = P.mouth.x + 0.75, sz = P.mouth.z + 0.75;
      mike.walkTo(sx, sz, 0.8).then(() => mike.face(118, -32));
      await L.shot({ pos: V(P.mouth.x - 0.75, -0.72, P.mouth.z + 3.1), pos2: V(P.mouth.x - 0.6, -0.65, P.mouth.z + 2.8), look: () => mike.head(V()).lerp(mouthPt, 0.45), mm: 35, dur: 2.4, ap: 0.12 });
      await L.until(() => W.van.z < -70 || L.skipping);
      // 车开远；第二盏路灯的光重新从麦克脸上亮起来
      await L.shot({ pos: () => { const y = mike.root.rotation.y; return mike.head(V()).add(V(Math.sin(y) * 0.95 + Math.cos(y) * 0.3, 0.16, Math.cos(y) * 0.95 - Math.sin(y) * 0.3)); }, look: () => mike.head(V()).add(V(0, 0.12, 0)), mm: 55, dur: 0.1, ap: 0.3 });
      await L.say('麦克', '我们去有屋檐的地方。先离开这条路。');
      await L.wait(0.6);
    });
    W.cover = 0; removeFix(pipeGlow);
    if (W.van.z > -70) W.van.z = -200;
    W.van.mode = 'off';
  }
  // 黑场里把各个镜头位置、过场的灯光组合先渲染一遍：着色器（含阴影、灯光组合不同的变体）在这里编完，过场里不再卡
  async function prewarm() {
    const views = [[[112.3, 0.4, -28.6], [116.6, 1, 0]], [[109.0, -0.85, -26.6], [109.55, -0.9, -31.6]], [[109.72, -0.5, -31.75], [109.5, -0.6, -33]], [[108.75, -0.72, -28.5], [110, 0, -30.8]],
      [[107.15, 1.45, -26.55], [102.6, 1.5, -26.7]], [[106.35, 1.25, -25.25], [104.5, 1.2, -27]], [[92.75, 1.55, -27.5], [92.7, 1.1, -19]], [[117.2, 3.4, -4.5], [120.6, 1.4, -9]], [[112, 1.7, -20], [111, 1, -30]], [[105.5, 1.4, -26], [103.5, 1.3, -27.5]]];
    const vs = { ...W.van }, tor = L.torchOn;
    const tmpCoat = !W.wantCoat && eleven.ok && !!coatSrc; if (tmpCoat) wearCoat();   // 外套的蒙皮着色器也一起编好
    W.beam = 1; L.torchOn = true; W.van = { mode: 'pass', x: 116.6, z: -24, yaw: Math.PI, speed: 0, t: 0, lights: 1 }; S.outdoorFix.push(pipeGlow); W.glassFx = true;
    for (const [p, l] of views) { L.dbgCam = { pos: p, look: l, mm: 35 }; await L.wait(0.2); }
    if (tmpCoat) { L.dbgCam = { pos: eleven.head(V()).add(V(0.8, -0.3, 0.8)), look: eleven.head(V()).add(V(0, -0.4, 0)), mm: 35 }; await L.wait(0.2); unwearCoat(); }
    L.dbgCam = null; W.beam = 0; L.torchOn = tor; W.van = vs; removeFix(pipeGlow); W.glassFx = false;
  }
  const pipeGlow = { pos: V(P.mouth.x, -0.55, P.mouth.z + 0.35), color: 0x9fb4d0, I: 0.7, angle: 1.3, penumbra: 1, keyGain: 0.5, spotUp: 0, dir: V(0, -0.2, -1) };
  const removeFix = f => { const k = S.outdoorFix.indexOf(f); if (k >= 0) S.outdoorFix.splice(k, 1); };

  // ---------------------------------------------------------------- 3 留下距离
  async function beatCoat() {
    L.phase = 'm10-3';
    if (L.cp === 'coat') { L.fade(true, 0); await L.lmReady; await prewarm(); await L.wait(0.2); L.fade(false, 900); }
    mike.release();
    L.canMove = true; L.camMode = 'tp'; L.ply.camCur = null;
    L.objective('把外套挂在涵洞口的栏杆上');
    L.addInteract({ pos: rails, r: 2.1, cone: 1.3, label: '把外套搭在栏杆上', on: () => W.coat === 'none', use: () => {
      W.coat = 'hung'; S.coatHang.position.y = P.rail.y + 0.01; au().ev.papers(); mike.play('pickup');
    } });
    await L.until(() => W.coat === 'hung');
    L.clearInteract();
    L.objective('退到有瓦檐的公交站亭<br><span style="font-size:12px;color:#9fb0aa">离她远一点 — 让她自己出来</span>');
    L.hintFlash('站亭在沟西边，路牌对面', 3.5);
    await L.until(() => inShelter(mike.pos) && mike.pos.distanceTo(_v1.set(P.mouth.x, mike.pos.y, P.mouth.z)) > 5);
    L.objective('在站亭里等');
    await L.wait(1.6);
    // 她先伸手扯住一只袖子，把外套拖进去（短插入镜头）
    await L.cine(async () => {
      W.reach = 1;
      await L.shot({ pos: V(P.mouth.x - 1.3, 0.55, P.mouth.z + 1.6), look: V(P.mouth.x - 0.3, 0.1, P.mouth.z), mm: 40, dur: 1.0, ap: 0.4 });
      au().ev.drag();
      await L.tween(1.3, k => { S.coatHang.position.set(lerp(P.mouth.x - 0.55, P.mouth.x - 0.1, k), lerp(P.rail.y + 0.01, -0.7, k), lerp(P.rail.z, P.mouth.z - 0.25, k)); S.coatHang.rotation.x = k * 1.2; });
      S.coatHang.position.y = -40; W.reach = 0;
      await L.wait(0.6);
    });
    L.canMove = true; L.camMode = 'tp'; L.ply.camCur = null;
    W.coat = 'taken';
    await L.wait(2.4);
    // 裹着外套出来，从公路背面绕进站亭
    eleven.release(); wearCoat(); W.coat = 'worn';
    eleven.place(P.pipe.x, -31.4, 0);
    W.e = 'walk'; W.ePath = [[P.pipe.x - 0.1, -30.6], [107.5, -30.4], [101.85, -29.3], [101.85, -25.1], [104.75, -25.35]]; W.eIdx = 0; W.eSpot = null;
    await L.until(() => W.e === 'arrived');
    L.objective('');
    await L.until(() => mike.pos.distanceTo(eleven.pos) < 4.6 && !W.warn);
    L.canMove = false;
    await L.cine(async () => {
      mike.face(eleven.pos.x, eleven.pos.z); eleven.face(mike.pos.x, mike.pos.z);
      await L.shot({ pos: () => mike.pos.clone().lerp(eleven.pos, 0.5).add(V(1.5, 1.35, 1.4)), look: () => mike.head(V()).lerp(eleven.head(V()), 0.5), mm: 35, dur: 0.1, ap: 0.3 });
      await L.wait(0.9);
      await L.shot({ pos: overShoulder(eleven, mike, 0.5, 0.36, 0.07), look: head(mike), mm: 50, dur: 0.1, ap: 0.6 });
      await L.say('麦克', '我是麦克。你要我怎么叫你？');
      await L.wait(0.7);
      await L.shot({ pos: overShoulder(mike, eleven, 0.55, 0.34, 0.05), look: () => eleven.head(V()).add(V(0, 0.03, 0)), mm: 58, dur: 0.1, ap: 0.7 });
      await L.wait(0.8);
      await L.say('女孩', '十一。');
      await L.wait(0.6);
    });
    W.named = true;
  }

  // ---------------------------------------------------------------- 4 往灯少的那边（站亭玻璃里掉头的白车）
  async function beatGlass() {
    L.phase = 'm10-4';
    if (L.cp === 'shelter') { L.fade(true, 0); await L.lmReady; await prewarm(); await L.wait(0.2); L.fade(false, 900); }
    L.canMove = false;
    // 两人在站亭前沿站定，面朝后墙的玻璃（玻璃里是身后的公路）
    await Promise.race([Promise.all([mike.walkTo(104.55, -27.0, 1.0), eleven.walkTo(104.7, -26.3, 0.9)]), L.wait(4)]);
    mike.faceYaw(-Math.PI / 2); eleven.faceYaw(-Math.PI / 2);
    W.van = { mode: 'uturn', x: 113.6, z: -88, yaw: 0, speed: 11, t: 0, lights: 1, ph: 0, a: 0 };
    await L.cine(async () => {
      W.glassFx = true;
      // 两人身后缓移：玻璃里映出路上越来越近的车灯
      await L.shot({ pos: V(sh.x1 + 0.75, 1.45, -26.55), pos2: V(sh.x1 + 0.35, 1.42, -26.62), look: V(sh.x0, 1.55, -26.7), look2: V(sh.x0, 1.5, -26.68), mm: 30, mm2: 33, dur: 3.4, ap: 0.1 });
      await L.until(() => W.van.ph >= 1 || L.skipping);
      // 十一在玻璃映出头灯前先跨出一步，拉住麦克的背包带（东南角外面看进去）
      eleven.walkTo(104.85, -26.62, 0.7);
      W.grab = 1;
      await L.shot({ pos: V(106.35, 1.25, -25.25), look: () => (strapPt ? strapPt.getWorldPosition(V()) : mike.head(V()).add(V(0, -0.3, 0))), mm: 45, dur: 1.8, ap: 0.25 });
      await L.until(() => W.van.ph >= 2 || L.skipping);
      // 车灯扫进玻璃；她指向屋后的窄道
      W.point = 1;
      await L.shot({ pos: V(sh.x1 + 0.55, 1.38, -26.45), look: V(sh.x0, 1.4, -26.9), mm: 26, dur: 2.2, ap: 0.08 });
      W.grab = 0; mike.face(eleven.pos.x, eleven.pos.z); eleven.face(mike.pos.x, mike.pos.z);
      await L.wait(0.5);
      // 正反打：机位都在站亭敞开的前沿外（x ≥ 105.3），不进侧墙
      await L.shot({ pos: () => V(105.55, eleven.head(V()).y + 0.04, eleven.pos.z + 0.55), look: head(mike), mm: 45, dur: 0.1, ap: 0.3 });
      await L.say('麦克', '我家有一扇后门。你想去吗？');
      await L.shot({ pos: () => V(105.5, mike.head(V()).y + 0.02, mike.pos.z - 0.6), look: head(eleven), mm: 50, dur: 0.1, ap: 0.35 });
      await L.say('十一', '别开前面的灯。');
      W.point = 0;
    });
    W.glassFx = false;
    W.grab = 0;
  }

  // ---------------------------------------------------------------- 5 窄道
  async function beatLane() {
    L.phase = 'm10-5';
    if (L.cp === 'lane') { L.fade(true, 0); await L.lmReady; await prewarm(); await L.wait(0.2); L.fade(false, 900); }
    if (W.van.mode !== 'off') W.van.mode = 'leave';
    L.canMove = true; L.camMode = 'tp'; L.ply.camCur = null;
    W.follow = true; W.e = 'follow';
    L.objective('带十一从屋后的窄道离开<br><span style="font-size:12px;color:#9fb0aa">绕到小屋背后，别走公路 · 别开手电</span>');
    const inLane = p => p.x > P.fenceX && p.x < P.house.x0 + 0.1;
    let warnedLawn = false;
    await L.until(() => {
      if (inLane(mike.pos) && mike.pos.z < -27.5 && mike.pos.z > -31.2) W.passed = true;
      if (!W.passed && mike.pos.z > -22.4 && mike.pos.x < 101 && !warnedLawn) { warnedLawn = true; L.hintFlash('前面街上的灯太亮 — 绕回去，从屋后的窄道走', 3.2); }
      if (mike.pos.z < -23 || mike.pos.x > 101) warnedLawn = false;
      return W.passed && inLane(mike.pos) && mike.pos.z > P.exitZ - 1.2 && eleven.pos.distanceTo(mike.pos) < 4.5;
    });
    L.canMove = false; L.objective('');
    await L.cine(async () => {
      mike.walkTo(92.75, -18.8, 1.2); setTimeout(() => eleven.walkTo(92.7, -19.6, 1.1), 400);
      await L.shot({ pos: V(92.75, 1.55, -27.5), look: V(92.7, 1.1, -19), mm: 32, dur: 3.4, ap: 0.2 });
    });
    L.fade(true, 1200); await L.wait(1.4);
  }

  // ---------------------------------------------------------------- 每帧
  const _wc = new THREE.Color();
  function update(dt) {
    S.update(dt, api.camera.position);
    // 预编译（黑场）期间：远处的树块、林地道具也先显示，让它们的着色器一起编好
    if (!L.warmed) { for (const c of S.treeChunks || []) c.visible = true; for (const c of S.scatterMeshes || []) c.visible = true; }
    // 过场近景里机位补光会把人照爆（平方反比），近景时压低
    cfg.fillOut = L.inCine ? 0.14 : 0.5;
    // 过场里贴近人物（< 1.6 m）的镜头曝光压一半：白病号服在近处不过曝
    { const near = L.inCine && Math.min(api.camera.position.distanceTo(eleven.head(_v1)), api.camera.position.distanceTo(mike.head(_v2))) < 1.6; L.expoMul = (L.expoMul || 1) + ((near ? 0.55 : 1) - (L.expoMul || 1)) * Math.min(1, dt * 6); }
    W.lowerT = Math.max(0, W.lowerT - dt);
    if (W.lowerT > 0) state.pitch += (-0.88 - state.pitch) * Math.min(1, dt * 5);
    torchGuard(dt);
    updateVan(dt);
    updateEleven(dt);
    updateWarn(dt);
    // 十一的手：护头 / 抓背包带 / 指路 / 伸手扯袖子（动作层之后再拧胳膊）
    W.coverT += ((W.cover ? 1 : 0) - W.coverT) * Math.min(1, dt * 4);
    W.grabT += ((W.grab ? 1 : 0) - W.grabT) * Math.min(1, dt * 3);
    W.pointT += ((W.point ? 1 : 0) - W.pointT) * Math.min(1, dt * 3);
    W.reachT += ((W.reach ? 1 : 0) - W.reachT) * Math.min(1, dt * 3);
    W.clutchT = (W.clutchT || 0) + (((worn && !W.grab && !W.point) ? 1 : 0) - (W.clutchT || 0)) * Math.min(1, dt * 3);
    if (eleven.ok && (W.coverT > 0.01 || W.grabT > 0.01 || W.pointT > 0.01 || W.reachT > 0.01 || W.clutchT > 0.01)) {
      eleven.root.updateMatrixWorld(true);
      const hp = eHead ? eHead.getWorldPosition(V()) : eleven.head(V());
      const yaw = eleven.root.rotation.y, fw = V(Math.sin(yaw), 0, Math.cos(yaw)), rt = V(-Math.cos(yaw), 0, Math.sin(yaw));
      if (W.coverT > 0.01) {
        // 双手捂住后脑勺，手肘往前收（护头）
        armIK(EL, hp.clone().addScaledVector(fw, -0.07).addScaledVector(rt, -0.045).add(V(0, 0.03, 0)), hp.clone().addScaledVector(rt, -0.22).addScaledVector(fw, 0.5).add(V(0, -0.2, 0)), W.coverT);
        armIK(ER, hp.clone().addScaledVector(fw, -0.07).addScaledVector(rt, 0.045).add(V(0, 0.03, 0)), hp.clone().addScaledVector(rt, 0.22).addScaledVector(fw, 0.5).add(V(0, -0.2, 0)), W.coverT);
      }
      if (W.grabT > 0.01 && strapPt) {
        const s = strapPt.getWorldPosition(V());
        armIK(ER, s, s.clone().add(V(0, -0.5, 0)).addScaledVector(rt, -0.3), W.grabT * 0.95);
      }
      if (W.pointT > 0.01) {
        const sh0 = EL.up.getWorldPosition(V()), tgt = V(P.fenceX + 0.6, 1.2, -29.5);
        const d = tgt.sub(sh0).normalize();
        armIK(EL, sh0.clone().addScaledVector(d, 0.5), sh0.clone().add(V(0, -0.6, 0)), W.pointT);
      }
      if (W.clutchT > 0.01) {
        // 冷得裹紧外套：两只手在胸口攥住前襟（左手压在右手上面），手肘往下垂、贴着两肋往外让开一点；
        // agent-d2：以前两只手伸到对侧肋下，胳膊几乎拉直（肩→手 0.43 m ≈ 胳膊全长），手肘被拉进衣身、小臂整段插进前片。
        // 现在手都在中线附近、离 Spine2 前方 ≥ 0.25 m，胳膊弯着，手肘的极向量往下、往外、略往后。数值见 CLUTCH（coat-probe 量穿插）
        const C = CLUTCH, c = (eSpine ? eSpine.getWorldPosition(V()) : hp.clone().add(V(0, -0.3, 0)));
        const tl = c.clone().addScaledVector(fw, C.lf).addScaledVector(rt, C.lr).add(V(0, C.ly, 0));
        const tr = c.clone().addScaledVector(fw, C.rf).addScaledVector(rt, C.rr).add(V(0, C.ry, 0));
        armIK(EL, tl, c.clone().addScaledVector(rt, -C.pr).addScaledVector(fw, C.pf).add(V(0, C.py, 0)), W.clutchT);
        if (!W.grab) armIK(ER, tr, c.clone().addScaledVector(rt, C.pr).addScaledVector(fw, C.pf).add(V(0, C.py, 0)), W.clutchT);
      }
      if (W.reachT > 0.01) { const c = S.coatHang.getWorldPosition(V()); armIK(ER, c, c.clone().add(V(0, -0.6, 0.3)), W.reachT); }
    }
    // 过场里的手电：从麦克的手照到他脚前的地上
    const bm = S.mikeBeam; bm.intensity += ((W.beam ? 34 : 0) - bm.intensity) * Math.min(1, dt * 12);
    if (bm.intensity > 0.05) { const yaw = mike.root.rotation.y, hp = mike.head(V()); bm.position.set(hp.x + Math.cos(yaw) * 0.18 + Math.sin(yaw) * 0.25, hp.y - 0.45, hp.z - Math.sin(yaw) * 0.18 + Math.cos(yaw) * 0.25); bm.target.position.set(mike.pos.x + Math.sin(yaw) * 1.0, mike.pos.y, mike.pos.z + Math.cos(yaw) * 1.0); bm.target.updateMatrixWorld(); }
    updateGlassFx();
    updateWetLights();
  }
  // 站亭玻璃里的车灯倒影：车灯关于玻璃面（x = 常数）的镜像点，和镜头连线与玻璃面的交点就是倒影在玻璃上的位置
  function updateGlassFx() {
    const G = S.glassGlow, R = S.glassRect; if (!G) return;
    const on = W.glassFx && W.van.mode === 'uturn';
    const cam = api.camera.position, van = S.van, yaw = W.van.yaw;
    // 车头朝向和“车 → 玻璃”的夹角：车灯冲着站亭时最亮
    const face = clamp(-Math.sin(yaw) * 0.9 + 0.25, 0, 1);
    [-0.72, 0.72].forEach((x, k) => {
      const g = G[k]; let op = 0;
      if (on) {
        const hp = van.localToWorld(V(x, 1.02, 2.46)); const m = V(2 * R.x - hp.x, hp.y, hp.z);
        const t = (R.x - cam.x) / (m.x - cam.x);
        if (t > 0 && t < 1) { const p = cam.clone().lerp(m, t);
          if (p.y > R.y0 && p.y < R.y1 && p.z > R.z0 && p.z < R.z1) { g.position.set(R.x, p.y, p.z); const d = cam.distanceTo(m); g.scale.setScalar(clamp(5.5 / d, 0.08, 0.6) * (0.6 + face)); op = (0.35 + 0.65 * face) * clamp(1.6 - d / 30, 0.2, 1); } }
      }
      g.material.opacity += (op - g.material.opacity) * 0.5;
    });
  }
  function updateVan(dt) {
    const v = W.van, van = S.van, hl = S.vanLight;
    if (v.mode === 'off') { hl.intensity = 0; van.position.set(116.6, 0, 400); L.engineGain += (0 - (L.engineGain || 0)) * Math.min(1, dt * 2); return; }
    v.t += dt;
    if (v.mode === 'pass') { v.z -= v.speed * dt; if (v.z < -150) v.mode = 'off'; }
    else if (v.mode === 'uturn') {
      // 从北边开回来（往南），在支路口三点掉头：先往右拐进支路口（车灯扫过沟和站亭），倒出来，再往北开走
      if (v.ph === 0) { v.yaw = 0; v.x = 113.6; v.z += v.speed * dt; v.speed += (5 - v.speed) * Math.min(1, dt * 0.6); if (v.z > -44) v.ph = 1; }
      else if (v.ph === 1) { v.z += v.speed * dt; v.speed += (2.2 - v.speed) * Math.min(1, dt * 1.0); if (v.z > -28.4) { v.ph = 2; v.a = 0; v.z0 = v.z; } }
      // 往右（站亭那边）打满方向往前拱一下：车灯正对着站亭扫过去
      else if (v.ph === 2) { v.a = Math.min(1, v.a + dt / 2.6); const k = ease(v.a), q = k * Math.PI / 2; v.x = 113.6 - 1.5 * (1 - Math.cos(q * 0.8)); v.z = v.z0 + 1.6 * Math.sin(q * 0.8); v.yaw = -q * 0.72; v.speed = 1.4; if (v.a >= 1) { v.ph = 3; v.a = 0; v.x3 = v.x; v.z3 = v.z; v.y3 = v.yaw; } }
      // 倒车回到对向车道，车头转向北
      else if (v.ph === 3) { v.a = Math.min(1, v.a + dt / 2.8); const k = ease(v.a); v.x = lerp(v.x3, 116.2, k); v.z = lerp(v.z3, v.z3 - 2.2, k); v.yaw = lerp(v.y3, -Math.PI, k); v.speed = 1.2; if (v.a >= 1) { v.ph = 4; v.speed = 2; v.x = 116.2; } }
      else { v.yaw = -Math.PI; v.x = 116.2; v.speed += (10 - v.speed) * Math.min(1, dt * 0.5); v.z -= v.speed * dt; if (v.z < -160) v.mode = 'off'; }
    } else if (v.mode === 'leave') { v.yaw = Math.PI; v.speed = Math.max(v.speed, 8); v.z -= v.speed * dt; if (v.z < -160) v.mode = 'off'; }
    else if (v.mode === 'warn') { v.yaw = Math.PI; v.x = 116.6; v.speed = 0; }
    const vis = v.mode !== 'off' && v.mode !== 'warn';
    if (vis) { van.position.set(v.x, S.groundY(v.x, v.z), v.z); van.rotation.y = v.yaw; } else van.position.set(116.6, 0, 400);
    const ud = van.userData; ud.headM.emissiveIntensity = 6 * v.lights; ud.tailM.emissiveIntensity = 2.5 * v.lights;
    van.updateMatrixWorld(true);
    const f = van.localToWorld(V(0, 1.0, 2.6)), t = van.localToWorld(V(0, -0.2, 14));
    hl.position.copy(f); hl.target.position.copy(t); hl.target.updateMatrixWorld();
    hl.intensity = vis ? 95 * v.lights : 0;
    const d = van.position.distanceTo(api.camera.position);
    L.engineGain = vis ? clamp(1.15 - d / 55, 0, 0.45) : (v.mode === 'warn' ? 0.12 : 0);
    L.engineSpeed = vis ? clamp(v.speed / 5, 0.3, 2.2) : 0.4;
  }
  // 十一：自己走 / 停下 / 跟着麦克
  function updateEleven(dt) {
    if (!eleven.ok) return;
    const mp = mike.pos, ep = eleven.pos;
    if (W.e === 'walk' && W.ePath) {
      const dm = mp.distanceTo(ep);
      // 麦克朝她走过来（在靠近、而且离得不远）/ 贴得太近 / 离开站亭 / 上了公路：她停下等（1.5 s 内没再靠近才接着走）
      const approaching = mike.speed > 0.35 && dm < 2.6 && dm < (W.prevDm ?? 99) - 0.004;
      W.prevDm = dm;
      if (approaching || dm < 1.35) W.closeT = 1.5; else W.closeT = Math.max(0, (W.closeT || 0) - dt);
      const away = !inShelter(mp, 1.2) && W.eIdx >= 2;
      const wait = W.closeT > 0 || W.warn || away;
      if (wait) { eleven.want = null; eleven.face(mp.x, mp.z); if (!W.eWait) { W.eWait = true; if (W.closeT > 0) L.hintFlash('她停住了 — 退开一点，让她自己过来', 2.6); else if (!W.warn) L.hintFlash('她在站亭后面停下了 — 回站亭里等', 2.6); } return; }
      W.eWait = false;
      if (!eleven.want) {
        if (W.eIdx < W.ePath.length) { const [x, z] = W.ePath[W.eIdx]; if (Math.hypot(ep.x - x, ep.z - z) < 0.15) W.eIdx++; else goto(eleven, x, z, 0.85); }
        else {
          // 自己决定停在哪：站亭里离麦克 1.6–2.6 m 的那一头
          const spots = [[105.8, -26.25], [105.9, -27.2], [104.6, -26.35], [106.95, -25.4]];
          if (!W.eSpot) { let best = null, bs = 1e9; for (const [x, z] of spots) { const d = Math.hypot(mp.x - x, mp.z - z); const sc = d < 1.5 ? 50 + (1.5 - d) : Math.abs(d - 2.0); if (sc < bs) { bs = sc; best = [x, z]; } } W.eSpot = best; }
          if (Math.hypot(ep.x - W.eSpot[0], ep.z - W.eSpot[1]) < 0.15) { W.e = 'arrived'; eleven.face(mp.x, mp.z); }
          else goto(eleven, W.eSpot[0], W.eSpot[1], 0.7);
        }
      }
    } else if (W.e === 'arrived') { eleven.face(mp.x, mp.z); }
    else if (W.e === 'follow') {
      // 跟着麦克走过的路（脚印点）走，不穿墙：落后 1.3 m 左右
      const T = W.trail || (W.trail = [[ep.x, ep.z]]);
      const last = T[T.length - 1];
      if (Math.hypot(mp.x - last[0], mp.z - last[1]) > 0.35) T.push([mp.x, mp.z]);
      if (W.warn) { eleven.want = null; eleven.face(mp.x, mp.z); return; }
      let rest = Math.hypot(mp.x - T[T.length - 1][0], mp.z - T[T.length - 1][1]);
      for (let i = T.length - 1; i > 0; i--) rest += Math.hypot(T[i][0] - T[i - 1][0], T[i][1] - T[i - 1][1]);
      rest += Math.hypot(ep.x - T[0][0], ep.z - T[0][1]);
      while (T.length > 1 && Math.hypot(ep.x - T[0][0], ep.z - T[0][1]) < 0.3) T.shift();
      if (rest > 1.5) goto(eleven, T[0][0], T[0][1], rest > 4 ? 2.6 : 1.45);
      else { eleven.want = null; eleven.face(mp.x, mp.z); }
    }
  }
  // 沿公路走：白车接近的提示，十一停在掩体后
  function updateWarn(dt) {
    const active = (L.phase === 'm10-3' && W.coat !== 'none') || L.phase === 'm10-5';
    const bad = active && L.canMove && onRoad(mike.pos);
    if (bad && !W.warn) { W.warn = true; W.warnT = 0; L.hintFlash('公路那头有引擎的低鸣 — 白车在附近。离开公路！', 3.4); if (W.van.mode === 'off') W.van.mode = 'warn'; }
    if (W.warn) { W.warnT += dt; if (!bad) { W.warn = false; if (W.van.mode === 'warn') W.van.mode = 'off'; } }
  }
  function updateWetLights() {
    const U = S.wetLights; if (!U) return;
    U.uWT.value = L.t;
    let n = 0;
    const put = (pos, hex, w, dir, cosc) => { if (n >= 8) return; _wc.setHex(hex); U.uWL.value[n].set(pos.x, pos.y, pos.z, w); U.uWC.value[n].set(_wc.r, _wc.g, _wc.b); U.uWD.value[n].set(dir ? dir.x : 0, dir ? dir.y : 0, dir ? dir.z : 0, cosc || 0); n++; };
    if (W.van.mode !== 'off' && W.van.mode !== 'warn' && W.van.lights > 0.05) { const van = S.van; for (const x of [-0.72, 0.72]) { const p = van.localToWorld(V(x, 1.02, 2.46)); put(p, 0xfff1d6, 2.0, V(Math.sin(W.van.yaw), -0.05, Math.cos(W.van.yaw)).normalize(), Math.cos(0.5)); } }
    if (L.torchOn && S.lights.torch) { const t = S.lights.torch; put(t.position, 0xfff0d8, 1.2, t.target.position.clone().sub(t.position).normalize(), Math.cos(0.42)); }
    const cp = api.camera.position;
    const fx = S.outdoorFix.slice().sort((a, b) => a.pos.distanceToSquared(cp) - b.pos.distanceToSquared(cp));
    for (const f of fx) put(f.pos, f.color, Math.min(2.2, (f.I || 4) / 9));
    for (; n < 8; n++) U.uWL.value[n].w = 0;
  }

  L.start(api.from || 'sign');
  return L;
}
