"""
Render a head close-up of a glb model at a given yaw angle (rotate camera
around the head), using Cycles CPU, low samples, small resolution, time-boxed.
Usage: blender --background --python render_head.py -- <glb> <out_png> <yaw_deg> <res_px> [eye_rot_deg]
eye_rot_deg (optional, default 0): rotates eye_l/eye_r pose bones around the
head's up axis, to verify eyeballs track the eye bones in a render.
"""
import bpy, sys, math

argv = sys.argv
idx = argv.index('--') if '--' in argv else len(argv)
args = argv[idx+1:]
glb_path = args[0]
out_png = args[1]
yaw_deg = float(args[2]) if len(args) > 2 else 0.0
res = int(args[3]) if len(args) > 3 else 512
eye_rot_deg = float(args[4]) if len(args) > 4 else 0.0

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb_path)

# find head bone world position (Z-up Blender space) to target camera at
arm_obj = None
for obj in bpy.data.objects:
    if obj.type == 'ARMATURE':
        arm_obj = obj
        break
bones = arm_obj.data.bones
head_bone = bones.get('head')
eye_l_bone = bones.get('eye_l')
eye_r_bone = bones.get('eye_r')
mat_world = arm_obj.matrix_world
head_pos = mat_world @ head_bone.head_local
eye_l_pos = mat_world @ eye_l_bone.head_local
eye_r_pos = mat_world @ eye_r_bone.head_local
mid_eye = (eye_l_pos + eye_r_pos) / 2

import mathutils
# forward dir consistent with add_eyeballs.py calc
right_vec = (eye_l_pos - eye_r_pos).normalized()
head_end_bone = bones.get('head_end')
head_end_pos = mat_world @ head_end_bone.head_local if head_end_bone else None
up_vec = (head_end_pos - head_pos).normalized() if head_end_pos else mathutils.Vector((0,0,1))
forward_vec = right_vec.cross(up_vec).normalized()

dist = 0.35  # 35cm from face - close-up portrait
yaw_rad = math.radians(yaw_deg)
# rotate the forward vector around up_vec (world Z) by yaw to get camera direction offset
rot = mathutils.Matrix.Rotation(yaw_rad, 4, up_vec)
cam_dir = (rot @ forward_vec.to_4d()).to_3d().normalized()
cam_pos = mid_eye + cam_dir * dist + up_vec * 0.0

cam_data = bpy.data.cameras.new('Cam')
cam_obj = bpy.data.objects.new('Cam', cam_data)
bpy.context.collection.objects.link(cam_obj)
cam_obj.location = cam_pos
# point camera at mid_eye
direction = (mid_eye - cam_pos).normalized()
cam_obj.rotation_mode = 'QUATERNION'
cam_obj.rotation_quaternion = direction.to_track_quat('-Z', 'Y')
bpy.context.scene.camera = cam_obj
cam_data.lens = 85  # portrait lens, less distortion

# simple 3-point lighting
sun = bpy.data.lights.new('Sun', 'SUN')
sun.energy = 3.0
sun_obj = bpy.data.objects.new('Sun', sun)
bpy.context.collection.objects.link(sun_obj)
sun_obj.location = mid_eye + up_vec*0.5 + cam_dir*0.3 + right_vec*0.3
sun_obj.rotation_euler = (math.radians(45), 0, math.radians(30))

fill = bpy.data.lights.new('Fill', 'AREA')
fill.energy = 40
fill_obj = bpy.data.objects.new('Fill', fill)
bpy.context.collection.objects.link(fill_obj)
fill_obj.location = mid_eye + cam_dir*0.4 - right_vec*0.3 + up_vec*0.1
fill.size = 0.3

# optional: rotate eye pose bones to verify eyeball tracking in the render
if eye_rot_deg != 0.0:
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')
    rot_rad = math.radians(eye_rot_deg)
    for bname in ('eye_l', 'eye_r'):
        pbone = arm_obj.pose.bones.get(bname)
        if pbone is not None:
            pbone.rotation_mode = 'XYZ'
            # rotate around local X axis (pitch-like, consistent with add_eyeballs rig convention)
            pbone.rotation_euler = (rot_rad, 0.0, 0.0)
    bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode='OBJECT')

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 16
scene.render.resolution_x = res
scene.render.resolution_y = res
scene.render.filepath = out_png
scene.render.image_settings.file_format = 'PNG'

bpy.ops.render.render(write_still=True)
print("DONE_RENDER", out_png)
