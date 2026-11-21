"""Is the right arm's leak separable by RADIUS or by DEPTH (y)?

diag_radial.py: the left arm chain owns nothing beyond 0.078 m, while the right
owns a second population reaching 0.191 m -- the jacket's back panel. Two gates
could remove it: a radial limit around the arm chain, or a forward/back limit in
y (the leak sits at y +0.19, the sleeve at y -0.07..+0.05). Print each
population's y and x range, per side, so the gate is chosen by whether a GAP
exists rather than by which one is easier to write.

    blender --background --python diag_gate.py -- <src.glb>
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
    src = argv[sep + 1]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    for side in ("l", "r"):
        chain = [b for b in arm.data.bones
                 if b.name.split("_")[0] in ARM_FAM
                 and b.name.endswith("_" + side)]
        segs = [(b.head_local.copy(), b.tail_local.copy()) for b in chain]

        def r_of(p):
            return min(seg_dist(p, a, b) for a, b in segs)

        rows = []
        for ob in meshes:
            gdx = {g.index: g.name for g in ob.vertex_groups}
            for v in ob.data.vertices:
                w = {gdx.get(g.group, "?"): g.weight for g in v.groups
                     if g.weight > 1e-3}
                aw = sum(x for nm, x in w.items()
                         if nm.split("_")[0] in ARM_FAM
                         and nm.endswith("_" + side))
                if aw <= 0.20:
                    continue
                p = ob.matrix_world @ v.co
                rows.append((r_of(p), p, aw))
        print("=== side %s  arm-weighted=%d" % (side, len(rows)))
        for lo, hi in ((0.0, 0.04), (0.04, 0.06), (0.06, 0.08), (0.08, 0.10),
                       (0.10, 0.13), (0.13, 0.16), (0.16, 0.20)):
            sel = [(p, aw) for r, p, aw in rows if lo <= r < hi]
            if not sel:
                continue
            ys = sorted(p.y for p, _ in sel)
            xs = sorted(abs(p.x) for p, _ in sel)
            zs = sorted(p.z for p, _ in sel)
            print("  r %.2f-%.2f n=%4d  y[%.3f..%.3f med %.3f]  "
                  "|x|[%.3f..%.3f]  z[%.3f..%.3f]" % (
                      lo, hi, len(sel), ys[0], ys[-1], ys[len(ys) // 2],
                      xs[0], xs[-1], zs[0], zs[-1]))


main()