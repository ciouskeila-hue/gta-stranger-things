// 任务标记自动测试：启动独立 Edge，进序章 corridor 检查点，收集报错 + 截图
const { spawn } = require('child_process'); const fs = require('fs');
const PORT = 9341, EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const URL = process.argv[2] || 'http://127.0.0.1:8080/?prologue=1&from=corridor';
const OUT = process.argv[3] || 'wp_shot';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  // 复用同一个测试 Edge、同一个标签页：端口上已有就直接用，多余的标签页关掉；没有才启动
  const list = async () => { try { return (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page'); } catch { return null; } };
  let pages = await list();
  if (!pages) { const p = spawn(EDGE, [`--remote-debugging-port=${PORT}`, '--user-data-dir=C:/Users/pc/gta-web/.wptest', '--no-first-run', '--no-default-browser-check', '--window-size=1280,800', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { detached: true, stdio: 'ignore' }); p.unref();
    for (let i = 0; i < 40 && !(pages && pages.length); i++) { await sleep(500); pages = await list(); } }
  let page = pages && pages[0];
  for (const t of (pages || []).slice(1)) await fetch(`http://127.0.0.1:${PORT}/json/close/${t.id}`).catch(() => {});
  if (!page) throw new Error('edge no page');
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pend = new Map(); const errs = [];
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errs.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push('ERR ' + m.params.args.map(a => a.value || a.description).join(' ').slice(0, 300)); };
  const send = (method, params = {}) => new Promise(r => { const my = ++id; pend.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); });
  const ev = async e => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value;
  const shot = async f => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.bringToFront'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: URL });
  await sleep(6000);
  // 点开始按钮（如果有）
  console.log('click:', await ev(`(()=>{const b=[...document.querySelectorAll('button,.btn,[data-start],#start,#startBtn')].find(x=>x.offsetParent&&/开始|start|继续|进入/i.test(x.textContent||x.id));if(b){b.click();return b.textContent.trim().slice(0,20)}document.body.click();return 'none'})()`));
  for (let t = 0; t < 30; t++) { await sleep(2500);
    const st = await ev(`(()=>{const P=window.__pro;const d=P&&P.debug?P.debug():null;const mm=document.querySelector('.pmm'),tg=document.querySelector('.pwp');return JSON.stringify({phase:d&&d.phase,cp:d&&d.cp,inCine:d&&d.inCine,el:d&&d.eleven,mm:mm&&getComputedStyle(mm).opacity,tag:tg&&[tg.style.left,tg.style.top,getComputedStyle(tg).opacity,tg.textContent],obj:(document.querySelector('.obj')||{}).textContent})})()`);
    console.log(t, st); if (st && /"inCine":false/.test(st) && /"obj":"[^"]/.test(st) && !/"phase":"boot"/.test(st)) break; }
  console.log('fps:', await ev(`new Promise(r=>{let n=0,t0=performance.now(),mx=0,last=t0;const f=t=>{n++;mx=Math.max(mx,t-last);last=t;if(t-t0<4000)requestAnimationFrame(f);else r(JSON.stringify({fps:+(n*1000/(t-t0)).toFixed(1),worstFrameMs:+mx.toFixed(1)}))};requestAnimationFrame(f);setTimeout(()=>r(JSON.stringify({fps:n?+(n*1000/(performance.now()-t0)).toFixed(1):0,timeout:true,vis:document.visibilityState})),8000)})`));
  await shot(OUT + '1.png');
  console.log('errors:', errs.length ? errs.join('\n') : 'none');
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
