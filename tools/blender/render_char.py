# render_char.py — quick workbench renders of a character GLB: T-pose armpit close-ups + arms raised
#   blender -b --factory-startup --python tools/blender/render_char.py -- <in.glb> <out_prefix>
import bpy, sys, os, math
from mathutils import Vector, Euler, Quaternion
argv = sys.argv[sys.argv.index('--') + 1:]
IN, PRE = os.path.abspath(argv[0]), os.path.abspath(argv[1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=IN)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o.parent != arm: bpy.data.objects.remove(o)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
sc.display.shading.show_cavity = True; sc.display.shading.show_backface_culling = False
sc.render.resolution_x = 640; sc.render.resolution_y = 640; sc.render.film_transparent = False
sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 85
world = bpy.data.worlds.new('w'); sc.world = world; world.color = (0.18, 0.18, 0.2)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 50
def J(n): b = arm.data.bones.get('mixamorig:' + n); return arm.matrix_world @ b.head_local
def shoot(name, pos, look):
    cam.location = Vector(pos); d = Vector(look) - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{PRE}_{name}.jpg'; bpy.ops.render.render(write_still=True)
L = J('LeftArm'); R = J('RightArm'); hp = J('Hips')
shoot('tpose_front', (L.x * 0.6, -0.75, L.z - 0.08), (L.x * 0.9, 0, L.z - 0.1))
shoot('tpose_below', (L.x * 0.9, -0.35, L.z - 0.45), (L.x * 0.9, 0, L.z - 0.05))
shoot('tpose_back', (L.x * 0.6, 0.75, L.z - 0.08), (L.x * 0.9, 0, L.z - 0.1))
# pose: both arms down 70° (towards the body) and the left forward 40°
pb = arm.pose.bones
for side, s in (('Left', 1), ('Right', -1)):
    b = pb['mixamorig:' + side + 'Arm']; b.rotation_mode = 'XYZ'
for side, s in (('Left', 1), ('Right', -1)):
    b = pb['mixamorig:' + side + 'Arm']
    # rotate in armature space about the forward axis (world -Y) — bone-local axes differ, so use a world-space rotation
    q_world = Quaternion((0, 1, 0), s * math.radians(65))
    m = arm.matrix_world.inverted().to_3x3()
    bone_mat = (arm.matrix_world.to_3x3() @ b.bone.matrix_local.to_3x3())
    q_local = (bone_mat.inverted() @ q_world.to_matrix() @ bone_mat).to_quaternion()
    b.rotation_mode = 'QUATERNION'; b.rotation_quaternion = q_local
bpy.context.view_layer.update()
shoot('down_front', (0, -1.6, hp.z + 0.2), (0, 0, hp.z + 0.2))
shoot('down_side', (1.4, -0.6, L.z - 0.1), (0.1, 0, L.z - 0.15))
for side, s in (('Left', 1), ('Right', -1)):
    b = pb['mixamorig:' + side + 'Arm']
    q_world = Quaternion((0, 1, 0), -s * math.radians(70))
    bone_mat = (arm.matrix_world.to_3x3() @ b.bone.matrix_local.to_3x3())
    b.rotation_quaternion = (bone_mat.inverted() @ q_world.to_matrix() @ bone_mat).to_quaternion()
bpy.context.view_layer.update()
shoot('up_front', (0, -1.7, L.z + 0.1), (0, 0, L.z + 0.1))
shoot('up_side', (1.2, -0.9, L.z - 0.05), (0.15, 0, L.z - 0.05))
print('RENDER done')
