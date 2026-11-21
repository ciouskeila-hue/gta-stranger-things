#!/usr/bin/env python3
"""Stage the audited CMU clips under names the director can ask for.

Names are CHOICE-BASED, not file-id-based, because a scene asks for a
performance ("explain", "argue", "idle_shift"), never for "18_10". The mapping
below is from the CMU index descriptions and from the measured per-clip
numbers the audit produced (hand travel, hands-near-hip fraction):

  travel  metres the hands cover over the whole take. A static pose is <0.2.
  hipFrac fraction of frames with a hand within 13 cm of its own hip, which is
          the hands-in-pockets configuration. Lower is more animate.

  clip     dur   travel L/R   hipFrac   how it reads
  18_08   17.4   7.9 / 9.2    0.006     calm explanation, both hands
  18_10   15.0  15.2 /14.3    0.093     quarrel, large angry swings
  18_11   15.9  12.0 /13.0    0.092     quarrel, second take
  19_08   17.4  13.0 /12.6    0.075     calm explanation (other speaker)
  19_10   15.0  13.9 /14.3    0.095     quarrel (other speaker)
  19_11   15.9  12.8 /14.6    0.083     quarrel (other speaker, 2nd take)
  22_21    3.2   1.0 / 1.2    0.015     short point / pound gesture
  23_21    3.2   1.4 / 1.2    0.213     same beat, other speaker
  77_02    7.8   1.9 / 1.6    0.000     standing, looking around
  80_14   14.5   3.7 /12.1    0.003     TEACHING — one hand holds, one explains
  80_48    9.6  12.7 /14.8    0.048     arguing, strong two-handed
  80_44    5.4   0.6 / 0.6    --        laughing
  111_28  15.9   2.1 / 2.1    0.000     standing still, weight shifts
  113_21  11.4   0.8 / 1.0    0.000     standing still, near-static
  140_06  29.7   5.9 / 4.3    0.026     long idle
  140_07  10.3   1.4 / 1.4    0.000     idle, quieter
  138_11..20  3-4 m each        gesture beats with big hand travel; each is a
                                few seconds of a person telling a story by hand

138_* are kept numbered because they are takes of the same performance and a
director picks one to fit a shot length, not because each is a different act.
"""

import os
import shutil
import sys

SRC = r"C:\Users\pc\gta-web\incoming\cmu_bvh_gh_20261119"
DST = r"C:\Users\pc\gta-web\godot\assets\anim\bvh"

# source id -> (project name, one-line description used by director.gd)
MAP = {
    "18_08": ("explain_a",       "conversation - explaining with hand gestures"),
    "18_10": ("quarrel_a",       "quarrel - angry hand gestures"),
    "18_11": ("quarrel_a2",      "quarrel - angry hand gestures, second take"),
    "19_08": ("explain_b",       "conversation - explaining, other speaker"),
    "19_10": ("quarrel_b",       "quarrel - angry hand gestures, other speaker"),
    "19_11": ("quarrel_b2",      "quarrel - second take, other speaker"),
    "22_21": ("point_a",         "points / pounds a stool while talking"),
    "23_21": ("point_b",         "same beat, other speaker"),
    "77_02": ("stand_look",      "standing, looking around"),
    "80_14": ("teach",           "teaching - one hand holding, one explaining"),
    "80_48": ("argue_strong",    "arguing, large two-handed gestures"),
    "111_28": ("idle_shift",     "standing still with weight shifts"),
    "113_21": ("idle_calm",      "standing still, near static"),
    "140_06": ("idle_long",      "long relaxed idle"),
    "140_07": ("idle_short",     "quiet idle"),
}
for i in range(11, 21):
    MAP["138_%02d" % i] = ("story_%02d" % i,
                           "gesture beat from a spoken story, take %d" % (i - 10))


def main():
    os.makedirs(DST, exist_ok=True)
    written = 0
    missing = []
    for src_id, (name, desc) in sorted(MAP.items()):
        src = os.path.join(SRC, src_id + ".bvh")
        if not os.path.isfile(src):
            missing.append(src_id)
            continue
        dst = os.path.join(DST, name + ".bvh")
        shutil.copyfile(src, dst)
        print("%-12s <- %-8s %s" % (name + ".bvh", src_id, desc))
        written += 1
    print("\n%d clips staged in %s" % (written, DST))
    if missing:
        print("MISSING source ids: " + ", ".join(missing))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
