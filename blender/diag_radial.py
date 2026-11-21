"""Radial distance from the arm chain, for every arm-weighted vertex.

The lateral mask alone leaves the jacket's BACK PANEL on the arm bones: those
vertices sit at |x| 0.15-0.24 (outboard of x_arm, so the lateral gate passes
them) but 0.12-0.19 m behind the arm, while genuine sleeve geometry is within
0.068 m of the chain. Print the histogram so a radial gate can be placed in the
gap instead of picked by eye.

    blender --background --python diag_radial.py -- <src.glb> <side>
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
    segs = [(b.head_local.copy(), b.tail_local.copy()) for b in chain]

    def r_of(p):
        return min(seg_dist(p, a, b) for a, b in segs)

    hist = {}
    tot = 0
    worst = 0.0
    for ob in meshes:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            w = {gdx.get(g.group, "?"): g.weight for g in v.groups
                 if g.weight > 1e-3}
            # Same-side arm bones only: without this filter the opposite
            # side's arm weights are counted and the "distance to the arm
            # chain" is measured against the WRONG arm, which is what made a
            # first run report 757 vertices at 0.22-0.42 m on both sides.
            aw = sum(x for nm, x in w.items()
                     if nm.split("_")[0] in ARM_FAM
                     and nm.endswith("_" + side))
            if aw <= 0.20:
                continue
            tot += 1
            p = ob.matrix_world @ v.co
            r = r_of(p)
            worst = max(worst, r)
            b = int(min(r, 0.39) / 0.02) * 0.02
            hist[b] = hist.get(b, 0) + 1
    print("side=%s arm-weighted(.2+) verts=%d  max_r=%.3f" % (side, tot, worst))
    acc = 0
    for b in sorted(hist):
        acc += hist[b]
        print("  r %.2f-%.2f : %4d   cumulative %4d" % (b, b + 0.02, hist[b], acc))


main()