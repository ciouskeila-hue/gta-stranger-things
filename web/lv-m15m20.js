// lv-m15m20.js — 第四幕 · 颠倒世界：m15–m20（B 批次）
//   m15「她说会等我」（麦克）11/8 17:20 霍金斯中学西侧走廊
//       1 义卖横幅找到南希 → 2 二十二点十五（校钟 / 南门 / 电话三处记录，寻人单）→ 3 办公室门口的归还记录夹板 → 4 管理员口哨、侧门壁灯，「我和你去」
//       检查点：nancy | clock | office | leave        失败：没拿到值班记录就从南门出去
//   m16「泳池边」（麦克）18:05 泳池南门及草坡
//       1 站到她站过的位置（手电，三处搜查起点）→ 2 草里的红色（眼镜）→ 3 拖痕标记到排水沟口、湿泥洼地 → 4 南希包好眼镜去体育馆
//       检查点：door | glasses | trail | gym           失败：踩进沟口前的湿泥（痕迹被破坏）；踩拖痕时麦克停步
//   m17「水里的响声」（十一）19:30 体育馆器材间
//       1 眼镜交到掌心、收音机（可检视回路牌 / 导管，可用念力）→ 2 调出白噪、锁定水里镜框倒影 → 3 坠落的残响、退出感知、第二次重放 → 4 旧回路牌拓印
//       检查点：basin | tune | fall | plate            失败：偏离白噪 / 注视过久 / 对麦克、南希用念力
//   m18「他们说是威尔」（霍普）20:00 采石场封锁线
//       1 台面上的两份消息、话筒 → 2 担架、塑料罩、收件单背面 → 3 转运计划、记进本子、复写单 → 4 侧窗边的麦克
//       检查点：car | stretcher | plan | mike          失败：在记者跟前停留（本子被看到）
//   m19「冷藏室」（霍普）21:25 殡仪馆后侧冷藏室 → 拜尔斯家
//       1 出示复写单 → 2 台灯斜照，拍两套挂签 / 封条 / 印字证据照 → 3 照片和转运单对照、封袋 → 4 拜尔斯家台灯下，信封锁进餐具柜
//       检查点：door | photos | compare | byers        失败：相纸用完照片不齐；证据没拍全就从后门离开
//   m20「回水渠」（霍普）23:10 实验室西南排水渠 → B3 检修廊
//       1 报位 → 2 白车到渠边（三道斜纹、枪响）→ 3 证物过渠（两段枪战）→ 4 排水周期、施工图对照、防火门
//       检查点：car | bank | stairs | tunnel           失败：霍普中弹倒下 / 踩进渠水被排水卷回（回渠口安全台阶）
// 场景见 set-m15m20.js（每关一个独立小场景）；关卡底座 levelkit.js；写法照 lv-m08m09.js / lv-m10.js。
import * as THREE from './vendor/three.module.min.js';
import { createLevel, V, clamp, lerp } from './levelkit.js';
import { buildSet, SP } from './set-m15m20.js';
import { makePistol } from './gunfx.js';

const COLORS = { '麦克': '#9fd0ff', '南希': '#f4c2d8', '十一': '#f2d4e2', '霍普': '#e8c878', '调度': '#bfe6c8', '记录员': '#d8d0b0',
  '殡仪员': '#c8d8e8', '乔伊斯': '#ffb0a6', '保全队长': '#ff9c8a' };
const angWrap = d => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const ABORT = { abort: true };
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();

// ---------------------------------------------------------------- 骨骼工具（照 lv-m10.js：没有现成动作的递东西 / 指向 / 举手用两节骨 IK 叠在动作层上）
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
  const l = side === 'l';
  return {
    up: bone(actor, l ? 'LeftArm' : 'RightArm', l ? 'upperarm_l' : 'upperarm_r'),
    lo: bone(actor, l ? 'LeftForeArm' : 'RightForeArm', l ? 'lowerarm_l' : 'lowerarm_r'),
    hand: bone(actor, l ? 'LeftHand' : 'RightHand', l ? 'hand_l' : 'hand_r'),
  };
}
// 手里的道具：先摆到手的世界位置，再 attach 到手骨上（之后跟着手走）
function toHand(actor, side, mesh, off = V(0, 0, 0), scene) {
  const A = armRig(actor, side); if (!A.hand) { scene.add(mesh); return mesh; }
  actor.root.updateMatrixWorld(true);
  const p = A.hand.getWorldPosition(new THREE.Vector3());
  const yaw = actor.root.rotation.y, fw = V(Math.sin(yaw), 0, Math.cos(yaw));
  if (!mesh.parent) scene.add(mesh);
  mesh.position.copy(p).addScaledVector(fw, off.z).add(V(0, off.y, 0)); mesh.updateMatrixWorld(true);
  A.hand.attach(mesh); actor.props.push(mesh); return mesh;
}
function fromHand(actor, mesh, scene) {
  const i = actor.props.indexOf(mesh); if (i >= 0) actor.props.splice(i, 1);
  if (mesh.parent) scene.attach(mesh);
  return mesh;
}
// 红框眼镜（手里 / 盆沿上那副；草里那副在 set 里）
function makeGlasses() {
  const g = new THREE.Group();
  const redM = new THREE.MeshStandardMaterial({ color: 0xb01a14, roughness: 0.35, emissive: 0x200000 });
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0045, 6, 18), redM); r.position.set(s * 0.03, 0, 0); g.add(r);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.022, 16), new THREE.MeshStandardMaterial({ color: 0xaac0c8, roughness: 0.05, transparent: true, opacity: 0.45 })); lens.position.copy(r.position); g.add(lens);
  }
  const br = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, 0.004), redM); g.add(br);
  for (const s of [-1, 1]) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.11), redM); t.position.set(s * 0.055, 0.004, -0.055); g.add(t); }
  g.userData.redM = redM;
  return g;
}
const yawTo = (from, x, z) => Math.atan2(-(x - from.x), -(z - from.z));       // 镜头 state.yaw：看向 (x, z)
const faceYaw = (from, x, z) => Math.atan2(x - from.x, z - from.z);           // 演员 root.rotation.y：面向 (x, z)

// ---------------------------------------------------------------- 界面（任务失败条、准星、读数条、血量、受伤暗角、对照小窗）
const CSS = `
#lvl .mfail{position:absolute;left:0;right:0;top:37%;padding:20px 0 16px;background:linear-gradient(90deg,rgba(0,0,0,0),rgba(0,0,0,.8) 18%,rgba(0,0,0,.8) 82%,rgba(0,0,0,0));text-align:center;opacity:0;transition:opacity .35s;z-index:9}
#lvl .mfail.on{opacity:1}
#lvl .mfail .t{font:700 46px "Songti SC","SimSun",serif;color:#e8291c;letter-spacing:.25em}
#lvl .mfail .r{font-size:17px;color:#f0efe8;margin-top:8px}
#lvl .mfail .k{font-size:12px;color:#9aa6a0;margin-top:6px;letter-spacing:2px}
#lvl .xh{position:absolute;left:50%;top:50%;width:20px;height:20px;margin:-10px;border:1.5px solid rgba(255,255,255,.7);border-radius:50%;opacity:0;transition:opacity .2s,border-color .15s}
#lvl .xh.on{opacity:1}#lvl .xh.lock{border-color:#ffe08a;box-shadow:0 0 8px #ffd060}#lvl .xh.hit{border-color:#ff5a3a}
#lvl .xh::after{content:"";position:absolute;left:50%;top:50%;width:3px;height:3px;margin:-1.5px;background:#fff;border-radius:50%}
#lvl .meter{position:absolute;left:50%;bottom:28vh;transform:translateX(-50%);width:340px;opacity:0;transition:opacity .3s;font-size:12px;letter-spacing:1px;color:#cfd6d0;text-align:center;text-shadow:0 1px 3px #000}
#lvl .meter.on{opacity:1}
#lvl .meter .bar{position:relative;height:10px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.35);margin-top:5px}
#lvl .meter .band{position:absolute;top:0;bottom:0;background:rgba(140,220,170,.4)}
#lvl .meter .nd{position:absolute;top:-4px;width:3px;height:18px;background:#fff;margin-left:-1.5px}
#lvl .meter .fill{position:absolute;left:0;top:0;bottom:0;background:rgba(255,224,138,.65);width:0}
#lvl .hp{position:absolute;left:4vw;top:6vh;width:190px;opacity:0;transition:opacity .3s;font-size:11px;letter-spacing:2px;color:#cfd6d0}
#lvl .hp.on{opacity:1}#lvl .hp div{height:8px;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.35);margin-top:3px}#lvl .hp i{display:block;height:100%;background:#d8e8d0;width:100%}
#lvl .vig{position:absolute;inset:0;box-shadow:inset 0 0 170px 50px rgba(170,0,0,.9);opacity:0;pointer-events:none}
#lvl .strain{position:absolute;inset:0;box-shadow:inset 0 0 120px 30px rgba(0,0,0,.95);opacity:0;pointer-events:none}
#lvl .ovl{z-index:7;background:rgba(0,0,0,.25)!important}
#lvl .sub{z-index:8}#lvl .obj,#lvl .hint,#lvl .toast{z-index:8}
#lvl .pz{background:#e8e1cc;color:#2a2418;border-radius:3px;box-shadow:0 12px 44px rgba(0,0,0,.75);font:14px/1.6 "Microsoft YaHei",sans-serif;padding:14px 18px 12px;width:720px;max-width:92vw}
#lvl .pz h3{margin:0 0 8px;font-size:16px;letter-spacing:1px;color:#3a2c1c}
#lvl .pz .msg{margin:8px 0 0;min-height:1.5em;color:#7a3a20;font-size:13px}
#lvl .pz .it{display:inline-block;margin:4px 6px 4px 0;padding:4px 10px;border:1px solid #b8a888;background:#f7f3e8;cursor:pointer;border-radius:2px}
#lvl .pz .it.done{background:#dfeccf;border-color:#5a8a4a;cursor:default}#lvl .pz .it.bad{background:#f4d8d0;border-color:#a04030}
#lvl .pz .doc{background:#f5f0e2;border:1px solid #c0b090;padding:8px 14px;font:14px/1.9 "Courier New","Microsoft YaHei";margin:6px 0}
#lvl .pz .row{display:flex;gap:12px}#lvl .pz .row .doc{flex:1}
`;

// 第三人称过肩（照 lv-m08m09.js 的 makeTpCam：肩位被墙挡住时往人身上收，门洞里只按实体盒子挡）
function makeTpCam(L, api, cfg) {
  const FR = [1, 0.875, 0.75, 0.625, 0.5, 0.375, 0.25, 0.125];
  const st = { dist: 2.3, cur: null }, pv = new THREE.Vector3(), eu = new THREE.Euler();
  const inBox = (x, z, bl, m) => { for (const s of bl) if (x > s[0] - m && x < s[2] + m && z > s[1] - m && z < s[3] + m) return true; return false; };
  const tp = (dt, camera, post) => {
    const P = L.player, S = L.S, state = api.state; if (!P) return;
    state.pitch = clamp(state.pitch, -0.95, 0.55);
    const p = P.pos, inn = S.indoor(p.x, p.z, p.y + 1);
    const aim = L.aiming ? 0.62 : 1;
    st.dist += (((inn ? (cfg.camIn || 2.1) : (cfg.camOut || 2.9)) * aim) - st.dist) * Math.min(1, dt * (L.aiming ? 6 : 2));
    const rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw), ds = L.dynSolids(), bl = ds.length ? S.solids.concat(ds) : S.solids;
    const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw), hy = p.y + 1;
    const door = [[fx, fz], [1, 0], [0, 1]].some(([a, b]) => S.indoor(p.x + a * 0.45, p.z + b * 0.45, hy) !== S.indoor(p.x - a * 0.45, p.z - b * 0.45, hy));
    const bad = (x, z) => inBox(x, z, bl, 0.16) || (!door && inn !== S.indoor(x, z, p.y + 1));
    let side = (cfg.camSide ?? 0.36) * (L.aiming ? 1.35 : 1);
    while (side > 0.001 && bad(p.x + rx * side, p.z + rz * side)) side = Math.max(0, side - 0.05);
    pv.set(p.x + rx * side, p.y + P.headH * 0.93, p.z + rz * side);
    const cp = Math.cos(state.pitch), vx = -Math.sin(state.yaw) * cp, vy = Math.sin(state.pitch), vz = -Math.cos(state.yaw) * cp;
    let d = st.dist;
    for (let k = 0; k < 16; k++) {
      let hit = false;
      for (const f of FR) { if (bad(pv.x - vx * d * f, pv.z - vz * d * f)) { hit = true; break; } }
      if (!hit) break; d *= 0.82; if (k === 15) d = 0.05;
    }
    st.cur = st.cur == null ? d : (d < st.cur ? d : st.cur + (d - st.cur) * Math.min(1, dt * 3));
    let cy = pv.y - vy * st.cur;
    if (st.cur < 0.7) cy += (0.7 - st.cur) * 0.95;
    if (inn && S.ceilingAt) cy = Math.min(cy, S.ceilingAt(p.x, p.z) - 0.2);
    cy = Math.max(cy, (S.groundY ? S.groundY(pv.x - vx * st.cur, pv.z - vz * st.cur) : 0) + 0.25);
    camera.position.set(pv.x - vx * st.cur, cy, pv.z - vz * st.cur);
    camera.up.set(0, 1, 0); camera.quaternion.setFromEuler(eu.set(state.pitch, state.yaw, 0, 'YXZ'));
    const fovT = 2 * Math.atan(12 / ((inn ? 28 : 30) * (L.aiming ? 1.45 : 1))) * 180 / Math.PI;
    camera.fov += (fovT - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix();
    post.uniforms.uAperture.value += (0.05 - post.uniforms.uAperture.value) * Math.min(1, dt * 3);
    post.uniforms.uFocus.value = st.cur + 0.3;
    if (L.shake > 0) { const k = L.shake * L.shake * 4; camera.position.x += (Math.random() - 0.5) * k; camera.position.y += (Math.random() - 0.5) * k; }
  };
  tp.reset = () => { st.cur = null; };
  return tp;
}
// 动态分辨率（照 lv-m08m09.js：每秒看一次，<31 降、>50 升；可玩最低 0.6 倍，过场 0.5 倍）
function dynRes(L, api, dt) {
  const d = L.dynRes; if (!d) return;
  const m = L._dr || (L._dr = { t: 0, n: 0 });
  d.t = 0; d.n = 0;
  m.t += dt; m.n++;
  if (m.t < 1.0) return;
  const f = m.n / m.t; m.t = 0; m.n = 0; L.fpsNow = +f.toFixed(1);
  (L.fpsLog || (L.fpsLog = [])).push(L.fpsNow); if (L.fpsLog.length > 600) L.fpsLog.shift();
  if (!L.booted) return;
  let p = d.p;
  const lo = d.base * (L.inCine ? 0.5 : 0.6);
  if (f < 31 && p > lo + 1e-3) p = Math.max(lo, +(p * Math.max(0.7, Math.min(0.9, Math.sqrt(f / 38)))).toFixed(2));
  else if (f > 50 && p < d.base - 1e-3) p = Math.min(d.base, +(p + 0.05).toFixed(2));
  if (p !== d.p) { d.p = p; api.renderer.setPixelRatio(p); L.post.resize(); }
}
// 黑场里预画：每个蒙皮角色的阴影深度着色器 + 过场 / 可玩的几个机位（ANGLE 第一次画到才编译，不预画会在过场里卡）
async function prewarm(L, api, views = []) {
  const ks = L.S.lights.keySpot, r = api.renderer, cam = api.camera;
  const sv = { p: ks.position.clone(), t: ks.target.position.clone(), i: ks.intensity, a: ks.angle, d: ks.distance, au: ks.shadow.autoUpdate };
  try {
    for (const a of L.cast) {
      if (!a.ok) continue;
      const vis = a.root.visible; a.root.visible = true;
      ks.position.copy(a.pos).add(V(0.01, 3.2, 0.01)); ks.target.position.copy(a.pos); ks.angle = 1.2; ks.intensity = 1; ks.distance = 0;
      ks.updateMatrixWorld(); ks.target.updateMatrixWorld(); ks.shadow.autoUpdate = true; ks.shadow.needsUpdate = true; r.shadowMap.needsUpdate = true;
      L.scene.updateMatrixWorld(); r.render(L.scene, cam);
      a.root.visible = vis;
    }
  } catch (e) { }
  ks.position.copy(sv.p); ks.target.position.copy(sv.t); ks.intensity = sv.i; ks.angle = sv.a; ks.distance = sv.d; ks.shadow.autoUpdate = sv.au;
  try {
    const shown = (L.warmShow || []).filter(o => o && !o.visible); shown.forEach(o => { o.visible = true; });
    const vis = L.cast.map(a => a.root.visible); L.cast.forEach(a => { if (a.ok) a.root.visible = true; });
    for (const [p, q, mm] of views) { L.dbgCam = { pos: p.toArray(), look: q.toArray(), mm: mm || 35, ap: 0.3 }; let k = 0; await L.until(() => ++k > 3); }
    L.cast.forEach((a, i) => { a.root.visible = vis[i]; }); shown.forEach(o => { o.visible = false; });
  } catch (e) { if (e && e.abort) throw e; }
  L.dbgCam = null;
  let n = 0; await L.until(() => ++n > 20);
}
async function boot(L, api, ms = 1200) {
  L.fade(true, 0);
  if (L.el && L.el.fade) L.el.fade.style.opacity = '0.985';
  await L.lmReady;
  const d = L.dynRes; if (d && d.p > d.base * 0.8) { d.p = +(d.base * 0.8).toFixed(2); api.renderer.setPixelRatio(d.p); L.post.resize(); }
  await prewarm(L, api, L.warmViews || []);
  L.booted = true; L.fade(false, ms);
}
const views = list => list.map(([a, b, c, d, e, f, mm]) => [V(a, b, c), V(d, e, f), mm || 35]);

// 每关共用的东西：任务失败、任务标记、准星、读数条、跟随、镜头辅助
function kit(L, api, cfg) {
  const st = document.createElement('style'); st.textContent = CSS; L.ui.appendChild(st);
  const mk = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; L.ui.appendChild(d); return d; };
  const failEl = mk('mfail', '<div class="t">任务失败</div><div class="r"></div><div class="k"></div>');
  const xh = mk('xh'), meter = mk('meter', '<span class="lab"></span><div class="bar"><div class="fill"></div><div class="band"></div><div class="nd"></div></div>');
  const hp = mk('hp', '霍普<div><i></i></div>'), vig = mk('vig'), strain = mk('strain');
  L.uiEl = { failEl, xh, meter, hp, vig, strain };
  L.tpCam = makeTpCam(L, api, cfg);
  L.handsFree = () => { L.canMove = true; L.mode = 'walk'; L.customCam = L.tpCam; L.tpCam.reset(); L.camMode = 'custom'; L.ply.camCur = null; };
  L.state = api.state;
  // ---- 任务失败：屏幕中间一条黑带写清原因 → 回最近的检查点（这一刻起旧流程整批作废，不会接着往下跑）
  L.fails = []; L.failing = false;
  L.fail = (reason, cp) => {
    if (L.failing || !L.active) return;
    L.failing = true; L.lastFail = { reason, cp, t: +L.t.toFixed(1) }; L.fails.push(L.lastFail);
    L.epoch++;
    // 旧流程整批作废：等着的 wait / until / tween 都 reject 掉（流程到 catch 里停下）。
    //   不能清空队列 —— L.fail 常在 until 的判断函数里被调用，levelkit 正在倒序遍历这个队列；只把它们变成空操作，restartFrom 时再清
    for (const list of [L.timers, L.conds, L.tweens]) for (const x of list) { const rj = x.rej; x.res = () => {}; x.rej = () => {}; if (list === L.conds) x.fn = () => false; else if (list === L.tweens) x.fn = () => {}; else x.t = 1e9; try { rj(ABORT); } catch (e) { } }
    L.skipping = false; L.inCine = false; L.letterbox(false); L.hideSub();
    L.canMove = false; L.hint(''); L.objective(''); L.clearInteract(); L.mark(null);
    if (L.onFail) try { L.onFail(); } catch (e) { }
    L.au().ev.missionFail(); L.shake = Math.max(L.shake, 0.08);
    failEl.querySelector('.r').textContent = reason;
    failEl.querySelector('.k').textContent = '回到最近的检查点';
    failEl.classList.add('on'); L.failK = 1;
    setTimeout(() => {
      if (!L.active) return; L.fade(true, 450);
      setTimeout(() => { if (!L.active) return; failEl.classList.remove('on'); L.failK = 0; L.failing = false; L.restartFrom(cp); }, 520);
    }, 2700);
  };
  // ---- 任务标记（黄色菱形，浮在目标上方，过场里藏起来）
  const mm = new THREE.MeshBasicMaterial({ color: 0xffd34a, transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false });
  const mg = new THREE.Group(); const cone = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), mm); cone.scale.set(1, 1.6, 1); mg.add(cone);
  mg.userData.noBlock = true; mg.visible = false; L.scene.add(mg);
  let mT = null;
  L.mark = p => { mT = p; L.__markT = p ? (typeof p === 'function' ? () => p(V()) : p) : null; };   // __markT：测试脚本用
  // ---- 跟随（NPC 跟着玩家走，保持距离）
  L.followers = [];
  L.follow = (a, target, dist = 1.6) => { L.followers = L.followers.filter(f => f.a !== a); if (target) L.followers.push({ a, target, dist, t: 0 }); };
  // ---- 胳膊 IK 叠加（递东西 / 指向 / 按住 / 举手）：reach(rig, 目标点函数, 手肘极向量函数) 淡入，unreach 淡出
  const iks = [];
  L.reach = (rig, tgt, pole, w = 1) => {
    if (!rig || !rig.up) return null;
    let e = iks.find(x => x.rig === rig); if (!e) { e = { rig, k: 0 }; iks.push(e); }
    e.tgt = tgt; e.pole = pole || (() => rig.up.getWorldPosition(V()).add(V(0, -0.7, 0))); e.on = true; e.w = w; return e;
  };
  L.unreach = rig => { const e = iks.find(x => x.rig === rig); if (e) e.on = false; };
  L.unreachAll = (instant = true) => { for (const e of iks) { e.on = false; if (instant) e.k = 0; } };
  // ---- 演员走位：带超时，任何情况下都不会一直等
  L.go = (a, x, z, sp = 1.3, t) => Promise.race([a.walkTo(x, z, sp), L.wait(t || (Math.hypot(a.pos.x - x, a.pos.z - z) / Math.max(0.4, sp) + 2.5))]);
  // ---- 读数条
  L.meter = (on, lab, v = 0, band = null, fill = null) => {
    meter.classList.toggle('on', !!on); if (!on) return;
    meter.querySelector('.lab').textContent = lab || '';
    meter.querySelector('.nd').style.left = (clamp(v, 0, 1) * 100) + '%';
    const b = meter.querySelector('.band'); if (band) { b.style.display = ''; b.style.left = band[0] * 100 + '%'; b.style.width = (band[1] - band[0]) * 100 + '%'; } else b.style.display = 'none';
    meter.querySelector('.fill').style.width = (fill == null ? 0 : clamp(fill, 0, 1) * 100) + '%';
  };
  L.cross = (on, cls) => { xh.classList.toggle('on', !!on); xh.classList.toggle('lock', cls === 'lock'); xh.classList.toggle('hit', cls === 'hit'); };
  // ---- 镜头辅助
  L.head = a => () => a.head(V()).add(V(0, 0.085, 0));
  L.off = (a, x, y, z) => () => a.head(V()).add(V(x, y, z));
  L.ovs = (fg, bg, back, side, up) => () => {
    const a = fg.head(V()), b = bg.head(V()), d = a.clone().sub(b).setY(0).normalize(), s = V(-d.z, 0, d.x);
    return a.addScaledVector(d, back).addScaledVector(s, side).add(V(0, up, 0));
  };
  L.looking = (p, c, d) => { const cam = api.camera.position; if (p.distanceTo(cam) > d) return false; const dir = _v1.copy(p).sub(cam).normalize(); return dir.dot(api.camera.getWorldDirection(_v2)) > c; };
  // ---- 叠加层（对照 / 本子）
  L.panel = () => {
    document.exitPointerLock && document.exitPointerLock();
    const ov = L.el.ovl; ov.innerHTML = ''; ov.style.display = 'flex';
    const box = document.createElement('div'); box.className = 'pz'; ov.appendChild(box);
    L.panelOpen = true;
    return { box, close: () => { ov.style.display = 'none'; ov.innerHTML = ''; L.panelOpen = false; } };
  };
  // ---- 每帧（各关的 update 里调用）
  L.kitUpdate = dt => {
    dynRes(L, api, dt);
    // 标记
    if (mT && !L.inCine && !L.failing) { const p = typeof mT === 'function' ? mT(_v3) : mT; mg.position.set(p.x, p.y + 0.06 * Math.sin(L.t * 3), p.z); mg.rotation.y = L.t * 1.6; mg.visible = true; } else mg.visible = false;
    // 跟随
    for (const f of L.followers) {
      if (!f.a.vis || f.a.mounted || L.inCine) continue;
      f.t -= dt; if (f.t > 0) continue; f.t = 0.45;
      const d = Math.hypot(f.a.pos.x - f.target.pos.x, f.a.pos.z - f.target.pos.z);
      if (d > f.dist + 0.7) {
        const dx = f.a.pos.x - f.target.pos.x, dz = f.a.pos.z - f.target.pos.z, l = Math.max(0.01, Math.hypot(dx, dz));
        f.a.walkTo(f.target.pos.x + dx / l * f.dist, f.target.pos.z + dz / l * f.dist, d > 4.5 ? 3.0 : 1.4).catch(() => {});
      } else if (!f.a.want) f.a.face(f.target.pos.x, f.target.pos.z);
    }
    const U = L.post.uniforms;
    if (U.uFail) U.uFail.value += ((L.failK || 0) - U.uFail.value) * Math.min(1, dt * 3);
    for (const e of iks) {
      e.k += ((e.on ? e.w : 0) - e.k) * Math.min(1, dt * 4);
      if (e.k > 0.01 && e.tgt) try { const t = e.tgt(); if (t) armIK(e.rig, t, e.pole(), e.k); } catch (err) { }
    }
  };
  // 镜头被挡检测（测试报告用）：每个镜头开拍时，机位到看点之间有没有不透明网格
  const rc = new THREE.Raycaster(); L.blockedShots = [];
  const orig = L.shot;
  L.shot = o => {
    const p = orig(o);
    if (!L.skipping) try {
      const val = v => (typeof v === 'function' ? v() : v).clone();
      const roots = new Set(L.cast.map(c => c.root));
      const chk = (pos, look, tag) => {
        const d = look.clone().sub(pos), len = d.length(); if (len < 0.05) return;
        rc.set(pos, d.normalize()); rc.near = 0.02; rc.far = len - 0.2;
        const cand = []; const walk = o2 => { if (roots.has(o2) || !o2.visible || (o2.userData && o2.userData.noBlock)) return; if (o2.isMesh && !o2.isSkinnedMesh) cand.push(o2); for (const c of o2.children) walk(c); };
        for (const c of L.scene.children) walk(c);
        const hits = rc.intersectObjects(cand, false).filter(h => { const m = h.object.material; return m && !m.transparent && m.side !== THREE.BackSide && !(o.subject && [].concat(o.subject).includes(h.object)); });
        if (hits.length) L.blockedShots.push({ ph: L.phase, tag, at: +hits[0].distance.toFixed(2), by: hits[0].object.geometry && hits[0].object.geometry.type });
      };
      L.scene.updateMatrixWorld(); chk(val(o.pos), val(o.look), 'start'); chk(val(o.pos2 || o.pos), val(o.look2 || o.look), 'end');
    } catch (e) { }
    return p;
  };
}
// 每关的通用骨架：createLevel + kit + 检查点流程（第一次进来黑场预热，之后重来直接接）
function mission(api, id, cps, B, beats, extra = {}) {
  let L;
  const build = B;
  const cfg = {
    id, colors: COLORS, firstCp: cps[0], build: r => buildSet(id, r),
    expoIn: 1.6, expoOut: 2.4, camIn: 2.0, camOut: 2.7, walkSpeed: 1.5, runSpeed: 3.9, photoMax: extra.photoMax,
    photoMiss: extra.photoMiss,
    ...extra.cfg,
    setup(cp) { L.cp = cps.includes(cp) ? cp : cps[0]; L.failK = 0; if (L.uiEl) { L.cross(false); L.meter(false); } L.followers = []; L.mark(null); build.setup(L.cp); },
    async run(cp) {
      let i = Math.max(0, cps.indexOf(cp || cps[0]));
      if (!L.booted) await boot(L, api, 1300);
      for (; i < beats.length; i++) { L.cp = cps[i]; await beats[i](); }
      if (api.onMission) api.onMission(id);
      L.finish({ next: build.next });
    },
    update(dt) { L.kitUpdate(dt); if (L.S.update) L.S.update(dt, api.camera.position); build.update && build.update(dt); },
    onMouse: e => build.onMouse ? build.onMouse(e) : false,
    onMouseUp: e => build.onMouseUp && build.onMouseUp(e),
    onKey: e => build.onKey ? build.onKey(e) : false,
    debug: () => ({ cp: L.cp, phase: L.phase, fails: L.fails, fps: L.fpsNow, blocked: L.blockedShots.length, ...(build.debug ? build.debug() : {}) }),
  };
  L = createLevel(api, cfg);
  L.api = api;            // 测试脚本 / 调试面板要用（和其他批次一致）
  kit(L, api, cfg);
  return L;
}

export function createMission(api) {
  const id = ['m15', 'm16', 'm17', 'm18', 'm19', 'm20'].includes(api.mission) ? api.mission : 'm15';
  return { m15: levelM15, m16: levelM16, m17: levelM17, m18: levelM18, m19: levelM19, m20: levelM20 }[id](api);
}

// =====================================================================
//  m15 · 她说会等我（麦克）  11/8 17:20  霍金斯中学西侧走廊
// =====================================================================
function levelM15(api) {
  const P = SP.m15, CPS = ['nancy', 'clock', 'office', 'leave'];
  const W = { talked: false, rec: {}, clip: false, left: false, waitT: 0 };
  const B = { next: 'm16' }, beats = [];
  const L = mission(api, 'm15', CPS, B, beats, { cfg: { expoIn: 1.45, camIn: 1.9 } });
  const S = L.S, au = L.au, state = api.state;
  const mike = L.actor('mike', { player: true, armDamp: 0.45, name: '麦克' });
  const nancy = L.actor('nancy', { name: '南希' });
  const janitor = L.actor('eric', { name: '管理员' });
  L.setPlayer(mike); L.speakers = { '麦克': mike, '南希': nancy };
  const NR = armRig(nancy, 'r'), NL = armRig(nancy, 'l'), MR = armRig(mike, 'r');
  // 两张昨夜的入场纸票：一张贴到校钟下面，一张是南希自己的（塞进门缝腾手，再收进口袋）
  const tkM = new THREE.MeshStandardMaterial({ map: S.ticketTex, roughness: 0.8, side: THREE.DoubleSide });
  const ticketA = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), tkM), ticketB = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), tkM);
  L.scene.add(ticketA, ticketB);
  L.warmViews = views([[6.5, 2.3, -1.2, 14.5, 1.3, 0.9], [16.8, 1.55, -0.6, 17.55, 1.25, 5.2], [19.4, 1.6, -0.6, 29.8, 1.3, 0], [19.4, 1.6, -0.6, 1.4, 1.4, 1.4],
    [9.05, 1.45, -0.95, 9.05, 1.38, -1.46, 50], [13.5, 1.45, -0.9, 28.6, 1.4, 0.6], [1.95, 1.5, 0.7, 1.95, 1.45, 1.49, 50], [8.25, 1.6, -3.4, 8.25, 1.2, -1.6]]);
  const tixHand = () => {
    for (const t of [ticketA, ticketB]) { fromHand(nancy, t, L.scene); t.visible = true; }
    toHand(nancy, 'r', ticketA, V(0, 0.02, 0.05), L.scene); toHand(nancy, 'r', ticketB, V(0, 0.03, 0.07), L.scene);
  };
  const tixWall = () => { fromHand(nancy, ticketB, L.scene); ticketB.position.copy(S.ticketSpot); ticketB.rotation.set(0, 0, 0.06); };
  const hasClip = () => W.clip;
  // 南门：拿到值班记录之前推门出去 = 任务失败
  const addExit = () => L.addInteract({ pos: V(29.7, 1.2, 0), r: 1.8, cone: 1.2, label: '推开南门出去', on: () => L.cp === 'leave' || !!W.rec.door,
    use: () => { if (!hasClip()) L.fail('还没拿到当天的值班记录就离开了学校 — 南希还在办公室门外等你', L.cp); else W.left = true; } });

  B.setup = cp => {
    const i = CPS.indexOf(cp);
    for (const a of [mike, nancy, janitor]) { a.release(); a.show(true); a.mounted = false; }
    L.unreachAll();
    W.talked = i >= 1; W.rec = i >= 2 ? { clock: 1, door: 1, phone: 1 } : {}; W.clip = i >= 3; W.left = false;
    S.sideLamp.I = 0; S.sideLamp.lensE = 0;
    tixHand(); if (i >= 1) tixWall();
    janitor.show(i >= 3); janitor.place(P.janitor[0], P.janitor[1], -Math.PI / 2);
    state.pitch = -0.1;
    if (i === 0) { mike.place(P.start[0], P.start[1], Math.PI / 2); nancy.place(P.nancy[0], P.nancy[1], -Math.PI / 2 + 0.5); state.yaw = -Math.PI / 2; }
    if (i === 1) { mike.place(15.4, 0.1, Math.PI / 2); nancy.place(P.nancy[0], P.nancy[1], -Math.PI / 2); state.yaw = -Math.PI / 2; }
    if (i === 2) { mike.place(2.6, 0.5, Math.PI / 2); nancy.place(2.4, -0.5, Math.PI / 2); state.yaw = -Math.PI / 2; }
    if (i === 3) { mike.place(9.4, -0.6, -Math.PI / 2); nancy.place(8.2, -0.95, Math.PI / 2); state.yaw = -Math.PI / 2; }
  };

  // ---- 1【可玩】义卖收尾
  beats.push(async () => {
    L.phase = 'm15-1';
    au().fade('hum', 0.2, 2);
    await L.cine(async () => {
      L.card('第四幕 · 颠倒世界', '她说会等我', '霍金斯中学西侧走廊 · 1983 年 11 月 8 日 17:20');
      await L.shot({ pos: V(6.5, 2.3, -1.2), pos2: V(3.6, 1.75, -1.0), look: V(14.5, 1.3, 0.9), look2: V(9, 1.7, 1.2), mm: 30, mm2: 32, dur: 4.6, ap: 0.08 });
      L.cardOff();
    });
    L.handsFree();
    L.objective('沿泳队义卖横幅找到南希');
    L.hintFlash('W/A/S/D 走 · Shift 跑 · 鼠标看 · E 互动 · 空格翻台词', 5);
    L.mark(o => o.copy(nancy.pos).setY(nancy.pos.y + 1.95));
    L.addInteract({ pos: o => o.copy(nancy.pos).setY(1.2), r: 1.9, cone: 1.1, label: '和南希说话', use: () => { W.talked = true; } });
    await L.until(() => W.talked);
    L.clearInteract(); L.mark(null); L.objective('');
    await L.cine(async () => {
      if (mike.pos.distanceTo(nancy.pos) > 1.3) await L.go(mike, nancy.pos.x - 1.0, nancy.pos.z - 0.6, 1.1, 2.5);
      mike.face(nancy.pos.x, nancy.pos.z); nancy.face(mike.pos.x, mike.pos.z);
      await L.shot({ pos: L.ovs(mike, nancy, 0.6, 0.32, 0.06), look: L.head(nancy), mm: 45, dur: 1.4, ap: 0.35 });
      // 相机绕到她后方：透过门玻璃看到室外小路上通向泳池的黄色标识
      await L.shot({ pos: V(15.4, 1.6, -0.9), pos2: V(16.8, 1.55, -0.6), look: L.head(nancy), look2: V(17.55, 1.25, 5.2), mm: 35, mm2: 40, dur: 3.2, ap: 0.12 });
      await L.say('南希', '昨晚义卖结束都十点多了。芭芭拉负责把借来的靠垫收回值班室，等我叫车，一块回去。');
      await L.shot({ pos: L.ovs(nancy, mike, 0.55, 0.3, 0.06), look: L.head(mike), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '你最后一次看见她，到几点？');
    });
  });

  // ---- 2【混合】二十二点十五：票贴到校钟下面 → 她的视点（南门 / 公话亭）→ 复走：校钟、南门、电话 → 寻人单
  beats.push(async () => {
    L.phase = 'm15-2';
    const C = P.nancyClock;
    await L.cine(async () => {
      L.go(nancy, C[0], C[1], 1.2).catch(() => {}); L.go(mike, C[0] - 1.5, C[1] + 0.9, 1.1).catch(() => {});
      await L.shot({ pos: V(16.6, 1.55, 1.0), look: V(19.6, 1.8, -1.3), mm: 32, dur: 2.4, ap: 0.1 });
      await L.until(() => !nancy.want || L.skipping);
      nancy.place(C[0], C[1], Math.PI); mike.face(nancy.pos.x, nancy.pos.z);
      L.reach(NR, () => S.ticketSpot.clone().add(V(0, -0.02, 0.06)), () => nancy.pos.clone().add(V(0.5, 0.9, 0.2)));
      await L.shot({ pos: V(C[0] - 0.9, 1.75, C[1] + 1.2), look: V(P.clock[0], 2.15, -1.45), mm: 45, dur: 1.6, ap: 0.3 });
      tixWall(); au().ev.papers(); L.unreach(NR);
      await L.wait(0.5);
      // 切她的视点：校钟正下方 → 走廊东头的南门 / 西头的公话亭
      L.reach(NR, () => nancy.head(V()).add(V(1.2, -0.25, 0.55)), () => nancy.pos.clone().add(V(0, 0.6, -0.6)), 0.8);
      await L.shot({ pos: () => nancy.head(V()).add(V(0.1, 0.08, 0.12)), look: V(29.8, 1.3, 0), mm: 35, dur: 1.8, ap: 0.05 });
      await L.shot({ pos: () => nancy.head(V()).add(V(-0.1, 0.08, 0.12)), look: V(1.4, 1.4, 1.35), mm: 35, dur: 1.6, ap: 0.05 });
      L.unreach(NR);
      await L.shot({ pos: L.ovs(mike, nancy, 0.55, 0.3, 0.06), look: L.head(nancy), mm: 45, dur: 0.1, ap: 0.45 });
      await L.say('南希', '十点一刻，她还站在南门边。她怕我爸的车错过，跟我说『去打电话，我在灯下面等』。');
    });
    L.handsFree(); L.follow(nancy, mike, 1.5);
    const list = () => `按南希指的方向复走，记下三处<br><span style="font-size:12px;color:#9fb0aa">${W.rec.clock ? '✓' : '·'} 校钟　${W.rec.door ? '✓' : '·'} 南门　${W.rec.phone ? '✓' : '·'} 电话</span>`;
    L.objective(list());
    const rec = (k, pos, label, toast) => L.addInteract({ pos, r: 1.8, cone: 1.1, label, on: () => !W.rec[k], use: () => { W.rec[k] = 1; au().ev.papers(); L.toast(toast); L.objective(list()); } });
    rec('clock', V(P.clock[0], 1.9, -1.35), '记下：校钟', '场景记录：校钟 — 22:15 她还在南门边');
    rec('door', V(29.6, 1.2, 0), '记下：南门', '场景记录：南门 — 她说在灯下面等');
    rec('phone', V(P.phone[0], 1.4, 1.2), '记下：电话', '场景记录：楼梯口的公话亭 — 南希去打电话');
    addExit();
    L.mark(o => { const k = !W.rec.clock ? [P.clock[0], 2.7, -1.3] : !W.rec.door ? [29.5, 2.4, 0] : [P.phone[0], 2.4, 1.2]; return o.set(...k); });
    await L.until(() => W.rec.clock && W.rec.door && W.rec.phone);
    L.clearInteract(); L.mark(null); L.objective(''); L.follow(nancy, null);
    // 南希从电话旁的寻人单上认出威尔的照片
    await L.cine(async () => {
      await L.go(nancy, P.phone[0] + 0.9, 0.75, 1.2, 3);
      nancy.face(P.phone[0] + 0.55, 1.6);
      if (mike.pos.distanceTo(nancy.pos) > 1.6) mike.place(P.phone[0] + 1.6, 0.2, 0);
      mike.face(P.phone[0] + 0.5, 1.5);
      L.reach(NR, () => V(P.phone[0] + 0.55, 1.45, 1.42), () => nancy.pos.clone().add(V(0.4, 0.8, -0.3)));
      await L.shot({ pos: V(P.phone[0] + 0.7, 1.52, 0.75), look: V(P.phone[0] + 0.55, 1.45, 1.49), mm: 50, dur: 2.2, ap: 0.5, focus: 0.75 });
      L.sayBg('', '电话旁的寻人单上是威尔的照片，下面留的是哥哥乔纳森的号码。');
      await L.wait(2.4);
      L.unreach(NR);
      nancy.face(mike.pos.x, mike.pos.z); mike.face(nancy.pos.x, nancy.pos.z);
      await L.shot({ pos: L.ovs(nancy, mike, 0.55, 0.3, 0.06), look: L.head(mike), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '你打完电话呢？');
      await L.shot({ pos: L.ovs(mike, nancy, 0.55, 0.3, 0.06), look: L.head(nancy), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('南希', '我回来，灯灭了。值班的人说，也许她搭上别人的车了。我信了，回了家。');
    });
  });

  // ---- 3【可玩】谁应该锁门：随南希到办公室门口，打开夹板
  beats.push(async () => {
    L.phase = 'm15-3';
    L.handsFree();
    L.go(nancy, 8.2, -0.95, 1.25).then(() => nancy.face(P.clip[0], -1.6)).catch(() => {});
    L.objective('随南希到办公室门口，打开她指出的夹板');
    L.mark(V(P.clip[0], 1.75, -1.35));
    L.addInteract({ pos: V(P.clip[0], 1.38, -1.4), r: 1.6, cone: 1.2, label: '翻开夹板（球队归还记录）', use: () => { W.clip = true; } });
    addExit();
    W.waitT = 0;
    await L.until(() => {
      // 漏看归还记录：南希停在办公室门外等
      if (mike.pos.distanceTo(nancy.pos) > 7) { W.waitT += 1 / 60; if (W.waitT > 6) { W.waitT = 0; L.hintFlash('南希停在办公室门外等你 — 夹板在门边墙上', 3); } } else W.waitT = 0;
      return W.clip;
    });
    L.clearInteract(); L.mark(null); L.objective('');
    await L.cine(async () => {
      nancy.place(8.2, -0.95); nancy.face(P.clip[0], -1.6);
      if (mike.pos.distanceTo(V(9.4, mike.pos.y, -0.6)) > 0.6) mike.place(9.4, -0.6);
      mike.face(P.clip[0], -1.6);
      au().ev.papers(); S.clip.rotation.x = -0.18;
      // 平移近景：球队归还记录 → 芭芭拉的红笔签名「南门，22:12」→ 空着的出校栏
      await L.shot({ pos: V(P.clip[0] - 0.04, 1.5, -0.98), pos2: V(P.clip[0] + 0.03, 1.4, -1.0), look: V(P.clip[0] - 0.05, 1.47, -1.46), look2: V(P.clip[0] + 0.02, 1.32, -1.46), mm: 50, mm2: 55, dur: 3.4, ap: 0.6, focus: 0.5, subject: S.clip.children });
      L.toast('归还记录：芭芭拉 — 南门，22:12　·　出校栏空着');
      await L.wait(1.2);
      L.reach(MR, () => mike.head(V()).add(V(0.12, -0.45, 0.2)), () => mike.pos.clone().add(V(0.4, 0.7, -0.3)), 0.7);
      L.toast('麦克把时间抄到图上：南门 22:12');
      await L.shot({ pos: L.ovs(nancy, mike, 0.6, 0.35, 0.1), look: L.off(mike, 0, -0.35, 0), mm: 40, dur: 1.6, ap: 0.4 });
      L.reach(NR, () => mike.head(V()).add(V(0.05, -0.42, 0.25)), () => nancy.pos.clone().add(V(0.3, 0.7, -0.4)), 0.8);
      L.toast('南希在旁边写下霍兰德家的电话');
      await L.wait(1.2);
      L.unreach(MR); L.unreach(NR);
      await L.shot({ pos: L.ovs(mike, nancy, 0.55, 0.3, 0.06), look: L.head(nancy), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('南希', '今天她爸给我打电话，问她是不是在我家。他昨天一直等着车灯照进窗。');
      await L.shot({ pos: L.ovs(nancy, mike, 0.55, 0.3, 0.06), look: L.head(mike), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '我们从最后能确定她去过的地方找。锁门的人还在吗？');
    });
  });

  // ---- 4【演出】我和你去：管理员口哨、侧门壁灯 → 南希拦住麦克，票塞进门缝腾手穿外套 → 出南门
  beats.push(async () => {
    L.phase = 'm15-4';
    janitor.show(true); janitor.place(P.janitor[0], P.janitor[1], -Math.PI / 2);
    await L.cine(async () => {
      nancy.place(8.2, -0.95); mike.place(9.4, -0.6);
      // 逆光中景：管理员站在远处吹了声口哨，侧门外壁灯亮起
      await L.shot({ pos: V(10.3, 1.45, -0.95), look: V(28.4, 1.5, 0.7), mm: 55, dur: 1.4, ap: 0.12 });
      au().ev.owl(); janitor.play('wave');
      await L.wait(0.9);
      S.sideLamp.I = 2.2; S.sideLamp.lensE = 6; au().ev.lockClick();
      await L.wait(1.1);
      // 麦克要先走，南希拦住他
      mike.walkTo(13.6, 0.35, 1.5).catch(() => {});
      await L.wait(0.7);
      L.go(nancy, 12.6, 0.15, 1.9).catch(() => {});
      await L.shot({ pos: V(11.0, 1.5, -1.1), look: () => mike.head(V()).lerp(nancy.head(V()), 0.5), mm: 32, dur: 1.8, ap: 0.1 });
      mike.place(mike.pos.x, mike.pos.z); mike.want = null;
      L.reach(NL, () => mike.head(V()).add(V(-0.05, -0.32, -0.1)), () => nancy.pos.clone().add(V(-0.3, 0.7, -0.5)), 0.9);
      mike.face(nancy.pos.x, nancy.pos.z);
      await L.wait(0.6);
      L.unreach(NL);
      // 她把自己那张票塞进门缝腾手穿外套，再抽回来放进口袋
      await L.go(nancy, 16.75, 1.05, 1.2, 3); nancy.faceYaw(0);
      await L.go(mike, 15.9, 0.55, 1.1, 2.5); mike.face(nancy.pos.x, nancy.pos.z);
      const gap = V(16.62, 1.05, 1.52);
      L.reach(NR, () => gap, () => nancy.pos.clone().add(V(0.4, 0.8, -0.3)));
      await L.shot({ pos: V(16.0, 1.25, 0.35), look: gap, mm: 50, dur: 1.4, ap: 0.5 });
      fromHand(nancy, ticketA, L.scene); ticketA.position.copy(gap); ticketA.rotation.set(0, Math.PI / 2, Math.PI / 2);
      L.unreach(NR);
      L.reach(NL, () => nancy.head(V()).add(V(0.1, -0.15, -0.2)), () => nancy.pos.clone().add(V(-0.5, 1.0, -0.5)), 0.8);
      L.reach(NR, () => nancy.head(V()).add(V(-0.1, -0.15, -0.2)), () => nancy.pos.clone().add(V(0.5, 1.0, -0.5)), 0.8);
      await L.shot({ pos: V(15.2, 1.5, -0.7), look: L.off(nancy, 0, -0.3, 0), mm: 35, dur: 1.5, ap: 0.2 });
      L.unreach(NL); L.unreach(NR);
      L.reach(NR, () => gap, () => nancy.pos.clone().add(V(0.4, 0.8, -0.3)));
      await L.wait(0.6);
      toHand(nancy, 'r', ticketA, V(0, 0.02, 0.05), L.scene); L.unreach(NR);
      await L.wait(0.4); ticketA.visible = false;
      nancy.face(mike.pos.x, mike.pos.z);
      await L.shot({ pos: L.ovs(mike, nancy, 0.55, 0.3, 0.06), look: L.head(nancy), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('南希', '泳队今天也要收器材，侧门还开着。我带你走原路。找到东西先叫我。');
      await L.shot({ pos: L.ovs(nancy, mike, 0.55, 0.3, 0.06), look: L.head(mike), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '好。你说往哪儿，我们就往哪儿。');
    });
    L.handsFree();
    L.objective('跟南希从南门出去');
    L.go(nancy, 28.6, -0.6, 1.3).then(() => nancy.faceYaw(Math.PI / 2)).catch(() => {});
    janitor.walkTo(28.8, 1.2, 1.0).catch(() => {});
    L.mark(V(29.6, 2.4, 0));
    addExit();
    await L.until(() => W.left);
    L.clearInteract(); L.mark(null); L.objective('');
    L.canMove = false; au().ev.doorOpen();
    L.fade(true, 1100); await L.wait(1.3);
  });

  B.update = dt => {
    // 南希手里那张票反复折开
    if (ticketA.parent && ticketA.parent.isBone) ticketA.rotation.z = Math.sin(L.t * 1.7) * 0.6;
  };
  B.debug = () => ({ W: { ...W }, nancy: nancy.pos.toArray().map(v => +v.toFixed(2)) });
  L.testPts = { nancy: () => nancy.pos.clone(), clock: () => V(P.clock[0], 0, -0.9), door: () => V(29.0, 0, 0), phone: () => V(P.phone[0] + 0.6, 0, 0.6), clip: () => V(P.clip[0], 0, -0.75) };
  L.start(CPS.includes(api.from) ? api.from : 'nancy');
  return L;
}

// =====================================================================
//  m16 · 泳池边（麦克）  11/8 18:05  学校泳池南门及草坡
// =====================================================================
function levelM16(api) {
  const P = SP.m16, CPS = ['door', 'glasses', 'trail', 'gym'];
  const W = { torch: false, start: null, found: false, look: false, flags: 0, mudSeen: false, trailOn: false, stopT: 0, out: false };
  const B = { next: 'm17' }, beats = [];
  const L = mission(api, 'm16', CPS, B, beats, { cfg: { expoIn: 1.4, expoOut: 2.9, fillOut: 0.35, torchI: 60, camOut: 2.5 } });
  const S = L.S, au = L.au, state = api.state, gy = (x, z) => S.groundY(x, z);
  const mike = L.actor('mike', { player: true, armDamp: 0.45, name: '麦克' });
  const nancy = L.actor('nancy', { name: '南希' });
  L.setPlayer(mike); L.speakers = { '麦克': mike, '南希': nancy };
  const NR = armRig(nancy, 'r'), NL = armRig(nancy, 'l'), MR = armRig(mike, 'r');
  const G0 = { p: S.glasses.position.clone(), r: S.glasses.rotation.clone() };
  const G = V(P.glasses[0], gy(...P.glasses) + 0.02, P.glasses[1]);
  const MUD = V(P.mud[0], gy(...P.mud), P.mud[1]);
  // 手帕（包镜片）
  const hanky = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.03, 0.09), new THREE.MeshStandardMaterial({ color: 0xeeeae0, roughness: 0.95 }));
  hanky.visible = false; S.glasses.add(hanky);
  // 插在拖痕边上的标记小旗
  const flags = P.trail.slice(1).map(([x, z]) => {
    const g = new THREE.Group(); g.position.set(x + 0.42, gy(x, z), z); L.scene.add(g);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.45, 6), new THREE.MeshStandardMaterial({ color: 0xcfcfcf, roughness: 0.5 })); pole.position.y = 0.22; g.add(pole);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.06), S.flagM); fl.position.set(0.05, 0.41, 0); fl.material.side = THREE.DoubleSide; g.add(fl);
    g.visible = false; return g;
  });
  L.warmViews = views([[0.4, 1.6, 2.6, 0, 1.3, -2], [1.2, 1.6, -1.4, 2.3, 1.5, -4.1], [-1.2, 0.5, -10.2, -1.6, -0.2, -10.8], [-0.9, 0.4, -11.5, -2.6, -0.4, -16.5],
    [-2.0, 0.0, -19.0, -3.4, -0.9, -20.6], [6.4, 0.6, -6.8, 7.2, 0.03, -8.4], [-6, 1.6, -5, -9.8, 0.3, -9], [1, 1.6, -9, 0.8, 1.5, -6.6]]);
  // 拖痕：离折线最近的点
  const trailNear = p => {
    let best = 1e9, bx = 0, bz = 0;
    for (let i = 0; i < P.trail.length - 1; i++) {
      const [ax, az] = P.trail[i], [cx, cz] = P.trail[i + 1], dx = cx - ax, dz = cz - az, l2 = dx * dx + dz * dz;
      const t = clamp(((p.x - ax) * dx + (p.z - az) * dz) / l2, 0, 1), x = ax + dx * t, z = az + dz * t, d = Math.hypot(p.x - x, p.z - z);
      if (d < best) { best = d; bx = x; bz = z; }
    }
    return { d: best, x: bx, z: bz };
  };

  B.setup = cp => {
    const i = CPS.indexOf(cp);
    for (const a of [mike, nancy]) { a.release(); a.show(true); a.mounted = false; }
    L.unreachAll();
    W.found = i >= 2; W.flags = i >= 3 ? 4 : 0; W.mudSeen = i >= 3; W.trailOn = false; W.out = false; W.start = i >= 1 ? 'slope' : null; W.look = false;
    flags.forEach((f, k) => { f.visible = k < W.flags; });
    fromHand(nancy, S.glasses, L.scene); hanky.visible = false;
    S.glasses.position.copy(G0.p); S.glasses.rotation.copy(G0.r); S.glasses.scale.setScalar(1); S.glasses.visible = true;
    S.glasses.children.forEach(c => { if (c.material && c.material.emissive) c.material.emissiveIntensity = 1; });
    S.poolGlint.material.emissiveIntensity = 0;
    L.torchAllowed = i >= 1; L.torchOn = i >= 1; mike.overlay(i >= 1 ? 'flashlight' : null);
    state.pitch = -0.2;
    if (i === 0) { mike.place(P.start[0], P.start[1], Math.PI); nancy.place(0.9, 2.3, Math.PI); state.yaw = 0; }
    if (i === 1) { mike.place(-0.2, -7.4, Math.PI); nancy.place(0.8, -6.3, -2.4); state.yaw = 0.3; }
    if (i === 2) { mike.place(-1.0, -10.4, -2.6); nancy.place(-0.6, -9.8, -2.6); state.yaw = 0.4; }
    if (i === 3) { mike.place(-1.9, -18.9, Math.PI); nancy.place(-1.2, -18.2, Math.PI); state.yaw = 0; }
    if (i >= 2) { S.glasses.visible = true; toHand(nancy, 'r', S.glasses, V(0, 0.02, 0.05), L.scene); S.glasses.scale.setScalar(1); }
  };

  // ---- 1【可玩】站到她站过的位置：手电 + 三处搜查起点
  beats.push(async () => {
    L.phase = 'm16-1';
    au().fade('wind', 0.14, 2); au().fade('crickets', 0.05, 2);
    await L.cine(async () => {
      L.card('第四幕 · 颠倒世界', '泳池边', '学校泳池南门 · 1983 年 11 月 8 日 18:05');
      L.go(nancy, P.lamp[0] + 0.15, P.lamp[1] + 0.45, 1.3).catch(() => {});
      // 肩后镜头穿过南门，绕泳池外围向标着「出口」的砖柱转过九十度
      await L.shot({ pos: V(0.4, 1.62, 2.7), pos2: V(1.4, 1.6, -1.3), look: V(0, 1.3, -2.5), look2: V(P.pillar[0], 1.6, P.pillar[1]), mm: 30, mm2: 32, dur: 4.2, ap: 0.08 });
      L.cardOff();
      await L.until(() => !nancy.want || L.skipping);
      nancy.face(P.cushion[0], P.cushion[1]); nancy.play('pickup');
      await L.shot({ pos: V(-0.6, 1.4, -4.6), look: V(P.cushion[0], 0.5, P.cushion[1]), mm: 40, dur: 2.2, ap: 0.2 });
    });
    L.handsFree();
    L.torchAllowed = true;
    L.objective('打开手电');
    L.hint('F 开关手电');
    await L.until(() => L.torchOn);
    L.hint('');
    L.go(nancy, P.lamp[0] - 0.2, P.lamp[1] - 0.25, 1.0).then(() => nancy.face(P.pillar[0], P.pillar[1])).catch(() => {});
    L.say('南希', '她两手拿满东西，拿下眼镜会抬胳膊顶住这里。看柱子这边。').catch(() => {});
    L.objective('选一处开始找：公路边 / 泳池边 / 草坡<br><span style="font-size:12px;color:#9fb0aa">走过去按 E，南希会说那里当时能看见什么</span>');
    const pick = (k, pos, label, toast) => L.addInteract({ pos, r: 2.0, cone: 1.3, label, on: () => !W.start, use: () => { W.start = k; au().ev.gravel(0.3); L.toast(toast); } });
    pick('road', V(-8.2, 0.6, -7.0), '从公路边开始找', '公路边：那晚接人的车从这条路开过来，站在灯下的人从路上看得清清楚楚');
    pick('pool', V(2.75, 0.8, -5.6), '从泳池边开始找', '泳池边：铁丝网里的池子黑着，池边那一圈白瓷砖是这一带最亮的地方');
    pick('slope', V(P.slope[0], gy(...P.slope) + 0.6, P.slope[1]), '从草坡开始找', '草坡：灯柱的光只照到坡顶，再往下，草里有什么就看不清了');
    L.mark(o => o.set(P.slope[0], gy(...P.slope) + 1.2, P.slope[1]));
    await L.until(() => !!W.start);
    L.clearInteract(); L.mark(null);
  });

  // ---- 2【可玩】草里的红色：手电擦着草面照
  beats.push(async () => {
    L.phase = 'm16-2';
    L.handsFree(); L.torchAllowed = true;
    L.objective('用手电擦着草面照 — 找她掉下的东西');
    L.hintFlash('鼠标往下压，让光贴着草面扫', 4);
    const t0 = L.t;
    await L.until(() => {
      if (!L.torchOn && !W.said) { W.said = 1; L.hintFlash('手电关着（F）', 2.5); }
      if (L.t - t0 > 70 && !W.helped) { W.helped = 1; L.hintFlash('草坡往下、离灯柱十来步的地方 — 光贴着草照', 4); }
      return L.torchOn && mike.pos.distanceTo(G) < 5.5 && L.looking(G, 0.94, 7.5);
    });
    W.found = true; au().ev.snap();
    L.toast('一道红光从水泥边退回草根');
    L.objective('草里有一点红光 — 走过去看看');
    L.mark(G.clone().add(V(0, 0.5, 0)));
    let done = false;
    L.addInteract({ pos: G, r: 1.6, cone: 1.3, label: '俯身查看', use: () => { done = true; } });
    await L.until(() => done);
    L.clearInteract(); L.mark(null); L.objective('');
    await L.cine(async () => {
      await L.go(mike, G.x + 0.45, G.z + 0.5, 1.0, 2.2); mike.face(G.x, G.z);
      await L.wait(0.3); mike.hold('search');
      // 俯身特写：一副红框眼镜半陷在泥里，一只镜脚外翻
      await L.shot({ pos: V(G.x + 0.32, G.y + 0.24, G.z + 0.28), look: G, mm: 60, dur: 2.4, ap: 0.9, focus: 0.45, subject: S.glasses.children });
      L.toast('麦克先用铅笔在图上点出眼镜的位置');
      L.go(nancy, G.x - 0.55, G.z + 0.45, 1.2, 3).catch(() => {});
      await L.wait(1.4);
      mike.release();
      await L.until(() => !nancy.want || L.skipping);
      nancy.face(G.x, G.z); nancy.play('pickup');
      await L.wait(1.3);
      toHand(nancy, 'r', S.glasses, V(0, 0.02, 0.05), L.scene);
      nancy.face(mike.pos.x, mike.pos.z); mike.face(nancy.pos.x, nancy.pos.z);
      await L.wait(0.5);
      // 南希把镜片上一个月牙状缺口翻给麦克看
      L.reach(NR, () => nancy.head(V()).lerp(mike.head(V()), 0.45).add(V(0, -0.28, 0)), () => nancy.pos.clone().add(V(0.4, 0.8, 0)));
      await L.shot({ pos: () => nancy.head(V()).lerp(mike.head(V()), 0.5).add(V(0.35, -0.05, 0.3)), look: () => S.glasses.getWorldPosition(V()), mm: 60, dur: 1.4, ap: 0.8, subject: S.glasses.children });
      await L.say('南希', '她看试卷的时候就用这边把头发别上去。有一道小口，是我上次帮她找眼镜摔的。');
      L.unreach(NR);
      await L.shot({ pos: L.ovs(nancy, mike, 0.55, 0.3, 0.06), look: L.head(mike), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '那是她的。等我看看它是从哪儿掉下来的。');
    });
  });

  // ---- 3【混合】痕迹到这里停了：沿拖痕标记到排水沟口 → 湿泥洼地（没有脚印）→ 泳池水面里的红镜框抖了一下
  beats.push(async () => {
    L.phase = 'm16-3';
    await L.cine(async () => {
      // 低机位跟着手电描过一片压向同一方向的草
      await L.shot({ pos: V(-0.7, gy(-0.7, -11.2) + 0.35, -11.2), pos2: V(-1.4, gy(-1.4, -14.8) + 0.4, -14.8), look: V(-2.1, gy(-2.1, -13.4), -13.4), look2: V(-2.9, gy(-2.9, -17.6), -17.6), mm: 32, mm2: 35, dur: 3.4, ap: 0.15 });
    });
    L.handsFree(); W.trailOn = true; L.follow(nancy, mike, 1.8);
    const obj = () => L.objective(`沿拖痕一路标记到排水沟口（${W.flags} / 4）<br><span style="font-size:12px;color:#9fb0aa">沿着边上走，别踩在拖痕上</span>`);
    obj();
    flags.forEach((f, k) => L.addInteract({ pos: f.position.clone().add(V(-0.42, 0.2, 0)), r: 1.5, cone: 1.4, label: '插一个标记', on: () => W.flags === k,
      use: () => { f.visible = true; W.flags++; au().ev.gravel(0.4); obj(); } }));
    L.mark(o => { const f = flags[Math.min(3, W.flags)]; return o.copy(f.position).add(V(-0.42, 0.75, 0)); });
    await L.until(() => W.flags >= 4);
    L.clearInteract();
    L.objective('看看沟口前面那片洼地');
    L.mark(MUD.clone().add(V(0, 0.8, 0)));
    await L.until(() => mike.pos.distanceTo(MUD) < 3.0);
    L.mark(null); L.objective(''); W.trailOn = false; L.follow(nancy, null);
    await L.cine(async () => {
      W.mudSeen = true;
      mike.want = null; mike.face(MUD.x, MUD.z);
      // 湿泥平得反光，里面没有一个脚印
      await L.shot({ pos: V(MUD.x + 1.7, MUD.y + 0.32, MUD.z + 1.9), pos2: V(MUD.x + 1.4, MUD.y + 0.28, MUD.z + 1.6), look: MUD.clone().add(V(-0.2, 0, -0.3)), mm: 35, dur: 2.6, ap: 0.25 });
      await L.go(nancy, mike.pos.x + 0.7, mike.pos.z + 0.6, 1.3, 2);
      nancy.face(MUD.x, MUD.z);
      await L.shot({ pos: L.ovs(nancy, mike, 0.6, 0.32, 0.08), look: L.head(mike), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('麦克', '她没从沟里走出去。泥还软，前面什么都没踩过。');
      await L.shot({ pos: L.ovs(mike, nancy, 0.6, 0.32, 0.08), look: L.head(nancy), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('南希', '那她能去哪儿？');
      // 短切：泳池水面，红色镜框在倒影里抖了一下，水面重新平下来
      W.glint = 1;
      await L.shot({ pos: V(5.4, 0.55, -6.4), look: S.poolGlint.position.clone(), mm: 50, dur: 2.4, ap: 0.4 });
      W.glint = 0;
    });
  });

  // ---- 4【演出】问知道的人：南希用手帕包住镜片，自己拿着往体育馆走
  beats.push(async () => {
    L.phase = 'm16-4';
    await L.cine(async () => {
      if (mike.pos.distanceTo(nancy.pos) > 1.6) nancy.place(mike.pos.x + 0.8, mike.pos.z + 0.5);
      mike.face(nancy.pos.x, nancy.pos.z); nancy.face(mike.pos.x, mike.pos.z);
      // 麦克把地图卷好，确认镜框还攥在南希手里
      L.reach(MR, () => mike.head(V()).add(V(0.1, -0.5, 0.15)), () => mike.pos.clone().add(V(0.4, 0.7, -0.3)), 0.7);
      await L.shot({ pos: () => mike.head(V()).lerp(nancy.head(V()), 0.5).add(V(1.3, -0.1, 0.9)), look: () => mike.head(V()).lerp(nancy.head(V()), 0.5).add(V(0, -0.25, 0)), mm: 35, dur: 1.6, ap: 0.25 });
      L.unreach(MR);
      hanky.visible = true; au().ev.papers();
      await L.shot({ pos: L.ovs(nancy, mike, 0.55, 0.3, 0.06), look: L.head(mike), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '有个人能听见我听不见的地方。我先问她愿不愿意试。');
      await L.shot({ pos: L.ovs(mike, nancy, 0.55, 0.3, 0.06), look: L.head(nancy), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('南希', '那我自己把这个给她。我想在场，哪怕她只听见一点。');
      // 保持南希在画面前景，麦克跟上
      nancy.walkTo(0.3, -2.2, 1.25).catch(() => {});
      await L.wait(0.9);
      mike.walkTo(-0.6, -3.6, 1.2).catch(() => {});
      await L.shot({ pos: () => nancy.head(V()).add(V(0.5, 0.05, -1.1)), look: L.head(nancy), mm: 35, dur: 2.6, ap: 0.2 });
    });
    L.handsFree();
    L.go(nancy, 0, 1.2, 1.25).catch(() => {});
    L.objective('跟上南希，回南门去体育馆');
    L.mark(V(0, 2.3, -0.2));
    await L.until(() => mike.pos.z > -0.6 && Math.abs(mike.pos.x) < 1.6);
    L.mark(null); L.objective(''); L.canMove = false;
    L.fade(true, 1100); await L.wait(1.3);
  });

  B.update = dt => {
    const p = mike.pos;
    // 湿泥：在看清楚之前踩进去 = 痕迹被破坏
    if (!W.mudSeen && !L.failing && L.canMove && p.distanceTo(MUD) < 1.45) L.fail('踩进了沟口前的湿泥 — 留下了自己的脚印，痕迹被破坏', L.cp);
    // 拖痕：麦克停步，提示沿边查看
    if (W.trailOn && L.canMove) {
      const t = trailNear(p);
      if (t.d < 0.3) { const k = 0.3 / Math.max(0.01, t.d); p.x = t.x + (p.x - t.x) * k; p.z = t.z + (p.z - t.z) * k; if (t.d < 0.01) p.x = t.x + 0.3; L.ply.vx = 0; L.ply.vz = 0;
        if (L.t - W.stopT > 3.5) { W.stopT = L.t; L.hintFlash('麦克停了下来 — 别踩拖痕，沿着边上查看', 2.6); } }
    }
    // 草里那副眼镜被手电照到时的反光 / 泳池倒影里的红镜框
    if (W.found && S.glasses.parent === L.scene) S.glasses.traverse(o => { if (o.material && o.material.emissive && o.material.emissive.r > 0) o.material.emissiveIntensity = 1.5 + Math.sin(L.t * 6) * 1.2; });
    const gm = S.poolGlint.material; gm.emissiveIntensity += ((W.glint ? 1.6 + Math.sin(L.t * 22) * 0.9 : 0) - gm.emissiveIntensity) * Math.min(1, dt * 6);
    S.poolGlint.position.x = 7.2 + (W.glint ? Math.sin(L.t * 17) * 0.02 : 0);
  };
  B.debug = () => ({ W: { found: W.found, flags: W.flags, mudSeen: W.mudSeen, start: W.start }, torch: !!L.torchOn });
  L.testPts = { glasses: () => G.clone(), mud: () => MUD.clone(), flags: () => flags.map(f => f.position.clone().add(V(-0.42 + 0.75, 0, 0))), slope: () => V(P.slope[0], 0, P.slope[1]) };
  L.start(CPS.includes(api.from) ? api.from : 'door');
  return L;
}

// =====================================================================
//  m17 · 水里的响声（十一）  11/8 19:30  霍金斯中学体育馆器材间
// =====================================================================
function levelM17(api) {
  const P = SP.m17, CPS = ['basin', 'tune', 'fall', 'plate'];
  const BAND = [0.56, 0.7];
  const W = { sat: false, knob: 0, inBandT: 0, tuned: false, lockT: 0, offT: 0, stepT: 0, vision: false, exitBy: null, phoneOk: false, steps: 0, drift: 0 };
  const B = { next: 'm18' }, beats = [];
  const L = mission(api, 'm17', CPS, B, beats, { cfg: { expoIn: 1.55, camIn: 1.8, walkSpeed: 1.3, runSpeed: 3.2 } });
  const S = L.S, au = L.au, state = api.state, keys = api.keys, cam = api.camera;
  const eleven = L.actor('eleven', { player: true, name: '十一' });
  const mike = L.actor('mike', { armDamp: 0.45, name: '麦克' });
  const nancy = L.actor('nancy', { name: '南希' });
  L.setPlayer(eleven); L.speakers = { '十一': eleven, '麦克': mike, '南希': nancy };
  const ER = armRig(eleven, 'r'), EL = armRig(eleven, 'l'), NR = armRig(nancy, 'r'), MR = armRig(mike, 'r');
  const glasses = makeGlasses(); L.scene.add(glasses);
  const BAS = V(P.basin[0], 0.15, P.basin[1]);
  const RIM = V(P.basin[0] - 0.02, 0.172, P.basin[1] - 0.36);                 // 盆沿（靠十一这边）
  const REFL = V(P.basin[0] + 0.04, 0.152, P.basin[1] + 0.1);                // 水里镜框的倒影
  // 倒影：一副压暗的镜框贴在水面上（眼镜在盆沿上时才有）
  const reflG = makeGlasses(); reflG.traverse(o => { if (o.material) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.55; o.material.depthWrite = false; } });
  reflG.position.copy(REFL); reflG.rotation.set(-Math.PI / 2, 0, 0.2); reflG.scale.set(1.15, 1.15, 1.15); reflG.userData.noBlock = true; L.scene.add(reflG);
  const SEAT = V(P.seat[0], 0, P.seat[1] - 0.12);
  // 拓印用的纸
  const rub = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.24), new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.95, transparent: true, opacity: 0 }));
  rub.position.set(P.panel[0], 1.92, 5.318); rub.rotation.y = Math.PI; rub.userData.noBlock = true; L.scene.add(rub);
  L.warmViews = views([[1.4, 2.0, 0.6, 3.5, 0.6, 2.6], [3.5, 1.2, 1.7, 3.5, 0.15, 2.7], [4.4, 1.5, 3.8, 5.6, 1.9, 5.3, 45], [40.2, -1.1, 3.6, 40, -0.8, -4.9], [39.5, 0.4, 2, 40, 0.2, -4.9],
    [2.2, 1.5, 3.2, 1.3, 2.5, 5.3], [5.0, 1.5, 1.2, 1.5, 1.2, 4.5], [3.4, 0.9, 1.5, 3.05, 0.1, 2.0, 50]]);

  // ---------------------------------------------------------------- 念力（左键按住 = 锁定 + 蓄力 / 持续；松开 = 推）
  const TK = { allowed: false, holding: false, target: null, cand: null, charge: 0, strain: 0, fatigue: 0, t: 0 };
  const objs = [...S.balls.map(m => ({ m, r: 0.12, v: V(), home: m.position.clone(), name: '篮球' })), { m: S.cone, r: 0.13, v: V(), home: S.cone.position.clone(), name: '锥桶', cone: true }];
  const PEOPLE = [[mike, '麦克', '他'], [nancy, '南希', '她']];
  const targets = [
    ...objs.map(o => ({ kind: 'obj', o, point: () => o.m.position })),
    ...PEOPLE.map(([a, name, ta]) => ({ kind: 'person', a, name, ta, point: () => a.head(V()).add(V(0, -0.35, 0)) })),
  ];
  const lifted = new Map();
  function tkPick() {
    const fwd = cam.getWorldDirection(_v1); let best = null, bs = 1e9;
    for (const t of targets) {
      const p = t.point(); if (p.distanceTo(eleven.head(_v2)) > 7) continue;
      const d = _v3.copy(p).sub(cam.position).normalize(), ang = Math.acos(clamp(d.dot(fwd), -1, 1));
      const sc = ang + (t.kind === 'person' ? 0.06 : 0);
      if (ang < (t.kind === 'person' ? 0.16 : 0.2) && sc < bs) { bs = sc; best = t; }
    }
    return best;
  }
  function tkPress() {
    if (!TK.allowed || !L.canMove || TK.holding) return;
    if (TK.fatigue > 0) { L.hintFlash('手还在抖 — 缓一缓再试', 1.8); return; }
    const t = TK.cand; if (!t) { L.hintFlash('准星里没有能推的东西 — 把准星对准它', 1.8); return; }
    TK.holding = true; TK.target = t; TK.charge = 0; TK.t = 0;
    if (eleven.motion) eleven.motion.setOverlay('tk_hold');
    au().ev.sting();
    if (t.kind === 'person') {
      const a = t.a; a.mounted = true; a.want = null; a.release(); a.play('fear', { hold: true });
      lifted.set(a, { y0: a.pos.y, t: 0 });
    } else { t.o.held = true; t.o.v.set(0, 0, 0); }
  }
  function tkRelease(forced) {
    if (!TK.holding) return;
    const t = TK.target, c = TK.charge;
    TK.holding = false; TK.target = null;
    if (eleven.motion) eleven.motion.setOverlay(null);
    if (forced) { au().ev.slip(); TK.fatigue = 2.4; L.hintFlash('撑不住了 — 松手缓一缓', 2.2); }
    else { au().ev.push(0.4 + c); L.shake = Math.max(L.shake, 0.03 + c * 0.04); eleven.play('push'); }
    if (t.kind === 'obj') { const o = t.o; o.held = false; if (!forced) o.v.copy(cam.getWorldDirection(_v1)).multiplyScalar(1.5 + c * 6).add(V(0, 0.6 + c, 0)); }
    TK.charge = 0;
  }
  function tkUpdate(dt) {
    TK.fatigue = Math.max(0, TK.fatigue - dt);
    TK.cand = TK.allowed && L.canMove && !TK.holding ? tkPick() : null;
    L.cross(TK.allowed && L.canMove, TK.holding || TK.cand ? 'lock' : '');
    if (TK.holding) {
      TK.t += dt; TK.charge = Math.min(1, TK.charge + dt * 0.75);
      if (TK.charge >= 1) TK.strain = Math.min(1, TK.strain + dt * 0.32);
      if (TK.strain >= 1) tkRelease(true);
      const t = TK.target;
      if (t && t.kind === 'obj') {
        const f = cam.getWorldDirection(_v1); f.y = 0; f.normalize();
        const tgt = _v2.set(eleven.pos.x + f.x * 1.6, 0.6 + TK.charge * 0.9 + Math.sin(L.t * 2.3) * 0.03, eleven.pos.z + f.z * 1.6);
        t.o.m.position.lerp(tgt, 1 - Math.exp(-dt * 3)); t.o.m.rotation.y += dt * 0.6;
      }
    } else TK.strain = Math.max(0, TK.strain - dt * 0.45);
    // 被举起来的人：越蓄越高，人吓得乱抓 → 一秒后就是任务失败（关键人物）
    for (const [a, s] of lifted) {
      s.t += dt;
      const up = TK.holding && TK.target && TK.target.a === a ? 0.35 + TK.charge * 0.6 : 0;
      a.root.position.y += ((s.y0 + up) - a.root.position.y) * Math.min(1, dt * 3);
      a.root.rotation.z = Math.sin(L.t * 2.2) * 0.08 * (up > 0 ? 1 : 0);
      if (s.t > 1.0 && !L.failing) { const p = PEOPLE.find(x => x[0] === a); L.fail(`你对${p[1]}用了念力 — ${p[2]}是这次找芭芭拉的关键人物`, L.cp); }
    }
    // 物件：重力、落地、撞墙反弹
    for (const o of objs) {
      if (o.held) continue;
      if (o.v.lengthSq() < 1e-5 && o.m.position.y <= o.r + 0.001) continue;
      o.v.y -= 9.8 * dt; o.m.position.addScaledVector(o.v, dt);
      const p = o.m.position;
      if (p.y < (o.cone ? 0.21 : o.r)) { p.y = o.cone ? 0.21 : o.r; if (Math.abs(o.v.y) > 1.2) au().ev.tap(Math.min(1, Math.abs(o.v.y) * 0.25)); o.v.y *= -0.45; o.v.x *= 0.82; o.v.z *= 0.82; if (Math.abs(o.v.y) < 0.4) o.v.y = 0; }
      for (const [ax, lo, hi] of [['x', 0.25, 6.3], ['z', 0.25, 5.25]]) { if (p[ax] < lo) { p[ax] = lo; o.v[ax] *= -0.5; au().ev.tap(0.5); } if (p[ax] > hi) { p[ax] = hi; o.v[ax] *= -0.5; au().ev.tap(0.5); } }
      if (p.y <= o.r + 0.001) { o.v.x *= Math.max(0, 1 - dt * 1.5); o.v.z *= Math.max(0, 1 - dt * 1.5); if (!o.cone) { o.m.rotation.x += o.v.z * dt / o.r; o.m.rotation.z -= o.v.x * dt / o.r; } }
    }
    const U = L.post.uniforms; if (U.uTK) U.uTK.value += ((TK.holding ? 0.25 + TK.charge * 0.35 : 0) - U.uTK.value) * Math.min(1, dt * 5);
    const sk = Math.max(TK.strain, W.tremble || 0);
    if (U.uStrain) U.uStrain.value += (sk - U.uStrain.value) * Math.min(1, dt * 4);
    L.uiEl.strain.style.opacity = (sk * 0.75).toFixed(2);
    if (sk > 0.45) L.shake = Math.max(L.shake, 0.012 + sk * 0.02);
  }
  L.onFail = () => { if (TK.holding) tkRelease(true); TK.allowed = false; W.fp = false; };
  B.onMouse = e => { if (e.button === 0 && TK.allowed) { tkPress(); return true; } return false; };
  B.onMouseUp = e => { if (e.button === 0) tkRelease(false); };

  // ---------------------------------------------------------------- 十一的视点（调频 / 盯水面）：齐眼高第一人称，鼠标看
  const eu = new THREE.Euler();
  const fpCam = (dt, camera, post) => {
    const h = eleven.head(V()); const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
    state.pitch = clamp(state.pitch, -1.45, 0.2); state.yaw = W.fpYaw0 + clamp(angWrap(state.yaw - W.fpYaw0), -0.9, 0.9);
    camera.position.set(h.x + fx * 0.14, h.y + 0.1, h.z + fz * 0.14);
    camera.up.set(0, 1, 0); camera.quaternion.setFromEuler(eu.set(state.pitch, state.yaw, 0, 'YXZ'));
    camera.fov += (2 * Math.atan(12 / 32) * 180 / Math.PI - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix();
    post.uniforms.uAperture.value = 0.25; post.uniforms.uFocus.value = 0.9;
    if (L.shake > 0) { const k = L.shake * L.shake * 4; camera.position.x += (Math.random() - 0.5) * k; camera.position.y += (Math.random() - 0.5) * k; }
    if (eleven.bones && eleven.bones.head) eleven.bones.head.scale.setScalar(0.001);
  };
  const fpOn = () => { L.mode = 'vf'; L.camMode = 'custom'; L.customCam = fpCam; W.fp = true; const h = eleven.head(V()); state.yaw = yawTo(h, REFL.x, REFL.z) + 0.25; W.fpYaw0 = yawTo(h, BAS.x, BAS.z); state.pitch = -0.85; };
  const fpOff = () => { W.fp = false; L.mode = 'walk'; if (eleven.bones && eleven.bones.head) eleven.bones.head.scale.setScalar(1); };
  const sitDown = () => { eleven.place(SEAT.x, SEAT.z, 0); eleven.hold('sit', { instant: true }); W.sat = true; };
  const glassesTo = where => {
    for (const a of [eleven, nancy]) fromHand(a, glasses, L.scene);
    glasses.visible = true;
    if (where === 'rim') { glasses.position.copy(RIM); glasses.rotation.set(-Math.PI / 2 + 0.1, 0, 0.2); }
    else if (where === 'eleven') toHand(eleven, 'l', glasses, V(0, 0.03, 0.05), L.scene);
    else if (where === 'nancy') toHand(nancy, 'r', glasses, V(0, 0.02, 0.05), L.scene);
  };
  const knobSet = v => { W.knob = clamp(v, 0, 1); S.knob.rotation.z = -W.knob * 4.2; };

  B.setup = cp => {
    const i = CPS.indexOf(cp);
    for (const a of [eleven, mike, nancy]) { a.release(); a.show(true); a.mounted = false; a.root.rotation.z = 0; }
    lifted.clear(); TK.holding = false; TK.target = null; TK.charge = 0; TK.strain = 0; TK.fatigue = 0; TK.allowed = false;
    for (const o of objs) { o.m.position.copy(o.home); o.v.set(0, 0, 0); o.held = false; o.m.rotation.set(0, 0, 0); }
    L.unreachAll(); fpOff(); W.tremble = 0; W.vision = false; S.vision.visible = false; S.visionLamp.I = 0;
    W.knob = 0; knobSet(0); W.tuned = false; W.lockT = 0; W.offT = 0; W.inBandT = 0; W.exitBy = null; W.phoneOk = false; W.sat = false;
    S.lintel.I = 2.4; S.lintel.lensE = 4; S.ceilLamp.I = 3.2; S.ceilLamp.lensE = 4;
    rub.material.opacity = i >= 4 ? 0.85 : 0;
    au().fade('hum', 0.18, 0.5);
    mike.place(P.mike[0], P.mike[1], 0.6); nancy.place(P.nancy[0], P.nancy[1], -2.2);
    state.pitch = -0.25; state.yaw = Math.PI;
    if (i === 0) { sitDown(); glassesTo('nancy'); }
    if (i === 1 || i === 2) { sitDown(); glassesTo('rim'); }
    if (i === 3) { eleven.place(3.0, 2.0, 0.4); glassesTo('rim'); state.yaw = -2.6; }
  };

  // ---- 1【混合】能停在什么时候：眼镜交到十一掌心、收音机放在右手边（可检视回路牌 / 导管，可用念力）
  beats.push(async () => {
    L.phase = 'm17-1';
    await L.cine(async () => {
      L.card('第四幕 · 颠倒世界', '水里的响声', '霍金斯中学体育馆器材间 · 1983 年 11 月 8 日 19:30');
      await L.shot({ pos: V(1.2, 2.1, 0.55), pos2: V(1.7, 1.55, 0.9), look: V(3.5, 0.5, 2.6), mm: 30, mm2: 35, dur: 4.0, ap: 0.12 });
      L.cardOff();
      // 南希把眼镜从手帕里拿出来，搁到十一张开的掌心
      await L.go(nancy, 4.05, 1.65, 1.0, 2); nancy.face(eleven.pos.x, eleven.pos.z);
      L.reach(EL, () => eleven.pos.clone().add(V(0.05, 0.62, 0.32)), () => eleven.pos.clone().add(V(0.4, 0.4, 0)));
      L.reach(NR, () => eleven.pos.clone().add(V(0.07, 0.66, 0.32)), () => nancy.pos.clone().add(V(0.3, 0.7, 0.3)));
      await L.shot({ pos: () => eleven.pos.clone().add(V(-0.75, 1.05, 0.95)), look: () => eleven.pos.clone().add(V(0.05, 0.62, 0.3)), mm: 45, dur: 1.8, ap: 0.6 });
      glassesTo('eleven'); L.unreach(NR);
      await L.shot({ pos: () => eleven.pos.clone().add(V(-1.4, 1.25, 1.6)), look: L.head(nancy), mm: 40, dur: 0.1, ap: 0.3 });
      await L.say('南希', '她叫芭芭拉。有人叫她芭布，她也会回头。');
      await L.shot({ pos: L.ovs(nancy, eleven, 0.5, 0.3, 0.02), look: L.head(eleven), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('十一', '听见名字就能找得近一点。听到什么，我会告诉你。');
      // 麦克把收音机放在十一够得着的右侧，先用手指点旋钮的关闭位置
      await L.go(mike, 2.55, 1.55, 1.0, 2); mike.face(P.radio[0], P.radio[1]);
      L.reach(MR, () => S.knob.getWorldPosition(V()).add(V(0, 0.02, 0.02)), () => mike.pos.clone().add(V(0.3, 0.6, -0.3)));
      await L.shot({ pos: V(P.radio[0] - 0.35, 0.65, P.radio[1] + 0.55), look: () => S.knob.getWorldPosition(V()), mm: 55, dur: 1.6, ap: 0.7, focus: 0.65 });
      await L.say('麦克', '要出来，拧回这里。你说停，我就把它关掉。');
      L.unreach(MR); L.unreach(EL);
      glassesTo('rim');
      await L.wait(0.3);
    });
    // 可检视：墙上的旧回路牌、震动很轻的导管；可以用念力（对准球 / 锥桶按住左键）
    eleven.release(); eleven.play('stand_up'); W.sat = false;
    await L.wait(1.2);
    eleven.place(3.0, 1.45, -0.6);
    L.handsFree(); TK.allowed = true; state.yaw = Math.PI - 0.4; state.pitch = -0.15;
    L.objective('可以先看看墙上的旧回路牌和导管<br><span style="font-size:12px;color:#9fb0aa">准备好了，回到盆前坐下（E）</span>');
    L.hintFlash('左键按住 = 念力（对准篮球、锥桶）· 松开推出去', 5);
    let go = false;
    L.addInteract({ pos: V(P.panel[0], 1.6, 5.2), r: 1.8, cone: 1.2, label: '看墙上的回路牌', use: () => { au().ev.papers(); L.toast('旧回路牌：体育馆旧检修回路 ↔ B3'); } });
    L.addInteract({ pos: V(P.panel[0] + 0.2, 2.2, 5.3), r: 1.6, cone: 1.0, label: '摸一下导管', use: () => { L.shake = Math.max(L.shake, 0.03); au().ev.creak(0.8); L.toast('导管里有很轻的震动'); } });
    L.addInteract({ pos: V(P.basin[0], 0.4, P.basin[1]), r: 1.7, cone: 1.3, label: '坐到静水前', use: () => { go = true; } });
    L.mark(V(P.basin[0], 0.9, P.basin[1]));
    await L.until(() => go);
    L.clearInteract(); L.mark(null); L.objective(''); TK.allowed = false; if (TK.holding) tkRelease(true);
    L.canMove = false;
    await L.go(eleven, SEAT.x, SEAT.z - 0.25, 1.0, 3);
    sitDown(); await L.wait(0.6);
  });

  // ---- 2【可玩】对准一个声音：调出均匀的白噪，把视线锁在水中镜框的倒影上
  beats.push(async () => {
    L.phase = 'm17-2';
    W.tuned = false; W.lockT = 0; W.offT = 0; W.inBandT = 0; W.drift = 0;
    // 俯拍旋钮，切十一视点
    await L.cine(async () => {
      await L.shot({ pos: V(P.radio[0] + 0.12, 0.62, P.radio[1] + 0.18), look: () => S.knob.getWorldPosition(V()), mm: 50, dur: 1.4, ap: 0.6, focus: 0.45 });
    });
    L.canMove = false; fpOn();
    L.objective('慢慢调出均匀的白噪<br><span style="font-size:12px;color:#9fb0aa">A / D 拧旋钮 · E 让麦克关掉</span>');
    let reset = false;
    W.onE = () => { if (W.knob > 0.02) { reset = true; } };
    const t0 = L.t;
    // 2a：调频
    await L.until(() => {
      if (reset) { reset = false; knobSet(0); W.inBandT = 0; au().ev.lockClick(); L.toast('麦克把收音机关了 — 重新调频'); }
      return W.inBandT > 1.6;
    });
    W.tuned = true; L.toast('白噪均匀了');
    L.objective('把视线锁在水里镜框的倒影上<br><span style="font-size:12px;color:#9fb0aa">鼠标看 · 准星对准倒影别动 · 旋钮别跑偏（A / D）</span>');
    const t1 = L.t;
    // 2b：盯住倒影 —— 附近的脚步声逐层淡下去
    await L.until(() => {
      if (reset) { reset = false; if (!W.resetting) { W.resetting = true; knobSet(0); W.tuned = false; W.lockT = 0; au().ev.lockClick(); L.toast('麦克把收音机关了 — 回到盆前重新调频'); setTimeout(() => { W.resetting = false; if (L.active && !L.failing) L.restartFrom('tune'); }, 0); } return false; }
      const on = L.looking(REFL, Math.cos(0.08), 3);
      W.lockT = on && inBand() ? W.lockT + 1 / 60 : Math.max(0, W.lockT - 1 / 120);
      W.drift = 1;
      if (!inBand()) { W.offT += 1 / 60; if (W.offT > 2.5) L.fail('偏离了白噪 — 信号丢了', 'tune'); } else W.offT = 0;
      if (L.t - t1 > 32) L.fail('盯着水面太久 — 十一撑不住了，信号断了', 'tune');
      return W.lockT > 3.2;
    });
    W.drift = 0;
    // 远处传来一声镜片碰水泥的脆响；墙头旧灯和盆内灯影交错一拍；器材间淡成泳池砖墙的倒影
    au().ev.clang(0.25); au().ev.snap();
    S.lintel.I = 0.3; S.ceilLamp.I = 0.6; await L.wait(0.18); S.lintel.I = 2.4; S.ceilLamp.I = 3.2; await L.wait(0.12); S.lintel.I = 0.2;
    L.meter(false); L.cross(false); L.objective('');
    L.fade(true, 700); await L.wait(0.8);
    enterVision();
    await L.cine(async () => {
      L.fade(false, 900);
      await L.shot({ pos: V(P.vision[0] + 0.3, 0.6, P.vision[1] + 3.6), look: V(P.vision[0], -0.3, P.vision[1] - 4.9), mm: 30, dur: 2.0, ap: 0.12 });
      await L.say('十一', '芭芭拉。你能听见吗？');
      await L.say('南希（器材间，远）', '她听不清的时候，会抬左手。');
    });
  });
  const inBand = () => W.knob >= BAND[0] && W.knob <= BAND[1];
  function enterVision() { W.vision = true; S.vision.visible = true; S.visionLamp.I = 0.9; S.visionHand.material.opacity = 0; S.visionHand.position.y = 0.6; S.visionGlint.material.emissiveIntensity = 0; au().fade('hum', 0.02, 0.5); }
  function leaveVision() { W.vision = false; S.vision.visible = false; S.visionLamp.I = 0; }
  // 坠落的那一段残响（第二次重放时一模一样）
  async function replay(withCam) {
    for (let k = 0; k < 4; k++) { au().ev.step(false, 0.5 - k * 0.1); await L.wait(0.42); }
    if (withCam) {
      // 对面空泳池：一道手影擦着池砖急往下沉，左侧掠过红镜框的反光，紧接一声坠水
      await L.tween(1.1, k => { S.visionHand.material.opacity = 0.75 * Math.min(1, k * 3); S.visionHand.position.y = lerp(0.6, -1.25, k); S.visionGlint.material.emissiveIntensity = k > 0.5 ? 2.5 * (1 - k) * 2 : k * 4; });
    } else await L.wait(1.1);
    au().ev.thud(); au().ev.drag(); L.shake = Math.max(L.shake, 0.05);
  }

  // ---- 3【混合】坠落：水平机位贴着暗色水面 → 声音被切断 → 交还旋钮，退出感知 → 第二次重放
  beats.push(async () => {
    L.phase = 'm17-3';
    if (!W.vision) { enterVision(); }
    await L.cine(async () => {
      await L.shot({ pos: V(P.vision[0] + 0.2, -1.22, P.vision[1] + 3.8), look: V(P.vision[0] - 0.2, -0.6, P.vision[1] - 4.9), mm: 32, dur: 0.1, ap: 0.1 });
      await replay(true);
      // 各层声音同时被切断
      au().stopAll(); S.visionLamp.I = 0;
      await L.wait(0.7);
      leaveVision();
    });
    // 十一眼前仍是原本的盆沿，手颤时交还旋钮操作
    L.canMove = false; fpOn(); W.tremble = 0.7; knobSet(Math.max(W.knob, 0.62));
    L.objective('退出感知<br><span style="font-size:12px;color:#9fb0aa">A 把旋钮拧回关 · 或 E 示意麦克切断白噪</span>');
    W.exitBy = null;
    W.onE = () => { if (!W.exitBy) W.exitBy = 'mike'; };
    const t0 = L.t;
    await L.until(() => {
      if (W.knob < 0.06 && !W.exitBy) W.exitBy = 'knob';
      if (!W.exitBy && L.t - t0 > 9) L.fail('在信号里待得太久，十一撑不住了 — 信号断了', 'fall');
      return !!W.exitBy;
    });
    L.meter(false); L.objective('');
    if (W.exitBy === 'mike') { mike.face(P.radio[0], P.radio[1]); L.reach(MR, () => S.knob.getWorldPosition(V()), () => mike.pos.clone().add(V(0.3, 0.6, -0.3))); }
    knobSet(0); au().ev.lockClick(); W.tremble = 0.2;
    await L.wait(0.5); L.unreach(MR);
    fpOff(); eleven.hold('sit', { instant: true });
    au().fade('hum', 0.18, 0.8);
    await L.cine(async () => {
      // 光影随声音断开，盆里只有眼镜的影子
      await L.shot({ pos: V(P.basin[0] + 0.45, 0.85, P.basin[1] - 0.55), look: BAS, mm: 45, dur: 1.4, ap: 0.5 });
      await L.shot({ pos: L.ovs(mike, eleven, 0.5, 0.3, 0.0), look: L.head(eleven), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('十一', '泳池还在。她往下掉……后来什么也听不见。');
      // 十一按刚才的位置把眼镜压回盆沿；桌边指针还在向前走，水里的脚步却从头重来
      L.reach(ER, () => RIM.clone().add(V(0.02, 0.03, 0)), () => eleven.pos.clone().add(V(0.4, 0.4, 0)));
      await L.shot({ pos: V(P.basin[0] - 0.5, 0.75, P.basin[1] - 0.7), look: RIM, mm: 55, dur: 1.2, ap: 0.6 });
      L.unreach(ER);
      W.clockRun = true;
      await L.shot({ pos: V(0.9, 1.6, 2.2), look: () => S.clock ? S.clock.position.clone() : V(0.1, 2.0, 2.6), mm: 55, dur: 1.4, ap: 0.4 });
      await L.shot({ pos: V(P.basin[0] + 0.3, 0.7, P.basin[1] - 0.75), look: BAS, mm: 45, dur: 0.1, ap: 0.5 });
      await replay(false);
      await L.shot({ pos: L.ovs(nancy, eleven, 0.5, 0.3, 0.02), look: L.head(eleven), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('十一', '又从同一个地方开始了。那是她当时留下的声音。');
      await L.shot({ pos: L.ovs(eleven, nancy, 0.5, 0.3, 0.04), look: L.head(nancy), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('南希', '她死了吗？');
      await L.shot({ pos: L.ovs(nancy, eleven, 0.5, 0.3, 0.02), look: L.head(eleven), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('十一', '我不知道。信号断了。');
    });
    W.tremble = 0; W.clockRun = false;
  });

  // ---- 4【演出】另一端在哪儿：灭下去的灯从门楣移向检修柜，麦克拓下牌上的编号；十一把眼镜还给南希
  beats.push(async () => {
    L.phase = 'm17-4';
    await L.cine(async () => {
      if (W.sat) { eleven.release(); eleven.play('stand_up'); await L.wait(1.1); eleven.place(3.0, 2.0, 0.4); W.sat = false; }
      // 摄像机跟着一道灭下去的灯从门楣向检修柜缓缓下移
      S.lintel.I = 0.15; S.lintel.lensE = 0.2; au().ev.creak(1.2);
      await L.shot({ pos: V(3.2, 1.55, 3.0), pos2: V(4.3, 1.5, 3.9), look: V(1.3, 2.62, 5.3), look2: V(P.panel[0], 1.9, 5.3), mm: 35, mm2: 45, dur: 3.2, ap: 0.2 });
      await L.go(mike, P.panel[0] - 0.25, 4.55, 1.2, 3); mike.faceYaw(0);
      // 他把纸压在牌上，用铅笔拓出编号
      L.reach(MR, () => V(P.panel[0] - 0.05, 1.92, 5.26), () => mike.pos.clone().add(V(0.4, 0.6, -0.2)));
      await L.shot({ pos: V(P.panel[0] - 0.55, 1.75, 4.55), look: V(P.panel[0], 1.92, 5.33), mm: 50, dur: 1.2, ap: 0.5, subject: [rub, S.plate] });
      au().ev.scrape(0.5);
      await L.tween(1.4, k => { rub.material.opacity = 0.85 * k; });
      L.unreach(MR);
      mike.face(eleven.pos.x, eleven.pos.z);
      await L.shot({ pos: L.ovs(eleven, mike, 0.5, 0.32, 0.08), look: L.head(mike), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('麦克', '刚才只有声和光过来了。上面写着 B3，十一和我在排水渠也看见过。');
      // 十一擦干手，把眼镜还给南希；体育馆灯重新稳定
      await L.go(nancy, 3.65, 2.05, 1.0, 2); nancy.face(eleven.pos.x, eleven.pos.z); eleven.face(nancy.pos.x, nancy.pos.z);
      glassesTo('eleven');
      L.reach(EL, () => eleven.head(V()).lerp(nancy.head(V()), 0.5).add(V(0, -0.45, 0)), () => eleven.pos.clone().add(V(-0.3, 0.5, 0)));
      L.reach(NR, () => eleven.head(V()).lerp(nancy.head(V()), 0.5).add(V(0.02, -0.43, 0)), () => nancy.pos.clone().add(V(0.3, 0.6, 0)));
      await L.shot({ pos: () => eleven.head(V()).lerp(nancy.head(V()), 0.5).add(V(0.8, -0.2, -0.6)), look: () => eleven.head(V()).lerp(nancy.head(V()), 0.5).add(V(0, -0.4, 0)), mm: 45, dur: 1.4, ap: 0.4 });
      glassesTo('nancy'); L.unreach(EL); L.unreach(NR);
      S.lintel.I = 2.4; S.lintel.lensE = 4;
      await L.shot({ pos: L.ovs(eleven, nancy, 0.5, 0.3, 0.04), look: L.head(nancy), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('南希', '把编号给霍普。我要留着眼镜，等有人能拿着它认出她。');
      await L.shot({ pos: L.ovs(nancy, eleven, 0.5, 0.3, 0.02), look: L.head(eleven), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('十一', '你给我的时候，我听得更清楚。你拿回去。');
    });
    // 主角留在体育馆：编号由麦克打电话交给霍普（可用念力）
    L.handsFree(); TK.allowed = true;
    L.go(mike, P.door[0] + 0.3, 4.4, 1.2).catch(() => {});
    L.objective('跟麦克到门口 — 把回路编号打电话交给霍普');
    L.mark(o => o.copy(mike.pos).setY(mike.pos.y + 1.75));
    L.addInteract({ pos: o => o.copy(mike.pos).setY(1.1), r: 1.8, cone: 1.2, label: '让麦克打电话给霍普', use: () => { W.phoneOk = true; } });
    await L.until(() => W.phoneOk);
    L.clearInteract(); L.mark(null); L.objective(''); TK.allowed = false; if (TK.holding) tkRelease(true);
    L.canMove = false;
    au().ev.phonePick();
    L.sayBg('', '麦克在体育馆门口的公话里，把旧回路的编号报给了霍普。');
    await L.wait(2.6);
    L.fade(true, 1400); await L.wait(1.6);
  });

  B.onKey = e => {
    if (W.fp && e.code === 'KeyE' && !e.repeat) { if (W.onE) W.onE(); return true; }
    return false;
  };
  B.update = dt => {
    tkUpdate(dt);
    // 旋钮：A / D 拧（第一人称段），盯水面时会慢慢跑偏
    if (W.fp && L.phase !== 'm17-1') {
      const d = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
      if (d) knobSet(W.knob + d * dt * 0.32);
      if (W.drift && W.tuned) { W.driftV = (W.driftV || 0) + (Math.random() - 0.5) * dt * 0.5; W.driftV = clamp(W.driftV, -0.06, 0.06); knobSet(W.knob + W.driftV * dt); }
      W.inBandT = inBand() ? W.inBandT + dt : 0;
      L.meter(true, W.tuned ? '白噪（别让它跑偏）' : '白噪 — A / D 拧旋钮', W.knob, BAND, W.tuned ? W.lockT / 3.2 : null);
      L.cross(W.tuned, W.tuned && L.looking(REFL, Math.cos(0.08), 3) ? 'lock' : '');
      // 白噪：在频带里是均匀的沙沙声，跑偏时夹着噼啪
      W.stepT -= dt;
      if (W.knob > 0.04 && W.stepT <= 0) { W.stepT = 0.5; au().ev.static_(0.6); if (!inBand()) au().ev.snap(); }
    }
    // 残响里的水面 / 手颤
    if (W.vision) S.visionWater.position.y = -1.4 + Math.sin(L.t * 1.3) * 0.004;
    if (W.clockRun && S.clockHand) S.clockHand.rotation.z -= dt * 0.9;
    // 被拽起来的眼镜随盆里灯影
    if (L.phase === 'm17-2' && W.tuned) S.basinWater.material.opacity = 0.8 + Math.sin(L.t * 5) * 0.04;
  };
  B.debug = () => ({ W: { knob: +W.knob.toFixed(2), tuned: W.tuned, lockT: +W.lockT.toFixed(2), exitBy: W.exitBy, fp: !!W.fp, vision: W.vision }, TK: { allowed: TK.allowed, holding: TK.holding, cand: TK.cand && (TK.cand.name || TK.cand.o && TK.cand.o.name), strain: +TK.strain.toFixed(2) },
    eleven: eleven.pos.toArray().map(v => +v.toFixed(2)) });
  L.testPts = { refl: () => REFL.clone(), basin: () => BAS.clone(), panel: () => V(P.panel[0], 0, 4.6), ball: () => S.balls[0].position.clone(), mike: () => mike.pos.clone(), nancy: () => nancy.pos.clone() };
  L.tkTest = { press: tkPress, release: tkRelease, TK };
  L.start(CPS.includes(api.from) ? api.from : 'basin');
  return L;
}

// 车（makePoliceCar）里的人：驾驶座的世界坐标、把驾驶侧车窗摇下（藏掉车窗玻璃）
function carSeat(car) { car.updateMatrixWorld(true); return car.localToWorld((car.userData.seatL || V(-0.42, 0.62, -0.05)).clone()); }
function carWindow(car, open) {
  const u = car.userData; if (!u._win) { u._win = u.winL ? [...u.winL] : []; if (!u.winL) car.traverse(o => { if (o.isMesh && o.geometry && o.geometry.parameters && Math.abs(o.position.x + 0.955) < 0.02 && o.geometry.parameters.depth > 2) u._win.push(o); }); if (u.door) u.door.traverse(o => { if (o.isMesh && o.position.y > 1.3) u._win.push(o); }); }
  for (const m of u._win) m.visible = !open;
}

// =====================================================================
//  m18 · 他们说是威尔（霍普）  11/8 20:00  霍金斯采石场封锁线
// =====================================================================
function levelM18(api) {
  const P = SP.m18, CPS = ['car', 'stretcher', 'plan', 'mike'];
  const W = { radio: false, cover: false, form: false, notes: {}, copy: false, inCar: false, mediaT: 0, warnT: 0, step: 0 };
  const B = { next: 'm19' }, beats = [];
  const L = mission(api, 'm18', CPS, B, beats, { cfg: { expoOut: 2.9, fillOut: 0.45, camOut: 2.7, walkSpeed: 1.45 } });
  const S = L.S, au = L.au, state = api.state;
  const hopper = L.actor('hopper', { player: true, name: '霍普' });
  const clerk = L.actor('carla', { name: '记录员' });
  const carA = L.actor('claudia', { name: '救援队员' }), carB = L.actor('eric', { name: '救援队员' });
  const reporter = L.actor('carla', { name: '记者' });
  const mike = L.actor('mike', { armDamp: 0.45, name: '麦克' });
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '记录员': clerk, '麦克': mike };
  const tint = (a, k, c) => { if (a.model) a.model.traverse(o => { if (o.isMesh && o.material) { o.material.color.multiplyScalar(k); if (c) o.material.color.multiply(new THREE.Color(c)); } }); };
  tint(carB, 0.55, 0xffc890); tint(reporter, 0.7);
  const HR = armRig(hopper, 'r'), CR = armRig(clerk, 'r'), MR = armRig(mike, 'r');
  const car = S.car, CAR_DOOR = V(-1.45, 0, 0.35);
  // 车边的工作灯（让上下车、侧窗这几镜看得见人）
  S.outdoorFix.push({ pos: V(-2.6, 2.6, 1.6), color: 0xd8e0f0, I: 1.4, power: 1, r: 0.06, angle: 1.1, spotUp: 0.02, lens: null });
  // 收件单背面已经打上的拜尔斯姓氏
  const backT = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 320; const g = c.getContext('2d'); g.fillStyle = '#efe9d8'; g.fillRect(0, 0, 256, 320);
    g.fillStyle = '#20201c'; g.font = 'bold 30px "Courier New"'; g.fillText('BYERS, W.', 30, 150); g.font = '15px "Courier New"'; g.fillText('(typed)', 30, 180); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const formBack = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.28), new THREE.MeshStandardMaterial({ map: backT, roughness: 0.9 }));
  formBack.position.copy(S.formSheet.position).add(V(0.26, 0.002, 0)); formBack.rotation.set(-Math.PI / 2, 0, -0.08); formBack.visible = false; L.scene.add(formBack);
  const ST0 = V(P.stretch0[0], S.groundY(...P.stretch0) + 0.8, P.stretch0[1]), ST1 = V(P.stretch1[0], 0.8, P.stretch1[1]);
  const REP = V(-4.8, 0, -3.6);
  L.warmViews = views([[0.05, 1.7, 1.75, 0.05, 1.24, 0.95, 45], [-2.6, 1.7, 2.0, 0, 1.2, 0], [5.0, 1.8, -4.2, 7.2, -1.5, -17.5], [6.6, 1.5, -7.0, 6.0, 0.9, -8.35, 45], [5.6, 1.4, -6.4, 6.15, 0.8, -7.4, 50],
    [9.2, 1.5, -6.2, 9.6, 1.3, -7.0, 45], [0.1, 1.55, -0.45, -1.6, 1.4, 0.1, 40], [-4, 1.6, -1, -4.8, 1.3, -3.6]]);

  const placeStretcher = (p, ry = 0) => { S.stretcher.position.copy(p); S.stretcher.rotation.set(0, ry, 0); };
  const seatHopper = on => {
    W.inCar = on;
    if (on) { const s = carSeat(car); hopper.place(s.x, s.z, car.rotation.y); hopper.root.position.y = s.y - 0.48; hopper.mounted = true; hopper.hold('drive', { instant: true }); }
    else { hopper.mounted = false; hopper.release(); hopper.place(CAR_DOOR.x, CAR_DOOR.z, -Math.PI / 2 - 0.4); }
  };
  B.setup = cp => {
    const i = CPS.indexOf(cp);
    for (const a of [hopper, clerk, carA, carB, reporter, mike]) { a.release(); a.show(true); a.mounted = false; }
    L.unreachAll(); carWindow(car, false); if (car.userData.door) car.userData.door.rotation.y = 0;
    W.radio = i >= 1; W.cover = i >= 2; W.form = i >= 2; W.notes = i >= 3 ? { a: 1, b: 1, c: 1 } : {}; W.copy = i >= 3; W.mediaT = 0;
    S.cover.scale.set(1, 1, 1); S.cover.position.set(0, 0.16, 0); formBack.visible = false; S.formSheet.visible = true;
    clerk.place(P.desk[0] + 0.15, P.desk[1] - 0.75, 0);
    reporter.place(P.reporters[0][0], P.reporters[0][1], 2.4);
    if (i < 1) { placeStretcher(ST0, 0.25); carA.place(P.stretch0[0] - 0.1, P.stretch0[1] + 1.25, Math.PI); carB.place(P.stretch0[0] + 0.1, P.stretch0[1] - 1.25, Math.PI); }
    else { placeStretcher(ST1, Math.PI / 2); carA.show(false); carB.show(false); }
    mike.show(i >= 3); mike.place(-3.5, -3.0, 0);
    state.pitch = -0.1;
    if (i === 0) seatHopper(true);
    else seatHopper(false);
    if (i === 1) { hopper.place(5.4, -6.4, Math.PI); state.yaw = 0; }
    if (i === 2) { hopper.place(6.6, -6.6, Math.PI / 2); state.yaw = -Math.PI / 2; }
    if (i === 3) { hopper.place(5.8, -5.2, -2.6); state.yaw = 0.9; }
  };
  // 媒体：靠近会被围着追问，停太久 = 本子被看到
  const mediaWatch = () => {
    if (!L.canMove || L.failing || W.inCar) { W.mediaT = 0; return; }
    const d = Math.hypot(hopper.pos.x - REP.x, hopper.pos.z - REP.z);
    if (d < 2.8) {
      W.mediaT += 1 / 60;
      if (L.t - W.warnT > 4) { W.warnT = L.t; L.sayBg('', '记者围了上来，闪光灯一下接一下：“警长！是不是拜尔斯家的孩子？”'); L.hintFlash('离记者远一点 — 沿封锁线回到记录桌', 2.6); }
      S.flash.I = Math.random() < 0.06 ? 9 : S.flash.I * 0.8;
      if (W.mediaT > 3.2) L.fail('在记者跟前停得太久 — 本子里的编号被记者看到了', L.cp);
    } else { W.mediaT = Math.max(0, W.mediaT - 1 / 30); S.flash.I *= 0.8; }
  };

  // ---- 1【可玩】两份消息：台面特写 → 摘下话筒确认 → 下车走向封锁线
  beats.push(async () => {
    L.phase = 'm18-1';
    au().fade('rain', 0.5, 2); au().fade('wind', 0.12, 2);
    await L.cine(async () => {
      L.card('第四幕 · 颠倒世界', '他们说是威尔', '霍金斯采石场封锁线 · 1983 年 11 月 8 日 20:00');
      // 警车台面特写：左侧压着排水图，右侧是调度刚抄下的体育馆旧回路编号
      await L.shot({ pos: V(-0.25, 1.75, 1.85), pos2: V(0.05, 1.62, 1.6), look: V(-0.15, 1.24, 0.95), look2: V(0.25, 1.24, 0.95), mm: 45, mm2: 50, dur: 4.0, ap: 0.4, focus: 0.75, subject: S.dash.children });
      L.cardOff();
    });
    L.canMove = false;
    L.objective('摘下话筒确认（E）');
    W.waitE = 'radio';
    await L.until(() => W.radio);
    W.waitE = null; L.objective('');
    au().ev.radio(); hopper.play('radio');
    await L.cine(async () => {
      await L.shot({ pos: V(-2.4, 1.6, 1.9), look: L.head(hopper), mm: 50, dur: 0.1, ap: 0.4 });
      await L.say('霍普', '调度，谁向报社确认的身份？');
      au().ev.radio();
      await L.say('调度', '县里还在等家属。报社说他们收到一份军方联络室抄送的通告，已经写了名字。');
      au().ev.radioEnd();
      // 从车内交还操控
      au().ev.carDoor(true); if (car.userData.door) await L.tween(0.6, k => { car.userData.door.rotation.y = (car.userData.doorSign || -1) * k * 1.0; });
      seatHopper(false);
      await L.shot({ pos: V(-3.1, 1.7, 2.4), look: L.head(hopper), mm: 35, dur: 0.9, ap: 0.2 });
      au().ev.carDoor(false); if (car.userData.door) car.userData.door.rotation.y = 0;
    });
    L.handsFree(); state.yaw = yawTo(hopper.pos, 6.0, -6);
    L.objective('走向封锁线边一字排开的车灯');
    L.mark(V(6.0, 1.6, -5.6));
    let said = false;
    await L.until(() => {
      mediaWatch();
      if (!said && hopper.pos.z < -2) { said = true; L.sayBg('', '坡顶上，镇里的记者在说找到了威尔的尸体；本地救援队还站在那儿，等着把它抬上来。'); }
      return hopper.pos.z < -5.3 && hopper.pos.x > 4.4 && hopper.pos.x < 7.6;
    });
    L.mark(null); L.objective('');
  });

  // ---- 2【混合】碰一下表格：担架抬上坡顶 → 掀塑料罩（采石场 01）→ 收件单「身份核实」空白、背面已打上拜尔斯
  beats.push(async () => {
    L.phase = 'm18-2';
    if (!carA.vis || S.stretcher.position.distanceTo(ST1) > 0.5) {
      carA.show(true); carB.show(true);
      await L.cine(async () => {
        // 相机跟着湿透的担架抬向坡顶，在记录员桌边停住
        const path = [ST0, V(6.9, S.groundY(6.9, -13.5) + 0.8, -13.5), V(6.3, 0.8, -10.2), ST1];
        const legs = [];
        for (let k = 0; k < path.length - 1; k++) legs.push([path[k], path[k + 1]]);
        L.shot({ pos: V(5.0, 1.9, -5.6), pos2: V(4.7, 1.6, -6.0), look: () => S.stretcher.position.clone(), mm: 40, mm2: 35, dur: 6.5, ap: 0.15, subject: S.stretcher.children }).catch(() => {});
        let t = 0;
        await L.tween(6.0, k => {
          const f = k * legs.length, n = Math.min(legs.length - 1, Math.floor(f)), u = f - n, [a, b] = legs[n];
          const p = a.clone().lerp(b, u); const dir = b.clone().sub(a).setY(0).normalize();
          placeStretcher(p, Math.atan2(dir.x, dir.z));
          carA.place(p.x + dir.x * 1.2, p.z + dir.z * 1.2, Math.atan2(dir.x, dir.z)); carB.place(p.x - dir.x * 1.2, p.z - dir.z * 1.2, Math.atan2(dir.x, dir.z));
          carA.speed = carB.speed = 1.1;
          t = k;
        }, x => x);
        placeStretcher(ST1, Math.PI / 2); au().ev.clang(0.3);
        carA.walkTo(9.0, -11.0, 1.2).then(() => carA.show(false)).catch(() => {}); carB.walkTo(3.6, -12.0, 1.2).then(() => carB.show(false)).catch(() => {});
      });
    }
    L.handsFree();
    L.objective('掀起担架上的塑料罩');
    L.mark(ST1.clone().add(V(0, 0.6, 0)));
    L.addInteract({ pos: ST1, r: 1.7, cone: 1.2, label: '掀起塑料罩', on: () => !W.cover, use: () => { W.cover = true; } });
    await L.until(() => { mediaWatch(); return W.cover; });
    L.clearInteract(); L.mark(null);
    await L.cine(async () => {
      au().ev.drag(); hopper.face(ST1.x, ST1.z);
      await L.tween(0.8, k => { S.cover.position.set(0, 0.16 + k * 0.12, -k * 0.45); S.cover.scale.set(1, 1 - k * 0.3, 1); });
      const tag = S.stretcher.localToWorld(V(0.31, 0.05, 0.6));
      await L.shot({ pos: tag.clone().add(V(0.0, 0.35, 0.42)), look: tag, mm: 55, dur: 2.0, ap: 0.6, focus: 0.5, subject: S.stretcher.children });
      L.toast('登记号：采石场 01');
    });
    L.handsFree();
    L.objective('看记录员桌上的收件单');
    L.mark(S.formSheet.position.clone().add(V(0, 0.45, 0)));
    L.addInteract({ pos: S.formSheet.position.clone(), r: 1.6, cone: 1.2, label: '看收件单', on: () => !W.form, use: () => { W.form = true; } });
    await L.until(() => { mediaWatch(); return W.form; });
    L.clearInteract(); L.mark(null); L.objective('');
    await L.cine(async () => {
      const f = S.formSheet.position;
      await L.shot({ pos: f.clone().add(V(-0.05, 0.42, 0.3)), look: f, mm: 50, dur: 1.8, ap: 0.5, focus: 0.5 });
      L.toast('收件单：「身份核实」一栏空白');
      au().ev.papers(); formBack.visible = true;
      await L.shot({ pos: f.clone().add(V(0.22, 0.42, 0.3)), look: formBack.position, mm: 50, dur: 1.8, ap: 0.5, focus: 0.5 });
      L.toast('表格背面却已经打上了拜尔斯的姓氏');
      clerk.face(hopper.pos.x, hopper.pos.z); hopper.face(clerk.pos.x, clerk.pos.z);
      // 记录员慢慢把自己的笔从签名栏抽回来
      L.reach(CR, () => f.clone().add(V(-0.05, 0.02, 0.05)), () => clerk.pos.clone().add(V(0.3, 0.6, -0.3)));
      await L.shot({ pos: L.ovs(clerk, hopper, 0.6, 0.35, 0.05), look: L.head(hopper), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('霍普', '发现的时候，谁辨认过？');
      L.unreach(CR);
      await L.shot({ pos: L.ovs(hopper, clerk, 0.6, 0.35, 0.05), look: L.head(clerk), mm: 50, dur: 0.1, ap: 0.4 });
      await L.say('记录员', '我看过那张纸，就在担架到以前。队里没人认过脸。');
    });
  });

  // ---- 3【可玩】查车，再查时钟：转运计划 → 记进本子（18:54 / 19:18 / 封条）→ 要一张签收复写单
  beats.push(async () => {
    L.phase = 'm18-3';
    L.handsFree();
    L.objective('去公开作业区读转运计划');
    L.mark(V(P.board[0], 2.0, P.board[1]));
    let read = false;
    L.addInteract({ pos: V(P.board[0], 1.3, P.board[1] + 0.1), r: 1.7, cone: 1.2, label: '读转运计划', on: () => !read, use: () => { read = true; } });
    await L.until(() => { mediaWatch(); return read; });
    L.clearInteract(); L.mark(null);
    L.canMove = false;
    L.shot({ pos: V(P.board[0] - 0.2, 1.45, P.board[1] + 0.75), look: V(P.board[0], 1.3, P.board[1]), mm: 50, dur: 0.1, ap: 0.4 });
    await notebook();
    L.shot({ pos: L.ovs(hopper, clerk, 0.7, 0.4, 0.1), look: L.head(clerk), mm: 40, dur: 0.1 });
    L.handsFree();
    L.objective('找记录员要一张签收复写单');
    L.mark(o => o.copy(clerk.pos).setY(clerk.pos.y + 1.95));
    L.addInteract({ pos: o => o.copy(clerk.pos).setY(1.1), r: 1.9, cone: 1.2, label: '要签收复写单', on: () => !W.copy, use: () => { W.copy = 'ask'; } });
    await L.until(() => { mediaWatch(); return !!W.copy; });
    L.clearInteract(); L.mark(null); L.objective('');
    await L.cine(async () => {
      hopper.face(clerk.pos.x, clerk.pos.z); clerk.face(hopper.pos.x, hopper.pos.z);
      await L.shot({ pos: L.ovs(clerk, hopper, 0.6, 0.35, 0.05), look: L.head(hopper), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('霍普', '谁能给自己安排一具还没找到的遗体？把签收底联给我，我要查清楚。');
      await L.shot({ pos: L.ovs(hopper, clerk, 0.6, 0.35, 0.05), look: L.head(clerk), mm: 50, dur: 0.1, ap: 0.4 });
      await L.say('记录员', '我能给你本地这一联。有动过封条的话也要写下来。');
      L.reach(CR, () => clerk.head(V()).lerp(hopper.head(V()), 0.5).add(V(0, -0.45, 0)), () => clerk.pos.clone().add(V(0.3, 0.6, 0)));
      L.reach(HR, () => clerk.head(V()).lerp(hopper.head(V()), 0.5).add(V(0.02, -0.43, 0)), () => hopper.pos.clone().add(V(0.3, 0.6, 0)));
      await L.wait(1.0); au().ev.papers();
      L.unreach(CR); L.unreach(HR);
      L.toast('取得：签收复写单（本地联）· 编号 采石场 01 / HNL / 83-11');
    });
    W.copy = true;
  });
  // 本子：把转运计划上的时间和印章记下来
  function notebook() {
    return new Promise((res, rej) => {
      const ep = L.epoch;
      const { box, close } = L.panel();
      box.innerHTML = `<h3>转运计划 · TRANSFER PLAN</h3>
        <div class="row"><div class="doc">采石场 01 → 本地殡仪馆冷藏<br>23:00 由实验室所属单位接收<br>移交新封条：<span class="it" data-k="c">HNL / 83-11</span><br>报社收到通告：<span class="it" data-k="a">18:54</span><br>救援队发现：<span class="it" data-k="b">19:18</span></div>
        <div class="doc" style="flex:.8"><b>霍普的本子</b><br><span class="nb">（空）</span></div></div>
        <div class="msg">先把报社收到通告和救援队发现的两个时间记进本子，再记印章。</div>`;
      const nb = box.querySelector('.nb'), msg = box.querySelector('.msg');
      const lines = { a: '报社收到通告 18:54', b: '救援队发现 19:18', c: '封条 HNL / 83-11' };
      const redraw = () => { const ks = Object.keys(W.notes); nb.innerHTML = ks.length ? ks.map(k => '· ' + lines[k]).join('<br>') : '（空）'; };
      box.querySelectorAll('.it').forEach(el => el.onclick = () => {
        if (L.epoch !== ep) return;
        const k = el.dataset.k;
        if (k === 'c' && !(W.notes.a && W.notes.b)) { msg.textContent = '先记两个时间：报社收到通告是几点，救援队发现是几点。'; el.classList.add('bad'); setTimeout(() => el.classList.remove('bad'), 600); return; }
        W.notes[k] = 1; el.classList.add('done'); au().ev.papers(); redraw();
        if (W.notes.a && W.notes.b && W.notes.c) { msg.textContent = '报社 18:54 就写了名字 —— 比救援队 19:18 发现还早二十四分钟。'; setTimeout(() => { close(); if (L.epoch === ep) res(); }, 1600); }
        else if (W.notes.a && W.notes.b) msg.textContent = '两个时间都记下了。再记移交用的封条印章。';
      });
      redraw();
      L.notebookApi = { click: k => { const el = box.querySelector(`.it[data-k="${k}"]`); if (el) el.onclick(); } };
      const chk = setInterval(() => { if (L.epoch !== ep) { clearInterval(chk); close(); rej(ABORT); } else if (!L.panelOpen) clearInterval(chk); }, 200);
    });
  }

  // ---- 4【演出】我现在能说什么：越肩切警车侧窗反光，麦克跑到封锁线外
  beats.push(async () => {
    L.phase = 'm18-4';
    L.handsFree();
    L.objective('回到警车');
    L.mark(V(CAR_DOOR.x, 1.8, CAR_DOOR.z));
    let inn = false;
    L.addInteract({ pos: V(-1.1, 1.0, 0.0), r: 1.9, cone: 1.3, label: '上车', use: () => { inn = true; } });
    await L.until(() => { mediaWatch(); return inn; });
    L.clearInteract(); L.mark(null); L.objective('');
    await L.cine(async () => {
      au().ev.carDoor(true); seatHopper(true); au().ev.carDoor(false);
      mike.show(true); mike.place(-4.6, -3.4, 0.9);
      L.go(mike, -1.62, 0.12, 3.2, 3).then(() => mike.faceYaw(Math.PI / 2)).catch(() => {});
      // 侧窗反光：雨水在玻璃上被麦克的指尖擦开一条
      await L.shot({ pos: V(-3.2, 1.55, 1.4), look: V(-1.0, 1.5, -0.2), mm: 40, dur: 2.6, ap: 0.2 });
      mike.faceYaw(Math.PI / 2);
      L.reach(MR, () => V(-1.02, 1.52, -0.25), () => mike.pos.clone().add(V(0, 0.6, -0.5)));
      await L.shot({ pos: V(-2.6, 1.5, -0.9), look: V(-1.0, 1.5, -0.2), mm: 50, dur: 1.6, ap: 0.4 });
      L.unreach(MR);
      // 霍普拉下半扇窗，放低本子，不让周围记者读到里面的字
      au().ev.creak(0.6); carWindow(car, true);
      L.reach(HR, () => hopper.head(V()).add(V(0.15, -0.55, 0.15)), () => hopper.pos.clone().add(V(0.4, 0.5, 0)), 0.7);
      const inCam = () => { const s = carSeat(car); return V(s.x + 0.45 * (car.userData.driverSide === 1 ? -1 : 1), s.y + 0.95, s.z - 0.45); };
      await L.shot({ pos: inCam, look: L.head(mike), mm: 40, dur: 0.1, ap: 0.4 });
      await L.say('麦克', '十一只听到了芭芭拉。我想知道他们真认过威尔吗？');
      await L.shot({ pos: () => mike.head(V()).add(V(-0.25, 0.05, 0.45)), look: L.head(hopper), mm: 50, dur: 0.1, ap: 0.4 });
      await L.say('霍普', '没人认过。我能去查。你到乔伊斯家，请她等我打电话。');
      await L.shot({ pos: inCam, look: L.head(mike), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('麦克', '她现在在守着灯。我去陪她。');
      L.unreach(HR);
      mike.walkTo(-5.5, -2.5, 2.8).catch(() => {});
      await L.wait(1.2);
    });
    L.fade(true, 1200); await L.wait(1.4);
  });

  B.onKey = e => { if (W.waitE && e.code === 'KeyE' && !e.repeat) { if (W.waitE === 'radio') W.radio = true; return true; } return false; };
  B.update = dt => {
    if (W.waitE) L.hint('E 摘下话筒');
    else if (L.el.hint.textContent === 'E 摘下话筒') L.hint('');
  };
  B.debug = () => ({ W: { radio: W.radio, cover: W.cover, form: W.form, notes: W.notes, copy: W.copy, inCar: W.inCar, mediaT: +W.mediaT.toFixed(2) } });
  L.testPts = { gap: () => V(6.0, 0, -5.6), stretcher: () => ST1.clone(), form: () => S.formSheet.position.clone(), board: () => V(P.board[0], 0, P.board[1] + 0.6), clerk: () => clerk.pos.clone(), car: () => V(-1.4, 0, 0.0), reporters: () => REP.clone() };
  L.start(CPS.includes(api.from) ? api.from : 'car');
  return L;
}

// =====================================================================
//  m19 · 冷藏室（霍普）  11/8 21:25  霍金斯殡仪馆后侧冷藏室 → 拜尔斯家
// =====================================================================
function levelM19(api) {
  const P = SP.m19, CPS = ['door', 'photos', 'compare', 'byers'];
  const FILM = 8;
  const W = { shown: false, lampLow: false, wet: false, sleeve: false, ruler: false, prefix: 0, num: false };
  const B = { next: 'm20' }, beats = [];
  const L = mission(api, 'm19', CPS, B, beats, { photoMax: FILM, photoMiss: '这张没拍到要的东西 — 靠近一点，把挂签 / 印字放在取景框中间（台灯要斜照）', cfg: { expoIn: 1.55, camIn: 1.8, walkSpeed: 1.4 } });
  const S = L.S, au = L.au, state = api.state;
  const hopper = L.actor('hopper', { player: true, name: '霍普' });
  const mort = L.actor('claudia', { name: '殡仪员' });
  const joyce = L.actor('joyce', { name: '乔伊斯' });
  const mike = L.actor('mike', { armDamp: 0.45, name: '麦克' });
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '殡仪员': mort, '乔伊斯': joyce, '麦克': mike };
  const HR = armRig(hopper, 'r'), OR = armRig(mort, 'r'), OL = armRig(mort, 'l'), JR = armRig(joyce, 'r'), JL = armRig(joyce, 'l'), MR = armRig(mike, 'r');
  const T = P.table, TAG = V(P.tag[0], P.tag[1], P.tag[2] - 0.38), STAMP = S.dummy.localToWorld(V(0.35, 0.095, 0.22)), WRIST = V(...P.wrist);
  const BOUNDS0 = S.bounds.slice(), BY = P.byers;
  // 标尺（补拍用）+ 冲出来的即显照片（两套）+ 乔伊斯手里的电话
  const ruler = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.006, 0.03), new THREE.MeshStandardMaterial({ color: 0xe8d890, roughness: 0.6 }));
  ruler.position.set(T[0] - 0.55, 0.888, T[1] - 0.3); ruler.visible = false; L.scene.add(ruler);
  const prints = [0, 1, 2, 3].map(k => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.11), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }));
    m.rotation.x = -Math.PI / 2; m.position.set(T[0] - 0.75 + k * 0.11, 0.889, T[1] - 0.25); m.visible = false; L.scene.add(m); return m; });
  const phone = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.2), new THREE.MeshStandardMaterial({ color: 0xd8c8a0, roughness: 0.5 })); L.scene.add(phone);
  L.warmViews = views([[0, 1.6, -0.4, 0.8, 1.3, 3.0], [1.9, 1.6, 1.0, 1.1, 1.3, 2.9], [3.6, 1.55, 4.7, 3.6, 0.95, 6.0], [2.6, 1.25, 5.2, 2.55, 0.93, 5.67, 50], [3.9, 1.35, 5.6, 3.95, 1.0, 6.24, 55],
    [30.0, 1.4, 1.2, 31.3, 0.9, 3.4], [32.0, 1.4, 1.4, 33.2, 0.6, 4.5], [2.9, 1.3, 5.1, 3.0, 0.9, 5.75, 50]]);
  const isDone = id => L.photoTargets.some(t => t.id === id && t.done);
  const setsDone = () => ['tag1', 'tag2', 'stamp1', 'stamp2'].every(isDone);
  const missing = () => { const m = []; if (!isDone('tag1') || !isDone('tag2')) m.push('挂签和原封条'); if (!W.sleeve) m.push('袖子下面的模线'); if (!isDone('stamp1') || !isDone('stamp2')) m.push('批次印字'); return m; };
  function resetPhotos() {
    L.photos.length = 0; L.el.photos.innerHTML = ''; L.photoTargets.length = 0;
    const mk = (id, label, pos, need) => L.photoTargets.push({ id, label, pos, maxD: 1.9, minD: 0.25, frame: 0.42, need });
    mk('tag1', '挂签和原封条（第一套）', TAG, () => W.lampLow); mk('tag2', '挂签和原封条（第二套）', TAG, () => W.lampLow);
    mk('stamp1', '模线和印字 HNL/83-11/04（第一套）', STAMP, () => W.lampLow && W.sleeve); mk('stamp2', '模线和印字 HNL/83-11/04（第二套）', STAMP, () => W.lampLow && W.sleeve);
  }
  const lampTo = low => { W.lampLow = low; S.lampHead.rotation.set(low ? 0.5 : 0, low ? 0.35 : 0, 0); S.lamp.pos.copy(low ? S.lampLow : V(P.lamp[0] - 0.35, 1.38, P.lamp[1] + 0.45)); S.lamp.dir = low ? V(-0.6, -0.35, 0.55) : V(0, -1, 0.15); };

  B.setup = cp => {
    const i = CPS.indexOf(cp);
    for (const a of [hopper, mort, joyce, mike]) { a.release(); a.show(true); a.mounted = false; }
    L.unreachAll(); L.setVF && L.mode === 'vf' && L.setVF(false);
    W.shown = i >= 1; W.wet = i >= 2; W.sleeve = i >= 2; W.ruler = false; W.prefix = 0; W.num = i >= 3;
    lampTo(i >= 1 && i < 3 ? i >= 2 : false); ruler.visible = false; S.bagFlap.visible = i >= 3;
    S.stamp.material.opacity = 0;
    resetPhotos();
    if (i >= 2) { L.photoTargets.forEach(t => { t.done = true; }); lampTo(true); }
    prints.forEach(p => { p.visible = i === 2; p.material.color.setScalar(1); });
    L.vfAllowed = i === 1;
    S.bounds = i >= 3 ? [28.3, 0.3, 34.2, 4.9] : BOUNDS0.slice();
    joyce.show(i >= 3); mike.show(i >= 3);
    joyce.place(BY.joyce[0], BY.joyce[1], Math.PI / 2); mike.place(BY.mike[0], BY.mike[1], -Math.PI / 2 - 0.4);
    toHand(joyce, 'r', phone, V(0, 0.02, 0.03), L.scene); phone.visible = i >= 3;
    S.cabDoor.rotation.y = 0; S.envelope.visible = true; S.envelope.position.set(BY.cab[0] + 0.2, 0.91, BY.cab[1]);
    state.pitch = -0.15;
    if (i === 0) { hopper.place(P.back[0], P.back[1], 0); mort.place(P.mort[0], P.mort[1], -2.4); state.yaw = Math.PI; }
    if (i === 1 || i === 2) { hopper.place(P.hopTable[0], P.hopTable[1], 0); mort.place(T[0] - 0.4, T[1] + 0.85, Math.PI); state.yaw = Math.PI; state.pitch = -0.45; }
    if (i === 3) { hopper.place(BY.hopper[0], BY.hopper[1], 0.6); mort.show(false); state.yaw = Math.PI; }
  };

  // ---- 1【混合】在签收之前：值班殡仪员用袖口护住夹板，示意正在敲正门的记者 → 出示采石场的复写单
  beats.push(async () => {
    L.phase = 'm19-1';
    au().fade('hum', 0.22, 2);
    await L.cine(async () => {
      L.card('第四幕 · 颠倒世界', '冷藏室', '霍金斯殡仪馆后侧冷藏室 · 1983 年 11 月 8 日 21:25');
      au().ev.doorOpen();
      hopper.walkTo(0.15, 1.8, 1.2).catch(() => {});
      await L.shot({ pos: V(0.6, 1.7, -0.7), pos2: V(0.4, 1.65, 0.4), look: L.head(hopper), look2: V(1.0, 1.35, 3.0), mm: 32, dur: 3.4, ap: 0.12 });
      L.cardOff();
      mort.face(hopper.pos.x, hopper.pos.z);
      L.reach(OL, () => mort.head(V()).add(V(0.0, -0.55, 0.0)).addScaledVector(V(Math.sin(mort.root.rotation.y), 0, Math.cos(mort.root.rotation.y)), 0.2), () => mort.pos.clone().add(V(-0.4, 0.6, 0)));
      au().ev.knock(); await L.wait(0.4);
      L.reach(OR, () => mort.head(V()).add(V(0.5, 0.0, -0.6)), () => mort.pos.clone().add(V(0.4, 0.6, 0)), 0.8);
      await L.shot({ pos: V(1.9, 1.6, 1.1), look: L.head(mort), mm: 40, dur: 1.8, ap: 0.25 });
      L.sayBg('', '前门那边，记者还在敲门。');
      await L.wait(1.4);
      L.unreach(OR);
    });
    L.handsFree(); state.yaw = yawTo(hopper.pos, mort.pos.x, mort.pos.z);
    L.objective('出示采石场的复写单');
    L.mark(o => o.copy(mort.pos).setY(mort.pos.y + 1.9));
    L.addInteract({ pos: o => o.copy(mort.pos).setY(1.1), r: 1.9, cone: 1.2, label: '出示采石场的复写单', use: () => { W.shown = true; } });
    await L.until(() => {
      if (hopper.pos.z < 0.45 && L.canMove && !L.failing) L.fail('还没看到遗体就从后门走了 — 二十三点一到它就要被接走', L.cp);
      return W.shown;
    });
    L.clearInteract(); L.mark(null); L.objective('');
    await L.cine(async () => {
      hopper.face(mort.pos.x, mort.pos.z); mort.face(hopper.pos.x, hopper.pos.z);
      L.reach(HR, () => hopper.head(V()).lerp(mort.head(V()), 0.5).add(V(0, -0.45, 0)), () => hopper.pos.clone().add(V(0.4, 0.6, 0)));
      L.reach(OR, () => hopper.head(V()).lerp(mort.head(V()), 0.5).add(V(0.03, -0.43, 0)), () => mort.pos.clone().add(V(0.4, 0.6, 0)));
      await L.shot({ pos: () => hopper.head(V()).lerp(mort.head(V()), 0.5).add(V(0.7, -0.15, -0.5)), look: () => hopper.head(V()).lerp(mort.head(V()), 0.5).add(V(0, -0.45, 0)), mm: 45, dur: 1.6, ap: 0.4 });
      L.unreach(HR); au().ev.papers();
      // 殡仪员把两份号码对在一起，翻开访问簿，给霍普让门
      L.reach(OL, () => V(P.book[0], 0.84, P.book[1]), () => mort.pos.clone().add(V(-0.3, 0.6, 0)));
      await L.shot({ pos: V(P.book[0] + 0.3, 1.25, P.book[1] - 0.5), look: V(P.book[0], 0.81, P.book[1]), mm: 50, dur: 1.4, ap: 0.5 });
      L.unreach(OL); L.unreach(OR);
      await L.shot({ pos: L.ovs(hopper, mort, 0.6, 0.32, 0.06), look: L.head(mort), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('殡仪员', '我到二十三点才签移交。你要看，我陪你，开过的都写下来。');
      await L.shot({ pos: L.ovs(mort, hopper, 0.6, 0.32, 0.06), look: L.head(hopper), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '先把送来时的封条拍下来。照片也算你在场。');
      mort.walkTo(T[0] - 0.4, T[1] + 0.85, 1.1).then(() => mort.faceYaw(Math.PI)).catch(() => {});
    });
  });

  // ---- 2【可玩】把光打斜：台灯斜照 → 拍挂签和原封条（两套）→ 查验衣物 → 殡仪员掀高衣袖 → 拍模线和印字（两套）
  beats.push(async () => {
    L.phase = 'm19-2';
    mort.place(T[0] - 0.4, T[1] + 0.85, Math.PI);
    L.handsFree(); L.vfAllowed = true;
    const list = () => {
      const c = (b, t) => `${b ? '✓' : '·'} ${t}`;
      L.objective(`把光打斜，拍下两套相同构图的证据照<br><span style="font-size:12px;color:#9fb0aa">${c(W.lampLow, '台灯斜照（E）')}<br>${c(isDone('tag1') && isDone('tag2'), `挂签和原封条 ×2（${+isDone('tag1') + +isDone('tag2')}/2）`)}<br>${c(W.wet, '查验湿衣服（E）')}<br>${c(isDone('stamp1') && isDone('stamp2'), `模线和印字 ×2（${+isDone('stamp1') + +isDone('stamp2')}/2）`)}<br>相纸 ${FILM - L.photos.length} 张 · 右键 / C 举相机 · 左键拍</span>`);
    };
    list();
    L.mark(o => { if (!W.lampLow) return o.set(P.lamp[0], 1.95, P.lamp[1]); if (!(isDone('tag1') && isDone('tag2'))) return o.copy(TAG).add(V(0, 0.35, 0)); if (!W.wet) return o.copy(WRIST).add(V(0, 0.4, 0)); return o.copy(STAMP).add(V(0, 0.4, 0)); });
    L.addInteract({ pos: V(P.lamp[0], 1.2, P.lamp[1]), r: 1.6, cone: 1.2, label: '把台灯压低，斜着照', on: () => !W.lampLow, use: () => { lampTo(true); au().ev.creak(0.4); list(); } });
    L.addInteract({ pos: WRIST, r: 1.5, cone: 1.2, label: '查验湿透的衣服', on: () => !W.wet && W.lampLow, use: () => { W.wet = 'go'; } });
    L.addInteract({ pos: o => o.copy(mort.pos).setY(1.1), r: 2.4, cone: 1.3, label: '让殡仪员确认照片', use: () => {
      if (setsDone()) { W.confirm = true; return; }
      ruler.visible = true; au().ev.papers();
      L.hintFlash('殡仪员递过来一把标尺：还差 ' + missing().join('、') + ' — 补拍', 3.5);
    } });
    for (const t of L.photoTargets) t.onShot = () => { list(); };
    W.confirm = false;
    await L.until(() => {
      // 查验衣物：手腕的接缝张着一角，殡仪员掀高衣袖
      if (W.wet === 'go') { W.wet = 'cine'; inspect().catch(() => {}); }
      if (L.photos.length >= FILM && !setsDone() && !L.failing) { L.fail('相纸用完了 — 两套证据照片没拍齐', 'photos'); return false; }
      if (hopper.pos.z < 0.45 && L.canMove && !L.failing) { L.fail('证据还没拍全就从后门走了 — 二十三点一到它就要被接走', 'photos'); return false; }
      return setsDone() && W.wet === true && W.confirm;
    });
    if (L.mode === 'vf') L.setVF(false);
    L.clearInteract(); L.mark(null); L.objective(''); L.vfAllowed = false;
    async function inspect() {
      if (L.mode === 'vf') L.setVF(false);
      await L.cine(async () => {
        hopper.face(WRIST.x, WRIST.z);
        await L.shot({ pos: WRIST.clone().add(V(-0.12, 0.32, -0.45)), look: WRIST, mm: 55, dur: 1.8, ap: 0.7, focus: 0.5 });
        L.toast('手腕的接缝张着一角，里头露出填塞纤维');
        L.reach(OR, () => WRIST.clone().add(V(-0.15, 0.06, -0.02)), () => mort.pos.clone().add(V(0.4, 0.6, 0)));
        await L.wait(1.0); W.sleeve = true; au().ev.drag();
        await L.shot({ pos: STAMP.clone().add(V(-0.1, 0.35, -0.4)), look: STAMP, mm: 55, dur: 1.6, ap: 0.6, focus: 0.5 });
        L.unreach(OR);
        await L.shot({ pos: L.ovs(hopper, mort, 0.6, 0.32, 0.06), look: L.head(mort), mm: 50, dur: 0.1, ap: 0.5 });
        await L.say('殡仪员', '它手肘也有这条线。你看，这是模具合起来的地方。');
        await L.shot({ pos: L.ovs(mort, hopper, 0.6, 0.32, 0.06), look: L.head(hopper), mm: 50, dur: 0.1, ap: 0.5 });
        await L.say('霍普', '和收件封条同一批。号码一起拍，别只拍手。');
      });
      W.wet = true; L.handsFree(); L.vfAllowed = true; state.pitch = -0.45; list();
    }
  });

  // ---- 3【混合】两套照片：显影 → 并排对照转运单：先指出前缀，再抄出完整编号 → 殡仪员亲手合上封袋，写访问簿
  beats.push(async () => {
    L.phase = 'm19-3';
    prints.forEach((p, k) => { p.visible = true; p.material.color.setScalar(1); const ph = L.photos.filter(x => x.id)[k]; if (ph && ph.url) new THREE.TextureLoader().load(ph.url, t => { t.colorSpace = THREE.SRGBColorSpace; p.material.map = t; p.material.needsUpdate = true; }); });
    await L.cine(async () => {
      // 相机从台灯滑向台面，第一套照片缓慢显出字迹
      L.shot({ pos: V(P.lamp[0] - 0.4, 1.5, P.lamp[1] - 0.1), pos2: V(T[0] - 0.45, 1.2, T[1] - 0.65), look: S.lamp.pos.clone(), look2: prints[1].position.clone(), mm: 40, mm2: 50, dur: 3.2, ap: 0.5 }).catch(() => {});
      await L.tween(3.2, k => { prints.forEach(p => p.material.color.setScalar(lerp(3.0, 1, k))); });
    });
    L.canMove = false;
    await compare();
    await L.cine(async () => {
      // 殡仪员亲手合上封袋，在访问簿写下所见，手掌挡在自己的签名旁等他复核
      L.reach(OR, () => V(T[0], 0.96, T[1] + 0.2), () => mort.pos.clone().add(V(0.4, 0.6, 0)));
      L.reach(OL, () => V(T[0] - 0.5, 0.96, T[1] + 0.2), () => mort.pos.clone().add(V(-0.4, 0.6, 0)));
      await L.shot({ pos: V(T[0] + 0.9, 1.5, T[1] - 0.9), look: V(T[0], 0.95, T[1]), mm: 35, dur: 1.4, ap: 0.3 });
      S.bagFlap.visible = true; au().ev.drag();
      L.unreach(OL); L.unreach(OR);
      await L.shot({ pos: L.ovs(mort, hopper, 0.6, 0.32, 0.06), look: L.head(hopper), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '这东西出自实验室。我带一套，另一套留在镇上。你只写你亲眼见过的。');
      await L.shot({ pos: L.ovs(hopper, mort, 0.6, 0.32, 0.06), look: L.head(mort), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('殡仪员', '我写道具接缝、填料和号码。送来的人让我填『溺水』，那一栏我现在划掉。');
    });
  });
  function compare() {
    return new Promise((res, rej) => {
      const ep = L.epoch;
      const { box, close } = L.panel();
      box.innerHTML = `<h3>照片和转运单并排对照</h3>
        <div class="row"><div class="doc"><b>转运单（采石场复写联）</b><br>采石场 01 → 本地殡仪馆<br>移交封条：<span class="it" data-k="p1">HNL / 83-11</span></div>
        <div class="doc"><b>证据照（印字特写）</b><br>袖口模线旁压印：<br><span class="it" data-k="p2">HNL / 83-11</span> / 04</div></div>
        <div class="step2" style="display:none">抄出完整编号：<span class="it" data-k="n1">HNL / 83-11 / 40</span><span class="it" data-k="n0">HNL / 83-11 / 04</span><span class="it" data-k="n2">HNL / 83-17 / 04</span></div>
        <div class="msg">先在两边各点一下相符的前缀。</div>`;
      const msg = box.querySelector('.msg'), s2 = box.querySelector('.step2');
      const seen = {};
      box.querySelectorAll('.it').forEach(el => el.onclick = () => {
        if (L.epoch !== ep) return;
        const k = el.dataset.k;
        if (k === 'p1' || k === 'p2') { seen[k] = 1; el.classList.add('done'); au().ev.papers(); if (seen.p1 && seen.p2) { W.prefix = 2; msg.textContent = '前缀相符：HNL / 83-11 —— 和收件封条同一批。'; s2.style.display = ''; } return; }
        if (W.prefix < 2) return;
        if (k === 'n0') { el.classList.add('done'); W.num = true; msg.textContent = '完整编号：HNL / 83-11 / 04。'; au().ev.papers(); setTimeout(() => { close(); if (L.epoch === ep) res(); }, 1300); }
        else { el.classList.add('bad'); msg.textContent = '对不上照片里的印字 —— 再看一遍最后两位和中间那组数字。'; setTimeout(() => el.classList.remove('bad'), 700); }
      });
      L.compareApi = { click: k => { const el = box.querySelector(`.it[data-k="${k}"]`); if (el) el.onclick(); } };
      const chk = setInterval(() => { if (L.epoch !== ep) { clearInterval(chk); close(); rej(ABORT); } else if (!L.panelOpen) clearInterval(chk); }, 200);
    });
  }

  // ---- 4【演出】灯还留着：匹配切到拜尔斯家台灯下 → 乔伊斯看完照片放下电话 → 信封锁进餐具柜
  beats.push(async () => {
    L.phase = 'm19-4';
    L.canMove = false;
    if (S.bounds[0] < 20) { L.fade(true, 600); await L.wait(0.7); }
    S.bounds = [28.3, 0.3, 34.2, 4.9];
    hopper.release(); hopper.place(BY.hopper[0], BY.hopper[1], 0.6); mort.show(false);
    joyce.show(true); mike.show(true); phone.visible = true;
    joyce.place(BY.joyce[0], BY.joyce[1], Math.PI / 2); mike.place(BY.mike[0], BY.mike[1], -Math.PI / 2 - 0.4);
    const L0 = V(...BY.lamp);
    prints.slice(0, 2).forEach((p, k) => { p.visible = true; p.position.set(L0.x - 0.25 + k * 0.11, 0.61, L0.z - 0.05); });
    prints.slice(2).forEach(p => { p.visible = false; });
    L.fade(false, 800);
    await L.cine(async () => {
      await L.shot({ pos: V(L0.x - 0.55, 1.15, L0.z - 0.75), look: V(L0.x - 0.2, 0.62, L0.z - 0.05), mm: 50, dur: 1.8, ap: 0.55 });
      // 乔伊斯看完照片，食指按在印字上，才把一直拿在手的电话放下
      L.reach(JL, () => prints[1].position.clone().add(V(0, 0.02, 0)), () => joyce.pos.clone().add(V(-0.3, 0.6, 0)));
      await L.shot({ pos: () => joyce.head(V()).add(V(0.55, -0.1, -0.7)), look: () => prints[1].position.clone(), mm: 45, dur: 1.8, ap: 0.5 });
      L.reach(JR, () => V(L0.x - 0.05, 0.62, L0.z + 0.15), () => joyce.pos.clone().add(V(0.3, 0.6, 0)));
      await L.wait(0.8); fromHand(joyce, phone, L.scene); phone.position.set(L0.x - 0.05, 0.625, L0.z + 0.18); phone.rotation.set(0, 0.3, 0); au().ev.phonePick();
      L.unreach(JR); L.unreach(JL);
      await L.shot({ pos: L.ovs(hopper, joyce, 0.6, 0.32, 0.06), look: L.head(joyce), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('乔伊斯', '我要把他的那盏灯留着。你查到能进去的地方了？');
      // 麦克把复写单副本和照片收进一只信封
      L.reach(MR, () => prints[0].position.clone(), () => mike.pos.clone().add(V(0.3, 0.6, 0)));
      await L.wait(0.6); prints.forEach(p => { p.visible = false; }); L.unreach(MR);
      await L.shot({ pos: L.ovs(joyce, hopper, 0.6, 0.32, 0.06), look: L.head(hopper), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '排水渠。我会报位置。给这套留好编号。有人拿走我的，你们手里还有。');
      // 乔伊斯当着两人面把信封锁进餐具柜，钥匙自己收起
      await L.go(joyce, BY.cab[0] - 0.3, BY.cab[1] - 0.85, 1.1, 3); joyce.faceYaw(0);
      L.reach(JR, () => S.cabDoor.position.clone().add(V(0.1, 0, -0.05)), () => joyce.pos.clone().add(V(0.3, 0.6, -0.2)));
      await L.shot({ pos: V(BY.cab[0] - 1.4, 1.35, BY.cab[1] - 1.7), look: V(BY.cab[0] - 0.2, 0.6, BY.cab[1]), mm: 40, dur: 0.1, ap: 0.3 });
      await L.tween(0.6, k => { S.cabDoor.rotation.y = -k * 1.2; });
      S.envelope.visible = false; await L.wait(0.3);
      await L.tween(0.5, k => { S.cabDoor.rotation.y = -(1 - k) * 1.2; });
      au().ev.lockClick(); await L.wait(0.4);
      L.unreach(JR);
      await L.shot({ pos: L.ovs(hopper, mike, 0.6, 0.32, 0.04), look: L.head(mike), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '体育馆的柜子上也写着 B3。我把它拓在这张纸上了。');
      // 镜头停在霍普拿起地图的位置
      L.reach(HR, () => V(L0.x - 0.25, 0.62, L0.z - 0.25), () => hopper.pos.clone().add(V(0.3, 0.6, 0)));
      await L.shot({ pos: V(L0.x - 0.9, 1.1, L0.z - 0.9), look: V(L0.x - 0.25, 0.62, L0.z - 0.25), mm: 45, dur: 1.8, ap: 0.5 });
    });
    L.fade(true, 1200); await L.wait(1.4);
  });

  B.update = dt => {
    // 印字只有在台灯斜照、袖子掀高时才显出来
    const mo = S.stamp.material; mo.opacity += (((W.lampLow && W.sleeve) ? 1 : 0) - mo.opacity) * Math.min(1, dt * 3);
  };
  B.debug = () => ({ W: { ...W }, photos: L.photos.map(p => p.id), film: FILM - L.photos.length, vf: L.mode === 'vf' });
  L.testPts = { mort: () => mort.pos.clone(), lamp: () => V(P.lamp[0], 0, P.lamp[1] - 0.6), table: () => V(P.hopTable[0], 0, P.hopTable[1]), tag: () => TAG.clone(), stamp: () => STAMP.clone(), wrist: () => WRIST.clone(), book: () => V(P.book[0] + 0.5, 0, P.book[1] - 0.3) };
  L.start(CPS.includes(api.from) ? api.from : 'door');
  return L;
}

// =====================================================================
//  m20 · 回水渠（霍普）  11/8 23:10  实验室西南排水渠 → 地下 B3 检修廊
// =====================================================================
function levelM20(api) {
  const P = SP.m20, CPS = ['car', 'bank', 'stairs', 'tunnel'];
  const W = { radio: false, hp: 100, hitT: -10, wave: 0, safe: false, wiped: false, matched: false, atDoor: false, mag: 8, reloadT: 0, aimT: 0, flinch: 0, fired: 0, hits: 0 };
  const B = { next: 'm21' }, beats = [];
  const L = mission(api, 'm20', CPS, B, beats, { cfg: { expoIn: 1.7, expoOut: 2.8, fillOut: 0.4, camOut: 2.6, camIn: 1.8, walkSpeed: 1.45, runSpeed: 3.8 } });
  const S = L.S, au = L.au, state = api.state, cam = api.camera;
  const hopper = L.actor('hopper', { player: true, name: '霍普' });
  const gk = [['eric', '保全队长'], ['claudia', '保全队员'], ['carla', '保全队员'], ['eric', '保全队员']];
  const guards = gk.map(([k, n]) => ({ a: L.actor(k, { name: n }), st: 'off', hits: 0, cd: 2, warn: 0, spot: V(), exit: V(), wave: 0, adv: 0 }));
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '保全队长': guards[0].a };
  for (const g of guards) { const a = g.a; if (a.model) a.model.traverse(o => { if (o.isMesh && o.material) o.material.color.multiplyScalar(0.22); }); }
  const HR = armRig(hopper, 'r'), HL = armRig(hopper, 'l'), CR = armRig(guards[0].a, 'r');
  const car = S.car, van = S.van;
  // 枪：霍普右手一把，每个保全队员一把
  const pistol = makePistol(); pistol.visible = false;
  const gpist = guards.map(() => makePistol());
  // 防水袋（照片 + 渠口图）
  const bag = S.evBag; bag.visible = false; L.scene.add(bag);
  // 麦克画的渠口图（车里台面特写）
  const mapT = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 192; const g = c.getContext('2d'); g.fillStyle = '#ece6d0'; g.fillRect(0, 0, 256, 192);
    g.strokeStyle = '#2a3a6a'; g.lineWidth = 3; g.beginPath(); g.moveTo(20, 170); g.lineTo(120, 120); g.lineTo(150, 40); g.stroke(); g.strokeRect(140, 20, 60, 30);
    g.fillStyle = '#9a2018'; g.font = 'bold 15px "Microsoft YaHei"'; g.fillText('B3 回水口', 140, 70); g.fillStyle = '#2a3a6a'; g.font = '13px "Segoe Print", cursive'; g.fillText('Mike', 24, 30);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const mapPaper = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.26), new THREE.MeshStandardMaterial({ map: mapT, roughness: 0.9 }));
  car.updateMatrixWorld(true); mapPaper.position.copy(car.localToWorld(V(0.05, 1.235, 0.98))); mapPaper.rotation.set(-Math.PI / 2 + 0.25, Math.PI, 0); L.scene.add(mapPaper);
  // 车内机位：按顺序试几个偏移（车身坐标），取第一个从机位到看点之间没被车门 / 立柱 / 座椅挡住的
  const camRC = new THREE.Raycaster();
  const clearOff = (base, look, offs, skip = []) => {
    L.scene.updateMatrixWorld(); car.updateMatrixWorld(true);
    const roots = new Set(L.cast.map(c => c.root)), cand = [];
    const walk = o => { if (roots.has(o) || !o.visible || (o.userData && o.userData.noBlock) || skip.includes(o)) return; if (o.isMesh && !o.isSkinnedMesh) cand.push(o); for (const c of o.children) walk(c); };
    for (const c of L.scene.children) walk(c);
    const q = car.getWorldQuaternion(new THREE.Quaternion());
    for (const lo of offs) {
      const off = lo.clone().applyQuaternion(q), pos = base.clone().add(off), d = look.clone().sub(pos), len = d.length();
      camRC.set(pos, d.normalize()); camRC.near = 0.02; camRC.far = Math.max(0.05, len - 0.2);
      const hit = camRC.intersectObjects(cand, false).some(h => { const m = h.object.material; return m && !m.transparent && m.side !== THREE.BackSide; });
      if (!hit) return off;
    }
    return offs[offs.length - 1].clone().applyQuaternion(q);
  };
  // 车身坐标：+z 车头、+x 车左（副驾一侧）、+y 上
  const MAP_OFFS = [V(-0.2, 0.5, -0.55), V(0.25, 0.42, -0.45), V(0.0, 0.38, -0.5), V(0.3, 0.3, -0.25)];
  const RADIO_OFFS = [V(0.62, 0.05, 0.2), V(0.55, 0.12, -0.25), V(0.15, 0.2, 0.55), V(0.05, 0.25, -0.7)];
  // 枪口火光 + 弹道
  const flashM = new THREE.MeshBasicMaterial({ color: 0xffd090, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const flashes = [0, 1, 2, 3, 4].map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), flashM.clone()); m.userData.noBlock = true; L.scene.add(m); return { m, t: 0 }; });
  let fi = 0;
  const flashFix = { pos: V(), color: 0xffc070, I: 0, power: 1, r: 0.06, angle: 1.3, spotUp: 0.02, lens: null };
  S.outdoorFix.push(flashFix);
  const tracerM = new THREE.LineBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0, toneMapped: false });
  const tracerG = new THREE.BufferGeometry().setFromPoints([V(), V(0, 0, 1)]); const tracer = new THREE.Line(tracerG, tracerM); tracer.userData.noBlock = true; tracer.frustumCulled = false; L.scene.add(tracer);
  const muzzle = (p, big = 1) => { const f = flashes[fi++ % flashes.length]; f.m.position.copy(p); f.m.scale.setScalar(big); f.m.material.opacity = 1; f.t = 0.06; flashFix.pos.copy(p); flashFix.I = 9 * big; };
  // 灯：渠底平台的泛光 / 桥下灯（两下闷响后才亮）
  const platLights = S.outdoorFix.filter(f => f.pos.z < -13.5 && f.pos.z > -26 && f.pos.x > 5);
  const platI = platLights.map(f => f.I);
  const carBeam = { pos: V(-1.0, 1.0, 5.6), color: 0xfff0d6, I: 0, power: 1, r: 0.06, dir: V(0.25, -0.35, -1), angle: 0.55, spotUp: 0, lens: null };
  S.outdoorFix.push(carBeam);
  const SAFE = V(P.safe[0], P.platY, P.safe[1]), GLASS = V(P.glass[0] + 0.45, P.platY, P.glass[1]), DOOR = V(P.fireDoor[0], P.platY, P.fireDoor[1] + 0.9);
  const PIL = P.pillars.map(([x, z]) => [x - 0.3, P.platY, z - 0.3, x + 0.3, P.platY + 1.25, z + 0.3]);
  L.warmViews = views([[-0.6, 1.7, 9.6, -0.95, 1.24, 7.0, 45], [0.6, 1.7, 5.8, 3.55, 1.0, -1.7], [5.3, -0.4, -4.0, 5.3, -1.5, -14], [2.0, 1.8, -10.5, 1.2, 1.2, -15.5], [5.0, -0.5, -9.5, 3.0, 0.8, -18.5],
    [5.6, -0.6, -20.0, 10.8, 0.8, -22.0], [5.3, -0.9, -24.0, 5.3, -1.6, -25.2, 50], [5.4, -0.7, -31.6, 4.62, -0.75, -33, 45], [5.7, -0.6, -36.5, 5.7, -1.0, -39.9], [-6, 2, -30, 1.2, 1, -15.5]]);

  const waveDone = w => guards.filter(g => g.wave === w).every(g => g.st === 'gone' || g.st === 'retreat');
  L.dynSolids = () => {
    const out = [];
    if (W.wave === 1 && !waveDone(1)) out.push([4.4, -13.6, 6.2, -13.4]);
    if (W.wave === 2 && !waveDone(2)) out.push([4.4, -23.7, 6.2, -23.5]);
    if (W.gateDown) out.push([4.4, -8.75, 6.2, -8.45]);
    return out;
  };
  const seatHopper = on => {
    if (on) { const s = carSeat(car); hopper.place(s.x, s.z, car.rotation.y); hopper.root.position.y = s.y - 0.48; hopper.mounted = true; hopper.hold('drive', { instant: true }); }
    else { hopper.mounted = false; hopper.release(); hopper.place(P.hop0[0], P.hop0[1], Math.PI); }
  };
  const gunOn = on => {
    W.gun = on;
    if (on && !pistol.parent) toHand(hopper, 'r', pistol, V(0, 0, 0.04), L.scene);
    pistol.visible = on;
    L.uiEl.hp.classList.toggle('on', on); L.cross(on);
    if (!on) { L.aiming = false; L.aimLock = false; hopper.overlay(null); }
  };
  function guardsReset() {
    guards.forEach((g, k) => {
      g.st = 'off'; g.hits = 0; g.cd = 1.5 + k * 0.6; g.warn = 0; g.adv = 0; g.a.show(false); g.a.release(); g.a.overlay(null); g.a.mounted = false;
      g.wave = k < 2 ? 1 : 2;
      g.spot.set(...(k < 2 ? [P.guards1[k][0], 0, P.guards1[k][1]] : [P.guards2[k - 2][0], 0, P.guards2[k - 2][1]]));
      g.exit.set(...(k < 2 ? [-1.5 - k, 0, -27 - k] : [12.0, 0, -33 - k]));
      if (!gpist[k].parent) toHand(g.a, 'r', gpist[k], V(0, 0, 0.04), L.scene);
    });
  }
  B.setup = cp => {
    const i = CPS.indexOf(cp);
    hopper.release(); hopper.show(true); hopper.mounted = false;
    L.unreachAll(); guardsReset(); gunOn(false);
    W.hp = 100; W.hitT = -10; W.wave = 0; W.safe = false; W.wiped = false; W.matched = false; W.atDoor = false; W.mag = 8; W.reloadT = 0; W.flinch = 0; W.gateDown = i >= 3; W.water = false;
    W.radio = i >= 1;
    bag.visible = false; fromHand(hopper, bag, L.scene);
    van.visible = i >= 2; van.position.set(P.van1[0], 0, P.van1[1]); van.rotation.y = Math.atan2(P.van1[0] - P.van0[0], P.van1[1] - P.van0[1]);
    if (van.userData.headM) van.userData.headM.emissiveIntensity = i >= 2 ? 2 : 0;
    S.vanBeam.I = 0; S.gate.position.y = i >= 3 ? P.platY : 3.0; S.foam.material.opacity = 0; S.glassFog.material.opacity = 0.82;
    S.drainSign.rotation.z = i >= 2 ? 0.75 : 0.12;
    platLights.forEach((f, k) => { f.I = i >= 2 ? platI[k] : 0; });
    carBeam.I = i <= 1 ? 4 : 2.5; if (car.userData.headM) car.userData.headM.emissiveIntensity = 2.5;
    if (car.userData.door) car.userData.door.rotation.y = 0;
    state.pitch = -0.12;
    if (i === 0) seatHopper(true);
    if (i === 1) { seatHopper(false); state.yaw = yawTo(hopper.pos, P.sign[0], P.sign[1]); }
    if (i === 2) { hopper.place(5.3, -7.3, Math.PI); state.yaw = 0; platLights.forEach((f, k) => { f.I = platI[k]; }); }
    if (i === 3) { hopper.place(5.3, -27.6, Math.PI); state.yaw = 0; }
    L.uiEl.vig.style.opacity = '0';
  };
  L.onFail = () => { gunOn(false); for (const g of guards) g.a.overlay(null); };

  // ---- 1【可玩】留个回信时间：车内特写（麦克画的渠口图 → 肩台）→ 按下发话 → 照片和图装进防水袋 → 下车
  beats.push(async () => {
    L.phase = 'm20-1';
    au().fade('wind', 0.16, 2); au().fade('rain', 0.12, 2);
    await L.cine(async () => {
      L.card('第四幕 · 颠倒世界', '回水渠', '霍金斯实验室西南排水渠 · 1983 年 11 月 8 日 23:10');
      const mOff = clearOff(mapPaper.position, mapPaper.position, MAP_OFFS, [mapPaper]);
      await L.shot({ pos: () => mapPaper.position.clone().add(mOff), look: () => mapPaper.position.clone(), mm: 50, dur: 3.0, ap: 0.6, focus: 0.75, subject: [mapPaper] });
      L.cardOff();
      // 镜头从图移到肩台
      const hh = hopper.head(V()), rOff = clearOff(hh, hh.clone().add(V(0.15, -0.25, 0)), RADIO_OFFS);
      await L.shot({ pos: () => hopper.head(V()).add(rOff), look: () => hopper.head(V()).add(V(0.15, -0.25, 0)), mm: 50, dur: 1.4, ap: 0.5 });
    });
    L.canMove = false;
    L.objective('按下发话，向调度报位置（E）');
    W.waitE = true;
    await L.until(() => W.radio);
    W.waitE = false; L.objective('');
    hopper.play('radio'); au().ev.radio();
    await L.cine(async () => {
      await L.say('霍普', '实验室西南，B3 回水口。我从这里进去。零点二十分给你回信。');
      au().ev.radio();
      await L.say('调度', 'B3，零点二十分。没回呢？');
      await L.say('霍普', '叫鲍威尔在渠口等等。保持电台接通，让他留在外头。');
      au().ev.radioEnd();
      // 照片和图装进防水袋，扣在外套里
      bag.visible = true; toHand(hopper, 'r', bag, V(0, 0.02, 0.08), L.scene); mapPaper.visible = false; au().ev.papers();
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.6, -0.2, -0.45)), look: () => bag.getWorldPosition(V()), mm: 45, dur: 1.4, ap: 0.5 });
      bag.visible = false;
      au().ev.carDoor(true); if (car.userData.door) await L.tween(0.5, k => { car.userData.door.rotation.y = (car.userData.doorSign || -1) * k; });
      seatHopper(false);
      // 推门后切肩后，车灯照出一只松开的排水口标牌
      await L.shot({ pos: () => hopper.head(V()).add(V(0.35, 0.15, 1.6)), look: V(P.sign[0], 0.95, P.sign[1]), mm: 40, dur: 2.0, ap: 0.15 });
      au().ev.carDoor(false); if (car.userData.door) car.userData.door.rotation.y = 0;
    });
    W.radio = true;
  });

  // ---- 2【混合】白车到渠边：两下闷响露出安全平台 → 沿平台下行 → 无警徽白车、三道斜纹、指向霍普的外套 → 枪响
  beats.push(async () => {
    L.phase = 'm20-2';
    L.handsFree();
    L.objective('走到渠岸');
    L.mark(V(4.0, 1.4, -1.4));
    await L.until(() => hopper.pos.x > 2.6 && hopper.pos.z < 1.0);
    L.mark(null);
    // 镜头贴水横移：两下闷响后露出安全平台
    await L.cine(async () => {
      au().ev.thud();
      await L.shot({ pos: V(7.9, -2.6, -2.6), pos2: V(7.9, -2.55, -10), look: V(5.3, -2.3, -6), look2: V(5.3, -2.0, -16), mm: 30, dur: 3.0, ap: 0.12 });
      au().ev.thud(); platLights.forEach((f, k) => { f.I = platI[k]; }); au().ev.lockClick();
      await L.wait(0.6);
    });
    L.handsFree();
    L.objective('沿安全台阶下到渠底平台');
    L.mark(V(5.3, -0.6, -5.5));
    await L.until(() => hopper.pos.z < -5.6 && hopper.pos.x > 4.4);
    L.mark(null); L.objective('');
    await L.cine(async () => {
      hopper.want = null; hopper.place(5.3, Math.min(hopper.pos.z, -6.0));
      // 上方一辆无警徽的白色保全车开进画面，门侧三道斜纹在探照灯下闪过
      van.visible = true; if (van.userData.headM) van.userData.headM.emissiveIntensity = 2.5;
      const a = V(P.van0[0], 0, P.van0[1]), b = V(P.van1[0], 0, P.van1[1]);
      van.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); au().fade('engine', 0, 0); L.engineGain = 0.35; L.engineSpeed = 6;
      L.shot({ pos: V(5.0, -1.25, -6.6), look: () => van.position.clone().add(V(0, 1.2, 0)), mm: 32, dur: 4.2, ap: 0.1, subject: van.children }).catch(() => {});
      await L.tween(4.0, k => { van.position.lerpVectors(a, b, 1 - (1 - k) * (1 - k)); S.vanBeam.pos.copy(van.position).add(V(0, 2.6, 0)); S.vanBeam.I = 6; S.vanBeam.dir = V(0.6, -0.5, 0.3); }, x => x);
      L.engineGain = 0.08; L.engineSpeed = 1;
      await L.shot({ pos: V(P.van1[0] + 2.6, 1.3, P.van1[1] + 1.2), look: V(P.van1[0], 1.3, P.van1[1] - 0.4), mm: 45, dur: 1.6, ap: 0.3, subject: van.children });
      au().ev.carDoor(true);
      const [g0, g1] = guards;
      g0.a.show(true); g1.a.show(true);
      g0.a.place(P.van1[0] + 1.4, P.van1[1] - 0.6, Math.PI / 2); g1.a.place(P.van1[0] + 1.3, P.van1[1] + 0.9, Math.PI / 2);
      L.go(g0.a, 3.6, -15.2, 1.4, 2.2).catch(() => {}); L.go(g1.a, 3.4, -13.2, 1.4, 2.2).catch(() => {});
      await L.wait(1.6);
      g0.a.face(hopper.pos.x, hopper.pos.z); g1.a.face(hopper.pos.x, hopper.pos.z);
      // 一人对照夹板上的假尸转运批次，指向霍普外套
      L.reach(CR, () => g0.a.head(V()).add(V(0.3, -0.25, 0)).lerp(hopper.head(V()).add(V(0, -0.35, 0)), 0.35), () => g0.a.pos.clone().add(V(0.2, 0.8, -0.5)));
      await L.shot({ pos: V(5.0, -0.6, -11.2), look: L.head(g0.a), mm: 50, dur: 0.1, ap: 0.3 });
      await L.say('保全队长', '冷藏室的东西收回了。他手上还有照片。');
      L.unreach(CR);
      // 霍普举起空手说明身份
      hopper.face(g0.a.pos.x, g0.a.pos.z);
      L.reach(HR, () => hopper.head(V()).add(V(0.25, 0.25, 0)), () => hopper.pos.clone().add(V(0.6, 1.0, 0.3)), 0.9);
      L.reach(HL, () => hopper.head(V()).add(V(-0.25, 0.25, 0)), () => hopper.pos.clone().add(V(-0.6, 1.0, 0.3)), 0.9);
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.9, 0.0, -1.5)), look: L.head(hopper), mm: 45, dur: 0.1, ap: 0.3 });
      await L.say('霍普', '我在走县里的案子。放下枪。');
      // 枪响，路牌被打得偏向一侧
      g1.a.overlay('aim_pistol'); await L.wait(0.35);
      muzzle(gpist[1].getWorldPosition(V()), 1.2); au().ev.snap(); au().ev.doorShut(); L.shake = 0.08;
      await L.tween(0.25, k => { S.drainSign.rotation.z = lerp(0.12, 0.75, k); });
      au().ev.clang(0.6);
      L.unreach(HR); L.unreach(HL);
      // 镜头拉回原来的肩后位置，正式交还枪战操作
      await L.shot({ pos: () => hopper.head(V()).add(V(0.4, 0.2, 1.8)), look: () => hopper.head(V()).add(V(0, -0.2, -3)), mm: 30, dur: 1.0, ap: 0.1 });
    });
  });

  // ---- 3【可玩】证物过渠：两段枪战（命中可读的街机目标 → 敌人中断推进、退到画外）→ 安全平台：袋口扣紧
  beats.push(async () => {
    L.phase = 'm20-3';
    van.visible = true; S.vanBeam.I = 0;
    const [g0, g1] = guards;
    for (const g of [g0, g1]) { g.a.show(true); g.st = 'enter'; g.a.walkTo(g.spot.x, g.spot.z, 1.6).catch(() => {}); }
    if (L.cp === 'stairs' && g0.a.pos.distanceTo(V(3.6, 0, -15.2)) > 1) { g0.a.place(3.6, -15.2); g1.a.place(3.4, -13.2); }
    W.wave = 1; W.hp = 100;
    L.handsFree(); gunOn(true);
    L.objective('护住证物过渠<br><span style="font-size:12px;color:#9fb0aa">右键瞄准 · 左键开枪 · 躲在混凝土墩后面</span>');
    L.hintFlash('命中就会把他们压回去 — 敌人退开后，从露出的平台过去', 4);
    await L.until(() => waveDone(1));
    L.toast('第一组退开了');
    L.objective('沿平台往下走<br><span style="font-size:12px;color:#9fb0aa">躲在混凝土墩后面 · 渠水别踩</span>');
    await L.until(() => hopper.pos.z < -15.5);
    W.wave = 2;
    for (const g of guards.slice(2)) { g.a.show(true); g.a.place(g.spot.x + 0.4, g.spot.z - 6); g.st = 'enter'; g.a.walkTo(g.spot.x, g.spot.z, 1.8).catch(() => {}); }
    au().ev.carDoor(false);
    L.objective('对岸又上来两个 — 把他们压回去');
    await L.until(() => waveDone(2));
    L.toast('对岸的人退到了画外');
    L.objective('到安全平台');
    L.mark(SAFE.clone().add(V(0, 1.9, 0)));
    await L.until(() => Math.hypot(hopper.pos.x - SAFE.x, hopper.pos.z - SAFE.z) < 1.1);
    L.mark(null); L.objective(''); gunOn(false);
    await L.cine(async () => {
      // 霍普屈身把袋口扣紧，确认照片和图纸都在
      hopper.want = null; hopper.hold('search');
      bag.visible = true; toHand(hopper, 'r', bag, V(0, 0.02, 0.08), L.scene);
      await L.shot({ pos: () => hopper.pos.clone().add(V(0.7, 0.75, 0.65)), look: () => bag.getWorldPosition(V()), mm: 50, dur: 1.8, ap: 0.6 });
      au().ev.papers(); bag.visible = false; hopper.release();
      au().ev.radio(); hopper.play('radio');
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.7, 0.0, -0.8)), look: L.head(hopper), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('霍普（肩台）', '调度，有人朝我开枪。实验室承包商的白车，车门三道杠。他们想拿照片。');
      au().ev.radio();
      await L.say('调度', '收到。镇上另有一套。鲍威尔去你说的渠口。');
      au().ev.radioEnd();
    });
  });

  // ---- 4【混合】水盖过去：渠阀进入排水周期、防护栅落下 → 擦去施工图玻璃上的水汽，对出两处 → 防火门
  beats.push(async () => {
    L.phase = 'm20-4';
    await L.cine(async () => {
      // 远端翻起一片白水；院外的队员被水声和停落的防护栅挡在外侧
      au().ev.drag(); au().fade('wind', 0.4, 0.5);
      L.shot({ pos: V(5.3, -0.9, -21.5), look: V(7.8, -2.9, -25.5), mm: 32, dur: 2.0, ap: 0.1 }).catch(() => {});
      await L.tween(2.0, k => { S.foam.material.opacity = 0.75 * k; });
      au().ev.clang(0.8); au().ev.thud();
      L.shot({ pos: V(5.4, -0.9, -13.0), look: V(5.3, -1.0, -8.6), mm: 35, dur: 1.4, ap: 0.1, subject: S.gate.children }).catch(() => {});
      await L.tween(0.9, k => { S.gate.position.y = lerp(3.0, P.platY, k * k); });
      W.gateDown = true; L.shake = 0.06; au().ev.doorShut();
      for (const g of guards) { g.st = 'gone'; g.a.show(false); }
      await L.wait(0.6);
      au().fade('wind', 0.16, 1.5);
    });
    L.handsFree();
    L.objective('进检修廊，看墙上的施工图');
    L.mark(V(P.glass[0] + 0.1, P.platY + 2.0, P.glass[1]));
    L.addInteract({ pos: V(P.glass[0] + 0.1, P.platY + 1.4, P.glass[1]), r: 1.6, cone: 1.2, label: '擦掉玻璃上的水汽', on: () => !W.wiped, use: () => { W.wiped = 'go'; } });
    await L.until(() => !!W.wiped);
    L.clearInteract(); L.mark(null); L.objective('');
    L.canMove = false;
    hopper.face(P.glass[0], P.glass[1]);
    L.reach(HL, () => V(P.glass[0] + 0.08, P.platY + 1.45, P.glass[1] + 0.2), () => hopper.pos.clone().add(V(0, 0.9, 0.5)));
    L.shot({ pos: () => hopper.head(V()).add(V(0.25, 0.05, 0.45)), look: V(P.glass[0], P.platY + 1.45, P.glass[1]), mm: 40, dur: 0.1, ap: 0.3 });
    au().ev.drag();
    await L.tween(1.2, k => { S.glassFog.material.opacity = 0.82 * (1 - k); });
    L.unreach(HL); W.wiped = true;
    await drawing();
    await L.cine(async () => {
      au().ev.radio(); hopper.play('radio');
      await L.shot({ pos: () => hopper.head(V()).add(V(0.6, 0.0, -0.7)), look: L.head(hopper), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('霍普', '我进了 B3。墙上有图，学校旧回路接到这里。');
      au().ev.radio();
      await L.say('调度', '听清。零点二十分，回原频道。');
      au().ev.radioEnd();
    });
    L.handsFree();
    L.objective('走到地下防火门外');
    L.mark(DOOR.clone().add(V(0, 2.1, 0)));
    await L.until(() => hopper.pos.distanceTo(DOOR) < 1.4);
    L.mark(null); L.objective('');
    await L.cine(async () => {
      // 门缝透来有节奏的红色指示光；格栅上方的实验室夜班还在推车
      await L.shot({ pos: () => hopper.head(V()).add(V(0.4, 0.1, 1.2)), look: V(P.fireDoor[0], P.platY + 0.4, -39.9), mm: 40, dur: 2.2, ap: 0.2 });
      au().ev.cartRoll(2.0);
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.3, -0.1, -0.5)), look: V(P.fireDoor[0], P.platY + 2.6, -38.6), mm: 35, dur: 1.6, ap: 0.2 });
      await L.say('霍普', '前头有人。我等下一班走过去。');
    });
    L.fade(true, 1400); await L.wait(1.5);
    L.card('', '', '1983 年 11 月 9 日 00:05'); await L.wait(2.2); L.cardOff();
  });
  // 施工图：在同一张图上对出「学校体育馆 · 旧回路」和「实验室环室 · B3」
  function drawing() {
    return new Promise((res, rej) => {
      const ep = L.epoch;
      const { box, close } = L.panel();
      box.innerHTML = `<h3>HNL 旧检修回路 · 总图（擦开水汽的那一块）</h3>
        <div class="doc" style="background:#20345a;color:#d8e4f0;font-family:'Courier New','Microsoft YaHei'">
          <span class="it" data-k="x1">OUTFALL SW</span><span class="it" data-k="a">学校体育馆 · 旧回路</span> ─ ─ CKT 7-B3 / 0419 ─ ─ <span class="it" data-k="b">实验室环室 · B3</span><span class="it" data-k="x2">泵房 · P2</span></div>
        <div class="msg">在同一张图上找出两端：学校体育馆的旧回路，接到实验室哪里。</div>`;
      const msg = box.querySelector('.msg'), got = {};
      box.querySelectorAll('.it').forEach(el => el.onclick = () => {
        if (L.epoch !== ep) return;
        const k = el.dataset.k;
        if (k === 'a' || k === 'b') { got[k] = 1; el.classList.add('done'); au().ev.papers();
          if (got.a && got.b) { W.matched = true; msg.textContent = '学校体育馆的旧回路，一路接到实验室环室 B3 —— 和体育馆柜子上拓下来的编号一致。'; setTimeout(() => { close(); if (L.epoch === ep) res(); }, 1500); }
          else msg.textContent = got.a ? '一端是学校体育馆。另一端呢？' : '一端是实验室环室 B3。另一端呢？'; }
        else { el.classList.add('bad'); msg.textContent = '这是排水口 / 泵房，不是旧回路的两端。'; setTimeout(() => el.classList.remove('bad'), 700); }
      });
      L.drawApi = { click: k => { const el = box.querySelector(`.it[data-k="${k}"]`); if (el) el.onclick(); } };
      const chk = setInterval(() => { if (L.epoch !== ep) { clearInterval(chk); close(); rej(ABORT); } else if (!L.panelOpen) clearInterval(chk); }, 200);
    });
  }

  // ---------------------------------------------------------------- 枪战
  const rayBox = (o, d, b) => { let t0 = 0, t1 = 1e9; for (let k = 0; k < 3; k++) { const a = 'xyz'[k], inv = 1 / (d[a] || 1e-9); let ta = (b[k] - o[a]) * inv, tb = (b[k + 3] - o[a]) * inv; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t1 < t0) return Infinity; } return t0; };
  const raySphere = (o, d, c, r) => { const oc = _v4.copy(o).sub(c), b = oc.dot(d), q = oc.lengthSq() - r * r, h = b * b - q; if (h < 0) return Infinity; const t = -b - Math.sqrt(h); return t > 0 ? t : Infinity; };
  const BRIDGE = [2.8, -0.3, P.bridgeZ - 0.8, 11.2, 0.0, P.bridgeZ + 0.8];
  function fire() {
    if (!W.gun || !L.canMove || L.failing) return;
    if (W.reloadT > 0) return;
    W.aimT = 1.0; W.fired++;
    const o = cam.position.clone(), d = cam.getWorldDirection(V());
    const mz = pistol.userData.muzzle ? pistol.userData.muzzle.getWorldPosition(V()) : hopper.head(V()).add(V(0, -0.3, 0));
    muzzle(mz, 0.8); au().ev.snap(); au().ev.doorShut(); L.shake = Math.max(L.shake, 0.035);
    let best = 60, hitG = null;
    for (const b of PIL.concat([BRIDGE])) { const t = rayBox(o, d, b); if (t < best) best = t; }
    for (const g of guards) {
      if (!g.a.vis || (g.st !== 'fight' && g.st !== 'enter')) continue;
      const c = g.a.pos.clone().add(V(0, 1.2, 0)), h = g.a.head(V());
      const t = Math.min(raySphere(o, d, c, 0.34), raySphere(o, d, h, 0.17));
      if (t < best) { best = t; hitG = g; }
    }
    const end = o.clone().addScaledVector(d, best);
    tracerG.setFromPoints([mz, end]); tracerM.opacity = 0.9;
    if (hitG) {
      hitG.hits++; W.hits++; L.cross(true, 'hit'); setTimeout(() => L.cross(W.gun), 140);
      au().ev.thud(); hitG.cd = Math.max(hitG.cd, 1.4); hitG.adv = 0; hitG.a.root.rotation.z = 0.25;
      if (hitG.hits >= 2) { hitG.st = 'retreat'; hitG.a.overlay(null); hitG.a.walkTo(hitG.exit.x, hitG.exit.z, 3.2).then(() => { hitG.st = 'gone'; hitG.a.show(false); }).catch(() => {}); }
    }
    if (--W.mag <= 0) { W.reloadT = 1.3; L.toast('换弹匣'); au().ev.keys(0.3); }
  }
  const covered = (from, to) => { const d = to.clone().sub(from), len = d.length(); d.normalize(); for (const b of PIL) if (rayBox(from, d, b) < len) return true; return false; };
  function updateGuards(dt) {
    for (const g of guards) {
      const a = g.a;
      a.root.rotation.z *= Math.max(0, 1 - dt * 6);
      if (g.st === 'enter' && !a.want) g.st = 'fight';
      if (g.st !== 'fight' || L.inCine || !W.gun) { if (g.st !== 'fight') g.warn = 0; continue; }
      a.face(hopper.pos.x, hopper.pos.z); a.overlay('aim_pistol');
      // 推进：慢慢沿岸往霍普那边压
      g.adv = Math.min(3, g.adv + dt * 0.18);
      const tz = g.spot.z + Math.sign(hopper.pos.z - g.spot.z) * g.adv;
      a.pos.z += (tz - a.pos.z) * Math.min(1, dt * 0.8);
      g.cd -= dt;
      g.warn = g.cd < 0.7 ? 1 : 0;
      if (g.cd <= 0) {
        g.cd = 1.8 + Math.random() * 1.0;
        const from = gpist[guards.indexOf(g)].getWorldPosition(V());
        muzzle(from, 1); au().ev.snap(); au().ev.doorShut();
        const tgt = hopper.pos.clone().add(V(0, 1.25, 0));
        if (!covered(from, tgt) && Math.random() < 0.55) hurt(16);
      }
    }
  }
  function hurt(n) {
    W.hp -= n; W.hitT = L.t; W.flinch = 1; L.shake = Math.max(L.shake, 0.09);
    au().ev.heartbeat(1); au().ev.slip();
    L.uiEl.vig.style.opacity = '0.85';
    if (W.hp <= 0 && !L.failing) { W.hp = 0; hopper.hold('slump'); L.fail('霍普中弹倒下了 — 证物差点被他们抢走', 'stairs'); }
  }
  B.onMouse = e => {
    if (!W.gun) return false;
    if (e.button === 0) { fire(); return true; }
    if (e.button === 2) { L.aiming = true; return true; }
    return false;
  };
  B.onMouseUp = e => { if (e.button === 2) L.aiming = false; };
  B.onKey = e => {
    if (W.waitE && e.code === 'KeyE' && !e.repeat) { W.radio = true; return true; }
    if (W.gun && e.code === 'KeyR' && !e.repeat && W.mag < 8 && W.reloadT <= 0) { W.reloadT = 1.3; L.toast('换弹匣'); return true; }
    return false;
  };
  B.update = dt => {
    if (W.waitE) L.hint('E 按下发话'); else if (L.el.hint.textContent === 'E 按下发话') L.hint('');
    for (const f of flashes) { if (f.t > 0) { f.t -= dt; f.m.material.opacity = Math.max(0, f.t / 0.06); } else f.m.material.opacity = 0; }
    flashFix.I *= Math.max(0, 1 - dt * 30);
    tracerM.opacity *= Math.max(0, 1 - dt * 20);
    if (W.reloadT > 0) { W.reloadT -= dt; if (W.reloadT <= 0) W.mag = 8; }
    if (W.gun) {
      updateGuards(dt);
      W.aimT = Math.max(0, W.aimT - dt);
      const aim = L.aiming || W.aimT > 0;
      L.aimLock = aim; hopper.overlay(aim ? 'aim_pistol' : null);
      if (L.t - W.hitT > 3 && W.hp < 100) W.hp = Math.min(100, W.hp + dt * 8);
      L.uiEl.hp.querySelector('i').style.width = W.hp + '%';
      // 伤害预警：举枪瞄着霍普的人枪口一闪一闪（看得见），同时有短促的提示音
      for (const g of guards) if (g.warn && g.a.vis) { const k = guards.indexOf(g); const p = gpist[k].getWorldPosition(V()); if (Math.sin(L.t * 30) > 0.3) { const f = flashes[4]; f.m.position.copy(p); f.m.material.opacity = 0.45; f.m.scale.setScalar(0.5); f.t = 0.02; } if (!g.beeped) { g.beeped = true; au().ev.tap(0.5); } } else g.beeped = false;
      // 踩进渠水 = 被排水卷回去
      if (!L.failing && hopper.pos.x > 6.18 && hopper.pos.z < -8 && hopper.pos.z > P.tunnelZ) L.fail('踩进了渠水 — 被排水卷回了渠口', 'stairs');
    }
    const vo = +L.uiEl.vig.style.opacity || 0; if (vo > 0) L.uiEl.vig.style.opacity = Math.max(0, vo - dt * 1.6).toFixed(2);
    W.flinch = Math.max(0, W.flinch - dt * 3);
    if (W.flinch > 0 && hopper.bones && hopper.bones.chest) hopper.bones.chest.rotateX(-0.22 * W.flinch);
  };
  B.debug = () => ({ W: { hp: Math.round(W.hp), wave: W.wave, gun: !!W.gun, fired: W.fired, hits: W.hits, mag: W.mag, wiped: W.wiped, matched: W.matched },
    guards: guards.map(g => ({ st: g.st, hits: g.hits, p: g.a.pos.toArray().map(v => +v.toFixed(1)) })), hopper: hopper.pos.toArray().map(v => +v.toFixed(2)) });
  L.testPts = { bank: () => V(4.0, 0, -1.2), ramp: () => V(5.3, 0, -6.0), safe: () => SAFE.clone(), glass: () => GLASS.clone(), door: () => DOOR.clone() };
  L.gunTest = { fire, guards, hurt, aimAt: g => { const h = g.a.pos.clone().add(V(0, 1.2, 0)); const c = cam.position; state.yaw = Math.atan2(-(h.x - c.x), -(h.z - c.z)); state.pitch = Math.atan2(h.y - c.y, Math.hypot(h.x - c.x, h.z - c.z)); } };
  L.start(CPS.includes(api.from) ? api.from : 'car');
  return L;
}
