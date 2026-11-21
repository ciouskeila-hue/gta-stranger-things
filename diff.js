const fs=require('fs');
const j=JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/parts.json','utf8'));
const a=j.a,b=j.b;
let i=0; while(i<Math.min(a.length,b.length)&&a[i]===b[i]) i++;
console.log('common prefix', i, 'a.len',a.length,'b.len',b.length);
console.log('A diverges: '+JSON.stringify(a.slice(i,i+120)));
console.log('B diverges: '+JSON.stringify(b.slice(i,i+120)));
