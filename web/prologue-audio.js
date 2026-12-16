// prologue-audio.js — 序章的声音（全部 WebAudio 合成，没有音频文件）
//   环境：荧光灯 120 Hz 嗡鸣、通风管低频、雨（室内是隔着墙的闷雨）、远处机房
//   事件：外侧锁舌、钢块在槽里擦过 / 撞挡块、杯里的水颤、下层三次等距沉响、
//         内线 / 对讲机的“咔嚓”、布车轮子滚动 + 撞挡条、钥匙串、沉重的门回弹、
//         支杆入槽、铁丝网哗啦、布被扯破、白车引擎、赤脚的脚步
//   念力：蓄力的嗡鸣（越蓄越高），推出去的气浪；透支时耳鸣 + 整体低通（“听觉收窄”）
import { audioCore } from './sfx.js';

export function createPrologueAudio() {
  const A = audioCore();
  if (!A) return null;
  const { ctx, master, verb, noiseBuf } = A;
  const out = ctx.createGain(); out.gain.value = 0.9;
  const narrow = ctx.createBiquadFilter(); narrow.type = 'lowpass'; narrow.frequency.value = 18000; narrow.Q.value = 0.5;
  out.connect(narrow).connect(master);
  const wet = ctx.createGain(); wet.gain.value = 0.5; narrow.connect(wet).connect(verb);
  const now = () => ctx.currentTime;
  let evDest = out;   // R3：一次性事件默认出口（电平校准时临时换成该事件的校准增益，见 LEVELS）
  // R2：分层开关（默认全开）。levelkit 用 configure() 按关卡覆盖；序章不调新方法 / 不传 s.amb 时行为和原来一样
  //   ambience：环境底噪三档 · ducking：对白时环境层压低 · duckLevel：压到多少 · materials：脚步分材质 · events：新增的关键事件音
  const opts = { ambience: true, ducking: true, duckLevel: 0.45, materials: true, events: true, levels: null };   // R3 levels：电平校准表名（null = 不校准，序章默认）
  const bedBus = ctx.createGain(); bedBus.gain.value = 1; bedBus.connect(out);   // 所有循环环境层走这条总线（ducking 压它）；一次性事件仍直接进 out，不被压
  const ownSrc = [];   // R2 新增层的声源：关卡结束 dispose() 时停掉（原有层不动）
  const jit = () => 0.85 + Math.random() * 0.3;

  const noiseSrc = (loop = true) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = loop; return s; };
  const env = (g, t0, a, peak, d) => { g.gain.cancelScheduledValues(t0); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d); };
  function burst({ t = 0, type = 'bandpass', f0 = 2000, f1 = 800, q = 1, gain = 0.5, a = 0.002, d = 0.2, dest = evDest, rate = 1 }) {
    const t0 = now() + t, s = noiseSrc(false); s.playbackRate.value = rate * (0.9 + Math.random() * 0.2);
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + a + d);
    const g = ctx.createGain(); env(g, t0, a, gain, d);
    s.connect(f).connect(g).connect(dest); s.start(t0, Math.random() * 0.5, a + d + 0.1);
  }
  function tone({ t = 0, f0 = 440, f1 = f0, type = 'sine', gain = 0.3, a = 0.003, d = 0.3, dest = evDest }) {
    const t0 = now() + t, o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(15, f1), t0 + a + d);
    const g = ctx.createGain(); env(g, t0, a, gain, d); o.connect(g).connect(dest); o.start(t0); o.stop(t0 + a + d + 0.05);
  }

  // ---------------------------------------------------------------- beds（循环的环境层，按场景淡入淡出）
  const beds = {};
  // R3：每层后面串一个校准增益 trims[name]（默认 1；只有 configure({ levels }) 时才改），fade() 的值和合成都不动
  const trims = {};
  function bed(name, build, dest = bedBus) { const tr = ctx.createGain(); tr.gain.value = 1; tr.connect(dest); const g = ctx.createGain(); g.gain.value = 0; g.connect(tr); build(g); beds[name] = g; trims[name] = tr; }
  bed('hum', g => {                                    // 荧光灯：120 Hz + 谐波，带一点电流噪声
    for (const [f, a] of [[120, 0.05], [240, 0.025], [360, 0.012], [480, 0.008]]) { const o = ctx.createOscillator(); o.frequency.value = f; const og = ctx.createGain(); og.gain.value = a; o.connect(og).connect(g); o.start(); }
    const n = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 6000; f.Q.value = 2; const ng = ctx.createGain(); ng.gain.value = 0.006; n.connect(f).connect(ng).connect(g); n.start();
  });
  bed('hvac', g => {                                   // 通风管：低沉的气流
    const n = noiseSrc(); n.playbackRate.value = 0.5; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; const ng = ctx.createGain(); ng.gain.value = 0.35; n.connect(f).connect(ng).connect(g); n.start();
    const o = ctx.createOscillator(); o.frequency.value = 47; const og = ctx.createGain(); og.gain.value = 0.05; o.connect(og).connect(g); o.start();
  });
  let rainF = null;
  bed('rain', g => {                                   // 雨：宽带 + 高频的“沙沙”；室内时被低通闷住
    const n = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 9000; rainF = f;
    const ng = ctx.createGain(); ng.gain.value = 0.32; n.connect(f).connect(ng).connect(g); n.start();
    const n2 = noiseSrc(); n2.playbackRate.value = 1.7; const f2 = ctx.createBiquadFilter(); f2.type = 'highpass'; f2.frequency.value = 3000; const g2 = ctx.createGain(); g2.gain.value = 0.06; n2.connect(f2).connect(g2).connect(f); n2.start();
  });
  let engO = null, engF = null, engG = null;
  bed('engine', g => {                                 // 白车引擎：锯齿波 + 低通，转速随车速
    engO = ctx.createOscillator(); engO.type = 'sawtooth'; engO.frequency.value = 38;
    const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 19;
    engF = ctx.createBiquadFilter(); engF.type = 'lowpass'; engF.frequency.value = 260; engF.Q.value = 3;
    engG = ctx.createGain(); engG.gain.value = 0.5;
    const g2 = ctx.createGain(); g2.gain.value = 0.25;
    engO.connect(engF); o2.connect(g2).connect(engF); engF.connect(engG).connect(g); engO.start(); o2.start();
  });
  let tkO = null, tkO2 = null, tkG = null, tkTrem = null;
  bed('tk', g => {                                     // 念力的嗡鸣
    tkO = ctx.createOscillator(); tkO.type = 'sine'; tkO.frequency.value = 70;
    tkO2 = ctx.createOscillator(); tkO2.type = 'triangle'; tkO2.frequency.value = 141;
    tkG = ctx.createGain(); tkG.gain.value = 0.5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 6; tkTrem = ctx.createGain(); tkTrem.gain.value = 0.15; lfo.connect(tkTrem).connect(tkG.gain); lfo.start();
    tkO.connect(tkG); const g2 = ctx.createGain(); g2.gain.value = 0.35; tkO2.connect(g2).connect(tkG); tkG.connect(g); tkO.start(); tkO2.start();
  });
  let ringG = null;
  bed('ring', g => {                                   // 透支时的耳鸣
    const o = ctx.createOscillator(); o.frequency.value = 6800; ringG = ctx.createGain(); ringG.gain.value = 0.04; o.connect(ringG).connect(g); o.start();
  });
  let heartT = 0;
  bed('crickets', g => {                               // 秋夜的虫鸣：几只不同频率的蟋蟀，各自的节奏
    for (const [f, r] of [[4300, 7.3], [4700, 5.1], [3900, 9.2]]) {
      const o = ctx.createOscillator(); o.frequency.value = f; const og = ctx.createGain(); og.gain.value = 0;
      const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = r; const lg = ctx.createGain(); lg.gain.value = 0.012;
      lfo.connect(lg).connect(og.gain); o.connect(og).connect(g); o.start(); lfo.start();
    }
  });
  bed('wind', g => {                                   // 林子里的风：低频起伏的噪声
    const n = noiseSrc(); n.playbackRate.value = 0.4; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 380; f.Q.value = 0.6;
    const ng = ctx.createGain(); ng.gain.value = 0.28; const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13; const lg = ctx.createGain(); lg.gain.value = 0.18; lfo.connect(lg).connect(ng.gain); lfo.start();
    n.connect(f).connect(ng).connect(g); n.start();
  });
  bed('tv', g => {                                     // 楼上的电视：闷着的人声频段
    const n = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 650; f.Q.value = 1.4; const ng = ctx.createGain(); ng.gain.value = 0.06;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 3.1; const lg = ctx.createGain(); lg.gain.value = 0.05; lfo.connect(lg).connect(ng.gain); lfo.start();
    n.connect(f).connect(ng).connect(g); n.start();
  });
  // ---------------------------------------------------------------- R2：环境底噪三档（室内 / 室外 / 雨夜林道）+ 电话线路
  const ambG = ctx.createGain(); ambG.gain.value = 1; ambG.connect(bedBus);   // ambLevel()：剧情要“全静”时单独压这一层（不影响 rain / wind 这些原有层）
  const keep = n => { ownSrc.push(n); n.start(); return n; };
  bed('amb_in', g => {                                 // 室内：房间底噪（很低的空气声）+ 冰箱 / 暖气的 60 Hz 微嗡
    const n = noiseSrc(); n.playbackRate.value = 0.35; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 170; const ng = ctx.createGain(); ng.gain.value = 0.22; n.connect(f).connect(ng).connect(g); keep(n);
    for (const [fr, a] of [[60, 0.006], [120, 0.003]]) { const o = ctx.createOscillator(); o.frequency.value = fr; const og = ctx.createGain(); og.gain.value = a; o.connect(og).connect(g); keep(o); }
  }, ambG);
  bed('amb_out', g => {                                // 室外夜：远处空气流动（很慢地起伏）+ 极弱的树叶沙沙
    const n = noiseSrc(); n.playbackRate.value = 0.5; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; const ng = ctx.createGain(); ng.gain.value = 0.1;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 0.05; lfo.connect(lg).connect(ng.gain); keep(lfo);
    n.connect(f).connect(ng).connect(g); keep(n);
    const n2 = noiseSrc(); n2.playbackRate.value = 1.3; const f2 = ctx.createBiquadFilter(); f2.type = 'highpass'; f2.frequency.value = 5200; const g2 = ctx.createGain(); g2.gain.value = 0.008; n2.connect(f2).connect(g2).connect(g); keep(n2);
  }, ambG);
  bed('amb_rain', g => {                               // 雨夜林道：雨打树叶（中频宽带）+ 远处低频雨幕；树上滴下来的水由 update() 随机点
    const n = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.5; const ng = ctx.createGain(); ng.gain.value = 0.2; n.connect(f).connect(ng).connect(g); keep(n);
    const n2 = noiseSrc(); n2.playbackRate.value = 0.3; const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 130; const g2 = ctx.createGain(); g2.gain.value = 0.16; n2.connect(f2).connect(g2).connect(g); keep(n2);
  }, ambG);
  bed('line', g => {                                   // 电话线路：话带内嘶声 + 50 Hz 交流声 + 线那头的喘气（0.38 Hz 起伏）；直接进 out，不跟对白 ducking（它本身就是戏）
    const n = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.6; const ng = ctx.createGain(); ng.gain.value = 0.035; n.connect(f).connect(ng).connect(g); keep(n);
    const o = ctx.createOscillator(); o.frequency.value = 50; const og = ctx.createGain(); og.gain.value = 0.004; o.connect(og).connect(g); keep(o);
    const b = noiseSrc(); b.playbackRate.value = 0.8; const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 950; bf.Q.value = 0.9; const bg = ctx.createGain(); bg.gain.value = 0.03;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.38; const lg = ctx.createGain(); lg.gain.value = 0.03; lfo.connect(lg).connect(bg.gain); keep(lfo);
    b.connect(bf).connect(bg).connect(g); keep(b);
  }, out);
  const fade = (name, v, tc = 0.4) => { const g = beds[name]; if (g) g.gain.setTargetAtTime(v, now(), tc); };
  const AMB_BEDS = ['amb_in', 'amb_out', 'amb_rain'];
  const AMB = { indoor: ['amb_in', 0.55], outdoor: ['amb_out', 0.6], rain: ['amb_out', 0.45], rainwoods: ['amb_rain', 0.7] };   // 档位 → [层, 音量]
  let ambKind = null, dripT = 0, duckEnd = 0;
  function setAmb(kind) {
    if (kind === ambKind) return; ambKind = kind;
    const w = AMB[kind];
    for (const b of AMB_BEDS) fade(b, w && w[0] === b ? w[1] : 0, 0.9);
  }
  // 脚步材质（合成噪声，无采样）；tile / wet 沿用原来的两档（实验室地砖 / 湿柏油）
  const STEP = {
    wood(k) { const j = jit(); tone({ f0: 115 * j, f1: 80, gain: 0.06 * k, d: 0.06 }); burst({ type: 'bandpass', f0: 700 * j, f1: 380, q: 1.4, gain: 0.07 * k, d: 0.06 }); if (Math.random() < 0.08) burst({ t: 0.03, type: 'bandpass', f0: 520, f1: 640, q: 16, gain: 0.025 * k, a: 0.04, d: 0.25 }); },   // 木地板：空心闷响 + 偶尔一声地板吱
    concrete(k) { const j = jit(); burst({ type: 'lowpass', f0: 1700 * j, f1: 320, gain: 0.1 * k, d: 0.05 }); burst({ t: 0.006, type: 'highpass', f0: 3800, f1: 3000, q: 0.7, gain: 0.02 * k, d: 0.03 }); burst({ t: 0.025, type: 'bandpass', f0: 900, f1: 600, q: 1, gain: 0.015 * k, d: 0.08 }); },   // 水泥（车库）：硬、短，带一点砂粒和空间回声
    grass(k) { const j = jit(); burst({ type: 'lowpass', f0: 600 * j, f1: 180, gain: 0.07 * k, d: 0.07 }); burst({ t: 0.01, type: 'highpass', f0: 2600, f1: 1800, q: 0.5, gain: 0.04 * k, a: 0.01, d: 0.13 }); },   // 草地：软落地 + 草叶擦过
    asphalt(k) { const j = jit(); burst({ type: 'lowpass', f0: 1400 * j, f1: 300, gain: 0.13 * k, d: 0.06 }); burst({ t: 0.004, type: 'highpass', f0: 4200, f1: 3000, q: 0.7, gain: 0.02 * k, d: 0.025 }); },   // 干柏油
    mud(k) { const j = jit(); burst({ type: 'lowpass', f0: 650 * j, f1: 140, gain: 0.18 * k, d: 0.13 }); burst({ t: 0.03, type: 'bandpass', f0: 320, f1: 900, q: 3, gain: 0.05 * k, a: 0.04, d: 0.12 }); if (Math.random() < 0.5) burst({ t: 0.015, type: 'highpass', f0: 3200, f1: 2200, q: 0.6, gain: 0.03 * k, d: 0.1 }); },   // 林子里的泥：闷、吸脚，一半的步子踩到湿落叶
  };

  // ---------------------------------------------------------------- 一次性事件
  const ev = {
    // 任务失败（GTA 5 式）：一记低沉的鼓 + 两条往下滑的合成音 + 一阵往下扫的风声，最后再一声闷响
    missionFail() {
      tone({ f0: 70, f1: 34, gain: 1.0, a: 0.005, d: 1.8 });
      tone({ f0: 140, f1: 70, gain: 0.35, a: 0.005, d: 0.9 });
      burst({ type: 'lowpass', f0: 1800, f1: 120, gain: 0.55, a: 0.01, d: 1.2 });
      tone({ t: 0.08, f0: 392, f1: 196, type: 'sawtooth', gain: 0.12, a: 0.05, d: 1.6 });
      tone({ t: 0.08, f0: 466, f1: 233, type: 'sawtooth', gain: 0.08, a: 0.05, d: 1.6 });
      tone({ t: 0.9, f0: 55, f1: 41, gain: 0.6, a: 0.01, d: 2.2 });
    },
    lockClick() { burst({ f0: 4200, f1: 2500, q: 3, gain: 0.5, d: 0.03 }); tone({ t: 0.02, f0: 180, f1: 90, gain: 0.3, d: 0.12 }); burst({ t: 0.05, type: 'lowpass', f0: 600, f1: 200, gain: 0.4, d: 0.12 }); },
    doorOpen() { burst({ type: 'bandpass', f0: 300, f1: 900, q: 5, gain: 0.12, a: 0.2, d: 0.6 }); burst({ t: 0.05, f0: 3800, f1: 2000, q: 2, gain: 0.25, d: 0.05 }); },
    doorShut() { tone({ f0: 90, f1: 50, gain: 0.5, d: 0.35 }); burst({ type: 'lowpass', f0: 900, f1: 120, gain: 0.6, d: 0.3 }); },
    scrape(k = 1) { burst({ type: 'bandpass', f0: 2600 + 800 * k, f1: 1400, q: 7, gain: 0.08 + 0.1 * k, a: 0.02, d: 0.35 + 0.3 * k }); burst({ type: 'bandpass', f0: 5200, f1: 3800, q: 10, gain: 0.03 * k, a: 0.03, d: 0.5 }); },
    clang(k = 1) { for (const f of [930, 1430, 2210, 3150]) tone({ f0: f, f1: f * 0.995, gain: 0.08 * k, d: 0.5 + Math.random() * 0.3 }); burst({ f0: 3000, f1: 1500, q: 1, gain: 0.25 * k, d: 0.04 }); },
    thud() {                                          // 下层传来的沉响：低频冲击 + 楼板共振 + 碎响
      tone({ f0: 52, f1: 28, gain: 0.95, a: 0.01, d: 1.6 });
      tone({ f0: 96, f1: 60, gain: 0.35, a: 0.01, d: 0.8 });
      burst({ type: 'lowpass', f0: 400, f1: 60, gain: 0.7, a: 0.01, d: 1.2 });
      burst({ t: 0.08, type: 'bandpass', f0: 3000, f1: 2000, q: 4, gain: 0.03, d: 0.6 });
    },
    radio() { burst({ f0: 2200, f1: 1800, q: 1.5, gain: 0.18, d: 0.12 }); tone({ t: 0.0, f0: 1250, gain: 0.05, d: 0.08, type: 'square' }); burst({ t: 0.1, type: 'bandpass', f0: 1600, f1: 1500, q: 0.8, gain: 0.06, a: 0.02, d: 0.9 }); },
    radioEnd() { burst({ f0: 2600, f1: 1200, q: 1.5, gain: 0.2, d: 0.16 }); },
    keys(k = 1) { for (let i = 0; i < 7; i++) tone({ t: i * 0.05 + Math.random() * 0.04, f0: 3500 + Math.random() * 3000, gain: 0.05 * k, d: 0.12 + Math.random() * 0.1 }); },
    cartRoll(d = 1.6) { burst({ type: 'bandpass', f0: 180, f1: 140, q: 1, gain: 0.35, a: 0.1, d }); for (let i = 0; i < d / 0.11; i++) burst({ t: i * 0.11, f0: 1800, f1: 1200, q: 4, gain: 0.02, d: 0.03 }); },
    cartHit() { tone({ f0: 610, f1: 600, gain: 0.12, d: 0.9 }); tone({ f0: 1290, f1: 1280, gain: 0.07, d: 0.7 }); burst({ type: 'lowpass', f0: 1500, f1: 200, gain: 0.6, d: 0.2 }); },
    creak(len = 2) { burst({ type: 'bandpass', f0: 380, f1: 520, q: 18, gain: 0.08, a: 0.3, d: len }); burst({ type: 'bandpass', f0: 760, f1: 880, q: 22, gain: 0.03, a: 0.4, d: len * 0.8 }); },
    strutSeat() { tone({ f0: 1400, f1: 1350, gain: 0.12, d: 0.25 }); burst({ type: 'lowpass', f0: 2000, f1: 300, gain: 0.5, d: 0.1 }); tone({ t: 0.03, f0: 140, f1: 80, gain: 0.3, d: 0.2 }); },
    fence(k = 1) { for (let i = 0; i < 6; i++) burst({ t: i * 0.03 + Math.random() * 0.05, type: 'bandpass', f0: 2500 + Math.random() * 3000, f1: 1500, q: 6, gain: 0.06 * k, d: 0.25 }); burst({ type: 'lowpass', f0: 700, f1: 200, gain: 0.3 * k, d: 0.25 }); },
    tear() { burst({ type: 'highpass', f0: 2500, f1: 1800, q: 0.7, gain: 0.3, a: 0.01, d: 0.18, rate: 1.6 }); burst({ t: 0.06, type: 'highpass', f0: 3200, f1: 2000, q: 0.7, gain: 0.2, d: 0.1, rate: 1.8 }); },
    papers() { for (let i = 0; i < 4; i++) burst({ t: i * 0.07, type: 'highpass', f0: 4000, f1: 2500, q: 0.6, gain: 0.08, d: 0.1 }); },
    cupShake(k) { burst({ type: 'bandpass', f0: 5200, f1: 5000, q: 12, gain: 0.025 * k, d: 0.08 }); },
    step(outdoor, k = 1, mat) {
      // R2：第三个参数是材质（levelkit 按关卡 cfg.stepMat 给）；不给 / 关了 materials 时和原来一样按室内外两档
      if (mat && opts.materials) { if (STEP[mat]) return STEP[mat](k); if (mat === 'tile') outdoor = false; else if (mat === 'wet') outdoor = true; }
      // 仍是合成噪声（没有采样文件），只是把材质分开：每步音高 / 音量随机 ±15%
      const j = 0.85 + Math.random() * 0.3;
      if (outdoor) {
        // 湿柏油：闷的脚落地 + 更长的水花尾巴 + 偶尔一滴溅水
        burst({ type: 'lowpass', f0: 1200 * j, f1: 260, gain: 0.2 * k * j, d: 0.11 });
        burst({ t: 0.008, type: 'highpass', f0: 2800, f1: 1600, q: 0.6, gain: 0.065 * k, d: 0.14 + Math.random() * 0.05 });
        if (Math.random() < 0.35) burst({ t: 0.05 + Math.random() * 0.04, type: 'bandpass', f0: 3800, f1: 2600, q: 3, gain: 0.025 * k, d: 0.05 });
      } else {
        // 实验室 PVC 地砖（混凝土底）：脚跟闷响 + 脚掌轻拍（隔 40–55 ms）+ 很弱的墙面早反射（18 ms）+ 6% 概率鞋底吱一声
        tone({ f0: 150 * j, f1: 90, gain: 0.05 * k, d: 0.05 });
        burst({ type: 'bandpass', f0: 900 * j, f1: 480, q: 1.2, gain: 0.06 * k, d: 0.05 });
        burst({ t: 0.04 + Math.random() * 0.015, type: 'bandpass', f0: 1500 * j, f1: 900, q: 1.6, gain: 0.028 * k, d: 0.035 });
        burst({ t: 0.018, type: 'bandpass', f0: 800, f1: 500, q: 1.0, gain: 0.012 * k, d: 0.05 });
        if (Math.random() < 0.06) burst({ t: 0.05, type: 'bandpass', f0: 4200, f1: 3800, q: 14, gain: 0.012 * k, d: 0.06 });
      }
    },
    push(k = 1) { burst({ type: 'bandpass', f0: 300, f1: 1800, q: 0.8, gain: 0.25 * k, a: 0.05, d: 0.35 }); tone({ f0: 160, f1: 70, gain: 0.35 * k, d: 0.4 }); },
    slip() { tone({ f0: 900, f1: 180, gain: 0.15, d: 0.4, type: 'triangle' }); },
    sting() { tone({ f0: 55, f1: 54, gain: 0.5, a: 0.4, d: 2.6, type: 'sawtooth', dest: evDest }); tone({ f0: 82.4, f1: 82, gain: 0.25, a: 0.5, d: 2.4 }); },
    title() {                                          // 片头：低沉的合成器和弦（向 80 年代模拟合成器致敬）
      for (const [f, a] of [[55, 0.28], [82.4, 0.18], [110, 0.14], [164.8, 0.08], [220, 0.05]]) {
        const t0 = now(), o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
        const flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.setValueAtTime(200, t0); flt.frequency.linearRampToValueAtTime(1600, t0 + 3); flt.frequency.linearRampToValueAtTime(300, t0 + 6.5);
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(a, t0 + 1.5); g.gain.setValueAtTime(a, t0 + 4.5); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 7);
        o.connect(flt).connect(g).connect(out); o.start(t0); o.stop(t0 + 7.1);
      }
      // 琶音（C 大调分解：C E G B C）
      const notes = [130.8, 164.8, 196, 246.9, 261.6, 246.9, 196, 164.8];
      for (let i = 0; i < 24; i++) tone({ t: 0.6 + i * 0.22, f0: notes[i % 8] * 2, type: 'square', gain: 0.025, d: 0.2 });
    },
    heartbeat(k = 1) { tone({ f0: 60, f1: 40, gain: 0.35 * k, d: 0.16 }); tone({ t: 0.22, f0: 55, f1: 38, gain: 0.25 * k, d: 0.16 }); },
    // ---- 第一幕
    shutter() { burst({ f0: 5200, f1: 3000, q: 2, gain: 0.35, d: 0.03 }); burst({ t: 0.06, f0: 3800, f1: 2200, q: 2, gain: 0.25, d: 0.04 }); tone({ t: 0.09, f0: 900, f1: 300, gain: 0.05, d: 0.25, type: 'triangle' }); },
    phoneRing(n = 1) { for (let r = 0; r < n; r++) for (let i = 0; i < 20; i++) { tone({ t: r * 3 + i * 0.05, f0: 1300, gain: 0.08, d: 0.03, type: 'square' }); tone({ t: r * 3 + i * 0.05 + 0.025, f0: 1650, gain: 0.06, d: 0.02, type: 'square' }); } },
    phonePick() { burst({ type: 'lowpass', f0: 1500, f1: 300, gain: 0.35, d: 0.08 }); tone({ t: 0.05, f0: 350, gain: 0.02, d: 0.6 }); },
    breath() { burst({ type: 'bandpass', f0: 900, f1: 1500, q: 0.7, gain: 0.12, a: 0.25, d: 0.5 }); burst({ t: 0.9, type: 'bandpass', f0: 1400, f1: 700, q: 0.7, gain: 0.07, a: 0.1, d: 0.6 }); },
    static_(d = 0.6) { burst({ type: 'bandpass', f0: 2600, f1: 2400, q: 0.4, gain: 0.14, a: 0.02, d }); },
    dice() { for (let i = 0; i < 6; i++) burst({ t: i * 0.07 * (1 + i * 0.2), type: 'bandpass', f0: 2400 + Math.random() * 1500, f1: 1800, q: 4, gain: 0.12 / (1 + i * 0.4), d: 0.03 }); },
    tap(k = 1) { tone({ f0: 180, f1: 120, gain: 0.25 * k, d: 0.08 }); burst({ type: 'lowpass', f0: 1600, f1: 400, gain: 0.18 * k, d: 0.05 }); },
    drag() { burst({ type: 'bandpass', f0: 700, f1: 1100, q: 2, gain: 0.08, a: 0.05, d: 0.5 }); },
    knock() { for (let i = 0; i < 3; i++) { tone({ t: i * 0.2, f0: 120, f1: 80, gain: 0.45, d: 0.1 }); burst({ t: i * 0.2, type: 'lowpass', f0: 1200, f1: 300, gain: 0.3, d: 0.06 }); } },
    carDoor(open = true) { if (open) { burst({ f0: 2400, f1: 1500, q: 3, gain: 0.2, d: 0.05 }); burst({ t: 0.04, type: 'lowpass', f0: 600, f1: 200, gain: 0.15, d: 0.3 }); } else { tone({ f0: 80, f1: 45, gain: 0.6, d: 0.3 }); burst({ type: 'lowpass', f0: 1200, f1: 150, gain: 0.5, d: 0.25 }); } },
    engineStart() { burst({ type: 'bandpass', f0: 300, f1: 500, q: 3, gain: 0.25, a: 0.05, d: 0.8 }); tone({ t: 0.7, f0: 60, f1: 36, gain: 0.35, a: 0.05, d: 0.9, type: 'sawtooth' }); },
    wiper() { burst({ type: 'bandpass', f0: 1800, f1: 1300, q: 5, gain: 0.05, a: 0.05, d: 0.45 }); tone({ t: 0.48, f0: 220, f1: 160, gain: 0.05, d: 0.06 }); },
    recorder(on = true) { burst({ f0: on ? 2600 : 1900, f1: 1200, q: 3, gain: 0.25, d: 0.04 }); tone({ t: 0.02, f0: 140, f1: 100, gain: 0.15, d: 0.08 }); },
    bikeFall() { for (const f of [410, 690, 1180]) tone({ f0: f, f1: f * 0.98, gain: 0.06, d: 0.5 }); burst({ type: 'lowpass', f0: 1100, f1: 150, gain: 0.55, d: 0.35 }); for (let i = 0; i < 5; i++) burst({ t: 0.08 + i * 0.06, f0: 3000, f1: 2000, q: 2, gain: 0.04, d: 0.05 }); },
    gravel(k = 1) { for (let i = 0; i < 4; i++) burst({ t: i * 0.03, type: 'highpass', f0: 2500, f1: 1500, q: 0.8, gain: 0.05 * k, d: 0.05 }); },
    owl() { tone({ f0: 410, f1: 380, gain: 0.05, a: 0.08, d: 0.35 }); tone({ t: 0.55, f0: 400, f1: 360, gain: 0.04, a: 0.08, d: 0.5 }); },
    snap() { burst({ f0: 3200, f1: 1800, q: 2, gain: 0.3, d: 0.03 }); tone({ f0: 700, f1: 300, gain: 0.08, d: 0.07 }); },
    // ---- R2 关键事件（opts.events 关掉时退回原来的通用音 / 不响）
    squelch(open = true) {                            // 无线电：按键开口的短嘶 + 提示音；松键时一段噪声尾巴
      if (!opts.events) return;
      if (open) { burst({ type: 'highpass', f0: 1400, f1: 1200, q: 0.7, gain: 0.09, a: 0.004, d: 0.09 }); tone({ t: 0.01, f0: 1450, gain: 0.025, d: 0.05, type: 'square' }); }
      else { burst({ type: 'bandpass', f0: 2400, f1: 1600, q: 0.6, gain: 0.12, a: 0.005, d: 0.2 }); tone({ t: 0.02, f0: 1000, gain: 0.02, d: 0.05, type: 'square' }); }
    },
    torch(on = true) {                                // 手电推钮：塑料滑键“咔”+ 一点弹簧余音（开比关高一点）
      if (!opts.events) return ev.lockClick();
      burst({ f0: on ? 3400 : 2800, f1: 2000, q: 3, gain: 0.22, d: 0.015 }); tone({ t: 0.004, f0: on ? 2300 : 1900, f1: 1300, gain: 0.05, d: 0.025, type: 'triangle' }); burst({ t: 0.012, type: 'lowpass', f0: 900, f1: 250, gain: 0.08, d: 0.04 });
    },
    diceRoll(d = 1) {                                 // 骰子在木地板上一路滚：越来越密、越来越轻的棱角磕碰 + 很低的滚动底声
      if (!opts.events) return;
      const n = Math.round(9 * d);
      for (let i = 0; i < n; i++) { const u = i / n; burst({ t: d * (1 - Math.pow(1 - u, 1.6)), type: 'bandpass', f0: 1400 + Math.random() * 900, f1: 900, q: 3, gain: 0.07 * (1 - u * 0.8), d: 0.025 }); }
      burst({ type: 'lowpass', f0: 500, f1: 200, gain: 0.04, a: 0.05, d: d * 0.9 });
    },
  };

  // ---------------------------------------------------------------- R3 电平校准（只调电平，不动合成逻辑）
  //   configure({ levels: 'act1' }) 打开；不传 / null 时所有校准增益 = 1，序章行为完全不变。
  //   dB 值来自 combat_overhaul/chapter1_upgrade/audio_levels_r3.mjs 离线量测（BS.1770 K 计权，相对对白配音积分响度），
  //   目标：环境底噪 -18~-24 dB、事件音 -12~-18 dB、脚步 -20 dB 上下、对白时环境再压；前后值见 combat_overhaul/chapter1_upgrade/audio_r3.md
  const LEVELS = {
    act1: {
      duckLevel: 0.35,                                            // R2 0.45（-6.9 dB）→ 0.35（-9.1 dB）
      // A线：电话线路偏轻（R3 实测 -22.8 dB 相对对白）：line 2→6 dB，估算约 -18.8、峰值 -13.9→约 -9.9；ev.creak 24→27（-21.4→约 -18.4）。按 dB 增量线性估算，未试听；序章不传 levels，不受影响
      bed: { amb_in: 3, amb_out: 3, amb_rain: -12, line: 6 },    // 循环层（dB，乘在各层 fade 值之后）；crickets / wind / tv / hum / hvac 不动
      rainOut: -17.5, rainIn: 0, drip: -12,                         // 雨：室外直出（m04 雨夜林道 -2.9 dB）太响；室内闷雨在范围内不动
      ev: { dice: 18, diceRoll: 20, papers: 3, drag: 16, creak: 27, doorOpen: 10, knock: -2.5, keys: 6, phoneRing: 3, phonePick: 6, breath: 5, radio: 5, squelch: 5, torch: 12, lockClick: -4, shutter: 5, recorder: 3, 'carDoor:open': 10, 'carDoor:close': -10, engineStart: -9, wiper: 12, gravel: 5, bikeFall: -2, sting: -13 },
      step: { wood: 12, grass: 10, concrete: 16, tile: 14, wet: 4, mud: 12.5, asphalt: 15 },
    },
  };
  let LV = null;
  const dbK = v => Math.pow(10, (v || 0) / 20);
  const lvK = k => (LV && LV[k] != null ? dbK(LV[k]) : 1);
  const evG = {};
  const evKey = (k, a) => k === 'step' ? 'step:' + (a[2] && opts.materials ? a[2] : (a[0] ? 'wet' : 'tile')) : k === 'carDoor' ? (a[0] ? 'carDoor:open' : 'carDoor:close') : k;
  const evDb = key => !LV ? null : key.startsWith('step:') ? LV.step[key.slice(5)] : LV.ev[key];
  // 每个事件包一层：调用期间把 burst / tone 的默认出口换成该事件的校准增益（嵌套调用、没开校准、表里没有的事件照原样）
  for (const k of Object.keys(ev)) {
    const f = ev[k];
    ev[k] = function (...a) {
      if (!LV || evDest !== out) return f.apply(this, a);
      const key = evKey(k, a), db = evDb(key);
      if (db == null || db === 0) return f.apply(this, a);
      let g = evG[key]; if (!g) { g = evG[key] = ctx.createGain(); g.connect(out); }
      g.gain.value = dbK(db);
      evDest = g; try { return f.apply(this, a); } finally { evDest = out; }
    };
  }
  function applyLevels() {
    LV = (opts.levels && LEVELS[opts.levels]) || null;
    for (const [n, tr] of Object.entries(trims)) if (n !== 'rain') tr.gain.value = LV && LV.bed[n] != null ? dbK(LV.bed[n]) : 1;
  }

  return {
    ev, fade,
    // 每帧：念力蓄力 / 透支、雨声的室内外、引擎转速、心跳
    update(dt, s) {
      const t = now();
      tkO.frequency.setTargetAtTime(70 + s.charge * 120 + s.strain * 60, t, 0.05);
      tkO2.frequency.setTargetAtTime(141 + s.charge * 260, t, 0.05);
      tkTrem.gain.setTargetAtTime(0.1 + s.strain * 0.4, t, 0.1);
      fade('tk', s.tk ? 0.08 + s.charge * 0.22 : 0, 0.08);
      fade('ring', s.strain > 0.3 ? (s.strain - 0.3) * 0.25 : 0, 0.2);
      narrow.frequency.setTargetAtTime(18000 - s.strain * 16500, t, 0.15);
      if (rainF) rainF.frequency.setTargetAtTime(s.outdoor ? 9000 : 500, t, 0.6);
      if (trims.rain) trims.rain.gain.setTargetAtTime(LV ? dbK(s.outdoor ? LV.rainOut : LV.rainIn) : 1, t, 0.6);   // R3：雨的室内 / 室外分开校准（不校准时恒为 1）
      wet.gain.setTargetAtTime(s.outdoor ? 0.34 : 0.5, t, 0.8);   // 混响送量：室内保持原来的 0.5（小硬房间），室外空旷降到 0.34
      if (engO) { engO.frequency.setTargetAtTime(34 + s.vanSpeed * 7, t, 0.3); engF.frequency.setTargetAtTime(200 + s.vanSpeed * 60, t, 0.3); }
      fade('engine', s.vanGain || 0, 0.5);
      if (s.heart > 0) { heartT -= dt; if (heartT <= 0) { heartT = 0.85 - s.heart * 0.35; ev.heartbeat(s.heart); } }
      // R2：环境底噪档位（只有 levelkit 传 s.amb 时才管；序章不传，不受影响）
      if (s.amb !== undefined && opts.ambience) setAmb(s.amb);
      if (ambKind === 'rainwoods' && opts.ambience) { dripT -= dt; if (dripT <= 0) { dripT = 0.15 + Math.random() * 0.5; burst({ type: 'bandpass', f0: 2600 + Math.random() * 2400, f1: 1800, q: 5, gain: (0.012 + Math.random() * 0.02) * lvK('drip'), d: 0.04, dest: ambG }); } }
    },
    // ---- R2 新方法（原有接口 ev / fade / update / stopAll 不变）
    configure(o = {}) {
      Object.assign(opts, o);
      if ('levels' in o) { applyLevels(); if (LV && LV.duckLevel != null && !('duckLevel' in o)) opts.duckLevel = LV.duckLevel; }   // R3：校准表自带的 duckLevel（显式传 duckLevel 时以传入为准）
      if (!opts.ambience) { for (const b of AMB_BEDS) fade(b, 0, 0.3); ambKind = null; }
      if (!opts.ducking) { bedBus.gain.cancelScheduledValues(now()); bedBus.gain.setTargetAtTime(1, now(), 0.2); }
      return { ...opts };
    },
    // 对白 ducking：sec 秒内环境层压到 duckLevel，说完 0.4 s 时间常数回来；叠着说取最晚的结束时间
    duck(sec) {
      if (!opts.ducking || !(sec > 0)) return;
      const t = now(), g = bedBus.gain;
      duckEnd = Math.max(duckEnd, t + sec);
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else g.cancelScheduledValues(t);
      g.setTargetAtTime(opts.duckLevel, t, 0.08); g.setTargetAtTime(1, duckEnd, 0.4);
    },
    ambience(kind) { if (opts.ambience) setAmb(kind); },
    ambLevel(v, tc = 0.5) { ambG.gain.setTargetAtTime(v, now(), tc); },
    phoneLine(on) { fade('line', on ? 1 : 0, on ? 0.15 : 0.4); },
    dispose() { const t = now() + 1.2; for (const n of ownSrc) { try { n.stop(t); } catch (e) {} } ownSrc.length = 0; },
    stopAll() { for (const n of Object.keys(beds)) fade(n, 0, 0.3); narrow.frequency.setTargetAtTime(18000, now(), 0.2); },
  };
}
