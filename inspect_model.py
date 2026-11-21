"""Inspect a downloaded mesh in Blender: bounds, size, materials, rig, images.

Run headless:
  blender.exe -b --python inspect_model.py -- <model.fbx|.glb> [out.json]
"""
import bpy, sys, os, json

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
src = os.path.abspath(args[0])
out = os.path.abspath(args[1]) if len(args) > 1 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
ext = os.path.splitext(src)[1].lower()
if ext == ".fbx":
    bpy.ops.import_scene.fbx(filepath=src)
elif ext in (".glb", ".gltf"):
    bpy.ops.import_scene.gltf(filepath=src)
else:
    raise SystemExit("unsupported " + ext)

info = {"file": src, "objects": [], "images": [], "armatures": []}
for ob in bpy.context.scene.objects:
    d = {"name": ob.name, "type": ob.type,
         "loc": [round(v, 4) for v in ob.location],
         "scale": [round(v, 4) for v in ob.scale]}
    if ob.type == "MESH":
        me = ob.data
        d["verts"] = len(me.vertices)
        d["polys"] = len(me.polygons)
        d["tris"] = sum(len(p.vertices) - 2 for p in me.polygons)
        d["materials"] = [m.name if m else None for m in me.materials]
        d["groups"] = [g.name for g in ob.vertex_groups]
        d["uv"] = [u.name for u in me.uv_layers]
        # world-space bounds
        ws = [ob.matrix_world @ v.co for v in me.vertices]
        if ws:
            for i, k in enumerate("xyz"):
                d["min_" + k] = round(min(w[i] for w in ws), 4)
                d["max_" + k] = round(max(w[i] for w in ws), 4)
    if ob.type == "ARMATURE":
        info["armatures"].append({"name": ob.name,
                                  "bones": [b.name for b in ob.data.bones]})
    info["objects"].append(d)
for im in bpy.data.images:
    info["images"].append({"name": im.name, "size": list(im.size),
                           "filepath": im.filepath, "packed": bool(im.packed_file)})

txt = json.dumps(info, indent=1)
print(txt)
if out:
    open(out, "w", encoding="utf-8").write(txt)