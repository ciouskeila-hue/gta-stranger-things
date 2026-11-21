import bpy, os
addon_utils_path = "bl_ext.user_default.mpfb"
import addon_utils
addon_utils.enable(addon_utils_path)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

body = bpy.data.objects.get("Nancy_Body")
print("=== NANCY_BODY MATERIALS ===")
if body:
    for i, m in enumerate(body.data.materials):
        print(f"Slot {i}: {m.name if m else 'None'}")
        if m and m.use_nodes:
            for n in m.node_tree.nodes:
                print(f"  Node: {n.name} ({n.type})")
                if n.type == 'TEX_IMAGE' and n.image:
                    print(f"    Image: {n.image.name}, filepath: {n.image.filepath}")