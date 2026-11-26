// tests/probe_perf.js — 帧率排查：进关后量 draw call / 三角形 / 实时灯 / 阴影灯 / 像素比，并按场景分区统计可见网格
//   用法：URL=http://127.0.0.1:8080/?act1=m33d node C:\Users\pc\gta-pro.js perf-m33d tests\probe_perf.js
module.exports = async T => {
  const ev = e => T.ev(`(() => { try { ${e} } catch (x) { return 'ERR ' + x.message; } })()`);
  await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot')`, 100000);
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) {
    const s = await ev(`const L = window.__lvl; return { inCine: L.inCine, canMove: L.canMove };`).catch(() => null);
    if (s && s.canMove && !s.inCine) break;
    if (s && s.inCine) await T.tap('Backspace', 40);
    await T.sleep(400);
  }
  await T.sleep(2500);
  const probe = () => ev(`
    const L = window.__lvl;
    const keys = Object.keys(L).filter(k => L[k] && typeof L[k] === 'object' && (L[k].isScene || L[k].isWebGLRenderer || L[k].info && L[k].domElement));
    const sc = L.scene || (L.S && L.S.scene) || null;
    const r = L.renderer || (L.api && L.api.renderer) || null;
    const info = r ? { calls: r.info.render.calls, tris: r.info.render.triangles, geos: r.info.memory.geometries, tex: r.info.memory.textures, progs: (r.info.programs || []).length, pr: r.getPixelRatio(), size: [r.domElement.width, r.domElement.height], shadowMap: r.shadowMap.enabled } : null;
    let meshes = 0, vis = 0, cast = 0, lights = [], byX = {}, skinned = 0;
    if (sc) sc.traverse(o => {
      if (o.isLight) lights.push({ t: o.type, I: +(o.intensity || 0).toFixed(2), shadow: !!o.castShadow, ms: o.shadow && o.shadow.mapSize ? o.shadow.mapSize.x : 0 });
      if (!o.isMesh) return; meshes++;
      let v = true; for (let p = o; p; p = p.parent) if (!p.visible) { v = false; break; }
      if (!v) return; vis++; if (o.castShadow) cast++; if (o.isSkinnedMesh) skinned++;
      const wp = o.getWorldPosition(o.position.clone()); const zone = wp.x < 60 ? 'station' : wp.x < 120 ? 'cinema' : 'corridor';
      byX[zone] = (byX[zone] || 0) + 1;
    });
    const p = L.player && L.player.pos ? L.player.pos.toArray().map(v => +v.toFixed(1)) : null;
    return { keys, info, meshes, vis, cast, skinned, byX, lights, fps: L.fpsNow, post: !!L.post, player: p, phase: L.phase };`);
  const fps = () => T.ev(`new Promise(r => { let n = 0, t0 = performance.now(), mx = 0, last = t0; const f = t => { n++; mx = Math.max(mx, t - last); last = t; if (t - t0 < 3000) requestAnimationFrame(f); else r({ fps: +(n * 1000 / (t - t0)).toFixed(1), worstMs: +mx.toFixed(1) }); }; requestAnimationFrame(f); })`);
  T.note({ a: await probe(), f: await fps() });
  await T.shot('perf');
  // 把其他分区隐藏后再量一次，看帧率掉在哪一块
  await ev(`const L = window.__lvl; const sc = L.scene || (L.S && L.S.scene); L.__hid = []; sc.traverse(o => { if (o.isMesh && o.visible) { const wp = o.getWorldPosition(o.position.clone()); if (wp.x >= 60) { o.visible = false; L.__hid.push(o); } } }); return L.__hid.length;`);
  await T.sleep(1500);
  T.note({ hideFar: await probe(), f: await fps() });
  await ev(`const L = window.__lvl; for (const o of L.__hid) o.visible = true; return 1;`);
  // 关后处理 / 降像素比各量一次
  await ev(`const L = window.__lvl; const r = L.renderer || (L.api && L.api.renderer); r.shadowMap.autoUpdate = false; return 1;`);
  await T.sleep(1500);
  T.note({ noShadowUpdate: await fps() });
};
