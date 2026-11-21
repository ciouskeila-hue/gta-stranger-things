import * as THREE from './vendor/three.module.min.js';

const CHUNK_SIZE = 12;
const UPDATE_DISTANCE = 4;

function cellVariation(x, z, channel) {
  let hash = Math.imul(x, 0x73832dd1) ^ Math.imul(z, 0x4e275db7) ^ Math.imul(channel, 0x2d8b5419);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  return ((hash ^ (hash >>> 13)) >>> 0) / 0x100000000;
}

function tuftGeometry(coarse) {
  const position = [];
  const color = [];
  const index = [];
  const baseColor = new THREE.Color('#24351b');
  const middleColor = new THREE.Color('#465c31');
  const tipColor = new THREE.Color('#636c3d');
  const broadColor = new THREE.Color('#3d562b');

  // Curved narrow blades with one broad, low leaf emerging from the same root.
  const bladeCount = coarse ? 5 : 7;
  for (let blade = 0; blade < bladeCount; blade++) {
    const broad = blade === bladeCount - 1;
    const angle = (blade + cellVariation(blade, 23, 1) * 0.65) * Math.PI * 2 / bladeCount;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const base = 0.028 + cellVariation(blade, 23, 2) * 0.055;
    const length = 0.14 + cellVariation(blade, 23, 3) * 0.13;
    const height = broad ? 0.12 : 0.15 + cellVariation(blade, 23, 4) * 0.20;
    const width = broad ? 0.029 : 0.009 + cellVariation(blade, 23, 5) * 0.008;
    const middle = base + length * 0.38;
    const end = base + length * (broad ? 1.6 : 1);
    const startIndex = position.length / 3;

    position.push(
      base * dx + width * dz * 0.42, 0, base * dz - width * dx * 0.42,
      base * dx - width * dz * 0.42, 0, base * dz + width * dx * 0.42,
      middle * dx + width * dz, height, middle * dz - width * dx,
      middle * dx - width * dz, height, middle * dz + width * dx,
      end * dx, height * (0.70 + cellVariation(blade, 23, 6) * 0.35), end * dz,
    );
    for (const shade of [baseColor, baseColor, broad ? broadColor : middleColor, middleColor, broad ? middleColor : tipColor]) {
      color.push(shade.r, shade.g, shade.b);
    }
    index.push(startIndex, startIndex + 1, startIndex + 2,
      startIndex + 2, startIndex + 1, startIndex + 3,
      startIndex + 2, startIndex + 3, startIndex + 4);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createForestGroundCover({ sampleCover, minX, maxX, minZ, maxZ, coarse = false }) {
  const radius = coarse ? 36 : 44;
  const subdivisions = coarse ? 24 : 32;
  const spacing = CHUNK_SIZE / subdivisions;
  const geometry = tuftGeometry(coarse);
  const material = new THREE.MeshLambertMaterial({
    side: THREE.DoubleSide,
    vertexColors: true,
    emissive: 0x263721,
    emissiveIntensity: 0.26,
  });
  const fade = new THREE.Vector2(radius - 13, radius - UPDATE_DISTANCE);
  material.onBeforeCompile = shader => {
    shader.uniforms.coverFade = { value: fade };
    shader.vertexShader = 'uniform vec2 coverFade;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec2 coverRoot = (modelMatrix * instanceMatrix[3]).xz;
      transformed *= 1.0 - smoothstep(coverFade.x, coverFade.y, distance(cameraPosition.xz, coverRoot));
    `);
  };

  const group = new THREE.Group();
  group.name = 'Forest ground cover';
  const chunks = new Map();
  const transform = new THREE.Object3D();
  const tone = new THREE.Color();
  let lastX = Infinity;
  let lastZ = Infinity;

  function createChunk(cx, cz) {
    const roots = [];
    for (let j = 0; j < subdivisions; j++) {
      for (let i = 0; i < subdivisions; i++) {
        const gx = cx * subdivisions + i;
        const gz = cz * subdivisions + j;
        const x = (gx + cellVariation(gx, gz, 1)) * spacing;
        const z = (gz + cellVariation(gx, gz, 2)) * spacing;
        if (x < minX || x >= maxX || z < minZ || z >= maxZ) continue;
        const cover = sampleCover(x, z);
        if (cover <= 0) continue;

        const patch = Math.sin(x * 0.39 + Math.sin(z * 0.17)) * Math.cos(z * 0.29 + Math.sin(x * 0.13));
        if (cellVariation(gx, gz, 3) >= cover * (0.77 + patch * 0.23)) continue;
        const scale = 0.48 + cellVariation(gx, gz, 4) * 0.88 + patch * 0.19;
        const angle = cellVariation(gx, gz, 5) * Math.PI * 2;
        const brightness = 0.56 + cellVariation(gx, gz, 6) * 0.39 + patch * 0.06;
        const warmth = cellVariation(gx, gz, 7);
        roots.push(x, z, scale, angle, brightness, warmth);
      }
    }

    if (!roots.length) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, roots.length / 6);
    mesh.receiveShadow = true;
    for (let i = 0, raw = 0; i < mesh.count; i++, raw += 6) {
      const x = roots[raw];
      const z = roots[raw + 1];
      const scale = roots[raw + 2];
      const brightness = roots[raw + 4];
      const warmth = roots[raw + 5];
      transform.position.set(x, 0.009, z);
      transform.rotation.y = roots[raw + 3];
      transform.scale.set(scale, scale, scale);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      tone.setRGB(brightness * (0.79 + warmth * 0.32), brightness, brightness * (0.82 + warmth * 0.20));
      mesh.setColorAt(i, tone);
    }
    mesh.computeBoundingSphere();
    group.add(mesh);
    return mesh;
  }

  function removeChunk(mesh) {
    if (!mesh) return;
    group.remove(mesh);
    mesh.dispose();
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
        if (dx * dx + dz * dz > radius * radius) continue;

        const key = `${cx},${cz}`;
        wanted.add(key);
        if (!chunks.has(key)) chunks.set(key, createChunk(cx, cz));
      }
    }

    for (const [key, mesh] of chunks) {
      if (wanted.has(key)) continue;
      removeChunk(mesh);
      chunks.delete(key);
    }
  }

  return {
    group,
    update,
    dispose() {
      for (const mesh of chunks.values()) removeChunk(mesh);
      chunks.clear();
      geometry.dispose();
      material.dispose();
    },
  };
}
