"""Is each bone actually inside the geometry it is supposed to drive?

Every weight scheme assumes yes. If `upperarm_l` runs through empty space, or
through the jacket body rather than the sleeve, no assignment can ever lift the
arm. Measure it rather than assume: for each bone, the number of mesh vertices
within R of its segment, the closest one, and the bone's world head/tail.

Runs on every GLB on the command line so mike_real (good numbers) and the
rebuilt files can be compared bone by bone.

    blender --background --python bones_vs_mesh.py -- <glb> ...
"""

import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)
R = 0.06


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
    for glb in argv[sep + 1:]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=glb)
        arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
        if arm is None:
            print("!! no armature %s" % glb)
            continue
        pts = []
        for ob in bpy.data.objects:
            if ob.type == "MESH" and ob.name not in SKIP_OBJECTS:
                pts += [ob.matrix_world @ v.co for v in ob.data.vertices]

        print("=" * 96)
        print(glb)
        print("%-14s %-26s %-26s %6s %7s %s"
              % ("bone", "head xyz", "tail xyz", "n<%.0fcm" % (R * 100),
                 "nearest", "len"))
        for b in arm.data.bones:
            h, t = b.head_local, b.tail_local
            ds = [seg_dist(p, h, t) for p in pts]
            near = sum(1 for d in ds if d < R)
            mn = min(ds) if ds else float("nan")
            print("%-14s (%+.3f,%+.3f,%.3f)     (%+.3f,%+.3f,%.3f)     %6d %7.4f %.3f"
                  % (b.name, h.x, h.y, h.z, t.x, t.y, t.z, near, mn,
                     (t - h).length))


main()