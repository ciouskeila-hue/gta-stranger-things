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
import { makeMouth } from './lipsync.js';
import { makeFace } from './face-life.js';
import { makeTalkGesture, analyseUrl } from './talk-gesture.js';
import { lastVoice, primeVoice, voiceStatus } from './voice-over.js';

// [guide-pure-start] 引导层纯函数（不碰 THREE / document / window，可以单独抠出来离线测）
//   touchText(text, isTouch)：键鼠话术 → 触屏话术。触屏关卡里能看见的只有：左摇杆（推满 = 跑）、「跳」= Space、「攻击」= KeyE、「跳过」= Backspace、右侧滑动转视角
//     先按 <...> 标签切开，只换文字节点；只换下面列出的片语，不做“单个大写字母”通配（字母谜题「R–Z」「B 层」要原样留着）
//     不用后行断言 (?<!)：老 iOS Safari 解析不了，整个模块会挂；键名前的边界用 (^|[^A-Za-z0-9]) 捕获再放回去
//   guideCalc(px, pz, yaw, tx, tz)：{ dist, relDeg }；relDeg 0 = 镜头正前、+90 = 右手、-90 = 左手、±180 = 身后（可直接给 CSS rotate）
//   stuckStage(elapsed, thresholds)：已跨过的门槛数
const ATK = '「攻击」按钮';
const TOUCH_RULES = [
  // 移动（长片语先）
  [/(^|[^A-Za-z0-9])W *[/] *A *[/] *S *[/] *D(?![A-Za-z0-9])/g, '$1左摇杆'],
  [/(^|[^A-Za-z0-9])W +A +S +D(?![A-Za-z0-9])/g, '$1左摇杆'],
  [/(^|[^A-Za-z0-9])WASD(?![A-Za-z0-9])/g, '$1左摇杆'],
  [/(^|[^A-Za-z0-9])W *[/] *S *油门 *[·・/] *刹车 *[/] *倒车/g, '$1摇杆前推油门 · 后拉刹车 / 倒车'],
  [/(^|[^A-Za-z0-9])W *[/] *S *油门 *[·・/]? *刹车/g, '$1摇杆前推油门 · 后拉刹车'],
  [/(^|[^A-Za-z0-9])W *[/] *S(?![A-Za-z0-9])/g, '$1摇杆前推 / 后拉'],
  [/(^|[^A-Za-z0-9])A *[/] *D *(转向|拐|拧旋钮)/g, '$1左右推摇杆$2'],
  [/(^|[^A-Za-z0-9])A *[/] *D(?![A-Za-z0-9])/g, '$1左右推摇杆'],
  [/按住 *W *推/g, '摇杆前推'],
  [/按住 *W(?![A-Za-z0-9])/g, '摇杆前推'],
  [/按 *(?=[WS] *(?:油门|骑|蹬车|刹|倒车))/g, ''],
  [/(^|[^A-Za-z0-9])W *(油门|骑|蹬车)/g, '$1摇杆前推$2'],
  [/往后退 *[（(] *S *[)）]/g, '摇杆后拉后退'],
  [/(^|[^A-Za-z0-9])S *(刹车|倒车|刹)/g, '$1摇杆后拉$2'],
  // 奔跑
  [/按住? *(?=Shift(?![A-Za-z]))/g, ''],
  [/(^|[^A-Za-z0-9])Shift *(跑|加速)/g, '$1摇杆推满$2'],
  [/(^|[^A-Za-z0-9])Shift(?![A-Za-z0-9])/g, '$1摇杆推满'],
  // 鼠标键（触屏没有右键：举相机 / 瞄准只留动作；左键 = 「攻击」按钮）
  [/鼠标(?=[左右]键)/g, ''],
  [/右键 *(?:[/]|或) *C *举相机/g, '举相机'],
  [/右键 *(?:[/]|或) *C(?![A-Za-z0-9])/g, '举相机'],
  [/右键 *瞄准/g, '滑动瞄准'],
  [/按住 *左键|左键 *[（(] *按住 *[)）]|左键 *按住/g, '按住' + ATK],
  [/左键 *(?:[/]|或) *E(?![A-Za-z0-9])/g, ATK],
  [/左键/g, ATK],
  // 视角
  [/用鼠标把镜头/g, '用右侧滑动把镜头'],
  [/鼠标看/g, '右侧滑动转视角'],
  [/鼠标微调/g, '滑动微调'],
  [/鼠标往下/g, '右侧往下滑'],
  [/鼠标照/g, '右侧滑动照'],
  [/(?:移动|拖动|晃)?鼠标/g, '右侧滑动'],
  // 跳 / 跳过
  [/退格(?:键)?/g, '「跳过」按钮'],
  [/空格(?:键)?/g, '「跳」按钮'],
  // E（= 「攻击」按钮）
  [/(^|[^A-Za-z0-9])[EJ] *[/] *[EJ](?![A-Za-z0-9])/g, '$1' + ATK],
  [/按住 *E(?![A-Za-z0-9])/g, '按住' + ATK],
  [/(^|[^A-Za-z0-9])E *键/g, '$1' + ATK],
  [/(^|[^A-Za-z0-9])E *(按住|互动|短按|起身|让|敲)/g, '$1' + ATK + '$2'],
  [/按 *E(?![A-Za-z0-9])/g, '按' + ATK],
  [/[（(] *E *[)）]/g, '（' + ATK + '）'],
  // 手电 / 上下车 / 换弹等没有触屏钮的键：去掉键名，只留动作词
  [/(^|[^A-Za-z0-9])F *开关手电/g, '$1开关手电'],
  [/按 *F *开手电/g, '开手电'],
  [/先按 *F(?![A-Za-z0-9])/g, '先开手电'],
  [/(手电关着|先把手电打开) *[（(] *F *[)）]/g, '$1'],
  [/按 *F *(?=上车|下车|骑)/g, ''],
  [/(^|[^A-Za-z0-9])F *(手电|下车|上车)/g, '$1$2'],
  [/ *[（(] *F *[)）]/g, ''],
  [/按 *(?=[RQCX] *(?:换弹|装填|换灭火器|格挡|闪躲))/g, ''],
  [/(^|[^A-Za-z0-9])R *(换弹|装填)/g, '$1$2'],
  [/(^|[^A-Za-z0-9])Q *换灭火器/g, '$1换灭火器'],
  [/(^|[^A-Za-z0-9])J *出拳/g, '$1' + ATK + '出拳'],
  [/(^|[^A-Za-z0-9])C *格挡/g, '$1格挡'],
  [/(^|[^A-Za-z0-9])X *闪躲/g, '$1闪躲'],
  // 收尾：去重复词、空括号、多余空格
  [/摇杆前推推/g, '摇杆前推'],
  [/摇杆推满 *[/] *摇杆推满/g, '摇杆推满'],
  [/(「攻击」按钮)(?: *(?:[/]|或) *「攻击」按钮)+/g, '$1'],
  [/左摇杆(?: *(?:[/]|或|·) *左摇杆)+/g, '左摇杆'],
  [/按 +「/g, '按「'],
  [/按按/g, '按'],
  [/(「攻击」按钮) +(?=[\u3400-\u9fff])/g, '$1'],   // 「按 E 打倒」→「按「攻击」按钮打倒」，不留空格
  [/[（(] *[)）]/g, ''],
  [/  +/g, ' '],
];
export function touchText(text, isTouch) {
  if (!isTouch || typeof text !== 'string' || !text) return text;
  const parts = text.split(/(<[^>]*>)/);   // 偶数位是文字，奇数位是标签（标签不动）
  for (let i = 0; i < parts.length; i += 2) {
    let t = parts[i]; if (!t) continue;
    for (const [re, rep] of TOUCH_RULES) t = t.replace(re, rep);
    parts[i] = t;
  }
  return parts.join('');
}
export function guideCalc(px, pz, yaw, tx, tz) {
  if (![px, pz, yaw, tx, tz].every(v => typeof v === 'number' && Number.isFinite(v))) return null;
  const dx = tx - px, dz = tz - pz, dist = Math.hypot(dx, dz);
  const sn = Math.sin(yaw), cs = Math.cos(yaw);
  const f = -dx * sn - dz * cs, r = dx * cs - dz * sn;   // 前 = (-sin, -cos)，右 = (cos, -sin)，同 updateWalk
  const relDeg = dist > 1e-9 ? Math.atan2(r, f) * 180 / Math.PI : 0;
  return { dist, relDeg };
}
export function stuckStage(elapsed, thresholds) {
  if (!Array.isArray(thresholds) || !thresholds.length || typeof elapsed !== 'number' || !Number.isFinite(elapsed)) return 0;
  let n = 0;
  for (const t of thresholds) if (typeof t === 'number' && Number.isFinite(t) && elapsed >= t) n++;
  return n;
}
const NL = String.fromCharCode(10);
function objPlain(html) {   // 目标的纯文字：去掉 <small> 里的内容和所有标签，取第一行（卡关提示第一段用）
  if (html == null) return '';
  const s = String(html).replace(/<small[^>]*>[^]*?<[/]small>/gi, '')
    .replace(/<br *[/]?>|<[/](?:div|p|li|h[1-6])>/gi, NL).replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  for (const line of s.split(NL)) { const t = line.trim(); if (t) return t; }
  return '';
}
// [guide-pure-end]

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
#lvl .sub{position:absolute;left:50%;bottom:13vh;transform:translate(-50%,6px);max-width:min(64vw,920px);padding:.3em 1.4em .38em;text-align:center;font-size:clamp(18px,calc(1.1vw + 7px),26px);line-height:1.6;letter-spacing:.02em;color:#f1f2ee;background:linear-gradient(90deg,rgba(0,0,0,0),rgba(0,0,0,.4) 14%,rgba(0,0,0,.4) 86%,rgba(0,0,0,0));text-shadow:0 1px 3px #000,0 0 2px #000;opacity:0;transition:opacity .28s ease-out,transform .28s ease-out}
#lvl .sub.on{transform:translate(-50%,0)}
#lvl .sub b{display:block;font-size:.6em;font-weight:600;letter-spacing:.2em;line-height:1.5;margin-bottom:.05em;opacity:.95}
#lvl .sub .nar{color:#cfd4cc;font-style:italic;letter-spacing:.08em}
#lvl .obj{position:absolute;right:3.5vw;top:4vh;max-width:min(30vw,420px);text-align:right;font-size:15px;line-height:1.6;color:#dfe5df;text-shadow:0 1px 4px #000,0 0 2px #000;opacity:0;transition:opacity .5s}
#lvl .obj i{display:block;font-style:normal;font-size:11px;letter-spacing:3px;color:#8fa2a0;padding-bottom:3px;margin-bottom:4px;border-bottom:1px solid rgba(143,162,160,.35)}
#lvl .obj.new{animation:lvlObjIn 1.6s ease-out}
#lvl .obj.new i{animation:lvlObjTag 1.6s ease-out}
#lvl .guide{position:absolute;right:3.5vw;top:calc(4vh + 56px);text-align:right;font-size:12px;line-height:1.5;letter-spacing:1px;color:#c9d3cd;text-shadow:0 1px 4px #000,0 0 2px #000;opacity:0;transition:opacity .4s;white-space:nowrap}
#lvl .guide b{display:inline-block;min-width:1em;margin-right:6px;text-align:center;font-weight:700;color:#e9ecef}#lvl.cine .guide{opacity:0!important}
@keyframes lvlObjIn{0%{opacity:0;transform:translateX(12px)}22%{opacity:1;transform:none}100%{opacity:1}}
@keyframes lvlObjTag{0%,40%{color:#e8c77a}100%{color:#8fa2a0}}
#lvl .hint{position:absolute;left:50%;bottom:22vh;transform:translate(-50%,4px);max-width:80vw;font-size:14px;letter-spacing:1px;color:#eef3ef;background:rgba(6,8,8,.58);border:1px solid rgba(255,255,255,.14);padding:6px 16px;border-radius:4px;opacity:0;transition:opacity .3s ease-out,transform .3s ease-out;white-space:nowrap}
#lvl .hint.on{transform:translate(-50%,0)}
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
#lvl .ld{position:absolute;left:50%;bottom:12vh;transform:translateX(-50%);width:min(360px,60vw);opacity:0;transition:opacity .5s;text-align:center;font:12px/1.6 "Courier New",monospace;letter-spacing:2px;color:#c9cfc8;pointer-events:none}
#lvl .ld.on{opacity:1}#lvl .ld small{display:block;color:#7d847e;letter-spacing:1px;min-height:1.6em}#lvl .ld b{display:block;height:2px;margin-top:6px;background:rgba(255,255,255,.12)}#lvl .ld b i{display:block;height:100%;width:0;background:#e8291c;transition:width .4s}
#lvl .photos{position:absolute;left:3vw;top:20vh;display:flex;flex-direction:column;gap:8px;transition:opacity .5s}#lvl.cine .photos{opacity:0}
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
  const NOAUD = { ev: new Proxy({}, { get: () => () => {} }), fade() {}, update() {}, stopAll() {}, configure() { return {}; }, duck() {}, ambience() {}, ambLevel() {}, phoneLine() {}, dispose() {} };
  // R2：声音分层开关（默认全开）：cfg.audio = { ambience, ducking, duckLevel, materials, events }，调试时可用 window.__audioOpts 覆盖
  const au = () => { if (!audio) { audio = createPrologueAudio(); if (audio && audio.configure) audio.configure({ ...(cfg.audio || {}), ...(window.__audioOpts || {}) }); } return audio || NOAUD; };
  L.au = au;
  const prevFar = camera.far, prevNear = camera.near, prevFov = camera.fov;
  camera.near = cfg.near || 0.04; camera.far = cfg.far || 260; camera.updateProjectionMatrix();

  // ---------------------------------------------------------------- UI
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const ui = document.createElement('div'); ui.id = 'lvl';
  ui.innerHTML = '<div class="lb t"></div><div class="lb b"></div><div class="cap"></div><div class="sub"></div>'
    + '<div class="obj"></div><div class="guide"><b>↑</b><span></span></div><div class="hint"></div><div class="act"></div><div class="toast"></div>'
    + '<div class="vf"><span></span></div><div class="photos"></div><div class="flash"></div>'
    + '<div class="card"><div class="c1"></div><div class="c2"></div><div class="c3"></div></div><div class="ovl"></div><div class="fade"></div><div class="ld"><span></span><small></small><b><i></i></b></div>';
  document.body.appendChild(ui);
  document.body.classList.add('level');
  const $ = s => ui.querySelector(s);
  const el = { cap: $('.cap'), sub: $('.sub'), obj: $('.obj'), guide: $('.guide'), hint: $('.hint'), act: $('.act'), toast: $('.toast'), fade: $('.fade'), card: $('.card'), vf: $('.vf'), photos: $('.photos'), flash: $('.flash'), ovl: $('.ovl') };
  L.el = el; L.ui = ui;
  const COLORS = cfg.colors || {};
  let subAdvance = null;
  let subToken = 0;   // R5 防重疊：每句字幕一個 token，舊句的定時隱藏不得關掉新句
  L.fgSay = 0; L.bgUntil = 0;   // 前景 say 進行數 / 背景句佔用截止時刻（performance.now）
  L.subBusy = () => L.fgSay > 0 || performance.now() < L.bgUntil;
  function showSub(who, text) {
    el.sub.innerHTML = who ? `<b style="color:${COLORS[who.replace(/（.*）/, '')] || '#fff'}">${who}</b>${text}` : `<span class="nar">${text}</span>`;
    el.sub.style.opacity = '1'; el.sub.classList.add('on');   // 呈现：说话人单独一行（小字），正文下方上浮淡入
    return ++subToken;
  }
  function hideSub(token) { if (token != null && token !== subToken) return; el.sub.style.opacity = '0'; el.sub.classList.remove('on'); }
  let objLast = '';
  // 目标换了新内容才闪一下（objSteps 勾选时同一目标反复重绘，不闪）
  // 引导层（report_c §4）：objective(t, tagOrOpts) —— 第二个参数是字符串时同以前（tag）；是对象时 { tag, target, stuck, stuckAfter, stuckHints }，都可选
  //   target：{x,z} / [x,z] / 返回它们的函数 / null（清除）→ 目标下面显示方向箭头 + 距离；换了新目标（head 变了）没带 target 就清掉旧的
  //   触屏（body.touch）时目标 / 提示 / toast / 互动提示 / 上下车提示换成触屏话术；字幕、caption、标题卡不动
  const isTouch = () => document.body.classList.contains('touch');
  const GUIDE = { target: null, stuck: null, after: null, hints: null, st: 0, fired: 0, dist: null, rel: null, on: false, txt: '', deg: NaN, near: null, top: null, topT: 0, touch: null, objHtml: null, hintCur: '', hintHtml: null };
  let objRaw = '', objTag = '目标';
  const objRender = () => { const tc = isTouch(); el.obj.innerHTML = objRaw ? `<i>${touchText(objTag, tc)}</i>${touchText(objRaw, tc)}` : ''; GUIDE.objHtml = el.obj.innerHTML; GUIDE.topT = 0; };
  const objective = (t, tagOrOpts) => {
    const o = tagOrOpts && typeof tagOrOpts === 'object' ? tagOrOpts : null;
    const tag = o ? (o.tag != null ? o.tag : '目标') : (tagOrOpts === undefined ? '目标' : tagOrOpts);
    const head = t ? tag + String(t).split('<')[0] : '';
    if (t && head !== objLast) { el.obj.classList.remove('new'); void el.obj.offsetWidth; el.obj.classList.add('new'); }
    if (!t || head !== objLast) { GUIDE.st = 0; GUIDE.fired = 0; GUIDE.stuck = GUIDE.after = GUIDE.hints = null; if (!t || !o || !('target' in o)) GUIDE.target = null; }   // 新目标 / 清空：卡关计时归零；同一目标重绘（objSteps 勾选）不重置
    if (o && t) { if ('target' in o) GUIDE.target = o.target == null ? null : o.target; if ('stuck' in o) GUIDE.stuck = o.stuck; if (Array.isArray(o.stuckAfter)) GUIDE.after = o.stuckAfter; if (Array.isArray(o.stuckHints)) GUIDE.hints = o.stuckHints; }
    objLast = head; objRaw = t; objTag = tag; objRender(); el.obj.style.opacity = t ? '1' : '0';
  };
  L.objectiveTarget = tg => { GUIDE.target = tg == null ? null : tg; };   // 只设 / 清目标点，不改文字
  // R3：hintFlash 到时后恢复关卡常驻的那句 hint（原来一律清空，取景时的“右键 / C 举相机”被一句临时提示顶掉后就没了）
  const hintShow = t => { GUIDE.hintCur = t || ''; el.hint.textContent = touchText(t || '', isTouch()); GUIDE.hintHtml = el.hint.textContent; el.hint.style.opacity = t ? '1' : '0'; el.hint.classList.toggle('on', !!t); };   // 触屏换话术；hintBase 存原文，切换触屏后下次显示自动对
  let hintT = 0, hintBase = '';
  const hint = t => { hintBase = t || ''; hintT = 0; hintShow(t); };
  const hintFlash = (t, s = 2.6) => { hintShow(t); hintT = s; };
  const toast = t => { el.toast.textContent = touchText(t, isTouch()); el.toast.style.opacity = '1'; clearTimeout(toast._t); toast._t = setTimeout(() => { el.toast.style.opacity = '0'; }, 2600); };
  function caption(t) {
    el.cap.textContent = ''; el.cap.style.opacity = '1';
    let i = 0; clearInterval(caption._t);
    caption._t = setInterval(() => { el.cap.textContent = t.slice(0, ++i) + (i < t.length ? '▌' : ''); if (i >= t.length) clearInterval(caption._t); }, 55);
  }
  const captionOff = () => { clearInterval(caption._t); el.cap.style.opacity = '0'; };
  const letterbox = on => ui.classList.toggle('cine', on);
  const fade = (on, ms = 600) => { el.fade.style.transition = `opacity ${ms}ms`; el.fade.style.opacity = on ? '1' : '0'; };
  function card(c1, c2, c3) { $('.c1').textContent = c1 || ''; $('.c2').textContent = c2 || ''; $('.c3').textContent = c3 || ''; el.card.style.opacity = '1';
    // 录制修复：标题卡按墙钟自动收起。game.js 的 dt 上限 0.05，低帧时游戏时间比墙钟慢最多 20 倍，m01 / m03 / m04 靠第一个 shot 结束再 cardOff 会残留几十秒；
    //   4.4 s 比最长的开场 shot（m04 4.2 s）长，正常帧率下仍由原来的 cardOff / setTimeout 先收；token：旧定时器不会关掉后来的新卡
    const tk = card._k = (card._k || 0) + 1; clearTimeout(card._t); card._t = setTimeout(() => { if (card._k === tk) el.card.style.opacity = '0'; }, 4400);
  }
  const cardOff = () => { clearTimeout(card._t); card._k = (card._k || 0) + 1; el.card.style.opacity = '0'; };
  Object.assign(L, { showSub, hideSub, objective, hint, hintFlash, toast, caption, captionOff, letterbox, fade, card, cardOff });
  // R2：载入呈现——黑场等 lmReady 时显示阶段文案 + 进度条（只是呈现：不等它、不拦流程；lmReady 完成或 45 s 兜底时收起）
  const ld = { el: $('.ld'), k: 0 };
  ld.el.style.zIndex = '6';   // 录制修复：载入提示显式压在黑场 .fade 之上（DOM 顺序本来就在 .fade 后面，这里兜底，防以后给 .fade 加 z-index）
  function ldStage(text, k) {
    if (L.warmed) return;
    ld.k = Math.max(ld.k, k);
    ld.el.querySelector('span').textContent = text;
    ld.el.querySelector('i').style.width = Math.round(ld.k * 100) + '%';
    const vs = voiceStatus(); ld.el.querySelector('small').textContent = vs.requested ? `配音清单 ${vs.loaded}/${vs.requested}` : '';
  }
  const ldOff = () => ld.el.classList.remove('on');
  ldStage('布置场景 · 道具与人物', 0.1);
  { // 录制修复：黑场里的载入提示不能是冻住的一行字——每秒刷新已等待秒数（配音清单进度照旧），到 lmReady 完成为止
    const t0 = performance.now(), tick = setInterval(() => { if (L.warmed || !L.active) { clearInterval(tick); return; } const vs = voiceStatus(); ld.el.querySelector('small').textContent = (vs.requested ? `配音清单 ${vs.loaded}/${vs.requested} · ` : '') + '已等待 ' + Math.round((performance.now() - t0) / 1000) + ' s'; }, 1000);
  }
  setTimeout(() => { if (!L.warmed && L.active) ld.el.classList.add('on'); }, 350);   // 缓存命中、很快就绪的关卡不闪这一下
  if (cfg.voicePrime) primeVoice(cfg.voicePrime);   // R2：开场那一两句的配音先缓冲

  // ---------------------------------------------------------------- 导演（重来时整批作废）
  function wait(sec) { if (L.skipping) return Promise.resolve(); return new Promise((res, rej) => L.timers.push({ t: sec, res, rej, ep: L.epoch })); }
  // 录制修复：黑场之后的短停顿按「游戏时间或墙钟，谁先到算谁」：正常帧率下等同 wait(sec)；低帧时 0.3 s 不会被拉成 6 s 黑场。
  //   重来 / 跳检查点时 wait 被 flushAll 拒掉，race 跟着拒，旧流程照样中止
  function waitCap(sec) { if (L.skipping) return Promise.resolve(); let h; return Promise.race([wait(sec), new Promise(r => { h = setTimeout(r, sec * 1000 + 120); })]).finally(() => clearTimeout(h)); }
  L.waitCap = waitCap;
  function until(fn) { if (fn()) return Promise.resolve(); return new Promise((res, rej) => L.conds.push({ fn, res, rej, ep: L.epoch })); }
  function tween(dur, fn, e = ease) {
    if (L.skipping || dur <= 0) { fn(1); return Promise.resolve(); }
    return new Promise((res, rej) => L.tweens.push({ t: 0, dur, fn, e, res, rej, ep: L.epoch }));
  }
  const lineDur = (text, extra = 0) => Math.max(1.4, [...text].length * 0.16) + 0.4 + extra;
  const isRadio = who => /无线电/.test(who || '');   // R2：说话人标着“（无线电）”的句子前后加按键 squelch
  async function say(who, text, extra = 0) {
    const tok = showSub(who, text); L.fgSay++;
    const a = who && L.speakers && L.speakers[who.replace(/（.*）/, '')];
    // 配音：拿到音频时长后就以它为准（字幕 / 口型 / 手势一起拉长），没配音时按字数兜底
    const voiceDur = (cfg.voice && !L.skipping) ? (cfg.voice(who, text) || 0) : 0;
    const dur = Math.max(lineDur(text, extra), voiceDur);
    const radio = isRadio(who) && !L.skipping;
    if (!L.skipping) au().duck(dur);   // R2：对白期间环境层压低
    if (radio) au().ev.squelch(true);
    // 有配音时，嘴 / 表情 / 说话动作只跟配音时长走（字幕和流程仍按 dur），音频说完人物就闭嘴
    const talkDur = voiceDur > 0 ? voiceDur : dur;
    // 口型：上一句没说完就被按掉的人先闭嘴，再让这一句的人开口（lipsync.js）
    for (const c of L.cast) if (c.mouth && c !== a) c.mouth.stop();
    if (a && a.mouth && !L.skipping) a.mouth.speak(text, talkDur);
    if (a && a.faceLife) a.faceLife.talk(talkDur);
    if (a && a.talk) a.talk(talkDur, text, voiceDur > 0 ? lastVoice(text) : null);
    if (a) converse(a, dur);
    try { if (!L.skipping) await new Promise((res, rej) => { subAdvance = res; L.timers.push({ t: dur, res, rej, ep: L.epoch }); }); }
    finally { L.fgSay = Math.max(0, L.fgSay - 1); }
    subAdvance = null; hideSub(tok); if (a && a.mouth) a.mouth.stop();
    if (radio) au().ev.squelch(false);
  }
  // 对话的身体语言：说话的人看着对方（上一个说话的人优先，否则最近的人），
  // 旁边的人看向说话的人、偶尔点头、换重心（hero-motion / motion-life 里实现）
  function converse(a, dur) {
    // 说话的人模型没加载（卢卡斯 / 达斯汀模型还在做）：旁边的人照样看向他的位置（画外音），不要谁都不理
    if (!a.ok) {
      if (!a.placed) return;
      for (const c of L.cast) if (c !== a && c.ok && c.vis && c.motion && c.motion.listen && c.pos.distanceTo(a.pos) < 7) c.motion.listen(o => a.head(o), dur, { busy: c.handBusy() });
      L.lastSpeaker = a; return;
    }
    if (!a.motion || !a.motion.listen) return;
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
  function sayBg(who, text) {
    const tok = showSub(who, text); const ep = L.epoch;
    const a = who && L.speakers && L.speakers[who.replace(/（.*）/, '')];
    // 背景台词也播配音：口型跟配音走，字幕停留取配音和字数估算里较长的
    const voiceDur = (cfg.voice && !L.skipping) ? (cfg.voice(who, text) || 0) : 0;
    const dur = Math.max(lineDur(text, 0.2), voiceDur);
    if (a && a.mouth) a.mouth.speak(text, voiceDur > 0 ? voiceDur : dur);
    if (!L.skipping) { au().duck(dur); if (isRadio(who)) { au().ev.squelch(true); setTimeout(() => { if (L.epoch === ep) au().ev.squelch(false); }, dur * 1000); } }
    L.bgUntil = performance.now() + dur * 1000;
    setTimeout(() => { if (L.epoch === ep) hideSub(tok); }, dur * 1000);
    return dur;   // R5：回傳實際佔用秒數（配音時長為準），bgChat 隊列據此串行
  }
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
    L.inCine = true; const was = L.canMove; L.canMove = false; letterbox(true); hint(''); L.camMode = 'cine'; el.act.style.opacity = '0'; el.toast.style.opacity = '0'; el.toast.textContent = ''; clearTimeout(toast._t);   // 可玩时弹的提示（清空文字：只把透明度设成 0 会有 0.6 s 淡出，过场第一个镜头还看得见）（如「怪物 · 弱点：火」）不要带进过场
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
      this.mouth = makeMouth(s.model);   // 有 jawOpen 形态键的模型才有（rpm_mouth.py 加的）
      this.faceLife = makeFace(s.model, this);
      this.talkGesture = makeTalkGesture(s.model, this, { rest: 'anim' });   // 有配音时手势 / 点头 / 眼神 / 下巴跟着声音走（talk-gesture.js；mixamo 骨架才有）   // 眨眼、眼睛看向（face-life.js；有 blinkL / blinkR 形态键或眼骨的模型才有）
      s.model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
      const src = api.scanCache.get(key);
      this.motion = src ? api.createHeroMotion(s.model, src.scene, s.mixamo ? 'mixamo' : 'scan', { randomPhase: !opts.player, armDamp: opts.armDamp, groundY: S.groundY ? groundY : null }) : null;
      this.root.updateMatrixWorld(true);
      this.headH = s.bones.head ? s.bones.head.getWorldPosition(_a).y : 1.5;
      this.findBone = n => { let b = null; this.model.traverse(o => { if (!b && o.isBone && (o.name === n || o.name.replace(/^mixamorig:?/, '') === n)) b = o; }); return b; };
    }
    get pos() { return this.root.position; }
    place(x, z, yaw) { this.root.position.set(x, groundY(x, z) + (this.yOff || 0), z); if (yaw != null) { this.root.rotation.y = yaw; this.yawT = null; } this.want = null; this.speed = 0; this.npcV = 0; this.placed = true; return this; }
    show(v) { this.root.visible = v; this.vis = v; return this; }
    face(x, z) { this.yawT = Math.atan2(x - this.pos.x, z - this.pos.z); return this; }
    faceYaw(y) { this.yawT = y; return this; }
    walkTo(x, z, speed = 1.3) {
      if (L.skipping) { this.root.rotation.y = Math.atan2(x - this.pos.x, z - this.pos.z) || this.root.rotation.y; this.place(x, z); return Promise.resolve(); }
      return new Promise((res, rej) => { this.want = { x, z, speed, res, rej, ep: L.epoch }; });
    }
    async walkPath(pts, speed = 1.3) { for (const [x, z] of pts) await this.walkTo(x, z, speed); }
    play(id, o) { return this.motion && this.motion.play(id, o); }
    hold(id, o = {}) { return this.play(id, { hold: true, instant: !!o.instant, loop: !!o.loop, rate: o.rate, fade: o.fade }); }
    release() { if (this.motion && this.motion.playing) this.motion.cancel(); return this; }
    overlay(id) { if (this.motion) this.motion.setOverlay(id); return this; }
    // 手够东西：reach('L' | 'R' | 'auto', 目标手腕位置, { dur, lean, keepRot })，目标 null 放开
    reach(side, target, o) { return this.motion && this.motion.reach ? this.motion.reach(side, target, o) : false; }
    // 坐姿抬高（椅子比坐的素材高）：胯抬 h 米、脚钉在地上；只在 sit 时生效
    seatLift(h) { if (this.motion && this.motion.seatLift) this.motion.seatLift(h); return this; }
    talk(sec, text = '', vo = null) {
      this.talkT = sec;
      // 有配音、手里没拿东西：手势 / 点头 / 眼神交给 talk-gesture（分析好音频后从当前播放位置接上）；motion-life 的片段手势这句关掉，免得两层打架
      const tg = vo && vo.el && this.talkGesture && !this.handBusy() ? this.talkGesture : null;
      const L = this.motion && this.motion.life;
      if (L) { this.lifeTalk = true; L.audioGest = !!tg; this.motion.talk(sec, text, { busy: this.handBusy() }); }
      if (!tg) { if (this.talkGesture && this.talkGesture.active) this.talkGesture.stop(); return; }
      const my = this._vt = {};
      analyseUrl(vo.url).then(an => {
        if (this._vt !== my) return;
        const el = vo.el;
        if (el.paused && !el.ended) { if (L) L.audioGest = false; return; }   // 已经被按掉了
        // 时钟：播放中跟音频走；自然播完继续按帧走（收手）；中途被停 → NaN → 收手
        tg.start(an, text, { t: el.currentTime || 0, clock: () => (el.ended ? null : el.paused ? NaN : el.currentTime) });
      }).catch(() => { if (this._vt === my && L) L.audioGest = false; });
    }
    // 手里拿着道具的那只手（说话时不让它比划）：'l' | 'r' | 'b' | ''
    handBusy() {
      let l = false, r = false;
      for (const p of this.props) {
        // 挂在头骨上、由某只手用 IK 握着的道具（电话听筒）：父骨不是手骨，按 userData.holder / side 记账
        const u = p.userData;
        if (u && u.holder === this && (u.side === 'L' || u.side === 'R')) { if (u.side === 'L') l = true; else r = true; continue; }
        const n = p.parent && p.parent.isBone ? p.parent.name : '';
        if (/left|_l$|\.l$/i.test(n)) l = true; else if (/right|_r$|\.r$/i.test(n)) r = true;
      }
      return l && r ? 'b' : l ? 'l' : r ? 'r' : '';
    }
    lookAt(target, o) { if (this.motion && this.motion.lookAt) this.motion.lookAt(target, o); return this; }
    // 没模型时按 headY（坐着约 1.1 m）估头的位置
    head(out = new THREE.Vector3()) { return this.bones && this.bones.head ? this.bones.head.getWorldPosition(out) : out.copy(this.pos).setY(this.pos.y + (this.headY || 1.5)); }
    // 手持道具：挂到手骨上，世界坐标给定姿态（第一次放好就跟着手走）
    attach(boneName, mesh, localPos = V(0, 0, 0), localRot = new THREE.Euler()) {
      const b = this.findBone ? this.findBone(boneName) : null; if (!b) { scene.add(mesh); return mesh; }
      const s = 1 / (this.model.scale.x || 1);
      mesh.position.copy(localPos).multiplyScalar(s); mesh.rotation.copy(localRot); mesh.scale.multiplyScalar(s);
      b.add(mesh); this.props.push(mesh); return mesh;
    }
    update(dt) {
      if (!this.ok) return;
      const combat = this.combat;
      if (combat && (combat.driven || combat.ai && !combat.cease || combat.arena.locks(combat))) return;
      const w = this.want; let target = 0;
      let mv = -1;   // batch2：walkTo 这一帧实际走的速度（-1 = 不是 walkTo 在推，比如玩家 / 骑车）
      if (w) {
        const dx = w.x - this.pos.x, dz = w.z - this.pos.z, d = Math.hypot(dx, dz);
        if (d < 0.06) { this.want = null; w.res(); }
        else {
          target = Math.min(w.speed, d * 2.2 + 0.25);
          this.yawT = Math.atan2(dx, dz);
          // batch2：急转弯时先转身再走 —— 朝向和行进方向差太多（> 约 70°）就原地转（交给 hero-motion 的低速转身踏步），
          // 不然身子朝着旧方向、人却往侧面 / 后面平移（螃蟹步滑行）
          const al = Math.max(0, Math.min(1, (Math.cos(angWrap(this.yawT - this.root.rotation.y)) - 0.35) / 0.6));
          const step = Math.min(d, this.speed * dt * al);
          this.pos.x += dx / d * step; this.pos.z += dz / d * step;
          mv = dt > 1e-4 ? step / dt : 0;
        }
      }
      this.speed += (target - this.speed) * Math.min(1, dt * 6);
      if (this.yawT != null) this.root.rotation.y += angWrap(this.yawT - this.root.rotation.y) * Math.min(1, dt * 6);
      if (!this.mounted) this.pos.y += (groundY(this.pos.x, this.pos.z) + (this.yOff || 0) - this.pos.y) * Math.min(1, dt * 12);
      // batch2：步态速度跟实际位移走（转身时不在原地空走、到点后不多迈 0.3 s 的「跑步机」步子）；不是 walkTo 推的就照旧用 this.speed
      if (mv >= 0 || this.npcV) { this.npcV = (this.npcV || 0) + (Math.max(mv, 0) - (this.npcV || 0)) * Math.min(1, dt * 10); if (mv < 0 && this.npcV < 0.02) this.npcV = 0; }
      const locoS = mv >= 0 || this.npcV ? this.npcV : this.speed;
      if (this.motion && this.vis) this.motion.update(dt, this.mounted ? 0 : locoS);
      // 说话：下巴 / 头的小幅点动（没有口型骨时）
      // 说话：有程序化层时手势 / 点头由 motion-life 按台词节奏做；没有时退回下巴 / 头的小幅点动
      if (this.talkT > 0) { this.talkT -= dt; if (!this.lifeTalk && this.bones && this.bones.head) { const k = Math.sin(L.t * 9.5) * 0.03 + Math.sin(L.t * 4.1) * 0.02; this.bones.head.rotateX(k); } }
    }
  }
  L.Actor = Actor;
  if (!L.api) L.api = api;   // 自动通关 / 测试脚本从 L.api 拿 state、camera（m11 以后的关卡自己挂，第一幕和 m06–m10 靠这里）
  L.actor = (key, opts) => { const a = new Actor(key, opts); L.cast.push(a); return a; };

  // ---------------------------------------------------------------- 烘焙光照（室内）
  let BK = null;
  L.propsReady = Promise.resolve(S.propsReady).catch(() => {});
  if (S.bakeRegion) {
    const base = cfg.bakeUrl || `./assets/act1/${cfg.id}`;
    // 真实道具（GLB）要先摆好，再合批 / 展第二套 UV（它们在 Blender 里当遮挡物）
    L.lmReady = L.propsReady.then(() => new Promise(done => {
      ldStage('烘焙光照 · 合批与第二套 UV', 0.35);
      BK = prepareBake(scene, S.bakeRegion);
      L.bake = BK;
      L.bakeExport = () => BK.exportForBlender(bakeLights(), S.fixtures.filter(f => f.lens).map(f => f.lens.material));
      setTimeout(done, 40000);
      const warmDone = () => { ldStage('预热着色器', 0.8); return warmShaders(renderer, scene, camera, { label: cfg.id }).then(() => done()); };
      fetch(base + '/lightmap.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(meta => {
        if (!meta || meta.hash !== BK.hash) { if (meta) console.warn('lightmap stale', cfg.id, meta.hash, BK.hash); warmDone(); return; }
        ldStage('载入光照贴图', 0.55);
        new THREE.TextureLoader().load(base + '/lightmap_0.png?v=' + meta.stamp, tex => { L.baked = BK.applyLightmap(tex, meta); warmDone(); }, undefined, () => warmDone());
      }).catch(() => warmDone());
    }));
  } else L.lmReady = L.propsReady.then(() => { ldStage('预热着色器', 0.7); return warmShaders(renderer, scene, camera, { label: cfg.id }); });
  // 录制修复：propsReady 没有超时，烘焙 40 s / 预热 30 s 兜底各管一段，叠加低帧能黑很久。整条 lmReady 加墙钟上限 25 s：
  //   到点先亮场景（L.warmed = true 后开始画），着色器在后台继续编——宁可边玩边编，也不要长时间纯黑
  L.lmReady = Promise.race([L.lmReady, new Promise(r => setTimeout(() => { if (!L.warmed) { console.warn('lmReady wall-clock cap', cfg.id); ldStage('仍在准备 · 先进入场景', 0.95); } r(); }, 25000))]);
  L.warmed = false;
  L.lmReady = L.lmReady.then(v => { L.warmed = true; ldOff(); return v; }, e => { L.warmed = true; ldOff(); });
  setTimeout(() => { L.warmed = true; ldOff(); }, 45000);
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
    if (P.combat && P.combat.arena.locks(P.combat)) return;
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
    if (ply.stepAcc > (run ? 1.05 : 0.6)) { ply.stepAcc = 0; const o = !S.indoor(p.x, p.z, p.y); au().ev.step(o, run ? 1.2 : 0.7, cfg.stepMat ? cfg.stepMat(p, o) : undefined); if (cfg.onStep) cfg.onStep(p, run); }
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
    { const u = b.mesh.userData; if (u.lens) {
      if (!L.bikeLamp) { L.bikeLamp = new THREE.SpotLight(0xfff1d6, 0, 22, 0.5, 0.55, 1.6); scene.add(L.bikeLamp, L.bikeLamp.target); }
      const night = !S.indoor(b.x, b.z, 1);
      u.lens.getWorldPosition(L.bikeLamp.position); L.bikeLamp.target.position.set(b.x + Math.sin(b.yaw) * 9, groundY(b.x, b.z), b.z + Math.cos(b.yaw) * 9);
      L.bikeLamp.intensity = night ? 38 : 0; u.lens.material.emissiveIntensity = night ? 3 : 0; } }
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
    L.myBike = null; L.mode = 'walk'; L.camMode = 'tp'; ply.camCur = null; if (L.bikeLamp) L.bikeLamp.intensity = 0;
    r.place(x ?? (b.x + Math.cos(b.yaw) * 0.6), z ?? (b.z - Math.sin(b.yaw) * 0.6), yaw ?? b.yaw);
    b.speed = 0;
  };

  // ---------------------------------------------------------------- 载具：按 F 上车 / 下车（谁是玩家谁就能上：麦克、霍普、十一……）
  //   流程照 re3（GTA3 源码重建）里行人上车的几步：走到车门（PED_SEEK_CAR）→ 对准车门（CAR_ALIGN）→ 开门（CAR_OPEN）
  //   → 坐进去（CAR_GETIN）→ 关门（CAR_CLOSEDOOR）→ 开车；下车：停稳 → 开门 → 出来（CAR_GETOUT）→ 关门。
  //   车：场景里 userData 带 seatL + door 的车（makePoliceCar、以后的 k5_police.glb）自动登记；
  //   单车：L.bikes 里没人骑、没在跑 AI 的，以及场景里摆着的单车（userData 带 crank + seat）。
  //   剧情里骑上的单车也能按 F 下（关卡想禁止就给车设 noDismount = true）；下车后剧情会等你按 F 再骑上去。
  const VEH = { cars: new Map(), bare: [], scanT: 0, busy: false, target: null, txt: '' };
  L.myCar = null;
  L.vehicles = VEH;
  const vehEl = document.createElement('div');
  vehEl.style.cssText = 'position:absolute;left:50%;bottom:4.5vh;transform:translateX(-50%);padding:6px 16px;background:rgba(8,10,14,.6);color:#f2ead8;font:15px "Microsoft YaHei",sans-serif;border-radius:4px;opacity:0;transition:opacity .2s;pointer-events:none;letter-spacing:1px;z-index:6';
  const carLocal = (c, lx, lz) => ({ x: c.x + lx * Math.cos(c.yaw) + lz * Math.sin(c.yaw), z: c.z - lx * Math.sin(c.yaw) + lz * Math.cos(c.yaw) });
  function carInfo(m) {
    let c = VEH.cars.get(m); if (c) return c;
    const u = m.userData, door = u.door || null;
    const side = u.doorSide || (door && door.position.x < 0 ? -1 : 1);
    // 门板在铰链前面还是后面：开门要往车外转
    let zp = -0.6;
    if (door) { m.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(door); const cc = door.worldToLocal(bb.getCenter(new THREE.Vector3())); if (Math.abs(cc.z) > 0.05) zp = cc.z; }
    const hx = door ? Math.abs(door.position.x) : 1.0, hz = door ? door.position.z : 0.6;
    const wheels = [];
    for (const o of m.children) if (o.isMesh && o.geometry && o.geometry.type === 'CylinderGeometry' && Math.abs(o.position.x) > 0.6 && Math.abs(o.position.z) > 1.1 && o.position.y < 0.6) wheels.push(o);
    for (const n of ['wheelFD', 'wheelFP', 'wheelRD', 'wheelRP']) { const w = m.getObjectByName(n); if (w) wheels.push(w); }
    c = { mesh: m, isCar: true, x: m.position.x, z: m.position.z, yaw: m.rotation.y, speed: 0, steer: 0, acc: 0, rider: null, wheels, door, side,
      doorSign: u.doorSign != null ? u.doorSign : (Math.sign(side * zp) || 1), seat: u.seatL.clone(), drop: u.seatDrop != null ? u.seatDrop : 0.48,
      // 上车前站在开着的车门外沿后面一点（门转开时扫不到人）；下车后站的位置同理，在门转动范围外面
      standL: new THREE.Vector3(side * (hx + 0.28), 0, hz + 2 * zp * 1.22),
      outL: new THREE.Vector3(side * (hx + 0.92), 0, u.seatL.z - 0.38),
      doorMidL: new THREE.Vector3(side * hx, 0, hz + zp),
      half: [Math.max(0.95, hx), 2.3], solid: null, light0: null };
    VEH.cars.set(m, c); return c;
  }
  function scanVehicles() {
    VEH.bare.length = 0;
    const rigged = new Set(L.bikes.map(b => b.mesh));
    for (const o of scene.children) {
      const u = o.userData; if (!u) continue;
      if (u.seatL && u.door && !u.noDrive) carInfo(o);
      else if (u.crank && u.seat && u.wheels && !rigged.has(o) && !u.noRide) VEH.bare.push(o);
    }
  }
  function seatWorld(c, out) { c.mesh.updateMatrixWorld(true); return c.mesh.localToWorld(out.copy(c.seat)); }
  function carFree(c) {
    if (c.rider || L.myCar === c) return false;
    const s = seatWorld(c, _c);
    for (const a of L.cast) if (a !== L.player && a.mounted && a.root && a.root.position.distanceTo(s) < 1.3) return false;
    return true;
  }
  function nearestVehicle(P) {
    let best = null, bd = 1e9; const p = P.pos;
    for (const c of VEH.cars.values()) {
      if (!c.mesh.parent || !c.mesh.visible || !carFree(c)) continue;
      c.x = c.mesh.position.x; c.z = c.mesh.position.z; c.yaw = c.mesh.rotation.y;   // 剧情里挪过车：以模型当前的位置为准
      const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < 3.6 && d < bd) { bd = d; best = c; }
    }
    for (const b of L.bikes) { if (b.rider || b.ai || b === L.myBike || !b.mesh.visible) continue; const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < 1.7 && d + 1 < bd) { bd = d + 1; best = b; } }
    for (const m of VEH.bare) { if (!m.visible || !m.parent) continue; const d = Math.hypot(p.x - m.position.x, p.z - m.position.z); if (d < 1.7 && d + 1 < bd) { bd = d + 1; best = { bare: m }; } }
    return best;
  }
  function carCorners(c, pad = 0) { const out = []; for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) out.push(carLocal(c, sx * (c.half[0] + pad), sz * (c.half[1] + pad))); return out; }
  // 关卡把停着的车当成一堵墙放在碰撞里：开走时拿掉（不然车撞自己、人撞空气），停下时在新位置放一块
  function takeSolids(c) {
    const cs = carCorners(c, 0.4), x0 = Math.min(...cs.map(p => p.x)), x1 = Math.max(...cs.map(p => p.x)), z0 = Math.min(...cs.map(p => p.z)), z1 = Math.max(...cs.map(p => p.z));
    for (let i = S.solids.length - 1; i >= 0; i--) { const s = S.solids[i]; if (s === c.solid || (s[0] >= x0 && s[2] <= x1 && s[1] >= z0 && s[3] <= z1)) S.solids.splice(i, 1); }
    c.solid = null;
  }
  function parkSolid(c) {
    const cs = carCorners(c, -0.05);
    c.solid = [Math.min(...cs.map(p => p.x)), Math.min(...cs.map(p => p.z)), Math.max(...cs.map(p => p.x)), Math.max(...cs.map(p => p.z))];
    S.solids.push(c.solid);
  }
  function carHits(c) {
    const pts = [[0.95, 2.25], [-0.95, 2.25], [0.95, -2.25], [-0.95, -2.25], [1, 0.9], [-1, 0.9], [1, -0.9], [-1, -0.9], [0, 2.3], [0, -2.3]];
    const dyn = L.dynSolids().filter(s => Math.hypot((s[0] + s[2]) / 2 - c.x, (s[1] + s[3]) / 2 - c.z) > 2.6);
    for (const [lx, lz] of pts) {
      const q = carLocal(c, lx, lz);
      const cb = S.carBounds || S.bounds;   // 场景只搭了一部分（m03 警局只有室内 + 车库）时，车只能在搭好的范围里开
      if (cb && (q.x < cb[0] || q.x > cb[2] || q.z < cb[1] || q.z > cb[3])) return true;
      for (const s of S.solids) if (q.x > s[0] && q.x < s[2] && q.z > s[1] && q.z < s[3]) return true;
      for (const s of dyn) if (q.x > s[0] && q.x < s[2] && q.z > s[1] && q.z < s[3]) return true;
    }
    return false;
  }
  function carPose(c, dt, thr = 0) {
    const m = c.mesh;
    m.position.set(c.x, groundY(c.x, c.z), c.z);
    // 车身随转弯侧倾、随油门刹车点头（很小的角度，只为了有重量感）
    const roll = clamp(c.steer * c.speed * 0.0045, -0.05, 0.05), pitch = clamp((c.acc || 0) * -0.0035, -0.03, 0.03);
    m.rotation.set(pitch, c.yaw, roll, 'YXZ');
    for (const w of c.wheels) { w.rotation.order = 'YXZ'; w.rotation.x += c.speed / 0.4 * dt; if (w.position.z > 0.3) w.rotation.y = c.steer * 0.5; }
    const u = m.userData;
    if (L.myCar === c) {
      if (u.headM) u.headM.emissiveIntensity = 2.5;
      if (u.tailM) u.tailM.emissiveIntensity = (thr < 0 && c.speed > 0.3) || keys.Space ? 3.2 : 0.9;
    }
    if (c.rider) { const s = seatWorld(c, _c); c.rider.root.position.set(s.x, s.y - c.drop, s.z); c.rider.root.rotation.set(0, c.yaw, 0); }
  }
  function updateCarPlayer(dt) {
    const c = L.myCar; if (!c) return;
    if (L.inCine && L.mode === 'car') { ejectCar(); return; }
    const can = L.canMove && L.mode === 'car';
    const thr = can ? ((keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0)) : 0;
    const st = can ? ((keys.KeyA ? 1 : 0) - (keys.KeyD ? 1 : 0)) : 0;
    const brake = !can || keys.Space;
    const vmax = (keys.ShiftLeft || keys.ShiftRight) ? 24 : 16, v0 = c.speed;
    if (thr > 0) c.speed += (c.speed < -0.2 ? 11 : 6.5 * Math.max(0.15, 1 - Math.max(0, c.speed) / (vmax * 1.1))) * dt;
    else if (thr < 0) c.speed -= (c.speed > 0.2 ? 11 : 3.5) * dt;
    else c.speed -= Math.sign(c.speed) * Math.min(Math.abs(c.speed), 1.8 * dt);
    if (brake) c.speed -= Math.sign(c.speed) * Math.min(Math.abs(c.speed), 13 * dt);
    if (c.speed > vmax) c.speed = Math.max(vmax, c.speed - 4 * dt);
    c.speed = Math.max(-5.5, c.speed);
    c.steer += (st - c.steer) * Math.min(1, dt * (st ? 3.5 : 5));
    // 两轴模型：轴距 2.7 m，最大转角约 34°，车速越快转角收得越小
    const maxA = 0.6 / (1 + Math.abs(c.speed) * 0.06);
    const ox = c.x, oz = c.z, oy = c.yaw;
    c.yaw += c.speed * Math.tan(c.steer * maxA) / 2.7 * dt;
    c.x += Math.sin(c.yaw) * c.speed * dt; c.z += Math.cos(c.yaw) * c.speed * dt;
    if (carHits(c)) {
      c.x = ox; c.z = oz; c.yaw = oy;
      if (Math.abs(c.speed) > 2.5) { au().ev.doorShut(); L.shake = Math.max(L.shake, Math.min(0.3, Math.abs(c.speed) * 0.018)); }
      c.speed *= -0.2;
    }
    c.acc = (c.speed - v0) / Math.max(dt, 1e-4);
    carPose(c, dt, thr);
    const P = L.player;
    if (P && L.mode === 'car' && P.motion) P.motion.update(dt, 0);
    L.engineSpeed = Math.abs(c.speed); L.engineGain = 0.5;
  }
  const doorTo = (c, a, dur) => { const a0 = c.door ? c.door.rotation.y : 0; return L.tween(dur, k => { if (c.door) c.door.rotation.y = lerp(a0, c.doorSign * a, k); }); };
  async function enterCar(c) {
    const P = L.player; VEH.busy = true; L.mode = 'enter';
    if (L.torchOn) { L.torchOn = false; if (P.motion) P.motion.setOverlay(null); }
    try {
      const m = c.mesh; c.x = m.position.x; c.z = m.position.z; c.yaw = m.rotation.y; c.speed = 0;
      // PED_SEEK_CAR：绕到驾驶侧车门；人在另一侧时先走到车头 / 车尾的角上，不穿过车身
      const dx = P.pos.x - c.x, dz = P.pos.z - c.z;
      const lp = { x: dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw), z: dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw) };
      const path = [];
      if (Math.sign(lp.x) !== c.side && Math.abs(lp.z) < c.half[1] + 0.6) {
        const ez = lp.z >= 0 ? c.half[1] + 0.9 : -(c.half[1] + 0.9);
        const a = carLocal(c, -c.side * (c.half[0] + 0.7), ez), b = carLocal(c, c.side * (c.half[0] + 0.7), ez);
        if (Math.abs(lp.x) > 0.3) path.push([a.x, a.z]);
        path.push([b.x, b.z]);
      }
      const st = carLocal(c, c.standL.x, c.standL.z); path.push([st.x, st.z]);
      await P.walkPath(path, 1.7);
      // CAR_ALIGN：转过来对着车门
      const dm = carLocal(c, c.doorMidL.x, c.doorMidL.z); P.face(dm.x, dm.z); await L.wait(0.3);
      // CAR_OPEN：伸手拉开车门
      P.hold('opendoor'); if (au().ev.carDoor) au().ev.carDoor(true); else au().ev.lockClick();
      await L.wait(0.35);
      await doorTo(c, 1.05, 0.7);
      // CAR_GETIN：侧身坐进驾驶座
      P.yawT = null; P.mounted = true; P.release(); P.hold('sit');
      const from = P.root.position.clone(), y0 = P.root.rotation.y, s = new THREE.Vector3();
      await L.tween(0.8, k => { seatWorld(c, s); P.root.position.set(lerp(from.x, s.x, k), lerp(from.y, s.y - c.drop, k), lerp(from.z, s.z, k)); P.root.rotation.y = y0 + angWrap(c.yaw - y0) * k; });
      P.hold('drive', { loop: true });
      c.rider = P; L.myCar = c;
      const u = m.userData; c.light0 = [u.headM ? u.headM.emissiveIntensity : 0, u.tailM ? u.tailM.emissiveIntensity : 0];
      // CAR_CLOSEDOOR
      await doorTo(c, 0, 0.45);
      if (au().ev.carDoor) au().ev.carDoor(false); else au().ev.doorShut();
      takeSolids(c);
      L.mode = 'car'; L.camMode = 'car'; ply.bikeCam = null;
      hintFlash('W / S 油门 · 刹车 / 倒车　A / D 转向　空格 手刹　Shift 加速　F 下车', 3.5);
    } catch (e) {
      console.warn('enterCar', e); c.rider = null; if (L.myCar === c) L.myCar = null;
      P.mounted = false; P.release(); if (c.door) c.door.rotation.y = 0; L.mode = 'walk';
    }
    VEH.busy = false;
  }
  function finishCar(c, keepCam) {
    if (!c.solid) parkSolid(c);
    const u = c.mesh.userData;
    if (c.light0) { if (u.headM) u.headM.emissiveIntensity = c.light0[0]; if (u.tailM) u.tailM.emissiveIntensity = c.light0[1]; }
    L.myCar = null; L.mode = 'walk'; if (!keepCam) { L.camMode = 'tp'; ply.camCur = null; }
    L.engineGain = 0; L.engineSpeed = 0; VEH.busy = false;
  }
  async function exitCar() {
    const c = L.myCar, P = L.player; if (!c) return;
    VEH.busy = true; L.mode = 'exit'; L.camMode = 'tp'; ply.camCur = null;
    try {
      // 先停稳（松油门 + 刹车），再开门
      await new Promise(r => L.conds.push({ fn: () => Math.abs(c.speed) < 0.3, res: r }));
      c.speed = 0;
      if (au().ev.carDoor) au().ev.carDoor(true); else au().ev.lockClick();
      await doorTo(c, 1.05, 0.55);
      // CAR_GETOUT：从座位上侧身站起来，迈到车门外
      c.rider = null; P.release(); P.hold('stand_up');
      const from = P.root.position.clone(), out = carLocal(c, c.outL.x, c.outL.z), y0 = P.root.rotation.y, yT = Math.atan2(out.x - c.x, out.z - c.z);
      await L.tween(0.9, k => { P.root.position.set(lerp(from.x, out.x, k), lerp(from.y, groundY(out.x, out.z), k), lerp(from.z, out.z, k)); P.root.rotation.y = y0 + angWrap(yT - y0) * Math.min(1, k * 1.6); });
      P.mounted = false; P.release(); P.place(out.x, out.z, yT);
      await doorTo(c, 0, 0.45);
      if (au().ev.carDoor) au().ev.carDoor(false); else au().ev.doorShut();
    } catch (e) { console.warn('exitCar', e); c.rider = null; P.mounted = false; P.release(); if (c.door) c.door.rotation.y = 0; }
    finishCar(c);
  }
  // 开着车撞进了剧情（过场开始）：直接把人放到车门外，不播动作
  function ejectCar() {
    const c = L.myCar, P = L.player; if (!c) return;
    c.rider = null; c.speed = 0; if (c.door) c.door.rotation.y = 0;
    const out = carLocal(c, c.outL.x, c.outL.z);
    if (P) { P.mounted = false; P.release(); P.place(out.x, out.z, c.yaw); }
    finishCar(c, true);
  }
  async function enterBike(t) {
    const P = L.player; VEH.busy = true; L.mode = 'enter';
    if (L.torchOn) { L.torchOn = false; if (P.motion) P.motion.setOverlay(null); }
    try {
      let b = t;
      if (t.bare) { const m = t.bare; m.rotation.set(0, m.rotation.y, 0); b = L.makeBikeRig(m, null, m.position.x, m.position.z, m.rotation.y); VEH.bare = VEH.bare.filter(x => x !== m); }
      // 站到车左边，转过来和车同向，再跨上去
      const sx = b.x - 0.55 * Math.cos(b.yaw), sz = b.z + 0.55 * Math.sin(b.yaw);
      await P.walkTo(sx, sz, 1.5);
      P.faceYaw(b.yaw); await L.wait(0.3);
      b._fEntered = true; L.mountPlayer(b);
      hintFlash('W 蹬车　S 刹车　A / D 转向　Shift 加速　F 下车', 3);
    } catch (e) { console.warn('enterBike', e); }
    if (L.mode === 'enter') L.mode = 'walk';
    VEH.busy = false;
  }
  function exitBike() { const b = L.myBike; if (!b) return; b._fEntered = false; L.dismountPlayer(); }
  function vehKey() {
    if (VEH.busy || !L.canMove || L.inCine) return false;
    if (L.mode === 'car' && L.myCar) { exitCar(); return true; }
    if (L.mode === 'bike' && L.myBike && !L.myBike.noDismount) { exitBike(); return true; }
    if (L.mode === 'walk' && VEH.target) { const t = VEH.target; VEH.target = null; if (t.isCar) enterCar(t); else enterBike(t); return true; }
    return false;
  }
  function updateVehPrompt(dt) {
    if (!vehEl.parentNode && L.ui) L.ui.appendChild(vehEl);
    VEH.scanT -= dt; if (VEH.scanT <= 0) { VEH.scanT = 1; scanVehicles(); }
    VEH.target = null; let txt = '';
    const P = L.player;
    if (!VEH.busy && P && P.ok && L.canMove && !L.inCine) {
      if (L.mode === 'car' && L.myCar) txt = '下车';
      else if (L.mode === 'bike' && L.myBike && !L.myBike.noDismount) txt = '下车';
      else if (L.mode === 'walk') { const t = nearestVehicle(P); if (t) { VEH.target = t; txt = t.isCar ? '上车' : '骑单车'; } }
    }
    const vtc = isTouch();   // 触屏没有 F 钮：只显示动作词（经 touchText），不画键帽；切换触屏也要重画
    if (txt !== VEH.txt || vtc !== VEH.txtTouch) { VEH.txt = txt; VEH.txtTouch = vtc; if (txt) vehEl.innerHTML = vtc ? touchText(txt, true) : '<kbd>F</kbd> ' + txt; vehEl.style.opacity = txt ? '1' : '0'; }
  }
  L.vehKey = vehKey;
  L.vehDebug = () => ({ mode: L.mode, busy: VEH.busy, target: VEH.target ? (VEH.target.isCar ? 'car' : 'bike') : null, cars: VEH.cars.size, bare: VEH.bare.length, bikes: L.bikes.length,
    car: L.myCar ? { x: +L.myCar.x.toFixed(2), z: +L.myCar.z.toFixed(2), yaw: +L.myCar.yaw.toFixed(2), speed: +L.myCar.speed.toFixed(2) } : null,
    bike: L.myBike ? { x: +L.myBike.x.toFixed(2), z: +L.myBike.z.toFixed(2), speed: +L.myBike.speed.toFixed(2) } : null,
    p: L.player ? [+L.player.pos.x.toFixed(2), +L.player.pos.y.toFixed(2), +L.player.pos.z.toFixed(2)] : null, mounted: L.player ? !!L.player.mounted : null });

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
    if (best) { const tc = isTouch(), lb = typeof best.label === 'function' ? best.label() : best.label; el.act.innerHTML = `<kbd>${tc ? '攻击' : 'E'}</kbd>${touchText(lb, tc)}`; el.act.style.opacity = '1'; }   // 触屏：键帽写「攻击」（触屏互动就是攻击钮 = KeyE）
    else el.act.style.opacity = '0';
  }
  L.use = () => { if (actCur) { const it = actCur; actCur = null; el.act.style.opacity = '0'; it.use(it); return true; } useMiss(); return false; };
  // R3：按 E 没东西可用时说原因（原来没任何反应）：附近有能用的东西，但还不够近 / 没对着它。cfg.useMiss === false 关掉
  let useMissT = 0;
  function useMiss() {
    if (cfg.useMiss === false || !L.canMove || L.inCine || L.mode === 'vf' || !L.player) return;
    const tn = performance.now(); if (tn - useMissT < 1500) return;
    const fwd = camera.getWorldDirection(_a); fwd.y = 0; fwd.normalize();
    const src = L.mode === 'bike' && L.myBike ? _c.set(L.myBike.x, 0, L.myBike.z) : _c.copy(L.player.pos);
    // A线：原缺陷 —— 只按绝对距离挑最近，密集处背后的近物抢走提示；范围 2.5r+1 过大。
    //   现在：候选 d < min(2.5r+1, r+2)；按 cosA（同 updateInteract）分层 —— 对着但还远 = 0、够近但没对着 = 1、其余 = 2；层内 score = d/r − cosA·0.3 取最小
    let best = null, bt = 9, bs = 1e9, bd = 0, bIn = true;
    for (const it of L.interact) {
      if (!it.on()) continue;
      const p = typeof it.pos === 'function' ? it.pos(_b) : _b.copy(it.pos);
      const dx = p.x - src.x, dz = p.z - src.z, d = Math.hypot(dx, dz);
      if (d >= Math.min(it.r * 2.5 + 1, it.r + 2)) continue;
      const cosA = d > 0.25 ? (dx * fwd.x + dz * fwd.z) / d : 1, inCone = cosA >= Math.cos(it.cone);
      const tier = inCone && d > it.r ? 0 : d <= it.r && !inCone ? 1 : 2, sc = d / it.r - cosA * 0.3;
      if (tier < bt || (tier === bt && sc < bs)) { bt = tier; bs = sc; bd = d; bIn = inCone; best = it; }
    }
    if (!best) return;
    useMissT = tn;
    const lb = String(typeof best.label === 'function' ? best.label() : best.label).replace(/（.*）/, '').replace(/[“”]/g, '');
    // A线：原来只分“远 / 没对着”两种；现在按实际失败原因 —— 只远 / 只没对着 / 两者都
    const far = bd > best.r;
    hintFlash(far && !bIn ? `离「${lb}」还远 — 走近一点、转过来对着它再按 E` : far ? `离「${lb}」还远 — 再走近一点按 E` : `转过来对着「${lb}」再按 E`, 2.2);
  }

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
    } else hintFlash(photoWhy() || cfg.photoMiss || '这张没拍到要的东西 — 靠近一点，把它放在取景框中间', 2.2);
  }
  // R3：没拍到时说具体原因（原来一律“没拍到”）：挑离画面中心最近的未拍目标，按 不在画面 / 太远 / 太近 / 偏框边 / need 不满足 判
  function photoWhy() {
    // A线：原缺陷 —— 只按离画面中心的距离挑，太远的居中目标抢走“只差开手电”的目标。
    //   现在每个目标先判 viewOk / distOk / frameOk / needOk 分层：只差 need = 0、只偏框 = 1、只距离不对 = 2、不在画面 = 3、多项不对 = 4；
    //   score = tier·10 + 中心距 + (在身后 ? 10 : 0) + d·0.02 取最小。下面文案顺序不变，tier 0 自然落到 needMsg
    let best = null, bs = 1e9;
    for (const t of L.photoTargets) {
      if (t.done || (t.on && !t.on())) continue;
      const p = typeof t.pos === 'function' ? t.pos(V()) : t.pos.clone();
      const q = p.clone().project(camera), d = p.distanceTo(camera.position), f = t.frame || 0.45, behind = q.z > 1;
      const viewOk = q.z <= 1 && Math.abs(q.x) <= 1.2 && Math.abs(q.y) <= 1.2;
      const distOk = d >= (t.minD || 0.3) && d <= (t.maxD || 4);
      const frameOk = Math.abs(q.x) <= f && Math.abs(q.y) <= f;
      const needOk = !t.need || t.need();
      const tier = !viewOk ? 3 : distOk && frameOk ? 0 : distOk && needOk ? 1 : frameOk && needOk ? 2 : 4;
      const s = tier * 10 + Math.hypot(q.x, q.y) + (behind ? 10 : 0) + d * 0.02;
      if (s < bs) { bs = s; best = { t, d, q }; }
    }
    if (!best) return '';
    const { t, d, q } = best, f = t.frame || 0.45, mx = t.maxD || 4;
    if (q.z > 1 || Math.abs(q.x) > 1.2 || Math.abs(q.y) > 1.2) return `取景框里没有要拍的东西 — 转过去找「${t.label}」`;
    if (d > mx) return `太远了（${d.toFixed(1)} m）— 走近到 ${mx.toFixed(1)} m 以内再拍「${t.label}」`;
    if (d < (t.minD || 0.3)) return `贴得太近 — 退后一步再拍「${t.label}」`;
    if (Math.abs(q.x) > f || Math.abs(q.y) > f) return `「${t.label}」偏到框边了 — 往${Math.abs(q.x) > Math.abs(q.y) ? (q.x > 0 ? '右' : '左') : (q.y > 0 ? '上' : '下')}转一点，放在框中间`;
    if (t.need && !t.need()) return t.needMsg || `这样拍不清「${t.label}」— 换个角度再拍`;
    return '';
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
    } else if ((L.camMode === 'bike' && L.myBike) || (L.camMode === 'car' && L.myCar)) {
      const b = L.camMode === 'car' ? L.myCar : L.myBike, isCar = L.camMode === 'car';
      // 追尾镜头：车后 3.4 m、高 1.7 m；玩家可以用鼠标暂时环视，松开后回到车尾
      if (performance.now() - (state.lookT || 0) > 900) state.yaw += angWrap((b.yaw + Math.PI) - state.yaw) * Math.min(1, dt * 2.2);
      state.pitch = clamp(state.pitch, -0.6, 0.35);
      const dist = (isCar ? 6.2 : 3.3) + Math.abs(b.speed) * (isCar ? 0.06 : 0.08), cp = Math.cos(state.pitch - 0.12);
      const vx = -Math.sin(state.yaw) * cp, vz = -Math.cos(state.yaw) * cp, vy = Math.sin(state.pitch - 0.12);
      const pv = _b.set(b.x, groundY(b.x, b.z) + (isCar ? 1.9 : 1.35), b.z);
      let d = dist; for (let k = 0; k < 10; k++) { const x = pv.x - vx * d, z = pv.z - vz * d; let hit = false; for (const s of S.solids) if (x > s[0] - 0.12 && x < s[2] + 0.12 && z > s[1] - 0.12 && z < s[3] + 0.12) { hit = true; break; } if (!hit) break; d *= 0.82; }
      const want = _c.set(pv.x - vx * d, Math.max(pv.y - vy * d, groundY(pv.x - vx * d, pv.z - vz * d) + 0.4), pv.z - vz * d);
      // 开车：车在室内（车库）时镜头不出墙、不进天花板 —— 和过肩镜头一样，镜头和车必须在墙的同一边
      if (isCar) { const inn = S.indoor(pv.x, pv.z, pv.y - 0.5); for (let k = 0; k < 14 && inn !== S.indoor(pv.x - vx * d, pv.z - vz * d, pv.y - 0.5); k++) d *= 0.82;
        want.set(pv.x - vx * d, Math.max(pv.y - vy * d, groundY(pv.x - vx * d, pv.z - vz * d) + 0.4), pv.z - vz * d);
        if (inn && S.ceilingAt) want.y = Math.min(want.y, S.ceilingAt(want.x, want.z) - 0.25); if (inn) ply.bikeCam = null; }
      if (!ply.bikeCam) ply.bikeCam = want.clone(); else ply.bikeCam.lerp(want, Math.min(1, dt * 6));
      camera.position.copy(ply.bikeCam); camera.up.set(0, 1, 0);
      camera.lookAt(pv.x - vx * -6, pv.y - 0.25, pv.z - vz * -6);
      camera.fov += (fovOf((isCar ? 24 : 26) - Math.min(6, Math.abs(b.speed) * (isCar ? 0.25 : 0.6))) - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
      post.uniforms.uAperture.value += (0.02 - post.uniforms.uAperture.value) * Math.min(1, dt * 3);
      post.uniforms.uFocus.value = d + 0.5;
    } else if (P) {
      // 第三人称过肩；室内贴墙时镜头拉近、不穿墙、不穿天花板；镜头和人必须在墙的同一边
      state.pitch = clamp(state.pitch, -0.95, 0.55);
      const p = P.pos, inn = S.indoor(p.x, p.z, p.y + 1);
      const want = (inn ? (cfg.camIn || 2.1) : (cfg.camOut || 2.9)) + (VEH.target ? (VEH.target.isCar ? 2.2 : 1.3) : 0);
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
      // 身后被墙挡住、镜头被迫贴近时：往上抬、往下俯，越过肩膀看人和前方（不再贴着后背 / 后脖子）
      const short = Math.max(0, want - ply.camCur), lift = Math.min(0.75, short * 0.35);
      let cy = pv.y - vy * ply.camCur + lift;
      if (inn && S.ceilingAt) cy = Math.min(cy, S.ceilingAt(p.x, p.z) - 0.2);
      cy = Math.max(cy, groundY(pv.x - vx * ply.camCur, pv.z - vz * ply.camCur) + 0.25);
      camera.position.set(pv.x - vx * ply.camCur, cy, pv.z - vz * ply.camCur);
      camera.up.set(0, 1, 0);
      // 镜头被墙逼近、抬高以后：直接对准人（站在载具旁时对准人和载具之间），保证主角和载具都在画面里
      if (lift > 0.05) {
        const tg = _c.copy(P.pos).setY(P.pos.y + P.headH * 0.7), vt = VEH.target;
        const vp = vt ? (vt.isCar ? vt.mesh.position : vt.mesh ? vt.mesh.position : vt.bare ? vt.bare.position : null) : null;
        if (vp) tg.lerp(_a.set(vp.x, vp.y + 0.6, vp.z), 0.4);
        camera.lookAt(tg);
      } else camera.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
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
    cardOff(); captionOff();   // 录制修复：被打断的标题卡 / caption 不带进新检查点（下一行 fade 本来就先黑后亮）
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
    au().stopAll(); au().dispose();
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
    if (e.code === 'KeyF' && !e.repeat && L.vehKey()) return true;   // 载具优先：车 / 单车旁边按 F 上下车，其他地方 F 照旧开关手电
    if (e.code === 'KeyF' && !e.repeat && L.torchAllowed) { L.torchOn = !L.torchOn; au().ev.torch(L.torchOn); if (L.player && L.player.motion && L.mode !== 'vf') L.player.motion.setOverlay(L.torchOn ? 'flashlight' : null); return true; }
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

  // ---------------------------------------------------------------- 引导：目标箭头 + 距离、卡关渐进提示（L.frame 里每帧调，dt 累计，不用定时器）
  const STUCK_AT = [45, 90, 150];
  const _gd = new THREE.Vector3();
  const gB = el.guide.querySelector('b'), gS = el.guide.querySelector('span');
  const guideThr = () => GUIDE.after || (cfg.guide && Array.isArray(cfg.guide.stuckAfter) ? cfg.guide.stuckAfter : STUCK_AT);
  const guideStuckOn = () => GUIDE.stuck !== false && !(cfg.guide && cfg.guide.stuck === false);
  function guidePos() {   // 玩家位置：骑车 / 开车用车的位置，否则走路的人；拿不到就 null（不显示）
    if (L.mode === 'bike' && L.myBike) return [L.myBike.x, L.myBike.z];
    if (L.mode === 'car' && L.myCar) return [L.myCar.x, L.myCar.z];
    const p = L.player && L.player.pos; return p ? [p.x, p.z] : null;
  }
  function guideTarget() {   // target 是函数就每帧调；抛错 / 返回无效值 = 不显示
    const tg = GUIDE.target; if (tg == null) return null;
    let v; try { v = typeof tg === 'function' ? tg() : tg; } catch (e) { return null; }
    if (Array.isArray(v)) return [v[0], v[1]];
    return v && typeof v === 'object' ? [v.x, v.z] : null;
  }
  function guideYaw() {   // 按镜头实际朝向算（开车 / 骑车时镜头不一定跟 state.yaw）；镜头竖直时退回 state.yaw
    camera.getWorldDirection(_gd);
    return Math.hypot(_gd.x, _gd.z) > 1e-4 ? Math.atan2(-_gd.x, -_gd.z) : state.yaw;
  }
  function guideStuckText(i) {
    const cust = GUIDE.hints || (cfg.guide && Array.isArray(cfg.guide.stuckHints) ? cfg.guide.stuckHints : null);
    if (cust && cust[i] != null) { try { const c = cust[i]; return typeof c === 'function' ? c({ dist: GUIDE.dist, objective: objPlain(objRaw) }) : String(c); } catch (e) { return ''; } }
    if (i === 0) { const t = objPlain(objRaw); return t ? '目标：' + t : ''; }
    if (i === 1) return GUIDE.dist != null ? `跟着箭头走 — 还剩约 ${Math.round(GUIDE.dist)} m` : '卡住了？靠近能互动的东西，屏幕中间会出现提示';
    if (i === 2) return '操作：W/A/S/D 走 · Shift 跑 · 鼠标看 · 对着东西按 E';
    return '';
  }
  function updateGuide(dt) {
    const tc = isTouch();
    if (tc !== GUIDE.touch) {   // 触屏开关切换：当前目标 / 常驻提示按新模式重画（关卡自己直接改过 DOM 的不碰）
      if (GUIDE.touch !== null) {
        if (objRaw && el.obj.innerHTML === GUIDE.objHtml) objRender();
        if (GUIDE.hintCur && el.hint.textContent === GUIDE.hintHtml) hintShow(GUIDE.hintCur);
      }
      GUIDE.touch = tc;
    }
    // 方向箭头 + 距离
    let g = null;
    if (objRaw && GUIDE.target != null) { const p = guidePos(), t = guideTarget(); if (p && t) g = guideCalc(p[0], p[1], guideYaw(), t[0], t[1]); }
    GUIDE.dist = g ? g.dist : null; GUIDE.rel = g ? g.relDeg : null;
    if (g && L.canMove && !L.inCine) {
      const near = g.dist < 2, m = Math.round(g.dist), txt = near ? `已到附近 · ${m} m` : `${m} m`;
      if (near !== GUIDE.near) { GUIDE.near = near; gB.textContent = near ? '●' : '↑'; gB.style.transform = ''; GUIDE.deg = NaN; }
      if (!near && !(Math.abs(g.relDeg - GUIDE.deg) < 0.5)) { GUIDE.deg = g.relDeg; gB.style.transform = `rotate(${g.relDeg.toFixed(1)}deg)`; }
      if (txt !== GUIDE.txt) { GUIDE.txt = txt; gS.textContent = txt; }   // 文字只在整数米变了才写
      GUIDE.topT -= dt;
      if (GUIDE.topT <= 0) { GUIDE.topT = 1; const top = el.obj.offsetTop + el.obj.offsetHeight + 4; if (top !== GUIDE.top) { GUIDE.top = top; el.guide.style.top = top + 'px'; } }   // 贴在目标框下面（目标重绘后 / 每秒量一次）
      if (!GUIDE.on) { GUIDE.on = true; el.guide.style.opacity = '1'; }
    } else if (GUIDE.on) { GUIDE.on = false; el.guide.style.opacity = '0'; }
    // 卡关渐进提示：同一目标持续期间计时，过场 / 不能动时暂停；每级只出一次
    if (!objRaw || !guideStuckOn() || !L.canMove || L.inCine) return;
    GUIDE.st += dt;
    if (stuckStage(GUIDE.st, guideThr()) > GUIDE.fired && hintT <= 0) {   // 关卡自己的 hintFlash 还在显示就等它结束，不盖掉；不改 hintBase
      const msg = guideStuckText(GUIDE.fired++);
      if (msg) hintFlash(msg, 4);
    }
  }
  L.guideDebug = () => ({ target: GUIDE.target != null, dist: GUIDE.dist == null ? null : +GUIDE.dist.toFixed(2), relDeg: GUIDE.rel == null ? null : +GUIDE.rel.toFixed(1),
    stuckElapsed: +GUIDE.st.toFixed(2), stuckStage: stuckStage(GUIDE.st, guideThr()), fired: GUIDE.fired, shown: GUIDE.on, stuckOn: guideStuckOn() });

  // ---------------------------------------------------------------- 每帧
  L.frame = dt => {
    if (!L.active) return;
    L.t += dt;
    for (let i = L.timers.length - 1; i >= 0; i--) { const x = L.timers[i]; x.t -= dt; if (x.t <= 0) { L.timers.splice(i, 1); x.res(); } }
    for (let i = L.tweens.length - 1; i >= 0; i--) { const x = L.tweens[i]; x.t += dt; const k = Math.min(1, x.t / x.dur); x.fn(x.e(k)); if (k >= 1) { L.tweens.splice(i, 1); x.res(); } }
    for (let i = L.conds.length - 1; i >= 0; i--) { const x = L.conds[i]; if (x.fn()) { L.conds.splice(i, 1); x.res(); } }
    if (hintT > 0) { hintT -= dt; if (hintT <= 0) hintShow(hintBase); }
    for (const a of L.cast) if (a !== L.player && !a.mounted) a.update(dt);
    for (const a of L.cast) if (a !== L.player && a.mounted && a.motion && a.vis) a.motion.update(dt, 0);
    for (const b of L.bikes) if (b !== L.myBike) { b.dt = dt; if (b.ai) b.ai(dt, b); bikePose(b); }
    if (L.mode === 'bike') updateBikePlayer(dt); else { if (L.myCar) updateCarPlayer(dt); if (L.mode !== 'car') updateWalk(dt); }
    if (cfg.update) cfg.update(dt);
    // 口型 / 眨眼 / 眼骨必须在所有动画之后（主角的 motion.update 在 updateWalk 里、骑车的人在上面那行、关卡自己的 cfg.update 也会动骨头）：
    //   以前在 updateWalk 之前做，主角的眼睛按上一帧的头算，动作里头转得快时眼球落后一帧、抖
    for (const a of L.cast) { if (a.talkGesture && a.vis) a.talkGesture.update(dt); if (a.mouth) a.mouth.update(dt); if (a.faceLife && a.vis) a.faceLife.update(dt); }   // talk-gesture 在眼睛之前（眼睛按它转过的头算）   // 主角、骑车的人也要动嘴、眨眼
    updateCamera(dt);
    updateLights(dt);
    updateInteract();
    updateVehPrompt(dt);
    updateGuide(dt);
    { const outd = !S.indoor(camera.position.x, camera.position.z, camera.position.y);
      au().update(dt, { charge: 0, strain: 0, tk: false, outdoor: outd, vanSpeed: L.engineSpeed || 0, vanGain: L.engineGain || 0, heart: L.heart || 0, amb: cfg.amb ? (outd ? cfg.amb.out : cfg.amb.in) : undefined }); }   // R2：amb = 环境底噪档位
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
