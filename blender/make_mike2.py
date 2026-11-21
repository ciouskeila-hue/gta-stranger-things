"""mike v2: weld + measured skeleton + a targeted hem repair.

The table from `region_dump.py` on the original asset says exactly where the
fault is, and it is narrow:

    z 0.66-0.78, x<0.14 (jacket hem, torso column)   106 verts
        arm 41.5%   (lowerarm 0.18, hand 0.18)
        leg 36.1%   (upperleg 0.36)
        torso 22.3%
    z 0.66-0.78, x 0.14-0.22 (same height, sleeve)    14 verts
        arm 99.2%

Two vertices at the same height, 8 cm apart, disagree completely about whether
they belong to the arm. Lifting the arm therefore drags the inboard hem while
deflating the sleeve -- the "balloon". Nothing else in the jacket is wrong: the
body at z 0.90-1.02 is torso-dominant, the sleeve is arm-dominant.

So this repairs ONLY that band: below the arm's own lowest point, an arm
influence is impossible and is removed; above it, untouched. The boundary is the
wrist's z (the arm's lowest bone), not a guessed constant.

Everything else stays as in make_mike.py: weld first (1082 -> 14 islands, without
which any weight change tears), then Laplacian smoothing over real edges so the
removal is a gradient rather than a step.

    blender --background --python make_mike2.py -- <src.glb> <dst.glb> <report.json>
"""

import json
import math
import sys

import bpy
from mathutils import Quaternion, Vector

SKIP_OBJECTS = ("Icosphere",)
MAX_INFL = 4
SMOOTH = 5
WELD_R = 0.0005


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
    report = {"src": src, "objects": []}

    # ---------------- measure joint planes on the ORIGINAL weights ---------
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

    report["joint_z"] = {k: round(v, 4) for k, v in jz.items()}
    report["measured"] = {k: (None if v is None else round(v - lo.z, 4))
                          for k, v in m.items()}

    # ---------------- weld + targeted repair ------------------------------
    bones = {b.name: b for b in arm.data.bones}
    segs = [(nm, b.head_local.copy(), b.tail_local.copy())
            for nm, b in bones.items()]
    arm_floor = min(bones["hand_l"].head_local.z, bones["hand_r"].head_local.z)
    report["arm_floor_z"] = round(arm_floor, 4)

    def is_arm(nm):
        return nm.split("_")[0] in ("shoulder", "upperarm", "lowerarm", "hand")

    for ob in meshes:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=WELD_R)
        bpy.ops.object.mode_set(mode="OBJECT")

        me = ob.data
        n = len(me.vertices)
        gidx = {g.index: g.name for g in ob.vertex_groups}
        gmap = {g.name: g for g in ob.vertex_groups}
        world = [ob.matrix_world @ v.co for v in me.vertices]

        # region of the torso column, for the global band
        pruned = {"arm_below_arm_floor": 0, "side_cross": 0}
        W = []
        for i, v in enumerate(me.vertices):
            d = {gidx.get(g.group, "?"): g.weight for g in v.groups
                 if g.weight > 1e-4}
            p = world[i]
            drop = []
            for nm in d:
                s = nm[-1] if nm.endswith(("_l", "_r")) else None
                if s == "l" and p.x < -0.020:
                    drop.append((nm, "side_cross"))
                elif s == "r" and p.x > 0.020:
                    drop.append((nm, "side_cross"))
                elif is_arm(nm) and p.z < arm_floor - 0.005:
                    # No arm vertex can be below the wrist: the arm bones end
                    # there. Everything the arm still owns down here is the
                    # hanging hand contaminating the hip.
                    drop.append((nm, "arm_below_arm_floor"))
            if drop:
                for nm, why in drop:
                    d.pop(nm, None)
                    pruned[why] += 1
                tot = sum(d.values())
                if tot > 1e-6:
                    for k in d:
                        d[k] /= tot
                else:
                    d = {"upperleg_l" if p.x > 0 else "upperleg_r": 1.0}
            W.append(d)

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

        report["objects"].append({"name": ob.name, "verts_after": n,
                                  "pruned": pruned})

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

    far = 0
    for ob in meshes:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        sd = dict((a, (b, c)) for a, b, c in segs)
        for v in ob.data.vertices:
            if not v.groups:
                continue
            nm = gdx.get(max(v.groups, key=lambda g: g.weight).group, "?")
            if nm not in sd:
                continue
            if seg_dist(ob.matrix_world @ v.co, sd[nm][0], sd[nm][1]) > 0.25:
                far += 1
    report["far_from_own_bone_over_0p25"] = far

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