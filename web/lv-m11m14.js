// lv-m11m14.js — 第三幕后半（A 批）：m11「后门留着」/ m12「门闩」/ m13「围栏外」/ m14「围栏缺口」
//   剧本 docs_script.md L348–L429。一个文件四关，按 api.mission 分支；布景在 set-m11m14.js。
//
//   m11 麦克｜11/7 21:15 惠勒家后院 → 地下室
//     1【可玩】绕到树篱里面（车道感应灯亮着别过去；灯灭后带十一穿过露天一段）→ 外门前蹭鞋、柜门声、十一把手缩进袖子
//     2【可玩】打开罩着布的台灯，毛巾 / 饼干 / 水放到矮桌，坐到离楼梯最近的一阶 → 十一把水杯缺口转向自己
//     3【混合】麦克当面抬起旧搭闩 → 玩家退开一步 → 十一自己拉开一条门缝看外面
//     4【演出】门后有风：十一用脚把空椅子推给麦克，外门被风吹合两次、第三次撞进搭闩 → m12
//     失败 / 回接：麦克走进亮着的车道灯区 → 十一停下，灯灭后回到树篱一侧等；走到前院（门廊灯 / 前厅亮着）→ 任务失败回检查点
//     检查点：yard / room / outdoor / chair
//   m12 十一｜11/7 22:00 地下室
//     1【混合】麦克压门把，门磕回原位 → 检查搭闩、铁屑、门缝、门顶的横铁
//     2【可玩】念力：锁定横铁 → 抖半格时保持 → 准星略抬到槽口上沿、沿槽缓推 → 抵住槽末端停稳再松手
//     3【可玩】自己推门 → 门缝近景、水汽、门挡 → 从屋里放下门把
//     4【演出】镇地图：两人各压一角，十一的指尖停在没描到的边缘 → m13
//     失败 / 回接：提前松手横铁落回原位；蓄力过量手抖、声场收窄，松手歇一会儿再试；对麦克用念力 → 任务失败回检查点
//     检查点：door / bar / open / map
//   m13 十一｜11/8 16:00 实验室对面林坡（公路南边）
//     1【可玩】旧界桩前蹲下、把麦克拽低 → 从枝叶间辨认白色建筑、新漆的车道口（挂牌）、有接缝的围栏
//     2【混合】倒车蜂鸣拉近，踩断枝条；麦克摊开地图，手指按着回镇的路
//     3【可玩】沿林坡横移，两个隐蔽观察点各记一次巡逻灯 → 低石墙边树皮上的白布
//     4【演出】铁栏的影子；远处歪了一截的围栏；麦克在地图上圈出落点 → 下到涵洞口 → m14
//     失败 / 回接：巡逻灯扫到林边 → 十一拉麦克退回最近的观察点（进度不丢）；走上公路 / 念力用在人身上 → 任务失败回检查点
//     检查点：ridge / slope / circle
//   m14 十一｜11/8 16:35 西南围栏、排水渠外侧、路边公话
//     1【可玩】趴在草里看围栏缺口：弯折的旧铁丝、病号服第二块布、新手电和工作靴 → 看守走到柱边 → 后退，不进灯下
//     2【可玩】顺细沟下到渠口 → 手电照到「B3 回水」和导管旁的方框 → 用地图路标定位入口 → 十一把符号画到纸边
//     3【演出】街边公话：麦克给霍普报渠口和白车
//     4【演出】给南希回电 → 操作交回麦克（E 挂好听筒）→ m15
//     失败 / 回接：被看守发现 → 退回上个掩体，计满任务失败回检查点（已完成的围栏观察不重复）；走上公路 / 念力用在人身上 → 任务失败
//     检查点：fence / drain / phone
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { createLevel, V, clamp, lerp, ease, fovOf } from './levelkit.js';
import { buildTown } from './act1-set.js';
import { addWheeler, WH, buildLab, LAB } from './set-m11m14.js';

const COLORS = { '麦克': '#9fd0ff', '十一': '#f2d4e2', '霍普': '#e8c890', '南希': '#f0b8a0' };
const CPS = { m11: ['yard', 'room', 'outdoor', 'chair'], m12: ['door', 'bar', 'open', 'map'], m13: ['ridge', 'slope', 'circle'], m14: ['fence', 'drain', 'phone'] };
const NEXT = { m11: 'm12', m12: 'm13', m13: 'm14', m14: 'm15' };
const angWrap = d => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const yawOf = (dx, dz) => Math.atan2(-dx, -dz);             // 镜头 state.yaw：朝 (dx, dz) 看
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3();

// ---------------------------------------------------------------- 骨骼工具（同 lv-m10.js 的做法：动作层之后叠 IK）
function bone(actor, ...names) {
  let b = null;
  if (actor.model) actor.model.traverse(o => { if (b || !o.isBone) return; const n = o.name.replace(/^mixamorig:?/, ''); if (names.some(x => (x instanceof RegExp ? x.test(n) : n === x))) b = o; });
  return b;
}
function turnBone(b, from, to, w) {
  if (!b || w <= 0) return;
  const f = from.clone().normalize(), t = to.clone().normalize();
  if (f.lengthSq() < 1e-8 || t.lengthSq() < 1e-8) return;
  _q.setFromUnitVectors(f, t); if (w < 1) _q.slerp(_q3.identity(), 1 - w);
  b.getWorldQuaternion(_q2); _q.multiply(_q2);
  b.parent.getWorldQuaternion(_q2); _q2.invert();
  b.quaternion.copy(_q2.multiply(_q)); b.updateMatrixWorld(true);
}
function armIK(A, target, pole, w) {
  if (!A || !A.up || !A.lo || !A.hand || w <= 0.001) return;
  A.up.updateMatrixWorld(true);
  const S = A.up.getWorldPosition(_v1).clone(), E = A.lo.getWorldPosition(_v2).clone(), H = A.hand.getWorldPosition(_v3).clone();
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
  return { up: bone(actor, L ? 'LeftArm' : 'RightArm', L ? 'upperarm_l' : 'upperarm_r'), lo: bone(actor, L ? 'LeftForeArm' : 'RightForeArm', L ? 'lowerarm_l' : 'lowerarm_r'), hand: bone(actor, L ? 'LeftHand' : 'RightHand', L ? 'hand_l' : 'hand_r') };
}
function legRig(actor, side) {
  const L = side === 'l';
  return { up: bone(actor, L ? 'LeftUpLeg' : 'RightUpLeg', L ? 'thigh_l' : 'thigh_r'), lo: bone(actor, L ? 'LeftLeg' : 'RightLeg', L ? 'calf_l' : 'calf_r'), foot: bone(actor, L ? 'LeftFoot' : 'RightFoot', L ? 'foot_l' : 'foot_r') };
}
// 一条腿往前 / 往后摆（蹭鞋、用脚推椅子）：大腿从当前方向朝身前转 amt 弧度
function swingLeg(actor, Lg, amt) {
  if (!Lg || !Lg.up || !Lg.lo || Math.abs(amt) < 0.002) return;
  actor.root.updateMatrixWorld(true);
  const yaw = actor.root.rotation.y, fw = V(Math.sin(yaw), 0, Math.cos(yaw));
  const hp = Lg.up.getWorldPosition(V()), kp = Lg.lo.getWorldPosition(V()), d = kp.clone().sub(hp);
  const to = d.clone().applyAxisAngle(V(-fw.z, 0, fw.x).normalize(), -amt);
  turnBone(Lg.up, d, to, 1);
}

export function createMission(api) {
  const MID = CPS[api.mission] ? api.mission : 'm11';
  const LIST = CPS[MID];
  const { state } = api;
  let L;
  const wheeler = MID === 'm11' || MID === 'm12';

  // ---------------------------------------------------------------- 十一的外套（m10 里霍普给的那件，一直穿着）
  let coatSrc = null;
  const foldTex = new THREE.TextureLoader().loadAsync('assets/models/people/eleven_coat_folds.jpg').then(t => { t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t; }, () => null);
  const COAT_FOLD = { k: 1.0 };
  const coatReady = Promise.all([new GLTFLoader().loadAsync('assets/models/people/eleven_coat.glb'), foldTex]).then(([g, ft]) => {
    coatSrc = g;
    g.scene.traverse(o => { if (o.isMesh && o.material) { const m = o.material; m.envMapIntensity = 0.45; if (m.map) m.map.anisotropy = 4;
      const ga = o.geometry.attributes; if (ga.uv1 && !ga.wetv) { o.geometry.setAttribute('wetv', ga.uv1); o.geometry.deleteAttribute('uv1'); }
      if (ga.uv2 && !ga.foldv) { o.geometry.setAttribute('foldv', ga.uv2); o.geometry.deleteAttribute('uv2'); }
      if (/canvas|cord/.test(m.name)) { m.roughness = 0.95; m.normalScale && m.normalScale.set(1.15, 1.15);
        const fold = !!(ft && o.geometry.attributes.foldv);
        // 雨停了：外套还有点潮（m11 / m12），第二天已经干了（m13 / m14）
        const wetK = wheeler ? 0.82 : 1.0;
        m.onBeforeCompile = sh => {
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 wetv;\nvarying float vWet;' + (fold ? '\nattribute vec2 foldv;\nvarying vec2 vFold;' : ''))
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWet = wetv.x;' + (fold ? '\nvFold = foldv;' : ''));
          let fs = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWet;' + (fold ? '\nvarying vec2 vFold;\nuniform sampler2D foldMap;\nuniform float foldK;' : ''))
            .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor *= mix(1.0, ${wetK.toFixed(2)}, clamp(vWet, 0.0, 1.0));`);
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
        m.customProgramCacheKey = () => 'm11coat' + (wheeler ? 'w' : 'd') + (fold ? 'f' : ''); } } });
    return g;
  }, () => null);
  const CLUTCH = { lf: 0.27, lr: 0.02, ly: 0.07, rf: 0.27, rr: -0.02, ry: -0.05, pr: 0.6, pf: 0.2, py: -0.3 };

  // ---------------------------------------------------------------- 世界状态（跨检查点保留的放在 KEEP 里）
  const KEEP = { fenceSeen: false, seen: {} };
  const W = { said: {}, e: 'idle', trail: null, follow: null };
  const cfg = {
    id: MID, colors: COLORS, firstCp: LIST[0],
    build: r => {
      let S;
      if (wheeler) { S = buildTown(r, { rain: false, bake: false, torch: false }); addWheeler(S, MID); }
      else S = buildLab(r, { mission: MID });
      S.propsReady = Promise.all([S.propsReady, S.ready, coatReady]).then(x => x[0]);
      return S;
    },
    expoIn: wheeler ? 1.35 : 1, expoOut: wheeler ? 2.6 : (MID === 'm14' ? 1.15 : 1.0), fillOut: wheeler ? 0.4 : 0.05, fillIn: 0.12,
    torchI: 46, camOut: 2.7, camIn: 1.9, walkSpeed: 1.45, runSpeed: 3.8,
    setup(cp) { setup(cp); },
    async run(cp) {
      const i = Math.max(0, LIST.indexOf(cp || LIST[0]));
      // 从中间的检查点直接进（&from=）：先等着色器编完、黑场淡入；第一个检查点的节拍自己做开场
      if (!W.booted) { W.booted = true; if (i > 0) await openFade(); }
      if (MID === 'm11') { if (i <= 0) await m11Yard(); if (i <= 1) await m11Room(); if (i <= 2) await m11Door(); await m11Chair(); }
      if (MID === 'm12') { if (i <= 0) await m12Door(); if (i <= 1) await m12Bar(); if (i <= 2) await m12Open(); await m12Map(); }
      if (MID === 'm13') { if (i <= 0) await m13Ridge(); if (i <= 1) await m13Slope(); await m13Circle(); }
      if (MID === 'm14') { if (i <= 0) await m14Fence(); if (i <= 1) await m14Drain(); await m14Phone(); }
      L.finish({ next: NEXT[MID] });
    },
    update(dt) { update(dt); },
    onKey(e) { return onKey(e); },
    onMouse(e) { if (e.button === 0 && TK.allowed) { tkPress(); return true; } return false; },
    onMouseUp(e) { if (e.button === 0) tkRelease(false); },
    debug: () => ({ mission: MID, W: { e: W.e, light: +(W.light || 0).toFixed(2), eHold: !!W.eHold, carry: W.carry && W.carry.slice(), placed: W.placed && Object.keys(W.placed), s: +(W.barS || 0).toFixed(2), seated: !!W.barSeated, found: W.found && Object.keys(W.found), obs: W.obs, meter: +(W.meter || 0).toFixed(2), caught: W.caught || 0 },
      TK: { allowed: TK.allowed, holding: TK.holding, target: TK.target && TK.target.id, cand: TK.cand && TK.cand.id, charge: +TK.charge.toFixed(2), strain: +TK.strain.toFixed(2), fatigue: +TK.fatigue.toFixed(2) },
      fail: failing ? failReason : null, eleven: eleven.pos.toArray().map(v => +v.toFixed(2)), mike: mike.pos.toArray().map(v => +v.toFixed(2)), pitch: +state.pitch.toFixed(2), fps: L.fpsNow }),
  };
  L = createLevel(api, cfg);
  L.api = api; L.W = W; L.KEEP = KEEP;
  const S = L.S, au = L.au, post = L.post;
  const mike = L.actor('mike', { player: MID === 'm11', armDamp: 0.45, name: '麦克' });
  const eleven = L.actor('eleven', { player: MID !== 'm11', name: '十一' });
  const extras = [];
  if (MID === 'm13') { extras.push(L.actor('eric', { name: '巡逻员' }), L.actor('claudia', { name: '推床的人' })); }
  if (MID === 'm14') { extras.push(L.actor('eric', { name: '看守' })); }
  for (const a of extras) darkUniform(a);
  L.setPlayer(MID === 'm11' ? mike : eleven);
  L.speakers = { '麦克': mike, '十一': eleven };
  const ER = armRig(eleven, 'r'), EL = armRig(eleven, 'l'), MR = armRig(mike, 'r'), ML = armRig(mike, 'l');
  const ELr = legRig(eleven, 'r'), MLr = legRig(mike, 'r'), MLl = legRig(mike, 'l');
  const eSpine = bone(eleven, 'Spine2'), eHead = bone(eleven, 'Head');
  const head = a => () => a.head(V());
  // 实验室的人：黑制服（材质复制一份再压暗，不动共享的模型缓存）
  function darkUniform(a) {
    if (!a.ok) return;
    a.model.traverse(o => { if (o.isMesh && o.material && !/skin|face|head|eye/i.test(o.material.name || '')) { o.material = o.material.clone(); if (o.material.color) o.material.color.multiplyScalar(0.28); } });
  }

  // ---------------------------------------------------------------- 外套（复刻 m10 的穿法：外套 SkinnedMesh 绑到十一自己的骨头上，盖住的身体三角形藏起来）
  let worn = null;
  const COAT_HEM = 0.5;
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
    return { mesh, g0, g };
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
  }
  // 病号服下摆和右袖口的撕口（m10 起就有）：复制一份顶点位置改，不动共享模型
  function tearGown() {
    if (W.torn || !eleven.ok) return; W.torn = true;
    let gm = null; eleven.model.traverse(o => { if (!gm && o.isSkinnedMesh && /gown/i.test(o.material.name || '')) gm = o; });
    if (!gm) return;
    const g0 = gm.geometry, pos = g0.attributes.position.clone(), n = pos.count;
    const jag = (u, seed) => { const a = 1 - Math.abs(u); if (a <= 0) return 0; return Math.max(0, Math.min(1, a * 1.25 + Math.sin(u * 19 + seed) * 0.16 + Math.sin(u * 41 + seed * 2) * 0.08)) * Math.min(1, a * 4); };
    let minY = 1e9, zc = 0, cnt = 0;
    for (let i = 0; i < n; i++) minY = Math.min(minY, pos.getY(i));
    for (let i = 0; i < n; i++) if (pos.getY(i) < minY + 0.02) { zc += pos.getZ(i); cnt++; }
    zc /= Math.max(1, cnt);
    const D = 0.07, band = D * 1.35, th0 = 0.42, tw = 0.3;
    for (let i = 0; i < n; i++) {
      const y = pos.getY(i); if (y > minY + band) continue;
      const dth = angWrap(Math.atan2(pos.getX(i), pos.getZ(i) - zc) - th0);
      const d = D * jag(dth / tw, 1.3); if (d <= 0) continue;
      pos.setY(i, y + d * (1 - (y - minY) / band));
    }
    const g = new THREE.BufferGeometry();
    for (const k in g0.attributes) g.setAttribute(k, k === 'position' ? pos : g0.attributes[k]);
    g.setIndex(g0.index); for (const gr of g0.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    g.boundingBox = g0.boundingBox; g.boundingSphere = g0.boundingSphere;
    gm.geometry = g;
  }

  // ---------------------------------------------------------------- 界面：任务失败 / 念力准星 / 选择题
  const ui = document.createElement('div');
  ui.innerHTML = `<style>
    #lvl .mf{position:absolute;left:0;right:0;top:38%;padding:22px 0;background:rgba(0,0,0,.72);text-align:center;opacity:0;transition:opacity .4s}
    #lvl .mf .t{font:700 40px/1.2 "Microsoft YaHei",sans-serif;letter-spacing:.3em;color:#e8291c;text-shadow:0 2px 8px #000}
    #lvl .mf .r{margin-top:10px;font-size:17px;color:#eee}
    #lvl .mf .k{margin-top:8px;font-size:12px;letter-spacing:2px;color:#9aa}
    #lvl .rt{position:absolute;left:50%;top:50%;width:30px;height:30px;margin:-15px;border-radius:50%;border:1.5px solid rgba(200,255,240,.55);opacity:0;transition:opacity .2s;
      background:conic-gradient(var(--c,#c8fff0) calc(var(--p,0)*360deg), transparent 0) border-box;-webkit-mask:radial-gradient(circle, transparent 11px, #000 12px);mask:radial-gradient(circle, transparent 11px, #000 12px)}
    #lvl .rd{position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px;border-radius:50%;background:#e8f2ee;opacity:0;transition:opacity .2s}
    #lvl .rl{position:absolute;left:50%;top:calc(50% + 22px);transform:translateX(-50%);font-size:12px;color:#c8fff0;text-shadow:0 1px 3px #000;opacity:0;white-space:nowrap}
    #lvl .qz{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:520px;background:rgba(14,16,16,.92);border:1px solid rgba(255,255,255,.2);padding:18px 22px;display:none;pointer-events:auto;font-size:15px}
    #lvl .qz img{width:100%;display:block;margin:8px 0;border:1px solid #444}
    #lvl .qz button{display:block;width:100%;margin:6px 0;padding:8px;background:#1d2422;color:#e8efe9;border:1px solid #4a5a54;font-size:14px;text-align:left;cursor:pointer}
    #lvl .qz .m{color:#f0c890;min-height:20px;margin-top:6px;font-size:13px}
    #lvl .meter{position:absolute;left:50%;top:9vh;width:220px;height:6px;margin-left:-110px;background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.25);opacity:0;transition:opacity .3s}
    #lvl .meter i{display:block;height:100%;width:0;background:#e8a03a}
  </style><div class="mf"><div class="t">任务失败</div><div class="r"></div><div class="k"></div></div>
  <div class="rt"></div><div class="rd"></div><div class="rl"></div><div class="qz"></div><div class="meter"><i></i></div>`;
  L.ui.appendChild(ui);
  const $ = s => ui.querySelector(s);
  const el = { mf: $('.mf'), mfr: $('.mf .r'), mfk: $('.mf .k'), rt: $('.rt'), rd: $('.rd'), rl: $('.rl'), qz: $('.qz'), meter: $('.meter'), meterI: $('.meter i') };
  let failing = false, failReason = null;
  // 任务失败：画面褪灰 + 失败音 + 屏幕中间写清原因 → 3 秒后回到最近的检查点（任何情况下都能回去，不会卡住）
  function failMission(reason, cp) {
    if (failing || !L.active) return;
    failing = true; failReason = reason;
    L.failing = true; L.lastFail = { reason, cp: cp || L.cp, t: +L.t.toFixed(1) };   // 和 B 批一致，测试 / 调试面板读这个
    tkRelease(true, true);
    L.canMove = false; L.hint(''); L.objective('');
    el.mfr.textContent = reason; el.mfk.textContent = '回到最近的检查点…'; el.mf.style.opacity = '1';
    au().ev.missionFail && au().ev.missionFail();
    W.failK = 1;
    const ep = L.epoch, back = cp || L.cp || LIST[0];
    L.log.push('fail:' + reason);
    setTimeout(() => {
      if (!L.active) return;
      el.mf.style.opacity = '0'; failing = false; failReason = null; W.failK = 0; L.failing = false;
      if (L.epoch === ep) L.restartFrom(back); else L.restartFrom(L.cp || back);
    }, 3200);
  }
  L.failMission = failMission;

  // ---------------------------------------------------------------- 念力（左键：锁定 → 按住蓄力 → 推 / 持续 → 松手；撑太久透支）
  //   任何 NPC 都能锁定（包括剧情关键人物）：被举起来的人离地，松手后摔坐在地上；对关键人物 / 在实验室的人面前用 → 任务失败回检查点
  const TK = { allowed: false, holding: false, target: null, cand: null, charge: 0, strain: 0, fatigue: 0 };
  L.TK = TK;
  const tkObjs = [];         // { id, label, pos(out), on(), cone, range, onLock, onHold(dt, c), onRelease(c, forced) }
  const PEOPLE_FAIL = {
    '麦克': '你对麦克用了念力——他是站在你这边的人。',
    '巡逻员': '你在实验室的人面前用了能力——暴露了。',
    '推床的人': '你在实验室的人面前用了能力——暴露了。',
    '看守': '你在看守面前用了能力——实验室知道你回来了。',
  };
  const lifted = new Map();
  function personTargets() {
    const out = [];
    for (const a of L.cast) {
      if (a === L.player || !a.ok || !a.vis) continue;
      out.push({ id: 'person:' + a.name, label: a.name, person: a, range: 16, cone: 0.16,
        pos: o => a.head(o).add(V(0, -0.45, 0)), on: () => true });
    }
    return out;
  }
  function tkPick() {
    const cam = api.camera.position, fwd = api.camera.getWorldDirection(_v1).clone();
    let best = null, bs = 1e9;
    for (const t of tkObjs.concat(personTargets())) {
      if (t.on && !t.on()) continue;
      const p = t.pos(V()), d = p.distanceTo(cam); if (d > (t.range || 6) || d < 0.2) continue;
      const ang = Math.acos(clamp(p.clone().sub(cam).normalize().dot(fwd), -1, 1));
      if (ang > (t.cone || 0.14)) continue;
      const sc = ang + d * 0.003 + (t.person ? 0.02 : 0);
      if (sc < bs) { bs = sc; best = t; }
    }
    return best;
  }
  function tkPress() {
    if (!TK.allowed || failing || L.inCine) return;
    if (TK.fatigue > 0) { L.hintFlash('还在缓——等一下再用力', 1.6); return; }
    if (TK.holding) return;
    const t = tkPick();
    if (!t) { L.hintFlash('前方没有能推的东西——把准星对准它', 1.8); return; }
    TK.target = t; TK.holding = true; TK.charge = 0;
    au().ev.lockClick();
    if (eleven.motion) eleven.motion.setOverlay('tk_hold');
    if (t.person) liftPerson(t.person);
    if (t.onLock) t.onLock();
  }
  function tkRelease(forced, silent) {
    if (!TK.holding) return;
    const t = TK.target, c = TK.charge;
    TK.holding = false; TK.target = null; TK.charge = 0;
    if (eleven.motion) eleven.motion.setOverlay(null);
    if (forced && !silent) { au().ev.slip(); TK.fatigue = 2.2; L.hintFlash('撑不住了——松手缓一缓再试', 2.6); }
    if (t && t.person) dropPerson(t.person);
    if (t && t.onRelease) t.onRelease(c, !!forced);
    if (!forced && c > 0.2) { au().ev.push(0.5 + c * 0.5); W.tkFlash = 0.4; }
  }
  function liftPerson(a) {
    a.want = null; a.release();
    lifted.set(a, { y0: a.pos.y, t: 0, yaw: a.root.rotation.y, failT: PEOPLE_FAIL[a.name] ? 0.9 : 1e9 });
    au().ev.scrape && au().ev.scrape(0.6);
  }
  function dropPerson(a) {
    const s = lifted.get(a); if (!s) return;
    lifted.delete(a); s.drop = true;
    a.root.rotation.x = 0; a.root.rotation.z = 0;
    a.hold('slump', { instant: false });
    au().ev.thud && au().ev.thud();
    const ep = L.epoch; setTimeout(() => { if (L.epoch === ep && L.active && !lifted.has(a)) a.release(); }, 2600);
  }
  function updateLifted(dt) {
    for (const [a, s] of lifted) {
      s.t += dt; a.want = null; a.speed = 0;
      const gy = S.groundY(a.pos.x, a.pos.z);
      const ty = gy + 0.25 + TK.charge * 0.75 + Math.sin(s.t * 2.2) * 0.04;
      a.pos.y += (ty - a.pos.y) * Math.min(1, dt * 5);
      a.root.rotation.z = Math.sin(s.t * 1.7) * 0.06 * (0.3 + TK.charge);
      a.root.rotation.x = Math.sin(s.t * 1.3) * 0.05;
      s.failT -= dt;
      if (s.failT <= 0 && !failing) { s.failT = 1e9; failMission(PEOPLE_FAIL[a.name], L.cp); }
    }
  }
  function updateTK(dt) {
    TK.fatigue = Math.max(0, TK.fatigue - dt);
    if (TK.holding) {
      if (!TK.allowed || L.inCine) { tkRelease(true, true); }
      else {
        TK.charge = Math.min(1, TK.charge + dt / 1.05);
        if (TK.charge >= 1) TK.strain = Math.min(1, TK.strain + dt / 2.3);
        if (TK.target && TK.target.onHold) TK.target.onHold(dt, TK.charge);
        if (TK.strain >= 1) tkRelease(true);
      }
    } else TK.strain = Math.max(0, TK.strain - dt * 0.55);
    post.uniforms.uStrain.value = Math.pow(TK.strain, 1.1) * 0.9;
    W.tkFlash = Math.max(0, (W.tkFlash || 0) - dt);
    const on = !L.inCine && (TK.holding || W.tkFlash > 0) ? 1 : 0;
    post.uniforms.uTK.value += (on - post.uniforms.uTK.value) * Math.min(1, dt * (on ? 7 : 3));
    post.uniforms.uFail.value += ((W.failK || 0) - post.uniforms.uFail.value) * Math.min(1, dt * 3);
    // 准星
    TK.cand = TK.allowed && !TK.holding && !L.inCine ? tkPick() : TK.target;
    const show = TK.allowed && !L.inCine && !failing;
    el.rd.style.opacity = show ? '0.8' : '0';
    el.rt.style.opacity = show && (TK.holding || TK.cand) ? '1' : '0';
    el.rt.style.setProperty('--p', TK.holding ? TK.charge.toFixed(3) : '0');
    el.rt.style.setProperty('--c', TK.strain > 0.4 ? '#ff7a5a' : TK.fatigue > 0 ? '#777' : '#c8fff0');
    el.rl.style.opacity = show && TK.cand ? '1' : '0'; el.rl.textContent = TK.cand ? (TK.holding ? '' : '左键 · ' + TK.cand.label) : '';
    // 念力时手抖（透支越多抖得越厉害）
    if (TK.holding && eleven.ok) for (const b of [ER.lo, EL.lo]) if (b) { const k = 0.01 + TK.strain * 0.06; b.rotateX((Math.random() - 0.5) * k); b.rotateZ((Math.random() - 0.5) * k); }
  }
  // 声音：levelkit 每帧把念力的蓄力 / 透支当 0 传进去；这里给这一关自己的音频对象套一层，把真实数值带进去
  { const A0 = au(); if (A0 && A0.update && !A0._m11tk) { const u0 = A0.update; A0.update = (dt, s) => u0(dt, Object.assign({}, s, { charge: TK.holding ? TK.charge : 0, strain: TK.strain, tk: TK.holding })); A0._m11tk = true; } }

  // ---------------------------------------------------------------- 镜头 / 观察工具
  function looking(p, deg) {
    const cam = api.camera.position, dir = _v1.copy(p).sub(cam).normalize();
    return Math.acos(clamp(dir.dot(api.camera.getWorldDirection(_v2)), -1, 1)) < deg * Math.PI / 180;
  }
  // 准星停在同一个目标上满 need 秒才算看清（按游戏时间算，帧率高低都一样）
  function aimer(need = 0.7) { let cur = null, t0 = 0; return pick => { const t = pick(); if (t && t === cur) { if (L.t - t0 >= need) { cur = null; return t; } } else { cur = t; t0 = L.t; } return null; }; }
  // 蹲着 / 趴着观察：镜头在头后侧，鼠标看，FOV 可以拉近
  function obsCam(a, o = {}) {
    return (dt, camera, pp) => {
      state.pitch = clamp(state.pitch, o.pmin ?? -0.55, o.pmax ?? 0.5);
      const h = a.head(V()), fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw), rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
      const back = o.back ?? 0.42, side = o.side ?? 0.22, up = o.up ?? 0.06;
      camera.position.set(h.x - fx * back + rx * side, h.y + up, h.z - fz * back + rz * side);
      if (o.low != null) camera.position.y = S.groundY(camera.position.x, camera.position.z) + o.low;
      camera.up.set(0, 1, 0); camera.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
      const f = o.fov ? o.fov() : 30; camera.fov += (f - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
      pp.uniforms.uFocus.value = o.focus || 25; pp.uniforms.uAperture.value = o.ap || 0;
      a.yawT = null; a.root.rotation.y += angWrap(state.yaw + Math.PI - a.root.rotation.y) * Math.min(1, dt * 5);
    };
  }
  const overShoulder = (fg, bg, back, side, up) => { let sg = 0; return () => {
    const a = fg.head(V()), b = bg.head(V()), d = a.clone().sub(b).setY(0).normalize(), s = V(-d.z, 0, d.x);
    if (!sg) { const ok = k => { const p = a.clone().addScaledVector(d, back).addScaledVector(s, side * k); return !S.solids.some(q => p.x > q[0] - 0.1 && p.x < q[2] + 0.1 && p.z > q[1] - 0.1 && p.z < q[3] + 0.1); }; sg = ok(1) ? 1 : (ok(-1) ? -1 : 1); }
    return a.addScaledVector(d, back).addScaledVector(s, side * sg).add(V(0, up, 0)); }; };
  const goto = (a, x, z, speed = 1.0) => { a.want = { x, z, speed, res: () => {}, rej: () => {}, ep: L.epoch }; };
  const walkTo = (a, x, z, sp = 1.2, t = 6) => Promise.race([a.walkTo(x, z, sp), L.wait(t)]);
  const setYawPitch = (y, p) => { state.yaw = y; state.pitch = p; };
  const control = (on = true) => { L.canMove = on; L.camMode = 'tp'; L.ply.camCur = null; };
  async function openFade(ms = 900) { L.fade(true, 0); await L.lmReady; await L.wait(0.25); L.fade(false, ms); }
  function checkpoint(cp) { L.cp = cp; L.toast('▸ 检查点'); if (api.onMission) { /* 关卡内检查点，不提交任务 */ } }

  // ---------------------------------------------------------------- 跟随（走玩家走过的脚印，不穿墙）
  function updateFollow(npc, lead, dt, o = {}) {
    if (lifted.has(npc)) return;
    const mp = lead.pos, ep = npc.pos;
    const T = W.trail || (W.trail = [[ep.x, ep.z]]);
    const last = T[T.length - 1];
    if (Math.hypot(mp.x - last[0], mp.z - last[1]) > 0.35) T.push([mp.x, mp.z]);
    if (o.hold && o.hold()) { npc.want = null; npc.face(mp.x, mp.z); return; }
    let rest = Math.hypot(mp.x - T[T.length - 1][0], mp.z - T[T.length - 1][1]);
    for (let i = T.length - 1; i > 0; i--) rest += Math.hypot(T[i][0] - T[i - 1][0], T[i][1] - T[i - 1][1]);
    rest += Math.hypot(ep.x - T[0][0], ep.z - T[0][1]);
    while (T.length > 1 && Math.hypot(ep.x - T[0][0], ep.z - T[0][1]) < 0.3) T.shift();
    if (o.blocked && o.blocked(T[0][0], T[0][1])) { npc.want = null; npc.face(mp.x, mp.z); return; }
    const gap = o.gap ?? 1.4;
    if (rest > gap + 0.1) goto(npc, T[0][0], T[0][1], rest > 4 ? 2.8 : (lead.speed > 2.5 ? 3.2 : 1.5));
    else { npc.want = null; npc.face(mp.x, mp.z); }
  }
  const resetTrail = () => { W.trail = null; };

  // ---------------------------------------------------------------- 十一的手（裹外套 / 各种 IK）
  const HANDS = { clutch: 0 };
  function elevenHands(dt) {
    if (!eleven.ok || !worn) return;
    const wantClutch = !TK.holding && !W.eArm && !W.sitE && !lifted.has(eleven) ? 1 : 0;
    HANDS.clutch += (wantClutch - HANDS.clutch) * Math.min(1, dt * 3);
    eleven.root.updateMatrixWorld(true);
    const yaw = eleven.root.rotation.y, fw = V(Math.sin(yaw), 0, Math.cos(yaw)), rt = V(-Math.cos(yaw), 0, Math.sin(yaw));
    const c = eSpine ? eSpine.getWorldPosition(V()) : eleven.head(V()).add(V(0, -0.3, 0));
    if (HANDS.clutch > 0.01) {
      const C = CLUTCH, k = HANDS.clutch;
      const sleeve = W.sleeve || 0;   // 把手缩进袖子：两只手再往胸口里收一点、往上一点
      armIK(EL, c.clone().addScaledVector(fw, C.lf - 0.04 * sleeve).addScaledVector(rt, C.lr).add(V(0, C.ly + 0.05 * sleeve, 0)), c.clone().addScaledVector(rt, -C.pr).addScaledVector(fw, C.pf).add(V(0, C.py, 0)), k);
      armIK(ER, c.clone().addScaledVector(fw, C.rf - 0.04 * sleeve).addScaledVector(rt, C.rr).add(V(0, C.ry + 0.05 * sleeve, 0)), c.clone().addScaledVector(rt, C.pr).addScaledVector(fw, C.pf).add(V(0, C.py, 0)), k);
    }
    if (W.eArm) W.eArm(fw, rt, c);
  }
  function mikeArms() { if (W.mArm) { mike.root.updateMatrixWorld(true); const yaw = mike.root.rotation.y; W.mArm(V(Math.sin(yaw), 0, Math.cos(yaw)), V(-Math.cos(yaw), 0, Math.sin(yaw))); } }

  // ---------------------------------------------------------------- 键盘（选择题 1/2/3）
  function onKey(e) {
    if (failing) return true;
    if (W.quiz && /^(Digit|Numpad)[1-3]$/.test(e.code)) { W.quiz(+e.code.slice(-1) - 1); return true; }
    return false;
  }

  // =====================================================================
  //  检查点：摆人、摆道具、世界状态
  // =====================================================================
  function setup(cp) {
    const i = Math.max(0, LIST.indexOf(cp || LIST[0]));
    L.cp = LIST[i];
    tearGown(); wearCoat();
    TK.allowed = false; TK.holding = false; TK.target = null; TK.charge = 0; TK.strain = 0; TK.fatigue = 0;
    for (const [a] of lifted) { a.root.rotation.x = 0; a.root.rotation.z = 0; } lifted.clear();
    W.eArm = null; W.mArm = null; W.sitE = false; W.sleeve = 0; W.e = 'idle'; W.trail = null; W.quiz = null; W.observe = null; W.found = {}; W.failK = 0;
    el.qz.style.display = 'none'; el.meter.style.opacity = '0';
    for (const a of L.cast) { a.release(); a.show(true); a.root.rotation.x = 0; a.root.rotation.z = 0; a.want = null; a.yOff = 0; a.lookAt && a.lookAt(null); }
    if (eleven.motion) eleven.motion.setOverlay(null);
    L.torchAllowed = false; L.torchOn = false;
    L.dynSolids = () => [];
    L.customCam = null;
    if (MID === 'm11') setupM11(i);
    if (MID === 'm12') setupM12(i);
    if (MID === 'm13') setupM13(i);
    if (MID === 'm14') setupM14(i);
  }

  // =====================================================================
  //  m11 · 后门留着（麦克）
  // =====================================================================
  const P = WH;
  function doorSolid() { return (S.basementDoor && S.basementDoor.rotation.y < 0.35) ? [[3.95, -0.25, 4.25, 0.9]] : [[4.1, -0.3, 5.15, -0.1]]; }
  function setLatch(s) { const Lt = S.latch; if (!Lt) return; W.barS = s; Lt.bar.position.z = lerp(Lt.z0, Lt.z1, clamp(s, 0, 1)); Lt.bar.position.y = s >= 1 ? 0.03 : 0; Lt.rod.rotation.x = s >= 1 ? 0.0 : 0.09; Lt.rod.position.z = s >= 1 ? 0.9 : 0.97; }
  function itemsHome() {
    const I = S.items;
    I.towel.position.set(P.towel.x, P.towel.y, P.towel.z); I.towel.rotation.set(0, 0.3, 0); I.towel.visible = true;
    I.cookieBox.position.set(P.cookies.x, P.cookies.y, P.cookies.z); I.cookieBox.rotation.set(0, 0.2, 0); I.cookieBox.visible = true;
    I.water.position.set(P.water.x, P.water.y, P.water.z); I.water.rotation.set(0, 0, 0); I.water.visible = true;
    I.cup.rotation.set(0, 0.0, 0);
    for (const c of I.cookies) { if (c.parent !== I.cookieBox) I.cookieBox.add(c); }
    I.cookies.forEach((c, k) => { c.position.set(-0.04 + k * 0.04, 0.066, 0); c.rotation.set(0, 0, 0); });
  }
  function itemsOnTable() {
    const I = S.items, T = P.lowTable;
    I.towel.position.set(T.x - 0.27, T.y + 0.035, T.z + 0.02); I.towel.rotation.set(0, 0.1, 0); I.towel.visible = true;
    I.cookieBox.position.set(T.x + 0.02, T.y, T.z + 0.1); I.cookieBox.rotation.set(0, -0.2, 0); I.cookieBox.visible = true;
    I.water.position.set(T.x + 0.3, T.y, T.z - 0.05); I.water.rotation.set(0, 0, 0); I.water.visible = true;
  }
  function lampOn(on) { const C = S.clothLamp; C.fix.I = on ? 2.2 : 0; C.shadeM.emissiveIntensity = on ? 0.9 : 0; C.clothM.emissiveIntensity = on ? 0.42 : 0; W.lamp = on; }
  function chairsAt(end) { const a = end ? P.xChair2 : P.xChair; S.xChair.position.set(a.x, 0, a.z); S.xChair.rotation.y = a.r; S.eChair.position.set(P.eChair.x, 0, P.eChair.z); S.eChair.rotation.y = P.eChair.r; }
  function sitOn(a, chair, k = 0.06) { const r = chair.rotation.y; a.place(chair.position.x - Math.sin(r) * k, chair.position.z - Math.cos(r) * k, r); a.hold('sit', { instant: true }); }
  function setupM11(i) {
    S.basementDoor.rotation.y = 0; setLatch(1); S.latch.haspArm.rotation.x = 0;
    W.light = 0; W.lightT = i === 0 ? 5.5 : 0; W.windT = 13; W.eHold = false; W.eBack = false; W.carry = []; W.placed = {}; W.inside = i >= 1;
    lampOn(i >= 2); chairsAt(false);
    if (i >= 2) { itemsOnTable(); W.placed = { towel: 1, cookies: 1, water: 1 }; } else itemsHome();
    S.junkBox.position.set(P.box.x, 0, P.box.z);
    S.townMap.position.y = -10;
    L.dynSolids = () => doorSolid().concat([[P.box.x - 0.3, P.box.z - 0.23, P.box.x + 0.3, P.box.z + 0.23]]);
    if (i === 0) { mike.place(5.4, -13.6, 0); eleven.place(5.3, -14.8, 0); setYawPitch(Math.PI, -0.1); }
    if (i === 1) { mike.place(3.2, 0.55, -Math.PI / 2); eleven.place(3.15, -0.05, -Math.PI / 2); setYawPitch(Math.PI / 2, -0.12); }
    if (i === 2) { mike.place(2.4, -0.12, 0); sitOn(eleven, S.eChair); W.sitE = true; setYawPitch(-Math.PI / 2 + 0.6, -0.1); }
    if (i === 3) { mike.place(2.6, 0.2, Math.PI); sitOn(eleven, S.eChair); W.sitE = true; S.basementDoor.rotation.y = 0.12; }
  }
  // 车道感应灯：亮 6 秒；麦克走进车道上的感应区会重新触发；风吹动树枝偶尔也会触发
  function updateSensor(dt) {
    if (!S.sensor) return;
    const Z = P.trip, mp = mike.pos;
    const inTrip = mp.x > Z.x0 && mp.x < Z.x1 && mp.z > Z.z0 && mp.z < Z.z1;
    if (W.sensorOn) {
      if (inTrip) W.lightT = 6;
      W.windT -= dt; if (W.windT <= 0) { W.windT = 14 + Math.random() * 6; W.lightT = Math.max(W.lightT, 5); W.gust = 1.4; }
    }
    W.gust = Math.max(0, (W.gust || 0) - dt);
    if (S.branch) { S.branch.rotation.z = Math.sin(L.t * 3) * 0.25 * W.gust; S.branch.rotation.x = Math.sin(L.t * 2.3) * 0.15 * W.gust; }
    const was = W.lightT > 0;
    W.lightT = Math.max(0, W.lightT - dt);
    const on = W.lightT > 0 ? 1 : 0;
    if (on && !was) au().ev.lockClick();
    W.light += (on - W.light) * Math.min(1, dt * (on ? 12 : 3));
    S.sensor.fix.I = W.light * 26; S.sensor.bulbM.emissiveIntensity = W.light * 9; S.sensor.eyeM.emissiveIntensity = 0.4 + on * 1.6;
  }
  const inLit = p => { const Z = P.litZone; return p.x > Z.x0 && p.x < Z.x1 && p.z > Z.z0 && p.z < Z.z1; };
  async function m11Yard() {
    L.phase = 'm11-1';
    au().fade('wind', 0.1, 2); au().fade('crickets', 0.12, 2);
    await openFade(1600);
    W.sensorOn = true;
    await L.cine(async () => {
      L.card('第三幕 · 十一', '后门留着', '惠勒家后院 · 1983 年 11 月 7 日 21:15');
      mike.walkTo(5.7, -9.8, 1.1); setTimeout(() => eleven.walkTo(5.6, -11.0, 1.05), 500);
      // 低机位沿着滴水的树篱横移
      await L.shot({ pos: V(6.55, 0.45, -13.8), pos2: V(6.5, 0.55, -10.6), look: V(5.4, 0.9, -9.5), look2: () => mike.head(V()).add(V(-0.3, -0.5, 1.5)), mm: 28, mm2: 32, dur: 4.6, ap: 0.12 });
      L.cardOff();
    });
    control();
    W.e = 'follow'; resetTrail();
    L.objective('带十一沿树篱绕到地下室外门<br><span style="font-size:12px;color:#9fb0aa">车道感应灯亮着的时候别过去 · 别去前院</span>');
    L.hint('W/A/S/D 走 · Shift 跑 · 鼠标看'); setTimeout(() => L.hint(''), 5000);
    await L.until(() => {
      const mp = mike.pos;
      if (mp.z > P.front && !failing) { failMission('走到了前院——门廊灯和前厅的窗都亮着。十一说过：别开前面的灯。', 'yard'); return false; }
      const atMat = Math.hypot(mp.x - P.mat.x, mp.z - P.mat.z) < 0.75;
      if (atMat && W.light > 0.5 && !W.said.matLit) { W.said.matLit = true; L.hintFlash('灯还亮着——等它灭了再带她过来', 2.6); }
      if (atMat && eleven.pos.distanceTo(mp) > 2.4 && W.light < 0.5 && !W.eHold && !W.said.matWait) { W.said.matWait = true; L.hintFlash('十一还在后面——等她跟上来', 2.4); }
      return atMat && W.light < 0.5 && eleven.pos.distanceTo(mp) < 2.4 && !failing;
    });
    L.canMove = false; L.objective('');
    W.e = 'idle'; eleven.want = null;
    await L.cine(async () => {
      mike.want = null;
      await Promise.all([walkTo(mike, P.mat.x + 0.1, P.mat.z + 0.18, 0.8, 2), walkTo(eleven, P.mat.x + 0.5, P.mat.z - 0.55, 0.8, 3)]);
      mike.face(3.5, P.mat.z + 0.18); eleven.face(3.5, P.mat.z - 0.55);
      // 蹭鞋：麦克在垫子上蹭两下，十一照做
      await L.shot({ pos: V(5.85, 0.32, 1.25), look: V(P.mat.x + 0.2, 0.12, P.mat.z - 0.1), mm: 40, dur: 0.1, ap: 0.4, focus: 1.5 });
      W.scuffM = 1.4; au().ev.gravel(0.25); await L.wait(0.7); au().ev.gravel(0.25); await L.wait(0.9);
      W.scuffE = 1.4; au().ev.gravel(0.18); await L.wait(0.7); au().ev.gravel(0.18); await L.wait(0.8);
      // 楼上传来关柜门声：她立刻把手缩进大衣袖子
      au().ev.doorShut();
      await L.shot({ pos: () => eleven.head(V()).add(V(0.85, -0.25, 0.55)), look: () => eleven.head(V()).add(V(0, -0.38, 0)), mm: 45, dur: 0.1, ap: 0.5 });
      W.sleeve = 1; await L.wait(1.1);
      await L.shot({ pos: overShoulder(eleven, mike, 0.5, 0.3, 0.06), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '厨房就在上面。沿着墙走，别碰最上面那块踏板。它会响。');
      // 开门进屋
      au().ev.doorOpen(); await L.tween(1.0, k => { S.basementDoor.rotation.y = 1.2 * k; });
      await L.shot({ pos: V(2.6, 1.5, 1.6), look: V(4.4, 1.0, 0.3), mm: 28, dur: 0.1, ap: 0.1 });
      await walkTo(mike, 3.2, 0.55, 1.0, 3); eleven.walkTo(3.15, -0.05, 0.9);
      await L.wait(1.2);
      await L.tween(0.8, k => { S.basementDoor.rotation.y = 1.2 * (1 - k); }); au().ev.doorShut();
    });
    W.sensorOn = false; W.inside = true; W.sleeve = 0.5;
    checkpoint('room');
  }
  async function m11Room() {
    L.phase = 'm11-2';
    W.inside = true;
    control();
    W.e = 'idle'; eleven.want = null;
    const need = () => {
      const t = (ok, s) => `<div style="opacity:${ok ? 0.45 : 1}">${ok ? '✓' : '·'} ${s}</div>`;
      return t(W.lamp, '打开罩着布的台灯') + t(W.placed.towel, '毛巾放到矮桌') + t(W.placed.cookies, '饼干放到矮桌') + t(W.placed.water, '水放到矮桌') + t(false, '坐到离楼梯最近的那一阶');
    };
    const refresh = () => L.objective('让屋里有点人气' + '<div style="font-size:12px;color:#c8d0ca;margin-top:4px">' + need() + '</div>');
    refresh();
    L.hintFlash('E 互动', 3);
    const take = (id, obj, label) => L.addInteract({ pos: obj.getWorldPosition(V()), r: 1.5, cone: 1.1, label, on: () => !W.placed[id] && !W.carry.includes(id), use: () => {
      W.carry.push(id); obj.visible = false; mike.play('pickup'); au().ev.papers(); L.toast('拿着：' + W.carry.map(k => ({ towel: '毛巾', cookies: '饼干', water: '水' }[k])).join('、')); } });
    L.addInteract({ pos: V(P.lamp.x, 0.8, P.lamp.z), r: 1.6, cone: 1.1, label: '拉亮罩着布的台灯', on: () => !W.lamp, use: () => { lampOn(true); au().ev.lockClick(); refresh(); } });
    take('towel', S.items.towel, '拿毛巾');
    take('cookies', S.items.cookieBox, '拿饼干');
    take('water', S.items.water, '拿水壶和杯子');
    L.addInteract({ pos: V(P.lowTable.x, 0.4, P.lowTable.z), r: 1.6, cone: 1.2, label: () => '放到矮桌上（' + W.carry.length + ' 样）', on: () => W.carry.length > 0, use: () => {
      for (const id of W.carry) W.placed[id] = 1; W.carry = [];
      const I = S.items, T = P.lowTable;
      if (W.placed.towel) { I.towel.position.set(T.x - 0.27, T.y + 0.035, T.z + 0.02); I.towel.rotation.set(0, 0.1, 0); I.towel.visible = true; }
      if (W.placed.cookies) { I.cookieBox.position.set(T.x + 0.02, T.y, T.z + 0.1); I.cookieBox.rotation.set(0, -0.2, 0); I.cookieBox.visible = true; }
      if (W.placed.water) { I.water.position.set(T.x + 0.3, T.y, T.z - 0.05); I.water.visible = true; }
      mike.play('pickup'); au().ev.tap && au().ev.tap(0.6); refresh(); } });
    L.addInteract({ pos: V(P.stair.x, 0.3, P.stair.z + 0.3), r: 1.4, cone: 1.3, label: '坐到离楼梯最近的那一阶', on: () => W.lamp && W.placed.towel && W.placed.cookies && W.placed.water, use: () => { W.seated = true; } });
    // 没做完就去坐：提示还差什么（不会卡住）
    L.addInteract({ pos: V(P.stair.x, 0.3, P.stair.z + 0.3), r: 1.4, cone: 1.3, label: '坐到楼梯上', on: () => !(W.lamp && W.placed.towel && W.placed.cookies && W.placed.water), use: () => { L.hintFlash('先把台灯打开，毛巾、饼干和水都放到矮桌上', 2.6); } });
    W.seated = false;
    // 十一靠在门边的墙上等（不挡路）
    eleven.place(3.15, -0.05, -Math.PI / 2 - 0.6);
    await L.until(() => W.seated);
    L.clearInteract(); L.canMove = false; L.objective('');
    await L.cine(async () => {
      mike.place(P.stair.x, P.stair.z + 0.06, 0); mike.hold('sit', { instant: false });
      // 十一沿着两条走道中的一条走过来，坐到矮桌另一边
      W.sleeve = 0.3;
      eleven.walkPath([[2.2, 0.2], [0.9, -0.55], [-0.05, -1.2], [0.0, -2.25], [P.eChair.x, P.eChair.z - 0.06]], 0.9).catch(() => {});
      await L.shot({ pos: V(-1.6, 1.55, 0.6), look: V(1.0, 0.8, -1.4), mm: 26, dur: 5.5, ap: 0.08 });
      await L.until(() => eleven.pos.distanceTo(V(P.eChair.x, eleven.pos.y, P.eChair.z - 0.06)) < 0.12 || L.skipping);
      sitOn(eleven, S.eChair); W.sitE = true;
      await L.wait(0.8);
      // 她没碰饼干，先把水杯转到缺口朝自己的一侧
      const cupW = () => S.items.cup.getWorldPosition(V());
      W.eArm = (fw, rt) => { const k = W.reachK || 0; if (k > 0.01) armIK(ER, cupW().add(V(0, 0.03, 0)), eleven.pos.clone().add(V(0, 0.6, 0)).addScaledVector(rt, 0.5), k); };
      await L.shot({ pos: V(P.lowTable.x + 0.9, 0.95, P.lowTable.z - 0.25), look: () => cupW(), mm: 50, dur: 0.1, ap: 0.6, focus: 1.0 });
      await L.tween(0.6, k => { W.reachK = k; });
      const y0 = S.items.cup.rotation.y; au().ev.scrape && au().ev.scrape(0.2);
      await L.tween(1.1, k => { S.items.cup.rotation.y = y0 + k * (Math.PI * 0.5 + 0.4); });
      await L.tween(0.5, k => { W.reachK = 1 - k; }); W.eArm = null;
      await L.shot({ pos: overShoulder(mike, eleven, 0.55, 0.28, 0.0), look: () => eleven.head(V()).add(V(0, -0.02, 0)), mm: 55, dur: 0.1, ap: 0.6 });
      await L.say('十一', '坏人会来。');
      await L.shot({ pos: overShoulder(eleven, mike, 0.55, 0.28, 0.02), look: head(mike), mm: 55, dur: 0.1, ap: 0.6 });
      await L.say('麦克', '白车里的人？');
      await L.shot({ pos: overShoulder(mike, eleven, 0.55, 0.28, 0.0), look: () => eleven.head(V()), mm: 60, dur: 0.1, ap: 0.7 });
      await L.say('十一', '实验室。车底下有水管一样的声音。我听过。');
      await L.wait(0.5);
    });
    checkpoint('outdoor');
  }
  async function m11Door() {
    L.phase = 'm11-3';
    // 麦克以手势请十一走到外门（指向门）
    await L.cine(async () => {
      mike.release(); mike.place(2.4, -0.12, Math.PI / 2);
      W.mArm = (fw, rt) => { const k = W.pointK || 0; if (k > 0.01) { const s = MR.up.getWorldPosition(V()), d = V(4, 1.2, 0.35).sub(s).normalize(); armIK(MR, s.clone().addScaledVector(d, 0.5), s.clone().add(V(0, -0.6, 0)), k); } };
      await L.shot({ pos: V(0.2, 1.4, 0.9), look: V(2.6, 1.0, -0.8), mm: 32, dur: 0.1, ap: 0.2 });
      await L.tween(0.5, k => { W.pointK = k; }); await L.wait(0.9); await L.tween(0.4, k => { W.pointK = 1 - k; }); W.mArm = null;
      eleven.release(); W.sitE = false; eleven.place(P.eChair.x, P.eChair.z + 0.3, 0);
      await Promise.all([walkTo(mike, 3.4, 0.95, 1.0, 3.5), (async () => { await L.wait(0.4); await eleven.walkPath([[0.2, -1.2], [1.2, -0.25], [3.35, 0.05]], 0.95).catch(() => {}); })()]);
      mike.face(4, 0.6); eleven.face(4, 0.2);
      // 两人中近景：麦克当着她的面抬起旧搭闩
      const haspW = () => S.latch.hasp.getWorldPosition(V());
      W.mArm = (fw, rt) => { const k = W.haspK || 0; if (k > 0.01) armIK(MR, haspW().add(V(-0.05, 0, 0)), mike.pos.clone().add(V(0, 0.9, 0)).addScaledVector(rt, 0.4), k); };
      await L.shot({ pos: V(2.75, 1.45, -0.35), look: () => haspW().lerp(mike.head(V()), 0.4), mm: 35, dur: 0.1, ap: 0.3 });
      await L.tween(0.6, k => { W.haspK = k; });
      au().ev.clang && au().ev.clang(0.4);
      await L.tween(0.8, k => { S.latch.haspArm.rotation.x = -1.4 * k; });
      await L.shot({ pos: overShoulder(eleven, mike, 0.5, 0.3, 0.05), look: () => haspW().lerp(mike.head(V()), 0.6), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '上面那扇我替你看着。你要出去，就走这儿。');
      await L.tween(0.5, k => { W.haspK = 1 - k; }); W.mArm = null;
    });
    // 手离开闩时交还操作：玩家退开一步，由她自己拉一条门缝
    control();
    L.objective('退开一步，让她自己开门');
    L.hintFlash('往后退（S）', 2.4);
    const t0 = L.t;
    await L.until(() => {
      const d = Math.hypot(mike.pos.x - 4, mike.pos.z - 0.35);
      if (L.t - t0 > 12 && !W.said.backoff) { W.said.backoff = true; L.hintFlash('她在等你让开——离门远一点', 2.6); }
      return d > 1.45;
    });
    L.canMove = false; L.objective('');
    await L.cine(async () => {
      mike.want = null; mike.face(eleven.pos.x, eleven.pos.z);
      const hW = () => S.latch.handle.getWorldPosition(V());
      W.eArm = (fw, rt) => { const k = W.reachK || 0; if (k > 0.01) armIK(ER, hW(), eleven.pos.clone().add(V(0, 0.7, 0)).addScaledVector(rt, 0.4), k); };
      await walkTo(eleven, 3.62, 0.62, 0.7, 2); eleven.face(4.3, 0.62);
      await L.shot({ pos: V(3.0, 1.35, 1.45), look: () => hW(), mm: 40, dur: 0.1, ap: 0.3 });
      await L.tween(0.6, k => { W.reachK = k; });
      au().ev.creak && au().ev.creak(1.0);
      await L.tween(1.3, k => { S.basementDoor.rotation.y = 0.3 * k; });
      // 门缝外：树篱和外门之间没有人守着
      await L.shot({ pos: () => eleven.head(V()).add(V(0.1, 0.02, 0.05)), look: V(7.2, 1.0, -4.5), mm: 32, dur: 2.2, ap: 0.05 });
      await L.shot({ pos: overShoulder(mike, eleven, 0.6, 0.3, 0.0), look: head(eleven), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('十一', '你会告诉他们吗？');
      await L.tween(0.4, k => { W.reachK = 1 - k; }); W.eArm = null;
      eleven.face(mike.pos.x, mike.pos.z);
      await L.shot({ pos: overShoulder(eleven, mike, 0.55, 0.28, 0.02), look: head(mike), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '你可以在我打电话的时候坐在旁边听。');
      await L.tween(0.8, k => { S.basementDoor.rotation.y = 0.3 - 0.18 * k; });
    });
    checkpoint('chair');
  }
  async function m11Chair() {
    L.phase = 'm11-4';
    L.canMove = false;
    await L.cine(async () => {
      // 回到矮桌：十一坐回去，麦克站在楼梯边
      if (!W.sitE) { eleven.release(); eleven.place(1.25, -0.6, Math.PI); await eleven.walkPath([[0.15, -1.25], [0.05, -2.2], [P.eChair.x, P.eChair.z - 0.06]], 1.1).catch(() => {}); sitOn(eleven, S.eChair); W.sitE = true; }
      mike.release(); mike.place(2.35, -0.1, Math.PI * 0.85);
      await L.shot({ pos: V(-0.9, 0.95, -1.45), look: V(1.25, 0.75, -1.9), mm: 32, dur: 0.1, ap: 0.25 });
      // 喝一口水
      const cup = S.items.cup, hand = ER.hand;
      const mouth = () => eleven.head(V()).add(V(0, -0.1, 0)).addScaledVector(V(Math.sin(eleven.root.rotation.y), 0, Math.cos(eleven.root.rotation.y)), 0.1);
      W.eArm = (fw, rt) => { const k = W.reachK || 0; if (k > 0.01) { const tgt = W.drink ? mouth() : cup.getWorldPosition(V()).add(V(0, 0.03, 0)); armIK(ER, tgt, eleven.pos.clone().add(V(0, 0.5, 0)).addScaledVector(rt, 0.5), k); }
        if (W.cupInHand && hand) { const p = hand.getWorldPosition(V()); cup.parent.worldToLocal(p); cup.position.copy(p).add(V(0, -0.04, 0)); } };
      await L.tween(0.6, k => { W.reachK = k; });
      W.cupInHand = true; W.drink = true; await L.wait(1.4); W.drink = false; await L.wait(0.6); W.cupInHand = false; S.items.cup.position.set(0.06, 0.045, 0);
      await L.tween(0.4, k => { W.reachK = 1 - k; }); W.eArm = null;
      // 盯着矮桌旁的空椅子，用脚把它推向麦克
      eleven.lookAt(o => S.xChair.getWorldPosition(o).add(V(0, 0.5, 0)), { w: 1 });
      await L.shot({ pos: V(1.0, 0.45, -3.25), look: () => S.xChair.position.clone().add(V(0, 0.35, 0)), mm: 35, dur: 1.2, ap: 0.3 });
      W.kickE = 1; au().ev.drag();
      const a = P.xChair, b = P.xChair2;
      await L.tween(1.0, k => { S.xChair.position.set(lerp(a.x, b.x, k), 0, lerp(a.z, b.z, k)); S.xChair.rotation.y = lerp(a.r, b.r, k); }, x => 1 - Math.pow(1 - x, 3));
      W.kickE = 0; eleven.lookAt(null);
      await L.shot({ pos: V(P.lowTable.x - 0.4, 1.05, P.lowTable.z + 1.35), look: () => eleven.head(V()).add(V(0, -0.05, 0)), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('十一', '先坐这儿。');
      // 麦克坐下；外门在背后被风高低吹合两次，第三次撞进旧搭闩
      await L.shot({ pos: V(-0.4, 1.0, -0.2), look: V(2.3, 0.85, -0.9), mm: 32, dur: 0.1, ap: 0.2 });
      await walkTo(mike, b.x - Math.sin(b.r) * 0.06, b.z - Math.cos(b.r) * 0.06, 0.8, 3);
      sitOn(mike, S.xChair);
      for (const [hi, lo] of [[0.3, 0.05], [0.24, 0.03]]) { au().ev.creak && au().ev.creak(0.6); await L.tween(0.55, k => { S.basementDoor.rotation.y = lerp(0.12, hi, k); }); await L.tween(0.35, k => { S.basementDoor.rotation.y = lerp(hi, lo, k); }); au().ev.tap && au().ev.tap(0.5); await L.wait(0.25); }
      await L.tween(0.4, k => { S.basementDoor.rotation.y = lerp(0.03, 0.26, k); });
      await L.tween(0.18, k => { S.basementDoor.rotation.y = 0.26 * (1 - k); }, x => x * x);
      setLatch(0); au().ev.doorShut(); au().ev.clang && au().ev.clang(0.7); L.shake = 0.05;   // 和序章里外侧锁舌合上的那一声同一个
      // 俯拍桌面：她已经拿起第一块饼干
      const ck = S.items.cookies[0];
      W.eArm = (fw, rt) => { if (ER.hand) { armIK(ER, eleven.head(V()).add(V(0, -0.32, 0)).addScaledVector(fw, 0.28).addScaledVector(rt, 0.05), eleven.pos.clone().add(V(0, 0.4, 0)).addScaledVector(rt, 0.5), 1); const p = ER.hand.getWorldPosition(V()).addScaledVector(fw, 0.05); S.scene.attach(ck); ck.position.copy(p); } };
      await L.shot({ pos: V(P.lowTable.x + 0.05, 2.05, P.lowTable.z + 0.02), look: V(P.lowTable.x, 0.4, P.lowTable.z - 0.08), mm: 30, dur: 2.6, ap: 0.2, roll: 0 });
      L.fade(true, 1200); await L.wait(1.4);
      W.eArm = null;
    });
  }

  // =====================================================================
  //  m12 · 门闩（十一）
  // =====================================================================
  function setupM12(i) {
    S.basementDoor.rotation.y = 0; S.latch.haspArm.rotation.x = -1.4;
    lampOn(true); itemsOnTable(); chairsAt(true);
    S.junkBox.position.set(i >= 1 ? P.box2.x : P.box.x, 0, i >= 1 ? P.box2.z : P.box.z);
    setLatch(i >= 2 ? 1 : 0); W.barSeated = i >= 2; W.barShiver = false; W.barBind = 0;
    W.doorOpen = i >= 3; if (i >= 3) S.basementDoor.rotation.y = 0.08;
    S.doorStop.position.set(i >= 3 ? 4.35 : 2.9, 0, i >= 3 ? 0.72 : 1.1); S.doorStop.rotation.y = i >= 3 ? Math.PI / 2 : 0;
    for (const m of S.mist) m.material.opacity = 0;
    S.townMap.position.y = -10;
    W.insp = {};
    L.dynSolids = () => doorSolid().concat(S.junkBox.position.x > 3 ? [[P.box.x - 0.3, P.box.z - 0.23, P.box.x + 0.3, P.box.z + 0.23]] : [[P.box2.x - 0.3, P.box2.z - 0.23, P.box2.x + 0.3, P.box2.z + 0.23]]);
    if (i === 0) { eleven.place(3.05, 0.3, Math.PI / 2); mike.place(3.55, 0.65, Math.PI / 2); setYawPitch(-Math.PI / 2, 0.05); }
    if (i === 1) { eleven.place(3.2, 1.0, Math.PI / 2 - 0.3); mike.place(2.25, 0.55, Math.PI / 2); setYawPitch(yawOf(0.74, -0.42), 0.42); }
    if (i === 2) { eleven.place(3.2, 0.75, Math.PI / 2); mike.place(2.25, 0.55, Math.PI / 2); setYawPitch(-Math.PI / 2, 0.0); }
    if (i === 3) { eleven.place(2.9, 0.4, Math.PI / 2); mike.place(1.4, -0.75, Math.PI / 2); }
    // 念力目标：门顶的横铁
    tkObjs.length = 0;
    tkObjs.push({ id: 'bar', label: '横铁', range: 4, cone: 0.2, pos: o => S.latch.bar.getWorldPosition(o), on: () => W.barActive && !W.barSeated,
      onLock: () => { W.barHold = 0; au().ev.scrape && au().ev.scrape(0.3); },
      onHold: (dt, c) => barHold(dt, c),
      onRelease: (c, forced) => barRelease(c, forced) });
  }
  // 准星落点相对横铁的高度（门面 x ≈ 3.94 处的视线交点）：略高于横铁 = 沿槽口上沿推（好）；低于横铁 = 别住
  function aimLift() {
    const cam = api.camera.position, d = api.camera.getWorldDirection(_v1);
    const bp = S.latch.bar.getWorldPosition(_v2);
    if (Math.abs(d.x) < 1e-3) return 0;
    const t = (bp.x - cam.x) / d.x; if (t <= 0) return -1;
    return cam.y + d.y * t - bp.y;
  }
  function barHold(dt, c) {
    if (W.barSeated) return;
    W.barHold += dt;
    const lift = aimLift();
    W.aimLift = lift;
    if (!W.barShiver && c > 0.45) { W.barShiver = true; au().ev.clang && au().ev.clang(0.3); L.hintFlash('横铁抖了半格——保持住，沿槽慢慢推', 2.4); }
    if (!W.barShiver) { setLatch(W.barS + Math.sin(L.t * 60) * 0.002); return; }
    const good = lift > 0.015 && lift < 0.16;
    if (!good && c > 0.8) {
      W.barBind += dt;
      if (W.barBind > 0.45) {
        W.barBind = 0; W.barShiver = false;
        au().ev.clang && au().ev.clang(0.8); L.shake = 0.03;
        L.tween(0.25, k => setLatch(W.barS * (1 - k))).catch(() => {});
        tkRelease(false); TK.fatigue = 0.6;
        L.hintFlash(lift <= 0.015 ? '用力太急——横铁被顶回原位了。把施力点沿槽口略抬高一点（准星往上一点），慢慢推' : '准星偏得太高了——对准横铁上沿，慢慢推', 3.4);
        W.binds = (W.binds || 0) + 1;
      }
      return;
    }
    W.barBind = Math.max(0, W.barBind - dt);
    const sp = good ? 0.34 * (0.5 + c * 0.5) : 0.06;
    setLatch(Math.min(1, W.barS + dt * sp) + Math.sin(L.t * 47) * 0.003 * (1 - W.barS));
    if (Math.random() < dt * 6) au().ev.scrape && au().ev.scrape(0.15 + W.barS * 0.2);
    if (W.barS >= 0.995) { setLatch(1); W.barSeated = true; au().ev.strutSeat && au().ev.strutSeat(); L.hintFlash('横铁抵住了槽末端，停稳了——松手', 3); }
  }
  function barRelease(c, forced) {
    if (W.barSeated) { W.barDone = true; return; }
    if (W.barS > 0.01) { const s0 = W.barS; L.tween(0.3, k => setLatch(s0 * (1 - k))).catch(() => {}); au().ev.clang && au().ev.clang(0.5); }
    W.barShiver = false;
    if (!forced) L.hintFlash('提前松手——横铁落回了原位。再锁定一次', 2.6);
    else L.hintFlash('撑不住了，横铁落回原位——松手歇一会儿再试（进度保留在门前）', 3);
  }
  async function m12Door() {
    L.phase = 'm12-1';
    await openFade(1400);
    await L.cine(async () => {
      L.card('第三幕 · 十一', '门闩', '惠勒家地下室 · 1983 年 11 月 7 日 22:00');
      // 门边近景：麦克压下把手，两脚抵住地板发力，门将开未开又磕回原位
      const hW = () => S.latch.handle.getWorldPosition(V());
      W.mArm = (fw, rt) => { const k = W.pushK || 0; if (k > 0.01) armIK(MR, hW(), mike.pos.clone().add(V(0, 0.9, 0)).addScaledVector(rt, 0.4), k); };
      mike.face(4.3, 0.65);
      await L.shot({ pos: V(3.05, 1.2, 1.55), look: () => hW().add(V(0, -0.1, 0)), mm: 35, dur: 0.1, ap: 0.3 });
      await L.tween(0.5, k => { W.pushK = k; });
      await L.wait(0.4); L.cardOff();
      au().ev.creak && au().ev.creak(0.6);
      await L.tween(0.5, k => { S.basementDoor.rotation.y = 0.035 * k; mike.pos.x = 3.55 + 0.05 * k; });
      au().ev.clang && au().ev.clang(0.8); L.shake = 0.03;
      await L.tween(0.2, k => { S.basementDoor.rotation.y = 0.035 * (1 - k); });
      await L.wait(0.3);
      await L.tween(0.5, k => { S.basementDoor.rotation.y = 0.03 * Math.sin(k * Math.PI); });
      au().ev.clang && au().ev.clang(0.5);
      // 十一贴近门侧，视线顺着把手的连杆往上
      await walkTo(eleven, 3.35, 0.15, 0.7, 2); eleven.face(4.2, 0.4);
      await L.shot({ pos: V(3.2, 1.0, 0.0), pos2: V(3.25, 1.25, 0.05), look: () => hW(), look2: () => S.latch.bar.getWorldPosition(V()), mm: 32, dur: 2.2, ap: 0.2 });
    });
    W.mArm = null;
    control();
    L.objective('看看门为什么打不开<br><span style="font-size:12px;color:#9fb0aa">搭闩、落了铁屑的地面、被闩抵住的门缝、门顶</span>');
    L.hintFlash('E 检查', 3);
    const ins = (id, pos, label, text, extra) => L.addInteract({ pos, r: 1.6, cone: 1.2, label, on: () => !W.insp[id], use: async () => { W.insp[id] = 1; L.toast(text); if (extra) await extra(); } });
    ins('hasp', S.latch.hasp.getWorldPosition(V()), '看搭闩', '旧搭闩是抬起来的——不是它卡住的');
    ins('filings', V(3.75, 0.05, 0.72), '看地上的铁屑', '门底下落了一小撮铁屑：上面有铁在铁上刮过');
    ins('gap', V(3.95, 1.0, 0.82), '看门缝', '门缝被什么从上面抵死了，推不动');
    ins('bar', V(3.9, 1.6, 0.6), '往上看：门顶', '连杆滑出了槽——高处的横铁卡在扣座里，露在灯光里，伸手够不到', async () => {
      L.canMove = false;
      await L.cine(async () => { await L.shot({ pos: V(3.35, 1.55, 0.95), look: () => S.latch.bar.getWorldPosition(V()), mm: 45, dur: 2.0, ap: 0.4, focus: 0.8 }); });
      control();
    });
    await L.until(() => W.insp.bar && !L.inCine);
    L.clearInteract(); L.canMove = false; L.objective('');
    await L.cine(async () => {
      mike.face(eleven.pos.x, eleven.pos.z); eleven.face(mike.pos.x, mike.pos.z);
      await L.shot({ pos: overShoulder(eleven, mike, 0.5, 0.3, 0.05), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '它给风拍进去了。出去要先把上头那条横铁抬起来。');
      await L.shot({ pos: overShoulder(mike, eleven, 0.55, 0.28, 0.0), look: head(eleven), mm: 55, dur: 0.1, ap: 0.6 });
      await L.say('十一', '你先松开门。');
    });
    checkpoint('bar');
  }
  async function m12Bar() {
    L.phase = 'm12-2';
    await L.cine(async () => {
      // 麦克拉开门边的杂物箱，给十一腾出站位
      await walkTo(mike, P.box.x - 0.55, P.box.z + 0.25, 1.0, 2.5); mike.face(P.box.x, P.box.z);
      await L.shot({ pos: V(1.9, 1.3, 1.9), look: V(3.1, 0.4, 1.2), mm: 30, dur: 0.1, ap: 0.2 });
      au().ev.drag();
      await L.tween(1.1, k => { S.junkBox.position.set(lerp(P.box.x, P.box2.x, k), 0, lerp(P.box.z, P.box2.z, k)); mike.pos.x = lerp(P.box.x - 0.55, P.box2.x - 0.55, k); mike.pos.z = lerp(P.box.z + 0.25, P.box2.z + 0.25, k); });
      await walkTo(mike, 2.25, 0.55, 1.0, 2); mike.face(eleven.pos.x, eleven.pos.z);
      await walkTo(eleven, 3.2, 1.0, 0.8, 2.5); eleven.faceYaw(Math.PI / 2 - 0.3);
    });
    // 钥孔高度切成越肩：玩家锁定外闩
    control(); setYawPitch(yawOf(0.74, -0.42), 0.42);
    W.barActive = true; TK.allowed = true;
    L.objective('用念力把门顶的横铁推进槽末端的凹槽<br><span style="font-size:12px;color:#9fb0aa">对准横铁 · 按住左键锁定、蓄力 · 横铁抖了半格时保持住<br>准星略抬到槽口上沿，沿槽慢慢推 · 抵住末端停稳再松手</span>');
    L.hint('左键（按住）念力 · 鼠标微调准星高度');
    await L.until(() => W.barDone);
    TK.allowed = false; W.barActive = false; L.hint(''); L.objective('');
    L.canMove = false;
    await L.cine(async () => {
      await L.shot({ pos: () => S.latch.bar.getWorldPosition(V()).add(V(-0.5, -0.12, -0.35)), look: () => S.latch.bar.getWorldPosition(V()).add(V(0, 0, 0.1)), mm: 60, dur: 1.4, ap: 0.6, focus: 0.6 });
      // 麦克下意识看了一眼十一垂在身侧的手
      eleven.face(mike.pos.x, mike.pos.z); mike.face(eleven.pos.x, eleven.pos.z);
      mike.lookAt(o => (ER.hand ? ER.hand.getWorldPosition(o) : eleven.pos.clone().add(V(0, 0.8, 0))), { w: 1 });
      await L.shot({ pos: overShoulder(eleven, mike, 0.6, 0.3, 0.0), look: head(mike), mm: 45, dur: 1.2, ap: 0.4 });
      mike.lookAt(null);
      await L.say('麦克', '你没碰到它。');
      await L.shot({ pos: overShoulder(mike, eleven, 0.55, 0.28, 0.0), look: head(eleven), mm: 55, dur: 0.1, ap: 0.6 });
      await L.say('十一', '现在可以推门了。');
    });
    checkpoint('open');
  }
  async function m12Open() {
    L.phase = 'm12-3';
    control(); setYawPitch(-Math.PI / 2, 0.0);
    L.objective('自己推门');
    L.addInteract({ pos: () => S.latch.handle.getWorldPosition(V()), r: 1.4, cone: 1.2, label: '握住门把，推门', on: () => !W.doorOpen, use: () => { W.doorOpen = true; } });
    await L.until(() => W.doorOpen);
    L.clearInteract(); L.canMove = false; L.objective('');
    await L.cine(async () => {
      const hW = () => S.latch.handle.getWorldPosition(V());
      W.eArm = (fw, rt) => { const k = W.reachK || 0; if (k > 0.01) armIK(ER, hW(), eleven.pos.clone().add(V(0, 0.7, 0)).addScaledVector(rt, 0.4), k); };
      await walkTo(eleven, 3.62, 0.62, 0.7, 2); eleven.face(4.3, 0.62);
      await L.tween(0.4, k => { W.reachK = k; });
      au().ev.doorOpen();
      // 半秒门缝近景：雨后水汽漫进来
      await L.shot({ pos: V(3.78, 1.1, 1.05), look: V(4.05, 1.05, 0.7), mm: 50, dur: 0.1, ap: 0.5, focus: 0.5 });
      W.mistK = 1;
      await L.tween(0.55, k => { S.basementDoor.rotation.y = 0.18 * k; });
      await L.shot({ pos: V(2.4, 1.2, 1.7), look: V(3.9, 0.7, 0.5), mm: 28, dur: 0.1, ap: 0.15 });
      await L.tween(0.9, k => { S.basementDoor.rotation.y = 0.18 + 0.82 * k; });
      await L.tween(0.3, k => { W.reachK = 1 - k; }); W.eArm = null;
      // 麦克用脚把橡胶门挡踢进门底，再退回台灯旁
      await walkTo(mike, 3.95, 1.15, 1.1, 2.5); mike.face(4.4, 0.8);
      W.kickM = 1; au().ev.drag();
      await L.tween(0.6, k => { S.doorStop.position.set(lerp(3.9, 4.35, k), 0, lerp(1.0, 0.72, k)); S.doorStop.rotation.y = Math.PI / 2 * k; });
      W.kickM = 0;
      await L.shot({ pos: overShoulder(eleven, mike, 0.6, 0.3, 0.02), look: head(mike), mm: 45, dur: 0.1, ap: 0.4 });
      mike.face(eleven.pos.x, eleven.pos.z);
      await L.say('麦克', '你自己能开。我们把它修好以后，也给你留着这个门挡。');
      mike.walkPath([[2.7, 0.3], [1.4, -0.75]], 1.0).catch(() => {});
      await L.shot({ pos: () => eleven.head(V()).add(V(-0.9, 0.0, 0.45)), look: head(eleven), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('十一', '那个地方，门会从外面锁。');
    });
    // 玩家可以停在门坎、也可以回室内；需要过场时从室内一侧放下门把
    control();
    L.objective('可以在门坎站一会儿，也可以回屋里<br><span style="font-size:12px;color:#9fb0aa">准备好了，从屋里这一侧放下门把（E）</span>');
    L.addInteract({ pos: () => S.latch.handle.getWorldPosition(V()), r: 1.6, cone: 1.4, label: '放下门把', on: () => eleven.pos.x < 3.98, use: () => { W.handleDown = true; } });
    await L.until(() => W.handleDown);
    L.clearInteract(); L.canMove = false; L.objective('');
    S.basementDoor.rotation.y = Math.min(S.basementDoor.rotation.y, 0.9);
    checkpoint('map');
  }
  async function m12Map() {
    L.phase = 'm12-4';
    L.canMove = false;
    await L.cine(async () => {
      // 中景蹲拍：两人坐在矮桌两侧
      sitOn(eleven, S.eChair); W.sitE = true;
      mike.release(); mike.place(P.xChair2.x + 0.4, P.xChair2.z, -Math.PI / 2);
      sitOn(mike, S.xChair);
      const T = P.lowTable, map = S.townMap;
      // 麦克从包里拿出镇地图，摊到桌上
      map.position.set(T.x + 0.02, T.y + 0.03, T.z - 0.02); map.rotation.set(-Math.PI / 2, 0, 0.12); map.scale.setScalar(0.3);
      await L.shot({ pos: V(T.x - 0.95, 0.75, T.z + 0.95), look: V(T.x, 0.5, T.z), mm: 32, dur: 0.1, ap: 0.25 });
      au().ev.papers();
      await L.tween(0.8, k => { map.scale.setScalar(lerp(0.3, 1, k)); });
      // 各压住一角：麦克的一张手掌、十一的一张手掌
      const corner = (sx, sz) => { map.updateMatrixWorld(true); return map.localToWorld(V(sx * 0.27, sz * 0.19, 0.02)); };
      W.mArm = (fw, rt) => { const k = W.pressK || 0; if (k > 0.01) armIK(ML, corner(1, -1), mike.pos.clone().add(V(0, 0.5, 0)).addScaledVector(rt, -0.5), k); };
      W.eArm = (fw, rt) => { const k = W.pressK || 0; if (k > 0.01) { armIK(ER, corner(-1, 1).add(V(0, 0.01, 0)), eleven.pos.clone().add(V(0, 0.5, 0)).addScaledVector(rt, 0.5), k);
        const tr = W.traceK || 0; if (tr > 0.01) armIK(EL, corner(-0.2, 0.2).lerp(corner(-0.75, -0.55), tr).add(V(0, 0.015, 0)), eleven.pos.clone().add(V(0, 0.5, 0)).addScaledVector(rt, -0.5), Math.min(1, tr * 3)); } };
      await L.tween(0.7, k => { W.pressK = k; });
      await L.shot({ pos: V(T.x + 0.1, 1.25, T.z - 0.15), look: V(T.x, T.y, T.z), mm: 40, dur: 0.1, ap: 0.3 });
      // 她的指尖在大片街道还未描到的边缘停住
      await L.tween(2.2, k => { W.traceK = k; });
      await L.wait(0.5);
      await L.shot({ pos: overShoulder(eleven, mike, 0.55, 0.3, -0.05), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '你带我看到它就好。我们站在外面。');
      await L.shot({ pos: overShoulder(mike, eleven, 0.55, 0.3, -0.05), look: head(eleven), mm: 50, dur: 0.1, ap: 0.6 });
      await L.say('十一', '白天，能看清他们的灯。');
      L.fade(true, 1400); await L.wait(1.6);
      W.mArm = null; W.eArm = null;
    });
  }

  // =====================================================================
  //  m13 · 围栏外（十一）
  // =====================================================================
  const Q = LAB.m13, Z = LAB.m14;
  const gy = (x, z) => S.groundY(x, z);
  const onRoad = p => p.z > 46.9 && p.z < 57.3 && !(Math.abs(p.x - LAB.cul.x) < 1.25 && p.y < -3.0);
  function setupM13(i) {
    W.found = {}; W.obs = i >= 1 ? (W.obs || 0) : 0; W.obsDone = W.obsDone || {}; if (i === 0) W.obsDone = {}; W.ragTaken = i >= 2; W.caught = W.caught || 0; W.crouch = false;
    S.rag.visible = i < 2; S.rag.parent !== S.scene && S.scene.attach(S.rag);
    if (i === 0) { eleven.place(Q.start.x, Q.start.z, 2.6); mike.place(Q.start.x - 0.6, Q.start.z + 1.0, 2.6); setYawPitch(yawOf(0.6, -0.8), -0.05); }
    if (i === 1) { eleven.place(Q.marker.x + 0.6, Q.marker.z + 0.3, 2.2); mike.place(Q.marker.x - 0.3, Q.marker.z + 0.9, 2.2); setYawPitch(yawOf(1, -0.4), -0.08); }
    if (i === 2) { eleven.place(Q.wall.x - 0.6, Q.wall.z + 0.8, Math.PI); mike.place(Q.wall.x - 1.5, Q.wall.z + 1.2, Math.PI); setYawPitch(0, -0.05); }
    W.e = 'follow'; resetTrail();
    // 远处的人：巡逻员（围栏里沿 z = 28 来回走，手电）、推床栏移动车的人（白车 → 后楼装卸门）
    const [guard, orderly] = extras;
    if (guard) { guard.place(4, 27.8, Math.PI / 2); W.gPath = [[4, 27.8], [28, 27.8]]; W.gIdx = 1; }
    if (orderly) { orderly.place(35.2, 16.6, -Math.PI / 2); orderly.show(true); S.gurney.position.set(33.9, gy(33.9, 16.4), 16.3); S.gurney.rotation.y = Math.PI / 2 + 0.6; W.gur = 'wait'; }
    S.patrol.position.set(34, -1.2, LAB.roadZ + 1.4); S.patrol.rotation.y = -Math.PI / 2; W.sweepT = 0;
    tkObjs.length = 0;
    TK.allowed = true;
    L.dynSolids = () => [];
  }
  // 巡逻车车顶探照灯：从路上扫林边（南坡 z 61–68）
  function sweepPoint(t, out = V()) {
    const w = TAU13 / 15;
    return out.set(13 + 14 * Math.sin(w * t), 0, 64.3 + 3.2 * Math.sin(0.63 * w * t + 1.0)).setY(gy(13 + 14 * Math.sin(w * t), 64.3 + 3.2 * Math.sin(0.63 * w * t + 1.0)));
  }
  const TAU13 = Math.PI * 2;
  const COVERS = () => [Q.marker, Q.obsA, Q.obsB, { x: Q.wall.x, z: Q.wall.z + 0.6 }, { x: Q.wall.x - 2.5, z: Q.wall.z + 0.6 }, { x: Q.wall.x + 2.5, z: Q.wall.z + 0.6 }];
  function updateM13(dt) {
    W.sweepT += dt;
    const lampW = S.patrolLamp.getWorldPosition(V()), P0 = sweepPoint(W.sweepT);
    S.patrolFix.pos.copy(lampW); S.patrolFix.dir = P0.clone().sub(lampW).normalize(); S.patrolFix.I = 1600;
    S.patrolCone.position.copy(lampW); S.patrolCone.quaternion.setFromUnitVectors(V(0, -1, 0), S.patrolFix.dir);
    S.patrolLamp.lookAt(P0);
    W.sweepP = P0;
    // 被灯扫到（不在遮蔽物后面）：十一拉着麦克退回最近的观察点
    if (L.canMove && !L.inCine && !failing && !W.retreating && W.sweepLive) {
      const p = eleven.pos, d = Math.hypot(p.x - P0.x, p.z - P0.z);
      const covered = COVERS().some(c => Math.hypot(p.x - c.x, p.z - c.z) < 1.8);
      if (d < 3.0 && !covered) retreat();
    }
    if (L.canMove && !failing && onRoad(eleven.pos)) failMission('走上了公路——巡逻的白车就停在路上。从涵洞走。', L.cp);
    // 远处的人
    const [guard, orderly] = extras;
    if (guard && !lifted.has(guard)) { const [x, z] = W.gPath[W.gIdx]; if (Math.hypot(guard.pos.x - x, guard.pos.z - z) < 0.3) W.gIdx = 1 - W.gIdx; else goto(guard, x, z, 1.0); }
    if (orderly && !lifted.has(orderly)) {
      if (W.gur === 'go') { goto(orderly, 30.9, 13.6, 0.8); const f = V(Math.sin(orderly.root.rotation.y), 0, Math.cos(orderly.root.rotation.y)); S.gurney.position.set(orderly.pos.x + f.x * 1.25, gy(orderly.pos.x, orderly.pos.z), orderly.pos.z + f.z * 1.25); S.gurney.rotation.y = orderly.root.rotation.y;
        if (Math.hypot(orderly.pos.x - 30.9, orderly.pos.z - 13.6) < 0.25) { W.gur = 'in'; W.gurT = 0; } }
      else if (W.gur === 'in') { W.gurT += dt; if (W.gurT > 1.2) { orderly.show(false); S.gurney.position.y = -20; W.gur = 'gone'; W.gurT = 0; } }
      else if (W.gur === 'gone') { W.gurT += dt; if (W.gurT > 22) { orderly.show(true); orderly.place(35.2, 16.6, -Math.PI / 2); S.gurney.position.set(33.9, gy(33.9, 16.4), 16.3); W.gur = 'wait'; } }
    }
  }
  async function retreat() {
    W.retreating = true; W.caught = (W.caught || 0) + 1;
    L.canMove = false;
    const p = eleven.pos; let best = COVERS()[0], bd = 1e9; for (const c of COVERS().slice(0, 3)) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < bd) { bd = d; best = c; } }
    el.mfr.textContent = '巡逻灯扫到了林边——十一拉着麦克退回了最近的观察点'; el.mf.querySelector('.t').textContent = '被灯扫到'; el.mfk.textContent = ''; el.mf.style.opacity = '1';
    au().ev.heartbeat && au().ev.heartbeat(1);
    const ep = L.epoch;
    try {
      W.e = 'idle';
      W.eArm = (fw, rt) => { const s = MR.hand || null; if (s && EL.up) armIK(EL, mike.pos.clone().add(V(0, 1.0, 0)).addScaledVector(rt, 0.15), eleven.pos.clone().add(V(0, 0.7, 0)).addScaledVector(rt, -0.5), 0.8); };
      await Promise.all([walkTo(eleven, best.x + 0.3, best.z + 0.3, 2.6, 5), (async () => { await L.wait(0.15); await walkTo(mike, best.x - 0.6, best.z + 0.6, 2.6, 5); })()]);
    } catch (e) { if (L.epoch !== ep) return; }
    W.eArm = null;
    el.mf.style.opacity = '0'; setTimeout(() => { el.mf.querySelector('.t').textContent = '任务失败'; }, 450);
    resetTrail(); W.e = 'follow';
    if (L.epoch === ep && !failing) { L.canMove = true; L.camMode = 'tp'; }
    W.retreating = false;
  }
  async function m13Ridge() {
    L.phase = 'm13-1';
    au().fade('wind', 0.16, 2); au().fade('crickets', 0, 1);
    await openFade(1800);
    await L.cine(async () => {
      // 空镜：第二天下午，围栏在树顶后的远处露出
      L.card('第三幕 · 十一', '围栏外', '霍金斯实验室对面林坡 · 1983 年 11 月 8 日 16:00');
      await L.shot({ pos: V(9, 8.6, 70), pos2: V(8, 8.2, 68), look: V(14, 2.6, 22), mm: 70, mm2: 75, dur: 4.6, ap: 0.0 });
      L.cardOff();
      // 肩后摄影沿坡势抬起
      await L.shot({ pos: () => eleven.head(V()).add(V(-0.7, -0.6, 1.6)), pos2: () => eleven.head(V()).add(V(-0.5, 0.35, 1.9)), look: () => eleven.head(V()).add(V(1.5, -0.2, -4)), mm: 30, dur: 2.6, ap: 0.05 });
    });
    control(); W.sweepLive = false;
    L.objective('带麦克走到旧界桩前<br><span style="font-size:12px;color:#9fb0aa">别下到公路上</span>');
    L.hint('W/A/S/D 走 · Shift 跑 · 鼠标看'); setTimeout(() => L.hint(''), 4500);
    await L.until(() => Math.hypot(eleven.pos.x - Q.marker.x, eleven.pos.z - Q.marker.z) < 1.4);
    L.canMove = false; L.objective('');
    await L.cine(async () => {
      // 先蹲下，再把麦克拽低
      eleven.want = null; eleven.faceYaw(Math.atan2(1.0, -2.6)); eleven.hold('search');
      await L.shot({ pos: () => eleven.head(V()).add(V(-1.3, 0.1, 1.2)), look: () => eleven.head(V()).add(V(0.6, -0.4, -0.6)), mm: 32, dur: 1.2, ap: 0.2 });
      await walkTo(mike, eleven.pos.x - 0.75, eleven.pos.z + 0.25, 1.2, 2);
      W.eArm = (fw, rt) => { const k = W.tugK || 0; if (k > 0.01) armIK(EL, mike.head(V()).add(V(0, -0.35, 0)), eleven.pos.clone().add(V(0, 0.4, 0)).addScaledVector(rt, -0.5), k); };
      await L.tween(0.4, k => { W.tugK = k; });
      mike.faceYaw(eleven.root.rotation.y); mike.hold('search'); au().ev.gravel(0.3);
      await L.tween(0.5, k => { W.tugK = 1 - k; }); W.eArm = null;
      await L.wait(0.6);
    });
    // 从枝叶间辨认：白色建筑、新漆的车道口、有接缝的围栏
    L.canMove = false; L.camMode = 'custom';
    setYawPitch(yawOf(0.35, -1), -0.02);
    L.customCam = obsCam(eleven, { fov: () => W.zoom ? 14 : 24, back: 0.38, side: 0.25, up: 0.02, pmin: -0.35, pmax: 0.3, focus: 60 });
    W.found = {};
    const tg = [
      { id: 'building', p: V(16, 4.2, 6), label: '白色建筑', deg: 6, text: '白色的楼：一排排黑窗，屋顶冒着白汽' },
      { id: 'gate', p: V(-12.3, 2.2, 14), label: '涂了新漆的车道口', deg: 4.2, text: '车道口的立柱刚刷过黄黑漆——挂牌：「霍金斯市政水处理工程」' },
      { id: 'fence', p: V(4, 1.7, 30), label: '有接缝的围栏', deg: 5.5, text: '围栏一节一节接起来，每根立柱两边都有接缝' },
    ];
    W.gur = 'go';
    L.objective('从枝叶间辨认实验室<br><span style="font-size:12px;color:#c8d0ca" class="m13list"></span>');
    const listUpd = () => { const s = tg.map(t => `<div style="opacity:${W.found[t.id] ? 0.45 : 1}">${W.found[t.id] ? '✓' : '·'} ${t.label}</div>`).join(''); L.objective('从枝叶间辨认实验室<div style="font-size:12px;color:#c8d0ca;margin-top:4px">' + s + '</div>'); };
    listUpd();
    L.hint('鼠标看 · 右键 / C 拉近 · 准星停在目标上');
    TK.allowed = true;
    const aimR = aimer(0.7);
    await L.until(() => {
      W.zoom = !!(api.keys.KeyC || W.rmb);
      const hit = aimR(() => tg.find(x => !W.found[x.id] && looking(x.p, x.deg * (W.zoom ? 0.7 : 1))));
      if (hit) { W.found[hit.id] = 1; L.toast(hit.text); au().ev.lockClick(); listUpd(); }
      return tg.every(x => W.found[x.id]);
    });
    L.hint('');
    await L.wait(0.8);
    L.camMode = 'cine'; L.customCam = null;
    await L.cine(async () => {
      // 门口挂牌写着市政水处理工程，挂钟下面却有人推着带床栏的移动车进后楼
      await L.shot({ pos: () => eleven.head(V()).add(V(0.2, 0.05, 0.3)), look: () => (W.gur === 'go' ? S.gurney.position.clone().add(V(0, 1, 0)) : V(30, 2.5, 13.4)), mm: 140, dur: 2.8, ap: 0 });
      await L.shot({ pos: overShoulder(eleven, mike, 0.5, 0.3, 0.02), look: head(mike), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('麦克', '我爸每次开过都说那是抽水站。');
      await L.shot({ pos: overShoulder(mike, eleven, 0.5, 0.3, 0.0), look: head(eleven), mm: 55, dur: 0.1, ap: 0.5 });
      await L.say('十一', '白车会在那座楼后停。没人带我们走正门。');
      // 2 她从哪儿出来：远车倒库的蜂鸣骤然拉近
      L.phase = 'm13-2';
      beeps(6, 0.45);
      await L.shot({ pos: () => eleven.head(V()).add(V(0.55, 0.0, -0.25)), look: () => eleven.head(V()), mm: 85, dur: 1.6, ap: 0.6, focus: 0.6 });
      // 她倒退一步，踩断枝条
      eleven.release(); W.eArm = null;
      await walkTo(eleven, eleven.pos.x - 0.25, eleven.pos.z + 0.55, 0.9, 1.2);
      au().ev.snap && au().ev.snap();
      await L.shot({ pos: () => eleven.pos.clone().add(V(0.6, 0.75, 0.55)), look: () => (EL.hand ? EL.hand.getWorldPosition(V()) : eleven.pos.clone().add(V(0, 0.8, 0))), mm: 60, dur: 1.3, ap: 0.6, focus: 0.8 });
      // 麦克把地图摊在地上，食指按在回镇的路上
      mike.release(); mike.hold('search');
      const mp = mike.pos.clone().add(V(Math.sin(mike.root.rotation.y) * 0.55, 0, Math.cos(mike.root.rotation.y) * 0.55));
      groundMap(mp, mike.root.rotation.y);
      W.mArm = (fw, rt) => { const k = W.fingerK || 0; if (k > 0.01) armIK(MR, W.mapPt.clone().add(V(-0.08, 0.02, 0.05)), mike.pos.clone().add(V(0, 0.4, 0)).addScaledVector(rt, 0.5), k); };
      await L.tween(0.5, k => { W.fingerK = k; });
      await L.shot({ pos: () => W.mapPt.clone().add(V(0.6, 0.9, 0.5)), look: () => W.mapPt.clone(), mm: 40, dur: 0.1, ap: 0.4, focus: 1.2 });
      await L.say('麦克', '镇上往这边。你要回去，我们就走。');
      await L.shot({ pos: overShoulder(mike, eleven, 0.55, 0.3, -0.1), look: head(eleven), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('十一', '先找到我出来的地方。你告诉警长，别带我去。');
      await L.tween(0.4, k => { W.fingerK = 1 - k; }); W.mArm = null; W.mapMesh && (W.mapMesh.visible = false);
      mike.release(); eleven.release();
    });
    checkpoint('slope');
  }
  function groundMap(p, yaw) {
    if (!W.mapMesh) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.46), new THREE.MeshStandardMaterial({ map: (S.townMapTex || (S.townMapTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 192; const g = c.getContext('2d'); g.fillStyle = '#e9e2cc'; g.fillRect(0, 0, 256, 192); g.strokeStyle = '#4a4438'; g.lineWidth = 3; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(70 + i * 20, 40); g.lineTo(80 + i * 20, 180); g.stroke(); g.beginPath(); g.moveTo(60, 60 + i * 15); g.lineTo(250, 64 + i * 15); g.stroke(); } g.strokeStyle = '#6a3a22'; g.lineWidth = 6; g.beginPath(); g.moveTo(250, 20); g.quadraticCurveTo(140, 30, 10, 14); g.stroke(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })())), roughness: 0.9, side: THREE.DoubleSide }));
      m.userData.dyn = true; S.scene.add(m); W.mapMesh = m; }
    W.mapMesh.visible = true; W.mapMesh.position.set(p.x, gy(p.x, p.z) + 0.03, p.z); W.mapMesh.rotation.set(-Math.PI / 2, 0, yaw);
    W.mapPt = W.mapMesh.position.clone();
  }
  // 倒车蜂鸣（一小段 WebAudio 方波）
  let bctx = null;
  function beeps(n, gap) { try { bctx = bctx || new (window.AudioContext || window.webkitAudioContext)(); const t0 = bctx.currentTime; for (let i = 0; i < n; i++) { const o = bctx.createOscillator(), g = bctx.createGain(); o.type = 'square'; o.frequency.value = 1180; g.gain.setValueAtTime(0.0001, t0 + i * gap); g.gain.exponentialRampToValueAtTime(0.05 * (0.4 + i / n), t0 + i * gap + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * gap + 0.22); o.connect(g).connect(bctx.destination); o.start(t0 + i * gap); o.stop(t0 + i * gap + 0.25); } } catch (e) { } }
  async function m13Slope() {
    L.phase = 'm13-3';
    control(); W.sweepLive = true; W.e = 'follow'; resetTrail(); TK.allowed = true;
    const obsPts = [{ id: 'A', p: Q.obsA, look: () => S.patrolLamp.getWorldPosition(V()), label: '巡逻车的探照灯', text: '记下：白车停在路上，车顶的灯从东往西扫林边，一来一回十几秒' },
      { id: 'B', p: Q.obsB, look: () => (extras[0] ? extras[0].head(V()) : V(16, 1.6, 28)), label: '围栏里巡逻的人', text: '记下：围栏里有人沿着网走，从楼角走到坡口再折回来' }];
    const upd = () => L.objective('沿林坡往东：在两个隐蔽观察点各数一次巡逻灯<div style="font-size:12px;color:#c8d0ca;margin-top:4px">' +
      obsPts.map(o => `<div style="opacity:${W.obsDone[o.id] ? 0.45 : 1}">${W.obsDone[o.id] ? '✓' : '·'} 观察点 ${o.id}：${o.label}</div>`).join('') +
      `<div style="opacity:${W.ragTaken ? 0.45 : 1}">· 低石墙那边的树</div></div><span style="font-size:12px;color:#9fb0aa">探照灯扫过来的时候，躲在石头 / 墙后面</span>`);
    upd();
    for (const o of obsPts) L.addInteract({ pos: V(o.p.x, gy(o.p.x, o.p.z) + 0.8, o.p.z - 0.6), r: 1.9, cone: 1.6, label: '蹲在石头后面观察', on: () => !W.obsDone[o.id] && !W.observe, use: () => { W.observe = o; } });
    L.addInteract({ pos: () => S.rag.getWorldPosition(V()), r: 1.6, cone: 1.2, label: '树皮上缠着白布——捏起布边', on: () => !W.ragTaken && W.obsDone.A && W.obsDone.B, use: () => { W.ragTaken = true; } });
    L.addInteract({ pos: () => S.rag.getWorldPosition(V()), r: 1.6, cone: 1.2, label: '树皮上缠着白布', on: () => !W.ragTaken && !(W.obsDone.A && W.obsDone.B), use: () => L.hintFlash('先在两个观察点把巡逻灯数清楚', 2.4) });
    await L.until(() => {
      if (W.observe && !W.observing) observeAt(W.observe).then(upd, () => {});
      return W.ragTaken && !W.observing;
    });
    L.clearInteract(); L.canMove = false; L.objective(''); W.sweepLive = false;
    await L.cine(async () => {
      // 十一捏起布边，跟袖口的缝线对上
      await walkTo(eleven, Q.rag.x - 0.55, Q.rag.z + 0.35, 0.9, 2.5); eleven.face(Q.rag.x, Q.rag.z);
      const rag = S.rag;
      W.eArm = (fw, rt) => { const k = W.reachK || 0; if (k > 0.01) armIK(ER, W.ragHeld ? eleven.head(V()).add(V(0, -0.55, 0)).addScaledVector(fw, 0.3) : rag.getWorldPosition(V()), eleven.pos.clone().add(V(0, 0.6, 0)).addScaledVector(rt, 0.5), k);
        if (W.ragHeld && ER.hand) { rag.position.copy(ER.hand.getWorldPosition(V())).addScaledVector(fw, 0.04); }
        const s = W.sleeveK || 0; if (s > 0.01) armIK(EL, eleven.head(V()).add(V(0, -0.6, 0)).addScaledVector(fw, 0.3).addScaledVector(rt, -0.04), eleven.pos.clone().add(V(0, 0.6, 0)).addScaledVector(rt, -0.5), s); };
      await L.shot({ pos: () => eleven.head(V()).add(V(0.7, -0.15, 0.45)), look: () => rag.getWorldPosition(V()), mm: 50, dur: 0.1, ap: 0.5, focus: 0.9 });
      await L.tween(0.7, k => { W.reachK = k; });
      W.ragHeld = true; au().ev.tear && au().ev.tear();
      await L.tween(0.6, k => { W.sleeveK = k; });
      await L.shot({ pos: () => eleven.head(V()).add(V(0.35, -0.35, 0.4)), look: () => rag.getWorldPosition(V()), mm: 70, dur: 1.6, ap: 0.7, focus: 0.5 });
      await L.say('十一', '围栏上挂住了。我没停。');
      // 镜头短促切回越肩，始终能看到白车和你之间的遮蔽物
      await L.shot({ pos: overShoulder(eleven, mike, 0.6, 0.35, 0.05), look: () => mike.head(V()).lerp(S.patrol.position.clone().add(V(0, 1.5, 0)), 0.15), mm: 35, dur: 0.1, ap: 0.2 });
      await L.say('麦克', '树到这儿，往里走三步就是阴影。我画下来。');
      await L.tween(0.4, k => { W.sleeveK = 1 - k; });
    });
    checkpoint('circle');
  }
  async function observeAt(o) {
    W.observing = true; L.canMove = false;
    eleven.want = null; eleven.place(eleven.pos.x, eleven.pos.z); eleven.hold('search');
    const dirTo = o.look().sub(eleven.head(V()));
    setYawPitch(yawOf(dirTo.x, dirTo.z), 0.0);
    L.camMode = 'custom'; L.customCam = obsCam(eleven, { fov: () => (api.keys.KeyC ? 16 : 26), back: 0.38, side: 0.25, pmin: -0.4, pmax: 0.35, focus: 40 });
    L.hint('准星跟住 ' + o.label + ' · C 拉近 · E 起身');
    let held = 0, lt = L.t;
    const ep = L.epoch;
    W.obsExit = false;
    const kE = e => { if (e.code === 'KeyE' && !e.repeat) W.obsExit = true; };
    addEventListener('keydown', kE);
    try {
      await L.until(() => { const dt = Math.min(0.1, L.t - lt); lt = L.t; if (looking(o.look(), 4.5)) held += dt; else held = Math.max(0, held - dt * 0.5); W.obsHeld = held; return held > 1.4 || W.obsExit; });
    } catch (e) { removeEventListener('keydown', kE); W.observing = false; throw e; }
    removeEventListener('keydown', kE);
    if (held > 1.4) { W.obsDone[o.id] = 1; W.obs = Object.keys(W.obsDone).length; L.toast(o.text); au().ev.lockClick(); }
    L.hint(''); eleven.release();
    if (L.epoch === ep) { L.customCam = null; control(); }
    W.observe = null; W.observing = false;
  }
  async function m13Circle() {
    L.phase = 'm13-4';
    L.canMove = false;
    await L.cine(async () => {
      // 从两人背后平移，铁栏的阴影在十一脸上滑动，她把白布折进手心
      eleven.release(); mike.release();
      const ex = Q.wall.x + 1.6, ez = Q.wall.z + 0.9;
      eleven.place(Q.wall.x - 1.2, Q.wall.z + 0.9, Math.PI); mike.place(Q.wall.x - 2.0, Q.wall.z + 1.25, Math.PI);
      eleven.walkTo(ex, ez, 0.6); setTimeout(() => mike.walkTo(ex - 0.85, ez + 0.35, 0.6), 300);
      W.ragHeld = true; S.rag.visible = true;
      W.eArm = (fw, rt) => { const k = W.foldK ?? 1; if (k > 0.01 && ER.hand) { armIK(ER, eleven.head(V()).add(V(0, -0.6, 0)).addScaledVector(fw, 0.25), eleven.pos.clone().add(V(0, 0.6, 0)).addScaledVector(rt, 0.5), k); S.rag.position.copy(ER.hand.getWorldPosition(V())).addScaledVector(fw, 0.03); S.rag.scale.setScalar(lerp(0.35, 1, W.ragFold ?? 1)); } };
      await L.shot({ pos: () => eleven.head(V()).add(V(-0.6, 0.1, 1.3)), look: () => eleven.head(V()).add(V(0.1, -0.15, 0)), mm: 45, dur: 3.2, ap: 0.4 });
      await L.tween(0.8, k => { W.ragFold = 1 - k; });
      S.rag.visible = false; W.foldK = 0;
      // 看到远处围栏往旁歪了一截
      eleven.faceYaw(Math.atan2(-2.0, -8)); mike.faceYaw(Math.atan2(-2.0, -8));
      await L.shot({ pos: () => eleven.head(V()).add(V(0.25, 0.08, 0.35)), look: V(18, 0.8, 30.3), mm: 135, dur: 2.4, ap: 0 });
      // 麦克低头在地图上圈出落点
      mike.hold('search');
      const mp = mike.pos.clone().add(V(Math.sin(mike.root.rotation.y) * 0.5, 0, Math.cos(mike.root.rotation.y) * 0.5)); groundMap(mp, mike.root.rotation.y);
      W.mArm = (fw, rt) => { const k = W.penK || 0; if (k > 0.01) { const a = L.t * 5; armIK(MR, W.mapPt.clone().add(V(Math.cos(a) * 0.05, 0.03, Math.sin(a) * 0.05)), mike.pos.clone().add(V(0, 0.4, 0)).addScaledVector(rt, 0.5), k); } };
      await L.tween(0.4, k => { W.penK = k; });
      await L.shot({ pos: () => W.mapPt.clone().add(V(0.5, 0.8, 0.45)), look: () => W.mapPt.clone(), mm: 45, dur: 1.6, ap: 0.4, focus: 1.0 });
      await L.shot({ pos: overShoulder(mike, eleven, 0.6, 0.3, -0.2), look: head(eleven), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('十一', '底下有一扇圆门。打开时房间会向一个地方吸气。');
      await L.shot({ pos: () => mike.head(V()).add(V(-0.7, 0.15, 0.6)), look: head(mike), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('麦克', '像墙里面有风？');
      await L.shot({ pos: overShoulder(mike, eleven, 0.6, 0.3, -0.2), look: head(eleven), mm: 60, dur: 0.1, ap: 0.6 });
      await L.say('十一', '像另外一个房间。那里一直想进来。');
      await L.tween(0.4, k => { W.penK = 1 - k; }); W.mArm = null; W.eArm = null; if (W.mapMesh) W.mapMesh.visible = false;
      mike.release();
    });
    // 将逃出位置圈在地图上后，沿坡下到 m14 的围栏外侧（从涵洞钻过公路）
    control(); W.e = 'follow'; resetTrail(); W.sweepLive = true;
    L.objective('沿坡下到涵洞口<br><span style="font-size:12px;color:#9fb0aa">从涵洞钻过公路，去围栏外侧 · 别上公路</span>');
    L.addInteract({ pos: V(Q.exit.x, gy(Q.exit.x, Q.exit.z) + 0.6, Q.exit.z - 0.6), r: 2.0, cone: 1.5, label: '钻进涵洞', use: () => { W.exitGo = true; } });
    await L.until(() => W.exitGo);
    L.clearInteract(); L.canMove = false; L.objective(''); W.sweepLive = false;
    await L.cine(async () => {
      eleven.walkTo(LAB.cul.x, 57.6, 0.9); setTimeout(() => mike.walkTo(LAB.cul.x + 0.1, 59.0, 0.9), 400);
      await L.shot({ pos: V(LAB.cul.x + 2.2, -2.2, 61.8), look: V(LAB.cul.x, -3.3, 58.2), mm: 30, dur: 2.6, ap: 0.1 });
    });
    L.fade(true, 1100); await L.wait(1.3);
  }

  // =====================================================================
  //  m14 · 围栏缺口（十一）
  // =====================================================================
  function setupM14(i) {
    W.found = {}; W.meter = 0; W.prone = false; W.backed = false; W.drawn = i >= 2;
    const guard = extras[0];
    if (guard) { guard.show(true); guard.place(Z.guardIdle.x, Z.guardIdle.z, Math.PI); W.gState = KEEP.fenceSeen ? 'post' : 'idle'; if (KEEP.fenceSeen) guard.place(Z.guardPost.x, Z.guardPost.z, 0); W.gPath = [[Z.guardIdle.x, Z.guardIdle.z], [25.5, 25.4], [21.0, 24.6]]; W.gIdx = 1; W.gWait = 0; }
    S.patrol.position.set(80, -1.2, LAB.roadZ + 1.4); S.patrol.rotation.y = -Math.PI / 2; W.vanDrive = false;
    S.booth.recv.position.set(-0.13, 0.02, 0.05); S.booth.recv.rotation.set(0, 0, 0);
    if (i === 0) { eleven.place(Z.start.x, Z.start.z, Math.PI * 0.85); mike.place(Z.start.x - 0.7, Z.start.z + 0.9, Math.PI * 0.85); setYawPitch(yawOf(0.55, -0.85), -0.1); }
    if (i === 1) { eleven.place(12.4, 37.2, Math.PI); mike.place(12.0, 38.0, Math.PI); setYawPitch(yawOf(-0.4, 1), -0.2); }
    if (i === 2) { eleven.place(Z.booth.x + 0.95, Z.booth.z + 0.2, -Math.PI / 2); mike.place(Z.booth.x, Z.booth.z - 0.05, Math.PI); }
    W.e = i < 2 ? 'follow' : 'idle'; resetTrail();
    S.gapFix.I = 90; S.patrolFix.I = 0;
    tkObjs.length = 0;
    TK.allowed = i < 2;
    L.setPlayer(eleven);
    L.dynSolids = () => [];
  }
  const inLight = p => Math.hypot(p.x - Z.light.x, p.z - Z.light.z) < Z.light.r;
  function updateM14(dt) {
    const guard = extras[0];
    // 看守：没事时在围栏里来回走；走到柱边以后面朝缺口外站着
    if (guard && !lifted.has(guard)) {
      if (W.gState === 'idle') { const [x, z] = W.gPath[W.gIdx]; if (Math.hypot(guard.pos.x - x, guard.pos.z - z) < 0.3) { W.gWait += dt; guard.want = null; if (W.gWait > 2.5) { W.gWait = 0; W.gIdx = (W.gIdx + 1) % W.gPath.length; } } else goto(guard, x, z, 0.9); }
      else if (W.gState === 'post') { if (Math.hypot(guard.pos.x - Z.guardPost.x, guard.pos.z - Z.guardPost.z) > 0.2) goto(guard, Z.guardPost.x, Z.guardPost.z, 0.9); else { guard.want = null; guard.faceYaw(-0.25 + Math.sin(L.t * 0.4) * 0.5); } }
    }
    // 被发现计量：走进灯下涨得快；在看守视野里（没趴着）慢慢涨；退回掩体就降
    if (L.canMove && !L.inCine && !failing && W.detectOn && guard) {
      const p = eleven.pos, g = guard.pos, dx = p.x - g.x, dz = p.z - g.z, d = Math.hypot(dx, dz);
      const f = V(Math.sin(guard.root.rotation.y), 0, Math.cos(guard.root.rotation.y));
      const inView = d < 10 && (dx * f.x + dz * f.z) / Math.max(d, 1e-3) > Math.cos(0.9) && !W.prone;
      const lit = inLight(p);
      const up = lit ? 1.4 : inView ? 0.35 * (1 - d / 10) * 2 : 0;
      W.meter = clamp(W.meter + (up > 0 ? up * dt : -0.3 * dt), 0, 1);
      if (up > 0 && !W.said.spot) { W.said.spot = true; L.hintFlash(lit ? '你走进灯下了——退回草丛里！' : '看守往这边看了——退回上一个掩体', 2.6); }
      if (up <= 0) W.said.spot = false;
      if (W.meter >= 1) failMission('看守发现了你——别走进灯下，被看见就退回掩体。', L.cp);
    } else W.meter = Math.max(0, (W.meter || 0) - dt * 0.5);
    el.meter.style.opacity = W.meter > 0.02 ? '1' : '0'; el.meterI.style.width = (W.meter * 100).toFixed(0) + '%';
    if (L.canMove && !failing && W.roadCheck && onRoad(eleven.pos)) failMission('走上了公路——巡逻的白车随时会开过来。', L.cp);
    S.gapCone.visible = true;
    if (W.vanDrive) { const v = S.patrol; v.position.x -= dt * 12; v.rotation.y = -Math.PI / 2; if (v.position.x < -70) W.vanDrive = false; S.patrol.userData.headM.emissiveIntensity = 4; }
  }
  async function m14Fence() {
    L.phase = 'm14-1';
    au().fade('wind', 0.14, 2);
    await openFade(1600);
    await L.cine(async () => {
      L.card('第三幕 · 十一', '围栏缺口', '实验室西南围栏外 · 1983 年 11 月 8 日 16:35');
      // 相机贴到地面穿过草秆的缝
      await L.shot({ pos: V(15.2, gy(15.2, 34.6) + 0.22, 34.6), pos2: V(15.9, gy(15.9, 33.9) + 0.25, 33.9), look: V(18, 0.55, 30.2), mm: 40, dur: 4.4, ap: 0.35, focus: 4 });
      L.cardOff();
    });
    control(); W.detectOn = true; W.roadCheck = true; TK.allowed = true;
    if (!KEEP.fenceSeen) {
      L.objective('趴在草里看清围栏缺口<br><span style="font-size:12px;color:#9fb0aa">别走进灯下 · 被看守看见就退回掩体</span>');
      L.addInteract({ pos: V(Z.prone.x, gy(Z.prone.x, Z.prone.z) + 0.3, Z.prone.z), r: 1.6, cone: 1.5, label: '趴进草里观察', on: () => !W.prone, use: () => { W.prone = true; } });
      const tg = [
        { id: 'wire', p: () => S.flapPivot.localToWorld(V(0, -0.6, 0)), label: '朝林侧弯折的旧铁丝', text: '缺口的旧铁丝朝林子这边弯着——是从里面顶出来的' },
        { id: 'rag', p: () => S.gapRag.getWorldPosition(V()), label: '下端挂着的布', text: '铁丝下端挂着病号服的第二块布' },
        { id: 'boots', p: () => V(18.1, 0.15, 29.25), label: '缺口里侧的手电和工作靴', text: '缺口里侧搁着一支新手电、一双工作靴' },
      ];
      const upd = () => L.objective('趴在草里看清围栏缺口<div style="font-size:12px;color:#c8d0ca;margin-top:4px">' + tg.map(t => `<div style="opacity:${W.found[t.id] ? 0.45 : 1}">${W.found[t.id] ? '✓' : '·'} ${t.label}</div>`).join('') + '</div>');
      const aimF = aimer(0.7);
      await L.until(() => {
        if (W.prone && !W.proneSet) {
          W.proneSet = true; L.canMove = false; eleven.want = null; eleven.hold('search');
          const d = V(18, 0.5, 30.2).sub(eleven.head(V())); setYawPitch(yawOf(d.x, d.z), 0.02);
          L.camMode = 'custom'; L.customCam = obsCam(eleven, { fov: () => 30, back: 0.5, side: 0.15, low: 0.3, pmin: -0.3, pmax: 0.35, focus: 4, ap: 0.2 });
          L.hint('鼠标看 · 准星停在细节上 · E 起身'); upd();
        }
        if (W.prone) {
          const hit = aimF(() => tg.find(x => !W.found[x.id] && looking(x.p(), 3.2)));
          if (hit) { W.found[hit.id] = 1; L.toast(hit.text); au().ev.lockClick(); upd(); }
          if (api.keys.KeyE && L.t - W.proneT > 0.6 && !tg.every(x => W.found[x.id])) { W.prone = false; W.proneSet = false; eleven.release(); L.customCam = null; control(); L.hint(''); }
        } else W.proneT = L.t;
        return tg.every(x => W.found[x.id]);
      });
      L.hint('');
      KEEP.fenceSeen = true;
      await L.cine(async () => {
        // 靴子的主人走到柱边停住，对讲机一声短响
        const g = extras[0]; W.gState = 'walk';
        if (g) { g.walkTo(Z.guardPost.x, Z.guardPost.z, 1.0); }
        await L.shot({ pos: V(16.3, gy(16.3, 33.4) + 0.3, 33.4), look: () => (g ? g.head(V()).add(V(0, -0.9, 0)) : V(19, 0.6, 29.5)), mm: 45, dur: 3.2, ap: 0.3, focus: 4 });
        W.gState = 'post'; if (g) g.faceYaw(-0.2);
        au().ev.radio(); setTimeout(() => au().ev.radioEnd && au().ev.radioEnd(), 260);
        await L.wait(0.8);
        mike.place(Z.prone.x - 0.65, Z.prone.z + 0.7, eleven.root.rotation.y); mike.hold('search');
        await L.shot({ pos: () => mike.head(V()).add(V(-0.55, 0.05, 0.6)), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
        await L.say('麦克', '他们在等你回来？');
        await L.shot({ pos: () => eleven.head(V()).add(V(0.5, 0.0, 0.55)), look: head(eleven), mm: 55, dur: 0.1, ap: 0.6 });
        await L.say('十一', '昨晚这里没灯。他们现在连我踩过的那块石头都照着。');
      });
      eleven.release(); mike.release(); W.prone = false; W.proneSet = false; L.customCam = null;
    } else {
      // 失败回来：已经看过的围栏不重复
      const g = extras[0]; if (g) { g.place(Z.guardPost.x, Z.guardPost.z, -0.2); } W.gState = 'post';
      L.toast('围栏缺口已经看清楚了');
    }
    control(); W.e = 'follow'; resetTrail();
    L.objective('后退，别进灯下');
    await L.until(() => Math.hypot(eleven.pos.x - Z.light.x, eleven.pos.z - Z.light.z) > 7.0 && !inLight(eleven.pos));
    W.detectOn = false;
    checkpoint('drain');
  }
  async function m14Drain() {
    L.phase = 'm14-2';
    control(); W.e = 'follow'; W.roadCheck = true; TK.allowed = true;
    L.objective('听水走：顺着雨水冲出的细沟往下，到碎石盖着的渠口');
    L.addInteract({ pos: V(Z.drain.x, S.drain.y + 0.5, Z.drain.z + 0.4), r: 2.4, cone: 1.4, label: '打开手电照渠口', use: () => { W.torchView = true; } });
    await L.until(() => W.torchView);
    L.clearInteract(); L.canMove = false;
    // 越肩切到持手电的第一视线
    L.torchAllowed = true; L.torchOn = true; L.torchHand = null;
    eleven.want = null; eleven.place(Z.drainStand.x, Z.drainStand.z, Math.PI);
    setYawPitch(0.05, -0.18);
    L.camMode = 'custom'; L.customCam = (dt, camera, pp) => {
      state.pitch = clamp(state.pitch, -0.7, 0.4);
      const h = eleven.head(V());
      camera.position.set(h.x, h.y - 0.05, h.z); camera.up.set(0, 1, 0); camera.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
      camera.fov += (34 - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); pp.uniforms.uFocus.value = 2.0; pp.uniforms.uAperture.value = 0.05;
      eleven.root.visible = false;
    };
    const tg = [{ id: 'plate', p: () => S.drain.plate.getWorldPosition(V()), label: '护坡工程牌', text: '护坡工程牌：「B3 回水」' }, { id: 'box', p: () => S.drain.stencil.getWorldPosition(V()), label: '导管旁的方框', text: '导管旁边喷着一个方框，里面是「3」，旁边「-B」' }];
    W.found = {};
    const upd = () => L.objective('用手电照清渠口<div style="font-size:12px;color:#c8d0ca;margin-top:4px">' + tg.map(t => `<div style="opacity:${W.found[t.id] ? 0.45 : 1}">${W.found[t.id] ? '✓' : '·'} ${t.label}</div>`).join('') + '</div>');
    upd(); L.hint('鼠标照 · 光圈停在字上');
    const aimD = aimer(0.7);
    await L.until(() => { const hit = aimD(() => tg.find(x => !W.found[x.id] && looking(x.p(), 4))); if (hit) { W.found[hit.id] = 1; L.toast(hit.text); au().ev.lockClick(); upd(); } return tg.every(x => W.found[x.id]); });
    L.hint(''); L.objective('');
    // 用地图上既有的路标定位入口
    await quiz();
    L.customCam = null; eleven.root.visible = true; L.torchOn = false; L.torchAllowed = false;
    await L.cine(async () => {
      // 十一用手把符号画到麦克递来的纸边上
      eleven.place(Z.drainStand.x, Z.drainStand.z, Math.PI * 0.8); mike.place(Z.drainStand.x - 0.7, Z.drainStand.z + 0.35, Math.PI * 0.8 - Math.PI * 0.55);
      eleven.face(mike.pos.x, mike.pos.z); mike.face(eleven.pos.x, eleven.pos.z);
      if (!W.paper) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.16), new THREE.MeshStandardMaterial({ color: 0xefe9d6, roughness: 0.9, side: THREE.DoubleSide })); p.userData.dyn = true; S.scene.add(p); W.paper = p; }
      const paper = W.paper; paper.visible = true;
      const paperPt = () => mike.head(V()).add(V(0, -0.55, 0)).lerp(eleven.head(V()).add(V(0, -0.55, 0)), 0.45);
      W.mArm = (fw, rt) => { const p = paperPt(); armIK(MR, p.clone().addScaledVector(rt, 0.05), mike.pos.clone().add(V(0, 0.6, 0)).addScaledVector(rt, 0.5), 1); paper.position.copy(p); paper.lookAt(p.clone().add(V(0, 1, 0))); paper.rotateZ(0.4); };
      W.eArm = (fw, rt) => { const k = W.drawK || 0; if (k > 0.01) { const a = L.t * 7; armIK(ER, paperPt().add(V(Math.cos(a) * 0.03, 0.03, Math.sin(a) * 0.02)), eleven.pos.clone().add(V(0, 0.6, 0)).addScaledVector(rt, 0.5), k); } };
      await L.shot({ pos: () => paperPt().add(V(0.35, 0.45, 0.35)), look: () => paperPt(), mm: 50, dur: 0.1, ap: 0.5, focus: 0.7 });
      await L.tween(0.5, k => { W.drawK = k; }); au().ev.papers();
      await L.wait(1.0);
      await L.shot({ pos: overShoulder(mike, eleven, 0.55, 0.3, 0.0), look: head(eleven), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('十一', '厂里热水排出来时，会响两下。睡不着的时候我数过。');
      await L.shot({ pos: overShoulder(eleven, mike, 0.55, 0.3, 0.0), look: head(mike), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '方框和数字都抄下来。让霍普找得到。');
      await L.tween(0.4, k => { W.drawK = 1 - k; });
      W.eArm = null; W.mArm = null; paper.visible = false;
    });
    W.roadCheck = false;
  }
  function quiz() {
    return new Promise((res, rej) => {
      const ep = L.epoch;
      try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { }
      const opts = ['西南围栏缺口（往坡上 15 米）', '公路涵洞（往东 11 米，同一道路堤）', '旧界桩（公路南边的坡上）'];
      el.qz.innerHTML = '<div>用地图上已有的路标定位入口：<b>渠口挨着哪一个？</b></div><div style="font-size:12px;color:#9fb0aa;margin-top:4px">按 1 / 2 / 3，或者点选</div>' + opts.map((t, k) => `<button data-k="${k}">${k + 1}. ${t}</button>`).join('') + '<div class="m"></div>';
      el.qz.style.display = 'block';
      const pick = k => {
        if (L.epoch !== ep) return;
        if (k === 1) { W.quiz = null; el.qz.style.display = 'none'; L.toast('▸ 入口：公路涵洞西边 11 米、路堤下的回水渠'); au().ev.lockClick(); res(); }
        else { el.qz.querySelector('.m').textContent = k === 0 ? '不对——渠口在坡底的沟里，不在围栏上。' : '不对——界桩在公路南边，渠口在北边的路堤下。'; au().ev.slip(); }
      };
      W.quiz = pick;
      el.qz.querySelectorAll('button').forEach(b => b.onclick = () => pick(+b.dataset.k));
      L.until(() => L.epoch !== ep).then(() => { el.qz.style.display = 'none'; }).catch(() => { el.qz.style.display = 'none'; rej({ abort: true }); });
    });
  }
  async function m14Phone() {
    L.phase = 'm14-3';
    L.canMove = false; TK.allowed = false;
    const B = S.booth, bp = B.pos;
    await L.cine(async () => {
      // 匹配剪辑：从画满铅笔渣的图纸切到公用电话台面
      eleven.release(); mike.release();
      mike.place(bp.x, bp.z - 0.02, Math.PI); eleven.place(bp.x + 0.95, bp.z + 0.25, -Math.PI / 2 + 0.4);
      eleven.faceYaw(-0.2);
      await L.shot({ pos: V(bp.x + 0.15, bp.y + 1.35, bp.z - 0.05), look: V(bp.x, bp.y + 1.0, bp.z - 0.33), mm: 40, dur: 1.0, ap: 0.5, focus: 0.5 });
      // 麦克放好铅笔，拿起话筒
      const recv = B.recv;
      W.mArm = (fw, rt) => { const k = W.recvK || 0; if (k > 0.01 && MR.hand) { const ear = mike.head(V()).addScaledVector(rt, 0.09).add(V(0, -0.03, 0)); armIK(MR, W.recvUp ? ear : recv.getWorldPosition(V()), mike.pos.clone().add(V(0, 1.0, 0)).addScaledVector(rt, 0.5), k);
        if (W.recvUp) { const p = MR.hand.getWorldPosition(V()); B.phone.worldToLocal(p); recv.position.copy(p); recv.rotation.set(0.3, 0, 0.2); } } };
      await L.tween(0.5, k => { W.recvK = k; }); W.recvUp = true; au().ev.phonePick && au().ev.phonePick();
      // 摄像机停在亭外：读两个人隔玻璃的手势，听见听筒漏出的霍普声音
      await L.shot({ pos: V(bp.x + 2.4, bp.y + 1.55, bp.z + 2.2), look: V(bp.x + 0.3, bp.y + 1.3, bp.z), mm: 38, dur: 0.1, ap: 0.2 });
      await L.say('麦克', '西南围栏有人守。排水渠在路下，有块牌写 B3。');
      au().ev.static_ && au().ev.static_(0.4);
      await L.say('霍普（电话）', '纸留一份，另一份放我桌上。你们听见警笛也别回去。');
      // 十一留意来车：路上有车开过
      W.vanDrive = true; S.patrol.position.set(28, -1.2, LAB.roadZ - 1.4);
      eleven.lookAt(o => S.patrol.position.clone().add(V(0, 1.2, 0)), { w: 1 });
      await L.shot({ pos: V(bp.x - 1.6, bp.y + 1.4, bp.z + 1.9), look: () => eleven.head(V()).lerp(S.patrol.position.clone().add(V(0, 1.2, 0)), 0.3), mm: 35, dur: 0.1, ap: 0.2 });
      await L.say('麦克', '还有那辆白车。它昨晚去过公用路。');
      eleven.lookAt(null);
    });
    checkpoint('phone');
    L.phase = 'm14-4';
    await L.cine(async () => {
      // 麦克搁下听筒，十一隔玻璃指向话机旁写给自己的留言
      W.recvUp = false; B.recv.position.set(-0.13, 0.02, 0.05); B.recv.rotation.set(0, 0, 0); au().ev.tap && au().ev.tap(0.6);
      W.eArm = (fw, rt) => { const k = W.pointK || 0; if (k > 0.01) { const s = ER.up.getWorldPosition(V()), d = B.note.getWorldPosition(V()).sub(s).normalize(); armIK(ER, s.clone().addScaledVector(d, 0.5), s.clone().add(V(0, -0.6, 0)), k); } };
      eleven.face(bp.x, bp.z - 0.3);
      await L.tween(0.5, k => { W.pointK = k; });
      await L.shot({ pos: V(bp.x + 0.25, bp.y + 1.5, bp.z - 0.1), look: () => B.note.getWorldPosition(V()), mm: 85, dur: 1.8, ap: 0.6, focus: 0.4 });
      await L.tween(0.4, k => { W.pointK = 1 - k; }); W.eArm = null;
      // 麦克重拨家里的号码，手压着刚画的排水图
      await L.tween(0.4, k => { W.recvK = 1; }); W.recvUp = true; au().ev.phonePick && au().ev.phonePick();
      for (let i = 0; i < 7; i++) { au().ev.tap && au().ev.tap(0.25); await L.wait(0.16); }
      // 十一把病号服旧布包进外套，站到麦克能看见的一边
      eleven.walkTo(bp.x + 0.15, bp.z + 0.95, 0.7);
      await L.shot({ pos: V(bp.x - 0.9, bp.y + 1.5, bp.z + 1.9), look: V(bp.x, bp.y + 1.3, bp.z + 0.2), mm: 35, dur: 0.1, ap: 0.2 });
      await L.say('南希（电话）', '你们还在找威尔？到学校来。我最后见到芭芭拉的地方，有件事我没跟别人说。');
      await L.shot({ pos: () => mike.head(V()).add(V(0.5, 0.0, 0.55)), look: head(mike), mm: 50, dur: 0.1, ap: 0.4 });
      await L.say('麦克', '我过去。你在有人看得见的地方等我。');
    });
    // 电话结束在公话亭：操作主角交回麦克
    W.mArm = null; W.recvUp = false;
    L.setPlayer(mike); W.e = 'idle';
    control(); setYawPitch(yawOf(0, -1), -0.05);
    L.objective('（现在操控麦克）挂好听筒，去学校见南希');
    L.addInteract({ pos: () => B.phone.getWorldPosition(V()), r: 1.5, cone: 1.6, label: '挂好听筒', use: () => { W.hung = true; } });
    await L.until(() => W.hung);
    L.clearInteract(); L.canMove = false;
    au().ev.tap && au().ev.tap(0.7);
    L.fade(true, 1100); await L.wait(1.3);
  }

  // =====================================================================
  //  每帧
  // =====================================================================
  function update(dt) {
    S.update && S.update(dt, api.camera.position);
    if (S.dripU) S.dripU.uT.value = L.t;
    if (!L.warmed && S.treeChunks) for (const c of S.treeChunks) c.visible = true;
    updateTK(dt);
    updateLifted(dt);
    if (MID === 'm11') {
      updateSensor(dt);
      if (W.e === 'follow') {
        const mp = mike.pos;
        // 麦克走进亮着的车道灯区：十一停下；灯灭后她回到树篱一侧等麦克回来带她
        if (W.light > 0.5 && inLit(mp) && !W.eHold) { W.eHold = true; L.hintFlash('车道灯亮着——十一停在树篱后面，不肯出来', 2.8); }
        if (W.eHold && W.light < 0.3 && !W.eBack) { W.eBack = true; goto(eleven, 5.6, -3.7, 1.2); L.hintFlash('灯灭了。十一退回树篱这边等你——回去带她过来', 3); }
        if (W.eHold && W.eBack && Math.hypot(mp.x - eleven.pos.x, mp.z - eleven.pos.z) < 1.8) { W.eHold = false; W.eBack = false; resetTrail(); }
        if (!W.eHold) updateFollow(eleven, mike, dt, { gap: 1.2, blocked: (x, z) => W.light > 0.5 && inLit({ x, z }) && !inLit(eleven.pos) });
        else if (!W.eBack) { eleven.want = null; eleven.face(mp.x, mp.z); }
      }
    } else if (MID === 'm12') {
      W.mistK = Math.max(0, (W.mistK || 0) - dt * 0.12);
      if (S.mist) S.mist.forEach((m, k) => { m.material.opacity = W.mistK * 0.35; m.position.copy(m.userData.base).add(V(-(1 - W.mistK) * 0.8 - Math.sin(L.t * 0.3 + k) * 0.1, Math.sin(L.t * 0.5 + k) * 0.05, 0)); });
      if (L.canMove && !L.inCine && L.phase === 'm12-3') { /* 门开着：门坎可以站 */ }
    } else {
      if (W.e === 'follow' && L.canMove) updateFollow(mike, eleven, dt, { gap: 1.5 });
      if (MID === 'm13') updateM13(dt);
      if (MID === 'm14') updateM14(dt);
    }
    // 脚：蹭鞋 / 用脚推椅子 / 踢门挡（动作层之后叠一层腿摆）
    for (const [k, a, lg, amp] of [['scuffM', mike, MLr, 0.35], ['scuffE', eleven, ELr, 0.3]]) { if (W[k] > 0) { W[k] -= dt; swingLeg(a, lg, Math.sin((1.4 - W[k]) * 9) * amp * Math.min(1, W[k] * 3)); } }
    W.kickEk = (W.kickEk || 0) + ((W.kickE ? 1 : 0) - (W.kickEk || 0)) * Math.min(1, dt * 6); if (W.kickEk > 0.01) swingLeg(eleven, ELr, 0.55 * W.kickEk);
    W.kickMk = (W.kickMk || 0) + ((W.kickM ? 1 : 0) - (W.kickMk || 0)) * Math.min(1, dt * 6); if (W.kickMk > 0.01) swingLeg(mike, MLr, 0.6 * W.kickMk);
    elevenHands(dt);
    mikeArms();
  }

  L.start(LIST.includes(api.from) ? api.from : LIST[0]);
  return L;
}
