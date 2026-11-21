// Verify rig.gd _install_mouth_bone's bind math for Mike (synthesized jaw).
// Facts used:
//  - Godot skinning: v' = sum_i w_i * bone_global_pose(bind_bone_i) * bind_xform_i * v,
//    where bind_xform_i is the inverse bind matrix (IBM) in SKELETON space.
//  - rig.gd adds: skin.add_bind(-1, Transform3D(Basis(), -MOUTH_HINGE))
//    i.e. IBM = translate(-MOUTH_HINGE) -- correct for a hinge at MOUTH_HINGE.
//  - The jaw bone's rest is set to head_global_rest^-1 * translate(MOUTH_HINGE)
//    so jaw's global rest origin == MOUTH_HINGE. Good.
//  - BUT: the bone's rest BASIS is identity (Basis()), which is NOT
//    head_rest.basis.  Then _solve_jaw builds delta = g^-1 * q_rig * g with
//    g = jaw global rest basis = head auth basis, and writes pose_rotation=delta
//    (absolute).  Prop test: does the face move rigidly with the jaw?
const fs = require('fs');
function readGLB(p){const b=fs.readFileSync(p);let o=12,j=null;while(o<b.length){const l=b.readUInt32LE(o),t=b.readUInt32LE(o+4);const d=b.subarray(o+8,o+8+l);if(t===0x4E4F534A)j=JSON.parse(d.toString());o+=8+l+((4-(l%4))%4);}return j;}
const j=readGLB(process.argv[2]);
const nodes=j.nodes, idx={};
nodes.forEach((n,i)=>{if(n.name)idx[n.name]=i;});
const parent=new Array(nodes.length).fill(-1);
nodes.forEach((n,i)=>(n.children||[]).forEach(c=>parent[c]=i));
const Q=i=>nodes[i].rotation||[0,0,0,1], T=i=>nodes[i].translation||[0,0,0];
const qmul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const qrot=(q,v)=>{const t=[2*(q[1]*v[2]-q[2]*v[1]),2*(q[2]*v[0]-q[0]*v[2]),2*(q[0]*v[1]-q[1]*v[0])];return[v[0]+q[3]*t[0]+q[1]*t[2]-q[2]*t[1],v[1]+q[3]*t[1]+q[2]*t[0]-q[0]*t[2],v[2]+q[3]*t[2]+q[0]*t[1]-q[1]*t[0]];};
function fk(over){
  const cache={};
  function GP(i){
    if(cache[i]) return cache[i];
    const p=parent[i];
    const pr=p>=0?GP(p):{rot:[0,0,0,1],pos:[0,0,0]};
    const lq=over&&over[i]!==undefined?over[i]:Q(i);
    const lt=T(i); const rp=qrot(pr.rot,lt);
    return cache[i]={rot:qmul(pr.rot,lq),pos:[pr.pos[0]+rp[0],pr.pos[1]+rp[1],pr.pos[2]+rp[2]]};
  }
  return GP;
}
const rest=fk(null);
const head=idx['head'];
const headG=rest(head);
console.log('head global rest rot angle', (2*Math.acos(Math.min(1,Math.abs(headG.rot[3])))*180/Math.PI).toFixed(1), 'origin', headG.pos.map(v=>v.toFixed(3)));
// MOUTH_HINGE from rig.gd
const H=[0.0,1.305,0.005];
console.log('MOUTH_HINGE', H, '  head rest origin', headG.pos.map(v=>v.toFixed(3)), ' dy=',(H[1]-headG.pos[1]).toFixed(3));
// jaw global rest as rig sets it: head_rest^-1 * translate(H) -> global pos H, basis = head basis
console.log('=> synthesized jaw global rest BASIS equals HEAD basis (non-identity) but pose_rotation for the REST is the LOCAL basis = identity by construction.');
console.log('   reset_bone_poses() sets pose_rotation = rest.basis.get_rotation_quaternion() = identity for jaw. Fine at rest.');
console.log('   _solve_jaw writes delta = g^-1 q_rig g  as pose_rotation ABSOLUTELY, so jaw local rot = delta, not rest_local*delta.');
console.log('   jaw rest_local basis is IDENTITY, so post-multiplying would be delta*identity = delta: numerically the SAME here.');
console.log('   => On Mike the jaw path is self-consistent; the bug only bites rigs whose jaw rest_local is non-identity.');
