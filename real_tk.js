// 其他段落的真实操作测试：镜头对准目标后，真的按住 / 松开鼠标左键（不直接写“成功”状态）
//   00B 钢块推过白线 · 00D 布车推下坡 · 00E 支杆压进槽 · 00F 网片顶到树根上
//   复用 9341 上同一个 Edge 标签页；潜行警觉值用页面里 50 ms 的定时器清零（这里只测念力操作）
//   node real_tk.js
const fs = require('fs'), path = require('path');
const PORT = 9341, URL = 'http://127.0.0.1:8080/?prologue=1';
const OUT = path.join(__dirname, 'web', '_tk'); fs.mkdirSync(OUT, { recursive: true }); for (const f of fs.readdirSync(OUT)) fs.unlinkSync(path.join(OUT, f));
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
  const hold = async ms => { await mouse('mousePressed', 1); await sleep(ms); await mouse('mouseReleased', 0); };
  let n = 0; const shot = async lab => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 75 }); const f = String(++n).padStart(2, '0') + '.jpg'; fs.writeFileSync(path.join(OUT, f), Buffer.from(r.result.data, 'base64')); console.log('SHOT', f, lab); };
  const ST = `JSON.stringify((()=>{const P=window.__pro;if(!P)return {gone:1};const d=P.debug();return {phase:d.phase,cp:d.cp,cine:d.inCine,tk:d.tk,W:d.W,el:d.eleven,obj:(document.querySelector('.obj')||{}).textContent||'',fail:(document.querySelector('.mfail')||{}).className}})())`;
  const st = async () => JSON.parse(await ev(ST));
  const waitPlay = async (phase, ms = 25000) => { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await st(); if (s.phase === phase && !s.cine && s.tk.allowed) return s; if (s.cine) await key('Enter', 'Enter', 13); await sleep(500); } return s; };
  const E = js => ev(`(()=>{const P=window.__pro,W=P.W,E=P.cast.eleven,S=P.S;${js};return 'ok'})()`);
  await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: URL }); await sleep(5000);
  await ev(`(()=>{const b=[...document.querySelectorAll('button,.btn,#start,#startBtn')].find(x=>x.offsetParent&&/开始|start|继续|进入/i.test(x.textContent||x.id));if(b)b.click();})()`);
  for (let i = 0; i < 40 && !(await ev('!!(window.__pro&&window.__pro.aimTarget)')); i++) await sleep(500);
  await ev(`(()=>{if(!window.__noSus){window.__noSus=setInterval(()=>{const P=window.__pro;if(P){P.sus=0;}},50);}})()`);
  const R = {};
  // ---- 00B 钢块：最多推 6 次，看能不能推过白线
  {
    let s = await waitPlay('00B'); console.log('00B ready', s.phase, s.tk.allowed);
    let pushes = 0;
    for (; pushes < 6; pushes++) {
      const aim = await ev(`window.__pro.aimTarget('slider')`);
      if (pushes === 0) console.log('00B aim', aim);
      await hold(1000); await sleep(1600);
      s = await st(); if (s.phase !== '00B') break;
    }
    console.log('00B after', pushes + 1, 'pushes', JSON.stringify({ phase: s.phase, sliderX: s.W && s.W.sliderX }));
    R['00B'] = s.phase !== '00B';
    if (pushes === 0) await shot('00B 推钢块');
  }
  // ---- 00D 布车
  {
    await ev(`window.__pro.skipTo('corridor')`); await sleep(800);
    let s = await waitPlay('00D'); console.log('00D ready', s.phase, s.tk.allowed);
    await sleep(1500);
    let tries = 0;
    for (; tries < 4; tries++) {
      const aim = await ev(`window.__pro.aimTarget('cart')`); console.log('00D aim', aim);
      await shot('00D 对准布车');
      await hold(1100); await sleep(3500);
      s = await st(); if (s.W.cartHit) break;
    }
    console.log('00D after', JSON.stringify({ cartHit: s.W.cartHit, cartZ: s.W.cartZ, obj: s.obj }));
    R['00D'] = !!s.W.cartHit;
  }
  // ---- 00E 支杆：走到侧廊触发 00E，再对准支杆一直按住
  {
    // 等布车那段的目标换成“进侧廊”再走过去（不然走廊那段的流程还没跑完）
    for (let i = 0; i < 30; i++) { const o = (await st()).obj; if (/侧廊/.test(o)) break; await sleep(500); }
    await E(`E.place(12.6,5.2)`);
    let s = await waitPlay('00E'); console.log('00E ready', s.phase, s.tk.allowed, s.obj);
    // 支杆的念力距离是 6 m：从侧廊口（z 5.2）够不着，玩家会先走到门前（提示在 z > 7.5 才出来）
    await E(`E.place(12.8,8.6)`);
    await sleep(800);
    let tries = 0;
    for (; tries < 4; tries++) {
      const aim = await ev(`window.__pro.aimTarget('strut')`); console.log('00E aim', aim);
      await hold(2200); await sleep(300);
      // 支杆压到地上就停住；门往回关到槽口（约 4–5 秒）时自己卡进去
      for (let k = 0; k < 20; k++) { s = await st(); if (s.W.seated) break; await sleep(500); }
      console.log('00E try', tries, JSON.stringify({ strut: s.W.strut, mDoor: s.W.mDoor, seated: s.W.seated }));
      if (s.W.seated) break;
      // 门合上了：先用念力把门推开
      if (s.W.mDoor < 0.3) { console.log('00E door closed, push door', await ev(`window.__pro.aimTarget('mdoor')`)); await hold(900); await sleep(800); }
    }
    console.log('00E after', JSON.stringify({ seated: s.W.seated, strut: s.W.strut, mDoor: s.W.mDoor, obj: s.obj }));
    await shot('00E 支杆');
    R['00E'] = !!s.W.seated;
  }
  // ---- 00F 网片：放到网片前，对准网片按住
  {
    await ev(`window.__pro.skipTo('outside')`); await sleep(800);
    let s = await waitPlay('00F'); console.log('00F ready', s.phase, s.tk.allowed);
    await E(`E.place(18.4,S.fenceZ-2.4);P.vanWatch=false`); await sleep(1200);
    let tries = 0;
    for (; tries < 4; tries++) {
      const aim = await ev(`window.__pro.aimTarget('flap')`); console.log('00F aim', aim);
      await hold(1800); await sleep(900);
      s = await st(); if (s.W.latched) break;
    }
    console.log('00F after', JSON.stringify({ latched: s.W.latched, flap: s.W.flap, obj: s.obj }));
    await shot('00F 网片');
    R['00F'] = !!s.W.latched;
  }
  console.log('RESULT', JSON.stringify(R));
  console.log('errors:', errs.length ? [...new Set(errs)].join('\n') : 'none');
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e.stack || e.message); process.exit(1); });
