import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb")
mesh = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name != 'Icosphere'][0]
print("Mesh:", mesh.name, "materials:", len(mesh.data.materials))
for mat in mesh.data.materials:
    print("Material:", mat.name)
    if mat.use_nodes:
        for node in mat.node_tree.nodes:
            print("  Node:", node.name, node.type)
            if node.type == 'TEX_IMAGE' and node.image:
                print("    Image:", node.image.name, node.image.size, node.image.filepath)