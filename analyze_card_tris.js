const fs=require('fs'),path=require('path');
const file=process.argv[2], matName=process.argv[3];
const g=JSON.parse(fs.readFileSync(file,'utf8'));const base=path.dirname(file);
const b=fs.readFileSync(path.join(base,g.buffers[0].uri));
const CT={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function acc(i){const a=g.accessors[i],bv=g.bufferViews[a.bufferView];const n=NC[a.type],C=CT[a.componentType],off=(bv.byteOffset||0)+(a.byteOffset||0),st=bv.byteStride||0;
 if(!st) return new C(b.buffer,b.byteOffset+off,a.count*n);
 const o=new C(a.count*n);for(let e=0;e<a.count;e++){const s=new C(b.buffer,b.byteOffset+off+e*st,n);o.set(s,e*n);}return o;}
for(const mesh of g.meshes)for(const p of mesh.primitives){const m=g.materials[p.material];if(m.name!==matName)continue;
 const pos=acc(p.attributes.POSITION),idx=acc(p.indices),uv=acc(p.attributes.TEXCOORD_0);
 const nv=pos.length/3;
 const par=new Uint32Array(nv);for(let i=0;i<nv;i++)par[i]=i;
 function find(x){while(par[x]!==x){par[x]=par[par[x]];x=par[x];}return x;}
 for(let t=0;t<idx.length;t+=3){const a=find(idx[t]),bb=find(idx[t+1]),c=find(idx[t+2]);if(a!==bb)par[bb]=a;if(find(c)!==find(a))par[find(c)]=find(a);}
 const comps=new Map();
 for(let t=0;t<idx.length;t+=3){const r=find(idx[t]);if(!comps.has(r))comps.set(r,[]);comps.get(r).push(t);}
 // print first component's triangles as UV bbox per triangle + vertex indices
 let n=0;
 for(const [r,tris] of comps){ if(n++>0)break;
   const vs=new Set(); for(const t of tris){vs.add(idx[t*3]);vs.add(idx[t*3+1]);vs.add(idx[t*3+2]);}
   const arr=[...vs];
   console.log('COMP verts',arr.length,'tris',tris.length);
   for(const v of arr) console.log('  v'+v,'p',[pos[v*3],pos[v*3+1],pos[v*3+2]].map(x=>x.toFixed(4)).join(','),'uv',[uv[v*2],uv[v*2+1]].map(x=>x.toFixed(3)).join(','));
   console.log('  tri list'); for(const t of tris) console.log('   ',idx[t*3],idx[t*3+1],idx[t*3+2]);
 }
 // Card size stats: bbox per component
 let sum=0,cnt=0,mx=0;
 for(const [r,tris] of comps){ const vs=new Set();for(const t of tris){vs.add(idx[t*3]);vs.add(idx[t*3+1]);vs.add(idx[t*3+2]);}
   let a=[1e9,1e9,1e9,-1e9,-1e9,-1e9];for(const v of vs){for(let k=0;k<3;k++){a[k]=Math.min(a[k],pos[v*3+k]);a[k+3]=Math.max(a[k+3],pos[v*3+k]);}}
   const d=Math.max(a[3]-a[0],a[4]-a[1],a[5]-a[2]); sum+=d;cnt++; if(d>mx)mx=d; }
 console.log('components',cnt,'mean card size',(sum/cnt).toFixed(4),'max',mx.toFixed(4));
}
