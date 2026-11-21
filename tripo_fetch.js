// Download the signed GLB the Tripo viewer loaded and unwrap its meshopt
// compression into a plain GLB three.js can load.
//
//   node tripo_fetch.js <signed-url> <out.glb>
//
// The viewer's file is EXT_meshopt_compression + possible EXT_meshopt_quantization,
// which three.js only decodes with the MeshoptDecoder attached. Rewriting the
// accessors is fiddly, so instead the compressed buffer views are decoded with
// the meshopt decoder and re-emitted as ordinary float/int accessors.
const fs = require('fs');
const path = require('path');

const [, , url, outFile] = process.argv;
if (!url || !outFile) {
  console.error('usage: node tripo_fetch.js <url> <out.glb>');
  process.exit(2);
}

const PROXY = process.env.HTTPS_PROXY || 'http://192.168.0.101:7897';

(async () => {
  const { ProxyAgent, setGlobalDispatcher } = await import('undici').catch(() => ({}));
  if (ProxyAgent) setGlobalDispatcher(new ProxyAgent(PROXY));

  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(outFile, buf);
  console.log('downloaded', (buf.length / 1048576).toFixed(2) + ' MB');

  // --- parse the GLB container ---
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) throw new Error('not a GLB');
  const total = buf.readUInt32LE(8);
  let off = 12, json = null, binOff = 0, binLen = 0;
  while (off < total) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    if (type === 0x4e4f534a) json = JSON.parse(buf.slice(off + 8, off + 8 + len).toString('utf8'));
    else if (type === 0x004e4942) { binOff = off + 8; binLen = len; }
    off += 8 + len;
  }
  const exts = json.extensionsRequired || [];
  console.log('extensionsRequired:', exts.join(', ') || '(none)');
  console.log('meshes:', json.meshes?.length, 'accessors:', json.accessors?.length,
              'buffers:', json.buffers?.length);
  if (json.buffers?.[0]?.uri) console.log('buffer0 uri:', json.buffers[0].uri.slice(0, 60));
  console.log('bin chunk bytes:', binLen);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });