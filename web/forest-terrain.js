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
  // R4: hawkins-map.js town relief (lawn swells, ditches, forest-edge banks); absent = old flat town
  const town = typeof data.townHeight === 'function' ? data.townHeight : null;
  let reliefMin = 0, reliefMax = 0, reliefVerts = 0;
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

  // R12 slope cap: vertices the limiter must not move (road / water tiles, map edge, building footprints + margin,
  // carved basins = quarry pit / pond from heightOffset). Everything else may be eased toward its triangle.
  const maxSlopeDeg = +data.maxSlopeDeg || 0;
  const pinned = maxSlopeDeg > 0 ? new Uint8Array(stride * (rows + 1)) : null;
  const PIN_FOOT = FOUNDATION_MARGIN + 1.5;
  const nearFoundation = (x, z) => {
    for (const { left, right, near, far } of foundations) if (x > left - PIN_FOOT && x < right + PIN_FOOT && z > near - PIN_FOOT && z < far + PIN_FOOT) return true;
    return false;
  };
  for (let row = 0; row <= rows; row++) {
    const z = minZ + row * stepZ;
    for (let column = 0; column <= columns; column++) {
      const x = minX + column * stepX;
      const vertex = row * stride + column;
      const edge = column === 0 || column === columns || row === 0 || row === rows;
      const forest = edge || flatVertices[vertex] ? 0 : coverage.sampleTerrain(x, z);
      let height = forest > 0 ? woodlandRelief(x, z) * forest * foundationBlend(x, z) : 0;
      const carve = offset && !edge && !flatVertices[vertex] ? offset(x, z) : 0;
      height += carve;
      if (pinned) pinned[vertex] = carve < -0.02 ? 2 : edge || flatVertices[vertex] || nearFoundation(x, z) ? 1 : 0;   // 2 = carved basin: its triangles are left out
      if (town && !edge && !flatVertices[vertex]) {
        const t = town(x, z, forest);
        if (t !== 0) { height += t; reliefVerts++; reliefMin = Math.min(reliefMin, t); reliefMax = Math.max(reliefMax, t); }
      }
      positions.setY(vertex, height);
    }
  }
  if (town && town.release) town.release();
  const slopeLimit = pinned ? limitSlope(positions, pinned, columns, rows, stride, stepX, stepZ, Math.tan(maxSlopeDeg * Math.PI / 180)) : null;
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

  const relief = town ? { min: +reliefMin.toFixed(2), max: +reliefMax.toFixed(2), vertices: reliefVerts, of: positions.count } : null;
  return { geometry, heightAt, relief, slopeLimit };
}

// R12 slope cap (cherry 38 deg / 79 % in R11): Jacobi passes over the render triangles (the same east-south split
// heightAt interpolates). A triangle steeper than maxG pulls its free corners toward a reference height (mean of its
// pinned corners, else of all three) by the factor that would bring it to maxG; per vertex the corrections of all its
// steep triangles are averaged. Pinned vertices never move, so roads, water and building feet keep their heights
// exactly and the change stays on lawn / bank / forest ground. Runs once at boot before anything samples surfaceY.
function limitSlope(positions, pinned, columns, rows, stride, sx, sz, maxG, maxIter = 600) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const n = stride * (rows + 1), H = new Float32Array(n), H0 = new Float32Array(n);
  for (let v = 0; v < n; v++) H[v] = H0[v] = positions.getY(v);
  const corr = new Float32Array(n), cnt = new Uint8Array(n);
  const target = maxG * 0.97;
  let it = 0, bad = 0, worst = 0, firstBad = -1, firstWorst = 0, stuck = 0, carved = 0;
  const tri = (a, b, c, gx, gz) => {
    const g = Math.hypot(gx, gz);
    if (g <= maxG) return;
    if (pinned[a] === 2 || pinned[b] === 2 || pinned[c] === 2) { carved++; return; }
    bad++; if (g > worst) worst = g;
    const pa = pinned[a], pb = pinned[b], pc = pinned[c], np = pa + pb + pc;
    if (np === 3) { stuck++; return; }
    const ref = np ? ((pa ? H[a] : 0) + (pb ? H[b] : 0) + (pc ? H[c] : 0)) / np : (H[a] + H[b] + H[c]) / 3;
    const k = target / g;
    if (!pa) { corr[a] += ref + (H[a] - ref) * k - H[a]; cnt[a]++; }
    if (!pb) { corr[b] += ref + (H[b] - ref) * k - H[b]; cnt[b]++; }
    if (!pc) { corr[c] += ref + (H[c] - ref) * k - H[c]; cnt[c]++; }
  };
  for (it = 0; it < maxIter; it++) {
    bad = 0; worst = 0; stuck = 0; carved = 0; corr.fill(0); cnt.fill(0);
    for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
      const c = row * stride + col, e = c + 1, s = c + stride, se = s + 1;
      tri(c, e, s, (H[e] - H[c]) / sx, (H[s] - H[c]) / sz);
      tri(se, e, s, (H[se] - H[s]) / sx, (H[se] - H[e]) / sz);
    }
    if (it === 0) { firstBad = bad; firstWorst = worst; }
    if (bad === stuck) break;
    for (let v = 0; v < n; v++) if (cnt[v]) H[v] += corr[v] / cnt[v];
  }
  let moved = 0, maxDelta = 0, sumDelta = 0;
  for (let v = 0; v < n; v++) {
    const d = H[v] - H0[v];
    if (Math.abs(d) > 1e-4) { moved++; sumDelta += Math.abs(d); maxDelta = Math.max(maxDelta, Math.abs(d)); positions.setY(v, H[v]); }
  }
  const deg = g => +(Math.atan(g) * 180 / Math.PI).toFixed(1);
  return { maxDeg: deg(maxG), iterations: it, trisBefore: firstBad, maxDegBefore: deg(firstWorst), trisAfter: bad, maxDegAfter: deg(worst), unfixable: stuck, carvedSkipped: carved,
    movedVerts: moved, maxDeltaM: +maxDelta.toFixed(3), meanDeltaM: moved ? +(sumDelta / moved).toFixed(3) : 0,
    pinnedVerts: pinned.reduce((a, b) => a + (b ? 1 : 0), 0), ms: t0 ? Math.round(performance.now() - t0) : null };
}
