# tools/blender/import_rpm_char.py — Sketchfab 上 ygsmoke69 的《怪奇物语》角色（Ready Player Me 骨架）→ 游戏用的 glb
#   骨骼改名成 Mixamo 名（mixamorig:Hips …，游戏的动作库按这个名字驱动），去掉末尾的 _数字；不改网格、不改权重
#   blender -b --factory-startup --python import_rpm_char.py -- <scene.gltf> <out.glb>
import bpy, sys, os, re
a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
n = 0
for b in arm.data.bones:
    base = re.sub(r'_\d+$', '', b.name)
    if base.startswith('GLTF_created') or base.startswith('mixamorig'): continue
    b.name = 'mixamorig:' + base; n += 1
ms = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for o in ms:
    for m in o.data.materials:
        if m and m.name.startswith('Wolf3D_'): m.name = os.path.basename(os.path.dirname(a[0])).split('_')[0] + '_' + m.name[7:]
print('RPM renamed bones', n, 'meshes', len(ms), [b.name for b in arm.data.bones][:6])
# --mouth：给头加口型形态键（jawOpen / mouthWide / mouthRound），不动骨骼和权重（tools/blender/rpm_mouth.py）
if '--mouth' in a:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import rpm_mouth
    rpm_mouth.add(bpy.context.scene)
for o in bpy.context.scene.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=a[1], export_format='GLB', use_selection=True, export_skins=True, export_animations=False, export_morph=True,
                          export_image_format='AUTO', export_yup=True, export_apply=False)
print('RPM exported', a[1], round(os.path.getsize(a[1]) / 1048576, 2), 'MB')
