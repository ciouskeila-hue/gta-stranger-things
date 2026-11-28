// tests/kneel_dbg.js — 把霍普放到 m04 的鞋印点 PT（默认 0），播 search，每 0.2 s 记 motion-life 的 act（抬高量 / 原因）
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.cast && window.__lvl.testPts && window.__lvl.player)`, 120000);
  await T.sleep(4000);
  const k = +(process.env.PT || 0);
  const r = await T.ev(`(() => { const L = window.__lvl, t = L.testPts, p = t.printPts, ix = [2, ...t.cmpIdx][${k}]; const a = L.player.actor || L.cast.find(c => c.name === '霍普'); window.__KA = a;
    a.place(p[ix].x - 0.5, p[ix].z + 0.2, 0.3);
    // 第三人称跟拍镜头本来就离玩家几米；canMove=false 之后镜头不再跟，所以先把镜头摆到人身后 3 m（和游戏里按 E 互动时的真实距离一样），
    //   不然镜头还停在上一次瞬移前的老位置（可能几十米远），motion-life 的「远就不做」判定会被这个测试假象触发，不是真的 bug
    const hp = a.bones.hips.getWorldPosition(new (L.scene.position.constructor)());
    L.api.camera.position.set(hp.x, hp.y + 0.3, hp.z + 3);
    L.canMove = false; return { x: p[ix].x, z: p[ix].z, g: L.S.groundY(p[ix].x, p[ix].z) }; })()`);
  await T.sleep(1500);
  await T.ev(`(() => { const a = window.__KA; a.face(${r.x}, ${r.z}); a.play('search'); return 1; })()`);
  const out = [];
  for (let i = 0; i < 14; i++) {
    await T.sleep(200);
    out.push(await T.ev(`(() => { const a = window.__KA, L = window.__lvl, m = a.motion, d = m && m.lifeDebug; const c = L.api.camera.position, p = a.root.position;
      c.set(p.x, p.y + 0.3, p.z + 3);   // 第三人称跟拍镜头每帧都跟着玩家，这里补上这一步（否则镜头会被别处重置得很远）
      return { act: d && d.act, cam: +c.distanceTo(p).toFixed(1), root: [p.x, p.y, p.z].map(v => +v.toFixed(2)), g: +L.S.groundY(p.x, p.z).toFixed(3), clip: m && m.playing }; })()`));
  }
  T.note({ pt: r, out }); for (const o of out) console.log(JSON.stringify(o));
};
