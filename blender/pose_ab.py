"""The decisive A/B: rotate ONE arm bone by the same angle on several GLBs and
render each. If the jacket balloons on one file and not the other, the defect
belongs to that file's data, not to the gameplay rig.

Nothing from Godot is involved: this importer, these armature bones, a direct
pose_rotation write. That is the same isolation the earlier in-engine probe did
(`probe_asset_jacket.gd`), repeated here so both files are measured by one code
path.

    blender --background --python pose_ab.py -- <outdir> <angle_deg> <glb>[:bonename] ...
Writes <outdir>/<file>_<angle>_<view>.png and prints the surface extent so the
balloon is also a number, not only a picture.
"""

import math
import os
import sys

import bpy
from mathutils import Euler, Vector

SKIP_OBJECTS = ("Icosphere",)


def body_meshes():
    return [o for o in bpy.data.objects
            if o.type == "MESH" and o.name not in SKIP_OBJECTS]


def bounds(objs):
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in objs:
        dg = bpy.context.evaluated_depsgraph_get()
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        for v in me.vertices:
            w = ev.matrix_world @ v.co
            for i in range(3):
                lo[i] = min(lo[i], w[i])
                hi[i] = max(hi[i], w[i])
        ev.to_mesh_clear()
    return lo, hi


def render(outdir, tag, cam_side=False):
    objs = body_meshes()
    lo, hi = bounds(objs)
    ctr = (lo + hi) * 0.5
    size = max(hi.z - lo.z, 0.3)

    if "C" not in bpy.data.objects:
        cd = bpy.data.cameras.new("C")
        cd.type = "ORTHO"
        cam = bpy.data.objects.new("C", cd)
        bpy.context.collection.objects.link(cam)
        bpy.context.scene.camera = cam
    cam = bpy.data.objects["C"]
    cam.data.ortho_scale = size * 1.30

    if "S" not in bpy.data.objects:
        sl = bpy.data.lights.new("S", "SUN")
        sl.energy = 3.2
        so = bpy.data.objects.new("S", sl)
        bpy.context.collection.objects.link(so)
        so.rotation_euler = (0.85, 0.1, 0.55)

    if cam_side:
        cam.location = Vector((4.0, ctr.y, ctr.z))
        cam.rotation_euler = Euler((math.pi / 2, 0.0, math.pi / 2))
        view = "side"
    else:
        cam.location = Vector((0.0, ctr.y - 4.0, ctr.z))
        cam.rotation_euler = Euler((math.pi / 2, 0.0, 0.0))
        view = "front"

    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.render.resolution_x = 520
    sc.render.resolution_y = 700
    sc.display.shading.light = "STUDIO"
    path = os.path.join(outdir, "%s_%s.png" % (tag, view))
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


def main():
    argv = sys.argv
    sep = argv.index("--")
    outdir = argv[sep + 1]
    angle = float(argv[sep + 2])
    specs = argv[sep + 3:]

    for spec in specs:
        # NOT ":" -> the first colon is the Windows drive letter.
        if "|" in spec:
            glb, bone = spec.split("|", 1)
        else:
            glb, bone = spec, "upperarm_l"
        # A control spec of "none" renders the bind pose untouched: if that
        # already shows a tear, the tear is not caused by the rotation.
        control = (bone == "none")
        tag = os.path.splitext(os.path.basename(glb))[0] + "_" + bone \
            + "_%d" % int(angle)

        bpy.ops.wm.read_factory_settings(use_empty=True)
        # Wipe cameras/lights too so each file is measured in isolation.
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.ops.import_scene.gltf(filepath=glb)

        arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
        if arm is None:
            print("!! no armature in %s" % glb)
            continue

        rest_lo, rest_hi = bounds(body_meshes())

        if control:
            print("%-26s bone=(control: bind pose untouched) z[%.3f,%.3f]"
                  % (os.path.basename(glb), rest_lo.z, rest_hi.z))
            render(outdir, tag, cam_side=False)
            render(outdir, tag, cam_side=True)
            print("   wrote %s_{front,side}.png" % tag)
            continue

        pb = arm.pose.bones.get(bone)
        if pb is None:
            print("!! no bone %s in %s" % (bone, glb))
            continue
        # A pose bone's LOCAL Y runs ALONG the bone, so rotating about Y is a
        # twist and leaves the silhouette identical (measured: dW 0.0072 m,
        # which is just the hand splaying). Lift the arm with a local-Z turn.
        pb.rotation_mode = "QUATERNION"
        from mathutils import Quaternion
        pb.rotation_quaternion = Quaternion((0.0, 0.0, 1.0),
                                            math.radians(-angle))
        bpy.context.view_layer.update()

        posed_lo, posed_hi = bounds(body_meshes())

        print("%-26s bone=%-11s rest x[%.3f,%.3f] z[%.3f,%.3f]"
              % (os.path.basename(glb), bone, rest_lo.x, rest_hi.x,
                 rest_lo.z, rest_hi.z))
        print("%-26s   posed x[%.3f,%.3f] z[%.3f,%.3f]  dW=%.4f dH=%.4f"
              % ("", posed_lo.x, posed_hi.x, posed_lo.z, posed_hi.z,
                 (posed_hi.x - posed_lo.x) - (rest_hi.x - rest_lo.x),
                 (posed_hi.z - posed_lo.z) - (rest_hi.z - rest_lo.z)))

        render(outdir, tag, cam_side=False)
        render(outdir, tag, cam_side=True)
        print("   wrote %s_{front,side}.png" % tag)


main()