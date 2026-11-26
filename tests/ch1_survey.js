// tests/ch1_survey.js — 第一章现状摸底：载入一关，跳过开场过场，记下角色是否都加载出来、报错、帧率，
//   并从玩家视角拍三张（正前 / 左转 / 右转）。
//   用法：URL=http://127.0.0.1:8080/?act1=m01 node C:\Users\pc\gta-pro.js ch1-m01 tests\ch1_survey.js
module.exports = async T => {
  const ev = e => T.ev(`(() => { try { ${e} } catch (x) { return { err: x.message }; } })()`);
  const booted = await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot')`, 120000);
  T.note({ booted });
  const t0 = Date.now();
  while (Date.now() - t0 < 45000) {
    const s = await ev(`const L = window.__lvl; return { c: L.inCine, m: L.canMove };`).catch(() => null);
    if (s && s.m && !s.c && Date.now() - t0 > 6000) break;
    if (s && s.c) await T.tap('Backspace', 40);
    await T.sleep(400);
  }
  await T.sleep(3000);
  const st = await ev(`const L = window.__lvl;
    const cast = (L.cast || []).map(c => ({ name: c.name, key: c.key, ok: !!c.ok, vis: !!(c.root && c.root.visible),
      pos: c.root ? [+c.root.position.x.toFixed(1), +c.root.position.y.toFixed(1), +c.root.position.z.toFixed(1)] : null,
      h: (() => { try { const b = new c.root.position.constructor(); const bb = { min: { y: 1e9 }, max: { y: -1e9 } }; c.root.traverse(o => { if (o.isMesh && o.geometry) { o.geometry.computeBoundingBox && o.geometry.computeBoundingBox(); } }); return null; } catch (e) { return null; } })() }));
    let meshes = 0, tris = 0, lights = 0, shadowL = 0;
    L.scene.traverse(o => { if (o.isMesh && o.visible) { meshes++; const g = o.geometry; tris += g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0); }
      if (o.isLight && o.visible) { lights++; if (o.castShadow) shadowL++; } });
    return { phase: L.phase, cp: L.cp, canMove: L.canMove, inCine: L.inCine, cast, meshes, tris: Math.round(tris), lights, shadowL,
      fps: L.fps || (window.__game && window.__game.fps) || null, blocked: (L.blockedShots || []).length,
      obj: (() => { try { return L.ui.innerText.slice(0, 200); } catch (e) { return null; } })() };`);
  T.note({ state: st });
  await T.shot('front');
  await T.look(-500, 0, 12); await T.sleep(700); await T.shot('left');
  await T.look(1000, 0, 20); await T.sleep(700); await T.shot('right');
  await T.look(-500, 120, 12); await T.sleep(700); await T.shot('down');
  // 帧率：在页面里数 3 秒的 requestAnimationFrame
  const fps = await T.ev(`new Promise(r => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t < 3000) requestAnimationFrame(f); else r(Math.round(n / 3)); }; requestAnimationFrame(f); })`).catch(() => null);
  T.note({ fps });
};
