// lv-m33a-m34.js — 第五幕 m33a–m33e、m34（E 批）
//   m33a 封口款（南希）：车里看附页、银行钟 → 营业厅比对箱号、夺下封口款、钱箱交给乔纳森、拿账页、警报 → 退到车上 → 第一辆巡逻车
//       检查点：car | counter（柜台事件前）| out（出银行后）
//   m33b 甩掉警察（南希驾驶）：警星 + 追逐条 → 两次车流事件（路口横穿、桥上卡车）→ 搜索（被巡逻单位看见就重来）→ 警星归零
//       检查点：chase | search
//   m33c 武装国度（南希）：商店界面一次付款 → 普通箱上车、RPG 和弹药进体育馆外设备间、登记两格 → 电影院招牌
//       检查点：shop | stash | cinema
//   m33d 取回装备箱（南希 → 乔纳森）：影院外冲突、乔纳森被带走 → 警局讯问桌（普通箱被扣）→ 体育馆走廊 → 回警局取回原箱和灭火器 → 后门
//       检查点：fight | station | gym | retrieve
//   m33e 巴勒帮（乔纳森 → 南希）：后巷堵截 → 货场追车（无警星）→ 道口被逼停、货柜间交火（灭火器、箱子被拖走倒计时）→ 皮卡逃走 → 回体育馆
//       检查点：alley | stopped（被逼停后）| after（交火结束后）
//   m34 对质（霍普）：回执和两张即显照片 → 布伦纳叫回外勤 → 两人对话、锁环压力 → 关停页 → 移交许可、钥匙配置页、撤离条件
//       检查点：evidence | talk | page | sign
import * as THREE from './vendor/three.module.min.js';
import { createLevel, V, clamp, lerp, ease } from './levelkit.js';
import { buildSet, SP } from './set-m33a-m34.js';
import { makeKit, makeTpCam, handsFree, dynRes, guardShots, boot, chain, views, head, reach, armRig, bone, tint, attachBand, goto, makeMarker, angWrap } from './lv-m21m27.js';
import { makeDriver, makeChaser, makeGunfight, makePistol, pedChaseSpeed } from './kit-action.js';
import { CombatArena, FIGHTERS, startDuel } from './combat.js';

const COLORS = { '南希': '#f0b8a0', '乔纳森': '#c8b8e8', '调度': '#c8d0ff', '霍普': '#e8c878', '乔伊斯': '#ffb0a6', '布伦纳': '#d8d8d8', '巴勒帮头目': '#ff9a8a', '头目': '#ff9a8a', '鲍威尔': '#bfe6c8', '卡拉汉': '#bfe6c8', '史蒂夫': '#a8d8ff' };
const _a = new THREE.Vector3();
function baseCfg(id, CPS, o) { return { id, colors: COLORS, firstCp: CPS[0], build: r => buildSet(id, r), expoIn: 1.3, expoOut: 2.4, camIn: 2.0, walkSpeed: 1.45, runSpeed: 3.8, ...o }; }
export function createMission(api) {
  const f = { m33a: levelM33a, m33b: levelM33b, m33c: levelM33c, m33d: levelM33d, m33e: levelM33e, m34: levelM34 }[api.mission] || levelM33a;
  return f(api);
}
// 乔纳森：用 mike_real 的扫描模型，个子拉高一点；史蒂夫：mike 模型拉高、换颜色（通用人物换角色，不加新模型）
function jonathan(L) { const a = L.actor('mike_real', { name: '乔纳森', armDamp: 0.45 }); if (a.ok) a.root.scale.setScalar(1.13); return a; }
function toHand(actor, side, mesh, off = V(0, -0.03, 0.06)) { const h = bone(actor, side === 'l' ? 'LeftHand' : 'RightHand', side === 'l' ? 'hand_l' : 'hand_r'); if (!h) return; if (mesh.parent) mesh.parent.remove(mesh); const s = 1 / ((actor.model.scale.x || 1) * (actor.root.scale.x || 1)); mesh.position.copy(off).multiplyScalar(s); mesh.rotation.set(0, 0, 0); mesh.scale.setScalar(s); h.add(mesh); }
function fromHand(L, mesh) { if (mesh.parent) mesh.parent.remove(mesh); mesh.scale.setScalar(1); L.scene.add(mesh); }
// 车里的座位：车头朝 +z，左前是驾驶位（局部 +x）
function seat(car, side, out) { const yaw = car.rotation.y, lx = side === 'l' ? 0.38 : -0.38, lz = -0.25; out.set(car.position.x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, 0, car.position.z - Math.sin(yaw) * lx + Math.cos(yaw) * lz); return out; }
function sitIn(a, car, side) { const p = seat(car, side, V()); a.place(p.x, p.z, car.rotation.y); a.yOff = 0.08; a.hold('sit', { instant: true, loop: true }); }

// =====================================================================
//  m33a · 封口款（南希）19:48
// =====================================================================
function levelM33a(api) {
  const P = SP.m33a;
  const CPS = ['car', 'counter', 'out'];
  let L, K;
  const W = { fight: null, manualCombat: false, said: {}, matched: null, grab: false, boxGo: false, boxGiven: false, ledgerGo: false, ledger: false, alarm: false, inCarGo: false, nR: 0, nPt: V(), jR: 0, jPt: V(), cR: 0, cPt: V() };
  const cfg = baseCfg('m33a', CPS, {
    expoIn: 1.3, expoOut: 2.6, camIn: 2.1,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onKey(e) {
      if (!W.fight || L.inCine || K.failOn || e.repeat) return false;
      if (e.code === 'KeyJ' || e.code === 'KeyE') { joinFight(); bankArena.press(W.fight.a, state.yaw + Math.PI); return true; }
      if (e.code === 'KeyC') { joinFight(); return true; }
      if (e.code === 'KeyX') { joinFight(); bankArena.dodge(W.fight.a, state.yaw + Math.PI); return true; }
      if (/^Key[WASD]$/.test(e.code)) joinFight();
      return false;
    },
    onMouse(e) {
      if (W.fight && !L.inCine && !K.failOn && e.button === 0) { joinFight(); bankArena.press(W.fight.a, state.yaw + Math.PI); return true; }
      return K.onMouse(e);
    },
    onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { matched: W.matched, grab: W.grab, boxGiven: W.boxGiven, ledger: W.ledger, alarm: W.alarm, fight: W.fight && { nanxi: W.fight.a.state, opponent: W.fight.b.state, winner: W.fight.winner?.actor.key } }, nancy: nancy.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatCar, beatCounter, beatOut], 'm33b', 'm33a');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const nancy = L.actor('nancy', { player: true, name: '南希' });
  const jon = jonathan(L);
  const contractor = L.actor('brenner', { name: '承包商' });
  const teller = L.actor('claudia', { name: '柜员' });
  tint(contractor, 0.32); attachBand(contractor); tint(teller, 1.0, 0xd8c8e0);
  L.setPlayer(nancy); L.speakers = { '南希': nancy, '乔纳森': jon };
  const devPreview = api.dev && new URLSearchParams(location.search).get('combatOpponent') === 'brenner';
  const opponentKey = devPreview ? 'brenner' : 'police';
  const officer = api.scanCache.has(opponentKey) ? L.actor(opponentKey, { name: devPreview ? '布伦纳' : '警员' }) : null;
  if (officer) { officer.hp = 100; officer.show(false); }
  nancy.hp = 100;
  const bankArena = new CombatArena({
    ground: (x, z) => S.groundY ? S.groundY(x, z) : 0,
    blocked(x, z) {
      if (x < P.bounds[0] || x > P.bounds[2] || z < P.bounds[1] || z > 2.5) return true;
      for (const s of S.solids) if (x >= s[0] - 0.24 && x <= s[2] + 0.24 && z >= s[1] - 0.24 && z <= s[3] + 0.24) return true;
      return false;
    },
    onHit(v, _a, blocked) { au().ev.thud(blocked ? 0.22 : 0.6); L.shake = blocked ? 0.02 : 0.06; },
  });
  function endFight() {
    if (W.fight) { bankArena.remove(W.fight.a); bankArena.remove(W.fight.b); }
    W.fight = null;
    W.manualCombat = false;
  }
  function joinFight() {
    if (W.manualCombat || !W.fight || W.fight.loser) return;
    W.manualCombat = true;
    W.fight.a.ai = false;
    handsFree(L);
    state.yaw = nancy.root.rotation.y - Math.PI;
  }
  const NR = armRig(nancy, 'r'), JR = armRig(jon, 'r'), CR = armRig(contractor, 'r');
  const mark = makeMarker(L);
  // 附页（南希手里）、价目单（乔纳森手里）
  const attach = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.2), new THREE.MeshStandardMaterial({ color: 0xf2eddf, roughness: 0.9, side: THREE.DoubleSide })); L.scene.add(attach);
  const BOX0 = {}; for (const k in S.cashBoxes) BOX0[k] = S.cashBoxes[k].g.position.clone(); const LED0 = S.ledger.position.clone();
  L.warmViews = views([[-5.1, 1.25, -1.6, -5.6, 1.1, -2.6], [-4.6, 1.2, -2.0, 4.6, 4.2, 5.7], [0, 2.2, 7.4, 0, 1.2, 15], [1.2, 1.5, 13.0, 1.1, 1.2, 14.6], [0, 1.6, 9, 0, 1.3, 6], [10, 1.2, 2.0, 30, 1.0, -1]]);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    endFight();
    nancy.hp = 100;
    if (officer) { officer.hp = 100; officer.release(); officer.yOff = 0; officer.show(false); }
    for (const a of [nancy, jon, contractor, teller]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.said = {}; W.nR = W.jR = W.cR = 0; W.boxGo = false; W.ledgerGo = false; W.inCarGo = false;
    for (const k in S.cashBoxes) { fromHand(L, S.cashBoxes[k].g); S.cashBoxes[k].g.position.copy(BOX0[k]); S.cashBoxes[k].g.visible = true; }
    S.ledger.position.copy(LED0); S.ledger.visible = true; S.alarm.I = 0; S.police.visible = false; S.copLight.I = S.copLight2.I = 0;
    contractor.place(P.contractor[0], P.contractor[1], Math.PI); teller.place(P.teller[0], P.teller[1], Math.PI);
    fromHand(L, attach); attach.visible = false;
    if (at === 0) { W.matched = null; W.grab = false; W.boxGiven = false; W.ledger = false; W.alarm = false; sitIn(nancy, S.car, 'r'); sitIn(jon, S.car, 'l'); state.yaw = 0; }
    else if (at === 1) { W.matched = null; W.grab = false; W.boxGiven = false; W.ledger = false; W.alarm = false; nancy.place(-0.6, 9.0, 0); jon.place(0.6, 8.8, 0); state.yaw = Math.PI; state.pitch = -0.05; }
    else { W.matched = 'A'; W.grab = true; W.boxGiven = true; W.ledger = true; W.alarm = true; S.cashBoxes.A.g.visible = false; S.ledger.visible = false; nancy.place(0.3, 5.0, Math.PI); jon.place(-0.8, 5.2, Math.PI); state.yaw = 0; state.pitch = -0.05; }
    L.dynSolids = () => [];
  }
  // ---------------------------------------------------------------- 1【演出 18 秒】副驾驶近景移焦至对街的银行钟
  async function beatCar(first) {
    L.phase = 'm33a-1'; L.cp = 'car';
    if (first) { await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '封口款', '霍金斯镇银行外 · 11 月 9 日 19:48');
      const c = S.car.position;
      await L.shot({ pos: V(c.x + 0.25, 1.15, c.z + 1.2), look: V(c.x + 0.9, 0.95, c.z + 0.3), mm: 35, dur: 2.2, ap: 0.25 });
      L.cardOff();
      // 南希把附页按在仪表台上，指给乔纳森看款项编号
      attach.visible = true; attach.position.set(c.x + 1.05, 0.98, c.z + 0.2); attach.rotation.set(-Math.PI / 2 + 0.4, 0, Math.PI / 2);
      W.nPt.copy(attach.position).add(V(0, 0.02, 0)); await L.tween(0.5, k => { W.nR = k; }); au().ev.papers();
      await L.shot({ pos: V(c.x + 0.6, 1.2, c.z + 0.8), look: () => attach.position.clone(), mm: 55, dur: 1.4, ap: 0.6, focus: 0.6 });
      // 乔纳森从车里翻出武装国度的价目单
      W.jPt.set(c.x + 0.3, 0.75, c.z - 0.7); await L.tween(0.5, k => { W.jR = k; }); au().ev.papers(); await L.wait(0.4);
      W.jPt.copy(jon.head(V())).add(V(0.25, -0.25, 0.1)); await L.wait(0.3);
      await L.shot({ pos: () => jon.head(V()).add(V(0.55, 0.0, 0.5)), look: () => jon.head(V()), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('乔纳森', '再过一会儿，霍普就要去找威尔了。');
      await L.shot({ pos: () => nancy.head(V()).add(V(0.5, 0.0, -0.5)), look: () => nancy.head(V()), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('南希', '这笔钱是让人闭嘴的。拿到它，我们就去买能拦住它的东西。');
      // 她把附页上的案号朝自己转回来
      await L.tween(0.5, k => { attach.rotation.z = Math.PI / 2 + Math.PI * k; });
      await L.say('南希', '我今晚已经去过一次别人家，告诉他们孩子回不来了。');
      await L.tween(0.3, k => { W.nR = 1 - k; W.jR = 1 - k; });
      // 移焦至对街的银行钟
      await L.shot({ pos: () => nancy.head(V()).add(V(-0.25, 0.02, -0.35)), look: V(4.6, 4.2, 5.7), mm: 50, dur: 2.0, ap: 0.4, focus: 9 });
    });
    attach.visible = false;
    L.fade(true, 600); await L.wait(0.7);
    L.cp = 'counter';
  }
  // ---------------------------------------------------------------- 2【混合】银行大厅平视广角：比对箱号、夺下封口款、钱箱交给乔纳森、拿账页
  async function beatCounter(first) {
    L.phase = 'm33a-2'; L.cp = 'counter';
    stage('counter');
    if (first) await boot(L, api, 1000); else L.fade(false, 700);
    L.toast('▸ 检查点 · 柜台');
    L.canMove = false;
    await L.cine(async () => {
      // 商业街临街灯从玻璃映进来；承包商把有编号的钱箱和账页带入夜间交割的柜台
      await L.shot({ pos: V(-6.5, 1.55, 7.2), pos2: V(-5.8, 1.5, 7.6), look: V(0, 1.2, 14.6), mm: 24, mm2: 26, dur: 2.6, ap: 0.05 });
      W.cPt.copy(BOX0.A).add(V(0, 0.2, 0)); await L.tween(0.5, k => { W.cR = k; }); au().ev.tap(0.3); await L.tween(0.3, k => { W.cR = 1 - k; });
    });
    handsFree(L);
    L.objective('比对附页和柜台上的箱号');
    mark(V(0, 1.6, 14.4));
    L.addInteract({ pos: V(0, 1.2, 14.2), r: 2.4, cone: 1.2, label: '比对箱号', on: () => !W.matched, use: () => { W.matchGo = true; } });
    await L.until(() => W.matchGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await matchPanel();
    await L.cine(async () => {
      // 两人当面夺走封口款
      nancy.walkTo(0.15, 13.9, 1.4); jon.walkTo(-1.0, 13.9, 1.4);
      await L.shot({ pos: V(2.6, 1.5, 12.0), look: V(0, 1.2, 14.6), mm: 32, dur: 1.0, ap: 0.12 });
      contractor.play('fear');
      W.nPt.copy(S.ledger.position).add(V(0, 0.02, 0)); W.jPt.copy(S.cashBoxes.A.g.position).add(V(0, 0.2, 0));
      await L.tween(0.35, k => { W.nR = k; W.jR = k; });
      au().ev.drag(); L.shake = 0.05;
      toHand(nancy, 'r', S.cashBoxes.A.g, V(0, -0.15, 0.08));
      await L.tween(0.3, k => { W.nR = 1 - k; W.jR = 1 - k; });
      await L.shot({ pos: () => nancy.head(V()).add(V(0.7, -0.1, -0.9)), look: () => nancy.pos.clone().add(V(0, 0.9, 0)), mm: 40, dur: 0.8, ap: 0.3 });
    });
    W.grab = true; handsFree(L);
    L.objective('把确认过编号的钱箱交给乔纳森，自己拿账页');
    L.addInteract({ pos: () => jon.head(V()).add(V(0, -0.4, 0)), r: 1.6, cone: 1.3, label: '把钱箱交给乔纳森', on: () => !W.boxGiven, use: () => { W.boxGiven = true; toHand(jon, 'r', S.cashBoxes.A.g, V(0, -0.18, 0.08)); au().ev.tap(0.3); } });
    L.addInteract({ pos: () => S.ledger.position.clone().add(V(0, 0.05, 0)), r: 1.4, cone: 1.3, label: '拿账页', on: () => !W.ledger && S.ledger.visible, use: () => { W.ledger = true; S.ledger.visible = false; nancy.play('pickup'); au().ev.papers(); } });
    await L.until(() => W.boxGiven && W.ledger);
    L.clearInteract();
    // 乔纳森朝出口回头确认她跟上；柜员按下警报
    jon.walkTo(0.4, 7.0, 1.6).then(() => { if (L.active) jon.face(nancy.pos.x, nancy.pos.z); }).catch(() => {});
    teller.play('fear'); W.alarm = true; au().ev.sting();
    L.hintFlash('警报响了 — 跟乔纳森出去', 2.4);
    L.cp = 'out';
  }
  function matchPanel() {
    const { box, close } = K.panel(`<h3>附页 · 款项编号 ↔ 柜台上的两只钱箱</h3><div class="row"><div class="card"><b>交割附页</b>11/9 19:55 · 霍金斯镇银行 · 特别安置费<br>箱号 <b style="display:inline">HB-0419</b></div><div class="card"><b>钱箱 · 左</b>${S.cashBoxes.A.num}<br><button data-k="A">就是这只</button></div><div class="card"><b>钱箱 · 右</b>${S.cashBoxes.B.num}<br><button data-k="B">就是这只</button></div></div><p class="msg">哪只是封口款？</p>`);
    const msg = box.querySelector('.msg');
    let res; const done = new Promise(r => { res = r; });
    const pick = k => { if (k !== 'A') { au().ev.tap(0.4); msg.textContent = '编号对不上 — 附页上是 HB-0419。'; return; } W.matched = 'A'; au().ev.papers(); msg.textContent = 'HB-0419 · 对上了。'; setTimeout(() => { close(); res(); }, 800); };
    box.querySelectorAll('button[data-k]').forEach(b => { b.onclick = () => pick(b.dataset.k); });
    L.matchApi = { pick };
    return done;
  }
  // ---------------------------------------------------------------- 3【可玩】肩后跟到门厅，车灯成为出场锚点 · 4【演出 4 秒】第一辆巡逻车
  async function beatOut(first) {
    L.phase = 'm33a-3'; L.cp = 'out';
    if (first) { await boot(L, api, 1000); W.alarm = true; }
    handsFree(L);
    L.objective('跟乔纳森退出营业厅，上车');
    const carSide = () => V(S.car.position.x, 1.0, S.car.position.z + 1.05);
    mark(carSide);
    if (W.boxGiven) jon.walkPath([[0.4, 5.0], [S.car.position.x + 0.6, S.car.position.z - 1.1]], 1.6).catch(() => {});
    L.addInteract({ pos: carSide, r: 1.8, cone: 1.4, label: '上车', on: () => Math.hypot(jon.pos.x - S.car.position.x, jon.pos.z - S.car.position.z) < 3, use: () => { W.inCarGo = true; } });
    await L.until(() => W.inCarGo);
    L.clearInteract(); mark(null); L.canMove = false; L.objective('');
    await L.cine(async () => {
      // 乔纳森把钱箱放在车内，南希收好账页
      au().ev.carDoor(false); sitIn(jon, S.car, 'r'); fromHand(L, S.cashBoxes.A.g); S.cashBoxes.A.g.visible = false;
      sitIn(nancy, S.car, 'l'); au().ev.carDoor(true);
      L.toast('赃款入手 · 车辆已接管');
      // 第一辆巡逻车进入镜头，警星亮起
      S.police.visible = true; S.police.rotation.y = -Math.PI / 2;
      const c = S.car.position;
      await L.shot({ pos: V(c.x - 3.2, 0.5, c.z - 1.8), pos2: V(c.x + 2.0, 0.6, c.z - 1.9), look: V(c.x - 1, 0.7, c.z), look2: V(c.x + 18, 0.9, c.z + 1), mm: 28, dur: 2.0, ap: 0.08 });
      await L.tween(1.4, k => { S.police.position.set(lerp(40, officer?.ok ? c.x + 7 : 14, ease(k)), 0, -1.2); S.copLight.pos.set(S.police.position.x, 1.9, -1.0); S.copLight2.pos.copy(S.copLight.pos); });
      au().ev.sting(); L.showSub('', '★ ★'); await L.wait(0.8); L.hideSub();
    });
    if (officer?.ok && !(await fightAtCar())) return;
    await L.cine(async () => {
      await L.shot({ pos: () => jon.head(V()).add(V(0.5, 0.0, 0.5)), look: () => jon.head(V()), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('乔纳森', '钱在这儿。');
      await L.shot({ pos: () => nancy.head(V()).add(V(0.5, 0.0, -0.5)), look: () => nancy.head(V()), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('南希', '抓稳。');
      au().ev.engineStart();
    });
  }
  async function exitForFight(a, car, side, x, z, yaw) {
    sitIn(a, car, side);
    const from = a.pos.clone();
    const stand = a.motion?.durOf('stand_up') || 1.4;
    au().ev.carDoor(true);
    a.play('opendoor', { hold: true, fade: 0.15, rate: 1.25 });
    await L.tween(0.55, k => {
      a.pos.set(lerp(from.x, x, 0.55 * k), 0.13, lerp(from.z, z, 0.55 * k));
      a.root.rotation.y = car.rotation.y + angWrap(yaw - car.rotation.y) * k;
    });
    a.hold('sit', { instant: true, loop: true });
    a.play('stand_up', { fade: 0.15 });
    await L.tween(stand, k => a.pos.set(lerp(from.x, x, 0.55 + 0.45 * k), 0.13 * (1 - k), lerp(from.z, z, 0.55 + 0.45 * k)));
    a.yOff = 0;
    a.place(x, z, yaw);
    a.release();
  }
  async function fightAtCar() {
    const c = S.car.position;
    const left = c.x + 0.45, right = left + 3, z = c.z - 2.0;
    officer.show(true);
    await L.cine(async () => {
      await L.shot({ pos: V(c.x + 3.8, 2.1, c.z - 5.1), look: V(c.x + 2.4, 0.95, c.z - 0.1), mm: 29, dur: 0.1, ap: 0.08 });
      await Promise.all([exitForFight(nancy, S.car, 'l', left, z, Math.PI / 2),
        exitForFight(officer, S.police, 'l', right, z, -Math.PI / 2)]);
    });
    W.fight = startDuel(bankArena, nancy, officer, { opponentProfile: FIGHTERS.trained });
    if (!W.fight) { sitIn(nancy, S.car, 'l'); return true; }
    L.phase = 'm33a-fight';
    L.objective('甩开拦路的人，回到车上');
    L.hintFlash('J 出拳 · C 格挡 · X 闪躲', 4);
    L.canMove = false;
    L.camMode = 'custom';
    const target = V(), eye = V();
    L.customCam = (dt, camera) => {
      target.copy(nancy.pos).lerp(officer.pos, 0.5).setY(1.05);
      eye.copy(target).add(_a.set(0.45, 0.85, -3.7));
      camera.position.lerp(eye, Math.min(1, dt * 8));
      camera.lookAt(target);
    };
    await L.until(() => W.fight?.loser);
    if (W.fight.loser === W.fight.a) {
      K.fail('南希被拦下了 — 从银行出口再试一次', 'out');
      await L.until(() => false);
      return false;
    }
    L.canMove = false;
    L.objective('');
    // Let the fall finish while Nanxi heads back to the driver's seat.
    const loser = W.fight.b;
    bankArena.remove(W.fight.a);
    const door = seat(S.car, 'l', V());
    await L.cine(async () => {
      await L.shot({ pos: V(c.x + 2.0, 1.8, c.z - 4.8), look: V(c.x + 0.75, 0.9, c.z - 1.0), mm: 32, dur: 0.25, ap: 0.08 });
      await nancy.walkTo(door.x, c.z - 1.45, 2.2);
      if (loser.state === 'knockdown') await L.wait(0.45);
      au().ev.carDoor();
      sitIn(nancy, S.car, 'l');
    });
    endFight();
    L.phase = 'm33a-3';
    return true;
  }
  function update(dt) {
    if (W.fight && !K.failOn) {
      bankArena.guard(W.fight.a, W.manualCombat && api.keys.KeyC);
      bankArena.step(dt);
    }
    S.update(dt, api.camera.position);
    mark.update(dt);
    if (W.alarm) { S.alarm.I = Math.max(0, Math.sin(L.t * 9)) * 3; if (Math.random() < dt * 2) au().ev.tap(0.15); }
    if (S.police.visible) { const on = Math.sin(L.t * 12) > 0; S.copLight.I = on ? 8 : 0; S.copLight2.I = on ? 0 : 8; S.copLight.pos.set(S.police.position.x, 1.9, S.police.position.z); S.copLight2.pos.copy(S.copLight.pos); }
    if (W.nR > 0.01) reach(nancy, NR, W.nPt, W.nR, 'r');
    if (W.jR > 0.01) reach(jon, JR, W.jPt, W.jR, 'r');
    if (W.cR > 0.01) reach(contractor, CR, W.cPt, W.cR, 'r');
    // 钱箱和账页还没到手就出了营业厅
    if (L.phase === 'm33a-2' && L.canMove && !K.failOn && nancy.pos.z < 6.0) K.fail('钱箱和账页还没到手就出了营业厅 — 回到柜台', 'counter');
    K.postAnim();
  }

  L.start(api.from || 'car');
  return L;
}

// =====================================================================
//  m33b · 甩掉警察（南希驾驶）19:58 霍金斯商业街
// =====================================================================
function levelM33b(api) {
  const P = SP.m33b;
  const CPS = ['chase', 'search'];
  let L, K, D;
  const W = { said: {}, stars: 2, phase: 'chase', ri: 0, ev1: 0, ev2: 0, search: 0, busted: 0, seenT: 0, bridgeShot: false };
  // 开场演出只放一次；起步后给 2 秒再放警车、6 秒内不判「被堵住」（警车本来就贴在车尾，没起步就被抓太冤）
  let introSeen = false;
  const GRACE = { go: 2.0, bust: 6.0 };
  W.t0 = 0;
  const cfg = baseCfg('m33b', CPS, {
    expoIn: 1.3, expoOut: 2.6, far: 420,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { stars: W.stars, phase: W.phase, ri: W.ri, search: +W.search.toFixed(2), ev1: W.ev1, ev2: W.ev2 }, car: { x: +D.x.toFixed(1), z: +D.z.toFixed(1), v: +D.v.toFixed(1), hp: Math.round(D.hp) }, cops: C.map(c => ({ on: c.on, d: +c.dist().toFixed(1) })), fails: K.fails, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatChase, beatSearch], 'm33c', 'm33b');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const nancy = L.actor('nancy', { player: true, name: '南希' });
  const jon = jonathan(L);
  L.setPlayer(nancy); L.speakers = { '南希': nancy, '乔纳森': jon };
  nancy.show(false); jon.show(false);
  L.__drv = () => D; D = makeDriver(L, api, { car: S.car, stars: true, vmax: 21, hitMsg: '撞上了路边', bounds: P.bounds });
  // 追车照 re3：两星（银行报警）→ 1/4 撞车、3/4 截停；被堵满 2.5 秒就下车抓人
  const C = S.cops.map(m => makeChaser(L, D, m, { stars: () => Math.max(1, W.stars) }));
  const patrol = [{ c: C[2], loop: [[-40, 0], [-40, -160], [0, -160], [0, 0]], i: 0 }, { c: C[3], loop: [[80, -40], [80, -160], [40, -160], [40, -40]], i: 0 }];
  L.warmViews = views([[0, 3, 12, 0, 1, -10], [40, 12, -70, 40, 0, -110], [-10, 4, -150, -40, 1, -160], [-20, 3, -40, -40, 1, -80]]);
  function routeGate() { const p = P.route[W.ri]; if (!p) { S.gate.visible = false; return; } S.gate.visible = W.phase === 'chase'; S.gate.position.set(p[0], 2.4, p[1]); const prev = W.ri ? P.route[W.ri - 1] : P.start; S.gate.rotation.y = Math.atan2(p[0] - prev[0], p[1] - prev[1]); }
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels();
    W.said = {}; W.stars = 2; W.phase = 'chase'; W.ri = 0; W.ev1 = 0; W.ev2 = 0; W.search = 0; W.busted = 0; W.seenT = 0; W.bridgeShot = false;
    D.hp = 100; D.set(P.start[0], P.start[1], Math.PI, 6);
    C.forEach((c, i) => { c.on = false; c.mesh.visible = false; });
    C[0].set(P.start[0] - 1.5, P.start[1] + 14, Math.PI); C[1].set(P.start[0] + 1.5, P.start[1] + 24, Math.PI);
    patrol.forEach((p, i) => { p.i = 0; p.c.set(p.loop[0][0], p.loop[0][1], 0); });
    S.traffic.forEach(c => { c.visible = false; }); S.truck.visible = false;
    routeGate();
    L.dynSolids = () => [];
  }
  function copLights() { C.forEach((c, i) => { const [r, b] = S.copLights[i]; if (!c.mesh.visible) { r.I = b.I = 0; return; } const on = Math.sin(L.t * 12 + i) > 0, lit = W.stars > 0 && (c.on || W.phase === 'search'); r.I = lit && on ? 7 : 0; b.I = lit && !on ? 7 : 0; r.pos.set(c.x, 1.9, c.z); b.pos.copy(r.pos); }); }
  // ---------------------------------------------------------------- 1【可玩】后保险杠低机位起步 · 2【可玩】两次车流事件
  async function beatChase(first) {
    L.phase = 'm33b-1'; L.cp = 'chase';
    if (first) { await boot(L, api, 1200); }
    if (!introSeen) {
      await L.cine(async () => {
        L.card('第五幕 · 门', '甩掉警察', '霍金斯商业街 · 11 月 9 日 19:58');
        await L.shot({ pos: V(D.x + 0.9, 0.45, D.z + 3.6), pos2: V(D.x, 2.4, D.z + 6.4), look: V(D.x, 0.7, D.z), look2: V(D.x, 1.0, D.z - 7), mm: 28, dur: 2.4, ap: 0.08, subject: S.car });
        L.cardOff();
        au().ev.radio();
        await L.say('调度', '镇银行报警。暂未确认身份。');
        au().ev.radioEnd();
      });
      introSeen = true;
    }
    C[0].mesh.visible = C[1].mesh.visible = true;
    W.t0 = L.t;
    D.start(); D.hud.title('甩掉警察'); D.hud.stars(W.stars); D.hud.meter('追逐', 1);
    L.hint('W 油门 · S 刹车 · A / D 转向 · 跟着路标'); setTimeout(() => { if (L.phase === 'm33b-1') L.hint(''); }, 5000);
    L.hintFlash('乔纳森压着差点翻倒的钱箱 — 保持车能开', 2.6);
    await L.until(() => W.ri >= P.route.length);
    L.cp = 'search'; L.toast('▸ 追逐条降到「搜索」');
  }
  // ---------------------------------------------------------------- 3【混合】搜索：直到最后一颗警星清空 · 4【演出 6 秒】电台声音桥切街角静景
  async function beatSearch(first) {
    L.phase = 'm33b-3'; L.cp = 'search';
    if (first) { await boot(L, api, 1000); D.set(P.route[P.route.length - 1][0], P.route[P.route.length - 1][1], -Math.PI / 2, 8); }
    W.phase = 'search'; routeGate();
    C[0].on = C[1].on = false; C[0].mesh.visible = C[1].mesh.visible = false;
    C[2].mesh.visible = C[3].mesh.visible = true;
    D.start(); D.hud.stars(W.stars, true); D.hud.meter('搜索', 0);
    L.objective('躲开巡逻车，直到搜索结束<br><small>被巡逻车看见，警星会重新亮起</small>');
    au().fade('engine', 0.2, 1);
    await L.until(() => W.stars <= 0);
    D.stop(); L.objective('');
    await L.cine(async () => {
      // 抽去配乐留引擎声；最后一颗警星清空
      await L.shot({ pos: V(D.x + Math.sin(D.yaw) * 3 + 0.4, 1.25, D.z + Math.cos(D.yaw) * 3), look: V(D.x, 1.1, D.z), mm: 40, dur: 0.1, ap: 0.3, subject: S.car });
      await L.say('乔纳森', '现在呢？');
      await L.say('南希', '现在去买。');
      // 电台声音桥切街角静景
      au().ev.radio(); L.showSub('', '调度把银行出警改记为案件跟进 — 身份栏留空。'); await L.wait(2.6); L.hideSub(); au().ev.radioEnd();
      await L.shot({ pos: V(D.x + 9, 2.2, D.z + 6), look: V(D.x, 0.8, D.z), mm: 30, dur: 2.0, ap: 0.1 });
      await L.say('乔纳森', '这张纸得留下。');
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  function busted(c) {
    D.damage(9, '巡逻车撞上来了'); L.shake = 0.15;
  }
  function update(dt) {
    S.update(dt, api.camera.position);
    D.update(dt);
    copLights();
    if (!D.on || L.inCine || K.failOn) return;
    // 追逐段
    if (W.phase === 'chase') {
      const p = P.route[W.ri];
      if (p && Math.hypot(D.x - p[0], D.z - p[1]) < 6.5) { W.ri++; au().ev.tap(0.4); routeGate(); }
      const since = L.t - W.t0;
      if (since > GRACE.go && !C[0].on) { C[0].on = C[1].on = true; L.hintFlash('警车从后面追上来了', 1.8); }
      for (const c of C.slice(0, 2)) c.update(dt, busted, () => { if (since > GRACE.bust && !K.failOn) K.fail('被巡逻车堵住了 — 警察下车把你们拦下了，从追逐前重来', 'chase'); });
      // 车流事件 1：路口横穿的车队（可预读：路口前先亮黄灯 + 提示）
      if (!W.ev1 && D.z < -56 && Math.abs(D.x) < 8) { W.ev1 = 1; W.ev1T = 0; L.hintFlash('前面路口有车流横穿 — 减速，看准空当', 2.6); S.traffic.forEach((c, i) => { c.visible = true; c.position.set(-34 - i * 9, 0, -80 + (i % 2 ? 1.8 : -1.8)); c.rotation.y = Math.PI / 2; }); }
      if (W.ev1 === 1) { W.ev1T += dt; S.traffic.forEach((c, i) => { c.position.x += dt * 13; if (Math.abs(c.position.x - D.x) < 2.6 && Math.abs(c.position.z - D.z) < 1.8) { D.damage(18, '撞上了横穿的车'); D.v *= 0.3; } }); if (W.ev1T > 6) { W.ev1 = 2; S.traffic.forEach(c => { c.visible = false; }); } }
      // 车流事件 2：桥上逆行的卡车（占左车道）
      if (!W.ev2 && Math.abs(D.x - 40) < 8 && D.z < -86) { W.ev2 = 1; S.truck.visible = true; S.truck.position.set(40 - 2.2, 0, -116); S.truck.rotation.y = 0; L.hintFlash('桥上有卡车逆行 — 靠右走', 2.4); }
      if (W.ev2 === 1) { S.truck.position.z += dt * 7; if (Math.abs(S.truck.position.x - D.x) < 2.4 && Math.abs(S.truck.position.z - D.z) < 3.4) { D.damage(24, '撞上了卡车'); D.v = Math.min(D.v, 2); } if (S.truck.position.z > -70) { W.ev2 = 2; S.truck.visible = false; } }
      // 桥面大远景只作一拍插镜
      if (!W.bridgeShot && Math.abs(D.x - 40) < 6 && D.z < -94) { W.bridgeShot = true; L.dbgCam = { pos: [70, 14, -100], look: [40, 0, -100], mm: 28, ap: 0.05 }; setTimeout(() => { L.dbgCam = null; }, 700); }
      D.hud.meter('追逐', 1);
    }
    // 搜索段
    if (W.phase === 'search') {
      let seen = false;
      patrol.forEach(pt => { const c = pt.c, t = pt.loop[pt.i]; const dx = t[0] - c.x, dz = t[1] - c.z, d = Math.hypot(dx, dz); if (d < 2) pt.i = (pt.i + 1) % pt.loop.length; else { c.yaw += angWrap(Math.atan2(dx, dz) - c.yaw) * Math.min(1, dt * 3); c.x += Math.sin(c.yaw) * 9 * dt; c.z += Math.cos(c.yaw) * 9 * dt; c.place(); } if (Math.hypot(D.x - c.x, D.z - c.z) < 18) seen = true; });
      if (seen) { W.seenT += dt; if (W.seenT > 0.6) { W.search = 0; if (!W.said.seen) { W.said.seen = true; L.hintFlash('被巡逻车看见了 — 警星重新闪烁', 2.2); } D.hud.stars(Math.max(1, W.stars), true); } }
      else { W.seenT = 0; W.said.seen = false; W.search = Math.min(1, W.search + dt / 14); }
      D.hud.meter('搜索', W.search);
      if (W.search >= 1) { W.stars = 0; D.hud.stars(0); }
    }
    if (D.hp <= 0) K.fail('车开不动了 — 从追逐前重来', 'chase');
  }

  L.start(api.from || 'chase');
  return L;
}

// =====================================================================
//  m33c · 武装国度（南希）20:16
// =====================================================================
function levelM33c(api) {
  const P = SP.m33c;
  const CPS = ['shop', 'stash', 'cinema'];
  let L, K;
  const W = { said: {}, buyGo: false, paid: false, regGo: false, reg: false, cells: [false, false], stopGo: false, jR: 0, jPt: V(), nR: 0, nPt: V() };
  const cfg = baseCfg('m33c', CPS, {
    expoIn: 1.3, expoOut: 2.6, camIn: 1.9,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { paid: W.paid, reg: W.reg, cells: W.cells.slice() }, fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatShop, beatStash, beatCinema], 'm33d', 'm33c');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const nancy = L.actor('nancy', { player: true, name: '南希' });
  const jon = jonathan(L);
  const clerk = L.actor('eric', { name: '店员' });
  const steve = L.actor('mike', { name: '史蒂夫' }); if (steve.ok) steve.root.scale.setScalar(1.1);
  const f1 = L.actor('claudia', { name: '朋友' }), f2 = L.actor('carla', { name: '朋友' });
  tint(clerk, 0.7, 0x8a7a5a); tint(steve, 0.85, 0xc8d0e0); tint(f1, 0.9, 0xd0a8b8); tint(f2, 0.9, 0xa8b8d0);
  L.setPlayer(nancy); L.speakers = { '南希': nancy, '乔纳森': jon, '史蒂夫': steve };
  const JR = armRig(jon, 'r'), NR = armRig(nancy, 'r');
  const mark = makeMarker(L);
  L.warmViews = views([[0, 1.7, 3.2, 0, 1.2, -2.0], [2.4, 1.4, -0.6, 0.8, 1.1, -1.6], [3, 1.6, 12, 3.0, 1.0, 9.0], [60, 1.8, 5, 60, 1.2, -1.0], [60, 1.4, 0.4, 59, 1.2, -1.2], [100, 2.0, 12, 100, 5.0, 1.4]]);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    for (const a of [nancy, jon, clerk, steve, f1, f2]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.said = {}; W.jR = W.nR = 0; W.buyGo = false; W.regGo = false; W.stopGo = false;
    clerk.place(P.clerk[0], P.clerk[1], 0);
    steve.place(P.steve[0], P.steve[1], Math.PI); f1.place(P.steve[0] + 1.2, P.steve[1] + 0.4, Math.PI - 0.4); f2.place(P.steve[0] - 1.0, P.steve[1] + 0.6, Math.PI + 0.3);
    S.case.visible = false; S.crates.forEach(c => { c.visible = false; }); S.carCase.visible = at >= 1; S.bigCrate.visible = at === 1;
    S.shedDoor.rotation.y = at >= 1 ? -1.4 : 0;
    W.paid = at >= 1; W.reg = at >= 2; W.cells = at >= 2 ? [true, true] : [false, false];
    S.cellLabels.forEach((m, i) => setCell(i, W.cells[i] ? (i ? '待取用' : '已存放') : '空'));
    if (at === 0) { nancy.place(0, 3.0, Math.PI); jon.place(0.9, 3.2, Math.PI); state.yaw = 0; state.pitch = -0.05; }
    else if (at === 1) { nancy.place(60.4, 3.6, Math.PI); jon.place(59.2, 3.8, Math.PI); state.yaw = 0; state.pitch = -0.08; }
    else { nancy.place(94, 7.0, Math.PI / 2); jon.place(93.0, 7.4, Math.PI / 2); state.yaw = -Math.PI / 2; state.pitch = 0.05; }
    L.dynSolids = () => [];
  }
  function setCell(i, txt) { const m = S.cellLabels[i]; const c = m.material.map.image, g = c.getContext('2d'); g.fillStyle = txt === '空' ? '#e8e4d4' : '#d8ecd0'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#222'; g.font = 'bold 40px "Microsoft YaHei"'; g.fillText(txt, 20, 56); m.material.map.needsUpdate = true; }
  // ---------------------------------------------------------------- 1【可玩】店门过肩进入柜台平景：商店界面一次付款
  async function beatShop(first) {
    L.phase = 'm33c-1'; L.cp = 'shop';
    if (first) { await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '武装国度', '武装国度 · 11 月 9 日 20:16');
      au().ev.knock(0.2); S.bell.rotation.z = 0.4; setTimeout(() => { S.bell.rotation.z = 0; }, 400);
      await L.shot({ pos: () => nancy.head(V()).add(V(0.35, 0.12, 0.7)), look: V(0, 1.2, -2.0), mm: 30, dur: 2.4, ap: 0.12 });
      L.cardOff();
      L.showSub('', '镇上的公共电台还在播银行的消息。'); au().ev.static_(0.5); await L.wait(2.2); L.hideSub();
    });
    handsFree(L);
    L.objective('到柜台买装备');
    mark(V(0, 1.5, P.counter[1] + 0.5));
    L.addInteract({ pos: V(0, 1.1, P.counter[1] + 0.4), r: 1.8, cone: 1.3, label: '跟店员说要什么', on: () => !W.paid, use: () => { W.buyGo = true; } });
    await L.until(() => W.buyGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await shopPanel();
    await L.cine(async () => {
      // 乔纳森把普通装备放进手提箱；原来从父亲车里拿出的普通左轮也归到同一箱
      S.case.visible = true; jon.walkTo(1.2, P.counter[1] + 0.75, 1.0); await L.wait(0.8); jon.face(1.2, P.counter[1]);
      await L.shot({ pos: V(2.2, 1.55, P.counter[1] + 1.2), look: V(1.2, 1.15, P.counter[1]), mm: 45, dur: 0.1, ap: 0.5 });
      W.jPt.set(1.15, 1.25, P.counter[1]); await L.tween(0.5, k => { W.jR = k; }); au().ev.keys(0.3); await L.wait(0.5); au().ev.lockClick(); await L.tween(0.3, k => { W.jR = 1 - k; });
      L.toast('普通箱：猎枪、霰弹、捕猎套具 + 乔纳森父亲的左轮');
      // 柜台交付两批物资
      S.crates.forEach(c => { c.visible = true; }); au().ev.drag();
      await L.shot({ pos: V(-2.6, 1.4, -0.6), look: V(-0.5, 0.4, -2.7), mm: 35, dur: 1.4, ap: 0.3 });
    });
    W.paid = true;
    L.fade(true, 700); await L.wait(0.8);
    L.cp = 'stash';
  }
  function shopPanel() {
    const items = [['gun', '普通枪械（猎枪）', 129], ['ammo', '弹药', 36], ['trap', '捕猎用品', 42], ['rpg', 'RPG × 2（特批）', 0], ['mammo', '任务弹药 × 数箱', 0]];
    const { box, close } = K.panel(`<h3>武装国度 · 柜台</h3><div class="row">${items.map(([k, t, p]) => `<div class="card" data-k="${k}"><b>${t}</b>${p ? '$' + p : '另付'}<br><button data-k="${k}">加入</button></div>`).join('')}</div><p class="msg">任务资金：封口款（HB-0419）</p><div class="row"><button class="ok pay" disabled>一次付清</button></div>`);
    const msg = box.querySelector('.msg'), pay = box.querySelector('.pay'), got = {};
    let res; const done = new Promise(r => { res = r; });
    const add = k => { if (got[k]) return; got[k] = true; au().ev.tap(0.3); const el = box.querySelector(`.card[data-k="${k}"]`); el.classList.add('done'); el.querySelector('button').remove(); if (Object.keys(got).length === items.length) { pay.disabled = false; msg.textContent = '两批：普通箱 + 重火力和任务弹药。一次从任务资金里扣。'; } };
    box.querySelectorAll('button[data-k]').forEach(b => { b.onclick = () => add(b.dataset.k); });
    pay.onclick = () => { if (pay.disabled) return; au().ev.papers(); msg.textContent = '付清了。'; setTimeout(() => { close(); res(); }, 700); };
    L.shopApi = { add, pay: () => pay.onclick() };
    return done;
  }
  // ---------------------------------------------------------------- 2【混合】普通箱回车上，重装备进体育馆外设备间 · 3【可玩】两格「已存放」「待取用」
  async function beatStash(first) {
    L.phase = 'm33c-2'; L.cp = 'stash';
    stage('stash');
    if (first) await boot(L, api, 1000); else L.fade(false, 700);
    L.canMove = false;
    await L.cine(async () => {
      // 双人侧景：普通箱跟乔纳森回到他那辆车上（先入画）
      await L.shot({ pos: V(66, 1.6, 6.5), look: V(60, 1.1, 1.0), mm: 30, dur: 1.4, ap: 0.12 });
      // 重武器和弹药转入设备间：最后一只大箱进入，门关上
      jon.walkTo(60.0, 2.0, 0.8); await L.wait(0.8); jon.faceYaw(Math.PI);
      W.jPt.copy(S.bigCrate.position).add(V(0, 0.3, 0)); await L.tween(0.4, k => { W.jR = k; });
      await L.tween(1.2, k => { S.bigCrate.position.z = lerp(3.0, -0.6, ease(k)); W.jPt.copy(S.bigCrate.position).add(V(0, 0.3, 0.3)); }); au().ev.drag();
      await L.tween(0.3, k => { W.jR = 1 - k; });
      await L.shot({ pos: V(61.4, 1.3, 4.2), look: V(60, 1.0, 0.6), mm: 40, dur: 0.1, ap: 0.3 });
      S.bigCrate.visible = false; au().ev.creak(0.5);
      await L.tween(0.8, k => { S.shedDoor.rotation.y = lerp(-1.4, 0, ease(k)); }); au().ev.doorShut();
      // 再切回两人车里仍可见的普通箱
      await L.shot({ pos: V(P.car[0] + 1.6, 1.4, P.car[1] + 1.6), look: V(P.car[0], 1.0, P.car[1] - 0.4), mm: 40, dur: 1.2, ap: 0.3 });
      await L.shot({ pos: () => nancy.head(V()).add(V(0.6, 0.0, -0.7)), look: head(nancy), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('南希', '大的留在这里。需要的时候再回来拿。');
    });
    S.shedDoor.rotation.y = -1.2;
    handsFree(L);
    L.objective('完成储物登记<br><small>设备间两格：已存放 / 待取用</small>');
    P.cells.forEach(([x, z], i) => L.addInteract({ pos: V(x, 1.5, z - 0.2), r: 1.6, cone: 1.2, label: `登记 · 第 ${i + 1} 格`, on: () => !W.cells[i], use: () => { W.cells[i] = true; setCell(i, i ? '待取用' : '已存放'); au().ev.papers(); } }));
    mark(V(60, 1.8, -0.6));
    await L.until(() => W.cells[0] && W.cells[1]);
    L.clearInteract(); mark(null);
    W.reg = true;
    L.toast('▸ RPG 和任务弹药已存放 · 账页还在两人手里 · 车上只剩普通箱');
    L.canMove = false;
    // 乔纳森示意经过电影院的路线
    await L.cine(async () => { await L.shot({ pos: () => jon.head(V()).add(V(0.6, 0.0, 0.7)), look: head(jon), mm: 45, dur: 1.4, ap: 0.4 }); jon.play('wave'); });
    L.fade(true, 700); await L.wait(0.8);
    L.cp = 'cinema';
  }
  // ---------------------------------------------------------------- 3（续）电影院招牌，示意停车 · 4【演出 6 秒】慢推电影院招牌
  async function beatCinema(first) {
    L.phase = 'm33c-3'; L.cp = 'cinema';
    stage('cinema');
    if (first) await boot(L, api, 1000); else L.fade(false, 700);
    L.canMove = false;
    await L.cine(async () => {
      // 南希看到招牌上一行针对自己的侮辱字样
      await L.shot({ pos: V(94.5, 1.5, 8.0), pos2: V(97, 2.8, 7.0), look: V(100, 5.0, 1.4), mm: 35, mm2: 50, dur: 3.2, ap: 0.2 });
      await L.shot({ pos: () => nancy.head(V()).add(V(0.4, 0.0, 0.55)), look: head(nancy), mm: 50, dur: 1.2, ap: 0.6 });
      // 史蒂夫和朋友在影院外
      await L.shot({ pos: V(96, 1.5, 9.0), look: () => steve.head(V()).add(V(0, -0.2, 0)), mm: 40, dur: 1.4, ap: 0.2 });
      await L.say('南希', '等一下。');
      // 切乔纳森已经打开的车门
      au().ev.carDoor(false);
      await L.shot({ pos: () => jon.head(V()).add(V(-0.6, -0.1, 0.9)), look: () => jon.pos.clone().add(V(0.3, 1.0, 0)), mm: 40, dur: 1.2, ap: 0.3 });
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    S.radioLamp.I = 0.3 + Math.random() * 0.2;
    if (W.jR > 0.01) reach(jon, JR, W.jPt, W.jR, 'r');
    if (W.nR > 0.01) reach(nancy, NR, W.nPt, W.nR, 'r');
    K.postAnim();
  }

  L.start(api.from || 'shop');
  return L;
}

// =====================================================================
//  m33d · 取回装备箱（南希 → 乔纳森）20:30–21:02
// =====================================================================
function levelM33d(api) {
  const P = SP.m33d;
  const CPS = ['fight', 'station', 'gym', 'retrieve'];
  let L, K;
  const W = { said: {}, deskGo: false, sitGo: false, upGo: false, nR: 0, nPt: V(), pR: 0, pPt: V() };
  const cfg = baseCfg('m33d', CPS, {
    expoIn: 1.0, expoOut: 2.4, camIn: 2.0,
    // 警局用的是 m03 的 buildStation，同一套几何 → 直接用 m03 烘好的光照贴图（没有它每个像素都要实时算 5 盏灯，只有 23 帧）
    bakeUrl: './assets/act1/m03',
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: {}, nancy: nancy.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatFight, beatStation, beatGym, beatRetrieve], 'm33e', 'm33d');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const nancy = L.actor('nancy', { player: true, name: '南希' });
  const jon = jonathan(L);
  const steve = L.actor('mike', { name: '史蒂夫' }); if (steve.ok) steve.root.scale.setScalar(1.1);
  const f1 = L.actor('claudia', { name: '朋友' });
  const callahan = L.actor('brenner', { name: '卡拉汉' }), powell = L.actor('brenner', { name: '鲍威尔' });
  const hopper = L.actor('hopper', { name: '霍普' }), joyce = L.actor('joyce', { name: '乔伊斯' });
  const bull = L.actor('eric', { name: '巴勒帮成员' });
  tint(steve, 0.85, 0xc8d0e0); tint(f1, 0.9, 0xd0a8b8); tint(callahan, 0.85, 0xb8a888); tint(powell, 0.8, 0xa8b898);tint(bull, 0.55, 0x5a4a3a);
  L.setPlayer(nancy); L.speakers = { '南希': nancy, '乔纳森': jon, '霍普': hopper, '乔伊斯': joyce, '鲍威尔': powell, '卡拉汉': callahan, '史蒂夫': steve };
  const NR = armRig(nancy, 'r'), PR = armRig(powell, 'r');
  const mark = makeMarker(L);
  const backDoor = new THREE.Group(); backDoor.position.set(P.backDoor[0] - 0.5, 0, 0.12); L.scene.add(backDoor);
  { const m = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.1, 0.05), new THREE.MeshStandardMaterial({ color: 0x4a4a44, roughness: 0.5, metalness: 0.5 })); m.position.set(0.5, 1.05, 0); backDoor.add(m); }
  const CASE0 = S.evCase.position.clone();
  L.warmViews = views([[96, 1.6, 9, 100, 1.2, 3], [101, 1.5, 6, 98.2, 1.4, 3.2], [6.6, 1.6, 7.4, 7.6, 1.0, 3.8], [9.2, 1.9, 2.4, 7.6, 0.95, 3.8], [134, 1.5, 0.5, 141, 1.2, 1.15], [11.2, 1.4, 2.0, 11.2, 1.1, 0.1]]);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    for (const a of [nancy, jon, steve, f1, callahan, powell, hopper, joyce, bull]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.said = {}; W.nR = W.pR = 0; W.deskGo = false; W.sitGo = false; W.upGo = false;
    S.evCase.position.copy(CASE0); S.evCase.visible = at <= 2; S.evGuns.visible = false; S.extinguisher.visible = true; backDoor.rotation.y = 0; S.cineCop.visible = false;
    const C = P.cine;
    if (at === 0) { nancy.place(C[0] - 4.5, C[1] + 5.6, Math.PI / 2); jon.place(C[0] - 5.2, C[1] + 6.4, Math.PI / 2); steve.place(C[0] - 1.8, C[1] + 3.2, -Math.PI / 2); f1.place(C[0] - 0.6, C[1] + 3.6, -Math.PI / 2); callahan.place(C[0] + 9, C[1] + 6, -Math.PI / 2); callahan.show(false); hopper.show(false); joyce.show(false); powell.show(false); bull.show(false); }
    else if (at === 1) { nancy.place(6.6, 7.2, Math.PI); jon.show(false); steve.show(false); f1.show(false); callahan.place(10.4, 6.0, Math.PI); powell.place(8.6, 3.2, -Math.PI / 2); hopper.place(6.6, 3.0, Math.PI / 2 - 0.5); joyce.place(6.7, 4.6, Math.PI / 2 + 0.4); bull.place(10.6, 7.0, Math.PI); bull.hold('sit', { instant: true, loop: true }); state.yaw = 0; state.pitch = -0.05; }
    else if (at === 2) { const c = P.corridor; nancy.place(c[0] - 5, c[1], Math.PI / 2); jon.place(c[0] - 5.8, c[1] + 0.4, Math.PI / 2); hopper.place(c[0] + 2.6, c[1] - 0.6, -Math.PI / 2); joyce.place(c[0] + 2.0, c[1] - 0.4, Math.PI / 2); steve.show(false); f1.show(false); callahan.show(false); powell.show(false); bull.show(false); state.yaw = -Math.PI / 2; state.pitch = -0.05; }
    else { nancy.place(6.0, 7.2, Math.PI); jon.place(6.9, 7.2, Math.PI); callahan.place(3.0, 3.15, Math.PI); callahan.hold('sit', { instant: true, loop: true }); steve.show(false); f1.show(false); powell.show(false); hopper.show(false); joyce.show(false); bull.show(false); state.yaw = 0; }
    L.dynSolids = () => [];
  }
  // ---------------------------------------------------------------- 1【演出 18 秒】街边全景保持三人站位，冲突切成双人近景
  async function beatFight(first) {
    L.phase = 'm33d-1'; L.cp = 'fight';
    if (first) { await boot(L, api, 1400); }
    const C = P.cine;
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '取回装备箱', '霍金斯电影院外 · 11 月 9 日 20:30');
      nancy.walkTo(C[0] - 2.8, C[1] + 3.6, 1.1); jon.walkTo(C[0] - 3.6, C[1] + 4.4, 1.0);
      await L.shot({ pos: V(C[0] - 3, 1.6, C[1] + 11), look: V(C[0] - 2.4, 1.2, C[1] + 3.4), mm: 28, dur: 2.8, ap: 0.06 });
      L.cardOff();
      nancy.face(steve.pos.x, steve.pos.z); steve.face(nancy.pos.x, nancy.pos.z);
      // 南希就招牌上的字与史蒂夫对质（双人近景）
      await L.shot({ pos: () => nancy.head(V()).add(V(-0.4, 0.05, 0.9)), look: () => steve.head(V()), mm: 50, dur: 1.6, ap: 0.5 });
      await L.shot({ pos: () => steve.head(V()).add(V(0.4, 0.05, 0.9)), look: () => nancy.head(V()), mm: 50, dur: 1.4, ap: 0.5 });
      // 争执升级，乔纳森和史蒂夫打起来
      jon.walkTo(steve.pos.x - 0.8, steve.pos.z + 0.2, 1.8); await L.wait(0.7); jon.face(steve.pos.x, steve.pos.z); steve.face(jon.pos.x, jon.pos.z);
      await L.shot({ pos: V(C[0] - 2.4, 1.3, C[1] + 6.4), look: () => jon.head(V()).lerp(steve.head(V()), 0.5), mm: 35, dur: 0.1, ap: 0.2 });
      for (let i = 0; i < 3; i++) { jon.play('fight'); au().ev.push(0.7); L.shake = 0.05; await L.wait(0.55); steve.play('fight'); au().ev.thud(); await L.wait(0.55); }
      // 警员上前拉开两人，乔纳森在混乱中误击警员
      S.cineCop.visible = true; callahan.show(true); au().ev.carDoor(false); callahan.walkTo(jon.pos.x + 0.6, jon.pos.z + 0.6, 2.2);
      await L.shot({ pos: V(C[0] + 3, 1.5, C[1] + 8), look: () => callahan.head(V()), mm: 40, dur: 1.4, ap: 0.2 });
      jon.face(callahan.pos.x, callahan.pos.z); jon.play('fight'); await L.wait(0.4); au().ev.push(0.9); L.shake = 0.08; callahan.play('fear');
      await L.shot({ pos: () => jon.head(V()).add(V(0.8, -0.1, 1.0)), look: () => jon.head(V()).lerp(callahan.head(V()), 0.5), mm: 55, dur: 1.0, ap: 0.5 });
      // 他因此被带走
      jon.walkTo(S.cineCop.position.x - 1.4, S.cineCop.position.z, 0.9); callahan.walkTo(S.cineCop.position.x - 1.9, S.cineCop.position.z + 0.4, 0.9);
      await L.shot({ pos: V(C[0] + 1, 1.6, C[1] + 11), look: V(C[0] + 6, 1.1, C[1] + 7), mm: 30, dur: 2.4, ap: 0.08 });
      au().ev.carDoor(true);
    });
    // 街景切到警局玻璃门
    L.fade(true, 600); await L.wait(0.7);
    L.showSub('', '银行案在另一张案卷上，身份栏仍为空白。'); await L.wait(2.2); L.hideSub();
    L.cp = 'station';
  }
  // ---------------------------------------------------------------- 2【混合】警局桌面俯角切固定四人中景：普通箱上了讯问桌
  async function beatStation(first) {
    L.phase = 'm33d-2'; L.cp = 'station';
    stage('station');
    if (first) await boot(L, api, 1000); else L.fade(false, 700);
    handsFree(L);
    L.objective('走到讯问桌');
    mark(V(P.desk[0], 1.4, P.desk[1] + 0.9));
    await L.until(() => Math.hypot(nancy.pos.x - P.desk[0], nancy.pos.z - P.desk[1]) < 1.8);
    mark(null); L.canMove = false;
    await L.cine(async () => {
      nancy.face(P.desk[0], P.desk[1]);
      // 桌面俯角：警方从乔纳森的车里找出的那只普通装备箱
      await L.shot({ pos: V(P.desk[0] + 0.2, 2.3, P.desk[1] + 0.3), look: V(P.desk[0], 0.95, P.desk[1]), mm: 30, dur: 1.6, ap: 0.2 });
      // 鲍威尔向霍普和乔伊斯展示箱子
      W.pPt.copy(S.evCase.position).add(V(0, 0.12, 0)); await L.tween(0.5, k => { W.pR = k; }); au().ev.lockClick(); S.evGuns.visible = true; await L.tween(0.3, k => { W.pR = 1 - k; });
      // 固定四人中景
      await L.shot({ pos: V(9.6, 1.6, 6.2), look: V(7.4, 1.1, 3.6), mm: 30, dur: 1.6, ap: 0.1 });
      hopper.face(P.desk[0], P.desk[1]);
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.7, 0.0, 0.8)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '这箱东西暂时放在这里。先跟我说，你们想对付什么。');
      // 长椅上等保释的巴勒帮成员在旁边看着
      bull.face(P.desk[0], P.desk[1]);
      await L.shot({ pos: V(9.4, 1.2, 6.6), look: () => bull.head(V()), mm: 55, dur: 1.2, ap: 0.4 });
      L.showSub('', '南希把怪物和威尔的危险交代清楚。'); await L.wait(2.6); L.hideSub();
      // 画面跟到普通箱放下
      S.evGuns.visible = false;
      await L.shot({ pos: V(P.desk[0] + 0.6, 1.4, P.desk[1] + 0.8), look: V(P.desk[0], 1.0, P.desk[1]), mm: 50, dur: 1.2, ap: 0.5 });
    });
    L.toast('普通箱被扣在警局 · RPG 还在体育馆外设备间');
    L.fade(true, 700); await L.wait(0.8);
    L.cp = 'gym';
  }
  // ---------------------------------------------------------------- 3【混合】体育馆走廊固定双景
  async function beatGym(first) {
    L.phase = 'm33d-3'; L.cp = 'gym';
    stage('gym');
    if (first) await boot(L, api, 1000); else L.fade(false, 700);
    const c = P.corridor;
    L.canMove = false;
    await L.cine(async () => {
      // 电话与两人坐的位置同轴：霍普向乔伊斯说明实验室只给了短时间的接洽窗口
      await L.shot({ pos: V(c[0] - 7.2, 1.5, c[1] - 0.6), look: V(c[0] + 2.4, 1.3, c[1] - 0.4), mm: 35, dur: 1.6, ap: 0.08 });
      hopper.face(joyce.pos.x, joyce.pos.z); joyce.face(hopper.pos.x, hopper.pos.z);
      L.showSub('', '霍普向乔伊斯说明：实验室只给了短时间的接洽窗口。'); await L.wait(2.8); L.hideSub();
      // 霍普和乔伊斯一起出发去实验室
      hopper.walkTo(c[0] + 7.5, c[1] - 0.4, 1.4); joyce.walkTo(c[0] + 7.5, c[1] + 0.3, 1.4);
      await L.wait(2.4); hopper.show(false); joyce.show(false);
    });
    handsFree(L);
    L.objective('在走廊长椅上坐一会儿');
    mark(V(c[0] + 1, 0.9, c[1] + 1.1));
    L.addInteract({ pos: V(c[0] + 1, 0.6, c[1] + 1.0), r: 1.6, cone: 1.4, label: '坐下', use: () => { W.sitGo = true; } });
    await L.until(() => W.sitGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      // 等南希真的走到椅子前再坐（原来只等 0.8 秒，人还差 0.4 米就被 place 拽过去，镜头里看得到一跳）
      nancy.walkTo(c[0] + 0.6, c[1] + 0.85, 0.8); { const tw = L.t; await L.until(() => !nancy.want || L.skipping || L.t - tw > 4); } nancy.place(c[0] + 0.6, c[1] + 0.85, Math.PI); nancy.hold('sit', { loop: true });
      jon.walkTo(c[0] + 1.5, c[1] + 0.85, 0.9); await L.until(() => !jon.want || L.skipping); jon.place(c[0] + 1.5, c[1] + 0.85, Math.PI); jon.hold('sit', { loop: true });
      await L.shot({ pos: V(c[0] + 1.0, 1.15, c[1] - 1.2), look: V(c[0] + 1.0, 0.9, c[1] + 0.9), mm: 35, dur: 2.2, ap: 0.2 });
      // 她想起怪物仍可能追上去找人的大人
      await L.shot({ pos: () => nancy.head(V()).add(V(0.3, 0.0, -0.7)), look: head(nancy), mm: 50, dur: 1.6, ap: 0.6 });
    });
    handsFree(L);
    L.objective('跟乔纳森说：回警局取装备');
    L.addInteract({ pos: () => jon.head(V()).add(V(0, -0.2, 0)), r: 1.8, cone: 1.4, label: '回警局取装备', use: () => { W.upGo = true; } });
    await L.until(() => W.upGo);
    L.clearInteract(); L.canMove = false;
    nancy.release(); jon.release(); nancy.play('stand_up'); jon.play('stand_up');
    await L.wait(1.0);
    L.fade(true, 700); await L.wait(0.8);
    L.cp = 'retrieve';
  }
  // ---------------------------------------------------------------- 4【演出】原剧取回段 · 5【演出 5 秒】警局后门内侧，推门见后巷
  async function beatRetrieve(first) {
    L.phase = 'm33d-4'; L.cp = 'retrieve';
    stage('retrieve');
    if (first) await boot(L, api, 1000); else L.fade(false, 700);
    L.canMove = false;
    await L.cine(async () => {
      // 静景：卡拉汉在桌后，背对着讯问桌
      await L.shot({ pos: V(1.2, 1.6, 6.4), look: V(5.6, 1.0, 3.6), mm: 28, dur: 2.0, ap: 0.08 });
      jon.walkTo(P.desk[0] - 0.55, P.desk[1] + 0.6, 0.9); nancy.walkTo(P.desk[0] + 0.5, P.desk[1] + 0.8, 0.9);
      await L.wait(1.8);
      // 道具特写：原箱
      await L.shot({ pos: V(P.desk[0] - 0.2, 1.35, P.desk[1] + 0.9), look: V(P.desk[0], 1.0, P.desk[1]), mm: 55, dur: 1.2, ap: 0.6 });
      jon.play('pickup'); await L.wait(0.6); S.evCase.visible = false; au().ev.lockClick();
      // 南希离开时顺手拿了灭火器
      nancy.walkTo(P.ext[0] - 0.5, P.ext[1], 1.0); await L.wait(1.6); nancy.face(P.ext[0], P.ext[1]); nancy.play('pickup'); await L.wait(0.5); S.extinguisher.visible = false;
      await L.shot({ pos: V(P.ext[0] - 1.4, 1.2, P.ext[1] + 0.8), look: V(P.ext[0], 0.6, P.ext[1]), mm: 45, dur: 1.0, ap: 0.4 });
      L.toast('取回：原来的普通箱 · 灭火器');
      // 出场：警局后门内侧固定景，推门见后巷
      nancy.walkTo(P.backDoor[0], 1.0, 1.1); jon.walkTo(P.backDoor[0] - 0.6, 1.1, 1.1);
      await L.shot({ pos: V(P.backDoor[0] - 0.4, 1.5, 3.0), look: V(P.backDoor[0], 1.1, 0.1), mm: 30, dur: 2.2, ap: 0.08 });
      au().ev.creak(0.6); await L.tween(0.8, k => { backDoor.rotation.y = -1.3 * ease(k); });
      au().ev.doorOpen(); await L.wait(0.6);
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  function update(dt) {
    S.update && S.update(dt, api.camera.position);
    mark.update(dt);
    if (W.nR > 0.01) reach(nancy, NR, W.nPt, W.nR, 'r');
    if (W.pR > 0.01) reach(powell, PR, W.pPt, W.pR, 'r');
    // 普通箱被扣以后不能自己去拿（这一段由过场取回）
    if (L.phase === 'm33d-2' && L.canMove && !K.failOn && nancy.pos.z > 7.95) K.fail('还没到讯问桌就出了警局', 'station');
    K.postAnim();
  }

  L.start(api.from || 'fight');
  return L;
}

// =====================================================================
//  m33e · 巴勒帮（乔纳森 → 南希）21:02–21:12
// =====================================================================
function levelM33e(api) {
  const P = SP.m33e;
  const CPS = ['alley', 'stopped', 'after'];
  let L, K, D, GF;
  const W = { said: {}, phase: '', turned: false, drag: null, dragT: 0, boxOff: false, boxGo: false, jonT: 2, boxReturnGo: false, endGo: false };
  const cfg = baseCfg('m33e', CPS, {
    expoIn: 1.1, expoOut: 2.6, camOut: 3.0, far: 300,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onKey: e => { if (GF && GF.on && e.code === 'KeyE' && !e.repeat && GF.melee()) return true; if (GF && GF.onKey(e)) return true; return false; },
    onMouse: e => (GF && GF.onMouse(e)) || K.onMouse(e), onMouseUp: e => (GF && GF.onMouseUp(e)) || K.onMouseUp(e),
    debug: () => ({ W: { phase: W.phase, turned: W.turned, drag: W.drag && W.drag.a.name, dragT: +W.dragT.toFixed(1), boxOff: W.boxOff }, car: { x: +D.x.toFixed(1), z: +D.z.toFixed(1), v: +D.v.toFixed(1), hp: Math.round(D.hp) }, gang: E.map(e => ({ st: e.st, hits: e.hits })), hp: GF ? Math.round(GF.hp) : 0, fails: K.fails, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatAlley, beatFight, beatAfter], 'm34', 'm33e');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au, cam = api.camera;
  const nancy = L.actor('nancy', { player: true, name: '南希' });
  const jon = jonathan(L);
  const lead = L.actor('eric', { name: '巴勒帮头目' });
  const gang = [L.actor('brenner', { name: '巴勒帮' }), L.actor('eric', { name: '巴勒帮' }), L.actor('brenner', { name: '巴勒帮' })];
  tint(lead, 0.5, 0x6a4a30); gang.forEach((g, i) => tint(g, 0.45 + i * 0.05, [0x5a5040, 0x4a5a6a, 0x6a3a2a][i]));
  L.setPlayer(nancy); L.speakers = { '南希': nancy, '乔纳森': jon, '巴勒帮头目': lead, '头目': lead };
  const NR = armRig(nancy, 'r'), JR = armRig(jon, 'r');
  const mark = makeMarker(L);
  D = makeDriver(L, api, { car: S.car, vmax: 17, hitMsg: '车被挤到了边上', bounds: P.bounds, engine: 0.3 });
  // 皮卡照 re3 的 RAMPLAYER：近身就直接朝车撞（不是警察，不下车抓人）
  const T = S.trucks.map(m => makeChaser(L, D, m, { style: 'ram', stars: () => 3, vmax: D.vmax * 1.04, ramT: 4.5 }));
  // 普通箱里的枪 + 乔纳森父亲的左轮
  const gun = makePistol(); toHand(nancy, 'r', gun); gun.visible = false;
  const rev = makePistol(0.2); toHand(jon, 'r', rev); rev.visible = false;
  const ext = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.46, 14), new THREE.MeshStandardMaterial({ color: 0xc01a10, roughness: 0.4 })); toHand(nancy, 'l', ext, V(0, -0.2, 0.05));
  const E = [lead, ...gang].map((a, i) => { const p = makePistol(); toHand(a, 'r', p); return { a, pist: p, st: 'off', hits: 0, hp: 2, cd: 2, i }; });
  const BOX3 = P.containers.map(([x, z, w, d]) => [x - w / 2, 0, z - d / 2, x + w / 2, 2.6, z + d / 2]);
  const carBox = () => [D.x - 1.0, 0, D.z - 2.1, D.x + 1.0, 1.4, D.z + 2.1];
  const spray = { fire: () => { au().ev.static_(0.9); const f = cam.getWorldDirection(V()).setY(0).normalize(); const p0 = nancy.pos.clone().add(V(0, 1.1, 0)).addScaledVector(f, 0.5); let n = 0; for (const s of S.puffs) { if (s.userData.t < 2.6 || n > 9) continue; s.userData.t = 0; s.position.copy(p0); s.userData.v.copy(f).multiplyScalar(5 + Math.random() * 2).add(V((Math.random() - 0.5) * 1.4, Math.random() * 0.6, (Math.random() - 0.5) * 1.4)); n++; } } };
  L.__drv = () => D; L.__gf = () => GF; GF = makeGunfight(L, K, api, { shooter: nancy, enemies: E, boxes: BOX3, gunMesh: gun, name: '南希', downMsg: '被巴勒帮打倒了', failCp: () => 'stopped', spray, exit: [2, 120], muzzle: () => gun.userData.muzzle.getWorldPosition(V()), accuracy: 70, dmg: 13,
    onDown: e => { e.st = 'down'; e.a.overlay(null); e.a.release(); e.a.hold('knocked'); if (W.drag === e) { W.drag = null; W.boxOff = true; S.looseBox.position.set(e.a.pos.x, 0.1, e.a.pos.z); L.hintFlash('他倒了 — 把箱子拖回车上（E）', 2.6); } } });
  GF.boxes = BOX3.concat([[0, 0, 0, 0, 0, 0]]);
  L.warmViews = views([[0, 1.6, 2.4, 0, 1.2, 28], [1.2, 1.4, 10.6, 0, 1.0, 8], [0, 5, 40, 0, 1, 70], [8, 2.2, 92, 0, 1.2, 99], [-8, 1.6, 104, 0, 1.0, 96], [0, 9, 80, 0, 1, 100]]);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null); GF.setOn(false); GF.hp = 100; GF.mag = GF.magMax;
    for (const a of [nancy, jon, lead, ...gang]) { a.release(); a.show(true); a.yOff = 0; a.want = null; a.overlay(null); }
    W.said = {}; W.drag = null; W.dragT = 0; W.boxOff = false; W.boxReturnGo = false; W.endGo = false; W.jonT = 2;
    E.forEach(e => { e.st = 'off'; e.hits = 0; e.blind = 0; e.a.show(false); });
    S.looseBox.visible = false; S.carBox.visible = true; S.barrier.rotation.z = 0; rev.visible = false; gun.visible = false;
    S.trucks.forEach(t => { t.userData.wind.material.opacity = 0.9; t.userData.head.emissiveIntensity = 3; });
    T.forEach(t => { t.on = false; });
    if (at === 0) {
      W.turned = false; W.phase = 'alley';
      D.set(0, 8, Math.PI, 0); nancy.show(false); jon.show(false);
      T[0].set(-2.6, 31.5, Math.PI - 0.3); T[1].set(2.6, 31.5, Math.PI + 0.3);
    } else if (at === 1) {
      W.turned = true; W.phase = 'fight';
      D.set(P.stop[0], P.stop[1], 0, 0);
      T[0].set(0.4, P.crossing[1] - 1.5, Math.PI / 2); T[1].set(1.5, P.stop[1] - 9, 0.2);
      nancy.place(-1.6, P.stop[1] - 0.6, 0); jon.place(1.6, P.stop[1] - 0.2, 0);
      state.yaw = Math.PI; state.pitch = -0.08;
    } else {
      W.turned = true; W.phase = 'after';
      D.set(P.stop[0], P.stop[1], 0, 0); T.forEach(t => { t.set(30, 140, 0); t.mesh.visible = false; });
      nancy.place(-1.6, P.stop[1] - 0.6, 0); jon.place(1.6, P.stop[1] - 0.2, 0);
    }
    S.trucks.forEach(t => { t.visible = at < 2; });
    L.dynSolids = () => (W.phase === 'fight' || W.phase === 'after' ? [[D.x - 1.0, D.z - 2.1, D.x + 1.0, D.z + 2.1], [T[0].x - 1.0, T[0].z - 2.6, T[0].x + 1.0, T[0].z + 2.6]] : []);
  }
  // ---------------------------------------------------------------- 1【演出 12 秒】后巷：两辆没熄火的皮卡横在巷口 · 2【可玩·乔纳森】货场追车
  async function beatAlley(first) {
    L.phase = 'm33e-1'; L.cp = 'alley';
    if (first) { await boot(L, api, 1200); }
    if (!W.introDone) {
      W.introDone = true;
      await L.cine(async () => {
        L.card('第五幕 · 门', '巴勒帮', '霍金斯警局后巷 · 11 月 9 日 21:02');
        // 乔纳森把原箱塞进后座
        jon.show(true); nancy.show(true); jon.place(-1.1, 7.2, 0); nancy.place(1.2, 6.4, 0); toHand(nancy, 'r', ext, V(0, -0.2, 0.05));
        await L.shot({ pos: V(0.4, 1.6, 2.0), look: V(-0.6, 1.0, 8.2), mm: 30, dur: 2.0, ap: 0.12 });
        L.cardOff(); au().ev.carDoor(false);
        // 巷口两辆皮卡同时开远光
        S.trucks.forEach(t => { t.userData.head.emissiveIntensity = 6; }); au().ev.engineStart(); L.shake = 0.03;
        await L.shot({ pos: V(1.4, 1.4, 4.2), look: V(0, 1.1, 30), mm: 40, dur: 1.4, ap: 0.08 });
        lead.show(true); lead.place(0.2, 28.6, Math.PI); lead.walkTo(0.2, 26.2, 1.0);
        await L.shot({ pos: V(-1.2, 1.5, 22), look: () => lead.head(V()), mm: 45, dur: 0.1, ap: 0.3 });
        await L.say('巴勒帮头目', '警察扣下的东西，警察不要了，我们要。箱子放地上，钥匙也放地上。');
        await L.shot({ pos: () => jon.head(V()).add(V(0.6, 0.0, -0.8)), look: head(jon), mm: 45, dur: 0.1, ap: 0.5 });
        await L.say('乔纳森', '里面没有钱。');
        await L.shot({ pos: V(-1.2, 1.5, 22), look: () => lead.head(V()), mm: 45, dur: 0.1, ap: 0.3 });
        await L.say('头目', '我看见里面是什么了。');
        // 南希把灭火器换到左手，右手按住后座车门
        toHand(nancy, 'l', ext, V(0, -0.2, 0.05));
        await L.shot({ pos: () => nancy.pos.clone().add(V(0.8, 1.1, -0.6)), look: () => nancy.pos.clone().add(V(-0.2, 0.9, 0.2)), mm: 50, dur: 1.2, ap: 0.6 });
        lead.walkTo(0.2, 30, 1.4); await L.wait(0.6); lead.show(false);
        au().ev.carDoor(true); jon.show(false); nancy.show(false);
      });
    }
    W.phase = 'drive';
    D.start(); D.hud.title('甩开巴勒帮'); D.hud.meter(null);
    L.objective('倒车冲出后巷<br><small>S 倒车 · 从两辆皮卡中间的空当冲出去</small>');
    await L.until(() => D.z > 31);
    if (!W.turned) {
      await L.cine(async () => {
        // 甩尾掉头进货场
        au().ev.drag(); L.shake = 0.06;
        await L.shot({ pos: V(D.x + 6, 2.2, D.z + 4), look: V(D.x, 0.8, D.z), mm: 30, dur: 0.1, ap: 0.1, subject: S.car });
        await L.tween(0.8, k => { D.yaw = lerp(Math.PI, 0, ease(k)); D.z += 0.06; D.place(); });
        D.v = 4;
      });
      W.turned = true;
    }
    T.forEach(t => { t.on = true; });
    D.start();
    L.objective('在货场甩开两辆皮卡<br><small>别被挤到围栏边 · 绕过平交道栏杆</small>');
    L.hintFlash('这段不会有警察 — 只算车的损坏', 2.6);
    S.barrierLamp.I = 3;
    await L.until(() => D.z > 90);
    // 前方皮卡横在道口逼停
    D.stop(); T.forEach(t => { t.on = false; });
    await L.cine(async () => {
      await L.shot({ pos: V(-7, 1.6, 104), look: V(0, 1.0, 97), mm: 30, dur: 0.1, ap: 0.08 });
      await L.tween(1.0, k => { T[0].x = lerp(T[0].x, 0.4, k); T[0].z = lerp(T[0].z, P.crossing[1] - 1.5, k); T[0].yaw = lerp(T[0].yaw, Math.PI / 2, k); T[0].place(); D.z = lerp(D.z, P.stop[1], k); D.x = lerp(D.x, P.stop[0], k); D.yaw = lerp(D.yaw, 0, k); D.place(); });
      au().ev.thud(); L.shake = 0.12; au().ev.cartHit && au().ev.cartHit(1);
    });
    L.cp = 'stopped'; L.toast('▸ 检查点 · 被逼停在道口');
  }
  // ---------------------------------------------------------------- 3【可玩·南希】货柜间掩体射击：灭火器、箱子被拖离车辆
  async function beatFight(first) {
    L.phase = 'm33e-3'; L.cp = 'stopped';
    if (first) { await boot(L, api, 1000); }
    W.phase = 'fight';
    L.canMove = false;
    await L.cine(async () => {
      nancy.show(true); jon.show(true); nancy.place(-1.6, P.stop[1] - 0.6, 0); jon.place(1.6, P.stop[1] - 0.2, 0);
      au().ev.carDoor(false);
      // 南希从普通箱里取出枪械；乔纳森拿父亲的左轮守另一侧
      gun.visible = true; rev.visible = true;
      await L.shot({ pos: () => nancy.pos.clone().add(V(-0.9, 1.2, -1.2)), look: () => nancy.pos.clone().add(V(0.4, 1.0, 1.2)), mm: 35, dur: 1.4, ap: 0.2 });
    });
    GF.boxes = BOX3.concat([carBox(), [T[0].x - 2.5, 0, T[0].z - 1.0, T[0].x + 2.5, 1.6, T[0].z + 1.0]]);
    GF.spawn([
      { e: E[0], from: [T[0].x - 1, T[0].z + 1.2], spot: [-4.0, 103.6] },
      { e: E[1], from: [T[0].x + 1, T[0].z + 1.2], spot: [3.4, 103.4] },
      { e: E[2], from: [T[1].x, T[1].z - 2], spot: [5.0, 88.0], fromYaw: 0 },
      { e: E[3], from: [T[1].x - 1, T[1].z - 2], spot: [-3.0, 86.5], fromYaw: 0 },
    ]);
    GF.setOn(true); handsFree(L); state.yaw = Math.PI; state.pitch = -0.08;
    L.objective('打退巴勒帮<br><small>右键瞄准 · 左键开枪 · R 换弹 · Q 换灭火器（白雾里靠近按 E 打倒）</small>');
    W.dragT0 = L.t + 9;
    await L.until(() => E.every(e => e.st === 'down' || e.st === 'gone') && !W.drag && !W.boxOff);
    GF.setOn(false); L.objective(''); K.meter(null); GF.p2(null);
    L.cp = 'after';
  }
  // ---------------------------------------------------------------- 4【演出 10 秒】皮卡尾灯退向公路 · 5【可玩】开回体育馆
  async function beatAfter(first) {
    L.phase = 'm33e-4'; L.cp = 'after';
    if (first) { await boot(L, api, 1000); }
    W.phase = 'after';
    L.canMove = false;
    await L.cine(async () => {
      S.trucks.forEach(t => { t.visible = true; });
      // 头目那辆皮卡的挡风玻璃碎了
      await L.shot({ pos: V(-6, 1.4, 104.5), look: V(T[0].x, 1.4, T[0].z), mm: 40, dur: 0.1, ap: 0.2 });
      au().ev.clang(0.8); S.trucks[0].userData.wind.material.opacity = 0.25; L.shake = 0.05;
      lead.show(true); lead.release(); lead.place(T[0].x - 1.2, T[0].z + 1.6, Math.PI);
      for (const e of E.slice(1)) { e.a.show(true); e.a.release(); }
      await L.shot({ pos: V(-3.4, 1.5, 100.4), look: () => lead.head(V()), mm: 45, dur: 0.1, ap: 0.3 });
      await L.say('头目', '这镇上不止你们有枪。');
      // 剩下的人把倒地的同伙拖上车，掉头逃走
      E.slice(1).forEach((e, i) => e.a.walkTo(T[0].x + (i - 1), T[0].z + 1.2, 1.6).then(() => e.a.show(false)).catch(() => {}));
      lead.walkTo(T[0].x, T[0].z + 1.2, 1.4).then(() => lead.show(false)).catch(() => {});
      await L.shot({ pos: V(0, 9, 86), look: V(0, 0.8, 101), mm: 26, dur: 0.1, ap: 0.04 });
      au().ev.engineStart(); await L.wait(1.4);
      await L.tween(2.2, k => { T[0].x = lerp(0.4, 14, k * k); T[0].z = lerp(P.crossing[1] - 1.5, 146, k); T[0].yaw = lerp(Math.PI / 2, 0.2, k); T[0].place(); T[1].x = lerp(T[1].x, 10, k); T[1].z = lerp(T[1].z, 150, k * k); T[1].place(); });
      S.trucks.forEach(t => { t.visible = false; });
      // 南希把打空的弹匣扔回箱里
      nancy.face(D.x, D.z - 1.4);
      await L.shot({ pos: () => nancy.head(V()).add(V(0.6, 0.0, -0.8)), look: head(nancy), mm: 45, dur: 0.1, ap: 0.5 });
      au().ev.keys(0.3);
      await L.say('南希', '今晚要对付的东西，比你们难打。');
      // 乔纳森检查箱子，锁扣还扣着
      jon.walkTo(D.x + 0.6, D.z - 1.6, 0.9); await L.wait(0.8); jon.face(D.x, D.z - 1.2); au().ev.lockClick();
      await L.shot({ pos: () => jon.head(V()).add(V(0.6, 0.0, 0.8)), look: head(jon), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('乔纳森', '箱子还在。');
      await L.say('南希', '那就走。');
      au().ev.carDoor(false); nancy.show(false); jon.show(false); au().ev.carDoor(true);
    });
    // 操作交给乔纳森，两人开车回到体育馆
    L.setPlayer(jon);
    D.start(); D.hud.title('回体育馆'); D.hp = Math.max(D.hp, 60);
    L.objective('开回体育馆');
    await L.until(() => D.z > 136);
    D.stop(); L.objective('');
    await L.cine(async () => {
      await L.shot({ pos: V(D.x + 5, 2.0, D.z + 6), look: V(D.x, 1.0, D.z), mm: 30, dur: 1.6, ap: 0.1, subject: S.car });
      L.card('', '南希', '21:20 · 县方准备签收 · 她去接收点');
      await L.wait(2.4);
      L.card('', '乔纳森', '21:20 · 留在体育馆 · 普通箱和灭火器在他手里');
      await L.wait(2.4); L.cardOff();
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  function update(dt) {
    S.update(dt, cam.position);
    mark.update(dt);
    D.update(dt);
    // 皮卡：把车往围栏边挤
    if (W.phase === 'drive' && D.on && W.turned && !L.inCine) {
      for (const t of T) t.update(dt, () => { D.damage(14, '皮卡撞上来了'); D.x += (D.x > 0 ? 1 : -1) * 0.8; L.shake = 0.16; });
      // 平交道栏杆
      if (Math.abs(D.z - (P.crossing[1] - 3.5)) < 1.6 && D.x > -5.5 && D.x < 2.3 && !K.failOn) { D.damage(16, '撞上了平交道栏杆'); D.v = Math.min(D.v, 2); D.z -= 1.2; }
      if (D.hp <= 0 && !K.failOn) K.fail('车被巴勒帮撞坏了 — 从后巷重来', 'alley');
    }
    if (W.phase === 'fight') updateFight(dt);
    GF.update(dt);
    K.postAnim();
  }
  function updateFight(dt) {
    if (!GF.on || L.inCine || K.failOn) return;
    // 乔纳森守另一侧：隔一阵开一枪，偶尔打中
    W.jonT -= dt;
    if (W.jonT <= 0) { W.jonT = 1.6 + Math.random() * 1.2; const tg = E.filter(e => e.st === 'fight' && !(e.blind > 0)); if (tg.length) { const e = tg[Math.floor(Math.random() * tg.length)]; jon.face(e.a.pos.x, e.a.pos.z); jon.overlay('aim_pistol'); GF.flash.position.copy(rev.userData.muzzle.getWorldPosition(V())); GF.flash.intensity = 18; au().ev.snap(); if (Math.random() < 0.28) { e.hits++; e.a.root.rotation.z = 0.25; au().ev.thud(); if (e.hits >= e.hp) { e.st = 'down'; e.a.overlay(null); e.a.hold('knocked'); } } } }
    // 有人绕到车后去拖箱子
    if (!W.drag && !W.boxOff && !W.dragDone && L.t > W.dragT0) {
      const e = E.find(x => x.st === 'fight' && x.i >= 2);
      if (e) { W.drag = e; e.st = 'special'; e.a.overlay(null); e.a.walkTo(D.x - 0.4, D.z - 2.6, 2.4).catch(() => {}); W.dragT = 14; L.hintFlash('有人在拖车上的箱子！— 倒计时内把他打退，把箱子拖回车上', 3.2); }
    }
    if (W.drag) {
      const e = W.drag;
      if (!e.a.want && !S.looseBox.visible) { S.carBox.visible = false; S.looseBox.visible = true; au().ev.drag(); e.a.walkTo(e.a.pos.x + 3.5, e.a.pos.z - 7, 0.9).catch(() => {}); }
      if (S.looseBox.visible) S.looseBox.position.set(e.a.pos.x + 0.3, 0.1, e.a.pos.z - 0.4);
    }
    if (W.drag || W.boxOff) {
      W.dragT -= dt; GF.p2('箱子', W.dragT / 14); K.meter('箱子被拖离车辆', W.dragT / 14, true);
      if (W.boxOff && !W.boxInter) { W.boxInter = true; L.addInteract({ pos: () => S.looseBox.position.clone().add(V(0, 0.3, 0)), r: 1.6, cone: 1.4, label: '把箱子拖回车上', on: () => W.boxOff, use: () => { W.boxReturnGo = true; } }); mark(() => S.looseBox.position.clone().add(V(0, 0.4, 0))); }
      if (W.boxReturnGo) { W.boxReturnGo = false; W.boxOff = false; W.dragDone = true; S.looseBox.visible = false; S.carBox.visible = true; nancy.play('pickup'); au().ev.drag(); L.clearInteract(); W.boxInter = false; mark(null); K.meter(null); GF.p2(null); L.toast('箱子回到车上了'); }
      if (W.dragT <= 0 && !K.failOn) K.fail('装备箱被巴勒帮抢走了', 'stopped');
    }
  }

  L.start(api.from || 'alley');
  return L;
}

// =====================================================================
//  m34 · 对质（霍普）20:55 实验室正门接收台
// =====================================================================
function levelM34(api) {
  const P = SP.m34;
  const CPS = ['evidence', 'talk', 'page', 'sign'];
  let L, K;
  const W = { said: {}, receipt: false, photos: false, pageGo: false, pageRead: false, takeGo: false, took: false, joyceGo: false, bR: 0, bPt: V(), hR: 0, hPt: V(), press: 0 };
  const cfg = baseCfg('m34', CPS, {
    expoIn: 1.1, camIn: 2.0,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { receipt: W.receipt, photos: W.photos, pageRead: W.pageRead, took: W.took, press: +W.press.toFixed(2) }, fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatEvidence, beatTalk, beatPage, beatSign], 'm35', 'm34');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const hopper = L.actor('hopper', { player: true, name: '霍普' });
  const joyce = L.actor('joyce', { name: '乔伊斯' });
  const brenner = L.actor('brenner', { name: '布伦纳' });

  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '乔伊斯': joyce, '布伦纳': brenner };
  const HR = armRig(hopper, 'r'), BR = armRig(brenner, 'r');
  const mark = makeMarker(L);
  const DK = V(P.desk[0], 1.035, P.desk[1]);
  L.warmViews = views([[1.8, 1.6, 4.0, 0, 1.4, -3.6], [0.4, 1.3, 0.4, 0, 1.04, -0.6], [2.6, 1.6, -1.2, 0.6, 1.6, -3.6], [-0.8, 1.6, -1.0, 0.6, 1.6, -3.6], [-2.4, 1.6, -0.8, -2.4, 1.9, -2.9], [3.4, 1.4, 0.2, 3.4, 0.9, -0.8], [-4.0, 1.4, 2.4, -5.2, 1.0, 3.6]]);
  function drawMon(i, f) { const m = S.monitors[i], c = m.userData.tex.image, g = c.getContext('2d'); f(g, c.width, c.height); m.userData.tex.needsUpdate = true; }
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    for (const a of [hopper, joyce, brenner]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.said = {}; W.bR = W.hR = 0; W.pageGo = false; W.takeGo = false; W.joyceGo = false;
    brenner.place(P.brenner[0], P.brenner[1], 0); joyce.place(P.joyce[0], P.joyce[1], Math.PI); joyce.hold('sit', { instant: true, loop: true });
    for (const k in S.docs) S.docs[k].visible = false;
    W.receipt = at > 0; W.photos = at > 0; W.pageRead = at > 2; W.took = false; W.press = at >= 1 ? 0.55 : 0.2;
    if (at > 0) { S.docs.receipt.visible = true; S.docs.receipt.position.set(DK.x - 0.15, DK.y + 0.008, DK.z); S.docs.photo1.visible = S.docs.photo2.visible = true; S.docs.photo1.position.set(DK.x - 0.2, DK.y + 0.004, DK.z + 0.12); S.docs.photo2.position.set(DK.x - 0.08, DK.y + 0.004, DK.z + 0.14); }
    if (at === 0) { hopper.place(P.hope0[0], P.hope0[1], Math.PI); state.yaw = 0; state.pitch = -0.05; }
    else { hopper.place(0.3, 0.2, Math.PI); state.yaw = 0; state.pitch = -0.1; }
    drawMon(1, (g, w, h) => { g.fillStyle = '#081008'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a8a4a'; g.font = '14px Courier New'; g.fillText('锁环压力 · RING P', 8, 18); });
    L.dynSolids = () => [];
  }
  // ---------------------------------------------------------------- 34A【可玩】门厅长焦，出示证据时切手部特写
  async function beatEvidence(first) {
    L.phase = 'm34-A'; L.cp = 'evidence';
    if (first) { au().fade('hum', 0.06, 2); await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '对质', '霍金斯国家实验室 · 正门接收台 · 11 月 9 日 20:55');
      // 门厅长焦：布伦纳在正门耐压隔栅后等候
      await L.shot({ pos: V(1.6, 1.6, 5.4), look: () => brenner.head(V()).add(V(0, -0.2, 0)), mm: 85, dur: 2.6, ap: 0.2 });
      L.cardOff();
      await L.shot({ pos: V(-3.6, 1.4, 1.6), look: () => joyce.head(V()), mm: 45, dur: 1.2, ap: 0.4 });
    });
    handsFree(L);
    L.objective('在接收台上出示证据<br><small>县方受理回执平放 · 两张即显照片放在回执下面</small>');
    mark(V(DK.x, 1.4, DK.z));
    L.addInteract({ pos: DK.clone(), r: 1.6, cone: 1.3, label: '平放县方受理回执', on: () => !W.receipt, use: () => { W.receipt = true; hopper.play('pickup'); S.docs.receipt.visible = true; S.docs.receipt.position.set(DK.x - 0.15, DK.y + 0.008, DK.z); au().ev.papers(); } });
    L.addInteract({ pos: DK.clone(), r: 1.6, cone: 1.3, label: '把两张即显照片放在回执下面', on: () => W.receipt && !W.photos, use: () => { W.photos = true; S.docs.photo1.visible = S.docs.photo2.visible = true; S.docs.photo1.position.set(DK.x - 0.2, DK.y + 0.004, DK.z + 0.12); S.docs.photo2.position.set(DK.x - 0.08, DK.y + 0.004, DK.z + 0.14); au().ev.papers(); } });
    await L.until(() => W.photos);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      // 手部特写
      await L.shot({ pos: V(DK.x + 0.35, 1.45, DK.z + 0.55), look: V(DK.x - 0.12, DK.y, DK.z + 0.06), mm: 60, dur: 1.4, ap: 0.7, focus: 0.65 });
      await L.shot({ pos: V(-0.8, 1.6, -1.0), look: () => brenner.head(V()), mm: 50, dur: 0.1, ap: 0.4 });
      await L.say('布伦纳', '警长，你手里有几张纸。我有整座设施。');
      await L.shot({ pos: V(1.2, 1.65, -1.6), look: () => hopper.head(V()), mm: 50, dur: 0.1, ap: 0.4 });
      await L.say('霍普', '县里也有一套。假尸的批次号，是你们的。现在让你的外勤停手。');
      // 布伦纳向下看完两份编号，按住内线要求外勤回场
      await L.shot({ pos: V(0.2, 1.3, -1.4), look: V(DK.x - 0.12, DK.y, DK.z + 0.06), mm: 50, dur: 1.4, ap: 0.5 });
      brenner.face(2.0, -2.6); W.bPt.set(2.0, 1.6, -2.55); await L.tween(0.5, k => { W.bR = k; }); au().ev.radio();
      L.showSub('', '扩音器里，保全主管确认了命令：外勤收队回场。'); await L.wait(2.6); L.hideSub(); au().ev.radioEnd();
      await L.tween(0.3, k => { W.bR = 1 - k; }); brenner.faceYaw(0);
    });
    L.toast('▸ 实验室外勤压迫状态结束');
    L.cp = 'talk';
  }
  // ---------------------------------------------------------------- 34B【演出 16 秒】双线玻璃的反射切换，两人站位保持轴线
  async function beatTalk(first) {
    L.phase = 'm34-B'; L.cp = 'talk';
    if (first) { au().fade('hum', 0.06, 2); await boot(L, api, 1000); }
    L.canMove = false;
    await L.cine(async () => {
      hopper.place(0.3, 0.2, Math.PI);
      await L.shot({ pos: V(1.6, 1.62, -1.6), look: () => hopper.head(V()), mm: 45, dur: 0.1, ap: 0.3 });
      await L.say('霍普', '还有你们关过的孩子。你抓了她。');
      await L.shot({ pos: V(-1.0, 1.62, -1.4), look: () => brenner.head(V()), mm: 45, dur: 0.1, ap: 0.3 });
      await L.say('布伦纳', '我救过那个孩子。');
      await L.shot({ pos: V(1.6, 1.62, -1.6), look: () => hopper.head(V()), mm: 50, dur: 0.1, ap: 0.4 });
      await L.say('霍普', '她要自己决定谁能看她的档案。');
      // 门厅传来呼叫：两名值班维护员卡在下层冷却阀间；锁环的压力异常攀升
      au().ev.phoneRing(); au().ev.static_(0.6);
      L.showSub('', '门厅呼叫：两名值班维护员卡在下层冷却阀间。'); await L.wait(2.4); L.hideSub();
      brenner.face(P.monitor[0] + 0.78, P.grille - 0.7);
      await L.shot({ pos: V(P.monitor[0] + 0.6, 1.8, P.grille + 0.9), look: V(P.monitor[0] + 0.78, 1.9, P.grille - 0.7), mm: 45, dur: 0.1, ap: 0.3 });
      await L.tween(2.0, k => { W.press = lerp(0.55, 0.92, k); drawMon(1, (g, w, h) => { g.fillStyle = '#081008'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a8a4a'; g.font = '14px Courier New'; g.fillText('锁环压力 · RING P', 8, 18); g.fillStyle = W.press > 0.8 ? '#ff3020' : '#e8c040'; g.fillRect(20, h - 20 - (h - 50) * W.press, 50, (h - 50) * W.press); g.fillText((W.press * 100).toFixed(0) + '%', 90, h - 30); }); });
      au().ev.sting();
    });
    L.cp = 'page';
  }
  // ---------------------------------------------------------------- 34C【混合】打开工程图时补一次侧剖面，随后回到实景
  async function beatPage(first) {
    L.phase = 'm34-C'; L.cp = 'page';
    if (first) { au().fade('hum', 0.06, 2); await boot(L, api, 1000); }
    L.canMove = false;
    await L.cine(async () => {
      // 布伦纳拿出缺失的关停页，从递件槽推过来
      brenner.walkTo(0.2, -2.8, 0.8); await L.wait(0.9); brenner.faceYaw(0);
      W.bPt.set(0, 1.08, -1.6); await L.tween(0.5, k => { W.bR = k; });
      S.docs.page.visible = true; S.docs.page.position.set(0, 1.09, -1.4);
      await L.tween(0.7, k => { S.docs.page.position.z = lerp(-1.4, -0.75, k); });
      await L.tween(0.3, k => { W.bR = 1 - k; }); au().ev.papers();
    });
    handsFree(L);
    L.objective('拿起关停页');
    mark(V(0, 1.4, -0.75));
    L.addInteract({ pos: V(0, 1.1, -0.75), r: 1.5, cone: 1.3, label: '看关停页', use: () => { W.pageGo = true; } });
    await L.until(() => W.pageGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await pagePanel();
    await L.cine(async () => {
      await L.shot({ pos: V(1.6, 1.62, -1.6), look: () => hopper.head(V()), mm: 50, dur: 0.1, ap: 0.4 });
      await L.say('霍普', '到哪边的人才能把两道边都抓住？');
      await L.shot({ pos: V(-1.0, 1.62, -1.4), look: () => brenner.head(V()), mm: 50, dur: 0.1, ap: 0.4 });
      await L.say('布伦纳', '颠倒的那边。她要留到缝合完成。');
    });
    W.pageRead = true;
    L.cp = 'sign';
  }
  function pagePanel() {
    let url = ''; try { url = S.docs.page.material.map.image.toDataURL(); } catch (e) { }
    const steps = [
      ['体育馆的独立副站，以旧支路对准还开着的主门。红轮廓闭合以后，才能通行。'],
      ['救援名单上该撤回的人，要一个一个确认到了现实这边，实验室才能在本地解除机械锁环。'],
      ['外侧支架完成不了最后的压合。封门的人必须跨到颠倒的那一侧，在两道红边都能握住的位置，把两边压到完全接触。'],
      ['两道红边之间会先缩到人过不去。她要一直站在颠倒侧压到最后 — 另一端的主门也随之闭合。'],
    ];
    const { box, close } = K.panel(`<h3>关停页 · 机械锁环 · 双边压合（侧剖面）</h3><div class="row"><div class="card" style="flex:1.2">${url ? `<img src="${url}" style="max-width:100%">` : ''}</div><div class="card"><div class="st"></div><button class="ok nx">下一条</button></div></div><p class="msg"></p>`);
    const st = box.querySelector('.st'), nx = box.querySelector('.nx');
    let i = 0, res; const done = new Promise(r => { res = r; });
    const show = () => { st.innerHTML = steps.slice(0, i + 1).map((s, k) => `<p style="margin:4px 0;${k === i ? 'color:#1e2a52' : 'color:#7a6a50'}">${k + 1}. ${s[0]}</p>`).join(''); nx.textContent = i < steps.length - 1 ? '下一条' : '看明白了'; };
    nx.onclick = () => { au().ev.papers(); if (i < steps.length - 1) { i++; show(); } else { close(); res(); } };
    show(); L.pageApi = { next: () => nx.onclick() };
    return done;
  }
  // ---------------------------------------------------------------- 34D【可玩】小屏上同时可见维护员画面和签字台
  async function beatSign(first) {
    L.phase = 'm34-D'; L.cp = 'sign';
    if (first) { au().fade('hum', 0.06, 2); await boot(L, api, 1000); S.docs.page.visible = true; S.docs.page.position.set(0, 1.09, -0.75); }
    L.canMove = false;
    await L.cine(async () => {
      // 布伦纳签县方移交许可，交体育馆钥匙配置页和关停页
      brenner.walkTo(P.sign[0] - 0.2, P.grille - 0.9, 0.8); await L.wait(1.2); brenner.faceYaw(0);
      await L.shot({ pos: V(P.sign[0] - 1.6, 1.6, P.sign[1] + 1.4), look: V(P.sign[0] - 0.4, 1.3, P.grille - 0.6), mm: 35, dur: 0.1, ap: 0.2 });
      W.bPt.set(P.sign[0] - 0.2, 1.0, P.grille - 0.6); await L.tween(0.4, k => { W.bR = k; }); au().ev.scrape(0.3); await L.wait(0.9); await L.tween(0.3, k => { W.bR = 1 - k; });
      S.docs.permit.visible = true; S.docs.permit.position.set(0.25, 1.09, -0.75); au().ev.papers();
    });
    handsFree(L);
    L.objective('拿走移交许可、钥匙配置页和关停页');
    mark(V(0.1, 1.4, -0.75));
    L.addInteract({ pos: V(0.1, 1.1, -0.75), r: 1.5, cone: 1.3, label: '收下三份文件', on: () => !W.took, use: () => { W.takeGo = true; } });
    await L.until(() => W.takeGo);
    L.clearInteract(); mark(null); L.canMove = false;
    W.took = true; S.docs.page.visible = false; S.docs.permit.visible = false; hopper.play('pickup'); au().ev.papers();
    await L.cine(async () => {
      // 小屏上同时可见维护员画面
      await L.shot({ pos: V(-1.2, 1.7, -0.4), look: V(P.monitor[0] + 0.4, 1.9, P.grille - 0.7), mm: 35, dur: 0.1, ap: 0.15 });
      await L.say('霍普', '先把人带出来。体育馆报完撤离名单，你们才能动锁环。');
      await L.shot({ pos: V(-1.0, 1.62, -1.4), look: () => brenner.head(V()), mm: 50, dur: 0.1, ap: 0.4 });
      await L.say('布伦纳', '接到确认。按顺序。');
    });
    handsFree(L);
    L.objective('把钥匙配置页交给乔伊斯<br><small>她先回体育馆布置接应 · 收据和紧急通行条你自己留着</small>');
    mark(() => joyce.head(V()).add(V(0, 0.2, 0)));
    L.addInteract({ pos: () => joyce.head(V()).add(V(0, -0.2, 0)), r: 1.8, cone: 1.3, label: '交给乔伊斯', use: () => { W.joyceGo = true; } });
    await L.until(() => W.joyceGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      joyce.release(); joyce.play('stand_up'); await L.wait(1.0); joyce.face(hopper.pos.x, hopper.pos.z);
      W.hPt.copy(hopper.pos).lerp(joyce.pos, 0.5).add(V(0, 1.1, 0)); await L.tween(0.5, k => { W.hR = k; }); au().ev.papers(); await L.tween(0.3, k => { W.hR = 1 - k; });
      joyce.walkTo(0, 5.6, 1.4);
      await L.shot({ pos: V(-4.6, 1.5, -0.6), look: () => joyce.head(V()), mm: 32, dur: 2.4, ap: 0.12 });
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    if (W.bR > 0.01) reach(brenner, BR, W.bPt, W.bR, 'r');
    if (W.hR > 0.01) reach(hopper, HR, W.hPt, W.hR, 'r');
    K.postAnim();
  }

  L.start(api.from || 'evidence');
  return L;
}
