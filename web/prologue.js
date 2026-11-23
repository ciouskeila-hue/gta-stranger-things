// prologue.js — 序章 m00「逃出实验室」：十一｜1983-11-07 20:22–20:42
//
// 节拍（按剧本）：
//   00A【演出】腕带特写 → 移焦穿过观察玻璃；布伦纳把钢块推回白线，门从外面锁上
//   00B【可玩】坐着用念力把钢块推过白线（蓄力 / 推 / 松手；撑太久会透支）
//   00C【演出】布伦纳托住她；下层三声等距沉响；玻璃下沿掠过红光；押送员开门
//   00D【混合】转运走廊：押送员回电台时躲进布柜凹位，用念力把空布车推下坡引开他
//   00E【可玩】维修门在回弹：用念力把门内的支杆压进地上的停靠槽，侧身钻出去
//   00F【可玩】白车车灯扫着服务车道；把西南围栏脱开的下半截网片顶到树根上钻过去
//   00G【混合】顺着雨棚灯跑下树坡，钻进公路涵洞；白车的车灯从上面扫过 → 片名 → 日期卡
//
// 检查点：试验完成（走廊开始）、越过维修门、越过围栏。被完全发现就从最近的检查点重来。
// 演出都能跳过（退格），但交给玩家的操作（滑块、布车、支杆、网片、涵洞）必须自己完成。
import * as THREE from './vendor/three.module.min.js';
import { buildPrologueSet } from './prologue-set.js';
import { createPost } from './prologue-post.js';
import { createPrologueAudio } from './prologue-audio.js';
import { prepareBake } from './prologue-bake.js';
import { warmShaders } from './shader-warm.js';

const FIX_I = 5;                                           // 一盏格栅灯盘正下方的发光强度（坎德拉；绝对值只和曝光有关）
const RT_GAIN = 1, LENS_GAIN = 1, HEMI_IN = 0.35;          // 实时灯（只照角色 / 会动的东西）相对烘焙的比例、灯罩亮度、角色的环境补光
const ENV_IN = 0.14, ENV_OUT = 0.006;                      // 反射环境（RoomEnvironment）强度：室内 / 夜间室外
const EXPO_OUT = 2.2;                                      // 夜间室外的曝光补偿
// 室外夜景：天光 / 月光 / 雾 / 曝光 / 机位补光（P.OUT 可在调试时改）
const OUT = { hemi: 0.07, moon: 0.45, fog: 0.022, expo: 2.05, fill: 0.12 };

const DEG = Math.PI / 180;
const fovOf = mm => 2 * Math.atan(12 / mm) / DEG;       // 全画幅等效焦距 → 垂直视角
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const ease = x => x * x * (3 - 2 * x);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ABORT = { abort: true };

const CSS = `
body.prologue #hud,body.prologue #minimap,body.prologue #log,body.prologue #quest,body.prologue #hpbar,body.prologue #crosshair,body.prologue #prompt,body.prologue #cine,body.prologue #touchUI,body.prologue #touchToggle,body.prologue #heroMenu,body.prologue #actMenu{display:none!important}
#pro{position:fixed;inset:0;pointer-events:none;z-index:30;font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif;color:#e9ecef}
#pro .lb{position:absolute;left:0;right:0;height:0;background:#000;transition:height .7s ease}
#pro .lb.t{top:0}#pro .lb.b{bottom:0}#pro.cine .lb{height:10.5vh}
#pro .cap{position:absolute;left:4vw;top:13vh;font:500 15px/1.6 "Courier New",monospace;letter-spacing:2px;color:#d7dccf;text-shadow:0 0 8px rgba(0,0,0,.9);opacity:0;transition:opacity .8s}
#pro .sub{position:absolute;left:50%;bottom:13vh;transform:translateX(-50%);max-width:70vw;text-align:center;font-size:20px;line-height:1.55;text-shadow:0 2px 6px #000,0 0 2px #000;opacity:0;transition:opacity .25s}
#pro .sub b{font-weight:600;margin-right:.6em}
#pro .obj{position:absolute;right:3.5vw;top:4vh;max-width:30vw;text-align:right;font-size:14px;line-height:1.6;color:#cfd6d0;text-shadow:0 1px 4px #000;opacity:0;transition:opacity .5s}
#pro .obj i{display:block;font-style:normal;font-size:11px;letter-spacing:3px;color:#8fa2a0}
#pro .hint{position:absolute;left:50%;bottom:22vh;transform:translateX(-50%);font-size:13px;letter-spacing:1px;color:#e8efe9;background:rgba(0,0,0,.45);padding:6px 14px;border-radius:4px;opacity:0;transition:opacity .3s;white-space:nowrap}
#pro .ret{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;opacity:0;transition:opacity .2s}
#pro .ret::before{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(var(--c,#bff) calc(var(--p,0)*1turn), rgba(255,255,255,.12) 0);
  -webkit-mask:radial-gradient(circle, transparent 62%, #000 64%, #000 70%, transparent 72%);mask:radial-gradient(circle, transparent 62%, #000 64%, #000 70%, transparent 72%)}
#pro .ret::after{content:"";position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px;border-radius:50%;background:var(--c,#bff);box-shadow:0 0 6px var(--c,#bff)}
#pro .sus{position:absolute;left:50%;top:6vh;width:220px;height:6px;margin-left:-110px;background:rgba(255,255,255,.12);border-radius:3px;opacity:0;transition:opacity .3s;overflow:hidden}
#pro .sus div{height:100%;width:0;background:linear-gradient(90deg,#d9c27a,#e0402a)}
#pro .sus span{position:absolute;top:10px;left:0;right:0;text-align:center;font-size:11px;letter-spacing:4px;color:#e9d9c0}
#pro .toast{position:absolute;left:4vw;bottom:7vh;font-size:12px;letter-spacing:3px;color:#b9c6be;opacity:0;transition:opacity .6s}
#pro .fade{position:absolute;inset:0;background:#000;opacity:0;transition:opacity .6s}
#pro .title{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;opacity:0;transition:opacity 1.4s;background:#000}
#pro .title .t1{font:700 120px/1 "Songti SC","SimSun","STSong",serif;letter-spacing:.35em;margin-left:.35em;color:transparent;-webkit-text-stroke:2px #e8291c;
  text-shadow:0 0 18px rgba(232,41,28,.75),0 0 46px rgba(232,41,28,.45),0 0 90px rgba(232,41,28,.25)}
#pro .title .bar{width:56vw;max-width:720px;height:3px;background:#e8291c;box-shadow:0 0 14px #e8291c;margin:22px 0}
#pro .title .t2{font:400 18px/1.8 serif;letter-spacing:.6em;color:#e8291c;opacity:.85}
#pro .date{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:400 22px/1.8 "Courier New",monospace;letter-spacing:4px;color:#e6e6e0;opacity:0;transition:opacity 1s;background:#000;text-align:center}
`;

export function createPrologue(api) {
  const { renderer, camera, keys, state } = api;
  const P = {
    active: true, phase: 'boot', epoch: 0, skipping: false, inCine: false,
    canMove: false, camMode: 'cine', seatYaw0: 0, t: 0, sus: 0, cp: 'intro',
    timers: [], conds: [], tweens: [], shots: null, shake: 0, log: [],
  };
  window.__pro = P;
  // 启动分段计时（ms）：建场景 / 合并烘焙网格 / 套光照贴图 / 编着色器
  const TM = P.timing = {}; let _tm = performance.now();
  const tmark = k => { const n = performance.now(); TM[k] = Math.round(n - _tm); _tm = n; };

  // ---------------------------------------------------------------- set / post / audio
  const S = buildPrologueSet(renderer);
  tmark('buildSet');
  const scene = S.scene;
  // 室内静态网格：合并 + 第二套 UV；有烘好的光照贴图就套上
  const BK = prepareBake(scene);
  tmark('prepareBake');
  const lensMats = S.fixtures.filter(f => f.lens).map(f => f.lens.material);
  function bakeLights() {
    const out = [];
    for (const f of S.fixtures) {
      const col = new THREE.Color(f.color).toArray().map(v => +v.toFixed(4));
      const I = (f.I || FIX_I) * (f.power ?? 1);
      if (f.lens) {
        const p = f.lens.getWorldPosition(V()), pr = f.lens.geometry.parameters;
        out.push({ type: 'area', pos: [p.x, p.y - 0.006, p.z].map(v => +v.toFixed(3)), w: pr.width, h: pr.height, rotY: f.lens.parent.rotation.y, color: col, I });
      } else out.push({ type: 'point', pos: f.pos.toArray().map(v => +v.toFixed(3)), color: col, I, r: 0.06 });
    }
    return out;
  }
  P.bake = BK;
  P.bakeExport = () => BK.exportForBlender(bakeLights(), lensMats);
  P.baked = false;
  let lmDone, lmDoneFlag = false; const lmReady = new Promise(r => { lmDone = () => { lmDoneFlag = true; r(); }; }); setTimeout(() => lmDone(), 40000);
  fetch('./assets/prologue/lightmap.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(meta => {
    if (!meta || meta.hash !== BK.hash) { if (meta) console.warn('prologue lightmap stale', meta.hash, BK.hash); warmShaders(renderer, scene, camera, { label: 'prologue' }).then(ms => { TM.warmShaders = ms; lmDone(); }); return; }
    new THREE.TextureLoader().load('./assets/prologue/lightmap_0.png?v=' + meta.stamp, tex => { const t0 = performance.now(); P.baked = BK.applyLightmap(tex, meta); P.bakeMeta = meta; TM.applyLightmap = Math.round(performance.now() - t0);
      warmShaders(renderer, scene, camera, { label: 'prologue' }).then(ms => { TM.warmShaders = ms; lmDone(); }); }, undefined, () => warmShaders(renderer, scene, camera, { label: 'prologue' }).then(() => lmDone()));
  }).catch(() => { warmShaders(renderer, scene, camera, { label: 'prologue' }).then(() => lmDone()); });
  const post = createPost(renderer);
  P.S = S; P.post = post; P.scene = scene;
  let audio = null;
  const NOAUD = { ev: new Proxy({}, { get: () => () => {} }), fade() {}, update() {}, stopAll() {} };
  const au = () => (audio || (audio = createPrologueAudio()) || NOAUD);
  const prevFar = camera.far, prevNear = camera.near, prevFov = camera.fov;
  camera.near = 0.04; camera.far = 220; camera.updateProjectionMatrix();

  // ---------------------------------------------------------------- UI
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const ui = document.createElement('div'); ui.id = 'pro';
  ui.innerHTML = '<div class="lb t"></div><div class="lb b"></div><div class="cap"></div><div class="sub"></div>'
    + '<div class="obj"></div><div class="hint"></div><div class="ret"></div><div class="sus"><div></div><span>被注意</span></div>'
    + '<div class="toast"></div><div class="fade"></div>'
    + '<div class="title"><div class="bar"></div><div class="t1">霍金斯</div><div class="bar"></div><div class="t2">第 一 季</div></div><div class="date"></div>';
  document.body.appendChild(ui);
  document.body.classList.add('prologue');
  const $ = s => ui.querySelector(s);
  const el = { cap: $('.cap'), sub: $('.sub'), obj: $('.obj'), hint: $('.hint'), ret: $('.ret'), sus: $('.sus'), susBar: $('.sus div'), toast: $('.toast'), fade: $('.fade'), title: $('.title'), date: $('.date') };
  const COLORS = { '十一': '#ffb0a6', '布伦纳': '#c9d7ff', '值班技师': '#bfe6c8', '押送员': '#f1d9a4', '清运员': '#e6d0f0', '电台': '#9fc4c4' };
  let subUntil = 0, subAdvance = null;
  function showSub(who, text) {
    el.sub.innerHTML = who ? `<b style="color:${COLORS[who.replace(/（.*）/, '')] || '#fff'}">${who}</b>${text}` : text;
    el.sub.style.opacity = '1';
  }
  function hideSub() { el.sub.style.opacity = '0'; }
  function objective(t, tag = '目标') { el.obj.innerHTML = t ? `<i>${tag}</i>${t}` : ''; el.obj.style.opacity = t ? '1' : '0'; }
  function hint(t) { el.hint.textContent = t || ''; el.hint.style.opacity = t ? '1' : '0'; }
  function toast(t) { el.toast.textContent = t; el.toast.style.opacity = '1'; clearTimeout(toast._t); toast._t = setTimeout(() => { el.toast.style.opacity = '0'; }, 2600); }
  function caption(t) {
    el.cap.textContent = ''; el.cap.style.opacity = '1';
    let i = 0; clearInterval(caption._t);
    caption._t = setInterval(() => { el.cap.textContent = t.slice(0, ++i) + (i < t.length ? '▌' : ''); if (i >= t.length) clearInterval(caption._t); }, 55);
  }
  function letterbox(on) { ui.classList.toggle('cine', on); }
  function fade(on, ms = 600) { el.fade.style.transition = `opacity ${ms}ms`; el.fade.style.opacity = on ? '1' : '0'; }

  // ---------------------------------------------------------------- async helpers（重来时整批作废）
  const guard = (p) => p;
  function wait(sec) {
    if (P.skipping) return Promise.resolve();
    return new Promise((res, rej) => P.timers.push({ t: sec, res, rej, ep: P.epoch }));
  }
  function until(fn) {
    if (fn()) return Promise.resolve();
    return new Promise((res, rej) => P.conds.push({ fn, res, rej, ep: P.epoch }));
  }
  // 补间：skip 时直接到终态
  function tween(dur, fn, e = ease) {
    if (P.skipping || dur <= 0) { fn(1); return Promise.resolve(); }
    return new Promise((res, rej) => P.tweens.push({ t: 0, dur, fn, e, res, rej, ep: P.epoch }));
  }
  async function say(who, text, extra = 0) {
    showSub(who, text);
    const dur = Math.max(1.4, [...text].length * 0.16) + 0.4 + extra;
    converse(who, text, dur);
    if (!P.skipping) await new Promise((res, rej) => { subAdvance = res; P.timers.push({ t: dur, res, rej, ep: P.epoch }); });
    subAdvance = null;
    hideSub();
  }
  // 不挡流程的台词（玩家还能动）
  function sayBg(who, text) { showSub(who, text); const ep = P.epoch; setTimeout(() => { if (P.epoch === ep) hideSub(); }, (Math.max(1.4, [...text].length * 0.16) + 0.6) * 1000); }
  function flushAll(reason) {
    for (const list of [P.timers, P.conds, P.tweens]) { for (const x of list) x.rej(reason); list.length = 0; }
  }

  // ---------------------------------------------------------------- shots
  // shot({ pos, look, mm, pos2, look2, mm2, dur, focus, focus2, ap, e })  pos / look 可以是函数（跟拍）
  function shot(o) {
    const s = { ...o, t: 0 };
    s.mm2 = o.mm2 || o.mm || 35; s.pos2 = o.pos2 || o.pos; s.look2 = o.look2 || o.look;
    s.focus2 = o.focus2 ?? o.focus; s.ap2 = o.ap2 ?? o.ap ?? 0;
    P.shots = s; P.camMode = 'cine';
    // 镜头被墙 / 显示器 / 柜子挡住了：记下来（测试会报出来）
    try {
      for (const k of [0, 1]) {
        const a = val(k ? s.pos2 : s.pos, new THREE.Vector3()), b = val(k ? s.look2 : s.look, new THREE.Vector3());
        if (sightBlocked(a, b, 0.45)) { (P.blockedShots || (P.blockedShots = [])).push({ phase: P.phase, end: k, pos: a.toArray().map(v => +v.toFixed(2)), look: b.toArray().map(v => +v.toFixed(2)), mm: s.mm }); break; }
      }
    } catch (e) { }
    applyShot(P.skipping ? 1 : 0);
    if (P.skipping) return Promise.resolve();
    return wait(o.dur || 3);
  }
  // 视线（a → b）上有没有不透明的场景网格挡着（人物不算；玻璃这种透明的不算）；stopShort：离目标多近就不查了
  let occlOpaque = null;
  const _sray = new THREE.Raycaster();
  function opaqueOccluders() {
    if (occlOpaque) return occlOpaque;
    occlOpaque = [];
    const roots = new Set(cast.map(c => c.root));
    scene.traverse(o => {
      if (!o.isMesh || o.isSkinnedMesh) return;
      for (let p = o; p; p = p.parent) if (roots.has(p)) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || m.depthWrite === false || m.transparent) return;
      occlOpaque.push(o);
    });
    return occlOpaque;
  }
  function sightBlocked(a, b, stopShort = 0.3) {
    const d = a.distanceTo(b); if (d < stopShort + 0.05) return false;
    _sray.set(a, b.clone().sub(a).divideScalar(d)); _sray.far = d - stopShort; _sray.near = 0.05;
    const list = opaqueOccluders().filter(o => o.visible);
    return _sray.intersectObjects(list, false).length > 0;
  }
  // 候选机位里挑第一个能看见目标的
  function clearPos(cands, look) {
    const L = typeof look === 'function' ? look() : look;
    for (const c of cands) if (!sightBlocked(c, L, 0.35)) return c;
    return cands[0];
  }
  P.sightBlocked = sightBlocked;
  // 室外挡镜头的东西：不透明网格（含树叶这种 alphaTest 的），去掉大片平的地面 / 路面（射线从肩膀往后打，不会打到地上，白算三角形）
  let occlOut = null;
  function outdoorOccluders() {
    if (occlOut) return occlOut;
    occlOut = [];
    const roots = new Set(cast.map(c => c.root));
    const bb = new THREE.Box3(), sz = new THREE.Vector3();
    scene.traverse(o => {
      if (!o.isMesh || o.isSkinnedMesh) return;
      for (let p = o; p; p = p.parent) if (roots.has(p)) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || m.depthWrite === false || (m.transparent && !(m.alphaTest > 0))) return;
      bb.setFromObject(o).getSize(sz);
      if (sz.y < 1.2 && Math.max(sz.x, sz.z) > 20) return;
      occlOut.push(o);
    });
    return occlOut;
  }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion();
  const val = (v, out) => out.copy(typeof v === 'function' ? v() : v);
  function applyShot(k) {
    const s = P.shots; if (!s) return;
    const e = (s.e || ease)(clamp(k, 0, 1));
    camera.position.lerpVectors(val(s.pos, _a), val(s.pos2, _b), e);
    const L = _c.lerpVectors(val(s.look, _a), val(s.look2, _b), e);
    camera.lookAt(L);
    camera.fov = lerp(fovOf(s.mm || 35), fovOf(s.mm2), e); camera.updateProjectionMatrix();
    const fd = s.focus == null ? camera.position.distanceTo(L) : lerp(s.focus, s.focus2, e);
    post.uniforms.uFocus.value = fd; post.uniforms.uAperture.value = lerp(s.ap || 0, s.ap2, e);
  }

  // ---------------------------------------------------------------- actors
  const groundY = S.groundY;
  class Actor {
    constructor(key, opts = {}) {
      const s = api.bindScanned(key);
      this.key = key; this.ok = !!s;
      this.root = new THREE.Group(); scene.add(this.root);
      if (!s) return;
      this.model = s.model; this.bones = s.bones; this.root.add(s.model);
      s.model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
      const src = api.scanCache.get(key);
      this.motion = src ? api.createHeroMotion(s.model, src.scene, s.mixamo ? 'mixamo' : 'scan', { randomPhase: !opts.player, groundY }) : null;
      this.root.updateMatrixWorld(true);
      this.headH = s.bones.head ? s.bones.head.getWorldPosition(_a).y : 1.5;
      this.speed = 0; this.want = null; this.yawT = null; this.vis = true;
    }
    get pos() { return this.root.position; }
    place(x, z, yaw) { this.root.position.set(x, groundY(x, z), z); if (yaw != null) { this.root.rotation.y = yaw; this.yawT = null; } this.want = null; this.speed = 0; return this; }
    show(v) { this.root.visible = v; this.vis = v; return this; }
    face(x, z) { this.yawT = Math.atan2(x - this.pos.x, z - this.pos.z); return this; }
    faceYaw(y) { this.yawT = y; return this; }
    walkTo(x, z, speed = 1.3) {
      if (P.skipping) { this.root.rotation.y = Math.atan2(x - this.pos.x, z - this.pos.z) || this.root.rotation.y; this.place(x, z); return Promise.resolve(); }
      return new Promise((res, rej) => { this.want = { x, z, speed, res, rej, ep: P.epoch }; });
    }
    play(id, o) { return this.motion && this.motion.play(id, o); }
    sit() { this.play('sit', { hold: true, instant: true }); return this; }
    stand() { if (this.motion && this.motion.playing === 'sit') this.motion.cancel(); return this; }
    head(out = new THREE.Vector3()) { return this.bones && this.bones.head ? this.bones.head.getWorldPosition(out) : out.copy(this.pos).setY(this.pos.y + 1.5); }
    update(dt) {
      if (!this.ok) return;
      // 被念力举着 / 扔飞 / 摔在地上：位置和朝向由念力那边算，这里只推进动画
      if (this.tk) { this.speed = 0; if (this.motion && this.vis) this.motion.update(dt, 0); return; }
      const w = this.want;
      let target = 0;
      if (w) {
        const dx = w.x - this.pos.x, dz = w.z - this.pos.z, d = Math.hypot(dx, dz);
        if (d < 0.06) { this.want = null; w.res(); }
        else {
          target = Math.min(w.speed, d * 2.2 + 0.25);
          this.yawT = Math.atan2(dx, dz);
          const step = Math.min(d, this.speed * dt);
          this.pos.x += dx / d * step; this.pos.z += dz / d * step;
        }
      }
      this.speed += (target - this.speed) * Math.min(1, dt * 6);
      if (this.yawT != null) {
        let d = this.yawT - this.root.rotation.y; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        this.root.rotation.y += d * Math.min(1, dt * 6);
      }
      this.pos.y += (groundY(this.pos.x, this.pos.z) - this.pos.y) * Math.min(1, dt * 12);
      if (this.motion && this.vis) this.motion.update(dt, this.speed);
    }
  }
  const eleven = new Actor('eleven', { player: true });
  const brenner = new Actor('brenner');
  const tech = new Actor('carla');
  const orderly = new Actor('eric');
  const cleaner = new Actor('claudia');
  const cast = [eleven, brenner, tech, orderly, cleaner];
  P.cast = { eleven, brenner, tech, orderly, cleaner };
  // 对话的身体语言：说话的人按台词节奏比划、看着对方，旁边的人看向说话的人、偶尔点头
  const SPEAKERS = { '布伦纳': brenner, '十一': eleven, '值班技师': tech };
  let lastSpk = null;
  function converse(who, text, dur) {
    const a = who && SPEAKERS[who.replace(/（.*）/, '')];
    if (!a || !a.ok || !a.vis || !a.motion || !a.motion.talk) return;
    a.motion.talk(dur, text);
    const near = cast.filter(c => c !== a && c.ok && c.vis && c.motion && c.motion.listen && c.pos.distanceTo(a.pos) < 7);
    if (near.length) {
      const prev = lastSpk && lastSpk !== a && near.includes(lastSpk) ? lastSpk : null;
      const to = prev || near.reduce((b, c) => (c.pos.distanceToSquared(a.pos) < b.pos.distanceToSquared(a.pos) ? c : b));
      a.motion.convLookAt(o => to.head(o), dur);
      for (const c of near) c.motion.listen(o => a.head(o), dur);
    }
    lastSpk = a;
  }

  // 十一的道具：左手腕的白纸腕带「011」、拖鞋、（透支后）鼻血
  const bandTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#f2f0e8'; g.fillRect(0, 0, 256, 32); g.fillStyle = '#222'; g.font = 'bold 20px "Courier New",monospace'; for (let i = 0; i < 3; i++) g.fillText('011', 14 + i * 86, 23); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  function attachTo(bone, mesh, worldPos, worldQuat) {
    bone.updateMatrixWorld(true);
    const inv = bone.matrixWorld.clone().invert();
    const m = new THREE.Matrix4().compose(worldPos, worldQuat, V(1, 1, 1)).premultiply(inv);
    m.decompose(mesh.position, mesh.quaternion, mesh.scale);
    bone.add(mesh);
  }
  let band = null, nose = null;
  if (eleven.ok) {
    eleven.place(0, 0, 0); eleven.root.updateMatrixWorld(true);
    const findB = n => { let b = null; eleven.model.traverse(o => { if (!b && o.name === n) b = o; }); return b; };
    const hand = findB('mixamorigLeftHand'), fore = eleven.bones.forearmL;
    if (hand && fore) {
      const hp = hand.getWorldPosition(V()), fp = fore.getWorldPosition(V());
      const dir = hp.clone().sub(fp).normalize();
      const p = hp.clone().addScaledVector(dir, -0.045);
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir);
      band = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.028, 20, 1, true), new THREE.MeshStandardMaterial({ map: bandTex, roughness: 0.9, side: THREE.DoubleSide }));
      attachTo(hand, band, p, q);
    }
    const headB = eleven.bones.head;
    if (headB) {
      const hp = headB.getWorldPosition(V());
      const fwd = V(Math.sin(eleven.root.rotation.y), 0, Math.cos(eleven.root.rotation.y));
      nose = new THREE.Mesh(new THREE.PlaneGeometry(0.008, 0.035), new THREE.MeshStandardMaterial({ color: 0x6a0306, roughness: 0.2, transparent: true, opacity: 0 }));
      attachTo(headB, nose, hp.clone().addScaledVector(fwd, 0.095).add(V(0.006, 0.045, 0)), new THREE.Quaternion());
    }
  }
  const slipperMat = new THREE.MeshStandardMaterial({ color: 0xdedbd2, roughness: 0.95 });
  // 探头视角时把她自己的头藏起来（缩到看不见），不然镜头在脑袋里
  let headHidden = false;
  function setHeadHidden(v) {
    if (v === headHidden || !eleven.bones || !eleven.bones.head) return;
    headHidden = v; const s = v ? 0.001 : 1; eleven.bones.head.scale.set(s, s, s);
  }
  const slippers = [-0.08, 0.08].map(dx => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.025, 0.24), slipperMat); m.castShadow = true; m.visible = false; scene.add(m); return m; });

  // ---------------------------------------------------------------- 物件状态
  const W = {
    sliderX: -0.42, sliderV: 0, cupShake: 0,
    door: 1.3,                     // 试验室门开角
    cartZ: -1.2, cartV: 0, cartHit: false,
    mDoor: 1.35, mDoorHeld: true, strut: 1.15, strutSeated: false, mDoorClosing: false,
    flap: 0, flapLatched: false, flapHold: 0,
    van: { x: 44, z: 17, yaw: -Math.PI / 2, speed: 0, lights: 0, path: null, engine: 0 },
    red: 0, thud: 0,
  };
  P.W = W;
  const doorSolid = S.doorSolid;

  // ---------------------------------------------------------------- 念力
  const TK = { allowed: false, target: null, cand: null, holding: false, charge: 0, strain: 0, fatigue: 0, nose: 0, pushes: 0 };
  P.TK = TK;
  const targets = {};
  function target(id, o) { targets[id] = { id, on: false, range: 7, ...o }; return targets[id]; }
  function tkPick() {
    const fwd = camera.getWorldDirection(_a);
    let best = null, bestA = 0.2;
    for (const t of Object.values(targets)) {
      if (!t.on) continue;
      const p = t.point(_b);
      const d = p.distanceTo(eleven.head(_c));
      if (d > t.range) continue;
      const dir = p.clone().sub(camera.position).normalize();
      const ang = Math.acos(clamp(dir.dot(fwd), -1, 1));
      const lim = t.cone || 0.2;
      if (ang < lim && ang < bestA + (t.cone ? 0.1 : 0)) { best = t; bestA = ang; }
    }
    return best;
  }
  function tkPress() {
    if (!TK.allowed || TK.fatigue > 0 || TK.holding) return;
    const t = TK.cand; if (!t) { hintFlash('前方没有能推的东西 — 把准星对准它'); return; }
    TK.target = t; TK.holding = true; TK.charge = 0;
    // 躲在布柜凹位里探头：举手的姿势会把两只手伸到镜头正前方挡住视线 —— 探头时不举手
    if (eleven.motion && !(inAlcove() && P.stealth)) eleven.motion.setOverlay('tk_hold');
    t.onStart && t.onStart();
  }
  function tkRelease(forced) {
    if (!TK.holding) return;
    const t = TK.target, c = TK.charge;
    TK.holding = false; TK.target = null;
    if (eleven.motion) eleven.motion.setOverlay(null);
    if (forced) { au().ev.slip(); TK.fatigue = 2.2; hintFlash('撑不住了 — 松手缓一缓再试'); t.onRelease && t.onRelease(0, true); }
    else {
      if (t.onPush) { t.onPush(c); au().ev.push(0.4 + c); P.shake = Math.max(P.shake, 0.04 + c * 0.05); if (eleven.motion && !P.seated) eleven.motion.play('push'); }
      t.onRelease && t.onRelease(c, false);
    }
    TK.pushes++;
    TK.charge = 0;
  }
  let hintT = 0;
  function hintFlash(t) { hint(t); hintT = 2.4; }

  // ---- 00B 钢块：沿槽推，越过白线撞挡块
  target('slider', {
    point: o => S.table.localToWorld(o.set(W.sliderX, 0.8, 0)), range: 3, cone: 0.25,
    onPush(c) { W.sliderV = 0.25 + c * 1.95; au().ev.scrape(c); },
  });
  // ---- 00D 布车：推下北面的坡，撞挡条
  target('cart', {
    point: o => o.set(13.2, 0.75, W.cartZ), range: 8.5, cone: 0.18,
    onPush(c) { W.cartV = -(0.7 + c * 2.6); au().ev.cartRoll(1.2 + c * 1.5); },
  });
  // ---- 00E 支杆：按住时往下压；门转到停靠槽的角度时落进去
  target('strut', {
    point: o => S.strutTip.getWorldPosition(o), range: 6, cone: 0.2,
    onHold(dt, c) { if (c > 0.3 && !W.strutSeated) W.strut = Math.max(0, W.strut - dt * 2.2 * c); },
    onRelease() { if (!W.strutSeated) W.strutUp = true; },
  });
  // ---- 00E 门：门已经合上时，用念力把它再推开
  target('mdoor', {
    point: o => o.set(12.4 + Math.cos(W.mDoor) * 0.95, 1.0, 11.25 + Math.sin(W.mDoor) * 0.95), range: 6, cone: 0.2,
    onPush(c) { if (c > 0.25) { W.mDoorV = 2.0 + c * 1.8; au().ev.creak(1.2); } },   // 推得动就推到底：给玩家留出压支杆的窗口
  });
  // ---- 00F 网片：按住往外顶，顶到树根上卡住
  target('flap', {
    point: o => o.set(18, 0.5, S.fenceZ + Math.sin(W.flap) * 0.6), range: 7, cone: 0.22,
    onHold(dt, c) { if (c > 0.25 && !W.flapLatched) { W.flap = Math.min(0.95, W.flap + dt * (0.5 + c)); if (W.flap > 0.62 && Math.random() < dt * 8) au().ev.fence(0.4); } },
    onRelease() { if (!W.flapLatched) au().ev.fence(0.6); },
  });
  // ---- 任何人都能举（开放玩法）：布伦纳、值班技师、押送员、清运员。
  //   对准人按住左键 = 把他举到半空（越蓄越高，人吓得手乱抓），松开 = 顺着视线扔出去，撞墙 / 摔地；
  //   撑太久透支就会掉下来。在他们面前用出这种力量 = 暴露了：警报、封锁，任务失败，回到最近的检查点。
  const PEOPLE = [brenner, tech, orderly, cleaner];
  const PEOPLE_NAME = new Map([[brenner, '布伦纳'], [tech, '值班技师'], [orderly, '押送员'], [cleaner, '清运员']]);
  const lifted = new Map();      // actor -> { mode: 'held' | 'fly' | 'down', c: 胯部中心, v, ax, ang, spin, yaw, t, charge }
  const HIP = 0.95;
  const _l1 = new THREE.Vector3(), _l2 = new THREE.Vector3(), _lq = new THREE.Quaternion(), _lq2 = new THREE.Quaternion();
  let failing = false;
  for (const a of PEOPLE) target('npc_' + a.key, {
    person: a, range: 10, cone: 0.15,
    point: o => { const L = lifted.get(a); return L ? o.copy(L.c).add(_l1.set(0, 0.35, 0)) : a.head(o).add(_l1.set(0, -0.3, 0)); },
    onStart() { liftPerson(a); },
    onHold(dt, c) { const L = lifted.get(a); if (L) L.charge = c; },
    onPush() {},
    onRelease(c, forced) { throwPerson(a, forced ? 0 : c); },
  });
  function liftPerson(a) {
    const prev = lifted.get(a);
    const c = prev ? prev.c.clone() : a.pos.clone().add(_l1.set(0, HIP, 0));
    if (prev && prev.mode === 'down') c.y = a.pos.y + 0.45;
    a.tk = true; a.speed = 0;
    if (a.motion) { a.motion.cancel(); a.motion.setOverlay && a.motion.setOverlay(null); }
    a.play('fear', { hold: true });
    lifted.set(a, { mode: 'held', c, v: new THREE.Vector3(), ax: new THREE.Vector3(1, 0, 0), ang: 0, spin: 0, yaw: a.root.rotation.y, t: 0, charge: 0 });
    au().ev.sting && au().ev.sting(); P.shake = Math.max(P.shake, 0.06);
    exposed(a);
  }
  function throwPerson(a, c) {
    const L = lifted.get(a); if (!L) return;
    const dir = camera.getWorldDirection(_l1).clone();
    const sp = c > 0.05 ? 3.5 + c * 9.5 : 0;
    L.v.copy(dir).multiplyScalar(sp); L.v.y += sp > 0 ? 1.6 + c * 2.2 : 0;
    L.ax.crossVectors(_l2.set(0, 1, 0), dir.setY(0).normalize()); if (L.ax.lengthSq() < 1e-6) L.ax.set(1, 0, 0); L.ax.normalize();
    L.spin = sp > 0 ? (2.5 + c * 5) * (Math.random() < 0.5 ? 1 : 0.7) : 0.6;
    L.mode = 'fly'; L.t = 0;
  }
  function placeLifted(a, L) {
    _lq.setFromAxisAngle(_l1.set(0, 1, 0), L.yaw);
    _lq2.setFromAxisAngle(L.ax, L.ang);
    a.root.quaternion.copy(_lq2).multiply(_lq);
    a.root.position.copy(L.c).sub(_l2.set(0, HIP, 0).applyQuaternion(_lq2));
  }
  function updateLifted(dt) {
    for (const [a, L] of lifted) {
      L.t += dt;
      if (L.mode === 'held') {
        // 托举点：她面前 2.6 m、视线方向；越蓄越高，有点晃
        const f = camera.getWorldDirection(_l1); f.y = 0; f.normalize();
        const tx = eleven.pos.x + f.x * 2.6, tz = eleven.pos.z + f.z * 2.6;
        const ty = groundY(tx, tz) + HIP + 0.35 + L.charge * 0.95 + Math.sin(L.t * 2.1) * 0.05;
        const k = 1 - Math.exp(-dt * 2.6);
        L.c.x += (tx - L.c.x) * k; L.c.z += (tz - L.c.z) * k; L.c.y += (ty - L.c.y) * k;
        collide(L.c);
        L.ang = Math.sin(L.t * 1.7) * 0.12; L.ax.set(Math.cos(L.yaw), 0, -Math.sin(L.yaw));
        L.yaw += Math.sin(L.t * 0.8) * dt * 0.6;
        placeLifted(a, L);
      } else if (L.mode === 'fly') {
        // 分小步走（每步不超过 6 cm），扔得快也不会一帧穿过 20 cm 厚的墙
        const n = Math.min(12, Math.max(1, Math.ceil(L.v.length() * dt / 0.06)));
        const h = dt / n;
        let hitWall = false;
        for (let s = 0; s < n; s++) {
          L.v.y -= 9.8 * h;
          L.c.addScaledVector(L.v, h);
          _l2.copy(L.c); collide(L.c);
          if (Math.hypot(L.c.x - _l2.x, L.c.z - _l2.z) > 1e-4) {     // 撞墙：反弹一点，闷响，镜头一震
            const hv = Math.hypot(L.v.x, L.v.z);
            if (hv > 2 && !hitWall) { au().ev.thud(); P.shake = Math.max(P.shake, Math.min(0.12, hv * 0.012)); }
            L.v.x *= -0.25; L.v.z *= -0.25; L.spin *= 0.6; hitWall = true;
          }
        }
        L.ang += L.spin * dt;
        const gy = groundY(L.c.x, L.c.z);
        if (L.c.y - HIP * Math.max(0.3, Math.cos(L.ang)) <= gy && L.v.y <= 0) {
          const imp = L.v.length();
          if (imp > 2.5) { au().ev.thud(); P.shake = Math.max(P.shake, Math.min(0.14, imp * 0.012)); }
          L.mode = 'down'; L.t = 0; L.ang = 0;
          a.root.quaternion.setFromAxisAngle(_l1.set(0, 1, 0), L.yaw + (Math.random() - 0.5) * 0.8);
          a.root.position.set(L.c.x, gy, L.c.z);
          L.c.set(L.c.x, gy + 0.3, L.c.z);
          a.play(imp > 3 ? 'knocked' : 'slump', { hold: true, instant: true });
          L.landed = imp;
        } else placeLifted(a, L);
      }
    }
  }
  // 暴露：被举起来的那一刻就有人看见了（技师在观察窗后、监控、电台）。落地或举着超过 5 秒 → 任务失败
  function exposed(a) {
    if (failing || P.exposed) return;
    P.exposed = { who: a, t: 0, ep: P.epoch };
  }
  function updateExposed(dt) {
    const E = P.exposed;
    if (!E || failing || E.ep !== P.epoch) return;
    E.t += dt;
    const L = lifted.get(E.who);
    if ((L && L.mode === 'down' && L.t > 1.6) || E.t > 6) missionFail(E.who);
  }
  async function missionFail(a) {
    if (failing) return;
    failing = true; P.caught = true;
    const ep = P.epoch;
    const name = PEOPLE_NAME.get(a) || '他';
    if (TK.holding) tkRelease(true);
    P.canMove = false; TK.allowed = false;
    W.red = 0.55; au().ev.radio();
    const lines = {
      '布伦纳': ['值班技师（内线）', '她把布伦纳博士举起来了！镇静剂！快！'],
      '值班技师': ['电台', '观察室出事了！封锁 A 区！'],
      '押送员': ['电台', '服务走廊有情况！十一失控了，封锁所有门！'],
      '清运员': ['电台', '洗衣间那边——是她！别让她出去！'],
    }[name] || ['电台', '封锁所有出口！'];
    showSub(lines[0], lines[1]);
    await new Promise(r => setTimeout(r, 1900));
    if (P.epoch !== ep) { failing = false; return; }
    fade(true, 700);
    await new Promise(r => setTimeout(r, 800));
    hideSub();
    el.date.innerHTML = '任务失败<br><span style="font-size:15px;letter-spacing:2px;color:#b9c2c8">你在他们面前用了能力 — 实验室封锁了</span>';
    el.date.style.opacity = '1';
    await new Promise(r => setTimeout(r, 2600));
    el.date.style.opacity = '0';
    if (P.epoch !== ep) { failing = false; return; }
    const cp = P.phase === '00B' ? 'trial' : P.cp;
    restartFrom(cp);
  }
  P.lifted = () => [...lifted].map(([a, L]) => ({ who: PEOPLE_NAME.get(a), mode: L.mode, c: L.c.toArray().map(v => +v.toFixed(2)), landed: L.landed && +L.landed.toFixed(1) }));
  function resetPeople() {
    for (const a of PEOPLE) { a.tk = false; a.root.rotation.x = 0; a.root.rotation.z = 0; a._losT = 0; if (a.motion && lifted.has(a)) a.motion.cancel(); }
    lifted.clear(); P.exposed = null; failing = false; W.red = 0;
  }
  // 视线检查：从镜头射到人胸口，中间先碰到不透明的场景网格（墙、门、柜子、观察窗）就算挡住。
  // 每人每 0.15 秒查一次。桌子比胸口低，挡不住。
  let occl = null;
  const _ray = new THREE.Raycaster();
  function occluders() {
    if (occl) return occl;
    occl = [];
    const roots = new Set(cast.map(c => c.root));
    scene.traverse(o => {
      if (!o.isMesh || o.isSkinnedMesh || !o.visible) return;
      for (let p = o; p; p = p.parent) if (roots.has(p)) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || m.depthWrite === false) return;            // 雨、体积光锥、贴花
      if (m.transparent && m.opacity < 0.12) return;
      occl.push(o);
    });
    return occl;
  }
  function personVisible(a, dt) {
    a._losT = (a._losT || 0) - dt;
    if (a._losT > 0) return a._los;
    a._losT = 0.15;
    const to = lifted.has(a) ? _l1.copy(lifted.get(a).c) : a.head(_l1).add(_l2.set(0, -0.3, 0));
    const from = camera.position;
    const dir = _l2.subVectors(to, from); const d = dir.length(); dir.divideScalar(d || 1);
    _ray.set(from, dir); _ray.far = Math.max(0, d - 0.35);
    const hit = _ray.intersectObjects(occluders(), false);
    a._los = hit.length === 0;
    return a._los;
  }

  // ---------------------------------------------------------------- 碰撞 / 地面
  const R = 0.22;
  function dynSolids() {
    const list = [];
    if (W.door < 0.25) list.push(doorSolid);
    // 维修门门页：铰链到门边的一串小方块
    const th = W.mDoor;
    for (let k = 0.15; k <= 1.2; k += 0.25) {
      const x = 12.4 + Math.cos(th) * k, z = 11.25 + Math.sin(th) * k;
      list.push([x - 0.09, z - 0.09, x + 0.09, z + 0.09]);
    }
    if (!W.flapLatched) list.push(S.flapSolid);
    const cz = W.cartZ; list.push([12.85, cz - 0.5, 13.55, cz + 0.5]);
    return list;
  }
  function collide(p) {
    const all = S.solids.concat(dynSolids());
    for (let it = 0; it < 3; it++) for (const s of all) {
      if (s === S.flapSolid && W.flapLatched) continue;
      const cx = clamp(p.x, s[0], s[2]), cz = clamp(p.z, s[1], s[3]);
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < R * R) {
        if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (R - d) / d; p.x += dx * k; p.z += dz * k; }
        else { const l = p.x - s[0], r = s[2] - p.x, t = p.z - s[1], b = s[3] - p.z, m = Math.min(l, r, t, b); if (m === l) p.x = s[0] - R; else if (m === r) p.x = s[2] + R; else if (m === t) p.z = s[1] - R; else p.z = s[3] + R; }
      }
    }
  }
  function inside(x, z, s) { return x > s[0] && x < s[2] && z > s[1] && z < s[3]; }
  function segBlocked(ax, az, bx, bz) {
    for (const s of S.solids) {
      for (let k = 0.1; k < 0.95; k += 0.05) { if (inside(ax + (bx - ax) * k, az + (bz - az) * k, s)) return true; }
    }
    return false;
  }
  const indoor = (x, z) => z < 11.3 && x > -3.4 && x < 14.6;
  const inAlcove = () => inside(eleven.pos.x, eleven.pos.z, [8.6, 1.9, 9.8, 2.65]);

  // ---------------------------------------------------------------- 玩家
  const ply = { stepAcc: 0, camDist: 2.1 };
  function updatePlayer(dt) {
    if (!eleven.ok) return;
    if (!P.canMove) { eleven.update(dt); return; }
    const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const run = (keys.ShiftLeft || keys.ShiftRight) && !TK.holding;
    const spd = (run ? 3.9 : 1.45) * (TK.holding ? 0.35 : 1);
    const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw), rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
    let wx = fx * f + rx * s, wz = fz * f + rz * s; const wl = Math.hypot(wx, wz);
    if (wl > 0) { wx /= wl; wz /= wl; }
    ply.vx = lerp(ply.vx || 0, wx * spd, Math.min(1, dt * 10)); ply.vz = lerp(ply.vz || 0, wz * spd, Math.min(1, dt * 10));
    const p = eleven.pos, ox = p.x, oz = p.z;
    p.x += ply.vx * dt; p.z += ply.vz * dt;
    collide(p);
    const moved = Math.hypot(p.x - ox, p.z - oz);
    eleven.speed = moved / Math.max(dt, 1e-4);
    p.y += (groundY(p.x, p.z) - p.y) * Math.min(1, dt * 14);
    // 朝向：念力时对着视线，平时朝着走的方向
    const ty = TK.holding ? state.yaw + Math.PI : (wl > 0 ? Math.atan2(wx, wz) : null);
    if (ty != null) { let d = ty - eleven.root.rotation.y; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; eleven.root.rotation.y += d * Math.min(1, dt * 9); }
    if (eleven.motion) eleven.motion.update(dt, eleven.speed);
    // 赤脚 / 拖鞋的脚步
    ply.stepAcc += moved;
    const stride = run ? 1.05 : 0.58;
    if (ply.stepAcc > stride) { ply.stepAcc = 0; au().ev.step(!indoor(p.x, p.z), run ? 1.2 : 0.7); if (!indoor(p.x, p.z)) splashAt(p.x, p.z); }
  }
  const _sp = new THREE.Vector3();
  function splashAt(x, z) { const sp = S.splash.geometry.attributes.position; for (let k = 0; k < 4; k++) { const i = (Math.random() * sp.count) | 0; sp.setXYZ(i, x + (Math.random() - 0.5) * 0.3, groundY(x, z) + 0.03, z + (Math.random() - 0.5) * 0.3); S.splashLife[i] = 0.25; } }

  function updateCamera(dt) {
    setHeadHidden(false);
    if (P.dbgCam) {   // 调试 / 截图：固定机位
      const d = P.dbgCam; camera.position.set(...d.pos); camera.lookAt(...d.look);
      camera.fov = fovOf(d.mm || 28); camera.updateProjectionMatrix();
      post.uniforms.uFocus.value = d.focus || camera.position.distanceTo(V(...d.look)); post.uniforms.uAperture.value = d.ap || 0;
      return;
    }
    if (P.camMode === 'cine') { if (P.shots) { P.shots.t += dt; applyShot(P.shots.t / (P.shots.dur || 3)); } }
    else if (P.camMode === 'seat') {
      // 坐着：越过十一右肩看桌面，视角只能小范围转
      state.yaw = clamp(state.yaw, P.seatYaw0 - 0.5, P.seatYaw0 + 0.5);
      state.pitch = clamp(state.pitch, -0.55, 0.2);
      const h = eleven.head(_a);
      const rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw), fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
      camera.position.set(h.x + rx * 0.26 - fx * 0.42, h.y + 0.06, h.z + rz * 0.26 - fz * 0.42);
      camera.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
      camera.fov += (fovOf(40) - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
      post.uniforms.uAperture.value = 0.25; post.uniforms.uFocus.value = 1.0;
    } else {
      // 第三人称过肩；室内贴墙时镜头拉近、不穿墙、不穿天花板
      state.pitch = clamp(state.pitch, -0.95, 0.55);
      const p = eleven.pos, inn = indoor(p.x, p.z);
      // 躲在布柜凹位里：背后就是层板，过肩镜头没地方放 → 换成贴着她眼睛的“探头”视角
      const peek = inAlcove() && P.stealth;
      setHeadHidden(peek);
      if (peek) {
        const h = eleven.head(_a);
        const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
        camera.position.set(h.x + fx * 0.07, h.y + 0.05, h.z + fz * 0.07);
        camera.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
        camera.fov += (fovOf(26) - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
        post.uniforms.uAperture.value = 0.05; post.uniforms.uFocus.value = 4;
        ply.camCur = null;
        return;
      }
      const want = inn ? 2.0 : 2.9;
      ply.camDist += (want - ply.camDist) * Math.min(1, dt * 2);
      const H = eleven.headH * 0.93;
      const rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
      const blockers = S.solids.concat(dynSolids());
      const inBlock = (x, z, m) => { for (const s of blockers) if (x > s[0] - m && x < s[2] + m && z > s[1] - m && z < s[3] + m) return true; return false; };
      // 过肩支点本身也不能在墙里（贴着墙站时右肩外侧 0.36 m 可能已经是墙了）：往头那边收
      let side = 0.36;
      for (let k = 0; k < 4 && inBlock(p.x + rx * side, p.z + rz * side, 0.12); k++) side *= 0.45;
      if (inBlock(p.x + rx * side, p.z + rz * side, 0.12)) side = 0;
      const pv = _b.set(p.x + rx * side, p.y + H, p.z + rz * side);
      const cp = Math.cos(state.pitch), vx = -Math.sin(state.yaw) * cp, vy = Math.sin(state.pitch), vz = -Math.cos(state.yaw) * cp;
      let d = ply.camCur == null ? ply.camDist : ply.camDist;
      for (let k = 0; k < 14; k++) {
        // 沿着镜头杆子采样几个点（不只是末端）：门页、货板这些薄东西也挡得住
        let hit = false;
        for (const f of [1, 0.66, 0.33]) {
          const x = pv.x - vx * d * f, z = pv.z - vz * d * f;
          for (const s of blockers) if (x > s[0] - 0.14 && x < s[2] + 0.14 && z > s[1] - 0.14 && z < s[3] + 0.14) { hit = true; break; }
          if (!hit && inn !== indoor(x, z)) hit = true;              // 镜头和人必须在墙的同一边（出了维修门，镜头不能留在门里）
          if (hit) break;
        }
        if (!hit) break; d *= 0.82;
      }
      ply.camCur = ply.camCur == null ? d : (d < ply.camCur ? d : ply.camCur + (d - ply.camCur) * Math.min(1, dt * 3));
      // 室外：树干、树冠、货板、垃圾箱这些不是碰撞盒的东西也会挡镜头 —— 隔帧从肩膀往镜头打一条射线，挡住就把镜头拉到挡的东西前面
      if (!inn) {
        ply.rayK = (ply.rayK || 0) + 1;
        if (ply.rayK % 2 === 0) {
          const far = ply.camCur;
          _sray.set(pv, _c.set(-vx, -vy, -vz)); _sray.near = 0.2; _sray.far = far + 0.25;
          const hits = _sray.intersectObjects(outdoorOccluders().filter(o => o.visible), false);
          ply.rayHit = hits.length ? Math.max(1.05, hits[0].distance - 0.25) : null;
        }
        if (ply.rayHit != null && ply.rayHit < ply.camCur) ply.camCur = ply.rayHit;
      } else ply.rayHit = null;
      let cy = pv.y - vy * ply.camCur;
      if (inn) cy = Math.min(cy, 2.78);
      cy = Math.max(cy, groundY(pv.x - vx * ply.camCur, pv.z - vz * ply.camCur) + 0.25);
      camera.position.set(pv.x - vx * ply.camCur, cy, pv.z - vz * ply.camCur);
      camera.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
      camera.fov += (fovOf(inn ? 30 : 32) - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
      post.uniforms.uAperture.value += (0.06 - post.uniforms.uAperture.value) * Math.min(1, dt * 3);
      post.uniforms.uFocus.value = ply.camCur + 0.3;
    }
    if (P.shake > 0) {
      P.shake = Math.max(0, P.shake - dt * 0.6);
      const k = P.shake * P.shake * 4;
      camera.position.x += (Math.random() - 0.5) * k; camera.position.y += (Math.random() - 0.5) * k;
    }
  }

  // ---------------------------------------------------------------- 灯：固定 4 个点光源跟着摄像机挑最近的灯具
  const L = S.lights;
  const outdoorFix = [
    ...S.poles.map(p => ({ pos: p.pos, color: p.color, power: 1, outdoor: true, dist: 26, I: 10, glow: 2.2, spot: { aim: p.aim || V(p.pos.x, 0, p.pos.z - 3.5), angle: p.aim ? 0.62 : 0.8, I: p.aim ? 150 : 190 } })),
    { pos: S.shedLamp, color: 0xffc27e, power: 1, outdoor: true, dist: 16, I: 7, glow: 1.8, spot: { aim: V(S.shedLamp.x + 0.5, S.shedLamp.y - 5, S.shedLamp.z + 1.2), angle: 1.0, I: 95 } },
    ...S.wallPacks.map(w => ({ pos: w.pos, color: w.color, power: 1, outdoor: true, dist: 18, I: 6, glow: 1.7, spot: { aim: V(w.pos.x, 0, w.pos.z + 3.4), angle: 1.05, I: 34 } })),
  ];
  // 月光的方向：比天上的月亮更偏西、更高 —— 侧逆光勾轮廓，又不会在镜头正前方的水洼里打出一大块高光
  const MOON_L = V(-0.78, 0.9, 0.3).normalize();
  const vanFix = { pos: V(), color: 0xfff1d6, power: 1, outdoor: true, van: true, spot: { aim: V(), angle: 0.46, I: 0 } };
  const _wc = new THREE.Color();
  P.OUT = OUT;
  const _rd = new THREE.Vector3();
  let shFrame = 0;
  // 室外灯表（雨丝被照亮 / 湿地面上的倒影）：8 盏
  function updateWetLights(on) {
    const U = S.wetU; if (!U) return;
    U.uWT.value = P.t;
    let n = 0;
    const put = (pos, hex, w, dir, cosc) => {
      if (n >= 8) return;
      _wc.setHex(hex);
      U.uWL.value[n].set(pos.x, pos.y, pos.z, w); U.uWC.value[n].set(_wc.r, _wc.g, _wc.b);
      U.uWD.value[n].set(dir ? dir.x : 0, dir ? dir.y : 0, dir ? dir.z : 0, cosc || 0); n++;
    };
    if (on) {
      const v = W.van;
      if (v.lights > 0.05 && S.vanHeads) for (const h of S.vanHeads) put(h, 0xfff1d6, 1.8 * v.lights, S.vanFwd, Math.cos(0.42));
      // 灯表只有 8 格：车灯先占，固定灯按离镜头远近排
      const fx = outdoorFix.slice().sort((a, b) => a.pos.distanceToSquared(camera.position) - b.pos.distanceToSquared(camera.position));
      for (const f of fx) put(f.pos, f.color, f.glow);
    }
    for (; n < 8; n++) U.uWL.value[n].w = 0;
  }
  function updateLights(dt) {
    const cp = camera.position, out = !indoor(cp.x, cp.z) || cp.z > 11.1;
    const pool = out ? outdoorFix : S.fixtures;
    // 室内：最近的一盏灯具 = 投影主光（聚光灯，带阴影），后面四盏 = 点光源；强度和烘焙用的完全一样
    const ref = out ? cp : (P.inCine || P.dbgCam ? cp : eleven.pos);
    const sorted = pool.slice().sort((a, b) => a.pos.distanceToSquared(ref) - b.pos.distanceToSquared(ref));
    const dim = 1 - W.thud * 0.75;
    const flick = f => { if (!f.flicker) return 1; const k = Math.sin(P.t * 37) * Math.sin(P.t * 3.1); return (k > 0.85 || (P.t % 7.3) < 0.18) ? 0.12 : 1; };
    let best = null;
    if (out) {
      // 室外的投影主光：离角色（演出 / 调试时离镜头）最近的那盏灯 → 人影总是落在脚下的湿地上
      const r2 = P.inCine || P.dbgCam ? cp : eleven.pos;
      let bd = 1e9;
      for (const f of outdoorFix) { const d = f.pos.distanceToSquared(r2); if (d < bd) { bd = d; best = f; } }
      // 白车开近了：车灯接管投影（被照到时影子被拉长甩在路上）
      const v = W.van;
      if (v.lights > 0.5 && S.vanHeads) {
        vanFix.pos.lerpVectors(S.vanHeads[0], S.vanHeads[1], 0.5);
        const d = vanFix.pos.distanceToSquared(r2) * 0.45;
        if (d < bd && d < 300) { bd = d; best = vanFix; vanFix.spot.aim.copy(vanFix.pos).addScaledVector(S.vanFwd, 12); vanFix.spot.I = 240 * v.lights; }
      }
      const k = sorted.indexOf(best); if (k >= 0) sorted.splice(k, 1);
    }
    const first = out ? 0 : 1;
    for (let i = 0; i < 4; i++) {
      const f = sorted[i + first], p = L.points[i];
      if (!f) { p.intensity = 0; continue; }
      p.position.copy(f.pos); p.color.setHex(f.color); p.distance = out ? (f.dist || 26) : 0; p.decay = 2;
      p.intensity = (f.I || FIX_I) * (f.power ?? 1) * flick(f) * (out ? 1 : dim) * (out ? 1 : RT_GAIN);
    }
    for (const f of S.fixtures) if (f.lens) {
      const pr = f.lens.geometry.parameters, A = pr.width * pr.height;
      f.lens.material.emissiveIntensity = (f.I || FIX_I) * (f.power ?? 1) / A * flick(f) * dim * LENS_GAIN;
    }
    // 主光（投影）：室内是离角色最近的那盏灯盘；室外是最近的探照灯
    const ks = L.keySpot;
    if (out) {
      ks.position.copy(best.pos); ks.target.position.copy(best.spot.aim); ks.angle = best.spot.angle; ks.distance = 0; ks.decay = 2; ks.penumbra = best.van ? 0.35 : 0.5; ks.intensity = best.spot.I; ks.color.setHex(best.color);
      ks.shadow.camera.far = 45;
      if (best.van) { L.vanL.intensity *= 0.35; L.vanR.intensity *= 0.35; }
      const ko = P.phase === 'end' && P.keyOverride; if (ko) { ks.position.copy(ko.pos); ks.target.position.copy(ko.aim); ks.angle = ko.angle; ks.penumbra = 0.6; ks.intensity = ko.I; ks.color.setHex(ko.color); }
      // 月光：冷蓝、从树坡后面逆着打（勾轮廓）；天光只留一点点蓝，暗部保持黑
      L.hemi.intensity = OUT.hemi; L.hemi.color.setHex(0x3c5278); L.hemi.groundColor.setHex(0x0c0e11);
      L.moon.intensity = OUT.moon; L.moon.target.position.copy(cp); L.moon.position.copy(cp).addScaledVector(MOON_L, 60);
      scene.environment = S.envOut;      // 夜里的室外没有“白房间”可以反射：反射环境压到很暗
      scene.fog.color.setHex(0x09111c); scene.fog.density = OUT.fog;
    } else {
      const f = sorted[0];
      ks.position.copy(f.pos).setY(f.pos.y + 0.28); ks.target.position.set(f.pos.x, 0, f.pos.z + 0.001);
      ks.angle = 1.25; ks.penumbra = 1; ks.distance = 0; ks.decay = 2; ks.color.setHex(f.color);
      ks.shadow.camera.far = 500;
      ks.intensity = (f.I || FIX_I) * (f.power ?? 1) * flick(f) * dim * RT_GAIN;
      L.hemi.intensity = HEMI_IN * dim; L.hemi.color.setHex(0xc9d2cc); L.hemi.groundColor.setHex(0x55594f); L.moon.intensity = 0;
      scene.environment = S.envIn;
      scene.fog.color.setHex(0x0b0e10); scene.fog.density = 0.012;
    }
    if (BK.applied) BK.setGain(dim);
    // 机位补光：很弱、很近（4 m 内衰减完），只为了逆光时脸和病号服不变成一块黑剪影
    const fl = L.fill;
    if (fl) { fl.position.copy(camera.position).add(_c.set(0, 0.35, 0)); fl.intensity = out ? OUT.fill : 0.05; }
    // 眼睛适应：出了门曝光慢慢抬起来（夜里室外的光只有室内的几十分之一）
    const expT = out ? OUT.expo : 1;
    P.expo = P.expo == null ? expT : P.expo + (expT - P.expo) * Math.min(1, dt * 0.8);
    post.uniforms.uExposure.value = P.expo;
    updateWetLights(out);
    if (S.sky) { S.sky.visible = out; S.sky.position.copy(cp); }
    if (S.updateTrees) S.updateTrees(cp);
    // 室外的阴影图隔帧更新（树多，阴影图是室外最贵的一遍；换灯的那一帧立刻更新）
    shFrame++;
    renderer.shadowMap.needsUpdate = !out || best !== updateLights.last || (shFrame & 1) === 0;
    updateLights.last = best;
  }

  // ---------------------------------------------------------------- 物件模拟
  function updateWorld(dt) {
    P.t += dt;
    // 钢块
    if (W.sliderV !== 0) {
      W.sliderX += W.sliderV * dt;
      const decel = 1.5 * dt;
      W.sliderV = Math.sign(W.sliderV) * Math.max(0, Math.abs(W.sliderV) - decel);
      if (W.sliderX > 0.42) { W.sliderX = 0.42; const v = W.sliderV; W.sliderV = -v * 0.18; au().ev.clang(Math.min(1, 0.4 + v)); P.shake = Math.max(P.shake, 0.05); W.sliderHit = true; }
      if (W.sliderX < -0.45) { W.sliderX = -0.45; W.sliderV = 0; }
    }
    S.slider.position.x = W.sliderX;
    // 杯里的水：透支时颤
    const sh = TK.holding && targets.slider === TK.target ? 0.2 + TK.strain * 1.2 : W.thud * 2;
    W.cupShake += (sh - W.cupShake) * Math.min(1, dt * 6);
    S.water.position.y = 0.07 + Math.sin(P.t * 63) * 0.0012 * W.cupShake;
    S.water.rotation.x = -Math.PI / 2 + Math.sin(P.t * 41) * 0.05 * W.cupShake; S.water.rotation.y = Math.sin(P.t * 37) * 0.05 * W.cupShake;
    if (W.cupShake > 0.4 && Math.random() < dt * 6) au().ev.cupShake(W.cupShake);
    // 试验室门
    S.testDoor.rotation.y = W.door;
    // 布车
    if (W.cartV !== 0) {
      W.cartZ += W.cartV * dt;
      W.cartV = Math.sign(W.cartV) * Math.max(0, Math.abs(W.cartV) - 0.32 * dt);
      if (W.cartZ < -5.5) { W.cartZ = -5.5; const v = W.cartV; W.cartV = 0; if (Math.abs(v) > 0.2) { W.cartHit = true; au().ev.cartHit(); } }
      if (Math.abs(W.cartV) < 0.02) W.cartV = 0;
    }
    S.cart.position.z = W.cartZ; S.cart.rotation.y = Math.sin(P.t * 9) * 0.01 * Math.abs(W.cartV);
    // 维修门：闭门器往回拉；支杆落进槽里就停住
    if (W.mDoorV) { W.mDoor = Math.min(1.35, W.mDoor + W.mDoorV * dt); W.mDoorV = Math.max(0, W.mDoorV - dt * 3); }
    if (W.mDoorClosing && !W.strutSeated && !W.mDoorV) {
      const prev = W.mDoor;
      W.mDoor = Math.max(0, W.mDoor - dt * 0.085);
      // 门页扫过的地方站着人：门被人顶住，不再往回关（原来会把人夹在门页和外墙之间卡死）
      { const p = eleven.pos; for (let k = 0.15; k <= 1.2; k += 0.1) { const x = 12.4 + Math.cos(W.mDoor) * k, z = 11.25 + Math.sin(W.mDoor) * k; if (Math.hypot(p.x - x, p.z - z) < R + 0.1) { W.mDoor = prev; break; } } }
      if (prev > 0.02 && W.mDoor <= 0.02) { W.mDoor = 0; au().ev.doorShut(); P.shake = Math.max(P.shake, 0.04); }
      if (Math.random() < dt * 0.6 && W.mDoor > 0.05) au().ev.creak(1.4);
    }
    if (W.strutUp) { W.strut = Math.min(1.15, W.strut + dt * 3); if (W.strut >= 1.15) W.strutUp = false; }
    // 支杆压下（strut≈0）且门角落在停靠槽 ±0.1 内 → 入槽
    if (!W.strutSeated && W.strut < 0.08 && Math.abs(W.mDoor - S.SLOT_ANGLE) < 0.1) {
      W.strutSeated = true; W.mDoor = S.SLOT_ANGLE; au().ev.strutSeat(); P.shake = Math.max(P.shake, 0.05);
      if (TK.holding && TK.target === targets.strut) tkRelease(false);
    }
    if (!W.strutSeated && W.strut < 0.1 && W.mDoorClosing && Math.random() < dt * 5) au().ev.scrape(0.25);
    S.mDoor.rotation.y = -W.mDoor;
    S.strutPivot.rotation.x = W.strut;
    // 网片
    if (!W.flapLatched && !(TK.holding && TK.target === targets.flap)) W.flap = Math.max(0, W.flap - dt * 1.4);
    if (!W.flapLatched && W.flap > 0.78) { W.flapLatched = true; W.flap = 0.8; au().ev.fence(1.2); P.shake = Math.max(P.shake, 0.06); if (TK.holding) tkRelease(false); }
    S.flapPivot.rotation.x = -W.flap;
    // 下层沉响：灯和画面一起一沉
    W.thud = Math.max(0, W.thud - dt * 2.5);
    post.uniforms.uRed.value += (W.red - post.uniforms.uRed.value) * Math.min(1, dt * 5);
    // 洗衣标牌晃
    S.laundry.rotation.x = Math.sin(P.t * 1.3) * 0.04 * (W.signSwing || 0.2);
    // 控制室：CRT、磁带盘、指示灯
    const lvl = TK.holding ? TK.charge * 0.8 + TK.strain * 0.4 : 0.15 + W.thud;
    for (const sc of S.screens) sc.draw(dt, lvl);
    for (const r of S.reels) r.rotation.y += dt * 2.4;
    for (const r of S.reelsWall) r.rotation.y += dt * 1.3;
    for (const l of S.leds) l.m.visible = Math.sin(P.t * l.rate + l.ph) > -0.2;
    S.camLed.visible = (P.t % 1.6) < 0.8;
    // 白车
    updateVan(dt);
    // 雨 / 浮尘
    const c = camera.position, out = !indoor(c.x, c.z) || c.z > 11.1;
    S.rain.visible = out; S.splash.visible = out; S.dust.visible = !out;
    if (out) {
      // 雨丝在显卡里自己下落（绕着镜头取模）；这里只给镜头位置，再在镜头前随机溅几朵水花
      S.rainU.uCam.value.copy(c);
      const sp = S.splash.geometry.attributes.position;
      camera.getWorldDirection(_rd); const ya = Math.atan2(_rd.x, _rd.z);
      for (let k = 0; k < 7; k++) {
        const r = 0.8 + Math.random() * 9, a = ya + (Math.random() - 0.5) * 1.7, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
        if (z < 11.5) continue;
        const i = (Math.random() * sp.count) | 0; sp.setXYZ(i, x, groundY(x, z) + 0.02, z); S.splashLife[i] = 0.1;
      }
      for (let i = 0; i < sp.count; i++) { if (S.splashLife[i] > 0) { S.splashLife[i] -= dt; if (S.splashLife[i] <= 0) sp.setY(i, -99); } }
      sp.needsUpdate = true;
    } else {
      const dp = S.dust.geometry.attributes.position;
      for (let i = 0; i < dp.count; i++) { dp.setY(i, dp.getY(i) + Math.sin(P.t * 0.3 + i) * 0.0008 + W.thud * 0.01 * (Math.random() - 0.5)); dp.setX(i, dp.getX(i) + Math.cos(P.t * 0.2 + i * 1.7) * 0.0006); }
      dp.needsUpdate = true;
      S.dust.position.set(clamp(c.x, -2, 13), 0, clamp(c.z, -2, 9));
    }
  }

  // ---- 白车：沿路径开，车头两盏灯 = 两个聚光灯 + 体积光锥
  function vanGo(points, speed) { W.van.path = points.map(p => V(p[0], 0, p[1])); W.van.pi = 0; W.van.speedT = speed; }
  function updateVan(dt) {
    const v = W.van, van = S.van;
    if (v.path && v.pi < v.path.length) {
      const tgt = v.path[v.pi], dx = tgt.x - v.x, dz = tgt.z - v.z, d = Math.hypot(dx, dz);
      v.speed += (Math.min(v.speedT, d * 1.5 + 0.5) - v.speed) * Math.min(1, dt * 1.2);
      if (d < 0.5) v.pi++;
      else { const yaw = Math.atan2(dx, dz); let dy = yaw - v.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; v.yaw += dy * Math.min(1, dt * 1.8); v.x += Math.sin(v.yaw) * v.speed * dt; v.z += Math.cos(v.yaw) * v.speed * dt; }
    } else v.speed = Math.max(0, v.speed - dt * 4);
    van.position.set(v.x, groundY(v.x, v.z), v.z); van.rotation.y = v.yaw;
    const on = v.lights;
    van.userData.lightM.emissiveIntensity = on * 7; van.userData.tailM.emissiveIntensity = on * 4;
    van.updateMatrixWorld(true);
    const fwd = V(Math.sin(v.yaw), -0.08, Math.cos(v.yaw)).normalize();
    if (!S.vanHeads) S.vanHeads = [V(), V()];
    S.vanFwd = fwd;
    [S.lights.vanL, S.lights.vanR].forEach((sp, i) => {
      const hp = van.userData.heads[i].getWorldPosition(_a);
      S.vanHeads[i].copy(hp);
      sp.position.copy(hp); sp.target.position.copy(hp).addScaledVector(fwd, 10); sp.intensity = on * 35;
      const cn = S.vanCones[i]; cn.visible = on > 0.05; cn.position.copy(hp); cn.quaternion.setFromUnitVectors(V(0, -1, 0), fwd);
    });
    v.engine += ((v.running ? 0.32 : 0) - v.engine) * Math.min(1, dt);
    const dist = camera.position.distanceTo(van.position);
    W.vanGain = v.engine * clamp(1 - dist / 70, 0, 1) * (indoor(camera.position.x, camera.position.z) ? 0.3 : 1);
  }
  // 白车车灯照到十一身上？（车灯光锥里、没有被墙挡）
  function vanSees() {
    const v = W.van; if (v.lights < 0.5) return 0;
    const p = eleven.pos, dx = p.x - v.x, dz = p.z - v.z, d = Math.hypot(dx, dz);
    if (d > 26) return 0;
    const f = (dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw)) / d;
    if (f < Math.cos(0.42)) return 0;
    if (segBlocked(v.x, v.z, p.x, p.z)) return 0;
    return 1 - d / 30;
  }

  // ---------------------------------------------------------------- 被发现（走廊的押送员 / 清运员）
  const watchers = [];
  function sees(a, range = 9, half = 0.85) {
    if (!a.vis) return 0;
    if (inAlcove()) return 0;
    const p = eleven.pos, dx = p.x - a.pos.x, dz = p.z - a.pos.z, d = Math.hypot(dx, dz);
    if (d > range) return 0;
    // 贴到身边（1.4 m 内）：背对着也会听见 / 察觉到（拖鞋踩地、呼吸），越近越快
    if (d < 1.4 && !segBlocked(a.pos.x, a.pos.z, p.x, p.z)) return 2.2 - d;
    const yaw = a.root.rotation.y, f = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d;
    if (f < Math.cos(half)) return 0;
    if (segBlocked(a.pos.x, a.pos.z, p.x, p.z)) return 0;
    return 1.2 - d / range;
  }
  function updateSuspicion(dt) {
    let s = 0;
    for (const w of watchers) s = Math.max(s, w());
    if (P.vanWatch) s = Math.max(s, vanSees() * 1.3);
    if (s > 0) P.sus = Math.min(1, P.sus + dt * s * 0.95); else P.sus = Math.max(0, P.sus - dt * 0.35);
    el.sus.style.opacity = P.sus > 0.02 ? '1' : '0';
    el.susBar.style.width = (P.sus * 100) + '%';
    au().update(0, { charge: TK.charge, strain: TK.strain, tk: TK.holding, outdoor: !indoor(eleven.pos.x, eleven.pos.z), vanSpeed: W.van.speed, vanGain: W.vanGain, heart: P.sus > 0.15 ? P.sus : (P.stealth ? 0.25 : 0) });
    if (P.sus >= 1 && !P.caught) caught();
  }
  async function caught() {
    P.caught = true;
    const who = P.vanWatch ? '电台' : '押送员';
    showSub(who, P.vanWatch ? '看到她了！西南角！' : '停下！十一！');
    au().ev.radio();
    P.canMove = false; TK.allowed = false; if (TK.holding) tkRelease(true);
    fade(true, 900);
    await new Promise(r => setTimeout(r, 1400));
    hideSub();
    restartFrom(P.cp);
  }

  // ---------------------------------------------------------------- 每个检查点的世界状态
  function setupFor(cp) {
    P.cp = cp; P.sus = 0; P.caught = false; P.vanWatch = false; P.stealth = false; watchers.length = 0;
    resetPeople();
    TK.holding = false; TK.target = null; TK.charge = 0; TK.strain = 0; TK.fatigue = 0;
    if (eleven.motion) { eleven.motion.setOverlay(null); eleven.motion.cancel(); }
    for (const t of Object.values(targets)) t.on = false;
    Object.assign(W, { sliderV: 0, cartV: 0, mDoorV: 0, strutUp: false, red: 0, thud: 0, signSwing: 0.2 });
    const showAll = (...a) => cast.forEach(c => c.show(a.includes(c)));
    const E = eleven;
    if (cp === 'intro' || cp === 'trial') {
      showAll(eleven, brenner, tech, orderly, cleaner);
      E.place(0, 0.98, Math.PI); E.sit();
      tech.place(0.9, -4.25, 0); tech.sit();
      cleaner.place(13.0, 10.2, 0);
      Object.assign(W, { sliderX: cp === 'intro' ? 0.3 : -0.42, door: cp === 'intro' ? 1.3 : 0, cartZ: -1.2, mDoor: 1.35, mDoorClosing: false, strut: 1.15, strutSeated: false, flap: 0, flapLatched: false, cartHit: false, sliderHit: false });
      brenner.place(cp === 'intro' ? -1.05 : -0.55, cp === 'intro' ? 0.25 : -1.35, cp === 'intro' ? Math.PI / 2 : 0);
      orderly.place(3.9, 0.9, -Math.PI / 2);
      S.cup.position.set(0.55, 0.76, 0.3);
      S.papers.forEach((p, i) => { p.rotation.set(-Math.PI / 2, 0, p.rotation.z); p.position.set(-0.62 + i * 0.006, 0.763 + i * 0.001, 0.26 - i * 0.01); });
      slippers.forEach(s => { s.visible = false; });
      W.van = { ...W.van, x: 44, z: 17, yaw: -Math.PI / 2, speed: 0, lights: 0, path: null, running: false };
    }
    if (cp === 'corridor') {
      showAll(eleven, tech, orderly, cleaner);
      E.stand(); E.place(9.2, 2.25, Math.PI);
      tech.place(0.9, -4.25, 0); tech.sit();
      orderly.place(12.95, 0.7, Math.PI);
      cleaner.place(13.0, 10.2, Math.PI);
      Object.assign(W, { sliderX: 0.42, door: 1.45, cartZ: -1.2, cartHit: false, mDoor: 1.35, mDoorClosing: false, strut: 1.15, strutSeated: false, flap: 0, flapLatched: false });
      S.cup.position.set(-0.4, 0.76, -0.3);
      slippers.forEach((s, i) => { s.visible = true; s.position.set(9.05 + i * 0.16, 0.012, 1.75); s.rotation.y = 0.3 * (i ? 1 : -1); });
    }
    if (cp === 'outside') {
      showAll(eleven);
      E.stand(); E.place(13.0, 12.3, 0);
      Object.assign(W, { mDoor: 0, mDoorClosing: true, strutSeated: false, strut: 1.15, flap: 0, flapLatched: false, cartHit: true, cartZ: -5.5 });
      W.van = { ...W.van, x: 46, z: 17, yaw: -Math.PI / 2, speed: 0, lights: 1, path: null, running: true };
      S.rag.visible = false;
    }
    if (cp === 'slope') {
      showAll(eleven);
      E.stand(); E.place(18.0, 31.2, 0);
      Object.assign(W, { mDoor: 0, flap: 0.8, flapLatched: true });
      W.van = { ...W.van, x: 60, z: 17, yaw: Math.PI / 2, speed: 0, lights: 0, path: null, running: false };
      S.rag.visible = true;
    }
    if (nose) nose.material.opacity = TK.nose > 0 ? 0.9 : 0;
    state.pitch = -0.12;
  }

  function restartFrom(cp) {
    P.epoch++;
    flushAll(ABORT);
    P.skipping = false; P.inCine = false; subAdvance = null; hideSub(); hint('');
    setupFor(cp);
    fade(true, 0);
    setTimeout(() => fade(false, 700), 60);
    if (cp !== 'intro') toast('▸ 检查点');
    runChain(cp);
  }

  // ---------------------------------------------------------------- 演出 / 关卡
  async function cine(fn) {
    P.inCine = true; P.canMove = false; TK.allowed = false; letterbox(true); hint(''); P.camMode = 'cine';
    el.ret.style.opacity = '0';
    try { await fn(); } finally { P.inCine = false; P.skipping = false; letterbox(false); hideSub(); }
  }
  const headOf = a => () => a.head(V());
  const offset = (a, x, y, z) => () => a.head(V()).add(V(x, y, z));

  async function phaseIntro() {   // 00A
    P.phase = '00A';
    au().fade('hum', 0.5, 1); au().fade('hvac', 0.6, 1); au().fade('rain', 0.15, 1);
    fade(true, 0); await lmReady; await wait(0.4); fade(false, 1800);      // 光照贴图套好、着色器编完再亮起来（避免开场卡顿）
    await cine(async () => {
      caption('霍金斯实验室 · 1983 年 11 月 7 日 20:22');
      // 00.1a 85 mm 腕带特写（从她左后方、肘边往下看搭在腿上的左手），移焦到观察玻璃后的值班技师
      const wrist = () => band ? band.getWorldPosition(V()) : eleven.head(V()).add(V(-0.17, -0.48, -0.12));
      const wcam = () => wrist().add(V(-0.3, 0.3, 0.34));
      await shot({ pos: wcam, look: wrist, mm: 85, dur: 2.2, focus: 0.5, focus2: 0.5, ap: 1.6 });
      await shot({ pos: wcam, look: wrist, look2: () => V(0.85, 1.32, -3.9), mm: 85, dur: 2.6, focus: 0.5, focus2: 4.6, ap: 1.6, ap2: 1.1 });
      // 镜头沿她的手抬到齐眼（右肩后）
      const tw = tween(3.2, k => { W.sliderX = lerp(0.3, -0.42, k); });
      brenner.walkTo(-1.15, 0.22, 0.8);
      await shot({ pos: wcam, pos2: offset(eleven, -0.46, 0.2, 0.74), look: wrist, look2: () => V(-0.2, 1.0, -2.0), mm: 60, mm2: 40, dur: 3.2, ap: 0.6, ap2: 0.15 });
      await tw;
      // 门合上，外侧锁舌一响
      await tween(0.9, k => { W.door = lerp(1.3, 0, k); });
      au().ev.doorShut(); setTimeout(() => au().ev.lockClick(), 250);
      brenner.walkTo(-1.15, -0.6, 0.9).then(() => brenner.walkTo(-0.55, -1.35, 0.9));
      await shot({ pos: V(1.8, 1.35, 1.9), look: V(-0.3, 1.0, -0.6), mm: 32, dur: 2.2 });
      brenner.faceYaw(0);
      // 布伦纳走到她能直视的位置，摊开掌心
      await shot({ pos: offset(eleven, 0.3, 0.0, 0.35), look: () => brenner.head(V()).add(V(0, -0.05, 0)), mm: 50, dur: 0.2 });
      await Promise.all([shot({ pos: offset(eleven, 0.3, 0.0, 0.35), pos2: offset(eleven, 0.24, 0.02, 0.28), look: headOf(brenner), mm: 50, mm2: 60, dur: 8, ap: 0.4 }),
        (async () => { await say('布伦纳', '看看桌上。把它送过那条线。手不用碰它。'); await shot({ pos: () => brenner.head(V()).add(V(-0.25, 0.02, 0.6)), look: headOf(eleven), mm: 65, dur: 0.1, ap: 0.6 }); await say('十一', '我累了。'); await shot({ pos: offset(eleven, 0.3, 0.0, 0.35), look: headOf(brenner), mm: 60, dur: 0.1, ap: 0.4 }); await say('布伦纳', '做完这一次，今天结束。'); })()]);
    });
    el.cap.style.opacity = '0';
  }

  async function phaseTrial() {   // 00B
    P.phase = '00B';
    P.seated = true; P.camMode = 'seat'; P.seatYaw0 = 0.42; state.yaw = 0.42; state.pitch = -0.36;
    TK.allowed = true; targets.slider.on = true;
    objective('把钢块送过白线（手不碰它）');
    hint('准星对准钢块 · 按住左键蓄力 · 松开推出去');
    await until(() => W.sliderX > 0.16 && W.sliderV === 0 && !TK.holding);
    TK.allowed = false; targets.slider.on = false; hint(''); objective('');
    // 十一举起摊开的手叫停（坐着，只动上半身）
    if (eleven.motion) { eleven.motion.setOverlay('wave_up'); setTimeout(() => eleven.motion && eleven.motion.setOverlay(null), 1700); }
    await say('值班技师', '她举手了。读数还在往上。');
    await say('布伦纳', '关掉声音。看着我，慢一点。');
    P.seated = false;
  }

  async function phaseAftermath() {   // 00C
    P.phase = '00C';
    await cine(async () => {
      // 布伦纳托住她的手肘，移开水杯（绕开桌子走）
      brenner.walkTo(-1.2, -0.6, 0.9).then(() => brenner.walkTo(-1.2, 0.95, 0.9)).then(() => brenner.walkTo(-0.55, 1.05, 0.7)).then(() => brenner.face(0, 0.98));
      await shot({ pos: V(1.2, 0.95, 0.75), look: V(-0.2, 0.85, 0.5), mm: 50, dur: 2.6, ap: 0.3 });
      await tween(1.2, k => { S.cup.position.set(lerp(0.55, -0.4, k), 0.76 + Math.sin(k * Math.PI) * 0.12, lerp(0.3, -0.3, k)); });
      await shot({ pos: offset(eleven, -0.42, -0.02, -0.38), look: () => V(3, 1.05, 0.9), mm: 50, dur: 2.0, focus: 3.4, ap: 0.9 });
      // 三次等距沉响：00.3a 40 mm 沿玻璃侧移，人物倒影和红弧同框
      const thuds = (async () => {
        for (let i = 0; i < 3; i++) {
          await wait(i ? 1.35 : 0.5);
          au().ev.thud(); W.thud = 1; P.shake = Math.max(P.shake, 0.09);
          if (i === 1) { W.red = 0.35; tween(0.9, k => { S.redSweep.position.x = lerp(-2.0, 1.8, k); S.redSweep.material.opacity = Math.sin(k * Math.PI) * 0.85; }).then(() => { W.red = 0; }); }
          if (i === 2) { au().ev.papers(); tween(0.9, k => S.papers.forEach((p, j) => { p.rotation.x = -Math.PI / 2 + Math.sin(k * Math.PI) * (0.5 + j * 0.2); p.position.x = -0.62 + j * 0.006 + k * 0.06 * (j + 1); })); }
        }
      })();
      await shot({ pos: V(-1.9, 1.35, -1.85), pos2: V(1.4, 1.35, -1.85), look: V(-0.6, 1.2, -2.6), look2: V(0.6, 1.2, -2.6), mm: 40, dur: 4.6, ap: 0.2 });
      await thuds;
      tech.faceYaw(0.6);
      // 隔着观察窗拍技师：控制台上的显示器背面会挡住，挑一个看得见她的机位
      await shot({ pos: clearPos([V(0.4, 1.4, -1.6), V(-0.3, 1.78, -2.0), V(1.7, 1.62, -2.05), V(0.9, 2.05, -2.15), V(-1.3, 1.5, -2.2)], () => tech.head(V())), look: () => tech.head(V()), mm: 65, dur: 0.1, ap: 0.5 });
      au().ev.radio();
      await say('十一', '我可以走了吗？');
      await say('布伦纳', '可以离开这间屋。');
      await say('值班技师（内线）', '他们找您。下面的警报刚响。');
      // 押送员开锁，布伦纳拉开门
      au().ev.lockClick();
      brenner.walkTo(-0.3, 1.75, 1.0).then(() => brenner.walkTo(2.0, 1.75, 1.1)).then(() => brenner.walkTo(2.4, 0.9, 1.0));
      await shot({ pos: V(-1.2, 1.5, 1.9), look: V(2.6, 1.2, 0.9), mm: 32, dur: 2.2 });
      au().ev.doorOpen();
      await tween(1.0, k => { W.door = lerp(0, 1.45, k); });
      await say('布伦纳（对押送员）', '送她回观察房。门从外面锁。');
      // 十一盯着走廊另一头摆动的洗衣标牌；站起来，把椅子推回桌边
      W.signSwing = 1;
      await shot({ pos: clearPos([V(3.6, 1.55, -0.25), V(5.0, 1.5, -0.25), V(6.6, 1.5, -0.3), V(3.6, 1.55, 1.3)], () => S.laundry.position), look: () => S.laundry.position, mm: 85, dur: 1.8, ap: 0.3, focus: 9.6 });
      eleven.play('stand_up');
      // 站起来的动作原本会往前挪一点（往桌子里）：桌子就在面前，人留在椅子的位置，不往前挪
      const sd = eleven.motion ? eleven.motion.durOf('stand_up') : 2.6;
      void sd;
      await shot({ pos: V(-1.6, 1.2, 2.0), look: offset(eleven, 0, -0.3, 0), mm: 35, dur: 2.0 });
      await tween(0.7, k => { S.chair.position.z = lerp(0.98, 1.18, k); });
      // 布伦纳先走（下楼梯去看警报），十一跟押送员出门
      brenner.walkTo(5.2, 0.5, 1.6).then(() => brenner.walkTo(7.0, 0.0, 1.6)).then(() => brenner.show(false));
      orderly.walkTo(5.4, 0.9, 1.2);
      await wait(0.6);
      eleven.walkTo(1.0, 1.08, 1.0).then(() => eleven.walkTo(1.5, 0.9, 1.0)).then(() => eleven.walkTo(3.6, 0.9, 1.0));
      await shot({ pos: V(5.6, 1.6, 1.7), look: () => eleven.head(V()), mm: 35, dur: 4.2 });
      // 00.4a 转运走廊：拐角露出两个方向；押送员转身回电台
      orderly.walkTo(12.95, 0.7, 1.25);
      eleven.walkTo(8.4, 1.4, 1.1).then(() => eleven.walkTo(9.2, 1.6, 0.8));
      await shot({ pos: V(10.6, 1.25, 1.6), look: () => eleven.head(V()).add(V(0, -0.2, 0)), mm: 32, dur: 4.6 });
      orderly.faceYaw(Math.PI); orderly.play('radio');
      au().ev.radio();
      await say('电台', '正门维持原位。服务侧再报一次。');
      // 踩出拖鞋，贴到凹进墙里的布柜旁
      slippers.forEach((s, i) => { s.visible = true; s.position.set(eleven.pos.x - 0.1 + i * 0.16, 0.012, eleven.pos.z + 0.1); s.rotation.y = 0.3 * (i ? 1 : -1); });
      await eleven.walkTo(9.2, 2.25, 0.9);
      eleven.faceYaw(Math.PI / 2);
      await shot({ pos: V(10.4, 0.42, 1.0), look: V(9.2, 0.6, 2.2), mm: 32, dur: 1.6 });
      au().ev.radioEnd();
    });
  }

  async function phaseCorridor() {   // 00D
    P.phase = '00D'; P.cp = 'corridor';
    P.camMode = 'tp'; P.canMove = true; P.stealth = true; ply.camCur = null;
    state.yaw = -0.78; state.pitch = -0.12;
    TK.allowed = true; targets.cart.on = true;
    objective('把空布车推下坡，引开押送员<br><span style="font-size:12px;color:#9fb0aa">躲在布柜凹位里他看不见你</span>');
    hint('准星对准走廊尽头的布车 · 按住左键蓄力 · 松开');
    // 押送员：回电台（背对走廊）→ 转身扫一眼走廊 → 再回电台
    let orderlyMode = 'radio';
    watchers.push(() => sees(orderly, 9.5, orderlyMode === 'radio' ? 0.55 : 0.9));
    watchers.push(() => sees(cleaner, 8, 0.85));
    const ep = P.epoch;
    (async () => {
      try {
        while (P.epoch === ep && !W.cartHit) {
          orderly.faceYaw(Math.PI); orderlyMode = 'radio'; orderly.play('radio');
          await wait(7.5);
          if (W.cartHit) break;
          orderly.faceYaw(-Math.PI / 2); orderlyMode = 'look';
          await wait(3.2);
        }
      } catch (e) { }
    })();
    await until(() => W.cartHit);
    targets.cart.on = false; TK.allowed = false; hint('');
    au().ev.keys(); orderlyMode = 'walk';
    orderly.walkTo(13.0, -4.4, 1.3).then(() => orderly.face(13.2, -5.5));
    sayBg('押送员', '谁把这辆车放在坡上了？');
    await wait(2.4);
    sayBg('清运员（远处）', '我这里还开着。你去看外门，我看车。');
    // 清运员松开维修门，门慢慢回弹
    W.mDoorClosing = true; W.mDoorHeld = false;
    await wait(1.0);
    cleaner.walkTo(13.0, 2.6, 1.35).then(() => cleaner.walkTo(13.4, -4.6, 1.35)).then(() => cleaner.face(13.2, -5.5));
    orderly.walkTo(13.0, -5.75, 1.2).then(() => orderly.faceYaw(Math.PI));
    objective('沿亮着灯的洗衣标牌进侧廊，去维修门');
    await until(() => eleven.pos.z > 4.5 && eleven.pos.x > 11.8);
    P.stealth = false;
  }

  async function phaseDoor() {   // 00E
    P.phase = '00E';
    objective('用念力把维修门的支杆压进地上的停靠槽，别让门合上');
    TK.allowed = true; targets.strut.on = true; targets.mdoor.on = false;
    let hinted = false;
    const ep = P.epoch;
    (async () => { try { while (P.epoch === ep) { targets.mdoor.on = W.mDoor < 0.4 && !W.strutSeated; targets.strut.on = W.mDoor > 0.4 && !W.strutSeated; if (!hinted && eleven.pos.z > 7.5) { hinted = true; hint('对准门下沿的支杆 · 按住左键往下压 · 门转到槽口时它会落进去'); } await wait(0.2); } } catch (e) { } })();
    await until(() => W.strutSeated);
    hint(''); targets.strut.on = false; targets.mdoor.on = false;
    objective('门停住了 — 侧身钻出去');
    await until(() => eleven.pos.z > 11.75);
    // 押送员从背后追回来；门在身后回弹
    au().ev.radio();
    sayBg('押送员（背后）', '停下！十一！');
    W.strutSeated = false; W.strutUp = true; W.mDoorClosing = true;
    setTimeout(() => { if (P.epoch === ep) sayBg('十一', '（低声，迈出门槛）我听见了。'); }, 1800);
    await wait(1.2);
  }

  async function phaseFence() {   // 00F
    P.phase = '00F'; P.cp = 'outside';
    watchers.length = 0; orderly.show(false); cleaner.show(false);
    TK.allowed = true; P.canMove = true; P.camMode = 'tp';
    au().fade('hum', 0.0, 1.5); au().fade('hvac', 0.08, 1.5); au().fade('rain', 0.55, 1.2);
    objective('越过西南围栏 · 别让白车的车灯照到你<br><span style="font-size:12px;color:#9fb0aa">垃圾箱和货板后面可以躲</span>');
    // 白车：从正门慢慢开过服务车道（车灯朝前，被照到一秒多就会被发现）
    W.van.lights = 1; W.van.running = true; P.vanWatch = true;
    if (W.van.x < 50) W.van.x = 58;
    const ep = P.epoch;
    wait(2.5).then(() => { if (P.epoch === ep) vanGo([[30, 17], [10, 17.4], [-18, 17.6]], 3.0); }).catch(() => {});
    targets.flap.on = true;
    let shown = false;
    await until(() => { if (!shown && eleven.pos.z > 24) { shown = true; hint('对准围栏下半截松掉的网片 · 按住左键把它顶到外面的树根上'); } return W.flapLatched; });
    targets.flap.on = false; hint('');
    objective('从网片底下钻过去');
    await until(() => eleven.pos.z > S.fenceZ - 1.0 && Math.abs(eleven.pos.x - 18) < 1.1);
    // 00.6a 35 mm 围栏低角度平行跟拍：蹲下钻过去；病号服下摆在网片下扯掉一小片
    P.vanWatch = false; P.sus = 0; P.canMove = false; TK.allowed = false;
    eleven.place(18, S.fenceZ - 0.7, 0); eleven.faceYaw(0);
    eleven.play('crawl');
    const tr = eleven.motion ? eleven.motion.travelOf('crawl') : 1.17, cd = eleven.motion ? eleven.motion.durOf('crawl') : 5.3;
    const z0 = eleven.pos.z;
    const moving = tween(cd, k => { eleven.pos.z = z0 + Math.max(tr, 1.3) * k; });
    letterbox(true);
    await shot({ pos: V(16.1, 0.42, 29.4), pos2: V(16.5, 0.42, 30.9), look: () => eleven.pos.clone().add(V(0, 0.45, 0)), mm: 35, dur: cd * 0.55 });
    au().ev.tear(); S.rag.visible = true;
    await shot({ pos: V(16.5, 0.42, 30.9), pos2: V(16.6, 0.85, 31.8), look: () => eleven.pos.clone().add(V(0, 0.6, 0)), mm: 35, dur: cd * 0.45 });
    await moving;
    letterbox(false);
    P.camMode = 'tp'; P.canMove = true; ply.camCur = null; state.yaw = Math.PI; state.pitch = -0.2;
    await wait(0.3);
    au().ev.radio();
    sayBg('电台（身后）', '西南围栏，白车出去。找到她先报位置。');
    W.van.running = true; vanGo([[-18, 17.6], [-30, 17.6]], 5);
  }

  async function phaseRun() {   // 00G
    P.phase = '00G'; P.cp = 'slope';
    TK.allowed = false; P.canMove = true; P.camMode = 'tp';
    objective('顺着公用电线杆的雨棚灯，跑到公路涵洞');
    hint('按住 Shift 跑');
    setTimeout(() => hint(''), 3500);
    const C = S.culvert;
    await until(() => eleven.pos.z > C.zMouth + 0.5 && Math.abs(eleven.pos.x - C.x) < C.r);
    hint('');
  }

  async function phaseEnd() {   // 00G 末镜 + 片名 + 日期卡
    P.phase = 'end';
    await cine(async () => {
      const C = S.culvert;
      // 白车从东边沿公路开过来：正好在最后一个镜头里从涵洞顶上开过去（车灯扫过雨、照亮护栏和端墙）
      W.van = { ...W.van, x: 84, z: 51.4, yaw: -Math.PI / 2, speed: 9, lights: 1, running: true, path: null };
      vanGo([[-40, 51.6]], 9);
      eleven.walkTo(C.x - 0.35, C.zMouth + 1.6, 0.8);
      // 00.7a 28 mm 沟底低机位：她钻进黑洞洞的管口；右边前景是雨棚灯的电线杆，灯下的雨在发亮
      await shot({ pos: V(C.x + 1.25, -3.42, C.zMouth - 5.2), pos2: V(C.x + 1.0, -3.48, C.zMouth - 4.5), look: () => eleven.pos.clone().add(V(0, 0.55, 0)), mm: 28, dur: 2.4 });
      eleven.faceYaw(Math.PI);
      eleven.play('fear');
      // 管口透进来的冷光（月光 + 天光）：从她侧后方贴着管壁打进去，把人影拖进管子里
      P.keyOverride = { pos: V(C.x - 0.15, -2.75, C.zMouth - 0.7), aim: V(C.x + 0.2, -3.8, C.zMouth + 3.2), angle: 0.62, I: 7, color: 0x9db4e8 };
      // 00.7b 32 mm 管内反拍：她缩在左三分之一，背后是圆形的管口（雨、沟里的灯影、坡上的树剪影）
      await shot({ pos: V(C.x + 0.55, -3.42, C.zMouth + 4.4), pos2: V(C.x + 0.5, -3.45, C.zMouth + 3.9), look: V(C.x + 0.1, -3.3, C.zMouth - 0.5), mm: 32, dur: 3.6, focus: 2.6, ap: 0.22 });
      P.keyOverride = null;
      // 00.7c 24 mm 沟底仰拍：车灯从涵洞顶上扫过去，管口里只剩一片黑 —— 她藏住了
      // （机位放在沟正中、再往后退一点：两边的八字墙对称地框住管口，不会有一面墙斜着挡掉半个画面）
      await shot({ pos: V(C.x, -3.5, C.zMouth - 6.4), pos2: V(C.x + 0.05, -3.42, C.zMouth - 5.8), look: V(C.x, -2.1, C.zMouth + 0.8), mm: 24, dur: 3.8 });
      await wait(0.3);
    });
    objective('');
    fade(true, 500); await wait(0.7);
    au().stopAll(); au().ev.title();
    el.title.style.opacity = '1';
    await wait(5.2);
    el.title.style.opacity = '0';
    await wait(1.5);
    el.date.innerHTML = '前一晚<br>1983 年 11 月 6 日 20:45';
    el.date.style.opacity = '1';
    await wait(3.0);
    finish();
  }

  async function runChain(from) {
    const order = ['intro', 'trial', 'aftermath', 'corridor', 'door', 'fence', 'run', 'end'];
    const map = { intro: 'intro', trial: 'trial', corridor: 'corridor', outside: 'fence', slope: 'run' };
    let i = order.indexOf(map[from] || from);
    const ep = P.epoch;
    const fns = { intro: phaseIntro, trial: phaseTrial, aftermath: phaseAftermath, corridor: phaseCorridor, door: phaseDoor, fence: phaseFence, run: phaseRun, end: phaseEnd };
    try {
      // 从检查点直接进（不是开场）：黑场等着色器编好再亮
      if (i > 0 && !lmDoneFlag) { fade(true, 0); await lmReady; if (P.epoch !== ep) return; fade(false, 700); }
      for (; i < order.length; i++) {
        if (P.epoch !== ep) return;
        if (order[i] === 'corridor' && P.cp !== 'corridor') { setupFor('corridor'); toast('▸ 检查点 · 试验完成'); }
        if (order[i] === 'fence' && P.cp !== 'outside') { P.cp = 'outside'; toast('▸ 检查点 · 越过维修门'); }
        if (order[i] === 'run' && P.cp !== 'slope') { P.cp = 'slope'; toast('▸ 检查点 · 越过围栏'); }
        await fns[order[i]]();
      }
    } catch (e) { if (!e || !e.abort) console.error('prologue', e); }
  }

  let finished = false;
  function finish(skippedAll) {
    if (finished) return; finished = true;
    P.active = false;
    au().stopAll();
    flushAll(ABORT);
    for (const c of cast) if (c.motion) c.motion.mixer.stopAllAction();
    ui.remove(); st.remove(); document.body.classList.remove('prologue');
    post.dispose();
    // 释放序章的全部显存 / 内存：几何、材质、贴图（含光照贴图、画布贴图），角色的动画混合器
    const geos = new Set(), mats = new Set(), texs = new Set();
    const castRoots = new Set(cast.map(c => c.root));
    const underCast = o => { for (let p = o; p; p = p.parent) if (castRoots.has(p)) return true; return false; };
    scene.traverse(o => {
      if (o.userData && typeof o.userData.dispose === 'function') o.userData.dispose();
      if (underCast(o) && o !== band && o !== nose) return;      // 角色的网格 / 贴图和主世界共用，不能释放
      if (o.geometry) geos.add(o.geometry);
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) { mats.add(m); for (const k in m) { const t = m[k]; if (t && t.isTexture) texs.add(t); } }
    });
    if (scene.environment) texs.add(scene.environment);
    if (S.envIn) texs.add(S.envIn); if (S.envOut) texs.add(S.envOut);
    for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); for (const t of texs) t.dispose();
    for (const c of cast) if (c.motion) c.motion.mixer.uncacheRoot(c.model);
    scene.clear();
    renderer.renderLists && renderer.renderLists.dispose();
    if (window.__pro === P) { window.__lastBlocked = P.blockedShots || []; delete window.__pro; }
    P.S = P.scene = P.post = P.bake = P.cast = null;
    camera.near = prevNear; camera.far = prevFar; camera.fov = prevFov; camera.updateProjectionMatrix();
    api.onExit && api.onExit({ completed: !skippedAll });
  }

  // ---------------------------------------------------------------- 输入
  P.onKeyDown = e => {
    if (e.code === 'Backspace') { e.preventDefault(); if (P.inCine) { P.skipping = true; flushTimersResolve(); } return true; }
    if (e.code === 'Space' || e.code === 'Enter') { if (subAdvance) { e.preventDefault(); const r = subAdvance; subAdvance = null; r(); } return true; }
    if ((e.code === 'KeyE' || e.code === 'KeyJ') && !e.repeat) { tkPress(); return true; }
    return true;
  };
  P.onKeyUp = e => { if (e.code === 'KeyE' || e.code === 'KeyJ') tkRelease(false); };
  P.onMouseDown = e => { if (e.button === 0) tkPress(); };
  P.onMouseUp = e => { if (e.button === 0) tkRelease(false); };
  // 跳过：当前所有等待立刻结束（补间直接到终态）
  function flushTimersResolve() {
    for (const x of P.timers) x.res(); P.timers.length = 0;
    for (const x of P.tweens) { x.fn(1); x.res(); } P.tweens.length = 0;
    for (const a of cast) if (a.want) { const w = a.want; a.place(w.x, w.z); w.res(); }
    if (P.shots) applyShot(1);
    if (subAdvance) { const r = subAdvance; subAdvance = null; r(); }
  }

  // ---------------------------------------------------------------- 每帧
  P.frame = dt => {
    if (!P.active) return;
    // 计时器 / 条件 / 补间
    for (let i = P.timers.length - 1; i >= 0; i--) { const x = P.timers[i]; x.t -= dt; if (x.t <= 0) { P.timers.splice(i, 1); x.res(); } }
    for (let i = P.tweens.length - 1; i >= 0; i--) { const x = P.tweens[i]; x.t += dt; const k = Math.min(1, x.t / x.dur); x.fn(x.e(k)); if (k >= 1) { P.tweens.splice(i, 1); x.res(); } }
    for (let i = P.conds.length - 1; i >= 0; i--) { const x = P.conds[i]; if (x.fn()) { P.conds.splice(i, 1); x.res(); } }
    // 念力
    TK.fatigue = Math.max(0, TK.fatigue - dt);
    if (TK.holding) {
      TK.charge = Math.min(1, TK.charge + dt / 1.05);
      if (TK.charge >= 1) TK.strain = Math.min(1, TK.strain + dt / 2.3);
      TK.target.onHold && TK.target.onHold(dt, TK.charge);
      if (TK.strain >= 1) tkRelease(true);
      if (TK.strain > 0.82 && !TK.nose) { TK.nose = 1; }
    } else TK.strain = Math.max(0, TK.strain - dt * 0.55);
    if (nose) nose.material.opacity += ((TK.nose ? 0.92 : 0) - nose.material.opacity) * Math.min(1, dt * 2);
    // 人也是念力目标：能看见（视线没被墙 / 门 / 观察窗挡住；桌椅这类矮东西不挡）、没在演出里
    for (const a of PEOPLE) {
      const t = targets['npc_' + a.key];
      t.on = TK.allowed && !P.inCine && !failing && a.ok && a.vis && personVisible(a, dt);
    }
    TK.cand = TK.allowed && !TK.holding ? tkPick() : TK.target;
    post.uniforms.uStrain.value = Math.pow(TK.strain, 1.1) * 0.9;
    if (hintT > 0) { hintT -= dt; if (hintT <= 0) hint(''); }
    for (const a of cast) if (a !== eleven) a.update(dt);
    updateLifted(dt);
    updateExposed(dt);
    updatePlayer(dt);
    // 念力时手抖（透支越多抖得越厉害）
    if (TK.holding && eleven.bones) for (const b of [eleven.bones.forearmL, eleven.bones.forearmR]) if (b) { const k = 0.01 + TK.strain * 0.05; b.rotateX((Math.random() - 0.5) * k); b.rotateZ((Math.random() - 0.5) * k); }
    updateWorld(dt);
    updateCamera(dt);
    updateLights(dt);
    updateSuspicion(dt);
    // 准星
    const t = TK.allowed ? (TK.holding ? TK.target : TK.cand) : null;
    if (t && !P.inCine) {
      const p = t.point(_a).project(camera);
      el.ret.style.left = ((p.x * 0.5 + 0.5) * innerWidth) + 'px'; el.ret.style.top = ((-p.y * 0.5 + 0.5) * innerHeight) + 'px';
      el.ret.style.opacity = '1';
      el.ret.style.setProperty('--p', TK.holding ? TK.charge.toFixed(3) : '0');
      el.ret.style.setProperty('--c', TK.strain > 0.4 ? '#ff7a5a' : TK.fatigue > 0 ? '#777' : '#c8fff0');
    } else if (TK.allowed && !P.inCine) {
      el.ret.style.left = innerWidth / 2 + 'px'; el.ret.style.top = innerHeight / 2 + 'px'; el.ret.style.opacity = '0.35'; el.ret.style.setProperty('--p', '0'); el.ret.style.setProperty('--c', '#9aa');
    } else el.ret.style.opacity = '0';
    scene.updateMatrixWorld();
    // 着色器还在后台编译（黑场里）：先不画，不然第一帧会同步把几百个着色器全编一遍，卡十几秒
    if (!lmDoneFlag) return;
    post.render(scene, camera, dt);
  };
  P.resize = () => post.resize();
  P.dispose = () => finish(true);
  P.skipTo = cp => restartFrom(cp);
  P.debug = () => ({
    phase: P.phase, cp: P.cp, canMove: P.canMove, inCine: P.inCine, sus: +P.sus.toFixed(2),
    tk: { allowed: TK.allowed, holding: TK.holding, charge: +TK.charge.toFixed(2), strain: +TK.strain.toFixed(2), cand: TK.cand && TK.cand.id, fatigue: +TK.fatigue.toFixed(2), nose: TK.nose },
    W: { sliderX: +W.sliderX.toFixed(3), door: +W.door.toFixed(2), cartZ: +W.cartZ.toFixed(2), cartHit: W.cartHit, mDoor: +W.mDoor.toFixed(2), strut: +W.strut.toFixed(2), seated: W.strutSeated, flap: +W.flap.toFixed(2), latched: W.flapLatched, van: [+W.van.x.toFixed(1), +W.van.z.toFixed(1)] },
    eleven: eleven.pos.toArray().map(v => +v.toFixed(2)), yaw: +state.yaw.toFixed(2),
    cast: Object.fromEntries(Object.entries(P.cast).map(([k, a]) => [k, { ok: a.ok, vis: a.vis, pos: a.pos.toArray().map(v => +v.toFixed(2)), motion: !!a.motion }])),
  });

  tmark('actorsAndUI');
  setupFor(api.from || 'intro');
  // 着色器在光照贴图套好之后异步预编译（见上面 lmReady），这里不再同步编译
  scene.updateMatrixWorld(true);
  tmark('compileFirst');
  S.ready.then(() => {}).catch(() => {});
  runChain(api.from || 'intro');
  return P;
}
