import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

arm = bpy.data.objects.get("Nancy_Rig")
print("BONE LOCATIONS IN Nancy_Rig:")
for b in arm.data.bones:
    if b.name in ["pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "neck_01", "head", "foot_l"]:
        print(f"  {b.name:12s}: head_local.z = {b.head_local.z:.4f}")
