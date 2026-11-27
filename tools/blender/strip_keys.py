# tools/blender/strip_keys.py — 删掉指定形态键再导出（重做眨眼前用：add_face.py 遇到已有 blinkL 会停）
#   blender -b --factory-startup --python tools/blender/strip_keys.py -- in.glb out.glb blinkL,blinkR [JPEG|AUTO]
import bpy, sys, os
a = sys.argv[sys.argv.index('--') + 1:]
src, out, names = a[0], a[1], a[2].split(','); img = a[3] if len(a) > 3 else 'AUTO'
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=src)
n = 0
for o in bpy.context.scene.objects:
    if o.type == 'MESH' and o.data.shape_keys:
        for k in [k for k in o.data.shape_keys.key_blocks if k.name in names]: o.shape_key_remove(k); n += 1
print('SK removed', n)
for o in bpy.context.scene.objects: o.select_set(o.type in ('MESH', 'ARMATURE', 'EMPTY'))
kw = dict(export_image_format=img)
if img == 'JPEG': kw['export_jpeg_quality'] = 90
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_skins=True, export_animations=False,
    export_morph=True, export_morph_normal=True, export_yup=True, export_apply=False, **kw)
print('SK exported', out)
