import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

arm = bpy.data.objects.get("Nancy_Rig")
print("BONE HEAD Y AND Z:")
for b in arm.data.bones:
    if b.name in ["Root", "pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head"]:
        print(f"  {b.name}: head={b.head_local}")

body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

# In glTF, coordinates are Y-up. Let's see vertex positions:
print("Sweater min/max Z:", min(v.co.z for v in sweater.data.vertices), max(v.co.z for v in sweater.data.vertices))
print("Body min/max Z:", min(v.co.z for v in body.data.vertices), max(v.co.z for v in body.data.vertices))
print("Sweater min/max Y:", min(v.co.y for v in sweater.data.vertices), max(v.co.y for v in sweater.data.vertices))
print("Body min/max Y:", min(v.co.y for v in body.data.vertices), max(v.co.y for v in body.data.vertices))
