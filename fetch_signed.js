// Download the signed model URLs captured from Tripo's own network traffic.
//   node fetch_signed.js [outdir]
// Downloads are untrusted data: they land in their own directory, and nothing
// in this repo ever executes anything out of it.
const fs = require('fs');
const path = require('path');
const outdir = path.resolve(process.argv[2] || 'dl/tripo_model');

(async () => {
  const urls = require('./signed_urls.json');
  fs.mkdirSync(outdir, { recursive: true });
  for (const u of urls) {
    const name = decodeURIComponent(u.split('?')[0].split('/').pop());
    const dest = path.join(outdir, name);
    const res = await fetch(u);
    if (!res.ok) { console.log('FAIL', res.status, name); continue; }
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(dest, buf);
    console.log(res.status, (buf.length / 1024).toFixed(0) + ' KB', dest);
  }
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });