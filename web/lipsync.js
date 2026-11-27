// web/lipsync.js — 按字幕文字驱动口型（没有配音，只有字幕：一个汉字一个音节，标点处闭嘴停顿）
//   模型要有 tools/blender/rpm_mouth.py 加的三个形态键：jawOpen / mouthWide / mouthRound
//   makeMouth(model) → null（模型没有口型）或 { speak(text, sec), stop(), update(dt), get active }
//   没有拼音表：每个字按字码固定挑一个口型（a / e / i / o / u），同一个字每次说都一样，不会每帧乱抖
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

export function makeMouth(model) {
  const targets = [];
  model.traverse(o => {
    const d = o.isMesh && o.morphTargetDictionary;
    if (d && d.jawOpen != null) targets.push({ m: o, jaw: d.jawOpen, wide: d.mouthWide, round: d.mouthRound });
  });
  if (!targets.length) return null;
  let seq = [], t = 0, end = -1, amp = 1;
  const cur = { jaw: 0, wide: 0, round: 0 };
  const apply = () => {
    for (const x of targets) {
      const inf = x.m.morphTargetInfluences;
      inf[x.jaw] = cur.jaw; if (x.wide != null) inf[x.wide] = cur.wide; if (x.round != null) inf[x.round] = cur.round;
    }
  };
  return {
    speak(text, sec, o = {}) { seq = plan(text, sec); t = 0; end = seq.length ? seq[seq.length - 1].t1 : -1; amp = o.amp ?? 1; },
    stop() { seq = []; end = -1; },
    get active() { return t < end; },
    update(dt) {
      t += dt;
      let tj = 0, tw = 0, tr = 0;
      if (t < end) {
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
      }
      const r = Math.min(1, dt * 22);   // 跟得上 0.11 s 的音节，又不会一帧跳满
      cur.jaw += (Math.min(1, tj) - cur.jaw) * r; cur.wide += (Math.min(1, tw) - cur.wide) * r; cur.round += (Math.min(1, tr) - cur.round) * r;
      apply();
    },
  };
}
