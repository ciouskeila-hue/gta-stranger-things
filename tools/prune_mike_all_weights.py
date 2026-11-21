import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\mike_clean_weights.glb")

meshes = [o for o in bpy.data.objects if o.type == 'MESH' and o.name != 'Icosphere']
mesh = meshes[0]
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]

vg_map = {vg.index: vg.name for vg in mesh.vertex_groups}
vg_by_name = {vg.name: vg for vg in mesh.vertex_groups}

# In Blender space: Z is UP, Y is forward/back, X is left/right.
# Mike height is ~1.45m.
# Pelvis / Trousers: Z < 0.88
# Torso / Spine: Z 0.88 .. 1.25, abs(X) < 0.16
cleaned = 0
for v in mesh.data.vertices:
    co = v.co
    # Vertices belonging to trousers/legs: Z < 0.88
    # Should NEVER have shoulder, upperarm, lowerarm, hand weights!
    if co.z < 0.88:
        for g in list(v.groups):
            name = vg_map.get(g.group, "")
            if 'arm' in name or 'hand' in name or 'shoulder' in name:
                w = g.weight
                vg_by_name[name].remove([v.index])
                target_vg = 'upperleg_l' if co.x > 0 else 'upperleg_r'
                if co.z > 0.70:
                    target_vg = 'hip'
                vg_by_name[target_vg].add([v.index], w, 'ADD')
                cleaned += 1
    # Vertices on torso center: abs(X) < 0.14 and Z < 1.15
    elif abs(co.x) < 0.14 and co.z < 1.15:
        for g in list(v.groups):
            name = vg_map.get(g.group, "")
            if 'hand' in name or 'lowerarm' in name:
                w = g.weight
                vg_by_name[name].remove([v.index])
                target_vg = 'spine_01' if co.z < 1.05 else 'spine_02'
                vg_by_name[target_vg].add([v.index], w, 'ADD')
                cleaned += 1

print(f"Total arm weights pruned from torso & legs: {cleaned}")

# Re-normalize
for v in mesh.data.vertices:
    total = sum(g.weight for g in v.groups)
    if total > 0.0001:
        for g in v.groups:
            name = vg_map.get(g.group, "")
            vg_by_name[name].add([v.index], g.weight / total, 'REPLACE')

bpy.ops.export_scene.gltf(
    filepath=r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb",
    export_format='GLB',
    use_selection=False
)
print("Saved clean mike_fixed.glb!")
