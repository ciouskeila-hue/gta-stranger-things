const T=require('./tree_gltf.js');
const id=process.argv[2];
const src=T.loadSource(id,'.');
const prims=T.enumeratePrimitives(src).filter(p=>!RegExp(process.argv[3]||'zzz').test(p.materialName));
for(const p of prims){
  const idx=p.indices,pos=p.positions,nv=pos.length/3,nt=idx.length/3;
  const par=new Int32Array(nv);for(let i=0;i<nv;i++)par[i]=i;
  const find=(x)=>{let r=x;while(par[r]!==r)r=par[r];while(par[x]!==r){const n=par[x];par[x]=r;x=n;}return r;};
  for(let t=0;t<nt;t++){let a=find(idx[t*3]),b=find(idx[t*3+1]),c=find(idx[t*3+2]);if(a!==b)par[b]=a;const ra=find(idx[t*3]),rc=find(idx[t*3+2]);if(rc!==ra)par[rc]=ra;}
  const comps=new Map();
  for(let t=0;t<nt;t++){const r=find(idx[t*3]);let l=comps.get(r);if(!l){l=[];comps.set(r,l);}l.push(t);}
  const list=[];
  for(const [r,tris] of comps){const vs=new Set();for(const t of tris)for(let k=0;k<3;k++)vs.add(idx[t*3+k]);
    let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];for(const v of vs)for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],pos[v*3+k]);mx[k]=Math.max(mx[k],pos[v*3+k]);}
    list.push({tris:tris.length,verts:vs.size,mn,mx});}
  list.sort((a,b)=>b.tris-a.tris);
  console.log('== prim',p.materialName,'tris',nt,'comps',list.length);
  for(const c of list.slice(0,12)) console.log('  tris',c.tris,'verts',c.verts,'x',c.mn[0].toFixed(2),c.mx[0].toFixed(2),'y',c.mn[1].toFixed(2),c.mx[1].toFixed(2),'z',c.mn[2].toFixed(2),c.mx[2].toFixed(2));
}
