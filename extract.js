const fs=require('fs');
const j=JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/parts.json','utf8'));
const a=j.a, b=j.b;
// strip the running/permission footer if present in the first message
const tailIdx = a.indexOf('</html>');
const firstCut = tailIdx === -1 ? a : a.slice(0, tailIdx);
console.log('part1 len', firstCut.length, 'has </html>', tailIdx!==-1);
console.log('part2 len', b.length, 'ends', JSON.stringify(b.slice(-40)));
fs.writeFileSync('C:/Users/pc/gta-web/segs.json', JSON.stringify({p1:firstCut,p2:b}));
