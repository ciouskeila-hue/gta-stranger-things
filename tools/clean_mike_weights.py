import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb")

meshes = [o for o in bpy.data.objects if o.type == 'MESH' and o.name != 'Icosphere']
mesh = meshes[0]
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]

vg_map = {vg.index: vg.name for vg in mesh.vertex_groups}
vg_by_name = {vg.name: vg for vg in mesh.vertex_groups}

cleaned = 0
for v in mesh.data.vertices:
    co = v.co
    is_lower_body = co.z < 0.82
    is_inner_torso = (abs(co.x) < 0.16 and co.z < 0.95)

    if is_lower_body or is_inner_torso:
        for g in list(v.groups):
            name = vg_map.get(g.group, "")
            if name in ('hand_l', 'hand_r', 'lowerarm_l', 'lowerarm_r'):
                w = g.weight
                vg_by_name[name].remove([v.index])
                target_vg = 'hip'
                if co.z < 0.82:
                    target_vg = 'upperleg_l' if co.x > 0 else 'upperleg_r'
                vg_by_name[target_vg].add([v.index], w, 'ADD')
                cleaned += 1

print(f"Cleaned {cleaned} stray arm weights on lower body!")

# Normalise weights per vertex
for v in mesh.data.vertices:
    total = sum(g.weight for g in v.groups)
    if total > 0.0001:
        for g in v.groups:
            name = vg_map.get(g.group, "")
            vg_by_name[name].add([v.index], g.weight / total, 'REPLACE')

bpy.ops.export_scene.gltf(
    filepath=r"C:\Users\pc\gta-web\godot\assets\people\mike_clean_weights.glb",
    export_format='GLB',
    use_selection=False
)
print("Exported mike_clean_weights.glb successfully!")
