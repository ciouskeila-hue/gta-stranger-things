// tests/lip_check.js — 口型检查：进 m01 开场，每句台词说到一半时，镜头凑到说话人脸前 0.55 m 拍一张
//   （正常过场镜头离得远、嘴只有几个像素，看不出动没动）；同时记下各人 jawOpen 的最大值
//   用法：URL=http://127.0.0.1:8080/?act1=m01 node C:\Users\pc\gta-pro.js lip-m01 tests\lip_check.js
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.cast && window.__lvl.speakers)`, 120000);
  await T.ev(`(() => { const L = window.__lvl; window.__LIP = { lines: [], max: {} };
    const o = L.say; L.say = function (who, text, extra) { window.__LIP.lines.push({ who, text, t: performance.now() }); return o.apply(this, arguments); };
    const R = L.api.renderer; const or = R.render.bind(R);
    // 每帧记 jawOpen 最大值；__LIP.close 打开时把镜头放到说话人脸前
    R.render = (s, c) => {
      const S = window.__LIP;
      for (const a of L.cast) if (a.mouth && a.model) { let v = 0; a.model.traverse(m => { const d = m.morphTargetDictionary; if (d && d.jawOpen != null) v = Math.max(v, m.morphTargetInfluences[d.jawOpen]); }); S.max[a.name] = Math.max(S.max[a.name] || 0, v); }
      if (S.close && S.who && c.isPerspectiveCamera && s === L.scene) {
        const a = S.who; const h = a.head(c.position.clone()); const y = a.root.rotation.y;
        const eye = h.clone().add(new h.constructor(0, 0.05, 0)), mouth = h.clone().add(new h.constructor(Math.sin(y) * 0.075, 0.015, Math.cos(y) * 0.075));   // 头骨在下颌后面偏低：嘴在它前面 7.5 cm、上面 1.5 cm
        const p0 = c.position.clone(), q0 = c.quaternion.clone(), f0 = c.fov;
        c.position.set(eye.x + Math.sin(y) * 0.55, eye.y + 0.02, eye.z + Math.cos(y) * 0.55); c.lookAt(mouth); c.fov = 22; c.updateProjectionMatrix(); c.updateMatrixWorld();
        if (L.post && L.post.uniforms) { L.post.uniforms.uAperture.value = 0; L.post.uniforms.uFocus.value = 0.55; }   // 关掉景深：原来对焦在过场镜头的距离上，脸前 0.55 m 全糊
        or(s, c); c.position.copy(p0); c.quaternion.copy(q0); c.fov = f0; c.updateProjectionMatrix(); c.updateMatrixWorld(); return;
      }
      or(s, c);
    };
    return 1; })()`);
  const tap0 = T.tap.bind(T); T.tap = (k, ms) => k === 'Backspace' ? T.sleep(ms || 40) : tap0(k, ms);
  let seen = 0, shots = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 160000 && shots < 14) {
    await T.sleep(120);
    const s = await T.ev(`(() => { const L = window.__lvl, S = window.__LIP; const l = S.lines[S.lines.length - 1]; return { n: S.lines.length, age: l ? performance.now() - l.t : 0, who: l && l.who, text: l && l.text, phase: L.phase }; })()`).catch(() => null);
    if (!s) continue;
    if (s.phase && s.phase !== 'm01-1' && s.phase !== 'm01-2') break;
    if (s.n > seen && s.age > 420) {
      seen = s.n;
      const ok = await T.ev(`(() => { const L = window.__lvl, S = window.__LIP, l = S.lines[S.lines.length - 1]; const a = L.speakers[(l.who || '').replace(/（.*）/, '')]; if (!a || !a.ok) return false; S.who = a; S.close = true; return true; })()`);
      if (!ok) continue;
      await T.sleep(60); shots++; await T.shot('L' + s.n + '-' + (s.who || '').slice(0, 3));
      await T.ev(`(() => { window.__LIP.close = false; return 1; })()`);
    }
    // 城主那一段（可玩）：依次按 E 推进
    const st = await T.ev(`({ c: window.__lvl.inCine, m: window.__lvl.canMove, ph: window.__lvl.phase })`).catch(() => null);
    if (st && st.m && !st.c && st.ph === 'm01-2') { await T.ev(`(() => { const L = window.__lvl; if (L.use) L.use(); return 1; })()`); }
  }
  T.note({ lip: await T.ev(`(() => ({ max: window.__LIP.max, lines: window.__LIP.lines.map(l => l.who + '：' + l.text.slice(0, 10)) }))()`) });
};
