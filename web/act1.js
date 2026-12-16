// act1.js — 第一幕 · 失踪（m01–m05）
//   m01 地牢之后（麦克）：牌桌 → 两短一长 → 掷骰 / 掀纸门 / 推棋子 → 后门推车 → 和威尔并排骑到白牌岔口 → 林道（威尔失踪）
//   m02 最后一通电话（麦克）：门廊敲门 → 厨房书包 / 描路线 → 来电只有喘气 → 报警
//   m03 警长（霍普）：问口供 → 地图分派搜索 → 核对口供（黄胶带）→ 车库取手电 / 雨衣 → 出车
//   m04 沟里的单车（霍普）：雨夜林道 → 手电找反光片 → 三张入册照片 → 循车辙到泥地断点 → 树标 / 备用灯
//   m05 两米高的刮痕（霍普，接着 m04 同一片林子）：三处鞋印 → 刮痕树 → 鞋印中断 → 退回路边 → 申请黎明搜索
// 场景见 act1-set.js；关卡底座见 levelkit.js（序章 prologue.js 是它的原型）。
import * as THREE from './vendor/three.module.min.js';
import { createLevel, V, clamp, lerp, ease, fovOf } from './levelkit.js';
import { playVoice, preloadVoice } from './voice-over.js';
preloadVoice('act1');   // R2：只取第一章清单（序章清单由 prologue.js 按需 / 空闲时取）；mp3 不再整批预取，见 voice-over.js
import { buildTown, buildByers, buildStation, makeBike, makePoliceCar, TOWN } from './act1-set.js';
import { addProp, resolveProps } from './props.js';
import { LIFE_FIX } from './motion-life.js';
// R4/R5 台詞擴充：chatSeq 過場內順序說；bgChat 玩法段背景說，不擋操作。
// R5 防重疊：所有 bgChat 共用一條串行隊列（L._bgChain），逐句等字幕空閒（前景 say / 上一句背景句結束）
// 才開口，間隔用 sayBg 回傳的實際配音時長，不再按字數估。前景 say 可搶佔（劇情優先），舊背景句的隱藏由 token 擋住。
async function chatSeq(L, lines) { for (const [who, text] of lines) await L.say(who, text); }
function bgChat(L, lines, delay = 0) {
  const readyAt = performance.now() + delay * 1000;
  const ep = L.epoch;
  L._bgChain = (L._bgChain || Promise.resolve()).then(async () => {
    const rest = (readyAt - performance.now()) / 1000;
    if (rest > 0) await L.wait(rest);
    for (const [who, text] of lines) {
      if (L.skipping || L.epoch !== ep) return;
      while (L.subBusy && L.subBusy()) { if (L.skipping || L.epoch !== ep) return; await L.wait(0.15); }
      const dur = L.sayBg(who, text) || Math.max(1.8, [...text].length * 0.30 + 0.7);
      await L.wait(dur + 0.25);
    }
  }).catch(() => {});
}

const MV = (c, x, y, z) => V(x * (c && c.userData && c.userData.driverSide === 1 ? -1 : 1), y, z);   // 车内 / 车旁坐标按驾驶侧镜像（旧方块车驾驶座在 -x，K5 在 +x）

const COLORS = { '麦克': '#9fd0ff', '威尔': '#ffd08a', '卢卡斯': '#b8e08a', '达斯汀': '#ffc6e6', '乔伊斯': '#ffb0a6', '霍普': '#e8c878', '值班副手': '#bfe6c8', '警局接线员': '#bfe6c8', '惠勒太太': '#e6d0f0' };
const MISSION_LEVEL = { m01: 'm01', m02: 'm02', m03: 'm03', m04: 'm04', m05: 'm04' };
const angWrap = d => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const RHYTHM_CSS = `#lvl .rh{position:absolute;left:50%;top:13.5vh;transform:translateX(-50%);display:flex;gap:14px;align-items:center;opacity:0;transition:opacity .3s}
#lvl .rh i{display:block;width:16px;height:16px;border-radius:50%;background:#ffe2b0;box-shadow:0 0 14px #ffb060;opacity:.15;transition:opacity .08s}
#lvl .rh i.l{width:60px;border-radius:8px}#lvl .rh i.on{opacity:1}
#lvl .mapbox{position:relative;background:#e9e1c8;box-shadow:0 10px 40px rgba(0,0,0,.7);border-radius:3px;padding:14px 16px 12px}
#lvl .mapbox h3{margin:0 0 6px;font:600 15px "Microsoft YaHei";color:#3a2c1c;letter-spacing:1px}
#lvl .mapbox p{margin:6px 0 0;font:13px "Microsoft YaHei";color:#5a4630;min-height:1.4em}
#lvl .mapbox canvas{display:block;cursor:crosshair}
#lvl .chk{background:#efe8d4;color:#2a2418;padding:16px 22px;border-radius:3px;box-shadow:0 10px 40px rgba(0,0,0,.7);font:14px "Microsoft YaHei";min-width:420px}
#lvl .chk h3{margin:0 0 10px;font-size:16px}#lvl .chk div{padding:7px 8px;border-bottom:1px dashed #b8a888;cursor:pointer}#lvl .chk div.ok{color:#2a6a2a}#lvl .chk div.ok::before{content:"✓ ";font-weight:700}
#lvl .chk div:hover{background:rgba(0,0,0,.05)}
#lvl .gd{position:absolute;left:0;top:0;transform:translate(-50%,-100%);opacity:0;transition:opacity .35s;text-align:center;font:600 11px/1.2 "Microsoft YaHei";color:#ffe6a0;text-shadow:0 1px 3px #000,0 0 2px #000;white-space:nowrap}
#lvl .gd i{display:block;margin:0 auto 4px;width:10px;height:10px;background:#ffd24a;transform:rotate(45deg);border:1px solid rgba(70,45,0,.7);box-shadow:0 0 9px rgba(255,190,60,.75)}
#lvl .gd.sm i{width:7px;height:7px;margin-bottom:0}#lvl .gd.sm span{display:none}
#lvl .gd.edge i{width:0;height:0;background:none;border:7px solid transparent;border-bottom:12px solid #ffd24a;border-top:0;box-shadow:none;transform:rotate(var(--a))}#lvl .gd.pulse:not(.edge) i{animation:gdPulse .8s ease-in-out infinite}#lvl .gd.pulse.edge i{animation:gdBlink .7s ease-in-out infinite}#lvl .gd.pulse span{color:#fff2c4}@keyframes gdPulse{0%,100%{transform:rotate(45deg) scale(1)}50%{transform:rotate(45deg) scale(1.8);box-shadow:0 0 16px rgba(255,205,80,1)}}@keyframes gdBlink{50%{opacity:.3}}
#lvl .obj .os{display:block;margin-top:2px}#lvl .obj .os span{display:block;font-size:12.5px;color:#cfd6d0}#lvl .obj .os span.ok{color:#8fae94;text-decoration:line-through}#lvl .obj .os span.just{animation:obDone 1.4s ease-out}@keyframes obDone{0%{color:#ffe6a0;text-shadow:0 0 8px rgba(255,210,90,.9)}100%{color:#8fae94;text-shadow:none}}
#lvl .hint{bottom:24.5vh}`;

export function createAct1(api) {
  const mission = api.mission || 'm01';
  const lvl = MISSION_LEVEL[mission] || 'm01';
  if (lvl === 'm01') return levelM01(api);
  if (lvl === 'm02') return levelM02(api);
  if (lvl === 'm03') return levelM03(api);
  return levelM04(api, mission === 'm05' ? 'm05' : (api.from || 'car'));
}

// ---------------------------------------------------------------- 共用：两短一长的提示、地图任务、核对单
function addCss(L) { const s = document.createElement('style'); s.textContent = RHYTHM_CSS; L.ui.appendChild(s); }
function rhythm(L) {
  let el = L.ui.querySelector('.rh');
  if (!el) { el = document.createElement('div'); el.className = 'rh'; el.innerHTML = '<i></i><i></i><i class="l"></i>'; L.ui.appendChild(el); }
  const dots = el.querySelectorAll('i'); el.style.opacity = '1'; dots.forEach(d => d.classList.remove('on'));
  const au = L.au();
  const beat = (i, t) => setTimeout(() => { dots[i].classList.add('on'); if (i < 2) au.ev.tap(1); else au.ev.drag(); L.shake = Math.max(L.shake, 0.012); }, t);
  beat(0, 0); beat(1, 300); beat(2, 640);
  setTimeout(() => { el.style.opacity = '0'; }, 2300);
}
// ---------------------------------------------------------------- 共用：任务标记、分项目标
// 任务标记：屏幕上一颗黄色菱形 + 距离（GTA / 荒野大镖客的做法：目标在世界里标出来，不用玩家照着目标文字猜方向）。
//   默认跟着“下一个能按 E 的东西”（L.interact 里 on() 为真、离主角最近的那个）；G.set(位置 / 函数) 指定，G.set(false) 收起。
//   目标在画外时贴到屏幕边上，变成一个指过去的箭头；过场、地图 / 核对单面板、取景器、离目标不到 near 米（E 提示接手）时收起。
//   坐着（m01 城主视角）时只标一颗小点，不写距离
function guide(L, api) {
  const el = document.createElement('div'); el.className = 'gd'; el.innerHTML = '<i></i><span></span>'; L.ui.appendChild(el);
  const sp = el.querySelector('span'), cam = api.camera, P = V(), Q = V();
  const G = { tgt: undefined, near: 1.7, lift: 0.35, label: '', msg: '' };
  // R3：渐进提示 —— 标记亮着、目标文字没变、人也没朝标记走近 1.5 m 以上：20 s 后标记闪烁放大，45 s 后才出一行文字（之后每 40 s 一次，最多 3 次）。
  //   原来只有 m04 找反光片有分层提示，其他段卡住了没人管；一开始不剧透，只是先让标记“动起来”。
  //   G.set(false) / 过场 / 面板 / 取景器 / 已站到目标跟前（E 提示接手）时不计时；目标文字变了（含分项打勾）、G.set 换目标都重新计
  const NZ = [20, 45, 40, 3], nz = { t: 0, st: 0, dMin: 1e9, key: '', n: 0 };
  const nzReset = () => { nz.t = 0; nz.st = 0; nz.dMin = 1e9; nz.n = 0; };
  let nzLast = performance.now();
  G.set = (t, o = {}) => { G.tgt = t; G.near = o.near ?? 1.7; G.lift = o.lift ?? 0.35; G.label = o.label || ''; G.msg = o.nudge || ''; nzReset(); };
  const nudgeText = () => {
    const ob = L.el.obj, nx = L.__obNext && L.__obNext();
    const lb = G.label ? (typeof G.label === 'function' ? G.label() : G.label) : '';
    const head = ob && ob.childNodes[1] && ob.childNodes[1].nodeType === 3 ? ob.childNodes[1].textContent.trim() : '';
    const what = G.msg || (nx && ob.textContent.includes(nx) ? '还差：' + nx : lb ? '去「' + lb + '」' : head);
    return L.mode === 'seated' ? `${what} — 对准黄点那件东西按 E` : `${what} — 跟着黄色菱形走（贴在屏幕边上时箭头指方向）`;
  };
  const autoT = () => {
    const pl = L.player; if (!pl) return null; let best = null, bd = 1e9;
    for (const it of L.interact) { if (!it.on()) continue; const p = typeof it.pos === 'function' ? it.pos(V()) : it.pos.clone(); const d = Math.hypot(p.x - pl.pos.x, p.z - pl.pos.z); if (d < bd) { bd = d; best = p; } }
    return best || (L.__markT ? L.__markT() : null);
  };
  G.tick = () => {
    const tn = performance.now(), dt = Math.min(0.1, (tn - nzLast) / 1000); nzLast = tn;
    const key = L.el.obj ? L.el.obj.textContent : ''; if (key !== nz.key) { nz.key = key; nzReset(); }
    const ovl = L.el.ovl && L.el.ovl.style.display === 'flex';
    let p = null;
    if (G.tgt !== false && L.player && !L.inCine && !ovl && L.mode !== 'vf' && L.canMove && L.active !== false) p = G.tgt === undefined ? autoT() : (typeof G.tgt === 'function' ? G.tgt() : G.tgt);
    if (!p) { el.style.opacity = '0'; return; }
    const src = L.mode === 'bike' && L.myBike ? Q.set(L.myBike.x, 0, L.myBike.z) : Q.copy(L.player.pos);
    const d = Math.hypot(p.x - src.x, p.z - src.z), seated = L.mode === 'seated';
    if (!seated && d < G.near) { el.style.opacity = '0'; return; }
    if (d < nz.dMin - 1.5) { nz.dMin = d; nz.t = 0; nz.st = 0; }   // 在往标记走：不算卡住
    // A线：原缺陷 —— nz.t 无条件累计，只靠距离缩小 1.5 m 重置；m02 跟着威尔骑车时距离恒定，慢骑 / 跟车 45 s 就误弹文字。
    //   现在按速度判断：|速度| > 1.4 m/s（在骑 / 在开 / 在走）时暂停累计（不加 dt）且不闪（nz.st = 0），停下后接着计（不重置 t / n）
    const spd = Math.abs((L.mode === 'bike' ? L.myBike?.speed : L.mode === 'car' ? L.myCar?.speed : L.player.speed) || 0);
    if (spd > 1.4) nz.st = 0;
    else {
      nz.t += dt;
      if (!nz.st && nz.t > NZ[0]) nz.st = 1;
      if (nz.st && nz.n < NZ[3] && nz.t > NZ[1] + nz.n * NZ[2]) { nz.n++; L.hintFlash(nudgeText(), 4.5); }
    }
    P.set(p.x, p.y || 0, p.z); if (!p.y) P.y = L.player.pos.y + 1.0; P.y += seated ? 0.06 : G.lift;
    cam.updateMatrixWorld(); P.project(cam);
    const behind = P.z > 1; let x = behind ? -P.x : P.x, y = behind ? -P.y : P.y;
    const mx = 0.9, my = 0.78, edge = behind || Math.abs(x) > mx || Math.abs(y) > my;
    if (edge) { const k = Math.max(Math.abs(x) / mx, Math.abs(y) / my, 1e-6); x /= k; y /= k; }
    el.className = 'gd' + (seated ? ' sm' : '') + (edge ? ' edge' : '') + (nz.st ? ' pulse' : '');
    if (edge) el.style.setProperty('--a', Math.atan2(x, y).toFixed(3) + 'rad');
    el.style.left = ((x + 1) / 2 * innerWidth).toFixed(1) + 'px'; el.style.top = ((1 - y) / 2 * innerHeight).toFixed(1) + 'px';
    el.style.transform = edge ? 'translate(-50%,-50%)' : 'translate(-50%,-100%)';
    sp.textContent = (G.label ? (typeof G.label === 'function' ? G.label() : G.label) + ' · ' : '') + Math.round(d) + ' m';
    el.style.opacity = seated ? '0.8' : '0.92';
  };
  return G;
}
// 分项目标：一行总目标，下面每项一行，做完的打勾划掉（原来一句长目标写全几件事，做了哪件、还差哪件看不出来）
//   R3：刚做完的那一项闪一下 + 一声很轻的“嗒”（原来只是悄悄换成划掉的灰字，做没做成要自己找）；L.__obNext 给标记的渐进提示用
function objSteps(L, head, items, sub = '') {
  const was = items.map(() => false); let first = true;
  L.__obNext = () => { const i = items.find(x => !x.done()); return i ? i.t : ''; };
  const draw = () => {
    let fresh = false;
    const rows = items.map((i, n) => { const ok = !!i.done(), nw = ok && !was[n] && !first; was[n] = ok; if (nw) fresh = true; return `<span class="${ok ? 'ok' : ''}${nw ? ' just' : ''}">${ok ? '✓' : '·'} ${i.t}</span>`; }).join('');
    first = false;
    L.objective(head + '<span class="os">' + rows + '</span>' + (sub ? `<span style="font-size:12px;color:#9fb0aa">${sub}</span>` : ''));
    if (fresh && L.au) { try { L.au().ev.tap(0.22); } catch (e) { } }
  };
  draw(); return draw;
}
// ---------------------------------------------------------------- 共用：对白镜头、对白时转身、打电话的听筒
// 过肩镜头：机位在 a 的头后面 back 米、往右偏 side 米（负数往左），看 b 的脸。按两个人这一刻的位置算（之后机位不动，镜头跟着 b 的头摇）。
//   原来 m02 / m03 的对白镜头是“某个人头的位置 + 世界坐标偏移”，人被玩家走动过、或者站位和写镜头时不一样，机位就落进
//   前景人物的后背 / 后脑勺里，整个画面是一块衣服（m03 霍普的背挡住麦克、值班副手的后脑勺挡满画面）。中间挡着别人时换另一侧肩膀
const segDist = (p, a, b) => { const ab = b.clone().sub(a), t = clamp(p.clone().sub(a).dot(ab) / (ab.lengthSq() || 1), 0, 1); return a.clone().addScaledVector(ab, t).distanceTo(p); };
function ots2(L, a, b, o = {}) {
  const back = o.back ?? 0.5, up = o.up ?? 0.05;
  const ha = a.head(V()), hb = b.head(V());
  const d = hb.clone().sub(ha).setY(0); d.divideScalar(d.length() || 1);
  const r = V(-d.z, 0, d.x);
  const at = s => ha.clone().addScaledVector(d, -back).addScaledVector(r, s).add(V(0, up, 0));
  const blocked = p => (L.cast || []).some(c => c !== a && c !== b && c.ok && c.vis && segDist(c.head(V()).add(V(0, -0.2, 0)), p, hb) < 0.3);
  // 两个人离得近（打电话、递听筒时不到 1 m）：前景人物的头会挡到对方脸上 —— 往外加大偏移，直到前景的头离画面中心
  //   至少有画面宽度的四成（原来固定 0.34 m，m02 乔伊斯说话时麦克的后脑勺挡掉她半张脸）
  const half = Math.atan(18 / (o.mm || 50));
  const clear = s => { const c = at(s), u = ha.clone().sub(c), w = hb.clone().sub(c); return u.angleTo(w) > half * 0.8 + Math.atan2(0.11, u.length()); };
  const widen = s => { let k = Math.abs(s); while (k < 1.0 && !clear(Math.sign(s) * k)) k += 0.06; return Math.sign(s) * k; };
  let side = widen(o.side ?? 0.34), pos = at(side);
  if (blocked(pos)) { const s2 = widen(-side); if (!blocked(at(s2))) { side = s2; pos = at(side); } }
  return { pos, look: () => b.head(V()).add(V(0, -0.04, 0)), mm: o.mm || 50, dur: o.dur ?? 0.1, ap: o.ap ?? 0.5 };
}
// 对白时侧着 / 背对着对方的人转过身来（偏 > 50°、站着、没在做单次动作 / 只是拿着电话、没在走）：原来只转头，头转到极限还是看不见对方，
//   过肩镜头里是侧脸 / 后脑勺（m02 麦克背对着乔伊斯听、乔伊斯对着墙上的电话跟麦克说话）。身子转到差 15° 左右，剩下的交给头
function faceTalkers(L) {
  const say0 = L.say;
  L.say = function (who, text, extra) {
    const a = who && L.speakers && L.speakers[String(who).replace(/（.*）/, '')];
    // 对着电话 / 无线电说的（“乔伊斯（对电话）”“值班副手（无线电）”）不转身：说话的人在跟画外的人讲（m02 开场乔伊斯打着电话被转去朝门口，镜头里只剩后脑勺）
    if (a && a.ok && a.vis && L.inCine && !L.skipping && !/（[^）]*(电话|无线电|话筒)[^）]*）/.test(String(who))) {
      const turn = (c, t, lim = 50) => {
        const pl = c.motion && c.motion.playing;
        if (!c.ok || !c.vis || c.mounted || c.want || (pl && pl !== 'radio')) return;
        const yaw = Math.atan2(t.pos.x - c.pos.x, t.pos.z - c.pos.z), dy = angWrap(yaw - c.root.rotation.y);
        if (Math.abs(dy) > lim * Math.PI / 180) c.faceYaw(yaw - Math.sign(dy) * 0.26);
      };
      const near = L.cast.filter(c => c !== a && c.ok && c.vis && c.pos.distanceTo(a.pos) < 4);
      for (const c of near) turn(c, a);
      // 远一点（4–7 m）的听的人：头转不过去（说话人在身后 > 95°）时也转过身来（m03 乔伊斯背对着值班副手听了一整句）
      for (const c of L.cast) if (c !== a && c.ok && c.vis && !near.includes(c) && c !== L.player && c.pos.distanceTo(a.pos) < 7) turn(c, a, 95);
      const to = L.lastSpeaker && near.includes(L.lastSpeaker) ? L.lastSpeaker : near[0];
      if (to) turn(a, to);
    }
    return say0.call(this, who, text, extra);
  };
}
// 打电话：听筒从墙上的挂机拿到耳边 / 递到别人耳边 / 挂回去。听筒挂在头骨上跟着头走（贴在耳朵和嘴之间），
//   离头近的那只手（“拿电话”动作抬起来的那只）用 IK 握住它、手指握合。原来只播抬手动作，听筒一直挂在墙上，手里是空的
const handNear = a => {
  const h = a.head(V()), l = a.findBone && a.findBone('LeftHand'), r = a.findBone && a.findBone('RightHand');
  if (!l || !r) return 'R';
  return l.getWorldPosition(V()).distanceTo(h) < r.getWorldPosition(V()).distanceTo(h) ? 'L' : 'R';
};
function earPose(a, side, outP, outQ) {
  const hp = a.head(V()), yaw = a.root.rotation.y, f = V(Math.sin(yaw), 0, Math.cos(yaw)), rt = V(-Math.cos(yaw), 0, Math.sin(yaw)), up = V(0, 1, 0);
  const sv = side === 'R' ? rt : rt.negate();
  const ear = hp.clone().addScaledVector(up, 0.075).addScaledVector(sv, 0.075), mouth = hp.clone().addScaledVector(up, -0.02).addScaledVector(f, 0.085).addScaledVector(sv, 0.03);
  const Y = ear.clone().sub(mouth).normalize(), Z = sv.clone().negate();
  Z.addScaledVector(Y, -Z.dot(Y)).normalize();
  const X = V().crossVectors(Y, Z);
  outP.copy(ear).add(mouth).multiplyScalar(0.5).addScaledVector(sv, 0.035);
  outQ.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
}
function phoneHome(rec) {
  const s = rec.userData; if (!s.home) return;
  if (s.holder) { s.holder.reach(s.side, null, { dur: 0.01 }); unregProp(s.holder, rec); }
  s.home.parent.attach(rec); rec.position.copy(s.home.p); rec.quaternion.copy(s.home.q); s.holder = null;
}
// 听筒登记到拿着它的人的 props：handBusy() 才知道那只手在忙，说话 / 听的手势不会去驱动它（原来漏了这一步，递听筒的一瞬间被压住的手势突然生效，跟收手动作撞出一帧约 90° 的右臂跳变）
const regProp = (a, rec) => { if (a.props && !a.props.includes(rec)) a.props.push(rec); };
const unregProp = (a, rec) => { const i = a.props ? a.props.indexOf(rec) : -1; if (i >= 0) a.props.splice(i, 1); };
function phoneUp(L, a, rec, o = {}) {
  const s = rec.userData;
  if (!s.home) s.home = { parent: rec.parent, p: rec.position.clone(), q: rec.quaternion.clone() };
  if (!a.bones || !a.bones.head) return Promise.resolve();
  const side = o.side || handNear(a);
  if (s.holder && s.holder !== a) { s.holder.reach(s.side, null, { dur: 0.35 }); unregProp(s.holder, rec); }
  L.scene.attach(rec);
  const p0 = rec.position.clone(), q0 = rec.quaternion.clone(), P = V(), Q = new THREE.Quaternion();
  // 手腕在听筒外侧、偏下（手背朝外），手指朝前包住听筒
  const sg = side === 'R' ? 1 : -1;
  a.reach(side, () => rec.localToWorld(V(0.012 * sg, -0.045, -0.045)), { dur: o.instant ? 0.01 : 0.35, lean: 0.3, keepRot: 0, aim: () => rec.localToWorld(V(-0.07, -0.01, -0.01)), grip: 0.8 });
  s.holder = a; s.side = side; regProp(a, rec);
  const fin = () => { earPose(a, side, P, Q); rec.position.copy(P); rec.quaternion.copy(Q); a.bones.head.attach(rec); };
  if (o.instant || L.skipping) { fin(); return Promise.resolve(); }
  return L.wait(o.delay ?? 0.3).then(() => L.tween(o.dur ?? 0.55, k => { earPose(a, side, P, Q); rec.position.lerpVectors(p0, P, k); rec.quaternion.slerpQuaternions(q0, Q, k); })).then(fin);
}
function phoneDown(L, rec, o = {}) {
  const s = rec.userData, a = s.holder;
  if (!a || !s.home) return Promise.resolve();
  L.scene.attach(rec);
  const p0 = rec.position.clone(), q0 = rec.quaternion.clone(), hp = s.home.parent;
  hp.updateWorldMatrix(true, false);
  const P = s.home.p.clone().applyMatrix4(hp.matrixWorld), Q = hp.getWorldQuaternion(new THREE.Quaternion()).multiply(s.home.q);
  const done = () => { hp.attach(rec); rec.position.copy(s.home.p); rec.quaternion.copy(s.home.q); a.reach(s.side, null, { dur: 0.35 }); unregProp(a, rec); s.holder = null; };
  if (L.skipping) { done(); return Promise.resolve(); }
  return L.tween(o.dur ?? 0.6, k => { rec.position.lerpVectors(p0, P, k); rec.quaternion.slerpQuaternions(q0, Q, k); }).then(done);
}
// 电话卷线（动态道具，userData.dyn，不进烘焙）：从机身底下连到听筒下端。听筒拿到耳边 / 递给别人时线跟着拉长、垂度变小、卷圈拉开；
//   挂着时垂成一个 U 形。原来的卷线是场景里的静态网格，两头都在机身上，听筒拿起来以后线还垂在墙上，听筒和机身之间什么都没连。
//   静态那根不能删（删了三角形数 / 图集布局变了，m02 的烘焙光照贴图哈希对不上）：烘焙合批以后把合批网格里它那一段顶点压成一个点
//   （看不见，哈希不变）；没烘焙时直接藏起来
function phoneCord(L, S) {
  if (!S.phone || !S.receiver) return null;
  const mat = S.receiver.children[0] && S.receiver.children[0].material;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.userData.dyn = true; mesh.frustumCulled = false; mesh.castShadow = false; L.scene.add(mesh);
  const hideStatic = () => {
    const c = S.phoneCord; if (!c) return;
    if (c.parent) { c.visible = false; return; }
    for (const e of (L.bake && L.bake.merged) || []) {
      let off = 0;
      for (const p of e.pieces) {
        const n = p.pos.length / 3;
        if (p.mesh === c) { const a = e.mesh.geometry.attributes.position; for (let i = off; i < off + n; i++) a.setXYZ(i, a.getX(off), a.getY(off), a.getZ(off)); a.needsUpdate = true; return; }
        off += n;
      }
    }
  };
  Promise.resolve(L.lmReady).then(hideStatic).catch(() => {});
  const A = V(), B = V(), lA = V(1e9, 0, 0), lB = V(1e9, 0, 0), dn = V(0, -1, 0), wn = V(), tan = V(), nx = V(), bx = V(), c = V(), up = V(0, 1, 0);
  const NP = 150, TURNS = 56, R = 0.0085;
  const bez = (t, P0, P1, P2, P3, out) => { const u = 1 - t; return out.set(0, 0, 0).addScaledVector(P0, u * u * u).addScaledVector(P1, 3 * u * u * t).addScaledVector(P2, 3 * u * t * t).addScaledVector(P3, t * t * t); };
  return () => {
    S.phone.localToWorld(A.set(0, -0.105, 0.03));
    S.receiver.localToWorld(B.set(0, -0.112, 0.004));
    if (A.distanceToSquared(lA) < 1e-8 && B.distanceToSquared(lB) < 1e-8) return;
    lA.copy(A); lB.copy(B);
    const d = A.distanceTo(B), sag = Math.max(0.03, 0.62 - 0.55 * d);
    S.phone.getWorldDirection(wn);   // 墙的法线（机身朝屋里那面）：U 形往外鼓一点，不贴进墙
    const P1 = A.clone().addScaledVector(dn, sag).addScaledVector(wn, 0.03), P2 = B.clone().addScaledVector(dn, sag).addScaledVector(wn, 0.03);
    const pts = [], q = V();
    for (let i = 0; i <= NP; i++) {
      const t = i / NP; bez(t, A, P1, P2, B, c); bez(Math.min(1, t + 0.004), A, P1, P2, B, q); tan.copy(q).sub(c);
      if (tan.lengthSq() < 1e-12) bez(Math.max(0, t - 0.004), A, P1, P2, B, tan).sub(c).negate();
      tan.normalize(); nx.crossVectors(tan, Math.abs(tan.y) > 0.9 ? wn : up).normalize(); bx.crossVectors(tan, nx);
      const a = t * TURNS * Math.PI * 2, r = R * Math.min(1, Math.min(t, 1 - t) * 40);   // 两头收成直的一小段插进机身 / 听筒
      pts.push(c.clone().addScaledVector(nx, Math.cos(a) * r).addScaledVector(bx, Math.sin(a) * r));
    }
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), NP * 3, 0.0026, 4, false);
    mesh.geometry.dispose(); mesh.geometry = g;
  };
}
// 地图：节点点选（描路线 / 标点），区域点选（分派搜索）
const MAPN = {
  W: { x: 0, z: 18, label: '惠勒家' }, S1: { x: 42, z: 18 }, S2: { x: 82, z: 18 }, C: { x: 113, z: 18, label: '街角路灯' },
  N1: { x: 115, z: -22 }, F: { x: 115, z: -60, label: '白牌 4' }, M1: { x: 115, z: -115 }, M2: { x: 120, z: -180 }, BY: { x: 168, z: -232, label: '拜尔斯家' },
  E1: { x: 175, z: -60 }, R1: { x: 42, z: 52, label: '' }, R2: { x: 82, z: 52 }, SC: { x: -30, z: 52, label: '中学' },
};
const MAPE = [['W', 'S1'], ['S1', 'S2'], ['S2', 'C'], ['C', 'N1'], ['N1', 'F'], ['F', 'M1'], ['M1', 'M2'], ['M2', 'BY'], ['F', 'E1'], ['S1', 'R1'], ['S2', 'R2'], ['R1', 'R2'], ['R1', 'SC'], ['W', 'SC']];
function mapTask(L, o) {
  // o: { title, start: 'W', steps(node, chosen) → {ok, say?, done?}, zones: [{id, poly:[[x,z]...], label}], onZone }
  document.exitPointerLock && document.exitPointerLock();
  const ov = L.el.ovl; ov.innerHTML = ''; ov.style.display = 'flex';
  const box = document.createElement('div'); box.className = 'mapbox'; ov.appendChild(box);
  box.innerHTML = `<h3>${o.title}</h3>`;
  const cv = document.createElement('canvas'); cv.width = 760; cv.height = 470; box.appendChild(cv);
  const msg = document.createElement('p'); msg.textContent = o.prompt || ''; box.appendChild(msg);
  const g = cv.getContext('2d');
  const X = x => 40 + (x + 45) / 270 * 680, Y = z => 20 + (z + 245) / 310 * 430;
  const chosen = o.start ? [o.start] : []; const marks = []; const zonesDone = {};
  let trace = null;
  function draw() {
    g.fillStyle = '#e9e1c8'; g.fillRect(0, 0, cv.width, cv.height);
    // 林区
    g.fillStyle = 'rgba(70,100,60,.22)'; g.fillRect(X(58), Y(-245), X(228) - X(58), Y(-42) - Y(-245));
    for (let i = 0; i < 260; i++) { const x = 60 + ((i * 97) % 165), z = -48 - ((i * 53) % 195); g.fillStyle = 'rgba(50,80,40,.35)'; g.beginPath(); g.arc(X(x), Y(z), 3, 0, 7); g.fill(); }
    // 区域
    for (const zn of o.zones || []) { g.beginPath(); zn.poly.forEach(([x, z], i) => i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))); g.closePath(); g.fillStyle = zonesDone[zn.id] ? 'rgba(200,60,40,.22)' : 'rgba(40,60,120,.07)'; g.fill(); g.strokeStyle = zonesDone[zn.id] ? '#b03a20' : 'rgba(40,60,120,.35)'; g.setLineDash([6, 4]); g.stroke(); g.setLineDash([]); g.fillStyle = '#3a2c1c'; g.font = '13px "Microsoft YaHei"'; const c = zn.poly.reduce((a, [x, z]) => [a[0] + x / zn.poly.length, a[1] + z / zn.poly.length], [0, 0]); g.fillText(zonesDone[zn.id] ? zn.label + ' · ' + zonesDone[zn.id] : zn.label, X(c[0]) - 30, Y(c[1])); }
    // 路
    for (const [a, b] of MAPE) { g.strokeStyle = '#7a6a54'; g.lineWidth = a === 'F' && b === 'M1' || b === 'M2' || b === 'BY' ? 3 : 5; g.beginPath(); g.moveTo(X(MAPN[a].x), Y(MAPN[a].z)); g.lineTo(X(MAPN[b].x), Y(MAPN[b].z)); g.stroke(); }
    g.fillStyle = '#5a4a36'; g.font = 'italic 12px serif'; g.fillText('Mirkwood Rd', X(122), Y(-140)); g.fillText('Maple St', X(52), Y(14));
    // 房子
    for (let i = 0; i < 6; i++) { g.fillStyle = '#b8a888'; g.fillRect(X(i * 21) - 5, Y(-1) - 4, 10, 8); g.fillRect(X(i * 21 + 8) - 5, Y(36) - 4, 10, 8); }
    // 已描的线
    if (chosen.length > 1) { g.strokeStyle = o.ink || '#c0281c'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); chosen.forEach((n, i) => i ? g.lineTo(X(MAPN[n].x), Y(MAPN[n].z)) : g.moveTo(X(MAPN[n].x), Y(MAPN[n].z))); g.stroke(); }
    if (trace) { g.strokeStyle = '#2a5ab0'; g.lineWidth = 4; g.setLineDash([2, 6]); g.beginPath(); trace.forEach(([x, z], i) => i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))); g.stroke(); g.setLineDash([]); }
    // 节点
    for (const [id, n] of Object.entries(MAPN)) {
      const on = chosen.includes(id);
      g.fillStyle = on ? (o.ink || '#c0281c') : '#4a3a28'; g.beginPath(); g.arc(X(n.x), Y(n.z), on ? 8 : 6, 0, 7); g.fill();
      if (n.label) { g.fillStyle = '#2a2014'; g.font = '13px "Microsoft YaHei"'; g.fillText(n.label, X(n.x) + 10, Y(n.z) - 8); }
    }
    for (const m of marks) { g.strokeStyle = m.col || '#c0281c'; g.lineWidth = 3; const x = X(MAPN[m.id].x), y = Y(MAPN[m.id].z); g.beginPath(); g.moveTo(x - 9, y - 9); g.lineTo(x + 9, y + 9); g.moveTo(x + 9, y - 9); g.lineTo(x - 9, y + 9); g.stroke(); g.fillStyle = m.col || '#c0281c'; g.font = 'bold 12px "Microsoft YaHei"'; g.fillText(m.text, x + 12, y + 16); }
  }
  draw();
  return new Promise(res => {
    const pick = (mx, my) => {
      let best = null, bd = 18;
      // 分派阶段：先看点在哪个区域里（不然点到居民区正中间会被最近的路口抢走）
      const inZone = () => { for (const zn of o.zones || []) { g.beginPath(); zn.poly.forEach(([x, z], i) => i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))); g.closePath(); if (g.isPointInPath(mx, my)) return { zone: zn }; } return null; };
      if (api2.zonesFirst) { const z = inZone(); if (z) return z; }
      for (const [id, n] of Object.entries(MAPN)) { const d = Math.hypot(X(n.x) - mx, Y(n.z) - my); if (d < bd) { bd = d; best = id; } }
      if (best) return { node: best };
      return inZone();
    };
    const api2 = {
      chosen, marks, zonesDone, draw, msg: t => { msg.textContent = t; }, trace: pts => { trace = pts; draw(); },
      close: () => { ov.style.display = 'none'; ov.innerHTML = ''; cv.onclick = null; res(); },
    };
    cv.onclick = ev => {
      const r = cv.getBoundingClientRect(), p = pick((ev.clientX - r.left) * cv.width / r.width, (ev.clientY - r.top) * cv.height / r.height);
      if (!p) return;
      o.onPick(p, api2); draw();
    };
    L.mapApi = api2; L.mapPick = (id) => { const n = MAPN[id]; o.onPick({ node: id }, api2); draw(); };
    L.mapSolve = o.solve ? () => { L.mapSolve = null; for (const st of o.solve) { if (st.startsWith('zone:')) L.mapZone(st.slice(5)); else L.mapPick(st); } } : null;
    // 测试用：节点 / 区域在屏幕上的位置（真实鼠标点击）
    L.mapXY = id => { const r = cv.getBoundingClientRect(), n = MAPN[id]; return [r.left + X(n.x) * r.width / cv.width, r.top + Y(n.z) * r.height / cv.height]; };
    L.zoneXY = zid => { const zn = (o.zones || []).find(z => z.id === zid), r = cv.getBoundingClientRect(); const c = zn.poly.reduce((a, [x, z]) => [a[0] + x / zn.poly.length, a[1] + z / zn.poly.length], [0, 0]); return [r.left + X(c[0]) * r.width / cv.width, r.top + Y(c[1]) * r.height / cv.height]; };
    L.mapZone = (zid) => { const zn = (o.zones || []).find(z => z.id === zid); if (zn) { o.onPick({ zone: zn }, api2); draw(); } };
  });
}
function checklist(L, title, items, onPick) {
  document.exitPointerLock && document.exitPointerLock();
  const ov = L.el.ovl; ov.innerHTML = ''; ov.style.display = 'flex';
  const box = document.createElement('div'); box.className = 'chk'; ov.appendChild(box);
  box.innerHTML = `<h3>${title}</h3>`;
  const rows = items.map(it => { const d = document.createElement('div'); d.textContent = it.text; box.appendChild(d); return d; });
  return new Promise(res => {
    const pick = i => { if (rows[i].classList.contains('ok')) return; rows[i].classList.add('ok'); onPick && onPick(items[i], i, rows); if (rows.every(r => r.classList.contains('ok'))) setTimeout(() => { ov.style.display = 'none'; ov.innerHTML = ''; res(); }, 600); };
    rows.forEach((d, i) => d.onclick = () => pick(i));
    L.chkPick = pick;
  });
}

// ---------------------------------------------------------------- 骑行路线（折线 + 弧长）
function polyline(pts) {
  const P = pts.map(([x, z]) => ({ x, z })); const S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
  const len = S[S.length - 1];
  const at = s => { s = clamp(s, 0, len); let i = 1; while (i < P.length - 1 && S[i] < s) i++; const a = P[i - 1], b = P[i], t = (s - S[i - 1]) / Math.max(1e-6, S[i] - S[i - 1]); const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { x: a.x + dx * t, z: a.z + dz * t, dx: dx / l, dz: dz / l }; };
  const project = (x, z) => { let best = 0, bd = 1e9; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz; const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / L2, 0, 1); const px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(x - px, z - pz); if (d < bd) { bd = d; best = S[i - 1] + Math.sqrt(L2) * t; } } return { s: best, d: bd }; };
  return { at, project, len, S, P };
}

// =====================================================================
//  m01 · 地牢之后
// =====================================================================
function levelM01(api) {
  const T = TOWN;
  let L, G = null;
  const W = { doorOpen: 0, rolled: false, doorLifted: false, piecePushed: false, willRide: null, willS: 0, willState: 'off', said: {} };
  const cfg = {
    audio: { levels: 'act1' },   // R3：第一章电平校准（prologue-audio.js LEVELS.act1）
    id: 'm01', colors: COLORS, build: r => buildTown(r, {}), expoIn: 1.55, expoOut: 2.4, fillOut: 0.18, camIn: 1.9, voice: playVoice,
    amb: { in: 'indoor', out: 'outdoor' }, stepMat: (p, out) => out ? 'grass' : 'wood', voicePrime: ['地道很长。你们的火把……一根，接一根，灭了。墙里面，有东西跟着你们在爬。'],
    setup(cp) {
      L.au().ambLevel(1, 0.05); L.au().phoneLine(false);   // R2：重开检查点时把“全静”/电话线路底噪复位
      L.cp = cp; if (G) G.set(undefined);
      const S = L.S;
      W.doorOpen = 0; S.basementDoor.rotation.y = 0;
      mike.show(true); will.show(true); lucas.show(true); dustin.show(true);
      mike.seatLift(0); will.seatLift(0); lucas.seatLift(0); dustin.seatLift(0);
      L.mode = 'walk'; L.myBike = null; L.bikes.length = 0; mike.mounted = false; will.mounted = false;
      for (const b of [S.mikeBike, S.willBike]) { b.rotation.set(0, 0, 0); b.userData.lens.material.emissiveIntensity = 0; }
      S.mikeBike.position.set(5.4, 0, 1.7); S.mikeBike.rotation.set(0, 0.15, -0.18);
      S.willBike.position.set(5.6, 0, 3.0); S.willBike.rotation.set(0, 0.1, -0.2);
      if (!cp || cp === 'table') {
        // 折叠椅面高 0.465 m，坐的素材按矮椅子做的：不抬的话麦克屁股陷进椅面 10 cm、威尔（个子小）14 cm，
        //   大腿穿过椅面、小腿贴着前腿管。抬胯 + 脚 IK 钉地（seatLift）；威尔往前 2 cm，背不贴进椅背板
        //   威尔 0.14 → 0.16：量下来屁股还陷进椅面 2 cm（椅面范围里大腿 / 躯干顶点最低点比椅面低 0.021 m），麦克 0.11 差 3 mm 不动
        mike.place(-1.0, 1.25, Math.PI); mike.hold('sit', { instant: true }); mike.seatLift(0.11);
        will.place(-1.0, -0.40, 0); will.hold('sit', { instant: true }); will.seatLift(0.17);
        // 牌桌四把椅子：麦克（城主，南）、威尔（北）、卢卡斯（西头）、达斯汀（东头）
        //   卢卡斯 / 达斯汀的模型到了以后没抬：屁股陷进椅面 15 cm（椅面范围里最低的顶点比椅面低 0.150 / 0.146 m），一样抬胯 + 脚钉地
        lucas.place(-2.05, 0.4, Math.PI / 2); lucas.hold('sit', { instant: true }); lucas.seatLift(0.15);
        dustin.place(0.05, 0.4, -Math.PI / 2); dustin.hold('sit', { instant: true }); dustin.seatLift(0.145);
        // 模型还没到的人：头的位置按坐姿估（别人看向他时用）。椅子不收：椅子是烘焙光照贴图里的静态网格，
        //   藏起来会让 m01 的光照贴图对不上（lightmap stale，整个地下室退回没有烘焙光）；改成镜头不拍他们的座位
        lucas.headY = dustin.headY = 1.12;
        Object.assign(W, { rolled: false, doorLifted: false, piecePushed: false, notes: false, notesDone: false, monsterMoved: false, monsterDone: false, willRolled: false });
        S.cup.position.set(0.24, 0.7845, 0.02); S.paperDoor.rotation.set(0, 0.3, 0); S.willFig.position.set(0.06, 0.7405, 0.04);
        // 这一版没有纸杯 / 纸门的戏，收起来；威尔的红 d20 摆在他面前
        S.cup.visible = false; S.paperDoor.visible = false;
        S.d20.position.set(0.14, 0.7515, -0.3); S.d20.visible = true; S.d6.position.set(0.44, 0.7475, 0.26);
        S.monsterFig.visible = false; S.monsterFig.position.set(0.0, 0.7405, 0.47);
        S.notesCover.position.set(0, 0.006, 0); S.notesCover.rotation.set(-Math.PI / 2, 0, 0);
      }
      if (cp === 'ride') {
        mike.release(); will.release();
        lucas.show(false); dustin.show(false);
        mike.place(5.2, 4.6, 0); will.place(6.2, 4.8, 0);
        W.doorOpen = 1; S.basementDoor.rotation.y = 1.4;
      }
      L.dynSolids = () => W.doorOpen < 0.4 ? [[3.85, -0.25, 4.2, 0.9]] : [];
      state.pitch = -0.1;
    },
    async run(cp, ep) {
      if (!cp || cp === 'table') { await phaseTable(); await phaseTableHands(); await phaseOut(); }
      await phaseRide(); await phaseWoods();
      L.finish({ next: 'm02' });
    },
    update(dt) {
      const S = L.S;
      S.update(dt, api.camera.position);
      if (G) G.tick();
      S.basementDoor.rotation.y = W.doorOpen * 1.4;
      // 地下室电视：屏幕的冷光微微闪
      if (S.tvScreen) S.tvScreen.material.emissiveIntensity = 0.2 + Math.sin(L.t * 7) * 0.04 + Math.sin(L.t * 23) * 0.03;
      if (L.myBike && L.myBike.speed > 0.4) L.myBike.mesh.userData.lens.material.emissiveIntensity = 2.6;
    },
    debug: () => ({ W: { ...W, willRide: undefined }, will: will.pos.toArray().map(v => +v.toFixed(2)), willState: W.willState, willS: +W.willS.toFixed(1) }),
  };
  L = createLevel(api, cfg); addCss(L); faceTalkers(L); G = guide(L, api);
  const { state } = api, S = L.S, au = L.au;
  const mike = L.actor('mike', { player: true, armDamp: 0.45, name: '麦克' });
  // 威尔：Sketchfab 上 ygsmoke69 的成品模型（will_st.glb）
  const will = L.actor('will', { name: '威尔' });
  // 卢卡斯 / 达斯汀：开场 D&D 的另外两个玩家，推车前从后门先走
  const lucas = L.actor('lucas', { name: '卢卡斯' });
  const dustin = L.actor('dustin', { name: '达斯汀' });
  L.setPlayer(mike); L.speakers = { '麦克': mike, '威尔': will, '卢卡斯': lucas, '达斯汀': dustin };
  const head = a => () => a.head(V());
  const off = (a, x, y, z) => () => a.head(V()).add(V(x, y, z));
  const tbl = (x, y, z) => S.table.localToWorld(V(x, y, z));
  // 手腕目标：物体上方 up 米、往这个人那边退 back 米（手指正好落在物体上）
  const grip = (a, getP, up = 0.1, back = 0.07) => () => { const p = getP(); const d = V(a.pos.x - p.x, 0, a.pos.z - p.z); if (d.lengthSq() > 1e-6) d.normalize(); return p.addScaledVector(d, back).add(V(0, up, 0)); };
  const onTable = o => () => tbl(o.position.x, o.position.y, o.position.z);
  // 城主屏风的三块板（手臂越过屏风时要绕开它们）
  const dmScreen = S.table.children.filter(m => m.isMesh && m.geometry && m.geometry.parameters && m.geometry.parameters.width === 0.26 && m.geometry.parameters.depth === 0.006);
  // 握拳攥着小东西（骰子）时手指朝向：越过物体往前一点（拳头把它包在里面）
  const ahead = (a, getP, k = 0.06) => () => { const p = getP(); const d = V(p.x - a.pos.x, 0, p.z - a.pos.z); if (d.lengthSq() > 1e-6) d.normalize(); return p.addScaledVector(d, k); };
  // 过肩镜头：机位在 a 的头后面、往一侧偏 side 米，看 b 的脸（四个人围桌坐，哪对都能用）
  //   有一方模型没加载（卢卡斯 / 达斯汀的模型还在做）：他们的台词当画外音，镜头拍麦克或威尔在听（看向说话人的位置），
  //   不拍空座位（原来退回整桌中景，空椅子和对着空气说话都在画面里）
  const otsRaw = (a, b, side, mm) => ({
    pos: () => { const ha = a.head(V()), hb = b.head(V()); const d = hb.clone().sub(ha).setY(0).normalize(); const r = V(-d.z, 0, d.x);
      return ha.addScaledVector(d, -0.42).addScaledVector(r, side).add(V(0, 0.07, 0)); },
    look: () => b.head(V()).add(V(0, -0.03, 0)), mm, dur: 0.1, ap: 0.5 });
  const ots = (a, b, side = 0.28, mm = 50) => (!a.ok || !b.ok)
    ? (a === lucas || b === dustin ? otsRaw(mike, will, -0.28, 55) : otsRaw(will, mike, 0.28, 55))
    : otsRaw(a, b, side, mm);
  const ghosts = () => !lucas.ok || !dustin.ok;
  // 说话的人看谁：对话的身体语言默认看“上一个说话的人”（L.lastSpeaker），城主对威尔说的话会扭头去看卢卡斯 / 达斯汀，
  //   过肩镜头里就成了侧脸 / 后脑勺。说之前把“上一个说话的人”指成听的人
  const toward = a => { L.lastSpeaker = a; };
  // 起身：站起来的同时人往前挪 0.24 m 到椅子前沿外（原来原地站起，站着的腿穿过椅面）。
  //   椅子推不动：折叠椅是烘焙合批的静态网格，改成可动的要换光照贴图哈希（整个地下室退回没有烘焙光）
  const rise = a => {
    a.play('stand_up');
    const fx = Math.sin(a.root.rotation.y), fz = Math.cos(a.root.rotation.y), x0 = a.pos.x, z0 = a.pos.z;
    L.wait(0.25).then(() => L.tween(0.85, k => { a.pos.x = x0 + fx * 0.24 * k; a.pos.z = z0 + fz * 0.24 * k; })).catch(() => {});
    // 两只手先撑到面前的桌沿上（掌心朝下、指尖朝桌子里），借力站起来，站直前放开（原来空手站起来，像被吊起来）。
    //   桌面 1.5 × 1.05 m、面高 0.7375；按人朝哪边算到桌沿的距离，手撑在桌沿往里 8 cm、左右各 0.2 m
    const c = S.table.position, rt = V(-fz, 0, fx);
    const toEdge = Math.abs(fx) > 0.5 ? Math.abs(x0 - c.x) - 0.75 : Math.abs(z0 - c.z) - 0.525;
    if (!(toEdge > 0.1 && toEdge < 0.6) || LIFE_FIX.standHands === false) return;
    const palm = s => V(x0 + fx * (toEdge + 0.08) + rt.x * 0.2 * s, 0.7375 + 0.03, z0 + fz * (toEdge + 0.08) + rt.z * 0.2 * s);
    const sides = [];
    L.wait(0.05).then(() => {
      for (const [sd, s] of [['L', -1], ['R', 1]]) {
        const p = palm(s), aim = p.clone().add(V(fx * 0.15, -0.03, fz * 0.15));
        if (a.reach(sd, p, { dur: 0.3, lean: 0.25, keepRot: 0, aim, grip: 0.12 })) sides.push(sd);
      }
      return L.wait(0.75);
    }).then(() => { for (const sd of sides) a.reach(sd, null, { dur: 0.4 }); }).catch(() => {});
  };

  // ---- 1. 开场：四个人跑 D&D，麦克当城主（演出）
  async function phaseTable() {
    bgChat(L, [['达斯汀', '规矩第几页？我要看原文，带页码那种。'], ['达斯汀', '已经吵了四分钟。怪物等得都打哈欠了。'], ['卢卡斯', '明天数学测验，你还有心思数分钟。'], ['威尔', '我剩两道没写，回家再补吧。'], ['麦克', '我妈说作业没写完，下周不许开局。']], 3); // R5 扩充 5 句
    L.phase = 'm01-1';
    au().fade('tv', 0.3, 2); au().fade('hvac', 0.15, 2);
    L.fade(true, 0); await L.lmReady; await L.waitCap(0.3); L.fade(false, 1600);
    await L.cine(async () => {
      L.card('第一幕 · 失踪', '地牢之后', '惠勒家地下室 · 1983 年 11 月 6 日 20:45');
      // 开场：从城主屏风后面推近，四个人围着牌桌——麦克当城主，威尔、卢卡斯、达斯汀是玩家
      //   卢卡斯 / 达斯汀没模型时：从威尔背后推向屏风后的城主（桌子两头不进画面）
      if (ghosts()) await L.shot({ pos: tbl(0.3, 1.5, -1.75), pos2: tbl(0.2, 1.33, -1.3), look: tbl(0, 0.88, 0.45), look2: tbl(0, 0.95, 0.6), mm: 34, mm2: 40, dur: 3.4, ap: 0.4 });
      else await L.shot({ pos: tbl(-1.25, 1.6, 1.5), pos2: tbl(-0.85, 1.35, 1.1), look: tbl(0, 0.85, -0.15), look2: tbl(0, 0.8, -0.05), mm: 26, mm2: 30, dur: 3.4, ap: 0.4 });
      L.cardOff();
      toward(will);
      await L.shot(ots(will, mike, 0.28));
      await chatSeq(L, [['达斯汀', '等下，我的汽水呢？刚还在这儿。'], ['卢卡斯', '在你脚边。踢翻了你自己擦。'], ['麦克', '都坐好。这一段，谁出声谁先被盯上。'], ['威尔', '我坐好了。骰子也在。']]); // R4 扩充 4 句
      await chatSeq(L, [['麦克', '先定规矩：翻我笔记的人，角色先挨打。'], ['卢卡斯', '他现编的。你查到天亮也查不着。'], ['麦克', '城主现编，也得执行。都坐好。'], ['威尔', '我坐好了。别为这个吵了。'], ['达斯汀', '我昨晚刷了二十道题，稳得很。']]); // R5 扩充 5 句
      await L.say('麦克', '地道很长。你们的火把……一根，接一根，灭了。墙里面，有东西跟着你们在爬。');
      await chatSeq(L, [['达斯汀', '火把全灭？那我们摸黑算不算劣势？'], ['卢卡斯', '先别算。你一算，城主就加怪。'], ['麦克', '墙里的声音停了。停在你们头顶。']]); // R4 扩充 3 句
      await L.shot(ots(lucas, dustin, -0.26));
      await L.say('达斯汀', '“有东西”是多大的东西？比狗大还是比狗小？大多少？给个数！');
      await chatSeq(L, [['威尔', '它在等我们先动。'], ['麦克', '对。谁先动，谁先听见它动。']]); // R4 扩充 2 句
      await L.shot(ots(dustin, lucas, 0.26, 68));   // 卢卡斯离镜头远（隔着整张桌子），50 mm 时脸太小、旁边落地灯过曝。R3：side -0.26→+0.26，和反打 ots(lucas, dustin, -0.26) 同在威尔一侧（原来两机位分处桌子两侧，跳轴）
      await L.say('卢卡斯', '别问！一问它就是真的。退回岔路口，现在就退！');
      await chatSeq(L, [['达斯汀', '退几格？六格够不够？给个安全距离！'], ['卢卡斯', '退到有光的地方。没光就别停。'], ['麦克', '岔路口……刚才那条路，不见了。']]); // R4 扩充 3 句
      // 城主从屏风后面拿起怪物棋子，越过屏风“啪”地拍到地图上——手捏着棋子走（原来是挥手动作、棋子自己飞，还穿过屏风）
      //   落点在地图里面（地图 z ∈ [-0.25, 0.21]；原来落在 z 0.2，底座一半压在地图外的桌面上）
      const fig = S.monsterFig, f0 = V(0.0, 0.80, 0.52), f1 = V(0.0, 1.08, 0.40), f2 = V(0.0, 1.0, 0.22), f3 = V(0.0, 0.7405, 0.14);
      fig.position.copy(f0); fig.visible = true;
      //   机位退到威尔这边、抬高一点：屏风上沿、伸过来的手和地图上的落点都在画面里（原来贴着屏风 60 mm，前半秒整个画面只有屏风）
      //   再抬高、再往后：屏风只占画面下半，落点在屏风前面的地图上（原来机位比屏风上沿还低，整个画面都是屏风，看不见怪物）
      //   往上看一点、广一点（32 mm）：手捏着棋子越过屏风上沿的那一段在画面上半（原来画面上沿正好切在屏风上沿，手和棋子越过屏风时都在画外）
      const slamShot = L.shot({ pos: tbl(0.34, 1.24, -0.46), look: tbl(0.0, 0.93, 0.2), mm: 32, dur: 1.9, focus: 0.68, ap: 0.9 });
      //   手臂从屏风上方过去：手肘绕开三块板（avoid），够不着时从椅子上欠身（rise），背往前弓（lean）
      //   手捏着棋子的脖子（grasp：目标是拇指和食指之间那个点），棋子跟着手走（carry）；路径是 vp（原来手和棋子各走各的，手停在棋子上方 10 cm）
      const vp = f0.clone(), pinch = () => tbl(vp.x, vp.y + 0.05, vp.z);
      const mh = mike.reach('auto', pinch, { dur: 0.3, lean: 0.85, rise: 0.18, avoid: dmScreen, aim: () => tbl(vp.x, vp.y + 0.03, vp.z - 0.06), grip: 0.55, grasp: true, carry: { obj: fig, off: V(0, -0.05, 0) } });
      await L.wait(0.3);
      await L.tween(0.4, k => { const a = 1 - k; vp.set(0, a * a * f0.y + 2 * a * k * f1.y + k * k * f2.y, a * a * f0.z + 2 * a * k * f1.z + k * k * f2.z); });
      await L.tween(0.14, k => { vp.lerpVectors(f2, f3, k); }, k => k * k);
      au().ev.tap(1); L.shake = Math.max(L.shake || 0, 0.01);
      await slamShot;
      mike.reach(mh, null, { dur: 0.45 });
      { const p0 = fig.position.clone(); await L.tween(0.1, k => { fig.position.lerpVectors(p0, f3, k); }); fig.position.copy(f3); }
      toward(will);
      await L.shot(ots(will, mike, 0.28, 70));   // R3：峰值句收近景 60→70 mm
      await L.say('麦克', '来不及了。它从黑暗里站起来……比天花板还高。没有脸。', 0.5);
      await chatSeq(L, [['卢卡斯', '没脸还追这么准？它靠听的？'], ['达斯汀', '那我们闭嘴，成功率是不是高一点？'], ['威尔', '我刚才敲桌子了。']]); // R4 扩充 3 句
      await L.shot(ots(lucas, dustin, -0.26));
      dustin.overlay('wave_up');
      await L.say('达斯汀', '没有脸？那它拿什么吃东西？！');
      await chatSeq(L, [['麦克', '它不用嘴。它用手。很长的手。'], ['达斯汀', '多长？够不着我就放心了！']]); // R4 扩充 2 句
      dustin.overlay(null);
      // 麦克说话：拍麦克的脸（原来从麦克背后拍威尔，台词是麦克的、画面里是在听的威尔）
      toward(will);
      await L.shot(ots(will, mike, 0.28, 60));
      await L.say('麦克', '它转过头了。它闻到的……是你，威尔。你的回合。');
      await chatSeq(L, [['卢卡斯', '威尔，别愣着！法术位还剩几个？'], ['达斯汀', '两个！一个火球，一个跑路！'], ['威尔', '跑不掉。它堵着门。']]); // R4 扩充 3 句
      await L.shot(ots(dustin, lucas, 0.26, 68));   // 卢卡斯离镜头远（隔着整张桌子），50 mm 时脸太小、旁边落地灯过曝。R3：side -0.26→+0.26，和反打 ots(lucas, dustin, -0.26) 同在威尔一侧（原来两机位分处桌子两侧，跳轴）
      await L.say('卢卡斯', '我就说该退！……行，火球！一把烧干净！');
      await chatSeq(L, [['麦克', '火球要念咒。念完之前，它先到。'], ['卢卡斯', '那就念快点！威尔，你平时说话慢！']]); // R4 扩充 2 句
      await L.shot(ots(lucas, dustin, -0.26));
      await L.say('达斯汀', '火球得掷十三！十三以上！先上护盾，活着才有下回合！');
      await chatSeq(L, [['达斯汀', '护盾稳，火球帅。帅的通常死得快。'], ['卢卡斯', '别听他的。活着下周还能打。'], ['麦克', '倒计时三下。三——它抬手了。']]); // R4 扩充 3 句
      // 两短一长：威尔拿骰子敲桌面（他想事情的老习惯，后面几关的暗号）
      await L.shot({ pos: tbl(0.32, 0.95, -0.56), look: tbl(0.14, 0.75, -0.3), mm: 60, dur: 0.6, focus: 0.3, ap: 1.0 });
      //   手捏着红骰：拿起来，跟着节拍在桌上磕三下，放下（原来是举手挥手，骰子不动）
      {
        // 手指捏住骰子（grasp），骰子跟着手走（carry）；磕桌面的节拍改成动手，骰子在手里一起上下（原来骰子自己上下跳，手悬在旁边）
        const d = S.d20, y0 = d.position.y, d0 = d.position.clone(), vd = d0.clone(), at = () => tbl(vd.x, vd.y, vd.z);
        const wh = will.reach('auto', at, { dur: 0.45, lean: 0.6, aim: ahead(will, at), grip: 0.7, grasp: true, carry: { obj: d } });
        await L.tween(0.5, k => { vd.y = y0 + 0.035 * Math.max(0, (k - 0.6) / 0.4); });
        rhythm(L);
        const hits = [0, 0.3, 0.64];
        await L.tween(1.0, k => { const t = k * 1.0; let h = 0; if (t < 0.64) { h = 1; for (const b of hits) h = Math.min(h, Math.abs(t - b) / 0.11); } vd.y = y0 + 0.035 * Math.min(1, h); }, k => k);
        vd.y = y0;
        await L.wait(0.08);
        will.reach(wh, null, { dur: 0.4 });
        d.position.copy(d0);
        await L.wait(0.4);
      }
      toward(mike);
      await L.shot(ots(mike, will, -0.28, 60));
      await L.say('威尔', '两短一长。要是哪天听见这个，就是我。');
      await chatSeq(L, [['达斯汀', '两短一长，我记住了。敲错了别怪我。'], ['卢卡斯', '你敲什么都像在要饭。']]); // R4 扩充 2 句
      toward(will);
      await L.shot(ots(will, mike, 0.28, 60));
      await L.say('麦克', '暗号记下了。现在——火球，还是护盾？');
      await chatSeq(L, [['威尔', '……等我一下。我想赢一次。']]); // R4 扩充 1 句
    });
  }
  // ---- 2. 城主视角（可玩）：翻笔记、摆怪物、让威尔掷骰 → 骰子滚丢、惠勒太太喊散场
  async function phaseTableHands() {
    bgChat(L, [['达斯汀', '薯片还剩七片。谁多拿一片我都数着。'], ['卢卡斯', '你上周借的还没还。先还再借。'], ['威尔', '碗太小了。它老往外跳。'], ['达斯汀', '跳出去的概率，我算算……不低。']], 3); // R5 扩充 4 句
    L.phase = 'm01-2';
    L.canMove = true; L.mode = 'seated'; L.camMode = 'custom';
    state.yaw = Math.PI * 0 + 0.0; state.pitch = -0.55;
    const yaw0 = 0;
    L.customCam = (dt, cam, post) => {
      state.yaw = clamp(angWrap(state.yaw - yaw0), -0.55, 0.55) + yaw0; state.pitch = clamp(state.pitch, -0.95, -0.15);
      const h = mike.head(V());
      // 机位在城主右肩上方偏后、高过屏风（原来离头太近，镜头里一半是麦克的后脑勺、桌面被屏风背面挡住）；
      //   偏移跟着视角转（原来固定在世界 +x 一侧，往左看时麦克自己的后脑勺挡在画面中间）
      const cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
      cam.position.set(h.x + 0.32 * cy + 0.15 * sy, h.y + 0.35, h.z - 0.32 * sy + 0.15 * cy);
      cam.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
      cam.fov += (fovOf(32) - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix();
      post.uniforms.uAperture.value = 0.35; post.uniforms.uFocus.value = 0.9;
    };
    // 玩家是城主：翻笔记 → 把怪物推到威尔的棋子跟前 → 让威尔掷骰（分三项列出来，做完一项划掉一项；任务标记点着下一件东西）
    const ob = objSteps(L, '你是城主', [{ t: '翻开屏风后的城主笔记', done: () => W.notesDone }, { t: '把怪物推到威尔的棋子跟前', done: () => W.monsterDone }, { t: '让威尔掷骰', done: () => W.willRolled }]);
    L.hint('鼠标看桌面 · 对准东西按 E');
    const near = p => ({ pos: () => p.getWorldPosition(V()), r: 3, cone: 3.2 });
    L.addInteract({ ...near(S.dmNotes), label: '翻开城主笔记', on: () => !W.notes, use: async () => {
      W.notes = true; au().ev.papers(); L.hint('');
      // 手伸到封面边上，捏着翻开
      const nh = mike.reach('auto', grip(mike, () => S.notesCover.getWorldPosition(V()).add(V(-0.06, 0, 0)), 0.08, 0.05), { dur: 0.3, lean: 0.3, aim: () => S.notesCover.getWorldPosition(V()).add(V(-0.07, 0, 0)), grip: 0.35 });
      await L.wait(0.3);
      await L.tween(0.5, k => { S.notesCover.position.x = k * 0.17; S.notesCover.rotation.z = k * 0.18; });
      mike.reach(nh, null, { dur: 0.4 });
      L.toast('怪物 · 弱点：火');
      W.notesDone = true; ob();   // 下一步等翻完再开放（原来按下 E 就开放，手快的话提示会在过场里才弹出来）
      // 桌对面的反应：城主翻笔记，玩家们伸脖子想偷看（给这一下操作一个回应，原来翻完桌上没人有反应）
      L.sayBg('达斯汀', '笔记上写的啥？就看一眼！一眼不算偷看！');
    } });
    L.addInteract({ ...near(S.monsterFig), label: '把怪物推到威尔面前', on: () => W.notesDone && !W.monsterMoved, use: async () => {
      W.monsterMoved = true; au().ev.drag();
      // 推到威尔的棋子（0.06, 0.04）跟前；开场拍下来的落点改到了 z 0.14，这里跟着往威尔那边推
      const a = S.monsterFig.position.clone(), b = V(0.1, 0.7405, 0.07);
      // 手指按着棋子背面往前推（grasp：指尖那个点落在棋子脖子后面 1 cm）
      const mh = mike.reach('auto', () => onTable(S.monsterFig)().add(V(0, 0.05, 0.014)), { dur: 0.3, lean: 0.85, rise: 0.18, avoid: dmScreen, aim: () => onTable(S.monsterFig)().add(V(0, 0.03, -0.05)), grip: 0.3, grasp: true });
      await L.wait(0.3);
      await L.tween(0.8, k => { S.monsterFig.position.lerpVectors(a, b, k); });
      au().ev.tap(0.6); L.shake = Math.max(L.shake || 0, 0.006);   // 棋子落定“嗒”一声
      mike.reach(mh, null, { dur: 0.45 });
      W.monsterDone = true; ob();
      L.sayBg('威尔', '……它就在我旁边一格。');
    } });
    L.addInteract({ ...near(S.d20), label: '“威尔，掷吧。”', on: () => W.monsterDone && !W.willRolled, use: () => { W.willRolled = true; } });
    await L.until(() => W.willRolled);
    L.clearInteract(); L.objective(''); L.hint('');
    await L.wait(0.3);
    await L.cine(async () => {
      await L.shot(ots(mike, will, -0.28, 55));
      await L.say('威尔', '……火球。');
      await chatSeq(L, [['卢卡斯', '你数薯片比数血量还认真。'], ['麦克', '手都放桌上。掷骰之前，谁也不许改卡。'], ['威尔', '我的卡在这儿。没改过。'], ['达斯汀', '铅笔借我。我的断了，断成两截那种。'], ['麦克', '骰子在碗里掷。滚下桌的不算数。'], ['卢卡斯', '算完天都亮了。直接掷。']]); // R5 扩充 6 句
      // 威尔抓起骰子、往前一甩出手（原来举着手挥，骰子自己滚出去）；骰子在地图上弹了两下，滚出桌沿，落地后一路滚进沙发底下
      const dd = S.d20, dy0 = dd.position.y, dv = dd.position.clone(), dAt = () => tbl(dv.x, dv.y, dv.z);
      const wh = will.reach('auto', dAt, { dur: 0.45, lean: 0.6, aim: ahead(will, dAt), grip: 0.7, grasp: true, carry: { obj: dd } });
      await L.tween(0.5, k => { dv.y = dy0 + 0.04 * Math.max(0, (k - 0.6) / 0.4); });
      //   终点在沙发裙边里面（沙发中心世界 (-2.9, -2.2)、转 45°、前沿离中心 0.425 m；终点离中心 0.25 m，滚到前沿时被沙发挡住）。
      //   原来停在 (-1.75, -1.55)，离沙发前沿还有 0.4 m，骰子在地板上消失
      const P = [[0.14, dy0 + 0.04, -0.3], [-0.2, 0.7515, -0.08], [-0.5, 0.7515, -0.2], [-0.77, 0.7515, -0.38], [-1.15, 0.012, -0.75], [-1.45, 0.012, -1.45], [-1.72, 0.012, -2.42]];
      const T0 = [0, 0.15, 0.28, 0.38, 0.52, 0.72, 1];
      const dieAt = k => {
        let i = 0; while (i < T0.length - 2 && k > T0[i + 1]) i++;
        const u = clamp((k - T0[i]) / (T0[i + 1] - T0[i]), 0, 1), a = P[i], b = P[i + 1];
        const hop = i < 2 ? Math.sin(Math.PI * u) * (i === 0 ? 0.07 : 0.035) : i === 4 ? Math.abs(Math.sin(Math.PI * 2 * u)) * 0.03 * (1 - u) : 0;
        const y = i === 3 ? lerp(a[1], b[1], u * u) + Math.sin(Math.PI * u) * 0.08 : lerp(a[1], b[1], u) + hop;
        S.d20.position.set(lerp(a[0], b[0], u), y, lerp(a[2], b[2], u));
      };
      au().ev.dice();
      // 出手：手往地图中间一送（骰子还在手里），送出去 0.1 s 后松手，骰子从松手那一刻手里的位置飞出去，随后手收回
      const throwTo = () => tbl(-0.06, 0.86, -0.17), throwAim = () => tbl(-0.35, 0.8, -0.05);
      will.reach(wh, throwTo, { dur: 0.22, lean: 0.35, aim: throwAim, grasp: true, grip: 0.7 });
      await L.wait(0.1);
      will.reach(wh, throwTo, { dur: 0.12, lean: 0.35, aim: throwAim, grasp: true, carry: null });
      P[0] = dd.position.toArray();
      L.wait(0.22).then(() => will.reach(wh, null, { dur: 0.55 })).catch(() => {});
      setTimeout(() => au().ev.tap(0.5), 1250); setTimeout(() => au().ev.tap(0.3), 1450); setTimeout(() => au().ev.diceRoll(0.95), 1520);   // R2：木地板上滚的那一段
      //   两个镜头接着拍：先在桌面上方跟着骰子（原来机位在达斯汀身后 1.5 m 高、35 mm，骰子小到看不见，后半段还被达斯汀的背挡住），
      //   出桌沿时切到地板高度，看它落地、一路滚进沙发底下
      await Promise.all([
        L.tween(2.4, k => { dieAt(k); S.d20.rotation.x += 0.45 * (1 - k); S.d20.rotation.z += 0.3 * (1 - k); }),
        (async () => {
          // 桌面上方往下看着骰子（原来平视、背景里是卢卡斯被画面顶边切掉头的上半身）
          await L.shot({ pos: tbl(0.55, 1.45, -0.05), look: () => S.d20.getWorldPosition(V()), mm: 40, dur: 0.95, ap: 0.3 });   // 避开桌子正上方的吊灯罩
          //   地板机位：蹲在沙发前沿右边、离终点 0.8 m，镜头跟着骰子摇（固定 24 mm 拍全程时骰子只有几个像素）
          const dEnd = tbl(-1.72, 0.03, -2.42);
          await L.shot({ pos: tbl(-1.22, 0.14, -2.28), look: () => S.d20.getWorldPosition(V()).lerp(dEnd, 0.3), mm: 50, dur: 2.15, ap: 0.3 });   // 离终点 0.5 m、50 mm（原来 0.8 m、35 mm，骰子只有几个像素）
        })()]);
      S.d20.visible = false;
      // 卢卡斯 / 达斯汀没模型时：他俩的两句当画外音，镜头压低看沙发底下（骰子滚进去的地方），不拍他们的空座位
      if (ghosts()) {
        await L.shot({ pos: tbl(-0.95, 0.42, -0.55), look: tbl(-1.8, 0.08, -1.6), mm: 32, dur: 0.1, ap: 0.4 });
        await L.say('达斯汀', '掉哪儿了？沙发底下？那底下少说三年没人扫过！');
        await L.say('卢卡斯', '不算！没看见点数就不算！重掷！');
      } else {
        // 两个人各一个过肩（原来两句都用同一个高机位全景）
        await L.shot(ots(lucas, dustin, -0.26));
        await L.say('达斯汀', '掉哪儿了？沙发底下？那底下少说三年没人扫过！');
        await L.shot(ots(dustin, lucas, 0.26, 68));   // 卢卡斯离镜头远（隔着整张桌子），50 mm 时脸太小、旁边落地灯过曝。R3：side -0.26→+0.26，和反打 ots(lucas, dustin, -0.26) 同在威尔一侧（原来两机位分处桌子两侧，跳轴）
        await L.say('卢卡斯', '不算！没看见点数就不算！重掷！');
        // 楼上喊话：麦克身后高机位，四个人都在画面里
        await L.shot({ pos: tbl(-0.1, 1.75, 1.65), look: tbl(-0.4, 0.85, -0.2), mm: 28, dur: 0.1, ap: 0.3 });
      }
      await chatSeq(L, [['达斯汀', '先找骰子！红的，在沙发那边滚的！'], ['卢卡斯', '别踩！谁踩到谁赔一颗新的。'], ['麦克', '都别动。听它停在哪儿了。'], ['威尔', '它撞了两下。然后没声了。'], ['达斯汀', '沙发底下有灰，有袜子，还有上周的饼干。'], ['卢卡斯', '你怎么知道？你钻进去过？'], ['达斯汀', '我上次找笔，看见过。场面很惨。'], ['麦克', '手电呢？谁把手电放楼上了？'], ['威尔', '不用找了。点数我看见了。'], ['卢卡斯', '你看见了就说。别一个人扛着。']]); // R4 扩充 10 句
      au().ev.creak(1.2);
      await L.say('惠勒太太（楼上）', '麦克！快九点了，让大家回家，明天还要上学！');
      await chatSeq(L, [['惠勒太太（楼上）', '威尔，你妈妈刚还问你几点到家。'], ['麦克', '妈，就差一掷！一掷完就散！'], ['惠勒太太（楼上）', '你上次说一掷，说了四十分钟。'], ['达斯汀', '四十分钟？那是卢卡斯查规则查的。'], ['卢卡斯', '我查规则，你在那儿吃光了薯片。']]); // R4 扩充 5 句
      toward(will);
      await L.shot(ots(will, mike, 0.28, 55));
      await L.say('麦克', '暂停！下周接着打。笔记我锁起来，谁都别想偷看。');
      await chatSeq(L, [['惠勒太太（楼上）', '外套都穿上。外面冷，别光着脖子跑。'], ['惠勒太太（楼上）', '麦克，送他们到门口。门记得带上。']]); // R4 扩充 2 句
      rise(lucas); rise(dustin);
      toward(mike);
      await L.shot(ots(mike, will, -0.25, 70));   // R3：峰值句收近景 60→70 mm
      await L.say('威尔', '……我看见了。不够。它抓到我了。', 0.6);
      toward(will);
      await L.shot(ots(will, mike, 0.28, 60));
      await L.say('麦克', '只是个游戏，威尔。明天学校见。');
      await chatSeq(L, [['达斯汀', '我外套呢？谁把我外套坐屁股底下了？'], ['卢卡斯', '你自己坐的。起来抖抖，全是薯片渣。'], ['麦克', '下周同一时间。谁迟到谁带汽水。'], ['威尔', '我带。汽水和骰子，都带。']]); // R4 扩充 4 句
      rise(mike); rise(will);
      await L.shot({ pos: V(-3.0, 1.35, 2.6), look: V(-0.8, 0.9, 0.4), mm: 28, dur: 2.2 });
    });
    mike.release(); will.release(); lucas.release(); dustin.release();
    // 主角换成第三人称时镜头本来就切了，直接摆位；三个 NPC 从椅子边走开，不瞬移
    mike.place(-0.6, 1.6, Math.PI / 2);
    //   站在椅子前面，先沿桌边横着让开、再绕过椅子角走（原来直线走过去，穿过自己的椅子）
    will.walkPath([[-0.6, -0.18], [-0.4, -0.9]], 0.8).catch(() => {});
    lucas.walkPath([[-1.85, 1.08], [-2.25, 1.25]], 0.9).catch(() => {});
    dustin.walkPath([[-0.15, 1.08], [0.45, 1.05]], 0.9).catch(() => {});
  }
  // ---- 后门推车
  async function phaseOut() {
    bgChat(L, [['惠勒太太（楼上）', '楼下小点声。妹妹刚睡着，别吵醒她。'], ['麦克', '知道了，妈。我们马上收拾。'], ['达斯汀', '收拾要三分钟。我的书包塞不下了。'], ['惠勒太太（楼上）', '达斯汀，你妈妈刚才打电话找你。'], ['达斯汀', '就说我出门了。真的，马上出。'], ['威尔', '棋子我数过了。一颗没少。']], 3); // R5 扩充 6 句
  await chatSeq(L, [['卢卡斯', '你把汽水瓶拿出来，就塞得下了。'], ['威尔', '我帮你拿。别把手册压弯了。'], ['卢卡斯', '你每次都马上。结果还坐着。'], ['麦克', '椅子推回去。明天我爸还要用这屋。']]); // R5 扩充 4 句
    L.phase = 'm01-out';
    L.mode = 'walk'; L.camMode = 'tp'; L.canMove = true; L.ply.camCur = null;
    state.pitch = -0.12;
    state.yaw = Math.atan2(-(4 - mike.pos.x), -(0.33 - mike.pos.z));
    const obOut = objSteps(L, '出门', [{ t: '打开后门', done: () => W.doorOpen > 0.5 }, { t: '推上你的车', done: () => !!L.myBike }]);   // R3：原来一句目标写两件事，开了门目标不变
    will.walkTo(2.6, 0.4, 1.1).then(() => will.walkTo(3.7, 0.35, 1.0));
    // 卢卡斯、达斯汀跟在威尔后面，到门口等；门一开先出去，骑车走了（出了画面就收起来）
    lucas.walkTo(2.2, 0.95, 1.1).then(() => lucas.walkTo(3.1, 0.8, 1.0));
    dustin.walkTo(1.9, -0.05, 1.05).then(() => dustin.walkTo(2.9, 0.05, 1.0));
    const doorIt = L.addInteract({ pos: V(3.85, 1, 0.33), r: 1.8, label: '开门', on: () => W.doorOpen < 0.5, use: async () => { au().ev.doorOpen(); await L.tween(0.8, k => { W.doorOpen = k; }); obOut(); } });

    // R2 beat：出门前威尔回头要那颗滚丢的骰子（回收“点数不够 / 没看见点数”，他想知道自己到底输没输）
    L.wait(8.5).then(() => L.sayBg('威尔', '骰子还在沙发底下。明天帮我找出来。我想知道是几点。')).catch(() => {});    await L.until(() => W.doorOpen > 0.9);
    bgChat(L, [['麦克', '明天放学就来找。沙发我跟你一起挪。'], ['达斯汀', '挪沙发叫我。我负责在旁边喊加油。']], 14); // R4 扩充 2 句
    will.walkTo(5.8, 0.6, 1.2).then(() => will.walkTo(6.2, 3.6, 1.1));
    // 卢卡斯、达斯汀出门往北，沿房子东墙绕到后院、从房子背后抄近路回家（和麦克 / 威尔骑车的方向相反），
    //   等不在镜头里了再收起来（原来走到院子正中 x 9.5 就凭空消失，正对着后门的镜头能看见；14 秒的兜底也不管在不在画面里）
    const unseen = a => { const c = api.camera, d = a.head(V()).sub(c.position), l = d.length(); return l > 30 || d.dot(c.getWorldDirection(V())) < 0.45 * l; };
    const leave = (a, pts) => a.walkTo(4.6, a.pos.z * 0.5 + 0.15, 1.3).then(() => a.walkPath(pts, 1.5)).then(() => L.until(() => unseen(a))).then(() => a.show(false)).catch(() => {});
    setTimeout(() => leave(dustin, [[6.0, -2.4], [6.2, -7.2], [1.0, -7.6], [-6.0, -7.8]]), 300);
    setTimeout(() => leave(lucas, [[6.6, -2.1], [6.8, -7.0], [1.5, -7.3], [-6.0, -7.5]]), 700);
    setTimeout(() => { L.sayBg('达斯汀', '明天学校见！别忘了还我那本怪物手册！'); }, 900);
    bgChat(L, [['卢卡斯', '手册明天还。少一页我都知道。'], ['达斯汀', '我就在怪物那页折了个角。就一页。']], 7); // R4 扩充 2 句
    setTimeout(() => { L.sayBg('卢卡斯', '威尔，路上骑快点。'); }, 5000);
    bgChat(L, [['威尔', '知道了。你们也别抄近道。']], 9); // R4 扩充 1 句
    L.addInteract({ pos: () => S.mikeBike.position.clone(), r: 1.9, cone: 1.4, label: '推车', on: () => !L.myBike, use: () => {
      // 车立起来、骑上去
      const b = S.mikeBike; b.rotation.set(0, 0, 0); b.position.set(5.6, 0, 4.4);
      const rig = L.makeBikeRig(b, null, 5.6, 4.4, 0);
      L.mountPlayer(rig); state.yaw = Math.PI; au().ev.keys(0.5); obOut();
    } });
    await L.until(() => !!L.myBike);
    L.clearInteract();
  }
  // ---- 3. 并排骑行（可玩）
  async function phaseRide() {
    bgChat(L, [['达斯汀', '亮度我排第二。差距不大，真的。'], ['卢卡斯', '风这么大，喊了也听不见。']], 3); // R5 扩充 2 句
    L.phase = 'm01-ride';
    if (!L.myBike) { const b = S.mikeBike; b.rotation.set(0, 0, 0); const rig = L.makeBikeRig(b, null, 5.6, 4.4, 0); L.mountPlayer(rig); state.yaw = Math.PI; }
    L.canMove = true;
    au().fade('tv', 0, 1); au().fade('crickets', 0.35, 2); au().fade('wind', 0.08, 2);
    L.objective('陪威尔骑到他熟悉的岔口<br><span style="font-size:12px;color:#9fb0aa">靠右侧路肩骑；他会在路灯下等你</span>');
    L.hint('W 骑 · S 刹 · A/D 拐 · Shift 加速');
    setTimeout(() => L.hint(''), 5000);
    // 威尔的车
    const wb = S.willBike; wb.rotation.set(0, 0, 0);
    const route = polyline([[6.4, 5.5], [6.6, 14.5], [9.5, 19.2], [104, 19.2], [110.6, 17.2], [113.6, 12], [113.8, -48], [114.2, -58], [114.6, -68], [115, -140]]);
    const forkS = route.project(114.2, -58).s, mirkS = route.project(114.6, -68).s;
    const rig = L.makeBikeRig(wb, will, 6.4, 5.5, 0);
    will.mounted = true; will.hold('cycle', { instant: true, loop: true });
    W.willS = 0; W.willState = 'ride';
    const lights = S.streetLights.map(p => route.project(p.x, p.z).s).sort((a, b) => a - b);
    // 测试用：自动通关把骑车当开车处理，沿路线往前 8 m 的点对准方向骑（L.__drv / L.__markT 是 autoplay 认的接口）
    L.__drv = () => { const b = L.myBike; return b && L.mode === 'bike' ? { on: true, x: b.x, z: b.z, yaw: b.yaw } : null; };
    L.__markT = () => { const b = L.myBike; if (!b) return null; const p = route.project(b.x, b.z); const q = route.at(Math.min(route.len, p.s + 8)); return { x: q.x, z: q.z }; };
    rig.ai = (dt, b) => {
      const pb = L.myBike, pp = pb ? route.project(pb.x, pb.z) : { s: 0, d: 99 };
      let vT;
      if (W.willState === 'turn') vT = 3.0;
      else if (W.willState === 'fork') vT = W.willS < forkS ? 1.6 : 0.9;
      else {
        const lead = W.willS - pp.s;
        if (pp.d > 14 || lead > 22) {                   // 麦克走偏 / 落后太多：骑到下一盏路灯下停着等
          const nextL = lights.find(s => s > W.willS + 2) ?? W.willS;
          vT = W.willS < nextL - 1 ? Math.min(3.5, (nextL - W.willS) * 0.9) : 0; W.waiting = vT === 0;
        } else { vT = clamp((pb ? pb.speed : 0) + (pp.s - W.willS + 0.3) * 0.9, 0, 8.5); W.waiting = false; }
        // 刚停下来等的那一下提示一次（原来威尔停在路灯下等，玩家骑偏了不知道他在哪儿）
        if (W.waiting && !W.wasWaiting) L.hintFlash('威尔停在前面的路灯下等你 — 跟着标记骑', 3.2);
        W.wasWaiting = W.waiting;
        if (W.willS > forkS - 14 && pp.s > forkS - 30) W.willState = 'fork';
      }
      b.speed += (vT - b.speed) * Math.min(1, dt * 1.6);
      W.willS = Math.min(route.len, W.willS + b.speed * dt);
      const a = route.at(W.willS);
      // 并排：在路线左侧 1.1 m（东行时是北侧）
      const lat = W.willState === 'ride' ? 1.15 : 0.3, nx = a.dz, nz = -a.dx;
      b.x = a.x + a.dz * lat; b.z = a.z - a.dx * lat;          // 路线左侧
      const ty = Math.atan2(a.dx, a.dz); b.yaw += angWrap(ty - b.yaw) * Math.min(1, dt * 4);
      b.steer = clamp(angWrap(ty - b.yaw) * 3, -1, 1);
      if (b.speed > 0.3) b.mesh.userData.lens.material.emissiveIntensity = 2.6;
    };
    // 台词：出车道 / 路灯下转弯 / 岔口
    //   任务标记：平时标白牌岔口（带距离，GTA 的目的地标记）；麦克骑偏 / 落后太多时改标威尔
    const forkP = route.at(forkS), lostNow = () => { const pb = L.myBike; if (!pb) return false; const pp = route.project(pb.x, pb.z); return pp.d > 10 || W.willS - pp.s > 18; };
    G.set(() => W.willState === 'turn' ? null : lostNow() ? will.head(V()) : V(forkP.x, 0, forkP.z), { near: 5, lift: 0.6, label: () => lostNow() ? '威尔' : '白牌岔口' });
    const say1 = L.until(() => W.willS > 22).then(async () => { await L.say('麦克', '我陪你到门口？'); await L.say('威尔', '两个路口。我连哪块砖会晃都知道。'); });
    await chatSeq(L, [['麦克', '车灯都打开。没灯的跟有灯的走。'], ['卢卡斯', '我的灯最亮。你们跟紧点，别掉队。'], ['威尔', '我跟最后。反光片在，你们看得见。'], ['麦克', '到路口喊一声。谁先拐谁先喊。'], ['达斯汀', '那就按铃。连按三下，准能听见。'], ['威尔', '我铃缠着胶带，按不响的。'], ['麦克', '那你喊。我耳朵灵，听得见。'], ['卢卡斯', '明天别迟到。第一节是科学课。']]); // R5 扩充 8 句
    await chatSeq(L, [['麦克', '那块晃的砖，上次差点把我摔了。'], ['威尔', '靠左骑。它只晃右边。'], ['麦克', '你连砖都记住了，还怕迷路？'], ['威尔', '我不怕迷路。我怕我妈等太久。']]); // R4 扩充 4 句
    //   枫树街东段一百米只有车轮声（原来这一段 15 秒没有一句话）：两个人接着聊刚才那局（不碰主线，只给骑车段一点内容）
    const say2 = say1.then(() => L.until(() => W.willS > 62)).then(async () => {
      await L.say('威尔', '那个怪物……下周你真让它站起来？');
      await L.say('麦克', '城主不剧透。');
      await chatSeq(L, [['威尔', '那它下周还追我吗？'], ['麦克', '看你骰子。带两颗，机会大一点。']]); // R4 扩充 2 句
      await L.say('威尔', '那我下周带两颗骰子。');
      await chatSeq(L, [['麦克', '一颗掷，一颗备用。别都滚丢了。'], ['威尔', '红的那颗，我还是想找回来。'], ['麦克', '找回来你别再掷火球了。太吓人。'], ['威尔', '下次我先上护盾。听达斯汀的。']]); // R4 扩充 4 句
    });
    await L.until(() => W.willS > route.project(110, 17).s);
    L.hintFlash('街角路灯 — 北边林道口那块白牌，就是威尔回家的方向', 4);
    await L.until(() => W.willState === 'fork' && W.willS > forkS - 2);
    // 威尔先减速，确认没车才拐
    await L.wait(1.6);
    W.willState = 'turn';
    L.objective('在路灯下看他拐进林道');
    await L.say('麦克', '明天把棋子还给我！');
    will.overlay('wave_up'); setTimeout(() => will.overlay(null), 1500);
    await L.say('威尔', '看你下周活不活着回来！');
    bgChat(L, [['威尔', '九点零五。到家还来得及。'], ['威尔', '白牌过了。前面就是我家那条路。'], ['威尔', '车铃别响。黄胶带缠着呢。'], ['威尔', '风停了？刚才还有虫子叫的。'], ['威尔', '……那棵树，刚才有这么黑吗？'], ['威尔', '别回头。骑过去就好了。']], 3); // R4 扩充 6 句
    await L.until(() => W.willS > mirkS + 18);
    await say1.catch(() => {}); await say2.catch(() => {});
    L.objective(''); G.set(false);
  }
  // ---- 4. 与麦克视点分离：林道（演出）
  async function phaseWoods() {
    bgChat(L, [['威尔', '路灯又灭了一盏。就剩前面那盏。'], ['达斯汀', '威尔！明天记得带手册！'], ['威尔', '听见了。明天带。'], ['威尔', '我家窗户还亮着。快到了。'], ['威尔', '车链有点响。明天得上油了。']], 3); // R5 扩充 5 句
    L.phase = 'm01-woods';
    const wb = L.bikes.find(b => b.rider === will);
    L.canMove = false;
    // 麦克的车停下（不再显示他）
    if (L.myBike) { L.myBike.speed = 0; }
    mike.show(false); if (L.myBike) L.myBike.mesh.visible = false;
    // 威尔的车灯：一盏聚光灯跟着前叉
    const lamp = new THREE.SpotLight(0xfff0d0, 9, 24, 0.42, 0.5, 1.5); lamp.castShadow = true; lamp.shadow.mapSize.set(512, 512);
    L.scene.add(lamp, lamp.target);
    const lens = wb.mesh.userData.lens;
    let lampFree = null;
    const lampTick = () => {
      if (lampFree) return;
      const p = lens.getWorldPosition(V()); lamp.position.copy(p);
      lamp.target.position.copy(p).add(V(Math.sin(wb.yaw) * 6, -1.4, Math.cos(wb.yaw) * 6));
    };
    const tick = setInterval(lampTick, 16);
    // 路边那段不反光的树干
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 7, 14), new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 1, metalness: 0 }));
    trunk.position.set(117.9, L.S.terrainY(117.9, -122) + 3.4, -122); L.scene.add(trunk);
    // 威尔一个人往北骑
    W.willState = 'solo';
    wb.ai = (dt, b) => { const vT = W.stop ? 0 : 3.2; b.speed += (vT - b.speed) * Math.min(1, dt * (W.stop ? 3.5 : 1.5)); b.x += Math.sin(b.yaw) * b.speed * dt; b.z += Math.cos(b.yaw) * b.speed * dt; b.yaw += angWrap(Math.PI - b.yaw) * Math.min(1, dt * 2); if (will.motion) will.motion.setRate(b.speed / 4); };
    wb.x = 115.2; wb.z = -104; wb.yaw = Math.PI;
    au().fade('crickets', 0.2, 1); au().fade('wind', 0.2, 1.5);
    await L.cine(async () => {
      // 固定远景：车灯一段段照亮路肩
      await L.shot({ pos: V(111.6, 1.3, -96), look: V(116.5, 0.9, -115), mm: 35, dur: 4.2, ap: 0.05 });
      // 车灯碰到那段没有回光的树干；风声停
      await L.shot({ pos: () => V(wb.x - 1.6, 1.1, wb.z + 2.2), look: () => V(wb.x + 0.6, 0.9, wb.z - 4), mm: 32, dur: 1.6 });
      au().fade('wind', 0, 0.3); au().fade('crickets', 0, 0.2); au().ambLevel(0, 0.3);
      W.stop = true; au().ev.gravel(1.4);
      // 车把近景
      await L.shot({ pos: () => V(wb.x + 0.55, 1.05, wb.z + 0.2), look: () => V(wb.x, 0.85, wb.z - 0.6), mm: 40, dur: 1.4, focus: 0.7, ap: 0.8 });
      await L.say('威尔', '谁在那儿？');
      await chatSeq(L, [['威尔', '这段路我骑过很多次了。'], ['威尔', '慢一点。地上有树枝，别轧上。'], ['威尔', '风把叶子吹到路中间了。'], ['威尔', '再过一个弯，就不用怕黑了。'], ['威尔', '没事的。骑过去，就到家了。']]); // R5 扩充 5 句
      // 车灯脱落，光束在地上滚过半圈
      au().ev.bikeFall();
      lampFree = true; clearInterval(tick);
      const p0 = lamp.position.clone(), g0 = L.S.terrainY(p0.x + 0.4, p0.z - 0.6) + 0.06;
      const dummy = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.07, 12), new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: 0.8, roughness: 0.3 })); L.scene.add(dummy);
      lens.material.emissiveIntensity = 0;
      const rollC = V(p0.x + 0.4, g0, p0.z - 0.6);
      const roll = L.tween(1.5, k => {
        const fall = Math.min(1, k * 2.2);
        const pos = V(lerp(p0.x, rollC.x, fall), lerp(p0.y, g0, fall * fall), lerp(p0.z, rollC.z, fall));
        const a = Math.PI * 0.2 + k * Math.PI;                  // 光束扫过半圈
        lamp.position.copy(pos); lamp.target.position.set(pos.x + Math.sin(a) * 5, g0 - 0.1, pos.z + Math.cos(a) * 5);
        dummy.position.copy(pos); dummy.rotation.set(Math.PI / 2, a, 0);
      }, k => 1 - Math.pow(1 - k, 2));
      // 威尔的手从光束前掠过，人不见了；车倒在路肩
      setTimeout(() => { will.show(false); }, 700);
      L.tween(0.6, k => { wb.tilt = k * 1.35; }).catch(() => {});
      await L.shot({ pos: () => V(rollC.x - 1.4, g0 + 0.35, rollC.z + 1.6), look: () => V(rollC.x + 0.8, g0, rollC.z - 1.2), mm: 35, dur: 2.6, focus: 1.8, ap: 0.5 });
      await roll;
      wb.ai = null; wb.speed = 0;
      // 镜头停在车灯照亮的碎石上；远处白牌重新入画
      await L.shot({ pos: () => V(rollC.x + 0.4, g0 + 0.25, rollC.z - 1.2), look: V(T.signX, 2, T.forkZ), mm: 50, dur: 3.4, focus: 1.2, focus2: 45, ap: 0.6, ap2: 0.3 });
    });
    L.fade(true, 900); await L.wait(1.1);
  }

  L.start(api.from || 'table');
  return L;
}

// =====================================================================
//  m02 · 最后一通电话
// =====================================================================
function levelM02(api) {
  let L, G = null, cordTick = null;
  const W = { knocked: false, door: 0, sawBag: false, mapped: false };
  const cfg = {
    audio: { levels: 'act1' },   // R3：第一章电平校准（prologue-audio.js LEVELS.act1）
    id: 'm02', colors: COLORS, build: r => buildByers(r), expoIn: 1.05, expoOut: 2.2, camIn: 1.8, voice: playVoice,
    amb: { in: 'indoor', out: 'outdoor' }, stepMat: () => 'wood', voicePrime: ['不在你们那儿。好。好，谢谢。他要是过去了——几点都行，给我打电话。'],
    setup(cp) {
      L.au().ambLevel(1, 0.05); L.au().phoneLine(false);   // R2：重开检查点时把“全静”/电话线路底噪复位
      W.door = 0; L.S.frontDoor.rotation.y = 0; if (G) G.set(undefined);
      // 乔伊斯背靠电话那面墙站、脸朝屋里（yaw π）：听筒拿在耳边、电话线拉到墙上；原来她面朝墙（-π/2），镜头怎么摆都只有后脑勺
      mike.place(4.5, 9.4, Math.PI); joyce.place(5.75, 4.85, Math.PI); joyce.hold('radio', { instant: true, loop: true });   // 玩家到门口之前她就在打电话，不要镜头里一帧切进去
      phoneHome(L.S.receiver);   // 重来时听筒先挂回去（开场 porch() 里黑场时再拿到她耳边）
      L.dynSolids = () => W.door < 0.4 ? [[4.0, 5.85, 5.05, 6.2]] : [];
      api.state.yaw = 0; api.state.pitch = -0.08;
    },
    async run(cp) {
      await porch(); await kitchen(); await call(); await report();
      L.finish({ next: 'm03' });
    },
    update(dt) {
      L.S.frontDoor.rotation.y = -W.door * 1.5;
      if (G) G.tick(); if (cordTick) cordTick();
      if (L.S.nightLight) L.S.nightLight.material.emissiveIntensity = W.flick ? (Math.random() < 0.5 ? 0.2 : 2) : 2;
    },
    debug: () => ({ W }),
  };
  L = createLevel(api, cfg); addCss(L); faceTalkers(L); G = guide(L, api);
  const { state } = api, S = L.S, au = L.au;
  const mike = L.actor('mike', { player: true, armDamp: 0.45, name: '麦克' });
  const joyce = L.actor('joyce', { name: '乔伊斯' });
  cordTick = phoneCord(L, S);
  L.setPlayer(mike); L.speakers = { '麦克': mike, '乔伊斯': joyce };
  const head = a => () => a.head(V());
  const off = (a, x, y, z) => () => a.head(V()).add(V(x, y, z));

  async function porch() {
    bgChat(L, [['乔伊斯', '车道上没有车轮印。没有，新的没有。'], ['乔伊斯', '台阶下那双鞋，是他的旧鞋。旧的。']], 3); // R5 扩充 2 句
    L.phase = 'm02-1';
    au().fade('crickets', 0.25, 2);
    L.fade(true, 0); await L.lmReady; await L.waitCap(0.3);
    // 黑场里把听筒放到乔伊斯耳边、手握上（这时“拿电话”的姿势已经播了几帧，挑得出是哪只手抬着）
    phoneUp(L, joyce, S.receiver, { instant: true });
    L.fade(false, 1400);
    L.card('第一幕 · 失踪', '最后一通电话', '拜尔斯家 · 11 月 6 日 21:15');
    setTimeout(() => L.cardOff(), 3800);
    L.canMove = true; L.camMode = 'tp';
    L.objective('敲门 — 屋里的灯亮着');
    L.addInteract({ pos: V(4.5, 1, 6.2), r: 1.7, label: '敲门', on: () => !W.knocked, use: async () => { W.knocked = true; L.canMove = false; mike.face(4.5, 5.0); await L.wait(0.25); mike.play('knock'); await L.wait(0.45); au().ev.knock(); await L.wait(1.6); } });
    await L.until(() => W.knocked);
    L.clearInteract(); L.objective('');
    await L.cine(async () => {
      // 透过门上的玻璃：乔伊斯夹着话筒，食指在电话簿上来回走
      // 乔伊斯夹着话筒说话：从电话那面墙边斜着拍她的 3/4 脸（原来机位在她背后，说话的人只拍到后脑勺）
      await L.shot({ pos: V(5.42, 1.62, 4.12), look: head(joyce), mm: 45, dur: 0.2, ap: 0.6 });
      await chatSeq(L, [['乔伊斯（对电话）', '对，我是威尔他妈。九点以后，他有没有去你家敲门？'], ['乔伊斯（对电话）', '没去？好。你先别挂，问问你家孩子，他今晚提过要去哪吗？'], ['乔伊斯（对电话）', '他书包还在家。鞋也在。不是先回来又出去的。'], ['乔伊斯（对电话）', '拜托你看一眼车库。他躲雨的时候，会把车靠在门边。'], ['乔伊斯（对电话）', '不用叫醒他。真的不用。我就是……我再打下一家。']]); // R4 扩充 5 句
      await chatSeq(L, [['乔伊斯', '门廊灯亮着呢。亮着，他就找得到。'], ['麦克', '我在门口站着呢，您喊一声我就进屋。'], ['乔伊斯', '栏杆上是露水。露水，他摸了会擦手。'], ['麦克', '风把信箱盖吹响了，不是车铃，真的不是。'], ['麦克', '要不我绕到屋后看看？窗户那一圈我熟。'], ['乔伊斯', '别绕。别绕。电话响了屋里听不见。']]); // R5 扩充 6 句
      await L.say('乔伊斯（对电话）', '不在你们那儿。好。好，谢谢。他要是过去了——几点都行，给我打电话。');
      await chatSeq(L, [['乔伊斯（对电话）', '等等，我家号码你有吗？墙上这台，别打错了。']]); // R4 扩充 1 句
      await phoneDown(L, S.receiver); au().ev.phonePick(); joyce.release();
      joyce.walkTo(4.5, 5.3, 1.3);
      await L.wait(1.1);
      joyce.face(4.5, 6.4); joyce.play('opendoor'); await L.wait(0.5);
      au().ev.doorOpen(); await L.tween(0.8, k => { W.door = k; });
      joyce.face(4.5, 12);
      // 谁说话拍谁（原来两句都是从麦克背后拍乔伊斯、再从乔伊斯背后拍麦克，说话的人在画面里只有后脑勺）
      await L.shot(ots2(L, joyce, mike, { side: 0.3 }));
      await L.say('麦克', '威尔还没到家？你电话里找的就是他？');
      await L.shot(ots2(L, mike, joyce, { side: -0.3, mm: 55 }));
      await L.say('乔伊斯', '他答应九点零五前进门。钥匙他带着。');
    });
    joyce.walkTo(6.8, 3.4, 1.2).then(() => joyce.face(7.0, 3.9));
  }
  async function kitchen() {
    bgChat(L, [['乔伊斯', '盘子摆了三副。三副，他那副没动。'], ['乔伊斯', '围裙口袋里是购物单。牛奶，鸡蛋，还没买。'], ['乔伊斯', '抽屉里的手电，电池是新的。新的，我换的。'], ['乔伊斯', '面包还剩半条。半条，够他吃夜宵。']], 3); // R5 扩充 4 句
  bgChat(L, [['乔伊斯', '饭还在锅里。九点零五，现在几点了？我表停了吗？'], ['乔伊斯', '他外套呢？挂钩空着。冷成这样，他就穿那件薄的？'], ['乔伊斯', '水杯洗好了，摆着。他回来要喝水，我都倒好了，凉了。'], ['麦克', '厨房灯一直开着。她连晚饭都没动，盘子还是干的。'], ['乔伊斯', '别碰那盘子。那是他的。他回来还要吃的，别收。']], 2); // R4 扩充 5 句
  bgChat(L, [['乔伊斯', '书包在，作业本也在。他回来第一件事，就是把书包扔那儿。']], 26); // R4 扩充 1 句
    L.phase = 'm02-2';
    L.canMove = true; L.camMode = 'tp'; L.ply.camCur = null;
    // 两件事分开列（原来目标只写“看看厨房”，书包那一下可做可不做，很多人直接去翻路线图，漏掉“他没回来过”这条线索）
    const ob = objSteps(L, '进屋看看', [{ t: '门后威尔的书包', done: () => W.sawBag }, { t: '餐桌上电话簿里的送货路线图', done: () => W.mapped }]);
    L.addInteract({ pos: V(3.4, 1.4, 5.7), r: 1.8, label: '威尔的书包', on: () => !W.sawBag, use: async () => {
      W.sawBag = true; ob(); L.canMove = false; mike.face(3.4, 5.9); await L.wait(0.2);
      // 手伸过去掀一下书包盖、捏一下鞋垫边（原来播的是弯腰捡地上东西的动作，书包挂在 1.4 m 高的门后）
      const bp = () => V(3.4, 1.46, 5.84);
      const h = mike.reach('auto', bp, { dur: 0.4, lean: 0.25, aim: () => V(3.4, 1.42, 5.95), grip: 0.55 });
      au().ev.papers(); await L.wait(0.9);
      if (h) mike.reach(h, null, { dur: 0.45 });
      L.sayBg('', '门后挂着书包。鞋垫是干的。');
      L.canMove = true;
    } });
    L.addInteract({ pos: () => S.routeMap.getWorldPosition(V()), r: 1.8, label: () => W.sawBag ? '电话簿里的送货路线图' : '电话簿里的送货路线图（乔伊斯：先看看他的书包）', on: () => !W.mapped && (W.sawBag || !W.mapNag), use: () => {
      if (!W.sawBag) { W.mapNag = true; L.sayBg('乔伊斯', '门后。你看看，他书包还在不在。'); return; }
      W.mapped = 'open';
    } });
    await L.until(() => W.mapped === 'open');
    L.clearInteract(); L.canMove = false; L.objective('');
    // 描路线：从惠勒家开始，沿实际骑过的路描到威尔拐弯的那个路口
    const correct = ['W', 'S1', 'S2', 'C', 'N1', 'F'];
    await mapTask(L, {
      title: '送货路线图 · 沿你们骑过的路描到威尔拐弯的路口', start: 'W', solve: ['S1', 'S2', 'C', 'N1', 'F'], prompt: '点路口，一段一段描。',
      onPick: (p, m) => {
        if (!p.node) return;
        const next = correct[m.chosen.length];
        if (p.node === next) { m.chosen.push(p.node); au().ev.papers(); if (p.node === 'F') { m.msg('麦克：我就跟到白牌。他在这儿拐的，往北。'); setTimeout(async () => { m.trace([[168, -232], [120, -180], [115, -115]]); m.msg('乔伊斯的手指从家往回走，停在林道中间。'); await new Promise(r => setTimeout(r, 2400)); m.close(); }, 1200); } }
        else if (m.chosen.includes(p.node)) { }
        else { m.msg(p.node === 'R1' || p.node === 'R2' || p.node === 'SC' ? '乔伊斯：不对，那是住宅区的支路。你们是顺着大街往东骑的。' : p.node === 'BY' || p.node === 'M1' || p.node === 'M2' ? '乔伊斯：你没跟到那里。先描你亲眼看见的那段。' : '乔伊斯：从你家出来，往东。一个路口一个路口来。'); }
      },
    });
    W.mapped = true;
    await L.cine(async () => {
      await L.shot({ pos: V(6.0, 1.7, 2.9), look: () => S.routeMap.getWorldPosition(V()), mm: 40, dur: 0.1, ap: 0.6 });
      await L.say('麦克', '我就跟到白牌。他在这儿拐的，往北。后面没人跟着，我回头看了。');
      await chatSeq(L, [['乔伊斯', '水壶烧开了。水壶，烧第二遍了。'], ['麦克', '您先坐下吧，水我来倒，手别抖，杯子给我。'], ['乔伊斯', '冰箱门没关严。没关严，他总忘。'], ['麦克', '桌上这张纸是他画的吗？画的是咱这条街？'], ['乔伊斯', '他画完要贴冰箱上。贴这儿，磁铁压着。'], ['乔伊斯', '汤在灶上。汤凉了，热一热就能吃。'], ['麦克', '我把椅子拉开点，您走来走去容易撞着。'], ['乔伊斯', '杯子洗了。洗了，他回来用这个。'], ['麦克', '钟是不是慢了？我表上都快九点半了，不对吧？'], ['乔伊斯', '钟没慢。钟没慢，是他慢了。'], ['麦克', '您吃一口吧，就一口，垫一下，不然站不住。'], ['乔伊斯', '我不饿。我不饿，胃里堵着呢。']]); // R5 扩充 12 句
      await L.shot(ots2(L, mike, joyce, { side: 0.34 }));
      await L.say('乔伊斯', '从那儿骑回家，六分钟。六分钟。他没骑完。');
      await chatSeq(L, [['麦克', '六分钟是平常骑。风大，他可能推着车走，那就慢多了。'], ['乔伊斯', '推车？为什么推车？车坏了他会敲人家的门。会的。'], ['麦克', '他怕黑又怕麻烦人，说不定躲在白牌那边，等风小一点。'], ['乔伊斯', '风还没停，麦克。等到什么时候？他等什么？']]); // R4 扩充 4 句
      await L.shot(ots2(L, joyce, mike, { side: -0.34 }));
      await L.say('麦克', '我可以现在骑回去看看。');
      await chatSeq(L, [['麦克', '我骑得快，来回十分钟，沿路喊他，你在家等电话，两边都有人。'], ['乔伊斯', '不行。一个没回来，我不能再放一个出去。不行。']]); // R4 扩充 2 句
      await L.shot(ots2(L, mike, joyce, { side: 0.34 }));
      await L.say('乔伊斯', '先打电话。你刚才说的，一个字别改，再说一遍。');
    });
  }
  async function call() {
    bgChat(L, [['乔伊斯（对电话）', '号码我拨错了？拨错了？对不起，对不起。'], ['乔伊斯', '话筒还热着。热着，是我握太久了。']], 3); // R5 扩充 2 句
    L.phase = 'm02-3';
    joyce.walkTo(5.75, 4.85, 1.3).then(() => joyce.faceYaw(-Math.PI / 2));
    mike.walkTo(6.3, 4.5, 1.2);
    await L.wait(1.2);
    await L.cine(async () => {
      au().ev.phoneRing(1);
      await L.shot({ pos: V(6.6, 1.45, 3.6), look: () => joyce.head(V()).add(V(-0.3, 0, 0.3)), mm: 45, dur: 1.6, ap: 0.6 });
      au().fade('crickets', 0.05, 0.5); au().ev.phonePick(); au().phoneLine(true); joyce.hold('radio', { loop: true, fade: 0.6 });
      await phoneUp(L, joyce, S.receiver, { delay: 0.15 });
      // 接起来对着电话说：从电话那面墙边拍她的侧脸（原来还是响铃那个机位，麦克走到跟前以后他的后脑勺挡掉她半张脸）。
      //   这句是对电话那头的威尔说的，标成“对电话”，她不转身去看麦克
      await L.shot({ pos: V(5.42, 1.62, 4.12), look: head(joyce), mm: 45, dur: 0.1, ap: 0.6 });
      await L.say('乔伊斯（对电话）', '威尔？你先别挂。你在哪儿？');
      await chatSeq(L, [['乔伊斯（对电话）', '是我，乔伊斯。他去你家了吗？就今晚。'], ['乔伊斯（对电话）', '没去？好。好，你再想想，窗外看见没？'], ['乔伊斯（对电话）', '他书包没带走。没带走，他不会留宿的。'], ['麦克', '下一个打谁家？我记着号码呢，我来拨也行。'], ['乔伊斯（对电话）', '占线。占线……我等，我守着等。'], ['乔伊斯', '刚才那通，喘气声贴着话筒。贴着。'], ['麦克', '是急喘还是慢喘？您学一下，我听听像不像他。'], ['乔伊斯', '学不来。学不来，那气一截一截的。'], ['乔伊斯（对电话）', '喂？喂，我不挂。你敲一下也行。'], ['麦克', '线路有杂音，滋滋的，像风吹电线那种。'], ['乔伊斯（对电话）', '你要是他，就喘两下。两下，我就懂。']]); // R5 扩充 11 句
      au().ev.breath(); await L.wait(1.2); au().ev.static_(0.8); au().ev.tap(0.2); await L.wait(0.3); au().ev.tap(0.15);
      W.flick = true; setTimeout(() => { W.flick = false; }, 900); mike.play('fear');
      await L.shot({ pos: V(4.6, 0.7, 4.2), look: () => S.nightLight.position, mm: 50, dur: 1.2, ap: 1.0 });
      mike.face(joyce.pos.x, joyce.pos.z);   // 被吓了一下之后转过来问她（原来一直背对着乔伊斯说话）
      await L.shot(ots2(L, joyce, mike, { side: 0.36 }));
      await L.say('麦克', '他说话了吗？');
      await L.wait(1.6);
      // 乔伊斯拿着听筒转过来对麦克说（faceTalkers）；等她转过来再切
      joyce.face(mike.pos.x, mike.pos.z); await L.wait(0.5);
      await L.shot(ots2(L, mike, joyce, { side: -0.36, mm: 70 }));   // R3：峰值句收近景 55→70 mm（ots2 按焦距自动加大偏移避让前景）
      await L.say('乔伊斯', '……有人在喘气。', 0.6);
      await chatSeq(L, [['麦克', '喘气？是跑的喘，还是……你听清了吗？打回去，打回去！'], ['乔伊斯（对电话）', '威尔，妈妈在。你不用说话，敲一下也行，敲一下。'], ['麦克', '灯刚才闪了。你看见没？不是我看错，夜灯闪了两下。'], ['乔伊斯', '我听见的是喘气。不是风。风不会停一下，再喘。']]); // R4 扩充 4 句
      // R2 beat：线上那两下 tap 不是杂音——回收 m01 的“两短一长”，只有两短、没有那一长
      await L.wait(0.8);
      await L.shot(ots2(L, joyce, mike, { side: 0.36 }));
      await L.say('麦克', '刚才电话里……是不是有人敲了两下？');
      await chatSeq(L, [['麦克', '两下。我们约好的暗号是两短一长。他只敲了两下，第三下呢？'], ['乔伊斯', '别说了。先报警。现在就报，趁那声音还在我耳朵里。']]); // R4 扩充 2 句
      au().phoneLine(false);
    });
    mike.release();
  }
  async function report() {
    L.phase = 'm02-4';
    await L.cine(async () => {
      await L.shot({ pos: V(6.9, 1.2, 5.3), look: () => joyce.head(V()).lerp(mike.head(V()), 0.5), mm: 35, dur: 0.1, ap: 0.4 });
      joyce.hold('radio', { instant: true, loop: true });
      await L.say('乔伊斯', '我是乔伊斯·拜尔斯。我儿子没回家。他骑车，走的北边林道。');
      await chatSeq(L, [['乔伊斯（对电话）', '我要报案。不是吵架，他没跟我吵。'], ['警局接线员（电话）', '先说姓名年龄，我这边记着，您慢点说。'], ['乔伊斯（对电话）', '十二岁。十二岁，个子到我肩膀这儿。'], ['警局接线员（电话）', '最后一次见他，是几点，在什么地方？'], ['麦克（接话筒）', '九点左右，我家门口，他骑车走的，我送的。'], ['警局接线员（电话）', '穿什么？颜色说清楚，越细越好。'], ['乔伊斯（对电话）', '外套是格子的。格子，袖口磨破了。'], ['麦克（接话筒）', '鞋带一长一短，他老踩，我提醒过他好几次。'], ['警局接线员（电话）', '会不会去同学家了？先挨个问问？'], ['乔伊斯（对电话）', '问过了。都问过了，电话都打热了。'], ['警局接线员（电话）', '我登记上。巡逻车往林道那边转一圈。'], ['乔伊斯（对电话）', '转一圈不够。不够，那条路那么长。'], ['麦克（接话筒）', '我带路行吗？我知道他拐弯那个位置，闭眼都行。']]); // R5 扩充 13 句
      await chatSeq(L, [['警局接线员（电话）', '拜尔斯太太，慢慢说。孩子全名、年龄，最后有人看见是几点？'], ['乔伊斯（对电话）', '威尔·拜尔斯，十二岁。九点，岔口。九点零五该进门，没进。'], ['警局接线员（电话）', '他身上有什么好认的？外套颜色、车子颜色，随便一样。']]); // R4 扩充 3 句
      // 乔伊斯把听筒递到麦克耳边（原来两个人各自做抬手动作，听筒一直挂在墙上）
      mike.face(joyce.pos.x, joyce.pos.z); mike.hold('radio', { loop: true, fade: 0.6 });
      L.wait(0.25).then(() => joyce.release()).catch(() => {});
      await phoneUp(L, mike, S.receiver, { delay: 0.2 });
      await L.shot(ots2(L, joyce, mike, { side: 0.36, ap: 0.6 }));   // 按两人位置算的过肩（原来贴着乔伊斯的后脑勺，半个画面是她的头）。R3：side -0.36→+0.36，和前一个全景机位、上一场 call() 同一对人的过肩同在一侧（原来跳轴）
      await L.say('麦克（接话筒）', '是他自己往北拐的。我最后看见的，是他车后那块红反光片。');
      await chatSeq(L, [['麦克（接话筒）', '车是旧的，铃上缠黄胶带，后轮有点歪，骑起来会咯噔响。'], ['警局接线员（电话）', '你们别再出去找了。把路线图带来，谁最后看见他，谁一起来。']]); // R4 扩充 2 句
      au().ev.radio();
      await L.say('警局接线员（电话）', '我叫警长出来。带上你们刚刚看的图，他当面问。');
      await chatSeq(L, [['乔伊斯（对电话）', '我带图。我马上来。电话别占线太久，万一他打回来——']]); // R4 扩充 1 句
      // 听筒还给乔伊斯、她挂回墙上
      joyce.hold('radio', { loop: true, fade: 0.5 });
      await phoneUp(L, joyce, S.receiver, { delay: 0.15, dur: 0.45 });
      mike.release();
      await phoneDown(L, S.receiver); au().ev.phonePick(); joyce.release();
    });
    L.canMove = true; L.camMode = 'tp'; L.ply.camCur = null;
    L.objective('跟乔伊斯出门 — 门廊灯留着，威尔回来能认路');
    L.__markT = () => V(4.5, 0, 7.4);
    joyce.walkTo(4.5, 5.2, 1.2).then(() => joyce.walkTo(4.5, 7.3, 1.2));
    await L.until(() => mike.pos.z > 6.6); L.__markT = null;
    await L.cine(async () => {
      await L.shot({ pos: V(5.8, 1.3, 8.6), look: V(4.5, 1.2, 6), mm: 35, dur: 1.4 });
      await L.tween(1.0, k => { W.door = 1 - k * 0.5; });
    });
    L.fade(true, 700); await L.wait(0.8);
  }
  L.start(api.from);
  return L;
}

// =====================================================================
//  m03 · 警长
// =====================================================================
function levelM03(api) {
  let L, G = null;
  const W = { mapped: false, checked: false, coat: false, torch: false, carDoor: 0, out: false };
  const cfg = {
    audio: { levels: 'act1' },   // R3：第一章电平校准（prologue-audio.js LEVELS.act1）
    id: 'm03', colors: COLORS, build: r => buildStation(r), expoIn: 1.35,   /* 录制修复：原 1.0，警局室内录制后段近全黑（m01 牌桌 1.55 正常），后期曝光提一档，不动烘焙 */ expoOut: 2.2, camIn: 2.0, walkSpeed: 1.6, voice: playVoice,
    amb: { in: 'indoor', out: 'rain' }, stepMat: (p, out) => out ? 'wet' : (p.x > 12 ? 'concrete' : 'tile'), voicePrime: ['从转弯说。你是亲眼看见他拐进去，还是他说他要拐？'],   // 车库（x > 12）是水泥地，办公区是地砖
    setup() {
      // 霍普站到桌子后沿（原来离桌边 0.6 m，伸手够不到桌上的咖啡杯）；咖啡杯摆在他这一侧
      hopper.place(3.0, 2.95, Math.PI); mike.place(3.0, 1.35, 0); mike.hold('sit', { instant: true });
      S.coffee.position.set(3.3, 0.835, 2.38);
      joyce.place(3.7, 1.25, -0.4); deputy.place(10.8, 6.2, Math.PI);
      api.state.yaw = 0; api.state.pitch = -0.15;
    },
    async run() { await interview(); await mapping(); await ledger(); await garage(); L.finish({ next: 'm04' }); },
    update(dt) {
      L.S.update(dt, api.camera.position);
      if (G) G.tick();
      const c = L.S.car.userData; c.door.rotation.y = (c.doorSign || -1) * W.carDoor * 1.1;
      if (W.out) { c.redM.emissiveIntensity = (Math.sin(L.t * 9) > 0 ? 3 : 0.2); c.bluM.emissiveIntensity = (Math.sin(L.t * 9) > 0 ? 0.2 : 3); }
    },
    debug: () => ({ W }),
  };
  L = createLevel(api, cfg); addCss(L); faceTalkers(L); G = guide(L, api);
  const { state } = api, S = L.S, au = L.au;
  const hopper = L.actor('hopper', { player: true, name: '霍普' });
  const mike = L.actor('mike', { armDamp: 0.45, name: '麦克' });
  const joyce = L.actor('joyce', { name: '乔伊斯' });
  const deputy = L.actor('claudia', { name: '值班副手' });
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '麦克': mike, '乔伊斯': joyce, '值班副手': deputy };
  const head = a => () => a.head(V());
  const off = (a, x, y, z) => () => a.head(V()).add(V(x, y, z));
  // 双手撑到桌面上（rect = [x0, z0, x1, z1]，桌面高 y）；离桌边超过 0.75 m 就不做（够不着的动作比不做更难看）。返回放开的函数
  const handsOnTable = (rect, y) => {
    const p = hopper.pos, cx = clamp(p.x, rect[0] + 0.1, rect[2] - 0.1), cz = clamp(p.z, rect[1] + 0.08, rect[3] - 0.08);
    if (Math.hypot(cx - p.x, cz - p.z) > 0.75) return () => {};
    const dir = V(cx - p.x, 0, cz - p.z).normalize(), r = V(-dir.z, 0, dir.x), c = V(cx, y + 0.06, cz).addScaledVector(dir, 0.05);
    const o = { dur: 0.45, lean: 0.45, keepRot: 0.3 };
    o.grip = 0.12;   // 手掌按在桌上：手指微微弯（原来是完全张开的平板）
    const s1 = hopper.reach('auto', c.clone().addScaledVector(r, 0.22), o);
    const s2 = s1 ? hopper.reach(s1 === 'L' ? 'R' : 'L', c.clone().addScaledVector(r, -0.22), o) : false;
    return () => { if (s1) hopper.reach(s1, null, { dur: 0.5 }); if (s2) hopper.reach(s2, null, { dur: 0.5 }); };
  };

  async function interview() {
    bgChat(L, [['值班副手', '孩子带点钱，未必是计划好的。'], ['值班副手', '灯松了，路上看不清也正常。']], 3); // R5 扩充 2 句
    L.phase = 'm03-1';
    au().fade('rain', 0.35, 2); au().fade('hum', 0.25, 2);
    L.fade(true, 0); await L.lmReady; await L.waitCap(0.3); L.fade(false, 1400);
    await L.cine(async () => {
      L.card('第一幕 · 失踪', '警长', '霍金斯警局 · 11 月 6 日 21:35');
      // 录制修复：原机位和上一版都在霍普办公室隔墙 [0, 3.59, 3.75, 3.71] 外（大厅侧），look 穿墙 → 满屏百叶 / 黑墙（m03b meanL 6.5）。
      //   机位移进办公室（x 0–4.74、z < 3.59），避开桌 [2.2,1.8,3.8,2.6]、柜 [0.05,0.05,0.57,0.67]；起点同时框住桌 / 麦克 / 乔伊斯 / 霍普，推到霍普的头。时长 / mm 不变
      await L.shot({ pos: V(0.7, 1.7, 3.25), pos2: V(1.5, 1.55, 3.15), look: V(2.8, 1.1, 2.2), look2: head(hopper), mm: 35, dur: 3.6, ap: 0.3 });
      L.cardOff();
      // 挪开咖啡杯（霍普伸手推开）
      //   给这只手一个近景：桌子侧面、杯子和霍普的手都在画面里（原来这时还停在开场的远景上，屋里一片黑，看不见推杯子）
      //   机位在桌子西侧偏高、50 mm，避开杯子后面那盏台灯（3.6, 1.2, 2.45；第一版机位在台灯旁边，整个画面是灯罩的光）
      await L.shot({ pos: V(2.5, 1.55, 1.75), look: V(3.4, 0.86, 2.15), mm: 50, dur: 0.1, ap: 0.5 });
      //   手扶着杯子推过去（原来是挥手动作，杯子自己滑走）；抓握点落在杯身靠他这一侧（grasp），手指包住杯子
      const ch = hopper.reach('auto', () => { const p = S.coffee.getWorldPosition(V()); const d = V(hopper.pos.x - p.x, 0, hopper.pos.z - p.z).normalize(); return p.addScaledVector(d, 0.022).add(V(0, 0.01, 0)); }, { dur: 0.35, lean: 0.5, aim: () => S.coffee.getWorldPosition(V()).add(V(0, 0.0, 0)), grip: 0.5, grasp: true });
      await L.wait(0.35);
      await L.tween(0.6, k => { S.coffee.position.x = lerp(3.3, 3.62, k); });
      hopper.reach(ch, null, { dur: 0.45 });
      await L.shot({ pos: off(mike, -0.4, 0.1, -0.6), look: head(hopper), mm: 50, dur: 0.1, ap: 0.5 });   // R3：x +0.4→-0.4，和反打 ots2(hopper, mike, side -0.42) 同在 x<3 一侧（原来分处麦克—霍普连线两侧，跳轴）
      await L.say('霍普', '从转弯说。你是亲眼看见他拐进去，还是他说他要拐？');
      await chatSeq(L, [['霍普', '坐下。先说时间，再说人。'], ['麦克', '我看表了。八点五十七，他出门。'], ['霍普', '谁先提回家的？他，还是你妈？'], ['麦克', '我妈喊的。他自己收的书包。'], ['乔伊斯', '他出门前没吵架。至少没跟我吵。'], ['霍普', '他带钱了吗？零钱也算。'], ['乔伊斯', '口袋里大概有几毛。他不乱花。'], ['霍普', '他怕黑吗？说实话，别替他撑。'], ['麦克', '他不怕黑。他怕迷路。'], ['霍普', '车灯亮不亮？你亲眼见过？'], ['麦克', '亮。就是一颠一颠的。'], ['乔伊斯', '他要是摔了，会先喊人。他会喊的。']]); // R5 扩充 12 句
      await chatSeq(L, [['霍普', '时间。别说大概，你看表了没有？看的是谁家的表？'], ['麦克', '我没看表！散场的时候电视在报时，九点差一点，我发誓。'], ['霍普', '发誓没用。顺序有用。谁先走，谁后走，一个一个说。'], ['麦克', '卢卡斯先，达斯汀第二，威尔跟我一段，到白牌他才拐，就这样！']]); // R4 扩充 4 句
      // 霍普站着、麦克坐着：机位从霍普肩膀外侧低一点看下去（原来贴着霍普的背，他的肩膀占了半个画面）
      await L.shot(ots2(L, hopper, mike, { side: -0.42, up: -0.12, mm: 55 }));
      await L.say('麦克', '亲眼看见的！他过了白牌才踩，踩得特别快。他说要赶在九点零五前到家。');
      await chatSeq(L, [['霍普', '他踩得快，是赶时间，还是后面有什么追他？'], ['麦克', '没东西追他！路上就我们，连车都没有，我回头看过三次了！']]); // R4 扩充 2 句
      await L.shot(ots2(L, hopper, joyce, { side: 0.4, up: 0.08 }));
      await L.say('乔伊斯', '门一直没开过。他没打过电话。没给谁打过。');
      await L.shot(ots2(L, joyce, hopper, { side: -0.4, ap: 0.5 }));   // R3：原来 off(joyce,-0.4,0,-0.5) 落在乔伊斯—霍普连线另一侧（和上一句 ots2(hopper, joyce, +0.4) 跳轴），换成同场 ledger 已用的反打
      await L.say('霍普', '那句写“没有已知通话”。先把说得准的写准。');
    });
  }
  async function mapping() {
    bgChat(L, [['值班副手', '半夜敲门，人家先看猫眼。'], ['值班副手', '划掉也留个记号，明早再核。']], 3); // R5 扩充 2 句
  bgChat(L, [['霍普', '图拿过来。口说的路不算，手指落在哪儿，才算哪儿。'], ['麦克', '白牌在这儿，县道北头，牌子歪的，字掉了一半，就是这儿。'], ['值班副手', '这段林道地图上没画全，雨天有两处积水，车骑不过去的。'], ['霍普', '骑不过去就推。把积水那两处也圈上，别漏。'], ['麦克', '他不会走沟那边的，沟沿全是烂泥，他新鞋，舍不得踩。'], ['霍普', '新鞋也记上。找人就找这种小事，鞋印不会撒谎。']], 2); // R4 扩充 6 句
    L.phase = 'm03-2';
    L.canMove = true; L.camMode = 'tp'; L.ply.camCur = null;
    L.objective('去大桌那边，把口供标到地图上');
    deputy.walkTo(8.4, 5.0, 1.2).then(() => deputy.face(7.6, 3.8));
    // 俯身看地图：双手撑在大桌上（原来播的是蹲下搜地面的动作，脚陷进地里、头折下去）
    let letGo = () => {};
    L.addInteract({ pos: V(7.6, 1, 3.8), r: 2.0, cone: 1.5, label: '地图', on: () => !W.mapped, use: async () => { hopper.face(7.6, 3.8); await L.wait(0.25); letGo = handsOnTable([6.5, 3.05, 8.7, 4.55], 0.911); await L.wait(0.7); W.mapped = 'open'; } });
    await L.until(() => W.mapped === 'open');
    L.clearInteract(); L.canMove = false; L.objective('');
    const route = ['F', 'M1', 'M2', 'BY'];
    let stage = 0;
    await mapTask(L, {
      title: '霍金斯 · 口供落图', start: null, solve: ['F', 'M1', 'M2', 'BY', 'zone:town', 'zone:ditch'], ink: '#1a3a8a', prompt: '先标岔口（白牌）。',
      zones: [
        { id: 'town', label: '居民区', poly: [[-40, -8], [120, -8], [120, 58], [-40, 58]] },
        { id: 'ditch', label: '林道外侧沟沿', poly: [[118, -64], [128, -64], [128, -200], [118, -200]] },
      ],
      onPick: (p, m) => {
        if (stage === 0) { if (p.node === 'F') { m.chosen.push('F'); m.marks.push({ id: 'F', text: '岔口' }); stage = 1; m.msg('把路向线沿林道往北推。'); au().ev.papers(); } else m.msg('麦克：不是那儿。白牌在县道北头。'); return; }
        if (stage === 1) { const nx = route[m.chosen.length]; if (p.node === nx) { m.chosen.push(nx); au().ev.drag(); if (nx === 'BY') { m.marks.push({ id: 'BY', text: '未到达', col: '#8a1a1a' }); stage = 2; m.zonesFirst = true; m.msg('分派：点居民区交给副手，点林道外侧沟沿留给你自己。'); } } else if (p.node) m.msg('沿着米尔克伍德林道往北，一段一段推。'); return; }
        if (stage === 2 && p.zone) {
          if (p.zone.id === 'town' && !m.zonesDone.town) { m.zonesDone.town = '副手一队'; au().ev.papers(); }
          if (p.zone.id === 'ditch' && !m.zonesDone.ditch) { m.zonesDone.ditch = '霍普'; au().ev.papers(); }
          if (m.zonesDone.town && m.zonesDone.ditch) { stage = 3; m.msg('值班副手把两个方向写上板，撕下一联。'); setTimeout(() => m.close(), 1500); }
        }
      },
    });
    W.mapped = true;
    letGo();
    await L.cine(async () => {
      // 值班副手说话拍她的脸（原来固定机位在她身后，整个画面是她的后脑勺）
      await L.shot(ots2(L, hopper, deputy, { side: 0.36, mm: 45 }));
      await L.say('值班副手', '先挨家问同学吧？这年纪的孩子，吵两句嘴，在别人家过一夜，常有的事。');
      await chatSeq(L, [['霍普', '地图摊开。白牌标出来。'], ['值班副手', '红笔在这儿。北边这条是林道。'], ['霍普', '你走哪段，我走哪段，写清。'], ['值班副手', '我走居民区，挨家敲，顺路。'], ['霍普', '敲门先报名字，别吓着人。'], ['麦克', '这条小路他也走过。下雨才走。'], ['霍普', '今晚下雨了吗？没有。划掉。'], ['乔伊斯', '他奶奶家在南边。他不会往南。'], ['霍普', '南边也标。标了不等于去。'], ['值班副手', '图上没标的空地，也得有人看。'], ['霍普', '空地归我。你别两头跑。']]); // R5 扩充 11 句
      await chatSeq(L, [['值班副手', '警长，镇上十二岁孩子夜不归，十次有九次睡在同学家沙发上。'], ['霍普', '第十次呢？你去问那九次，我去找第十次。'], ['值班副手', '林道那边没路灯，你一个人去，摔进沟里都没人知道。'], ['霍普', '所以我报位置。我没报，你就带人来。程序你懂。']]); // R4 扩充 4 句
      await L.shot(ots2(L, deputy, hopper, { side: -0.36 }));
      await L.say('霍普', '你照样去问。林道我去。有的孩子是跑了，有的孩子是没走到。');
      await chatSeq(L, [['值班副手', '好，我挨家问。先说好，问到他在谁家，你得跟我道歉。'], ['霍普', '问到再说。咖啡给我留着，回来喝凉的也行。']]); // R4 扩充 2 句
    });
    deputy.play('radio', { fade: 0.6 });
  }
  async function ledger() {
    bgChat(L, [['值班副手', '写准了，认车时才不吵架。'], ['值班副手', '翘边好认，远看也显眼。'], ['值班副手', '闷声也算声，夜里传不远。']], 3); // R5 扩充 3 句
    L.phase = 'm03-3';
    L.canMove = true; L.camMode = 'tp'; L.ply.camCur = null;
    L.objective('合上口供册之前，逐项核对');
    deputy.walkTo(10.8, 6.2, 1.2);
    // 伸手按住桌上的口供册（原来播捡地上东西的弯腰动作）；够不着就只转身
    L.addInteract({ pos: () => S.ledger.getWorldPosition(V()), r: 1.8, cone: 1.4, label: '口供册', on: () => !W.checked, use: async () => {
      const p = S.ledger.getWorldPosition(V()); hopper.face(p.x, p.z); await L.wait(0.25);
      const near = Math.hypot(p.x - hopper.pos.x, p.z - hopper.pos.z) < 0.95;
      const lh = near ? hopper.reach('auto', () => { const q = S.ledger.getWorldPosition(V()); const d = V(hopper.pos.x - q.x, 0, hopper.pos.z - q.z).normalize(); return q.addScaledVector(d, 0.1).add(V(0, 0.07, 0)); }, { dur: 0.45, lean: 0.45, keepRot: 0.3, grip: 0.15 }) : false;
      await L.wait(0.75); W.checked = 'open';
      if (lh) L.wait(0.3).then(() => hopper.reach(lh, null, { dur: 0.5 })).catch(() => {});
    } });
    await L.until(() => W.checked === 'open');
    L.clearInteract(); L.canMove = false; L.objective('');
    await checklist(L, '口供 · 威尔·拜尔斯（12）', [
      { text: '最后目击：米尔克伍德岔口，白牌 4 号' }, { text: '方向：自行往北拐入林道' }, { text: '时间：约 21:00（九点零五前应到家）' }, { text: '通话：没有已知通话' }, { text: '单车特征：（待补）' },
    ], (it, i, rows) => { au().ev.papers(); if (i === 4) { rows[4].textContent = '单车特征：车铃缠黄胶带（麦克补充）'; } });
    W.checked = true;
    await L.cine(async () => {
      au().ev.tap(0.6);
      // 按两人当时的位置拍（霍普是玩家走过去的，原来的世界坐标偏移让机位落进他背里，画面只有一块后背）
      await L.shot(ots2(L, hopper, mike, { side: -0.38, up: 0.06, mm: 55, ap: 0.6 }));   // 机位高过桌上的台灯（低机位时台灯的光晕挡掉画面左边三分之一）
      await L.say('麦克', '车铃上缠着胶带，黄的。缠了好几圈——那铃老是自己响。');
      await chatSeq(L, [['霍普', '本子拿来。黄胶带那行，念。'], ['值班副手', '车铃，黄胶带，缠三圈。记了。'], ['麦克', '不是三圈。是好几圈，我数不清。'], ['霍普', '改成数不清。别替他数。'], ['乔伊斯', '胶带是我给他缠的。家里剩的。'], ['霍普', '颜色会褪吗？淋雨以后。'], ['乔伊斯', '会发白。边上会翘起来。'], ['霍普', '再记一条：铃不响。别按铃认。'], ['麦克', '他按过。闷闷的，一点点声。']]); // R5 扩充 9 句
      await L.shot(ots2(L, mike, hopper, { side: 0.4, mm: 55, ap: 0.6 }));
      await L.say('霍普', '黄胶带，记上了。看见这个颜色，我先打电话。');
      await chatSeq(L, [['乔伊斯', '黄的。对，黄胶带。他自己缠的，缠得歪歪扭扭，我还笑他。'], ['乔伊斯', '九点零五。现在都快十点了。一个钟头，他能走多远？'], ['霍普', '别算这个。算这个没用，你守电话，我算路。']]); // R4 扩充 3 句
      // （原来这里叠了一个挥手的举手动作，和台词对不上；说话的手势交给 motion-life 按台词自动做）
      await L.shot(ots2(L, hopper, joyce, { side: 0.4, up: -0.08, ap: 0.6 }));
      await L.say('乔伊斯', '打家里。我就守在电话边上。哪儿都不去。');
      await chatSeq(L, [['乔伊斯', '电话线够长，我能拖到门口。门一响，我就听得见。'], ['乔伊斯', '门廊灯开着，厨房灯也开着。远远的，他能看见家。'], ['麦克', '我回家也守着无线电，他要是喊我，我第一个听见，我不睡。']]); // R4 扩充 3 句
      await L.shot(ots2(L, joyce, hopper, { side: -0.4, ap: 0.6 }));
      await L.say('霍普', '回去守着电话，门廊灯开着。我找得到你，威尔也找得到。');
    });
  }
  async function garage() {
    bgChat(L, [['值班副手', '备用电池在后座，我拿了。'], ['值班副手', '够跑两趟。回来再加。'], ['值班副手', '孩子在家等，消息才传得快。']], 3); // R5 扩充 3 句
  bgChat(L, [['霍普', '手电，雨衣，备用电池。少一样，沟里就多一处看不见。'], ['值班副手（无线电）', '警长，无线电试一下，居民区那队已经出门了。'], ['霍普（无线电）', '听得见。告诉他们，敲门先报名字，别吓着孩子。']], 2); // R4 扩充 3 句
    L.phase = 'm03-4';
    L.canMove = true; L.camMode = 'tp'; L.ply.camCur = null;
    const ob = objSteps(L, '去车库，出车', [{ t: '挂架上的手电', done: () => W.torch }, { t: '挂架上的防雨衣', done: () => W.coat }, { t: '拉开驾驶座车门', done: () => W.carDoor > 0.5 }]);
    G.set(() => !W.torch ? V(21.4, 1.5, 2.55) : !W.coat ? V(21.4, 1.3, 1.9) : V(16.5, 1.1, 4.2), { near: 1.6 });
    // 伸手从挂架上摘下来（原来播开门的动作，手在半空推一下，东西自己消失）：手到了东西才收起来
    const take = async (obj, snd) => {
      L.canMove = false; const p = obj.getWorldPosition(V()); hopper.face(p.x, p.z); await L.wait(0.25);
      const h = hopper.reach('auto', () => obj.getWorldPosition(V()), { dur: 0.4, lean: 0.3, grip: 0.8, grasp: true });
      if (!h) hopper.play('opendoor');
      await L.wait(h ? 0.45 : 0.7); obj.visible = false; snd();
      if (h) hopper.reach(h, null, { dur: 0.45 });
      ob(); await L.wait(0.55); L.canMove = true;
    };
    L.addInteract({ pos: V(21.4, 1.3, 1.9), r: 1.8, cone: 1.4, label: '防雨衣', on: () => !W.coat, use: async () => { W.coat = true; await take(S.coat, () => au().ev.papers()); } });
    L.addInteract({ pos: V(21.4, 1.5, 2.55), r: 1.8, cone: 1.4, label: '手电', on: () => !W.torch, use: async () => { W.torch = true; await take(S.torch, () => au().ev.lockClick()); } });
    L.addInteract({ pos: V(16.5, 1.1, 4.2), r: 1.7, cone: 1.4, label: () => W.coat && W.torch ? '拉开驾驶座车门' : '拉开驾驶座车门（先拿手电和雨衣）', on: () => W.carDoor < 0.5, use: async () => { if (!(W.coat && W.torch)) { L.hintFlash('挂架上的手电和防雨衣还没拿'); return; } au().ev.carDoor(true); await L.tween(0.6, k => { W.carDoor = k; }); ob(); } });
    await L.until(() => W.carDoor > 0.9);
    L.clearInteract(); L.objective('');
    await L.cine(async () => {
      await L.shot({ pos: V(13.6, 1.2, 6.6), look: V(17.4, 1.0, 3.8), mm: 32, dur: 0.1 });
      // R2 beat：出车前一句人话破防（回收 m02 乔伊斯的“六分钟”、口供册的年龄）
      await L.say('霍普', '十二岁。骑车六分钟的路。', 0.4);
      await chatSeq(L, [['霍普', '车库门开。灯都带上。'], ['霍普', '油够不够？别半路给我停。'], ['霍普（无线电）', '出发了。频道别占着闲聊。'], ['值班副手（无线电）', '收到。我先去敲第一家。'], ['乔伊斯', '你们找到车，先告诉我。先告诉我。'], ['霍普', '找到什么，我先打给你。记着。'], ['麦克', '我能跟车吗？我就坐后头。'], ['霍普', '不能。你回家。电话边等。']]); // R5 扩充 8 句
      await chatSeq(L, [['霍普', '六分钟。孩子，你就躲在那六分钟里，等我。']]); // R4 扩充 1 句
      hopper.play('radio', { fade: 0.6 });
      await L.say('霍普（无线电）', '我从白牌进。路边照过的算搜过，沟底不算。换一段报一次位置。');
      await chatSeq(L, [['霍普（无线电）', '雨下大了就退到路肩，别拿命换线索，听见没有。']]); // R4 扩充 1 句
      hopper.show(false); au().ev.carDoor(false); W.carDoor = 0; au().ev.engineStart();
      await L.say('值班副手（无线电）', '收到。居民区我挨家敲门，先问今晚有没有孩子来借过电话。');
      await chatSeq(L, [['值班副手（无线电）', '还有，问到谁家孩子没睡，我马上报给你，不等凑齐。']]); // R4 扩充 1 句
      const c = S.car, ud = c.userData; ud.headM.emissiveIntensity = 5; ud.tailM.emissiveIntensity = 2.5; W.out = true;
      L.engineGain = 0.25; L.engineSpeed = 2;
      await Promise.all([L.tween(4.5, k => { c.position.z = lerp(3.8, 16, k * k); }), L.shot({ pos: V(17.4, 0.6, 10.5), look: () => c.position.clone().add(V(0, 0.9, 1.5)), mm: 28, dur: 4.5, ap: 0.15 })]);
    });
    L.fade(true, 800); await L.wait(0.9);
  }
  L.start(api.from);
  return L;
}

// =====================================================================
//  m04 · 沟里的单车 ＋ m05 · 两米高的刮痕（同一片林子，雨夜）
// =====================================================================
function levelM04(api, from) {
  const T = TOWN;
  let L, G = null;
  const W = { reflector: false, photos: 0, trackEnd: false, recorded: false, tag: false, lamp: false, prints: [false, false, false], scar: false, called: false, endMark: false, back: false };
  const cfg = {
    audio: { levels: 'act1' },   // R3：第一章电平校准（prologue-audio.js LEVELS.act1）
    id: 'm04', colors: COLORS, build: r => buildTown(r, { rain: true, bake: false, torch: true }), expoIn: 1.0, expoOut: 2.8, fillOut: 0.3, torchI: 48, camOut: 2.7, voice: playVoice,
    amb: { in: 'indoor', out: 'rainwoods' }, stepMat: () => (L.phase === 'm04-1' || L.phase === 'm04-2') ? 'wet' : 'mud',   // 路肩 / 沟沿是湿柏油，循车辙进林子以后是泥 + 落叶
    voicePrime: from === 'm05' ? ['鞋印变了。他在跑。林道口再加个人，竖起耳朵听。'] : ['屋前屋后都问过了。没有人见到孩子。'],
    photoMiss: '这张没拍到要的东西 — 退一步，把它放在取景框中间',
    setup(cp) {
      L.au().ambLevel(1, 0.05); L.au().phoneLine(false);   // R2：重开检查点时把“全静”/电话线路底噪复位
      L.cp = cp; if (G) G.set(undefined);
      const S = L.S;
      if (from === 'm05' || cp === 'm05') { hopper.place(T.bikeAt.x + 6, T.bikeAt.z - 3, Math.PI / 2 + 0.3); L.torchOn = true; }
      else hopper.place(T.carAt.x - 1.5, T.carAt.z - 3.2, Math.PI);
      api.state.yaw = 0; api.state.pitch = -0.12;
      L.torchAllowed = true;
    },
    async run(cp) {
      if (from !== 'm05') { await arrive(); await photos(); await tracks(); await markers(); if (api.onMission) api.onMission('m04'); }
      await prints(); await scar(); await ends(); await back();
      L.finish({ next: 'm06' });
    },
    update(dt) {
      L.S.update(dt, api.camera.position);
      if (G) G.tick();
      const c = car.userData;
      // 前灯自发光：5 的时候镜头里糊成一大团光晕（m05 回车镜头），1.6 能看清是两盏前灯
      c.headM.emissiveIntensity = 1.6; c.tailM.emissiveIntensity = 2;
      for (const w of c.wipers) w.rotation.z = Math.sin(L.t * 3.2) * 0.9 - 0.2;
      if (Math.sin(L.t * 3.2) > 0.995) au().ev.wiper();
    },
    debug: () => ({ W, torch: !!L.torchOn }),
  };
  L = createLevel(api, cfg); addCss(L); faceTalkers(L); G = guide(L, api);
  const { state } = api, S = L.S, au = L.au;
  const hopper = L.actor('hopper', { player: true, name: '霍普' });
  L.setPlayer(hopper); L.speakers = { '霍普': hopper };
  const act = (fx, fz, id, sec) => { L.canMove = false; hopper.face(fx, fz); hopper.play(id); L.wait(sec).then(() => { L.canMove = true; }).catch(() => {}); };
  // 警车（停在白牌背风处，车头朝北）
  const head = a => () => a.head(V());
  const ty = (x, z) => S.terrainY(x, z);
  const car = makePoliceCar(); L.scene.add(car); car.position.set(T.carAt.x, ty(T.carAt.x, T.carAt.z), T.carAt.z); car.rotation.y = Math.PI;
  S.solids.push([T.carAt.x - 1.05, T.carAt.z - 2.4, T.carAt.x + 1.05, T.carAt.z + 2.4]);
  const willBike = makeBike(0xb02a20, { tape: true });
  const bx = T.bikeAt.x, bz = T.bikeAt.z;
  willBike.position.set(bx, ty(bx, bz) + 0.12, bz); willBike.rotation.set(0.25, -0.5, 1.32); L.scene.add(willBike);
  const reflector = willBike.userData.reflector; reflector.material.emissiveIntensity = 0.05;
  // （以前这里有一块圆形“落叶”贴片，手电一照像块米色圆饼 —— 地面本身就是落叶，去掉）
  // 鞋印：从沟底往东进林子；前面是走，后面越来越大步（跑）
  const printT = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'); g.fillStyle = 'rgba(20,14,8,.85)'; g.beginPath(); g.ellipse(32, 40, 18, 30, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(32, 98, 14, 20, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(60,46,30,.9)'; g.lineWidth = 2; for (let y = 18; y < 70; y += 8) { g.beginPath(); g.moveTo(18, y); g.lineTo(46, y); g.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const printM = new THREE.MeshStandardMaterial({ map: printT, transparent: true, depthWrite: false, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -3 });
  const printPts = [];
  {
    const a = V(bx + 0.6, 0, bz - 0.3), b = V(T.printsEnd.x, 0, T.printsEnd.z), d = b.clone().sub(a), Ld = d.length(); d.normalize();
    let s = 0, k = 0;
    while (s < Ld) {
      const run = s / Ld, step = lerp(0.62, 1.35, THREE.MathUtils.smoothstep(run, 0.35, 0.6));
      const side = (k % 2 ? 1 : -1) * 0.11, px = a.x + d.x * s - d.z * side, pz = a.z + d.z * s + d.x * side;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.25), printM); m.rotation.x = -Math.PI / 2; m.rotation.z = -Math.atan2(d.x, -d.z) + (run > 0.5 && k === 0 ? 0.6 : 0);
      m.position.set(px, ty(px, pz) + 0.025, pz); L.scene.add(m); printPts.push(m.position.clone());
      s += step; k++;
    }
  }
  const cmpIdx = [3, Math.floor(printPts.length * 0.45), printPts.length - 1];
  L.testPts = { printPts, cmpIdx, rutEnd: () => rutEnd.clone(), bike: () => willBike.position.clone(), bell: () => willBike.userData.bell.getWorldPosition(V()), reflector: () => willBike.userData.reflector.getWorldPosition(V()) };
  // 车辙：沟沿上滑下去的一道
  const rut = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 2.6), new THREE.MeshStandardMaterial({ color: 0x1a120a, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  rut.rotation.x = -Math.PI / 2; rut.rotation.z = 0.5; rut.position.set(bx - 1.0, ty(bx - 1.0, bz + 1.0) + 0.03, bz + 1.0); L.scene.add(rut);
  const rutEnd = V(bx - 0.3, ty(bx - 0.3, bz + 0.2) + 0.1, bz + 0.2);
  // 照片目标
  L.photoTargets.push(
    { id: 'bike', label: '沟里的单车全景', pos: () => willBike.position.clone().add(V(0, 0.2, 0)), maxD: 6, minD: 1.6, frame: 0.4, onShot: () => { W.photos++; } },
    { id: 'tape', label: '车铃上的黄胶带', pos: () => willBike.userData.bell.getWorldPosition(V()), maxD: 2.6, minD: 0.3, frame: 0.3, onShot: () => { W.photos++; } },
    { id: 'rut', label: '车辙的末端', pos: rutEnd, maxD: 3.2, minD: 0.6, frame: 0.35, onShot: () => { W.photos++; } },
  );
  // 树标、备用灯
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.4), new THREE.MeshStandardMaterial({ color: 0xff6a10, emissive: 0x401000, roughness: 0.6, side: THREE.DoubleSide })); tag.visible = false; L.scene.add(tag);
  // 备用灯：Poly Haven 的手提探照灯（先藏着，放下时才出现）
  let spare = new THREE.Group(); L.scene.add(spare);
  addProp(S, 'portable_searchlight', { x: bx - 1.1, z: bz + 0.6, ry: 2.4, fit: { h: 0.26 }, solid: false, onReady: g => { spare = g; g.visible = false; } });
  resolveProps(S);
  function roundedBoxSafe(w, h, d) { return new THREE.BoxGeometry(w, h, d); }

  async function arrive() {
    bgChat(L, [['值班副手（无线电）', '白牌到了三辆车，第四辆还在桥那边。'], ['值班副手（无线电）', '居民说十点听见车铃，只响了一声。'], ['霍普（低声记述）', '雨点打在帽檐上，听不见林子里的动静。'], ['值班副手（无线电）', '二队沿公路走，一队等你下令进沟。']], 3); // R5 扩充 4 句
    L.phase = 'm04-1';
    au().fade('rain', 0.55, 2); au().fade('wind', 0.12, 2);
    L.fade(true, 0); await L.lmReady; await L.waitCap(0.3); L.fade(false, 1600);
    await L.cine(async () => {
      L.card('第一幕 · 失踪', '沟里的单车', '米尔克伍德林道 · 11 月 6 日 22:05');
      // 车内低位，沿雨刮节拍向外拉开
      L.engineGain = 0.18; L.engineSpeed = 0.5;
      // 车头前低位：隔着雨刮和挡风玻璃看驾驶座，慢慢拉开到路肩那片倒伏的野草
      //   拉开的终点抬到 2.3 m、往车边收 1 m：原来终点 1.3 m 高、落在路肩的灌木里，值班副手那句无线电整句画面是一团糊掉的叶子
      await L.shot({ pos: () => car.localToWorld(MV(car, -0.9, 1.15, 3.6)), pos2: () => car.localToWorld(MV(car, -1.6, 2.3, 4.4)), look: () => car.localToWorld(MV(car, -0.35, 1.45, 0.2)), look2: () => car.localToWorld(MV(car, 1.5, 0.4, 9)), mm: 40, mm2: 30, dur: 4.2, focus: 3.2, ap: 0.6, ap2: 0.2 });
      L.cardOff();
      await L.say('值班副手（无线电）', '屋前屋后都问过了。没有人见到孩子。');
      await chatSeq(L, [['霍普（无线电）', '雨没停。所有人先报位置，别散开。'], ['霍普', '车停路外。轮子别压路肩，痕迹在那儿。'], ['霍普（无线电）', '记下门牌。谁听见的，几点，分开写。']]); // R5 扩充 3 句
      await chatSeq(L, [['值班副手（无线电）', '有户人家说狗刚叫了两声，开门只看见雨。'], ['霍普（无线电）', '几点叫的？问清楚，别写刚才。'], ['值班副手（无线电）', '我回去问。他们说大概十点，记不准。'], ['值班副手（无线电）', '有户人家把热饮放在门口，说孩子来了先进屋。'], ['霍普（无线电）', '替我谢她。再说一次，别让居民出来找。'], ['值班副手（无线电）', '说了。两户想开车沿路找，我让他们等电话。'], ['霍普（无线电）', '留得好。车灯乱晃，路肩痕迹全看不清。'], ['值班副手（无线电）', '公路那头也回了。没人拦车，没人借电话。'], ['霍普（无线电）', '记下时间。哪一户几点回的，全写清楚。']]); // R4 扩充 9 句
      L.engineGain = 0;
      au().ev.carDoor(true);
    });
    L.canMove = true; L.camMode = 'tp'; L.ply.camCur = null; L.torchOn = true; hopper.overlay('flashlight');
    L.objective('沿灯斑找 — 白牌往北的路肩和沟沿');
    L.__markT = () => reflector.getWorldPosition(V());
    L.hint('F 开关手电');
    bgChat(L, [['霍普', '六分钟骑完的路。走路躲雨，也不该这么久。']], 12); // R4 扩充 1 句
    bgChat(L, [['霍普', '他要是摔在路上，车不会自己躲进草里。']], 20); // R4 扩充 1 句
    bgChat(L, [['霍普', '路肩太软。轮胎一偏，就只能往低处去。']], 15); // R4 扩充 1 句
    bgChat(L, [['霍普', '先看低处。高处的东西，雨会替我们留着。']], 38); // R4 扩充 1 句
    bgChat(L, [['霍普', '手电别晃太快。反光的东西，只亮那么一下。']], 46); // R4 扩充 1 句
    setTimeout(() => L.hint(''), 4000);
    // 找反光片是这一段的玩法，不直接标出来；找得久了一层层给提示（先是霍普自言自语点出“沟”，再给方向，最后才标沟沿那一片）。
    //   原来只有一句目标文字，车到单车 42 m 的雨夜路肩上什么都没有，往南走、往林子里走都没人管
    G.set(false);
    const t0 = L.t, help = { n: 0 };
    // 反光片：手电照到它（光锥内、10 m 内）它才会亮起来 —— 距离按人（手电）算，方向按镜头算
    await L.until(() => {
      const el = L.t - t0;
      if (help.n === 0 && el > 8) { help.n = 1; L.sayBg('霍普', '路肩上没有刹车印。要是他摔了，车会往沟那边滑。'); }
      if (help.n === 1 && el > 30) { help.n = 2; L.hintFlash('沟在路的东边 — 往北走，手电往沟底照', 4.5); }
      if (help.n === 2 && el > 50) { help.n = 3; G.set(V(T.ditchX, 0, bz + 5), { label: '沟沿', near: 5 }); }
      const p = reflector.getWorldPosition(V()), d = p.distanceTo(api.camera.position), dp = p.distanceTo(hopper.root.position); const dir = p.clone().sub(api.camera.position).normalize(); const lit = L.torchOn && d < 13 && dir.dot(api.camera.getWorldDirection(V())) > 0.93; reflector.material.emissiveIntensity = lit ? 3.5 : 0.05; return lit && dp < 7.5; });
    G.set(undefined);
    L.__markT = null; au().ev.sting();
    await L.say('霍普', '我看见反光片了。先别叫人过来，泥里有东西。');
    await L.say('霍普', '红的。电话里那孩子最后看见的，就是这一块。');   // R2 beat：回收 m02 麦克报警时的“红反光片”
    await chatSeq(L, [['霍普（无线电）', '都站在路面上。谁鞋底沾了泥，先报名字。']]); // R4 扩充 1 句
  }
  async function photos() {
  await chatSeq(L, [['霍普', '先拍全景。车、沟、路牌，一张都别漏。'], ['霍普（无线电）', '镜头擦干，斜着拍。反光片朝哪边也拍。'], ['霍普', '比例尺放车把旁。别碰黄胶带，手套戴好。'], ['值班副手（无线电）', '胶卷还剩九张，要不要留三张拍鞋印？']]); // R5 扩充 4 句
    bgChat(L, [['值班副手（无线电）', '闪光灯一闪，雨里全是白点，拍不清。'], ['霍普（低声记述）', '照片里没有人。只有车，和一条进林的线。']], 3); // R5 扩充 2 句
  bgChat(L, [['值班副手（无线电）', '要不要先把车拉上来？雨再下，沟里会积水。'], ['霍普（无线电）', '不拉。先拍照。位置、方向、车把朝哪边。'], ['值班副手（无线电）', '拖车那边问要不要派人，说十分钟能到。'], ['霍普（无线电）', '让他等。车一动，车辙就没了。']], 10); // R4 扩充 4 句
  bgChat(L, [['值班副手（无线电）', '证物袋要大的还是小的？胶带要不要拆？'], ['霍普（无线电）', '都不拆。整辆车入册，胶带留着认。'], ['值班副手（无线电）', '雨水冲了一晚上，指纹恐怕留不住。'], ['霍普（无线电）', '留不住也照程序。先记我们没碰过哪里。']], 34); // R4 扩充 4 句
    L.phase = 'm04-2';
    L.vfAllowed = true;
    const pt = L.photoTargets;
    const ob = objSteps(L, '拍三张入册照片', [{ t: '沟里的单车全景', done: () => pt[0].done }, { t: '车铃上的黄胶带（凑近）', done: () => pt[1].done }, { t: '车辙的末端（沟沿上那道滑痕）', done: () => pt[2].done }], '别挪车');
    G.set(() => !pt[0].done ? null : !pt[1].done ? pt[1].pos() : !pt[2].done ? rutEnd : null, { near: 1.2, lift: 0.25 });
    L.hint('右键 / C 举相机 · 左键拍 · 再按一次放下');
    const said = {}; let nDone = 0;
    await L.until(() => {
      if (W.photos !== nDone) { nDone = W.photos; ob(); }
      if (L.photoTargets[0].done && !said.a) { said.a = 1; L.sayBg('霍普', '白牌往北，沟里一辆车。车铃缠着黄胶带，跟孩子说的一样。二十二点零五。'); }
      if (L.photoTargets[1].done && !said.b) { said.b = 1; setTimeout(() => { L.sayBg('值班副手（无线电）', '写下了。要我叫拜尔斯太太过来认吗？'); setTimeout(() => L.sayBg('霍普', '跟她说，找到的是车。只是车。'), 3600); }, 3200); }
      return W.photos >= 3;
    });
    L.setVF(false); L.vfAllowed = false; L.hint(''); G.set(undefined);
  }
  async function tracks() {
    bgChat(L, [['值班副手（无线电）', '路面有两道水痕，是雨冲的还是轮胎？'], ['值班副手（无线电）', '北边五十米没新车辙，汽车没停过。'], ['霍普（低声记述）', '车倒向左边，人却往右边下了沟。']], 3); // R5 扩充 3 句
    L.phase = 'm04-3';
    L.objective('沿车把方向走到泥地的断点，看看那串鞋印往哪去');
    L.addInteract({ pos: printPts[2], r: 1.8, cone: 1.4, label: '用录音机记下位置', on: () => !W.recorded, use: () => { W.recorded = true; act(printPts[2].x, printPts[2].z, 'search', 2.6); au().ev.recorder(true); } });
    await L.until(() => W.recorded);
    L.clearInteract();
    await L.say('霍普（低声记述）', '车是滑下去的。人下了车，有一串脚印离开路。');
    await chatSeq(L, [['霍普', '车辙到沟边就断了，没有回头压痕。'], ['霍普（无线电）', '量宽度。窄的是自行车，宽的先排除。'], ['霍普', '泥里没有刹车沟。他不是被撞下去的。']]); // R5 扩充 3 句
    await L.say('值班副手（无线电）', '他自己走进林子？');
    await L.say('霍普', '知道方向。还不知道为什么。');
    await chatSeq(L, [['霍普（低声记述）', '鞋印不深。体重轻，步子还算稳。']]); // R4 扩充 1 句
    au().ev.recorder(false);
  }
  async function markers() {
    bgChat(L, [['值班副手（无线电）', '标记绳还剩一卷，只够围到林道口。'], ['值班副手（无线电）', '三号旗被雨打歪了，我扶正再拍。'], ['霍普（低声记述）', '黄旗在雨里排成线，像给谁留的路。']], 3); // R5 扩充 3 句
  bgChat(L, [['值班副手（无线电）', '要我把林道口封起来，免得有人踩进去？'], ['霍普（无线电）', '封。只留一条进出的线，靠标识走。']], 4); // R4 扩充 2 句
    L.phase = 'm04-4';
    const ob = objSteps(L, '给后面的人留路标', [{ t: '靠路的低枝上夹搜救标识', done: () => W.tag }, { t: '沟沿放一盏备用灯', done: () => W.lamp }]);
    const tagP = V(bx + 1.8, ty(bx + 1.8, bz - 1.2) + 1.45, bz - 1.2);
    L.addInteract({ pos: V(bx + 1.8, 1.4, bz - 1.2), r: 1.8, cone: 1.4, label: '夹上搜救标识', on: () => !W.tag, use: async () => {
      W.tag = true; L.canMove = false; hopper.face(tagP.x, tagP.z); await L.wait(0.25);
      // 抬手把标识夹到枝上：手到了枝头标识才出现（原来播开门动作，标识凭空出现在半空）
      const h = hopper.reach('auto', tagP, { dur: 0.45, lean: 0.2, aim: tagP.clone().add(V(0, 0.05, 0)), grip: 0.7 });
      if (!h) hopper.play('opendoor');
      await L.wait(0.5); tag.position.copy(tagP); tag.visible = true; au().ev.papers();
      await L.wait(0.35); if (h) hopper.reach(h, null, { dur: 0.45 });
      ob(); await L.wait(0.4); L.canMove = true;
    } });
    L.addInteract({ pos: V(bx - 1.1, ty(bx - 1.1, bz + 0.6) + 0.3, bz + 0.6), r: 1.8, cone: 1.4, label: '放下备用灯', on: () => !W.lamp, use: () => {
      W.lamp = true; act(bx - 1.1, bz + 0.6, 'pickup', 2.2); const p = V(bx - 1.1, ty(bx - 1.1, bz + 0.6) + 0.15, bz + 0.6);
      // 蹲下去、灯落地那一下才亮（原来一按 E 灯就亮着出现在脚边）
      L.wait(0.9).then(() => { spare.visible = true; S.outdoorFix.push({ pos: p.clone().add(V(0, 0.25, 0)), color: 0xffd8a0, I: 3, dist: 0 }); au().ev.lockClick(); ob(); }).catch(() => {});
    } });
    await L.until(() => W.tag && W.lamp && spare.visible);
    L.clearInteract(); L.canMove = false;
    // 等放灯的弯腰动作做完再进过场（原来过场里马上拿对讲机，蹲着的腿一帧弹直）
    await L.until(() => !hopper.motion || !hopper.motion.playing);
    L.objective('');
    await L.cine(async () => {
      // 两种交互顺序最后站的地方不一样（先夹标识后放灯：站在路这边的沟沿；先放灯后夹标识：站到沟对岸的林子边），
      //   原来机位跟着他最后的位置算，后一种顺序霍普在沟对岸、离车 5 m 多，人和车压在画面底下一角。
      //   改成固定的“入画走位”：机位定死在路肩上，霍普从他站的地方走到鞋印起头那棵挂了标识的树下（鞋印往林子里去的方向），
      //   转过来对着路这边打无线电。站在路这边时绕过单车的北头走（不从车上跨过去）。两种顺序最后的画面一样
      const st = V(bx + 1.45, 0, bz - 0.55);
      const camP = V(bx - 3.7, 0, bz + 1.9); camP.y = ty(camP.x, camP.z) + 1.55;
      const look = () => { const h = hopper.head(V()), b = willBike.position; return V(lerp(b.x, h.x, 0.55), lerp(ty(b.x, b.z) + 0.35, h.y - 0.2, 0.55), lerp(b.z, h.z, 0.55)); };
      const shotP = L.shot({ pos: camP, look, mm: 30, dur: 2.6, focus: +camP.distanceTo(V(bx + 0.6, camP.y, bz - 0.2)).toFixed(2), ap: 0.45 });
      const pts = hopper.pos.x < bx + 0.6 ? [[bx - 0.4, bz + 1.6], [bx + 1.3, bz + 0.7], [st.x, st.z]] : [[st.x, st.z]];
      if (Math.hypot(hopper.pos.x - st.x, hopper.pos.z - st.z) > 0.3) await hopper.walkPath(pts, 1.1).catch(() => {});
      hopper.face(camP.x, camP.z);
      await shotP;
      hopper.play('radio', { fade: 0.6 });
      await L.say('霍普（无线电）', '备用灯留在林道口。鞋印拐进去了，我往里面走一段。');
      await chatSeq(L, [['霍普', '黄旗插沟边。间距五米，别插进鞋印里。'], ['霍普（无线电）', '先围鞋印。绳不够，就用人站着守。'], ['霍普', '每面旗编号。拍完一张，报一个号。']]); // R5 扩充 3 句
      await chatSeq(L, [['霍普', '左脚、右脚。没拖，没乱。他知道往哪走。']]); // R4 扩充 1 句
      await L.say('值班副手（无线电）', '我让下一车的人在白牌等你。别让天线离公路太远。');
    });
    L.canMove = true; L.camMode = 'tp'; L.ply.camCur = null;
  }
  // ---- m05
  async function prints() {
    bgChat(L, [['霍普（低声记述）', '一串脚印往里，没有一串往外。']], 3); // R5 扩充 1 句
  bgChat(L, [['霍普', '横纹一样。还是他。没换人，没被抱着走。']], 6); // R4 扩充 1 句
  bgChat(L, [['值班副手（无线电）', '白牌这边听得见你。声音有点断，慢点说。'], ['霍普（无线电）', '收到。鞋印还在，雨还没冲掉。']], 16); // R4 扩充 2 句
  bgChat(L, [['霍普', '到这里步子拉开了。不是散步。'], ['值班副手（无线电）', '要不要喊他的名字？林子里声音传得远。'], ['霍普（无线电）', '先别喊。他在跑，喊了只会跑更远。']], 30); // R4 扩充 3 句
  bgChat(L, [['霍普（低声记述）', '步子越来越长。后面有什么，他没回头。']], 48); // R4 扩充 1 句
    L.phase = 'm05-1';
    L.canMove = true; L.camMode = 'tp'; L.torchOn = true; hopper.overlay('flashlight');
    if (from === 'm05') { L.fade(true, 0); await L.lmReady; await L.waitCap(0.2); L.fade(false, 1200); }
    L.card('第一幕 · 失踪', '两米高的刮痕', '米尔克伍德林深处 · 22:20'); setTimeout(() => L.cardOff(), 3800);
    au().fade('rain', 0.4, 2); au().fade('wind', 0.16, 2);
    const ob = objSteps(L, '比对三处鞋印：大小、鞋底花纹', [0, 1, 2].map(n => ({ t: ['离车最近的一个', '林子里一半的地方', '最远的那一个'][n], done: () => W.prints[n] })));
    cmpIdx.forEach((ix, n) => L.addInteract({ pos: printPts[ix], r: 1.6, cone: 1.5, label: `比对鞋印（${n + 1} / 3）`, on: () => !W.prints[n] && (n === 0 || W.prints[n - 1]), use: () => { W.prints[n] = true; ob(); act(printPts[ix].x, printPts[ix].z, 'search', 2.6); au().ev.recorder(true); if (n === 2) L.toast('第三个印子朝树根急转，鞋跟像猛蹬过一样掀起一片湿土'); else L.toast('同一双鞋：一样大，一样的横纹鞋底'); } }));
    await L.until(() => W.prints[2]);
    L.clearInteract();
    await L.until(() => !hopper.motion || !hopper.motion.playing);
    hopper.play('radio', { fade: 0.6 });
    await L.say('霍普（无线电）', '鞋印变了。他在跑。林道口再加个人，竖起耳朵听。');
    await chatSeq(L, [['霍普', '鞋印长二十三厘米，横纹里嵌着松针。'], ['值班副手（无线电）', '你鞋底多大？别把你的也算进去。'], ['霍普（无线电）', '我的四十三码，报过了。小的才是他。'], ['霍普', '步距先是四十厘米，后来拉到七十。'], ['值班副手（无线电）', '左脚印深一点，他是不是扭了脚？'], ['霍普', '没拖痕。深，是他转身时踩的。']]); // R5 扩充 6 句
    await L.say('值班副手（无线电）', '有人去了。你现在离白牌多远？');
    await L.say('霍普', '不到一百米。能看见车灯。');
  }
  async function scar() {
    bgChat(L, [['值班副手（无线电）', '附近三棵树都查了，只有这棵有痕。'], ['霍普（低声记述）', '新木发白。雨还没把它淋暗。']], 3); // R5 扩充 2 句
    L.phase = 'm05-2';
    L.objective('绕到树后看看');
    const tr = T.treeAt;
    L.vfAllowed = true;
    L.photoTargets.push({ id: 'scar', label: '树上的四道刮痕（带标尺）', pos: () => S.scar.getWorldPosition(V()), maxD: 3.4, minD: 0.6, frame: 0.35, need: () => L.torchOn, needMsg: '太黑了 — 先按 F 开手电，斜着照才看得清刮痕', onShot: () => { W.scar = true; } });
    L.__markT = () => V(tr.x - 2.5, 0, tr.z); await L.until(() => Math.hypot(hopper.pos.x - tr.x, hopper.pos.z - tr.z) < 4.5); L.__markT = null;
    L.objective('用手电掠照刮痕，连同树身上的标尺拍下来');
    L.hint('右键 / C 举相机 · 左键拍');
    // 手电关着举相机：拍出来是黑的、判定不过，原来只弹一句通用的“没拍到”。在树跟前举相机时提醒一句
    let torchNag = false;
    await L.until(() => { if (!torchNag && L.mode === 'vf' && !L.torchOn && Math.hypot(hopper.pos.x - tr.x, hopper.pos.z - tr.z) < 5) { torchNag = true; L.hintFlash('太黑了 — 先按 F 开手电，斜着照才看得清刮痕', 3.5); } return W.scar; });
    L.setVF(false); L.vfAllowed = false; L.hint('');
    await L.cine(async () => {
      const sp = S.scar.getWorldPosition(V());
      await L.shot({ pos: sp.clone().add(V(-0.9, -1.4, 0.4)), pos2: sp.clone().add(V(-0.8, 0.2, 0.3)), look: sp.clone().add(V(0, -1.3, 0)), look2: sp, mm: 35, dur: 3.2, focus: 1.1, ap: 0.6 });
      await L.say('霍普', '四道。最高快两米。没看见第二套脚印。', 0.4);
      await chatSeq(L, [['霍普', '树皮四道口子，间距一样宽。量。'], ['值班副手（无线电）', '最高一道离地两米一，我够不着。'], ['霍普（无线电）', '别爬。标尺靠树干，照片里读数。'], ['霍普', '碎屑在树根东边，刮的时候朝西用力。']]); // R5 扩充 4 句
      await L.say('值班副手（无线电）', '要叫猎场的人来吗？');
      await L.say('霍普', '让他来看痕迹。别在电话里说是什么动物。');
      await chatSeq(L, [['值班副手（无线电）', '猎场的人说，熊也会在树上留痕。'], ['霍普', '让他自己来看。别替痕迹先取名字。']]); // R4 扩充 2 句
      // A线：原缺陷 —— 这句时镜头只拍刮痕、霍普不在画，没有尺度参照。先加一镜让刮痕和霍普同框再说这句（台词不改）：
      //   dir = 刮痕→霍普的水平方向（退化时用 (-1,0,0.25)），perp 与之垂直；机位 = sp + dir·2.8 + perp·1.0，y = sp.y − 0.85 低机位仰拍；看刮痕与霍普头部的中点
      {
        const dir = V(hopper.pos.x - sp.x, 0, hopper.pos.z - sp.z);
        if (dir.lengthSq() < 1e-6) dir.set(-1, 0, 0.25);
        dir.normalize();
        const perp = V(-dir.z, 0, dir.x);
        let hh = null; try { hh = hopper.head ? hopper.head(V()) : null; } catch (e) { hh = null; }
        if (!hh || !isFinite(hh.y)) hh = V(hopper.pos.x, hopper.pos.y + 1.6, hopper.pos.z);
        await L.shot({ pos: sp.clone().addScaledVector(dir, 2.8).addScaledVector(perp, 1.0).setY(sp.y - 0.85), look: sp.clone().lerp(hh, 0.5), mm: 28, dur: 1.6, ap: 0.35 });
      }
      await L.say('霍普（低声记述）', '最高那一道，在我头顶上面。', 0.4);   // R2 beat：恐怖不直说，用人的身高给尺度（呼应 m01 达斯汀“给个大小”）
      await chatSeq(L, [['值班副手（无线电）', '要量高度吗？标尺还在照片里。'], ['霍普（低声记述）', '量了。两米。不是踮脚够得到的。'], ['霍普', '四道一样深。不是随手划的。'], ['值班副手（无线电）', '树皮碎屑要装袋吗？还是只拍照？'], ['霍普', '装。地上那片也装，别用手捏。'], ['霍普（低声记述）', '没血。先记这个。没血。']]); // R4 扩充 6 句
    });
    L.canMove = true; L.camMode = 'tp'; L.ply.camCur = null;
  }
  async function ends() {
    bgChat(L, [['值班副手（无线电）', '雨大了，最后一枚印快被冲平了。'], ['霍普（低声记述）', '终点没有血，没有布。只有雨。']], 3); // R5 扩充 2 句
    L.phase = 'm05-3';
    L.objective('最后一个鞋印 — 再往前看看');
    const e = T.printsEnd;
    L.__markT = () => V(e.x, 0, e.z); await L.until(() => Math.hypot(hopper.pos.x - e.x, hopper.pos.z - e.z) < 2.2); L.__markT = null;
    L.canMove = false;
    await L.cine(async () => {
      await L.shot({ pos: V(e.x - 1.4, ty(e.x, e.z) + 0.35, e.z + 0.8), pos2: V(e.x + 0.6, ty(e.x, e.z) + 0.3, e.z + 0.5), look: V(e.x + 0.2, ty(e.x, e.z), e.z), look2: V(e.x + 2.5, ty(e.x, e.z), e.z - 0.5), mm: 35, dur: 3.6, ap: 0.4 });
      hopper.overlay('wave_up');
      await L.say('霍普', '威尔？我是霍普警长。听得见就弄出点响动。什么都行。');
      await chatSeq(L, [['霍普', '鞋印到松针地就没了，前面全是硬土。'], ['值班副手（无线电）', '是不是上树了？要不要照树冠？'], ['霍普（无线电）', '照。先照低枝，断枝一根根报。'], ['霍普', '没有断枝。脚印是凭空断的，先记下。']]); // R5 扩充 4 句
      au().fade('wind', 0, 0.6); au().ambLevel(0.2, 0.6); await L.wait(3.6); au().ev.static_(0.5);
      await L.wait(0.9);
      hopper.overlay(L.torchOn ? 'flashlight' : null);
      await L.say('霍普', '断了。今晚看不清了。天亮从外围往里收。', 0.4);
      await chatSeq(L, [['值班副手（无线电）', '白牌这边也没听见回应。要再喊一次吗？'], ['霍普', '不喊了。雨声太大，他听不清方向。']]); // R4 扩充 2 句
      au().fade('wind', 0.16, 2); au().ambLevel(1, 2);
    });
    L.canMove = true; L.camMode = 'tp'; L.ply.camCur = null;
    L.objective('标出踪迹中断的位置');
    L.addInteract({ pos: V(e.x, 0.3, e.z), r: 1.8, cone: 1.6, label: '插下标记旗', on: () => !W.endMark, use: () => { W.endMark = true; act(e.x, e.z, 'pickup', 2.2); const f = tag.clone(); f.position.set(e.x, ty(e.x, e.z) + 0.35, e.z); f.visible = true; L.scene.add(f); au().ev.papers(); } });
    await L.until(() => W.endMark);
    L.clearInteract();
  }
  async function back() {
    bgChat(L, [['霍普（低声记述）', '今晚只找到痕迹。明天，把林子翻过来。']], 3); // R5 扩充 1 句
  bgChat(L, [['值班副手（无线电）', '收队的话，标识和灯都留着？'], ['霍普（无线电）', '留着。灯别灭，标识别摘，旗子别动。'], ['值班副手（无线电）', '天亮集合要几个人？我先挨家打电话问。'], ['霍普（无线电）', '能来多少算多少。带灯，穿雨靴，孩子留家。'], ['值班副手（无线电）', '从外围往里收，先封哪几条路？我画地图上。']], 3); // R4 扩充 5 句
    L.phase = 'm05-4';
    L.objective('沿回程标识退到灯下，回车上');
    // 回程按路标一站一站标：先是沟沿那盏备用灯，到了灯下再标车（原来一个点直接标车，“沿回程标识”的标识在哪儿没人指）
    const lampP = V(bx - 1.1, 0, bz + 0.6); let atLamp = !W.lamp;
    G.set(() => { if (!atLamp && Math.hypot(hopper.pos.x - lampP.x, hopper.pos.z - lampP.z) < 3) atLamp = true; return atLamp ? V(T.carAt.x + 2.2, 0, T.carAt.z + 1.5) : lampP; }, { near: 3, label: () => atLamp ? '警车' : '备用灯' });
    L.__markT = () => V(T.carAt.x + 2.2, 0, T.carAt.z + 1.5); await L.until(() => Math.hypot(hopper.pos.x - T.carAt.x, hopper.pos.z - T.carAt.z) < 4.5); L.__markT = null;
    G.set(false);
    L.canMove = false;
    await L.cine(async () => {
      // 机位按霍普走到的位置算：在他和车之间、偏一侧 1.1 m，拍他朝车走过来的 3/4 正脸；两侧里挑离车身（2.1 × 4.8 m 的箱子）远的那一侧。
      //   上一版放在他侧前方 2.5 m，常常落到车尾后面，车斗挡掉他大半个人；再早的固定机位只拍到手电光晕。
      //   手电放下（他到车边了，要上车打电话），光束不再正对镜头
      L.torchOn = false; hopper.overlay(null); hopper.face(T.carAt.x, T.carAt.z);
      const hp = hopper.pos.clone(), cc = V(T.carAt.x, 0, T.carAt.z), dd = hp.clone().sub(cc).setY(0), dist = dd.length() || 1; dd.divideScalar(dist);
      const sd = V(-dd.z, 0, dd.x), boxD = p => Math.hypot(Math.max(0, Math.abs(p.x - cc.x) - 1.05), Math.max(0, Math.abs(p.z - cc.z) - 2.4));
      const cand = [1, -1].map(s => hp.clone().addScaledVector(dd, -Math.min(1.4, Math.max(0.3, dist - 2.0))).addScaledVector(sd, 1.1 * s));
      const cpos = boxD(cand[0]) >= boxD(cand[1]) ? cand[0] : cand[1];
      cpos.y = ty(cpos.x, cpos.z) + 1.5;
      await L.shot({ pos: cpos, look: () => hopper.head(V()).add(V(0, -0.05, 0)), mm: 35, dur: 2.2, ap: 0.3 });
      au().ev.radio(); hopper.play('radio', { fade: 0.6 });
      await L.say('霍普', '给拜尔斯家回电话。告诉她我们还在找。别的先别说。');
      await chatSeq(L, [['霍普', '收队。沿黄旗退，谁都不许抄近路。'], ['值班副手（无线电）', '黎明几点集合？我挨个打电话叫人。'], ['霍普（无线电）', '五点半白牌。带灯、绳子，还有干电池。'], ['值班副手（无线电）', '从外围往里收，先封北边两条小路？'], ['霍普', '对。天亮先看鞋印，再动那辆车。']]); // R5 扩充 5 句
      await L.say('值班副手', '你还要出队？');
      await L.say('霍普', '天一亮。谁愿意来，带上灯，白牌集合。');
      await chatSeq(L, [['霍普', '六点白牌。迟到的，自己去敲门问路。']]); // R4 扩充 1 句
    });
    L.fade(true, 1000); await L.wait(1.2);
  }
  L.start(from === 'm05' ? 'm05' : 'car');
  return L;
}

