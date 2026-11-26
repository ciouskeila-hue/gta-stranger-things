// tools/bake_recv.js — 临时接收端：页面把 scene.json / scene.bin POST 过来，写到 tools/blender/<dir>/
//   node tools/bake_recv.js 8091
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = +process.argv[2] || 8091, BASE = path.join(__dirname, 'blender');
http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const u = new URL(req.url, 'http://x'), dir = (u.searchParams.get('dir') || '').replace(/[^\w-]/g, ''), name = u.searchParams.get('name');
  if (req.method !== 'POST' || !dir || !/^scene\.(json|bin)$/.test(name || '')) { res.writeHead(400); return res.end('bad'); }
  const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => {
    const out = path.join(BASE, dir); fs.mkdirSync(out, { recursive: true });
    const buf = Buffer.concat(chunks); fs.writeFileSync(path.join(out, name), buf);
    console.log('RECV', dir, name, buf.length); res.writeHead(200); res.end(String(buf.length));
  });
}).listen(PORT, '127.0.0.1', () => console.log('bake_recv on', PORT));
