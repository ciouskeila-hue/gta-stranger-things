"""Per-bone fit report: for each bone, the z-range and count of the vertices it
DOMINATES. A correct skin has each bone owning a contiguous slab of the body
near its own rest position. A skin where the "head" bone owns vertices at 60% of
the body height is broken, regardless of what it looks like in the bind pose.

    blender --background --python bone_fit.py -- <glb1> [<glb2> ...]
Prints one block per file to stdout.
"""

import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)


def seg_dist(p, a, b):
    ab = b - a
    L2 = ab.length_squared
    if L2 < 1e-12:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
    return (p - (a + ab * t)).length


def report(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)

    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm is None:
        print("!! no armature in %s" % path)
        return
    bones = {b.name: b for b in arm.data.bones}
    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]

    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in meshes:
        for v in ob.data.vertices:
            w = ob.matrix_world @ v.co
            for i in range(3):
                lo[i] = min(lo[i], w[i])
                hi[i] = max(hi[i], w[i])
    H = hi.z - lo.z

    print("=" * 78)
    print("%s\n  objects=%d bones=%d verts=%d  bounds z %.4f..%.4f  (H=%.4f)"
          % (path.split("\\")[-1], len(meshes), len(bones),
             sum(len(o.data.vertices) for o in meshes), lo.z, hi.z, H))

    # vertices: world pos, dominant bone, weight, distance to own bone
    per_bone = {}
    stray = 0
    total = 0
    for ob in meshes:
        gidx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            total += 1
            if not v.groups:
                continue
            g = max(v.groups, key=lambda g: g.weight)
            nm = gidx.get(g.group, "?")
            w = ob.matrix_world @ v.co
            per_bone.setdefault(nm, {"n": 0, "zmin": 1e9, "zmax": -1e9,
                                     "xmin": 1e9, "xmax": -1e9, "d": 0.0})
            e = per_bone[nm]
            e["n"] += 1
            e["zmin"] = min(e["zmin"], w.z)
            e["zmax"] = max(e["zmax"], w.z)
            e["xmin"] = min(e["xmin"], w.x)
            e["xmax"] = max(e["xmax"], w.x)
            b = bones.get(nm)
            if b is not None:
                e["d"] += seg_dist(w, b.head_local, b.tail_local)
            else:
                stray += 1

    print("  %-12s %6s  %-14s %-16s %-14s %8s" %
          ("bone", "n", "z-frac", "x-range", "bone z", "meanD"))
    for nm, e in sorted(per_bone.items(),
                        key=lambda kv: -kv[1]["n"]):
        b = bones.get(nm)
        bz = "%.3f..%.3f" % (b.head_local.z, b.tail_local.z) if b else "-"
        print("  %-12s %6d  %.3f..%.3f   %+.3f..%+.3f   %-14s %7.3f" %
              (nm, e["n"], (e["zmin"] - lo.z) / max(H, 1e-6),
               (e["zmax"] - lo.z) / max(H, 1e-6),
               e["xmin"], e["xmax"], bz, e["d"] / max(e["n"], 1)))
    print("  vertices with no group: %d   dominant group not a bone: %d"
          % (total - sum(e["n"] for e in per_bone.values()), stray))


argv = sys.argv
sep = argv.index("--")
for p in argv[sep + 1:]:
    report(p)
