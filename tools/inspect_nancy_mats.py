import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']

print("Mesh name:", mesh.name)
print("Materials count:", len(mesh.data.materials))
for mat in mesh.data.materials:
    print("Mat:", mat.name)
    if mat.use_nodes:
        for node in mat.node_tree.nodes:
            if node.type == 'TEX_IMAGE':
                print("  Texture image node:", node.name, "image:", node.image.name if node.image else "None")
                if node.image:
                    print("  Image size:", node.image.size[0], node.image.size[1], "filepath:", node.image.filepath)
