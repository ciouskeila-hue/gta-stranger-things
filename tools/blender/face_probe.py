# tools/blender/face_probe.py — 量 RPM 角色的头 / 牙齿网格：顶点数、世界包围盒、牙齿上下两排的分界
#   blender -b --factory-startup --python tools/blender/face_probe.py -- <x_st.glb>
import bpy, sys
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
dg = bpy.context.evaluated_depsgraph_get()
for o in bpy.context.scene.objects:
    if o.type != 'MESH': continue
    mats = [m.name for m in o.data.materials if m]
    ws = [o.matrix_world @ v.co for v in o.data.vertices]
    lo = Vector((min(p.x for p in ws), min(p.y for p in ws), min(p.z for p in ws))); hi = Vector((max(p.x for p in ws), max(p.y for p in ws), max(p.z for p in ws)))
    vg = [g.name for g in o.vertex_groups][:6]
    print('MESH', o.name, mats, 'verts', len(ws), 'lo', [round(c, 4) for c in lo], 'hi', [round(c, 4) for c in hi], 'groups', len(o.vertex_groups), vg, 'keys', o.data.shape_keys and len(o.data.shape_keys.key_blocks))
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
for n in ('mixamorig:Head', 'mixamorig:Neck', 'mixamorig:LeftEye', 'mixamorig:RightEye', 'mixamorig:HeadTop_End'):
    b = arm.data.bones.get(n)
    if b: print('BONE', n, [round(c, 4) for c in (arm.matrix_world @ b.head_local)])
# 牙齿：按高度分成上下两排
t = next((o for o in bpy.context.scene.objects if o.type == 'MESH' and any(m and 'Teeth' in m.name for m in o.data.materials)), None)
if t:
    zs = sorted((t.matrix_world @ v.co).z for v in t.data.vertices)
    hist = {}
    for z in zs: k = round(z, 3); hist[k] = hist.get(k, 0) + 1
    print('TEETH z-hist', sorted(hist.items())[:60])
# 头：嘴附近（牙齿包围盒前方）顶点的分布
h = next((o for o in bpy.context.scene.objects if o.type == 'MESH' and any(m and m.name.endswith('_Skin') for m in o.data.materials)), None)
if h and t:
    tws = [t.matrix_world @ v.co for v in t.data.vertices]
    tc = sum(tws, Vector()) / len(tws)
    tymax = max(p.y for p in tws); tymin = min(p.y for p in tws)
    print('TEETH center', [round(c, 4) for c in tc], 'front y', round(min(p.y for p in tws), 4), round(max(p.y for p in tws), 4))
    near = [(h.matrix_world @ v.co) for v in h.data.vertices]
    near = [p for p in near if abs(p.x - tc.x) < 0.035 and abs(p.z - tc.z) < 0.03]
    print('HEAD verts near mouth', len(near))
    near.sort(key=lambda p: -p.z)
    # 正中线（|x|<3mm）从上到下：看嘴唇的前后起伏，找嘴缝
    mid = sorted([p for p in near if abs(p.x - tc.x) < 0.003], key=lambda p: -p.z)
    for p in mid: print('  MID z %.4f y %.4f' % (p.z, p.y))
