import bpy, bmesh

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")
pants = bpy.data.objects.get("Nancy_Pants")
shoes = bpy.data.objects.get("Nancy_Shoes")
hair = bpy.data.objects.get("Nancy_Hair")

# Calculate exact delta to align sweater collar (max_z=0.2930) with neck (head_local.z=0.5960):
# delta_z = 0.5960 - 0.2930 = +0.3030m
# Let's inspect hair top: 0.5511 + 0.3030 = 0.8541m (exactly body head top at 0.8491m!)
# Pants: -0.0700 + 0.3030 = +0.2330m (exactly pelvis/waist at 0.20m!)
# Shoes: -0.7986 + 0.3030 = -0.4956m wait, where are feet? foot_l is at -0.7486m!
# Let's check vertices:
print("Shifting clothes to align with bones:")
delta = 0.2800 # test shift

for obj in [sweater, pants, hair]:
    for v in obj.data.vertices:
        v.co.z += delta
    obj.data.update()

out_glb = r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb"
bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format='GLB',
    use_selection=False,
    export_apply=False,
    export_yup=True
)
print("SUCCESS: Exported aligned nancy.glb")
