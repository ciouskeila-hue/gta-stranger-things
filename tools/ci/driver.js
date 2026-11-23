// tools/ci/driver.js — headless Chrome driver for CI (and local Linux/Windows) runs.
//   node tools/ci/driver.js <label> <steps.js>
//   env: URL, OUT (default ./ci-out), CHROME (browser path), W/H, GL=swiftshader|gpu
// Steps file: module.exports = async T => {...}  (same T API as the local gta-pro.js driver)
// Collects: JS exceptions, console errors/warnings/logs, failed / 4xx-5xx requests, a phase
// timeline (window.__pro.phase), stalls (no frame for > 2 s), per-step timings (T.mark) and fps.
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const LABEL = process.argv[2] || 'run';
const STEPS = require(path.resolve(process.argv[3]));
const OUT = path.resolve(process.env.OUT || 'ci-out');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 9400 + Math.floor(Math.random() * 300);
const CHROME = process.env.CHROME || (process.platform === 'win32'
  ? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' : 'google-chrome');
const W = +process.env.W || 1280, H = +process.env.H || 720;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-chrome-'));
const glArgs = (process.env.GL || 'swiftshader') === 'gpu'
  ? ['--use-angle=' + (process.env.ANGLE || 'd3d11'), '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--no-sandbox', '--disable-dev-shm-usage', `--window-size=${W},${H}`, ...glArgs,
  '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let chromeErr = '';
chrome.stderr.on('data', d => { if (chromeErr.length < 20000) chromeErr += d; });
// 退出时删掉临时浏览器配置目录（以前每跑一次留 ~200 MB 在 %TEMP%，C 盘被写满过）
let cleaned = false;
function cleanProfile() {
  if (cleaned) return; cleaned = true;
  try { chrome.kill(); } catch {}
  for (let i = 0; i < 6; i++) {
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); return; }
    catch { const t = Date.now() + 300; while (Date.now() < t) {} }
  }
}
process.on('exit', cleanProfile);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => { cleanProfile(); process.exit(130); });
process.on('uncaughtException', e => { console.error(e); cleanProfile(); process.exit(3); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errs = [], warns = [], logs = [], netFail = [];
const KC = {};
for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') KC['Key' + c] = { code: 'Key' + c, key: c.toLowerCase(), windowsVirtualKeyCode: c.charCodeAt(0) };
for (let d = 0; d <= 9; d++) KC['Digit' + d] = { code: 'Digit' + d, key: String(d), windowsVirtualKeyCode: 48 + d };
Object.assign(KC, { Space: { code: 'Space', key: ' ', windowsVirtualKeyCode: 32 }, ShiftLeft: { code: 'ShiftLeft', key: 'Shift', windowsVirtualKeyCode: 16 },
  Backspace: { code: 'Backspace', key: 'Backspace', windowsVirtualKeyCode: 8 }, Escape: { code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 },
  ControlLeft: { code: 'ControlLeft', key: 'Control', windowsVirtualKeyCode: 17 }, Enter: { code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13 },
  Tab: { code: 'Tab', key: 'Tab', windowsVirtualKeyCode: 9 } });
const T0 = Date.now(), el = () => +((Date.now() - T0) / 1000).toFixed(1);

(async () => {
  let page;
  for (let i = 0; i < 80 && !page; i++) { try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!page) await sleep(250); }
  if (!page) { console.error('browser did not start', chromeErr.slice(0, 2000)); process.exit(2); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map(); const reqs = new Map();
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
    const p = m.params || {};
    if (m.method === 'Runtime.exceptionThrown') {
      const d = p.exceptionDetails;
      errs.push({ t: el(), msg: ((d.exception && d.exception.description) || d.text || '').split('\n').slice(0, 6).join(' | ').slice(0, 900), url: d.url, line: d.lineNumber });
    }
    if (m.method === 'Runtime.consoleAPICalled') {
      const txt = (p.args || []).map(a => a.value !== undefined ? (typeof a.value === 'string' ? a.value : JSON.stringify(a.value)) : a.description || a.type).join(' ').slice(0, 600);
      const rec = { t: el(), msg: txt };
      if (p.type === 'error') errs.push({ ...rec, console: true }); else if (p.type === 'warning') warns.push(rec); else if (logs.length < 3000) logs.push(rec);
    }
    if (m.method === 'Network.requestWillBeSent') reqs.set(p.requestId, p.request.url);
    if (m.method === 'Network.responseReceived' && p.response.status >= 400) netFail.push({ t: el(), status: p.response.status, url: p.response.url });
    if (m.method === 'Network.loadingFailed' && !p.canceled) netFail.push({ t: el(), status: p.errorText, url: reqs.get(p.requestId) });
  };
  const send = (method, params = {}) => new Promise(r => { const my = ++id; pend.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); });
  const ev = async e => {
    const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
    return r.result.result.value;
  };
  const down = k => send('Input.dispatchKeyEvent', { type: 'rawKeyDown', nativeVirtualKeyCode: KC[k].windowsVirtualKeyCode, ...KC[k] });
  const up = k => send('Input.dispatchKeyEvent', { type: 'keyUp', nativeVirtualKeyCode: KC[k].windowsVirtualKeyCode, ...KC[k] });
  const tap = async (k, ms = 60) => { await down(k); await sleep(ms); await up(k); };
  const mouse = (type, button = 'left', x = W / 2, y = H / 2) => send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 });
  const click = async () => { await mouse('mousePressed'); await sleep(50); await mouse('mouseReleased'); };
  const look = async (dx, dy = 0, n = 10) => { for (let i = 0; i < n; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: W / 2 + dx / n * (i + 1), y: H / 2 + dy / n * (i + 1), button: 'none' }); await sleep(16); } };
  let n = 0; const shots = [];
  const shot = async name => {
    const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); n++;
    shots.push({ n, name, t: el() });
    fs.writeFileSync(path.join(OUT, `${LABEL}-${String(n).padStart(3, '0')}.jpg`), Buffer.from(s.result.data, 'base64')); return n;
  };
  const pro = () => ev(`(() => { const P = window.__pro; if (!P) return null; return { phase: P.phase, cp: P.cp, canMove: P.canMove, cine: P.inCine, sus: +(P.sus||0).toFixed(2), pos: P.cast && P.cast.eleven.pos.toArray().map(v => +v.toFixed(2)), log: P.log.slice(-6) }; })()`);
  const waitFor = async (expr, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(expr).catch(() => false)) return true; await sleep(150); } return false; };
  const marks = [];
  let lastMark = { name: 'start', t: el() };
  const mark = name => { const t = el(); marks.push({ name: lastMark.name, start: lastMark.t, end: t, secs: +(t - lastMark.t).toFixed(1) }); lastMark = { name, t }; console.log(`[${t}s] ${name}`); };
  const res = { label: LABEL, url: null, chrome: CHROME, gl: process.env.GL || 'swiftshader', notes: [] };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  const url = process.env.URL || `http://127.0.0.1:8080/?prologue=1${process.env.FROM ? '&from=' + process.env.FROM : ''}`;
  res.url = url;
  await send('Page.navigate', { url });
  // In-page sampler: fps every second, phase timeline, stalls (rAF gap > 2 s), __pro.log growth
  await waitFor('document.readyState === "complete"', 60000);
  await ev(`(() => { if (window.__ci) return 1; const C = window.__ci = { fps: [], phases: [], stalls: [], plog: [], last: performance.now(), n: 0, t0: performance.now() };
    let ph = null, ln = 0;
    const tick = () => { const now = performance.now(); if (now - C.last > 2000) C.stalls.push({ at: +((C.last - C.t0) / 1000).toFixed(1), ms: Math.round(now - C.last) }); C.last = now; C.n++; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    setInterval(() => { C.fps.push(C.n); C.n = 0; const P = window.__pro; const t = +((performance.now() - C.t0) / 1000).toFixed(1);
      if (P && P.phase !== ph) { ph = P.phase; C.phases.push({ t, phase: ph, cp: P.cp }); }
      if (P && P.log && P.log.length !== ln) { for (const l of P.log.slice(ln)) C.plog.push({ t, l: String(l).slice(0, 300) }); ln = P.log.length; } }, 1000);
    return 1; })()`).catch(e => res.notes.push('sampler: ' + e.message));
  const T = { ev, send, down, up, tap, mouse, click, look, shot, sleep, pro, waitFor, res, errs, logs, W, H, mark, el,
    lockPointer: () => ev(`(() => { const c = document.querySelector('canvas'); Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => c }); document.dispatchEvent(new Event('pointerlockchange')); return 1; })()`),
    note: x => { res.notes.push(typeof x === 'string' ? { t: el(), msg: x } : { t: el(), ...x }); console.log('NOTE', typeof x === 'string' ? x : JSON.stringify(x)); } };
  try { await STEPS(T); } catch (e) { res.fail = String(e && e.stack || e).slice(0, 1500); console.error('FAIL', res.fail); }
  mark('end');
  res.secs = el(); res.marks = marks; res.shots = shots;
  try { res.ci = await ev('window.__ci ? { fps: window.__ci.fps, phases: window.__ci.phases, stalls: window.__ci.stalls, plog: window.__ci.plog } : null'); } catch (e) { res.ci = { err: e.message }; }
  try { res.final = await pro(); } catch {}
  try { res.renderer = await ev(`(() => { const g = window.__game; const r = g && g.renderer; if (!r) return null; const i = r.info; const gl = r.getContext(); const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return { gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, tex: i.memory.textures, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null }; })()`); } catch {}
  res.errs = errs; res.warns = warns.slice(0, 300); res.netFail = netFail; res.logsTail = logs.slice(-400);
  const fpsArr = (res.ci && res.ci.fps) || [];
  res.fpsSummary = fpsArr.length ? { mean: +(fpsArr.reduce((a, b) => a + b, 0) / fpsArr.length).toFixed(1), min: Math.min(...fpsArr), max: Math.max(...fpsArr) } : null;
  fs.writeFileSync(path.join(OUT, `${LABEL}-result.json`), JSON.stringify(res, null, 1));
  console.log(`== ${LABEL}: ${res.secs}s, ${errs.length} errors, ${warns.length} warnings, ${netFail.length} failed requests, ${(res.ci && res.ci.stalls || []).length} stalls, fps ${JSON.stringify(res.fpsSummary)}`);
  for (const m of marks) console.log(`   ${String(m.secs).padStart(7)}s  ${m.name}`);
  ws.close(); chrome.kill(); setTimeout(() => process.exit(res.fail ? 1 : 0), 400);
})();
