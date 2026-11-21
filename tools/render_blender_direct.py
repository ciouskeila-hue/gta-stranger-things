import bpy, os

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

# Setup camera & lighting to render Nancy directly in Blender Cycles/EEVEE
cam_data = bpy.data.cameras.new("RenderCam")
cam_obj = bpy.data.objects.new("RenderCam", cam_data)
bpy.context.scene.collection.objects.link(cam_obj)
bpy.context.scene.camera = cam_obj
cam_obj.location = (0.0, -2.2, 1.35)
cam_obj.rotation_euler = (1.5708, 0.0, 0.0)

# Light
light_data = bpy.data.lights.new(name="Sun", type='SUN')
light_obj = bpy.data.objects.new(name="Sun", object_data=light_data)
bpy.context.scene.collection.objects.link(light_obj)
light_obj.location = (2, -2, 4)
light_data.energy = 3.0

bpy.context.scene.render.resolution_x = 1024
bpy.context.scene.render.resolution_y = 1024
bpy.context.scene.render.filepath = r"C:\Users\pc\Desktop\GTA_Overhaul_Verification_Screenshots\Nancy_Blender_Direct.png"
bpy.ops.render.render(write_still=True)
print("Rendered direct blender shot to Desktop!")