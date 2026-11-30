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
const EYE_RE = /(LeftEye|RightEye)$|^eye_[lr]$/i;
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
  const LID_MAX = RP ? 0.8 : 1;

  const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qd = new THREE.Quaternion(), _qr = new THREE.Quaternion();
  const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _f = new THREE.Vector3(), _ax = new THREE.Vector3();
  const st = {
    t: 0, next: rand(0.6, 3), b: null, dbl: false, blinks: 0, talkUntil: -1, last: -9,
    yaw: 0, pitch: 0, wantYaw: 0, wantPitch: 0, prevTgtYaw: null, prevTgtPitch: null,
    sacT: rand(0.3, 1.2), sacY: 0, sacP: 0, bigUntil: -1, coolT: 0, headYawPrev: null, lid: 0, inited: false,
  };
  const life = () => actor && actor.motion && actor.motion.life;
  const talking = () => st.t < st.talkUntil || (actor && actor.talkT > 0) || !!(life() && life().talking);

  function headFwd(out) {
    const L = life();
    if (L && L.headDir) return L.headDir(out);
    // 没有程序化层：模型朝 +z（Actor.face 的约定）
    model.getWorldQuaternion(_q); return out.set(0, 0, 1).applyQuaternion(_q);
  }
  function init() {
    st.inited = true;
    headFwd(_f);
    for (const e of eyes) {
      e.q0 = e.bone.quaternion.clone();
      e.bone.getWorldQuaternion(_q);
      e.fe = _f.clone().applyQuaternion(_q.invert()).normalize();   // 眼骨局部空间里的“往前看”
    }
  }
  function startBlink(dbl = Math.random() < 0.15, second = false, gap = 1.2) {
    // 两次眨眼之间至少隔 1.2 秒（连眨的第二下除外）：视线跳、头转、开口说话都会叫一次，叠在一起就眨个不停
    if (st.b || (!second && st.t - st.last < gap)) return false;
    st.b = { t: 0, dur: rand(0.12, 0.18) };
    st.dbl = dbl && !second; st.blinks++; st.last = st.t;
    return true;
  }
  function scheduleNext() {
    let gap = rand(2, 6);
    if (talking()) gap *= 0.6;
    st.next = st.t + gap;
  }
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
    talk(sec) { st.talkUntil = st.t + sec; if (Math.random() < 0.35) st.next = Math.min(st.next, st.t + rand(0.05, 0.4)); },
    blink() { startBlink(false); },
    get debug() { return { blinks: st.blinks, eyes: eyes.length, lids: lids.length, yaw: +st.yaw.toFixed(1), pitch: +st.pitch.toFixed(1), lid: +st.lid.toFixed(2), blinking: !!st.b }; },
    update(dt) {
      if (!dt || dt <= 0) return;
      dt = Math.min(dt, 0.1);
      st.t += dt;
      if (!st.inited) init();
      st.coolT -= dt;

      // ---- 眼睛看哪里
      if (eyes.length) {
        const tg = lookTarget();
        let wy = 0, wp = 0;
        if (tg) {
          wy = tg.yaw * (tg.has ? 1 : 0.35); wp = tg.pitch * (tg.has ? 1 : 0.35);
          // 视线目标一下子跳很远（换了说话的人、四处看换方向）：眨一下的机会大
          //   每 0.2 秒比一次（逐帧比的话目标在两个值之间抖也会算成“跳”）
          st.tgT = (st.tgT || 0) - dt;
          if (st.tgT <= 0) {
            st.tgT = 0.2;
            if (st.prevTgtYaw != null && Math.hypot(wrap(tg.tYaw - st.prevTgtYaw), tg.tPitch - st.prevTgtPitch) > 18 && st.coolT <= 0) {
              if (Math.random() < 0.4) startBlink(false, false, 1.8);
              st.coolT = 1.0;
            }
            st.prevTgtYaw = tg.tYaw; st.prevTgtPitch = tg.tPitch;
          }
        }
        // 视线小跳动：对话时在对方脸上小幅跳（1–2°），待机时偶尔大一点（6–12°，停 0.3–0.8 秒）
        st.sacT -= dt;
        if (st.sacT <= 0) {
          const conv = talking() || (tg && tg.has);
          if (!conv && Math.random() < 0.22) {
            st.sacY = rand(6, 12) * (Math.random() < 0.5 ? -1 : 1); st.sacP = rand(-6, 3); st.bigUntil = st.t + rand(0.3, 0.8);
            if (Math.random() < 0.2 && st.coolT <= 0) { startBlink(false, false, 1.8); st.coolT = 1.0; }
          } else { st.sacY = rand(-1, 1) * (conv ? 1.8 : 3); st.sacP = rand(-1, 1) * (conv ? 1.2 : 2); }
          st.sacT = conv ? rand(0.25, 0.9) : rand(0.5, 1.8);
        }
        if (st.bigUntil > 0 && st.t > st.bigUntil) { st.bigUntil = -1; st.sacY *= 0.15; st.sacP *= 0.15; }
        st.wantYaw = clamp(wy + st.sacY, -YAW_MAX, YAW_MAX);
        st.wantPitch = clamp(wp + st.sacP, -PITCH_DN, PITCH_UP);
        // 眼球转得快（跳视 30–50 ms 到位）
        const k = 1 - Math.exp(-dt * 38);
        st.yaw += (st.wantYaw - st.yaw) * k; st.pitch += (st.wantPitch - st.pitch) * k;
        // 头转得快：眨眼的机会大
        headFwd(_f);
        const hy = Math.atan2(_f.x, _f.z) / DEG;
        if (st.headYawPrev != null) {
          const rate = Math.abs(wrap(hy - st.headYawPrev)) / dt;
          if (rate > 140 && st.coolT <= 0 && Math.random() < dt * 3) { startBlink(false, false, 1.8); st.coolT = 1.0; }
        }
        st.headYawPrev = hy;
        // 世界里的视线方向：脸的朝向绕竖直轴转 yaw，再往上 / 下 pitch
        _d.copy(_f).applyAxisAngle(UP, st.yaw * DEG);
        _ax.crossVectors(_d, UP); if (_ax.lengthSq() > 1e-6) { _ax.normalize(); _d.applyAxisAngle(_ax, st.pitch * DEG); }
        _d.normalize();
        for (const e of eyes) {
          const b = e.bone, p = b.parent;
          if (!p) continue;
          p.getWorldQuaternion(_qp);
          _qr.copy(_qp).multiply(e.q0);                 // 眼睛不动时（相对头）的世界朝向
          _v.copy(e.fe).applyQuaternion(_qr);          // 那时它看的方向
          _qd.setFromUnitVectors(_v, _d);
          _q.copy(_qd).multiply(_qr);
          b.quaternion.copy(_qp.invert().multiply(_q));
        }
      }

      // ---- 眨眼
      if (!st.b && st.t >= st.next) { if (st.second) { st.second = false; startBlink(false, true); } else startBlink(); scheduleNext(); }
      let v = 0;
      if (st.b) {
        const b = st.b, t0 = b.t; b.t += dt;
        const c = b.dur * 0.4, x = b.t;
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
      const lidT = eyes.length ? clamp(-st.pitch / PITCH_DN, 0, 1) * 0.28 : 0;
      st.lid += (lidT - st.lid) * (1 - Math.exp(-dt * 12));
      const val = Math.max(v, st.lid) * LID_MAX;
      for (const x of lids) {
        const inf = x.m.morphTargetInfluences;
        if (x.l != null) inf[x.l] = val; if (x.r != null) inf[x.r] = val; if (x.b != null) inf[x.b] = val;
      }
    },
  };
}
