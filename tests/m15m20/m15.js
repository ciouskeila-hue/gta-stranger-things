// tests/m15m20/m15.js — m15 从头到尾自动通关（URL=...?act1=m15），FAIL=1 时走失败路径（没拿记录就推南门）
module.exports = async T => {
  const K = require('./lib.js')(T);
  const FAIL = process.env.FAIL === '1';
  const peek = async (name, wait = 1600) => { if (await K.ev('window.__lvl.inCine')) { await K.sleep(wait); await K.shot(name); } };
  await K.boot();
  await K.sleep(2000); await K.shot('m15-1 开场');
  await K.untilFree();
  if (!FAIL) {
    await K.walkTo(15.2, 0.3, 0.7, 30000, true);
    await K.use('和南希说话');
    await K.sleep(1500); await K.shot('m15-1 绕到南希身后（门玻璃外的黄牌）');
    await K.sleep(4500); await K.shot('m15-1 南希台词');
    await K.until('window.__lvl.phase === "m15-2"', 60000);
    await K.sleep(4200); await K.shot('m15-2 贴票 / 她的视点');
    await K.untilFree(60000);
    await K.walkTo(19.6, -0.55, 0.5); await K.face(20, -1.6, 0.3); await K.use('记下：校钟');
  } else {
    await K.ev('window.__lvl.skipTo("clock")'); await K.sleep(2500);
    await K.untilFree(60000);
  }
  await K.walkTo(28.6, 0.0, 0.6, 30000, true); await K.face(30, 0, 0); await K.use('记下：南门');
  if (FAIL) {
    await K.sleep(400); await K.use('推开南门出去');
    await K.sleep(1200); await K.shot('失败画面：没拿到值班记录就推南门');
    K.note({ afterFail: await K.dbg() });
    await K.sleep(5000);
    await K.untilFree(30000, false);
    const d = await K.dbg();
    K.note({ restarted: d });
    await K.shot('失败后回到检查点');
    K.note({ fps: await K.fps(), errs: K.errs() });
    return;
  }
  await K.walkTo(2.4, 0.6, 0.6, 40000, true); await K.face(1.4, 1.5, 0); await K.use('记下：电话');
  await K.until('window.__lvl.inCine', 8000, false);
  await K.sleep(2600); await K.shot('m15-2 寻人单');
  await K.until('window.__lvl.phase === "m15-3" && window.__lvl.canMove', 60000);
  await K.walkTo(9.25, -0.65, 0.4, 30000, true); await K.face(9.05, -1.6, 0); await K.use('翻开夹板');
  await K.sleep(1800); await K.shot('m15-3 归还记录夹板');
  await K.until('window.__lvl.phase === "m15-4"', 60000);
  await K.sleep(1500); await K.shot('m15-4 管理员口哨 / 壁灯');
  await K.sleep(5200); await K.shot('m15-4 南希拦住麦克');
  await K.until('window.__lvl.phase === "m15-4" && window.__lvl.canMove', 60000);
  await K.walkTo(28.6, 0.0, 0.6, 30000, true); await K.face(30, 0, 0); await K.shot('m15-4 南门');
  await K.use('推开南门出去');
  const done = await K.until('!window.__lvl || window.__lvl.active === false', 15000, false);
  K.note({ finished: done, fps: await K.fps(), errs: K.errs() });
};
