"""Render mike's shipped asset in the poses the game actually asks for.

The cutscene take shows the jacket flaring into two wings during Mike's
dialogue gestures, while probe_weight_audit.gd reports ZERO vertices further
than 0.25 m from their own bone. Numbers disagree with the picture, so the
picture wins the argument: this renders the rest pose and the exact arm angles
rig.gd drives, from the front and from the side, and writes PNGs to be looked
at.

The angles are measured from the shipped asset, not invented: the game holds
the rest arms at _stand_x = +-0.24 rad and the gesture targets reach
0.26*u laterally, which on Mike's 0.2465 m arm is a shoulder abduction of
about 55 deg. So the test poses are 0/25/55 deg of abduction, which brackets
what gameplay uses.

    blender --background --python render_poses.py -- <src.glb> <outdir>
"""

import math
import os
import sys

import bpy
from mathutils import Quaternion, Vector

POSES = [("rest", 0.0, 0.0), ("abduct25", 25.0, 0.0),
         ("abduct55", 55.0, 0.0), ("fwd40", 0.0, 40.0),
         ("abduct55_fwd30", 55.0, 30.0)]


def clear_palette():
    for o in bpy.data.objects:
        if o.type in {"LIGHT", "CAMERA"}:
            bpy.data.objects.remove(o, do_unlink=True)


def main():
    argv = sys.argv
    sep = argv.index("--")
    src, outdir = argv[sep + 1], argv[sep + 2]
    os.makedirs(outdir, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")

    # Plain neutral studio light so a shading artefact cannot be mistaken for a
    # deformation, and so the silhouette is what the eye reads.
    world = bpy.data.worlds.new("W")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = \
        (0.55, 0.58, 0.62, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.1

    for nm, loc, energy in (("key", (2.2, -2.6, 3.0), 900.0),
                            ("fill", (-2.6, -2.0, 1.6), 350.0),
                            ("rim", (0.0, 3.2, 2.2), 500.0)):
        ld = bpy.data.lights.new(nm, "AREA")
        ld.energy = energy
        ld.size = 2.5
        lo = bpy.data.objects.new(nm, ld)
        lo.location = loc
        d = Vector((0.0, 0.0, 0.9)) - Vector(loc)
        lo.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        bpy.context.collection.objects.link(lo)

    cam_d = bpy.data.cameras.new("cam")
    cam_d.lens = 85.0
    cam = bpy.data.objects.new("cam", cam_d)
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    scene = bpy.context.scene
    scene.render.resolution_x = 480
    scene.render.resolution_y = 640
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    try:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    except TypeError:
        scene.render.engine = "BLENDER_WORKBENCH"

    target = Vector((0.0, 0.0, 0.92))
    views = {
        "front": Vector((0.0, -4.4, 1.05)),
        "side": Vector((4.4, 0.0, 1.05)),
        "q34": Vector((3.0, -3.2, 1.25)),
    }

    for name, abd, fwd in POSES:
        for side, sgn in (("l", 1.0), ("r", -1.0)):
            ua = arm.pose.bones.get("upperarm_" + side)
            if ua is None:
                continue
            ua.rotation_mode = "QUATERNION"
            # Abduction: swing the arm out around the body's forward axis.
            # Forward lift: swing it in front around the lateral axis.
            q = Quaternion((0.0, 1.0, 0.0), math.radians(-abd * sgn)) @ \
                Quaternion((1.0, 0.0, 0.0), math.radians(-fwd))
            ua.rotation_quaternion = q
        bpy.context.view_layer.update()

        for vname, loc in views.items():
            cam.location = loc
            d = target - loc
            cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
            scene.render.filepath = os.path.join(
                outdir, "%s_%s.png" % (name, vname))
            bpy.ops.render.render(write_still=True)
            print("rendered %s_%s" % (name, vname))

        for side in ("l", "r"):
            ua = arm.pose.bones.get("upperarm_" + side)
            if ua is not None:
                ua.rotation_quaternion = Quaternion((1, 0, 0, 0))


main()