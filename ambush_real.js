// 00H 真实操作测试（复用 9341 上同一个标签页）：
//   A. 镜头对准车 → 真的按住鼠标左键 1.3 s 再松开 → 车应该被掀翻（计数 +1）
//   B. 只按 0.25 s 就松开 → 蓄力不够，车应该砸回地上（计数不变，提示“太重了”）
//   C. 不动手，等车开下路堤冲过来 → 应该被抓、回到检查点 road，伏击重新开始（计数归零、4 辆车重新开来）
//   node ambush_real.js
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
  const key = async (k, code, vk) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); };
  const W = 1256, H = 708;
  const mouse = (type, buttons) => send('Input.dispatchMouseEvent', { type, x: W / 2, y: H / 2, button: 'left', buttons, clickCount: 1 });
  const hold = async ms => { await mouse('mousePressed', 1); await sleep(ms); await mouse('mouseReleased', 0); };
  const ST = `JSON.stringify((()=>{const P=window.__pro,d=P.debug();return {phase:d.phase,cp:d.cp,cine:d.inCine,tk:d.tk,flipped:P.W.ambFlipped,hint:[...document.querySelectorAll('.hint')].map(h=>h.textContent||'').filter(t=>!/章/.test(t)).join(' | '),vans:P.amb().map(v=>v.mode+'@'+v.c[0]+','+v.c[2])}})())`;
  await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: URL }); await sleep(5000);
  await ev(`(()=>{const b=[...document.querySelectorAll('button,.btn,#start,#startBtn')].find(x=>x.offsetParent&&/开始|start|继续|进入/i.test(x.textContent||x.id));if(b)b.click();})()`);
  for (let i = 0; i < 40 && !(await ev('!!window.__pro')); i++) await sleep(500);
  await sleep(2000);
  const toAmbush = async () => {
    await ev(`window.__pro.skipTo('road')`);
    for (let i = 0; i < 30; i++) { await sleep(700); const s = JSON.parse(await ev(ST)); if (s.phase === '00H' && !s.cine && s.tk.allowed) return s; await key('Backspace', 'Backspace', 8); }
    return JSON.parse(await ev(ST));
  };
  let s = await toAmbush(); await sleep(5000);
  console.log('READY', await ev(ST));
  // A. 真实满蓄力
  console.log('A aim', await ev(`window.__pro.aimAt(2)`)); await sleep(600);
  console.log('A cand', await ev(`window.__pro.debug().tk.cand`));
  await hold(1300); await sleep(3500);
  s = JSON.parse(await ev(ST)); console.log('A after', JSON.stringify(s)); const passA = s.flipped === 1;
  // B. 蓄力不够
  console.log('B aim', await ev(`window.__pro.aimAt(0)`)); await sleep(1400);
  console.log('B cand', await ev(`window.__pro.debug().tk.cand`));
  await hold(250); await sleep(300);
  const hintB = (JSON.parse(await ev(ST))).hint; await sleep(2500);
  s = JSON.parse(await ev(ST)); console.log('B after', JSON.stringify(s), 'hint', hintB); const passB = s.flipped === 1 && /太重/.test(hintB) && /^(stop|creep)/.test(s.vans[0]);
  // C. 不动手，等被抓
  let caughtSeen = false, restarted = false;
  for (let i = 0; i < 70; i++) { await sleep(1000); s = JSON.parse(await ev(ST));
    if (i % 5 === 0) console.log('C t', i, s.phase, 'flipped', s.flipped, s.vans.join(' '));
    if (s.flipped === 0 && caughtSeen === false && i > 2 && s.vans.some(v => v.startsWith('drive'))) { caughtSeen = true; restarted = true; console.log('C restarted at', i, JSON.stringify(s)); break; } }
  const passC = restarted;
  console.log('RESULT A', passA, 'B', passB, 'C', passC);
  console.log('errors:', errs.length ? [...new Set(errs)].join('\n') : 'none');
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e.stack || e.message); process.exit(1); });
