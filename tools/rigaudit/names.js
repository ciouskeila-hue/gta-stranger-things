const fs=require('fs');
function readGLB(p){const b=fs.readFileSync(p);let o=12,j=null;while(o<b.length){const l=b.readUInt32LE(o),t=b.readUInt32LE(o+4);const d=b.subarray(o+8,o+8+l);if(t===0x4E4F534A)j=JSON.parse(d.toString());o+=8+l+((4-(l%4))%4);}return j;}
for(const p of process.argv.slice(2)){const j=readGLB(p);const names=j.nodes.map(n=>n.name).filter(Boolean);
const toe=names.filter(n=>/toe|ball/i.test(n));
const all=names.length;
console.log('== '+p.split('\\').pop()+'  nodes='+all);
console.log('  toe/ball bones: '+(toe.length?toe.join(', '):'NONE'));
console.log('  all bones: '+names.join(' '));}
