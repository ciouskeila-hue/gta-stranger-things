// kit-action.js — m33a 以后的关卡共用的动作件：街机驾驶（车 + 追车镜头 + 车身耐久 / 警星）与掩体枪战（照 m20 / m32：命中可读、两枪退场、伤害预警）
//   不改骨骼、不加模型：车用 act1-set / set-m06m07 / set-m10 里现成的车，人用现成演员。
import * as THREE from './vendor/three.module.min.js';
import { V, clamp, lerp } from './levelkit.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const angWrap = d => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
export const ACSS = `
#lvl .drv{position:absolute;right:26px;top:22px;width:250px;font:600 13px "Microsoft YaHei",sans-serif;color:#eef2ee;text-shadow:0 1px 3px #000;opacity:0;transition:opacity .3s;z-index:6}
#lvl .drv.on{opacity:1}#lvl .drv .seg{font:900 20px/1 Impact,"Microsoft YaHei";letter-spacing:3px;color:#ffd23c;margin-bottom:6px}
#lvl .drv .stars{font:22px/1 Arial;letter-spacing:4px;color:#4a4a4a;margin:4px 0 2px}#lvl .drv .stars b{color:#ffd23c;text-shadow:0 0 8px #ffb000}#lvl .drv .stars.blink b{animation:stb .5s steps(2) infinite}
@keyframes stb{50%{color:#4a4a4a;text-shadow:none}}
#lvl .drv .bar{position:relative;height:9px;margin:16px 0 4px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.35)}
#lvl .drv .bar i{display:block;height:100%;width:100%;background:#7ad07a}#lvl .drv .bar.m i{background:#e8603a}
#lvl .drv .bar span{position:absolute;left:0;top:-17px;font-size:12px}
#lvl .gunhud{position:absolute;left:26px;bottom:24px;width:230px;font:600 13px "Microsoft YaHei";color:#eef2ee;text-shadow:0 1px 3px #000;opacity:0;transition:opacity .3s;z-index:6}
#lvl .gunhud.on{opacity:1}#lvl .gunhud .hp{height:8px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.35);margin-top:4px}#lvl .gunhud .hp i{display:block;height:100%;width:100%;background:#d8e8d0}
#lvl .gunhud .p2{height:8px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.35);margin-top:12px;position:relative;display:none}#lvl .gunhud .p2 i{display:block;height:100%;width:0;background:#ffd23c}
#lvl .xh2{position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px;opacity:0;transition:opacity .15s;z-index:6}
#lvl .xh2::before,#lvl .xh2::after{content:"";position:absolute;background:rgba(240,240,230,.85)}#lvl .xh2::before{left:8px;top:0;width:2px;height:18px}#lvl .xh2::after{top:8px;left:0;height:2px;width:18px}
#lvl .xh2.on{opacity:1}#lvl .xh2.hit::before,#lvl .xh2.hit::after{background:#ff5a3a}
#lvl .vig2{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,transparent 45%,rgba(160,0,0,.55));opacity:0;z-index:5}
`;
function css(L) { if (L.__acss) return; L.__acss = true; const s = document.createElement('style'); s.textContent = ACSS; L.ui.appendChild(s); }

// =====================================================================
//  街机驾驶：车头朝 +z（yaw 0），A 左 / D 右；车当成半径 r 的圆，和 S.solids 的盒子做推开
// =====================================================================
export function makeDriver(L, api, o) {
  css(L);
  const D = { x: 0, z: 0, yaw: 0, v: 0, steer: 0, hp: 100, on: false, camP: null, vmax: o.vmax || 18, r: o.r || 1.25, hitT: 0, lastHit: 0 };
  const hud = document.createElement('div'); hud.className = 'drv';
  hud.innerHTML = `<div class="seg"></div>${o.stars ? '<div class="stars"></div>' : ''}<div class="bar hp"><span>车身</span><i></i></div><div class="bar m" style="display:none"><span></span><i></i></div>`;
  L.ui.appendChild(hud);
  const segEl = hud.querySelector('.seg'), hpEl = hud.querySelector('.hp i'), mBar = hud.querySelector('.bar.m'), mEl = mBar.querySelector('i'), mLab = mBar.querySelector('span'), stEl = hud.querySelector('.stars');
  D.hud = { title: t => { segEl.textContent = t; }, meter: (lab, v) => { if (lab == null) { mBar.style.display = 'none'; return; } mBar.style.display = ''; mLab.textContent = lab; mEl.style.width = clamp(v, 0, 1) * 100 + '%'; },
    stars: (n, blink) => { if (!stEl) return; stEl.innerHTML = [0, 1, 2, 3, 4].map(i => (i < n ? '<b>★</b>' : '★')).join(''); stEl.classList.toggle('blink', !!blink); }, show: v => hud.classList.toggle('on', !!v) };
  D.set = (x, z, yaw, v = 0) => { D.x = x; D.z = z; D.yaw = yaw; D.v = v; D.steer = 0; D.place(); };
  D.place = () => { const c = o.car; c.position.set(D.x, 0, D.z); c.rotation.y = D.yaw; if (o.onPlace) o.onPlace(D); };
  D.fwd = out => out.set(Math.sin(D.yaw), 0, Math.cos(D.yaw));
  // 追车镜头 —— 照 re3 CCam::Process_Cam_On_A_String（"挂在绳子上"）：机位不锁车尾，只按「机位 → 车」的方向拖着走，
  //   水平距离夹在 CA_MIN_DISTANCE 8.5 m ~ CA_MAX_DISTANCE 9.95 m 之间（按这辆车的大小缩放），高度 = 目标 + 0.8 m + 最大距离 × sin(25°)，
  //   离路面至少 0.9 m（WorkOutCamHeightWeeCar）；车头掉过来对着镜头时把机位绕回车尾（RotCamIfInFrontCar）
  D.cam = (dt, camera, post) => {
    const fx = Math.sin(D.yaw), fz = Math.cos(D.yaw), k = o.camScale || 0.72;
    const MIN = 8.5 * k, MAX = 9.95 * k, tgt = _b.set(D.x, 0.6, D.z);
    if (!D.camP) D.camP = V(D.x - fx * MAX, 0.6 + 0.8 + MAX * 0.42 * (o.camUpK || 0.75), D.z - fz * MAX);
    let dx = D.camP.x - tgt.x, dz = D.camP.z - tgt.z, len = Math.hypot(dx, dz) || 0.002;
    // RotCamIfInFrontCar：镜头跑到车头前半边就往车尾转回去（快的时候转得快）
    const behindX = -fx, behindZ = -fz, dot = (dx * behindX + dz * behindZ) / len;
    const swing = Math.min(1, dt * (dot < 0 ? 4.5 : 1.2 + Math.abs(D.v) * 0.12));
    dx += (behindX * len - dx) * swing; dz += (behindZ * len - dz) * swing; len = Math.hypot(dx, dz) || 0.002;
    const L2 = clamp(len, MIN, MAX);
    D.camP.x = tgt.x + dx / len * L2; D.camP.z = tgt.z + dz / len * L2;
    const ground = L.S.groundY ? L.S.groundY(D.camP.x, D.camP.z) : 0;
    const y = Math.max(tgt.y + 0.8 + MAX * Math.sin(25 * Math.PI / 180) * (o.camUpK || 0.75), ground + 0.9);
    D.camP.y += (y - D.camP.y) * Math.min(1, dt * 6);
    camera.position.copy(D.camP); camera.up.set(0, 1, 0); camera.lookAt(_a.set(D.x + fx * 2.5, tgt.y + 0.8, D.z + fz * 2.5));
    const fov = 58 + clamp(Math.abs(D.v) / D.vmax, 0, 1) * 9; camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
    post.uniforms.uAperture.value = 0.02; post.uniforms.uFocus.value = 8;
  };
  D.start = () => { D.on = true; L.canMove = false; L.camMode = 'custom'; L.customCam = D.cam; D.camP = null; D.hud.show(true); };
  D.stop = () => { D.on = false; D.hud.show(false); L.engineGain = 0; };
  D.damage = (n, msg) => { if (L.t - D.lastHit < 0.6) return; D.lastHit = L.t; D.hp -= n; L.shake = Math.max(L.shake, 0.08 + n / 200); const au = L.au(); au.ev.thud(); au.ev.cartHit && au.ev.cartHit(0.8); if (msg) L.hintFlash(msg, 1.4); };
  D.update = dt => {
    if (!D.on || L.inCine) return;
    const k = api.keys;
    const thr = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    const st = (k.KeyA || k.ArrowLeft ? 1 : 0) - (k.KeyD || k.ArrowRight ? 1 : 0);
    const vmax = D.vmax;
    if (thr > 0) D.v = Math.min(vmax, D.v + dt * (D.v < 8 ? 8 : 4.5)); else if (thr < 0) D.v = Math.max(-5, D.v - dt * (D.v > 0 ? 15 : 4)); else D.v *= Math.max(0, 1 - dt * 0.45);
    if (D.v > vmax) D.v = Math.max(vmax, D.v - dt * 10);
    D.steer += (st - D.steer) * Math.min(1, dt * 5);
    D.yaw += D.steer * dt * clamp(D.v / 6, -1, 1) * (o.turn || 1.25);
    D.x += Math.sin(D.yaw) * D.v * dt; D.z += Math.cos(D.yaw) * D.v * dt;
    // 撞墙 / 撞房子：推开 + 按速度掉耐久
    const sol = (o.solids ? o.solids() : L.S.solids);
    for (const s of sol) {
      const cx = clamp(D.x, s[0], s[2]), cz = clamp(D.z, s[1], s[3]), dx = D.x - cx, dz = D.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < D.r * D.r) {
        const d = Math.sqrt(d2) || 1e-3, push = D.r - d; D.x += (dx / d) * push; D.z += (dz / d) * push;
        const hitV = Math.abs(D.v); if (hitV > 4) D.damage(Math.min(22, hitV * 1.1), o.hitMsg || '撞上了');
        D.v *= 0.55;
      }
    }
    if (o.bounds) { const b = o.bounds; D.x = clamp(D.x, b[0], b[2]); D.z = clamp(D.z, b[1], b[3]); }
    D.place();
    L.engineGain = o.engine ?? 0.28; L.engineSpeed = 1 + Math.abs(D.v) * 0.32;
    hpEl.style.width = clamp(D.hp, 0, 100) + '%'; hpEl.style.background = D.hp < 35 ? '#e8603a' : '#7ad07a';
  };
  return D;
}
// =====================================================================
//  追车 AI —— 照 re3（GTA3 开源复刻）src/control/CarAI.cpp / CarCtrl.cpp
//   · 两档任务：远（FARAWAY，沿玩家开过的路走 = re3 的路网寻路）↔ 近（CLOSE，直接朝人开）
//       近 → 远：距离 > 50 m（FindSwitchDistanceFar，执法车）；远 → 近：距离 < 30 m（FindSwitchDistanceClose）
//   · 近身两种打法（FindPoliceCarMissionForWantedLevel 按警星随机分配）：
//       RAMPLAYER  直接朝人现在的位置撞
//       BLOCKPLAYER 朝「人 + 速度 × 提前量」开（提前速度封顶 MAX_SPEED_TO_ACCOUNT_IN_INTERCEPTING = 0.13 游戏单位 ≈ 6.5 m/s），
//                   5 m 内拉手刹横停（DISTANCE_TO_SWITCH_FROM_BLOCK_TO_STOP），被甩到 10 m 外再接着追（..._FROM_STOP_TO_BLOCK）
//   · 巡航速度按警星（FindPolice CarSpeedForWantedLevel，GAME_SPEED_TO_CARAI_SPEED = 60）：
//       0 星 12–16 · 1 星 25 · 2 星 34 · 3 星 0.9 × 极速 · 4 星 1.2 × · 5 星 1.25 × · 6 星 1.3 ×（换算成这辆追车极速的比例）
//       1 星时 MellowOutChaseSpeed：贴近就收油（< 10 m → 15，< 20 m → 22，其余 25）
//   · 撞上玩家车：玩家几乎停住（< 0.05 游戏单位 ≈ 2.5 m/s）→ 倒车 0.8 秒（TEMPACT_REVERSE），否则倒 0.05 秒
//   · 玩家停住且被堵满 2.5 秒（TIME_COPS_WAIT_TO_EXIT_AFTER_STOPPING）、10 m 内 → 下车抓人（onBust）
//   · 自己卡住（车速 < 0.9 m/s、一直顶着东西 2 秒）→ 倒车 1.5 秒、方向盘反打（CCarAI::UpdateCarAI）
// =====================================================================
const CARAI = { close: 30, far: 50, blockStop: 5, stopBlock: 10, leadMax: 6.5, bustT: 2.5, playerStill: 2.5 };
// 警星 → 巡航速度，换算成「追车极速」的比例（re3 的 GTA3 车极速约 0.5 游戏单位 = 30 CarAI 单位）
export function copSpeedRatio(stars) { return [0.47, 0.83, 1.13, 0.9, 1.2, 1.25, 1.3][clamp(stars | 0, 0, 6)]; }
export function makeChaser(L, D, mesh, o = {}) {
  const vmax = o.vmax || D.vmax * 1.02;            // 追车自己的极速（和玩家车差不多，re3 的警车也是普通轿车的 handling）
  const C = { mesh, x: 0, z: 0, yaw: 0, v: 0, on: false, trail: [], mission: 'far', style: o.style || 'ram', blockStop: false, temp: null, tempT: 0, stuckT: 0, blockedT: 0, hitT: 0, ramT: o.ramT || 0 };
  C.stars = () => (o.stars ? o.stars() : 2);
  C.pickStyle = () => { const s = C.stars(), r = Math.random() * 4; C.style = o.style || (s <= 1 ? 'block' : s === 2 ? (r >= 3 ? 'ram' : 'block') : s === 3 ? (r >= 2 ? 'ram' : 'block') : (r >= 1 ? 'ram' : 'block')); };
  C.set = (x, z, yaw) => { C.x = x; C.z = z; C.yaw = yaw; C.v = 0; C.trail = []; C.mission = 'far'; C.temp = null; C.stuckT = 0; C.blockedT = 0; C.blockStop = false; C.pickStyle(); C.place(); };
  C.place = () => { mesh.position.set(C.x, 0, C.z); mesh.rotation.y = C.yaw; };
  C.dist = () => Math.hypot(D.x - C.x, D.z - C.z);
  C.cruise = dist => {
    const s = C.stars();
    if (s === 1 && Math.abs(D.v) > 0.5) return vmax * (dist < 10 ? 0.5 : dist < 20 ? 0.73 : 0.83);
    return vmax * Math.min(1, copSpeedRatio(s));
  };
  C.update = (dt, ram, onBust) => {
    if (!C.on) return;
    const dist = C.dist();
    // 路网：记下玩家开过的点（远档沿着走）
    const lastT = C.trail[C.trail.length - 1];
    if (!lastT || Math.hypot(lastT[0] - D.x, lastT[1] - D.z) > 1.5) C.trail.push([D.x, D.z]);
    if (C.trail.length > 260) C.trail.shift();
    // 任务切换（re3 STATUS_PHYSICS 里的 switch）
    if (C.mission === 'far' && dist < CARAI.close) { C.mission = 'close'; C.pickStyle(); }
    else if (C.mission === 'close' && dist > CARAI.far) { C.mission = 'far'; }
    // 目标点
    let tx, tz;
    if (C.mission === 'far') {
      let t = C.trail[0];
      while (t && Math.hypot(t[0] - C.x, t[1] - C.z) < 3 && C.trail.length > 1) { C.trail.shift(); t = C.trail[0]; }
      if (!t) return; tx = t[0]; tz = t[1];
    } else if (C.style === 'block') {
      const pv = Math.min(Math.abs(D.v), CARAI.leadMax), lead = clamp(dist / Math.max(4, C.v + 1), 0, 1.2);
      tx = D.x + Math.sin(D.yaw) * pv * lead * Math.sign(D.v || 1); tz = D.z + Math.cos(D.yaw) * pv * lead * Math.sign(D.v || 1);
      if (!C.blockStop && dist < CARAI.blockStop) C.blockStop = true;
      else if (C.blockStop && dist > CARAI.stopBlock) C.blockStop = false;
      C.trail = C.trail.slice(-4);
    } else { tx = D.x; tz = D.z; C.trail = C.trail.slice(-4); }
    // 临时动作：倒车
    if (C.temp === 'reverse') {
      C.tempT -= dt; C.v += (-4 - C.v) * Math.min(1, dt * 4); C.yaw -= C.steerRev * dt * 0.8;
      if (C.tempT <= 0) C.temp = null;
    } else {
      let want = C.cruise(dist);
      if (C.mission === 'close' && C.style === 'block' && C.blockStop) want = 0;   // 手刹横停
      if (o.ramT && C.mission === 'close' && C.style === 'ram') { C.ramT -= dt; if (C.ramT < 0 && dist < 14) want = vmax; }
      C.v += (want - C.v) * Math.min(1, dt * (want < C.v ? 3.0 : 1.4));
      const ty = Math.atan2(tx - C.x, tz - C.z), da = angWrap(ty - C.yaw);
      C.steer = clamp(da * 3, -1, 1);
      C.yaw += C.steer * dt * clamp(Math.abs(C.v) / 6, 0.3, 1) * (C.blockStop ? 2.2 : 1.4);
      // 卡住
      if (Math.abs(C.v) < 0.9 && want > 2) C.stuckT += dt; else C.stuckT = Math.max(0, C.stuckT - dt);
      if (C.stuckT > 2) { C.temp = 'reverse'; C.tempT = 1.5; C.steerRev = -C.steer || 1; C.stuckT = 0; }
    }
    C.x += Math.sin(C.yaw) * C.v * dt; C.z += Math.cos(C.yaw) * C.v * dt;
    // 和玩家车相撞：推开、给 ram 回调、倒车
    const dd = C.dist();
    if (dd < 3.1) {
      const nx = (C.x - D.x) / (dd || 1), nz = (C.z - D.z) / (dd || 1); C.x = D.x + nx * 3.1; C.z = D.z + nz * 3.1;
      if (L.t - C.hitT > 0.8 && Math.abs(C.v) > 2.5) { C.hitT = L.t; if (ram) ram(C); if (o.ramT) C.ramT = o.ramT + Math.random() * 3; }
      if (!C.temp) { C.temp = 'reverse'; C.tempT = Math.abs(D.v) < CARAI.playerStill ? 0.8 : 0.05; C.steerRev = 0; }
    }
    // 被堵：玩家停住 + 追车贴着 → 2.5 秒后下车抓人
    if (Math.abs(D.v) < CARAI.playerStill && dd < 10 && C.mission === 'close') C.blockedT += dt; else C.blockedT = 0;
    if (C.blockedT > CARAI.bustT && onBust) { C.blockedT = 0; onBust(C); }
    C.place();
  };
  return C;
}
// =====================================================================
//  步行追人 —— 照 re3 src/peds/CopPed.cpp（CopAI / SetPursuit）：
//   · 15 m 外：跑（PEDMOVE_RUN）；10 m 内收成快走去抓人；比玩家跑步慢一点（GTA3 里警察的跑和玩家的跑同一套动作，玩家能冲刺甩开）
//   · 5 m 内、玩家没在开着的车里 → 抓人动作；2.5 m 内 → 抓住
//   · 30 m 外又看不见人 → 放弃追（ClearPursuit）
//   speeds：pedChaseSpeed(distance, playerRun) 返回这一帧该用的速度（m/s）
// =====================================================================
export const COPPED = { runFar: 15, slowNear: 10, arrestTry: 5, arrest: 2.5, giveUp: 30 };
export function pedChaseSpeed(dist, playerRun = 3.8, playerWalk = 1.45) {
  if (dist > COPPED.runFar) return playerRun * 0.95;
  if (dist > COPPED.slowNear) return playerRun * 0.88;
  if (dist > COPPED.arrestTry) return lerp(playerWalk * 1.25, playerRun * 0.88, (dist - COPPED.arrestTry) / (COPPED.slowNear - COPPED.arrestTry));
  return playerWalk * 1.1;
}

// =====================================================================
//  敌人开枪的命中 —— 照 re3 CWeapon::FireInstantHit：瞄准点 = 目标身体中段，沿射线放到武器射程，
//   再加散布 x/z ±0.2 × (100 − 准度)、y ±0.1 × (100 − 准度)（m_wepAccuracy，普通人 60）；然后真的做一次射线检测（掩体挡得住）
//   武器射程：COLT45 30 m（weapon.dat）
// =====================================================================
export const WEAPON = { colt45: { range: 30, dmg: 14 }, shotgun: { range: 20, dmg: 22 }, rifle: { range: 50, dmg: 18 } };
const _rbox = (oo, d, b) => { let t0 = 0, t1 = 1e9; for (let k = 0; k < 3; k++) { const a = 'xyz'[k], inv = 1 / (d[a] || 1e-9); let ta = (b[k] - oo[a]) * inv, tb = (b[k + 3] - oo[a]) * inv; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t1 < t0) return Infinity; } return t0; };
export function enemyShot(from, target, boxes, accuracy = 60, range = 30, bodyR = 0.42) {
  const inacc = 100 - clamp(accuracy, 0, 100);
  const dir = target.clone().sub(from), dist = dir.length();
  if (dist > range) return { hit: false, end: from.clone().addScaledVector(dir.normalize(), range) };
  const aim = from.clone().addScaledVector(dir.normalize(), range);
  aim.x += (Math.random() * 0.4 - 0.2) * inacc; aim.z += (Math.random() * 0.4 - 0.2) * inacc; aim.y += (Math.random() * 0.2 - 0.1) * inacc;
  const d = aim.sub(from).normalize();
  let block = range;
  for (const b of boxes) { const t = _rbox(from, d, b); if (t < block) block = t; }
  // 射线到目标中心的最近距离
  const oc = target.clone().sub(from), t = oc.dot(d);
  const hit = t > 0 && t < block && oc.addScaledVector(d, -t).length() < bodyR;
  return { hit, end: from.clone().addScaledVector(d, Math.min(block, hit ? t : range)) };
}

// =====================================================================
//  通缉 —— 照 re3 CWanted：混乱值 m_nChaos → 星级（40 / 200 / 400 / 800 / 1600 / 3200）；
//   一星及以下时，每秒检查一次身边 18 m 内有没有警察（WorkOutPolicePresence），没有就减 1 点；两星以上不会自己消，要靠躲开搜索
// =====================================================================
export function makeWanted(o = {}) {
  const Wt = { chaos: o.chaos || 0, t: 0 };
  Wt.level = () => { const c = Wt.chaos; return c < 40 ? 0 : c < 200 ? 1 : c < 400 ? 2 : c < 800 ? 3 : c < 1600 ? 4 : c < 3200 ? 5 : 6; };
  Wt.add = n => { Wt.chaos = Math.min(6400, Wt.chaos + n); };
  Wt.update = (dt, copsNear) => { Wt.t += dt; if (Wt.t < 1) return; Wt.t = 0; if (Wt.level() <= 1 && !copsNear) Wt.chaos = Math.max(0, Wt.chaos - 1); };
  return Wt;
}

// =====================================================================
//  掩体枪战：右键瞄准 · 左键开枪 · R 换弹；敌人两枪退场；有人瞄着你时枪口一闪一闪
// =====================================================================
export function makeGunfight(L, K, api, o) {
  css(L);
  const cam = api.camera, au = L.au, S = L.S;
  const G = { on: false, hp: 100, hitT: -9, mag: o.mag || 8, magMax: o.mag || 8, reload: 0, aim: false, aimT: 0, fired: 0, hits: 0, enemies: o.enemies || [], boxes: o.boxes || [], weapon: 'gun', blindT: 0 };
  const hud = document.createElement('div'); hud.className = 'gunhud'; hud.innerHTML = `<div class="nm">${o.name || ''}</div><div class="hp"><i></i></div><div class="p2"><i></i></div><div class="mg" style="margin-top:8px"></div>`; L.ui.appendChild(hud);
  const xh = document.createElement('div'); xh.className = 'xh2'; L.ui.appendChild(xh);
  const vig = document.createElement('div'); vig.className = 'vig2'; L.ui.appendChild(vig);
  const tracerM = new THREE.LineBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0 }), tracerG = new THREE.BufferGeometry().setFromPoints([V(), V(0, 0, 1)]);
  const tracer = new THREE.Line(tracerG, tracerM); tracer.userData.noBlock = true; tracer.frustumCulled = false; L.scene.add(tracer);
  const flash = new THREE.PointLight(0xffc060, 0, 8, 2); L.scene.add(flash);
  G.flash = flash;
  const rayBox = (oo, d, b) => { let t0 = 0, t1 = 1e9; for (let k = 0; k < 3; k++) { const a = 'xyz'[k], inv = 1 / (d[a] || 1e-9); let ta = (b[k] - oo[a]) * inv, tb = (b[k + 3] - oo[a]) * inv; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t1 < t0) return Infinity; } return t0; };
  const raySphere = (oo, d, c, r) => { const oc = _a.copy(oo).sub(c), b = oc.dot(d), q = oc.lengthSq() - r * r, h = b * b - q; if (h < 0) return Infinity; const t = -b - Math.sqrt(h); return t > 0 ? t : Infinity; };
  G.covered = (from, to) => { const d = to.clone().sub(from), len = d.length(); d.normalize(); for (const b of G.boxes) if (rayBox(from, d, b) < len - 0.3) return true; return false; };
  G.p2 = (lab, v) => { const e = hud.querySelector('.p2'); if (lab == null) { e.style.display = 'none'; return; } e.style.display = 'block'; e.querySelector('i').style.width = clamp(v, 0, 1) * 100 + '%'; e.title = lab; };
  G.setOn = on => { G.on = on; hud.classList.toggle('on', on); xh.className = on ? 'xh2 on' : 'xh2'; if (o.gunMesh) o.gunMesh.visible = on; if (!on) { G.aim = false; L.aimLock = false; o.shooter.overlay(null); } };
  G.retreat = (e, to) => { e.st = 'retreat'; e.a.overlay(null); const t = to || e.exit || o.exit; e.a.walkTo(t[0], t[1], 3.2).then(() => { e.st = 'gone'; e.a.show(false); if (o.onGone) o.onGone(e); }).catch(() => {}); };
  G.spawn = (list) => { for (const s of list) { const e = s.e; Object.assign(e, { st: 'enter', hits: 0, cd: s.cd ?? 1.8, spot: s.spot, blind: 0, warn: 0, tgt: s.tgt || 'player' }); e.a.show(true); e.a.release(); e.a.root.rotation.z = 0; e.a.place(s.from[0], s.from[1], s.fromYaw ?? Math.PI); e.a.walkTo(s.spot[0], s.spot[1], 2.2).catch(() => {}); } };
  G.alive = () => G.enemies.filter(e => e.st === 'fight' || e.st === 'enter' || e.st === 'special');
  G.onMouse = e => { if (!G.on || !L.canMove) return false; if (e.button === 0) { if (G.weapon === 'spray') G.spray(); else G.fire(); return true; } if (e.button === 2) { G.aim = true; return true; } return false; };
  G.onMouseUp = e => { if (e.button === 2) { G.aim = false; return true; } return false; };
  G.onKey = e => {
    if (!G.on) return false;
    if (e.code === 'KeyR' && !e.repeat && G.mag < G.magMax && G.reload <= 0) { G.reload = 1.3; L.toast('换弹匣'); au().ev.keys(0.3); return true; }
    if (o.spray && e.code === 'KeyQ' && !e.repeat) { G.weapon = G.weapon === 'spray' ? 'gun' : 'spray'; L.toast(G.weapon === 'spray' ? '灭火器 · 左键喷 · 白雾里靠近按 E 打倒' : '枪'); if (o.onWeapon) o.onWeapon(G.weapon); return true; }
    return false;
  };
  G.fire = () => {
    if (G.reload > 0 || K.failOn) return;
    G.aimT = 1.0; G.fired++;
    const oo = cam.position.clone(), d = cam.getWorldDirection(V());
    const mz = o.muzzle ? o.muzzle() : o.shooter.head(V()).add(V(0, -0.3, 0));
    flash.position.copy(mz); flash.intensity = 25; au().ev.snap(); au().ev.doorShut(); L.shake = Math.max(L.shake, 0.035);
    let best = 60, hit = null;
    for (const b of G.boxes) { const t = rayBox(oo, d, b); if (t < best) best = t; }
    for (const e of G.enemies) { if (!e.a.vis || !(e.st === 'fight' || e.st === 'enter' || e.st === 'special')) continue; const t = Math.min(raySphere(oo, d, e.a.pos.clone().add(V(0, 1.2, 0)), 0.34), raySphere(oo, d, e.a.head(V()), 0.17)); if (t < best) { best = t; hit = e; } }
    if (o.extraTargets) for (const t0 of o.extraTargets()) { const t = raySphere(oo, d, t0.c, t0.r); if (t < best) { best = t; hit = t0; } }
    tracerG.setFromPoints([mz, oo.clone().addScaledVector(d, best)]); tracerM.opacity = 0.9;
    if (hit) {
      xh.className = 'xh2 on hit'; setTimeout(() => { xh.className = G.on ? 'xh2 on' : 'xh2'; }, 140);
      if (hit.onHit) hit.onHit(); else { hit.hits++; G.hits++; au().ev.thud(); hit.cd = Math.max(hit.cd, 1.4); hit.a.root.rotation.z = 0.25; if (hit.hits >= (hit.hp || 2)) { if (o.onDown) o.onDown(hit); else G.retreat(hit); } }
    }
    if (--G.mag <= 0) { G.reload = 1.3; L.toast('换弹匣'); au().ev.keys(0.3); }
  };
  // 灭火器：前方 4.5 米、40° 内的人被白雾糊住眼睛（不开枪），靠近按 E 近身打倒
  G.spray = () => {
    if (!o.spray) return; o.spray.fire();
    const p = o.shooter.pos, f = cam.getWorldDirection(V()).setY(0).normalize();
    for (const e of G.enemies) { if (!e.a.vis || e.st !== 'fight') continue; const d = e.a.pos.clone().sub(p).setY(0), l = d.length(); if (l < 4.8 && d.normalize().dot(f) > Math.cos(0.4)) { e.blind = 4; e.a.overlay(null); e.a.play('fear'); } }
  };
  G.melee = () => {
    const p = o.shooter.pos; let best = null, bd = 1.8;
    for (const e of G.enemies) { if (!e.a.vis || e.st !== 'fight' || !(e.blind > 0)) continue; const d = Math.hypot(e.a.pos.x - p.x, e.a.pos.z - p.z); if (d < bd) { bd = d; best = e; } }
    if (!best) return false;
    o.shooter.face(best.a.pos.x, best.a.pos.z); o.shooter.play('fight'); au().ev.push(0.8); L.shake = 0.06;
    setTimeout(() => { if (!L.active) return; best.a.release(); best.a.hold('knocked'); best.st = 'down'; best.hits = 9; G.hits++; if (o.onDown) o.onDown(best); }, 320);
    return true;
  };
  G.hurt = n => {
    G.hp -= n; G.hitT = L.t; L.shake = Math.max(L.shake, 0.09); au().ev.heartbeat(1); au().ev.slip(); vig.style.opacity = '0.85';
    if (G.hp <= 0 && !K.failOn) { G.hp = 0; o.shooter.hold('slump'); K.fail(o.downMsg || '倒下了', o.failCp ? o.failCp() : L.cp); }
  };
  G.update = dt => {
    flash.intensity *= Math.max(0, 1 - dt * 30); tracerM.opacity *= Math.max(0, 1 - dt * 20);
    const vo = +vig.style.opacity || 0; if (vo > 0) vig.style.opacity = Math.max(0, vo - dt * 1.6).toFixed(2);
    if (!G.on) return;
    if (G.reload > 0) { G.reload -= dt; if (G.reload <= 0) G.mag = G.magMax; }
    G.aimT = Math.max(0, G.aimT - dt);
    const aim = (G.aim || G.aimT > 0) && G.weapon === 'gun'; L.aimLock = aim; o.shooter.overlay(aim ? 'aim_pistol' : null);
    if (L.t - G.hitT > 3 && G.hp < 100) G.hp = Math.min(100, G.hp + dt * 8);
    for (const e of G.enemies) {
      const a = e.a; a.root.rotation.z *= Math.max(0, 1 - dt * 6);
      if (e.st === 'enter' && !a.want) e.st = 'fight';
      if (e.blind > 0) { e.blind -= dt; if (e.blind <= 0 && e.st === 'fight') a.release(); continue; }
      if (e.st !== 'fight' || L.inCine || !L.canMove || K.failOn) { e.warn = 0; continue; }
      const tp = e.tgt === 'player' || !o.targets ? o.shooter.pos.clone().add(V(0, 1.2, 0)) : o.targets(e);
      a.face(tp.x, tp.z); a.overlay('aim_pistol');
      e.cd -= dt; e.warn = e.cd < 0.7 ? 1 : 0;
      if (e.cd <= 0) {
        e.cd = (o.enemyCd || 1.9) + Math.random() * 1.1;
        const from = e.pist && e.pist.userData.muzzle ? e.pist.userData.muzzle.getWorldPosition(V()) : a.head(V()).add(V(0, -0.3, 0));
        flash.position.copy(from); flash.intensity = 20; au().ev.snap(); au().ev.doorShut();
        if (e.tgt !== 'player' && o.onShootTarget) o.onShootTarget(e, from, tp);
        else { const sh = enemyShot(from, tp, G.boxes, e.accuracy ?? o.accuracy ?? 72, (WEAPON[e.weapon || 'colt45'] || WEAPON.colt45).range); tracerG.setFromPoints([from, sh.end]); tracerM.opacity = 0.5; if (sh.hit) G.hurt(o.dmg || 14); }
      }
      if (e.warn && a.vis && Math.sin(L.t * 30) > 0.3 && e.pist && e.pist.userData.muzzle) { e.pist.userData.muzzle.getWorldPosition(flash.position); flash.intensity = Math.max(flash.intensity, 2); }
    }
    hud.querySelector('.hp i').style.width = G.hp + '%';
    hud.querySelector('.mg').textContent = G.weapon === 'spray' ? '灭火器（Q 换回枪）' : (G.reload > 0 ? '换弹匣 …' : `弹匣 ${G.mag} / ${G.magMax}`) + (o.spray ? '　· Q 灭火器' : '');
  };
  return G;
}
export function makePistol(len = 0.17) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.4, metalness: 0.7 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.032, len), m); b.position.z = len * 0.35; g.add(b);
  const gr = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.1, 0.04), m); gr.position.set(0, -0.05, -0.01); gr.rotation.x = 0.25; g.add(gr);
  const mz = new THREE.Object3D(); mz.position.z = len * 0.95; g.add(mz); g.userData.muzzle = mz; return g;
}
