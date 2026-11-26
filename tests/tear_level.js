// tests/tear_level.js — 关卡里任意角色的蒙皮撕裂扫描（照 prologue.js 的 tearScan）：逐个动作、逐帧量"被拉长的三角形"
//   基准边长 = 网格原始顶点（绑定姿态）× 整体缩放；整体缩放取所有边长比的中位数，不依赖 bindScanned
//   判定撕裂：一条边比绑定姿态长出 ≥ 2 cm 且 ≥ 1.8 倍（和序章扫描同一标准）
//   用法：URL=http://127.0.0.1:8080/?act1=m01 WHO=mike node C:\Users\pc\gta-pro.js tear-mike tests\tear_level.js
module.exports = async T => {
  const ev = e => T.ev(`(() => { try { ${e} } catch (x) { return 'ERR ' + x.message + ' ' + (x.stack || '').split('\\n')[1]; } })()`);
  await T.waitFor(`!!(window.__lvl && window.__lvl.cast && window.__lvl.cast.some(a => a.ok && a.motion))`, 120000);
  await T.sleep(3000);
  const who = (process.env.WHO || 'mike').split(',');
  const clips = JSON.stringify(['idle', 'walk', 'run', 'wave', 'knock', 'photo', 'pickup', 'radio', 'push', 'fear', 'fight', 'tk_hold', 'wave_up', 'aim_pistol',
    'flashlight', 'sit', 'stand_up', 'cycle', 'drive', 'search', 'opendoor', 'crawl', 'knocked', 'slump', 'g_calm', 'g_explain', 'g_shrug', 'g_beat_l', 'g_reach', 'g_point', 'st_cross', 'st_clasp']);
  for (const key of who) {
    const r = await ev(`
      const L = window.__lvl; const a = L.cast.find(c => c.ok && c.key === ${JSON.stringify(key)} && c.motion);
      if (!a) return { err: 'no actor', have: L.cast.map(c => c.key) };
      // 模型按材质拆成几个蒙皮网格（皮肤 / 头 / 衣服 / 鞋）：全部合在一起量，只量最大那块会漏掉身体和衣服
      const parts = []; a.root.traverse(x => { if (x.isSkinnedMesh) parts.push(x); });
      let n = 0, nt = 0; for (const p of parts) { n += p.geometry.attributes.position.count; nt += p.geometry.index.count; }
      const raw = new Float32Array(n * 3), idx = new Uint32Array(nt), owner = new Int16Array(n), local = new Int32Array(n);
      { let vo = 0, io = 0; parts.forEach((p, pi) => { const g = p.geometry, c = g.attributes.position.count; raw.set(g.attributes.position.array.subarray(0, c * 3), vo * 3);
        const ix = g.index.array; for (let k = 0; k < ix.length; k++) idx[io + k] = ix[k] + vo; for (let k = 0; k < c; k++) { owner[vo + k] = pi; local[vo + k] = k; } vo += c; io += ix.length; }); }
      const mA = parts[0];
      const V = mA.position.constructor; const v = new V();
      const bl = new Float32Array(idx.length);
      for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const i = idx[t + e] * 3, j = idx[t + (e + 1) % 3] * 3; bl[t + e] = Math.hypot(raw[i] - raw[j], raw[i + 1] - raw[j + 1], raw[i + 2] - raw[j + 2]); }
      const sk = new Float32Array(n * 3);
      const skin = () => { a.root.updateMatrixWorld(true); for (let i = 0; i < n; i++) { const p = parts[owner[i]]; p.getVertexPosition(local[i], v); v.applyMatrix4(p.matrixWorld); sk[i * 3] = v.x; sk[i * 3 + 1] = v.y; sk[i * 3 + 2] = v.z; } };
      const dom = new Int16Array(n);
      for (let i = 0; i < n; i++) { const g = parts[owner[i]].geometry, sw = g.attributes.skinWeight, si = g.attributes.skinIndex; let bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(local[i], k); if (w > bw) { bw = w; dom[i] = si.getComponent(local[i], k); } } }
      const bones = mA.skeleton.bones.map(b => b.name.replace('mixamorig', '').replace(':', ''));
      const mo = a.motion; mo.cancel(); mo.setOverlay && mo.setOverlay(null);
      for (let i = 0; i < 30; i++) mo.update(1 / 30, 0);
      skin();
      // 基准 = 待机姿势下的边长（和序章 tearScan 一样以"手放下"的姿势为准）。直接拿 T 字绑定姿态当基准，
      // 手臂一放下腋下就全算成"拉长"（待机就有 142 个），量不出真正的撕裂
      for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const i = idx[t + e] * 3, j = idx[t + (e + 1) % 3] * 3; bl[t + e] = Math.hypot(sk[i] - sk[j], sk[i + 1] - sk[j + 1], sk[i + 2] - sk[j + 2]); }
      const S = 1;
      let y0 = 1e9; for (let i = 1; i < n * 3; i += 3) y0 = Math.min(y0, sk[i]);
      const measure = () => {
        skin(); let over = 0, worst = 0, worstPair = '', worstH = 0; const pairs = {};
        for (let t = 0; t < idx.length; t += 3) {
          let ext = 0, r = 0;
          for (let e = 0; e < 3; e++) { const i = idx[t + e] * 3, j = idx[t + (e + 1) % 3] * 3; const Lw = Math.hypot(sk[i] - sk[j], sk[i + 1] - sk[j + 1], sk[i + 2] - sk[j + 2]), b0 = bl[t + e] * S, d = Lw - b0; if (d > ext) { ext = d; r = Lw / Math.max(1e-6, b0); } }
          if (ext >= 0.02 && r >= 1.8) {
            over++;
            const pn = (parts[owner[idx[t]]].material && parts[owner[idx[t]]].material.name || 'p' + owner[idx[t]]).replace(/^(mike|eleven|nancy)_/, '');
            const pr = pn + ':' + [...new Set([dom[idx[t]], dom[idx[t + 1]], dom[idx[t + 2]]].map(b => bones[b]))].sort().join('|');
            pairs[pr] = (pairs[pr] || 0) + 1;
            if (ext > worst) { worst = ext; worstPair = pr; worstH = sk[idx[t] * 3 + 1] - y0; }
          }
        }
        return { over, cm: +(worst * 100).toFixed(1), pair: worstPair, h: +worstH.toFixed(2), pairs };
      };
      const out = { key: a.key, verts: n, tris: idx.length / 3, scale: +S.toFixed(3), baseline: measure().over, clips: {} };
      for (const c of ${clips}) {
        const spd = c === 'walk' ? 1.3 : c === 'run' ? 3.5 : 0;
        mo.cancel(); mo.setOverlay && mo.setOverlay(null);
        for (let i = 0; i < 30; i++) mo.update(1 / 30, spd);
        let dur = 2.5;
        if (!['idle', 'walk', 'run'].includes(c)) {
          let ok = mo.play(c, { instant: true, hold: true });
          // 念力 / 举枪 / 手电这类是上半身叠加，说话手势和站姿走 gesture()
          if (!ok && mo.setOverlay) { mo.setOverlay(c); for (let i = 0; i < 20; i++) mo.update(1 / 30, 0); ok = mo.overlay === c; }
          if (!ok && mo.gesture) ok = !!mo.gesture(c, 1, 1);
          if (!ok) { out.clips[c] = 'skip'; continue; }
          dur = (mo.durOf && mo.durOf(c)) || 3.0;
        }
        const steps = Math.max(12, Math.round(dur * 8)); let worst = null; const pairs = {};
        for (let k = 0; k < steps; k++) {
          mo.update(dur / steps, spd);
          const m = measure();
          for (const p in m.pairs) pairs[p] = Math.max(pairs[p] || 0, m.pairs[p]);
          if (!worst || m.over > worst.over) worst = { over: m.over, cm: m.cm, pair: m.pair, h: m.h, t: +(k * dur / steps).toFixed(2) };
        }
        out.clips[c] = { worst, top: Object.entries(pairs).sort((x, y) => y[1] - x[1]).slice(0, 3) };
      }
      mo.cancel();
      return out;`);
    T.note({ tear: r });
  }
  await T.shot('end');
};
