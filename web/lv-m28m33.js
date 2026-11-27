// lv-m28m33.js — 第五幕 m28–m33（D 批）
//   m28 值夜班（霍普）：校区挂图三个点位 → 报险单对上地窖支路 → 车棚、两辆三道斜纹白车 → 封闭工路三段（接板 / 移动障板 / 弯道与路闸）→ 田埂外沿停车
//       检查点：desk | drive（第一段）| seg2 | seg3 | park
//   m29 南瓜地（霍普）：车灯 / 手电查沟 → 藤蔓、靴印、轮痕交叉点拍照 → 遮泥板、转接口、红线、井绳 → 楔住地窖门，第一声呼吸
//       检查点：field | marks | hatch | stairs
//   m30 地窖里（霍普）：下梯、柜影 / 货架观察 → 怪物扑近、前臂擦伤、湿布引开它、手电照见标记牌 → 放下吊链挡片、上梯 → 门下的红边
//       检查点：ladder | watch（观察口前）| retreat
//   m31 止血（霍普）：剪袖、杯子、动手指 → 支路图预演（挡住地窖 / 让它继续活动）→ 三层深焦电话 → 处置单、诱饵观察条、工具袋、医护撤离点
//       检查点：medic | plan | call | leave
//   m32 烧掉它（霍普）：闸钥匙、侧闸、隔离台 → 三道斜纹白车、装备箱 → 守住封舱（两段）→ 热处理、闸板落下 → 服务柜里的两套纸
//       检查点：gate | fight | seal2 | docs
//   m33 芭芭拉的父亲（霍普）：玄关 → 衣袖照片和眼镜（双重辨认）→ 收据、移交许可 → 外廊、银行附页、南希走向乔纳森的车
//       检查点：door | table | talk | porch
//   失败与回接：每关都有明确的「任务失败」画面（原因写在屏幕上），3 秒后回到最近的检查点；念力能用在任何人身上（这一批的主角都是霍普，没有念力）。
import * as THREE from './vendor/three.module.min.js';
import { createLevel, V, clamp, lerp, ease } from './levelkit.js';
import { buildSet, SP, makeMonster } from './set-m28m33.js';
import { makeKit, makeTpCam, handsFree, dynRes, guardShots, boot, chain, views, head, off, reach, armRig, bone, tint, attachBand, goto, los2D, makeMarker, angWrap } from './lv-m21m27.js';
import { makeChaser, enemyShot, WEAPON } from './kit-action.js';

const COLORS = { '霍普': '#e8c878', '调度': '#c8d0ff', '乔伊斯': '#ffb0a6', '医护': '#bfe6c8', '值班工程员': '#9fd8e8', '队长': '#ff9a8a', '值守员': '#e8d2a8', '霍兰德': '#d8c8a8', '南希': '#f0b8a0' };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
function baseCfg(id, CPS, o) {
  return { id, colors: COLORS, firstCp: CPS[0], build: r => buildSet(id, r), expoIn: 1.4, expoOut: 2.2, camIn: 2.0, walkSpeed: 1.45, runSpeed: 3.8, ...o };
}
export function createMission(api) {
  const f = { m28: levelM28, m29: levelM29, m30: levelM30, m31: levelM31, m32: levelM32, m33: levelM33 }[api.mission] || levelM28;
  return f(api);
}
// 霍普右前臂的包扎（m30 受伤后一直带到 m33）/ 伤口：一截套在前臂骨上的筒
function forearmWrap(actor, col = 0xece8dc, r = 0.043, op = 1) {
  if (!actor.ok) return null;
  const fore = bone(actor, 'RightForeArm', 'lowerarm_r'), hand = bone(actor, 'RightHand', 'hand_r'); if (!fore || !hand) return null;
  actor.root.updateMatrixWorld(true); fore.updateMatrixWorld(true);
  const a = fore.getWorldPosition(V()), b = hand.getWorldPosition(V()), d = b.clone().sub(a), len = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, len * 0.5, 14, 1, true), new THREE.MeshStandardMaterial({ color: col, roughness: 0.95, side: THREE.DoubleSide, transparent: op < 1, opacity: op }));
  const wp = a.clone().addScaledVector(d, 0.58), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
  const M = new THREE.Matrix4().compose(wp, q, V(1, 1, 1)).premultiply(fore.matrixWorld.clone().invert());
  M.decompose(m.position, m.quaternion, m.scale); m.castShadow = true; fore.add(m);
  return m;
}
function makePistol() {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.4, metalness: 0.7 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.032, 0.17), m); b.position.z = 0.06; g.add(b);
  const gr = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.1, 0.04), m); gr.position.set(0, -0.05, -0.01); gr.rotation.x = 0.25; g.add(gr);
  const mz = new THREE.Object3D(); mz.position.z = 0.16; g.add(mz); g.userData.muzzle = mz; return g;
}
function toHand(actor, side, mesh, offv = V(0, -0.03, 0.06)) {
  const h = bone(actor, side === 'l' ? 'LeftHand' : 'RightHand', side === 'l' ? 'hand_l' : 'hand_r'); if (!h) return;
  if (mesh.parent) mesh.parent.remove(mesh);
  const s = 1 / (actor.model.scale.x || 1); mesh.position.copy(offv).multiplyScalar(s); mesh.rotation.set(0, 0, 0); mesh.scale.setScalar(s); h.add(mesh);
}
function fromHand(L, mesh) { if (mesh.parent) mesh.parent.remove(mesh); mesh.scale.setScalar(1); L.scene.add(mesh); }
const DCSS = `
#lvl .drv{position:absolute;right:26px;top:22px;width:240px;font:600 13px "Microsoft YaHei",sans-serif;color:#eef2ee;text-shadow:0 1px 3px #000;opacity:0;transition:opacity .3s;z-index:6}
#lvl .drv.on{opacity:1}#lvl .drv .seg{font:900 22px/1 Impact,"Microsoft YaHei";letter-spacing:3px;color:#ffd23c;margin-bottom:8px}
#lvl .drv .bar{position:relative;height:9px;margin:16px 0 4px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.35)}
#lvl .drv .bar i{display:block;height:100%;width:100%;background:#7ad07a}#lvl .drv .bar.van i{background:#e8603a}
#lvl .drv .bar span{position:absolute;left:0;top:-17px;font-size:12px}
#lvl .gunhud{position:absolute;left:26px;bottom:24px;width:220px;font:600 13px "Microsoft YaHei";color:#eef2ee;text-shadow:0 1px 3px #000;opacity:0;transition:opacity .3s;z-index:6}
#lvl .gunhud.on{opacity:1}#lvl .gunhud .hp{height:8px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.35);margin-top:4px}#lvl .gunhud .hp i{display:block;height:100%;width:100%;background:#d8e8d0}
#lvl .gunhud .seal{height:8px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.35);margin-top:14px;position:relative}#lvl .gunhud .seal i{display:block;height:100%;width:0;background:#ffd23c}#lvl .gunhud .seal b{position:absolute;left:50%;top:-3px;width:2px;height:14px;background:#fff}
#lvl .xh{position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px;opacity:0;transition:opacity .15s;z-index:6}
#lvl .xh::before,#lvl .xh::after{content:"";position:absolute;background:rgba(240,240,230,.85)}#lvl .xh::before{left:8px;top:0;width:2px;height:18px}#lvl .xh::after{top:8px;left:0;height:2px;width:18px}
#lvl .xh.on{opacity:1}#lvl .xh.hit::before,#lvl .xh.hit::after{background:#ff5a3a}
#lvl .vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,transparent 45%,rgba(160,0,0,.55));opacity:0;z-index:5}
`;

// =====================================================================
//  m28 · 值夜班（霍普）17:35 警局值班台 → 镇外封闭工路 → 南瓜地田埂外沿
// =====================================================================
function levelM28(api) {
  const P = SP.m28;
  const CPS = ['desk', 'drive', 'seg2', 'seg3', 'park'];
  const SEG = { drive: 1, seg2: 2, seg3: 3, park: 3 };
  let L, K;
  const W = { said: {}, pins: {}, reportGo: false, matched: false, envGo: false, env: false, kitGo: false, kit: false, carGo: false,
    driving: false, park: false, parkGo: false, car: { x: 0, z: 0, yaw: Math.PI, v: 0, steer: 0, hp: 100 }, vans: [], seg: 1, hitT: {}, ramT: 7, gateDown: false, gateCine: false, hR: 0, hPt: V(), dR: 0, dPt: V(), camP: null };
  const cfg = baseCfg('m28', CPS, {
    expoIn: 1.2, expoOut: 2.4, camIn: 2.0, walkSpeed: 1.5, far: 420, torchI: 26,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onKey: e => { if (W.driving && W.park && e.code === 'KeyE' && !e.repeat) { if (Math.abs(W.car.v) < 1.6 && Math.abs(W.car.z - P.park[1]) < 7) W.parkGo = true; else L.hintFlash(Math.abs(W.car.v) >= 1.6 ? '先把车速降下来' : '再往前开到警戒线外', 1.6); return true; } return false; },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { pins: Object.keys(W.pins), matched: W.matched, env: W.env, kit: W.kit, driving: W.driving, park: W.park, seg: W.seg, gateDown: W.gateDown },
      car: { x: +W.car.x.toFixed(2), z: +W.car.z.toFixed(1), v: +W.car.v.toFixed(1), hp: Math.round(W.car.hp) }, vans: W.vans.map(v => ({ z: +v.z.toFixed(1), st: v.st })), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, { css: DCSS });
  cfg.run = chain(L, K, api, CPS, [beatDesk, beatDrive, beatSeg2, beatSeg3, beatPark], 'm29', 'm28');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state, keys } = api, S = L.S, au = L.au;
  const hopper = L.actor('hopper', { player: true, name: '霍普' });
  const disp = L.actor('claudia', { name: '调度' });
  tint(disp, 0.85, 0xa8b8d0);
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '调度': disp };
  const HR = armRig(hopper, 'r'), DR = armRig(disp, 'r');
  const mark = makeMarker(L);
  const hud = document.createElement('div'); hud.className = 'drv'; hud.innerHTML = '<div class="seg"></div><div class="bar hp"><span>车身</span><i></i></div><div class="bar van"><span>跟车距离</span><i></i></div>'; L.ui.appendChild(hud);
  const segEl = hud.querySelector('.seg'), hpEl = hud.querySelector('.hp i'), vanEl = hud.querySelector('.van i');
  L.warmViews = views([[-0.4, 1.2, -3.0, -1.0, 0.85, -3.9], [0, 1.6, 1.2, 0, 1.6, 4.86], [-1.6, 1.5, -1.6, -2.2, 1.2, -3.0], [11.5, 4.0, 6.0, 11.5, 0.8, 1.8],
    [14, 2.6, -3.5, 14, 1.0, -16], [14, 9, -30, 14, 0.4, -60], [14, 9, -110, 14, 0.8, -150], [14, 9, -205, 14, 1.0, -260], [20, 0.6, -285, 14, 1.5, -275], [17, 1.4, -309, 16, 0.6, -335]]);
  const CAR_HALF = [1.0, 2.3];
  const VC = S.vans.map((m, i) => makeChaser(L, W.car, m, { style: i ? 'block' : 'ram', stars: () => 2, vmax: 19.6 }));
  function placeCar() { const C = W.car; S.car.position.set(C.x, 0, C.z); S.car.rotation.y = C.yaw; const fx = Math.sin(C.yaw), fz = Math.cos(C.yaw); S.headL.position.set(C.x + fx * 2.4, 0.9, C.z + fz * 2.4); S.headT.position.set(C.x + fx * 22, 0, C.z + fz * 22); }
  function placeVans() { for (let i = 0; i < 2; i++) { const v = W.vans[i], m = S.vans[i]; m.visible = v.vis; m.position.set(v.x, 0, v.z); m.rotation.y = v.yaw; } }
  function resetVans(z0) { W.vans = [0, 1].map(i => ({ x: P.roadX + (i ? 1.2 : -1.0), z: z0 + 10 + i * 8, v: 0, yaw: Math.PI, st: 'chase', vis: true, gap: 10 + i * 8 })); W.ramT = 6; W.vans.forEach((v, i) => { VC[i].set(v.x, v.z, v.yaw); VC[i].v = 6; VC[i].on = false; }); }

  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    for (const a of [hopper, disp]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.hR = W.dR = 0; W.said = {}; W.driving = false; W.park = false; W.parkGo = false; W.hitT = {}; W.gateCine = false;
    hud.classList.remove('on'); L.engineGain = 0; L.engineSpeed = 1;
    S.gatePanel.position.y = 3.3; W.gateDown = false;
    for (const k in S.pins) S.pins[k].visible = at > 0 || !!W.pins[k];
    disp.place(P.disp0[0], P.disp0[1], Math.PI);
    S.headL.intensity = 0;
    if (at === 0) {
      W.pins = {}; W.reportGo = false; W.matched = false; W.envGo = false; W.env = false; W.kitGo = false; W.kit = false; W.carGo = false;
      for (const k in S.pins) S.pins[k].visible = false;
      S.envelope.visible = true; S.reports.visible = true; S.radio.visible = true;
      hopper.place(P.hope0[0], P.hope0[1], 0); state.yaw = Math.PI; state.pitch = -0.05;
      Object.assign(W.car, { x: P.carport[0], z: P.carport[1] + 0.3, yaw: Math.PI, v: 0, steer: 0, hp: 100 }); placeCar();
      W.vans = [0, 1].map(i => ({ x: 20 + i * 2.4, z: -2 + i * 3.2, v: 0, yaw: Math.PI, st: 'park', vis: true, gap: 10 })); placeVans();
    } else {
      W.env = W.kit = W.matched = true; for (const k of ['outer', 'north', 'south']) W.pins[k] = true;
      S.envelope.visible = false; S.reports.visible = false; S.radio.visible = false;
      hopper.show(false);
      const z0 = at === 1 ? P.start[1] : at === 2 ? P.seg2[1] : at === 3 ? P.seg3[1] : -300;
      Object.assign(W.car, { x: P.roadX, z: z0, yaw: Math.PI, v: at === 4 ? 4 : 6, steer: 0, hp: 100 }); placeCar();
      resetVans(z0); if (at === 4) { W.vans.forEach(v => { v.vis = false; }); W.gateDown = true; S.gatePanel.position.y = 1.1; }
      placeVans();
      W.seg = SEG[cp] || 1;
    }
    L.dynSolids = () => [];
  }
  // ---------------------------------------------------------------- 1【可玩】给救援留两个门
  async function beatDesk(first) {
    L.phase = 'm28-1'; L.cp = 'desk';
    if (first) { au().fade('hvac', 0.12, 2); await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '值夜班', '霍金斯警局 · 值班台 · 11 月 9 日 17:35');
      // 电台台面拉至校区挂图
      au().ev.static_(0.6);
      await L.shot({ pos: V(-0.55, 1.05, -3.25), pos2: V(0.1, 1.55, 0.9), look: V(-1.0, 0.92, -3.9), look2: V(0, 1.6, 4.86), mm: 50, mm2: 30, dur: 3.6, ap: 0.4 });
      L.cardOff();
      hopper.faceYaw(0);
      await L.shot({ pos: () => hopper.head(V()).add(V(0.5, 0.08, -0.9)), look: () => V(0, 1.55, 4.86), mm: 35, dur: 1.6, ap: 0.2 });
    });
    L.toast('霍普把威尔的位置报给调度 · 体育馆颠倒侧 · B 层');
    handsFree(L); state.yaw = Math.PI; state.pitch = 0.02;
    L.objective('在校区挂图上提交三个点位<br><small>外围疏导 · 北门救援 · 南门医护</small>');
    const PIN = { outer: '外围疏导', north: '北门救援', south: '南门医护' };
    for (const k of Object.keys(PIN)) {
      const [x, y] = P.map[k];
      L.addInteract({ pos: V(x, y, 4.8), r: 2.4, cone: 0.35, label: `提交：${PIN[k]}`, on: () => !W.pins[k], use: () => { W.pins[k] = true; S.pins[k].visible = true; au().ev.tap(0.35); hopper.play('pickup'); L.toast(`▸ ${PIN[k]}`); } });
    }
    await L.until(() => W.pins.outer && W.pins.north && W.pins.south);
    L.clearInteract(); L.canMove = false; L.objective('');
    await L.cine(async () => {
      // 交叉剪辑：校方保管员把北侧钥匙封进信封；隔壁电话回报最后一车学生离校
      au().ev.phoneRing(); await L.wait(0.6);
      W.dPt.copy(S.phone.position).add(V(0, 0.06, 0)); disp.face(S.phone.position.x, S.phone.position.z);
      await L.shot({ pos: V(-3.4, 1.3, -2.6), look: () => S.phone.position.clone().add(V(0, 0.2, 0)), mm: 45, dur: 0.1, ap: 0.4 });
      await L.tween(0.4, k => { W.dR = k; }); au().ev.phonePick();
      L.showSub('', '电话那头：校方保管员把北侧钥匙封进了信封。隔壁回报 — 最后一车学生离校。'); await L.wait(3.0); L.hideSub();
      await L.tween(0.3, k => { W.dR = 1 - k; });
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.6, 0.05, -0.8)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      hopper.faceYaw(Math.PI);
      await L.say('霍普', '南门留给医护。北门的钥匙给我。');
      // 调度又递来农场值守员的报险单
      disp.walkTo(-0.9, -2.7, 0.9); await L.wait(1.0); disp.face(hopper.pos.x, hopper.pos.z);
      await L.shot({ pos: V(-1.9, 1.5, -1.1), look: head(disp), mm: 40, dur: 0.1, ap: 0.4 });
      await L.say('调度', '南瓜地的沟又在往外冒气。农场的人已经离场。');
    });
    await reportPanel();
    await L.cine(async () => {
      await L.shot({ pos: () => hopper.head(V()).add(V(0.6, 0.05, 0.75)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '先去地窖。学校行动不能带着那条支路一起开。');
    });
    handsFree(L);
    L.objective('带上北门钥匙的信封、调查记录和电台');
    mark(V(P.envelope[0], 0.95, P.envelope[1]));
    L.addInteract({ pos: V(P.envelope[0], 0.85, P.envelope[1]), r: 1.6, cone: 1.3, label: '拿起北门钥匙的信封', on: () => !W.env, use: () => { W.env = true; S.envelope.visible = false; hopper.play('pickup'); au().ev.papers(); } });
    L.addInteract({ pos: V(-0.4, 0.85, -3.8), r: 1.8, cone: 1.3, label: '包好调查记录、带上电台', on: () => !W.kit, use: () => { W.kit = true; S.reports.visible = false; S.radio.visible = false; hopper.play('pickup'); au().ev.papers(); } });
    await L.until(() => { if (W.env && !W.kit) mark(V(-0.4, 0.95, -3.8)); return W.env && W.kit; });
    L.clearInteract();
    L.objective('去车棚，上车');
    mark(V(W.car.x - 1.1, 1.4, W.car.z));
    L.addInteract({ pos: () => V(W.car.x - 1.0, 1.1, W.car.z + 0.2), r: 1.8, cone: 1.5, label: '上车', use: () => { W.carGo = true; } });
    await L.until(() => W.carGo);
    L.clearInteract(); mark(null); L.canMove = false; L.objective('');
    L.cp = 'drive';
  }
  function reportPanel() {
    const { box, close } = K.panel(`<h3>报险单 · 农场值守员</h3><div class="blue">南瓜地东侧 · 地里有一条沟，翻起来的泥在往外冒热气。值守员已离场。</div><p>这条冒气的沟，对得上图上的哪一条？</p><div class="row opts"></div><p class="msg"></p>`);
    const row = box.querySelector('.opts'), msg = box.querySelector('.msg');
    let res; const done = new Promise(r => { res = r; });
    const opts = [['地窖支路（旧检修回路 · 转接口）', true, ''], ['体育馆支路', false, '体育馆在镇子另一头 — 南瓜地底下走的是地窖那条。'], ['实验室主门', false, '主门在 B3，不在农场。']];
    const pick = i => { const [, ok, why] = opts[i]; if (!ok) { au().ev.tap(0.4); msg.textContent = why; return; } W.matched = true; au().ev.papers(); msg.textContent = '冒气的沟 — 地窖支路。'; setTimeout(() => { close(); res(); }, 900); };
    opts.forEach(([t], i) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => pick(i); row.appendChild(b); });
    L.reportApi = { pick };
    return done;
  }
  // ---------------------------------------------------------------- 2【混合】挡风玻璃里有一辆白车 + 3【可玩】工路第一段
  async function beatDrive(first) {
    L.phase = 'm28-2'; L.cp = 'drive';
    if (first) { au().fade('hvac', 0, 1); await boot(L, api, 1000); }
    if (!W.introDone) {
      W.introDone = true;
      await L.cine(async () => {
        // 霍普把信封、包好的调查记录和电台放稳
        hopper.show(true); hopper.place(W.car.x - 1.15, W.car.z + 0.2, Math.PI / 2);
        await L.shot({ pos: V(W.car.x - 2.4, 1.3, W.car.z + 1.6), look: V(W.car.x - 0.3, 1.0, W.car.z), mm: 35, dur: 1.2, ap: 0.3 });
        au().ev.carDoor(true); hopper.show(false);
        // 镜头从车棚升到车尾；两辆无警徽的白车在警局外先后起步
        await L.shot({ pos: V(11.5, 2.6, 4.6), pos2: V(12.6, 4.4, 6.4), look: V(11.5, 1.0, 1.2), look2: V(20, 1.0, -2), mm: 28, mm2: 24, dur: 3.0, ap: 0.08 });
        au().ev.engineStart(); L.engineGain = 0.18; L.engineSpeed = 2;
        await L.tween(2.0, k => { W.vans[0].z = lerp(-2, -5, k); W.vans[1].z = lerp(1.2, -3, k * k); placeVans(); });
        // 霍普的车开出车棚，拐上封闭工路的入口
        S.headL.intensity = 30;
        await L.tween(2.6, k => { const e = ease(k); W.car.x = lerp(P.carport[0], P.roadX, e); W.car.z = lerp(P.carport[1] + 0.3, P.start[1] + 4, e); W.car.yaw = Math.PI - Math.sin(k * Math.PI) * 0.3; placeCar(); W.vans[0].x = lerp(20, P.roadX - 1, e); W.vans[0].z = lerp(-5, P.start[1] + 14, e); W.vans[1].x = lerp(22.4, P.roadX + 1.2, e); W.vans[1].z = lerp(-3, P.start[1] + 22, e); placeVans(); });
        // 对方第一次撞来：后视镜里三道斜纹从远处猛然放大
        const C = W.car;
        await L.shot({ pos: () => V(C.x + 0.3, 1.55, C.z - 0.2), look: () => V(W.vans[0].x, 1.4, W.vans[0].z), mm: 40, dur: 0.1, ap: 0.15, subject: S.car });
        await L.tween(1.0, k => { W.vans[0].z = lerp(P.start[1] + 14, C.z + 4.6, k * k); placeVans(); });
        au().ev.cartHit && au().ev.cartHit(1); au().ev.thud(); L.shake = 0.16; W.car.hp -= 8;
        await L.tween(0.6, k => { W.vans[0].z = lerp(C.z + 4.6, C.z + 9, k); placeVans(); });
        // 霍普按一下肩台
        au().ev.radio();
        await L.say('乔伊斯（接线）', '你离开哪扇门，回来时还从哪扇报。');
        await L.say('霍普', '这两辆车跟的是我。让学校的人留在原位，我不会把车带过去。');
        au().ev.radioEnd();
      });
    }
    Object.assign(W.car, { x: P.roadX, z: P.start[1], yaw: Math.PI, v: Math.max(W.car.v, 6) }); placeCar(); resetVans(P.start[1]); placeVans();
    await segment(1, '工路 1 / 3 · 抬起的接板', [V(14, 9, -30), V(14, 0.4, -60)], '前段路面接板抬起来了 — 从没抬起的那一侧过', P.seg2[1]);
    L.cp = 'seg2'; L.toast('▸ 检查点 · 工路第二段');
  }
  async function beatSeg2(first) {
    L.phase = 'm28-3'; L.cp = 'seg2';
    if (first) { await boot(L, api, 900); }
    await segment(2, '工路 2 / 3 · 移动的障板', [V(14, 9, -110), V(14, 0.8, -150)], '障板在左右移动 — 看着标志，从空出来的那边过', P.seg3[1]);
    L.cp = 'seg3'; L.toast('▸ 检查点 · 工路第三段');
  }
  async function beatSeg3(first) {
    L.phase = 'm28-3'; L.cp = 'seg3';
    if (first) { await boot(L, api, 900); }
    await segment(3, '工路 3 / 3 · 弯道和路闸', [V(14, 9, -205), V(14, 1.0, -260)], '锥桶弯道 — 过了弯就是路闸', P.gateZ - 6);
    // 路闸落下：一辆白车撞上障板，停在另一侧；后车刹住，掉头退出
    W.gateCine = true; W.driving = false;
    await L.cine(async () => {
      const C = W.car;
      await L.shot({ pos: V(20.5, 0.55, P.gateZ - 9), look: V(14, 1.6, P.gateZ + 2), mm: 22, dur: 0.1, ap: 0.05 });
      au().ev.creak(1.2);
      await L.tween(0.45, k => { S.gatePanel.position.y = lerp(3.3, 1.1, k * k); C.z -= C.v * 0.016; C.v *= 0.995; placeCar(); });
      W.gateDown = true; au().ev.clang(1); au().ev.thud(); L.shake = 0.12;
      const v0 = W.vans[0], v1 = W.vans[1];
      await L.tween(0.6, k => { v0.z = lerp(v0.z, P.gateZ + 2.6, k); placeVans(); C.z -= C.v * 0.016; placeCar(); });
      au().ev.cartHit && au().ev.cartHit(1.2); au().ev.thud(); L.shake = 0.2;
      await L.tween(0.35, k => { S.vans[0].rotation.y = Math.PI + Math.sin(k * Math.PI) * 0.12; S.vans[0].position.y = Math.sin(k * Math.PI) * 0.12; });
      // 后车刹住，掉头退出
      await L.tween(1.8, k => { v1.z = lerp(v1.z, P.gateZ + 9, Math.min(1, k * 1.4)); v1.yaw = Math.PI + Math.max(0, k - 0.4) / 0.6 * Math.PI; placeVans(); });
      await L.tween(1.2, k => { v1.z += 0.14 * k; v1.x += 0.03; placeVans(); });
      v1.vis = false; placeVans();
      // 后视镜中再看不见跟车标记
      C.v = Math.min(C.v, 8);
      await L.shot({ pos: () => V(C.x + 0.3, 1.55, C.z - 0.2), look: () => V(C.x, 1.3, C.z + 30), mm: 40, dur: 1.2, ap: 0.15, subject: S.car });
      au().ev.radio();
      await L.say('调度', '工地路上没别人。北门、南门都在原计划上。');
      await L.say('霍普', '看见了。跟车停住了。');
      au().ev.radioEnd();
    });
    W.gateCine = false;
    L.cp = 'park';
  }
  // ---------------------------------------------------------------- 4【混合】停到田埂外
  async function beatPark(first) {
    L.phase = 'm28-4'; L.cp = 'park';
    if (first) { await boot(L, api, 900); }
    W.vans.forEach(v => { v.vis = false; }); placeVans();
    W.park = true; W.driving = true; startDriveCam(); hud.classList.remove('on');
    L.objective('低速开到南瓜地田埂的警戒线外，停车<br><small>停稳后按 E</small>');
    await L.until(() => W.parkGo);
    W.driving = false; W.car.v = 0; L.objective('');
    await L.cine(async () => {
      const C = W.car;
      au().ev.carDoor(false); L.engineGain = 0;
      hopper.show(true); hopper.place(C.x - 1.25, C.z + 0.4, -Math.PI / 2);
      // 打开工具袋清点：先把钥匙放回信封，再将电台转到原接线
      await L.shot({ pos: V(C.x - 2.4, 1.4, C.z - 1.4), look: () => hopper.pos.clone().add(V(0.2, 1.0, 0.1)), mm: 35, dur: 1.4, ap: 0.3 });
      W.hPt.copy(hopper.pos).add(V(0.35, 0.95, 0.1)); await L.tween(0.5, k => { W.hR = k; }); au().ev.keys(0.4); await L.wait(0.5); au().ev.papers(); await L.tween(0.3, k => { W.hR = 1 - k; });
      hopper.play('radio'); au().ev.static_(0.5);
      // 镜头沿车锁移到远处地面：地窖上方的湿泥仍冒热气
      await L.shot({ pos: V(C.x - 1.1, 1.1, C.z + 1.0), pos2: V(C.x - 0.6, 1.2, C.z - 1.6), look: V(C.x - 1.0, 0.95, C.z), look2: V(16, 0.6, -335), mm: 50, mm2: 32, dur: 3.2, ap: 0.25 });
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.7, 0.0, 0.8)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '钥匙和证据都在。到田边了，我下车走。');
      au().ev.radio();
      await L.say('乔伊斯', '我在线上。');
      au().ev.radioEnd();
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  // ---------------------------------------------------------------- 驾驶
  const carCam = (dt, camera, post) => {
    const C = W.car, fx = Math.sin(C.yaw), fz = Math.cos(C.yaw);
    const want = _a.set(C.x - fx * 6.4, 2.5, C.z - fz * 6.4);
    if (!W.camP) W.camP = want.clone(); W.camP.lerp(want, Math.min(1, dt * 5));
    camera.position.copy(W.camP); camera.up.set(0, 1, 0);
    camera.lookAt(_b.set(C.x + fx * 7, 1.0, C.z + fz * 7));
    const fov = 58 + clamp(C.v / 19, 0, 1) * 8; camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
    post.uniforms.uAperture.value = 0.02; post.uniforms.uFocus.value = 8;
  };
  function startDriveCam() { L.canMove = false; L.camMode = 'custom'; L.customCam = carCam; W.camP = null; }
  async function segment(n, title, preview, tip, endZ) {
    W.seg = n;
    // 摇臂先给视线外的道路机关轮廓，再回到可驾驶机位
    await L.cine(async () => {
      await L.shot({ pos: preview[0], pos2: preview[0].clone().add(V(0, -1.5, -8)), look: preview[1], mm: 26, dur: 2.4, ap: 0.05 });
    });
    W.driving = true; startDriveCam(); hud.classList.add('on'); segEl.textContent = title;
    L.hintFlash(tip, 3.2);
    if (n === 1) L.hint('W 油门 · S 刹车 · A / D 转向');
    L.engineGain = 0.3;
    await L.until(() => W.car.z < endZ);
    L.hint('');
  }
  function damage(k, n, msg) {
    if ((W.hitT[k] || 0) > L.t) return; W.hitT[k] = L.t + 1.0;
    W.car.hp -= n; L.shake = Math.max(L.shake, 0.1 + n / 200); au().ev.thud(); au().ev.cartHit && au().ev.cartHit(0.8);
    if (msg) L.hintFlash(msg, 1.6);
  }
  function updateDrive(dt) {
    const C = W.car;
    const thr = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const st = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
    const vmax = W.park ? 6 : 19;
    if (thr > 0) C.v = Math.min(vmax, C.v + dt * (C.v < 8 ? 7.5 : 4.2)); else if (thr < 0) C.v = Math.max(-4, C.v - dt * (C.v > 0 ? 15 : 4)); else C.v *= Math.max(0, 1 - dt * 0.45);
    if (C.v > vmax) C.v = Math.max(vmax, C.v - dt * 10);
    C.steer += (st - C.steer) * Math.min(1, dt * 5);
    C.yaw += C.steer * dt * clamp(C.v / 6, -1, 1) * 1.1;
    C.yaw = Math.PI + clamp(angWrap(C.yaw - Math.PI), -0.7, 0.7);
    C.x += Math.sin(C.yaw) * C.v * dt; C.z += Math.cos(C.yaw) * C.v * dt;
    if (C.z > -5) { C.z = -5; C.v = Math.min(C.v, 0); }
    if (W.gateDown && C.z > P.gateZ - 2.2) { C.z = P.gateZ - 2.2; C.v = Math.min(C.v, 0); }
    if (W.park && C.z < P.tapeZ + 2.6) { C.z = P.tapeZ + 2.6; C.v = 0; if (!W.said.tape) { W.said.tape = true; L.hintFlash('警戒线 — 停在这儿', 1.6); } }
    placeCar();
    L.engineSpeed = 1 + Math.abs(C.v) * 0.32;
    if (K.failOn || W.park) return;
    const cp = W.seg === 1 ? 'drive' : W.seg === 2 ? 'seg2' : 'seg3';
    // 偏离本段边界
    if (Math.abs(C.x - P.roadX) > P.roadHalf + 0.35) { K.fail('偏离了封闭路段 — 回到这一段的起点', cp); return; }
    const hit = (x, z, hw, hd) => Math.abs(C.x - x) < hw + CAR_HALF[0] && Math.abs(C.z - z) < hd + CAR_HALF[1];
    P.plates.forEach(([x, z, w, d], i) => { if (hit(x, z, w / 2, d / 2)) { damage('p' + i, 20, '撞上了抬起的接板'); C.v *= 0.35; C.z += Math.sign(z - C.z) * -0.4; } });
    P.movers.forEach((o, i) => { const mx = P.roadX + o.amp * Math.sin(L.t * o.sp + o.ph); S.movers[i].position.x = mx; if (hit(mx, o.z, o.w / 2, 0.15)) { damage('m' + i, 24, '撞上了移动障板'); C.v = Math.min(C.v, 2.5); C.z = o.z + 2.7; } });
    P.chicane.forEach(([x, z, w, d], i) => { if (hit(x, z, w / 2, d / 2)) { damage('c' + i, 16, '刮到了弯道护栏'); C.v *= 0.5; C.x += Math.sign(C.x - x) * 0.25; } });
    if (C.hp <= 0) { C.hp = 0; K.fail('车撑不住了 — 从这一段的起点重来', cp); return; }
    // 跟车：照 re3 CarAI —— 前车 RAMPLAYER（近了就直接撞）、后车 BLOCKPLAYER（抢到前面截停）；30 m 内转近身、50 m 外回远档
    C.vmax = vmax;
    W.vans.forEach((v, i) => {
      if (!v.vis || v.st !== 'chase') return;
      const ch = VC[i]; ch.on = true;
      ch.update(dt, () => { damage('ram' + i, 10, '白车撞上来了'); C.v = Math.min(vmax, C.v + 2.0); L.shake = 0.18; });
      ch.x = clamp(ch.x, P.roadX - P.roadHalf + 0.9, P.roadX + P.roadHalf - 0.9);
      v.x = ch.x; v.z = ch.z; v.yaw = ch.yaw; v.gap = v.z - C.z;
    });
    placeVans();
    hpEl.style.width = clamp(C.hp, 0, 100) + '%'; hpEl.style.background = C.hp < 35 ? '#e8603a' : '#7ad07a';
    vanEl.style.width = (W.vans[0] && W.vans[0].vis ? clamp(1 - (W.vans[0].gap - 3) / 14, 0, 1) * 100 : 0) + '%';
  }
  // ---------------------------------------------------------------- 每帧
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    if (W.driving && !L.inCine) updateDrive(dt);
    else if (L.phase === 'm28-3' || L.phase === 'm28-2') P.movers.forEach((o, i) => { S.movers[i].position.x = P.roadX + o.amp * Math.sin(L.t * o.sp + o.ph); });
    if (W.hR > 0.01) reach(hopper, HR, W.hPt, W.hR, 'r');
    if (W.dR > 0.01) reach(disp, DR, W.dPt, W.dR, 'r');
    // 证据和钥匙没拿全就出了值班室
    if (L.phase === 'm28-1' && L.canMove && !K.failOn && hopper.pos.x > 6.3 && !(W.env && W.kit && W.matched)) K.fail('北门的钥匙和调查记录还在值班台上 — 先布好点位、带齐东西再走', 'desk');
    K.postAnim();
  }

  L.start(api.from || 'desk');
  return L;
}

// =====================================================================
//  m29 · 南瓜地（霍普）17:55
// =====================================================================
function levelM29(api) {
  const P = SP.m29;
  const CPS = ['field', 'marks', 'hatch', 'stairs'];
  let L, K;
  const W = { said: {}, lights: false, scratch: false, vineDone: false, photo: false, flap: false, ropeGo: false, rope: false, wedgeGo: false, downGo: false, hR: 0, hPt: V() };
  const cfg = baseCfg('m29', CPS, {
    expoIn: 1.0, expoOut: 2.6, torchI: 30, photoMax: 12, photoMiss: '没拍到轮痕的交叉点 — 靠近一点，把两道轮痕交叉的地方放在取景框中间',
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { lights: W.lights, scratch: W.scratch, vineDone: W.vineDone, photo: W.photo, flap: W.flap, rope: W.rope }, hopper: hopper.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatField, beatMarks, beatHatch, beatStairs], 'm30', 'm29');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const hopper = L.actor('hopper', { player: true, name: '霍普' });
  L.setPlayer(hopper); L.speakers = { '霍普': hopper };
  const HR = armRig(hopper, 'r');
  const mark = makeMarker(L);
  S.car.position.set(P.car[0], 0, P.car[1]); S.car.rotation.y = Math.PI;
  S.solids.push([P.car[0] - 1.0, P.car[1] - 2.3, P.car[0] + 1.0, P.car[1] + 2.3]);
  // 远处雾里的灰影（怪物形体不露出来）
  const shade = makeMonster(); shade.scale.setScalar(1.05); shade.visible = false; shade.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.setHex(0x0a0a0c); } }); L.scene.add(shade);
  const VINE0 = S.vine.scale.clone(), VP0 = S.vinePumpkin.position.clone();
  L.warmViews = views([[-6.2, 0.45, 3.0, 2.0, 0.3, -14], [-1.2, 1.3, 2.2, 3.0, 0.2, -20], [5.0, 0.6, -9.0, 4.35, 0.02, -12.5], [6.8, 0.5, -10.4, 5.0, 0.05, -12.2],
    [5.6, 0.7, -17.4, 4.3, 0.02, -18.6], [0.2, 0.8, -25.6, 1.0, 0.4, -26.9], [3.6, 1.6, -29.4, 2.0, 0.3, -33.2], [2.0, 2.4, -31.6, 2.0, -0.6, -33.6], [9, 1.2, -32, 9, 1.2, -38]]);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    hopper.release(); hopper.show(true); hopper.yOff = 0; hopper.want = null;
    W.said = {}; W.hR = 0; W.ropeGo = false; W.wedgeGo = false; W.downGo = false;
    W.scratchGo = false; W.flapGo = false;
    L.torchAllowed = true; L.vfAllowed = false; L.photoTargets = []; if (L.mode === 'vf') L.setVF(false);
    S.vine.scale.copy(VINE0); S.vinePumpkin.position.copy(VP0);
    S.flap.rotation.z = 0; S.rope.visible = false; S.ash.visible = false; S.hatchDoor.rotation.z = 0.2; shade.visible = false;
    W.lights = at > 0 && W.lights; S.headL.intensity = W.lights ? 26 : 0;
    W.scratch = at >= 1; W.vineDone = at >= 2; W.photo = at >= 2; W.flap = at >= 3; W.rope = at >= 3;
    if (W.flap) S.flap.rotation.z = -1.45;
    if (at === 0) { hopper.place(P.hope0[0], P.hope0[1], Math.PI); state.yaw = 0.3; state.pitch = -0.25; L.torchOn = false; }
    else if (at === 1) { hopper.place(4.6, -10.2, Math.PI); state.yaw = 0; state.pitch = -0.3; L.torchOn = true; }
    else if (at === 2) { hopper.place(3.2, -22.5, Math.PI); state.yaw = 0.2; state.pitch = -0.2; L.torchOn = true; }
    else { hopper.place(2.0, -31.0, Math.PI); state.yaw = 0; state.pitch = -0.3; L.torchOn = true; S.hatchDoor.rotation.z = 0.9; }
    hopper.overlay(L.torchOn ? 'flashlight' : null);
    L.dynSolids = () => [];
  }
  // ---------------------------------------------------------------- 29A【可玩】田埂低机位：车灯作可交互的大光源
  async function beatField(first) {
    L.phase = 'm29-A'; L.cp = 'field';
    if (first) { au().fade('wind', 0.22, 2); await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '南瓜地', '霍金斯镇外 · 南瓜地 · 11 月 9 日 17:55');
      au().ev.carDoor(false);
      await L.shot({ pos: V(-6.2, 0.42, 3.2), pos2: V(-5.8, 0.48, 2.4), look: V(1.0, 0.4, -6), look2: V(3.0, 0.3, -14), mm: 24, mm2: 26, dur: 3.2, ap: 0.06 });
      L.cardOff();
      // 雨靴陷入被翻过的松泥
      await L.shot({ pos: () => hopper.pos.clone().add(V(0.8, 0.25, -0.6)), look: () => hopper.pos.clone().add(V(0, 0.1, 0)), mm: 50, dur: 1.2, ap: 0.6, focus: 0.9 });
      au().ev.step(false, 0.6); au().ev.drag();
    });
    handsFree(L); state.yaw = 0.3;
    L.objective('查看被翻过的泥地<br><small>车边按 E 打开车灯 · 或 F 手电 · 田埂上走得稳，泥里会陷</small>');
    L.hint('F 手电'); setTimeout(() => { if (L.phase === 'm29-A') L.hint(''); }, 4000);
    L.addInteract({ pos: V(P.car[0] - 1.1, 1.1, P.car[1] - 0.6), r: 1.9, cone: 1.4, label: '打开车灯', on: () => !W.lights, use: () => { W.lights = true; au().ev.lockClick(); L.tween(0.4, k => { S.headL.intensity = 26 * k; }).catch(() => {}); } });
    L.addInteract({ pos: V(4.35, 0.2, -12.2), r: 2.4, cone: 1.1, label: '看泥里的痕迹', on: () => !W.scratch, use: () => { W.scratchGo = true; } });
    mark(V(4.35, 0.6, -12.0));
    await L.until(() => W.scratchGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      hopper.face(4.35, -12.2);
      await L.shot({ pos: V(5.1, 0.55, -8.6), pos2: V(4.9, 0.5, -10.4), look: V(4.2, 0.02, -9.5), look2: V(4.35, 0.02, -12.6), mm: 40, dur: 2.6, ap: 0.5, focus: 2.0 });
    });
    W.scratch = true;
    L.toast('两条平行的刮痕，在半路并成了一双足印');
    L.cp = 'marks';
  }
  // ---------------------------------------------------------------- 29B【混合】横移物证近景：藤蔓、靴印进焦；拍下轮痕交叉点
  async function beatMarks(first) {
    L.phase = 'm29-B'; L.cp = 'marks';
    if (first) { au().fade('wind', 0.22, 2); await boot(L, api, 1000); }
    handsFree(L);
    L.objective('顺着沟往里走');
    mark(V(P.vine[0], 0.6, P.vine[1]));
    await L.until(() => Math.hypot(hopper.pos.x - P.vine[0], hopper.pos.z - P.vine[1]) < 2.4);
    mark(null); L.canMove = false;
    await L.cine(async () => {
      // 一条南瓜藤抽紧，拖过尚完整的果梗
      await L.shot({ pos: V(P.vine[0] + 1.3, 0.45, P.vine[1] + 1.2), pos2: V(P.vine[0] + 0.4, 0.4, P.vine[1] + 1.5), look: V(P.vine[0] - 0.6, 0.06, P.vine[1] - 0.3), mm: 45, dur: 2.4, ap: 0.7, focus: 1.6 });
      au().ev.drag(); au().ev.creak(0.4);
      await L.tween(0.8, k => { S.vine.scale.set(VINE0.x * (1 - 0.12 * k), VINE0.y, VINE0.z); S.vinePumpkin.position.set(VP0.x + 0.45 * k, VP0.y, VP0.z + 0.2 * k); });
      // 旁边还有新靴印和标着实验室管理号的运输轮痕
      await L.shot({ pos: V(P.prints[0] + 0.6, 0.6, P.prints[1] + 2.2), pos2: V(P.prints[0] + 0.2, 0.55, P.prints[1] + 0.6), look: V(P.prints[0] - 0.8, 0.02, P.prints[1] + 1.0), look2: V(P.prints[0] - 0.4, 0.05, P.prints[1] - 0.3), mm: 45, dur: 2.6, ap: 0.7, focus: 1.2 });
      await L.shot({ pos: () => hopper.head(V()).add(V(0.7, 0.0, -0.8)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '有人来得比我们早。又有人跑得比我们快。');
    });
    W.vineDone = true;
    handsFree(L);
    L.vfAllowed = true;
    L.photoTargets = [{ id: 'cross', pos: V(P.prints[0] - 0.6, 0.05, P.prints[1]), maxD: 4.5, minD: 0.6, frame: 0.4, label: '运输轮痕交叉点 · HNL-SEC 04', onShot: () => { W.photo = true; } }];
    L.objective('把两道轮痕的交叉点拍照存证<br><small>右键或 C 举相机 · 左键快门</small>');
    mark(V(P.prints[0] - 0.6, 0.5, P.prints[1]));
    await L.until(() => W.photo);
    mark(null); await L.wait(0.7); if (L.mode === 'vf') L.setVF(false); L.vfAllowed = false;
    L.toast('▸ 轮痕交叉点已存证');
    L.cp = 'hatch';
  }
  // ---------------------------------------------------------------- 29C【可玩】手电扇面控制：遮泥板、警示牌、转接口、红线、井绳
  async function beatHatch(first) {
    L.phase = 'm29-C'; L.cp = 'hatch';
    if (first) { au().fade('wind', 0.22, 2); await boot(L, api, 1000); }
    handsFree(L);
    L.objective('掀开沟尽头的遮泥板');
    mark(V(P.flap[0], 0.9, P.flap[1]));
    L.addInteract({ pos: V(P.flap[0], 0.4, P.flap[1]), r: 1.7, cone: 1.3, label: '调转遮泥板', on: () => !W.flap, use: () => { W.flapGo = true; } });
    await L.until(() => W.flapGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      hopper.face(P.flap[0], P.flap[1]); hopper.play('pickup');
      await L.shot({ pos: V(P.flap[0] + 1.3, 0.75, P.flap[1] + 1.2), look: V(P.flap[0], 0.35, P.flap[1] - 0.1), mm: 40, dur: 0.1, ap: 0.5 });
      await L.wait(0.5); au().ev.drag();
      await L.tween(0.7, k => { S.flap.rotation.z = -1.45 * ease(k); });
      au().ev.thud();
      await L.shot({ pos: V(P.flap[0] + 0.5, 0.55, P.flap[1] + 0.9), look: V(P.flap[0], 0.4, P.flap[1] - 0.15), mm: 55, dur: 1.4, ap: 0.6, focus: 1.0 });
    });
    W.flap = true;
    L.toast('旧检修线 · 禁止开挖 — HNL MAINT. LINE 7');
    handsFree(L);
    L.objective('看看地窖口<br><small>脚边的转接口还在供能 · 门框后面的红线</small>');
    mark(V(P.hatch[0], 1.0, P.hatch[1] + 1.4));
    L.addInteract({ pos: V(P.hatch[0] + 0.3, 0.7, P.hatch[1] + 1.2), r: 1.8, cone: 1.4, label: '把井绳放进开口', on: () => !W.rope, use: () => { W.ropeGo = true; } });
    await L.until(() => W.ropeGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      hopper.face(P.hatch[0], P.hatch[1]);
      // 红线间歇闭合成圈，风声随之骤变
      await L.shot({ pos: V(P.hatch[0] + 1.6, 1.4, P.hatch[1] + 2.2), look: V(P.hatch[0], 0.3, P.hatch[1]), mm: 35, dur: 1.4, ap: 0.3 });
      S.rope.visible = true; S.rope.position.set(0, 0.6, 0);
      await L.tween(1.0, k => { S.rope.position.y = lerp(0.6, 0, k); });
      au().fade('wind', 0.5, 0.3); S.ring.material.emissiveIntensity = 4; au().ev.sting();
      // 远处的灰影在蒸汽里掠过（看不清形体）
      shade.visible = true; shade.position.set(10, 0, -37); shade.rotation.y = -Math.PI / 2;
      await L.shot({ pos: V(P.hatch[0] + 0.6, 1.5, P.hatch[1] + 3.0), look: V(9, 1.2, -37), mm: 50, dur: 0.1, ap: 0.2 });
      await L.tween(1.4, k => { shade.position.x = lerp(10, 6, k); });
      shade.visible = false; au().fade('wind', 0.22, 1.2); S.ring.material.emissiveIntensity = 2.2;
      // 抽回时绳端挂着对侧暗色的灰屑
      await L.shot({ pos: V(P.hatch[0] + 0.9, 1.15, P.hatch[1] + 1.8), look: V(P.hatch[0] + 0.3, 0.8, P.hatch[1] + 1.0), mm: 55, dur: 0.1, ap: 0.6, focus: 1.0 });
      await L.tween(1.0, k => { S.rope.position.y = lerp(0, 0.4, k); });
      S.ash.visible = true; S.ash.position.set(P.hatch[0] + 0.2, 0.75, P.hatch[1] + 0.9);
      await L.wait(0.8);
      hopper.play('radio'); au().ev.radio();
      await L.shot({ pos: () => hopper.head(V()).add(V(0.7, 0.0, 0.8)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '地窖这条有实体通道。田里别放人进来。');
      au().ev.radioEnd();
    });
    W.rope = true;
    L.toast('▸ 地窖转接口已报给调度');
    L.cp = 'stairs';
  }
  // ---------------------------------------------------------------- 29D【演出 6 秒】俯视地窖梯，灯束慢一拍越过最后一级
  async function beatStairs(first) {
    L.phase = 'm29-D'; L.cp = 'stairs';
    if (first) { au().fade('wind', 0.22, 2); await boot(L, api, 1000); }
    L.canMove = false;
    await L.cine(async () => {
      // 霍普折回门外，用楔块把门限定在半开位
      hopper.walkTo(P.hatch[0] - 1.1, P.hatch[1] + 1.4, 0.9); await L.wait(1.0); hopper.face(P.hatch[0] - 1.0, P.hatch[1] + 0.9);
      await L.shot({ pos: V(P.hatch[0] - 2.4, 0.9, P.hatch[1] + 2.4), look: V(P.hatch[0] - 0.8, 0.5, P.hatch[1] + 0.6), mm: 35, dur: 0.1, ap: 0.3 });
      hopper.play('pickup'); await L.wait(0.5); au().ev.creak(0.6);
      await L.tween(0.8, k => { S.hatchDoor.rotation.z = lerp(0.2, 0.9, ease(k)); }); au().ev.thud();
      // 远处电台里传来调度员确认，然后声音被第一声地窖里的呼吸截断
      au().ev.static_(0.8); await L.wait(0.8);
      await L.shot({ pos: V(P.hatch[0], 2.6, P.hatch[1] + 0.6), look: V(P.hatch[0], -0.8, P.hatch[1] - 0.5), mm: 28, dur: 2.4, ap: 0.2 });
      au().ev.radioEnd(); au().ev.breath && au().ev.breath(1.0); L.shake = 0.03;
      await L.wait(1.2);
    });
    // 画面原构图交回操控
    handsFree(L);
    L.objective('下地窖');
    mark(V(P.hatch[0], 0.9, P.hatch[1] + 0.6));
    L.addInteract({ pos: V(P.hatch[0], 0.5, P.hatch[1] + 0.5), r: 1.8, cone: 1.4, label: '顺着梯子下去', use: () => { W.downGo = true; } });
    await L.until(() => W.downGo);
    L.clearInteract(); mark(null); L.canMove = false;
    L.fade(true, 900); await L.wait(1.0);
  }
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    // 泥里陷：离开田埂就走得慢
    const onRidge = Math.abs(hopper.pos.x - P.ridgeX) < 0.7;
    cfg.walkSpeed = onRidge ? 1.5 : 1.05; cfg.runSpeed = onRidge ? 3.6 : 2.2;
    // 转接口的灯、红线间歇闭合成圈
    S.adLamp.material.emissiveIntensity = 1.5 + Math.max(0, Math.sin(L.t * 3)) * 2;
    const cyc = (L.t % 4.2) / 4.2; S.ring.material.opacity = cyc < 0.35 ? 0.95 : 0.25 + Math.random() * 0.15;
    if (W.hR > 0.01) reach(hopper, HR, W.hPt, W.hR, 'r');
    // 走到田外的界外（地图边界）就提醒（不会失败，也不会卡住）
    if (L.canMove && (hopper.pos.x > 12.5 || hopper.pos.x < -12.5) && !W.said.edge) { W.said.edge = true; L.hintFlash('这边是田外 — 沟在中间', 2); }
    K.postAnim();
  }

  L.start(api.from || 'field');
  return L;
}

// =====================================================================
//  m30 · 地窖里（霍普）18:10
// =====================================================================
function levelM30(api) {
  const P = SP.m30;
  const CPS = ['ladder', 'watch', 'retreat'];
  let L, K;
  const W = { said: {}, obsGo: null, crawl: false, lookT: 0, signDown: false, baffleGo: false, baffle: false, climbGo: false, monster: 'hide', mT: 0, drops: [], dropAcc: 0, last: null, hR: 0, hPt: V(), hurt: false };
  const cfg = baseCfg('m30', CPS, {
    expoIn: 1.5, camIn: 1.85, torchI: 28, walkSpeed: 1.3, runSpeed: 3.2,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { monster: W.monster, signDown: W.signDown, baffle: W.baffle, drops: W.drops.length, hurt: W.hurt }, mon: S.monster.position.toArray().map(v => +v.toFixed(2)), hopper: hopper.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatLadder, beatWatch, beatRetreat], 'm31', 'm30');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au, cam = api.camera;
  const hopper = L.actor('hopper', { player: true, name: '霍普' });
  L.setPlayer(hopper); L.speakers = { '霍普': hopper };
  const HR = armRig(hopper, 'r'), HL = armRig(hopper, 'l');
  const wound = forearmWrap(hopper, 0x5a0a0a, 0.045, 0.85); if (wound) wound.visible = false;
  const mark = makeMarker(L);
  const MON = S.monster, MU = MON.userData;
  const flashFix = { pos: V(0, 2.2, -2), color: 0xe8f0ff, I: 0, power: 1, r: 0.06, lensE: 0 }; S.fixtures.push(flashFix);
  const dropM = new THREE.MeshStandardMaterial({ color: 0x5a0606, roughness: 0.3 });
  const SIGN0 = S.markSign.position.clone(), GLOVE0 = V(0.3, 0.84, -3.4);
  L.warmViews = views([[-2.6, 0.35, 3.4, -2.6, 1.4, 0], [-2.2, 1.5, 3.0, -1.0, 1.0, -3.0], [-1.7, 1.3, -0.6, 0, 1.0, -4.5], [2.2, 0.9, -2.2, 0.2, 1.0, -4.4],
    [0.4, 1.3, -1.6, 0.9, 0.85, -3.3], [1.6, 1.4, -1.8, 3.6, 1.2, -3.0], [-0.6, 1.6, 1.8, 1.2, 1.4, 3.0], [-2.6, 2.6, 4.2, -1.0, 0.6, 1.0]]);
  function placeMon(x, z, yaw) { MON.position.set(x, 0, z); MON.rotation.y = yaw; }
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    hopper.release(); hopper.show(true); hopper.yOff = 0; hopper.want = null;
    W.said = {}; W.obsGo = null; W.lookT = 0; W.baffleGo = false; W.climbGo = false; W.hR = 0; W.mT = 0;
    W.crawlGo = false; if (at === 0) W.crawl = false;
    for (const d of W.drops) L.scene.remove(d.m); W.drops = []; W.dropAcc = 0; W.last = null;
    L.torchAllowed = true; L.torchOn = true; hopper.overlay('flashlight');
    S.markSign.position.copy(SIGN0); S.markSign.rotation.set(0, 0, 0);
    S.cloth.position.set(P.cloth0[0], 0.83, P.cloth0[1]); S.blood.visible = false; S.glove.position.copy(GLOVE0); S.glove.rotation.set(0, 0, 0);
    S.baffle.scale.y = 0.18; W.baffle = false;
    MON.visible = false; placeMon(0, -4.4, 0); MU.neck.rotation.set(0, 0, 0);
    W.hurt = at >= 2; if (wound) wound.visible = W.hurt;
    W.signDown = at >= 2;
    if (at === 0) { hopper.place(P.ladder[0], P.ladder[1] - 0.6, Math.PI); state.yaw = 0; state.pitch = -0.1; W.monster = 'hide'; }
    else if (at === 1) { hopper.place(P.obsA[0], P.obsA[1], Math.PI); state.yaw = 0.2; state.pitch = -0.05; W.monster = 'hide'; }
    else {
      hopper.place(0.4, -1.2, 0); state.yaw = Math.PI; state.pitch = -0.1;
      S.cloth.position.set(P.cloth1[0], 0.83, P.cloth1[1]); S.blood.visible = true; S.blood.position.set(P.cloth1[0], 0.835, P.cloth1[1]);
      S.markSign.position.set(P.sign[0] - 0.1, 0.03, P.sign[1]); S.markSign.rotation.set(-Math.PI / 2, 0, 0.4);
      S.glove.position.set(0.9, 0.02, -3.0);
      MON.visible = true; placeMon(P.cloth1[0] - 0.2, P.cloth1[1] + 0.6, Math.PI); W.monster = 'cloth';
    }
    L.dynSolids = () => (W.baffle ? [[P.baffle.x0, P.baffle.z - 0.05, P.baffle.x1, P.baffle.z + 0.05]] : []);
  }
  // ---------------------------------------------------------------- 30A【可玩】顺梯下到小腿高度再抬到过肩；冷却柜一明一灭；落灰
  async function beatLadder(first) {
    L.phase = 'm30-A'; L.cp = 'ladder';
    if (first) { au().fade('hvac', 0.05, 2); await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '地窖里', '南瓜地 · 地窖 · 11 月 9 日 18:10');
      await L.shot({ pos: V(P.ladder[0] + 0.3, 0.3, P.ladder[1] - 0.9), pos2: () => hopper.head(V()).add(V(0.4, 0.15, 1.6)), look: V(P.ladder[0], 0.25, P.ladder[1] - 2), look2: () => hopper.head(V()).add(V(0.1, -0.35, -2.4)), mm: 24, mm2: 30, dur: 3.6, ap: 0.08 });
      L.cardOff();
      // 左上方落下一粒灰，接着是一串
      au().ev.scrape(0.15);
      await L.shot({ pos: V(-1.2, 1.2, -1.2), look: V(-2.2, 1.8, -3.2), mm: 40, dur: 1.6, ap: 0.3 });
    });
    handsFree(L); state.yaw = 0;
    L.objective('找个地方看清闸板那边<br><small>借冷却柜的影子 · 或从低货架下面绕过去</small>');
    L.addInteract({ pos: V(P.obsA[0], 1.0, P.obsA[1]), r: 1.4, cone: 1.4, label: '在柜影后观察', use: () => { W.obsGo = 'A'; } });
    L.addInteract({ pos: V(P.shelf[0] - 0.4, 0.5, P.shelf[1] + 1.2), r: 1.4, cone: 1.4, label: '从低货架下钻过去', on: () => !W.crawl, use: () => { W.crawlGo = true; } });
    L.addInteract({ pos: V(P.obsB[0], 1.0, P.obsB[1]), r: 1.3, cone: 1.4, label: '从货架下看过去', on: () => W.crawl, use: () => { W.obsGo = 'B'; } });
    await L.until(() => {
      if (W.crawlGo && !W.crawl) { W.crawlGo = false; crawlShelf(); }
      return !!W.obsGo;
    });
    L.clearInteract();
    L.cp = 'watch';
  }
  async function crawlShelf() {
    L.canMove = false;
    await Promise.race([hopper.walkTo(P.shelf[0] - 0.45, P.shelf[1] + 1.35, 0.8), L.wait(1.5)]); hopper.faceYaw(Math.PI);
    hopper.play('crawl'); au().ev.drag();
    await L.tween(5.3, k => { hopper.pos.x = P.shelf[0] - 0.45 + 0.1 * k; hopper.pos.z = lerp(P.shelf[1] + 1.35, P.obsB[1] + 0.2, ease(k)); }).catch(() => {});
    W.crawl = true; hopper.release(); handsFree(L);
  }
  // ---------------------------------------------------------------- 30B【混合】先听后见：怪物只在一次闪光中露出全身；前臂擦伤、湿布引开它
  async function beatWatch(first) {
    L.phase = 'm30-B'; L.cp = 'watch';
    if (first) { au().fade('hvac', 0.05, 2); await boot(L, api, 1000); }
    L.toast('▸ 检查点 · 观察口前');
    L.canMove = false;
    const ox = hopper.pos.x, oz = hopper.pos.z;
    await L.cine(async () => {
      // 先听：呼吸、刮擦
      await L.shot({ pos: () => hopper.head(V()).add(V(0.35, 0.05, 0.6)), look: V(0, 1.2, -4.5), mm: 35, dur: 1.4, ap: 0.25 });
      au().ev.breath && au().ev.breath(0.9); await L.wait(0.7); au().ev.scrape(0.6); await L.wait(0.6);
      // 一次闪光里看见全身：它扑近挡板
      MON.visible = true; placeMon(0.2, -4.3, 0); W.monster = 'lunge';
      flashFix.pos.set(0.4, 2.0, -3.2); flashFix.I = 9; au().ev.sting(); L.shake = 0.08;
      await L.shot({ pos: V(ox + 0.9, 1.4, oz + 1.4), look: V(0.3, 1.4, -3.6), mm: 28, dur: 0.1, ap: 0.08 });
      await L.tween(0.35, k => { MON.position.z = lerp(-4.3, oz - 1.3, ease(k)); MON.position.x = lerp(0.2, ox * 0.6, k); flashFix.I = 9 * (1 - k); });
      // 翘起的铁条擦过霍普前臂
      au().ev.clang(0.6); au().ev.slip(); L.shake = 0.14; W.hurt = true; if (wound) wound.visible = true;
      await L.shot({ pos: () => hopper.pos.clone().add(V(0.55, 1.1, 0.5)), look: () => hopper.pos.clone().add(V(0.1, 1.0, -0.1)), mm: 55, dur: 0.1, ap: 0.6, focus: 0.6 });
      hopper.play('fear'); await L.wait(0.6);
      await L.tween(0.5, k => { MON.position.z = lerp(oz - 1.3, -3.9, k); });
      // 他收住一声喘，把手压在旁边的破布上
      hopper.walkTo(P.cloth0[0] - 0.55, P.cloth0[1] + 0.55, 0.9); await L.wait(0.9); hopper.face(P.cloth0[0], P.cloth0[1]);
      W.hPt.set(P.cloth0[0], 0.86, P.cloth0[1]); await L.tween(0.4, k => { W.hR = k; });
      S.blood.visible = true; S.blood.position.set(P.cloth0[0], 0.835, P.cloth0[1]);
      await L.shot({ pos: V(P.cloth0[0] + 0.5, 1.15, P.cloth0[1] + 0.6), look: V(P.cloth0[0], 0.83, P.cloth0[1]), mm: 55, dur: 1.2, ap: 0.6, focus: 0.75 });
      await L.tween(0.3, k => { W.hR = 1 - k; });
      // 怪物停住，头朝沾血的布转过去
      W.monster = 'sniff';
      await L.shot({ pos: V(-1.4, 1.1, -2.0), look: () => MON.position.clone().add(V(0, 1.9, 0)), mm: 40, dur: 1.6, ap: 0.25, subject: MON });
      // 湿布从台沿滑向右；怪物放开身前染灰的手套，沿新落点猛地追去
      await L.tween(1.0, k => { S.cloth.position.x = lerp(P.cloth0[0], P.cloth1[0], ease(k)); S.cloth.position.z = lerp(P.cloth0[1], P.cloth1[1], k); S.blood.position.x = S.cloth.position.x; S.blood.position.z = S.cloth.position.z; });
      await L.tween(0.4, k => { S.glove.position.y = lerp(0.84, 0.02, k * k); S.glove.rotation.z = k * 1.4; }); au().ev.thud();
      W.monster = 'chase';
    });
    handsFree(L); state.yaw = -Math.PI / 2 + 0.3;
    L.objective('把手电移向右边');
    const t0 = L.t;
    await L.until(() => {
      const p = V(P.sign[0], 1.4, P.sign[1]), on = p.distanceTo(cam.position) < 9 && p.clone().sub(cam.position).normalize().dot(cam.getWorldDirection(V())) > Math.cos(0.18);
      W.lookT = on && L.torchOn ? W.lookT + 1 / 60 : 0;
      if (L.t - t0 > 9 && !W.said.right) { W.said.right = true; L.hintFlash('右边 — 它往湿布那边去了', 2); }
      if (L.t - t0 > 18) K.fail('手电一直没照过去 — 它在暗处绕回来了', 'watch');
      return W.lookT > 0.5;
    });
    L.canMove = false; L.objective('');
    await L.cine(async () => {
      // 照见它转身撞掉的标记牌
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.3, 0.05, 0.4)), look: V(P.sign[0], 1.2, P.sign[1]), mm: 40, dur: 0.1, ap: 0.2 });
      MON.position.set(P.cloth1[0] - 0.2, 0, P.cloth1[1] + 0.6); MON.rotation.y = Math.PI / 2;
      await L.tween(0.35, k => { MON.rotation.y = lerp(Math.PI / 2, Math.PI, k); });
      au().ev.clang(0.8);
      await L.tween(0.6, k => { S.markSign.position.set(lerp(P.sign[0], P.sign[0] - 0.1, k), lerp(1.4, 0.03, k * k), P.sign[1]); S.markSign.rotation.set(-Math.PI / 2 * k, 0, 0.4 * k); });
      W.signDown = true; W.monster = 'cloth';
      await L.wait(0.6);
    });
    L.cp = 'retreat';
  }
  // ---------------------------------------------------------------- 30C【可玩】应急撤退：吊链活动挡片；它追新鲜的血印，慢一拍
  async function beatRetreat(first) {
    L.phase = 'm30-C'; L.cp = 'retreat';
    if (first) { au().fade('hvac', 0.05, 2); await boot(L, api, 1000); }
    handsFree(L);
    L.objective('趁它停在红线外，放下吊链的活动挡片，再从梯子撤<br><small>伤口在滴血 — 它追新鲜的血印</small>');
    W.mT = 0; W.monster = 'cloth';
    mark(V(P.baffle.x0 - 0.05, 1.6, P.baffle.z + 0.1));
    L.addInteract({ pos: V(P.baffle.x0 - 0.05, 1.3, P.baffle.z + 0.1), r: 1.5, cone: 1.4, label: '放下吊链挡片', on: () => !W.baffle, use: () => { W.baffleGo = true; } });
    L.addInteract({ pos: V(P.ladder[0], 1.2, P.ladder[1] - 0.2), r: 1.4, cone: 1.4, label: '爬上梯子', use: () => { W.climbGo = true; } });
    await L.until(() => {
      if (W.baffleGo && !W.baffle) { W.baffleGo = false; W.baffle = true; au().ev.keys(0.5); au().ev.creak(0.8); L.tween(0.35, k => { S.baffle.scale.y = lerp(0.18, 1, k * k); }).then(() => { au().ev.clang(1); L.shake = 0.06; }).catch(() => {}); mark(V(P.ladder[0], 1.6, P.ladder[1] - 0.2)); }
      return W.climbGo;
    });
    L.clearInteract(); mark(null); L.canMove = false; L.objective('');
    await L.cine(async () => {
      await Promise.race([hopper.walkTo(P.ladder[0], P.ladder[1] - 0.25, 1.0), L.wait(1.2)]); hopper.faceYaw(0);
      // 怪物把爪伸进挡片，带起一阵砂土，伸不到第二级梯
      if (W.baffle) { placeMon(0.6, P.baffle.z - 0.8, 0); MON.visible = true; W.monster = 'claw'; }
      await L.shot({ pos: V(-0.6, 1.5, 1.6), look: V(0.8, 1.3, P.baffle.z), mm: 32, dur: 0.1, ap: 0.2 });
      au().ev.scrape(0.9); au().ev.clang(0.4); L.shake = 0.05;
      await L.tween(1.8, k => { hopper.yOff = 2.3 * ease(k); });
      // 霍普踩过门口，压紧伤处；调度听见他喘
      await L.shot({ pos: V(P.ladder[0] + 0.6, 3.0, P.ladder[1] - 1.0), look: () => hopper.head(V()), mm: 40, dur: 0.1, ap: 0.4 });
      au().ev.breath && au().ev.breath(0.6); hopper.play('radio'); au().ev.radio();
      await L.say('霍普', '它追新鲜的血印。手电和响声都慢一拍。把这个记下来。');
      au().ev.radioEnd();
    });
    // 30D【演出 8 秒】怪物在门下扫过，红边随一声沉响在框内重新连成一圈
    L.phase = 'm30-D';
    await L.cine(async () => {
      await L.shot({ pos: V(P.ladder[0] + 0.2, 2.5, P.ladder[1] + 0.2), look: V(0, 0.6, P.baffle.z - 1.5), mm: 30, dur: 0.1, ap: 0.15 });
      placeMon(0.4, P.baffle.z - 1.4, -Math.PI / 2); W.monster = 'sweep';
      await L.tween(1.2, k => { MON.position.x = lerp(1.6, -1.0, k); });
      MON.visible = false; au().ev.thud(); L.shake = 0.08;
      S.ring.material.emissiveIntensity = 4.5; await L.wait(0.4); S.ring.material.emissiveIntensity = 2.2;
      await L.shot({ pos: V(P.ladder[0] + 0.4, 2.9, P.ladder[1] - 0.6), look: () => hopper.head(V()), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('霍普', '路封严。给我找个能正常止血的人。');
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  // ---------------------------------------------------------------- 每帧
  function update(dt) {
    S.update(dt, cam.position);
    mark.update(dt);
    flashFix.I = Math.max(0, flashFix.I - dt * 4);
    // 冷却柜：一明一灭
    if (S.cabLamps[1]) S.cabLamps[1].I = Math.random() < 0.08 ? 0 : (Math.sin(L.t * 7) > 0 ? 0.9 : 0.1);
    // 红线：呼吸
    S.ring.material.opacity = 0.8 + Math.sin(L.t * 2.2) * 0.15;
    updateMonster(dt);
    if (W.hR > 0.01) reach(hopper, HR, W.hPt, W.hR, 'r');
    // 伤口滴血：撤退时每走一段就在地上留一滴
    if (L.phase === 'm30-C' && W.hurt && L.canMove) {
      W.dropAcc += hopper.speed * dt;
      if (W.dropAcc > 0.9) { W.dropAcc = 0; const m = new THREE.Mesh(new THREE.CircleGeometry(0.045, 8), dropM); m.rotation.x = -Math.PI / 2; m.position.set(hopper.pos.x + 0.15, 0.006, hopper.pos.z); L.scene.add(m); W.drops.push({ m, t: L.t }); W.last = m.position.clone(); }
    }
    K.postAnim();
  }
  function updateMonster(dt) {
    if (!MON.visible) return;
    MU.t += dt;
    // 呼吸、花瓣似的头一张一合
    MU.body.position.y = 1.25 + Math.sin(MU.t * 2.1) * 0.02;
    const open = W.monster === 'lunge' || W.monster === 'claw' ? 0.9 : 0.25 + Math.sin(MU.t * 1.3) * 0.1;
    MU.petals.forEach((p, i) => { const a = i / 5 * Math.PI * 2; p.rotation.set(Math.sin(a) * open, 0, -Math.cos(a) * open); });
    MU.arms.forEach((a, i) => { a.fore.rotation.x = -0.3 - (W.monster === 'claw' ? 0.9 + Math.sin(MU.t * 9 + i) * 0.3 : 0); });
    if (W.monster === 'sniff') { MU.neck.rotation.y += (angWrap(Math.atan2(P.cloth0[0] - MON.position.x, P.cloth0[1] - MON.position.z) - MON.rotation.y) - MU.neck.rotation.y) * Math.min(1, dt * 2); }
    if (W.monster === 'claw') { MON.position.z = Math.min(MON.position.z, P.baffle.z - 0.55); }
    // 撤退段：它慢一拍地追最新的那滴血；挡片放下后过不来
    if (L.phase === 'm30-C' && L.canMove && !K.failOn) {
      W.mT += dt;
      const tgt = W.mT > 2.4 && W.last ? W.last : V(P.cloth1[0] - 0.2, 0, P.cloth1[1] + 0.6);
      const dx = tgt.x - MON.position.x, dz = tgt.z - MON.position.z, d = Math.hypot(dx, dz);
      if (d > 0.2) { const sp = Math.min(d, dt * 1.55); MON.position.x += dx / d * sp; MON.position.z += dz / d * sp; MON.rotation.y += angWrap(Math.atan2(dx, dz) - MON.rotation.y) * Math.min(1, dt * 3); }
      if (W.baffle && MON.position.z > P.baffle.z - 0.55) { MON.position.z = P.baffle.z - 0.55; if (!W.said.claw) { W.said.claw = true; au().ev.clang(0.7); au().ev.scrape(0.8); L.shake = 0.05; } W.monster = 'claw'; }
      if (Math.random() < dt * 0.6) au().ev.breath && au().ev.breath(0.3);
      const hd = Math.hypot(hopper.pos.x - MON.position.x, hopper.pos.z - MON.position.z);
      if (hd < 1.05 && !(W.baffle && hopper.pos.z > P.baffle.z)) K.fail('它追着新鲜的血印扑上来了 — 先放下吊链挡片，再从梯子撤', 'retreat');
    }
  }

  L.start(api.from || 'ladder');
  return L;
}

// =====================================================================
//  m31 · 止血（霍普）18:35 警局应急处置室
// =====================================================================
function levelM31(api) {
  const P = SP.m31;
  const CPS = ['medic', 'plan', 'call', 'leave'];
  let L, K;
  const W = { said: {}, recRead: false, fingers: 0, fingerOn: false, plan: null, planGo: false, lampGo: false, lamp: false, note: false, phone: false, bag: false, evac: false, doorGo: false,
    hR: 0, hPt: V(), hL: 0, hLPt: V(), mR: 0, mPt: V(), dotsT: -1 };
  const cfg = baseCfg('m31', CPS, {
    expoIn: 1.2, camIn: 1.85, walkSpeed: 1.35,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onKey: e => { if (W.fingerOn && e.code === 'KeyE' && !e.repeat) { finger(); return true; } return false; },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { recRead: W.recRead, fingers: W.fingers, plan: W.plan, lamp: W.lamp, note: W.note, phone: W.phone, bag: W.bag, evac: W.evac }, fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatMedic, beatPlan, beatCall, beatLeave], 'm32', 'm31');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const hopper = L.actor('hopper', { player: true, name: '霍普' });
  const medic = L.actor('claudia', { name: '医护' });
  tint(medic, 1.0, 0xe8f0f0);
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '医护': medic };
  const HR = armRig(hopper, 'r'), HL = armRig(hopper, 'l'), MR = armRig(medic, 'r');
  const wrap = forearmWrap(hopper);
  const mark = makeMarker(L);
  const fingerB = ['RightHandIndex1', 'RightHandMiddle1', 'RightHandRing1', 'RightHandPinky1'].map(n => bone(hopper, n));
  const LAMP0 = S.lamp.position.clone(), CUP0 = S.cup.position.clone();
  const MAPP = { cellar: V(-0.85, 0.8, -2.256), gym: V(-0.186, 0.8, -2.592), gate: V(-0.186, 0.8, -2.241) };
  L.warmViews = views([[-1.0, 1.4, 0.6, -2.4, 0.9, -0.8], [-1.6, 1.25, -0.9, -2.3, 0.95, -1.4], [-0.5, 1.95, -1.7, -0.5, 0.79, -2.45], [-2.6, 1.05, -1.6, -0.6, 0.85, -2.45],
    [2.6, 1.6, 0.4, 3.88, 1.5, 0.4], [-2.2, 1.2, 1.4, -3.1, 0.2, 2.0], [0, 1.6, 1.8, 0, 1.2, 3.5]]);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    for (const a of [hopper, medic]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.said = {}; W.hR = W.hL = W.mR = 0; W.fingerOn = false; W.dotsT = -1; W.planGo = false; W.lampGo = false; W.doorGo = false;
    S.prevDots.forEach(d => { d.visible = false; });
    S.cup.position.copy(CUP0); S.sleeve.visible = at > 0;
    if (wrap) wrap.visible = at > 0;
    medic.place(P.medic0[0], P.medic0[1], -Math.PI / 2 - 0.6);
    if (at === 0) { W.recRead = false; W.fingers = 0; hopper.place(-2.35, -0.6, Math.PI / 2); hopper.hold('sit', { instant: true, loop: true }); medic.place(-1.65, -0.95, -Math.PI / 2 - 0.3); state.yaw = -Math.PI / 2; state.pitch = -0.15; }
    else { hopper.place(-1.0, -1.2, Math.PI); state.yaw = 0; state.pitch = -0.35; }
    if (at <= 1) { W.plan = null; S.sealMark.visible = false; } else { W.plan = 'block'; S.sealMark.visible = true; S.sealMark.position.copy(MAPP.cellar).setY(0.796); }
    if (at <= 2) { W.lamp = false; W.note = false; W.phone = false; W.bag = false; W.evac = false; S.lamp.position.copy(LAMP0); S.baitNote.visible = false; S.bag.visible = true; }
    L.dynSolids = () => [];
  }
  // ---------------------------------------------------------------- 31A【混合】伤口只在绷带剪影内，手部动作承担压力
  async function beatMedic(first) {
    L.phase = 'm31-A'; L.cp = 'medic';
    if (first) { au().fade('hum', 0.06, 2); await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '止血', '霍金斯警局 · 应急处置室 · 11 月 9 日 18:35');
      await L.shot({ pos: V(-0.4, 1.5, 0.9), pos2: V(-0.7, 1.45, 0.6), look: V(-2.3, 0.85, -0.7), mm: 30, mm2: 34, dur: 2.8, ap: 0.15 });
      L.cardOff();
      // 医护剪下一截破袖
      medic.face(hopper.pos.x, hopper.pos.z);
      W.mPt.copy(hopper.pos).add(V(0.25, 0.85, -0.3)); await L.tween(0.5, k => { W.mR = k; });
      au().ev.tear(0.5); await L.wait(0.5);
      W.mPt.set(-2.1, 0.96, -1.6); await L.wait(0.4); S.sleeve.visible = true; au().ev.tap(0.15); await L.tween(0.3, k => { W.mR = 1 - k; });
      // 霍普用另一只手稳住发抖的杯子
      W.hLPt.copy(CUP0).add(V(0, 0.04, 0)); await L.tween(0.5, k => { W.hL = k; });
      au().ev.cupShake && au().ev.cupShake(0.5);
      await L.shot({ pos: V(-1.5, 1.2, -1.0), look: () => S.cup.position.clone(), mm: 55, dur: 1.4, ap: 0.6, focus: 0.7 });
    });
    // 玩家在医护检查期间对照调度的记录，不必观看伤口
    await recordPanel();
    await L.cine(async () => {
      await L.shot({ pos: () => medic.head(V()).add(V(0.6, 0.0, 0.7)), look: head(medic), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('医护', '手指能张开吗？');
    });
    W.fingerOn = true; W.fingers = 0;
    L.objective('依次动动手指<br><small>E · 四下</small>');
    await L.until(() => W.fingers >= 4);
    W.fingerOn = false; L.objective('');
    await L.cine(async () => {
      await L.shot({ pos: () => medic.head(V()).add(V(0.6, 0.0, 0.7)), look: head(medic), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('医护', '可以活动。缠紧以后，遇到疼得拿不稳东西就换人。');
      W.mPt.copy(hopper.pos).add(V(0.25, 0.85, -0.3)); await L.tween(0.5, k => { W.mR = k; });
      // 绷带剪影
      if (wrap) { wrap.visible = true; wrap.scale.y = 0.01; await L.tween(1.0, k => { wrap.scale.y = Math.max(0.01, k) * (1 / (hopper.model.scale.x || 1)); }); }
      await L.tween(0.3, k => { W.mR = 1 - k; W.hL = 1 - k; });
    });
    L.toast('▸ 医疗记录 · 右前臂包扎 · 可以出勤');
    L.cp = 'plan';
  }
  function recordPanel() {
    const { box, close } = K.panel(`<h3>调度的记录 · 18:10 – 18:30</h3><div class="blue">18:10　霍普进地窖（南瓜地，地窖转接口）<br>18:14　报：门框后红线间歇闭合 — 有实体通道<br>18:21　报：它追新鲜的血印。手电和响声都慢一拍<br>18:24　报：吊链挡片放下，人已出地窖<br>18:27　路口封严 · 田里不放人<br>18:30　学校：北门钥匙在霍普处 · 南门医护待命</div><p class="msg">医护在处理伤口。对照一遍记录。</p><div class="row"><button class="ok">记下了</button></div>`);
    let res; const done = new Promise(r => { res = r; });
    const ok = () => { W.recRead = true; au().ev.papers(); close(); res(); };
    box.querySelector('button').onclick = ok; L.recApi = { ok };
    return done;
  }
  function finger() {
    if (W.fingers >= 4) return;
    const b = fingerB[W.fingers]; W.fingers++; au().ev.tap(0.15);
    K.beat(['一', '二', '三', '四'][W.fingers - 1], 0.6);
    if (b) { const q0 = b.quaternion.clone(); b.rotateX(-0.7); setTimeout(() => { if (L.active) b.quaternion.copy(q0); }, 300); }
  }
  // ---------------------------------------------------------------- 31B【可玩】桌上证据固定俯拍：支路图预演
  async function beatPlan(first) {
    L.phase = 'm31-B'; L.cp = 'plan';
    if (first) { au().fade('hum', 0.06, 2); await boot(L, api, 1000); }
    if (hopper.motion && hopper.motion.playing === 'sit') { hopper.release(); hopper.play('stand_up'); await L.wait(1.0); }
    handsFree(L);
    L.objective('去桌边，在支路图上预演处置');
    mark(V(P.planMap[0], 1.0, P.planMap[1]));
    L.addInteract({ pos: V(P.planMap[0], 0.85, P.planMap[1]), r: 1.7, cone: 1.3, label: '看支路图', on: () => W.plan !== 'block', use: () => { W.planGo = true; } });
    await L.until(() => W.planGo);
    L.clearInteract(); mark(null); L.canMove = false;
    while (W.plan !== 'block') {
      const choice = await planPanel();
      if (choice === 'let') {
        await L.cine(async () => {
          await L.shot({ pos: V(P.planMap[0], 1.95, P.planMap[1] + 0.25), look: V(P.planMap[0], 0.79, P.planMap[1]), mm: 32, dur: 0.1, ap: 0.3 });
          W.dotsT = 0; S.prevDots.forEach(d => { d.visible = true; });
          L.showSub('', '预演：放着实体裂口，它会顺着地窖这条支路进进出出 — 体育馆那边的走向稳不住。');
          await L.wait(3.6); L.hideSub();
          W.dotsT = -1; S.prevDots.forEach(d => { d.visible = false; });
        });
        L.toast('再选一次');
      }
    }
    L.toast('▸ 先封地窖，再开体育馆支路');
    L.cp = 'call';
  }
  function planPanel() {
    const { box, close } = K.panel(`<h3>支路图 · 预演</h3><div class="blue">主门（实验室 B3）：<b style="display:inline">一直开着</b><br>支路 A：体育馆（旧检修回路）　　支路 B：地窖转接口（南瓜地，有实体通道）</div><p>地窖这条怎么处置？</p><div class="row opts"></div><p class="msg"></p>`);
    const row = box.querySelector('.opts'), msg = box.querySelector('.msg');
    let res; const done = new Promise(r => { res = r; });
    const pick = k => {
      if (k === 'let') { au().ev.tap(0.3); close(); res('let'); return; }
      au().ev.papers(); S.sealMark.visible = true; S.sealMark.position.copy(MAPP.cellar).setY(0.796);
      row.innerHTML = ''; msg.innerHTML = '地图上：主门仍开；地窖处置<b style="display:inline">只隔离当地转接口</b>。';
      const b = document.createElement('button'); b.className = 'ok'; b.textContent = '确认：先封地窖'; b.onclick = () => { W.plan = 'block'; close(); res('block'); }; row.appendChild(b);
      L.planApi.confirm = () => b.onclick();
    };
    [['block', '挡住地窖'], ['let', '让它继续活动']].forEach(([k, t]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => pick(k); row.appendChild(b); });
    L.planApi = { pick };
    return done;
  }
  // ---------------------------------------------------------------- 31C【演出 14 秒】三层深焦：一线电话、一幅路线图、一只被包扎的手
  async function beatCall(first) {
    L.phase = 'm31-C'; L.cp = 'call';
    if (first) { au().fade('hum', 0.06, 2); await boot(L, api, 1000); }
    L.canMove = false;
    await L.cine(async () => {
      hopper.walkTo(P.phone[0] + 0.45, P.phone[1] + 0.7, 0.8); await L.wait(0.9); hopper.face(P.phone[0], P.phone[1]);
      au().ev.phoneRing(); await L.wait(0.5);
      W.hLPt.copy(S.phone.position).add(V(0, 0.07, 0)); await L.tween(0.4, k => { W.hL = k; }); au().ev.phonePick();
      // 三层深焦：前景电话、中景路线图、后景包扎的手
      await L.shot({ pos: V(P.phone[0] - 0.35, 0.98, P.phone[1] + 0.25), look: V(P.planMap[0] + 0.3, 0.85, P.planMap[1]), mm: 28, dur: 0.1, ap: 0.02 });
      L.showSub('', '县方联系人接通了实验室值班员。值班员确认：地窖有隔离闸和封舱联锁，同意由警局现场操作，在电话里监督。'); await L.wait(4.4);
      L.showSub('', '霍普另报了南希从泳池追到的时间和位置。值班员在移交索引里翻出一份没交县里的遗体记录 — 应县方要求，让地窖外的值守员把副本放进服务柜。'); await L.wait(5.0); L.hideSub();
      // 霍普把「冷扳手和闸钥匙」填入物品单
      W.hPt.set(P.lamp[0] - 0.1, 0.82, P.lamp[1] + 0.15); await L.tween(0.4, k => { W.hR = k; }); au().ev.scrape(0.25);
      await L.shot({ pos: V(P.lamp[0] + 0.4, 1.25, P.lamp[1] + 0.55), look: V(P.lamp[0], 0.79, P.lamp[1]), mm: 50, dur: 1.2, ap: 0.5, focus: 0.8 });
      L.toast('物品单：冷扳手、闸钥匙');
      await L.tween(0.3, k => { W.hR = 1 - k; });
      await L.shot({ pos: () => hopper.head(V()).add(V(0.6, 0.0, 0.7)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普（对调度）', '闸一落，让西边小路的人向外走。它要退，只剩倒影里那边。');
      await L.tween(0.3, k => { W.hL = 1 - k; }); au().ev.phonePick();
    });
    L.cp = 'leave';
  }
  // ---------------------------------------------------------------- 31D【可玩】移走桌灯露出处置单和避险通道；诱饵观察条；工具袋；医护撤离点
  async function beatLeave(first) {
    L.phase = 'm31-D'; L.cp = 'leave';
    if (first) { au().fade('hum', 0.06, 2); await boot(L, api, 1000); }
    handsFree(L);
    const todo = () => [!W.lamp && '移开桌灯，看处置单', !W.note && '把诱饵观察条贴到体育馆图', !W.phone && '打电话预约值班员交出地窖处置记录', !W.bag && '取回工具袋', !W.evac && '跟医护确认撤离点'].filter(Boolean);
    const obj = () => { const t = todo(); L.objective(t.length ? '出发前<br><small>' + t.join(' · ') + '</small>' : '回地窖 — 从门口出去'); };
    obj();
    L.addInteract({ pos: () => S.lamp.position.clone().add(V(0, 0.2, 0)), r: 1.6, cone: 1.3, label: '移开桌灯', on: () => !W.lamp, use: () => { W.lamp = true; hopper.play('pickup'); L.tween(0.5, k => { S.lamp.position.x = LAMP0.x + 0.45 * ease(k); }).catch(() => {}); au().ev.tap(0.2); L.toast('处置单 · 隔离闸 / 封舱联锁 · 避险通道：西侧小路'); obj(); } });
    L.addInteract({ pos: V(3.8, 1.3, P.gymMap[1] + 0.2), r: 1.8, cone: 1.2, label: '贴上诱饵观察条', on: () => !W.note, use: () => { W.note = true; S.baitNote.visible = true; au().ev.papers(); L.toast('体育馆图：「验证一次，准备备选」'); obj(); } });
    L.addInteract({ pos: () => S.phone.position.clone().add(V(0, 0.1, 0)), r: 1.5, cone: 1.3, label: '预约值班员交出处置记录', on: () => !W.phone, use: () => { W.phone = true; hopper.play('radio'); au().ev.phonePick(); L.toast('值班员：地窖处置记录到场交出'); obj(); } });
    L.addInteract({ pos: V(P.bag[0], 0.4, P.bag[1]), r: 1.5, cone: 1.3, label: '取回工具袋', on: () => !W.bag, use: () => { W.bag = true; S.bag.visible = false; hopper.play('pickup'); au().ev.papers(); obj(); } });
    L.addInteract({ pos: () => medic.head(V()).add(V(0, -0.2, 0)), r: 1.8, cone: 1.3, label: '确认医护撤离点', on: () => !W.evac, use: () => { W.evac = true; medic.face(hopper.pos.x, hopper.pos.z); medic.play('wave'); L.toast('医护撤离点：学校南门外'); obj(); } });
    L.addInteract({ pos: V(P.door[0], 1.2, P.door[1] - 0.2), r: 1.6, cone: 1.4, label: '回地窖', on: () => !todo().length, use: () => { W.doorGo = true; } });
    await L.until(() => { if (!todo().length) mark(V(P.door[0], 2.0, P.door[1] - 0.2)); return W.doorGo; });
    L.clearInteract(); mark(null); L.canMove = false; L.objective('');
    L.fade(true, 900); await L.wait(1.0);
  }
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    // 杯子发抖（被扶住就稳一些）
    if (L.phase === 'm31-A') S.cup.position.x = CUP0.x + Math.sin(L.t * 37) * (W.hL > 0.5 ? 0.0012 : 0.003);
    // 预演：两颗红点在地窖和体育馆之间来回
    if (W.dotsT >= 0) { W.dotsT += dt; S.prevDots.forEach((d, i) => { const k = ((W.dotsT * 0.5 + i * 0.25) % 1); const t = k < 0.5 ? k * 2 : 2 - k * 2; d.position.lerpVectors(MAPP.cellar, MAPP.gym, t); d.position.y = 0.8 + Math.sin(t * Math.PI) * 0.03; }); }
    if (W.hR > 0.01) reach(hopper, HR, W.hPt, W.hR, 'r');
    if (W.hL > 0.01) reach(hopper, HL, W.hLPt, W.hL, 'l');
    if (W.mR > 0.01) reach(medic, MR, W.mPt, W.mR, 'r');
    K.postAnim();
  }

  L.start(api.from || 'medic');
  return L;
}

// =====================================================================
//  m32 · 烧掉它（霍普）19:05 地窖外侧隔离控制台
// =====================================================================
function levelM32(api) {
  const P = SP.m32;
  const CPS = ['gate', 'fight', 'seal2', 'docs'];
  let L, K;
  const W = { said: {}, keyGo: false, key: false, armGo: false, arm: false, consoleGo: false, console: false, seal: 0, stage: 1, off: 0, confirmGo: false,
    gun: false, hp: 100, hitT: -9, mag: 8, reload: 0, aim: false, aimT: 0, fired: 0, hits: 0, checks: {}, docsOk: false, kR: 0, kPt: V(), hR: 0, hPt: V() };
  const cfg = baseCfg('m32', CPS, {
    expoIn: 1.2, expoOut: 2.4, camOut: 3.0, torchI: 24,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onKey: e => { if (W.gun && e.code === 'KeyR' && !e.repeat && W.mag < 8 && W.reload <= 0) { W.reload = 1.3; L.toast('换弹匣'); au().ev.keys(0.3); return true; } return false; },
    onMouse: e => { if (W.gun && L.canMove) { if (e.button === 0) { fire(); return true; } if (e.button === 2) { W.aim = true; return true; } } return K.onMouse(e); },
    onMouseUp: e => { if (e.button === 2) W.aim = false; return K.onMouseUp(e); },
    debug: () => ({ W: { key: W.key, arm: W.arm, console: W.console, seal: +W.seal.toFixed(1), stage: W.stage, off: +W.off.toFixed(1), hp: Math.round(W.hp), mag: W.mag, fired: W.fired, hits: W.hits, checks: Object.keys(W.checks) },
      guards: G.map(g => ({ st: g.st, hits: g.hits, p: g.a.pos.toArray().map(v => +v.toFixed(1)) })), hopper: hopper.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, { css: DCSS });
  cfg.run = chain(L, K, api, CPS, [beatGate, beatFight, beatSeal2, beatDocs], 'm33', 'm32');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au, cam = api.camera;
  const hopper = L.actor('hopper', { player: true, name: '霍普' });
  const keeper = L.actor('claudia', { name: '值守员' });
  const county = L.actor('claudia', { name: '县方接应员' });
  tint(keeper, 0.95, 0xd8c8a8); tint(county, 0.9, 0xa8b0c0);
  const G = [0, 1, 2, 3, 4, 5].map(i => { const a = L.actor('brenner', { name: i === 0 ? '队长' : '保全队员' }); tint(a, 0.3); attachBand(a); const pist = makePistol(); toHand(a, 'r', pist); return { i, a, pist, st: 'off', hits: 0, cd: 2, spot: null, tgt: 'hopper', warn: 0 }; });
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '值守员': keeper, '队长': G[0].a };
  const HR = armRig(hopper, 'r'), KR = armRig(keeper, 'r');
  const wrap = forearmWrap(hopper);
  const pistol = makePistol(); toHand(hopper, 'r', pistol); pistol.visible = false;
  const mark = makeMarker(L);
  const hud = document.createElement('div'); hud.className = 'gunhud'; hud.innerHTML = '<div>霍普</div><div class="hp"><i></i></div><div style="margin-top:12px">封舱</div><div class="seal"><i></i><b></b></div><div class="mg" style="margin-top:8px"></div>'; L.ui.appendChild(hud);
  const xh = document.createElement('div'); xh.className = 'xh'; L.ui.appendChild(xh);
  const vig = document.createElement('div'); vig.className = 'vig'; L.ui.appendChild(vig);
  const tracerM = new THREE.LineBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0 }), tracerG = new THREE.BufferGeometry().setFromPoints([V(), V(0, 0, 1)]);
  const tracer = new THREE.Line(tracerG, tracerM); tracer.userData.noBlock = true; tracer.frustumCulled = false; L.scene.add(tracer);
  const CON = V(P.console[0], 1.0, P.console[1] + 0.36);
  const BOXES = P.covers.map(([x, z, w, d]) => [x - w / 2, 0, z - d / 2, x + w / 2, 1.1, z + d / 2]).concat([[P.car[0] - 1.0, 0, P.car[1] - 2.4, P.car[0] + 1.0, 1.6, P.car[1] + 2.4], [P.console[0] - 1.1, 0, P.console[1] - 0.35, P.console[0] + 1.1, 0.95, P.console[1] + 0.35]]);
  L.warmViews = views([[-6.0, 1.8, 6.0, -1.0, 1.0, -1.0], [2.6, 1.6, 1.8, 2.8, 1.2, 0.6], [5.2, 1.4, -0.6, 6.5, 1.0, -2.6], [0.6, 1.5, -1.6, 0, 1.2, -6.0], [-1.0, 2.2, -0.6, 0, 1.4, -8.4],
    [0.0, 1.8, 6.0, 1.5, 1.2, 15], [-4.0, 1.2, 6.2, -4.6, 0.4, 4.4], [6, 3.2, 8, 0, 1.0, 0], [2.6, 1.3, -1.8, 2.8, 1.0, -3.0]]);
  const rayBox = (o, d, b) => { let t0 = 0, t1 = 1e9; for (let k = 0; k < 3; k++) { const a = 'xyz'[k], inv = 1 / (d[a] || 1e-9); let ta = (b[k] - o[a]) * inv, tb = (b[k + 3] - o[a]) * inv; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t1 < t0) return Infinity; } return t0; };
  const raySphere = (o, d, c, r) => { const oc = _a.copy(o).sub(c), b = oc.dot(d), q = oc.lengthSq() - r * r, h = b * b - q; if (h < 0) return Infinity; const t = -b - Math.sqrt(h); return t > 0 ? t : Infinity; };
  const covered = (from, to) => { const d = to.clone().sub(from), len = d.length(); d.normalize(); for (const b of BOXES) if (rayBox(from, d, b) < len - 0.3) return true; return false; };
  const statusOn = on => { S.status[0].material.emissiveIntensity = on ? 2.5 : 0; S.status[1].material.emissiveIntensity = on ? 2.0 : 0; };

  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    for (const a of [hopper, keeper, county, ...G.map(g => g.a)]) { a.release(); a.show(true); a.yOff = 0; a.want = null; a.overlay(null); a.root.rotation.z = 0; }
    W.said = {}; W.kR = W.hR = 0; W.keyGo = false; W.armGo = false; W.consoleGo = false; W.confirmGo = false; W.aim = false; W.off = 0; W.hp = 100; W.mag = 8; W.reload = 0;
    hud.classList.remove('on'); xh.className = 'xh'; vig.style.opacity = '0';
    S.van.visible = at >= 1 && at <= 2; S.van.position.set(P.vanStop[0], 0, P.vanStop[1]); S.van.rotation.y = Math.PI;
    S.county.visible = false; county.show(false);
    S.blast.position.y = 4.1; S.heat.material.emissiveIntensity = 0; S.heatFix.I = 0; S.ring.visible = true; S.ring.material.opacity = 1; S.vines.scale.setScalar(1); S.monster.visible = true; S.monster.position.set(0.3, 0, -8.7);
    S.cabDoor.rotation.y = 0; for (const k in S.docs) S.docs[k].visible = false; S.alarm.I = 0;
    S.eqBox.position.set(P.eqBox[0], 0.25, P.eqBox[1]);
    G.forEach(g => { g.st = 'off'; g.hits = 0; g.a.show(false); g.a.place(P.yardGate[0] + (g.i % 3 - 1) * 0.8, P.yardGate[1] + 1.5); });
    keeper.place(P.keeper0[0], P.keeper0[1], -Math.PI / 2);
    W.key = at > 0; W.arm = at > 0; W.console = at > 0; W.gun = at === 1 || at === 2; pistol.visible = W.gun;
    S.sideArm.rotation.z = W.arm ? 0 : 1.3; statusOn(at > 0 && at < 3);
    W.seal = at >= 2 ? (at === 2 ? 50 : 100) : 0; W.stage = at >= 2 ? 2 : 1;
    if (at === 0) { hopper.place(P.hope0[0], P.hope0[1], Math.PI); state.yaw = 0.4; state.pitch = -0.1; }
    else if (at <= 2) { hopper.place(-1.8, 2.8, 0); state.yaw = Math.PI; state.pitch = -0.08; keeper.place(P.waitArea[0], P.waitArea[1], Math.PI); }
    else { hopper.place(1.2, -1.9, Math.PI); state.yaw = 0; state.pitch = -0.2; keeper.place(2.0, -2.0, -Math.PI / 2); S.blast.position.y = 1.3; S.ring.visible = false; S.monster.visible = false; S.van.visible = false; S.county.visible = true; S.county.position.set(P.countyStop[0], 0, P.countyStop[1]); county.show(true); county.place(P.countyStop[0] - 1.6, P.countyStop[1] - 1.5, Math.PI); }
    L.dynSolids = () => [];
  }
  // ---------------------------------------------------------------- 1【可玩】先锁实闸
  async function beatGate(first) {
    L.phase = 'm32-1'; L.cp = 'gate';
    if (first) { au().fade('wind', 0.16, 2); await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '烧掉它', '南瓜地 · 地窖外侧隔离控制台 · 11 月 9 日 19:05');
      await L.shot({ pos: V(-6.2, 1.9, 6.4), pos2: V(-5.4, 1.7, 5.6), look: V(-1.0, 1.0, -1.5), mm: 24, mm2: 26, dur: 3.0, ap: 0.06 });
      L.cardOff();
      // 他的绷带从警局一直带到这里
      await L.shot({ pos: () => hopper.pos.clone().add(V(0.55, 1.05, -0.45)), look: () => hopper.pos.clone().add(V(0.15, 0.95, 0.05)), mm: 55, dur: 1.2, ap: 0.6, focus: 0.7 });
    });
    handsFree(L);
    L.objective('从值守员手里收回闸钥匙');
    mark(() => keeper.head(V()).add(V(0, 0.15, 0)));
    L.addInteract({ pos: () => keeper.head(V()).add(V(0, -0.3, 0)), r: 1.7, cone: 1.3, label: '收回闸钥匙', on: () => !W.key, use: () => { W.keyGo = true; } });
    await L.until(() => W.keyGo);
    L.clearInteract(); L.canMove = false;
    await L.cine(async () => {
      keeper.face(hopper.pos.x, hopper.pos.z); hopper.face(keeper.pos.x, keeper.pos.z);
      W.kPt.copy(keeper.pos).lerp(hopper.pos, 0.5).add(V(0, 1.0, 0)); W.hPt.copy(W.kPt);
      await L.shot({ pos: () => keeper.head(V()).lerp(hopper.head(V()), 0.5).add(V(0.9, -0.1, 0.6)), look: () => W.kPt, mm: 45, dur: 0.1, ap: 0.5 });
      await L.tween(0.5, k => { W.kR = k; W.hR = k; }); au().ev.keys(0.5); await L.tween(0.3, k => { W.kR = 1 - k; W.hR = 1 - k; });
    });
    W.key = true; handsFree(L);
    L.objective('关上侧面通行闸');
    mark(V(P.sideGate[0], 1.6, P.sideGate[1]));
    L.addInteract({ pos: V(P.sideGate[0], 1.1, P.sideGate[1]), r: 1.6, cone: 1.3, label: '落下侧闸', on: () => !W.arm, use: () => { W.armGo = true; } });
    await L.until(() => W.armGo);
    L.clearInteract(); hopper.play('pickup'); au().ev.keys(0.4); au().ev.creak(0.6);
    await L.tween(0.9, k => { S.sideArm.rotation.z = lerp(1.3, 0, ease(k)); }); au().ev.clang(0.4);
    W.arm = true;
    L.objective('开启隔离台');
    mark(V(P.console[0], 1.5, P.console[1] + 0.4));
    L.addInteract({ pos: V(P.console[0], 1.05, P.console[1] + 0.4), r: 1.6, cone: 1.3, label: '开启隔离台', on: () => !W.console, use: () => { W.consoleGo = true; } });
    await L.until(() => W.consoleGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      hopper.walkTo(P.console[0] + 0.3, P.console[1] + 0.9, 0.8); await L.wait(0.8); hopper.faceYaw(Math.PI);
      // 贴住控制桌过肩：玻璃后闸板停在待命位；两盏状态灯分别用不同的轮廓亮起
      await L.shot({ pos: () => hopper.head(V()).add(V(0.45, 0.1, 0.65)), look: V(0, 1.6, -7.8), mm: 32, dur: 0.1, ap: 0.12 });
      au().ev.lockClick(); statusOn(true); W.console = true;
      await L.wait(0.8); au().ev.radio();
      await L.say('值班工程员（电台）', '授权核对好了。控制桌归你。操作时让我听见你报闸板位置。');
      await L.say('霍普', '侧闸落了。启动封舱。');
      au().ev.radioEnd();
    });
    // 2【混合】同一家承包商：三斜纹白车在地窖外停住
    L.phase = 'm32-2';
    await L.cine(async () => {
      au().ev.engineStart(); L.engineGain = 0.25; L.engineSpeed = 4;
      S.van.visible = true;
      await L.shot({ pos: V(-2.2, 1.6, 9.6), look: V(1.5, 1.2, 15), mm: 32, dur: 0.1, ap: 0.12, subject: S.van.children });
      await L.tween(2.0, k => { S.van.position.set(P.vanStop[0], 0, lerp(32, P.vanStop[1], 1 - (1 - k) * (1 - k))); });
      L.engineGain = 0.05; au().ev.carDoor(true);
      const cap = G[0]; cap.a.show(true); cap.a.place(P.vanStop[0] - 1.5, P.vanStop[1] - 1.6, Math.PI);
      cap.a.walkTo(1.0, 12.9, 1.2);
      await L.shot({ pos: V(1.8, 1.55, 10.6), look: head(cap.a), mm: 45, dur: 0.1, ap: 0.3 });
      await L.say('队长', '收回服务柜里那份记录');
      // 值守员退到标出的等候区；霍普呼叫调度
      keeper.walkTo(P.waitArea[0], P.waitArea[1], 1.6);
      hopper.play('radio'); au().ev.radio();
      // 第一发打亮控制桌外壳
      await L.shot({ pos: V(2.6, 1.5, -0.4), look: V(-0.6, 1.3, -6), mm: 28, dur: 0.1, ap: 0.08 });
      cap.a.overlay('aim_pistol'); await L.wait(0.3);
      S.muzzle.position.copy(CON); S.muzzle.intensity = 30; au().ev.snap(); au().ev.clang(0.8); L.shake = 0.1;
      statusOn(false); await L.wait(0.25); statusOn(true);
      // 霍普推开车尾放着的警局装备箱，箱角挂着本次补领备用装备的登记牌
      hopper.place(P.eqBox[0] + 0.9, P.eqBox[1] - 0.3, -Math.PI / 2);
      await L.shot({ pos: V(P.eqBox[0] + 1.4, 1.0, P.eqBox[1] + 1.2), look: V(P.eqBox[0], 0.45, P.eqBox[1]), mm: 40, dur: 0.1, ap: 0.4 });
      hopper.play('pickup'); await L.wait(0.4); au().ev.drag();
      await L.tween(0.5, k => { S.eqBox.position.x = P.eqBox[0] - 0.35 * k; }); pistol.visible = true; au().ev.keys(0.3);
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.6, 0.05, -0.8)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '又是那队人。来的是拿记录的，工程员还在给我读数。让县里接着听。');
      au().ev.radioEnd();
      // 镜头回肩后
      await L.shot({ pos: () => hopper.head(V()).add(V(0.4, 0.2, -1.8)), look: () => hopper.head(V()).add(V(0, -0.2, 3)), mm: 30, dur: 0.8, ap: 0.1 });
    });
    L.cp = 'fight';
  }
  // ---------------------------------------------------------------- 3【可玩】守住封舱（第一段）
  async function beatFight(first) {
    L.phase = 'm32-3'; L.cp = 'fight';
    if (first) { au().fade('wind', 0.16, 2); await boot(L, api, 1000); }
    W.stage = 1; W.seal = Math.min(W.seal, 0);
    gunOn(true);
    spawn([0, 1, 2], [0, 1, 4]);
    L.objective('守住封舱 · 第一段<br><small>右键瞄准 · 左键开枪 · R 换弹 · 别让他们打到控制桌（状态灯熄灭 = 封舱中断）</small>');
    L.hintFlash('命中两次，他就会退回车后 — 躲在掩体后面', 4);
    await L.until(() => W.seal >= 50);
    L.toast('▸ 封舱第一段已提交');
    L.cp = 'seal2';
  }
  // ---------------------------------------------------------------- 3【可玩】守住封舱（最后一段）→ 封舱确认 → 热处理、闸板落下
  async function beatSeal2(first) {
    L.phase = 'm32-3'; L.cp = 'seal2';
    if (first) { au().fade('wind', 0.16, 2); await boot(L, api, 1000); }
    W.stage = 2; W.seal = Math.max(W.seal, 50);
    gunOn(true);
    spawn([3, 4, 5], [2, 3, 1]);
    L.objective('守住封舱 · 最后一段<br><small>闸门背后的黑蔓收紧了 · 控制桌别断</small>');
    await L.until(() => W.seal >= 100);
    G.forEach(g => { if (g.st === 'fight' || g.st === 'enter') retreat(g); });
    L.objective('封舱确认<br><small>回到控制桌按 E</small>');
    mark(V(P.console[0], 1.5, P.console[1] + 0.4));
    L.addInteract({ pos: V(P.console[0], 1.05, P.console[1] + 0.4), r: 1.6, cone: 1.4, label: '封舱确认', use: () => { W.confirmGo = true; } });
    await L.until(() => W.confirmGo);
    L.clearInteract(); mark(null); gunOn(false); L.canMove = false; L.objective('');
    await L.cine(async () => {
      // 县方接应车到等候区，实验室保全队撤离画面
      S.county.visible = true; S.county.position.set(P.countyStop[0] + 6, 0, P.countyStop[1] + 4); S.county.rotation.y = -Math.PI / 2;
      await L.shot({ pos: V(4.0, 2.2, 6.0), look: V(P.countyStop[0], 1.0, P.countyStop[1]), mm: 30, dur: 0.1, ap: 0.1 });
      await L.tween(1.6, k => { S.county.position.x = lerp(P.countyStop[0] + 6, P.countyStop[0], ease(k)); });
      county.show(true); county.place(P.countyStop[0] - 1.6, P.countyStop[1] - 1.5, Math.PI);
      au().ev.engineStart(); L.engineGain = 0.2;
      await L.tween(1.6, k => { S.van.position.z = lerp(P.vanStop[1], 34, k * k); });
      S.van.visible = false; L.engineGain = 0; G.forEach(g => { g.a.show(false); g.st = 'gone'; });
      // 透过玻璃的封口全景：废物热处理装置自行点亮，白热扫过闸口
      await L.shot({ pos: V(0.0, 1.6, -1.6), look: V(0, 1.4, -8.4), mm: 28, dur: 0.1, ap: 0.06 });
      au().ev.static_(1.0); await L.tween(1.0, k => { S.heat.material.emissiveIntensity = 3.5 * k; S.heatFix.I = 9 * k; });
      // 怪物左肩沾过热流，赶在红圈散开前逃回另一侧
      au().ev.sting(); L.shake = 0.1;
      await L.tween(0.9, k => { S.monster.position.set(lerp(0.3, -0.2, k), 0, lerp(-8.7, -9.6, k)); S.monster.rotation.y = Math.PI * k; S.monster.userData.arms[0].sh.rotation.z = -0.15 - k * 0.6; });
      S.monster.visible = false;
      // 闸板落下，断裂红边逐点消失
      au().ev.creak(1.2);
      await L.tween(0.8, k => { S.blast.position.y = lerp(4.1, 1.3, k * k); S.vines.scale.setScalar(1 - 0.4 * k); });
      au().ev.clang(1.2); au().ev.thud(); L.shake = 0.16;
      await L.tween(1.2, k => { S.ring.material.opacity = 1 - k; S.heat.material.emissiveIntensity = 3.5 * (1 - k); S.heatFix.I = 9 * (1 - k); });
      S.ring.visible = false; statusOn(false);
      au().ev.radio();
      await L.say('值班工程员（电台）', '地窖锁死。地下三层的主门还在维持。');
      await L.shot({ pos: () => hopper.head(V()).add(V(0.6, 0.0, 0.8)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '它回去了，还活着。体育馆的撤离按原计划留门。');
      au().ev.radioEnd();
    });
    L.cp = 'docs';
  }
  // ---------------------------------------------------------------- 4【可玩】两套纸，一个批号 · 5【演出 8 秒】门外总景
  async function beatDocs(first) {
    L.phase = 'm32-4'; L.cp = 'docs';
    if (first) { au().fade('wind', 0.16, 2); await boot(L, api, 1000); }
    L.canMove = false;
    await L.cine(async () => {
      // 摄像机从灭下去的设备指示灯落到服务柜
      await L.shot({ pos: V(0.6, 1.3, -2.0), pos2: V(1.7, 1.2, -1.9), look: V(-0.4, 1.12, -2.9), look2: V(2.8, 0.9, -3.0), mm: 50, mm2: 40, dur: 2.2, ap: 0.4 });
      // 值守员当着霍普的面打开柜子
      keeper.walkTo(2.6, -2.35, 0.9); await L.wait(1.2); keeper.faceYaw(Math.PI);
      W.kPt.set(2.85, 1.0, -2.85); await L.tween(0.4, k => { W.kR = k; }); au().ev.creak(0.5);
      await L.tween(0.7, k => { S.cabDoor.rotation.y = -1.5 * ease(k); }); await L.tween(0.3, k => { W.kR = 1 - k; });
      for (const k in S.docs) S.docs[k].visible = true; au().ev.papers();
      await L.shot({ pos: V(0, 1.6, -1.95), look: V(-0.1, 1.0, P.console[1] + 0.36), mm: 40, dur: 1.2, ap: 0.4 });
    });
    await docsPanel();
    await L.cine(async () => {
      await L.shot({ pos: () => hopper.head(V()).add(V(0.7, 0.0, 0.8)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '家属先看照片。交割附页一并给县里，单独立项。请联系霍兰德先生，告诉他我马上到。');
      for (const k in S.docs) S.docs[k].visible = false;
      // 门外总景，县方车灯覆盖入口
      keeper.walkTo(1.0, 5.0, 1.0); county.walkTo(-0.6, 5.4, 1.0);
      await L.shot({ pos: V(6.5, 2.4, 12.0), look: V(-1.0, 1.0, -1.5), mm: 24, dur: 2.0, ap: 0.06 });
      hopper.walkTo(P.car[0] + 1.2, P.car[1] + 0.5, 1.0); await L.wait(2.0);
      hopper.face(0, -3); au().ev.carDoor(false);
      // 关车门前他回头看一眼：设备断电之后，钢闸上的反光不再变色
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.4, 0.05, -0.6)), look: V(0, 1.4, -8.2), mm: 50, dur: 2.0, ap: 0.2 });
      au().ev.carDoor(true);
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  function docsPanel() {
    const items = [['t1', '转运存根', '11/8 02:06，从主门倒影侧取回'], ['t2', '转运存根', '遗体，死亡确认'], ['t3', '转运存根', '转实验室保全室'], ['ph', '照片', '袖口能辨认（手工缝过）'],
      ['a1', '交割附页', '承包商标记 — 和三斜纹保全队相同'], ['a2', '交割附页', '11/9 19:55，霍金斯镇银行，特别安置费']];
    const { box, close } = K.panel(`<h3>服务柜 · 转运存根副本 / 照片 / 交割附页</h3><div class="row">${items.map(([k, t, d]) => `<div class="card" data-k="${k}"><b>${t}</b>${d}<br><button data-k="${k}">核对</button></div>`).join('')}</div><p class="msg">逐项核对。</p>`);
    const msg = box.querySelector('.msg');
    let res; const done = new Promise(r => { res = r; });
    const check = k => {
      if (W.checks[k]) return; W.checks[k] = true; au().ev.papers();
      const el = box.querySelector(`.card[data-k="${k}"]`); el.classList.add('done'); const b = el.querySelector('button'); if (b) b.remove();
      if (Object.keys(W.checks).length === items.length) {
        msg.innerHTML = '辨认资料和影印附页各装进一只透明夹层 · 另一份让县方接应员当场签收。';
        const ok = document.createElement('button'); ok.className = 'ok'; ok.textContent = '装袋 · 县方签收'; ok.onclick = () => { W.docsOk = true; au().ev.papers(); close(); res(); }; msg.after(ok); L.docsApi.seal = () => ok.onclick();
      }
    };
    box.querySelectorAll('button[data-k]').forEach(b => { b.onclick = () => check(b.dataset.k); });
    L.docsApi = { check };
    return done;
  }
  // ---------------------------------------------------------------- 枪战（照 m20：命中可读、两枪退场、伤害预警、掩体）
  function gunOn(on) {
    W.gun = on; pistol.visible = on || L.phase === 'm32-4'; hud.classList.toggle('on', on); xh.className = on ? 'xh on' : 'xh';
    if (on) handsFree(L); else { W.aim = false; L.aimLock = false; hopper.overlay(null); }
  }
  function spawn(ids, spots) {
    ids.forEach((id, n) => { const g = G[id]; g.st = 'enter'; g.hits = 0; g.cd = 1.6 + n * 0.7; g.spot = V(P.spots[spots[n]][0], 0, P.spots[spots[n]][1]); g.tgt = n % 2 ? 'console' : 'hopper';
      g.a.show(true); g.a.release(); g.a.root.rotation.z = 0; g.a.place(P.yardGate[0] + (n - 1) * 0.9, P.yardGate[1] + 0.6, Math.PI); g.a.walkTo(g.spot.x, g.spot.z, 2.2).catch(() => {}); });
    au().ev.carDoor(false);
  }
  function retreat(g) { g.st = 'retreat'; g.a.overlay(null); g.a.walkTo(P.yardGate[0] + (g.i % 3 - 1), P.yardGate[1] + 2, 3.2).then(() => { g.st = 'gone'; g.a.show(false); }).catch(() => {}); }
  function fire() {
    if (!W.gun || W.reload > 0 || K.failOn) return;
    W.aimT = 1.0; W.fired++;
    const o = cam.position.clone(), d = cam.getWorldDirection(V());
    const mz = pistol.userData.muzzle.getWorldPosition(V());
    S.muzzle.position.copy(mz); S.muzzle.intensity = 25; au().ev.snap(); au().ev.doorShut(); L.shake = Math.max(L.shake, 0.035);
    let best = 60, hit = null;
    for (const b of BOXES) { const t = rayBox(o, d, b); if (t < best) best = t; }
    for (const g of G) { if (!g.a.vis || (g.st !== 'fight' && g.st !== 'enter')) continue; const t = Math.min(raySphere(o, d, g.a.pos.clone().add(V(0, 1.2, 0)), 0.34), raySphere(o, d, g.a.head(V()), 0.17)); if (t < best) { best = t; hit = g; } }
    tracerG.setFromPoints([mz, o.clone().addScaledVector(d, best)]); tracerM.opacity = 0.9;
    if (hit) {
      hit.hits++; W.hits++; xh.className = 'xh on hit'; setTimeout(() => { xh.className = W.gun ? 'xh on' : 'xh'; }, 140);
      au().ev.thud(); hit.cd = Math.max(hit.cd, 1.4); hit.a.root.rotation.z = 0.25;
      if (hit.hits >= 2) retreat(hit);
    }
    if (--W.mag <= 0) { W.reload = 1.3; L.toast('换弹匣'); au().ev.keys(0.3); }
  }
  function hurt(n) {
    W.hp -= n; W.hitT = L.t; L.shake = Math.max(L.shake, 0.09); au().ev.heartbeat(1); au().ev.slip(); vig.style.opacity = '0.85';
    if (W.hp <= 0 && !K.failOn) { W.hp = 0; hopper.hold('slump'); K.fail('霍普中弹倒下了 — 封舱停在了上一段', L.cp); }
  }
  function updateGun(dt) {
    if (W.reload > 0) { W.reload -= dt; if (W.reload <= 0) W.mag = 8; }
    W.aimT = Math.max(0, W.aimT - dt);
    const aim = W.aim || W.aimT > 0; L.aimLock = aim; hopper.overlay(aim ? 'aim_pistol' : null);
    if (L.t - W.hitT > 3 && W.hp < 100) W.hp = Math.min(100, W.hp + dt * 8);
    // 控制桌可用 → 封舱进度往前走；被打中控制桌 → 状态灯熄灭、特有警报
    if (W.off > 0) { W.off -= dt; S.alarm.I = Math.max(0, Math.sin(L.t * 14)) * 3; if (W.off <= 0) { statusOn(true); S.alarm.I = 0; } }
    else if (L.canMove) W.seal = Math.min(W.stage === 1 ? 50 : 100, W.seal + dt * 3.0);
    if (W.stage === 2) S.vines.scale.setScalar(1 - (W.seal - 50) / 50 * 0.25);
    for (const g of G) {
      const a = g.a; a.root.rotation.z *= Math.max(0, 1 - dt * 6);
      if (g.st === 'enter' && !a.want) g.st = 'fight';
      if (g.st !== 'fight' || L.inCine || !L.canMove || K.failOn) { g.warn = 0; continue; }
      const tgtP = g.tgt === 'console' ? CON : hopper.pos.clone().add(V(0, 1.2, 0));
      a.face(tgtP.x, tgtP.z); a.overlay('aim_pistol');
      g.cd -= dt; g.warn = g.cd < 0.7 ? 1 : 0;
      if (g.cd <= 0) {
        g.cd = 1.9 + Math.random() * 1.1;
        const from = g.pist.userData.muzzle.getWorldPosition(V());
        S.muzzle.position.copy(from); S.muzzle.intensity = 20; au().ev.snap(); au().ev.doorShut();
        if (g.tgt === 'console') { if (!covered(from, CON) && W.off <= 0 && Math.random() < 0.6) { W.off = 3.5; statusOn(false); au().ev.clang(0.7); if (!W.said.off) { W.said.off = true; L.hintFlash('控制桌被打中了 — 封舱中断！把打控制桌的那个压回去', 3); } } }
        else { const sh = enemyShot(from, tgtP, BOXES, 74, WEAPON.colt45.range); tracerG.setFromPoints([from, sh.end]); tracerM.opacity = 0.5; if (sh.hit) hurt(14); }
        // 换一下目标
        if (Math.random() < 0.3) g.tgt = g.tgt === 'console' ? 'hopper' : 'console';
      }
    }
    // 打完一波还没到点：再上一个人
    if (W.gun && !G.some(g => g.st === 'fight' || g.st === 'enter') && W.seal < (W.stage === 1 ? 50 : 100) && !W.reinfT) { W.reinfT = 4; }
    if (W.reinfT) { W.reinfT -= dt; if (W.reinfT <= 0) { W.reinfT = 0; const free = G.filter(g => g.st === 'gone' || g.st === 'off').slice(0, 2); if (free.length) spawn(free.map(g => g.i), [Math.floor(Math.random() * 5), Math.floor(Math.random() * 5)].slice(0, free.length)); } }
    hud.querySelector('.hp i').style.width = W.hp + '%';
    hud.querySelector('.seal i').style.width = W.seal + '%';
    hud.querySelector('.mg').textContent = W.reload > 0 ? '换弹匣 …' : `弹匣 ${W.mag} / 8` + (W.off > 0 ? '　· 封舱中断' : '');
    const vo = +vig.style.opacity || 0; if (vo > 0) vig.style.opacity = Math.max(0, vo - dt * 1.6).toFixed(2);
    // 伤害预警：举枪瞄着的人枪口一闪一闪
    for (const g of G) if (g.warn && g.a.vis && Math.sin(L.t * 30) > 0.3) { const p = g.pist.userData.muzzle.getWorldPosition(V()); S.muzzle.position.copy(p); S.muzzle.intensity = Math.max(S.muzzle.intensity, 2); }
  }
  function update(dt) {
    S.update(dt, cam.position);
    mark.update(dt);
    S.muzzle.intensity *= Math.max(0, 1 - dt * 30);
    tracerM.opacity *= Math.max(0, 1 - dt * 20);
    if (S.ring.visible) S.ring.material.emissiveIntensity = 2 + Math.sin(L.t * 2.4) * 0.5;
    if (S.monster.visible) { const U = S.monster.userData; U.t += dt; U.body.position.y = 1.25 + Math.sin(U.t * 2) * 0.02; S.monster.position.x = 0.3 + Math.sin(U.t * 0.5) * 0.3; }
    if (W.gun) updateGun(dt);
    if (W.kR > 0.01) reach(keeper, KR, W.kPt, W.kR, 'r');
    if (W.hR > 0.01) reach(hopper, HR, W.hPt, W.hR, 'r');
    K.postAnim();
  }

  L.start(api.from || 'gate');
  return L;
}

// =====================================================================
//  m33 · 芭芭拉的父亲（霍普）19:35 霍兰德家
// =====================================================================
function levelM33(api) {
  const P = SP.m33;
  const CPS = ['door', 'table', 'talk', 'porch'];
  let L, K;
  const W = { said: {}, sleeveGo: false, sleeve: false, glassGo: false, glasses: false, matched: false, outGo: false, hR: 0, hPt: V(), oR: 0, oPt: V(), nR: 0, nPt: V() };
  const cfg = baseCfg('m33', CPS, {
    expoIn: 1.3, expoOut: 2.4, camIn: 1.8, walkSpeed: 1.35,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { sleeve: W.sleeve, glasses: W.glasses, matched: W.matched }, fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatDoor, beatTable, beatTalk, beatPorch], 'm33a', 'm33');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const hopper = L.actor('hopper', { player: true, name: '霍普' });
  const holland = L.actor('brenner', { name: '霍兰德' });
  const nancy = L.actor('nancy', { name: '南希' });
  tint(holland, 0.9, 0xb89a78);
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '霍兰德': holland, '南希': nancy };
  const HR = armRig(hopper, 'r'), OR = armRig(holland, 'r'), NR = armRig(nancy, 'r');
  const wrap = forearmWrap(hopper);
  const mark = makeMarker(L);
  // 霍普手里的透明袋
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.015), new THREE.MeshStandardMaterial({ color: 0xd8e4e8, roughness: 0.15, transparent: true, opacity: 0.55 })); L.scene.add(bag);
  L.warmViews = views([[1.6, 1.4, -4.6, -1.6, 1.1, -2.4], [-0.4, 1.5, -1.2, -2.2, 1.4, -2.8], [0.9, 2.0, 0.2, 0.9, 0.78, 0.9], [2.6, 1.4, -0.6, 0.6, 0.95, 1.1], [0, 1.6, -0.8, 0.9, 1.0, 1.0],
    [0.4, 1.4, -2.2, 0, 1.2, -4.2], [1.4, 1.5, -5.4, 2.6, 1.0, -9.5]]);
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    for (const a of [hopper, holland, nancy]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.said = {}; W.hR = W.oR = W.nR = 0; W.sleeveGo = false; W.glassGo = false; W.outGo = false;
    S.coat.visible = at > 0; S.bagDoc.visible = at === 2; S.photo.visible = at === 2; S.portrait.visible = false;
    S.glasses.visible = at >= 2; S.kerchief.visible = true; S.receipt.visible = at >= 3;
    W.sleeve = at >= 2; W.glasses = at >= 2; W.matched = at >= 3;
    fromHand(L, bag); bag.visible = at === 0;
    if (at === 0) {
      hopper.place(P.hope0[0], P.hope0[1], 0); nancy.place(P.stool[0], P.stool[1] + 0.05, Math.PI / 2); nancy.hold('sit', { instant: true, loop: true }); holland.place(P.holland0[0], P.holland0[1], Math.PI);
      toHand(hopper, 'l', bag, V(0, -0.12, 0.05)); bag.visible = true; state.yaw = Math.PI; state.pitch = -0.05;
    } else if (at <= 2) {
      hopper.place(1.65, 0.1, -Math.PI / 2 - 0.5); holland.place(0.9, -0.05, 0); holland.hold('sit', { instant: true, loop: true }); nancy.place(-0.25, 0.9, Math.PI / 2); nancy.hold('sit', { instant: true, loop: true });
      state.yaw = Math.PI / 2 + 0.6; state.pitch = -0.35;
    } else {
      hopper.place(0.1, -2.4, Math.PI); holland.place(0.9, -0.05, 0); holland.hold('sit', { instant: true, loop: true }); nancy.place(-0.4, -2.3, Math.PI);
      state.yaw = 0; state.pitch = -0.05;
    }
    L.dynSolids = () => [];
  }
  // ---------------------------------------------------------------- 33A【演出 10 秒】门外的侧面双人景，屋内保持深焦
  async function beatDoor(first) {
    L.phase = 'm33-A'; L.cp = 'door';
    if (first) { await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '芭芭拉的父亲', '霍兰德家 · 11 月 9 日 19:35');
      hopper.walkTo(0, -3.4, 0.8);
      await L.shot({ pos: V(1.8, 1.35, -4.7), look: V(-1.6, 1.15, -2.5), mm: 32, dur: 2.6, ap: 0.03 });
      L.cardOff();
      // 霍兰德先生替南希收起湿外套
      W.oPt.copy(nancy.pos).add(V(0.1, 1.0, 0)); holland.face(nancy.pos.x, nancy.pos.z); await L.tween(0.5, k => { W.oR = k; });
      await L.wait(0.3); holland.walkTo(P.hook[0] + 0.2, -2.45, 0.8); await L.wait(0.9); holland.faceYaw(Math.PI);
      W.oPt.set(P.hook[0] + 0.15, 1.65, -2.82); S.coat.visible = true; au().ev.papers();
      // 转过来看到霍普手里透明袋，手停在衣钩上
      await L.shot({ pos: V(-0.6, 1.55, -1.4), look: () => holland.head(V()).add(V(0, -0.1, -0.2)), mm: 45, dur: 0.1, ap: 0.3 });
      holland.face(hopper.pos.x, hopper.pos.z);
      await L.say('霍兰德', '现在可以告诉我了？');
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.7, 0.0, 0.8)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('霍普', '可以。我先给你看两样东西。');
      await L.tween(0.4, k => { W.oR = 1 - k; });
    });
    L.fade(true, 600); await L.wait(0.7);
    L.cp = 'table';
  }
  // ---------------------------------------------------------------- 33B【可玩】桌侧俯角，前景只拍物品：衣袖、眼镜
  async function beatTable(first) {
    L.phase = 'm33-B'; L.cp = 'table';
    stage('table');
    if (first) await boot(L, api, 1000); else L.fade(false, 700);
    handsFree(L); state.yaw = Math.PI / 2 + 0.6; state.pitch = -0.4;
    L.objective('出示县方核验的记录<br><small>先翻衣袖的照片给父亲看 · 再请南希取出眼镜</small>');
    mark(V(0.8, 1.0, 0.75));
    L.addInteract({ pos: V(0.75, 0.85, 0.7), r: 1.6, cone: 1.3, label: '翻开衣袖的照片', on: () => !W.sleeve, use: () => { W.sleeveGo = true; } });
    L.addInteract({ pos: () => nancy.head(V()).add(V(0, -0.3, 0)), r: 2.2, cone: 1.3, label: '请南希取出眼镜', on: () => W.sleeve && !W.glasses, use: () => { W.glassGo = true; } });
    await L.until(() => {
      if (W.sleeveGo && !W.sleeve) { W.sleeveGo = false; W.sleeve = true; L.canMove = false; showSleeve().then(() => { handsFree(L); mark(() => nancy.head(V()).add(V(0, 0.2, 0))); }).catch(() => {}); }
      return W.glassGo;
    });
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      // 南希从手帕里取出眼镜
      W.nPt.copy(S.kerchief.position).add(V(0, 0.03, 0)); await L.tween(0.5, k => { W.nR = k; });
      S.glasses.visible = true; au().ev.papers(); await L.tween(0.3, k => { W.nR = 1 - k; });
      await L.shot({ pos: V(0.35, 1.25, 1.6), look: S.glasses.position.clone(), mm: 70, dur: 1.2, ap: 0.8, focus: 0.5 });
      // 父亲认出反缝的针脚，随后看向南希指出的镜片旧缺口
      W.nPt.copy(S.glasses.position).add(V(0.04, 0.02, 0)); await L.tween(0.4, k => { W.nR = k; });
      await L.shot({ pos: () => holland.head(V()).add(V(0.5, 0.05, 0.6)), look: head(holland), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('霍兰德', '那个口是我缝的。她嫌扎手，后来自己把线剪短了。');
      await L.tween(0.3, k => { W.nR = 1 - k; });
    });
    W.glasses = true; W.matched = true;
    L.toast('▸ 双重辨认 · 衣物 — 家属辨认 · 眼镜 — 最后现场');
    L.cp = 'talk';
  }
  async function showSleeve() {
    await L.cine(async () => {
      hopper.face(0.9, 0.9);
      W.hPt.set(0.95, 0.82, 0.6); await L.tween(0.5, k => { W.hR = k; });
      S.bagDoc.visible = true; S.photo.visible = true; au().ev.papers();
      await L.tween(0.3, k => { W.hR = 1 - k; });
      // 前景只拍物品
      await L.shot({ pos: V(0.95, 1.25, 1.05), look: V(0.95, 0.79, 0.6), mm: 60, dur: 1.8, ap: 0.8, focus: 0.5 });
    });
  }
  // ---------------------------------------------------------------- 33C【演出 22 秒】固定三人景，关键句后留空拍
  async function beatTalk(first) {
    L.phase = 'm33-C'; L.cp = 'talk';
    if (first) await boot(L, api, 1000);
    L.canMove = false;
    await L.cine(async () => {
      await L.shot({ pos: V(2.9, 1.3, -0.4), look: V(0.6, 0.95, 1.0), mm: 32, dur: 0.1, ap: 0.12 });
      L.showSub('', '霍普把医疗记录上的死亡确认、遗体现在的位置，一条一条说清楚。'); await L.wait(3.6); L.hideSub();
      await L.wait(1.6);
      // 父亲看着照片边缘，很久才把收据推到自己面前
      S.receipt.visible = true; W.oPt.copy(S.receipt.position).add(V(0, 0.03, 0)); await L.tween(1.4, k => { W.oR = k; });
      au().ev.papers(); await L.tween(0.4, k => { W.oR = 1 - k; });
      await L.shot({ pos: () => holland.head(V()).add(V(0.55, 0.05, 0.7)), look: head(holland), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('霍兰德', '我可以什么时候把她带回家？');
      await L.wait(1.0);
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.6, 0.0, 0.7)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '县里已经知道保全室的地址。我今晚去拿移交许可。');
      await L.wait(1.2);
      // 南希把一张芭芭拉戴眼镜的照片推到旁边，待父亲点头才把现场照片收回证物袋
      S.portrait.visible = true; W.nPt.copy(S.portrait.position).add(V(0, 0.02, 0)); await L.tween(0.5, k => { W.nR = k; });
      await L.tween(0.6, k => { S.portrait.position.x = 1.3 + 0.12 * k; W.nPt.copy(S.portrait.position).add(V(0, 0.02, 0)); });
      await L.shot({ pos: V(2.9, 1.3, -0.4), look: V(0.6, 0.95, 1.0), mm: 32, dur: 0.1, ap: 0.12 });
      await L.wait(1.4);
      W.nPt.copy(S.photo.position).add(V(0, 0.02, 0)); await L.wait(0.5); S.photo.visible = false; S.bagDoc.visible = false; au().ev.papers();
      await L.tween(0.4, k => { W.nR = 1 - k; });
      await L.wait(1.2);
    });
    L.cp = 'porch';
  }
  // ---------------------------------------------------------------- 33D【混合】内门构图接站起动作，跨门后跟拍到外廊
  async function beatPorch(first) {
    L.phase = 'm33-D'; L.cp = 'porch';
    if (first) await boot(L, api, 1000);
    L.canMove = false;
    await L.cine(async () => {
      // 南希扶稳有点晃的桌脚，陪父亲把收据放好
      if (nancy.motion && nancy.motion.playing === 'sit') { nancy.release(); nancy.play('stand_up'); await L.wait(1.0); }
      au().ev.creak(0.3);
      await L.shot({ pos: V(-0.2, 1.3, -2.6), look: V(0.4, 1.0, 0.6), mm: 32, dur: 1.4, ap: 0.12 });
      nancy.walkTo(-0.3, -2.4, 0.9); hopper.walkTo(0.3, -2.5, 0.9);
      await L.wait(1.6);
    });
    handsFree(L); state.yaw = 0; state.pitch = -0.05;
    L.objective('跟南希到外廊');
    mark(V(0, 1.6, -4.0));
    nancy.walkTo(-0.4, -4.2, 0.9).catch(() => {});
    await L.until(() => hopper.pos.z < -3.7);
    mark(null); L.canMove = false; L.objective('');
    await L.cine(async () => {
      nancy.face(hopper.pos.x, hopper.pos.z); hopper.face(nancy.pos.x, nancy.pos.z);
      await L.shot({ pos: () => nancy.head(V()).add(V(-0.6, 0.0, -0.8)), look: head(nancy), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('南希', '等我亲眼看见县里签收，我才回家。');
      await L.shot({ pos: () => hopper.head(V()).add(V(0.6, 0.0, -0.8)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '我等县里的授权。签收前我叫你去接收口。');
    });
    await bankPanel();
    await L.cine(async () => {
      // 乔纳森在外等威尔的消息，南希走向他的车，镜头随她落到副驾驶侧
      nancy.walkTo(P.car[0] - 1.25, P.car[1] + 0.8, 1.0);
      await L.shot({ pos: V(0.6, 1.5, -5.0), pos2: V(1.1, 1.4, -7.2), look: () => nancy.head(V()).add(V(0, -0.2, 0)), mm: 35, mm2: 40, dur: 3.6, ap: 0.2 });
      au().ev.carDoor(false);
      await L.shot({ pos: V(P.car[0] - 2.6, 1.2, P.car[1] + 1.6), look: V(P.car[0] - 0.9, 1.0, P.car[1] + 0.6), mm: 40, dur: 1.4, ap: 0.3 });
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  function bankPanel() {
    const { box, close } = K.panel(`<h3>南希留下的副本 · 夹页里的银行附页</h3><div class="row"><div class="card"><b>家属转运资料（副本）</b>案号 <span class="n" data-k="a">HPD-83-1108-B</span><br>失踪人：芭芭拉·霍兰德</div><div class="card"><b>交割附页（影印）</b>霍金斯镇银行 · 19:55 · 特别安置费<br>关联编号 <span class="n" data-k="b">HPD-83-1108-B</span></div></div><p class="msg">南希把两张纸压到一起 — 对一下编号。</p><div class="row"><button class="ok">编号相同</button><button>对不上</button></div>`);
    const msg = box.querySelector('.msg'); const [ok, no] = box.querySelectorAll('.row button');
    let res; const done = new Promise(r => { res = r; });
    ok.onclick = () => { au().ev.papers(); msg.textContent = '编号和芭芭拉的案号一样。'; setTimeout(() => { close(); res(); }, 900); };
    no.onclick = () => { au().ev.tap(0.4); msg.textContent = '再看一遍 — 两张纸上的编号一个字都不差。'; };
    L.bankApi = { ok: () => ok.onclick() };
    return done;
  }
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    if (W.hR > 0.01) reach(hopper, HR, W.hPt, W.hR, 'r');
    if (W.oR > 0.01) reach(holland, OR, W.oPt, W.oR, 'r');
    if (W.nR > 0.01) reach(nancy, NR, W.nPt, W.nR, 'r');
    K.postAnim();
  }

  L.start(api.from || 'door');
  return L;
}
