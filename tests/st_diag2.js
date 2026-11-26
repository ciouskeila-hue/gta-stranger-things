// 第二轮：灯离角色多远、.fade 层真实状态、画布中心像素
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.player && window.__lvl.player.ok)`, 120000);
  await T.sleep(6000);
  const who = JSON.stringify(process.env.WHO || '乔伊斯');
  T.note({ d: await T.ev(`(() => { try {
    const L = window.__lvl, a = L.speakers[${who}];
    let root = a.root; while (root.parent) root = root.parent;
    const p = a.root.getWorldPosition(a.root.position.clone());
    const lights = [];
    root.traverse(o => { if (o.isLight && !o.isHemisphereLight && !o.isDirectionalLight) {
      const w = o.getWorldPosition(o.position.clone());
      lights.push([o.type, +o.intensity.toFixed(2), +w.distanceTo(p).toFixed(1), o.distance]); } });
    const f = document.querySelector('.fade'), fs = f && getComputedStyle(f);
    const r = f && f.getBoundingClientRect();
    return { actor: p.toArray().map(v => +v.toFixed(2)), lights,
      fade: f && { op: fs.opacity, vis: fs.visibility, disp: fs.display, z: fs.zIndex, cls: f.className, rect: [r.width, r.height], pe: fs.pointerEvents } };
  } catch (x) { return { err: x.message }; } })()`) });
};
