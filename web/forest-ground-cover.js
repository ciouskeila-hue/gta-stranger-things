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
