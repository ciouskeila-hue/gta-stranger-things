// tests/node_probe/measure_other_poses.mjs
// Extra regression probe: confirms the hero-motion.js POWER_POSES overlay-filter fix
// (LOWER_BODY -> OVERLAY_EXCLUDE, now also excluding neck|head so it matches motion-life.js's
// UPPER filter) does not break other overlay poses (aim_pistol, tk_hold, wave_up) or other
// clips/characters. Reuses the exact same loader shims as measure_hopper.mjs.
import fs from 'node:fs';

globalThis.self = globalThis;
globalThis.createImageBitmap = async () => { throw new Error('no-op (node probe, textures unused)'); };
globalThis.Image = class { constructor() {} };
globalThis.location = { href: 'http://localhost/web/' };

import * as THREE from '../../web/vendor/three.module.min.js';
const { GLTFLoader } = await import('../../web/vendor/addons/loaders/GLTFLoader.js');
const { createHeroMotion, loadHeroMotions, heroMotionsReady } = await import('../../web/hero-motion.js');

function loadGlbSync(path) {
  const buf = fs.readFileSync(path);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((resolve, reject) => { new GLTFLoader().parse(ab, '', resolve, reject); });
}

const BASE = 'http://localhost/web/';
const OrigRequest = globalThis.Request;
class PatchedRequest extends OrigRequest {
  constructor(input, init) {
    if (typeof input === 'string' && !/^https?:\/\//.test(input)) input = BASE + input.replace(/^\/+/, '');
    super(input, init);
  }
}
globalThis.Request = PatchedRequest;
globalThis.fetch = async (url) => {
  const urlStr = (url && typeof url === 'object' && 'url' in url) ? url.url : String(url);
  const rel = urlStr.replace(/^https?:\/\/[^/]*\/web\//, '').replace(/^\/+/, '');
  const diskPath = 'web/' + rel;
  const buf = fs.readFileSync(diskPath);
  return {
    ok: true, status: 200,
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    blob: async () => buf,
    json: async () => JSON.parse(buf.toString('utf8')),
    text: async () => buf.toString('utf8'),
  };
};

await loadHeroMotions();
console.log('heroMotionsReady:', heroMotionsReady());

async function probeCharacter(glbPath, label) {
  console.log(`\n--- ${label} (${glbPath}) ---`);
  const gltf = await loadGlbSync(glbPath);
  const { clone: skeletonClone } = await import('../../web/vendor/addons/utils/SkeletonUtils.js');
  const model = skeletonClone(gltf.scene);
  const groundY = () => 0;
  let boneNames = [];
  gltf.scene.traverse(o => { if (o.isBone) boneNames.push(o.name); });
  const profile = boneNames.some(n => n.startsWith('mixamorig')) ? 'mixamo' : 'scan';
  const motion = createHeroMotion(model, gltf.scene, profile, { groundY });
  if (!motion) { console.log('createHeroMotion returned null for', label, '-- skipping'); return; }
  const headB = model.getObjectByName(profile === 'mixamo' ? 'mixamorigHead' : (model.getObjectByName('Head') ? 'Head' : null))
    || findByNameLike(model, /head/i);
  const chestB = model.getObjectByName(profile === 'mixamo' ? 'mixamorigSpine2' : null)
    || findByNameLike(model, /spine2|chest|spine1/i);
  if (!headB || !chestB) { console.log('could not resolve head/chest bones for', label); return; }
  const V = () => new THREE.Vector3();
  const W = (b) => b.getWorldPosition(V());

  for (let i = 0; i < 48; i++) motion.update(1/24, 0);
  model.updateMatrixWorld(true);
  console.log('idle up:', ((W(headB).y - W(chestB).y) / W(headB).distanceTo(W(chestB))).toFixed(3));

  for (const poseId of ['aim_pistol', 'tk_hold', 'wave_up', 'flashlight']) {
    if (!motion.setOverlay) continue;
    try {
      motion.setOverlay(poseId);
      let minUp = 1, maxUp = -1;
      for (let i = 0; i < 72; i++) {
        motion.update(1/24, 1.4); // walking while overlay on, like flashlight-walk in game
        model.updateMatrixWorld(true);
        const up = (W(headB).y - W(chestB).y) / Math.max(1e-6, W(headB).distanceTo(W(chestB)));
        minUp = Math.min(minUp, up); maxUp = Math.max(maxUp, up);
      }
      console.log(`overlay=${poseId}: head-chest up min=${minUp.toFixed(3)} max=${maxUp.toFixed(3)} (sanity: should stay near idle-ish range, no NaN/collapse)`);
      motion.setOverlay(null);
      for (let i = 0; i < 24; i++) motion.update(1/24, 0);
    } catch (e) {
      console.log(`overlay=${poseId}: ERROR`, e.message);
    }
  }

  // Also check a non-search oneShot clip on this character, as another cross-character control.
  for (const clipId of ['pickup', 'wave']) {
    if (!motion.actions.some(a => a.id === clipId && a.ok)) continue;
    motion.play(clipId);
    let minUp = 1;
    for (let i = 0; i < 160; i++) {
      motion.update(1/24, 0);
      model.updateMatrixWorld(true);
      const up = (W(headB).y - W(chestB).y) / Math.max(1e-6, W(headB).distanceTo(W(chestB)));
      minUp = Math.min(minUp, up);
    }
    console.log(`clip=${clipId}: min head-chest up =`, minUp.toFixed(3));
    motion.cancel();
    for (let i = 0; i < 24; i++) motion.update(1/24, 0);
  }
}

function findByNameLike(model, re) {
  let found = null;
  model.traverse(o => { if (!found && re.test(o.name)) found = o; });
  return found;
}

async function run() {
  // Hopper again, as a direct before/after cross-check for the other overlay poses.
  await probeCharacter('web/assets/models/people/hopper.glb', 'Hopper (mixamo, cross-check other poses)');

  // Try to find at least one other character glb with mixamo-style bones for a cross-character control.
  const peopleDir = 'web/assets/models/people';
  let files = [];
  try { files = fs.readdirSync(peopleDir).filter(f => f.endsWith('.glb')); } catch (e) { console.log('no people dir:', e.message); }
  console.log('\navailable character glbs:', files.join(', '));
  const other = files.find(f => f !== 'hopper.glb');
  if (other) {
    await probeCharacter(`${peopleDir}/${other}`, `Other character: ${other}`);
  } else {
    console.log('no other character glb found to cross-check.');
  }
}

run().then(() => { console.log('\nDONE'); process.exit(0); }).catch(e => { console.error('ERROR', e); process.exit(1); });
