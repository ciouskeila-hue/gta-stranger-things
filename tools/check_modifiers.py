import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

arm = bpy.data.objects.get("Nancy_Rig")
body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")
hair = bpy.data.objects.get("Nancy_Hair")

print("BLENDER REST POSITIONS:")
print("Body min/max Z:", min(v.co.z for v in body.data.vertices), max(v.co.z for v in body.data.vertices))
print("Sweater min/max Z:", min(v.co.z for v in sweater.data.vertices), max(v.co.z for v in sweater.data.vertices))
print("Hair min/max Z:", min(v.co.z for v in hair.data.vertices), max(v.co.z for v in hair.data.vertices))

# Check Armature modifier on Sweater vs Body
for obj in [body, sweater, hair]:
    print(f"\n{obj.name} MODIFIERS:")
    for m in obj.modifiers:
        print(f"  {m.name} ({m.type})")
        if m.type == 'ARMATURE':
            print(f"    object={m.object.name if m.object else None}")
