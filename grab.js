// Pull both code segments out of the DeepSeek reply via CDP and stitch them
// into one runnable HTML file. Run: node grab.js <out.html>
const fs = require('fs');

const PORT = 9222;
const OUT = process.argv[2] || 'C:/Users/pc/gta-web/web/ds_building.html';

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /deepseek/.test(t.url));
  if (!page) throw new Error('no deepseek tab');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 0;
  const pending = new Map();
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise(r => {
    const i = ++id; pending.set(i, r);
    ws.send(JSON.stringify({ id: i, method, params }));
  });

  await send('Runtime.enable');
  const r = await send('Runtime.evaluate', {
    expression: `JSON.stringify([...document.querySelectorAll('pre')].map(p => p.innerText))`,
    returnByValue: true, awaitPromise: true,
  });
  const parts = JSON.parse(r.result.result.value);
  ws.close();

  parts.forEach((p, i) => console.log(`part[${i}] len=${p.length} head=${JSON.stringify(p.slice(0, 40))}`));

  // The reply was cut by DeepSeek's output limit, so it arrives as several
// bubbles: two renderings of the same document start, each truncated at a
// different point, then a continuation that resumes mid-function. Merge by
// longest suffix/prefix overlap — that stitches every split point without
// needing to know where it landed.
function overlapLen(a, b) {
  const max = Math.min(a.length, b.length, 4000);
  for (let k = max; k > 0; k--) if (a.endsWith(b.slice(0, k))) return k;
  return 0;
}
function join(a, b) {
  const k = overlapLen(a, b);
  return k ? a + b.slice(k) : a + '\n' + b;
}

const heads = parts.filter(p => p.startsWith('<!DOCTYPE'));
if (!heads.length) throw new Error('no <!DOCTYPE block found');
const cont = parts[parts.length - 1];

// prefer the head that already overlaps the continuation
heads.sort((x, y) => overlapLen(y, cont) - overlapLen(x, cont) || y.length - x.length);
let html = heads[0];
if (!/<\/html>\s*$/.test(html)) html = join(html, cont);

  fs.writeFileSync(OUT, html, 'utf8');
  console.log(`wrote ${OUT} (${html.length} bytes, closes html=${/<\/html>/.test(html)})`);
}
main().catch(e => { console.error('FAIL', e.message); process.exit(1); });
