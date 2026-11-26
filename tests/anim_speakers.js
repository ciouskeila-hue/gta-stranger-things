// tests/anim_speakers.js — 每关：说台词的角色有没有登记进 L.speakers（没登记 = 说话时没有手势、不看人、旁人不回应）
const fs = require('fs'), path = require('path');
const web = path.join(__dirname, '..', 'web');
const OFF = /调度|广播|电话|电台里|录音|旁白|^$/;   // 画外音
for (const f of fs.readdirSync(web).filter(f => /^lv-m(1[1-9]|[2-4]\d)/.test(f))) {
  const src = fs.readFileSync(path.join(web, f), 'utf8');
  const starts = [...src.matchAll(/\nfunction (level(M\w+)|m(\d\d)[A-Z]\w*)\s*\(|\n  \/\/ =+ (m\d\d\w?)/g)].map(m => m.index);
  const cuts = [...new Set([0, ...starts, src.length])].sort((a, b) => a - b);
  // 按 L.speakers = {...} 出现的位置分段：每段用最近一次登记
  const spk = [...src.matchAll(/L\.speakers\s*=\s*\{([^}]*)\}/g)].map(m => ({ at: m.index, keys: [...m[1].matchAll(/'([^']+)'\s*:/g)].map(k => k[1]) }));
  const adds = [...src.matchAll(/L\.speakers\[\s*'([^']+)'\s*\]\s*=/g)].map(m => ({ at: m.index, key: m[1] }));
  const says = [...src.matchAll(/L\.say\(\s*'([^']*)'/g)].map(m => ({ at: m.index, who: m[1], base: m[1].replace(/（.*）/, '') }));
  const miss = {};
  for (const s of says) {
    if (OFF.test(s.who) || OFF.test(s.base)) continue;
    const seg = cuts.filter(c => c <= s.at).pop(), segEnd = cuts.find(c => c > s.at);
    const reg = spk.filter(r => r.at < s.at && r.at >= seg).pop() || spk.filter(r => r.at < s.at).pop();
    const keys = new Set([...(reg ? reg.keys : []), ...adds.filter(a => a.at >= seg && a.at < segEnd).map(a => a.key)]);
    if (!keys.has(s.base)) { const line = src.slice(0, s.at).split('\n').length; (miss[s.base] = miss[s.base] || []).push(line); }
  }
  const ks = Object.keys(miss);
  console.log(f + (ks.length ? '  未登记：' + ks.map(k => `${k}(L${miss[k].slice(0, 4).join(',')}${miss[k].length > 4 ? '…' : ''})`).join('  ') : '  全部已登记'));
}
