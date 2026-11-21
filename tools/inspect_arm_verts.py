import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb")
mesh = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name != 'Icosphere'][0]

vg_by_name = {vg.name: vg.index for vg in mesh.vertex_groups}
print("Groups:", list(vg_by_name.keys()))

for name in ["upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "hand_r"]:
    if name not in vg_by_name:
        continue
    gi = vg_by_name[name]
    verts_with_w = []
    for v in mesh.data.vertices:
        for g in v.groups:
            if g.group == gi and g.weight > 0.01:
                verts_with_w.append((v, g.weight))
    if verts_with_w:
        xs = [v[0].co.x for v in verts_with_w]
        ys = [v[0].co.y for v in verts_with_w]
        zs = [v[0].co.z for v in verts_with_w]
        print(f"Group {name}: count={len(verts_with_w)} X=[{min(xs):.3f}, {max(xs):.3f}] Y=[{min(ys):.3f}, {max(ys):.3f}] Z=[{min(zs):.3f}, {max(zs):.3f}]")