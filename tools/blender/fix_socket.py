# tools/blender/fix_socket.py — 眼窝前面那一块盖住了眼球（眼窝材质双面，从前面看是一块暗灰）：
#   剪掉眼窝球上朝前的那一圈（离正前方 < CAP 度的面），只留侧面和后面（从眼皮和眼球的缝里看进去看到的是它），并改成单面
#   blender -b --factory-startup --python tools/blender/fix_socket.py -- in.glb out.glb [JPEG|AUTO] [CAP=60]
import bpy, bmesh, sys, os, math, mathutils as M
argv = sys.argv[sys.argv.index('--') + 1:]
src, out = argv[0], argv[1]; img = argv[2] if len(argv) > 2 else 'AUTO'; CAP = float(argv[3]) if len(argv) > 3 else 60.0
for o in list(bpy.data.objects): bpy.data.objects.remove(o)   # --factory-startup 自带的方块 / 相机 / 灯，不删会一起导出去
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
cosc = math.cos(math.radians(CAP))
for so in [o for o in sc.objects if o.type == 'MESH' and 'eyesocket' in o.name.lower()]:
    side = so.name[-1]
    ball = next((o for o in sc.objects if o.type == 'MESH' and 'eyeball' in o.name.lower() and o.name[-1] == side), None)
    if not ball: print('FS no ball for', so.name); continue
    bw = [ball.matrix_world @ v.co for v in ball.data.vertices]; c = sum(bw, M.Vector()) / len(bw)
    inv = so.matrix_world.inverted(); cl = inv @ c
    fwd = (inv.to_3x3() @ M.Vector((0, -1, 0))).normalized()
    bm = bmesh.new(); bm.from_mesh(so.data)
    dead = [f for f in bm.faces if ((f.calc_center_median() - cl).normalized()).dot(fwd) > cosc]
    n0 = len(bm.faces); bmesh.ops.delete(bm, geom=dead, context='FACES'); bm.to_mesh(so.data); bm.free(); so.data.update()
    for m in so.data.materials:
        if m: m.use_backface_culling = True
    print('FS', so.name, 'faces', n0, '->', len(so.data.polygons))
bpy.context.view_layer.update()
for o in sc.objects: o.select_set(o.type in ('MESH', 'ARMATURE', 'EMPTY'))
kw = dict(export_image_format=img)
if img == 'JPEG': kw['export_jpeg_quality'] = 90
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_skins=True, export_animations=False,
    export_morph=True, export_morph_normal=True, export_yup=True, export_apply=False, **kw)
print('FS exported', out, round(os.path.getsize(out) / 1048576, 2), 'MB')
