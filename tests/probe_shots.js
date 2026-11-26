// tests/probe_shots.js — 载入一关，跳过过场直到能操作 / 等 E，把被布景挡住的镜头（L.blockedShots）和关卡状态全部写进结果
module.exports = async T => {
  const booted = await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot')`, 100000);
  const t0 = Date.now();
  while (Date.now() - t0 < 45000) {
    const s = await T.ev(`(() => { const L = window.__lvl; return L ? { c: L.canMove, i: L.inCine } : null; })()`).catch(() => null);
    if (s && !s.i && Date.now() - t0 > 8000) break;
    if (s && s.i) await T.tap('Backspace', 40);
    await T.sleep(400);
  }
  await T.sleep(3000);
  const r = await T.ev(`(() => { const L = window.__lvl; return { booted: ${'true'}, phase: L.phase, cp: L.cp, canMove: L.canMove, fails: L.K ? L.K.fails : null, blocked: L.blockedShots || [], obj: (document.querySelector('#lvl .obj') || {}).textContent || '' }; })()`);
  T.note({ booted, r });
};
