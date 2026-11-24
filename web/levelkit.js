// levelkit.js — 独立关卡的公共底座（第一幕起各关共用；序章 prologue.js 是它的原型）
//
//   界面：字幕 / 打字机字幕卡 / 目标 / 提示 / 互动提示 / 黑边 / 淡入淡出 / 标题卡 / 取景框 / 照片条
//   导演：wait / until / tween / say / shot（焦距 mm、景深），整批作废（epoch），跳过（退格）
//   演员：动捕驱动的扫描角色，走位 / 朝向 / 一次性动作 / 持续姿势 / 手持道具
//   玩家：第三人称过肩（不穿墙）、走 / 跑、碰撞；互动（E）；骑车（W/S/A/D/Shift）；手电（F）；相机取景（右键 / C）
//   灯光：固定数量的实时灯挑最近的灯具（不重编着色器）；室内静态网格可套 Blender 烘焙的光照贴图
import * as THREE from './vendor/three.module.min.js';
import { createPost } from './prologue-post.js';
import { createPrologueAudio } from './prologue-audio.js';
import { prepareBake } from './prologue-bake.js';
import { warmShaders } from './shader-warm.js';

const DEG = Math.PI / 180;
export const fovOf = mm => 2 * Math.atan(12 / mm) / DEG;
export const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
export const ease = x => x * x * (3 - 2 * x);
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ABORT = { abort: true };
const angWrap = d => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

const CSS = `
body.level #hud,body.level #minimap,body.level #log,body.level #quest,body.level #hpbar,body.level #crosshair,body.level #prompt,body.level #cine,body.level #touchUI,body.level #touchToggle,body.level #heroMenu,body.level #actMenu{display:none!important}
#lvl{position:fixed;inset:0;pointer-events:none;z-index:30;font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif;color:#e9ecef}
#lvl .lb{position:absolute;left:0;right:0;height:0;background:#000;transition:height .7s ease}#lvl .lb.t{top:0}#lvl .lb.b{bottom:0}#lvl.cine .lb{height:10.5vh}
#lvl .cap{position:absolute;left:4vw;top:13vh;font:500 15px/1.6 "Courier New",monospace;letter-spacing:2px;color:#d7dccf;text-shadow:0 0 8px rgba(0,0,0,.9);opacity:0;transition:opacity .8s}
#lvl .sub{position:absolute;left:50%;bottom:13vh;transform:translateX(-50%);max-width:70vw;text-align:center;font-size:20px;line-height:1.55;text-shadow:0 2px 6px #000,0 0 2px #000;opacity:0;transition:opacity .25s}
#lvl .sub b{font-weight:600;margin-right:.6em}
#lvl .obj{position:absolute;right:3.5vw;top:4vh;max-width:30vw;text-align:right;font-size:14px;line-height:1.6;color:#cfd6d0;text-shadow:0 1px 4px #000;opacity:0;transition:opacity .5s}
#lvl .obj i{display:block;font-style:normal;font-size:11px;letter-spacing:3px;color:#8fa2a0}
#lvl .hint{position:absolute;left:50%;bottom:22vh;transform:translateX(-50%);font-size:13px;letter-spacing:1px;color:#e8efe9;background:rgba(0,0,0,.45);padding:6px 14px;border-radius:4px;opacity:0;transition:opacity .3s;white-space:nowrap}
#lvl .act{position:absolute;left:50%;top:58%;transform:translate(-50%,0);font-size:14px;color:#f1f3ee;background:rgba(10,12,12,.55);border:1px solid rgba(255,255,255,.18);padding:5px 12px 5px 6px;border-radius:4px;opacity:0;transition:opacity .15s;white-space:nowrap}
#lvl .act kbd{display:inline-block;min-width:18px;text-align:center;font:600 12px/18px system-ui;background:#e9ecef;color:#111;border-radius:3px;margin-right:8px;padding:0 4px}
#lvl .toast{position:absolute;left:4vw;bottom:7vh;font-size:12px;letter-spacing:3px;color:#b9c6be;opacity:0;transition:opacity .6s}
#lvl .fade{position:absolute;inset:0;background:#000;opacity:0;transition:opacity .6s}
#lvl .card{position:absolute;left:6vw;bottom:16vh;opacity:0;transition:opacity 1s;text-shadow:0 2px 8px #000}
#lvl .card .c1{font:400 13px/1.6 serif;letter-spacing:.5em;color:#e8291c}
#lvl .card .c2{font:700 44px/1.2 "Songti SC","SimSun",serif;letter-spacing:.12em;color:#f2f0ea;margin:6px 0}
#lvl .card .c3{font:400 13px/1.6 "Courier New",monospace;letter-spacing:3px;color:#c9cfc8}
#lvl .vf{position:absolute;inset:8vh 10vw;border:1px solid rgba(255,255,255,.5);opacity:0;transition:opacity .15s}
#lvl .vf::before,#lvl .vf::after{content:"";position:absolute;left:50%;top:50%;width:26px;height:26px;margin:-13px;border:1px solid rgba(255,255,255,.55);border-radius:50%}
#lvl .vf span{position:absolute;right:10px;bottom:8px;font:12px "Courier New",monospace;color:#fff;letter-spacing:2px}
#lvl .flash{position:absolute;inset:0;background:#fff;opacity:0;transition:opacity .25s}
#lvl .photos{position:absolute;left:3vw;top:20vh;display:flex;flex-direction:column;gap:8px}
#lvl .photos div{width:118px;background:#f2efe6;padding:5px 5px 18px;box-shadow:0 3px 10px rgba(0,0,0,.6);transform:rotate(-2deg);font:11px "Courier New",monospace;color:#333;text-align:center}
#lvl .photos img{width:108px;height:72px;object-fit:cover;display:block;margin-bottom:3px;filter:sepia(.25) contrast(1.05)}
#lvl .ovl{position:absolute;inset:0;display:none;align-items:center;justify-content:center;pointer-events:auto;background:rgba(0,0,0,.35)}
`;

export function createLevel(api, cfg) {
  const { renderer, camera, keys, state } = api;
  const L = {
    id: cfg.id, active: true, phase: 'boot', epoch: 0, skipping: false, inCine: false,
    canMove: false, camMode: 'cine', t: 0, cp: null, timers: [], conds: [], tweens: [], shots: null, shake: 0,
    interact: [], mode: 'walk', expo: null, cast: [], log: [],
  };
  window.__lvl = L;

  // ---------------------------------------------------------------- set / post / audio
  const S = cfg.build(renderer);
  const scene = S.scene;
  const post = createPost(renderer);
  L.S = S; L.scene = scene; L.post = post;
  let audio = null;
  const NOAUD = { ev: new Proxy({}, { get: () => () => {} }), fade() {}, update() {}, stopAll() {} };
  const au = () => (audio || (audio = createPrologueAudio()) || NOAUD);
  L.au = au;
  const prevFar = camera.far, prevNear = camera.near, prevFov = camera.fov;
  camera.near = cfg.near || 0.04; camera.far = cfg.far || 260; camera.updateProjectionMatrix();

  // ---------------------------------------------------------------- UI
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const ui = document.createElement('div'); ui.id = 'lvl';
  ui.innerHTML = '<div class="lb t"></div><div class="lb b"></div><div class="cap"></div><div class="sub"></div>'
    + '<div class="obj"></div><div class="hint"></div><div class="act"></div><div class="toast"></div>'
    + '<div class="vf"><span></span></div><div class="photos"></div><div class="flash"></div>'
    + '<div class="card"><div class="c1"></div><div class="c2"></div><div class="c3"></div></div><div class="ovl"></div><div class="fade"></div>';
  document.body.appendChild(ui);
  document.body.classList.add('level');
  const $ = s => ui.querySelector(s);
  const el = { cap: $('.cap'), sub: $('.sub'), obj: $('.obj'), hint: $('.hint'), act: $('.act'), toast: $('.toast'), fade: $('.fade'), card: $('.card'), vf: $('.vf'), photos: $('.photos'), flash: $('.flash'), ovl: $('.ovl') };
  L.el = el; L.ui = ui;
  const COLORS = cfg.colors || {};
  let subAdvance = null;
  function showSub(who, text) {
    el.sub.innerHTML = who ? `<b style="color:${COLORS[who.replace(/（.*）/, '')] || '#fff'}">${who}</b>${text}` : `<span style="color:#cfd4cc;font-style:italic">${text}</span>`;
    el.sub.style.opacity = '1';
  }
  function hideSub() { el.sub.style.opacity = '0'; }
  const objective = (t, tag = '目标') => { el.obj.innerHTML = t ? `<i>${tag}</i>${t}` : ''; el.obj.style.opacity = t ? '1' : '0'; };
  const hint = t => { el.hint.textContent = t || ''; el.hint.style.opacity = t ? '1' : '0'; };
  let hintT = 0;
  const hintFlash = (t, s = 2.6) => { hint(t); hintT = s; };
  const toast = t => { el.toast.textContent = t; el.toast.style.opacity = '1'; clearTimeout(toast._t); toast._t = setTimeout(() => { el.toast.style.opacity = '0'; }, 2600); };
  function caption(t) {
    el.cap.textContent = ''; el.cap.style.opacity = '1';
    let i = 0; clearInterval(caption._t);
    caption._t = setInterval(() => { el.cap.textContent = t.slice(0, ++i) + (i < t.length ? '▌' : ''); if (i >= t.length) clearInterval(caption._t); }, 55);
  }
  const captionOff = () => { el.cap.style.opacity = '0'; };
  const letterbox = on => ui.classList.toggle('cine', on);
  const fade = (on, ms = 600) => { el.fade.style.transition = `opacity ${ms}ms`; el.fade.style.opacity = on ? '1' : '0'; };
  function card(c1, c2, c3) { $('.c1').textContent = c1 || ''; $('.c2').textContent = c2 || ''; $('.c3').textContent = c3 || ''; el.card.style.opacity = '1'; }
  const cardOff = () => { el.card.style.opacity = '0'; };
  Object.assign(L, { showSub, hideSub, objective, hint, hintFlash, toast, caption, captionOff, letterbox, fade, card, cardOff });

  // ---------------------------------------------------------------- 导演（重来时整批作废）
  function wait(sec) { if (L.skipping) return Promise.resolve(); return new Promise((res, rej) => L.timers.push({ t: sec, res, rej, ep: L.epoch })); }
  function until(fn) { if (fn()) return Promise.resolve(); return new Promise((res, rej) => L.conds.push({ fn, res, rej, ep: L.epoch })); }
  function tween(dur, fn, e = ease) {
    if (L.skipping || dur <= 0) { fn(1); return Promise.resolve(); }
    return new Promise((res, rej) => L.tweens.push({ t: 0, dur, fn, e, res, rej, ep: L.epoch }));
  }
  const lineDur = (text, extra = 0) => Math.max(1.4, [...text].length * 0.16) + 0.4 + extra;
  async function say(who, text, extra = 0) {
    showSub(who, text);
    const a = who && L.speakers && L.speakers[who.replace(/（.*）/, '')];
    if (a && a.talk) a.talk(lineDur(text, extra), text);
    if (a) converse(a, lineDur(text, extra));
    if (cfg.voice) cfg.voice(who, text);
    if (!L.skipping) await new Promise((res, rej) => { subAdvance = res; L.timers.push({ t: lineDur(text, extra), res, rej, ep: L.epoch }); });
    subAdvance = null; hideSub();
  }
  // 对话的身体语言：说话的人看着对方（上一个说话的人优先，否则最近的人），
  // 旁边的人看向说话的人、偶尔点头、换重心（hero-motion / motion-life 里实现）
  function converse(a, dur) {
    if (!a.ok || !a.motion || !a.motion.listen) return;
    const near = L.cast.filter(c => c !== a && c.ok && c.vis && c.motion && c.motion.listen && c.pos.distanceTo(a.pos) < 7);
    if (near.length) {
      const prev = L.lastSpeaker && L.lastSpeaker !== a && near.includes(L.lastSpeaker) ? L.lastSpeaker : null;
      const to = prev || near.reduce((b, c) => (c.pos.distanceToSquared(a.pos) < b.pos.distanceToSquared(a.pos) ? c : b));
      a.motion.convLookAt(o => to.head(o), dur);
      for (const c of near) c.motion.listen(o => a.head(o), dur, { busy: c.handBusy() });
    }
    L.lastSpeaker = a;
  }
  L.converse = converse;
  function sayBg(who, text) { showSub(who, text); const ep = L.epoch; setTimeout(() => { if (L.epoch === ep) hideSub(); }, lineDur(text, 0.2) * 1000); }
  function flushAll(reason) { for (const list of [L.timers, L.conds, L.tweens]) { for (const x of list) x.rej(reason); list.length = 0; } }
  function flushResolve() {
    for (const x of L.timers) x.res(); L.timers.length = 0;
    for (const x of L.tweens) { x.fn(1); x.res(); } L.tweens.length = 0;
    for (const a of L.cast) if (a.want) { const w = a.want; a.place(w.x, w.z); a.want = null; w.res(); }
    if (L.shots) applyShot(1);
    if (subAdvance) { const r = subAdvance; subAdvance = null; r(); }
  }
  Object.assign(L, { wait, until, tween, say, sayBg });

  // ---------------------------------------------------------------- 镜头
  // shot({ pos, look, mm, pos2, look2, mm2, dur, focus, focus2, ap, ap2, e, roll })   pos / look 可以是函数（跟拍）
  function shot(o) {
    const s = { ...o, t: 0 };
    s.mm2 = o.mm2 || o.mm || 35; s.pos2 = o.pos2 || o.pos; s.look2 = o.look2 || o.look;
    s.focus2 = o.focus2 ?? o.focus; s.ap2 = o.ap2 ?? o.ap ?? 0;
    L.shots = s; L.camMode = 'cine';
    applyShot(L.skipping ? 1 : 0);
    if (L.skipping) return Promise.resolve();
    return wait(o.dur || 3);
  }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  const val = (v, out) => out.copy(typeof v === 'function' ? v() : v);
  function applyShot(k) {
    const s = L.shots; if (!s) return;
    const e = (s.e || ease)(clamp(k, 0, 1));
    camera.position.lerpVectors(val(s.pos, _a), val(s.pos2, _b), e);
    const Lk = _c.lerpVectors(val(s.look, _a), val(s.look2, _b), e);
    camera.up.set(0, 1, 0); camera.lookAt(Lk);
    if (s.roll) camera.rotateZ(s.roll);
    camera.fov = lerp(fovOf(s.mm || 35), fovOf(s.mm2), e); camera.updateProjectionMatrix();
    const fd = s.focus == null ? camera.position.distanceTo(Lk) : lerp(s.focus, s.focus2, e);
    post.uniforms.uFocus.value = fd; post.uniforms.uAperture.value = lerp(s.ap || 0, s.ap2, e);
  }
  async function cine(fn) {
    L.inCine = true; const was = L.canMove; L.canMove = false; letterbox(true); hint(''); L.camMode = 'cine'; el.act.style.opacity = '0';
    try { await fn(); } finally { L.inCine = false; L.skipping = false; letterbox(false); hideSub(); }
  }
  Object.assign(L, { shot, cine, applyShot });

  // ---------------------------------------------------------------- 演员
  const groundY = (x, z) => S.groundY ? S.groundY(x, z) : 0;
  class Actor {
    constructor(key, opts = {}) {
      const s = api.bindScanned(key);
      this.key = key; this.ok = !!s; this.name = opts.name || key;
      this.root = new THREE.Group(); scene.add(this.root);
      this.speed = 0; this.want = null; this.yawT = null; this.vis = true; this.talkT = 0; this.props = [];
      if (!s) return;
      this.model = s.model; this.bones = s.bones; this.root.add(s.model);
      s.model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
      const src = api.scanCache.get(key);
      this.motion = src ? api.createHeroMotion(s.model, src.scene, s.mixamo ? 'mixamo' : 'scan', { randomPhase: !opts.player, armDamp: opts.armDamp, groundY: S.groundY ? groundY : null }) : null;
      this.root.updateMatrixWorld(true);
      this.headH = s.bones.head ? s.bones.head.getWorldPosition(_a).y : 1.5;
      this.findBone = n => { let b = null; this.model.traverse(o => { if (!b && o.isBone && (o.name === n || o.name.replace(/^mixamorig:?/, '') === n)) b = o; }); return b; };
    }
    get pos() { return this.root.position; }
    place(x, z, yaw) { this.root.position.set(x, groundY(x, z) + (this.yOff || 0), z); if (yaw != null) { this.root.rotation.y = yaw; this.yawT = null; } this.want = null; this.speed = 0; return this; }
    show(v) { this.root.visible = v; this.vis = v; return this; }
    face(x, z) { this.yawT = Math.atan2(x - this.pos.x, z - this.pos.z); return this; }
    faceYaw(y) { this.yawT = y; return this; }
    walkTo(x, z, speed = 1.3) {
      if (L.skipping) { this.root.rotation.y = Math.atan2(x - this.pos.x, z - this.pos.z) || this.root.rotation.y; this.place(x, z); return Promise.resolve(); }
      return new Promise((res, rej) => { this.want = { x, z, speed, res, rej, ep: L.epoch }; });
    }
    async walkPath(pts, speed = 1.3) { for (const [x, z] of pts) await this.walkTo(x, z, speed); }
    play(id, o) { return this.motion && this.motion.play(id, o); }
    hold(id, o = {}) { return this.play(id, { hold: true, instant: !!o.instant, loop: !!o.loop, rate: o.rate }); }
    release() { if (this.motion && this.motion.playing) this.motion.cancel(); return this; }
    overlay(id) { if (this.motion) this.motion.setOverlay(id); return this; }
    talk(sec, text = '') { this.talkT = sec; if (this.motion && this.motion.life) { this.lifeTalk = true; this.motion.talk(sec, text, { busy: this.handBusy() }); } }
    // 手里拿着道具的那只手（说话时不让它比划）：'l' | 'r' | 'b' | ''
    handBusy() {
      let l = false, r = false;
      for (const p of this.props) {
        const n = p.parent && p.parent.isBone ? p.parent.name : '';
        if (/left|_l$|\.l$/i.test(n)) l = true; else if (/right|_r$|\.r$/i.test(n)) r = true;
      }
      return l && r ? 'b' : l ? 'l' : r ? 'r' : '';
    }
    lookAt(target, o) { if (this.motion && this.motion.lookAt) this.motion.lookAt(target, o); return this; }
    head(out = new THREE.Vector3()) { return this.bones && this.bones.head ? this.bones.head.getWorldPosition(out) : out.copy(this.pos).setY(this.pos.y + 1.5); }
    // 手持道具：挂到手骨上，世界坐标给定姿态（第一次放好就跟着手走）
    attach(boneName, mesh, localPos = V(0, 0, 0), localRot = new THREE.Euler()) {
      const b = this.findBone ? this.findBone(boneName) : null; if (!b) { scene.add(mesh); return mesh; }
      const s = 1 / (this.model.scale.x || 1);
      mesh.position.copy(localPos).multiplyScalar(s); mesh.rotation.copy(localRot); mesh.scale.multiplyScalar(s);
      b.add(mesh); this.props.push(mesh); return mesh;
    }
    update(dt) {
      if (!this.ok) return;
      const w = this.want; let target = 0;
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
      if (this.yawT != null) this.root.rotation.y += angWrap(this.yawT - this.root.rotation.y) * Math.min(1, dt * 6);
      if (!this.mounted) this.pos.y += (groundY(this.pos.x, this.pos.z) + (this.yOff || 0) - this.pos.y) * Math.min(1, dt * 12);
      if (this.motion && this.vis) this.motion.update(dt, this.mounted ? 0 : this.speed);
      // 说话：下巴 / 头的小幅点动（没有口型骨时）
      // 说话：有程序化层时手势 / 点头由 motion-life 按台词节奏做；没有时退回下巴 / 头的小幅点动
      if (this.talkT > 0) { this.talkT -= dt; if (!this.lifeTalk && this.bones && this.bones.head) { const k = Math.sin(L.t * 9.5) * 0.03 + Math.sin(L.t * 4.1) * 0.02; this.bones.head.rotateX(k); } }
    }
  }
  L.Actor = Actor;
  L.actor = (key, opts) => { const a = new Actor(key, opts); L.cast.push(a); return a; };

  // ---------------------------------------------------------------- 烘焙光照（室内）
  let BK = null;
  L.propsReady = Promise.resolve(S.propsReady).catch(() => {});
  if (S.bakeRegion) {
    const base = cfg.bakeUrl || `./assets/act1/${cfg.id}`;
    // 真实道具（GLB）要先摆好，再合批 / 展第二套 UV（它们在 Blender 里当遮挡物）
    L.lmReady = L.propsReady.then(() => new Promise(done => {
      BK = prepareBake(scene, S.bakeRegion);
      L.bake = BK;
      L.bakeExport = () => BK.exportForBlender(bakeLights(), S.fixtures.filter(f => f.lens).map(f => f.lens.material));
      setTimeout(done, 40000);
      const warmDone = () => warmShaders(renderer, scene, camera, { label: cfg.id }).then(() => done());
      fetch(base + '/lightmap.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(meta => {
        if (!meta || meta.hash !== BK.hash) { if (meta) console.warn('lightmap stale', cfg.id, meta.hash, BK.hash); warmDone(); return; }
        new THREE.TextureLoader().load(base + '/lightmap_0.png?v=' + meta.stamp, tex => { L.baked = BK.applyLightmap(tex, meta); warmDone(); }, undefined, () => warmDone());
      }).catch(() => warmDone());
    }));
  } else L.lmReady = L.propsReady.then(() => warmShaders(renderer, scene, camera, { label: cfg.id }));
  L.warmed = false;
  L.lmReady = L.lmReady.then(v => { L.warmed = true; return v; }, e => { L.warmed = true; });
  setTimeout(() => { L.warmed = true; }, 45000);
  function bakeLights() {
    const out = [];
    for (const f of S.fixtures) {
      const col = new THREE.Color(f.color).toArray().map(v => +v.toFixed(4)), I = (f.I ?? 5) * (f.power ?? 1);
      if (f.lens && f.lens.geometry.parameters && f.lens.geometry.parameters.width) {
        const p = f.lens.getWorldPosition(V()), pr = f.lens.geometry.parameters;
        out.push({ type: 'area', pos: [p.x, p.y - 0.006, p.z].map(v => +v.toFixed(3)), w: pr.width, h: pr.height, rotY: f.lens.parent ? f.lens.parent.rotation.y : 0, color: col, I });
      } else out.push({ type: 'point', pos: f.pos.toArray().map(v => +v.toFixed(3)), color: col, I, r: f.r || 0.06 });
    }
    return out;
  }

  // ---------------------------------------------------------------- 灯：固定数量的实时灯挑最近的灯具
  const LG = S.lights;
  const flick = f => { if (!f.flicker) return 1; const k = Math.sin(L.t * 37) * Math.sin(L.t * 3.1); return (k > 0.85 || (L.t % 7.3) < 0.18) ? 0.12 : 1; };
  const _ref = new THREE.Vector3();
  function updateLights(dt) {
    const cp = camera.position, out = !S.indoor(cp.x, cp.z, cp.y);
    const pool = out ? (S.outdoorFix || []) : S.fixtures.filter(f => !f.zone || !S.zoneOf || S.zoneOf(cp.x, cp.z) === f.zone || f.zone === '*');
    const ref = (L.inCine || L.dbgCam || !L.player) ? cp : _ref.copy(L.player.pos).setY(L.player.pos.y + 1.2);
    const sorted = pool.slice().sort((a, b) => a.pos.distanceToSquared(ref) - b.pos.distanceToSquared(ref));
    const dim = L.dim == null ? 1 : L.dim;
    const kf = sorted[0];
    for (let i = 0; i < LG.points.length; i++) {
      const f = sorted[i + 1], p = LG.points[i];
      if (!f) { p.intensity = 0; continue; }
      p.position.copy(f.pos); p.color.setHex(f.color); p.distance = f.dist || 0; p.decay = 2;
      p.intensity = (f.I ?? 5) * (f.power ?? 1) * flick(f) * dim * (out ? (cfg.rtOut ?? 1) : (cfg.rtIn ?? 1));
    }
    for (const f of S.fixtures) if (f.lens && f.lens.material.emissive) {
      const A = f.area || 0.3;
      f.lens.material.emissiveIntensity = (f.lensE != null ? f.lensE : (f.I ?? 5) * (f.power ?? 1) / A) * flick(f) * dim * (f.lensGain ?? 1);
    }
    const ks = LG.keySpot;
    if (kf) {
      ks.position.copy(kf.pos).setY(kf.pos.y + (kf.spotUp ?? 0.25));
      if (kf.dir) ks.target.position.copy(kf.pos).add(kf.dir); else ks.target.position.set(kf.pos.x, kf.pos.y - 3, kf.pos.z + 0.001);
      ks.angle = kf.angle || 1.25; ks.penumbra = kf.penumbra ?? 1; ks.distance = kf.dist || 0; ks.decay = 2; ks.color.setHex(kf.color);
      ks.intensity = (kf.I ?? 5) * (kf.power ?? 1) * flick(kf) * dim * (kf.keyGain ?? 1);
    } else ks.intensity = 0;
    // 阴影图只在这盏灯真的照得到镜头附近时才重画（关掉 castShadow 会重编着色器，所以只停更新）
    ks.shadow.autoUpdate = ks.intensity > 0.05 && (!kf || kf.pos.distanceToSquared(camera.position) < 24 * 24);
    const amb = out ? (S.ambOut || { hemi: 0.04, sky: 0x55657a, gnd: 0x1a1c18, moon: 0.06, fog: [0x0a1016, 0.03] }) : (S.ambIn || { hemi: 0.3, sky: 0xc9d2cc, gnd: 0x55594f, moon: 0, fog: [0x0b0e10, 0.012] });
    LG.hemi.intensity = amb.hemi * dim; LG.hemi.color.setHex(amb.sky); LG.hemi.groundColor.setHex(amb.gnd);
    LG.moon.intensity = amb.moon;
    if (scene.fog) { scene.fog.color.setHex(amb.fog[0]); scene.fog.density = amb.fog[1]; }
    if (S.envIn && S.envOut) scene.environment = out ? S.envOut : S.envIn;
    if (BK && BK.applied) BK.setGain(dim);
    if (LG.fill) { LG.fill.position.copy(camera.position).add(_c.set(0, 0.35, 0)); LG.fill.intensity = out ? (cfg.fillOut ?? 0.2) : (cfg.fillIn ?? 0.05); }
    // 手电：挂在镜头 / 手上的聚光灯
    if (LG.torch) {
      const on = L.torchOn && L.player && L.player.vis;
      LG.torch.intensity += ((on ? (cfg.torchI || 28) : 0) - LG.torch.intensity) * Math.min(1, dt * 18);
      LG.torch.shadow.autoUpdate = LG.torch.intensity > 0.05;
      if (on || LG.torch.intensity > 0.01) {
        const h = L.torchHand ? L.torchHand.getWorldPosition(_a) : L.player.head(_a).add(_b.set(0.15, -0.25, 0));
        LG.torch.position.copy(h);
        const fwd = camera.getWorldDirection(_b);
        LG.torch.target.position.copy(camera.position).addScaledVector(fwd, 12);
      }
    }
    const expT = out ? (cfg.expoOut ?? 2.0) : (cfg.expoIn ?? 1);
    L.expo = L.expo == null ? expT : L.expo + (expT - L.expo) * Math.min(1, dt * 0.8);
    post.uniforms.uExposure.value = L.expo * (L.expoMul || 1);
    renderer.shadowMap.needsUpdate = true;
  }

  // ---------------------------------------------------------------- 碰撞
  const R = 0.24;
  L.dynSolids = () => [];
  function collide(p) {
    const all = S.solids.concat(L.dynSolids());
    for (let it = 0; it < 3; it++) for (const s of all) {
      const cx = clamp(p.x, s[0], s[2]), cz = clamp(p.z, s[1], s[3]);
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < R * R) {
        if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (R - d) / d; p.x += dx * k; p.z += dz * k; }
        else { const l = p.x - s[0], r = s[2] - p.x, t = p.z - s[1], b = s[3] - p.z, m = Math.min(l, r, t, b); if (m === l) p.x = s[0] - R; else if (m === r) p.x = s[2] + R; else if (m === t) p.z = s[1] - R; else p.z = s[3] + R; }
      }
    }
  }
  L.collide = collide;

  // ---------------------------------------------------------------- 玩家
  const ply = { stepAcc: 0, camDist: 2.4, camCur: null, vx: 0, vz: 0 };
  L.ply = ply;
  L.setPlayer = a => { L.player = a; };
  function updateWalk(dt) {
    const P = L.player; if (!P || !P.ok) return;
    if (!L.canMove || L.mode !== 'walk') { P.update(dt); return; }
    const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const run = (keys.ShiftLeft || keys.ShiftRight) && !L.noRun;
    const spd = (run ? (cfg.runSpeed || 4.2) : (cfg.walkSpeed || 1.5)) * (L.speedMul || 1);
    const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw), rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
    let wx = fx * f + rx * s, wz = fz * f + rz * s; const wl = Math.hypot(wx, wz);
    if (wl > 0) { wx /= wl; wz /= wl; }
    ply.vx = lerp(ply.vx, wx * spd, Math.min(1, dt * 10)); ply.vz = lerp(ply.vz, wz * spd, Math.min(1, dt * 10));
    const p = P.pos, ox = p.x, oz = p.z;
    p.x += ply.vx * dt; p.z += ply.vz * dt;
    collide(p);
    if (S.bounds) { p.x = clamp(p.x, S.bounds[0], S.bounds[2]); p.z = clamp(p.z, S.bounds[1], S.bounds[3]); }
    const moved = Math.hypot(p.x - ox, p.z - oz);
    P.speed = moved / Math.max(dt, 1e-4);
    p.y += (groundY(p.x, p.z) - p.y) * Math.min(1, dt * 14);
    const ty = L.aimLock ? state.yaw + Math.PI : (wl > 0 ? Math.atan2(wx, wz) : null);
    if (ty != null) P.root.rotation.y += angWrap(ty - P.root.rotation.y) * Math.min(1, dt * 9);
    if (P.motion) P.motion.update(dt, P.speed);
    ply.stepAcc += moved;
    if (ply.stepAcc > (run ? 1.05 : 0.6)) { ply.stepAcc = 0; const o = !S.indoor(p.x, p.z, p.y); au().ev.step(o, run ? 1.2 : 0.7); if (cfg.onStep) cfg.onStep(p, run); }
  }

  // ---------------------------------------------------------------- 骑车
  // bike: set 里做的单车（userData: wheels[], crank, seat, bars, lamp）；rider: Actor
  L.bikes = [];
  function bikePose(b) {
    const u = b.mesh.userData;
    b.mesh.position.set(b.x, groundY(b.x, b.z), b.z);
    b.mesh.rotation.set(0, b.yaw, 0);
    b.lean += ((-b.steer * clamp(b.speed / 5, 0, 1) * 0.28) - b.lean) * 0.2;
    b.mesh.rotateZ(b.lean);
    if (b.tilt) b.mesh.rotateZ(b.tilt);
    const spin = b.speed / (u.wheelR || 0.3);
    for (const w of u.wheels) w.rotation.x += spin * b.dt;
    if (u.crank) u.crank.rotation.x += spin * b.dt * 0.42;
    if (u.fork) u.fork.rotation.y = b.steer * 0.35;
    if (b.rider) {
      const r = b.rider; r.mounted = true;
      b.mesh.updateMatrixWorld(true);
      const seat = u.seat.getWorldPosition(_a);
      r.root.position.copy(seat).add(_b.set(0, -(u.riderDrop ?? 0), 0));
      r.root.rotation.set(0, b.yaw + (u.riderYaw || 0), 0);
      r.root.rotateZ(b.lean * 0.9);
      if (r.motion) r.motion.setRate && r.motion.setRate(clamp(b.speed / 4.5, 0.15, 1.6));
    }
  }
  L.makeBikeRig = (mesh, rider, x, z, yaw) => { const b = { mesh, rider, x, z, yaw, speed: 0, steer: 0, lean: 0, dt: 0 }; L.bikes.push(b); bikePose(b); return b; };
  L.bikePose = bikePose;
  function updateBikePlayer(dt) {
    const b = L.myBike; if (!b) return;
    const canRide = L.canMove && L.mode === 'bike';
    const thr = canRide ? ((keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0)) : 0;
    const steerIn = canRide ? ((keys.KeyA ? 1 : 0) - (keys.KeyD ? 1 : 0)) : 0;
    const sprint = canRide && (keys.ShiftLeft || keys.ShiftRight);
    const vmax = sprint ? (cfg.bikeSprint || 8.5) : (cfg.bikeCruise || 5.8);
    if (thr > 0) b.speed = Math.min(vmax, b.speed + dt * (sprint ? 3.4 : 2.4));
    else if (thr < 0) b.speed = Math.max(0, b.speed - dt * 6);
    else b.speed = Math.max(0, b.speed - dt * (b.speed > vmax ? 2.5 : 0.55));
    if (b.speed > vmax) b.speed = Math.max(vmax, b.speed - dt * 2.5);
    b.steer += (steerIn - b.steer) * Math.min(1, dt * 5);
    // 车把转向 → 转弯半径（低速转得急）
    const turn = b.steer * dt * (1.6 / (1 + b.speed * 0.18)) * Math.min(1, b.speed / 0.8);
    b.yaw += turn;
    const ox = b.x, oz = b.z;
    b.x += Math.sin(b.yaw) * b.speed * dt; b.z += Math.cos(b.yaw) * b.speed * dt;
    const p = { x: b.x, z: b.z }; collide(p);
    if (S.bounds) { p.x = clamp(p.x, S.bounds[0], S.bounds[2]); p.z = clamp(p.z, S.bounds[1], S.bounds[3]); }
    const hit = Math.hypot(p.x - b.x, p.z - b.z);
    if (hit > 0.02) { b.speed *= 0.6; if (hit > 0.08 && b.speed > 2) { au().ev.doorShut(); L.shake = Math.max(L.shake, 0.06); } }
    b.x = p.x; b.z = p.z;
    b.dt = dt; bikePose(b);
    const moved = Math.hypot(b.x - ox, b.z - oz);
    if (b.speed > 0.5 && Math.random() < dt * b.speed * 0.6) au().ev.keys(0.15);
    if (L.player) { L.player.speed = 0; if (L.player.motion) L.player.motion.update(dt, 0); }
    return moved;
  }
  L.mountPlayer = (b) => {
    L.myBike = b; L.mode = 'bike'; L.camMode = 'bike';
    const r = L.player; b.rider = r; r.mounted = true; r.hold('cycle', { instant: true, loop: true });
    ply.bikeCam = null;
  };
  L.dismountPlayer = (x, z, yaw) => {
    const b = L.myBike; if (!b) return;
    const r = L.player; r.mounted = false; r.release(); b.rider = null;
    L.myBike = null; L.mode = 'walk'; L.camMode = 'tp'; ply.camCur = null;
    r.place(x ?? (b.x + Math.cos(b.yaw) * 0.6), z ?? (b.z - Math.sin(b.yaw) * 0.6), yaw ?? b.yaw);
    b.speed = 0;
  };

  // ---------------------------------------------------------------- 互动（E）
  L.interact = [];
  L.addInteract = o => { const it = { r: 1.7, cone: 0.9, on: () => true, ...o }; L.interact.push(it); return it; };
  L.clearInteract = () => { L.interact.length = 0; };
  let actCur = null;
  function updateInteract() {
    actCur = null;
    if (!L.canMove || L.inCine || L.mode === 'vf') { el.act.style.opacity = '0'; return; }
    const P = L.player; if (!P) return;
    const fwd = camera.getWorldDirection(_a); fwd.y = 0; fwd.normalize();
    let best = null, bs = 1e9;
    for (const it of L.interact) {
      if (!it.on()) continue;
      const p = typeof it.pos === 'function' ? it.pos(_b) : _b.copy(it.pos);
      const src = L.mode === 'bike' && L.myBike ? _c.set(L.myBike.x, 0, L.myBike.z) : _c.copy(P.pos);
      const dx = p.x - src.x, dz = p.z - src.z, d = Math.hypot(dx, dz);
      if (d > it.r) continue;
      const cosA = d > 0.25 ? (dx * fwd.x + dz * fwd.z) / d : 1;
      if (cosA < Math.cos(it.cone)) continue;
      const sc = d * (2 - cosA);
      if (sc < bs) { bs = sc; best = it; }
    }
    actCur = best;
    if (best) { el.act.innerHTML = `<kbd>E</kbd>${typeof best.label === 'function' ? best.label() : best.label}`; el.act.style.opacity = '1'; }
    else el.act.style.opacity = '0';
  }
  L.use = () => { if (actCur) { const it = actCur; actCur = null; el.act.style.opacity = '0'; it.use(it); return true; } return false; };

  // ---------------------------------------------------------------- 相机取景（拍照）
  L.photoTargets = [];
  L.photos = [];
  L.vfAllowed = false;
  function setVF(on) {
    if (on && !L.vfAllowed) return;
    if (!on && L.player && L.player.root && L.player.vis !== false) L.player.root.visible = true;
    L.mode = on ? 'vf' : (L.myBike ? 'bike' : 'walk');
    el.vf.style.opacity = on ? '1' : '0';
    el.vf.querySelector('span').textContent = `${L.photos.length} / ${cfg.photoMax || 24}`;
    if (L.player && L.player.motion) L.player.motion.setOverlay(on ? 'aim_pistol' : (L.torchOn ? 'flashlight' : null));
    if (on) au().ev.lockClick();
  }
  L.setVF = setVF;
  function snap() {
    if (L.mode !== 'vf') return;
    au().ev.shutter ? au().ev.shutter() : au().ev.lockClick();
    el.flash.style.transition = 'none'; el.flash.style.opacity = '0.85'; requestAnimationFrame(() => { el.flash.style.transition = 'opacity .35s'; el.flash.style.opacity = '0'; });
    // 判定：目标点在画面中央区域、距离合适、没被挡
    camera.updateMatrixWorld();
    let hit = null;
    for (const t of L.photoTargets) {
      if (t.done || (t.on && !t.on())) continue;
      const p = (typeof t.pos === 'function' ? t.pos(V()) : t.pos.clone());
      const d = p.distanceTo(camera.position);
      if (d > (t.maxD || 4) || d < (t.minD || 0.3)) continue;
      const q = p.clone().project(camera);
      if (q.z > 1 || Math.abs(q.x) > (t.frame || 0.45) || Math.abs(q.y) > (t.frame || 0.45)) continue;
      if (t.need && !t.need()) continue;
      hit = t; break;
    }
    // 拍下的画面：缩小拷贝当前画布
    let url = '';
    try { scene.updateMatrixWorld(); post.render(scene, camera, 0); const c = document.createElement('canvas'); c.width = 216; c.height = 144; c.getContext('2d').drawImage(renderer.domElement, 0, 0, 216, 144); url = c.toDataURL('image/jpeg', 0.7); } catch (e) { }
    L.photos.push({ id: hit ? hit.id : null, url });
    el.vf.querySelector('span').textContent = `${L.photos.length} / ${cfg.photoMax || 24}`;
    if (hit) {
      hit.done = true;
      const d = document.createElement('div'); d.innerHTML = `<img src="${url}">${hit.label}`; el.photos.appendChild(d);
      if (hit.onShot) hit.onShot();
      toast('▸ 入册：' + hit.label);
    } else hintFlash(cfg.photoMiss || '这张没拍到要的东西 — 靠近一点，把它放在取景框中间', 2.2);
  }
  L.snap = snap;

  // ---------------------------------------------------------------- 镜头（玩家）
  function updateCamera(dt) {
    if (L.dbgCam) {
      const d = L.dbgCam; camera.position.set(...d.pos); camera.up.set(0, 1, 0); camera.lookAt(...d.look);
      camera.fov = fovOf(d.mm || 28); camera.updateProjectionMatrix();
      post.uniforms.uFocus.value = d.focus || camera.position.distanceTo(V(...d.look)); post.uniforms.uAperture.value = d.ap || 0;
      return;
    }
    const P = L.player;
    if (L.camMode === 'cine') { if (L.shots) { L.shots.t += dt; applyShot(L.shots.t / (L.shots.dur || 3)); } }
    else if (L.camMode === 'custom' && L.customCam) L.customCam(dt, camera, post);
    else if (L.mode === 'vf' && P) {
      // 取景：齐眼高的第一人称，焦距 50 mm
      state.pitch = clamp(state.pitch, -1.2, 0.9);
      const h = P.head(_a);
      const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
      camera.position.set(h.x + fx * 0.12, h.y + 0.02, h.z + fz * 0.12);
      camera.up.set(0, 1, 0);
      camera.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
      camera.fov += (fovOf(40) - camera.fov) * Math.min(1, dt * 8); camera.updateProjectionMatrix();
      post.uniforms.uAperture.value = 0.02; post.uniforms.uFocus.value = 2.5;
      // 举相机时整个人藏起来（不然抬起的手臂、肩膀会挡满镜头），影子也一起没了 —— 镜头就是眼睛
      if (P.root) P.root.visible = false;
      return;
    } else if (L.camMode === 'bike' && L.myBike) {
      const b = L.myBike;
      // 追尾镜头：车后 3.4 m、高 1.7 m；玩家可以用鼠标暂时环视，松开后回到车尾
      if (performance.now() - (state.lookT || 0) > 900) state.yaw += angWrap((b.yaw + Math.PI) - state.yaw) * Math.min(1, dt * 2.2);
      state.pitch = clamp(state.pitch, -0.6, 0.35);
      const dist = 3.3 + b.speed * 0.08, cp = Math.cos(state.pitch - 0.12);
      const vx = -Math.sin(state.yaw) * cp, vz = -Math.cos(state.yaw) * cp, vy = Math.sin(state.pitch - 0.12);
      const pv = _b.set(b.x, groundY(b.x, b.z) + 1.35, b.z);
      let d = dist; for (let k = 0; k < 10; k++) { const x = pv.x - vx * d, z = pv.z - vz * d; let hit = false; for (const s of S.solids) if (x > s[0] - 0.12 && x < s[2] + 0.12 && z > s[1] - 0.12 && z < s[3] + 0.12) { hit = true; break; } if (!hit) break; d *= 0.82; }
      const want = _c.set(pv.x - vx * d, Math.max(pv.y - vy * d, groundY(pv.x - vx * d, pv.z - vz * d) + 0.4), pv.z - vz * d);
      if (!ply.bikeCam) ply.bikeCam = want.clone(); else ply.bikeCam.lerp(want, Math.min(1, dt * 6));
      camera.position.copy(ply.bikeCam); camera.up.set(0, 1, 0);
      camera.lookAt(pv.x - vx * -6, pv.y - 0.25, pv.z - vz * -6);
      camera.fov += (fovOf(26 - Math.min(6, b.speed * 0.6)) - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
      post.uniforms.uAperture.value += (0.02 - post.uniforms.uAperture.value) * Math.min(1, dt * 3);
      post.uniforms.uFocus.value = d + 0.5;
    } else if (P) {
      // 第三人称过肩；室内贴墙时镜头拉近、不穿墙、不穿天花板；镜头和人必须在墙的同一边
      state.pitch = clamp(state.pitch, -0.95, 0.55);
      const p = P.pos, inn = S.indoor(p.x, p.z, p.y + 1);
      const want = inn ? (cfg.camIn || 2.1) : (cfg.camOut || 2.9);
      ply.camDist += (want - ply.camDist) * Math.min(1, dt * 2);
      const H = P.headH * 0.93;
      const rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
      const side = cfg.camSide ?? 0.36;
      const pv = _b.set(p.x + rx * side, p.y + H, p.z + rz * side);
      const cp = Math.cos(state.pitch), vx = -Math.sin(state.yaw) * cp, vy = Math.sin(state.pitch), vz = -Math.cos(state.yaw) * cp;
      let d = ply.camDist;
      const blockers = S.solids.concat(L.dynSolids());
      for (let k = 0; k < 14; k++) {
        let hit = false;
        for (const f of [1, 0.66, 0.33]) {
          const x = pv.x - vx * d * f, z = pv.z - vz * d * f;
          for (const s of blockers) if (x > s[0] - 0.14 && x < s[2] + 0.14 && z > s[1] - 0.14 && z < s[3] + 0.14) { hit = true; break; }
          if (!hit && inn !== S.indoor(x, z, p.y + 1)) hit = true;
          if (hit) break;
        }
        if (!hit) break; d *= 0.82;
      }
      ply.camCur = ply.camCur == null ? d : (d < ply.camCur ? d : ply.camCur + (d - ply.camCur) * Math.min(1, dt * 3));
      let cy = pv.y - vy * ply.camCur;
      if (inn && S.ceilingAt) cy = Math.min(cy, S.ceilingAt(p.x, p.z) - 0.2);
      cy = Math.max(cy, groundY(pv.x - vx * ply.camCur, pv.z - vz * ply.camCur) + 0.25);
      camera.position.set(pv.x - vx * ply.camCur, cy, pv.z - vz * ply.camCur);
      camera.up.set(0, 1, 0);
      camera.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
      camera.fov += (fovOf(inn ? 28 : 30) - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
      post.uniforms.uAperture.value += (0.05 - post.uniforms.uAperture.value) * Math.min(1, dt * 3);
      post.uniforms.uFocus.value = ply.camCur + 0.3;
    }
    if (P && P.bones && P.bones.head && L.mode !== 'vf') P.bones.head.scale.setScalar(1);
    if (P && P.root && L.mode !== 'vf' && !P.root.visible && P.vis !== false) P.root.visible = true;
    if (L.shake > 0) {
      L.shake = Math.max(0, L.shake - dt * 0.6);
      const k = L.shake * L.shake * 4;
      camera.position.x += (Math.random() - 0.5) * k; camera.position.y += (Math.random() - 0.5) * k;
    }
  }

  // ---------------------------------------------------------------- 检查点 / 流程
  L.restartFrom = (cp) => {
    L.epoch++; flushAll(ABORT);
    L.skipping = false; L.inCine = false; subAdvance = null; hideSub(); hint(''); L.clearInteract();
    fade(true, 0); setTimeout(() => fade(false, 700), 60);
    if (cfg.setup) cfg.setup(cp);
    if (cp && cp !== cfg.firstCp) toast('▸ 检查点');
    run(cp);
  };
  async function run(cp) {
    const ep = L.epoch;
    try { await cfg.run(cp, ep); }
    catch (e) { if (!e || !e.abort) console.error('level', cfg.id, e); }
  }

  let finished = false;
  L.finish = (res = {}) => {
    if (finished) return; finished = true;
    L.active = false;
    au().stopAll();
    flushAll(ABORT);
    for (const c of L.cast) if (c.motion) c.motion.mixer.stopAllAction();
    ui.remove(); st.remove(); document.body.classList.remove('level');
    post.dispose();
    if (L.dynRes && L.dynRes.p !== L.dynRes.base) renderer.setPixelRatio(L.dynRes.base);
    const castRoots = new Set(L.cast.map(c => c.root));
    const underCast = o => { for (let p = o; p; p = p.parent) if (castRoots.has(p)) return true; return false; };
    const geos = new Set(), mats = new Set(), texs = new Set();
    scene.traverse(o => {
      if (o.userData && typeof o.userData.dispose === 'function') o.userData.dispose();
      if (underCast(o) && !L.cast.some(c => c.props.includes(o))) return;
      if (o.geometry) geos.add(o.geometry);
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) { mats.add(m); for (const k in m) { const t = m[k]; if (t && t.isTexture) texs.add(t); } }
    });
    for (const t of [S.envIn, S.envOut, scene.environment]) if (t) texs.add(t);
    for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); for (const t of texs) t.dispose();
    for (const c of L.cast) if (c.motion) c.motion.mixer.uncacheRoot(c.model);
    scene.clear();
    renderer.renderLists && renderer.renderLists.dispose();
    camera.near = prevNear; camera.far = prevFar; camera.fov = prevFov; camera.up.set(0, 1, 0); camera.updateProjectionMatrix();
    if (window.__lvl === L) delete window.__lvl;
    api.onExit && api.onExit({ completed: !res.skipped, next: res.next, id: cfg.id });
  };

  // ---------------------------------------------------------------- 输入
  L.onKeyDown = e => {
    if (cfg.onKey && cfg.onKey(e) === true) return true;
    // 跳过过场：退格或 Enter（小键盘的 Enter 也算）；不在过场里时 Enter 和空格一样，只是翻一句台词
    const isEnter = e.code === 'Enter' || e.code === 'NumpadEnter';
    if (e.code === 'Backspace' || (isEnter && L.inCine)) { e.preventDefault(); if (L.inCine && !e.repeat) { L.skipping = true; flushResolve(); } return true; }
    if (e.code === 'Space' || isEnter) { if (subAdvance) { e.preventDefault(); const r = subAdvance; subAdvance = null; r(); } return true; }
    if ((e.code === 'KeyE' || e.code === 'KeyJ') && !e.repeat) { if (L.mode === 'vf') { setVF(false); return true; } L.use(); return true; }
    if (e.code === 'KeyF' && !e.repeat && L.torchAllowed) { L.torchOn = !L.torchOn; au().ev.lockClick(); if (L.player && L.player.motion && L.mode !== 'vf') L.player.motion.setOverlay(L.torchOn ? 'flashlight' : null); return true; }
    if (e.code === 'KeyC' && !e.repeat && L.vfAllowed && L.canMove) { setVF(L.mode !== 'vf'); return true; }
    if (e.code === 'Escape' && L.mode === 'vf') { setVF(false); return true; }
    return true;
  };
  L.onKeyUp = e => { if (cfg.onKeyUp) cfg.onKeyUp(e); };
  L.onMouseDown = e => {
    if (cfg.onMouse && cfg.onMouse(e) === true) return;
    if (e.button === 2 && L.vfAllowed && L.canMove) { setVF(L.mode !== 'vf'); return; }
    if (e.button === 0) { if (L.mode === 'vf') snap(); else if (cfg.onClick) cfg.onClick(e); }
  };
  L.onMouseUp = e => { if (cfg.onMouseUp) cfg.onMouseUp(e); };

  // ---------------------------------------------------------------- 每帧
  L.frame = dt => {
    if (!L.active) return;
    L.t += dt;
    for (let i = L.timers.length - 1; i >= 0; i--) { const x = L.timers[i]; x.t -= dt; if (x.t <= 0) { L.timers.splice(i, 1); x.res(); } }
    for (let i = L.tweens.length - 1; i >= 0; i--) { const x = L.tweens[i]; x.t += dt; const k = Math.min(1, x.t / x.dur); x.fn(x.e(k)); if (k >= 1) { L.tweens.splice(i, 1); x.res(); } }
    for (let i = L.conds.length - 1; i >= 0; i--) { const x = L.conds[i]; if (x.fn()) { L.conds.splice(i, 1); x.res(); } }
    if (hintT > 0) { hintT -= dt; if (hintT <= 0) hint(''); }
    for (const a of L.cast) if (a !== L.player && !a.mounted) a.update(dt);
    for (const a of L.cast) if (a !== L.player && a.mounted && a.motion && a.vis) a.motion.update(dt, 0);
    for (const b of L.bikes) if (b !== L.myBike) { b.dt = dt; if (b.ai) b.ai(dt, b); bikePose(b); }
    if (L.mode === 'bike') updateBikePlayer(dt); else updateWalk(dt);
    if (cfg.update) cfg.update(dt);
    updateCamera(dt);
    updateLights(dt);
    updateInteract();
    au().update(dt, { charge: 0, strain: 0, tk: false, outdoor: !S.indoor(camera.position.x, camera.position.z, camera.position.y), vanSpeed: L.engineSpeed || 0, vanGain: L.engineGain || 0, heart: L.heart || 0 });
    scene.updateMatrixWorld();
    // 动态分辨率：弱显卡（MX250 / 核显）在林子里掉帧时降低渲染分辨率，回到室内再升回去
    dyn.t += dt; dyn.n++;
    if (dyn.t > 1.5) {
      const f = dyn.n / dyn.t; dyn.t = 0; dyn.n = 0;
      let p = dyn.p;
      if (f < 26 && p > dyn.base * 0.6 + 1e-3) p = Math.max(dyn.base * 0.6, p - 0.1);
      else if (f > 46 && p < dyn.base - 1e-3) p = Math.min(dyn.base, p + 0.1);
      if (p !== dyn.p) { dyn.p = p; renderer.setPixelRatio(p); post.resize(); }
      L.fpsNow = +f.toFixed(1);
    }
    if (!L.warmed) return;               // 着色器还在后台编译（黑场里）：先不画
    post.render(scene, camera, dt);
  };
  const dyn = { base: renderer.getPixelRatio(), p: renderer.getPixelRatio(), t: 0, n: 0 };
  L.dynRes = dyn;
  L.resize = () => post.resize();
  L.dispose = () => L.finish({ skipped: true });
  L.skipTo = cp => L.restartFrom(cp);
  L.debug = () => ({ id: cfg.id, phase: L.phase, cp: L.cp, canMove: L.canMove, inCine: L.inCine, mode: L.mode, baked: !!L.baked,
    player: L.player ? L.player.pos.toArray().map(v => +v.toFixed(2)) : null, yaw: +state.yaw.toFixed(2),
    bike: L.myBike ? { x: +L.myBike.x.toFixed(2), z: +L.myBike.z.toFixed(2), v: +L.myBike.speed.toFixed(2), yaw: +L.myBike.yaw.toFixed(2) } : null,
    act: actCur ? (typeof actCur.label === 'function' ? actCur.label() : actCur.label) : null, photos: L.photos.map(p => p.id), state: cfg.debug ? cfg.debug() : null });

  // 启动：搭好、编译着色器、跑流程
  L.start = (cp) => {
    if (cfg.setup) cfg.setup(cp);
    scene.updateMatrixWorld(true);       // 着色器由 lmReady 里的 warmShaders 异步预编译
    run(cp);
  };
  return L;
}

// 统一的灯组（每关的 set 里调一次）：半球光、4 个点光、1 个带阴影的主光聚光灯、月光、机位补光、手电
export function makeLightRig(scene, { shadowSize = 1024, torch = false } = {}) {
  const hemi = new THREE.HemisphereLight(0xb8c4c8, 0x24231d, 0.25); scene.add(hemi);
  const points = []; for (let i = 0; i < 4; i++) { const p = new THREE.PointLight(0xe3efe6, 0, 0, 2); scene.add(p); points.push(p); }
  const keySpot = new THREE.SpotLight(0xe8f0ea, 0, 0, 1.2, 1, 2);
  keySpot.castShadow = true; keySpot.shadow.mapSize.set(shadowSize, shadowSize); keySpot.shadow.bias = -0.0004; keySpot.shadow.normalBias = 0.02;
  scene.add(keySpot, keySpot.target);
  const moon = new THREE.DirectionalLight(0x6d82a8, 0); moon.position.set(-30, 40, -10); scene.add(moon, moon.target);
  const fill = new THREE.PointLight(0xc8d4e0, 0, 4.5, 2); scene.add(fill);
  const out = { hemi, points, keySpot, moon, fill };
  if (torch) {
    const t = new THREE.SpotLight(0xfff0d8, 0, 36, 0.42, 0.5, 1.4);
    t.castShadow = true; t.shadow.mapSize.set(512, 512); t.shadow.bias = -0.0006;
    scene.add(t, t.target); out.torch = t;
  }
  return out;
}
