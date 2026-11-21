import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

arm = bpy.data.objects.get("Nancy_Rig")
print("BONE HEADS IN EXPORTED GLB:")
for b in arm.data.bones:
    if b.name in ["Root", "pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head", "foot_l"]:
        print(f"  {b.name}: head_local={b.head_local}")
