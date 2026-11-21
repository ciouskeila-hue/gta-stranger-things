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
 const pos=acc(p.attributes.POSITION),idx=acc(p.indices);
 const nv=pos.length/3;
 const par=new Uint32Array(nv);for(let i=0;i<nv;i++)par[i]=i;
 function find(x){while(par[x]!==x){par[x]=par[par[x]];x=par[x];}return x;}
 for(let t=0;t<idx.length;t+=3){const a=find(idx[t]),bb=find(idx[t+1]),c=find(idx[t+2]);if(a!==bb)par[bb]=a;if(find(c)!==find(a))par[find(c)]=find(a);}
 const comps=new Map();
 for(let v=0;v<nv;v++){const r=find(v);if(!comps.has(r))comps.set(r,{v:0,t:0,b:[1e9,1e9,1e9,-1e9,-1e9,-1e9]});comps.get(r).v++;}
 for(let t=0;t<idx.length;t+=3){const r=find(idx[t]);comps.get(r).t++;}
 for(let v=0;v<nv;v++){const r=find(v);const c=comps.get(r);for(let k=0;k<3;k++){c.b[k]=Math.min(c.b[k],pos[v*3+k]);c.b[k+3]=Math.max(c.b[k+3],pos[v*3+k]);}}
 const list=[...comps.values()].sort((a,b)=>b.t-a.t);
 console.log('MAT',matName,'components',list.length);
 for(const c of list.slice(0,12)) console.log('  tris',c.t,'verts',c.v,'bbox',c.b.map(x=>+x.toFixed(2)).join(','));
}
