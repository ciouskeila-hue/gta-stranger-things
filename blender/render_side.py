"""Render ONE arm at a time, so an asymmetric weight defect cannot hide.

diag_radial.py measured the asymmetry directly: the left arm's weight never
reaches beyond 0.078 m from its own chain, while the right arm's reaches
0.191 m -- the jacket's BACK PANEL at |x| 0.17-0.24, y +0.19 (behind the body),
z 0.90-1.00, carrying 0.5-1.0 of right-arm weight. That is what flares into a
wing when the arm moves.

Rendering each side alone separates "the mask leaked on the right" from "the
back panel is genuinely nearer the right sleeve", which decides whether the fix
belongs in the weight field or in the bone placement.

    blender --background --python render_side.py -- <src.glb> <outdir> <side> <deg>
"""

import math
import os
import sys

import bpy
from mathutils import Quaternion, Vector


def main():
    argv = sys.argv
    sep = argv.index("--")
    src, outdir, side, deg_s = (argv[sep + 1], argv[sep + 2], argv[sep + 3],
                                argv[sep + 4])
    deg = float(deg_s)
    os.makedirs(outdir, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")

    world = bpy.data.worlds.new("W")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = \
        (0.55, 0.58, 0.62, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.1
    for nm, loc, energy in (("key", (2.2, -2.6, 3.0), 900.0),
                            ("fill", (-2.6, -2.0, 1.6), 350.0)):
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
    scene = bpy.context.scene
    scene.camera = cam
    scene.render.resolution_x = 480
    scene.render.resolution_y = 640
    scene.render.image_settings.file_format = "PNG"
    scene.render.engine = "BLENDER_EEVEE_NEXT"

    sgn = 1.0 if side == "l" else -1.0
    ua = arm.pose.bones["upperarm_" + side]
    ua.rotation_mode = "QUATERNION"
    ua.rotation_quaternion = Quaternion((0.0, 1.0, 0.0),
                                        math.radians(-deg * sgn))
    bpy.context.view_layer.update()

    target = Vector((0.0, 0.0, 0.92))
    views = {"front": Vector((0.0, -4.4, 1.05)),
             "back": Vector((0.0, 4.4, 1.05)),
             "side": Vector((4.4 * sgn, 0.0, 1.05))}
    for vname, loc in views.items():
        cam.location = loc
        cam.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(
            outdir, "%s_%02.0f_%s.png" % (side, deg, vname))
        bpy.ops.render.render(write_still=True)
        print("rendered %s %s" % (side, vname))


main()