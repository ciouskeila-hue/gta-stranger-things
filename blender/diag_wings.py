"""Which vertices actually fly when the arm chain rotates?

The render of the cutscene take shows the jacket flaring into two wings during
mike's dialogue gestures, even though probe_weight_audit.gd reports 0 vertices
further than 0.25 m from their own bone. So the audit's criterion is not the
one that matters here: those wings are not "far from their bone", they are
JACKET BODY vertices sitting close enough to a swung arm bone to be dragged by
it.

Print, for one arm rotation, the vertices that move furthest along with the
weight they carry, the distance from their rest position to the arm chain, and
where they sit in x/z, so the gate that removes them can be measured instead of
guessed.

    blender --background --python diag_wings.py -- <src.glb> <bone> <deg>
"""

import sys

import bpy
from mathutils import Quaternion, Vector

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
    src, bone, deg_s = argv[sep + 1], argv[sep + 2], argv[sep + 3]
    deg = float(deg_s)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    side = bone.split("_")[-1]
    chain = [b for b in arm.data.bones
             if b.name.split("_")[0] in ARM_FAM
             and b.name.endswith("_" + side)]
    segs = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in chain]

    def arm_dist(p):
        return min(seg_dist(p, a, b) for _, a, b in segs)

    infl = []
    world = []
    for ob in meshes:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            world.append(ob.matrix_world @ v.co)
            infl.append({gdx.get(g.group, "?"): g.weight for g in v.groups
                         if g.weight > 1e-3})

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
    pb = arm.pose.bones[bone]
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = Quaternion((0.0, 0.0, 1.0),
                                        __import__("math").radians(-deg))
    bpy.context.view_layer.update()
    after = positions()

    rows = []
    for i in range(len(before)):
        d = (after[i] - before[i]).length
        if d < 0.01:
            continue
        aw = sum(w for nm, w in infl[i].items()
                 if nm.split("_")[0] in ARM_FAM)
        rows.append((d, i, aw, arm_dist(world[i]), world[i]))
    rows.sort(reverse=True)

    print("bone=%s deg=%.0f  moved>1cm=%d" % (bone, deg, len(rows)))
    scale = deg / 90.0
    print("displacement normalised to 90 deg (x%.2f):" % (1.0 / max(scale, 1e-6)))
    for d, i, aw, ad, p in rows[:26]:
        print("  d=%.3f@90 d=%.3f  arm_w=%.2f  arm_dist=%.3f  "
              "p=(%6.3f,%6.3f,%6.3f)  dom=%s" % (
                  d / max(scale, 1e-6), d, aw, ad, p.x, p.y, p.z,
                  max(infl[i], key=infl[i].get) if infl[i] else "?"))

    # How far out from the arm chain does the arm-weighted set reach?
    for lim in (0.06, 0.08, 0.10, 0.12, 0.15, 0.20):
        n = sum(1 for i in range(len(world))
                if sum(w for nm, w in infl[i].items()
                       if nm.split("_")[0] in ARM_FAM) > 0.20
                and arm_dist(world[i]) > lim)
        print("  arm-weighted (>0.2) vertices farther than %.2f m from the "
              "arm chain: %d" % (lim, n))


main()