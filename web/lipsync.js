// web/lipsync.js — 按字幕文字驱动口型（没有配音，只有字幕：一个汉字一个音节，标点处闭嘴停顿）
//   模型要有 tools/blender/rpm_mouth.py 加的三个形态键：jawOpen / mouthWide / mouthRound
//   makeMouth(model) → null（模型没有口型）或 { speak(text, sec), stop(), update(dt), get active }
//   没有拼音表：每个字按字码固定挑一个口型（a / e / i / o / u），同一个字每次说都一样，不会每帧乱抖
//   batch2：没有 jawOpen 形态键、但有 CC_Base_JawRoot 骨的模型（CC 下载路人 npc_alina / npc_woman / npc_husband）→ 下巴骨开合 fallback：
//   只用 jaw 通道（wide / round 没有对应骨），最大 JAW_MAX 弧度（保守），stop() 立即回正到当前基准姿态
const VIS = {
  a: { jaw: 0.6, wide: 0.12, round: 0.0 },
  e: { jaw: 0.38, wide: 0.62, round: 0.0 },
  i: { jaw: 0.2, wide: 0.85, round: 0.0 },
  o: { jaw: 0.42, wide: 0.0, round: 0.75 },
  u: { jaw: 0.16, wide: 0.0, round: 0.95 },
};
const PICK = ['a', 'a', 'a', 'e', 'e', 'e', 'i', 'i', 'o', 'o', 'u'];   // 普通话里 a / e 类的韵母最多
const PAUSE = { '，': 0.2, ',': 0.2, '、': 0.14, '；': 0.24, '：': 0.2, '。': 0.34, '.': 0.3, '！': 0.32, '!': 0.3, '？': 0.32, '?': 0.3, '…': 0.4, '—': 0.22 };
const hash = c => { let h = Math.imul(c.codePointAt(0), 2654435761) >>> 0; return (h ^ (h >>> 13)) >>> 0; };   // >>> 0：异或以后是有符号数，取模会出负数、取不到口型

function plan(text, sec) {
  const chars = [...(text || '')], seq = [];
  let i = 0;
  while (i < chars.length) {
    const c = chars[i];
    if (/[\u3400-\u9fff]/.test(c)) { seq.push({ kind: 'syl', c, emph: 1 }); i++; continue; }
    if (/[A-Za-z0-9]/.test(c)) {   // 英文词 / 数字：按元音组数音节
      let w = ''; while (i < chars.length && /[A-Za-z0-9]/.test(chars[i])) w += chars[i++];
      const n = Math.max(1, (w.match(/[aeiouy]+/gi) || []).length + (/\d/.test(w) ? w.length - 1 : 0));
      for (let k = 0; k < n; k++) seq.push({ kind: 'syl', c: w[k % w.length], emph: 1 });
      continue;
    }
    if (PAUSE[c] != null) { seq.push({ kind: 'pause', t: PAUSE[c] }); if (/[！!]/.test(c)) for (let k = seq.length - 2, n = 0; k >= 0 && n < 3; k--) if (seq[k].kind === 'syl') { seq[k].emph = 1.25; n++; } }
    i++;
  }
  while (seq.length && seq[seq.length - 1].kind === 'pause') seq.pop();
  const syl = seq.filter(s => s.kind === 'syl').length;
  if (!syl) return [];
  // 说话的时长：字幕停留时间里扣掉结尾 0.4 s（levelkit 的 lineDur 留的空）；每个音节 0.11–0.24 s
  const speak = Math.max(0.3, sec - 0.45), pauses = seq.reduce((s, x) => s + (x.kind === 'pause' ? x.t : 0), 0);
  const u = Math.min(0.24, Math.max(0.11, (speak - pauses) / syl));
  let t = 0; const out = [];
  for (const s of seq) {
    if (s.kind === 'pause') { t += s.t; continue; }
    const h = hash(s.c), v = VIS[PICK[h % PICK.length]];
    out.push({ t0: t, t1: t + u, v, emph: s.emph * (0.85 + ((h >>> 8) % 100) / 100 * 0.3), close: ((h >>> 16) % 4) === 0 });   // 四分之一的音节开头先闭一下嘴（b / p / m）
    t += u;
  }
  return out;
}

// batch2：下巴骨 fallback
const JAW_BONE_RE = /^CC_Base_JawRoot/;
const JAW_MAX = 0.17;   // 弧度（约 10°）：jaw 通道 1.0 时的开合；日常音节 jaw 0.2–0.6 → 2–6°，不会张成大嘴
function makeJawBone(model) {
  let jaw = null;
  model.traverse(o => { if (!jaw && o.isBone && JAW_BONE_RE.test(o.name)) jaw = o; });
  if (!jaw || !jaw.parent) return null;
  const tip = jaw.children.find(c => /Teeth02/i.test(c.name)) || jaw.children.find(c => c.isBone);   // 下牙：下巴往前的方向
  if (!tip) return null;
  const V = jaw.position.constructor, Q = jaw.quaternion.constructor;   // 不另外 import three，用骨骼自带的类
  model.updateMatrixWorld(true);
  const up = new V(0, 1, 0).applyQuaternion(model.getWorldQuaternion(new Q()));
  const fwd = tip.getWorldPosition(new V()).sub(jaw.getWorldPosition(new V()));
  fwd.addScaledVector(up, -fwd.dot(up));
  if (fwd.lengthSq() < 1e-12) return null;
  // 铰链轴 = up × fwd（左右方向）：绕它转正角，下巴尖往下走；轴存在父骨空间里，头怎么转都跟着
  const axis = new V().crossVectors(up, fwd.normalize());
  if (axis.lengthSq() < 1e-8) return null;
  axis.normalize().applyQuaternion(jaw.parent.getWorldQuaternion(new Q()).invert()).normalize();
  const base = jaw.quaternion.clone(), last = jaw.quaternion.clone(), dq = new Q();
  let wrote = false;
  return {
    bone: jaw,
    write(v) {
      // 上一帧以后有人（动捕 / 重定向）改过这根骨 → 以它为新基准；没人动就用原来的静止姿态，不会累积漂移
      if (!wrote || !jaw.quaternion.equals(last)) base.copy(jaw.quaternion);
      const a = Math.max(0, Math.min(1, v)) * JAW_MAX;
      if (a < 1e-4) jaw.quaternion.copy(base); else jaw.quaternion.copy(dq.setFromAxisAngle(axis, a)).multiply(base);
      last.copy(jaw.quaternion); wrote = true;
    },
    reset() { if (wrote && jaw.quaternion.equals(last)) jaw.quaternion.copy(base); last.copy(jaw.quaternion); },
  };
}

export function makeMouth(model) {
  const targets = [];
  model.traverse(o => {
    const d = o.isMesh && o.morphTargetDictionary;
    if (d && d.jawOpen != null) targets.push({ m: o, jaw: d.jawOpen, wide: d.mouthWide, round: d.mouthRound });
  });
  const jawB = targets.length ? null : makeJawBone(model);   // batch2：没形态键才走下巴骨
  if (!targets.length && !jawB) return null;
  let seq = [], t = 0, end = -1, amp = 1;
  let au = null;   // talk-gesture.js: { env(t) 0..1, voiced: [[t0, t1], …] } — audio envelope + voiced spans of this line
  const cur = { jaw: 0, wide: 0, round: 0 };
  const apply = () => {
    if (jawB) { jawB.write(cur.jaw); return; }
    for (const x of targets) {
      const inf = x.m.morphTargetInfluences;
      inf[x.jaw] = cur.jaw; if (x.wide != null) inf[x.wide] = cur.wide; if (x.round != null) inf[x.round] = cur.round;
    }
  };
  return {
    speak(text, sec, o = {}) { seq = plan(text, sec); t = 0; end = seq.length ? seq[seq.length - 1].t1 : -1; amp = o.amp ?? 1; au = null; },
    // audio for the line being spoken (null = back to text only). Visemes are re-timed so they only run inside voiced spans
    audio(a) {
      au = a && a.env ? a : null;
      if (!au || !seq.length) return;
      const V = (au.voiced || []).reduce((s, [a0, a1]) => s + (a1 - a0), 0);
      if (V > 0.2) { const k = V / seq[seq.length - 1].t1; for (const s of seq) { s.t0 *= k; s.t1 *= k; } end = Math.max(end, au.voiced[au.voiced.length - 1][1] + 0.1); }
    },
    stop() { seq = []; end = -1; if (jawB) { cur.jaw = cur.wide = cur.round = 0; jawB.reset(); } },   // batch2：下巴骨立即回正（远处路人不再 update，不能靠缓动收嘴）
    get mode() { return jawB ? 'bone' : 'morph'; },
    get active() { return t < end; },
    update(dt) {
      t += dt;
      let tj = 0, tw = 0, tr = 0;
      // with audio: viseme clock = voiced time so far (pauses freeze it), loudness gates the shape
      let vt = t, g = 1, envV = 0;
      if (au) {
        let acc = 0; vt = -1;
        for (const [a0, a1] of au.voiced || []) { if (t < a0) { vt = acc; break; } if (t <= a1) { vt = acc + (t - a0); break; } acc += a1 - a0; }
        if (vt < 0) vt = acc;
        envV = au.env(t); g = Math.min(1, Math.max(0, (envV - 0.06) / 0.22));
      }
      const tt = t; t = vt;
      if (t < end && (!au || g > 0)) {
        // 当前音节：张开（前 35%）→ 保持 → 收回一点；下一个音节提前一点开始准备（协同发音）
        let k = 0; while (k < seq.length - 1 && seq[k].t1 <= t) k++;
        const s = seq[k];
        if (t >= s.t0) {
          const f = (t - s.t0) / (s.t1 - s.t0);
          let env = f < 0.35 ? f / 0.35 : 1 - (f - 0.35) / 0.65 * 0.55;
          if (s.close && f < 0.16) env = 0;
          const e = env * s.emph * amp;
          tj = s.v.jaw * e; tw = s.v.wide * Math.min(1, e * 1.1); tr = s.v.round * Math.min(1, e * 1.1);
          const n = seq[k + 1];
          if (n && n.t0 - s.t1 < 0.02 && f > 0.7) { const b = (f - 0.7) / 0.3 * 0.4; tw += (n.v.wide - tw) * b * 0.5; tr += (n.v.round - tr) * b * 0.5; }
        }
        // audio: jaw = smoothed loudness (syllable rhythm) blended with the viseme; closed in pauses (g = 0)
        if (au) { tj = (0.5 * Math.min(1, envV * 0.8) + 0.5 * tj) * g * amp; tw *= g; tr *= g; }
      }
      t = tt;
      const r = Math.min(1, dt * 22);   // 跟得上 0.11 s 的音节，又不会一帧跳满
      cur.jaw += (Math.min(1, tj) - cur.jaw) * r; cur.wide += (Math.min(1, tw) - cur.wide) * r; cur.round += (Math.min(1, tr) - cur.round) * r;
      apply();
    },
  };
}
