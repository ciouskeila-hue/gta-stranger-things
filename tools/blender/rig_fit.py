# tools/blender/rig_fit.py — 给 Tripo 静态人物（霍普 v4：用第一季剧照生成，没有骨骼）套上游戏用的 Mixamo 骨架
#   blender -b --factory-startup --python tools/blender/rig_fit.py -- <static.glb> <rigged_ref.glb> <out.glb> <shot_prefix>
#   参考骨架：同一角色正在用的带骨架模型（hopper_st.glb，骨名 mixamorig:*，游戏动作按这套名字驱动），只拿骨架，网格丢掉
#   1) 静态网格转正（朝 -y）、缩到身高 HT（含帽子）、脚踩 z=0
#   2) 关节：J 表（按正面 / 侧面轮廓量的，tools/blender/silhouette.py）。骨头朝向变了 roll 跟着转；
#      手指整串按手的方向转、按手长缩放（不参与蒙皮：Tripo 的手指是并在一起的一块）；眼骨删掉（眼睛画在脸上）
#   3) 权重（不用骨骼热度：手臂贴着身体，体素代理里手臂和腰连成一块，抬手时整片腰侧被拉成皮）：
#      先给每个顶点分部位 —— 手臂：离手臂骨链近、且法线朝外（手臂内侧和躯干侧面贴在一起的地方靠法线分：
#      手臂内侧的法线朝身体，躯干侧面的法线朝外）；腿：裆以下按左右分；头：颈以上；其余是躯干。
#      部位里沿骨链按投影位置分权重，关节处线性过渡；最后只在同一部位的相邻顶点之间平滑几遍
#   4) 导出，摆几个姿势出图检查撕裂
import bpy, bmesh, sys, os, math, time
from mathutils import Vector, Matrix
t0 = time.time()
argv = sys.argv[sys.argv.index('--') + 1:]
SRC, REF, OUT, PRE = [os.path.abspath(a) for a in argv[:4]]
RZ = float(os.environ.get('RZ', -90)); HT = float(os.environ.get('HT', 1.96))
log = lambda *a: print('RF', *a, f'[{time.time() - t0:.1f}s]', flush=True)
def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))) if b != a else (1.0 if x >= b else 0.0)
    return t * t * (3 - 2 * t)
bpy.ops.wm.read_factory_settings(use_empty=True)

# ---------------------------------------------------------------- 静态网格
bpy.ops.import_scene.gltf(filepath=SRC, merge_vertices=True)
new = [o for o in bpy.data.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in new: o.select_set(True)
bpy.context.view_layer.objects.active = new[0]
if len(new) > 1: bpy.ops.object.join()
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
log('static verts', len(me.vertices), 'scale', round(k, 4))

# ---------------------------------------------------------------- 关节表（世界坐标，左 = +x，前 = -y；按 silhouette.py 的轮廓量）
V3 = lambda x, y, z: Vector((x, y, z))
P = {
    'Hips': V3(0.02, 0.01, 0.99), 'Spine': V3(0.02, 0.00, 1.10), 'Spine1': V3(0.02, 0.00, 1.23), 'Spine2': V3(0.02, 0.00, 1.37),
    'Neck': V3(0.01, 0.03, 1.57), 'Head': V3(0.00, 0.01, 1.69), 'HeadTop_End': V3(0.00, -0.01, 1.88),
    'LeftShoulder': V3(0.05, 0.02, 1.52), 'LeftArm': V3(0.20, 0.03, 1.47), 'LeftForeArm': V3(0.305, 0.05, 1.18), 'LeftHand': V3(0.30, 0.01, 0.955), 'LeftHandTip': V3(0.275, -0.02, 0.81),
    'RightShoulder': V3(-0.01, 0.02, 1.52), 'RightArm': V3(-0.17, 0.03, 1.47), 'RightForeArm': V3(-0.295, 0.05, 1.18), 'RightHand': V3(-0.285, 0.01, 0.955), 'RightHandTip': V3(-0.255, -0.02, 0.81),
    'LeftUpLeg': V3(0.12, 0.01, 0.95), 'LeftLeg': V3(0.13, 0.02, 0.52), 'LeftFoot': V3(0.115, 0.10, 0.10), 'LeftToeBase': V3(0.115, -0.04, 0.035), 'LeftToe_End': V3(0.115, -0.12, 0.03),
    'RightUpLeg': V3(-0.07, 0.01, 0.95), 'RightLeg': V3(-0.07, 0.02, 0.52), 'RightFoot': V3(-0.045, 0.10, 0.10), 'RightToeBase': V3(-0.045, -0.04, 0.035), 'RightToe_End': V3(-0.045, -0.12, 0.03),
}
XC, XL, ZCR = 0.02, 0.025, float(os.environ.get('ZCR', 0.80))   # 躯干中线 / 两腿中线 / 裆高

# ---------------------------------------------------------------- 参考骨架
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=REF)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
for o in [o for o in bpy.data.objects if o not in before and o is not arm]: bpy.data.objects.remove(o)
AW = arm.matrix_world.copy(); AI = AW.inverted()
pre = 'mixamorig:'
bpy.context.view_layer.objects.active = arm
for o in bpy.data.objects: o.select_set(o is arm)
bpy.ops.object.mode_set(mode='EDIT')
E = arm.data.edit_bones
def W(v): return AW @ v
def setbone(name, head_w, tail_w):
    eb = E.get(pre + name)
    if eb is None: log('missing bone', name); return None
    oh, ot = W(eb.head), W(eb.tail); oz = (AW.to_3x3() @ eb.z_axis)
    rot = (ot - oh).normalized().rotation_difference((tail_w - head_w).normalized())
    eb.use_connect = False
    eb.head = AI @ head_w; eb.tail = AI @ tail_w
    eb.align_roll(AI.to_3x3() @ (rot @ oz))
    return eb
chain = [('Hips', 'Spine'), ('Spine', 'Spine1'), ('Spine1', 'Spine2'), ('Spine2', 'Neck'), ('Neck', 'Head'), ('Head', 'HeadTop_End'),
         ('LeftShoulder', 'LeftArm'), ('LeftArm', 'LeftForeArm'), ('LeftForeArm', 'LeftHand'),
         ('RightShoulder', 'RightArm'), ('RightArm', 'RightForeArm'), ('RightForeArm', 'RightHand'),
         ('LeftUpLeg', 'LeftLeg'), ('LeftLeg', 'LeftFoot'), ('LeftFoot', 'LeftToeBase'), ('LeftToeBase', 'LeftToe_End'),
         ('RightUpLeg', 'RightLeg'), ('RightLeg', 'RightFoot'), ('RightFoot', 'RightToeBase'), ('RightToeBase', 'RightToe_End')]
fingers = {}
for s in ('Left', 'Right'):
    hb = E[pre + s + 'Hand']; Ho = W(hb.head)
    kids = [b for b in E if b.name != hb.name and b.name.startswith(pre + s + 'Hand')]
    tipo = max((W(b.tail) for b in kids), key=lambda v: (v - Ho).length) if kids else W(hb.tail)
    fingers[s] = (Ho, (tipo - Ho), [(b.name, W(b.head) - Ho, W(b.tail) - Ho, AW.to_3x3() @ b.z_axis) for b in kids])
for a_, b_ in chain: setbone(a_, P[a_], P[b_])
for side in ('Left', 'Right'):
    t = P[side + 'Toe_End']; setbone(side + 'Toe_End', t, t + Vector((0, -0.08, 0)))
setbone('HeadTop_End', P['HeadTop_End'], P['HeadTop_End'] + Vector((0, 0, 0.1)))
for s in ('Left', 'Right'):
    Hn = P[s + 'Hand']; tipn = P[s + 'HandTip'] - Hn
    Ho, tipo, kids = fingers[s]
    R = tipo.normalized().rotation_difference(tipn.normalized()); sc = tipn.length / max(tipo.length, 1e-4)
    setbone(s + 'Hand', Hn, Hn + tipn.normalized() * 0.045)
    for name, h, t, z in kids:
        eb = E[name]; eb.use_connect = False
        eb.head = AI @ (Hn + (R @ h) * sc); eb.tail = AI @ (Hn + (R @ t) * sc); eb.align_roll(AI.to_3x3() @ (R @ z))
    log('fingers', s, len(kids), 'scale', round(sc, 3))
for n in ('LeftEye', 'RightEye'):
    if E.get(pre + n): E.remove(E[pre + n])
bpy.ops.object.mode_set(mode='OBJECT')

# ---------------------------------------------------------------- 权重
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
nv = len(bm.verts)
CO = [v.co.copy() for v in bm.verts]; NO = [v.normal.copy() for v in bm.verts]
NB = [[e.other_vert(v).index for e in v.link_edges] for v in bm.verts]
bm.free()
def proj(p, a, b):
    ab = b - a; L2 = ab.length_squared
    t = max(0.0, min(1.0, (p - a).dot(ab) / L2)) if L2 > 1e-12 else 0.0
    c_ = a + ab * t
    return t, (p - c_).length, c_
def chain_w(p, pts, names, blends):
    # 沿骨链（pts 是关节点，names 是每一段的骨名）：投影到最近的一段，关节两边 blends[j] 米内线性过渡
    best = None
    for i in range(len(pts) - 1):
        t, d, c_ = proj(p, pts[i], pts[i + 1])
        if best is None or d < best[1]: best = (i, d, t, c_)
    i, d, t, c_ = best
    L = (pts[i + 1] - pts[i]).length; s = t * L
    w = {names[i]: 1.0}
    if i + 1 < len(names) and blends[i + 1] > 0:   # 靠近下一个关节
        b = blends[i + 1]; x = smooth(L - b, L + b, s)
        if x > 0: w = {names[i]: 1 - x * 0.5, names[i + 1]: x * 0.5}
    if i > 0 and blends[i] > 0:                    # 靠近上一个关节
        b = blends[i]; x = 1 - smooth(-b, b, s)
        if x > 0: w2 = {names[i - 1]: x * 0.5}; w = {k_: v * (1 - x * 0.5) for k_, v in w.items()}; w.update({k_: w.get(k_, 0) + v for k_, v in w2.items()})
    return w, d, c_, i, t
ARM = {}
for s, sx in (('Left', 1), ('Right', -1)):
    ARM[s] = dict(pts=[P[s + 'Arm'], P[s + 'ForeArm'], P[s + 'Hand'], P[s + 'HandTip']], names=[s + 'Arm', s + 'ForeArm', s + 'Hand'], rad=[0.085, 0.07, 0.065], blends=[0, 0.06, 0.035], sx=sx)
LEG = {}
for s in ('Left', 'Right'):
    LEG[s] = dict(pts=[P[s + 'UpLeg'], P[s + 'Leg'], P[s + 'Foot'], P[s + 'ToeBase'], P[s + 'Toe_End']], names=[s + 'UpLeg', s + 'Leg', s + 'Foot', s + 'ToeBase'], blends=[0, 0.07, 0.045, 0.03])
TORSO = dict(pts=[P['Hips'] - Vector((0, 0, 0.25)), P['Hips'], P['Spine'], P['Spine1'], P['Spine2'], P['Neck'], P['Head']], names=['Hips', 'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck'], blends=[0, 0, 0.05, 0.05, 0.06, 0.05])
part = [None] * nv; WT = [None] * nv; cnt = {}
HZ = P['Head'].z
for i in range(nv):
    p, n = CO[i], NO[i]
    pt, w = 'torso', None
    # 头（颈以上，除了伸出去的手）
    if p.z > HZ - 0.03 and abs(p.x - XC) < 0.24: pt = 'head'
    else:
        best = None
        for s, A in ARM.items():
            if p.z > A['pts'][0].z + 0.04: continue
            ww, d, c_, si, t = chain_w(p, A['pts'], A['names'], A['blends'])
            r = A['rad'][si]
            if d > r: continue
            u = (p - c_); u = u / u.length if u.length > 1e-6 else u
            # 手臂内侧（法线朝手臂轴外 = 朝身体）算手臂；法线背对手臂轴的是躯干侧面贴上来的
            if n.dot(u) < -0.15 and d > r * 0.45: continue
            # 上臂靠肩那一截：在躯干轮廓里的（离中线比肩关节近）算躯干
            if si == 0 and t < 0.25 and abs(p.x - XC) < abs(A['pts'][0].x - XC) - 0.02: continue
            sc_ = d / r
            if best is None or sc_ < best[0]: best = (sc_, s, ww, si, t)
        if best:
            pt = 'arm' + best[1]; w = best[2]
            # 肩头：上臂最上面 8 cm 往 Shoulder 过渡
            if best[3] == 0:
                L0 = (ARM[best[1]]['pts'][1] - ARM[best[1]]['pts'][0]).length; s0 = best[4] * L0
                x = 1 - smooth(0.0, 0.09, s0)
                if x > 0: w = {k_: v * (1 - 0.45 * x) for k_, v in w.items()}; w[best[1] + 'Shoulder'] = 0.45 * x
        elif p.z < ZCR + 0.12 and p.z < P['LeftUpLeg'].z + 0.02:
            s = 'Left' if p.x > XL else 'Right'
            if p.z < ZCR or abs(p.x - XL) > 0.06 or True:
                pt = 'leg' + s
                w, d, c_, si, t = chain_w(p, LEG[s]['pts'], LEG[s]['names'], LEG[s]['blends'])
                # 大腿根：往 Hips 过渡（屁股、胯上那一圈）
                hx = smooth(ZCR - 0.06, P[s + 'UpLeg'].z + 0.02, p.z)
                if hx > 0: w = {k_: v * (1 - 0.6 * hx) for k_, v in w.items()}; w['Hips'] = w.get('Hips', 0) + 0.6 * hx
    if pt == 'torso':
        w, d, c_, si, t = chain_w(p, TORSO['pts'], TORSO['names'], TORSO['blends'])
        # 躯干上离肩关节近的（肩头、腋下）：分一点给 Arm / Shoulder
        for s, A in ARM.items():
            dd = (p - A['pts'][0]).length
            x = 1 - smooth(0.05, 0.13, dd)
            if x > 0 and p.z > A['pts'][0].z - 0.12:
                w = {k_: v * (1 - 0.5 * x) for k_, v in w.items()}; w[s + 'Shoulder'] = w.get(s + 'Shoulder', 0) + 0.25 * x; w[s + 'Arm'] = w.get(s + 'Arm', 0) + 0.25 * x
            # 腋下往肩胛那边：离 Shoulder 骨近的给 Shoulder
            t2, d2, _ = proj(p, P[s + 'Shoulder'], A['pts'][0])
            x2 = 1 - smooth(0.04, 0.10, d2)
            if x2 > 0 and p.z > P[s + 'Shoulder'].z - 0.08: w = {k_: v * (1 - 0.4 * x2) for k_, v in w.items()}; w[s + 'Shoulder'] = w.get(s + 'Shoulder', 0) + 0.4 * x2
    if pt == 'head':
        x = smooth(HZ - 0.03, HZ + 0.04, p.z)
        w0, _, _, _, _ = chain_w(p, TORSO['pts'], TORSO['names'], TORSO['blends'])
        w = {k_: v * (1 - x) for k_, v in w0.items()}; w['Head'] = w.get('Head', 0) + x
    part[i] = pt; WT[i] = w; cnt[pt] = cnt.get(pt, 0) + 1
log('parts', cnt)
# 同一部位里平滑（关节附近的过渡更柔，不会出现一圈折痕）；跨部位不平滑（手臂和腰贴着的地方不串）
for it in range(int(os.environ.get('SMOOTH', 4))):
    nw = [None] * nv
    for i in range(nv):
        acc = dict(WT[i]); m = 1
        for j in NB[i]:
            if part[j] != part[i]: continue
            for k_, v in WT[j].items(): acc[k_] = acc.get(k_, 0) + v
            m += 1
        nw[i] = {k_: v / m for k_, v in acc.items()}
    WT = nw
body.vertex_groups.clear()
G = {}
for i, w in enumerate(WT):
    items = sorted(w.items(), key=lambda t: -t[1])[:4]; s = sum(v for _, v in items) or 1
    for k_, v in items:
        if v / s < 1e-3: continue
        g = G.get(k_) or G.setdefault(k_, body.vertex_groups.new(name=pre + k_))
        g.add([i], v / s, 'REPLACE')
log('groups', sorted(G))
bad = [n for n in G if not arm.data.bones.get(pre + n)]
if bad: raise SystemExit('weights on missing bones %s' % bad)
for b in arm.data.bones: b.use_deform = (b.name[len(pre):] in G)
body.parent = arm; body.matrix_parent_inverse = arm.matrix_world.inverted()
am = body.modifiers.new('Armature', 'ARMATURE'); am.object = arm
body.name = 'hopper_s1'

# ---------------------------------------------------------------- 导出
bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); arm.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_skins=True, export_animations=False,
                          export_apply=False, export_yup=True, export_image_format='JPEG', export_jpeg_quality=90)
log('exported', OUT, os.path.getsize(OUT))

# ---------------------------------------------------------------- 姿势检查图
sc_ = bpy.context.scene
sc_.render.engine = 'BLENDER_WORKBENCH'; sc_.display.shading.light = 'STUDIO'; sc_.display.shading.color_type = os.environ.get('SHADE', 'TEXTURE')
sc_.render.resolution_x = 560; sc_.render.resolution_y = 700; sc_.render.image_settings.file_format = 'JPEG'
w_ = bpy.data.worlds.new('w'); sc_.world = w_; w_.color = (0.25, 0.25, 0.27)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc_.collection.objects.link(cam); sc_.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = HT * 1.15
ctr = Vector((XC, 0, HT / 2))
def shoot(name, dirv):
    cam.location = ctr + dirv.normalized() * 6
    cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc_.render.filepath = f'{PRE}_{name}.jpg'; bpy.ops.render.render(write_still=True)
FR, SD = Vector((0, -1, 0)), Vector((1, 0, 0))
shoot('rest_front', FR); shoot('rest_side', SD)
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='POSE')
pb = arm.pose.bones
def rotw(n, axis_w, deg):
    b = pb.get(pre + n)
    if not b: return
    bpy.context.view_layer.update()
    Mw = AW @ b.matrix; loc = Mw.to_translation()
    b.matrix = AI @ (Matrix.Translation(loc) @ Matrix.Rotation(math.radians(deg), 4, axis_w) @ Matrix.Translation(-loc) @ Mw)
    bpy.context.view_layer.update()
rotw('LeftArm', Vector((0, 1, 0)), -75); rotw('RightArm', Vector((0, 1, 0)), 75)
rotw('LeftForeArm', Vector((1, 0, 0)), 60); rotw('RightForeArm', Vector((1, 0, 0)), 90)
rotw('LeftUpLeg', Vector((1, 0, 0)), 55); rotw('LeftLeg', Vector((1, 0, 0)), -80)
rotw('Head', Vector((0, 0, 1)), 35); rotw('Spine1', Vector((1, 0, 0)), 15)
shoot('pose_front', FR); shoot('pose_q34', FR + SD * 0.9); shoot('pose_side', SD)
log('DONE')
