// tests/m15m20/smoke.js — 进关、黑场预热完、开场镜头、跳过开场后能操作（每关一张图）
module.exports = async T => {
  const K = require('./lib.js')(T);
  const ok = await K.boot();
  await K.sleep(2500);
  await K.shot('开场镜头');
  K.note(await K.dbg());
  await K.untilFree(40000);
  await K.sleep(800);
  await K.shot('可操控');
  K.note(await K.dbg());
  K.note({ fps: await K.fps(), errs: K.errs() });
};
