// prologue-post.js — 序章的“胶片”后期：
//   景深（按对焦距离做弥散圈，00A 腕带 → 观察玻璃的移焦就靠它）
//   泛光（荧光灯、探照灯、CRT 的光晕）
//   1983 年的调色：暗部偏青、高光偏暖、黑位微微抬起
//   胶片颗粒、边缘色散、暗角、轻微的扫描线
//   念力透支：画面边缘失焦 + 去饱和 + 暗角收紧（“边缘失焦”）
//   红色警示脉冲（00C 下层的三次沉响）
import * as THREE from './vendor/three.module.min.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

export function createPost(renderer) {
  // 动态分辨率：场景画在 scale × 画布 的缓冲里（0.6–1），后期最后一遍放大到整屏（颗粒 / 扫描线按整屏算）。
  //   帧时间平滑后超过 ~31 fps 的预算就降一档，富余就慢慢升回去。?dres=0 关掉，?rs=0.7 固定比例。
  const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const DYN = qs.get('dres') !== '0' && !qs.has('rs');
  let scale = qs.has('rs') ? Math.min(1, Math.max(0.4, +qs.get('rs') || 1)) : 1;
  const size = new THREE.Vector2(), full = new THREE.Vector2();
  const fit = () => { renderer.getDrawingBufferSize(full); size.set(Math.max(2, Math.round(full.x * scale)), Math.max(2, Math.round(full.y * scale))); };
  fit();
  const mk = (w, h, depth) => {
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 });
    if (depth) { rt.depthTexture = new THREE.DepthTexture(w, h); rt.depthTexture.type = THREE.UnsignedIntType; }
    return rt;
  };
  let main = mk(size.x, size.y, true);
  let bloomA = mk(size.x >> 2, size.y >> 2), bloomB = mk(size.x >> 2, size.y >> 2);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const qScene = new THREE.Scene(); qScene.add(quad);
  const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(qScene, qCam); };

  const bright = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uTh: { value: 1.55 } },   // 1.4 → 1.55：灯盘 / 屏幕边缘的光晕不再往外溢
    vertexShader: VERT,
    fragmentShader: `uniform sampler2D tSrc; uniform float uTh; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tSrc, vUv).rgb; float l = max(c.r, max(c.g, c.b));
        gl_FragColor = vec4(min(c * smoothstep(uTh, uTh * 2.4, l), vec3(6.)), 1.); }`,
    depthTest: false, depthWrite: false,
  });
  const blur = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } },
    vertexShader: VERT,
    fragmentShader: `uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
        c += (texture2D(tSrc, vUv + uDir * 1.38).rgb + texture2D(tSrc, vUv - uDir * 1.38).rgb) * 0.316;
        c += (texture2D(tSrc, vUv + uDir * 3.23).rgb + texture2D(tSrc, vUv - uDir * 3.23).rgb) * 0.07;
        gl_FragColor = vec4(c, 1.); }`,
    depthTest: false, depthWrite: false,
  });
  const final = new THREE.ShaderMaterial({
    uniforms: {
      tSrc: { value: null }, tDepth: { value: null }, tBloom: { value: null },
      uRes: { value: new THREE.Vector2() }, uNear: { value: 0.05 }, uFar: { value: 200 },
      uFocus: { value: 3 }, uAperture: { value: 0 }, uTime: { value: 0 },
      uStrain: { value: 0 }, uRed: { value: 0 }, uExposure: { value: 1 }, uGrain: { value: 0.06 },
      uBloom: { value: 0.48 }, uFade: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) },
      uFull: { value: new THREE.Vector2() },
      uTK: { value: 0 }, uFail: { value: 0 },        // 念力绿色滤镜 / 任务失败褪色（0..1）
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      uniform sampler2D tSrc, tDepth, tBloom; uniform vec2 uRes; uniform float uNear, uFar, uFocus, uAperture, uTime;
      uniform float uStrain, uRed, uExposure, uGrain, uBloom, uFade, uTK, uFail; uniform vec3 uTint; uniform vec2 uFull; varying vec2 vUv;
      float lin(float d){ float z = d * 2. - 1.; return 2. * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
      float coc(vec2 uv){ float z = lin(texture2D(tDepth, uv).r); return clamp(abs(z - uFocus) / max(z, 0.05) * uAperture, 0., 1.); }
      vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0., 1.); }
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 uv = vUv, px = 1. / uRes;
        vec2 cc = uv - 0.5; float r2 = dot(cc, cc);
        // 念力透支：从边缘往里糊
        float edge = smoothstep(0.06, 0.32, r2) * uStrain;
        float c0 = max(coc(uv), edge);
        // 色散：越靠边越明显
        float ca = (0.0012 + 0.004 * uStrain) * r2 * 4.;
        vec3 col;
        // 弥散圈不到一个像素就不做景深（夜景远处一大片都是这种：省掉 32 次采样）
        if (c0 * 14. < 0.85) {
          col = vec3(texture2D(tSrc, uv + cc * ca).r, texture2D(tSrc, uv).g, texture2D(tSrc, uv - cc * ca).b);
        } else {
          // 景深：16 个点的黄金角螺旋采样，半径 = 弥散圈
          float rad = c0 * 14.; vec3 acc = vec3(0.); float wsum = 0.;
          for (int i = 0; i < 16; i++) {
            float fi = float(i) + 0.5; float a = fi * 2.39996; float rr = sqrt(fi / 16.) * rad;
            vec2 o = vec2(cos(a), sin(a)) * rr * px;
            float w = 0.5 + coc(uv + o);
            acc += texture2D(tSrc, uv + o).rgb * w; wsum += w;
          }
          col = acc / wsum;
        }
        col += texture2D(tBloom, uv).rgb * uBloom;
        col *= uExposure * uTint;
        // 调色：暗部青、亮部暖，黑位抬一点
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(col, col * vec3(0.86, 1.02, 1.06), smoothstep(0.5, 0., l) * 0.55);
        col = mix(col, col * vec3(1.06, 1.0, 0.9), smoothstep(0.4, 1.4, l) * 0.4);
        col = aces(col);
        col = pow(col, vec3(1. / 2.2));
        // 轻微 S 曲线（压暗部、提中间调对比），黑位只抬一点点
        col = mix(col, col * col * (3. - 2. * col), 0.25);
        col = col * 0.975 + 0.01;
        // 死黑区：只在很暗的地方补一点（纯黑 0.01 → 0.022），中间调不动，阴影里还能看出地砖 / 桌腿
        col += 0.012 * (1. - smoothstep(0.0, 0.14, dot(col, vec3(0.2126, 0.7152, 0.0722))));
        // 透支时去饱和
        float g = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(col, vec3(g), uStrain * 0.55 * smoothstep(0.0, 0.25, r2 + 0.05));
        // 红色警示
        col = mix(col, col * vec3(1.35, 0.55, 0.5) + vec3(0.12, 0., 0.), uRed * (0.35 + 0.65 * smoothstep(0.05, 0.35, r2)));
        // 念力（GTA 5 式技能滤镜）：去掉大半饱和度、整体偏绿、对比拉高，边缘一圈更绿更暗
        float lt = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 tkc = vec3(lt) * vec3(0.78, 1.12, 0.84) + vec3(0.0, 0.025, 0.01);
        tkc = mix(tkc, tkc * tkc * (3. - 2. * tkc), 0.35);
        col = mix(col, tkc, uTK * 0.8);
        col = mix(col, col * vec3(0.55, 0.95, 0.6), uTK * smoothstep(0.12, 0.55, r2) * 0.6);
        // 任务失败：褪成灰、压暗
        col = mix(col, vec3(dot(col, vec3(0.299, 0.587, 0.114))) * 0.8, uFail);
        // 暗角 + 颗粒 + 扫描线
        col *= 1. - smoothstep(0.18, 0.75, r2) * (0.55 + uStrain * 0.4);
        float n = hash(uv * uFull + fract(uTime * 7.3) * 91.7) - 0.5;
        // 字幕带（画面下方 ~22%）颗粒 / 扫描线减到 45%，字幕边缘不被噪点啃
        float sub = mix(0.45, 1., smoothstep(0.08, 0.22, uv.y));
        col += n * uGrain * (1.1 - g) * sub;
        col *= 1. - (0.015 - 0.015 * sin(uv.y * uFull.y * 1.5)) * sub;
        col = mix(col, vec3(0.), uFade);
        gl_FragColor = vec4(col, 1.);
      }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const U = final.uniforms;
  let ema = 1 / 60, tAdj = 0;
  const realloc = () => {
    fit();
    main.dispose(); bloomA.dispose(); bloomB.dispose();
    main = mk(size.x, size.y, true); bloomA = mk(size.x >> 2, size.y >> 2); bloomB = mk(size.x >> 2, size.y >> 2);
  };
  return {
    uniforms: U,
    get scale() { return scale; },
    setScale(s) { scale = Math.min(1, Math.max(0.4, s)); realloc(); },
    resize() { realloc(); },
    render(scene, camera, dt) {
      U.uTime.value += dt;
      if (DYN && dt > 0) {
        ema += (dt - ema) * 0.06; tAdj += dt;
        if (tAdj > 1.0) {
          let ns = scale;
          if (ema > 1 / 31) ns = Math.max(0.6, scale - (ema > 1 / 24 ? 0.15 : 0.08));
          else if (ema < 1 / 45 && scale < 1) ns = Math.min(1, scale + 0.05);
          if (Math.abs(ns - scale) > 1e-3) { scale = +ns.toFixed(2); realloc(); tAdj = 0; ema = 1 / 35; }
        }
      }
      const prevTM = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(main);
      renderer.render(scene, camera);
      bright.uniforms.tSrc.value = main.texture; pass(bright, bloomA);
      const bw = bloomA.width, bh = bloomA.height;
      for (let i = 0; i < 2; i++) {
        blur.uniforms.tSrc.value = bloomA.texture; blur.uniforms.uDir.value.set(1 / bw * (1 + i), 0); pass(blur, bloomB);
        blur.uniforms.tSrc.value = bloomB.texture; blur.uniforms.uDir.value.set(0, 1 / bh * (1 + i)); pass(blur, bloomA);
      }
      U.tSrc.value = main.texture; U.tDepth.value = main.depthTexture; U.tBloom.value = bloomA.texture;
      U.uRes.value.set(size.x, size.y); U.uNear.value = camera.near; U.uFar.value = camera.far;
      U.uFull.value.copy(full);
      pass(final, null);
      renderer.toneMapping = prevTM;
    },
    dispose() { main.dispose(); bloomA.dispose(); bloomB.dispose(); },
  };
}
