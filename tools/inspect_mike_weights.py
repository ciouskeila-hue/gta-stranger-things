import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb")

meshes = [o for o in bpy.data.objects if o.type == 'MESH' and o.name != 'Icosphere']
mesh = meshes[0]
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]

vg_map = {vg.index: vg.name for vg in mesh.vertex_groups}

arm_vgs = {'shoulder_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'shoulder_r', 'upperarm_r', 'lowerarm_r', 'hand_r'}

for v in mesh.data.vertices:
    co = v.co
    # Find weights
    for g in v.groups:
        name = vg_map.get(g.group, "")
        if name in arm_vgs:
            # check if this vertex is near torso/pelvis
            # Torso x is between -0.15 and 0.15, z between 0.7 and 1.2
            if abs(co.x) < 0.16 and co.z < 1.05 and g.weight > 0.01:
                print(f"Vertex {v.index} co={co} group={name} weight={g.weight}")
