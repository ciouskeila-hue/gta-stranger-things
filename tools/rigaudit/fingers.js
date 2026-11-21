const fs=require('fs');
function read(p){const b=fs.readFileSync(p);let o=12,j=null;while(o<b.length){const l=b.readUInt32LE(o),t=b.readUInt32LE(o+4);const d=b.subarray(o+8,o+8+l);if(t===0x4E4F534A)j=JSON.parse(d.toString());o+=8+l+((4-l%4)%4);}return j;}
function qang(q){const w=Math.min(1,Math.abs(q[3]));return 2*Math.acos(w)*180/Math.PI;}
for(const p of process.argv.slice(2)){
 const j=read(p); const nodes=j.nodes; const idx={}; nodes.forEach((n,i)=>{if(n.name)idx[n.name]=i;});
 console.log('== '+p);
 const digits=/(thumb|index|middle|ring|pinky|little)_0[123]_[lr]$/;
 let line=[];
 for(const n of Object.keys(idx).sort()){ if(!digits.test(n)) continue; const r=nodes[idx[n]].rotation||[0,0,0,1]; line.push(`${n}=${qang(r).toFixed(1)}`); }
 console.log('  digit rest-local deg: '+line.join(' '));
 const m=j.meshes[0];
 console.log('  primitives='+m.primitives.length+' morphTargets='+(m.primitives.map(pr=>(pr.targets||[]).length).join(','))+' weights='+(m.weights? m.weights.length:'none')+' extras='+JSON.stringify(m.extras||{}));
 console.log('  prim attrs: '+JSON.stringify(m.primitives.map(pr=>Object.keys(pr.attributes))));
 console.log('  accessors POSITION count='+j.accessors[m.primitives[0].attributes.POSITION].count+' JOINTS_0 comp='+j.accessors[m.primitives[0].attributes.JOINTS_0].componentType+' WEIGHTS_0 comp='+j.accessors[m.primitives[0].attributes.WEIGHTS_0].componentType);
 console.log('  scene root nodes: '+(j.scenes?[].concat(j.scenes[j.scene||0].nodes).map(i=>nodes[i].name+' scale='+JSON.stringify(nodes[i].scale||null)+' rot='+JSON.stringify(nodes[i].rotation||null)).join(' | '):'n/a'));
}
