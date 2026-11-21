"""Render one tall model with vertical framing that does not crop.

Usage: blender --background --factory-startup --python render_tower.py -- <outdir> <glb>
"""
import bpy
import sys
import os
import math
from mathutils import Vector

argv = sys.argv
argv = argv[argv.index("--") + 1:]
outdir, glb = argv[0], argv[1]
os.makedirs(outdir, exist_ok=True)
name = os.path.splitext(os.path.basename(glb))[0]

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 40
sc.render.resolution_x = 900
sc.render.resolution_y = 900

w = bpy.data.worlds.new("W")
sc.world = w
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.62, 0.72, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 1.2
sd = bpy.data.lights.new("Sun", 'SUN')
sd.energy = 3.2
so = bpy.data.objects.new("Sun", sd)
sc.collection.objects.link(so)
so.rotation_euler = (math.radians(55), 0, math.radians(40))

bpy.ops.import_scene.gltf(filepath=glb)
lo = Vector((1e9, 1e9, 1e9))
hi = Vector((-1e9, -1e9, -1e9))
for ob in sc.objects:
    if ob.type != 'MESH':
        continue
    for c in ob.bound_box:
        p = ob.matrix_world @ Vector(c)
        for i in range(3):
            lo[i] = min(lo[i], p[i])
            hi[i] = max(hi[i], p[i])
size = hi - lo
ctr = (lo + hi) * 0.5

# ground
me = bpy.data.meshes.new("g")
s = max(size.x, size.y) * 4
me.from_pydata([(-s, -s, lo.z), (s, -s, lo.z), (s, s, lo.z), (-s, s, lo.z)], [], [(0, 1, 2, 3)])
me.update()
go = bpy.data.objects.new("g", me)
sc.collection.objects.link(go)
gm = bpy.data.materials.new("gm")
gm.use_nodes = True
gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.34, 0.34, 0.33, 1)
go.data.materials.append(gm)

# human ref: 1.8 m
hw, hh = 0.22, 1.8
hx, hy = hi.x + 2.0, lo.y - 2.0
vs = [(hx - hw, hy - hw, lo.z), (hx + hw, hy - hw, lo.z), (hx + hw, hy + hw, lo.z),
      (hx - hw, hy + hw, lo.z), (hx - hw, hy - hw, lo.z + hh), (hx + hw, hy - hw, lo.z + hh),
      (hx + hw, hy + hw, lo.z + hh), (hx - hw, hy + hw, lo.z + hh)]
hs = bpy.data.meshes.new("h")
hs.from_pydata(vs, [], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2),
                        (2, 6, 7, 3), (3, 7, 4, 0)])
hs.update()
ho = bpy.data.objects.new("h", hs)
sc.collection.objects.link(ho)
hm = bpy.data.materials.new("hm")
hm.use_nodes = True
hm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.75, 0.06, 0.05, 1)
ho.data.materials.append(hm)

# Fit the WHOLE bbox on 36mm sensor, portrait-ish framing by distance to the
# bounding sphere of the XZ footprint plus full height.
radius = max(size.x, size.y, size.z) * 0.5
cd = bpy.data.cameras.new("c")
cd.lens = 40
cam = bpy.data.objects.new("c", cd)
sc.collection.objects.link(cam)
az, el = math.radians(32), math.radians(15)
dist = radius * 3.1
tgt = Vector((ctr.x, ctr.y, ctr.z))
pos = Vector((tgt.x + dist * math.cos(el) * math.sin(az),
              tgt.y - dist * math.cos(el) * math.cos(az),
              tgt.z + dist * math.sin(el)))
cam.location = pos
cam.rotation_euler = (tgt - pos).to_track_quat('-Z', 'Y').to_euler()
sc.camera = cam
sc.render.filepath = os.path.join(outdir, name + "_tall.png")
bpy.ops.render.render(write_still=True)
print("OK", name, size)