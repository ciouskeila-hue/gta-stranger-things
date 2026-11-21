const fs=require('fs');
function readGLB(p){const b=fs.readFileSync(p);let o=12,j=null;while(o<b.length){const l=b.readUInt32LE(o),t=b.readUInt32LE(o+4);const d=b.subarray(o+8,o+8+l);if(t===0x4E4F534A)j=JSON.parse(d.toString());o+=8+l+((4-(l%4))%4);}return j;}
const j=readGLB(process.argv[2]);const nodes=j.nodes,idx={};nodes.forEach((n,i)=>{if(n.name)idx[n.name]=i;});
const parent=new Array(nodes.length).fill(-1);nodes.forEach((n,i)=>(n.children||[]).forEach(c=>parent[c]=i));
const Q=i=>nodes[i].rotation||[0,0,0,1],T=i=>nodes[i].translation||[0,0,0];
const qrot=(q,v)=>{const t=[2*(q[1]*v[2]-q[2]*v[1]),2*(q[2]*v[0]-q[0]*v[2]),2*(q[0]*v[1]-q[1]*v[0])];return[v[0]+q[3]*t[0]+q[1]*t[2]-q[2]*t[1],v[1]+q[3]*t[1]+q[2]*t[0]-q[0]*t[2],v[2]+q[3]*t[2]+q[0]*t[1]-q[1]*t[0]];};
function G(i){let ch=[];for(let k=i;k>=0;k=parent[k])ch.unshift(k);let pos=[0,0,0],rot=[0,0,0,1];for(const k of ch){const r=qrot(rot,T(k));pos=[pos[0]+r[0],pos[1]+r[1],pos[2]+r[2]];rot=[rot[0],rot[1],rot[2],rot[3]];}return pos;}
// proper global
function GP(i){let ch=[];for(let k=i;k>=0;k=parent[k])ch.unshift(k);let pos=[0,0,0];for(const k of ch){const par=parent[k];let rot=[0,0,0,1];for(let a=parent[k];a>=0;a=parent[a])rot=[rot[0],rot[1],rot[2],rot[3]];pos=pos;/*placeholder*/}
 // accumulate with rot
 let rot=[0,0,0,1];pos=[0,0,0];for(const k of ch){const r=qrot(rot,T(k));pos=[pos[0]+r[0],pos[1]+r[1],pos[2]+r[2]];const bq=Q(k);rot=[ rot[3]*bq[0]+rot[0]*bq[3]+rot[1]*bq[2]-rot[2]*bq[1], rot[3]*bq[1]-rot[0]*bq[2]+rot[1]*bq[3]+rot[2]*bq[0], rot[3]*bq[2]+rot[0]*bq[1]-rot[1]*bq[0]+rot[2]*bq[3], rot[3]*bq[3]-rot[0]*bq[0]-rot[1]*bq[1]-rot[2]*bq[2] ];}return pos;}
const P=n=>GP(idx[n]);
const hip=P('hip'),sp1=P('spine_01'),sp2=P('spine_02'),sp3=P('spine_03'),neck=P('neck'),head=P('head'),he=P('head_end');
console.log('spine_01->spine_02 =', (sp2[1]-sp1[1]).toFixed(4), 'spine_02->spine_03 =', (sp3[1]-sp2[1]).toFixed(4));
console.log('spine_03->neck =', (neck[1]-sp3[1]).toFixed(4), 'neck->head =', (head[1]-neck[1]).toFixed(4));
console.log('head->head_end =', (he[1]-head[1]).toFixed(4));
