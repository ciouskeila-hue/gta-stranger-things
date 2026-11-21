"""Sweep the arm angle and report, per angle, how far the JACKET BODY moves.

The delivered capture shows the jacket flaring into a wing during Mike's
dialogue even with the radial gate in place, so the question is no longer
"which vertices are mis-weighted" but "at what arm angle does the shipped
geometry break". This sweeps abduction and forward lift and prints the peak
displacement of vertices that are NOT on the sleeve, so the angle at which the
look fails is a number instead of an impression.

Sleeve = within 0.09 m of the arm chain. Everything else arm-weighted is the
leak.

    blender --background --python sweep_angle.py -- <src.glb>
"""

import math
import sys

import bpy
from mathutils import Quaternion

ARM_FAM = ("shoulder", "upperarm", "lowerarm", "hand")


def seg_dist(p, a, b):
    ab = b - a
    l2 = ab.length_squared
    if l2 < 1e-12:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
    return (p - (a + ab * t)).length


def main():
    argv = sys.argv
    sep = argv.index("--")
    src = argv[sep + 1]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    chain = [b for b in arm.data.bones
             if b.name.split("_")[0] in ARM_FAM and b.name.endswith("_r")]
    segs = [(b.head_local.copy(), b.tail_local.copy()) for b in chain]
    world, infl = [], []
    for ob in meshes:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            world.append(ob.matrix_world @ v.co)
            infl.append({gdx.get(g.group, "?"): g.weight for g in v.groups
                         if g.weight > 1e-3})

    def r_of(p):
        return min(seg_dist(p, a, b) for a, b in segs)

    body = [i for i in range(len(world))
            if sum(w for nm, w in infl[i].items()
                   if nm.split("_")[0] in ARM_FAM
                   and nm.endswith("_r")) > 0.2
            and r_of(world[i]) > 0.09]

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

    before = positions()
    for deg in (20, 40, 55, 70, 85, 100):
        for mode in ("abd", "fwd"):
            pb = arm.pose.bones["upperarm_r"]
            pb.rotation_mode = "QUATERNION"
            if mode == "abd":
                q = Quaternion((0.0, 1.0, 0.0), math.radians(deg))
            else:
                q = Quaternion((1.0, 0.0, 0.0), math.radians(-deg))
            pb.rotation_quaternion = q
            bpy.context.view_layer.update()
            after = positions()
            mx = 0.0
            for i in body:
                mx = max(mx, (after[i] - before[i]).length)
            allmax = max((after[i] - before[i]).length for i in range(len(before)))
            print("%-4s %3d deg  body_peak=%.3f  any_peak=%.3f  body_n=%d" % (
                mode, deg, mx, allmax, len(body)))
            pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
            bpy.context.view_layer.update()


main()