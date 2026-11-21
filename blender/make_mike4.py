"""mike v4: one continuous weight field, no region boundaries at all.

WHY THE REGION VERSION LEFT A CREASE
Prototype (make_mike3.py) removed the balloon completely: the jacket hem no
longer moves when the arm lifts. But the sleeve then compressed into a bunched
puff, because only 268 vertices were classified SLEEVE and the boundary between
SLEEVE and TORSO was a hard step. A hard step in a weight field is a crease in
the surface -- that is the whole lesson of this investigation.

So there is no boundary in this version. Each vertex takes every bone with a
GAUSSIAN falloff of the distance to that bone's segment, and the influences are
normalised. A Gaussian field is continuous everywhere by construction, so no
crease can exist.

THE RADIUS IS THE ONLY THING THAT MATTERS, AND IT IS NOT THE BONE LENGTH
The earlier full re-solve (`reweight.py`) used `r = max(bone_length*0.85, 0.055)`.
For `upperleg_l` the bone is 0.33 m long, so r became 0.28 m and the thigh
swallowed the entire lower torso -- measured 6297 vertices dominated by
`upperleg_*`, one of them 0.95 m from its own bone. The radius has to be the
LIMB'S RADIUS (how far the surface sits from its bone), which is roughly the
same everywhere on a body: 6-9 cm.

Per-bone radius here is a fixed body fraction, with slight extra for the torso
segments whose surface is the jacket.

    blender --background --python make_mike4.py -- <src.glb> <dst.glb> <report.json>
"""

import json
import math
import sys

import bpy
from mathutils import Quaternion, Vector

SKIP_OBJECTS = ("Icosphere",)
MAX_INFL = 4
R_LIMB = 0.062      # metres, surface-to-bone radius of an arm or leg
R_TORSO = 0.090     # the jacket sits further out than the limbs
R_HEAD = 0.085
RELAX = 1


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

    def radius(nm):
        base = nm.split("_")[0]
        if base in ("upperleg", "lowerleg", "foot", "shoulder", "upperarm",
                    "lowerarm", "hand"):
            return R_LIMB
        if base == "head":
            return R_HEAD
        return R_TORSO

    for ob in meshes:
        me = ob.data
        gmap = {g.name: g for g in ob.vertex_groups}
        for nm in bones:
            if nm not in gmap:
                gmap[nm] = ob.vertex_groups.new(name=nm)
        n = len(me.vertices)
        world = [ob.matrix_world @ v.co for v in me.vertices]

        W = []
        for p in world:
            cand = []
            for nm, a, b in segs:
                d = seg_dist(p, a, b)
                r = radius(nm)
                w = math.exp(-(d * d) / (2.0 * r * r))
                if w > 1e-7:
                    cand.append((w, nm))
            cand.sort(reverse=True)
            cand = cand[:MAX_INFL]
            tot = sum(w for w, _ in cand)
            W.append({nm: w / tot for w, nm in cand})

        # one gentle relaxation over shared edges, to bleed off any residual
        # island-level disagreement; the Gaussian field is already continuous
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
                    acc[k] = acc.get(k, 0.0) + 3.0 * w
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
        report["verts"] = n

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
    sd = dict((a, (b, c)) for a, b, c in segs)
    for ob in meshes:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            if not v.groups:
                continue
            nm = gdx.get(max(v.groups, key=lambda g: g.weight).group, "?")
            if nm in sd and seg_dist(ob.matrix_world @ v.co, sd[nm][0],
                                     sd[nm][1]) > 0.25:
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