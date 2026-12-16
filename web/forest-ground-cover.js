import * as THREE from './vendor/three.module.min.js';

const CHUNK_SIZE = 12;
const UPDATE_DISTANCE = 4;
const TAU = Math.PI * 2;
const PALETTES = [
  ['#263a24', '#4b6542', '#65784c'],
  ['#2d3f23', '#56683a', '#77794c'],
  ['#273e22', '#4b6d3b', '#718c4f'],
].map(colors => colors.map(color => new THREE.Color(color)));

function cellVariation(x, z, channel) {
  let hash = Math.imul(x, 0x73832dd1) ^ Math.imul(z, 0x4e275db7) ^ Math.imul(channel, 0x2d8b5419);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  return ((hash ^ (hash >>> 13)) >>> 0) / 0x100000000;
}

function plantGeometry(species, coarse, distant) {
  const positions = [];
  const colors = [];
  const indices = [];
  const palette = PALETTES[species];
  const tone = new THREE.Color();

  function vertex(x, y, z, amount, brightness = 1) {
    positions.push(x, y, z);
    tone.lerpColors(palette[0], palette[1], THREE.MathUtils.smoothstep(amount, 0, 0.6));
    tone.lerp(palette[2], THREE.MathUtils.smoothstep(amount, 0.55, 1) * 0.65);
    colors.push(tone.r * brightness, tone.g * brightness, tone.b * brightness);
  }

  // A tapering ribbon follows the stem and twists slightly along its length.
  function ribbon(point, widthAt, brightness, segments) {
    const first = positions.length / 3;
    for (let i = 0; i < segments; i++) {
      const t = i / segments;
      const [x, y, z, twist] = point(t);
      const width = widthAt(t);
      const dx = Math.sin(twist) * width;
      const dz = -Math.cos(twist) * width;
      vertex(x - dx, y + width * 0.2, z - dz, t, brightness * 0.86);
      vertex(x + dx, y - width * 0.2, z + dz, t, brightness);
      const left = first + i * 2;
      if (i + 1 < segments) indices.push(left, left + 1, left + 2, left + 1, left + 3, left + 2);
      else indices.push(left, left + 1, left + 2);
    }
    const [x, y, z] = point(1);
    vertex(x, y, z, 1, brightness);
  }

  if (species < 2) {
    const fine = species === 0;
    const blades = coarse ? 6 : 8;
    // Roots fan out at different angles and heights within each tuft.
    for (let blade = 0; blade < blades; blade += distant ? 2 : 1) {
      const roll = channel => cellVariation(blade, species + 23, channel);
      const angle = (blade + roll(1) * 0.9) * TAU / blades;
      const rootAngle = roll(2) * TAU;
      const rootOffset = 0.018 + roll(3) * 0.13;
      const height = fine ? 0.16 + roll(4) * 0.31 : 0.085 + roll(4) * 0.27;
      const reach = fine ? 0.12 + roll(5) * 0.26 : 0.21 + roll(5) * 0.27;
      const width = fine ? 0.005 + roll(6) * 0.009 : 0.010 + roll(6) * 0.015;
      const drop = fine ? 1.1 + roll(7) * 0.44 : 1.37 + roll(7) * 0.40;
      const twist = (roll(8) - 0.5) * 1.4;
      const ox = Math.cos(rootAngle) * rootOffset;
      const oz = Math.sin(rootAngle) * rootOffset;
      ribbon(t => {
        const bend = angle + twist * t * 0.38;
        const length = reach * t * (0.08 + 0.92 * t);
        return [ox + Math.cos(bend) * length, height * t * (2.12 - drop * t),
          oz + Math.sin(bend) * length, angle + twist * t];
      }, t => width * (0.37 + Math.sin(t * 2.6) * 0.71), 0.74 + roll(9) * 0.39,
      distant ? 2 : coarse ? 3 : 4);
    }
  } else {
    const fronds = coarse ? 3 : 5;
    for (let frond = 0; frond < fronds; frond += distant && !coarse ? 2 : 1) {
      const roll = channel => cellVariation(frond, 51, channel);
      const angle = (frond + roll(1) * 0.7) * TAU / fronds;
      const spread = 0.34 + roll(2) * 0.28;
      const height = 0.21 + roll(3) * 0.30;
      const bend = (roll(4) - 0.5) * 0.55;
      const spine = t => {
        const heading = angle + bend * t;
        const reach = spread * t * (0.25 + 0.75 * t);
        return [Math.cos(heading) * reach, height * Math.sin(t * 2.23), Math.sin(heading) * reach, heading];
      };
      ribbon(spine, t => 0.008 * (1 - t) + 0.001, 0.8, distant ? 3 : 5);
      const pairs = distant ? 3 : coarse ? 5 : 7;
      for (let pair = 0; pair < pairs; pair++) {
        for (const side of [-1, 1]) {
          const progress = 0.27 + (pair + (side > 0 ? 0.22 : 0)) / pairs * 0.66;
          const [x, y, z, heading] = spine(progress);
          const length = (0.1 + roll(5) * 0.08) * Math.sin(Math.PI * (progress * 0.88 + 0.12));
          const leafAngle = heading + side * (1.16 - progress * 0.49);
          const dx = Math.cos(leafAngle) * length;
          const dz = Math.sin(leafAngle) * length;
          const width = length * (0.20 + roll(6) * 0.07);
          const wx = Math.sin(leafAngle) * width;
          const wz = -Math.cos(leafAngle) * width;
          const start = positions.length / 3;
          const light = 0.74 + progress * 0.26;
          vertex(x, y, z, progress * 0.82, light);
          vertex(x + dx * 0.43 + wx, y - 0.004, z + dz * 0.43 + wz, progress + 0.16, light * 0.84);
          vertex(x + dx, y - length * 0.15, z + dz, progress + 0.28, light);
          vertex(x + dx * 0.49 - wx, y + 0.002, z + dz * 0.49 - wz, progress + 0.11, light * 0.94);
          if (distant || coarse) {
            indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
          } else {
            vertex(x + dx * 0.41, y + length * 0.12, z + dz * 0.41, progress + 0.21, light * 1.12);
            indices.push(start, start + 1, start + 4, start + 1, start + 2, start + 4,
              start + 2, start + 3, start + 4, start + 3, start, start + 4);
          }
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  const normal = new THREE.Vector3();
  for (let i = 0; i < normals.count; i++) {
    normal.fromBufferAttribute(normals, i);
    if (normal.y < 0) normal.negate();
    normal.y += 0.42;
    normal.normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  geometry.computeBoundingSphere();
  return geometry;
}

export function createForestGroundCover({ sampleCover, surfaceY = () => 0, minX, maxX, minZ, maxZ, coarse = false }) {
  const radius = coarse ? 34 : 42;
  const subdivisions = coarse ? 24 : 36;
  const spacing = CHUNK_SIZE / subdivisions;
  const detailDistance = coarse ? 13 : 17;
  const plants = PALETTES.map((_, species) => ({
    near: plantGeometry(species, coarse, false),
    far: plantGeometry(species, coarse, true),
  }));
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true });
  const fade = new THREE.Vector2(radius - 13, radius - UPDATE_DISTANCE);
  material.onBeforeCompile = shader => {
    shader.uniforms.coverFade = { value: fade };
    shader.vertexShader = 'uniform vec2 coverFade;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec2 coverRoot = (modelMatrix * instanceMatrix[3]).xz;
      transformed *= 1.0 - smoothstep(coverFade.x, coverFade.y, distance(cameraPosition.xz, coverRoot));
    `);
    // Thin leaves still pick up the sky's light when seen from underneath.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `
      #include <normal_fragment_begin>
      normal = normalize(vNormal);
      if (!gl_FrontFacing) diffuseColor.rgb *= 0.88;
    `);
  };

  const group = new THREE.Group();
  group.name = 'Forest ground cover';
  const chunks = new Map();
  const transform = new THREE.Object3D();
  const tone = new THREE.Color();
  let lastX = Infinity;
  let lastZ = Infinity;

  function scatterChunk(cx, cz) {
    const roots = plants.map(() => []);
    for (let j = 0; j < subdivisions; j++) {
      for (let i = 0; i < subdivisions; i++) {
        const gx = cx * subdivisions + i;
        const gz = cz * subdivisions + j;
        const x = (gx + cellVariation(gx, gz, 1)) * spacing;
        const z = (gz + cellVariation(gx, gz, 2)) * spacing;
        if (x < minX || x >= maxX || z < minZ || z >= maxZ) continue;
        const cover = sampleCover(x, z);
        if (cover <= 0) continue;

        const patch = 0.5 + 0.31 * Math.sin(x * 0.32 + Math.sin(z * 0.24)) * Math.cos(z * 0.39)
          + 0.19 * Math.sin(x * 0.81 + z * 0.52);
        if (cellVariation(gx, gz, 3) >= cover * (0.26 + 0.72 * THREE.MathUtils.smoothstep(patch, 0.12, 0.76))) continue;
        const mix = Math.sin(z * 0.22 + Math.cos(x * 0.32)) * 0.35 + cellVariation(gx, gz, 4);
        const species = mix < 0.58 ? 0 : 1;
        const scale = 0.45 + cellVariation(gx, gz, 5) * 0.68 + patch * 0.24;
        const rotation = cellVariation(gx, gz, 6) * TAU;
        const light = 0.61 + cellVariation(gx, gz, 7) * 0.38;
        roots[species].push(x, z, scale, rotation, light, 0.58 + cellVariation(gx, gz, 8) * 0.75);

        const fernPatch = THREE.MathUtils.smoothstep(Math.cos(x * 0.42 - z * 0.18) * Math.sin(z * 0.41), 0.08, 0.7);
        if (cellVariation(gx, gz, 9) < (coarse ? 0.13 : 0.105) * (0.04 + fernPatch * 0.96)) {
          roots[2].push(x, z, 0.47 + cellVariation(gx, gz, 10) * 0.69, rotation + 0.8, light, 0.8 + patch * 0.38);
        }
      }
    }
    return roots.map((batch, species) => {
      if (!batch.length) return null;
      const mesh = new THREE.InstancedMesh(plants[species].near, material, batch.length / 6);
      mesh.receiveShadow = true;
      for (let i = 0, offset = 0; i < mesh.count; i++, offset += 6) {
        const x = batch[offset];
        const z = batch[offset + 1];
        const scale = batch[offset + 2];
        const light = batch[offset + 4];
        const spread = batch[offset + 5];
        transform.position.set(x, surfaceY(x, z) + 0.009, z);
        transform.rotation.y = batch[offset + 3];
        transform.scale.set(scale * spread, scale * (1.35 - spread * 0.35), scale);
        transform.updateMatrix();
        mesh.setMatrixAt(i, transform.matrix);
        tone.setRGB(light * (0.87 + spread * 0.16), light, light * (0.89 + spread * 0.04));
        mesh.setColorAt(i, tone);
      }
      mesh.computeBoundingSphere();
      group.add(mesh);
      return mesh;
    });
  }

  function removeChunk(chunk) {
    for (const mesh of chunk) {
      if (!mesh) continue;
      group.remove(mesh);
      mesh.dispose();
    }
  }

  function update(x, z) {
    if ((x - lastX) ** 2 + (z - lastZ) ** 2 < UPDATE_DISTANCE ** 2) return;
    lastX = x;
    lastZ = z;
    const wanted = new Set();

    for (let cz = Math.floor(Math.max(minZ, z - radius) / CHUNK_SIZE);
      cz <= Math.floor(Math.min(maxZ, z + radius) / CHUNK_SIZE); cz++) {
      for (let cx = Math.floor(Math.max(minX, x - radius) / CHUNK_SIZE);
        cx <= Math.floor(Math.min(maxX, x + radius) / CHUNK_SIZE); cx++) {
        const chunkX = cx * CHUNK_SIZE;
        const chunkZ = cz * CHUNK_SIZE;
        const dx = x - Math.min(Math.max(x, chunkX), chunkX + CHUNK_SIZE);
        const dz = z - Math.min(Math.max(z, chunkZ), chunkZ + CHUNK_SIZE);
        const distanceSquared = dx * dx + dz * dz;
        if (distanceSquared > radius * radius) continue;

        const key = `${cx},${cz}`;
        wanted.add(key);
        if (!chunks.has(key)) chunks.set(key, scatterChunk(cx, cz));
        const detail = distanceSquared < detailDistance * detailDistance ? 'near' : 'far';
        chunks.get(key).forEach((mesh, species) => {
          if (mesh) mesh.geometry = plants[species][detail];
        });
      }
    }

    for (const [key, chunk] of chunks) {
      if (wanted.has(key)) continue;
      removeChunk(chunk);
      chunks.delete(key);
    }
  }

  return {
    group,
    update,
    dispose() {
      for (const chunk of chunks.values()) removeChunk(chunk);
      chunks.clear();
      for (const { near, far } of plants) {
        near.dispose();
        far.dispose();
      }
      material.dispose();
    },
  };
}

// R16 (brief_r16 #4, tufts read as black sticks / nails stuck in the lawn): the R12 tuft blades are 5-24 mm wide and
// coloured from the dark woodland palette (#263a24 base), so at 640-1280 px they are sub-pixel dark needles. R16 blades:
// ~2.5x wider with a soft taper, longer arching reach that droops at the tip, base tone matched to the olive lawn and a
// bright yellow-green tip (light caught on the bent blade). Same ribbon builder, same blade count / segments as R12 on
// the phone (no extra triangles there), 8 blades on desktop.
const PALETTES16 = [
  ['#4a5a2c', '#6c7c3a', '#a3b25a'],
  ['#525c2c', '#76803e', '#b0b062'],
].map(colors => colors.map(color => new THREE.Color(color)));
function plantGeometry16(species, coarse) {
  const positions = [], colors = [], indices = [];
  const palette = PALETTES16[species], tone = new THREE.Color();
  const vertex = (x, y, z, amount, brightness = 1) => {
    positions.push(x, y, z);
    tone.lerpColors(palette[0], palette[1], THREE.MathUtils.smoothstep(amount, 0, 0.55));
    tone.lerp(palette[2], THREE.MathUtils.smoothstep(amount, 0.5, 1) * 0.85);
    colors.push(tone.r * brightness, tone.g * brightness, tone.b * brightness);
  };
  const fine = species === 0, blades = coarse ? 6 : 8, segments = 3;
  for (let blade = 0; blade < blades; blade++) {
    const roll = channel => cellVariation(blade, species + 23, channel + 100);
    const angle = (blade + roll(1) * 0.9) * TAU / blades;
    const rootAngle = roll(2) * TAU, rootOffset = 0.015 + roll(3) * 0.09;
    const height = fine ? 0.17 + roll(4) * 0.26 : 0.11 + roll(4) * 0.22;
    const reach = fine ? 0.15 + roll(5) * 0.22 : 0.22 + roll(5) * 0.22;
    const width = fine ? 0.016 + roll(6) * 0.012 : 0.024 + roll(6) * 0.018;
    const drop = fine ? 1.30 + roll(7) * 0.40 : 1.50 + roll(7) * 0.35;   // > 1: the tip arches over and hangs
    const twist = (roll(8) - 0.5) * 1.2;
    const ox = Math.cos(rootAngle) * rootOffset, oz = Math.sin(rootAngle) * rootOffset;
    const bright = 0.86 + roll(9) * 0.28;
    const first = positions.length / 3;
    for (let i = 0; i < segments; i++) {
      const t = i / segments, bend = angle + twist * t * 0.38, len = reach * t * (0.12 + 0.88 * t);
      const x = ox + Math.cos(bend) * len, y = height * t * (2.12 - drop * t), z = oz + Math.sin(bend) * len, tw = angle + twist * t;
      const w = width * (1.0 - 0.55 * t * t);
      const dx = Math.sin(tw) * w, dz = -Math.cos(tw) * w;
      vertex(x - dx, y + w * 0.15, z - dz, t, bright * 0.90);
      vertex(x + dx, y - w * 0.15, z + dz, t, bright);
      const left = first + i * 2;
      if (i + 1 < segments) indices.push(left, left + 1, left + 2, left + 1, left + 3, left + 2);
      else indices.push(left, left + 1, left + 2);
    }
    const bend = angle + twist * 0.38;
    vertex(ox + Math.cos(bend) * reach, height * (2.12 - drop), oz + Math.sin(bend) * reach, 1, bright * 1.05);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// R17 (brief_r17 #2, near lawn still sparse single pins): 12-blade clump tufts (phone 9, same 1.5x ratio as 8 -> 12) with
// a wider root footprint so a tuft covers ground as a clump, and ~30 % straw blades mixed in (dead November grass inside
// the living clump). Same ribbon / segment builder as R16.
const PALETTE17_STRAW = ['#6e6236', '#94834c', '#c0ad72'].map(color => new THREE.Color(color));
function plantGeometry17(species, coarse) {
  const positions = [], colors = [], indices = [];
  const tone = new THREE.Color();
  const fine = species === 0, blades = coarse ? 9 : 12, segments = 3;
  for (let blade = 0; blade < blades; blade++) {
    const roll = channel => cellVariation(blade, species + 57, channel + 140);
    const straw = roll(10) < (fine ? 0.25 : 0.33);
    const palette = straw ? PALETTE17_STRAW : PALETTES16[species];
    const vertex = (x, y, z, amount, brightness = 1) => {
      positions.push(x, y, z);
      tone.lerpColors(palette[0], palette[1], THREE.MathUtils.smoothstep(amount, 0, 0.55));
      tone.lerp(palette[2], THREE.MathUtils.smoothstep(amount, 0.5, 1) * 0.85);
      colors.push(tone.r * brightness, tone.g * brightness, tone.b * brightness);
    };
    const angle = (blade + roll(1) * 0.9) * TAU / blades;
    const rootAngle = roll(2) * TAU, rootOffset = 0.02 + roll(3) * 0.14;   // wider clump footprint
    const height = (fine ? 0.15 + roll(4) * 0.24 : 0.10 + roll(4) * 0.20) * (straw ? 0.8 : 1.0);
    const reach = fine ? 0.16 + roll(5) * 0.22 : 0.20 + roll(5) * 0.24;
    const width = fine ? 0.015 + roll(6) * 0.011 : 0.022 + roll(6) * 0.016;
    const drop = straw ? 1.65 + roll(7) * 0.30 : fine ? 1.30 + roll(7) * 0.40 : 1.50 + roll(7) * 0.35;
    const twist = (roll(8) - 0.5) * 1.2;
    const ox = Math.cos(rootAngle) * rootOffset, oz = Math.sin(rootAngle) * rootOffset;
    const bright = 0.86 + roll(9) * 0.28;
    const first = positions.length / 3;
    for (let i = 0; i < segments; i++) {
      const t = i / segments, bend = angle + twist * t * 0.38, len = reach * t * (0.12 + 0.88 * t);
      const x = ox + Math.cos(bend) * len, y = height * t * (2.12 - drop * t), z = oz + Math.sin(bend) * len, tw = angle + twist * t;
      const w = width * (1.0 - 0.55 * t * t);
      const dx = Math.sin(tw) * w, dz = -Math.cos(tw) * w;
      vertex(x - dx, y + w * 0.15, z - dz, t, bright * 0.90);
      vertex(x + dx, y - w * 0.15, z + dz, t, bright);
      const left = first + i * 2;
      if (i + 1 < segments) indices.push(left, left + 1, left + 2, left + 1, left + 3, left + 2);
      else indices.push(left, left + 1, left + 2);
    }
    const bend = angle + twist * 0.38;
    vertex(ox + Math.cos(bend) * reach, height * (2.12 - drop), oz + Math.sin(bend) * reach, 1, bright * 1.05);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// R11: instanced grass tufts on the town lawns. One ring around the camera on a fixed world grid (tufts never move;
// they grow / fade at the ring edge), two InstancedMesh = 2 draw calls, no shadow casting. lawnAt(x, z) is the
// hawkins-map lawn mask (no forest, roads, drives, walks, lots, sidewalks, buildings, tree trunks, props).
// R15 (brief_r15 #2, opts.r15 = { U, T, on(), trees(), buildings() } from game.js): denser / wider near ring with
// clumped heights and olive / straw dry patches, wind sway in the vertex stage, plus two more InstancedMeshes on the
// same ring - fallen-leaf litter (dense under the street trees, sparse elsewhere) and low foundation shrubs along the
// house walls - so +2 draw calls. r15 off (?r15=0 / hkR15(0)) = the R12 ring and colours exactly (same grid, same
// hashes; litter / shrubs count 0, wind term x 0). Phone: smaller ring, coarser spacing, fewer shrubs.
// R16: opts.r16 = { U, on() } (game.js): R16 blades + clumped placement while R15 and R16 are both on; off = R15b ring.
// R17: opts.r17 = { U, on() }: 12-blade straw-mixed clumps, finer grid with a dense inner zone (outer zone keeps the R16
// density), straw tufts between the clumps. Phone: same ratios (spacing x0.705, inner radius x0.42, blades x1.5).
export function createLawnTufts({ lawnAt, surfaceY = () => 0, coarse = false, r15 = null, r16 = null, r17 = null } = {}) {
  // R12: denser (spacing 0.8 -> 0.58, phone 0.95 -> 0.72, higher keep rate), shorter, 6-blade tufts on desktop too
  const P14 = { radius: coarse ? 14 : 20, spacing: coarse ? 0.72 : 0.58 };
  const P15 = { radius: coarse ? 16 : 24, spacing: coarse ? 0.60 : 0.44, litter: coarse ? 0.60 : 0.42, shrub: coarse ? 1.5 : 1.1 };
  const P17 = { radius: P15.radius, spacing: coarse ? 0.42 : 0.31, inner: coarse ? 7 : 10 };   // R17
  const DENS17_OUT = (P17.spacing / P15.spacing) ** 2;   // R17: outer zone per-cell keep scale = R16 tufts / m2
  let { radius, spacing } = P14;
  const moveStep = 2.5;
  const geos = [plantGeometry(0, true, false), plantGeometry(1, true, false)];
  const tris15 = geos.map(g => g.index.count / 3);
  const geos16 = r16 ? [plantGeometry16(0, coarse), plantGeometry16(1, coarse)] : null;
  const tris16 = geos16 ? geos16.map(g => g.index.count / 3) : tris15;
  const geos17 = r17 && geos16 ? [plantGeometry17(0, coarse), plantGeometry17(1, coarse)] : null;
  const tris17 = geos17 ? geos17.map(g => g.index.count / 3) : tris16;
  let tris = tris15;
  const U16 = r16 ? r16.U : { value: 0 };
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true });
  const fade = new THREE.Vector2(radius - 6, radius - 0.5);
  const U15 = r15 ? r15.U : { value: 0 }, T15 = r15 ? r15.T : { value: 0 };
  const ringFade = (m, key, wind) => {
    m.onBeforeCompile = shader => {
      shader.uniforms.lawnFade = { value: fade };
      shader.uniforms.hkR15 = U15; shader.uniforms.hkR15Time = T15; shader.uniforms.hkR16 = U16;
      shader.fragmentShader = 'uniform float hkR16;\nuniform float hkR15;\n' + shader.fragmentShader;
      shader.vertexShader = 'uniform vec2 lawnFade;\nuniform float hkR15;\nuniform float hkR15Time;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec2 lawnRoot = (modelMatrix * instanceMatrix[3]).xz;
        ${wind ? `{
          // R15 wind: gusting sway, bigger at the blade tips (position.y is the blade height)
          float r15Ph = hkR15Time * 2.1 + lawnRoot.x * 0.7 + lawnRoot.y * 0.5;
          float r15G = 0.6 + 0.4 * sin(hkR15Time * 0.37 + lawnRoot.x * 0.05);
          float r15Tip = position.y * position.y;
          transformed.x += hkR15 * (sin(r15Ph) * 0.09 + sin(r15Ph * 2.7) * 0.03) * r15G * r15Tip;
          transformed.z += hkR15 * sin(r15Ph * 0.8 + 1.3) * 0.05 * r15G * r15Tip;
        }` : ''}
        transformed *= 1.0 - smoothstep(lawnFade.x, lawnFade.y, distance(cameraPosition.xz, lawnRoot));
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `
        #include <normal_fragment_begin>
        normal = normalize(vNormal);
        // R12: blades took the light of a vertical card (black spikes against the lawn); bend toward world up so a
        // tuft is lit like the ground it grows from
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), ${wind ? 'mix(0.65, 0.82, hkR16 * hkR15)' : '0.65'}));   // R16: tufts lit like the lawn they grow from
        if (!gl_FrontFacing) diffuseColor.rgb *= 0.94;
      `);
    };
    m.customProgramCacheKey = () => key;
  };
  ringFade(material, 'lawn-tufts-r12|r15w|r16', true);
  const cap14 = Math.ceil(Math.PI * P14.radius * P14.radius / (P14.spacing * P14.spacing) * 0.80);
  const cap15 = r15 ? Math.ceil(Math.PI * P15.radius * P15.radius / (P15.spacing * P15.spacing) * 0.80) : 0;
  const cap17 = geos17 ? Math.ceil(Math.PI * P17.radius * P17.radius / (P17.spacing * P17.spacing) * 0.80) : 0;
  const cap = Math.max(cap14, cap15, cap17);
  const group = new THREE.Group();
  group.name = 'Lawn tufts';
  const mkInst = (g, mat, n, name) => {
    const m = new THREE.InstancedMesh(g, mat, n);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false; m.name = name;
    group.add(m);
    return m;
  };
  const meshes = geos.map((g, k) => mkInst(g, material, cap, 'lawn tufts ' + k));
  // ---- R15 litter + shrubs
  let litter = null, shrubs = null, litterCap = 0, shrubCap = 0;
  if (r15) {
    // a leaf: elongated rhombus lying flat (+y up), 1 x 0.55 units
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0, 0.02, -0.27, 0.5, 0, 0, 0, 0.02, 0.27], 3));
    lg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    lg.setAttribute('color', new THREE.Float32BufferAttribute([0.8, 0.8, 0.8, 1, 1, 1, 0.9, 0.9, 0.9, 1, 1, 1], 3));
    lg.setIndex([0, 1, 2, 0, 2, 3]);
    const lm = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true });
    ringFade(lm, 'lawn-litter-r15', false);
    litterCap = Math.ceil(Math.PI * P15.radius * P15.radius / (P15.litter * P15.litter) * 0.6);
    litter = mkInst(lg, lm, litterCap, 'lawn litter r15');
    // a shrub: jittered icosphere, flat-ish bottom, darker / cooler underneath (vertex colour)
    const sg = new THREE.IcosahedronGeometry(1, coarse ? 1 : 2);
    const sp = sg.attributes.position, col = [], nrm = [];
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
      nrm.push(x, y * 0.8 + 0.2, z);   // smooth (sphere) normals, tilted up: the bush reads as a soft mass, not facets
      const j = 0.82 + 0.36 * cellVariation(Math.round(x * 50), Math.round(y * 50) * 131 + Math.round(z * 50), 31);
      sp.setXYZ(i, x * j, Math.max(y * j, -0.25) * 0.78 + 0.2, z * j);
      const k = THREE.MathUtils.smoothstep(y, -0.6, 0.9);
      col.push(0.45 + 0.6 * k, 0.5 + 0.55 * k, 0.5 + 0.45 * k);
    }
    sg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    sg.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    sg.normalizeNormals();
    const sm = new THREE.MeshLambertMaterial({ vertexColors: true });
    ringFade(sm, 'lawn-shrub-r15', false);
    shrubCap = Math.ceil(Math.PI * P15.radius * P15.radius / (P15.shrub * P15.shrub) * 0.35);
    shrubs = mkInst(sg, sm, shrubCap, 'lawn shrubs r15');
  }
  // lazy 8 m buckets of the street trees / 16 m buckets of the building boxes (game.js lists fill after this ring is built)
  const grids = { trees: null, tn: -1, bld: null, bn: -1 };
  const bucket = (list, size, key) => {
    const g = new Map();
    for (const o of list) {
      const x0 = Math.floor((o.minX ?? o.x - 0.1) / size), x1 = Math.floor((o.maxX ?? o.x + 0.1) / size);
      const z0 = Math.floor((o.minZ ?? o.z - 0.1) / size), z1 = Math.floor((o.maxZ ?? o.z + 0.1) / size);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const k = gx * 73856 + gz; let a = g.get(k); if (!a) g.set(k, a = []); a.push(o); }
    }
    return g;
  };
  const treeDist = (x, z) => {
    if (!grids.trees) return Infinity;
    let best = Infinity;
    const gx = Math.floor(x / 8), gz = Math.floor(z / 8);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of grids.trees.get((gx + i) * 73856 + gz + j) || []) best = Math.min(best, Math.hypot(t.x - x, t.z - z));
    return best;
  };
  const wallDist = (x, z) => {
    if (!grids.bld) return Infinity;
    let best = Infinity;
    for (const b of grids.bld.get(Math.floor(x / 16) * 73856 + Math.floor(z / 16)) || []) {
      const dx = Math.max(b.minX - x, 0, x - b.maxX), dz = Math.max(b.minZ - z, 0, z - b.maxZ);
      best = Math.min(best, Math.hypot(dx, dz));
    }
    return best;
  };
  const transform = new THREE.Object3D(), tone = new THREE.Color();
  let lastX = Infinity, lastZ = Infinity, lastOn = null;
  const stats = { instances: 0, tris: 0, trisPerTuft: tris, cap, radius, spacing, calls: 2, r15: 0, r16: 0, r17: 0, straw: 0, inner: 0, litter: 0, shrubs: 0 };
  let lastOn16 = null, lastOn17 = null;
  function update(x, z) {
    const on = !!(r15 && r15.on());
    if (r15 && on) {
      const tl = r15.trees ? r15.trees() : null, bl = r15.buildings ? r15.buildings() : null;
      if (tl && tl.length !== grids.tn) { grids.trees = bucket(tl, 8); grids.tn = tl.length; lastX = Infinity; }
      if (bl && bl.length !== grids.bn) { grids.bld = bucket(bl, 16); grids.bn = bl.length; lastX = Infinity; }
    }
    if (on !== lastOn) { lastOn = on; lastX = Infinity; ({ radius, spacing } = on ? P15 : P14); fade.set(radius - 6, radius - 0.5); }
    const on16 = !!(on && r16 && r16.on());
    if (on16 !== lastOn16) {
      lastOn16 = on16; lastX = Infinity; tris = on16 ? tris16 : tris15; stats.trisPerTuft = tris;
      meshes.forEach((m, k) => { m.geometry = on16 ? geos16[k] : geos[k]; });
    }
    const on17 = !!(on16 && geos17 && r17.on());
    if (on17 !== lastOn17) {
      lastOn17 = on17; lastX = Infinity;
      ({ radius, spacing } = on17 ? P17 : on ? P15 : P14); fade.set(radius - 6, radius - 0.5);
      tris = on17 ? tris17 : on16 ? tris16 : tris15; stats.trisPerTuft = tris;
      meshes.forEach((m, k) => { m.geometry = on17 ? geos17[k] : on16 ? geos16[k] : geos[k]; });
    }
    if ((x - lastX) ** 2 + (z - lastZ) ** 2 < moveStep * moveStep) return;
    lastX = x; lastZ = z;
    const n = [0, 0];
    let straw17 = 0, inner17 = 0;
    const g0 = Math.floor((x - radius) / spacing), g1 = Math.ceil((x + radius) / spacing);
    const h0 = Math.floor((z - radius) / spacing), h1 = Math.ceil((z + radius) / spacing);
    for (let gz = h0; gz <= h1; gz++) for (let gx = g0; gx <= g1; gx++) {
      const px = (gx + cellVariation(gx, gz, 11)) * spacing, pz = (gz + cellVariation(gx, gz, 12)) * spacing;
      if ((px - x) ** 2 + (pz - z) ** 2 > radius * radius) continue;
      const patch = 0.5 + 0.3 * Math.sin(px * 0.27 + Math.sin(pz * 0.19)) * Math.cos(pz * 0.33) + 0.2 * Math.sin(px * 0.71 + pz * 0.43);
      // R16: clumps instead of an even pin-cushion - a 1.5-4 m two-octave field gathers tufts into tussocks with open
      // mown lawn between them (about the same total count)
      const cl16 = on16 ? THREE.MathUtils.smoothstep(0.5 + 0.32 * Math.sin(px * 0.93 + Math.sin(pz * 0.71) * 1.9) * Math.cos(pz * 0.87 - px * 0.21)
        + 0.18 * Math.sin(px * 2.3 + pz * 1.7), 0.32, 0.82) : 0;
      // R17: inner zone (< inner m, 6 m blend) keeps more cells and fills between the tussocks; outer zone = R16 density
      const w17 = on17 ? 1 - THREE.MathUtils.smoothstep(Math.sqrt((px - x) ** 2 + (pz - z) ** 2), P17.inner, P17.inner + 6) : 0;
      const keep = on17 ? (0.10 + 0.88 * cl16) * DENS17_OUT * (1 - w17) + (0.30 + 0.68 * cl16) * w17
        : on16 ? 0.10 + 0.88 * cl16 : (on ? 0.62 : 0.40) + (on ? 0.33 : 0.45) * THREE.MathUtils.smoothstep(patch, 0.2, 0.8);
      let strawTuft = false;
      if (cellVariation(gx, gz, 13) >= keep) {
        // R17: a low straw tuft in some of the gaps (dead grass between the clumps, not bare mown carpet)
        if (!on17 || cellVariation(gx, gz, 21) >= (0.08 + 0.22 * w17) * (1 - cl16)) continue;
        strawTuft = true;
      }
      if (!lawnAt(px, pz)) continue;
      const k = cellVariation(gx, gz, 14) < 0.62 ? 0 : 1, m = meshes[k];
      if (n[k] >= cap) continue;
      let scale = 0.32 + cellVariation(gx, gz, 15) * 0.30 + patch * 0.12;
      const spread = 0.7 + cellVariation(gx, gz, 16) * 0.6;   // R12: shorter
      // R15: clumped heights (long unmown edges, short worn patches)
      const clump = on ? 0.5 + 0.5 * Math.sin(px * 0.11 + Math.cos(pz * 0.13) * 2.0) * Math.sin(pz * 0.09 + 1.0) : 0;
      if (on) scale *= 0.85 + clump * 0.75;
      if (on16) scale *= 0.80 + cl16 * 0.45;   // R16: tussock centres taller, edges low
      if (on17) scale *= strawTuft ? 0.62 : 1.0 + 0.12 * w17;   // R17: straw low and flat, inner clumps a touch fuller
      transform.position.set(px, surfaceY(px, pz) + 0.006, pz);
      transform.rotation.set(0, cellVariation(gx, gz, 17) * TAU, 0);
      transform.scale.set(scale * spread, scale * (1.0 - spread * 0.25), scale);
      transform.updateMatrix();
      m.setMatrixAt(n[k], transform.matrix);
      if (!on) {
        const light = 0.95 + cellVariation(gx, gz, 18) * 0.30, dry = cellVariation(gx, gz, 19) < 0.14;   // R12: lighter, greener, fewer dry
        tone.setRGB(light * (dry ? 1.12 : 0.86), light * (dry ? 1.0 : 1.06), light * (dry ? 0.60 : 0.58));
      } else {
        // R15 November lawn: olive base, straw / buff dry patches (noise field), a few dead brown tufts
        const light = 0.82 + cellVariation(gx, gz, 18) * 0.36;
        const dryF = THREE.MathUtils.smoothstep(Math.sin(px * 0.21 + Math.sin(pz * 0.17) * 1.7) * Math.cos(pz * 0.23 - px * 0.05), 0.15, 0.75);
        const dry = cellVariation(gx, gz, 19) < 0.16 + 0.55 * dryF, dead = cellVariation(gx, gz, 20) < 0.06;
        if (dead) tone.setRGB(light * 0.92, light * 0.70, light * 0.42);
        else if (dry) tone.setRGB(light * 1.16, light * 1.0, light * 0.58);
        else tone.setRGB(light * 0.92, light * 1.0, light * 0.56);
        if (on16) tone.multiplyScalar(0.92 + 0.10 * cl16);   // R16 palette is brighter than R12's; keep the lawn value
      }
      if (strawTuft) { const l = 0.84 + cellVariation(gx, gz, 22) * 0.30; tone.setRGB(1.16 * l, 0.98 * l, 0.62 * l); straw17++; }
      if (on17 && w17 > 0.5) inner17++;
      m.setColorAt(n[k], tone);
      n[k]++;
    }
    meshes.forEach((m, k) => { m.count = n[k]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
    stats.instances = n[0] + n[1]; stats.tris = n[0] * tris[0] + n[1] * tris[1];
    stats.radius = radius; stats.spacing = spacing; stats.r15 = on ? 1 : 0; stats.r16 = on16 ? 1 : 0;
    stats.r17 = on17 ? 1 : 0; stats.straw = straw17; stats.inner = inner17;
    let nl = 0, ns = 0;
    if (on && litter) {
      const ls = P15.litter;
      const a0 = Math.floor((x - radius) / ls), a1 = Math.ceil((x + radius) / ls), b0 = Math.floor((z - radius) / ls), b1 = Math.ceil((z + radius) / ls);
      for (let gz = b0; gz <= b1 && nl < litterCap; gz++) for (let gx = a0; gx <= a1 && nl < litterCap; gx++) {
        const px = (gx + cellVariation(gx, gz, 41)) * ls, pz = (gz + cellVariation(gx, gz, 42)) * ls;
        if ((px - x) ** 2 + (pz - z) ** 2 > radius * radius) continue;
        const td = treeDist(px, pz);
        const dens = 0.05 + 0.75 * Math.exp(-Math.max(0, td - 0.6) / 3.2) + 0.12 * THREE.MathUtils.smoothstep(Math.sin(px * 0.31) * Math.sin(pz * 0.27), 0.4, 0.9);
        if (cellVariation(gx, gz, 43) >= dens || !lawnAt(px, pz)) continue;
        const sc = 0.11 + cellVariation(gx, gz, 44) * 0.09;
        transform.position.set(px, surfaceY(px, pz) + 0.012 + cellVariation(gx, gz, 45) * 0.01, pz);
        transform.rotation.set((cellVariation(gx, gz, 46) - 0.5) * 0.5, cellVariation(gx, gz, 47) * TAU, (cellVariation(gx, gz, 48) - 0.5) * 0.5);
        transform.scale.setScalar(sc);
        transform.updateMatrix();
        litter.setMatrixAt(nl, transform.matrix);
        const v = cellVariation(gx, gz, 49), l = 0.55 + cellVariation(gx, gz, 50) * 0.5;
        if (v < 0.35) tone.setRGB(0.55 * l, 0.30 * l, 0.12 * l);        // oak brown
        else if (v < 0.62) tone.setRGB(0.72 * l, 0.38 * l, 0.10 * l);   // maple rust
        else if (v < 0.85) tone.setRGB(0.70 * l, 0.56 * l, 0.20 * l);   // yellow
        else tone.setRGB(0.34 * l, 0.27 * l, 0.17 * l);                  // rotting dark
        litter.setColorAt(nl, tone);
        nl++;
      }
    }
    if (on && shrubs && grids.bld) {
      const ss = P15.shrub;
      const a0 = Math.floor((x - radius) / ss), a1 = Math.ceil((x + radius) / ss), b0 = Math.floor((z - radius) / ss), b1 = Math.ceil((z + radius) / ss);
      for (let gz = b0; gz <= b1 && ns < shrubCap; gz++) for (let gx = a0; gx <= a1 && ns < shrubCap; gx++) {
        const px = (gx + cellVariation(gx, gz, 61)) * ss, pz = (gz + cellVariation(gx, gz, 62)) * ss;
        if ((px - x) ** 2 + (pz - z) ** 2 > radius * radius) continue;
        const wd = wallDist(px, pz);
        if (wd > 1.5 || wd < 0.45) continue;
        if (cellVariation(gx, gz, 63) > 0.62 || !lawnAt(px, pz)) continue;
        const sc = 0.38 + cellVariation(gx, gz, 64) * 0.42;
        transform.position.set(px, surfaceY(px, pz) - 0.04, pz);
        transform.rotation.set(0, cellVariation(gx, gz, 65) * TAU, 0);
        transform.scale.set(sc * (0.9 + cellVariation(gx, gz, 66) * 0.5), sc * (0.75 + cellVariation(gx, gz, 67) * 0.5), sc);
        transform.updateMatrix();
        shrubs.setMatrixAt(ns, transform.matrix);
        const v = cellVariation(gx, gz, 68), l = 0.75 + cellVariation(gx, gz, 69) * 0.35;
        if (v < 0.55) tone.setRGB(0.20 * l, 0.27 * l, 0.14 * l);        // yew / boxwood
        else if (v < 0.80) tone.setRGB(0.30 * l, 0.31 * l, 0.16 * l);   // olive privet
        else tone.setRGB(0.42 * l, 0.22 * l, 0.12 * l);                  // burning-bush rust
        shrubs.setColorAt(ns, tone);
        ns++;
      }
    }
    for (const [m, c] of [[litter, nl], [shrubs, ns]]) if (m) { m.count = c; m.visible = c > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    stats.litter = nl; stats.shrubs = ns;
    stats.calls = 2 + (nl ? 1 : 0) + (ns ? 1 : 0);
    if (litter) stats.tris += nl * 2 + ns * shrubs.geometry.attributes.position.count / 3;
  }
  return { group, update, stats, meshes, litter, shrubs, refresh() { lastX = Infinity; } };
}
