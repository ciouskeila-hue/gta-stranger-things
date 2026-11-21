import bpy, sys, os, json

path = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)

if path.endswith('.gltf'):
    bpy.ops.import_scene.gltf(filepath=path)
    imgs = []
    for im in bpy.data.images:
        imgs.append({'name': im.name, 'size': list(im.size), 'src': im.source,
                     'packed': bool(im.packed_file), 'file': im.filepath})
    lo = [1e9, 1e9, 1e9]; hi = [-1e9, -1e9, -1e9]
    mats = []
    for m in bpy.data.materials:
        blend = None
        try:
            blend = m.blend_method
        except Exception:
            pass
        tex = []
        if m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == 'TEX_IMAGE' and n.image:
                    tex.append(n.image.name)
        mats.append({'name': m.name, 'blend': blend, 'tex': tex})
    meshes = []
    for ob in bpy.data.objects:
        if ob.type != 'MESH':
            continue
        me = ob.data
        me.calc_loop_triangles()
        bbox_min = [min(v.co[i] for v in me.vertices) for i in range(3)]
        bbox_max = [max(v.co[i] for v in me.vertices) for i in range(3)]
        for i in range(3):
            lo[i] = min(lo[i], bbox_min[i]); hi[i] = max(hi[i], bbox_max[i])
        meshes.append({
            'name': ob.name,
            'verts': len(me.vertices),
            'polys': len(me.polygons),
            'tris': len(me.loop_triangles),
            'materials': [m.name for m in me.materials],
            'uv': [u.name for u in me.uv_layers],
            'bbox': [bbox_min, bbox_max],
        })
    print('RESULT ' + json.dumps({
        'file': os.path.basename(path),
        'objects': len(bpy.data.objects),
        'meshes': meshes,
        'bounds': [lo, hi],
        'size': [hi[i] - lo[i] for i in range(3)],
        'materials': mats,
        'images': imgs,
    }))
