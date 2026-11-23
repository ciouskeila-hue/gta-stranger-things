import * as THREE from './vendor/three.module.min.js';

const TERRAIN_STEP = 2;
const FOUNDATION_MARGIN = 2;
const FOUNDATION_TRANSITION = 6;

function woodlandRelief(x, z) {
  const broad = 0.5 + 0.5 * Math.sin(x * 0.097 + Math.sin(z * 0.055) * 1.2)
    * Math.cos(z * 0.082 + x * 0.031);
  const swale = 0.5 + 0.5 * Math.sin(x * 0.21 - z * 0.16 + Math.cos(z * 0.13));
  const ripple = 0.5 + 0.5 * Math.sin(x * 0.37 + z * 0.29) * Math.sin(z * 0.35 - x * 0.17);
  return 0.08 + 0.97 * broad ** 1.4 + 0.24 * swale + 0.06 * ripple;
}

export function createForestTerrain(data, coverage) {
  const { worldW, worldD } = data;
  // hawkins-map.js asks for a coarser grid (the world is 4x the old area) and
  // carves the quarry pit / pond through heightOffset(x, z)
  const step = data.terrainStep || TERRAIN_STEP;
  const offset = typeof data.heightOffset === 'function' ? data.heightOffset : null;
  const minX = -worldW / 2;
  const minZ = -worldD / 2;
  const columns = Math.ceil(worldW / step);
  const rows = Math.ceil(worldD / step);
  const stride = columns + 1;
  const stepX = worldW / columns;
  const stepZ = worldD / rows;
  const flatVertices = new Uint8Array(stride * (rows + 1));
  function flattenTile({ x, y }, size) {
    const left = Math.max(0, Math.floor(x / stepX));
    const right = Math.min(columns, Math.ceil((x + size) / stepX));
    const near = Math.max(0, Math.floor(y / stepZ));
    const far = Math.min(rows, Math.ceil((y + size) / stepZ));
    for (let row = near; row <= far; row++) flatVertices.fill(1, row * stride + left, row * stride + right + 1);
  }
  // Mark the shared vertices too, so triangles cannot lift a road or shoreline corner.
  for (const road of data.roads) flattenTile(road, data.tileM);
  for (const water of data.water) flattenTile(water, water.c || data.tileM);

  const geometry = new THREE.PlaneGeometry(worldW, worldD, columns, rows);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position');
  const foundations = data.buildings.map(({ x, y, w, d }) => ({
    left: minX + x,
    right: minX + x + w,
    near: minZ + y,
    far: minZ + y + d,
  }));

  function foundationBlend(x, z) {
    const maxDistance = FOUNDATION_MARGIN + FOUNDATION_TRANSITION;
    let closest = maxDistance;
    for (const { left, right, near, far } of foundations) {
      const dx = Math.max(left - x, x - right, 0);
      const dz = Math.max(near - z, z - far, 0);
      if (dx >= closest || dz >= closest) continue;
      closest = Math.min(closest, Math.hypot(dx, dz));
      if (closest <= FOUNDATION_MARGIN) return 0;
    }
    return THREE.MathUtils.smoothstep(closest, FOUNDATION_MARGIN, maxDistance);
  }

  for (let row = 0; row <= rows; row++) {
    const z = minZ + row * stepZ;
    for (let column = 0; column <= columns; column++) {
      const x = minX + column * stepX;
      const vertex = row * stride + column;
      const edge = column === 0 || column === columns || row === 0 || row === rows;
      const forest = edge || flatVertices[vertex] ? 0 : coverage.sampleTerrain(x, z);
      let height = forest > 0 ? woodlandRelief(x, z) * forest * foundationBlend(x, z) : 0;
      if (offset && !edge && !flatVertices[vertex]) height += offset(x, z);
      positions.setY(vertex, height);
    }
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  function heightAt(x, z) {
    if (x < minX || x > -minX || z < minZ || z > -minZ) return 0;
    const column = (x - minX) / stepX;
    const row = (z - minZ) / stepZ;
    const left = Math.min(columns - 1, Math.floor(column));
    const near = Math.min(rows - 1, Math.floor(row));
    const u = column - left;
    const v = row - near;
    const corner = near * stride + left;
    const east = positions.getY(corner + 1);
    const south = positions.getY(corner + stride);

    // PlaneGeometry splits each quad along the line from its east to south vertex.
    if (u + v <= 1) {
      const northWest = positions.getY(corner);
      return northWest * (1 - u - v) + east * u + south * v;
    }
    const southEast = positions.getY(corner + stride + 1);
    return southEast * (u + v - 1) + east * (1 - v) + south * (1 - u);
  }

  return { geometry, heightAt };
}
