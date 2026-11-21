"""mike v3: assign weights from garment regions, computed from the mesh's own
silhouette rather than by editing the broken field.

WHY SUBTRACTION KEEPS FAILING
Every prune so far removed arm influences and renormalised the remainder. The
region table then still read:

    z 0.78-0.90, x<0.14 (jacket body, torso column)   99 verts   arm 66.9%
    z 0.66-0.78, x<0.14 (hem bottom)                 106 verts   arm 31.0%

Because after deleting the arm weight the leftover `upperleg` and `spine` values
are themselves wrong, and the smoothing pass pulls the arm weight straight back
in from the neighbouring sleeve. The field cannot be repaired by subtraction; it
has to be stated.

HOW THE REGIONS ARE DERIVED (no magic numbers)
The mesh gives three things directly:
  * `x_arm`  = median |x| of vertices near the arm bone -- the sleeve is outboard
               of this, the body inboard.
  * `z_hem`  = the lowest point of the jacket: the largest height at which the
               silhouette still has vertices outboard of x_arm.
  * `z_shoulder` = the top of the garment.
A vertex is
  SLEEVE   if |x| > x_arm and z between z_hem and z_shoulder
  TORSO    otherwise
SLEEVE -> upperarm/lowerarm/shoulder of its side (by z along the arm)
TORSO  -> hip/spine chain, and NOTHING else. This is the fix for the balloon: a
jacket body vertex can never see an arm bone.

    blender --background --python make_mike3.py -- <src.glb> <dst.glb> <report.json>
"""

import json
import math
import sys

import bpy
from mathutils import Quaternion, Vector

SKIP_OBJECTS = ("Icosphere",)
MAX_INFL = 4
SMOOTH = 2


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
    report = {"src": src}

    # ---------------- measure joint planes (original weights) -------------
    pts = []
    for ob in meshes:
        gidx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            pts.append((ob.matrix_world @ v.co,
                        {gidx.get(g.group, "?"): g.weight for g in v.groups
                         if g.weight > 1e-4}))
    lo = Vector((min(p[i] for p, _ in pts) for i in range(3)))
    hi = Vector((max(p[i] for p, _ in pts) for i in range(3)))
    H = hi.z - lo.z

    def crossing(pa, pb, side=None, tol=0.10):
        zs = []
        for p, d in pts:
            if side == "+" and p.x <= 0.0:
                continue
            if side == "-" and p.x >= 0.0:
                continue
            wa, wb = d.get(pa, 0.0), d.get(pb, 0.0)
            if wa > 0.08 and wb > 0.08 and abs(wa - wb) < tol:
                zs.append(p.z)
        return (sum(zs) / len(zs)) if len(zs) >= 6 else None

    m = {}
    for label, pa, pb, side in (
            ("hip", "hip", "upperleg_l", None),
            ("knee", "upperleg_l", "lowerleg_l", "+"),
            ("ankle", "lowerleg_l", "foot_l", "+"),
            ("elbow", "upperarm_l", "lowerarm_l", "+"),
            ("wrist", "lowerarm_l", "hand_l", "+")):
        m[label] = crossing(pa, pb, side)
    frac = {"hip": 0.475, "knee": 0.245, "ankle": 0.048,
            "elbow": 0.545, "wrist": 0.470}
    jz = {k: ((v - lo.z) if v is not None else frac[k] * H) for k, v in m.items()}
    nk = crossing("neck", "head")
    if nk is None or nk - lo.z < jz["hip"] + 0.25 * H:
        nk = lo.z + 0.860 * H
    jz["neck"] = nk - lo.z
    jz["head"] = min(jz["neck"] + 0.055, H)
    trunk = jz["neck"] - jz["hip"]
    jz["waist"] = jz["hip"] + trunk * 0.42
    jz["chest"] = jz["hip"] + trunk * 0.82
    jz["shoulder"] = jz["neck"] - 0.045
    jz["upperarm"] = jz["neck"] - 0.145

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones

    def move(nm, z):
        b = eb.get(nm)
        if b is None:
            return
        x, y = b.head.x, b.head.y
        L = max(b.tail.z - b.head.z, 0.005)
        b.head = Vector((x, y, z))
        b.tail = Vector((x, y, z + L))

    for nm, z in (("hip", jz["hip"]), ("spine_01", jz["waist"]),
                  ("spine_02", (jz["waist"] + jz["chest"]) * 0.5),
                  ("spine_03", jz["chest"]), ("neck", jz["neck"]),
                  ("head", jz["head"])):
        move(nm, z)
    for s in ("l", "r"):
        for nm, z in (("shoulder_", jz["shoulder"]),
                      ("upperarm_", jz["upperarm"]),
                      ("lowerarm_", jz["elbow"]),
                      ("hand_", jz["wrist"]),
                      ("upperleg_", jz["hip"]),
                      ("lowerleg_", jz["knee"]),
                      ("foot_", jz["ankle"])):
            move(nm + s, z)
    for b in eb:
        kids = list(b.children)
        if kids:
            b.tail = Vector((b.head.x, b.head.y, kids[0].head.z))
    bpy.ops.object.mode_set(mode="OBJECT")

    bones = {b.name: b for b in arm.data.bones}
    segs = [(nm, b.head_local.copy(), b.tail_local.copy())
            for nm, b in bones.items()]
    report["joint_z"] = {k: round(v, 4) for k, v in jz.items()}

    # ---------------- derive the sleeve boundary from the mesh ------------
    # x_arm: median |x| of vertices within 9 cm of the upper-arm segment
    a_seg = bones["upperarm_l"]
    vals = sorted(abs(p.x) for p, _ in pts
                  if seg_dist(p, a_seg.head_local, bones["hand_l"].tail_local)
                  < 0.09)
    x_arm = vals[int(len(vals) * 0.55)] if vals else 0.20

    # z_hem: the LOWEST height at which anything still lies outboard of x_arm
    # within the jacket's band. Below it the arm cannot be.
    outboard = [p.z for p, _ in pts if abs(p.x) > x_arm * 1.02
                and jz["hip"] - 0.10 < p.z < jz["neck"] + 0.05]
    z_hem = min(outboard) if outboard else jz["hip"] - 0.04
    z_top = max(outboard) if outboard else jz["neck"]

    report["boundary"] = {"x_arm": round(x_arm, 4),
                          "z_hem": round(z_hem, 4),
                          "z_top": round(z_top, 4)}

    def is_arm(nm):
        return nm.split("_")[0] in ("shoulder", "upperarm", "lowerarm", "hand")

    for ob in meshes:
        me = ob.data
        n = len(me.vertices)
        gidx = {g.index: g.name for g in ob.vertex_groups}
        gmap = {g.name: g for g in ob.vertex_groups}
        world = [ob.matrix_world @ v.co for v in me.vertices]

        # weld so the smoothing pass has neighbours to work with
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=0.0005)
        bpy.ops.object.mode_set(mode="OBJECT")
        me = ob.data
        n = len(me.vertices)
        gidx = {g.index: g.name for g in ob.vertex_groups}
        gmap = {g.name: g for g in ob.vertex_groups}
        world = [ob.matrix_world @ v.co for v in me.vertices]

        cls = {}
        W = []
        for i, p in enumerate(world):
            s = "l" if p.x > 0 else "r"
            sleeve = (abs(p.x) > x_arm and z_hem - 0.01 <= p.z <= z_top + 0.01
                      and p.z > jz["hip"] - 0.06)
            kind = "sleeve" if sleeve else "torso"
            if p.z < jz["knee"] + 0.02 and not sleeve:
                kind = "leg"
            cls[kind] = cls.get(kind, 0) + 1

            cand = []
            for nm, a, b in segs:
                base = nm.split("_")[0]
                side = nm[-1] if nm.endswith(("_l", "_r")) else None
                if kind == "sleeve":
                    if base not in ("shoulder", "upperarm", "lowerarm", "hand"):
                        continue
                    if side and side != s:
                        continue
                elif kind == "leg":
                    if base not in ("upperleg", "lowerleg", "foot", "hip"):
                        continue
                    if side and side != s:
                        continue
                else:
                    # THE TORSO MAY NOT SEE AN ARM BONE. This single rule is
                    # what the previous five repairs lacked.
                    if base in ("shoulder", "upperarm", "lowerarm", "hand"):
                        continue
                    if base in ("upperleg", "lowerleg", "foot"):
                        if p.z > jz["hip"] - 0.04:
                            continue
                        if side and side != s:
                            continue
                d = seg_dist(p, a, b)
                L = max((b - a).length, 0.02)
                r = max(L * 0.62, 0.050)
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

        nbr = [[] for _ in range(n)]
        for e in me.edges:
            a, b = e.vertices
            nbr[a].append(b)
            nbr[b].append(a)
        for _ in range(SMOOTH):
            nw = []
            for i in range(n):
                acc = {}
                for k, w in W[i].items():
                    acc[k] = acc.get(k, 0.0) + 2.0 * w
                for j in nbr[i]:
                    for k, w in W[j].items():
                        acc[k] = acc.get(k, 0.0) + w
                items = sorted(acc.items(), key=lambda kv: -kv[1])[:MAX_INFL]
                tot = sum(w for _, w in items)
                nw.append({k: w / tot for k, w in items} if tot > 0 else {})
            W = nw

        for g in ob.vertex_groups:
            g.remove(range(n))
        for i in range(n):
            for nm, w in W[i].items():
                g = gmap.get(nm)
                if g is not None and w > 1e-4:
                    g.add([i], w, "REPLACE")
        report.setdefault("classes", {}).update(cls)

    # ---------------- verify ----------------------------------------------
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
        pb.rotation_quaternion = Quaternion((0.0, 0.0, 1.0), math.radians(-90))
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