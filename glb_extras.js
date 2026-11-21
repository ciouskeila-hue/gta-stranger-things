// Stamp a GLB's scene-level `extras` so the runtime can read rig hints.
//   node glb_extras.js <file.glb> '{"armsAlreadyDown":true,"pockets":true}'
// GLTFLoader exposes scene extras as scene.userData, which is where game.js
// looks before cloning. Blender's exporter drops custom properties by default,
// so this is done on the binary directly.
const fs = require('fs');

const file = process.argv[2];
// second argument is a JSON file path (PowerShell strips quotes from inline JSON)
const extra = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const buf = fs.readFileSync(file);

const magic = buf.readUInt32LE(0);
if (magic !== 0x46546c67) throw new Error('not a GLB');
const jsonLen = buf.readUInt32LE(12);
const jsonType = buf.readUInt32LE(16);
if (jsonType !== 0x4e4f534a) throw new Error('first chunk is not JSON');
const json = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
const binStart = 20 + jsonLen;
const rest = buf.slice(binStart);           // BIN chunk header + data, verbatim

json.scenes = json.scenes || [{}];
Object.assign(json.scenes[0], { extras: Object.assign({}, json.scenes[0].extras, extra) });

let out = Buffer.from(JSON.stringify(json), 'utf8');
while (out.length % 4) out = Buffer.concat([out, Buffer.from(' ')]);
const header = Buffer.alloc(20);
header.writeUInt32LE(0x46546c67, 0);        // 'glTF'
header.writeUInt32LE(2, 4);
header.writeUInt32LE(20 + out.length + rest.length, 8);
header.writeUInt32LE(out.length, 12);
header.writeUInt32LE(0x4e4f534a, 16);       // 'JSON'
fs.writeFileSync(file, Buffer.concat([header, out, rest]));
console.log('stamped', file, JSON.stringify(extra), 'size', fs.statSync(file).size);