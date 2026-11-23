// shader-warm.js — 在黑场 / 载入画面后面把场景里所有材质的着色器编好，不卡主线程。
//
// 为什么：ANGLE（D3D11）上每个着色器程序第一次链接要 100–300 ms，序章 + 霍金斯加起来几百个程序。
// three.js 默认在第一次画到某个物体时同步编译（gl.getProgramInfoLog 会一直等到链接完成），
// 实测启动时主线程被卡住 20 秒以上。renderer.compileAsync 借 KHR_parallel_shader_compile 在驱动的
// 后台线程里编，主线程只隔一会儿查一下好了没有。
//
// 被隐藏的物体（按区块显隐的树、雨、室外天空……）也要编：编之前临时全部显示出来，compile() 是同步
// 遍历场景的，调用完立刻恢复原来的显隐，不会闪。
export function warmShaders(renderer, scene, camera, { timeout = 30000, label = '' } = {}) {
  const t0 = performance.now();
  const hidden = [];
  scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  let p;
  try { p = renderer.compileAsync ? renderer.compileAsync(scene, camera) : (renderer.compile(scene, camera), Promise.resolve()); }
  catch (e) { p = Promise.resolve(); }
  for (const o of hidden) o.visible = false;
  return Promise.race([p.catch(() => {}), new Promise(r => setTimeout(r, timeout))]).then(() => {
    const ms = Math.round(performance.now() - t0);
    (globalThis.__warm || (globalThis.__warm = [])).push({ label, ms, programs: renderer.info.programs ? renderer.info.programs.length : null });
    return ms;
  });
}
