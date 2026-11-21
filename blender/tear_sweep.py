"""How far can each rig's upper arm rotate before the SLEEVE tears open?

`sweep_angle.py` already established that no vertex beyond 9 cm of the arm chain
carries meaningful arm weight on mike, i.e. the jacket wings are not a weighting
leak. What is left is the sleeve geometry itself. A tear is not "a vertex moved":
a whole limb moves. A tear is two vertices that are ADJACENT in the rest mesh and
far apart once skinned.

So this rotates `upperarm_<side>` by a known angle, evaluates the deformed mesh
through Blender's own modifier stack, and reports the absolute elongation of every
mesh edge, in millimetres. The angle at which the 99th percentile leaves the
crease range is that asset's limit — a property of the mesh, not a guess.

    blender --background --python tear_sweep.py -- <src.glb>
"""

import math
import sys

import bpy
from mathutils import Quaternion

ANGLES = (0, 10, 20, 30, 40, 50, 60, 70, 80, 90)
#: A 25 mm gap between vertices that were adjacent at rest is a visible hole.
TEAR_MM = 25.0


def deformed(obj):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    m = ev.to_mesh()
    out = [ev.matrix_world @ v.co for v in m.vertices]
    ev.to_mesh_clear()
    return out


def main():
    argv = sys.argv
    src = argv[argv.index("--") + 1]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    # Rest edge lengths, in world space, and the vertex pairs they connect.
    edges = []
    for ob in meshes:
        me = ob.data
        for e in me.edges:
            a, b = e.vertices
            pa = ob.matrix_world @ me.vertices[a].co
            pb = ob.matrix_world @ me.vertices[b].co
            edges.append((a, b, (pb - pa).length, ob.name))
    if not edges:
        print("no edges")
        return

    for side in ("r", "l"):
        bone = "upperarm_" + side
        if bone not in arm.pose.bones:
            print("skip %s" % bone)
            continue
        pb = arm.pose.bones[bone]
        pb.rotation_mode = "QUATERNION"
        rest = pb.rotation_quaternion.copy()

        for axis_name, axis in (("fwd", (1.0, 0.0, 0.0)), ("abd", (0.0, 1.0, 0.0))):
            row = []
            for deg in ANGLES:
                q = Quaternion(axis, math.radians(-float(deg) if axis_name == "fwd"
                                                  else float(deg)))
                pb.rotation_quaternion = rest @ q
                bpy.context.view_layer.update()

                pos = []
                for ob in meshes:
                    pos.extend(deformed(ob))
                gaps = []
                for a, b, rl, _nm in edges:
                    pl = (pos[a] - pos[b]).length
                    gaps.append((pl - rl) * 1000.0)
                gaps.sort()
                n = len(gaps)
                p95 = gaps[min(int(n * 0.95), n - 1)]
                p99 = gaps[min(int(n * 0.99), n - 1)]
                mx = gaps[-1]
                row.append("%s%d=%.1f/%.1f/%.1f" % (axis_name, deg, p95, p99, mx))
            print("%s %-4s %s" % (src.split("\\")[-1], bone, " ".join(row)))

            # First angle whose worst-case gap exceeds TEAR_MM.
            first = None
            for entry in row:
                if float(entry.split("=")[1].split("/")[2]) > TEAR_MM:
                    first = entry.split("=")[0]
                    break
            print("   -> %s first tear at %s deg" % (bone, first if first else "none<=90"))

        pb.rotation_quaternion = rest
        bpy.context.view_layer.update()


main()