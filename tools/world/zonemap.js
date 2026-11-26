// tools/world/zonemap.js — 把禁区、过场机位、远景物体画成一张 SVG（tools/world/zonemap.svg），截图后就是 world-zonemap.jpg
//   灰框 = 地图本体 R；橙色 = 主角 / NPC 轨迹 + 关卡代码坐标外扩 5 m 的禁区；蓝点 = 过场机位；
//   绿 = 远景树、褐 = 地形块边界、黄 = 玉米地、黑线 = 铁路、紫 = 塔；红叉 = 过场机位能拍到的（探测结果；运行时过场期间整组隐藏）
const fs = require('fs'), path = require('path');
const Z = JSON.parse(fs.readFileSync(path.join(__dirname, 'zones.json'), 'utf8'));
const FAR = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'world-far-data.js'), 'utf8').replace(/^[\s\S]*?export const FAR = /, '').replace(/;\s*$/, ''));
const st = JSON.parse(fs.readFileSync(path.join(__dirname, 'zones_static.json'), 'utf8'));
const mask = new Set(); for (const f of fs.readdirSync(__dirname).filter(f => /^probe-m\d+\.json$/.test(f))) for (const id of JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8')).visibleIds) mask.add(id);
const X0 = -140, X1 = 340, Z0 = -360, Z1 = 170, S = 2.2;
const X = x => ((x - X0) * S).toFixed(1), Y = z => ((z - Z0) * S).toFixed(1);
const o = [];
o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${(X1 - X0) * S} ${(Z1 - Z0) * S + 60}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style="background:#f4f1e8;font-family:Microsoft YaHei,Arial">`);
// 地形块
for (const t of FAR.tiles) o.push(`<rect x="${X(t.x0)}" y="${Y(t.z0)}" width="${((t.x1 - t.x0) * S).toFixed(1)}" height="${((t.z1 - t.z0) * S).toFixed(1)}" fill="${mask.has(t.id) ? '#f3c4c0' : '#e6dcc4'}" stroke="#c9b89a" stroke-width="0.6"/>`);
o.push(`<rect x="${X(FAR.R.x0)}" y="${Y(FAR.R.z0)}" width="${((FAR.R.x1 - FAR.R.x0) * S)}" height="${((FAR.R.z1 - FAR.R.z0) * S)}" fill="#ffffff" stroke="#555" stroke-width="2"/>`);
// 禁区（按行合并成条）
for (let j = 0; j < Z.h; j++) { const row = Z.rows[j]; let i = 0; while (i < Z.w) { if (row[i] !== '#') { i++; continue; } let k = i; while (k < Z.w && row[k] === '#') k++; const x = Z.x0 + i * Z.cell, z = Z.z0 + j * Z.cell; if (x + (k - i) > X0 && x < X1 && z > Z0 && z < Z1) o.push(`<rect x="${X(x)}" y="${Y(z)}" width="${((k - i) * Z.cell * S).toFixed(1)}" height="${(Z.cell * S).toFixed(1)}" fill="#f0a040" fill-opacity="0.75"/>`); i = k; } }
for (const p of st.paths) o.push(`<polyline points="${p.pts.map(q => X(q[0]) + ',' + Y(q[1])).join(' ')}" fill="none" stroke="#b05010" stroke-width="1.5" stroke-dasharray="4 3"/>`);
// 过场机位（轨迹里的）
for (const f of fs.readdirSync(path.join(__dirname, 'traces')).filter(f => /-watch\.json$/.test(f))) { const T = JSON.parse(fs.readFileSync(path.join(__dirname, 'traces', f), 'utf8')); for (const s of T.samples) if (s.c && s.id === T.id) o.push(`<circle cx="${X(s.p[0])}" cy="${Y(s.p[2])}" r="1.6" fill="#2050c0"/>`); }
// 远景物体
for (const t of FAR.trees) o.push(mask.has(t[5]) ? `<path d="M${X(t[0] - 1.2)},${Y(t[1] - 1.2)}L${X(t[0] + 1.2)},${Y(t[1] + 1.2)}M${X(t[0] + 1.2)},${Y(t[1] - 1.2)}L${X(t[0] - 1.2)},${Y(t[1] + 1.2)}" stroke="#d01818" stroke-width="1.2"/>` : `<circle cx="${X(t[0])}" cy="${Y(t[1])}" r="1.5" fill="${t[4] < 2 ? '#2e6a36' : '#6a8a3a'}"/>`);
if (FAR.corn) for (const ch of FAR.corn.chunks) { const xs = ch.p.map(p => p[0]), zs = ch.p.map(p => p[1]); o.push(`<rect x="${X(Math.min(...xs))}" y="${Y(Math.min(...zs))}" width="${((Math.max(...xs) - Math.min(...xs)) * S).toFixed(1)}" height="${((Math.max(...zs) - Math.min(...zs)) * S).toFixed(1)}" fill="${mask.has(ch.id) ? '#f08080' : '#e8c040'}" stroke="#8a6a10" stroke-width="0.6"/>`); }
for (const path2 of FAR.rail) for (const s of path2) o.push(`<polyline points="${s.pts.map(q => X(q[0]) + ',' + Y(q[1])).join(' ')}" fill="none" stroke="${mask.has(s.id) ? '#d01818' : '#222'}" stroke-width="2.4"/>`);
for (const p of FAR.poles) o.push(`<rect x="${(+X(p.x) - 2)}" y="${(+Y(p.z) - 2)}" width="4" height="4" fill="${mask.has(p.id) ? '#d01818' : '#5a3a20'}"/>`);
const tw = [...(FAR.waterTower ? [{ ...FAR.waterTower, name: '水塔' }] : []), ...FAR.radio.map(r => ({ ...r, name: r.name === 'communication' ? '通信塔 (OSM)' : r.name + ' (OSM)' }))];
for (const t of tw) o.push(`<circle cx="${X(t.x)}" cy="${Y(t.z)}" r="6" fill="${mask.has(t.id) ? '#d01818' : '#7a3aa0'}"/><text x="${+X(t.x) + 8}" y="${+Y(t.z) + 4}" font-size="12" fill="#3a1a50">${t.name}${mask.has(t.id) ? '（过场机位可见）' : ''}</text>`);
const lab = (x, z, s, c = '#333', fs2 = 13) => o.push(`<text x="${X(x)}" y="${Y(z)}" font-size="${fs2}" fill="${c}">${s}</text>`);
lab(-2, 6, '惠勒家'); lab(118, -60, '白牌岔口'); lab(118, -112, '沟里的单车'); lab(151, -133, '刮痕树'); lab(20, 15, 'Maple St'); lab(117, -180, 'Mirkwood');
lab(FAR.R.x0 + 4, FAR.R.z0 + 12, '地图本体 R（手搭的霍金斯，本批不改）', '#555', 14);
const mk = mask.size, all = FAR.nid;
o.push(`<g transform="translate(10,${(Z1 - Z0) * S + 18})" font-size="13"><rect width="14" height="10" fill="#f0a040"/><text x="18" y="10">禁区：轨迹 + 关卡坐标外扩 ${Z.rActor} m（${Z.cells} m²，R 外 ${Z.outsideR} m²）</text>
<circle cx="370" cy="5" r="3" fill="#2050c0"/><text x="378" y="10">过场机位（${'m01 + m04/m05'}）</text>
<path d="M560,0 L570,10 M570,0 L560,10" stroke="#d01818" stroke-width="1.5"/><text x="576" y="10">过场机位能拍到的远景物体（探测，下限）：${mk} / ${all} 个 → 运行时过场期间整组隐藏</text>
<text x="0" y="32" fill="#555">来源：USGS 3DEP 高程（公有领域）；© OpenStreetMap contributors（ODbL）。锚点 惠勒家(0,0) ↔ Jackson, GA ${FAR.sources.anchor.lat0} N ${-FAR.sources.anchor.lon0} W；${FAR.sources.mapping}</text></g>`);
o.push('</svg>');
fs.writeFileSync(path.join(__dirname, 'zonemap.svg'), o.join('\n'));
console.log('zonemap.svg', o.length, 'elements; masked', mk, 'of', all);
