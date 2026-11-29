# tools/blender/face_eyes.py — 给眼睛画在扫描皮肤上的模型（麦克）换成能转的眼球。由 add_face.py 调用（CFG 里 newEyes=True）
#   1 剪掉画着眼睛的那块皮（只删面，顶点和权重不动；开口那圈边就是眼皮的边）
#   2 每只眼一个眼球（独立网格，贴图按原来画的虹膜颜色生成），绑在新加的眼骨上（Head 的子骨骼：mixamorig:LeftEye / RightEye）
#   3 眼眶后面一个暗色的“眼窝”（只留在皮肤里面的部分），眼球转的时候眼皮和眼球之间的缝里看到的是暗的，不会看穿
#   已有的骨骼、已有顶点的蒙皮权重都不改，只新增
import bpy, bmesh, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree

def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))) if b != a else (1.0 if x >= b else 0.0)
    return t * t * (3 - 2 * t)

def _tex_colour(mo, W, ex, ez, ys, r0=0.0015, r1=0.0042):
    me = mo.data
    imgs = {}
    def img_of(mi):
        if mi in imgs: return imgs[mi]
        m = me.materials[mi] if mi < len(me.materials) else None; im = None
        if m and m.use_nodes:
            im = next((n.image for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image), None)
        imgs[mi] = (im.pixels[:], im.size[0], im.size[1]) if im else None
        return imgs[mi]
    uvl = me.uv_layers.active.data
    acc = [0.0, 0.0, 0.0]; n = 0
    for p in me.polygons:
        if not any(r0 < math.hypot(W[vi].x - ex, W[vi].z - ez) < r1 and abs(W[vi].z - ez) < 0.0035 and abs(W[vi].y - ys) < 0.009 for vi in p.vertices): continue
        I = img_of(p.material_index)
        if not I: continue
        PX, IW, IH = I
        for li, vi in zip(p.loop_indices, p.vertices):
            q = W[vi]
            if r0 < math.hypot(q.x - ex, q.z - ez) < r1 and abs(q.z - ez) < 0.0035 and abs(q.y - ys) < 0.009:
                u, v = uvl[li].uv; x = int((u % 1) * IW) % IW; y = int((v % 1) * IH) % IH; o = (y * IW + x) * 4
                for k in range(3): acc[k] += PX[o + k]
                n += 1
    if not n: return None
    return tuple(c / n for c in acc)

def _eye_image(name, iris, A_IRIS, A_PUP, N=256):
    img = bpy.data.images.new(name, N, N, alpha=False)
    px = [0.0] * (N * N * 4)
    lum = 0.3 * iris[0] + 0.59 * iris[1] + 0.11 * iris[2]
    k = 0.16 / lum if lum < 0.16 else 1.0   # 扫描贴图上的虹膜在阴影里，太黑的提亮一点（不然看着是两个黑洞）
    iris = tuple(min(1.0, c * k) for c in iris)
    for j in range(N):
        for i in range(N):
            du, dv = (i + 0.5) / N - 0.5, (j + 0.5) / N - 0.5
            al = math.hypot(du, dv) * 2 * math.pi; be = math.atan2(dv, du)
            if al < A_PUP: c = (0.02, 0.018, 0.018)
            elif al < A_IRIS:
                t = (al - A_PUP) / (A_IRIS - A_PUP)
                streak = 0.86 + 0.14 * math.sin(be * 37 + t * 5) * math.sin(be * 11 + 1.3)
                collar = 1.0 + 0.25 * (1 - smooth(0.0, 0.3, t))
                limbal = 1.0 - 0.55 * smooth(0.78, 1.0, t)
                f = streak * collar * limbal
                c = tuple(min(1.0, x * f) for x in iris)
            else:
                # 眼白：比皮肤亮一点但不刺眼，往后越来越暗；和虹膜之间软一点
                t = smooth(A_IRIS, A_IRIS + 0.05, al)
                sc = 0.70 - 0.2 * smooth(0.8, 1.8, al)
                base = (sc, sc * 0.955, sc * 0.9)
                lim = tuple(x * 0.45 for x in iris)
                c = tuple(lim[q] + (base[q] - lim[q]) * t for q in range(3))
            o = (j * N + i) * 4; px[o:o + 4] = (c[0], c[1], c[2], 1.0)
    img.pixels = px; img.pack()
    return img

def build(sc, arm, mo, eyes, W, bvh, C, log):
    me = mo.data; MW = mo.matrix_world
    R = C.get('eyeR', 0.0125)
    fwd = Vector((0, -1, 0))
    HB = C['bone']
    def inside(p, gap=0.0003):
        h = bvh.ray_cast(p, fwd)
        return h[0] is not None and h[1].dot(fwd) > 0 and h[3] >= gap
    HI = [i for i, m in enumerate(me.materials) if m and m.name == C['mat']][0] if C.get('mat') else None
    # 虹膜颜色：剪之前从画着的眼睛中间取
    for e in eyes:
        ex, ez, aw, hu, hl = e['ell']
        e['iris'] = _tex_colour(mo, W, ex, ez, e['ys'])
    # 一只眼取不到（贴图那块被头发 / 阴影挡住）就用另一只的
    got = [e['iris'] for e in eyes if e['iris']]
    for e in eyes:
        if not e['iris']: e['iris'] = got[0] if got else (0.25, 0.15, 0.08)
    # ---- 1 剪眼睛那块皮
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    cn = [tuple(c.vector) for c in me.corner_normals]
    kill = set()
    cutEps = C.get('cutEps', 0.008)   # 面中心离眼球开口表面的深度容差：低面数模型三角形大，缝太紧会一个面都剪不到
    for e in eyes:
        ex, ez, aw, hu, hl = e['ell']; ys = e['ys']
        for f in bm.faces:
            if HI is not None and f.material_index != HI: continue
            cc = sum((W[v.index] for v in f.verts), Vector()) / len(f.verts)
            if abs(cc.y - ys) > cutEps: continue
            h = hu if cc.z > ez else hl
            if ((cc.x - ex) / (aw * C.get('cutW', 0.92))) ** 2 + ((cc.z - ez) / (h * C.get('cutH', 0.95))) ** 2 < 1: kill.add(f)
    keep_cn = [cn[li] for p in me.polygons if bm.faces[p.index] not in kill for li in p.loop_indices]
    bmesh.ops.delete(bm, geom=list(kill), context='FACES_ONLY')
    bm.to_mesh(me); bm.free(); me.update()
    if len(keep_cn) == len(me.loops): me.normals_split_custom_set(keep_cn)
    log('EYES cut %d faces (painted eyes)' % len(kill))
    # ---- 2 眼骨
    bpy.context.view_layer.objects.active = arm
    for o in sc.objects: o.select_set(False)
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    AI = arm.matrix_world.inverted()
    pre = HB.split(':')[0] + ':' if ':' in HB else ''
    names = {}
    out = []
    for e in eyes:
        ex, ez, aw, hu, hl = e['ell']; ys = e['ys']
        # 眼球球心：前面在原来画的眼睛表面后面 0.8 mm；整个眼球都要在原来的皮肤里面（不然从眼皮上鼓出来），不在就往后挪
        c = Vector((ex, ys + R + 0.0008, ez))
        for it in range(16):
            bad = 0
            for k in range(24):
                for al in (0.6, 0.9, 1.2, 1.5):
                    be = 2 * math.pi * k / 24
                    d = Vector((math.sin(al) * math.cos(be), -math.cos(al), math.sin(al) * math.sin(be)))
                    if not inside(c + d * R): bad += 1
            if not bad: break
            c.y += 0.0004
        e['c'] = c; e['r'] = R
        log('EYES eye %s centre %s (%d tries, %d sphere samples outside the skin)' % (e['side'], [round(x, 4) for x in c], it + 1, bad))
        nm = pre + ('LeftEye' if e['side'] == 'L' else 'RightEye'); names[e['side']] = nm
        eb = arm.data.edit_bones.new(nm)
        eb.head = AI @ c; eb.tail = AI @ (c + Vector((0, -0.02, 0)))
        eb.parent = arm.data.edit_bones[HB]; eb.use_connect = False; eb.use_deform = True
    bpy.ops.object.mode_set(mode='OBJECT')
    # ---- 3 眼球、眼窝
    A_IRIS, A_PUP = C.get('irisA', 0.52), C.get('pupilA', 0.17)
    socket_mat = bpy.data.materials.new(C['prefix'] + '_EyeSocket'); socket_mat.use_nodes = True
    bs = socket_mat.node_tree.nodes['Principled BSDF']; bs.inputs['Base Color'].default_value = (0.045, 0.028, 0.025, 1); bs.inputs['Roughness'].default_value = 1.0
    socket_mat.diffuse_color = (0.045, 0.028, 0.025, 1)
    socket_mat.use_backface_culling = True   # 单面：法线朝里，只有从缝里看进去才看得到
    for e in eyes:
        ex, ez, aw, hu, hl = e['ell']; c = e['c']
        iris = e['iris']
        log('EYES eye %s iris colour from the scan %s' % (e['side'], [round(x, 3) for x in iris]))
        img = _eye_image(C['prefix'] + '_eye_' + e['side'], iris, A_IRIS, A_PUP)
        m = bpy.data.materials.new(C['prefix'] + '_Eyeball_' + e['side']); m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.18
        tn = m.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = img
        m.node_tree.links.new(tn.outputs['Color'], b.inputs['Base Color'])
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=36, v_segments=24, radius=R)
        for v in bm.verts: v.co = c + v.co
        uv = bm.loops.layers.uv.new('UVMap')
        for f in bm.faces:
            for l in f.loops:
                d = (l.vert.co - c) / R
                al = math.acos(max(-1.0, min(1.0, -d.y))); be = math.atan2(d.z, d.x)
                l[uv].uv = (0.5 + 0.5 * (al / math.pi) * math.cos(be), 0.5 + 0.5 * (al / math.pi) * math.sin(be))
        for f in bm.faces: f.smooth = True
        mesh = bpy.data.meshes.new(C['prefix'] + '_eyeball_' + e['side']); bm.to_mesh(mesh); bm.free()
        ob = bpy.data.objects.new(mesh.name, mesh); sc.collection.objects.link(ob); mesh.materials.append(m)
        ob.parent = arm; ob.matrix_parent_inverse = arm.matrix_world.inverted()
        g = ob.vertex_groups.new(name=names[e['side']]); g.add(list(range(len(mesh.vertices))), 1.0, 'REPLACE')
        md = ob.modifiers.new('Armature', 'ARMATURE'); md.object = arm
        e['eobj'] = ob; e['skip'] = set(); out.append(ob)
        # 眼窝：比眼球大一圈的球，只留在原来皮肤里面的面（剪掉的开口那里原来是皮，算在里面）
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=R * 1.1)
        for v in bm.verts: v.co = c + Vector((0, 0.0008, 0)) + v.co
        bm.verts.ensure_lookup_table()
        out_v = set(v.index for v in bm.verts if not inside(v.co, 0.0006))
        # 朝前那一圈（离正前方 < 60°）也不要：它在眼球前面，眼窝又是双面材质，从前面看就是一块暗灰盖住半个眼球（麦克左眼）
        cfr = math.cos(math.radians(60))
        dead = [f for f in bm.faces if any(v.index in out_v for v in f.verts) or (f.calc_center_median() - c).normalized().dot(fwd) > cfr]
        bmesh.ops.delete(bm, geom=dead, context='FACES')
        bmesh.ops.reverse_faces(bm, faces=bm.faces)   # 法线朝里：从眼球和眼皮的缝里看进去看到的是里面
        mesh = bpy.data.meshes.new(C['prefix'] + '_eyesocket_' + e['side']); bm.to_mesh(mesh); bm.free()
        for p in mesh.polygons: p.use_smooth = True
        so = bpy.data.objects.new(mesh.name, mesh); sc.collection.objects.link(so); mesh.materials.append(socket_mat)
        so.parent = arm; so.matrix_parent_inverse = arm.matrix_world.inverted()
        g = so.vertex_groups.new(name=HB); g.add(list(range(len(mesh.vertices))), 1.0, 'REPLACE')
        md = so.modifiers.new('Armature', 'ARMATURE'); md.object = arm
        out.append(so)
        log('EYES eye %s: eyeball %d verts on bone %s, socket %d faces kept' % (e['side'], len(ob.data.vertices), names[e['side']], len(mesh.polygons)))
    return out
