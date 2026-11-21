"""Dump the skin weights of mike_fixed.glb so the jacket contamination can be
fixed at the source instead of patched at runtime.

Read-only: imports the GLB, lists every armature and mesh, and for each mesh
reports how many vertices are driven by arm bones at a height where they should
belong to the torso. Writes a JSON report next to the script, NOT next to the
model.

    blender --background --python analyse_weights.py -- <glb> <out.json>
"""

import json
import sys

import bpy
from mathutils import Vector

ARM_TOKENS = ("upperarm", "lowerarm", "hand", "thumb", "index", "middle",
              "ring", "pinky", "finger")
TORSO_TOKENS = ("hip", "spine", "pelvis", "chest", "neck")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def main():
    argv = sys.argv
    sep = argv.index("--")
    glb = argv[sep + 1]
    out_path = argv[sep + 2]

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=glb)

    report = {"glb": glb, "armatures": [], "meshes": []}

    for ob in bpy.data.objects:
        if ob.type != "ARMATURE":
            continue
        bones = []
        for b in ob.data.bones:
            bones.append({
                "name": b.name,
                "parent": b.parent.name if b.parent else None,
                "head": [round(v, 5) for v in b.head_local],
                "tail": [round(v, 5) for v in b.tail_local],
            })
        report["armatures"].append({"name": ob.name, "bones": bones})

    # World-space bounds of the whole clothed figure, so "hip band" can be
    # expressed as a fraction of the real height instead of a guessed metre.
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in bpy.data.objects:
        if ob.type != "MESH":
            continue
        for c in ob.bound_box:
            w = ob.matrix_world @ Vector(c)
            for i in range(3):
                lo[i] = min(lo[i], w[i])
                hi[i] = max(hi[i], w[i])
    height = hi.z - lo.z
    report["bounds"] = {
        "min": [round(v, 5) for v in lo],
        "max": [round(v, 5) for v in hi],
        "height": round(height, 5),
    }

    for ob in bpy.data.objects:
        if ob.type != "MESH":
            continue
        groups = {g.index: g.name for g in ob.vertex_groups}
        me = ob.data
        n = len(me.vertices)
        band_lo = lo.z + height * 0.40
        band_hi = lo.z + height * 0.85
        in_band = 0
        contaminated = 0
        arm_weight_sum = 0.0
        examples = []
        per_bone = {}
        for v in me.vertices:
            w = ob.matrix_world @ v.co
            if w.z < band_lo or w.z > band_hi:
                continue
            in_band += 1
            aw = 0.0
            tot = 0.0
            top = None
            top_w = 0.0
            for g in v.groups:
                nm = groups.get(g.group, "").lower()
                tot += g.weight
                if any(t in nm for t in ARM_TOKENS):
                    aw += g.weight
                    per_bone[groups.get(g.group, "?")] = (
                        per_bone.get(groups.get(g.group, "?"), 0) + 1)
                if g.weight > top_w:
                    top_w = g.weight
                    top = groups.get(g.group, "?")
            if aw > 0.20:
                contaminated += 1
                arm_weight_sum += aw
                if len(examples) < 12:
                    examples.append({
                        "index": v.index,
                        "world": [round(c, 4) for c in w],
                        "arm_weight": round(aw, 3),
                        "total": round(tot, 3),
                        "dominant": top,
                        "dominant_w": round(top_w, 3),
                        "groups": sorted(
                            [[groups.get(g.group, "?"), round(g.weight, 3)]
                             for g in v.groups if g.weight > 0.001],
                            key=lambda e: -e[1]),
                    })
        report["meshes"].append({
            "object": ob.name,
            "mesh": me.name,
            "vertices": n,
            "in_band": in_band,
            "contaminated": contaminated,
            "contaminated_pct": round(
                100.0 * contaminated / max(in_band, 1), 2),
            "mean_arm_weight_on_bad": round(
                arm_weight_sum / max(contaminated, 1), 3),
            "bad_vertex_count_per_arm_bone": per_bone,
            "examples": examples,
            "materials": [m.name if m else None for m in me.materials],
            "vertex_groups": [g.name for g in ob.vertex_groups],
        })

    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1)
    print("WROTE %s" % out_path)


main()
