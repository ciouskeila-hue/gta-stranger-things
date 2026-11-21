const fs=require('fs');
const j=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
for(const me of j.meshes){for(const p of me.primitives){
  const pos=j.accessors[p.attributes.POSITION], nor=j.accessors[p.attributes.NORMAL];
  const idx=j.accessors[p.indices], uv=j.accessors[p.attributes.TEXCOORD_0];
  console.log(me.name,'mat',p.material,'scale',j.materials[p.material].name,'normals',!!nor,'uv',!!uv,'verts',pos.count,'tris',idx.count/3);
}}
for (const m of j.materials){ const bt=m.pbrMetallicRoughness&&m.pbrMetallicRoughness.baseColorTexture; if(bt&&bt.extensions) console.log('TEX XFORM',m.name,JSON.stringify(bt.extensions)); }
