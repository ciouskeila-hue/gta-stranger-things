// 维修门段的“没做对”测试：不完成任务就从维修门出去，应该报任务失败并回到检查点（而不是卡死）
//   A. 布车还没推、押送员没引开，就直接走出维修门
//   B. 进了 00E，但支杆没卡住，就从门缝钻出去
//   复用 9341 上同一个 Edge 标签页；node door_test.js
const PORT = 9341, URL = 'http://127.0.0.1:8080/?prologue=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const pages = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
  for (const t of pages.slice(1)) await fetch(`http://127.0.0.1:${PORT}/json/close/${t.id}`).catch(() => {});
  const ws = new WebSocket(pages[0].webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const pend = new Map(); const errs = [];
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errs.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push('ERR ' + m.params.args.map(a => a.value || a.description).join(' ').slice(0, 300)); };
  const send = (method, params = {}) => new Promise(r => { const my = ++id; pend.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) return 'EVALERR ' + (r.result.exceptionDetails.exception?.description || '').slice(0, 200); return r.result?.result?.value; };
  const key = async (code, k, vk) => { await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); };
  const ST = `JSON.stringify((()=>{const P=window.__pro;if(!P)return {gone:1};const d=P.debug();return {phase:d.phase,cp:d.cp,cine:d.inCine,allowed:d.tk.allowed,W:{cartHit:d.W.cartHit,seated:d.W.seated,mDoor:d.W.mDoor},obj:(document.querySelector('.obj')||{}).textContent||'',on:(document.querySelector('.mfail')||{}).className,why:(document.querySelector('.mfail .r')||{}).textContent}})())`;
  const st = async () => JSON.parse(await ev(ST));
  const E = js => ev(`(()=>{const P=window.__pro,W=P.W,E=P.cast.eleven,S=P.S;${js};return 'ok'})()`);
  await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront');
  await send('Page.navigate', { url: URL }); await sleep(5000);
  await ev(`(()=>{const b=[...document.querySelectorAll('button,.btn,#start,#startBtn')].find(x=>x.offsetParent&&/开始|start|继续|进入/i.test(x.textContent||x.id));if(b)b.click();})()`);
  for (let i = 0; i < 40 && !(await ev('!!window.__pro')); i++) await sleep(500);
  await ev(`(()=>{if(!window.__noSus){window.__noSus=setInterval(()=>{const P=window.__pro;if(P){P.sus=0;}},50);}})()`);
  const toCorridor = async () => { await ev(`window.__pro.skipTo('corridor')`); for (let i = 0; i < 70; i++) { await sleep(600); const s = await st(); if (s.phase === '00D' && !s.cine && s.allowed) return s; await key('Enter', 'Enter', 13); } return st(); };
  const expectFail = async (label, re) => {
    let s, seen = null;
    for (let i = 0; i < 20; i++) { await sleep(400); s = await st(); if (/on/.test(s.on)) { seen = s; break; } }
    console.log(label, 'fail', JSON.stringify(seen ? { why: seen.why, cp: seen.cp } : s));
    let back = false; for (let i = 0; i < 24; i++) { await sleep(500); s = await st(); if (!/on/.test(s.on) && s.phase === '00D' && s.cp === 'corridor') { back = true; break; } }
    console.log(label, 'back to corridor checkpoint', back, JSON.stringify({ phase: s.phase, cp: s.cp, cartHit: s.W.cartHit }));
    return !!seen && re.test(seen.why) && back;
  };
  // A. 没推布车就出门
  await toCorridor(); await sleep(1000);
  await E(`E.place(13.0,12.4)`);
  const A = await expectFail('A', /引开/);
  // B. 推了布车、进了 00E，没卡支杆就钻出去
  await toCorridor(); await sleep(800);
  for (let i = 0; i < 6; i++) { await E(`W.cartV=-3.2`); await sleep(3500); if ((await st()).W.cartHit) break; }
  for (let i = 0; i < 30; i++) { const s = await st(); if (/侧廊/.test(s.obj)) break; await sleep(500); }
  console.log('B setup', JSON.stringify(await st()));
  await E(`E.place(12.6,5.2)`);
  for (let i = 0; i < 20; i++) { const s = await st(); if (s.phase === '00E') break; await sleep(400); }
  await sleep(600);
  await E(`E.place(13.0,12.4)`);
  const B = await expectFail('B', /支杆/);
  console.log('RESULT escapeBeforeCart', A, 'escapeWithoutStrut', B);
  console.log('errors:', errs.length ? [...new Set(errs)].join('\n') : 'none');
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e.stack || e.message); process.exit(1); });
