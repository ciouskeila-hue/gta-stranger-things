// R27 gate (combat_overhaul/outdoor_aaa/brief_r27.md). Own tiny module (no import cycle: r22-trees / r27-look read it).
// R27 builds on R26: ?r27=0 (or ?r26=0 / ?r25=0 / ?r24=0 / ?r23=0) at boot = R27 not installed / injected anywhere (exact R26 programs).
// Live A/B: window.hkR27(0|1) sets R27U; shaders read R27K = hkR27 x hkR26 x hkR25 x hkR24 x hkR23 (getter, read by three at upload).
// R27_ABL: street white-spot ABLATION switches (capture only; work with hkR27 on or off, 0 = no effect = exact R26 / R27 output):
//   road = asphalt albedo detail replaced by one flat grey at the median level (0.20 linear),
//   rough = asphalt roughness 1 (the OLD 'roadSpec': GGX / IBL lobe, R20 env at its 0.95..1 tail and R10 FRESNEL_OUT all stay),
//   spec = TRUE asphalt specular removal: final colour = reflectedLight direct + indirect diffuse + emissive, written right
//          after the output chunk so it beats every pre-output hook (GGX sun, IBL, R10 wet spec / FRESNEL_OUT, R20 env)
//          whatever the hook order (cost: R20 bounce GI on the asphalt goes too).
import { R26_ON, R26K } from './r26-gate.js';
const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R27_ON = R26_ON && Q.get('r27') !== '0';
export const R27U = { value: R27_ON ? 1 : 0 };   // user switch (hkR27)
export const R27K = { get value() { return R27_ON ? R27U.value * R26K.value : 0; }, set value(v) {} };   // effective = uniform hkR27
export const R27_ABL = { road: { value: 0 }, spec: { value: 0 }, rough: { value: 0 } };
export const R27_DECL = '#ifndef R27_UNI\n#define R27_UNI\nuniform float hkR27;\n#endif\n';
