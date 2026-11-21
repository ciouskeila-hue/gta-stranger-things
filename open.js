// Open (or re-use) a persistent CDP tab and leave it running.
//   node open.js <url> [matchSubstring]
//
// Unlike probe.js this never closes the tab, so the page keeps running for the
// user while later `node cdp.js eval` calls talk to it via CDP_MATCH.
const PORT = 9222;

async function list() {
  const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  return r.json();
}

async function main() {
  const [url, match] = process.argv.slice(2);
  if (!url) { console.error('usage: open.js <url> [match]'); process.exit(2); }

  const key = (match || url).toLowerCase();
  const targets = await list();
  const existing = targets.find(t => t.type === 'page' &&
    (t.url + ' ' + t.title).toLowerCase().includes(key));

  if (existing) {
    const ws = new WebSocket(existing.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.send(JSON.stringify({ id: 1, method: 'Page.navigate', params: { url } }));
    await new Promise(r => setTimeout(r, 400));
    ws.close();
    console.log('reused tab -> ' + url);
    console.log('target: ' + existing.id);
    return;
  }

  const nt = await (await fetch(
    `http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`,
    { method: 'PUT' })).json();
  console.log('opened tab -> ' + url);
  console.log('target: ' + nt.id);
}

main().catch(e => { console.error('FAIL: ' + e.message); process.exit(1); });