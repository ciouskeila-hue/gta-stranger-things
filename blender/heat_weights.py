"""Rebuild mike's skin with a real solve (Bone Heat) on top of the measured
skeleton, then fill in the islands heat cannot reach.

WHY NOT ANOTHER PRUNE
Two prune attempts are recorded and both made it worse:
  * absolute gate using the torso half-width -> pruned the arms too (a 90 deg
    arm lift moved the mesh by 0.0000 m),
  * relative "reach ratio" gate -> left 381 of 394 still-moving vertices
    unowned, and the render showed stretched ribbons hanging off the hem.
Removing 3000 influences from a field that was built by proximity cannot
produce a smooth field: every removed patch becomes a step, and the mesh is
1082 disconnected islands, so the step has no neighbour to blend against.

So the field is solved rather than edited. `ARMATURE_AUTO` is Blender's bone
heat solve: it diffuses weights along the surface and produces a continuous
field by construction. Its known weakness is exactly this mesh -- islands it
cannot reach are left empty -- so every vertex with no weight afterwards is
filled from a FIXED-RADIUS envelope around the bone segments.

    blender --background --python heat_weights.py -- <src.glb> <dst.glb> <report.json>
"""

import json
import math
import sys

import bpy
from mathutils import Quaternion, Vector

SKIP_OBJECTS = ("Icosphere",)
ENVELOPE_R = 0.055     # metres; fallback only, for islands heat cannot reach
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
    src = argv[sep + 1]
    dst = argv[sep + 2]
    rep = argv[sep + 3]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]

    report = {"src": src, "objects": [], "filled": 0, "heat_failed": 0}

    for ob in meshes:
        # Bone heat needs a parent-child armature deform relationship. Re-do it
        # so the solve runs on the CURRENT skeleton, not the imported one.
        ob.parent = arm
        ob.matrix_parent_inverse = arm.matrix_world.inverted()
        mod = next((m for m in ob.modifiers if m.type == "ARMATURE"), None)
        if mod is None:
            mod = ob.modifiers.new("Armature", "ARMATURE")
        mod.object = arm

        # drop the old groups so nothing of the proximity field survives
        while ob.vertex_groups:
            ob.vertex_groups.remove(ob.vertex_groups[0])

        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        arm.select_set(True)
        bpy.context.view_layer.objects.active = arm
        ok = True
        try:
            bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        except Exception as exc:                    # noqa: BLE001
            ok = False
            report["heat_failed"] += 1
            report.setdefault("heat_error", str(exc))
        bpy.ops.object.select_all(action="DESELECT")

        me = ob.data
        n = len(me.vertices)
        gname = {g.name: g for g in ob.vertex_groups}
        for b in arm.data.bones:
            if b.name not in gname:
                gname[b.name] = ob.vertex_groups.new(name=b.name)

        # ---- fill islands the heat solve could not reach -------------------
        segs = [(b.name, b.head_local.copy(), b.tail_local.copy())
                for b in arm.data.bones]
        world = [ob.matrix_world @ v.co for v in me.vertices]
        empty = [i for i, v in enumerate(me.vertices) if not v.groups]
        report["filled"] += len(empty)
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

        report["objects"].append({"name": ob.name, "verts": n,
                                  "empty_before_fill": len(empty),
                                  "heat_ok": ok})

    # ---- the test that caught the balloon ---------------------------------
    def eval_positions():
        dg = bpy.context.evaluated_depsgraph_get()
        out = []
        for ob in meshes:
            ev = ob.evaluated_get(dg)
            mev = ev.to_mesh()
            for v in mev.vertices:
                out.append(ev.matrix_world @ v.co)
            ev.to_mesh_clear()
        return out

    before = eval_positions()
    pb = arm.pose.bones["upperarm_l"]
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = Quaternion((0.0, 0.0, 1.0), math.radians(-90))
    bpy.context.view_layer.update()
    after = eval_positions()

    infl = []
    for ob in meshes:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            infl.append({gdx.get(g.group, "?"): w for g in v.groups
                         if w > 1e-3})
    movers = non_own = 0
    worst = 0.0
    for i in range(len(before)):
        dsp = (after[i] - before[i]).length
        if dsp >= 0.005:
            movers += 1
            own = sum(w for nm, w in infl[i].items()
                      if nm in ("upperarm_l", "lowerarm_l", "hand_l",
                                "shoulder_l"))
            if own < 0.10:
                non_own += 1
                worst = max(worst, dsp)
    report["arm_lift_test"] = {"moved_ge_5mm": movers,
                               "moved_but_not_arm_owned": non_own,
                               "worst_such_move_m": round(worst, 4)}
    pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
    bpy.context.view_layer.update()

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