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
 await send('Emulation.setFocusEmulationEnabled',{enabled:true});
 if (process.argv[2] === 'nav') {
   await send('Page.enable');
   await send('Page.navigate', { url: 'http://127.0.0.1:8080/index.html' });
   await new Promise(r => setTimeout(r, 9000));
 }
 const out=await expr(`(async()=>{
   const g=window.__game;
   if(!g) return {noGame:true, title:document.title, body:document.body.innerText.slice(0,200)};
   g.state.running=true;
   await new Promise(r=>setTimeout(r,1200));
   window.__f=0; let t0=performance.now();
   const id=setInterval(()=>{},1);
   await new Promise(res=>{ (function c(){ window.__f++; if(performance.now()-t0<3000) requestAnimationFrame(c); else res(); })(); });
   const fps=window.__f/((performance.now()-t0)/1000);
   clearInterval(id);
   const i=g.renderer.info;
   return {fps:+fps.toFixed(1), calls:i.render.calls, tris:i.render.triangles, physReady:g.physReady,
     pos:[+g.state.pos.x.toFixed(1),+g.state.pos.y.toFixed(2),+g.state.pos.z.toFixed(1)]};
 })()`);
 console.log(JSON.stringify(out,null,1));
 ws.close();process.exit(0);
})().catch(e=>{console.error('FAIL '+e.message);process.exit(1);});
