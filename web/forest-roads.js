// City roads as real geometry (asphalt + dashed centre line + curbs).
//
// The roads used to exist only as paint inside the stitched ground artwork
// (hawkins_world.png stretched over the whole map): a flat dark band with a
// thin orange stripe, hard edges, no depth. This module builds the road
// network from the same 4 m road tiles in world3d.json, as separate meshes
// sitting just above the (flat) terrain, so the forest ground is untouched.
//
//   asphalt: one merged mesh, 4 m quads at y=+0.02, canvas asphalt texture
//   centre:  dashed yellow line, direction per tile from its road neighbours
//   curbs:   low concrete boxes on road edges that border non-road tiles
import * as THREE from './vendor/three.module.min.js';

const TILE = 4;
const ROAD_Y = 0.02;
const CURB_H = 0.12;
const CURB_W = 0.18;

function asphaltTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#33363b';
  g.fillRect(0, 0, 256, 256);
  // speckle + a few faint cracks so the surface is not a flat slab
  for (let i = 0; i < 5200; i++) {
    const v = 34 + Math.random() * 42;
    g.fillStyle = `rgba(${v | 0},${(v + 2) | 0},${(v + 6) | 0},${0.25 + Math.random() * 0.5})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 1.6, 1 + Math.random() * 1.6);
  }
  g.strokeStyle = 'rgba(0,0,0,0.28)';
  g.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    g.beginPath();
    let x = Math.random() * 256, y = Math.random() * 256;
    g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (Math.random() - 0.5) * 60; y += (Math.random() - 0.5) * 60; g.lineTo(x, y); }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Push a quad (two triangles) into position/uv/index arrays.
// Winding is counter-clockwise seen from the face's outward side, so the
// top faces point +Y and the curb outer faces point away from the road.
// (The first version wound them clockwise: every face pointed down/inward
// and was backface-culled, so the roads were invisible in-game.)
function quad(pos, uv, idx, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, u0, v0, u1, v1) {
  const base = pos.length / 3;
  pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
  uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
  idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
}

export function buildRoads(scene, data) {
  const minX = -data.worldW / 2;
  const minZ = -data.worldD / 2;
  const tiles = new Map();
  for (const r of data.roads || []) {
    const tx = Math.round(r.x / TILE), tz = Math.round(r.y / TILE);
    tiles.set(tx + ',' + tz, { tx, tz });
  }
  const has = (tx, tz) => tiles.has(tx + ',' + tz);
  const group = new THREE.Group();
  group.name = 'city roads';

  // ---- asphalt ----
  const aPos = [], aUv = [], aIdx = [];
  for (const { tx, tz } of tiles.values()) {
    const x0 = minX + tx * TILE, x1 = x0 + TILE;
    const z0 = minZ + tz * TILE, z1 = z0 + TILE;
    quad(aPos, aUv, aIdx,
      x0, ROAD_Y, z0, x1, ROAD_Y, z0, x1, ROAD_Y, z1, x0, ROAD_Y, z1,
      0, 0, 1, 1);
  }
  const aGeo = new THREE.BufferGeometry();
  aGeo.setAttribute('position', new THREE.Float32BufferAttribute(aPos, 3));
  aGeo.setAttribute('uv', new THREE.Float32BufferAttribute(aUv, 2));
  aGeo.setIndex(aIdx);
  aGeo.computeVertexNormals();
  const asphalt = new THREE.Mesh(aGeo, new THREE.MeshStandardMaterial({
    map: asphaltTexture(), roughness: 0.94, metalness: 0, side: THREE.DoubleSide,
  }));
  asphalt.receiveShadow = true;
  group.add(asphalt);

  // ---- dashed centre line ----
  // Roads here are 3 tiles (12 m) wide, so the naive "continues in exactly
  // one axis" test skips almost every tile (a middle-row tile has road
  // neighbours on all four sides). A dash goes on a road's centreline:
  //   - the road runs along this axis, and the tile is the middle row
  //     (road on both sides across, or a single-row road), and
  //   - no real cross street cuts through here. A cross street is a road
  //     passing through to BOTH sides, 3 tiles out (a mere T-junction only
  //     reaches one side, and mere road width only reaches 1 tile, so the
  //     centre line correctly continues through T-junctions).
  const cPos = [], cUv = [], cIdx = [];
  const HALF_W = 0.07; // half width of the painted line
  for (const { tx, tz } of tiles.values()) {
    const w = has(tx - 1, tz), e = has(tx + 1, tz);
    const n = has(tx, tz - 1), s = has(tx, tz + 1);
    const crossNS = has(tx, tz - 3) && has(tx, tz + 3);
    const crossEW = has(tx - 3, tz) && has(tx + 3, tz);
    const ewCenter = (w || e) && ((n && s) || (!n && !s)) && !crossNS;
    const nsCenter = (n || s) && ((w && e) || (!w && !e)) && !crossEW;
    if (ewCenter === nsCenter) continue; // intersection or edge row
    const cx = minX + tx * TILE + TILE / 2;
    const cz = minZ + tz * TILE + TILE / 2;
    const y = ROAD_Y + 0.008;
    if (ewCenter) {
      // dash along X, centred in the tile, 2.2 m long with a gap each tile
      quad(cPos, cUv, cIdx,
        cx - 1.1, y, cz - HALF_W, cx + 1.1, y, cz - HALF_W, cx + 1.1, y, cz + HALF_W, cx - 1.1, y, cz + HALF_W,
        0, 0, 1, 1);
    } else {
      quad(cPos, cUv, cIdx,
        cx - HALF_W, y, cz - 1.1, cx + HALF_W, y, cz - 1.1, cx + HALF_W, y, cz + 1.1, cx - HALF_W, y, cz + 1.1,
        0, 0, 1, 1);
    }
  }
  const cGeo = new THREE.BufferGeometry();
  cGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
  cGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cUv, 2));
  cGeo.setIndex(cIdx);
  cGeo.computeVertexNormals();
  const centre = new THREE.Mesh(cGeo, new THREE.MeshStandardMaterial({
    color: 0xd8a13a, roughness: 0.8, metalness: 0, side: THREE.DoubleSide,
  }));
  centre.receiveShadow = true;
  group.add(centre);

  // ---- curbs ----
  // A curb where a road tile meets a non-road tile: a low concrete box
  // hugging the road edge, so the asphalt reads as a raised carriageway.
  // Each curb is a top face plus its outer vertical face (the side facing
  // the non-road tile); the inner side is hidden inside the asphalt.
  const kPos = [], kUv = [], kIdx = [];
  function curbQuad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
    const base = kPos.length / 3;
    kPos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    kUv.push(0, 0, 1, 0, 1, 1, 0, 1);
    kIdx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  for (const { tx, tz } of tiles.values()) {
    const x0 = minX + tx * TILE, x1 = x0 + TILE;
    const z0 = minZ + tz * TILE, z1 = z0 + TILE;
    const y1 = CURB_H;
    if (!has(tx, tz - 1)) { // north edge, outer face looks -Z
      curbQuad(x0, y1, z0, x1, y1, z0, x1, y1, z0 + CURB_W, x0, y1, z0 + CURB_W);
      curbQuad(x0, 0, z0, x1, 0, z0, x1, y1, z0, x0, y1, z0);
    }
    if (!has(tx, tz + 1)) { // south edge, outer face looks +Z
      curbQuad(x0, y1, z1 - CURB_W, x1, y1, z1 - CURB_W, x1, y1, z1, x0, y1, z1);
      curbQuad(x1, 0, z1, x0, 0, z1, x0, y1, z1, x1, y1, z1);
    }
    if (!has(tx - 1, tz)) { // west edge, outer face looks -X
      curbQuad(x0, y1, z0, x0, y1, z1, x0 + CURB_W, y1, z1, x0 + CURB_W, y1, z0);
      curbQuad(x0, 0, z1, x0, 0, z0, x0, y1, z0, x0, y1, z1);
    }
    if (!has(tx + 1, tz)) { // east edge, outer face looks +X
      curbQuad(x1 - CURB_W, y1, z0, x1 - CURB_W, y1, z1, x1, y1, z1, x1, y1, z0);
      curbQuad(x1, 0, z0, x1, 0, z1, x1, y1, z1, x1, y1, z0);
    }
  }
  const kGeo = new THREE.BufferGeometry();
  kGeo.setAttribute('position', new THREE.Float32BufferAttribute(kPos, 3));
  kGeo.setAttribute('uv', new THREE.Float32BufferAttribute(kUv, 2));
  kGeo.setIndex(kIdx);
  kGeo.computeVertexNormals();
  const curbs = new THREE.Mesh(kGeo, new THREE.MeshStandardMaterial({
    color: 0x9d9d94, roughness: 0.9, metalness: 0, side: THREE.DoubleSide,
  }));
  curbs.castShadow = true;
  curbs.receiveShadow = true;
  group.add(curbs);

  scene.add(group);
  return group;
}
