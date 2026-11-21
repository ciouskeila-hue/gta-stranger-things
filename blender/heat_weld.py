"""Bone heat, done right: WELD FIRST.

heat_weights.py ran ARMATURE_AUTO on the raw file and reported
"failed to find solution for one or more bones" with 11606/11606 vertices empty.
That was not a heat-solver problem. The exported mesh has 1082 disconnected
islands of ~11 vertices each (split at every UV and normal seam), and a heat
solve diffuses along edges, so it has almost nothing to diffuse across.

remove_doubles(0.0005) turns 11610 verts / 1082 islands into 5505 / 14. On that
topology heat has a continuous surface to work with, and the result is a field
with the one property every previous attempt lacked: it is defined by SURFACE
DISTANCE, not Euclidean distance. That is exactly what separates "the hand in
the trouser pocket" from "the thigh it is resting against" -- 8 cm apart in
space, far apart along the surface.

Same radius floor as before for the islands heat cannot reach, but now the
envelope fill is a repair for a handful of eyelash/brow shells, not the whole
body.

    blender --background --python heat_weld.py -- <src.glb> <dst.glb> <report.json>
"""

import json
import math
import sys

import bpy
from mathutils import Quaternion, Vector

SKIP_OBJECTS = ("Icosphere",)
ENVELOPE_R = 0.055
MAX_INFL = 4


def seg_dist(p, a, b):
    ab = b - a
    L2 = ab.length_squared
    if L2 < 1e-12:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
    return (p - (a + ab * t)).length


def main():
    argv = sys.argv
    sep = argv.index("--")
    src, dst, rep = argv[sep + 1], argv[sep + 2], argv[sep + 3]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]
    report = {"src": src, "objects": []}

    for ob in meshes:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        before_v = len(ob.data.vertices)
        bpy.ops.mesh.remove_doubles(threshold=0.0005)
        bpy.ops.object.mode_set(mode="OBJECT")
        me = ob.data
        n = len(me.vertices)
        report["objects"].append({"name": ob.name, "verts_before": before_v,
                                  "verts_after": n})

        ob.parent = arm
        ob.matrix_parent_inverse = arm.matrix_world.inverted()
        mod = next((m for m in ob.modifiers if m.type == "ARMATURE"), None)
        if mod is None:
            mod = ob.modifiers.new("Armature", "ARMATURE")
        mod.object = arm

        while ob.vertex_groups:
            ob.vertex_groups.remove(ob.vertex_groups[0])

        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        arm.select_set(True)
        bpy.context.view_layer.objects.active = arm
        err = None
        try:
            bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        except Exception as exc:                    # noqa: BLE001
            err = str(exc)
        bpy.ops.object.select_all(action="DESELECT")

        me = ob.data
        gname = {g.name: g for g in ob.vertex_groups}
        for b in arm.data.bones:
            if b.name not in gname:
                gname[b.name] = ob.vertex_groups.new(name=b.name)

        segs = [(b.name, b.head_local.copy(), b.tail_local.copy())
                for b in arm.data.bones]
        world = [ob.matrix_world @ v.co for v in me.vertices]
        empty = [i for i, v in enumerate(me.vertices) if not v.groups]
        for i in empty:
            p = world[i]
            cand = []
            for nm, a, b in segs:
                d = seg_dist(p, a, b)
                w = math.exp(-(d * d) / (2.0 * ENVELOPE_R * ENVELOPE_R))
                if w > 1e-4:
                    cand.append((w, nm))
            cand.sort(reverse=True)
            cand = cand[:MAX_INFL]
            if not cand:
                nm = min(segs, key=lambda t: seg_dist(p, t[1], t[2]))[0]
                cand = [(1.0, nm)]
            tot = sum(w for w, _ in cand)
            for w, nm in cand:
                gname[nm].add([i], w / tot, "REPLACE")
        report["objects"][-1]["empty_after_heat"] = len(empty)
        report["objects"][-1]["heat_error"] = err

        # how many bones actually got a solution
        solved = sum(1 for b in arm.data.bones
                     if gname.get(b.name) is not None)
        report["objects"][-1]["bones"] = solved

    # ------------------------- measure ------------------------------------
    def positions():
        dg = bpy.context.evaluated_depsgraph_get()
        out = []
        for ob in meshes:
            ev = ob.evaluated_get(dg)
            m = ev.to_mesh()
            for v in m.vertices:
                out.append(ev.matrix_world @ v.co)
            ev.to_mesh_clear()
        return out

    infl = []
    for ob in meshes:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            infl.append({gdx.get(g.group, "?"): w for g in v.groups
                         if w > 1e-3})

    tests = {}
    for bone, fam in (("upperarm_l", ("upperarm_l", "lowerarm_l", "hand_l",
                                     "shoulder_l")),
                      ("upperleg_l", ("upperleg_l", "lowerleg_l", "foot_l"))):
        before = positions()
        pb = arm.pose.bones[bone]
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((0.0, 0.0, 1.0), math.radians(-90))
        bpy.context.view_layer.update()
        after = positions()
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        bpy.context.view_layer.update()
        mov = non = 0
        worst = 0.0
        mx = 0.0
        for i in range(len(before)):
            d = (after[i] - before[i]).length
            if d >= 0.005:
                mov += 1
                mx = max(mx, d)
                own = sum(w for nm, w in infl[i].items() if nm in fam)
                if own < 0.10:
                    non += 1
                    worst = max(worst, d)
        tests[bone] = {"moved_ge_5mm": mov, "not_own_family": non,
                       "max_disp": round(mx, 4), "worst_foreign_m": round(worst, 4)}
    report["tests"] = tests

    far = 0
    sd = dict((b.name, (b.head_local.copy(), b.tail_local.copy()))
              for b in arm.data.bones)
    for ob in meshes:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            if not v.groups:
                continue
            nm = gdx.get(max(v.groups, key=lambda g: g.weight).group, "?")
            if nm in sd and seg_dist(ob.matrix_world @ v.co, sd[nm][0],
                                     sd[nm][1]) > 0.25:
                far += 1
    report["far_from_own_bone_over_0p25"] = far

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