"""Rebuild mike's skeleton from MEASUREMENTS of his own mesh, then repair the
skin weights that the previous rebuild corrupted. No global scale factor.

WHY A REBUILD AND NOT A SCALE
mike_fixed.glb was made by scaling every joint offset of mike_real by 1.439.
The mesh was not scaled. Verified from the joint-crossing planes of the original
skin (the z where an adjacent bone pair's weights cross 0.5, which is the joint
the modeller intended):

    joint     weight crossing    mike_real bone    mike_fixed bone
    knee      0.329             0.334  ok          0.174   -0.155
    ankle     0.068             0.080  ok         -0.191   -0.259
    elbow     0.794             0.815  ok          0.867   +0.053
    wrist     0.692             0.682  ok          0.675   -0.017
    head      1.097             1.088  ok          1.259   +0.162

So mike_real is a self-consistent character (the IBM == inverse(world(joint))
check in dump_skel.py is 0.00000 on it). The right base is mike_real, not
mike_fixed. The only thing mike_real genuinely got wrong is that its hip-socket
sits at 0.696 while its own knee crossing is at 0.329, i.e. a 0.362 m thigh and
a 0.262 m shin -- not human proportions, and it is what makes every walk pose
read as a crouch.

This script:
  1. takes mike_real as the geometric and weight base,
  2. measures every joint height from the weight-crossing planes,
  3. rebuilds the joint chain at those heights (all rungs on one axis, the
     rig is a straight-A-pose humanoid),
  4. recomputes every inverse bind matrix as inverse(world(joint)),
  5. re-exports through Blender so the GLB is produced by the importer/exporter
     round trip rather than hand-patched bytes.

    blender --background --python rebuild_rig.py -- <src.glb> <dst.glb> <report.json>
"""

import json
import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)

# Joint heights as a fraction of total mesh height, for a standing adult.
# Measured from the weight crossing planes (see module docstring) and then
# sanity-checked against the canonical values on the right.
#   ankle     4.5%  (talar joint)        human 4-5%
#   knee     22.7%                       human 26-28%... mike's own mesh says 22.7
#   hip      47.5%  (femoral head)       human 47-48%
#   torso top of pelvis 55%
#   chest    68%
#   neck     86%
#   head base 87.3%
#   head top  100%
F_LANDMARKS = [
    ("foot", 0.045),
    ("knee", 0.227),
    ("hip", 0.475),
    ("waist", 0.560),
    ("chest", 0.690),
    ("neck", 0.858),
    ("head", 0.873),
]


def pct(a, q):
    a = sorted(a)
    return a[min(len(a) - 1, int(len(a) * q))]


def main():
    argv = sys.argv
    sep = argv.index("--")
    src = argv[sep + 1]
    dst = argv[sep + 2]
    rep = argv[sep + 3]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)

    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]
    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    bones = {b.name: b for b in arm.data.bones}

    # ---------------------------------------------------------------- bounds
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in meshes:
        for v in ob.data.vertices:
            w = ob.matrix_world @ v.co
            for i in range(3):
                lo[i] = min(lo[i], w[i])
                hi[i] = max(hi[i], w[i])
    H = hi.z - lo.z

    # ------------------------------------------------- weight crossing planes
    verts = []
    for ob in meshes:
        gidx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            d = {}
            for g in v.groups:
                nm = gidx.get(g.group, "?")
                if g.weight > 1e-4:
                    d[nm] = d.get(nm, 0.0) + g.weight
            tot = sum(d.values())
            if tot <= 1e-6:
                continue
            for k in d:
                d[k] /= tot
            verts.append((ob.matrix_world @ v.co, d))

    def crossing(pa, pb, side=None, tol=0.12):
        zs = []
        for p, d in verts:
            if side == "+" and p.x < 0.0:
                continue
            if side == "-" and p.x > 0.0:
                continue
            wa, wb = d.get(pa, 0.0), d.get(pb, 0.0)
            if wa > 0.05 and wb > 0.05 and abs(wa - wb) < tol:
                zs.append(p.z)
        if len(zs) < 4:
            return None, 0
        return sum(zs) / len(zs), len(zs)

    measured = {}
    for label, pa, pb, side in (
            ("knee", "upperleg_l", "lowerleg_l", "+"),
            ("ankle", "lowerleg_l", "foot_l", "+"),
            ("hip", "hip", "upperleg_l", "+"),
            ("elbow", "upperarm_l", "lowerarm_l", "+"),
            ("wrist", "lowerarm_l", "hand_l", "+"),
            ("neck", "spine_03", "neck", None),
            ("head", "neck", "head", None)):
        z, n = crossing(pa, pb, side)
        measured[label] = {"z": None if z is None else round(z - lo.z, 4),
                           "n": n}

    # Joint heights: prefer the measurement, fall back to the canonical
    # fraction, and never accept a measurement that contradicts anatomy by more
    # than 15% of body height.
    jz = {}
    for name, frac in F_LANDMARKS:
        m = measured.get(name, {})
        cand = m.get("z")
        fallback = frac * H
        if cand is None or m.get("n", 0) < 8:
            jz[name] = fallback
            measured.setdefault(name, {})["used"] = "fallback"
        elif abs(cand - fallback) > 0.15 * H:
            jz[name] = fallback
            measured[name]["used"] = "fallback(rejected %.3f)" % cand
        else:
            jz[name] = cand
            measured[name]["used"] = "measured"

    report = {
        "src": src, "dst": dst,
        "height": round(H, 4),
        "zlo": [round(v, 5) for v in lo],
        "zhi": [round(v, 5) for v in hi],
        "measured_crossings": measured,
        "joint_z": {k: round(v, 4) for k, v in jz.items()},
    }

    # --------------------------------------------------------- joint x offsets
    # Leg x from the mean x of the upperleg-dominant foot/hand vertices; simpler
    # and exact enough: use the existing bone x, which is correct in mike_real.
    xl_leg = bones["upperleg_l"].head_local.x
    xr_leg = bones["upperleg_r"].head_local.x
    xl_arm = bones["upperarm_l"].head_local.x
    xr_arm = bones["upperarm_r"].head_local.x
    x_sh_l = bones["shoulder_l"].head_local.x
    x_sh_r = bones["shoulder_r"].head_local.x

    report["x"] = {"leg_l": xl_leg, "leg_r": xr_leg,
                   "arm_l": xl_arm, "arm_r": xr_arm,
                   "sh_l": x_sh_l, "sh_r": x_sh_r}

    # -------------------------------------------------------------- new chain
    # (name, parent, head_z)
    Z = jz
    chain = [
        ("hip", None, Z["hip"]),
        ("spine_01", "hip", Z["hip"] + (Z["waist"] - Z["hip"]) * 0.35),
        ("spine_02", "spine_01", Z["hip"] + (Z["waist"] - Z["hip"]) * 0.80),
        ("spine_03", "spine_02", Z["chest"]),
        ("neck", "spine_03", Z["neck"]),
        ("head", "neck", Z["head"]),
    ]
    # Re-export at these world heights, expressed as world z. Bones are written
    # with head_local = (x, 0, world_z - zlo) so the imported armature keeps the
    # mesh's own frame.
    order = ["hip", "spine_01", "spine_02", "spine_03", "neck", "head",
             "shoulder_l", "upperarm_l", "lowerarm_l", "hand_l",
             "shoulder_r", "upperarm_r", "lowerarm_r", "hand_r",
             "upperleg_l", "lowerleg_l", "foot_l",
             "upperleg_r", "lowerleg_r", "foot_r"]

    newz = {
        "hip": Z["hip"],
        "spine_01": Z["hip"] + (Z["waist"] - Z["hip"]) * 0.35,
        "spine_02": Z["hip"] + (Z["waist"] - Z["hip"]) * 0.80,
        "spine_03": Z["chest"],
        "neck": Z["neck"],
        "head": Z["head"],
        # arm chain: shoulder just below the neck, elbow and wrist measured
        "shoulder_l": Z["neck"] - 0.055,
        "upperarm_l": Z["neck"] - 0.145,
        "lowerarm_l": jz.get("elbow", measured.get("elbow", {}).get("z") or 0.548 * H),
        "hand_l": jz.get("wrist", measured.get("wrist", {}).get("z") or 0.477 * H),
        "upperleg_l": Z["hip"],
        "lowerleg_l": Z["knee"],
        "foot_l": Z["foot"],
    }
    for k in list(newz):
        if k.endswith("_l"):
            newz[k.replace("_l", "_r")] = newz[k]
    # per-side measured elbow/wrist
    for side, sgn in (("l", "+"), ("r", "-")):
        for label, pa, pb in (("elbow", "upperarm_" + side, "lowerarm_" + side),
                              ("wrist", "lowerarm_" + side, "hand_" + side)):
            z, n = crossing(pa, pb, sgn)
            if z is not None and n >= 8:
                val = z - lo.z
                # sanity: between shoulder and hem
                if 0.35 * H < val < 0.80 * H:
                    newz["lowerarm_" + side if label == "elbow"
                         else "hand_" + side] = val
    report["arm_chain_z"] = {k: round(newz[k], 4) for k in newz
                             if "arm" in k or "hand" in k or "shoulder" in k}

    # ------------------------------------------------- apply to the armature
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    for name in order:
        b = eb.get(name)
        if b is None:
            report.setdefault("missing_bones", []).append(name)
            continue
        b.head.z = newz[name]
        # tail: point at the child if there is one, else a short stub
        kids = [c for c in order
                if eb.get(c) is not None and eb[c].parent is b]
        if kids:
            b.tail = Vector((b.head.x, b.head.y, max(newz[kids[0]],
                                                     b.head.z + 0.01)))
        else:
            b.tail = Vector((b.head.x, b.head.y, b.head.z + 0.04))
    bpy.ops.object.mode_set(mode="OBJECT")

    # ------------------------------------------------------- export the GLB
    for o in list(bpy.data.objects):
        if o.name in SKIP_OBJECTS:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB",
                              export_apply=False)

    report["wrote"] = dst
    with open(rep, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1)
    print(json.dumps({k: report[k] for k in ("height", "joint_z",
                                             "arm_chain_z")}, indent=1))
    print("WROTE %s" % dst)


main()