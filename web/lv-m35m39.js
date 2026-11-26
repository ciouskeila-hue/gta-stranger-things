// lv-m35m39.js — 终局 m35–m39（F 批）
//   m35 专线接力（霍普）：冷却阀间救两名维护员（压力在涨，局部重试）→ 接收口签收芭芭拉 → 专线复诵 → 两边通话
//       检查点：valve | recv | hotline
//   m36 体育馆（麦克 → 乔纳森）：试走撤离线、通话 → 两界图连线、待撤名单、两短一长 → 十一的站位 → 副站测试（无实体红边）→ 乔纳森取重装备
//       检查点：walk | plan | talk | test | shed
//   m37 诱饵（麦克）：连续红轮廓、检尺过门线 → 平车送血包到北看台台口 → 三段灯的朝向、两短一长 → 下层空出来、众人过门
//       检查点：power | cart | lamps | go
//   m38 把他带回来（十一 → 霍普 → 乔纳森）：推开看台边板 → 念力撑住格栅送进地槽 → B 层找到威尔（两短一长）→ 带他走 → 球场三轮重火力 → 回到门线
//       检查点：board | grille | will | carry | rpg | exit
//   m39 关门（霍普 → 乔纳森 → 十一）：三人各自过线、实名确认 → 解环 → 十一压合两道红边 → 黑场 → 空门框
//       检查点：cross | jonathan | unlock | seal | after
//   失败与回接：每关都有明确的「任务失败」（原因写在屏幕上），3 秒后回到最近的检查点；念力能用在任何人身上，用在自己人身上即任务失败。
import * as THREE from './vendor/three.module.min.js';
import { createLevel, V, clamp, lerp, ease } from './levelkit.js';
import { buildSet, SP, UD } from './set-m35m39.js';
import { makeCoat } from './kit-coat.js';
import { makeKit, makeTpCam, handsFree, dynRes, guardShots, boot, chain, views, head, reach, armRig, bone, tint, goto, makeMarker, noseBlood, angWrap } from './lv-m21m27.js';

const COLORS = { '霍普': '#e8c878', '南希': '#f0b8a0', '技师': '#9fd8e8', '乔伊斯': '#ffb0a6', '麦克': '#9fd0ff', '十一': '#f2d4e2', '乔纳森': '#c8b8e8', '威尔': '#b8e0a0', '控制员': '#9fd8e8', '布伦纳': '#d8d8d8' };
function baseCfg(id, CPS, o) { return { id, colors: COLORS, firstCp: CPS[0], build: r => buildSet(id, r), expoIn: 1.3, expoOut: 2.4, camIn: 2.0, walkSpeed: 1.45, runSpeed: 3.8, ...o }; }
export function createMission(api) { const f = { m35: levelM35, m36: levelM36, m37: levelM37, m38: levelM38, m39: levelM39 }[api.mission] || levelM35; return f(api); }
function jonathan(L) { const a = L.actor('mike_real', { name: '乔纳森', armDamp: 0.45 }); if (a.ok) a.root.scale.setScalar(1.13); return a; }
function willActor(L) { const a = L.actor('mike', { name: '威尔' }); tint(a, 0.62, 0x9aa4b0); if (a.ok) a.root.scale.setScalar(0.96); return a; }
// 两短一长：E 短按两次 + 长按一次（≥0.45 秒）。返回控制器：feed(down, t) / ok / reset
function rhythm(L, K) {
  const R = { seq: [], downT: 0, ok: false, on: false };
  R.start = () => { R.seq = []; R.ok = false; R.on = true; };
  R.key = (down) => {
    if (!R.on) return;
    if (down) { R.downT = L.t; return; }
    const d = L.t - R.downT, s = d >= 0.45 ? 'L' : 'S'; R.seq.push(s); L.au().ev.knock(s === 'L' ? 0.8 : 0.45);
    K.beat(R.seq.map(x => (x === 'L' ? '—' : '·')).join(' '), 1.2);
    if (R.seq.length === 3) { if (R.seq.join('') === 'SSL') { R.ok = true; R.on = false; } else { L.hintFlash('不对 — 两短一长（最后一下按住久一点）', 2); R.seq = []; } }
  };
  return R;
}

// =====================================================================
//  m35 · 专线接力（霍普）21:13
// =====================================================================
function levelM35(api) {
  const P = SP.m35;
  const CPS = ['valve', 'recv', 'hotline'];
  let L, K;
  const W = { said: {}, pressure: 0, w1: 'stuck', w2: 'stuck', doorTry: false, doorHeld: false, crossed: false, reciteN: false, reciteT: false, hR: 0, hPt: V(), wR: 0, wPt: V(), nR: 0, nPt: V(), doorA: 0 };
  const cfg = baseCfg('m35', CPS, {
    expoIn: 1.4, camIn: 1.9, walkSpeed: 1.3, runSpeed: 3.0,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { pressure: +W.pressure.toFixed(2), w1: W.w1, w2: W.w2, doorHeld: W.doorHeld, crossed: W.crossed, reciteN: W.reciteN, reciteT: W.reciteT }, hopper: hopper.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatValve, beatRecv, beatHotline], 'm36', 'm35');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const hopper = L.actor('eric', { player: true, name: '霍普' });
  const duty = L.actor('claudia', { name: '值班员' });
  const w1 = L.actor('eric', { name: '维护员' }), w2 = L.actor('claudia', { name: '维护员' });
  const nancy = L.actor('nancy', { name: '南希' }), tech = L.actor('claudia', { name: '技师' }), brenner = L.actor('brenner', { name: '布伦纳' });
  const county = L.actor('claudia', { name: '县方人员' }), medic = L.actor('carla', { name: '医护' });
  tint(duty, 0.8, 0xa8c0c8); tint(w1, 0.6, 0x4a6a8a); tint(w2, 0.6, 0x4a6a8a); tint(tech, 1.0, 0xe8ece8); tint(county, 0.9, 0xa8b0c0); tint(medic, 1.0, 0xe8f0f0);
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '南希': nancy, '技师': tech, '布伦纳': brenner };
  const HR = armRig(hopper, 'r'), W1R = armRig(w1, 'r'), NR = armRig(nancy, 'r');
  const mark = makeMarker(L);
  L.warmViews = views([[0, 2.4, 3.8, 0, 0.6, -8], [-2.4, 1.5, -6.2, -3.2, 0.5, -10.6], [2.6, 1.4, -7.4, 3.4, 0.4, -11.2], [0, 1.6, -2.2, 0, 1.2, -6], [3.6, 1.6, 6.6, 0, 1.0, 9.5], [-1.0, 1.3, 8.0, -1.6, 0.88, 9.0], [9.4, 1.6, 0.6, 12.6, 1.2, -1.0]]);
  const near = (a, x, z) => Math.hypot(a.pos.x - x, a.pos.z - z);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    for (const a of [hopper, duty, w1, w2, nancy, tech, brenner, county, medic]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.said = {}; W.hR = W.wR = W.nR = 0; W.pressure = 0; W.doorTry = false; W.doorHeld = false; W.doorA = 0; W.reciteGoN = false; W.reciteGoT = false;
    S.heavyDoor.rotation.y = 0; S.stretcher.visible = true; S.stretcher.position.set(P.stretcher[0], 0, P.stretcher[1]);
    S.medStretchers.forEach((m, i) => { m.visible = true; m.position.set(-4 - i * 1.2, 0, 8.6); });
    nancy.place(P.book[0] - 0.4, P.book[1] - 0.8, Math.PI / 2); county.place(P.book[0] + 0.9, P.book[1] + 0.2, -Math.PI / 2); medic.place(-4.4, 7.6, 0);
    tech.place(P.tech[0], P.tech[1], Math.PI); brenner.place(P.brenner[0], P.brenner[1], -Math.PI / 2);
    if (at === 0) {
      W.w1 = 'stuck'; W.w2 = 'stuck'; W.crossed = false;
      hopper.place(0, 3.2, Math.PI); duty.place(-0.4, 3.9, Math.PI);
      w1.place(P.w1[0], P.w1[1], 0.4); w1.hold('search', { instant: true, loop: true }); w2.place(P.w2[0], P.w2[1], -0.6); w2.hold('slump', { instant: true, loop: true });
      state.yaw = 0; state.pitch = -0.2;
    } else {
      W.w1 = W.w2 = 'out'; W.crossed = true;
      w1.place(-4.4, 8.8, 0); w2.place(-5.6, 8.8, 0); w1.hold('slump', { instant: true, loop: true }); w2.hold('slump', { instant: true, loop: true }); duty.place(-1.6, 6.0, 0);
      hopper.place(at === 1 ? 1.0 : 9.4, at === 1 ? 6.6 : -1.4, at === 1 ? Math.PI : Math.PI / 2); state.yaw = at === 1 ? 0 : -Math.PI / 2;
      if (at === 2) { nancy.place(10.6, -0.9, Math.PI / 2); S.stretcher.visible = false; S.medStretchers.forEach(m => { m.visible = false; }); w1.show(false); w2.show(false); county.show(false); medic.show(false); }
    }
    W.reciteN = at > 2; W.reciteT = at > 2;
    L.dynSolids = () => (W.doorA < 0.3 ? [[-1.0, -4.12, 1.0, -3.88]] : []);
  }
  // ---------------------------------------------------------------- 35A【可玩】安全线外远中景：先引出一个，回去扶另一个；沉重门页
  async function beatValve(first) {
    L.phase = 'm35-A'; L.cp = 'valve';
    if (first) { au().fade('hvac', 0.25, 2); await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('终局', '专线接力', '霍金斯国家实验室 · 侧门 · 11 月 9 日 21:13');
      hopper.walkTo(0, -2.6, 1.0); duty.walkTo(-0.4, -1.9, 1.0);
      await L.shot({ pos: V(0.5, 2.4, 4.2), look: V(0, 0.6, -3), mm: 28, dur: 2.6, ap: 0.1 });
      L.cardOff();
      // 警示灯显示冷却阀间压力积在踏板下面
      await L.shot({ pos: V(-5.0, 2.4, -4.8), look: V(0, 0.2, -8.4), mm: 24, dur: 2.0, ap: 0.08 });
      au().ev.thud(); L.shake = 0.03;
    });
    handsFree(L); state.yaw = 0;
    L.objective('先去确认两名维护员的身位<br><small>踏板下的压力在涨 · 一次只能带一个</small>');
    W.pOn = true;
    mark(() => w1.head(V()));
    L.addInteract({ pos: () => w1.head(V()).add(V(0, -0.3, 0)), r: 1.6, cone: 1.3, label: '确认身位 · 带他出去', on: () => W.w1 === 'stuck', use: () => { W.w1 = 'follow'; w1.release(); w1.play('stand_up'); au().ev.step(false, 0.4); L.toast('第一个 — 跟着你走'); mark(V(0, 0.8, P.safe + 0.6)); } });
    L.addInteract({ pos: () => w2.head(V()).add(V(0, -0.2, 0)), r: 1.6, cone: 1.3, label: '扶他起来', on: () => W.w1 === 'out' && W.w2 === 'stuck', use: () => { W.w2 = 'follow'; w2.release(); w2.play('stand_up'); L.toast('扶着他 — 慢一点'); mark(V(0, 1.6, -4.1)); } });
    L.addInteract({ pos: V(0, 1.2, -4.25), r: 1.5, cone: 1.3, label: '推开门页', on: () => W.w1 === 'out' && W.w2 === 'follow' && !W.doorTry && near(w2, 0, -5) < 2.5, use: () => { W.doorTry = true; } });
    await L.until(() => {
      // 第一个过安全线
      if (W.w1 === 'follow' && w1.pos.z > P.safe + 0.2) { W.w1 = 'out'; w1.want = null; w1.faceYaw(Math.PI); L.toast('▸ 第一名维护员过了安全线'); mark(() => w2.head(V())); }
      return W.doorTry;
    });
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      // 受伤的霍普打不开沉重门页；第一名维护员回身把住
      hopper.walkTo(0.2, -4.5, 0.8); await L.wait(0.7); hopper.faceYaw(0);
      W.hPt.set(0.6, 1.2, -4.1); await L.tween(0.4, k => { W.hR = k; });
      au().ev.creak(0.6); await L.tween(0.6, k => { W.doorA = 0.15 * Math.sin(k * Math.PI); S.heavyDoor.rotation.y = -W.doorA; });
      await L.shot({ pos: () => hopper.pos.clone().add(V(0.7, 1.2, -0.6)), look: () => hopper.pos.clone().add(V(0.1, 1.1, 0.2)), mm: 50, dur: 1.0, ap: 0.6 });
      L.hintFlash('伤手使不上劲 — 门页太沉', 1.8);
      w1.walkTo(0.6, -3.6, 1.2); await L.wait(1.0); w1.faceYaw(Math.PI);
      W.wPt.set(0.9, 1.2, -3.9); await L.tween(0.4, k => { W.wR = k; });
      au().ev.creak(1.0); await L.tween(1.2, k => { W.doorA = 1.4 * ease(k); S.heavyDoor.rotation.y = -W.doorA; });
      await L.shot({ pos: V(-0.6, 1.5, -1.8), look: V(0, 1.1, -5), mm: 30, dur: 0.1, ap: 0.1 });
      // 三人一起过门
      hopper.walkTo(0, -2.0, 0.8); w2.walkTo(-0.3, -2.4, 0.7); await L.wait(2.2);
      await L.tween(0.3, k => { W.hR = 1 - k; W.wR = 1 - k; });
    });
    W.w2 = 'out'; W.crossed = true; W.pOn = false;
    L.toast('▸ 两名维护员都过了安全线');
    L.fade(true, 700); await L.wait(0.8);
    L.cp = 'recv';
  }
  // ---------------------------------------------------------------- 35B【演出 15 秒】侧门双通路的全景，焦点由担架车移到签字栏
  async function beatRecv(first) {
    L.phase = 'm35-B'; L.cp = 'recv';
    stage('recv');
    if (first) await boot(L, api, 1000); else L.fade(false, 700);
    L.canMove = false;
    await L.cine(async () => {
      // 医护接走两名维护员
      await L.shot({ pos: V(5.4, 2.0, 7.0), look: V(-2.2, 0.9, 9.0), mm: 24, dur: 2.4, ap: 0.1, focus: 7 });
      S.ambLight.I = 6;
      // 县方人员在接收口读出案号与转运单，霍普验号
      hopper.walkTo(P.book[0] + 0.3, P.book[1] - 0.9, 0.9); await L.wait(1.0); hopper.face(P.book[0], P.book[1]);
      L.showSub('', '县方人员读出案号和转运单。霍普逐位验号：HPD-83-1108-B。'); await L.wait(3.0); L.hideSub();
      // 焦点由担架车移到签字栏
      await L.shot({ pos: V(P.book[0] - 0.6, 1.5, P.book[1] - 1.2), look: V(P.book[0], 0.88, P.book[1]), mm: 45, dur: 1.6, ap: 0.7, focus: 1.2 });
      county.play('pickup'); au().ev.scrape(0.3); await L.wait(0.8);
      await L.tween(2.0, k => { S.stretcher.position.x = lerp(P.stretcher[0], 4.6, k); S.stretcher.position.z = lerp(P.stretcher[1], 11.6, k); });
      // 南希在同一个签字本上看到芭芭拉的名字；把复写单的边压平，交给等候的人员
      W.nPt.set(P.book[0], 0.9, P.book[1]); nancy.face(P.book[0], P.book[1]); await L.tween(0.5, k => { W.nR = k; });
      await L.shot({ pos: V(P.book[0] + 0.25, 1.15, P.book[1] - 0.45), look: V(P.book[0], 0.88, P.book[1]), mm: 70, dur: 1.4, ap: 0.8, focus: 0.5 });
      await L.tween(0.3, k => { W.nR = 1 - k; });
      await L.shot({ pos: () => nancy.head(V()).add(V(0.6, 0.0, 0.7)), look: head(nancy), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('南希', '请今天先告诉她爸爸。告诉他，她现在在你们手里。');
    });
    L.toast('▸ 县方签收 · 芭芭拉的遗体已转运');
    L.fade(true, 700); await L.wait(0.8);
    L.cp = 'hotline';
  }
  // ---------------------------------------------------------------- 35C【混合】专线控制台双焦：南希和技师复诵流程 · 35D【演出 10 秒】两边通话
  async function beatHotline(first) {
    L.phase = 'm35-C'; L.cp = 'hotline';
    stage('hotline');
    if (first) await boot(L, api, 1000); else L.fade(false, 700);
    L.canMove = false;
    await L.cine(async () => {
      // 专线控制台双焦：从南希手指移到地面黄线外的技师
      await L.shot({ pos: V(9.6, 1.5, 0.8), look: V(11.0, 1.0, -1.0), mm: 35, dur: 1.4, ap: 0.6, focus: 1.6 });
      await L.shot({ pos: V(9.6, 1.5, 0.8), look: V(12.6, 1.1, 0.2), mm: 35, dur: 1.4, ap: 0.6, focus: 3.4 });
      brenner.faceYaw(-Math.PI / 2); await L.shot({ pos: V(12.4, 1.4, -2.6), look: () => brenner.head(V()), mm: 45, dur: 1.0, ap: 0.4 });
    });
    handsFree(L);
    L.objective('让南希和技师把流程复诵一遍<br><small>先南希，再技师</small>');
    L.addInteract({ pos: () => nancy.head(V()).add(V(0, -0.2, 0)), r: 1.8, cone: 1.3, label: '让南希复诵', on: () => !W.reciteN, use: () => { W.reciteGoN = true; } });
    L.addInteract({ pos: () => tech.head(V()).add(V(0, -0.2, 0)), r: 2.6, cone: 1.3, label: '让技师复诵', on: () => W.reciteN && !W.reciteT, use: () => { W.reciteGoT = true; } });
    await L.until(() => {
      if (W.reciteGoN && !W.reciteN) { W.reciteGoN = false; W.reciteN = true; L.canMove = false; L.cine(async () => { await L.shot({ pos: () => nancy.head(V()).add(V(0.6, 0.0, 0.7)), look: head(nancy), mm: 45, dur: 0.1, ap: 0.5 }); await L.say('南希', '名单由体育馆报。每回来一个，我记一个。名单上该回来的全到齐，我再逐个复诵。'); }).then(() => handsFree(L)).catch(() => {}); }
      if (W.reciteGoT && !W.reciteT) { W.reciteGoT = false; W.reciteT = true; L.canMove = false; L.cine(async () => { await L.shot({ pos: () => tech.head(V()).add(V(-0.6, 0.0, 0.7)), look: head(tech), mm: 45, dur: 0.1, ap: 0.5 }); await L.say('技师', '你没复述全，我等。解锁柄由我抬，布伦纳留在钥匙位。'); }).then(() => { W.reciteDone = true; }).catch(() => {}); }
      return W.reciteDone;
    });
    L.clearInteract(); L.canMove = false; L.objective('');
    L.phase = 'm35-D';
    await L.cine(async () => {
      // 南希在实验室呼叫体育馆，乔伊斯在学校设备间应答
      W.nPt.set(P.hot[0] + 0.4, 1.12, P.hot[1]); await L.tween(0.4, k => { W.nR = k; }); au().ev.phonePick();
      await L.shot({ pos: () => nancy.head(V()).add(V(0.6, 0.0, 0.7)), look: head(nancy), mm: 45, dur: 0.1, ap: 0.5 });
      au().ev.radio(); L.toast('乔伊斯在学校设备间应答'); await L.wait(1.4);
      await L.say('南希', '两边都通了。你们救你们的人，我在这儿接。');
      au().ev.radioEnd(); await L.tween(0.3, k => { W.nR = 1 - k; });
      // 霍普把回路页翻到撤离路径那面，跟到学校的车离开
      W.hPt.copy(hopper.pos).add(V(0.2, 1.0, 0.2)); await L.tween(0.4, k => { W.hR = k; }); au().ev.papers(); await L.tween(0.3, k => { W.hR = 1 - k; });
      hopper.walkTo(4.0, -1.4, 1.2);
      await L.shot({ pos: V(13.8, 1.5, 1.4), look: V(10.6, 1.1, -0.9), mm: 30, dur: 2.6, ap: 0.1 });
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    // 压力：警示灯、踏板一颤一颤；涨满就失败（冷却阀间局部重试）
    if (W.pOn && L.canMove && !K.failOn) { W.pressure = Math.min(1, W.pressure + dt / 95); K.meter('踏板下的压力', W.pressure, W.pressure > 0.7); if (W.pressure >= 1) K.fail('冷却阀间的压力顶上来了 — 再快一点把人带出去', 'valve'); }
    else if (!W.pOn) K.meter(null);
    const wl = Math.max(0, Math.sin(L.t * (5 + W.pressure * 8))); S.warns.forEach(f => { f.I = L.phase === 'm35-A' ? wl * (1 + W.pressure * 2) : 0; });
    S.plates.forEach((p, i) => { p.position.y = 0.03 + (L.phase === 'm35-A' ? Math.max(0, Math.sin(L.t * 3 + i)) * 0.01 * (1 + W.pressure * 2) : 0); });
    // 被带出来的人跟着霍普
    if (W.w1 === 'follow' && !w1.want) { const d = Math.hypot(hopper.pos.x - w1.pos.x, hopper.pos.z - w1.pos.z); if (d > 1.3) goto(L, w1, hopper.pos.x - 0.6, hopper.pos.z - 0.6, 1.2); }
    if (W.w2 === 'follow' && !w2.want) { const d = Math.hypot(hopper.pos.x - w2.pos.x, hopper.pos.z - w2.pos.z); if (d > 1.0) goto(L, w2, hopper.pos.x - 0.5, hopper.pos.z - 0.5, 0.75); }
    if (W.w2 === 'follow') { W.hPt.copy(w2.pos).add(V(0, 1.1, 0)); W.hR = Math.min(1, Math.max(W.hR, 0.7)); }
    S.heavyDoor.rotation.y = -W.doorA;
    if (S.ambLight.I > 0) S.ambLight.I = Math.sin(L.t * 10) > 0 ? 6 : 0;
    if (W.hR > 0.01) reach(hopper, HR, W.hPt, W.hR, 'r');
    if (W.wR > 0.01) reach(w1, W1R, W.wPt, W.wR, 'r');
    if (W.nR > 0.01) reach(nancy, NR, W.nPt, W.nR, 'r');
    K.postAnim();
  }

  L.start(api.from || 'valve');
  return L;
}

// =====================================================================
//  m36 · 体育馆（麦克 → 乔纳森）21:35
// =====================================================================
function levelM36(api) {
  const G = SP.gym, ER = G.er;
  const CPS = ['walk', 'plan', 'talk', 'test', 'shed'];
  let L, K, R;
  const W = { said: {}, called: false, walked: false, mapGo: false, linked: [], listGo: false, listed: false, practiced: false, plugGo: false, plug: false, baitGo: false, bait: false, lidGo: false, loadGo: false, loaded: false, pushT: 0, cartOn: false };
  const cfg = baseCfg('m36', CPS, {
    expoIn: 1.2, camIn: 2.4, camOut: 3.0,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onKey: e => { if (R.on && e.code === 'KeyE') { if (!e.repeat) R.key(true); return true; } return false; },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { called: W.called, walked: W.walked, linked: W.linked.slice(), listed: W.listed, practiced: W.practiced, plug: W.plug, bait: W.bait, loaded: W.loaded }, fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  R = rhythm(L, K); L.__R = R;
  cfg.run = chain(L, K, api, CPS, [beatWalk, beatPlan, beatTalk, beatTest, beatShed], 'm37', 'm36');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  // levelkit 只转发按下：松开 E 在这里接
  addEventListener('keyup', e => { if (L.active && R.on && e.code === 'KeyE') R.key(false); });
  const { state } = api, S = L.S, au = L.au;
  const mike = L.actor('mike', { player: true, armDamp: 0.45, name: '麦克' });
  const joyce = L.actor('carla', { name: '乔伊斯' }), hopper = L.actor('eric', { name: '霍普' }), eleven = L.actor('eleven', { name: '十一' }), _coat = makeCoat(eleven).wear(), jon = jonathan(L);
  const medic = L.actor('claudia', { name: '医护' });
  tint(joyce, 0.95, 0xd8c8b8); tint(medic, 1.0, 0xe8f0f0);
  L.setPlayer(mike); L.speakers = { '麦克': mike, '乔伊斯': joyce, '霍普': hopper, '十一': eleven, '乔纳森': jon };
  const MR = armRig(mike, 'r'), ER2 = armRig(eleven, 'r'), JR = armRig(joyce, 'r'), JNR = armRig(jon, 'r');
  const mark = makeMarker(L);
  const W2 = { mR: 0, mPt: V(), eR: 0, ePt: V(), jR: 0, jPt: V(), nR: 0, nPt: V() };
  L.warmViews = views([[0, 1.6, -6.6, -14, 1.2, 0], [0, 1.4, -9, 0, 1.2, -14], [-14.6, 1.6, -1.6, -18, 1.0, 0.6], [-16.5, 2.2, 0.8, -16.5, 0.8, 0.2], [-15.2, 1.2, 1.6, -15.6, 0.5, 2.55], [-18.5, 1.4, 1.6, -20, 1.2, 0], [22, 1.6, -12.2, 24, 0.6, -16.2]]);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null); R.on = false;
    for (const a of [mike, joyce, hopper, eleven, jon, medic]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.said = {}; Object.assign(W2, { mR: 0, eR: 0, jR: 0, nR: 0 }); W.mapGo = false; W.listGo = false; W.plugGo = false; W.baitGo = false; W.lidGo = false; W.loadGo = false;
    S.rings.forEach(r => { r.visible = false; }); S.riftFill.forEach(f => { f.material.opacity = 0; }); S.ctrl.visible = at > 3; S.ruler.visible = false;
    S.lampsG.forEach((l, i) => { l.m.material.emissiveIntensity = 0.2; l.f.I = 0; });
    S.rpgLid.rotation.x = 0; S.rpgs.forEach(r => { r.visible = true; }); S.cartLoad.visible = false; S.cart.position.set(G.shed[0] + 1.6, 0, G.shed[1] + 0.8);
    medic.place(0, G.medics[1] + 0.6, 0);
    joyce.place(ER.x0 + 3.0, 1.6, -Math.PI / 2); hopper.place(G.table[0] + 1.0, G.table[1] - 0.9, -0.6); eleven.place(G.table[0] - 0.4, G.table[1] + 0.95, Math.PI); jon.place(G.table[0] + 1.2, G.table[1] + 0.8, Math.PI + 0.5);
    W.called = at > 0; W.walked = at > 0; W.linked = at > 1 ? ['safe', 'b', 'north', 'court'] : []; W.listed = at > 1; W.practiced = at > 1; W.plug = at > 3; W.bait = at > 3; W.loaded = false; W.cartOn = false;
    S.planLines.clear();
    if (at === 0) { mike.place(0, -9.6, 0); hopper.show(false); eleven.show(false); jon.show(false); state.yaw = Math.PI; state.pitch = -0.05; }
    else if (at <= 3) { mike.place(G.table[0] + 0.1, G.table[1] - 0.95, 0); state.yaw = Math.PI; state.pitch = -0.4; }
    else { L.setPlayer(jon); mike.show(false); hopper.show(false); eleven.show(false); jon.place(G.shed[0] - 2.5, G.shed[1] + 2.6, Math.PI); state.yaw = 0; state.pitch = -0.1; }
    if (at < 4) L.setPlayer(mike);
    L.dynSolids = () => [];
  }
  // ---------------------------------------------------------------- 36A【可玩】宽角随麦克穿过通道，北侧服务门保持固定方位
  async function beatWalk(first) {
    L.phase = 'm36-A'; L.cp = 'walk';
    if (first) { au().fade('hum', 0.04, 2); await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('终局', '体育馆', '霍金斯中学 · 体育馆 · 11 月 9 日 21:35');
      await L.shot({ pos: V(1.2, 1.5, -9.4), pos2: V(0.6, 2.2, -6.4), look: V(0, 1.2, 10), look2: V(-14, 1.2, 0), mm: 24, mm2: 26, dur: 3.2, ap: 0.06 });
      L.cardOff();
      // 麦克从南门看见医护正在通道尽头等候
      await L.shot({ pos: () => mike.head(V()).add(V(0.4, 0.1, 0.6)), look: V(0, 1.2, G.medics[1]), mm: 45, dur: 1.4, ap: 0.2 });
    });
    handsFree(L);
    L.objective('去器材间<br><small>乔伊斯把家里那套备用灯接在旧检修支路上了</small>');
    mark(V(ER.x0 + 3.0, 1.8, 1.6));
    await L.until(() => mike.pos.x < -13.8);
    mark(null);
    // 三段彼此能区分的灯格
    for (let i = 0; i < 3; i++) { S.lampsG[i].m.material.emissiveIntensity = 1.5 + i; S.lampsG[i].f.I = 0.6 + i * 0.3; au().ev.lockClick(); await L.wait(0.25); }
    L.objective('呼叫实验室，听南希复述');
    mark(V(-13.3, 1.8, 2.4));
    L.addInteract({ pos: V(-13.3, 1.4, 2.35), r: 1.6, cone: 1.3, label: '呼叫实验室', on: () => !W.called, use: () => { W.callGo = true; } });
    await L.until(() => W.callGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      mike.face(-13.3, 2.4); au().ev.phonePick(); au().ev.radio();
      await L.shot({ pos: () => mike.head(V()).add(V(0.6, 0.0, -0.7)), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      L.showSub('', '专线那头，南希把流程完整复述了一遍。'); await L.wait(2.6); L.hideSub(); au().ev.radioEnd();
    });
    W.called = true; handsFree(L);
    L.objective('亲手试走一遍撤离线<br><small>器材间 → 南门 → 医护</small>');
    mark(V(0, 1.4, G.medics[1] + 1.2));
    await L.until(() => mike.pos.z < G.medics[1] + 1.6 && Math.abs(mike.pos.x) < 2.5);
    mark(null); W.walked = true;
    L.toast('▸ 撤离线试走完毕');
    L.fade(true, 600); await L.wait(0.7);
    L.cp = 'plan';
  }
  // ---------------------------------------------------------------- 36B【混合】器材间地图顶视，叠放两界的平面
  async function beatPlan(first) {
    L.phase = 'm36-B'; L.cp = 'plan';
    stage('plan');
    if (first) await boot(L, api, 1000); else L.fade(false, 700);
    handsFree(L); state.yaw = Math.PI; state.pitch = -0.45;
    L.objective('在两界图上连出撤离线');
    mark(V(G.table[0], 1.2, G.table[1]));
    L.addInteract({ pos: V(G.table[0], 0.95, G.table[1]), r: 1.8, cone: 1.3, label: '看两界图', on: () => W.linked.length < 4, use: () => { W.mapGo = true; } });
    await L.until(() => W.mapGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => { await L.shot({ pos: V(G.table[0], 2.05, G.table[1] + 0.25), look: V(G.table[0], 0.81, G.table[1]), mm: 32, dur: 1.0, ap: 0.3 }); });
    await linkPanel();
    await L.cine(async () => {
      // 乔纳森指向与下层分离的球场
      W2.nPt.set(G.table[0] + 0.3, 0.85, G.table[1] - 0.1); jon.face(G.table[0], G.table[1]); await L.tween(0.5, k => { W2.nR = k; });
      await L.shot({ pos: () => jon.head(V()).add(V(0.6, 0.0, 0.7)), look: head(jon), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('乔纳森', '它要是转向威尔，我去把它拉回球场。');
      await L.tween(0.3, k => { W2.nR = 1 - k; });
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.6, 0.0, 0.7)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '听见撤离信号就回来。');
    });
    handsFree(L);
    L.objective('把乔纳森加进待撤名单，报给南希');
    mark(V(-13.3, 1.8, 2.4));
    L.addInteract({ pos: V(-13.3, 1.4, 2.35), r: 1.6, cone: 1.3, label: '报待撤名单', on: () => !W.listed, use: () => { W.listGo = true; } });
    await L.until(() => W.listGo);
    L.clearInteract(); mark(null);
    W.listed = true; au().ev.radio(); L.toast('待撤名单：威尔 · 霍普 · 乔纳森'); await L.wait(0.6); au().ev.radioEnd();
    L.objective('跟霍普在桌沿练一次两短一长<br><small>E 短按两下，第三下按住久一点</small>');
    R.start();
    await L.until(() => R.ok);
    W.practiced = true; L.objective('');
    L.toast('乔伊斯把毯子和水摆到了接收点');
    L.cp = 'talk';
  }
  function linkPanel() {
    const nodes = [['safe', '现实安全线'], ['b', '颠倒侧 B 层'], ['north', '北看台'], ['court', '空球场']];
    const { box, close } = K.panel(`<h3>两界平面 · 撤离线</h3><div class="blue">霍普带威尔走下层（B 层）· 麦克负责诱饵和出口 · 乔纳森在与下层分开的球场</div><p>按顺序连：</p><div class="row opts"></div><p class="msg">从现实安全线开始。</p>`);
    const row = box.querySelector('.opts'), msg = box.querySelector('.msg');
    let res; const done = new Promise(r => { res = r; });
    const pick = k => {
      const want = nodes[W.linked.length][0];
      if (k !== want) { au().ev.tap(0.4); msg.textContent = '顺序不对 — 安全线 → B 层 → 北看台 → 空球场。'; return; }
      W.linked.push(k); au().ev.scrape(0.2); const b = row.querySelector(`button[data-k="${k}"]`); if (b) { b.disabled = true; b.classList.add('ok'); }
      const pts = { safe: V(-0.35, 0, 0.12), b: V(0.32, 0, 0.27), north: V(0.2, 0, -0.18), court: V(0.22, 0, 0.0) };
      if (W.linked.length > 1) { const a = pts[W.linked[W.linked.length - 2]], c = pts[k]; const g = new THREE.BufferGeometry().setFromPoints([a, c]); S.planLines.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xc01a10 }))); }
      if (W.linked.length === 4) { msg.textContent = '连上了。'; setTimeout(() => { close(); res(); }, 700); }
    };
    nodes.forEach(([k, t]) => { const b = document.createElement('button'); b.textContent = t; b.dataset.k = k; b.onclick = () => pick(k); row.appendChild(b); });
    L.linkApi = { pick };
    return done;
  }
  // ---------------------------------------------------------------- 36C【演出 24 秒】图纸全景切双人平视，图上两界边界始终可回看
  async function beatTalk(first) {
    L.phase = 'm36-C'; L.cp = 'talk';
    if (first) await boot(L, api, 1000);
    L.canMove = false;
    await L.cine(async () => {
      // 十一把 m34 的图翻过来，拇指按在颠倒侧两道红边之间
      await L.shot({ pos: V(G.table[0], 2.05, G.table[1] + 0.25), look: V(G.table[0], 0.81, G.table[1]), mm: 32, dur: 1.2, ap: 0.3 });
      eleven.face(G.table[0], G.table[1]); W2.ePt.set(G.table[0] + 0.25, 0.83, G.table[1] + 0.05); await L.tween(0.6, k => { W2.eR = k; }); au().ev.papers();
      await L.shot({ pos: () => eleven.head(V()).add(V(0.4, 0.0, -0.6)), look: head(eleven), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('十一', '只有站在这一边，我才抓得到两条边。');
      // 麦克指向现实侧
      mike.face(G.table[0], G.table[1]); W2.mPt.set(G.table[0] - 0.3, 0.85, G.table[1]); await L.tween(0.4, k => { W2.mR = k; });
      await L.shot({ pos: () => mike.head(V()).add(V(0.4, 0.0, 0.6)), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '如果门合上，你怎么回来？');
      await L.tween(0.3, k => { W2.mR = 1 - k; });
      // 十一把手移回图纸背面
      W2.ePt.set(G.table[0] + 0.1, 0.83, G.table[1] - 0.15);
      await L.shot({ pos: () => eleven.head(V()).add(V(0.4, 0.0, -0.6)), look: head(eleven), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('十一', '我必须按到最后。到那时候，人已经过不去了。先让威尔回来。');
      await L.wait(0.8);
      // 麦克把开关拨回空位
      W2.mPt.set(-13.3, 1.4, 2.32); mike.face(-13.3, 2.4); await L.tween(0.4, k => { W2.mR = k; }); au().ev.lockClick(); await L.tween(0.3, k => { W2.mR = 1 - k; });
      await L.shot({ pos: () => mike.head(V()).add(V(0.5, 0.0, 0.7)), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '你要是改主意，就告诉我。');
      // 十一点头，再把红边两侧的力向标记画出来
      await L.shot({ pos: V(G.table[0] + 0.4, 1.3, G.table[1] + 0.8), look: V(G.table[0] + 0.2, 0.81, G.table[1]), mm: 50, dur: 1.6, ap: 0.6 });
      au().ev.scrape(0.3);
      await L.tween(0.3, k => { W2.eR = 1 - k; });
    });
    L.cp = 'test';
  }
  // ---------------------------------------------------------------- 36D【可玩】跟到旧回路插座，锁位特写：副站测试（无实体红边）
  async function beatTest(first) {
    L.phase = 'm36-D'; L.cp = 'test';
    if (first) await boot(L, api, 1000);
    handsFree(L);
    L.objective('连接布伦纳许可的副站控制件');
    mark(V(G.plug[0], 1.0, G.plug[1] - 0.2));
    L.addInteract({ pos: V(G.plug[0], 0.6, G.plug[1] - 0.2), r: 1.4, cone: 1.3, label: '接上副站控制件', on: () => !W.plug, use: () => { W.plugGo = true; } });
    await L.until(() => W.plugGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      mike.face(G.plug[0], G.plug[1]); mike.play('pickup');
      await L.shot({ pos: V(G.plug[0] + 0.5, 0.9, G.plug[1] - 0.8), look: V(G.plug[0], 0.5, G.plug[1]), mm: 55, dur: 1.2, ap: 0.6, focus: 0.7 });
      S.ctrl.visible = true; au().ev.lockClick(); au().ev.static_(0.6);
      // 测试只产生无实体红边
      S.rings[0].visible = true; S.rings[0].material.opacity = 0.5;
      await L.shot({ pos: V(ER.x0 + 3.2, 1.5, 1.6), look: V(ER.x0, 1.15, 0), mm: 30, dur: 1.4, ap: 0.2 });
      // 乔伊斯用伸缩检尺对准框中心，尺端经框内穿出，碰到现实侧已知的挡板
      joyce.walkTo(ER.x0 + 1.4, 0.3, 0.9); await L.wait(1.0); joyce.faceYaw(-Math.PI / 2);
      S.ruler.visible = true; S.ruler.position.set(ER.x0 + 1.2, 1.2, 0);
      W2.jPt.copy(S.ruler.position).add(V(0.7, 0, 0)); await L.tween(0.4, k => { W2.jR = k; });
      await L.tween(1.2, k => { S.ruler.position.x = lerp(ER.x0 + 1.2, ER.x0 + 0.55, k); W2.jPt.copy(S.ruler.position).add(V(0.7, 0, 0)); });
      au().ev.clang(0.3);
      await L.shot({ pos: V(ER.x0 + 0.8, 1.4, 0.9), look: V(ER.x0 - 0.1, 1.2, 0), mm: 50, dur: 1.2, ap: 0.6, focus: 1.0 });
      await L.say('乔伊斯', '灯亮了。门还没开。');
      await L.tween(0.8, k => { S.ruler.position.x = lerp(ER.x0 + 0.55, ER.x0 + 1.2, k); W2.jPt.copy(S.ruler.position).add(V(0.7, 0, 0)); }); S.ruler.visible = false; W2.jR = 0;
      S.rings[0].visible = false;
    });
    W.plug = true; handsFree(L);
    L.objective('领取诱饵和反光线');
    mark(V(ER.x0 + 2.5, 0.9, 0));
    L.addInteract({ pos: V(ER.x0 + 2.5, 0.6, 0), r: 1.6, cone: 1.3, label: '领取诱饵和反光线', on: () => !W.bait, use: () => { W.baitGo = true; } });
    await L.until(() => W.baitGo);
    L.clearInteract(); mark(null); W.bait = true; mike.play('pickup'); au().ev.papers();
    L.toast('▸ 诱饵和反光线 · 封闭空场按会议次序准备');
    L.fade(true, 700); await L.wait(0.8);
    L.cp = 'shed';
  }
  // ---------------------------------------------------------------- 36E【可玩·乔纳森】外设备间：取出预留的 RPG 与弹药，推到北侧集合区
  async function beatShed(first) {
    L.phase = 'm36-E'; L.cp = 'shed';
    stage('shed');
    if (first) await boot(L, api, 1000); else L.fade(false, 700);
    handsFree(L); state.yaw = 0;
    L.objective('打开设备间里的重装备箱<br><small>m33c 存下的那一格</small>');
    mark(V(G.shed[0], 1.0, G.shed[1] - 1.2));
    L.addInteract({ pos: V(G.shed[0], 0.7, G.shed[1] - 0.8), r: 1.6, cone: 1.3, label: '掀开箱盖', on: () => S.rpgLid.rotation.x === 0, use: () => { W.lidGo = true; } });
    await L.until(() => W.lidGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      // 锁扣近景，由掀箱动作切到紧肩
      await L.shot({ pos: V(G.shed[0] + 0.4, 1.1, G.shed[1] - 0.4), look: V(G.shed[0], 0.6, G.shed[1] - 1.2), mm: 55, dur: 0.1, ap: 0.6 });
      au().ev.lockClick(); await L.wait(0.3); au().ev.creak(0.5);
      await L.tween(0.7, k => { S.rpgLid.rotation.x = -1.7 * ease(k); });
      await L.shot({ pos: () => jon.head(V()).add(V(0.4, 0.1, 0.5)), look: V(G.shed[0], 0.5, G.shed[1] - 1.2), mm: 35, dur: 1.2, ap: 0.3 });
    });
    handsFree(L);
    L.objective('把 RPG 和弹药转到搬运车上<br><small>普通枪和灭火器留在箱底，场内应急用</small>');
    mark(V(S.cart.position.x, 1.2, S.cart.position.z));
    L.addInteract({ pos: V(G.shed[0], 0.7, G.shed[1] - 0.8), r: 1.6, cone: 1.3, label: '把重装备搬上车', on: () => !W.loaded, use: () => { W.loadGo = true; } });
    await L.until(() => W.loadGo);
    L.clearInteract(); jon.play('pickup'); au().ev.drag();
    await L.wait(0.8); S.rpgs.forEach(r => { r.visible = false; }); S.cartLoad.visible = true; W.loaded = true;
    L.objective('把车推到北侧集合区<br><small>走到车边按住 W 推着走</small>');
    W.cartOn = true;
    const dest = V(-12.6, 0, 3.6);
    mark(dest.clone().add(V(0, 1.6, 0)));
    await L.until(() => Math.hypot(S.cart.position.x - dest.x, S.cart.position.z - dest.z) < 2.0);
    W.cartOn = false; mark(null); L.canMove = false; L.objective('');
    await L.cine(async () => {
      // 镜头最后停在箱内固定两具 RPG 的卡扣
      await L.shot({ pos: () => S.cart.position.clone().add(V(0.5, 1.2, 0.6)), look: () => S.cart.position.clone().add(V(0, 0.8, 0)), mm: 60, dur: 1.6, ap: 0.7, focus: 0.7 });
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    // 推车：人在车后、按着 W，车就跟着人往前
    if (W.cartOn && L.canMove) { const c = S.cart.position, d = Math.hypot(jon.pos.x - c.x, jon.pos.z - c.z); if (d < 1.6 && api.keys.KeyW) { const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw); c.x += fx * jon.speed * dt; c.z += fz * jon.speed * dt; S.cart.rotation.y = Math.atan2(fx, fz); if (Math.random() < dt * 3) au().ev.cartRoll && au().ev.cartRoll(0.3); } else if (d > 1.6 && !W.said.cart) { W.said.cart = true; L.hintFlash('走到车后面，按住 W 推着走', 2); } if (d < 1.6) W.said.cart = false; }
    if (S.medLight) { const on = Math.sin(L.t * 9) > 0; S.medLight.I = on ? 4 : 0; S.medLight2.I = on ? 0 : 4; }
    if (W2.mR > 0.01) reach(mike, MR, W2.mPt, W2.mR, 'r');
    if (W2.eR > 0.01) reach(eleven, ER2, W2.ePt, W2.eR, 'r');
    if (W2.jR > 0.01) reach(joyce, JR, W2.jPt, W2.jR, 'r');
    if (W2.nR > 0.01) reach(jon, JNR, W2.nPt, W2.nR, 'r');
    K.postAnim();
  }

  L.start(api.from || 'walk');
  return L;
}

// =====================================================================
//  m37 · 诱饵（麦克）21:56
// =====================================================================
function levelM37(api) {
  const G = SP.gym, ER = G.er;
  const CPS = ['power', 'cart', 'lamps', 'go'];
  let L, K, R;
  const W = { said: {}, ringGo: false, ring: false, rulerGo: false, ruler: false, tapeGo: false, tape: false, cartK: 0, cartOn: false, cartStop: false, lampN: 0, knocked: false, mR: 0, mPt: V(), jR: 0, jPt: V() };
  // 平车的路线：现实侧门框 → 颠倒侧更衣通道 → 北看台下的台口
  const PATH = [V(ER.x0 + 2.5, 0, 0), V(ER.x0 + 0.2, 0, 0), V(UD + ER.x0 + 0.2, 0, 0), V(UD - 13.0, 0, 4.0), V(UD - 9.0, 0, 7.0), V(UD - 6.0, 0, 7.4)];
  const segLen = PATH.slice(1).map((p, i) => (i === 1 ? 0.01 : p.distanceTo(PATH[i])));
  const total = segLen.reduce((a, b) => a + b, 0);
  const at = k => { let d = k * total; for (let i = 0; i < segLen.length; i++) { if (d <= segLen[i] || i === segLen.length - 1) { const t = clamp(d / segLen[i], 0, 1); return [PATH[i].clone().lerp(PATH[i + 1], t), Math.atan2(PATH[i + 1].x - PATH[i].x, PATH[i + 1].z - PATH[i].z), i]; } d -= segLen[i]; } return [PATH[PATH.length - 1].clone(), 0, segLen.length - 1]; };
  const cfg = baseCfg('m37', CPS, {
    expoIn: 1.2, camIn: 2.4,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onKey: e => { if (W.cartOn && e.code === 'KeyE' && !e.repeat) { W.cartStopGo = true; return true; } if (R.on && e.code === 'KeyE') { if (!e.repeat) R.key(true); return true; } return false; },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { ring: W.ring, ruler: W.ruler, tape: W.tape, cartK: +W.cartK.toFixed(3), cartStop: W.cartStop, lampN: W.lampN }, fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  R = rhythm(L, K); L.__R = R;
  cfg.run = chain(L, K, api, CPS, [beatPower, beatCart, beatLamps, beatGo], 'm38', 'm37');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  addEventListener('keyup', e => { if (L.active && R.on && e.code === 'KeyE') R.key(false); });
  const { state, keys } = api, S = L.S, au = L.au;
  const mike = L.actor('mike', { player: true, armDamp: 0.45, name: '麦克' });
  const joyce = L.actor('carla', { name: '乔伊斯' }), hopper = L.actor('eric', { name: '霍普' }), eleven = L.actor('eleven', { name: '十一' }), _coat = makeCoat(eleven).wear(), jon = jonathan(L);
  tint(joyce, 0.95, 0xd8c8b8);
  L.setPlayer(mike); L.speakers = { '麦克': mike, '乔伊斯': joyce, '霍普': hopper, '十一': eleven, '乔纳森': jon };
  const MR = armRig(mike, 'r'), JR = armRig(joyce, 'r');
  const mark = makeMarker(L);
  const MON = S.monster;
  L.warmViews = views([[ER.x0 + 3.2, 1.5, 1.6, ER.x0, 1.15, 0], [ER.x0 + 1.0, 1.0, -1.6, ER.x0, 0.6, 0], [UD - 14, 2.0, 2.0, UD - 6, 0.6, 7.4], [UD - 6, 4.0, 2.0, UD - 6, 1.0, 9.5], [UD + 12, 1.6, -14, UD + 14, 0.8, -20], [ER.x0 + 2.0, 2.4, 0.6, ER.x0, 1.0, 0]]);
  function stage(cp) {
    L.cp = cp; const a = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null); R.on = false;
    for (const x of [mike, joyce, hopper, eleven, jon]) { x.release(); x.show(true); x.yOff = 0; x.want = null; }
    W.said = {}; W.mR = W.jR = 0; W.ringGo = false; W.rulerGo = false; W.tapeGo = false; W.cartStopGo = false; W.cartOn = false;
    S.ctrl.visible = true;
    W.ring = a > 0; W.ruler = a > 0; W.tape = a > 0;
    S.rings.forEach(r => { r.visible = W.ring; r.material.opacity = 1; }); S.riftFill.forEach(f => { f.material.opacity = W.ring ? 0.55 : 0; });
    S.lampsG.forEach((l, i) => { const on = a > 0; l.m.material.emissiveIntensity = on ? 2.4 : 0.6; l.f.I = on ? 0.9 : 0.2; });
    W.cartK = a >= 2 ? 1 : 0; W.cartStop = a >= 2; const [p, y] = at(W.cartK); S.baitCart.position.copy(p); S.baitCart.rotation.y = y; S.bloodPack.visible = a >= 2;
    W.lampN = a >= 3 ? 3 : 0; W.knocked = a >= 3;
    joyce.place(ER.x0 + 2.0, -1.6, -Math.PI / 2 + 0.4); hopper.place(ER.x0 + 1.4, 1.5, -Math.PI / 2 - 0.3); eleven.place(ER.x0 + 2.6, 0.9, -Math.PI / 2); jon.place(-12.6, 3.6, -Math.PI / 2);
    S.heavyCart.visible = true; S.heavyCart.position.set(-12.0, 0, 3.6);
    MON.visible = true; MON.position.set(UD + 13, 0, -19); MON.rotation.y = 0;
    mike.place(ER.x0 + 3.2, 0.2, -Math.PI / 2); state.yaw = Math.PI / 2; state.pitch = -0.1;
    L.dynSolids = () => [];
  }
  // ---------------------------------------------------------------- 37A【可玩】肩后宽角，地面标记与门框同时可见
  async function beatPower(first) {
    L.phase = 'm37-A'; L.cp = 'power';
    if (first) { au().fade('hum', 0.04, 2); await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('终局', '诱饵', '体育馆器材间 · 11 月 9 日 21:56');
      await L.shot({ pos: V(ER.x0 + 4.6, 1.7, 2.2), look: V(ER.x0, 1.1, 0), mm: 26, dur: 2.6, ap: 0.1 });
      L.cardOff();
    });
    handsFree(L);
    L.objective('按回路页，让副站接上一道连续的红轮廓');
    mark(V(G.plug[0] + 0.8, 0.9, G.plug[1] - 0.3));
    L.addInteract({ pos: V(G.plug[0] + 0.8, 0.5, G.plug[1] - 0.3), r: 1.4, cone: 1.3, label: '副站供能', on: () => !W.ring, use: () => { W.ringGo = true; } });
    await L.until(() => W.ringGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      au().ev.lockClick(); au().ev.static_(1.0); L.shake = 0.04;
      await L.shot({ pos: V(ER.x0 + 3.2, 1.5, 1.6), look: V(ER.x0, 1.15, 0), mm: 30, dur: 0.1, ap: 0.2 });
      S.rings.forEach(r => { r.visible = true; r.material.opacity = 1; }); await L.tween(0.8, k => { S.riftFill.forEach(f => { f.material.opacity = 0.55 * k; }); });
      // 相邻回路灯从散闪转成平稳的三条
      for (let n = 0; n < 6; n++) { S.lampsG.forEach(l => { l.m.material.emissiveIntensity = Math.random() * 3; }); await L.wait(0.12); }
      S.lampsG.forEach(l => { l.m.material.emissiveIntensity = 2.4; l.f.I = 0.9; });
      await L.shot({ pos: V(G.lamps[0] - 0.5, 1.3, G.lamps[1] + 0.9), look: V(G.lamps[0] - 0.5, 0.9, G.lamps[1]), mm: 45, dur: 1.2, ap: 0.5 });
    });
    W.ring = true; handsFree(L);
    L.objective('沿同一条线再伸一次检尺');
    mark(V(ER.x0 + 1.2, 1.5, 0));
    L.addInteract({ pos: V(ER.x0 + 1.2, 1.2, 0), r: 1.4, cone: 1.3, label: '伸检尺过门线', on: () => !W.ruler, use: () => { W.rulerGo = true; } });
    await L.until(() => W.rulerGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      mike.walkTo(ER.x0 + 1.6, 0, 0.8); await L.wait(0.6); mike.faceYaw(-Math.PI / 2);
      S.ruler.visible = true; S.ruler.position.set(ER.x0 + 1.2, 1.2, 0); W.mPt.copy(S.ruler.position).add(V(0.7, 0, 0)); await L.tween(0.4, k => { W.mR = k; });
      await L.shot({ pos: V(ER.x0 + 0.9, 1.5, 1.0), look: V(ER.x0 - 0.3, 1.2, 0), mm: 45, dur: 0.1, ap: 0.4 });
      await L.tween(1.4, k => { S.ruler.position.x = lerp(ER.x0 + 1.2, ER.x0 - 0.2, k); W.mPt.copy(S.ruler.position).add(V(0.7, 0, 0)); });
      // 尺端穿过门线，进入颠倒侧一段扭斜的栏杆，再拉回给麦克看
      await L.shot({ pos: V(UD + ER.x0 + 1.4, 1.4, 1.1), look: V(UD + ER.x0 + 0.2, 1.2, 0), mm: 45, dur: 1.2, ap: 0.4 });
      au().ev.clang(0.2);
      await L.tween(1.0, k => { S.ruler.position.x = lerp(ER.x0 - 0.2, ER.x0 + 1.2, k); W.mPt.copy(S.ruler.position).add(V(0.7, 0, 0)); });
      S.ruler.visible = false; W.mR = 0;
      L.toast('牌上同时亮起：主门维持 · 支路通行');
    });
    W.ruler = true; handsFree(L);
    L.objective('重新贴好现实侧的黄线');
    mark(V(ER.x0 + 1.0, 0.5, 0));
    L.addInteract({ pos: V(ER.x0 + 1.0, 0.2, 0.4), r: 1.4, cone: 1.4, label: '贴黄线', on: () => !W.tape, use: () => { W.tapeGo = true; } });
    await L.until(() => W.tapeGo);
    L.clearInteract(); mark(null); mike.play('search'); au().ev.tear && au().ev.tear(0.4); await L.wait(1.2); mike.release();
    W.tape = true;
    L.toast('▸ 检查点 · 供能后');
    L.cp = 'cart';
  }
  // ---------------------------------------------------------------- 37B【混合】门框水平侧拍：低轨送平车过门，停在北看台下的台口
  async function beatCart(first) {
    L.phase = 'm37-B'; L.cp = 'cart';
    if (first) { au().fade('hum', 0.04, 2); await boot(L, api, 1000); }
    L.canMove = false;
    await L.cine(async () => {
      mike.walkTo(ER.x0 + 1.4, -0.6, 0.8); await L.wait(0.8); mike.faceYaw(-Math.PI / 2);
      await L.shot({ pos: V(ER.x0 + 0.8, 0.9, -2.2), look: V(ER.x0 + 0.5, 0.6, 0), mm: 32, dur: 1.4, ap: 0.15 });
    });
    // 玩家控制平车（W 前进 · S 后退 · E 停稳）
    W.cartOn = true; L.canMove = false; L.camMode = 'custom';
    L.customCam = (dt, camera) => { const [p] = at(W.cartK); const ud = p.x > UD / 2; camera.position.set(p.x + (ud ? -2.4 : 2.6), 2.0, p.z + (ud ? -2.2 : 1.8)); camera.lookAt(p.x, 0.5, p.z); camera.fov = 45; camera.updateProjectionMatrix(); };
    L.objective('把平车送过门，停在北看台下朝上层敞开的台口<br><small>W 送 · S 收绳 · 到台口按 E 停稳</small>');
    await L.until(() => W.cartStop);
    W.cartOn = false;
    await L.cine(async () => {
      // 平车停稳后，预先挂载的训练包裂开一角，露出废弃血包
      const p = S.baitCart.position;
      await L.shot({ pos: V(p.x + 0.9, 0.9, p.z - 0.9), look: V(p.x, 0.4, p.z), mm: 50, dur: 0.1, ap: 0.6 });
      au().ev.tear && au().ev.tear(0.5); S.bloodPack.visible = true; await L.wait(1.0);
      await L.shot({ pos: V(p.x - 3, 4.2, p.z - 5), look: V(p.x, 0.6, p.z), mm: 30, dur: 1.4, ap: 0.1 });
    });
    L.cp = 'lamps';
  }
  // ---------------------------------------------------------------- 37C【可玩】三段灯的朝向；两短一长；远处的碰撞
  async function beatLamps(first) {
    L.phase = 'm37-C'; L.cp = 'lamps';
    if (first) { au().fade('hum', 0.04, 2); await boot(L, api, 1000); }
    handsFree(L);
    const TO = ['现实出口', '门线', '下层折返点'];
    L.objective('把三段灯依次拨向：现实出口 → 门线 → 下层折返点');
    S.lampsG.forEach((l, i) => L.addInteract({ pos: () => l.m.position.clone(), r: 1.4, cone: 1.3, label: () => `拨灯：${TO[i]}`, on: () => W.lampN === i, use: () => { W.lampN++; au().ev.lockClick(); l.m.material.emissiveIntensity = 4; L.toast(`第 ${i + 1} 段 → ${TO[i]}`); if (i === 1) { hopper.play('knock'); au().ev.knock(0.5); L.toast('霍普在门边看到亮面，拍了一下框梁'); } } }));
    await L.until(() => W.lampN >= 3);
    L.clearInteract(); L.canMove = false; L.objective('');
    await L.cine(async () => {
      // 乔伊斯按约定的节拍向里敲两短一长，仍没有回应
      joyce.faceYaw(-Math.PI / 2); W.jPt.set(ER.x0 + 0.2, 1.2, -0.95); await L.tween(0.4, k => { W.jR = k; });
      await L.shot({ pos: () => joyce.head(V()).add(V(0.7, 0.0, -0.6)), look: V(ER.x0, 1.2, -0.9), mm: 40, dur: 0.1, ap: 0.4 });
      for (const s of ['S', 'S', 'L']) { au().ev.knock(s === 'L' ? 0.8 : 0.45); K.beat(s === 'L' ? '—' : '·', 0.6); await L.wait(s === 'L' ? 0.8 : 0.35); }
      await L.wait(1.2); await L.tween(0.3, k => { W.jR = 1 - k; });
      // 远处第二次碰撞指向北看台；B 层的爪影离开，血包所在的方向重新有低鸣
      au().ev.thud(); L.shake = 0.06; await L.wait(0.6); au().ev.thud(); L.shake = 0.1;
      await L.shot({ pos: V(UD + 12, 1.6, -14.2), look: () => MON.position.clone().add(V(0, 1.2, 0)), mm: 35, dur: 0.1, ap: 0.2 });
      await L.tween(1.6, k => { MON.position.set(lerp(UD + 13, UD + 10, k), 0, lerp(-19, -11, k)); MON.rotation.y = Math.PI; });
      MON.visible = false; au().ev.breath && au().ev.breath(0.6);
    });
    W.knocked = true;
    L.toast('▸ 检查点 · 出发前');
    L.cp = 'go';
  }
  // ---------------------------------------------------------------- 37D【演出 11 秒】门线以上的小摇臂
  async function beatGo(first) {
    L.phase = 'm37-D'; L.cp = 'go';
    if (first) { au().fade('hum', 0.04, 2); await boot(L, api, 1000); }
    L.canMove = false;
    await L.cine(async () => {
      // 麦克把手抬到乔伊斯能看到的位置，压低声音
      mike.face(joyce.pos.x, joyce.pos.z); W.mPt.copy(mike.head(V())).add(V(0.1, 0.25, 0.15)); await L.tween(0.4, k => { W.mR = k; });
      await L.shot({ pos: () => mike.head(V()).add(V(0.6, 0.0, 0.7)), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '它上楼了。下层刚空出来。');
      await L.tween(0.3, k => { W.mR = 1 - k; });
      // 乔伊斯只对下层开灯
      S.lampsG.forEach((l, i) => { l.m.material.emissiveIntensity = i === 2 ? 4 : 0.4; l.f.I = i === 2 ? 1.4 : 0.1; }); au().ev.lockClick();
      // 门线以上的小摇臂：霍普先通行，十一随他跨线；乔纳森推重装备车从另一边过门
      await L.shot({ pos: V(ER.x0 + 1.8, 2.6, 1.4), pos2: V(ER.x0 + 1.4, 2.2, 1.0), look: V(ER.x0, 0.8, 0), mm: 26, dur: 3.2, ap: 0.08 });
      hopper.walkTo(ER.x0 + 0.1, 0.2, 1.2).then(() => { hopper.show(false); }).catch(() => {}); await L.wait(1.2);
      eleven.walkTo(ER.x0 + 0.1, -0.2, 1.2).then(() => { eleven.show(false); }).catch(() => {}); await L.wait(1.0);
      jon.walkTo(ER.x0 + 1.2, 0.5, 1.2); S.heavyCart.position.set(ER.x0 + 2.0, 0, 0.6);
      await L.tween(1.8, k => { S.heavyCart.position.x = lerp(ER.x0 + 2.0, ER.x0 - 0.6, k); jon.place(S.heavyCart.position.x + 1.1, 0.6); });
      // 镜头看清人员和车的轮子都越过红边，再在十一肩后落稳（颠倒侧）
      S.heavyCart.visible = false; jon.show(false);
      eleven.show(true); eleven.place(UD + ER.x0 + 1.2, -0.2, Math.PI / 2);
      await L.shot({ pos: () => eleven.head(V()).add(V(-0.45, 0.1, -0.9)), look: () => eleven.head(V()).add(V(1.4, -0.2, 0.4)), mm: 30, dur: 2.0, ap: 0.1 });
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    // 平车：W 送 / S 收；过了台口会顺着短坡滑下去 → 牵引绳自动收回到短坡
    if (W.cartOn && !L.inCine) {
      const d = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
      W.cartK = clamp(W.cartK + d * dt * 0.06, 0, 1.06);
      if (W.cartK > 1.0 && !W.said.over) { W.said.over = true; au().ev.drag(); L.hintFlash('走偏了 — 牵引绳收回到短坡', 2); }
      if (W.said.over) { W.cartK = Math.max(0.86, W.cartK - dt * 0.3); if (W.cartK <= 0.87) W.said.over = false; }
      const [p, y] = at(Math.min(1, W.cartK)); S.baitCart.position.copy(p); S.baitCart.rotation.y = y;
      if (d && Math.random() < dt * 4) au().ev.cartRoll && au().ev.cartRoll(0.25);
      if (W.cartStopGo) { W.cartStopGo = false; if (Math.abs(W.cartK - 1) < 0.03) { W.cartStop = true; au().ev.thud(); } else L.hintFlash(W.cartK < 0.97 ? '还没到台口' : '过头了 — 收一点', 1.4); }
      K.meter('平车 · 离台口', W.cartK, false);
    } else if (L.phase !== 'm37-B') K.meter(null);
    if (S.rings[0].visible) S.rings.forEach(r => { r.material.emissiveIntensity = 2.2 + Math.sin(L.t * 3) * 0.4; });
    if (W.mR > 0.01) reach(mike, MR, W.mPt, W.mR, 'r');
    if (W.jR > 0.01) reach(joyce, JR, W.jPt, W.jR, 'r');
    if (MON.visible) { const U = MON.userData; U.t += dt; U.body.position.y = 1.25 + Math.sin(U.t * 2) * 0.02; }
    K.postAnim();
  }

  L.start(api.from || 'power');
  return L;
}

// =====================================================================
//  m38 · 把他带回来（十一 → 霍普 → 乔纳森）22:05 颠倒侧体育馆
// =====================================================================
function levelM38(api) {
  const G = SP.gym, ER = G.er;
  const CPS = ['board', 'grille', 'will', 'carry', 'rpg', 'exit'];
  const DOOR = V(UD + 10, 0, -8), BRANCH = V(UD + 10, 0, -6.4);
  let L, K, R;
  const W = { said: {}, boardOff: false, gy: 2.5, locked: false, found: false, crouchGo: false, answered: false, carry: null, round: 0, ammo: 0, reload: 0, rockets: [], monHit: 0, tarpGo: false, rpgOn: false, mPhase: 'off', hR: 0, hPt: V(), wR: 0, wPt: V() };
  const cfg = baseCfg('m38', CPS, {
    expoIn: 1.6, camIn: 2.2, camOut: 3.2, torchI: 28, walkSpeed: 1.4, runSpeed: 3.6,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onKey: e => { if (R.on && e.code === 'KeyE') { if (!e.repeat) R.key(true); return true; } if (W.rpgOn && e.code === 'KeyR' && !e.repeat) { reloadRpg(); return true; } return false; },
    onMouse: e => { if (W.rpgOn && L.canMove) { if (e.button === 0) { fireRpg(); return true; } if (e.button === 2) { L.aimLock = true; return true; } } return K.onMouse(e); },
    onMouseUp: e => { if (e.button === 2) L.aimLock = false; return K.onMouseUp(e); },
    debug: () => ({ W: { boardOff: W.boardOff, gy: +W.gy.toFixed(2), locked: W.locked, found: W.found, answered: W.answered, carry: W.carry, round: W.round, ammo: W.ammo, mPhase: W.mPhase }, mon: MON.position.toArray().map(v => +v.toFixed(1)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, { strainRate: 1 / 3.0, chargeT: 0.9 });
  R = rhythm(L, K); L.__R = R;
  cfg.run = chain(L, K, api, CPS, [beatBoard, beatGrille, beatWill, beatCarry, beatRpg, beatExit], 'm39', 'm38');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  addEventListener('keyup', e => { if (L.active && R.on && e.code === 'KeyE') R.key(false); });
  const { state } = api, S = L.S, au = L.au, cam = api.camera, TK = K.tk;
  const eleven = L.actor('eleven', { player: true, name: '十一' }), _coat = makeCoat(eleven).wear();
  const hopper = L.actor('eric', { name: '霍普' }), jon = jonathan(L), will = willActor(L), joyce = L.actor('carla', { name: '乔伊斯' });
  tint(joyce, 0.95, 0xd8c8b8);
  L.setPlayer(eleven); L.speakers = { '十一': eleven, '霍普': hopper, '乔纳森': jon, '威尔': will, '乔伊斯': joyce };
  const HR = armRig(hopper, 'r'), WR = armRig(will, 'r'), HL38 = armRig(hopper, 'l');
  const blood = noseBlood(eleven);
  const mark = makeMarker(L);
  const MON = S.monster, MU = MON.userData;
  // 左肩在地窖留下的灼迹
  const burn = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: 0x3a1a08, emissive: 0xff6020, emissiveIntensity: 1.2, roughness: 0.6 })); burn.scale.set(1, 0.6, 0.6); burn.position.set(0, -0.05, 0.04); MU.arms[0].sh.add(burn);
  const rocketM = new THREE.MeshStandardMaterial({ color: 0x3a3a30, emissive: 0xffa040, emissiveIntensity: 2 });
  const boom = { pos: V(0, -50, 0), color: 0xffa040, I: 0, power: 1, r: 0.06, lensE: 0 }; S.fixtures.push(boom);
  K.tkTarget({ range: 7, cone: 0.22, on: () => L.phase === 'm38-A' && !W.boardOff, point: o => S.board.getWorldPosition(o).add(V(0, 1.0, 0)), onPush: c => { if (c < 0.35) { L.hintFlash('边板太沉 — 多蓄一会儿再推', 1.8); return; } pushBoard(); } });
  K.tkTarget({ range: 7, cone: 0.25, on: () => L.phase === 'm38-B' && !W.locked, point: o => o.set(UD + 10, W.gy + 1.2, -6.9), strainAlways: true, strainK: 0.9,
    onHold: (dt, c) => { W.gy = Math.max(0, W.gy - dt * (0.25 + c * 0.55)); if (W.gy <= 0.02 && !W.locked) { W.locked = true; au().ev.clang(1); au().ev.lockClick(); L.shake = 0.08; } },
    onRelease: (c, forced) => { if (!W.locked && forced) { W.gy = Math.min(2.5, W.gy + 0.4); } } });
  K.person(hopper, { name: '霍普', key: true, why: '念力用在了霍普身上 — 他要去下层带威尔', on: () => hopper.vis && L.phase === 'm38-A' });
  const near = (a, p) => Math.hypot(a.pos.x - p.x, a.pos.z - p.z);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null); R.on = false; K.extraStrain = 0;
    for (const a of [eleven, hopper, jon, will, joyce]) { a.release(); a.show(true); a.yOff = 0; a.want = null; a.overlay(null); }
    W.said = {}; W.hR = W.wR = 0; W.crouchGo = false; W.tarpGo = false; W.rpgOn = false; W.rockets.forEach(r => L.scene.remove(r.m)); W.rockets = []; W.reload = 0;
    L.torchAllowed = false; L.torchOn = false; TK.allowed = at <= 1;
    W.boardOff = at > 0; S.board.position.set(UD + 10 + (W.boardOff ? 2.2 : 0), 0, -7.4); S.board.rotation.z = W.boardOff ? 1.4 : 0.5;
    W.locked = at > 1; W.gy = W.locked ? 0 : 2.5; S.grilleG.position.y = W.gy;
    W.found = at > 2; W.answered = at > 2; W.carry = at > 3 ? 'walk' : null;
    S.baitCart.position.set(UD - 6, 0, 7.4); S.baitCart.rotation.set(0, 0, at > 0 ? 1.4 : 0); S.bloodPack.visible = true;
    S.floorLamps.forEach(f => { f.I = W.locked ? 1.0 : 0.1; });
    S.heavyCart.visible = at >= 4; S.heavyCart.position.set(UD - 6, 0, -4.2); S.tarp.visible = at < 4 || !W.rpgUncovered;
    MON.visible = true; MON.scale.setScalar(1); W.mPhase = 'off';
    joyce.place(ER.x0 + 1.4, 0, -Math.PI / 2);
    will.place(G.will[0], G.will[1], -Math.PI / 2); will.hold('slump', { instant: true, loop: true });
    if (at <= 1) {
      eleven.place(UD - 11, 3.0, Math.PI / 2 + 0.5); hopper.place(UD - 11.6, 2.2, Math.PI / 2 + 0.4); jon.show(false);
      MON.position.set(UD - 6, 1.5, 9.8); MON.rotation.y = Math.PI;
      if (at === 1) { eleven.place(UD + 8.4, -4.6, Math.PI / 2 + 0.8); hopper.show(false); MON.position.set(UD + 10, 0, -5.6); MON.rotation.y = Math.PI; W.mPhase = 'grille'; }
      L.setPlayer(eleven); state.yaw = at === 1 ? -0.6 : -Math.PI / 2 - 0.3; state.pitch = -0.08;
    } else if (at <= 3) {
      L.setPlayer(hopper); L.torchAllowed = true; L.torchOn = true; hopper.overlay('flashlight');
      eleven.place(UD + 8.4, -4.6, Math.PI / 2 + 0.8); jon.show(false);
      MON.position.set(UD + 10, 0, -5.6); W.mPhase = 'grille';
      if (at === 2) { hopper.place(UD + 10, -11.2, Math.PI); state.yaw = 0; }
      else { hopper.place(G.will[0] - 1.2, G.will[1] + 1.0, 0); will.release(); will.place(G.will[0] - 1.6, G.will[1] + 1.2, 0); state.yaw = Math.PI; }
      state.pitch = -0.1;
    } else {
      L.setPlayer(jon); jon.place(UD - 6.4, -3.0, Math.PI / 2); state.yaw = -Math.PI / 2; state.pitch = -0.05;
      eleven.place(UD + 8.4, -4.6, Math.PI / 2 + 0.8); hopper.place(UD + 10, -12.6, 0); will.release(); will.place(UD + 9.5, -12.8, 0);
      MON.position.set(UD + 2, 0, 9.0); W.mPhase = 'off';
      W.round = 0; W.ammo = 0;
      if (at === 5) { MON.visible = false; S.tarp.visible = false; }
    }
    L.dynSolids = () => (W.gy < 1.0 ? [[UD + 8.8, -7.0, UD + 11.2, -6.8]] : []).concat(!W.boardOff ? [[UD + 9.0, -7.8, UD + 11.0, -7.0]] : []);
  }
  // ---------------------------------------------------------------- 38A【可玩·十一】颠倒侧肩后，灯条在左、北看台在右：推开看台边板
  async function beatBoard(first) {
    L.phase = 'm38-A'; L.cp = 'board';
    if (first) { au().fade('wind', 0.18, 2); await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('终局', '把他带回来', '颠倒侧 · 体育馆 · 11 月 9 日 22:05');
      // 十一冲进通道；怪物在上层撞翻装着血包的平车
      await L.shot({ pos: V(UD - 12.6, 1.4, 1.2), look: V(UD - 6, 1.6, 8.6), mm: 28, dur: 1.6, ap: 0.1 });
      L.cardOff();
      au().ev.clang(1); L.shake = 0.1; await L.tween(0.4, k => { S.baitCart.rotation.z = 1.4 * k; });
      // 又听见下层铁板响，转向扑下；左肩的灼迹从灰尘里闪过
      au().ev.thud(); await L.wait(0.4);
      await L.shot({ pos: V(UD - 3.6, 2.6, 6.2), look: () => MON.position.clone().add(V(0, 1.7, 0)), mm: 45, dur: 0.1, ap: 0.3, subject: MON });
      await L.tween(0.4, k => { MON.rotation.y = lerp(Math.PI, Math.PI + 0.9, k); });
      burn.material.emissiveIntensity = 3; await L.wait(0.3); burn.material.emissiveIntensity = 1.2;
      await L.tween(0.7, k => { MON.position.set(lerp(UD - 6, UD - 2, k), lerp(1.5, 0, k * k), lerp(9.8, 6.5, k)); });
      au().ev.thud(); L.shake = 0.08;
      // 断裂的看台边板压住低处通路
      await L.shot({ pos: V(UD + 7.6, 1.4, -4.6), look: V(UD + 10, 0.8, -7.6), mm: 35, dur: 1.4, ap: 0.2 });
    });
    MON.position.set(UD + 2, 0, 4); W.mPhase = 'prowl';
    handsFree(L); TK.allowed = true; state.yaw = -0.4;
    L.objective('把压住下层门的看台边板推开<br><small>准星对准边板 · 按住左键蓄力 · 松开推出去</small>');
    await L.until(() => W.boardOff);
    L.canMove = false; L.objective('');
    await L.cine(async () => {
      await L.shot({ pos: () => eleven.head(V()).add(V(0.5, 0.05, 0.7)), look: head(eleven), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('十一', '走这边！');
      // 霍普沿左侧灯线进入下层
      hopper.walkPath([[UD + 9.6, -6.0], [UD + 10, -9.0]], 1.8).then(() => hopper.show(false)).catch(() => {});
      await L.shot({ pos: V(UD + 7.0, 1.5, -3.2), look: V(UD + 10, 1.0, -8), mm: 32, dur: 2.0, ap: 0.12 });
      // 怪物转过肩头，撞上两人预留的格栅
      MON.position.set(UD + 6, 0, -2.5); W.mPhase = 'charge';
      await L.tween(0.8, k => { MON.position.set(lerp(UD + 6, UD + 10, k), 0, lerp(-2.5, -5.6, k)); MON.rotation.y = Math.atan2(4, -3.1); });
      au().ev.clang(1.2); L.shake = 0.14; W.mPhase = 'grille';
    });
    L.cp = 'grille';
  }
  function pushBoard() {
    W.boardOff = true; au().ev.drag(); L.shake = 0.05;
    L.tween(0.7, k => { S.board.position.x = UD + 10 + 2.2 * ease(k); S.board.rotation.z = lerp(0.5, 1.4, k); }).then(() => { au().ev.thud(); }).catch(() => {});
  }
  // ---------------------------------------------------------------- 38B【混合·十一】紧肩视野：锁定格栅的活动闩，持续念力送进地槽
  async function beatGrille(first) {
    L.phase = 'm38-B'; L.cp = 'grille';
    if (first) { au().fade('wind', 0.18, 2); await boot(L, api, 1000); }
    handsFree(L); TK.allowed = true;
    L.objective('用念力把格栅送进地槽<br><small>锁定格栅 · 一直按住左键 · 怪物在往上掀 — 撑住</small>');
    W.mPhase = 'grille';
    await L.until(() => {
      if (!TK.holding && !W.locked) W.gy = Math.min(2.5, W.gy + (1 / 60) * 0.55);
      if (W.gy >= 2.5 && !W.locked && W.said.started) K.fail('怪物掀开了格栅 — 一直撑住，把它送进地槽', 'grille');
      if (W.gy < 2.3) W.said.started = true;
      return W.locked && !TK.holding;
    });
    L.canMove = false; L.objective(''); K.meter(null);
    await L.cine(async () => {
      // 格栅的锁舌从画面底部入位，怪物被挡在北看台一侧
      await L.shot({ pos: V(UD + 9.0, 0.4, -5.6), look: V(UD + 10, 0.1, -6.9), mm: 50, dur: 1.2, ap: 0.5 });
      blood.material.opacity = 0.9;
      // 松手后十一眨眼两次，注意到朝霍普方向的地面灯恢复常亮
      await L.shot({ pos: () => eleven.head(V()).add(V(0.35, 0.0, 0.5)), look: head(eleven), mm: 55, dur: 1.2, ap: 0.6 });
      S.floorLamps.forEach(f => { f.I = 1.0; }); au().ev.lockClick();
      await L.say('十一', '我能挡一会儿。你把他带来。');
    });
    L.cp = 'will';
  }
  // ---------------------------------------------------------------- 38C【可玩·霍普】B 层低肩：找到威尔；两短一长
  async function beatWill(first) {
    L.phase = 'm38-C'; L.cp = 'will';
    stage('will');
    if (first) await boot(L, api, 1000);
    handsFree(L);
    L.objective('在 B 层找到威尔<br><small>校徽柱、器材表、磨损的暖风格栅 — 和十一看见的一样 · F 手电</small>');
    await L.until(() => near(hopper, V(G.will[0] - 0.6, 0, G.will[1] + 0.6)) < 2.6);
    L.canMove = false;
    await L.cine(async () => {
      // 他听见沉重鞋声，身体先往更深处缩
      will.release(); will.play('fear'); will.place(G.will[0], G.will[1] - 0.2);
      await L.shot({ pos: () => hopper.head(V()).add(V(0.4, 0.0, 0.5)), look: () => will.head(V()), mm: 40, dur: 1.4, ap: 0.3 });
    });
    handsFree(L);
    L.objective('蹲下，把手电转向自己');
    L.addInteract({ pos: () => will.head(V()), r: 2.6, cone: 1.4, label: '蹲下，手电转向自己', use: () => { W.crouchGo = true; } });
    await L.until(() => W.crouchGo);
    L.clearInteract(); L.canMove = false;
    hopper.hold('search', { loop: true }); hopper.overlay(null); L.torchOn = false;
    L.objective('敲两短一长<br><small>麦克教的呼唤 · E 短按两下，第三下按住久一点</small>');
    R.start();
    await L.until(() => R.ok);
    L.objective('');
    await L.cine(async () => {
      // 威尔敲出回应，从隔板后伸手
      await L.wait(0.6); for (const s of ['S', 'S', 'L']) { au().ev.knock(s === 'L' ? 0.6 : 0.35); K.beat(s === 'L' ? '—' : '·', 0.6); await L.wait(s === 'L' ? 0.8 : 0.35); }
      W.wPt.copy(hopper.pos).lerp(will.pos, 0.6).add(V(0, 0.6, 0)); await L.tween(0.6, k => { W.wR = k; });
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.5, 0.0, 0.6)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '我是霍普。外面灯开着，你妈妈在那儿。');
      // 威尔用已经空瘪的水壶轻抵他手背，随后把另一只手交给他
      W.hPt.copy(W.wPt); await L.tween(0.5, k => { W.hR = k; }); au().ev.tap(0.2);
      await L.shot({ pos: () => W.wPt.clone().add(V(0.4, 0.2, 0.4)), look: () => W.wPt.clone(), mm: 65, dur: 1.6, ap: 0.8, focus: 0.55 });
    });
    W.found = true; W.answered = true;
    L.toast('▸ 找到威尔了');
    L.cp = 'carry';
  }
  // ---------------------------------------------------------------- 38D【混合·霍普】人腰高度跟拍：架肩快走 / 短抱；拐弯处红灯
  async function beatCarry(first) {
    L.phase = 'm38-D'; L.cp = 'carry';
    if (first) await boot(L, api, 1000);
    hopper.release(); will.release(); W.hR = W.wR = 0;
    if (!W.carry) await carryPanel();
    handsFree(L); L.torchOn = true; hopper.overlay('flashlight');
    L.objective('带威尔回到下层门口<br><small>' + (W.carry === 'shoulder' ? '架着肩快走' : '低门槛前抱他过去') + '</small>');
    mark(V(UD + 10, 1.2, -12.4));
    await L.until(() => hopper.pos.z > -12.8 && Math.abs(hopper.pos.x - (UD + 10)) < 1.2);
    mark(null); L.canMove = false; L.objective('');
    await L.cine(async () => {
      // 通道拐弯处红灯亮起，球场另一边传来格栅被掀开的声音
      S.bLamp.color = 0xff3018; S.bLamp.I = 1.6; au().ev.clang(1.0); L.shake = 0.06;
      hopper.face(UD + 9.2, -12.0); will.walkTo(UD + 9.4, -12.6, 0.8);
      await L.shot({ pos: V(UD + 10.6, 1.0, -13.6), look: () => will.head(V()).lerp(hopper.head(V()), 0.5), mm: 35, dur: 1.4, ap: 0.2 });
      hopper.play('radio'); au().ev.radio();
      await L.say('霍普（电台）', '找到他了。我们在下层。');
      L.showSub('', '乔纳森应了一声。'); await L.wait(1.4); L.hideSub(); au().ev.radioEnd();
      // 镜头沿通往上层的一条灯线抬升，转出狭廊
      await L.shot({ pos: V(UD + 10, 1.2, -11.0), pos2: V(UD + 10, 3.6, -6.0), look: V(UD + 10, 1.0, -8.0), look2: V(UD, 1.4, 0), mm: 30, dur: 2.2, ap: 0.1 });
    });
    L.cp = 'rpg';
  }
  function carryPanel() {
    const { box, close } = K.panel(`<h3>威尔膝盖发软</h3><p>他起初想自己迈步。</p><div class="row"><button data-k="shoulder">架肩快走</button><button data-k="lift">在低门槛前短抱</button></div>`);
    let res; const done = new Promise(r => { res = r; });
    box.querySelectorAll('button').forEach(b => { b.onclick = () => { W.carry = b.dataset.k; au().ev.tap(0.3); close(); res(); }; });
    L.carryApi = { pick: k => box.querySelector(`button[data-k="${k}"]`).onclick() };
    return done;
  }
  // ---------------------------------------------------------------- 38E【可玩·乔纳森】球场宽角：三轮重火力
  async function beatRpg(first) {
    L.phase = 'm38-E'; L.cp = 'rpg';
    stage('rpg');
    if (first) await boot(L, api, 1000);
    handsFree(L);
    L.objective('揭开搬运车的盖布');
    mark(V(UD - 6, 1.4, -4.2));
    L.addInteract({ pos: V(UD - 6, 1.0, -4.2), r: 1.6, cone: 1.3, label: '揭开盖布', use: () => { W.tarpGo = true; } });
    await L.until(() => W.tarpGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      jon.face(UD - 6, -4.2); jon.play('pickup'); await L.wait(0.5); au().ev.drag(); S.tarp.visible = false; W.rpgUncovered = true;
      await L.shot({ pos: V(UD - 5.2, 1.4, -3.2), look: V(UD - 6, 0.8, -4.2), mm: 45, dur: 1.2, ap: 0.5 });
      // 怪物拖着破掉的格栅扑向通往下层的岔口
      MON.visible = true; MON.position.set(UD + 4, 0, 6); W.mPhase = 'off';
      await L.shot({ pos: V(UD - 6.6, 1.8, -2.6), look: () => MON.position.clone().add(V(0, 1.4, 0)), mm: 30, dur: 1.2, ap: 0.1 });
    });
    W.rpgOn = true; handsFree(L); hopper.show(false); will.show(false);
    for (let r = 1; r <= 3; r++) {
      W.round = r; W.ammo = 3; W.monHit = 0;
      const start = r === 1 ? V(UD + 4, 0, 6) : r === 2 ? V(UD + 13.4, 0, 5.2) : V(UD + 2, 0, 8.4);
      MON.visible = true; MON.position.copy(start); W.mPhase = r === 1 ? 'branch' : 'jon';
      L.objective(`第 ${r} 轮 · ${['把它从岔口赶回球场', '它从计分板后面绕出来了 — 迎上去', '把它打退进看台的阴影'][r - 1]}<br><small>右键瞄准 · 左键发射 · R 装填（每轮三发）</small>`);
      await L.until(() => W.monHit > 0);
      W.mPhase = 'hurt'; au().ev.thud(); L.shake = 0.2;
      const back = r === 1 ? V(UD + 2, 0, 1) : r === 2 ? V(UD + 8, 0, 6) : V(UD + 2, 0, 11.2);
      await L.tween(1.0, k => { MON.position.lerp(back, k * 0.4); MON.rotation.z = Math.sin(k * Math.PI) * 0.3; });
      MON.rotation.z = 0;
      if (r === 3) { await L.tween(1.0, k => { MON.scale.setScalar(1 - 0.2 * k); }); MON.visible = false; }
      L.toast(`第 ${r} 轮 · ${['冲击把它从岔口赶回了球场', '它被轰退，撞翻了计分台', '它退进看台阴影，一时追不了了'][r - 1]}`);
      await L.wait(r === 3 ? 0.4 : 1.6);
    }
    W.rpgOn = false; L.aimLock = false; jon.overlay(null); L.objective('');
    await L.cine(async () => {
      await L.shot({ pos: () => jon.head(V()).add(V(0.6, 0.0, 0.8)), look: head(jon), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('乔纳森（确认下层已能通过）', '现在过去！');
    });
    L.cp = 'exit';
  }
  function reloadRpg() { if (W.reload > 0) return; W.reload = 2.4; au().ev.keys(0.5); L.toast('装填'); }
  function fireRpg() {
    if (W.reload > 0 || W.ammo <= 0) { if (W.ammo <= 0) L.hintFlash('这一轮的弹药打完了 — 等它扑近再打', 1.4); return; }
    W.ammo--; W.reload = 1.6;
    const o = cam.position.clone(), d = cam.getWorldDirection(V());
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 8), rocketM); m.quaternion.setFromUnitVectors(V(0, 1, 0), d); m.position.copy(jon.head(V()).add(V(0.15, -0.1, 0)).addScaledVector(d, 0.6)); L.scene.add(m);
    W.rockets.push({ m, v: d.multiplyScalar(26), t: 0 });
    au().ev.static_(1); au().ev.thud(); L.shake = Math.max(L.shake, 0.08);
  }
  // ---------------------------------------------------------------- 38F【混合·乔纳森】球场中景转远处的出口平移：回到门线
  async function beatExit(first) {
    L.phase = 'm38-F'; L.cp = 'exit';
    if (first) await boot(L, api, 1000);
    L.canMove = false; MON.visible = false;
    await L.cine(async () => {
      // 乔纳森把用过的重火力留在颠倒侧阵地，从侧走廊折回出口
      jon.walkTo(UD - 12.6, 4.0, 1.8);
      await L.shot({ pos: V(UD - 2, 2.2, -4), pos2: V(UD - 6, 2.0, -1), look: V(UD - 10, 1.2, 3.0), mm: 30, dur: 2.4, ap: 0.1 });
      // 切一次下层：霍普和威尔听到几声闷响，脚边灯线已经恢复
      hopper.show(true); will.show(true); hopper.place(UD + 10, -12.4, 0); will.place(UD + 9.5, -12.6, 0);
      au().ev.thud(); await L.wait(0.3); au().ev.thud();
      await L.shot({ pos: V(UD + 10.6, 0.8, -13.8), look: () => will.head(V()), mm: 40, dur: 1.4, ap: 0.3 });
      // 霍普把威尔抱到红边内侧
      hopper.place(UD + ER.x0 + 0.9, 0.2, -Math.PI / 2); will.place(UD + ER.x0 + 0.7, -0.3, -Math.PI / 2);
      await L.shot({ pos: V(UD + ER.x0 + 2.6, 1.3, 1.4), look: V(UD + ER.x0 + 0.1, 1.1, 0), mm: 35, dur: 1.2, ap: 0.2 });
      // 门外乔伊斯用灯照在自己脚下
      await L.shot({ pos: V(ER.x0 + 2.8, 1.0, 1.2), look: () => joyce.pos.clone().add(V(0, 0.3, 0)), mm: 40, dur: 1.4, ap: 0.3 });
      await L.shot({ pos: () => will.head(V()).add(V(0.5, 0.0, 0.5)), look: head(will), mm: 55, dur: 0.1, ap: 0.6 });
      await L.say('威尔（很轻）', '妈？');
      await L.wait(0.8);
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  function update(dt) {
    S.update(dt, cam.position);
    mark.update(dt);
    S.grilleG.position.y = W.gy;
    if (L.phase === 'm38-B') { K.meter('格栅', 1 - W.gy / 2.5, W.gy > 1.6); K.extraStrain = Math.max(K.extraStrain || 0, 0); }
    // 怪物：呼吸、在格栅前掀、在球场里扑
    const U = MU; U.t += dt; U.body.position.y = 1.25 + Math.sin(U.t * 2) * 0.02;
    if (W.mPhase === 'grille' && MON.visible) { MON.position.set(UD + 10 + Math.sin(U.t * 3) * 0.2, 0, -5.9); MON.rotation.y = Math.PI; U.arms.forEach((a, i) => { a.fore.rotation.x = -1.1 + Math.sin(U.t * 9 + i) * 0.4; }); if (L.phase === 'm38-B' && Math.random() < dt * 1.5) { au().ev.clang(0.5); L.shake = Math.max(L.shake, 0.04); } }
    if (W.mPhase === 'prowl') { MON.position.x += Math.sin(U.t * 0.6) * dt * 0.6; }
    if ((W.mPhase === 'branch' || W.mPhase === 'jon') && W.rpgOn && L.canMove && !K.failOn) {
      const tgt = W.mPhase === 'branch' ? BRANCH : jon.pos;
      const dx = tgt.x - MON.position.x, dz = tgt.z - MON.position.z, d = Math.hypot(dx, dz);
      const sp = 2.0 + W.round * 0.4; MON.position.x += dx / d * Math.min(d, dt * sp); MON.position.z += dz / d * Math.min(d, dt * sp); MON.rotation.y = Math.atan2(dx, dz);
      U.arms.forEach((a, i) => { a.fore.rotation.x = -0.6 + Math.sin(U.t * 7 + i) * 0.5; });
      if (W.mPhase === 'branch' && d < 1.2) K.fail('怪物扑进了通往下层的岔口 — 先用火力把它赶回球场', 'rpg');
      if (W.mPhase === 'jon' && d < 1.5) K.fail('怪物扑倒了乔纳森 — 等它进射程就打', 'rpg');
      if (Math.random() < dt * 0.8) au().ev.breath && au().ev.breath(0.5);
    }
    // 火箭弹
    if (W.reload > 0) W.reload -= dt;
    for (let i = W.rockets.length - 1; i >= 0; i--) {
      const r = W.rockets[i]; r.t += dt; r.m.position.addScaledVector(r.v, dt);
      const c = MON.position.clone().add(V(0, 1.3, 0));
      const hitM = MON.visible && r.m.position.distanceTo(c) < 1.3;
      const hitWall = r.t > 2.5 || r.m.position.y < 0.05;
      if (hitM || hitWall) { boom.pos.copy(r.m.position); boom.I = 30; au().ev.thud(); au().ev.clang(0.8); L.shake = Math.max(L.shake, hitM ? 0.25 : 0.1); L.scene.remove(r.m); W.rockets.splice(i, 1); if (hitM && (W.mPhase === 'branch' || W.mPhase === 'jon')) W.monHit++; }
    }
    boom.I *= Math.max(0, 1 - dt * 6);
    if (W.rpgOn) { jon.overlay(L.aimLock ? 'aim_pistol' : null); L.hint(`RPG · ${W.ammo} 发` + (W.reload > 0 ? ' · 装填中' : '')); } else if (L.phase === 'm38-E') L.hint('');
    // 跟着霍普的威尔
    if ((L.phase === 'm38-D') && L.canMove && !will.want) { const d = Math.hypot(hopper.pos.x - will.pos.x, hopper.pos.z - will.pos.z); if (d > 0.9) goto(L, will, hopper.pos.x - 0.45, hopper.pos.z - 0.35, W.carry === 'shoulder' ? 1.3 : 0.9); }
    if (L.phase === 'm38-D' && L.canMove) { W.hPt.copy(will.pos).add(V(0, 1.15, 0)); reach(hopper, HL38, W.hPt, 0.8, 'l'); }
    if (W.hR > 0.01) reach(hopper, HR, W.hPt, W.hR, 'r');
    if (W.wR > 0.01) reach(will, WR, W.wPt, W.wR, 'r');
    K.postAnim();
  }

  L.start(api.from || 'board');
  return L;
}

// =====================================================================
//  m39 · 关门（霍普 → 乔纳森 → 十一）22:15
// =====================================================================
function levelM39(api) {
  const G = SP.gym, ER = G.er, LX = G.lab[0];
  const CPS = ['cross', 'jonathan', 'unlock', 'seal', 'after'];
  let L, K;
  const W = { said: {}, crossGo: false, hCross: false, wCross: false, jCross: false, jGo: false, gap: 1, sealed: false, finalCine: false, wallGo: false, vanGo: false, mR: 0, mPt: V(), thudT: 3 };
  const cfg = baseCfg('m39', CPS, {
    expoIn: 1.5, camIn: 2.3,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { hCross: W.hCross, wCross: W.wCross, jCross: W.jCross, gap: +W.gap.toFixed(3), sealed: W.sealed }, fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, { strainRate: 1 / 3.4, chargeT: 1.0 });
  cfg.run = chain(L, K, api, CPS, [beatCross, beatJon, beatUnlock, beatSeal, beatAfter], 'm40', 'm39');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au, cam = api.camera, TK = K.tk;
  const hopper = L.actor('eric', { player: true, name: '霍普' }), will = willActor(L), jon = jonathan(L), eleven = L.actor('eleven', { name: '十一' }), _coat = makeCoat(eleven).wear();
  const mike = L.actor('mike', { armDamp: 0.45, name: '麦克' }), joyce = L.actor('carla', { name: '乔伊斯' }), medic = L.actor('claudia', { name: '医护' });
  const nancy = L.actor('nancy', { name: '南希' }), tech = L.actor('claudia', { name: '控制员' }), brenner = L.actor('brenner', { name: '布伦纳' });
  tint(joyce, 0.95, 0xd8c8b8); tint(medic, 1.0, 0xe8f0f0); tint(tech, 1.0, 0xe8ece8);
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '威尔': will, '乔纳森': jon, '十一': eleven, '麦克': mike, '乔伊斯': joyce, '南希': nancy, '控制员': tech, '布伦纳': brenner };
  const MR = armRig(mike, 'r');
  const blood = noseBlood(eleven);
  const MON = S.monster;
  const mark = makeMarker(L);
  const FR = V(ER.x0, 0, 0), UFR = V(UD + ER.x0, 0, 0);
  K.tkTarget({ range: 6, cone: 0.35, on: () => L.phase === 'm39-C' && !W.sealed, point: o => o.set(UD + ER.x0 + 0.08, 1.15, 0), strainAlways: true, strainK: 0.85,
    onHold: (dt, c) => { if (W.finalCine) return; W.gap = Math.max(0, W.gap - dt * (0.05 + c * 0.09)); },
    onRelease: (c, forced) => { if (forced) { W.gap = Math.min(1.3, W.gap + 0.18); L.hintFlash('撑不住了 — 两道红边又弹开一点，缓一缓再按住', 2.2); } } });
  K.person(mike, { name: '麦克', key: true, why: '念力用在了麦克身上 — 他在门这边等你', on: () => mike.vis && L.phase === 'm39-C' });
  L.warmViews = views([[UD + ER.x0 + 2.6, 1.4, 1.4, UD + ER.x0, 1.1, 0], [ER.x0 + 2.6, 1.4, 1.4, ER.x0, 1.1, 0], [LX + 2.6, 1.8, 3.0, LX, 2.0, -3.8], [LX - 1.6, 1.4, 1.4, LX, 1.0, 0.5], [UD + ER.x0 + 1.4, 1.5, -0.6, UD + ER.x0, 1.15, 0], [0, 1.6, -6, 0, 1.2, -14]]);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null); K.extraStrain = 0;
    for (const a of [hopper, will, jon, eleven, mike, joyce, medic, nancy, tech, brenner]) { a.release(); a.show(true); a.yOff = 0; a.want = null; a.overlay(null); }
    W.said = {}; W.mR = 0; W.crossGo = false; W.jGo = false; W.wallGo = false; W.vanGo = false; W.finalCine = false;
    nancy.place(LX - 0.6, 1.4, Math.PI); tech.place(LX + 0.9, 1.3, Math.PI); brenner.place(LX - 1.0, 1.2, Math.PI);
    S.lever.rotation.x = at >= 3 ? -0.4 : 0.6; S.labRift.visible = at < 4; S.claws.forEach((c, i) => { const a = i / 8 * Math.PI * 2; c.position.set(Math.cos(a) * (at >= 3 ? 1.75 : 1.55), Math.sin(a) * (at >= 3 ? 1.75 : 1.55), 0.1); });
    S.rings.forEach(r => { r.visible = at < 4; r.scale.set(1, 1.15, 1); }); S.riftFill.forEach(f => { f.material.opacity = at < 4 ? 0.55 : 0; });
    S.backPlate.visible = true; MON.visible = false;
    joyce.place(ER.x0 + 1.6, -0.9, -Math.PI / 2); mike.place(ER.x0 + 2.2, 0.6, -Math.PI / 2); medic.place(ER.x0 + 3.4, -1.6, -Math.PI / 2);
    eleven.place(UD + ER.x0 + 1.6, -0.4, -Math.PI / 2);
    W.hCross = at >= 1; W.wCross = at >= 1; W.jCross = at >= 2; W.gap = 1; W.sealed = at >= 4;
    if (at === 0) { hopper.place(UD + ER.x0 + 1.0, 0.2, -Math.PI / 2); will.place(UD + ER.x0 + 0.8, -0.3, -Math.PI / 2); jon.place(UD - 13.6, 6.5, Math.PI); L.setPlayer(hopper); state.yaw = Math.PI / 2; }
    else if (at === 1) { hopper.show(false); will.show(false); jon.place(UD - 13.6, 6.5, Math.PI); L.setPlayer(jon); state.yaw = Math.PI / 2 + 0.6; }
    else if (at <= 3) { hopper.show(false); will.show(false); jon.place(ER.x0 + 3.4, 1.4, -Math.PI / 2); L.setPlayer(eleven); state.yaw = Math.PI / 2; }
    else { hopper.place(0, -7.0, Math.PI); will.show(false); jon.place(ER.x0 + 3.4, 1.4, -Math.PI / 2); eleven.show(false); L.setPlayer(hopper); state.yaw = 0; S.rings.forEach(r => { r.visible = false; }); }
    state.pitch = -0.08;
    TK.allowed = at === 3;
    L.dynSolids = () => [];
  }
  // 走过门框：颠倒侧门框前 → 现实侧门框后（同一道临时裂口的两面）
  async function crossFrame(actors) {
    await L.cine(async () => {
      await L.shot({ pos: V(UD + ER.x0 + 1.6, 1.2, -1.8), look: V(UD + ER.x0, 1.15, 0), mm: 32, dur: 0.1, ap: 0.2 });
      for (const a of actors) a.walkTo(UD + ER.x0 + 0.05, a.pos.z * 0.3, 1.0);
      await L.wait(1.0); au().ev.static_(0.8); L.shake = 0.05;
      L.fade(true, 200); await L.wait(0.25);
      actors.forEach((a, i) => a.place(ER.x0 + 0.4, (i ? -0.4 : 0.3), Math.PI / 2));
      L.fade(false, 300);
      await L.shot({ pos: V(ER.x0 + 2.8, 1.3, 1.6), look: V(ER.x0 + 0.4, 1.0, 0), mm: 32, dur: 0.1, ap: 0.2 });
      for (const a of actors) a.walkTo(ER.x0 + 1.6, a.pos.z, 0.9);
      await L.wait(1.4);
    });
  }
  // ---------------------------------------------------------------- 39A【可玩·霍普 → 乔纳森】红边侧面不断切，人物及门线完整可见
  async function beatCross(first) {
    L.phase = 'm39-A'; L.cp = 'cross';
    if (first) { au().fade('hum', 0.06, 2); await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('终局', '关门', '体育馆裂口两侧 · 11 月 9 日 22:15');
      await L.shot({ pos: V(UD + ER.x0 + 2.4, 1.4, 1.8), look: V(UD + ER.x0, 1.1, 0), mm: 30, dur: 2.4, ap: 0.15 });
      L.cardOff();
    });
    handsFree(L);
    L.objective('抱着威尔迈过红边');
    mark(V(UD + ER.x0 + 0.3, 1.8, 0));
    L.addInteract({ pos: V(UD + ER.x0 + 0.3, 1.1, 0), r: 1.6, cone: 1.4, label: '抱着威尔迈过红边', use: () => { W.crossGo = true; } });
    await L.until(() => W.crossGo);
    L.clearInteract(); mark(null);
    await crossFrame([hopper, will]);
    handsFree(L);
    L.objective('两人都完整进到现实侧黄线里');
    await L.until(() => hopper.pos.x > ER.x0 + 1.05 && will.pos.x > ER.x0 + 1.05);
    W.hCross = W.wCross = true; L.toast('威尔已过门 · 霍普已过门');
    L.canMove = false;
    await L.cine(async () => {
      // 麦克协助乔伊斯将威尔交给医护
      mike.walkTo(will.pos.x + 0.5, will.pos.z - 0.4, 1.0); joyce.walkTo(will.pos.x + 0.4, will.pos.z + 0.5, 1.0);
      await L.shot({ pos: V(ER.x0 + 4.0, 1.4, 1.8), look: () => will.head(V()), mm: 35, dur: 1.6, ap: 0.2 });
      will.walkTo(medic.pos.x - 0.4, medic.pos.z + 0.3, 0.8); hopper.walkTo(0, -7.6, 1.2); medic.walkTo(0.6, -7.8, 1.0);
      au().ev.radio();
      await L.say('乔伊斯（电台）', '威尔、霍普已经回来了。');
      await L.say('南希（电台）', '收到。还有乔纳森。锁环等着。');
      au().ev.radioEnd();
      await L.wait(1.4); will.show(false); hopper.show(false);
    });
    L.cp = 'jonathan';
  }
  async function beatJon(first) {
    L.phase = 'm39-A2'; L.cp = 'jonathan';
    stage('jonathan');
    if (first) { au().fade('hum', 0.06, 2); await boot(L, api, 1000); }
    // 控制切给颠倒侧撤离廊里的乔纳森
    handsFree(L);
    L.objective('跑过红边，进到现实侧黄线里');
    mark(V(UD + ER.x0 + 0.3, 1.8, 0));
    L.addInteract({ pos: V(UD + ER.x0 + 0.3, 1.1, 0), r: 1.6, cone: 1.4, label: '跑过红边', use: () => { W.jGo = true; } });
    await L.until(() => W.jGo);
    L.clearInteract(); mark(null);
    await crossFrame([jon]);
    handsFree(L);
    await L.until(() => jon.pos.x > ER.x0 + 1.05);
    W.jCross = true; L.canMove = false;
    await L.cine(async () => {
      au().ev.radio();
      await L.shot({ pos: () => joyce.head(V()).add(V(0.6, 0.0, -0.7)), look: head(joyce), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('乔伊斯', '威尔已过门，霍普已过门，乔纳森已过门。十一留在对面。');
      au().ev.radioEnd();
    });
    L.cp = 'unlock';
  }
  // ---------------------------------------------------------------- 39B【演出 14 秒】固定门边中景接实验室实景，中间用电台声音维持时序
  async function beatUnlock(first) {
    L.phase = 'm39-B'; L.cp = 'unlock';
    if (first) { au().fade('hum', 0.06, 2); await boot(L, api, 1000); }
    L.canMove = false;
    await L.cine(async () => {
      // 南希完整复述，布伦纳面对她听完，转动本地授权钥匙
      await L.shot({ pos: V(LX + 2.6, 1.6, 3.0), look: () => nancy.head(V()), mm: 40, dur: 0.1, ap: 0.3 });
      L.showSub('', '南希把三个名字一个一个复述完：威尔已过门，霍普已过门，乔纳森已过门。'); await L.wait(3.2); L.hideSub();
      brenner.face(nancy.pos.x, nancy.pos.z);
      await L.shot({ pos: V(LX - 1.6, 1.3, 1.6), look: V(LX - 0.8, 1.05, 0.5), mm: 60, dur: 0.1, ap: 0.7, focus: 1.2 });
      await L.tween(0.6, k => { S.labKey.rotation.z = -Math.PI / 2 * k; }); au().ev.lockClick();
      // 控制员抬起解除柄，金属锁环松开
      await L.shot({ pos: V(LX + 2.2, 1.5, 1.8), look: V(LX + 0.8, 1.1, 0.5), mm: 45, dur: 0.1, ap: 0.4 });
      await L.tween(0.8, k => { S.lever.rotation.x = lerp(0.6, -0.4, ease(k)); }); au().ev.clang(1.0);
      await L.shot({ pos: V(LX + 2.6, 2.2, 0.5), look: V(LX, 2.0, -3.8), mm: 30, dur: 0.1, ap: 0.15 });
      await L.tween(1.0, k => { S.claws.forEach((c, i) => { const a = i / 8 * Math.PI * 2, r = lerp(1.55, 1.75, k); c.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.1); }); }); au().ev.creak(1.2);
      // 红轮廓先闪三次，松动的主门与临时通路同步缩至预备档
      for (let i = 0; i < 3; i++) { S.labRift.visible = false; S.rings.forEach(r => { r.visible = false; }); await L.wait(0.15); S.labRift.visible = true; S.rings.forEach(r => { r.visible = true; }); await L.wait(0.25); au().ev.static_(0.4); }
      S.labRift.scale.setScalar(0.85); S.rings.forEach(r => { r.scale.set(0.85, 1.0, 0.85); });
      au().ev.radio();
      await L.say('南希（回线）', '锁环已解除。十一，现在。');
      au().ev.radioEnd();
      // 麦克向裂口走了一步；十一从另一边举起空着的手，麦克停在黄线
      mike.walkTo(ER.x0 + 1.15, 0.1, 0.8);
      await L.shot({ pos: V(ER.x0 + 3.0, 1.4, 1.6), look: () => mike.head(V()), mm: 40, dur: 1.2, ap: 0.3 });
      eleven.overlay('wave_up');
      await L.shot({ pos: V(UD + ER.x0 + 2.6, 1.4, -1.4), look: () => eleven.head(V()).add(V(0, 0.2, 0)), mm: 40, dur: 1.4, ap: 0.3 });
      eleven.overlay(null);
    });
    L.cp = 'seal';
  }
  // ---------------------------------------------------------------- 39C【可玩·十一】颠倒侧对称广角，受力点在镜头左右对齐：压合两道红边
  async function beatSeal(first) {
    L.phase = 'm39-C'; L.cp = 'seal';
    if (first) { au().fade('hum', 0.06, 2); await boot(L, api, 1000); S.lever.rotation.x = -0.4; }
    L.setPlayer(eleven); eleven.place(UD + ER.x0 + 1.6, -0.1, -Math.PI / 2);
    handsFree(L); TK.allowed = true; state.yaw = Math.PI / 2; state.pitch = -0.02;
    W.gap = Math.min(W.gap, 1);
    L.objective('压合两道红边<br><small>准星对准门框 · 按住左键持续收拢 · 撑不住就松手缓一下</small>');
    L.hintFlash('先用站姿抵住回冲 — 两道红边越靠越近，就越难撑', 3.2);
    await L.until(() => {
      if (!TK.holding && !W.finalCine) W.gap = Math.min(1.3, W.gap + (1 / 60) * 0.035);
      if (W.gap >= 1.25 && !K.failOn) K.fail('两道红边弹开了 — 回到预备档重新压合', 'seal');
      return W.gap <= 0.12;
    });
    // 对齐最后一寸时，系统暂留对面麦克的完整脸
    W.finalCine = true; if (TK.holding) K.tkRelease(false);
    await L.cine(async () => {
      await L.shot({ pos: V(UD + ER.x0 + 0.6, 1.5, 0.15), look: V(UD + ER.x0 - 0.5, 1.4, 0), mm: 55, dur: 0.1, ap: 0.5 });
      await L.shot({ pos: V(ER.x0 + 0.5, 1.5, 0.1), look: () => mike.head(V()), mm: 70, dur: 1.6, ap: 0.6 });
      await L.shot({ pos: () => eleven.head(V()).add(V(-0.4, 0.0, 0.3)), look: head(eleven), mm: 60, dur: 0.1, ap: 0.6 });
      await L.say('十一', '再见，麦克。');
      await L.shot({ pos: V(ER.x0 + 0.6, 1.5, 0.2), look: () => mike.head(V()), mm: 60, dur: 0.1, ap: 0.6 });
      await L.say('麦克', '十一——');
    });
    W.finalCine = false; handsFree(L); TK.allowed = true;
    L.objective('沿受力方向完成最后一段压合');
    await L.until(() => W.gap <= 0.001);
    W.sealed = true; K.tkRelease(false); TK.allowed = false; L.objective(''); K.meter(null);
    // 39D【演出 15 秒】跃轴由裂口完全遮黑过渡
    L.phase = 'm39-D';
    await L.cine(async () => {
      // 颠倒侧的十一看见麦克变成一条细线，手掌仍压在红边上
      await L.shot({ pos: () => eleven.head(V()).add(V(-0.1, 0.0, 0.05)), look: V(UD + ER.x0, 1.2, 0), mm: 40, dur: 1.2, ap: 0.4 });
      S.rings.forEach(r => { r.scale.set(0.02, 1.0, 0.02); }); au().ev.thud();
      L.fade(true, 120); await L.wait(1.6); au().stopAll();
      // 切实验室：主门红痕同时熄灭，机械齿在空框内垂下
      S.labRift.visible = false; S.rings.forEach(r => { r.visible = false; }); S.riftFill.forEach(f => { f.material.opacity = 0; });
      await L.shot({ pos: V(LX + 2.6, 2.2, 0.5), look: V(LX, 2.0, -3.8), mm: 30, dur: 0.1, ap: 0.15 });
      L.fade(false, 400);
      await L.tween(1.2, k => { S.claws.forEach((c, i) => { c.rotation.z += 0.02; c.position.y -= 0.01 * k; }); });
      au().ev.clang(0.6);
      // 再切回现实体育馆：金属框后露出原有的挡板，地上的灯照到实心板面
      eleven.show(false);
      await L.shot({ pos: V(ER.x0 + 3.0, 1.3, 1.4), look: V(ER.x0 - 0.1, 1.1, 0), mm: 35, dur: 2.0, ap: 0.15 });
      // 麦克把伸向门框的手放下
      W.mPt.set(ER.x0 + 0.3, 1.2, 0); await L.tween(0.5, k => { W.mR = 1 - k; });
      await L.shot({ pos: () => mike.head(V()).add(V(0.5, 0.0, 0.7)), look: head(mike), mm: 50, dur: 1.4, ap: 0.6 });
      // 霍普将威尔送到医护手中后，从南侧走廊步行回到空框旁
      hopper.show(true); hopper.place(0, -7.0, Math.PI); hopper.walkTo(ER.x0 + 3.0, -0.8, 1.1);
      await L.shot({ pos: V(-8, 1.6, -6), look: () => hopper.head(V()), mm: 35, dur: 2.4, ap: 0.1 });
    });
    L.cp = 'after';
  }
  // ---------------------------------------------------------------- 39E【混合·霍普】横移落到空门框、线路板与电台
  async function beatAfter(first) {
    L.phase = 'm39-E'; L.cp = 'after';
    if (first) { await boot(L, api, 1000); }
    L.setPlayer(hopper); if (!hopper.vis) { hopper.show(true); hopper.place(ER.x0 + 3.0, -0.8, -Math.PI / 2); }
    handsFree(L);
    L.objective('去检查出口的墙，或者直接去医疗车<br><small>墙在器材间西边 · 医疗车在南门外</small>');
    L.addInteract({ pos: V(ER.x0 + 0.3, 1.2, 0), r: 1.6, cone: 1.4, label: '贴着墙听一听', on: () => !W.wallGo, use: () => { W.wallGo = true; } });
    await L.until(() => W.wallGo || (hopper.pos.z < -11 && Math.abs(hopper.pos.x) < 3));
    L.clearInteract(); L.canMove = false; L.objective('');
    await L.cine(async () => {
      if (W.wallGo) { hopper.face(ER.x0, 0); await L.shot({ pos: () => hopper.head(V()).add(V(0.4, 0.0, 0.6)), look: V(ER.x0 - 0.1, 1.2, 0), mm: 45, dur: 0.1, ap: 0.4 }); au().ev.static_(0.15); await L.wait(1.2); au().ev.static_(0.08); }
      // 横移落到空门框、线路板与电台
      await L.shot({ pos: V(ER.x0 + 3.4, 1.3, 2.2), pos2: V(ER.x0 + 2.0, 1.2, 1.6), look: V(ER.x0 - 0.1, 1.1, 0), look2: V(-13.3, 1.4, 2.4), mm: 35, dur: 2.6, ap: 0.2 });
      au().ev.radio();
      await L.say('控制员（电台）', '主门无实体通行。学校支路也没有。');
      await L.shot({ pos: () => hopper.head(V()).add(V(0.6, 0.0, 0.7)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '记下时间。这里没人再走进去。');
      au().ev.radioEnd();
      // 医疗车从南门离开；现实侧门框与旁边值守人员留在蓝白车灯里
      await L.shot({ pos: V(2.4, 1.4, -9), look: V(0, 1.2, -15), mm: 32, dur: 1.6, ap: 0.1 });
      await L.tween(2.0, k => { S.medVan.position.z = lerp(G.medics[1] - 2, -30, k * k); });
      await L.shot({ pos: V(ER.x0 + 4.0, 1.5, 2.4), look: V(ER.x0, 1.1, 0), mm: 30, dur: 2.2, ap: 0.1 });
    });
    L.fade(true, 1200); await L.wait(1.3);
  }
  function update(dt) {
    S.update(dt, cam.position);
    mark.update(dt);
    if (S.medLight) { const on = Math.sin(L.t * 9) > 0; S.medLight.I = on ? 4 : 0; S.medLight2.I = on ? 0 : 4; }
    // 压合：两道红边的间距 = 门框里红轮廓的宽度；节律音、视野收窄
    if (L.phase === 'm39-C') {
      const s = 0.05 + 0.8 * clamp(W.gap, 0, 1.3); S.rings.forEach(r => { r.scale.set(s, 1.0, s); r.material.emissiveIntensity = 2.4 + (1 - W.gap) * 3; });
      K.meter('两道红边', 1 - clamp(W.gap, 0, 1), W.gap > 1.0); K.extraStrain = Math.max(0, (1 - W.gap) * 0.55);
      W.thudT -= dt; if (W.thudT <= 0) { W.thudT = 2.5 + Math.random() * 2.5; au().ev.clang(0.5); au().ev.thud(); L.shake = Math.max(L.shake, 0.05); }
      if (TK.holding && Math.random() < dt * 4) au().ev.tap(0.1 + (1 - W.gap) * 0.3);
      blood.material.opacity = Math.max(blood.material.opacity, (1 - W.gap) * 0.95);
    }
    if (W.mR > 0.01) reach(mike, MR, W.mPt, W.mR, 'r');
    K.postAnim();
  }

  L.start(api.from || 'cross');
  return L;
}
