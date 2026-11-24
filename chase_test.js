// 追车 AI 测试（复用 9341 上同一个 Edge 标签页）：
//   A. 站着不动：车多久开下来、多久撞到她，每秒记录车的位置 / 模式 / 速度
//   B. 横着跑（每帧把十一往 +x 挪）：车是不是瞄她前面的位置，不是一直追屁股
//   C. 直接钻进涵洞：车会不会把管口堵死
//   node chase_test.js
const fs = require('fs'), path = require('path');
const PORT = 9341, URL = 'http://127.0.0.1:8080/?prologue=1';
const OUT = path.join(__dirname, 'web', '_chase'); fs.mkdirSync(OUT, { recursive: true }); for (const f of fs.readdirSync(OUT)) fs.unlinkSync(path.join(OUT, f));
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
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) return 'EVALERR ' + (r.result.exceptionDetails.exception?.description || '').slice(0, 300); return r.result?.result?.value; };
  const key = async (code, k, vk) => { await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); };
  let n = 0; const shot = async lab => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 75 }); const f = String(++n).padStart(2, '0') + '.jpg'; fs.writeFileSync(path.join(OUT, f), Buffer.from(r.result.data, 'base64')); console.log('SHOT', f, lab); };
  const ST = `JSON.stringify((()=>{const P=window.__pro;if(!P)return {gone:1};const d=P.debug();return {phase:d.phase,cine:d.inCine,el:d.eleven.map(v=>+v.toFixed(1)),on:(document.querySelector('.mfail')||{}).className,why:(document.querySelector('.mfail .r')||{}).textContent,vans:P.amb()}})())`;
  const st = async () => JSON.parse(await ev(ST));
  await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: URL }); await sleep(5000);
  await ev(`(()=>{const b=[...document.querySelectorAll('button,.btn,#start,#startBtn')].find(x=>x.offsetParent&&/开始|start|继续|进入/i.test(x.textContent||x.id));if(b)b.click();})()`);
  for (let i = 0; i < 40 && !(await ev('!!(window.__pro&&window.__pro.amb)')); i++) await sleep(500);
  await sleep(1500);
  // P.amb() 只给了模式和位置；这里补一个带速度 / 角色的版本
  const VAN = `JSON.stringify(window.__pro.amb())`;
  const toAmbush = async () => {
    await ev(`window.__pro.skipTo('road')`);
    for (let i = 0; i < 40; i++) { await sleep(600); const s = await st(); if (s.phase === '00H' && !s.cine) return s; await key('Enter', 'Enter', 13); }
    return st();
  };
  const fmt = s => s.vans.map(v => `${v.mode[0]}@${v.c[0]},${v.c[2]}`).join(' ');
  const watch = async (label, secs, each) => {
    const t0 = Date.now(); let s, caughtAt = null, firstCreep = null, minD = 1e9;
    while ((Date.now() - t0) / 1000 < secs) {
      if (each) await each((Date.now() - t0) / 1000);
      await sleep(500); s = await st();
      const t = +((Date.now() - t0) / 1000).toFixed(1);
      if (firstCreep == null && s.vans.some(v => v.mode === 'creep')) firstCreep = t;
      for (const v of s.vans) if (v.mode === 'creep') minD = Math.min(minD, Math.hypot(v.c[0] - s.el[0], v.c[2] - s.el[2]));
      if (Math.round(t * 2) % 4 === 0) console.log(label, 't', t, 'el', s.el.join(','), '|', fmt(s));
      if (/on/.test(s.on)) { caughtAt = t; break; }
    }
    console.log(label, 'RESULT firstCreep', firstCreep, 's  caught', caughtAt, 's  why', s.why || '-', ' minDist', +minD.toFixed(1));
    return { s, caughtAt, firstCreep };
  };
  // A. 站着不动
  await toAmbush();
  const A = await watch('A', 30, async t => { if (t > 6.5 && !watch.shotA) { watch.shotA = 1; await shot('A 车开下路堤'); } });
  await shot('A 被撞');
  // B. 横着跑：每 0.5 s 往 +x 挪 1.6 m（≈ 跑步速度），跑到 x=34 再往回
  watch.shotA = 0;
  await sleep(4500); await toAmbush();
  let dir = 1;
  const B = await watch('B', 30, async t => {
    const x = await ev(`window.__pro.cast.eleven.pos.x`);
    if (x > 32) dir = -1; if (x < 8) dir = 1;
    await ev(`(()=>{const E=window.__pro.cast.eleven;E.place(E.pos.x+${dir}*1.6,36.4)})()`);
  });
  // C. 钻进涵洞
  await sleep(4500); await toAmbush();
  await sleep(1500);
  await ev(`(()=>{const P=window.__pro,C=P.S.culvert;P.cast.eleven.place(C.x,C.zMouth+0.9)})()`);
  const C = await watch('C', 30);
  await shot('C 涵洞口被堵');
  console.log('SUMMARY', JSON.stringify({ A: { creep: A.firstCreep, caught: A.caughtAt, why: A.s.why }, B: { creep: B.firstCreep, caught: B.caughtAt, why: B.s.why }, C: { creep: C.firstCreep, caught: C.caughtAt, why: C.s.why } }));
  console.log('errors:', errs.length ? [...new Set(errs)].join('\n') : 'none');
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e.stack || e.message); process.exit(1); });
