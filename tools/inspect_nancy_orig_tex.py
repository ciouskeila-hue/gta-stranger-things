import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']

print("Mesh name:", mesh.name)
print("Mesh data materials:", [m.name for m in mesh.data.materials])
print("Mesh data vertices count:", len(mesh.data.vertices))

# Export an OBJ or inspect texture assignment
# Let's inspect material node tree
mat = mesh.data.materials[0]
for node in mat.node_tree.nodes:
    print("Node:", node.name, node.type)
    if node.type == 'TEX_IMAGE' and node.image:
        print("  Image:", node.image.name, node.image.filepath)
