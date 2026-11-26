// tests/st_orbit.js — 只留下一个 NPC（其余网格全部隐藏），相机绕它转一圈拍四张，看下载的角色模型本身是否正常（朝向、比例、贴图、坐姿）
//   用法：URL=http://127.0.0.1:8080/?act1=m01 node C:\Users\pc\gta-pro.js orbit-m01 tests\st_orbit.js
module.exports = async T => {
  const ev = e => T.ev(`(() => { try { ${e} } catch (x) { return { err: x.message + ' ' + (x.stack || '').split('\\n')[1] }; } })()`);
  await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot' && window.__lvl.player && window.__lvl.player.ok)`, 120000);
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) {
    const s = await ev(`const L = window.__lvl; return { c: L.inCine, m: L.canMove };`).catch(() => null);
    if (s && s.m && !s.c && Date.now() - t0 > 4000) break;
    if (s && s.c) await T.tap('Backspace', 40);
    await T.sleep(400);
  }
  await T.sleep(1200);
  const NM = process.env.WHO || '威尔';
  T.note({ setup: await ev(`const L = window.__lvl, a = L.speakers[${JSON.stringify(NM)}], R = L.api.renderer;
    if (!a) return { err: 'no actor', names: Object.keys(L.speakers || {}) };
    const vis0 = { root: a.root.visible, parent: !!a.root.parent, model: a.model ? a.model.visible : null };
    a.root.visible = true; if (a.model) a.model.visible = true;
    window.__vis0 = vis0;
    const mine = new Set(); a.root.traverse(o => mine.add(o));
    let hidden = 0, sceneRef = null;
    R.__orig = R.__orig || R.render.bind(R);
    const V = a.root.position.constructor;
    window.__orbit = { ang: 0, dist: 1.8 };
    // 补光：烘焙光没加载的关卡（如 m03 lightmap stale）里角色会全黑，这里只检查模型本身，所以给镜头挂一盏灯
    let fillL = null;
    R.render = (s, c) => {
      // 只处理主场景：后处理 / 动态分辨率的全屏层（正交相机、单个 quad）原样放过，否则会被藏掉或挪相机 → 全黑
      let top = a.root; while (top.parent) top = top.parent;
      if (s !== top || !c.isPerspectiveCamera) return R.__orig(s, c);
      if (!sceneRef) { sceneRef = s; s.traverse(o => { if (o.isMesh && !mine.has(o) && o.visible) { o.visible = false; o.userData.__hid = true; hidden++; } });
        if (${process.env.FILL !== '0'}) { let P = null; s.traverse(o => { if (!P && o.isPointLight) P = o; });
          if (P) { fillL = new P.constructor(0xfff2e0, 6, 0, 2); s.add(fillL); } }
      }
      if (fillL) fillL.position.copy(c.position).y += 0.3;
      a.root.updateMatrixWorld(true);
      const h = a.head(new V()); const base = a.root.position;
      const midY = (h.y + base.y) / 2;
      const o = window.__orbit; const yaw = a.root.rotation.y + o.ang;
      c.position.set(base.x + Math.sin(yaw) * o.dist, midY + 0.25, base.z + Math.cos(yaw) * o.dist);
      c.lookAt(base.x, midY, base.z); c.updateMatrixWorld();
      R.__orig(s, c);
    };
    const h = a.head(new V()), p = a.root.position;
    let sk = 0, mats = []; a.root.traverse(o => { if (o.isSkinnedMesh) { sk++; mats.push(o.material && o.material.name); } });
    const bones = a.bones ? Object.keys(a.bones) : [];
    return { head: [h.x, h.y, h.z].map(v => +v.toFixed(2)), root: [p.x, p.y, p.z].map(v => +v.toFixed(2)), modelRotY: a.model ? +a.model.rotation.y.toFixed(2) : null, modelScale: a.model ? +a.model.scale.x.toFixed(3) : null, skinned: sk, mats: mats.slice(0, 10), vis0, inScene: (() => { let p = a.root; while (p.parent) p = p.parent; return p.type; })(), bones, sitting: a.sit || a.seated || a.pose || null };`) });
  let i = 0;
  T.note({ dom: await ev(`const f = document.querySelector('.fade'); const cv = document.querySelector('canvas'); const out = { fadeOp: f && getComputedStyle(f).opacity, fadeZ: f && getComputedStyle(f).zIndex, cvZ: cv && getComputedStyle(cv).zIndex, cvSize: cv && [cv.width, cv.height, cv.style.display, getComputedStyle(cv).visibility] };
    if (${process.env.NOFADE !== '0'} && f) f.style.display = 'none'; return out;`) });
  for (const [ang, dist] of [[0, 1.8], [Math.PI / 2, 1.8], [Math.PI, 1.8], [-Math.PI / 2, 1.8], [0, 0.8]]) {
    await ev(`window.__orbit = { ang: ${ang}, dist: ${dist} }; return 1;`);
    await T.sleep(700);
    await T.shot(`${++i}`);
  }
  await ev(`const L = window.__lvl, R = L.api.renderer; if (R.__orig) R.render = R.__orig; return 1;`);
};
