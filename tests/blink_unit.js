// tests/blink_unit.js — 眨眼单元测试（纯 node，不开浏览器 / 游戏）：node tests/blink_unit.js
// 造一个只有 blinkL / blinkR 形态键的假角色（没有 motion、没有眼骨，等同路人 / 序章里的角色），跑 20 秒，数眨眼次数和最大合眼程度
(async () => {
  const THREE = await import('../web/vendor/three.module.min.js');
  const { makeFace } = await import('../web/face-life.js');
  const run = (label, mk, secs = 20, dt = 1 / 30) => {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    mesh.morphTargetDictionary = mk.dict; mesh.morphTargetInfluences = mk.dict ? Object.keys(mk.dict).map(() => 0) : [];
    const model = new THREE.Group(); model.add(mesh);
    if (mk.bones) for (const n of mk.bones) { const b = new THREE.Bone(); b.name = n; model.add(b); }
    const actor = { motion: null, talkT: 0 };
    const f = makeFace(model, actor);
    if (!f) { console.log(label.padEnd(26), 'makeFace → null（不会眨眼）'); return 0; }
    let max = 0, blinks = 0, prev = 0, nan = false;
    for (let t = 0; t < secs; t += dt) {
      f.update(dt);
      const v = mk.dict ? Math.max(...mesh.morphTargetInfluences.slice(mk.dict.blinkL, mk.dict.blinkL + 1)) : 0; if (Number.isNaN(v)) nan = true;
      if (v > 0.5 && prev <= 0.5) blinks++; prev = v; if (v > max) max = v;
    }
    console.log(label.padEnd(26), '20 秒眨眼', String(blinks).padStart(2), '次  最大合眼', max.toFixed(2), nan ? ' ⚠NaN' : '');
    return blinks;
  };
  const a = run('只有形态键(路人/序章)', { dict: { jawOpen: 0, mouthWide: 1, mouthRound: 2, blinkL: 3, blinkR: 4 } });
  const b = run('形态键+eye_l/eye_r 骨', { dict: { jawOpen: 0, mouthWide: 1, mouthRound: 2, blinkL: 3, blinkR: 4 }, bones: ['eye_l', 'eye_r'] });
  const c = run('只有 mixamo 眼骨(无形态键)', { dict: null, bones: ['mixamorig:LeftEye', 'mixamorig:RightEye'] });
  const ok = a >= 3 && b >= 3;
  console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
})().catch(e => { console.error('ERR', e && e.message); process.exit(2); });
