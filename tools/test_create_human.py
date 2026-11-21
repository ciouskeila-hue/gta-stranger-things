import bpy, addon_utils
addon_utils.enable("bl_ext.user_default.mpfb")

bpy.ops.wm.read_factory_settings(use_empty=True)

# Test create_human
print("Calling bpy.ops.mpfb.create_human()...")
res = bpy.ops.mpfb.create_human()
print("create_human result:", res)

for obj in bpy.context.scene.objects:
    print(f"Created: {obj.name}, type={obj.type}, verts={len(obj.data.vertices) if obj.type == 'MESH' else 'N/A'}")