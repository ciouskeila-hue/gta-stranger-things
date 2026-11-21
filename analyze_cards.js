const fs=require('fs'),path=require('path');
const file=process.argv[2], matName=process.argv[3];
const g=JSON.parse(fs.readFileSync(file,'utf8'));
const base=path.dirname(file);
const b=fs.readFileSync(path.join(base,g.buffers[0].uri));
const CT={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function acc(i){const a=g.accessors[i],bv=g.bufferViews[a.bufferView];
  const n=NC[a.type],C=CT[a.componentType],off=(bv.byteOffset||0)+(a.byteOffset||0),st=bv.byteStride||0;
  if(!st) return new C(b.buffer,b.byteOffset+off,a.count*n);
  const o=new C(a.count*n); for(let e=0;e<a.count;e++){const s=new C(b.buffer,b.byteOffset+off+e*st,n); o.set(s,e*n);} return o;}
for(const mesh of g.meshes) for(const p of mesh.primitives){
  const m=g.materials[p.material]; if(m.name!==matName) continue;
  const pos=acc(p.attributes.POSITION), idx=acc(p.indices);
  const nv=pos.length/3, nt=idx.length/3;
  // union find
  const par=new Uint32Array(nv); for(let i=0;i<nv;i++) par[i]=i;
  function find(x){while(par[x]!==x){par[x]=par[par[x]]; x=par[x];} return x;}
  for(let t=0;t<idx.length;t+=3){const a=find(idx[t]),bb=find(idx[t+1]),c=find(idx[t+2]);
    if(a!==bb)par[bb]=a; if(find(c)!==find(a))par[find(c)]=find(a);}
  const comp=new Map();
  for(let v=0;v<nv;v++){const r=find(v); const o=comp.get(r)||{v:0,t:0}; o.v++; comp.set(r,o);}
  for(let t=0;t<nt;t++){const r=find(idx[t*3]); comp.get(r).t++;}
  const sizes=[...comp.values()];
  const hist=new Map(); for(const s of sizes){const k=s.t; hist.set(k,(hist.get(k)||0)+1);}
  const sorted=[...hist.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10);
  console.log(matName,'verts',nv,'tris',nt,'components',sizes.length);
  console.log('  tris-per-component histogram (tris:ncomp):',sorted.map(([k,n])=>k+':'+n).join(' '));
  // unique positions
  let minx=1e9,miny=1e9,minz=1e9,maxx=-1e9,maxy=-1e9,maxz=-1e9;
  for(let i=0;i<pos.length;i+=3){minx=Math.min(minx,pos[i]);maxx=Math.max(maxx,pos[i]);miny=Math.min(miny,pos[i+1]);maxy=Math.max(maxy,pos[i+1]);minz=Math.min(minz,pos[i+2]);maxz=Math.max(maxz,pos[i+2]);}
  console.log('  local bounds',[minx,miny,minz].map(v=>+v.toFixed(2)),[maxx,maxy,maxz].map(v=>+v.toFixed(2)));
}
