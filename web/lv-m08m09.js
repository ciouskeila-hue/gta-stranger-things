// lv-m08m09.js — 第二幕 · 灯墙：m08「霍普不信」、m09「州警」（霍普）
//   m08 霍金斯警局 19:05：值班室门口 → 办公室（录音键、毛巾）→ 证物台（倒带重听、三张记录卡、分栏存档）→
//       桌上铺照片、翻录一盘、原件还给乔伊斯、玻璃外的便签（州警会合）→ 装袋封档、复写便笺、回拨时间 → 车库上车
//   m09 州界路口 20:15（大雨）：雨棚下的盖章简报 → 两份记录并置圈出冲突 + 单车全景 → 无线电确认、签收回执、
//       原件归本地案卷 / 复联单独夹好、州警车离开 → 回车里接通值班电话（乔伊斯 → 麦克复述位置）
//   检查点（&from=）：m08 | evidence | photos | file | garage ；m09 | papers | radio | car
// 场景见 set-m08m09.js；关卡底座 levelkit.js；写法照 act1.js。
import * as THREE from './vendor/three.module.min.js';
import { createLevel, V, clamp, lerp } from './levelkit.js';
import { buildM08, buildM09, M08, M09, photoTex } from './set-m08m09.js';

const COLORS = { '麦克': '#9fd0ff', '乔伊斯': '#ffb0a6', '霍普': '#e8c878', '值班副手': '#bfe6c8', '州警领队': '#c8d0ff', '州警': '#c8d0ff' };
const angWrap = d => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

const CSS = `#lvl .ovl{z-index:3;background:rgba(0,0,0,.2)!important;align-items:flex-start!important;padding-top:7vh}
#lvl .sub{z-index:6}#lvl .obj,#lvl .hint,#lvl .toast{z-index:6}
#lvl .pz{background:#e8e1cc;color:#2a2418;border-radius:3px;box-shadow:0 12px 44px rgba(0,0,0,.75);font:14px/1.55 "Microsoft YaHei",sans-serif;padding:14px 18px 12px;width:880px;max-width:92vw;position:relative}
#lvl .pz h3{margin:0 0 8px;font-size:16px;letter-spacing:1px;color:#3a2c1c}
#lvl .pz .msg{margin:8px 0 0;min-height:1.5em;color:#5a3a20;font-size:13px}
#lvl .pz button{font:13px "Microsoft YaHei";background:#3a3226;color:#f1ead6;border:0;border-radius:3px;padding:5px 12px;margin-right:6px;cursor:pointer}
#lvl .pz button:disabled{opacity:.35;cursor:default}#lvl .pz button.on{background:#8a2a1a}
#lvl .deck{display:flex;align-items:center;gap:10px;background:#2a2622;padding:8px 10px;border-radius:3px}
#lvl .deck canvas{display:block;background:#15130f;border-radius:2px}
#lvl .deck .cnt{font:600 15px "Courier New";color:#e8c070;min-width:64px;text-align:center}
#lvl .row{display:flex;gap:10px;margin-top:10px}
#lvl .card3{flex:1;background:#f6f2e6;border:1px solid #c8bc9c;padding:7px 9px;cursor:pointer;min-height:74px;font-size:13px}
#lvl .card3 b{display:block;font-size:13px;color:#1e2a52;margin-bottom:3px}#lvl .card3.read{border-color:#3a6a3a;background:#eef4e4}
#lvl .card3 span{color:#555}
#lvl .cols{display:flex;gap:12px;margin-top:10px}
#lvl .col{flex:1;border:1px dashed #9a8a68;min-height:96px;padding:6px;background:rgba(255,255,255,.35)}
#lvl .col h4{margin:0 0 4px;font-size:13px;color:#3a2c1c}
#lvl .chips{margin-top:8px;display:flex;flex-direction:column;gap:5px}
#lvl .chip{background:#f7f3e8;border:1px solid #b8a888;padding:4px 8px;font-size:13px;display:flex;align-items:center;gap:8px}
#lvl .chip i{font-style:normal;flex:1}#lvl .chip button{padding:2px 8px;font-size:12px}
#lvl .col .chip{background:#fffdf6}
#lvl .docs{display:flex;gap:16px;transition:gap .8s}
#lvl .doc{flex:1;background:#f1ecdc;border:1px solid #b8ac8c;padding:10px 14px;font:14px/1.9 "Courier New","Microsoft YaHei";transition:transform .8s, box-shadow .8s}
#lvl .doc h4{margin:0 0 4px;font:600 14px "Microsoft YaHei";color:#2a2418}
#lvl .doc .f{display:block;cursor:pointer;border-radius:12px;padding:0 6px;border:2px solid transparent}
#lvl .doc .f:hover{background:rgba(0,0,0,.05)}#lvl .doc .f.c{border-color:#c0281c}
#lvl .docs.lit .doc{box-shadow:0 0 0 3px rgba(255,210,120,.6),0 0 40px rgba(255,200,110,.5)}#lvl .docs.lit .f.k{background:rgba(255,220,120,.45)}
#lvl .ph{position:relative;margin-top:10px;display:none}#lvl .ph img{width:300px;display:block;box-shadow:0 4px 14px rgba(0,0,0,.5)}
#lvl .ph .hs{position:absolute;width:60px;height:46px;border:2px dashed rgba(255,230,150,.85);border-radius:50%;cursor:pointer}
#lvl .ph .hs.c{border:3px solid #c0281c}#lvl .ph .lab{position:absolute;left:320px;top:0;width:440px;font-size:13px;color:#3a2c1c}
#lvl .rec{font:14px/1.9 "Microsoft YaHei";background:#f5f0e2;border:1px solid #c0b090;padding:10px 16px}
#lvl .rec li{margin-left:1em}#lvl .rec s{color:#8a2a1a}
#lvl .ins{position:absolute;right:6vw;top:22vh;width:300px;background:#f2ecd8;color:#22305a;padding:14px 16px;font:18px/1.7 "Segoe Print","Comic Sans MS",cursive;transform:rotate(2deg);box-shadow:0 8px 30px rgba(0,0,0,.7);opacity:0;transition:opacity .6s}
#lvl .ins small{display:block;font:12px "Microsoft YaHei";color:#5a4a30;margin-bottom:6px;letter-spacing:2px}`;

export function createMission(api) {
  return api.mission === 'm09' ? levelM09(api) : levelM08(api);
}

// ---------------------------------------------------------------- 共用
function addCss(L) { const s = document.createElement('style'); s.textContent = CSS; L.ui.appendChild(s); }
// 过场镜头被挡检测：每个镜头开拍 / 收尾时，机位到看点之间有没有不透明网格（角色、透明、雨不算）
function guardShots(L, api) {
  const rc = new THREE.Raycaster(); L.blockedShots = []; L.shotLog = [];
  const orig = L.shot;
  const castRoots = () => new Set(L.cast.map(c => c.root));
  const ignorable = (o, roots, subj) => {
    for (let p = o; p; p = p.parent) { if (roots.has(p) || (subj && subj.includes(p))) return true; if (p.userData && p.userData.noBlock) return true; if (!p.visible) return true; }
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    return ms.every(m => !m || m.transparent || m.opacity < 0.9 || m.isLineBasicMaterial || m.isPointsMaterial || m.side === THREE.BackSide);
  };
  const val = v => (typeof v === 'function' ? v() : v).clone();
  function check(pos, look, tag, subj) {
    const d = look.clone().sub(pos), len = d.length(); if (len < 0.05) return;
    rc.set(pos, d.normalize()); rc.near = 0.02; rc.far = len - 0.18;
    const roots = castRoots();
    const hits = rc.intersectObjects(L.scene.children, true).filter(h => h.object.isMesh && !ignorable(h.object, roots, subj));
    if (hits.length) L.blockedShots.push({ ph: L.phase, tag, pos: pos.toArray().map(v => +v.toFixed(2)), look: look.toArray().map(v => +v.toFixed(2)), by: hits[0].object.name || hits[0].object.material.name || hits[0].object.type, at: +hits[0].distance.toFixed(2) });
  }
  L.shot = o => {
    const p = orig(o);
    // subject：镜头要拍的那个物体本身（看点在它里面，比如车 / 卷起的图）不算挡
    const subj = o.subject ? [].concat(o.subject) : null;
    if (!L.skipping) try { L.scene.updateMatrixWorld(); check(val(o.pos), val(o.look), 'start', subj); check(val(o.pos2 || o.pos), val(o.look2 || o.look), 'end', subj); L.shotLog.push(L.phase); } catch (e) { }
    return p;
  };
}
function overlay(L) {
  document.exitPointerLock && document.exitPointerLock();
  const ov = L.el.ovl; ov.innerHTML = ''; ov.style.display = 'flex';
  const box = document.createElement('div'); box.className = 'pz'; ov.appendChild(box);
  L.uiXY = sel => { const e = typeof sel === 'string' ? ov.querySelector(sel) : sel; if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; };
  return { box, close: () => { ov.style.display = 'none'; ov.innerHTML = ''; } };
}
const head = a => () => a.head(V());
const off = (a, x, y, z) => () => a.head(V()).add(V(x, y, z));
// 第三人称过肩（照 levelkit 的 tp 镜头）：区别是肩位偏移被墙挡住时往人身上收 ——
// levelkit 里枢轴固定在右肩 0.36 m，人贴墙走时枢轴本身就在墙的判定区里，每一步都“撞墙”，镜头最后落进墙里。
function makeTpCam(L, api, cfg) {
  const st = { dist: 2.3, cur: null }, pv = new THREE.Vector3(), eu = new THREE.Euler();
  const inBox = (x, z, bl, m) => { for (const s of bl) if (x > s[0] - m && x < s[2] + m && z > s[1] - m && z < s[3] + m) return true; return false; };
  const tp = (dt, camera, post) => {
    const P = L.player, S = L.S, state = api.state; if (!P) return;
    state.pitch = clamp(state.pitch, -0.95, 0.55);
    const p = P.pos, inn = S.indoor(p.x, p.z, p.y + 1);
    st.dist += ((inn ? (cfg.camIn || 2.1) : (cfg.camOut || 2.9)) - st.dist) * Math.min(1, dt * 2);
    const rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw), bl = S.solids.concat(L.dynSolids());
    const bad = (x, z) => inBox(x, z, bl, 0.16) || inn !== S.indoor(x, z, p.y + 1);
    let side = cfg.camSide ?? 0.36;
    while (side > 0.001 && bad(p.x + rx * side, p.z + rz * side)) side = Math.max(0, side - 0.05);
    pv.set(p.x + rx * side, p.y + P.headH * 0.93, p.z + rz * side);
    const cp = Math.cos(state.pitch), vx = -Math.sin(state.yaw) * cp, vy = Math.sin(state.pitch), vz = -Math.cos(state.yaw) * cp;
    let d = st.dist;
    for (let k = 0; k < 16; k++) {
      let hit = false;
      for (const f of [1, 0.75, 0.5, 0.25]) { if (bad(pv.x - vx * d * f, pv.z - vz * d * f)) { hit = true; break; } }
      if (!hit) break; d *= 0.82; if (k === 15) d = 0.05;
    }
    st.cur = st.cur == null ? d : (d < st.cur ? d : st.cur + (d - st.cur) * Math.min(1, dt * 3));
    let cy = pv.y - vy * st.cur;
    if (inn && S.ceilingAt) cy = Math.min(cy, S.ceilingAt(p.x, p.z) - 0.2);
    cy = Math.max(cy, (S.groundY ? S.groundY(pv.x - vx * st.cur, pv.z - vz * st.cur) : 0) + 0.25);
    camera.position.set(pv.x - vx * st.cur, cy, pv.z - vz * st.cur);
    camera.up.set(0, 1, 0); camera.quaternion.setFromEuler(eu.set(state.pitch, state.yaw, 0, 'YXZ'));
    const fovT = 2 * Math.atan(12 / (inn ? 28 : 30)) * 180 / Math.PI;
    camera.fov += (fovT - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
    post.uniforms.uAperture.value += (0.05 - post.uniforms.uAperture.value) * Math.min(1, dt * 3);
    post.uniforms.uFocus.value = st.cur + 0.3;
  };
  tp.reset = () => { st.cur = null; };
  return tp;
}
function handsFree(L) { L.canMove = true; L.mode = 'walk'; L.customCam = L.tpCam; L.tpCam.reset(); L.camMode = 'custom'; L.ply.camCur = null; }

// =====================================================================
//  m08 · 霍普不信
// =====================================================================
function levelM08(api) {
  let L;
  const CPS = ['m08', 'evidence', 'photos', 'file', 'garage'];
  const W = { listened: 0, cards: [false, false, false], sorted: false, opened: false, photos: false, returned: false, reviewed: false, sealed: false, carDoor: 0, out: false };
  const E = M08.evid, TOP = 0.76;
  const cfg = {
    id: 'm08', colors: COLORS, build: r => buildM08(r), bakeUrl: './assets/act2/m08', firstCp: 'm08',
    expoIn: 1.0, expoOut: 2.2, camIn: 2.0, walkSpeed: 1.6,
    setup(cp) { stage(cp || 'm08'); },
    async run(cp) {
      let i = Math.max(0, CPS.indexOf(cp || 'm08'));
      const seq = [beat1, beat2, beat3, beat4, garage];
      for (; i < seq.length; i++) await seq[i]();
      if (api.onMission) api.onMission('m08');
      L.finish({ next: 'm09' });
    },
    update(dt) {
      L.S.update(dt, api.camera.position);
      const c = L.S.car.userData; c.door.rotation.y = -W.carDoor * 1.1;
      if (L.S.redKey) L.S.redKey.material.emissiveIntensity = W.recOn ? (Math.sin(L.t * 6) > 0 ? 2.2 : 0.6) : 0.15;
      if (W.out) { c.redM.emissiveIntensity = (Math.sin(L.t * 9) > 0 ? 3 : 0.2); c.bluM.emissiveIntensity = (Math.sin(L.t * 9) > 0 ? 0.2 : 3); }
    },
    debug: () => ({ W: { ...W }, cp: L.cp, blocked: L.blockedShots.length }),
  };
  L = createLevel(api, cfg); addCss(L); guardShots(L, api);
  L.tpCam = makeTpCam(L, api, cfg);
  const { state } = api, S = L.S, au = L.au;
  const hopper = L.actor('eric', { player: true, name: '霍普' });
  const joyce = L.actor('carla', { name: '乔伊斯' });
  const mike = L.actor('mike', { armDamp: 0.45, name: '麦克' });
  const deputy = L.actor('claudia', { name: '值班副手' });
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '麦克': mike, '乔伊斯': joyce, '值班副手': deputy };
  const HC = M08.hopperChair;
  const DESK_REC = V(3.5, 0.787, 1.95), EV_REC = V(E.x - 0.05, TOP, E.z - 0.05), RET_REC = V(3.38, 0.787, 2.36);
  const PH_OUT = i => V(2.95 + i * 0.13, 0.788 + i * 0.001, 1.97 + (i - 1) * 0.015), PH_IN = i => V(2.27 + i * 0.002, 0.787 + i * 0.0015, 2.52);
  const hips = a => () => a.head(V()).add(V(0, -0.62, 0));
  S.drops.src = [hips(joyce), hips(mike)];
  L.testPts = { evid: () => V(E.x, 0, E.z), desk: () => V(3.0, 0, 2.2), bag: () => S.bag.position.clone(), car: () => V(M08.carDoor.x, 0, M08.carDoor.z), joyce: () => joyce.pos.clone() };

  // 每个检查点开始时的布景
  function stage(cp) {
    L.cp = cp; const at = CPS.indexOf(cp);
    for (const a of [hopper, joyce, mike, deputy]) { a.release(); a.show(true); a.mounted = false; }
    W.carDoor = 0; W.out = false; W.recOn = false;
    // 道具状态
    S.recorder.position.copy(at >= 1 && at < 2 ? EV_REC : DESK_REC); S.recorder.rotation.set(0, at >= 1 && at < 2 ? Math.PI / 2 : Math.PI + 0.35, 0);
    S.towel.position.set(2.36, 0.805, 2.38); S.towel.rotation.y = 0.1; S.towel.visible = at < 1;
    S.photos.forEach((p, i) => { if (at >= 3) { p.position.copy(PH_OUT(i)); p.rotation.set(-Math.PI / 2, 0, Math.PI + (i - 1) * 0.08); } else { p.position.copy(PH_IN(i)); p.rotation.set(-Math.PI / 2, 0, 0); } p.visible = !(at >= 4); });
    S.copyTape.visible = at >= 3 && at < 4; S.copyTape.position.set(2.7, 0.795, 1.92);
    S.sticky.visible = false; S.bagFlap.rotation.x = at >= 4 ? 0 : -1.2; S.bag.scale.y = at >= 4 ? 2.2 : 1;
    S.pad.visible = at === 3; S.waterCup.position.set(at >= 4 ? 3.95 : 11.62, at >= 4 ? 0.84 : 0.95, at >= 4 ? 4.62 : 0.95);
    S.ruler.position.set(E.x + 0.2, TOP + 0.004, E.z + 0.3); S.ruler.rotation.set(0, 0, 0);
    // 人
    if (at === 0) {
      hopper.place(HC.x, HC.z, HC.yaw); hopper.hold('sit', { instant: true });
      joyce.place(3.75, 1.2, -0.55); joyce.hold('sit', { instant: true });
      mike.place(4.25, 1.85, -1.9); deputy.place(10.8, 6.2, Math.PI);
      state.yaw = HC.yaw + Math.PI; state.pitch = -0.15;
    } else if (at === 1) {
      hopper.place(3.0, 3.2, Math.PI / 2); joyce.place(5.3, 2.75, 2.6); mike.place(6.15, 2.78, Math.PI); deputy.place(9.3, 2.7, -1.7);
      state.yaw = -Math.PI / 2; state.pitch = -0.12;
    } else if (at === 2) {
      hopper.place(5.55, 3.15, Math.PI); joyce.place(3.75, 1.2, -0.55); joyce.hold('sit', { instant: true }); mike.place(4.25, 1.85, -1.9); deputy.place(9.3, 2.7, -1.7);
      state.yaw = 0; state.pitch = -0.12;
    } else if (at === 3) {
      hopper.place(2.6, 3.15, Math.PI); joyce.place(3.75, 1.2, -0.55); joyce.hold('sit', { instant: true }); mike.place(4.25, 1.85, -1.9); deputy.place(5.2, 1.0, -Math.PI / 2);
      state.yaw = 0; state.pitch = -0.15;
    } else {
      hopper.place(6.0, 4.9, Math.PI / 2); joyce.place(4.3, 4.55, -Math.PI / 2); mike.place(4.95, 4.2, -2.2); deputy.place(10.8, 6.2, Math.PI);
      state.yaw = -Math.PI / 2; state.pitch = -0.1;
    }
  }

  // ---- 1 值班室走廊侧跟至门框，切室内近景【演出】
  async function beat1() {
    L.phase = 'm08-1'; L.cp = 'm08';
    au().fade('rain', 0.3, 2); au().fade('hum', 0.25, 2);
    L.fade(true, 0); await L.lmReady; await L.wait(0.3); L.fade(false, 1400);
    await L.cine(async () => {
      L.card('第二幕 · 灯墙', '霍普不信', '霍金斯警局 · 11 月 7 日 19:05');
      await L.shot({ pos: V(6.6, 1.62, 5.3), pos2: V(4.18, 1.52, 3.42), look: V(5.0, 1.3, 3.95), look2: head(hopper), mm: 32, mm2: 40, dur: 4.2, ap: 0.25 });
      L.cardOff();
      // 外套还在往地上滴水
      await L.shot({ pos: V(4.6, 0.45, 2.2), look: V(4.05, 0.35, 1.5), mm: 50, dur: 1.8, focus: 0.9, ap: 0.6 });
      // 霍普从照片上抬眼：看到乔伊斯手掌按着红色录音键
      W.recOn = true; au().ev.recorder(true);
      await L.shot({ pos: V(3.2, 1.08, 1.6), pos2: V(3.26, 1.02, 1.64), look: () => S.recorder.position.clone().add(V(0, 0.05, 0)), mm: 60, dur: 2.2, focus: 0.45, ap: 0.9 });
      // 他伸手想接，她往回一避
      await L.shot({ pos: V(2.45, 1.36, 3.38), look: head(joyce), mm: 45, dur: 0.1, ap: 0.5 });
      await L.tween(0.5, k => { S.recorder.position.z = lerp(DESK_REC.z, DESK_REC.z - 0.1, k); });
      await L.wait(0.6);
      // 霍普手放下，推一块干毛巾过去
      await L.shot({ pos: V(1.55, 1.35, 1.55), look: () => S.towel.position, mm: 40, dur: 0.1, ap: 0.5 });
      au().ev.drag();
      await L.tween(0.9, k => { S.towel.position.set(lerp(2.36, 3.15, k), 0.805, lerp(2.38, 1.98, k)); S.towel.rotation.y = lerp(0.1, -0.4, k); });
      await L.shot({ pos: V(3.4, 1.22, 0.72), look: head(hopper), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('乔伊斯', '你听。是两短一长。');
      await L.shot({ pos: V(2.5, 1.4, 3.35), look: head(joyce), mm: 55, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '我听。等这一面跑完，你再从进屋开始跟我说。');
      await L.shot({ pos: V(3.75, 1.5, 3.3), look: head(mike), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '昨天晚上才定的暗号。他只告诉了我。');
      W.recOn = false; au().ev.recorder(false);
    });
  }

  // ---- 2 证物台俯拍转霍普过肩【可玩】：倒带重听、三张记录卡、分栏存档
  async function beat2() {
    L.phase = 'm08-2'; L.cp = 'evidence';
    if (CPS.indexOf(api.from) === 1 && !beat2.entered) { au().fade('rain', 0.3, 2); au().fade('hum', 0.25, 2); L.fade(true, 0); await L.lmReady; await L.wait(0.2); L.fade(false, 900); }
    beat2.entered = true;
    // 从椅子上站起来；乔伊斯、麦克拿着录音机去证物台
    if (hopper.motion && hopper.motion.playing === 'sit') { hopper.play('stand_up'); await L.wait(1.4); }
    S.drops.src = [hips(joyce), hips(mike)];
    S.towel.visible = false;      // 乔伊斯接过毛巾擦了手，搭在椅背上
    const ep = L.epoch;
    const far = (a, x, z) => Math.hypot(a.pos.x - x, a.pos.z - z) > 0.3;
    if (far(joyce, 5.3, 2.75)) {
      if (joyce.motion && joyce.motion.playing === 'sit') joyce.play('stand_up');
      L.wait(1.5).then(() => { if (L.epoch !== ep) return; joyce.walkPath([[4.3, 1.6], [4.25, 3.1], [4.25, 4.1], [5.15, 4.05], [5.3, 2.75]], 1.1).then(() => { joyce.face(E.x, E.z); S.recorder.position.copy(EV_REC); S.recorder.rotation.set(0, Math.PI / 2, 0); }).catch(() => {}); }).catch(() => {});
    } else joyce.face(E.x, E.z);
    if (far(mike, 6.15, 2.78)) mike.walkPath([[4.35, 2.6], [4.3, 4.15], [5.4, 4.2], [6.15, 2.8]], 1.2).then(() => mike.face(E.x, E.z)).catch(() => {});
    if (far(deputy, 9.3, 2.7)) deputy.walkPath([[10.9, 5.3], [9.3, 2.7]], 1.2).then(() => deputy.face(E.x, E.z)).catch(() => {});
    handsFree(L);
    L.objective('去大厅的证物台，亲自听那盘录音');
    L.addInteract({ pos: V(E.x - 0.3, 1, E.z + 0.9), r: 1.9, cone: 1.5, label: '证物台：录音与现场记录', on: () => !W.opened, use: () => { W.opened = true; } });
    await L.until(() => W.opened);
    L.clearInteract(); L.canMove = false; L.objective('');
    // 等两个人到台边
    await L.until(() => !joyce.want && !mike.want && Math.hypot(joyce.pos.x - 5.3, joyce.pos.z - 2.75) < 0.3);
    S.recorder.position.copy(EV_REC); S.recorder.rotation.set(0, Math.PI / 2, 0);
    await L.cine(async () => {
      await L.shot({ pos: V(E.x + 0.05, 2.35, E.z + 0.1), pos2: V(E.x + 0.05, 2.1, E.z + 0.05), look: V(E.x, TOP, E.z - 0.02), mm: 28, mm2: 32, dur: 2.6, ap: 0.15, roll: 0 });
      hopper.place(E.x - 0.65, E.z + 0.05, Math.PI / 2);
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.35, 0.18, 0.42)), look: () => S.recorder.position.clone().add(V(0, 0.05, 0)), mm: 40, dur: 1.2, ap: 0.5 });
    });
    await tapePanel();
    // 霍普拿尺在两栏之间划线，分别记录
    await L.cine(async () => {
      au().ev.scrape(0.4);
      S.ruler.rotation.y = 0;
      await Promise.all([L.shot({ pos: V(E.x + 0.05, 1.7, E.z + 0.12), look: () => S.evLedger.position, mm: 45, dur: 1.6, ap: 0.4 }),
        L.tween(1.4, k => { S.ruler.position.set(E.x + 0.05, TOP + 0.006, E.z + 0.12 + lerp(0.3, 0, Math.min(1, k * 2))); })]);
      await L.shot({ pos: off(joyce, 0.3, 0.05, 0.45), look: head(hopper), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '磁带上有这个节奏。你们也都看见了灯。我可以把这些写进去。');
      await L.shot({ pos: off(hopper, 0.3, 0.05, 0.4), look: head(joyce), mm: 55, dur: 0.1, ap: 0.6 });
      await L.say('乔伊斯', '还有威尔。他知道麦克问的什么。');
      await L.shot({ pos: off(joyce, -0.2, 0.06, 0.45), look: head(hopper), mm: 55, dur: 0.1, ap: 0.6 });
      await L.say('霍普', '我还没办法从这盘带认出他说了话。要是我听不见，你提醒我该在哪一秒听。');
      await L.shot({ pos: off(hopper, 0.25, 0.0, 0.5), look: head(mike), mm: 50, dur: 0.1, ap: 0.6 });
      await L.say('麦克', '没有人说话。那几盏灯写出了 RUN。');
    });
  }
  // 录音台面：倒带 / 播放（两短一长 + 后段撞击），三张记录卡，五条陈述分栏
  function tapePanel() {
    const { box, close } = overlay(L);
    box.innerHTML = `<h3>证物台 · 原磁带（拜尔斯家，A 面）</h3>
      <div class="deck"><button class="rw">⏪ 倒带</button><button class="pl">▶ 播放</button><span class="cnt">00:00</span><canvas width="600" height="78"></canvas></div>
      <div class="row">${['灯亮顺序', '旧墙位置', '原磁带'].map((t, i) => `<div class="card3" data-i="${i}"><b>现场记录卡 ${i + 1} · ${t}</b><span>（点开来读）</span></div>`).join('')}</div>
      <div class="cols"><div class="col" data-k="w"><h4>共同目击（存档）</h4></div><div class="col" data-k="c"><h4>可能缘由（未证实）</h4></div></div>
      <div class="chips"></div><p class="msg">先从头放一遍。</p>`;
    const cv = box.querySelector('canvas'), g = cv.getContext('2d'), cnt = box.querySelector('.cnt'), msg = box.querySelector('.msg');
    const bRw = box.querySelector('.rw'), bPl = box.querySelector('.pl');
    const LEN = 46, BEATS = [[38.2, 0.12], [38.5, 0.12], [38.9, 0.7]], THUMP = 41.0;
    let head = 0, playing = false, gaps = false, writ = false, sortStage = false;
    function draw() {
      g.fillStyle = '#15130f'; g.fillRect(0, 0, 600, 78);
      const X = t => 8 + (t - 30) / (LEN - 30) * 584;
      g.strokeStyle = '#4a6a5a'; g.beginPath();
      for (let x = 8; x < 592; x += 2) { const t = 30 + (x - 8) / 584 * (LEN - 30); let a = 3 + Math.sin(x * 1.7) * 2 + Math.sin(x * 0.31) * 2; for (const [b, d] of BEATS) if (t > b && t < b + d) a = 26; if (t > THUMP && t < THUMP + 0.25) a = 34; if (t > head && head > 0) a *= 0.45; g.moveTo(x, 39 - a); g.lineTo(x, 39 + a); }
      g.stroke();
      if (gaps) { g.fillStyle = '#e8c070'; g.font = '11px Courier New'; const a = X(38.32), b = X(38.5), c = X(38.62), d = X(38.9); g.fillRect(a, 66, b - a, 2); g.fillRect(c, 70, d - c, 2); g.fillText('0.18s', a - 2, 64); g.fillText('0.28s', c + 2, 76); }
      if (writ) { g.fillStyle = 'rgba(240,200,120,.85)'; g.font = '12px Microsoft YaHei'; g.fillText(gaps ? '“均匀杂音”（已划掉）' : '霍普的记录：“均匀杂音”', 380, 14); if (gaps) { g.strokeStyle = '#e8c070'; g.beginPath(); g.moveTo(380, 10); g.lineTo(512, 10); g.stroke(); } }
      g.fillStyle = '#ff5a3a'; g.fillRect(X(Math.max(30, head)), 2, 2, 74);
      cnt.textContent = '00:' + String(Math.floor(head)).padStart(2, '0');
    }
    draw();
    const done = { cards: false, sort: false };
    const check = () => { if (done.cards && done.sort) { msg.textContent = '两栏都写好了。霍普拿尺在中间划了一道线。'; setTimeout(() => { close(); res(); }, 900); } };
    let res; const P = new Promise(r => { res = r; });
    bRw.onclick = async () => { if (playing) return; au().ev.drag(); const h0 = head; try { await L.tween(0.8, k => { head = lerp(h0, 30, k); draw(); }); } catch (e) { return; } head = 0; draw(); msg.textContent = W.listened ? '倒回去了。再放一遍，注意两个短音和长音之间。' : '倒回去了。'; };
    bPl.onclick = async () => {
      if (playing) return;
      if (head >= LEN - 0.5) { msg.textContent = '这一面已经放完了，先倒带。'; return; }
      playing = true; bPl.classList.add('on'); au().ev.recorder(true); au().ev.static_(0.4);
      const t0 = Math.max(head, 34), hit = new Set();
      try { await L.tween(5.2, k => {
        head = lerp(t0, LEN, k);
        BEATS.forEach(([b, d], i) => { if (head > b && !hit.has(i)) { hit.add(i); if (i < 2) au().ev.tap(1); else au().ev.drag(); L.shake = Math.max(L.shake, 0.01); } });
        if (head > THUMP && !hit.has('t')) { hit.add('t'); au().ev.thud(); }
        draw();
      }, x => x); } catch (e) { return; }
      au().ev.recorder(false); playing = false; bPl.classList.remove('on');
      W.listened++;
      if (W.listened === 1) { writ = true; draw(); msg.textContent = '霍普先把那下颤声当成磁带故障，记下“均匀杂音”。（倒带，再听一遍）'; }
      else if (!gaps) {
        gaps = true; draw(); msg.textContent = '第二遍：两个短音之间 0.18 秒，短音到拖长声 0.28 秒——间隔并不相等。霍普停笔，把“均匀杂音”划掉。';
        startSort();
      } else msg.textContent = '同一段：两短一长，0:41 处一下闷响。';
    };
    box.querySelectorAll('.card3').forEach(el => el.onclick = () => {
      const i = +el.dataset.i; if (W.cards[i]) return;
      W.cards[i] = true; el.classList.add('read'); au().ev.papers();
      el.querySelector('span').innerHTML = ['R、U、N 三盏依次亮，约一秒一盏；乔伊斯、麦克都看见了', '侧门边那面旧墙：墙纸鼓起约一臂长，随后回平，没有开口；桌上杯子震倒', '拜尔斯家的录音机 A 面，18:35 开始录；0:38 两短一长，0:41 一下闷响'][i];
      if (W.cards.every(Boolean)) { done.cards = true; if (!sortStage) msg.textContent = '三张卡都读过了。' + (W.listened < 2 ? '再把录音重听一遍。' : ''); check(); }
    });
    const ITEMS = [['磁带 0:38 处有两短一长的节奏', 'w'], ['三人都看见灯依次亮出 R、U、N', 'w'], ['侧门边墙纸鼓起又回平，没有开口', 'w'], ['是威尔在回答麦克的暗号', 'c'], ['是老线路接触不良造成的杂音', 'c']];
    function startSort() {
      if (sortStage) return; sortStage = true;
      const chips = box.querySelector('.chips'); let left = ITEMS.length;
      ITEMS.forEach(([t, k], i) => {
        const c = document.createElement('div'); c.className = 'chip'; c.dataset.i = i; c.innerHTML = `<i>${t}</i><button data-k="w">→ 共同目击</button><button data-k="c">→ 可能缘由</button>`; chips.appendChild(c);
        c.querySelectorAll('button').forEach(b => b.onclick = () => {
          if (b.dataset.k !== k) { au().ev.tap(0.4); msg.textContent = k === 'c' ? '霍普停了一下笔：“这一条还没人能证实，先写在‘可能缘由’。”' : '霍普：“这是大家都看见、都听见的，记在‘共同目击’。”'; return; }
          au().ev.papers(); c.querySelectorAll('button').forEach(x => x.remove()); box.querySelector(`.col[data-k="${k}"]`).appendChild(c);
          if (--left === 0) { done.sort = true; W.sorted = true; if (!done.cards) msg.textContent = '分好了。三张现场记录卡还没读完。'; check(); }
        });
      });
      msg.textContent += '　把下面几条分别归到两栏（不需要认同任何解释）。';
    }
    L.tapeApi = { rw: () => bRw.onclick(), pl: () => bPl.onclick() };
    return P;
  }

  // ---- 3 乔伊斯眼平近景，横移带进霍普【混合】：照片、翻录一盘、原件还给她、玻璃外的便签
  async function beat3() {
    L.phase = 'm08-3'; L.cp = 'photos';
    if (CPS.indexOf(api.from) === 2 && !beat3.entered) { au().fade('rain', 0.3, 2); au().fade('hum', 0.25, 2); L.fade(true, 0); await L.lmReady; await L.wait(0.2); L.fade(false, 900); }
    beat3.entered = true;
    // 乔伊斯、麦克回办公室，乔伊斯坐回访客椅；录音机跟着她
    if (!(joyce.motion && joyce.motion.playing === 'sit')) {
      joyce.walkPath([[5.15, 4.05], [4.25, 4.1], [4.3, 2.4], [4.2, 1.45], [3.75, 1.2]], 1.15).then(() => { joyce.faceYaw(-0.55); joyce.hold('sit'); S.recorder.position.copy(DESK_REC); S.recorder.rotation.set(0, Math.PI + 0.35, 0); });
      setTimeout(() => mike.walkPath([[5.4, 4.2], [4.3, 4.15], [4.3, 2.4], [4.25, 1.85]], 1.2).then(() => mike.faceYaw(-1.9)), 900);
    }
    if (Math.hypot(deputy.pos.x - 9.3, deputy.pos.z - 2.7) > 0.2) deputy.walkPath([[10.9, 5.3], [9.3, 2.7]], 1.2).catch(() => {});
    handsFree(L);
    L.objective('回办公室，把前一晚拍的照片铺到乔伊斯面前');
    L.addInteract({ pos: V(2.5, 0.8, 2.25), r: 1.6, cone: 1.4, label: '翻出单车和树痕的照片', on: () => !W.photos, use: () => { W.photos = 'go'; } });
    await L.until(() => W.photos === 'go');
    L.clearInteract(); L.canMove = false; L.objective('');
    await L.until(() => !joyce.want && !mike.want);
    S.recorder.position.copy(DESK_REC);
    await L.cine(async () => {
      hopper.place(2.75, 2.95, Math.PI - 0.2);
      au().ev.papers();
      await Promise.all([
        L.shot({ pos: V(3.95, 1.25, 1.7), pos2: V(3.62, 1.2, 1.5), look: PH_OUT(1), look2: head(hopper), mm: 45, mm2: 40, dur: 3.0, ap: 0.6 }),
        L.tween(1.6, k => S.photos.forEach((p, i) => { p.position.lerpVectors(PH_IN(i), PH_OUT(i), k); p.rotation.z = lerp(0, Math.PI + (i - 1) * 0.08, k); })),
      ]);
      // 她看见黄色车铃，低头按住照片边缘，等呼吸稳下来
      await L.shot({ pos: () => S.photos[1].position.clone().add(V(0.12, 0.32, -0.22)), look: () => S.photos[1].position, mm: 70, dur: 2.4, focus: 0.4, ap: 0.9 });
      au().ev.tap(0.3);
      await L.shot({ pos: off(joyce, 0.25, 0.0, 0.55), pos2: off(joyce, 0.4, 0.0, 0.5), look: head(joyce), mm: 60, dur: 2.6, ap: 0.7 });
      // 才把录音机往前推
      au().ev.drag();
      await Promise.all([L.shot({ pos: V(3.95, 1.2, 1.6), look: () => S.recorder.position, mm: 50, dur: 1.2, ap: 0.6 }), L.tween(0.9, k => { S.recorder.position.z = lerp(DESK_REC.z, 2.18, k); S.recorder.position.x = lerp(DESK_REC.x, 3.42, k); })]);
      // 霍普让值班副手复制一盘留档
      await L.shot({ pos: V(2.3, 1.55, 3.3), look: V(4.6, 1.3, 2.3), mm: 32, dur: 0.1, ap: 0.3 });
    });
    // 副手进来拿走录音机去证物台翻录
    await L.until(() => !deputy.want);
    deputy.walkPath([[6.4, 2.75], [5.2, 4.0], [4.25, 4.0], [4.25, 2.95]], 1.4).then(() => deputy.face(3.25, 2.2));
    await L.until(() => !deputy.want);
    S.recorder.visible = false; au().ev.papers();
    deputy.walkPath([[4.25, 4.0], [5.2, 4.0], [5.4, 2.6]], 1.3).then(() => deputy.face(E.x, E.z));
    handsFree(L);
    L.objective('翻录一盘留档；原件还给乔伊斯');
    await L.until(() => !deputy.want);
    S.recorder.position.copy(EV_REC); S.recorder.visible = true;
    au().ev.recorder(true); await L.wait(2.4); au().ev.recorder(false); au().ev.tap(0.5);
    S.copyTape.visible = true; S.copyTape.position.set(E.x + 0.12, TOP + 0.006, E.z + 0.25);
    // 副手把原件送回霍普桌上，翻录的那盘留在证物台
    S.recorder.visible = false;
    deputy.walkPath([[5.2, 4.0], [4.25, 4.0], [4.25, 2.95]], 1.4);
    await L.until(() => !deputy.want);
    S.recorder.visible = true; S.recorder.position.copy(RET_REC); S.recorder.rotation.set(0, Math.PI, 0); au().ev.papers();
    S.copyTape.position.set(2.7, 0.795, 1.92);
    deputy.walkPath([[4.25, 4.0], [5.25, 4.0], [5.2, 1.0]], 1.3).then(() => deputy.faceYaw(-Math.PI / 2));
    L.addInteract({ pos: () => S.recorder.position, r: 1.6, cone: 1.4, label: '把原件还给乔伊斯', on: () => !W.returned, use: () => { W.returned = 'go'; } });
    await L.until(() => W.returned === 'go');
    L.clearInteract(); L.canMove = false; L.objective('');
    await L.cine(async () => {
      au().ev.drag();
      await Promise.all([L.shot({ pos: V(3.95, 1.3, 1.55), look: () => S.recorder.position, mm: 40, dur: 1.4, ap: 0.4 }), L.tween(1.0, k => { S.recorder.position.lerpVectors(RET_REC, DESK_REC, k); S.recorder.rotation.y = lerp(Math.PI, Math.PI + 0.35, k); })]);
      W.returned = true;
      await L.until(() => !deputy.want);
      // 副手在玻璃另一侧举起便签
      S.sticky.visible = true; S.sticky.position.set(4.92, 1.55, 1.0); S.sticky.rotation.set(0, -Math.PI / 2, 0);
      au().ev.tap(0.6); au().ev.tap(0.6);
      await L.shot({ pos: V(3.3, 1.5, 1.05), look: () => S.sticky.position, mm: 50, dur: 2.4, focus: 1.6, ap: 0.5 });
      L.toast('便签：州警 20:15 在州界路口会合');
      await L.shot({ pos: off(joyce, 0.35, 0.05, 0.5), look: head(hopper), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '如果你愿意，我先让人去查屋里那段墙和这条旧回路。今晚在警局等我的电话。');
      await L.shot({ pos: V(2.5, 1.4, 3.3), look: head(joyce), mm: 55, dur: 0.1, ap: 0.6 });
      await L.say('乔伊斯', '可以查。灯别拆。万一他再找我，只认得到那面墙。');
      await L.shot({ pos: off(joyce, 0.35, 0.05, 0.5), look: head(hopper), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '灯留着。让人陪你回去。查出危险前别再靠墙。');
      S.sticky.visible = false;
    });
    S.copyTape.visible = true;
  }

  // ---- 4 办公室全景，随着霍普起身退出到走廊【混合】：翻看记录纸、装袋封档、复写便笺
  async function beat4() {
    L.phase = 'm08-4'; L.cp = 'file';
    if (CPS.indexOf(api.from) === 3 && !beat4.entered) { au().fade('rain', 0.3, 2); au().fade('hum', 0.25, 2); L.fade(true, 0); await L.lmReady; await L.wait(0.2); L.fade(false, 900); }
    beat4.entered = true;
    handsFree(L);
    deputy.walkPath([[5.25, 4.0], [5.5, 4.85], [8.2, 5.0], [10.8, 5.4], [10.8, 6.2]], 1.2).then(() => deputy.faceYaw(Math.PI)).catch(() => {});
    L.objective('把照片、口供和翻录磁带装进分格档案袋<br><span style="font-size:12px;color:#9fb0aa">封袋前可以再翻看记录纸</span>');
    // 记录纸（口供册）和档案袋隔开 0.7 m，对准哪个就是哪个
    L.addInteract({ pos: () => S.ledger.position, r: 1.7, cone: 0.6, label: '翻看记录纸', on: () => !W.sealed && !W.reading, use: () => { W.reading = true; review().then(() => { W.reading = false; W.reviewed = true; }); } });
    L.addInteract({ pos: () => S.bag.position, r: 1.7, cone: 0.6, label: '装袋、封好案卷', on: () => !W.sealed && !W.reading, use: () => { W.sealed = 'go'; } });
    await L.until(() => W.sealed === 'go');
    L.clearInteract(); L.canMove = false; L.objective('');
    await L.cine(async () => {
      hopper.place(2.6, 3.1, Math.PI - 0.15);
      await L.shot({ pos: V(0.55, 2.2, 3.35), pos2: V(0.7, 2.05, 3.3), look: V(3.0, 0.9, 1.9), mm: 24, dur: 2.2, ap: 0.1 });
      au().ev.papers();
      await L.tween(1.2, k => { S.photos.forEach((p, i) => { p.position.lerp(S.bag.position.clone().add(V(0, 0.03 + i * 0.002, 0)), k * 0.6); }); S.copyTape.position.lerp(S.bag.position.clone().add(V(0.05, 0.04, 0)), k * 0.6); });
      S.photos.forEach(p => { p.visible = false; }); S.copyTape.visible = false;
      await L.tween(0.6, k => { S.bagFlap.rotation.x = lerp(-1.2, 0, k); S.bag.scale.y = lerp(1, 2.2, k); });
      au().ev.tear(); S.pad.visible = true;
      await L.shot({ pos: () => S.pad.position.clone().add(V(-0.25, 0.4, 0.3)), look: () => S.pad.position, mm: 50, dur: 1.4, focus: 0.55, ap: 0.7 });
      L.toast('州界会合 · 20:15');
    });
    W.sealed = true;
    // 乔伊斯走到值班电话边等副手安排陪同，麦克把一杯水放到她手边
    joyce.release();
    if (joyce.motion && joyce.motion.playing === 'sit') joyce.play('stand_up');
    const ep4 = L.epoch;
    mike.walkPath([[4.35, 2.6], [4.35, 4.0], [5.3, 4.0], [6.0, 2.75], [9.0, 2.6], [11.1, 2.35], [11.1, 1.75]], 1.3).then(async () => {
      mike.face(11.7, 0.95); await L.wait(0.8); S.waterCup.visible = false;
      await mike.walkPath([[11.1, 2.35], [9.0, 2.6], [6.0, 2.75], [5.3, 4.0], [4.95, 4.2]], 1.2);
      mike.face(4.0, 4.65); S.waterCup.visible = true; S.waterCup.position.set(3.95, 0.84, 4.62); au().ev.tap(0.3);
    }).catch(() => {});
    L.wait(1.4).then(() => { if (L.epoch === ep4) joyce.walkPath([[4.3, 1.6], [4.25, 3.1], [4.25, 4.1], [4.3, 4.55]], 1.1).then(() => joyce.faceYaw(-Math.PI / 2)).catch(() => {}); }).catch(() => {});
    handsFree(L);
    L.objective('把复写便笺交给乔伊斯和麦克');
    L.addInteract({ pos: () => joyce.pos.clone().add(V(0.4, 1, -0.2)), r: 1.8, cone: 1.5, label: '递上复写便笺（写下最晚回拨时间）', on: () => !W.note && !joyce.want && joyce.pos.z > 4.2, use: () => { W.note = 'go'; } });
    await L.until(() => W.note === 'go');
    L.clearInteract(); L.canMove = false; L.objective('');
    await L.until(() => !mike.want && !joyce.want);
    await L.cine(async () => {
      hopper.place(5.05, 4.95, -Math.PI / 2 - 0.3);
      await L.shot({ pos: V(5.6, 1.6, 3.55), look: V(4.4, 1.2, 4.75), mm: 32, dur: 0.1, ap: 0.3 });
      await L.say('霍普', '州警带的是他们能调的人。我去要河两岸的。最晚八点半，给你们回个话。');
      await L.shot({ pos: off(hopper, -0.3, 0.05, 0.45), look: head(joyce), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('乔伊斯', '找人的时候，就当威尔在等。');
      au().ev.tear(); L.toast('霍普扯下复写联，留下写着同样时间的一张');
      await L.shot({ pos: off(joyce, 0.2, 0.05, 0.5), look: head(hopper), mm: 55, dur: 1.2, ap: 0.6 });
      await L.say('霍普', '我一直当他在等。');
    });
  }
  function review() {
    const { box, close } = overlay(L);
    box.innerHTML = `<h3>记录纸 · 威尔·拜尔斯（12）失踪案　11 月 7 日补记</h3><div class="rec">
      <b>共同目击（存档）</b><ul><li>磁带 0:38：两短一长的节奏；0:41 一下闷响</li><li>乔伊斯、麦克都看见灯依次亮出 R、U、N</li><li>侧门边旧墙：墙纸鼓起约一臂长，回平，没有开口</li></ul>
      <b>可能缘由（未证实）</b><ul><li>威尔在回答麦克的暗号</li><li>老线路接触不良</li><li><s>均匀杂音</s>（重听后划掉：间隔不等）</li></ul>
      <b>案件性质</b>：失踪（不变）。原磁带已还给乔伊斯·拜尔斯，翻录一盘留档。<br>
      <b>安全提示</b>：查清前不要靠近那面墙；灯不拆。　<b>陪同</b>：值班副手安排人送乔伊斯回家。<br>
      <b>回拨</b>：最晚 20:30。　<b>会合</b>：州警，州界路口 20:15。</div>
      <div style="margin-top:10px;text-align:right"><button class="ok">放回去</button></div>`;
    au().ev.papers();
    return new Promise(r => { box.querySelector('.ok').onclick = () => { au().ev.papers(); close(); r(); }; L.reviewClose = () => box.querySelector('.ok').onclick(); });
  }

  // ---- 走去车库：拉开车门，车门关合切往 m09
  async function garage() {
    L.phase = 'm08-5'; L.cp = 'garage';
    if (CPS.indexOf(api.from) === 4 && !garage.entered) { au().fade('rain', 0.3, 2); au().fade('hum', 0.25, 2); L.fade(true, 0); await L.lmReady; await L.wait(0.2); L.fade(false, 900); }
    garage.entered = true;
    handsFree(L);
    L.objective('去车库，开车去州界路口');
    L.addInteract({ pos: V(M08.carDoor.x, 1.1, M08.carDoor.z), r: 1.7, cone: 1.4, label: '拉开驾驶座车门', on: () => W.carDoor < 0.5, use: async () => { au().ev.carDoor(true); await L.tween(0.6, k => { W.carDoor = k; }); } });
    await L.until(() => W.carDoor > 0.9);
    L.clearInteract(); L.objective('');
    await L.cine(async () => {
      await L.shot({ pos: V(13.6, 1.2, 6.6), look: V(17.4, 1.0, 3.8), mm: 32, dur: 0.6 });
      hopper.show(false); au().ev.carDoor(false); await L.tween(0.35, k => { W.carDoor = 1 - k; });
      L.shake = 0.05; au().ev.engineStart();
      const ud = S.car.userData; ud.headM.emissiveIntensity = 5; ud.tailM.emissiveIntensity = 2.5; W.out = true;
      await L.wait(0.8);
    });
    L.fade(true, 700); await L.wait(0.8);
  }

  L.start(CPS.includes(api.from) ? api.from : 'm08');
  return L;
}

// =====================================================================
//  m09 · 州警
// =====================================================================
function levelM09(api) {
  let L;
  const CPS = ['m09', 'papers', 'radio', 'car'];
  const W = { circ: {}, photoPts: {}, docsDone: false, radioed: false, orig: false, copy: false, stateGone: false, inCar: false, called: false, carDoor: 0 };
  const C = M09.canopy, T = M09.table, TT = 0.74;
  const cfg = {
    id: 'm09', colors: COLORS, build: r => buildM09(r), firstCp: 'm09',
    expoIn: 2.4, expoOut: 2.4, fillOut: 0.28, camOut: 2.6, walkSpeed: 1.55, rtOut: 1.0,
    setup(cp) { stage(cp || 'm09'); },
    async run(cp) {
      let i = Math.max(0, CPS.indexOf(cp || 'm09'));
      const seq = [beat1, beat2, beat3, beat4];
      for (; i < seq.length; i++) await seq[i]();
      if (api.onMission) api.onMission('m09');
      L.finish({ next: 'm10' });
    },
    update(dt) {
      const S = L.S; S.update(dt, api.camera.position);
      // 州警车：红色顶灯转动（两拍一闪），照亮能见度极短的一圈雨
      const sc = S.stateCar, ud = sc.userData;
      const ph = (L.t * 2.6) % 1, on = W.stateGone !== true;
      const k = on ? (ph < 0.18 ? 1 : ph > 0.5 && ph < 0.62 ? 0.8 : 0.06) : 0;
      ud.redM.emissiveIntensity = 0.2 + k * 4; ud.bluM.emissiveIntensity = 0.2 + (on ? (ph > 0.5 && ph < 0.68 ? 4 : 0.06) : 0);
      sc.updateMatrixWorld(); S.flasher.pos.copy(sc.localToWorld(V(0, 2.15, -0.2))); S.flasher.I = on ? 0.08 + k * 1.6 : 0;
      S.rainTint.pos.copy(S.flasher.pos); S.rainTint.k = on ? k : 0;
      ud.headM.emissiveIntensity = W.stateGone === true ? 0 : 4; ud.tailM.emissiveIntensity = 1.6;
      S.stateHead.pos.copy(sc.localToWorld(V(0, 0.9, 3.2))); S.stateHead.I = W.stateGone === true ? 0 : 2.4;
      const mc = S.myCar.userData; mc.headM.emissiveIntensity = 4.5; mc.tailM.emissiveIntensity = 1.6;
      mc.door.rotation.y = -W.carDoor * 1.1;
      for (const w of mc.wipers) w.rotation.z = W.inCar ? Math.sin(L.t * 2.6) * 0.9 - 0.2 : -0.2;
      if (W.inCar && Math.sin(L.t * 2.6) > 0.995) au().ev.wiper();
    },
    onStep(p) { if (Math.random() < 0.5) au().ev.gravel && au().ev.gravel(0.4); },
    debug: () => ({ W: { ...W, circ: Object.keys(W.circ), photoPts: Object.keys(W.photoPts) }, cp: L.cp, blocked: L.blockedShots.length }),
  };
  L = createLevel(api, cfg); addCss(L); guardShots(L, api);
  L.tpCam = makeTpCam(L, api, cfg);
  const { state } = api, S = L.S, au = L.au;
  const hopper = L.actor('eric', { player: true, name: '霍普' });
  const lead = L.actor('brenner', { name: '州警领队' });
  const partner = L.actor('claudia', { name: '州警' });
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '州警领队': lead, '州警': partner };
  const sc = S.stateCar, mc = S.myCar;
  const seatW = (car, x = -0.42, y = 0.17, z = -0.05) => { car.updateMatrixWorld(); return car.localToWorld(V(x, y, z)); };
  const SC0 = { x: M09.stateCar.x, z: M09.stateCar.z };
  L.testPts = { table: () => V(T.x - 1.2, 0, T.z + 0.6), myDoor: () => mc.localToWorld(V(-2.1, 0, 0.6)), canopy: () => V(C.x, 0, C.z), lead: () => lead.pos.clone() };
  // 霍普的车：开门的位置（驾驶座侧，车身左边）
  const myDoorPos = () => { mc.updateMatrixWorld(); return mc.localToWorld(V(-1.35, 1.0, 0.5)); };

  function seatPartner() {
    const p = seatW(sc); partner.mounted = true; partner.root.position.copy(p); partner.root.rotation.set(0, sc.rotation.y, 0); partner.hold('drive', { instant: true });
  }
  function stage(cp) {
    L.cp = cp; const at = CPS.indexOf(cp);
    for (const a of [hopper, lead, partner]) { a.release(); a.show(true); a.mounted = false; }
    W.inCar = false; W.carDoor = 0; S.cockpit.visible = false; setGlass(true);
    W.stateGone = at >= 3 ? true : false;
    sc.position.set(SC0.x, 0, W.stateGone ? -80 : SC0.z); sc.visible = !W.stateGone;
    S.solids.forEach(s => { if (s.tag === 'stateCar') { s[1] = W.stateGone ? -999 : SC0.z - 2.4; s[3] = W.stateGone ? -998 : SC0.z + 2.4; } });
    seatPartner(); partner.show(!W.stateGone);
    S.brief.position.set(T.x - 0.25, TT + 0.002, T.z + 0.05); S.brief.visible = at < 3; S.mug.position.set(T.x - 0.3, TT + 0.05, T.z + 0.12);
    S.gridRoll.scale.set(1, 1, 1);
    if (at <= 0) { hopper.place(5.6, 4.6, Math.PI + 0.35); lead.place(9.0, -5.45, -2.4); state.yaw = 0.35; state.pitch = -0.1; }
    else if (at <= 2) { hopper.place(8.7, -5.2, Math.PI / 2 + 0.4); lead.place(10.3, -5.45, -Math.PI / 2 - 0.3); state.yaw = -Math.PI / 2 - 0.4; state.pitch = -0.12; }
    else { hopper.place(8.4, -4.5, 0.4); lead.show(false); lead.place(30, -60); state.yaw = Math.PI + 0.4; state.pitch = -0.1; }
  }
  // 州警车的碰撞盒（开走以后挪开）
  for (const s of S.solids) if (Math.abs(s[0] - (SC0.x - 1.05)) < 1e-3 && Math.abs(s[1] - (SC0.z - 2.4)) < 1e-3) s.tag = 'stateCar';
  const myGlass = []; mc.traverse(o => { if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0x0a0e10) myGlass.push(o); });
  function setGlass(v) { for (const g of myGlass) g.visible = v; }

  // ---- 1 大雨中长焦拉近，滑入雨棚下中景【演出】
  async function beat1() {
    L.phase = 'm09-1'; L.cp = 'm09';
    au().fade('rain', 0.75, 2); au().fade('wind', 0.12, 2);
    L.fade(true, 0); await L.lmReady; await L.wait(0.3); L.fade(false, 1600);
    await L.cine(async () => {
      L.card('第二幕 · 灯墙', '州警', '州界路口 · 11 月 7 日 20:15');
      // 长焦：界牌旁的州警车，红灯只照亮一小圈雨
      await L.shot({ pos: V(-2.5, 1.3, 14), pos2: V(-1.6, 1.25, 10.5), look: () => sc.position.clone().add(V(0, 1.6, 0)), mm: 110, mm2: 85, dur: 4.4, ap: 0.25, subject: sc });
      L.cardOff();
      // 雨棚里一名州警卷起搜寻网格，另一名在车里拿着电话筒等
      await Promise.all([L.shot({ pos: V(11.0, 1.5, -5.15), pos2: V(10.85, 1.42, -5.4), look: () => S.gridRoll.position, mm: 40, dur: 2.6, ap: 0.5, subject: S.gridRoll }), L.tween(2.2, k => { S.gridRoll.scale.set(1, 1 - k * 0.35, 1); })]);
      await L.shot({ pos: V(7.3, 1.5, -4.7), look: () => partner.head(V()), mm: 55, dur: 2.0, ap: 0.5 });
      // 霍普夹着干的档案袋从车灯的光里走来
      const walk = hopper.walkTo(8.7, -5.2, 1.35);
      await L.shot({ pos: V(11.2, 1.25, -6.2), look: () => hopper.head(V()), mm: 50, dur: 4.0, ap: 0.4 });
      await walk; hopper.faceYaw(Math.PI / 2 + 0.4);
      lead.walkTo(10.3, -5.45, 0.9).then(() => lead.face(8.7, -5.2));
      // 州警把压在杯底的盖章简报转给他看
      await Promise.all([L.shot({ pos: V(9.0, 1.75, -6.1), look: () => S.brief.position, mm: 45, dur: 1.6, ap: 0.5 }),
        L.tween(0.5, k => { S.mug.position.x = lerp(T.x - 0.3, T.x - 0.55, k); }).then(() => L.tween(0.8, k => { S.brief.position.x = lerp(T.x - 0.25, T.x - 0.6, k); S.brief.rotation.z = lerp(0.12, -0.3, k); }))]);
      au().ev.papers();
      await L.shot({ pos: off(hopper, -0.25, 0.05, -0.45), look: head(lead), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('州警领队', '今晚没有多的人。我们收到的简报说，昨晚已经把林道扫了一遍。');
      await L.shot({ pos: off(lead, 0.3, 0.05, 0.35), look: head(hopper), mm: 55, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '谁扫的？我昨晚在里面。');
      await L.shot({ pos: off(hopper, -0.25, 0.05, -0.45), look: head(lead), mm: 55, dur: 0.1, ap: 0.5 });
      await L.say('州警领队', '你们县协调台转过来的。写的是二十一点五十，白牌往北，没找到车、没找到人。');
    });
  }

  // ---- 2 纸面俯拍，推近两份文件上相同地点【可玩】
  async function beat2() {
    L.phase = 'm09-2'; L.cp = 'papers';
    if (CPS.indexOf(api.from) === 1 && !beat2.entered) { L.fade(true, 0); await L.lmReady; await L.wait(0.2); L.fade(false, 900); au().fade('rain', 0.75, 2); }
    beat2.entered = true;
    handsFree(L);
    L.objective('把两份记录并到一起，核对时间和地点');
    L.addInteract({ pos: V(T.x - 0.6, 0.8, T.z + 0.05), r: 1.9, cone: 1.5, label: '并置两份记录', on: () => !W.docsOpen, use: () => { W.docsOpen = true; } });
    await L.until(() => W.docsOpen);
    L.clearInteract(); L.canMove = false; L.objective('');
    await L.cine(async () => {
      hopper.place(8.7, -5.75, Math.PI / 2 + 0.2);
      await L.shot({ pos: V(T.x - 0.45, 1.75, T.z + 0.15), pos2: V(T.x - 0.5, 1.45, T.z + 0.1), look: V(T.x - 0.5, TT, T.z + 0.02), mm: 32, mm2: 40, dur: 2.2, ap: 0.3 });
    });
    await docsPanel();
    await L.cine(async () => {
      await L.shot({ pos: off(lead, 0.3, 0.05, 0.4), look: head(hopper), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '十五分钟后，我在同一段路拍到这个。你们昨晚哪两辆车走过这里？');
      // 州警伸手准备收图，想到什么，又停下来看时间
      await L.shot({ pos: off(hopper, -0.3, 0.0, -0.5), look: head(lead), mm: 45, dur: 1.4, ap: 0.5 });
      await L.say('州警领队', '这份上没写巡查员。我可以明早问人，今晚调不动他们。');
      await L.shot({ pos: off(lead, 0.3, 0.05, 0.4), look: head(hopper), mm: 55, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '把回执给我一张。现在就留下你听见了什么。');
    });
  }
  function docsPanel() {
    const { box, close } = overlay(L);
    const F = (k, t, key) => `<span class="f${key ? ' k' : ''}" data-k="${k}">${t}</span>`;
    box.innerHTML = `<h3>两份记录 · 同一条林道</h3><div class="docs">
      <div class="doc"><h4>州警 · 搜寻简报（县协调台转来，已盖章）</h4>${F('s_ref', '来源：县协调台')}${F('s_mark', '界牌：4 号（白牌）', 1)}${F('s_time', '时间：21:50')}${F('s_route', '路线：白牌往北')}${F('s_res', '结果：无车、无人')}${F('s_insp', '现场巡查员：＿＿＿＿（空白）')}</div>
      <div class="doc"><h4>霍金斯警局 · 现场记录（霍普）</h4>${F('l_case', '案件：威尔·拜尔斯（12）')}${F('l_mark', '界牌：4 号（白牌）', 1)}${F('l_time', '时间：22:05')}${F('l_found', '发现：东侧沟里单车一辆')}${F('l_print', '鞋印：离开路面往东')}${F('l_photo', '照片：1–4 号附后')}</div></div>
      <div class="ph"><img><div class="hs" data-p="leaves" style="left:118px;top:200px"></div><div class="hs" data-p="rut" style="left:30px;top:250px"></div><div class="lab">未挪动的单车全景（照片 1 · 22:05 · 白牌 4 号往北）。<br><br>圈出：车下压实的旧叶子、与脚印同向的浅车痕。<br><br><span style="color:#7a5a3a">已圈出：两边同是 4 号界牌；21:50 / 22:05；简报没有巡查员姓名。</span></div></div>
      <p class="msg">圈出两份记录里相同的地点，和各自的时间。</p><div style="text-align:right"><button class="pb" style="display:none">展开单车全景照片</button></div>`;
    const msg = box.querySelector('.msg'), docs = box.querySelector('.docs'), ph = box.querySelector('.ph'), pb = box.querySelector('.pb');
    ph.querySelector('img').src = (() => { const t = photoTex('wide'); return t.image.toDataURL('image/jpeg', 0.85); })();
    const NEED = ['s_mark', 'l_mark', 's_time', 'l_time', 's_insp'];
    let res; const P = new Promise(r => { res = r; });
    let last = L.t, helped = false;
    const helpT = setInterval(() => {
      if (!L.active) { clearInterval(helpT); return; }
      if (!helped && L.t - last > 20 && !(W.circ.s_mark && W.circ.l_mark)) {
        helped = true; docs.classList.add('lit'); docs.style.gap = '2px'; au().ev.drag();
        msg.textContent = '霍普把两份纸推到同一盏灯下：先对齐两边的界牌编号。';
      }
    }, 500);
    const progress = () => {
      const n = NEED.filter(k => W.circ[k]).length;
      if (W.circ.s_mark && W.circ.l_mark && !(W.circ.s_time && W.circ.l_time)) msg.textContent = '同一块界牌：4 号。再圈出两边的时间。';
      else if (W.circ.s_time && W.circ.l_time && !W.circ.s_insp) msg.textContent = '21:50 和 22:05，同一段路，隔了十五分钟。这份盖章简报上还少了什么？';
      if (n === NEED.length) { msg.textContent = '盖章简报上没有现场巡查员的名字。霍普展开那张没动过的单车全景。'; pb.style.display = ''; clearInterval(helpT); }
    };
    box.querySelectorAll('.f').forEach(el => el.onclick = () => {
      const k = el.dataset.k; last = L.t;
      if (NEED.includes(k)) { if (!W.circ[k]) { W.circ[k] = true; el.classList.add('c'); au().ev.scrape(0.3); } progress(); }
      else { au().ev.tap(0.3); msg.textContent = { s_ref: '转来的，不是现场写的。', s_route: '路线两边一样：都从白牌往北。', s_res: '他们的结论。霍普不根据一个时间差判定谁造假。', l_case: '案子还开着。', l_found: '这是他拍到的。', l_print: '脚印方向记在本地记录里。', l_photo: '照片在档案袋里。' }[k] || ''; }
    });
    pb.onclick = () => { pb.style.display = 'none'; docs.style.display = 'none'; ph.style.display = 'block'; au().ev.papers(); msg.textContent = '圈出照片里能说明“没人挪过”的两处。'; };
    ph.querySelectorAll('.hs').forEach(el => el.onclick = () => {
      const p = el.dataset.p; if (W.photoPts[p]) return; W.photoPts[p] = true; el.classList.add('c'); au().ev.scrape(0.3);
      msg.textContent = p === 'leaves' ? '车下的旧叶子被压实了：车在这儿躺了一阵，没人扶起来过。' : '一道浅车痕，和脚印同一个方向。';
      if (W.photoPts.leaves && W.photoPts.rut) { W.docsDone = true; msg.textContent = '州警伸手准备收图——停了一下，看了看表。'; setTimeout(() => { close(); res(); }, 1200); }
    });
    L.docsApi = { help: () => { last = -99; } };
    return P;
  }

  // ---- 3 低机位沿雨线横移，远处路灯被车挨个挡过【混合】
  async function beat3() {
    L.phase = 'm09-3'; L.cp = 'radio';
    if (CPS.indexOf(api.from) === 2 && !beat3.entered) { L.fade(true, 0); await L.lmReady; await L.wait(0.2); L.fade(false, 900); au().fade('rain', 0.75, 2); }
    beat3.entered = true;
    handsFree(L);
    L.objective('按下肩上的无线电，接收值班副手的确认');
    L.hint('E 按下无线电');
    L.addInteract({ pos: () => hopper.pos.clone().add(api.camera.getWorldDirection(V()).setY(0).normalize().multiplyScalar(0.5)).setY(1.4), r: 2.5, cone: 3.2, label: '按下无线电', on: () => !W.radioed, use: () => { W.radioed = 'go'; } });
    await L.until(() => W.radioed === 'go');
    L.clearInteract(); L.hint(''); L.canMove = false; L.objective('');
    await L.cine(async () => {
      hopper.play('radio'); au().ev.radio(); au().ev.static_(0.5);
      await L.shot({ pos: V(7.2, 0.35, -2.2), pos2: V(7.7, 0.38, -3.4), look: () => hopper.head(V()).add(V(0, -0.2, 0)), mm: 35, dur: 2.4, ap: 0.3 });
      L.toast('值班副手：收到，照相记录编号已登记');
      au().ev.radioEnd();
      // 州警领队签收照相记录；车里的同伴敲两下车窗催他归队
      await L.shot({ pos: V(T.x - 0.35, 1.42, T.z - 0.8), look: V(T.x - 0.5, TT, T.z + 0.05), mm: 45, dur: 1.6, ap: 0.5 });
      au().ev.scrape(0.5);
      await L.wait(0.4); au().ev.tap(0.8); await L.wait(0.25); au().ev.tap(0.8);
      await L.shot({ pos: V(7.3, 1.45, -4.6), look: () => partner.head(V()), mm: 50, dur: 1.2, ap: 0.4 });
      // 领队走到车门才转回来
      await Promise.all([lead.walkPath([[9.0, -4.45], [7.0, -4.45], [6.75, -5.4]], 1.15), L.shot({ pos: V(9.6, 0.4, -2.2), look: () => lead.head(V()).add(V(0, -0.4, 0)), mm: 32, dur: 4.2, ap: 0.3 })]);
      lead.face(hopper.pos.x, hopper.pos.z);
      await L.wait(0.5);
      await L.shot({ pos: off(hopper, 0.3, 0.05, 0.4), look: head(lead), mm: 55, dur: 0.1, ap: 0.5 });
      await L.say('州警领队', '那边现在按孩子自己离开来排顺序。你还要当场加人，就得另有报告。');
      lead.faceYaw(Math.atan2(sc.position.x - lead.pos.x, sc.position.z - lead.pos.z));    // 等回话时，脚尖已经朝着车
      await L.shot({ pos: off(lead, -0.3, 0.05, 0.45), look: head(hopper), mm: 55, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '他回的是家。车在沟里，人没去任何认识的地方。我的失踪案不撤。');
    });
    // 领队上车，州警车开走（霍普不追）
    lead.show(false); au().ev.carDoor(false); au().ev.engineStart();
    W.stateGone = 'leaving';
    const leave = L.tween(7.5, k => { sc.position.z = SC0.z - k * k * 70; sc.position.x = lerp(SC0.x, 1.9, Math.min(1, k * 3)); sc.rotation.y = Math.PI + Math.sin(Math.min(1, k * 3) * Math.PI) * 0.12; seatPartner(); }, x => x).then(() => { W.stateGone = true; sc.visible = false; partner.show(false); for (const s of S.solids) if (s.tag === 'stateCar') { s[1] = -999; s[3] = -998; } });
    for (const s of S.solids) if (s.tag === 'stateCar') { s[1] = -999; s[3] = -998; }
    L.engineGain = 0.22; L.engineSpeed = 3; setTimeout(() => { L.engineGain = 0; }, 6000);
    handsFree(L);
    L.objective('原件放进本地案卷，有签名的复联单独夹好');
    L.addInteract({ pos: V(T.x - 0.55, 0.8, T.z + 0.05), r: 1.9, cone: 1.5, label: '原件放进本地案卷', on: () => !W.orig, use: () => { W.orig = true; au().ev.papers(); S.brief.visible = false; L.toast('原件 → 本地案卷（失踪案仍开放）'); } });
    L.addInteract({ pos: V(T.x + 0.1, 0.8, T.z + 0.2), r: 1.9, cone: 1.5, label: '有签名的复联单独夹好', on: () => !W.copy, use: () => { W.copy = true; au().ev.papers(); L.toast('签收复联 → 单独夹好'); } });
    await L.until(() => W.orig && W.copy);
    L.clearInteract(); L.objective('');
    await leave;
    L.canMove = false;
    await L.cine(async () => {
      hopper.play('radio'); au().ev.radio();
      await L.shot({ pos: off(hopper, 0.5, 0.0, 0.6), pos2: off(hopper, 0.4, 0.0, 0.7), look: head(hopper), mm: 50, dur: 0.1, ap: 0.6 });
      await L.say('霍普（无线电）', '雨太大了，志愿者都回公路。换班照旧，天亮从有鞋印的地方往外找。别再沿别人画的边界重复转圈。');
      au().ev.radioEnd();
    });
  }

  // ---- 4 警车内双层构图，前玻璃透出集结点亮灯【混合】
  async function beat4() {
    L.phase = 'm09-4'; L.cp = 'car';
    if (CPS.indexOf(api.from) === 3 && !beat4.entered) { L.fade(true, 0); await L.lmReady; await L.wait(0.2); L.fade(false, 900); au().fade('rain', 0.75, 2); }
    beat4.entered = true;
    handsFree(L);
    L.objective('从雨棚退回车里，接通警局值班电话');
    L.addInteract({ pos: myDoorPos, r: 1.8, cone: 1.4, label: '拉开车门，坐进去', on: () => W.carDoor < 0.5, use: async () => { au().ev.carDoor(true); await L.tween(0.5, k => { W.carDoor = k; }); } });
    await L.until(() => W.carDoor > 0.9);
    L.clearInteract(); L.objective('');
    // 坐进驾驶座：车内饰换上，外壳的玻璃藏起来（从里面看会挡住前挡）
    L.canMove = false;
    await L.cine(async () => {
      await L.shot({ pos: () => mc.localToWorld(V(-2.8, 1.4, 2.2)), look: () => mc.localToWorld(V(-0.6, 1.1, 0)), mm: 35, dur: 0.8, ap: 0.3 });
      au().ev.carDoor(false);
      hopper.mounted = true; hopper.root.position.copy(seatW(mc)); hopper.root.rotation.set(0, mc.rotation.y, 0); hopper.hold('drive', { instant: true });
      await L.tween(0.3, k => { W.carDoor = 1 - k; });
      W.inCar = true; S.cockpit.visible = true; setGlass(false); au().fade('rain', 0.4, 0.6);
    });
    // 车里：可以环视，按 E 接通值班电话
    L.mode = 'car'; L.canMove = true; L.camMode = 'custom';
    const eye = () => mc.localToWorld(V(0.32, 1.42, -0.62));
    let yaw0 = null;
    L.customCam = (dt, cam, post) => {
      if (yaw0 == null) { yaw0 = mc.rotation.y + Math.PI; state.yaw = yaw0 + 0.25; state.pitch = -0.06; }
      state.yaw = yaw0 + clamp(angWrap(state.yaw - yaw0), -1.3, 1.3); state.pitch = clamp(state.pitch, -0.5, 0.35);
      cam.position.copy(eye()); cam.up.set(0, 1, 0); cam.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
      cam.fov += (36 - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix();
      post.uniforms.uFocus.value = 3; post.uniforms.uAperture.value = 0.08;
    };
    L.objective('接通警局值班电话');
    L.addInteract({ pos: () => S.mic.getWorldPosition(V()), r: 3, cone: 3.2, label: '拿起车载电台，接通警局值班电话', on: () => !W.called, use: () => { W.called = 'go'; } });
    await L.until(() => W.called === 'go');
    L.clearInteract(); L.objective('');
    L.mode = 'walk'; L.canMove = false;
    await L.cine(async () => {
      au().ev.radio(); au().ev.phonePick();
      const shed = S.shedLight;
      // 双层：前景霍普的肩和侧脸，中景前挡的雨痕，远处集结棚的挂灯
      await L.shot({ pos: () => mc.localToWorld(V(0.38, 1.45, -0.75)), pos2: () => mc.localToWorld(V(0.3, 1.44, -0.7)), look: shed, mm: 32, dur: 3.0, focus: 2.0, ap: 0.25 });
      L.toast('听筒里：乔伊斯的声音，几次书页翻动');
      await L.say('霍普', '州警先回去了。你要继续回放录音就在值班室，副手和你一起听。我的人明早照样找。');
      await L.say('乔伊斯（电话）', '好。麦克说他去集结点取干衣服。我给你找他。');
      au().ev.papers();
      await L.shot({ pos: () => mc.localToWorld(V(0.55, 1.3, 0.35)), look: () => hopper.head(V()), mm: 40, dur: 0.1, ap: 0.4 });
      await L.say('霍普', '麦克，换洗衣物和备用手电放在公用路边的亮灯棚。沿路灯走，到那儿等值班员。今晚不要进树林。');
      await L.shot({ pos: () => mc.localToWorld(V(0.38, 1.45, -0.75)), look: shed, mm: 40, dur: 0.1, focus: 2.0, ap: 0.25 });
      await L.say('麦克（电话）', '公路边的亮灯棚。我拿完就回来。');
      // 等他复述位置才挂
      await L.wait(0.6); au().ev.radioEnd();
      // 剪前最后一个动作：值班副手翻开搜索册补记回拨时间
      const ins = document.createElement('div'); ins.className = 'ins'; ins.innerHTML = '<small>警局 · 值班室　搜索册</small>20:41　回拨 — 霍普（州界）<br>麦克 → 公路边亮灯棚取衣物<br>天亮：从鞋印处往外';
      L.ui.appendChild(ins); requestAnimationFrame(() => { ins.style.opacity = '1'; }); au().ev.papers();
      await L.wait(3.2);
      ins.style.opacity = '0';
    });
    L.fade(true, 1000); await L.wait(1.2);
  }

  L.start(CPS.includes(api.from) ? api.from : 'm09');
  return L;
}
