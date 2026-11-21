"""Weight solve driven by explicit body regions in the vertex's own coordinates.

The previous attempt classified vertices by distance to limb polylines and got
nonsense (torso 8604 of 11606, left arm 316 vs right arm 802, and rotating
`upperleg_l` moved 9486 vertices by up to 0.95 m). Polyline distance is the wrong
tool: the wrist hangs 3 cm from the thigh, so "nearest chain" flips between them
across the whole hip.

Regions are unambiguous in coordinates, so use coordinates:
    z below the knee            -> lowerleg / foot of that side
    z between ankle and knee    -> lowerleg
    z between knee and hip      -> upperleg
    z above hip and |x| > arm_x -> arm chain of that side
    everything else             -> torso chain (hip..head)

`arm_x` is the arm's own vertical span, measured per side as the median |x| of
the vertices near the arm bone, so it adapts to this body instead of a constant.

    blender --background --python region_solve.py -- <src.glb> <dst.glb> <report.json>
"""

import json
import math
import sys

import bpy
from mathutils import Quaternion, Vector

SKIP_OBJECTS = ("Icosphere",)
MAX_INFL = 4
RELAX = 6


def seg_dist(p, a, b):
    ab = b - a
    L2 = ab.length_squared
    if L2 < 1e-12:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
    return (p - (a + ab * t)).length


def main():
    argv = sys.argv
    sep = argv.index("--")
    src, dst, rep = argv[sep + 1], argv[sep + 2], argv[sep + 3]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]
    bones = {b.name: b for b in arm.data.bones}
    segs = [(nm, b.head_local.copy(), b.tail_local.copy())
            for nm, b in bones.items()]

    hip_z = bones["hip"].head_local.z
    knee_z = bones["lowerleg_l"].head_local.z
    ankle_z = bones["foot_l"].head_local.z
    wrist_z = bones["hand_l"].head_local.z
    elbow_z = bones["lowerarm_l"].head_local.z

    report = {"src": src, "joints": {"hip": round(hip_z, 4),
                                     "knee": round(knee_z, 4),
                                     "ankle": round(ankle_z, 4),
                                     "elbow": round(elbow_z, 4),
                                     "wrist": round(wrist_z, 4)},
              "objects": []}

    for ob in meshes:
        me = ob.data
        n = len(me.vertices)
        gname = {g.name: g for g in ob.vertex_groups}
        for nm in bones:
            if nm not in gname:
                gname[nm] = ob.vertex_groups.new(name=nm)
        for g in ob.vertex_groups:
            g.remove(range(n))

        world = [ob.matrix_world @ v.co for v in me.vertices]

        # ---- arm lateral extent, measured per side ------------------------
        # vertex |x| among those within 6 cm of the upper-arm segment
        ext = {}
        for s in ("l", "r"):
            a = bones["upperarm_" + s].head_local
            b = bones["hand_" + s].tail_local
            vals = sorted(abs(p.x) for p in world
                          if seg_dist(p, a, b) < 0.09)
            ext[s] = vals[int(len(vals) * 0.50)] if vals else 0.20
        report.setdefault("arm_extent", {})[ob.name] = {
            k: round(v, 4) for k, v in ext.items()}

        W = []
        cls = {}
        for i, p in enumerate(world):
            s = "l" if p.x > 0 else "r"
            ax = ext[s]
            # a vertex is on the arm if it is outboard of the torso column at
            # its own height AND above the hip; the torso column is |x| < ax
            on_arm = (p.z > hip_z - 0.02) and (abs(p.x) > ax * 0.86)
            # below the knee on either side is leg; the torso cannot reach there
            if p.z < knee_z + 0.02:
                kind = "leg"
            elif p.z < hip_z - 0.02:
                kind = "leg"
            elif on_arm:
                kind = "arm"
            else:
                kind = "torso"
            key = kind
            cls[key] = cls.get(key, 0) + 1

            cand = []
            for nm, a, b in segs:
                base = nm.split("_")[0]
                side = nm[-1] if nm.endswith(("_l", "_r")) else None
                if kind == "leg":
                    if base not in ("upperleg", "lowerleg", "foot", "hip"):
                        continue
                    if side and side != s:
                        continue
                elif kind == "arm":
                    if base not in ("shoulder", "upperarm", "lowerarm",
                                    "hand", "spine_03", "neck"):
                        continue
                    if side and side != s:
                        continue
                else:
                    if base in ("upperleg", "lowerleg", "foot", "upperarm",
                                "lowerarm", "hand", "shoulder"):
                        continue
                d = seg_dist(p, a, b)
                L = max((b - a).length, 0.02)
                r = max(L * 0.60, 0.050)
                w = math.exp(-(d * d) / (2.0 * r * r))
                if w > 1e-6:
                    cand.append((w, nm))
            if not cand:
                nm = min(segs, key=lambda t: seg_dist(p, t[1], t[2]))[0]
                cand = [(1.0, nm)]
            cand.sort(reverse=True)
            cand = cand[:MAX_INFL]
            tot = sum(w for w, _ in cand)
            W.append({nm: w / tot for w, nm in cand})

        # ---- relax over real edges ---------------------------------------
        nbr = [[] for _ in range(n)]
        for e in me.edges:
            a, b = e.vertices
            nbr[a].append(b)
            nbr[b].append(a)
        for _ in range(RELAX):
            nw = []
            for i in range(n):
                acc = {}
                for k, w in W[i].items():
                    acc[k] = acc.get(k, 0.0) + 1.6 * w
                for j in nbr[i]:
                    for k, w in W[j].items():
                        acc[k] = acc.get(k, 0.0) + w
                items = sorted(acc.items(), key=lambda kv: -kv[1])[:MAX_INFL]
                tot = sum(w for _, w in items)
                nw.append({k: w / tot for k, w in items} if tot > 0 else {})
            W = nw

        for i in range(n):
            for nm, w in W[i].items():
                g = gname.get(nm)
                if g is not None and w > 1e-4:
                    g.add([i], w, "REPLACE")

        report["objects"].append({"name": ob.name, "verts": n, "classes": cls})

    # ---- verify ----------------------------------------------------------
    def positions():
        dg = bpy.context.evaluated_depsgraph_get()
        out = []
        for ob in meshes:
            ev = ob.evaluated_get(dg)
            mev = ev.to_mesh()
            for v in mev.vertices:
                out.append(ev.matrix_world @ v.co)
            ev.to_mesh_clear()
        return out

    infl = []
    for ob in meshes:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            infl.append({gdx.get(g.group, "?"): w for g in v.groups
                         if w > 1e-3})

    tests = {}
    for bone, fam in (("upperarm_l", ("upperarm_l", "lowerarm_l", "hand_l",
                                     "shoulder_l")),
                      ("upperleg_l", ("upperleg_l", "lowerleg_l", "foot_l"))):
        before = positions()
        pb = arm.pose.bones[bone]
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((0.0, 0.0, 1.0),
                                            math.radians(-90))
        bpy.context.view_layer.update()
        after = positions()
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        bpy.context.view_layer.update()
        mov = non = 0
        worst = 0.0
        for i in range(len(before)):
            dsp = (after[i] - before[i]).length
            if dsp >= 0.005:
                mov += 1
                if sum(w for nm, w in infl[i].items() if nm in fam) < 0.10:
                    non += 1
                    worst = max(worst, dsp)
        tests[bone] = {"moved_ge_5mm": mov, "not_own_family": non,
                       "worst_m": round(worst, 4)}
    report["tests"] = tests

    for o in list(bpy.data.objects):
        if o.name in SKIP_OBJECTS:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB",
                              export_apply=False)
    report["wrote"] = dst
    with open(rep, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1)
    print(json.dumps(report, indent=1))


main()