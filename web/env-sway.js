// web/env-sway.js — batch2：树 / 灌木程序化风摆（序章树坡 + 第一章镇子林子）
//   只改顶点着色器：InstancedMesh 的几何体已归一成「单位高度、根部 y = 0」（prologue-set / act1-set 种树时做的），
//   所以权重 = y²：树根不动、树冠摆；位移在实例变换以后、按世界方向加（风向统一），幅度 ∝ 实例高度。
//   主摆（整棵一起，树干 + 树叶同一套参数，不会分家）+ 树叶细抖（只给 alpha 测试的叶片卡）。阴影图不跟着摆（幅度很小，看不出）。
//   保留材质原有的 onBeforeCompile（湿地面 / 调色补丁等），找不到 project_vertex 就什么也不做。
import * as THREE from './vendor/three.module.min.js';

const U = {
  uSwayT: { value: 0 },
  uSwayDir: { value: new THREE.Vector2(0.93, 0.37).normalize() },
  uSwayAmp: { value: 0.006 },    // 树冠顶部摆幅 = 0.6 % 树高（15 m 的树约 9 cm）——保守，夜里雨里也不晃眼
};
export const swayUniforms = U;

const CHUNK = `
#ifdef USE_INSTANCING
  vec4 swW = instanceMatrix * vec4( transformed, 1.0 );
  float swH = length( instanceMatrix[1].xyz );
  float swK = clamp( transformed.y, 0.0, 1.0 ); swK *= swK;
  float swPh = dot( instanceMatrix[3].xz, vec2( 0.131, 0.173 ) );
  float swG = 0.6 + 0.4 * sin( uSwayT * 0.31 + swPh * 0.37 );
  float swS = sin( uSwayT * 1.13 + swPh ) * 0.72 + sin( uSwayT * 2.27 + swPh * 1.7 ) * 0.28;
  swW.xz += uSwayDir * ( swS * swG * uSwayAmp * swH * swK );
  swW.xz += vec2( sin( uSwayT * 6.1 + swW.x * 1.3 + swW.y * 0.7 ), cos( uSwayT * 5.3 + swW.z * 1.1 + swW.y * 0.9 ) ) * ( uSwayFlut * swH * swK );
  vec4 mvPosition = modelViewMatrix * swW;
#else
  vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
#endif
  gl_Position = projectionMatrix * mvPosition;
`;

// flutter：树叶细抖幅度（占树高比例），树干 / 替身面片传 0
export function addSway(mat, { flutter = 0 } = {}) {
  if (!mat || mat.userData.sway) return mat;
  mat.userData.sway = true;
  const prev = mat.onBeforeCompile, flut = { value: flutter };
  // 程序缓存键：材质自己设过就沿用；没设过（默认是 onBeforeCompile.toString()）就用原补丁的源码，免得不同的原补丁共用一个程序
  const ownKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey : null;
  const prevSrc = typeof prev === 'function' ? prev.toString() : '';
  mat.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (!sh.vertexShader.includes('#include <project_vertex>')) return;
    Object.assign(sh.uniforms, U, { uSwayFlut: flut });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uSwayT, uSwayAmp, uSwayFlut; uniform vec2 uSwayDir;')
      .replace('#include <project_vertex>', CHUNK);
  };
  mat.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSrc) + '|sway'; };
  mat.needsUpdate = true;
  return mat;
}

// 每帧调一次即可（多次调用无害）；用墙钟时间：暂停 / 过场时风也照样吹
export function swayTick() { U.uSwayT.value = (performance.now() * 0.001) % 3600; }
