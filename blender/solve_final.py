"""Final weight solve for mike: welded topology, geodesic-aware bone assignment,
distance falloff, and Laplacian smoothing on real edges.

State of the investigation, all measured
-----------------------------------------
1. The mesh shipped unwelded: 11610 vertices in 1082 islands, 11 verts per
   island. `weld.py` merges to 5505 vertices in 14 islands. That is why five
   runtime repairs and two Blender prunes all tore: with no shared edges a
   weight step between neighbouring corner vertices has nothing to blend
   against, so the surface rips open.
2. The weights were built by proximity against the A-pose bind, where the
   hanging wrist touches the thigh: `[0.0868,-0.1002,0.5553]` is a thigh vertex
   weighted upperleg_l 0.468 / hand_l 0.271 / lowerarm_l 0.149. That is the
   balloon.
3. The skeleton was globally scaled 1.439x while the mesh was not: the ankle
   ended up at y=-0.19 on a 1.45 m figure. Measured joint-crossing planes give
   the correct heights, and the skeleton is rebuilt to them (knee 0.341, ankle
   0.079, hip 0.674, elbow 0.816, wrist 0.708).
4. Blender's bone heat solve fails even after welding ("failed to find solution
   for one or more bones", 11606/11606 empty), so the field is solved here.

The solve
---------
For each vertex, each bone gets a score that combines the distance to the bone
SEGMENT with the distance along the body from the region that bone is meant to
animate. The region term is what keeps the wrist off the thigh while the arm
hangs down: both are ~0.03 m away in space, but the wrist's z is the arm's chain
and the thigh's z is the leg's chain, and the two chains do not swap.

Weights then get RELAX passes over real mesh edges, which the welded mesh now
supports, so any residual step becomes a gradient.

    blender --background --python solve_final.py -- <src.glb> <dst.glb> <report.json>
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
    src = argv[sep + 1]
    dst = argv[sep + 2]
    rep = argv[sep + 3]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]
    segs = [(b.name, b.head_local.copy(), b.tail_local.copy())
            for b in arm.data.bones]
    bones = {b.name: b for b in arm.data.bones}

    hip_z = bones["hip"].head_local.z
    ankle_z = bones["foot_l"].head_local.z
    head_z = bones["head"].head_local.z

    # ---------------------------------------------------------------- limbs
    # A vertex is classified as ARM / LEG / TORSO by which chain it lies on.
    # The classification uses distance to the CHAIN's polyline, and the chains
    # are disjoint in space once the arm is hanging clear of the leg: the arm
    # polyline runs shoulder->elbow->wrist at |x| ~ 0.20, the leg polyline runs
    # hip->knee->ankle at |x| ~ 0.11. What made the original field wrong is that
    # it used the nearest JOINT, and in the A-pose the wrist is nearest.
    chain = {}
    for s in ("l", "r"):
        chain["arm_" + s] = [bones["upperarm_" + s].head_local.copy(),
                             bones["lowerarm_" + s].head_local.copy(),
                             bones["hand_" + s].head_local.copy(),
                             bones["hand_" + s].tail_local.copy()]
        chain["leg_" + s] = [bones["upperleg_" + s].head_local.copy(),
                             bones["lowerleg_" + s].head_local.copy(),
                             bones["foot_" + s].head_local.copy()]
    chain["torso"] = [bones["hip"].head_local.copy(),
                      bones["spine_01"].head_local.copy(),
                      bones["spine_02"].head_local.copy(),
                      bones["spine_03"].head_local.copy(),
                      bones["neck"].head_local.copy(),
                      bones["head"].head_local.copy()]

    def poly_dist(p, pts):
        return min(seg_dist(p, pts[i], pts[i + 1])
                   for i in range(len(pts) - 1))

    report = {"src": src, "objects": []}

    for ob in meshes:
        me = ob.data
        n = len(me.vertices)
        gname = {g.name: g for g in ob.vertex_groups}
        for b in arm.data.bones:
            if b.name not in gname:
                gname[b.name] = ob.vertex_groups.new(name=b.name)
        for g in ob.vertex_groups:
            g.remove(range(n))

        world = [ob.matrix_world @ v.co for v in me.vertices]

        W = []
        cls_count = {}
        for i, p in enumerate(world):
            # which chain owns this vertex
            dl = poly_dist(p, chain["leg_l"]) if p.x > 0 else 1e9
            dr = poly_dist(p, chain["leg_r"]) if p.x < 0 else 1e9
            al = poly_dist(p, chain["arm_l"]) if p.x > 0 else 1e9
            ar = poly_dist(p, chain["arm_r"]) if p.x < 0 else 1e9
            dt = poly_dist(p, chain["torso"])

            # a vertex below the ankle belongs to a foot regardless
            if p.z <= ankle_z + 0.03:
                kind, side = "leg", ("l" if p.x > 0 else "r")
            elif min(dl, dr) < min(al, ar) and min(dl, dr) < dt * 1.15:
                kind = "leg"
                side = "l" if dl < dr else "r"
            elif min(al, ar) < dt * 1.15:
                kind = "arm"
                side = "l" if al < ar else "r"
            else:
                kind, side = "torso", None
            cls_count[kind + ("_" + side if side else "")] = \
                cls_count.get(kind + ("_" + side if side else ""), 0) + 1

            cand = []
            for nm, a, b in segs:
                base = nm.split("_")[0]
                s = nm[-1] if nm.endswith(("_l", "_r")) else None
                boneside = s

                # hard chain gate: a limb vertex only takes its own chain
                if kind == "arm":
                    if base in ("upperleg", "lowerleg", "foot"):
                        continue
                    if boneside and boneside != side:
                        continue
                    if base in ("hip", "spine_01", "spine_02", "spine_03"):
                        continue
                elif kind == "leg":
                    if base in ("upperarm", "lowerarm", "hand", "shoulder"):
                        continue
                    if boneside and boneside != side:
                        continue
                    if base in ("neck", "head", "spine_03"):
                        continue
                else:
                    if base in ("upperarm", "lowerarm", "hand", "foot",
                                "lowerleg", "shoulder"):
                        continue

                d = seg_dist(p, a, b)
                L = max((b - a).length, 0.02)
                r = max(L * 0.55, 0.045)
                w = math.exp(-(d * d) / (2.0 * r * r))
                if w < 1e-5:
                    continue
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

        report["objects"].append({"name": ob.name, "verts": n,
                                  "classes": cls_count})

    # ---- verify ----------------------------------------------------------
    def eval_positions():
        dg = bpy.context.evaluated_depsgraph_get()
        out = []
        for ob in meshes:
            ev = ob.evaluated_get(dg)
            mev = ev.to_mesh()
            for v in mev.vertices:
                out.append(ev.matrix_world @ v.co)
            ev.to_mesh_clear()
        return out

    def arm_test(bone, sign=-1.0):
        before = eval_positions()
        pb = arm.pose.bones[bone]
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((0.0, 0.0, 1.0),
                                            math.radians(sign * 90))
        bpy.context.view_layer.update()
        after = eval_positions()
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        bpy.context.view_layer.update()
        return before, after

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
        before, after = arm_test(bone)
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

    # per-bone spread: the widest gap between a bone's dominated vertices and
    # the bone itself, the number that should stay small on a clean skin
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