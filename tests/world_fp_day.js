// tests/world_fp_day.js — 远景对比：玩家第一人称视角（眼高 1.65 m）、调试用的白天光照
//   白天不是游戏里的画面（第一章全是夜里），只是为了看清远景的布局、接缝和衔接；改前 / 改后用同一组机位
//   用法：URL="http://127.0.0.1:8081/?act1=m01&from=ride[&world=0]" node C:\Users\pc\gta-pro.js world-fp-<before|after> tests\world_fp_day.js
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.warmed && window.__lvl.phase && window.__lvl.phase !== 'boot')`, 150000);
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) { const s = await T.ev(`({ c: window.__lvl.inCine, m: window.__lvl.canMove })`).catch(() => null); if (s && s.m && !s.c) break; if (s && s.c) await T.tap('Backspace', 40); await T.sleep(400); }
  // 白天：天空、雾、半球光、把月光当太阳（暖白、从高处照），曝光不动
  await T.ev(`(() => { const L = window.__lvl, S = L.S, sc = S.scene;
    S.ambOut = { hemi: 1.6, sky: 0xdde8f4, gnd: 0x6e5c40, moon: 3.2, fog: [0xc6d2de, 0.0016] };   // 白天的薄霾：可见距离约 1.3 km
    sc.background = new (sc.fog.color.constructor)(0xa9c1db);
    const m = S.lights && S.lights.moon; if (m) { m.color.setHex(0xfff0da); m.position.set(60, 120, 40); }
    for (const el of document.querySelectorAll('#lvl > *')) if (el.tagName !== 'CANVAS' && !el.querySelector('canvas')) el.style.visibility = 'hidden';
    return 1; })()`);
  const setCam = (p, l, fov) => T.ev(`(() => { const L = window.__lvl, S = L.S; L.camMode = 'custom';
    const p = ${JSON.stringify(p)}, l = ${JSON.stringify(l)}; const ey = S.terrainY(p[0], p[1]) + 1.65;
    L.__fp = { p: [p[0], ey, p[1]], l: [l[0], ey + l[2], l[1]], fov: ${fov} };
    L.customCam = (dt, cam, post) => { const c = L.__fp; cam.position.set(c.p[0], c.p[1], c.p[2]); cam.up.set(0, 1, 0); cam.lookAt(c.l[0], c.l[1], c.l[2]); cam.fov = c.fov; cam.far = 260; cam.updateProjectionMatrix();
      if (post && post.uniforms && post.uniforms.uAperture) post.uniforms.uAperture.value = 0; if (L.player && L.player.root) L.player.root.visible = false; };
    L.canMove = false; return 1; })()`);
  // [名字, 站的位置 [x, z], 看向 [x, z, 相对眼高的高度差], 竖直视场角]
  const V = [
    ['yard-west', [6.5, 9], [-120, 40, 0], 50],                 // 惠勒家院子往西：地图西边界外
    ['street-south', [84, 23], [84, 140, 0], 50],               // 街上往南：玉米地、铁路
    ['street-east', [60, 18], [240, 0, 0], 50],                 // 街上往东：县道方向
    ['corner-southwest', [112, 23], [-80, 160, 0], 50],         // 街角往西南
    ['fork-north', [114, -52], [114, -420, 2], 50],             // 林道岔口往北：真树 → 补位树 → 远景树
    ['woods-east', [121, -108], [400, -112, 2], 50],            // 林子里往东
    ['edge-west', [-24, 30], [-200, 40, 0], 50],                // 西边界上往外
    ['county-southeast', [116, 2], [300, 160, 0], 50],          // 往东南
    ['south-edge', [60, 57], [60, 600, 0], 50],                 // 南边界上往外：1:1 的真实地形
    ['east-edge', [226, 20], [700, 80, 0], 50],                 // 东边界上往外
    ['north-end', [115, -246], [115, -900, 4], 50],             // 林道北头往外
    ['west-edge2', [-27, -15], [-600, -80, 0], 50],             // 西边界（林区那段）往外
  ];
  for (const [name, p, l, fov] of V) { await setCam(p, l, fov); await T.sleep(1800); await T.shot(name); }
  T.note({ views: V.map(v => v[0]), far: await T.ev(`(() => { const FW = window.__lvl.S.farWorld; return FW ? FW.stats : null; })()`) });
};
