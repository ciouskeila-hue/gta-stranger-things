// tests/probe_perf3.js — 帧率第三轮：看后期（景深 / 泛光）是不是吃掉像素预算
//   读 L.post 暴露的字段和 uniform（光圈、对焦、泛光），把光圈置 0 再量；再把阴影整个关掉量一次
//   用法：URL=http://127.0.0.1:8080/?act1=m33d node C:\Users\pc\gta-pro.js perf3-m33d tests\probe_perf3.js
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
  const fps = () => T.ev(`new Promise(r => { let n = 0, t0 = performance.now(), mx = 0, last = t0; const f = t => { n++; mx = Math.max(mx, t - last); last = t; if (t - t0 < 3000) requestAnimationFrame(f); else r({ fps: +(n * 1000 / (t - t0)).toFixed(1), worstMs: +mx.toFixed(1) }); }; requestAnimationFrame(f); })`);
  // 找出后期里所有带 uniforms 的材质，列出数值型 uniform
  const dump = () => ev(`const L = window.__lvl, P = L.post; const out = { keys: Object.keys(P) }; const seen = new Set(); const walk = (o, path, d) => { if (!o || typeof o !== 'object' || seen.has(o) || d > 3) return; seen.add(o); if (o.uniforms) { const u = {}; for (const k in o.uniforms) { const v = o.uniforms[k].value; if (typeof v === 'number') u[k] = +v.toFixed(3); } out[path] = u; return; } for (const k of Object.keys(o)) walk(o[k], path + '.' + k, d + 1); }; walk(P, 'post', 0); out.dof = L.dof || L.cam && L.cam.dof || null; out.phase = L.phase; out.camMode = L.camMode; return out;`);
  T.note({ post: await dump(), f: await fps() });
  // 光圈置 0（关景深）——每帧都写，防止关卡逻辑写回去
  await ev(`const L = window.__lvl, P = L.post; const mats = []; const seen = new Set(); const walk = (o, d) => { if (!o || typeof o !== 'object' || seen.has(o) || d > 3) return; seen.add(o); if (o.uniforms && o.uniforms.uAperture) { mats.push(o); return; } for (const k of Object.keys(o)) walk(o[k], d + 1); }; walk(P, 0); window.__apMats = mats; const tick = () => { for (const m of window.__apMats) m.uniforms.uAperture.value = 0; window.__apRaf = requestAnimationFrame(tick); }; tick(); return mats.length;`);
  await T.sleep(1200);
  T.note({ tag: 'aperture0', f: await fps() });
  await ev(`cancelAnimationFrame(window.__apRaf); return 1;`);
  // 阴影整个关掉
  await ev(`const L = window.__lvl; L.scene.traverse(o => { if (o.isLight && o.castShadow) { o.castShadow = false; } }); return 1;`);
  await T.sleep(1200);
  T.note({ tag: 'noShadowCast', f: await fps() });
  await T.shot('perf3');
};
