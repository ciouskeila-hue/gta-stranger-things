// tests/veh_test.js — 按 F 上下车的实测：把玩家放到车 / 单车旁边，按 F 上车，开 / 骑一段，再按 F 下车，每一步截图并记录状态
//   用法：URL=http://127.0.0.1:8080/?act1=m03 node C:\Users\pc\gta-pro.js veh-m03 tests\veh_test.js
module.exports = async T => {
  const ev = e => T.ev(`(() => { try { ${e} } catch (x) { return { err: x.message + ' ' + (x.stack || '').split('\\n')[1] }; } })()`);
  await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot' && window.__lvl.player && window.__lvl.player.ok)`, 120000);
  const t0 = Date.now();
  while (Date.now() - t0 < 45000) {
    const s = await ev(`const L = window.__lvl; return { c: L.inCine, m: L.canMove };`).catch(() => null);
    if (s && s.m && !s.c && Date.now() - t0 > 6000) break;
    if (s && s.c) await T.tap('Backspace', 40);
    await T.sleep(400);
  }
  await T.sleep(1500);
  // 剧情一开始就骑在车上（m01 骑车段）：先按 F 下车，再测上车
  if ((await ev('return window.__lvl.mode;')) === 'bike') { await T.tap('KeyF', 60); await T.waitFor("window.__lvl.mode === 'walk'", 8000); await T.sleep(800); }
  const dbg = async tag => { const d = await ev(`return window.__lvl.vehDebug();`); T.note({ [tag]: d }); return d; };
  // 找一辆车（或单车）把玩家放到它旁边 —— 放在车门的另一侧，顺便测绕车走到驾驶门
  const put = await ev(`const L = window.__lvl; L.vehicles.scanT = 0; L.frame(0.016);
    const V = L.vehicles; const cars = [...V.cars.values()];
    if (cars.length) { const c = cars[0]; const m = c.mesh; const s = -c.side; const x = m.position.x + Math.cos(m.rotation.y) * s * 2.4, z = m.position.z - Math.sin(m.rotation.y) * s * 2.4;
      L.player.place(x, z, m.rotation.y); return { kind: 'car', at: [+x.toFixed(2), +z.toFixed(2)], car: [+m.position.x.toFixed(2), +m.position.z.toFixed(2), +m.rotation.y.toFixed(2)], side: c.side, doorSign: c.doorSign }; }
    const b = L.bikes.find(b => !b.rider && !b.ai) || null; const m = b ? b.mesh : V.bare[0];
    if (m) { const x = m.position.x - Math.cos(m.rotation.y) * 1.0, z = m.position.z + Math.sin(m.rotation.y) * 1.0; L.player.place(x, z, m.rotation.y); return { kind: 'bike', at: [x, z] }; }
    return { kind: null, bikes: L.bikes.length, bare: V.bare.length };`);
  T.note({ put });
  await T.sleep(800);
  await dbg('near');
  T.note({ camNear: await ev(`const L = window.__lvl, c = L.api.camera, P = L.player; c.updateMatrixWorld(); const h = P.head(new P.pos.constructor()); const q = h.clone().project(c); const V = L.vehicles; const tg = V.target; const tp = tg ? (tg.isCar ? tg.mesh.position : (tg.mesh ? tg.mesh.position : tg.bare.position)).clone() : null; const qb = tp ? tp.clone().project(c) : null; return { cam: [c.position.x, c.position.y, c.position.z].map(v => +v.toFixed(2)), head: [h.x, h.y, h.z].map(v => +v.toFixed(2)), headNdc: [q.x, q.y, q.z].map(v => +v.toFixed(2)), veh: tp ? [tp.x, tp.y, tp.z].map(v => +v.toFixed(2)) : null, vehNdc: qb ? [qb.x, qb.y, qb.z].map(v => +v.toFixed(2)) : null, yaw: +L.api.state.yaw.toFixed(2), pitch: +L.api.state.pitch.toFixed(2), vis: P.root.visible, indoor: L.S.indoor(c.position.x, c.position.z, c.position.y) };`) });
  await T.shot('1_near');
  await T.tap('KeyF', 60);
  // 上车动作一共约 3–4 秒：中间截两张（开门、坐进去）
  await T.sleep(1600); await T.shot('2_opening');
  await T.sleep(1100); await T.shot('3_getin');
  await T.waitFor(`(() => { const m = window.__lvl.mode; return m === 'car' || m === 'bike'; })()`, 12000);
  const inV = await dbg('in');
  await T.shot('4_seated');
  // 开一段：油门 2 秒 + 左转 1 秒
  await T.down('KeyW'); await T.sleep(2000); await T.down('KeyA'); await T.sleep(1000); await T.up('KeyA'); await T.sleep(600);
  await dbg('driving'); await T.shot('5_driving');
  await T.up('KeyW');
  await T.down('Space'); await T.sleep(1500); await T.up('Space');
  await T.tap('KeyF', 60);
  await T.sleep(1500); await T.shot('6_getout');
  await T.waitFor(`window.__lvl.mode === 'walk' && !window.__lvl.vehicles.busy`, 12000);
  await T.sleep(600);
  await dbg('out'); await T.shot('7_out');
  T.note({ ok: !!(inV && (inV.mode === 'car' || inV.mode === 'bike')) });
};
