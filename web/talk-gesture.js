// web/talk-gesture.js — audio-driven talking body: gestures, nods, sway, breathing, jaw envelope, gaze/blink plan.
//   analyseSamples(Float32Array, sr) / analyseBuffer(AudioBuffer) / analyseUrl(url) → analysis
//     RMS level @100 Hz (0..1, relative to the line's loud frames), mouth envelope, phrases (silence gaps),
//     stress peaks inside phrases (level prominence + onset), per-phrase energy, f0 (autocorrelation) and end rise.
//   planTalk(analysis, text) → plan: per-phrase gesture kind, strokes (apex 40–70 ms BEFORE the acoustic peak),
//     per-hand keyframes (rest → preparation in the preceding pause → stroke(s) → hold → retraction to rest in pauses),
//     nods on stress, question tilt, shrug, gaze averts (thinking pauses, brief pre-stress avert), blink times.
//   makeTalkGesture(model, actor, o) → player { start(analysis, text, so), stop(), update(dt), level(t), active, plan, debug }
//     procedural two-bone arm IK in chest space (pose-independent: local axes come from the bind skeleton),
//     springs on top of minimum-jerk arcs, finger curl, additive spine / neck / head / shoulder rotations.
//     o.rest: 'anim' (game: hands at rest blend back to the animation) | 'ik' (stage: IK owns the arms all the time)
//     o.reset: restore bind-pose locals every frame (stage without an animation mixer)
//     o.headLook: turn neck / head toward so.look (stage; in game motion-life owns the head look)
//   Drives actor.faceLife.drive({ look, gaze }) / blinkCue() and actor.mouth.audio({ env, voiced }) when present;
//   sets actor.motion.life.audioGest = true while active so motion-life's clip gestures / text nods stay off.
//   【B线審計缺口】目前只有 levelkit cast 接上本模組；主角路徑（game.js / hero-motion.js）未接，
//     主角說話只有 motion-life 的文字節奏手勢，沒有音頻驅動手勢。本輪禁改那兩檔，故提供下方
//     attachTalkGesture() 薄封裝，主角接線只需 3 步：(1) 建模後 attachTalkGesture(model, actorLike)
//     （actorLike 需有 motion.life / faceLife / mouth，缺哪個就少驅動哪個，不會炸）；
//     (2) 配音開始播時 tg.startFromVoice(url, text, { clock: () => el.currentTime, look })；
//     (3) 每幀在 faceLife.update(dt) 之前 tg.update(dt)（眼睛按轉過的頭算）。
import * as THREE from './vendor/three.module.min.js';

const DEG = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mj = u => { u = clamp(u, 0, 1); return u * u * u * (10 + u * (-15 + 6 * u)); };   // minimum-jerk profile
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hashStr = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
const pct = (arr, p) => { const a = Array.from(arr).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : 0; };
const median = a => (a.length ? pct(a, 0.5) : 0);

// ============================================================ audio analysis
export const HOP = 0.01;
const V_ON = 0.42, V_OFF = 0.32, GAP_MERGE = 0.17, MIN_PHRASE = 0.12;

export function analyseSamples(x, sr) {
  const hop = Math.round(sr * HOP), win = Math.round(sr * 0.03), n = Math.max(1, Math.floor(x.length / hop));
  const db = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const c = i * hop + (hop >> 1), a = Math.max(0, c - (win >> 1)), b = Math.min(x.length, c + (win >> 1));
    let s = 0; for (let k = a; k < b; k++) s += x[k] * x[k];
    db[i] = 10 * Math.log10(s / Math.max(1, b - a) + 1e-10);
  }
  const ref = pct(db, 0.97);
  const lvl = new Float32Array(n), env = new Float32Array(n);
  for (let i = 0; i < n; i++) lvl[i] = clamp((db[i] - (ref - 42)) / 42, 0, 1);
  // mouth envelope: attack 18 ms, release 60 ms (follows syllables, closes in pauses)
  let e = 0; const ka = 1 - Math.exp(-HOP / 0.018), kr = 1 - Math.exp(-HOP / 0.06);
  for (let i = 0; i < n; i++) { e += (lvl[i] - e) * (lvl[i] > e ? ka : kr); env[i] = e; }
  // voiced runs (hysteresis) → phrases (gaps < 170 ms merged)
  const runs = []; let on = false, s0 = 0;
  for (let i = 0; i < n; i++) { const v = lvl[i]; if (!on && v > V_ON) { on = true; s0 = i; } else if (on && v < V_OFF) { on = false; runs.push([s0, i]); } }
  if (on) runs.push([s0, n]);
  const merged = [];
  for (const r of runs) { const p = merged[merged.length - 1]; if (p && (r[0] - p[1]) * HOP < GAP_MERGE) p[1] = r[1]; else merged.push([...r]); }
  const phr = merged.filter(r => (r[1] - r[0]) * HOP >= MIN_PHRASE);
  // f0: normalized autocorrelation on a ~11 kHz copy, every 2nd hop, voiced frames only
  const dec = Math.max(1, Math.round(sr / 11025)), sr2 = sr / dec, y = new Float32Array(Math.floor(x.length / dec));
  for (let i = 0; i < y.length; i++) { let s = 0; for (let k = 0; k < dec; k++) s += x[i * dec + k]; y[i] = s / dec; }
  const f0 = new Float32Array(n), W = Math.round(sr2 * 0.02), lmin = Math.floor(sr2 / 420), lmax = Math.ceil(sr2 / 75);
  for (const [a, b] of phr) for (let i = a; i < b; i += 2) {
    if (lvl[i] < V_OFF) continue;
    const c = Math.round((i + 0.5) * HOP * sr2) - (W >> 1); if (c < 0 || c + W + lmax >= y.length) continue;
    let e0 = 0; for (let k = 0; k < W; k++) e0 += y[c + k] * y[c + k]; if (e0 <= 1e-9) continue;
    // YIN: cumulative-mean-normalized difference, first dip under 0.15 (then its local minimum)
    const d = new Float32Array(lmax + 2); let run = 0, bl = 0;
    for (let L = 1; L <= lmax + 1; L++) {
      let s = 0, e1 = 0; for (let k = 0; k < W; k++) { const q = y[c + k + L]; s += y[c + k] * q; e1 += q * q; }
      const df = e0 + e1 - 2 * s; run += df; d[L] = run > 0 ? df * L / run : 1;
    }
    for (let L = lmin; L <= lmax; L++) if (d[L] < 0.3) { while (L < lmax && d[L + 1] < d[L]) L++; bl = L; break; }
    if (bl) { const h = Math.round(bl / 2); if (h >= lmin) { let m = h; for (let L = h - 2; L <= h + 2; L++) if (d[L] < d[m]) m = L; if (d[m] < d[bl] + 0.12) bl = m; } }
    if (!bl) continue;
    f0[i] = sr2 / bl; if (i + 1 < n) f0[i + 1] = f0[i];
  }
  // stress peaks: local maxima of the 90 ms smoothed level, prominence vs. minima within ±250 ms, onset (rise over 60 ms)
  const sm = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -4; k <= 4; k++) { const j = i + k; if (j >= 0 && j < n) { s += lvl[j]; c++; } } sm[i] = s / c; }
  const phrases = phr.map(([a, b]) => {
    let sum = 0, mx = 0; const fs = [];
    for (let i = a; i < b; i++) { sum += lvl[i]; mx = Math.max(mx, lvl[i]); if (f0[i] > 0) fs.push(f0[i]); }
    const peaks = [];
    for (let i = a + 2; i < b - 2; i++) {
      let isMax = true;
      for (let k = 1; k <= 9 && isMax; k++) { if (i - k >= 0 && sm[i - k] > sm[i]) isMax = false; if (i + k < n && sm[i + k] >= sm[i]) isMax = false; }
      if (!isMax) continue;
      let lmn = sm[i], rmn = sm[i]; for (let k = 1; k <= 25; k++) { if (i - k >= 0) lmn = Math.min(lmn, sm[i - k]); if (i + k < n) rmn = Math.min(rmn, sm[i + k]); }
      const prom = sm[i] - Math.max(lmn, rmn);
      let ons = 0; for (let k = 1; k <= 6; k++) ons = Math.max(ons, sm[i] - sm[Math.max(0, i - k)]);
      let fp = 0; if (f0[i] > 0 && fs.length) fp = clamp(f0[i] / median(fs) - 1, -0.3, 0.4);
      if (prom > 0.04) peaks.push({ t: +((i + 0.5) * HOP).toFixed(3), a: +sm[i].toFixed(3), prom: +prom.toFixed(3), on: +ons.toFixed(3), score: sm[i] * 0.5 + prom + ons * 0.6 + Math.max(0, fp) * 0.6 });
    }
    const t0 = a * HOP, t1 = b * HOP, endF = [];
    for (let i = Math.round(lerp(a, b, 0.7)); i < b; i++) if (f0[i] > 0) endF.push(f0[i]);
    const fm = median(fs), fe = median(endF);
    return { t0: +t0.toFixed(3), t1: +t1.toFixed(3), dur: +(t1 - t0).toFixed(3), energy: sum / Math.max(1, b - a), peak: mx, f0: Math.round(fm), rise: fm && fe ? +(fe / fm).toFixed(3) : 1, peaks };
  });
  // relative loudness across the line (energy + pitch): 0 = quietest phrase, 1 = climax
  const loud = phrases.map(p => p.energy + 0.05 * (p.f0 / Math.max(1, ...phrases.map(q => q.f0))));   // f0 is noisy on TTS voices: weak weight
  const lo = Math.min(...loud), hi = Math.max(...loud);
  phrases.forEach((p, i) => { p.rel = +(hi > lo ? (loud[i] - lo) / (hi - lo) : 0.5).toFixed(3); p.energy = +p.energy.toFixed(3); p.peak = +p.peak.toFixed(3); });
  const smax = Math.max(1e-3, ...phrases.flatMap(p => p.peaks.map(k => k.score)));
  for (const p of phrases) for (const k of p.peaks) k.score = +(k.score / smax).toFixed(3);
  return { dur: x.length / sr, sr, n, lvl, env, f0, phrases };
}
export function analyseBuffer(buf) {
  const n = buf.length, x = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / buf.numberOfChannels; }
  return analyseSamples(x, buf.sampleRate);
}
const A_CACHE = new Map();
export function analyseUrl(url) {
  if (!A_CACHE.has(url)) A_CACHE.set(url, fetch(url).then(r => { if (!r.ok) throw new Error('voice ' + r.status); return r.arrayBuffer(); })
    .then(b => new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 2, 44100).decodeAudioData(b)).then(analyseBuffer)
    .catch(e => { A_CACHE.delete(url); throw e; }));
  return A_CACHE.get(url);
}
// envelope sample (linear) — mouth uses env, body uses lvl
export function levelAt(an, t, key = 'env') {
  const a = an && an[key]; if (!a || t < 0) return 0;
  const x = t / HOP - 0.5, i = Math.floor(x), f = x - i;
  if (i < 0) return a[0] * (1 + x); if (i >= a.length - 1) return i >= a.length ? 0 : a[a.length - 1];
  return a[i] * (1 - f) + a[i + 1] * f;
}

// ============================================================ planner
const PUN = /[，。！？、；：…,.!?—]/;
function clauses(text) {
  const out = []; let cur = '';
  for (const c of String(text || '')) {
    if (PUN.test(c)) { if (cur) { out.push({ s: cur, p: c, n: [...cur].length }); cur = ''; } else if (out.length) out[out.length - 1].p += c; }
    else if (!/\s/.test(c)) cur += c;
  }
  if (cur) out.push({ s: cur, p: '', n: [...cur].length });
  return out;
}
// Hand poses in CHEST space of that side, METRES (the player scales them to model units: o.unitsPerM, else reach / REACH_M):
//   p = [x outward from the shoulder joint (≈ −0.17 is the body midline), y up from the shoulder line, z forward], f = finger direction,
//   n = palm normal (direction the palm faces), c = finger curl 0 open … 1 relaxed fist, ix = index-finger curl override (pointing)
//   Talking space is the chest: ready / apex y ≈ −0.22 … −0.09, z 0.24 … 0.40 (Nancy reach 0.45 m); ready→apex travel ≈ 0.08 m (quiet)
//   … 0.30 m (climax), ∝ A; quiet phrases also start lower (yr). Open palms up / toward the front on explain / question / shrug / widen.
const P_REST = { p: [0.03, -0.42, 0.07], f: [0, -1, 0.12], n: [-1, 0, 0.05], c: 0.5 };
const P_HOLD = { p: [-0.04, -0.3, 0.2], f: [-0.3, -0.35, 1], n: [-0.7, -0.5, 0.1], c: 0.45 };
const P_LOW = { p: [-0.01, -0.35, 0.17], f: [-0.15, -0.75, 0.65], n: [-0.9, -0.25, 0.1], c: 0.5 };
function gpose(kind, ph, A, j) {
  const J = (k, s) => (j[k] || 0) * s;
  const P = (p, f, n, c, ix) => ({ p, f, n, c, ix });
  const rdy = ph === 'ready', yr = -0.24 + 0.08 * A;   // ready height: lower chest when quiet, mid chest when loud
  switch (kind) {
    case 'beat': {   // palm-up baton: short down-stroke in front of the chest
      const x = -0.06 + J(0, 0.025), y = yr + 0.08 + J(1, 0.015), z = 0.28 + J(2, 0.025);
      return rdy ? P([x, y, z], [-0.25, -0.1, 1], [-0.6, 0.75, 0.1], 0.3)
        : P([x + 0.015, y - (0.04 + 0.12 * A), z + 0.02 + 0.03 * A], [-0.2, -0.3, 1], [-0.55, 0.75, 0.05], 0.3);
    }
    case 'explain': return rdy ? P([-0.07 + J(0, 0.02), yr + J(1, 0.02), 0.26], [-0.1, 0, 1], [-0.55, 0.8, 0.1], 0.25)
      : P([-0.04 + 0.16 * A + J(0, 0.02), yr + 0.03 + 0.02 * A + J(1, 0.02), 0.28 + 0.12 * A], [0.7, 0.05, 0.7], [-0.35, 0.8, 0.45], 0.12);
    case 'point': return rdy ? P([-0.08, yr + 0.02, 0.25], [-0.3, 0, 1], [-0.5, -0.85, 0], 0.55, 0.25)
      : P([-0.07, yr + 0.03 + 0.02 * A, 0.31 + 0.12 * A], [-0.25, 0.12, 1], [-0.35, -0.9, 0.1], 0.8, 0.02);
    case 'pointSide': return rdy ? P([0.0, yr + 0.02, 0.24], [0.3, 0, 1], [0, -1, 0], 0.55, 0.3)
      : P([0.12 + 0.12 * A, yr + 0.06 + 0.03 * A, 0.28 + 0.05 * A], [0.75, 0.15, 0.65], [0.05, -1, -0.1], 0.8, 0.02);
    // halt: stop-hand at CHEST height (not lowered by a quiet A), palm toward the listener, fingers up; hand not far forward so
    //   the elbow stays low, the forearm angles up and the wrist stays inside its ~35° bend
    case 'halt': return rdy ? P([-0.05, -0.18, 0.22], [-0.05, 0.6, 0.8], [-0.2, -0.15, 0.97], 0.18)
      : P([-0.04 + 0.02 * A, -0.1 + 0.01 * A, 0.28 + 0.06 * A], [-0.05, 0.85, 0.5], [-0.12, -0.45, 0.88], 0.06);
    case 'question': return rdy ? P([-0.05, yr, 0.25], [0.1, 0, 1], [-0.55, 0.8, 0], 0.3)
      : P([0.06 + 0.1 * A, yr + 0.04, 0.3 + 0.06 * A], [0.75, 0, 0.6], [-0.3, 0.85, 0.4], 0.12);
    case 'shrug': return rdy ? P([-0.04, yr - 0.01, 0.24], [0.1, -0.1, 1], [-0.55, 0.75, 0], 0.3)
      : P([0.08 + 0.08 * A, yr, 0.27 + 0.03 * A], [0.75, -0.05, 0.6], [-0.25, 0.9, 0.35], 0.15);
    case 'widen': return rdy ? P([-0.08, yr + 0.02, 0.3], [-0.3, 0.25, 1], [-0.9, 0.3, 0.1], 0.2)   // out + FORWARD + up, palms up / out
      : P([0.1 + 0.12 * A, yr + 0.06 + 0.02 * A, 0.31 + 0.05 * A], [0.65, 0.05, 0.75], [0.3, 0.9, -0.2], 0.1);
  }
  return P_HOLD;
}
const mixPose = (a, b, w) => ({ p: a.p.map((v, i) => lerp(v, b.p[i], w)), f: a.f.map((v, i) => lerp(v, b.f[i], w)), n: a.n.map((v, i) => lerp(v, b.n[i], w)), c: lerp(a.c, b.c, w), ix: lerp(a.ix ?? a.c, b.ix ?? b.c, w) });
const TWO = { widen: 0.8, shrug: 0.75, question: 0.55 };

export function planTalk(an, text, o = {}) {
  const R = rng(hashStr(text) ^ Math.round(an.dur * 1000) ^ (o.seed || 0)), rr = (a, b) => a + (b - a) * R();
  const P = an.phrases.map(p => ({ ...p, peaks: p.peaks.map(k => ({ ...k })) }));
  const out = { dur: an.dur, end: P.length ? P[P.length - 1].t1 : 0, phrases: P, strokes: [], keys: { L: [], R: [] }, nods: [], tilts: [], shrugs: [], breaths: [], averts: [], blinks: [], leans: [] };
  if (!P.length) return out;
  // clause text → phrases by voiced-time fraction (clause midpoint falls inside the phrase)
  const cl = clauses(text), nc = cl.reduce((s, c) => s + c.n, 0) || 1, V = P.reduce((s, p) => s + p.dur, 0) || 1;
  let acc = 0; for (const p of P) { p.fa = acc / V; acc += p.dur; p.fb = acc / V; p.text = ''; p.punct = ''; }
  let cc = 0; for (const p of P) p.cl = [];
  for (const c of cl) { const mid = (cc + c.n / 2) / nc; cc += c.n; (P.find(q => mid < q.fb + 1e-6) || P[P.length - 1]).cl.push(c); }
  // no voiced phrase without words: borrow the adjacent clause from a neighbour holding two or more (order kept)
  P.forEach((p, i) => { if (p.cl.length) return; const nx = P[i + 1], pv = P[i - 1];
    if (nx && nx.cl.length > 1) p.cl.push(nx.cl.shift()); else if (pv && pv.cl.length > 1) p.cl.unshift(pv.cl.pop()); });
  for (const p of P) { p.text = p.cl.map(c => c.s).join(''); p.punct = p.cl.length ? p.cl[p.cl.length - 1].p : ''; delete p.cl; }
  // gesture kind per phrase: punctuation / words / acoustics
  let iMax = -1; P.forEach((p, i) => { if (p.dur >= 0.9 && (iMax < 0 || p.rel > P[iMax].rel)) iMax = i; });
  P.forEach((p, i) => {
    let k;
    if (/[？?]/.test(p.punct)) k = 'question';
    else if (i === iMax && p.rel > 0.75) k = 'widen';
    else if (/^(等|停|别|慢)/.test(p.text)) k = 'halt';
    else if (/不是|没有|不知道|也许|大概/.test(p.text)) k = 'shrug';
    else if (/你/.test(p.text)) k = 'point';
    else if (/那|这|它/.test(p.text) && p.dur > 0.8) k = 'pointSide';
    else if (p.dur < 0.5) k = 'beat';
    else k = 'explain';
    if (i && P[i - 1].kind === k && k !== 'beat' && k !== 'question') k = k === 'explain' ? 'beat' : 'beat';   // no metronome repeats
    p.kind = k; p.A = +(0.35 + 0.65 * p.rel).toFixed(3);
    p.gapBefore = i ? p.t0 - P[i - 1].t1 : p.t0; p.gapAfter = i < P.length - 1 ? P[i + 1].t0 - p.t1 : 9;
  });
  // hands: right dominant; pointSide toward her left (the woods); explain / beat alternate; two-handed kinds
  let lastSingle = 'L';
  for (const p of P) {
    if (TWO[p.kind]) { p.lead = 'R'; p.sec = TWO[p.kind]; }
    else if (p.kind === 'pointSide') { p.lead = 'L'; p.sec = 0; }
    else if (p.kind === 'halt' || p.kind === 'point') { p.lead = 'R'; p.sec = 0; }
    else { p.lead = R() < 0.65 ? (lastSingle === 'R' ? 'L' : 'R') : lastSingle; p.sec = p.rel > 0.6 && p.dur > 1 ? 0.4 : 0; }
    if (!TWO[p.kind]) lastSingle = p.lead;
    // strokes on stress peaks: strongest first, ≥ 0.4 s apart; the phrase's kind goes on its strongest peak, the others are beats
    const nMax = Math.min({ beat: 3, explain: 3, point: 2, pointSide: 3, halt: 1, question: 1, shrug: 2, widen: 3 }[p.kind], 1 + Math.round(p.dur / 0.6));
    const mx = Math.max(1e-3, ...p.peaks.map(k => k.score));
    const pick = [];
    for (const k of [...p.peaks].sort((a, b) => b.score - a.score)) {
      if (pick.length >= nMax) break;
      if (k.score < 0.45 * mx) break;
      if (k.t < p.t0 + 0.06 || pick.some(q => Math.abs(q.t - k.t) < 0.4)) continue;
      pick.push(k);
    }
    if (!pick.length) pick.push({ t: p.t0 + Math.min(0.2, p.dur * 0.4), score: 0.5, a: p.peak, synth: true });
    const main = pick[0];
    pick.sort((a, b) => a.t - b.t);
    p.strokes = pick.map(k => {
      const kind = k === main ? p.kind : (TWO[p.kind] || p.kind === 'widen' ? 'beat' : 'beat');
      const amp = +(p.A * (0.65 + 0.35 * k.score / mx) * (k === main ? 1 : 0.75)).toFixed(3);
      const lead = rr(0.04, 0.07);
      const s = { phrase: P.indexOf(p), kind, hand: p.lead, peak: k.t, apex: +(k.t - lead).toFixed(3), amp, main: k === main, dur: +(0.16 + 0.1 * amp + (kind === 'widen' ? 0.08 : 0)).toFixed(3), two: !!(TWO[p.kind] || p.sec), sec: TWO[p.kind] ? p.sec : p.sec };
      out.strokes.push(s); return s;
    });
  }
  // per-hand keyframes: rest → preparation (in the pause before) → ready → apex → small rebound → … → hold / low / rest
  for (const hand of ['L', 'R']) {
    const K = out.keys[hand], push = (t, pose, tag) => { const last = K[K.length - 1]; if (last && t <= last.t + 0.04) t = last.t + 0.04; K.push({ t: +t.toFixed(3), pose, tag }); };
    let state = 'rest', lastPose = P_REST;
    const uses = P.map(p => (p.lead === hand ? 1 : p.sec ? (TWO[p.kind] ? p.sec : p.sec) : 0));
    push(-0.6, P_REST, 'rest');
    P.forEach((p, i) => {
      const w = uses[i]; if (!w) return;
      const sec = p.lead !== hand, dt = sec ? rr(0.03, 0.09) : 0;
      const jit = () => [rr(-1, 1), rr(-1, 1), rr(-1, 1)];
      const st = p.strokes, first = st[0];
      const sp = (s, ph) => {
        let q = gpose(s.kind, ph, s.amp * w, jit());
        // secondary hand: reduced-amplitude mirror at LOW CHEST (never hanging at the waist), keeps the gesture's palm facing
        if (sec) q = { ...q, p: [q.p[0] - 0.015, Math.max(q.p[1] - 0.02, -0.2), Math.max(q.p[2] - 0.02, 0.22)], c: Math.min(0.4, q.c + 0.08) };
        return q;
      };
      const strokeStart = first.apex + dt - first.dur;
      if (state === 'rest') {
        const prep = p.kind === 'halt' ? 0.6 : Math.min(0.45, 0.18 + p.gapBefore * 0.5);   // halt: hand is up by the first word
        push(Math.max(-0.5, strokeStart - prep), P_REST, 'prepStart');   // may start before the audio (stage lead-in); game starts mid-way
      }
      push(strokeStart, sp(first, 'ready'), 'ready');
      st.forEach((s, j) => {
        if (j) { const t = s.apex + dt - s.dur; push(t, sp(s, 'ready'), 'ready'); }
        const ap = sp(s, 'apex');
        push(s.apex + dt, ap, 'apex');
        const nx = st[j + 1];
        const reb = s.apex + dt + rr(0.1, 0.16);
        if (!nx || nx.apex - nx.dur > reb + 0.05) {
          const halt = s.kind === 'halt';   // the stop-hand is held up to the phrase end
          lastPose = mixPose(ap, sp(s, 'ready'), halt ? 0.12 : 0.3); push(halt && !nx ? Math.max(reb, p.t1 - 0.04) : reb, lastPose, 'hold');
        }
      });
      // next use of this hand → how far to retract
      let nxt = -1; for (let k = i + 1; k < P.length; k++) if (uses[k]) { nxt = k; break; }
      const gap = nxt < 0 ? 9 : (P[nxt].strokes[0].apex - P[nxt].strokes[0].dur) - p.t1;
      const tEnd = Math.max(p.t1, st[st.length - 1].apex + 0.2);
      if (gap >= 0.8) { push(tEnd + 0.1, mixPose(lastPose, P_HOLD, 0.6), 'retract'); push(tEnd + rr(0.55, 0.7), P_REST, 'rest'); state = 'rest'; }
      else if (gap >= 0.4) { push(tEnd + 0.12, mixPose(P_LOW, lastPose, sec ? 0.55 : 0.25), 'low'); state = 'low'; }
      else { push(tEnd + 0.08, mixPose(P_HOLD, lastPose, sec ? 0.65 : 0.35), 'hold'); state = 'hold'; }
    });
  }
  // head: nods on stress (apex 0–40 ms before the peak), question tilt, shrug, lean ∝ energy, breaths in pauses
  for (const p of P) {
    p.leanT = p.t0 - 0.15; out.leans.push({ t0: p.t0 - 0.15, t1: p.t1, a: +(1.2 + 3.2 * p.rel).toFixed(2) });
    if (p.kind === 'question') { out.tilts.push({ t0: p.t0 - 0.2, t1: p.t1 + 0.7, roll: +(rr(5, 7) * (R() < 0.5 ? -1 : 1)).toFixed(2), pitch: -2.5 }); continue; }
    const pk = [...p.peaks].sort((a, b) => b.score - a.score);
    const take = pk.filter(k => k.score >= 0.5).slice(0, p.dur > 1.6 ? 2 : 1);
    for (const [j, k] of take.entries()) {
      if (out.nods.some(n => Math.abs(n.t - k.t) < 0.6)) continue;
      out.nods.push({ t: +(k.t - rr(0, 0.04)).toFixed(3), peak: k.t, a: +((1.2 + 2.8 * p.rel * k.score) * (j ? 0.6 : 1) * rr(0.8, 1.1)).toFixed(2) });
    }
  }
  out.nods.sort((a, b) => a.t - b.t);
  for (const s of out.strokes) if (s.kind === 'shrug') out.shrugs.push({ t: s.apex, a: +(3 + 3 * s.amp).toFixed(2) });
  P.forEach((p, i) => { if (i && p.gapBefore >= 0.35) out.breaths.push({ t0: P[i - 1].t1 + 0.05, t1: p.t0, a: +clamp(p.gapBefore / 0.9, 0.4, 1).toFixed(2) }); });
  // gaze: avert in long pauses (thinking after an ellipsis → up-side; otherwise recall → down-side), return just before the onset;
  //   one brief avert inside a long phrase before its stressed word
  let side = R() < 0.5 ? 1 : -1;
  P.forEach((p, i) => {
    if (!i || p.gapBefore < 0.55) return;
    // thinking: after an ellipsis, or any pause ≥ 0.95 s (does not depend on the text arriving intact)
    const think = (/…|\.\.\./.test(P[i - 1].punct) && p.gapBefore >= 0.75) || p.gapBefore >= 0.95;
    // think returns 0.1 s earlier: the head (slower spring) is back on the listener by the onset
    const t0 = P[i - 1].t1 + rr(0.06, 0.15), t1 = p.t0 - rr(0.12, 0.2) - (think ? 0.1 : 0);
    if (t1 - t0 < 0.3) return;
    side = -side;
    // eye yaw 15–19° (think, away from the listener = toward camera side, slightly up) / 10–13° (recall, down); head follows ~1/3
    const yaw = think ? -rr(15, 19) : rr(10, 13) * side;
    out.averts.push({ t0: +t0.toFixed(3), t1: +t1.toFixed(3), yaw: +yaw.toFixed(1), pitch: +(think ? rr(4, 6) : rr(-6, -4)).toFixed(1), kind: think ? 'think' : 'recall', before: i });
  });
  {
    let best = null;
    for (const p of P.slice(1)) { if (p.dur < 1.4) continue; for (const k of p.peaks) if (k.t - p.t0 >= 0.6 && k.score >= 0.6 && (!best || k.score > best.k.score)) best = { p, k }; }
    if (best) { side = -side; out.averts.push({ t0: +(best.k.t - 0.5).toFixed(3), t1: +(best.k.t - 0.2).toFixed(3), yaw: +(rr(9, 12) * side).toFixed(1), pitch: -3, kind: 'preStress', peak: best.k.t }); }
    // one more brief mid-phrase glance (own RNG: the blink jitter draws above stay identical) in another long phrase,
    //   between two strokes, back on the listener ≥ 0.15 s before the next apex
    const R2 = rng(hashStr(text) ^ 0x51ed), used = best && best.p;
    let gl = null;
    for (const p of P) {
      if (p === used || p.dur < 1.2) continue;
      const ap = p.strokes.map(s => s.apex);
      for (let k = 0; k < ap.length && !gl; k++) {
        const g0 = ap[k] + 0.22, nx = k + 1 < ap.length ? ap[k + 1] - 0.15 : p.t1 - 0.1, g1 = Math.min(g0 + 0.45, nx);
        if (g1 - g0 >= 0.3) gl = { t0: g0, t1: g1 };
      }
      if (gl) break;
    }
    if (gl) { side = -side; out.averts.push({ t0: +gl.t0.toFixed(3), t1: +gl.t1.toFixed(3), yaw: +((8 + 3 * R2()) * side).toFixed(1), pitch: +(-2 - 2 * R2()).toFixed(1), kind: 'glance' }); }
  }
  out.averts.sort((a, b) => a.t0 - b.t0);
  // blinks: with gaze shifts (avert start), at phrase boundaries, right after strong peaks; ≥ 1.6 s apart, never on a stroke apex, gap ≤ 4.5 s
  const cand = [];
  for (const a of out.averts) if (a.kind !== 'glance') cand.push({ t: a.t0 + 0.01, pr: 3, why: 'avert' });
  for (const p of P) if (p.gapAfter >= 0.25) cand.push({ t: p.t1 + rr(0.04, 0.1), pr: 2, why: 'boundary' });
  for (const p of P) { const k = [...p.peaks].sort((a, b) => b.score - a.score)[0]; if (k && k.score > 0.6) cand.push({ t: k.t + rr(0.12, 0.2), pr: 1, why: 'afterPeak' }); }
  const apexBad = t => out.strokes.some(s => Math.abs(s.apex - t) < 0.1);
  cand.sort((a, b) => b.pr - a.pr || a.t - b.t);
  const B = out.blinks;
  for (const c of cand) if (c.t > 0.3 && c.t < out.end + 0.3 && !apexBad(c.t) && !B.some(b => Math.abs(b.t - c.t) < 1.6)) B.push(c);
  B.sort((a, b) => a.t - b.t);
  for (let guard = 0; guard < 20; guard++) {
    const ts = [0, ...B.map(b => b.t), out.end + 0.5]; let ins = null;
    for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] > 4.5) { const lo = ts[i - 1] + 1.2, hi = ts[i] - 1.2; const c = cand.filter(c => c.t > lo && c.t < hi && !apexBad(c.t)).sort((a, b) => b.pr - a.pr)[0]; ins = c || { t: (ts[i - 1] + ts[i]) / 2, pr: 0, why: 'fill' }; break; }
    if (!ins) break; B.push({ ...ins }); B.sort((a, b) => a.t - b.t);
  }
  return out;
}

// ============================================================ player
const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand'];
const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];
const F_SCALE = { Thumb: 0.45, Index: 0.85, Middle: 0.95, Ring: 1.05, Pinky: 1.15 };
const F_JOINT = [0.85, 1.25, 0.8], T_JOINT = [0.25, 0.45, 0.5];
const F_SPREAD = { Index: 0.07, Middle: 0, Ring: -0.05, Pinky: -0.11 };   // open hand: fingers fan slightly at the base (rad, + = toward the thumb side)
const T_ABD = [0.06, 0.32];   // thumb radial abduction at the base, curled … open (keeps the thumb tip off the index tip)
const WRIST_KNEE = 25 * DEG, WRIST_MAX = 35 * DEG;   // wrist bend vs. the forearm axis: soft knee → limit
const F_OPEN = [1.0, 0.75, 0.45];   // joint profile of a relaxed open hand (base knuckle leads; F_JOINT = curled, tips lead → claw if used open)
// poses are metres; without o.unitsPerM the scale comes from the arm: Nancy reach 0.268 u = 0.45 m (bbox 0.594 u/m)
export const REACH_M = 0.45;
const LAG = 0.05;   // spring lag compensation: the path is sampled 50 ms ahead

const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _mB = new THREE.Matrix4(), _qa = new THREE.Quaternion();
function basisQ(out, a, b) {
  _x.copy(a).normalize(); _y.copy(b).addScaledVector(_x, -b.dot(_x));
  if (_y.lengthSq() < 1e-10) _y.set(-_x.y, _x.x, 0.3);
  _y.addScaledVector(_x, -_y.dot(_x)).normalize(); _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_mB.makeBasis(_x, _y, _z));
}
// R with R·la = wa and R·lb in the (wa, wb) plane
function alignQ(out, la, lb, wa, wb) { basisQ(_qa, la, lb); basisQ(out, wa, wb); return out.multiply(_qa.invert()); }
function spring(n) { return { x: new Float32Array(n), v: new Float32Array(n), init: false }; }
function stepSpring(s, tgt, w, z, dt) {
  if (!s.init) { for (let i = 0; i < tgt.length; i++) { s.x[i] = tgt[i]; s.v[i] = 0; } s.init = true; return s.x; }
  const n = Math.max(1, Math.ceil(dt * w / 0.25)), h = dt / n;
  for (let k = 0; k < n; k++) for (let i = 0; i < tgt.length; i++) { s.v[i] += (w * w * (tgt[i] - s.x[i]) - 2 * z * w * s.v[i]) * h; s.x[i] += s.v[i] * h; }
  return s.x;
}
const bump = (t, a, b, c) => (t <= a || t >= c ? 0 : t < b ? mj((t - a) / (b - a)) : 1 - mj((t - b) / (c - b)));

function evalKeys(K, t) {
  if (!K.length) return P_REST;
  if (t <= K[0].t) return K[0].pose;
  let k = 0; while (k < K.length - 1 && K[k + 1].t <= t) k++;
  if (k >= K.length - 1) return K[K.length - 1].pose;
  const A = K[k].pose, B = K[k + 1].pose, u = (t - K[k].t) / Math.max(1e-3, K[k + 1].t - K[k].t), w = mj(u);
  const q = mixPose(A, B, w);
  // arc: bulge outward / up / forward across the segment (no straight robotic lines), ∝ segment length
  const d = [B.p[0] - A.p[0], B.p[1] - A.p[1], B.p[2] - A.p[2]], L = Math.hypot(...d);
  if (L > 1e-3) {
    const b = [0.55, 0.35, 0.3], dn = d.map(v => v / L), dot = b[0] * dn[0] + b[1] * dn[1] + b[2] * dn[2];
    const bp = b.map((v, i) => v - dot * dn[i]), bl = Math.hypot(...bp) || 1, s = Math.sin(Math.PI * w) * 0.16 * L / bl;
    for (let i = 0; i < 3; i++) q.p[i] += bp[i] * s;
  }
  return q;
}

export function makeTalkGesture(model, actor = null, o = {}) {
  const B = {}, FB = { L: {}, R: {} };
  model.traverse(b => {
    if (!b.isBone) return;
    const nm = b.name.replace(/^mixamorig[:_]?/i, '');
    if (BONES.includes(nm) && !B[nm]) B[nm] = b;
    const m = /^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)([1-4])$/.exec(nm);
    if (m) (FB[m[1][0]][m[2]] || (FB[m[1][0]][m[2]] = []))[+m[3] - 1] = b;
  });
  if (BONES.some(n => !B[n])) return null;
  let skel = null;
  model.traverse(m => { if (!skel && m.isSkinnedMesh && m.skeleton && m.skeleton.bones.includes(B.LeftArm)) skel = m.skeleton; });
  const BW = new Map(), _m = new THREE.Matrix4(), _sc = new THREE.Vector3();
  const bw = b => {
    if (BW.has(b)) return BW.get(b);
    const i = skel ? skel.bones.indexOf(b) : -1, r = { q: new THREE.Quaternion(), p: new THREE.Vector3() };
    // o.bindFromNodes: some CC/Sketchfab rigs (npc_husband) have a bind frame rotated ~92° from the node
    //   hierarchy; deriving reset locals / body frame from boneInverses then folds the spine. Use node worlds.
    if (i >= 0 && !o.bindFromNodes) _m.copy(skel.boneInverses[i]).invert(); else { b.updateWorldMatrix(true, false); _m.copy(b.matrixWorld); }
    _m.decompose(r.p, r.q, _sc); BW.set(b, r); return r;
  };
  const bindLocal = b => (b.parent && b.parent.isBone ? bw(b.parent).q.clone().invert().multiply(bw(b).q) : b.quaternion.clone());
  // bind body frame (mesh space)
  const Lb = bw(B.LeftArm).p.clone().sub(bw(B.RightArm).p).normalize();
  const Ub = bw(B.Neck).p.clone().sub(bw(B.Hips).p); Ub.addScaledVector(Lb, -Ub.dot(Lb)).normalize();
  const Fb = new THREE.Vector3().crossVectors(Lb, Ub);
  const fHead = Fb.clone().applyQuaternion(bw(B.Head).q.clone().invert());
  const RESET = [];   // bones whose locals are restored every frame with o.reset
  for (const n of BONES) if (n !== 'Hips') RESET.push({ b: B[n], q: bindLocal(B[n]) });
  const wp = (b, out) => b.getWorldPosition(out);
  const S = {};
  for (const s of ['L', 'R']) {
    const P = s === 'L' ? 'Left' : 'Right', sh = B[P + 'Shoulder'], up = B[P + 'Arm'], fo = B[P + 'ForeArm'], ha = B[P + 'Hand'];
    const aUp = fo.position.clone().normalize(), aFo = ha.position.clone().normalize();
    const F = FB[s], mid = F.Middle && F.Middle[0], idx = F.Index && F.Index[0], pin = (F.Pinky && F.Pinky[0]) || (F.Ring && F.Ring[0]);
    const fLoc = mid ? mid.position.clone().normalize() : aFo.clone();
    const across = idx && pin ? idx.position.clone().sub(pin.position) : new THREE.Vector3(0, 0, 1);
    const palmLoc = new THREE.Vector3().crossVectors(fLoc, across).multiplyScalar(s === 'L' ? 1 : -1);
    palmLoc.addScaledVector(fLoc, -palmLoc.dot(fLoc)).normalize();
    const acrossLoc = across.clone().addScaledVector(fLoc, -across.dot(fLoc)).normalize();   // pinky → index (thumb side), hand local
    const aFoB = bw(ha).p.clone().sub(bw(fo).p).normalize();
    const kB = new THREE.Vector3().crossVectors(aFoB, Fb); if (kB.lengthSq() < 1e-4) kB.crossVectors(aFoB, Ub); kB.normalize();
    const hingeUp = kB.clone().applyQuaternion(bw(up).q.clone().invert()), hingeFo = kB.clone().applyQuaternion(bw(fo).q.clone().invert());
    const palmRefFo = palmLoc.clone().applyQuaternion(bw(ha).q).applyQuaternion(bw(fo).q.clone().invert());
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    wp(up, a); wp(fo, b); wp(ha, c);
    const chains = [];
    for (const f of FINGERS) {
      const ch = F[f]; if (!ch) continue;
      for (let j = 0; j < 3; j++) {
        const bn = ch[j]; if (!bn) continue;
        const nx = ch[j + 1], dirL = nx ? nx.position.clone().normalize() : (j ? ch[j].position.clone().normalize() : new THREE.Vector3(0, 1, 0));
        chains.push({ b: bn, f, j, dirL, q0: bindLocal(bn) });
        RESET.push({ b: bn, q: bindLocal(bn) });
      }
    }
    S[s] = { s, sg: s === 'L' ? 1 : -1, sh, up, fo, ha, aUp, aFo, fLoc, palmLoc, acrossLoc, hq0: bindLocal(ha), hingeUp, hingeFo, palmRefFo, lenUp: a.distanceTo(b), lenFo: b.distanceTo(c), chains,
      pos: spring(3), dir: spring(6), cur: spring(2), w: 0, rec: [0, 0, 0] };
  }
  const reach = (S.L.lenUp + S.L.lenFo + S.R.lenUp + S.R.lenFo) / 2, SC = o.unitsPerM > 0 ? o.unitsPerM : reach / REACH_M;   // model units per metre
  const face = () => actor && actor.faceLife, mouth = () => actor && actor.mouth, life = () => actor && actor.motion && actor.motion.life;
  const st = { t: 0, plan: null, an: null, W: o.rest === 'ik' ? 1 : 0, clock: null, look: null, gz: { yaw: 0, pitch: 0, on: false }, bi: 0, rec: o.record ? [] : null, blinkLog: [],
    lean: spring(1), headAv: spring(2), headLook: spring(2), phase: Math.random() * 10, fired: 0 };

  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _qU = new THREE.Quaternion(), _qF = new THREE.Quaternion(), _qH = new THREE.Quaternion();
  const _L = new THREE.Vector3(), _U = new THREE.Vector3(), _F = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  const _T = new THREE.Vector3(), _E = new THREE.Vector3(), _D = new THREE.Vector3(), _D1 = new THREE.Vector3(), _D2 = new THREE.Vector3(), _k = new THREE.Vector3(), _P = new THREE.Vector3();
  const _fw = new THREE.Vector3(), _nw = new THREE.Vector3(), _r = new THREE.Vector3(), _v = new THREE.Vector3(), _hp = new THREE.Vector3();
  const _aw = new THREE.Vector3(), _fn = new THREE.Vector3(), _qn = new THREE.Quaternion();
  const ANIM = new Map();
  function rotW(bone, axis, ang) {
    if (!ang || !bone.parent) return;
    bone.parent.getWorldQuaternion(_pq); _q.setFromAxisAngle(axis, ang);
    _q2.copy(_pq).invert().multiply(_q).multiply(_pq); bone.quaternion.premultiply(_q2);
  }
  function setWorldQ(bone, qw) { bone.parent.getWorldQuaternion(_pq); bone.quaternion.copy(_pq.invert().multiply(qw)); }
  function frame(Lout, Uout, Fout, upRef) {
    wp(B.LeftArm, _a); wp(B.RightArm, _b); Lout.copy(_a).sub(_b).normalize();
    if (upRef) Uout.copy(upRef); else { wp(B.Neck, _a); wp(B.Spine1, _b); Uout.copy(_a).sub(_b); }
    Uout.addScaledVector(Lout, -Uout.dot(Lout)).normalize(); Fout.crossVectors(Lout, Uout);
  }

  // ---- evaluate the plan at time t (chest-space targets, head / spine scalars)
  function evalPlan(t) {
    const pl = st.plan, e = { L: P_REST, R: P_REST, nod: 0, roll: 0, hp: 0, lean: 0.6, shrugL: 0, shrugR: 0, breath: 0, ay: 0, ap: 0, speaking: false };
    if (!pl) return e;
    e.L = evalKeys(pl.keys.L, t + LAG); e.R = evalKeys(pl.keys.R, t + LAG);
    for (const n of pl.nods) { const t0 = n.t - 0.15; if (t < t0 || t > n.t + 0.4) continue; e.nod += t < n.t ? n.a * mj((t - t0) / 0.15) : n.a * (1 - mj((t - n.t) / 0.3)) - 0.15 * n.a * Math.sin(Math.PI * clamp((t - n.t) / 0.4, 0, 1)); }
    for (const g of pl.tilts) { const w = sstep(g.t0, g.t0 + 0.35, t) * (1 - sstep(g.t1 - 0.3, g.t1 + 0.2, t)); e.roll += g.roll * w; e.hp += g.pitch * w; }
    for (const s of pl.shrugs) { const w = bump(t, s.t - 0.28, s.t, s.t + 0.5); e.shrugL += s.a * w; e.shrugR += s.a * w * 0.85; }
    for (const b of pl.breaths) { e.breath += b.a * (t < b.t0 || t > b.t1 + 0.4 ? 0 : t < b.t1 ? mj((t - b.t0) / Math.max(0.1, b.t1 - b.t0)) : 1 - mj((t - b.t1) / 0.4)); }
    for (const l of pl.leans) if (t >= l.t0 && t <= l.t1) { e.lean = Math.max(e.lean, l.a); e.speaking = true; }
    for (const a of pl.averts) { const w = sstep(a.t0, a.t0 + 0.05, t) * (1 - sstep(a.t1, a.t1 + 0.05, t)); if (w > 0) { e.ay += a.yaw * w; e.ap += a.pitch * w; } }
    return e;
  }

  function solveArm(A, pose, U, L, F, dt, w) {
    // spring the chest-space target (critically damped-ish: tiny overshoot / settle), and the hand orientation
    const pt = stepSpring(A.pos, pose.p, 20, 0.68, dt);
    const dir = stepSpring(A.dir, [...pose.f, ...pose.n], 16, 0.85, dt);
    const cu = stepSpring(A.cur, [pose.c, pose.ix ?? pose.c], 14, 0.9, dt);
    let x = pt[0], y = pt[1], z = pt[2];
    // no clipping: in front of the torso when inside its width, below the chin, never across the midline
    x = Math.max(x, -0.15);
    const inside = 1 - sstep(-0.01, 0.05, x), torso = sstep(-0.66, -0.56, y);
    z = Math.max(z, lerp(z, 0.17, inside * torso) );
    y = Math.min(y, -0.07 - 0.04 * inside);   // below the chin
    A.rec[0] = x; A.rec[1] = y; A.rec[2] = z;
    wp(A.up, _a);
    _T.copy(_a).addScaledVector(L, A.sg * x * SC).addScaledVector(U, y * SC).addScaledVector(F, z * SC);
    // two-bone IK, elbow pole down / out / slightly back
    const a = A.lenUp, b = A.lenFo;
    _D.copy(_T).sub(_a); let d = _D.length(); _D.divideScalar(d || 1);
    d = clamp(d, Math.abs(a - b) + 1e-3, (a + b) * 0.995);
    const d1 = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - d1 * d1));
    _P.copy(U).multiplyScalar(-1).addScaledVector(L, A.sg * 0.6).addScaledVector(F, lerp(-0.25, 0.05, sstep(0.2, 0.36, z)));   // far-forward hands: elbow not pulled back
    _P.addScaledVector(_D, -_P.dot(_D)).normalize();
    _E.copy(_a).addScaledVector(_D, d1).addScaledVector(_P, h);
    _T.copy(_a).addScaledVector(_D, d);
    _D1.copy(_E).sub(_a).normalize(); _D2.copy(_T).sub(_E).normalize();
    _k.crossVectors(_D1, _D2); if (_k.lengthSq() < 1e-6) _k.crossVectors(_D1, F); _k.normalize();
    alignQ(_qU, A.aUp, A.hingeUp, _D1, _k);
    alignQ(_qF, A.aFo, A.hingeFo, _D2, _k);
    _fw.set(0, 0, 0).addScaledVector(L, A.sg * dir[0]).addScaledVector(U, dir[1]).addScaledVector(F, dir[2]).normalize();
    _nw.set(0, 0, 0).addScaledVector(L, A.sg * dir[3]).addScaledVector(U, dir[4]).addScaledVector(F, dir[5]).normalize();
    alignQ(_qH, A.fLoc, A.palmLoc, _fw, _nw);
    // forearm takes half of the hand's roll (pronation / supination) so the wrist does not candy-wrap
    _r.copy(A.palmRefFo).applyQuaternion(_qF); _r.addScaledVector(_D2, -_r.dot(_D2));
    _v.copy(_nw).addScaledVector(_D2, -_nw.dot(_D2));
    if (_r.lengthSq() > 1e-6 && _v.lengthSq() > 1e-6) {
      _r.normalize(); _v.normalize();
      const phi = Math.atan2(_c.crossVectors(_r, _v).dot(_D2), _r.dot(_v));
      _q.setFromAxisAngle(_D2, clamp(phi * 0.5, -1.2, 1.2)); _qF.premultiply(_q);
    }
    // wrist: clamp the bend between the fingers' axis and the forearm (bind wrist = straight) to ~35°, palm facing kept
    _qn.copy(_qF).multiply(A.hq0); _fn.copy(A.fLoc).applyQuaternion(_qn);
    const bend = _fn.angleTo(_fw);
    if (bend > WRIST_KNEE) {
      const nb = WRIST_KNEE + (WRIST_MAX - WRIST_KNEE) * Math.tanh((bend - WRIST_KNEE) / (WRIST_MAX - WRIST_KNEE));
      _k.crossVectors(_fn, _fw);
      if (_k.lengthSq() > 1e-10) { _k.normalize(); _fw.copy(_fn).applyAxisAngle(_k, nb); alignQ(_qH, A.fLoc, A.palmLoc, _fw, _nw); }
    }
    const keep = w < 0.999;
    if (keep) for (const bn of [A.up, A.fo, A.ha, ...A.chains.map(c => c.b)]) ANIM.set(bn, bn.quaternion.clone());
    setWorldQ(A.up, _qU); setWorldQ(A.fo, _qF); setWorldQ(A.ha, _qH);
    // fingers: from bind, curl toward the palm; cascade index < pinky; index can extend (pointing)
    A.ha.getWorldQuaternion(_q2); _nw.copy(A.palmLoc).applyQuaternion(_q2); _aw.copy(A.acrossLoc).applyQuaternion(_q2);
    for (const c of A.chains) {
      c.b.quaternion.copy(c.q0);
      const th = c.f === 'Thumb';
      // thumb never curls further than the index allows (point: index out → thumb stays open) → no thumb-to-index ring
      const curl = th ? Math.min(cu[0], cu[1] + 0.3) : c.f === 'Index' ? cu[1] : cu[0];
      const open = 1 - sstep(0.15, 0.6, curl), fs = lerp(F_SCALE[c.f], 1, 0.7 * open), fj = lerp(F_JOINT[c.j], F_OPEN[c.j], open);   // open hand: even, base-led curl (no claw)
      if (c.j === 0) {   // base knuckles: open hand fans the fingers slightly; thumb abducted away from the palm / index
        const spr = th ? lerp(T_ABD[0], T_ABD[1], open) : (F_SPREAD[c.f] || 0) * open;
        if (spr) { c.b.getWorldQuaternion(_q); _v.copy(c.dirL).applyQuaternion(_q); _k.crossVectors(_v, _aw); if (_k.lengthSq() > 1e-8) rotW(c.b, _k.normalize(), spr); }
      }
      const ang = th ? T_JOINT[c.j] * (0.12 + 0.88 * curl) * lerp(1, 0.5, open) : fj * fs * (0.06 + 0.94 * curl);
      c.b.getWorldQuaternion(_q); _v.copy(c.dirL).applyQuaternion(_q);
      _k.crossVectors(_v, _nw); if (_k.lengthSq() < 1e-8) continue; _k.normalize();
      rotW(c.b, _k, ang);
    }
    if (keep) for (const [bn, q] of ANIM) { const ours = bn.quaternion.clone(); bn.quaternion.copy(q).slerp(ours, w); }
    ANIM.clear();
  }

  const api = {
    get active() { return !!st.plan; },
    get plan() { return st.plan; },
    get t() { return st.t; },
    get rec() { return st.rec; },
    get blinkLog() { return st.blinkLog; },
    get scale() { return SC; },          // model units per metre
    get reachM() { return reach / SC; }, // shoulder→wrist reach in metres
    level: t => levelAt(st.an, t),
    // so: { t: start time in the audio (s), clock: () => audio time, look: Vector3 | (out)=>Vector3 interlocutor, plan }
    start(an, text, so = {}) {
      st.an = an; st.plan = so.plan || planTalk(an, text, { seed: so.seed }); st.t = so.t || 0; st.clock = so.clock || null; st.look = so.look || null; st.bi = 0;
      while (st.bi < st.plan.blinks.length && st.plan.blinks[st.bi].t < st.t) st.bi++;
      const L = life(); if (L) L.audioGest = true;
      const f = face(); if (f && f.drive) f.drive({ look: st.look, gaze: st.gz });
      const m = mouth(); if (m && m.audio) m.audio({ env: mt => levelAt(an, mt + (so.mouthOffset || 0)), voiced: st.plan.phrases.map(p => [p.t0, p.t1]) });
      return st.plan;
    },
    stop() {
      st.plan = null; st.an = null; st.gz.on = false;
      const L = life(); if (L) L.audioGest = false;
      const f = face(); if (f && f.drive) f.drive(null);
      const m = mouth(); if (m && m.audio) m.audio(null);
    },
    update(dt) {
      if (!dt || dt <= 0) return;
      dt = Math.min(dt, 0.1);
      // clock: audio time while playing; null = ended naturally (keep integrating: retraction); NaN = interrupted → stop
      const c = st.plan && st.clock ? st.clock() : null;
      if (st.plan && Number.isNaN(c)) api.stop();
      st.t = Number.isFinite(c) && c > 0 ? c : st.t + dt;
      const pl = st.plan;
      if (pl && st.t > pl.end + 1.6) api.stop();
      const ik = o.rest === 'ik';
      st.W += ((ik || st.plan ? 1 : 0) - st.W) * (1 - Math.exp(-dt * (st.plan || ik ? 5 : 3.2)));   // B线：句末收勢放慢，不突然彈回動畫姿勢
      if (!ik && st.W < 0.003) return;
      if (o.reset) for (const r of RESET) r.b.quaternion.copy(r.q);
      const e = evalPlan(st.t), W = st.W, t = st.t;
      frame(_L, _U, _F, _U.set(0, 1, 0));
      // ---- spine: forward lean ∝ energy, weight-shift sway, breathing (chest rises in pauses)
      const lean = stepSpring(st.lean, [e.lean], 3.2, 1, dt)[0];
      const sway = 1.1 * Math.sin(t * 2 * Math.PI * 0.17 + st.phase) + 0.5 * Math.sin(t * 2 * Math.PI * 0.31 + 1.7 * st.phase);
      const twist = 0.9 * Math.sin(t * 2 * Math.PI * 0.11 + 0.6 * st.phase);
      const idleBreath = 0.35 * Math.sin(t * 2 * Math.PI * 0.27);
      const spineB = [B.Spine, B.Spine1, B.Spine2], frac = [0.3, 0.35, 0.35];
      spineB.forEach((bn, i) => {
        rotW(bn, _L, (lean - (i === 2 ? 1.1 * e.breath + idleBreath : 0)) * frac[i] * DEG * W);
        rotW(bn, _F, sway * frac[i] * DEG * W);
        rotW(bn, _U, twist * frac[i] * DEG * W);
      });
      // ---- neck / head: nods on stress, question tilt, follow the gaze avert (eyes lead: slower spring), stage head look
      const hav = stepSpring(st.headAv, [e.ay * 0.35, e.ap * 0.4], 6, 1, dt);   // head follows the eye avert ~1/3 (eyes lead)
      let ly = 0, lp = 0;
      if (o.headLook && st.look) {
        const p = typeof st.look === 'function' ? st.look(_hp) : _hp.copy(st.look);
        if (p) {
          wp(B.Head, _a); _D.copy(p).sub(_a).normalize();
          B.Head.getWorldQuaternion(_q); _c.copy(fHead).applyQuaternion(_q);
          ly = Math.atan2(_c.x * _D.z - _c.z * _D.x, _c.x * _D.x + _c.z * _D.z);   // + = toward her left (about +Y)
          ly = -ly; lp = Math.asin(clamp(_D.y, -1, 1)) - Math.asin(clamp(_c.y, -1, 1));
        }
      }
      const hl = stepSpring(st.headLook, [ly * 0.85 / DEG, lp * 0.6 / DEG], 5, 1, dt);
      const yawH = (hl[0] + hav[0]) * DEG * W, pitH = (e.nod - hl[1] - hav[1] + e.hp) * DEG * W, rollH = e.roll * DEG * W;
      for (const [bn, f] of [[B.Neck, 0.4], [B.Head, 0.6]]) { rotW(bn, _U, yawH * f); frame(_L, _U, _F, _U.set(0, 1, 0)); rotW(bn, _L, pitH * f); rotW(bn, _F, rollH * f); }
      // ---- shoulders: shrug + breath
      const br = 1.2 * e.breath + 0.4 * idleBreath;
      rotW(B.LeftShoulder, _F, (e.shrugL + br) * DEG * W);
      rotW(B.RightShoulder, _F, -(e.shrugR + br) * DEG * W);
      // ---- arms in chest space (after the spine moved)
      frame(_L, _U, _F, null);
      for (const s of ['L', 'R']) {
        const A = S[s], pose = e[s];
        const dist = Math.hypot(pose.p[0] - P_REST.p[0], pose.p[1] - P_REST.p[1], pose.p[2] - P_REST.p[2]);
        A.w += ((ik ? 1 : sstep(0.02, 0.12, dist) * W) - A.w) * (1 - Math.exp(-dt * 8));
        if (ik || A.w > 0.003) solveArm(A, pose, _U, _L, _F, dt, ik ? 1 : A.w);
      }
      // ---- eyes / blinks
      st.gz.on = !!st.plan; st.gz.yaw = e.ay; st.gz.pitch = e.ap;
      if (pl) while (st.bi < pl.blinks.length && pl.blinks[st.bi].t <= t) {
        const b = pl.blinks[st.bi++], f = face();
        const ok = f && f.blinkCue ? f.blinkCue('audio') : false; st.blinkLog.push({ t: +t.toFixed(3), plan: b.t, why: b.why, ok });
      }
      if (st.rec) st.rec.push({ t: +t.toFixed(4), L: [...S.L.rec].map(v => +v.toFixed(4)), R: [...S.R.rec].map(v => +v.toFixed(4)), nod: +e.nod.toFixed(2), ay: +e.ay.toFixed(2), ap: +e.ap.toFixed(2), hy: +((hl[0] + hav[0])).toFixed(2), lean: +lean.toFixed(2) });
    },
  };
  return api;
}

// ============================================================ metrics (stroke apex vs. acoustic peak, from the recorded hand path)
export function measureStrokes(plan, rec) {
  const out = [];
  for (const s of plan.strokes) {
    for (const hand of [s.hand]) {
      const K = plan.keys[hand], ki = K.findIndex(k => k.tag === 'apex' && Math.abs(k.t - s.apex) < 0.02);
      if (ki < 1) continue;
      const r0 = K[ki - 1].pose.p, r1 = K[ki].pose.p, dv = r1.map((v, i) => v - r0[i]), dl = Math.hypot(...dv) || 1;
      const nxt = K[ki + 1] ? K[ki + 1].t : s.apex + 0.3;
      let best = -1e9, bt = null;
      for (const f of rec) {
        if (f.t < s.apex - 0.2 || f.t > Math.min(nxt, s.apex + 0.2)) continue;
        const p = f[hand], pr = ((p[0] - r0[0]) * dv[0] + (p[1] - r0[1]) * dv[1] + (p[2] - r0[2]) * dv[2]) / dl;
        if (pr > best) { best = pr; bt = f.t; }
      }
      out.push({ hand, kind: s.kind, main: s.main, peak: s.peak, apexPlan: s.apex, apexKin: bt, offsetMs: bt == null ? null : Math.round((bt - s.peak) * 1000), amp: s.amp, travel: +best.toFixed(3) });
    }
  }
  return out;
}

// B线：主角/任意 actor 的薄封裝（複用 makeTalkGesture + analyseUrl，非空殼）。
// 回傳 null 表示骨架不合（非 mixamo 命名）；startFromVoice 內部分析音頻，分析完若已被新句/stop 取代就丟棄。
export function attachTalkGesture(model, actor = null, o = {}) {
  const tg = makeTalkGesture(model, actor, { rest: 'anim', ...o });
  if (!tg) return null;
  let token = 0;
  return {
    get active() { return tg.active; },
    get plan() { return tg.plan; },
    get t() { return tg.t; },
    async startFromVoice(url, text, so = {}) {
      const my = ++token;
      const an = await analyseUrl(url);
      if (my !== token) return null;   // 期間 stop() 或新一句：不把舊手勢貼到新台詞上
      return tg.start(an, text, so);
    },
    start: (an, text, so) => { token++; return tg.start(an, text, so); },
    stop() { token++; tg.stop(); },
    update: dt => tg.update(dt),
    level: t => tg.level(t),
  };
}
