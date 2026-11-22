// void.js — 十一的“虚空”（心灵感应）：无边的黑暗，脚下一层浅浅的水。
//
//   · 背景纯黑，没有地平线；只有头顶一束冷白光照着十一；
//   · 地面是一面真正的镜面（平面反射：用镜像相机把场景再渲染一遍贴到水面上），
//     所以水里有她的倒影；离镜头越远越暗，看上去黑得没有尽头；
//   · 她走路时每一步在脚下荡开一圈涟漪，涟漪会扭曲水里的倒影。
//   其余设计（能感应到谁、能看见什么）以后再加。
import * as THREE from './vendor/three.module.min.js';

const MAX_RIP = 12;

export function createVoid(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  const hemi = new THREE.HemisphereLight(0x8a93a6, 0x000000, 0.35);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xdfe6f2, 2.4);
  key.position.set(0.6, 6, 2.2);
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x6f84a8, 0.9);
  rim.position.set(-2, 2.5, -4);
  scene.add(rim, rim.target);

  // ---------------------------------------------------------------- mirror water
  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  const rt = new THREE.WebGLRenderTarget(Math.max(256, size.x >> 1), Math.max(256, size.y >> 1), { type: THREE.HalfFloatType });
  const textureMatrix = new THREE.Matrix4();
  const rip = Array.from({ length: MAX_RIP }, () => new THREE.Vector4(0, 0, 99, 0));
  const uniforms = {
    tRefl: { value: rt.texture },
    textureMatrix: { value: textureMatrix },
    uRip: { value: rip },
    uCam: { value: new THREE.Vector3() },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = textureMatrix * vec4(position, 1.0);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tRefl;
      uniform vec4 uRip[${MAX_RIP}];
      uniform vec3 uCam;
      uniform float uTime;
      varying vec4 vUv;
      varying vec3 vWorld;
      void main() {
        // 涟漪：每一圈是一个向外扩散的波包，算出水面的斜率，用来扭曲倒影
        vec2 slope = vec2(0.0);
        float crest = 0.0;
        for (int i = 0; i < ${MAX_RIP}; i++) {
          vec4 r = uRip[i];
          if (r.z > 6.0) continue;
          vec2 d = vWorld.xz - r.xy;
          float dist = length(d) + 1e-4;
          float front = r.z * 0.85;                       // 0.85 m/s 往外走
          float env = exp(-pow((dist - front) * 4.0, 2.0)) * r.w * exp(-r.z * 0.75) / (1.0 + dist * 1.5);
          float ph = (dist - front) * 24.0;
          slope += d / dist * cos(ph) * env;
          crest += max(0.0, sin(ph)) * env;
        }
        vec2 uv = vUv.xy / vUv.w + slope * 0.035;
        vec3 refl = texture2D(tRefl, uv).rgb;
        // 浅水：倒影暗一些，略带冷色；涟漪的波峰反一点光
        vec3 col = refl * vec3(0.52, 0.56, 0.62) + vec3(0.006, 0.007, 0.009);
        col += vec3(0.55, 0.6, 0.7) * crest * 0.22;
        // 越远越黑，看不到尽头
        float far = length(vWorld - uCam);
        col *= exp(-far * 0.075);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), mat);
  water.rotation.x = -Math.PI / 2;
  scene.add(water);

  // 平面反射（three.js Reflector 的做法）
  const plane = new THREE.Plane(), normal = new THREE.Vector3(), wpos = new THREE.Vector3(), cpos = new THREE.Vector3();
  const rot = new THREE.Matrix4(), look = new THREE.Vector3(), view = new THREE.Vector3(), target = new THREE.Vector3();
  const clip = new THREE.Vector4(), q = new THREE.Vector4();
  const vcam = new THREE.PerspectiveCamera();
  water.onBeforeRender = (r, sc, camera) => {
    wpos.setFromMatrixPosition(water.matrixWorld);
    cpos.setFromMatrixPosition(camera.matrixWorld);
    rot.extractRotation(water.matrixWorld);
    normal.set(0, 0, 1).applyMatrix4(rot);
    view.subVectors(wpos, cpos);
    if (view.dot(normal) > 0) return;
    view.reflect(normal).negate().add(wpos);
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(cpos);
    target.subVectors(wpos, look).reflect(normal).negate().add(wpos);
    vcam.position.copy(view);
    vcam.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal);
    vcam.lookAt(target);
    vcam.far = camera.far;
    vcam.updateMatrixWorld();
    vcam.projectionMatrix.copy(camera.projectionMatrix);
    textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    textureMatrix.multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse).multiply(water.matrixWorld);
    // 斜裁剪：只渲染水面以上的东西
    plane.setFromNormalAndCoplanarPoint(normal, wpos).applyMatrix4(vcam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const P = vcam.projectionMatrix.elements;
    q.x = (Math.sign(clip.x) + P[8]) / P[0];
    q.y = (Math.sign(clip.y) + P[9]) / P[5];
    q.z = -1;
    q.w = (1 + P[10]) / P[14];
    clip.multiplyScalar(2 / clip.dot(q));
    P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1 - 0.003; P[14] = clip.w;
    water.visible = false;
    const prev = r.getRenderTarget();
    const sh = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(rt);
    r.state.buffers.depth.setMask(true);
    if (r.autoClear === false) r.clear();
    r.render(sc, vcam);
    r.shadowMap.autoUpdate = sh;
    r.setRenderTarget(prev);
    water.visible = true;
  };

  let ripI = 0;
  const api = {
    scene, water,
    active: false,
    ripple(x, z, strength = 1) {
      rip[ripI].set(x, z, 0, strength);
      ripI = (ripI + 1) % MAX_RIP;
    },
    update(dt, camera, center) {
      uniforms.uTime.value += dt;
      for (const r of rip) r.z += dt;
      uniforms.uCam.value.copy(camera.position);
      // 水面跟着人走，永远看不到边
      water.position.set(Math.round(center.x / 20) * 20, 0, Math.round(center.z / 20) * 20);
      key.position.set(center.x + 0.6, 6, center.z + 2.2);
      key.target.position.set(center.x, 0.8, center.z);
      rim.position.set(center.x - 2, 2.5, center.z - 4);
      rim.target.position.set(center.x, 1, center.z);
    },
    resize() {
      renderer.getDrawingBufferSize(size);
      rt.setSize(Math.max(256, size.x >> 1), Math.max(256, size.y >> 1));
    },
    render(camera) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
    get ripples() { return rip.filter(r => r.z < 6).length; },
  };
  return api;
}
