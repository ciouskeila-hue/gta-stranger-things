// ===========================================================================
//  HAWKINS — story kit
//
//  Everything the main line needs that the open world does not already own:
//
//    * stage building      — a self-contained dialogue set (interior room from
//                            the APK floor plans, or an outdoor clearing with
//                            its own ground, light and backdrop), parked a few
//                            kilometres from the city so the open world stays
//                            untouched
//    * camera director     — GTA-style multi-camera coverage with slow push,
//                            hard cuts, occasional dissolves and handheld
//    * performance layer   — jaw/lip driver, blinking, gestures and listening
//                            poses, blended, for both scan rigs and the
//                            procedural rig
//    * cinema furniture    — letterbox, subtitles, skip hint, fades
//    * quest machine       — objectives, triggers, fight gates, save, chapter
//                            select
//
//  The kit never touches game.js' scene graph except by adding its own stage
//  groups, and it drives the world's own renderer/camera. game.js calls the
//  exported hooks; everything else is contained here.
// ===========================================================================

import * as THREE from 'three';
import { clone as cloneSkinned } from '../vendor/addons/utils/SkeletonUtils.js';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';

// ---------------------------------------------------------------------------
//  small helpers
// ---------------------------------------------------------------------------
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = t => t * t * (3 - 2 * t);
const easeInOut = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const rand = (a, b) => a + Math.random() * (b - a);
const DEG = Math.PI / 180;

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// ===========================================================================
//  RIG ADAPTER
//
//  The world's rigs come in two flavours: RenderPeople scans (head bone plus a
//  full face: jaw, mouth corners, lids) and the procedural body (17 bones, no
//  face at all). The performance layer needs one interface over both, so it
//  can aim the head, open a mouth and lift an arm without branching.
// ===========================================================================
export function makeRigAdapter(bones, root, opts = {}) {
  const has = n => !!bones[n];
  // A procedural body gets a jaw made of its own head geometry: a pouch is
  // attached under the head bone and driven exactly like a scan's jaw, so the
  // Pokémon-style mouth read works on every character.
  let jaw = bones.jaw || null;
  let mouthL = bones.mouth_l || null;
  let mouthR = bones.mouth_r || null;
  let jawMesh = null;
  if (!jaw) {
    jawMesh = makeJawMesh(bones, opts);
    jaw = jawMesh;
  }
  const head = bones.head || bones.neck || null;
  const neck = bones.neck || null;
  const eyes = { l: bones.eye_l || null, r: bones.eye_r || null };
  const lids = { l: bones.eyelid_l || null, r: bones.eyelid_r || null };
  const rest = {};
  for (const [k, b] of Object.entries(bones)) {
    if (b && b.rotation) rest[k] = b.rotation.clone();
  }
  return {
    bones, root, jaw, jawMesh, head, neck, eyes, lids, rest,
    hasFace: !!(bones.jaw || mouthL || mouthR),
    // Openness 0..1. Jaw rotates about local X (opens downward). The scans'
    // mouth corners are children of the jaw already, so opening the jaw parts
    // the lips for free; procedural bodies bob the fake chin instead.
    setMouth(open) {
      if (!this._mouthBase) this._mouthBase = { l: mouthL ? mouthL.rotation.x : 0, r: mouthR ? mouthR.rotation.x : 0 };
      if (jawMesh) { jawMesh.position.y = jawMesh.userData.baseY - open * 0.055; return; }
      if (jaw && jaw.rotation) {
        const r = this.rest.jaw || { x: 0, y: 0, z: 0 };
        jaw.rotation.x = r.x + open * 0.32;
      }
      // an extra little spread of the mouth corners sells the vowel shapes
      if (mouthL) mouthL.rotation.z = (this.rest.mouth_l ? this.rest.mouth_l.z : 0) + open * 0.10;
      if (mouthR) mouthR.rotation.z = (this.rest.mouth_r ? this.rest.mouth_r.z : 0) - open * 0.10;
    },
    // Blink: 0 open, 1 closed. Scans have lids; procedural bodies do not, and
    // simply hold their eyes open.
    setBlink(v) {
      for (const b of [lids.l, lids.r]) {
        if (!b || !b.rotation) continue;
        b.rotation.x = v * 0.5;
      }
    },
    // Is the head being driven this frame? The director needs to know whether
    // aiming a speaker at their partner will actually turn a face.
    aimHead(yaw, pitch) {
      const b = neck || head;
      if (!b) return;
      const r = rest[neck ? 'neck' : 'head'] || { x: 0, y: 0, z: 0 };
      b.rotation.y = r.y + yaw;
      b.rotation.x = r.x + pitch;
    },
  };
}

// A crude but readable mouth for the procedural body: a dark slot under the
// face plus a lower lip that drops when speaking. Khronos skinning is not
// needed — the pouch is parented to the head bone and moves with it.
function makeJawMesh(bones) {
  const head = bones.head;
  if (!head) return null;
  const g = new THREE.Group();
  const lip = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.016, 0.012),
    new THREE.MeshBasicMaterial({ color: 0x2a1517 })
  );
  lip.position.set(0, -0.022, -0.099);
  g.add(lip);
  const chin = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, 0.03, 0.035),
    new THREE.MeshStandardMaterial({ color: 0xb98d70, roughness: 0.9 })
  );
  chin.position.set(0, -0.05, -0.088);
  g.add(chin);
  // Head geometry has radius ~0.105 and is centred at y≈1.72 in bind space;
  // the head bone sits at the base of the skull, so these parts hang at face
  // height relative to the bone.
  g.position.set(0, 0.012, 0);
  g.userData.baseY = 0.012;
  head.add(g);
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return g;
}

// ===========================================================================
//  STAGE  — a private set for one scene
//
//  Interiors use the game's own room grids (data/stages.json), rebuilt as
//  merged floor/wall geometry plus instanced furniture. Outdoors get a clearing
//  with its own ground disc, a few trees from the world's tree GLBs (cloned, not
//  instanced) and a backdrop ring, so a conversation in "Mirkwood" reads as a
//  forest without moving the player into the live city.
//
//  Every stage lives at STAGE_ORIGIN offset by scene index, several km from the
//  world's edge, and its group is invisible until the scene starts.
// ===========================================================================
const STAGE_BASE = new THREE.Vector3(0, 0, 900);

export class Stage {
  constructor(id, data) {
    this.id = id;
    this.data = data;
    this.group = new THREE.Group();
    this.group.name = 'stage:' + id;
    this.group.visible = false;
    this.actors = new Map();      // castId -> {root, adapter, perf, ...}
    this.extras = [];
    this.kind = data.kind;
    this.h = data.h || 3.0;
    this.w = data.w || 12;
    this.d = data.d || 9;
    this.mood = data.mood || 'day';
    this.group.position.copy(STAGE_BASE);
  }

  setOrigin(v) { this.group.position.copy(v); }
  get origin() { return this.group.position; }

  // Build a room from the APK grid: merged floors, one merged wall mesh, one
  // InstancedMesh of furniture, a ceiling, and a handful of practical lamps.
  buildInterior(stageData) {
    const S = stageData;
    const g = this.group;
    this.w = S.w; this.d = S.d; this.h = S.h;

    // ---- floor: one merged quad per horizontal run ----
    {
      const pos = [], nor = [], uv = [], col = [];
      const c = new THREE.Color();
      S.floor.forEach(([cx, cz, fw, fd], i) => {
        const y = 0;
        const x0 = cx - fw / 2, x1 = cx + fw / 2, z0 = cz - fd / 2, z1 = cz + fd / 2;
        pos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1);
        for (let k = 0; k < 6; k++) nor.push(0, 1, 0);
        uv.push(x0, z0, x1, z0, x1, z1, x0, z0, x1, z1, x0, z1);
        // alternate a subtle tone so the grid read survives without a texture
        c.set(i % 2 ? 0x2b2f36 : 0x31353c);
        if (this.mood === 'ud') c.set(i % 2 ? 0x2a1214 : 0x301618);
        for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.92, metalness: 0.04,
      }));
      mesh.receiveShadow = true;
      g.add(mesh);
    }

    // ---- walls: vertical quads facing the open side ----
    {
      const pos = [], nor = [], uv = [], col = [];
      const c = new THREE.Color();
      const wallCol = this.mood === 'ud' ? 0x3a1c1e : 0x4a4f58;
      wallCol && c.set(wallCol);
      S.walls.forEach(([cx, cz, wx, wz]) => {
        const y0 = 0, y1 = this.h;
        if (wx > 0) {
          const x0 = cx - wx / 2, x1 = cx + wx / 2;
          // face +z
          pos.push(x0, y0, cz, x1, y0, cz, x1, y1, cz, x0, y0, cz, x1, y1, cz, x0, y1, cz);
          for (let k = 0; k < 6; k++) nor.push(0, 0, 1);
          for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
          uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
        } else {
          const z0 = cz - wz / 2, z1 = cz + wz / 2;
          pos.push(cx, y0, z0, cx, y0, z1, cx, y1, z1, cx, y0, z0, cx, y1, z1, cx, y1, z0);
          for (let k = 0; k < 6; k++) nor.push(1, 0, 0);
          for (let k = 0; k < 6; k++) col.push(c.r * 0.9, c.g * 0.9, c.b * 0.9);
          uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
        }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.05 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      g.add(mesh);
    }

    // ---- ceiling ----
    {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(this.w, this.d),
        new THREE.MeshStandardMaterial({ color: this.mood === 'ud' ? 0x1a0d0e : 0x23262b, roughness: 1, side: THREE.DoubleSide })
      );
      m.rotation.x = Math.PI / 2;
      m.position.y = this.h;
      g.add(m);
    }

    // ---- furniture: instanced boxes, one draw call ----
    if (S.props && S.props.length) {
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.06, vertexColors: false });
      const inst = new THREE.InstancedMesh(geo, mat, S.props.length);
      inst.castShadow = true; inst.receiveShadow = true;
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pv = new THREE.Vector3();
      const c = new THREE.Color();
      S.props.forEach(([x, z, s, h, hex], i) => {
        pv.set(x, h / 2, z); sc.set(s, h, s);
        m4.compose(pv, q, sc);
        inst.setMatrixAt(i, m4);
        c.set(hex);
        if (this.mood === 'ud') c.multiplyScalar(0.55);
        inst.setColorAt(i, c);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      g.add(inst);
      this.furniture = inst;
    }

    // ---- practical lamps: warm point lights, capped at 3 for the light budget
    const lampMat = new THREE.MeshBasicMaterial({ color: this.mood === 'ud' ? 0xff5a48 : 0xffe0b0 });
    (S.lamps || []).slice(0, 3).forEach(([x, y, z]) => {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), lampMat);
      bulb.position.set(x, y, z);
      g.add(bulb);
      const l = new THREE.PointLight(this.mood === 'ud' ? 0xff5a48 : 0xffd9a8, this.mood === 'ud' ? 5 : 7, 14, 2);
      l.position.set(x, y - 0.1, z);
      g.add(l);
    });
  }

  // Outdoor set: ground disc, a tree line and a low mist ring. The trees are
  // stylised silhouettes — cheap enough that a night clearing costs one draw
  // call per trunk class instead of streaming a 7 MB scan for a backdrop.
  buildOutdoor() {
    const g = this.group;
    const R = 22;
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(R, 40),
      new THREE.MeshStandardMaterial({ color: this.mood === 'ud' ? 0x2a1315 : 0x3a4230, roughness: 0.98 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    g.add(ground);
    // a low mist ring hides the disc's edge
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(R * 0.7, R * 1.5, 40),
      new THREE.MeshBasicMaterial({ color: this.mood === 'ud' ? 0x40161a : 0x6d7a64, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    g.add(ring);

    // Tree line: merged cones (canopy) + merged trunks, two draw calls.
    const canopy = [], trunk = [];
    const cone = new THREE.ConeGeometry(1, 1, 7);
    const cyl = new THREE.CylinderGeometry(0.09, 0.13, 1, 5);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pv = new THREE.Vector3();
    const e = new THREE.Euler();
    for (let i = 0; i < 34; i++) {
      const a = i / 34 * Math.PI * 2 + rand(-0.09, 0.09);
      const r = i < 9 ? rand(3.6, 9.5) : rand(11, 20);
      const s = rand(0.55, 1.05);
      const h = rand(4.5, 8.5) * s;
      q.setFromEuler(e.set(0, rand(0, Math.PI * 2), 0));
      pv.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      sc.set(s * rand(1.4, 2.2), h, s * rand(1.4, 2.2));
      m4.compose(pv.clone().setY(h * 0.42), q, sc);
      const cg = cone.clone().applyMatrix4(m4);
      canopy.push(cg);
      m4.compose(pv.clone().setY(h * 0.12), q, new THREE.Vector3(s, h * 0.24, s));
      trunk.push(cyl.clone().applyMatrix4(m4));
    }
    const merge = list => {
      const geos = list.map(x => x.index ? x.toNonIndexed() : x);
      const pos = [], nor = [];
      for (const gg of geos) {
        pos.push(...gg.attributes.position.array);
        nor.push(...gg.attributes.normal.array);
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      return out;
    };
    const canopyMat = new THREE.MeshStandardMaterial({ color: this.mood === 'ud' ? 0x361a1c : 0x2c3a2a, roughness: 0.95 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: this.mood === 'ud' ? 0x2a1818 : 0x3b2f24, roughness: 1 });
    const cm = new THREE.Mesh(merge(canopy), canopyMat);
    const tm = new THREE.Mesh(merge(trunk), trunkMat);
    cm.castShadow = false; cm.receiveShadow = true;
    tm.castShadow = false; tm.receiveShadow = true;
    g.add(cm, tm);
  }

  dispose() {
    this.group.traverse(o => {
      if (o.isMesh || o.isInstancedMesh) {
        o.geometry?.dispose?.();
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose?.());
        else o.material?.dispose?.();
      }
    });
    this.group.clear();
    this.actors.clear();
  }
}

// ===========================================================================
//  STAGE BUILDER
//
//  Turns one story scene into a Stage: interior rooms from stages.json,
//  outdoors from the clearing builder, plus the cast bodies. Bodies are cloned
//  from whatever scans the world already loaded, so a dialogue never pays a
//  second download; procedural fallbacks cover characters without a scan.
// ===========================================================================
export function buildStage(scene, ctx) {
  const cfg = scene.stage || {};
  const stage = new Stage(scene.id, cfg);
  if (cfg.kind === 'interior') {
    const S = ctx.stages[cfg.room];
    if (S) {
      const clone = JSON.parse(JSON.stringify(S));
      stage.buildInterior(clone);
      stage.room = S;
    } else {
      // Missing room data is not fatal: an empty room at a sane size still
      // plays, and the log gets a line.
      ctx.log(`场景 ${scene.id}：缺少房间数据 ${cfg.room}，使用空地`, 'warn');
      stage.buildOutdoor();
    }
  } else {
    stage.buildOutdoor();
  }
  return stage;
}

// Cast construction needs the world's scan loader; the world passes a factory
// in ctx. spawnCast() places the bodies on the stage's stand points and
// registers a Performer for each.
export function spawnCast(stage, scene, ctx) {
  const room = stage.room;
  const pts = room ? room.points : null;
  const sp = room ? room.spawn : [0, 0];
  const ring = pts && pts.length > 2 ? pts.slice(1) : null;
  scene.cast.forEach((c, i) => {
    let x = sp[0], z = sp[1];
    if (i > 0) {
      if (ring && ring.length) {
        const p = ring[(i - 1) % ring.length];
        x = p[0]; z = p[1];
      } else {
        const a = i / Math.max(1, scene.cast.length - 1) * Math.PI * 1.4 - 0.6;
        x = Math.cos(a) * 2.2; z = Math.sin(a) * 2.2;
      }
    }
    // authored offsets refine the automatic placement: f is forward (toward
    // the other speaker), s is sideways
    const f = c.at?.f || 0, s = c.at?.s || 0;
    x += f - 1.4;
    z += s;
    const body = ctx.makeBody(stage, c, scene);
    body.root.position.set(x, 0, z);
    stage.group.add(body.root);
    stage.actors.set(c.id, body);
  });
  // face each other once every body exists
  for (const [id, a] of stage.actors) {
    const target = a.faceId && stage.actors.get(a.faceId);
    if (target) {
      a.root.rotation.y = Math.atan2(
        target.root.position.x - a.root.position.x,
        target.root.position.z - a.root.position.z);
    }
  }
  // any cast member with no authored facing: turn to the centre
  for (const [id, a] of stage.actors) {
    if (a.faceId) continue;
    const other = [...stage.actors.values()].find(o => o !== a);
    if (other) {
      a.root.rotation.y = Math.atan2(
        other.root.position.x - a.root.position.x,
        other.root.position.z - a.root.position.z);
    }
  }
  return stage;
}

// Head anchor for the camera: a point 1.62 m above the feet, in world space.
export function headPoint(actor, out) {
  return out.copy(actor.root.position).setY(actor.root.position.y + 1.58);
}