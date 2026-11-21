// Open tree_view.html and dump console + exceptions, so a module load failure
// is not mistaken for a model that failed to parse.
const PORT = +(process.argv[2] || 9338);
const MODEL = process.argv[3] || 'assets/models/trees/fir_tree.glb';
(async () => {
  const page = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(
    `http://127.0.0.1:8080/tree_view.html?m=${MODEL}`)}`, { method: 'PUT' })).json();
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const events = [];
  ws.addEventListener('message', ev => {
    const o = JSON.parse(ev.data);
    if (o.method === 'Runtime.consoleAPICalled') {
      events.push('console: ' + o.params.args.map(a => a.value ?? a.description ?? a.type).join(' '));
    }
    if (o.method === 'Runtime.exceptionThrown') {
      const d = o.params.exceptionDetails;
      events.push('EXC: ' + (d.exception?.description || d.text) + ' @' + (d.url || '') + ':' + d.lineNumber);
    }
    if (o.method === 'Log.entryAdded') {
      const e = o.params.entry;
      events.push(`log[${e.level}]: ${e.text} ${e.url || ''}`);
    }
  });
  const send = (m, p = {}) => new Promise(resolve => {
    const my = ++id;
    const on = ev => {
      const o = JSON.parse(ev.data);
      if (o.id !== my) return;
      ws.removeEventListener('message', on);
      resolve(o.result || o.error);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
  });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await new Promise(r => setTimeout(r, 9000));
  const state = await send('Runtime.evaluate', {
    expression: `({ url: location.href, canvas: !!document.querySelector('canvas'),
      scripts: [...document.scripts].map(s => s.src || 'inline'),
      bodyLen: document.body.innerHTML.length, done: !!window.__done })`,
    returnByValue: true,
  });
  console.log(JSON.stringify(state?.result?.value ?? state, null, 1));
  console.log('---- events ----');
  console.log(events.slice(0, 40).join('\n'));
  await fetch(`http://127.0.0.1:${PORT}/json/close/${page.id}`);
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });