// Test humanoid.gd's _palm_sign heuristic.
// It simulates a curl by rotating a SKELETON-SPACE segment about a BONE-LOCAL
// axis (see _sim_tip: `seg.rotated(axes[k], acc)` where axes[k] = Grest^-1 * lateral).
// This script computes (a) the sign that heuristic picks, and (b) the sign that a
// correct FK (pose_rotation = rest_local * Q(axis, ang)) says folds the tip toward
// the palm. If they differ, fingers curl backwards on that rig.
const fs = require('fs');
function readGLB(p){const b=fs.readFileSync(p);let o=12,j=null;while(o<b.length){const l=b.readUInt32LE(o),t=b.readUInt32LE(o+4);const d=b.subarray(o+8,o+8+l);if(t===0x4E4F534A)j=JSON.parse(d.toString());o+=8+l+((4-(l%4))%4);}return j;}
const qmul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const qinv=q=>[-q[0],-q[1],-q[2],q[3]];
const axisang=(ax,a)=>{const l=Math.hypot(...ax);const[x,y,z]=l?ax.map(v=>v/l):[0,0,1];const c=Math.cos(a/2),s=Math.sin(a/2);return[x*s,y*s,z*s,c];};
const qrot=(q,v)=>{const t=[2*(q[1]*v[2]-q[2]*v[1]),2*(q[2]*v[0]-q[0]*v[2]),2*(q[0]*v[1]-q[1]*v[0])];return[v[0]+q[3]*t[0]+q[1]*t[2]-q[2]*t[1],v[1]+q[3]*t[1]+q[2]*t[0]-q[0]*t[2],v[2]+q[3]*t[2]+q[0]*t[1]-q[1]*t[0]];};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],norm=v=>{const l=Math.hypot(...v);return v.map(x=>x/l);},d=(a,b)=>Math.hypot(...sub(a,b));
const CURL_MAX=1.35, SHARES=[0.55,0.30,0.15];
const DIGITS=['index','middle','ring','pinky'];

function run(p){
 const j=readGLB(p),nodes=j.nodes,idx={};nodes.forEach((n,i)=>{if(n.name)idx[n.name]=i;});
 const parent=new Array(nodes.length).fill(-1);nodes.forEach((n,i)=>(n.children||[]).forEach(c=>parent[c]=i));
 const Q=i=>nodes[i].rotation||[0,0,0,1],T=i=>nodes[i].translation||[0,0,0];
 function fk(over={}){
   const cache={};
   function GP(i){if(cache[i])return cache[i];const p=parent[i];const pr=p>=0?GP(p):{rot:[0,0,0,1],pos:[0,0,0]};
     const lq=over[i]!==undefined?over[i]:Q(i);const rp=qrot(pr.rot,T(i));
     return cache[i]={rot:qmul(pr.rot,lq),pos:[pr.pos[0]+rp[0],pr.pos[1]+rp[1],pr.pos[2]+rp[2]]};}
   return GP;
 }
 console.log('== '+p.split('\\').pop());
 for(const side of ['l','r']){
  const palmIdx=idx['hand_'+side];
  if(palmIdx===undefined)continue;
  const rest=fk()(palmIdx).pos;
  const _ix=idx['index_01_'+side],_pk=idx['pinky_01_'+side];
  if(_ix===undefined||_pk===undefined)continue;
  const lat=norm(sub(fk()(_pk).pos, fk()(_ix).pos));
  // heuristic sign (what humanoid.gd _palm_sign computes)
  function simTip(sign){
    let total=0;
    for(const dg of DIGITS){
      const chain=['01','02','03'].map(s=>`${dg}_${s}_${side}`).filter(n=>idx[n]!==undefined);
      if(chain.length<2)continue;
      let tip=null;
      for(let k=0;k<chain.length;k++){
        const at=fk()(idx[chain[k]]).pos;
        const nxtIdx = k+1<chain.length? idx[chain[k+1]] : (idx[chain[k]+'_end']!==undefined?idx[chain[k]+'_end']:null);
        const nxt = nxtIdx!==null? fk()(nxtIdx).pos : [at[0],at[1],at[2]+0.02];
        const seg=sub(nxt,at);
        let acc=0;
        for(let q=0;q<=k;q++) acc+=CURL_MAX*SHARES[q];
        const rb=fk()(idx[chain[k]]).rot;         // GLOBAL rest basis (code uses get_bone_global_rest)
        const axisLocal=norm(qrot(qinv(rb),lat)); // bone-local axis
        // code: seg.rotated(axes[k], acc), with axes[k] = axisLocal * sign
        const ax=axisLocal.map(v=>v*sign), ang=acc;
        // Rodrigues on the skeleton-space segment about the local-space axis
        const c=Math.cos(ang),s=Math.sin(ang);
        const dot=seg[0]*ax[0]+seg[1]*ax[1]+seg[2]*ax[2];
        const cr=[ax[1]*seg[2]-ax[2]*seg[1], ax[2]*seg[0]-ax[0]*seg[2], ax[0]*seg[1]-ax[1]*seg[0]];
        const rotSeg=[seg[0]*c+cr[0]*s+ax[0]*dot*(1-c), seg[1]*c+cr[1]*s+ax[1]*dot*(1-c), seg[2]*c+cr[2]*s+ax[2]*dot*(1-c)];
        tip=[at[0]+rotSeg[0],at[1]+rotSeg[1],at[2]+rotSeg[2]];
      }
      total+=d(tip,rest);
    }
    return total;
  }
  const heur = simTip(1) < simTip(-1) ? 1 : -1;
  // correct FK sign: pose_rotation = rest_local * Q(axisLocal, ang*share)
  function realTip(sign){
    let total=0;
    for(const dg of DIGITS){
      const chain=['01','02','03'].map(s=>`${dg}_${s}_${side}`).filter(n=>idx[n]!==undefined);
      if(chain.length<2)continue;
      const over={};
      for(let k=0;k<chain.length;k++){
        const Rb=fk()(idx[chain[k]]).rot; // global rest
        const Lb=Q(idx[chain[k]]);        // local rest
        const axisLocal=norm(qrot(qinv(Rb),lat));
        const ang=CURL_MAX*SHARES[k]*sign;
        over[idx[chain[k]]]=qmul(Lb, axisang(axisLocal,ang));
      }
      const tip=fk(over)(idx[chain[chain.length-1]]).pos;
      total+=d(tip,rest);
    }
    return total;
  }
  const real = realTip(1) < realTip(-1) ? 1 : -1;
  console.log(`  side ${side}: heuristic picks ${heur}, correct FK picks ${real}  -> ${heur===real?'AGREE':'*** DISAGREE (fingers curl backwards) ***'}`);
  console.log(`     distance from palm at full curl: heur+ ${simTip(1).toFixed(4)} heur- ${simTip(-1).toFixed(4)} | fk+ ${realTip(1).toFixed(4)} fk- ${realTip(-1).toFixed(4)}`);
 }
}
for(const p of process.argv.slice(2)) run(p);