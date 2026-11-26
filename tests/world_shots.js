// tests/world_shots.js — 地图扩充的对比截图 + 帧率：固定机位（改前 / 改后同一组），外加几张俯瞰（调试视角：雾调淡、补光，只为看清布局）
//   改前 = 同一份代码加 ?world=0（远景整个不建，和改动前的代码路径一致）；改后 = 不加。
//   用法：URL="http://127.0.0.1:8081/?act1=m01&from=ride&world=0" node C:\Users\pc\gta-pro.js world-before-m01 tests\world_shots.js
//   帧率：第三人称默认机位静置 6 秒、和每个机位各量 3 秒（rAF 计数），连同 renderer.info 的 draw call / 三角形数记进 notes
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.warmed && window.__lvl.phase && window.__lvl.phase !== 'boot')`, 150000);
  // 跳开场过场，等到能动
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) { const s = await T.ev(`({ c: window.__lvl.inCine, m: window.__lvl.canMove, ph: window.__lvl.phase })`).catch(() => null); if (s && s.m && !s.c) break; if (s && s.c) await T.tap('Backspace', 40); await T.sleep(400); }
  // 帧率可比：关掉关卡的动态分辨率（levelkit 的 L.dynRes 会在 < 26 fps 时把像素比降到 0.6×），像素比固定成 1
  await T.ev(`(() => { const L = window.__lvl, R = L.api.renderer; if (L.dynRes) { L.dynRes.t = -1e9; L.dynRes.p = 1; } R.setPixelRatio(1); if (L.post && L.post.resize) L.post.resize(); window.dispatchEvent(new Event('resize')); return 1; })()`);
  await T.sleep(2500);
  // renderer.info 在每次 render() 都会清零（后处理最后一遍只有一个全屏三角形），所以关掉 autoReset、按整段时间累计再除帧数
  const fps = ms => T.ev(`new Promise(r => { const R = window.__lvl.api.renderer; R.info.autoReset = false; R.info.reset(); let n = 0, t0 = performance.now(), mx = 0, last = t0; const f = t => { n++; mx = Math.max(mx, t - last); last = t; if (t - t0 < ${ms}) requestAnimationFrame(f); else { const o = { fps: +(n * 1000 / (t - t0)).toFixed(1), worstMs: +mx.toFixed(1), callsPerFrame: Math.round(R.info.render.calls / n), trisPerFrame: Math.round(R.info.render.triangles / n), pr: R.getPixelRatio() }; R.info.autoReset = true; r(o); } }; requestAnimationFrame(f); })`);
  const info = await T.ev(`(() => { const L = window.__lvl, FW = L.S.farWorld; return { id: L.id, phase: L.phase, far: FW ? FW.stats : null, size: [innerWidth, innerHeight], pr: L.api.renderer.getPixelRatio() }; })()`);
  T.note({ info });
  T.note({ fpsDefault: await fps(6000) });
  await T.shot('default');
  const id = info.id;
  const P = id === 'm04' ? [
    ['woods-east', [121, 1.7, -108], [300, 6, -112], 50],
    ['woods-north', [116, 1.7, -150], [118, 8, -400], 50],
    ['fork-south', [114, 1.7, -66], [60, 6, 140], 45],
  ] : [
    ['yard-west', [6.5, 1.7, 9], [-80, 6, 36], 45],
    ['maple-south-corn', [84, 1.7, 23], [84, 2.5, 90], 45],
    ['maple-east', [60, 1.7, 18], [150, 6, 0], 45],
    ['corner-southwest', [112, 1.8, 23], [-60, 10, 120], 45],
    ['fork-north', [114, 1.7, -52], [114, 8, -320], 45],
    ['edge-west', [-24, 1.7, 30], [-160, 8, 40], 50],
    ['county-southeast', [116, 1.7, 2], [260, 8, 140], 45],
  ];
  const TOP = [
    ['top-down', [100, 640, -94.9], [100, 0, -95], 52, 2000],
    ['oblique-sw', [-230, 190, 280], [90, 0, -90], 42, 1200],
    ['oblique-ne', [400, 170, -440], [60, 0, -30], 42, 1200],
  ];
  const setCam = (p, l, mm, far = 260) => T.ev(`(() => { const L = window.__lvl; L.camMode = 'custom'; L.__wsCam = { p: ${JSON.stringify(p)}, l: ${JSON.stringify(l)}, fov: ${mm}, far: ${far} };
    L.customCam = (dt, cam, post) => { const c = L.__wsCam; cam.position.set(c.p[0], c.p[1], c.p[2]); cam.up.set(0, 1, 0); cam.lookAt(c.l[0], c.l[1], c.l[2]); cam.fov = c.fov; cam.far = c.far; cam.updateProjectionMatrix(); if (post && post.uniforms) { if (post.uniforms.uAperture) post.uniforms.uAperture.value = 0; } };
    L.canMove = false; return 1; })()`);
  const fpsPer = {}, only = process.env.WS_FPS_ONLY === '1';   // 只量帧率（不截图、不拍俯瞰）：安静的机器上改前 / 改后交替多跑几轮
  for (const [name, p, l, fov] of P) { await setCam(p, l, fov); await T.sleep(1800); fpsPer[name] = await fps(3000); if (!only) await T.shot(name); }
  T.note({ fpsPer });
  if (only) return;
  // 俯瞰（调试视角）：雾调淡、环境光补亮，镜头远裁剪面放大；不是游戏里的画面
  await T.ev(`(() => { const S = window.__lvl.S; S.__amb0 = JSON.stringify(S.ambOut); S.ambOut = Object.assign({}, S.ambOut, { fog: [S.ambOut.fog[0], 0.00035], hemi: 1.6, moon: 1.4 }); if (S.cullD) { S.__cull0 = S.cullD; S.cullD = 900; } return 1; })()`);
  for (const [name, p, l, fov, far] of TOP) { await setCam(p, l, fov, far); await T.sleep(2200); await T.shot(name); }
  await T.ev(`(() => { const S = window.__lvl.S; S.ambOut = JSON.parse(S.__amb0); if (S.__cull0) S.cullD = S.__cull0; return 1; })()`);
};
