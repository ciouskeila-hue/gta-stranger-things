// sfx.js — 合成音效（WebAudio，不用音频文件）：枪声、子弹掠过的“啪”声、
// 打中肉体的闷响、跳弹、弹壳落地。
//
// 枪声按真实物理做：
//   · 光比声音快：远处开枪先看到火光，按 距离 / 343 m/s 之后才听到；
//   · 越远越小、高频越少（空气吸收高频），近处是刺耳的爆裂，远处是闷的“砰”；
//   · 有一个程序生成的室外回声尾巴（卷积混响），枪声不会干巴巴地断掉。
let ctx = null, master = null, verb = null, noiseBuf = null;
// B线分層音量：weapon（槍聲/掠彈/換彈）/ impact（命中/跳彈/彈殼）/ world（虛空等環境事件）
// 預設全 1 = 原聽感；setSfxVolume 是總音量倍率（預設 1 → master 0.8，同舊版）
const LAYER_VOL = { weapon: 1, impact: 1, world: 1 };
let masterVol = 1;
const layerNodes = {};
function layerNode(name) {
  if (!layerNodes[name]) { const g = ctx.createGain(); g.gain.value = LAYER_VOL[name] ?? 1; g.connect(master); layerNodes[name] = g; }
  return layerNodes[name];
}
export function setSfxVolume(v) { masterVol = Math.max(0, Math.min(1.5, +v || 0)); if (master) master.gain.setTargetAtTime(0.8 * masterVol, ctx.currentTime, 0.03); return masterVol; }
export function setSfxLayerVolume(name, v) {
  if (!(name in LAYER_VOL)) return null;
  LAYER_VOL[name] = Math.max(0, Math.min(1.5, +v || 0));
  if (ctx && layerNodes[name]) layerNodes[name].gain.setTargetAtTime(LAYER_VOL[name], ctx.currentTime, 0.03);
  return LAYER_VOL[name];
}
export function getSfxVolumes() { return { master: masterVol, layers: { ...LAYER_VOL } }; }

function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.8 * masterVol;
  // 防爆音：近距离枪声峰值很高，压一下
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 6;
  comp.attack.value = 0.002; comp.release.value = 0.15;
  master.connect(comp).connect(ctx.destination);
  // 1 秒白噪声，所有噪声类声音共用
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // 室外回声：1.6 秒指数衰减的噪声脉冲，开头空一点（远处建筑反射回来要时间）
  const len = Math.floor(ctx.sampleRate * 1.6);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const ch = ir.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const early = t > 0.03 && t < 0.2 && Math.random() < 0.004 ? 2.5 : 1;   // 几次明显的早期反射
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-t * 3.6) * (t < 0.02 ? t / 0.02 : 1) * early;
    }
  }
  verb = ctx.createConvolver();
  verb.buffer = ir;
  const vg = ctx.createGain();
  vg.gain.value = 0.35;
  verb.connect(vg).connect(master);
  return ctx;
}
// 浏览器要求用户操作之后才能出声：第一次点击 / 按键时唤醒
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => ensure(), { capture: true });

function noise(t0, dur, { type = 'bandpass', f0 = 3000, f1 = 800, q = 0.7, gain = 1, attack = 0.001, decay = 0.1, dest } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t0);
  f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  src.connect(f).connect(g).connect(dest || master);
  src.start(t0, Math.random() * 0.4, dur + 0.05);
  return g;
}
function tone(t0, f0, f1, dur, gain, type = 'sine', dest) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(dest || master);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
// 按距离：延迟（声速）、音量、低通（空气吸收）
function bus(dist, pan = 0, layer = 'impact') {
  const delay = dist / 343;
  const g = ctx.createGain();
  // B线：近距離峰值軟限幅（dist<1 時原增益≈1，壓到 0.9 防爆；遠距離公式不變、不被淹沒）
  g.gain.value = Math.min(0.9, 1 / (1 + dist / 9));
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.max(900, 16000 / (1 + dist / 25));
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  const out = layerNode(layer);
  if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(lp).connect(p).connect(out); p.connect(verb); }
  else { g.connect(lp).connect(out); lp.connect(verb); }
  return { node: g, t0: ctx.currentTime + delay + 0.005 };
}

// 给其他模块（序章的环境声）用同一个音频上下文 / 总线 / 混响
export function audioCore() {
  if (!ensure()) return null;
  return { ctx, master, verb, noiseBuf, layers: { weapon: layerNode('weapon'), impact: layerNode('impact'), world: layerNode('world') }, setSfxVolume, setSfxLayerVolume, getSfxVolumes };
}

export const sfx = {
  // 手枪枪声
  gunshot(dist = 10, pan = 0) {
    if (!ensure()) return;
    const { node, t0 } = bus(dist, pan, 'weapon');
    noise(t0, 0.09, { type: 'highpass', f0: 2500, f1: 1200, q: 0.5, gain: 1.6, decay: 0.05, dest: node });     // 爆裂
    noise(t0, 0.35, { type: 'lowpass', f0: 5200, f1: 300, q: 0.9, gain: 1.4, attack: 0.0015, decay: 0.28, dest: node }); // 主体
    tone(t0, 160, 42, 0.18, 1.1, 'sine', node);                                                              // 胸口的冲击
    tone(t0, 95, 38, 0.32, 0.5, 'triangle', node);
  },
  // 子弹从身边飞过：超音速的“啪”+ 一点点呼啸
  crack(pan = 0) {
    if (!ensure()) return;
    const { node, t0 } = bus(0.5, pan, 'weapon');
    noise(t0, 0.03, { type: 'highpass', f0: 4500, f1: 3000, q: 0.6, gain: 1.2, decay: 0.018, dest: node });
    noise(t0 + 0.01, 0.18, { type: 'bandpass', f0: 2400, f1: 900, q: 6, gain: 0.25, attack: 0.01, decay: 0.15, dest: node });
  },
  // 打中肉体
  flesh(dist = 3) {
    if (!ensure()) return;
    const { node, t0 } = bus(dist);
    noise(t0, 0.12, { type: 'lowpass', f0: 900, f1: 160, q: 1.2, gain: 1.3, decay: 0.09, dest: node });
    tone(t0, 120, 55, 0.12, 0.6, 'sine', node);
  },
  // 打在墙 / 地上
  impact(dist = 10, hard = true) {
    if (!ensure()) return;
    const { node, t0 } = bus(dist);
    noise(t0, 0.08, { type: 'bandpass', f0: hard ? 3200 : 1100, f1: hard ? 1400 : 400, q: 1.3, gain: 0.7, decay: 0.06, dest: node });
  },
  ricochet(dist = 10) {
    if (!ensure()) return;
    const { node, t0 } = bus(dist);
    tone(t0, 3600 + Math.random() * 1500, 700, 0.42, 0.18, 'sine', node);
    noise(t0, 0.3, { type: 'bandpass', f0: 4000, f1: 1500, q: 8, gain: 0.15, decay: 0.25, dest: node });
  },
  // 弹壳落地：几声细碎的金属叮当
  casing(dist = 10) {
    if (!ensure()) return;
    const { node, t0 } = bus(dist);
    let t = t0 + 0.45 + Math.random() * 0.2;
    for (let i = 0; i < 3; i++) {
      tone(t, 4200 + Math.random() * 2400, 3800, 0.06, 0.12 / (i + 1), 'sine', node);
      t += 0.07 + Math.random() * 0.1;
    }
  },
  // 进入虚空：低沉的吸气一样的下沉声 + 一声水滴
  voidIn() {
    if (!ensure()) return;
    const t0 = ctx.currentTime + 0.01;
    noise(t0, 0.9, { type: 'lowpass', f0: 2400, f1: 120, q: 1.5, gain: 0.5, attack: 0.25, decay: 0.6, dest: layerNode('world') });
    tone(t0, 180, 46, 1.1, 0.35, 'sine', layerNode('world'));
    tone(t0 + 0.55, 1400, 520, 0.18, 0.12, 'sine', layerNode('world'));
  },
  voidOut() {
    if (!ensure()) return;
    const t0 = ctx.currentTime + 0.01;
    noise(t0, 0.7, { type: 'bandpass', f0: 200, f1: 2600, q: 0.9, gain: 0.45, attack: 0.3, decay: 0.35, dest: layerNode('world') });
    tone(t0, 60, 170, 0.6, 0.25, 'sine', layerNode('world'));
  },
  // 换弹匣
  reload(dist = 10) {
    if (!ensure()) return;
    const { node, t0 } = bus(dist, 0, 'weapon');
    noise(t0, 0.05, { type: 'bandpass', f0: 2200, f1: 1800, q: 3, gain: 0.4, decay: 0.04, dest: node });
    noise(t0 + 0.9, 0.05, { type: 'bandpass', f0: 1800, f1: 1500, q: 3, gain: 0.5, decay: 0.04, dest: node });
    noise(t0 + 1.4, 0.06, { type: 'bandpass', f0: 2600, f1: 2000, q: 3, gain: 0.6, decay: 0.05, dest: node });
  },
};
