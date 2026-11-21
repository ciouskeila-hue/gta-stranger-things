"""dg_build2.py - rebuild ONLY the two in-scope models and render 3/4 + front.

    blender -b -P dg_build2.py -- diner|gas|both

Renders go to godot/shots/models_fix/.
"""
import bpy
import importlib
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..'))  # harmless

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
what = argv[0] if argv else 'both'
SHOTS = r'C:\Users\pc\gta-web\godot\shots\models_fix'
os.makedirs(SHOTS, exist_ok=True)


def setup_render():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 40
    sc.cycles.use_denoising = True
    sc.render.resolution_x = 960
    sc.render.resolution_y = 640
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    w = bpy.data.worlds.new('W')
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.52, 0.60, 0.72, 1.0)
    bg.inputs[1].default_value = 0.75
    sc.world = w
    sun = bpy.data.lights.new('Sun', 'SUN')
    sun.energy = 3.4
    sun.angle = math.radians(2.0)
    so = bpy.data.objects.new('Sun', sun)
    so.rotation_euler = (math.radians(48), 0, math.radians(-38))
    sc.collection.objects.link(so)
    me = bpy.data.meshes.new('G')
    s = 90
    me.from_pydata([(-s, -s, -0.02), (s, -s, -0.02), (s, s, -0.02),
                    (-s, s, -0.02)], [], [(0, 1, 2, 3)])
    g = bpy.data.objects.new('Ground', me)
    gm = bpy.data.materials.new('GroundMat')
    gm.use_nodes = True
    bs = gm.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (0.26, 0.255, 0.23, 1.0)
    bs.inputs['Roughness'].default_value = 0.95
    me.materials.append(gm)
    sc.collection.objects.link(g)
    return sc


VIEWS = {'34': (-1.05, -1.55, 0.34), 'front': (0.0, -1.0, 0.11)}


def shoot(path_in, png, view):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = setup_render()
    bpy.ops.import_scene.gltf(filepath=path_in)
    objs = [o for o in sc.objects if o.type == 'MESH' and o.name != 'Ground']
    mn = [1e9] * 3
    mx = [-1e9] * 3
    for o in objs:
        for c in o.bound_box:
            p = o.matrix_world @ __import__('mathutils').Vector(c)
            for i in range(3):
                mn[i] = min(mn[i], p[i])
                mx[i] = max(mx[i], p[i])
    from mathutils import Vector
    # The gas station is a slab on legs: aiming at the bounding-box centre
    # puts the camera above the canopy and we see only the roof.  Aim at the
    # pump/human eye band instead so the 3/4 shot shows the soffit and bays.
    tz = mn[2] + (mx[2] - mn[2]) * (0.40 if 'gas' in path_in.lower() else 0.50)
    ctr = Vector(((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, tz))
    cam = bpy.data.cameras.new('Cam')
    cam.lens = 40.0
    cam.sensor_width = 36.0
    co = bpy.data.objects.new('Cam', cam)
    radius = max((Vector(mx) - Vector(mn)).length * 0.5, 1.0)
    half_h = math.atan(18.0 / cam.lens)
    aspect = sc.render.resolution_x / float(sc.render.resolution_y)
    half_w = math.atan(18.0 * aspect / cam.lens)
    fit = radius / math.tan(min(half_h, half_w)) * 1.08
    d = Vector(VIEWS[view]).normalized()
    co.location = ctr + d * fit
    # The gas station's most important face is the canopy soffit, and this
    # camera geometry otherwise ends up above the canopy looking at the roof.
    # Hold the eye at 2.0 m for a street-level three-quarter, the way a
    # player meets the forecourt.
    if 'gas' in path_in.lower() and view == '34':
        co.location.z = 2.05
    co.rotation_euler = (ctr - co.location).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.filepath = png
    bpy.ops.render.render(write_still=True)
    print('SHOT %s' % png)


def build_diner():
    import lib_building as L
    importlib.reload(L)
    import gen_shops as G
    importlib.reload(G)
    L._mat_cache.clear()
    L.reset()
    ob = G.build_corner_diner()
    sx, sy = G.shape_to_x0_x1(ob, 14.0, 11.0)
    v, t, mn, mx, mats = L.measure(ob)
    path = L.export([ob], 'shop_corner_diner')
    print('DINER size %.3f %.3f %.3f  tris %d  scale %.4f %.4f'
          % (mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2], t, sx, sy))
    print('DINER zmin %.4f zmax %.4f' % (mn[2], mx[2]))
    return path


def build_gas():
    # gen_landmarks calls main() at import, and main() parses sys.argv for
    # `--models`.  Point it at the one model in scope so importing the module
    # rebuilds and exports ONLY the gas station.
    sys.argv = ['blender', '--', '--models', 'industrial_gas_station']
    import gen_landmarks as M
    importlib.reload(M)
    path = os.path.join(M.OUT_DIR, 'industrial_gas_station.glb')
    return path


if what in ('diner', 'both'):
    p = build_diner()
    shoot(p, os.path.join(SHOTS, 'diner_34.png'), '34')
    shoot(p, os.path.join(SHOTS, 'diner_front.png'), 'front')
if what in ('gas', 'both'):
    p = build_gas()
    shoot(p, os.path.join(SHOTS, 'gas_34.png'), '34')
    shoot(p, os.path.join(SHOTS, 'gas_front.png'), 'front')
print('DG_DONE')
