// tests/feet.js — 跳过开场，量每个演员：蒙皮最低点、脚骨高度（都相对地面）、模型缩放
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.player && window.__lvl.player.ok)`, 120000);
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) { const s = await T.ev(`({ c: window.__lvl.inCine, m: window.__lvl.canMove })`); if (s.m && !s.c && Date.now() - t0 > 3000) break; if (s.c) await T.tap('Backspace', 40); await T.sleep(400); }
  await T.sleep(2500);
  T.note({ feet: await T.ev(`(() => { const L = window.__lvl, out = {};
    for (const a of L.cast || []) { if (!a.root || !a.model) continue; const C = a.root.position.constructor, v = new C(); let lo = 1e9;
      a.model.traverse(m => { if (m.isSkinnedMesh && m.visible) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < lo) lo = v.y; } } });
      const g = a.root.position.y - (a.yOff || 0), B = a.bones || {};
      const fy = n => B[n] ? +(B[n].getWorldPosition(new C()).y - g).toFixed(3) : null;
      out[a.name] = { key: a.key, vis: a.root.visible, lo: +(lo - g).toFixed(3), footL: fy('footL'), footR: fy('footR'), scale: +a.model.scale.x.toFixed(3), modelY: +a.model.position.y.toFixed(3), clip: a.motion && a.motion.playing };
    } return out; })()`) });
};
