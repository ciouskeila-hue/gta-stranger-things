import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

b_vg_names = [g.name for g in body.vertex_groups]
s_vg_names = [g.name for g in sweater.vertex_groups]

print("Body vertex groups:", len(b_vg_names))
print("Sweater vertex groups:", len(s_vg_names))

# Print weights of vertex 0 of sweater
for g in sweater.data.vertices[0].groups:
    print("  Sweater v0 influence:", s_vg_names[g.group], "=", g.weight)

# Print weights of vertex 0 of body
for g in body.data.vertices[0].groups:
    print("  Body v0 influence:", b_vg_names[g.group], "=", g.weight)
