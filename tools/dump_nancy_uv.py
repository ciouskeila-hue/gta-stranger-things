import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']
uv_layer = mesh.data.uv_layers.active.data

# Write out UV triangles categorized by body part
with open(r"C:\Users\pc\gta-web\tools\nancy_uv_map.txt", "w") as f:
    for poly in mesh.data.polygons:
        # compute center Z of polygon
        cz = sum(mesh.data.vertices[v].co.z for v in poly.vertices) / len(poly.vertices)
        cx = sum(mesh.data.vertices[v].co.x for v in poly.vertices) / len(poly.vertices)
        part = "other"
        if cz > 1.40:
            part = "head"
        elif cz > 0.88:
            part = "torso"
        elif cz > 0.22:
            part = "legs"
        else:
            part = "shoes"

        loops = [uv_layer[i].uv for i in poly.loop_indices]
        # format: part u0 v0 u1 v1 u2 v2 ...
        uv_str = " ".join(f"{u.x:.4f},{u.y:.4f}" for u in loops)
        f.write(f"{part} {cz:.3f} {cx:.3f} {uv_str}\n")

print("UV map written successfully!")
