import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

arm = bpy.data.objects.get("Nancy_Rig")
body = bpy.data.objects.get("Nancy_Body")

# Head bone local head in Blender:
head_bone = arm.data.bones.get("head")
print("Head bone head_local:", head_bone.head_local)

# Find top vertices of body in Blender:
top_verts = sorted(body.data.vertices, key=lambda v: v.co.z, reverse=True)[:5]
for tv in top_verts:
    print("Body top vert: co=", tv.co, "groups=", [(body.vertex_groups[g.group].name, g.weight) for g in tv.groups])

# Find neck vertices of body:
neck_verts = [v for v in body.data.vertices if abs(v.co.z - 1.2) < 0.05][:5]
for nv in neck_verts:
    print("Body vert near Z=1.2: co=", nv.co, "groups=", [(body.vertex_groups[g.group].name, g.weight) for g in nv.groups])
