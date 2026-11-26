// tests/probe_perf2.js — 帧率第二轮：分清是 CPU（脚本 / 蒙皮动画）还是 GPU（像素 / 后处理）拖慢
//   1) 量每帧 JS 回调耗时（包一层 requestAnimationFrame）
//   2) 把离玩家 > 12 m 的角色整个藏掉（不在这一段戏里的人）→ 再量
//   3) 像素比压到 0.4 → 再量（GPU 填充率）
//   用法：URL=http://127.0.0.1:8080/?act1=m33d node C:\Users\pc\gta-pro.js perf2-m33d tests\probe_perf2.js
module.exports = async T => {
  const ev = e => T.ev(`(() => { try { ${e} } catch (x) { return 'ERR ' + x.message; } })()`);
  await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot')`, 100000);
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) {
    const s = await ev(`const L = window.__lvl; return { inCine: L.inCine, canMove: L.canMove };`).catch(() => null);
    if (s && s.canMove && !s.inCine) break;
    if (s && s.inCine) await T.tap('Backspace', 40);
    await T.sleep(400);
  }
  await T.sleep(2500);
  // 包一层 rAF：记录每个回调的 JS 耗时
  await ev(`if (!window.__rafWrap) { const o = window.requestAnimationFrame.bind(window); window.__cpu = []; window.requestAnimationFrame = cb => o(t => { const a = performance.now(); cb(t); const d = performance.now() - a; window.__cpu.push(d); if (window.__cpu.length > 400) window.__cpu.shift(); }); window.__rafWrap = 1; } return 1;`);
  const measure = async tag => {
    await ev(`window.__cpu = []; return 1;`);
    const f = await T.ev(`new Promise(r => { let n = 0, t0 = performance.now(), mx = 0, last = t0; const f = t => { n++; mx = Math.max(mx, t - last); last = t; if (t - t0 < 3000) requestAnimationFrame(f); else r({ fps: +(n * 1000 / (t - t0)).toFixed(1), worstMs: +mx.toFixed(1) }); }; requestAnimationFrame(f); })`);
    const c = await ev(`const a = window.__cpu.slice().sort((x, y) => x - y); const L = window.__lvl; const r = L.renderer || (L.api && L.api.renderer); return { cpuMed: +(a[a.length >> 1] || 0).toFixed(1), cpuP90: +(a[Math.floor(a.length * 0.9)] || 0).toFixed(1), n: a.length, pr: r ? r.getPixelRatio() : null };`);
    T.note({ tag, f, c });
  };
  await measure('base');
  // 2) 离玩家 > 12 m 的角色整个藏掉
  const hid = await ev(`const L = window.__lvl; const sc = L.scene; const p = L.player.pos; L.__hidA = []; const roots = new Set(); sc.traverse(o => { if (o.isSkinnedMesh) { let r = o; while (r.parent && r.parent !== sc) r = r.parent; roots.add(r); } }); const out = []; for (const r of roots) { const w = r.getWorldPosition(r.position.clone()); const d = Math.hypot(w.x - p.x, w.z - p.z); out.push({ n: r.name || r.type, d: +d.toFixed(1), x: +w.x.toFixed(1) }); if (d > 12 && r.visible) { r.visible = false; L.__hidA.push(r); } } return { roots: out, hidden: L.__hidA.length };`);
  T.note({ actorRoots: hid });
  await T.sleep(1500);
  await measure('hideFarActors');
  await ev(`const L = window.__lvl; for (const r of L.__hidA) r.visible = true; return 1;`);
  // 3) 像素比压到 0.4（动态分辨率先关掉，免得它又改回去）
  await ev(`const L = window.__lvl; L.__dr = L.dynRes; L.dynRes = null; const r = L.renderer || L.api.renderer; r.setPixelRatio(0.4); L.post && L.post.resize && L.post.resize(); return 1;`);
  await T.sleep(1500);
  await measure('pr0.4');
  await ev(`const L = window.__lvl; L.dynRes = L.__dr; return 1;`);
};
