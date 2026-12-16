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
// 演出都能跳过（退格 / Enter），但交给玩家的操作（滑块、布车、支杆、网片、涵洞）必须自己完成。
import * as THREE from './vendor/three.module.min.js';
import { buildPrologueSet } from './prologue-set.js';
import { createPost } from './prologue-post.js';
import { createPrologueAudio } from './prologue-audio.js';
import { prepareBake } from './prologue-bake.js';
import { warmShaders } from './shader-warm.js';
import { makeFace } from './face-life.js';
import { makeMouth } from './lipsync.js';
import { playVoice, stopVoice, preloadVoice } from './voice-over.js';
preloadVoice();

const FIX_I = 5;                                           // 一盏格栅灯盘正下方的发光强度（坎德拉；绝对值只和曝光有关）
// A线：天花灯盘过曝 —— LENS_GAIN 0.42→0.34（配合 prologue-set.js 灯罩材质逐盏 clone、光晕 0.07→0.045）
const RT_GAIN = 1, LENS_GAIN = 0.34, HEMI_IN = 0.35;          // 实时灯（只照角色 / 会动的东西）相对烘焙的比例、灯罩亮度、角色的环境补光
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
:root{--pro-font:"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Source Han Sans SC",system-ui,sans-serif;--pro-ink:#e9ecef;--pro-dim:#9fb0aa;--pro-accent:#ffd23c;--pro-red:#d23a2e;--pro-shadow:0 1px 2px #000,0 0 8px rgba(0,0,0,.85);--pro-shadow-crisp:0 1px 1px rgba(0,0,0,.95),0 0 3px rgba(0,0,0,.7),0 0 14px rgba(0,0,0,.35);--pro-sub:clamp(17px,1.32vw,23px);--pro-small:clamp(12px,.9vw,14px);--pro-track:.14em}
#pro{position:fixed;inset:0;pointer-events:none;z-index:30;font-family:var(--pro-font);font-variant-numeric:tabular-nums;color:var(--pro-ink)}
#pro .lb{position:absolute;left:0;right:0;height:0;background:#000;transition:height .7s ease}
#pro .lb.t{top:0}#pro .lb.b{bottom:0}#pro.cine .lb{height:10.5vh}
#pro .cap{position:absolute;left:4vw;top:13vh;font:500 15px/1.6 var(--pro-font);letter-spacing:3px;color:#d7dccf;text-shadow:var(--pro-shadow);opacity:0;transition:opacity .8s}
#pro .sub{position:absolute;left:50%;bottom:13vh;transform:translateX(-50%);max-width:62vw;text-align:center;font:500 var(--pro-sub)/1.5 var(--pro-font);letter-spacing:.02em;color:#ecebe4;text-shadow:var(--pro-shadow-crisp);opacity:0;transition:opacity .25s;-webkit-font-smoothing:antialiased}
#pro .sub b{font-weight:600;margin-right:.6em;color:var(--pro-dim);letter-spacing:var(--pro-track)}
#pro .obj{position:absolute;right:3.5vw;top:4vh;max-width:30vw;text-align:right;font:500 14px/1.6 var(--pro-font);color:#cfd6d0;text-shadow:var(--pro-shadow);opacity:0;transition:opacity .5s}
#pro .obj i{display:block;font-style:normal;font:600 11px/1.8 var(--pro-font);letter-spacing:4px;color:var(--pro-accent);opacity:.85}
#pro .hint{position:absolute;left:50%;bottom:22vh;transform:translateX(-50%);font:500 var(--pro-small)/1.5 var(--pro-font);letter-spacing:var(--pro-track);color:#e3e7e2;text-shadow:var(--pro-shadow-crisp);background:none;padding:0 0 5px;border-bottom:1px solid rgba(227,231,226,.22);opacity:0;transition:opacity .3s;white-space:nowrap}
#pro .ret{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;opacity:0;transition:opacity .2s}
#pro .ret::before{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(var(--c,#bff) calc(var(--p,0)*1turn), rgba(255,255,255,.12) 0);
  -webkit-mask:radial-gradient(circle, transparent 62%, #000 64%, #000 70%, transparent 72%);mask:radial-gradient(circle, transparent 62%, #000 64%, #000 70%, transparent 72%)}
#pro .ret::after{content:"";position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px;border-radius:50%;background:var(--c,#bff);box-shadow:0 0 6px var(--c,#bff)}
#pro .sus{position:absolute;left:50%;top:6vh;width:220px;height:6px;margin-left:-110px;background:rgba(255,255,255,.12);border-radius:3px;opacity:0;transition:opacity .3s;overflow:hidden}
#pro .sus div{height:100%;width:0;background:linear-gradient(90deg,#d9c27a,#e0402a)}
#pro .sus span{position:absolute;top:10px;left:0;right:0;text-align:center;font:600 11px/1 var(--pro-font);letter-spacing:4px;color:#e9d9c0;text-shadow:var(--pro-shadow)}
#pro .toast{position:absolute;left:4vw;bottom:7vh;font:600 var(--pro-small)/1.4 var(--pro-font);letter-spacing:.28em;color:var(--pro-ink);text-shadow:var(--pro-shadow-crisp);padding:0;opacity:0;transform:translateX(-8px);transition:opacity .6s,transform .6s}
#pro .toast::before{content:"";display:inline-block;width:20px;height:1px;margin:0 12px 0 0;vertical-align:middle;background:var(--pro-accent);opacity:.75}
#pro .toast.on{opacity:1;transform:none}
#pro .fade{position:absolute;inset:0;background:#000;opacity:0;transition:opacity .6s}
#pro .title{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;opacity:0;transition:opacity 1.4s;background:#000}
#pro .title .t1{font:900 120px/1 var(--pro-font);letter-spacing:.35em;margin-left:.35em;color:transparent;-webkit-text-stroke:2px #e8291c;
  text-shadow:0 0 12px rgba(232,41,28,.6),0 0 36px rgba(232,41,28,.3),0 0 80px rgba(232,41,28,.14)}
#pro .title .bar{width:56vw;max-width:720px;height:2px;background:#e8291c;box-shadow:0 0 8px rgba(232,41,28,.8);margin:22px 0}
#pro .title .t2{font:400 18px/1.8 var(--pro-font);letter-spacing:.6em;color:#e8291c;opacity:.85}
#pro .mfail{position:absolute;left:0;right:0;top:36%;padding:22px 0 18px;text-align:center;background:linear-gradient(90deg,transparent,rgba(0,0,0,.74) 16%,rgba(0,0,0,.74) 84%,transparent);opacity:0;transform:scale(1.08);transition:opacity .35s,transform .5s;pointer-events:none;z-index:40}
#pro .mfail.on{opacity:1;transform:none}
.mfail .t{font:900 54px/1 var(--pro-font);letter-spacing:8px;color:var(--pro-red);text-shadow:0 3px 0 #000,0 0 18px rgba(210,58,46,.45)}
.mfail .r{margin-top:12px;font:500 18px/1.4 var(--pro-font);color:#f2f2ee;letter-spacing:1px}
.mfail .k{margin-top:14px;font:600 14px/1.4 var(--pro-font);color:var(--pro-accent);letter-spacing:1px}
.mfail .k:empty{display:none}
#pro .date{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:300 clamp(18px,1.5vw,24px)/1.8 var(--pro-font);letter-spacing:.3em;color:#e6e6e0;opacity:0;transition:opacity 1s;background:#000;text-align:center}
`;

// batch2：车轮按车身实际位移滚动（白车 + 伏击车；轮子是 prologue-set buildVan 里名为 vanWheel 的 pivot，绕本地 x 轴转）
const _wheelState = new WeakMap();
function rollWheels(m, yaw) {
  let st = _wheelState.get(m);
  if (!st) { const ws = []; m.traverse(o => { if (o.name === 'vanWheel') ws.push(o); }); st = { ws, x: m.position.x, z: m.position.z }; _wheelState.set(m, st); }
  const dx = m.position.x - st.x, dz = m.position.z - st.z; st.x = m.position.x; st.z = m.position.z;
  if (!st.ws.length) return;
  const s = dx * Math.sin(yaw) + dz * Math.cos(yaw);   // 沿车头方向走了多少米（倒车为负）
  if (Math.abs(s) > 3) return;                          // 一帧挪 3 m 以上是换场景 / 重置摆位，不算滚
  for (const w of st.ws) w.rotation.x = (w.rotation.x + s / 0.38) % (Math.PI * 2);
}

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
    + '<div class="toast"></div><div class="fade"></div><div class="mfail"><div class="t">任务失败</div><div class="r"></div><div class="k"></div></div>'
    + '<div class="title"><div class="bar"></div><div class="t1">霍金斯</div><div class="bar"></div><div class="t2">第 一 季</div></div><div class="date"></div>';
  document.body.appendChild(ui);
  document.body.classList.add('prologue');
  const $ = s => ui.querySelector(s);
  const el = { cap: $('.cap'), sub: $('.sub'), obj: $('.obj'), hint: $('.hint'), ret: $('.ret'), sus: $('.sus'), susBar: $('.sus div'), toast: $('.toast'), fade: $('.fade'), title: $('.title'), date: $('.date'), mfail: $('.mfail') };
  const COLORS = { '十一': '#ffb0a6', '布伦纳': '#c9d7ff', '值班技师': '#bfe6c8', '押送员': '#f1d9a4', '清运员': '#e6d0f0', '电台': '#9fc4c4' };
  let subUntil = 0, subAdvance = null;
  function showSub(who, text) {
    el.sub.innerHTML = who ? `<b style="color:${COLORS[who.replace(/（.*）/, '')] || '#fff'}">${who}</b>${text}` : text;
    el.sub.style.opacity = '1';
  }
  function hideSub() { el.sub.style.opacity = '0'; }
  function objective(t, tag = '目标') { if (!t) setWP(null); el.obj.innerHTML = t ? `<i>${tag}</i>${t}` : ''; el.obj.style.opacity = t ? '1' : '0'; }
  function hint(t) { el.hint.textContent = t || ''; el.hint.style.opacity = t ? '1' : '0'; }
  function toast(t) { el.toast.textContent = String(t || '').replace(/^\s*▸\s*/, ''); el.toast.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => el.toast.classList.remove('on'), 2600); }
  function caption(t) {
    el.cap.textContent = ''; el.cap.style.opacity = '1';
    let i = 0; clearInterval(caption._t); clearTimeout(caption._h);
    // 录制修复：caption 按墙钟兜底自动收起（打完字再停约 4.5 s，至少 6 s）；原来只在 phaseIntro 结尾清，被跳检查点打断就一路带到室外。
    //   主线程卡顿时打字会落后：到点还没打完就每 0.4 s 再查，打完满 2.5 s 再收；从开始算总上限 12 s
    const t0 = performance.now(); let doneAt = 0;
    const chk = () => {
      const now = performance.now();
      if (now - t0 >= 12000 || (doneAt && now - doneAt >= 2500)) { clearInterval(caption._t); el.cap.style.opacity = '0'; return; }
      caption._h = setTimeout(chk, doneAt ? Math.max(50, 2500 - (now - doneAt)) : 400);
    };
    caption._h = setTimeout(chk, Math.max(6000, t.length * 55 + 4500));
    caption._t = setInterval(() => { el.cap.textContent = t.slice(0, ++i) + (i < t.length ? '▌' : ''); if (i >= t.length) { clearInterval(caption._t); doneAt = performance.now(); } }, 55);
  }
  function captionOff() { clearInterval(caption._t); clearTimeout(caption._h); el.cap.style.opacity = '0'; }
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
    const vs = P.skipping ? 0 : playVoice(who, text);   // 有配音就按配音时长走，没有就按字数估
    const dur = (vs > 0 ? Math.max(1.2, vs + 0.5) : Math.max(1.4, [...text].length * 0.16) + 0.4) + extra;
    converse(who, text, vs > 0 ? vs + 0.12 : dur);   // 有配音时，说话动作只跟配音走
    const spk = lipsOf(who);
    if (!P.skipping) lipsSpeak(spk, text, vs > 0 ? vs : dur);
    if (!P.skipping) await new Promise((res, rej) => { subAdvance = res; P.timers.push({ t: dur, res, rej, ep: P.epoch }); });
    subAdvance = null;
    hideSub();
    if (spk && spk.mouth) spk.mouth.stop();
  }
  // 不挡流程的台词（玩家还能动）
  function sayBg(who, text) { showSub(who, text); const vs = playVoice(who, text); lipsSpeak(lipsOf(who), text, vs > 0 ? vs : Math.max(1.4, [...text].length * 0.16) + 0.6); const ep = P.epoch; setTimeout(() => { if (P.epoch === ep) hideSub(); }, (vs > 0 ? Math.max(1.2, vs + 0.5) : Math.max(1.4, [...text].length * 0.16) + 0.6) * 1000); }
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
  let occlOut = null, occlOutT = 0, occlOutN = 0;
  function outdoorOccluders() {
    if (occlOut && (occlOutN >= 6 || performance.now() - occlOutT < 5000)) return occlOut;   // 录制修复：树 / 灌木异步载入，第一次建的缓存会漏掉晚到的叶丛：前 6 次每 5 s 重建
    occlOutT = performance.now(); occlOutN++;
    occlOut = [];
    const roots = new Set(cast.map(c => c.root));
    const bb = new THREE.Box3(), sz = new THREE.Vector3();
    scene.traverse(o => {
      if (!o.isMesh || o.isSkinnedMesh) return;
      for (let p = o; p; p = p.parent) if (roots.has(p)) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || (m.depthWrite === false && !(m.alphaTest > 0)) || (m.transparent && !(m.alphaTest > 0))) return;   // 录制修复：alphaTest 的树叶即使关了 depthWrite 也算挡镜头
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
      // 眨眼 / 眼神：有 blinkL / blinkR 形态键或眼骨的模型才有（face-life.js）；失败不能拖垮整个序章
      try { this.faceLife = makeFace(s.model, this); } catch (err) { this.faceLife = null; console.warn('makeFace failed', key, err); }
      // batch1：口型（lipsync.js）：有 jawOpen 形态键的模型才有，没有自动 null；台词在 say / sayBg 里 speak
      try { this.mouth = makeMouth(s.model); } catch (err) { this.mouth = null; console.warn('makeMouth failed', key, err); }
      if (this.motion && this.motion.bindFace) this.motion.bindFace(this.faceLife, this.mouth);
      this.root.updateMatrixWorld(true);
      this.headH = s.bones.head ? s.bones.head.getWorldPosition(_a).y : 1.5;
      this.speed = 0; this.want = null; this.yawT = null; this.vis = true;
    }
    get pos() { return this.root.position; }
    place(x, z, yaw) { this.root.position.set(x, groundY(x, z), z); if (yaw != null) { this.root.rotation.y = yaw; this.yawT = null; } this.want = null; this.speed = 0; this.npcV = 0; return this; }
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
      if (this.tk) { this.speed = 0; if (this.motion && this.vis) this.motion.update(dt, 0); if (this.mouth) this.mouth.update(dt); return; }
      const w = this.want;
      let target = 0;
      let mv = -1;   // batch2：walkTo 这一帧实际走的速度（-1 = 不是 walkTo 在推，比如玩家 / 念力）
      if (w) {
        const dx = w.x - this.pos.x, dz = w.z - this.pos.z, d = Math.hypot(dx, dz);
        if (d < 0.06) { this.want = null; w.res(); }
        else {
          target = Math.min(w.speed, d * 2.2 + 0.25);
          this.yawT = Math.atan2(dx, dz);
          // batch2：急转弯时先转身再走 —— 朝向和行进方向差太多（> 约 70°）就原地转（交给 hero-motion 的低速转身踏步），
          // 不然身子朝着旧方向、人却往侧面 / 后面平移（螃蟹步滑行）
          const yErr = Math.atan2(Math.sin(this.yawT - this.root.rotation.y), Math.cos(this.yawT - this.root.rotation.y));
          const al = Math.max(0, Math.min(1, (Math.cos(yErr) - 0.35) / 0.6));
          const step = Math.min(d, this.speed * dt * al);
          this.pos.x += dx / d * step; this.pos.z += dz / d * step;
          mv = dt > 1e-4 ? step / dt : 0;
        }
      }
      this.speed += (target - this.speed) * Math.min(1, dt * 6);
      if (this.yawT != null) {
        let d = this.yawT - this.root.rotation.y; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        this.root.rotation.y += d * Math.min(1, dt * 6);
      }
      this.pos.y += (groundY(this.pos.x, this.pos.z) - this.pos.y) * Math.min(1, dt * 12);
      // batch2：步态速度跟实际位移走（转身时不在原地空走、到点后不多迈 0.3 s 的「跑步机」步子）；不是 walkTo 推的就照旧用 this.speed
      if (mv >= 0 || this.npcV) { this.npcV = (this.npcV || 0) + (Math.max(mv, 0) - (this.npcV || 0)) * Math.min(1, dt * 10); if (mv < 0 && this.npcV < 0.02) this.npcV = 0; }
      const locoS = mv >= 0 || this.npcV ? this.npcV : this.speed;
      if (this.motion && this.vis) this.motion.update(dt, locoS);
      if (this.faceLife && this.vis) this.faceLife.update(dt);   // 必须在动画更新之后：眼骨 / 形态键叠在动画结果上
      if (this.mouth) this.mouth.update(dt);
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
  // batch1：口型（lipsync.js）：说话的人开口，其他人先闭嘴（上一句被按掉时）；旁白 / 电台 / 不在场的人没人动嘴
  function lipsOf(who) { const a = who && SPEAKERS[who.replace(/（.*）/, '')]; return a && a.ok && a.vis && a.mouth ? a : null; }
  function lipsSpeak(a, text, sec) { for (const c of cast) if (c.mouth && c !== a) c.mouth.stop(); if (a) a.mouth.speak(text, sec); }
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
    let best = null, bestA = 1e9;
    for (const t of Object.values(targets)) {
      if (!t.on) continue;
      const p = t.point(_b);
      const d = p.distanceTo(eleven.head(_c));
      if (d > t.range) continue;
      const dir = p.clone().sub(camera.position).normalize();
      const ang = Math.acos(clamp(dir.dot(fwd), -1, 1));
      const lim = t.cone || 0.2;
      // 选离准星最近的目标。原来的写法是 ang < bestA + 0.1：后注册的目标（人排在物件后面）角度差 0.1 以内就能把前面的顶掉，
      //   00E 里清运员从维修门那边走过来、站在支杆前面时，对准支杆按左键会把清运员举起来 → 直接任务失败。
      //   人另外加 0.08 的惩罚：要举人得明确对准他，物件和人挨在一起时优先选物件
      const score = ang + (t.person ? 0.08 : 0);
      if (ang < lim && score < bestA) { best = t; bestA = score; }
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
      P.tkFlash = 0.4;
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
    // 没压到底就松手：支杆弹回去；压到底（贴地）就停在地上，门往回关到槽口时自己卡进去
    onRelease() { if (!W.strutSeated && W.strut >= 0.08) W.strutUp = true; },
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
  // ---- 任务标记（GTA 式）：目标点黄色光柱 + 屏幕方位标/距离 + 小地图（室内放大显示墙体，绿点 = 目标）
  var WP = { at: null, t: 0 };
  function setWP(a) { if (WP) WP.at = a || null; }
  {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d'); const gr = g.createLinearGradient(0, 64, 0, 0);
    // alphaMap 读的是绿色通道，不是 alpha：渐变要画成不透明的灰度（白 → 黑），光柱往上才会真的淡出去
    gr.addColorStop(0, 'rgb(255,255,255)'); gr.addColorStop(0.45, 'rgb(90,90,90)'); gr.addColorStop(1, 'rgb(0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    const mat = o => new THREE.MeshBasicMaterial(Object.assign({ color: 0xffd23c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, side: THREE.DoubleSide }, o));
    const grp = new THREE.Group(); grp.visible = false;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1, 24, 1, true), mat({ alphaMap: tex, opacity: 0.55 }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.47, 40), mat({ opacity: 0.9 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
    grp.add(beam, ring);
    grp.traverse(m => { m.raycast = () => {}; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.renderOrder = 10; });
    scene.add(grp);
    const tag = document.createElement('div'); tag.className = 'pwp'; tag.innerHTML = '<i>▲</i><b></b><span></span>'; ui.appendChild(tag);
    const mm = document.createElement('canvas'); mm.className = 'pmm'; mm.width = mm.height = 180; ui.appendChild(mm);
    const css = document.createElement('style');
    css.textContent = '.pwp{position:fixed;left:0;top:0;transform:translate(-50%,-50%);pointer-events:none;text-align:center;opacity:0;transition:opacity .3s;z-index:30;font:700 12px/1.2 var(--pro-font);color:var(--pro-accent);text-shadow:0 1px 3px #000}'
      + '.pwp b{display:block;width:12px;height:12px;margin:0 auto 4px;background:#ffd23c;transform:rotate(45deg);border:2px solid #2a1f04;box-shadow:0 0 10px rgba(255,210,60,.85)}'
      + '.pwp i{display:none;font-style:normal;font-size:16px;line-height:16px}.pwp.edge i{display:block}.pwp.edge b{display:none}'
      + '.pmm{position:fixed;left:18px;bottom:18px;width:150px;height:150px;border-radius:50%;border:2px solid rgba(200,255,240,.35);box-shadow:0 0 12px rgba(0,0,0,.6);pointer-events:none;z-index:30;opacity:0;transition:opacity .4s}'
      + '@media (pointer:coarse){.pmm{left:auto;bottom:auto;right:12px;top:12px;width:104px;height:104px}}';
    ui.appendChild(css);
    Object.assign(WP, { grp, beam, ring, tag, arrow: tag.querySelector('i'), dist: tag.querySelector('span'), mm, mmCtx: mm.getContext('2d') });
  }
  const _wpW = new THREE.Vector3(), _wpS = new THREE.Vector3();
  function updateWaypoint(dt) {
    WP.t += dt;
    const p = eleven.pos, indoor = p.z < 11.1, cine = !!P.inCine;
    // 录制修复：小地图 / 方位标只在可玩段显示——载入黑场（lmReady 前、fade 盖着）、演出、失败画面里都隐藏（原来只看 inCine，开场黑场和演出前就亮着）
    const fadeK = parseFloat(el.fade.style.opacity || '0'), hudOk = !cine && lmDoneFlag && fadeK < 0.5 && !P.failOn && (!!P.canMove || !!WP.at);
    const show = !!WP.at && hudOk;
    WP.grp.visible = show;
    let d = 0;
    if (show) {
      if (typeof WP.at === 'function') WP.at(_wpW); else _wpW.set(WP.at[0], 0, WP.at[1]);
      const gy = groundY(_wpW.x, _wpW.z), h = indoor ? 2.4 : 6;
      d = Math.hypot(_wpW.x - p.x, _wpW.z - p.z);
      WP.grp.position.set(_wpW.x, gy, _wpW.z);
      WP.beam.scale.y = h; WP.beam.position.y = h / 2;
      // 镜头离光柱越近越透明（镜头贴着光柱时不再糊满半个屏幕）；人走到目标上也变淡
      const dc = Math.hypot(camera.position.x - _wpW.x, camera.position.z - _wpW.z);
      const camK = THREE.MathUtils.smoothstep(dc, 1.0, 5.0);
      WP.beam.material.opacity = (d < 1.6 ? 0.06 : (indoor ? 0.2 : 0.32)) * camK;
      WP.ring.material.opacity = 0.9 * Math.max(0.25, camK);
      const k = 1 + Math.sin(WP.t * 3) * 0.1; WP.ring.scale.set(k, k, 1);
      // 屏幕方位标：在屏幕内就标在目标上；在屏幕外 / 身后就贴边并用箭头指方向
      _wpS.set(_wpW.x, gy + Math.min(h, 1.5), _wpW.z).project(camera);
      let sx = _wpS.x, sy = _wpS.y; const behind = _wpS.z > 1;
      if (behind) { sx = -sx; sy = -sy; if (Math.abs(sx) < 0.05 && Math.abs(sy) < 0.05) sy = -1; }
      const m = 0.88, off = behind || Math.abs(sx) > m || Math.abs(sy) > m;
      if (off) { const s = m / Math.max(Math.abs(sx), Math.abs(sy), 1e-3); sx *= s; sy *= s; }
      WP.tag.style.left = ((sx * 0.5 + 0.5) * innerWidth) + 'px';
      WP.tag.style.top = ((-sy * 0.5 + 0.5) * innerHeight) + 'px';
      WP.tag.classList.toggle('edge', off);
      if (off) WP.arrow.style.transform = 'rotate(' + Math.atan2(sx, sy).toFixed(3) + 'rad)';
      WP.dist.textContent = Math.round(d) + ' m';
    }
    WP.tag.style.opacity = show && d > 2.2 ? '1' : '0';
    // 小地图：跟随朝向旋转，上方 = 十一面朝的方向
    WP.mm.style.opacity = hudOk ? '1' : '0';
    if (!hudOk) return;
    const c = WP.mmCtx, S2 = WP.mm.width, R = S2 / 2, sc = indoor ? 9 : 4, yaw = state.yaw;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, S2, S2);
    c.save(); c.beginPath(); c.arc(R, R, R - 1, 0, Math.PI * 2); c.clip();
    c.fillStyle = indoor ? 'rgba(22,30,32,0.88)' : 'rgba(14,26,18,0.88)'; c.fillRect(0, 0, S2, S2);
    c.translate(R, R); c.rotate(yaw); c.scale(sc, sc); c.translate(-p.x, -p.z);
    c.fillStyle = indoor ? 'rgba(205,220,215,0.8)' : 'rgba(170,190,180,0.6)';
    const lim = R / sc + 2;
    for (const s of S.solids.concat(dynSolids())) {
      if (s[2] < p.x - lim || s[0] > p.x + lim || s[3] < p.z - lim || s[1] > p.z + lim) continue;
      c.fillRect(s[0], s[1], Math.max(s[2] - s[0], 0.1), Math.max(s[3] - s[1], 0.1));
    }
    c.restore();
    if (show) {
      const dx = _wpW.x - p.x, dz = _wpW.z - p.z, cs = Math.cos(yaw), sn = Math.sin(yaw);
      let X = (dx * cs - dz * sn) * sc, Y = (dx * sn + dz * cs) * sc;
      const L = Math.hypot(X, Y), lm = R - 11;
      if (L > lm) { X *= lm / L; Y *= lm / L; }
      const pulse = 6 + Math.sin(WP.t * 4) * 1.2;
      c.fillStyle = '#3dff6e'; c.strokeStyle = '#04380f'; c.lineWidth = 2;
      c.beginPath(); c.arc(R + X, R + Y, pulse, 0, Math.PI * 2); c.fill(); c.stroke();
    }
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(R, R - 9); c.lineTo(R + 6, R + 6); c.lineTo(R, R + 3); c.lineTo(R - 6, R + 6); c.closePath(); c.fill();
    c.font = 'bold 12px system-ui,sans-serif'; c.fillStyle = 'rgba(200,255,240,.75)'; c.textAlign = 'center';
    c.fillText(indoor ? '室内' : '室外', R, S2 - 14);
  }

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
    const voSec = playVoice(lines[0], lines[1]);
    await new Promise(r => setTimeout(r, Math.max(1900, voSec * 1000 + 300)));
    if (P.epoch !== ep) { failing = false; return; }
    hideSub();
    await failScreen(`你在${name}面前用了能力 — 实验室封锁了`, P.phase === '00B' ? 'trial' : P.cp);
  }
  // 自动测试用：直接触发“在某人面前用了能力”的任务失败（key = brenner / tech / orderly / cleaner）
  P.exposeTest = key => { const a = P.cast[key]; if (!a) return 'no ' + key; missionFail(a); return 'ok'; };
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
    if (eleven.faceLife && eleven.vis) eleven.faceLife.update(dt);
    if (eleven.mouth) eleven.mouth.update(dt);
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
      // 录制修复（brief3）：凹位探头只在朝外（朝走廊 −z）时用。面朝凹位里面（yaw≈π）时探头机位贴着层板 → 整屏墙、人也看不见（pro-corridor-010）；
      //   这时改走下面的过肩镜头（身后就是走廊，够 2 m）。±0.15 回差防抖；朝外时和原来一样
      const fzF = -Math.cos(state.yaw);
      ply.peekOut = (inAlcove() && P.stealth) ? (ply.peekOut ? fzF < 0.15 : fzF < -0.15) : false;
      const peek = ply.peekOut;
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
          ply.rayHit = hits.length ? Math.max(0.45, hits[0].distance - 0.2) : null;   // 录制修复：原下限 1.05 m，1 m 以内的叶丛会把镜头留在叶子里；现在拉到叶前，再由下面的抬高俯拍保证看得见人
        }
        if (ply.rayHit != null && ply.rayHit < ply.camCur) ply.camCur = ply.rayHit;
      } else ply.rayHit = null;
      // 录制修复：身后被墙 / 叶丛逼近（camCur 远小于想要的 camDist）时往上抬、往下俯，对准人和她前方一点：
      //   走廊里不再贴墙正对一整屏墙（f16），室外不再埋在叶子里（f33）；距离够时 camLift = 0，画面和原来一样。凹位 peek 走上面单独的分支，不受影响
      //   brief3：camCur < 0.8（凹位里侧身 / 背贴墙）时 tight → 1：再抬 ≤ 0.35 m、换广角（30→18 mm）、俯看点拉到她脚前 0.5 m，保证头肩 + 前方地面入画；camCur ≥ 0.8 时 tight = 0，和上一版一致
      const camShort = Math.max(0, ply.camDist - ply.camCur), tight = clamp((0.8 - ply.camCur) / 0.6, 0, 1);
      const camLift = Math.min(0.7, camShort * 0.4) + tight * 0.35;
      let cy = pv.y - vy * ply.camCur + camLift;
      if (inn) cy = Math.min(cy, 2.78);
      cy = Math.max(cy, groundY(pv.x - vx * ply.camCur, pv.z - vz * ply.camCur) + 0.25);
      camera.position.set(pv.x - vx * ply.camCur, cy, pv.z - vz * ply.camCur);
      camera.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
      if (camLift > 0.05) {   // 抬起来以后朝人和前方 0.9 m 俯看（按抬高程度渐变，不跳）
        const fl = Math.hypot(vx, vz) || 1, kq = Math.min(1, (camLift - 0.05) / 0.25);
        const fd = lerp(0.9, 0.5, tight);
        _c.set(p.x + vx / fl * fd, lerp(pv.y - 0.35, p.y + 0.55, tight), p.z + vz / fl * fd);
        _q.setFromRotationMatrix(new THREE.Matrix4().lookAt(camera.position, _c, THREE.Object3D.DEFAULT_UP));
        camera.quaternion.slerp(_q, kq);
      }
      camera.fov += (fovOf(lerp(inn ? 30 : 32, inn ? 18 : 20, tight)) - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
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
    // A线：室内补光原值 0.05（2 m 处约 0.0125）几乎无效，逆光时脸 / 手发黑 → 0.30；室外 OUT.fill 不变
    if (fl) { fl.position.copy(camera.position).add(_c.set(0, 0.35, 0)); fl.intensity = out ? OUT.fill : 0.30; }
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
  // ---------------------------------------------------------------- 00H 公路伏击：实验室的车队堵住公路，十一用念力把车一辆辆掀飞
  //   车从公路两头开来，刹在涵洞上方的公路上，车灯照着坡底的她；停一会儿就有车开下路堤冲她来（被开到跟前 = 被抓，回检查点）。
  //   对准车按住左键：车被慢慢托离地面；蓄力够了松手 → 车翻着跟头被甩出公路；蓄力不够 → 车砸回地上，接着开。
  var AMB = { active: false, vans: [], flipped: 0, t: 0, caught: false };
  const AMB_HV = 1.15, AMB_ROADZ = 51.4;
  const AMB_PLAN = [   // 出发点 x → 停车点 x：两辆从东边来、两辆从西边来
    { x0: 66, x1: 28, delay: 0.0 },
    { x0: -30, x1: 13, delay: 0.5 },
    { x0: 80, x1: 23, delay: 1.1 },
    { x0: -44, x1: 18, delay: 1.6 },
  ];
  const _amV = new THREE.Vector3(), _amV2 = new THREE.Vector3(), _amQ = new THREE.Quaternion(), _amQ2 = new THREE.Quaternion(), _amUp = new THREE.Vector3(0, 1, 0);
  function makeAmbushVan(i) {
    const ud = S.van.userData; S.van.userData = {};          // userData 里放着材质，clone 时会被 JSON 化 —— 先拿掉
    const m = S.van.clone(true);
    S.van.userData = ud;
    const lightM = ud.lightM.clone(), tailM = ud.tailM.clone();   // 每辆车自己的车灯材质（撞坏的车灯单独闪）
    m.traverse(o => { if (o.isMesh) { if (o.material === ud.lightM) o.material = lightM; else if (o.material === ud.tailM) o.material = tailM; } });
    m.userData = { dyn: true };
    // 4 辆车都投影会让阴影贴图每帧多画一大堆：伏击车只接收阴影，不投
    m.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
    m.visible = false; scene.add(m);
    const a = { i, m, lightM, tailM, mode: 'off', x: 0, z: 0, yaw: 0, base: 0, speed: 0, tx: 0, t: 0, stopT: 0,
      c: new THREE.Vector3(), v: new THREE.Vector3(), ax: new THREE.Vector3(1, 0, 0), ang: 0, spin: 0, charge: 0, bounces: 0, flung: false };
    target('van_' + i, {
      range: 18, cone: 0.2,
      point: o => o.copy(a.c).add(_amV2.set(0, 0.2, 0)),
      onStart() { ambLift(a); },
      onHold(dt, c) { a.charge = c; },
      onPush() {},
      onRelease(c, forced) { ambFling(a, forced ? 0 : c); },
    });
    return a;
  }
  for (let i = 0; i < AMB_PLAN.length; i++) AMB.vans.push(makeAmbushVan(i));
  function ambushReset() {
    if (!AMB) return;
    AMB.active = false; AMB.flipped = 0; AMB.t = 0; AMB.caught = false;
    AMB.pv = { x: 0, z: 0 }; AMB.lastE = null; AMB.rush = false; AMB.chasing = false;
    for (const a of AMB.vans) { a.mode = 'off'; a.m.visible = false; a.flung = false; if (targets['van_' + a.i]) targets['van_' + a.i].on = false; }
    W.ambFlipped = 0; W.ambN = AMB.vans.length;
  }
  function ambushStart() {
    ambushReset(); AMB.active = true;
    AMB_PLAN.forEach((p, i) => {
      const a = AMB.vans[i];
      a.base = p.x0 > p.x1 ? -Math.PI / 2 : Math.PI / 2;
      Object.assign(a, { mode: 'drive', x: p.x0, z: AMB_ROADZ + (p.x0 > p.x1 ? -1.0 : 1.0), yaw: a.base, speed: 13, tx: p.x1, t: -p.delay, stopT: 0, ang: 0, spin: 0, charge: 0, bounces: 0, flung: false });
      a.m.visible = true; ambPlace(a);
    });
    au().ev.engineStart && au().ev.engineStart();
  }
  function ambObjective() {
    objective(`用念力把堵路的车掀翻 <b>${AMB.flipped} / ${AMB.vans.length}</b><br><span style="font-size:12px;color:#9fb0aa">对准车 · 按住左键蓄满再松手 · 别让车开到你跟前</span>`);
  }
  // 着地的车：贴着地形，只绕竖轴转
  function ambPlace(a) {
    const gy = groundY(a.x, a.z);
    a.m.position.set(a.x, gy, a.z);
    a.m.quaternion.setFromAxisAngle(_amUp, a.yaw);
    rollWheels(a.m, a.yaw);   // batch2：只在着地时滚；托起 / 飞出去的车轮不动
    a.c.set(a.x, gy + AMB_HV, a.z);
  }
  // 离地的车：以车身中心 c 为准，绕 ax 翻转
  function ambFree(a) {
    _amQ2.setFromAxisAngle(a.ax, a.ang);
    _amQ.setFromAxisAngle(_amUp, a.yaw);
    a.m.quaternion.copy(_amQ2).multiply(_amQ);
    a.m.position.copy(a.c).sub(_amV.set(0, AMB_HV, 0).applyQuaternion(a.m.quaternion));
  }
  function ambLift(a) {
    if (a.mode === 'off' || a.mode === 'down' || a.mode === 'fly') return;
    a.x = a.c.x; a.z = a.c.z;
    a.mode = 'held'; a.t = 0; a.charge = 0; a.ang = 0; a.speed = 0;
    a.ax.set(Math.cos(a.yaw), 0, -Math.sin(a.yaw));
    au().ev.sting && au().ev.sting(); au().ev.creak && au().ev.creak(0.8);
    P.shake = Math.max(P.shake, 0.07);
  }
  function ambFling(a, c, dirOverride) {
    if (a.mode !== 'held') return;
    const away = _amV.set(a.c.x - eleven.pos.x, 0, a.c.z - eleven.pos.z).normalize().clone();
    const dir = dirOverride ? dirOverride.clone().setY(0).normalize()
      : camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize().multiplyScalar(0.6).add(away.multiplyScalar(0.4)).normalize();
    a.ang = 0; a.t = 0;
    if (c < 0.4) {   // 蓄力不够：车砸回地上，接着开
      a.v.set(0, 0, 0); a.spin = 0; a.flung = false; a.bounces = 2; a.mode = 'fly';
      hintFlash('太重了 — 按住蓄满再松手');
      return;
    }
    // 速度别太大：原来 11.5 m/s 平抛 + 6.5 m/s 上抛，四辆车全飞出 20 m 撞到地形边上（z = 71 的夹边）。
    // 现在顺着公路方向带一点侧向，落在公路对面的沟里（离路中心 6–12 m），玩家看得见车翻滚落地
    // 实测：往远离她的方向甩，车会越过路堤落进公路后面的沟里（z 61–66、y −3），坡上根本看不到落地。
    // 改成主要顺着公路往两边甩、只带一点往后：车翻着跟头落在公路两头的路肩上，还在她视野里
    const along = Math.sign(a.c.x - eleven.pos.x) || 1;
    // z 分量只给一点：西边两辆停在 z 52.4（靠路堤外沿），0.35 会把它们甩出路堤（实测落到 z 58、y −3 的沟里）
    dir.set(along, 0, 0.08).normalize();
    const sp = 4.2 + c * 3.4;
    a.v.copy(dir).multiplyScalar(sp); a.v.y = 4.6 + c * 2.0;
    a.ax.crossVectors(_amUp, dir).normalize();
    a.spin = 3 + c * 3.5; a.flung = true; a.bounces = 0; a.mode = 'fly';
    au().ev.clang && au().ev.clang(); P.shake = Math.max(P.shake, 0.12);
  }
  function ambCaught(why) {
    if (AMB.caught) return;
    AMB.caught = true; P.caught = true;
    if (TK.holding) tkRelease(true);
    P.canMove = false; TK.allowed = false;
    hint(''); objective('');
    au().ev.sting && au().ev.sting();
    sayBg('电台', '截住了！别让她再动手！');
    const ep = P.epoch;
    setTimeout(() => { if (P.epoch === ep) failScreen(why || '被冲下路堤的车截住了', 'road'); }, 900);
  }
  // ---- 追车 AI：照 re3（GTA3 开源复刻）src/control/CarCtrl.cpp、CarAI.cpp 的写法
  //   · 任务 MISSION_RAMPLAYER_CLOSE：直接朝她当前位置开（SteerAICarWithPhysicsHeadingForTarget）
  //   · 任务 MISSION_BLOCKPLAYER_CLOSE：朝「她的位置 + 速度 × 提前量」开（提前量封顶约 7.8 m，MAX_SPEED_TO_ACCOUNT_IN_INTERCEPTING），
  //     离目标 5 m 内拉手刹横停（BLOCKPLAYER_HANDBRAKESTOP），被甩开到 10 m 外再接着追（DISTANCE_TO_SWITCH_FROM_STOP_TO_BLOCK）
  //   · 转向：目标角 − 车头角，限幅 0.5 rad（DEFAULT_MAX_STEER_ANGLE）；角差 0.4→1.2 rad 时车速线性降到 40%（FindSpeedMultiplier）；
  //     车速快、角差 > 0.7 rad 拉手刹甩尾（MIN_ANGLE_TO_APPLY_HANDBRAKE）
  //   · 绕障碍（FindAngleToWeaveThroughTraffic / WeaveForOtherCar）：快撞上的车和树，左右各推出一个能绕过去的角度，反复推到不再变，取离车头近的
  //   · 卡住（CCarAI::UpdateCarAI）：车速 < 0.9 m/s、一直在撞东西超过 2 秒 → TEMPACT_REVERSE 倒车 1.5 秒，方向盘反打
  //   · 横停的车堵在她身边、她站着不动超过 2.5 秒（re3 里警察下车抓人）→ 被抓
  const AMB_WB = 3.2, AMB_STEER = 0.5, AMB_VMAX = 7, AMB_ACC = 5.5, AMB_HL = 2.5, AMB_HW = 1.0, AMB_RAD = 2.7;
  const angN = x => { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };
  function ambChaseStart(a) {
    if (a.mode !== 'stop') return;
    Object.assign(a, { mode: 'creep', steer: 0, revT: 0, antiRev: 0, lastHit: -9, blockedT: 0, hb: false, mission: a.i % 2 ? 'block' : 'ram' });
    if (!AMB.chasing) { AMB.chasing = true; hintFlash('车开下路堤冲你来了 — 先掀翻最近的那辆！'); }
    au().ev.engineStart && au().ev.engineStart();
  }
  function ambBlocked(x, z, r) {
    for (const s of S.solids) if (x > s[0] - r && x < s[2] + r && z > s[1] - r && z < s[3] + r) return true;
    return false;
  }
  // re3 WeaveForOtherCar：只躲「快撞上」的（相对速度在约 2 秒内会碰上），躲的角度 = 障碍在车头方向上的投影宽度 / 距离
  function ambWeaveOne(a, ox, oz, ovx, ovz, hl, hw, rad, W) {
    const dx = ox - a.x, dz = oz - a.z, d = Math.hypot(dx, dz);
    if (d < 1) return;
    const vx = Math.sin(a.yaw) * a.speed - ovx, vz = Math.cos(a.yaw) * a.speed - ovz;
    if (((vx * dx + vz * dz) / d) * 2.2 < 1 + (rad + AMB_RAD) / d) return;
    const angB = Math.atan2(dx, dz), diff = angB - a.yaw;
    const len = (2 * (Math.abs(hl * Math.sin(diff)) + Math.abs(hw * Math.cos(diff))) + 1.2 * 2 * AMB_HW) / d;
    const w = len / 2;
    if (Math.abs(angN(angB - W.L)) < w) W.L = angN(angB - w);
    if (Math.abs(angN(angB - W.R)) < w) W.R = angN(angB + w);
  }
  function ambWeave(a, angT) {
    const W = { L: angT, R: angT }, range = Math.min(2, Math.abs(a.speed) / 25 + 1) * 12;
    const near = [];
    for (const s of S.solids) {
      const cx = (s[0] + s[2]) / 2, cz = (s[1] + s[3]) / 2;
      if (Math.abs(cx - a.x) > range || Math.abs(cz - a.z) > range) continue;
      near.push([cx, cz, (s[2] - s[0]) / 2, (s[3] - s[1]) / 2]);
    }
    for (let it = 0; it < 6; it++) {
      const L0 = W.L, R0 = W.R;
      for (const b of AMB.vans) {
        if (b === a || b.mode === 'off') continue;
        const bv = b.mode === 'creep' ? b.speed : 0;
        ambWeaveOne(a, b.c.x, b.c.z, Math.sin(b.yaw) * bv, Math.cos(b.yaw) * bv, AMB_HL, AMB_HW, AMB_RAD, W);
      }
      for (const o of near) ambWeaveOne(a, o[0], o[1], 0, 0, Math.max(o[2], o[3]), Math.min(o[2], o[3]), Math.hypot(o[2], o[3]), W);
      if (W.L === L0 && W.R === R0) break;
    }
    if (W.L === angT && W.R === angT) return angT;
    return Math.abs(angN(W.L - a.yaw)) < Math.abs(angN(W.R - a.yaw)) ? W.L : W.R;
  }
  function ambChase(a, dt) {
    const e = eleven.pos, C = S.culvert, pv = AMB.pv;
    const inPipe = e.z > C.zMouth - 0.2 && Math.abs(e.x - C.x) < C.r + 0.3;
    // 堵管口：按车在哪一侧分左右两个位置（按编号分的话两辆车要交叉换边，在管口前互相顶着）
    const slotX = C.x + (a.x >= C.x ? 1.6 : -1.6), slotZ = C.zMouth - 2.2;
    let tx, tz;
    if (inPipe) { tx = slotX; tz = slotZ; if (a.mission === 'ram') a.mission = 'block'; }
    else if (a.mission === 'ram') { tx = e.x; tz = e.z; }
    else {
      let ox = pv.x * 1.2, oz = pv.z * 1.2; const L = Math.hypot(ox, oz);
      if (L > 7.8) { ox *= 7.8 / L; oz *= 7.8 / L; }
      tx = e.x + ox; tz = e.z + oz;
    }
    const tgtD = Math.hypot(tx - a.x, tz - a.z);
    if (a.mission === 'block' && tgtD < 5) a.mission = 'blockstop';
    else if (a.mission === 'blockstop' && tgtD > 10) a.mission = 'block';
    // 方向盘 / 油门（SteerAICarWithPhysicsHeadingForTarget）
    const angRaw = Math.atan2(tx - a.x, tz - a.z);
    let steerT, vT, brake = false;
    a.hb = false;
    if (a.mission === 'blockstop') { steerT = 0; vT = 0; brake = true; a.hb = Math.abs(a.speed) > 2; }
    else {
      const angT = ambWeave(a, angRaw);
      const dAng = angN(angT - a.yaw);
      if (Math.abs(a.speed) > AMB_VMAX * 0.6 && Math.abs(dAng) > 0.7) a.hb = true;
      steerT = clamp(dAng, -AMB_STEER, AMB_STEER);
      const n = Math.max(0, Math.abs(angN(angRaw - a.yaw)) - 0.4), dd = 1.2 - 0.4;
      const mult = n > dd ? 0.4 : 1 - n / dd * 0.6;
      vT = AMB_VMAX * mult;
    }
    // 倒车（TEMPACT_REVERSE）：照常算任务的方向，反打方向盘往后退
    if (a.revT > 0) { a.revT -= dt; steerT = -steerT; vT = -4; brake = false; a.hb = false; }
    a.steer += (steerT - a.steer) * Math.min(1, dt * 6);
    const acc = brake ? 12 : (Math.sign(vT - a.speed) === Math.sign(a.speed) || a.speed === 0 ? AMB_ACC : 9);
    a.speed += clamp(vT - a.speed, -acc * dt, acc * dt);
    if (a.hb) a.speed -= Math.sign(a.speed) * Math.min(Math.abs(a.speed), 3 * dt);
    a.yaw += a.speed / AMB_WB * Math.tan(a.steer) * dt * (a.hb ? 1.8 : 1);
    // 车和车互相推开（碰撞）
    for (const b of AMB.vans) {
      if (b === a || b.mode === 'off') continue;
      const bx = b.c.x - a.x, bz = b.c.z - a.z, d = Math.hypot(bx, bz);
      if (d < 2.6 && d > 1e-3) { a.x -= bx / d * (2.6 - d) * 0.5; a.z -= bz / d * (2.6 - d) * 0.5; a.lastHit = P.t; }
    }
    const nx = a.x + Math.sin(a.yaw) * a.speed * dt, nz = a.z + Math.cos(a.yaw) * a.speed * dt;
    // 撞树就弹回；但车身已经卡进树里（当前位置就算“撞上”）时要放它出来，不然前进、倒车都被挡，车会永远停在树里
    if (!ambBlocked(nx, nz, 0.8) || ambBlocked(a.x, a.z, 0.8)) { a.x = nx; a.z = nz; } else { a.speed *= -0.3; a.lastHit = P.t; }
    a.x = clamp(a.x, -26, 56); a.z = clamp(a.z, 30, 66);
    // 卡住就倒车（CCarAI::UpdateCarAI：慢于 0.018 × 50 m/s、持续撞东西 2 秒）
    if (a.revT <= 0 && a.mission !== 'blockstop') {
      if (P.t - a.lastHit > 0.5 || Math.abs(a.speed) > 0.9) a.antiRev = 0; else a.antiRev += dt;
      if (a.antiRev > 2) { a.antiRev = 0; a.revT = 1.5; }
    }
    // 抓到她
    const hd = Math.hypot(e.x - a.x, e.z - a.z), herV = Math.hypot(pv.x, pv.z);
    if (!inPipe && hd < 2.8 && Math.abs(e.y - groundY(a.x, a.z)) < 1.3 && Math.abs(a.speed) > 1.5) return ambCaught('被冲过来的车撞倒了');
    if (inPipe && Math.hypot(a.x - slotX, a.z - slotZ) < 2.5) return ambCaught('躲进涵洞，被车堵死在管子里');
    if (a.mission === 'blockstop' && hd < 6 && herV < 1 && Math.abs(a.speed) < 0.5) {
      a.blockedT += dt;
      if (a.blockedT > 2.5) return ambCaught('被横停的车堵住，车上的人下来抓住了你');
    } else a.blockedT = 0;
  }
  function updateAmbush(dt) {
    // 被截住以后（失败画面期间）车队停住：不再有车开下来、不再弹“有车冲你来了”的提示
    if (!AMB.active || AMB.caught) return;
    AMB.t += dt;
    // 她的速度（追车瞄“预计位置”用）；她往涵洞冲（z > 44）就所有车一起压上去
    { const e = eleven.pos, L = AMB.lastE || (AMB.lastE = e.clone()), k = Math.min(1, dt * 4), idt = 1 / Math.max(dt, 1e-3);
      AMB.pv.x += ((e.x - L.x) * idt - AMB.pv.x) * k; AMB.pv.z += ((e.z - L.z) * idt - AMB.pv.z) * k; L.copy(e); }
    if (!AMB.rush && eleven.pos.z > 44) AMB.rush = true;
    const ex = eleven.pos.x, ez = eleven.pos.z;
    for (const a of AMB.vans) {
      targets['van_' + a.i].on = TK.allowed && !P.inCine && !AMB.caught && (a.mode === 'drive' || a.mode === 'stop' || a.mode === 'creep');
      a.t += dt;
      let lit = 1;
      if (a.mode === 'drive') {
        if (a.t >= 0) {
          const d = Math.abs(a.tx - a.x);
          a.speed += (Math.min(13, d * 1.4 + 0.3) - a.speed) * Math.min(1, dt * 2);
          a.x += Math.sign(a.tx - a.x) * Math.min(d, a.speed * dt);
          // 最后 8 m 车头往坡底这边打一点：刹住时车灯斜照着她
          const k = clamp(1 - d / 8, 0, 1);
          a.yaw = a.base + Math.sign(a.base) * 0.6 * ease(k);
          if (d < 0.25) { a.mode = 'stop'; a.stopT = 0; au().ev.carDoor && au().ev.carDoor(); }
        }
        ambPlace(a);
      } else if (a.mode === 'stop' || a.mode === 'creep') {
        a.stopT += dt;
        if (a.mode === 'stop') {
          // 车一辆接一辆下来（5 / 7.5 / 10 / 12.5 秒）；她往路堤 / 涵洞跑就全部一起压上去
          // 回归测试里 5 秒就冲下来、2 秒多撞到人，玩家来不及掀第一辆：改成 9 / 13 / 17 / 21 秒一辆接一辆
          if (a.stopT > 9 + a.i * 4 || AMB.rush) ambChaseStart(a);
        } else ambChase(a, dt);
        if (AMB.caught) return;
        ambPlace(a);
      } else if (a.mode === 'held') {
        // 托离地面：越蓄越高，车身发抖、车灯乱闪
        const gy = groundY(a.c.x, a.c.z);
        const ty = gy + AMB_HV + 0.3 + a.charge * 1.7 + Math.sin(a.t * 2.3) * 0.06;
        a.c.y += (ty - a.c.y) * (1 - Math.exp(-dt * 3));
        a.ang = Math.sin(a.t * 1.9) * 0.07 * (0.4 + a.charge) + (Math.random() - 0.5) * 0.02 * a.charge;
        lit = Math.random() < 0.2 ? 0.2 : 1;
        if (Math.random() < dt * 3) au().ev.scrape && au().ev.scrape(0.3 + a.charge * 0.5);
        ambFree(a);
      } else if (a.mode === 'fly') {
        a.v.y -= 9.8 * dt;
        a.c.addScaledVector(a.v, dt);
        // 别飞出地形网格
        if (a.c.z > 71) { a.c.z = 71; a.v.z = -Math.abs(a.v.z) * 0.2; }
        a.c.x = clamp(a.c.x, -28, 58);
        a.ang += a.spin * dt;
        const gy = groundY(a.c.x, a.c.z);
        const reach = 0.95 + 0.25 * Math.abs(Math.cos(a.ang));
        if (a.c.y - reach <= gy && a.v.y <= 0) {
          const imp = a.v.length();
          a.c.y = gy + reach;
          if (imp > 2.5) { au().ev.thud(); P.shake = Math.max(P.shake, Math.min(0.2, 0.04 + imp * 0.012)); }
          if (a.flung && a.bounces < 2 && imp > 4.5) {
            a.v.y = Math.abs(a.v.y) * 0.32; a.v.x *= 0.55; a.v.z *= 0.55; a.spin *= 0.55; a.bounces++;
            au().ev.clang && au().ev.clang();
          } else if (a.flung) {
            // 停稳：翻到最近的一面（侧翻 / 四脚朝天 / 正着），车灯坏了
            a.ang = Math.round(a.ang / (Math.PI / 2)) * (Math.PI / 2);
            a.c.y = gy + (Math.abs(Math.sin(a.ang)) > 0.5 ? 1.0 : AMB_HV);
            a.mode = 'down'; a.t = 0;
            AMB.flipped++; W.ambFlipped = AMB.flipped;
            if (AMB.flipped < AMB.vans.length) ambObjective();
          } else {
            a.mode = 'stop'; a.ang = 0; a.x = a.c.x; a.z = a.c.z; a.stopT = Math.max(0, a.stopT - 3);
            ambPlace(a); continue;
          }
        }
        ambFree(a);
      } else if (a.mode === 'down') {
        lit = a.t < 5 && Math.random() < 0.6 ? 0.35 : 0;   // 撞坏的车灯一闪一闪，几秒后灭
      } else lit = 0;
      a.lightM.emissiveIntensity = lit * 7; a.tailM.emissiveIntensity = lit * 4;
    }
  }
  // 自动测试用：直接把第 i 辆车举起来、按满蓄力往远离她的方向甩出去
  P.ambThrow = (i, c = 1) => {
    const a = AMB.vans[i];
    if (!a || a.flung || a.mode === 'off' || a.mode === 'fly' || a.mode === 'down') return false;
    ambLift(a); a.charge = c; a.c.y += 1.2;
    ambFling(a, c, _amV2.set(a.c.x - eleven.pos.x, 0, a.c.z - eleven.pos.z));
    return true;
  };
  // 自动测试用：镜头转向任意念力目标（slider / cart / strut / flap ...），返回转完后准星选中的目标
  P.aimTarget = id => {
    const t = targets[id]; if (!t) return 'no target ' + id;
    const p = t.point(new THREE.Vector3());
    for (let i = 0; i < 8; i++) {
      const c = camera.position, dx = p.x - c.x, dz = p.z - c.z;
      state.yaw = Math.atan2(dx, dz) + Math.PI;
      state.pitch = Math.atan2(p.y - c.y, Math.hypot(dx, dz));
      updateCamera(1 / 60); camera.updateMatrixWorld(true);
    }
    return tkPick() ? tkPick().id : null;
  };
  // 自动测试用：每辆伏击车的状态
  P.amb = () => AMB.vans.map(a => ({ i: a.i, mode: a.mode, c: a.c.toArray().map(v => +v.toFixed(1)), ang: +a.ang.toFixed(2), flung: a.flung, vis: a.m.visible }));
  // 自动测试用：镜头转向第 i 辆车（-1 = 涵洞）；state.yaw = π 时镜头朝 +z
  P.aimAt = i => {
    const p = i < 0 ? V(S.culvert.x, 0, S.culvert.zMouth) : AMB.vans[i] && AMB.vans[i].c;
    if (!p) return false;
    state.yaw = Math.atan2(p.x - eleven.pos.x, p.z - eleven.pos.z) + Math.PI; state.pitch = -0.04;
    return +state.yaw.toFixed(2);
  };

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
    rollWheels(van, v.yaw);   // batch2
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
  // ---------------------------------------------------------------- 任务失败（GTA 5 式）
  //   画面褪成灰 + 低沉的失败音效 + 屏幕中间一条黑带：大字「任务失败」+ 为什么失败。
  //   同一段失败满 10 次后可以按空格跳过这一段（直接进下一个检查点），按其他键重试
  P.fails = {};
  const SKIP_NEXT = { trial: 'corridor', corridor: 'outside', outside: 'slope', slope: 'road', road: 'end' };
  const FAIL_SKIP_AT = 10;
  // 十一已经出了维修门（门外的水泥坡），但支杆没卡住
  const doorEscape = () => eleven.pos.z > 11.75 && !W.strutSeated;
  async function failScreen(reason, cp) {
    if (P.failOn) return;             // 同一时间只出一个失败画面（比如被发现和撞门同时发生）
    P.failOn = true; P.caught = true;
    const ep = P.epoch;
    const n = P.fails[cp] = (P.fails[cp] || 0) + 1;
    P.lastFail = { reason, cp, n };
    if (TK.holding) tkRelease(true);
    P.canMove = false; TK.allowed = false; hint(''); objective('');
    au().ev.missionFail(); P.shake = Math.max(P.shake, 0.1);
    P.failVis = 1;
    const canSkip = n >= FAIL_SKIP_AT && !!SKIP_NEXT[cp];
    el.mfail.querySelector('.r').textContent = reason;
    el.mfail.querySelector('.k').textContent = canSkip ? `这一段已经失败 ${n} 次 · 按 空格 跳过 · 按其他键重试` : '';
    el.mfail.classList.add('on');
    await new Promise(r => setTimeout(r, 1300));
    let choice = 'retry';
    if (P.epoch === ep) {
      if (canSkip) choice = await new Promise(res => {
        const done = c => { P.failUI = null; res(c); };
        P.failUI = { key: e => { if (e.repeat) return true; if (e.preventDefault) e.preventDefault(); done(e.code === 'Space' ? 'skip' : 'retry'); return true; } };
        setTimeout(() => { if (P.failUI && P.epoch === ep) done('retry'); }, 12000);
      });
      else await new Promise(r => setTimeout(r, 1700));
    }
    if (P.epoch !== ep) return;
    fade(true, 450);
    await new Promise(r => setTimeout(r, 500));
    if (P.epoch !== ep) return;
    el.mfail.classList.remove('on'); P.failVis = 0;
    if (choice === 'skip') {
      P.fails[cp] = 0;
      if (cp === 'road') { P.skipAmbush = true; restartFrom('road'); } else restartFrom(SKIP_NEXT[cp]);
      toast('▸ 已跳过这一段');
    } else restartFrom(cp);
  }
  async function caught() {
    P.caught = true;
    const who = P.vanWatch ? '电台' : '押送员';
    showSub(who, P.vanWatch ? '看到她了！西南角！' : '停下！十一！');
    playVoice(who, P.vanWatch ? '看到她了！西南角！' : '停下！十一！');
    au().ev.radio();
    P.canMove = false; TK.allowed = false; if (TK.holding) tkRelease(true);
    const why = P.vanWatch ? '被白车的车灯照到了' : '被押送员发现了';
    const ep = P.epoch;
    await new Promise(r => setTimeout(r, 900));
    if (P.epoch !== ep) return;          // 这段时间里已经换了检查点：别再重来一次
    hideSub();
    await failScreen(why, P.cp);
  }

  // ---------------------------------------------------------------- 每个检查点的世界状态
  function setupFor(cp) {
    captionOff();   // 录制修复：跳检查点 / 重来 / 链内换检查点时清掉日期 caption（停打字 interval + 隐藏）
    P.cp = cp; P.sus = 0; P.caught = false; P.vanWatch = false; P.stealth = false; watchers.length = 0;
    resetPeople();
    TK.holding = false; TK.target = null; TK.charge = 0; TK.strain = 0; TK.fatigue = 0;
    if (eleven.motion) { eleven.motion.setOverlay(null); eleven.motion.cancel(); }
    for (const t of Object.values(targets)) t.on = false;
    ambushReset();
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
    if (cp === 'road') {
      showAll(eleven);
      E.stand(); E.place(20.0, 36.2, 0);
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
    stopVoice();
    P.skipping = false; P.inCine = false; subAdvance = null; hideSub(); hint('');
    P.failUI = null; P.failVis = 0; P.failOn = false; el.mfail.classList.remove('on');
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
    // lmReady 不归检查点中止机制管：等它的时候如果已经跳到别的检查点（epoch 变了），这条旧流程必须自己退出，
    // 不然开场过场会和新检查点的流程同时跑（镜头被抢走、布伦纳的台词盖在 00H 上）
    const ep0 = P.epoch;
    fade(true, 0); await lmReady; if (P.epoch !== ep0) throw ABORT;
    await Promise.race([wait(0.4), new Promise(r => setTimeout(r, 520))]); fade(false, 1800);   // 录制修复：黑场后的停顿走墙钟上限      // 光照贴图套好、着色器编完再亮起来（避免开场卡顿）
    await cine(async () => {
      caption('霍金斯实验室 · 1983 年 11 月 7 日 20:22');
      // 00.1a 85 mm 腕带特写（从她左后方、肘边往下看搭在腿上的左手），移焦到观察玻璃后的值班技师
      // 录制修复：录到的开场第一镜是观察窗后的设备 + 瓷砖柜台，十一 / 腕带都不在画面里。
      //   腕带位置先做合理性检查（离头水平 > 0.6 m 或高度不在头下 0.15–0.85 m → 姿势 / 挂点不对，改用坐姿估算的手腕位置）；
      //   机位按候选偏移挑第一个到手腕视线不被不透明网格挡住的（第一个候选 = 原机位，没挡就和原来一样）
      if (eleven.root) eleven.root.updateMatrixWorld(true);
      const wristEst = () => eleven.head(V()).add(V(-0.17, -0.48, -0.12));
      const wristOk = w => { const h = eleven.head(V()); return Math.hypot(w.x - h.x, w.z - h.z) < 0.6 && w.y < h.y - 0.15 && w.y > h.y - 0.85; };
      const useBand = !!band && wristOk(band.getWorldPosition(V()));
      const wrist = () => useBand ? band.getWorldPosition(V()) : wristEst();
      const w0 = wrist(), wCands = [V(-0.3, 0.3, 0.34), V(-0.38, 0.4, 0.12), V(-0.12, 0.46, 0.3), V(-0.42, 0.28, -0.06)].map(o => w0.clone().add(o));
      const wPick = wCands.find(c => !sightBlocked(c, w0, 0.06)) || wCands[0], wOff = wPick.clone().sub(w0);
      const wcam = () => wrist().add(wOff);
      P.wristShot = { useBand, wrist: w0.toArray().map(v => +v.toFixed(3)), off: wOff.toArray().map(v => +v.toFixed(2)), blockedAll: wCands.every(c => sightBlocked(c, w0, 0.06)) };   // 自检：开场腕带镜头实际用的挂点 / 机位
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
    setWP(o => S.table.localToWorld(o.set(W.sliderX, 0.8, 0)));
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
    setWP(o => o.set(13.2, 0, W.cartZ));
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
    // 还没把押送员引开就冲出维修门：任务失败（原来会一直等布车，任务卡死）
    await until(() => W.cartHit || doorEscape());
    if (!W.cartHit) { failScreen('还没把押送员引开就冲出了维修门 — 被清运员看见了', 'corridor'); throw ABORT; }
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
    setWP([12.8, 5.0]);
    await until(() => eleven.pos.z > 4.5 && eleven.pos.x > 11.8);
    P.stealth = false;
  }

  async function phaseDoor() {   // 00E
    P.phase = '00E';
    objective('维修门在慢慢关上：用念力把门下沿的支杆压到地上，门关到槽口时它会卡住');
    setWP(o => S.strutTip.getWorldPosition(o));
    TK.allowed = true; targets.strut.on = true; targets.mdoor.on = false;
    let hinted = false;
    const ep = P.epoch;
    (async () => { try { while (P.epoch === ep) { targets.mdoor.on = W.mDoor < 0.4 && !W.strutSeated; targets.strut.on = W.mDoor > 0.4 && !W.strutSeated; if (!hinted && eleven.pos.z > 7.5) { hinted = true; hint('对准门下沿的支杆 · 按住左键往下压 · 门转到槽口时它会落进去'); } await wait(0.2); } } catch (e) { } })();
    // 没卡住支杆就从门缝钻出去了 = 任务没做对：报任务失败（原来会一直等支杆入槽，任务卡死）
    await until(() => W.strutSeated || doorEscape());
    if (!W.strutSeated) { failScreen('没用支杆卡住维修门就钻了出去 — 门在身后撞上，押送员听见了', 'corridor'); throw ABORT; }
    hint(''); targets.strut.on = false; targets.mdoor.on = false;
    objective('门停住了 — 侧身钻出去');
    setWP([13.0, 12.3]);
    await until(() => eleven.pos.z > 11.75);
    setWP(null);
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
    setWP(o => o.set(18, 0, S.fenceZ - 0.6));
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
    setWP(o => o.set(18, 0, S.fenceZ - 0.6));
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
    setWP(o => o.set(S.culvert.x, 0, S.culvert.zMouth + 1.0));
    hint('按住 Shift 跑');
    setTimeout(() => hint(''), 3500);
    // 跑到坡底（还没进涵洞）就被公路上的车队堵住 → 00H
    // 半坡（z≈36）和公路差不多高：从这里能看清整排车灯；再往下到沟底，端墙和路堤会把公路挡住
    await until(() => eleven.pos.z > 36);
    hint('');
  }

  async function phaseAmbush() {   // 00H 公路伏击：车队从公路两头压过来，用念力把车一辆辆掀飞，再钻进涵洞
    P.phase = '00H'; P.cp = 'road';
    TK.allowed = false; P.canMove = false;
    if (P.skipAmbush) {   // 这一段失败满 10 次后选了跳过：车队这段直接算过，十一放到涵洞口前
      P.skipAmbush = false; ambushReset();
      eleven.place(S.culvert.x, S.culvert.zMouth + 0.9, 0);
      return;
    }
    ambushStart();
    const ep = P.epoch;
    au().ev.radio();
    await cine(async () => {
      eleven.faceYaw(0);
      const e = eleven.pos.clone();
      sayBg('电台', '公路两头都堵上了。四辆车，全压过去！');
      // 她身后偏上的机位：坡底的小身影，前面公路上一串车灯刹住
      // 录制修复（brief4）：brief3 的「挑第一个不被挡的」实测 7 个全被挡（前 5 body、后 2 road），退回第一个 → 仍暗、前景叶子、十一缩在右下角。
      //   改评分制，不再有「全挡就退回第一个」：她身后到两侧前方 11 个方位 × 3 个距离 × 3 个离地高度（高度按候选点地面算），
      //   硬性排除：贴树干（碰撞盒 0.5 m 内）、到身体 / 公路的连线穿地形（解析 groundY）；
      //   一轮（全部）：身体视线（胸 / 头；离她 1 m 内的灌木 / 草不算，身边灌木挡是常态）命中次数 × 离镜头越近罚越重、公路正中视线、构图放不放得下、距离 / 高度 / 偏离身后方位的轻微偏好；
      //   二轮（一轮前 10）：公路两端视线 + 画面里 3×3 条 4 m 短射线测前景叶子占比（罚得最重）。选总罚分最小的。
      //   构图：焦距从 35 到 20 mm，找第一个能让十一在画面下三分之一（ndc y −0.42）、公路正中在中上（ndc y 0.05–0.65）的；水平朝向十一和公路之间、偏公路
      const body = e.clone().add(V(0, 0.9, 0)), headP = e.clone().add(V(0, 1.35, 0)), roadC = V(20, -0.6, AMB_ROADZ);
      const roadL = V(15, -0.6, AMB_ROADZ), roadR = V(25, -0.6, AMB_ROADZ), t0 = performance.now(), _bb = new THREE.Box3(), _sz = new THREE.Vector3();
      // 遮挡物：室外遮挡列表去掉大片非实例化的地面 / 路面（地形由解析 groundY 管，不然低机位的射线全打在地上）
      const occ = outdoorOccluders().filter(o => o.visible && (o.isInstancedMesh || Math.max(..._bb.setFromObject(o).getSize(_sz).toArray().filter((v, i) => i !== 1)) <= 40));
      const hitsTo = (a, b, stopB) => { const d = a.distanceTo(b); if (d < stopB + 0.1) return []; _sray.set(a, b.clone().sub(a).divideScalar(d)); _sray.near = 0.05; _sray.far = d - stopB; return _sray.intersectObjects(occ, false); };
      const terrOK = (a, b) => { for (let i = 1; i < 10; i++) { const q = a.clone().lerp(b, i / 10); if (q.y < groundY(q.x, q.z) + 0.3) return false; } return true; };
      const nearTrunk = c => S.solids.some(s => c.x > s[0] - 0.5 && c.x < s[2] + 0.5 && c.z > s[1] - 0.5 && c.z < s[3] + 0.5);
      const nearW = d => 1 + 2 * clamp(1 - d / 4, 0, 1);   // 离镜头 4 m 内的遮挡在画面里占得大，罚到 3 倍
      const hname = h => h ? (h.object.name || (h.object.parent && h.object.parent.name) || h.object.type) + '@' + h.distance.toFixed(1) : '';
      const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
      const aspect = camera.aspect || 16 / 9;
      const compose = c => {
        const tb = body.clone().sub(c), tr = roadC.clone().sub(c);
        const aB = Math.atan2(-tb.y, Math.hypot(tb.x, tb.z)), aR = Math.atan2(-tr.y, Math.hypot(tr.x, tr.z));   // 俯角（向下为正）
        let mm = 0, th = 0, pit = 0, rN = 0, fit = 0;
        for (const m of [35, 32, 28, 24, 20]) {
          const t = Math.atan(12 / m), p = aB - Math.atan(0.42 * Math.tan(t)), r = Math.tan(p - aR) / Math.tan(t);
          if (r >= 0.05 && r <= 0.65) { mm = m; th = t; pit = p; rN = r; break; }
        }
        if (!mm) { mm = 22; th = Math.atan(12 / mm); pit = (aB + aR) / 2; rN = Math.tan(pit - aR) / Math.tan(th); fit = 1.5; }
        const azB = Math.atan2(tb.x, tb.z), azR = Math.atan2(tr.x, tr.z), az = azR + wrapA(azB - azR) * 0.45;
        const thH = Math.atan(Math.tan(th) * aspect), bx = wrapA(azB - az) / thH;
        if (Math.abs(bx) > 0.7) fit += 1 + 2 * (Math.abs(bx) - 0.7) / 0.3;
        const look = c.clone().add(V(Math.sin(az) * Math.cos(pit), -Math.sin(pit), Math.cos(az) * Math.cos(pit)).multiplyScalar(12));
        return { mm, th, thH, look, fit, rN, bx };
      };
      const cands = [];
      for (const azd of [0, -20, 20, -45, 45, -70, 70, -100, 100, -125, 125]) for (const r of [3.5, 5.5, 8]) for (const h of [1.8, 3.0, 4.4]) {
        const a = azd * Math.PI / 180, x = e.x + Math.sin(a) * r, z = e.z - Math.cos(a) * r;   // azd 0 = 她正后方（−z），±125 = 侧前方回望
        const c = V(x, groundY(x, z) + h, z), k = { o: [azd, r, h], c, pen: 1e3, rej: '' };
        cands.push(k);
        if (nearTrunk(c)) { k.rej = 'trunk'; continue; }
        if (!terrOK(c, body) || !terrOK(c, roadC)) { k.rej = 'terrain'; continue; }
        const cp = compose(c); Object.assign(k, cp);
        let bp = 0, nb = 0;
        for (const t of [body, headP]) { const hs = hitsTo(c, t, 1.0).slice(0, 2); nb += hs.length; for (const hh of hs) bp += nearW(hh.distance); if (!k.bh && hs[0]) k.bh = hname(hs[0]); }
        const rh = hitsTo(c, roadC, 3)[0], rp = rh ? 0.8 + 1.5 * clamp(1 - rh.distance / 4, 0, 1) : 0;
        if (rh) k.rh = hname(rh);
        k.nb = nb; k.nr = rh ? 1 : 0;
        k.pen = bp + rp + cp.fit + 0.25 * Math.abs(r - 5) + (h > 4 ? 0.3 : 0) + 0.004 * Math.abs(azd);
      }
      const top = cands.filter(k => !k.rej).sort((a, b) => a.pen - b.pen).slice(0, 10);
      for (const k of top) {
        for (const t of [roadL, roadR]) { const rh = hitsTo(k.c, t, 3)[0]; if (rh) { k.nr++; k.pen += 0.6 + clamp(1 - rh.distance / 4, 0, 1); } }
        const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(k.c, k.look, THREE.Object3D.DEFAULT_UP));
        let fh = 0;
        for (const ny of [-0.7, 0, 0.7]) for (const nx of [-0.7, 0, 0.7]) {
          _sray.set(k.c, V(nx * Math.tan(k.thH), ny * Math.tan(k.th), -1).normalize().applyQuaternion(q)); _sray.near = 0.05; _sray.far = 4;
          if (_sray.intersectObjects(occ, false).length) fh++;
        }
        k.fg = +(fh / 9).toFixed(2); k.pen += k.fg * 8; k.s2 = true;
      }
      const pool = top.length ? top : cands;
      const pick = pool.reduce((a, b) => (b.pen < a.pen ? b : a));
      if (!pick.look) Object.assign(pick, compose(pick.c));
      let pos2 = pick.c.clone().add(pick.c.clone().sub(body).setY(0).normalize().multiplyScalar(0.4)).add(V(0, 0.12, 0));   // 轻微后拉
      if (nearTrunk(pos2) || hitsTo(pos2, body, 1.0).length > hitsTo(pick.c, body, 1.0).length) pos2 = pick.c.clone();
      const r2 = v => v.toArray().map(x => +x.toFixed(2)), f2 = v => v == null ? undefined : +(+v).toFixed(2);
      P.ambushShot = {   // 自检：每个候选的罚分 / 遮挡，和选中的机位
        e: r2(e), ms: Math.round(performance.now() - t0), nOcc: occ.length,
        pick: { o: pick.o, pen: f2(pick.pen), mm: pick.mm, fg: pick.fg, nb: pick.nb, nr: pick.nr, bh: pick.bh || '', rh: pick.rh || '', rN: f2(pick.rN), bx: f2(pick.bx) },
        pos: r2(pick.c), pos2: r2(pos2), look: r2(pick.look), mm: pick.mm,
        cands: cands.map(k => ({ o: k.o, pen: f2(k.pen), rej: k.rej || undefined, mm: k.mm, nb: k.nb, nr: k.nr, fg: k.fg, bh: k.bh, rh: k.rh })),
      };
      await shot({ pos: pick.c, pos2, look: pick.look, mm: pick.mm, dur: 3.6 });
    });
    if (P.epoch !== ep) return;
    P.camMode = 'tp'; P.canMove = true; TK.allowed = true; ply.camCur = null; state.yaw = Math.PI; state.pitch = -0.06;
    ambObjective();
    setWP(o => {
      let best = null, bd = 1e9;
      for (const a of AMB.vans) if (!a.flung) { const d = Math.hypot(a.c.x - eleven.pos.x, a.c.z - eleven.pos.z); if (d < bd) { bd = d; best = a; } }
      if (best) o.set(best.c.x, 0, best.c.z); else o.set(S.culvert.x, 0, S.culvert.zMouth + 1.0);
    });
    hint('对准车 · 按住左键蓄力 · 蓄满再松手，把车掀出去');
    setTimeout(() => { if (P.epoch === ep) hint(''); }, 4500);
    await until(() => AMB.flipped >= AMB.vans.length);
    hint(''); TK.allowed = false;
    TK.nose = 1;
    sayBg('十一', '（鼻子里淌出血，喘着气）……');
    await wait(1.4);
    objective('趁乱钻进公路涵洞');
    const C = S.culvert;
    setWP(o => o.set(C.x, 0, C.zMouth + 1.0));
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
    const order = ['intro', 'trial', 'aftermath', 'corridor', 'door', 'fence', 'run', 'ambush', 'end'];
    const map = { intro: 'intro', trial: 'trial', corridor: 'corridor', outside: 'fence', slope: 'run', road: 'ambush' };
    let i = order.indexOf(map[from] || from);
    const ep = P.epoch;
    const fns = { intro: phaseIntro, trial: phaseTrial, aftermath: phaseAftermath, corridor: phaseCorridor, door: phaseDoor, fence: phaseFence, run: phaseRun, ambush: phaseAmbush, end: phaseEnd };
    try {
      // 从检查点直接进（不是开场）：黑场等着色器编好再亮
      if (i > 0 && !lmDoneFlag) { fade(true, 0); await lmReady; if (P.epoch !== ep) return; fade(false, 700); }
      for (; i < order.length; i++) {
        if (P.epoch !== ep) return;
        if (order[i] === 'corridor' && P.cp !== 'corridor') { setupFor('corridor'); toast('▸ 检查点 · 试验完成'); }
        if (order[i] === 'fence' && P.cp !== 'outside') { P.cp = 'outside'; toast('▸ 检查点 · 越过维修门'); }
        if (order[i] === 'run' && P.cp !== 'slope') { P.cp = 'slope'; toast('▸ 检查点 · 越过围栏'); }
        if (order[i] === 'ambush' && P.cp !== 'road') { P.cp = 'road'; toast('▸ 检查点 · 冲下树坡'); }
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
    if (P.failUI) return P.failUI.key(e);       // 任务失败画面在等玩家选：空格跳过 / 其他键重试
    // 跳过过场：退格或 Enter（小键盘的 Enter 也算）；不在过场里时 Enter 和空格一样，只是翻一句台词
    const isEnter = e.code === 'Enter' || e.code === 'NumpadEnter';
    if (e.code === 'Backspace' || (isEnter && P.inCine)) { e.preventDefault(); if (P.inCine && !e.repeat) { P.skipping = true; stopVoice(); flushTimersResolve(); } return true; }
    if (e.code === 'Space' || isEnter) { if (subAdvance) { e.preventDefault(); const r = subAdvance; subAdvance = null; r(); } return true; }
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
    // 帧率（指数平均，测试脚本读 P.fps）
    { const now = performance.now(); if (P._fpsT) { const f = 1000 / Math.max(1, now - P._fpsT); P.fps = P.fps ? P.fps + (f - P.fps) * 0.05 : f; } P._fpsT = now; }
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
    // 念力绿色滤镜（GTA 5 式技能滤镜）：按住时淡入，推 / 扔出去后再亮 0.4 秒；过场里不显示
    P.tkFlash = Math.max(0, (P.tkFlash || 0) - dt);
    const tkOn = !P.inCine && (TK.holding || P.tkFlash > 0) ? 1 : 0;
    post.uniforms.uTK.value += (tkOn - post.uniforms.uTK.value) * Math.min(1, dt * (tkOn ? 7 : 3));
    post.uniforms.uFail.value += ((P.failVis ? 1 : 0) - post.uniforms.uFail.value) * Math.min(1, dt * 3);
    if (hintT > 0) { hintT -= dt; if (hintT <= 0) hint(''); }
    for (const a of cast) if (a !== eleven) a.update(dt);
    updateLifted(dt);
    updateAmbush(dt);
    updateExposed(dt);
    updatePlayer(dt);
    // 念力时手抖（透支越多抖得越厉害）
    if (TK.holding && eleven.bones) for (const b of [eleven.bones.forearmL, eleven.bones.forearmR]) if (b) { const k = 0.01 + TK.strain * 0.05; b.rotateX((Math.random() - 0.5) * k); b.rotateZ((Math.random() - 0.5) * k); }
    updateWorld(dt);
    updateCamera(dt);
    updateWaypoint(dt);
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
  // 自动测试用：序章角色蒙皮撕裂扫描（同 tools/meshfix/tear-scan.js 的判据：边比绑定姿态长 ≥ 2 cm 且 ≥ 1.8 倍）
  //   参照 = 新建一份不动的同模型（绑定姿态）；被测 = 序章里这个角色，逐个动作逐帧推进动画再量
  P.tearScan = (key, clips) => {
    const a = P.cast[key]; if (!a || !a.ok || !a.motion) return { err: 'no actor ' + key };
    // 序章里的角色名（tech / orderly / cleaner）和模型名（carla / eric / claudia）不一样：按演员实际用的模型取绑定姿态
    const s = api.bindScanned(a.key); if (!s) return { err: 'no bind ' + a.key };
    const big = o => { let m = null; o.traverse(x => { if (x.isSkinnedMesh && (!m || x.geometry.attributes.position.count > m.geometry.attributes.position.count)) m = x; }); return m; };
    const refRoot = new THREE.Group(); refRoot.add(s.model); refRoot.updateMatrixWorld(true);
    const mR = big(refRoot), mA = big(a.root);
    if (!mR || !mA) return { err: 'no skinned mesh' };
    const n = mA.geometry.attributes.position.count, idx = mA.geometry.index ? mA.geometry.index.array : null;
    if (!idx || mR.geometry.attributes.position.count !== n) return { err: 'mesh mismatch', n, nr: mR.geometry.attributes.position.count };
    const v = new THREE.Vector3(), inv = new THREE.Matrix4(), M = new THREE.Matrix4();
    const skin = (m, root, out) => { root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert(); M.multiplyMatrices(inv, m.matrixWorld);
      for (let i = 0; i < n; i++) { m.getVertexPosition(i, v); v.applyMatrix4(M); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; } return out; };
    const bp = skin(mR, refRoot, new Float32Array(n * 3));
    const bl = new Float32Array(idx.length);
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const i = idx[t + e], j = idx[t + (e + 1) % 3]; bl[t + e] = Math.hypot(bp[i*3]-bp[j*3], bp[i*3+1]-bp[j*3+1], bp[i*3+2]-bp[j*3+2]); }
    const sw = mA.geometry.attributes.skinWeight, si = mA.geometry.attributes.skinIndex, dom = new Int16Array(n);
    for (let i = 0; i < n; i++) { let bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; dom[i] = si.getComponent(i, k); } } }
    const bones = mA.skeleton.bones.map(b => b.name.replace('mixamorig', '').replace(':', ''));
    let y0 = 1e9; for (let i = 1; i < n * 3; i += 3) y0 = Math.min(y0, bp[i]);
    const sk = new Float32Array(n * 3);
    const measure = () => {
      skin(mA, a.root, sk);
      let over = 0, worst = 0, worstPair = '', worstH = 0; const pairs = {};
      for (let t = 0; t < idx.length; t += 3) {
        let ext = 0, r = 0;
        for (let e = 0; e < 3; e++) { const i = idx[t + e], j = idx[t + (e + 1) % 3]; const L = Math.hypot(sk[i*3]-sk[j*3], sk[i*3+1]-sk[j*3+1], sk[i*3+2]-sk[j*3+2]), d = L - bl[t + e]; if (d > ext) { ext = d; r = L / Math.max(1e-6, bl[t + e]); } }
        if (ext >= 0.02 && r >= 1.8) {
          over++;
          const pr = [...new Set([dom[idx[t]], dom[idx[t+1]], dom[idx[t+2]]].map(b => bones[b]))].sort().join('|');
          pairs[pr] = (pairs[pr] || 0) + 1;
          if (ext > worst) { worst = ext; worstPair = pr; worstH = bp[idx[t] * 3 + 1] - y0; }
        }
      }
      return { over, worstCM: +(worst * 100).toFixed(1), worstPair, worstH: +worstH.toFixed(2), pairs };
    };
    const mo = a.motion, wasTk = a.tk;
    const list = clips || [['idle', 0], ['walk', 1.3], ['run', 3.5], 'fear', 'knocked', 'slump', 'push', 'radio', 'opendoor', 'search', 'sit', 'stand_up', 'wave', 'pickup', 'knock'];
    const out = { verts: n, tris: idx.length / 3, baseline: measure().over, clips: {} };
    for (const c of list) {
      const [id, spd] = Array.isArray(c) ? c : [c, 0];
      mo.cancel(); mo.setOverlay && mo.setOverlay(null);
      for (let i = 0; i < 30; i++) mo.update(1 / 30, spd);
      let dur = 2.5;
      if (!['idle', 'walk', 'run'].includes(id)) { if (!mo.play(id, { instant: true, hold: true })) { out.clips[id] = 'skip'; continue; } dur = mo.durOf(id) || 2.5; }
      const steps = Math.max(12, Math.round(dur * 8)); let worst = null; const pairs = {};
      for (let k = 0; k < steps; k++) {
        mo.update(dur / steps, spd);
        const m = measure();
        for (const p in m.pairs) pairs[p] = Math.max(pairs[p] || 0, m.pairs[p]);
        if (!worst || m.over > worst.over) worst = { over: m.over, cm: m.worstCM, pair: m.worstPair, h: m.worstH, t: +(k * dur / steps).toFixed(2) };
      }
      out.clips[id] = { worst, top: Object.entries(pairs).sort((x, y) => y[1] - x[1]).slice(0, 4) };
    }
    mo.cancel(); a.tk = wasTk;
    refRoot.traverse(o => { if (o.isMesh && o.geometry && o.geometry !== mA.geometry) o.geometry.dispose(); });
    return out;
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
