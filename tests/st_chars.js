// tests/st_chars.js — 检查下载的《怪奇物语》角色（威尔 / 霍普 / 乔伊斯）在游戏里是否加载、身高、骨架、动画
//   用法：URL=http://127.0.0.1:8080/?act1=m01 node C:\Users\pc\gta-pro.js st-m01 tests\st_chars.js
module.exports = async T => {
  const ev = e => T.ev(`(() => { try { ${e} } catch (x) { return { err: x.message + ' ' + (x.stack || '').split('\\n')[1] }; } })()`);
  await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot' && window.__lvl.player && window.__lvl.player.ok)`, 120000);
  const info = () => ev(`const L = window.__lvl; const out = {};
    const all = Object.assign({}, L.speakers || {}); if (L.player && L.player.name) all[L.player.name] = L.player;
    for (const [k, a] of Object.entries(all)) {
      if (!a) { out[k] = null; continue; }
      const m = a.model || a.mesh || a.root; let h = null, meshes = 0, mixamo = m && m.userData ? m.userData.mixamo : undefined;
      if (m) { m.updateMatrixWorld(true); const b = new m.position.constructor(); const box = new (Object.getPrototypeOf(m).constructor === undefined ? Object : Object)(); }
      try { const THREEBox = window.THREE && window.THREE.Box3; if (THREEBox && a.root) { const bx = new THREEBox().setFromObject(a.root, true); h = +(bx.max.y - bx.min.y).toFixed(2); } } catch (e) { h = 'err ' + e.message; }
      if (a.root) a.root.traverse(o => { if (o.isSkinnedMesh) meshes++; });
      const p = a.root ? a.root.position : null;
      out[k] = { h, skinned: meshes, mixamo, vis: a.root ? a.root.visible : null, pos: p ? [p.x, p.y, p.z].map(v => +v.toFixed(2)) : null, keys: Object.keys(a).slice(0, 14) };
    }
    return out;`);
  await T.sleep(2500);
  T.note({ start: await info() });
  await T.shot('1_cine');
  await T.sleep(3000); await T.shot('2_cine');
  await T.sleep(3000); await T.shot('3_cine');
  // 跳过过场到可操作
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) {
    const s = await ev(`const L = window.__lvl; return { c: L.inCine, m: L.canMove };`).catch(() => null);
    if (s && s.m && !s.c && Date.now() - t0 > 4000) break;
    if (s && s.c) await T.tap('Backspace', 40);
    await T.sleep(400);
  }
  await T.sleep(1500);
  T.note({ play: await info() });
  await T.shot('4_play');
  // 走几步看走路动画
  await T.down('KeyW'); await T.sleep(1500); await T.shot('5_walk'); await T.up('KeyW');
  await T.sleep(800); await T.shot('6_idle');
  T.note({ errs: await ev(`return (window.__errs || []).slice(-8);`) });
};
