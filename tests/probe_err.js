module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot')`, 100000);
  await T.sleep(500);
  const r = await T.ev(`(() => { const L = window.__lvl; return L.interact.map(it => { let e = null, on = null; try { on = it.on(); } catch (x) { on = 'ERR ' + x.message; } try { typeof it.pos === 'function' && it.pos(); } catch (x) { e = x.stack.split('\\n').slice(0, 3).join(' | '); } return { lab: typeof it.label === 'function' ? 'fn' : it.label, on, e }; }); })()`);
  T.note({ r });
};
