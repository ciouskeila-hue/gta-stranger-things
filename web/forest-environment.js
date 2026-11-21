import * as THREE from './vendor/three.module.min.js';

const GROUND_TILES_PER_METRE = 0.64;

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
  return {
    texture,
    grid: new THREE.Vector2(cols, rows),
    sampleCover(x, z) {
      const ix = Math.floor(x / tileM + cols / 2);
      const iz = Math.floor(z / tileM + rows / 2);
      if (ix < 0 || ix >= cols || iz < 0 || iz >= rows) return 0;
      return pixels[indexAt(ix, iz)] === 255 ? 1 : 0;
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
  material.normalScale.set(0.65, 0.65);

  material.onBeforeCompile = shader => {
    shader.uniforms.leafLitter = { value: color.value };
    shader.uniforms.groundCoverage = { value: coverage.texture };
    shader.uniforms.coverageGrid = { value: coverage.grid };
    shader.fragmentShader = `
      uniform sampler2D leafLitter;
      uniform sampler2D groundCoverage;
      uniform vec2 coverageGrid;
    ` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 tileCenter = (floor(vMapUv * coverageGrid) + 0.5) / coverageGrid;
      float paved = texture2D(groundCoverage, tileCenter).g;
      float forest = smoothstep(0.1, 0.85, texture2D(groundCoverage, vMapUv).r) * (1.0 - paved);
      vec3 litter = texture2D(leafLitter, vNormalMapUv).rgb;
      vec2 groundMetres = vNormalMapUv / ${GROUND_TILES_PER_METRE};
      float variation = 0.5 + 0.25 * sin(groundMetres.x * 0.48 + groundMetres.y * 0.23)
                            + 0.25 * cos(groundMetres.x * 0.16 - groundMetres.y * 0.72);
      float litterDetail = dot(litter, vec3(0.299, 0.587, 0.114));
      vec3 moss = (0.46 + litterDetail * 2.1) *
        mix(vec3(0.017, 0.034, 0.010), vec3(0.042, 0.068, 0.020), variation);
      vec3 leafTint = vec3(0.42, 0.54, 0.34);
      vec3 nearGround = mix(litter * leafTint, moss, 0.34 + variation * 0.55);
      vec3 farGround = mix(vec3(0.013, 0.027, 0.009), vec3(0.033, 0.055, 0.017), variation);
      float distanceFade = smoothstep(18.0, 68.0, length(vViewPosition));
      vec3 forestGround = mix(nearGround, farGround, distanceFade * 0.83);
      diffuseColor.rgb = mix(diffuseColor.rgb, forestGround, forest);
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      normal = normalize(mix(nonPerturbedNormal, normal, forest * (1.0 - distanceFade)));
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
      zenith: { value: new THREE.Color(0x759ca7) },
      horizon: { value: new THREE.Color(0xc4ccad) },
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
