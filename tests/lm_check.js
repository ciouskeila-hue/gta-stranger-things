// tests/lm_check.js — 光照贴图有没有套上 + 游戏原始画面（不改 render）截两张
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.player && window.__lvl.player.ok)`, 120000);
  await T.waitFor(`!!window.__lvl.warmed`, 60000).catch(() => {});
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) { const s = await T.ev(`({ c: window.__lvl.inCine, m: window.__lvl.canMove })`); if (s.m && !s.c) break; if (s.c) await T.tap('Backspace', 40); await T.sleep(400); }
  await T.sleep(1500);
  T.note({ lm: await T.ev(`(() => { const L = window.__lvl; return { baked: !!L.baked, applied: !!(L.bake && L.bake.applied), phase: L.phase }; })()`) });
  await T.shot('1');
  await T.ev(`(() => { const L = window.__lvl, a = L.speakers['乔伊斯']; if (a && L.player) { const p = a.root.position; L.player.pos && L.player.pos.set(p.x + 1.6, L.player.pos.y, p.z + 0.4); } return 1; })()`);
  await T.sleep(1500);
  await T.shot('2');
};
