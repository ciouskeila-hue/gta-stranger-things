# tools/blender/mike_face_probe.py — 量麦克（mike_mh.glb）的头：网格 / 材质、头骨位置、正中线前轮廓（找嘴的凹痕）、嘴附近的贴图颜色（找红色嘴唇）
#   blender -b --factory-startup --python tools/blender/mike_face_probe.py -- web/assets/models/people/mike_mh.glb
import bpy, sys, math
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
sc = bpy.context.scene
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
for n in ('mixamorig:Head', 'mixamorig:Neck', 'mixamorig:HeadTop_End'):
    b = arm.data.bones.get(n)
    if b: print('BONE', n, [round(c, 4) for c in (arm.matrix_world @ b.head_local)], 'tail', [round(c, 4) for c in (arm.matrix_world @ b.tail_local)])
print('BONES', len(arm.data.bones), [b.name for b in arm.data.bones][:8])
for o in sc.objects:
    if o.type != 'MESH': continue
    me = o.data
    print('MESH', o.name, 'verts', len(me.vertices), 'faces', len(me.polygons), 'mats', [m.name for m in me.materials if m], 'uv', [l.name for l in me.uv_layers], 'keys', me.shape_keys and len(me.shape_keys.key_blocks))
    # 每个材质的顶点范围
    for mi, m in enumerate(me.materials):
        vs = set()
        for p in me.polygons:
            if p.material_index == mi: vs.update(p.vertices)
        if not vs: continue
        W = [o.matrix_world @ me.vertices[i].co for i in vs]
        print('  MAT', m and m.name, 'verts', len(vs), 'z %.3f..%.3f' % (min(p.z for p in W), max(p.z for p in W)), 'y %.3f..%.3f' % (min(p.y for p in W), max(p.y for p in W)))
    hb = arm.data.bones.get('mixamorig:Head')
    hz = (arm.matrix_world @ hb.head_local).z
    W = [o.matrix_world @ v.co for v in me.vertices]
    face = [i for i, p in enumerate(W) if p.z > hz - 0.06 and p.z < hz + 0.2 and abs(p.x) < 0.012]
    face.sort(key=lambda i: -W[i].z)
    # 每 3 mm 一层：最靠前（最小 y）的点
    prof = {}
    for i in face:
        k = round((W[i].z - hz) / 0.003)
        if k not in prof or W[i].y < prof[k][0]: prof[k] = (W[i].y, i)
    print('PROFILE (z above head bone, front y):')
    for k in sorted(prof, reverse=True): print('  dz %+.3f  y %.4f' % (k * 0.003, prof[k][0]))
    # 嘴附近贴图颜色：沿正中线每 2 mm 采样基色贴图
    img = None
    for m in me.materials:
        if not m or not m.use_nodes: continue
        for n in m.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image and 'ormal' not in n.image.name and 'ough' not in n.image.name: img = img or n.image
    print('IMG', img and img.name, img and tuple(img.size))
    if img and me.uv_layers:
        px = list(img.pixels); Wd, Hd = img.size
        uvl = me.uv_layers.active.data
        vuv = {}
        for p in me.polygons:
            for li, vi in zip(p.loop_indices, p.vertices): vuv[vi] = uvl[li].uv
        rows = {}
        for i in face:
            if i not in vuv: continue
            k = round((W[i].z - hz) / 0.002)
            if k in rows and W[i].y >= rows[k][0]: continue
            u, v = vuv[i]; x = int((u % 1) * Wd) % Wd; y = int((v % 1) * Hd) % Hd; o4 = (y * Wd + x) * 4
            rows[k] = (W[i].y, px[o4:o4 + 3])
        print('COLOR along midline (dz, rgb, redness):')
        for k in sorted(rows, reverse=True):
            r, g, b = rows[k][1]
            if -30 < k < 60: print('  dz %+.3f  rgb %.2f %.2f %.2f  red %.2f' % (k * 0.002, r, g, b, r - (g + b) / 2))
