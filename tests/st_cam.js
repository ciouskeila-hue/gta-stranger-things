// tests/st_cam.js — 接管渲染用的相机：每帧渲染前把相机摆到 NPC 正前方、对准它的头，截近景 / 全身两张，看新角色模型
//   用法：URL=http://127.0.0.1:8080/?act1=m01 node C:\Users\pc\gta-pro.js cam-m01 tests\st_cam.js
module.exports = async T => {
  const ev = e => T.ev(`(() => { try { ${e} } catch (x) { return { err: x.message + ' ' + (x.stack || '').split('\\n')[1] }; } })()`);
  await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot' && window.__lvl.player && window.__lvl.player.ok)`, 120000);
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) {
    const s = await ev(`const L = window.__lvl; return { c: L.inCine, m: L.canMove };`).catch(() => null);
    if (s && s.m && !s.c && Date.now() - t0 > 4000) break;
    if (s && s.c) await T.tap('Backspace', 40);
    await T.sleep(400);
  }
  await T.sleep(1200);
  T.note({ api: await ev(`const L = window.__lvl; return { api: Object.keys(L.api || {}).slice(0, 40), names: Object.keys(L.speakers || {}) };`) });
  const names = await ev(`const L = window.__lvl; return Object.keys(L.speakers || {}).filter(k => L.speakers[k] && L.speakers[k] !== L.player);`);
  let i = 0;
  for (const nm of (Array.isArray(names) ? names : [])) {
    for (const [dist, up, aimDrop] of [[0.9, 0.05, 0.05], [2.4, -0.25, 0.6]]) {
      const r = await ev(`const L = window.__lvl, a = L.speakers[${JSON.stringify(nm)}];
        const R = L.api.renderer || L.renderer || (window.__renderer);
        if (!R) return { err: 'no renderer', keys: Object.keys(L.api) };
        if (!R.__orig) R.__orig = R.render.bind(R);
        const V = a.root.position.constructor;
        R.render = (s, c) => {
          const h = a.head(new V());
          const f = new V(Math.sin(a.root.rotation.y), 0, Math.cos(a.root.rotation.y));
          c.position.copy(h).addScaledVector(f, ${dist}); c.position.y += ${up};
          c.lookAt(h.x, h.y - ${aimDrop}, h.z); c.updateMatrixWorld();
          R.__orig(s, c);
        };
        const h = a.head(new V());
        return { nm: ${JSON.stringify(nm)}, head: [h.x, h.y, h.z].map(v => +v.toFixed(2)), rotY: +a.root.rotation.y.toFixed(2), scale: +a.root.scale.x.toFixed(2), modelScale: a.model ? +a.model.scale.x.toFixed(3) : null };`);
      T.note({ cam: r });
      await T.sleep(900);
      await T.shot(`${++i}`);
    }
  }
  await ev(`const L = window.__lvl, R = L.api.renderer || L.renderer; if (R && R.__orig) R.render = R.__orig; return 1;`);
};
