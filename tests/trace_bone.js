// tests/trace_bone.js — 逐帧追一个人的骨骼突变：每帧比较骨骼局部旋转，单帧超过 TH 度就记下当时的动作 / 叠加 / 手势 / 站姿 / 够手 / 速度
//   用法：$env:WHO='乔伊斯'; $env:TH='12'; powershell -File tools\run_test.ps1 tr-m02 tests\trace_bone.js "http://127.0.0.1:8080/?act1=m02" 200
const autoplay = require('./autoplay.js');
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.cast && window.__lvl.cast.length)`, 120000);
  await T.ev(`(() => { const L = window.__lvl, WHO = ${JSON.stringify(process.env.WHO || '')}, TH = ${+(process.env.TH || 12)};
    const TR = window.__TR = { ev: [], t0: performance.now() }, prev = new Map();
    const names = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'armR', 'forearmL', 'forearmR', 'thighL', 'thighR', 'shinL', 'shinR'];
    let lastT = performance.now();
    const f = () => { requestAnimationFrame(f); const now = performance.now(), dt = now - lastT; lastT = now; if (!L.active) return;
      for (const a of L.cast) { if (!a.ok || !a.vis || (WHO && a.name !== WHO)) continue;
        const p = prev.get(a) || {}; const q = {};
        for (const n of names) { const b = a.bones[n]; if (!b) continue; q[n] = b.quaternion.clone();
          if (p[n] && dt < 80) { const ang = 2 * Math.acos(Math.min(1, Math.abs(q[n].dot(p[n])))) * 57.3;
            if (ang > TH && TR.ev.length < 300) { const M = a.motion || {}, lf = M.lifeDebug || {};
              TR.ev.push({ t: +((now - TR.t0) / 1000).toFixed(2), who: a.name, n, ang: +ang.toFixed(1), dt: +dt.toFixed(0), ph: L.phase, cine: !!L.inCine, play: M.playing, w: M.weights && Object.fromEntries(Object.entries(M.weights).map(([k, v]) => [k, +v.toFixed(2)])),
                ov: M.overlay, ovW: M.overlayWeight != null ? +M.overlayWeight.toFixed(2) : null, g: lf.gesture, gW: lf.gW, st: lf.stance, sW: lf.sW, sp: +(a.speed || 0).toFixed(2),
                rw: M.life && M.life.reachW ? [M.life.reachW('L'), M.life.reachW('R')].map(v => +v.toFixed(2)) : null, talk: lf.talking, sub: ((L.el && L.el.sub && L.el.sub.innerText) || '').slice(0, 16) }); } } }
        prev.set(a, q); } };
    requestAnimationFrame(f); return 1; })()`);
  const tap0 = T.tap.bind(T); T.tap = (k, ms) => k === 'Backspace' ? T.sleep(ms || 40) : tap0(k, ms);
  try { await autoplay(T); } catch (e) { T.note({ apErr: String(e).slice(0, 200) }); }
  T.note({ trace: await T.ev(`window.__TR.ev`) });
};
