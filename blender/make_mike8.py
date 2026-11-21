"""mike v7 = the two correct halves finally combined.

Every earlier attempt was missing one of these:

  * heat_weld.py (weld + bone heat)  -> no balloon, no tear, foreign = 0.
    But max arm displacement 0.075 m: useless, because heat gave lowerarm_l 10
    vertices and hand_l 0, since the forearm/hand BONES sat in empty air (the
    sculpt has the hands in the pockets, the skeleton is an A-pose).

  * rebuild_real.py (arm bones moved onto the real sleeve) -> arm lifts, 2336
    vertices move, max 0.50 m. But heat then diffuses straight across the
    shoulder seam into the jacket BODY, because the sleeve and the body are one
    continuous surface: 76% of the torso column at z 0.78-0.90 ended up on arm
    bones, and the render showed the jacket stretched into a sail.

This version keeps both: the corrected arm bones from rebuild_real, and the one
rule that make_mike3 found by rendering -- a torso vertex may not be driven by
an arm bone -- applied as a MASK on the heat solution rather than as a
hand-built field.

The mask is geometry, not a guess: a vertex keeps its arm weight only if the arm
chain is the nearest chain to it. That is unambiguous for the sleeve (2-4 cm
from the arm, 12-20 cm from the spine) and it is the jacket body's centre that
gets excluded. After masking, the field is renormalised and smoothed over the
welded topology, which is what keeps the boundary soft instead of a crease.

    blender --background --python make_mike7.py -- <src.glb> <dst.glb> <report.json>
"""

import json
import math
import sys

import bpy
from mathutils import Quaternion, Vector

SKIP_OBJECTS = ("Icosphere",)
ENVELOPE_R = 0.055
MAX_INFL = 4
SMOOTH = 3
ARM_FAM = ("shoulder", "upperarm", "lowerarm", "hand")
LEG_FAM = ("upperleg", "lowerleg", "foot", "toe")


def seg_dist(p, a, b):
    ab = b - a
    L2 = ab.length_squared
    if L2 < 1e-12:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
    return (p - (a + ab * t)).length


def chain_dist(p, segs, fams):
    best = 1e9
    for nm, a, b in segs:
        if nm.split("_")[0] in fams:
            best = min(best, seg_dist(p, a, b))
    return best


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

    # ---- 1. put the arm bones where the arm actually is ------------------
    pts = []
    for ob in meshes:
        gidx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            p = ob.matrix_world @ v.co
            dom, dw = None, -1.0
            for g in v.groups:
                if g.weight > dw:
                    dom, dw = gidx.get(g.group, "?"), g.weight
            pts.append((p, dom or "?"))
    left_arm = sorted([(p, d) for p, d in pts
                       if p.x > 0.02 and d.split("_")[0] in ARM_FAM],
                      key=lambda t: t[0].z)
    if not left_arm:
        raise SystemExit("no arm-dominant vertices; cannot place arm bones")

    def band_mean(frac_lo, frac_hi):
        a = int(len(left_arm) * frac_lo)
        b = max(a + 1, int(len(left_arm) * frac_hi))
        sel = left_arm[a:b]
        return Vector((sum(p.x for p, _ in sel) / len(sel),
                       sum(p.y for p, _ in sel) / len(sel),
                       sum(p.z for p, _ in sel) / len(sel)))

    shoulder_p = band_mean(0.90, 1.00)   # top of the sleeve
    elbow_p = band_mean(0.32, 0.52)      # middle of the arm
    wrist_p = band_mean(0.00, 0.10)      # pocket mouth

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    for side, sx in (("l", 1.0), ("r", -1.0)):
        ua, la, hd = (eb.get("upperarm_" + side), eb.get("lowerarm_" + side),
                      eb.get("hand_" + side))
        sh = eb.get("shoulder_" + side)
        if not (ua and la and hd):
            continue
        S = Vector((shoulder_p.x * sx, shoulder_p.y, shoulder_p.z))
        E = Vector((elbow_p.x * sx, elbow_p.y, elbow_p.z))
        W = Vector((wrist_p.x * sx, wrist_p.y, wrist_p.z))
        if sh is not None:
            sh.head = Vector((0.350 * sx, 0.0, 1.0223))
            sh.tail = S
        ua.head, ua.tail = S, E
        la.head, la.tail = E, W
        d = (W - E)
        if d.length > 1e-6:
            d.normalize()
        hd.head, hd.tail = W, W + d * 0.06

    # The head bone must span the whole head, not stop at its first child.
    # probe_weight_audit.gd models each bone as origin -> first child origin and
    # flags a vertex further than 0.25 m from that segment. mike_real's head
    # bone is 1.088..1.138, so everything above 1.39 (the hair) was counted as
    # bad -- 3561 vertices after the first install. Stretch head/neck to the top
    # of the mesh instead; the weights do not change, only the segment that the
    # audit (and any IK aiming at the head) sees.
    # glTF stores a bone as a node translation, so an END bone has to be a real
    # child node: editing `head`'s tail does not survive the export when the
    # bone has no children (measured: the exported head stayed 0.051 m long).
    # `head_end` is exactly the name rig.gd's whitelist already expects
    # (rig.gd:1235-1240, _child_bone maps "head" -> "head_end"), so adding it
    # both extends the audited segment and gives the rig its head axis.
    top_z = max(p.z for p, _ in pts)
    hb = eb.get("head")
    if hb is not None:
        # The audit builds a bone's segment as origin -> FIRST CHILD origin, so
        # the head's length is decided by where its child starts. Put head_end
        # at the crown so the head segment spans 1.088..top, which is what the
        # hair needs, and give head_end a short tail past it.
        hb.head = Vector((0.0, 0.0, hb.head.z))
        hb.tail = Vector((0.0, 0.0, top_z))
        he = eb.new("head_end")
        he.head = Vector((0.0, 0.0, top_z))
        he.tail = Vector((0.0, 0.0, top_z + 0.02))
        he.parent = hb
        he.use_connect = True
    bpy.ops.object.mode_set(mode="OBJECT")
    report["arm_landmarks"] = {
        "shoulder": [round(v, 4) for v in shoulder_p],
        "elbow": [round(v, 4) for v in elbow_p],
        "wrist": [round(v, 4) for v in wrist_p]}

    segs = [(b.name, b.head_local.copy(), b.tail_local.copy())
            for b in arm.data.bones]

    # ---- 2. weld, then heat ----------------------------------------------
    for ob in meshes:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=0.0005)
        bpy.ops.object.mode_set(mode="OBJECT")

        ob.parent = arm
        ob.matrix_parent_inverse = arm.matrix_world.inverted()
        mod = next((m for m in ob.modifiers if m.type == "ARMATURE"), None)
        if mod is None:
            mod = ob.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        while ob.vertex_groups:
            ob.vertex_groups.remove(ob.vertex_groups[0])

        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        arm.select_set(True)
        bpy.context.view_layer.objects.active = arm
        try:
            bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        except Exception as exc:                    # noqa: BLE001
            report["heat_error"] = str(exc)
        bpy.ops.object.select_all(action="DESELECT")

        me = ob.data
        n = len(me.vertices)
        gmap = {g.name: g for g in ob.vertex_groups}
        for b in arm.data.bones:
            if b.name not in gmap:
                gmap[b.name] = ob.vertex_groups.new(name=b.name)
        world = [ob.matrix_world @ v.co for v in me.vertices]

        # fill whatever heat could not reach
        empty = [i for i, v in enumerate(me.vertices) if not v.groups]
        for i in empty:
            p = world[i]
            cand = []
            for nm, a, b in segs:
                d = seg_dist(p, a, b)
                w = math.exp(-(d * d) / (2.0 * ENVELOPE_R * ENVELOPE_R))
                if w > 1e-4:
                    cand.append((w, nm))
            cand.sort(reverse=True)
            cand = cand[:MAX_INFL]
            if not cand:
                cand = [(1.0, min(segs, key=lambda t: seg_dist(p, t[1], t[2]))[0])]
            tot = sum(w for w, _ in cand)
            for w, nm in cand:
                gmap[nm].add([i], w / tot, "REPLACE")

        gidx = {g.index: g.name for g in ob.vertex_groups}
        W = []
        for vi, v in enumerate(me.vertices):
            W.append({gidx.get(g.group, "?"): g.weight for g in v.groups
                      if g.weight > 1e-4})

        # ---- 3. mask: a torso vertex may not be driven by an arm bone ----
        # The test is LATERAL, not distance. On this sculpt the forearm bone
        # runs diagonally down-and-inward through the jacket's front, so at
        # z 0.78-1.02 the torso column (|x| < 0.10) is physically CLOSER to an
        # arm bone than to the spine -- which is exactly why every
        # nearest-chain mask failed and left 73% arm weight in the jacket
        # body. The sleeve is outboard: measure the boundary from the mesh.
        #   x_arm = median |x| of the vertices the ORIGINAL file gave to arm
        #           bones; everything outboard of it is sleeve.
        arm_ax = sorted(p.x for p, d in pts
                        if p.x > 0.0 and d.split("_")[0] in ARM_FAM)
        # Median, not a low percentile: the arm-dominant cloud runs 0.078..0.227
        # in |x| because it includes the pocket-side vertices; the 35th
        # percentile lands at 0.12, inside the torso column. The median (0.148)
        # is the sleeve's centreline and is what make_mike3 verified by render.
        x_arm = arm_ax[len(arm_ax) // 2] if arm_ax else 0.15
        # the sleeve only exists over a limited height band; outside it no arm
        az = sorted(p.z for p, d in pts
                    if d.split("_")[0] in ARM_FAM and p.z > 0.5)
        z_arm_lo = az[int(len(az) * 0.05)] - 0.02
        z_arm_hi = az[int(len(az) * 0.98)]
        report["mask"] = {"x_arm": round(x_arm, 4),
                          "z_arm_lo": round(z_arm_lo, 4),
                          "z_arm_hi": round(z_arm_hi, 4)}

        masked = 0
        hip_z = arm.data.bones["hip"].head_local.z if arm.data.bones.get("hip") \
            else 0.696

        # SOFT boundary. A boolean |x| > x_arm cut is what produced the flat
        # ribbon at the cuff: the whole arm weight vanished across one edge
        # loop. Ramp it over 3 cm instead, so the sleeve->body transition is a
        # gradient and the smoothing pass has something continuous to work on.
        BL = 0.030

        # RADIAL gate -- the one make_mike7 was missing.
        #
        # The lateral gate alone passed the jacket's BACK PANEL: those vertices
        # are at |x| 0.17-0.24 (outboard of x_arm, so the lateral test is happy)
        # but behind the body at y +0.19 and 0.10-0.19 m from the arm chain.
        # Measured on the shipped file: the LEFT arm chain owns nothing beyond
        # 0.078 m, while the RIGHT one owns 279 more vertices out to 0.191 m --
        # a one-sided leak, which is why the cutscene shows a wing flaring on
        # one shoulder and not the other.
        #
        # Skin belongs within a few centimetres of its bone. Sleeve skin sits
        # 0.02-0.07 m out; the back panel starts at 0.10. Gate on that measured
        # gap rather than on |x|.
        R_FULL = 0.070
        R_ZERO = 0.100

        def smooth01(u):
            u = max(0.0, min(1.0, u))
            return u * u * (3.0 - 2.0 * u)

        def chain_radius(p, side):
            best = 1e9
            for nm, a, b in segs:
                if nm.split("_")[0] in ARM_FAM and nm.endswith("_" + side):
                    best = min(best, seg_dist(p, a, b))
            return best

        def arm_allow(p, side):
            ax = smooth01((abs(p.x) - (x_arm - BL)) / (2.0 * BL))
            az = smooth01((p.z - (z_arm_lo - BL)) / (2.0 * BL)) * \
                 smooth01(((z_arm_hi + BL) - p.z) / (2.0 * BL))
            r = chain_radius(p, side)
            if r > 1e8:
                return 0.0
            ar = smooth01((R_ZERO - r) / (R_ZERO - R_FULL))
            return ax * az * ar

        def apply_allow(wi, p):
            """Scale each side's arm weight by that side's own gate."""
            scaled = {}
            lost = 0.0
            for nm, w in wi.items():
                if nm.split("_")[0] in ARM_FAM:
                    a = arm_allow(p, nm.split("_")[-1])
                    if a < 1.0:
                        lost += w * (1.0 - a)
                        w *= a
                if w > 1e-6:
                    scaled[nm] = w
            if lost > 1e-9:
                body = {k: v for k, v in scaled.items()
                        if k.split("_")[0] not in ARM_FAM}
                bs = sum(body.values())
                if bs > 1e-9:
                    for k in body:
                        scaled[k] += lost * body[k] / bs
            return scaled, lost

        for i, p in enumerate(world):
            wi, lost = apply_allow(W[i], p)
            if lost > 1e-9:
                masked += 1
            W[i] = wi
            # a leg bone may not drive anything above the hip
            if p.z > hip_z + 0.02:
                W[i] = {nm: w for nm, w in W[i].items()
                        if nm.split("_")[0] not in LEG_FAM}
            s = 0.0
            for w in W[i].values():
                s += w
            if s <= 1e-6:
                nm = min(segs, key=lambda t: seg_dist(p, t[1], t[2]))[0]
                W[i] = {nm: 1.0}
            else:
                W[i] = {nm: w / s for nm, w in W[i].items()}

        # ---- 4. smooth over the welded topology --------------------------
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
                    acc[k] = acc.get(k, 0.0) + 2.5 * w
                for j in nbr[i]:
                    for k, w in W[j].items():
                        acc[k] = acc.get(k, 0.0) + w
                items = sorted(acc.items(), key=lambda kv: -kv[1])[:MAX_INFL]
                tot = sum(w for _, w in items)
                nw.append({k: w / tot for k, w in items} if tot > 0 else {})
            W = nw

        # re-apply the hard rules after smoothing (smoothing bleeds them back)
        for i, p in enumerate(world):
            wi, _ = apply_allow(W[i], p)
            W[i] = wi
            if p.z > hip_z + 0.02:
                W[i] = {nm: w for nm, w in W[i].items()
                        if nm.split("_")[0] not in LEG_FAM}
            s = sum(W[i].values())
            if s <= 1e-6:
                nm = min(segs, key=lambda t: seg_dist(p, t[1], t[2]))[0]
                W[i] = {nm: 1.0}
            else:
                W[i] = {nm: w / s for nm, w in W[i].items()}

        for g in ob.vertex_groups:
            g.remove(range(n))
        for i in range(n):
            for nm, w in W[i].items():
                g = gmap.get(nm)
                if g is not None and w > 1e-4:
                    g.add([i], w, "REPLACE")
        report.setdefault("objects", []).append(
            {"verts": n, "empty_filled": len(empty), "arm_masked": masked})

    # ---- 5. measure ------------------------------------------------------
    def positions():
        dg = bpy.context.evaluated_depsgraph_get()
        out = []
        for ob in meshes:
            ev = ob.evaluated_get(dg)
            m = ev.to_mesh()
            for v in m.vertices:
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
    for bone, fam in (("upperarm_l", ("shoulder_l", "upperarm_l", "lowerarm_l",
                                     "hand_l")),
                      ("lowerarm_l", ("shoulder_l", "upperarm_l", "lowerarm_l",
                                      "hand_l")),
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
        mx = worst = 0.0
        for i in range(len(before)):
            d = (after[i] - before[i]).length
            if d >= 0.005:
                mov += 1
                mx = max(mx, d)
                if sum(w for nm, w in infl[i].items() if nm in fam) < 0.10:
                    non += 1
                    worst = max(worst, d)
        tests[bone] = {"moved": mov, "foreign": non,
                       "max_disp": round(mx, 4),
                       "worst_foreign": round(worst, 4),
                       "owners": sum(1 for w in infl if w.get(bone, 0.0) >= 0.3)}
    report["tests"] = tests

    far = 0
    sd = dict((b.name, (b.head_local.copy(), b.tail_local.copy()))
              for b in arm.data.bones)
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