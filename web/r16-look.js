// R16 (combat_overhaul/outdoor_aaa/brief_r16.md): root-cause round on top of R15b. One gate, same pattern as R15:
//   R16U      shared float uniform (0 / 1) every R16 shader term multiplies by / branches on; ?r16=0 at boot or
//             window.hkR16(0) live = the R15b look (game.js). R16 only acts while R15 is on (it edits R15 layers).
//   R16_DBG   crowd lighting ablation for the white-ghost hunt (capture_r16 probe, NOT a look switch):
//             0 off, 1 no indirect specular (env / sky reflection), 2 no indirect diffuse (hemi / sky fill),
//             3 no direct light (sun), 4 no fog on the crowd. Street crowd materials only.
// Fixes (each one lives next to the code it changes):
//   1 tree dot holes     forest-trees / r15-look leaves: mip-coverage alpha (the averaged alpha of the small mips fell
//                        under alphaTest 0.33, so crowns broke into a sieve, then vanished), far fade of the R15 clump /
//                        crown-occlusion range, fuller far LOD cards; hawkins-world far woods: alpha erosion instead of
//                        the Bayer screen-door near fade + solid understory fill (both were regular dot matrices)
//   2 bare trunks        same mip-coverage root cause (crowns dropped out at 640 px wide renders); bark value floor,
//                        softer fissures, lichen, lifted root collar - no more dead-black poles
//   3 white ghost        r15-look hookR15Crowd: shaded-distance albedo cap keyed on the lit result, not only on albedo
//   4 tufts              forest-ground-cover: wider, bent, bright-tipped blades, lawn-matched base, clumped placement
//   5 dark faces         r15-look hookR15Crowd: skin keeps its sky, a soft frontal fill, cavity only in sockets / chin
const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R16_ON = Q.get('r16') !== '0';
export const R16U = { value: R16_ON ? 1 : 0 };
export const R16_DBG = { value: 0 };
