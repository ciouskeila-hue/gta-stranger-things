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
   const g=window.__game; const seen=new Map();
   g.scene.traverse(o=>{
     if(!o.isInstancedMesh) return;
     const m=o.material;
     const key=(m.name||'?')+'|'+m.type;
     if(seen.has(key)) return;
     seen.set(key,{mat:m.name||'?', type:m.type, alphaTest:m.alphaTest, transparent:m.transparent,
       side:m.side, hasMap:!!m.map, mapW:m.map?m.map.image?.width:0, mapH:m.map?m.map.image?.height:0,
       color:'#'+m.color.getHexString(), tris:o.geometry.index?o.geometry.index.count/3:o.geometry.attributes.position.count/3});
   });
   return [...seen.values()];
 })()`);
 console.log(JSON.stringify(out,null,1));
 ws.close();process.exit(0);
})().catch(e=>{console.error('FAIL '+e.message);process.exit(1);});
