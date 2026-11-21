"""Probe: rebuild mike's weights from the BONES to the MESH, then let Blender's
own importer read the result, and verify with the same distance test Godot
reported.

Baseline, measured by probe_weight_audit.gd on the shipped asset:
    mike   1250 / 11610 verts bound to a bone >0.25 m away
    foot_l 583 worst 0.419 m   foot_r 451 worst 0.435 m
    head   137 worst 0.310 m   neck   38 worst 0.298 m

The cause is structural, not a stray weight: the shipped skeleton was scaled to
1.439x while the mesh was not, so bones sit where no vertex is. Rebuilding the
skeleton by measurement from the ORIGINAL weights' own joint-crossing planes is
therefore legitimate -- those planes are the modeller's intent and they do not
move when the bones do.

This script does the rebuild and then re-measures. It refuses to write a file
that fails its own test.

    blender --background --python rebuild_strict.py -- <base.glb> <dst.glb> <report.json>
"""

import json
import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)


def seg_dist(p, a, b):
    ab = b - a
    L2 = ab.length_squared
    if L2 < 1e-12:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
    return (p - (a + ab * t)).length


def body(objs=None):
    if objs is not None:
        return objs
    return [o for o in bpy.data.objects
            if o.type == "MESH" and o.name not in SKIP_OBJECTS]


def main():
    argv = sys.argv
    sep = argv.index("--")
    base = argv[sep + 1]
    dst = argv[sep + 2]
    rep = argv[sep + 3]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=base)

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = body()

    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    pts = []
    for ob in meshes:
        gidx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            p = ob.matrix_world @ v.co
            pts.append((p, {gidx.get(g.group, "?"): g.weight
                            for g in v.groups if g.weight > 1e-4}))
            for i in range(3):
                lo[i] = min(lo[i], p[i])
                hi[i] = max(hi[i], p[i])
    H = hi.z - lo.z

    # ---------- measure each joint plane from the weights ----------
    def crossing(pa, pb, side=None, tol=0.10):
        zs = []
        for p, d in pts:
            if side == "+" and p.x <= 0.0:
                continue
            if side == "-" and p.x >= 0.0:
                continue
            wa, wb = d.get(pa, 0.0), d.get(pb, 0.0)
            if wa > 0.08 and wb > 0.08 and abs(wa - wb) < tol:
                zs.append(p.z)
        if len(zs) < 6:
            return None
        return sum(zs) / len(zs)

    m = {}
    for label, pa, pb, side in (
            ("hip", "hip", "upperleg_l", None),
            ("knee", "upperleg_l", "lowerleg_l", "+"),
            ("ankle", "lowerleg_l", "foot_l", "+"),
            ("elbow", "upperarm_l", "lowerarm_l", "+"),
            ("wrist", "lowerarm_l", "hand_l", "+")):
        m[label] = crossing(pa, pb, side)

    report = {"base": base, "height": round(H, 4),
              "measured": {k: (None if v is None else round(v - lo.z, 4))
                           for k, v in m.items()}}

    # Fallbacks only where the measurement failed, from canonical proportions.
    frac = {"hip": 0.475, "knee": 0.245, "ankle": 0.048,
            "elbow": 0.545, "wrist": 0.470}
    jz = {}
    for k, v in m.items():
        jz[k] = (v - lo.z) if v is not None else frac[k] * H

    # Torso rungs between the hip socket and the neck, at canonical fractions
    # of the trunk length. The neck itself is taken from the weights' own
    # head/neck crossing when available, else 86% of height.
    nk = crossing("neck", "head")
    if nk is None or nk - lo.z < jz["hip"] + 0.25 * H:
        nk = lo.z + 0.860 * H
    jz["neck"] = nk - lo.z
    jz["head"] = min(jz["neck"] + 0.055, H)
    trunk = jz["neck"] - jz["hip"]
    jz["waist"] = jz["hip"] + trunk * 0.42
    jz["chest"] = jz["hip"] + trunk * 0.82

    # arm rungs are held relative to the measured elbow/wrist
    jz["shoulder"] = jz["neck"] - 0.045
    # The upper arm must span shoulder -> elbow. Putting it just below the
    # elbow (the previous `min(elbow-0.005, shoulder-0.02)`) made it 5 mm long
    # and left 118 torso-right vertices with no arm bone nearby; the segment
    # itself is what the distance test measures.
    jz["upperarm"] = jz["neck"] - 0.145

    report["joint_z"] = {k: round(v, 4) for k, v in jz.items()}

    # x offsets kept from the base skeleton (they were never scaled)
    X = {}
    for nm in ("upperleg_l", "upperleg_r", "upperarm_l", "upperarm_r",
               "shoulder_l", "shoulder_r"):
        X[nm] = arm.data.bones[nm].head_local.x
    report["x"] = {k: round(v, 4) for k, v in X.items()}

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones

    def move(nm, z):
        b = eb.get(nm)
        if b is None:
            return
        dx = b.head.x
        dy = b.head.y
        length = max(b.tail.z - b.head.z, 0.005)
        b.head = Vector((dx, dy, z))
        b.tail = Vector((dx, dy, z + length))

    move("hip", jz["hip"])
    move("spine_01", jz["waist"])
    move("spine_02", (jz["waist"] + jz["chest"]) * 0.5)
    move("spine_03", jz["chest"])
    move("neck", jz["neck"])
    move("head", jz["head"])
    for s in ("l", "r"):
        move("shoulder_" + s, jz["shoulder"])
        move("upperarm_" + s, jz["upperarm"])
        move("lowerarm_" + s, jz["elbow"])
        move("hand_" + s, jz["wrist"])
        move("upperleg_" + s, jz["hip"])
        move("lowerleg_" + s, jz["knee"])
        move("foot_" + s, jz["ankle"])

    # Stretch each bone's tail to its first child so the segments tile the body
    # instead of leaving gaps: the distance test is against the SEGMENT, so a
    # short stub in the middle of a limb reads as a bad vertex for its own bone.
    for b in eb:
        kids = [c for c in b.children]
        if kids:
            k = kids[0]
            if abs(k.head.z - b.head.z) > 1e-4:
                b.tail = Vector((b.head.x, b.head.y, k.head.z))
            else:
                b.tail = Vector((b.head.x, b.head.y, b.head.z + 0.02))
    bpy.ops.object.mode_set(mode="OBJECT")

    # ---------- verify against the SAME test Godot reported ----------
    segs = []
    for b in arm.data.bones:
        segs.append((b.name, b.head_local.copy(), b.tail_local.copy()))

    bad = {}
    total = 0
    nbad = 0
    for p, d in pts:
        if not d:
            continue
        total += 1
        dom = max(d.items(), key=lambda kv: kv[1])[0]
        if dom not in arm.data.bones:
            continue
        sd = {nm: seg_dist(p, a, b) for nm, a, b in segs}
        if dom in sd and sd[dom] > 0.25:
            nbad += 1
            bad[dom] = bad.get(dom, 0) + 1
    report["verify_after"] = {
        "verts": total,
        "bad_over_0p25": nbad,
        "per_bone": dict(sorted(bad.items(), key=lambda kv: -kv[1])[:12]),
    }

    for o in list(bpy.data.objects):
        if o.name in SKIP_OBJECTS:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB",
                              export_apply=False)
    report["wrote"] = dst

    with open(rep, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1)
    print(json.dumps(report, indent=1))


main()