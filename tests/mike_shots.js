// tests/mike_shots.js — 新麦克在各个动作里的截图（摆好动作当帧直接渲染 + 读画布，镜头完全由脚本控制）
//   挡在镜头和麦克之间的墙 / 家具临时隐藏；其他角色隐藏；景深关掉；像素比临时拉到 1.5
//   输出：桌面\新麦克动画截图\NN_动作.jpg + 00_总览.jpg（另存一份总览到 nancy-shots）
//   用法：URL=http://127.0.0.1:8080/?act1=m01 node C:\Users\pc\gta-pro.js mike-shots tests\mike_shots.js
const fs = require('fs'), path = require('path'), cp = require('child_process');
module.exports = async T => {
  const ev = e => T.ev(`(() => { try { ${e} } catch (x) { return { err: x.message + ' ' + (x.stack || '').split('\\n')[1] }; } })()`);
  let desk = null;
  try { desk = cp.execSync(`powershell -NoProfile -Command "[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetFolderPath('Desktop')"`, { encoding: 'utf8' }).trim(); } catch (e) { }
  if (!desk || !fs.existsSync(desk)) desk = ['C:\\Users\\pc\\OneDrive\\Desktop', 'C:\\Users\\pc\\OneDrive\\桌面', 'C:\\Users\\pc\\Desktop'].find(p => fs.existsSync(p)) || 'C:\\Users\\pc\\Desktop';
  const OUT = path.join(desk, '新麦克动画截图'); fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(OUT, f));
  T.note({ out: OUT });
  await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot' && window.__lvl.cast && window.__lvl.cast.some(a => a.ok && a.key === 'mike' && a.motion))`, 120000);
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) {
    const s = await ev(`const L = window.__lvl; return { c: L.inCine, m: L.canMove };`).catch(() => null);
    if (s && s.m && !s.c) break;
    if (s && s.c) await T.tap('Backspace', 40);
    await T.sleep(400);
  }
  await T.sleep(2500);
  const SH = [
    // [动作, 标签, 类型, 速度, 取帧(秒或比例), 机位角度°, 仰角, 特写]
    ['idle', '待机', 'loco', 0, 0.5, 35, 0.12],
    ['walk', '走路', 'loco', 1.3, 0.35, 35, 0.12],
    ['walk', '走路·侧面', 'loco', 1.3, 0.6, 90, 0.08],
    ['run', '跑步', 'loco', 3.5, 0.3, 35, 0.12],
    ['wave', '挥手', 'play', 0, 0.5, 25, 0.1],
    ['pickup', '捡东西', 'play', 0, 0.45, 45, 0.15],
    ['radio', '对讲机', 'play', 0, 0.5, 30, 0.1],
    ['opendoor', '开门', 'play', 0, 0.5, 60, 0.1],
    ['sit', '坐下', 'play', 0, 0.92, 40, 0.15],
    ['crawl', '爬', 'play', 0, 0.5, 60, 0.35],
    ['fear', '害怕', 'play', 0, 0.5, 30, 0.1],
    ['knocked', '倒地', 'play', 0, 0.88, 50, 0.45],
    ['cycle', '骑车', 'play', 0, 0.5, 80, 0.1],
    ['aim_pistol', '举枪', 'ov', 0, 1.0, 25, 0.1],
    ['tk_hold', '念力', 'ov', 0, 1.0, 25, 0.1],
    ['g_explain', '说话手势', 'g', 0, 0.5, 25, 0.1],
    ['walk', '脖子特写·正面', 'loco', 1.3, 0.35, 30, 0.08, 1],
    ['walk', '脖子特写·背后', 'loco', 1.3, 0.35, 160, 0.1, 1],
  ];
  const setup = await ev(`return import('/vendor/three.module.min.js').then(T3 => {
    const L = window.__lvl; const G = window.__game || {}; const r = L.renderer || G.renderer; const cam0 = L.camera || G.camera;
    if (!r || !cam0) return { err: 'no renderer/camera', keys: Object.keys(L).slice(0, 80) };
    const a = L.cast.find(c => c.ok && c.key === 'mike' && c.motion && c.name === '麦克') || L.cast.find(c => c.ok && c.key === 'mike' && c.motion);
    L.__dr = L.dynRes; L.dynRes = null; r.setPixelRatio(1.5); if (L.post.setScale) L.post.setScale(1); L.post.resize();
    for (const c of L.cast) if (c !== a && c.root) { c.__vis = c.root.visible; c.root.visible = false; }
    const N = ${SH.length}, cols = 4, rows = Math.ceil(N / cols);
    const sheet = document.createElement('canvas'); sheet.width = cols * 300; sheet.height = rows * 400;
    const sg = sheet.getContext('2d'); sg.fillStyle = '#1b1b1e'; sg.fillRect(0, 0, sheet.width, sheet.height);
    const cam = cam0.clone(); const ray = new T3.Raycaster();
    const mine = new Set(); a.root.traverse(o => mine.add(o));
    // 影棚模式：地下室太暗、桌椅挡人 —— 除麦克外的网格全部藏起来，补一套亮的三点光，灰色背景，关雾
    const studio = { hid: [], bg: L.scene.background, fog: L.scene.fog, lights: [] };
    L.scene.traverse(o => { if (o.isMesh && !mine.has(o) && o.visible) { o.visible = false; studio.hid.push(o); } });
    L.scene.background = new T3.Color(0x3c3d44); L.scene.fog = null;
    const hemi = new T3.HemisphereLight(0xffffff, 0x55504a, 1.6);
    const key = new T3.DirectionalLight(0xfff2e0, 2.4), fill = new T3.DirectionalLight(0xdfe8ff, 1.0), rim = new T3.DirectionalLight(0xffffff, 1.4);
    for (const l of [hemi, key, fill, rim]) { L.scene.add(l); studio.lights.push(l); }
    for (const l of [key, fill, rim]) { L.scene.add(l.target); studio.lights.push(l.target); }
    window.__studio = studio;
    const placeLights = (c, yaw) => {
      const P = (ang, up, d) => new T3.Vector3(c.x + Math.sin(yaw + ang) * d, c.y + up, c.z + Math.cos(yaw + ang) * d);
      key.position.copy(P(0.6, 1.6, 3)); fill.position.copy(P(-0.9, 0.6, 3)); rim.position.copy(P(Math.PI, 1.4, 3));
      for (const l of [key, fill, rim]) { l.target.position.copy(c); l.target.updateMatrixWorld(); }
    };
    const shoot = o => {
      const mo = a.motion;
      mo.cancel(); if (mo.setOverlay) mo.setOverlay(null);
      for (let k = 0; k < 40; k++) mo.update(1 / 30, o.spd);
      let ok = true;
      if (o.kind === 'play') ok = !!mo.play(o.clip, { instant: true, hold: true });
      else if (o.kind === 'ov') mo.setOverlay(o.clip);
      else if (o.kind === 'g') ok = !!mo.gesture(o.clip, 1, 1);
      const dur = (mo.durOf && mo.durOf(o.clip)) || 2.0;
      const tt = (o.kind === 'loco' || o.kind === 'ov') ? o.at : dur * o.at;
      const steps = Math.max(1, Math.round(tt * 30));
      for (let k = 0; k < steps; k++) mo.update(tt / steps, o.spd);
      a.root.updateMatrixWorld(true);
      // 模型按材质拆成好几个蒙皮网格（皮肤 / 头 / 衣服 / 鞋），包围盒要把所有部件都算上
      const parts = []; a.root.traverse(x => { if (x.isSkinnedMesh && x.visible) parts.push(x); });
      const v = new T3.Vector3(), lo = new T3.Vector3(1e9, 1e9, 1e9), hi = new T3.Vector3(-1e9, -1e9, -1e9);
      for (const mA of parts) { const n = mA.geometry.attributes.position.count; for (let k = 0; k < n; k += 5) { mA.getVertexPosition(k, v); v.applyMatrix4(mA.matrixWorld); lo.min(v); hi.max(v); } }
      let c, size;
      if (o.close && a.bones && a.bones.head) { c = a.bones.head.getWorldPosition(new T3.Vector3()); c.y -= 0.06; size = 0.42; }
      else { c = lo.clone().add(hi).multiplyScalar(0.5); size = Math.max(hi.y - lo.y, Math.max(hi.x - lo.x, hi.z - lo.z) / 0.75) * 1.14; }
      const W = r.domElement.width, H = r.domElement.height;
      cam.fov = 28; cam.aspect = W / H; cam.near = 0.03; cam.far = 300; cam.updateProjectionMatrix();
      const dist = size / 2 / Math.tan(cam.fov / 2 * Math.PI / 180);
      const yaw = a.root.rotation.y + o.ang * Math.PI / 180;
      cam.position.set(c.x + Math.sin(yaw) * dist * Math.cos(o.el), c.y + dist * Math.sin(o.el), c.z + Math.cos(yaw) * dist * Math.cos(o.el));
      cam.lookAt(c); cam.updateMatrixWorld(true); placeLights(c, yaw);
      // 挡在镜头和麦克之间的东西先藏起来
      const hidden = [];
      const tg = [c, new T3.Vector3(c.x, hi.y, c.z), new T3.Vector3(c.x, lo.y + 0.05, c.z), new T3.Vector3(lo.x, c.y, c.z), new T3.Vector3(hi.x, c.y, c.z)];
      for (let pass = 0; pass < 4; pass++) {
        let any = false;
        for (const p of tg) {
          const d = p.clone().sub(cam.position); const len = d.length(); ray.set(cam.position, d.normalize()); ray.far = len - 0.15; ray.near = 0;
          const hits = ray.intersectObjects(L.scene.children, true).filter(h => h.object.isMesh && h.object.visible && !mine.has(h.object));
          for (const h of hits) { h.object.visible = false; hidden.push(h.object); any = true; }
        }
        if (!any) break;
      }
      const u = L.post.uniforms || {}; const ap = u.uAperture ? u.uAperture.value : null; if (u.uAperture) u.uAperture.value = 0;
      L.scene.updateMatrixWorld(); L.post.render(L.scene, cam, 0);
      const cw = Math.round(H * 0.75);
      const tile = document.createElement('canvas'); tile.width = 600; tile.height = 800;
      const g = tile.getContext('2d'); g.drawImage(r.domElement, Math.round((W - cw) / 2), 0, cw, H, 0, 0, 600, 800);
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, 740, 600, 60);
      g.fillStyle = '#fff'; g.font = 'bold 30px "Microsoft YaHei", sans-serif'; g.fillText(o.label + (ok ? '' : '（没播出来）'), 18, 782);
      if (u.uAperture) u.uAperture.value = ap;
      for (const h of hidden) h.visible = true;
      const col = o.i % cols, row = Math.floor(o.i / cols); sg.drawImage(tile, col * 300, row * 400, 300, 400);
      mo.cancel(); if (mo.setOverlay) mo.setOverlay(null);
      return { ok, hid: hidden.length, url: tile.toDataURL('image/jpeg', 0.9) };
    };
    window.__ms = { L, r, a, sheet, shoot };
    return { ok: true, buf: [r.domElement.width, r.domElement.height], who: a.name, cast: L.cast.length };
  }).catch(x => ({ err: 'setup ' + x.message }));`);
  T.note({ setup });
  if (!setup || setup.err) return;
  const summary = [];
  for (let i = 0; i < SH.length; i++) {
    const [clip, label, kind, spd, at, ang, el, close] = SH[i];
    const res = await ev(`return window.__ms.shoot(${JSON.stringify({ i, clip, label, kind, spd, at, ang, el, close: !!close })});`);
    if (!res || res.err || !res.url) { summary.push({ label, err: res && res.err }); continue; }
    const f = path.join(OUT, `${String(i + 1).padStart(2, '0')}_${label}.jpg`);
    fs.writeFileSync(f, Buffer.from(res.url.split(',')[1], 'base64'));
    summary.push({ label, ok: res.ok, hid: res.hid });
    await T.sleep(150);
  }
  const sh = await ev(`return window.__ms.sheet.toDataURL('image/jpeg', 0.88);`);
  if (typeof sh === 'string') {
    const b = Buffer.from(sh.split(',')[1], 'base64');
    fs.writeFileSync(path.join(OUT, '00_总览.jpg'), b);
    fs.writeFileSync('C:\\Users\\pc\\nancy-shots\\mike_anim_sheet.jpg', b);
  }
  await ev(`const { L, r, a } = window.__ms; const st = window.__studio; if (st) { for (const o of st.hid) o.visible = true; for (const l of st.lights) L.scene.remove(l); L.scene.background = st.bg; L.scene.fog = st.fog; } for (const c of L.cast) if (c !== a && c.root && c.__vis !== undefined) c.root.visible = c.__vis; L.dynRes = L.__dr; return 1;`);
  T.note({ summary, files: fs.readdirSync(OUT) });
};
