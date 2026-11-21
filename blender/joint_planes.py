"""Locate every joint of a skinned humanoid from the skin weights themselves.

For a bone pair that is adjacent in the chain (upperleg_l -> lowerleg_l), the
plane where the two weights cross 0.5 is the joint the modeller intended. That
is far more reliable than a geometric landmark search on a mesh made of 1082
disconnected snippets, because it reads the deformation intent rather than the
silhouette.

For each pair it reports the crossing height in world z, the spread, and the
count, so an unreliable reading (too few vertices, huge spread) is visible
rather than silently trusted.

    blender --background --python joint_planes.py -- <glb> <out.json>
"""

import json
import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)

# (label, parent bone, child bone, side)  side filters by x sign when given
PAIRS = [
    ("hip_socket_l", "hip", "upperleg_l", "+"),
    ("hip_socket_r", "hip", "upperleg_r", "-"),
    ("knee_l", "upperleg_l", "lowerleg_l", "+"),
    ("knee_r", "upperleg_r", "lowerleg_r", "-"),
    ("ankle_l", "lowerleg_l", "foot_l", "+"),
    ("ankle_r", "lowerleg_r", "foot_r", "-"),
    ("elbow_l", "upperarm_l", "lowerarm_l", "+"),
    ("elbow_r", "upperarm_r", "lowerarm_r", "-"),
    ("wrist_l", "lowerarm_l", "hand_l", "+"),
    ("wrist_r", "lowerarm_r", "hand_r", "-"),
    ("shoulder_joint_l", "shoulder_l", "upperarm_l", "+"),
    ("shoulder_joint_r", "shoulder_r", "upperarm_r", "-"),
    ("neck_joint", "spine_03", "neck", None),
    ("head_joint", "neck", "head", None),
]


def pct(a, q):
    a = sorted(a)
    if not a:
        return float("nan")
    return a[min(len(a) - 1, int(len(a) * q))]


def main():
    argv = sys.argv
    sep = argv.index("--")
    glb = argv[sep + 1]
    out_path = argv[sep + 2]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)

    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]
    bones = {b.name: b for b in arm.data.bones}

    # vertices with their full weight dict
    verts = []
    for ob in meshes:
        gidx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            d = {}
            for g in v.groups:
                nm = gidx.get(g.group, "?")
                if g.weight > 1e-4:
                    d[nm] = d.get(nm, 0.0) + g.weight
            tot = sum(d.values())
            if tot <= 1e-6:
                continue
            for k in d:
                d[k] /= tot
            verts.append((ob.matrix_world @ v.co, d))

    lo = min(p.z for p, _ in verts)
    hi = max(p.z for p, _ in verts)
    H = hi - lo

    report = {"glb": glb, "height": round(H, 4), "zlo": round(lo, 4),
              "vertices": len(verts), "joints": {}}

    for label, pa, pb, side in PAIRS:
        if pa not in bones or pb not in bones:
            report["joints"][label] = {"error": "bone missing"}
            continue
        zs = []
        xs = []
        for p, d in verts:
            if side == "+" and p.x < 0.0:
                continue
            if side == "-" and p.x > 0.0:
                continue
            wa = d.get(pa, 0.0)
            wb = d.get(pb, 0.0)
            # crossing band: both weights present and close
            if wa > 0.05 and wb > 0.05 and abs(wa - wb) < 0.12:
                zs.append(p.z)
                xs.append(p.x)
        if len(zs) < 4:
            report["joints"][label] = {"count": len(zs), "reliable": False}
            continue
        zs.sort()
        report["joints"][label] = {
            "count": len(zs),
            "reliable": len(zs) >= 12,
            "z_p10": round(pct(zs, .10), 4),
            "z_p50": round(pct(zs, .50), 4),
            "z_p90": round(pct(zs, .90), 4),
            "z_mean": round(sum(zs) / len(zs), 4),
            "z_frac": round((sum(zs) / len(zs) - lo) / H, 3),
            "spread": round(max(zs) - min(zs), 4),
            "x_mean": round(sum(xs) / len(xs), 4),
            "bone_a_z": round(bones[pa].head_local.z - lo, 4),
            "bone_b_z": round(bones[pb].head_local.z - lo, 4),
            "delta_a": round(bones[pa].head_local.z - lo - sum(zs) / len(zs), 4),
            "delta_b": round(bones[pb].head_local.z - lo - sum(zs) / len(zs), 4),
        }

    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1)

    print("=" * 100)
    print("%s  H=%.4f" % (glb.split("\\")[-1], H))
    print("%-17s %5s %-7s %-20s %8s %8s %8s %8s"
          % ("joint", "n", "ok", "crossing z p10..p90", "z_mean", "z/H",
             "boneA z", "boneB z"))
    for label, e in report["joints"].items():
        if "z_mean" not in e:
            print("%-17s %5d %-7s  -- too few --"
                  % (label, e.get("count", 0), str(e.get("reliable", False))))
            continue
        print("%-17s %5d %-7s %.3f .. %.3f      %8.4f %8.3f %8.4f %8.4f"
              % (label, e["count"], str(e["reliable"]),
                 e["z_p10"], e["z_p90"], e["z_mean"], e["z_frac"],
                 e["bone_a_z"], e["bone_b_z"]))
    print("WROTE %s" % out_path)


main()