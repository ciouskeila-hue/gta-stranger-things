// tests/st_look.js — 把玩家挪到每个 NPC 对面，转镜头直到 NPC 的头在画面中间，截图看新角色模型（威尔 / 乔伊斯 …）
//   用法：URL=http://127.0.0.1:8080/?act1=m01 node C:\Users\pc\gta-pro.js look-m01 tests\st_look.js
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
  const names = await ev(`const L = window.__lvl; return Object.keys(L.speakers || {}).filter(k => L.speakers[k] && L.speakers[k] !== L.player);`);
  T.note({ names });
  let i = 0;
  for (const nm of (Array.isArray(names) ? names : [])) {
    for (const dist of [1.7, 2.6]) {
      const r = await ev(`const L = window.__lvl, a = L.speakers[${JSON.stringify(nm)}], P = L.player, c = L.api.camera;
        const V = a.root.position.constructor; const ap = a.root.position;
        const best = { score: 9 };
        for (let k = 0; k < 8; k++) {
          const ang = k * Math.PI / 4; const x = ap.x + Math.sin(ang) * ${dist}, z = ap.z + Math.cos(ang) * ${dist};
          for (let j = 0; j < 16; j++) {
            const yaw = j * Math.PI / 8;
            P.place(x, z, yaw); L.api.state.yaw = yaw; L.frame(0.016); L.frame(0.016); c.updateMatrixWorld();
            const h = a.head(new V()); const q = h.clone().project(c); const dc = c.position.distanceTo(h);
            if (q.z < 1 && q.z > -1) { const sc = Math.abs(q.x) + Math.abs(q.y - 0.1); if (sc < best.score) Object.assign(best, { score: sc, x, z, yaw, dc: +dc.toFixed(2) }); }
          }
        }
        if (best.x === undefined) return { nm: ${JSON.stringify(nm)}, none: true, ap: [ap.x, ap.z] };
        P.place(best.x, best.z, best.yaw); L.api.state.yaw = best.yaw;
        return { nm: ${JSON.stringify(nm)}, ...best, ap: [+ap.x.toFixed(2), +ap.z.toFixed(2)] };`);
      T.note({ look: r });
      await T.sleep(900);
      await T.shot(`${++i}_${dist}`);
    }
  }
};
