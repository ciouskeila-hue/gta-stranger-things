// 序章角色蒙皮撕裂扫描：复用 9341 上同一个 Edge 标签页，进序章后对每个角色逐个动作逐帧量“被拉长的三角形”
//   node tear_prologue.js [brenner,eleven,...]
const PORT = 9341, URL = 'http://127.0.0.1:8080/?prologue=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const pages = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
  for (const t of pages.slice(1)) await fetch(`http://127.0.0.1:${PORT}/json/close/${t.id}`).catch(() => {});
  const ws = new WebSocket(pages[0].webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const pend = new Map(); const errs = [];
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errs.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300)); };
  const send = (method, params = {}) => new Promise(r => { const my = ++id; pend.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) return 'EVALERR ' + (r.result.exceptionDetails.exception?.description || '').slice(0, 300); return r.result?.result?.value; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront');
  await send('Page.navigate', { url: URL }); await sleep(5000);
  await ev(`(()=>{const b=[...document.querySelectorAll('button,.btn,#start,#startBtn')].find(x=>x.offsetParent&&/开始|start|继续|进入/i.test(x.textContent||x.id));if(b)b.click();})()`);
  for (let i = 0; i < 40 && !(await ev('!!(window.__pro&&window.__pro.tearScan)')); i++) await sleep(500);
  await sleep(1500);
  const keys = (process.argv[2] || 'brenner,eleven,tech,orderly,cleaner').split(',');
  for (const k of keys) {
    const r = await ev(`JSON.stringify(window.__pro.tearScan(${JSON.stringify(k)}))`);
    let o; try { o = JSON.parse(r); } catch { console.log(k, r); continue; }
    if (o.err) { console.log(k, 'ERR', JSON.stringify(o)); continue; }
    console.log(`== ${k} verts ${o.verts} tris ${o.tris} baseline ${o.baseline}`);
    for (const [c, v] of Object.entries(o.clips)) {
      if (v === 'skip') { console.log('  ', c.padEnd(9), 'skip'); continue; }
      console.log('  ', c.padEnd(9), 'over', String(v.worst.over).padStart(4), 'worst', v.worst.cm + 'cm', '@h', v.worst.h + 'm', v.worst.pair, '| top', v.top.map(([p, n]) => p + ':' + n).join(' '));
    }
  }
  console.log('errors:', errs.length ? [...new Set(errs)].join('\n') : 'none');
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e.stack || e.message); process.exit(1); });
