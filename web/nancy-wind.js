// nancy-wind.js — 南希（南溪）的衣服风动 + 头发丝（默认关）
//
// 用法（在 web/game.js 里，bindScanned('nancy') 返回后调用一次）：
//   import { attachNancyWind } from './nancy-wind.js';
//   const nancy = bindScanned('nancy');
//   attachNancyWind(nancy.model, nancy.bones);   // 衣服风动 + 头发（默认关），之后每帧自动跟 performance.now()
//
// 设计：
// - 头发：2000 根实例化发丝（InstancedMesh，锥形四边片），挂在 head 骨下，
//   根部位置来自 assets/models/people/nancy_hair_strands.json
//   （three.js 坐标，已由 Blender 坐标转换：x,y,z -> x,z,-y）。
//   2026-11-22 用户要求发丝效果默认关：STRANDS_ENABLED=false，改 true 可恢复。
// - 衣服：条纹衫下摆 / 袖口用 onBeforeCompile 在蒙皮之后加风位移，
//   权重按绑定姿态高度算（下摆 1、肩部 0），和草同一套正弦风场。
// - 风场是自包含的（performance.now() 驱动），因为仓库版 game.js 没有
//   暴露全局风 uniform；频率/幅度与 viewer 里验证过的数值一致。
// - 手机上便宜：发丝是实例化四边片 + 顶点风动，无物理模拟；
//   衣服是顶点摆动，无布料解算。

import * as THREE from './vendor/three.module.min.js';

const STRANDS_URL = 'assets/models/people/nancy_hair_strands.json';

// 发丝效果默认关（2026-11-22 用户要求）。改 true 可恢复。
const STRANDS_ENABLED = false;

const _time = { value: 0 };
const _wind = { value: 1.0 };   // 0 = 无风，1 = 默认，2 = 大风

export function setNancyWind(v) { _wind.value = v; }

/** 每帧调用一次（或由 game.js 的渲染循环里调）；不调则用 performance.now() 自动推进。 */
export function updateNancyWind(t) {
  _time.value = (t === undefined) ? performance.now() / 1000 : t;
}

function windGLSL() {
  return `
  uniform float uTime; uniform float uWind;
  vec3 nancyWind(vec3 pos, float w){
    float t = uTime;
    // round 3: steady directional push + high-frequency flutter (wavy hem edge,
    // not a uniform shift — the old uniform 0.03 ballooned at wind=2).
    vec3 bias = vec3(0.55, -0.20, 0.30);
    float s1 = sin(t*2.2 + pos.x*6.0 + pos.z*4.5);
    float s2 = cos(t*1.7 + pos.z*5.0 + pos.x*3.0);
    return (bias * 0.012 + vec3(s1, s2*0.4, s2) * 0.016) * min(uWind, 1.4) * w;
  }`;
}

/**
 * @param {THREE.Object3D} model  bindScanned('nancy') 返回的 model
 * @param {Object} bones           bindScanned('nancy') 返回的 bones（game 侧键名：head / shoulderL / ...）
 * @returns {Promise<{strandMesh: THREE.InstancedMesh|null}>}
 */
export async function attachNancyWind(model, bones) {
  const head = (bones && bones.head) || null;

  // ---- 衣服风动：shirt 下摆 / sleeve 袖口 ----
  model.traverse(o => {
    if (!o.isMesh || !o.material) return;
    const n = (o.name || '').toLowerCase();
    const isSleeve = n.includes('sleeve');
    const isShirt = n.includes('shirt');
    if (!isSleeve && !isShirt) return;
    const mat = o.material;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = _time;
      shader.uniforms.uWind = _wind;
      shader.vertexShader = 'uniform float uTime; uniform float uWind;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <skinning_vertex>',
        `#include <skinning_vertex>
        {
          // 绑定姿态高度（three Y-up）：衫下摆 y<0.16，肩部 y>0.30；袖口 y<0.21
          float wgt = 1.0 - smoothstep(${isSleeve ? '0.21' : '0.16'}, 0.30, position.y);
          if (wgt > 0.001) {
            float t = uTime;
            // round 3: 定向推力（静帧里下摆肉眼可见地往一侧吹）+ 高频摆动（波浪下摆缘，
            // 不是整体平移——旧版均匀 0.03 在风=2 会鼓成气球，波浪场不会胀）
            vec3 bias = vec3(0.55, -0.20, 0.30);
            float s1 = sin(t*2.2 + transformed.x*6.0 + transformed.z*4.5);
            float s2 = cos(t*1.7 + transformed.z*5.0 + transformed.x*3.0);
            float wEffC = min(uWind, 1.4);
            transformed += bias * (0.012 * wEffC * wgt);
            transformed += vec3(s1, s2*0.4, s2) * (0.016 * wEffC * wgt);
          }
        }`);
    };
    mat.needsUpdate = true;
  });

  // ---- 头发丝：2000 根实例化四边片（默认关，见 STRANDS_ENABLED） ----
  let strandMesh = null;
  if (STRANDS_ENABLED) {
  try {
    const data = await (await fetch(STRANDS_URL)).json();
    const roots = data.roots || [];
    const vary = data.vary || [];   // round 3: [width, twistRad, r, g, b] per strand
    if (roots.length && head) {
      const w0 = 0.0045, w1 = 0.0012;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
        -w0, 0, 0, w0, 0, 0, w1, 1, 0,
        -w0, 0, 0, w1, 1, 0, -w1, 1, 0]), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), 2));
      // 前额系数（z>0 为脸前方）。不用逐根随机相位——邻居必须同步动，否则发丝散成刺（第 2 轮教训）。
      {
        const n = roots.length;
        const front = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          front[i] = Math.min(1, Math.max(0, (roots[i][2] + 0.01) / 0.07));
        }
        geo.setAttribute('aFront', new THREE.InstancedBufferAttribute(front, 1));
      }
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        color: 0x4a3527, roughness: 0.85, side: THREE.DoubleSide,
      });
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = _time;
        shader.uniforms.uWind = _wind;
        shader.vertexShader = 'uniform float uTime; uniform float uWind;\nattribute float aFront;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
          `#include <begin_vertex>
          {
            float wgt = uv.y * uv.y;   // 0 根部 -> 1 发梢，发梢摆得最多
            vec3 wp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
            float t = uTime;
            // 风力封顶 1.4：风=2 不再把头发吹到脸上
            float wEff = min(uWind, 1.4);
            // round 3: 更高空间频率——相邻区域动得不一样（分离度），时间相位共享，
            // 发丝不会散成刺（第 2 轮教训）。发梢专属快摆动，分离发梢。
            float s1 = sin(t*1.9 + wp.x*7.0 + wp.z*5.0);
            float s2 = cos(t*1.4 + wp.z*6.0 + wp.x*4.0);
            float fl = sin(t*3.7 + wp.x*9.0 + wp.y*7.0);
            float amp = 0.02 * wEff * wgt;
            amp *= (1.0 - 0.45*aFront);   // 前额发丝：少往脸上吹
            transformed += vec3(s1 + 0.35*fl*wgt, s2*0.3, s2 + 0.35*fl*wgt) * amp;
          }`);
      };
      strandMesh = new THREE.InstancedMesh(geo, mat, roots.length);
      strandMesh.castShadow = false;
      strandMesh.frustumCulled = false;
      model.updateMatrixWorld(true);
      const headInv = head.matrixWorld.clone().invert();
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);
      const pv = new THREE.Vector3(), dv = new THREE.Vector3();
      const twistQ = new THREE.Quaternion(), yAxis = new THREE.Vector3(0, 1, 0);
      const col = new THREE.Color();
      for (let i = 0; i < roots.length; i++) {
        const r = roots[i];
        const v = vary[i] || [1, 0, 1, 1, 1];
        pv.set(r[0], r[1], r[2]).applyMatrix4(headInv);
        dv.set(r[3], r[4], r[5]).normalize();
        q.setFromUnitVectors(up, dv);
        // round 3: 绕发丝自身轴扭转 + 逐根宽度/颜色，打破平板状（与 viewer 同步）
        twistQ.setFromAxisAngle(yAxis, v[1]);
        q.multiply(twistQ);
        s.set(v[0], r[6], 1);
        m.compose(pv, q, s);
        strandMesh.setMatrixAt(i, m);
        col.setRGB(v[2], v[3], v[4]);
        strandMesh.setColorAt(i, col);
      }
      strandMesh.instanceColor.needsUpdate = true;
      strandMesh.instanceMatrix.needsUpdate = true;
      head.add(strandMesh);
    }
  } catch (e) {
    console.warn('nancy hair strands failed', e);
  }
  } // STRANDS_ENABLED
  return { strandMesh };
}
