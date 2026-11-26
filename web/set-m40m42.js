// set-m40m42.js — 尾声 · 圣诞夜 m40–m42 的布景（G 批）
//   叠在 act1-set.js 的 buildTown 上：惠勒家（地下室牌桌、纸门、骰子都在那里）、米尔克伍德岔口（白牌）和林道
//   · 雪：跟着镜头的落雪、林道和院子里一层薄雪（贴地形）、屋檐的圣诞灯
//   · m40 门厅和厨房（独立的小内景，放在 x 300）：前门、楼梯口、厨房台面、饼干盘、水壶、圣诞卡、电话
//   · m41 白牌上的黄标识、林道沟边的旧木箱（箱盖、上回的保鲜盒）、霍普的车
//   · m42 地下室窗边连旧回路的台灯；窗外的空雪地、前院台阶的靴印、塌下去的半圈雪
import * as THREE from './vendor/three.module.min.js';
import { buildTown, TOWN, makePoliceCar } from './act1-set.js';
import { canvas, speckle, grime, signTexture, wallTextures, floorTextures, roundedBox } from './prologue-set.js';
import { paperTex } from './set-m33a-m34.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const MSM = o => new THREE.MeshStandardMaterial(o);
let seed = 4040;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const CN = '"Microsoft YaHei","PingFang SC",sans-serif';
export const HX = 300;              // 门厅 / 厨房内景的位置
export const SP = {
  m40: { door: [HX - 4, 0], hall: [HX, 0], kitchen: [HX + 6, 0], counter: [HX + 7.4, -1.6], card: [HX + 7.0, -1.7], phone: [HX + 8.2, -1.8], plate: [HX + 6.6, -1.55], kettle: [HX + 7.8, -1.5] },
  m41: { carStart: [TOWN.roadX - 0.6, -22], sign: [TOWN.signX, TOWN.forkZ - 0.5], park: [TOWN.signX + 2.2, TOWN.forkZ + 1.5], ditch: [TOWN.ditchX + 0.6, -96], box: [TOWN.ditchX + 3.4, -98.4] },
  m42: { window: [-0.2, 3.25], lamp: [0.35, 2.95], step: [2.4, -2.6] },
};
function ctex(w, h, draw) { const c = canvas(w, h), g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function fixture(S, pos, o = {}) {
  const lens = new THREE.Mesh(o.geo || new THREE.SphereGeometry(0.05, 10, 8), MSM({ color: 0x1a1a14, emissive: o.color || 0xffd8a0, emissiveIntensity: 1, roughness: 0.6 })); lens.position.copy(pos); S.scene.add(lens);
  const f = { pos: pos.clone(), color: o.color || 0xffd8a0, I: o.I ?? 2, power: 1, lens, lensE: o.lensE ?? 4, r: 0.06, angle: o.angle, dir: o.dir };
  (o.out ? (S.outdoorFix || S.fixtures) : S.fixtures).push(f); return f;
}
// 落雪：一团跟着镜头的点
function snow(S, n = 1800) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) p.set([(rnd() - 0.5) * 40, rnd() * 14, (rnd() - 0.5) * 40], i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const flakeT = ctex(32, 32, (c, w, h) => { const r = c.createRadialGradient(16, 16, 1, 16, 16, 15); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, w, h); });
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: flakeT, color: 0xf4f6fa, size: 0.06, transparent: true, opacity: 0.85, depthWrite: false })); pts.frustumCulled = false; pts.userData.noBlock = true; S.scene.add(pts);
  S.snowPts = pts;
  return (dt, cam) => {
    if (!cam) return;
    const a = g.attributes.position, t = performance.now() * 0.001;
    pts.visible = !S.indoor(cam.x, cam.z, cam.y) || cam.x > HX - 10;
    if (cam.x > HX - 10) pts.visible = false;
    for (let i = 0; i < n; i++) {
      let x = a.getX(i), y = a.getY(i) - dt * (0.6 + (i % 7) * 0.08), z = a.getZ(i);
      x += Math.sin(t * 0.7 + i) * dt * 0.15;
      if (y < -1) y += 14;
      a.setXYZ(i, x, y, z);
    }
    a.needsUpdate = true;
    pts.position.set(cam.x, Math.max(cam.y - 4, 0), cam.z);
  };
}
// 贴地形的一层薄雪
function snowCover(S, x0, x1, z0, z1, step = 2) {
  const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, ty = S.terrainY || (() => 0);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + (x0 + x1) / 2, z = p.getZ(i) + (z0 + z1) / 2; p.setXYZ(i, x, ty(x, z) + 0.035, z); }
  geo.computeVertexNormals();
  const tex = ctex(256, 256, (g, w, h) => { g.fillStyle = '#e8ecf2'; g.fillRect(0, 0, w, h); speckle(g, w, h, 2400, 0.12, '160,170,190'); });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set((x1 - x0) / 6, (z1 - z0) / 6);
  const m = new THREE.Mesh(geo, MSM({ map: tex, roughness: 0.95, color: 0xdfe4ea, transparent: true, opacity: 0.88 })); m.receiveShadow = true; m.userData.noBlock = true; S.scene.add(m);
  return m;
}
// 门厅 + 厨房（m40 开场 / 收尾）
function hallKitchen(S) {
  const sc = S.scene, wt = wallTextures(), ft = floorTextures();
  const wall = MSM({ map: wt.map, normalMap: wt.normalMap, roughness: 0.85, color: 0xf0e4cc }), floor = MSM({ map: ft.map, roughness: 0.5, color: 0xc8a878 });
  const box = (w, h, d, m, x, y, z, solid) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; sc.add(o); if (solid) S.solids.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]); return o; };
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), floor); fl.rotation.x = -Math.PI / 2; fl.position.set(HX + 2, 0.002, 0); sc.add(fl);
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), MSM({ color: 0xf2ece0, roughness: 0.9 })); ce.rotation.x = Math.PI / 2; ce.position.set(HX + 2, 2.7, 0); sc.add(ce);
  box(14, 2.7, 0.12, wall, HX + 2, 1.35, -3, true); box(14, 2.7, 0.12, wall, HX + 2, 1.35, 3, true);
  box(0.12, 2.7, 2.4, wall, HX - 5, 1.35, -1.8, true); box(0.12, 2.7, 2.4, wall, HX - 5, 1.35, 1.8, true); box(0.12, 0.55, 1.2, wall, HX - 5, 2.42, 0, false);
  box(0.12, 2.7, 6, wall, HX + 9, 1.35, 0, true);
  box(0.12, 2.7, 2.0, wall, HX + 3.6, 1.35, -2.0, true); box(0.12, 2.7, 2.0, wall, HX + 3.6, 1.35, 2.0, true);
  // 前门（往里开）
  const door = new THREE.Group(); door.position.set(HX - 5, 0, -0.6); sc.add(door); S.frontDoor = door;
  const dp = new THREE.Mesh(roundedBox(0.06, 2.1, 1.2, 0.01), MSM({ color: 0x6b2a1e, roughness: 0.5 })); dp.position.set(0, 1.05, 0.6); door.add(dp);
  // 楼梯（往上）+ 门厅暖灯 + 圣诞花环
  for (let i = 0; i < 8; i++) box(1.1, 0.2, 0.3, MSM({ color: 0x6a4a30, roughness: 0.6 }), HX + 1.4, 0.1 + i * 0.2, 2.2 - i * 0.28, i === 0);
  S.hallLamp = fixture(S, V3(HX - 1, 2.5, 0), { color: 0xffc888, I: 2.6, geo: new THREE.SphereGeometry(0.12, 12, 8) });
  fixture(S, V3(HX + 6, 2.5, 0), { color: 0xffd8a0, I: 2.4, geo: new THREE.CylinderGeometry(0.2, 0.25, 0.1, 14) });
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 8, 20), MSM({ color: 0x1a4a22, roughness: 0.8 })); wreath.position.set(HX - 4.92, 1.6, 1.3); wreath.rotation.y = Math.PI / 2; sc.add(wreath);
  // 厨房：台面、水龙头、饼干盘、水壶、杯子、圣诞卡、电话
  box(4.2, 0.9, 0.7, MSM({ color: 0xe8e2d2, roughness: 0.5 }), HX + 7.0, 0.45, -2.6, true);
  box(1.6, 0.05, 1.0, MSM({ color: 0x8a6a48, roughness: 0.6 }), HX + 6.4, 0.78, 0.4, true);
  for (const [dx, dz] of [[-0.7, -0.4], [0.7, -0.4], [-0.7, 0.4], [0.7, 0.4]]) box(0.05, 0.78, 0.05, MSM({ color: 0x8a6a48 }), HX + 6.4 + dx, 0.39, 0.4 + dz, false);
  const tap = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.015, 6, 12, Math.PI), MSM({ color: 0xc8ccd0, metalness: 0.9, roughness: 0.2 })); tap.position.set(HX + 8.0, 1.05, -2.7); sc.add(tap);
  S.plate = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.015, 24), MSM({ color: 0xf2efe6, roughness: 0.3 })); S.plate.position.set(HX + 6.4, 0.81, 0.4); sc.add(S.plate);
  const ckM = MSM({ color: 0xc89a5a, roughness: 0.8 });
  S.cookies = [0, 1, 2, 3].map(i => { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 12), ckM); c.position.set((i - 1.5) * 0.05, 0.015, (i % 2) * 0.03); S.plate.add(c); c.visible = false; return c; });
  S.cookieBag = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.06), MSM({ color: 0xd8c098, roughness: 0.9 })); S.cookieBag.visible = false; sc.add(S.cookieBag);
  S.kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.22, 14), MSM({ color: 0xc83020, roughness: 0.4 })); S.kettle.position.set(HX + 7.8, 1.01, -2.55); sc.add(S.kettle);
  S.cups = [0, 1].map(i => { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.1, 12), MSM({ color: 0xe8f0f2, roughness: 0.1, transparent: true, opacity: 0.55 })); c.position.set(HX + 6.1 + i * 0.5, 0.85, 0.2); sc.add(c); return c; });
  S.card = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.14), MSM({ map: ctex(256, 180, (g, w, h) => { g.fillStyle = '#7a1a1a'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8d8a8'; g.font = `bold 22px ${CN}`; g.fillText('圣诞快乐', 70, 80); g.font = `14px ${CN}`; g.fillText('—— 霍兰德一家', 120, 150); }), roughness: 0.8 })); S.card.rotation.x = -Math.PI / 2; S.card.position.set(HX + 6.9, 0.905, -2.5); S.card.visible = false; sc.add(S.card);
  S.kPhone = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.18), MSM({ color: 0xe8e0c8, roughness: 0.5 })); S.kPhone.position.set(HX + 8.2, 0.95, -2.5); sc.add(S.kPhone);
  // 门外（门廊）：一小块雪地 + 门廊灯
  const pf = new THREE.Mesh(new THREE.PlaneGeometry(4, 6), MSM({ color: 0xdfe4ea, roughness: 0.95 })); pf.rotation.x = -Math.PI / 2; pf.position.set(HX - 7, 0.002, 0); sc.add(pf);
  fixture(S, V3(HX - 5.4, 2.4, 0), { color: 0xffd8a0, I: 2.2, out: true });
  S.solids.push([HX - 9.2, -3, HX - 9, 3]);
}
export function buildSet(mission, renderer) {
  const S = buildTown(renderer, { rain: false, bake: false, torch: mission === 'm41' });
  const sc = S.scene;
  // 冬夜：雾更白一点
  sc.fog = new THREE.FogExp2(0x1a2028, mission === 'm41' ? 0.03 : 0.022);
  if (S.ambOut) S.ambOut = { ...S.ambOut, hemi: 0.1, sky: 0x8090a8, gnd: 0x4a4e58, fog: [0x1a2028, mission === 'm41' ? 0.03 : 0.022] };
  S.anim = S.anim || [];
  const upd0 = S.update; const snowUpd = snow(S);
  S.update = (dt, cam) => { if (upd0) upd0(dt, cam); snowUpd(dt, cam); for (const f of S.anim) f(dt, cam); };
  // 院子和林道的薄雪
  snowCover(S, -24, 26, -26, 24, 2);
  if (mission === 'm41') { snowCover(S, 104, 132, -122, -14, 2); }
  // 屋檐的圣诞灯
  const cols = [0xff3020, 0x30c040, 0xffc020, 0x3060ff];
  for (let i = 0; i < 26; i++) { const x = -7.9 + i * 0.46; const b = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), MSM({ color: 0x111, emissive: cols[i % 4], emissiveIntensity: 2.4 })); b.position.set(x, 3.1, 3.72); sc.add(b); }
  hallKitchen(S);
  // 门厅 / 厨房内景：室内、地面 0、顶高 2.7（镇子地形在这里不算）
  const inHall = (x, z) => x > HX - 5.05 && x < HX + 9 && z > -3 && z < 3;
  const in0 = S.indoor, g0 = S.groundY, c0 = S.ceilingAt;
  S.indoor = (x, z, y = 1) => (inHall(x, z) && y < 2.8) || in0(x, z, y);
  S.groundY = (x, z) => (x > HX - 10 ? 0 : g0(x, z));
  S.ceilingAt = (x, z) => (inHall(x, z) ? 2.7 : (c0 ? c0(x, z) : 40));
  // m40 / m42：红骰（磕掉半角）
  S.redDie = new THREE.Mesh(roundedBox(0.022, 0.022, 0.022, 0.005), MSM({ color: 0xb01a14, roughness: 0.35 })); S.redDie.visible = false; S.redDie.userData.dyn = true; sc.add(S.redDie);
  S.oldMap = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.44), MSM({ map: ctex(512, 360, (g, w, h) => { g.fillStyle = '#d8cca8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#4a3a22'; g.lineWidth = 3; for (let i = 0; i < 6; i++) g.strokeRect(30 + i * 70, 40 + (i % 2) * 50, 60, 80); g.fillStyle = '#4a3a22'; g.font = `bold 20px ${CN}`; g.fillText('地下城 · 第 12 层', 30, 330); grime(g, w, h, 0.15); }), roughness: 0.9, side: THREE.DoubleSide }));
  S.oldMap.rotation.x = -Math.PI / 2; S.oldMap.position.set(-1.0, 0.76, 0.4); S.oldMap.userData.dyn = true; sc.add(S.oldMap);
  // m41：白牌上的黄标识、林道木箱、保鲜盒、霍普的车
  const P1 = SP.m41;
  S.yellowTag = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.05), MSM({ color: 0xf0c020, roughness: 0.6, side: THREE.DoubleSide })); S.yellowTag.position.set(P1.sign[0] + 0.25, 1.4, P1.sign[1] - 0.2); S.yellowTag.rotation.y = 0.4; sc.add(S.yellowTag);
  const ty = S.terrainY || (() => 0);
  S.woodBox = new THREE.Group(); S.woodBox.position.set(P1.box[0], ty(P1.box[0], P1.box[1]), P1.box[1]); sc.add(S.woodBox);
  const wM = MSM({ color: 0x6a4a2a, roughness: 0.85 });
  { const b = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.45, 0.55), wM); b.position.y = 0.225; b.castShadow = true; S.woodBox.add(b); }
  S.boxLid = new THREE.Group(); S.boxLid.position.set(0, 0.45, -0.275); S.woodBox.add(S.boxLid);
  { const l = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.05, 0.58), wM); l.position.set(0, 0.02, 0.29); S.boxLid.add(l); const sn = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.03, 0.54), MSM({ color: 0xeef2f6, roughness: 0.95 })); sn.position.set(0, 0.06, 0.29); S.boxLid.add(sn); S.lidSnow = sn; }
  S.solids.push([P1.box[0] - 0.45, P1.box[1] - 0.32, P1.box[0] + 0.45, P1.box[1] + 0.32]);
  const cM = MSM({ color: 0xd8e4ec, roughness: 0.3, transparent: true, opacity: 0.8 });
  S.newTub = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.14), cM); S.newTub.visible = false; sc.add(S.newTub);
  S.oldTub = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.14), cM); S.oldTub.position.set(0.2, 0.08, 0.06); S.woodBox.add(S.oldTub);
  S.hopCar = makePoliceCar(); sc.add(S.hopCar);
  S.headL = new THREE.SpotLight(0xfff0d0, 0, 40, 0.5, 0.5, 1.3); S.headT = new THREE.Object3D(); sc.add(S.headL, S.headT); S.headL.target = S.headT;
  // m42：窗边连旧回路的台灯；窗外的雪
  const P2 = SP.m42;
  S.winLamp = fixture(S, V3(P2.lamp[0], 1.35, P2.lamp[1]), { color: 0xffd8a0, I: 1.4, geo: new THREE.CylinderGeometry(0.08, 0.11, 0.14, 14) });
  { const base = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.4, 10), MSM({ color: 0x3a3a34, roughness: 0.6 })); base.position.set(P2.lamp[0], 1.08, P2.lamp[1]); sc.add(base); }
  S.box(0.5, 0.88, 0.4, MSM({ color: 0x8a6a48, roughness: 0.6 }), P2.lamp[0], 0.44, P2.lamp[1], { solid: true });
  // 窗外：空雪地（地面高 = 窗台附近）、前院台阶的靴印、塌下去的半圈雪
  const outY = 1.95;
  const snowM = MSM({ color: 0xe8ecf2, roughness: 0.95 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), snowM); ground.rotation.x = -Math.PI / 2; ground.position.set(P2.window[0], outY, P2.window[1] + 1.2); sc.add(ground);
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.06, 10), MSM({ color: 0xb8c0cc, roughness: 0.9 })); m.scale.set(0.6, 1.4, 1); m.rotation.x = -Math.PI / 2; m.position.set(P2.window[0] + 0.8 + (i % 2) * 0.16, outY + 0.004, P2.window[1] + 2.1 - i * 0.2); sc.add(m); }
  S.mound = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), snowM); S.mound.position.set(P2.window[0], outY, P2.window[1] + 0.5); sc.add(S.mound);
  S.ringMark = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.1, 20, 1, 0, Math.PI), MSM({ color: 0xa8b0bc, roughness: 0.9, transparent: true, opacity: 0, side: THREE.DoubleSide })); S.ringMark.rotation.x = -Math.PI / 2; S.ringMark.position.set(P2.window[0], outY + 0.006, P2.window[1] + 0.5); sc.add(S.ringMark);
  S.flake = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), snowM); S.flake.visible = false; sc.add(S.flake);
  // 终场卡
  S.endCard = signTexture([{ text: '霍金斯 · 第一季', font: `bold 64px ${CN}` }, { text: '完', font: `bold 48px ${CN}` }], { w: 1024, h: 300, bg: '#000000', fg: '#e8e0d0', border: null });
  return S;
}
