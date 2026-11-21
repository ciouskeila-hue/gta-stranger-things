const fs=require('fs');
function readGLB(p){const b=fs.readFileSync(p);let o=12,j=null,bin=null;while(o<b.length){const l=b.readUInt32LE(o),t=b.readUInt32LE(o+4);const d=b.subarray(o+8,o+8+l);if(t===0x4E4F534A)j=JSON.parse(d.toString());else if(t===0x004E4942)bin=d;o+=8+l+((4-l%4)%4);}return {j,bin};}
const COMP={5120:[Int8Array,1],5121:[Uint8Array,1],5122:[Int16Array,2],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]};
const NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
function acc(g,i){const a=g.j.accessors[i];const bv=g.j.bufferViews[a.bufferView];const [T,sz]=COMP[a.componentType];const n=NC[a.type];const base=(bv.byteOffset||0)+(a.byteOffset||0);const stride=bv.byteStride||0;const out=[];if(stride&&stride!==n*sz){for(let k=0;k<a.count;k++){const o=base+k*stride;const v=[];for(let c=0;c<n;c++)v.push(new T(g.bin.buffer,g.bin.byteOffset+o+c*sz)[0]);out.push(v);}}else{const arr=new T(g.bin.buffer,g.bin.byteOffset+base,a.count*n);for(let k=0;k<a.count;k++)out.push(Array.from(arr.subarray(k*n,k*n+n)));}return out;}
function inspect(p){
 const g=readGLB(p), j=g.j, bin=g.bin;
 const nodes=j.nodes; const idx={}; nodes.forEach((n,i)=>{if(n.name)idx[n.name]=i;});
 const m=j.meshes[0], pr=m.primitives[0];
 const pos=acc(g,pr.attributes.POSITION);
 let lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
 for(const v of pos)for(let c=0;c<3;c++){if(v[c]<lo[c])lo[c]=v[c];if(v[c]>hi[c])hi[c]=v[c];}
 console.log('== '+p+'\n  mesh bbox min='+lo.map(v=>v.toFixed(3))+' max='+hi.map(v=>v.toFixed(3)));
 // mesh node transform
 console.log('  mesh nodes: '+nodes.map((n,i)=>n.mesh!==undefined?('#'+i+' '+n.name+' t='+JSON.stringify(n.translation||null)+' r='+JSON.stringify(n.rotation||null)+' s='+JSON.stringify(n.scale||null)):null).filter(Boolean).join(' ; '));
 console.log('  skeleton node: '+nodes.map((n,i)=>n.skin!==undefined?('#'+i+' '+n.name+' t='+JSON.stringify(n.translation||null)+' s='+JSON.stringify(n.scale||null)):null).filter(Boolean).join(' ; '));
 // head region verts
 const sk=j.skins[0], jn=sk.joints.map(k=>nodes[k].name);
 const W=acc(g,pr.attributes.WEIGHTS_0), J=acc(g,pr.attributes.JOINTS_0);
 let bands={};
 for(let k=0;k<pos.length;k++){
   const y=pos[k][1];
   if(y<1.15||y>1.46) continue;
   let wh=0; for(let c=0;c<4;c++) if(J[k][c]===jn.indexOf('head')) wh+=W[k][c];
   const key=Math.round(y*100)/100;
   if(!bands[key]) bands[key]={n:0,zmin:1e9,zmax:-1e9,xmax:0,head:0,hw:0};
   const b=bands[key]; b.n++; b.zmin=Math.min(b.zmin,pos[k][2]); b.zmax=Math.max(b.zmax,pos[k][2]); b.xmax=Math.max(b.xmax,Math.abs(pos[k][0])); b.hw+=wh; if(wh>0.35)b.head++;
 }
 for(const y of Object.keys(bands).sort((a,b)=>a-b)){const b=bands[y];console.log(`  y=${y} n=${b.n} z=[${b.zmin.toFixed(3)},${b.zmax.toFixed(3)}] |x|max=${b.xmax.toFixed(3)} meanHeadW=${(b.hw/b.n).toFixed(2)} head>0.35=${b.head}`);}
 // inverse bind matrix for head/jaw
 if(sk.inverseBindMatrices!==undefined){
   const ibm=acc(g,sk.inverseBindMatrices);
   ['head','jaw'].forEach(nm=>{const bi=jn.indexOf(nm); if(bi>=0){const M=ibm[bi]; console.log(`  IBM[${nm}] translation=(${M[12].toFixed(4)},${M[13].toFixed(4)},${M[14].toFixed(4)})`);}});
 }
}
for(const p of process.argv.slice(2)) inspect(p);
