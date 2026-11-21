const PORT=9338;
(async()=>{
 const list=await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
 console.log(JSON.stringify(list.map(t=>({t:t.type,url:t.url})),null,1));
 ws_close: ;
 const page=list.find(t=>/tree_view/.test(t.url));
 if(!page){console.log('no tree_view page');process.exit(0);}
 const ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let id=0;
 const send=(m,p={})=>new Promise((res,rej)=>{const my=++id;const on=ev=>{const o=JSON.parse(ev.data);if(o.id!==my)return;ws.removeEventListener('message',on);o.error?rej(new Error(JSON.stringify(o.error))):res(o.result);};ws.addEventListener('message',on);ws.send(JSON.stringify({id:my,method:m,params:p}));});
 const expr=async c=>{const r=await send('Runtime.evaluate',{expression:c,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)return {__err:JSON.stringify(r.exceptionDetails).slice(0,900)};return r.result.value;};
 await send('Runtime.enable');
 console.log(JSON.stringify(await expr(`({done:!!window.__done, info:window.__info||null, err:window.__err||null})`),null,1));
 ws.close();process.exit(0);
})().catch(e=>{console.error('FAIL '+e.message);process.exit(1);});
