"""Cross-rig skin audit. For every character GLB, bucket vertices by height
band and report which bone dominates each band. A correct humanoid skin has a
monotone map from band to bone; a broken one has head owning the pelvis.

Also reports, per bone, the percentile spread of "distance from dominated
vertex to its own bone segment", which is the width test: real arm surface sits
0.02-0.12 m from the arm bone; a torso vertex pinned to an arm bone sits at the
body's half-width away from it.

    blender --background --python skin_audit.py -- <glb> [<glb> ...]
"""

import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)
BANDS = 20


def seg_dist(p, a, b):
    ab = b - a
    L2 = ab.length_squared
    if L2 < 1e-12:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
    return (p - (a + ab * t)).length


def pct(a, q):
    if not a:
        return float("nan")
    a = sorted(a)
    return a[min(len(a) - 1, int(len(a) * q))]


def report(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)

    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm is None:
        print("!! no armature: %s" % path)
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
    if H <= 1e-6:
        print("!! zero height: %s" % path)
        return

    print("=" * 92)
    print("%-16s verts=%d bones=%d  H=%.3f" %
          (path.split("\\")[-1], sum(len(o.data.vertices) for o in meshes),
           len(bones), H))

    # ---- band -> dominant bone counts -----------------------------------
    bandtab = [dict() for _ in range(BANDS)]
    per_bone_d = {}
    per_bone_n = {}
    for ob in meshes:
        gidx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            if not v.groups:
                continue
            g = max(v.groups, key=lambda gg: gg.weight)
            nm = gidx.get(g.group, "?")
            w = ob.matrix_world @ v.co
            b = int((w.z - lo.z) / H * BANDS)
            b = max(0, min(BANDS - 1, b))
            bandtab[b][nm] = bandtab[b].get(nm, 0) + 1
            per_bone_n[nm] = per_bone_n.get(nm, 0) + 1
            if nm in bones:
                per_bone_d.setdefault(nm, []).append(
                    seg_dist(w, bones[nm].head_local, bones[nm].tail_local))

    print("  %-9s %6s  %s" % ("z-band", "n", "dominant bones (count)"))
    for i in range(BANDS - 1, -1, -1):
        row = bandtab[i]
        n = sum(row.values())
        top = sorted(row.items(), key=lambda kv: -kv[1])[:4]
        print("  %.2f-%.2f %6d  %s" %
              (i / BANDS, (i + 1) / BANDS, n,
               "  ".join("%s:%d" % (k, c) for k, c in top)))

    print("  -- distance from dominated vertices to own bone (m) --")
    print("  %-12s %6s %6s %6s %6s %6s %7s" %
          ("bone", "n", "p10", "p50", "p90", "p99", "max"))
    for nm in sorted(per_bone_n, key=lambda k: -per_bone_n[k]):
        d = per_bone_d.get(nm, [])
        if not d:
            print("  %-12s %6d  (not a bone)" % (nm, per_bone_n[nm]))
            continue
        print("  %-12s %6d %6.3f %6.3f %6.3f %6.3f %7.3f" %
              (nm, per_bone_n[nm], pct(d, .10), pct(d, .50),
               pct(d, .90), pct(d, .99), max(d)))


argv = sys.argv
sep = argv.index("--")
for p in argv[sep + 1:]:
    report(p)
