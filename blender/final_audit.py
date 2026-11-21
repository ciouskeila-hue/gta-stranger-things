"""final_audit.py - print the complete delivery table for the five buildings."""
import bpy
import os

GLB = r"C:\Users\pc\gta-web\godot\assets\buildings"
NAMES = ['shop_main_street', 'shop_corner_diner', 'shop_grocery',
         'shop_arcade', 'public_police_station']
SPEC = {
    'shop_main_street': (16.0, 9.0),
    'shop_corner_diner': (14.0, 11.0),
    'shop_grocery': (18.0, 14.0),
    'shop_arcade': (12.0, 6.0),
    'public_police_station': (14.0, 12.0),
}

for n in NAMES:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(GLB, n + '.glb'))
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    ob = obs[0]
    me = ob.data
    me.calc_loop_triangles()
    mn = [1e9] * 3
    mx = [-1e9] * 3
    for v in me.vertices:
        for i in range(3):
            mn[i] = min(mn[i], v.co[i])
            mx[i] = max(mx[i], v.co[i])
    sx, sy = SPEC[n]
    ok_sx = abs((mx[0] - mn[0]) - sx) < 0.02
    ok_sy = abs((mx[1] - mn[1]) - sy) < 0.02
    ok_ctr = abs(mn[0] + mx[0]) < 0.02 and abs(mn[1] + mx[1]) < 0.02
    ok_base = abs(mn[2]) < 0.005
    tris = len(me.loop_triangles)
    ok_tri = 2000 <= tris <= 9000
    size = os.path.getsize(os.path.join(GLB, n + '.glb'))
    tex = [m.name for m in me.materials
           if m and m.use_nodes
           and any(nd.type == 'TEX_IMAGE' and nd.image for nd in m.node_tree.nodes)]
    print('=' * 78)
    print(n)
    print('  objects=%d  verts=%d  tris=%d  slots=%d  bytes=%d'
          % (len(obs), len(me.vertices), tris, len(me.materials), size))
    print('  bbox  x %.3f..%.3f  y %.3f..%.3f  z %.3f..%.3f'
          % (mn[0], mx[0], mn[1], mx[1], mn[2], mx[2]))
    print('  footprint %.3f x %.3f  (spec %.1f x %.1f)  %s'
          % (mx[0] - mn[0], mx[1] - mn[1], sx, sy,
             'OK' if ok_sx and ok_sy else 'MISMATCH'))
    print('  centred=%s  base_z0=%s  tris_in_budget=%s'
          % (ok_ctr, ok_base, ok_tri))
    print('  materials:', ', '.join(m.name for m in me.materials))
    print('  textured :', ', '.join(tex) if tex else '(none)')
    # -Y facing: the shopfront glazing / facing works must have -Y normals
    front = sum(1 for p in me.polygons
                if 'Glass' in me.materials[p.material_index].name
                and p.normal.y < -0.9)
    print('  glass faces toward -Y:', front)
