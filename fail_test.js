// 测试：念力绿色滤镜 + GTA 5 式任务失败提示 + 失败满 10 次按空格跳过（复用 9341 上同一个 Edge 标签页）
//   node fail_test.js
const fs = require('fs'), path = require('path');
const PORT = 9341, URL = 'http://127.0.0.1:8080/?prologue=1';
const OUT = path.join(__dirname, 'web', '_fail'); fs.mkdirSync(OUT, { recursive: true }); for (const f of fs.readdirSync(OUT)) fs.unlinkSync(path.join(OUT, f));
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
  const W = 1256, H = 708;
  const mouse = (type, buttons) => send('Input.dispatchMouseEvent', { type, x: W / 2, y: H / 2, button: 'left', buttons, clickCount: 1 });
  let n = 0; const shot = async lab => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 78 }); const f = String(++n).padStart(2, '0') + '.jpg'; fs.writeFileSync(path.join(OUT, f), Buffer.from(r.result.data, 'base64')); console.log('SHOT', f, lab); };
  const ST = `JSON.stringify((()=>{const P=window.__pro;if(!P)return {gone:1};const d=P.debug(),U=P.post&&P.post.uniforms;return {phase:d.phase,cp:d.cp,cine:d.inCine,tk:d.tk.holding,uTK:U?+U.uTK.value.toFixed(2):null,uFail:U?+U.uFail.value.toFixed(2):null,fail:(document.querySelector('.mfail')||{}).className,why:(document.querySelector('.mfail .r')||{}).textContent,key:(document.querySelector('.mfail .k')||{}).textContent,last:P.lastFail,fails:P.fails}})())`;
  const st = async () => JSON.parse(await ev(ST));
  await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: URL }); await sleep(5000);
  await ev(`(()=>{const b=[...document.querySelectorAll('button,.btn,#start,#startBtn')].find(x=>x.offsetParent&&/开始|start|继续|进入/i.test(x.textContent||x.id));if(b)b.click();})()`);
  for (let i = 0; i < 40 && !(await ev('!!window.__pro')); i++) await sleep(500);
  await sleep(2000);
  console.log('post uniforms', await ev(`JSON.stringify(Object.keys(window.__pro.post?window.__pro.post.uniforms:{}).filter(k=>/TK|Fail/.test(k)))`));
  const toAmbush = async () => {
    await ev(`window.__pro.skipTo('road')`);
    for (let i = 0; i < 30; i++) { await sleep(700); const s = await st(); if (s.phase === '00H' && !s.cine && /掀翻/.test(await ev(`(document.querySelector('.obj')||{}).textContent||''`))) return s; await key('Enter', 'Enter', 13); }
    return st();
  };
  // 1) 念力绿色滤镜：按住左键举车
  await toAmbush(); await sleep(5000);
  await ev(`window.__pro.aimAt(2)`); await sleep(500);
  const s0 = await st(); console.log('before hold', JSON.stringify({ uTK: s0.uTK }));
  await shot('按住念力之前');
  await mouse('mousePressed', 1); await sleep(900);
  const s1 = await st(); console.log('holding', JSON.stringify({ tk: s1.tk, uTK: s1.uTK }));
  await shot('按住念力（绿色滤镜）');
  await mouse('mouseReleased', 0); await sleep(1500);
  const s2 = await st(); console.log('released', JSON.stringify({ tk: s2.tk, uTK: s2.uTK }));
  const passGreen = s0.uTK < 0.05 && s1.tk && s1.uTK > 0.6 && s2.uTK < 0.15;
  // 2) 任务失败画面：等车冲下来
  let s, seenFail = null;
  for (let i = 0; i < 40; i++) { await sleep(500); s = await st(); if (/on/.test(s.fail || '')) { seenFail = s; break; } }
  await sleep(700); s = await st();
  console.log('fail', JSON.stringify({ why: s.why, key: s.key, uFail: s.uFail, last: s.last }));
  await shot('任务失败（第 1 次）');
  const passFail = !!seenFail && /撞倒|截住|堵/.test(s.why || '') && !s.key && s.uFail > 0.5;
  // 等它自己回到检查点（不按键）
  let back = false; for (let i = 0; i < 20; i++) { await sleep(500); s = await st(); if (!/on/.test(s.fail || '') && s.phase === '00H') { back = true; break; } }
  console.log('auto retry', back, JSON.stringify({ phase: s.phase, uFail: s.uFail, fails: s.fails }));
  // 3) 失败满 10 次：显示“按空格跳过”，按空格 → 跳过伏击，进结尾
  await ev(`window.__pro.fails.road = 9`);
  for (let i = 0; i < 30; i++) { await sleep(700); const x = await st(); if (x.phase === '00H' && !x.cine) break; await key('Enter', 'Enter', 13); }
  seenFail = null;
  for (let i = 0; i < 60; i++) { await sleep(500); s = await st(); if (/on/.test(s.fail || '') && s.key) { seenFail = s; break; } }
  await sleep(1500); s = await st();
  console.log('fail #10', JSON.stringify({ why: s.why, key: s.key, last: s.last }));
  await shot('任务失败（第 10 次，可以按空格跳过）');
  await key('Space', ' ', 32);
  let skipped = false; for (let i = 0; i < 30; i++) { await sleep(500); s = await st(); if (s.gone || s.phase === 'end') { skipped = true; break; } }
  console.log('after space', JSON.stringify({ phase: s.phase, cp: s.cp, fails: s.fails }));
  await sleep(800); await shot('按空格之后');
  const passSkip = !!seenFail && /空格/.test(seenFail.key) && skipped;
  console.log('RESULT green', passGreen, 'failScreen', passFail, 'autoRetry', back, 'skipAt10', passSkip);
  console.log('errors:', errs.length ? [...new Set(errs)].join('\n') : 'none');
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e.stack || e.message); process.exit(1); });
