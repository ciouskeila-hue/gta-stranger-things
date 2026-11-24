// 只测 00H 车队伏击：复用 9341 上同一个 Edge 标签页，直接跳到检查点 road，逐辆甩车，记录每辆车的位置 / 状态并截图
//   node ambush_test.js
const fs = require('fs'); const path = require('path');
const PORT = 9341, URL = 'http://127.0.0.1:8080/?prologue=1';
const OUT = path.join(__dirname, 'web', '_amb'); fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) fs.unlinkSync(path.join(OUT, f));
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
  let n = 0; const shot = async lab => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 78 }); const f = String(++n).padStart(2, '0') + '.jpg'; fs.writeFileSync(path.join(OUT, f), Buffer.from(r.result.data, 'base64')); console.log('SHOT', f, lab); };
  await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: URL }); await sleep(5000);
  await ev(`(()=>{const b=[...document.querySelectorAll('button,.btn,#start,#startBtn')].find(x=>x.offsetParent&&/开始|start|继续|进入/i.test(x.textContent||x.id));if(b)b.click();})()`);
  for (let i = 0; i < 40 && !(await ev('!!window.__pro')); i++) await sleep(500);
  await sleep(2000);
  console.log('skip', await ev(`(window.__pro.skipTo('road'),'ok')`));
  const VANS = `JSON.stringify((()=>{const P=window.__pro,d=P.debug();return {phase:d.phase,cine:d.inCine,fps:Math.round(P.fps||0),el:d.eleven,flipped:P.W.ambFlipped,obj:(document.querySelector('.obj')||{}).textContent||'',vans:P.amb?P.amb():null}})())`;
  // 过场：按退格跳过
  for (let i = 0; i < 30; i++) { await sleep(700); const s = JSON.parse(await ev(VANS)); if (s.phase === '00H' && !s.cine && /掀翻/.test(s.obj)) break; await key('Backspace', 'Backspace', 8); }
  await sleep(5500);
  console.log('READY', await ev(VANS)); await shot('车队刹住');
  for (let i = 0; i < 4; i++) {
    // 镜头对准这辆车再甩，看得到飞行过程
    console.log('AIM', i, await ev(`(()=>{const P=window.__pro;return P.aimAt?P.aimAt(${i}):'noaim'})()`));
    await sleep(500);
    console.log('THROW', i, await ev(`window.__pro.ambThrow(${i},1)`));
    await sleep(450); await shot(`第 ${i + 1} 辆 甩出 0.45 s`);
    await sleep(700); await shot(`第 ${i + 1} 辆 甩出 1.15 s`);
    await sleep(2800); console.log('AFTER', i, await ev(VANS)); await shot(`第 ${i + 1} 辆 落地后`);
  }
  await sleep(1500); console.log('END', await ev(VANS)); await shot('四辆都翻了');
  // 回头看涵洞的光柱
  await ev(`(()=>{const P=window.__pro;if(P.aimAt)P.aimAt(-1);})()`); await sleep(1200); await shot('涵洞标记');
  console.log('errors:', errs.length ? [...new Set(errs)].join('\n') : 'none');
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e.stack || e.message); process.exit(1); });
