# tools/blender/eye_holes.py — 在头部网格上找眼洞（连成环的边界边），和眼球位置对比
#   blender -b --factory-startup --python tools/blender/eye_holes.py -- model.glb
import bpy, bmesh, sys, mathutils as M
argv = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.import_scene.gltf(filepath=argv[0])
sc = bpy.context.scene
balls = [o for o in sc.objects if o.type == 'MESH' and 'eyeball' in o.name.lower()]
heads = [o for o in sc.objects if o.type == 'MESH' and o not in balls and not any(k in o.name.lower() for k in ('socket', 'mouth', 'teeth'))]
for h in heads:
    bm = bmesh.new(); bm.from_mesh(h.data); mw = h.matrix_world
    bedges = [e for e in bm.edges if e.is_boundary]
    # 边界边按连通分组 = 一个个洞
    adj = {}
    for e in bedges:
        a, b = e.verts[0].index, e.verts[1].index
        adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
    seen = set(); loops = []
    for s in adj:
        if s in seen: continue
        st = [s]; comp = []
        while st:
            v = st.pop()
            if v in seen: continue
            seen.add(v); comp.append(v); st += adj[v]
        loops.append(comp)
    bm.verts.ensure_lookup_table()
    for b in balls:
        vs = [b.matrix_world @ v.co for v in b.data.vertices]; c = sum(vs, M.Vector()) / len(vs)
        best = None
        for comp in loops:
            P = [mw @ bm.verts[i].co for i in comp]; hc = sum(P, M.Vector()) / len(P)
            d = M.Vector((hc.x - c.x, hc.z - c.z)).length
            if best is None or d < best[0]: best = (d, comp, P, hc)
        if best is None: continue
        d, comp, P, hc = best
        mn = [min(p[i] for p in P) for i in range(3)]; mx = [max(p[i] for p in P) for i in range(3)]
        print('BALL', b.name, 'c', tuple(round(x, 4) for x in c), '| HOLE', len(P), 'c', tuple(round(x, 4) for x in hc), 'dxz', round(d, 4),
              'w', round(mx[0] - mn[0], 4), 'h', round(mx[2] - mn[2], 4), 'y', round(mn[1], 4), round(mx[1], 4), '| ball-front-y', round(c.y - 0.0125, 4))
    bm.free()
