"""Second pass: connected components, exact body bounds, and arm-chain radial
distance statistics for mike_fixed.glb.

The first pass took its bounds from every object in the file, including a helper
"Icosphere", which inflated the height from the real 1.52 m to 2.45 m and put the
"hip band" over the arms as well. That made 38% of the band look contaminated
when a large part of it was the arms themselves. Corrected here.

What this answers, in order of what would make the fix safe:
  1. Is the jacket its own connected island? If yes, the fix is a per-island
     rule with no boundary to tear.
  2. For each island: bounds, vertex count, dominant bones.
  3. For arm-weighted vertices: radial distance to the arm bone CHAIN, split by
     whether the vertex is arm-dominant (real arm surface) or body-dominant
     (contamination). A clean separator means thresholding is safe.

    blender --background --python analyse_parts.py -- <glb> <out.json>
"""

import json
import sys

import bpy
from mathutils import Vector

ARM_BONES = ("shoulder_l", "upperarm_l", "lowerarm_l", "hand_l",
             "shoulder_r", "upperarm_r", "lowerarm_r", "hand_r")
ARM_TOKENS = ("upperarm", "lowerarm", "hand", "thumb", "index", "middle",
              "ring", "pinky", "finger")
SKIP_OBJECTS = ("Icosphere",)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def seg_dist(p, a, b):
    ab = b - a
    L2 = ab.length_squared
    if L2 < 1e-12:
        return (p - a).length, 0.0
    t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
    c = a + ab * t
    return (p - c).length, t


def main():
    argv = sys.argv
    sep = argv.index("--")
    glb = argv[sep + 1]
    out_path = argv[sep + 2]

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=glb)

    arm = None
    for ob in bpy.data.objects:
        if ob.type == "ARMATURE":
            arm = ob
            break
    if arm is None:
        raise SystemExit("no armature")

    # Arm chain segments in ARMATURE space. The mesh is parented to the armature
    # and both share the world transform, so armature space is the right frame
    # for comparing vertex positions with bone positions.
    chain = []
    for nm in ARM_BONES:
        b = arm.data.bones.get(nm)
        if b is None:
            continue
        chain.append((nm, b.head_local.copy(), b.tail_local.copy()))

    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]

    # --- exact body bounds, character only -------------------------------
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in meshes:
        for v in ob.data.vertices:
            w = ob.matrix_world @ v.co
            for i in range(3):
                lo[i] = min(lo[i], w[i])
                hi[i] = max(hi[i], w[i])
    height = hi.z - lo.z

    report = {
        "glb": glb,
        "bounds": {"min": [round(v, 5) for v in lo],
                   "max": [round(v, 5) for v in hi],
                   "height": round(height, 5)},
        "skipped_objects": [o.name for o in bpy.data.objects
                            if o.name in SKIP_OBJECTS],
        "islands": [],
        "stats": {},
    }

    for ob in meshes:
        groups = {g.index: g.name for g in ob.vertex_groups}
        me = ob.data
        nv = len(me.vertices)
        # world coords once
        wco = [ob.matrix_world @ v.co for v in me.vertices]

        # --- connected components via union-find on edges ----------------
        parent = list(range(nv))

        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x

        def union(a, b):
            ra, rb = find(a), find(b)
            if ra != rb:
                parent[rb] = ra

        for e in me.edges:
            union(e.vertices[0], e.vertices[1])
        comps = {}
        for i in range(nv):
            comps.setdefault(find(i), []).append(i)

        arm_radial_armdom = []
        arm_radial_bodydom = []
        contradicted = 0
        arm_dom_count = 0
        body_dom_arm_w = 0

        per_vert = []
        for v in me.vertices:
            aw = 0.0
            tot = 0.0
            top = None
            top_w = 0.0
            for g in v.groups:
                nm = groups.get(g.group, "")
                tot += g.weight
                if any(t in nm.lower() for t in ARM_TOKENS):
                    aw += g.weight
                if g.weight > top_w:
                    top_w = g.weight
                    top = nm
            p = wco[v.index]
            best = 1e9
            for nm, a, b in chain:
                d, t = seg_dist(p, a, b)
                best = min(best, d)
            is_arm_dom = bool(top and any(t in top.lower() for t in ARM_TOKENS))
            if is_arm_dom:
                arm_dom_count += 1
                if aw > 0.2:
                    arm_radial_armdom.append(best)
            else:
                if aw > 0.2:
                    body_dom_arm_w += 1
                    contradicted += 1
                    arm_radial_bodydom.append(best)
            per_vert.append((v.index, p, aw, tot, top, top_w, best, is_arm_dom))

        # --- islands ------------------------------------------------------
        islands = []
        for root, idxs in sorted(comps.items(), key=lambda kv: -len(kv[1])):
            ilo = Vector((1e9, 1e9, 1e9))
            ihi = Vector((-1e9, -1e9, -1e9))
            doms = {}
            for i in idxs:
                p = wco[i]
                for k in range(3):
                    ilo[k] = min(ilo[k], p[k])
                    ihi[k] = max(ihi[k], p[k])
                top = per_vert[i][4]
                doms[top] = doms.get(top, 0) + 1
            top3 = sorted(doms.items(), key=lambda kv: -kv[1])[:5]
            islands.append({
                "verts": len(idxs),
                "min": [round(v, 4) for v in ilo],
                "max": [round(v, 4) for v in ihi],
                "z_frac": [round((ilo.z - lo.z) / max(height, 1e-6), 3),
                           round((ihi.z - lo.z) / max(height, 1e-6), 3)],
                "dominant_bones": [[k, v] for k, v in top3],
            })
        report["islands"].extend(islands)

        def pct_stats(arr):
            if not arr:
                return None
            a = sorted(arr)
            n = len(a)
            return {
                "count": n,
                "min": round(a[0], 4),
                "p10": round(a[int(n * 0.10)], 4),
                "p50": round(a[int(n * 0.50)], 4),
                "p90": round(a[int(n * 0.90)], 4),
                "max": round(a[-1], 4),
            }

        report["stats"] = {
            "vertices": nv,
            "island_count": len(comps),
            "arm_dominant_verts": arm_dom_count,
            "body_dominant_with_arm_w_over_0p2": body_dom_arm_w,
            "radial_to_arm_chain_ARMDOM": pct_stats(arm_radial_armdom),
            "radial_to_arm_chain_BODYDOM_bad": pct_stats(arm_radial_bodydom),
        }

    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1)
    print("WROTE %s" % out_path)


main()
