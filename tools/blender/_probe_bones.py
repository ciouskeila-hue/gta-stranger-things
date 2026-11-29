import bpy, sys, os
a = sys.argv[sys.argv.index("--") + 1:]
f = a[0]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f)
arm = next((o for o in bpy.context.scene.objects if o.type == "ARMATURE"), None)
print("FILE", os.path.basename(f))
if arm:
    print("ALL_BONES", sorted(b.name for b in arm.data.bones))
