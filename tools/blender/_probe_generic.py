import bpy, sys, os
a = sys.argv[sys.argv.index("--") + 1:]
f = a[0]
bpy.ops.wm.read_factory_settings(use_empty=True)
try:
    bpy.ops.import_scene.gltf(filepath=f)
except Exception as e:
    print("IMPORT_ERROR", e); sys.exit(0)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
arms = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
print("FILE", os.path.basename(f))
print("MESH_COUNT", len(meshes), "ARM_COUNT", len(arms))
for o in meshes:
    sk = o.data.shape_keys
    names = [k.name for k in sk.key_blocks] if sk else []
    mats = [m.name for m in o.data.materials if m]
    print(" MESH", o.name, "mats=", mats, "shapekeys=", names)
for arm in arms:
    bnames = [b.name for b in arm.data.bones]
    eyeish = [n for n in bnames if "eye" in n.lower()]
    print(" ARM", arm.name, "nbones=", len(bnames), "eyebones=", eyeish)
