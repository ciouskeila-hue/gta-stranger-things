"""Where are the arm-weighted vertices that sit far from the arm chain?

diag_wings.py showed 757 vertices with >0.2 arm weight at a distance of
0.15-0.25 m from the arm chain -- inside the 0.25 m gate probe_weight_audit.gd
uses, which is why the audit reads clean while the render of a gesture shows the
jacket flaring into wings. This dumps those vertices so the boundary can be
drawn from the mesh instead of from a threshold.

    blender --background --python diag_far.py -- <src.glb> <side>
"""

import sys

import bpy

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
    src, side = argv[sep + 1], argv[sep + 2]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    chain = [b for b in arm.data.bones
             if b.name.split("_")[0] in ARM_FAM and b.name.endswith("_" + side)]
    segs = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in chain]

    def arm_dist(p):
        return min(seg_dist(p, a, b) for _, a, b in segs)

    rows = []
    for ob in meshes:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            p = ob.matrix_world @ v.co
            w = {gdx.get(g.group, "?"): g.weight for g in v.groups
                 if g.weight > 1e-3}
            w = {nm: x for nm, x in w.items()
                 if nm.split("_")[0] not in ARM_FAM
                 or nm.endswith("_" + side)}
            aw = sum(x for nm, x in w.items() if nm.split("_")[0] in ARM_FAM)
            if aw <= 0.20:
                continue
            d = arm_dist(p)
            if d <= 0.10:
                continue
            rows.append((d, aw, p, max(w, key=w.get), w))
    rows.sort(reverse=True)
    print("far+arm-weighted: %d" % len(rows))
    print("arm chain segments:")
    for nm, a, b in segs:
        print("  %-14s (%.3f,%.3f,%.3f) -> (%.3f,%.3f,%.3f)" % (
            nm, a.x, a.y, a.z, b.x, b.y, b.z))
    for d, aw, p, dom, w in rows[:40]:
        print("  d=%.3f arm_w=%.2f p=(%6.3f,%6.3f,%6.3f) dom=%s  %s" % (
            d, aw, p.x, p.y, p.z, dom,
            " ".join("%s:%.2f" % (k, w[k]) for k in sorted(w,
                                                            key=w.get,
                                                            reverse=True)[:4])))
    xs = sorted(abs(p.x) for _, _, p, _, _ in rows)
    if xs:
        for q in (0.0, 0.1, 0.25, 0.5, 0.75, 0.9, 1.0):
            print("  |x| p%-3.0f = %.4f" % (q * 100, xs[min(len(xs) - 1,
                                                            int(q * len(xs)))]))
    zs = sorted(p.z for _, _, p, _, _ in rows)
    if zs:
        print("  z  min=%.3f p10=%.3f med=%.3f p90=%.3f max=%.3f" % (
            zs[0], zs[int(0.1 * len(zs))], zs[len(zs) // 2],
            zs[int(0.9 * len(zs))], zs[-1]))


main()