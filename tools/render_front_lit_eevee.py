import bpy, os

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

# Setup front studio camera directly targeting the head & torso
cam_data = bpy.data.cameras.new("FrontCam")
cam_obj = bpy.data.objects.new("FrontCam", cam_data)
bpy.context.scene.collection.objects.link(cam_obj)
bpy.context.scene.camera = cam_obj
cam_obj.location = (0.0, -1.5, 1.05)
cam_obj.rotation_euler = (1.5708, 0.0, 0.0)

# Studio 3-point lights
key_light = bpy.data.lights.new(name="KeyLight", type='POINT')
key_obj = bpy.data.objects.new(name="KeyLight", object_data=key_light)
bpy.context.scene.collection.objects.link(key_obj)
key_obj.location = (1.0, -1.2, 1.5)
key_light.energy = 80.0

fill_light = bpy.data.lights.new(name="FillLight", type='POINT')
fill_obj = bpy.data.objects.new(name="FillLight", object_data=fill_light)
bpy.context.scene.collection.objects.link(fill_obj)
fill_obj.location = (-1.0, -1.0, 1.2)
fill_light.energy = 40.0

# Assign nice warm PBR material to Nancy_Body
body = bpy.data.objects.get("Nancy_Body")
if body:
    mat = bpy.data.materials.new("Body_Skin")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs['Base Color'].default_value = (0.95, 0.82, 0.74, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.55
    body.data.materials.clear()
    body.data.materials.append(mat)

# USE EEVEE (FAST, < 3 seconds!)
bpy.context.scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else 'BLENDER_EEVEE'
bpy.context.scene.render.resolution_x = 1024
bpy.context.scene.render.resolution_y = 1024
out_path = r"C:\Users\pc\Desktop\GTA_Overhaul_Verification_Screenshots\Nancy_Blender_Lit_Front.png"
bpy.context.scene.render.filepath = out_path
bpy.ops.render.render(write_still=True)
print("Rendered front lit shot to:", out_path)