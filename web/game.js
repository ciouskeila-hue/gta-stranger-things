// ===========================================================================
//  HAWKINS — the real overworld, rebuilt in 3D
//
//  The world is no longer a synthetic 10x8 grid. It is the game's own
//  168 x 96 tile overworld, recovered from the APK:
//
//    * fourteen WorldMap screens, placed by the Column/Index the game's own
//      Worlds.xml specifies (columns 0-3, screens stacking to 96 tiles)
//    * their artwork stitched into one 1344x768 image — that image is the
//      ground texture, so roads, lawns and water are the source drawings
//    * 349 building footprints extruded to 3D, roof/wall colours sampled from
//      the same art, so the city's palette is the game's palette
//
//  Interiors are separate cells reached through the Entry/Exit objects the map
//  data carries (the same enex mechanism GTA SA uses), not a cut in the facade.
// ===========================================================================

import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from './vendor/addons/utils/SkeletonUtils.js';
import * as physics from './physics.js';
import { createForestAtmosphere } from './forest-atmosphere.js';
import { R15_ON, R15U, R15T, R15_TREE_STATS, hookR15Trees, applyR15TreeEmissive, hookR15Crowd, r15CrowdLife } from './r15-look.js';   // R15 (brief_r15)
import { R16_ON, R16U, R16_DBG } from './r16-look.js';   // R16 (brief_r16): ?r16=0 / hkR16(0) = R15b; R16 only acts while R15 is on
import { R17_ON, R17U, createR17Canopy, setR17Face, r17FaceTable } from './r17-look.js';   // R17 (brief_r17): ?r17=0 / hkR17(0) = R16; R17 only acts while R15 + R16 are on
import { R18_ON, R18U, installR18 } from './r18-grime.js';   // R18 (brief_r18): ?r18=0 / hkR18(0) = R17; R18 only acts while R15 + R16 + R17 are on
import { R20_ON, R20U, installR20 } from './r20-ue.js';   // R20 (brief_r20): UE5/6 realism approx; ?r20=0 / hkR20(0) = R19 look
import { R21_ON, R21U, installR21 } from './r21-ref.js';   // R21 (brief_r21): reference-photo approach; ?r21=0 / hkR21(0) = R20 look
import { R22_ON, R22U, R22_FILES, buildR22Kit, installR22 } from './r22-trees.js';   // R22 (brief_r22): procedural broadleaf trees; ?r22=0 / hkR22(0) = R21 look
import { R23_ON, R23U, installR23 } from './r23-look.js';   // R23 (brief_r23): denser leaves / wall grime / leafy shrubs / no black spikes; ?r23=0 / hkR23(0) = R22 look
import { R24_ON, R24U, R24_MASK, installR24 } from './r24-look.js';   // R24 (brief_r24): crown sun-side lift / near card fade / landmark wall grime / shrub+grass+litter shapes; ?r24=0 / hkR24(0) = R23 look
import { R26_ON, R26U, R26K, R26_LEAFMASK, installR26 } from './r26-look.js';   // R26 (brief_r26): near foliage cluster cull 6-18 m (1.8 m cells) / visible wall rain runs + splash / deep-green shrubs + grass, dark stones + litter / asphalt white-blotch cap; ?r26=0 / hkR26(0) = R25 look
import { R27_ON, R27U, R27K, installR27 } from './r27-look.js';   // R27 (brief_r27): scatter off the carriageway + shadowed / deep-green short grass / near-tree refill 5-10 m; ?r27=0 / hkR27(0) = R26 look
import { R28_ON, R28U, R28K, R28KP, installR28 } from './r28-look.js';   // R28 (brief_r28): composite ground fleck suppression + highlight shoulder / asphalt fleck low-pass / bent deep-green grass / dark small stones; ?r28=0 / hkR28(0) = R27 look
import { R29_ON, R29U, R29K, R29KP, installR29, hookGround29 } from './r29-look.js';   // R29 (brief_r29): ground grade curve (local-mean bright compression / softer contrast / toe lift / shoulder) + asphalt HF / thin bent grass + pale lawn layers / weathered siding; ?r29=0 / hkR29(0) = R28 look
import { R30_ON, R30U, R30K, R30KP, installR30, hookGround30 } from './r30-look.js';   // R30 (brief_r30): road de-blue + grain / lawn base colour (pale root cause) / softer pale knee + fewer dark blotches / lighter tufts; ?r30=0 / hkR30(0) = R29 look
import { R31_ON, R31U, R31K, R31KP, R31DBG, installR31 } from './r31-look.js';   // R31 (brief_r31): road lift back half + grain contrast down + composite speck on de-blue class / composite lit-lawn pale shoulder; ?r31=0 / hkR31(0) = R30 look
import { R33_ON, R33U, R33K, R33_POST_UNIFORMS, installR33 } from './r33-look.js';
import { R34_ON, R34U, R34K, installR34 } from './r34-look.js';
import { R35_ON, R35U, R35K, installR35 } from './r35-look.js';
import { R36_ON, R36U, R36K, installR36 } from './r36-look.js';
import { R37_ON, R37U, R37K, installR37 } from './r37-look.js';
import { R38_ON, R38U, R38K, installR38 } from './r38-look.js';
import { R39_ON, R39U, R39K, installR39 } from './r39-look.js';
import { R40_ON, R40U, R40K, installR40 } from './r40-look.js';
import { R41_ON, R41U, R41K, installR41 } from './r41-look.js';
import { R42_ON, R42U, R42K, installR42 } from './r42-look.js';
import { R25_ON, R25U, R25K, installR25 } from './r25-look.js';   // R25 (brief_r25): crown lift + no horizon silhouette / 2-8 m near fade / wall grime x2-3 / shrub + grass + litter colour + shape; ?r25=0 / hkR25(0) = R24 look
import { addCanopyLighting, createDaySky, createGroundCoverage, createGroundMaterial } from './forest-environment.js';
import { createForestGroundCover, createLawnTufts } from './forest-ground-cover.js';
import { createForestTerrain } from './forest-terrain.js';
import { createWoodland } from './forest-trees.js';
import { buildRoads } from './forest-roads.js';
import * as HMAP from './hawkins-map.js';
import { buildHawkins, makeHawkinsArt, alignCheck as hawkinsAlignCheck } from './hawkins-world.js';
import { createOutdoorRT, pickRtTier } from './outdoor-rt.js';
import { createLooseObjects } from './tk-objects.js';
import { warmShaders } from './shader-warm.js';
import { LEVELS, CHAIN, hasLevel } from './level-registry.js';
import { attachNancyWind, updateNancyWind } from './nancy-wind.js';
import { loadHeroMotions, createHeroMotion, HERO_ACTIONS, setMotionCamera, setMotionAttention } from './hero-motion.js';
import { createRagdoll } from './ragdoll.js';
import { CombatArena, FIGHTERS, startDuel } from './combat.js';
import { makeFace } from './face-life.js';
import { makeMouth } from './lipsync.js';
import { spawnDebris, updateDebris, debrisCount, spawnProp } from './debris.js';
import { sfx } from './sfx.js';
import { initGunFx, makePistol, muzzleFlash, tracer, decal, updateGunFx, gunFxStats } from './gunfx.js';
import { createVoid } from './void.js';
import { createPrologue } from './prologue.js';
import { createAct1 } from './act1.js';
import {
  HEROES, HERO_ORDER, MISSIONS, ACTS, missionById,
  missionUnlocked, nextMission, availableMissions,
} from './story.js';
import {
  attachFace, updateFace, applyGesture, voiceOf,
  computePoseAxes, setBoneDelta, addBoneDelta,
} from './face.js';
import { attachEyes, updateEyes, lookAt } from './eyes.js';
import { playVoice, stopVoice, preloadVoice } from './voice-over.js';

// ?legacy=1 keeps the old APK-tile overworld (assets/world/world3d.json) for
// comparison; otherwise the town is generated from hawkins-map.js, and every
// mission waypoint / hero home is moved onto that layout's real places.
const LEGACY_WORLD = new URLSearchParams(location.search).get('legacy') === '1';
// R4: ?terrain=0 keeps the old flat town (A/B + rollback); ?hills=0 drops the horizon hills
const TERRAIN_R4 = new URLSearchParams(location.search).get('terrain') !== '0';
const HILLS_R4 = TERRAIN_R4 && new URLSearchParams(location.search).get('hills') !== '0';
const LAWN_TUFTS = new URLSearchParams(location.search).get('tufts') !== '0';   // R11: ?tufts=0 drops the lawn grass tufts (A/B)
let hk = null;                   // hawkins-world.js result (roads, props, landmarks, map art)
if (!LEGACY_WORLD) HMAP.remapMissions(MISSIONS, HEROES);

const EYE = 1.62;
// 默认是慢走（真人步行约 1.4–1.8 m/s），按住 Shift 才跑。原来默认 5.2 m/s 实际是在小跑
const WALK = 1.7;
const RUN  = 5.6;
const GRAV = 24;
// 镜头：第三人称是 GTA 式过肩近景（角色偏左、离镜头约 2.7 m），第一人称从眼睛看出去
const TP_DIST = 2.7, TP_SIDE = 0.42, TP_FOV = 56, TP_NEAR = 0.1;
const FP_FOV = 72, FP_NEAR = 0.03;
const PITCH_TP = [-0.9, 0.6], PITCH_FP = [-1.5, 1.25];

const app = document.getElementById('app');
// R12: ?mobile=1 = phone render path on a desktop browser (texture caps, tuft ring, shadow size, rt tier) for the capture probe
const coarsePointer = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).get('mobile') === '1';

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
app.appendChild(renderer.domElement);
const atmosphere = createForestAtmosphere(renderer);
if (atmosphere.r15) atmosphere.r15.hkR15 = R15U;   // R15: grade + crease AO share the one gate (before the first compile)
if (atmosphere.r15) atmosphere.r15.hkR16 = R16U;   // R16: near-field crease AO off faces
if (R28_ON && atmosphere.r28) atmosphere.r28(R28KP.post);   // R28: composite R28_POST define + hkR28 (before the first compile; ?r28=0 = R27 composite)
if (R29_ON && atmosphere.r29) atmosphere.r29(R29KP.grade);   // R29: composite R29_POST define + hkR29 (before the first compile; ?r29=0 = R28 composite)
if (R30_ON && atmosphere.r30) atmosphere.r30(R30KP.deblue, R30KP.lawn);   // R30: composite R30_POST define + hkR30 (deblue) / hkR30L (lawn) (before the first compile; ?r30=0 = R29 composite)
if (R31_ON && atmosphere.r31) atmosphere.r31(R31KP.speck, R31KP.pale, R31DBG);   // R31: composite R31_POST define + hkR31S (speck) / hkR31P (pale) / hkR31Dbg (before the first compile; ?r31=0 = R30 composite)
if (R33_ON && atmosphere.r33) atmosphere.r33(R33_POST_UNIFORMS);
const R16_STATE = { want: R16_ON };
R16U.value = R16_STATE.want && R15_ON ? 1 : 0;   // R16 edits R15 layers: ?r15=0 stays the R14b look whatever ?r16 says
const R17_STATE = { want: R17_ON };
R17U.value = R17_STATE.want && R16U.value > 0.5 ? 1 : 0;   // R17 edits R16 layers: needs R15 + R16
const R18_STATE = { want: R18_ON };
R18U.value = R18_STATE.want && R17U.value > 0.5 ? 1 : 0;   // R18 edits R17 layers: needs R15 + R16 + R17

const scene = new THREE.Scene();
// 十一月午後的暖日光、冷天光與地平線薄霧。
// R13 white band (root cause, combat_overhaul/outdoor_aaa/band_model_r13.mjs + band_profile_r13.mjs): the strip between the
// house row and the treeline measured L~161 (after_r12_00 rows 140-162 / 360, pale px 144,164,175). The three things
// that end on the fog colour at the horizon - sky at elevation 0 (= fog), FogExp2 lawns past ~300 m, the fog:false hills
// foot (75 % fog) - all model to L 160-166 through the composite / ACES chain, while the R10-R12 far-woods foot (L~118),
// hills ridge (~126) and the visible low sky (~120-135) had been pulled darker: the fog colour itself was the brightest
// value at the horizon. Fix (fog stays on, same density): scene fog = a darker ground haze (L~130 modelled), the sky keeps
// the pale R12 colour from ~2 deg up and feathers into the haze at the horizon line, the composite far mist follows the
// haze, far woods keep their R12 tint reference; inside the woods (woodlandMist) the fog / mist ease back to R12.
// ?band=0 (or window.hkBand(0) live) = R12 horizon for the A/B shot.
const BAND_R13 = new URLSearchParams(location.search).get('band') !== '0';
// R14: ?hills14=0 = R13 hill colours (window.hkHills14 live), ?npc14=0 = no crowd exposure shoulder (window.hkNpc14 live),
// ?iso=id | red:<layers> | hide:<layers> = layer isolation at boot (window.hkIso live, see hkIso below)
const R14Q = new URLSearchParams(location.search);
const HILLS_R14 = R14Q.get('hills14') !== '0', NPC_R14 = R14Q.get('npc14') !== '0', ISO_Q = R14Q.get('iso');
// declared at module top so frame() / bindScanned can never meet them in the TDZ during the async world build
const HK_CROWD_CAP = { value: NPC_R14 ? 1 : 0 };   // R14 crowd exposure shoulder, one shared uniform
// R14b: ?npc14b=0 = R14 crowd (window.hkNpc14b live: shoulder knee 0.20 -> 0.12 + SCAN_TAME b14 white-cloth multiply),
// ?sky14b=0 = R14 sky (window.hkSky14b live: horizon tint / climb rate, see SKY14B)
const NPC_R14B = R14Q.get('npc14b') !== '0', SKY_R14B = R14Q.get('sky14b') !== '0';
const HK_CROWD_14B = { value: NPC_R14B ? 1 : 0 };
const ISO_COL = { sky: 0x0000ff, hills: 0xff0000, woods: 0x00ff00, trees: 0x006000, ground: 0xffff00, skirt: 0xff8000, houses: 0xff00ff, crowd: 0x00ffff, other: 0x808080 };
const ISO = { mode: 'off', saved: new Map(), hidden: [], sky: null, fog: null, fogOff: false, raw: false, mats: new Map(), urlDone: false };
const SKY_HOR_R12 = 0x7c9fbf, GROUND_HAZE_R13 = 0x5e7d90;
const DAY = {
  sky: 0x89b3d5, fog: BAND_R13 ? GROUND_HAZE_R13 : SKY_HOR_R12, skyHor: SKY_HOR_R12, fogDensity: 0.0041, forestFogDensity: 0.0060,   // R10: fog 0x82a6c2 / 0.0047 -> bluer, thinner; R13: fog = ground haze, skyHor = R12 fog
  skyLight: 0xc5ddf4, bounce: 0x827461, amb: 1.76,
  sun: 0xffe0ba, sunIntensity: 3.35, fill: 0xb9cce2, fillIntensity: 1.18, exposure: 0.97,
};
const UD  = { sky: 0x1a0509, fog: 0x24070c, amb: 0.42, sun: 0xff3b32 };
const DAY_SUN = new THREE.Vector3(-46, 34, -44).normalize();
const NIGHT_SUN = new THREE.Vector3(0.42, 0.80, 0.43).normalize();
// R15 (brief_r15 #1, "noon flat light"): a low November-afternoon sun. Elevation 28 deg -> 19 deg (shadows ~1.6x longer,
// raking light across lawns / siding / bark), azimuth swung ~8 deg so the street camera gets side light, warmer sun,
// less flat hemisphere fill (amb 1.76 -> 1.32, cooler sky colour) and a weaker day fill, exposure 0.97 -> 1.0 (the
// composite grade's S-curve sits on top). DAY_SUN is shared by reference (sky sun glow, trackSun, groundSlope), so the
// switch is DAY_SUN.copy + DAY fields + applyPalette(DAY). ?r15=0 never touches any of it (R14b values).
// R15b (brief_r15b, compare_r15 too dark: street meanL 77 -> 61, NPC 72 -> 45): amb 1.32 -> 1.5, fill 0.78 -> 0.96,
// exposure 1.0 -> 1.08; sun (19 deg, warm, long shadows) unchanged.
const R14_LIGHT = { sun: DAY_SUN.clone(), sunCol: DAY.sun, sunI: DAY.sunIntensity, skyLight: DAY.skyLight, bounce: DAY.bounce, amb: DAY.amb, fill: DAY.fill, fillI: DAY.fillIntensity, exposure: DAY.exposure };
const R15_LIGHT = { sun: new THREE.Vector3(-50, 21, -36).normalize(), sunCol: 0xffcb92, sunI: 3.75, skyLight: 0xb2c9e4, bounce: 0x7a684e, amb: 1.5, fill: 0xa9bfd9, fillI: 0.96, exposure: 1.08 };
function setR15Light(on) {
  const L = on ? R15_LIGHT : R14_LIGHT;
  DAY_SUN.copy(L.sun);
  Object.assign(DAY, { sun: L.sunCol, sunIntensity: L.sunI, skyLight: L.skyLight, bounce: L.bounce, amb: L.amb, fill: L.fill, fillIntensity: L.fillI, exposure: L.exposure });
}
if (R15_ON) setR15Light(true);
const canopyDaylight = { value: 1 };
const daySky = createDaySky(DAY_SUN, DAY.skyHor);   // R5: horizon = fog colour, no bright seam band where fogged ground meets sky
scene.add(daySky);
// R3: the sky's horizon colour is the fog colour, so fogged ground / far woods meet the sky without a pale seam
// R13: the seam-free meeting now happens in the ground haze at the horizon line (horizonHaze = DAY.fog), the pale R12
// horizon colour starts ~2 deg up (hazeBand 0.035 of ray.y)
daySky.material.uniforms.horizon.value.setHex(DAY.skyHor);
daySky.material.uniforms.horizonHaze.value.setHex(DAY.fog);
daySky.material.uniforms.hazeBand.value = BAND_R13 ? 0.035 : 0;
// R14b (white band, street shot). hkIso census + a sky-mask pale census of the R14 street frame: 89 % of the band's pale
// (> L150) pixels are SKY seen over / between the street trees at ray.y ~0.04-0.13, where the R12 horizon colour (#7c9fbf,
// climb k 4.3) peaks at L 150-160 after ACES + grade (offline model of sky -> ACES 0.97 -> grade = measured +-3 L).
// Not the mist: on the street woodlandMist = 0 -> composite amount 0, the mist / scatter branch never runs (R14 hide:post
// 32 -> 2 % = ACES + grade off, not mist off). Fix: deeper horizon tint + faster climb to midSky (k 5.5): the ray.y
// 0.02-0.13 glow drops ~L 150-160 -> 141-147 (model); ray.y 0 (R13 ground-haze seam) and the zenith unchanged; scene fog,
// DAY.fog / DAY.skyHor (woodland fog lerp, hkBand) untouched, so the haze stays.
const SKY14B = { on: SKY_R14B, hor: 0x7194b6, k: 5.5 };
function applySky14b(on) {
  SKY14B.on = on;
  const U = daySky.material.uniforms;
  U.horizon.value.setHex(on ? SKY14B.hor : DAY.skyHor);
  if (U.elevK) U.elevK.value = on ? SKY14B.k : 4.3;
  return { sky14b: on ? 1 : 0, horizon: '#' + U.horizon.value.getHexString(), elevK: U.elevK ? U.elevK.value : null };
}
applySky14b(SKY14B.on);
window.hkSky14b = v => applySky14b(v == null ? !SKY14B.on : !!+v);

const camera = new THREE.PerspectiveCamera(TP_FOV, innerWidth / innerHeight, TP_NEAR, 1600);
scene.fog = new THREE.FogExp2(DAY.fog, DAY.fogDensity);
scene.background = new THREE.Color(DAY.sky);

const hemi = new THREE.HemisphereLight(DAY.skyLight, DAY.bounce, DAY.amb);
scene.add(hemi);
const sun = new THREE.DirectionalLight(DAY.sun, DAY.sunIntensity);
sun.castShadow = true;
const shadowSize = Math.min(coarsePointer ? 1536 : 2048, renderer.capabilities.maxTextureSize);
sun.shadow.mapSize.set(shadowSize, shadowSize);
scene.add(sun);
scene.add(sun.target);

let lastShadowUpdate = -Infinity;
function trackSun() {
  const now = performance.now();
  const day = daySky.visible;
  const direction = day ? DAY_SUN : NIGHT_SUN;
  const cx = Math.round(camera.position.x / 4) * 4;
  const cz = Math.round(camera.position.z / 4) * 4;
  if (sun.target.position.x === cx && sun.target.position.z === cz
      && now - lastShadowUpdate < (coarsePointer ? 125 : 80)) return;
  sun.target.position.set(cx, 0, cz);
  sun.position.copy(sun.target.position).addScaledVector(direction, day ? 90 : 320);
  renderer.shadowMap.needsUpdate = true;
  lastShadowUpdate = now;
}
const fill = new THREE.DirectionalLight(0x9dc0dd, 0.38);
fill.position.set(-160, 120, -140);
scene.add(fill);
// R4 outdoor fake ray tracing (outdoor-rt.js): ?rt=0/1/2, window.hkRT.set(n) live
const rtPick = pickRtTier(coarsePointer);
const outdoorRT = createOutdoorRT({ renderer, scene, hemi, fill, sunDir: DAY_SUN, tier: rtPick.tier, auto: rtPick.auto });
let rtArmed = false;   // R8b: rt shader variants start only after the page is ready (outdoorRT.activate)

// ---------------------------------------------------------------- input
const keys = Object.create(null);
const state = {
  running: false, yaw: 0, pitch: -0.08,
  pos: new THREE.Vector3(), vel: new THREE.Vector3(),
  onGround: true, upsideDown: false, night: false, showMap: true, t: 0,
  fp: false,                // 第一人称（V 切换）
};

addEventListener('keydown', e => {
  keys[e.code] = true;
  if (!state.running) return;
  // 序章进行中：所有按键交给序章（念力 E、跳过退格、台词空格），世界按键都不响应
  if (pro && pro.active) { pro.onKeyDown(e); return; }

  // cutscene input comes first: while a scene plays, nothing else may steal
  // Space (jump), E (melee) or Z (map), or the scene becomes unskippable
  if (story.busy) {
    if (e.code === 'Space' || e.code === 'KeyE' || e.code === 'KeyJ') {
      e.preventDefault();
      if (cineAdvance) cineAdvance();
    }
    // 跳过整段过场：退格或 Enter（小键盘的 Enter 也算）
    if ((e.code === 'Backspace' || e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) { e.preventDefault(); skipScene(); }
    return;
  }

  // 被枪打倒在地：只有 H（复活）有用
  if (player.down) {
    if (e.code === 'KeyH') { e.preventDefault(); revivePlayer(); }
    return;
  }

  if (mapOpen) {
    if (e.code === 'KeyZ' || e.code === 'Escape' || e.code === 'KeyM') { e.preventDefault(); closeMap(); }
    return;
  }

  // 选人菜单开着：数字键 / 点击选角色，R / Esc 关菜单
  if (heroMenuOpen()) {
    if (e.code === 'KeyR' || e.code === 'Escape') { e.preventDefault(); closeHeroMenu(); return; }
    const m = /^(Digit|Numpad)([1-9])$/.exec(e.code);
    if (m) { e.preventDefault(); pickHero(+m[2] - 1); }
    return;
  }
  // 动作菜单开着：数字键选动作，Q / Esc 关菜单，其余世界按键不响应
  if (actionMenuOpen()) {
    if (e.code === 'KeyQ' || e.code === 'Escape') { e.preventDefault(); closeActionMenu(); return; }
    const m = /^(Digit|Numpad)([1-9])$/.exec(e.code);
    if (m) { e.preventDefault(); playAction(+m[2] - 1); }
    return;
  }
  // R：选人（指定换成谁）；Q：动作菜单
  if (e.code === 'KeyR') { e.preventDefault(); openHeroMenu(); return; }
  if (e.code === 'KeyQ') { e.preventDefault(); openActionMenu(); return; }
  // G（或单击 Ctrl）：第一 / 第三人称
  if (e.code === 'KeyG') { e.preventDefault(); if (!e.repeat) toggleView(); return; }
  // T：测试用，生成 / 移除一个朝你开枪的枪手
  if (e.code === 'KeyT') { e.preventDefault(); if (!state.void) toggleGunman(); return; }
  // V：连按两下 = 心灵感应（进入 / 离开虚空）。念力已经并到左键（十一直接左键举起 / 抛出）
  if (e.code === 'KeyV') { e.preventDefault(); if (!e.repeat) onVPress(); return; }

  if (e.code === 'KeyZ') { e.preventDefault(); openMap(); return; }
  if (e.code === 'Tab') { e.preventDefault(); cycleHero(); return; }
  if (e.code === 'KeyF') toggleUpsideDown();
  if (e.code === 'KeyN') toggleNight();
  if (e.code === 'KeyM') { state.showMap = !state.showMap; mm.style.display = state.showMap ? '' : 'none'; }
  if (e.code === 'KeyJ' || e.code === 'KeyE') attackPress();
  if (e.code === 'KeyX' && !state.void && !cine) meleeArena.dodge(actor?.combat, state.yaw + Math.PI);
  if (e.code === 'KeyB' && DEV && !cine) spawnCombatDuel();
  if (e.code === 'KeyH') { player.hp = player.maxHp; player.hand = 0; updateHpBar(); updateHandHud(); log('恢复体力（手伤也包扎好了）'); }
});
addEventListener('mousedown', e => {
  if (pro && pro.active) { pro.onMouseDown(e); return; }
  if (!state.running || e.button !== 0) return;
  if (story.busy) { if (cineAdvance) cineAdvance(); return; }
  if (player.down) return;
  if (document.pointerLockElement === canvas) attackPress();
});
addEventListener('mouseup', e => { if (pro && pro.active) pro.onMouseUp(e); });
addEventListener('wheel', e => {
  if (!state.running || state.fp || (pro && pro.active)) return;
  // 第三人称拉远 / 拉近
  state.camDist = THREE.MathUtils.clamp((state.camDist || TP_DIST) + e.deltaY * 0.003, 1.8, 6);
}, { passive: true });
addEventListener('keyup', e => { keys[e.code] = false; if (pro && pro.active) pro.onKeyUp(e); });

const canvas = renderer.domElement;
let locked = false;
function lockPointer(){ try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(()=>{}); } catch(e){} }
canvas.addEventListener('click', () => { if (state.running && !locked) lockPointer(); });
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; });
document.addEventListener('mousemove', e => {
  if (!locked) return;
  state.yaw   -= e.movementX * 0.0022;
  state.pitch -= e.movementY * 0.0022;
  if (e.movementX || e.movementY) state.lookT = performance.now();   // 玩家正在自己转视角，镜头先不自动跟
  const [lo, hi] = state.fp ? PITCH_FP : PITCH_TP;
  state.pitch = Math.max(lo, Math.min(hi, state.pitch));
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  atmosphere.resize();
  if (voidFx) voidFx.resize();
  if (pro && pro.active) pro.resize();
});

const logEl = document.getElementById('log');
const DEBUG_HUD = /[?&]debug=1/.test(location.search);
function log(msg, cls) {
  const d = document.createElement('div');
  if (cls) d.className = cls;
  d.textContent = msg;
  logEl.appendChild(d);
  while (logEl.childElementCount > 9) logEl.removeChild(logEl.firstChild);
  // 正式画面不留一堆调试字：每条 7 秒后淡出（?debug=1 时保留）
  if (!DEBUG_HUD) {
    setTimeout(() => { d.style.transition = 'opacity .8s'; d.style.opacity = '0'; }, 7000);
    setTimeout(() => d.remove(), 7900);
  }
}
document.body.classList.toggle('dbg', DEBUG_HUD);
addEventListener('keydown', e => { if (e.code === 'F3') { e.preventDefault(); document.body.classList.toggle('dbg'); } });

// =========================================================================
//  WORLD DATA
// =========================================================================
const WORLD = { tileM: 4, cols: 168, rows: 96, worldW: 672, worldD: 384 };
const toSceneX = tx => tx - WORLD.worldW / 2;
const toSceneZ = ty => ty - WORLD.worldD / 2;

const buildingRoot = new THREE.Group();
scene.add(buildingRoot);

let buildings = [];              // { minX, maxX, minZ, maxZ, h }
let treeSpots = [];              // { x, z } — trunk positions, for colliders
let propBoxes = [];              // { minX, maxX, minZ, maxZ, h } — solid props
const grid = new Map();          // spatial bucket for collision
const CELL = 16;

function bucketKey(x, z) { return Math.floor(x / CELL) + ',' + Math.floor(z / CELL); }
function addToGrid(b) {
  const x0 = Math.floor(b.minX / CELL), x1 = Math.floor(b.maxX / CELL);
  const z0 = Math.floor(b.minZ / CELL), z1 = Math.floor(b.maxZ / CELL);
  for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
    const k = gx + ',' + gz;
    let a = grid.get(k);
    if (!a) { a = []; grid.set(k, a); }
    a.push(b);
  }
}

const texLoader = new THREE.TextureLoader();
const statusEl = document.getElementById('status');
const totalEl = document.getElementById('panels');

let worldArt = null;
let groundCover, lawnTufts = null, r17Canopy = null;   // R17: November twig / residual leaf layer
let r18 = null, r18LawnAt = null;   // R18: grime / greener crowns / debris (r18-grime.js)
let r20 = null;   // R20: UE approx (r20-ue.js)
let r21 = null;   // R21: reference approach (r21-ref.js)
let r22 = null;   // R22: procedural broadleaf trees (r22-trees.js)
let r23 = null;   // R23: shrubs / scatter / floor swaps (r23-look.js); leaf + wall parts read R23U in r22-trees / r18-grime
let r26 = null;   // R26: near foliage cull / wall rain runs / pale vegetation + stone chains / asphalt cap (r26-look.js); leaf + wall parts read R26K
let r27 = null;   // R27: carriageway scatter / grass / near-tree refill / leaf-mask re-assert (r27-look.js); tree parts read R27K
let r29 = null;   // R29: grade / asphalt / grass geometry + colour / pale / ground lawn layers / siding on top of R28 (r29-look.js)
let r30 = null;   // R30: road grain + tint / pale / ground lawn / in-place grass tuft rebuild on top of R29 (r30-look.js); composite parts in forest-atmosphere
let r31 = null;   // R31: road chain on top of R30 (r31-look.js); speck / pale parts in forest-atmosphere
let r33 = null;
let r34 = null;
let r35 = null;
let r36 = null;
let r37 = null;
let r38 = null;
let r39 = null;
let r40 = null;
let r41 = null;
let r42 = null;
let r28 = null;   // R28: composite post / asphalt / grass / stone / pale on top of R27 (r28-look.js); every term x R28KP[part]
let r25 = null;   // R25: stronger crown lift / 2-8 m near fade / wall grime x2-3 / deep-green shrubs + tufts, dark litter (r25-look.js)
let r24 = null;   // R24: landmark facade grime + shrub / tuft / litter swaps (r24-look.js); leaf parts read R24U in r22-trees
let terrain;
let woodland;
let forestTileAt;
let distantHills = null;   // R4 horizon hills
// R7 lawn slope shading (rewrite of the R5 hook that R6 had to disable). Chained after
// createGroundMaterial (forest-environment.js untouched) and scaled by that shader's own
// `lawn` mask (0 on forest floor / roads / paving / verges-on-paved-tiles).
//   shade = clamp(1 + gain * k * dot(N.xz, S.xz), 0.88, 1.12)
// N = geometric world normal from the vertex stage (normal attribute * mat3(modelMatrix)),
// so neither the litter normal map nor FLAT_SHADED / vNormal view-space conversion is involved.
// S.xz = unit horizontal sun azimuth (DAY_SUN points ground -> sun). dot(N.xz,S.xz) =
// sin(slope) * cos(azimuth to sun): sun-facing slopes > 1, lee slopes < 1, and the gain scales
// with slope by construction; flat lawn (N.xz = 0) is exactly 1.0. No height term (R5's
// hollow darkening changed flat-ish colour; dropped).
// Switches: ?slope=0 off (uniform 0, shader still built so it can be raised live),
// ?slope=1 default, ?slope=2 double gain (verification), ?slope=off skips the injection
// entirely (hard rollback). Live: window.__hkSlope = 0 | 1 | 2 (any 0..3).
const SLOPE_GAIN = 0.45;   // 10 deg sun-facing (sin 0.17) -> +7.8 %, 15 deg -> +11.6 %; k=2 hits the 0.88/1.12 clamp at ~7.6 deg
const SLOPE_Q = new URLSearchParams(location.search).get('slope');
const SLOPE_HOOK = SLOPE_Q !== 'off';
const SLOPE_USER = SLOPE_Q == null || SLOPE_Q === '' || !SLOPE_HOOK || !Number.isFinite(+SLOPE_Q) ? (SLOPE_HOOK ? 1 : 0) : Math.max(0, Math.min(3, +SLOPE_Q));
// R8: grass colour by grade / height on the same hook (lawn mask only, forest floor untouched): banks >~9 deg
// go dry straw, > ~14 deg and knoll crests show bare soil (noise-broken), hollows below -0.25 m go damp
// dark green, crests > 0.9 m a touch brighter. ?r8tint=0 (or window.__hkTint = 0) turns just this off.
const R8_TINT_Q = new URLSearchParams(location.search).get('r8tint');
const groundSlope = {
  user: SLOPE_USER, night: 0.35, hooked: false,
  k: { value: SLOPE_USER }, gain: { value: SLOPE_GAIN },
  tint: { value: R8_TINT_Q === '0' ? 0 : 1 },
  sun: { value: new THREE.Vector3(DAY_SUN.x, 0, DAY_SUN.z).normalize() },
  apply(day) {
    const d = day ? DAY_SUN : NIGHT_SUN;
    this.sun.value.set(d.x, 0, d.z).normalize();
    this.k.value = this.user * (day ? 1 : this.night);
  },
};
if (typeof window !== 'undefined') Object.defineProperty(window, '__hkSlope', {
  configurable: true,
  get: () => groundSlope.user,
  set: v => { groundSlope.user = Math.max(0, Math.min(3, +v || 0)); groundSlope.apply(daySky.visible); },
});
if (typeof window !== 'undefined') Object.defineProperty(window, '__hkTint', {
  configurable: true,
  get: () => groundSlope.tint.value,
  set: v => { groundSlope.tint.value = Math.max(0, Math.min(1.5, +v || 0)); },
});
function hookGroundSlope(m) {
  if (!SLOPE_HOOK) return;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  if (typeof prev !== 'function' || !prev.toString().includes('lawn')) return;   // texture fallback: no lawn mask
  m.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    if (!sh.fragmentShader.includes('float lawn =') || !sh.fragmentShader.includes('#include <emissivemap_fragment>')
        || !sh.vertexShader.includes('#include <beginnormal_vertex>')) return;   // anything unexpected: leave the ground stock
    const r8 = sh.vertexShader.includes('#include <begin_vertex>');
    sh.uniforms.uHkSlopeK = groundSlope.k; sh.uniforms.uHkSlopeGain = groundSlope.gain; sh.uniforms.uHkSun = groundSlope.sun; sh.uniforms.uHkTint = groundSlope.tint;
    // R9: the grade / height weights of the R8 tint are computed per vertex (vHkT = steep, wet, high, soil-by-grade);
    // the fragment keeps one value-noise octave (R8: two octaves, 8 hashes per lawn pixel, the biggest fragment in
    // the game). Flat lawn (grade 0, -0.25 m < y < 0.9 m) is still exactly untouched.
    const vT = r8 ? `
  {
    float hkGradeV = 1.0 - clamp(vHkSlopeN.y, 0.0, 1.0);   // 0.012 ~ 9 deg, 0.034 ~ 15 deg, 0.06 ~ 20 deg
    float hkYV = vHkWP.y;
    vHkT = vec4(smoothstep(0.012, 0.05, hkGradeV),
      smoothstep(-0.25, -1.3, hkYV) * (1.0 - smoothstep(-2.5, -4.0, hkYV)),
      smoothstep(0.9, 2.6, hkYV),
      smoothstep(0.03, 0.075, hkGradeV));
  }` : '';
    sh.vertexShader = 'varying vec3 vHkSlopeN;\nvarying vec3 vHkWP;\n' + (r8 ? 'varying vec4 vHkT;\n' : '') + sh.vertexShader.replace('#include <beginnormal_vertex>',
      '#include <beginnormal_vertex>\n  vHkSlopeN = normalize(mat3(modelMatrix) * objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vHkWP = (modelMatrix * vec4(transformed, 1.0)).xyz;' + vT);
    // R8 grass by grade / height (lawn mask only)
    const tint = r8 ? `
        float hkNz = hkR8Noise(vHkWP.xz * 0.8);                  // R9: one octave (R8: 0.45 x 0.6 + 1.7 x 0.4)
        float hkSoil = clamp(vHkT.w * smoothstep(0.35, 0.75, hkNz)
          + smoothstep(1.7, 2.6, vHkWP.y) * smoothstep(0.55, 0.85, hkNz), 0.0, 1.0);
        vec3 hkC = diffuseColor.rgb;
        hkC *= mix(vec3(1.0), vec3(1.16, 1.04, 0.66), vHkT.x * 0.7);
        hkC *= mix(vec3(1.0), vec3(0.72, 0.88, 0.70), vHkT.y * 0.8);
        hkC *= 1.0 + 0.09 * vHkT.z;
        hkC = mix(hkC, vec3(0.20, 0.135, 0.085) * (0.8 + 0.4 * hkNz), hkSoil * 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, hkC, hkL * uHkTint);` : '';
    sh.fragmentShader = (r8 ? 'varying vec4 vHkT;\n' : '') + `uniform float uHkSlopeK;
uniform float uHkSlopeGain;
uniform vec3 uHkSun;
uniform float uHkTint;
varying vec3 vHkSlopeN;
varying vec3 vHkWP;
float hkR8Hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float hkR8Noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hkR8Hash(i), hkR8Hash(i + vec2(1.0, 0.0)), f.x), mix(hkR8Hash(i + vec2(0.0, 1.0)), hkR8Hash(i + vec2(1.0, 1.0)), f.x), f.y); }
` + sh.fragmentShader.replace('#include <emissivemap_fragment>', `{
        vec3 hkN = normalize(vHkSlopeN);
        float hkFace = dot(hkN.xz, uHkSun.xz);
        float hkShade = clamp(1.0 + uHkSlopeGain * uHkSlopeK * hkFace, 0.88, 1.12);
        float hkL = clamp(lawn, 0.0, 1.0);${tint}
        diffuseColor.rgb *= mix(1.0, hkShade, hkL);
      }
      #include <emissivemap_fragment>`);
  };
  m.customProgramCacheKey = function () { return prevKey.call(this) + '|hk-r9-slope'; };   // R9 cache bump (was hk-r8-slope)
  m.needsUpdate = true;
  groundSlope.hooked = true;
}

// R4 terrain: rings of hill silhouettes past the map edge so the horizon is not a
// dead-flat line. Fog-free, in the horizon-haze colour, one draw call (R8: 3 rings, ~1540 tris
// desktop, ~770 touch). Day only (applyPalette); ?hills=0 or ?terrain=0 leaves it out.
function buildDistantHills() {
  const segs = coarsePointer ? 128 : 256;
  const hw = WORLD.worldW / 2, hd = WORLD.worldD / 2;
  // R8: three ridgelines, all inside the 1600 m far plane from anywhere in town. R6 (16-42 / 30-75 m at
  // 380 / 620 m pad) stayed under the street trees / treeline from spawn (~2-3 deg); these clear it
  // (~5-12 deg from Maple St). Near ridge is a darker blue-green, far ones step toward the haze but stay
  // darker than the fog so they read as land, not a white wall.
  // R14 (white band, hills layer): the hills are fog:false MeshBasic, their colours only pass the composite ACES
  // (three's ACESFilmic pre-scales by exposure / 0.6, mid values come out LIGHTER than the hex). Offline model
  // (combat_overhaul/outdoor_aaa/band_tone_r14.mjs): near / mid / far ridge 0x55705f / 0x66838f / 0x7491a8 -> L 101 / 130 / 150,
  // foot (75 % ground haze) -> L 117, while the far treeline in front sits at L 45-90; R13 never touched them (hkBand A/B
  // only moves fog / mist / sky haze / hill foot, hence 111 vs 112). col14 = the same hues scaled in linear to land at
  // L 78 / 92 / 104 (every ridge under the low sky, L >= 122, still stepping lighter with distance); the foot is 60 %
  // ridge + 40 % ground haze (~L 97) instead of 25 / 75. Geometry / fog / sky unchanged.
  const layers = [
    { pad: 230, h0: 34, h1: 88, col: 0x55705f, col14: 0x465d4e, seed: 1.3, rough: 1.0 },   // R10: bluer value steps toward the sky,
    { pad: 450, h0: 62, h1: 138, col: 0x66838f, col14: 0x506771, seed: 4.1, rough: 0.8 },  // far ridge no longer ~ the fog colour
    { pad: 690, h0: 95, h1: 196, col: 0x7491a8, col14: 0x586f81, seed: 7.7, rough: 0.6 },
  ];
  const pos = [], col = [], idx = [], c = new THREE.Color(), ridgeCols = [];
  const hillCol = (L, fogHex, foot, r14) => foot
    ? (r14 ? c.setHex(fogHex).lerp(new THREE.Color(L.col14), 0.60) : c.setHex(fogHex).lerp(new THREE.Color(L.col), 0.25))
    : c.setHex(r14 ? L.col14 : L.col);
  for (const L of layers) {
    const start = pos.length / 3;
    for (let s = 0; s <= segs; s++) {
      const a = s / segs * Math.PI * 2;
      const x = Math.cos(a) * (hw + L.pad), z = Math.sin(a) * (hd + L.pad);
      // R8: broad swells + ridged (1-|sin|) crests at co-prime harmonics (seamless around the ring): no straight runs
      const broad = 0.5 + 0.5 * (0.6 * Math.sin(a * 3 + L.seed) + 0.4 * Math.sin(a * 5 + L.seed * 2.1));
      const ridge = (1 - Math.abs(Math.sin(a * 8 + L.seed * 1.7))) ** 2 * 0.5 + (1 - Math.abs(Math.sin(a * 13 + L.seed * 2.9))) ** 2 * 0.3
        + (1 - Math.abs(Math.sin(a * 29 + L.seed * 0.7))) ** 2 * 0.2;
      const n = Math.min(1, 0.62 * broad + 0.38 * L.rough * ridge + 0.05 * Math.sin(a * 61 + L.seed));
      pos.push(x, -8, z, x, L.h0 + (L.h1 - L.h0) * n, z);
      hillCol(L, DAY.fog, true, HILLS_R14); col.push(c.r, c.g, c.b);   // R5: foot melts into the horizon haze (R10: 25 % ridge colour; R13: DAY.fog = ground haze; R14: 60 % ridge)
      ridgeCols.push(L);
      hillCol(L, DAY.fog, false, HILLS_R14); col.push(c.r, c.g, c.b);     // ridge reads as a darker aerial-perspective silhouette
    }
    for (let s = 0; s < segs; s++) { const i = start + s * 2; idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: true, side: THREE.DoubleSide }));
  m.name = 'distant hills'; m.frustumCulled = false;
  // R13: repaint the foot vertices (even index of each column) for a new haze colour (window.hkBand A/B)
  // R14: foot + ridge (odd index) for the R13 / R14 palette too (window.hkHills14 A/B)
  m.userData.r14 = HILLS_R14;
  m.userData.paint = (fogHex, r14 = m.userData.r14) => {
    m.userData.r14 = r14;
    const C = g.attributes.color;
    for (let i = 0; i < ridgeCols.length; i++) {
      hillCol(ridgeCols[i], fogHex, true, r14); C.setXYZ(i * 2, c.r, c.g, c.b);
      hillCol(ridgeCols[i], fogHex, false, r14); C.setXYZ(i * 2 + 1, c.r, c.g, c.b);
    }
    C.needsUpdate = true;
  };
  m.userData.paintFoot = fogHex => m.userData.paint(fogHex);
  return m;
}

function surfaceY(x, z) {
  return terrain?.heightAt(x, z) ?? 0;
}

function nearFootprint(footprints, x, z, margin) {
  return footprints.some(box =>
    x + margin > box.minX && x - margin < box.maxX && z + margin > box.minZ && z - margin < box.maxZ);
}

// =========================================================================
//  启动分两段（序章先行）
//   core  ：渲染器 / 场景 / 相机（模块顶层已建）+ 序章演员的扫描和主角动作 → 马上能进序章
//   world ：地面 / 建筑 / 植被 / NPC / 物理碰撞体（buildWorld）
//  新游戏 / ?prologue=1 / ?act1= 只等 core，world 在后台建（buildWorldInBackground），建完 worldReady；
//  其它路径（老存档、DEV、autostart=1）照旧：boot() 把世界整个建完才算就绪。
//  window.__bootTiming：各节点距页面导航开始的毫秒数（截图脚本读）
// =========================================================================
const PROLOGUE_SCANS = ['eleven', 'brenner', 'carla', 'claudia', 'eric'];   // prologue.js 里 new Actor(...) 用到的
window.__bootTiming = { coreMs: null, prologueMs: null, worldMs: null };
function bootMark(label, key) {
  if (window.__bootTiming[key] != null) return;
  const ms = Math.round(performance.now());
  window.__bootTiming[key] = ms;
  console.log(`[boot] ${label} @ ${ms} ms`);
}
let worldReady = false, worldPromise = null, pendingHome = null, worldWaitEl = null, worldStatus = '';

async function boot() {
  loadStory();                      // 提前：要不要先进序章得看存档（原来在 loadScans 之后；只读 localStorage）
  const qs = new URLSearchParams(location.search);
  const direct = qs.get('act1') || qs.get('prologue') === '1';
  willSkipWorld = !!direct || (!DEV && !story.done.has('m00') && story.done.size === 0 && qs.get('autostart') !== '1');
  if (willSkipWorld) {
    // core：只载序章演员（?act1= 直接进关卡要所有人，全载）；世界几何交给 buildWorldInBackground
    statusEl.textContent = '载入真人角色…';
    await loadScans(qs.get('act1') ? null : PROLOGUE_SCANS);
    statusEl.textContent = '就绪 — 点击开始';
    return;
  }
  await buildWorld(false);
  onWorldReady(false);
}

function setDefaultMarker() {
  const nc = nextMission(story.done);
  if (nc && !story.marker) {
    story.marker = { x: nc.marker.x, z: nc.marker.z, label: nc.marker.label, missionId: nc.id };
    refreshObjective();
  }
}

function onWorldReady(bg) {
  worldReady = true;
  bootMark('worldReady', 'worldMs');
  if (!bg) return;                  // 前台路径：boot().then 照旧接着跑
  // 后台建完：补跑 boot().then 里跟世界有关的那部分（worldPromise 只建一次，这里也只跑一次）
  refreshObjective();
  setDefaultMarker();
  showWorldWait(false);
  log('霍金斯世界已在后台建好');
}

function buildWorldInBackground() {
  if (!worldPromise) {
    // 让序章先出两帧（建场景 / 编着色器）再开始抢主线程
    worldPromise = new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 200))))
      .then(() => buildWorld(true))
      .then(() => onWorldReady(true))
      .catch(err => {
        console.error(err);
        log('霍金斯载入失败: ' + err.message, 'err');
        worldStatus = '载入失败: ' + err.message;
        showWorldWait(true);
      });
  }
  return worldPromise;
}

function whenWorld(fn) {
  if (worldReady) return fn();
  buildWorldInBackground().then(() => { if (worldReady) fn(); });
}

// 退出序章 / 关卡回霍金斯时世界还没建完：黑场 + 载入提示盖住空场景，建完自动撤掉（frame() 里每帧调）
function showWorldWait(on) {
  if (on && !worldWaitEl) {
    worldWaitEl = document.createElement('div');
    worldWaitEl.id = 'worldWait';
    Object.assign(worldWaitEl.style, {
      position: 'fixed', inset: '0', zIndex: '9000', display: 'none', alignItems: 'center', justifyContent: 'center',
      background: '#000', color: '#cfd6d0', font: '15px/1.5 system-ui, sans-serif', letterSpacing: '.08em', pointerEvents: 'none',
    });
    document.body.appendChild(worldWaitEl);
  }
  if (!worldWaitEl) return;
  const disp = on ? 'flex' : 'none';
  if (worldWaitEl.style.display !== disp) worldWaitEl.style.display = disp;
  const t = '霍金斯载入中…' + (worldStatus ? ' · ' + worldStatus : '');
  if (on && worldWaitEl.textContent !== t) worldWaitEl.textContent = t;
}

// bg = true：后台建（序章 / 关卡正在跑）。进度写到载入提示而不是开始界面，重活之间让出主线程
async function buildWorld(bg) {
  const setStatus = t => { if (bg) worldStatus = t; else statusEl.textContent = t; };
  const breathe = () => (bg ? new Promise(r => setTimeout(r, 0)) : null);
  const scansP = bg ? loadScans() : null;   // 后台：剩下的人物和世界几何并行下载（第一幕要用）
  setStatus('读取霍金斯世界数据…');
  const data = LEGACY_WORLD
    ? await fetch('./assets/world/world3d.json').then(r => r.json())
    : HMAP.generateWorldData();
  if (!LEGACY_WORLD && TERRAIN_R4) data.townHeight = HMAP.makeTownRelief();   // R4 lawn swells / ditches / forest banks
  Object.assign(WORLD, {
    tileM: data.tileM, cols: data.cols, rows: data.rows,
    worldW: data.worldW, worldD: data.worldD,
  });
  setStatus('载入地面贴图…');

  // The stitched artwork locates the roads, water and terrain on the map.
  // The ground uses a de-redded copy (hawkins_ground.png): the 2D map paints
  // building footprints red, which reads on the ground as flat red slabs.
  // The minimap keeps the original artwork, so buildings still show there.
  // (New layout: ground colour, minimap and Z map are all drawn from
  // hawkins-map.js, so they are the same picture of the same town.)
  const hkArt = LEGACY_WORLD ? null : makeHawkinsArt();
  worldArt = hkArt
    ? new THREE.CanvasTexture(hkArt.groundArt)
    : await new Promise((res, rej) => texLoader.load(data.groundArt || data.art, res, undefined, rej));
  worldArt.colorSpace = THREE.SRGBColorSpace;
  worldArt.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  worldArt.wrapS = worldArt.wrapT = THREE.ClampToEdgeWrapping;

  const cover = createGroundCoverage(data);
  forestTileAt = (x, z) => cover.sampleCover(x, z) && !nearFootprint(buildings, x, z, 1.2);
  terrain = createForestTerrain(data, cover);
  if (terrain.relief) log(`地形 R4：起伏 ${terrain.relief.min}..${terrain.relief.max} m · ${terrain.relief.vertices}/${terrain.relief.of} 顶点`);
  const groundMat = await createGroundMaterial(renderer, worldArt, data, cover, coarsePointer);
  // R7: slope shading back on (rewritten, world normal from the vertex stage; ?slope=off skips it)
  hookGroundSlope(groundMat);
  if (R29_ON) hookGround29(groundMat);   // R29: lawn leaf / straw / stroke / grit layers + lawn normal map x hkR29 (?r29=0: not hooked)
  if (R30_ON) hookGround30(groundMat);   // R30: leaf drift / single leaf mid olive-brown + tuft self-shadow 0.85 -> 0.50 x hkR30 (after R29's hook; ?r30=0: not hooked)
  // R7: rt shade sky-fill on the ground, weighted (1 - forest): lawn + paving only, forest floor untouched
  if (typeof groundMat.onBeforeCompile === 'function' && groundMat.onBeforeCompile.toString().includes('forest')) outdoorRT.hookShade(groundMat, 'forest');
  const ground = new THREE.Mesh(terrain.geometry, groundMat);
  ground.name = 'Hawkins ground';
  ground.receiveShadow = true;
  scene.add(ground);
  await breathe();

  groundCover = createForestGroundCover({
    sampleCover: forestTileAt,
    surfaceY,
    minX: -WORLD.worldW / 2, maxX: WORLD.worldW / 2,
    minZ: -WORLD.worldD / 2, maxZ: WORLD.worldD / 2,
    coarse: coarsePointer,
  });
  scene.add(groundCover.group);
  await breathe();
  // R11: instanced grass tufts on the town lawns only (hawkins-map lawn mask; 2 draw calls, ring around the camera)
  if (!LEGACY_WORLD && LAWN_TUFTS) {
    const lawnMask = HMAP.makeLawnMask(1);
    r18LawnAt = lawnMask.at;   // R18 debris: lawn-edge cells
    lawnTufts = createLawnTufts({ lawnAt: lawnMask.at, surfaceY, coarse: coarsePointer,
      // R15: denser / wider ring, wind, leaf litter under the street trees, foundation shrubs (lists fill later)
      r15: { U: R15U, T: R15T, on: () => R15U.value > 0.5, trees: () => treeSpots, buildings: () => buildings },
      r16: { U: R16U, on: () => R16U.value > 0.5 },   // R16: wide bent bright-tipped blades, clumped tussocks
      r17: { U: R17U, on: () => R17U.value > 0.5 } });   // R17: dense inner ring, 12-blade clump tufts with straw blades
    lawnTufts.stats.maskOpenM2 = lawnMask.open;
    scene.add(lawnTufts.group);
    if (typeof window !== 'undefined') window.__lawnTufts = lawnTufts;
    log(`草坪草叢 R12：遮罩 ${lawnMask.open} m² · 半徑 ${lawnTufts.stats.radius} m · 間距 ${lawnTufts.stats.spacing} m · 2 draw calls`);
    if (terrain && terrain.slopeLimit) log(`地形坡度上限 R12：${JSON.stringify(terrain.slopeLimit)}`);
  }

  // a skirt so the horizon does not show the void past the map edge
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x8e9c94, roughness: 1 });
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.worldW + 4000, WORLD.worldD + 4000), skirtMat);
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.y = -0.6;
  skirt.name = 'skirt';   // R14 iso layer
  scene.add(skirt);
  if (!LEGACY_WORLD && HILLS_R4) { distantHills = buildDistantHills(); distantHills.visible = daySky.visible; scene.add(distantHills); }

  setStatus(`生成 ${data.buildings.length} 栋建筑…`);
  // City roads as geometry (asphalt + centre dashes + curbs). This only
  // adds meshes on top of the road tiles; the forest ground is untouched.
  buildCity(data);
  await breathe();
  if (LEGACY_WORLD) buildRoads(scene, data);
  else {
    // roads, sidewalks, lots, props, landmark stand-ins / GLBs, far woods
    hk = buildHawkins(scene, { renderer, surfaceY, coarse: coarsePointer, wallSurface, roofSurface, buildingRoot, art: hkArt });
    setStatus('载入霍金斯地标模型…');
    await hk.ready;              // landmark GLBs (assets/town/manifest.json) decide their own colliders
    for (const c of hk.colliders) {
      const rec = { minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, h: c.h, y: c.y || surfaceY((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2) };
      if (c.h >= 2.5 && (c.maxX - c.minX) * (c.maxZ - c.minZ) > 6) buildings.push(rec); else propBoxes.push(rec);
      addToGrid(rec);
    }
    if (mapc.width / mapc.height !== WORLD.worldW / WORLD.worldD) { mapc.width = 1100; mapc.height = Math.round(1100 * WORLD.worldD / WORLD.worldW); }
    outdoorRT.attach(hk.root, hk.materials);   // R4: wet roads, water, env on cars / glass, foot AO; R7b: shade on GLB facades only
    outdoorRT.attach(buildingRoot, null, { shade: 'building' });   // R7: merged house walls / roofs get the shade sky-fill
    // R7b: parked Tripo cars stream in after boot; hook them when they land (info().vehicles.state)
    if (hk.vehiclesReady) outdoorRT.trackVehicles(hk.vehiclesReady.then(() => outdoorRT.attach(hk.root, hk.materials))).catch(e => console.warn('rt vehicles', e));
    log(`霍金斯布局：${HMAP.info().houses} 栋住宅 · ${HMAP.info().landmarks} 处地标 · ${hk.colliders.length} 个碰撞体`);
  }
  // No water surface: every non-road tile is grass, so the lake quads that
  // used to sit on the ground are gone (buildWater removed).
  buildProps(data);
  buildLoose(data);
  await breathe();
  const solidFootprints = buildings.concat(propBoxes, looseFoot);
  woodland = createWoodland(scene, data, {
    coarse: coarsePointer,
    sampleCover: forestTileAt,
    surfaceY,
    blocked: (x, z, margin) => nearFootprint(solidFootprints, x, z, margin),
    nearBuilding: (x, z, margin) => nearFootprint(buildings, x, z, margin),
    r16: () => R16U.value > 0.5,   // R16: fuller far leaf-card LODs
    r17: () => R17U.value > 0.5,   // R17: smaller, more far leaf cards (no hanging curtain)
    r22: () => !!r22 && R22U.value > 0.5, r22Files: R22_FILES,   // R22: GLB oak/elm crowns hidden while the procedural trees are on
  });
  treeSpots = woodland.trunks;
  for (const { x, z, radius } of treeSpots) {
    addToGrid({ minX: x - radius, maxX: x + radius, minZ: z - radius, maxZ: z + radius, h: 3 });
  }

  await breathe();
  spawnPlayer(data);
  setStatus('载入真人角色…');
  await Promise.all([scansP || loadScans(), woodland.ready]);
  addCanopyLighting(scene.getObjectByName('Hawkins woodland'), canopyDaylight);
  addCanopyLighting(hk?.root.getObjectByName('far woods'), canopyDaylight, true);
  hookR15Trees(scene.getObjectByName('Hawkins woodland'));   // R15: crown depth / clumps / wind / bark (gate R15U)
  r17Canopy = createR17Canopy({ trees: () => woodland.trees, coarse: coarsePointer, U: R17U, T: R15T });   // R17: twigs + residual leaf clumps
  scene.add(r17Canopy.group);
  if (R18_ON) r18 = installR18({ scene, hkRoot: hk?.root, hkMaterials: hk?.materials, buildingRoot, woodlandRoot: scene.getObjectByName('Hawkins woodland'),
    ground: scene.getObjectByName('Hawkins ground'), vehiclesReady: hk?.vehiclesReady, buildings: () => buildings, trees: () => woodland.trees,
    treeSpots: () => treeSpots, lawnAt: r18LawnAt || (LEGACY_WORLD ? null : HMAP.makeLawnMask(1).at), surfaceY, coarse: coarsePointer });   // R18: grime + greener crowns + debris
  if (r18) scene.add(r18.group);   // ?r18=0 at boot = not installed at all (exact R17 programs); hkR18(0) live = same frame A/B
  if (R20_ON) r20 = installR20({ scene, sunDir: DAY_SUN, surfaceY, buildings: () => buildings, treeSpots: () => treeSpots,
    lawnAt: r18LawnAt, coarse: coarsePointer, renderer });   // R20: Lumen/Substrate/SSS/MegaLights/PCG approx
  if (r20) scene.add(r20.group);   // ?r20=0 at boot = not installed; hkR20(0) live = same frame A/B vs R19
  if (R21_ON) r21 = installR21({ scene, sunDir: DAY_SUN, surfaceY, buildings: () => buildings, trees: () => woodland.trees,
    lawnAt: r18LawnAt, coarse: coarsePointer, canopy: !R22_ON,   // R22 on at boot: no big R21 disc canopy cards
    lights: { hemi, fill, sun, day: DAY, isDay: () => daySky.visible } });   // R21: brighter/denser/dappled/props
  if (r21) scene.add(r21.group);   // ?r21=0 at boot = not installed; hkR21(0) live = same frame A/B vs R20
  if (R22_ON) {   // R22: procedural trees replace the GLB oak/elm crowns + the R21 disc cards; ?r22=0 at boot = not installed (R21 look)
    const treeFar = data.treeFar ? (coarsePointer ? data.treeFar * 0.8 : data.treeFar) : (coarsePointer ? 112 : 152);   // = woodland.update far
    r22 = installR22({ woodland, kit: buildR22Kit({ coarse: coarsePointer, time: R15T }), coarse: coarsePointer, far: treeFar, sunDir: DAY_SUN,
      r21Canopy: build => (r21 ? r21.canopy(build) : null), r17Group: () => (r17Canopy ? r17Canopy.group : null) });
    scene.add(r22.group);
    log(`R22：${Object.values(r22.info().trees).reduce((a, b) => a + b, 0)} 棵程序化闊葉樹（GLB 橡樹/榆樹樹冠與 R21 圓盤葉卡已關）`);
  }
  if (R23_ON) {   // R23 after R20 / R21 / R22 (needs their scatter / shrub meshes and the R22 leaf atlas); ?r23=0 at boot = not installed
    r23 = installR23({ r20, r21, lawn: lawnTufts, atlas: r22 ? r22.atlas : null, coarse: coarsePointer });
    const i23 = r23.info();
    log(`R23：灌木 ${i23.shrubs} 叢改葉簇 · 散佈物 ${i23.swaps} 組換幾何 · 草/灌木暗面補環境色（?r23=0 / hkR23(0) 回 R22）`);
    if (R24_ON) {   // R24 after R23 (swaps on top of R23's geometry; landmark GLBs are re-scanned in update while they load)
      r24 = installR24({ scene, r23, r21, coarse: coarsePointer });
      if (r24) { const i24 = r24.info(); log(`R24：灌木/草/落葉換形 ${i24.geoSwaps + i24.shrubSwaps} 組 · 地標牆灰 ${i24.hooked.wall} 材質（?r24=0 / hkR24(0) 回 R23）`); }
      if (R25_ON && r24) {   // R25 after R24 (fills s.b25 in R24's swap lists + colour chains; leaf / wall / ground parts read R25K)
        r25 = installR25({ scene, r24, r21, lawn: lawnTufts, coarse: coarsePointer });
        if (r25) { const i25 = r25.info(); log(`R25：換形 ${i25.b25.geo + i25.b25.shrub} 組 · 顏色鏈 ${i25.hooked.length} 材質 · 葉卡淡出 2-8 m · 牆灰×2-3（?r25=0 / hkR25(0) 回 R24）`); }
        if (R26_ON && r25) {   // R26 after R25 (colour chains run after R25's; leaf / bark / wall parts read R26K)
          r26 = installR26({ scene, r20, r21, r24, lawn: lawnTufts });
          if (r26) { const i26 = r26.info(); log(`R26：近鏡頭葉簇剔除 6-18 m · 牆灰雨痕/濺泥 · 顏色鏈 ${i26.hooked.length} 材質 · 路面白斑壓制（?r26=0 / hkR26(0) 回 R25）`); }
          if (R27_ON && r26) {   // R27 after R26 (chains run after R26's; tree parts read R27K; carriageway = asphalt roads of hawkins-map)
            const r27RoadAt = LEGACY_WORLD ? null : (x, z) => { const d = HMAP.roadDist(x, z, rd => (HMAP.ROAD_KINDS[rd.kind] || {}).surf === 'asphalt').d; return d < -0.7 ? 1 : d > 0.15 ? 0 : (0.15 - d) / 0.85; };
            r27 = installR27({ scene, r18: r18 ? r18.group : null, r20, r21, lawn: lawnTufts, roadAt: r27RoadAt, post: v => { if (atmosphere.isoRaw) atmosphere.isoRaw.value = v ? 1 : 0; } });
            if (r27) { const i27 = r27.info(); log(`R27：散佈石/葉離車道+收陰影 · 草深綠矮彎 · 近樹 5-10 m 回補 · 顏色鏈 ${i27.hooked.length} 材質（?r27=0 / hkR27(0) 回 R26）`); }
            if (R28_ON && r27) {   // R28 after R27 (chains on top of every R27 chained material; hard-surface mask on hk:concrete / walk / ...)
              r28 = installR28({ scene, postInfo: atmosphere.r28Info || null });
              if (r28) { const i28 = r28.info(); log(`R28：路面亮斑低通+後處理地面雪斑壓制/高光軟肩 · 草彎葉深綠 · 石暗小扁 · 顏色鏈 ${i28.hooked.length} 材質（?r28=0 / hkR28(0) 回 R27）`); }
              if (R29_ON && r28) {   // R29 after R28 (chains on top of every R28-chained material; grass geometry swaps re-asserted after R24's)
                r29 = installR29({ scene, lawn: lawnTufts, r21, r24, postInfo: atmosphere.r29Info || null, iso: atmosphere.isoRaw || null, coarse: coarsePointer });
                if (r29) { const i29 = r29.info(); log(`R29：grade 地面局部均值壓亮+對比減+暗部抬+軟肩 · 瀝青高頻 · 細彎草葉幾何 · pale 草坪層 · 牆板舊木 · 鏈 ${i29.hooked.length} 材質（?r29=0 / hkR29(0) 回 R28）`); }
                if (R30_ON && r29) {   // R30 after R29 (chains on top of every R29-chained material; R29 tuft geometries rebuilt in place)
                  r30 = installR30({ scene, lawn: lawnTufts, r21, r24, postInfo: atmosphere.r30Info || null, coarse: coarsePointer });
                  if (r30) { const i30 = r30.info(); log(`R30：路面去藍+顆粒 · 草坪底色（pale 根因）· pale 軟膝+少暗斑 · 草叢減面 · 鏈 ${i30.hooked.length} 材質（?r30=0 / hkR30(0) 回 R29）`); }
                  if (R31_ON && r30) {   // R31 after R30 (chains on top of every R30-chained hk:asphalt material)
                    r31 = installR31({ postInfo: atmosphere.r31Info || null });
                    if (r31) { const i31 = r31.info(); log(`R31：路面亮度回抬一半+顆粒降對比 · 去藍類雪斑局部壓 · 受光草坪 pale 肩 · 鏈 ${i31.hooked.length} 材質（?r31=0 / hkR31(0) 回 R30）`); }
                    if (R33_ON && r31) {
                      r33 = installR33({ groundMat, postInfo: atmosphere.r33Info || null });
                      if (r33) log(`R33：路面顆粒 · 近景散佈物縮小 · 草坪亮部壓低 · 鏈 ${r33.info().hooked.length} 材質（?r33=0 / hkR33(0) 回 R31）`);
                      if (R34_ON && r33) { r34 = installR34(); if (r34) log(`R34：顆粒 hf 回抬 · 鏈 ${r34.info().hooked.length} 材質（?r34=0 / hkR34(0) 回 R33）`); }
                      if (R35_ON && r34) {
                        r35 = installR35();
                        if (r35) log(`R35：路面顆粒增益與細粒頻率提高 · 鏈 ${r35.info().hooked.length} 材質（?r35=0 / hkR35(0) 回 R34）`);
                        if (R36_ON && r35) {
                          r36 = installR36({ scene });
                          if (r36) log(`R36：路面中間調提亮 · 人行道壓暗 · 鏈 ${r36.info().hooked.length} 材質（?r36=0 / hkR36(0) 回 R35）`);
                          if (R37_ON && r36) {
                            r37 = installR37({ scene });
                            if (r37) log(`R37：瀝青修補與裂縫 · 人行道伸縮縫 · 鏈 ${r37.info().hooked.length} 材質（?r37=0 / hkR37(0) 回 R36）`);
                            if (R38_ON && r37) {
                              r38 = installR38({ scene });
                              if (R39_ON && r38) {
                                r39 = installR39({ scene });
                                if (R40_ON && r39) {
                                  r40 = installR40({ scene });
                                  if (R41_ON && r40) {
                                    r41 = installR41({ scene });
                                    if (R42_ON && r41) {
                                      r42 = installR42({ scene });
                                    }
                                  }
                                }
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  applyR15TreeEmissive(R15U.value > 0.5);
  log(`植被：${treeSpots.length} 棵乔木 · 林下草丛与蕨类`);
  buildActor(story.hero);
  initParticles();
  initGunFx(scene);
  await breathe();
  spawnNPCs(6);
  updateHpBar();
  setStatus('就绪 — 点击开始');
  log(`世界载入：${data.cols}×${data.rows} 格 / ${data.buildings.length} 栋建筑 / ${data.roadCount || data.roads.length} 条道路格`);
  // 后台建世界期间 switchHero 过（序章 / 关卡退出）：spawnPlayer 把位置放回了地图起点，补挪到主角家
  if (pendingHome) { pendingHome = null; if (HEROES[story.hero]) teleportHome(story.hero); }
  initPhysics();   // physics 要 buildings / treeSpots：仍在世界建完之后；之前 physReady=false 走网格碰撞
}

// Rapier boots in the background: the WASM module is 3.4 MB of base64 and
// compiling it costs a second or two, which must not stall the first frame.
// Until it resolves, updatePlayer keeps using the hand-written gravity and
// 2D grid, so the two paths have to agree on what state.pos means — both are
// feet-on-ground world units.
let physReady = false;
async function initPhysics() {
  try {
    const info = await physics.init({ start: state.pos, terrain });
    for (const b of buildings) physics.addStaticBox(b.minX, 0, b.minZ, b.maxX, b.h, b.maxZ);
    // Tree trunks and solid props were visual-only before — the player walked
    // straight through every trunk and trash can. Give them colliders too.
    for (const { x, y, z, radius } of treeSpots) {
      physics.addStaticBox(x - radius, y - 0.15, z - radius, x + radius, y + 3, z + radius);
    }
    for (const p of propBoxes) physics.addStaticBox(p.minX, p.y, p.minZ, p.maxX, p.y + p.h, p.maxZ);
    physics.setPlayerPosition(state.pos.x, state.pos.y, state.pos.z);
    physReady = true;
    log(`物理：Rapier ${info.version} · ${buildings.length} 栋建筑 + ${treeSpots.length} 棵树 + ${propBoxes.length} 个物件碰撞体`);
  } catch (err) {
    console.warn('Rapier 初始化失败，回退到网格碰撞', err);
    log('物理引擎未启用 — 使用简化碰撞', 'warn');
  }
}

// =========================================================================
//  SHARED GEOMETRY BUILDER
//
//  Every building is one merged mesh: a wall body, a gable or flat roof, and a
//  cornice. Merging keeps the whole city at two draw calls while each house
//  still gets its own pitch, height and palette — which is what separates this
//  from a field of identical boxes.
// =========================================================================
class GeoAcc {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.col = []; }

  // `uvFace(i)` receives the vertex index within the (non-indexed) geometry
  // and returns a [u, v] pair, so each face can sample a different atlas cell.
  add(geo, matrix, color, uvFace) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    const v = new THREE.Vector3(), nv = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      this.pos.push(v.x, v.y, v.z);
      nv.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.nrm.push(nv.x, nv.y, nv.z);
      const t = uvFace ? uvFace(i, u.getX(i), u.getY(i)) : [u.getX(i), u.getY(i)];
      this.uv.push(t[0], t[1]);
      this.col.push(color.r, color.g, color.b);
    }
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

// =========================================================================
//  FACADE AND ROOF TEXTURES
//
//  Every texture below is drawn to cover exactly one 3.6 m square in the
//  world, and is tinted per building by the vertex colour, so a single set of
//  grey-scale patterns yields any number of paint colours. Walls and roofs are
//  separate material families (one draw call each per pattern) rather than an
//  atlas, because tiling a sub-rect of an atlas needs a custom shader and its
//  mip level jumps at every cell seam — with real textures the GPU filters
//  them for free.
//
//    walls: clapboard · brick · stucco · board & batten · cedar shake
//    roofs: asphalt · architectural shingle · standing seam · wood shingle · slate
//
//  A house additionally gets a porch, a chimney, steps and a door, so shape
//  carries as much of the variety as the surface does.
// =========================================================================
const TILE_M = 3.6;                  // metres covered by one wall/roof tile

// deterministic per-building pseudo-random stream
function hash32(n) {
  n = (n ^ 61) ^ (n >>> 16);
  n = n + (n << 3);
  n = n ^ (n >>> 4);
  n = Math.imul(n, 0x27d4eb2d);
  n = n ^ (n >>> 15);
  return n >>> 0;
}
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function noiseFill(g, x, y, w, h, amount, alpha) {
  const img = g.getImageData(x, y, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, x, y);
}

// One storey of wall in a given finish, with a window centred.
function drawWall(g, ox, oy, S, kind, opts = {}) {
  const { windows = 1, glass = false, boards = 0 } = opts;
  g.save();
  g.beginPath(); g.rect(ox, oy, S, S); g.clip();
  g.translate(ox, oy);

  // ---- base surface
  if (kind === 'clapboard') {
    g.fillStyle = '#efece4'; g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 12) {
      g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(0, y, S, 2);
      g.fillStyle = 'rgba(255,255,255,0.30)'; g.fillRect(0, y + 2, S, 1);
    }
  } else if (kind === 'brick') {
    g.fillStyle = '#e8e2d8'; g.fillRect(0, 0, S, S);   // mortar
    const bw = 30, bh = 13;
    for (let row = 0, y = 0; y < S; y += bh, row++) {
      const off = (row % 2) * (bw / 2);
      for (let x = -bw; x < S; x += bw) {
        const v = 235 + Math.floor(Math.random() * 18);
        g.fillStyle = `rgb(${v},${Math.round(v * 0.96)},${Math.round(v * 0.9)})`;
        g.fillRect(x + off + 1.5, y + 1.5, bw - 3, bh - 3);
      }
    }
  } else if (kind === 'stucco') {
    g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) {
      const r = Math.random() * 2.2;
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.07})`;
      g.beginPath(); g.arc(Math.random() * S, Math.random() * S, r, 0, 7); g.fill();
    }
  } else {                                                        // board & batten
    g.fillStyle = '#f0ede5'; g.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 26) {
      g.fillStyle = 'rgba(0,0,0,0.13)'; g.fillRect(x, 0, 2, S);
      g.fillStyle = 'rgba(255,255,255,0.26)'; g.fillRect(x + 2, 0, 2, S);
    }
  }

  // ---- window(s)
  const wy = 62, wh = 108, ww = 66;
  const slots = windows === 1 ? [S / 2] : windows === 2 ? [S * 0.29, S * 0.71] : [];
  for (const cx of slots) {
    const x = cx - ww / 2;
    // trim / casing
    g.fillStyle = '#e6e2d6'; g.fillRect(x - 9, wy - 9, ww + 18, wh + 22);
    // sash: frame
    g.fillStyle = '#d8d3c5'; g.fillRect(x, wy, ww, wh);
    // glass with sky reflection
    const gr = g.createLinearGradient(0, wy, 0, wy + wh);
    gr.addColorStop(0, '#a9c6dd'); gr.addColorStop(0.42, '#5c7d96');
    gr.addColorStop(1, '#2b3b48');
    g.fillStyle = gr; g.fillRect(x + 6, wy + 6, ww - 12, wh - 12);
    // muntins
    g.strokeStyle = '#ded9cb'; g.lineWidth = 5;
    g.beginPath();
    g.moveTo(x + ww / 2, wy + 6); g.lineTo(x + ww / 2, wy + wh - 6);
    g.moveTo(x + 6, wy + wh / 2); g.lineTo(x + ww - 6, wy + wh / 2);
    g.stroke();
    // sill
    g.fillStyle = '#e9e5d8'; g.fillRect(x - 11, wy + wh, ww + 22, 10);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x - 11, wy + wh + 10, ww + 22, 4);
    // shutters, optional
    if (boards) {
      for (const sx of [x - 34, x + ww + 10]) {
        g.fillStyle = '#5c6a54'; g.fillRect(sx, wy - 4, 24, wh + 8);
        for (let sy = 0; sy < wh + 8; sy += 6) {
          g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(sx + 2, wy - 4 + sy, 20, 2);
        }
      }
    }
  }
  g.restore();
}

// A storefront: big plate glass, a bulkhead below, a fascia band above.
function drawShopfront(g, ox, oy, S) {
  g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip(); g.translate(ox, oy);
  g.fillStyle = '#cfc6b6'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 14) { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, y, S, 3); }

  // fascia
  g.fillStyle = '#31404c'; g.fillRect(0, 118, S, 44);
  g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(0, 120, S, 3);
  // glass panes
  const gy = 176, gh = 58, pw = 54;
  for (let x = 12; x + pw < S - 8; x += pw + 8) {
    const gr = g.createLinearGradient(0, gy, 0, gy + gh);
    gr.addColorStop(0, '#8fb2c8'); gr.addColorStop(0.4, '#3f5f75'); gr.addColorStop(1, '#22303b');
    g.fillStyle = gr; g.fillRect(x, gy, pw, gh);
    g.strokeStyle = '#b9b2a2'; g.lineWidth = 5; g.strokeRect(x, gy, pw, gh);
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.beginPath(); g.moveTo(x + 6, gy + gh); g.lineTo(x + 26, gy); g.lineTo(x + 38, gy); g.lineTo(x + 18, gy + gh); g.fill();
  }
  // bulkhead + kick plate
  g.fillStyle = '#7a6f60'; g.fillRect(0, 234, S, 22);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 234, S, 4);
  g.restore();
}

// These two cells are drawn filling the whole cell, because they are mapped
// onto a quad of exactly the cell's aspect — a door or a garage door is a
// panel applied to a wall, not a repeating facade tile.
function drawGarage(g, ox, oy, S) {
  g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip(); g.translate(ox, oy);
  g.fillStyle = '#ded9cc'; g.fillRect(0, 0, S, S);
  g.fillStyle = '#e6e1d4'; g.fillRect(6, 6, S - 12, S - 12);
  for (let i = 0; i < 5; i++) {
    const py = 10 + i * ((S - 26) / 5);
    g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 3;
    g.strokeRect(16, py, S - 32, (S - 26) / 5 - 6);
    g.fillStyle = 'rgba(255,255,255,0.30)';
    g.fillRect(16, py, S - 32, 3);
  }
  g.fillStyle = 'rgba(0,0,0,0.30)'; g.fillRect(0, S - 10, S, 10);
  g.fillStyle = '#8f887a'; g.fillRect(S / 2 - 4, 172, 8, 26);
  g.restore();
}

function drawDoor(g, ox, oy, S) {
  g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip(); g.translate(ox, oy);
  // casing around the leaf
  g.fillStyle = '#e8e3d6'; g.fillRect(0, 0, S, S);
  g.fillStyle = '#d2ccbc'; g.fillRect(12, 8, S - 24, S - 8);
  // the leaf itself
  g.fillStyle = '#43322a'; g.fillRect(22, 16, S - 44, S - 16);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = 'rgba(255,255,255,0.05)';
    g.fillRect(30, 26 + i * 42, S - 60, 10);
  }
  // glazing in the top third
  const gr = g.createLinearGradient(0, 30, 0, 96);
  gr.addColorStop(0, '#9dc0d8'); gr.addColorStop(0.55, '#4a6478'); gr.addColorStop(1, 'rgba(30,44,56,0.75)');
  g.fillStyle = gr; g.fillRect(34, 30, S - 68, 62);
  g.strokeStyle = '#b9b09d'; g.lineWidth = 4;
  g.beginPath();
  g.moveTo(S / 2, 30); g.lineTo(S / 2, 92);
  g.moveTo(34, 61); g.lineTo(S - 34, 61);
  g.stroke();
  // knob + kick plate
  g.fillStyle = '#c9b26a'; g.beginPath(); g.arc(S - 42, 148, 6, 0, 7); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(22, S - 22, S - 44, 6);
  g.restore();
}

// Roof surfaces. All are drawn in near-white so the per-building roof colour
// tints them, but the pattern differs so a street of houses is not uniform.
function drawRoof(g, ox, oy, S, kind) {
  g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip(); g.translate(ox, oy);
  g.fillStyle = '#f6f6f4'; g.fillRect(0, 0, S, S);

  if (kind === 'asphalt') {
    for (let y = 0; y < S; y += 16) {
      const off = (Math.floor(y / 16) % 2) * 16;
      for (let x = -32; x < S; x += 32) {
        const v = 232 + Math.floor(Math.random() * 20);
        g.fillStyle = `rgb(${v},${v},${v - 2})`;
        g.fillRect(x + off + 1, y + 1, 30, 13);
      }
      g.fillStyle = 'rgba(0,0,0,0.20)'; g.fillRect(0, y + 14, S, 2);
    }
  } else if (kind === 'metal') {
    for (let x = 0; x < S; x += 16) {
      const v = 236 + Math.round(16 * Math.sin(x / 16));
      g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 14, S);
      g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(x + 13, 0, 3, S);
    }
    for (let y = 0; y < S; y += 64) { g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(0, y, S, 3); }
  } else if (kind === 'weathered') {
    for (let y = 0; y < S; y += 10) {
      const v = 205 + Math.floor(Math.random() * 45);
      g.fillStyle = `rgb(${v},${v},${Math.max(0, v - 6)})`; g.fillRect(0, y, S, 9);
      g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(0, y + 9, S, 1);
    }
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(90,80,60,${0.05 + Math.random() * 0.1})`;
      g.fillRect(Math.random() * S, Math.random() * S, 2 + Math.random() * 20, 2 + Math.random() * 8);
    }
  } else {
    // clay tile: overlapping scallops
    for (let y = 0; y < S; y += 18) {
      const off = (Math.floor(y / 18) % 2) * 9;
      for (let x = -18; x < S; x += 18) {
        g.fillStyle = 'rgba(0,0,0,0.22)';
        g.beginPath(); g.arc(x + off + 9, y + 18, 9, Math.PI, 0); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.20)';
        g.beginPath(); g.arc(x + off + 9, y + 16, 8, Math.PI, 0); g.fill();
      }
    }
  }
  g.restore();
}

// -------------------------------------------------------------------------
//  Each finish is its own tile, never an atlas cell. A wall's UVs are written
//  in metres / TILE_M by the geometry builder, so one tile covers exactly
//  3.6 m on a shed and on a warehouse alike, courses line up between
//  neighbouring buildings, and the GPU mip filter has no seams to jump over.
// -------------------------------------------------------------------------
const SURF = new Map();

function makeSurface(draw, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, 0, 0, size);
  noiseFill(g, 0, 0, size, size, 7);       // kill the plastic-flat look
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function surface(key, draw) {
  let t = SURF.get(key);
  if (!t) { t = makeSurface(draw); SURF.set(key, t); }
  return t;
}

// A wall finish keyed by (material, window count, shutters): the painter bakes
// the window in, so the key must carry it or every street shares one facade.
const wallSurface = (kind, opts = {}) =>
  surface(`w:${kind}:${opts.windows || 1}:${opts.boards ? 1 : 0}`,
    g => drawWall(g, 0, 0, 256, kind, opts));
const roofSurface = kind => surface('r:' + kind, g => drawRoof(g, 0, 0, 256, kind));
const SHOP_KEY = 'shop', GARAGE_KEY = 'garage', DOOR_KEY = 'door';
surface(SHOP_KEY, drawShopfront);
surface(GARAGE_KEY, drawGarage);
surface(DOOR_KEY, drawDoor);

// Four side quads of a body, no top and no bottom: a house's top is hidden by
// its roof and a shop's roof is drawn with roof material, so a wall texture is
// never stretched over either. UVs are metres / TILE_M on every face.
function makeWalls(w, h, d) {
  const hw = w / 2, hd = d / 2;
  const pos = [], nrm = [], uv = [];
  const quad = (a, b, c, e, n, uw, uh) => {
    // a,b,c,e counter-clockwise seen from outside; uw/uh are face extent in m
    for (const [p, u, v] of [[a, 0, 0], [b, uw, 0], [c, uw, uh], [a, 0, 0], [c, uw, uh], [e, 0, uh]]) {
      pos.push(...p); nrm.push(...n);
      uv.push(u / TILE_M, v / TILE_M);
    }
  };
  quad([-hw, 0, hd], [hw, 0, hd], [hw, h, hd], [-hw, h, hd], [0, 0, 1], w, h);   // +z
  quad([hw, 0, -hd], [-hw, 0, -hd], [-hw, h, -hd], [hw, h, -hd], [0, 0, -1], w, h); // -z
  quad([hw, 0, hd], [hw, 0, -hd], [hw, h, -hd], [hw, h, hd], [1, 0, 0], d, h);   // +x
  quad([-hw, 0, -hd], [-hw, 0, hd], [-hw, h, hd], [-hw, h, -hd], [-1, 0, 0], d, h); // -x
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// A flat plane facing up, used for a shop roof. UVs in metres / TILE_M.
function makeDeck(w, d) {
  const hw = w / 2, hd = d / 2;
  const g = new THREE.PlaneGeometry(w, d);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / TILE_M, uv.getY(i) * d / TILE_M);
  return g.rotateX(-Math.PI / 2).translate(0, 0, 0).clone();
}

// A gable roof: two slopes meeting at a ridge, plus the two triangular ends.
// UVs are metres / TILE_M on both slopes, so shingle rows run at the same
// scale no matter how big the house is.
function makeGable(w, d, rise) {
  const hw = w / 2, hd = d / 2;
  const pos = [], nrm = [], uv = [];
  const K = 1 / TILE_M;
  const tri = (a, b, c, ua, ub, uc, n) => {
    pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) nrm.push(n[0], n[1], n[2]);
    uv.push(...ua, ...ub, ...uc);
  };
  // ridge runs along x when the house is wider than deep
  const alongX = w >= d;
  const slope = Math.hypot(hd, rise);
  const len = (alongX ? w : d) * K;          // distance along the ridge, in tiles
  const run = slope * K;                     // distance up the slope, in tiles

  if (alongX) {
    const nFront = [0, hd / slope, rise / slope], nBack = [0, -hd / slope, rise / slope];
    tri([-hw, 0, hd], [hw, 0, hd], [hw, rise, 0], [0, 0], [len, 0], [len, run], nFront);
    tri([-hw, 0, hd], [hw, rise, 0], [-hw, rise, 0], [0, 0], [len, run], [0, run], nFront);
    tri([hw, 0, -hd], [-hw, 0, -hd], [-hw, rise, 0], [0, 0], [len, 0], [len, run], nBack);
    tri([hw, 0, -hd], [-hw, rise, 0], [hw, rise, 0], [0, 0], [len, run], [0, run], nBack);
  } else {
    const nRight = [rise / slope, hd / slope, 0], nLeft = [-rise / slope, hd / slope, 0];
    tri([hw, 0, hd], [hw, 0, -hd], [0, rise, -hd], [0, 0], [len, 0], [len, run], nRight);
    tri([hw, 0, hd], [0, rise, -hd], [0, rise, hd], [0, 0], [len, run], [0, run], nRight);
    tri([-hw, 0, -hd], [-hw, 0, hd], [0, rise, hd], [0, 0], [len, 0], [len, run], nLeft);
    tri([-hw, 0, -hd], [0, rise, hd], [0, rise, -hd], [0, 0], [len, run], [0, run], nLeft);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// The triangular ends under a gable. They are wall, not roof, so they are a
// separate geometry added with the facade texture; without them the house is
// open at both ends and the interior shows through.
function makeGableEnds(w, d, rise) {
  const hw = w / 2, hd = d / 2;
  const pos = [], nrm = [], uv = [];
  const K = 1 / TILE_M;
  const alongX = w >= d;
  const tri = (a, b, c, n) => {
    pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) nrm.push(...n);
    // plan-projected UVs so the wall texture keeps its scale on the triangle
    uv.push(a[0] * K, a[1] * K, b[0] * K, b[1] * K, c[0] * K, c[1] * K);
  };
  if (alongX) {
    tri([hw, 0, hd], [hw, 0, -hd], [hw, rise, 0], [1, 0, 0]);
    tri([-hw, 0, -hd], [-hw, 0, hd], [-hw, rise, 0], [-1, 0, 0]);
  } else {
    tri([-hw, 0, hd], [hw, 0, hd], [0, rise, hd], [0, 0, 1]);
    tri([hw, 0, -hd], [-hw, 0, -hd], [0, rise, -hd], [0, 0, -1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// =========================================================================
//  CITY
// =========================================================================
function buildCity(data) {
  const acc = new GeoAcc();
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // Painters for the pieces that are not part of the merged body. A body's
  // finish is chosen per building and streamed into its own merge bucket, so
  // one street is clapboard, brick, stucco and batten at once rather than the
  // whole town sharing a single facade.
  const WALL_KINDS = ['clapboard', 'brick', 'stucco', 'batten'];
  const ROOF_KINDS = ['asphalt', 'shingle', 'metal', 'weathered'];
  const styleOf = b => {
    const r = rng(hash32((b.x * 73856093) ^ (b.y * 19349663) ^ (b.w * 83492791) ^ b.d));
    const wallKind = b.style === 'house' ? WALL_KINDS[(r() * WALL_KINDS.length) | 0]
                                         : (r() < 0.6 ? 'brick' : 'stucco');
    const roofKind = ROOF_KINDS[(r() * ROOF_KINDS.length) | 0];
    const wallWindows = b.w > 6.5 ? 2 : 1;
    return { wallKind, roofKind, wallWindows, shutters: b.style === 'house' && r() < 0.35 };
  };

  // merge buckets, one per surface. Each becomes one mesh, so a town of 136
  // buildings costs roughly a dozen draw calls and each surface still tiles
  // at a real physical scale.
  const buckets = new Map();
  const bucket = (key, surfaceKey) => {
    let bk = buckets.get(key);
    if (!bk) { bk = { acc: new GeoAcc(), surfaceKey }; buckets.set(key, bk); }
    return bk.acc;
  };

  const place = (geo, x, y, z, color, acc) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    acc.add(geo, dummy.matrix, color);
  };

  for (const b of data.buildings) {
    const cx = toSceneX(b.x + b.w / 2);
    const cz = toSceneZ(b.y + b.d / 2);
    const h = b.h;
    const y0 = surfaceY(cx, cz);   // R8: garages / sheds stand on their house terrace (flat pad, hawkins-map.js)
    const w = b.w, d = b.d;
    const st = styleOf(b);
    const wallCol = col.set(b.wall).clone();
    const roofCol = col.set(b.roof).clone();
    const wacc = bucket(`w:${st.wallKind}:${st.wallWindows}:${st.shutters ? 1 : 0}`,
                        `w:${st.wallKind}:${st.wallWindows}:${st.shutters ? 1 : 0}`);
    const racc = bucket('r:' + st.roofKind, 'r:' + st.roofKind);

    // ---- body: four wall quads in real-metre UVs ----
    place(makeWalls(w, h, d), cx, y0, cz, wallCol, wacc);

    if (b.style === 'house') {
      // pitch by footprint: small sheds get steep roofs, wide ones shallow
      const rise = Math.min(3.4, Math.max(1.5, Math.min(w, d) * 0.26));
      // gable ends are wall, drawn just inside the wall plane so they close the attic
      place(makeGableEnds(w * 0.995, d * 0.995, rise), cx, y0 + h, cz, wallCol, wacc);
      // then the shingled slopes, overhanging the walls
      place(makeGable(w * 1.06, d * 1.06, rise), cx, y0 + h, cz, roofCol, racc);
      // eave shadow band under the overhang
      place(makeWalls(w * 1.1, 0.22, d * 1.1), cx, y0 + h - 0.22, cz,
            roofCol.clone().multiplyScalar(0.55), racc);

      // chimney on two houses in three, offset off the ridge so it reads
      const rr = rng(hash32((b.x * 92837111) ^ (b.y * 689287499) ^ 3));
      if (rr() < 0.66) {
        const chW = 0.62, chH = Math.min(1.9, rise + 0.55);
        const ox = (rr() - 0.5) * w * 0.5, oz = (rr() - 0.5) * d * 0.34;
        place(makeWalls(chW, chH, chW), cx + ox, y0 + h + rise * 0.42, cz + oz, wallCol, wacc);
        place(makeWalls(chW * 1.28, 0.14, chW * 1.28), cx + ox, y0 + h + rise * 0.42 + chH, cz + oz,
              roofCol.clone().multiplyScalar(0.5), racc);
      }
    } else {
      // commercial block: flat roof deck, a parapet rim and a cornice
      place(makeDeck(w, d), cx, y0 + h + 0.02, cz, roofCol, racc);
      place(makeWalls(w * 1.05, 0.44, d * 1.05), cx, y0 + h, cz,
            roofCol.clone().multiplyScalar(0.86), racc);
      // rooftop plant: a small box offset from centre, deterministic per index
      const seed = Math.abs(b.tiles * 7 + b.w + b.d) % 5;
      if (seed < 3) {
        place(makeWalls(w * 0.22, 0.9, d * 0.22),
              cx + (seed - 1) * w * 0.16, y0 + h + 0.44, cz + (seed - 1) * d * 0.14,
              roofCol.clone().multiplyScalar(0.6), racc);
      }
    }

    const minX = cx - w / 2, maxX = cx + w / 2;
    const minZ = cz - d / 2, maxZ = cz + d / 2;
    const rec = { minX, maxX, minZ, maxZ, h, y: y0 };
    buildings.push(rec);
    addToGrid(rec);
  }

  for (const { acc, surfaceKey } of buckets.values()) {
    const isRoof = surfaceKey.startsWith('r:');
    const key = surfaceKey.slice(2);
    const tex = isRoof ? roofSurface(key)
                       : wallSurface(key.split(':')[0], {
                           windows: +key.split(':')[1] || 1,
                           boards: +key.split(':')[2] || 0,
                         });
    const mesh = new THREE.Mesh(acc.build(), new THREE.MeshStandardMaterial({
      map: tex, vertexColors: true, roughness: isRoof ? 0.96 : 0.9, metalness: 0.02,
    }));
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    buildingRoot.add(mesh);
  }

  totalEl.textContent = data.buildings.length;
  log(`城市：${data.buildings.length} 栋建筑（坡屋顶 / 平屋顶 · 程序化立面 · ${buckets.size} 种材质）`);
}

// =========================================================================
//  VEGETATION
//
//  A forest cell becomes a tree only if the map art under it is dark green;
//  the veg class also contains lawns and brown grass, which stay flat. Trees
//  are three stacked cones with per-instance tone and rotation, which reads as
//  a conifer rather than a traffic cone.
// =========================================================================
// =========================================================================
//  WATER
// =========================================================================
// =========================================================================
//  PROPS  — the map's own Unit objects (bushes, mailboxes, chests, ramps…)
// =========================================================================
const PROP_SIZE = {
  Trashcan: [0.9, 1.1, 0.9], MailboxBreakable: [0.5, 1.3, 0.5],
  Chest: [1.2, 0.9, 0.8], Gnome: [0.5, 0.9, 0.5], Grave: [0.9, 1.4, 0.5],
  Toolbox: [0.8, 0.4, 0.5], Barrel: [0.9, 1.2, 0.9], HawkinsBarrel: [0.9, 1.2, 0.9],
  Crate: [1.1, 1.1, 1.1], BikeRamp: [2.4, 0.7, 1.6], WillPipe: [0.7, 2.0, 0.7],
  Telephone: [0.7, 2.0, 0.7], TV: [0.9, 0.7, 0.6], Fridge: [1.0, 1.9, 0.8],
  ArcadeMachines: [1.0, 2.0, 0.9], Sawhorse: [1.9, 1.0, 0.5], Tentacle: [1.6, 2.4, 1.6],
  BikeRamp_1: [2.4, 0.7, 1.6], BikeRamp_2: [2.4, 0.7, 1.6],
};

// 这些物件交给念力系统（tk-objects.js）：十一可以举起来扔
const PROP_LOOSE = { Trashcan: 'trash', Barrel: 'barrel', HawkinsBarrel: 'barrel', Crate: 'crate', Chest: 'chest',
  TV: 'tv', Toolbox: 'toolbox', Gnome: 'gnome', Sawhorse: 'sawhorse', MailboxBreakable: 'mailbox' };
let loose = null;                   // 念力能举的散落物件
const looseFoot = [];               // 它们的占地（种树时避开）
function buildLoose(data) {
  loose = createLooseObjects(scene, { surfaceY });
  const put = (kind, x, z, rot) => {
    const o = loose.add(kind, x, z, rot);
    if (o) looseFoot.push({ minX: x - o.radius, maxX: x + o.radius, minZ: z - o.radius, maxZ: z + o.radius, h: 1 });
  };
  for (const p of (hk && hk.loose) || []) put(p.kind, p.x, p.z, p.rot);
  for (const u of (data.objects || [])) {
    const k = u.type === 'Unit' && PROP_LOOSE[u.props?.Proto];
    if (k) put(k, toSceneX(u.mx), toSceneZ(u.my), (u.props.Rot || 0) * Math.PI / 180 || Math.random() * 6.28);
  }
  loose.build();
  log(`念力物件：${loose.stats().count} 个（垃圾桶 / 邮筒 / 长椅 / 木箱……）`);
}

function buildProps(data) {
  const units = (data.objects || []).filter(o => o.type === 'Unit' && o.props?.Proto && o.props.Proto !== 'Bush' && !PROP_LOOSE[o.props.Proto]);
  if (!units.length) return;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshStandardMaterial({ color: 0x6b7a5e, roughness: 0.95 });
  const mesh = new THREE.InstancedMesh(geo, mat, units.length);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const palette = { Trashcan: 0x4a4f52, Chest: 0x7a5a2e, Grave: 0x8a8a86,
                    BikeRamp: 0x9b5a2a, WillPipe: 0x8a6a3a, Gnome: 0x9a4a4a, TV: 0x2a2d30 };

  units.forEach((u, i) => {
    const s = PROP_SIZE[u.props.Proto] || [0.9, 1.0, 0.9];
    const px = toSceneX(u.mx), pz = toSceneZ(u.my);
    const y = surfaceY(px, pz);
    dummy.position.set(px, y + s[1] / 2, pz);
    // Solid props get a collider too — otherwise the player walks through
    // every trash can and chest. Gnomes and toolboxes stay pass-through.
    if (!['Gnome', 'Toolbox'].includes(u.props.Proto)) {
      const rec = { minX: px - s[0] / 2, maxX: px + s[0] / 2,
                    minZ: pz - s[2] / 2, maxZ: pz + s[2] / 2, y, h: s[1] };
      propBoxes.push(rec);
      addToGrid(rec);
    }
    dummy.scale.set(s[0], s[1], s[2]);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    col.set(palette[u.props.Proto] || 0x6b7a5e);
    mesh.setColorAt(i, col);
  });
  mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  log(`场景物件：${units.length} 个（原地图 Unit 层）`);
}

// =========================================================================
//  SKELETAL CHARACTER
// =========================================================================
let actor = null;
const HIP_Y = 0.95;

// Outfit palettes. The rig is one skinned mesh with per-vertex colours, so a
// new character costs a geometry rebuild and nothing else.
const PLAYER_LOOK = {
  skin: 0xc9a184, hair: 0x2b211c, shirt: 0x3d6b8c, pants: 0x33383f, shoe: 0x1d1a18,
};
const NPC_LOOKS = [
  { skin: 0xb98d6f, hair: 0x241a14, shirt: 0x6d4a30, pants: 0x2f3a48, shoe: 0x211c19 },
  { skin: 0xd0ab8a, hair: 0x4a3426, shirt: 0x8a3d38, pants: 0x3c3f46, shoe: 0x24201e },
  { skin: 0x9c7457, hair: 0x151110, shirt: 0x44523c, pants: 0x2b2f38, shoe: 0x1a1817 },
  { skin: 0xc8a689, hair: 0x6b4a2e, shirt: 0x54637a, pants: 0x3a3d42, shoe: 0x201d1b },
  { skin: 0xb08064, hair: 0x302218, shirt: 0xa07a4a, pants: 0x39424a, shoe: 0x231f1c },
  { skin: 0xd6b795, hair: 0x584033, shirt: 0x6a4a6b, pants: 0x30343c, shoe: 0x1e1b19 },
];

// -------------------------------------------------------------------------
//  RIG FACTORY
//
//  One skeleton, any number of bodies. The bone hierarchy and the skinned
//  geometry are the same for every humanoid, so the geometry is built once
//  and shared; only the skeleton and the material colour differ per instance.
//  That keeps a crowd of NPCs cheap enough to walk around in.
// -------------------------------------------------------------------------
const RIG_ORDER = ['hips', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'armL', 'forearmL',
  'shoulderR', 'armR', 'forearmR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];

// -------------------------------------------------------------------------
//  The body is built in *bind space* (absolute metres, feet at y=0) and each
//  piece is fully weighted to the bone that drives it. That pairing is the
//  whole trick: Skeleton() takes each bone's inverse bind matrix, so a vertex
//  authored in bind space sits exactly where it was modelled at rest and then
//  follows its bone the moment the pose changes. Authoring the pieces in
//  bone-local space instead (the obvious-looking thing to do) double-applies
//  the bone transform, and the figure scatters into loose blocks.
//
//  Shapes are capsules and spheres rather than boxes, so the silhouette reads
//  as a person at 20 m rather than as a stack of crates.
// -------------------------------------------------------------------------
const RIG_PARTS = [
  // [shape, args, [x,y,z], colorKey, bone]
  ['box', [0.30, 0.22, 0.20], [0, 0.96, 0], 'pants', 0],          // pelvis
  ['box', [0.34, 0.26, 0.21], [0, 1.16, 0], 'shirt', 1],          // waist
  ['box', [0.40, 0.28, 0.23], [0, 1.40, 0], 'shirt', 2],          // chest
  ['caps', [0.05, 0.06], [0, 1.58, 0], 'skin', 3],                // neck
  ['caps', [0.105, 0.10], [0, 1.72, 0], 'skin', 4],               // head
  ['sph', [0.118], [0, 1.775, -0.012], 'hair', 4],                // hair cap
  ['sph', [0.075], [-0.20, 1.55, 0], 'shirt', 5],                 // shoulder L
  ['sph', [0.075], [0.20, 1.55, 0], 'shirt', 8],                  // shoulder R
  ['caps', [0.055, 0.17], [-0.20, 1.43, 0], 'shirt', 6],          // upper arm L
  ['caps', [0.055, 0.17], [0.20, 1.43, 0], 'shirt', 9],           // upper arm R
  ['caps', [0.045, 0.18], [-0.20, 1.155, 0], 'skin', 7],          // forearm L
  ['caps', [0.045, 0.18], [0.20, 1.155, 0], 'skin', 10],          // forearm R
  ['sph', [0.055], [-0.20, 1.02, 0], 'skin', 7],                  // hand L
  ['sph', [0.055], [0.20, 1.02, 0], 'skin', 10],                  // hand R
  ['caps', [0.075, 0.29], [-0.105, 0.68, 0], 'pants', 11],        // thigh L
  ['caps', [0.075, 0.29], [0.105, 0.68, 0], 'pants', 14],         // thigh R
  ['caps', [0.055, 0.31], [-0.105, 0.25, 0], 'pants', 12],        // shin L
  ['caps', [0.055, 0.31], [0.105, 0.25, 0], 'pants', 15],         // shin R
  ['box', [0.11, 0.075, 0.25], [-0.105, 0.045, 0.045], 'shoe', 13],
  ['box', [0.11, 0.075, 0.25], [0.105, 0.045, 0.045], 'shoe', 16],
];

function partGeo(shape, args) {
  if (shape === 'box') return new THREE.BoxGeometry(...args);
  if (shape === 'caps') return new THREE.CapsuleGeometry(args[0], args[1], 4, 10);
  return new THREE.SphereGeometry(args[0], 12, 9);
}

function rigGeometry(palette) {
  const posArr = [], nrmArr = [], colArr = [], skinIdx = [], skinW = [];
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  for (const [shape, args, p, key, bone] of RIG_PARTS) {
    const g = partGeo(shape, args);
    g.applyMatrix4(m.makeTranslation(p[0], p[1], p[2]));
    const ng = g.index ? g.toNonIndexed() : g;
    const pp = ng.attributes.position.array, nn = ng.attributes.normal.array;
    c.set(palette[key]);
    for (let i = 0; i < pp.length; i += 3) {
      posArr.push(pp[i], pp[i + 1], pp[i + 2]);
      nrmArr.push(nn[i], nn[i + 1], nn[i + 2]);
      colArr.push(c.r, c.g, c.b);
      skinIdx.push(bone, 0, 0, 0);
      skinW.push(1, 0, 0, 0);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrmArr, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
  return geo;
}

// -------------------------------------------------------------------------
//  SCANNED PEOPLE
//
//  RenderPeople photogrammetry scans: real skin, real cloth, real faces —
//  ~6k triangles each with an 88-bone rig. They replace the procedural body
//  whenever their GLB has loaded, because a photographed human reads as a
//  person at any distance and a modelled one never does.
//
//  Their bone names are not ours, so `bindScanned()` re-exports them under the
//  names poseRig() drives. The A-pose bind is corrected once at bind time by
//  rotating the upper arms down; after that the same walk cycle applies.
// -------------------------------------------------------------------------
const SCAN_FILES = {
  // 麦克：和十一同一做法 —— MakeHuman 男孩身体 + Mixamo 骨架和权重（MPFB 插件），只用 Tripo v4 的头（tools/blender/build_mike.py）
  //   旧的 Tripo 整身模型留在 mike_real.glb
  mike: 'assets/models/people/mike_mh.glb',
  // 乔纳森（m33a–m39）用旧的 Tripo 整身模型（lv-m33a-m34.js / lv-m35m39.js 里 L.actor('mike_real')）；
  //   之前没在这张表里，乔纳森整段都不显示
  mike_real: 'assets/models/people/mike_real.glb',
  eric: 'assets/models/people/eric.glb',
  claudia: 'assets/models/people/claudia.glb',
  carla: 'assets/models/people/carla.glb',
  nancy: 'assets/models/people/nancy.glb',
  // 十一和布伦纳：Uthana 自动绑骨（和南希同一套 Mixamo 52 骨）
  eleven: 'assets/models/people/eleven.glb',
  brenner: 'assets/models/people/brenner.glb',
  police: 'assets/models/people/police_officer.glb',
  // 《怪奇物语》角色（ygsmoke69，Sketchfab，CC BY 4.0；骨骼改名成 Mixamo 名：tools/blender/import_rpm_char.py）
  will: 'assets/models/people/will_st.glb',
  // 霍普：Sketchfab sealandair 做的《Chief Jim Hopper》，Uthana 自动绑骨（52 根 mixamorig: 骨架，走下面
  //   usedMixamo 那条身高归一化逻辑，MIXAMO_HEIGHT.hopper = 1.88）。换掉 ygsmoke69 的卡通版 hopper_st
  //   （嘴 / 牙 / 眨眼：cut_mouth.py + add_face.py，hopper_s1 配方；低面数脸，眨眼幅度小）
  hopper: 'assets/models/people/hopper.glb',
  joyce: 'assets/models/people/joyce_st.glb',
  // 卢卡斯 / 达斯汀：第一章开场 D&D 的另外两个玩家（模型在做，文件不在时只是警告、角色不显示）
  lucas: 'assets/models/people/lucas_st.glb',
  dustin: 'assets/models/people/dustin_st.glb',
  // Sketchfab CC BY 真人路人（jungle_jim；減面+貼圖降階，無 blink morph，眼骨保留）
  npc_alina: 'assets/models/people/npc_alina.glb',
  npc_woman: 'assets/models/people/npc_woman.glb',
  npc_husband: 'assets/models/people/npc_husband.glb',
};
// The player is Mike himself: an AI-reconstructed photoreal body wearing the
// game's own outfit (brown jacket, red striped tee, jeans, white sneakers).
// The RenderPeople scans remain for the crowd, minus Mike's own slot.
const PLAYER_SCAN = 'mike';
const CROWD_SCANS = ['eric', 'claudia', 'carla', 'npc_alina', 'npc_woman', 'npc_husband'];
const SCAN_BONE_MAP = {
  hips: 'hip', spine: 'spine_01', chest: 'spine_03', neck: 'neck', head: 'head',
  shoulderL: 'shoulder_l', armL: 'upperarm_l', forearmL: 'lowerarm_l',
  shoulderR: 'shoulder_r', armR: 'upperarm_r', forearmR: 'lowerarm_r',
  thighL: 'upperleg_l', shinL: 'lowerleg_l', footL: 'foot_l',
  thighR: 'upperleg_r', shinR: 'lowerleg_r', footR: 'foot_r',
};
// 南希换成 Uthana 自动绑骨（Mixamo 骨架，52 根骨）后，骨骼名全是
// mixamorig:xxx，扫描名对不上。按这个表再找一遍，找不到才算缺失。
// 注意：three.js 的 GLTFLoader 会把骨骼名里的冒号去掉，所以这里写的是
// 去冒号后的名字（mixamorigHips，不是 mixamorig:Hips）。
const MIXAMO_BONE_MAP = {
  hips: 'mixamorigHips', spine: 'mixamorigSpine', chest: 'mixamorigSpine2',
  neck: 'mixamorigNeck', head: 'mixamorigHead',
  shoulderL: 'mixamorigLeftShoulder', armL: 'mixamorigLeftArm', forearmL: 'mixamorigLeftForeArm',
  shoulderR: 'mixamorigRightShoulder', armR: 'mixamorigRightArm', forearmR: 'mixamorigRightForeArm',
  thighL: 'mixamorigLeftUpLeg', shinL: 'mixamorigLeftLeg', footL: 'mixamorigLeftFoot',
  thighR: 'mixamorigRightUpLeg', shinR: 'mixamorigRightLeg', footR: 'mixamorigRightFoot',
};
// Uthana 导出的南希只有 0.94 m 高（麦克 1.45 m、霍普 1.86 m），按角色身高缩放
const MIXAMO_HEIGHT = { nancy: 1.62, eleven: 1.52, brenner: 1.85, police: 1.82, will: 1.43, hopper: 1.88, joyce: 1.6, lucas: 1.46, dustin: 1.41, npc_alina: 1.65, npc_woman: 1.68, npc_husband: 1.78 };   // 麦克不缩放：身高由 MakeHuman 按 12 岁男孩生成（build_mike.py）
const MIXAMO_MEASURE = new Map();
const SCAN_REST = {};          // filled by alignArms() at bind time

// Scans bind in a T-pose, and their bone-local axes are not world axes (the
// hips carry a 90° yaw and the thighs a 180° flip), so a fixed local euler
// correction cannot work. Measure the limb in world space instead and rotate
// the upper arm until it hangs down, keeping as much of the rest twist as
// possible. Everything below the shoulder follows automatically.
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion();
const DOWN = new THREE.Vector3(0, -1, 0);

function alignArms(model, bones) {
  model.updateMatrixWorld(true);
  for (const [armKey, foreKey] of [['armL', 'forearmL'], ['armR', 'forearmR']]) {
    const arm = bones[armKey], fore = bones[foreKey];
    if (!arm) continue;
    // current world direction of the upper arm
    arm.getWorldPosition(_v);
    if (fore) fore.getWorldPosition(_v2); else arm.children[0]?.getWorldPosition(_v2);
    if (!_v2 || _v2.distanceToSquared(_v) < 1e-8) continue;
    const dir = _v2.clone().sub(_v).normalize();
    // rotation that takes the limb direction to straight down
    _q.setFromUnitVectors(dir, DOWN);
    // apply it in the bone's parent space: qLocal' = inv(qParentWorld) * align * qWorld
    arm.getWorldQuaternion(_qp);
    const parent = arm.parent;
    const pq = new THREE.Quaternion();
    if (parent) parent.getWorldQuaternion(pq);
    const worldNew = _q.clone().multiply(_qp);
    arm.quaternion.copy(pq.invert().multiply(worldNew));
    model.updateMatrixWorld(true);
    // a slight forward bend at the elbow reads as relaxed rather than robotic
    if (fore) fore.rotateX(0.16);
    model.updateMatrixWorld(true);
  }
}

const scanCache = new Map();
let scanReady = false;

// The photogrammetry scans are not watertight: the head alone has ~1900
// boundary edges, so the face is a shell with gaps in it. three.js draws
// single-sided by default, and looking into one of those gaps shows the dark
// interior - a black hole across the mouth and cheek. Blender hides this because
// its materials are double-sided by default. Match that, and the holes close.
function makeDoubleSided(root) {
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m.side !== THREE.DoubleSide) { m.side = THREE.DoubleSide; m.needsUpdate = true; }
    }
  });
}

const scanJobs = new Map();         // key → Promise：序章 core 先载一部分，之后全载时不重复下载
let scansAllReady = false, motionsLogged = false;
function loadScans(keys = null) {
  const loader = new GLTFLoader();
  const want = Object.keys(SCAN_FILES).filter(key => key !== 'police' && (!keys || keys.includes(key)));
  const jobs = want.map(key => {
    if (!scanJobs.has(key)) scanJobs.set(key, new Promise(res => loader.load(SCAN_FILES[key], g => {
      // R11: phone only (coarse pointer) - Jonathan's old Tripo body (mike_real, m33a-m39) has one 4096 atlas (85 MB VRAM);
      // same 2048 policy as eleven / brenner, desktop unchanged
      if (key === 'eleven' || key === 'brenner' || (coarsePointer && key === 'mike_real')) shrinkTextures(g.scene);
      makeDoubleSided(g.scene);
      scanCache.set(key, g);
      res(key);
    }, undefined, err => { console.warn('scan failed', key, err); res(null); })));
    return scanJobs.get(key);
  });
  // 主角的动捕动作（web/motions，UE5 骨架，载入后在 buildActor 里重定向到各自骨架）；loadHeroMotions 自己会去重
  const motions = loadHeroMotions().catch(err => { console.warn('hero motions failed', err); return false; });
  return Promise.all([Promise.all(jobs), motions]).then(([list, motionOk]) => {
    scanReady = scanReady || list.some(Boolean);
    if (!keys) scansAllReady = true;
    log(`真人扫描${keys ? '（序章）' : ''}：${list.filter(Boolean).length} 个（${list.filter(Boolean).join(' / ')}）`);
    if (motionOk && !motionsLogged) { motionsLogged = true; log('主角动作：待机 / 走 / 跑 + 8 个动作 已载入'); }
    return scanReady;
  });
}

// 十一 / 布伦纳的贴图是 4 张 4096²（颜色 / 法线 / 粗糙度 / 金属度），一个人就要
// 三四百 MB 显存，集成显卡吃不消。游戏镜头下人物最多占半个屏幕高，颜色 / 法线
// 缩到 2048、粗糙度 / 金属度缩到 1024，看不出区别。
function shrinkTextures(root) {
  const done = new Set();
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const [k, max] of [['map', 2048], ['normalMap', 2048], ['roughnessMap', 1024], ['metalnessMap', 1024], ['aoMap', 1024], ['emissiveMap', 1024]]) {
        const t = m[k];
        if (!t || !t.image || done.has(t)) continue;
        done.add(t);
        const img = t.image, w = img.width, h = img.height;
        if (!(w > max || h > max)) continue;
        const s = max / Math.max(w, h);
        const c = document.createElement('canvas');
        c.width = Math.round(w * s); c.height = Math.round(h * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        if (img.close) img.close();
        t.image = c;
        t.needsUpdate = true;
      }
    }
  });
}

// R7: the white-clothed crowd NPC is the RenderPeople 'claudia' scan. Its single atlas
// (rp_claudia_rigged_002_dif) averages sRGB 178 vs 55-73 for eric / carla, i.e. white blouse +
// trousers at albedo ~0.9 linear; under sun 3.35 + hemi 1.76 that lands far past ACES white,
// and its KHR_materials_specular specularColor is 2 (doubles F0). Fix, this scan only, body atlas
// only (eyes / teeth / mouth untouched): soft-knee albedo compression (monotonic, so folds and
// seams keep their order: linear 0.9 -> ~0.55, 0.5 -> ~0.47, <= 0.42 unchanged) and specular 1.
// R11: R10's soft knee (0.34 / 0.48) mapped linear 0.9 -> 0.452 but also 0.7 -> 0.441, so every fold of the blouse
// collapsed to one value: a flat bright silhouette. Now a plain multiply on bright, unsaturated texels (white cloth)
// only, so the ratios between folds survive (0.9 -> 0.41, 0.7 -> 0.32, 0.5 -> 0.25); skin (saturation >= 0.30) and
// dark hair (max < 0.04) keep their colour, and the luminance ramp is wide enough that the curve stays monotonic.
// Street crowd only (bindScanned opts.crowd); eyes / teeth / mouth do not match /^rp_/. env: envMapIntensity cap.
// R13 (white ghost NPC far down the street, street shot bottom-left): SCAN_TAME only listed claudia, but the CC / Sketchfab
// crowd bodies added later were never tamed. Offline atlas census (combat_overhaul/outdoor_aaa/scan_albedo_r13.mjs,
// linear max-channel p50 / p90): npc_woman Shirt 0.67 / 0.99, npc_alina Camisole 0.71 / 0.77 (100 % of texels > 0.6), Canvas_shoes 0.42 / 0.96,
// skin 0.69-0.74; npc_woman skin 0.58-0.68; vs npc_husband skin 0.30-0.34, eric body p50 0.03, carla 0.01. White cloth
// gets the R11 fold-preserving multiply (bright + unsaturated texels only); the over-bright skin a flat multiply
// (flat: weight 1, so tone ratios inside the skin atlas stay exact). Entries are per material name, first match wins.
// Street crowd only, as before (bindScanned opts.crowd): prologue / dialogue listeners / act1 bodies untouched.
const SCAN_TAME = {
  claudia: [{ match: /^rp_/, scale: 0.46, lum: [0.04, 0.60], sat: [0.12, 0.30], env: 0.6, b14: 0.66 }],
  npc_alina: [
    { match: /^(Camisole|Canvas_shoes)$/, scale: 0.50, lum: [0.04, 0.55], sat: [0.12, 0.30], env: 0.6, b14: 0.78 },
    { match: /^Std_(Skin_|Nails)/, scale: 0.62, flat: true, env: 0.6 },
  ],
  npc_woman: [
    // R13: the white Shirt (linear max-channel p50 0.67 / p90 0.99, 99 % of texels > 0.6) = the street-shot ghost
    { match: /^Shirt$/, scale: 0.50, lum: [0.04, 0.55], sat: [0.12, 0.30], env: 0.6, b14: 0.78 },
    { match: /^Std_(Skin_|Nails)/, scale: 0.66, flat: true, env: 0.6 },
  ],
};
const scanTameFor = (key, m) => (SCAN_TAME[key] || []).find(t => t.match.test((m && m.name) || ''));
function tameScanAlbedo(m, t) {
  if (!m || !t || !m.isMeshStandardMaterial || !t.match.test(m.name || '')) return;
  if (m.specularColor) m.specularColor.setScalar(1);
  if (t.env != null) m.envMapIntensity = Math.min(m.envMapIntensity, t.env);
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey, f = v => (+v).toFixed(3);
  const body = `{
        float hkTameL = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b);
        float hkTameS = (hkTameL - min(min(diffuseColor.r, diffuseColor.g), diffuseColor.b)) / max(hkTameL, 1e-4);
        float hkTameW = ${t.flat ? '1.0' : `smoothstep(${f(t.lum[0])}, ${f(t.lum[1])}, hkTameL) * (1.0 - smoothstep(${f(t.sat[0])}, ${f(t.sat[1])}, hkTameS))`};
        diffuseColor.rgb *= 1.0 - ${f(1 - t.scale)} * hkTameW;${t.b14 ? `
        diffuseColor.rgb *= 1.0 - hkCrowd14b * ${f(1 - t.b14)} * hkTameW;   // R14b white-cloth multiply (hkNpc14b)` : ''}
      }`;
  m.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    if (t.b14) sh.uniforms.hkCrowd14b = HK_CROWD_14B;   // R14b
    if (sh.fragmentShader.includes('hkTameL')) return;
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      ${body}`);
    if (t.b14 && !sh.fragmentShader.includes('uniform float hkCrowd14b;')) sh.fragmentShader = 'uniform float hkCrowd14b;\n' + sh.fragmentShader;
  };
  const tKey = '|hk-r13-tame-' + f(t.scale) + (t.flat ? 'f' : '') + (t.b14 ? 'b' + f(t.b14) : '');
  m.customProgramCacheKey = function () { return prevKey.call(this) + tKey; };
  m.userData.hkTame = 'r13';
  m.needsUpdate = true;
}

// R14 (white-clothed crowd NPC still a pale ghost in the street shot, bottom-left): SCAN_TAME works on albedo per listed
// material; whichever scan / material the figure is, its lit colour under sun 3.35 + hemi 1.76 can still land near ACES
// white. Street crowd only (bindScanned opts.crowd; prologue / dialogue bindScanned(key) untouched), every body material
// except eyes / teeth / mouth: a soft shoulder on the lit colour (outgoingLight, linear, before tone mapping) above
// luminance 0.20 toward an asymptote 0.34 (~L 170 after the composite), rgb scaled together (hue kept), monotonic (fold
// order kept). Faded in with view distance 6 -> 16 m, so a crowd body at talking range keeps its R13 look.
// HK_CROWD_CAP (module top): window.hkNpc14(0/1) live A/B, ?npc14=0 at boot.
// R14b: the R14 A/B was ~0 because the ghost (claudia, street bottom-left, 15 m, in tree shade) never reached the knee:
// crowd-mask probe of the R14 shot = body mean L81 / p99 106 vs shaded asphalt L70, a flat blue-grey figure, not a clip.
// The shoulder only bites sunlit highlights; the ghost needs albedo: SCAN_TAME b14 (white cloth, extra multiply under
// hkCrowd14b) + knee 0.20 -> 0.12 / asymptote 0.14 -> 0.10 for the sunlit crowd. Street crowd only, as before.
const CROWD_CAP_SKIP = /Eye|Cornea|Teeth|Tongue|Mouth|Moisture|Lash/i;
function capCrowdExposure(m) {
  if (!m || !m.isMeshStandardMaterial || CROWD_CAP_SKIP.test(m.name || '') || m.userData.hkCap) return;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    sh.uniforms.hkCrowdCap = HK_CROWD_CAP;
    sh.uniforms.hkCrowd14b = HK_CROWD_14B;   // R14b
    if (sh.fragmentShader.includes('hkCapL')) return;
    const decl14b = sh.fragmentShader.includes('uniform float hkCrowd14b;') ? '' : 'uniform float hkCrowd14b;\n';   // tame (prev) may have declared it
    sh.fragmentShader = 'uniform float hkCrowdCap;\n' + decl14b + sh.fragmentShader.replace('#include <opaque_fragment>', `{
        float hkCapOn = hkCrowdCap * smoothstep(6.0, 16.0, length(vViewPosition));
        float hkCapL = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
        float hkCapK = mix(0.20, 0.12, hkCrowd14b), hkCapA = mix(0.14, 0.10, hkCrowd14b);   // R14b knee / asymptote
        if (hkCapOn > 0.0 && hkCapL > hkCapK) {
          float hkCapX = hkCapL - hkCapK;
          outgoingLight *= mix(1.0, (hkCapK + hkCapX / (1.0 + hkCapX / hkCapA)) / hkCapL, hkCapOn);
        }
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = function () { return prevKey.call(this) + '|hk-r14b-cap'; };
  m.userData.hkCap = 'r14';
  m.needsUpdate = true;
}

// Build a body from a loaded scan, with our bone names, standing at the origin.
function bindScanned(key, opts = {}) {
  const gltf = scanCache.get(key);
  if (!gltf) return null;
  // RenderPeople scans bind in a T-pose; Mike's reconstruction was generated
  // already standing with arms down, so only the scans need the correction.
  // Hints ride on the glTF scene's `extras`, which GLTFLoader exposes as
  // scene.userData.
  const hints = gltf.scene.userData || {};
  const model = cloneSkinned(gltf.scene);
  const bones = {};
  model.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      if (o.material) {
        o.material = o.material.clone();
        o.material.envMapIntensity = 0.85;
        if (opts.crowd) tameScanAlbedo(o.material, scanTameFor(key, o.material));   // R7/R13: street crowd only (prologue / dialogue untouched)
        if (opts.crowd) capCrowdExposure(o.material);   // R14: lit-colour shoulder, street crowd only
        if (opts.crowd) hookR15Crowd(o.material, key);       // R15: far white cap, cavity AO, skin warmth, hair strands
      }
    }
  });
  let usedMixamo = false;
  for (const [ours, theirs] of Object.entries(SCAN_BONE_MAP)) {
    let b = null;
    model.traverse(o => { if (!b && o.isBone && o.name === theirs) b = o; });
    // 扫描名找不到就按 Mixamo 名再找（Uthana 绑的南希）
    if (!b) {
      const mix = MIXAMO_BONE_MAP[ours];
      if (mix) model.traverse(o => { if (!b && o.isBone && o.name === mix) b = o; });
      if (b) usedMixamo = true;
    }
    if (b) bones[ours] = b;
  }
  // Uthana/Mixamo 骨架有三个问题，在这里一次修正：
  //  1) 朝向：骨架面朝 +X，游戏约定模型正面是 +Z，不转的话一走路就横着走（螃蟹步）；
  //  2) 尺寸：整个人只有 0.94 m，按 MIXAMO_HEIGHT 缩放到角色身高；
  //  3) 原点在胯部，脚在原点下约 0.56m，整体抬起让鞋底贴地。
  if (usedMixamo) {
    model.updateMatrixWorld(true);
    if (bones.head && bones.hips && bones.thighL && bones.thighR && bones.armL && bones.armR) {
      const P = k => bones[k].getWorldPosition(new THREE.Vector3());
      const up = P('head').sub(P('hips')).normalize();
      const right = P('thighR').sub(P('thighL')).add(P('armR').sub(P('armL')));
      right.addScaledVector(up, -right.dot(up));
      const fwd = new THREE.Vector3().crossVectors(up, right);
      model.rotation.y = -Math.atan2(fwd.x, fwd.z);
      model.updateMatrixWorld(true);
    }
    // 量真实的蒙皮网格（按骨骼变形后的顶点），不看几何体自带的包围盒 —— 十一 / 布伦纳
    // 的网格节点和骨架不在同一个坐标系里，原始包围盒差了一个数量级。每个模型量一次就缓存
    let minY, maxY;
    const mc = MIXAMO_MEASURE.get(key);
    if (mc && Math.abs(mc.rotY - model.rotation.y) < 1e-6) ({ minY, maxY } = mc);
    else {
      const box = new THREE.Box3().setFromObject(model, true);
      minY = box.min.y; maxY = box.max.y;
      MIXAMO_MEASURE.set(key, { minY, maxY, rotY: model.rotation.y });
    }
    const want = MIXAMO_HEIGHT[key];
    const s = (want && isFinite(maxY - minY) && maxY - minY > 0.1) ? want / (maxY - minY) : 1;
    model.scale.setScalar(s);
    if (isFinite(minY)) model.position.y = -minY * s;
    model.updateMatrixWorld(true);
  }
  // Hands-in-pockets body: the sleeves share cloth with the jacket, so a full
  // arm swing would drag the whole hem. Flag it for poseRig to damp.
  // non-enumerable: bindScanned() iterates Object.values(bones) to snapshot
  // rest poses, and a stray boolean there would crash the clone
  if (hints.pockets) Object.defineProperty(bones, 'pocketDamp', { value: true });
  if (!hints.armsAlreadyDown) alignArms(model, bones);
  // remember the rest pose of every driven bone: the poses below are deltas
  // from here, not absolute rotations, or correcting the A-pose would be
  // undone on the first frame
  for (const b of Object.values(bones)) {
    b.userData.rest = b.rotation.clone();
    b.userData.restY = b.position.y;
  }
  // capture the character-frame basis per bone, after the A-pose correction so
  // it describes the pose the game actually starts from
  computePoseAxes(model, bones);
  // 南希：头发丝 + 衣服风动（nancy-wind.js；发丝是异步挂上去的）
  if (key === 'nancy') attachNancyWind(model, bones);
  model.userData.mixamo = usedMixamo;
  return { model, bones, mixamo: usedMixamo };
}

function makeRig(palette) {
  const bones = {};
  const mk = (name, parent) => {
    const b = new THREE.Bone();
    b.name = name;
    if (parent) parent.add(b);
    bones[name] = b;
    return b;
  };
  const hips = mk('hips'); hips.position.y = HIP_Y;
  const spine = mk('spine', hips); spine.position.y = 0.22;
  const chest = mk('chest', spine); chest.position.y = 0.24;
  const neck = mk('neck', chest); neck.position.y = 0.20;
  const head = mk('head', neck); head.position.y = 0.10;

  const shL = mk('shoulderL', chest); shL.position.set(-0.20, 0.16, 0);
  const armL = mk('armL', shL);
  const faL = mk('forearmL', armL); faL.position.y = -0.28;
  const shR = mk('shoulderR', chest); shR.position.set(0.20, 0.16, 0);
  const armR = mk('armR', shR);
  const faR = mk('forearmR', armR); faR.position.y = -0.28;

  const thL = mk('thighL', hips); thL.position.set(-0.105, -0.05, 0);
  const snL = mk('shinL', thL); snL.position.y = -0.44;
  const ftL = mk('footL', snL); ftL.position.y = -0.42;
  const thR = mk('thighR', hips); thR.position.set(0.105, -0.05, 0);
  const snR = mk('shinR', thR); snR.position.y = -0.44;
  const ftR = mk('footR', snR); ftR.position.y = -0.42;

  const mesh = new THREE.SkinnedMesh(rigGeometry(palette), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.82, metalness: 0.02,
  }));
  mesh.castShadow = true;
  mesh.add(hips);
  // Skeleton() derives each boneInverse from bone.matrixWorld, so the chain
  // must be evaluated *before* the skeleton is built. Skip this and every
  // inverse is identity and the body explodes into loose parts on frame one.
  mesh.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(RIG_ORDER.map(n => bones[n]));
  mesh.bind(skeleton, mesh.matrixWorld.clone());

  // keep the tint of the whole outfit so the hit-flash can restore it
  mesh.userData.baseColors = new Float32Array(mesh.geometry.attributes.color.array);

  // the procedural rig's local axes already line up with the character frame,
  // so this is a no-op rotation-wise — but going through the same path means
  // there is only ever one pose path to reason about
  computePoseAxes(mesh, bones);
  return { mesh, bones };
}

// Walk/run/idle/dead pose for any rig. `p` is the shared pose record updated
// once per frame, so the player and every NPC animate from the same code.
function poseRig(bones, t, speed, add = null) {
  const moving = speed > 0.4;
  const freq = moving ? (4.2 + speed * 0.55) : 1.2;
  const amp = moving ? Math.min(1, speed / RUN) * 0.72 : 0.03;
  const ph = t * freq;
  const sw = Math.sin(ph) * amp, sw2 = Math.sin(ph + Math.PI) * amp;
  // rotate by delta from each bone's rest pose. Deltas are authored in the
  // character's own frame (pitch, twist, roll) and mapped into each bone's
  // parent space by setBoneDelta — the scans' bind axes point in directions a
  // local euler cannot express, and a plain rotation.set() turned their arms
  // out sideways the moment a gesture touched them.
  const R = (name, x, y, z) => setBoneDelta(bones[name], x, y, z);
  R('thighL', sw, 0, 0);
  R('thighR', sw2, 0, 0);
  R('shinL', -Math.max(0, sw) * 0.9 - 0.05, 0, 0);
  R('shinR', -Math.max(0, sw2) * 0.9 - 0.05, 0, 0);
  // Pockets: sleeves are part of the jacket cloth, so the arm swing is damped
  // hard and the elbow bend nearly removed — the body reads as walking with
  // its hands in its pockets rather than tearing the coat open.
  const aSwing = bones.pocketDamp ? 0.18 : 1.0;
  const aBend = bones.pocketDamp ? 0.15 : 1.0;
  R('armL', -sw2 * 0.85 * aSwing, 0, 0);
  R('armR', -sw * 0.85 * aSwing, 0, 0);
  R('forearmL', (-0.32 - Math.abs(sw2) * 0.4) * aBend, 0, 0);
  R('forearmR', (-0.32 - Math.abs(sw) * 0.4) * aBend, 0, 0);
  R('chest', moving ? 0.06 : Math.sin(t * 1.6) * 0.02, 0, 0);
  R('spine', moving ? 0.05 * Math.min(1, speed / RUN) : 0, 0, 0);
  R('head', 0, moving ? 0 : Math.sin(t * 0.55) * 0.22, 0);
  if (bones.hips) {
    const rest = bones.hips.userData.restY;
    bones.hips.position.y = (rest === undefined ? HIP_Y : rest)
      + Math.abs(Math.sin(ph)) * 0.045 * (moving ? 1 : 0);
  }
  if (add) add(bones);
}

function liftMikeClothingShadows(material) {
  const compile = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    // Mike's shirt and trousers share a material. Bind height keeps the lift below the shirt during animation.
    shader.vertexShader = 'varying float vClothingHeight;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n  vClothingHeight = position.y;');
    shader.fragmentShader = 'varying float vClothingHeight;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float lowerBody = 1.0 - smoothstep(0.70, 0.77, vClothingHeight);
      float albedoLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      diffuseColor.rgb *= 1.0 + lowerBody * 0.084 / (0.012 + albedoLuma);
    `);
  };
  material.customProgramCacheKey = () => `${cacheKey}|mike-clothing-shadows`;
}

function buildActor(heroKey = 'mike') {
  if (actor?.combat) meleeArena.remove(actor.combat);
  // 换身体之前把旧身体从场景里拿掉。boot() 在 loadScans() 之后会再 buildActor 一次；如果在那之前
  // （scanReady 还是 false）就 switchHero 过，旧的是程序化方块人（makeRig），以前它不会被移走：
  // 一直站在真十一身上不动 —— 棕色方块躯干 + 下垂的胳膊，念力时被染绿，还挡住举着的 NPC。
  if (actor?.root) { actor.motion?.setOverlay?.(null); scene.remove(actor.root); }
  const hero = HEROES[heroKey] || HEROES.mike;
  const scanned = scanReady ? bindScanned(hero.scan) : null;
  // bindScanned() returns { model, bones } — keep the same shape the NPC
  // constructor uses, or `mesh` is undefined and three.js silently skips
  // adding it, leaving only the shadow blob.
  const { mesh, bones } = scanned ? { mesh: scanned.model, bones: scanned.bones }
                                  : makeRig(hero.look || PLAYER_LOOK);
  const root = new THREE.Group();
  root.add(mesh);
  // 不再加脚底的圆形假阴影：角色本身就投射真实阴影，两个叠在一起很假

  root.position.copy(state.pos);
  // 第一人称要绕身体的左右轴往后仰（见 FP_TUNE.lean），先 yaw 再 pitch
  root.rotation.order = 'YXZ';
  scene.add(root);
  actor = {
    root, mesh, bones, t: 0, speed: 0, vel: state.vel, hero: heroKey,
    // the player wears a face too: he speaks during cutscenes and his mouth has
    // to move on the lines captioned with his own name
    face: attachFace(bones, { front: 1, seed: Math.random() * 40, root, mesh }),
    // modelled eyes, if this model has them (only the scans that were rebuilt
    // with ball geometry do; the rest return null and are simply skipped)
    eyes: attachEyes(root),
    gesture: HEROES[heroKey].voice || 'explain',
    // offphase the gesture rhythm per hero so switching does not look like the
    // same hand waving with a different face
    seed: Math.random() * 3,
  };
  // 头骨离脚底多高：第三人称镜头的高度、第一人称的眼睛位置都按它算
  root.updateMatrixWorld(true);
  actor.headH = bones.head ? bones.head.getWorldPosition(new THREE.Vector3()).y - root.position.y : 1.45;
  // 第一人称：自己身上离镜头太近的部分（脖子、肩膀顶、头发）在像素着色器里裁掉，
  // 低头时看到的是胸口、腿和脚，而不是从脖子里往下看
  mesh.traverse(o => {
    if (!o.isMesh || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (hero.scan === 'mike' && (m.name === 'mike_male_casualsuit03' || m.name === 'mike_shoes02')) {
        liftMikeClothingShadows(m);
        if (m.name === 'mike_shoes02') m.roughness = 0.54;
      }
      installFpClip(m);
    }
  });
  // 所有主角都用动捕素材（重定向到各自骨架）驱动走跑待机和动作，不走程序化 poseRig
  if (scanned) {
    try {
      const src = scanCache.get(hero.scan).scene;
      const hints = src.userData || {};
      // 麦克的夹克袖子和衣身是一块布（pockets）：手臂动作收到一半以内
      actor.motion = createHeroMotion(mesh, src, scanned.mixamo ? 'mixamo' : 'scan',
        { armDamp: hints.pockets ? 0.45 : 0, groundY: surfaceY });
    } catch (err) {
      console.warn('hero motion retarget failed', heroKey, err);
      actor.motion = null;
    }
  }
  // 南希（nancy.glb）没有 eye_A / eye_B 球眼，attachEyes 是 null：以前开放世界里的主角南希从不眨眼、眼珠不动（对话时直勾勾盯着）。
  //   她的眨眼是 blinkL / blinkR 形态键 + mixamorig 眼骨，和路人 / 关卡演员一样交给 face-life
  actor.faceLife = null;
  if (scanned && !actor.eyes) { try { actor.faceLife = makeFace(mesh, actor); } catch (err) { console.warn('hero makeFace failed', heroKey, err); } }
  // 音频驱动说话手势（hero-motion 内建 talk-gesture）：眼神 / 眨眼交给 faceLife（有球眼的主角 faceLife = null，眼珠仍走 eyes.js）
  // batch1：主角口型（lipsync.js，有 jawOpen 形态键才有，否则 null）；有形态键口型就藏掉 face.js 的程序化口腔，免得两张嘴
  actor.mouth = null;
  if (scanned) { try { actor.mouth = makeMouth(mesh); } catch (err) { console.warn('hero makeMouth failed', heroKey, err); } }
  if (actor.mouth && actor.face && actor.face.mouth) actor.face.mouth.visible = false;
  if (actor.motion && actor.motion.bindFace) actor.motion.bindFace(actor.faceLife, actor.mouth);
  meleeArena.add(actor, { profile: FIGHTERS.player, faction: 'player', ai: false, player: true, health: player });
}

const ACTOR_HEAD = out => (actor && actor.bones && actor.bones.head ? actor.bones.head.getWorldPosition(out) : null);
function animateActor(dt) {
  if (!actor) return;
  actor.t += dt;
  // 倒地：骨骼完全交给布娃娃
  if (player.rag) { FP_CLIP.uFpOn.value = 0; return; }
  const overlay = b => {
    // 中弹：0.06 秒内猛地一抽，然后慢慢缓过来；方向跟着子弹从哪边来
    if (actor.hitReact) {
      const h = actor.hitReact, s = h.side;
      const k = h.t < 0.06 ? h.t / 0.06 : Math.exp(-(h.t - 0.06) * 5);
      if (h.part === 'head') {
        addBoneDelta(b.head, 0.75 * k, 0.55 * s * k, 0.2 * s * k);
        addBoneDelta(b.chest, -0.2 * k, 0.2 * s * k, 0);
      } else if (h.part === 'leg') {
        const L = h.limb || 'L';
        addBoneDelta(b['shin' + L], 0.8 * k, 0, 0);
        addBoneDelta(b['thigh' + L], -0.35 * k, 0, 0);
        addBoneDelta(b.spine, -0.25 * k, 0, 0.15 * (L === 'L' ? 1 : -1) * k);
      } else if (h.part === 'arm') {
        addBoneDelta(b.chest, 0, 0.45 * s * k, 0);
        addBoneDelta(b['forearm' + (h.limb || 'R')], -0.9 * k, 0, 0);
        addBoneDelta(b.head, 0.2 * k, 0, 0);
      } else {
        addBoneDelta(b.spine, -0.4 * k, 0.32 * s * k, 0);
        addBoneDelta(b.chest, -0.3 * k, 0.3 * s * k, 0);
        addBoneDelta(b.head, 0.35 * k, 0.15 * s * k, 0);
      }
    }
    // 打到树 / 墙：右手疼得往回缩、甩手，手越伤抖得越久
    if (actor.handPain > 0) {
      const p = actor.handPain, s = Math.sin(Math.min(1, (1 - p) * 4) * Math.PI * 0.5) * p;
      const tremble = Math.sin(actor.t * 38) * 0.18 * p;
      blendBoneDelta(b.armR, -0.75 + tremble * 0.4, 0, -0.25, s);
      blendBoneDelta(b.forearmR, -1.75 + tremble, 0, 0, s);
      addBoneDelta(b.chest, 0.1 * s, -0.2 * s, 0);
      addBoneDelta(b.head, 0.25 * s, -0.3 * s, 0);
    }
  };
  if (actor.combat?.driven) {
    // The shared combat update samples both fighters before resolving contact.
  } else if (actor.motion) {
    // 程序化层（锁脚 / 看向 / 待机四处看）：远处的人物跳过；第一人称时不动自己的头
    setMotionCamera(camera);
    actor.motion.headLife = !(state.fp && !cine && !state.freecam);
    // 第三人称自由走动：主角的头顺着镜头方向瞟；路人走近主角时会看过来（过场里都不做）
    actor.motion.camLook = !state.fp && !cine && !state.freecam;
    setMotionAttention(cine ? null : ACTOR_HEAD);
    actor.motion.update(dt, actor.speed);
    overlay(actor.bones);
  } else {
    poseRig(actor.bones, actor.t, actor.speed, overlay);
  }
  // 第一人称时把头缩没（镜头在眼睛里，不能看到自己脸的内侧）、打开近处裁切、
  // 身体绕脚往后仰一点（动捕待机是前倾的，头比脚靠前 25–30 cm，不仰的话低头时
  // 脚藏在胸口后面）；过场里全部恢复
  const fpBody = state.fp && !cine && !state.freecam;
  if (actor.bones.head) actor.bones.head.scale.setScalar(fpBody ? 0.001 : 1);
  FP_CLIP.uFpOn.value = fpBody ? 1 : 0;
  actor.root.rotation.x = fpBody ? -FP_TUNE.lean : 0;
  // Speech. Applied after poseRig so the gesture replaces the walk-cycle arms
  // rather than being overwritten by them a frame later.
  const heroTalking = !!(cine && cine.talking && cine.talking.hero);
  if (actor.face) updateFace(actor.face, dt, heroTalking, 1);
  // The player's eyes are only visible in third person and in cutscenes (first
  // person hides the head entirely), so skipping the work in first person saves
  // two bone updates a frame for no visible loss.
  if (actor.eyes) {
    if (fpBody) { actor.eyes.look = null; }
    else if (cine && cine.standIn) lookAt(actor.eyes, cine.standIn.position);
    updateEyes(actor.eyes, dt);
  }
  // 有 motion 的主角：说话手势交给 motion-life 文字节奏 / talk-gesture 音频手势，不再叠程序化 applyGesture（两层打架）；没 motion 的照旧
  const heroMoTalk = !!(actor.motion && (actor.motion.talkGestureBusy || (actor.motion.life && actor.motion.life.talking)));
  if (heroTalking && !heroMoTalk) applyGesture(actor.bones, actor.t, true, actor.gesture, actor.seed || 0);
  // 眨眼 / 眼骨放在动捕、受击叠加、说话点头、手势全部写完之后（眼睛按这一帧最终的头算）；第一人称头缩没了，不做
  if (actor.faceLife && !fpBody) actor.faceLife.update(dt);
  if (actor.mouth) actor.mouth.update(dt);   // batch1：口型形态键在动捕 / 手势之后写
  if (actor.handPain > 0) actor.handPain = Math.max(0, actor.handPain - dt * (1.6 - Math.min(0.9, (player.hand || 0) / 110)));
}

// =========================================================================
//  PARTICLES
//
//  One pool, one draw call, two blend modes. Every impact is a burst of
//  particles with its own colour, drag and gravity, so blood, sparks and
//  dust are the same system with different numbers rather than three systems.
// =========================================================================
const PARTICLE_VS = `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vAlpha = aAlpha; vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (320.0 / max(0.1, -mv.z));
    gl_Position = projectionMatrix * mv;
  }`;
const PARTICLE_FS = `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = dot(d, d);
    if (r > 0.25) discard;
    float a = vAlpha * smoothstep(0.25, 0.02, r);
    gl_FragColor = vec4(vColor, a);
  }`;

class ParticlePool {
  constructor(max, blending) {
    this.max = max;
    this.n = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.size0 = new Float32Array(max);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.geo = g;
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS,
      transparent: true, depthWrite: false, blending,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(o) {
    const {
      x, y, z, vx, vy, vz, spread = 1, count = 20,
      color = 0x8b1414, colorJitter = 0.15, size = 0.1, sizeJitter = 0.5,
      life = 0.7, lifeJitter = 0.4, drag = 2.2, gravity = 9, dir = null,
    } = o;
    const c = new THREE.Color(color);
    for (let k = 0; k < count; k++) {
      if (this.n >= this.max) break;
      const i = this.n++;
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      let ux = (Math.random() - 0.5) * 2, uy = (Math.random() - 0.5) * 2, uz = (Math.random() - 0.5) * 2;
      const l = Math.hypot(ux, uy, uz) || 1;
      ux /= l; uy /= l; uz /= l;
      if (dir) { ux = ux * 0.55 + dir.x; uy = uy * 0.55 + dir.y + 0.35; uz = uz * 0.55 + dir.z; }
      const sp = spread * (0.45 + Math.random());
      this.vel[i * 3] = ux * sp + (vx || 0);
      this.vel[i * 3 + 1] = uy * sp + (vy || 0);
      this.vel[i * 3 + 2] = uz * sp + (vz || 0);
      const j = 1 + (Math.random() - 0.5) * 2 * colorJitter;
      this.col[i * 3] = Math.min(1, c.r * j);
      this.col[i * 3 + 1] = Math.min(1, c.g * j);
      this.col[i * 3 + 2] = Math.min(1, c.b * j);
      this.size0[i] = size * (1 + (Math.random() - 0.5) * sizeJitter);
      this.size[i] = this.size0[i];
      this.life[i] = this.maxLife[i] = life * (1 + Math.random() * lifeJitter);
      this.alpha[i] = 1;
      this.drag[i] = drag;
      this.grav[i] = gravity;
    }
    this.geo.setDrawRange(0, this.n);
  }

  update(dt) {
    let n = this.n;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // swap-remove with the last live particle
        n--;
        if (i !== n) {
          for (let c = 0; c < 3; c++) {
            this.pos[i * 3 + c] = this.pos[n * 3 + c];
            this.vel[i * 3 + c] = this.vel[n * 3 + c];
            this.col[i * 3 + c] = this.col[n * 3 + c];
          }
          this.size[i] = this.size[n]; this.size0[i] = this.size0[n];
          this.alpha[i] = this.alpha[n];
          this.life[i] = this.life[n]; this.maxLife[i] = this.maxLife[n];
          this.drag[i] = this.drag[n]; this.grav[i] = this.grav[n];
        }
        i--;
        continue;
      }
      const d = 1 - Math.min(0.95, this.drag[i] * dt);
      this.vel[i * 3] *= d;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt;
      this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const floor = surfaceY(this.pos[i * 3], this.pos[i * 3 + 2]) + 0.02;
      if (this.pos[i * 3 + 1] < floor) {
        this.pos[i * 3 + 1] = floor;
        this.vel[i * 3 + 1] *= -0.22;
        this.vel[i * 3] *= 0.5; this.vel[i * 3 + 2] *= 0.5;
      }
      const t = this.life[i] / this.maxLife[i];  // 1 → 0
      this.alpha[i] = t * t;
      this.size[i] = this.size0[i] * (0.55 + 0.75 * t);
    }
    this.n = n;
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }
}

let bloodPS = null, sparkPS = null, dustPS = null;
function initParticles() {
  bloodPS = new ParticlePool(900, THREE.NormalBlending);
  sparkPS = new ParticlePool(400, THREE.AdditiveBlending);
  dustPS = new ParticlePool(300, THREE.NormalBlending);
}

// =========================================================================
//  COMBAT — world actors, combat feedback and physics integration
// =========================================================================
let npcs = [];
let gameTime = 0;
let hitStop = 0;
let shake = 0;
let worldDuel = null;
let combatObserver = null;
const knockdownSpeed = { jab: 2.2, cross: 2.5, grapple: 2.7, kick: 3, victory: 3 };
function hasNpcPhysicsBody(n) { return !!(n.rag || n.combat?.knockback); }

const meleeArena = new CombatArena({
  ground: surfaceY,
  blocked: collides,
  onMove(f) {
    if (!f.player) return;
    state.pos.copy(f.p);
    if (physReady) physics.setPlayerPosition(f.p.x, f.p.y, f.p.z);
  },
  onImpulse(f, dir, push) {
    if (f.player || !physReady) return false;
    if (!f.knockback) {
      const world = physics.worldRef();
      const { RAPIER, P_RADIUS } = physics;
      const feetOffset = f.height * 0.5;
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(f.p.x, f.p.y + feetOffset, f.p.z)
        .lockRotations().setLinearDamping(1.6).setCcdEnabled(true));
      world.createCollider(RAPIER.ColliderDesc.capsule(feetOffset - P_RADIUS, P_RADIUS)
        .setMass(70).setFriction(0.25).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setCollisionGroups(physics.GROUP_RAGDOLL), body);
      f.knockback = { body, feetOffset, destroy: () => world.removeRigidBody(body) };
      f.pushX = f.pushZ = 0;
      f.actor.vel.set(0, 0, 0);
    }
    const kb = f.knockback;
    const impulse = kb.body.mass() * push;
    kb.body.applyImpulse({ x: dir.x * impulse, y: (dir.y ?? 0) * impulse, z: dir.z * impulse }, true);
    kb.until = gameTime + 0.75;
    return true;
  },
  onHit(f, attacker, blocked, damage, point, dir) {
    if (!f.player) {
      if (!f.duel) f.actor.hostile = true;
      if (!blocked) f.actor.flash = 0.68;
    }
    if (f.player) playerHurt(blocked);
    if (f.player || attacker.player) shake = Math.max(shake, blocked ? 0.14 : 0.22);
    if (blocked) {
      sparkPS.emit({ x: point.x, y: point.y, z: point.z, dir, spread: 1.8,
        count: 5, color: 0xffdcbc, size: 0.034, life: 0.16, drag: 5 });
    } else if (!f.duel) {
      bloodPS.emit({ x: point.x, y: point.y, z: point.z, dir, spread: 2.7,
        count: 13, color: 0x8a0f12, size: 0.047, life: 0.45, drag: 3, gravity: 9 });
    }
  },
  onDown(f, dir, lethal, attack) {
    meleeArena.clearKnockback(f);
    const a = f.actor;
    if (lethal) { if (f.player) playerDown(dir, 'body'); else a.die(dir); return false; }
    // Keep the Rapier load bounded even when several finishers connect together.
    let active = player.rag ? 1 : 0;
    for (const n of npcs) if (n.rag) active++;
    if (active >= 2) return false;
    const rag = makeRagdollFor(a, 0.07);
    if (!rag) return false;
    if (f.player) player.rag = rag;
    else a.ragState = 'melee';
    const speed = knockdownSpeed[attack] ?? (f.heavy ? 2.7 : 2.2);
    rag.setVelocity({ x: dir.x * speed, y: 0.16, z: dir.z * speed },
      { x: dir.z * 2.1, y: 0, z: -dir.x * 2.1 });
    return true;
  },
  onRise(f) {
    if (!f.actor.rag) return;
    beginGetUp(f.actor);
    if (f.player) { player.rag = null; meleeArena.onMove(f); }
  },
  onPose(f, dt) {
    if (f.actor.rising) applyRising(f.actor, dt);
    const flinch = f.flinch * f.flinch;
    if (flinch > 0) {
      const side = f.facing === 'left' ? -1 : f.facing === 'right' ? 1 : 0;
      const front = f.facing === 'back' ? -1 : 1;
      addBoneDelta(f.bones.chest, -0.07 * front * flinch, 0.12 * side * flinch, 0.08 * side * flinch);
      addBoneDelta(f.bones.head, 0.12 * front * flinch, 0.14 * side * flinch, 0);
    }
  },
  onContact(f, target, frame, outcome, damage, gap, point, direction) {
    if (f.player && !target && outcome === 'miss' && f.attack !== 'kick' && f.attack !== 'victory') punchWorld(direction);
    if (combatObserver) combatObserver(f, target, frame, outcome, damage, gap, point);
  },
});

class NPC {
  constructor(x, z, opts = {}) {
    const look = opts.look || NPC_LOOKS[(Math.random() * NPC_LOOKS.length) | 0];
    const scanKeys = CROWD_SCANS;
    const scanKey = opts.scan || scanKeys[(Math.random() * scanKeys.length) | 0];
    const scanned = scanReady ? bindScanned(scanKey, { crowd: true }) : null;
    this.scanKey = scanned ? scanKey : 'rig:' + NPC_LOOKS.indexOf(look);   // R14 probe: which body this is
    const rig = scanned ? { mesh: scanned.model, bones: scanned.bones }
                        : makeRig(look);
    const { mesh, bones } = rig;
    const root = new THREE.Group();
    root.add(mesh);

    root.position.set(x, surfaceY(x, z), z);
    root.userData.hkNpc = this.scanKey;   // R14 iso layer 'crowd'
    scene.add(root);

    this.root = root;
    this.mesh = mesh;
    this.bones = bones;
    this.blob = null;          // 圆形假阴影已去掉，只保留真实投影
    this.vel = new THREE.Vector3();
    this.hp = 100;
    this.maxHp = 100;
    this.t = Math.random() * 10;
    this.speed = 0;
    this.stagger = 0;
    this.flash = 0;
    this.dead = false;
    this.deadT = 0;
    this.home = new THREE.Vector3(x, 0, z);
    this.wander = new THREE.Vector3(x, 0, z);
    this.wanderT = 0;
    this.hostile = false;
    this.rag = null;           // 念力举起 / 抛飞时的布娃娃（ragdoll.js）
    this.ragState = null;      // 'held' | 'flying' | 'down' | 'dead'
    this.rising = null;        // 摔倒后爬起来的过渡
    this.baseColors = mesh.userData.baseColors;
    // 路人也用动捕的待机 / 走 / 跑（和主角同一套素材，重定向到各自的扫描骨架）
    this.motion = null;
    if (scanned) {
      try { this.motion = createHeroMotion(mesh, scanCache.get(scanKey).scene, scanned.mixamo ? 'mixamo' : 'scan', { randomPhase: true, groundY: surfaceY }); }
      catch (err) { console.warn('npc motion retarget failed', scanKey, err); }
    }
    // 路人也眨眼（face-life.js）：只有带 blinkL / blinkR 形态键或眼骨的扫描模型才有，程序化假人是 null
    this.faceLife = null;
    if (scanned) { try { this.faceLife = makeFace(mesh, this); } catch (err) { console.warn('npc makeFace failed', scanKey, err); } }
    // batch1：路人口型（有 jawOpen 才有）；开放世界路人目前没有台词触发，先接好 update / bindFace，以后 NPC 开口直接 this.mouth.speak(text, sec)
    this.mouth = null;
    if (scanned) { try { this.mouth = makeMouth(mesh); } catch (err) { console.warn('npc makeMouth failed', scanKey, err); } }
    if (this.motion && this.motion.bindFace) this.motion.bindFace(this.faceLife, this.mouth);
  }

  die(dir) {
    this.dead = true;
    this.deadT = 0;
    this.hp = 0;
    this.fallDir = new THREE.Vector3(dir.x, 0, dir.z).normalize();
    // face away from the blow so the fall tips in the same direction the hit pushed.
    // The tilt is applied about local X, so the yaw has to be evaluated first —
    // the default XYZ order would spin the already-lying body about the world
    // Y axis and leave it hovering on its side.
    this.root.rotation.order = 'YXZ';
    this.fallYaw = Math.atan2(dir.x, dir.z) + Math.PI;
    // 记下倒下那一刻的姿态：瘫软从这里过渡过去，而不是先弹回静止姿态再倒
    this.deathFrom = {};
    for (const [k, b] of Object.entries(this.bones)) if (b && b.isBone) this.deathFrom[k] = b.quaternion.clone();
    bloodPS.emit({
      x: this.root.position.x, y: 1.0, z: this.root.position.z, dir: this.fallDir,
      spread: 3.2, count: 60, color: 0x6e0a0d, colorJitter: 0.4,
      size: 0.1, sizeJitter: 0.9, life: 1.4, lifeJitter: 0.7, drag: 1.2, gravity: 11,
    });
    log('NPC 被击倒', 'warn');
    // 有物理就倒成布娃娃：顺着这一拳的方向飞出、翻倒、四肢瘫软落地
    if (makeRagdollFor(this, 0.04)) {
      this.ragState = 'dead'; this.deadT = 0;
      this.rag.setVelocity({ x: this.fallDir.x * 4.2, y: 1.6, z: this.fallDir.z * 4.2 },
        { x: this.fallDir.z * 3.2, y: (Math.random() - 0.5) * 1.5, z: -this.fallDir.x * 3.2 });
    }
  }

  // ground + building collision, the same test the player uses
  move(dt) {
    const p = this.root.position;
    this.vel.y -= GRAV * dt;
    const nx = p.x + this.vel.x * dt;
    const nz = p.z + this.vel.z * dt;
    if (!collides(nx, p.z)) p.x = nx; else { this.vel.x *= -0.25; }
    if (!collides(p.x, nz)) p.z = nz; else { this.vel.z *= -0.25; }
    p.y += this.vel.y * dt;
    const floor = surfaceY(p.x, p.z);
    if (p.y <= floor) { p.y = floor; this.vel.y = 0; this.onGround = true; }
    else this.onGround = false;
    // ground friction — this is what makes a knockback slide and settle
    const fr = this.onGround ? 5.5 : 0.4;
    const damp = 1 - Math.min(0.9, fr * dt);
    this.vel.x *= damp; this.vel.z *= damp;
  }

  update(dt, playerPos) {
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 4);
      const f = this.flash * this.flash;
      if (this.baseColors) {
        // the hit flash is painted into the vertex colours rather than emissive,
        // so a blood-red flash cannot bleed onto the ground through lighting
        const a = this.mesh.geometry.attributes.color.array;
        const b = this.baseColors;
        for (let i = 0; i < a.length; i += 3) {
          a[i] = b[i] + (1 - b[i]) * f * 0.85;
          a[i + 1] = b[i + 1] * (1 - f * 0.72);
          a[i + 2] = b[i + 2] * (1 - f * 0.78);
        }
        this.mesh.geometry.attributes.color.needsUpdate = true;
      } else {
        // scanned bodies carry textures, not per-vertex colours; an emissive
        // pulse reads the same hit and cannot corrupt the skin.
        this.mesh.traverse?.(o => {
          if (o.material && o.material.emissive) o.material.emissive.setRGB(f * 0.55, 0, 0);
        });
      }
    }
    this.t += dt;

    // The knockback capsule or ragdoll owns the NPC's motion until release.
    if (hasNpcPhysicsBody(this) || this.gone) return;

    if (this.dead) {
      this.deadT += dt;
      // collapse: the body goes limp *first*, then the whole figure tips over
      // about its feet. Posing limply matters — without it the corpse falls
      // like a plank with its arms still out.
      const limp = Math.min(1, this.deadT / 0.45);
      const R = (name, x, y, z) => {
        const b = this.bones[name];
        if (!b) return;
        const from = this.motion && this.deathFrom && this.deathFrom[name];
        if (from) { setBoneDelta(b, x, y, z); b.quaternion.slerpQuaternions(from, _bq2.copy(b.quaternion), limp); }
        else setBoneDelta(b, x * limp, y * limp, z * limp);
      };
      R('armL', -0.35, 0, -0.55);
      R('armR', -0.35, 0, 0.55);
      R('forearmL', -0.55, 0, 0);
      R('forearmR', -0.55, 0, 0);
      R('thighL', -0.12, 0, 0);
      R('thighR', -0.28, 0, 0);
      R('shinL', 0.55, 0, 0);
      R('shinR', 0.35, 0, 0);
      R('head', 0.25, 0, 0);
      R('spine', 0.1, 0, 0);

      const k = Math.min(1, this.deadT / 0.85);
      const ease = 1 - Math.pow(1 - k, 3);
      // The tilt pivots about the ankles, which sit at the root origin, so a
      // prone body lies in the horizontal plane y = root.position.y. Anything
      // more than a body's half-thickness there reads as floating; this small
      // lift just keeps the back from sinking into the grass.
      this.root.rotation.y = this.fallYaw || 0;
      const tilt = -ease * (Math.PI / 2) * 0.94;
      this.root.rotation.x = tilt;
      if (this.blob) this.blob.material.opacity = 0.3 * (1 - Math.min(1, this.deadT / 3));
      if (this.deadT > 3) {
        const f = Math.min(1, (this.deadT - 3) / 1.2);
        // a scanned body is a glTF scene graph, not one skinned mesh — fade
        // every material under it, or the corpse never disappears
        this.mesh.traverse?.(o => { if (o.material) o.material.opacity = 1 - f; });
        if (this.mesh.material) {
          this.mesh.material.transparent = true;
          this.mesh.material.opacity = 1 - f;
        }
      }
      // Slide along the surface while the body tilts around its ankles.
      const damp = 1 - Math.min(0.9, 5.5 * dt);
      this.vel.x *= damp; this.vel.z *= damp;
      this.root.position.x += this.vel.x * dt;
      this.root.position.z += this.vel.z * dt;
      this.root.position.y = surfaceY(this.root.position.x, this.root.position.z) + 0.14 * ease;
      return;
    }

    if (this.combat?.driven) return;
    const dx = playerPos.x - this.root.position.x;
    const dz = playerPos.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);

    let wantX = 0, wantZ = 0;
    if (this.gun && !this.rising && this.stagger <= 0) {
      // 枪手：保持距离、举枪瞄准、点射（见 GUNFIGHT 一节）
      const w = gunmanThink(this, dt, dx, dz, dist);
      wantX = w.x; wantZ = w.z;
    } else if (this.rising) {
      // 从地上爬起来：这段时间不走动
    } else if (this.stagger > 0) {
      // staggered: no steering, the impulse owns the motion
      this.stagger = Math.max(0, this.stagger - dt * 2.6);
      this.speed *= 0.85;
    } else if (wantX === 0 && wantZ === 0 && dist >= 1.35 && this.t > this.wanderT) {
      const wx = this.wander.x - this.root.position.x;
      const wz = this.wander.z - this.root.position.z;
      const wl = Math.hypot(wx, wz);
      if (wl < 0.7) {
        // arrived: pause briefly, then pick the next spot. The old 3–8 s
        // pause meant a pedestrian stood still most of the time.
        this.wanderT = this.t + 0.5 + Math.random() * 1.5;
        const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 7;
        this.wander.set(this.home.x + Math.cos(a) * r, 0, this.home.z + Math.sin(a) * r);
      } else { wantX = wx / wl; wantZ = wz / wl; }
    }

    const accel = this.onGround ? 9 : 1.5;
    // 路人散步 1.3 m/s；被打急了追人是小跑 3.2 m/s（玩家慢走追不上，按 Shift 跑得掉）
    const pace = this.gun ? 1.4 : this.hostile ? 3.2 : 1.3;
    this.vel.x += (wantX * pace - this.vel.x) * Math.min(1, accel * dt * 0.5);
    this.vel.z += (wantZ * pace - this.vel.z) * Math.min(1, accel * dt * 0.5);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.move(dt);

    // Face where the feet are going. Facing the player while walking to a
    // wander target makes the body walk sideways — a crab. Only stare at the
    // player when close and hostile (a fight) or standing still nearby.
    const targetYaw = (this.hostile && (dist < 6 || (this.gun && this.gun.aiming))) ? Math.atan2(dx, dz)
      : (this.speed > 0.4 ? Math.atan2(this.vel.x, this.vel.z)
        : (dist < 4 ? Math.atan2(dx, dz) : this.root.rotation.y));
    let d = targetYaw - this.root.rotation.y;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.root.rotation.y += d * Math.min(1, 7 * dt);

    if (this.motion) {
      this.motion.update(dt, this.speed);
      if (dist < 45) r15CrowdLife(this, dt, addBoneDelta);   // R15: synced arm swing, breathing, weight shift, head look-around
      if (this.faceLife && dist < 45) this.faceLife.update(dt);
      if (this.mouth && dist < 45) this.mouth.update(dt);
    } else poseRig(this.bones, this.t, this.speed);
    if (this.rising) applyRising(this, dt);
    if (this.gun) updateGunPose(this, dt);
  }
}

// 把一个“角色坐标系里的姿态增量”按权重 w 混到骨骼当前姿态上（当前姿态通常
// 是动捕刚写进去的那一帧）。w=0 不动，w=1 等于 setBoneDelta。
const _bq1 = new THREE.Quaternion(), _bq2 = new THREE.Quaternion();
function blendBoneDelta(b, x, y, z, w) {
  if (!b || !(w > 0)) return;
  if (w >= 1) { setBoneDelta(b, x, y, z); return; }
  _bq1.copy(b.quaternion);
  setBoneDelta(b, x, y, z);
  b.quaternion.slerpQuaternions(_bq1, _bq2.copy(b.quaternion), w);
}

function spawnNPCs(count = 6) {
  // ring around the spawn so a test hit is findable in the first second
  const base = state.pos.clone();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.4;
    const r = 5 + (i % 3) * 3.4;
    let x = base.x + Math.cos(a) * r;
    let z = base.z + Math.sin(a) * r;
    // nudge out of a building if the ring landed inside one
    for (let k = 0; k < 12 && collides(x, z); k++) { x += Math.cos(a) * 1.2; z += Math.sin(a) * 1.2; }
    const npc = new NPC(x, z, { scan: CROWD_SCANS[i % CROWD_SCANS.length] });
    npcs.push(npc);
    meleeArena.add(npc, { faction: 'crowd' });
  }
  log(`NPC：${npcs.length} 名（动捕动画 · 受击 / 击倒）`);
}

// ---- player combat state ----
const player = { hp: 100, maxHp: 100, hurtT: 0 };

function playerHurt(blocked) {
  player.hurtT = 1;
  flashScreen(blocked ? 0.13 : 0.31);
  updateHpBar();
}

let hurtEl = null;
function flashScreen(a) {
  if (!hurtEl) {
    hurtEl = document.createElement('div');
    hurtEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:26;'
      + 'background:radial-gradient(ellipse at center, rgba(120,0,0,0) 35%, rgba(120,0,0,.85) 100%);'
      + 'opacity:0;transition:opacity .18s';
    document.body.appendChild(hurtEl);
  }
  hurtEl.style.opacity = String(a);
  clearTimeout(flashScreen._t);
  flashScreen._t = setTimeout(() => { hurtEl.style.opacity = '0'; }, 130);
}

let hpBarEl = null, hpFillEl = null;
function updateHpBar() {
  if (!hpBarEl) {
    hpBarEl = document.createElement('div');
    hpBarEl.style.cssText = 'position:fixed;left:24px;bottom:112px;width:220px;height:10px;'
      + 'z-index:25;background:rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.25);'
      + 'border-radius:5px;overflow:hidden;pointer-events:none';
    hpBarEl.id = 'hpbar';
    hpFillEl = document.createElement('div');
    hpFillEl.style.cssText = 'height:100%;width:100%;background:linear-gradient(90deg,#b3271f,#e0584a);'
      + 'transition:width .15s';
    hpBarEl.appendChild(hpFillEl);
    document.body.appendChild(hpBarEl);
  }
  hpFillEl.style.width = (100 * player.hp / player.maxHp) + '%';
}

function doMelee() {
  if (!state.running || state.void || cine || !actor) return false;
  return meleeArena.press(actor.combat, state.yaw + Math.PI);
}
// Melee events → hit-stop / camera shake / sound hooks. Call once per frame right after
// `meleeArena.step(dt)`. Sounds are events only: listen with
//   addEventListener('melee', e => { /* e.detail.sound: punch_light | punch_heavy | kick_heavy | block | guard_break | whiff | body_fall | getup | grunt | grapple_throw */ })
const meleeLog = [];
const _mev = new THREE.Vector3();
function applyMeleeEvents() {
  if (!meleeArena || !meleeArena.drainEvents) return;
  const evs = meleeArena.drainEvents();
  for (const ev of evs) {
    const camD = ev.point ? camera.position.distanceTo(_mev.fromArray(ev.point)) : 10;
    const falloff = THREE.MathUtils.clamp(1 - camD / 25, 0, 1);
    if (ev.hitStop > 0) hitStop = Math.max(hitStop, ev.hitStop);
    if (ev.shake > 0) shake = Math.max(shake, ev.pv ? ev.shake : ev.shake * falloff);
    ev.camD = +camD.toFixed(2);
    meleeLog.push(ev);
    if (meleeLog.length > 48) meleeLog.shift();
    if (ev.sound) dispatchEvent(new CustomEvent('melee', { detail: ev }));
  }
}

function clearCombatDuel() {
  if (!worldDuel) return;
  for (const f of [worldDuel.a, worldDuel.b]) {
    const n = f.actor;
    if (n.rag) n.rag.destroy();
    meleeArena.remove(f);
    n.motion?.mixer.stopAllAction();
    scene.remove(n.root);
    const i = npcs.indexOf(n);
    if (i >= 0) npcs.splice(i, 1);
  }
  worldDuel = null;
}

function spawnCombatDuel(opts = {}) {
  if (!DEV || !state.running || state.void || pro?.active || !scanCache.has('nancy')) return null;
  const scan = opts.opponent || 'brenner';
  if (!scanCache.has(scan)) return null;
  const yaw = opts.yaw ?? state.yaw + Math.PI / 2;
  const dx = Math.sin(yaw) * 1.5, dz = Math.cos(yaw) * 1.5;
  let x = opts.x ?? state.pos.x - Math.sin(state.yaw) * 4;
  let z = opts.z ?? state.pos.z - Math.cos(state.yaw) * 4;
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
  for (let i = 0; i < 32; i++) {
    if (!collides(x, z) && !collides(x - dx, z - dz) && !collides(x + dx, z + dz)) break;
    if (opts.x != null || opts.z != null || i === 31) return null;
    x += fx * 0.45; z += fz * 0.45;
  }
  clearCombatDuel();
  const nanxi = new NPC(x - dx, z - dz, { scan: 'nancy' });
  const opponent = new NPC(x + dx, z + dz, { scan });
  nanxi.wanderT = opponent.wanderT = Infinity;
  nanxi.root.rotation.y = yaw;
  opponent.root.rotation.y = yaw + Math.PI;
  let seed = opts.seed;
  const random = Number.isInteger(seed) ? () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  } : Math.random;
  worldDuel = startDuel(meleeArena, nanxi, opponent, { opponentProfile: opts.profile || FIGHTERS.trained, random });
  if (!worldDuel) { scene.remove(nanxi.root, opponent.root); return null; }
  npcs.push(nanxi, opponent);
  log('南希对练 · E / J 出拳 · C 格挡 · X 闪躲');
  return worldDuel;
}

// =========================================================================
//  拳头打树 / 打墙：树会被打得晃、掉叶子、崩树皮；墙崩出墙渣、留下裂纹；
//  南希的手会受伤（掉血、手疼甩手、伤重了滴血、出拳变弱，H 治好）
// =========================================================================
function punchWorld(fwd) {
  if (!physReady || !actor) return false;
  const H = actor.headH || 1.45;
  const oy = state.pos.y + H * 0.8;
  // 树：直接打树干的真实网格（碰撞盒比树干粗一圈，用它的话木屑会在半空崩出来）
  const th = trunkRay(state.pos.x, oy, state.pos.z, fwd, 1.25);
  let P, N, tree = null;
  if (th) {
    P = th.point; N = th.normal;
    let bd = 2;
    for (const t of treeSpots) { const d = Math.hypot(t.x - P.x, t.z - P.z); if (d < bd) { bd = d; tree = t; } }
    tree = tree || { x: P.x - N.x * 0.15, z: P.z - N.z * 0.15, y: state.pos.y };
  } else {
    const hit = physics.castStatic(state.pos.x, oy, state.pos.z, fwd.x, 0, fwd.z, 1.1);
    if (!hit || Math.abs(hit.ny) > 0.7) return false;
    // 打到的是树的碰撞盒、但拳头没碰到树干：落空
    for (const t of treeSpots) if (Math.hypot(t.x - hit.x, t.z - hit.z) < (t.radius || 0.3) + 0.2) return false;
    P = new THREE.Vector3(hit.x, hit.y, hit.z);
    N = new THREE.Vector3(hit.nx, hit.ny, hit.nz);
  }
  state.lastPunch = { kind: tree ? 'tree' : 'wall', mesh: !!th, p: P.toArray().map(v => +v.toFixed(2)),
    from: [+state.pos.x.toFixed(2), +state.pos.z.toFixed(2)], tree: tree ? [+tree.x.toFixed(2), +tree.z.toFixed(2)] : null };
  hitStop = Math.max(hitStop, 0.075);
  shake = Math.max(shake, 0.3);
  if (tree) {
    woodland.shake?.(tree.x, tree.z, fwd.x, fwd.z, 0.075);
    spawnDebris(scene, P, N, 'bark', 6 + (Math.random() * 5 | 0), { speed: 3.2 });
    spawnDebris(scene, P, N, 'wood', 3, { speed: 2.5 });
    dustPS.emit({ x: P.x, y: P.y, z: P.z, dir: N, spread: 1.2, count: 10, color: 0x6b5a44, colorJitter: 0.2,
      size: 0.07, sizeJitter: 0.6, life: 0.6, lifeJitter: 0.5, drag: 3, gravity: 1.5 });
    leafFall(tree, 40);
    handInjury(9, '一拳打在树上');
  } else {
    const brick = Math.random() < 0.35;
    spawnDebris(scene, P, N, brick ? 'brick' : 'concrete', 10 + (Math.random() * 6 | 0), { speed: 4.2 });
    dustPS.emit({ x: P.x, y: P.y, z: P.z, dir: N, spread: 1.6, count: 22, color: 0xa39d92, colorJitter: 0.15,
      size: 0.16, sizeJitter: 0.7, life: 1.3, lifeJitter: 0.5, drag: 2.4, gravity: 0.25 });
    wallCrack(P, N, 0.3 + Math.random() * 0.12);
    handInjury(15, '一拳砸在墙上');
  }
  return true;
}

// 水平射线打树干网格（只看树干，不看树叶卡片），返回命中点和朝外的法线
let trunkMeshes = null;
const _trc = new THREE.Raycaster();
function trunkRay(x, y, z, dir, far, flat = true) {
  if (!trunkMeshes) {
    const wg = scene.getObjectByName('Hawkins woodland');
    if (!wg) return null;
    trunkMeshes = wg.children.filter(o => o.isInstancedMesh && !(o.material && o.material.alphaTest > 0));
    if (!trunkMeshes.length) { trunkMeshes = null; return null; }
  }
  _trc.set(new THREE.Vector3(x, y, z), new THREE.Vector3(dir.x, flat ? 0 : dir.y, dir.z).normalize());
  _trc.far = far;
  const near = trunkMeshes.filter(m => m.visible && m.boundingSphere
    && Math.hypot(m.boundingSphere.center.x - x, m.boundingSphere.center.z - z) < m.boundingSphere.radius + far);
  const h = _trc.intersectObjects(near, false)[0];
  if (!h) return null;
  const n = h.face ? h.face.normal.clone() : _trc.ray.direction.clone().negate();
  if (h.face && h.instanceId != null) {
    const im = new THREE.Matrix4();
    h.object.getMatrixAt(h.instanceId, im);
    n.transformDirection(im);
  }
  if (flat) n.y = 0;
  if (n.lengthSq() < 1e-4 || n.dot(_trc.ray.direction) > 0) n.copy(_trc.ray.direction).negate();
  n.normalize();
  return { point: h.point.clone(), normal: n, dist: h.distance };
}

// 树冠里飘下来的叶子：慢慢打着旋落地
function leafFall(tree, count) {
  const top = (tree.y || 0) + 3;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, r = 0.4 + Math.random() * 2.4;
    dustPS.emit({ x: tree.x + Math.cos(a) * r, y: top + Math.random() * 5, z: tree.z + Math.sin(a) * r, spread: 0.6, count: 1,
      color: [0x5d7a2e, 0x6f8a36, 0x8a8a3a, 0x4d6a26][i % 4], colorJitter: 0.2, size: 0.13, sizeJitter: 0.5,
      life: 3.2, lifeJitter: 0.4, drag: 3.2, gravity: 1.3 });
  }
}

// 墙上的裂纹贴花
const wallCracks = [];
let crackTex = null;
function wallCrack(P, N, size) {
  if (!crackTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const hole = g.createRadialGradient(128, 128, 0, 128, 128, 46);
    hole.addColorStop(0, 'rgba(40,36,32,.95)'); hole.addColorStop(0.55, 'rgba(70,64,58,.7)'); hole.addColorStop(1, 'rgba(90,84,76,0)');
    g.fillStyle = hole; g.beginPath(); g.arc(128, 128, 46, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(30,26,22,.9)'; g.lineCap = 'round';
    for (let k = 0; k < 11; k++) {
      let x = 128, y = 128, a = k / 11 * Math.PI * 2 + Math.random() * 0.4, w = 3.2;
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 9; s++) { a += (Math.random() - 0.5) * 0.7; x += Math.cos(a) * 13; y += Math.sin(a) * 13; g.lineWidth = w; g.lineTo(x, y); w *= 0.82; }
      g.stroke();
    }
    crackTex = new THREE.CanvasTexture(c);
    crackTex.colorSpace = THREE.SRGBColorSpace;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size * 2, size * 2), new THREE.MeshStandardMaterial({
    map: crackTex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  m.position.copy(P).addScaledVector(N, 0.01);
  m.lookAt(P.x + N.x, P.y + N.y, P.z + N.z);
  m.rotateZ(Math.random() * Math.PI * 2);
  scene.add(m);
  wallCracks.push(m);
  while (wallCracks.length > 24) { const o = wallCracks.shift(); scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
}

let handHudEl = null;
function updateHandHud() {
  if (!handHudEl) {
    handHudEl = document.createElement('div');
    handHudEl.style.cssText = 'position:fixed;left:24px;bottom:128px;z-index:25;pointer-events:none;'
      + 'font:600 12px/1 system-ui,sans-serif;color:#ff8a7a;text-shadow:0 1px 3px #000;letter-spacing:1px';
    document.body.appendChild(handHudEl);
  }
  const h = Math.round(player.hand || 0);
  handHudEl.textContent = h > 0 ? `✋ 右手受伤 ${h}%${h >= 40 ? ' · 流血' : ''}（H 治疗）` : '';
}
function handInjury(amount, what) {
  const a = amount * (0.8 + Math.random() * 0.4);
  player.hand = Math.min(100, (player.hand || 0) + a);
  player.hp = Math.max(0, player.hp - a * 0.35);
  updateHpBar();
  flashScreen(0.16);
  if (actor) actor.handPain = 1;
  const hb = actor && (actor.bones.forearmR && actor.bones.forearmR.children.find(c => c.isBone) || actor.bones.forearmR);
  if (hb && player.hand > 25) {
    const p = hb.getWorldPosition(_tk1);
    bloodPS.emit({ x: p.x, y: p.y, z: p.z, spread: 1.2, count: 6 + (player.hand / 10 | 0), color: 0x8a0f12, colorJitter: 0.3,
      size: 0.04, sizeJitter: 0.6, life: 0.7, lifeJitter: 0.5, drag: 1.5, gravity: 11 });
  }
  updateHandHud();
  log(`${what} — 右手受伤 ${Math.round(player.hand)}%`, 'warn');
}

// =========================================================================
//  TELEKINESIS — 念力（十一的超能力）
//
//   十一直接左键（或 E / J）：举起视线前方最近的人或物件（垃圾桶、邮筒、长椅、木箱……），
//   画面转绿；再按左键顺着视线抛出去。前方没有目标时左键照常出拳。
//   人：布娃娃，四肢下垂，活人会蹬腿挣扎；
//   再按左键：顺着视线抛出去。全身刚体带着速度和翻滚飞出，撞地 / 撞墙由
//   Rapier 算，落地后按“飞出去多远 + 撞得多狠”算伤害：扔得越远伤得越重。
//   没死的人躺一会儿会爬起来（并且记仇），死了的躺着，过一会儿淡出。
//   飞出去的人撞到站着的路人，会把他也撞倒。
// =========================================================================
const TK = { on: false, held: null, obj: null, cand: null, holdT: 0, holdDist: 3.6, t: 0, cool: 0, fx: null, visT: 0 };
const TK_RANGE = 22, TK_CONE = 0.8;
const TK_FILTER = 'sepia(.42) hue-rotate(62deg) saturate(1.65) contrast(1.08) brightness(.93)';
const TK_THROW = 19;          // m/s，抛出速度（顺着视线，再加一点上抛）
const _tk1 = new THREE.Vector3(), _tk2 = new THREE.Vector3(), _tk3 = new THREE.Vector3();
const _rq = new THREE.Quaternion(), _rp = new THREE.Vector3();
const UPV = new THREE.Vector3(0, 1, 0);

function tkOverlay() {
  if (TK.fx) return TK.fx;
  const vig = document.createElement('div');
  vig.id = 'tkfx';
  vig.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:24;opacity:0;transition:opacity .35s;'
    + 'background:radial-gradient(ellipse at center, rgba(20,255,120,0) 40%, rgba(6,70,30,.5) 82%, rgba(0,30,12,.86) 100%);';
  const lines = document.createElement('div');
  lines.style.cssText = 'position:absolute;inset:0;opacity:.14;mix-blend-mode:overlay;'
    + 'background:repeating-linear-gradient(0deg, rgba(150,255,190,.3) 0 1px, transparent 1px 3px)';
  vig.appendChild(lines);
  const ret = document.createElement('div');
  ret.style.cssText = 'position:fixed;left:50%;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;'
    + 'border:1.5px solid rgba(150,255,185,.85);box-shadow:0 0 10px rgba(80,255,140,.7), inset 0 0 6px rgba(80,255,140,.5);'
    + 'pointer-events:none;z-index:27;opacity:0;transition:opacity .3s, transform .14s';
  const hud = document.createElement('div');
  hud.style.cssText = 'position:fixed;left:50%;top:12%;transform:translateX(-50%);z-index:27;pointer-events:none;opacity:0;'
    + 'transition:opacity .3s;font:600 14px/1.6 system-ui,sans-serif;letter-spacing:6px;color:#bfffd4;'
    + 'text-shadow:0 0 12px rgba(60,255,140,.9);text-align:center;white-space:nowrap';
  document.body.append(vig, ret, hud);
  TK.fx = { vig, ret, hud };
  return TK.fx;
}
function tkHud(sub) {
  tkOverlay().hud.innerHTML = '念 力<br><span style="font-weight:400;font-size:11px;letter-spacing:1px;color:#97e6b3">'
    + sub + '</span>';
}
function pulseReticle(scale = 1.5) {
  const r = tkOverlay().ret;
  r.style.transform = `scale(${scale})`;
  setTimeout(() => { r.style.transform = ''; }, 140);
}

// 念力不再单独开关：十一左键 = 举起前方的人 / 物件，再按左键抛出。
// TK.on 只表示“正在托举”时的绿色画面效果是否开着。
function toggleTK() { exitTK(); }
function tkVisual(on) {
  const fx = tkOverlay();
  clearTimeout(TK.visT);
  if (on) {
    TK.on = true;
    fx.vig.style.opacity = '1'; fx.ret.style.opacity = '1'; fx.hud.style.opacity = '1';
    canvas.style.transition = 'filter .35s';
    canvas.style.filter = TK_FILTER;
  } else {
    TK.on = false;
    fx.vig.style.opacity = '0'; fx.ret.style.opacity = '0'; fx.hud.style.opacity = '0';
    canvas.style.filter = '';
  }
}
function enterTK() { log('念力已并到左键：十一对着人或物件按左键举起，再按左键抛出', 'warn'); }
function exitTK() {
  if (TK.held) releaseHeld(null);
  if (TK.obj) { const o = TK.obj; TK.obj = null; loose.release(o, null, null); }
  TK.phase = 'idle'; TK.queuedThrow = false; TK.thrT = 0;
  setTkGlow(null);
  setTkMark(null);
  if (actor && actor.motion) actor.motion.setOverlay(null);
  if (TK.fx) tkVisual(false);
}
// 左键 / E / J：十一先试念力（前方有人或物件），没有目标才出拳；别的角色直接出拳
function attackPress() {
  if (story.hero === 'eleven' && !state.void && tkClick()) return;
  doMelee();
}

// =========================================================================
//  心灵感应 — 十一的虚空（连按两下 V 进入 / 离开）
//   黑色无边的空间，脚下一层浅水（真实镜面倒影 + 脚步涟漪）。外面的世界
//   在这期间暂停。具体玩法以后再设计。
// =========================================================================
let voidFx = null, vTapTimer = null, voidFadeEl = null, voidHudEl = null;
const V_DOUBLE_MS = 300;
function onVPress() {
  if (vTapTimer) {                        // 第二下：心灵感应
    clearTimeout(vTapTimer); vTapTimer = null;
    toggleVoid();
    return;
  }
  // 第一下先等 0.3 秒，看是不是双击；单击 V 现在只提示念力在左键
  vTapTimer = setTimeout(() => {
    vTapTimer = null;
    if (!state.void && story.hero === 'eleven') log('念力在左键：对着人或物件按左键举起 · 连按两下 V 进入虚空', 'warn');
    else if (!state.void) log('心灵感应是十一的超能力 — 按 Tab 切换到十一', 'warn');
  }, V_DOUBLE_MS);
}
function toggleVoid() { if (state.void) leaveVoid(); else enterVoid(); }
function voidFade(on, ms = 380) {
  if (!voidFadeEl) {
    voidFadeEl = document.createElement('div');
    voidFadeEl.style.cssText = 'position:fixed;inset:0;background:#000;pointer-events:none;z-index:29;opacity:0;';
    document.body.appendChild(voidFadeEl);
  }
  voidFadeEl.style.transition = `opacity ${ms}ms ease-in-out`;
  voidFadeEl.style.opacity = on ? '1' : '0';
}
function enterVoid() {
  if (!actor || state.void || state.voidBusy) return false;
  if (story.hero !== 'eleven') { log('心灵感应是十一的超能力 — 按 Tab 切换到十一', 'warn'); return false; }
  if (story.busy || cine || player.down) return false;
  if (TK.held || TK.obj) exitTK();
  closeActionMenu();
  if (!voidFx) voidFx = createVoid(renderer);
  state.voidBusy = true;
  voidFade(true);
  sfx.voidIn();
  setTimeout(() => {
    state.voidSave = { pos: state.pos.clone(), yaw: state.yaw, pitch: state.pitch, showMap: state.showMap };
    state.void = true;
    state.pos.set(0, 0, 0);
    state.vel.set(0, 0, 0);
    state.camPivot = null;
    voidFx.scene.add(actor.root);
    actor.root.position.copy(state.pos);
    mm.style.display = 'none';
    document.body.classList.add('in-void');
    if (!voidHudEl) {
      voidHudEl = document.createElement('div');
      voidHudEl.style.cssText = 'position:fixed;left:50%;top:9%;transform:translateX(-50%);z-index:27;pointer-events:none;'
        + 'font:600 14px/1.7 system-ui,sans-serif;letter-spacing:8px;color:#c9d2e0;text-align:center;opacity:0;transition:opacity 1.2s';
      document.body.appendChild(voidHudEl);
    }
    voidHudEl.innerHTML = '虚 空<br><span style="font-weight:400;font-size:11px;letter-spacing:2px;color:#8590a3">心灵感应 · 连按两下 V 返回</span>';
    voidHudEl.style.opacity = '1';
    voidFx.ripple(0, 0, 2.2);
    voidFx.ripple(0, 0, 1.2);
    voidFade(false, 900);
    state.voidBusy = false;
    log('十一进入了虚空（心灵感应）— 连按两下 V 返回', 'warn');
  }, 400);
  return true;
}
function leaveVoid(instant = false) {
  if (!state.void || (state.voidBusy && !instant)) return false;
  const back = () => {
    const s = state.voidSave || { pos: state.pos.clone(), yaw: state.yaw, pitch: state.pitch, showMap: true };
    state.void = false;
    if (actor) scene.add(actor.root);
    state.pos.copy(s.pos);
    state.vel.set(0, 0, 0);
    state.yaw = s.yaw; state.pitch = s.pitch;
    state.camPivot = null;
    if (physReady) physics.setPlayerPosition(state.pos.x, state.pos.y, state.pos.z);
    if (actor) actor.root.position.copy(state.pos);
    state.showMap = s.showMap;
    mm.style.display = state.showMap ? '' : 'none';
    document.body.classList.remove('in-void');
    if (voidHudEl) voidHudEl.style.opacity = '0';
    state.voidBusy = false;
  };
  if (instant) { back(); voidFade(false, 200); return true; }
  state.voidBusy = true;
  voidFade(true);
  sfx.voidOut();
  setTimeout(() => { back(); voidFade(false, 700); log('回到了现实'); }, 400);
  return true;
}
// 每一步在脚下荡开一圈涟漪：脚落地（脚踝高度最低、且刚刚换了支撑脚）时触发
function updateVoid(dt) {
  if (!voidFx || !actor) return;
  voidFx.update(dt, camera, state.pos);
  const sp = Math.hypot(state.vel.x, state.vel.z);
  const fl = actor.bones.footL, fr = actor.bones.footR;
  if (fl && fr) {
    const yl = fl.getWorldPosition(_tk1).y, yr = fr.getWorldPosition(_tk2).y;
    const lower = yl < yr ? 'L' : 'R';
    state.voidT = (state.voidT || 0) + dt;
    if (sp > 0.3 && lower !== state.voidFoot && state.voidT > 0.2) {
      const p = lower === 'L' ? _tk1 : _tk2;
      voidFx.ripple(p.x, p.z, Math.min(1.6, 0.55 + sp * 0.18));
      state.voidFoot = lower; state.voidT = 0;
    } else if (sp <= 0.3 && state.voidT > 2.6) {
      // 站着不动：偶尔一滴水落下来的那种小涟漪
      voidFx.ripple(state.pos.x + (Math.random() - 0.5) * 0.3, state.pos.z + (Math.random() - 0.5) * 0.3, 0.35);
      state.voidT = 0;
    }
  }
  if (state.onGround && state.voidAir) voidFx.ripple(state.pos.x, state.pos.z, 2);   // 跳起来落水
  state.voidAir = !state.onGround;
}

// 前方最近的人：视线左右约 ±37° 以内、22 m 以内，距离为主、偏离视线越多越不优先
function tkPick() {
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
  let best = null, bestScore = Infinity;
  for (const n of npcs) {
    if (n.gone || n.rising || (n.dead && !n.rag) || n === TK.held) continue;
    const p = n.rag ? n.rag.center(_tk1) : _tk1.copy(n.root.position);
    const dx = p.x - state.pos.x, dz = p.z - state.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > TK_RANGE || d < 0.3) continue;
    const dot = (dx * fx + dz * fz) / d;
    if (dot < TK_CONE) continue;
    const score = d * (1 + (1 - dot) * 4);
    if (score < bestScore) { bestScore = score; best = n; }
  }
  TK.pickScore = bestScore;
  return best;
}
// 念力目标：人和物件放在一起比（同样的距离 / 偏角打分，人稍微优先）
const TK_OBJ_RANGE = 18;
function tkTarget() {
  const n = tkPick(), ns = TK.pickScore;
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
  const ob = loose ? loose.pick(state.pos.x, state.pos.z, fx, fz, TK_OBJ_RANGE, TK_CONE) : null;
  if (ob && (!n || ob.score * 1.15 < ns)) return { o: ob.o };
  return n ? { npc: n } : null;
}
function paintEmissive(n, r, g, b) {
  n && n.mesh.traverse?.(o => { if (o.material && o.material.emissive) o.material.emissive.setRGB(r, g, b); });
}
function setTkGlow(n) {
  if (TK.cand === n) return;
  if (TK.cand) paintEmissive(TK.cand, 0, 0, 0);
  TK.cand = n;
}
// 屏幕上的目标框：十一看着的那个人 / 物件四角亮一圈绿色括号
let tkMarkEl = null;
function setTkMark(p, r = 0.6, label = '') {
  if (!tkMarkEl) {
    tkMarkEl = document.createElement('div');
    const G = 'linear-gradient(rgba(160,255,190,.9),rgba(160,255,190,.9))';
    tkMarkEl.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:26;opacity:0;transition:opacity .2s;'
      + `background:${G} 0 0/22% 2px,${G} 0 0/2px 22%,${G} 100% 0/22% 2px,${G} 100% 0/2px 22%,`
      + `${G} 0 100%/22% 2px,${G} 0 100%/2px 22%,${G} 100% 100%/22% 2px,${G} 100% 100%/2px 22%;`
      + 'background-repeat:no-repeat;filter:drop-shadow(0 0 4px rgba(60,255,140,.8))';
    document.body.appendChild(tkMarkEl);
  }
  if (!p) { tkMarkEl.style.opacity = '0'; return; }
  const v = _tk3.copy(p).project(camera);
  if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { tkMarkEl.style.opacity = '0'; return; }
  const d = camera.position.distanceTo(p);
  const px = Math.max(18, Math.min(160, (r / Math.max(0.5, d)) * innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * 2));
  const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
  tkMarkEl.style.width = px + 'px'; tkMarkEl.style.height = px + 'px';
  tkMarkEl.style.transform = `translate(${x - px / 2}px, ${y - px / 2}px)`;
  tkMarkEl.style.opacity = '1';
}

// ===================== TK v2 — lift / hold / throw / Eleven pose =====================
// Timeline of one lift (all numbers are the constants below):
//   click ─ raise 0.28 s (arms come up by IK, NPC gripped in place) ─ lift 1.10 s (quintic, no snap)
//         ─ hold (spring-damper, sway, struggle, strain) ─ click ─ windup 0.07 s ─ RELEASE
//         ─ extension to 0.20 s ─ arms held out to 0.45 s ─ fade to 0.75 s
const TK_RAISE = 0.22;          // s, arms rise before the body leaves the ground (v2: 0.28)
const TK_LIFT = 0.75;           // s, quintic smootherstep start → hold point (v2: 1.10). Lift complete at holdT 0.97 s
const TK_K = 47.6;              // 1/s², per-unit-mass stiffness (ωn 6.90 rad/s = 1.10 Hz; 70 kg → 3.33 kN/m)
const TK_C = 7.6;               // 1/s,  per-unit-mass damping  (ζ 0.55;              70 kg → 532 N·s/m)
const TK_AMAX = 26;             // m/s², spring acceleration cap (gravity compensation not included)
const TK_HOLD_Y = 2.05;         // m, held COM above Eleven's feet at level aim
const TK_OBJ_HOLD_Y = 1.90;     // m, held prop centre above Eleven's feet
const TK_AIM_RANGE = [-0.45, 0.55]; // m, pitch moves the hold point this much
const TK_MAX_H = 2.60;          // m, hard cap: COM ≤ Eleven feet + 2.60
const TK_MIN_CLEAR = 1.25;      // m, COM ≥ ground + 1.25 while held (feet ~0.1 m clear)
const TK_YAW_TAU = 0.30;        // s, hold point follows Eleven's yaw with this lag …
const TK_YAW_RATE = 2.0;        // rad/s … and at most this angular speed
const TK_SWAY_ACC = 0.05;       // m per m/s² of Eleven's (low-passed) acceleration, opposite direction
const TK_SWAY_TURN = 0.15;      // m per rad/s of hold-yaw rate (×d/3), trailing the turn
const TK_SWAY_MAX = 0.60;       // m, sway offset cap
const TK_BOB = 0.05;            // m, idle float bob at 1.7 rad/s
const TK_FACE_K = 2.2, TK_FACE_C = 2.0;   // 1/s², 1/s: yaw toward Eleven (ζ 0.67, ~2.5 s to face)
const TK_UP_K = 16, TK_UP_C = 3.2;        // 1/s², 1/s: upright assist (ζ 0.40 → visible pendulum)
const TK_STRAIN_T = 9;          // s of lifted hold to reach strain 1 at 70 kg (heavier = faster)
const TK_DROP_AFTER = 1.5;      // s at strain 1 → drops it
const TK_SAG = 0.22;            // m the hold point sags at strain 1
const TK_JIT = 0.02;            // m body jitter at strain 1 (7.9 + 11.3 Hz)
const TK_TREM = [0.003, 0.012, 0.008];    // m hand tremble: base, ×strain, while victim struggles
const TK_REACH_HOLD = 0.86, TK_REACH_WIND = 0.62, TK_REACH_THRUST = 0.99;   // × arm length
const TK_REL = 0.07, TK_FULL = 0.20, TK_FADE = 0.45, TK_END = 0.75;         // s after throw click
const TK_THROW_MIN = 12;        // m/s at charge 0; charge 1 = TK_THROW (19 m/s, line 14, unchanged). |v| never exceeds TK_THROW
const TK_CHARGE_T = [0.4, 2.0]; // s of hold → charge 0..1 (smoothstep)
const TK_SPIN = [2.0, 2.0];     // rad/s forward tumble = a + b·charge (deterministic → predictable)
const TK_PULLBACK = 0.25;       // m the body is drawn toward Eleven during windup
// struggle (alive victims)
const TK_CALM = [0.7, 1.3];     // s between struggle bursts (seeded)
const TK_BURST = [0.35, 0.55];  // s burst length
const TK_KICK_DT = 0.12;        // s between alternating kicks inside a burst
const TK_KICK_DV = 2.6;         // m/s shin velocity kick per impulse
const TK_FLAIL_DV = 2.0;        // m/s forearm velocity kick per impulse
const TK_TWIST = 1.4;           // rad/s chest yaw kick at burst start
const TK_TONES = {                 // [k 1/s², c 1/s] per joint group (Rapier acceleration-based motors)
  dead:  { trunk: [0, 0.7], neck: [0, 0.7], shoulder: [0, 0.7], elbow: [0, 0.7], hip: [0, 0.7], knee: [0, 0.7] },
  grip:  { trunk: [60, 7], neck: [20, 3], shoulder: [14, 2.2], elbow: [10, 1.8], hip: [20, 3], knee: [16, 2.5] },
  calm:  { trunk: [40, 6], neck: [14, 2.4], shoulder: [10, 1.8], elbow: [8, 1.4], hip: [12, 2], knee: [9, 1.5] },
  burst: { trunk: [55, 6.5], neck: [25, 3.5], shoulder: [60, 5], elbow: [50, 4.5], hip: [70, 5.5], knee: [60, 5] },
};
// dangling targets (rad, character axes; see ragdoll.js LIM): knees bent, thighs slightly forward,
// arms a little forward/out with bent elbows, head drooped forward
const TK_HANG = {
  thighL: [-0.18, 0, 0.06], thighR: [-0.18, 0, -0.06], shinL: [0.42], shinR: [0.30],
  armL: [-0.25, 0, 0.22], armR: [-0.30, 0, -0.22], foreL: [-0.55], foreR: [-0.45],
  head: [0.18, 0, 0], abdomen: [0.06, 0, 0], chest: [0.04, 0, 0],
};
// impact damage from contact impulse (thrown NPCs) — v3
//   Δv = | ΣJ_contact / M − g·T_contact |   (J from physics.drainGroups(): momentum-derived, N·s, vector)
//   impact dmg = min(60, 4·(Δv − 4)) × fallMult;  fallMult = 1 + 0.08·clamp(fallH − 1.2, 0, 3.75)  (first impact only, ≤ 1.3)
//   per flight (all impacts + bystander hit) ≤ 85  → a 100 hp NPC survives one throw with ≥ 15 hp
//   Δv is physically bounded by |v_in|·(1+e): a 19 m/s throw can never produce Δv > ~20 m/s.
const TK_DMG_WIN = 0.10;        // s, contact impulses inside this window form one impact
const TK_DMG_DV0 = 4.0;         // m/s, no damage below
const TK_DMG_K = 4.0;           // hp per m/s above TK_DMG_DV0 (linear)
const TK_DMG_IMPACT_MAX = 60;   // hp, cap per impact
const TK_DMG_FLIGHT_MAX = 60;   // hp, cap per flight (a thrown NPC loses 40–60 and survives with ≥ 40)
// First impact of a real throw: Δv alone undercounts it — a 16.5 m/s throw that meets the ground at a
// shallow angle only arrests ~5.6 m/s vertically and skids, which scored 7 hp. Score it from
// max(Δv, incoming COM speed) instead, clamped to [40, 60]: 12 m/s (charge 0) → 40, 19 m/s (charge 1) → 60.
const TK_THROW_HIT_V = 8.0;     // m/s incoming speed that counts as a thrown hit
const TK_THROW_DMG = [40, 60];  // hp range of that first impact
const TK_FALL_H0 = 1.2, TK_FALL_MULT = 0.08, TK_FALL_MULT_MAX = 1.3;   // fall height scales the first impact
const TK_FLIGHT_MAX = 8;        // s a thrown body is tracked
// chain knockdown of bystanders
const TK_CHAIN_V = 4.0;         // m/s min COM speed to knock someone down
const TK_CHAIN_R = 0.55;        // m horizontal radius of the sweep
const TK_CHAIN_H = [-0.2, 2.0]; // m COM height above bystander feet that counts
const TK_CHAIN_E = 0.15;        // restitution of the body-body hit
const TK_CHAIN_MAX = 3;         // chain depth (thrown → hit → hit → hit)
const TK_CHAIN_VY = 1.5;        // m/s min upward velocity given to a bystander
const TK_CHAIN_DMG = 1.6;       // hp per m/s of hitting speed
const _tkF1 = new THREE.Vector3(), _tkF2 = new THREE.Vector3(), _tkF3 = new THREE.Vector3(), _tkF4 = new THREE.Vector3();
const _tkI0 = new THREE.Vector3(), _tkI1 = new THREE.Vector3(), _tkI2 = new THREE.Vector3(), _tkI3 = new THREE.Vector3();
const _ika = new THREE.Vector3(), _ikb = new THREE.Vector3(), _ikc = new THREE.Vector3();
const _ikAC = new THREE.Vector3(), _ikAB = new THREE.Vector3(), _ikBA = new THREE.Vector3(), _ikBC = new THREE.Vector3(), _ikAT = new THREE.Vector3();
const _ikX0 = new THREE.Vector3(), _ikX1 = new THREE.Vector3(), _ikPole = new THREE.Vector3(0, -1, 0);
const _ikR0 = new THREE.Quaternion(), _ikR1 = new THREE.Quaternion(), _ikR2 = new THREE.Quaternion();
const _ikQA = new THREE.Quaternion(), _ikQB = new THREE.Quaternion(), _ikQ = new THREE.Quaternion(), _ikD = new THREE.Quaternion();
const tkSmooth = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const tkS5 = u => { u = Math.min(1, Math.max(0, u)); return u * u * u * (u * (u * 6 - 15) + 10); };
const tkS5d = u => (u <= 0 || u >= 1) ? 0 : 30 * u * u * (u - 1) * (u - 1);
const tkS5dd = u => (u <= 0 || u >= 1) ? 0 : 60 * u * (1 - u) * (1 - 2 * u);
const tkWrap = a => Math.atan2(Math.sin(a), Math.cos(a));
function tkRng(seed) {                    // mulberry32, deterministic struggle per victim
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
Object.assign(TK, {
  phase: 'idle', thrT: 0, liftT: 0, frame: 0, poseFrame: -1, queuedThrow: false,
  start: new THREE.Vector3(), tgt: new THREE.Vector3(), vt: new THREE.Vector3(), at: new THREE.Vector3(),
  hpt: new THREE.Vector3(), hptPrev: new THREE.Vector3(), vHold: new THREE.Vector3(),
  hy: 0, hyRate: 0, vE: new THREE.Vector3(), aE: new THREE.Vector3(),
  strain: 0, strainFullT: 0, charge: 0, mass: 70, massK: 1, bled: false, hudT: 0, hudStrain: -1,
  throwDir: new THREE.Vector3(0, 0, -1), thrFocus: new THREE.Vector3(),
  ikW: 0, ikT: { L: new THREE.Vector3(), R: new THREE.Vector3() }, reach: TK_REACH_HOLD, lean: 0,
  sg: { next: 0.6, burst: 0, kickT: 0, side: 1, rnd: Math.random },
  spring: null, preOff: null, lastContacts: 0, lastThrow: null,
});
TK.spring = { target: TK.tgt, vt: TK.vt, at: TK.at, k: TK_K, c: TK_C, aMax: TK_AMAX, gComp: 1,
  faceYaw: 0, kFace: TK_FACE_K, cFace: TK_FACE_C, kUp: TK_UP_K, cUp: TK_UP_C };

// 返回 true = 这一下被念力用掉了（不再出拳）
function tkClick() {
  if (!actor || player.down || story.busy || cine) return false;
  if (TK.held || TK.obj) {
    if (TK.phase === 'thrust') return true;
    if (TK.holdT < TK_RAISE) { TK.queuedThrow = true; return true; }   // throw fires the moment the raise ends
    if (TK.cool <= 0) { TK.cool = 0.25; tkBeginThrow(); }
    return true;
  }
  if (TK.phase === 'thrust' && TK.thrT < TK_FADE) return true;         // still mid-thrust: swallow, no punch
  if (TK.cool > 0) return false;
  const t = tkTarget();
  if (!t) return false;
  TK.cool = 0.25;
  if (t.npc) liftNPC(t.npc); else liftObj(t.o);
  return true;
}

function tkBeginLift(c, mass, massK) {
  TK.holdT = 0; TK.liftT = 0; TK.phase = 'raise'; TK.thrT = 0; TK.queuedThrow = false;
  TK.strain = 0; TK.strainFullT = 0; TK.bled = false; TK.charge = 0; TK.hudStrain = -1;
  TK.mass = mass; TK.massK = massK;
  TK.start.copy(c); TK.tgt.copy(c); TK.vt.set(0, 0, 0); TK.at.set(0, 0, 0);
  TK.hy = state.yaw; TK.hyRate = 0;
  tkHoldPoint(TK.hpt); TK.hptPrev.copy(TK.hpt); TK.vHold.set(0, 0, 0);
  if (!TK.preOff && physics.addPreStep) TK.preOff = physics.addPreStep(tkPrestep);
  if (actor.motion) { actor.motion.cancel(); actor.motion.setOverlay('tk_hold'); }
}

function liftObj(o) {
  if (!loose.lift(o)) { log('物理还没准备好，稍等一下', 'warn'); return; }
  TK.obj = o;
  const d = Math.hypot(o.pos.x - state.pos.x, o.pos.z - state.pos.z);
  TK.holdDist = THREE.MathUtils.clamp(d * 0.6, 2.4 + o.radius * 0.6, 4.0 + o.radius * 0.6);
  let mass = 80;
  try { mass = o.body.mass(); } catch (e) {}
  o.mass = mass;
  tkBeginLift(o.pos, mass, THREE.MathUtils.clamp(mass / 150, 0.3, 1.6));
  setTkGlow(null); setTkMark(null);
  tkVisual(true);
  shake = Math.max(shake, 0.16);
  pulseReticle(1.5);
  const c = o.pos;
  sparkPS.emit({ x: c.x, y: c.y, z: c.z, spread: 1.6 + o.radius, count: 34, color: 0x8dffb4, colorJitter: 0.25,
    size: 0.06, sizeJitter: 0.8, life: 0.7, lifeJitter: 0.5, drag: 2.5, gravity: -1.2 });
  dustPS.emit({ x: c.x, y: surfaceY(c.x, c.z) + 0.05, z: c.z, spread: 1.6 + o.radius, count: 18, color: 0x8b8270,
    colorJitter: 0.15, size: 0.14, sizeJitter: 0.6, life: 0.8, lifeJitter: 0.5, drag: 2.8, gravity: -0.3 });
  tkHud(`${o.name} · 左键 抛出 · 举得越久扔得越远`);
  log(`念力：举起了${o.name} — 再按左键抛出`, 'warn');
}

function makeRagdollFor(n, tone) {
  meleeArena.clearKnockback(n.combat);
  if (n.gun) dropGun(n);
  n.root.updateMatrixWorld(true);
  const rag = createRagdoll(n.root, n.bones, { tone, owner: n });
  if (!rag) return null;
  rag.owner = n;
  // 皮肤的包围球按站立位置算，人被扔远了会被视锥剔掉
  n.mesh.traverse?.(o => { if (o.isMesh) o.frustumCulled = false; });
  n.rag = rag;
  n.rising = null; n.stagger = 0; n.vel.set(0, 0, 0);
  n.ragT = 0; n.restT = 0; n.impactPeak = 0;
  return rag;
}

function liftNPC(n) {
  if (!n.rag && !makeRagdollFor(n, 0.5)) { log('这个人没法用念力举起（骨架不全）', 'err'); return; }
  n.ragState = 'held'; n.ragT = 0;
  n.tkFlight = null;
  TK.held = n;
  const c = n.rag.center(_tk1);
  TK.holdDist = THREE.MathUtils.clamp(Math.hypot(c.x - state.pos.x, c.z - state.pos.z) * 0.6, 2.8, 4.2);
  const seed = (npcs.indexOf(n) + 1) * 7919 + 17;
  TK.sg = { next: 0.45, burst: 0, kickT: 0, side: 1, flip: 1, rnd: tkRng(seed) };
  tkBeginLift(c, n.rag.total, THREE.MathUtils.clamp(n.rag.total / 70, 0.5, 1.6));
  n.rag.setJointTones(n.dead ? TK_TONES.dead : TK_TONES.grip, n.dead ? null : TK_HANG);
  setTkGlow(n); setTkMark(null);
  tkVisual(true);
  shake = Math.max(shake, 0.2);
  pulseReticle(1.6);
  sparkPS.emit({ x: c.x, y: c.y, z: c.z, spread: 2.2, count: 40, color: 0x8dffb4, colorJitter: 0.25,
    size: 0.06, sizeJitter: 0.8, life: 0.7, lifeJitter: 0.5, drag: 2.5, gravity: -1.2 });
  const gx = n.root.position.x, gz = n.root.position.z;
  dustPS.emit({ x: gx, y: surfaceY(gx, gz) + 0.05, z: gz, spread: 2.4, count: 24, color: 0x8b8270,
    colorJitter: 0.15, size: 0.16, sizeJitter: 0.6, life: 0.8, lifeJitter: 0.5, drag: 2.8, gravity: -0.3 });
  tkHud('再按左键 抛出 · 举得越久扔得越远');
  log(n.dead ? '念力：举起了尸体' : '念力：把人举到了半空 — 再按左键抛出', 'warn');
}

// 托举点（不含起举插值）：十一前方 holdDist，跟着视角上下，带摆荡 / 吃力下沉 / 漂浮
function tkHoldPoint(out) {
  const fx = -Math.sin(TK.hy), fz = -Math.cos(TK.hy);
  let d = TK.holdDist;
  for (let k = 0; k < 6 && collides(state.pos.x + fx * d, state.pos.z + fz * d); k++) d *= 0.8;
  let sx = -TK_SWAY_ACC * TK.aE.x, sz = -TK_SWAY_ACC * TK.aE.z;
  const tr = -TK_SWAY_TURN * TK.hyRate * d / 3;          // along d(forward)/d(yaw) = (−cos, +sin)
  sx += tr * -Math.cos(TK.hy); sz += tr * Math.sin(TK.hy);
  const sl = Math.hypot(sx, sz);
  if (sl > TK_SWAY_MAX) { sx *= TK_SWAY_MAX / sl; sz *= TK_SWAY_MAX / sl; }
  const x = state.pos.x + fx * d + sx, z = state.pos.z + fz * d + sz;
  const aim = THREE.MathUtils.clamp(Math.sin(state.pitch + 0.08) * d * 0.35, TK_AIM_RANGE[0], TK_AIM_RANGE[1]);
  const obj = TK.obj;
  let y = state.pos.y + (obj ? TK_OBJ_HOLD_Y : TK_HOLD_Y) + aim - TK.strain * TK_SAG + Math.sin(TK.t * 1.7) * TK_BOB;
  y = Math.min(y, state.pos.y + TK_MAX_H);
  const floor = surfaceY(x, z) + (obj ? obj.half.y + 0.35 : TK_MIN_CLEAR);
  return out.set(x, Math.max(y, floor), z);
}
// 兼容旧调用（沙盒可能直接调 tkHoldTarget）：返回当前弹簧目标
function tkHoldTarget(out) { return out.copy(TK.tgt); }

// 被举着的活人：蹬腿、乱抓（马达目标按角色轴：髋 / 肩 [前后, 扭转, 左右]，膝 / 肘一个角）
function struggleTargets(t) {
  const s1 = Math.sin(t * 7.3), s2 = Math.sin(t * 7.3 + 2.1), s3 = Math.sin(t * 4.1), s4 = Math.sin(t * 4.1 + 1.4);
  return {
    thighL: [-0.5 + 0.55 * s1, 0, 0.14], thighR: [-0.5 + 0.55 * s2, 0, -0.14],
    shinL: [0.75 + 0.55 * s2], shinR: [0.75 + 0.55 * s1],
    armL: [-0.95 + 0.7 * s3, 0, 0.55 + 0.3 * s4], armR: [-0.95 + 0.7 * s4, 0, -0.55 - 0.3 * s3],
    foreL: [-1.15 + 0.45 * s4], foreR: [-1.15 + 0.45 * s3],
    head: [-0.25 + 0.25 * s3, 0.45 * s4, 0],
  };
}

// per physics substep (registered with physics.addPreStep)
function tkPrestep(h) {
  const n = TK.held;
  if (n && n.rag && n.ragState === 'held') n.rag.tkSpring(TK.spring, h);
}

// 每帧：十一的速度 / 加速度（低通）和托举点偏航（滞后 + 限速）
function tkTrackEleven(dt) {
  if (dt <= 0) return;
  const vx = state.vel ? state.vel.x : 0, vz = state.vel ? state.vel.z : 0;
  const a = 1 - Math.exp(-dt * 6);
  let ax = (vx - TK.vE.x) / dt, az = (vz - TK.vE.z) / dt;
  const al = Math.hypot(ax, az);
  if (al > 12) { ax *= 12 / al; az *= 12 / al; }
  TK.aE.x += (ax - TK.aE.x) * a; TK.aE.z += (az - TK.aE.z) * a;
  TK.vE.set(vx, 0, vz);
  if (!TK.held && !TK.obj) { TK.hy = state.yaw; TK.hyRate = 0; return; }
  const dy = tkWrap(state.yaw - TK.hy);
  const step = THREE.MathUtils.clamp(dy * (1 - Math.exp(-dt / TK_YAW_TAU)), -TK_YAW_RATE * dt, TK_YAW_RATE * dt);
  TK.hy = tkWrap(TK.hy + step);
  TK.hyRate = step / dt;
}

function tkHoldStep(dt) {
  TK.holdT += dt;
  const n = TK.held, o = TK.obj;
  if (TK.queuedThrow && TK.holdT >= TK_RAISE && TK.phase !== 'thrust') { TK.queuedThrow = false; tkBeginThrow(); }
  if (TK.phase !== 'thrust') TK.phase = TK.holdT < TK_RAISE ? 'raise' : TK.holdT < TK_RAISE + TK_LIFT ? 'lift' : 'hold';
  // hold point and its velocity (low-passed, 12/s)
  tkHoldPoint(TK.hpt);
  if (dt > 0) {
    const a = 1 - Math.exp(-dt * 12);
    TK.vHold.x += ((TK.hpt.x - TK.hptPrev.x) / dt - TK.vHold.x) * a;
    TK.vHold.y += ((TK.hpt.y - TK.hptPrev.y) / dt - TK.vHold.y) * a;
    TK.vHold.z += ((TK.hpt.z - TK.hptPrev.z) / dt - TK.vHold.z) * a;
  }
  TK.hptPrev.copy(TK.hpt);
  // lift profile: tgt = start + (hold − start)·s(u), analytic feed-forward v/a
  const u = (TK.holdT - TK_RAISE) / TK_LIFT;
  const s = tkS5(u), sd = tkS5d(u) / TK_LIFT, sdd = tkS5dd(u) / (TK_LIFT * TK_LIFT);
  const grip = 0.03 * tkSmooth(TK.holdT / TK_RAISE);               // heels come off the ground during the raise
  _tkF1.subVectors(TK.hpt, TK.start);
  TK.tgt.copy(TK.start).addScaledVector(_tkF1, s); TK.tgt.y += grip * (1 - s);
  TK.vt.copy(_tkF1).multiplyScalar(sd).addScaledVector(TK.vHold, s);
  TK.at.copy(_tkF1).multiplyScalar(sdd);
  // throw windup: draw the body toward Eleven
  if (TK.phase === 'thrust') {
    const w = tkSmooth(TK.thrT / TK_REL) * TK_PULLBACK;
    TK.tgt.x += Math.sin(TK.hy) * w; TK.tgt.z += Math.cos(TK.hy) * w;
  }
  // strain: grows only after the lift completes; heavier and struggling victims strain faster
  TK.liftT = Math.max(0, TK.holdT - TK_RAISE - TK_LIFT);
  if (TK.liftT > 0 && TK.phase !== 'thrust') {
    const struggling = n && TK.sg.burst > 0 ? 1.25 : 1;
    TK.strain = Math.min(1, TK.strain + dt * TK.massK * struggling / TK_STRAIN_T);
  }
  if (TK.strain > 0) {
    const j = TK.strain * TK_JIT;
    TK.tgt.x += j * Math.sin(TK.t * 49.6); TK.tgt.y += j * Math.sin(TK.t * 71.0 + 1.3); TK.tgt.z += j * Math.sin(TK.t * 57.2 + 2.6);
  }
  if (TK.strain >= 1) TK.strainFullT += dt;
  if (TK.strain > 0.25) shake = Math.max(shake, 0.05 * TK.strain);
  if (TK.strain >= 0.75 && !TK.bled && actor?.bones?.head) {
    TK.bled = true;
    const p = actor.bones.head.getWorldPosition(_tkF2);
    bloodPS.emit({ x: p.x - Math.sin(state.yaw) * 0.08, y: p.y - 0.06, z: p.z - Math.cos(state.yaw) * 0.08, spread: 0.15, count: 6,
      color: 0x8a0f12, colorJitter: 0.2, size: 0.02, sizeJitter: 0.4, life: 0.9, lifeJitter: 0.3, drag: 1.2, gravity: 9 });
    log('十一流鼻血了 — 快撑不住了', 'warn');
  }
  TK.hudT -= dt;
  if (TK.hudT <= 0 && Math.abs(TK.strain - TK.hudStrain) >= 0.05) {
    TK.hudT = 0.2; TK.hudStrain = TK.strain;
    tkHud(`再按左键 抛出 · 蓄力 ${Math.round(tkChargeNow() * 100)}% · 吃力 ${Math.round(TK.strain * 100)}%`);
  }
  if (TK.strainFullT >= TK_DROP_AFTER && TK.phase !== 'thrust') {
    log('十一撑不住了，东西掉了下来', 'warn');
    if (n) releaseHeld(null); else if (o) { TK.obj = null; loose.release(o, null, null); TK.phase = 'idle'; actor?.motion?.setOverlay(null); tkVisual(false); }
    return;
  }
  if (o) {
    loose.hold(o, TK.tgt, dt);
    if (Math.random() < 0.6) {
      const c = o.pos, r = o.radius + 0.2;
      sparkPS.emit({ x: c.x + (Math.random() - 0.5) * r * 2, y: c.y + (Math.random() - 0.5) * r, z: c.z + (Math.random() - 0.5) * r * 2,
        spread: 0.5, count: 2, color: 0x86ffae, colorJitter: 0.25, size: 0.05, sizeJitter: 0.6,
        life: 0.6, lifeJitter: 0.4, drag: 1.5, gravity: -0.9 });
    }
    return;
  }
  if (!n || !n.rag) return;
  // spring parameters for this frame (applied per substep in tkPrestep)
  const c = n.rag.center(_tkF3);
  const sp = TK.spring;
  sp.faceYaw = Math.atan2(state.pos.x - c.x, state.pos.z - c.z);
  const limp = n.dead || n.hp <= 0;
  sp.kFace = limp ? 0.6 : TK_FACE_K; sp.cFace = limp ? 1.2 : TK_FACE_C;
  sp.kUp = limp ? 4 : TK_UP_K; sp.cUp = limp ? 1.5 : TK_UP_C;
  if (!physics.addPreStep) n.rag.tkSpring(sp, dt);       // old physics.js: once per frame
  tkHeldPose(n, dt, limp);
  if (Math.random() < 0.7) {
    sparkPS.emit({ x: c.x + (Math.random() - 0.5) * 0.7, y: c.y + (Math.random() - 0.5) * 1.1, z: c.z + (Math.random() - 0.5) * 0.7,
      spread: 0.5, count: 2, color: 0x86ffae, colorJitter: 0.25, size: 0.05, sizeJitter: 0.6,
      life: 0.6, lifeJitter: 0.4, drag: 1.5, gravity: -0.9 });
  }
}

// dangle / struggle: motor tones + periodic impulses
function tkHeldPose(n, dt, limp) {
  const rag = n.rag, sg = TK.sg;
  if (limp) { rag.setJointTones(TK_TONES.dead, null); sg.burst = 0; return; }
  if (TK.holdT < TK_RAISE) { rag.setJointTones(TK_TONES.grip, TK_HANG); return; }
  if (sg.burst > 0) {
    sg.burst -= dt; sg.kickT -= dt;
    rag.setJointTones(TK_TONES.burst, struggleTargets(TK.t * 1.25));
    if (sg.kickT <= 0) {
      sg.kickT = TK_KICK_DT;
      sg.side = -sg.side;
      if (sg.side > 0) sg.flip = -sg.flip;
      const yaw = rag.heading(), fx = Math.sin(yaw), fz = Math.cos(yaw);
      const S = sg.side > 0 ? 'L' : 'R', O = sg.side > 0 ? 'R' : 'L';
      const k = TK_KICK_DV * sg.flip * Math.min(1, n.hp / 40 + 0.35);
      rag.kick('shin' + S, fx * k, -0.3 * Math.abs(k), fz * k);
      const rx = fz, rz = -fx, fl = TK_FLAIL_DV * (sg.side > 0 ? 1 : -1);
      rag.kick('fore' + O, rx * fl, 0.4 * TK_FLAIL_DV, rz * fl);
    }
    if (sg.burst <= 0) sg.next = TK_CALM[0] + (TK_CALM[1] - TK_CALM[0]) * sg.rnd();
  } else {
    rag.setJointTones(TK_TONES.calm, TK_HANG);
    sg.next -= dt;
    if (sg.next <= 0 && TK.holdT > TK_RAISE + 0.3 && TK.phase !== 'thrust') {
      sg.burst = TK_BURST[0] + (TK_BURST[1] - TK_BURST[0]) * sg.rnd();
      sg.kickT = 0;
      rag.addSpin('chest', 0, (sg.rnd() < 0.5 ? -1 : 1) * TK_TWIST, 0);
      if (sg.rnd() < 0.35) sfx.grunt?.(camera.position.distanceTo(rag.center(_tkF4)));
    }
  }
}

function tkChargeNow() { return tkSmooth((TK.holdT - TK_CHARGE_T[0]) / (TK_CHARGE_T[1] - TK_CHARGE_T[0])); }

function tkBeginThrow() {
  if (!TK.held && !TK.obj) return false;
  TK.phase = 'thrust'; TK.thrT = 0;
  TK.charge = tkChargeNow();
  return true;
}

// 抛出速度：视线前方 8° 以内有人 → 算一条抛物线正好砸中他的胸口（带一点提前量）；
// 没有 → 顺着视线 + 往上抛一点。保证 |v| ≤ speed（CCD 验证的上限）。
function tkAimVelocity(from, speed, up, skip) {
  const dir = camera.getWorldDirection(_tk1);
  const h = Math.hypot(dir.x, dir.z) || 1;
  const hx = dir.x / h, hz = dir.z / h;
  let best = null, bestA = 0.14;
  for (const m of npcs) {
    if (m === skip || m.gone || m.dead || m.rag || m.rising) continue;
    const dx = m.root.position.x - from.x, dz = m.root.position.z - from.z;
    const d = Math.hypot(dx, dz);
    if (d < 1.5 || d > 30) continue;
    const a = Math.acos(THREE.MathUtils.clamp((dx * hx + dz * hz) / d, -1, 1));
    if (a < bestA) { bestA = a; best = m; }
  }
  if (!best) {
    const v = new THREE.Vector3().copy(dir).multiplyScalar(speed).add(new THREE.Vector3(0, up, 0));
    return { v: v.setLength(speed), target: null };
  }
  const hs = speed * 0.95, vyMax = speed * 0.31;          // 0.95² + 0.31² < 1 → |v| ≤ speed
  const tp = best.root.position.clone();
  tp.y += 1.15;
  const dx0 = tp.x - from.x, dz0 = tp.z - from.z;
  let t = Math.hypot(dx0, dz0) / hs;
  if (best.vel) { tp.x += best.vel.x * t; tp.z += best.vel.z * t; }
  const dx = tp.x - from.x, dz = tp.z - from.z, dh = Math.hypot(dx, dz) || 1;
  t = dh / hs;
  const vy = THREE.MathUtils.clamp((tp.y - from.y + 0.5 * 9.81 * t * t) / t, -vyMax, vyMax);
  return { v: new THREE.Vector3(dx / dh * hs, vy, dz / dh * hs), target: best };
}

// 预测落点：质心按重力 + 线阻尼 0.04 积分，逐段打静态射线（与真实落点比较可得“弧线可预测性”）
// v3: the old version cast a zero-thickness RAY from the COM. A tumbling 1.7 m ragdoll touches a trunk /
// pole / wall up to ~0.5 m before its COM line does, so the ray flew past the tree and "landed" ~12 m further
// (landErr 11.99). Now a COM-centred sphere of the body's half-extent is swept (castStaticBall), the hit is
// classified ground vs obstacle, and the result is the COM at first contact — the same thing f.landed records.
const TK_PRED_R = 0.50;          // m, NPC body sweep radius (pelvis→hand/foot reach while tumbling)
const TK_AIM_R = 0.75;           // m, wider clearance used only when choosing a clear throw line
function tkPredict(from, v, r = TK_PRED_R) {
  if (!physReady) return null;
  const ball = physics.castStaticBall;
  const p = _tkF1.copy(from), vel = _tkF2.copy(v), h = 1 / 60, damp = 1 / (1 + 0.04 * h);   // Rapier damping form
  for (let t = 0; t < 3; t += h) {
    const nx = p.x + vel.x * h, ny = p.y + vel.y * h, nz = p.z + vel.z * h;
    const L = Math.hypot(nx - p.x, ny - p.y, nz - p.z);
    if (L > 1e-6) {
      const dx = (nx - p.x) / L, dy = (ny - p.y) / L, dz = (nz - p.z) / L;
      const hit = ball ? ball(p.x, p.y, p.z, dx, dy, dz, L, r) : physics.castStatic(p.x, p.y, p.z, dx, dy, dz, L);
      if (hit) {
        const gy = surfaceY(hit.x, hit.z);
        const obs = hit.ny < 0.55 || hit.y - (ball ? r : 0) - gy > 0.6;     // wall / trunk / pole side or top of a prop
        return { x: +hit.x.toFixed(2), y: +hit.y.toFixed(2), z: +hit.z.toFixed(2), t: +(t + hit.toi / L * h).toFixed(3), obs };
      }
    }
    p.set(nx, ny, nz);
    vel.y -= 9.81 * h; vel.multiplyScalar(damp);
  }
  return null;
}
// free throws only (no NPC target): if the arc meets an obstacle before the ground, search small yaw
// offsets (≤ 15°) and extra loft for the nearest line whose wide sweep lands on open ground. |v| is kept.
function tkClearAim(from, v) {
  const p0 = tkPredict(from, v, TK_AIM_R);
  if (!p0 || !p0.obs) return { v, adjDeg: 0, clear: !!p0 };
  const sp = v.length(), yaw0 = Math.atan2(v.x, v.z), hs0 = Math.hypot(v.x, v.z);
  const tmp = new THREE.Vector3();
  for (const loft of [0, 0.12, 0.24]) {
    for (const a of [0.05, -0.05, 0.10, -0.10, 0.15, -0.15, 0.20, -0.20, 0.26, -0.26]) {
      const vy = Math.min(sp * 0.6, v.y + sp * loft), hs = Math.sqrt(Math.max(0, sp * sp - vy * vy));
      tmp.set(Math.sin(yaw0 + a) * hs, vy, Math.cos(yaw0 + a) * hs);
      const q = tkPredict(from, tmp, TK_AIM_R);
      if (q && !q.obs) return { v: tmp.clone(), adjDeg: +(a * 180 / Math.PI).toFixed(1), loft, clear: true };
    }
  }
  return { v, adjDeg: 0, clear: false, blockedAt: { x: p0.x, z: p0.z } };
}

function tkNewFlight(n, chain, v) {
  const c = n.rag.center(new THREE.Vector3());
  return { t: 0, chain, thrown: !!v, maxY: c.y, prev: c.clone(), hit: new Set([n]), dmg: 0, peakDv: 0, hp0: n.hp,
    win: null, fallH: 0, fallDone: false, landed: null, impacts: [],
    v0: v ? [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)] : null, pred: v ? tkPredict(c, v) : null };
}


function releaseHeld(vel, spin) {
  const n = TK.held;
  if (!n) return;
  TK.held = null;
  n.ragState = 'flying'; n.ragT = 0; n.restT = 0; n.impactPeak = 0;
  n.relPos = n.rag.center(new THREE.Vector3());
  n.rag.setTone(n.dead ? 0 : 0.1);
  if (vel) n.rag.setVelocity(vel, spin);
  n.tkFlight = tkNewFlight(n, 0, vel);          // dropped bodies are tracked too
  n.tkOwnDmg = true;                            // TK owns this body's impact damage until it stands up / is re-lifted
  setTkGlow(null);
  if (!vel) {
    TK.phase = 'idle';
    if (actor && actor.motion) actor.motion.setOverlay(null);
    tkVisual(false);
  }
}


// 抛出后的画面：一闪，0.4 秒后绿色退掉
function tkAfterThrow() {
  canvas.style.filter = TK_FILTER + ' brightness(1.45) saturate(1.3)';
  clearTimeout(TK.visT);
  setTimeout(() => { if (TK.on) canvas.style.filter = TK_FILTER; }, 110);
  TK.visT = setTimeout(() => { if (!TK.held && !TK.obj) tkVisual(false); }, 420);
}

function tkThrowFx(c, dir, count) {
  sparkPS.emit({ x: c.x, y: c.y, z: c.z, dir, spread: 3, count, color: 0x9dffbf, colorJitter: 0.25,
    size: 0.07, sizeJitter: 0.8, life: 0.55, lifeJitter: 0.5, drag: 2.2, gravity: -0.6 });
  const gy = surfaceY(state.pos.x, state.pos.z);
  dustPS.emit({ x: state.pos.x + dir.x, y: gy + 0.05, z: state.pos.z + dir.z, spread: 3.2, count: 26, color: 0x8b8270,
    colorJitter: 0.15, size: 0.18, sizeJitter: 0.6, life: 0.7, lifeJitter: 0.5, drag: 3, gravity: -0.25 });
  shake = Math.max(shake, 0.42);
  pulseReticle(1.9);
  tkAfterThrow();
}

// the actual release (end of windup)
function tkRelease() {
  const charge = TK.charge;
  const speed = TK_THROW_MIN + (TK_THROW - TK_THROW_MIN) * charge;
  const standing = Math.hypot(TK.vE.x, TK.vE.z) < 0.5;
  if (TK.obj) {
    const o = TK.obj;
    TK.obj = null;
    const k = THREE.MathUtils.clamp(1.2 - o.mass / 300, 0.72, 1.1);    // 越重扔得越慢
    const aim = tkAimVelocity(o.pos, Math.min(TK_THROW, speed * k), 3.6, null);
    const v = aim.v, h = Math.hypot(v.x, v.z) || 1;
    const tumble = TK_SPIN[0] + TK_SPIN[1] * charge;
    const spin = { x: (v.z / h) * tumble, y: 0.6, z: (-v.x / h) * tumble };
    loose.release(o, { x: v.x, y: v.y, z: v.z }, spin);
    TK.throwDir.copy(v).normalize();
    TK.lastThrow = { kind: 'obj', name: o.name, speed: +v.length().toFixed(2), charge: +charge.toFixed(2), v: v.toArray().map(x => +x.toFixed(2)), pred: tkPredict(o.pos, v, o.radius || 0.3) };
    setTkMark(null);
    if (aim.target) log('念力：瞄准了路人', 'warn');
    tkThrowFx(o.pos, TK.throwDir, 50);
    log(`念力：把${o.name}扔了出去！`, 'warn');
  } else if (TK.held) {
    const n = TK.held;
    const from = n.rag.center(new THREE.Vector3());
    const aim = tkAimVelocity(from, speed, 4.2, n);
    const clr = aim.target ? null : tkClearAim(from, aim.v);
    const v = clr ? clr.v : aim.v, h = Math.hypot(v.x, v.z) || 1;
    const tumble = TK_SPIN[0] + TK_SPIN[1] * charge;
    const spin = new THREE.Vector3((v.z / h) * tumble, 0, (-v.x / h) * tumble);   // 往前翻滚：ω = up × 前进方向
    releaseHeld(v.clone(), spin);
    TK.throwDir.copy(v).normalize();
    TK.lastThrow = { kind: 'npc', speed: +v.length().toFixed(2), charge: +charge.toFixed(2), v: n.tkFlight.v0, pred: n.tkFlight.pred, target: !!aim.target,
      aimAdjDeg: clr ? clr.adjDeg : 0, aimLoft: clr ? clr.loft || 0 : 0, aimClear: clr ? clr.clear : null, landErr: null };
    if (aim.target) log('念力：瞄准了路人', 'warn');
    tkThrowFx(from, TK.throwDir, 60);
    log('念力：抛出！', 'warn');
  }
  if (actor?.bones?.chest) TK.thrFocus.copy(actor.bones.chest.getWorldPosition(_tkF1)).addScaledVector(TK.throwDir, 4);
  if (actor && actor.motion) { actor.motion.setOverlay(null); if (standing) actor.motion.play('push'); }
}

function tkThrustStep(dt) {
  TK.thrT += dt;
  if ((TK.held || TK.obj) && TK.thrT >= TK_REL) tkRelease();
  if (TK.thrT >= TK_END && !TK.held && !TK.obj) TK.phase = 'idle';
}

// 旧接口：沙盒 / 测试直接调 throwHeld() 时立即出手（不等 70 ms 预备），手臂照样前推
function throwHeld() {
  if (!TK.held && !TK.obj) return;
  if (TK.phase !== 'thrust') tkBeginThrow();
  TK.thrT = Math.max(TK.thrT, TK_REL);
  tkRelease();
}
function throwObj() { if (TK.obj) throwHeld(); }

// ---------------------------------------------------------------- flights: chain knockdown + damage windows
function tkFlights(dt) {
  for (const n of npcs) {
    const f = n.tkFlight;
    if (!f) continue;
    if (!n.rag || n.gone || n.ragState === 'held') { n.tkFlight = null; continue; }
    f.t += dt;
    const c = n.rag.center(_tkF1);
    if (!f.landed) f.maxY = Math.max(f.maxY, c.y);
    if (f.win && TK.t - f.win.t0 >= TK_DMG_WIN) tkResolveImpact(n, f);
    if (f.t > TK_FLIGHT_MAX) { if (f.win) tkResolveImpact(n, f); n.tkFlight = null; continue; }
    const v = n.rag.linvel(_tkF2), sp = v.length();
    if (!f.landed) f.vIn = sp;                      // last airborne COM speed = speed into the first impact
    if (f.chain < TK_CHAIN_MAX && sp > TK_CHAIN_V && n.ragState === 'flying') tkSweep(n, f, c, v, sp);
    f.prev.copy(c);
  }
}

function tkSweep(n, f, c, v, sp) {
  const a = f.prev;
  const sx = c.x - a.x, sz = c.z - a.z, L2 = sx * sx + sz * sz;
  for (const m of npcs) {
    if (m === n || m.rag || m.dead || m.gone || m.rising || f.hit.has(m)) continue;
    const px = m.root.position.x, pz = m.root.position.z;
    const u = L2 > 1e-6 ? THREE.MathUtils.clamp(((px - a.x) * sx + (pz - a.z) * sz) / L2, 0, 1) : 1;
    const qx = a.x + sx * u, qy = a.y + (c.y - a.y) * u, qz = a.z + sz * u;
    if (Math.hypot(px - qx, pz - qz) > TK_CHAIN_R) continue;
    const hgt = qy - m.root.position.y;
    if (hgt < TK_CHAIN_H[0] || hgt > TK_CHAIN_H[1]) continue;
    f.hit.add(m);
    const hp0 = m.hp;
    const rag = makeRagdollFor(m, 0.15);
    if (!rag) continue;
    const m1 = n.rag.total, m2 = rag.total, e = TK_CHAIN_E;
    const k2 = (1 + e) * m1 / (m1 + m2), k1 = (m1 - e * m2) / (m1 + m2);      // momentum-conserving split
    const hv = Math.hypot(v.x, v.z) || 1;
    rag.setVelocity({ x: v.x * k2, y: Math.max(TK_CHAIN_VY, v.y * 0.3 + 1.2), z: v.z * k2 },
      { x: (v.z / hv) * 3.5, y: 0, z: (-v.x / hv) * 3.5 });
    n.rag.scaleVelocity(Math.max(0.1, k1));
    const spHit = sp;
    const dmg = Math.min(TK_DMG_FLIGHT_MAX, Math.round(TK_CHAIN_DMG * spHit));
    v.multiplyScalar(Math.max(0.1, k1)); sp = v.length();
    m.hp -= dmg;
    m.ragState = 'flying'; m.ragT = 0; m.restT = 0; m.hostile = true;
    m.relPos = rag.center(new THREE.Vector3());
    m.impactPeak = 0;
    m.tkFlight = tkNewFlight(m, f.chain + 1, null);
    m.tkFlight.thrown = true; m.tkFlight.hit = f.hit; m.tkFlight.dmg = dmg; m.tkFlight.hp0 = hp0;
    m.tkOwnDmg = true;
    f.impacts.push({ t: +f.t.toFixed(3), kind: 'bystander', speed: +spHit.toFixed(2), dmg, chain: f.chain + 1 });
    if (spHit > 8) bloodPS.emit({ x: qx, y: qy, z: qz, dir: _tk3.copy(v).normalize(), spread: 3, count: 26,
      color: 0x7d0c10, colorJitter: 0.35, size: 0.07, sizeJitter: 0.9, life: 0.7, lifeJitter: 0.5, drag: 1.6, gravity: 12 });
    sfx.impact(camera.position.distanceTo(c), false);
    shake = Math.max(shake, 0.32);
    hitStop = Math.max(hitStop, 0.03);
    log(f.chain ? '连环撞倒！' : '飞出去的人撞倒了路人！', 'warn');
    if (sp < TK_CHAIN_V) break;
  }
}

function tkOpenWindow(n, f) {
  if (!f.win) f.win = { t0: TK.t, Px: 0, Py: 0, Pz: 0, steps: 0, h: physics.PHYS_H || 1 / 120, part: 'pelvis', other: 'static', peak: 0 };
  if (!f.landed) {
    const c = n.rag.center(_tkF3);
    f.landed = { x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2), t: +f.t.toFixed(3) };
    f.fallH = Math.max(0, f.maxY - c.y);
    if (f.pred && f.v0) {
      f.landErr = +Math.hypot(f.pred.x - c.x, f.pred.z - c.z).toFixed(2);
      f.landDt = +(f.t - f.pred.t).toFixed(3);
      if (TK.lastThrow && TK.lastThrow.v === f.v0) { TK.lastThrow.landErr = f.landErr; TK.lastThrow.landDt = f.landDt; }
      (TK.landLog || (TK.landLog = [])).push({ landErr: f.landErr, landDt: f.landDt, predObs: !!f.pred.obs, v0: f.v0 });
      if (TK.landLog.length > 8) TK.landLog.shift();
      console.info(`[tk] landErr ${f.landErr} m · dt ${f.landDt} s · pred ${f.pred.obs ? 'obstacle' : 'ground'}`);
    }
  }
  return f.win;
}

// contact impulses → per-NPC impact windows.
//   pairs  (drainContacts): which body part, what it hit
//   groups (drainGroups):   the momentum-derived impulse VECTOR on the whole ragdoll (used for damage)


// contact impulses (physics.drainContacts) → per-NPC impact windows
function tkContacts() {
  if (!physReady || !physics.drainContacts) return;
  const list = physics.drainContacts();
  const gl = physics.drainGroups ? physics.drainGroups() : [];
  TK.lastContacts = list.length;
  for (const r of list) {
    for (let s = 0; s < 2; s++) {
      const ta = s ? r.tagB : r.tagA, tb = s ? r.tagA : r.tagB;
      if (!ta || ta.kind !== 'ragdoll' || !ta.rd || !ta.rd.owner) continue;
      const n = ta.rd.owner, f = n.tkFlight;
      if (!f || n.ragState === 'held' || !n.rag) continue;
      const w = tkOpenWindow(n, f);
      if (r.peak > w.peak) { w.peak = r.peak; w.part = ta.part; w.other = tb ? tb.kind : 'static'; }
    }
  }
  for (const g of gl) {
    const rd = g.key && g.key.rd;
    if (!rd || !rd.owner) continue;
    const n = rd.owner, f = n.tkFlight;
    if (!f || n.ragState === 'held' || !n.rag) continue;
    const w = tkOpenWindow(n, f);
    w.Px += g.P.x; w.Py += g.P.y; w.Pz += g.P.z; w.steps += g.steps; w.h = g.h;
  }
}


// pure damage formula (shared by tkResolveImpact and the tkDmgSelfTest probe)
function tkImpactDmg(dv, vIn, first, thrown, mult, already = 0) {
  let dmg = dv > TK_DMG_DV0 ? Math.min(TK_DMG_IMPACT_MAX, TK_DMG_K * (dv - TK_DMG_DV0) * mult) : 0;
  if (first && thrown && vIn >= TK_THROW_HIT_V)
    dmg = THREE.MathUtils.clamp(TK_DMG_K * (Math.max(dv, vIn) - TK_DMG_DV0) * mult, TK_THROW_DMG[0], TK_THROW_DMG[1]);
  return Math.max(0, Math.min(Math.round(dmg), TK_DMG_FLIGHT_MAX - already));
}
// __game.tkDmgSelfTest(): formula table + PASS flag (no scene needed)
function tkDmgSelfTest() {
  const rows = [[5.6, 12, 1], [5.6, 16.5, 1], [5.6, 19, 1], [20, 19, 1.3], [5.6, 18, 1.05]].map(([dv, vIn, m]) => ({ dv, vIn, mult: m, dmg: tkImpactDmg(dv, vIn, true, true, m, 0) }));
  const drop = tkImpactDmg(5.6, 6, true, false, 1, 0), later = tkImpactDmg(8, 0, false, true, 1, 50);
  return { rows, dropNotThrown: drop, laterCappedAt60: later,
    pass: rows.every(r => r.dmg >= TK_THROW_DMG[0] && r.dmg <= TK_THROW_DMG[1]) && drop < TK_THROW_DMG[0] && later <= 10 };
}

function tkResolveImpact(n, f) {
  const w = f.win;
  f.win = null;
  if (!n.rag) return;
  const M = n.rag.total, Tc = w.steps * w.h;
  // contact Δv of the whole body; the weight-support part (g·T_contact, upward) is removed
  const dvx = w.Px / M, dvy = w.Py / M - 9.81 * Tc, dvz = w.Pz / M;
  const dv = Math.hypot(dvx, dvy, dvz);
  f.peakDv = Math.max(f.peakDv, dv);
  let mult = 1, first = false;
  if (!f.fallDone) {
    f.fallDone = true; first = true;
    mult = Math.min(TK_FALL_MULT_MAX, 1 + TK_FALL_MULT * Math.max(0, f.fallH - TK_FALL_H0));
  }
  const vIn = f.vIn || 0;
  let dmg = tkImpactDmg(dv, vIn, first, f.thrown, mult, f.dmg);
  if (!n.dead && dmg > 0) n.hp -= dmg;
  f.dmg += dmg;
  f.impacts.push({ t: +f.t.toFixed(3), kind: w.other, part: w.part, J: +(M * dv).toFixed(1), dv: +dv.toFixed(2), vIn: first ? +vIn.toFixed(2) : undefined,
    mult: +mult.toFixed(2), steps: w.steps, dmg });
  if (dv < 2.5) return;
  const p = n.rag.pos(w.part, _tkF4), gy = surfaceY(p.x, p.z), camD = camera.position.distanceTo(p);
  dustPS.emit({ x: p.x, y: Math.max(gy + 0.05, p.y - 0.1), z: p.z, spread: 1 + dv * 0.12, count: Math.min(24, dv * 2) | 0, color: 0x8f8474,
    colorJitter: 0.2, size: 0.14, sizeJitter: 0.7, life: 0.8, lifeJitter: 0.5, drag: 2.6, gravity: -0.35 });
  if (dv > 9) bloodPS.emit({ x: p.x, y: p.y, z: p.z, spread: 2, count: Math.min(30, dv * 2) | 0, color: 0x7d0c10, colorJitter: 0.35,
    size: 0.06, sizeJitter: 0.9, life: 0.7, lifeJitter: 0.5, drag: 1.6, gravity: 12 });
  sfx.impact(camD, false);
  shake = Math.max(shake, Math.min(0.35, dv * 0.025) * THREE.MathUtils.clamp(1 - camD / 30, 0, 1));
  if (dv > 10 && camD < 14) hitStop = Math.max(hitStop, 0.04);
}

// Old landing damage in syncRagdolls (“飞出去多远 + 撞得多狠”) reads n.relPos and n.impactPeak.
// While TK owns a body, keep relPos at the body and impactPeak at 0 so that formula sees ~0 distance
// and ~0 impact. probe flights[].otherDmg shows any HP loss TK did not cause.
function tkOwnDamage() {
  for (const n of npcs) {
    if (!n.tkOwnDmg) continue;
    if (!n.rag || n.gone || n.rising) { n.tkOwnDmg = false; continue; }
    if (n.ragState === 'held') continue;
    n.impactPeak = 0;
    if (n.relPos) n.rag.center(n.relPos);
  }
}

function tkLiftStats(dt) {
  const n = TK.held;
  if (!n || !n.rag) return;
  if (TK.holdT <= dt + 1e-6) { TK.liftErrMax = 0; TK.liftErrAtDone = null; }
  const err = n.rag.center(_tkF4).distanceTo(TK.tgt);
  if (TK.phase === 'raise' || TK.phase === 'lift') TK.liftErrMax = Math.max(TK.liftErrMax || 0, err);
  if (TK.liftErrAtDone == null && TK.holdT >= TK_RAISE + TK_LIFT) TK.liftErrAtDone = err;
}


// ---------------------------------------------------------------- Eleven: arm IK + chest lean (post-animation)
// two-bone IK (Holden): keeps the clip's elbow plane, solves shoulder+elbow so the
// hand lands on T; slerped with weight w over the animated pose.
function tkTwoBoneIK(A, B, C, T, w) {
  A.getWorldPosition(_ika); B.getWorldPosition(_ikb); C.getWorldPosition(_ikc);
  const lab = _ikb.distanceTo(_ika), lcb = _ikc.distanceTo(_ikb);
  if (lab < 1e-4 || lcb < 1e-4) return;
  const lat = THREE.MathUtils.clamp(T.distanceTo(_ika), 0.01, (lab + lcb) * 0.999);
  const cl = x => Math.min(1, Math.max(-1, x));
  _ikAC.subVectors(_ikc, _ika).normalize(); _ikAB.subVectors(_ikb, _ika).normalize();
  _ikBA.subVectors(_ika, _ikb).normalize(); _ikBC.subVectors(_ikc, _ikb).normalize();
  _ikAT.subVectors(T, _ika).normalize();
  const acab0 = Math.acos(cl(_ikAC.dot(_ikAB))), babc0 = Math.acos(cl(_ikBA.dot(_ikBC))), acat0 = Math.acos(cl(_ikAC.dot(_ikAT)));
  const acab1 = Math.acos(cl((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat)));
  const babc1 = Math.acos(cl((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb)));
  _ikX0.crossVectors(_ikAC, _ikAB);
  if (_ikX0.lengthSq() < 1e-8) _ikX0.crossVectors(_ikAC, _ikPole);
  if (_ikX0.lengthSq() < 1e-8) return;
  _ikX0.normalize();
  _ikR0.setFromAxisAngle(_ikX0, acab1 - acab0);
  _ikR1.setFromAxisAngle(_ikX0, babc1 - babc0);
  _ikX1.crossVectors(_ikAC, _ikAT);
  if (_ikX1.lengthSq() > 1e-10) _ikR2.setFromAxisAngle(_ikX1.normalize(), acat0); else _ikR2.identity();
  A.getWorldQuaternion(_ikQA); B.getWorldQuaternion(_ikQB);
  _ikD.copy(_ikR2).multiply(_ikR0);
  _ikQ.copy(_ikQA).invert().multiply(_ikD).multiply(_ikQA);
  _ikD.copy(A.quaternion).multiply(_ikQ);
  A.quaternion.slerp(_ikD, w);
  _ikQ.copy(_ikQB).invert().multiply(_ikR1).multiply(_ikQB);
  _ikD.copy(B.quaternion).multiply(_ikQ);
  B.quaternion.slerp(_ikD, w);
  A.updateMatrixWorld(true);
}
function tkRotateBoneWorld(bone, ax, ay, az, angle) {
  _ikX0.set(ax, ay, az).normalize();
  _ikR0.setFromAxisAngle(_ikX0, angle);
  bone.getWorldQuaternion(_ikQA);
  _ikQ.copy(_ikQA).invert().multiply(_ikR0).multiply(_ikQA);
  bone.quaternion.multiply(_ikQ);
  bone.updateMatrixWorld(true);
}
// weight / reach / lean for this frame
function tkPoseParams(dt) {
  if (TK.phase === 'raise' || TK.phase === 'lift' || TK.phase === 'hold') {
    const r = tkSmooth(TK.holdT / TK_RAISE);
    TK.ikW = r;
    TK.reach = THREE.MathUtils.lerp(0.70, TK_REACH_HOLD, r) - 0.04 * TK.strain;
    TK.lean = -(0.05 + 0.06 * TK.strain) * r;
  } else if (TK.phase === 'thrust') {
    const t = TK.thrT;
    TK.ikW = t < TK_FADE ? 1 : 1 - tkSmooth((t - TK_FADE) / (TK_END - TK_FADE));
    if (t < TK_REL) TK.reach = THREE.MathUtils.lerp(TK_REACH_HOLD, TK_REACH_WIND, tkSmooth(t / TK_REL));
    else TK.reach = THREE.MathUtils.lerp(TK_REACH_WIND, TK_REACH_THRUST, tkSmooth((t - TK_REL) / (TK_FULL - TK_REL)));
    if (t < TK_REL) TK.lean = -0.05 - 0.07 * tkSmooth(t / TK_REL);
    else { const u = Math.min(1, (t - TK_REL) / (TK_END - TK_REL)); TK.lean = -0.12 * (1 - u) * (1 - u) + 0.24 * Math.sin(Math.PI * Math.pow(u, 0.7)); }
  } else {
    TK.ikW = Math.max(0, TK.ikW - dt * 8);
    TK.lean *= Math.exp(-dt * 8);
  }
}
function tkFocus(out) {
  if (TK.held && TK.held.rag) return TK.held.rag.center(out);
  if (TK.obj) return out.copy(TK.obj.pos);
  return out.copy(TK.thrFocus);
}
function tkPostPose() {
  if (TK.poseFrame === TK.frame) return;
  if (!actor || !actor.bones || story.hero !== 'eleven' || TK.ikW < 0.002) return;
  TK.poseFrame = TK.frame;
  const B = actor.bones;
  actor.root.updateMatrixWorld(true);
  const fx = -Math.sin(TK.hy), fz = -Math.cos(TK.hy);
  if (B.chest && Math.abs(TK.lean) > 1e-3) tkRotateBoneWorld(B.chest, fz, 0, -fx, TK.lean * TK.ikW);   // axis = up × forward
  const focus = tkFocus(_tkI0);
  const chestP = B.chest ? B.chest.getWorldPosition(_tkF4) : null;
  const trem = TK_TREM[0] + TK_TREM[1] * TK.strain + (TK.held && TK.sg.burst > 0 ? TK_TREM[2] : 0);
  for (const S of ['L', 'R']) {
    const A = B['arm' + S], Fb = B['forearm' + S], Hb = Fb && Fb.children.find(c => c.isBone);
    if (!A || !Fb || !Hb) continue;
    const sh = A.getWorldPosition(_tkI1);
    const len = sh.distanceTo(Fb.getWorldPosition(_tkI2)) + _tkI2.distanceTo(Hb.getWorldPosition(_tkI3));
    // hands spread 0.18 m apart around the focus, on each shoulder's side
    let ox = 0, oz = 0;
    if (chestP) { ox = sh.x - chestP.x; oz = sh.z - chestP.z; const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol; }
    _tkI2.set(focus.x + ox * 0.18 - sh.x, focus.y - sh.y, focus.z + oz * 0.18 - sh.z);
    const hl = Math.hypot(_tkI2.x, _tkI2.z) || 1e-3;
    const el = THREE.MathUtils.clamp(Math.atan2(_tkI2.y, hl), -0.17, 0.95);          // never point below −10°
    _tkI2.set(_tkI2.x / hl * Math.cos(el), Math.sin(el), _tkI2.z / hl * Math.cos(el));
    const T = TK.ikT[S].copy(sh).addScaledVector(_tkI2, len * TK.reach);
    const ph = S === 'L' ? 0 : 1.7;
    T.x += trem * (0.6 * Math.sin(TK.t * 61 + ph) + 0.4 * Math.sin(TK.t * 83 + 2 * ph));
    T.y += trem * (0.6 * Math.sin(TK.t * 67 + 1 + ph) + 0.4 * Math.sin(TK.t * 89 + ph));
    T.z += trem * (0.6 * Math.sin(TK.t * 59 + 2 + ph) + 0.4 * Math.sin(TK.t * 79 + ph));
    tkTwoBoneIK(A, Fb, Hb, T, TK.ikW);
  }
}
// run the IK right after the hero's mixer, whatever order game.js updates in
function tkHookMotion() {
  const m = actor && actor.motion;
  if (!m || m.__tkHooked || typeof m.update !== 'function') return;
  const orig = m.update;
  m.update = function (...args) {
    const r = orig.apply(this, args);
    try { if (actor && actor.motion === m) tkPostPose(); } catch (e) { console.warn('tkPostPose', e); }
    return r;
  };
  m.__tkHooked = true;
}

// ---------------------------------------------------------------- TK camera framing
// Pull back / up / over the right shoulder while holding, keep the point 12 m ahead of the
// ORIGINAL camera at screen centre (reticle and throw aim unchanged at that range), widen FOV.
// Applied right before render and undone right after, so the game's own camera code and smoothing
// never see the offset. Camera shake/roll is preserved (rotation is pre-multiplied, not lookAt).
const TKCAM = { back: 1.2, up: 0.70, side: 0.55, fov: 6, conv: 12, tauIn: 0.22, tauOut: 0.35, pad: 0.25,
  torsoR: 0.17, headR: 0.11 };
const _tc = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 50, saved: false, w: 0, last: 0,
  f: new THREE.Vector3(), f2: new THREE.Vector3(), r: new THREE.Vector3(), p: new THREE.Vector3(), o: new THREE.Vector3(),
  d: new THREE.Vector3(), a: new THREE.Vector3(), q: new THREE.Quaternion(),
  s1: new THREE.Vector3(), s2: new THREE.Vector3(), s3: new THREE.Vector3(), s4: new THREE.Vector3(), s5: new THREE.Vector3() };
TK.cam = { w: 0, offset: [0, 0, 0], blocked: false, fov: null, heldNdc: null, heldPx: null, heldOccluded: null, handsOccluded: null };
function tkCamWant() {
  return !!(actor && story.hero === 'eleven' && !state.void && !cine
    && (TK.held || TK.obj || (TK.phase === 'thrust' && TK.thrT < TK_END)));
}
// closest distance between segments p1q1 and p2q2; returns [dist, s on p1q1]
function tkSegSeg(p1, q1, p2, q2) {
  const d1 = _tc.s1.subVectors(q1, p1), d2 = _tc.s2.subVectors(q2, p2), r = _tc.s3.subVectors(p1, p2);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r);
  let s, t;
  if (a < 1e-9 && e < 1e-9) return [r.length(), 0];
  if (a < 1e-9) { s = 0; t = THREE.MathUtils.clamp(f / e, 0, 1); }
  else {
    const c = d1.dot(r);
    if (e < 1e-9) { t = 0; s = THREE.MathUtils.clamp(-c / a, 0, 1); }
    else {
      const b = d1.dot(d2), den = a * e - b * b;
      s = den > 1e-9 ? THREE.MathUtils.clamp((b * f - c * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = THREE.MathUtils.clamp(-c / a, 0, 1); }
      else if (t > 1) { t = 1; s = THREE.MathUtils.clamp((b - c) / a, 0, 1); }
    }
  }
  const c1 = _tc.s4.copy(p1).addScaledVector(d1, s), c2 = _tc.s5.copy(p2).addScaledVector(d2, t);
  return [c1.distanceTo(c2), s];
}
// is the target point hidden behind Eleven's torso (hips→neck capsule) or head (sphere)?
function tkOccludedByEleven(target) {
  const B = actor && actor.bones;
  if (!B || !B.hips) return null;
  const cam = camera.position;
  const hips = B.hips.getWorldPosition(new THREE.Vector3());
  const neck = (B.neck || B.chest || B.head).getWorldPosition(new THREE.Vector3());
  const [dt, st] = tkSegSeg(cam, target, hips, neck);
  if (dt < TKCAM.torsoR && st < 0.97) return true;
  if (B.head) {
    const hp = B.head.getWorldPosition(new THREE.Vector3());
    const [dh, sh] = tkSegSeg(cam, target, hp, hp);
    if (dh < TKCAM.headR && sh < 0.97) return true;
  }
  return false;
}
function tkCamStats() {
  const st = TK.cam;
  const n = TK.held, o = TK.obj;
  st.heldNdc = st.heldPx = st.heldOccluded = null;
  if (n && n.rag) {
    const c = n.rag.center(new THREE.Vector3());
    const top = n.rag.pos('head', new THREE.Vector3()), bot = new THREE.Vector3(c.x, n.rag.lowestY(), c.z);
    const pc = c.clone().project(camera), pt = top.project(camera), pb = bot.project(camera);
    st.heldNdc = [+pc.x.toFixed(3), +pc.y.toFixed(3)];
    st.heldPx = Math.round(Math.abs(pt.y - pb.y) * 0.5 * innerHeight);
    st.heldOccluded = tkOccludedByEleven(c);
  } else if (o) {
    const c = o.pos.clone(), pc = c.clone().project(camera);
    const pt = c.clone().setY(c.y + o.half.y).project(camera), pb = c.clone().setY(c.y - o.half.y).project(camera);
    st.heldNdc = [+pc.x.toFixed(3), +pc.y.toFixed(3)];
    st.heldPx = Math.round(Math.abs(pt.y - pb.y) * 0.5 * innerHeight);
    st.heldOccluded = tkOccludedByEleven(c);
  }
  const B = actor && actor.bones;
  if (B) {
    st.handsOccluded = ['L', 'R'].map(S => {
      const Fb = B['forearm' + S], Hb = Fb && Fb.children.find(c => c.isBone);
      return Hb ? tkOccludedByEleven(Hb.getWorldPosition(new THREE.Vector3())) : null;
    });
  }
}
function tkCameraPre() {
  const now = performance.now();
  const dt = _tc.last ? Math.min(0.1, (now - _tc.last) / 1000) : 1 / 60;
  _tc.last = now;
  const want = tkCamWant() ? 1 : 0;
  _tc.w += (want - _tc.w) * (1 - Math.exp(-dt / (want ? TKCAM.tauIn : TKCAM.tauOut)));
  if (!want && _tc.w < 0.002) _tc.w = 0;
  TK.cam.w = +_tc.w.toFixed(3);
  if (_tc.w <= 0 || !actor) { TK.cam.offset = [0, 0, 0]; return; }
  const w = tkSmooth(_tc.w);
  _tc.pos.copy(camera.position); _tc.quat.copy(camera.quaternion); _tc.fov = camera.fov; _tc.saved = true;
  const f = camera.getWorldDirection(_tc.f);
  const r = _tc.r.crossVectors(f, UPV);
  if (r.lengthSq() < 1e-6) r.set(1, 0, 0);
  r.normalize();
  const p = _tc.p.copy(camera.position).addScaledVector(f, -TKCAM.back * w)
    .addScaledVector(UPV, TKCAM.up * w).addScaledVector(r, TKCAM.side * w);
  // wall check: ray from Eleven's head to the framed position
  const o = actor.bones?.head ? actor.bones.head.getWorldPosition(_tc.o) : _tc.o.set(state.pos.x, state.pos.y + 1.4, state.pos.z);
  const d = _tc.d.subVectors(p, o), L = d.length();
  TK.cam.blocked = false;
  if (physReady && L > 1e-3) {
    d.multiplyScalar(1 / L);
    const hit = physics.castStatic(o.x, o.y, o.z, d.x, d.y, d.z, L + TKCAM.pad);
    if (hit) { p.copy(o).addScaledVector(d, Math.max(0, hit.toi - TKCAM.pad)); TK.cam.blocked = true; }
  }
  const aim = _tc.a.copy(_tc.pos).addScaledVector(f, TKCAM.conv);
  const f2 = _tc.f2.subVectors(aim, p).normalize();
  _tc.q.setFromUnitVectors(f, f2);
  TK.cam.offset = [+(p.x - _tc.pos.x).toFixed(3), +(p.y - _tc.pos.y).toFixed(3), +(p.z - _tc.pos.z).toFixed(3)];
  camera.position.copy(p);
  camera.quaternion.premultiply(_tc.q);
  camera.fov = _tc.fov + TKCAM.fov * w;
  TK.cam.fov = +camera.fov.toFixed(2);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  tkCamStats();
}
function tkCameraPost() {
  if (!_tc.saved) return;
  _tc.saved = false;
  camera.position.copy(_tc.pos);
  camera.quaternion.copy(_tc.quat);
  camera.fov = _tc.fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}
// ---------------------------------------------------------------- probe (__game.tkProbe)
function tkProbe() {
  const r3 = v => v ? [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)] : null;
  const liftU = (TK.holdT - TK_RAISE) / TK_LIFT;
  const out = {
    phase: TK.phase, holdT: +TK.holdT.toFixed(3), thrT: +TK.thrT.toFixed(3),
    // v2 "liftT" was seconds SINCE the lift finished (0.42 at holdT 1.8 = 1.8 − 1.38, phase already 'hold').
    liftProgress: +tkS5(liftU).toFixed(3), liftDoneAt: +(TK_RAISE + TK_LIFT).toFixed(2),
    timeInHold: +Math.max(0, TK.holdT - TK_RAISE - TK_LIFT).toFixed(3),
    liftErrMax: TK.liftErrMax != null ? +TK.liftErrMax.toFixed(3) : null,
    liftErrAtDone: TK.liftErrAtDone != null ? +TK.liftErrAtDone.toFixed(3) : null,
    strain: +TK.strain.toFixed(3), charge: +(TK.held || TK.obj ? tkChargeNow() : TK.charge).toFixed(3),
    ikW: +TK.ikW.toFixed(3), reach: +TK.reach.toFixed(3), leanRad: +TK.lean.toFixed(3), mass: +TK.mass.toFixed(1),
    holdYawErrDeg: +(tkWrap(state.yaw - TK.hy) * 180 / Math.PI).toFixed(1), contactsLastFrame: TK.lastContacts,
    lastThrow: TK.lastThrow, camera: TK.cam, eleven: null, held: null, obj: null, flights: [],
  };
  if (actor && actor.bones) {
    const B = actor.bones, e = {};
    const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
    for (const S of ['L', 'R']) {
      const A = B['arm' + S], Fb = B['forearm' + S], Hb = Fb && Fb.children.find(c => c.isBone);
      if (!A || !Hb) continue;
      const sh = A.getWorldPosition(new THREE.Vector3()), hand = Hb.getWorldPosition(new THREE.Vector3());
      e['shoulder' + S] = r3(sh); e['hand' + S] = r3(hand);
      e['handAboveShoulder' + S] = +(hand.y - sh.y).toFixed(3);
      e['handForward' + S] = +((hand.x - sh.x) * fx + (hand.z - sh.z) * fz).toFixed(3);
      e['ikErr' + S] = TK.ikW > 0.99 ? +hand.distanceTo(TK.ikT[S]).toFixed(4) : null;
    }
    out.eleven = e;
  }
  const n = TK.held;
  if (n && n.rag) {
    const rag = n.rag, c = rag.center(new THREE.Vector3()), v = rag.linvel(new THREE.Vector3());
    const gy = surfaceY(c.x, c.z);
    out.held = {
      mass: +rag.total.toFixed(1), com: r3(c), start: r3(TK.start), comRise: +(c.y - TK.start.y).toFixed(3),
      target: r3(TK.tgt), holdPoint: r3(TK.hpt), err: +c.distanceTo(TK.tgt).toFixed(3), comVel: r3(v),
      comAboveEleven: +(c.y - state.pos.y).toFixed(3), comAboveGround: +(c.y - gy).toFixed(3),
      lowestBodyAboveGround: +(rag.lowestY() - gy).toFixed(3),
      faceErrDeg: +(tkWrap(TK.spring.faceYaw - rag.heading()) * 180 / Math.PI).toFixed(1),
      tone: +rag.tone.toFixed(3), struggling: TK.sg.burst > 0, nextBurst: +TK.sg.next.toFixed(2),
      legDeg: [+rag.limbAngle('thighL', 'shinL').toFixed(1), +rag.limbAngle('thighR', 'shinR').toFixed(1)],
      armDeg: [+rag.limbAngle('armL', 'foreL').toFixed(1), +rag.limbAngle('armR', 'foreR').toFixed(1)],
      shinSpeed: [+rag.vel('shinL', new THREE.Vector3()).sub(v).length().toFixed(2), +rag.vel('shinR', new THREE.Vector3()).sub(v).length().toFixed(2)],
    };
  }
  if (TK.obj) out.obj = { name: TK.obj.name, pos: r3(TK.obj.pos), target: r3(TK.tgt), err: +TK.obj.pos.distanceTo(TK.tgt).toFixed(3) };
  for (const m of npcs) {
    const f = m.tkFlight;
    if (!f) continue;
    out.flights.push({ npc: npcs.indexOf(m), t: +f.t.toFixed(2), chain: f.chain, v0: f.v0, pred: f.pred, landed: f.landed,
      landErr: f.pred && f.landed ? +Math.hypot(f.pred.x - f.landed.x, f.pred.z - f.landed.z).toFixed(2) : null,
      maxY: +f.maxY.toFixed(2), fallH: +f.fallH.toFixed(2), peakDv: +f.peakDv.toFixed(2), dmg: f.dmg, hp0: f.hp0, hp: m.hp,
      otherDmg: f.hp0 != null ? Math.round(f.hp0 - m.hp - f.dmg) : null, impacts: f.impacts,
      // thrown & first impact resolved at vIn ≥ 8 m/s → its dmg must be in [40, 60] and the flight total ≤ 60
      dmgInBand: f.thrown && f.impacts.length ? (f.impacts[0].vIn >= TK_THROW_HIT_V
        ? f.impacts[0].dmg >= TK_THROW_DMG[0] && f.impacts[0].dmg <= TK_THROW_DMG[1] && f.dmg <= TK_DMG_FLIGHT_MAX : null) : null });
  }
  // reviewer self-check. handsRaised: phase hold, both hands ≥ 0.05 m above and ≥ 0.20 m in front of the shoulder, not occluded
  const e = out.eleven || {}, occ = (TK.cam && TK.cam.handsOccluded) || [null, null];
  const raised = ['L', 'R'].every(S => e['handAboveShoulder' + S] >= 0.05 && e['handForward' + S] >= 0.20);
  out.selfCheck = {
    handsRaised: TK.phase === 'hold' ? raised : null,
    handsVisible: TK.phase === 'hold' ? occ[0] === false && occ[1] === false : null,
    flightsDmgInBand: out.flights.length ? out.flights.every(fl => fl.dmgInBand !== false) : null,
    dmgFormula: tkDmgSelfTest().pass,
    // last NPC throw: COM at first contact within 1.5 m of the predicted COM (open-ground prediction)
    landErr: TK.landLog && TK.landLog.length ? TK.landLog[TK.landLog.length - 1].landErr : null,
    landErrOk: TK.landLog && TK.landLog.length ? TK.landLog[TK.landLog.length - 1].landErr <= 1.5 : null,
  };
  out.landLog = TK.landLog || [];
  return out;
}


// 物件飞行中：撞地 / 撞墙 / 撞树的特效；扫到站着的人就把人砸飞
const looseHooks = {
  impact(o, dv, vPrev) {
    const p = o.pos, gy = surfaceY(p.x, p.z);
    const nearGround = p.y - gy < o.half.y + 0.35;
    const camD = camera.position.distanceTo(p);
    dustPS.emit({ x: p.x, y: nearGround ? gy + 0.06 : p.y, z: p.z, spread: 0.8 + dv * 0.12, count: Math.min(30, 4 + dv * 1.6) | 0,
      color: 0x8f8474, colorJitter: 0.2, size: 0.14, sizeJitter: 0.7, life: 0.8, lifeJitter: 0.5, drag: 2.6, gravity: -0.35 });
    if (o.K.mat === 'metal' && dv > 6) sparkPS.emit({ x: p.x, y: p.y, z: p.z, spread: 2.5, count: Math.min(24, dv * 1.5) | 0, color: 0xffc070,
      colorJitter: 0.2, size: 0.03, sizeJitter: 0.5, life: 0.35, lifeJitter: 0.4, drag: 1.2, gravity: 9 });
    if (o.K.mat === 'wood' && dv > 9) spawnDebris(scene, p, UPV, 'wood', Math.min(10, dv * 0.5) | 0, { speed: dv * 0.25 });
    if (dv > 8 && !nearGround) {
      let tree = null;
      for (const t of treeSpots) if (Math.hypot(t.x - p.x, t.z - p.z) < (t.radius || 0.3) + o.radius + 0.2) { tree = t; break; }
      if (tree) { woodland.shake?.(tree.x, tree.z, vPrev.x, vPrev.z, Math.min(0.14, dv * 0.007)); leafFall(tree, Math.min(40, dv * 2) | 0);
        spawnDebris(scene, p, vPrev.clone().normalize().negate(), 'bark', Math.min(10, dv * 0.5) | 0, { speed: dv * 0.2 }); }
      else if (physReady && vPrev.lengthSq() > 1) {
        const d = vPrev.clone().normalize();
        const hit = physics.castStatic(p.x, p.y, p.z, d.x, d.y, d.z, o.radius + 0.8);
        if (hit && hit.ny < 0.6) {
          const P = new THREE.Vector3(hit.x, hit.y, hit.z), N = new THREE.Vector3(hit.nx, hit.ny, hit.nz);
          spawnDebris(scene, P, N, 'concrete', Math.min(16, dv * 0.9) | 0, { speed: dv * 0.25 });
          if (dv > 12) wallCrack(P, N, Math.min(0.6, 0.15 + dv * 0.02));
        }
      }
    }
    sfx.impact(camD, o.K.mat === 'metal');
    shake = Math.max(shake, Math.min(0.35, dv * 0.022) * THREE.MathUtils.clamp(1 - camD / 30, 0, 1));
  },
  sweep(o, sp) {
    const mass = o.mass || 80;
    for (const m of npcs) {
      if (m.rag || m.dead || m.gone || m.rising || o.hitList.has(m)) continue;
      // 这一帧物件扫过的线段（快的时候一帧能走 0.6 m 以上）离这个人最近的点
      const a = o.prevPos || o.pos, b = o.pos;
      const sx = b.x - a.x, sz = b.z - a.z, L2 = sx * sx + sz * sz;
      const u = L2 > 1e-6 ? THREE.MathUtils.clamp(((m.root.position.x - a.x) * sx + (m.root.position.z - a.z) * sz) / L2, 0, 1) : 1;
      const qx = a.x + sx * u, qy = a.y + (b.y - a.y) * u, qz = a.z + sz * u;
      const dx = m.root.position.x - qx, dz = m.root.position.z - qz;
      if (Math.hypot(dx, dz) > o.radius * 0.8 + 0.45) continue;
      const h = qy - m.root.position.y;
      if (h < -0.4 || h > 2.0) continue;
      o.hitList.add(m);
      if (!makeRagdollFor(m, 0.15)) continue;
      const share = THREE.MathUtils.clamp(mass / 120, 0.3, 0.9);
      m.hp -= Math.round(sp * mass / 45);
      m.ragState = 'flying'; m.hostile = true;
      m.relPos = m.rag.center(new THREE.Vector3());
      m.impactPeak = sp * (0.5 + share);
      const v = o.vel, hv = Math.hypot(v.x, v.z) || 1;
      m.rag.setVelocity({ x: v.x * share, y: Math.max(1.8, v.y * 0.4 + 1), z: v.z * share },
        { x: (v.z / hv) * 4, y: (Math.random() - 0.5) * 2, z: (-v.x / hv) * 4 });
      o.body.setLinvel({ x: v.x * (1 - share * 0.6), y: v.y, z: v.z * (1 - share * 0.6) }, true);
      if (sp > 8) bloodPS.emit({ x: o.pos.x, y: o.pos.y, z: o.pos.z, dir: _tk3.copy(v).normalize(), spread: 3, count: 26,
        color: 0x7d0c10, colorJitter: 0.35, size: 0.07, sizeJitter: 0.9, life: 0.7, lifeJitter: 0.5, drag: 1.6, gravity: 12 });
      sfx.impact(camera.position.distanceTo(o.pos), false);
      shake = Math.max(shake, 0.32);
      hitStop = Math.max(hitStop, 0.03);
      log(`${o.name}砸中了路人！`, 'warn');
    }
  },
};

// 物理步进之前：托举力、肌肉马达；Eleven 的姿态参数；飞行中的人的连环撞倒 / 撞击伤害
function updateTK(dt) {
  TK.t += dt;
  TK.frame++;
  if (TK.cool > 0) TK.cool -= dt;
  tkHookMotion();
  if ((TK.held || TK.obj || TK.phase === 'thrust') && (story.busy || cine || !actor || story.hero !== 'eleven')) exitTK();
  tkTrackEleven(dt);
  tkContacts();
  tkFlights(dt);
  tkOwnDamage();
  if (TK.held || TK.obj) tkHoldStep(dt);
  if (TK.phase === 'thrust') tkThrustStep(dt);
  tkPoseParams(dt);
  tkLiftStats(dt);
  // 十一空手时：一直标出“左键会举起谁 / 什么”
  const canTK = actor && story.hero === 'eleven' && !TK.held && !TK.obj && !state.void && !story.busy && !cine && !player.down;
  if (canTK) {
    const t = tkTarget();
    setTkGlow(t && t.npc || null);
    if (t && t.o) setTkMark(_tk1.copy(t.o.pos), t.o.radius + 0.25);
    else if (t && t.npc) setTkMark(t.npc.rag ? t.npc.rag.center(_tk1) : _tk1.copy(t.npc.root.position).setY(t.npc.root.position.y + 0.95), 0.75);
    else setTkMark(null);
  } else if (!TK.held && !TK.obj) { setTkGlow(null); setTkMark(null); }
  {
    if (TK.cand && !TK.held) paintEmissive(TK.cand, 0, 0, 0);
    const n = TK.held;
    if (n) {
      const k = 0.05 + 0.02 * Math.sin(TK.t * 9);
      paintEmissive(n, 0.01 * k, k, 0.3 * k);
    }
  }
}


function syncRagdolls(dt) {
  // 过场 / 自由镜头时玩家不走，有活动刚体就补上本帧的物理步进
  if (!physics.consumeStepped() && physReady && (debrisCount() || player.rag || npcs.some(hasNpcPhysicsBody) || (loose && loose.moving()))) {
    physics.stepWorld(dt);
    physics.consumeStepped();
  }
  updateDebris(scene, dt);
  if (loose) loose.update(dt, looseHooks);
  if (player.rag) {
    player.rag.sync();
    const imp = player.rag.impacts();
    if (imp && imp.dv > 4) {
      const p = imp.pos, gy = surfaceY(p.x, p.z);
      dustPS.emit({ x: p.x, y: gy + 0.05, z: p.z, spread: 1 + imp.dv * 0.12, count: Math.min(24, imp.dv * 2) | 0, color: 0x8f8474,
        colorJitter: 0.2, size: 0.14, sizeJitter: 0.7, life: 0.8, lifeJitter: 0.5, drag: 2.6, gravity: -0.35 });
      shake = Math.max(shake, Math.min(0.3, imp.dv * 0.03));
    }
  }
  for (const n of npcs) {
    const kb = n.combat?.knockback;
    if (kb) {
      const p = kb.body.translation(), v = kb.body.linvel();
      // CombatArena uses the actor's root.position as f.p (feet).
      n.combat.p.set(p.x, p.y - kb.feetOffset, p.z);
      if (Math.hypot(v.x, v.y, v.z) < 0.12 || gameTime >= kb.until) meleeArena.clearKnockback(n.combat);
    }
    if (!n.rag) continue;
    n.ragT = (n.ragT || 0) + dt;
    n.rag.sync();
    const imp = n.rag.impacts();
    const st = n.ragState;
    if (st !== 'held' && imp && imp.dv > 4.5 && !n.tkOwnDmg) ragImpact(n, imp);   // TK-owned bodies: damage from momentum impulses (tkResolveImpact)
    if (st === 'flying') {
      if (imp) n.impactPeak = Math.max(n.impactPeak || 0, imp.dv);
      const v = n.rag.linvel(_tk2);
      if (v.length() > 5.5) knockOthers(n, n.rag.center(_tk1), v);
      n.restT = n.rag.resting(0.35) ? (n.restT || 0) + dt : 0;
      if (n.restT > 0.45 || n.ragT > 9) settleThrown(n);
    } else if (st === 'down') {
      n.downT += dt;
      if (n.downT > 2.2 && n.rag.resting(0.6)) beginGetUp(n);
    } else if (st === 'dead') {
      n.deadT += dt;
      if (n.deadT > 9) {
        const f = Math.min(1, (n.deadT - 9) / 1.5);
        n.mesh.traverse?.(o => { if (o.material) { o.material.transparent = true; o.material.opacity = 1 - f; } });
        if (f >= 1) { n.rag.destroy(); n.rag = null; n.ragState = null; n.gone = true; n.root.visible = false; }
      }
    }
  }
  for (let i = bloodPools.length - 1; i >= 0; i--) {
    const b = bloodPools[i];
    b.t += dt;
    b.m.scale.setScalar(Math.max(0.05, b.size * (1 - Math.exp(-b.t * 0.7))));
  }
}

function ragImpact(n, imp) {
  const k = imp.dv;
  const flying = n.ragState === 'flying';
  const p = imp.pos;
  const gy = surfaceY(p.x, p.z);
  const nearGround = p.y - gy < 0.5;
  // 撞到树：树晃、掉叶子、崩树皮；撞到墙：崩墙渣、留裂纹
  if (k > 7 && !nearGround) {
    let tree = null;
    for (const t of treeSpots) if (Math.hypot(t.x - p.x, t.z - p.z) < (t.radius || 0.3) + 0.55) { tree = t; break; }
    const hit = !tree && physReady && imp.dir.lengthSq() > 1
      ? physics.castStatic(p.x, p.y, p.z, ...imp.dir.clone().normalize().toArray(), 0.8) : null;
    const N = hit ? new THREE.Vector3(hit.nx, hit.ny, hit.nz) : imp.dir.clone().normalize().negate();
    if (tree) {
      woodland.shake?.(tree.x, tree.z, imp.dir.x, imp.dir.z, Math.min(0.16, k * 0.008));
      leafFall(tree, Math.min(60, k * 3) | 0);
      spawnDebris(scene, p, N, 'bark', Math.min(14, k * 0.7) | 0, { speed: k * 0.25 });
    } else if (hit) {
      const P = new THREE.Vector3(hit.x, hit.y, hit.z);
      spawnDebris(scene, P, N, 'concrete', Math.min(22, k * 1.1) | 0, { speed: k * 0.3 });
      if (k > 11) wallCrack(P, N, Math.min(0.75, 0.2 + k * 0.025));
    }
  }
  dustPS.emit({ x: p.x, y: nearGround ? gy + 0.06 : p.y, z: p.z, spread: 1 + k * 0.16, count: Math.min(42, 5 + k * 2.2) | 0,
    color: 0x8f8474, colorJitter: 0.2, size: 0.15, sizeJitter: 0.7, life: 0.9, lifeJitter: 0.5, drag: 2.6, gravity: -0.35 });
  if (k > 9 && !n.dead) {
    const dir = _tk3.set(imp.dir.x, Math.abs(imp.dir.y) * 0.3 + 1, imp.dir.z).normalize();
    bloodPS.emit({ x: p.x, y: p.y + 0.08, z: p.z, dir, spread: 3.6, count: Math.min(70, (k - 7) * 6) | 0,
      color: 0x7d0c10, colorJitter: 0.35, size: 0.075, sizeJitter: 0.9, life: 0.8, lifeJitter: 0.6, drag: 1.5, gravity: 12 });
  }
  const dist = camera.position.distanceTo(p);
  shake = Math.max(shake, Math.min(0.55, k * 0.035) * THREE.MathUtils.clamp(1 - dist / 30, 0, 1));
  if (k > 13 && flying) hitStop = Math.max(hitStop, 0.035);
}

function settleThrown(n) {
  const c = n.rag.center(_tk1);
  const rel = n.relPos || c;
  const dist = Math.hypot(c.x - rel.x, c.z - rel.z);
  // 伤害 = 飞出去的距离（主要）+ 最狠那一下撞击（砸地 / 撞墙）
  const dmg = Math.round(dist * 3.2 + Math.max(0, (n.impactPeak || 0) - 9) * 2.6);
  const wasDead = n.dead;
  if (!wasDead) n.hp -= dmg;
  n.lastThrow = { dist: +dist.toFixed(2), dmg, peak: +(n.impactPeak || 0).toFixed(1), dead: wasDead || n.hp <= 0 };
  n.impactPeak = 0;
  if (wasDead || n.hp <= 0) {
    if (!wasDead) log(`飞出 ${dist.toFixed(1)} m · 伤害 ${dmg} · 摔死了`, 'warn');
    n.hp = 0; n.dead = true; n.hostile = false;
    n.ragState = 'dead'; n.deadT = 0;
    n.rag.setTone(0);
    if (!wasDead) bloodPool(c, 1.1 + Math.random() * 0.5);
  } else {
    log(`飞出 ${dist.toFixed(1)} m · 伤害 ${dmg} · 剩余体力 ${Math.max(0, Math.round(n.hp))}`, 'warn');
    n.ragState = 'down'; n.downT = 0; n.hostile = true;
    n.rag.setTone(0.06);
    if (dmg > 30) bloodPool(c, 0.5 + Math.random() * 0.3);
  }
}

// 飞出去的人撞到站着的路人：把他也撞飞（动量分一部分过去）
function knockOthers(n, c, v) {
  for (const m of npcs) {
    if (m === n || m.rag || m.dead || m.gone || m.rising) continue;
    const dx = m.root.position.x - c.x, dz = m.root.position.z - c.z;
    if (Math.hypot(dx, dz) > 0.7) continue;
    const h = c.y - m.root.position.y;
    if (h < 0 || h > 1.9) continue;
    if (!makeRagdollFor(m, 0.15)) continue;
    m.ragState = 'flying'; m.hostile = true;
    m.relPos = m.rag.center(new THREE.Vector3());
    m.impactPeak = v.length() * 0.8;
    const hv = Math.hypot(v.x, v.z) || 1;
    m.rag.setVelocity({ x: v.x * 0.55, y: Math.max(1.6, v.y * 0.4), z: v.z * 0.55 },
      { x: (v.z / hv) * 3, y: (Math.random() - 0.5) * 2, z: (-v.x / hv) * 3 });
    n.rag.scaleVelocity(0.6);
    bloodPS.emit({ x: c.x, y: c.y, z: c.z, dir: _tk3.copy(v).normalize(), spread: 3, count: 30,
      color: 0x7d0c10, colorJitter: 0.35, size: 0.07, sizeJitter: 0.9, life: 0.7, lifeJitter: 0.5, drag: 1.6, gravity: 12 });
    shake = Math.max(shake, 0.3);
    log('撞倒了另一个路人！', 'warn');
  }
}

// 摔倒后爬起来：布娃娃最后的姿态作为起点，1.25 秒内过渡回动捕待机
function beginGetUp(n) {
  const rag = n.rag;
  const order = ['pelvis', 'abdomen', 'chest', 'head', 'armL', 'foreL', 'armR', 'foreR', 'thighL', 'shinL', 'thighR', 'shinR'];
  const list = order.map(k => rag.parts[k].bone);
  rag.sync();
  const worlds = list.map(b => b.matrixWorld.clone());
  const pel = rag.pos('pelvis', new THREE.Vector3()), head = rag.pos('head', new THREE.Vector3());
  const yaw = Math.atan2(head.x - pel.x, head.z - pel.z);   // 朝头那边爬起来
  rag.destroy();
  n.rag = null; n.ragState = null;
  n.root.position.set(pel.x, surfaceY(pel.x, pel.z), pel.z);
  n.root.rotation.set(0, yaw, 0);
  n.root.updateMatrixWorld(true);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const q0 = [];
  let p0 = null;
  list.forEach((b, i) => {
    m.copy(b.parent.matrixWorld).invert().multiply(worlds[i]);
    const q = new THREE.Quaternion();
    m.decompose(p, q, s);
    b.quaternion.copy(q);
    if (i === 0) { b.position.copy(p); p0 = p.clone(); }
    b.updateMatrixWorld(true);
    q0.push(q);
  });
  n.rising = { t: 0, dur: 1.25, list, q0, p0 };
  n.vel.set(0, 0, 0); n.stagger = 0;
}
function applyRising(n, dt) {
  const r = n.rising;
  r.t += dt;
  const x = Math.min(1, r.t / r.dur), e = x * x * (3 - 2 * x);
  r.list.forEach((b, i) => b.quaternion.slerpQuaternions(r.q0[i], _rq.copy(b.quaternion), e));
  r.list[0].position.lerpVectors(r.p0, _rp.copy(r.list[0].position), e);
  if (x >= 1) n.rising = null;
}

// =========================================================================
//  GUNFIGHT — 测试：一个朝南希开枪的枪手（G 生成 / 移除）
//
//   枪手：保持 6–22 m 距离，举枪（aim_pistol 动捕，上半身叠在走路上）、
//   瞄准 0.55 秒后点射 2–4 发，12 发一个弹匣，打空换弹 2.2 秒。精度随南希的
//   移动速度、距离变化：站着不动很容易被打中，跑起来就难多了。
//   每一枪：枪口火光 + 点光源照亮周围、枪口烟、抛壳（黄铜刚体，落地叮当响）、
//   曳光、套筒后坐；枪声按声速延迟（远处先看到火光后听到）。
//   子弹是逐段射线：先测南希身上 11 段胶囊（头 / 躯干 / 上臂 / 前臂 / 大腿 /
//   小腿），再测路人、树干网格、墙和地面，取最近的。
//   打中南希：按部位扣血（头 55 / 躯干 22 / 腿 13 / 手臂 11），入口血雾、出口
//   喷血，身后的墙 / 地上溅血；身体按中弹部位和方向抽一下，腿中弹会瘸；屏幕
//   红闪 + 指向枪手的受击方向提示；血少时屏幕边缘发红。血打空 → 南希变成
//   布娃娃倒地，枪手停火，按 H 复活。
//   打中墙 / 地 / 树：火星、墙渣 / 土块 / 树皮、弹孔贴花、偶尔跳弹声。
//   子弹从镜头边上飞过会有“啪”的破空声。
// =========================================================================
const gunLog = [];
const _g1 = new THREE.Vector3(), _g2 = new THREE.Vector3(), _g3 = new THREE.Vector3();
const _gm = new THREE.Matrix4(), _gq = new THREE.Quaternion();

function toggleGunman() {
  const existing = npcs.filter(n => n.isGunman);
  if (existing.length) {
    for (const n of existing) removeNPC(n);
    log('测试：枪手已移除');
    return null;
  }
  return spawnGunman(16);
}
function removeNPC(n) {
  meleeArena.remove(n.combat);
  if (TK.held === n) TK.held = null;
  if (TK.cand === n) TK.cand = null;
  if (n.rag) { n.rag.destroy(); n.rag = null; }
  if (n.gun) { scene.remove(n.gun.mesh); n.gun = null; }
  scene.remove(n.root);
  if (n.motion) n.motion.mixer.stopAllAction();
  npcs.splice(npcs.indexOf(n), 1);
}
function spawnGunman(d = 16, side = 0) {
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
  const open = findOpenGround(state.pos.x + fx * d + Math.cos(state.yaw) * side, state.pos.z + fz * d - Math.sin(state.yaw) * side);
  const n = new NPC(open.x, open.z);
  n.root.rotation.y = Math.atan2(state.pos.x - open.x, state.pos.z - open.z);
  n.isGunman = true;
  n.hostile = true;
  n.wanderT = 1e9;
  const mesh = makePistol();
  scene.add(mesh);
  const hand = (n.bones.forearmR && n.bones.forearmR.children.find(c => c.isBone)) || n.bones.forearmR;
  n.gun = { mesh, hand, cd: 0.9, aimT: 0, ammo: 12, burst: 3, reloading: 0, kick: 0, aiming: false,
    los: true, losT: 0, first: true, shots: 0, hits: 0 };
  npcs.push(n);
  meleeArena.add(n, { ai: false, faction: 'gunman' });
  log(`测试：枪手出现在前方 ${d} m — 他会朝你开枪（再按 G 移除，H 治疗 / 复活）`, 'warn');
  return n;
}

// 枪从手里掉下去：变成刚体，带着手的速度飞出去
function dropGun(n) {
  const g = n.gun;
  if (!g) return;
  n.gun = null;
  if (n.motion) n.motion.setOverlay(null);
  const v = n.vel || _g1.set(0, 0, 0);
  spawnProp(scene, g.mesh, g.mesh.userData.halfExtents,
    { x: v.x * 0.5 + (Math.random() - 0.5) * 2, y: 1.5 + Math.random(), z: v.z * 0.5 + (Math.random() - 0.5) * 2 },
    { x: (Math.random() - 0.5) * 12, y: (Math.random() - 0.5) * 12, z: (Math.random() - 0.5) * 12 }, 1400, 60);
}

function nancyAimPoint(out) {
  if (actor && actor.bones.chest && !player.rag) return actor.bones.chest.getWorldPosition(out);
  return out.set(state.pos.x, state.pos.y + 1.2, state.pos.z);
}

function gunmanThink(n, dt, dx, dz, dist) {
  const G = n.gun;
  G.cd -= dt;
  G.kick = Math.max(0, G.kick - dt * 9);
  // 刚复活的 2.5 秒枪手不开火（不然一站起来又被打倒）
  const alive = !player.down && !(player.invulnT > 0) && actor && !cine && !story.busy;
  // 视线：每 0.25 s 用物理射线查一次，中间隔着墙 / 树就不开枪
  G.losT -= dt;
  if (G.losT <= 0 && alive) {
    G.losT = 0.25;
    const h = n.root.position;
    const t = nancyAimPoint(_g1);
    const o = _g2.set(h.x, h.y + 1.45, h.z);
    const dir = _g3.copy(t).sub(o);
    const L = dir.length();
    dir.normalize();
    const hit = physics.castStatic(o.x, o.y, o.z, dir.x, dir.y, dir.z, L);
    G.los = !hit || hit.toi > L - 0.4;
  }
  const canSee = alive && G.los && dist < 40;
  let wx = 0, wz = 0;
  if (!alive) { /* 人倒了，停火、站着 */ }
  else if (!canSee || dist > 22) { wx = dx / dist; wz = dz / dist; }     // 走过去
  else if (dist < 6) { wx = -dx / dist * 0.7; wz = -dz / dist * 0.7; }   // 太近了往后退
  if (G.reloading > 0) {
    G.reloading -= dt;
    if (G.reloading <= 0) { G.ammo = 12; G.aimT = 0; }
  }
  G.aiming = canSee && dist <= 24 && G.reloading <= 0;
  G.aimT = G.aiming ? G.aimT + dt : 0;
  if (n.motion) n.motion.setOverlay(G.aiming ? 'aim_pistol' : null);
  // 身体正对着人才开枪
  let dy = Math.atan2(dx, dz) - n.root.rotation.y;
  while (dy > Math.PI) dy -= Math.PI * 2;
  while (dy < -Math.PI) dy += Math.PI * 2;
  if (G.aiming && G.aimT > 0.55 && G.cd <= 0 && Math.abs(dy) < 0.2 && (!n.motion || n.motion.overlayWeight > 0.8)) {
    fireShot(n, dist);
    G.ammo--; G.burst--;
    if (G.burst <= 0) { G.burst = 2 + (Math.random() * 3 | 0); G.cd = 0.9 + Math.random() * 0.9; }
    else G.cd = 0.26 + Math.random() * 0.22;
    if (G.ammo <= 0) {
      G.reloading = 2.2;
      sfx.reload(camera.position.distanceTo(n.root.position));
      log('枪手在换弹匣 — 现在冲上去！');
    }
  }
  return { x: wx, z: wz };
}

// 动画之后：枪放到右手里，枪口指向南希（举枪时），否则顺着前臂垂着
function updateGunPose(n, dt) {
  const G = n.gun;
  if (!G || !G.hand) return;
  n.root.updateMatrixWorld(true);
  const hp = G.hand.getWorldPosition(_g1);
  const fp = n.bones.forearmR.getWorldPosition(_g2);
  const handDir = _g3.copy(hp).sub(fp).normalize();
  const aw = n.motion ? n.motion.overlayWeight : (G.aiming ? 1 : 0);
  const fwd = new THREE.Vector3();
  if (aw > 0.01) {
    const t = nancyAimPoint(new THREE.Vector3());
    fwd.copy(t).sub(hp).normalize().lerp(handDir, 1 - aw).normalize();
  } else fwd.copy(handDir);
  // 后坐：枪口往上跳，然后回落
  if (G.kick > 0) { fwd.y += G.kick * 0.6; fwd.normalize(); }
  const up = new THREE.Vector3(0, 1, 0);
  if (Math.abs(fwd.y) > 0.95) up.set(0, 0, 1);
  const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
  up.crossVectors(fwd, right).normalize();
  _gm.makeBasis(right, up, fwd);
  G.mesh.quaternion.setFromRotationMatrix(_gm);
  G.mesh.position.copy(hp).addScaledVector(handDir, 0.07).addScaledVector(up, -0.01);
  G.mesh.updateMatrixWorld(true);
}

// 射线 vs 胶囊（线段 a-b，半径 r），返回射线上的进入距离或 null
function rayCapsule(o, d, a, b, r, maxT) {
  const vx = b.x - a.x, vy = b.y - a.y, vz = b.z - a.z;
  const wx = o.x - a.x, wy = o.y - a.y, wz = o.z - a.z;
  const B = d.x * vx + d.y * vy + d.z * vz, C = vx * vx + vy * vy + vz * vz;
  const D = d.x * wx + d.y * wy + d.z * wz, E = vx * wx + vy * wy + vz * wz;
  const den = C - B * B;
  let tc = den > 1e-9 ? (E - B * D) / den : 0;
  tc = C > 1e-9 ? Math.min(1, Math.max(0, tc)) : 0;
  const sc = Math.max(0, tc * B - D);
  if (sc > maxT) return null;
  const px = o.x + d.x * sc - (a.x + vx * tc), py = o.y + d.y * sc - (a.y + vy * tc), pz = o.z + d.z * sc - (a.z + vz * tc);
  const dist2 = px * px + py * py + pz * pz;
  if (dist2 > r * r) return null;
  return Math.max(0, sc - Math.sqrt(r * r - dist2));
}

// 南希身上的命中区（每发子弹现算，跟着当帧动画走）
function nancyHitZones() {
  const B = actor.bones;
  const W = k => B[k] ? B[k].getWorldPosition(new THREE.Vector3()) : null;
  const child = k => { const c = B[k] && B[k].children.find(x => x.isBone); return c ? c.getWorldPosition(new THREE.Vector3()) : null; };
  const head = W('head'), neck = W('neck') || W('chest');
  const top = head.clone().add(head.clone().sub(neck).normalize().multiplyScalar(0.17));
  const Z = [
    ['head', head, top, 0.105],
    ['torso', W('hips'), neck, 0.165],
  ];
  for (const S of ['L', 'R']) {
    const arm = W('arm' + S), fore = W('forearm' + S), hand = child('forearm' + S) || fore;
    const thigh = W('thigh' + S), shin = W('shin' + S), foot = W('foot' + S) || shin;
    Z.push(['arm', arm, fore, 0.055, S], ['arm', fore, hand, 0.045, S], ['leg', thigh, shin, 0.085, S], ['leg', shin, foot, 0.062, S]);
  }
  return Z.filter(z => z[1] && z[2]);
}

// 一发子弹：返回最近的命中
function traceBullet(o, d, maxT, shooter) {
  let best = { t: maxT, type: 'none' };
  // 1) 静态世界（Rapier）：树的碰撞盒比树干粗，打到盒子时再精确测一次树干网格，没打到就穿过去继续
  let from = o.clone(), left = maxT, travelled = 0;
  for (let k = 0; k < 4 && left > 0.05; k++) {
    const h = physics.castStatic(from.x, from.y, from.z, d.x, d.y, d.z, left);
    if (!h) break;
    let tree = null;
    for (const t of treeSpots) if (Math.hypot(t.x - h.x, t.z - h.z) < (t.radius || 0.3) + 0.25 && h.y < (t.y || 0) + 3.2) { tree = t; break; }
    if (tree) {
      const tr = trunkRay(from.x, from.y, from.z, d, h.toi + 1.2, false);
      if (tr) {
        const t = travelled + tr.dist;
        if (t < best.t) best = { t, type: 'tree', normal: tr.normal, tree };
        break;
      }
      // 擦着树过去了：从盒子另一边接着测
      const skip = h.toi + 2 * ((tree.radius || 0.3) + 0.1);
      from.addScaledVector(d, skip); travelled += skip; left -= skip;
      continue;
    }
    const t = travelled + h.toi;
    if (t < best.t) best = { t, type: h.ny > 0.6 ? 'ground' : 'wall', normal: new THREE.Vector3(h.nx, h.ny, h.nz) };
    break;
  }
  // 2) 南希
  if (actor && !player.rag) {
    for (const [part, a, b, r, side] of nancyHitZones()) {
      const t = rayCapsule(o, d, a, b, r, best.t);
      if (t != null && t < best.t) best = { t, type: 'player', part, side };
    }
  }
  // 3) 其他路人（站着的）
  for (const n of npcs) {
    if (n === shooter || n.gone || n.rag || n.dead) continue;
    const p = n.root.position;
    const t = rayCapsule(o, d, _g1.set(p.x, p.y + 0.2, p.z), _g2.set(p.x, p.y + 1.5, p.z), 0.21, best.t);
    if (t != null && t < best.t) best = { t, type: 'npc', npc: n };
  }
  best.point = o.clone().addScaledVector(d, best.t);
  return best;
}

function gaussian() { let u = 0; while (u === 0) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); }
function camPan(p) {
  const rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
  const dx = p.x - camera.position.x, dz = p.z - camera.position.z;
  const L = Math.hypot(dx, dz) || 1;
  return (dx * rx + dz * rz) / L * 0.8;
}

function fireShot(n, dist) {
  const G = n.gun;
  const muzzle = G.mesh.userData.muzzle.getWorldPosition(new THREE.Vector3());
  const target = nancyAimPoint(new THREE.Vector3());
  // 精度（弧度标准差）：基础 0.55°，南希跑起来 +1.7°，第一枪 +0.8°，远了略差
  const mv = Math.hypot(state.vel.x, state.vel.z) / RUN;
  const sigma = 0.0096 + 0.03 * mv + (G.first ? 0.014 : 0) + 0.0025 * dist / 10;
  const dir = target.sub(muzzle).normalize();
  const r = new THREE.Vector3().crossVectors(dir, UPV).normalize();
  const u = new THREE.Vector3().crossVectors(r, dir).normalize();
  dir.addScaledVector(r, gaussian() * sigma).addScaledVector(u, gaussian() * sigma * 0.8).normalize();
  const hit = traceBullet(muzzle, dir, 150, n);
  G.first = false; G.shots++; G.kick = 0.38;

  // ---- 枪口
  muzzleFlash(muzzle, dir);
  dustPS.emit({ x: muzzle.x, y: muzzle.y, z: muzzle.z, dir, spread: 0.5, count: 7, color: 0xb9b6ae, colorJitter: 0.1,
    size: 0.09, sizeJitter: 0.5, life: 1.3, lifeJitter: 0.4, drag: 2.6, gravity: -0.35 });
  sparkPS.emit({ x: muzzle.x, y: muzzle.y, z: muzzle.z, dir, spread: 1.2, count: 5, color: 0xffb35a, colorJitter: 0.2,
    size: 0.025, sizeJitter: 0.5, life: 0.08, lifeJitter: 0.4, drag: 4, gravity: 0 });
  // 抛壳：从枪的右侧抛壳窗往右上方甩出去
  const port = G.mesh.userData.port.getWorldPosition(new THREE.Vector3());
  const gr = new THREE.Vector3(1, 0, 0).applyQuaternion(G.mesh.quaternion);
  spawnDebris(scene, port, gr, 'brass', 1, { speed: 2.4, vel: new THREE.Vector3(0, 1.4, 0).addScaledVector(dir, -0.4), spin: 70 });
  const camD = camera.position.distanceTo(muzzle);
  sfx.gunshot(camD, camPan(muzzle));
  sfx.casing(camD);
  tracer(muzzle, hit.point);

  // 子弹从镜头旁边飞过：破空声
  if (hit.type !== 'player') {
    const c = camera.position;
    const tc = Math.max(0, Math.min(hit.t, _g1.copy(c).sub(muzzle).dot(dir)));
    const near = _g2.copy(muzzle).addScaledVector(dir, tc).distanceTo(c);
    if (near < 1.8 && tc < hit.t - 0.5) sfx.crack(camPan(hit.point));
  }

  const rec = { t: +gameTime.toFixed(2), d: +dist.toFixed(1), type: hit.type, part: hit.part || null, dmg: 0 };
  impactAt(hit, dir, rec);
  gunLog.push(rec);
  if (gunLog.length > 200) gunLog.shift();
}

function impactAt(hit, dir, rec) {
  const P = hit.point, N = hit.normal;
  const camD = camera.position.distanceTo(P);
  if (hit.type === 'player') { bulletHitsNancy(hit, dir, rec); return; }
  if (hit.type === 'npc') {
    hit.npc.hurt(P, dir, 38 + Math.random() * 10);
    bloodSplatBehind(P, dir);
    sfx.flesh(camD);
    return;
  }
  if (hit.type === 'none') return;
  if (hit.type === 'ground') {
    dustPS.emit({ x: P.x, y: P.y + 0.02, z: P.z, dir: _g1.set(-dir.x * 0.4, 1, -dir.z * 0.4).normalize(), spread: 1.6, count: 14,
      color: 0x6b5a44, colorJitter: 0.2, size: 0.07, sizeJitter: 0.6, life: 0.7, lifeJitter: 0.4, drag: 2.2, gravity: 7 });
    dustPS.emit({ x: P.x, y: P.y + 0.05, z: P.z, spread: 0.6, count: 5, color: 0x8b7c66, size: 0.16, sizeJitter: 0.5,
      life: 1.1, drag: 3, gravity: -0.3 });
    spawnDebris(scene, P, N, 'dirt', 3, { speed: 2.6 });
    decal('dirt', P, N, 0.16);
    sfx.impact(camD, false);
  } else {
    sparkPS.emit({ x: P.x, y: P.y, z: P.z, dir: N, spread: 3.2, count: 14, color: 0xffd08a, colorJitter: 0.2,
      size: 0.03, sizeJitter: 0.6, life: 0.16, lifeJitter: 0.5, drag: 3, gravity: 6 });
    const tree = hit.type === 'tree';
    dustPS.emit({ x: P.x, y: P.y, z: P.z, dir: N, spread: 1.2, count: 9, color: tree ? 0x6b5a44 : 0xa39d92, colorJitter: 0.15,
      size: 0.1, sizeJitter: 0.6, life: 0.9, lifeJitter: 0.4, drag: 2.8, gravity: 0.4 });
    spawnDebris(scene, P, N, tree ? 'bark' : 'concrete', 2 + (Math.random() * 2 | 0), { speed: 3, scale: 0.45 });
    decal('hole', P, N, tree ? 0.07 : 0.1);
    if (tree) woodland.shake?.(hit.tree.x, hit.tree.z, dir.x, dir.z, 0.006);
    sfx.impact(camD, !tree);
    if (!tree && Math.random() < 0.3) sfx.ricochet(camD);
  }
}

// 子弹穿过身体后血溅到身后的墙 / 地上
function bloodSplatBehind(P, dir) {
  const h = physics.castStatic(P.x, P.y, P.z, dir.x, dir.y, dir.z, 3.5);
  if (h && h.ny < 0.6) decal('blood', new THREE.Vector3(h.x, h.y, h.z), new THREE.Vector3(h.nx, h.ny, h.nz), 0.55 + Math.random() * 0.45, dir);
  const k = 0.5 + Math.random() * 0.9;
  const gx = P.x + dir.x * k, gz = P.z + dir.z * k;
  decal('blood', new THREE.Vector3(gx, surfaceY(gx, gz), gz), UPV, 0.32 + Math.random() * 0.3, dir);
}

const PART_NAME = { head: '头部', torso: '躯干', arm: '手臂', leg: '腿' };
const PART_DMG = { head: 55, torso: 22, arm: 11, leg: 13 };
function bulletHitsNancy(hit, dir, rec) {
  const P = hit.point;
  const dmg = Math.round(PART_DMG[hit.part] * (0.85 + Math.random() * 0.3));
  rec.dmg = dmg;
  player.hp = Math.max(0, player.hp - dmg);
  player.hurtT = 1;
  updateHpBar();
  // 入口：朝枪手方向的一小团血雾；出口：顺着子弹方向喷出去
  bloodPS.emit({ x: P.x, y: P.y, z: P.z, dir: _g1.copy(dir).negate(), spread: 2.2, count: 16, color: 0x9a1418, colorJitter: 0.3,
    size: 0.045, sizeJitter: 0.7, life: 0.35, lifeJitter: 0.5, drag: 3.5, gravity: 5 });
  // 细血雾：一团很快散开的暗红雾气（真实中弹最显眼的就是这一下“噗”）
  bloodPS.emit({ x: P.x + dir.x * 0.08, y: P.y, z: P.z + dir.z * 0.08, dir, spread: 1.4, count: 14, color: 0x5e0709, colorJitter: 0.2,
    size: 0.16, sizeJitter: 0.6, life: 0.28, lifeJitter: 0.4, drag: 7, gravity: 0.6 });
  bloodPS.emit({ x: P.x + dir.x * 0.1, y: P.y, z: P.z + dir.z * 0.1, dir, spread: 3.6, count: hit.part === 'head' ? 70 : 42,
    color: 0x6e0a0d, colorJitter: 0.35, size: 0.04, sizeJitter: 0.9, life: 0.9, lifeJitter: 0.6, drag: 1.4, gravity: 12 });
  bloodSplatBehind(P, dir);
  // 身体被打得一抽：按部位、按子弹从左还是从右来
  const rx = Math.cos(actor.root.rotation.y), rz = -Math.sin(actor.root.rotation.y);   // 角色的右边（世界）
  actor.hitReact = { t: 0, part: hit.part, side: Math.sign(dir.x * rx + dir.z * rz) || 1, limb: hit.side };
  if (hit.part === 'leg') player.limp = Math.min(1, (player.limp || 0) + 0.6);
  shake = Math.max(shake, hit.part === 'head' ? 0.6 : 0.36);
  hitStop = Math.max(hitStop, 0.04);
  flashScreen(hit.part === 'head' ? 0.75 : 0.5);
  damageIndicator(_g2.copy(P).addScaledVector(dir, -10));
  sfx.flesh(camera.position.distanceTo(P) * 0.5);
  if (TK.held || TK.obj) { exitTK(); log('中弹打断了念力', 'warn'); }
  log(`中弹：${PART_NAME[hit.part]} -${dmg}（剩余 ${Math.round(player.hp)}）`, 'err');
  if (player.hp <= 0) playerDown(dir, hit.part);
}

// 受击方向提示：屏幕中央一圈，红色弧段指向开枪的方向
function damageIndicator(from) {
  const el = document.createElement('div');
  const dx = from.x - state.pos.x, dz = from.z - state.pos.z;
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw), rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
  const ang = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
  el.style.cssText = 'position:fixed;left:50%;top:50%;width:300px;height:300px;margin:-150px 0 0 -150px;border-radius:50%;'
    + 'pointer-events:none;z-index:27;border:7px solid transparent;border-top-color:rgba(230,30,24,.85);'
    + `filter:drop-shadow(0 0 6px rgba(255,0,0,.7));transform:rotate(${ang}rad);transition:opacity 1.3s ease-in;opacity:1`;
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => { el.style.opacity = '0'; }));
  setTimeout(() => el.remove(), 1500);
}

// 血少时屏幕边缘发红、心跳一样一下一下
let lowHpEl = null, downEl = null;
function updateGunfight(dt) {
  if (!lowHpEl) {
    lowHpEl = document.createElement('div');
    lowHpEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:23;opacity:0;'
      + 'background:radial-gradient(ellipse at center, rgba(90,0,0,0) 45%, rgba(110,0,0,.55) 80%, rgba(60,0,0,.9) 100%)';
    document.body.appendChild(lowHpEl);
  }
  const hp = player.hp / player.maxHp;
  const beat = Math.pow(Math.max(0, Math.sin(gameTime * (hp < 0.3 ? 7 : 5))), 6);
  lowHpEl.style.opacity = hp < 0.6 && !player.down ? String((0.6 - hp) / 0.6 * (0.65 + 0.35 * beat)) : '0';
  if (player.limp > 0) player.limp = Math.max(0, player.limp - dt * 0.06);
  if (player.invulnT > 0) player.invulnT -= dt;
  if (actor && actor.hitReact) { actor.hitReact.t += dt; if (actor.hitReact.t > 1.1) actor.hitReact = null; }
}

// 南希被打倒：全身变布娃娃，顺着最后一枪的方向倒下
function playerDown(dir, part) {
  player.down = true;
  player.hp = 0;
  exitTK();
  closeActionMenu();
  if (state.fp) { state.fpBeforeDown = true; toggleView(); }
  if (actor.motion) actor.motion.setOverlay(null);
  actor.bones.head && actor.bones.head.scale.setScalar(1);
  actor.root.rotation.x = 0;
  actor.root.updateMatrixWorld(true);
  const rag = createRagdoll(actor.root, actor.bones, { tone: part === 'head' ? 0 : 0.08 });
  if (rag) {
    player.rag = rag;
    actor.root.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    const k = part === 'head' ? 2.2 : 1.4;
    rag.setVelocity({ x: dir.x * k, y: 0.2, z: dir.z * k }, { x: dir.z * 2.4, y: (Math.random() - 0.5), z: -dir.x * 2.4 });
  }
  state.vel.set(0, 0, 0);
  if (!downEl) {
    downEl = document.createElement('div');
    downEl.style.cssText = 'position:fixed;left:50%;top:38%;transform:translateX(-50%);z-index:28;pointer-events:none;'
      + 'font:700 26px/1.5 system-ui,sans-serif;letter-spacing:8px;color:#e9d6d2;text-align:center;'
      + 'text-shadow:0 2px 12px #000;opacity:0;transition:opacity 1.2s 0.8s';
    document.body.appendChild(downEl);
  }
  downEl.innerHTML = [...HEROES[story.hero].name].join(' ') + ' 倒 下 了<br><span style="font-weight:400;font-size:13px;letter-spacing:2px;color:#c9b3ae">按 H 复活</span>';
  downEl.style.opacity = '1';
  canvas.style.transition = 'filter 1.6s';
  canvas.style.filter = 'grayscale(.75) contrast(1.1) brightness(.85)';
  log((part === 'head' ? '头部中弹 — ' : '') + HEROES[story.hero].name + '倒下了（H 复活）', 'err');
}

function revivePlayer() {
  const c = player.rag ? player.rag.pos('pelvis', new THREE.Vector3()) : state.pos.clone();
  if (player.rag) { player.rag.destroy(); player.rag = null; }
  player.down = false;
  player.hp = player.maxHp; player.hand = 0; player.limp = 0;
  player.invulnT = 2.5;
  const open = findOpenGround(c.x, c.z);
  state.pos.set(open.x, surfaceY(open.x, open.z), open.z);
  state.vel.set(0, 0, 0);
  if (physReady) physics.setPlayerPosition(open.x, state.pos.y, open.z);
  if (actor) {
    meleeArena.remove(actor.combat);
    scene.remove(actor.root);
    actor = null;
  }
  buildActor(story.hero);
  state.camPivot = null;
  if (state.fpBeforeDown) { state.fpBeforeDown = false; toggleView(); }
  if (downEl) downEl.style.opacity = '0';
  canvas.style.transition = 'filter .35s';
  canvas.style.filter = '';
  updateHpBar(); updateHandHud();
  log('复活 — 体力已恢复');
}

// 地上的血泊：不规则的暗红色贴花，几秒内慢慢洇开
const bloodPools = [];
let bloodTex = null;
function bloodPool(p, size) {
  if (!bloodTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 70;
      const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, rr = 22 + Math.random() * 46;
      const gr = g.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, 'rgba(70,4,6,0.95)');
      gr.addColorStop(0.7, 'rgba(84,6,8,0.85)');
      gr.addColorStop(1, 'rgba(84,6,8,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
    }
    bloodTex = new THREE.CanvasTexture(c);
    bloodTex.colorSpace = THREE.SRGBColorSpace;
  }
  const mat = new THREE.MeshStandardMaterial({ map: bloodTex, transparent: true, depthWrite: false, roughness: 0.18,
    metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  m.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
  m.position.set(p.x, surfaceY(p.x, p.z) + 0.03, p.z);
  m.scale.setScalar(0.05);
  m.receiveShadow = true;
  scene.add(m);
  bloodPools.push({ m, t: 0, size });
  while (bloodPools.length > 14) {
    const old = bloodPools.shift();
    scene.remove(old.m); old.m.geometry.dispose(); old.m.material.dispose();
  }
}

// =========================================================================
//  PLAYER
// =========================================================================
// A point is blocked when a building, tree trunk or solid prop covers it.
// Placing the Rapier capsule on a blocked point embeds it in the collider:
// the character controller can never push it out on its own (it only
// resolves penetration while the player moves), so the player sits frozen
// inside the building and the camera boom pulls in overhead. Spiral out
// to the nearest open ground first. Shared by spawnPlayer and switchHero:
// Nancy's home (-40,-60) sits inside a 13.6 m building, and switching to
// her used to drop the player straight into it.
function findOpenGround(x, z) {
  const ox = x, oz = z;
  const blocked = (bx, bz) => {
    if (collides(bx, bz)) return true;
    for (const t of treeSpots) if (Math.abs(bx - t.x) < 0.8 && Math.abs(bz - t.z) < 0.8) return true;
    for (const p of propBoxes) if (bx > p.minX - 0.5 && bx < p.maxX + 0.5 && bz > p.minZ - 0.5 && bz < p.maxZ + 0.5) return true;
    return false;
  };
  for (let k = 0; k < 60 && blocked(x, z); k++) {
    const a = k * 2.399963, r = 1 + k * 0.9;
    x = ox + Math.cos(a) * r;
    z = oz + Math.sin(a) * r;
  }
  return { x, z };
}

function spawnPlayer(data) {
  // Start on the map's own Start object (WorldMap1A), else the map centre.
  const s = (data.starts && data.starts[0]) || null;
  const sx = s ? s.mx : WORLD.worldW / 2;
  const sz = s ? s.my : WORLD.worldD / 2;
  state.pos.set(toSceneX(sx), 0, toSceneZ(sz));
  const ox = state.pos.x, oz = state.pos.z;
  const open = findOpenGround(ox, oz);
  state.pos.x = open.x; state.pos.z = open.z;
  if (state.pos.x !== ox || state.pos.z !== oz) log(`出生点被建筑压住，已挪到空地 (${state.pos.x.toFixed(1)}, ${state.pos.z.toFixed(1)})`);
  state.pos.y = surfaceY(state.pos.x, state.pos.z);
  state.yaw = Math.PI;

  const dist = 5.4;
  camera.position.set(
    state.pos.x + Math.sin(state.yaw) * Math.cos(state.pitch) * dist,
    state.pos.y + EYE + 0.55 + Math.sin(-state.pitch) * dist * 0.85,
    state.pos.z + Math.cos(state.yaw) * Math.cos(state.pitch) * dist
  );
  camera.lookAt(state.pos.x, state.pos.y + 1.35, state.pos.z);
  log('出生点：WorldMap1A Start');
}

const tmpF = new THREE.Vector3();
const tmpR = new THREE.Vector3();

const camGoal = new THREE.Vector3();
const lookGoal = new THREE.Vector3();
const camPivotGoal = new THREE.Vector3();
const camEuler = new THREE.Euler(0, 0, 0, 'YXZ');

// 第一人称近处裁切：只装在玩家自己的材质上。保留材质原有的 onBeforeCompile
// （南希衣服的风动就是靠它），并且区分着色器缓存键，免得和没裁切的材质共用程序。
const FP_CLIP = { uFpCam: { value: new THREE.Vector3() }, uFpR: { value: 0.3 }, uFpDrop: { value: 0.34 }, uFpOn: { value: 0 } };
// 眼睛位置：headMix 是水平位置在 胯部(0) 和 头骨(1) 之间取多少，fwd 再往前推多少；
// 裁切是一个“帽子”：镜头周围半径 clipR、往下 clipDrop 以内的自身网格（脖子、肩膀顶、
// 上胸、头发）不画，低头看到的是肚子、手、腿和脚。都按身高缩放。
// lean：第一人称时身体绕脚往后仰多少弧度，好让低头能看到脚。原来 0.21 是在抵消
// 动捕自带的前倾（头比脚靠前 25–30 cm）；体态校正后只剩 15–20 cm，跟着减到 0.15
const FP_TUNE = { headMix: 1, fwd: 0.2, up: 0.075, clipR: 0.3, clipDrop: 0.34, lean: 0.15 };
function installFpClip(mat) {
  if (mat.userData.fpClip) return;
  mat.userData.fpClip = true;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = function (shader, renderer) {
    if (prev) prev.call(this, shader, renderer);
    Object.assign(shader.uniforms, FP_CLIP);
    shader.vertexShader = 'varying vec3 vFpWP;\n' + shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n  vFpWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = 'varying vec3 vFpWP;\nuniform vec3 uFpCam;\nuniform float uFpR;\nuniform float uFpDrop;\nuniform float uFpOn;\n'
      + shader.fragmentShader.replace('void main() {',
        'void main() {\n  if (uFpOn > 0.5 && uFpCam.y - vFpWP.y < uFpDrop && distance(vFpWP.xz, uFpCam.xz) < uFpR) discard;');
  };
  mat.customProgramCacheKey = () => prevKey + '|fpclip';
  mat.needsUpdate = true;
}

// V：第一 / 第三人称切换
function toggleView() {
  state.fp = !state.fp;
  camera.fov = state.fp ? FP_FOV : TP_FOV;
  camera.near = state.fp ? FP_NEAR : TP_NEAR;
  camera.updateProjectionMatrix();
  const [lo, hi] = state.fp ? PITCH_FP : PITCH_TP;
  state.pitch = Math.max(lo, Math.min(hi, state.pitch));
  state.camPivot = null;
  state.fpY = null;
  log(state.fp ? '第一人称 — 低头能看到自己 · G 或 Ctrl 切回第三人称' : '第三人称');
}

// 第一人称：镜头放在眼睛位置，头部网格缩没，离镜头 20 cm 以内的自身网格裁掉，
// 低头能看到自己的胸口、腿和脚。高度取头骨（跟着当帧动画走）；水平位置取
// 头骨前方和胯部前方的中点：这些扫描/绑骨的头在待机里本身前探 15–30 cm，
// 完全贴着头骨放，低头时脚会落到镜头后面。在动画更新之后调用。
const _fpV = new THREE.Vector3(), _fpH = new THREE.Vector3();
function updateFpCam(dt) {
  if (!actor || !actor.bones.head) return;
  const h = actor.bones.head.getWorldPosition(_fpV);
  const hip = (actor.bones.hips || actor.bones.head).getWorldPosition(_fpH);
  const s = (actor.headH || 1.4) / 1.4;
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
  const y = h.y + FP_TUNE.up * s;
  // 竖直方向轻微平滑，走路时的头部起伏保留但不晃眼
  state.fpY = state.fpY == null ? y : state.fpY + (y - state.fpY) * Math.min(1, 16 * dt);
  const m = FP_TUNE.headMix;
  camera.position.set(hip.x + (h.x - hip.x) * m + fx * FP_TUNE.fwd * s, state.fpY,
                      hip.z + (h.z - hip.z) * m + fz * FP_TUNE.fwd * s);
  if (shake > 0) {
    shake = Math.max(0, shake - dt * 2.4);
    const k = shake * shake * 0.12;
    camera.position.x += (Math.random() - 0.5) * k;
    camera.position.y += (Math.random() - 0.5) * k;
  }
  camera.quaternion.setFromEuler(camEuler.set(state.pitch, state.yaw, 0, 'YXZ'));
  FP_CLIP.uFpCam.value.copy(camera.position);
  FP_CLIP.uFpR.value = FP_TUNE.clipR * s;
  FP_CLIP.uFpDrop.value = FP_TUNE.clipDrop * s;
}

const moveWant = new THREE.Vector3();
function updatePlayer(dt) {
  if (state.freecam) return;
  if (!state.running) return;
  const locked = meleeArena.locks(actor?.combat);
  const down = player.down || locked;
  const fwd = down ? 0 : (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const str = down ? 0 : (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  // 腿中弹会瘸：跑不快
  const speed = ((keys.ShiftLeft || keys.ShiftRight) ? RUN : WALK) * (1 - 0.45 * (player.limp || 0));

  tmpF.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  tmpR.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
  const want = moveWant.copy(tmpF).multiplyScalar(fwd).addScaledVector(tmpR, str);
  if (want.lengthSq() > 0) want.normalize().multiplyScalar(speed);

  // ---- 第三人称镜头自动跟随（GTA 式）----
  // 按 A / D 时角色转身朝那边走，镜头慢慢转到角色身后；按住不放就是绕圈走，
  // 和 GTA5 一样。后退（S）不跟，否则镜头会整个翻到正面。玩家自己动鼠标后
  // 0.6 秒内不跟，免得和手抢镜头。第一人称不跟（本来就是平移）。
  if (!state.fp && want.lengthSq() > 0 && performance.now() - (state.lookT || 0) > 600) {
    const desired = Math.atan2(-want.x, -want.z);
    let dyaw = desired - state.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    if (Math.abs(dyaw) < 2.0) {
      const running = speed > WALK + 0.1;
      const maxRate = running ? 1.25 : 0.75;                 // 弧度/秒
      const rate = maxRate * Math.min(1, Math.abs(dyaw) / 0.6);
      state.yaw += Math.sign(dyaw) * Math.min(Math.abs(dyaw), rate * dt);
    }
  }

  const accel = state.onGround ? 14 : 3;
  // 原地掉头（站着 / 慢走时要转 100° 以上）：先原地转过去（脚一只一只挪过去），转到差不多朝向
  // 了再起步。原来一边以 400°/s 甩身子一边加速，着地的脚被拖着在地上转圈滑。跑起来时不管（保留惯性急转）。
  let turnGate = 1;
  if (actor && !state.fp && want.lengthSq() > 0 && !player.rag) {
    const hs0 = Math.hypot(state.vel.x, state.vel.z);
    let e = Math.atan2(want.x, want.z) - actor.root.rotation.y;
    while (e > Math.PI) e -= Math.PI * 2;
    while (e < -Math.PI) e += Math.PI * 2;
    e = Math.abs(e);
    if (hs0 < 1.0 && (e > 1.75 || state.turning)) state.turning = e > 0.6;
    else state.turning = false;
    if (state.turning) turnGate = 0.08;
  } else state.turning = false;
  state.vel.x += (want.x * turnGate - state.vel.x) * Math.min(1, accel * dt);
  state.vel.z += (want.z * turnGate - state.vel.z) * Math.min(1, accel * dt);

  if (keys.Space && state.onGround && !down) { state.vel.y = 7.4; state.onGround = false; }

  if (player.rag) {
    // 倒地：胶囊不动，镜头跟着布娃娃
  } else if (state.void) {
    // 虚空：一片无限大的平静水面，没有墙也没有坡
    state.vel.y -= GRAV * dt;
    state.pos.x += state.vel.x * dt;
    state.pos.z += state.vel.z * dt;
    state.pos.y = Math.max(0, state.pos.y + state.vel.y * dt);
    state.onGround = state.pos.y <= 0;
    if (state.onGround && state.vel.y < 0) state.vel.y = 0;
  } else if (physReady) {
    // Capsule + character controller. The controller sweeps the capsule and
    // resolves it against every building collider, so walls stop the player at
    // their actual surface instead of at a padded grid cell, and the autostep
    // lets him mount a kerb without a jump.
    state.vel.y -= GRAV * dt;
    const px = state.pos.x, pz = state.pos.z;
    const res = physics.moveCharacter({
      x: state.vel.x * dt, y: state.vel.y * dt, z: state.vel.z * dt,
    }, dt);
    if (res) {
      // Recover the velocity actually achieved: when the sweep cancels a
      // component, the input must be zeroed too or it keeps accumulating into
      // the wall and the next frame's push-back reads as a slide.
      const dx = res.x - px, dz = res.z - pz;
      if (dt > 1e-4) {
        if (Math.abs(dx) < Math.abs(state.vel.x * dt) * 0.5) state.vel.x *= 0.2;
        if (Math.abs(dz) < Math.abs(state.vel.z * dt) * 0.5) state.vel.z *= 0.2;
      }
      state.pos.x = res.x;
      state.pos.z = res.z;
      state.pos.y = res.feetY;
      state.onGround = res.grounded;
      if (res.grounded && state.vel.y < 0) state.vel.y = 0;
    }
  } else {
    state.vel.y -= GRAV * dt;

    const nx = state.pos.x + state.vel.x * dt;
    const nz = state.pos.z + state.vel.z * dt;
    if (!collides(nx, state.pos.z)) state.pos.x = nx; else state.vel.x = 0;
    if (!collides(state.pos.x, nz)) state.pos.z = nz; else state.vel.z = 0;

    state.pos.y += state.vel.y * dt;
    const floor = surfaceY(state.pos.x, state.pos.z);
    state.onGround = state.pos.y <= floor;
    if (state.onGround) { state.pos.y = floor; state.vel.y = 0; }
  }

  const limX = WORLD.worldW / 2 + 30, limZ = WORLD.worldD / 2 + 30;
  const boundedX = THREE.MathUtils.clamp(state.pos.x, -limX, limX);
  const boundedZ = THREE.MathUtils.clamp(state.pos.z, -limZ, limZ);
  if (!state.void && (boundedX !== state.pos.x || boundedZ !== state.pos.z)) {
    state.pos.set(boundedX, Math.max(state.pos.y, surfaceY(boundedX, boundedZ)), boundedZ);
    if (physReady) physics.setPlayerPosition(state.pos.x, state.pos.y, state.pos.z);
  }

  // ---- 第三人称：GTA 式过肩镜头 ----
  // 支点在角色右肩上方，镜头沿视线方向往后拉 TP_DIST；朝向直接取鼠标的
  // yaw/pitch，只平滑支点（跟随），转视角时画面不会摆。撞墙时镜头立刻拉近、
  // 离开墙后再慢慢退回去。
  if (!state.fp) {
    const H = actor ? actor.headH : 1.45;
    if (player.rag) {
      const c = player.rag.center(_tk3);
      camPivotGoal.set(c.x + Math.cos(state.yaw) * TP_SIDE, c.y + 0.75, c.z - Math.sin(state.yaw) * TP_SIDE);
    } else camPivotGoal.set(
      state.pos.x + Math.cos(state.yaw) * TP_SIDE,
      state.pos.y + H * 0.95,
      state.pos.z - Math.sin(state.yaw) * TP_SIDE);
    if (!state.camPivot || state.camPivot.distanceTo(camPivotGoal) > 4) state.camPivot = camPivotGoal.clone();
    const kf = Math.min(1, 16 * dt), ky = Math.min(1, 9 * dt);
    state.camPivot.x += (camPivotGoal.x - state.camPivot.x) * kf;
    state.camPivot.z += (camPivotGoal.z - state.camPivot.z) * kf;
    state.camPivot.y += (camPivotGoal.y - state.camPivot.y) * ky;
    const cp = Math.cos(state.pitch);
    const vx = -Math.sin(state.yaw) * cp, vy = Math.sin(state.pitch), vz = -Math.cos(state.yaw) * cp;
    let dist = state.camDist || TP_DIST;
    for (let k = 0; k < 8; k++) {
      if (state.void || !collides(state.camPivot.x - vx * dist, state.camPivot.z - vz * dist)) break;
      dist *= 0.8;
    }
    const curD = state.camDistCur ?? dist;
    state.camDistCur = dist < curD ? dist : curD + (dist - curD) * Math.min(1, 3 * dt);
    const d = state.camDistCur;
    const cx = state.camPivot.x - vx * d, cz = state.camPivot.z - vz * d;
    camera.position.set(cx, Math.max((state.void ? 0 : surfaceY(cx, cz)) + 0.25, state.camPivot.y - vy * d), cz);
    // hit shake: a decaying random offset
    if (shake > 0) {
      shake = Math.max(0, shake - dt * 2.4);
      const s = shake * shake * 0.3;
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s;
      camera.position.z += (Math.random() - 0.5) * s;
    }
    camera.quaternion.setFromEuler(camEuler.set(state.pitch, state.yaw, 0, 'YXZ'));
  }

  if (actor && !player.rag) {
    const hs = Math.hypot(state.vel.x, state.vel.z);
    actor.speed += (hs - actor.speed) * Math.min(1, 10 * dt);
    actor.root.position.copy(state.pos);
    if (locked) return;
    // 第一人称：身体始终朝视线方向，低头看到的是自己的正面而不是侧身
    if (state.fp) { actor.root.rotation.y = state.yaw + Math.PI; return; }
    // 念力托举时身体对着目标（视线方向），和 GTA 瞄准时一样
    const aimTK = !!(TK.held || TK.obj);
    // 身体朝玩家想走的方向（按键方向），不是被墙挡偏后的速度方向。按 A / D
    // 也一样转身朝那边走——原来纯左右键时身体保持朝前，横着走像螃蟹。
    const ty = (want.lengthSq() > 0 && !aimTK)
      ? Math.atan2(want.x, want.z)
      : state.yaw + Math.PI;
    let d = ty - actor.root.rotation.y;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    // 原地掉头：限速 ~260°/s（先慢后快再慢），脚来得及踏步；平时照旧快速跟上
    if (state.turning) {
      const maxW = 4.5 * Math.min(1, 0.35 + Math.abs(d) / 1.2);
      actor.root.rotation.y += Math.sign(d) * Math.min(Math.abs(d), maxW * dt, Math.abs(d) * Math.min(1, 10 * dt) + 0.4 * dt);
    } else actor.root.rotation.y += d * Math.min(1, 10 * dt);
  }
}

function updateCombat(dt) {
  if (!actor) return;
  const ppos = state.pos;
  meleeArena.guard(actor.combat, keys.KeyC && !cine && !story.busy);
  if (!cine && !story.busy) { meleeArena.step(dt); applyMeleeEvents(); }
  else if (actor.combat) actor.combat.driven = false;
  for (const n of npcs) n.update(dt, ppos);
  separateCharacters(ppos);
  if (player.hurtT > 0) player.hurtT = Math.max(0, player.hurtT - dt * 1.6);
  // 手伤重了会一直滴血
  if ((player.hand || 0) >= 40 && actor.bones.forearmR) {
    player.dripT = (player.dripT || 0) - dt;
    if (player.dripT <= 0) {
      player.dripT = 0.25 + Math.random() * 0.5 * (100 / player.hand);
      const hb = actor.bones.forearmR.children.find(c => c.isBone) || actor.bones.forearmR;
      const p = hb.getWorldPosition(_tk3);
      bloodPS.emit({ x: p.x, y: p.y - 0.03, z: p.z, spread: 0.15, count: 1, color: 0x7d0c10, size: 0.035,
        life: 0.9, drag: 0.4, gravity: 9.8 });
    }
  }
  if (player.hp <= 0 && player.hurtT <= 0 && !player.down) {
    // down but not dead: heal slowly so a test never dead-ends
    player.hp = Math.min(player.maxHp, player.hp + dt * 4);
    updateHpBar();
  }
}

// Animated NPCs have no Rapier body — without this the player walks straight through
// them, they walk through the player while attacking, and they overlap each
// other. Circle push-out in 2D; the player is physics-driven so only NPCs
// move. A push that would put an NPC inside a wall is reverted.
const SEP_R = 0.55;
function separateCharacters(ppos) {
  for (const n of npcs) {
    if (n.dead || hasNpcPhysicsBody(n) || n.rising || n.combat?.state === 'knockdown') continue;
    const np = n.root.position;
    const ox = np.x, oz = np.z;
    const dx = np.x - ppos.x, dz = np.z - ppos.z;
    const d = Math.hypot(dx, dz);
    if (d < SEP_R && Math.abs(np.y - ppos.y) < 0.72) {
      if (d < 1e-4) np.x += SEP_R;
      else { const push = SEP_R - d; np.x += dx / d * push; np.z += dz / d * push; }
      if (collides(np.x, np.z)) { np.x = ox; np.z = oz; }
    }
  }
  for (let i = 0; i < npcs.length; i++) {
    const a = npcs[i];
    if (a.dead || hasNpcPhysicsBody(a) || a.rising || a.combat?.state === 'knockdown') continue;
    for (let j = i + 1; j < npcs.length; j++) {
      const b = npcs[j];
      if (b.dead || hasNpcPhysicsBody(b) || b.rising || b.combat?.state === 'knockdown') continue;
      const ap = a.root.position, bp = b.root.position;
      const aox = ap.x, aoz = ap.z, box = bp.x, boz = bp.z;
      const dx = bp.x - ap.x, dz = bp.z - ap.z;
      const d = Math.hypot(dx, dz);
      if (d < SEP_R) {
        if (d < 1e-4) bp.x += SEP_R;
        else {
          const push = (SEP_R - d) / 2, ux = dx / d, uz = dz / d;
          ap.x -= ux * push; ap.z -= uz * push;
          bp.x += ux * push; bp.z += uz * push;
        }
        if (collides(ap.x, ap.z)) { ap.x = aox; ap.z = aoz; }
        if (collides(bp.x, bp.z)) { bp.x = box; bp.z = boz; }
      }
    }
  }
  for (const n of npcs) {
    if (n.dead || hasNpcPhysicsBody(n)) continue;
    const pos = n.root.position;
    pos.y = Math.max(pos.y, surfaceY(pos.x, pos.z));
  }
}

const PAD = 0.42;
function collides(x, z) {
  const k = bucketKey(x, z);
  const list = grid.get(k);
  if (!list) return false;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (x > b.minX - PAD && x < b.maxX + PAD && z > b.minZ - PAD && z < b.maxZ + PAD && b.h > 1.2) return true;
  }
  return false;
}

// =========================================================================
//  PALETTE
// =========================================================================
function applyPalette(p) {
  const day = p === DAY;
  daySky.visible = day;
  canopyDaylight.value = day ? 1 : 0;
  scene.background.setHex(p.sky);
  scene.fog.color.setHex(p.fog);
  hemi.color.setHex(day ? DAY.skyLight : 0xb9cbe0);
  hemi.groundColor.setHex(day ? DAY.bounce : 0x3a3222);
  hemi.intensity = p.amb;
  sun.color.setHex(p.sun);
  sun.intensity = day ? DAY.sunIntensity : 3.9;
  fill.color.setHex(day ? DAY.fill : 0x9dc0dd);
  fill.intensity = day ? DAY.fillIntensity : 0.38;
  if (day) fill.position.set(0.68, 0.39, 0.62);
  else fill.position.set(-160, 120, -140);

  const half = day ? 46 : 110;   // R3: 56 -> 46, ~4.5 cm shadow texels at 2048
  Object.assign(sun.shadow.camera, {
    left: -half, right: half, top: half, bottom: -half,
    near: day ? 1 : 20, far: day ? 170 : 620,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = day ? -0.00012 : -0.0006;
  sun.shadow.normalBias = day ? (R15U.value ? 0.03 : 0.022) : 0.35;   // R15: low sun, a little more normal bias (acne on lawns)
  lastShadowUpdate = -Infinity;
  outdoorRT.applyLights(p, day);   // R4: rt bounce / sky-fill on top of the palette (no-op at ?rt=0)
  if (distantHills) distantHills.visible = day;
  groundSlope.apply(day);   // R7: user gain (?slope / window.__hkSlope) x day 1 / night 0.35, sun azimuth follows the palette
}

function toggleUpsideDown() {
  state.upsideDown = !state.upsideDown;
  document.body.classList.toggle('ud', state.upsideDown);
  const f = document.getElementById('flash');
  f.classList.add('on');
  setTimeout(() => f.classList.remove('on'), 380);
  applyPalette(state.upsideDown ? UD : (state.night ? nightPal() : DAY));
  log(state.upsideDown ? '进入 上下颠倒世界' : '返回 霍金斯', 'warn');
  document.getElementById('mode').textContent =
    (state.upsideDown ? '颠倒世界' : (state.night ? '夜晚' : '白昼'));
}

function nightPal() {
  return { sky: 0x0e1622, fog: 0x121c2a, amb: 0.34, sun: 0x9fb6d8 };
}

function toggleNight() {
  state.night = !state.night;
  if (!state.upsideDown) applyPalette(state.night ? nightPal() : DAY);
  log(state.night ? '夜幕降临' : '天亮了');
  document.getElementById('mode').textContent =
    (state.upsideDown ? '颠倒世界' : (state.night ? '夜晚' : '白昼'));
}

// =========================================================================
//  MINIMAP  — the real map art, cropped to the player
// =========================================================================
const mm = document.getElementById('minimap');
const mmc = document.getElementById('mmc');
const mctx = mmc.getContext('2d');
let mmArt = null;
new Image().src = './assets/world/hawkins_world.png';

function drawMinimap() {
  if (!state.showMap) return;
  const W = mmc.width, H = mmc.height;
  mctx.clearRect(0, 0, W, H);
  mctx.fillStyle = 'rgba(6,10,16,.92)';
  mctx.fillRect(0, 0, W, H);

  if (!hk && !drawMinimap.art) {
    const img = new Image();
    img.onload = () => { drawMinimap.art = img; };
    img.src = './assets/world/hawkins_world.png';
  }
  // new layout: the minimap is the hawkins-map.js drawing (2 px per metre),
  // the same tables that built the 3D world, so it cannot disagree with it
  const img = hk ? hk.mapArt : drawMinimap.art;
  const spanM = 220;                                  // metres visible across the minimap
  const pxPerM = W / spanM;
  const pxPerArt = img ? img.width / WORLD.worldW : 0;

  if (img) {
    const srcW = spanM * pxPerArt;
    const sx = (state.pos.x + WORLD.worldW / 2) * pxPerArt - srcW / 2;
    const sy = (state.pos.z + WORLD.worldD / 2) * pxPerArt - srcW / 2;
    mctx.imageSmoothingEnabled = !!hk;
    mctx.drawImage(img, sx, sy, srcW, srcW, 0, 0, W, H);
  }

  // player arrow
  mctx.save();
  mctx.translate(W / 2, H / 2);
  mctx.rotate(-state.yaw);
  mctx.fillStyle = '#ff4a3d';
  mctx.strokeStyle = 'rgba(0,0,0,.6)';
  mctx.beginPath();
  mctx.moveTo(0, -13); mctx.lineTo(8, 9); mctx.lineTo(0, 5); mctx.lineTo(-8, 9);
  mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();

  // quest marker on the rim: if the target is inside the visible span it is
  // drawn in place, otherwise it is clamped to the edge so the player always
  // has a direction even when the waypoint is two hundred metres away
  const mk = story.marker;
  if (mk && !story.busy) {
    const mx = (mk.x - state.pos.x) * pxPerM, mz = (mk.z - state.pos.z) * pxPerM;
    const r = Math.hypot(mx, mz), lim = W / 2 - 14;
    const k = r > lim ? lim / r : 1;
    mctx.save();
    mctx.translate(W / 2 + mx * k, H / 2 + mz * k);
    mctx.fillStyle = '#ffd166';
    mctx.strokeStyle = 'rgba(0,0,0,.75)';
    mctx.lineWidth = 2;
    mctx.beginPath();
    mctx.moveTo(0, -10); mctx.lineTo(7, 0); mctx.lineTo(0, 10); mctx.lineTo(-7, 0);
    mctx.closePath(); mctx.fill(); mctx.stroke();
    mctx.restore();
  }
}

// =========================================================================
//  STORY MODE
//
//  Three heroes, a chapter list, and a waypoint you can drop anywhere on the
//  world map. Walk within range of the waypoint while a chapter is armed and
//  the chapter plays as a letterboxed scene with a locked camera; otherwise
//  the town is yours to wander. Chapter completion and the active hero persist
//  to localStorage, so a reload resumes where the story left off.
// =========================================================================

const SAVE_KEY = 'hawkins.season1';
// 开发者模式（作弊码 root）：跳过序章 / 剧情，直接在霍金斯沙盒里自由逛、随时换人、任何章节都能从地图点开
var DEV = (() => { try { return localStorage.getItem('hawkins.dev') === '1'; } catch (e) { return false; } })();
const story = {
  hero: 'mike',            // who the player is right now
  marker: null,            // { x, z, label, missionId | null } — null is free roam
  busy: false,             // a cutscene is playing; world input is locked
  done: new Set(),         // finished mission ids
};

function saveStory() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      hero: story.hero, done: [...story.done],
    }));
  } catch (e) { /* private mode: the run still works, it just will not resume */ }
}

function loadStory() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (s && HEROES[s.hero]) story.hero = s.hero;
    if (s && Array.isArray(s.done)) {
      story.done = new Set(s.done.filter(id => MISSIONS.some(m => m.id === id)));
      // 序章是后加的：老存档里已经玩过后面的章节，就当序章已经看过（不强制补）
      if (story.done.size && !story.done.has('m00')) story.done.add('m00');
    }
  } catch (e) { /* corrupt save: start clean rather than crash the boot */ }
}

const $ = id => document.getElementById(id);
const cineEl = $('cine');
const subtitleEl = $('subtitle');
const subNameEl = $('subName');
const subTextEl = $('subText');
const titleCardEl = $('titleCard');
const questEl = $('quest');
const questChEl = $('questCh');
const questObjEl = $('questObj');
const questDistEl = $('questDist');
const promptEl = $('prompt');

// ---- which mission is live -------------------------------------------------
// The tracker shows the mission you have armed; if none is armed it suggests
// the next open one instead of forcing it, because a player standing in the
// middle of town with a marker 400 m away is not being helped by a nag.
function refreshObjective() {
  const armed = story.marker && story.marker.missionId ? missionById(story.marker.missionId) : null;
  if (armed) {
    questEl.classList.add('on');
    questChEl.textContent = armed.act;
    questObjEl.textContent = armed.objective;
    return;
  }
  const avail = availableMissions(story.done);
  const nm = nextMission(story.done);
  if (avail.length > 1) {
    questEl.classList.add('on');
    questChEl.textContent = '自由活动';
    questObjEl.textContent = `${avail.length} 个任务可接 · 按 Z 在地图上选一个`;
  } else if (avail.length === 1) {
    questEl.classList.add('on');
    questChEl.textContent = avail[0].act;
    questObjEl.textContent = `${avail[0].objective} — 按 Z 标记`;
  } else if (!nm) {
    questEl.classList.add('on');
    questChEl.textContent = '第一季 · 已完结';
    questObjEl.textContent = '自由活动 —— 在霍金斯随便逛逛';
  }
}

// ---- cameraman --------------------------------------------------------------
// A cutscene does not reuse the third-person boom. The camera is placed on the
// line between the speaker and the listener, pulled back far enough that both
// are inside a 40-degree lens, and it aims at the midpoint of the two heads
// rather than at the player's chest. That framing is what makes a conversation
// read as two people talking instead of one person standing still.
let cine = null;

function cineCam(origin) {
  if (!cine) return;
  // a debug or screenshot driver can take the camera over mid-scene; without
  // this it is snapped back to the over-the-shoulder frame every single frame
  if (state.freecam) return;
  // the second participant stands across from the player, facing back at him
  const other = cine.other;
  if (!other) return;
  const px = state.pos.x, pz = state.pos.z;
  const ox = other.x, oz = other.z;
  const dx = ox - px, dz = oz - pz;
  const len = Math.hypot(dx, dz) || 1;
  const nx = dx / len, nz = dz / len;      // player -> listener
  // Over-the-shoulder: stand behind and to the right of the player, looking
  // past his shoulder at the listener. The 0.72 offset puts the player's head
  // on the left third and the listener near centre, which is the framing a
  // conversation needs — a symmetric two-shot reads as a cutscene, not a talk.
  const back = 1.28, side = 0.86;
  const cameraX = px - nx * back - nz * side;
  const cameraZ = pz - nz * back + nx * side;
  camera.position.set(
    cameraX, Math.max(surfaceY(cameraX, cameraZ) + 0.55, state.pos.y + 1.60), cameraZ
  );
  // aim between the two chests, not at the listener's feet: the pair should
  // fill most of the frame height. At 4.4 m with the gameplay lens they read as
  // two distant pedestrians, which is why the shot pulls in and narrows.
  camera.lookAt(ox * 0.35 + px * 0.65 + nx * 0.1,
    1.30 + 0.65 * state.pos.y + 0.35 * surfaceY(ox, oz), oz * 0.35 + pz * 0.65 + nz * 0.1);
}

// Who stands opposite, by scan. The crowd scans are two women and one man, so
// the mapping is explicit rather than random: a scene captioned 「威尔」 with a
// woman's body on screen breaks the shot faster than any camera choice can fix.
const SPEAKER_SCAN = {
  '威尔': 'will', '麦克': 'eric', '霍普': 'hopper',
  '乔伊斯': 'joyce', '南希': 'claudia', '十一': 'eleven', '布伦纳': 'brenner',
};

// A body for the other half of the conversation. Drawn from the crowd scans so
// it is not the player's own model mirrored back at him; falls back to the
// procedural rig on a machine where the scans failed to load.
function makeListener(x, z, lookX, lookZ, speaker) {
  const key = SPEAKER_SCAN[speaker] || CROWD_SCANS[(Math.random() * CROWD_SCANS.length) | 0];
  const scanned = scanReady ? bindScanned(key) : null;
  const { mesh, bones } = scanned ? { mesh: scanned.model, bones: scanned.bones }
                                  : makeRig(NPC_LOOKS[(Math.random() * NPC_LOOKS.length) | 0]);
  const root = new THREE.Group();
  root.name = '__listener';
  root.add(mesh);
  root.position.set(x, surfaceY(x, z), z);
  // Face the player. The model's front is +Z rotated by root.rotation.y (the
  // same convention updatePlayer writes for the actor), so the yaw that points
  // the front at him is atan2(dx, dz) of the direction to him.
  root.rotation.y = Math.atan2(lookX - x, lookZ - z);
  scene.add(root);
  // the listener is not animated by poseRig, so it holds its bind pose — but
  // the scan material needs the same shadow flags a crowd NPC gets, or it
  // reads as a flat cut-out standing on the player
  mesh.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.userData.bones = bones;
  // 过场里的对话对象也用动捕待机（说话时手势叠在上面）
  if (scanned) {
    try { root.userData.motion = createHeroMotion(mesh, scanCache.get(key).scene, scanned.mixamo ? 'mixamo' : 'scan', { randomPhase: true, groundY: surfaceY }); }
    catch (err) { console.warn('listener motion retarget failed', key, err); }
  }
  root.userData.face = attachFace(bones, { front: 1, seed: Math.random() * 40, root, mesh });
  // batch1：替身口型（有 jawOpen 才有）；有形态键口型就藏掉程序化口腔
  root.userData.mouth = null;
  if (scanned) { try { root.userData.mouth = makeMouth(mesh); } catch (err) { console.warn('listener makeMouth failed', key, err); } }
  if (root.userData.mouth && root.userData.face && root.userData.face.mouth) root.userData.face.mouth.visible = false;
  if (root.userData.motion && root.userData.motion.bindFace) root.userData.motion.bindFace(null, root.userData.mouth);
  root.userData.eyes = attachEyes(root);
  root.userData.gesture = voiceOf(speaker);
  root.userData.gestureSeed = Math.random() * 3;
  root.userData.isListener = true;
  return root;
}

function removeListener() {
  if (!cine || !cine.standIn) return;
  const mo = cine.standIn.userData.motion;
  if (mo) { mo.mixer.stopAllAction(); mo.mixer.uncacheRoot(mo.mixer.getRoot()); }
  scene.remove(cine.standIn);
  cine.standIn.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
  cine.standIn = null;
}

// Restore whatever lens the gameplay camera uses, and do it even on the paths
// that bail out early — a scene abandoned mid-title-card must not leave the
// player walking around with a 40° lens.
function endCine() {
  if (cine && cine.fov) { camera.fov = cine.fov; camera.updateProjectionMatrix(); }
}

// ---- player line advance ----------------------------------------------------
let cineAdvance = null;

function waitCine(ms) {
  return new Promise(res => {
    let done = false;
    const finish = () => { if (done) return; done = true; cineAdvance = null; clearTimeout(t); promptEl.classList.remove('on'); res(); };
    cineAdvance = finish;
    const t = setTimeout(finish, ms);
  });
}

function skipScene() {
  if (cineAdvance) cineAdvance();
  if (cine && cine.skip) cine.skip();
}

// ---- playing a mission ------------------------------------------------------
// =========================================================================
//  序章 m00（prologue.js）：独立的室内 / 室外关卡，跑完回到霍金斯，解锁 m01
// =========================================================================
let pro = null, bootReady = false, pendingPrologue = null, willSkipWorld = false;
function releaseGPU(root) {
  const texs = new Set();
  root.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) for (const k in m) { const t = m[k]; if (t && t.isTexture && !t.isRenderTargetTexture) texs.add(t); } });
  for (const t of texs) t.dispose();
  renderer.renderLists.dispose();
  return texs.size;
}
function startPrologue(from = 'intro') {
  if (pro && pro.active) return;
  if (!bootReady || !scanReady) { pendingPrologue = from; return; }
  resetDynRes();
  exitTK();
  if (state.void) leaveVoid(true);
  closeActionMenu(); closeHeroMenu(); closeChapters();
  story.busy = true;
  log('序章 · 从外面锁');
  // 显存：序章期间霍金斯不画，把它的贴图从显卡里卸掉（图像数据还在内存，回来时自动重新上传，被淡出黑场盖住）
  releaseGPU(scene);
  pro = createPrologue({
    renderer, camera, keys, state, bindScanned, scanCache, createHeroMotion, from,
    onExit(res) { clearResume();
      pro = null;
      story.busy = false;
      story.done.add('m00');
      saveStory();
      camera.fov = TP_FOV; camera.near = TP_NEAR; camera.updateProjectionMatrix();
      state.fp = false; state.camPivot = null;
      // 切回前一晚：麦克家，m01
      switchHero('mike');
      const nc = nextMission(story.done);
      story.marker = nc ? { x: nc.marker.x, z: nc.marker.z, label: nc.marker.label, missionId: nc.id } : null;
      refreshObjective();
      state.showMap = true; mm.style.display = '';
      log(res && res.completed === false ? '序章已退出' : '序章完成 — 前一晚 · 1983 年 11 月 6 日 20:45');
      if (DEV) { enterSandbox(); return; }
      // 冷开场结束，直接切回前一晚：第一幕 m01（马上建，中间不画霍金斯：否则那一帧要把霍金斯的贴图全部重新上传、着色器重编）
      if (!res || res.completed !== false) startAct1('m01');
    },
  });
  bootMark('prologueStart', 'prologueMs');
}

// =========================================================================
//  第一幕（act1.js）：m01–m05 每关一个独立关卡，连着打；打完回到霍金斯，接 m06
// =========================================================================
const ACT1 = CHAIN;
let levelStarting = false;
async function startAct1(id = 'm01', from) {
  if (pro && pro.active) return;
  if (levelStarting) return;
  if (!bootReady || !scanReady || !scansAllReady) { setTimeout(() => startAct1(id, from), 300); return; }   // 序章先行时其余人物还在后台载
  resetDynRes();
  if (!hasLevel(id)) { log('关卡未实现：' + id, 'warn'); return; }
  levelStarting = true;
  let factory;
  try { factory = await LEVELS[id](); }
  catch (err) { levelStarting = false; console.error('level load failed', id, err); log('关卡载入失败：' + id + ' ' + err.message, 'err'); story.busy = false; return; }
  levelStarting = false;
  exitTK();
  if (state.void) leaveVoid(true);
  closeActionMenu(); closeHeroMenu(); closeChapters();
  story.busy = true;
  const m = missionById(id); log((m ? m.act + ' · ' + m.title : id));
  if (id === 'm33a' && !scanCache.has('police')) {
    try {
      const officer = await new GLTFLoader().loadAsync(SCAN_FILES.police);
      makeDoubleSided(officer.scene);
      scanCache.set('police', officer);
    } catch { /* The officer model is optional until the bank fight ships. */ }
  }
  releaseGPU(scene);
  pro = factory({
    renderer, camera, keys, state, bindScanned, scanCache, createHeroMotion, mission: id, from, dev: DEV,
    onMission(mid) { story.done.add(mid); saveStory(); },
    onExit(res) { clearResume();
      pro = null;
      story.busy = false;
      camera.fov = TP_FOV; camera.near = TP_NEAR; camera.updateProjectionMatrix();
      state.fp = false; state.camPivot = null;
      if (res && res.completed !== false) {
        story.done.add(id); if (res.id === 'm04' && res.next === 'm06') { story.done.add('m04'); story.done.add('m05'); }
        saveStory();
        if (!DEV && ACT1.includes(res.next)) { setTimeout(() => startAct1(res.next), 60); return; }
      }
      if (DEV) { enterSandbox(); return; }
      const nc = nextMission(story.done);
      if (nc && nc.hero) switchHero(nc.hero);
      story.marker = nc ? { x: nc.marker.x, z: nc.marker.z, label: nc.marker.label, missionId: nc.id } : null;
      refreshObjective();
      state.showMap = true; mm.style.display = '';
      log(res && res.completed === false ? '已退出关卡' : (missionById(id) ? missionById(id).title + ' 完成' : '关卡完成'));
    },
  });
}

async function playChapter(ch) {
  if (ch && ch.prologue) { startPrologue(); return; }
  if (ch && (ch.act1 || hasLevel(ch.id))) { startAct1(ch.id); return; }
  if (story.busy) return;
  if (state.void) leaveVoid(true);
  // Each mission is written for one hero. If the player walked to it as someone
  // else, the story takes that hero over on the spot rather than teleporting
  // them home — the scene is happening right here.
  if (ch.hero && ch.hero !== story.hero) {
    story.hero = ch.hero;
    saveStory();
    if (actor) {
      scene.remove(actor.root);
      actor.root.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
      actor = null;
    }
    buildActor(ch.hero);
  }
  story.busy = true;
  state.showMap = false;
  mm.style.display = 'none';
  document.body.classList.add('cinema');
  cineEl.classList.add('on');
  subtitleEl.classList.remove('on');
  titleCardEl.classList.remove('on');

  // Who is on the other side of the conversation. The mission's own hero is
  // the player; the listener is the first other named speaker in the scene.
  const cast = ['麦克', '霍普', '十一', '威尔', '乔伊斯', '南希', '布伦纳', '霍兰德', '州警'];
  const heroName = HEROES[story.hero].name;
  const speaker = ch.scene.map(s => s.who).find(w => w && cast.includes(w) && w !== heroName) || '麦克';
  const dirYaw = state.yaw;
  // The listener stands in front of the player. Forward is (-sin, -cos) — the
  // same basis updatePlayer() moves along — not (+sin, +cos), which put every
  // conversation partner behind the player's back with the camera staring into
  // his shoulders. 2.6 m is conversational distance for an adult; further out
  // and the shot becomes a wide.
  const REACH_X = 2.6;
  const other = {
    x: state.pos.x - Math.sin(dirYaw) * REACH_X,
    z: state.pos.z - Math.cos(dirYaw) * REACH_X,
    name: speaker,
  };
  // A framing needs a second body in it. Build one from the scan pool and face
  // it back at the player; it is removed the moment the scene ends.
  cine = { other, standIn: null, skip: null, fov: camera.fov };
  // A conversation lens: 40° vertical instead of the gameplay 60°. Same reason
  // a film cuts to a tighter lens for dialogue — at 4 m a 60° lens shrinks two
  // people to a third of the frame and the mouth stops being readable.
  camera.fov = 40;
  camera.updateProjectionMatrix();
  cine.standIn = makeListener(other.x, other.z, state.pos.x, state.pos.z, speaker);

  // title card — short, because a 42-mission game cannot spend 2.6 s on a
  // card every time the player walks up to an errand
  titleCardEl.classList.add('on');
  $('tcCh').textContent = ch.act;
  $('tcSc').textContent = ch.title;
  $('tcPl').textContent = '霍金斯 · 1983';
  await waitCine(1250);
  titleCardEl.classList.remove('on');
  if (cine === null) { endCine(); return; }   // skipped during the title card

  // lines
  let aborted = false;
  cine.skip = () => { aborted = true; stopVoice(); if (actor && actor.motion && actor.motion.stopTalk) actor.motion.stopTalk(); };
  // 配音：清单（act1）最多等 ~700 ms，没到就先走（下一句起生效）；主角有配音的台词由 hero-motion 订阅起播通知，手势 / 点头 / 眼神跟着声音走
  await Promise.race([preloadVoice('act1'), new Promise(r => setTimeout(r, 700))]).catch(() => {});
  const heroMo = actor && actor.motion;
  if (heroMo && heroMo.setVoiceIdentity) heroMo.setVoiceIdentity(heroName, out => (cine && cine.standIn ? out.copy(cine.standIn.position).setY(cine.standIn.position.y + 1.5) : null));
  const playerFace = actor && actor.face;
  for (let i = 0; i < ch.scene.length; i++) {
    if (aborted) break;
    const s = ch.scene[i];
    const isNarr = !s.who;
    subtitleEl.classList.toggle('narr', isNarr);
    subNameEl.textContent = s.who || '';
    subNameEl.style.color = s.who === heroName ? HEROES[story.hero].color : '#e8b06a';
    subTextEl.textContent = s.text;
    subtitleEl.classList.add('on');
    promptEl.innerHTML = '<kbd>空格</kbd> 或点击继续';
    promptEl.classList.add('on');

    // Lips and hands. Whoever is captioned is the one who moves: the player
    // when his own name is on screen, the stand-in when it is anyone else's,
    // and nobody during narration — a narrator mouthing silently is uncanny.
    const heroSpeaking = s.who === heroName;
    const otherSpeaking = !!s.who && !heroSpeaking;
    cine.talking = { hero: heroSpeaking, other: otherSpeaking };
    // 主角这句台词：眨眼节奏切到说话（更勤、开口时可能眨一下、不连眨）
    // 配音：有配音按配音时长走字幕；没配音 / 关了配音 playVoice 回 0 → 照旧按字数；旁白不播
    const vd = s.who ? playVoice(s.who, s.text) : 0;
    if (!(vd > 0)) stopVoice();   // 上一句被提前按掉时，它的配音别压到这句（旁白 / 没配音的句子）
    const durMs = vd > 0 ? vd * 1000 : 900 + Math.min(3000, s.text.length * 78);
    if (heroSpeaking && actor && actor.faceLife) actor.faceLife.talk(durMs / 1000);
    // batch1：口型跟字幕走：主角的句子主角开口，别人的句子替身开口，旁白都闭嘴（有配音时 talk-gesture 分析完再调 mouth.audio 接管节奏）
    if (actor && actor.mouth) { if (heroSpeaking) actor.mouth.speak(s.text, durMs / 1000); else actor.mouth.stop(); }
    const standMouth = cine.standIn && cine.standIn.userData.mouth;
    if (standMouth) { if (otherSpeaking) standMouth.speak(s.text, durMs / 1000); else standMouth.stop(); }
    // 主角身体：有配音 → 音频手势（起播通知已启动，这里只压住文字手势）；没配音 → motion-life 文字节奏手势
    if (heroSpeaking && actor && actor.motion && actor.motion.talk) actor.motion.talk(durMs / 1000, s.text, { audio: vd > 0 });
    await waitCine(durMs);
  }
  if (heroMo && heroMo.setVoiceIdentity) heroMo.setVoiceIdentity(null);   // 跳过 / 播完都退订、收手
  cine.talking = null;
  if (actor && actor.mouth) actor.mouth.stop();
  if (cine && cine.standIn && cine.standIn.userData.mouth) cine.standIn.userData.mouth.stop();
  if (playerFace) updateFace(playerFace, 1, false);
  subtitleEl.classList.remove('on');
  promptEl.classList.remove('on');

  // done
  story.done.add(ch.id);
  saveStory();
  removeListener();
  endCine();
  cine = null;
  story.busy = false;
  document.body.classList.remove('cinema');
  cineEl.classList.remove('on');
  story.marker = null;                    // clear the waypoint the mission owned
  mm.style.display = state.showMap ? '' : 'none';
  refreshObjective();
  const left = availableMissions(story.done).length;
  log(`任务完成：${ch.title}` + (left ? ` — 还有 ${left} 个任务可接` : ''));
  if (!left && !nextMission(story.done)) onSeasonEnd();
}

// ---- waypoint proximity -----------------------------------------------------
const REACH = 14;
function updateStory(dt) {
  // lips and hands keep running while the scene plays even though the world is
  // locked, so this is deliberately above the busy check
  // The player's own lips and hands are driven inside animateActor, after the
  // walk pose is applied. The stand-in has no walk cycle of its own, so it gets
  // posed here: idle first, then the gesture on top.
  const l = cine && cine.standIn;
  if (l) {
    const lt = performance.now() / 1000;
    const speaking = !!(cine.talking && cine.talking.other);
    if (l.userData.motion) l.userData.motion.update(dt, 0);
    else poseRig(l.userData.bones, lt, 0);
    if (speaking) applyGesture(l.userData.bones, lt, true,
                               l.userData.gesture, l.userData.gestureSeed || 0);
    updateFace(l.userData.face, dt, speaking, 1);
    if (l.userData.mouth) l.userData.mouth.update(dt);
    // A listener looks at whoever is talking to them. Without a target the eyes
    // wander, which is right for a passer-by but wrong across a conversation.
    if (l.userData.eyes) {
      lookAt(l.userData.eyes, camera.position);
      updateEyes(l.userData.eyes, dt);
    }
  }

  if (story.busy) return;
  const mk = story.marker;
  if (!mk) { questDistEl.textContent = ''; return; }
  const d = Math.hypot(mk.x - state.pos.x, mk.z - state.pos.z);
  questDistEl.textContent = `${Math.round(d)} 米`;
  if (mk.missionId && d < REACH) {
    const m = missionById(mk.missionId);
    if (m) playChapter(m);
  }
}

// The season finale: rather than dropping the player back into an empty town
// with no acknowledgement, show the end card and let them keep wandering.
function onSeasonEnd() {
  const ec = $('endcard');
  $('endText').innerHTML = '第一季 · 全部任务完成<br>霍金斯的街道还开着，随时可以继续闲逛。';
  ec.classList.add('on');
  setTimeout(() => ec.classList.remove('on'), 6000);
  log('第一季 · 完');
}

// ---- hero switching ---------------------------------------------------------
// GTA's swap is a teleport with a shot of where you land. Ours keeps the
// camera and rebuilds the body, because every hero wears the same rig and the
// point of the feature is the point of view, not a loading screen.
// `teleport` is false when the swap happens as part of starting a mission: the
// story hands control to the character the scene is written for, but the player
// is already standing on the marker and must not be yanked back to a spawn
// point.
function teleportHome(key) {
  const home = HEROES[key].home;
  const open = findOpenGround(home.x, home.z);
  if (open.x !== home.x || open.z !== home.z) log(`${HEROES[key].full}的家被建筑压住，已挪到空地 (${open.x.toFixed(1)}, ${open.z.toFixed(1)})`);
  state.pos.set(open.x, surfaceY(open.x, open.z), open.z);
  state.vel.set(0, 0, 0);
  if (physReady) physics.setPlayerPosition(open.x, state.pos.y, open.z);
}

function switchHero(key, teleport = true) {
  if (story.busy || !HEROES[key]) return false;
  if (state.void) leaveVoid(true);
  closeActionMenu(); closeHeroMenu();
  exitTK();
  // `key === story.hero` is not enough to skip: resetStory() can set
  // story.hero back to mike without rebuilding the body, and then the actor on
  // screen is still someone else. Compare the built body, not the intent.
  if (key === story.hero && actor && actor.hero === key) return false;
  story.hero = key;
  saveStory();
  if (actor) {
    meleeArena.remove(actor.combat);
    scene.remove(actor.root);
    actor.root.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    actor = null;
  }
  if (teleport) {
    // 霍金斯还在后台建：spawnPlayer 会把位置放回地图起点，建完再挪到家（buildWorld 末尾）
    if (worldReady) teleportHome(key); else pendingHome = key;
  }
  buildActor(key);
  log(`切换主角：${HEROES[key].full} — ${HEROES[key].blurb}`);
  refreshObjective();
  return true;
}

function cycleHero() {
  const i = HERO_ORDER.indexOf(story.hero);
  return switchHero(HERO_ORDER[(i + 1) % HERO_ORDER.length]);
}

// ---- the world map ----------------------------------------------------------
const mapViewEl = $('mapview');
const mapc = $('mapc');
const mapctx = mapc.getContext('2d');
let mapArt = null, mapOpen = false;
let mapZoom = 1, mapPanX = 0, mapPanY = 0;

function loadMapArt() {
  if (mapArt) return;
  if (hk) { mapArt = hk.mapArt; return; }
  const img = new Image();
  img.onload = () => { mapArt = img; drawMap(); };
  img.src = './assets/world/hawkins_world.png';
}

function worldToMap(x, z) {
  // art pixel space == world/tile space (worldW x worldD metres)
  const mx = (x + WORLD.worldW / 2) / WORLD.worldW * mapc.width;
  const mz = (z + WORLD.worldD / 2) / WORLD.worldD * mapc.height;
  return { mx, mz };
}

function mapToWorld(mx, mz) {
  return {
    x: mx / mapc.width * WORLD.worldW - WORLD.worldW / 2,
    z: mz / mapc.height * WORLD.worldD - WORLD.worldD / 2,
  };
}

function drawMap() {
  const W = mapc.width, H = mapc.height;
  mapctx.clearRect(0, 0, W, H);
  mapctx.fillStyle = '#071018';
  mapctx.fillRect(0, 0, W, H);
  mapctx.save();
  mapctx.translate(W / 2 + mapPanX, H / 2 + mapPanY);
  mapctx.scale(mapZoom, mapZoom);
  mapctx.translate(-W / 2, -H / 2);
  if (mapArt) {
    mapctx.imageSmoothingEnabled = !!hk;
    mapctx.drawImage(mapArt, 0, 0, W, H);
    if (hk) {
      // place names, drawn from the same table as the world
      mapctx.textAlign = 'center'; mapctx.textBaseline = 'middle';
      for (const [text, x, z, major] of HMAP.MAP_LABELS) {
        const p = worldToMap(x, z);
        mapctx.font = `${major ? 'bold 15px' : '12px'} "Microsoft YaHei",sans-serif`;
        mapctx.lineWidth = 3; mapctx.strokeStyle = 'rgba(0,0,0,.75)'; mapctx.strokeText(text, p.mx, p.mz);
        mapctx.fillStyle = major ? '#f3ead2' : 'rgba(225,230,215,.85)'; mapctx.fillText(text, p.mx, p.mz);
      }
    }
  } else {
    mapctx.fillStyle = '#132030';
    mapctx.fillRect(0, 0, W, H);
  }

  // Mission pins. Forty-two full pins with labels would bury the map art, so
  // only missions the player can act on get a pin and a name: the available
  // ones, the done ones, and whatever is armed. The rest are small dim dots, so
  // the shape of the season is still legible without drowning the streets.
  const avail = new Set(availableMissions(story.done).map(m => m.id));
  const armedId = story.marker && story.marker.missionId;
  for (const c of MISSIONS) {
    const { mx, mz } = worldToMap(c.marker.x, c.marker.z);
    const done = story.done.has(c.id);
    const open = !done && avail.has(c.id);
    if (!open && !done && c.id !== armedId) {
      mapctx.beginPath();
      mapctx.arc(mx, mz, 4, 0, Math.PI * 2);
      mapctx.fillStyle = 'rgba(90,100,110,.55)';
      mapctx.fill();
      continue;
    }
    // A pin has to survive the map art, which is dense and colourful at this
    // scale. Dark halo ring, bright disc, number in the middle, then an opaque
    // label plate — a bare 11 px dot disappears into the town.
    mapctx.beginPath();
    mapctx.arc(mx, mz, 15, 0, Math.PI * 2);
    mapctx.fillStyle = 'rgba(0,0,0,.55)';
    mapctx.fill();
    mapctx.beginPath();
    mapctx.arc(mx, mz, 12, 0, Math.PI * 2);
    mapctx.fillStyle = done ? 'rgba(110,200,140,.95)' : open ? 'rgba(232,53,42,.96)' : 'rgba(90,100,110,.8)';
    mapctx.fill();
    mapctx.strokeStyle = '#fff';
    mapctx.lineWidth = 2;
    mapctx.stroke();
    mapctx.fillStyle = '#fff';
    mapctx.font = 'bold 13px Consolas,monospace';
    mapctx.textAlign = 'center';
    mapctx.textBaseline = 'middle';
    // mission ids are m01..m42; the number on the pin is the numeric part
    mapctx.fillText(c.id.slice(1), mx, mz + 0.5);

    mapctx.font = 'bold 13px "Microsoft YaHei",Consolas,monospace';
    const tw = mapctx.measureText(c.marker.label).width;
    mapctx.fillStyle = 'rgba(0,0,0,.88)';
    mapctx.beginPath();
    mapctx.roundRect(mx - tw / 2 - 7, mz + 17, tw + 14, 20, 4);
    mapctx.fill();
    mapctx.strokeStyle = done ? 'rgba(110,200,140,.7)' : open ? 'rgba(232,53,42,.8)' : 'rgba(120,130,140,.5)';
    mapctx.lineWidth = 1.5;
    mapctx.stroke();
    mapctx.fillStyle = done ? '#8fd8a8' : open ? '#ffd9d4' : '#c3ccd5';
    mapctx.fillText(c.marker.label, mx, mz + 28);
  }

  // player
  const pp = worldToMap(state.pos.x, state.pos.z);
  mapctx.beginPath();
  mapctx.arc(pp.mx, pp.mz, 7, 0, Math.PI * 2);
  mapctx.fillStyle = HEROES[story.hero].color;
  mapctx.fill();
  mapctx.strokeStyle = '#000';
  mapctx.lineWidth = 2;
  mapctx.stroke();

  // user-dropped waypoint
  if (story.marker) {
    const w = worldToMap(story.marker.x, story.marker.z);
    mapctx.strokeStyle = '#ffd166';
    mapctx.lineWidth = 3;
    mapctx.beginPath();
    mapctx.arc(w.mx, w.mz, 10, 0, Math.PI * 2);
    mapctx.stroke();
    mapctx.beginPath();
    mapctx.moveTo(w.mx - 14, w.mz); mapctx.lineTo(w.mx + 14, w.mz);
    mapctx.moveTo(w.mx, w.mz - 14); mapctx.lineTo(w.mx, w.mz + 14);
    mapctx.stroke();
  }
  mapctx.restore();
}

function openMap() {
  if (story.busy) return;
  loadMapArt();
  mapOpen = true;
  mapViewEl.classList.remove('hidden');
  document.exitPointerLock?.();
  drawMap();
}

function closeMap() {
  if (!mapOpen) return;
  mapOpen = false;
  mapViewEl.classList.add('hidden');
  if (state.running) lockPointer();
}

// Clicking the map does one of two things: on a chapter pin it arms that
// chapter, anywhere else it drops a plain waypoint you can walk to. Either way
// the pin becomes the minimap marker and the quest tracker target.
mapc.addEventListener('click', e => {
  const rect = mapc.getBoundingClientRect();
  const px = (e.clientX - rect.left) / rect.width * mapc.width;
  const py = (e.clientY - rect.top) / rect.height * mapc.height;
  // undo the pan/zoom to get map space back
  let mx = (px - mapc.width / 2 - mapPanX) / mapZoom + mapc.width / 2;
  let mz = (py - mapc.height / 2 - mapPanY) / mapZoom + mapc.height / 2;
  mx = Math.max(0, Math.min(mapc.width, mx));
  mz = Math.max(0, Math.min(mapc.height, mz));

  // hit-test mission pins first (map-space radius 14)
  let hit = null;
  for (const c of MISSIONS) {
    const p = worldToMap(c.marker.x, c.marker.z);
    if (Math.hypot(p.mx - mx, p.mz - mz) < 16) { hit = c; break; }
  }
  if (hit && !DEV && story.done.has(hit.id)) {
    log(`「${hit.title}」已经做过了`, 'warn');
    return;
  }
  if (hit && !DEV && !missionUnlocked(hit, story.done)) {
    log('这个任务还没解锁 —— 先把前面的做完', 'warn');
    return;
  }
  if (hit) {
    story.marker = { x: hit.marker.x, z: hit.marker.z, label: hit.marker.label, missionId: hit.id };
    refreshObjective();
    log(`任务标记：${hit.title} — ${hit.objective}`);
  } else {
    const w = mapToWorld(mx, mz);
    story.marker = { x: Math.round(w.x), z: Math.round(w.z), label: '自定义地点', missionId: null };
    log(`路点：x ${Math.round(w.x)}  z ${Math.round(w.z)}`);
  }
  drawMap();
  refreshObjective();
  closeMap();
});

mapc.addEventListener('wheel', e => {
  e.preventDefault();
  mapZoom = Math.max(1, Math.min(3.2, mapZoom * (e.deltaY < 0 ? 1.18 : 1 / 1.18)));
  drawMap();
}, { passive: false });

// =========================================================================
//  HUD
// =========================================================================
const fpsEl = document.getElementById('fps');
const drawsEl = document.getElementById('draws');
const actEl = document.getElementById('actors');
const coordsEl = document.getElementById('coords');
const areaEl = document.getElementById('area');
let fpsN = 0, fpsT = performance.now();

// A readable place name from the world-grid position: the game's own screens.
const SCREEN_NAMES = {
  '-': '森林', '1A': '霍金斯郊外', '1B': '旧采石场', '1C': '威尔小屋',
  '2A': '霍金斯镇中心', '2B': '梅尔瓦德商店街', '2C': '中学区', '2D': '南郊',
  '3A': '城镇西街', '3B': '警局与电影院', '3C': '镇北住宅区', '3D': '实验室外围',
  '4A': '霍金斯实验室', '4B': '东部林地', '4C': '采石场',
};
const COL_X = [0, 36, 72, 120];
const COL_W = [36, 36, 48, 48];

function areaName() {
  if (hk) return HMAP.areaAt(state.pos.x, state.pos.z);
  const tx = state.pos.x + WORLD.worldW / 2;
  const ty = state.pos.z + WORLD.worldD / 2;
  let col = 0;
  for (let i = 0; i < 4; i++) if (tx >= COL_X[i]) col = i;
  const row = ty < 32 ? 'A' : ty < 64 ? 'B' : ty < 80 ? 'C' : 'D';
  const key = (col + 1) + row;
  return SCREEN_NAMES[key] || ('WorldMap' + key);
}

function updateHUD(dt) {
  // Count frames, not reciprocal dt. `dt` arrives already clamped to 0.05 s
  // so a 5 fps frame would report as 20 fps — the number has to come from the
  // wall clock or the HUD lies about exactly the case it exists to show.
  fpsN++;
  const now = performance.now();
  if (now - fpsT >= 500) {
    fpsEl.textContent = Math.round((fpsN * 1000) / (now - fpsT));
    fpsN = 0; fpsT = now;
    drawsEl.textContent = renderer.info.render.calls;
    actEl.textContent = actor ? 1 : 0;
  }
  coordsEl.textContent = `x ${state.pos.x.toFixed(0)}  z ${state.pos.z.toFixed(0)}`;
  areaEl.textContent = areaName();
}

// =========================================================================
//  MAIN LOOP
// =========================================================================
const clock = new THREE.Clock();
let started = false;
let woodlandMist = 0;
const lastMistPosition = new THREE.Vector2(Infinity, Infinity);
const forestSamples = [[0, 0], [-10, 0], [10, 0], [0, -10], [0, 10], [-8, -8], [8, -8], [-8, 8], [8, 8]];

// R9: sliced pre-compile (shader-warm.js): one program variant at a time, each step inside the atmosphere's
// render target (prepare), the main thread yields after every new program, so eval / input keep running on
// SwiftShader. Total boot budget WARM_BUDGET_MS (compile + texture upload, ?warm=<ms> overrides); what is left
// (lowest priority: hidden / far / small) continues in idle slots after boot (tail), one program per 2 frames.
// Priority: ground > roads / pavement / glass > house walls + roofs > vehicles > rest by view / size / distance.
const WARM_Q = new URLSearchParams(location.search).get('warm');
const WARM_BUDGET_MS = Number.isFinite(+WARM_Q) && +WARM_Q > 0 ? +WARM_Q : 150000;
function warmPriority(o) {
  if (o.name === 'Hawkins ground') return 900;
  let s = 0;
  const M = hk && hk.materials;
  if (M) for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
    if (m && (m === M.asphalt || m === M.concrete || m === M.walk || m === M.glass)) { s = 500; break; }
  }
  for (let p = o.parent, d = 0; p && d < 12; p = p.parent, d++) {
    if (p === buildingRoot) return s + 400;
    if (p.name && p.name.startsWith('vehicle:')) return s + 250;
  }
  return s;
}
// R9b: texture pre-upload tier (shader-warm.js). ?texwarm=0 none (frame 1 uploads what it draws, full res);
// 1 tiered (default without KHR_parallel_shader_compile): frame-1 textures <= 1024 px at boot, frame-1 bigger ones as a
// 1024 px copy, the rest in the idle tail or on first draw; 2 everything at boot at full res (R9). Real GPU: auto = 2.
const TEXWARM_Q = new URLSearchParams(location.search).get('texwarm');
function warmHawkinsShaders() {
  return warmShaders(renderer, scene, camera, {
    label: 'hawkins', timeout: WARM_BUDGET_MS, sliced: true, tail: true, priority: warmPriority,
    texMode: TEXWARM_Q == null ? 'auto' : TEXWARM_Q,
    prepare: fn => atmosphere.prepareShaders(daySky.visible, fn),
  });
}

function updateMist(dt) {
  const { x, z } = camera.position;
  let forest = 0;
  for (const [dx, dz] of forestSamples) {
    if (forestTileAt(x + dx, z + dz)) forest++;
  }
  let target = THREE.MathUtils.smoothstep(forest / forestSamples.length, 0.28, 0.86);
  if (nearFootprint(buildings, x, z, 12)) target *= 0.30;
  const moved = Math.hypot(x - lastMistPosition.x, z - lastMistPosition.y);
  woodlandMist = moved > 18 ? target : THREE.MathUtils.damp(woodlandMist, target, 3, dt);
  lastMistPosition.set(x, z);
  scene.fog.density = daySky.visible
    ? THREE.MathUtils.lerp(DAY.fogDensity, DAY.forestFogDensity, woodlandMist)
    : 0.0022;
  // R13 white band: town = ground haze, woods = R12 fog / mist (forest look unchanged); night palette untouched
  if (daySky.visible) {
    scene.fog.color.copy(bandCol.haze).lerp(bandCol.skyHor, woodlandMist);
    if (atmosphere.farMist) atmosphere.farMist.copy(bandCol.mistFar).lerp(atmosphere.mistColor, woodlandMist);
  }
  if (ISO.fog != null) scene.fog.color.setHex(ISO.fog);   // R14 iso red:fog
  if (ISO.fogOff) scene.fog.density = 0;                 // R14 iso hide:fog
}
// R13: live A/B of the horizon fix (capture_r13 band shots): 1 = R13 ground haze, 0 = R12 horizon (fog = sky horizon)
const bandCol = { on: BAND_R13, haze: new THREE.Color(DAY.fog), skyHor: new THREE.Color(SKY_HOR_R12), mistFar: new THREE.Color(BAND_R13 ? GROUND_HAZE_R13 : 0x7c9cb8) };
window.hkBand = v => {
  const on = v == null ? !bandCol.on : !!+v;
  bandCol.on = on;
  DAY.fog = on ? GROUND_HAZE_R13 : SKY_HOR_R12;
  bandCol.haze.setHex(DAY.fog);
  bandCol.mistFar.setHex(on ? GROUND_HAZE_R13 : 0x7c9cb8);
  daySky.material.uniforms.horizonHaze.value.setHex(DAY.fog);
  daySky.material.uniforms.hazeBand.value = on ? 0.035 : 0;
  if (distantHills && distantHills.userData.paintFoot) distantHills.userData.paintFoot(DAY.fog);
  return { band: on ? 1 : 0, fog: '#' + bandCol.haze.getHexString(), mistFar: '#' + bandCol.mistFar.getHexString(), hazeBand: daySky.material.uniforms.hazeBand.value };
};
// R14: live A/B of the hill palette (1 = R14 col14, 0 = R13 colours)
window.hkHills14 = v => {
  if (!distantHills || !distantHills.userData.paint) return 'no hills';
  const on = v == null ? !distantHills.userData.r14 : !!+v;
  distantHills.userData.paint(DAY.fog, on);
  return { hills14: on ? 1 : 0 };
};
// R14: live A/B of the crowd exposure shoulder
window.hkNpc14 = v => { HK_CROWD_CAP.value = v == null ? 1 - HK_CROWD_CAP.value : (+v ? 1 : 0); return { npc14: HK_CROWD_CAP.value }; };
// R14b: live A/B of the lower knee + white-cloth multiply (1 = R14b, 0 = R14)
window.hkNpc14b = v => { HK_CROWD_14B.value = v == null ? 1 - HK_CROWD_14B.value : (+v ? 1 : 0); return { npc14b: HK_CROWD_14B.value }; };
// R14: where every crowd body is on screen (capture_r14 reads the jpg inside these boxes: NPC brightness probe)
window.hkNpcProbe = () => {
  camera.updateMatrixWorld();
  const v = new THREE.Vector3(), out = [], asp = innerWidth / innerHeight;
  for (let i = 0; i < npcs.length; i++) {
    const n = npcs[i], p = n.root.position, d = camera.position.distanceTo(p);
    const ft = v.copy(p).project(camera).clone(), hd = v.set(p.x, p.y + 1.75, p.z).project(camera).clone();
    const on = ft.z < 1 && hd.z < 1 && Math.abs(ft.x) < 1.05 && hd.y < 1.05 && ft.y > -1.05;
    const y0 = (1 - hd.y) / 2, y1 = (1 - ft.y) / 2, cx = (ft.x + 1) / 2, hw = (y1 - y0) * 0.22 / asp;
    let cap = 0, tame = 0, mats = 0;
    n.root.traverse(o => { if (o.isMesh && o.material) for (const m of [].concat(o.material)) { mats++; if (m.userData.hkCap) cap++; if (m.userData.hkTame) tame++; } });
    out.push({ i, scan: n.scanKey, dist: +d.toFixed(1), on, dead: !!n.dead, box: [+(cx - hw).toFixed(3), +y0.toFixed(3), +(cx + hw).toFixed(3), +y1.toFixed(3)], mats, cap, tame });
  }
  return { npc14: HK_CROWD_CAP.value, npc14b: HK_CROWD_14B.value, npcs: out };
};

// R14 layer isolation (white band source hunt, brief_r14): window.hkIso(spec)
//   'id'          every mesh -> flat unlit colour of its layer (ISO_COL), sky uniforms -> sky colour, composite raw
//                 (no mist / ACES / grading): the capture counts which layer owns the band rows
//   'red:a,b'     only those layers flat red, the rest of the frame as usual (post on)
//   'hide:a,b'    those layers invisible (sky = black sky, fog = density 0, post = composite raw)
//   'off'         restore everything
// layers: sky hills woods trees ground skirt houses crowd other (+ fog / post for red / hide). Meshes created after the
// call (late LOD / vehicle swaps) are not covered: call it after hkRT.whenIdle.
function isoLayerOf(o) {
  if (o === distantHills) return 'hills';
  for (let p = o; p; p = p.parent) {
    const nm = p.name || '';
    if (nm === 'skirt') return 'skirt';
    if (nm === 'far woods') return 'woods';
    if (/^(tripo:|tripo-standin:|glb:|landmark:)/.test(nm)) return 'houses';
    if (p.userData && p.userData.hkNpc) return 'crowd';
    if (nm === 'Hawkins ground' || /^hk:/.test(nm) || nm === 'Forest ground cover' || /^lawn tufts/i.test(nm)) return 'ground';
    if (nm === 'Hawkins woodland' || /tree|canopy|crown|trunk|foliage/i.test(nm)) return 'trees';
  }
  return 'other';
}
function isoMat(orig, hex) {
  const k = (orig ? orig.uuid : '-') + hex;
  let m = ISO.mats.get(k);
  if (m) return m;
  const cut = !!(orig && orig.alphaTest > 0 && orig.map);
  m = new THREE.MeshBasicMaterial({ color: hex, fog: false, toneMapped: false, side: orig ? orig.side : THREE.FrontSide, alphaTest: cut ? orig.alphaTest : 0, map: cut ? orig.map : null });
  if (cut) m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#ifdef USE_MAP\n  diffuseColor.a *= texture2D( map, vMapUv ).a;\n#endif'); };
  m.customProgramCacheKey = () => 'hk-iso-r14' + (cut ? '-cut' : '');
  ISO.mats.set(k, m);
  return m;
}
function isoReset() {
  for (const [o, mat] of ISO.saved) o.material = mat;
  ISO.saved.clear();
  for (const o of ISO.hidden) o.visible = true;
  ISO.hidden = [];
  if (ISO.sky) { const U = daySky.material.uniforms; for (const k of Object.keys(ISO.sky)) U[k].value.copy(ISO.sky[k]); ISO.sky = null; }
  ISO.fog = null; ISO.fogOff = false; ISO.raw = false;
  if (atmosphere.isoRaw) atmosphere.isoRaw.value = 0;
  ISO.mode = 'off';
}
function isoInfo() {
  const by = {};
  for (const o of ISO.saved.keys()) { const L = isoLayerOf(o); by[L] = (by[L] || 0) + 1; }
  return { mode: ISO.mode, swapped: by, hidden: ISO.hidden.length, raw: ISO.raw, rawUniform: !!atmosphere.isoRaw,
    woodlandMist: +woodlandMist.toFixed(3), mistAmount: +(0.55 * woodlandMist).toFixed(3),
    fog: '#' + scene.fog.color.getHexString(), fogDensity: +scene.fog.density.toFixed(5),
    hills14: distantHills ? (distantHills.userData.r14 ? 1 : 0) : null, npc14: HK_CROWD_CAP.value };
}
function isoApply(spec) {
  isoReset();
  if (!spec || spec === 'off') return isoInfo();
  const [mode, list] = String(spec).split(':');
  if (!['id', 'red', 'hide'].includes(mode)) return { err: 'spec: id | red:<layers> | hide:<layers> | off', layers: [...Object.keys(ISO_COL), 'fog', 'post'] };
  const layers = mode === 'id' ? Object.keys(ISO_COL) : (list || '').split(',').filter(Boolean);
  const U = daySky.material.uniforms, SKYU = ['zenith', 'midSky', 'horizon', 'horizonHaze'];
  if (layers.includes('sky')) {
    ISO.sky = Object.fromEntries(SKYU.map(k => [k, U[k].value.clone()]));
    for (const k of SKYU) U[k].value.setHex(mode === 'hide' ? 0x000000 : mode === 'red' ? 0xff0000 : ISO_COL.sky);
  }
  if (layers.includes('fog')) { if (mode === 'red') ISO.fog = 0xff0000; if (mode === 'hide') ISO.fogOff = true; }
  if (mode === 'id' || (mode === 'hide' && layers.includes('post'))) { ISO.raw = true; if (atmosphere.isoRaw) atmosphere.isoRaw.value = 1; }
  scene.traverse(o => {
    if (o === daySky || !(o.isMesh || o.isLine || o.isPoints)) return;
    const L = isoLayerOf(o);
    if (!layers.includes(L)) return;
    if (mode === 'hide' || ((o.isLine || o.isPoints) && mode === 'id')) { if (o.visible) { o.visible = false; ISO.hidden.push(o); } return; }
    if (o.isLine || o.isPoints) return;
    const orig = o.material;
    ISO.saved.set(o, orig);
    const hex = mode === 'red' ? 0xff0000 : ISO_COL[L];
    o.material = Array.isArray(orig) ? orig.map(mm => isoMat(mm, hex)) : isoMat(orig, hex);
  });
  ISO.mode = spec;
  return isoInfo();
}
window.hkIso = spec => isoApply(spec);
window.hkIso.colors = ISO_COL;
window.hkIso.info = () => isoInfo();

// R15 live A/B (brief_r15): window.hkR15(0|1|undefined = flip) -> grade + crease AO, low sun, tufts / litter / shrubs,
// tree crowns, materials, crowd shading, crowd motion layer. window.hkR15.wind(t | null) pins the wind clock (same-frame
// A/B captures), window.hkR15.ao(k) / .info().
const R15_WIND = { fixed: null };
function applyR15(on) {
  R15U.value = on ? 1 : 0;
  R16U.value = on && R16_STATE.want ? 1 : 0;   // R16 rides on R15
  syncR17();   // R17 rides on R15 + R16
  setR15Light(on);
  if (daySky.visible) applyPalette(DAY);
  applyR15TreeEmissive(on);
  if (lawnTufts && lawnTufts.refresh) lawnTufts.refresh();
  return window.hkR15.info();
}
window.hkR15 = v => applyR15(v == null ? !R15U.value : !!+v);
window.hkR15.wind = t => { R15_WIND.fixed = t == null ? null : +t; return R15_WIND.fixed; };
window.hkR15.ao = k => { if (atmosphere.r15 && k != null) atmosphere.r15.hkR15AO.value = +k; return atmosphere.r15 ? atmosphere.r15.hkR15AO.value : null; };
// capture helper: fixed camera on the k-th nearest live street NPC (face / hands close-up), dist m in front, eye at
// head height; returns the NPC record. Sim untouched (freeze with state.timeScale = 0 before calling for a still).
window.hkR15.npcCam = (k = 0, dist = 2.4, side = 0.35) => {
  const list = npcs.filter(n => !n.dead && !n.rag && n.motion && n.bones && n.bones.head).map(n => ({ n, d: n.root.position.distanceTo(state.pos) })).sort((a, b) => a.d - b.d);
  const it = list[Math.min(k, list.length - 1)];
  if (!it) return null;
  const n = it.n, h = n.bones.head.getWorldPosition(new THREE.Vector3()), yaw = n.root.rotation.y;
  const f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), r = new THREE.Vector3(f.z, 0, -f.x);
  const pos = h.clone().addScaledVector(f, dist).addScaledVector(r, side); pos.y = h.y - 0.05;
  const look = h.clone(); look.y -= 0.45;
  state.fixedCam = { pos: pos.toArray(), look: look.toArray() };
  return { scan: n.scanKey, i: npcs.indexOf(n), fromPlayer: +it.d.toFixed(1), head: h.toArray().map(v => +v.toFixed(2)), speed: +(n.speed || 0).toFixed(2) };
};
window.hkR15.info = () => ({ r15: R15U.value, boot: R15_ON ? 1 : 0, sunElevDeg: +(Math.asin(DAY_SUN.y) * 180 / Math.PI).toFixed(1), sun: '#' + sun.color.getHexString(), sunI: sun.intensity,
  amb: hemi.intensity, exposure: DAY.exposure, ao: atmosphere.r15 ? atmosphere.r15.hkR15AO.value : null, composite: !!atmosphere.r15, trees: { ...R15_TREE_STATS },
  tufts: lawnTufts ? { ...lawnTufts.stats } : null, wind: R15_WIND.fixed });

// R16 live A/B (brief_r16): window.hkR16(0|1|undefined = flip) -> R15b look | R16 (tree mip-coverage alpha, far-crown
// fades, fuller far LODs, bark floor, far-woods erosion handoff, crowd ghost + face fixes, near-field AO, R16 tufts).
// Needs R15 on (hkR16(1) while hkR15 is 0 only records the wish). hkR16.dbg(k) = crowd lighting ablation (r16-look.js),
// hkR16.probe() = per-NPC screen box + material census, hkR16.faceBox(i) = projected head box of npcs[i].
function applyR16(on) {
  R16_STATE.want = !!on;
  R16U.value = on && R15U.value > 0.5 ? 1 : 0;
  syncR17();   // R17 rides on R16
  if (lawnTufts && lawnTufts.refresh) lawnTufts.refresh();
  return window.hkR16.info();
}
window.hkR16 = v => applyR16(v == null ? !R16_STATE.want : !!+v);
window.hkR16.dbg = k => { R16_DBG.value = +k || 0; return R16_DBG.value; };
window.hkR16.info = () => ({ r16: R16U.value, want: R16_STATE.want ? 1 : 0, boot: R16_ON ? 1 : 0, r15: R15U.value, dbg: R16_DBG.value,
  ao: atmosphere.r15 ? atmosphere.r15.hkR15AO.value : null, tufts: lawnTufts ? { r16: lawnTufts.stats.r16, instances: lawnTufts.stats.instances, tris: lawnTufts.stats.tris } : null });
window.hkR16.probe = () => {
  const P = window.hkNpcProbe(), lin = c => +(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b).toFixed(3);
  for (const rec of P.npcs) {
    const n = npcs[rec.i]; rec.mats16 = [];
    if (!rec.on || !n) continue;
    n.root.traverse(o => { if (o.isMesh && o.material) for (const m of [].concat(o.material)) rec.mats16.push({ name: m.name, col: m.color ? lin(m.color) : null, map: !!m.map,
      env: m.envMapIntensity != null ? +m.envMapIntensity.toFixed(2) : null, rough: m.roughness != null ? +m.roughness.toFixed(2) : null, metal: m.metalness != null ? +m.metalness.toFixed(2) : null,
      transp: !!m.transparent, op: m.opacity, tame: m.userData.hkTame || null, cap: m.userData.hkCap || null, r15: m.userData.r15Crowd ? 1 : 0, vis: o.visible }); });
  }
  return { r16: R16U.value, dbg: R16_DBG.value, npcs: P.npcs };
};
window.hkR16.faceBox = i => {
  const n = npcs[i]; if (!n || !n.bones || !n.bones.head) return null;
  camera.updateMatrixWorld();
  const h = n.bones.head.getWorldPosition(new THREE.Vector3()), up = h.clone(); up.y += 0.13;
  const dn = h.clone(); dn.y -= 0.10;
  const a = up.project(camera), b = dn.project(camera), c = h.clone().project(camera);
  const y0 = (1 - a.y) / 2, y1 = (1 - b.y) / 2, cx = (c.x + 1) / 2, hw = (y1 - y0) * 0.42 * innerHeight / innerWidth;
  return [+(cx - hw).toFixed(3), +y0.toFixed(3), +(cx + hw).toFixed(3), +y1.toFixed(3)];
};

// R17 live A/B (brief_r17): window.hkR17(0|1|undefined = flip) -> R16 look | R17 (far crowd sky-fill cut, per-scan face
// fill, dense clump tufts + mid-lawn mottle, November twigs / residual leaf clumps, bark layering, smaller far leaf cards).
// Needs R15 + R16 on (hkR17(1) otherwise only records the wish). hkR17.face(scan, fill, spec) = per-scan face table,
// hkR17.mask(w, h, mode) = id-mask render of the current camera ('crowd': npc index + 1, 'face': same without hair / eyes /
// teeth, 'trunk': woodland bark = 1; depth from the full scene, cut-out cards draw solid = conservative mask),
// hkR17.faceCam(i, dist, side) = face close-up of npcs[i], hkR17.faceScans() = nearest live NPC of every scan / rig look.
function syncR17() {
  R17U.value = R17_STATE.want && R15U.value > 0.5 && R16U.value > 0.5 ? 1 : 0;
  if (lawnTufts && lawnTufts.refresh) lawnTufts.refresh();
  if (r17Canopy) r17Canopy.refresh();
  syncR18();   // R18 rides on R17
}
function applyR17(on) { R17_STATE.want = !!on; syncR17(); return window.hkR17.info(); }
window.hkR17 = v => applyR17(v == null ? !R17_STATE.want : !!+v);
window.hkR17.info = () => ({ r17: R17U.value, want: R17_STATE.want ? 1 : 0, boot: R17_ON ? 1 : 0, r16: R16U.value, r15: R15U.value, faces: r17FaceTable(),
  tufts: lawnTufts ? { ...lawnTufts.stats } : null, canopy: r17Canopy ? { ...r17Canopy.stats } : null });
window.hkR17.face = (scan, fill, spec) => setR17Face(scan, fill, spec);
// R18 live A/B (brief_r18): window.hkR18(0|1|undefined = flip) -> R17 look | R18 (grime on asphalt / walks / walls / roofs /
// glass / cars / ground, greener crowns, debris instances). Needs R15 + R16 + R17 on (otherwise only records the wish).
// hkR18.info() = gate + hook counts + debris stats (instances / tris / calls).
function syncR18() {
  R18U.value = R18_STATE.want && R17U.value > 0.5 ? 1 : 0;
  if (r18) r18.refresh();
}
function applyR18(on) { R18_STATE.want = !!on; syncR18(); return window.hkR18.info(); }
window.hkR18 = v => applyR18(v == null ? !R18_STATE.want : !!+v);
window.hkR18.info = () => ({ r18: R18U.value, want: R18_STATE.want ? 1 : 0, boot: R18_ON ? 1 : 0, r17: R17U.value, r16: R16U.value, r15: R15U.value,
  ...(r18 ? r18.info() : { installed: 0 }) });
// R20 live A/B (brief_r20): window.hkR20(0|1|undefined = flip) -> R19 look | R20 UE approx (Lumen bounce/reflection,
// Substrate dust/wet/wear, leaf/skin SSS, contact discs, MegaLights pool, PCG scatter). hkR20.info() = hook/scatter counts.
window.hkR20 = v => { R20U.value = (v == null ? R20U.value < 0.5 : !!+v) ? 1 : 0; if (r20) r20.refresh(); return window.hkR20.info(); };
window.hkR20.info = () => ({ r20: R20U.value, boot: R20_ON ? 1 : 0, ...(r20 ? r20.info() : { installed: 0 }) });
// R21 live A/B (brief_r21): window.hkR21(0|1|undefined = flip) -> R20 look | R21 reference approach
// (light lift, dense green crowns + canopy cards, dappled shade, dry ground, shrubs/chairs/bikes).
window.hkR21 = v => { R21U.value = (v == null ? R21U.value < 0.5 : !!+v) ? 1 : 0; if (r21) r21.refresh(); return window.hkR21.info(); };
window.hkR21.info = () => ({ r21: R21U.value, boot: R21_ON ? 1 : 0, ...(r21 ? r21.info() : { installed: 0 }) });
// R22 live A/B (brief_r22): window.hkR22(0|1|undefined = flip) -> R21 look (GLB crowns + R21 disc cards + R17 twigs)
// | R22 procedural trees. Boot ?r22=0 = not installed at all.
window.hkR22 = v => { R22U.value = (v == null ? R22U.value < 0.5 : !!+v) ? 1 : 0; if (r22) r22.refresh(); return window.hkR22.info(); };
window.hkR22.info = () => ({ r22: R22U.value, boot: R22_ON ? 1 : 0, ...(r22 ? r22.info() : { installed: 0 }) });
// R23 live A/B (brief_r23): window.hkR23(0|1|undefined = flip) -> R22 look | R23 (leaves23 + deep-green leaf tint, stronger
// wall grime, leafy shrubs, blunt / coloured scatter, ambient floor). Boot ?r23=0 = nothing installed or injected.
window.hkR23 = v => {
  if (!R23_ON) return { r23: 0, boot: 0, note: '?r23=0 at boot: R23 not installed' };
  R23U.value = (v == null ? R23U.value < 0.5 : !!+v) ? 1 : 0;
  if (r23) r23.refresh(); if (r22) r22.refresh(); if (r21) r21.refresh();
  return window.hkR23.info();
};
// R24 live A/B (brief_r24): window.hkR24(0|1|undefined = flip) -> R23 look | R24. Boot ?r24=0 (or ?r23=0) = not installed.
// hkR24.mask(1|0): landmark facade pixels render magenta, landmark glass cyan (capture wall / glass masks), any hkR24 state.
window.hkR24 = v => {
  if (!R24_ON) return { r24: 0, boot: 0, note: '?r24=0 (or ?r23=0) at boot: R24 not installed' };
  R24U.value = (v == null ? R24U.value < 0.5 : !!+v) ? 1 : 0;
  if (r24) r24.refresh();
  return window.hkR24.info();
};
window.hkR24.info = () => ({ r24: R24U.value, boot: R24_ON ? 1 : 0, ...(r24 ? r24.info() : { installed: 0 }) });
window.hkR24.mask = v => { R24_MASK.value = +v ? 1 : 0; return { mask: R24_MASK.value }; };
// R25 live A/B (brief_r25): window.hkR25(0|1|undefined = flip) -> R24 look | R25 (same frame, uniform + geometry picks, no recompile).
// Boot ?r25=0 (or ?r24=0 / ?r23=0) = not installed. R25 is effective only while hkR24 and hkR23 are on (R25K = product).
window.hkR25 = v => {
  if (!R25_ON) return { r25: 0, boot: 0, note: '?r25=0 (or ?r24=0 / ?r23=0) at boot: R25 not installed' };
  R25U.value = (v == null ? R25U.value < 0.5 : !!+v) ? 1 : 0;
  if (r25) r25.refresh();
  return window.hkR25.info();
};
window.hkR25.info = () => ({ r25: R25U.value, eff: R25K.value, boot: R25_ON ? 1 : 0, ...(r25 ? r25.info() : { installed: 0 }) });
// R26 live A/B (brief_r26): window.hkR26(0|1|undefined = flip) -> R25 look | R26 (same frame: uniform only, no recompile).
// Boot ?r26=0 (or ?r25=0 / ?r24=0 / ?r23=0) = not installed. Effective only while hkR25 / hkR24 / hkR23 are on (R26K = product).
// hkR26.leafMask(1|0): r22 leaves pure yellow, r22 bark pure green (after the R26 cull) = real foliage mask for the capture.
window.hkR26 = v => {
  if (!R26_ON) return { r26: 0, boot: 0, note: '?r26=0 (or ?r25=0 / ?r24=0 / ?r23=0) at boot: R26 not installed' };
  R26U.value = (v == null ? R26U.value < 0.5 : !!+v) ? 1 : 0;
  if (r26) r26.refresh();
  return window.hkR26.info();
};
window.hkR26.info = () => ({ r26: R26U.value, eff: R26K.value, boot: R26_ON ? 1 : 0, ...(r26 ? r26.info() : { installed: 0 }) });
window.hkR26.leafMask = v => { R26_LEAFMASK.value = +v ? 1 : 0; return { leafMask: R26_LEAFMASK.value }; };
// R27 live A/B (brief_r27): window.hkR27(0|1|undefined = flip) -> R26 look | R27 (same frame: uniforms + receiveShadow, no recompile).
// Boot ?r27=0 (or ?r26=0 / ?r25=0 / ?r24=0 / ?r23=0) = not installed. Effective only while hkR26 ... hkR23 are on (R27K = product).
// hkR27.ablate(layer, 1|0): street white-spot ablation (r18 | r20 | r21 | lawn | scatter | roadAlb | roadRough | roadSpec | post | 'none').
window.hkR27 = v => {
  if (!R27_ON) return { r27: 0, boot: 0, note: '?r27=0 (or ?r26=0 / ?r25=0 / ?r24=0 / ?r23=0) at boot: R27 not installed' };
  R27U.value = (v == null ? R27U.value < 0.5 : !!+v) ? 1 : 0;
  if (r27) r27.refresh();
  return window.hkR27.info();
};
window.hkR27.info = () => ({ r27: R27U.value, eff: R27K.value, boot: R27_ON ? 1 : 0, ...(r27 ? r27.info() : { installed: 0 }) });
window.hkR27.ablate = (layer, on = 1) => (r27 ? r27.ablate(layer, on) : { installed: 0 });
// R28 live A/B (brief_r28): window.hkR28(0|1|undefined = flip) -> R27 look | R28 (same frame: uniforms only, no recompile).
// Boot ?r28=0 (or ?r27=0 / ... / ?r23=0) = not installed, composite compiled without R28_POST. Effective only while hkR27 ... hkR23 are on.
// hkR28.part(post|road|grass|stone|pale, 1|0) = per-part attribution (capture post ablation); hkR28.surfMask(1|0) = hard-surface MASK
// frame (asphalt red, concrete / walk / gravel / dirt / line / shoulder / trail blue, composite bypassed for flat colours).
window.hkR28 = v => {
  if (!R28_ON) return { r28: 0, boot: 0, note: '?r28=0 (or ?r27=0 / ?r26=0 / ?r25=0 / ?r24=0 / ?r23=0) at boot: R28 not installed' };
  R28U.value = (v == null ? R28U.value < 0.5 : !!+v) ? 1 : 0;
  if (r28) r28.refresh();
  return window.hkR28.info();
};
window.hkR28.info = () => ({ r28: R28U.value, eff: R28K.value, boot: R28_ON ? 1 : 0, ...(r28 ? r28.info() : { installed: 0 }) });
window.hkR28.part = (name, on = 1) => (r28 ? r28.part(name, on) : { installed: 0 });
let r28IsoPrev = null;
window.hkR28.surfMask = v => {
  if (!r28) return { installed: 0 };
  const on = +v ? 1 : 0;
  if (atmosphere.isoRaw) {
    if (on && r28IsoPrev == null) { r28IsoPrev = atmosphere.isoRaw.value; atmosphere.isoRaw.value = 1; }
    else if (!on && r28IsoPrev != null) { atmosphere.isoRaw.value = r28IsoPrev; r28IsoPrev = null; }
  }
  return r28.surfMask(on);
};
window.r28 = { info: () => window.hkR28.info(), part: window.hkR28.part, surfMask: window.hkR28.surfMask };
// R29 live A/B (brief_r29): window.hkR29(0|1|undefined = flip) -> R28 look | R29 (same frame: uniforms + grass geometry swap, no recompile).
// Boot ?r29=0 (or ?r28=0 / ... / ?r23=0) = not installed, composite compiled without R29_POST. Effective only while hkR28 ... hkR23 are on.
// hkR29.part(grade|road|grass|pale|ground|wall, 1|0) = per-part attribution; hkR29.ablate(gLeaf|gDry|gNormal|gStroke|litter15|shrubs15|none, 1|0)
// = pale layer ablation (independent of hkR29); hkR29.wallMask(1|0) = siding magenta / other hooked facade cyan (raw, no grade).
window.hkR29 = v => {
  if (!R29_ON) return { r29: 0, boot: 0, note: '?r29=0 (or ?r28=0 / ?r27=0 / ... / ?r23=0) at boot: R29 not installed' };
  R29U.value = (v == null ? R29U.value < 0.5 : !!+v) ? 1 : 0;
  if (r29) r29.refresh();
  return window.hkR29.info();
};
window.hkR29.info = () => ({ r29: R29U.value, eff: R29K.value, boot: R29_ON ? 1 : 0, ...(r29 ? r29.info() : { installed: 0 }) });
window.hkR29.part = (name, on = 1) => (r29 ? r29.part(name, on) : { installed: 0 });
window.hkR29.ablate = (layer, on = 1) => (r29 ? r29.ablate(layer, on) : { installed: 0 });
window.hkR29.wallMask = v => (r29 ? r29.wallMask(v) : { installed: 0 });
window.r29 = { info: () => window.hkR29.info(), part: window.hkR29.part, ablate: window.hkR29.ablate, wallMask: window.hkR29.wallMask };
// R30 live A/B (brief_r30): window.hkR30(0|1|undefined = flip) -> R29 look | R30 (same frame: uniforms + in-place tuft attribute switch, no recompile).
// Boot ?r30=0 (or ?r29=0 / ... / ?r23=0) = not installed, composite compiled without R30_POST. Effective only while hkR29 ... hkR23 are on.
// hkR30.part(road|deblue|lawn|pale|ground|grass, 1|0) = per-part attribution.
window.hkR30 = v => {
  if (!R30_ON) return { r30: 0, boot: 0, note: '?r30=0 (or ?r29=0 / ?r28=0 / ... / ?r23=0) at boot: R30 not installed' };
  R30U.value = (v == null ? R30U.value < 0.5 : !!+v) ? 1 : 0;
  if (r30) r30.refresh();
  return window.hkR30.info();
};
window.hkR30.info = () => ({ r30: R30U.value, eff: R30K.value, boot: R30_ON ? 1 : 0, ...(r30 ? r30.info() : { installed: 0 }) });
window.hkR30.part = (name, on = 1) => (r30 ? r30.part(name, on) : { installed: 0 });
window.r30 = { info: () => window.hkR30.info(), part: window.hkR30.part };
// R31 live A/B (brief_r31): window.hkR31(0|1|undefined = flip) -> R30 look | R31 (same frame: uniforms only, no recompile).
// Boot ?r31=0 (or ?r30=0 / ... / ?r23=0) = not installed, composite compiled without R31_POST. Effective only while hkR30 ... hkR23 are on.
// hkR31.part(road|speck|pale, 1|0) = per-part attribution; hkR31.dbg(0|1|2|3) = composite weight view (1 R31 pale, 2 R30 r30G, 3 R31 speck).
window.hkR31 = v => {
  if (!R31_ON) return { r31: 0, boot: 0, note: '?r31=0 (or ?r30=0 / ?r29=0 / ... / ?r23=0) at boot: R31 not installed' };
  R31U.value = (v == null ? R31U.value < 0.5 : !!+v) ? 1 : 0;
  if (r31) r31.refresh();
  return window.hkR31.info();
};
window.hkR31.info = () => ({ r31: R31U.value, eff: R31K.value, boot: R31_ON ? 1 : 0, ...(r31 ? r31.info() : { installed: 0 }) });
window.hkR31.part = (name, on = 1) => (r31 ? r31.part(name, on) : { installed: 0 });
window.hkR31.dbg = (m = 0) => (r31 ? r31.dbg(m) : { installed: 0 });
window.r31 = { info: () => window.hkR31.info(), part: window.hkR31.part, dbg: window.hkR31.dbg };
window.hkR33 = v => {
  if (!R33_ON) return { r33: 0, boot: 0, note: 'R33 disabled at boot' };
  R33U.value = (v == null ? R33U.value < 0.5 : !!+v) ? 1 : 0;
  if (r33) r33.refresh();
  return window.hkR33.info();
};
window.hkR33.info = () => ({ r33: R33U.value, eff: R33K.value, boot: R33_ON ? 1 : 0, ...(r33 ? r33.info() : { installed: 0 }) });
window.hkR33.part = (name, on = 1) => (r33 ? r33.part(name, on) : { installed: 0 });
window.hkR33.dbg = (m = 0) => (r33 ? r33.dbg(m) : { installed: 0 });
window.r33 = { info: window.hkR33.info, part: window.hkR33.part, dbg: window.hkR33.dbg };
window.hkR34 = v => { if (!R34_ON) return { r34: 0, boot: 0 }; R34U.value = (v == null ? R34U.value < 0.5 : !!+v) ? 1 : 0; if (r34) r34.refresh(); return window.hkR34.info(); };
window.hkR34.info = () => ({ r34: R34U.value, eff: R34K.value, boot: R34_ON ? 1 : 0, ...(r34 ? r34.info() : { installed: 0 }) });
window.hkR34.part = (name, on = 1) => (r34 ? r34.part(name, on) : { installed: 0 });
window.r34 = { info: window.hkR34.info, part: window.hkR34.part };
window.hkR35 = v => {
  if (!R35_ON) return { r35: 0, boot: 0 };
  R35U.value = (v == null ? R35U.value < 0.5 : !!+v) ? 1 : 0;
  if (r35) r35.refresh();
  return window.hkR35.info();
};
window.hkR35.info = () => ({ r35: R35U.value, eff: R35K.value, boot: R35_ON ? 1 : 0, ...(r35 ? r35.info() : { installed: 0 }) });
window.hkR35.part = (name, on = 1) => (r35 ? r35.part(name, on) : { installed: 0 });
window.r35 = { info: window.hkR35.info, part: window.hkR35.part };
window.hkR36 = v => {
  if (!R36_ON) return { r36: 0, boot: 0 };
  R36U.value = (v == null ? R36U.value < 0.5 : !!+v) ? 1 : 0;
  if (r36) r36.refresh();
  return window.hkR36.info();
};
window.hkR36.info = () => ({ r36: R36U.value, eff: R36K.value, boot: R36_ON ? 1 : 0, ...(r36 ? r36.info() : { installed: 0 }) });
window.hkR36.part = (name, on = 1) => (r36 ? r36.part(name, on) : { installed: 0 });
window.r36 = { info: window.hkR36.info, part: window.hkR36.part };
window.hkR37 = v => {
  if (!R37_ON) return { r37: 0, boot: 0 };
  R37U.value = (v == null ? R37U.value < 0.5 : !!+v) ? 1 : 0;
  if (r37) r37.refresh();
  return window.hkR37.info();
};
window.hkR37.info = () => ({ r37: R37U.value, eff: R37K.value, boot: R37_ON ? 1 : 0, ...(r37 ? r37.info() : { installed: 0 }) });
window.hkR37.part = (name, on = 1) => (r37 ? r37.part(name, on) : { installed: 0 });
window.r37 = { info: window.hkR37.info, part: window.hkR37.part };
window.hkR38 = v => {
  if (!R38_ON) return { r38: 0, boot: 0 };
  R38U.value = (v == null ? R38U.value < 0.5 : !!+v) ? 1 : 0;
  if (r38) r38.refresh();
  return window.hkR38.info();
};
window.hkR38.info = () => ({ r38: R38U.value, eff: R38K.value, boot: R38_ON ? 1 : 0, ...(r38 ? r38.info() : { installed: 0 }) });
window.hkR38.part = (name, on = 1) => (r38 ? r38.part(name, on) : { installed: 0 });
window.r38 = { info: window.hkR38.info, part: window.hkR38.part };
window.hkR39 = v => {
  if (!R39_ON) return { r39: 0, boot: 0 };
  R39U.value = (v == null ? R39U.value < 0.5 : !!+v) ? 1 : 0;
  if (r39) r39.refresh();
  return window.hkR39.info();
};
window.hkR39.info = () => ({ r39: R39U.value, eff: R39K.value, boot: R39_ON ? 1 : 0, ...(r39 ? r39.info() : { installed: 0 }) });
window.hkR39.part = (name, on = 1) => (r39 ? r39.part(name, on) : { installed: 0 });
window.r39 = { info: window.hkR39.info, part: window.hkR39.part };
window.hkR40 = v => {
  if (!R40_ON) return { r40: 0, boot: 0 };
  R40U.value = (v == null ? R40U.value < 0.5 : !!+v) ? 1 : 0;
  if (r40) r40.refresh();
  return window.hkR40.info();
};
window.hkR40.info = () => ({ r40: R40U.value, eff: R40K.value, boot: R40_ON ? 1 : 0, ...(r40 ? r40.info() : { installed: 0 }) });
window.hkR40.part = (name, on = 1) => (r40 ? r40.part(name, on) : { installed: 0 });
window.r40 = { info: window.hkR40.info, part: window.hkR40.part };
window.hkR41 = v => {
  if (!R41_ON) return { r41: 0, boot: 0 };
  R41U.value = (v == null ? R41U.value < 0.5 : !!+v) ? 1 : 0;
  if (r41) r41.refresh();
  return window.hkR41.info();
};
window.hkR41.info = () => ({ r41: R41U.value, eff: R41K.value, boot: R41_ON ? 1 : 0, ...(r41 ? r41.info() : { installed: 0 }) });
window.hkR41.part = (name, on = 1) => (r41 ? r41.part(name, on) : { installed: 0 });
window.r41 = { info: window.hkR41.info, part: window.hkR41.part };
window.hkR42 = v => {
  if (!R42_ON) return { r42: 0, boot: 0 };
  R42U.value = (v == null ? R42U.value < 0.5 : !!+v) ? 1 : 0;
  if (r42) r42.refresh();
  return window.hkR42.info();
};
window.hkR42.info = () => ({ r42: R42U.value, eff: R42K.value, boot: R42_ON ? 1 : 0, ...(r42 ? r42.info() : { installed: 0 }) });
window.hkR42.part = (name, on = 1) => (r42 ? r42.part(name, on) : { installed: 0 });
window.r42 = { info: window.hkR42.info, part: window.hkR42.part };
window.hkR23.info = () => ({ r23: R23U.value, boot: R23_ON ? 1 : 0, ...(r23 ? r23.info() : { installed: 0 }), trees: r22 ? r22.info().r23 : null });
window.hkR17.faceScans = () => {
  const seen = new Map();
  npcs.forEach((n, i) => {
    if (!n || n.dead || n.rag || !n.bones || !n.bones.head || !n.scanKey) return;
    const d = n.root.position.distanceTo(state.pos), cur = seen.get(n.scanKey);
    if (!cur || d < cur.d) seen.set(n.scanKey, { i, scan: n.scanKey, d: +d.toFixed(1) });
  });
  return [...seen.values()];
};
window.hkR17.faceCam = (i, dist = 0.95, side = 0.12) => {
  const n = npcs[i]; if (!n || !n.bones || !n.bones.head) return null;
  const h = n.bones.head.getWorldPosition(new THREE.Vector3()), yaw = n.root.rotation.y;
  const f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), r = new THREE.Vector3(f.z, 0, -f.x);
  h.y += 0.02;
  const pos = h.clone().addScaledVector(f, dist).addScaledVector(r, side);
  state.fixedCam = { pos: pos.toArray(), look: h.toArray() };
  return { i, scan: n.scanKey, head: h.toArray().map(v => +v.toFixed(2)), pos: pos.toArray().map(v => +v.toFixed(2)) };
};
window.hkR17.mask = (W = 640, H = 360, mode = 'crowd') => {
  const r = renderer, sz = r.getDrawingBufferSize(new THREE.Vector2()), bw = sz.x | 0, bh = sz.y | 0;
  const rt = new THREE.WebGLRenderTarget(bw, bh);
  const black = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, toneMapped: false });
  const SKIP = /hair|brow|lash|beard|scalp|eye|cornea|teeth|tongue|mouth|moisture|tear/i;
  const ids = new Map();
  if (mode === 'trunk') {
    const wl = scene.getObjectByName('Hawkins woodland');
    if (wl) wl.traverse(o => { if (o.isMesh && o.visible && o.material && !(o.material.alphaTest > 0)) ids.set(o, 1); });
  } else npcs.forEach((n, i) => {
    if (!n || !n.root || n.dead) return;
    n.root.traverse(o => {
      if (!o.isMesh || !o.visible) return;
      if (mode === 'face' && SKIP.test(([].concat(o.material)[0] || {}).name || '')) return;
      ids.set(o, Math.min(255, i + 1));
    });
  });
  const keep = { auto: r.autoClear, shadow: r.shadowMap.autoUpdate, bg: scene.background, fog: scene.fog, target: r.getRenderTarget(), tm: r.toneMapping,
    cc: r.getClearColor(new THREE.Color()), ca: r.getClearAlpha(), ovr: scene.overrideMaterial };
  const hidden = [], swapped = [], mats = new Map();
  try {
    r.shadowMap.autoUpdate = false; scene.background = null; scene.fog = null; r.toneMapping = THREE.NoToneMapping;
    r.setRenderTarget(rt); r.setClearColor(0x000000, 1); r.autoClear = true;
    scene.overrideMaterial = black; r.render(scene, camera);
    scene.overrideMaterial = null;
    scene.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.visible && !ids.has(o)) { hidden.push(o); o.visible = false; } });
    for (const [o, id] of ids) {
      let m = mats.get(id);
      if (!m) mats.set(id, m = new THREE.MeshBasicMaterial({ color: new THREE.Color(id / 255, 0, 0), fog: false, toneMapped: false, side: THREE.DoubleSide }));
      swapped.push([o, o.material]); o.material = m;
    }
    r.autoClear = false; r.render(scene, camera);
    const buf = new Uint8Array(bw * bh * 4); r.readRenderTargetPixels(rt, 0, 0, bw, bh, buf);
    const out = new Uint8Array(W * H), counts = {};
    for (let y = 0; y < H; y++) {
      const sy = bh - 1 - Math.min(bh - 1, Math.floor((y + 0.5) * bh / H));
      for (let x = 0; x < W; x++) { const v = buf[(sy * bw + Math.min(bw - 1, Math.floor((x + 0.5) * bw / W))) * 4]; out[y * W + x] = v; if (v) counts[v] = (counts[v] || 0) + 1; }
    }
    let s = ''; for (let k = 0; k < out.length; k += 8192) s += String.fromCharCode.apply(null, out.subarray(k, k + 8192));
    return { w: W, h: H, bw, bh, mode, ids: ids.size, counts, b64: btoa(s) };
  } finally {
    for (const o of hidden) o.visible = true;
    for (const [o, m] of swapped) o.material = m;
    scene.overrideMaterial = keep.ovr; scene.background = keep.bg; scene.fog = keep.fog;
    r.toneMapping = keep.tm; r.shadowMap.autoUpdate = keep.shadow; r.autoClear = keep.auto;
    r.setRenderTarget(keep.target); r.setClearColor(keep.cc, keep.ca);
    rt.dispose(); black.dispose(); mats.forEach(m => m.dispose());
  }
};

function frame() {
  requestAnimationFrame(frame);
  R15T.value = R15_WIND.fixed != null ? R15_WIND.fixed : performance.now() / 1000;   // R15 wind clock (wall time)
  let dt = Math.min(clock.getDelta(), 0.05);
  // hit-stop: freeze the simulation for a couple of frames on a solid connect,
  // which is what makes an impact feel heavy rather than soft
  if (hitStop > 0) { hitStop = Math.max(0, hitStop - dt); dt *= 0.22; }
  if (state.timeScale != null) dt *= state.timeScale;    // 测试用慢动作
  // 序章：自己的场景、灯光、后期，外面的霍金斯整个停住
  // 录制修复：序章 / 关卡里不该被 #worldWait 盖住（直达 ?act1=m03 时世界还在后台建，遮罩原来只在 onWorldReady 撤）；showWorldWait 只在 display 变化时写 style，每帧成本可忽略
  if (pro && pro.active) { showWorldWait(false); pro.frame(dt); return; }
  // 新游戏还停在开始画面：霍金斯不画（马上要进序章，没必要现在编它的着色器）
  if (!started && willSkipWorld) return;
  // 序章先行：霍金斯还在后台建，没建完不画空世界（黑场 + 载入提示，建完自动接上）
  if (!worldReady) { if (started) showWorldWait(true); return; }
  gameTime += dt;
  updateNancyWind();
  updateTK(dt);                     // 念力托举的力 / 肌肉马达，要在物理步进之前施加
  if (cine) cineCam(); else updatePlayer(dt);
  syncRagdolls(dt);                 // 物理步进之后：刚体姿态 → 骨骼，落地伤害 / 特效
  // 在虚空里时外面的世界暂停：不触发任务点，路人 / 枪手也不动
  if (!state.void) { updateStory(dt); updateCombat(dt); }
  animateActor(dt);
  if (!cine && state.fp && !state.freecam && state.running) updateFpCam(dt);
  if (bloodPS) { bloodPS.update(dt); sparkPS.update(dt); dustPS.update(dt); }
  if (window.__shows) for (const m of window.__shows) m.update(dt, 0);
  updateGunFx(dt);
  updateGunfight(dt);
  if (!state.void) drawMinimap();
  // 调试 / 截图：固定机位（state.fixedCam = { pos, look }）
  if (state.fixedCam) { camera.position.set(...state.fixedCam.pos); camera.lookAt(...state.fixedCam.look); camera.updateMatrixWorld(); }
  trackSun();
  woodland.update(camera, daySky.visible);
  groundCover.update(camera.position.x, camera.position.z);
  if (lawnTufts) lawnTufts.update(camera.position.x, camera.position.z);
  if (r17Canopy) r17Canopy.update(camera);   // R17
  if (r18) r18.update(camera);   // R18
  if (r20) r20.update(camera);   // R20
  if (r21) r21.update(camera);   // R21
  if (r22) r22.update(camera, daySky.visible);   // R22 (after R17 / R21: hides their crown layers while on)
  if (r23) r23.update(camera);   // R23 (after R21 / R22: shrub + scatter geometry swaps)
  if (r24) r24.update();   // R24 (after R23: re-asserts its geometry swaps, rescans landmark GLBs; picks s.b25 while R25K is on)
  if (r25) r25.update();
  if (r26) r26.update();   // R26 (late R18 debris / hk:asphalt lookup, first minute)   // R25 (late R18 debris lookup only)
  if (r27) r27.update(camera);   // R27 (carriageway mask follows the camera, receiveShadow per R27K, late R18 / hk:asphalt / r22 mask scan, ablation re-assert)
  if (r28) r28.update();   // R28 (late material pull from R27's registry / hard-surface scan, live grass heights)
  if (r29) r29.update();   // R29 (after R24 / R28: grass geometry swaps re-asserted, R28 ramp height = shown geometry, late material / siding scan)
  if (r30) r30.update();   // R30 (after R29: in-place tuft attribute set per R30KP.grass, late material pull from R29-chained registry)
  if (r31) r31.update();   // R31 (after R30: late pull of R30-chained hk:asphalt materials)
  if (r33) r33.update();
  if (r34) r34.update();
  if (r35) r35.update();
  if (r36) r36.update();
  if (r37) r37.update();
  if (r38) r38.update();
  if (r39) r39.update();
  if (r40) r40.update();
  if (r41) r41.update();
  if (r42) r42.update();
  updateMist(dt);
  if (ISO_Q && !ISO.urlDone && bootReady && scanReady && actor) { ISO.urlDone = true; console.log('[iso] ' + JSON.stringify(isoApply(ISO_Q))); }   // R14 ?iso=
  if (!rtArmed && bootReady && scanReady && actor) {
    // R8b: car / glass / shade programs compile off-screen one variant at a time from here (compileAsync),
    // into the same render target the atmosphere pass draws the scene into
    rtArmed = true;
    outdoorRT.activate({ camera, prepare: fn => atmosphere.prepareShaders(daySky.visible, fn) });
  }
  outdoorRT.update(dt);
  updateHUD(dt);
  if (state.void && voidFx) { updateVoid(dt); voidFx.render(camera); }
  else {
    tkCameraPre();
    daySky.position.copy(camera.position);
    const exposure = renderer.toneMappingExposure;
    if (daySky.visible) renderer.toneMappingExposure = DAY.exposure;
    try {
      atmosphere.render(scene, camera, sun, daySky.visible, 0.55 * woodlandMist);
    } finally {
      renderer.toneMappingExposure = exposure;
      tkCameraPost();
    }
  }
  updateDynRes(dt);
}

// 开放世界的动态分辨率：MX250 / 核显在镇上、林子里掉到 27 帧以下时，渲染分辨率一步步降（最低 0.72 倍），
// 帧率回到 37 以上再升回去。关卡 / 序章开始前恢复原分辨率（它们有自己的动态分辨率）
var owDyn = { base: renderer.getPixelRatio(), p: renderer.getPixelRatio(), t: 0, n: 0, off: /[?&]dynres=0/.test(location.search) };
window.__owDyn = owDyn;
function setDynPR(p) {
  owDyn.p = p; renderer.setPixelRatio(p); atmosphere.resize();
  if (voidFx) voidFx.resize();
}
function updateDynRes(dt) {
  if (owDyn.off || !state.running || gameTime < 6 || state.fixedCam) return;
  owDyn.t += dt; owDyn.n++;
  if (owDyn.t < 1.5) return;
  const f = owDyn.n / owDyn.t; owDyn.t = 0; owDyn.n = 0; owDyn.fps = +f.toFixed(1);
  let p = owDyn.p;
  if (f < 27 && p > owDyn.base * 0.72 + 1e-3) p = Math.max(owDyn.base * 0.72, p - 0.07);
  else if (f > 37 && p < owDyn.base - 1e-3) p = Math.min(owDyn.base, p + 0.07);
  if (p !== owDyn.p) setDynPR(p);
}
function resetDynRes() { if (!owDyn) return; owDyn.t = 0; owDyn.n = 0; if (owDyn.p !== owDyn.base) setDynPR(owDyn.base); }

const startEl = document.getElementById('start');

// ---- 继续游戏：序章检查点 / 关卡进度实时存档 ----
const RESUME_KEY = 'hawkins.season1.resume';
function loadResume() { try { const r = JSON.parse(localStorage.getItem(RESUME_KEY)); return r && (r.k === 'pro' || r.k === 'lv') ? r : null; } catch (e) { return null; } }
function clearResume() { try { localStorage.removeItem(RESUME_KEY); } catch (e) { } }
let _lastResume = '';
setInterval(() => {
  try {
    if (!pro || !pro.active) return;
    const r = pro === window.__pro ? { k: 'pro', cp: pro.cp || 'intro' } : (pro.id ? { k: 'lv', id: pro.id, cp: pro.cp || null } : null);
    if (!r) return;
    const s = JSON.stringify(r);
    if (s !== _lastResume) { _lastResume = s; localStorage.setItem(RESUME_KEY, s); }
  } catch (e) { }
}, 400);
const continueBtn = document.getElementById('continueBtn');
if (continueBtn) {
  if (!DEV && loadResume()) continueBtn.style.display = '';
  continueBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (started) return;
    const r = loadResume();
    started = true;
    startEl.classList.add('hidden');
    state.running = true;
    lockPointer();
    log('引擎启动 — WebGL2 ' + (renderer.capabilities.isWebGL2 ? '已启用' : '未启用'));
    refreshObjective();
    if (DEV || !r) { if (DEV) enterSandbox(); return; }
    if (r.k === 'pro') startPrologue(r.cp || 'intro');
    else startAct1(r.id, r.cp || undefined);
  });
}
startEl.addEventListener('click', () => {
  if (!started) {
    started = true;
    startEl.classList.add('hidden');
    state.running = true;
    lockPointer();
    log('引擎启动 — WebGL2 ' + (renderer.capabilities.isWebGL2 ? '已启用' : '未启用'));
    refreshObjective();
    // 新游戏从序章开始（存档里还什么都没做过）
    if (DEV) { enterSandbox(); return; }
    if (!story.done.has('m00') && story.done.size === 0) { startPrologue(); return; }
    const avail = availableMissions(story.done);
    log(avail.length
      ? `有 ${avail.length} 个任务可接 — 按 Z 在地图上选一个`
      : '第一季已完结 — 在霍金斯随便逛');
  }
});

// =========================================================================
//  开发者模式：作弊码 root → 沙盒（不做序章 / 剧情，自由逛，随时换人，地图上任何章节都能直接点开玩）
//  打开输入框：开始界面「开发者模式」按钮 · 游戏里 F2 或 ` 键 · 手机上长按左上角地名 1 秒
//  作弊码：root（开）  unroot（关）
// =========================================================================
(() => {
  const css = document.createElement('style');
  css.textContent = `
    #devBtn{margin:10px auto 0;font-size:12px;letter-spacing:2px;color:#9fb6c6;cursor:pointer;user-select:none;display:block;width:fit-content;
      border:1px dashed rgba(120,180,220,.3);border-radius:4px;padding:6px 16px}
    #devBtn:hover{color:#bfe9ff}
    #devBox{position:fixed;left:50%;top:22%;transform:translateX(-50%);z-index:80;display:none;
      width:min(86vw,360px);padding:16px 18px 14px;background:rgba(8,12,18,.94);border:1px solid rgba(127,212,255,.45);
      border-radius:8px;box-shadow:0 10px 40px rgba(0,0,0,.6);font-family:inherit;color:#cfe3f0}
    #devBox.on{display:block}
    #devBox .dvT{font-size:13px;letter-spacing:4px;color:#7fd4ff;margin-bottom:10px}
    #devInput{width:100%;box-sizing:border-box;font:16px/1.4 Consolas,monospace;padding:9px 10px;color:#eaf6ff;
      background:#0d1620;border:1px solid rgba(127,212,255,.35);border-radius:4px;outline:none}
    #devMsg{margin-top:8px;font-size:12px;color:#8fa4b8;min-height:17px}
    #devBox .dvRow{display:flex;gap:10px;margin-top:10px}
    #devBox .dvB{flex:1;text-align:center;padding:8px 0;font-size:13px;border-radius:4px;cursor:pointer;
      border:1px solid rgba(127,212,255,.35);background:rgba(20,34,48,.7)}
    #devBadge{position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:44;display:none;pointer-events:none;
      font:600 11px/1 Consolas,monospace;letter-spacing:2px;color:#0b1015;background:#7fd4ff;padding:4px 8px;border-radius:3px;opacity:.85}
    body.devmode #devBadge{display:block}
    body.prologue #devBadge,body.level #devBadge{display:none}`;
  document.head.appendChild(css);
  const box = document.createElement('div');
  box.id = 'devBox';
  box.innerHTML = '<div class="dvT">开发者模式</div>' +
    '<input id="devInput" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="输入作弊码">' +
    '<div id="devMsg">输入作弊码后回车</div>' +
    '<div class="dvRow"><div class="dvB" id="devOk">确定</div><div class="dvB" id="devClose">关闭</div></div>';
  document.body.appendChild(box);
  const badge = document.createElement('div'); badge.id = 'devBadge'; badge.textContent = 'DEV · 沙盒';
  document.body.appendChild(badge);
  const btn = document.createElement('div'); btn.id = 'devBtn'; btn.textContent = '开发者模式';
  const chap = document.getElementById('chapterBtn');
  if (chap && chap.parentNode) chap.parentNode.insertBefore(btn, chap.nextSibling);
  const input = box.querySelector('#devInput'), msg = box.querySelector('#devMsg');
  document.body.classList.toggle('devmode', DEV);

  function open() {
    if (document.pointerLockElement) document.exitPointerLock();
    for (const k in keys) keys[k] = false;
    box.classList.add('on'); input.value = '';
    msg.textContent = DEV ? '当前：沙盒模式（输入 unroot 关闭）' : '输入作弊码后回车';
    setTimeout(() => input.focus(), 30);
  }
  function close() { box.classList.remove('on'); input.blur(); }
  function submit() {
    const code = input.value.trim().toLowerCase();
    if (code === 'root') {
      setDev(true);
      msg.textContent = started ? '已开启沙盒模式' : '已开启 — 点击开始直接进沙盒（不放序章）';
      setTimeout(close, 900);
    } else if (code === 'unroot') {
      setDev(false); msg.textContent = '已关闭开发者模式'; setTimeout(close, 900);
    } else { msg.textContent = '作弊码无效'; input.select(); }
  }
  btn.addEventListener('click', e => { e.stopPropagation(); open(); });
  btn.addEventListener('touchend', e => { e.preventDefault(); e.stopPropagation(); open(); }, { passive: false });
  for (const [id, fn] of [['devOk', submit], ['devClose', close]]) {
    const b = box.querySelector('#' + id);
    b.addEventListener('click', e => { e.stopPropagation(); fn(); });
    b.addEventListener('touchend', e => { e.preventDefault(); e.stopPropagation(); fn(); }, { passive: false });
  }
  box.addEventListener('click', e => e.stopPropagation());
  box.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
  // 捕获阶段：输入框里打字时游戏完全收不到按键（不然打 r / o / t 会开菜单、刷枪手）
  addEventListener('keydown', e => {
    if (e.target === input) {
      e.stopImmediatePropagation();
      if (e.key === 'Enter') { e.preventDefault(); submit(); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
      return;
    }
    if ((e.code === 'F2' || e.code === 'Backquote') && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); box.classList.contains('on') ? close() : open(); }
  }, true);
  addEventListener('keyup', e => { if (e.target === input) e.stopImmediatePropagation(); }, true);
  // 手机：长按左上角地名 1 秒
  const tl = document.getElementById('hud-tl');
  if (tl) {
    let t = 0;
    tl.style.pointerEvents = 'auto';
    tl.addEventListener('touchstart', () => { clearTimeout(t); t = setTimeout(open, 1000); }, { passive: true });
    for (const ev of ['touchend', 'touchcancel', 'touchmove']) tl.addEventListener(ev, () => clearTimeout(t), { passive: true });
  }
  window.__dev = { open, close, set: setDev };
})();

function setDev(on) {
  DEV = !!on;
  try { DEV ? localStorage.setItem('hawkins.dev', '1') : localStorage.removeItem('hawkins.dev'); } catch (e) { /* private mode */ }
  document.body.classList.toggle('devmode', DEV);
  if (!DEV) { log('开发者模式已关闭 — 回到剧情'); const nc = nextMission(story.done); story.marker = nc ? { x: nc.marker.x, z: nc.marker.z, label: nc.marker.label, missionId: nc.id } : null; refreshObjective(); return; }
  if (!started) {                             // 开始界面：点「点击开始」时直接进沙盒
    // 新游戏本来不画霍金斯（要进序章）：现在要进沙盒了，趁还在开始界面把霍金斯的着色器编好
    if (willSkipWorld && bootReady) { willSkipWorld = false; whenWorld(() => warmHawkinsShaders()); }
    return;
  }
  if (pro && pro.active) { pro.dispose(); return; }   // 序章 / 关卡里：退出到霍金斯（onExit 里不再接下一关）
  enterSandbox();
}
function enterSandbox() {
  story.done.add('m00'); saveStory();
  story.busy = false;
  story.marker = null; refreshObjective();
  state.showMap = true; mm.style.display = '';
  log('开发者模式 · 沙盒：自由逛霍金斯 · R / 「换人」切换角色 · Z 地图点任意章节直接玩');
}

// Debug hook: lets an external driver (cdp.js) place the camera for
// verification screenshots without touching the game loop.
window.__game = {
  state, camera, scene, renderer,
  // 外部截图脚本要等这个：window.__game 在模块加载时就有了，比真人模型载完早得多
  get ready() { return bootReady && scanReady && !!actor; },
  get actorScanned() { return !!actor && !actor.mesh?.userData?.baseColors; },
  // 霍金斯布局（hawkins-map.js）测试钩子：布局统计、地图/世界对齐校验、地点坐标
  hawkinsMap: {
    info: () => ({ ...HMAP.info(), world: hk ? hk.stats() : null }),
    alignCheck: () => (hk ? hawkinsAlignCheck(hk, [buildingRoot]) : null),
    rt: () => outdoorRT.info(),              // R4 fake-RT tier / cost
    warm: () => globalThis.__warm || null,   // R9 boot pre-compile records (live: __warm.live)
    terrain: () => (terrain ? terrain.relief : null),
    slopeLimit: () => (terrain ? terrain.slopeLimit : null),   // R12 boot slope cap record (forest-terrain.js limitSlope)
    places: HMAP.PLACES, map: HMAP,
    get hk() { return hk; },
  },
  // 念力测试钩子
  get tk() { return { on: TK.on, held: TK.held ? npcs.indexOf(TK.held) : -1, obj: TK.obj ? loose.list().indexOf(TK.obj) : -1, cand: TK.cand ? npcs.indexOf(TK.cand) : -1, holdT: TK.holdT }; },
  loose: () => loose,
  surfaceY: (x, z) => surfaceY(x, z),
  attackPress,
  toggleTK, tkClick,
  // 虚空测试钩子
  get voidState() { return { on: !!state.void, busy: !!state.voidBusy, ripples: voidFx ? voidFx.ripples : 0,
    pos: state.pos.toArray().map(v => +v.toFixed(2)), inVoidScene: !!(voidFx && actor && actor.root.parent === voidFx.scene) }; },
  enterVoid, leaveVoid,
  // 体态校正测试：on=false 关掉（对比用）；返回每个人当前的前倾 / 视线角度
  posture(on) {
    const all = [actor && actor.motion, ...npcs.map(n => n.motion)].filter(Boolean);
    if (on != null) for (const m of all) m.postureOn = on;
    return {
      actor: actor && actor.motion ? { hero: actor.hero, now: actor.motion.measure(), calib: actor.motion.info.posture } : null,
      npcs: npcs.filter(n => n.motion && !n.rag).map(n => n.motion.measure()),
    };
  },
  get heroMenu() { return heroMenuOpen(); },
  get actionMenu() { return actionMenuOpen(); },
  // 测试：把某个模型摆到正前方 d 米处（看身高 / 朝向 / 贴地），返回量出来的身高
  showModel(key, d = 2.5, side = 0) {
    const s = bindScanned(key);
    if (!s) return null;
    const root = new THREE.Group();
    root.add(s.model);
    const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
    const x = state.pos.x + fx * d + Math.cos(state.yaw) * side, z = state.pos.z + fz * d - Math.sin(state.yaw) * side;
    root.position.set(x, surfaceY(x, z), z);
    root.rotation.y = Math.atan2(-fx, -fz);
    root.name = '__show_' + key;
    scene.add(root);
    const mo = createHeroMotion(s.model, scanCache.get(key).scene, s.mixamo ? 'mixamo' : 'scan', { randomPhase: true });
    if (mo) { root.userData.motion = mo; (window.__shows = window.__shows || []).push(mo); }
    root.updateMatrixWorld(true);
    const head = s.bones.head.getWorldPosition(new THREE.Vector3()).y - root.position.y;
    const box = new THREE.Box3().setFromObject(root);
    return { mixamo: s.mixamo, headY: +head.toFixed(2), minY: +(box.min.y - root.position.y).toFixed(2), maxY: +(box.max.y - root.position.y).toFixed(2), motion: !!mo };
  },
  // 枪战测试钩子
  toggleGunman, spawnGunman, revivePlayer,
  get gunLog() { return gunLog; },
  get gunFx() { return gunFxStats(); },
  get gunmen() { return npcs.filter(n => n.isGunman).map(n => ({ hp: Math.round(n.hp), rag: n.ragState, armed: !!n.gun,
    aiming: !!(n.gun && n.gun.aiming), ammo: n.gun ? n.gun.ammo : 0, aimW: n.motion ? +n.motion.overlayWeight.toFixed(2) : 0,
    los: n.gun ? n.gun.los : null, pos: n.root.position.toArray().map(v => +v.toFixed(2)),
    gunPos: n.gun ? n.gun.mesh.position.toArray().map(v => +v.toFixed(2)) : null })); },
  get down() { return { down: !!player.down, rag: !!player.rag, hp: Math.round(player.hp), limp: +(player.limp || 0).toFixed(2) }; },
  get debris() { return debrisCount(); },
  get woodland() { return woodland; },
  get hand() { return { hand: +(player.hand || 0).toFixed(1), hp: +player.hp.toFixed(1), pain: +(actor?.handPain || 0).toFixed(2) }; },
  // 测试：站到一棵树正南 / 一栋楼东墙跟前，面朝它
  standAtTree(k = 0) {
    const list = treeSpots.filter(t => (t.radius || 0) >= 0.4
      && !buildings.some(b => t.x > b.minX - 3 && t.x < b.maxX + 3 && t.z > b.minZ - 3 && t.z < b.maxZ + 3));
    const t = list[k % list.length];
    this.teleport(t.x, t.z + (t.radius || 0.3) + 0.62);
    state.yaw = 0; state.pitch = -0.05;
    return { x: t.x, z: t.z, r: t.radius };
  },
  standAtWall(k = 0) {
    const b = buildings.filter(b => b.h > 3 && b.maxX - b.minX > 6)[k];
    const z = (b.minZ + b.maxZ) / 2;
    this.teleport(b.maxX + 0.75, z);
    state.yaw = Math.PI / 2; state.pitch = -0.05;
    return { x: b.maxX, z, h: b.h };
  },
  ragState() {
    return npcs.map(n => ({ st: n.ragState, hp: Math.round(n.hp), dead: n.dead, gone: !!n.gone, rising: !!n.rising,
      last: n.lastThrow || null, c: n.rag ? n.rag.center().toArray().map(v => +v.toFixed(2)) : null,
      root: n.root.position.toArray().map(v => +v.toFixed(2)) }));
  },
  tkProbe, tkDmgSelfTest, tkPredict, physProbe: physics.probe, physTrace: physics.trace, physTraceDump: physics.traceDump,
  setPhysicsRate: physics.setPhysicsRate, meleeProbe: o => meleeArena.probe(o), meleeLog,
  physDrainGroups: physics.drainGroups, meleeResetStats: () => meleeArena.resetStats(),
  // 把第 i 个路人摆到南希正前方 d 米处（满血、站立）
  placeNPC(i, d = 5, side = 0) {
    const n = npcs[i];
    if (!n) return false;
    if (n.rag) { n.rag.destroy(); n.rag = null; }
    if (TK.held === n) TK.held = null;
    const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
    const x = state.pos.x + fx * d + Math.cos(state.yaw) * side, z = state.pos.z + fz * d - Math.sin(state.yaw) * side;
    n.root.position.set(x, surfaceY(x, z), z);
    n.root.rotation.set(0, Math.atan2(-fx, -fz), 0);
    n.root.visible = true; n.gone = false; n.dead = false; n.hp = n.maxHp; n.ragState = null; n.rising = null;
    meleeArena.reset(n.combat);
    n.hostile = false; n.vel.set(0, 0, 0); n.deadT = 0; n.home.set(x, 0, z); n.wander.set(x, 0, z); n.wanderT = n.t + 99;
    n.mesh.traverse?.(o => { if (o.material) o.material.opacity = 1; });
    return true;
  },
  get npcs() { return npcs; },
  spawnCombatDuel, clearCombatDuel,
  get combatDuel() { return worldDuel; },
  observeCombat(fn) { if (DEV) combatObserver = typeof fn === 'function' ? fn : null; },
  get buildings() { return buildings; },
  get treeSpots() { return treeSpots; },
  get physReady() { return physReady; },
  get player() { return player; },
  get actor() { return actor; },
  look(x, z, yaw, pitch, y) {
    state.freecam = true;
    state.pos.set(x, surfaceY(x, z), z);
    state.vel.set(0, 0, 0);
    state.yaw = yaw; state.pitch = pitch ?? -0.05;
    camera.position.set(x, y ?? state.pos.y + EYE, z);
    camera.rotation.set(state.pitch, state.yaw, 0, 'YXZ');
  },
  // park the camera behind the player facing a world point, then swing
  // aimAt/teleport must move the Rapier capsule too: state.pos alone is only
  // read, and the controller's answer would snap the player straight back.
  teleport(x, z, y = surfaceY(x, z)) {
    state.freecam = false;
    state.pos.set(x, y, z);
    state.vel.set(0, 0, 0);
    if (physReady) physics.setPlayerPosition(x, y, z);
    if (actor) actor.root.position.copy(state.pos);
    return { x, y, z };
  },
  aimAt(x, z) {
    return this.teleport(x, z);
  },
  faceNPC(i = 0) {
    const n = npcs[i];
    if (!n) return null;
    const dx = n.root.position.x - state.pos.x;
    const dz = n.root.position.z - state.pos.z;
    state.yaw = Math.atan2(-dx, -dz);
    return { x: n.root.position.x, z: n.root.position.z, hp: n.hp };
  },
  melee() { doMelee(); return npcs.map(n => ({ hp: Math.round(n.hp), dead: n.dead })); },
  npcState() {
    return npcs.map(n => ({
      hp: Math.round(n.hp), dead: n.dead,
      x: +n.root.position.x.toFixed(2), z: +n.root.position.z.toFixed(2),
      y: +n.root.position.y.toFixed(2), stagger: +n.stagger.toFixed(2),
    }));
  },
  playerHp() { return Math.round(player.hp); },
  // story hooks, used by the verification drivers
  get story() { return story; },
  fpTune: FP_TUNE,
  get hero() { return story.hero; },
  get cineStandIn() { return cine ? cine.standIn : null; },
  get cineTalking() { return cine ? cine.talking : null; },
  // 眨眼自检（face-life 的 debug：stats.perMin / minGap / maxGap / dblBusy …）；heroFaceReset() 清零后再量
  get heroFace() { return actor && actor.faceLife ? actor.faceLife.debug : null; },
  heroFaceReset() { if (actor && actor.faceLife) actor.faceLife.resetStats(); },
  get THREE() { return THREE; },
  face: { attachFace, updateFace, applyGesture, setBoneDelta, addBoneDelta, computePoseAxes },
  missions: MISSIONS, acts: ACTS,
  switchHero, cycleHero, playChapter, openMap, closeMap, availableMissions,
  // perf hooks for the profiling driver: time each loop step in isolation
  perf: {
    updatePlayer: (dt = 0.016) => { const t = performance.now(); updatePlayer(dt); return performance.now() - t; },
    updateStory: (dt = 0.016) => { const t = performance.now(); updateStory(dt); return performance.now() - t; },
    drawMinimap: () => { const t = performance.now(); drawMinimap(); return performance.now() - t; },
    cullVegetation: () => { const t = performance.now(); cullVegetation(); return performance.now() - t; },
    updateCombat: (dt = 0.016) => { const t = performance.now(); updateCombat(dt); return performance.now() - t; },
    animateActor: (dt = 0.016) => { const t = performance.now(); animateActor(dt); return performance.now() - t; },
  },
  markMission(id) {
    const c = MISSIONS.find(x => x.id === id);
    if (!c) return null;
    story.marker = { x: c.marker.x, z: c.marker.z, label: c.marker.label, missionId: c.id };
    refreshObjective();
    return story.marker;
  },
  markChapter(id) { return this.markMission(id); },
  resetStory() {
    story.done.clear();
    story.marker = null;
    saveStory();
    if (actor && actor.hero !== 'mike') switchHero('mike'); else story.hero = 'mike';
    refreshObjective();
  },
};

// =========================================================================
//  CHAPTER SELECT
// =========================================================================
const chaptersEl = $('chapters');
const chapterListEl = $('chapterList');

function renderChapterList() {
  chapterListEl.innerHTML = '';
  const total = MISSIONS.length;
  const doneN = story.done.size;
  const head = document.createElement('div');
  head.className = 'act';
  head.innerHTML = `<span class="ttl">第一季</span><span class="meta">${doneN} / ${total} 完成</span>`;
  chapterListEl.appendChild(head);
  for (const act of ACTS) {
    const list = MISSIONS.filter(m => m.act === act);
    const actDone = list.filter(m => story.done.has(m.id)).length;
    const h = document.createElement('div');
    h.className = 'act';
    h.innerHTML = `<span class="ttl">${act}</span><span class="meta">${actDone} / ${list.length}</span>`;
    chapterListEl.appendChild(h);
    for (const c of list) {
      const done = story.done.has(c.id);
      const open = missionUnlocked(c, story.done);   // 解锁限制暂时关掉（story.js ALL_UNLOCKED），已完成的也能重玩
      const row = document.createElement('div');
      row.className = 'row' + (done ? ' done' : '') + (open ? ' open' : '');
      row.innerHTML = `<span class="num">${c.id.slice(1)}</span>`
        + `<span class="ttl">${c.title}</span>`
        + `<span class="meta">${done ? '已完成 · 重玩'
            : open ? `主角 ${HEROES[c.hero] ? HEROES[c.hero].name : '—'}`
            : '未解锁'}</span>`;
      if (c.prologue) {
        // 序章随时可以重玩（不管完成没有）
        row.className = 'row open' + (done ? ' done' : '');
        row.querySelector('.meta').textContent = done ? '已完成 · 重玩' : '主角 十一';
        row.addEventListener('click', () => { closeChapters(); if (!started) { started = true; startEl.classList.add('hidden'); state.running = true; } startPrologue(); });
      } else if (open) {
        row.addEventListener('click', () => {
          closeChapters();
          // 有独立关卡的任务直接进关卡（不用再走到地图标记处）
          if (hasLevel(c.id)) { if (!started) { started = true; startEl.classList.add('hidden'); state.running = true; } startAct1(c.id); return; }
          switchHero(c.hero);
          story.marker = { x: c.marker.x, z: c.marker.z, label: c.marker.label, missionId: c.id };
          refreshObjective();
          log(`已定位：${c.title} — 走到标记处触发`);
        });
      }
      chapterListEl.appendChild(row);
    }
  }
}

function openChapters() {
  if (story.busy) return;
  renderChapterList();
  chaptersEl.classList.add('on');
  document.exitPointerLock?.();
}

function closeChapters() {
  chaptersEl.classList.remove('on');
  if (state.running) lockPointer();
}

$('chapterBtn').addEventListener('click', e => { e.stopPropagation(); openChapters(); });
$('chapterClose').addEventListener('click', () => closeChapters());
$('endAgain').addEventListener('click', () => { $('endcard').classList.remove('on'); location.reload(); });

// =========================================================================
//  动作菜单（按 R）：南希的动捕动作，数字键或点击选择
// =========================================================================
let actionMenuEl = null;
function actionMenuOpen() { return !!actionMenuEl && actionMenuEl.classList.contains('on'); }
function buildActionMenu() {
  const st = document.createElement('style');
  st.textContent =
    '#actionMenu{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:50;display:none;'
    + 'min-width:260px;padding:14px 16px 10px;border-radius:10px;background:rgba(6,9,13,.88);'
    + 'border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);color:#e8edf2;'
    + 'font:14px/1.5 "Microsoft YaHei",system-ui,sans-serif;user-select:none}'
    + '#actionMenu.on{display:block}'
    + '#actionMenu h3{margin:0 0 8px;font-size:15px;letter-spacing:2px;color:#ffd37a}'
    + '#actionMenu .row{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:6px;cursor:pointer}'
    + '#actionMenu .row:hover{background:rgba(255,255,255,.09)}'
    + '#actionMenu .row.off{opacity:.35;cursor:default}'
    + '#actionMenu kbd{display:inline-block;min-width:20px;text-align:center;padding:1px 5px;border-radius:4px;'
    + 'background:rgba(255,255,255,.12);font:12px/1.4 monospace}'
    + '#actionMenu .tip{margin-top:6px;font-size:12px;color:#8fa3b3}';
  document.head.appendChild(st);
  actionMenuEl = document.createElement('div');
  actionMenuEl.id = 'actionMenu';
  document.body.appendChild(actionMenuEl);
}
function openActionMenu() {
  if (story.busy) return;
  if (!actor || !actor.motion) {
    log('这个角色的动作没载入成功');
    return;
  }
  if (!actionMenuEl) buildActionMenu();
  const acts = actor.motion.actions;
  actionMenuEl.innerHTML = '<h3>选择动作</h3>' + acts.map((a, i) =>
    `<div class="row${a.ok ? '' : ' off'}" data-i="${i}"><kbd>${i + 1}</kbd><span>${a.name}</span></div>`).join('')
    + '<div class="tip">数字键 / 点击选择 · Q 或 Esc 关闭 · 走动会打断动作</div>';
  actionMenuEl.querySelectorAll('.row').forEach(r => r.addEventListener('click', ev => {
    ev.stopPropagation();
    playAction(+r.dataset.i);
  }));
  actionMenuEl.classList.add('on');
  document.exitPointerLock?.();
}
function closeActionMenu() {
  if (!actionMenuOpen()) return;
  actionMenuEl.classList.remove('on');
  if (state.running) lockPointer();
}
function playAction(i) {
  const def = HERO_ACTIONS[i];
  closeActionMenu();
  if (!def || !actor || !actor.motion) return;
  if (actor.motion.play(def.id)) log(`动作：${def.name}`);
  else log(`动作「${def.name}」没载入成功`, 'err');
}

// ---- R：选人菜单（直接点名换成谁，不用 Tab 一个个轮）----
let heroMenuEl = null;
function heroMenuOpen() { return !!heroMenuEl && heroMenuEl.classList.contains('on'); }
function openHeroMenu() {
  if (story.busy || player.down) return;
  closeActionMenu();
  if (!heroMenuEl) {
    if (!actionMenuEl) buildActionMenu();          // 复用动作菜单的样式
    const st = document.createElement('style');
    st.textContent = '#heroMenu{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:50;display:none;'
      + 'min-width:340px;padding:14px 16px 10px;border-radius:10px;background:rgba(6,9,13,.9);'
      + 'border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);color:#e8edf2;'
      + 'font:14px/1.5 "Microsoft YaHei",system-ui,sans-serif;user-select:none}'
      + '#heroMenu.on{display:block}'
      + '#heroMenu h3{margin:0 0 8px;font-size:15px;letter-spacing:2px;color:#ffd37a}'
      + '#heroMenu .row{display:flex;align-items:flex-start;gap:10px;padding:7px 8px;border-radius:6px;cursor:pointer}'
      + '#heroMenu .row:hover{background:rgba(255,255,255,.09)}'
      + '#heroMenu .row.cur{background:rgba(255,211,122,.12);cursor:default}'
      + '#heroMenu .nm{font-weight:600}#heroMenu .bl{font-size:12px;color:#8fa3b3}'
      + '#heroMenu kbd{display:inline-block;min-width:20px;text-align:center;padding:1px 5px;margin-top:2px;border-radius:4px;'
      + 'background:rgba(255,255,255,.12);font:12px/1.4 monospace}'
      + '#heroMenu .tip{margin-top:6px;font-size:12px;color:#8fa3b3}';
    document.head.appendChild(st);
    heroMenuEl = document.createElement('div');
    heroMenuEl.id = 'heroMenu';
    document.body.appendChild(heroMenuEl);
  }
  heroMenuEl.innerHTML = '<h3>选择角色</h3>' + HERO_ORDER.map((k, i) => {
    const h = HEROES[k], cur = actor && actor.hero === k;
    return `<div class="row${cur ? ' cur' : ''}" data-i="${i}"><kbd>${i + 1}</kbd><div>`
      + `<div class="nm" style="color:${h.color || '#fff'}">${h.full}${cur ? '（当前）' : ''}</div><div class="bl">${h.blurb}</div></div></div>`;
  }).join('') + '<div class="tip">数字键 / 点击选择 · R 或 Esc 关闭 · Tab / Alt 依次轮换</div>';
  heroMenuEl.querySelectorAll('.row').forEach(r => r.addEventListener('click', ev => { ev.stopPropagation(); pickHero(+r.dataset.i); }));
  heroMenuEl.classList.add('on');
  document.exitPointerLock?.();
}
function closeHeroMenu() {
  if (!heroMenuOpen()) return;
  heroMenuEl.classList.remove('on');
  if (state.running) lockPointer();
}
function pickHero(i) {
  const k = HERO_ORDER[i];
  closeHeroMenu();
  if (!k) return;
  if (actor && actor.hero === k) { log(`已经是${HEROES[k].full}了`); return; }
  switchHero(k);
}

// 单击 Ctrl（按下再松开，中间没按别的键、没点鼠标）切换第一 / 第三人称，和 G 一样。
// 必须是“单击”：Ctrl+W 之类的组合键不能误触发。
let ctrlTap = false;
addEventListener('keydown', e => {
  if (e.key === 'Control') { if (!e.repeat) ctrlTap = true; return; }
  ctrlTap = false;
}, true);
addEventListener('mousedown', () => { ctrlTap = false; }, true);
addEventListener('keyup', e => {
  if (e.key !== 'Control') return;
  const tap = ctrlTap;
  ctrlTap = false;
  if (!tap || !state.running || story.busy || mapOpen || player.down) return;
  if (pro && pro.active) return;
  if (chaptersEl.classList.contains('on') || actionMenuOpen() || heroMenuOpen()) return;
  toggleView();
}, true);

// 单击 Alt（按下再松开，中间没按别的键）切换主角，和 Tab 一样。判断“单击”
// 是为了 Alt+Tab 切窗口时不误触发。任务选择用屏幕上的「章节选择」按钮。
let altTap = false;
addEventListener('keydown', e => {
  if (e.key === 'Alt') {
    e.preventDefault();               // 别让浏览器把焦点挪到它的菜单栏
    if (!e.repeat) altTap = true;
    return;
  }
  altTap = false;                     // Alt 按住期间按了别的键：是组合键，不算单击
}, true);
addEventListener('keyup', e => {
  if (e.key !== 'Alt') return;
  e.preventDefault();
  const tap = altTap;
  altTap = false;
  if (!tap || !state.running || story.busy || mapOpen) return;
  if (pro && pro.active) return;
  if (chaptersEl.classList.contains('on') || actionMenuOpen() || heroMenuOpen()) return;
  cycleHero();
}, true);
// 窗口失焦（比如 Alt+Tab 切出去）时收不到 keyup：清掉所有按住的键，
// 否则回来时角色会一直自己往前走
addEventListener('blur', () => {
  altTap = false; ctrlTap = false;
  for (const k in keys) keys[k] = false;
});

boot().then(async () => {
  applyPalette(DAY);
  refreshObjective();
  // default waypoint: the next unfinished chapter, so a fresh player has a
  // direction without opening the map first
  setDefaultMarker();
  const qs = new URLSearchParams(location.search);
  // willSkipWorld 在 boot() 开头就判定了（新游戏 / 直接进序章、第一幕）：那条路上霍金斯在后台建，建完之前一帧都不画
  if (!willSkipWorld) {
    statusEl.textContent = '编译着色器…';
    await warmHawkinsShaders();
    statusEl.textContent = '就绪 — 点击开始';
  }
  bootReady = true;
  bootMark('coreReady', 'coreMs');
  // ?prologue=1 直接进序章（&from=trial / corridor / outside / slope 从检查点开始）
  if (qs.get('act1')) { started = true; startEl.classList.add('hidden'); state.running = true; startAct1(qs.get('act1'), qs.get('from') || undefined); }
  else if (qs.get('prologue') === '1') { started = true; startEl.classList.add('hidden'); state.running = true; startPrologue(qs.get('from') || 'intro'); }
  else if (pendingPrologue) startPrologue(pendingPrologue);
  frame();
  if (willSkipWorld) buildWorldInBackground();
  if (new URLSearchParams(location.search).get('autostart') === '1') {
    started = true;
    startEl.classList.add('hidden');
    state.running = true;
    log('引擎启动 — WebGL2 ' + (renderer.capabilities.isWebGL2 ? '已启用' : '未启用'));
    refreshObjective();
    if (DEV && qs.get('duel') === '1') spawnCombatDuel();
  }
}).catch(err => {
  console.error(err);
  log('载入失败: ' + err.message, 'err');
  log(String(err.stack || '').split('\n').slice(0, 3).join(' ⟵ '), 'err');
  statusEl.textContent = '载入失败: ' + err.message;
});
