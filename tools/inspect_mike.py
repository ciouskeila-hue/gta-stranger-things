import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb")

arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
meshes = [o for o in bpy.data.objects if o.type == 'MESH']

print("Armature bones:", [b.name for b in arm.data.bones])
for m in meshes:
    print("Mesh:", m.name, "vertex count:", len(m.data.vertices), "vertex groups:", [vg.name for vg in m.vertex_groups])
    for b in arm.data.bones:
        print(f"  Bone {b.name} head={b.head_local} tail={b.tail_local}")
