import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']
uv_layer = mesh.data.uv_layers.active.data

# Find bone name lookup
vg_names = {vg.index: vg.name for vg in mesh.vertex_groups}

# Let's inspect primary bone assignment for each vertex
vert_part = []
for v in mesh.data.vertices:
    if not v.groups:
        vert_part.append('unknown')
        continue
    best_g = max(v.groups, key=lambda g: g.weight)
    bname = vg_names.get(best_g.group, '').lower()
    
    if 'head' in bname or 'jaw' in bname or 'eye' in bname:
        vert_part.append('head')
    elif 'neck' in bname:
        vert_part.append('neck')
    elif 'arm' in bname or 'hand' in bname or 'finger' in bname or 'shoulder' in bname or 'clavicle' in bname:
        vert_part.append('arm')
    elif 'spine' in bname:
        vert_part.append('spine')
    elif 'hip' in bname or 'pelvis' in bname:
        vert_part.append('pelvis')
    elif 'thigh' in bname or 'upperleg' in bname or ('leg' in bname and 'lower' not in bname):
        vert_part.append('thigh')
    elif 'lowerleg' in bname or 'calf' in bname or 'shin' in bname:
        vert_part.append('calf')
    elif 'foot' in bname or 'toe' in bname or 'ankle' in bname:
        vert_part.append('foot')
    else:
        vert_part.append('other')

# Export each polygon with its dominant anatomical part and vertex coords
with open(r"C:\Users\pc\gta-web\tools\nancy_anatomical_polys.txt", "w") as f:
    for idx, poly in enumerate(mesh.data.polygons):
        parts = [vert_part[v] for v in poly.vertices]
        # majority part
        dom_part = max(set(parts), key=parts.count)
        cz = sum(mesh.data.vertices[v].co.z for v in poly.vertices) / len(poly.vertices)
        cy = sum(mesh.data.vertices[v].co.y for v in poly.vertices) / len(poly.vertices)
        cx = sum(mesh.data.vertices[v].co.x for v in poly.vertices) / len(poly.vertices)
        uvs = [uv_layer[i].uv for i in poly.loop_indices]
        uv_str = " ".join(f"{u.x:.5f},{u.y:.5f}" for u in uvs)
        f.write(f"{idx} {dom_part} {cx:.3f} {cy:.3f} {cz:.3f} {poly.normal.x:.3f} {poly.normal.y:.3f} {poly.normal.z:.3f} {uv_str}\n")

print("Exported nancy_anatomical_polys.txt successfully!")
