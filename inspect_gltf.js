const fs=require('fs'),path=require('path');
const file=process.argv[2];
const g=JSON.parse(fs.readFileSync(file,'utf8'));
const base=path.dirname(file);
function buf(){ if(!g._b) g._b=fs.readFileSync(path.join(base,g.buffers[0].uri)); return g._b; }
const CT={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
function acc(i){const a=g.accessors[i],bv=g.bufferViews[a.bufferView],b=Buffer.from(buf());
  const n=NC[a.type],C=CT[a.componentType],off=(bv.byteOffset||0)+(a.byteOffset||0),st=bv.byteStride||0,size=C.BYTES_PER_ELEMENT*n;
  if(!st) return new C(b.buffer,b.byteOffset+off,a.count*n);
  const o=new C(a.count*n); for(let e=0;e<a.count;e++){const s=new C(b.buffer,b.byteOffset+off+e*st,n); o.set(s,e*n);} return o;}
function nodeMatrix(n){
  if(n.matrix) return n.matrix;
  const t=n.translation||[0,0,0],r=n.rotation||[0,0,0,1],s=n.scale||[1,1,1];
  const [x,y,z,w]=r; const x2=x+x,y2=y+y,z2=z+z; const xx=x*x2,xy=x*y2,xz=x*z2,yy=y*y2,yz=y*z2,zz=z*z2,wx=w*x2,wy=w*y2,wz=w*z2;
  return [ (1-(yy+zz))*s[0], (xy+wz)*s[0], (xz-wy)*s[0], 0,
           (xy-wz)*s[1], (1-(xx+zz))*s[1], (yz+wx)*s[1], 0,
           (xz+wy)*s[2], (yz-wx)*s[2], (1-(xx+yy))*s[2], 0,
           t[0], t[1], t[2], 1 ];
}
function mul(a,b){const o=new Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){o[c*4+r]=0;for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];}return o;}
function xf(m,x,y,z){return [m[0]*x+m[4]*y+m[8]*z+m[12], m[1]*x+m[5]*y+m[9]*z+m[13], m[2]*x+m[6]*y+m[10]*z+m[14]];}
const scene=g.scenes[g.scene||0];
const bbox=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
let totalTris=0;
const mats={};
function visit(ni,parent){
  const n=g.nodes[ni]; const m=mul(parent,nodeMatrix(n));
  if(n.mesh!==undefined){
    for(const p of g.meshes[n.mesh].primitives){
      const pos=acc(p.attributes.POSITION); const idx=acc(p.indices); const tris=idx.length/3;
      totalTris+=tris;
      const mt=g.materials[p.material];
      const key=(mt&&mt.name)+'|'+(mt&&mt.alphaMode||'OPAQUE');
      mats[key]=mats[key]||{tris:0,prims:0,verts:0,mat:p.material}; mats[key].tris+=tris; mats[key].prims++; mats[key].verts+=pos.length/3;
      for(let i=0;i<pos.length;i+=3){const w=xf(m,pos[i],pos[i+1],pos[i+2]); for(let k=0;k<3;k++){bbox[k]=Math.min(bbox[k],w[k]); bbox[k+3]=Math.max(bbox[k+3],w[k]);}}
    }
  }
  for(const c of n.children||[]) visit(c,m);
}
const I=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
for(const ni of scene.nodes) visit(ni,I);
console.log('FILE',path.basename(file),'tris',totalTris);
console.log('bbox min',bbox.slice(0,3).map(v=>+v.toFixed(2)),'max',bbox.slice(3).map(v=>+v.toFixed(2)),'size',[0,1,2].map(k=>+(bbox[k+3]-bbox[k]).toFixed(2)));
for(const k in mats) console.log('  ',k,'tris',mats[k].tris,'verts',mats[k].verts,'prims',mats[k].prims);
console.log('  nodes',g.nodes.length,'images',g.images.map(i=>i.uri).join(','));
