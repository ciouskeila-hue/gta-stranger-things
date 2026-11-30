// Minimal static file server for the HAWKINS prototype.
// Usage: node serve.js [port] [root]
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = parseInt(process.argv[2] || '8080', 10);
const ROOT = path.resolve(process.argv[3] || path.join(__dirname, 'web'));

const HOST = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
};

http.createServer((req, res) => {
  let rel = decodeURIComponent(req.url.split('?')[0]);
  if (rel === '/__clientlog') {
    let body = '';
    req.on('data', c => { if (body.length < 20000) body += c; });
    req.on('end', () => {
      const line = `${new Date().toISOString()} ${req.socket.remoteAddress} ${body}\n`;
      console.log('[client] ' + line.trim());
      fs.appendFile(path.join(__dirname, 'client.log'), line, () => {});
      res.writeHead(204); res.end();
    });
    return;
  }
  if (rel === '/') rel = '/index.html';
  const full = path.join(ROOT, rel);
  if (!full.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(full, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 ' + rel);
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(buf);
  });
}).listen(PORT, HOST, () => {
  console.log(`HAWKINS serving ${ROOT} at http://${HOST}:${PORT}/`);
});