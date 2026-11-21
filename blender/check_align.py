"""Is my vertex-index alignment between `ob.data.vertices` and the EVALUATED
mesh wrong? The 100%-not-owned result is impossible unless it is.

Prints, for a handful of vertices: rest position, whether the evaluated
position matches, and the weights of the vertices that actually move most.
If the moving vertex's own weight list has no arm bone but its neighbour at the
same index does, the two lists are offset.

    blender --background --python check_align.py -- <glb>
"""

import math
import sys

import bpy
from mathutils import Quaternion, Vector

SKIP_OBJECTS = ("Icosphere",)


def main():
    argv = sys.argv
    sep = argv.index("--")
    glb = argv[sep + 1]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]

    print("meshes:")
    for ob in meshes:
        print("  %-46s data.vertices=%d  groups=%d"
              % (ob.name, len(ob.data.vertices), len(ob.vertex_groups)))
        dg = bpy.context.evaluated_depsgraph_get()
        ev = ob.evaluated_get(dg)
        mev = ev.to_mesh()
        print("      evaluated vertices=%d polygons=%d"
              % (len(mev.vertices), len(mev.polygons)))
        ev.to_mesh_clear()

    ob = meshes[0]
    gdx = {g.index: g.name for g in ob.vertex_groups}
    rest = [ob.matrix_world @ v.co for v in ob.data.vertices]
    wts = [{gdx.get(g.group, "?"): round(g.weight, 3) for g in v.groups}
           for v in ob.data.vertices]

    def evco():
        dg = bpy.context.evaluated_depsgraph_get()
        ev = ob.evaluated_get(dg)
        mev = ev.to_mesh()
        out = [ev.matrix_world @ v.co for v in mev.vertices]
        ev.to_mesh_clear()
        return out

    base = evco()
    # how far is the evaluated bind pose from the raw mesh? nonzero here means
    # the armature is already deforming at rest, i.e. the bones do not match the
    # bind pose.
    err = max((base[i] - rest[i]).length for i in range(min(len(base), len(rest))))
    print("  max |evaluated_bind - raw| = %.6f m" % err)

    pb = arm.pose.bones["upperarm_l"]
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = Quaternion((0.0, 0.0, 1.0), math.radians(-90))
    bpy.context.view_layer.update()
    after = evco()

    mv = sorted(range(min(len(base), len(after))),
                key=lambda i: -(after[i] - base[i]).length)[:10]
    print("  top movers: index, displacement, POSITION, weights")
    for i in mv:
        print("    %6d  %.4f  %-30s %s"
              % (i, (after[i] - base[i]).length,
                 str([round(c, 3) for c in rest[i]]), wts[i]))


main()