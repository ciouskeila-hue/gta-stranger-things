// tests/aaa_slam.js — 第 3 项：麦克越过 DM 屏风拍怪物 / 推怪物时，手臂有没有穿过屏风
//   每 0.1 s 量一次：麦克手臂（上臂 / 前臂 / 手）的蒙皮顶点有多少落进屏风板里（正向），屏风板上的采样点有多少落进手臂里（反向）
//   在拍怪物、推怪物的过程中各拍几张（默认机位 + 手臂左右侧近景）
//   用法：powershell -File tools\run_test.ps1 aaa-slam tests\aaa_slam.js "http://127.0.0.1:8080/?act1=m01&world=0"
const autoplay = require('./autoplay.js');
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.shot && window.__lvl.cast && window.__lvl.cast.length)`, 120000);
  // BASE=1：对照组，去掉 avoid / rise（等于改之前的伸手）
  if (process.env.BASE === '1') await T.ev(`(() => { const a = window.__lvl.cast.find(c => c.name === '麦克'); const o = a.reach.bind(a); a.reach = (s, t, op) => o(s, t, op ? { ...op, avoid: undefined, rise: undefined, lean: 0.45 } : op); return 1; })()`);
  await T.ev(`(() => { const L = window.__lvl, C = L.scene.position.constructor, V = (x, y, z) => new C(x, y, z);
    const by = n => L.cast.find(a => a.name === n);
    const scr = L.S.table.children.filter(m => m.isMesh && m.geometry.parameters && m.geometry.parameters.width === 0.26 && m.geometry.parameters.depth === 0.006);
    scr.forEach(m => m.geometry.computeBoundingBox());
    const PEN = window.__PEN = { max: 0, maxRev: 0, at: null, log: [], scr: scr.length };
    const armRe = /Arm|Hand|Shoulder/;
    let cache = null;
    const verts = a => { const out = []; a.model.updateMatrixWorld(true);
      a.model.traverse(m => { if (!m.isSkinnedMesh || !m.visible) return; const P = m.geometry.attributes.position, SI = m.geometry.attributes.skinIndex, SW = m.geometry.attributes.skinWeight;
        if (!cache) cache = new Map(); let idx = cache.get(m);
        if (!idx) { idx = []; for (let i = 0; i < P.count; i++) { let bi = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > bw) { bw = w; bi = SI.getComponent(i, k); } } if (armRe.test(m.skeleton.bones[bi].name)) idx.push(i); } cache.set(m, idx); }
        for (const i of idx) { const v = V().fromBufferAttribute(P, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); out.push(v); } });
      return out; };
    const _v = V();
    window.__penNow = () => { const a = by('麦克'); if (!a || !a.model) return null; const vs = verts(a); let fwd = 0, rev = 0;
      for (const m of scr) { m.updateMatrixWorld(true); const inv = m.matrixWorld.clone().invert(), b = m.geometry.boundingBox;
        for (const v of vs) { _v.copy(v).applyMatrix4(inv); if (_v.x > b.min.x && _v.x < b.max.x && _v.y > b.min.y && _v.y < b.max.y && Math.abs(_v.z) < 0.02) fwd++; }
        // 反向：板的中面上 9×7 个点，离手臂顶点 < 2.5 cm 的算“板插进了手臂”
        for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { const p = V(b.min.x + (b.max.x - b.min.x) * (i + 0.5) / 9, b.min.y + (b.max.y - b.min.y) * (j + 0.5) / 7, 0).applyMatrix4(m.matrixWorld);
          if (vs.some(v => v.distanceToSquared(p) < 0.025 * 0.025)) rev++; } }
      const life = a.motion && a.motion.life; const dbg = life && life.reachDbg ? [life.reachDbg('L'), life.reachDbg('R')] : null;
      return { fwd, rev, dbg }; };
    setInterval(() => { try { if (!/m01-1|m01-2/.test(L.phase || '')) return; const life = by('麦克').motion && by('麦克').motion.life; if (!life) return;
      const w = Math.max(life.reachW('L'), life.reachW('R')); if (w < 0.05) return;
      const r = window.__penNow(); if (!r) return; r.t = +(performance.now() / 1000).toFixed(1); r.ph = L.phase; r.w = +w.toFixed(2);
      PEN.log.push(r); if (PEN.log.length > 400) PEN.log.shift();
      if (r.fwd + r.rev > PEN.max + PEN.maxRev) { PEN.max = r.fwd; PEN.maxRev = r.rev; PEN.at = r; } } catch (e) { PEN.err = String(e).slice(0, 200); } }, 100);
    const yawF = a => { const y = a.root.rotation.y; return V(Math.sin(y), 0, Math.cos(y)); }, yawR = a => { const y = a.root.rotation.y; return V(Math.cos(y), 0, -Math.sin(y)); };
    window.__CAMS = {
      armSide: (n, s) => { const a = by(n); const h = a.head(V()); return { pos: h.clone().addScaledVector(yawR(a), 1.3 * s).addScaledVector(yawF(a), 0.45).add(V(0, -0.1, 0)), look: h.clone().addScaledVector(yawF(a), 0.4).add(V(0, -0.2, 0)), mm: 30 }; },
      front: n => { const a = by(n); const h = a.head(V()); return { pos: h.clone().addScaledVector(yawF(a), 1.5).add(V(0, 0.25, 0)), look: h.clone().addScaledVector(yawF(a), 0.4).add(V(0, -0.2, 0)), mm: 30 }; },
    };
    window.__cuOn = (k, a, b) => { const c = window.__CAMS[k](a, b); if (!L.__cuSave) L.__cuSave = { shots: L.shots, mode: L.camMode };
      L.shots = { pos: c.pos, look: c.look, pos2: c.pos, look2: c.look, mm: c.mm, mm2: c.mm, dur: 999, t: 0, ap: 0.2, ap2: 0.2 }; L.camMode = 'cine'; L.applyShot(0); return 1; };
    window.__cuOff = () => { const s = L.__cuSave; if (s) { if (L.shots && L.shots.dur === 999) { L.shots = s.shots; L.camMode = s.mode; } L.__cuSave = null; } return 1; };
    window.__st = () => { const life = by('麦克').motion && by('麦克').motion.life; return { phase: L.phase, cine: L.inCine, mm: L.shots && L.shots.mm, dur: L.shots && L.shots.dur, rw: life ? Math.max(life.reachW('L'), life.reachW('R')) : 0, fig: L.S.monsterFig.visible ? L.S.monsterFig.position.toArray().map(v => +v.toFixed(3)) : null }; };
    return 1; })()`);
  const sleep0 = T.sleep.bind(T);
  // 自动通关会按 Backspace 跳过场：这里要看过场，不跳
  const tap0 = T.tap.bind(T); T.tap = (k, ms) => k === 'Backspace' ? sleep0(ms || 40) : tap0(k, ms);
  const cu = async (name, k, a, b) => { await T.ev(`window.__cuOn(${JSON.stringify(k)}, ${JSON.stringify(a ?? null)}, ${JSON.stringify(b ?? null)})`).catch(() => {}); await sleep0(90); await T.shot(name).catch(() => {}); await T.ev(`window.__cuOff()`).catch(() => {}); };
  // 拍快动作：截图时把时间冻住（state.timeScale，游戏自带的测试慢动作），拍完恢复
  const freeze = on => T.ev(`(() => { const s = window.__lvl.api && window.__lvl.api.state; if (s) s.timeScale = ${on ? 0.0005 : 'null'}; return 1; })()`).catch(() => {});
  const frozen = async fn => { await freeze(true); await sleep0(60); try { await fn(); } finally { await freeze(false); } };
  const done = new Set(); const once = async (k, fn) => { if (done.has(k)) return; done.add(k); await fn(); };
  let stop = false, pushN = 0;
  const poll = (async () => { while (!stop) {
    await sleep0(60);
    const s = await T.ev(`window.__st()`).catch(() => null); if (!s) continue;
    if (s.phase === 'm01-1' && s.fig && s.rw > 0.5 && s.fig[2] > 0.49) await once('slam', () => frozen(async () => {
      await T.shot('slam-reach'); await cu('slam-armR', 'armSide', '麦克', 1); await cu('slam-armL', 'armSide', '麦克', -1); }));
    if (s.phase === 'm01-1' && s.fig && s.rw > 0.5 && s.fig[2] < 0.42 && s.fig[1] > 0.9) await once('over', () => frozen(async () => {
      await T.shot('slam-over'); await cu('slam-over-armL', 'armSide', '麦克', -1); await cu('slam-over-armR', 'armSide', '麦克', 1); await cu('slam-over-front', 'front', '麦克'); }));
    if (s.phase === 'm01-1' && s.fig && s.rw > 0.5 && s.fig[2] < 0.3 && s.fig[1] < 0.8) await once('down', () => frozen(async () => {
      await T.shot('slam-down'); await cu('slam-down-armR', 'armSide', '麦克', 1); await cu('slam-down-armL', 'armSide', '麦克', -1); }));
    if (s.phase === 'm01-2' && !s.cine && s.rw > 0.9 && pushN < 2) await once('push' + pushN, () => frozen(async () => { pushN++;
      await T.shot('dm-reach-' + pushN); await cu('dm-reach-armL-' + pushN, 'armSide', '麦克', -1); await cu('dm-reach-front-' + pushN, 'front', '麦克'); }));
    if (s.phase === 'm01-out') stop = true;
  } })();
  try { await autoplay(T); } catch (e) { T.note({ apErr: String(e).slice(0, 200) }); }
  stop = true; await poll;
  const P = await T.ev(`(() => { const P = window.__PEN; const byPh = {}; for (const r of P.log) { const k = r.ph; const b = byPh[k] || (byPh[k] = { n: 0, fwdMax: 0, revMax: 0, bad: 0 }); b.n++; b.fwdMax = Math.max(b.fwdMax, r.fwd); b.revMax = Math.max(b.revMax, r.rev); if (r.fwd + r.rev > 0) b.bad++; } return { scr: P.scr, err: P.err, byPh, worst: P.at, sample: P.log.filter((r, i) => i % 3 === 0).slice(0, 40).map(r => [r.ph, r.w, r.fwd, r.rev, r.dbg && r.dbg.map(d => d && d.w > 0 ? [d.sw, d.pen, d.rise] : 0)]) }; })()`).catch(e => ({ err: String(e) }));
  T.note({ pen: P });
};
