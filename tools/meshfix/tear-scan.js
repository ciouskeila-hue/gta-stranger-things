// Skinning tear scan v2. Reference = a fresh un-animated instance (bind pose) of the same model, both measured in
// metres in their own root space. A triangle "tears" when an edge gets ≥ 2 cm AND ≥ 1.8× longer than in bind pose.
// env HERO=eleven  CLIPS=idle,walk,...  POST=1|0  VIS=run@0.9 (also render red overlay shots of that frame)
module.exports = async T => {
  const hero = process.env.HERO || 'eleven';
  await T.waitFor('!!(window.__game && window.__game.actor && window.__game.actor.motion)', 120000);
  await T.ev(`(() => { window.__game.switchHero(${JSON.stringify(hero)}); return 1; })()`);
  await T.waitFor(`!!(window.__game.actor && window.__game.actor.hero === ${JSON.stringify(hero)} && window.__game.actor.motion)`, 60000);
  await T.sleep(1500);
  const setup = await T.ev(`(() => {
    const g = window.__game, THREE = g.THREE, A = g.actor;
    const show = g.showModel(${JSON.stringify(hero)}, 6, 3);
    const ref = g.scene.getObjectByName('__show_' + ${JSON.stringify(hero)});
    if (ref.userData.motion) ref.userData.motion.update = () => {};
    const sm = o => { let m = null; o.traverse(x => { if (!m && x.isSkinnedMesh) m = x; }); return m; };
    const mA = sm(A.root), mR = sm(ref);
    const n = mA.geometry.attributes.position.count, idx = mA.geometry.index.array;
    const v = new THREE.Vector3(), inv = new THREE.Matrix4();
    const skin = (m, root, out) => { root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert(); const M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld); for (let i = 0; i < n; i++) { m.getVertexPosition(i, v); v.applyMatrix4(M); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; } return out; };
    const bp = skin(mR, ref, new Float32Array(n * 3));
    const bl = new Float32Array(idx.length);
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const i = idx[t + e], j = idx[t + (e + 1) % 3]; bl[t + e] = Math.hypot(bp[i*3]-bp[j*3], bp[i*3+1]-bp[j*3+1], bp[i*3+2]-bp[j*3+2]); }
    const sw = mA.geometry.attributes.skinWeight, si = mA.geometry.attributes.skinIndex, dom = new Int16Array(n);
    for (let i = 0; i < n; i++) { let bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; dom[i] = si.getComponent(i, k); } } }
    const bones = mA.skeleton.bones.map(b => b.name.replace('mixamorig', ''));
    let y0 = 1e9, y1 = -1e9; for (let i = 1; i < n * 3; i += 3) { y0 = Math.min(y0, bp[i]); y1 = Math.max(y1, bp[i]); }
    const sk = new Float32Array(n * 3);
    window.__tear = { measure(collect) {
      skin(mA, A.root, sk);
      let over = 0, worst = 0, worstPair = ''; const pairs = {}; const bad = collect ? [] : null;
      for (let t = 0; t < idx.length; t += 3) {
        let ext = 0, r = 0;
        for (let e = 0; e < 3; e++) { const i = idx[t + e], j = idx[t + (e + 1) % 3]; const L = Math.hypot(sk[i*3]-sk[j*3], sk[i*3+1]-sk[j*3+1], sk[i*3+2]-sk[j*3+2]), d = L - bl[t + e]; if (d > ext) { ext = d; r = L / Math.max(bl[t + e], 1e-9); } }
        if (ext >= 0.02 && r >= 1.8) {
          over++;
          const pr = [...new Set([dom[idx[t]], dom[idx[t+1]], dom[idx[t+2]]].map(b => bones[b]))].sort().join('|');
          pairs[pr] = (pairs[pr] || 0) + 1;
          if (ext > worst) { worst = ext; worstPair = pr; }
          if (bad) bad.push(t);
        }
      }
      return { over, worstCM: +(worst * 100).toFixed(1), worstPair, pairs, bad };
    }, sk, idx, bp, y0, mA };
    ref.parent.remove(ref);
    return { show, verts: n, tris: idx.length / 3, bindH: +(y1 - y0).toFixed(3), baseline: (() => { const r = window.__tear.measure(); return { over: r.over, worstCM: r.worstCM }; })() };
  })()`);
  T.note({ setup });
  const all = [['idle', null, 0], ['walk', null, 1.7], ['run', null, 5.6],
    ...['wave', 'knock', 'photo', 'pickup', 'radio', 'push', 'fear', 'fight', 'sit', 'stand_up', 'search', 'opendoor', 'crawl', 'cycle', 'drive'].map(id => [id, 'play', 0]),
    ...['tk_hold', 'aim_pistol', 'flashlight', 'wave_up'].map(id => [id, 'ov', 0])];
  const want = process.env.CLIPS ? process.env.CLIPS.split(',') : null;
  const clips = want ? all.filter(c => want.includes(c[0])) : all;
  const total = {};
  for (const [id, kind, spd] of clips) {
    const r = await T.ev(`(() => {
      const g = window.__game, A = g.actor, mo = A.motion, W = window.__tear;
      mo.postureOn = ${process.env.POST !== '0'};
      if (!mo.__upd) { mo.__upd = mo.update.bind(mo); mo.update = () => {}; }   // the game loop no longer drives this actor
      const U = mo.__upd;
      mo.cancel(); mo.setOverlay(null);
      for (let i = 0; i < 40; i++) U(1 / 30, ${spd});
      let dur = 3;
      if (${JSON.stringify(kind)} === 'play') { if (!mo.play(${JSON.stringify(id)}, { instant: true, hold: true })) return { skip: 1 }; dur = mo.durOf(${JSON.stringify(id)}); }
      if (${JSON.stringify(kind)} === 'ov') { if (!mo.setOverlay(${JSON.stringify(id)})) return { skip: 1 }; for (let i = 0; i < 20; i++) U(1 / 30, 0); dur = 2.5; }
      const steps = Math.max(12, Math.round(dur * 8)); let worst = null, sum = 0; const pairs = {};
      for (let s = 0; s < steps; s++) {
        U(dur / steps, ${spd});
        const m = W.measure(); sum += m.over;
        for (const k in m.pairs) pairs[k] = Math.max(pairs[k] || 0, m.pairs[k]);
        if (!worst || m.over > worst.over) worst = { over: m.over, cm: m.worstCM, pair: m.worstPair, t: +(s * dur / steps).toFixed(2) };
      }
      return { dur: +dur.toFixed(2), mean: +(sum / steps).toFixed(1), worst, top: Object.entries(pairs).sort((a, b) => b[1] - a[1]).slice(0, 6) };
    })()`);
    total[id] = r; T.note({ [id]: r });
  }
  if (process.env.VIS) {
    const [vc, vt] = process.env.VIS.split('@');
    const spd = vc === 'run' ? 5.6 : vc === 'walk' ? 1.7 : 0;
    const info = await T.ev(`(() => {
      const g = window.__game, THREE = g.THREE, A = g.actor, mo = A.motion, W = window.__tear, U = mo.__upd;
      mo.cancel(); mo.setOverlay(null);
      for (let i = 0; i < 40; i++) U(1 / 30, ${spd});
      if (!['idle', 'walk', 'run'].includes(${JSON.stringify(vc)})) mo.play(${JSON.stringify(vc)}, { instant: true, hold: true });
      let tl = ${+vt}; while (tl > 0) { U(Math.min(1 / 30, tl), ${spd}); tl -= 1 / 30; }
      const m = W.measure(true);
      A.root.updateMatrixWorld(true);
      const arr = new Float32Array(m.bad.length * 9), v = new THREE.Vector3();
      m.bad.forEach((t, q) => { for (let e = 0; e < 3; e++) { const i = W.idx[t + e]; v.set(W.sk[i*3], W.sk[i*3+1], W.sk[i*3+2]).applyMatrix4(A.root.matrixWorld); arr.set([v.x, v.y, v.z], q * 9 + e * 3); } });
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const ov = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff0030, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.9 }));
      ov.renderOrder = 999; ov.frustumCulled = false; ov.visible = ${process.env.NOOV !== '1'}; g.scene.add(ov);
      // bind-space centroid stats per pair (metres above the feet)
      const st = {};
      for (const t of m.bad) { const pr = 'x'; const c = [0, 1, 2].map(a => (W.bp[W.idx[t]*3+a] + W.bp[W.idx[t+1]*3+a] + W.bp[W.idx[t+2]*3+a]) / 3); const k = (c[1] - W.y0).toFixed(1) + 'm'; st[k] = (st[k] || 0) + 1; }
      return { over: m.over, worstCM: m.worstCM, pairs: m.pairs, heights: st };
    })()`);
    T.note({ vis: info });
    const views = [['front', 0, 0.75, 1.5, 0.65], ['back', Math.PI, 0.75, 1.5, 0.65], ['side', Math.PI / 2, 0.8, 1.6, 0.7], ['low-front', 0, 0.35, 1.1, 0.5], ['upper', Math.PI * 0.25, 1.25, 1.1, 1.05]];
    for (const [nm, a, h, d, ly] of views) {
      await T.ev(`(() => { const g = window.__game, A = g.actor, THREE = g.THREE; const p = A.root.getWorldPosition(new THREE.Vector3());
        const yaw = new THREE.Euler().setFromQuaternion(A.root.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y + ${a};
        g.state.fixedCam = { pos: [p.x + Math.sin(yaw) * ${d}, p.y + ${h}, p.z + Math.cos(yaw) * ${d}], look: [p.x, p.y + ${ly}, p.z] }; return 1; })()`);
      await T.sleep(700); await T.shot(nm);
    }
  }
};
