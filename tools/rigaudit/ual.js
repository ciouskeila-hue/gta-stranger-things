const fs=require('fs');
function readGLB(p){const b=fs.readFileSync(p);let o=12,j=null;while(o<b.length){const l=b.readUInt32LE(o),t=b.readUInt32LE(o+4);const d=b.subarray(o+8,o+8+l);if(t===0x4E4F534A)j=JSON.parse(d.toString());o+=8+l+((4-(l%4))%4);}return j;}
const j=readGLB(process.argv[2]);
const names=j.nodes.map(n=>n.name).filter(Boolean);
console.log('nodes='+names.length);
console.log('names: '+names.slice(0,40).join(', '));
const anims=j.animations||[];
console.log('animations='+anims.length);
const idle=anims.find(a=>/Idle_No_Loop/i.test(a.name));
console.log('idle clip found: '+(idle? idle.name : 'NONE'));
if(idle){const tracks=new Set();for(const ch of idle.channels){tracks.add(j.nodes[ch.target.node].name+'.'+ch.target.path);}console.log('channels='+idle.channels.length+' unique targets='+tracks.size);console.log(Array.from(tracks).slice(0,12).join(' | '));}
