"""Fine-grained tear sweep, and a per-rig safe envelope.

The coarse sweep showed mike opening a 48 mm gap at 10 degrees of forward arm
lift. 10 degrees is a small number and decides the whole design, so it has to be
resolved properly rather than guessed at: this walks 1, 2, 3 ... 20 degrees and
reports, at each, how many edges exceed a visible gap and where the worst one is.

    blender --background --python tear_fine.py -- <src.glb>
"""

import math
import sys

import bpy
from mathutils import Quaternion

ANGLES = (0, 1, 2, 3, 4, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60)


def deformed(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    m = ev.to_mesh()
    out = [ev.matrix_world @ v.co for v in m.vertices]
    ev.to_mesh_clear()
    return out


def main():
    src = sys.argv[sys.argv.index("--") + 1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    # Per-mesh edge lists. Flattening several meshes into one vertex array and
    # then indexing it with a mesh-local vertex index silently measures the wrong
    # pairs — the first run of this reported 1528 gaps at ZERO degrees on every
    # multi-mesh rig, which is impossible for a rigid transform.
    edges = []
    for oi, ob in enumerate(meshes):
        me = ob.data
        for e in me.edges:
            a, b = e.vertices
            pa = ob.matrix_world @ me.vertices[a].co
            pb = ob.matrix_world @ me.vertices[b].co
            edges.append((oi, a, b, (pb - pa).length, ob.name))

    name = src.split("\\")[-1]
    for side in ("r", "l"):
        bone = "upperarm_" + side
        if bone not in arm.pose.bones:
            continue
        pb = arm.pose.bones[bone]
        pb.rotation_mode = "QUATERNION"
        rest = pb.rotation_quaternion.copy()
        for axis_name, axis, sign in (("fwd", (1.0, 0, 0), -1.0),
                                      ("abd", (0, 1.0, 0), 1.0)):
            row = []
            safe = None
            for deg in ANGLES:
                pb.rotation_quaternion = rest @ Quaternion(axis, math.radians(sign * deg))
                bpy.context.view_layer.update()
                pos = [deformed(ob) for ob in meshes]
                gaps = [((pos[oi][a] - pos[oi][b]).length - rl) * 1000.0
                        for oi, a, b, rl, _n in edges]
                gaps.sort()
                n = len(gaps)
                p99 = gaps[min(int(n * 0.99), n - 1)]
                mx = gaps[-1]
                nbig = sum(1 for g in gaps if g > 15.0)
                row.append("%d:%.0f/%.0f(%d)" % (deg, p99, mx, nbig))
                if mx < 15.0:
                    safe = deg
            print("%s %-10s %s" % (name, bone + "/" + axis_name, " ".join(row)))
            print("   -> clean up to %s deg  (max gap < 15 mm)" % (
                str(safe) if safe is not None else "0"))
        pb.rotation_quaternion = rest
        bpy.context.view_layer.update()


main()