import * as THREE from './vendor/three.module.min.js';

const HAZE_RANGE = 110;

const fullscreenVertex = `
  varying vec2 screenUV;

  void main() {
    screenUV = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const traceFragment = `
  #include <packing>

  varying vec2 screenUV;
  uniform sampler2D sceneDepth;
  uniform sampler2D sunDepth;
  uniform mat4 inverseProjection;
  uniform mat4 cameraMatrix;
  uniform mat4 shadowMatrix;
  uniform vec3 sunDirection;
  uniform float hazeRange;
  uniform bool hasShadow;

  float sunlightAt(vec3 point) {
    if (!hasShadow) return 1.0;
    vec3 projected = (shadowMatrix * vec4(point, 1.0)).xyz;
    vec3 border = min(projected, 1.0 - projected);
    float edge = min(border.x, min(border.y, border.z));
    if (edge <= 0.0) return 1.0;

    float blocker = unpackRGBAToDepth(texture2D(sunDepth, projected.xy));
    float shadow = smoothstep(0.00015, 0.00135, projected.z - blocker);
    return 1.0 - shadow * smoothstep(0.0, 0.065, edge);
  }

  vec3 viewPoint(vec2 uv) {
    float depth = texture2D(sceneDepth, uv).r;
    vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 view = inverseProjection * clip;
    return view.xyz / view.w;
  }

  float contactShade(vec3 surface, vec3 normal, float noise) {
    float distanceFade = 1.0 - smoothstep(17.0, 38.0, -surface.z);
    if (distanceFade <= 0.0) return 0.0;

    vec2 projectionScale = vec2(inverseProjection[0][0], inverseProjection[1][1]);
    vec2 sampleRadius = 0.42 / (max(-surface.z, 0.42) * projectionScale);
    float shade = 0.0;
    for (int i = 0; i < 6; i++) {
      float angle = (float(i) + noise) * 1.047198;
      vec2 uv = screenUV + vec2(cos(angle), sin(angle)) * sampleRadius;
      if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) continue;
      vec3 delta = viewPoint(uv) - surface;
      float gap = length(delta);
      float elevation = dot(normal, delta) / max(gap, 0.001);
      shade += smoothstep(0.10, 0.65, elevation) * (1.0 - smoothstep(0.48, 1.15, gap));
    }
    return shade / 6.0 * distanceFade;
  }

  void main() {
    vec3 surface = viewPoint(screenUV);
    vec3 direction = normalize(mat3(cameraMatrix) * surface);
    vec3 eye = cameraMatrix[3].xyz;
    float stepSize = min(length(surface), hazeRange) / float(SCATTER_STEPS);
    float phase = 0.19 + 1.8 * pow(max(dot(direction, sunDirection), 0.0), 9.0);
    float offset = 0.2 + 0.6 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float transmission = 1.0;
    float sunshine = 0.0;

    for (int i = 0; i < SCATTER_STEPS; i++) {
      vec3 point = eye + direction * (float(i) + offset) * stepSize;
      float height = max(point.y, 0.0);
      float air = 0.0022 * exp(-height * 0.035);
      float mist = 0.0075 * exp(-height * 0.23);
      float haze = 1.0 - exp(-(air + mist) * stepSize);
      sunshine += transmission * haze * sunlightAt(point);
      transmission *= 1.0 - haze;
    }

    vec3 viewNormal = cross(dFdx(surface), dFdy(surface));
    viewNormal /= max(length(viewNormal), 0.00001);
    gl_FragColor = vec4((1.0 - transmission) * 0.58, sunshine * phase * 0.76,
      clamp(-surface.z / hazeRange, 0.0, 1.0), contactShade(surface, viewNormal, offset));
  }
`;

const compositeFragment = `
  varying vec2 screenUV;
  uniform sampler2D sceneColor;
  uniform sampler2D sceneDepth;
  uniform sampler2D scatterMap;
  uniform vec2 scatterSize;
  uniform vec3 mistColor;
  uniform vec3 sunlightColor;
  uniform float cameraNear;
  uniform float cameraFar;
  uniform float hazeRange;
  uniform float amount;

  void addSample(vec2 pixel, float bilinear, float depth, float tolerance,
    inout vec3 sum, inout float weightSum) {
    vec4 sampleValue = texture2D(scatterMap, (pixel + 0.5) / scatterSize);
    float offset = abs(sampleValue.b - depth) / tolerance;
    float weight = bilinear * exp(-offset * offset);
    sum += sampleValue.rga * weight;
    weightSum += weight;
  }

  void main() {
    vec4 base = texture2D(sceneColor, screenUV);
    float z = texture2D(sceneDepth, screenUV).r;
    float viewDepth = cameraNear * cameraFar / (cameraFar - z * (cameraFar - cameraNear));
    float depth = min(viewDepth / hazeRange, 1.0);
    float tolerance = 0.004 + depth * 0.08;
    vec2 pixel = screenUV * scatterSize - 0.5;
    vec2 first = floor(pixel);
    vec2 q = fract(pixel);
    vec3 sum = vec3(0.0);
    float weightSum = 0.0;

    // Depth-aware upsampling keeps fog behind nearby buildings and characters.
    addSample(first, (1.0 - q.x) * (1.0 - q.y), depth, tolerance, sum, weightSum);
    addSample(first + vec2(1.0, 0.0), q.x * (1.0 - q.y), depth, tolerance, sum, weightSum);
    addSample(first + vec2(0.0, 1.0), (1.0 - q.x) * q.y, depth, tolerance, sum, weightSum);
    addSample(first + vec2(1.0, 1.0), q.x * q.y, depth, tolerance, sum, weightSum);

    vec3 scatter = amount * sum / max(weightSum, 0.025);
    vec3 shaded = base.rgb * (1.0 - 0.9 * scatter.z);
    gl_FragColor = vec4(mix(shaded, mistColor, scatter.x) + sunlightColor * scatter.y, base.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createForestAtmosphere(renderer) {
  if (!renderer.capabilities.isWebGL2 || !renderer.extensions.has('EXT_color_buffer_float')) {
    return {
      resize() {},
      render(scene, camera) { renderer.render(scene, camera); },
      dispose() {},
    };
  }

  const coarse = matchMedia('(pointer: coarse)').matches;
  const colorTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: coarse ? 0 : Math.min(2, renderer.capabilities.maxSamples),
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  const scatterTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: false,
  });
  const trace = new THREE.ShaderMaterial({
    vertexShader: fullscreenVertex,
    fragmentShader: traceFragment,
    defines: { SCATTER_STEPS: coarse ? 9 : 15 },
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      sceneDepth: { value: colorTarget.depthTexture },
      sunDepth: { value: null },
      inverseProjection: { value: new THREE.Matrix4() },
      cameraMatrix: { value: new THREE.Matrix4() },
      shadowMatrix: { value: new THREE.Matrix4() },
      sunDirection: { value: new THREE.Vector3() },
      hazeRange: { value: HAZE_RANGE },
      hasShadow: { value: false },
    },
  });
  const composite = new THREE.ShaderMaterial({
    vertexShader: fullscreenVertex,
    fragmentShader: compositeFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      sceneColor: { value: colorTarget.texture },
      sceneDepth: { value: colorTarget.depthTexture },
      scatterMap: { value: scatterTarget.texture },
      scatterSize: { value: new THREE.Vector2() },
      mistColor: { value: new THREE.Color('#839c98') },
      sunlightColor: { value: new THREE.Color('#ffe5aa') },
      cameraNear: { value: 0 },
      cameraFar: { value: 0 },
      hazeRange: { value: HAZE_RANGE },
      amount: { value: 0 },
    },
  });

  const quadGeometry = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(quadGeometry, trace);
  quad.frustumCulled = false;
  const screen = new THREE.Scene();
  screen.add(quad);
  const screenCamera = new THREE.Camera();
  const size = new THREE.Vector2();
  const lightTarget = new THREE.Vector3();

  function resize() {
    renderer.getDrawingBufferSize(size);
    const longest = Math.max(size.x, size.y);
    const sceneScale = Math.min(1, (coarse ? 1600 : 2560) / longest);
    const scatterScale = Math.min(coarse ? 0.31 : 0.42, (coarse ? 440 : 720) / longest);
    colorTarget.setSize(Math.max(1, Math.round(size.x * sceneScale)), Math.max(1, Math.round(size.y * sceneScale)));
    scatterTarget.setSize(Math.max(1, Math.round(size.x * scatterScale)), Math.max(1, Math.round(size.y * scatterScale)));
    composite.uniforms.scatterSize.value.set(scatterTarget.width, scatterTarget.height);
  }

  function render(scene, camera, sun, amount) {
    if (amount <= 0.005 || !camera.isPerspectiveCamera || renderer.getRenderTarget()) {
      renderer.render(scene, camera);
      return;
    }

    const autoReset = renderer.info.autoReset;
    try {
      renderer.setRenderTarget(colorTarget);
      renderer.render(scene, camera);
      renderer.info.autoReset = false;

      const uniforms = trace.uniforms;
      uniforms.inverseProjection.value = camera.projectionMatrixInverse;
      uniforms.cameraMatrix.value = camera.matrixWorld;
      uniforms.sunDirection.value.setFromMatrixPosition(sun.matrixWorld)
        .sub(lightTarget.setFromMatrixPosition(sun.target.matrixWorld)).normalize();
      const shadowMap = renderer.shadowMap.enabled && sun.castShadow && sun.shadow.map;
      uniforms.hasShadow.value = Boolean(shadowMap) && renderer.shadowMap.type !== THREE.VSMShadowMap;
      uniforms.sunDepth.value = uniforms.hasShadow.value ? shadowMap.texture : null;
      uniforms.shadowMatrix.value = sun.shadow.matrix;

      quad.material = trace;
      renderer.setRenderTarget(scatterTarget);
      renderer.render(screen, screenCamera);

      composite.uniforms.cameraNear.value = camera.near;
      composite.uniforms.cameraFar.value = camera.far;
      composite.uniforms.amount.value = amount;
      quad.material = composite;
      renderer.setRenderTarget(null);
      renderer.render(screen, screenCamera);
    } finally {
      renderer.info.autoReset = autoReset;
      renderer.setRenderTarget(null);
    }
  }

  resize();
  return {
    resize,
    render,
    dispose() {
      colorTarget.dispose();
      scatterTarget.dispose();
      quadGeometry.dispose();
      trace.dispose();
      composite.dispose();
    },
  };
}
