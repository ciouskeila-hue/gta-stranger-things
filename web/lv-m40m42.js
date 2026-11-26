// lv-m40m42.js — 尾声 · 圣诞夜 m40–m42（G 批）
//   m40 一个多月后（麦克）：开门、退开一步让威尔自己跨过门槛 → 厨房里的饼干和水、圣诞卡 → 地下室：抚平旧地图、纸门放回中央、挡住红骰 → 走过去
//       检查点：door | kitchen | board | play
//   m41 树林里的箱子（霍普）：开到白牌、熄远灯、掸黄标识 → 林道复查、巡查本 → 旧木箱：放新保鲜盒、收走上回那盒 → 回车上
//       检查点：road | check | box | back
//   m42 雪（麦克）：收拾残局 → 两个短的、一个长的 → 窗台：半圈雪印，隔着玻璃敲回去 → 留一点光 → 终场卡
//       检查点：tidy | blink | window | end
import * as THREE from './vendor/three.module.min.js';
import { createLevel, V, clamp, lerp, ease } from './levelkit.js';
import { buildSet, SP, HX } from './set-m40m42.js';
import { makeKit, makeTpCam, handsFree, dynRes, guardShots, boot, chain, views, head, reach, armRig, bone, tint, goto, makeMarker } from './lv-m21m27.js';
import { makeDriver } from './kit-action.js';

const COLORS = { '麦克': '#9fd0ff', '威尔': '#b8e0a0', '乔伊斯': '#ffb0a6', '霍普': '#e8c878' };
function baseCfg(id, CPS, o) { return { id, colors: COLORS, firstCp: CPS[0], build: r => buildSet(id, r), expoIn: 1.5, expoOut: 2.4, fillOut: 0.2, camIn: 1.9, walkSpeed: 1.4, runSpeed: 3.6, ...o }; }
export function createMission(api) { const f = { m40: levelM40, m41: levelM41, m42: levelM42 }[api.mission] || levelM40; return f(api); }
function willActor(L) { const a = L.actor('mike', { name: '威尔' }); tint(a, 0.85, 0xb8c8d8); if (a.ok) a.root.scale.setScalar(0.96); return a; }
function setWorld(o, v) { if (o.parent) { o.parent.updateMatrixWorld(true); o.position.copy(o.parent.worldToLocal(v.clone())); } else o.position.copy(v); }
function rhythm(L, K) {
  const R = { seq: [], downT: 0, ok: false, on: false };
  R.start = () => { R.seq = []; R.ok = false; R.on = true; };
  R.key = down => { if (!R.on) return; if (down) { R.downT = L.t; return; } const s = L.t - R.downT >= 0.45 ? 'L' : 'S'; R.seq.push(s); L.au().ev.knock(s === 'L' ? 0.6 : 0.35); K.beat(R.seq.map(x => (x === 'L' ? '—' : '·')).join(' '), 1.2); if (R.seq.length === 3) { if (R.seq.join('') === 'SSL') { R.ok = true; R.on = false; } else { L.hintFlash('两短一长 — 第三下按住，拖长', 2); R.seq = []; } } };
  return R;
}

// =====================================================================
//  m40 · 一个多月后（麦克）1983/12/24 17:30
// =====================================================================
function levelM40(api) {
  const P = SP.m40;
  const CPS = ['door', 'kitchen', 'board', 'play'];
  let L, K;
  const W = { said: {}, doorGo: false, backed: false, pourGo: false, poured: false, kettleGo: false, mapGo: false, mapFlat: false, pdGo: false, pd: false, catchOn: false, caught: false, catchT: 0, jR: 0, jPt: V(), wR: 0, wPt: V(), wL: 0, wLPt: V(), mR: 0, mPt: V(), mL: 0, mLPt: V() };
  const cfg = baseCfg('m40', CPS, {
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onKey: e => { if (W.catchOn && e.code === 'KeyE' && !e.repeat) { W.caught = true; return true; } return false; },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { backed: W.backed, poured: W.poured, mapFlat: W.mapFlat, pd: W.pd, caught: W.caught }, mike: mike.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatDoor, beatKitchen, beatBoard, beatPlay], 'm41', 'm40');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const mike = L.actor('mike', { player: true, armDamp: 0.45, name: '麦克' });
  const will = willActor(L), joyce = L.actor('carla', { name: '乔伊斯' });
  tint(joyce, 0.95, 0xc8a888);
  L.setPlayer(mike); L.speakers = { '麦克': mike, '威尔': will, '乔伊斯': joyce };
  const MR = armRig(mike, 'r'), ML = armRig(mike, 'l'), WR = armRig(will, 'r'), WL = armRig(will, 'l'), JR = armRig(joyce, 'r');
  const mark = makeMarker(L);
  const TABLE = V(-1.0, 0.76, 0.4);
  const PD0 = S.paperDoor ? S.paperDoor.position.clone() : null, PDQ = S.paperDoor ? S.paperDoor.quaternion.clone() : null;
  const MF0 = S.mikeFig ? S.mikeFig.position.clone() : null;
  L.warmViews = views([[HX + 0.6, 1.6, 0.9, HX - 5, 1.2, 0], [HX - 3.2, 1.3, 1.2, HX - 5.6, 1.1, 0], [HX + 5.0, 1.6, 1.6, HX + 6.6, 0.9, 0.2], [HX + 6.0, 1.3, -1.2, HX + 7.0, 0.95, -2.5], [0.6, 0.3, 1.5, -1.0, 0.76, 0.4], [-0.2, 1.4, 1.3, -1.0, 0.76, 0.4], [2.6, 1.6, 0.6, 2.4, 2.2, -2.6]]);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    for (const a of [mike, will, joyce]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    Object.assign(W, { said: {}, jR: 0, wR: 0, wL: 0, mR: 0, mL: 0, doorGo: false, pourGo: false, kettleGo: false, mapGo: false, pdGo: false, catchOn: false });
    S.frontDoor.rotation.y = at === 0 ? 0 : 0; S.cookieBag.visible = false; S.cookies.forEach(c => { c.visible = at >= 1 && at >= 2; }); S.card.visible = at >= 2;
    S.cups.forEach(c => { c.scale.y = 1; });
    S.redDie.visible = false;
    if (S.paperDoor && PD0) { S.paperDoor.position.copy(PD0); S.paperDoor.quaternion.copy(PDQ); if (at <= 2) S.paperDoor.rotation.z += 0.5; }
    S.oldMap.position.set(-1.0, 0.765, 0.4); S.oldMap.rotation.set(-Math.PI / 2 + (at <= 2 ? 0.12 : 0), 0, 0);
    if (S.mikeFig && MF0) S.mikeFig.position.copy(MF0);
    W.backed = at > 0; W.poured = at > 1; W.mapFlat = at > 2; W.pd = at > 2; W.caught = at > 2;
    if (at === 0) { mike.place(HX + 0.8, 0.2, -Math.PI / 2); joyce.place(HX - 6.3, 0.4, Math.PI / 2); will.place(HX - 6.0, -0.4, Math.PI / 2); state.yaw = Math.PI / 2; }
    else if (at === 1) { mike.place(HX + 5.2, 0.6, Math.PI / 2); joyce.place(HX + 4.4, -1.2, Math.PI / 2); will.place(HX + 5.6, -0.6, Math.PI / 2); state.yaw = -Math.PI / 2; }
    else { mike.place(-0.2, 0.4, -Math.PI / 2); will.place(-1.0, -0.42, 0); will.hold('sit', { instant: true, loop: true }); joyce.place(2.4, -1.8, Math.PI); joyce.show(at === 3); state.yaw = Math.PI / 2; state.pitch = -0.35; }
    state.pitch = at >= 2 ? -0.35 : -0.05;
    L.dynSolids = () => (S.frontDoor.rotation.y < 0.3 ? [[HX - 5.06, -0.6, HX - 4.94, 0.6]] : []);
  }
  // ---------------------------------------------------------------- 1【可玩】门外的人
  async function beatDoor(first) {
    L.phase = 'm40-1'; L.cp = 'door';
    if (first) { await boot(L, api, 1600); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('尾声 · 圣诞夜', '一个多月后', '惠勒家 · 1983 年 12 月 24 日 17:30');
      await L.shot({ pos: () => mike.head(V()).add(V(0.6, 0.1, 0.7)), look: V(HX - 5, 1.2, 0), mm: 30, dur: 3.0, ap: 0.12 });
      L.cardOff();
    });
    handsFree(L);
    L.objective('去开门');
    mark(V(HX - 4.6, 1.6, 0.5));
    L.addInteract({ pos: V(HX - 4.7, 1.1, 0.3), r: 1.6, cone: 1.3, label: '开门', use: () => { W.doorGo = true; } });
    await L.until(() => W.doorGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      mike.walkTo(HX - 4.2, 0.4, 0.8); await L.wait(0.6); mike.faceYaw(-Math.PI / 2);
      au().ev.doorOpen(); await L.tween(0.8, k => { S.frontDoor.rotation.y = 0.5 * ease(k); });
      // 门刚开一条缝，乔伊斯先把一小袋饼干递进来
      joyce.walkTo(HX - 5.5, 0.3, 0.8); await L.wait(0.6);
      S.cookieBag.visible = true; W.jPt.set(HX - 5.0, 1.1, 0.2); await L.tween(0.5, k => { W.jR = k; S.cookieBag.position.copy(W.jPt); });
      W.mPt.copy(W.jPt).add(V(0.12, 0, 0)); await L.tween(0.4, k => { W.mR = k; });
      await L.shot({ pos: V(HX - 3.6, 1.3, 1.0), look: () => W.jPt, mm: 45, dur: 1.2, ap: 0.5 });
      await L.tween(0.3, k => { W.jR = 1 - k; }); W.mR = 0; S.cookieBag.visible = false;
      await L.tween(0.6, k => { S.frontDoor.rotation.y = lerp(0.5, 1.35, ease(k)); });
      // 空出手替威尔解开围巾
      joyce.face(will.pos.x, will.pos.z); W.jPt.copy(will.head(V())).add(V(0, -0.18, 0.05)); await L.tween(0.5, k => { W.jR = k; }); await L.wait(0.6); await L.tween(0.3, k => { W.jR = 1 - k; });
      await L.shot({ pos: () => joyce.head(V()).add(V(1.0, 0.0, 0.6)), look: head(joyce), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('乔伊斯', '医院那边说，累了就回家。你自己告诉我。');
      await L.say('威尔', '我知道。打完这一局。');
      // 麦克迈出半步要扶他；威尔指指麦克挡住的那一阶
      mike.walkTo(HX - 4.6, 0.1, 0.8); W.mPt.copy(will.pos).add(V(0.4, 1.0, 0)); await L.tween(0.4, k => { W.mR = k; });
      will.face(mike.pos.x, mike.pos.z); W.wPt.set(HX - 4.7, 0.3, 0.1); await L.tween(0.5, k => { W.wR = k; });
      await L.shot({ pos: V(HX - 3.4, 0.7, 1.4), look: V(HX - 4.8, 0.3, 0), mm: 40, dur: 1.4, ap: 0.4 });
      await L.tween(0.3, k => { W.mR = 1 - k; W.wR = 1 - k; });
    });
    handsFree(L);
    L.objective('退开一步，让他自己跨过门槛');
    await L.until(() => mike.pos.x > HX - 3.2);
    W.backed = true; L.canMove = false; L.objective('');
    await L.cine(async () => {
      // 威尔自己跨过门槛；两人在门厅里抱了一下
      will.walkTo(HX - 3.9, -0.2, 0.7); await L.wait(1.4);
      mike.face(will.pos.x, will.pos.z); will.face(mike.pos.x, mike.pos.z); mike.walkTo(HX - 3.4, 0.0, 0.6); await L.wait(0.6);
      await L.shot({ pos: V(HX - 1.8, 1.4, 1.3), look: () => will.head(V()).lerp(mike.head(V()), 0.5).add(V(0, -0.2, 0)), mm: 40, dur: 0.1, ap: 0.3 });
      const hug = () => { const c = will.pos.clone().lerp(mike.pos, 0.5).add(V(0, 1.15, 0)); W.mPt.copy(c).add(V(0, 0, 0.25)); W.mLPt.copy(c).add(V(0, 0, -0.25)); W.wPt.copy(c).add(V(0, 0, -0.2)); W.wLPt.copy(c).add(V(0, 0, 0.2)); };
      hug(); await L.tween(0.5, k => { W.mR = W.mL = W.wR = W.wL = k; }); await L.wait(1.4);
      // 威尔先松手，替麦克把门掩上
      await L.tween(0.4, k => { W.wR = W.wL = 1 - k; }); await L.tween(0.3, k => { W.mR = W.mL = 1 - k; });
      joyce.walkTo(HX - 3.0, -1.4, 0.9);
      will.face(HX - 5, -0.3); W.wPt.set(HX - 4.6, 1.1, -0.1); await L.tween(0.4, k => { W.wR = k; });
      au().ev.doorShut(); await L.tween(0.8, k => { S.frontDoor.rotation.y = lerp(1.35, 0, ease(k)); }); await L.tween(0.3, k => { W.wR = 1 - k; });
    });
    L.fade(true, 600); await L.wait(0.7);
    L.cp = 'kitchen';
  }
  // ---------------------------------------------------------------- 2【混合】桌上留两块
  async function beatKitchen(first) {
    L.phase = 'm40-2'; L.cp = 'kitchen';
    stage('kitchen');
    if (first) await boot(L, api, 1000); else L.fade(false, 700);
    handsFree(L);
    L.objective('把饼干倒进盘里，再给威尔拿水壶');
    L.addInteract({ pos: () => S.plate.position.clone().add(V(0, 0.1, 0)), r: 1.6, cone: 1.3, label: '把饼干倒进盘里', on: () => !W.poured, use: () => { W.poured = true; mike.play('pickup'); S.cookies.forEach(c => { c.visible = true; }); au().ev.papers(); } });
    L.addInteract({ pos: () => S.kettle.position.clone(), r: 1.6, cone: 1.3, label: '给威尔拿水壶', on: () => W.poured && !W.kettleGo, use: () => { W.kettleGo = true; } });
    mark(() => (W.poured ? S.kettle.position.clone().add(V(0, 0.3, 0)) : S.plate.position.clone().add(V(0, 0.3, 0))));
    await L.until(() => W.kettleGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      mike.walkTo(HX + 6.0, 1.0, 0.9); will.walkTo(HX + 6.9, 1.05, 0.9); await L.wait(1.0); will.face(HX + 6.4, 0.4); mike.face(HX + 6.4, 0.4);
      S.kettle.position.set(HX + 6.7, 0.92, 0.5);
      await L.shot({ pos: V(HX + 7.4, 1.25, 1.4), look: V(HX + 6.4, 0.85, 0.3), mm: 45, dur: 0.1, ap: 0.5 });
      // 威尔掂着这半壶水，习惯地只倒了一小口
      W.wPt.copy(S.kettle.position).add(V(0, 0.12, 0)); await L.tween(0.5, k => { W.wR = k; });
      await L.tween(0.6, k => { S.kettle.position.lerpVectors(V(HX + 6.7, 0.92, 0.5), V(HX + 6.6, 0.98, 0.3), k); S.kettle.rotation.z = 0.6 * k; W.wPt.copy(S.kettle.position).add(V(0, 0.12, 0)); });
      S.cups[1].scale.y = 0.3; au().ev.tap(0.15); await L.wait(0.5);
      // 他看一眼厨房水龙头，改把杯子倒满，再给麦克也倒了一杯
      will.face(HX + 8.0, -2.7); await L.shot({ pos: () => will.head(V()).add(V(0.5, 0.0, 0.7)), look: head(will), mm: 50, dur: 1.2, ap: 0.6 });
      will.face(HX + 6.4, 0.4); await L.tween(0.8, k => { S.cups[1].scale.y = lerp(0.3, 1, k); }); await L.tween(0.6, k => { S.cups[0].scale.y = 0.3 + 0.7 * k; });
      S.kettle.rotation.z = 0; await L.tween(0.3, k => { W.wR = 1 - k; });
      // 他把两块饼干拣到盘子靠自己的一侧，又推一块到麦克面前
      await L.shot({ pos: V(HX + 6.4, 1.2, 1.2), look: () => S.plate.position.clone(), mm: 55, dur: 0.1, ap: 0.6 });
      W.wPt.copy(S.plate.position).add(V(0.05, 0.03, 0)); await L.tween(0.4, k => { W.wR = k; });
      S.cookies[0].position.x = 0.07; S.cookies[1].position.x = 0.1; await L.wait(0.4);
      await L.tween(0.6, k => { S.cookies[2].position.x = lerp(0, -0.18, k); }); await L.tween(0.3, k => { W.wR = 1 - k; });
      await L.shot({ pos: () => will.head(V()).add(V(-0.5, 0.0, 0.7)), look: head(will), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('威尔', '给下面留两块吧。打到一半再吃。');
      // 乔伊斯等两人吃上，才把从玄关带进来的圣诞卡放在台面上
      joyce.walkTo(HX + 6.9, -1.9, 0.9); await L.wait(1.2); joyce.face(HX + 6.9, -2.6);
      W.jPt.set(HX + 6.9, 0.95, -2.5); await L.tween(0.4, k => { W.jR = k; }); S.card.visible = true; au().ev.papers(); await L.tween(0.3, k => { W.jR = 1 - k; });
      await L.shot({ pos: V(HX + 6.6, 1.25, -1.7), look: S.card.position.clone(), mm: 60, dur: 1.4, ap: 0.7, focus: 0.9 });
      await L.shot({ pos: () => joyce.head(V()).add(V(0.6, 0.0, 0.8)), look: head(joyce), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('乔伊斯', '县里上周把芭芭拉交还给她家了。她爸爸让我们替他谢谢南希。他们想自己过今晚。');
    });
    L.fade(true, 700); await L.wait(0.8);
    L.cp = 'board';
  }
  // ---------------------------------------------------------------- 3【可玩】把那扇纸门扶正
  async function beatBoard(first) {
    L.phase = 'm40-3'; L.cp = 'board';
    stage('board');
    if (first) await boot(L, api, 1000); else L.fade(false, 700);
    L.canMove = false;
    await L.cine(async () => {
      // 低位沿桌腿升到地下室桌面
      await L.shot({ pos: V(-0.25, 0.12, 0.95), pos2: V(-0.2, 1.25, 1.2), look: V(-0.35, 0.2, 0.85), look2: TABLE.clone(), mm: 32, dur: 3.0, ap: 0.3 });
    });
    handsFree(L); state.yaw = Math.PI / 2; state.pitch = -0.4;
    L.objective('把翘起的旧地图抚平，再把纸门放回棋盘中央');
    L.addInteract({ pos: TABLE.clone().add(V(0.2, 0.05, 0)), r: 1.6, cone: 1.3, label: '抚平旧地图', on: () => !W.mapFlat, use: () => { W.mapFlat = true; mike.play('pickup'); L.tween(0.5, k => { S.oldMap.rotation.x = -Math.PI / 2 + 0.12 * (1 - k); }).catch(() => {}); au().ev.papers(); } });
    L.addInteract({ pos: () => (S.paperDoor ? S.paperDoor.getWorldPosition(V()) : TABLE.clone()), r: 1.6, cone: 1.3, label: '把纸门放回棋盘中央', on: () => W.mapFlat && !W.pd, use: () => { W.pd = true; mike.play('pickup'); if (S.paperDoor) { const q0 = S.paperDoor.quaternion.clone(); L.tween(0.5, k => { setWorld(S.paperDoor, S.paperDoor.getWorldPosition(V()).lerp(TABLE.clone().add(V(0, 0.03, 0)), k)); S.paperDoor.quaternion.slerpQuaternions(q0, PDQ, k); }).catch(() => {}); } au().ev.papers(); } });
    mark(TABLE.clone().add(V(0, 0.3, 0)));
    await L.until(() => W.mapFlat && W.pd);
    L.clearInteract(); mark(null); L.canMove = false;
    // 威尔从外衣内袋掏出磕掉半角的红骰，掷了一下，骰子转到桌边；麦克伸手挡住
    while (!W.caught) {
      await L.cine(async () => {
        await L.shot({ pos: V(-0.4, 1.15, 1.3), look: TABLE.clone(), mm: 40, dur: 0.1, ap: 0.4 });
        W.wPt.copy(will.pos).add(V(0.1, 0.95, 0.35)); await L.tween(0.4, k => { W.wR = k; }); S.redDie.visible = true; S.redDie.position.copy(W.wPt);
        await L.tween(0.2, k => { W.wR = 1 - k; });
        au().ev.dice && au().ev.dice(0.4);
      });
      W.catchOn = true; W.caught = false;
      L.hint('按 E 挡住骰子');
      await L.tween(1.3, k => { S.redDie.position.set(lerp(-1.0, -0.05, k), 0.77 + Math.abs(Math.sin(k * 12)) * 0.03 * (1 - k), lerp(-0.1, 0.85, k)); S.redDie.rotation.set(k * 14, k * 9, 0); if (W.caught && k > 0.55) return; }).catch(() => {});
      W.catchOn = false; L.hint('');
      if (!W.caught) { au().ev.tap(0.3); await L.tween(0.4, k => { S.redDie.position.y = lerp(0.77, 0.02, k * k); }); L.toast('骰子滚到了地上 — 威尔捡回来，再掷一次'); await L.wait(0.8); }
    }
    await L.cine(async () => {
      // 红色的一角撞进他的手心
      W.mPt.copy(S.redDie.position).add(V(0.05, 0.02, 0.02)); await L.tween(0.2, k => { W.mR = k; }); au().ev.tap(0.4);
      await L.shot({ pos: () => S.redDie.position.clone().add(V(0.3, 0.2, 0.3)), look: () => S.redDie.position.clone(), mm: 70, dur: 1.0, ap: 0.8, focus: 0.45 });
      await L.tween(0.3, k => { W.mR = 1 - k; });
      // 威尔用指节敲两声，第三下以指尖在木纹上拖长
      W.wPt.copy(TABLE).add(V(0.2, 0.02, -0.25));
      for (const s of ['S', 'S', 'L']) { W.wR = 1; au().ev.knock(s === 'L' ? 0.3 : 0.45); if (s === 'L') { au().ev.scrape(0.3); await L.tween(0.8, k => { W.wPt.x = TABLE.x + 0.2 + 0.2 * k; }); } else await L.wait(0.32); W.wR = 0.7; await L.wait(0.15); }
      W.wR = 0;
      await L.shot({ pos: () => will.head(V()).add(V(0.4, 0.0, 0.7)), look: head(will), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('威尔', '还是这个地方？');
      await L.shot({ pos: () => mike.head(V()).add(V(-0.5, 0.0, 0.7)), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '你欠我一局。从这儿接。');
    });
    L.cp = 'play';
  }
  // ---------------------------------------------------------------- 4【演出】走过去
  async function beatPlay(first) {
    L.phase = 'm40-4'; L.cp = 'play';
    if (first) await boot(L, api, 1000);
    joyce.show(true); joyce.place(2.4, -1.8, Math.PI);
    L.canMove = false;
    await L.cine(async () => {
      // 同轴手部特写：威尔自己掀开纸门，让麦克把棋子推出去
      await L.shot({ pos: TABLE.clone().add(V(0.35, 0.25, 0.35)), look: TABLE.clone(), mm: 60, dur: 0.1, ap: 0.8, focus: 0.5 });
      W.wPt.copy(TABLE).add(V(0, 0.04, 0)); await L.tween(0.4, k => { W.wR = k; });
      if (S.paperDoor) await L.tween(0.6, k => { S.paperDoor.rotation.x = -1.2 * k; });
      await L.tween(0.3, k => { W.wR = 1 - k; });
      await L.say('威尔', '走过去。外面有火。');
      W.mPt.copy(TABLE).add(V(0.05, 0.04, 0.1)); await L.tween(0.3, k => { W.mR = k; });
      if (S.mikeFig) await L.tween(0.6, k => { S.mikeFig.position.x = MF0.x - 0.06 * k; });
      await L.tween(0.3, k => { W.mR = 1 - k; });
      await L.say('麦克', '那你也走。');
      // 一声笑先从桌面外传来，拉到平视双人中景
      au().ev.tap(0.1);
      await L.shot({ pos: V(0.6, 1.1, 1.4), look: V(-0.8, 0.9, 0.3), mm: 35, dur: 1.6, ap: 0.2 });
      // 乔伊斯在楼梯口听了一会儿，把被自己拉开的地下室门留了一条缝
      await L.shot({ pos: V(1.0, 1.2, 0.6), look: () => joyce.head(V()), mm: 45, dur: 1.6, ap: 0.4 });
      joyce.walkTo(2.4, -2.9, 0.6); await L.wait(1.2); joyce.show(false);
      // 切上楼：圣诞卡旁的电话安静地待着
      await L.shot({ pos: V(HX + 7.4, 1.2, -1.6), look: S.kPhone.position.clone(), mm: 50, dur: 2.2, ap: 0.6, focus: 1.0 });
    });
    L.toast('重聚 · 芭芭拉已交还家里');
    L.fade(true, 1200); await L.wait(1.3);
  }
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    if (W.jR > 0.01) reach(joyce, JR, W.jPt, W.jR, 'r');
    if (W.wR > 0.01) reach(will, WR, W.wPt, W.wR, 'r');
    if (W.wL > 0.01) reach(will, WL, W.wLPt, W.wL, 'l');
    if (W.mR > 0.01) reach(mike, MR, W.mPt, W.mR, 'r');
    if (W.mL > 0.01) reach(mike, ML, W.mLPt, W.mL, 'l');
    K.postAnim();
  }

  L.start(api.from || 'door');
  return L;
}

// =====================================================================
//  m41 · 树林里的箱子（霍普）12/24 19:10
// =====================================================================
function levelM41(api) {
  const P = SP.m41;
  const CPS = ['road', 'check', 'box', 'back'];
  let L, K, D;
  const W = { said: {}, parked: false, tagGo: false, tag: false, ditchGo: false, ditch: false, backed: false, noteGo: false, lidGo: false, lid: false, tubGo: false, tub: false, carGo: false, prints: [], acc: 0, stepFrom: null, hR: 0, hPt: V() };
  const cfg = baseCfg('m41', CPS, {
    expoIn: 1.2, expoOut: 2.6, torchI: 30, far: 300,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onKey: e => { if (D.on && e.code === 'KeyE' && !e.repeat) { if (Math.hypot(D.x - P.park[0], D.z - P.park[1]) < 4 && Math.abs(D.v) < 1.4) W.parked = true; else L.hintFlash(Math.abs(D.v) >= 1.4 ? '先把车停稳' : '再往前开到白牌旁边', 1.6); return true; } return false; },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { parked: W.parked, tag: W.tag, ditch: W.ditch, backed: W.backed, lid: W.lid, tub: W.tub, prints: W.prints.length }, car: { x: +D.x.toFixed(1), z: +D.z.toFixed(1) }, hopper: hopper.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatRoad, beatCheck, beatBox, beatBack], 'm42', 'm41');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const hopper = L.actor('eric', { player: true, name: '霍普' });
  L.setPlayer(hopper); L.speakers = { '霍普': hopper };
  const HR = armRig(hopper, 'r');
  const mark = makeMarker(L);
  D = makeDriver(L, api, { car: S.hopCar, vmax: 12, hitMsg: '碰到路边了', bounds: [104, -72, 124, -10], engine: 0.18,
    onPlace: d => { const fx = Math.sin(d.yaw), fz = Math.cos(d.yaw); S.headL.position.set(d.x + fx * 2.4, (S.terrainY ? S.terrainY(d.x, d.z) : 0) + 0.9, d.z + fz * 2.4); S.headT.position.set(d.x + fx * 20, 0, d.z + fz * 20); } });
  const ty = S.terrainY || (() => 0);
  const printM = new THREE.MeshStandardMaterial({ color: 0x9aa4b4, roughness: 0.9 });
  L.warmViews = views([[P.carStart[0] + 0.4, 1.4, P.carStart[1] - 0.6, P.carStart[0], 1.2, P.carStart[1] - 8], [P.park[0] - 3, 1.6, P.park[1] + 3, P.sign[0], 1.6, P.sign[1]], [P.ditch[0] + 2, 1.6, P.ditch[1] + 3, P.ditch[0], 0.5, P.ditch[1]], [P.box[0] + 1.0, 0.7, P.box[1] + 1.0, P.box[0], 0.4, P.box[1]], [P.sign[0] + 6, 4, P.sign[1] - 20, P.sign[0], 1, P.sign[1]]]);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    hopper.release(); hopper.show(true); hopper.yOff = 0; hopper.want = null;
    Object.assign(W, { said: {}, hR: 0, tagGo: false, ditchGo: false, noteGo: false, lidGo: false, tubGo: false, carGo: false, acc: 0, stepFrom: null });
    L.torchAllowed = true; L.torchOn = at > 0; hopper.overlay(at > 0 ? 'flashlight' : null);
    W.parked = at > 0; W.tag = at > 0; W.ditch = at > 1; W.backed = at > 1; W.lid = at > 2; W.tub = at > 2;
    S.boxLid.rotation.x = W.lid ? -1.6 : 0; S.lidSnow.visible = !W.lid; S.newTub.visible = W.tub; S.oldTub.visible = !W.tub;
    if (W.tub) { S.newTub.position.set(P.box[0] - 0.15, ty(P.box[0], P.box[1]) + 0.08, P.box[1] + 0.08); }
    if (at === 0) { hopper.show(false); D.set(P.carStart[0], P.carStart[1], Math.PI, 0); S.headL.intensity = 26; }
    else { D.set(P.park[0], P.park[1], Math.PI, 0); S.headL.intensity = 0; const sp = at === 1 ? [P.park[0] - 1.4, P.park[1] - 1.0] : at === 2 ? [P.ditch[0] + 0.8, P.ditch[1] + 1.2] : [P.box[0] - 0.8, P.box[1] + 1.0]; hopper.place(sp[0], sp[1], Math.PI); state.yaw = 0; state.pitch = -0.15; }
    L.dynSolids = () => [[D.x - 1.0, D.z - 2.3, D.x + 1.0, D.z + 2.3]];
  }
  // ---------------------------------------------------------------- 1【可玩】回到白牌
  async function beatRoad(first) {
    L.phase = 'm41-1'; L.cp = 'road';
    if (first) { au().fade('wind', 0.2, 2); await boot(L, api, 1600); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('尾声 · 圣诞夜', '树林里的箱子', '米尔克伍德岔口 · 12 月 24 日 19:10');
      // 警车上两次雨刮器划开风挡上的细雪
      await L.shot({ pos: V(D.x + 0.35, ty(D.x, D.z) + 1.45, D.z + 0.2), look: V(D.x + 0.3, ty(D.x, D.z) + 1.3, D.z - 6), mm: 30, dur: 0.1, ap: 0.2, subject: S.hopCar });
      au().ev.wiper && au().ev.wiper(); await L.wait(1.0); au().ev.wiper && au().ev.wiper(); await L.wait(1.0);
      L.cardOff();
    });
    D.start(); D.hud.title('林道复查'); D.hud.meter(null);
    L.objective('把车停到白色路牌旁<br><small>停稳后按 E</small>');
    await L.until(() => W.parked);
    D.stop(); L.canMove = false; L.objective('');
    await L.cine(async () => {
      // 熄远灯，拿起手电和小保鲜盒下车
      au().ev.lockClick(); await L.tween(0.5, k => { S.headL.intensity = 26 * (1 - k); });
      au().ev.carDoor(false); hopper.show(true); hopper.place(D.x - 1.3, D.z - 0.6, -Math.PI / 2);
      L.torchOn = true; hopper.overlay('flashlight');
      await L.shot({ pos: V(D.x - 2.8, ty(D.x, D.z) + 1.4, D.z + 1.8), look: () => hopper.head(V()), mm: 35, dur: 1.4, ap: 0.2 });
      au().ev.carDoor(true);
    });
    handsFree(L);
    L.objective('看一眼标桩背面的黄标识');
    mark(S.yellowTag.position.clone().add(V(0, 0.2, 0)));
    L.addInteract({ pos: () => S.yellowTag.position.clone(), r: 1.6, cone: 1.3, label: '掸掉黄标识上的雪', on: () => !W.tag, use: () => { W.tagGo = true; } });
    await L.until(() => W.tagGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      hopper.face(S.yellowTag.position.x, S.yellowTag.position.z);
      W.hPt.copy(S.yellowTag.position); await L.tween(0.4, k => { W.hR = k; }); au().ev.papers(); await L.tween(0.3, k => { W.hR = 1 - k; });
      await L.shot({ pos: S.yellowTag.position.clone().add(V(0.6, 0.1, 0.6)), look: S.yellowTag.position.clone(), mm: 60, dur: 1.2, ap: 0.7, focus: 0.8 });
      hopper.play('radio'); au().ev.radio();
      await L.say('霍普（无线电）', '到白牌了。我离车一会儿。');
      au().ev.radioEnd();
    });
    W.tag = true;
    L.cp = 'check';
  }
  // ---------------------------------------------------------------- 2【可玩】再查一遍
  async function beatCheck(first) {
    L.phase = 'm41-2'; L.cp = 'check';
    if (first) { au().fade('wind', 0.2, 2); await boot(L, api, 1000); }
    handsFree(L);
    L.objective('走进林子，查一遍原先的沟<br><small>F 手电</small>');
    mark(V(P.ditch[0], ty(P.ditch[0], P.ditch[1]) + 1.0, P.ditch[1]));
    L.addInteract({ pos: () => V(P.ditch[0], ty(P.ditch[0], P.ditch[1]) + 0.3, P.ditch[1]), r: 2.2, cone: 1.2, label: '照一照薄雪盖住的沟', on: () => !W.ditch, use: () => { W.ditchGo = true; } });
    await L.until(() => W.ditchGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      hopper.face(P.ditch[0], P.ditch[1]);
      await L.shot({ pos: () => hopper.head(V()).add(V(0.4, 0.1, 0.6)), look: V(P.ditch[0], ty(P.ditch[0], P.ditch[1]) + 0.1, P.ditch[1] - 0.5), mm: 40, dur: 1.6, ap: 0.3 });
      // 固定远景：风吹过树丛，手电光也照过原先的断点
      au().fade('wind', 0.4, 1);
      await L.shot({ pos: V(P.ditch[0] + 9, ty(P.ditch[0], P.ditch[1]) + 3.0, P.ditch[1] + 7), look: V(P.ditch[0], ty(P.ditch[0], P.ditch[1]) + 0.6, P.ditch[1]), mm: 30, dur: 2.6, ap: 0.06 });
      au().fade('wind', 0.2, 2);
    });
    W.ditch = true; handsFree(L);
    L.objective('顺着自己刚留下的鞋印退一步，看看前面和身后');
    W.stepFrom = hopper.pos.clone();
    await L.until(() => W.stepFrom && hopper.pos.distanceTo(W.stepFrom) > 0.9);
    W.backed = true; au().ev.static_(0.1);
    L.toast('肩头的无线电只有正常底噪');
    L.objective('在巡查本上记一笔');
    L.addInteract({ pos: () => hopper.head(V()).add(V(0, -0.5, 0)), r: 2, cone: 3, label: '写巡查本', use: () => { W.noteGo = true; } });
    await L.until(() => W.noteGo);
    L.clearInteract(); L.canMove = false; L.objective('');
    await L.cine(async () => {
      hopper.play('photo');
      await L.shot({ pos: () => hopper.head(V()).add(V(0.4, -0.2, 0.5)), look: () => hopper.pos.clone().add(V(0.1, 1.1, 0.2)), mm: 50, dur: 0.1, ap: 0.6 });
      au().ev.scrape(0.2);
      await L.say('霍普（写在巡查本）', '十二月二十四日。原地，无变化。');
    });
    L.cp = 'box';
  }
  // ---------------------------------------------------------------- 3【混合】留在背风处
  async function beatBox(first) {
    L.phase = 'm41-3'; L.cp = 'box';
    if (first) { au().fade('wind', 0.2, 2); await boot(L, api, 1000); }
    handsFree(L);
    L.objective('去背风处的旧木箱');
    mark(S.woodBox.position.clone().add(V(0, 0.9, 0)));
    L.addInteract({ pos: () => S.woodBox.position.clone().add(V(0, 0.5, 0)), r: 1.6, cone: 1.3, label: '掀开箱盖', on: () => !W.lid, use: () => { W.lidGo = true; } });
    await L.until(() => W.lidGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      hopper.face(P.box[0], P.box[1]);
      // 镜头压到木箱高度；掀开箱盖，拂走盖边的雪
      const bp = S.woodBox.position;
      await L.shot({ pos: V(bp.x + 0.9, bp.y + 0.55, bp.z + 0.9), look: V(bp.x, bp.y + 0.35, bp.z), mm: 40, dur: 0.1, ap: 0.5 });
      W.hPt.set(bp.x, bp.y + 0.55, bp.z); await L.tween(0.4, k => { W.hR = k; }); S.lidSnow.visible = false; au().ev.papers();
      au().ev.creak(0.5); await L.tween(0.8, k => { S.boxLid.rotation.x = -1.6 * ease(k); W.hPt.copy(S.boxLid.localToWorld(V(0, 0.05, 0.5))); });
      await L.tween(0.3, k => { W.hR = 1 - k; });
    });
    W.lid = true; handsFree(L);
    L.objective('把装着华夫饼的保鲜盒放进干燥的一角');
    L.addInteract({ pos: () => S.woodBox.position.clone().add(V(0, 0.4, 0)), r: 1.6, cone: 1.3, label: '放进保鲜盒', on: () => !W.tub, use: () => { W.tubGo = true; } });
    await L.until(() => W.tubGo);
    L.clearInteract(); L.canMove = false;
    await L.cine(async () => {
      const bp = S.woodBox.position;
      S.newTub.visible = true; S.newTub.position.set(bp.x - 0.25, bp.y + 0.08, bp.z - 0.15);
      W.hPt.copy(S.newTub.position).add(V(0, 0.06, 0)); await L.tween(0.4, k => { W.hR = k; });
      await L.shot({ pos: V(bp.x + 0.5, bp.y + 0.9, bp.z + 0.6), look: V(bp.x, bp.y + 0.2, bp.z), mm: 45, dur: 0.1, ap: 0.6 });
      // 霍普先要合盖，手在半空停住，又把盒子挪到掀开盖子就够得着的位置
      await L.wait(0.6); await L.tween(0.4, k => { S.boxLid.rotation.x = -1.6 + 0.5 * k; }); await L.wait(0.6);
      await L.tween(0.4, k => { S.boxLid.rotation.x = -1.1 - 0.5 * k; });
      await L.tween(0.6, k => { S.newTub.position.set(lerp(bp.x - 0.25, bp.x - 0.1, k), bp.y + 0.08, lerp(bp.z - 0.15, bp.z + 0.12, k)); W.hPt.copy(S.newTub.position).add(V(0, 0.06, 0)); });
      // 他收走上回留下的保鲜盒，盒盖上的封纸仍完整
      W.hPt.copy(S.oldTub.getWorldPosition(V())).add(V(0, 0.06, 0)); await L.wait(0.3); S.oldTub.visible = false; au().ev.papers();
      await L.tween(0.3, k => { W.hR = 1 - k; });
      L.toast('上回那盒：封纸还完整');
      await L.shot({ pos: () => hopper.head(V()).add(V(0.6, 0.0, 0.7)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '下周我再来。');
      await L.tween(0.8, k => { S.boxLid.rotation.x = -1.6 * (1 - ease(k)); }); au().ev.thud();
    });
    W.tub = true;
    L.cp = 'back';
  }
  // ---------------------------------------------------------------- 4【可玩】返回路肩
  async function beatBack(first) {
    L.phase = 'm41-4'; L.cp = 'back';
    if (first) { au().fade('wind', 0.2, 2); await boot(L, api, 1000); }
    handsFree(L);
    L.objective('沿来路走回白牌，上车');
    mark(() => V(D.x - 1.2, ty(D.x, D.z) + 1.4, D.z - 0.4));
    L.addInteract({ pos: () => V(D.x - 1.1, ty(D.x, D.z) + 1.0, D.z - 0.4), r: 1.8, cone: 1.5, label: '上车', use: () => { W.carGo = true; } });
    await L.until(() => W.carGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      // 车内暖风声随车门拉开渐强
      au().ev.carDoor(false); au().fade('hvac', 0.2, 1.0); hopper.show(false); au().ev.carDoor(true);
      // 灯扫过自己走出来的脚印，再滑向空路
      await L.tween(0.4, k => { S.headL.intensity = 26 * k; });
      await L.shot({ pos: V(D.x + 1.6, ty(D.x, D.z) + 2.0, D.z + 3.0), look: V(P.ditch[0], ty(P.ditch[0], P.ditch[1]) + 0.2, P.ditch[1] + 8), look2: V(D.x, ty(D.x, D.z) + 0.6, D.z - 24), mm: 32, dur: 3.2, ap: 0.08 });
      au().ev.radio();
      await L.say('霍普（无线电）', '回车上了。圣诞快乐。');
      au().ev.radioEnd();
    });
    L.fade(true, 1200); await L.wait(1.3);
  }
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    D.update(dt);
    // 雪地上的鞋印
    if (hopper.vis && L.canMove && hopper.speed > 0.2) {
      W.acc += hopper.speed * dt;
      if (W.acc > 0.65) { W.acc = 0; const m = new THREE.Mesh(new THREE.CircleGeometry(0.07, 8), printM); m.scale.set(0.6, 1.5, 1); m.rotation.set(-Math.PI / 2, 0, hopper.root.rotation.y); const side = (W.prints.length % 2 ? 0.11 : -0.11); m.position.set(hopper.pos.x + Math.cos(hopper.root.rotation.y) * side, ty(hopper.pos.x, hopper.pos.z) + 0.045, hopper.pos.z - Math.sin(hopper.root.rotation.y) * side); m.userData.noBlock = true; L.scene.add(m); W.prints.push(m); if (W.prints.length > 260) L.scene.remove(W.prints.shift()); }
    }
    if (W.hR > 0.01) reach(hopper, HR, W.hPt, W.hR, 'r');
    // 林道通行状态保持封闭：走太远就提醒（不失败，不卡住）
    if (L.canMove && hopper.vis && hopper.pos.z < -118 && !W.said.far) { W.said.far = true; L.hintFlash('林道往里封着 — 复查只到木箱这儿', 2.2); }
    K.postAnim();
  }

  L.start(api.from || 'road');
  return L;
}

// =====================================================================
//  m42 · 雪（麦克）12/24 22:20 惠勒家地下室
// =====================================================================
function levelM42(api) {
  const P = SP.m42;
  const CPS = ['tidy', 'blink', 'window', 'end'];
  let L, K, R;
  const W = { said: {}, cupsGo: false, cups: false, dieGo: false, die: false, pdGo: false, pd: false, rollGo: false, winGo: false, stepT: 3, mR: 0, mPt: V() };
  const cfg = baseCfg('m42', CPS, {
    expoIn: 1.6, camIn: 1.8,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onKey: e => { if (R.on && e.code === 'KeyE') { if (!e.repeat) R.key(true); return true; } return false; },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { cups: W.cups, die: W.die, pd: W.pd }, mike: mike.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  R = rhythm(L, K); L.__R = R;
  cfg.run = chain(L, K, api, CPS, [beatTidy, beatBlink, beatWindow, beatEnd], null, 'm42');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  addEventListener('keyup', e => { if (L.active && R.on && e.code === 'KeyE') R.key(false); });
  const { state } = api, S = L.S, au = L.au;
  const mike = L.actor('mike', { player: true, armDamp: 0.45, name: '麦克' });
  L.setPlayer(mike); L.speakers = { '麦克': mike };
  const MR = armRig(mike, 'r');
  const mark = makeMarker(L);
  const TABLE = V(-1.0, 0.76, 0.4);
  const LAMP_I = S.winLamp.I;
  L.warmViews = views([[2.4, 1.6, 0.4, -1.0, 0.8, 0.4], [-0.5, 1.1, 1.0, -1.0, 0.76, 0.4], [-0.4, 1.0, 1.6, P.lamp[0], 1.35, P.lamp[1]], [-0.2, 1.9, 2.6, -0.2, 2.0, 3.8], [2.2, 1.4, 1.8, -0.2, 1.4, 3.0]]);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null); R.on = false;
    mike.release(); mike.show(true); mike.yOff = 0; mike.want = null;
    Object.assign(W, { said: {}, mR: 0, cupsGo: false, dieGo: false, pdGo: false, rollGo: false, winGo: false });
    W.cups = at > 0; W.die = at > 0; W.pd = at > 0;
    if (S.cup) S.cup.visible = !W.cups;
    S.redDie.visible = true; S.redDie.position.set(W.die ? -0.85 : -0.4, 0.772, W.die ? 0.5 : 0.75);
    S.oldMap.scale.set(1, 1, 1); S.oldMap.position.set(-1.0, 0.765, 0.4); S.oldMap.rotation.set(-Math.PI / 2, 0, 0);
    S.winLamp.I = LAMP_I; S.mound.scale.set(1, 1, 1); S.ringMark.material.opacity = 0; S.flake.visible = false;
    if (at <= 1) { mike.place(2.4, 0.2, Math.PI); state.yaw = -Math.PI / 2; state.pitch = -0.2; }
    else if (at === 2) { mike.place(-0.6, 0.8, 0); state.yaw = Math.PI; state.pitch = -0.1; }
    else { mike.place(-0.2, 2.6, 0); state.yaw = Math.PI; }
    L.dynSolids = () => [];
  }
  // ---------------------------------------------------------------- 1【可玩】收拾残局
  async function beatTidy(first) {
    L.phase = 'm42-1'; L.cp = 'tidy';
    if (first) { await boot(L, api, 1600); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('尾声 · 圣诞夜', '雪', '惠勒家地下室 · 12 月 24 日 22:20');
      await L.shot({ pos: V(2.7, 2.0, -1.0), pos2: () => mike.head(V()).add(V(0.4, 0.15, 0.7)), look: V(2.4, 0.6, 0.4), look2: TABLE.clone(), mm: 28, dur: 3.0, ap: 0.12 });
      L.cardOff();
    });
    handsFree(L);
    L.objective('收拾残局<br><small>杯子放进托盘 · 捡起桌角的红骰 · 用骰子压平纸门的背页</small>');
    L.addInteract({ pos: () => (S.cup ? S.cup.getWorldPosition(V()) : TABLE.clone()), r: 1.6, cone: 1.3, label: '把杯子放进托盘', on: () => !W.cups, use: () => { W.cups = true; mike.play('pickup'); if (S.cup) S.cup.visible = false; au().ev.tap(0.2); } });
    L.addInteract({ pos: () => S.redDie.position.clone(), r: 1.5, cone: 1.3, label: '捡起红骰', on: () => !W.die, use: () => { W.die = true; mike.play('pickup'); au().ev.tap(0.3); L.tween(0.4, k => { S.redDie.position.lerp(V(-0.85, 0.772, 0.5), k); }).catch(() => {}); } });
    L.addInteract({ pos: () => (S.paperDoor ? S.paperDoor.getWorldPosition(V()) : TABLE.clone()), r: 1.6, cone: 1.3, label: '压平背页、托住松动的门轴', on: () => W.die && !W.pd, use: () => { W.pd = true; au().ev.papers(); } });
    mark(TABLE.clone().add(V(0, 0.4, 0)));
    // 楼板上传来收盘子的脚步声
    await L.until(() => W.cups && W.die && W.pd);
    L.clearInteract(); mark(null);
    L.objective('把整张地图卷起来');
    L.addInteract({ pos: TABLE.clone().add(V(0.1, 0.05, 0)), r: 1.6, cone: 1.3, label: '卷起地图', use: () => { W.rollGo = true; } });
    await L.until(() => W.rollGo);
    L.clearInteract(); L.canMove = false; L.objective('');
    L.cp = 'blink';
  }
  // ---------------------------------------------------------------- 2【混合】两个短的
  async function beatBlink(first) {
    L.phase = 'm42-2'; L.cp = 'blink';
    if (first) { await boot(L, api, 1000); mike.place(-0.2, 0.6, -Math.PI / 2); }
    L.canMove = false;
    await L.cine(async () => {
      mike.walkTo(-0.25, 0.55, 0.7); await L.wait(0.6); mike.face(TABLE.x, TABLE.z);
      W.mPt.copy(TABLE).add(V(0.25, 0.02, 0)); await L.tween(0.4, k => { W.mR = k; });
      await L.tween(1.0, k => { S.oldMap.scale.x = 1 - 0.4 * k; S.oldMap.position.x = -1.0 + 0.12 * k; });
      // 手部中景缓缓把焦点移向窗边：旧回路上两声短促的嗡鸣伴随两次灯闪
      await L.shot({ pos: V(-0.55, 1.05, 1.05), look: TABLE.clone(), mm: 50, dur: 0.1, ap: 0.7, focus: 0.7 });
      await L.shot({ pos: V(-0.55, 1.05, 1.05), look: V(P.lamp[0], 1.35, P.lamp[1]), mm: 50, dur: 1.6, ap: 0.7, focus: 2.4 });
      for (let i = 0; i < 2; i++) { au().ev.static_(0.25); S.winLamp.I = LAMP_I * 2.4; await L.wait(0.18); S.winLamp.I = LAMP_I * 0.3; await L.wait(0.32); }
      S.winLamp.I = LAMP_I;
      // 麦克的手停在半圈卷起的地图上，红骰向下滑了半寸
      await L.tween(0.4, k => { S.redDie.position.x = -0.85 + 0.013 * k; });
      await L.shot({ pos: () => mike.head(V()).add(V(0.5, 0.0, -0.6)), look: head(mike), mm: 50, dur: 1.0, ap: 0.6 });
      // 第三次灯亮得更久，嗡鸣拖成一道低音
      au().ev.static_(0.6); au().ev.thud(); S.winLamp.I = LAMP_I * 2.6; await L.wait(0.9); S.winLamp.I = LAMP_I;
      await L.tween(0.3, k => { W.mR = 1 - k; });
      // 镜头随着他转肩，交还行走
      mike.face(P.window[0], P.window[1]);
      await L.shot({ pos: () => mike.head(V()).add(V(0.5, 0.1, -0.8)), look: () => mike.head(V()).add(V(0, -0.1, 2)), mm: 30, dur: 1.0, ap: 0.15 });
    });
    L.cp = 'window';
  }
  // ---------------------------------------------------------------- 3【可玩】窗台
  async function beatWindow(first) {
    L.phase = 'm42-3'; L.cp = 'window';
    if (first) await boot(L, api, 1000);
    handsFree(L);
    L.objective('走近窗户');
    mark(V(P.window[0], 1.9, P.window[1] - 0.3));
    L.addInteract({ pos: V(P.window[0], 1.9, P.window[1]), r: 1.6, cone: 1.2, label: '看窗外', use: () => { W.winGo = true; } });
    await L.until(() => W.winGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      mike.walkTo(P.window[0], P.window[1] - 0.55, 0.7); await L.wait(0.6); mike.faceYaw(0);
      // 靴印在玻璃外的空雪地上只到前院台阶；地下室小窗仍扣着
      await L.shot({ pos: V(P.window[0] - 0.1, 2.0, P.window[1] - 0.25), look: V(P.window[0] + 0.6, 1.95, P.window[1] + 1.8), mm: 40, dur: 1.8, ap: 0.4 });
      // 窗外一簇积雪微微往中间塌下，留下半圈很浅的边
      au().fade('wind', 0.25, 1.0);
      await L.shot({ pos: V(P.window[0], 2.08, P.window[1] - 0.15), look: S.mound.position.clone(), mm: 60, dur: 0.1, ap: 0.8, focus: 0.7 });
      await L.tween(1.6, k => { S.mound.scale.set(1 + 0.2 * k, 1 - 0.85 * k, 1 + 0.2 * k); S.ringMark.material.opacity = 0.8 * k; });
      // 另一粒松雪滑落，落在那道边上
      S.flake.visible = true; S.flake.position.copy(S.mound.position).add(V(0.09, 0.35, 0));
      await L.tween(1.0, k => { S.flake.position.y = S.mound.position.y + 0.35 * (1 - k) + 0.01; });
      au().fade('wind', 0.12, 2);
    });
    handsFree(L);
    L.objective('隔着玻璃敲回去<br><small>E 敲两下，第三下按住，指尖擦着玻璃拖长</small>');
    R.start();
    await L.until(() => R.ok);
    L.canMove = false; L.objective('');
    await L.cine(async () => {
      au().ev.scrape(0.2);
      await L.shot({ pos: () => mike.head(V()).add(V(0.4, 0.0, -0.5)), look: head(mike), mm: 50, dur: 0.1, ap: 0.6 });
      await L.say('麦克', '……我听见了。');
    });
    L.cp = 'end';
  }
  // ---------------------------------------------------------------- 4【演出】留一点光
  async function beatEnd(first) {
    L.phase = 'm42-4'; L.cp = 'end';
    if (first) await boot(L, api, 1000);
    L.canMove = false;
    await L.cine(async () => {
      // 从麦克肩后缓缓拉远；台灯稳稳照着纸门
      await L.shot({ pos: () => mike.head(V()).add(V(0.3, 0.05, -0.5)), pos2: V(2.2, 1.6, 1.6), look: V(P.lamp[0], 1.2, P.lamp[1]), look2: TABLE.clone(), mm: 40, mm2: 30, dur: 3.2, ap: 0.2 });
      // 他把地图摊回桌上，用红骰压住卷边，坐在离窗最近的那一级台阶上
      mike.walkTo(-0.4, 0.9, 0.8); await L.wait(1.4); mike.face(TABLE.x, TABLE.z);
      W.mPt.copy(TABLE).add(V(0.2, 0.02, 0)); await L.tween(0.4, k => { W.mR = k; });
      await L.tween(0.8, k => { S.oldMap.scale.x = 0.6 + 0.4 * k; S.oldMap.position.x = -0.88 - 0.12 * k; });
      S.redDie.position.set(-0.72, 0.772, 0.6); au().ev.tap(0.2); await L.tween(0.3, k => { W.mR = 1 - k; });
      mike.walkTo(1.55, -0.3, 0.7); await L.wait(1.8); mike.place(1.6, -0.3, -Math.PI / 2 - 0.5); mike.hold('sit', { loop: true });
      // 摄影停在他能看到窗户的位置；风挤过窗沿，半圈雪印散开几粒；台灯一直亮着
      await L.shot({ pos: V(2.6, 1.2, 1.4), look: V(-0.2, 1.6, 3.0), mm: 32, dur: 3.0, ap: 0.1 });
      au().fade('wind', 0.2, 1);
      await L.tween(1.6, k => { S.ringMark.material.opacity = 0.8 * (1 - 0.6 * k); });
      await L.wait(1.4);
    });
    // 黑场，出终场卡
    L.fade(true, 1600); await L.wait(1.8);
    L.card('霍金斯 · 第一季', '完', '');
    await L.wait(4.0); L.cardOff();
  }
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    // 楼板上传来收盘子的脚步声
    if (L.phase === 'm42-1') { W.stepT -= dt; if (W.stepT <= 0) { W.stepT = 2.5 + Math.random() * 3; au().ev.step(false, 0.25); } }
    if (W.mR > 0.01) reach(mike, MR, W.mPt, W.mR, 'r');
    K.postAnim();
  }

  L.start(api.from || 'tidy');
  return L;
}
