// tests/night_test.js — 自动通关到指定阶段（PH，默认 m01-ride），停 4s 后依次套几组夜间环境光，各拍一张
const autoplay = require('./autoplay.js');
const VARS = [
  ['A_now', null],
  ['B', { hemi: 0.22, sky: 0x5f7088, gnd: 0x22241e, moon: 0.55 }],
  ['C', { hemi: 0.32, sky: 0x6f86a8, gnd: 0x262a24, moon: 0.9 }],
  ['D', { hemi: 0.42, sky: 0x7890b4, gnd: 0x2a2e28, moon: 1.3 }],
];
module.exports = async T => {
  const PH = process.env.PH || 'm01-ride';
  let t0 = 0, done = false;
  const sleep0 = T.sleep.bind(T);
  T.sleep = async ms => {
    await sleep0(ms); if (done) throw new Error('DONE');
    const ph = await T.ev(`window.__lvl && window.__lvl.phase`).catch(() => null);
    if (ph !== PH) return;
    if (!t0) t0 = Date.now();
    if (Date.now() - t0 < 4000) return;
    const base = await T.ev(`JSON.stringify(window.__lvl.S.ambOut)`);
    for (const [n, v] of VARS) {
      await T.ev(`(() => { const S = window.__lvl.S, b = ${base}; S.ambOut = Object.assign({}, b, ${JSON.stringify(v || {})}); return 1; })()`);
      await sleep0(900); await T.shot(n);
    }
    T.note({ base });
    done = true; throw new Error('DONE');
  };
  try { await autoplay(T); } catch (e) { if (!/DONE/.test(String(e))) T.note({ err: String(e).slice(0, 200) }); }
};
