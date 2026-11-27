// tests/face_lineup.js — 面部检查：在关卡里把每个模型挨个放到同一个位置（默认主角站的地方，用关卡自己的灯光），
//   镜头凑到脸前 0.6 m 拍五张：闭嘴 / 张嘴（jawOpen 0.65 + mouthWide 0.15）/ 真的在说一句话（lipsync 驱动，等 jawOpen > 0.4）/
//   眨眼（blinkL + blinkR = 1）/ 往旁边看（lookAt 一个侧前方的点，0.15 s 后拍：眼睛应该已经转过去、头还没转完）
//   另外记：有没有牙、口型 / 眨眼形态键、眼骨数、5 秒里自己眨了几次、看向时眼睛偏了多少度
//   用法：URL=http://127.0.0.1:8080/?act1=m01 LINEUP=mike,will node C:\Users\pc\gta-pro.js face-m01 tests\face_lineup.js
//   LINEUP 不给就拍所有说话的角色；SPOT=霍普 之类（关卡里的说话人名字）换位置
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.cast && window.__lvl.cast.length && window.__lvl.speakers)`, 120000);
  await T.sleep(2500);
  // 过场停在这里（台词永远说不完）：不然关卡自己的台词会叫停 / 指挥拍照的这个人（say() 让别人闭嘴、旁边的人转头去听）
  await T.ev(`(() => { const L = window.__lvl; L.say = () => new Promise(() => {}); L.sayBg = () => {}; if (L.hideSub) L.hideSub(); if (L.fade) L.fade(false, 0); if (L.letterbox) L.letterbox(false); return 1; })()`);
  await T.sleep(4000);
  const keys = (process.env.LINEUP || 'mike,will,lucas,dustin,joyce,hopper,claudia,eric,carla,nancy,eleven,brenner,mike_real').split(',');
  const spot = process.env.SPOT || '';
  await T.ev(`(() => { const L = window.__lvl; window.__FL = { mode: null, a: null };
    const R = L.api.renderer; const or = R.render.bind(R);
    R.render = (s, c) => {
      const S = window.__FL;
      if (S.a && S.mode && c.isPerspectiveCamera && s === L.scene) {
        const a = S.a;
        a.model.traverse(m => { const d = m.morphTargetDictionary; if (!d) return; const inf = m.morphTargetInfluences;
          const set = (k, v) => { if (d[k] != null) inf[d[k]] = v; };
          if (S.mode === 'closed' || S.mode === 'look') { set('jawOpen', 0); set('mouthWide', 0); set('mouthRound', 0); }
          if (S.mode === 'open') { set('jawOpen', 0.65); set('mouthWide', 0.15); set('mouthRound', 0); }
          if (S.mode !== 'blink' && S.mode !== 'look') { set('blinkL', 0); set('blinkR', 0); set('blink', 0); }
          if (S.mode === 'blink') { set('blinkL', 1); set('blinkR', 1); set('blink', 1); set('jawOpen', 0); set('mouthWide', 0); set('mouthRound', 0); }
          if (S.mode === 'talk' && d.jawOpen != null) S.jaw = inf[d.jawOpen]; });
        const h = a.head(c.position.clone()); let y = a.root.rotation.y;
        // 镜头放在脸正对的方向（待机时头会四处看，按身体朝向放镜头常常拍到侧脸）；看向那一张按身体朝向拍，看得出眼睛转了
        const L_ = a.motion && a.motion.life;
        if (L_ && L_.headDir && S.mode !== 'look') { const f = L_.headDir(new h.constructor()); if (Math.hypot(f.x, f.z) > 0.3) y = Math.atan2(f.x, f.z); }
        let eye = h.clone().add(new h.constructor(0, 0.045, 0)), face = h.clone().add(new h.constructor(Math.sin(y) * 0.07, 0.035, Math.cos(y) * 0.07));   // 头骨在下颌后面偏低：脸的中间（鼻子）在它前面 7 cm、上面 3.5 cm
        // 有牙齿网格就按牙的实际位置（蒙皮后）对准：各家骨架的头骨高低不一样，高个子按头骨拍会只拍到下巴
        if (!a._teethM) { a._teethM = []; a.model.traverse(m => { if (m.isMesh && /teeth/i.test((m.material && m.material.name) || '')) a._teethM.push(m); }); }
        if (a._teethM.length) { const acc = new h.constructor(); let n = 0;
          for (const m of a._teethM) { const P = m.geometry.attributes.position, st = Math.max(1, Math.floor(P.count / 24));
            for (let i = 0; i < P.count; i += st) { const v = new h.constructor().fromBufferAttribute(P, i); if (m.isSkinnedMesh && m.applyBoneTransform) m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); acc.add(v); n++; } }
          if (n) { acc.multiplyScalar(1 / n); face = acc.clone().add(new h.constructor(0, 0.035, 0)); eye = acc.clone().add(new h.constructor(-Math.sin(y) * 0.02, 0.035, -Math.cos(y) * 0.02)); } }
        const p0 = c.position.clone(), q0 = c.quaternion.clone(), f0 = c.fov, n0 = c.near; c.near = 0.38;   // 近处的东西（高个子头顶的吊灯）裁掉
        // 镜头和脸之间的小东西（吊灯、灯罩、架子）先藏起来：高个子的头正好顶在吊灯里，拍出来一片黄
        if (S.occA !== a) { S.occA = a; S.occ = [];
          const cp = new h.constructor(eye.x + Math.sin(y) * 0.6, eye.y + 0.01, eye.z + Math.cos(y) * 0.6);
          s.traverse(m => { if (!m.isMesh || !m.visible || !m.geometry) return; let p = m; while (p && p !== a.root) p = p.parent; if (p) return;
            if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); const bs = m.geometry.boundingSphere; if (!bs) return;
            const sc = m.matrixWorld.getMaxScaleOnAxis(), r = bs.radius * sc; if (r > 1.5) return;
            const cc = bs.center.clone().applyMatrix4(m.matrixWorld);
            for (let i = 0; i <= 8; i++) { const q = cp.clone().lerp(face, i / 8); if (q.distanceTo(cc) < r + 0.05) { S.occ.push(m); break; } } }); }
        for (const m of S.occ) m.visible = false;
        c.position.set(eye.x + Math.sin(y) * 0.6, eye.y + 0.01, eye.z + Math.cos(y) * 0.6); c.lookAt(face); c.fov = 26; c.updateProjectionMatrix(); c.updateMatrixWorld();
        if (L.post && L.post.uniforms) { L.post.uniforms.uAperture.value = 0; L.post.uniforms.uFocus.value = 0.6; }
        or(s, c); for (const m of S.occ) m.visible = true; c.position.copy(p0); c.quaternion.copy(q0); c.fov = f0; c.near = n0; c.updateProjectionMatrix(); c.updateMatrixWorld(); return;
      }
      or(s, c);
    };
    return 1; })()`);
  const res = {};
  for (const k of keys) {
    const ok = await T.ev(`(() => { const L = window.__lvl, S = window.__FL;
      const ref = ${JSON.stringify(spot)} ? L.speakers[${JSON.stringify(spot)}] : (L.player || L.cast.find(c => c.ok && c.vis));
      const x = ref.pos.x, z = ref.pos.z, yaw = ref.root.rotation.y;
      for (const c of L.cast) if (c.ok) c.show(false);
      const a = L.actor(${JSON.stringify(k)}, { name: 'F-' + ${JSON.stringify(k)} });
      if (!a.ok) return { ok: false };
      a.place(x, z, yaw); S.a = a; S.mode = null;
      let teeth = 0, jaw = 0, blink = 0, eyes = 0;
      a.model.traverse(m => { if (m.isMesh) { const n = (m.material && m.material.name) || ''; if (/teeth/i.test(n)) teeth++; const d = m.morphTargetDictionary; if (d && d.jawOpen != null) jaw++; if (d && (d.blinkL != null || d.blink != null)) blink++; }
        if (m.isBone && /(LeftEye|RightEye)$|^eye_[lr]$/i.test(m.name)) eyes++; });
      return { ok: true, mouth: !!a.mouth, face: !!a.faceLife, teeth, jawMeshes: jaw, blinkMeshes: blink, eyeBones: eyes }; })()`);
    res[k] = ok;
    if (!ok.ok) continue;
    await T.sleep(k === keys[0] ? 12000 : 1500);   // 第一个人：新材质要编着色器，头几秒是黑屏
    const b0 = await T.ev(`(window.__FL.a.faceLife ? window.__FL.a.faceLife.debug.blinks : -1)`);
    await T.ev(`(window.__FL.mode = 'closed', 1)`); await T.sleep(250); await T.shot(k + '-closed');
    await T.ev(`(window.__FL.mode = 'open', 1)`); await T.sleep(250); await T.shot(k + '-open');
    await T.ev(`(window.__FL.mode = 'blink', 1)`); await T.sleep(250); await T.shot(k + '-blink');
    if (ok.mouth) {
      await T.ev(`(() => { const S = window.__FL; S.mode = 'talk'; S.jaw = 0; S.a.mouth.speak('啊，你说什么？我们快走吧，他在那边等着。', 4); if (S.a.faceLife) S.a.faceLife.talk(4); return 1; })()`);
      const t0 = Date.now(); let j = 0;
      while (Date.now() - t0 < 3500) { j = await T.ev(`window.__FL.jaw || 0`); if (j > 0.4) break; await T.sleep(30); }
      await T.shot(k + '-talk'); res[k].talkJaw = +j.toFixed(2);
    }
    // 看向侧前方：0.15 s 后眼睛应该到了、头还在转
    await T.ev(`(() => { const S = window.__FL, a = S.a; S.mode = 'look'; if (a.mouth) a.mouth.stop();
      const h = a.head(); const y = a.root.rotation.y;
      const tg = h.clone().add(new h.constructor(Math.sin(y) * 1.5 + Math.cos(y) * 1.3, 0.1, Math.cos(y) * 1.5 - Math.sin(y) * 1.3));
      a.lookAt(tg, { hold: 4 }); return 1; })()`);
    await T.sleep(150);
    res[k].look015 = await T.ev(`(window.__FL.a.faceLife ? window.__FL.a.faceLife.debug : null)`);
    res[k].lookDeg015 = await T.ev(`(() => { const m = window.__FL.a.motion; const L = m && m.life; return L && L.debug ? L.debug.lookDeg : null; })()`);
    await T.shot(k + '-look');
    await T.sleep(1500);
    res[k].look165 = await T.ev(`(window.__FL.a.faceLife ? window.__FL.a.faceLife.debug : null)`);
    await T.ev(`(() => { const S = window.__FL; S.mode = null; S.a.lookAt(null); return 1; })()`);
    await T.sleep(2500);
    res[k].blinksIn5s = await T.ev(`(window.__FL.a.faceLife ? window.__FL.a.faceLife.debug.blinks : -1)`) - b0;
    await T.ev(`(() => { const S = window.__FL; S.mode = null; if (S.a) { S.a.show(false); S.a.mouth && S.a.mouth.stop(); } S.a = null; return 1; })()`);
  }
  T.note({ lineup: res });
};
