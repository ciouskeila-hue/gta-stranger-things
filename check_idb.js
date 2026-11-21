const fs = require('fs');
(async () => {
  const PORT = 9336;
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 0;
  const send = (m, p={}) => new Promise((res, rej) => {
    const my = ++id;
    const h = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id === my) { ws.removeEventListener('message', h); msg.error ? rej(msg.error) : res(msg.result); }
    };
    ws.addEventListener('message', h);
    ws.send(JSON.stringify({id: my, method: m, params: p}));
  });
  await send('Runtime.enable');

  const idbData = await send('Runtime.evaluate', {
    expression: `(async () => {
      const dbs = await indexedDB.databases();
      const results = {};
      for (const dbInfo of dbs) {
        results[dbInfo.name] = [];
        try {
          const req = indexedDB.open(dbInfo.name);
          await new Promise((res, rej) => {
            req.onsuccess = async () => {
              const db = req.result;
              const storeNames = [...db.objectStoreNames];
              results[dbInfo.name] = storeNames;
              res();
            };
            req.onerror = rej;
          });
        } catch(e) {}
      }
      return { dbs, results };
    })()`,
    awaitPromise: true,
    returnByValue: true
  });
  console.log('IndexedDB:', JSON.stringify(idbData.result.value, null, 2));

  ws.close();
})().catch(console.error);
