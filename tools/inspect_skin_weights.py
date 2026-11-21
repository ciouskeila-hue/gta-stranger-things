import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

# Check bone weights of top vertices of sweater vs neck/spine
print("Sweater vertex 0 groups:", [(sweater.vertex_groups[g.group].name, g.weight) for g in sweater.data.vertices[0].groups])
print("Body vertex 0 groups:", [(body.vertex_groups[g.group].name, g.weight) for g in body.data.vertices[0].groups])

# Check where the mesh sits relative to armature origin
print("Body matrix_world:", body.matrix_world)
print("Sweater matrix_world:", sweater.matrix_world)
print("Armature matrix_world:", bpy.data.objects.get("Nancy_Rig").matrix_world)
