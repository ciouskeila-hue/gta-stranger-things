const PORT = 9336;
(async () => {
  const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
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

  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find canvas
      const canvas = document.querySelector('canvas');
      if (!canvas) return { canvas: false };

      // Search for WebGL context
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');

      // Look for scene object via Three.js internal properties on canvas or window
      let sceneFound = null;
      for (const k in canvas) {
        if (k.startsWith('__') || k.includes('three') || k.includes('vue')) {
          sceneFound = k;
        }
      }

      // Check if Forge3D / Three is attached
      return {
        canvas: true,
        width: canvas.width,
        height: canvas.height,
        sceneFound
      };
    })()`,
    returnByValue: true
  });
  console.log(JSON.stringify(res.result.value, null, 2));
  ws.close();
})().catch(console.error);
