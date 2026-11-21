import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']
mat = mesh.data.materials[0]
img_node = [n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE'][0]
img = img_node.image
img.filepath_raw = r"C:\Users\pc\gta-web\tools\carla_orig_extracted.png"
img.file_format = 'PNG'
img.save()
print("Saved carla_orig_extracted.png, size:", img.size[0], img.size[1])
