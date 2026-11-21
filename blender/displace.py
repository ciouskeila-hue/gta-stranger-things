"""Which vertices does rotating ONE bone actually move, and which bones do those
vertices belong to?

This is the direct causal test for the jacket balloon. Rendering showed a large
patch of the left hip / trouser ballooning when only `upperarm_l` was rotated,
but a picture cannot say whether that patch is weighted to the arm (a weight
defect) or is simply the arm's own surface passing through the body (a bone
placement defect). The displacement field can.

It prints, for the top-moving vertices:
  - world position before/after
  - displacement magnitude
  - every bone influence with its weight
So the ownership of the moving mass is read directly, not inferred.

    blender --background --python displace.py -- <glb> <bone> <angle_deg> <out.json>
"""

import json
import math
import sys

import bpy
from mathutils import Quaternion, Vector

SKIP_OBJECTS = ("Icosphere",)


def body():
    return [o for o in bpy.data.objects
            if o.type == "MESH" and o.name not in SKIP_OBJECTS]


def eval_positions(meshes):
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for ob in meshes:
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        for v in me.vertices:
            out.append(ev.matrix_world @ v.co)
        ev.to_mesh_clear()
    return out


def main():
    argv = sys.argv
    sep = argv.index("--")
    glb = argv[sep + 1]
    bone = argv[sep + 2]
    ang = float(argv[sep + 3])
    out = argv[sep + 4]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = body()

    before = eval_positions(meshes)

    pb = arm.pose.bones[bone]
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = Quaternion((0.0, 0.0, 1.0), math.radians(-ang))
    bpy.context.view_layer.update()
    after = eval_positions(meshes)

    # weight table, flattened in the same vertex order eval_positions used
    infl = []
    for ob in meshes:
        gidx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            infl.append({gidx.get(g.group, "?"): round(g.weight, 3)
                         for g in v.groups if g.weight > 1e-3})

    disps = [( (after[i] - before[i]).length, i) for i in range(len(before))]
    disps.sort(reverse=True)

    own = {}
    for d, i in disps:
        if d < 0.005:
            break
        dom = max(infl[i].items(), key=lambda kv: kv[1])[0] if infl[i] else "-"
        own[dom] = own.get(dom, 0) + 1

    report = {
        "glb": glb, "bone": bone, "angle": ang,
        "moved_ge_5mm": sum(1 for d, _ in disps if d >= 0.005),
        "moved_by_dominant_bone": dict(sorted(own.items(),
                                              key=lambda kv: -kv[1])),
        "largest": [],
    }
    for d, i in disps[:20]:
        report["largest"].append({
            "disp": round(d, 4),
            "pos": [round(c, 4) for c in before[i]],
            "infl": infl[i],
        })

    # Anything that moves a LOT but carries little/no weight from the rotated
    # bone is the defect: its motion comes entirely from a bone it does not own.
    key = bone
    no_own = [e for e in report["largest"] if e["infl"].get(key, 0.0) < 0.10]
    report["large_moves_without_owning_bone"] = no_own

    with open(out, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1)

    print("=" * 90)
    print("%s  rotate %s by %.0f deg" % (glb.split("\\")[-1], bone, ang))
    print("  vertices moving >=5 mm: %d" % report["moved_ge_5mm"])
    print("  by dominant bone of the moving vertex:")
    for k, v in report["moved_by_dominant_bone"].items():
        print("    %-14s %d" % (k, v))
    print("  largest moves:")
    for e in report["largest"][:8]:
        print("    %.3f m at %-28s infl=%s"
              % (e["disp"], str(e["pos"]), e["infl"]))
    print("  moved hard but does NOT own %s: %d" % (bone, len(no_own)))
    for e in no_own[:6]:
        print("    %.3f m at %-28s infl=%s"
              % (e["disp"], str(e["pos"]), e["infl"]))
    print("WROTE %s" % out)


main()