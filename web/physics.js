// Rapier physics for the overworld.
//
// The game's original collision was a 2D grid of building boxes plus a hand
// written gravity constant. Rapier replaces both: the player is a kinematic
// character controller, every building becomes a real collider, and anything
// dynamic (debris, knocked-over props) is a rigid body.
//
// Key contract with game.js:
//   init(world)                build statics; resolve when the world is ready
//   moveCharacter(delta)      advance the player capsule, return resolved feet
//   addStaticBox(min, max)     used when a building is spawned later
//   isReady()                  game.js falls back to the old maths until true

import RAPIER from './vendor/rapier/rapier.mjs';

const G = -9.81;
let world = null;
let controller = null;
let playerBody = null;
let playerCollider = null;
let terrainHeight = () => 0;
let queriesDirty = false;

// Player capsule: 0.34 m radius, 1.1 m between cap centers, 1.78 m tall.
const P_RADIUS = 0.34;
const P_HALF = 0.55;
const FEET_OFFSET = P_RADIUS + P_HALF;
const GROUND_CLEARANCE = 0.02;
const WORLD_FLOOR_EXTENT = 5000;

function capsulePosition(x, feetY, z) {
  return { x, y: Math.max(feetY, terrainHeight(x, z) + GROUND_CLEARANCE) + FEET_OFFSET, z };
}

export async function init(opts = {}) {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: G, z: 0 });
  terrainHeight = opts.terrain?.heightAt ?? (() => 0);
  queriesDirty = true;
  // 60 Hz is the default; keep it explicit so a slow frame cannot make the
  // physics run at a different rate than the animation.
  world.timestep = 1 / 60;

  controller = world.createCharacterController(GROUND_CLEARANCE);
  controller.enableAutostep(0.35, 0.2, true);
  controller.enableSnapToGround(0.4);
  controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
  controller.setMinSlopeSlideAngle((38 * Math.PI) / 180);
  controller.setApplyImpulsesToDynamicBodies(true);

  const start = opts.start || { x: 0, y: 1, z: 0 };
  const position = capsulePosition(start.x, start.y, start.z);
  playerBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(position.x, position.y, position.z)
  );
  playerCollider = world.createCollider(
    RAPIER.ColliderDesc.capsule(P_HALF, P_RADIUS), playerBody
  );

  const geometry = opts.terrain?.geometry;
  if (geometry) {
    // One continuous collider includes roads and forest. Smooth the internal
    // triangle edges so they do not catch the capsule while it walks.
    world.createCollider(RAPIER.ColliderDesc.trimesh(
      geometry.getAttribute('position').array,
      Uint32Array.from(geometry.index.array),
      RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
    ));
    // Keep the flat ground beyond the terrain footprint without overlapping it.
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const edge = WORLD_FLOOR_EXTENT;
    addStaticBox(-edge, -1, -edge, min.x, 0, edge);
    addStaticBox(max.x, -1, -edge, edge, 0, edge);
    addStaticBox(min.x, -1, -edge, max.x, 0, min.z);
    addStaticBox(min.x, -1, max.z, max.x, 0, edge);
  } else {
    const edge = WORLD_FLOOR_EXTENT;
    addStaticBox(-edge, -1, -edge, edge, 0, edge);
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
  queriesDirty = true;
  return world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz), body);
}

export function isReady() { return !!world && !!controller; }

function refreshQueries() {
  if (!queriesDirty) return;
  world.step();
  queriesDirty = false;
}

// Advance the player by (dx, dy, dz) for dt seconds. Returns the corrected
// translation and whether the body is standing on something.
//
// `feetY` is what game.js actually wants: the capsule's centre sits
// P_HALF + P_RADIUS above the soles, and the rest of the game (cameras, NPC
// eyes, melee reach) all measure from the soles.
export function moveCharacter(delta) {
  if (!world || !controller) return null;
  refreshQueries();
  controller.computeColliderMovement(playerCollider, delta);
  const mv = controller.computedMovement();
  const t = playerBody.translation();
  const targetY = t.y + mv.y;
  const position = capsulePosition(t.x + mv.x, targetY - FEET_OFFSET, t.z + mv.z);
  const grounded = delta.y <= 0 && (controller.computedGrounded() || position.y > targetY);
  // Kinematic controllers can still return a below-surface move and flag it
  // as grounded. Clamp the capsule itself against the rendered triangles.
  playerBody.setNextKinematicTranslation(position);
  world.step();
  const nt = playerBody.translation();
  return {
    x: nt.x, y: nt.y, z: nt.z,
    feetY: nt.y - FEET_OFFSET,
    grounded,
  };
}

export function setPlayerPosition(x, y, z) {
  if (!playerBody) return;
  const position = capsulePosition(x, y, z);
  playerBody.setTranslation(position, true);
  playerBody.setNextKinematicTranslation(position);
  queriesDirty = true;
}

export function raycastDown(x, y, z, maxToi = 100) {
  if (!world) return null;
  refreshQueries();
  const ray = new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 });
  const hit = world.castRay(ray, maxToi, true);
  return hit ? y - hit.timeOfImpact : null;
}

export { RAPIER, P_RADIUS, P_HALF };
export function worldRef() { return world; }
