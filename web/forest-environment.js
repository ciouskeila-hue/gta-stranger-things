import * as THREE from './vendor/three.module.min.js';

const GROUND_TILES_PER_METRE = 0.64;

function terrainFalloff(insideForest, cols, rows, tileM) {
  const transition = 6 / tileM;
  const range = Math.ceil(transition + 0.5);
  const distances = new Float32Array(cols * rows);

  // Signed tile distances keep the relief continuous at forest boundaries.
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const forest = insideForest(x, z);
      let closest = transition;
      for (let dz = -range; dz <= range; dz++) {
        for (let dx = -range; dx <= range; dx++) {
          if (insideForest(x + dx, z + dz) === forest) continue;
          const distance = Math.hypot(Math.max(Math.abs(dx) - 0.5, 0), Math.max(Math.abs(dz) - 0.5, 0));
          closest = Math.min(closest, distance);
        }
      }
      distances[z * cols + x] = forest ? closest : -closest;
    }
  }

  const at = (x, z) => x < 0 || x >= cols || z < 0 || z >= rows ? -0.5 : distances[z * cols + x];
  return (x, z) => {
    const tileX = x / tileM + cols / 2;
    const tileZ = z / tileM + rows / 2;
    if (!insideForest(Math.floor(tileX), Math.floor(tileZ))) return 0;
    const left = Math.floor(tileX - 0.5);
    const top = Math.floor(tileZ - 0.5);
    const u = tileX - 0.5 - left;
    const v = tileZ - 0.5 - top;
    const near = THREE.MathUtils.lerp(at(left, top), at(left + 1, top), u);
    const far = THREE.MathUtils.lerp(at(left, top + 1), at(left + 1, top + 1), u);
    return THREE.MathUtils.smoothstep(THREE.MathUtils.lerp(near, far, v), 0, transition);
  };
}

export function createGroundCoverage({ cols, rows, tileM, forest = [], ground = [], roads, water }) {
  const pixels = new Uint8Array(cols * rows * 4);
  const indexAt = (x, y) => ((rows - 1 - y) * cols + x) * 4;
  const paint = (x, y, coverage, paved = 0) => {
    if (x >= 0 && x < cols && y >= 0 && y < rows) {
      const index = indexAt(x, y);
      pixels[index] = coverage;
      pixels[index + 1] = paved;
    }
  };

  for (const { x, y } of ground) paint(x / tileM, y / tileM, 200);
  for (const { x, y } of forest) paint(x, y, 255);
  for (const { x, y } of roads) paint(x / tileM, y / tileM, 0, 255);
  for (const { x, y } of water) paint(x / tileM, y / tileM, 0, 255);

  // DataTexture starts at the bottom row. The map data starts at the north edge.
  const texture = new THREE.DataTexture(pixels, cols, rows);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const insideForest = (x, z) => x >= 0 && x < cols && z >= 0 && z < rows && pixels[indexAt(x, z)] === 255;
  return {
    texture,
    grid: new THREE.Vector2(cols, rows),
    sampleTerrain: terrainFalloff(insideForest, cols, rows, tileM),
    sampleCover(x, z) {
      const ix = Math.floor(x / tileM + cols / 2);
      const iz = Math.floor(z / tileM + rows / 2);
      return insideForest(ix, iz) ? 1 : 0;
    },
  };
}

export async function createGroundMaterial(renderer, map, data, coverage, coarse) {
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.98 });
  const loader = new THREE.TextureLoader();
  const folder = coarse ? './assets/textures/mobile/' : './assets/textures/';
  const [color, normal] = await Promise.allSettled([
    loader.loadAsync(folder + 'verdant-ground-color.jpg'),
    loader.loadAsync(folder + 'verdant-ground-normal.jpg'),
  ]);
  if (color.status !== 'fulfilled' || normal.status !== 'fulfilled') {
    if (color.status === 'fulfilled') color.value.dispose();
    if (normal.status === 'fulfilled') normal.value.dispose();
    console.warn('Forest ground detail could not load. Using the Hawkins map texture.');
    return material;
  }

  color.value.colorSpace = THREE.SRGBColorSpace;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const texture of [color.value, normal.value]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(data.worldW * GROUND_TILES_PER_METRE, data.worldD * GROUND_TILES_PER_METRE);
    texture.anisotropy = anisotropy;
  }
  material.normalMap = normal.value;
  material.normalScale.set(0.73, 0.73);

  material.onBeforeCompile = shader => {
    shader.uniforms.leafLitter = { value: color.value };
    shader.uniforms.groundCoverage = { value: coverage.texture };
    shader.uniforms.coverageGrid = { value: coverage.grid };
    shader.uniforms.groundSize = { value: new THREE.Vector2(data.worldW, data.worldD) };
    shader.fragmentShader = `
      uniform sampler2D leafLitter;
      uniform sampler2D groundCoverage;
      uniform vec2 coverageGrid;
      uniform vec2 groundSize;

      const mat2 litterTurn = mat2(0.8, 0.6, -0.6, 0.8);
      const mat2 litterUnturn = mat2(0.8, -0.6, 0.6, 0.8);

      float floorHash(vec2 cell) {
        vec3 value = fract(vec3(cell.xyx) * vec3(0.1031, 0.1099, 0.1137));
        value += dot(value, value.yzx + 19.19);
        return fract((value.x + value.y) * value.z);
      }

      float floorNoise(vec2 point) {
        vec2 cell = floor(point);
        vec2 f = fract(point);
        vec2 blend = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(floorHash(cell), floorHash(cell + vec2(1.0, 0.0)), blend.x),
          mix(floorHash(cell + vec2(0.0, 1.0)), floorHash(cell + vec2(1.0)), blend.x),
          blend.y
        );
      }
    ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 floorMetres = (vMapUv - 0.5) * groundSize;
      float dampness = floorNoise(floorMetres * 0.072 + vec2(7.2, 18.4));
      float carpet = floorNoise(floorMetres * 0.31 + vec2(-12.6, 4.7));
      float fringe = floorNoise(floorMetres * 0.69 + vec2(1.6, -3.8));

      vec2 tileCenter = (floor(vMapUv * coverageGrid) + 0.5) / coverageGrid;
      float paved = texture2D(groundCoverage, tileCenter).g;
      vec2 raggedEdge = (vec2(carpet, fringe) - 0.5) * 2.6 / groundSize;
      float cover = texture2D(groundCoverage, vMapUv + raggedEdge).r;
      float forest = smoothstep(0.14, 0.84, cover) * (1.0 - paved);

      // Phase the two orientations across natural patches to break the leaf tile repetition.
      vec2 litterUv = vNormalMapUv + (vec2(fringe, dampness) - 0.5) * 0.08;
      vec2 alternateUv = litterTurn * vNormalMapUv * 1.22 + vec2(11.3, 4.4);
      float textureBlend = smoothstep(0.28, 0.70, carpet * 0.83 + dampness * 0.17);
      vec3 litter = mix(
        texture2D(leafLitter, litterUv).rgb,
        texture2D(leafLitter, alternateUv).rgb,
        textureBlend
      );
      float grain = smoothstep(0.025, 0.27, dot(litter, vec3(0.2126, 0.7152, 0.0722)));
      float mossCover = smoothstep(0.25, 0.72, dampness * 0.52 + carpet * 0.48 + (fringe - 0.5) * 0.15);
      vec3 humus = mix(vec3(0.007, 0.005, 0.0035), vec3(0.029, 0.020, 0.011), grain);
      vec3 moistLeaves = humus + litter * vec3(0.165, 0.15, 0.095);
      vec3 moss = mix(vec3(0.005, 0.015, 0.006), vec3(0.022, 0.051, 0.021), grain)
                * mix(0.77, 1.22, dampness);
      vec3 nearGround = mix(moistLeaves, moss, 0.36 + mossCover * 0.62);
      vec3 farGround = mix(vec3(0.007, 0.016, 0.006), vec3(0.021, 0.043, 0.016), mossCover);
      float distanceFade = smoothstep(16.0, 72.0, length(vViewPosition));
      vec3 forestGround = mix(nearGround, farGround, distanceFade * 0.91);
      // 镇上的草坪（不是林地、不是路 / 房子）：11 月的印第安纳 —— 草半黄半绿，一块块干枯的斑，
      // 树下落满了褐色、橙色的叶子。底色还是地图贴图（和小地图一致），这里只加细节和斑驳
      float lawn = (1.0 - forest) * (1.0 - paved);
      float lumMap = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      float isGrass = smoothstep(0.035, 0.06, diffuseColor.g - diffuseColor.b) * smoothstep(0.30, 0.18, lumMap);
      lawn *= isGrass;
      float dryPatch = smoothstep(0.42, 0.78, floorNoise(floorMetres * 0.085 + vec2(3.1, -7.7)) * 0.7 + carpet * 0.3);
      float blades = floorNoise(floorMetres * 2.9) * 0.5 + floorNoise(floorMetres * 7.3 + 1.7) * 0.5;
      vec3 lawnCol = diffuseColor.rgb * mix(0.80, 1.16, blades) * mix(0.86, 1.10, grain);
      lawnCol = mix(lawnCol, lawnCol * vec3(1.20, 1.02, 0.66), dryPatch * 0.62);
      // 落叶：用林地落叶贴图的亮的部分（叶片），一簇一簇的，越近越清楚
      float leafPatch = smoothstep(0.50, 0.86, floorNoise(floorMetres * 0.23 + vec2(-4.0, 9.0)) * 0.6 + fringe * 0.4);
      float leafMask = smoothstep(0.12, 0.30, dot(litter, vec3(0.2126, 0.7152, 0.0722))) * leafPatch;
      vec3 leafTone = litter * vec3(1.9, 1.15, 0.62) + vec3(0.03, 0.012, 0.0);
      lawnCol = mix(lawnCol, leafTone, leafMask * 0.55 * (1.0 - distanceFade * 0.7));
      diffuseColor.rgb = mix(diffuseColor.rgb, lawnCol, lawn);
      diffuseColor.rgb = mix(diffuseColor.rgb, forestGround, forest);
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      vec3 nearNormal = texture2D(normalMap, litterUv).xyz * 2.0 - 1.0;
      vec3 alternateNormal = texture2D(normalMap, alternateUv).xyz * 2.0 - 1.0;
      alternateNormal.xy = litterUnturn * alternateNormal.xy;
      vec3 floorNormal = mix(nearNormal, alternateNormal, textureBlend);
      floorNormal.xy *= normalScale * (forest + lawn * 0.45) * (1.0 - distanceFade) * mix(1.0, 0.58, mossCover);
      normal = normalize(tbn * floorNormal);
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      float leafRoughness = mix(0.89, 0.68, grain) + mossCover * 0.11;
      roughnessFactor = mix(roughnessFactor, leafRoughness, forest * (1.0 - distanceFade));
    `);
  };
  return material;
}

export function createDaySky(sunDirection) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      zenith: { value: new THREE.Color(0x6a91b4) },
      horizon: { value: new THREE.Color(0xd6d2be) },
      sunDirection: { value: sunDirection },
    },
    vertexShader: `
      varying vec3 skyRay;
      void main() {
        skyRay = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 zenith;
      uniform vec3 horizon;
      uniform vec3 sunDirection;
      varying vec3 skyRay;
      void main() {
        vec3 ray = normalize(skyRay);
        vec3 sky = mix(horizon, zenith, pow(clamp(ray.y, 0.0, 1.0), 0.6));
        float angle = acos(clamp(dot(ray, sunDirection), -1.0, 1.0));
        float halo = exp(-10.0 * angle * angle);
        float disc = 1.0 - smoothstep(0.023, 0.034, angle);
        sky += vec3(0.46, 0.35, 0.18) * halo + vec3(2.0, 1.8, 1.3) * disc;
        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(240, 32, 16), material);
  sky.name = 'Day sky';
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}
