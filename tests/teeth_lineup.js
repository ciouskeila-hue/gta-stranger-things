// tests/teeth_lineup.js — 牙齿检查：在关卡里把每个模型挨个放到同一个位置（默认麦克站的地方，用关卡自己的灯光），
//   镜头凑到嘴前 0.55 m 拍三张：闭嘴 / 张嘴（jawOpen 0.65 + mouthWide 0.15，相当于说“啊”的那一下）/ 真的在说一句话（lipsync 驱动，等到 jawOpen > 0.4 才拍）
//   用法：URL=http://127.0.0.1:8080/?act1=m01 LINEUP=mike,will,claudia node C:\Users\pc\gta-pro.js teeth-m01 tests\teeth_lineup.js
//   LINEUP 不给就拍 game.js 里所有模型；SPOT=麦克 / 霍普 …（关卡里的说话人名字）换位置
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.cast && window.__lvl.cast.length && window.__lvl.speakers)`, 120000);
  await T.sleep(2500);
  const keys = (process.env.LINEUP || 'mike,will,lucas,dustin,joyce,hopper,claudia,eric,carla,nancy,eleven,brenner').split(',');
  const spot = process.env.SPOT || '';
  await T.ev(`(() => { const L = window.__lvl; window.__TL = { mode: null, a: null, max: {} };
    const R = L.api.renderer; const or = R.render.bind(R);
    R.render = (s, c) => {
      const S = window.__TL;
      if (S.a && S.mode && c.isPerspectiveCamera && s === L.scene) {
        const a = S.a;
        a.model.traverse(m => { const d = m.morphTargetDictionary; if (!d || d.jawOpen == null) return; const inf = m.morphTargetInfluences;
          if (S.mode === 'closed') { inf[d.jawOpen] = 0; if (d.mouthWide != null) inf[d.mouthWide] = 0; if (d.mouthRound != null) inf[d.mouthRound] = 0; }
          if (S.mode === 'open') { inf[d.jawOpen] = 0.65; if (d.mouthWide != null) inf[d.mouthWide] = 0.15; if (d.mouthRound != null) inf[d.mouthRound] = 0; }
          if (S.mode === 'talk') S.jaw = inf[d.jawOpen]; });
        const h = a.head(c.position.clone()); const y = a.root.rotation.y;
        const eye = h.clone().add(new h.constructor(0, 0.05, 0)), mouth = h.clone().add(new h.constructor(Math.sin(y) * 0.075, 0.015, Math.cos(y) * 0.075));
        const p0 = c.position.clone(), q0 = c.quaternion.clone(), f0 = c.fov;
        c.position.set(eye.x + Math.sin(y) * 0.55, eye.y + 0.02, eye.z + Math.cos(y) * 0.55); c.lookAt(mouth); c.fov = 22; c.updateProjectionMatrix(); c.updateMatrixWorld();
        if (L.post && L.post.uniforms) { L.post.uniforms.uAperture.value = 0; L.post.uniforms.uFocus.value = 0.55; }
        or(s, c); c.position.copy(p0); c.quaternion.copy(q0); c.fov = f0; c.updateProjectionMatrix(); c.updateMatrixWorld(); return;
      }
      or(s, c);
    };
    return 1; })()`);
  const res = {};
  for (const k of keys) {
    const ok = await T.ev(`(() => { const L = window.__lvl, S = window.__TL;
      const ref = ${JSON.stringify(spot)} ? L.speakers[${JSON.stringify(spot)}] : (L.player || L.cast.find(c => c.ok && c.vis));
      const x = ref.pos.x, z = ref.pos.z, yaw = ref.root.rotation.y;
      for (const c of L.cast) if (c.ok) c.show(false);
      const a = L.actor(${JSON.stringify(k)}, { name: 'T-' + ${JSON.stringify(k)} });
      if (!a.ok) return { ok: false };
      a.place(x, z, yaw); S.a = a; S.mode = null;
      let teeth = 0, keyed = 0; a.model.traverse(m => { if (m.isMesh) { const n = (m.material && m.material.name) || ''; if (/teeth/i.test(n)) teeth++; if (m.morphTargetDictionary && m.morphTargetDictionary.jawOpen != null) keyed++; } });
      return { ok: true, mouth: !!a.mouth, teeth, keyed }; })()`);
    res[k] = ok;
    if (!ok.ok) continue;
    await T.sleep(1500);
    await T.ev(`(window.__TL.mode = 'closed', 1)`); await T.sleep(250); await T.shot(k + '-closed');
    await T.ev(`(window.__TL.mode = 'open', 1)`); await T.sleep(250); await T.shot(k + '-open');
    if (ok.mouth) {
      await T.ev(`(() => { const S = window.__TL; S.mode = 'talk'; S.jaw = 0; S.a.mouth.speak('啊，你说什么？我们快走吧，他在那边等着。', 4); return 1; })()`);
      const t0 = Date.now(); let j = 0;
      while (Date.now() - t0 < 3500) { j = await T.ev(`window.__TL.jaw || 0`); if (j > 0.4) break; await T.sleep(30); }
      await T.shot(k + '-talk'); res[k].talkJaw = +j.toFixed(2);
    }
    await T.ev(`(() => { const S = window.__TL; S.mode = null; if (S.a) { S.a.show(false); S.a.mouth && S.a.mouth.stop(); } S.a = null; return 1; })()`);
  }
  T.note({ lineup: res });
};
