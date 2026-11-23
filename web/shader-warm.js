// shader-warm.js — 在黑场 / 载入画面后面把场景里所有材质的着色器编好、贴图传到显卡，不卡主线程。
//
// 为什么：ANGLE（D3D11）上每个着色器程序第一次链接要 100–300 ms，序章 + 霍金斯加起来几百个程序。
// three.js 默认在第一次画到某个物体时同步编译（gl.getProgramInfoLog 会一直等到链接完成），
// 实测启动时主线程被卡住 20 秒以上。renderer.compileAsync 借 KHR_parallel_shader_compile 在驱动的
// 后台线程里编，主线程只隔一会儿查一下好了没有。
// 贴图同理：第一次用到时才 texImage2D 上传（实测 6 秒），这里按每帧 25 ms 的预算一张张传。
//
// 被隐藏的物体（按区块显隐的树、雨、室外天空……）也要编：编之前临时全部显示出来，compile() 是同步
// 遍历场景的，调用完立刻恢复原来的显隐，不会闪。
const frameWait = () => new Promise(r => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 16)));

export function warmShaders(renderer, scene, camera, { timeout = 30000, label = '', textures = true } = {}) {
  const t0 = performance.now();
  const hidden = [];
  scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  // 贴图清单（趁所有物体都显示着的时候收集）
  const texs = new Set();
  if (textures) scene.traverse(o => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) for (const k in m) { const t = m[k]; if (t && t.isTexture && !t.isRenderTargetTexture && t.image) texs.add(t); }
  });
  let p;
  try { p = renderer.compileAsync ? renderer.compileAsync(scene, camera) : (renderer.compile(scene, camera), Promise.resolve()); }
  catch (e) { p = Promise.resolve(); }
  for (const o of hidden) o.visible = false;
  const upload = async () => {
    if (!renderer.initTexture) return 0;
    let n = 0, tb = performance.now();
    for (const t of texs) {
      try { renderer.initTexture(t); n++; } catch (e) { }
      if (performance.now() - tb > 25) { await frameWait(); tb = performance.now(); }
    }
    return n;
  };
  const work = Promise.all([p.catch(() => {}), upload()]);
  return Promise.race([work, new Promise(r => setTimeout(r, timeout))]).then(() => {
    const ms = Math.round(performance.now() - t0);
    (globalThis.__warm || (globalThis.__warm = [])).push({ label, ms, textures: texs.size, programs: renderer.info.programs ? renderer.info.programs.length : null });
    return ms;
  });
}
