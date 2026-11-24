// 序章全流程自动跑：复用 9341 上同一个 Edge 标签页，每段目标出现时截图，最后拼一张总览图
//   node run_prologue.js
// 自动化做法：过场按 Backspace / 空格跳过；需要玩家操作的地方直接写世界状态（等同于操作成功），再把十一放到触发点。
const { spawn } = require('child_process'); const fs = require('fs'); const path = require('path');
const PORT = 9341, EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const URL = 'http://127.0.0.1:8080/?prologue=1';
const OUTDIR = path.join(__dirname, 'web', '_run');
fs.mkdirSync(OUTDIR, { recursive: true });
for (const f of fs.readdirSync(OUTDIR)) fs.unlinkSync(path.join(OUTDIR, f));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const list = async () => { try { return (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page'); } catch { return null; } };
  let pages = await list();
  if (!pages) { const p = spawn(EDGE, [`--remote-debugging-port=${PORT}`, '--user-data-dir=C:/Users/pc/gta-web/.wptest', '--no-first-run', '--no-default-browser-check', '--window-size=1280,800', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { detached: true, stdio: 'ignore' }); p.unref();
    for (let i = 0; i < 40 && !(pages && pages.length); i++) { await sleep(500); pages = await list(); } }
  const page = pages && pages[0];
  for (const t of (pages || []).slice(1)) await fetch(`http://127.0.0.1:${PORT}/json/close/${t.id}`).catch(() => {});
  if (!page) throw new Error('edge no page');
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pend = new Map(); const errs = [];
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errs.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push('ERR ' + m.params.args.map(a => a.value || a.description).join(' ').slice(0, 300)); };
  const send = (method, params = {}) => new Promise(r => { const my = ++id; pend.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); return r.result?.result?.value; };
  const key = async (k, code, vk) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); };
  const shots = [];
  const shot = async label => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); const f = String(shots.length + 1).padStart(2, '0') + '.jpg'; fs.writeFileSync(path.join(OUTDIR, f), Buffer.from(r.result.data, 'base64')); shots.push({ f, label }); console.log('SHOT', f, label); };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.bringToFront'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: URL });
  await sleep(5000);
  await ev(`(()=>{const b=[...document.querySelectorAll('button,.btn,#start,#startBtn')].find(x=>x.offsetParent&&/开始|start|继续|进入/i.test(x.textContent||x.id));if(b)b.click();})()`);
  const ST = `(()=>{const P=window.__pro;if(!P)return JSON.stringify({gone:true,title:document.title});const d=P.debug();return JSON.stringify({phase:d.phase,cp:d.cp,inCine:d.inCine,sus:d.sus,el:d.eleven,W:d.W,obj:(document.querySelector('.obj')||{}).textContent||''})})()`;
  const done = {}; let lastObj = '', lastPhase = '', t0 = Date.now(), lastKey = 0, endSeen = false;
  const act = async (tag, js, waitMs = 0) => { if (done[tag]) return; done[tag] = 1; console.log('ACT', tag, await ev(`(()=>{const P=window.__pro,W=P.W,E=P.cast.eleven,S=P.S;${js};return 'ok'})()`)); if (waitMs) await sleep(waitMs); };
  while (Date.now() - t0 < 12 * 60e3) {
    await sleep(600);
    const raw = await ev(ST); if (!raw) continue; const s = JSON.parse(raw);
    if (s.gone) { if (endSeen) { console.log('FINISHED', s.title);
      for (const [w, lab] of [[3000, '3 秒'], [6000, '9 秒']]) { await sleep(w);
        console.log('AFTER', lab, await ev(`JSON.stringify({vis:document.visibilityState,canv:[...document.querySelectorAll('canvas')].filter(c=>c.offsetParent).map(c=>c.width+'x'+c.height+'/'+getComputedStyle(c).opacity),body:document.body.className,txt:document.body.innerText.replace(/\\s+/g,' ').slice(0,200)})`));
        await shot('序章结束后 ' + lab); }
      break; } continue; }
    if (s.phase !== lastPhase) { console.log('PHASE', s.phase, 'cine', s.inCine, 'el', JSON.stringify(s.el), 'fps', await ev(`Math.round(window.__pro.fps||0)`)); lastPhase = s.phase; }
    if (s.phase === '00H' && !s.inCine && Date.now() - (done.__fpsT || 0) > 3000) { done.__fpsT = Date.now(); console.log('FPS00H', await ev(`Math.round(window.__pro.fps||0)+' flipped '+window.__pro.W.ambFlipped`)); }
    if (s.phase === 'end') endSeen = true;
    // 自动跑不测潜行：页面里每 50 ms 把警觉值清零（脚本轮询 0.6 s 一次太慢，会被抓回检查点）
    await ev(`(()=>{if(!window.__noSus){window.__noSus=setInterval(()=>{const P=window.__pro;if(P){P.sus=0;}},50);}})()`);
    // 万一还是退回了检查点：清掉已做过的操作，重新来
    const ORD = ['00A', '00B', '00C', '00D', '00E', '00F', '00G', '00H', 'end'];
    const pi = ORD.indexOf(s.phase);
    if (pi >= 0 && pi < (done.__max || 0)) { console.log('RESET back to', s.phase); for (const k of Object.keys(done)) if (!k.startsWith('cine_') && !k.startsWith('shot')) delete done[k]; lastObj = ''; }
    done.__max = Math.max(done.__max || 0, pi);
    // 过场 / 台词：每 0.9 s 按一次 Backspace 和空格
    if ((s.inCine || !s.obj) && Date.now() - lastKey > 900) {
      lastKey = Date.now();
      if (s.inCine && !done['cine_' + s.phase]) { done['cine_' + s.phase] = 1; await sleep(1200); await shot('过场 ' + s.phase); }
      await key('Backspace', 'Backspace', 8); await key(' ', 'Space', 32);
      if (s.phase === 'end') await sleep(400);
      continue;
    }
    if (s.obj && s.obj !== lastObj) {
      lastObj = s.obj; console.log('OBJ', s.phase, s.obj);
      await sleep(1800); await shot(s.phase + ' 目标：' + s.obj.replace(/^目标/, ''));
      continue;
    }
    // 各段“玩家操作”
    if (s.phase === '00B') await act('slider', `W.sliderX=0.3;W.sliderV=0`);
    if (s.phase === '00D' && !s.W.cartHit) await act('cart', `W.cartV=-3.2`, 3500);
    if (s.phase === '00D' && /侧廊/.test(s.obj)) await act('toSide', `E.place(12.6,5.2)`);
    if (s.phase === '00E' && !s.W.seated) await act('strut', `W.mDoor=1.35;W.strut=0;W.strutSeated=true;W.mDoorClosing=false`, 1500);
    if (s.phase === '00E' && /钻出去/.test(s.obj)) await act('outDoor', `E.place(13.0,12.4)`);
    if (s.phase === '00F' && /围栏/.test(s.obj)) { await act('nearFence', `E.place(18.4,S.fenceZ-2.4);P.vanWatch=false`, 2000); if (!done.shotFence) { done.shotFence = 1; await shot('00F 走到围栏网片前（标记 / 小地图）'); } await act('flap', `W.flap=0.8;W.flapLatched=true`, 800); }
    if (s.phase === '00F' && /网片底下/.test(s.obj)) await act('crawl', `E.place(18,S.fenceZ-0.6)`);
    if (s.phase === '00G') { await act('midRun', `E.place(19.2,33.0)`, 2200); if (!done.shotRun) { done.shotRun = 1; await shot('00G 跑到半坡（远景林 / 涵洞标记）'); } await act('toFoot', `E.place(19.6,36.6)`); }
    // 00H 车队伏击：等车都刹住 → 截图 → 一辆辆用念力甩飞（每辆飞出去时截一张）→ 钻涵洞
    if (s.phase === '00H' && !s.inCine) {
      if (!done.ambWait) { done.ambWait = 1; await sleep(6500); await shot('00H 车队堵住公路（车灯照着坡底）'); }
      for (let i = 0; i < 4; i++) {
        if (done['amb' + i]) continue; done['amb' + i] = 1;
        console.log('THROW', i, await ev(`window.__pro.ambThrow(${i},1)`));
        await sleep(900); await shot(`00H 第 ${i + 1} 辆车被念力甩飞`);
        await sleep(2600);
      }
      if (!done.ambDone) { done.ambDone = 1; console.log('AMB flipped', await ev(`window.__pro.W.ambFlipped`)); await sleep(2500); await shot('00H 四辆车都翻了'); }
      if (/涵洞/.test(s.obj)) await act('culvert', `E.place(S.culvert.x,S.culvert.zMouth+0.9)`);
    }
  }
  // 总览图：网页里拼成网格，再截一张
  fs.writeFileSync(path.join(OUTDIR, 'index.html'), `<!doctype html><meta charset=utf-8><body style="margin:0;background:#111;color:#eee;font:13px system-ui"><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:4px">${shots.map(s => `<figure style="margin:0"><img src="${s.f}" style="width:100%;display:block"><figcaption style="padding:2px 4px">${s.f.slice(0, 2)} ${s.label.replace(/</g, '&lt;').slice(0, 60)}</figcaption></figure>`).join('')}</div></body>`);
  fs.writeFileSync(path.join(OUTDIR, 'shots.json'), JSON.stringify(shots, null, 1));
  await send('Page.navigate', { url: 'http://127.0.0.1:8080/_run/index.html' }); await sleep(2500);
  const h = await ev('document.body.scrollHeight');
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: Math.min(h || 1200, 4000), deviceScaleFactor: 1, mobile: false }); await sleep(800);
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82, captureBeyondViewport: true }); fs.writeFileSync(path.join(OUTDIR, 'overview.jpg'), Buffer.from(r.result.data, 'base64'));
  await send('Emulation.clearDeviceMetricsOverride');
  console.log('OVERVIEW', path.join(OUTDIR, 'overview.jpg'), 'shots', shots.length, 'secs', ((Date.now() - t0) / 1000) | 0);
  console.log('errors:', errs.length ? [...new Set(errs)].join('\n') : 'none');
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e.stack || e.message); process.exit(1); });
