# rig_static.py — 给 Tripo 直出、没有骨骼的角色（Mike v4）套上游戏现用的 20 根骨架
#   blender -b --factory-startup --python tools/blender/rig_static.py -- <static.glb> <rigged_ref.glb> <out.glb> <shot_prefix>
#   rigged_ref：游戏里正在用、带骨架的同一角色（mike_real.glb），只拿它的骨架、身高、朝向；它的网格丢掉
# 1) 朝向：两边都用"脚尖 - 脚踝"判前方，绕 Z 转到一致；按参考身高等比缩放；髋部中心对齐到 hip 骨
# 2) 权重：静态网格常常不封闭（Tripo），直接骨骼热度会失败 → 体素重建一个封闭代理，代理上算自动权重，
#    再按最近面插值传回原网格；每点最多 4 根骨、归一化
# 3) 导出 GLB（骨名不变，游戏里换模型不用改代码），再摆两个姿势出图检查撕裂
import bpy, bmesh, sys, os, math, json, time
from mathutils import Vector, Matrix
t0 = time.time()
argv = sys.argv[sys.argv.index('--') + 1:]
SRC, REF, OUT, PRE = [os.path.abspath(a) for a in argv[:4]]
log = lambda *a: print('RIG', *a, f'[{time.time() - t0:.1f}s]', flush=True)
bpy.ops.wm.read_factory_settings(use_empty=True)

# ---- 参考骨架
bpy.ops.import_scene.gltf(filepath=REF)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
all_ref = [o for o in bpy.data.objects if o.type == 'MESH']
# 只量骨架下的角色本体（导入器会多出骨骼显示用的 Icosphere，量进去身高就成了 2.45 m）
ref_meshes = [max((o for o in all_ref if o.parent == arm), key=lambda o: len(o.data.vertices))]
bpy.context.view_layer.update()
def bbox(objs):
    lo = Vector((1e9, 1e9, 1e9)); hi = -lo
    for o in objs:
        mw = o.matrix_world
        for v in o.data.vertices:
            p = mw @ v.co; lo = Vector(map(min, lo, p)); hi = Vector(map(max, hi, p))
    return lo, hi
rlo, rhi = bbox(ref_meshes)
REF_H = rhi.z - rlo.z
AW = arm.matrix_world
def J(n): return AW @ arm.data.bones[n].head_local
def T(n): return AW @ arm.data.bones[n].tail_local
bones = [b.name for b in arm.data.bones]
log('ref bones', len(bones), 'height', round(REF_H, 3), 'zmin', round(rlo.z, 3))
# 参考前方：脚踝 → 脚尖（foot 骨的 tail）；没有 tail 就用 lowerleg→foot 的水平偏移
def fwd_ref():
    v = Vector((0, 0, 0))
    for s in ('l', 'r'):
        d = T('foot_' + s) - J('foot_' + s); d.z = 0; v += d
    if v.length < 1e-4:
        v = Vector((0, -1, 0))
    return v.normalized()
FR = fwd_ref()
for o in all_ref: bpy.data.objects.remove(o)

# ---- 静态网格
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=SRC, merge_vertices=True)
new = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in new: o.select_set(True)
bpy.context.view_layer.objects.active = new[0]
if len(new) > 1: bpy.ops.object.join()
body = bpy.context.view_layer.objects.active
for o in [o for o in bpy.data.objects if o not in before and o is not body]: bpy.data.objects.remove(o)
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = body.data
lo, hi = bbox([body]); H = hi.z - lo.z
log('static verts', len(me.vertices), 'faces', len(me.polygons), 'height', round(H, 3))
def slice_ctr(z0, z1):
    s = Vector((0, 0, 0)); n = 0
    for v in me.vertices:
        if z0 <= v.co.z <= z1: s += v.co; n += 1
    return s / max(n, 1), n
toe, _ = slice_ctr(lo.z, lo.z + H * 0.025)
ank, _ = slice_ctr(lo.z + H * 0.06, lo.z + H * 0.10)
FS = toe - ank; FS.z = 0; FS.normalize()
ang = math.atan2(FR.y, FR.x) - math.atan2(FS.y, FS.x)
log('fwd ref', tuple(round(c, 2) for c in FR), 'fwd static', tuple(round(c, 2) for c in FS), 'rotZ deg', round(math.degrees(ang), 1))
k = REF_H / H
M = Matrix.Translation((0, 0, rlo.z)) @ Matrix.Rotation(ang, 4, 'Z') @ Matrix.Scale(k, 4) @ Matrix.Translation((0, 0, -lo.z))
me.transform(M); me.update()
# 髋部中心对齐 hip 骨（只挪水平）
hipZ = J('hip').z
hc, _ = slice_ctr(hipZ - 0.04, hipZ + 0.04)
off = Vector((J('hip').x - hc.x, J('hip').y - hc.y, 0))
me.transform(Matrix.Translation(off)); me.update()
lo, hi = bbox([body])
log('placed height', round(hi.z - lo.z, 3), 'off', tuple(round(c, 3) for c in off))
# 对照：静态网格各高度的左右宽度 vs 骨架关节
def width(z):
    xs = [v.co for v in me.vertices if abs(v.co.z - z) < 0.015]
    side = Vector((-FR.y, FR.x, 0))
    d = [p.dot(side) for p in xs]
    return (round(min(d), 3), round(max(d), 3)) if d else None
side = Vector((-FR.y, FR.x, 0))
chk = {n: {'z': round(J(n).z, 3), 'side': round(J(n).dot(side), 3)} for n in ['head', 'neck', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'hip', 'upperleg_l', 'lowerleg_l', 'foot_l']}
log('joints', json.dumps(chk))
log('mesh width @shoulder', width(J('upperarm_l').z), '@elbow', width(J('lowerarm_l').z), '@hand', width(J('hand_l').z), '@knee', width(J('lowerleg_l').z))

# ---- 代理网格算权重
proxy = body.copy(); proxy.data = body.data.copy(); bpy.context.scene.collection.objects.link(proxy)
proxy.data.materials.clear()
rm = proxy.modifiers.new('rm', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = 0.012; rm.use_smooth_shade = True
bpy.ops.object.select_all(action='DESELECT'); proxy.select_set(True); bpy.context.view_layer.objects.active = proxy
bpy.ops.object.modifier_apply(modifier='rm')
dec = proxy.modifiers.new('dec', 'DECIMATE'); dec.ratio = min(1.0, 40000 / max(1, len(proxy.data.polygons)))
bpy.ops.object.modifier_apply(modifier='dec')
log('proxy faces', len(proxy.data.polygons))
bpy.ops.object.select_all(action='DESELECT'); proxy.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
ng = len(proxy.vertex_groups)
used = {}
for v in proxy.data.vertices:
    for x in v.groups:
        if x.weight > 0.01: used[x.group] = used.get(x.group, 0) + 1
empty = [g.name for g in proxy.vertex_groups if used.get(g.index, 0) < 20]
log('proxy groups', ng, 'sparse/empty', empty)
if ng == 0: raise SystemExit('heat weighting failed on proxy')

# ---- 传回原网格
for n in bones:
    if n not in body.vertex_groups: body.vertex_groups.new(name=n)
dt = body.modifiers.new('dt', 'DATA_TRANSFER'); dt.object = proxy
dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}; dt.vert_mapping = 'POLYINTERP_NEAREST'
dt.layers_vgroup_select_src = 'ALL'; dt.layers_vgroup_select_dst = 'NAME'
bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); bpy.context.view_layer.objects.active = body
bpy.ops.object.modifier_apply(modifier='dt')
# 每点最多 4 根骨 + 归一化（直接改数据；这几个 bpy.ops 在后台模式下 poll 不过。代理权重本身已经平滑，不再额外平滑）
gname = {g.index: g.name for g in body.vertex_groups}
for v in me.vertices:
    ws = sorted(((x.group, x.weight) for x in v.groups), key=lambda t: -t[1])
    keep = [(g, w) for g, w in ws[:4] if w > 1e-4]
    s = sum(w for _, w in keep)
    for g, _ in ws:
        if g not in dict(keep): body.vertex_groups[gname[g]].remove([v.index])
    for g, w in keep: body.vertex_groups[gname[g]].add([v.index], w / s, 'REPLACE')
now = sum(1 for v in me.vertices if not v.groups)
log('unweighted verts', now)
bpy.data.objects.remove(proxy)
body.parent = arm
am = body.modifiers.new('Armature', 'ARMATURE'); am.object = arm
body.name = 'mike_v4'

# ---- 导出
bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); arm.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_skins=True, export_animations=False,
                          export_apply=False, export_yup=True, export_image_format='AUTO')
log('exported', OUT, os.path.getsize(OUT))

# ---- 摆姿势出图检查
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
sc.display.shading.show_backface_culling = False
sc.render.resolution_x = 512; sc.render.resolution_y = 640; sc.render.image_settings.file_format = 'JPEG'
w = bpy.data.worlds.new('w'); sc.world = w; w.color = (0.2, 0.2, 0.22)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = REF_H * 1.2
ctr = Vector((J('hip').x, J('hip').y, rlo.z + REF_H / 2))
def shoot(name, dirv):
    cam.location = ctr + dirv.normalized() * REF_H * 3
    cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{PRE}_{name}.jpg'; bpy.ops.render.render(write_still=True)
shoot('rest_front', FR); shoot('rest_side', side)
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='POSE')
pb = arm.pose.bones
for b in pb: b.rotation_mode = 'XYZ'
def rot(n, axis, deg):
    if n in pb: setattr(pb[n].rotation_euler, axis, math.radians(deg))
# 举手 / 抬腿 / 弯肘弯膝（局部轴各骨不同，三个轴都试一张，主要看会不会撕裂）
rot('upperarm_l', 'z', 70); rot('upperarm_r', 'z', -70); rot('lowerarm_l', 'z', 45); rot('lowerarm_r', 'z', -45)
rot('upperleg_l', 'x', -50); rot('lowerleg_l', 'x', 70); rot('head', 'y', 30); rot('spine_02', 'x', 15)
bpy.context.view_layer.update()
shoot('pose_front', FR); shoot('pose_q34', FR + side * 0.8)
log('DONE')
