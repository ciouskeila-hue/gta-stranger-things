"""Render the ORIGINAL tree mesh (a single lower-poly variant, no decimation)
so we can see what the source actually looks like before judging the LOD."""
import bpy, sys, math, os
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
src, dst = argv[0], argv[1]
variant = int(argv[2]) if len(argv) > 2 else 2   # 0=a 1=b 2=c

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = sorted([o for o in bpy.data.objects if o.type == 'MESH'], key=lambda o: o.name)
keep = meshes[min(variant, len(meshes) - 1)]
for o in meshes:
    if o is not keep:
        bpy.data.objects.remove(o, do_unlink=True)
print('USING', keep.name, 'tris', len(keep.data.polygons))

lo = Vector((1e9, 1e9, 1e9)); hi = Vector((-1e9, -1e9, -1e9))
for c in keep.bound_box:
    w = keep.matrix_world @ Vector(c)
    lo = Vector((min(lo[i], w[i]) for i in range(3)))
    hi = Vector((max(hi[i], w[i]) for i in range(3)))
center = (lo + hi) / 2
size = max((hi - lo)[i] for i in range(3))
print('BOUNDS', [round(v, 2) for v in lo], [round(v, 2) for v in hi])

scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE_NEXT'
scene.render.resolution_x = 640
scene.render.resolution_y = 900
scene.world = bpy.data.worlds.new('W')
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes['Background']
bg.inputs[0].default_value = (0.55, 0.68, 0.8, 1)
bg.inputs[1].default_value = 1.2

cam_data = bpy.data.cameras.new('C')
cam = bpy.data.objects.new('C', cam_data)
scene.collection.objects.link(cam)
d = size * 1.4
cam.location = center + Vector((d * 0.7, -d * 1.0, size * 0.1))
target = Vector((center.x, center.y, lo.z + size * 0.45))
cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam

sun = bpy.data.lights.new('S', 'SUN')
sun.energy = 3.0
so = bpy.data.objects.new('S', sun)
so.rotation_euler = (math.radians(52), 0, math.radians(35))
scene.collection.objects.link(so)

os.makedirs(os.path.dirname(dst), exist_ok=True)
scene.render.filepath = dst
bpy.ops.render.render(write_still=True)
print('WROTE', dst)