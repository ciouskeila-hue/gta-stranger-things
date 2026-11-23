# ph_convert.py — Poly Haven glTF → 游戏用 GLB：按预算减面、缩贴图，导出到 web/assets/props/
#   blender -b --factory-startup --python tools/blender/ph_convert.py -- <src_root> <out_dir> <spec.json>
#   spec.json: { "<id>": { "tris": 6000, "tex": 1024 }, ... }
import bpy, bmesh, json, os, sys, time
argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = os.path.abspath(argv[0]), os.path.abspath(argv[1])
SPEC = json.load(open(argv[2], encoding='utf-8-sig'))
os.makedirs(OUT, exist_ok=True)
manifest = {}
mpath = os.path.join(OUT, 'manifest.json')
if os.path.exists(mpath): manifest = json.load(open(mpath, encoding='utf-8-sig'))

def tri_count():
    n = 0
    for o in bpy.data.objects:
        if o.type == 'MESH':
            n += sum(len(p.vertices) - 2 for p in o.data.polygons)
    return n

for pid, sp in SPEC.items():
    t0 = time.time()
    d = os.path.join(SRC, pid)
    g = [f for f in os.listdir(d) if f.endswith('.gltf')] if os.path.isdir(d) else []
    if not g: print('CONV skip (no gltf)', pid); continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(d, g[0]))
    tris0 = tri_count()
    budget = sp.get('tris', 6000)
    if tris0 > budget:
        ratio = max(0.02, budget / tris0)
        for o in list(bpy.data.objects):
            if o.type != 'MESH': continue
            m = o.modifiers.new('dec', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = ratio; m.use_collapse_triangulate = True
            bpy.context.view_layer.objects.active = o
            for s in bpy.context.selected_objects: s.select_set(False)
            o.select_set(True)
            bpy.ops.object.modifier_apply(modifier=m.name)
    tris1 = tri_count()
    mx = sp.get('tex', 1024)
    for im in bpy.data.images:
        if im.size[0] > mx or im.size[1] > mx:
            k = mx / max(im.size[0], im.size[1])
            im.scale(max(4, int(im.size[0] * k)), max(4, int(im.size[1] * k)))
    # bounding box (world, metres; glTF is y-up → blender z-up)
    xs, ys, zs = [], [], []
    for o in bpy.data.objects:
        if o.type != 'MESH': continue
        for c in o.bound_box:
            w = o.matrix_world @ __import__('mathutils').Vector(c); xs.append(w.x); ys.append(w.y); zs.append(w.z)
    dims = [round(max(xs) - min(xs), 3), round(max(zs) - min(zs), 3), round(max(ys) - min(ys), 3)] if xs else [0, 0, 0]
    out = os.path.join(OUT, pid + '.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=86, export_apply=True, export_yup=True, export_animations=False, export_cameras=False, export_lights=False)
    sz = os.path.getsize(out)
    manifest[pid] = {'tris': tris1, 'trisSrc': tris0, 'tex': mx, 'dims': dims, 'kb': round(sz / 1024), 'source': 'polyhaven.com/a/' + pid, 'license': 'CC0'}
    print('CONV', pid, tris0, '->', tris1, 'tex', mx, 'dims', dims, 'kb', round(sz / 1024), round(time.time() - t0, 1), 's')
    json.dump(manifest, open(mpath, 'w', encoding='utf-8'), indent=1)
print('CONV done', len(manifest))
