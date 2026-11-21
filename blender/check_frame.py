"""Check that mesh and armature really live in the same frame before any
distance test is trusted. Prints object transforms, bone head/tail in WORLD
space, and a render of the raw model so the pose can be looked at.

    blender --background --python check_frame.py -- <glb> <outdir>
"""

import json
import os
import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)


def main():
    argv = sys.argv
    sep = argv.index("--")
    glb = argv[sep + 1]
    outdir = argv[sep + 2]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)

    out = {"objects": [], "bones_world": []}
    arm = None
    for ob in bpy.data.objects:
        m = ob.matrix_world
        out["objects"].append({
            "name": ob.name,
            "type": ob.type,
            "parent": ob.parent.name if ob.parent else None,
            "matrix_world": [[round(m[r][c], 5) for c in range(4)]
                             for r in range(4)],
        })
        if ob.type == "ARMATURE":
            arm = ob

    if arm is not None:
        mw = arm.matrix_world
        for b in arm.data.bones:
            out["bones_world"].append({
                "name": b.name,
                "head": [round(v, 4) for v in (mw @ b.head_local)],
                "tail": [round(v, 4) for v in (mw @ b.tail_local)],
            })

    with open(os.path.join(outdir, "frame.json"), "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=1)

    # --- render the raw model, bound pose, front and side ----------------
    body = [o for o in bpy.data.objects
            if o.type == "MESH" and o.name not in SKIP_OBJECTS]
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in body:
        for v in ob.data.vertices:
            w = ob.matrix_world @ v.co
            for i in range(3):
                lo[i] = min(lo[i], w[i])
                hi[i] = max(hi[i], w[i])
    ctr = (lo + hi) * 0.5
    size = max(hi.z - lo.z, 0.5)

    cam_data = bpy.data.cameras.new("C")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = size * 1.15
    cam = bpy.data.objects.new("C", cam_data)
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    sun = bpy.data.objects.new("S", bpy.data.lights.new("S", "SUN"))
    sun.data.energy = 3.0
    bpy.context.collection.objects.link(sun)
    sun.rotation_euler = (0.9, 0.0, 0.6)

    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.render.resolution_x = 540
    sc.render.resolution_y = 720
    sc.render.film_transparent = False
    sc.display.shading.light = "STUDIO"
    sc.display.shading.show_object_outline = False

    views = {
        "front": (Vector((0.0, -4.0, ctr.z)), (1.5708, 0.0, 0.0)),
        "side": (Vector((4.0, 0.0, ctr.z)), (1.5708, 0.0, 1.5708)),
    }
    for name, (loc, rot) in views.items():
        cam.location = loc
        cam.rotation_euler = rot
        sc.render.filepath = os.path.join(outdir, "raw_%s.png" % name)
        bpy.ops.render.render(write_still=True)

    print("DONE")


main()
