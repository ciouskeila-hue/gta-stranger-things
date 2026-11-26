// tests/world_roads.js — 远景道路检查（白天调试光）：两个出口的第一人称（眼高 1.65 m）、出口近处俯视、整片俯视、南边斜看
//   用法：URL="http://127.0.0.1:8081/?act1=m01&from=ride" node C:\Users\pc\gta-pro.js world-roads tests\world_roads.js
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.warmed && window.__lvl.phase && window.__lvl.phase !== 'boot')`, 150000);
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) { const s = await T.ev(`({ c: window.__lvl.inCine, m: window.__lvl.canMove })`).catch(() => null); if (s && s.m && !s.c) break; if (s && s.c) await T.tap('Backspace', 40); await T.sleep(400); }
  await T.ev(`(() => { const L = window.__lvl, S = L.S, sc = S.scene;
    S.ambOut = { hemi: 1.6, sky: 0xdde8f4, gnd: 0x6e5c40, moon: 3.2, fog: [0xc6d2de, 0.0016] };
    sc.background = new (sc.fog.color.constructor)(0xa9c1db);
    const m = S.lights && S.lights.moon; if (m) { m.color.setHex(0xfff0da); m.position.set(60, 120, 40); }
    for (const el of document.querySelectorAll('#lvl > *')) if (el.tagName !== 'CANVAS' && !el.querySelector('canvas')) el.style.visibility = 'hidden';
    return 1; })()`);
  const cam = (p, l, fov, far = 3200, fp = false, fog = null) => T.ev(`(() => { const L = window.__lvl, S = L.S; L.camMode = 'custom';
    let p = ${JSON.stringify(p)}, l = ${JSON.stringify(l)}; if (${fp}) { const ey = S.terrainY(p[0], p[2]) + 1.65; p = [p[0], ey, p[2]]; l = [l[0], ey + l[1], l[2]]; }
    ${fog != null ? `S.ambOut.fog[1] = ${fog};` : ''}
    L.__rc = { p, l, fov: ${fov}, far: ${far} };
    L.customCam = (dt, cam, post) => { const c = L.__rc; cam.position.set(...c.p); cam.up.set(0, 1, 0); cam.lookAt(...c.l); cam.fov = c.fov; cam.far = c.far; cam.updateProjectionMatrix(); if (post && post.uniforms && post.uniforms.uAperture) post.uniforms.uAperture.value = 0; if (L.player && L.player.root) L.player.root.visible = false; };
    L.canMove = false; return 1; })()`);
  const V = [
    ['W-exit-fp', [-8, 0, 18.5], [-300, 0, 30], 50, 3200, true],          // 主街往西出镇
    ['W-exit-back', [-140, 0, 40], [0, -2, 18], 50, 3200, true],         // 西边路上回头看镇子
    ['E-exit-fp', [205, 0, -60.5], [500, 0, -90], 50, 3200, true],       // 东去县道往东出图
    ['E-exit-back', [340, 0, -95], [200, -2, -60], 50, 3200, true],      // 东边路上回头看
    ['W-exit-top', [-60, 90, 30.1], [-60, 0, 30], 50],
    ['E-exit-top', [260, 90, -70.1], [260, 0, -70], 50],
    ['top-wide', [100, 1500, -95.1], [100, 0, -95], 55, 4000, false, 0.0003],
    ['south-low', [60, 60, 300], [60, 0, 40], 50, 4000, false, 0.0012],
  ];
  for (const [name, p, l, fov, far, fp, fog] of V) { await cam(p, l, fov, far || 3200, !!fp, fog); await T.sleep(2000); await T.shot(name); }
  T.note({ far: await T.ev(`(() => { const S = window.__lvl.S, FW = S.farWorld; const fr = FW.parts.find(p => p.kind === 'roads'); const pm = m => m && { type: m.type, color: m.color && m.color.getHexString(), rough: m.roughness, metal: m.metalness, env: m.envMapIntensity, map: !!m.map, side: m.side, key: m.customProgramCacheKey && m.customProgramCacheKey() };
    return { stats: FW.stats, roadParts: FW.parts.filter(p => /road|shoulder|junction/.test(p.kind)).map(p => p.layer + ':' + p.kind), gameRoad: pm(S.roadMat), farRoad: pm(fr && fr.mesh.material) }; })()`) });
};
