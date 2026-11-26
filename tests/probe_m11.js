module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot')`, 100000);
  const seen = [];
  for (let i = 0; i < 20; i++) {
    seen.push(await T.ev(`(() => { const L = window.__lvl; return { t: +L.t.toFixed(1), ph: L.phase, cm: L.canMove, ic: L.inCine, sk: L.skipping, obj: ((document.querySelector('#lvl .obj') || {}).textContent || '').slice(0, 30), fade: L.el && L.el.fade ? L.el.fade.style.opacity : '?' }; })()`));
    await T.sleep(1500);
  }
  T.note({ seen });
};
