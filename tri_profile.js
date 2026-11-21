const PORT=9338;
(async()=>{
 const list=await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
 const page=list.find(t=>/127\.0\.0\.1:8080/.test(t.url));
 const ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
 let id=0;
 const send=(m,p={})=>new Promise((res,rej)=>{const my=++id;const on=ev=>{const o=JSON.parse(ev.data);if(o.id!==my)return;ws.removeEventListener('message',on);o.error?rej(new Error(JSON.stringify(o.error))):res(o.result);};ws.addEventListener('message',on);ws.send(JSON.stringify({id:my,method:m,params:p}));});
 const expr=async c=>{const r=await send('Runtime.evaluate',{expression:c,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)return {__err:JSON.stringify(r.exceptionDetails).slice(0,900)};return r.result.value;};
 await send('Runtime.enable');
 const out=await expr(`(()=>{
   const g=window.__game;
   const rows=[];
   g.scene.traverse(o=>{
     if(!o.isMesh && !o.isInstancedMesh) return;
     const geo=o.geometry;
     if(!geo) return;
     const tris=(geo.index?geo.index.count:geo.attributes.position.count)/3;
     const n=o.isInstancedMesh?o.count:1;
     rows.push({name:o.name||'(anon)', type:o.type, inst:n, per:Math.round(tris), total:Math.round(tris*n)});
   });
   rows.sort((a,b)=>b.total-a.total);
   return {top:rows.slice(0,12), grand:rows.reduce((s,r)=>s+r.total,0)};
 })()`);
 console.log(JSON.stringify(out,null,1));
 ws.close();process.exit(0);
})().catch(e=>{console.error('FAIL '+e.message);process.exit(1);});
