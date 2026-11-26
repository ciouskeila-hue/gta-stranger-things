// tests/aaa_dbg.js — 临时调试：拍怪物时冻住，打印麦克手臂骨在三块屏风板局部坐标里的位置
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.shot && window.__lvl.cast && window.__lvl.cast.length && window.__lvl.S.monsterFig)`, 120000);
  const ok = await T.waitFor(`(() => { const L = window.__lvl, f = L.S.monsterFig; if (L.phase === 'm01-1' && f.visible && f.position.z < 0.45 && f.position.y > 0.88) { L.api.state.timeScale = 0.0005; return true; } return false; })()`, 90000);
  await T.sleep(300);
  const r = await T.ev(`(() => { const L = window.__lvl, C = L.scene.position.constructor, V = (x, y, z) => new C(x, y, z); const a = L.cast.find(c => c.name === '麦克');
    const scr = L.S.table.children.filter(m => m.isMesh && m.geometry.parameters && m.geometry.parameters.width === 0.26 && m.geometry.parameters.depth === 0.006);
    const bn = ['RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'RightHandMiddle1', 'LeftArm', 'LeftForeArm', 'LeftHand'];
    const out = { ts: L.api.state.timeScale, fig: L.S.monsterFig.position.toArray(), panels: [] };
    out.world = Object.fromEntries(bn.map(n => [n, a.findBone(n) ? L.S.table.worldToLocal(a.findBone(n).getWorldPosition(V())).toArray().map(v => +v.toFixed(3)) : null]));
    for (const m of scr) { m.geometry.computeBoundingBox(); m.updateMatrixWorld(true); const inv = m.matrixWorld.clone().invert();
      out.panels.push({ pos: m.position.toArray().map(v => +v.toFixed(3)), bb: [m.geometry.boundingBox.min.toArray(), m.geometry.boundingBox.max.toArray()], loc: Object.fromEntries(bn.map(n => [n, a.findBone(n) ? a.findBone(n).getWorldPosition(V()).applyMatrix4(inv).toArray().map(v => +v.toFixed(3)) : null])) }); }
    const life = a.motion.life; out.dbg = [life.reachDbg('L'), life.reachDbg('R')];
    return out; })()`);
  T.note({ ok, r });
  await T.shot('dbg');
  await T.ev(`(() => { const L = window.__lvl, C = L.scene.position.constructor, V = (x, y, z) => new C(x, y, z); const a = L.cast.find(c => c.name === '麦克'); const h = a.head(V()); const y = a.root.rotation.y;
    const R = V(Math.cos(y), 0, -Math.sin(y)), F = V(Math.sin(y), 0, Math.cos(y));
    L.shots = { pos: h.clone().addScaledVector(R, -1.3).addScaledVector(F, 0.45).add(V(0, -0.1, 0)), look: h.clone().addScaledVector(F, 0.4).add(V(0, -0.2, 0)), mm: 30, mm2: 30, dur: 999, t: 0, ap: 0.1, ap2: 0.1 }; L.shots.pos2 = L.shots.pos; L.shots.look2 = L.shots.look; L.camMode = 'cine'; L.applyShot(0); return 1; })()`);
  await T.sleep(200); await T.shot('dbg-L');
};
