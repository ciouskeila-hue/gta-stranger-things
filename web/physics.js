// Rapier physics for the overworld.
//
// The game's original collision was a 2D grid of building boxes plus a hand
// written gravity constant. Rapier replaces both: the player is a kinematic
// character controller, every building becomes a real collider, and anything
// dynamic (debris, knocked-over props) is a rigid body.
//
// Key contract with game.js:
//   init(world)                build statics; resolve when the world is ready
//   moveCharacter(pos, vel, dt)  advance the player capsule, returns resolved pos
//   addStaticBox(min, max)     used when a building is spawned later
//   isReady()                  game.js falls back to the old maths until true

import RAPIER from './vendor/rapier/rapier.mjs';

const G = -9.81;
let world = null;
let controller = null;
let playerBody = null;
let playerCollider = null;
const statics = [];

// Player capsule: 0.34 m radius, 1.1 m half-height ⇒ ~1.78 m tall body.
const P_RADIUS = 0.34;
const P_HALF = 0.55;

export async function init(opts = {}) {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: G, z: 0 });
  // 60 Hz is the default; keep it explicit so a slow frame cannot make the
  // physics run at a different rate than the animation.
  world.timestep = 1 / 60;

  controller = world.createCharacterController(0.02);
  controller.enableAutostep(0.35, 0.2, true);
  controller.enableSnapToGround(0.4);
  controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
  controller.setMinSlopeSlideAngle((38 * Math.PI) / 180);
  controller.setApplyImpulsesToDynamicBodies(true);

  const start = opts.start || { x: 0, y: 1, z: 0 };
  playerBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(start.x, start.y + P_HALF + P_RADIUS, start.z)
  );
  playerCollider = world.createCollider(
    RAPIER.ColliderDesc.capsule(P_HALF, P_RADIUS), playerBody
  );

  // Ground: one huge thin cuboid. Rapier's half-space collider is cheaper but
  // a cuboid gives a finite surface, which matters if the map ever grows.
  const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(5000, 0.5, 5000), groundBody);

  if (opts.terrain) {
    const vertices = opts.terrain.getAttribute('position').array;
    const source = opts.terrain.index.array;
    const triangles = new Uint32Array(source.length);
    let count = 0;
    for (let i = 0; i < source.length; i += 3) {
      const a = source[i], b = source[i + 1], c = source[i + 2];
      if (vertices[a * 3 + 1] <= 0 && vertices[b * 3 + 1] <= 0 && vertices[c * 3 + 1] <= 0) continue;
      triangles[count++] = a;
      triangles[count++] = b;
      triangles[count++] = c;
    }
    if (count) world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, triangles.subarray(0, count)));
  }

  return { version: RAPIER.version() };
}

// One static box per building. `min`/`max` are world-space AABBs.
export function addStaticBox(minX, minY, minZ, maxX, maxY, maxZ) {
  if (!world) return null;
  const hx = (maxX - minX) / 2, hy = (maxY - minY) / 2, hz = (maxZ - minZ) / 2;
  if (hx <= 0 || hy <= 0 || hz <= 0) return null;
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(
      (minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2)
  );
  const col = world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz), body);
  statics.push(col);
  return col;
}

export function isReady() { return !!world && !!controller; }

// Advance the player by (dx, dy, dz) for dt seconds. Returns the corrected
// translation and whether the body is standing on something.
//
// `feetY` is what game.js actually wants: the capsule's centre sits
// P_HALF + P_RADIUS above the soles, and the rest of the game (cameras, NPC
// eyes, melee reach) all measure from the soles.
export function moveCharacter(pos, delta, dt, grounded) {
  if (!world || !controller) return null;
  controller.computeColliderMovement(playerCollider, {
    x: delta.x, y: delta.y, z: delta.z,
  });
  const mv = controller.computedMovement();
  const t = playerBody.translation();
  playerBody.setNextKinematicTranslation({
    x: t.x + mv.x, y: t.y + mv.y, z: t.z + mv.z,
  });
  world.step();
  const nt = playerBody.translation();
  return {
    x: nt.x, y: nt.y, z: nt.z,
    feetY: nt.y - P_HALF - P_RADIUS,
    grounded: controller.computedGrounded(),
  };
}

export function setPlayerPosition(x, y, z) {
  if (!playerBody) return;
  playerBody.setTranslation({ x, y: y + P_HALF + P_RADIUS, z }, true);
}

export function raycastDown(x, y, z, maxToi = 100) {
  if (!world) return null;
  const ray = new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 });
  const hit = world.castRay(ray, maxToi, true);
  return hit ? y - hit.timeOfImpact : null;
}

export { RAPIER, P_RADIUS, P_HALF };
export function worldRef() { return world; }
