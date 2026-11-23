# render_neck.py — textured close-ups of a character's head / neck (Eevee, flat-ish light)
#   blender -b --python tools/blender/render_neck.py -- <in.glb|.blend> <out_prefix>
import bpy, sys, os, math
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
IN, PRE = os.path.abspath(argv[0]), os.path.abspath(argv[1])
if IN.endswith('.blend'): bpy.ops.wm.open_mainfile(filepath=IN)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=IN)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o.parent is None and o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
sc.render.resolution_x = 560; sc.render.resolution_y = 560
sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 88
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.55, 0.58, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.35
sc.view_settings.view_transform = 'Standard'
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 85
for side in (-1, 1):
    L = bpy.data.objects.new('L%d' % side, bpy.data.lights.new('L%d' % side, 'AREA')); L.data.energy = 6; L.data.size = 0.6; sc.collection.objects.link(L)
def J(n):
    b = arm.data.bones.get('mixamorig:' + n) or arm.data.bones.get('mixamorig' + n); return arm.matrix_world @ b.head_local
H, N = J('Head'), J('Neck')
d = (H - N).length
c = (H + N) * 0.5 + Vector((0, 0, d * 0.2))
ht = max(v.z for o in bpy.data.objects if o.type == 'MESH' for v in [o.matrix_world @ Vector(c) for c in o.bound_box]) - min(v.z for o in bpy.data.objects if o.type == 'MESH' for v in [o.matrix_world @ Vector(c) for c in o.bound_box])
R = ht * 0.42
for side in (-1, 1): bpy.data.objects['L%d' % side].data.energy = 6 * (ht / 1.4) ** 2
for nm, ang in (('front', 0), ('side', 90), ('back', 180), ('q', 40), ('under', 0)):
    a = math.radians(ang)
    off = Vector((math.sin(a) * R, -math.cos(a) * R, 0))
    if nm == 'under': off = Vector((0, -R * 0.8, -R * 0.55))
    cam.location = c + off
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    for side in (-1, 1):
        L = bpy.data.objects['L%d' % side]; L.location = c + Vector((side * R * 0.7, -R * 0.6, R * 0.4)) if ang < 120 else c + Vector((side * R * 0.7, R * 0.6, R * 0.4))
        L.rotation_euler = (c - L.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{PRE}_{nm}.jpg'; bpy.ops.render.render(write_still=True)
print('NECK done', [round(x, 4) for x in H], [round(x, 4) for x in N])
