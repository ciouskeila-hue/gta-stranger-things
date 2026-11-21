#!/usr/bin/env python3
"""How far does the character WALK during a clip? Metres, from the root joint.

WHY THIS DECIDES WHICH CLIPS ARE USABLE IN A CONVERSATION
`rig.gd:_update_bvh` places every mapped bone at its REST origin and only
carries rotation (bvh_retarget.gd:401, `at := grest.origin`). Root translation
is deliberately dropped: a cutscene is two people standing still and talking.
So a clip whose hips travel 4 m over the take is, when played there, a person
walking on the spot with their feet sliding across the ground.

That is not a property of the clip being "bad" -- the walking captures are the
best ones in the library for a walking character. It is a property of where the
clip can be USED. So the pools are split by this number:

    hips drift <= 0.35 m   in-place performance, safe for dialogue pools
    hips drift >  0.35 m   travelling performance, needs root motion to use

Output is one line per file so two runs can be diffed.
"""

import argparse
import math
import os
import sys

try:
    sys.stdout.reconfigure(errors="replace")
except Exception:  # noqa: BLE001
    pass


def read_bvh(path):
    """Minimal BVH reader: hierarchy channel order + MOTION rows."""
    with open(path, "r", encoding="utf-8-sig", errors="replace") as fh:
        lines = fh.read().splitlines()

    joints = []          # (name, parent_index, channels[])
    stack = []
    frames = []
    frame_time = 0.0
    in_motion = False
    for raw in lines:
        s = raw.strip()
        if not s:
            continue
        if s.startswith("MOTION"):
            in_motion = True
            continue
        if in_motion:
            low = s.lower()
            if low.startswith("frame time:"):
                try:
                    frame_time = float(low.split(":", 1)[1])
                except ValueError:
                    pass
                continue
            if low.startswith("frames:"):
                continue
            frames.append([float(x) for x in s.replace("\t", " ").split()])
            continue
        tok = s.split()
        if tok[0] == "ROOT" or tok[0] == "JOINT":
            name = tok[1]
            parent = stack[-1] if stack else -1
            joints.append({"name": name, "parent": parent, "channels": []})
            stack.append(len(joints) - 1)
        elif s.startswith("End Site"):
            joints.append({"name": "EndSite", "parent": stack[-1] if stack else -1,
                           "channels": []})
            stack.append(len(joints) - 1)
        elif tok[0] == "CHANNELS":
            if joints:
                joints[-1]["channels"] = tok[2:2 + int(tok[1])]
        elif s == "}":
            if stack:
                stack.pop()
    return joints, frames, frame_time


def root_travel(joints, frames):
    """(max excursion, net displacement) of the root joint, in metres.

    THE TWO NUMBERS ARE NOT INTERCHANGEABLE. `rig.gd` drops root translation
    entirely, so what the viewer sees is the legs swinging about a fixed point:

      net >> 0, net ~= max   walking. The body moves 18 m forward and the feet
                             slide 18 m backward under it: a treadmill. Cannot
                             be used where the character must stay put.
      net ~= 0, max >> 0     weight shift. The hips wander half a metre and come
                             back; feet stay planted, and dropping the
                             translation costs nothing visible.

    A threshold on `max` alone would reject both, and a threshold on `net`
    alone would reject neither.
    """
    if not frames or not joints:
        return 0.0, 0.0, 0
    root = joints[0]
    ch = root["channels"]
    if not all(c in ch for c in ("Xposition", "Yposition", "Zposition")):
        return 0.0, 0.0, len(frames)
    ix, iy, iz = ch.index("Xposition"), ch.index("Yposition"), ch.index("Zposition")
    # The root is joints[0] in every BVH ever written, so its channels are the
    # first band of each row and these indices are direct.
    xs = [f[ix] * 0.01 for f in frames]      # ExMR/CMU write centimetres
    ys = [f[iy] * 0.01 for f in frames]
    zs = [f[iz] * 0.01 for f in frames]
    # BVH Y is up; the ground plane is X/Z.
    x0, z0 = xs[0], zs[0]
    peak = 0.0
    for i in range(len(frames)):
        peak = max(peak, math.hypot(xs[i] - x0, zs[i] - z0))
    net = math.hypot(xs[-1] - x0, zs[-1] - z0)
    _ = ys
    return peak, net, len(frames)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default="godot/assets/anim/bvh")
    ap.add_argument("--threshold", type=float, default=0.60,
                    help="net displacement below which a clip counts as planted")
    ap.add_argument("files", nargs="*")
    a = ap.parse_args(argv)

    if a.files:
        paths = a.files
    else:
        paths = [os.path.join(a.dir, f) for f in sorted(os.listdir(a.dir))
                 if f.endswith(".bvh") and not f.startswith("test_")]

    print(f"{'file':<34} {'frames':>6} {'peak_m':>7} {'net_m':>7} {'m/s':>6}  kind")
    for p in paths:
        try:
            joints, frames, ft = read_bvh(p)
            peak, net, n = root_travel(joints, frames)
        except Exception as exc:  # noqa: BLE001
            print(f"{os.path.basename(p):<34} ERROR {exc}")
            continue
        secs = n * ft if ft > 0 else 0.0
        rate = net / secs if secs > 0 else 0.0
        # The rate is what separates "walking" from "shuffling on the spot".
        # story_13 moves 0.64 m over 3.7 s -- 0.17 m/s, a weight shift; real
        # walking is 0.9-1.4 m/s and would slide the feet if played in place.
        if rate > 0.5:
            kind = "WALKING  (treadmill if played in place)"
        elif peak > a.threshold:
            kind = "weight-shift (safe: translation is dropped)"
        else:
            kind = "planted  (safe)"
        print(f"{os.path.basename(p):<34} {n:>6} {peak:>7.2f} {net:>7.2f} {rate:>6.2f}  {kind}")
    return 0


if __name__ == "__main__":
    sys.exit(main())