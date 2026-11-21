import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

arm = bpy.data.objects.get("Nancy_Rig")
body = bpy.data.objects.get("Nancy_Body")

# Head bone is at Z=0.6968 in Nancy_Rig space.
# But top vertex of body is at Z=1.6668.
# When Godot deforms Nancy_Body, bone head is at 0.6968, but bind pose says:
# bind_pose for bone head is inv(rest_matrix).
# If the rest_matrix was calculated assuming the body was shifted down by 0.8m,
# what are the inverse bind matrices in glTF?
print("Bones vs Vertices mismatch:")
print("If the rig is centered at pelvis ~ 0.05, body head at 1.66 means feet are at 0.0.")
print("Wait! Foot bone is at Z = -0.7486! Pelvis is at Z = +0.056! Head is at Z = +0.6968!")
print("Total rig height: Head(0.70) - Foot(-0.75) = 1.45m! Center is at 0.0!")
print("Body mesh: Feet at 0.00, Head at 1.66m! Center is at 0.83m!")
print("Sweater mesh: bottom at 0.66, top at 1.11m! Wait, where is sweater centered? 0.88m!")
