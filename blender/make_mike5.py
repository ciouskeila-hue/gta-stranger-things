"""mike v5: v3's region solution with a CONTINUOUS sleeve/torso blend.

v3 (make_mike3.py) removed the balloon and the tear. Its one defect was that the
sleeve bunched into a ball: the test was `|x| > x_arm`, a hard step, so the 268
sleeve vertices and the jacket body next to them disagreed completely. A hard
step in the weight field is a crease -- that is the lesson from every failed
attempt here.

v4 replaced the step with a global Gaussian and reintroduced a tear along the
thigh, because a fixed radius cannot express "this is the jacket body, not the
thigh" for two surfaces that sit 3 cm apart.

So: keep v3's separation (a torso vertex may not see an arm bone at all -- that
one rule is what kills the balloon), but make the transition a smoothstepped
probability instead of a boolean. Between x_arm*0.82 and x_arm*1.18 the arm
allowance ramps from 0 to 1, so the boundary is a gradient and the sleeve is
free to follow the arm without snapping.

    blender --background --python make_mike5.py -- <src.glb> <dst.glb> <report.json>
"""

import json
import math
import sys

import bpy
from mathutils import Quaternion, Vector

SKIP_OBJECTS = ("Icosphere",)
MAX_INFL = 4
BLEND_LO = 0.82
BLEND_HI = 1.18


def seg_dist(p, a, b):
    ab = b - a
    L2 = ab.length_squared
    if L2 < 1e-12:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
    return (p - (a + ab * t)).length


def smoothstep(x, lo, hi):
    if hi <= lo:
        return 1.0 if x >= hi else 0.0
    u = max(0.0, min(1.0, (x - lo) / (hi - lo)))
    return u * u * (3.0 - 2.0 * u)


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

    # sleeve boundary, from the mesh
    a_seg = bones["upperarm_l"]
    vals = sorted(abs(p.x) for p, _ in pts
                  if seg_dist(p, a_seg.head_local, bones["hand_l"].tail_local)
                  < 0.09)
    x_arm = vals[int(len(vals) * 0.55)] if vals else 0.20
    report["x_arm"] = round(x_arm, 4)

    for ob in meshes:
        # Weld first. The export ships 1082 islands of ~11 verts; a weight
        # step between neighbours that share no edge is a crack, and the
        # relaxation pass below has no neighbours to smooth across. v3 did
        # this and it is the reason its tears disappeared.
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=0.0005)
        bpy.ops.object.mode_set(mode="OBJECT")

        me = ob.data
        gmap = {g.name: g for g in ob.vertex_groups}
        for nm in bones:
            if nm not in gmap:
                gmap[nm] = ob.vertex_groups.new(name=nm)
        n = len(me.vertices)
        world = [ob.matrix_world @ v.co for v in me.vertices]

        W = []
        for p in world:
            s = "l" if p.x > 0 else "r"
            # CONTINUOUS arm allowance: 0 in the body column, 1 out on the
            # sleeve, smoothstep between. No boolean, so no crease.
            allow = smoothstep(abs(p.x), x_arm * BLEND_LO,
                               x_arm * BLEND_HI)

            cand = []
            for nm, a, b in segs:
                base = nm.split("_")[0]
                side = nm[-1] if nm.endswith(("_l", "_r")) else None
                if side and side != s:
                    continue
                is_armb = base in ("shoulder", "upperarm", "lowerarm", "hand")
                is_legb = base in ("upperleg", "lowerleg", "foot")
                if is_armb and allow < 1e-3:
                    continue
                if is_legb and p.z > jz["hip"] - 0.03 and allow < 1e-3:
                    # a leg bone cannot own torso surface above the hip
                    continue
                d = seg_dist(p, a, b)
                L = max((b - a).length, 0.02)
                r = max(L * 0.55, 0.050)
                w = math.exp(-(d * d) / (2.0 * r * r))
                if is_armb:
                    w *= allow
                if w > 1e-7:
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
        for _ in range(1):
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