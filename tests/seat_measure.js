// tests/seat_measure.js — m01 D&D 坐姿：量麦克 / 威尔屁股和大腿离椅面多高、背离椅背多远（椅子局部坐标）
//   椅面顶 y=0.465（0.45 + 半厚 0.015），面宽 |x|<0.2、深 |z|<0.19；椅背板 z=-0.19±0.01、y 0.61–0.83
//   用法：powershell -File tools\run_test.ps1 seat-m tests\seat_measure.js "http://127.0.0.1:8080/?act1=m01&world=0"
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.cast && window.__lvl.cast.length && window.__lvl.S && window.__lvl.S.chairs)`, 120000);
  await T.waitFor(`/地道里/.test((window.__lvl.el.sub && window.__lvl.el.sub.innerText) || '')`, 60000);
  const r = await T.ev(`(() => { const L = window.__lvl, C = L.scene.position.constructor, V = (x, y, z) => new C(x, y, z);
    const out = {};
    for (const [name, ci] of [['麦克', 0], ['威尔', 1]]) {
      const a = L.cast.find(q => q.name === name); if (!a || !a.model) { out[name] = null; continue; }
      const ch = L.S.chairs[ci]; ch.updateMatrixWorld(true); a.model.updateMatrixWorld(true);
      const inv = ch.matrixWorld.clone().invert();
      let seatMin = 9, seatN = 0, under = 0, backMin = 9, backIn = 0, tubeIn = 0;
      a.model.traverse(m => { if (!m.isSkinnedMesh || !m.visible) return; const P = m.geometry.attributes.position;
        for (let i = 0; i < P.count; i++) { const v = V().fromBufferAttribute(P, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld).applyMatrix4(inv);
          if (Math.abs(v.x) < 0.19 && Math.abs(v.z) < 0.18 && v.y < 0.7) { seatN++; if (v.y < seatMin) seatMin = v.y; if (v.y < 0.462 && v.y > 0.30) under++; }
          if (Math.abs(v.x) < 0.19 && v.y > 0.6 && v.y < 0.84) { if (v.z < backMin) backMin = v.z; if (v.z < -0.18) backIn++; }
          // 前腿管：(±0.18, 0, 0.18) → (±0.18, 0.85, -0.2)，半径 0.009；量管子 2 cm 内的顶点
          for (const sx of [-0.18, 0.18]) { const t = Math.max(0, Math.min(1, v.y / 0.85)); const cz = 0.18 - 0.38 * t; if (v.y > 0 && v.y < 0.85 && Math.hypot(v.x - sx, v.z - cz) < 0.012) tubeIn++; }
        } });
      const hips = a.findBone && a.findBone('Hips');
      out[name] = { seatMin: +seatMin.toFixed(3), seatN, under, backMin: +backMin.toFixed(3), backIn, tubeIn, yOff: a.yOff || 0, rootY: +a.root.position.y.toFixed(3),
        hipsY: hips ? +ch.worldToLocal(hips.getWorldPosition(V())).y.toFixed(3) : null };
    }
    return out; })()`);
  T.note({ seat: r });
};
