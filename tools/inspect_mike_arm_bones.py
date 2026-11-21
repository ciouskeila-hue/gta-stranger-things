import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb")

arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
mesh = next(o for o in bpy.data.objects if o.type == 'MESH' and o.name != 'Icosphere')

print("Loaded Armature:", arm.name)
print("Loaded Mesh:", mesh.name, "verts:", len(mesh.data.vertices))

# We want Mike's arms to hang naturally straight at his sides (GTA protagonist style)
# In the current asset, the arm bones slant forward/inward into the pocket.
# Let's inspect rest bone vectors
for b in arm.data.bones:
    if "arm" in b.name or "hand" in b.name or "shoulder" in b.name:
        print(f"Bone {b.name}: head={b.head_local} tail={b.tail_local}")