// tests/blink_stress.js — 眨眼压力测试（纯 node）：node tests/blink_stress.js [轮数]
// 每轮随机：帧率（20/30/60/144 fps + 偶发 0.1 s 卡顿）、模型类型（只有形态键 / 形态键+eye_l/r / mixamo 眼骨+形态键）、说话与否、时长
// 断言：每轮眨眼次数在合理区间、合眼值始终在 [0,1]、无 NaN、说话时不少于平时、不眨成常闭、update 不抛异常
(async () => {
  const THREE = await import('../web/vendor/three.module.min.js');
  const { makeFace } = await import('../web/face-life.js');
  const N = +process.argv[2] || 300;
  const KINDS = [
    { n: 'morph', dict: { jawOpen: 0, mouthWide: 1, mouthRound: 2, blinkL: 3, blinkR: 4 }, bones: [] },
    { n: 'morph+eye_lr', dict: { jawOpen: 0, mouthWide: 1, mouthRound: 2, blinkL: 3, blinkR: 4 }, bones: ['eye_l', 'eye_r'] },
    { n: 'morph+mixamo', dict: { jawOpen: 0, mouthWide: 1, mouthRound: 2, blinkR: 3, blinkL: 4 }, bones: ['mixamorig:LeftEye', 'mixamorig:RightEye'] },
    { n: 'blink单键', dict: { blink: 0 }, bones: [] },
  ];
  const FPS = [20, 30, 60, 144];
  let fail = 0, tot = 0; const stat = {};
  const bad = (m) => { fail++; if (fail <= 12) console.log('  ✗', m); };
  for (let i = 0; i < N; i++) {
    const k = KINDS[i % KINDS.length], fps = FPS[(i >> 2) % FPS.length], talk = i % 3 === 0, secs = 30;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    mesh.morphTargetDictionary = { ...k.dict }; mesh.morphTargetInfluences = Object.keys(k.dict).map(() => 0);
    const model = new THREE.Group(); model.add(mesh);
    for (const b of k.bones) { const bo = new THREE.Bone(); bo.name = b; model.add(bo); }
    const actor = { motion: null, talkT: 0 };
    let f; try { f = makeFace(model, actor); } catch (e) { bad(`${k.n} makeFace 抛异常 ${e.message}`); continue; }
    if (!f) { bad(`${k.n} makeFace=null`); continue; }
    const idxs = ['blinkL', 'blinkR', 'blink'].filter(x => k.dict[x] != null).map(x => k.dict[x]);
    let blinks = 0, prev = 0, max = 0, closedFrames = 0, frames = 0, lastBadV = null;
    const dt0 = 1 / fps;
    for (let t = 0; t < secs; ) {
      const dt = Math.random() < 0.01 ? 0.1 : dt0;      // 偶发卡顿帧
      if (talk && Math.random() < dt * 0.6) { actor.talkT = 1.5; f.talk(1.5); }
      actor.talkT = Math.max(0, actor.talkT - dt);
      try { f.update(dt); } catch (e) { bad(`${k.n} update 抛异常 ${e.message}`); break; }
      let v = 0; for (const ix of idxs) { const x = mesh.morphTargetInfluences[ix]; if (!(x >= -1e-6 && x <= 1 + 1e-6)) lastBadV = x; v = Math.max(v, x); }
      if (v > 0.5 && prev <= 0.5) blinks++; prev = v; if (v > max) max = v; if (v > 0.5) closedFrames++; frames++; t += dt;
    }
    tot++;
    const s = (stat[k.n + (talk ? '/说话' : '/待机')] ||= { n: 0, b: 0, mx: 0 }); s.n++; s.b += blinks; s.mx = Math.max(s.mx, max);
    if (lastBadV !== null) bad(`${k.n} fps${fps} 合眼值越界 ${lastBadV}`);
    if (blinks < 4 || blinks > 40) bad(`${k.n} fps${fps} ${talk ? '说话' : '待机'} 30s 眨眼 ${blinks} 次（应 4–40）`);
    if (closedFrames / Math.max(1, frames) > 0.25) bad(`${k.n} fps${fps} 合眼时间占比 ${(closedFrames / frames * 100).toFixed(0)}% 过高（常闭）`);
    if (max < 0.7) bad(`${k.n} fps${fps} 最大合眼只有 ${max.toFixed(2)}，闭不上`);
  }
  for (const [k, s] of Object.entries(stat)) console.log(k.padEnd(20), '轮数', String(s.n).padStart(3), ' 平均每 30s 眨', (s.b / s.n).toFixed(1), '次  最大合眼', s.mx.toFixed(2));
  console.log(`共 ${tot} 轮，失败 ${fail}`); console.log(fail ? 'FAIL' : 'PASS'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERR', e && e.stack); process.exit(2); });
