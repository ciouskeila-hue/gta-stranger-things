import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

b_zs = [v.co.z for v in body.data.vertices]
s_zs = [v.co.z for v in sweater.data.vertices]

print(f"Body Z range: min={min(b_zs):.4f}, max={max(b_zs):.4f}, span={max(b_zs)-min(b_zs):.4f}")
print(f"Sweater Z range: min={min(s_zs):.4f}, max={max(s_zs):.4f}, span={max(s_zs)-min(s_zs):.4f}")

# Where are the shoulders of the body?
# Let's find body vertices near the neck/shoulder
shoulder_zs = [v.co.z for v in body.data.vertices if abs(v.co.x) > 0.1 and abs(v.co.x) < 0.2 and v.co.z > 0.3]
print(f"Body shoulder Z range: {min(shoulder_zs):.4f} to {max(shoulder_zs):.4f}")
print(f"Sweater collar top Z: {max(s_zs):.4f}")
print(f"Sweater bottom hem Z: {min(s_zs):.4f}")
print(f"Delta to align sweater collar with body neck: {max(shoulder_zs) - max(s_zs):.4f}")
