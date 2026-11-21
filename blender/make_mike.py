"""Produce the shippable mike asset: weld the mesh, rebuild the skeleton to the
measured joint planes, keep the author's weights, and repair only the arms-on-leg
contamination now that welding makes smoothing possible.

WHY THIS COMBINATION
Every ingredient is measured, and each failed attempt says which one was missing:

  weld only        1082 islands -> 14. The tear mechanism disappears; the
                   balloon survives, because a thigh still carries hand_l 0.271.
  rebuild only     ankle -0.191 -> +0.079, knee 0.174 -> 0.341. Stops the
                   permanent crouch and the feet below the floor. Balloon
                   survives, because weights did not move.
  re-solve all     two attempts, both worse: bone heat fails on this mesh even
                   welded (11606/11606 empty), and every geometric re-solve
                   either starved the arms (a 90 deg lift moved 0.0000 m) or
                   handed 9486 vertices to one upperleg.

  the original weights are GOOD: 90.8% of vertices are dominated by their
  nearest bone, and the joint-crossing planes agree with them to within 1 cm.

So: keep them. Fix the two things that are genuinely broken -- topology and bone
placement -- and remove only the influences that are anatomically impossible,
then smooth over the now-shared edges so the removal is a gradient.

    blender --background --python make_mike.py -- <src.glb> <dst.glb> <report.json>
"""

import json
import math
import sys

import bpy
from mathutils import Quaternion, Vector

SKIP_OBJECTS = ("Icosphere",)
MAX_INFL = 4
SMOOTH = 4
WELD_R = 0.0005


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

    # ================================================== 1. measure + rebuild
    pts = []
    for ob in meshes:
        gidx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            p = ob.matrix_world @ v.co
            pts.append((p, {gidx.get(g.group, "?"): g.weight
                            for g in v.groups if g.weight > 1e-4}))
    lo = Vector((min(p[i] for p, _ in pts) for i in range(3)))
    hi = Vector((max(p[i] for p, _ in pts) for i in range(3)))
    H = hi.z - lo.z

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
        return (sum(zs) / len(zs)) if len(zs) >= 6 else None

    m = {}
    for label, pa, pb, side in (
            ("hip", "hip", "upperleg_l", None),
            ("knee", "upperleg_l", "lowerleg_l", "+"),
            ("ankle", "lowerleg_l", "foot_l", "+"),
            ("elbow", "upperarm_l", "lowerarm_l", "+"),
            ("wrist", "lowerarm_l", "hand_l", "+")):
        m[label] = crossing(pa, pb, side)

    frac = {"hip": 0.475, "knee": 0.245, "ankle": 0.048,
            "elbow": 0.545, "wrist": 0.470}
    jz = {k: ((v - lo.z) if v is not None else frac[k] * H)
          for k, v in m.items()}

    nk = crossing("neck", "head")
    if nk is None or nk - lo.z < jz["hip"] + 0.25 * H:
        nk = lo.z + 0.860 * H
    jz["neck"] = nk - lo.z
    jz["head"] = min(jz["neck"] + 0.055, H)
    trunk = jz["neck"] - jz["hip"]
    jz["waist"] = jz["hip"] + trunk * 0.42
    jz["chest"] = jz["hip"] + trunk * 0.82
    jz["shoulder"] = jz["neck"] - 0.045
    jz["upperarm"] = jz["neck"] - 0.145

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones

    def move(nm, z):
        b = eb.get(nm)
        if b is None:
            return
        x, y = b.head.x, b.head.y
        L = max(b.tail.z - b.head.z, 0.005)
        b.head = Vector((x, y, z))
        b.tail = Vector((x, y, z + L))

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
    for b in eb:
        kids = list(b.children)
        if kids:
            b.tail = Vector((b.head.x, b.head.y, kids[0].head.z))
    bpy.ops.object.mode_set(mode="OBJECT")

    report["joint_z"] = {k: round(v, 4) for k, v in jz.items()}
    report["measured"] = {k: (None if v is None else round(v - lo.z, 4))
                          for k, v in m.items()}

    # ================================================== 2. weld + repair
    bones = {b.name: b for b in arm.data.bones}
    segs = [(nm, b.head_local.copy(), b.tail_local.copy())
            for nm, b in bones.items()]

    def is_arm(nm):
        return nm.split("_")[0] in ("shoulder", "upperarm", "lowerarm", "hand")

    def is_leg(nm):
        return nm.split("_")[0] in ("upperleg", "lowerleg", "foot")

    hip_z = bones["hip"].head_local.z
    knee_z = bones["lowerleg_l"].head_local.z

    for ob in meshes:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=WELD_R)
        bpy.ops.object.mode_set(mode="OBJECT")

        me = ob.data
        n = len(me.vertices)
        gidx = {g.index: g.name for g in ob.vertex_groups}
        gmap = {g.name: g for g in ob.vertex_groups}
        world = [ob.matrix_world @ v.co for v in me.vertices]

        # --- remove influences that are anatomically impossible -----------
        pruned = {"arm_on_leg": 0, "leg_on_arm": 0, "side_cross": 0}
        W = []
        for i, v in enumerate(me.vertices):
            d = {gidx.get(g.group, "?"): g.weight for g in v.groups
                 if g.weight > 1e-4}
            p = world[i]
            drop = []
            for nm in d:
                s = nm[-1] if nm.endswith(("_l", "_r")) else None
                if s == "l" and p.x < -0.020:
                    drop.append((nm, "side_cross"))
                elif s == "r" and p.x > 0.020:
                    drop.append((nm, "side_cross"))
                elif is_arm(nm) and p.z < hip_z - 0.055:
                    # an arm bone cannot own anything below the hip socket;
                    # this is the hand_l-on-thigh contamination that balloons
                    drop.append((nm, "arm_on_leg"))
                elif is_leg(nm) and p.z > hip_z + 0.16:
                    drop.append((nm, "leg_on_arm"))
            if drop:
                for nm, why in drop:
                    d.pop(nm, None)
                    pruned[why] += 1
                tot = sum(d.values())
                if tot > 1e-6:
                    for k in d:
                        d[k] /= tot
                else:
                    d = {"hip": 1.0}
            W.append(d)

        # --- smooth over the now-shared edges ----------------------------
        nbr = [[] for _ in range(n)]
        for e in me.edges:
            a, b = e.vertices
            nbr[a].append(b)
            nbr[b].append(a)
        for _ in range(SMOOTH):
            nw = []
            for i in range(n):
                acc = {}
                for k, w in W[i].items():
                    acc[k] = acc.get(k, 0.0) + 2.0 * w
                for j in nbr[i]:
                    for k, w in W[j].items():
                        acc[k] = acc.get(k, 0.0) + w
                items = sorted(acc.items(), key=lambda kv: -kv[1])[:MAX_INFL]
                tot = sum(w for _, w in items)
                nw.append({k: w / tot for k, w in items} if tot > 0 else {})
            W = nw

        for g in ob.vertex_groups:
            g.remove(range(n))
        for i in range(n):
            for nm, w in W[i].items():
                g = gmap.get(nm)
                if g is not None and w > 1e-4:
                    g.add([i], w, "REPLACE")

        report["objects"].append({"name": ob.name, "verts_before": len(pts),
                                  "verts_after": n, "pruned": pruned})

    # ================================================== 3. verify
    def positions():
        dg = bpy.context.evaluated_depsgraph_get()
        out = []
        for ob in meshes:
            ev = ob.evaluated_get(dg)
            mev = ev.to_mesh()
            for v in mev.vertices:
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
        for i in range(len(before)):
            dsp = (after[i] - before[i]).length
            if dsp >= 0.005:
                mov += 1
                own = sum(w for nm, w in infl[i].items() if nm in fam)
                if own < 0.10:
                    non += 1
                    worst = max(worst, dsp)
        tests[bone] = {"moved_ge_5mm": mov, "not_own_family": non,
                       "worst_m": round(worst, 4)}
    report["tests"] = tests

    # distance from each vertex to its dominant bone, the metric Godot reported
    far = 0
    for ob in meshes:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            if not v.groups:
                continue
            nm = gdx.get(max(v.groups, key=lambda g: g.weight).group, "?")
            seg = dict((a, (b, c)) for a, b, c in segs).get(nm)
            if seg is None:
                continue
            p = ob.matrix_world @ v.co
            if seg_dist(p, seg[0], seg[1]) > 0.25:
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