import * as THREE from './vendor/three.module.min.js';
import { R17U } from './r17-look.js';   // R17 (brief_r17 #2): mid-range lawn mottle, x hkR17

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
    shader.uniforms.hkR17 = R17U;
    shader.fragmentShader = `
      uniform sampler2D leafLitter;
      uniform sampler2D groundCoverage;
      uniform vec2 coverageGrid;
      uniform vec2 groundSize;
      uniform float hkR17;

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
      float litterLuma = dot(litter, vec3(0.2126, 0.7152, 0.0722));
      float grain = smoothstep(0.025, 0.27, litterLuma);
      float mossCover = smoothstep(0.25, 0.72, dampness * 0.52 + carpet * 0.48 + (fringe - 0.5) * 0.15);
      vec3 humus = mix(vec3(0.007, 0.005, 0.0035), vec3(0.029, 0.020, 0.011), grain);
      vec3 moistLeaves = humus + litter * vec3(0.165, 0.15, 0.095);
      vec3 moss = mix(vec3(0.005, 0.015, 0.006), vec3(0.022, 0.051, 0.021), grain)
                * mix(0.77, 1.22, dampness);
      vec3 nearGround = mix(moistLeaves, moss, 0.36 + mossCover * 0.62);
      vec3 farGround = mix(vec3(0.007, 0.016, 0.006), vec3(0.021, 0.043, 0.016), mossCover);
      float distanceFade = smoothstep(16.0, 72.0, length(vViewPosition));
      vec3 forestGround = mix(nearGround, farGround, distanceFade * 0.91);
      // Keep the map albedo beneath the damp grass, dry thatch and scattered leaves.
      float lumMap = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      float isGrass = smoothstep(0.035, 0.06, diffuseColor.g - diffuseColor.b)
                    * (1.0 - smoothstep(0.18, 0.30, lumMap));
      // Coarse paved tiles can contain grass beside the road ribbon.
      float vergeGrass = smoothstep(0.003, 0.014, diffuseColor.g - diffuseColor.r);
      float lawn = (1.0 - forest) * isGrass * mix(1.0, vergeGrass, paved);
      // Lawn: cooler, less saturated base so the map's yellow-green no longer reads
      // as a gold carpet; straw only in small patches and single dead flecks.
      float dryPatch = smoothstep(0.70, 0.96, (1.0 - dampness) * 0.18 + carpet * 0.30 + fringe * 0.52) * 0.26;
      float blades = floorNoise(floorMetres * vec2(5.3, 2.2) + 2.7);
      float lawnFw = length(fwidth(floorMetres));
      float bladeFade = 1.0 - smoothstep(0.06, 0.27, lawnFw);
      float fineFade = 1.0 - smoothstep(0.010, 0.05, lawnFw);
      float midFade = 1.0 - smoothstep(0.04, 0.20, lawnFw);
      float lawnGrain = smoothstep(0.055, 0.20, litterLuma);
      // R12: greener and deeper (R11 0.74 sat / 0.56,0.92,0.90 x 0.82 read grey-blue to pale yellow-green under the sky fill)
      vec3 grass = mix(vec3(lumMap), diffuseColor.rgb, 0.88) * vec3(0.60, 0.98, 0.56) * 0.80;
      vec3 clover = grass * vec3(0.76, 0.95, 0.70) * 0.66;
      vec3 thatch = vec3(lumMap) * vec3(0.84, 0.90, 0.64) * 0.82;
      // fine blades in two crossed directions, darker clumps, dead-grass flecks
      vec2 bladeP = litterTurn * floorMetres;
      float bladeA = floorNoise(bladeP * vec2(31.0, 7.5));
      float bladeB = floorNoise(floorMetres * vec2(8.0, 27.0) + 5.1);
      float bladeMix = bladeA * 0.55 + bladeB * 0.45;
      float clump = floorNoise(floorMetres * 3.3 + vec2(3.1, 9.7));
      float deadFleck = smoothstep(0.62, 0.82, floorNoise(floorMetres * 5.6 + vec2(-8.1, 2.3)) * 0.7 + bladeA * 0.3) * midFade;
      vec3 lawnCol = mix(grass, clover, smoothstep(0.26, 0.78, clump) * 0.96);
      float sward = floorNoise(floorMetres * 0.85 + vec2(13.0, -6.0)) * 0.65 + floorNoise(floorMetres * 0.23 + 4.0) * 0.35;
      lawnCol *= mix(0.72, 1.10, sward);
      // R11: macro patches (25-50 m: cool damp vs warm dry) and a meso hue drift (~8 m), not faded with distance,
      // so the lawn does not read as one even sheet from the street
      float hkMacro = floorNoise(floorMetres * 0.021 + vec2(-31.0, 9.0)) * 0.6 + floorNoise(floorMetres * 0.047 + vec2(5.0, 23.0)) * 0.4;
      lawnCol *= mix(vec3(0.84, 0.97, 0.80), vec3(1.08, 1.03, 0.86), smoothstep(0.28, 0.72, hkMacro));   // R12: damp side green, not blue
      float hkMeso = floorNoise(floorMetres * 0.13 + vec2(41.0, -17.0));
      lawnCol = mix(lawnCol, lawnCol * vec3(1.07, 0.98, 0.82), smoothstep(0.55, 0.85, hkMeso) * 0.45);
      lawnCol = mix(lawnCol, thatch, dryPatch);
      lawnCol = mix(lawnCol, thatch * 0.94, deadFleck * 0.35);
      // R17 (brief_r17 #2, far lawn = flat carpet): mid-range mottle 5-120 m - straw drifts (0.5-1.6 m), damp darker
      // hollows, fallen-leaf spots (~0.4 m, faded by pixel footprint so it never shimmers). x hkR17, R16 when off.
      {
        float r17Dist = length(vViewPosition);
        float r17Band = hkR17 * smoothstep(5.0, 12.0, r17Dist) * (1.0 - smoothstep(70.0, 120.0, r17Dist));
        float r17Fw = 1.0 - smoothstep(0.08, 0.45, lawnFw);
        float r17Straw = smoothstep(0.58, 0.80, floorNoise(floorMetres * 0.62 + vec2(7.3, -2.1)) * 0.65 + floorNoise(floorMetres * 1.9 + vec2(-4.0, 11.0)) * 0.35);
        float r17Damp = smoothstep(0.60, 0.85, floorNoise(floorMetres * 0.41 + vec2(-19.0, 5.0)) * 0.7 + floorNoise(floorMetres * 1.3 + 3.3) * 0.3);
        float r17Leaf = smoothstep(0.74, 0.90, floorNoise(floorMetres * 2.6 + vec2(1.7, 8.9))) * r17Fw;
        vec3 r17C = mix(lawnCol, thatch * vec3(1.06, 0.98, 0.86), r17Straw * 0.55);
        r17C *= mix(1.0, 0.78, r17Damp * (1.0 - r17Straw));
        r17C = mix(r17C, vec3(lumMap) * vec3(0.95, 0.62, 0.34) * 0.85, r17Leaf * 0.45);
        lawnCol = mix(lawnCol, r17C, r17Band);
      }
      float textureDetail = mix(0.74, 1.30, lawnGrain) * mix(1.0, mix(0.80, 1.20, blades), bladeFade)
                          * mix(1.0, mix(0.66, 1.20, bladeMix), fineFade);
      float patchValue = mix(0.90, 1.04, dryPatch) * mix(0.92, 1.06, fringe);
      lawnCol *= patchValue * mix(textureDetail, 1.0, distanceFade);
      // R3: near-field blade strokes and clump self-shadow sized to survive pixelRatio 0.5; two fixed
      // stroke directions blended by a slow noise, faded by pixel footprint so nothing goes moire
      float strokeFade = (1.0 - smoothstep(0.022, 0.075, lawnFw)) * (1.0 - distanceFade);
      float tuftFade = (1.0 - smoothstep(0.09, 0.32, lawnFw)) * (1.0 - distanceFade);
      vec2 strokeP1 = mat2(0.94, 0.34, -0.34, 0.94) * floorMetres;
      vec2 strokeP2 = mat2(0.50, -0.87, 0.87, 0.50) * floorMetres;
      float strokeDir = smoothstep(0.35, 0.65, floorNoise(floorMetres * 0.21 + vec2(17.0, -3.0)));
      float strokes = mix(floorNoise(strokeP1 * vec2(17.0, 2.4) + 1.7), floorNoise(strokeP2 * vec2(17.0, 2.4) + 8.3), strokeDir);
      float tuft = floorNoise(floorMetres * 1.7 + vec2(-4.0, 11.0)) * 0.6 + floorNoise(floorMetres * 4.3 + 2.2) * 0.4;
      float tuftShade = mix(0.64, 1.10, smoothstep(0.22, 0.78, tuft));
      float strokeShade = mix(0.78, 1.16, smoothstep(0.30, 0.82, strokes));
      lawnCol *= mix(1.0, tuftShade, tuftFade * 0.85) * mix(1.0, strokeShade, strokeFade);
      lawnCol = mix(lawnCol, lawnCol * vec3(1.10, 1.06, 0.82), smoothstep(0.72, 0.95, strokes) * strokeFade * 0.35);
      // drifts of litter, plus single fallen leaves near the camera
      float leafPatch = smoothstep(0.58, 0.84, carpet * 0.58 + fringe * 0.42);
      float leafMask = smoothstep(0.08, 0.24, litterLuma) * leafPatch;
      vec3 leafTone = litter * vec3(0.80, 0.58, 0.42) + vec3(0.016, 0.012, 0.007);
      lawnCol = mix(lawnCol, leafTone, leafMask * 0.40 * (1.0 - distanceFade));
      vec2 leafCell = floor(floorMetres * 2.3);
      vec2 leafLocal = fract(floorMetres * 2.3) - (0.3 + 0.4 * vec2(floorHash(leafCell), floorHash(leafCell + 17.0)));
      float leafAngle = floorHash(leafCell + 5.0) * 6.2832;
      vec2 leafAxis = vec2(cos(leafAngle), sin(leafAngle));
      vec2 leafShape = vec2(dot(leafLocal, leafAxis), dot(leafLocal, vec2(-leafAxis.y, leafAxis.x))) / vec2(0.15, 0.075);
      float leafOne = (1.0 - smoothstep(0.75, 1.0, length(leafShape)))
                    * step(0.62 - leafPatch * 0.3, floorHash(leafCell + 9.0)) * midFade * (1.0 - distanceFade);
      vec3 leafCol = mix(vec3(0.16, 0.07, 0.025), vec3(0.26, 0.15, 0.04), floorHash(leafCell + 3.0))
                   * mix(0.7, 1.1, floorHash(leafCell + 7.0));
      lawnCol = mix(lawnCol, leafCol, leafOne * 0.85);
      // worn verge where lawn meets paving: trampled straw, bare soil, grit
      vec2 wearWarp = (vec2(fringe, carpet) - 0.5) * 1.8 / groundSize;
      float pavedSoft = texture2D(groundCoverage, vMapUv + wearWarp).g;
      float wearNoise = floorNoise(floorMetres * 1.7 + 4.4) * 0.6 + floorNoise(floorMetres * 6.0 + 1.3) * 0.4;
      float kerbWear = smoothstep(0.05, 0.75, pavedSoft) * smoothstep(0.34, 0.80, wearNoise * 0.85 + pavedSoft * 0.42 + (carpet - 0.5) * 0.3);
      kerbWear *= mix(0.5, 1.0, floorNoise(floorMetres * 3.7 + vec2(2.0, 8.0)));
      vec3 soil = vec3(lumMap) * vec3(1.02, 0.88, 0.70) * 0.78;
      lawnCol = mix(lawnCol, mix(thatch * 0.88, soil, smoothstep(0.4, 0.9, pavedSoft)), kerbWear * 0.6);
      float grit = step(0.82, floorHash(floor(floorMetres * 14.0))) * kerbWear * fineFade;
      lawnCol = mix(lawnCol, vec3(lumMap) * vec3(1.15, 1.12, 1.05), grit * 0.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, lawnCol, lawn);
      diffuseColor.rgb = mix(diffuseColor.rgb, forestGround, forest);
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      vec3 nearNormal = texture2D(normalMap, litterUv).xyz * 2.0 - 1.0;
      vec3 alternateNormal = texture2D(normalMap, alternateUv).xyz * 2.0 - 1.0;
      alternateNormal.xy = litterUnturn * alternateNormal.xy;
      vec3 floorNormal = mix(nearNormal, alternateNormal, textureBlend);
      floorNormal.xy *= normalScale * (forest + lawn * 0.95) * (1.0 - distanceFade) * mix(1.0, 0.58, mossCover);
      normal = normalize(tbn * floorNormal);
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      float leafRoughness = mix(0.89, 0.68, grain) + mossCover * 0.11;
      roughnessFactor = mix(roughnessFactor, mix(0.83, 0.99, max(dryPatch, kerbWear)) - leafOne * 0.12, lawn * (1.0 - distanceFade));
      roughnessFactor = mix(roughnessFactor, leafRoughness, forest * (1.0 - distanceFade));
    `);
  };
  return material;
}

export function addCanopyLighting(root, daylight, farCards = false) {
  const materials = new Set();
  root?.traverse(mesh => {
    const material = mesh.material;
    if (mesh.isMesh && material?.map && material.alphaTest > 0 &&
        (material.isMeshLambertMaterial || material.isMeshStandardMaterial)) {
      materials.add(material);
    }
  });
  for (const material of materials) {
    const compile = material.onBeforeCompile;
    const cacheKey = material.customProgramCacheKey();
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      shader.uniforms.canopyDaylight = daylight;
      shader.fragmentShader = 'uniform float canopyDaylight;\n' + shader.fragmentShader;
      if (farCards) {
        // Crossed cards share upward normals on both sides so the two planes light alike.
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `
          #include <normal_fragment_begin>
          if (canopyDaylight > 0.0) normal *= faceDirection;
        `);
      }
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          float backlight = max(dot(-normal, directionalLights[0].direction), 0.0);
          float crown = ${farCards ? 'mix(0.18, 1.0, smoothstep(0.22, 0.68, vMapUv.y))' : '1.0'};
          vec3 leafLight = vec3(0.23, 0.27, 0.31) + vec3(0.48, 0.35, 0.16) * backlight;
          reflectedLight.indirectDiffuse += diffuseColor.rgb * leafLight * crown * canopyDaylight;
        #endif
      `);
    };
    material.customProgramCacheKey = () => `${cacheKey}|canopy-${farCards ? 'cards' : 'leaves'}`;
    material.needsUpdate = true;
  }
}

export function createDaySky(sunDirection, horizonColor) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      zenith: { value: new THREE.Color(0x1d5190) },
      midSky: { value: new THREE.Color(0x3d82c0) },
      horizon: { value: new THREE.Color(horizonColor) },
      // R13: below / at the horizon line the sky meets the fogged ground in the (darker) ground-haze colour and feathers
      // into the pale horizon sky over hazeBand of ray.y (0 = off, R12 look: horizon colour straight to the ground)
      horizonHaze: { value: new THREE.Color(horizonColor) },
      hazeBand: { value: 0 },
      elevK: { value: 4.3 },   // R14b: horizon -> midSky climb rate (game.js hkSky14b; 4.3 = R5-R14)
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
      uniform vec3 midSky;
      uniform vec3 horizon;
      uniform vec3 horizonHaze;
      uniform float hazeBand;
      uniform float elevK;
      uniform vec3 sunDirection;
      varying vec3 skyRay;
      void main() {
        vec3 ray = normalize(skyRay);
        float elevation = 1.0 - exp(-elevK * max(ray.y, 0.0));
        vec3 sky = mix(horizon, midSky, elevation);
        sky = mix(sky, zenith, smoothstep(0.22, 1.0, ray.y));
        if (hazeBand > 0.0) sky = mix(horizonHaze, sky, smoothstep(-0.004, hazeBand, ray.y));
        float sunward = max(dot(ray, sunDirection), 0.0);
        sky += vec3(0.04, 0.022, 0.008) * pow(sunward, 6.0);
        sky += vec3(0.20, 0.116, 0.045) * pow(sunward, 48.0);
        float disc = 1.0 - smoothstep(0.006, 0.011, length(ray - sunDirection));
        sky += vec3(2.8, 2.25, 1.55) * disc;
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
