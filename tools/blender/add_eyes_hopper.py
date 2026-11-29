# tools/blender/add_eyes_hopper.py — 只给霍普补眼球骨骼 + 眼球网格（眨眼形态键已经有了，add_face.py 会拒绝重跑）
#   复用 add_face.py 里 hopper_s1 配方的参数和 face_eyes.py 的 build()，跳过“已有 blink 键就拒绝”检查
#   不改皮肤顶点权重、不动已有骨骼/形态键，只新增两根眼骨 + 两个眼球网格 + 两个眼窝网格
#   blender -b --factory-startup --python tools/blender/add_eyes_hopper.py -- <in.glb> <out.glb>
#   PROBE=<png> PCX=.. PCZ=.. 先核对 CFG 眼睛坐标是否还对（模型换成扫描版以后坐标可能挪了）
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import face_eyes

a = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = os.path.abspath(a[0]), os.path.abspath(a[1])
log = lambda *x: print('AEH', *x, flush=True)

# 配方同 add_face.py 里的 'hopper_s1'（CFG 里现成的，只是那条 'hopper': RPM 是给已经换掉的卡通版用的）
C = dict(kind='scan', fwd='-y', height=1.88, mat=None, mesh=None, r=0.0078, bone='mixamorig:Head', img='AUTO',
         newEyes=True, eyeR=0.0078, prefix='hopper_s1',
         eyes=[(-0.0138, 1.702, 0.0078, 0.0050, 0.0042), (0.0324, 1.702, 0.0078, 0.0050, 0.0042)])
if os.environ.get('EYES'):
    C['eyes'] = [tuple(float(v) for v in e.split(',')) for e in os.environ['EYES'].split(';')]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
arm = next(o for o in sc.objects if o.type == 'ARMATURE')

existing_eye_bones = [b.name for b in arm.data.bones if 'eye' in b.name.lower() and b.name != 'mixamorig:Head']
if existing_eye_bones:
    raise SystemExit('AEH already has eye bones: %s — nothing to do' % existing_eye_bones)

# ---------------------------------------------------------------- 标准朝向（同 add_face.py / cut_mouth.py）
tops = [o for o in sc.objects if o.parent is None]
ROT = {'-y': Matrix.Identity(4), '+x': Matrix.Rotation(math.radians(-90), 4, 'Z'), '-x': Matrix.Rotation(math.radians(90), 4, 'Z'), '+y': Matrix.Rotation(math.radians(180), 4, 'Z')}[C['fwd']]
bpy.context.view_layer.update()
S = 1.0; M = ROT
if C['height']:
    dg = bpy.context.evaluated_depsgraph_get(); P = []
    for o in sc.objects:
        if o.type == 'MESH' and len(o.data.vertices) > 200:
            e = o.evaluated_get(dg); m = e.to_mesh(); P += [o.matrix_world @ v.co for v in m.vertices]; e.to_mesh_clear()
    zmin = min(p.z for p in P); S = C['height'] / (max(p.z for p in P) - zmin)
    M = Matrix.Translation((0, 0, -zmin * S)) @ Matrix.Scale(S, 4) @ ROT
E = bpy.data.objects.new('canon', None); sc.collection.objects.link(E); E.matrix_world = M
for o in tops: o.parent = E; o.matrix_parent_inverse = Matrix.Identity(4)
bpy.context.view_layer.update()

HB = C['bone']
meshes = [o for o in sc.objects if o.type == 'MESH']
mo = max((o for o in meshes if o.data.shape_keys and 'jawOpen' in o.data.shape_keys.key_blocks), key=lambda o: len(o.data.vertices))
me = mo.data; MW = mo.matrix_world
W = [MW @ v.co for v in me.vertices]
log('face mesh', mo.name, 'verts', len(W), 'head bone', HB, 'scale', round(S, 4))

if os.environ.get('PROBE'):
    sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'FLAT'; sc.display.shading.color_type = 'TEXTURE'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    SC = float(os.environ.get('PSCALE', 0.12)); PX = 500
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = SC; cam.data.clip_end = 20
    sc.render.resolution_x = sc.render.resolution_y = PX
    cz = float(os.environ.get('PCZ', 1.702)); cx = float(os.environ.get('PCX', 0.0))
    cam.location = (cx, -3.0, cz); cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.render.filepath = os.environ['PROBE']; bpy.ops.render.render(write_still=True)
    log('PROBE written %s (centre x %.4f z %.4f, %.4f mm/px)' % (os.environ['PROBE'], cx, cz, SC / PX * 1000))
    raise SystemExit(0)

bm = bmesh.new(); bm.from_mesh(me); bm.transform(MW); bvh = BVHTree.FromBMesh(bm)

eyes = []
R = C['r']; midx = sum(e_[0] for e_ in C['eyes']) / len(C['eyes'])
for (ex, ez, aw, hu, hl) in C['eyes']:
    hit = bvh.ray_cast(Vector((ex, -1.0, ez)), Vector((0, 1, 0)))
    if hit[0] is None:
        raise SystemExit('AEH ray_cast missed skin at eye (%.4f, %.4f) — CFG coords likely stale for this mesh, run with PROBE first' % (ex, ez))
    ys = hit[0].y
    c = Vector((ex, ys + R * float(os.environ.get('CDEPTH', 0.92)), ez))
    eyes.append(dict(side='L' if ex > midx else 'R', c=c, r=R, skip=set(), ell=(ex, ez, aw, hu, hl), ys=ys))
for e in eyes: log('eye %s centre %s r %.4f (skin hit y=%.4f)' % (e['side'], [round(x, 4) for x in e['c']], e['r'], e['ys']))
if len(eyes) != 2: raise SystemExit('AEH expected 2 eyes, got %d' % len(eyes))

newEyeObjs = face_eyes.build(sc, arm, mo, eyes, W, bvh, C, log)
log('new eye objects:', [o.name for o in newEyeObjs])

# 还原标准朝向父子关系（canon 只是量尺寸用的临时父级），导出前拆掉，和 add_face.py 收尾一致
for o in tops:
    ow = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = ow
bpy.data.objects.remove(E)

bpy.ops.object.select_all(action='DESELECT')
for o in sc.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, use_selection=True, export_apply=False)
log('wrote', OUT)
