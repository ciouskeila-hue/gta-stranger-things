// tests/anim_audit.js — 静态查每关的动画用法
//   · 引用了动作库里没有的动作名（play / hold / overlay / gesture）→ 运行时不会播，角色会僵着
//   · 每关：全身动作 / 上半身叠加 / 手部 IK / 走位 / 瞬移（place）/ 直接改坐标补间 的次数
//   用法：node tests/anim_audit.js
const fs = require('fs'), path = require('path');
const web = path.join(__dirname, '..', 'web');
const hm = fs.readFileSync(path.join(web, 'hero-motion.js'), 'utf8');
const ids = new Set([...hm.matchAll(/\bid:\s*'([\w-]+)'/g)].map(m => m[1]).concat(['idle', 'walk', 'run']));
const files = fs.readdirSync(web).filter(f => /^lv-m(1[1-9]|[2-4]\d)/.test(f));
const out = [];
for (const f of files) {
  const src = fs.readFileSync(path.join(web, f), 'utf8');
  // 按关卡函数切
  const parts = src.split(/\n(?=function level(M\w+)\s*\(|  \/\/ ---- 1【|function m\d\d[A-Z]\w*\()/);
  const lv = [...src.matchAll(/function (level(M\w+)|m(\d\d)\w*)\s*\(/g)].map(m => ({ name: m[1], at: m.index }));
  lv.push({ name: '__end', at: src.length });
  const segs = lv.length > 1 ? lv.slice(0, -1).map((l, i) => ({ name: l.name, s: src.slice(l.at, lv[i + 1].at) })) : [{ name: f, s: src }];
  // 合并同一关（A 批是 m11Yard / m11Room ... 这种）
  const byLv = {};
  for (const g of segs) { const k = (g.name.match(/M(\d\d[a-e]?)/i) || g.name.match(/m(\d\d[a-e]?)/) || [0, f])[1]; (byLv[k] = byLv[k] || []).push(g.s); }
  for (const [k, arr] of Object.entries(byLv)) {
    const s = arr.join('\n');
    const used = [...s.matchAll(/\.(play|hold|overlay)\(\s*'([\w-]+)'/g)].map(m => [m[1], m[2]]);
    const gest = [...s.matchAll(/(?:gesture|talk)\(\s*[^,()]+,\s*'([\w-]+)'/g)].map(m => m[1]);
    const missing = [...new Set(used.filter(([, id]) => !ids.has(id)).map(([t, id]) => t + ':' + id))];
    const cnt = re => (s.match(re) || []).length;
    out.push({ file: f, lv: 'm' + k, body: used.filter(u => u[0] !== 'overlay').length, overlay: used.filter(u => u[0] === 'overlay').length,
      clips: [...new Set(used.map(u => u[1]))].join(','), ik: cnt(/\b(reach|armIK|L\.reach)\(/g), walk: cnt(/\.walkTo\(|walkTo\(\w+,/g),
      place: cnt(/\.place\(/g), tweenPos: cnt(/tween\([^)]*\)[^;]*?\.(position|root\.position)\.(x|y|z|set|copy|lerp)/g), say: cnt(/L\.say\(/g), missing });
  }
}
console.log('动作库里有：' + [...ids].join(','));
console.log('关卡   文件              全身 叠加 IK 走位 瞬移 补间 对白  用到的动作 / 缺失');
for (const o of out.sort((a, b) => a.lv.localeCompare(b.lv)))
  console.log(`${o.lv.padEnd(6)} ${o.file.padEnd(17)} ${String(o.body).padStart(4)} ${String(o.overlay).padStart(4)} ${String(o.ik).padStart(3)} ${String(o.walk).padStart(4)} ${String(o.place).padStart(4)} ${String(o.tweenPos).padStart(4)} ${String(o.say).padStart(4)}  ${o.clips}${o.missing.length ? '   !!缺失: ' + o.missing.join(',') : ''}`);
