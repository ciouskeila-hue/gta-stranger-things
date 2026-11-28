// tests/kneel_probe.js — m04 / m05 霍普跪姿（搜地面）和坡地上站着时脚 / 膝离地量数（不跑自动通关）
//   把霍普放到几个鞋印点（坡上），播 search，每 0.1 s 量：每条腿小腿（膝）/ 脚部顶点相对地面（S.groundY）的最低点、
//   站着时挑的鞋底顶点的最低点（和 anim_probe 的「脚穿地」同一量法）。SHOT=1 时在跪下 1.2 s 时冻住拍侧面 / 脚。
//   用法：$env:URL='http://127.0.0.1:8080/?act1=m04'; node C:\Users\pc\gta-pro.js kn-a tests\kneel_probe.js
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.cast && window.__lvl.cast.length && window.__lvl.testPts && window.__lvl.player)`, 120000);
  await T.sleep(4000);
  const TAG = process.env.TAG || 'x', SHOT = process.env.SHOT === '1';
  // OFF=actGround,…：关掉 motion-life 里 LIFE_FIX 的这些项（改前 / 改后对比）
  if (process.env.OFF) await T.ev(`(() => { for (const k of ${JSON.stringify(process.env.OFF.split(','))}) window.__lifeFix[k] = false; return 1; })()`);
  await T.ev(`(() => { const L = window.__lvl, C = L.scene.position.constructor, V = (x, y, z) => new C(x, y, z);
    const a = L.player.actor || L.cast.find(c => c.name === '霍普'); window.__KA = a;
    const gY = (x, z) => L.S.groundY(x, z);
    const part = n => /UpLeg|Thigh/i.test(n) ? 'thigh' : /Leg|Calf|Knee|shin/i.test(n) ? 'shin' : /Foot|Toe|ball/i.test(n) ? 'foot' : null;
    const side = n => /left|_l$|\\.l$/i.test(n) ? 0 : /right|_r$|\\.r$/i.test(n) ? 1 : -1;
    let cat = null, sole = null;
    window.__KM = () => { const m0 = a.model; m0.updateMatrixWorld(true); const v = V();
      if (!cat) { cat = []; m0.traverse(m => { if (!m.isSkinnedMesh || !m.visible) return; const SI = m.geometry.attributes.skinIndex, SW = m.geometry.attributes.skinWeight, P = m.geometry.attributes.position;
        for (let i = 0; i < P.count; i += 2) { let bi = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > bw) { bw = w; bi = SI.getComponent(i, k); } }
          const b = m.skeleton.bones[bi], p = part(b.name), s = side(b.name); if (p && p !== 'thigh' && s >= 0) cat.push([m, i, p, s]); } }); }
      const r = { shin: [9, 9], foot: [9, 9] };
      for (const [m, i, p, s] of cat) { v.fromBufferAttribute(m.geometry.attributes.position, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); const d = v.y - gY(v.x, v.z); if (d < r[p][s]) r[p][s] = d; }
      let sl = null; if (sole) { sl = 9; for (const [m, i] of sole) { v.fromBufferAttribute(m.geometry.attributes.position, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); const d = v.y - gY(v.x, v.z); if (d < sl) sl = d; } }
      const rp = a.root.position; return { shin: r.shin.map(x => +x.toFixed(3)), foot: r.foot.map(x => +x.toFixed(3)), sole: sl == null ? null : +sl.toFixed(3), root: +(rp.y - (a.yOff || 0) - gY(rp.x, rp.z)).toFixed(3), clip: a.motion && a.motion.playing }; };
    window.__KSOLE = () => { const all = [], v = V(); let lo = 9; a.model.updateMatrixWorld(true);
      a.model.traverse(m => { if (!m.isSkinnedMesh || !m.visible) return; const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i += 2) { v.fromBufferAttribute(P, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); all.push([m, i, v.y]); if (v.y < lo) lo = v.y; } });
      sole = all.filter(r => r[2] < lo + 0.06); return sole.length; };
    L.canMove = false; return 1; })()`);
  const P = await T.ev(`(() => { const L = window.__lvl, t = L.testPts, p = t.printPts; const ix = [2, ...t.cmpIdx]; return ix.map(i => [p[i].x, p[i].z]); })()`);
  const out = [];
  for (let k = 0; k < P.length; k++) {
    const [x, z] = P[k];
    await T.ev(`(() => { const a = window.__KA; if (a.motion && a.motion.playing) a.motion.cancel(); a.place(${x} - 0.5, ${z} + 0.2, 0.3); return 1; })()`);
    await T.waitFor(`!window.__KA.motion || !window.__KA.motion.playing`, 8000).catch(() => {});
    await T.sleep(1200);
    if (k === 0) out.push({ soleN: await T.ev(`window.__KSOLE()`) });
    // 站着（坡上）
    const st = []; for (let i = 0; i < 6; i++) { st.push(await T.ev(`window.__KM()`)); await T.sleep(100); }
    const dbg = await T.ev(`(() => { const L = window.__lvl, a = window.__KA, d = a.motion && a.motion.lifeDebug, p = a.root.position, g = (x, z) => L.S.groundY(x, z), e = 0.15, cam = L.api.camera.position;
      return { ik: d && d.ikW, feet: d && d.feet.map(f => [f.gok, f.gy, f.y, f.lock]), slope: [+((g(p.x + e, p.z) - g(p.x - e, p.z)) / (2 * e)).toFixed(2), +((g(p.x, p.z + e) - g(p.x, p.z - e)) / (2 * e)).toFixed(2)], ikOn: a.motion && a.motion.life && a.motion.life.ikOn, camD: +cam.distanceTo(p).toFixed(1), act: d && d.act })()`).catch(e => String(e).slice(0, 100));
    await T.ev(`(() => { const a = window.__KA; a.face(${x}, ${z}); a.play('search'); return 1; })()`);
    const kn = [];
    for (let i = 0; i < 28; i++) {
      await T.sleep(100);
      // 第三人称跟拍镜头离玩家几米；L.canMove=false 后游戏自己不再更新镜头位置，这里补上（和真实互动时镜头离人的距离一样），
      //   不然镜头可能停在上一次瞬移前的老位置（几十米开外），actGround 的「镜头远就不矫正」判断会被这个测试假象触发
      await T.ev(`(() => { const L = window.__lvl, a = window.__KA, c = L.api.camera.position, p = a.root.position; c.set(p.x, p.y + 0.3, p.z + 3); return 1; })()`);
      kn.push(await T.ev(`window.__KM()`));
      if (SHOT && k === +(process.env.SHOTPT ?? 2) && i === 12) {
        await T.ev(`(() => { const L = window.__lvl; L.api.state.timeScale = 0.0005; return 1; })()`);
        for (const [nm, s, f, h] of [['side', 1, 0.3, 0.55], ['sideL', -1, 0.3, 0.55], ['feet', 1, -0.2, 0.25]]) {
          await T.ev(`(() => { const L = window.__lvl, a = window.__KA, C = L.scene.position.constructor, V = (x, y, z) => new C(x, y, z); const y = a.root.rotation.y, F = V(Math.sin(y), 0, Math.cos(y)), R = V(Math.cos(y), 0, -Math.sin(y));
            const p = a.bones.hips.getWorldPosition(V()); const g = L.S.groundY(p.x, p.z); const look = V(p.x, g + ${h} * 0.6, p.z).addScaledVector(F, ${f});
            const pos = look.clone().addScaledVector(R, 1.25 * ${s}).add(V(0, 0.15, 0));
            L.__cuSave = L.__cuSave || { shots: L.shots, mode: L.camMode }; L.shots = { pos, look, pos2: pos, look2: look, mm: 30, mm2: 30, dur: 999, t: 0, ap: 0.15, ap2: 0.15 }; L.camMode = 'cine'; L.applyShot(0); return 1; })()`);
          await T.sleep(150); await T.shot(`kneel-${nm}-${TAG}`).catch(() => {});
        }
        await T.ev(`(() => { const L = window.__lvl, s = L.__cuSave; if (s) { L.shots = s.shots; L.camMode = s.mode; L.__cuSave = null; } L.api.state.timeScale = null; return 1; })()`);
      }
    }
    const mn = (arr, f) => +Math.min(...arr.map(f)).toFixed(3);
    out.push({ pt: k, dbg, stand: { sole: mn(st, r => r.sole ?? 9), foot: mn(st, r => Math.min(...r.foot)), root: st[0].root },
      kneel: { sole: mn(kn, r => r.sole ?? 9), foot: mn(kn, r => Math.min(...r.foot)), shin: mn(kn, r => Math.min(...r.shin)), pen: kn.filter(r => (r.sole ?? 9) < -0.04).length, n: kn.length,
        series: kn.filter((r, i) => i % 4 === 0).map(r => [r.sole, Math.min(...r.foot), Math.min(...r.shin)].join('/')).join(' ') } });
  }
  T.note({ kneel: out });
};
