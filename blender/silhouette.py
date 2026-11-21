"""Derive the TRUE skeleton landmark heights from the mesh silhouette, so the
bones can be placed by measurement instead of by a single global scale factor.

The shipped mike_fixed.glb was produced by scaling every joint offset in
mike_real by 1.439. That is applied to the legs as well, so the ankle lands at
y=-0.19 on a 1.45 m figure: 0.19 m BELOW the floor plane, legs 0.845 m long
(58% of height, human is 47-48%). Every runtime "crouch" and "shin tear" symptom
was downstream of that one number.

Landmarks are found from the mesh, per z slice (slice normal = up):
  ankle      narrowest slice in the lowest 15% of the body
  knee       narrowest slice in 15%..40%
  crotch     highest slice where the two legs are still separated by a gap
  hip joint  just above the crotch
  waist      narrowest slice in 35%..55%
  chest      widest slice in 55%..75%
  shoulder   the slice where the body half-width jumps as the arms attach
  neck       narrowest slice in 75%..88%
  head base  first slice above the neck whose width grows again
  head top   the top

    blender --background --python silhouette.py -- <glb> <out.json>
"""

import json
import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)
N = 145   # 1 cm slices


def main():
    argv = sys.argv
    sep = argv.index("--")
    glb = argv[sep + 1]
    out = argv[sep + 2]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)

    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]
    pts = []
    for ob in meshes:
        for v in ob.data.vertices:
            pts.append(ob.matrix_world @ v.co)

    zlo = min(p.z for p in pts)
    zhi = max(p.z for p in pts)
    H = zhi - zlo
    step = H / N

    rows = []
    for i in range(N):
        a = zlo + i * step
        b = a + step
        sel = [p for p in pts if a <= p.z < b]
        if not sel:
            rows.append(None)
            continue
        xs = sorted(p.x for p in sel)
        # torso half-width = max |x| ; but arms also live here. Report the
        # central 80% span (torso) and the full span (torso+arms) separately.
        n = len(xs)
        torso_lo = xs[int(n * 0.10)]
        torso_hi = xs[int(n * 0.90)]
        # gap test for separated legs: widest empty band around x=0
        gaps = 0.0
        gap_c = 0.0
        for j in range(1, n):
            d = xs[j] - xs[j - 1]
            if d > gaps and xs[j - 1] < 0.0 < xs[j]:
                gaps = d
                gap_c = (xs[j - 1] + xs[j]) * 0.5
        rows.append({
            "z": round(a - zlo, 4),
            "n": n,
            "torso_w": round(max(torso_hi - torso_lo, 0.0), 4),
            "full_w": round(xs[-1] - xs[0], 4),
            "xmin": round(xs[0], 4),
            "xmax": round(xs[-1], 4),
            "leg_gap": round(gaps, 4),
            "leg_gap_c": round(gap_c, 4),
        })

    # --- landmark search --------------------------------------------------
    def valid(lo, hi):
        i0 = int(lo * N)
        i1 = int(hi * N)
        return [(i, rows[i]) for i in range(max(0, i0), min(N, i1))
                if rows[i]]

    def narrowest(lo, hi):
        c = valid(lo, hi)
        if not c:
            return None
        i, r = min(c, key=lambda e: e[1]["torso_w"])
        return i, r

    lm = {}
    for nm, (lo, hi) in (("ankle", (0.0, 0.15)),
                         ("knee", (0.15, 0.40)),
                         ("waist", (0.35, 0.55)),
                         ("neck", (0.75, 0.88))):
        e = narrowest(lo, hi)
        if e:
            lm[nm] = {"z": round(e[0] * step, 4),
                      "z_frac": round(e[0] / N, 4),
                      "width": e[1]["torso_w"]}

    c = valid(0.55, 0.78)
    if c:
        i, r = max(c, key=lambda e: e[1]["torso_w"])
        lm["chest"] = {"z": round(i * step, 4), "z_frac": round(i / N, 4),
                       "width": r["torso_w"]}

    # crotch: highest slice with a real central gap between the legs
    if lm.get("ankle") is not None:
        best = None
        for i in range(int(0.05 * N), int(0.55 * N)):
            r = rows[i]
            if not r:
                continue
            if r["leg_gap"] > 0.02:
                best = i
        if best is not None:
            lm["crotch"] = {"z": round(best * step, 4),
                            "z_frac": round(best / N, 4),
                            "gap": rows[best]["leg_gap"]}

    # head base: first slice above the neck where torso_w grows again
    if lm.get("neck"):
        i0 = int(lm["neck"]["z_frac"] * N)
        base = None
        run = 0
        for i in range(i0, min(N, i0 + int(0.12 * N))):
            r = rows[i]
            if not r:
                continue
            if r["torso_w"] > lm["neck"]["width"] * 1.06:
                run += 1
                if run >= 2:
                    base = i - 1
                    break
            else:
                run = 0
        if base is not None:
            lm["head_base"] = {"z": round(base * step, 4),
                               "z_frac": round(base / N, 4),
                               "width": rows[base]["torso_w"]}

    # shoulder: where full_w first greatly exceeds torso_w (arms attach)
    sh = None
    for i in range(int(0.60 * N), int(0.90 * N)):
        r = rows[i]
        if r and r["full_w"] > r["torso_w"] + 0.08:
            sh = i
            break
    if sh is not None:
        lm["arms_attach"] = {"z": round(sh * step, 4),
                             "z_frac": round(sh / N, 4)}

    # arm x offset: median |x| of the arm cluster at the attach slice
    result = {
        "glb": glb,
        "zlo": round(zlo, 4), "zhi": round(zhi, 4),
        "height": round(H, 4),
        "slice": round(step, 5),
        "landmarks": lm,
        "rows": rows,
    }
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(result, fh, indent=1)

    print("height=%.4f  zlo=%.4f zhi=%.4f" % (H, zlo, zhi))
    print("%-12s %-8s %-10s %s" % ("landmark", "z(m)", "z/H", "width"))
    for k, v in sorted(lm.items(), key=lambda kv: kv[1]["z"]):
        print("%-12s %-8.4f %-10.3f %s"
              % (k, v["z"], v["z_frac"], v.get("width", "")))
    print("WROTE %s" % out)


main()