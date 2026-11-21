"""Render every building GLB at fixed camera angles with a human-scale reference.

Usage:
  blender --background --python render_models.py -- <outdir> <glb> [<glb> ...]

For each model writes <name>_hero.png (three-quarter front-left) and
<name>_front.png (straight-on front). Cameras are fitted to the model's own
bounding sphere, so all renders share a consistent framing but scale differs --
a 1.8 m human reference cube is placed beside each model so absolute size reads.
Writes <outdir>/metrics.json with each model's Blender-space bbox.
"""
import bpy
import sys
import os
import json
import math
from mathutils import Vector

argv = sys.argv
argv = argv[argv.index("--") + 1:] if "--" in argv else []
outdir = argv[0]
glbs = argv[1:]
os.makedirs(outdir, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_world():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.render.resolution_x = 900
    sc.render.resolution_y = 675
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Filmic' if 'Filmic' in [
        v.name for v in bpy.types.ColorManagedViewSettings.bl_rna
        .properties['view_transform'].enum_items] else 'Standard'
    # World: soft sky so unlit faces are still visible
    w = bpy.data.worlds.new("W")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.55, 0.62, 0.72, 1.0)
    bg.inputs[1].default_value = 1.1
    # Sun at a fixed compass bearing so every model is lit identically
    sd = bpy.data.lights.new("Sun", 'SUN')
    sd.energy = 3.4
    sd.angle = math.radians(3.0)
    so = bpy.data.objects.new("Sun", sd)
    sc.collection.objects.link(so)
    so.rotation_euler = (math.radians(52), 0, math.radians(38))
    return sc


def make_ground(extent, zmin):
    me = bpy.data.meshes.new("ground")
    s = max(extent * 3.0, 12.0)
    me.from_pydata([(-s, -s, zmin), (s, -s, zmin), (s, s, zmin), (-s, s, zmin)],
                   [], [(0, 1, 2, 3)])
    me.update()
    ob = bpy.data.objects.new("ground", me)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.new("ground_mat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (0.34, 0.34, 0.33, 1)
    bsdf.inputs['Roughness'].default_value = 0.92
    ob.data.materials.append(mat)
    return ob


def human_ref(x, y, zmin):
    """1.8 m tall, 0.45 m wide slab. Red so it cannot be mistaken for geometry."""
    me = bpy.data.meshes.new("humanref")
    w, d, h = 0.22, 0.22, 1.8
    vs = [(x - w, y - d, zmin), (x + w, y - d, zmin), (x + w, y + d, zmin),
          (x - w, y + d, zmin), (x - w, y - d, zmin + h), (x + w, y - d, zmin + h),
          (x + w, y + d, zmin + h), (x - w, y + d, zmin + h)]
    fs = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2),
          (2, 6, 7, 3), (3, 7, 4, 0)]
    me.from_pydata(vs, [], fs)
    me.update()
    ob = bpy.data.objects.new("human", me)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.new("human_mat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (0.75, 0.06, 0.05, 1)
    bsdf.inputs['Roughness'].default_value = 0.6
    ob.data.materials.append(mat)
    return ob


def scene_bbox():
    lo = Vector((1e30, 1e30, 1e30))
    hi = Vector((-1e30, -1e30, -1e30))
    n = 0
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH' or ob.name in ('ground', 'human'):
            continue
        for c in ob.bound_box:
            w = ob.matrix_world @ Vector(c)
            for i in range(3):
                lo[i] = min(lo[i], w[i])
                hi[i] = max(hi[i], w[i])
            n += 1
    return lo, hi, n


def add_camera(target, dist, azim_deg, elev_deg, ortho=None):
    cd = bpy.data.cameras.new("cam")
    if ortho:
        cd.type = 'ORTHO'
        cd.ortho_scale = ortho
    cd.lens = 42
    cam = bpy.data.objects.new("cam", cd)
    bpy.context.scene.collection.objects.link(cam)
    a = math.radians(azim_deg)
    e = math.radians(elev_deg)
    pos = Vector((target.x + dist * math.cos(e) * math.sin(a),
                  target.y - dist * math.cos(e) * math.cos(a),
                  target.z + dist * math.sin(e)))
    cam.location = pos
    d = target - pos
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = cam
    return cam


metrics = {}
for glb in glbs:
    name = os.path.splitext(os.path.basename(glb))[0]
    clear_scene()
    sc = setup_world()
    before = set(bpy.context.scene.objects)
    try:
        bpy.ops.import_scene.gltf(filepath=glb)
    except Exception as e:
        print("IMPORT FAILED", glb, e)
        continue
    lo, hi, nverts = scene_bbox()
    if nverts == 0:
        print("NO GEOMETRY", glb)
        continue
    size = hi - lo
    ctr = (lo + hi) * 0.5
    tris = 0
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH' and ob.name not in ('ground', 'human'):
            tris += sum(max(0, len(p.vertices) - 2) for p in ob.data.polygons)
    make_ground(max(size.x, size.y), lo.z)
    # human stands at the model's front-right corner, 1.5 m clear of the bbox
    human_ref(hi.x + 1.6, lo.y - 1.6, lo.z)
    # target = bbox centre, framing on the diagonal so tall models fit
    radius = max(size.length * 0.5, 1.0)
    dist = radius * 2.32
    tgt = Vector((ctr.x, ctr.y, ctr.z))
    views = [("hero", 34, 20), ("front", 0, 8)]
    for vname, az, el in views:
        for c in [o for o in sc.objects if o.type == 'CAMERA']:
            bpy.data.objects.remove(c, do_unlink=True)
        add_camera(tgt, dist, az, el)
        sc.render.filepath = os.path.join(outdir, "%s_%s.png" % (name, vname))
        bpy.ops.render.render(write_still=True)
    metrics[name] = {
        "bbox_min_blender": [round(v, 3) for v in lo],
        "bbox_max_blender": [round(v, 3) for v in hi],
        "size_blender_xyz": [round(v, 3) for v in size],
        "tris_blender": tris,
        "footprint_w_d": [round(size.x, 3), round(size.y, 3)],
        "height_m": round(size.z, 3),
        "min_z": round(lo.z, 4),
        "center_xy": [round(ctr.x, 3), round(ctr.y, 3)],
    }
    print("RENDERED", name, metrics[name])

with open(os.path.join(outdir, "metrics.json"), "w") as f:
    json.dump(metrics, f, indent=1)
print("DONE", len(metrics))
