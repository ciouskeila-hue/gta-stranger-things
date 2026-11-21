// Minimal CDP driver for headless verification.
//   node tools/cdp.mjs <url> <script.json> [outdir]
// The script is a JSON array of steps: {eval}, {wait}, {shot}, {key}, {mouse}.
import fs from 'node:fs';
import path from 'node:path';

const PORT = +(process.env.CDP_PORT || 9340);
const BASE = `http://127.0.0.1:${PORT}`;

export async function connect() {
  const list = await (await fetch(`${BASE}/json/list`)).json();
  const page = list.find(t => t.type === 'page');
  if (!page) throw new Error('no page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    pending.set(my, { resolve, reject });
    ws.send(JSON.stringify({ id: my, method, params }));
  });
  return { ws, send, close: () => ws.close() };
}

export async function evaluate(send, expression, awaitPromise = true) {
  const r = await send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise, userGesture: true,
  });
  if (r.exceptionDetails) {
    throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  }
  return r.result.value;
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function shot(send, file) {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
}

export async function main() {
  const [url, scriptPath, outDir = '.'] = process.argv.slice(2);
  const c = await connect();
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Page.navigate', { url });
  await sleep(1500);
  const steps = scriptPath ? JSON.parse(fs.readFileSync(scriptPath, 'utf8')) : [];
  const results = [];
  for (const s of steps) {
    if (s.wait) await sleep(s.wait);
    else if (s.waitFor) {
      const t0 = Date.now();
      let v;
      while (Date.now() - t0 < (s.timeout || 30000)) {
        try { v = await evaluate(c.send, s.waitFor); } catch { v = false; }
        if (v) break;
        await sleep(250);
      }
      results.push({ waitFor: s.waitFor, value: v });
    }
    else if (s.eval) results.push({ eval: s.eval.slice(0, 60), value: await evaluate(c.send, s.eval) });
    else if (s.shot) { await shot(c.send, path.join(outDir, s.shot)); results.push({ shot: s.shot }); }
    else if (s.key) {
      const code = s.key, key = s.keyText || code.replace(/^Key|^Digit/, '');
      await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key, windowsVirtualKeyCode: s.vk || 0 });
      await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: s.vk || 0 });
    }
  }
  console.log(JSON.stringify(results, null, 1));
  c.close();
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}`) {
  main().catch(e => { console.error('FAIL', e.message); process.exit(1); });
}
