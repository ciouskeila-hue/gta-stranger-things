// ===========================================================================
//  FACE — mouth and speech gestures
//
//  The rig has no jaw bone: the procedural body is a set of capsules weighted
//  to 17 bones, and the photogrammetry scans carry their own (different) bone
//  names with no jaw either. Adding a jaw to both would mean authoring new
//  geometry and reweighting it per model.
//
//  So the mouth is a separate mesh parented to the head bone. Scaling it
//  vertically is the whole animation. At the distances the game is played at
//  (2-8 m in a cutscene, 1.5 m across a conversation) an opening ellipsoid
//  reads as a speaking mouth; a modelled jaw with lips would not read any
//  better and would cost geometry on every crowd NPC.
//
//  Gestures are applied to the arm bones after the walk pose, so they override
//  it rather than fighting it. Every speaker gets a different gesture rhythm
//  from a seed, or a crowd of talking NPCs would wave in lockstep.
// ===========================================================================

import * as THREE from './vendor/three.module.min.js';

const MOUTH_COLOR = 0x2a0f10;
const _v = new THREE.Vector3();
const _inv = new THREE.Matrix4();

// Where the head actually is, in the character's own space. A bone origin sits
// at the skull base, not at the face: on Mike's model the head joint is 5 cm
// below the chin, so a fixed "-0.05" offset put the mouth on his neck. Deform
// only the vertices weighted to the head bone and measure them instead — the
// same code then works on a 1.65 m reconstruction and a 1.84 m photogrammetry
// scan, which have completely different rigs.
function headBounds(obj, head, root) {
  // `obj` is whatever the caller has: a bare SkinnedMesh on the procedural rig,
  // a cloned glTF scene Group on the scans. Walk it either way.
  if (!obj || !root) return null;
  root.updateMatrixWorld(true);
  const skinned = [];
  obj.traverse(o => { if (o.isSkinnedMesh && o.skeleton) skinned.push(o); });
  if (!skinned.length) return null;

  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  for (const sm of skinned) {
    const ski = sm.geometry.attributes.skinIndex;
    const skw = sm.geometry.attributes.skinWeight;
    const pos = sm.geometry.attributes.position;
    if (!ski || !skw || !pos) continue;
    const hi = sm.skeleton.bones.indexOf(head);
    if (hi < 0) continue;
    sm.updateMatrixWorld(true);
    for (let i = 0; i < pos.count; i++) {
      let wsum = 0;
      if (ski.getX(i) === hi) wsum += skw.getX(i);
      if (ski.getY(i) === hi) wsum += skw.getY(i);
      if (ski.getZ(i) === hi) wsum += skw.getZ(i);
      if (ski.getW(i) === hi) wsum += skw.getW(i);
      if (wsum < 0.5) continue;
      v.fromBufferAttribute(pos, i);
      sm.applyBoneTransform(i, v);
      sm.localToWorld(v);
      root.worldToLocal(v);
      box.expandByPoint(v);
    }
  }
  return box.isEmpty() ? null : box;
}

// ---------------------------------------------------------------------------
//  Pose axes
//
//  Every pose in this game is written as (x, y, z) deltas meaning "pitch about
//  the character's lateral axis, twist about up, roll about forward". That is
//  only the same thing as a bone-local euler if the bone's local axes happen to
//  line up with the character's — true for the procedural rig, wildly false for
//  the photogrammetry scans, whose right upper arm has its local X pointing
//  along world +Z. Authoring a local euler there does not raise the arm, it
//  swings it straight out sideways: the T-pose you get when a gesture is
//  applied to a scan.
//
//  So each bone gets the change-of-basis from the character frame into its own
//  parent frame, captured at bind time. Deltas are then applied as
//      q = M · euler(x,y,z) · M⁻¹ · rest
//  which is exactly "rotate about the character's axes" on any rig.
// ---------------------------------------------------------------------------
const _qe = new THREE.Quaternion();
const _eu = new THREE.Euler();
const _pq = new THREE.Quaternion();
const _IDQ = new THREE.Quaternion();

export function computePoseAxes(model, bones) {
  model.updateMatrixWorld(true);
  const mq = new THREE.Quaternion();
  model.getWorldQuaternion(mq);
  for (const b of Object.values(bones)) {
    if (!b || !b.isBone) continue;
    if (b.parent) b.parent.getWorldQuaternion(_pq); else _pq.identity();
    // M maps the character frame into this bone's parent frame
    const M = _pq.invert().multiply(mq);
    b.userData.poseAxisM = M.clone();
    b.userData.poseAxisMInv = M.clone().invert();
    b.userData.restQuat = b.quaternion.clone();
  }
}

// Write one pose delta onto a bone in character-frame terms.
export function setBoneDelta(b, x, y, z) {
  if (!b) return;
  const M = b.userData.poseAxisM;
  if (!M) { b.rotation.set(x, y, z); return; }   // rig without axes: old behaviour
  const rest = b.userData.restQuat || _IDQ;
  b.quaternion.copy(M)
    .multiply(_qe.setFromEuler(_eu.set(x, y, z)))
    .multiply(b.userData.poseAxisMInv)
    .multiply(rest);
}

// Compose another character-frame delta on top of whatever pose is already
// written. Used by the hit reactions and the speech bob, which decorate the
// walk cycle instead of replacing it.
const _tq = new THREE.Quaternion(), _tq2 = new THREE.Quaternion();
export function addBoneDelta(b, x, y, z) {
  if (!b) return;
  const M = b.userData.poseAxisM;
  if (!M) {
    b.rotation.x += x; b.rotation.y += y; b.rotation.z += z;
    return;
  }
  _tq.setFromEuler(_eu.set(x, y, z));
  _tq2.copy(M).multiply(_tq).multiply(b.userData.poseAxisMInv);
  b.quaternion.premultiply(_tq2);
}

// Attach a mouth to the head bone. `front` is +1 when the model faces +Z and
// -1 when it faces -Z; the scans and the procedural rig disagree, so the
// caller says which it is instead of the function guessing.
export function attachFace(bones, opts = {}) {
  const head = bones.head;
  if (!head) return null;
  const front = opts.front === undefined ? 1 : opts.front;
  const size = opts.size || 1;
  const root = opts.root || null;

  // Work out where the mouth belongs in *head-local* space. The offset is
  // authored in the character's own space — 5 cm below the head joint and 9 cm
  // in front of it — then converted through the head's world matrix, because
  // the scans bind with their own scale and rotation and an eyeballed local
  // offset lands somewhere different on every model.
  //
  // Root space, not world space: the character stands somewhere in a 672 m
  // map, and "in front of the head" is +Z in root space regardless of where
  // that happens to be. Doing this in world space put the mouth at the map
  // origin instead of on the face.
  head.updateWorldMatrix(true, false);
  head.getWorldPosition(_v);
  _inv.copy(head.matrixWorld).invert();

  const target = new THREE.Vector3(0, 0, 0);
  // Measure the head's own vertices when we have them; fall back to a fixed
  // offset only for the procedural rig, whose proportions are known.
  const box = opts.mesh ? headBounds(opts.mesh, head, opts.root) : null;
  // A baseline mouth size for a ~19 cm head. Scaling by headBox height keeps it
  // proportional on every model, and the clamp stops a bad box from producing a
  // mouth the size of a plate.
  let mouthSize = 1;
  if (box) {
    // The head-weighted vertex set includes the neck, so box.min.y is below the
    // chin. Within the box, a mouth line sits about a fifth of the way up and
    // just behind the front-most point (the nose tip).
    const c = box.getCenter(new THREE.Vector3());
    const h = box.max.y - box.min.y;
    const d = box.max.z - box.min.z;
    mouthSize = Math.min(1.5, Math.max(0.75, h / 0.30));
    // Measured off renders of this face: with the hair in the box it runs from
    // crown to jaw, and the mouth line sits 0.68 of the way down. Depth is the
    // front of the box (the nose tip) plus a hair, not back from it: a face is
    // convex, so a mouth placed at mid-depth is *inside* the cheeks and
    // invisible from the front. Sitting it at the front plane means the lips
    // read while the corners bury into the skin, which is what a mouth looks
    // like on a head this low-poly.
    target.set(c.x, box.max.y - h * 0.68, box.max.z + d * 0.02);
  } else if (root) {
    root.updateMatrixWorld(true);
    root.worldToLocal(target.copy(_v));
    target.y -= 0.075 * size;
    target.z += 0.105 * size * front;
  } else {
    target.set(0, _v.y - 0.075 * size, 0.092 * size * front);
  }
  // `target` is in root space at this point; the matrix inversion needs world
  if (root) root.localToWorld(target);
  const local = target.applyMatrix4(_inv);

  // The scans' head bones carry arbitrary bind rotations — on the crowd scans
  // the head's local X points at world up. A mouth mesh parented straight to
  // that bone inherits the rotation and ends up as a disc sticking out of the
  // cheek. Cancel it: orient the mouth in the character's frame instead, so
  // its wide axis is always the character's right and its opening axis up.
  const mouthQuat = new THREE.Quaternion();
  if (root) {
    root.updateMatrixWorld(true);
    head.updateWorldMatrix(true, false);
    const qh = new THREE.Quaternion(), qr = new THREE.Quaternion();
    head.getWorldQuaternion(qh);
    root.getWorldQuaternion(qr);
    mouthQuat.copy(qh).invert().multiply(qr);
  }

  // Two parts, not one ellipsoid. An ellipsoid scaled up reads as a black hole
  // stamped on the face; a real open mouth shows a dark oral cavity with the
  // upper teeth catching light along its top edge, and that light edge is what
  // makes it read as a mouth rather than a hole.
  const cavityGeo = new THREE.SphereGeometry(0.030 * size * mouthSize, 14, 8);
  cavityGeo.scale(1.55, 0.62, 0.62);
  const mouth = new THREE.Group();
  const cavity = new THREE.Mesh(cavityGeo, new THREE.MeshBasicMaterial({ color: MOUTH_COLOR }));
  mouth.add(cavity);

  const teethGeo = new THREE.SphereGeometry(0.030 * size * mouthSize, 12, 6);
  teethGeo.scale(1.24, 0.13, 0.42);
  const teeth = new THREE.Mesh(teethGeo, new THREE.MeshBasicMaterial({ color: 0xc9bfae }));
  // recessed *behind* the cavity's front face and clipped to its top half, so it
  // only peeks out along the upper lip as the jaw drops. Poking it forward turns
  // it into a white stripe painted across the cheeks.
  teeth.position.y = 0.0138 * size * mouthSize;
  teeth.position.z = -0.0066 * size * mouthSize;
  mouth.add(teeth);

  mouth.position.copy(local);
  mouth.quaternion.copy(mouthQuat);
  mouth.scale.set(1, 0.10, 1);                   // closed — jaw shut hides both
  mouth.renderOrder = 2;
  head.add(mouth);

  // A talking head is not just a mouth: the skull dips and turns slightly on
  // stressed syllables. Keep a small idle sway even when silent so a standing
  // character does not look frozen.
  return {
    head, mouth, seed: opts.seed || Math.random() * 100,
    open: 0, target: 0, phase: 0,
    box: box ? { min: box.min.toArray(), max: box.max.toArray() } : null,
  };
}

// Drive one frame of the face. `speaking` is a boolean; `intensity` scales the
// mouth opening so shouty lines can be wider than mumbled ones.
export function updateFace(face, dt, speaking, intensity = 1) {
  if (!face) return;
  const t = performance.now() / 1000;

  if (speaking) {
    // Chinese runs at roughly 4-6 syllables a second. Rather than fake
    // phonemes, drive the mouth from three incommensurate waves so the rhythm
    // never becomes a visible loop.
    const a = Math.sin(t * 17.0 + face.seed) * 0.5 + 0.5;
    const b = Math.sin(t * 11.3 + face.seed * 1.7) * 0.5 + 0.5;
    const c = Math.sin(t * 23.7 + face.seed * 0.6) * 0.5 + 0.5;
    const syllable = Math.pow(a * 0.55 + b * 0.3 + c * 0.15, 1.7);
    // A talking mouth is open most of the time and closes only between phrases.
    // Using a raw sine here gave a 50% duty cycle and the mouth sat shut for two
    // seconds at a stretch in the middle of a line, which reads as a broken
    // animation rather than a person speaking.
    const slow = Math.sin(t * 1.35 + face.seed * 0.3);
    const envelope = 0.62 + 0.38 * slow;         // 0.24 .. 1.0, never fully shut
    face.target = Math.max(0.12, syllable) * envelope * (0.65 + 0.5 * intensity);
  } else {
    face.target = 0;
  }

  face.open += (face.target - face.open) * Math.min(1, dt * 26);
  // squash-close, stretch-open: a jaw is a hinge, so the mouth line has to stay
  // put while the lower edge drops
  const sy = 0.10 + face.open * 1.55;
  face.mouth.scale.y = sy;

  // head bob, strongest while speaking — composed on top of whatever the walk
  // cycle already wrote, in the character's own axes
  const bob = face.open * 0.055;
  addBoneDelta(face.head,
    Math.sin(t * 2.4 + face.seed) * 0.022 + bob,
    Math.sin(t * 1.7 + face.seed * 0.8) * 0.03, 0);
}

// ---------------------------------------------------------------------------
//  Gestures
//
//  Applied after poseRig(), so these rotations replace the walk-cycle arm pose
//  instead of adding to it. `kind` picks a personality:
//    'explain'  both hands, palms up, small circles  — Mike
//    'command'  one hand jabs, the other stays down  — Hopper
//    'small'    hands low and close, shoulders tense — Eleven
// ---------------------------------------------------------------------------
export function applyGesture(bones, t, speaking, kind = 'explain', seed = 0) {
  if (!speaking) return;
  const R = (name, x, y, z) => setBoneDelta(bones[name], x, y, z);
  const s = seed * 1.7;

  if (kind === 'command') {
    // right arm lifts on the beat and stabs forward, then returns. Kept low:
    // a full shoulder-height lift reads as a facepalm from the other side of
    // the conversation, which is exactly where the camera sits.
    const beat = Math.max(0, Math.sin(t * 1.55 + s));
    const jab = beat * beat;
    R('armR', -0.62 - jab * 0.34, 0, 0.16);
    R('forearmR', -0.55 - jab * 0.55, 0, 0);
    R('armL', 0.04, 0, 0.05);
    R('forearmL', -0.42, 0, 0);
    R('chest', -0.03 * beat, 0.10 * beat, 0);
    return;
  }

  if (kind === 'small') {
    // hands held in front, fingers worrying at each other, minimal travel
    const w = Math.sin(t * 2.2 + s);
    R('armR', -0.50 + w * 0.04, 0, 0.22);
    R('forearmR', -1.00 + w * 0.08, 0, 0);
    R('armL', -0.46 - w * 0.04, 0, -0.22);
    R('forearmL', -0.96 - w * 0.08, 0, 0);
    R('chest', 0.04, 0, 0);
    return;
  }

  // 'explain' — both hands come up and trace slow circles, the shape every
  // person makes while describing something they are excited about
  const c1 = Math.sin(t * 1.9 + s), c2 = Math.cos(t * 1.4 + s);
  R('armR', -0.66 + c1 * 0.18, 0, 0.26 + c2 * 0.08);
  R('forearmR', -0.95 + c2 * 0.24, 0, 0);
  R('armL', -0.58 - c1 * 0.14, 0, -0.24 - c2 * 0.07);
  R('forearmL', -0.88 - c2 * 0.20, 0, 0);
  R('chest', -0.02 + c1 * 0.03, c2 * 0.05, 0);
}

// Which gesture style a speaker uses. Names double as the subtitle speaker
// strings, so one table serves both.
const VOICE = {
  '麦克': 'explain', '霍普': 'command', '十一': 'small',
  '威尔': 'small', '乔伊斯': 'explain', '南希': 'explain',
};
export function voiceOf(name) { return VOICE[name] || 'explain'; }
