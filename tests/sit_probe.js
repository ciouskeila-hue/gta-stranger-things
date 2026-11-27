// tests/sit_probe.js — m01 开场坐姿穿模量化 + 近景（不跑自动通关，只看开场第一句台词那几秒）
//   量：每个人（麦克 / 威尔）身上蒙皮网格顶点有多少落进椅子 / 桌子 / 屏风的静态网格里（正向），
//       以及椅腿 / 椅背 / 屏风上的采样点有多少落进身体里（反向：细管子穿过腿的情况正向量不出来）
//   用法：powershell -File tools\run_test.ps1 sit tests\sit_probe.js "http://127.0.0.1:8080/?act1=m01&world=0"
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.cast && window.__lvl.cast.length && window.__lvl.S && window.__lvl.S.chairs)`, 120000);
  await T.waitFor(`/地道里/.test((window.__lvl.el.sub && window.__lvl.el.sub.innerText) || '')`, 60000);
  await T.ev(`(() => { const L = window.__lvl, C = L.scene.position.constructor, V = (x, y, z) => new C(x, y, z);
    const by = n => L.cast.find(a => a.name === n);
    // 静态障碍：椅子、桌子（含屏风）的每个网格，按网格局部包围盒
    const obs = [];
    const addObs = (root, tag) => root.traverse(m => { if (!m.isMesh || m.userData.dyn || !m.geometry) return; if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); obs.push({ m, tag, bb: m.geometry.boundingBox }); });
    L.S.chairs.forEach((c, i) => addObs(c, 'chair' + i));
    addObs(L.S.table, 'table');
    // 每个障碍上的采样点（局部包围盒里的网格点，细的方向只取中线）
    for (const o of obs) { const b = o.bb, s = b.getSize(V()), pts = [];
      const n = s.toArray().map(x => x < 0.03 ? 1 : Math.min(8, Math.ceil(x / 0.03)));
      for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++)
        pts.push(V(n[0] > 1 ? b.min.x + s.x * (i + 0.5) / n[0] : (b.min.x + b.max.x) / 2, n[1] > 1 ? b.min.y + s.y * (j + 0.5) / n[1] : (b.min.y + b.max.y) / 2, n[2] > 1 ? b.min.z + s.z * (k + 0.5) / n[2] : (b.min.z + b.max.z) / 2));
      o.pts = pts; }
    const _v = V(), _w = V(), _a = V(), _b = V();
    const seg = (p, a, b, out) => { const ab = _b.copy(b).sub(a), t = Math.max(0, Math.min(1, _a.copy(p).sub(a).dot(ab) / Math.max(ab.lengthSq(), 1e-9))); return out.copy(a).addScaledVector(ab, t); };
    const part = n => /UpLeg|Thigh/i.test(n) ? 'thigh' : /Leg|Calf|Knee/i.test(n) ? 'shin' : /Foot|Toe/i.test(n) ? 'foot' : /ForeArm/i.test(n) ? 'forearm' : /Hand/i.test(n) ? 'hand' : /Arm|Shoulder/i.test(n) ? 'arm' : /Hips|Spine/i.test(n) ? 'torso' : 'head';
    window.__SIT = name => { const a = by(name); if (!a || !a.model) return null; a.model.updateMatrixWorld(true);
      const verts = [];
      a.model.traverse(m => { if (!m.isSkinnedMesh || !m.visible) return; const P = m.geometry.attributes.position, SI = m.geometry.attributes.skinIndex, SW = m.geometry.attributes.skinWeight;
        for (let i = 0; i < P.count; i += 2) { const v = V().fromBufferAttribute(P, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld);
          let bi = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > bw) { bw = w; bi = SI.getComponent(i, k); } }
          const bone = m.skeleton.bones[bi]; const ch = bone.children.find(c => c.isBone);
          const p0 = bone.getWorldPosition(V()), p1 = ch ? ch.getWorldPosition(V()) : p0.clone();
          const c = seg(v, p0, p1, V()); const nrm = v.clone().sub(c); const r = nrm.length(); if (r > 1e-5) nrm.divideScalar(r);
          verts.push({ v, n: nrm, part: part(bone.name) }); } });
      const res = { fwd: {}, rev: {}, worst: [] };
      // 正向：顶点在障碍局部包围盒里（收 2 mm 容差）
      for (const o of obs) { o.m.updateMatrixWorld(true); const inv = o.m.matrixWorld.clone().invert(), b = o.bb;
        for (const x of verts) { _v.copy(x.v).applyMatrix4(inv);
          if (_v.x > b.min.x + 0.002 && _v.x < b.max.x - 0.002 && _v.y > b.min.y + 0.002 && _v.y < b.max.y - 0.002 && _v.z > b.min.z + 0.002 && _v.z < b.max.z - 0.002) { const k = o.tag + ':' + x.part; res.fwd[k] = (res.fwd[k] || 0) + 1; } } }
      // 反向：障碍采样点在身体里（最近顶点的外法线背面，且离它 < 4 cm）
      for (const o of obs) { for (const lp of o.pts) { const p = _w.copy(lp).applyMatrix4(o.m.matrixWorld);
          let best = null, bd = 0.04 * 0.04; for (const x of verts) { const d = x.v.distanceToSquared(p); if (d < bd) { bd = d; best = x; } }
          if (!best) continue; const depth = _v.copy(best.v).sub(p).dot(best.n);
          if (depth > 0.006) { const k = o.tag + ':' + best.part; res.rev[k] = (res.rev[k] || 0) + 1; if (res.worst.length < 6 || depth > res.worst[res.worst.length - 1].d) { res.worst.push({ k, d: +depth.toFixed(3) }); res.worst.sort((q, r) => r.d - q.d); res.worst.length = Math.min(6, res.worst.length); } } } }
      // 关键骨在自己椅子局部坐标里的位置
      const ci = { '麦克': 0, '威尔': 1, '卢卡斯': 2, '达斯汀': 3 }[name] ?? 0, ch = L.S.chairs[ci]; ch.updateMatrixWorld(true);
      const loc = n => { const b = a.findBone && a.findBone(n); return b ? ch.worldToLocal(b.getWorldPosition(V())).toArray().map(v => +v.toFixed(3)) : null; };
      res.bones = { hips: loc('Hips'), thighL: loc('LeftUpLeg'), kneeL: loc('LeftLeg'), footL: loc('LeftFoot'), toeL: loc('LeftToeBase'), kneeR: loc('RightLeg'), footR: loc('RightFoot'), handL: loc('LeftHand'), handR: loc('RightHand'), head: loc('Head') };
      // 屁股 / 大腿离椅面：椅面范围（椅子局部 |x| < 0.2、|z| < 0.19）里躯干 / 大腿顶点的最低点 − 椅面上沿 0.465（负数 = 陷进椅面）
      { const inv = ch.matrixWorld.clone().invert(); let lo = 9; for (const x of verts) if (x.part === 'thigh' || x.part === 'torso') { _v.copy(x.v).applyMatrix4(inv); if (Math.abs(_v.x) < 0.2 && Math.abs(_v.z) < 0.19 && _v.y < lo) lo = _v.y; } res.seatGap = +(lo - 0.465).toFixed(3); }
      // 鞋底离地：脚部顶点按离哪只脚骨近分左右，取最低点 − 地面（地面 = 根节点高度 − yOff）
      { const g = a.root.position.y - (a.yOff || 0), fl = a.findBone && a.findBone('LeftFoot'), fr = a.findBone && a.findBone('RightFoot');
        if (fl && fr) { const pl = fl.getWorldPosition(V()), pr = fr.getWorldPosition(V()), lo = [9, 9];
          for (const x of verts) if (x.part === 'foot') { const k = x.v.distanceToSquared(pl) < x.v.distanceToSquared(pr) ? 0 : 1; if (x.v.y < lo[k]) lo[k] = x.v.y; }
          res.sole = lo.map(y => +(y - g).toFixed(3)); } }
      res.nv = verts.length; return res; };
    return 1; })()`);
  const all = [];
  for (let i = 0; i < 5; i++) {
    const r = await T.ev(`({ mike: window.__SIT('麦克'), will: window.__SIT('威尔'), lucas: window.__SIT('卢卡斯'), dustin: window.__SIT('达斯汀') })`).catch(e => ({ err: String(e).slice(0, 300) }));
    all.push(r); await T.sleep(700);
  }
  T.note({ sit: all });
  // 近景：两人坐姿左右侧、桌下
  await T.ev(`(() => { const L = window.__lvl, C = L.scene.position.constructor, V = (x, y, z) => new C(x, y, z); const by = n => L.cast.find(a => a.name === n);
    const yawF = a => { const y = a.root.rotation.y; return V(Math.sin(y), 0, Math.cos(y)); }, yawR = a => { const y = a.root.rotation.y; return V(Math.cos(y), 0, -Math.sin(y)); };
    const hips = a => a.bones && a.bones.hips ? a.bones.hips.getWorldPosition(V()) : a.pos.clone().add(V(0, 0.9, 0));
    const tbl = (x, y, z) => L.S.table.localToWorld(V(x, y, z));
    window.__SC = { side: (n, s) => { const a = by(n); const p = hips(a); return { pos: p.clone().addScaledVector(yawR(a), 1.15 * s).add(V(0, 0.3, 0)).addScaledVector(yawF(a), 0.15), look: p.clone().add(V(0, -0.1, 0)).addScaledVector(yawF(a), 0.2), mm: 28 }; },
      under: () => ({ pos: tbl(1.9, 0.35, 0.05), look: tbl(0, 0.3, 0), mm: 26 }), under2: () => ({ pos: tbl(-0.05, 0.35, 1.95), look: tbl(0, 0.3, 0), mm: 26 }), under3: () => ({ pos: tbl(-0.05, 0.35, -1.95), look: tbl(0, 0.3, 0), mm: 26 }) };
    window.__on = (k, a, b) => { const c = window.__SC[k](a, b); L.__sv = L.__sv || { shots: L.shots, mode: L.camMode }; L.shots = { pos: c.pos, look: c.look, pos2: c.pos, look2: c.look, mm: c.mm, mm2: c.mm, dur: 999, t: 0, ap: 0.2, ap2: 0.2 }; L.camMode = 'cine'; L.applyShot(0); return 1; };
    return 1; })()`);
  const cu = async (name, k, a, b) => { await T.ev(`window.__on(${JSON.stringify(k)}, ${JSON.stringify(a ?? null)}, ${JSON.stringify(b ?? null)})`); await T.sleep(150); await T.shot(name); };
  await cu('mike-R', 'side', '麦克', 1); await cu('mike-L', 'side', '麦克', -1);
  await cu('will-R', 'side', '威尔', 1); await cu('will-L', 'side', '威尔', -1);
  await cu('under-E', 'under'); await cu('under-S', 'under2'); await cu('under-N', 'under3');
};
