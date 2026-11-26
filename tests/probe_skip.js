// 过场里按退格跳过，看跳过以后能不能恢复操作
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot')`, 100000);
  const seen = []; let tapped = 0;
  for (let i = 0; i < 24; i++) {
    const s = await T.ev(`(() => { const L = window.__lvl; return { t: +L.t.toFixed(1), ph: L.phase, cm: L.canMove, ic: L.inCine, sk: L.skipping, obj: ((document.querySelector('#lvl .obj') || {}).textContent || '').slice(0, 24) }; })()`);
    seen.push(s);
    if (s.ic && tapped < 3) { await T.tap('Backspace', 40); tapped++; }
    await T.sleep(1000);
  }
  T.note({ seen });
};
