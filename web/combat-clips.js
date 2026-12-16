// Ranges and markers are source frames at 24 fps. The motion player samples the
// contact key exactly and moves the actor by the extracted horizontal hip track.
const delivered = name => `motions/combat/${name}.glb`;
const library = name => `motions/${name}/motion-only.glb`;
export const COMBAT_FPS = 24;
const combo = delivered('jonathan_punchkick');

export const COMBAT_CLIPS = {
  guard: { url: combo, loop: [34, 60], headingFrame: 35 },
  block: { url: library('punch_block_v2'), loop: [8, 23], headingFrame: 15 },
  jab: { url: combo, loop: [2, 16], headingFrame: 8, root: true, contact: 12, limb: 'handL' },
  cross: { url: combo, loop: [10, 34], headingFrame: 18, root: true, contact: 24, limb: 'handR' },
  kick: { url: combo, loop: [62, 122], headingFrame: 65, root: true, contact: 88, limb: 'toeL' },
  victory: { url: delivered('jonathan_victory'), loop: [6, 51], headingFrame: 8, root: true, contact: 29, limb: 'toeR' },
  dodge: { url: delivered('jonathan_dodge'), loop: [12, 34], headingFrame: 14, root: true },
  reactLight: { url: delivered('hit_reaction'), loop: [6, 23], headingFrame: 7 },
  reactHeavy: { url: delivered('hit_reaction'), loop: [8, 32], headingFrame: 8, root: true },
  grapple: { url: delivered('grapple_takedown'), loop: [28, 48], headingFrame: 31, root: true, rootLimit: 1.28, contact: 36, limb: 'handR' },
  fall: { url: library('stumble_fall_bike_v1'), loop: [78, 121], headingFrame: 78, root: true },
};
