"""render_shops.py - preview renders for the commercial buildings."""
import bpy
import os
import math
import sys

from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(HERE, '..', 'renders', 'shops'))
GLB = os.path.abspath(os.path.join(HERE, '..', 'godot', 'assets', 'buildings'))

NAMES = ['shop_main_street', 'shop_corner_diner', 'shop_grocery',
         'shop_arcade', 'public_police_station']


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 40
    sc.cycles.use_denoising = True
    sc.render.resolution_x = 900
    sc.render.resolution_y = 600
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    # sky
    w = bpy.data.worlds.new('W')
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.55, 0.62, 0.72, 1.0)
    bg.inputs[1].default_value = 0.78
    sc.world = w
    # sun: high and close to the facade normal, so the deep cornice / awning
    # projections on these low buildings do not throw hard black bands that
    # read as holes in the renders
    sun = bpy.data.lights.new('Sun', 'SUN')
    sun.energy = 3.0
    sun.angle = math.radians(6.0)
    so = bpy.data.objects.new('Sun', sun)
    so.rotation_euler = (math.radians(60), 0, math.radians(-26))
    sc.collection.objects.link(so)
    # ground
    me = bpy.data.meshes.new('G')
    s = 60
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [],
                   [(0, 1, 2, 3)])
    g = bpy.data.objects.new('Ground', me)
    gm = bpy.data.materials.new('GroundMat')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = \
        (0.28, 0.27, 0.24, 1)
    gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.95
    me.materials.append(gm)
    sc.collection.objects.link(g)
    return sc


def frame(sc, objs, cam_from, target_z=None, dist=None, margin=1.12,
          eye_z=None, tz_frac=None):
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for ob in objs:
        for c in ob.bound_box:
            p = ob.matrix_world @ Vector(c)
            for i in range(3):
                mn[i] = min(mn[i], p[i])
                mx[i] = max(mx[i], p[i])
    if target_z is not None:
        tz = target_z
    elif tz_frac is not None:
        tz = mn.z + (mx.z - mn.z) * tz_frac
    else:
        tz = (mn.z + mx.z) / 2
    centre = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, tz))
    cam = bpy.data.cameras.new('Cam')
    cam.lens = 42
    co = bpy.data.objects.new('Cam', cam)
    d = Vector(cam_from).normalized()
    # distance that fits the bounding sphere inside the vertical FOV
    radius = max((mx - mn).length / 2.0, 1.0)
    fov = 2.0 * math.atan(18.0 / cam.lens)
    fit = radius / math.sin(fov / 2.0) * margin
    co.location = centre + d * (dist or fit)
    # the front elevation was shot from 13% of the model height, i.e. below
    # the sill on a 6 m shop, which put a lot of sky and bare ground in frame
    if eye_z is not None:
        co.location.z = eye_z
    direction = centre - co.location
    co.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(co)
    sc.camera = co


def bake(filepath, out_png, cam, target_z=None, dist=None, eye_z=None):
    setup()
    bpy.ops.import_scene.gltf(filepath=filepath)
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH'
            and o.name != 'Ground']
    frame(bpy.context.scene, objs, cam, target_z, dist, eye_z=eye_z)
    bpy.context.scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for n in NAMES:
        p = os.path.join(GLB, n + '.glb')
        print('RENDER', n)
        # three-quarter hero from street level, the way a player meets it
        bake(p, os.path.join(OUT, n + '_hero.png'), (-1.05, -1.55, 0.30),
             target_z=None)
        # straight-on elevation, shot from a 1.7 m eye height
        bake(p, os.path.join(OUT, n + '_front.png'), (0.0, -1.0, 0.13),
             eye_z=1.70)
    print('done', OUT)