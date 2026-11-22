// gunfx.js — 枪的模型、枪口火光、弹道曳光、弹孔 / 血迹贴花。
//
//   · 枪口火光：正面一个星形亮斑（随机大小 / 旋转），侧面两片十字交叉的火舌，
//     只亮 2–3 帧；同时一盏点光源把周围（地面、人脸、墙）照亮一下。点光源在
//     游戏开始时就建好、平时亮度为 0 —— 中途加灯会让所有材质重新编译，开枪
//     那一下会卡顿。
//   · 曳光：一段 1.8 m 长、很细的发光条，按 330 m/s 沿弹道飞，到命中点消失。
//   · 贴花：弹孔（墙 / 地两种）、溅到墙上的血，都贴在命中面上，留在场景里。
import * as THREE from './vendor/three.module.min.js';

let scene = null, light = null;
const flashes = [], tracers = [], decals = [];
const MAX_DECALS = 70;

function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let TEX = null;
function textures() {
  if (TEX) return TEX;
  TEX = {
    // 正面火光：中心白热，外圈橙色，带几道尖刺
    star: canvasTex(128, (g, S) => {
      const c = S / 2;
      g.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 7; k++) {
        const a = k / 7 * Math.PI * 2 + Math.random() * 0.4, L = c * (0.55 + Math.random() * 0.45);
        const gr = g.createLinearGradient(c, c, c + Math.cos(a) * L, c + Math.sin(a) * L);
        gr.addColorStop(0, 'rgba(255,230,170,0.9)'); gr.addColorStop(1, 'rgba(255,120,20,0)');
        g.strokeStyle = gr; g.lineWidth = 5 + Math.random() * 5; g.lineCap = 'round';
        g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a) * L, c + Math.sin(a) * L); g.stroke();
      }
      const r = g.createRadialGradient(c, c, 0, c, c, c * 0.55);
      r.addColorStop(0, 'rgba(255,255,240,1)'); r.addColorStop(0.25, 'rgba(255,220,140,0.95)');
      r.addColorStop(0.6, 'rgba(255,140,40,0.45)'); r.addColorStop(1, 'rgba(255,90,10,0)');
      g.fillStyle = r; g.fillRect(0, 0, S, S);
    }),
    // 侧面火舌：沿枪管方向拉长的锥形
    cone: canvasTex(128, (g, S) => {
      const gr = g.createLinearGradient(0, 0, S, 0);
      gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.35, 'rgba(255,190,90,0.8)'); gr.addColorStop(1, 'rgba(255,100,20,0)');
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(0, S * 0.42); g.quadraticCurveTo(S * 0.5, S * 0.1, S, S * 0.5); g.quadraticCurveTo(S * 0.5, S * 0.9, 0, S * 0.58); g.fill();
    }),
    tracer: canvasTex(64, (g, S) => {
      const gr = g.createLinearGradient(0, 0, 0, S);
      gr.addColorStop(0, 'rgba(255,220,150,0)'); gr.addColorStop(0.85, 'rgba(255,235,190,0.9)'); gr.addColorStop(1, 'rgba(255,255,240,1)');
      g.fillStyle = gr; g.fillRect(S * 0.35, 0, S * 0.3, S);
    }),
    // 墙上的弹孔：黑洞 + 崩掉漆皮的浅色一圈 + 几道细裂纹
    hole: canvasTex(128, (g, S) => {
      const c = S / 2;
      const chip = g.createRadialGradient(c, c, 4, c, c, c * 0.9);
      chip.addColorStop(0, 'rgba(200,195,185,0.85)'); chip.addColorStop(0.5, 'rgba(170,165,155,0.5)'); chip.addColorStop(1, 'rgba(150,145,135,0)');
      g.fillStyle = chip; g.beginPath(); g.arc(c, c, c * 0.9, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(40,36,32,0.7)'; g.lineWidth = 1.5;
      for (let k = 0; k < 6; k++) { let x = c, y = c, a = Math.random() * 6.3; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 4; s++) { a += (Math.random() - 0.5) * 0.8; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); } g.stroke(); }
      const h = g.createRadialGradient(c, c, 0, c, c, 12);
      h.addColorStop(0, 'rgba(5,5,5,1)'); h.addColorStop(0.7, 'rgba(20,18,16,0.95)'); h.addColorStop(1, 'rgba(40,36,32,0)');
      g.fillStyle = h; g.beginPath(); g.arc(c, c, 12, 0, Math.PI * 2); g.fill();
    }),
    // 地上的弹着点：一小坑翻出来的深色土
    dirt: canvasTex(128, (g, S) => {
      const c = S / 2;
      for (let k = 0; k < 14; k++) {
        const a = Math.random() * 6.3, r = Math.random() * 22, x = c + Math.cos(a) * r, y = c + Math.sin(a) * r, rr = 6 + Math.random() * 14;
        const gr = g.createRadialGradient(x, y, 0, x, y, rr);
        gr.addColorStop(0, 'rgba(38,28,18,0.85)'); gr.addColorStop(1, 'rgba(38,28,18,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = 'rgba(10,8,6,0.95)'; g.beginPath(); g.arc(c, c, 7, 0, Math.PI * 2); g.fill();
    }),
    // 溅到墙上的血：中心一团，沿子弹方向（贴花的 +X）甩出去的血点和拖痕
    blood: canvasTex(256, (g, S) => {
      const c = S * 0.35;
      const blob = (x, y, r, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(95,6,8,${a})`); gr.addColorStop(0.75, `rgba(110,8,10,${a * 0.85})`); gr.addColorStop(1, 'rgba(110,8,10,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
      for (let k = 0; k < 10; k++) blob(c + (Math.random() - 0.5) * 30, S / 2 + (Math.random() - 0.5) * 30, 14 + Math.random() * 18, 0.9);
      for (let k = 0; k < 40; k++) {
        const d = 20 + Math.random() * Math.random() * S * 0.6, a = (Math.random() - 0.5) * 1.3;
        blob(c + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 2 + Math.random() * 6 * (1 - d / S), 0.9);
      }
      g.strokeStyle = 'rgba(100,7,9,0.8)'; g.lineCap = 'round';
      for (let k = 0; k < 7; k++) { const a = (Math.random() - 0.5) * 0.9, L = 40 + Math.random() * 90; g.lineWidth = 2 + Math.random() * 4; g.beginPath(); g.moveTo(c, S / 2); g.lineTo(c + Math.cos(a) * L, S / 2 + Math.sin(a) * L); g.stroke(); }
    }),
  };
  return TEX;
}

export function initGunFx(sc) {
  scene = sc;
  light = new THREE.PointLight(0xffb060, 0, 9, 1.6);
  light.castShadow = false;
  scene.add(light);
  textures();
}

// ---------------------------------------------------------------- pistol
// 原点 = 握把顶端（虎口握的位置），+Z = 枪口方向，+Y = 枪的上方，+X = 抛壳窗那一侧
export function makePistol() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.38, metalness: 0.65 });
  const polymer = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.75, metalness: 0.05 });
  const box = (w, h, d, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; g.add(o); return o; };
  box(0.03, 0.032, 0.19, metal, 0, 0.034, 0.055);            // 套筒
  box(0.026, 0.022, 0.17, polymer, 0, 0.008, 0.05);          // 枪身
  box(0.028, 0.11, 0.046, polymer, 0, -0.045, -0.012, 0.28); // 握把（后倾）
  box(0.006, 0.03, 0.04, polymer, 0, -0.012, 0.035);         // 扳机护圈
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.02, 8), metal);
  bar.rotation.x = Math.PI / 2; bar.position.set(0, 0.032, 0.155); g.add(bar);
  box(0.006, 0.008, 0.008, metal, 0, 0.054, 0.14);           // 准星
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.032, 0.168); g.add(muzzle);
  const port = new THREE.Object3D(); port.position.set(0.018, 0.045, 0.06); g.add(port);
  g.userData = { muzzle, port, halfExtents: [0.016, 0.055, 0.1], boxCenter: [0, 0, 0.045] };
  return g;
}

// ---------------------------------------------------------------- muzzle flash
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
export function muzzleFlash(pos, dir) {
  const T = textures();
  const grp = new THREE.Group();
  grp.position.copy(pos);
  grp.quaternion.setFromUnitVectors(Z, dir);
  const mat = (map, o = 1) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: o, side: THREE.DoubleSide, toneMapped: false });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.star, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, rotation: Math.random() * 6.3 }));
  const s = 0.3 + Math.random() * 0.16;
  sp.scale.set(s, s, s);
  sp.position.z = 0.03;
  grp.add(sp);
  const L = 0.28 + Math.random() * 0.16;
  for (let k = 0; k < 2; k++) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(L, L * 0.42), mat(T.cone));
    pl.position.z = L / 2;
    pl.rotation.set(0, -Math.PI / 2, k * Math.PI / 2);   // 平面 +X 指向枪口方向
    grp.add(pl);
  }
  scene.add(grp);
  flashes.push({ grp, t: 0, life: 0.055 });
  light.position.copy(pos).addScaledVector(dir, 0.15);
  light.intensity = 40 + Math.random() * 14;
}

// ---------------------------------------------------------------- tracer
export function tracer(from, to) {
  const T = textures();
  const len = from.distanceTo(to);
  if (len < 0.5) return;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 1.8), new THREE.MeshBasicMaterial({
    map: T.tracer, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false }));
  const m2 = m.clone(); m2.rotation.y = Math.PI / 2;
  const grp = new THREE.Group(); grp.add(m, m2);
  const dir = to.clone().sub(from).normalize();
  grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  scene.add(grp);
  tracers.push({ grp, from: from.clone(), dir, len, d: 0 });
}

// ---------------------------------------------------------------- decals
// kind: 'hole' 墙上弹孔 · 'dirt' 地上弹着点 · 'blood' 墙上血迹（along = 子弹方向，血往那边甩）
export function decal(kind, pos, normal, size, along) {
  const T = textures();
  const map = T[kind] || T.hole;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({
    map, transparent: true, depthWrite: false, roughness: kind === 'blood' ? 0.25 : 1, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  m.position.copy(pos).addScaledVector(normal, 0.012);
  m.lookAt(_v.copy(pos).add(normal));
  if (kind === 'blood' && along) {
    // 贴花 +X 对准子弹方向在墙面上的投影
    const a = along.clone().addScaledVector(normal, -along.dot(normal));
    if (a.lengthSq() > 1e-4) {
      a.normalize();
      const xAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(m.quaternion);
      const yAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(m.quaternion);
      m.rotateZ(Math.atan2(a.dot(yAxis), a.dot(xAxis)));
    }
  } else m.rotateZ(Math.random() * Math.PI * 2);
  m.receiveShadow = true;
  scene.add(m);
  decals.push(m);
  while (decals.length > MAX_DECALS) { const o = decals.shift(); scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
  return m;
}

export function updateGunFx(dt) {
  for (let i = flashes.length - 1; i >= 0; i--) {
    const f = flashes[i];
    f.t += dt;
    const k = 1 - f.t / f.life;
    f.grp.scale.setScalar(0.8 + 0.4 * (1 - k));
    f.grp.traverse(o => { if (o.material) o.material.opacity = Math.max(0, k); });
    if (f.t >= f.life) {
      scene.remove(f.grp);
      f.grp.traverse(o => { if (o.material) { o.material.dispose(); o.geometry && o.geometry.dispose(); } });
      flashes.splice(i, 1);
    }
  }
  if (light && light.intensity > 0) light.intensity = Math.max(0, light.intensity - dt * 600);
  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i];
    t.d += dt * 330;
    const head = Math.min(t.d, t.len);
    t.grp.position.copy(t.from).addScaledVector(t.dir, Math.max(0, head - 0.9));
    if (t.d >= t.len + 0.9) {
      scene.remove(t.grp);
      t.grp.children.forEach(o => { o.geometry.dispose(); o.material.dispose(); });
      tracers.splice(i, 1);
    }
  }
}
export function gunFxStats() { return { flashes: flashes.length, tracers: tracers.length, decals: decals.length, light: light ? +light.intensity.toFixed(1) : 0 }; }
