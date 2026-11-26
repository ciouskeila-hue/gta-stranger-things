// tests/cu_scene.js — 过场近景通查（m02 / m03 / m04 / m05 都能用）：过场照常播（不跳），自动通关推进
//   · 每换一个镜头 0.7 s 后拍一张原镜头（对话、表情、看向谁）
//   · 有人在打电话 / 对讲机（radio 动作）、伸手够东西（reach）、坐下 / 起身、弯腰动作时，临时换近景拍一张再换回去
//   用法：powershell -File tools\run_test.ps1 cu-m02 tests\cu_scene.js "http://127.0.0.1:8080/?act1=m02" 200
const autoplay = require('./autoplay.js');
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.shot && window.__lvl.cast && window.__lvl.cast.length)`, 120000);
  await T.ev(`(() => { const L = window.__lvl, C = L.scene.position.constructor, V = (x, y, z) => new C(x, y, z);
    const CU = window.__CU = { n: 0, t: performance.now() };
    const o = L.shot; L.shot = function (s) { CU.n++; CU.t = performance.now(); return o.apply(this, arguments); };
    const yawF = a => { const y = a.root.rotation.y; return V(Math.sin(y), 0, Math.cos(y)); };
    const yawR = a => { const y = a.root.rotation.y; return V(Math.cos(y), 0, -Math.sin(y)); };
    const cams = {
      face: a => { const h = a.head(V()); return { pos: h.clone().addScaledVector(yawF(a), 0.75).addScaledVector(yawR(a), -0.3).add(V(0, 0.02, 0)), look: h, mm: 45 }; },
      upper: a => { const h = a.head(V()); return { pos: h.clone().addScaledVector(yawF(a), 1.1).addScaledVector(yawR(a), 0.8).add(V(0, -0.1, 0)), look: h.clone().add(V(0, -0.35, 0)), mm: 32 }; },
      side: a => { const h = a.head(V()); return { pos: h.clone().addScaledVector(yawR(a), 1.6).addScaledVector(yawF(a), 0.4).add(V(0, -0.5, 0)), look: h.clone().add(V(0, -0.6, 0)).addScaledVector(yawF(a), 0.2), mm: 28 }; },
    };
    window.__cuOn = (k, name) => { const a = L.cast.find(c => c.name === name); if (!a) return 0; const c = cams[k](a); if (!L.__cuSave) L.__cuSave = { shots: L.shots, mode: L.camMode };
      L.shots = { pos: c.pos, look: c.look, pos2: c.pos, look2: c.look, mm: c.mm, mm2: c.mm, dur: 999, t: 0, ap: 0.25, ap2: 0.25 }; L.camMode = 'cine'; L.applyShot(0); return 1; };
    window.__cuOff = () => { const s = L.__cuSave; if (s) { if (L.shots && L.shots.dur === 999) { L.shots = s.shots; L.camMode = s.mode; } L.__cuSave = null; } return 1; };
    window.__st = () => ({ n: CU.n, age: performance.now() - CU.t, phase: L.phase, cine: L.inCine,
      acts: L.cast.filter(a => a.ok && a.vis && a.motion).map(a => { const M = a.motion, lf = M.life; return { who: a.name, play: M.playing, aw: +(M.weights.action || 0).toFixed(2), rw: lf && lf.reachW ? Math.max(lf.reachW('L'), lf.reachW('R')) : 0 }; }) });
    return 1; })()`);
  const sleep0 = T.sleep.bind(T), tap0 = T.tap.bind(T);
  T.tap = (k, ms) => k === 'Backspace' ? sleep0(ms || 40) : tap0(k, ms);
  const cu = async (name, k, who) => { const ok = await T.ev(`window.__cuOn(${JSON.stringify(k)}, ${JSON.stringify(who)})`).catch(() => 0); if (!ok) return; await sleep0(90); await T.shot(name).catch(() => {}); await T.ev(`window.__cuOff()`).catch(() => {}); };
  const seen = new Set(); let lastN = 0, shots = 0, stop = false;
  const poll = (async () => { while (!stop && shots < 70) {
    await sleep0(90);
    const s = await T.ev(`window.__st()`).catch(() => null); if (!s) continue;
    if (s.cine && s.n > lastN && s.age > 700) { lastN = s.n; shots++; await T.shot(`${s.phase}-shot${s.n}`).catch(() => {}); }
    for (const a of s.acts) {
      const tag = a.play && a.aw > 0.6 ? a.play : a.rw > 0.9 ? 'reach' : null;
      if (!tag) continue;
      const key = a.who + ':' + tag + ':' + s.phase; if (seen.has(key)) continue; seen.add(key);
      shots += 3; await T.shot(`${s.phase}-${tag}-def`).catch(() => {}); await cu(`${s.phase}-${tag}-upper`, 'upper', a.who); await cu(`${s.phase}-${tag}-side`, 'side', a.who);
    }
  } })();
  try { await autoplay(T); } catch (e) { T.note({ apErr: String(e).slice(0, 200) }); }
  stop = true; await poll;
};
