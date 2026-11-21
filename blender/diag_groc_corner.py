"""diag_groc_corner.py - identify the dark vertical band at the grocery's
left front corner by ray-casting the hero render's camera rays."""
import bpy
import os
import math
from mathutils import Vector

GLB = r"C:\Users\pc\gta-web\godot\assets\buildings\shop_grocery.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
ob = [o for o in bpy.context.scene.objects if o.type == 'MESH'][0]
me = ob.data
dg = bpy.context.evaluated_depsgraph_get()

mn = Vector((1e9,) * 3)
mx = Vector((-1e9,) * 3)
for c in ob.bound_box:
    p = ob.matrix_world @ Vector(c)
    for i in range(3):
        mn[i] = min(mn[i], p[i])
        mx[i] = max(mx[i], p[i])
tz = (mn.z + mx.z) / 2
centre = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, tz))
d = Vector((-1.05, -1.55, 0.30)).normalized()
radius = (mx - mn).length / 2
fov = 2 * math.atan(18.0 / 42)
cam = centre + d * (radius / math.sin(fov / 2) * 1.12)
fwd = (centre - cam).normalized()
right = fwd.cross(Vector((0, 0, 1))).normalized()
up = right.cross(fwd).normalized()

print('cam', tuple(round(v, 2) for v in cam))


def probe(px, py):
    nx = (px / 900.0 - 0.5) * 36.0 / 42.0
    ny = -(py / 600.0 - 0.5) * (36.0 * 600 / 900) / 42.0
    hit, loc, nor, idx, obj, mat = bpy.context.scene.ray_cast(
        dg, cam, (fwd + right * nx + up * ny).normalized())
    if hit:
        mi = me.polygons[idx].material_index
        print('px(%d,%d) (%.3f,%.3f,%.3f) n%s %s'
              % (px, py, loc.x, loc.y, loc.z,
                 tuple(round(v, 2) for v in nor), me.materials[mi].name))
    else:
        print('px(%d,%d) MISS' % (px, py))


for py in (330, 360, 390, 420, 450, 480):
    for px in (272, 276, 280, 284, 288):
        probe(px, py)