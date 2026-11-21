import bpy, os

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

eyes = bpy.data.objects.get("Nancy_Eyes")
print("=== NANCY_EYES MESH & MATERIAL ===")
if eyes:
    print(f"Location: {tuple(round(v, 4) for v in eyes.location)}")
    print(f"Parent: {eyes.parent.name if eyes.parent else None}")
    print(f"Materials ({len(eyes.data.materials)}): {[m.name for m in eyes.data.materials if m]}")
    for m in eyes.data.materials:
        if m and m.use_nodes:
            for n in m.node_tree.nodes:
                print(f"  Node: {n.name} ({n.type})")
                if n.type == 'TEX_IMAGE' and n.image:
                    print(f"    Image: {n.image.name}, size: {n.image.size[:]}")
                if n.type == 'BSDF_PRINCIPLED':
                    print(f"    Base Color: {n.inputs['Base Color'].default_value[:]}")
                    if n.inputs['Base Color'].is_linked:
                        print(f"    Base Color LINKED to: {n.inputs['Base Color'].links[0].from_node.name}")
else:
    print("NO Nancy_Eyes FOUND!")