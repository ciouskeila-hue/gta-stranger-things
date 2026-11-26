// tools/world/zones_static.js — 禁区（静态部分）：从第一章关卡代码里抠坐标
//   扫 web/act1.js、web/levelkit.js、web/act1-set.js（TOWN 常量）以及 web/set-*.js：
//     walkTo(x, z) / walkPath([[x, z]…]) / place(x, z) / polyline([[x, z]…])（骑车路线）/ L.shot({ pos: V(…), look: V(…) }) / position.set(x, y, z)
//   参数里的 T.xxx、bx / bz、e.x 之类按 TOWN 代进去求值；求不出值的（跟着角色走的镜头、相对坐标）记成 unresolved，由运行时轨迹（tests/world_trace.js）补上。
//   只收 buildTown 场景（m01、m04 / m05）的坐标：m02 拜尔斯家、m03 警局是别的场景、坐标系不同，本批不改它们。
//   输出 tools/world/zones_static.json
const fs = require('fs'), path = require('path');
const WEB = path.join(__dirname, '..', '..', 'web');
const src = f => fs.readFileSync(path.join(WEB, f), 'utf8');
// TOWN 常量
const setSrc = src('act1-set.js');
const tm = setSrc.match(/export const TOWN = (\{[\s\S]*?\n\});/);
const TOWN = Function('return ' + tm[1])();
const ctx = { T: TOWN, TOWN, RX: TOWN.roadX, bx: TOWN.bikeAt.x, bz: TOWN.bikeAt.z, e: TOWN.printsEnd, tr: TOWN.treeAt, Math, PI: Math.PI };
const evalNum = s => { try { const v = Function(...Object.keys(ctx), 'const ty = () => 0; return (' + s + ');')(...Object.values(ctx)); return typeof v === 'number' && isFinite(v) ? v : null; } catch (e) { return null; } };
// 切参数（顶层逗号）
function args(s, i) { let d = 0, cur = '', out = []; for (; i < s.length; i++) { const c = s[i]; if ('([{'.includes(c)) d++; if (')]}'.includes(c)) { if (d === 0) { out.push(cur.trim()); return { out, end: i }; } d--; } if (c === ',' && d === 0) { out.push(cur.trim()); cur = ''; continue; } cur += c; } return { out, end: i }; }
const res = { town: TOWN, points: [], paths: [], cams: [], unresolved: [], files: {} };
// act1.js 按函数切段：levelM01 / levelM02 / levelM03 / levelM04 —— 只要 m01 和 m04（m04 里含 m05）
const act1 = src('act1.js');
const segs = []; { const re = /^function (levelM0\d)\(/gm; let m, last = null; while ((m = re.exec(act1))) { if (last) last.end = m.index; last = { name: m[1], start: m.index }; segs.push(last); } if (last) last.end = act1.length; }
const townSegs = segs.filter(s => s.name === 'levelM01' || s.name === 'levelM04');
function scan(text, file, scene) {
  let n = 0;
  const lineOf = i => text.slice(0, i).split('\n').length;
  for (const fn of ['walkTo', 'place']) {
    const re = new RegExp('\\.' + fn + '\\(', 'g'); let m;
    while ((m = re.exec(text))) { const { out } = args(text, m.index + m[0].length); const x = evalNum(out[0]), z = evalNum(out[1]); n++;
      if (x != null && z != null) res.points.push({ x, z, kind: fn, file, line: lineOf(m.index), scene }); else res.unresolved.push({ kind: fn, file, line: lineOf(m.index), a: out.slice(0, 2).join(', ').slice(0, 80) }); }
  }
  { const re = /(polyline|walkPath)\(\[/g; let m; while ((m = re.exec(text))) { const { out } = args(text, m.index + m[0].length); const pts = out.map(p => { const q = p.replace(/^\[|\]$/g, '').split(','); return [evalNum(q[0]), evalNum(q[1])]; }).filter(p => p[0] != null && p[1] != null); n++; if (pts.length > 1) res.paths.push({ kind: m[1], pts, file, line: lineOf(m.index), scene }); } }
  { const re = /\.shot\(\{/g; let m; while ((m = re.exec(text))) { const { out } = args(text, m.index + m[0].length); n++;
      for (const kv of out) { const k = kv.split(':')[0].trim(); if (!/^(pos|pos2|look|look2)$/.test(k)) continue; const v = kv.slice(kv.indexOf(':') + 1).trim(); const vm = v.match(/^V\(([\s\S]*)\)$/);
        if (vm) { const a = args(vm[1] + ')', 0).out; const x = evalNum(a[0]), y = evalNum(a[1]), z = evalNum(a[2]); if (x != null && z != null) { res.cams.push({ k, x, y, z, file, line: lineOf(m.index), scene }); continue; } }
        res.unresolved.push({ kind: 'shot.' + k, file, line: lineOf(m.index), a: v.slice(0, 80) }); } } }
  return n;
}
for (const s of townSegs) res.files['act1.js:' + s.name] = scan(act1.slice(s.start, s.end).replace(/^/, '\n'.repeat(act1.slice(0, s.start).split('\n').length - 1)), 'act1.js', s.name === 'levelM01' ? 'town' : 'town-rain');
// 布景里的固定位置（车、单车、刮痕树、鞋印终点、白牌）
for (const [k, p] of Object.entries(TOWN)) if (p && typeof p === 'object' && 'x' in p && 'z' in p) res.points.push({ x: p.x, z: p.z, kind: 'TOWN.' + k, file: 'act1-set.js', scene: 'town' });
res.points.push({ x: TOWN.signX, z: TOWN.forkZ, kind: 'TOWN.sign', file: 'act1-set.js', scene: 'town' });
// levelkit.js：通用代码，只有相对坐标（上下车、跟拍），不产生固定点；照样扫一遍记数
res.files['levelkit.js'] = scan(src('levelkit.js'), 'levelkit.js', 'generic');
// set-*.js：第二幕以后的布景；第一章不引用它们（act1.js 只 import act1-set.js），记数备查
for (const f of fs.readdirSync(WEB).filter(f => /^set-.*\.js$/.test(f))) { const t = src(f); res.files[f] = { buildTown: /buildTown/.test(t), skipped: 'not chapter 1' }; }
fs.writeFileSync(path.join(__dirname, 'zones_static.json'), JSON.stringify(res, null, 1));
console.log(JSON.stringify({ points: res.points.length, paths: res.paths.length, cams: res.cams.length, unresolved: res.unresolved.length, files: res.files }, null, 1));
console.log(res.paths.map(p => p.kind + ' ' + p.line + ' ' + JSON.stringify(p.pts)).join('\n'));
