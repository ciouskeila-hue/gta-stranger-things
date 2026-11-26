// level-registry.js — 关卡注册表：任务 id → 关卡模块（按需动态载入）
//   每个模块导出 createMission(api)，返回 levelkit 的 L（有 frame / onKeyDown / … / finish，见 levelkit.js）。
//   api: { renderer, camera, keys, state, bindScanned, scanCache, createHeroMotion, mission, from, onMission(id), onExit(res) }
//   关卡结束时 onExit({ completed: true, id, next })：next 在 CHAIN 里就自动接着打下一关
//   m11 以后按剧本分批由团队开发（见 TEAM_BRIEF.md），一批一个文件：lv-<批次>.js + set-<批次>.js
const mod = f => () => import(f).then(m => m.createMission);
export const LEVELS = {
  m01: () => import('./act1.js').then(m => m.createAct1),
  m02: () => import('./act1.js').then(m => m.createAct1),
  m03: () => import('./act1.js').then(m => m.createAct1),
  m04: () => import('./act1.js').then(m => m.createAct1),
  m05: () => import('./act1.js').then(m => m.createAct1),
  m06: mod('./lv-m06m07.js'), m07: mod('./lv-m06m07.js'),            // 第二幕：墙里的声音 / RUN
  m08: mod('./lv-m08m09.js'), m09: mod('./lv-m08m09.js'),            // 霍普不信 / 州警
  m10: mod('./lv-m10.js'),                                           // 第三幕：雨里的女孩
  m11: mod('./lv-m11m14.js'), m12: mod('./lv-m11m14.js'), m13: mod('./lv-m11m14.js'), m14: mod('./lv-m11m14.js'),
  m15: mod('./lv-m15m20.js'), m16: mod('./lv-m15m20.js'), m17: mod('./lv-m15m20.js'), m18: mod('./lv-m15m20.js'), m19: mod('./lv-m15m20.js'), m20: mod('./lv-m15m20.js'),
  m21: mod('./lv-m21m27.js'), m22: mod('./lv-m21m27.js'), m23: mod('./lv-m21m27.js'), m24: mod('./lv-m21m27.js'), m25: mod('./lv-m21m27.js'), m26: mod('./lv-m21m27.js'), m27: mod('./lv-m21m27.js'),
  m28: mod('./lv-m28m33.js'), m29: mod('./lv-m28m33.js'), m30: mod('./lv-m28m33.js'), m31: mod('./lv-m28m33.js'), m32: mod('./lv-m28m33.js'), m33: mod('./lv-m28m33.js'),
  m33a: mod('./lv-m33a-m34.js'), m33b: mod('./lv-m33a-m34.js'), m33c: mod('./lv-m33a-m34.js'), m33d: mod('./lv-m33a-m34.js'), m33e: mod('./lv-m33a-m34.js'), m34: mod('./lv-m33a-m34.js'),
  m35: mod('./lv-m35m39.js'), m36: mod('./lv-m35m39.js'), m37: mod('./lv-m35m39.js'), m38: mod('./lv-m35m39.js'), m39: mod('./lv-m35m39.js'),
  m40: mod('./lv-m40m42.js'), m41: mod('./lv-m40m42.js'), m42: mod('./lv-m40m42.js'),
};
// 已经审完、合并、能玩的关卡。正常游玩只开放这些；每合并一批，主代理把那一批加进来。
//   还在开发的关卡只有地址里带 ?act1=<任务id>（子代理测试用）时才能进，玩家打完 m10 不会掉进没做完的关卡。
const RELEASED = new Set(['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10']);
const DEV_ENTRY = (() => { try { return new URLSearchParams(location.search).has('act1'); } catch (e) { return false; } })();
// 暂时全部开放：所有关卡都能直接选（ALL_OPEN = false 恢复只开放 RELEASED）
const ALL_OPEN = true;
export const hasLevel = id => !!LEVELS[id] && (ALL_OPEN || RELEASED.has(id) || DEV_ENTRY);
// 连着打的顺序（序章结束 → m01 → … → m42 → 回到霍金斯开放世界），只保留现在能进的关卡
const FULL_CHAIN = ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10',
  'm11', 'm12', 'm13', 'm14', 'm15', 'm16', 'm17', 'm18', 'm19', 'm20',
  'm21', 'm22', 'm23', 'm24', 'm25', 'm26', 'm27', 'm28', 'm29', 'm30', 'm31', 'm32', 'm33',
  'm33a', 'm33b', 'm33c', 'm33d', 'm33e', 'm34', 'm35', 'm36', 'm37', 'm38', 'm39', 'm40', 'm41', 'm42'];
export const CHAIN = FULL_CHAIN.filter(hasLevel);
