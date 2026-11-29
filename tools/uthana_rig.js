// tools/uthana_rig.js — 把没有骨骼的人物模型（Tripo 直出的 glb / fbx）传到 Uthana 自动绑骨，再把绑好的 glb 下回来
//   node tools/uthana_rig.js <in.glb> <out.glb> [name]
//   密钥：UTHANA_API_KEY 或 tools/uthana_config.json 的 api_key。骨架是 Mixamo 兼容的（mixamorig: 前缀），脚踩地；
//   手指：Tripo 的手指是并在一起的一块，加手指骨反而会把手绑坏，默认不要（FINGERS=1 才要）
const fs = require('fs'), path = require('path');
const [src, out, name0] = process.argv.slice(2);
if (!src || !out) { console.error('usage: node tools/uthana_rig.js <in.glb> <out.glb> [name]'); process.exit(2); }
const key = process.env.UTHANA_API_KEY || JSON.parse(fs.readFileSync(path.join(__dirname, 'uthana_config.json'), 'utf8')).api_key;
const auth = 'Basic ' + Buffer.from(key + ':').toString('base64');
const name = name0 || path.basename(src, path.extname(src));
(async () => {
  const buf = fs.readFileSync(src);
  console.log('UR upload', src, (buf.length / 1048576).toFixed(1), 'MB as', JSON.stringify(name));
  const q = `mutation ($file: Upload!, $name: String!, $auto_rig: Boolean, $auto_rig_front_facing: Boolean, $include_fingers: Boolean, $auto_rig_feet_on_floor: Boolean) {
    create_character(file: $file, name: $name, auto_rig: $auto_rig, auto_rig_front_facing: $auto_rig_front_facing, include_fingers: $include_fingers, auto_rig_feet_on_floor: $auto_rig_feet_on_floor) { character { id name } auto_rig_confidence } }`;
  const fd = new FormData();
  fd.append('operations', JSON.stringify({ query: q, variables: { file: null, name, auto_rig: true, auto_rig_front_facing: true, include_fingers: process.env.FINGERS === '1', auto_rig_feet_on_floor: true } }));
  fd.append('map', JSON.stringify({ 0: ['variables.file'] }));
  fd.append('0', new Blob([buf], { type: 'model/gltf-binary' }), path.basename(src));
  const t0 = Date.now();
  const r = await fetch('https://uthana.com/graphql', { method: 'POST', headers: { Authorization: auth }, body: fd, signal: AbortSignal.timeout(420000) });
  const txt = await r.text();
  console.log('UR status', r.status, 'after', ((Date.now() - t0) / 1000).toFixed(0), 's');
  let j; try { j = JSON.parse(txt); } catch (e) { console.log('UR body', txt.slice(0, 600)); process.exit(1); }
  if (j.errors) { console.log('UR errors', JSON.stringify(j.errors).slice(0, 800)); process.exit(1); }
  const cc = j.data.create_character, id = cc.character.id;
  console.log('UR character', id, 'confidence', cc.auto_rig_confidence);
  const d = await fetch(`https://uthana.com/motion/bundle/${id}/character.glb`, { headers: { Authorization: auth }, signal: AbortSignal.timeout(300000) });
  if (!d.ok) { console.log('UR download failed', d.status, (await d.text()).slice(0, 300)); process.exit(1); }
  const ob = Buffer.from(await d.arrayBuffer());
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out, ob);
  fs.writeFileSync(out + '.json', JSON.stringify({ src, character_id: id, confidence: cc.auto_rig_confidence, when: new Date().toISOString() }, null, 1));
  console.log('UR saved', out, (ob.length / 1048576).toFixed(1), 'MB');
})().catch(e => { console.error('UR failed', e && (e.cause || e.message || e)); process.exit(1); });
