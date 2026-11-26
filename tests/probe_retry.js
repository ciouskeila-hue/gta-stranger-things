// tests/probe_retry.js — 不操作，等 35 秒，看失败后有没有回到检查点重新开始（不卡在失败画面）
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot')`, 100000);
  const t0 = Date.now(), seen = [];
  while (Date.now() - t0 < 35000) {
    const s = await T.ev(`(() => { const L = window.__lvl, D = L.__drv && L.__drv(); return { t: +L.t.toFixed(1), failOn: L.K.failOn, fails: L.K.fails.length, cine: L.inCine, drv: D ? D.on : null, cops: L.__drv ? 1 : 0 }; })()`).catch(e => ({ err: e.message }));
    seen.push(s); if (s.cine) await T.tap('Backspace', 40);
    await T.sleep(1000);
  }
  T.note({ seen });
};
