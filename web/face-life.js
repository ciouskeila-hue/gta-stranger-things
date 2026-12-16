// web/face-life.js — 脸上的小动作：眨眼、眼睛看向（眼球先于头转过去）、视线小跳动
//   makeFace(model, actor) → null（模型既没有眨眼形态键也没有眼骨）或 { update(dt), talk(sec), blink(), get debug }
//   眨眼：形态键 blinkL / blinkR（tools/blender/add_face.py 加的；有 blink 也一起推）
//     平时 2–6 秒一次，说话时、视线大跳、头转得快时更勤；15% 连眨两下；一次 0.12–0.18 秒（合 40%、睁 60%）
//   眼睛：有 LeftEye / RightEye（或 RenderPeople 的 eye_l / eye_r）骨骼的模型
//     看哪里从 motion-life 读（只读）：它的 debug.lookDeg = [目标偏航, 目标俯仰, 平滑后的偏航, 俯仰, 动画里头的偏航, 俯仰, 权重]（度，相对身体）
//     眼睛直接对准“目标”，头还在弹簧里慢慢转过去 → 眼球先到、头后到；头赶上以后眼睛回正
//     另外叠一层视线小跳动（对话时在对方脸上小幅跳，待机时偶尔大一点），往下看时上眼皮跟着落一点
import * as THREE from './vendor/three.module.min.js';

const DEG = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrap = a => { while (a > 180) a -= 360; while (a < -180) a += 360; return a; };
// batch1：CC_Base_L_Eye_046 / CC_Base_R_Eye_045 —— Character Creator 导出的下载路人（npc_alina / npc_woman / npc_husband），只有眼骨、没有眨眼形态键
const CC_EYE_RE = /^CC_Base_([LR])_Eye(_[0-9]+)?$/i;
const EYE_RE = /(LeftEye|RightEye)$|^eye_[lr]$|^CC_Base_[LR]_Eye(_[0-9]+)?$/i;
const YAW_MAX = 30, PITCH_UP = 15, PITCH_DN = 22;

export function makeFace(model, actor) {
  const lids = [];
  const eyes = [];
  model.traverse(o => {
    const d = o.isMesh && o.morphTargetDictionary;
    if (d && (d.blinkL != null || d.blinkR != null || d.blink != null)) lids.push({ m: o, l: d.blinkL, r: d.blinkR, b: d.blink });
    if (o.isBone && EYE_RE.test(o.name)) eyes.push({ bone: o, q0: null, fe: null });
  });
  if (!lids.length && !eyes.length) return null;
  // RenderPeople 的低模（克劳迪娅、埃里克、卡拉：有 eye_l / eye_r 骨）眼皮只有一两圈顶点，全闭时上眼皮拉出一条暗带、合不严；
  //   眨到 0.8 就回去（眨眼只有 0.15 秒，看起来就是闭上了）
  const RP = eyes.some(e => /^eye_[lr]$/i.test(e.bone.name));
  const NAN = /nancy/i.test([model.name, model.userData && model.userData.face, actor && actor.id, actor && actor.name, actor && actor.face].join(' '));
  const LID_MAX = RP && !NAN ? 0.8 : 1;
  // Nancy's per-eye gains set the resting lid influences (rest blinkL 0.32 / blinkR 0.275 with LID_REST 0.45):
  //   measured on the bind mesh with the round-13 lid fix + eyeball scales, both upper lids cover ~1.2 mm of the iris top and touch its bottom
  const GL = 0.32 / 0.45, GR = 0.275 / 0.45;
  const P_UP = NAN ? 2 : PITCH_UP, P_DN = NAN ? 12 : PITCH_DN, LID_REST = NAN ? 0.45 : 0;
  const FIX = NAN ? nancyFaceFix(model, lids) : null;
  // batch1：没有眨眼形态键、只有 CC 眼骨（下载路人）→ 程序化眼皮（makeLidCaps，init 时建）；南希 / 其他有形态键的模型 lids 非空，不走这里
  const PROC_LID = !lids.length && eyes.some(e => CC_EYE_RE.test(e.bone.name));
  let caps = null;

  const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qd = new THREE.Quaternion(), _qr = new THREE.Quaternion();
  const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _f = new THREE.Vector3(), _ax = new THREE.Vector3();
  const _ep = new THREE.Vector3(), _em = new THREE.Vector3(), _ed = new THREE.Vector3(), _e2 = new THREE.Vector3();
  const st = {
    t: 0, next: rand(0.6, 3), b: null, dbl: false, blinks: 0, talkUntil: -1, last: -9,
    yaw: 0, pitch: 0, wantYaw: 0, wantPitch: 0, prevTgtYaw: null, prevTgtPitch: null,
    sacT: rand(0.3, 1.2), sacY: 0, sacP: 0, bigUntil: -1, coolT: 0, headYawPrev: null, lid: 0, inited: false,
    busyT: 0, headRate: 0,
    // 自检：window.__game.heroFace / actor.faceLife.debug.stats（每分钟次数、最短 / 最长间隔、连眨、各触发来源）
    S: { n: 0, dbl: 0, dblBusy: 0, minGap: 99, maxGap: 0, lastStart: -1, talkN: 0, busyN: 0, src: { timer: 0, talk: 0, gaze: 0, head: 0, glance: 0, audio: 0 } },
  };
  const life = () => actor && actor.motion && actor.motion.life;
  //   不看 actor.talkT：levelkit 的主角（L.player）和骑车的人不走 Actor.update，talkT 永远不减，以前说过一句就一直算“在说话”
  const talking = () => st.t < st.talkUntil || !!(life() && life().talking);
  // 动作中：头转得快（动捕动作、翻滚、开枪回头）。这时不连眨、两次眨眼之间隔久一点，免得一个动作里眨个不停
  const busy = () => st.busyT > 0;

  function headFwd(out) {
    const L = life();
    if (L && L.headDir) return L.headDir(out);
    if (st.drive && st.inited && eyes.length) return eyeRestFwd(out);
    // 没有程序化层：模型朝 +z（Actor.face 的约定）
    model.getWorldQuaternion(_q); return out.set(0, 0, 1).applyQuaternion(_q);
  }
  // talk-gesture.js: where the eyes would look with the head as it is now (eye bone at rest under its parent)
  const _q3 = new THREE.Quaternion(), _g = new THREE.Vector3(), _gh = new THREE.Vector3(), _gp = new THREE.Vector3();
  function eyeRestFwd(out) { const e = eyes[0]; e.bone.parent.getWorldQuaternion(_q3); _q3.multiply(e.q0); return out.copy(e.fe).applyQuaternion(_q3); }
  function init() {
    st.inited = true;
    headFwd(_f);
    for (const e of eyes) {
      e.q0 = e.bone.quaternion.clone();
      e.bone.getWorldQuaternion(_q);
      e.fe = _f.clone().applyQuaternion(_q.invert()).normalize();   // 眼骨局部空间里的“往前看”
    }
    if (PROC_LID) { try { caps = makeLidCaps(model, eyes, _f.clone()); } catch (err) { caps = null; console.warn('face-life lid caps failed', err); } }
  }
  function startBlink(dbl = Math.random() < 0.15, second = false, gap = 1.2, src = 'timer') {
    // 两次眨眼之间至少隔 1.2 秒（动作中 1.6 秒；连眨的第二下除外）：视线跳、头转、开口说话都会叫一次，叠在一起就眨个不停
    if (busy()) gap = Math.max(gap, 1.6);
    if (st.b || (!second && st.t - st.last < gap)) return false;
    // Nancy: 0.17–0.24 s (0.12 s is 3 frames at 24 fps and reads as a twitch on her big lids)
    st.b = NAN ? { t: 0, dur: rand(0.17, 0.24) } : { t: 0, dur: rand(0.12, 0.18) };
    st.asym = NAN ? 0 : rand(-0.05, 0.05);   // B线：左右眼极轻微不同步（Nancy 保持对称，不碰她的修復）
    // 连眨只在安静待机时出现：说话 / 动作中连眨两下看起来像抽搐（以前动作 + 说话时 10 分钟 40 次）
    st.dbl = dbl && !second && !busy() && !talking(); st.blinks++;
    const S = st.S; S.n++; if (second) S.dbl++; else S.src[src]++;
    if (second && busy()) S.dblBusy++;
    if (talking()) S.talkN++; if (busy()) S.busyN++;
    if (!second) { if (S.lastStart >= 0) { const g = st.t - S.lastStart; S.minGap = Math.min(S.minGap, g); S.maxGap = Math.max(S.maxGap, g); } S.lastStart = st.t; st.last = st.t; }
    return true;
  }
  function scheduleNext() {
    // B线：间隔偏短尾分布（多数 2–4 s、偶尔到 ~6.2 s），比均匀 2–6 更像真人；说话时仍 ×0.6
    let gap = 1.8 + Math.pow(Math.random(), 1.6) * 4.4;
    if (talking()) gap *= 0.6;
    st.next = st.t + gap;
  }
  // 事件触发的眨眼（视线大跳、头转快、开口）成功后重排定时器：否则定时那一下紧跟着又来，一个动作里眨两次
  function cue(src, gap = 1.8) { if (startBlink(false, false, gap, src)) { scheduleNext(); return true; } return false; }
  function lookTarget() {
    // motion-life 的看向（只读）
    const L = life(); if (!L) return null;
    let dbg; try { dbg = L.debug; } catch (e) { return null; }
    const g = dbg && dbg.lookDeg;
    if (!g || g.length < 7 || g.some(x => !Number.isFinite(x))) return null;
    const [tYaw, tPitch, sy, sp, aYaw, aPitch, Wc] = g;
    const lim = Number.isFinite(g[7]) ? g[7] : 85;   // motion-life 的单次修正上限（坐着时更大）
    const headYaw = aYaw + clamp(wrap(sy - aYaw), -lim, lim) * Wc;
    const headPitch = aPitch + clamp(sp - aPitch, -40, 40) * Wc;
    return { yaw: wrap(tYaw - headYaw), pitch: tPitch - headPitch, has: !!dbg.look || Math.abs(tYaw) > 0.5, tYaw, tPitch };
  }

  return {
    talk(sec) { st.talkUntil = st.t + Math.max(0, sec || 0); if (Math.random() < 0.35) { st.next = Math.min(st.next, st.t + rand(0.05, 0.4)); st.nextSrc = 'talk'; } },
    blink() { startBlink(false); },
    // talk-gesture.js (audio-driven talk): d = { look: Vector3 | (out)=>Vector3 | null (interlocutor), gaze: { yaw, pitch, on } avert offsets in degrees } | null
    //   while driven: eyes on the interlocutor with eye-triangle saccades, averts from the plan, blinks come from blinkCue (timer only after 4.5 s)
    drive(d) { st.drive = d || null; st.sacT = 0; if (d) st.last = Math.max(st.last, st.t - 1); },   // fallback timer blink no sooner than 3.5 s in
    blinkCue(src = 'audio') { return cue(src, 1.2); },
    get debug() {
      const S = st.S, min = st.t / 60;
      return { fix: FIX, blinks: st.blinks, eyes: eyes.length, lids: lids.length, caps: caps ? caps.length : 0, yaw: +st.yaw.toFixed(1), pitch: +st.pitch.toFixed(1), lid: +st.lid.toFixed(2), blinking: !!st.b,
        talking: talking(), busy: busy(), headRate: Math.round(st.headRate),
        // 数值自检：perMin 待机约 12–20、对话约 18–30；minGap ≥ 1.2（连眨不算）；maxGap ≤ 6.1（不会盯着不眨）；dblBusy 必须 0
        stats: { t: +st.t.toFixed(1), n: S.n, perMin: min > 0 ? +(S.n / min).toFixed(1) : 0, minGap: S.minGap < 99 ? +S.minGap.toFixed(2) : null, maxGap: +S.maxGap.toFixed(2),
          dbl: S.dbl, dblBusy: S.dblBusy, talkN: S.talkN, busyN: S.busyN, src: { ...S.src } } };
    },
    resetStats() { Object.assign(st.S, { n: 0, dbl: 0, dblBusy: 0, minGap: 99, maxGap: 0, lastStart: -1, talkN: 0, busyN: 0, src: { timer: 0, talk: 0, gaze: 0, head: 0, glance: 0, audio: 0 } }); st.t = Math.max(st.t, 0); st.S.t0 = st.t; },
    update(dt) {
      if (!dt || dt <= 0) return;
      dt = Math.min(dt, 0.1);
      st.t += dt;
      if (!st.inited) init();
      st.coolT -= dt; st.busyT -= dt;

      // ---- 眼睛看哪里
      if (eyes.length) {
        const tg = lookTarget();
        let wy = 0, wp = 0;
        const D = st.drive, gz = D && D.gaze && D.gaze.on ? D.gaze : null;
        let dLook = false;
        if (D && D.look) {
          const p = typeof D.look === 'function' ? D.look(_gp) : _gp.copy(D.look);
          if (p && p.isVector3) {
            eyes[0].bone.getWorldPosition(_g); if (eyes[1]) { eyes[1].bone.getWorldPosition(_gh); _g.add(_gh).multiplyScalar(0.5); }
            _g.subVectors(p, _g).normalize(); eyeRestFwd(_gh);
            wy = Math.atan2(_gh.z * _g.x - _gh.x * _g.z, _gh.x * _g.x + _gh.z * _g.z) / DEG;
            wp = (Math.asin(clamp(_g.y, -1, 1)) - Math.asin(clamp(_gh.y, -1, 1))) / DEG; dLook = true;
          }
        }
        if (tg && !dLook) {
          wy = tg.yaw * (tg.has ? 1 : 0.35); wp = tg.pitch * (tg.has ? 1 : 0.35);
          // 视线目标一下子跳很远（换了说话的人、四处看换方向）：眨一下的机会大
          //   每 0.2 秒比一次（逐帧比的话目标在两个值之间抖也会算成“跳”）
          st.tgT = (st.tgT || 0) - dt;
          if (st.tgT <= 0) {
            st.tgT = 0.2;
            if (st.prevTgtYaw != null && Math.hypot(wrap(tg.tYaw - st.prevTgtYaw), tg.tPitch - st.prevTgtPitch) > 18 && st.coolT <= 0) {
              if (Math.random() < 0.4) cue('gaze');
              st.coolT = 1.0;
            }
            st.prevTgtYaw = tg.tYaw; st.prevTgtPitch = tg.tPitch;
          }
        }
        // 视线小跳动：对话时在对方脸上小幅跳（1–2°），待机时偶尔大一点（6–12°，停 0.3–0.8 秒）
        st.sacT -= dt;
        if (D && st.sacT <= 0) {
          // audio-driven talk: hop between the listener's eyes and mouth (eye triangle), never the same vertex twice; tiny hops while averted
          const av = gz && Math.hypot(gz.yaw, gz.pitch) > 1;
          if (av) { st.sacY = rand(-0.6, 0.6); st.sacP = rand(-0.5, 0.5); st.tri = -1; }
          else {
            let v; do { v = Math.random() < 0.4 ? 0 : Math.random() < 0.67 ? 1 : 2; } while (v === st.tri);
            st.tri = v; st.sacY = [0.9, -0.9, 0][v] + rand(-0.2, 0.2); st.sacP = [0.3, 0.3, -2.4][v] + rand(-0.2, 0.2);
          }
          st.sacT = av ? rand(0.35, 0.7) : rand(0.4, 1.1);
        } else if (st.sacT <= 0) {
          const conv = talking() || (tg && tg.has);
          if (!conv && Math.random() < 0.22) {
            st.sacY = rand(6, 12) * (Math.random() < 0.5 ? -1 : 1); st.sacP = rand(-6, 3); st.bigUntil = st.t + rand(0.3, 0.8);
            if (Math.random() < 0.2 && st.coolT <= 0) { cue('glance'); st.coolT = 1.0; }
          } else { st.sacY = rand(-1, 1) * (conv ? (NAN ? 1.0 : 1.8) : 3); st.sacP = rand(-1, 1) * (conv ? (NAN ? 0.6 : 1.2) : 2); }
          // Nancy: fewer, smaller hops while talking (0.25 s hops of 1.8° read as eye jitter in close-ups)
          st.sacT = conv ? (NAN ? rand(0.45, 1.3) : rand(0.25, 0.9)) : rand(0.5, 1.8);
        }
        if (st.bigUntil > 0 && st.t > st.bigUntil) { st.bigUntil = -1; st.sacY *= 0.15; st.sacP *= 0.15; }
        const gy = gz ? gz.yaw : 0, gp = gz ? gz.pitch : 0;
        const drift = Math.sin(st.t * 0.63 + (st.driftPh ?? (st.driftPh = rand(0, 6.28)))) * 0.22;   // B线：注视微漂移，不死盯
        st.wantYaw = clamp(wy + st.sacY + gy + drift, -YAW_MAX, YAW_MAX);
        st.wantPitch = clamp((NAN ? wp * 0.3 + st.sacP * 0.4 : wp + st.sacP) + gp, -P_DN, P_UP);   // Nancy: shallow pitch, no bulging roll
        // 眼球转得快（跳视 30–50 ms 到位）
        const k = 1 - Math.exp(-dt * 38);
        st.yaw += (st.wantYaw - st.yaw) * k; st.pitch += (st.wantPitch - st.pitch) * k;
        // 头转得快：眨眼的机会大
        headFwd(_f);
        //   脸朝下 / 朝上（跪地搜索、仰头）时水平分量很小，atan2 的偏航会乱跳成几百度每秒：那种帧不算
        const hl = Math.hypot(_f.x, _f.z);
        const hy = hl > 0.35 ? Math.atan2(_f.x, _f.z) / DEG : null;
        if (st.headYawPrev != null && hy != null) {
          const rate = Math.min(720, Math.abs(wrap(hy - st.headYawPrev)) / dt);
          st.headRate += (rate - st.headRate) * (1 - Math.exp(-dt * 10));
          if (st.headRate > 90) st.busyT = 0.6;
          if (st.headRate > 140 && st.coolT <= 0 && Math.random() < dt * 3) { cue('head'); st.coolT = 1.0; }
        }
        st.headYawPrev = hy;
        // 世界里的视线方向：脸的朝向绕竖直轴转 yaw，再往上 / 下 pitch
        _d.copy(_f).applyAxisAngle(UP, st.yaw * DEG);
        _ax.crossVectors(_d, UP); if (_ax.lengthSq() > 1e-6) { _ax.normalize(); _d.applyAxisAngle(_ax, st.pitch * DEG); }
        _d.normalize();
        // Nancy: both eyes converge on a point ~20 eye-spacings ahead (≈1.3 m) instead of staring parallel (reads as a blank stare)
        let sep = 0;
        if (NAN && eyes.length === 2) {
          eyes[0].bone.getWorldPosition(_em); eyes[1].bone.getWorldPosition(_e2); sep = _em.distanceTo(_e2);
          _em.add(_e2).multiplyScalar(0.5).addScaledVector(_d, sep * 20);
        }
        for (const e of eyes) {
          const b = e.bone, p = b.parent;
          if (!p || e.noGaze) continue;   // batch1：眼骨不在眼球中心的 CC 眼（makeLidCaps 量的）不转，免得把眼球甩出眼眶
          p.getWorldQuaternion(_qp);
          _qr.copy(_qp).multiply(e.q0);                 // 眼睛不动时（相对头）的世界朝向
          _v.copy(e.fe).applyQuaternion(_qr);          // 那时它看的方向
          if (sep > 1e-5) { b.getWorldPosition(_ep); _ed.copy(_em).sub(_ep).normalize(); _qd.setFromUnitVectors(_v, _ed); }
          else _qd.setFromUnitVectors(_v, _d);
          _q.copy(_qd).multiply(_qr);
          b.quaternion.copy(_qp.invert().multiply(_q));
        }
      }

      // ---- 眨眼（连眨的第二下：第一下之后开始动 / 开口了就取消）
      if (!st.b && st.t >= st.next && !(st.drive && !st.second && st.t - st.last < 4.5)) { if (st.second) { st.second = false; if (!busy() && !talking()) startBlink(false, true); } else startBlink(undefined, false, 1.2, st.nextSrc || 'timer'); st.nextSrc = null; scheduleNext(); }
      let v = 0;
      if (st.b) {
        const b = st.b, t0 = b.t; b.t += dt;
        const c = b.dur * (NAN ? 0.38 : 0.4), x = b.t;
        // 眨眼只有 0.12–0.18 秒，闭合顶点只在 x = c 一瞬：帧率低 / 卡顿帧（dt 0.05–0.1）时采样会跨过顶点，只闭到 0.4–0.65，看起来眨得又浅又虚。
        //   经过顶点的那一帧一定显示完全闭合（下一帧开始睁开）
        if (t0 < c && x >= c) v = 1;
        else if (x < c) { const u = x / c; v = u * u; }
        else if (x < b.dur) { const u = (x - c) / (b.dur - c); v = 1 - u * (2 - u); }
        else {
          st.b = null;
          if (st.dbl) { st.dbl = false; st.second = true; st.next = st.t + rand(0.08, 0.16); }
        }
      }
      // 往下看时上眼皮跟着落一点
      const lidT = eyes.length ? LID_REST + clamp(-st.pitch / P_DN, 0, 1) * (NAN ? 0.18 : 0.28) : 0;
      st.lid += (lidT - st.lid) * (1 - Math.exp(-dt * 12));
      const val = Math.max(v, st.lid) * LID_MAX;
      // Nancy: eyeballs hide near the blink peak (the dark sockets + lid backstops stay, so any remaining slit reads as a lash line, not white);
      //   the lid-margin recolor in the face shader follows the blink amount
      if (FIX && FIX.eyeballs) for (const e of FIX.eyeballs) e.visible = v < 0.7;
      if (FIX && FIX.lidU) FIX.lidU.value.set(v, v);
      let blinkL = val * (1 + (st.asym || 0)), blinkR = val * (1 - (st.asym || 0));
      if (NAN) {
        const restL = st.lid * GL, restR = st.lid * GR;
        blinkL = restL + v * (1.0 - restL);
        blinkR = restR + v * (1.0 - restR);
      }
      for (const x of lids) {
        const inf = x.m.morphTargetInfluences;
        if (x.l != null) inf[x.l] = clamp(blinkL, 0, 1);
        if (x.r != null) inf[x.r] = clamp(blinkR, 0, 1);
        if (x.b != null) inf[x.b] = val;
      }
      if (caps) for (const c of caps) c.set(c.side === 'L' ? blinkL : blinkR);   // batch1：程序化眼皮
    },
  };
}

// Nancy's bind pose uses +x forward and +y up.
// Forehead wrinkle normals create horizontal bands under lighting.
// Under-eye normals tilt down and inward (mean forward component 0.61 versus 0.71 on the cheek).
const NAN_FILL = 0.96, NAN_BROW = 1.0;
// Round 13 (measured on the bind mesh, see nancyLidFix): her left iris was 6.24 vs right 6.00 → per-eye scale for equal irises (~6.1)
const NAN_EYE_SCALE = { L: 0.86, R: 0.895 };
// Linear colors: lid skin (sRGB .50/.38/.37), lash line (sRGB .24/.18/.20), cheek hue normalized to luminance 1 (sRGB .78/.60/.59)
const NAN_LID_TONE = [0.214, 0.120, 0.113], NAN_LASH_TONE = [0.047, 0.027, 0.033], NAN_CHEEK_N = [1.543, 0.856, 0.826];
const NAN_LID_AT_REST = 0.7, NAN_UE_REF = 0.36, NAN_UE_GAIN = 2.0, NAN_UE_HUE = 0.4;
const NAN_MAT = new WeakMap();
const NAN_BEHIND = 0.0035, NAN_FRONT_MAX = 0.008;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const interp1 = (x, xs, ys, l, r) => {
  const n = xs.length;
  if (x < xs[0]) return l != null ? l : ys[0];
  if (x > xs[n - 1]) return r != null ? r : ys[n - 1];
  let a = 0, b = n - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (xs[m] <= x) a = m; else b = m; }
  const t = xs[b] > xs[a] ? (x - xs[a]) / (xs[b] - xs[a]) : 0;
  return ys[a] + clamp(t, 0, 1) * (ys[b] - ys[a]);
};
// Per eye, in 0.6 mm columns along z: the upper / lower edge of the eye hole (face-mesh boundary verts in front of the eyeball),
//   where they end up at blink 1, and how far the upper edge still is above the lower one.
function nancyLidBins(fp, D, B, c) {
  const BIN = 0.0006, OVER = 0.0004;
  const sel = B.filter(i => Math.abs(fp.getY(i) - c.y) < 0.0075 && Math.abs(fp.getZ(i) - c.z) < 0.0105 && fp.getX(i) > c.x + 0.004);
  if (sel.length < 8) return null;
  let z0 = Infinity, z1 = -Infinity;
  for (const i of sel) { const z = fp.getZ(i); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const nb = Math.ceil((z1 - z0) / BIN) + 1, zc = [], need = [], dxn = [], yU = [], yL = [], ok = [];
  for (let b = 0; b < nb; b++) {
    const z = z0 + b * BIN; zc.push(z);
    const s = sel.filter(i => Math.abs(fp.getZ(i) - z) < BIN * 0.75);
    let lo = Infinity, hi = -Infinity;
    for (const i of s) { const y = fp.getY(i); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const mid = (lo + hi) / 2;
    let u = -1, uy = Infinity, uyr = Infinity, l = -1, ly = -Infinity, lyr = -Infinity;
    for (const i of s) {
      const y = fp.getY(i), ym = y + D.getY(i);
      if (y > mid) { if (ym < uy) { uy = ym; u = i; } uyr = Math.min(uyr, y); }
      else { if (ym > ly) { ly = ym; l = i; } lyr = Math.max(lyr, y); }
    }
    const good = s.length >= 2 && u >= 0 && l >= 0;
    ok.push(good);
    need.push(good ? Math.max(0, uy - ly + OVER) : 0); yU.push(good ? uyr : 0); yL.push(good ? lyr : 0);
    dxn.push(good ? Math.max(0, fp.getX(l) + D.getX(l) + 0.0003 - (fp.getX(u) + D.getX(u))) : 0);
  }
  const okZ = zc.filter((_, i) => ok[i]);
  if (okZ.length < 3) return null;
  const fill = a => { const ys = a.filter((_, i) => ok[i]); return a.map((x, i) => ok[i] ? x : interp1(zc[i], okZ, ys)); };
  const pad = a => a.map((_, i) => { let s2 = 0; const K = [1, 2, 3, 2, 1]; for (let k = -2; k <= 2; k++) s2 += K[k + 2] * a[clamp(i + k, 0, a.length - 1)]; return s2 / 9; });
  const needF = fill(need), needS = pad(needF);
  return { c, z0, z1, zc, need: needS.map((x, i) => Math.max(x, needF[i] * 0.85)), dxn: pad(fill(dxn)), yU: fill(yU), yL: fill(yL) };
}
// Nancy's blink morphs don't meet: at blinkL 1 her left eye still has a ~2 mm wedge open on the outer half, the right a thin slit,
//   and with the eyeball hidden you look straight through the hole (pale background). Extend each blink morph so the upper edge
//   reaches 0.4 mm past the lower edge (fading out over the 5.5 mm of lid above it), and build the shading weights for the lid margin
//   (aNanLid: left weight, right weight, lash-line edge) and the under-eye lift (aNanUnderEye). Geometry is shared by clones: once.
function nancyLidFix(face, lid, eyes) {
  const g = face.geometry, fp = g.attributes.position, MP = g.morphAttributes && g.morphAttributes.position;
  if (g.userData.nanLid) return g.userData.nanLid;
  if (!MP || !g.morphTargetsRelative || !g.index || lid.l == null || lid.r == null) return null;
  const idx = g.index.array, N = fp.count, E = new Map();
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = idx[t + k], b = idx[t + (k + 1) % 3], key = a < b ? a * N + b : b * N + a;
    E.set(key, (E.get(key) || 0) + 1);
  }
  const isB = new Uint8Array(N);
  for (const [key, cnt] of E) if (cnt === 1) { isB[Math.floor(key / N)] = 1; isB[key % N] = 1; }
  const B = []; for (let i = 0; i < N; i++) if (isB[i]) B.push(i);
  const lidA = new Float32Array(N * 3), ueA = new Float32Array(N), info = { eyes: [], summary: {} };
  for (const { c, side } of eyes) {
    const D = MP[side === 'L' ? lid.l : lid.r];
    const bins = D && nancyLidBins(fp, D, B, c);
    if (!bins) { info.summary[side] = 'no edge'; continue; }
    const { z0, z1, zc } = bins;
    let moved = 0;
    for (let i = 0; i < N; i++) {
      const x = fp.getX(i), y = fp.getY(i), z = fp.getZ(i);
      if (x < c.x + 0.002) continue;
      const yu = interp1(z, zc, bins.yU), yl = interp1(z, zc, bins.yL), hu = y - yu, hl = yl - y;
      // morph extension
      if (Math.abs(y - c.y) < 0.012) {
        const w = (1 - smooth(0, 0.0055, hu)) * smooth(-0.0012, -0.0002, hu) * smooth(z0 - 0.002, z0 + 0.0005, z) * (1 - smooth(z1 - 0.0005, z1 + 0.002, z));
        const ny = interp1(z, zc, bins.need, 0, 0) * w, nx = interp1(z, zc, bins.dxn, 0, 0) * w;
        if (ny > 1e-6 || nx > 1e-6) { D.setXY(i, D.getX(i) + nx, D.getY(i) - ny); moved++; }
      }
      // shading weights
      if (Math.abs(z - c.z) < 0.016) {
        const sideW = smooth(z0 - 0.003, z0 + 0.0005, z) * (1 - smooth(z1 - 0.0005, z1 + 0.003, z));
        const up = smooth(-0.0008, -0.0002, hu) * (1 - smooth(0.0028, 0.0042, hu));
        const lo = smooth(-0.0008, -0.0002, hl) * (1 - smooth(0.0012, 0.002, hl)) * 0.8;
        const w = Math.max(up, lo) * sideW;
        if (w > 0) {
          const o = i * 3 + (side === 'L' ? 0 : 1);
          lidA[o] = Math.max(lidA[o], w);
          const edge = Math.max(hu > -0.001 ? 1 - smooth(0, 0.0016, hu) : 0, hl > -0.001 ? (1 - smooth(0, 0.0008, hl)) * 0.6 : 0);
          lidA[i * 3 + 2] = Math.max(lidA[i * 3 + 2], edge);
        }
        const side2 = smooth(z0 - 0.005, z0 + 0.001, z) * (1 - smooth(z1 - 0.001, z1 + 0.005, z));
        ueA[i] = Math.max(ueA[i], smooth(0.0004, 0.0018, hl) * (1 - smooth(0.008, 0.0135, hl)) * side2);
      }
    }
    D.needsUpdate = true;
    const maxNeed = Math.max(...bins.need);
    info.summary[side] = { moved, maxGapMm: +(maxNeed * 1000).toFixed(2) };
    info.eyes.push({ side, c: c.clone(), z0, z1, top: Math.max(...bins.yU), bot: Math.min(...bins.yL) });
  }
  g.setAttribute('aNanLid', new THREE.BufferAttribute(lidA, 3));
  g.setAttribute('aNanUnderEye', new THREE.BufferAttribute(ueA, 1));
  g.userData.nanLid = info;
  g.dispose();   // morph texture / buffers may already be on the GPU (clone rendered before makeFace): rebuild them
  return info;
}
// Dark-skin disc behind each eye hole (head-skinned like the sockets, behind the eyeball's front): with the eyeball hidden at the
//   blink peak, or in the eye corners the shrunk eyeball no longer fills, you see shadowed skin instead of the background.
function nancyBackstops(model, info) {
  let sock = null;
  model.traverse(o => { if (!sock && o.isSkinnedMesh && /eyesocket/i.test(o.name)) sock = o; });
  if (!sock || sock.userData.nanBackstops) return;
  sock.userData.nanBackstops = true;
  const si = sock.geometry.attributes.skinIndex, sw = sock.geometry.attributes.skinWeight;
  if (!si || !sw) return;
  const mat = new THREE.MeshStandardMaterial({ color: 0x54403b, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  for (const e of info.eyes) {
    const n = 32, x = e.c.x - 0.0025 + 0.0028, yc = (e.top + e.bot) / 2, zc = (e.z0 + e.z1) / 2;
    const ry = (e.top - e.bot) / 2 + 0.0012, rz = (e.z1 - e.z0) / 2 + 0.0012;
    const pos = [x, yc, zc], ix = [], sIdx = [], sWt = [];
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; pos.push(x, yc + ry * Math.sin(a), zc + rz * Math.cos(a)); ix.push(0, 1 + k, 1 + (k + 1) % n); }
    for (let k = 0; k <= n; k++) { sIdx.push(si.getX(0), si.getY(0), si.getZ(0), si.getW(0)); sWt.push(sw.getX(0), sw.getY(0), sw.getZ(0), sw.getW(0)); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, j) => j % 3 === 0 ? 1 : 0), 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sWt, 4));
    g.setIndex(ix);
    const m = new THREE.SkinnedMesh(g, mat);
    m.name = 'nancy_lid_backstop_' + e.side;
    m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false;
    m.position.copy(sock.position); m.quaternion.copy(sock.quaternion); m.scale.copy(sock.scale);
    sock.parent.add(m);
    m.bind(sock.skeleton, sock.bindMatrix);
    m.bindMode = sock.bindMode;
  }
}
function nancyFaceFix(model, lids) {
  const out = { hair: 0, fill: 0, skipped: null, lid: null };
  // meshes / uniforms stay out of JSON debug dumps
  Object.defineProperty(out, 'eyeballs', { value: [], enumerable: false });
  Object.defineProperty(out, 'lidU', { value: null, enumerable: false, writable: true });
  model.traverse(o => { if (o.isMesh && /eyeball/i.test(o.name)) out.eyeballs.push(o); });
  const face = lids[0] && lids[0].m;
  const fg = face && face.geometry, fp = fg && fg.attributes.position, fn = fg && fg.attributes.normal;
  if (!fp || !fn) { out.skipped = 'no face mesh'; return out; }
  const eyeC = [], eyeM = [];
  model.traverse(o => { if (o.isMesh && /eyeball/i.test(o.name)) { if (!o.geometry.userData.nanEyeShrink) o.geometry.computeBoundingBox(); eyeM.push(o); eyeC.push(o.geometry.userData.nanEyeC ? new THREE.Vector3().fromArray(o.geometry.userData.nanEyeC) : o.geometry.boundingBox.getCenter(new THREE.Vector3())); } });
  if (eyeC.length !== 2) { out.skipped = 'eyeballs ' + eyeC.length; return out; }
  // which eyeball is her left (blinkL): by name, else the one on -z (bind frame: +x forward, +y up → her left is -z)
  const sideOf = i => /_l$|left/i.test(eyeM[i].name) ? 'L' : /_r$|right/i.test(eyeM[i].name) ? 'R' : (eyeC[i].z < eyeC[1 - i].z ? 'L' : 'R');
  eyeM.forEach((o, ei) => {
    const g = o.geometry, p = g.attributes.position;
    if (g.userData.nanEyeShrink || !p) return;
    const c = eyeC[ei], k = NAN_EYE_SCALE[sideOf(ei)];
    g.userData.nanEyeC = c.toArray();
    for (let i = 0; i < p.count; i++) {
      p.setXYZ(i,
        c.x + (p.getX(i) - c.x) * k - 0.0025,
        c.y + (p.getY(i) - c.y) * k,
        c.z + (p.getZ(i) - c.z) * k);
    }
    g.userData.nanEyeShrink = true;
    p.needsUpdate = true;
    g.computeBoundingSphere();
  });
  const mid = eyeC[0].clone().add(eyeC[1]).multiplyScalar(0.5);
  const fwd = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < fp.count; i++) { v.fromBufferAttribute(fp, i); if (v.distanceTo(mid) < 0.03) fwd.add(n.fromBufferAttribute(fn, i)); }
  fwd.normalize(); out.fwd = fwd.toArray().map(x => +x.toFixed(2));
  if (!(fwd.x > 0.7)) { out.skipped = 'face not +x forward'; return out; }   // band offsets below are in this asset's bind frame
  const lidInfo = nancyLidFix(face, lids[0], eyeC.map((c, i) => ({ c, side: sideOf(i) })));
  out.lid = lidInfo ? lidInfo.summary : 'skipped';
  if (lidInfo) nancyBackstops(model, lidInfo);
  // Index the outermost skin depth on a 1.5 mm (y,z) grid for hair clearance.
  const G = 0.0015, grid = new Map(), key = (a, b) => a + ',' + b;
  for (let i = 0; i < fp.count; i++) { v.fromBufferAttribute(fp, i); if (v.x < mid.x - 0.01) continue; const k = key(Math.round(v.y / G), Math.round(v.z / G)); const c = grid.get(k); if (c == null || v.x > c) grid.set(k, v.x); }
  const skinX = (y, z) => { let m = -Infinity; const cy = Math.round(y / G), cz = Math.round(z / G); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const c = grid.get(key(cy + a, cz + b)); if (c != null && c > m) m = c; } return m; };
  model.traverse(o => {
    if (!o.isMesh || o === face || /eyeball|eyesocket|mouth|teeth/i.test(o.name)) return;
    if (!!o.isSkinnedMesh !== !!face.isSkinnedMesh || (o.bindMatrix && face.bindMatrix && !o.bindMatrix.equals(face.bindMatrix)) || !o.matrix.equals(face.matrix)) return;
    const g = o.geometry, p = g && g.attributes.position; if (!p) return;
    if (g.userData.nanBrowFix != null) { out.hair += g.userData.nanBrowFix; return; }   // geometry is shared by clones: once
    let k = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (x < mid.x || y < mid.y + 0.008 || y > mid.y + 0.07 || Math.abs(z - mid.z) > 0.05) continue;
      const sx = skinX(y, z); if (!isFinite(sx)) continue;
      if (x > sx - NAN_BEHIND && x < sx + NAN_FRONT_MAX) { p.setX(i, sx - NAN_BEHIND); k++; }
    }
    g.userData.nanBrowFix = k;
    if (k) { p.needsUpdate = true; g.computeBoundingSphere(); }
    out.hair += k;
  });
  // Compute shading weights once on the geometry shared by Nancy's clones.
  if (!fg.attributes.aFill) {
    const normalWeights = new Float32Array(fp.count);
    for (let i = 0; i < fp.count; i++) {
      v.fromBufferAttribute(fp, i);
      const front = smooth(-0.020, -0.008, v.x - mid.x);
      if (front === 0) continue;
      let eye = 0;
      for (const c of eyeC) {
        const dy = v.y - c.y;
        const d = Math.hypot(dy / (dy < 0 ? 0.020 : 0.010), (v.z - c.z) / 0.018);
        eye = Math.max(eye, 1 - smooth(0.55, 1, d));
      }
      const dy = v.y - mid.y, dz = Math.abs(v.z - mid.z);
      const brow = smooth(0.004, 0.017, dy)
        * (1 - smooth(0.064, 0.090, dy))
        * (1 - smooth(0.042, 0.066, dz));
      normalWeights[i] = front * Math.max(NAN_FILL * eye, NAN_BROW * brow);
    }
    fg.setAttribute('aFill', new THREE.BufferAttribute(normalWeights, 1));
  }
  if (!fg.attributes.aNanLid) fg.setAttribute('aNanLid', new THREE.BufferAttribute(new Float32Array(fp.count * 3), 3));
  if (!fg.attributes.aNanUnderEye) fg.setAttribute('aNanUnderEye', new THREE.BufferAttribute(new Float32Array(fp.count), 1));
  const wa = fg.attributes.aFill.array; for (let i = 0; i < wa.length; i++) if (wa[i] > 0.01) out.fill++;
  let mat = face.material;
  if (mat && !Array.isArray(mat)) {
    // one material per Nancy face: the lid recolor uniform follows this face's blink (clones would share it otherwise)
    let base = NAN_MAT.get(mat);
    if (base) { mat = mat.clone(); face.material = mat; }
    else base = { prev: mat.onBeforeCompile, prevKey: mat.customProgramCacheKey && mat.customProgramCacheKey.bind(mat) };
    NAN_MAT.set(mat, base);
    mat.userData.nanFill = true;
    const fw = fwd.clone(), U = { value: new THREE.Vector2() }, m = mat;
    out.lidU = U;
    const v3 = a => `vec3(${a.map(x => x.toFixed(4)).join(', ')})`;
    mat.onBeforeCompile = (sh, r) => {
      if (base.prev) base.prev.call(m, sh, r);
      sh.uniforms.uNanFwd = { value: fw };
      sh.uniforms.uNanBlink = U;
      sh.vertexShader = `attribute float aFill;
attribute float aNanUnderEye;
attribute vec3 aNanLid;
uniform vec3 uNanFwd;
varying float vNanUnderEye;
varying vec3 vNanLid;
` + sh.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  objectNormal = normalize(mix(objectNormal, uNanFwd, aFill));
  vNanUnderEye = aNanUnderEye;
  vNanLid = aNanLid;`);
      // after the albedo map (linear): 1) lid margin: non-skin texels (baked sclera / blue-grey streaks stretched over the lid) → lid skin,
      //   darkening to a lash line at the margin; partly at rest, fully while the lid closes. 2) under-eye: lift luminance toward the
      //   cheek (multiplicative, capped, so no grey / white) and pull the purple-red hue toward the cheek's skin hue.
      sh.fragmentShader = `uniform vec2 uNanBlink;
varying float vNanUnderEye;
varying vec3 vNanLid;
` + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec3 nc = diffuseColor.rgb;
    float nonSkin = 1.0 - smoothstep(0.22, 0.40, (nc.r - nc.b) / max(nc.r, 1e-3));
    float lidW = vNanLid.x * mix(${NAN_LID_AT_REST.toFixed(2)}, 1.0, uNanBlink.x) + vNanLid.y * mix(${NAN_LID_AT_REST.toFixed(2)}, 1.0, uNanBlink.y);
    nc = mix(nc, mix(${v3(NAN_LID_TONE)}, ${v3(NAN_LASH_TONE)}, clamp(vNanLid.z, 0.0, 1.0)), clamp(lidW, 0.0, 1.0) * nonSkin);
    float nl = dot(nc, vec3(0.2126, 0.7152, 0.0722));
    nc *= 1.0 + (clamp(${NAN_UE_REF.toFixed(3)} / max(nl, 1e-3), 1.0, ${NAN_UE_GAIN.toFixed(2)}) - 1.0) * vNanUnderEye;
    nl = dot(nc, vec3(0.2126, 0.7152, 0.0722));
    nc = mix(nc, nl * ${v3(NAN_CHEEK_N)}, ${NAN_UE_HUE.toFixed(2)} * vNanUnderEye);
    diffuseColor.rgb = nc;
  }`);
    };
    mat.customProgramCacheKey = () => (base.prevKey ? base.prevKey() : '') + '|nancyFaceFill13';
    mat.needsUpdate = true;
  }
  return out;
}

// ---------------------------------------------------------------- batch1：程序化眼皮（CC 下载路人 npc_alina / npc_woman / npc_husband）
// 这三个模型没有 blinkL / blinkR 形态键、没有眼皮骨，头部皮肤只有 630–720 个顶点，在顶点上做眼皮形态键会把眼眶拉破。
//   办法：每只眼前放一片贴着眼球的球壳（半径 = 眼球 + 角膜最大半径 × LID_R），挂在眼骨的父骨上（跟头走、不跟眼珠转）；
//   材质直接用头部皮肤材质、球壳所有 UV 指到上眼皮那块皮肤 → 颜色 / 光照和脸一致。
//   睁眼时隐藏；眨眼时球壳下缘从上眼皮缘（水平线上约 25°）扫到下眼皮缘（水平线下约 18°），上半截转进眼窝被皮肤挡住。
//   init 时建一次，每帧只改一个四元数。量不准（两眼中心重合 / 半径离谱）就放弃（返回 null = 跟以前一样不眨），不硬凑。
//   返回 [{ side: 'L' | 'R', cap, set(v 0..1) }]
const LID_EDGE_OPEN = 0.36 * Math.PI, LID_EDGE_SHUT = 0.60 * Math.PI, LID_W = 0.8 * Math.PI, LID_R = 1.06;
function makeLidCaps(model, eyes, fwdW) {
  model.updateMatrixWorld(true);
  const cc = eyes.filter(e => CC_EYE_RE.test(e.bone.name) && e.bone.parent);
  if (!cc.length) return null;
  const skinned = [], skins = [];
  model.traverse(o => {
    if (!o.isMesh || !o.geometry || /^__lidCap/.test(o.name)) return;
    if (o.isSkinnedMesh && o.skeleton) skinned.push(o);
    const m = Array.isArray(o.material) ? o.material[0] : o.material, nm = (m && m.name) || '';
    if (m && /skin/i.test(nm) && o.geometry.attributes.uv) skins.push({ o, m, head: /head/i.test(nm) });
  });
  const heads = skins.filter(s => s.head), cands = heads.length ? heads : skins;
  if (!cands.length) return null;
  const P = new THREE.Vector3();
  const comp = (a, k, j) => (j === 0 ? a.getX(k) : j === 1 ? a.getY(k) : j === 2 ? a.getZ(k) : a.getW(k));   // r160 BufferAttribute 没有 getComponent
  const worldPos = (m, i, out) => {
    if (m.isSkinnedMesh) m.getVertexPosition(i, out); else out.fromBufferAttribute(m.geometry.attributes.position, i);
    return out.applyMatrix4(m.matrixWorld);
  };
  // 每只眼：权重在这根眼骨上的顶点（眼球 / 角膜 / 泪膜）的包围盒中心和最大半径
  const meas = [];
  for (const e of cc) {
    const box = new THREE.Box3(), pts = [];
    for (const m of skinned) {
      const bi = m.skeleton.bones.indexOf(e.bone); if (bi < 0) continue;
      const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight; if (!si || !sw) continue;
      for (let k = 0; k < si.count; k++) {
        let w = 0; for (let j = 0; j < 4; j++) if (comp(si, k, j) === bi) w += comp(sw, k, j);
        if (w < 0.5) continue;
        const p = worldPos(m, k, new THREE.Vector3()); pts.push(p); box.expandByPoint(p);
      }
    }
    if (!pts.length) continue;
    const c = box.getCenter(new THREE.Vector3());
    let r = 0; for (const p of pts) r = Math.max(r, p.distanceTo(c));
    if (r > 0) meas.push({ e, c, r, side: e.bone.name.match(CC_EYE_RE)[1].toUpperCase() });
  }
  if (!meas.length) return null;
  if (meas.length === 2) {
    const ipd = meas[0].c.distanceTo(meas[1].c);
    if (!(ipd > 1e-5) || meas.some(x => x.r > ipd * 0.45)) { console.warn('face-life lid caps: eye measure off', ipd, meas.map(x => x.r)); return null; }
  }
  // 头的右 / 上 / 前（世界）：两眼连线 × 头朝前
  const ax = meas.length === 2 ? meas[0].c.clone().sub(meas[1].c) : new THREE.Vector3(1, 0, 0).applyQuaternion(model.getWorldQuaternion(new THREE.Quaternion()));
  const up = new THREE.Vector3().crossVectors(fwdW, ax);
  if (!(up.lengthSq() > 1e-12)) return null;
  up.normalize(); if (up.y < 0) up.negate();
  const fz = fwdW.clone().addScaledVector(up, -fwdW.dot(up)).normalize();
  const rx = new THREE.Vector3().crossVectors(up, fz).normalize();
  const qW = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(rx, up, fz));
  const out = [];
  for (const E of meas) {
    const { e, c, r } = E;
    // 上眼皮那块皮肤的 UV：眼球中心上方 0.5–1.5 r、左右 0.9 r 以内、在眼球前半边的皮肤顶点取平均（取命中最多的那个网格，避免跨贴图平均）；
    //   一个都没有就取离“上眼皮点”最近的顶点
    const lidPt = c.clone().addScaledVector(up, r).addScaledVector(fz, 0.8 * r);
    let best = null, bestD = Infinity, bestS = null, top = null;
    for (const s of cands) {
      const g = s.o.geometry, uv = g.attributes.uv, cnt = g.attributes.position.count;
      const acc = { s, u: 0, v: 0, n: 0 };
      for (let k = 0; k < cnt; k++) {
        worldPos(s.o, k, P);
        const dx = P.x - c.x, dy = P.y - c.y, dz = P.z - c.z;
        const y = dx * up.x + dy * up.y + dz * up.z, z = dx * fz.x + dy * fz.y + dz * fz.z, x = dx * rx.x + dy * rx.y + dz * rx.z;
        if (y > 0.5 * r && y < 1.5 * r && Math.abs(x) < 0.9 * r && z > 0) { acc.u += uv.getX(k); acc.v += uv.getY(k); acc.n++; }
        const d = P.distanceToSquared(lidPt); if (d < bestD) { bestD = d; best = k; bestS = s; }
      }
      if (acc.n && (!top || acc.n > top.n)) top = acc;
    }
    let src, U, V;
    if (top) { src = top.s; U = top.u / top.n; V = top.v / top.n; }
    else if (bestS) { src = bestS; U = bestS.o.geometry.attributes.uv.getX(best); V = bestS.o.geometry.attributes.uv.getY(best); }
    else continue;
    const parent = e.bone.parent;
    parent.updateWorldMatrix(true, false);
    const ps = Math.abs(parent.getWorldScale(new THREE.Vector3()).x) || 1;
    const geo = new THREE.SphereGeometry(r * LID_R / ps, 20, 10, Math.PI / 2 - LID_W / 2, LID_W, 0, LID_EDGE_SHUT);
    const ua = geo.attributes.uv; for (let k = 0; k < ua.count; k++) ua.setXY(k, U, V);
    const cap = new THREE.Mesh(geo, src.m);
    cap.name = '__lidCap_' + E.side; cap.visible = false; cap.castShadow = false; cap.receiveShadow = true; cap.raycast = () => {};
    cap.position.copy(parent.worldToLocal(c.clone()));
    const qb = parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(qW);
    cap.quaternion.copy(qb);
    parent.add(cap);
    // 眼骨不在眼球中心（偏开超过 0.35 r）：转眼骨会把眼球甩出眼眶 → 这只眼不做视线（眨眼照旧）
    if (e.bone.getWorldPosition(new THREE.Vector3()).distanceTo(c) > 0.35 * r) e.noGaze = true;
    const X = new THREE.Vector3(1, 0, 0), qa = new THREE.Quaternion();
    let last = -1;
    out.push({ side: E.side, cap, set(v) {
      v = Math.min(1, Math.max(0, v || 0));
      if (Math.abs(v - last) < 1e-3) return;
      last = v;
      cap.visible = v > 0.03;
      if (cap.visible) cap.quaternion.copy(qb).multiply(qa.setFromAxisAngle(X, -(1 - v) * (LID_EDGE_SHUT - LID_EDGE_OPEN)));
    } });
  }
  return out.length ? out : null;
}
