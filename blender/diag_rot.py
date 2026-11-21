"""Ground truth for one bone rotation: which vertices actually move, by how far,
and what they are weighted to. No extent proxies -- per-vertex displacement.

For each GLB: import, record world bind positions, rotate <bone> by <angle> about
its local Z, record again. Then report
  * total / max displacement, and the displacement centroid direction,
  * the largest movers with their weights,
  * how much of the surface carries this bone's family (weight >= 0.30),
  * how far that surface moves (mean displacement of the weighted verts).
The last line is the real test of a skin: a bone that owns a surface must move
that surface, and a bone that owns nothing must move nothing.

    blender --background --python diag_rot.py -- <glb> <bone> <angle_deg> ...
"""

import math
import os
import sys

import bpy
from mathutils import Quaternion, Vector

SKIP_OBJECTS = ("Icosphere",)


def body():
    return [o for o in bpy.data.objects
            if o.type == "MESH" and o.name not in SKIP_OBJECTS]


def positions(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for ob in objs:
        ev = ob.evaluated_get(dg)
        m = ev.to_mesh()
        for v in m.vertices:
            out.append(ev.matrix_world @ v.co)
        ev.to_mesh_clear()
    return out


def weights(objs):
    out = []
    for ob in objs:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            out.append({gdx.get(g.group, "?"): g.weight for g in v.groups
                        if g.weight > 1e-3})
    return out


def main():
    argv = sys.argv
    sep = argv.index("--")
    specs = argv[sep + 1:]

    for spec in specs:
        glb, bone, angle = spec.split("|")
        angle = float(angle)
        bpy.ops.wm.read_factory_settings(use_empty=True)
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.ops.import_scene.gltf(filepath=glb)
        arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
        tag = os.path.basename(glb) + "|" + bone
        if arm is None:
            print("!! no armature %s" % glb)
            continue
        objs = body()
        before = positions(objs)
        infl = weights(objs)

        lo = Vector((1e9, 1e9, 1e9))
        hi = Vector((-1e9, -1e9, -1e9))
        for p in before:
            for i in range(3):
                lo[i] = min(lo[i], p[i])
                hi[i] = max(hi[i], p[i])

        if bone == "none":
            after = before
        else:
            pb = arm.pose.bones.get(bone)
            if pb is None:
                print("!! no bone %s" % bone)
                continue
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Quaternion((0.0, 0.0, 1.0),
                                                math.radians(-angle))
            bpy.context.view_layer.update()
            after = positions(objs)

        fam = tuple(n for n in arm.data.bones.keys()
                    if n.split("_")[0] == bone.split("_")[0]
                    or n == bone)
        n = len(before)
        disp = [(after[i] - before[i]).length for i in range(n)]
        moved = [i for i in range(n) if disp[i] >= 0.005]

        dlo = Vector((1e9, 1e9, 1e9))
        dhi = Vector((-1e9, -1e9, -1e9))
        for p in after:
            for i in range(3):
                dlo[i] = min(dlo[i], p[i])
                dhi[i] = max(dhi[i], p[i])

        print("=" * 88)
        print("%s  verts=%d  angle=%.0f" % (tag, n, angle))
        print("  extents rest  x[%+.3f,%+.3f] y[%+.3f,%+.3f] z[%.3f,%.3f]"
              % (lo.x, hi.x, lo.y, hi.y, lo.z, hi.z))
        print("  extents posed x[%+.3f,%+.3f] y[%+.3f,%+.3f] z[%.3f,%.3f]"
              % (dlo.x, dhi.x, dlo.y, dhi.y, dlo.z, dhi.z))
        print("  moved>=5mm: %d   max disp %.4f m   sum disp %.2f m"
              % (len(moved), max(disp), sum(disp)))

        # vertices that strongly carry this bone
        strong = [i for i in range(n)
                  if infl[i].get(bone, 0.0) >= 0.30]
        if strong:
            print("  verts with %s>=0.30: %d  mean disp %.4f  max %.4f"
                  % (bone, len(strong),
                     sum(disp[i] for i in strong) / len(strong),
                     max(disp[i] for i in strong)))
        else:
            print("  verts with %s>=0.30: 0" % bone)

        print("  %-32s %7s  %s" % ("top movers [x,y,z]", "disp", "weights"))
        for i in sorted(range(n), key=lambda k: -disp[k])[:8]:
            p = before[i]
            ws = sorted(infl[i].items(), key=lambda kv: -kv[1])[:4]
            print("  [%+.3f,%+.3f,%.3f] %7.4f  %s"
                  % (p.x, p.y, p.z, disp[i],
                     "  ".join("%s:%.2f" % kv for kv in ws)))


main()