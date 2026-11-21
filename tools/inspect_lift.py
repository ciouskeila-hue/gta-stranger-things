import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

# Check shoulder and elbow positions of body vs sweater
print("Body X extents (arms):", min(v.co.x for v in body.data.vertices), max(v.co.x for v in body.data.vertices))
print("Sweater X extents (arms):", min(v.co.x for v in sweater.data.vertices), max(v.co.x for v in sweater.data.vertices))
print("Sweater Z extents:", min(v.co.z for v in sweater.data.vertices), max(v.co.z for v in sweater.data.vertices))

# To lift the sweater up to the shoulders:
# Notice in check_unskinned_fresh.png, the sweater sleeves are under the armpits.
# To put the collar around the neck, we need to raise sweater further up.
# Let's measure: body neck is at Z=0.58. Currently sweater collar top is at max_z:
print("Current sweater max Z:", max(v.co.z for v in sweater.data.vertices))
print("Body neck Z:", 0.58)
print("Additional lift needed:", 0.58 - max(v.co.z for v in sweater.data.vertices))
