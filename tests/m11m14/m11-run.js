// m11 从头到尾自动通关：后院 → 树篱 → 等感应灯灭 → 外门 → 地下室布置 → 坐楼梯 → 外门搭闩 → 退开 → 门后有风 → 接 m12
module.exports = async T => {
  const K = require('./lib.js')(T);
  const W = expr => T.ev(`(() => { const L = window.__lvl; return ${expr}; })()`);
  await K.waitLvl();
  await T.sleep(1200); await T.shot('m11-open-hedge');
  await K.skip();
  T.note({ after: await K.dbg() });
  await T.shot('m11-control');
  T.note(await K.fps());
  // 沿树篱走到树篱尽头（露天一段之前）
  await K.path([[5.7, -8], [5.6, -4.2]]);
  await T.sleep(800); await T.shot('m11-hedge-end');
  // 等感应灯灭
  await K.until(`window.__lvl.W.light < 0.1`, 30000);
  T.note({ lightOff: await W('L.W.light') });
  await K.goTo(4.65, 0.3, 0.4);
  await T.sleep(1500);
  T.note({ atDoor: await K.dbg() });
  await T.shot('m11-door-cine');
  await K.until(`window.__lvl.inCine`, 8000);
  await T.sleep(3500); await T.shot('m11-scuff');
  await K.talkThrough(40000);
  await K.until(`window.__lvl.canMove && window.__lvl.cp === 'room'`, 20000);
  T.note({ room: await K.dbg() });
  await T.shot('m11-basement-dark');
  // 台灯
  await K.path([[1.4, -0.15], [0.05, -1.2], [-0.05, -2.05]], 0.35);
  await K.lookAt(-0.25, 0.8, -2.7); T.note({ lamp: await K.use('台灯') });
  await T.sleep(600); await T.shot('m11-lamp-on');
  // 毛巾
  await K.goTo(-1.55, -2.2, 0.35); await K.lookAt(-2.0, 0.36, -2.85); T.note({ towel: await K.use('毛巾') });
  // 水
  await K.path([[0.0, -1.2], [1.4, -0.15], [3.0, -0.15]], 0.35); await K.lookAt(3.42, 0.5, -0.92); T.note({ water: await K.use('水') });
  // 饼干
  await K.goTo(2.75, 1.45, 0.35); await K.lookAt(3.36, 0.93, 1.62); T.note({ cookies: await K.use('饼干') });
  // 放到矮桌
  await K.path([[1.4, -0.15], [0.55, -0.95]], 0.35); await K.lookAt(0.55, 0.4, -1.75); T.note({ table: await K.use('矮桌') });
  await T.sleep(500); await T.shot('m11-table-set');
  // 坐楼梯
  await K.goTo(2.4, 0.25, 0.3); await K.lookAt(2.4, 0.3, -0.32); T.note({ stair: await K.use('楼梯') });
  await K.until(`window.__lvl.inCine`, 6000);
  await T.sleep(5000); await T.shot('m11-sit-stair');
  await T.sleep(5000); await T.shot('m11-cup');
  await K.talkThrough(60000);
  // 搭闩：麦克当面抬起
  await K.until(`window.__lvl.inCine`, 8000);
  await T.sleep(5500); await T.shot('m11-hasp');
  await K.talkThrough(40000);
  await K.until(`window.__lvl.canMove && window.__lvl.phase === 'm11-3'`, 20000);
  T.note({ backoff: await K.dbg() });
  // 退开一步
  await K.goTo(2.0, 1.0, 0.3);
  await K.until(`window.__lvl.inCine`, 8000);
  await T.sleep(4200); await T.shot('m11-crack');
  await K.talkThrough(40000);
  // 门后有风
  await K.until(`window.__lvl.phase === 'm11-4'`, 15000);
  await T.sleep(5000); await T.shot('m11-chair-push');
  await T.sleep(5000); await T.shot('m11-sit');
  await K.talkThrough(60000);
  const ok = await K.until(`window.__lvl && window.__lvl.id === 'm12'`, 30000);
  T.note({ nextIsM12: ok, d: await K.dbg() });
  await T.sleep(2000); await T.shot('m11-next-m12');
};
