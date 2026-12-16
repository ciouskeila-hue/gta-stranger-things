// R26 gate (combat_overhaul/outdoor_aaa/brief_r26.md). Own tiny module (no import cycle: r22-trees / r24-look / r26-look read it).
// R26 builds on R25: ?r26=0 (or ?r25=0 / ?r24=0 / ?r23=0) at boot = R26 not installed / injected anywhere (exact R25 programs).
// Live A/B: window.hkR26(0|1) sets R26U; shaders read R26K = hkR26 x hkR25 x hkR24 x hkR23 (getter, read by three at upload).
// R26_LEAFMASK (hkR26.leafMask(1)): r22 leaves render pure yellow, r22 bark pure green (capture builds a REAL foliage mask
// instead of the R25 colour heuristic that also counted shaded asphalt / lawn as 'leaf').
import { R25_ON, R25K } from './r25-gate.js';
const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R26_ON = R25_ON && Q.get('r26') !== '0';
export const R26U = { value: R26_ON ? 1 : 0 };   // user switch (hkR26)
export const R26K = { get value() { return R26_ON ? R26U.value * R25K.value : 0; }, set value(v) {} };   // effective = uniform hkR26
export const R26_LEAFMASK = { value: 0 };
export const R26_DECL = '#ifndef R26_UNI\n#define R26_UNI\nuniform float hkR26;\n#endif\n';
