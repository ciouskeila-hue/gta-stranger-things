// 诊断：灯光、曝光、雾、全屏遮罩、镜头到角色之间的遮挡
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.player && window.__lvl.player.ok)`, 120000);
  await T.sleep(6000);
  const who = JSON.stringify(process.env.WHO || '乔伊斯');
  T.note({ d: await T.ev(`(() => { try {
    const L = window.__lvl, R = L.api.renderer, a = L.speakers[${who}];
    let root = a.root; while (root.parent) root = root.parent;
    const lights = []; let meshes = 0, hiddenMeshes = 0;
    root.traverse(o => {
      if (o.isLight) lights.push([o.type, +o.intensity.toFixed(2), o.visible, o.name]);
      if (o.isMesh) { meshes++; if (!o.visible) hiddenMeshes++; }
    });
    const ov = [...document.querySelectorAll('body *')].filter(e => {
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      return r.width > innerWidth * 0.8 && r.height > innerHeight * 0.8 && +s.opacity > 0.3 &&
        s.display !== 'none' && s.visibility !== 'hidden' && e.tagName !== 'CANVAS';
    }).map(e => e.tagName + '#' + e.id + '.' + e.className + ' op=' + getComputedStyle(e).opacity + ' bg=' + getComputedStyle(e).backgroundColor);
    const cam = L.api.camera;
    return {
      phase: L.phase, inCine: L.inCine,
      exposure: R.toneMappingExposure, toneMapping: R.toneMapping, outCS: R.outputColorSpace,
      nLights: lights.length, lights: lights.slice(0, 15),
      meshes, hiddenMeshes,
      bg: root.background && (root.background.getHexString ? root.background.getHexString() : 'tex'),
      env: !!root.environment,
      fog: root.fog && [root.fog.near, root.fog.far, root.fog.density, root.fog.color && root.fog.color.getHexString()],
      cam: cam && { near: cam.near, far: cam.far, pos: cam.position.toArray().map(v => +v.toFixed(2)) },
      overlays: ov.slice(0, 8)
    };
  } catch (x) { return { err: x.message + ' ' + (x.stack || '').split('\\n')[1] }; } })()`) });
};
