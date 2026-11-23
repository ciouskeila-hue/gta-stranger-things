// level-registry.js — 关卡注册表：任务 id → 关卡模块（按需动态载入）
//   每个模块导出 createMission(api)，返回 levelkit 的 L（有 frame / onKeyDown / … / finish，见 levelkit.js）。
//   api: { renderer, camera, keys, state, bindScanned, scanCache, createHeroMotion, mission, from, onMission(id), onExit(res) }
//   关卡结束时 onExit({ completed: true, id, next })：next 在 CHAIN 里就自动接着打下一关
export const LEVELS = {
  m01: () => import('./act1.js').then(m => m.createAct1),
  m02: () => import('./act1.js').then(m => m.createAct1),
  m03: () => import('./act1.js').then(m => m.createAct1),
  m04: () => import('./act1.js').then(m => m.createAct1),
  m05: () => import('./act1.js').then(m => m.createAct1),
  m06: () => import('./lv-m06m07.js').then(m => m.createMission),     // 墙里的声音（乔伊斯家 · 灯墙）
  m07: () => import('./lv-m06m07.js').then(m => m.createMission),     // RUN
  m08: () => import('./lv-m08m09.js').then(m => m.createMission),     // 霍普不信
  m09: () => import('./lv-m08m09.js').then(m => m.createMission),     // 州警
  m10: () => import('./lv-m10.js').then(m => m.createMission),        // 雨里的女孩
};
// 连着打的顺序（序章结束 → m01 → … → m10 → 回到霍金斯开放世界）
export const CHAIN = ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10'];
export const hasLevel = id => !!LEVELS[id];
