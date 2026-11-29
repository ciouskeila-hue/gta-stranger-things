# tools/blender/to_mixamo_fbx.py — Tripo 静态人物 glb → Mixamo 上传用的 FBX（贴图打包进 FBX）
#   转到正面朝 -y（Blender 的“前”，FBX 里就是 +Z 朝前），缩到身高 HT，脚踩地、居中；不改网格
#   blender -b --factory-startup --python tools/blender/to_mixamo_fbx.py -- <in.glb> <out.fbx>   （env RZ=-90 HT=1.90）
import bpy, sys, os, math
from mathutils import Vector, Matrix
a = sys.argv[sys.argv.index('--') + 1:]
src, out = a[0], a[1]
RZ = float(os.environ.get('RZ', -90)); HT = float(os.environ.get('HT', 1.90))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
ms = [o for o in bpy.data.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in ms: o.select_set(True)
bpy.context.view_layer.objects.active = ms[0]
if len(ms) > 1: bpy.ops.object.join()
body = bpy.context.view_layer.objects.active
for o in [o for o in bpy.data.objects if o is not body]: bpy.data.objects.remove(o)
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = body.data
me.transform(Matrix.Rotation(math.radians(RZ), 4, 'Z'))
co = [v.co for v in me.vertices]
lo = Vector([min(p[i] for p in co) for i in range(3)]); hi = Vector([max(p[i] for p in co) for i in range(3)])
k = HT / (hi.z - lo.z); c = (lo + hi) / 2
me.transform(Matrix.Scale(k, 4) @ Matrix.Translation(Vector((-c.x, -c.y, -lo.z))))
me.update()
body.name = 'Hopper'
# 贴图要打包进 FBX：先把 glb 里内嵌的图片写成文件
d = os.path.dirname(os.path.abspath(out)); os.makedirs(d, exist_ok=True)
for im in bpy.data.images:
    if im.packed_file or not im.filepath:
        p = os.path.join(d, (im.name.replace(' ', '_') or 'tex') + '.png')
        im.filepath_raw = p; im.file_format = 'PNG'; im.save()
print('MX verts', len(me.vertices), 'faces', len(me.polygons), 'height', round(HT, 3), 'images', [i.name for i in bpy.data.images])
bpy.ops.export_scene.fbx(filepath=out, use_selection=False, object_types={'MESH'}, path_mode='COPY', embed_textures=True,
                         apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Z', axis_up='Y', mesh_smooth_type='FACE')
print('MX exported', out, round(os.path.getsize(out) / 1048576, 2), 'MB')
