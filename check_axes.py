import bpy, sys, os
argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
src = os.path.abspath(args[0])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src)
for o in bpy.context.scene.objects:
    if o.type != "MESH":
        continue
    ws = [o.matrix_world @ v.co for v in o.data.vertices]
    print(o.name, "rot", [round(a, 3) for a in o.rotation_euler],
          "scale", [round(a, 3) for a in o.scale])
    for i, k in enumerate("xyz"):
        print("  world", k, round(min(w[i] for w in ws), 3), "..", round(max(w[i] for w in ws), 3))
    for i, k in enumerate("xyz"):
        cs = [v.co[i] for v in o.data.vertices]
        print("  local", k, round(min(cs), 3), "..", round(max(cs), 3))