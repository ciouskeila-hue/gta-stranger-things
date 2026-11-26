// tools/world/make_mask.js — 合并各关的过场可见性探测（probe-<关卡>.json）→ mask.json（运行时不建的 id）
const fs = require('fs'), path = require('path');
const files = fs.readdirSync(__dirname).filter(f => /^probe-m\d+\.json$/.test(f));
const ids = new Set(), per = {};
for (const f of files) { const P = JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8')); for (const id of P.visibleIds) ids.add(id); per[f] = { poses: P.poses, visible: P.visibleIds.length, byKind: P.byKind }; }
const out = { from: per, ids: [...ids].sort((a, b) => a - b) };
fs.writeFileSync(path.join(__dirname, 'mask.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ total: out.ids.length, per }, null, 1));
