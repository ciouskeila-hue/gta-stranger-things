import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

arm = bpy.data.objects.get("Nancy_Rig")
body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

# Head bone in rest:
head = arm.data.bones.get("head")
foot = arm.data.bones.get("foot_l")
print("Bones: head=", head.head_local.z, "foot=", foot.head_local.z)
print("Sweater: min_z=", min(v.co.z for v in sweater.data.vertices), "max_z=", max(v.co.z for v in sweater.data.vertices))
print("Body: min_z=", min(v.co.z for v in body.data.vertices), "max_z=", max(v.co.z for v in body.data.vertices))

# Check vertex weights for sweater
# Does sweater have weights tied to bone positions?
# Notice sweater min_z is 0.66, max_z is 1.11.
# Where is spine_03 bone? head is at 0.277, tail is at 0.527!
# Neck bone: head is at 0.596!
# Head bone: head is at 0.697!
# But sweater top is at 1.11!
# 1.11 - 0.596 = 0.514!
# If sweater was created with feet on ground (scale 0.1, feet_on_ground=True),
# why are the bones between -0.75 and +0.70 (length 1.45, centered at 0)?
