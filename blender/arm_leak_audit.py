"""Name the vertices that make mike's sleeve tear, and measure WHY they tear.

`tear_where.py` put every bad edge at a vertex pair of the form
`hip:1.00` <-> `hand_r:0.42, hip:0.31` at rest z ~ 0.73, i.e. a hoodie-pocket
vertex that is half-owned by the HAND. When the hand swings the pocket follows,
and the seam to the hip opens.

The question this answers is whether that ownership is legitimate: is such a
vertex actually on the hand (in which case the bone is misplaced) or on the hip
(in which case the weight is wrong)? Distance to the bone segments decides it,
which is a number, not an opinion.

    blender --background --python arm_leak_audit.py -- <src.glb>
"""

import sys

import bpy


def seg_dist(p, a, b):
    ab = b - a
    l2 = ab.length_squared
    if l2 < 1e-12:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
    return (p - (a + ab * t)).length


def main():
    src = sys.argv[sys.argv.index("--") + 1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    bones = {b.name: (b.head_local.copy(), b.tail_local.copy())
             for b in arm.data.bones}
    torso = [nm for nm in ("hip", "spine_01", "spine_02", "spine_03")
             if nm in bones]
    ARM = ("shoulder", "upperarm", "lowerarm", "hand")

    print("bones:", ", ".join("%s(%.3f-%.3f)" % (n, bones[n][0].z, bones[n][1].z)
                              for n in sorted(bones) if n.split("_")[0] in ARM))

    # Accumulate, per arm bone, the vertices it owns and how far they are from
    # that bone's own segment versus from the nearest torso bone.
    stats = {}
    leaks = []
    total = 0
    for ob in meshes:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            p = ob.matrix_world @ v.co
            total += 1
            own = {}
            for g in v.groups:
                if g.weight > 1e-3:
                    own[gdx.get(g.group, "?")] = g.weight
            arm_w = sum(w for n, w in own.items()
                        if n.split("_")[0] in ARM and n.endswith("_r"))
            if arm_w < 0.2:
                continue
            d_torso = min(seg_dist(p, *bones[n]) for n in torso) if torso else 1e9
            d_arm = min(seg_dist(p, *bones[n]) for n in bones
                        if n.split("_")[0] in ARM and n.endswith("_r"))
            dom = max(own.items(), key=lambda t: t[1])[0]
            stats.setdefault(dom, [0, 0])
            stats[dom][0] += 1
            # A leak: the vertex is clearly closer to the torso than to the arm
            # chain, yet the arm owns >=20% of it.
            if d_arm > d_torso * 1.25 and d_torso < 0.12:
                stats[dom][1] += 1
                leaks.append((arm_w, d_arm, d_torso, p, dom, own))

    print("%s: %d verts, %d with arm_r weight >= 0.2" % (
        src.split("\\")[-1], total, sum(v[0] for v in stats.values())))
    for dom in sorted(stats, key=lambda k: -stats[k][1]):
        n, lk = stats[dom]
        print("  dominant %-14s %5d verts  %5d leak (torso-closer)" % (dom, n, lk))

    leaks.sort(key=lambda t: -t[1])
    print("worst leaks by (arm distance - torso distance):")
    for arm_w, d_arm, d_torso, p, dom, own in leaks[:15]:
        print("   arm_w=%.2f  d_arm=%.3f  d_torso=%.3f  (%.3f %.3f %.3f)  dom=%s  %s" % (
            arm_w, d_arm, d_torso, p.x, p.y, p.z, dom,
            " ".join("%s:%.2f" % t for t in
                     sorted(own.items(), key=lambda t: -t[1])[:4])))


main()
