"""Is the skin actually assigned to the bones nearest each vertex?

For every vertex, find the nearest bone segment (all bones), then compare with
the bone that actually carries the largest weight. A healthy skin agrees almost
everywhere. Anything else means the mesh is bound to bones that are physically
somewhere else, and no amount of runtime repair can fix it: rotating a far-away
bone still drags the vertex.

Also prints, per body region, exactly which bones own it, so the report can be
read without guessing.

    blender --background --python weight_sanity.py -- <glb> [<glb> ...]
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


def body_meshes():
    return [o for o in bpy.data.objects
            if o.type == "MESH" and o.name not in SKIP_OBJECTS]


def report(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)

    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm is None:
        print("!! no armature: %s" % path)
        return
    bones = [b for b in arm.data.bones]
    segs = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in bones]
    meshes = body_meshes()

    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in meshes:
        for v in ob.data.vertices:
            w = ob.matrix_world @ v.co
            for i in range(3):
                lo[i] = min(lo[i], w[i])
                hi[i] = max(hi[i], w[i])
    H = hi.z - lo.z

    total = 0
    agree = 0
    agree_top3 = 0
    worst = []
    # region -> dominant bone histogram
    regions = {}

    for ob in meshes:
        gidx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            if not v.groups:
                total += 1
                continue
            total += 1
            p = ob.matrix_world @ v.co
            dists = [(seg_dist(p, a, b), nm) for nm, a, b in segs]
            dists.sort()
            nearest = dists[0][1]
            top3 = set(nm for _, nm in dists[:3])

            ws = sorted([(g.weight, gidx.get(g.group, "?")) for g in v.groups],
                        reverse=True)
            dom = ws[0][1]
            if dom == nearest:
                agree += 1
            if any(nm in top3 for _, nm in ws[:3]):
                agree_top3 += 1
            else:
                worst.append((dists[0][0], p, dom, nearest))

            zf = (p.z - lo.z) / max(H, 1e-6)
            if zf < 0.06:
                r = "foot"
            elif zf < 0.20:
                r = "shin"
            elif zf < 0.42:
                r = "thigh"
            elif zf < 0.55:
                r = "pelvis"
            elif zf < 0.72:
                r = "torso"
            elif zf < 0.82:
                r = "chest"
            elif zf < 0.88:
                r = "neck"
            else:
                r = "head"
            side = "L" if p.x > 0.02 else ("R" if p.x < -0.02 else "C")
            key = r + "_" + side
            regions.setdefault(key, {})
            regions[key][dom] = regions[key].get(dom, 0) + 1

    print("=" * 96)
    print("%s   verts=%d  H=%.3f" % (path.split("\\")[-1], total, H))
    print("  dominant bone == nearest bone : %d (%.1f%%)"
          % (agree, 100.0 * agree / max(total, 1)))
    print("  true bone present in top-3    : %d (%.1f%%)"
          % (agree_top3, 100.0 * agree_top3 / max(total, 1)))
    print("  %-10s %-44s" % ("region", "dominant bones (count)"))
    for k in sorted(regions):
        row = regions[k]
        n = sum(row.values())
        top = sorted(row.items(), key=lambda kv: -kv[1])[:5]
        print("  %-10s n=%-6d %s" % (k, n,
              "  ".join("%s:%d" % (a, b) for a, b in top)))
    if worst:
        worst.sort(reverse=True)
        print("  worst 6 (nearest bone is NOT among the top-3 weights):")
        for d, p, dom, near in worst[:6]:
            print("    at (%.3f, %.3f, %.3f)  dom=%-12s nearest=%-12s nearestD=%.3f"
                  % (p.x, p.y, p.z, dom, near, d))


argv = sys.argv
sep = argv.index("--")
for p in argv[sep + 1:]:
    report(p)
