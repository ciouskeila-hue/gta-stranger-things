"""render_glb.py - render a building GLB to PNG for visual checking.

    blender -b -P render_glb.py -- <glb> <out.png> [view]

`view` is one of hero / front / side / back / roof / porch and picks a camera
direction.  Default hero: a three-quarter from street level, the way a player
meets a building.

Everything here is a generic GLB viewer. It does not know how any model was
built, so it works on the existing shops and houses as well as on new ones.

Usage without arguments renders the whole shipped set.
"""

import bpy
import os
import sys
import math

from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.abspath(os.path.join(HERE, '..', 'godot', 'assets', 'buildings'))
OUT = os.path.abspath(os.path.join(HERE, '..', 'renders', 'glb'))

# direction the camera looks FROM, relative to the model centre
VIEWS = {
    'hero':  (-1.05, -1.55, 0.34),
    'front': (0.0, -1.0, 0.11),
    'side':  (1.0, -0.18, 0.16),
    'back':  (0.12, 1.0, 0.20),
    'roof':  (-0.55, -0.75, 1.05),
    'porch': (-0.30, -1.0, 0.06),
}


def setup(samples=48, res=(960, 640)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.film_transparent = False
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

    # ground plane, so the model is not floating in the sky
    me = bpy.data.meshes.new('G')
    s = 90
    me.from_pydata([(-s, -s, -0.02), (s, -s, -0.02), (s, s, -0.02),
                    (-s, s, -0.02)], [], [(0, 1, 2, 3)])
    g = bpy.data.objects.new('Ground', me)
    gm = bpy.data.materials.new('GroundMat')
    gm.use_nodes = True
    b = gm.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.26, 0.255, 0.23, 1.0)
    b.inputs['Roughness'].default_value = 0.95
    me.materials.append(gm)
    sc.collection.objects.link(g)
    return sc


def world_bounds(objs):
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for ob in objs:
        for c in ob.bound_box:
            p = ob.matrix_world @ Vector(c)
            for i in range(3):
                mn[i] = min(mn[i], p[i])
                mx[i] = max(mx[i], p[i])
    return mn, mx


def frame(sc, objs, direction, lens=40.0, margin=1.08, target_z=None):
    mn, mx = world_bounds(objs)
    tz = target_z if target_z is not None else (mn.z + mx.z) * 0.50
    centre = Vector(((mn.x + mx.x) * 0.5, (mn.y + mx.y) * 0.5, tz))

    cam = bpy.data.cameras.new('Cam')
    cam.lens = lens
    cam.sensor_width = 36.0
    co = bpy.data.objects.new('Cam', cam)

    # Fit the bounding sphere inside whichever field of view is narrower.
    # The earlier version scaled off one axis and cropped tall models like the
    # 22 m water tower, so distance comes from the actual FOV limits.
    radius = max((mx - mn).length * 0.5, 1.0)
    half_h = math.atan(18.0 / cam.lens)
    aspect = sc.render.resolution_x / float(sc.render.resolution_y)
    half_w = math.atan(18.0 * aspect / cam.lens)
    fit = radius / math.tan(min(half_h, half_w)) * margin

    d = Vector(direction).normalized()
    co.location = centre + d * fit
    co.rotation_euler = (centre - co.location).to_track_quat('-Z', 'Y').to_euler()

    sc.collection.objects.link(co)
    sc.camera = co
    return centre


def render(glb_path, out_png, view='hero', samples=48, res=(960, 640),
           lens=40.0, margin=1.08, target_z=None):
    sc = setup(samples, res)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    objs = [o for o in sc.objects if o.type == 'MESH' and o.name != 'Ground']
    if not objs:
        raise RuntimeError('no meshes in ' + glb_path)
    frame(sc, objs, VIEWS.get(view, VIEWS['hero']), lens, margin, target_z)

    os.makedirs(os.path.dirname(out_png), exist_ok=True)
    sc.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    print('RENDERED %s -> %s' % (os.path.basename(glb_path),
                                 os.path.basename(out_png)))


def main():
    argv = sys.argv
    argv = argv[argv.index('--') + 1:] if '--' in argv else []

    if len(argv) >= 2:
        glb, png = argv[0], argv[1]
        view = argv[2] if len(argv) > 2 else 'hero'
        render(glb, png, view)
        return

    # No arguments: the shipped set, one hero shot each.
    names = ['shop_hardware']
    for n in names:
        p = os.path.join(GLB, n + '.glb')
        if not os.path.exists(p):
            print('SKIP missing', p)
            continue
        render(p, os.path.join(OUT, n + '_hero.png'), 'hero')
        render(p, os.path.join(OUT, n + '_front.png'), 'front')
        render(p, os.path.join(OUT, n + '_roof.png'), 'roof')
        render(p, os.path.join(OUT, n + '_porch.png'), 'porch')
    print('done', OUT)


if __name__ == '__main__':
    main()