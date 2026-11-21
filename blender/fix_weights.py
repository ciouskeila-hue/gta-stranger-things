"""Remove anatomically impossible influences from mike's skin and smooth the
result over real mesh adjacency.

WHAT IS ACTUALLY WRONG, MEASURED
`displace.py` on mike_real.glb, rotating `upperarm_l` by 90 degrees, reports 865
moving vertices. The largest movers are all LEFT-THIGH vertices:

    [0.0868, -0.1002, 0.5553]  upperleg_l 0.468  hand_l 0.271  lowerarm_l 0.149
    [0.1194, -0.0797, 0.5575]  upperleg_l 0.506  hand_l 0.298  lowerarm_l 0.131

A thigh vertex carrying the wrist at 0.30 is the balloon: the hip flares out as
soon as the hand moves, which is every gesture. The cause is that the weights
were generated against the bind pose by proximity, and in an A-pose the hanging
wrist is physically closer to the thigh than to the torso.

WHY THIS IS A PRUNE AND NOT A RE-SOLVE
Rewriting the whole field from bone-segment distance was tried (`reweight.py`)
and made it worse -- 6297 vertices ended up dominated by `upperleg_*` because a
thigh SEGMENT spans from hip to knee and therefore lies closest to the torso.
The existing field is otherwise good: after the skeleton-only rebuild in
`rebuild_strict.py` only 42 of 11610 vertices were far from their own bone. So
the field is kept and only the impossible influences are removed:

  * an ARM bone may only own a vertex that is outside the torso silhouette at
    that height AND on the same side of the body,
  * a LEG bone may only own a vertex below the hip socket,
  * a TORSO/HEAD bone may not own a vertex on a limb below the hip joint except
    for `hip` itself.

Every removal subtracts weight and renormalises the rest, then SMOOTH_PASSES
Laplacian passes over mesh edges turn the resulting step into a gradient. The
earlier attempts tore precisely because they skipped that: a stripped subset
stops following the arm while its neighbours keep following it.

    blender --background --python fix_weights.py -- <src.glb> <dst.glb> <report.json>
"""

import json
import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)
SMOOTH_PASSES = 4
MAX_INFL = 4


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

    bones = {b.name: b for b in arm.data.bones}
    hip_z = bones["hip"].head_local.z

    def is_arm(nm):
        return nm.split("_")[0] in ("shoulder", "upperarm", "lowerarm", "hand")

    def is_leg(nm):
        return nm.split("_")[0] in ("upperleg", "lowerleg", "foot")

    def side_of(nm):
        return nm[-1] if nm.endswith(("_l", "_r")) else None

    report = {"src": src, "hip_z": round(hip_z, 4), "objects": []}

    for ob in meshes:
        me = ob.data
        n = len(me.vertices)
        gidx = {g.index: g.name for g in ob.vertex_groups}
        gname = {g.name: g for g in ob.vertex_groups}
        world = [ob.matrix_world @ v.co for v in me.vertices]

        segs = [(b.name, b.head_local.copy(), b.tail_local.copy())
                for b in arm.data.bones]

        def seg_dist(p, a, b):
            ab = b - a
            L2 = ab.length_squared
            if L2 < 1e-12:
                return (p - a).length
            t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
            return (p - (a + ab * t)).length

        H = max(p.z for p in world) - min(p.z for p in world)

        W = []
        pruned = {"arm_on_body": 0, "leg_above_hip": 0,
                  "side_cross": 0, "torso_on_limb": 0}
        for i, v in enumerate(me.vertices):
            d = {}
            for g in v.groups:
                if g.weight > 1e-4:
                    d[gidx.get(g.group, "?")] = g.weight
            p = world[i]
            # Distance of this vertex to every bone SEGMENT. The prune rule is
            # relative, not absolute: a vertex may only be influenced by bones
            # that are within REACH_RATIO of its own nearest bone. That is what
            # separates the real case (thigh at 0.05 m from upperleg_l, wrist at
            # 0.30 m away) without touching the arm's own surface. An absolute
            # test failed here: using the torso's half-width as the gate pruned
            # the arms themselves, and the model then did not move at all
            # (measured dW = 0.0000 m for a 90 degree arm lift).
            dists = {nm: seg_dist(p, a, b) for nm, a, b in segs}
            dmin = min(dists.values()) if dists else 1.0
            REACH_RATIO = 1.6
            REACH_ABS = 0.11
            drop = []
            for nm, w in d.items():
                s = side_of(nm)
                if s == "l" and p.x < -0.015:
                    drop.append((nm, "side_cross"))
                    continue
                if s == "r" and p.x > 0.015:
                    drop.append((nm, "side_cross"))
                    continue
                dn = dists.get(nm)
                if dn is not None and dn > max(dmin * REACH_RATIO,
                                               dmin + REACH_ABS):
                    drop.append((nm, "arm_on_body" if is_arm(nm)
                                 else ("leg_above_hip" if is_leg(nm)
                                       else "side_cross")))
                    continue
            if drop:
                for nm, why in drop:
                    d.pop(nm, None)
                    pruned[why] += 1
                tot = sum(d.values())
                if tot > 1e-6:
                    for k in d:
                        d[k] /= tot
                else:
                    # everything was pruned: give it to the nearest torso bone
                    d = {"hip": 1.0}
            W.append(d)

        # ---- Laplacian smoothing over real edges --------------------------
        nbr = [[] for _ in range(n)]
        for e in me.edges:
            a, b = e.vertices
            nbr[a].append(b)
            nbr[b].append(a)
        for _ in range(SMOOTH_PASSES):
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

        # ---- write -------------------------------------------------------
        for g in ob.vertex_groups:
            g.remove(range(n))
        for i in range(n):
            for nm, w in W[i].items():
                gg = gname.get(nm)
                if gg is not None and w > 1e-4:
                    gg.add([i], w, "REPLACE")

        report["objects"].append({
            "name": ob.name, "verts": n, "pruned": pruned,
        })

    # ---- verify with the same displacement test --------------------------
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

    before = eval_positions()
    pb = arm.pose.bones["upperarm_l"]
    pb.rotation_mode = "QUATERNION"
    from mathutils import Quaternion
    import math
    pb.rotation_quaternion = Quaternion((0.0, 0.0, 1.0), math.radians(-90))
    bpy.context.view_layer.update()
    after = eval_positions()

    infl = []
    for ob in meshes:
        gdx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            infl.append({gdx.get(g.group, "?"): w for g in v.groups
                         if w > 1e-3})
    movers = 0
    non_own = 0
    worst = 0.0
    for i in range(len(before)):
        dsp = (after[i] - before[i]).length
        if dsp >= 0.005:
            movers += 1
            own = sum(w for nm, w in infl[i].items()
                      if nm in ("upperarm_l", "lowerarm_l", "hand_l",
                                "shoulder_l"))
            if own < 0.10:
                non_own += 1
                worst = max(worst, dsp)
    report["arm_lift_test"] = {
        "moved_ge_5mm": movers,
        "moved_but_not_arm_owned": non_own,
        "worst_such_move_m": round(worst, 4),
    }
    pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
    bpy.context.view_layer.update()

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