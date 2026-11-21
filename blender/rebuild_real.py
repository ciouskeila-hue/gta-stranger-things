"""Rebuild mike on mike_real's GOOD skeleton, with the lower arm bones moved onto
the mesh the character actually has.

WHY THIS IS THE FIX AND NOT ANOTHER WEIGHT PASS
Six weight strategies have been tried and measured. Their failures all trace to
one fact that was never checked: mike_real's skeleton is an A-POSE, but the
sculpt has both hands pushed into the jacket pockets. Measured:

    arm geometry (z)          0.76 .. 1.12
    lowerarm_l bone (z)       0.815 .. 0.681
    hand_l bone (z)           0.681 .. 0.548   <- 13 cm below any arm surface
    verts within 6 cm of hand_l:  0

There is no arm geometry where the forearm and hand bones are, so those bones
can never drive anything, and bone heat -- which is the correct solver -- gave
them 10 and 0 vertices respectively. Lifting the arm did nothing (max disp
0.075 m) because the bones that would lift the sleeve own nothing.

So: keep mike_real's skeleton (correct scale, correct feet, foot bones pointing
forward), move ONLY lowerarm/hand to the measured forearm, then let bone heat
solve the weights on the welded surface. Heat is what removed the balloon and
the tear in heat_weld.py -- not_own_family went to exactly 0 -- so it stays; it
just gets bones that are inside the mesh.

Landmarks are read off the vertex cloud, not assumed:
  elbow  = top of the arm chain, at the shoulder-arm junction
  wrist  = lowest arm-dominant vertex, where the sleeve meets the pocket
The forearm is then a straight segment between them, which is what the sculpt
shows.

    blender --background --python rebuild_real.py -- <src.glb> <dst.glb> <report.json>
"""

import json
import math
import sys

import bpy
from mathutils import Quaternion, Vector

SKIP_OBJECTS = ("Icosphere",)
ENVELOPE_R = 0.055
MAX_INFL = 4
ARM = ("shoulder", "upperarm", "lowerarm", "hand")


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

    # ---- measure the real arm from the vertex cloud ----------------------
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

    left_arm = [(p, d) for p, d in pts
                if p.x > 0.02 and d.split("_")[0] in ARM]
    report["arm_verts"] = len(left_arm)
    if left_arm:
        # wrist = the lowest, most inboard arm vertex (the pocket mouth)
        lo = min(left_arm, key=lambda t: t[0].z)
        # elbow = highest arm vertex: where the sleeve tops out at the shoulder
        hi = max(left_arm, key=lambda t: t[0].z)
        zs = sorted(p.z for p, _ in left_arm)
        z_wrist = zs[int(len(zs) * 0.02)]
        z_elbow = zs[int(len(zs) * 0.92)]
        near_w = [p for p, _ in left_arm if abs(p.z - z_wrist) < 0.04]
        near_e = [p for p, _ in left_arm if abs(p.z - z_elbow) < 0.04]
        wrist = Vector((sum(p.x for p in near_w) / len(near_w),
                        sum(p.y for p in near_w) / len(near_w),
                        sum(p.z for p in near_w) / len(near_w)))
        elbow = Vector((sum(p.x for p in near_e) / len(near_e),
                        sum(p.y for p in near_e) / len(near_e),
                        sum(p.z for p in near_e) / len(near_e)))
        report["wrist_mesh"] = [round(v, 4) for v in wrist]
        report["elbow_mesh"] = [round(v, 4) for v in elbow]
        report["arm_z_span"] = [round(min(zs), 4), round(max(zs), 4)]
    else:
        wrist = elbow = None

    # ---- move the arm chain onto the mesh --------------------------------
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones

    if wrist is not None:
        # Anatomically: shoulder -> elbow is the upper arm, elbow -> wrist is
        # the forearm. The measured `elbow` above is the TOP of the sleeve (the
        # shoulder junction), so it is the upper arm's HEAD, not the elbow. The
        # elbow has to be found between it and the wrist. Because the hands are
        # in the pockets the arm is bent, so the elbow is the widest point of
        # the arm cloud near its middle -- take the mid-z arm vertices.
        left_sorted = sorted(left_arm, key=lambda t: t[0].z)
        mid_band = left_sorted[int(len(left_sorted) * 0.32):int(len(left_sorted) * 0.52)]
        if mid_band:
            elbow_real = Vector((
                sum(p.x for p, _ in mid_band) / len(mid_band),
                sum(p.y for p, _ in mid_band) / len(mid_band),
                sum(p.z for p, _ in mid_band) / len(mid_band)))
        else:
            elbow_real = (elbow + wrist) * 0.5
        report["elbow_chain"] = [round(v, 4) for v in elbow_real]

        for side, sx in (("l", 1.0), ("r", -1.0)):
            ua = eb.get("upperarm_" + side)
            la = eb.get("lowerarm_" + side)
            hd = eb.get("hand_" + side)
            if not (ua and la and hd):
                continue
            sh = eb.get("shoulder_" + side)
            shoulder_s = Vector((elbow.x * sx, elbow.y, elbow.z))
            elbow_s = Vector((elbow_real.x * sx, elbow_real.y, elbow_real.z))
            wrist_s = Vector((wrist.x * sx, wrist.y, wrist.z))
            if sh is not None:
                sh.head = Vector((0.350 * sx, 0.0, 1.0223))
                sh.tail = shoulder_s
            ua.head = shoulder_s
            ua.tail = elbow_s
            la.head = elbow_s
            la.tail = wrist_s
            # hand continues 0.06 m past the wrist along the forearm direction
            d = (wrist_s - elbow_s)
            if d.length > 1e-6:
                d.normalize()
            hd.head = wrist_s
            hd.tail = wrist_s + d * 0.06
    bpy.ops.object.mode_set(mode="OBJECT")

    report["bones_after"] = {}
    for nm in ("shoulder_l", "upperarm_l", "lowerarm_l", "hand_l"):
        b = arm.data.bones.get(nm)
        if b:
            report["bones_after"][nm] = [
                [round(v, 4) for v in b.head_local],
                [round(v, 4) for v in b.tail_local]]

    # ---- weld, then bone heat --------------------------------------------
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
        segs = [(b.name, b.head_local.copy(), b.tail_local.copy())
                for b in arm.data.bones]
        world = [ob.matrix_world @ v.co for v in me.vertices]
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
        report.setdefault("objects", []).append(
            {"verts": n, "empty_filled": len(empty)})

    # ---- measure --------------------------------------------------------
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
    for bone in ("upperarm_l", "lowerarm_l", "hand_l", "upperleg_l"):
        fam = tuple(nm for nm in arm.data.bones.keys()
                    if nm.split("_")[0] in ("shoulder", "upperarm", "lowerarm",
                                            "hand")) if "arm" in bone else \
              ("upperleg_l", "lowerleg_l", "foot_l")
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
                       "max_disp": round(mx, 4), "worst_foreign": round(worst, 4)}
        # how many verts this exact bone owns
        tests[bone]["owners"] = sum(1 for w in infl if w.get(bone, 0.0) >= 0.3)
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