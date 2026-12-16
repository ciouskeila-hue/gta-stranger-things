// R30 gate (combat_overhaul/outdoor_aaa/brief_r30.md). Own tiny module (no import cycle: r30-look / game.js / forest-atmosphere read it).
// R30 builds on R29: ?r30=0 (or ?r29=0 / ?r28=0 / ... / ?r23=0) at boot = R30 not installed / injected anywhere (R29 programs;
// the composite keeps its '#ifdef R30_POST' text but the define is never set = R29 output, bit for bit).
// Live A/B: window.hkR30(0|1) sets R30U; shaders read R30K = hkR30 x hkR29 x hkR28 x ... (getter, read by three at upload).
// R30P = per-part switches (capture attribution, 1 = on):
//   road   (hk:asphalt: R29 dark-side lift + R15 x1.40 aggregate speckle replaced by a dark-biased 2-4 cm / 8-12 cm grain on the
//           pre-R28 albedo, bright cap 1.16 x the grain-free albedo, warm neutral grey-brown tint, grain-driven roughness / normal /
//           specular instead of one even sheen), deblue (composite: horizontal blue-cast ground >= 0.9 m below the eye -> warm
//           neutral before the grade, R14b saturation boost x0.2 and R15 teal shadow split off there),
//   lawn   (composite: horizontal green ground below the eye -> R15 green-to-straw shift x0.40 / x0.25, desat 0.70 -> 0.80, lit
//           highlight knee 0.22 / 0.40 = lit lawn hue ~74 -> ~86, sat 0.33 -> 0.42, L <= ~140),
//   pale   (litter / cap / veg / stone: R29 x0.72 + knee 0.035 replaced by a lawn-olive blend + knee 0.09 / 0.45; litter / cap
//           instances thinned 35 %), ground (Hawkins lawn: R29 near-black leaf drift / single leaf tone -> mid olive-brown, tuft
//           self-shadow 0.85 -> 0.50 = fewer dark blotches), grass (R29 tuft geometry rebuilt in place: 16 blades x 2 segments =
//           64 tris instead of 108, lite 8 x 2 = 32 instead of 60).
import { R29_ON, R29K } from './r29-gate.js';
const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R30_ON = R29_ON && Q.get('r30') !== '0';
export const R30U = { value: R30_ON ? 1 : 0 };   // user switch (hkR30)
export const R30K = { get value() { return R30_ON ? R30U.value * R29K.value : 0; }, set value(v) {} };
export const R30_PARTS = ['road', 'deblue', 'lawn', 'pale', 'ground', 'grass'];
export const R30P = Object.fromEntries(R30_PARTS.map(p => [p, { value: 1 }]));
export const R30KP = Object.fromEntries(R30_PARTS.map(p => [p, { get value() { return R30K.value * R30P[p].value; }, set value(v) {} }]));
export const R30_DECL = '#ifndef R30_UNI\n#define R30_UNI\nuniform float hkR30;\n#endif\n';
